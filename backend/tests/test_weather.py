import time

import pytest
import requests

from planner import weather
from planner.domain import Point, UpstreamError
from planner.weather import DAY, HOUR, Forecast, Window, finest_step, forecast_window, snap

DAY_START = 1_798_848_000  # 2027-01-02T00:00Z
WINDOW = Window(DAY_START, DAY_START + 23 * HOUR)


class FakeResponse:
    def __init__(self, body, status=200):
        self.body, self.status_code, self.text = body, status, str(body)

    def json(self):
        return self.body

    def raise_for_status(self):
        if self.status_code >= 400:
            raise requests.HTTPError(str(self.status_code))


def location(rain=0.0, showers=0.0, wind=10.0, snow=0.0):
    return {
        "hourly": {
            "time": [DAY_START],
            "wind_speed_10m": [wind],
            "rain": [rain],
            "showers": [showers],
            "snowfall": [snow],
        }
    }


@pytest.fixture
def provider(monkeypatch):
    """Answers every requested point and records the requests."""
    calls = []

    def get(url, params, timeout):
        calls.append(params)
        count = len(params["latitude"].split(","))
        locations = [location() for _ in range(count)]
        return FakeResponse(locations if count > 1 else locations[0])

    monkeypatch.setattr(weather.requests, "get", get)
    return calls


@pytest.mark.parametrize(
    ("minutes", "wind", "precipitation"),
    [
        (0, 0, 0),
        (1, 0, 1),
        (29, 0, 1),
        (30, 1, 1),
        (60, 1, 1),
        (61, 1, 2),
        (120, 2, 2),
        (150, None, None),
    ],
)
def test_wind_uses_nearest_hour_and_precipitation_the_hour_that_contains_it(
    minutes, wind, precipitation
):
    forecast = Forecast(DAY_START, (0, 1, 2), (0, 1, 2), (0, 1, 2))
    at = forecast.at(DAY_START + minutes * 60)
    assert at == (wind, precipitation, precipitation)


def test_time_before_the_window_is_unknown():
    assert Forecast(DAY_START, (1,), (1,), (1,)).at(DAY_START - 2 * HOUR) == (None, None, None)


