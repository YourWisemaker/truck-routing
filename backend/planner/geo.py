"""Distance math on a spherical Earth."""

from math import asin, cos, radians, sin, sqrt

from planner.domain import Point

EARTH_RADIUS_MI = 3958.8


def distance_mi(a: Point, b: Point) -> float:
    lat_a, lat_b = radians(a.lat), radians(b.lat)
    h = (
        sin((lat_b - lat_a) / 2) ** 2
        + cos(lat_a) * cos(lat_b) * sin(radians(b.lon - a.lon) / 2) ** 2
    )
    return 2 * EARTH_RADIUS_MI * asin(sqrt(h))
