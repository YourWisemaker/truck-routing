"""Types shared by routing, weather and risk code."""

from dataclasses import dataclass


@dataclass(frozen=True, slots=True)  # slots: a long trip holds hundreds of thousands
class Point:
    lat: float
    lon: float


@dataclass(frozen=True)
class Route:
    """A drivable path. The three tuples are parallel: one entry per vertex."""

    name: str
    points: tuple[Point, ...]
    miles: tuple[float, ...]  # cumulative from the origin, starts at 0
    seconds: tuple[float, ...]  # cumulative driving time, starts at 0

    @property
    def distance_mi(self) -> float:
        return self.miles[-1]

    @property
    def duration_s(self) -> float:
        return self.seconds[-1]


@dataclass(frozen=True)
class RouteSet:
    routes: tuple[Route, ...]  # 1 to 3 distinct routes
    truck_profile: bool
    complete: bool = True  # False when an outage cut the search for alternatives short


class UpstreamError(Exception):
    """A third-party failure the user should see. `code` matches docs/api-contract.md."""

    def __init__(self, code: str, message: str, status: int = 503):
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status
