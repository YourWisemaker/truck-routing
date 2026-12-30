"""Car routes from the public OSRM server, for trips too long for the truck router."""

from planner.domain import Point
from planner.routing.http import fetch_json, no_route, unavailable
from planner.routing.path import Path, Step, build_path, decode_polyline6

URL = "https://router.project-osrm.org/route/v1/driving/"
METERS_PER_MILE = 1609.344
NO_ROUTE_CODES = {"NoRoute", "NoSegment"}


def alternates(origin: Point, destination: Point, deadline: float) -> list[Path]:
    return _request([origin, destination], deadline, alternatives=3)


def through(origin: Point, via: Point, destination: Point, deadline: float) -> Path:
    # waypoints=0;2 makes the middle point a pass-through instead of a stop.
    return _request(
        [origin, via, destination], deadline, continue_straight="true", waypoints="0;2"
    )[0]


def _request(points: list[Point], deadline: float, **extra) -> list[Path]:
    coordinates = ";".join(f"{p.lon:.6f},{p.lat:.6f}" for p in points)
    params = {"steps": "true", "overview": "false", "geometries": "polyline6", **extra}
    data = fetch_json("GET", URL + coordinates, deadline, params=params)
    if data.get("code") in NO_ROUTE_CODES:
        raise no_route()
    if data.get("code") != "Ok":
        raise unavailable()
    try:
        return [build_path(_steps(route)) for route in data["routes"]]
    except (KeyError, TypeError, IndexError) as error:
        raise unavailable() from error


def _steps(route: dict) -> list[Step]:
    return [
        Step(
            points=decode_polyline6(step["geometry"]),
            miles=step["distance"] / METERS_PER_MILE,
            seconds=step["duration"],
            roads=_roads(step),
        )
        for leg in route["legs"]
        for step in leg["steps"]
    ]


def _roads(step: dict) -> tuple[str, ...]:
    names = [*step.get("ref", "").split(";"), step["name"]]
    return tuple(name.strip() for name in names if name.strip())
