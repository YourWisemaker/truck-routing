import pytest

from planner.domain import Point, Route
from planner.sampling import checkpoint_at, checkpoints, level_spans, split_geometry
from tests.helpers import straight_route


def miles_of(route, interval):
    return [c.mile for c in checkpoints(route, interval)]


@pytest.mark.parametrize(
    ("distance", "interval", "expected"),
    [
        (100.0, 25, [0, 25, 50, 75, 100]),
        (110.0, 50, [0, 50, 100, 110]),
        (100.05, 50, [0, 50, 100.05]),
        (99.95, 50, [0, 50, 99.95]),
        (100.3, 50, [0, 50, 100, 100.3]),
        (5.0, 25, [0, 5.0]),
        (0.05, 25, [0.0, 0.05]),
    ],
)
def test_checkpoint_miles(distance, interval, expected):
    assert miles_of(straight_route(distance), interval) == expected


def test_position_and_time_are_interpolated():
    route = Route("r", (Point(40, -90), Point(42, -94)), (0, 100), (0, 7200))
    stop = checkpoint_at(route, 25)
    assert stop.point == Point(40.5, -91)
    assert stop.seconds == 1800


def test_repeated_vertices_do_not_divide_by_zero():
    a, b = Point(40, -90), Point(40, -91)
    route = Route("r", (a, a, b, b), (0, 0, 50, 50), (0, 0, 3600, 3600))
    assert [c.point for c in checkpoints(route, 50)] == [a, b]


def test_each_level_reaches_the_midpoints_around_its_checkpoint():
    spans = level_spans([0, 50, 100, 110], [0, 3, 0, 1])
    assert [(s.start_mi, s.end_mi, s.level) for s in spans] == [
        (0, 25, 0),
        (25, 75, 3),
        (75, 105, 0),
        (105, 110, 1),
    ]


def test_equal_neighbours_merge():
    spans = level_spans([0, 50, 100], [1, 1, 1])
    assert [(s.start_mi, s.end_mi, s.level) for s in spans] == [(0, 100, 1)]


@pytest.mark.parametrize("distance", [0.0, 0.04, 0.15, 7.33, 100.07, 1017.26])
@pytest.mark.parametrize("interval", [10, 25, 50])
def test_spans_add_up_to_the_displayed_distance(distance, interval):
    miles = miles_of(straight_route(distance), interval)
    spans = level_spans(miles, [i % 5 for i in range(len(miles))])
    assert sum(s.length_mi for s in spans) == pytest.approx(round(distance, 1))


def test_geometry_gets_a_vertex_at_every_level_change():
    route = straight_route(100, vertices=11)
    points, segments = split_geometry(route, level_spans([0, 50, 100], [0, 3, 1]))
    assert segments == [
        {"start_index": 0, "end_index": 3, "level": 0},
        {"start_index": 3, "end_index": 9, "level": 3},
        {"start_index": 9, "end_index": 12, "level": 1},
    ]
    assert points[3] == checkpoint_at(route, 25).point
    assert points[9] == checkpoint_at(route, 75).point
    assert len(points) == 13


def test_level_change_on_an_existing_vertex_adds_nothing():
    route = straight_route(100, vertices=5)
    points, segments = split_geometry(route, level_spans([0, 50, 100], [0, 3, 1]))
    assert points == list(route.points)
    assert [s["end_index"] for s in segments] == [1, 3, 4]


def test_no_travel_at_the_destination_is_never_rounded_away():
    stops = miles_of(straight_route(10.12), 5)
    spans = level_spans(stops, [0] * (len(stops) - 1) + [4])
    assert spans[-1].level == 4
