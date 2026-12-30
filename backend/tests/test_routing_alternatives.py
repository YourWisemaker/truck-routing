"""Rules that decide which candidates count as routes. No network."""

import pytest

from planner.domain import Point
from planner.routing.alternatives import (
    add_distinct,
    farthest_point,
    name_routes,
    offset_points,
    share_away,
    spur_base,
)
from planner.routing.path import Path, Step, build_path


def drive(*corners: tuple[float, float], hours: float = 4, roads: tuple = ()) -> Path:
    """A path through (lat, lon) corners with a vertex about every mile."""
    points = []
    for (lat_a, lon_a), (lat_b, lon_b) in zip(corners, corners[1:], strict=False):
        count = max(1, round((abs(lat_b - lat_a) + abs(lon_b - lon_a)) * 60))
        points += [
            Point(lat_a + (lat_b - lat_a) * i / count, lon_a + (lon_b - lon_a) * i / count)
            for i in range(count)
        ]
    points.append(Point(*corners[-1]))
    return build_path([Step(points, 200, hours * 3600, roads)])


STRAIGHT = drive((40, -100), (40, -96))
NORTH = drive((40, -100), (40.5, -98), (40, -96), hours=4.5)
SOUTH = drive((40, -100), (39.5, -98), (40, -96), hours=5)


def test_same_road_is_a_duplicate():
    parallel = drive((40, -100), (40.005, -98), (40, -96), hours=4.1)
    assert share_away(parallel, STRAIGHT) == 0
    assert add_distinct([STRAIGHT], [parallel]) == [STRAIGHT]


def test_small_local_variation_is_a_duplicate():
    bypass = drive((40, -100), (40, -98.2), (40.1, -98), (40, -97.8), (40, -96), hours=4.1)
    assert 0 < share_away(bypass, STRAIGHT) < 0.2
    assert add_distinct([STRAIGHT], [bypass]) == [STRAIGHT]


def test_distinct_routes_are_kept_fastest_first_up_to_three():
    fourth = drive((40, -100), (41, -98), (40, -96), hours=5.2)
    assert add_distinct([], [fourth, SOUTH, STRAIGHT, NORTH]) == [STRAIGHT, NORTH, SOUTH]


def test_long_detour_is_rejected():
    detour = drive((40, -100), (42, -98), (40, -96), hours=5.7)
    assert add_distinct([STRAIGHT], [detour]) == [STRAIGHT]


def test_spur_is_found_where_it_leaves_the_road():
    via = Point(40.1, -98)
    spur = drive((40, -100), (40, -98), (40.1, -98), (40, -98), (40, -96))
    base = spur_base(spur, via)
    assert base.lat == pytest.approx(40, abs=0.01)
    assert base.lon == pytest.approx(-98, abs=0.01)


def test_clean_pass_through_has_no_spur():
    assert spur_base(NORTH, Point(40.5, -98)) is None


def test_farthest_point_is_where_the_corridors_diverge_most():
    point = farthest_point(NORTH, [STRAIGHT])
    assert point.lat == pytest.approx(40.5, abs=0.05)


def test_offset_points_sit_either_side_of_the_middle():
    north, south = offset_points(STRAIGHT, 0.1)
    assert north.lat - 40 == pytest.approx(40 - south.lat)
    assert north.lat - 40 == pytest.approx(0.306, abs=0.01)  # a tenth of 4 degrees at 40 N
    assert north.lon == south.lon == pytest.approx(-98, abs=0.01)


def road_path(*roads: tuple[tuple[str, ...], float]) -> Path:
    return Path([], [], [], list(roads))


def test_names_use_the_longest_highways_in_travel_order():
    path = road_path((("Main Street",), 1), (("I 80 West",), 400), (("I 80",), 9), (("I 76",), 90))
    assert name_routes([path]) == ["via I-80 W, I-76"]


def test_names_differ_between_routes():
    first = road_path((("I 80",), 400), (("I 76",), 90), (("US 34",), 20))
    second = road_path((("I 80",), 410), (("I 76",), 80), (("US 30",), 30))
    third = road_path((("I 80",), 410), (("I 76",), 80))
    assert name_routes([first, second, third]) == [
        "via I-80, I-76",
        "via I-80, US-30",
        "via I-80, I-76 (alternate 3)",
    ]


def test_city_loops_come_last_in_names():
    path = road_path((("I 278 East",), 69), (("I 84 East",), 39), (("I 90 East",), 56))
    assert name_routes([path]) == ["via I-84 E, I-90 E"]
    assert name_routes([road_path((("I 278 East",), 9))]) == ["via I-278 E"]


def test_names_fall_back_to_streets_then_to_a_number():
    assert name_routes([road_path((("Main Street",), 1)), road_path(((), 1))]) == [
        "via Main Street",
        "Route 2",
    ]
