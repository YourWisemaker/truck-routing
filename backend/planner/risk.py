"""Risk rules from the brief. Pure functions, no I/O.

Levels: 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel, None unknown.
"""

from bisect import bisect_right
from dataclasses import dataclass

LOW, MODERATE, HIGH, SEVERE, NO_TRAVEL = range(5)

# Lower bound of Moderate, High, Severe and No Travel.
THRESHOLDS = {
    "wind": (25, 35, 45, 55),
    "rain": (0.10, 0.25, 0.50, 1.00),
    "snow": (0.5, 1.0, 2.0, 3.0),
}

# Base wind level -> (load that must be exceeded, raised level).
LOAD_RULES = {HIGH: (40_000, SEVERE), SEVERE: (30_000, NO_TRAVEL)}


@dataclass(frozen=True)
class Assessment:
    levels: dict[str, int | None]
    level: int | None
    load_adjusted: bool


def wind_level(mph: float | None) -> int | None:
    return None if mph is None else bisect_right(THRESHOLDS["wind"], mph)


def precipitation_level(kind: str, in_hr: float | None) -> int | None:
    """Unlike wind (>= 55), rain and snow are No Travel only strictly above the last bound."""
    if in_hr is None:
        return None
    *bounds, no_travel_above = THRESHOLDS[kind]
    return NO_TRAVEL if in_hr > no_travel_above else bisect_right(bounds, in_hr)


def apply_load(level: int | None, load_lb: float) -> int | None:
    if level not in LOAD_RULES:
        return level
    limit_lb, raised = LOAD_RULES[level]
    return raised if load_lb > limit_lb else level


def worst(levels: list[int | None]) -> int | None:
    """A missing reading could hide anything, so it only loses to a known No Travel."""
    if NO_TRAVEL in levels:
        return NO_TRAVEL
    return None if None in levels else max(levels)


def assess(
    wind_mph: float | None, rain_in_hr: float | None, snow_in_hr: float | None, load_lb: float
) -> Assessment:
    base_wind = wind_level(wind_mph)
    levels = {
        "wind": apply_load(base_wind, load_lb),
        "rain": precipitation_level("rain", rain_in_hr),
        "snow": precipitation_level("snow", snow_in_hr),
    }
    return Assessment(
        levels=levels,
        level=worst(list(levels.values())),
        load_adjusted=levels["wind"] != base_wind,
    )
