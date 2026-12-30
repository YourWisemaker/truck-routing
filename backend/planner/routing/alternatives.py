"""Pure rules for choosing distinct routes, placing via-points and naming the result."""

import re
from collections import Counter, defaultdict
from math import cos, radians

from planner.domain import Point
from planner.geo import distance_mi
from planner.routing.path import Path, point_at, sample

MAX_ROUTES = 3
# Below 20% off-corridor, two routes share most of their weather and look the same on the map.
MIN_DISTINCT_SHARE = 0.2
MAX_DETOUR = 1.4
SPUR_WINDOW_MI = 30
SPUR_GAP_MI = 0.1
SPUR_MIN_LENGTH_MI = 1.0
MILES_PER_DEG_LAT = 69

HIGHWAY = re.compile(r"^([A-Z]{1,3})[ -](\d+[A-Z]?)(?: (North|South|East|West))?$")
CITY_LOOP = re.compile(r"^I-\d{3}\b")


def add_distinct(held: list[Path], candidates: list[Path]) -> list[Path]:
    """Held routes plus every candidate that is a real alternative to them, up to three."""
    result = list(held)
    for path in sorted(candidates, key=duration):
        if len(result) == MAX_ROUTES:
            break
        if not result or (not is_detour(path, result) and is_distinct(path, result)):
            result.append(path)
    return result


def duration(path: Path) -> float:
    return path.seconds[-1]


def is_detour(path: Path, held: list[Path]) -> bool:
    return duration(path) > MAX_DETOUR * min(map(duration, held))


def is_distinct(path: Path, held: list[Path]) -> bool:
    return least_share_away(path, held) >= MIN_DISTINCT_SHARE


def least_share_away(path: Path, held: list[Path]) -> float:
    return min(share_away(path, other) for other in held)


def share_away(path: Path, other: Path) -> float:
    """Share of `path` that runs more than about a mile from `other`."""
    near = {
        (row + dr, column + dc)
        for row, column in map(_mile_cell, sample(other, 0.5))
        for dr in (-1, 0, 1)
        for dc in (-1, 0, 1)
    }
    points = sample(path, max(0.25, path.miles[-1] / 500))
    return sum(_mile_cell(point) not in near for point in points) / len(points)


def _mile_cell(point: Point) -> tuple[int, int]:
    # shortcut: 52 mi per degree of longitude is exact at 41 N, use a projection beyond N. America
    return round(point.lat * MILES_PER_DEG_LAT), round(point.lon * 52)


def spur_base(path: Path, via: Point) -> Point | None:
    """Where the route leaves its main road only to reach `via` and come back, if it does."""
    middle = _mile_nearest(path, via)
    steps = range(int(SPUR_WINDOW_MI / SPUR_GAP_MI))
    before = [m for s in steps if (m := middle - s * SPUR_GAP_MI) >= 0]
    after = [m for s in steps if (m := middle + s * SPUR_GAP_MI) <= path.miles[-1]]
    ways_back = defaultdict(list)
    for mile in after:
        point = point_at(path, mile)
        ways_back[_spur_cell(point)].append((mile, point))
    for mile in reversed(before):
        point = point_at(path, mile)
        row, column = _spur_cell(point)
        for cell in ((row + dr, column + dc) for dr in (-1, 0, 1) for dc in (-1, 0, 1)):
            for back_mile, back in ways_back.get(cell, ()):
                far_enough = back_mile - mile >= SPUR_MIN_LENGTH_MI
                if far_enough and distance_mi(point, back) <= SPUR_GAP_MI:
                    return point
    return None


def _spur_cell(point: Point) -> tuple[int, int]:
    # 0.002 degrees is over SPUR_GAP_MI in both axes at any latitude trucks drive in.
    return int(point.lat / 0.002), int(point.lon / 0.004)


def _mile_nearest(path: Path, target: Point) -> float:
    nearest = min(range(len(path.points)), key=lambda i: distance_mi(path.points[i], target))
    return path.miles[nearest]


def farthest_point(path: Path, held: list[Path]) -> Point:
    """The point of `path` farthest from every held route: the best place to force a detour."""
    taken = [point for other in held for point in sample(other, other.miles[-1] / 200)]
    return max(
        sample(path, path.miles[-1] / 60),
        key=lambda point: min(distance_mi(point, other) for other in taken),
    )


def offset_points(path: Path, share: float) -> list[Point]:
    """Points either side of the middle of `path`, `share` of the trip's length away."""
    start, end, middle = path.points[0], path.points[-1], point_at(path, path.miles[-1] / 2)
    lon_scale = cos(radians(middle.lat))
    east, north = (end.lon - start.lon) * lon_scale, end.lat - start.lat
    return [
        Point(middle.lat + side * share * east, middle.lon - side * share * north / lon_scale)
        for side in (1, -1)
    ]


def name_routes(paths: list[Path]) -> list[str]:
    names: list[str] = []
    for path in paths:
        names.append(_name(path, names))
    return names


def _name(path: Path, taken: list[str]) -> str:
    miles = _miles_by_road(path)
    # City loops last: Valhalla can credit one with the miles of the interstate after it.
    longest = sorted(miles, key=lambda road: (bool(CITY_LOOP.match(road)), -miles[road]))
    if not longest:
        return f"Route {len(taken) + 1}"
    options = [longest[:2], *([longest[0], other] for other in longest[2:])]
    for option in options:
        name = "via " + ", ".join(road for road in miles if road in option)
        if name not in taken:
            return name
    return f"{name} (alternate {len(taken) + 1})"


def _miles_by_road(path: Path) -> dict[str, float]:
    """Miles per highway in travel order, or per street when the trip uses no highway."""
    highways: dict[str, Counter[str]] = defaultdict(Counter)
    streets: Counter[str] = Counter()
    for roads, miles in path.roads:
        highway = next(filter(None, map(HIGHWAY.match, roads)), None)
        if highway:
            system, number, direction = highway.groups(default="")
            highways[f"{system}-{number}"][direction[:1]] += miles
        elif roads:
            streets[roads[0]] += miles
    if not highways:
        return streets
    # Signs give a direction on some stretches only, so use the one that covers the most miles.
    return {
        f"{highway} {by_direction.most_common(1)[0][0]}".strip(): by_direction.total()
        for highway, by_direction in highways.items()
    }
