"""Straight-line routes and a fake weather provider, so tests run without a network."""

from planner.domain import Point, Route
from planner.recommendation import Candidate, summarize
from planner.sampling import Span
from planner.weather import HOUR, Forecast


def straight_route(miles=100.0, mph=50, lat=40.0, vertices=11, name="via I-80 W") -> Route:
    """Heads west along one latitude at a constant speed, evenly spaced vertices."""
    marks = [miles * i / (vertices - 1) for i in range(vertices)]
    return Route(
        name=name,
        points=tuple(Point(lat, -90 - mile / 53) for mile in marks),
        miles=tuple(marks),
        seconds=tuple(mile / mph * 3600 for mile in marks),
    )


def candidate(duration_s=36_000, unknown=0.0, **miles) -> Candidate:
    """candidate(low=90, severe=10) is a 100 mile route."""
    levels = {"low": 0, "moderate": 1, "high": 2, "severe": 3, "no_travel": 4}
    spans, end = [], 0.0
    for level, length in [*((levels[name], mi) for name, mi in miles.items()), (None, unknown)]:
        if length:
            spans.append(Span(end, end + length, level))
            end += length
    return Candidate(summarize(spans), duration_s)


def constant_forecast(window, wind=10.0, rain=0.0, snow=0.0) -> Forecast:
    hours = (window.end - window.start) // HOUR + 1
    return Forecast(window.start, (wind,) * hours, (rain,) * hours, (snow,) * hours)
