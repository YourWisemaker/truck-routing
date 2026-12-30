from math import ceil, floor

import pytest

from planner.domain import Point
from planner.geo import distance_mi
from planner.heatmap import CORRIDOR_MI, NODE_BUDGET, lattice
from planner.weather import snap
from tests.helpers import straight_route


@pytest.mark.parametrize("miles", [5, 200, 1000, 3000])
def test_lattice_fits_the_budget_and_surrounds_the_route(miles):
    routes = [straight_route(miles, lat=lat, vertices=50) for lat in (38.1, 40.3)]
    step, nodes = lattice(routes)
    assert len(nodes) <= NODE_BUDGET
    assert len(set(nodes)) == len(nodes)
    for point in (p for route in routes for p in route.points):
        for row in (floor(point.lat / step), ceil(point.lat / step)):
            for column in (floor(point.lon / step), ceil(point.lon / step)):
                assert snap(Point(row * step, column * step), step) in nodes


def test_step_grows_with_the_trip():
    short, _ = lattice([straight_route(100)])
    long, _ = lattice([straight_route(3000, vertices=300)])
    assert short == 0.25
    assert long > short


def test_fine_lattice_covers_the_corridor_and_no_more():
    route = straight_route(100, vertices=101)
    step, nodes = lattice([route])
    nearest = [min(distance_mi(n, p) for p in route.points) for n in nodes]
    assert max(nearest) <= CORRIDOR_MI + 1
    assert Point(40.5, -91.0) in nodes  # 35 miles north of the road