@pytest.mark.parametrize(
    ("departure_hour", "trip_hours", "days"),
    [
        (0, 5, 3),
        (22, 5, 3),
        (23.5, 5, 4),  # the hour after the last slider step is on the next day
        (0, 80, 4),
        (0, 95.5, 5),
    ],
)
def test_window_is_whole_days_past_the_slider_and_the_last_eta(departure_hour, trip_hours, days):
    departure = DAY_START + int(departure_hour * HOUR)
    last_eta = departure + int(trip_hours * HOUR)
    window = forecast_window(departure, last_eta, now=DAY_START)
    assert window == (DAY_START, DAY_START + days * DAY - HOUR)
    hour_ending = -(-max(last_eta, departure + 48 * HOUR) // HOUR) * HOUR
    assert hour_ending <= window.end


def test_window_stops_at_the_provider_horizon():
    window = forecast_window(DAY_START + 10 * DAY, DAY_START + 20 * DAY, now=DAY_START + 5)
    assert window.end == DAY_START + 16 * DAY - HOUR


def test_snap_and_finest_step():
    assert snap(Point(40.14999, -100.06), 0.1) == Point(40.1, -100.1)
    points = [Point(40 + i / 10, -100) for i in range(10)]
    assert finest_step(points, (0.1, 0.5, 1.0), budget=10) == 0.1
    assert finest_step(points, (0.1, 0.5, 1.0), budget=9) == 0.5
    assert finest_step(points, (0.1, 0.5, 1.0), budget=1) == 1.0


def test_points_are_batched_sorted_and_cached(provider):
    points = [Point(30 + i / 10, -100) for i in range(150)]
    assert set(weather.get_forecasts(reversed(points), WINDOW)) == set(points)
    assert sorted(len(c["latitude"].split(",")) for c in provider) == [50, 100]
    latitudes = [float(lat) for c in provider for lat in c["latitude"].split(",")]
    assert sorted(latitudes[:100]) == latitudes[:100]

    provider.clear()
    weather.get_forecasts([*points, Point(50, -100)], WINDOW)
    assert [c["latitude"] for c in provider] == ["50"]


def test_request_window(provider):
    weather.get_forecasts([Point(40.0, -100.0)], WINDOW)
    assert provider[0]["start_hour"] == "2027-01-02T00:00"
    assert provider[0]["end_hour"] == "2027-01-02T23:00"


@pytest.mark.parametrize(
    ("rain", "showers", "total"), [(0.01, 0.09, 0.1), (0.7, 0.3, 1.0), (None, 0.1, None)]
)
def test_rain_includes_showers_without_float_noise(monkeypatch, rain, showers, total):
    response = FakeResponse(location(rain, showers))
    monkeypatch.setattr(weather.requests, "get", lambda *a, **k: response)
    [forecast] = weather.fetch_open_meteo([Point(40.0, -100.0)], WINDOW)
    assert forecast.rain == (total,)


@pytest.mark.parametrize(
    ("response", "code"),
    [
        (FakeResponse({"error": True}, 429), "weather_rate_limited"),
        (FakeResponse({"error": True}, 400), "weather_unavailable"),
        (FakeResponse("oops", 502), "weather_unavailable"),
        (FakeResponse({"unexpected": 1}), "weather_unavailable"),
        (FakeResponse([location(), location()]), "weather_unavailable"),
    ],
)
def test_provider_failures(monkeypatch, response, code):
    monkeypatch.setattr(weather.requests, "get", lambda *a, **k: response)
    with pytest.raises(UpstreamError) as error:
        weather.get_forecasts([Point(40.0, -100.0)], WINDOW)
    assert error.value.code == code


@pytest.mark.parametrize("stalls", [1, 2])
def test_a_stalled_connection_is_tried_once_more(monkeypatch, stalls):
    outcomes = [requests.Timeout()] * stalls + [FakeResponse(location())]

    def get(*args, **kwargs):
        outcome = outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome

    monkeypatch.setattr(weather.requests, "get", get)
    point = Point(40.0, -100.0)
    if stalls == 1:
        assert weather.get_forecasts([point], WINDOW)[point].wind == (10.0,)
    else:
        with pytest.raises(UpstreamError, match="did not respond"):
            weather.get_forecasts([point], WINDOW)


@pytest.mark.live
def test_live_open_meteo():
    now = int(time.time())
    window = forecast_window(now + 10 * DAY, now + 14 * DAY)
    points = [Point(41.9, -87.6), Point(39.7, -105.0)]
    for forecast in weather.get_forecasts(points, window).values():
        assert forecast.start == window.start
        hours = (window.end - window.start) // HOUR + 1
        assert len(forecast.wind) == len(forecast.rain) == len(forecast.snow) == hours
        assert None not in forecast.at(now + 11 * DAY)


@pytest.mark.parametrize(
    ("reason", "waits"), [("Minutely API request limit exceeded.", 1), ("Daily API request", 0)]
)
def test_only_the_per_minute_limit_is_waited_out(monkeypatch, reason, waits):
    limited = FakeResponse({"error": True, "reason": reason}, 429)
    answers = iter([limited, FakeResponse([location()])])
    naps = []
    monkeypatch.setattr(weather.requests, "get", lambda *a, **k: next(answers))
    monkeypatch.setattr(weather.time, "sleep", naps.append)
    try:
        weather.get_forecasts([Point(40.0, -100.0)], WINDOW)
    except UpstreamError as error:
        assert error.code == "weather_rate_limited"
    assert len(naps) == waits
    assert all(0 < nap <= 61 for nap in naps)
