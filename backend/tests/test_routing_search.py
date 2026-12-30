"""The whole search with faked providers: which calls are made, and what failures do."""

from unittest.mock import Mock

import pytest
import requests
from django.core.cache import cache

from planner.domain import Point, UpstreamError
from planner.routing import PARTIAL_CACHE_S, get_routes, osrm, valhalla
from planner.routing.http import no_route, unavailable
from tests.test_routing_alternatives import NORTH, SOUTH, STRAIGHT, drive

ORIGIN, DESTINATION = Point(40, -100), Point(40, -96)
FAR_DESTINATION = Point(40, -75)


@pytest.fixture(autouse=True)
def empty_cache():
    cache.clear()


@pytest.fixture
def truck(monkeypatch):
    """Fake Valhalla: one route, no alternates, every via-point lands on the same road."""
    fake = Mock()
    fake.alternates.return_value = [STRAIGHT]
    fake.through.return_value = STRAIGHT
    monkeypatch.setattr(valhalla, "alternates", fake.alternates)
    monkeypatch.setattr(valhalla, "through", fake.through)
    return fake


def by_costing(truck_paths, car_paths):
    return lambda *args: car_paths if args[-1] == "auto" else truck_paths


def test_three_truck_alternates_need_one_call(truck):
    truck.alternates.return_value = [SOUTH, STRAIGHT, NORTH]
    result = get_routes(ORIGIN, DESTINATION, 40_000)
    assert [route.duration_s for route in result.routes] == pytest.approx([14400, 16200, 18000])
    assert result.truck_profile
    assert truck.alternates.call_count == 1
    assert not truck.through.called


def test_car_corridors_are_driven_again_as_a_truck(truck):
    truck.alternates.side_effect = by_costing([STRAIGHT], [STRAIGHT, NORTH, SOUTH])
    truck.through.side_effect = [NORTH, SOUTH]
    result = get_routes(ORIGIN, DESTINATION, 40_000)
    assert len(result.routes) == 3
    vias = sorted(call.args[1].lat for call in truck.through.call_args_list)
    assert vias == pytest.approx([39.5, 40.5], abs=0.05)


def test_most_different_car_corridor_is_tried_first(truck):
    half_shared = drive((40, -100), (40, -98), (39.5, -97), (40, -96))
    truck.alternates.side_effect = by_costing([STRAIGHT, NORTH], [half_shared, SOUTH])
    truck.through.return_value = SOUTH
    assert len(get_routes(ORIGIN, DESTINATION, 40_000).routes) == 3
    assert truck.through.call_count == 1
    via = truck.through.call_args.args[1]
    assert (via.lat, via.lon) == pytest.approx((39.5, -98), abs=0.1)


def test_only_one_route_exists(truck):
    result = get_routes(ORIGIN, DESTINATION, 40_000)
    assert len(result.routes) == 1
    get_routes(ORIGIN, DESTINATION, 40_000)
    assert truck.through.call_count == 4  # two offsets on two sides, then cached


def test_failing_candidates_keep_the_held_route_and_are_cached_briefly(truck, monkeypatch):
    stored = Mock(wraps=cache.set)
    monkeypatch.setattr(cache, "set", stored)
    truck.alternates.side_effect = by_costing([STRAIGHT], [NORTH])
    truck.through.side_effect = unavailable()
    assert len(get_routes(ORIGIN, DESTINATION, 40_000).routes) == 1
    assert stored.call_args.args[2] == PARTIAL_CACHE_S


def test_an_outage_marks_the_search_incomplete_but_an_unreachable_via_point_does_not(truck):
    truck.through.side_effect = unavailable()
    assert not get_routes(ORIGIN, DESTINATION, 40_000).complete
    cache.clear()
    truck.through.side_effect = no_route()
    assert get_routes(ORIGIN, DESTINATION, 40_000).complete


def test_spur_candidate_is_retried_at_its_base_then_dropped(truck):
    via = Point(40.306, -98)
    spur = drive((40, -100), (40, -98), (40.306, -98), (40, -98), (40, -96), hours=4.5)
    truck.through.side_effect = lambda origin, via, *rest: spur
    assert len(get_routes(ORIGIN, DESTINATION, 40_000).routes) == 1
    vias = [call.args[1] for call in truck.through.call_args_list]
    assert any(point.lat == pytest.approx(via.lat, abs=0.01) for point in vias)
    assert any(point.lat == pytest.approx(40, abs=0.02) for point in vias)


def test_long_trip_uses_the_car_router(truck, monkeypatch):
    monkeypatch.setattr(osrm, "alternates", lambda *_: [STRAIGHT, NORTH, SOUTH])
    result = get_routes(ORIGIN, FAR_DESTINATION, 40_000)
    assert len(result.routes) == 3
    assert not result.truck_profile
    assert not truck.alternates.called


def test_cache_key_rounds_the_load_up(truck):
    truck.alternates.return_value = [STRAIGHT, NORTH, SOUTH]
    get_routes(ORIGIN, DESTINATION, 40_001)
    get_routes(ORIGIN, DESTINATION, 41_000)
    assert truck.alternates.call_count == 1
    assert truck.alternates.call_args.args[2] == 41_000


def test_same_place_is_no_route(truck):
    with pytest.raises(UpstreamError) as caught:
        get_routes(ORIGIN, ORIGIN, 40_000)
    assert (caught.value.code, caught.value.status) == ("no_route", 422)


def answer(status: int, body) -> Mock:
    return Mock(status_code=status, json=Mock(return_value=body))


@pytest.mark.parametrize(
    ("destination", "response", "code", "status"),
    [
        (DESTINATION, answer(400, {"error_code": 442}), "no_route", 422),
        (DESTINATION, answer(400, {"error_code": 171}), "no_route", 422),
        (DESTINATION, answer(400, {"error_code": 100}), "routing_unavailable", 503),
        (DESTINATION, answer(429, {}), "routing_unavailable", 503),
        (DESTINATION, answer(200, {"trip": None}), "routing_unavailable", 503),
        (FAR_DESTINATION, answer(200, {"code": "Ok", "routes": [{}]}), "routing_unavailable", 503),
        (FAR_DESTINATION, answer(400, {"code": "NoRoute"}), "no_route", 422),
        (FAR_DESTINATION, answer(400, {"code": "InvalidQuery"}), "routing_unavailable", 503),
        (FAR_DESTINATION, answer(502, {}), "routing_unavailable", 503),
        (DESTINATION, requests.Timeout(), "routing_unavailable", 503),
        (DESTINATION, requests.JSONDecodeError("html", "", 0), "routing_unavailable", 503),
    ],
)
def test_upstream_failures_become_contract_errors(monkeypatch, destination, response, code, status):
    monkeypatch.setattr(requests, "request", Mock(side_effect=[response]))
    with pytest.raises(UpstreamError) as caught:
        get_routes(ORIGIN, destination, 40_000)
    assert (caught.value.code, caught.value.status) == (code, status)
