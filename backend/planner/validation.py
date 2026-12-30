"""Turns a request body into typed values, or one InvalidInput listing every bad field."""

import json
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

from planner.domain import Point
from planner.geo import distance_mi

INTERVALS_MI = (10, 25, 50)
MAX_LOAD_LB = 80_000
MAX_PAST = timedelta(hours=1)
MAX_AHEAD = timedelta(days=10)
MIN_TRIP_MI = 0.1


@dataclass(frozen=True)
class Trip:
    origin: Point
    destination: Point
    departure: datetime
    load_lb: float


class InvalidInput(Exception):
    def __init__(self, message: str, fields: dict[str, str]):
        super().__init__(message)
        self.message = message
        self.fields = fields


def parse_trip(body: bytes, now: datetime) -> Trip:
    return Trip(**_parse(body, _trip_parsers(now)))


def parse_plan(body: bytes, now: datetime) -> tuple[Trip, int]:
    values = _parse(body, _trip_parsers(now) | {"interval_mi": _interval})
    interval_mi = values.pop("interval_mi")
    return Trip(**values), interval_mi


def _trip_parsers(now: datetime) -> dict[str, Callable]:
    return {
        "origin": _point,
        "destination": _point,
        "departure": lambda value: _departure(value, now),
        "load_lb": _load,
    }


def _parse(body: bytes, parsers: dict[str, Callable]) -> dict:
    try:
        data = json.loads(body)
    except (ValueError, RecursionError):
        data = None
    if not isinstance(data, dict):
        raise InvalidInput("The request body must be a JSON object.", {})

    values, errors = {}, {}
    for name, parse in parsers.items():
        try:
            values[name] = parse(data.get(name))
        except ValueError as error:
            errors[name] = str(error)
    if not errors and distance_mi(values["origin"], values["destination"]) < MIN_TRIP_MI:
        errors["destination"] = "Destination must be different from the origin."
    if errors:
        raise InvalidInput("Check the highlighted fields.", errors)
    return values


def _is_number(value: object) -> bool:
    return isinstance(value, int | float) and not isinstance(value, bool)


def _point(value: object) -> Point:
    if not isinstance(value, dict):
        raise ValueError("Pick a place from the list.")
    lat, lon = value.get("lat"), value.get("lon")
    # NaN and Infinity fail the range checks.
    if not (_is_number(lat) and -90 <= lat <= 90 and _is_number(lon) and -180 <= lon <= 180):
        raise ValueError("Latitude must be -90 to 90 and longitude -180 to 180.")
    return Point(float(lat), float(lon))


def _departure(value: object, now: datetime) -> datetime:
    try:
        departure = datetime.fromisoformat(value)
    except (TypeError, ValueError):
        raise ValueError("Enter a date and time, like 2027-01-02T14:00:00Z.") from None
    if departure.tzinfo is None:
        raise ValueError("Departure needs a time zone, like the Z in 2027-01-02T14:00:00Z.")
    if not now - MAX_PAST <= departure <= now + MAX_AHEAD:
        raise ValueError("Departure must be between one hour ago and 10 days from now.")
    return departure.astimezone(UTC).replace(microsecond=0)


def _load(value: object) -> float:
    if not (_is_number(value) and 0 < value <= MAX_LOAD_LB):
        raise ValueError(f"Load must be above 0 and at most {MAX_LOAD_LB:,} lb.")
    return value


def _interval(value: object) -> int:
    if not (_is_number(value) and value in INTERVALS_MI):
        raise ValueError("Interval must be 10, 25 or 50 miles.")
    return int(value)
