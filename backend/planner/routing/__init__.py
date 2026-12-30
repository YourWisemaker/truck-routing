"""Find up to three distinct routes for a trip."""

import logging
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from functools import partial
from math import ceil
from threading import BoundedSemaphore
from time import monotonic

from django.core.cache import cache

from planner.domain import Point, Route, RouteSet, UpstreamError
from planner.geo import distance_mi
from planner.routing import osrm, valhalla
from planner.routing.alternatives import (
    MAX_ROUTES,
    add_distinct,
    duration,
    farthest_point,
    is_distinct,
    least_share_away,
    name_routes,
    offset_points,
    spur_base,
)
from planner.routing.path import Path, simplify

log = logging.getLogger(__name__)

CACHE_S = 24 * 3600
PARTIAL_CACHE_S = 5 * 60
SEARCH_BUDGET_S = 20
OFFSET_SHARES = (0.1, 0.2)
# A coast to coast search needs about 60 MB and the host has 512.
SEARCH_SLOTS = BoundedSemaphore(3)

Through = Callable[[Point], Path]


def get_routes(origin: Point, destination: Point, load_lb: float) -> RouteSet:
    load_lb = ceil(load_lb / 1000) * 1000
    start, end = ((round(p.lat, 4), round(p.lon, 4)) for p in (origin, destination))
    if start == end:
        raise UpstreamError("no_route", "Origin and destination are the same place.", status=422)
    key = "routes:" + ":".join(map(str, (*start, *end, load_lb)))
    cached = cache.get(key)
    if cached:
        return cached
    with SEARCH_SLOTS:
        routes = cache.get(key) or _search(origin, destination, load_lb)
    # A set cut short by an upstream hiccup must not stick for a day, but the heatmap and an
    # interval change right after the plan still need to see the same routes.
    cache.set(key, routes, CACHE_S if routes.complete else PARTIAL_CACHE_S)
    return routes


def _search(origin: Point, destination: Point, load_lb: float) -> RouteSet:
    errors: list[UpstreamError] = []
    deadline = monotonic() + SEARCH_BUDGET_S
    truck = distance_mi(origin, destination) <= valhalla.MAX_STRAIGHT_MI
    if truck:
        held = add_distinct([], valhalla.alternates(origin, destination, load_lb, deadline))
        through = partial(_truck_through, origin, destination, load_lb, deadline)
        car_routes = partial(valhalla.alternates, origin, destination, load_lb, deadline, "auto")
        held = _add_car_corridors(held, car_routes, through, errors)
    else:
        held = add_distinct([], osrm.alternates(origin, destination, deadline))
        through = partial(_car_through, origin, destination, deadline)
    held = _add_offsets(held, through, errors)
    # A via-point nobody can drive to is an answer. Only an outage leaves the search unfinished.
    outage = any(error.code == "routing_unavailable" for error in errors)
    return RouteSet(
        _to_routes(held), truck_profile=truck, complete=len(held) == MAX_ROUTES or not outage
    )


def _truck_through(
    origin: Point, destination: Point, load_lb: float, deadline: float, via: Point
) -> Path:
    return valhalla.through(origin, via, destination, load_lb, deadline)


def _car_through(origin: Point, destination: Point, deadline: float, via: Point) -> Path:
    return osrm.through(origin, via, destination, deadline)


def _add_car_corridors(
    held: list[Path],
    car_routes: Callable[[], list[Path]],
    through: Through,
    errors: list[UpstreamError],
) -> list[Path]:
    """The car profile offers more alternates. Send the truck down the ones not held yet."""
    if len(held) == MAX_ROUTES:
        return held
    try:
        cars = car_routes()
    except UpstreamError as error:
        errors.append(error)
        return held
    corridors = sorted(
        (car for car in cars if is_distinct(car, held)),
        key=lambda car: least_share_away(car, held),
        reverse=True,
    )
    vias = [farthest_point(car, held) for car in corridors[: MAX_ROUTES - len(held)]]
    return add_distinct(held, _paths_through(vias, through, errors))


def _add_offsets(held: list[Path], through: Through, errors: list[UpstreamError]) -> list[Path]:
    """Force a detour either side of the fastest route's middle."""
    fastest = held[0]
    for share in OFFSET_SHARES:
        if len(held) == MAX_ROUTES:
            break
        vias = offset_points(fastest, share)
        held = add_distinct(held, _paths_through(vias, through, errors))
    return held


def _paths_through(vias: list[Point], through: Through, errors: list[UpstreamError]) -> list[Path]:
    if not vias:
        return []
    with ThreadPoolExecutor(len(vias)) as pool:
        futures = [pool.submit(_path_without_spur, via, through) for via in vias]
    paths = []
    for future in futures:
        try:
            path = future.result()
        except UpstreamError as error:
            log.warning("route candidate failed: %s", error.message)
            errors.append(error)
            continue
        if path:
            paths.append(path)
    return paths


def _path_without_spur(via: Point, through: Through) -> Path | None:
    path = through(via)
    base = spur_base(path, via)
    if not base:
        return path
    # The via-point sits off the main road. Aim for the junction where the spur starts instead.
    path = through(base)
    return None if spur_base(path, base) else path


def _to_routes(paths: list[Path]) -> tuple[Route, ...]:
    paths = sorted(paths, key=duration)
    return tuple(
        Route(name, tuple(path.points), tuple(path.miles), tuple(path.seconds))
        for name, path in zip(name_routes(paths), map(simplify, paths), strict=True)
    )
