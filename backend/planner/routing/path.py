"""Provider-neutral path: build it from steps, sample it, simplify it."""

from bisect import bisect_left
from collections.abc import Iterable
from dataclasses import dataclass
from math import cos, radians

from planner.domain import Point
from planner.geo import distance_mi

VERTEX_SPACING_MI = 0.05
MAX_VERTICES = 2000
MAX_TOLERANCE_DEG = 0.002
PACE_CHANGE = 0.01


@dataclass(frozen=True)
class Step:
    """One provider instruction: a stretch of road with its own length and driving time."""

    points: list[Point]
    miles: float
    seconds: float
    roads: tuple[str, ...]  # every name of the road, e.g. ("I 45 South", "Schepps Freeway")


@dataclass(frozen=True)
class Path:
    """points, miles and seconds are parallel; miles and seconds are cumulative from 0."""

    points: list[Point]
    miles: list[float]
    seconds: list[float]
    roads: list[tuple[tuple[str, ...], float]]  # (names, miles) in travel order


def decode_polyline6(encoded: str) -> list[Point]:
    points, values, value, shift = [], [0, 0], 0, 0
    axis = 0
    for char in encoded:
        chunk = ord(char) - 63
        value |= (chunk & 0x1F) << shift
        shift += 5
        if chunk & 0x20:
            continue
        values[axis] += ~(value >> 1) if value & 1 else value >> 1
        if axis:
            points.append(Point(values[0] / 1e6, values[1] / 1e6))
        axis, value, shift = 1 - axis, 0, 0
    return points


def build_path(steps: Iterable[Step]) -> Path:
    """Join steps, spreading each step's own miles and seconds along its geometry."""
    steps = [step for step in steps if step.points]
    path = Path([steps[0].points[0]], [0.0], [0.0], [(step.roads, step.miles) for step in steps])
    for step in steps:
        _append_step(path, step)
    return path


def _append_step(path: Path, step: Step) -> None:
    along = [0.0]
    for a, b in zip(step.points, step.points[1:], strict=False):
        along.append(along[-1] + distance_mi(a, b))
    length = along[-1]
    if not length or not step.miles:
        return
    start_mile, start_second, kept = path.miles[-1], path.seconds[-1], 0.0
    last = len(along) - 1
    for i in range(1, last + 1):
        if along[i] - kept < VERTEX_SPACING_MI and i != last:
            continue
        kept = along[i]
        path.points.append(step.points[i])
        path.miles.append(start_mile + step.miles * kept / length)
        path.seconds.append(start_second + step.seconds * kept / length)


def join(first: Path, second: Path) -> Path:
    return Path(
        first.points + second.points[1:],
        first.miles + [first.miles[-1] + mile for mile in second.miles[1:]],
        first.seconds + [first.seconds[-1] + second_ for second_ in second.seconds[1:]],
        first.roads + second.roads,
    )


def point_at(path: Path, mile: float) -> Point:
    i = bisect_left(path.miles, mile)
    if i == 0:
        return path.points[0]
    if i == len(path.miles):
        return path.points[-1]
    a, b = path.points[i - 1], path.points[i]
    t = (mile - path.miles[i - 1]) / (path.miles[i] - path.miles[i - 1])
    return Point(a.lat + (b.lat - a.lat) * t, a.lon + (b.lon - a.lon) * t)


def sample(path: Path, spacing_mi: float) -> list[Point]:
    count = max(1, round(path.miles[-1] / spacing_mi))
    return [point_at(path, path.miles[-1] * i / count) for i in range(count + 1)]


def simplify(path: Path) -> Path:
    """Drop vertices that barely change the drawn line or the ETAs between them."""
    # Finer on short trips, where 0.002 degrees would cut across city blocks.
    tolerance_deg = min(MAX_TOLERANCE_DEG, path.miles[-1] * 0.00005)
    keep = _douglas_peucker(path.points, tolerance_deg)
    while len(keep) > MAX_VERTICES:
        tolerance_deg *= 1.5
        keep = _douglas_peucker(path.points, tolerance_deg)
    keep = sorted({*keep, *_pace_changes(path)})
    return Path(
        [path.points[i] for i in keep],
        [path.miles[i] for i in keep],
        [path.seconds[i] for i in keep],
        path.roads,
    )


def _pace_changes(path: Path) -> list[int]:
    """Vertices where the speed changes. Without them ETAs would average slow and fast road."""
    pace = [
        (path.seconds[i + 1] - path.seconds[i]) / (path.miles[i + 1] - path.miles[i])
        for i in range(len(path.miles) - 1)
    ]
    return [
        i
        for i in range(1, len(pace))
        if abs(pace[i] - pace[i - 1]) > PACE_CHANGE * min(pace[i], pace[i - 1])
    ]


def _douglas_peucker(points: list[Point], tolerance_deg: float) -> list[int]:
    lon_scale = cos(radians(points[0].lat))
    xy = [(p.lon * lon_scale, p.lat) for p in points]
    keep = {0, len(xy) - 1}
    spans = [(0, len(xy) - 1)]
    while spans:
        start, end = spans.pop()
        if end - start < 2:
            continue
        worst, index = _farthest_from_chord(xy, start, end)
        if worst <= tolerance_deg**2:
            continue
        keep.add(index)
        spans += [(start, index), (index, end)]
    return sorted(keep)


def _farthest_from_chord(xy: list[tuple[float, float]], start: int, end: int) -> tuple[float, int]:
    """Largest squared distance to the chord between start and end, and the vertex it is at."""
    (ax, ay), (bx, by) = xy[start], xy[end]
    dx, dy = bx - ax, by - ay
    length_sq = dx * dx + dy * dy
    worst, index = -1.0, start
    for i in range(start + 1, end):
        px, py = xy[i][0] - ax, xy[i][1] - ay
        t = min(1.0, max(0.0, (px * dx + py * dy) / length_sq)) if length_sq else 0.0
        distance_sq = (px - t * dx) ** 2 + (py - t * dy) ** 2
        if distance_sq > worst:
            worst, index = distance_sq, i
    return worst, index
