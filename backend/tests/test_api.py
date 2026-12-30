import json
from datetime import UTC, datetime, timedelta

import pytest

from planner import routing, weather
from planner.domain import RouteSet, UpstreamError
from tests.helpers import constant_forecast, straight_route

DEPARTURE = (datetime.now(UTC) + timedelta(days=1)).replace(minute=0, second=0, microsecond=0)
TRIP = {
    "origin": {"lat": 41.8781, "lon": -87.6298},
    "destination": {"lat": 39.7392, "lon": -104.9903},
    "departure": DEPARTURE.strftime("%Y-%m-%dT%H:%M:%SZ"),
    "load_lb": 42000,
    "interval_mi": 25,
}
ORIGIN = "http://localhost:5173"


@pytest.fixture
def fetched(monkeypatch):
    """Two routes. The northern one is faster and has 40 mph wind. Records fetched points."""
    routes = (
        straight_route(100, mph=60, lat=44, name="via I-90 W"),
        straight_route(110, mph=50, lat=40),
    )
    points = []

    def fetch(batch, window):
        points.extend(batch)
        return [constant_forecast(window, wind=40.0 if p.lat > 42 else 10.0) for p in batch]

    monkeypatch.setattr(
        routing, "get_routes", lambda *args: RouteSet(routes, truck_profile=False), raising=False
    )
    monkeypatch.setattr(weather, "fetch_open_meteo", fetch)
    return points


def post(client, path, **changes):
    return client.post(
        path,
        json.dumps(TRIP | changes),
        content_type="application/json",
        headers={"Origin": ORIGIN},
    )


def fail(error):
    def raise_error(*args):
        raise error

    return raise_error


