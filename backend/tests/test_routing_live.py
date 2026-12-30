"""Real trips against the public servers. Run with: uv run pytest -m live"""

from concurrent.futures import ThreadPoolExecutor
from itertools import pairwise

import pytest
from django.core.cache import cache

from planner.domain import Point
from planner.routing import get_routes
from planner.routing.path import MAX_VERTICES

pytestmark = pytest.mark.live

CITIES = {
    "Dallas": Point(32.7767, -96.797),
    "Fort Worth": Point(32.7555, -97.3308),
    "Houston": Point(29.7604, -95.3698),
    "Chicago": Point(41.8781, -87.6298),
    "Denver": Point(39.7392, -104.9903),
    "New York": Point(40.7128, -74.006),
    "Boston": Point(42.3601, -71.0589),
    "Seattle": Point(47.6062, -122.3321),
    "Miami": Point(25.7617, -80.1918),
    "Los Angeles": Point(34.0522, -118.2437),
}
TRIPS = {
    ("Dallas", "Houston"): True,
    ("Chicago", "Denver"): True,
    ("New York", "Boston"): True,
    ("Dallas", "Fort Worth"): True,
    ("Seattle", "Miami"): False,
    ("Los Angeles", "New York"): False,
}


@pytest.fixture(scope="module")
def plans():
    """All trips, two at a time: the servers rate limit anything wider."""
    cache.clear()
    with ThreadPoolExecutor(2) as pool:
        return {
            trip: pool.submit(get_routes, CITIES[trip[0]], CITIES[trip[1]], 42_000)
            for trip in TRIPS
        }


@pytest.mark.parametrize(("trip", "truck_profile"), TRIPS.items(), ids=map("-".join, TRIPS))
def test_trip_has_three_distinct_routes(plans, trip, truck_profile):
    result = plans[trip].result()
    assert len({route.name for route in result.routes}) == 3
    assert result.truck_profile is truck_profile
    durations = [route.duration_s for route in result.routes]
    assert durations == sorted(durations)
    for route in result.routes:
        assert 2 <= len(route.points) <= MAX_VERTICES
        assert len(route.points) == len(route.miles) == len(route.seconds)
        assert all(a <= b for a, b in pairwise(route.miles))
        assert all(a <= b for a, b in pairwise(route.seconds))
