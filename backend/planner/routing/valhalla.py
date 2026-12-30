"""Truck routes from the public Valhalla server (OpenStreetMap data)."""

from planner.domain import Point
from planner.geo import distance_mi
from planner.routing.http import fetch_json, no_route, unavailable
from planner.routing.path import Path, Step, build_path, decode_polyline6, join

URL = "https://valhalla1.openstreetmap.de/route"
# The server refuses trips whose straight-line legs total over 1,500 km (932 mi).
MAX_STRAIGHT_MI = 927
TARE_LB = 35_000  # empty tractor and trailer
# US federal gross limit. Heavier loads need permits, and the router would avoid ordinary bridges.
MAX_GROSS_LB = 80_000
TONS_PER_LB = 0.00045359237
NO_ROUTE_CODES = {170, 171, 442, 443}


def alternates(
    origin: Point, destination: Point, load_lb: float, deadline: float, costing: str = "truck"
) -> list[Path]:
    return _request([_break(origin), _break(destination)], load_lb, deadline, costing, alternates=2)


def through(origin: Point, via: Point, destination: Point, load_lb: float, deadline: float) -> Path:
    if distance_mi(origin, via) + distance_mi(via, destination) > MAX_STRAIGHT_MI:
        return join(
            _request([_break(origin), _via(via, "break")], load_lb, deadline)[0],
            _request([_via(via, "break"), _break(destination)], load_lb, deadline)[0],
        )
    # "through" forbids a U-turn at the via-point.
    locations = [_break(origin), _via(via, "through"), _break(destination)]
    return _request(locations, load_lb, deadline)[0]


def _break(point: Point) -> dict:
    return {"lat": point.lat, "lon": point.lon}


def _via(point: Point, kind: str) -> dict:
    # Snapping to big roads only keeps via-points off farm tracks and dead ends.
    return {**_break(point), "type": kind, "search_filter": {"min_road_class": "primary"}}


def _request(
    locations: list[dict], load_lb: float, deadline: float, costing: str = "truck", **extra
) -> list[Path]:
    gross_lb = min(TARE_LB + load_lb, MAX_GROSS_LB)
    body = {
        "locations": locations,
        "costing": costing,
        "costing_options": {"truck": {"weight": round(gross_lb * TONS_PER_LB, 2)}},
        "units": "miles",
        **extra,
    }
    data = fetch_json("POST", URL, deadline, json=body)
    if data.get("error_code") in NO_ROUTE_CODES:
        raise no_route()
    if "trip" not in data:
        raise unavailable()
    try:
        trips = [data["trip"], *(alternate["trip"] for alternate in data.get("alternates", []))]
        return [build_path(_steps(trip)) for trip in trips]
    except (KeyError, TypeError, IndexError) as error:
        raise unavailable() from error


def _steps(trip: dict) -> list[Step]:
    steps = []
    for leg in trip["legs"]:
        shape = decode_polyline6(leg["shape"])
        steps += [
            Step(
                points=shape[m["begin_shape_index"] : m["end_shape_index"] + 1],
                miles=m["length"],
                seconds=m["time"],
                roads=tuple(m.get("street_names", ())),
            )
            for m in leg["maneuvers"]
        ]
    return steps