def test_plan(client, fetched):
    response = post(client, "/api/plan")
    assert response.status_code == 200
    body = response.json()
    assert set(body) == {
        "routes",
        "recommendation",
        "truck_profile",
        "notices",
        "weather_grid_deg",
    }
    best, other = body["routes"]
    assert [(r["id"], r["rank"]) for r in body["routes"]] == [("r2", 1), ("r1", 2)]
    assert best == {
        "id": "r2",
        "name": "via I-80 W",
        "distance_mi": 110.0,
        "duration_s": 7920,
        "arrival": (DEPARTURE + timedelta(seconds=7920)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "geometry": best["geometry"],
        "segments": [{"start_index": 0, "end_index": 10, "level": 0}],
        "checkpoints": best["checkpoints"],
        "summary": {
            "miles_by_level": {
                "low": 110.0,
                "moderate": 0.0,
                "high": 0.0,
                "severe": 0.0,
                "no_travel": 0.0,
                "unknown": 0.0,
            },
            "average_risk": 0.0,
            "worst_level": 0,
        },
        "rank": 1,
    }
    assert best["geometry"][0] == [-90.0, 40.0]
    assert [c["mile"] for c in best["checkpoints"]] == [0, 25, 50, 75, 100, 110]
    assert other["checkpoints"][1] == {
        "mile": 25.0,
        "lat": 44.0,
        "lon": -90.4717,
        "eta": (DEPARTURE + timedelta(minutes=25)).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "wind_mph": 40.0,
        "rain_in_hr": 0.0,
        "snow_in_hr": 0.0,
        "levels": {"wind": 3, "rain": 0, "snow": 0},
        "level": 3,
        "load_adjusted": True,
    }
    assert body["recommendation"] == {
        "route_id": "r2",
        "do_not_depart": False,
        "reason": "Fewest Severe miles (0.0 vs 100.0 on the next best route). "
        "Tied on No Travel miles.",
    }
    assert body["truck_profile"] is False
    assert body["weather_grid_deg"] == 0.1
    assert len(body["notices"]) == 2
    assert body["notices"][0] == "Only 2 distinct routes exist for this trip."


def test_repeating_a_plan_reuses_weather(client, fetched):
    post(client, "/api/plan", interval_mi=10)
    fetched.clear()
    post(client, "/api/plan", interval_mi=50)
    assert fetched == []


def test_no_forecast_is_unknown_and_never_low(client, fetched, monkeypatch):
    monkeypatch.setattr(
        weather,
        "fetch_open_meteo",
        lambda batch, window: [constant_forecast(window, None, None, None) for _ in batch],
    )
    route = post(client, "/api/plan").json()["routes"][0]
    assert route["checkpoints"][0]["level"] is None
    assert route["segments"] == [{"start_index": 0, "end_index": 10, "level": None}]
    assert route["summary"]["average_risk"] is None
    assert route["summary"]["miles_by_level"]["unknown"] == route["distance_mi"]


def test_heatmap(client, fetched):
    body = post(client, "/api/heatmap").json()
    assert set(body) == {
        "start",
        "hours",
        "step_deg",
        "nodes",
        "wind",
        "rain",
        "snow",
        "risk",
        "thresholds",
    }
    assert (body["start"], body["hours"]) == (TRIP["departure"], 49)
    for name in ("wind", "rain", "snow", "risk"):
        assert len(body[name]) == 49
        assert {len(row) for row in body[name]} == {len(body["nodes"])}
    windy = next(i for i, (lat, _) in enumerate(body["nodes"]) if lat > 42)
    assert (body["wind"][48][windy], body["risk"][48][windy]) == (40.0, 3)
    assert body["thresholds"]["rain"] == [0.1, 0.25, 0.5, 1.0]


@pytest.mark.parametrize("path", ["/api/plan", "/api/heatmap"])
def test_invalid_input(client, path):
    response = post(client, path, load_lb=0)
    assert response.status_code == 400
    error = response.json()["error"]
    assert error["code"] == "invalid_input"
    assert list(error["fields"]) == ["load_lb"]


@pytest.mark.parametrize("path", ["/api/plan", "/api/heatmap"])
@pytest.mark.parametrize(
    "error",
    [
        UpstreamError("no_route", "No road connects these places.", status=422),
        UpstreamError("routing_unavailable", "The routing service is down."),
    ],
)
def test_routing_errors(client, monkeypatch, path, error):
    monkeypatch.setattr(routing, "get_routes", fail(error), raising=False)
    response = post(client, path)
    assert response.status_code == error.status
    assert response.json() == {"error": {"code": error.code, "message": error.message}}


def test_weather_rate_limit_reaches_the_user(client, fetched, monkeypatch):
    error = UpstreamError("weather_rate_limited", "Over the limit.")
    monkeypatch.setattr(weather, "fetch_open_meteo", fail(error))
    response = post(client, "/api/plan")
    assert (response.status_code, response.json()["error"]["code"]) == (503, "weather_rate_limited")


def test_unhandled_error_is_logged_json_with_cors(client, monkeypatch, caplog):
    monkeypatch.setattr(routing, "get_routes", fail(RuntimeError("secret detail")), raising=False)
    client.raise_request_exception = False
    response = post(client, "/api/plan")
    assert response.status_code == 500
    assert response.json()["error"]["code"] == "internal_error"
    assert "secret detail" not in response.text
    assert "secret detail" in caplog.text
    assert response["Access-Control-Allow-Origin"] == ORIGIN


def test_unknown_path_is_json(client):
    response = client.get("/api/nope")
    assert (response.status_code, response.json()["error"]["code"]) == (404, "not_found")


def test_wrong_method_is_json(client):
    response = client.get("/api/plan")
    assert (response.status_code, response.json()["error"]["code"]) == (405, "method_not_allowed")


def test_cors_preflight(client):
    allowed = client.options("/api/plan", headers={"Origin": ORIGIN})
    assert allowed.status_code == 204
    assert allowed["Access-Control-Allow-Origin"] == ORIGIN
    assert allowed["Access-Control-Allow-Headers"] == "Content-Type"
    denied = client.options("/api/plan", headers={"Origin": "https://evil.example"})
    assert "Access-Control-Allow-Origin" not in denied


def test_responses_are_compressed(client, fetched):
    response = client.post(
        "/api/plan",
        json.dumps(TRIP),
        content_type="application/json",
        headers={"Accept-Encoding": "gzip"},
    )
    assert response["Content-Encoding"] == "gzip"
