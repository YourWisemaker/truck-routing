"""Decoding, mile and time accumulation, and simplification. No network."""

import json
from itertools import pairwise
from math import sin
from pathlib import Path as File
from time import monotonic

import pytest

from planner.domain import Point
from planner.routing import osrm, valhalla
from planner.routing.path import (
    MAX_VERTICES,
    Path,
    Step,
    build_path,
    decode_polyline6,
    join,
    point_at,
    simplify,
)

FIXTURES = File(__file__).parent / "fixtures" / "routing"
DALLAS = Point(32.7767, -96.797)
FORT_WORTH = Point(32.7555, -97.3308)


def recorded(name: str) -> dict:
    return json.loads((FIXTURES / name).read_text())


def assert_consistent(path: Path):
    assert len(path.points) == len(path.miles) == len(path.seconds)
    assert path.miles[0] == path.seconds[0] == 0
    assert all(a <= b for a, b in pairwise(path.miles))
    assert all(a <= b for a, b in pairwise(path.seconds))


def test_decodes_polyline6():
    assert decode_polyline6("_izlhA~rlgdF_{geC~ywl@_kwzCn`{nI") == [
        Point(38.5, -120.2),
        Point(40.7, -120.95),
        Point(43.252, -126.453),
    ]


def test_each_step_keeps_its_own_speed():
    slow = Step([Point(40, -100), Point(40, -100.5), Point(40, -101)], 60, 7200, ())
    fast = Step([Point(40, -101), Point(40, -102)], 60, 3600, ())
    path = build_path([slow, fast])
    assert path.miles == pytest.approx([0, 30, 60, 120], abs=0.01)
    assert path.seconds == pytest.approx([0, 3600, 7200, 10800], abs=1)


def test_join_accumulates_across_legs():
    first = build_path([Step([Point(40, -100), Point(40, -101)], 50, 3000, ("I 80",))])
    second = build_path([Step([Point(40, -101), Point(40, -102)], 60, 4000, ("I 76",))])
    path = join(first, second)
    assert path.points == [Point(40, -100), Point(40, -101), Point(40, -102)]
    assert path.miles == [0, 50, 110]
    assert path.seconds == [0, 3000, 7000]
    assert path.roads == [(("I 80",), 50), (("I 76",), 60)]


def test_valhalla_response_matches_provider_totals(monkeypatch):
    data = recorded("valhalla_dallas_fort_worth.json")
    sent = {}
    monkeypatch.setattr(valhalla, "fetch_json", lambda *_, **kwargs: sent.update(kwargs) or data)
    paths = valhalla.alternates(DALLAS, FORT_WORTH, 10_000, monotonic() + 5)
    assert len(paths) == 1 + len(data["alternates"])
    summary = data["trip"]["summary"]
    assert_consistent(paths[0])
    assert paths[0].miles[-1] == pytest.approx(summary["length"], abs=0.05)
    assert paths[0].seconds[-1] == pytest.approx(summary["time"], abs=1)
    assert sent["json"]["costing_options"]["truck"]["weight"] == 20.41  # 45,000 lb gross


def test_valhalla_accumulates_every_leg():
    leg = recorded("valhalla_dallas_fort_worth.json")["trip"]["legs"][0]
    steps = valhalla._steps({"legs": [leg, leg]})
    one, two = build_path(steps[: len(steps) // 2]), build_path(steps)
    assert two.miles[-1] == pytest.approx(2 * one.miles[-1])
    assert two.seconds[-1] == pytest.approx(2 * one.seconds[-1])


def test_gross_weight_is_capped_at_the_federal_limit(monkeypatch):
    data = recorded("valhalla_dallas_fort_worth.json")
    sent = {}
    monkeypatch.setattr(valhalla, "fetch_json", lambda *_, **kwargs: sent.update(kwargs) or data)
    valhalla.alternates(DALLAS, FORT_WORTH, 80_000, monotonic() + 5)
    assert sent["json"]["costing_options"]["truck"]["weight"] == 36.29


def test_truck_via_over_the_distance_limit_is_two_requests(monkeypatch):
    data = recorded("valhalla_dallas_fort_worth.json")
    bodies = []
    monkeypatch.setattr(
        valhalla, "fetch_json", lambda *_, json, **__: bodies.append(json["locations"]) or data
    )
    chicago, denver = Point(41.8781, -87.6298), Point(39.7392, -104.9903)
    valhalla.through(chicago, Point(41.2, -96.1), denver, 10_000, monotonic() + 5)
    valhalla.through(chicago, Point(39.0, -94.6), denver, 10_000, monotonic() + 5)
    assert [len(locations) for locations in bodies] == [3, 2, 2]
    assert bodies[0][1]["type"] == "through"


def test_osrm_response_matches_provider_totals(monkeypatch):
    data = recorded("osrm_dallas_fort_worth.json")
    monkeypatch.setattr(osrm, "fetch_json", lambda *_, **__: data)
    paths = osrm.alternates(DALLAS, FORT_WORTH, monotonic() + 5)
    assert len(paths) == len(data["routes"])
    assert_consistent(paths[0])
    assert paths[0].miles[-1] == pytest.approx(data["routes"][0]["distance"] / 1609.344, abs=0.05)
    assert paths[0].seconds[-1] == pytest.approx(data["routes"][0]["duration"], abs=1)


def test_simplify_limits_vertices_and_keeps_miles_and_seconds():
    winding = [Point(40 + 0.05 * sin(i / 2), -120 + i * 0.005) for i in range(8000)]
    path = build_path([Step(winding, 5000, 300_000, ())])
    assert len(path.points) > MAX_VERTICES
    small = simplify(path)
    assert len(small.points) <= MAX_VERTICES
    assert (small.miles[-1], small.seconds[-1]) == (path.miles[-1], path.seconds[-1])
    original = dict(zip(path.points, zip(path.miles, path.seconds, strict=True), strict=True))
    for point, mile, second in zip(small.points, small.miles, small.seconds, strict=True):
        assert original[point] == (mile, second)


def test_point_at_interpolates():
    path = build_path([Step([Point(40, -100), Point(40, -102)], 100, 3600, ())])
    assert point_at(path, 25).lon == pytest.approx(-100.5)
    assert point_at(path, 0) == Point(40, -100)
    assert point_at(path, 100) == Point(40, -102)


def test_simplify_keeps_the_time_spent_on_a_slow_stretch_of_straight_road():
    slow = Step([Point(40, -100), Point(40, -99.81)], miles=10, seconds=1800, roads=())
    fast = Step([Point(40, -99.81), Point(40, -98.86)], miles=50, seconds=3000, roads=())
    path = simplify(build_path([slow, fast]))
    assert path.seconds[path.miles.index(10)] == 1800
