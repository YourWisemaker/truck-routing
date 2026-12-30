import json
from datetime import UTC, datetime, timedelta

import pytest

from planner.validation import InvalidInput, parse_plan, parse_trip

NOW = datetime(2027, 1, 1, 12, tzinfo=UTC)
VALID = {
    "origin": {"lat": 41.8781, "lon": -87.6298},
    "destination": {"lat": 39.7392, "lon": -104.9903},
    "departure": "2027-01-02T14:00:00Z",
    "load_lb": 42000,
    "interval_mi": 25,
}


def body(**changes):
    return json.dumps(VALID | changes).encode()


def errors(raw, parse=parse_plan):
    with pytest.raises(InvalidInput) as error:
        parse(raw, NOW)
    return error.value.fields


def test_valid_plan():
    trip, interval = parse_plan(body(), NOW)
    assert interval == 25
    assert trip.departure == datetime(2027, 1, 2, 14, tzinfo=UTC)
    assert (trip.origin.lat, trip.destination.lon, trip.load_lb) == (41.8781, -104.9903, 42000)


def test_offsets_become_utc():
    trip, _ = parse_plan(body(departure="2027-01-02T08:00:00.5-06:00"), NOW)
    assert trip.departure == datetime(2027, 1, 2, 14, tzinfo=UTC)


def test_every_bad_field_is_reported_at_once():
    assert set(errors(b"{}")) == set(VALID)


def test_heatmap_ignores_interval():
    assert parse_trip(body(interval_mi="nonsense"), NOW).load_lb == 42000


@pytest.mark.parametrize("raw", [b"", b"not json", b"[]", b"null", b"\xff\xfe"])
def test_body_must_be_an_object(raw):
    assert errors(raw) == {}


@pytest.mark.parametrize(
    ("field", "value"),
    [
        *(("load_lb", v) for v in (0, -1, 80_001, "42000", True, None, float("nan"), float("inf"))),
        *(("interval_mi", v) for v in (0, 15, "25", True, None, float("nan"), [25])),
        *(("origin", v) for v in (None, "Denver", [1, 2], {}, {"lat": 91, "lon": 0})),
        ("origin", {"lat": float("nan"), "lon": 0}),
        ("origin", {"lat": True, "lon": 0}),
        ("destination", {"lat": 0, "lon": -181}),
        ("destination", {"lat": "39", "lon": -104}),
        ("destination", VALID["origin"]),
        *(("departure", v) for v in (None, 5, "", "soon", "2027-01-02T14:00:00")),
        ("departure", "0001-01-01T00:00:00+23:00"),
        ("departure", "9999-12-31T23:59:59-23:00"),
    ],
)
def test_bad_values(field, value):
    fields = errors(body(**{field: value}))
    assert list(fields) == [field]
    assert fields[field].endswith(".")


@pytest.mark.parametrize(
    ("offset", "valid"),
    [
        (-timedelta(hours=1), True),
        (-timedelta(hours=1, seconds=1), False),
        (timedelta(days=10), True),
        (timedelta(days=10, seconds=1), False),
    ],
)
def test_departure_range(offset, valid):
    raw = body(departure=(NOW + offset).isoformat())
    if valid:
        parse_plan(raw, NOW)
    else:
        assert list(errors(raw)) == ["departure"]


def test_load_limit_is_inclusive():
    assert parse_plan(body(load_lb=80_000), NOW)[0].load_lb == 80_000
