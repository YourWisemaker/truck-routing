"""Checkpoints along a route, and the stretch of road each one speaks for."""

from bisect import bisect_left
from dataclasses import dataclass
from itertools import groupby, pairwise

from planner.domain import Point, Route

MIN_GAP_MI = 0.2  # any closer and rounding to 0.1 mi can leave the destination no road at all


@dataclass(frozen=True)
class Checkpoint:
    mile: float
    point: Point
    seconds: float


@dataclass(frozen=True)
class Span:
    start_mi: float
    end_mi: float
    level: int | None

    @property
    def length_mi(self) -> float:
        return self.end_mi - self.start_mi


def checkpoint_at(route: Route, mile: float) -> Checkpoint:
    after = bisect_left(route.miles, mile)
    if after == 0:
        return Checkpoint(mile, route.points[0], route.seconds[0])
    before = after - 1
    ratio = (mile - route.miles[before]) / (route.miles[after] - route.miles[before])

    def between(a: float, b: float) -> float:
        return a + (b - a) * ratio

    a, b = route.points[before], route.points[after]
    return Checkpoint(
        mile,
        Point(between(a.lat, b.lat), between(a.lon, b.lon)),
        between(route.seconds[before], route.seconds[after]),
    )


def checkpoints(route: Route, interval_mi: int) -> list[Checkpoint]:
    """Mile 0, every interval, and the destination, which replaces a multiple right next to it."""
    miles = [0.0]
    mile = interval_mi
    while route.distance_mi - mile > MIN_GAP_MI:
        miles.append(float(mile))
        mile += interval_mi
    return [checkpoint_at(route, m) for m in [*miles, route.distance_mi]]


def level_spans(miles: list[float], levels: list[int | None]) -> list[Span]:
    """Each checkpoint covers the road from the midpoint before it to the midpoint after it.

    Edges are rounded to 0.1 mi up front so miles per level add up to the shown distance.
    """
    midpoints = [round((a + b) / 2, 1) for a, b in pairwise(miles)]
    edges = [0.0, *midpoints, round(miles[-1], 1)]
    pieces = [Span(a, b, level) for (a, b), level in zip(pairwise(edges), levels, strict=True)]
    pieces = [p for p in pieces if p.length_mi > 0] or pieces[:1]

    spans = []
    for level, group in groupby(pieces, key=lambda piece: piece.level):
        same = list(group)
        spans.append(Span(same[0].start_mi, same[-1].end_mi, level))
    return spans


def split_geometry(route: Route, spans: list[Span]) -> tuple[list[Point], list[dict]]:
    """Route vertices plus one at every level change, and the index range of each span."""
    points: list[Point] = []
    segments = []
    vertex = 0
    for span in spans:
        start_index = max(len(points) - 1, 0)
        if span is spans[-1]:
            points.extend(route.points[vertex:])
        else:
            cut = bisect_left(route.miles, span.end_mi)
            points.extend(route.points[vertex:cut])
            points.append(checkpoint_at(route, span.end_mi).point)
            vertex = cut + (route.miles[cut] == span.end_mi)
        segments.append(
            {"start_index": start_index, "end_index": len(points) - 1, "level": span.level}
        )
    return points, segments
