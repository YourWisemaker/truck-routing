"""Builds the /api/plan response: routes, then weather, then risk, then the recommendation."""

from dataclasses import asdict
from math import ceil

from planner import routing
from planner.domain import Point, Route, RouteSet
from planner.recommendation import Candidate, Summary, do_not_depart, explain, rank, summarize
from planner.risk import Assessment, assess
from planner.sampling import Checkpoint, checkpoints, level_spans, split_geometry
from planner.timefmt import iso_utc
from planner.validation import INTERVALS_MI, Trip
from planner.weather import (
    Forecast,
    Weather,
    finest_step,
    forecast_window,
    get_forecasts,
    snap,
)

GRID_STEPS_DEG = (0.1, 0.2, 0.25, 0.3, 0.4, 0.5, 0.6, 0.75, 1.0, 1.5)
# Plus the heatmap nodes this stays under the 600 locations a minute Open-Meteo allows.
GRID_POINT_BUDGET = 320
EXPECTED_ROUTES = 3


def build_plan(trip: Trip, interval_mi: int) -> dict:
    route_set = routing.get_routes(trip.origin, trip.destination, trip.load_lb)
    routes = route_set.routes
    departure = int(trip.departure.timestamp())
    last_eta = departure + ceil(max(route.duration_s for route in routes))
    stops = [checkpoints(route, interval_mi) for route in routes]
    step = weather_step(routes)
    forecasts = get_forecasts(
        {snap(stop.point, step) for route_stops in stops for stop in route_stops},
        forecast_window(departure, last_eta),
    )

    evaluated = [
        evaluate_route(route, route_stops, departure, trip.load_lb, step, forecasts)
        for route, route_stops in zip(routes, stops, strict=True)
    ]
    candidates = [
        Candidate(summary, route.duration_s)
        for route, (_, summary) in zip(routes, evaluated, strict=True)
    ]
    order = rank(candidates)
    # Ids follow the router's order, so a route keeps its id when only the interval changes.
    ranked = [
        {"id": f"r{position + 1}", **evaluated[position][0], "rank": place}
        for place, position in enumerate(order, start=1)
    ]
    return {
        "routes": ranked,
        "recommendation": {
            "route_id": ranked[0]["id"],
            "do_not_depart": do_not_depart(candidates),
            "reason": explain([candidates[position] for position in order]),
        },
        "truck_profile": route_set.truck_profile,
        "notices": notices(route_set, step),
        "weather_grid_deg": step,
    }


def weather_step(routes: tuple[Route, ...]) -> float:
    """Sized for the densest interval, so switching 10/25/50 stays on one grid and reuses data."""
    densest = min(INTERVALS_MI)
    points = [stop.point for route in routes for stop in checkpoints(route, densest)]
    return finest_step(points, GRID_STEPS_DEG, GRID_POINT_BUDGET)


def evaluate_route(
    route: Route,
    stops: list[Checkpoint],
    departure: int,
    load_lb: float,
    step: float,
    forecasts: dict[Point, Forecast],
) -> tuple[dict, Summary]:
    """The route's JSON and the summary that ranking needs."""
    rows = []
    for stop in stops:
        eta = departure + round(stop.seconds)
        weather = forecasts[snap(stop.point, step)].at(eta)
        rows.append((stop, eta, weather, assess(*weather, load_lb)))

    spans = level_spans([stop.mile for stop in stops], [risk.level for *_, risk in rows])
    points, segments = split_geometry(route, spans)
    summary = summarize(spans)
    route_json = {
        "name": route.name,
        "distance_mi": round(route.distance_mi, 1),
        "duration_s": round(route.duration_s),
        "arrival": iso_utc(departure + round(route.duration_s)),
        "geometry": [[round(p.lon, 5), round(p.lat, 5)] for p in points],
        "segments": segments,
        "checkpoints": [checkpoint_json(*row) for row in rows],
        "summary": asdict(summary),
    }
    return route_json, summary


def checkpoint_json(stop: Checkpoint, eta: int, weather: Weather, risk: Assessment) -> dict:
    return {
        "mile": round(stop.mile, 1),
        "lat": round(stop.point.lat, 5),
        "lon": round(stop.point.lon, 5),
        "eta": iso_utc(eta),
        **weather._asdict(),
        **asdict(risk),
    }


def notices(route_set: RouteSet, step: float) -> list[str]:
    count = len(route_set.routes)
    noun = "distinct route" if count == 1 else "distinct routes"
    checks = (
        (
            count < EXPECTED_ROUTES and route_set.complete,
            f"Only {count} {noun} found for this trip.",
        ),
        (
            not route_set.complete,
            f"Only {count} {noun} found because the routing service stopped responding. "
            "Try again in a few minutes.",
        ),
        (
            step > GRID_STEPS_DEG[0],
            f"On a trip this long, nearby checkpoints share a forecast. Forecast points are "
            f"{step:g} degrees apart (about {step * 69:.0f} miles).",
        ),
    )
    return [text for applies, text in checks if applies]
