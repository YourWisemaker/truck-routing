import pytest

from planner.risk import assess, precipitation_level, wind_level


@pytest.mark.parametrize(
    ("mph", "level"),
    [
        (0, 0),
        (24.9, 0),
        (25, 1),
        (34.9, 1),
        (35, 2),
        (44.9, 2),
        (45, 3),
        (54.9, 3),
        (55, 4),
        (80, 4),
        (None, None),
    ],
)
def test_wind_bins(mph, level):
    assert wind_level(mph) == level


@pytest.mark.parametrize(
    ("kind", "in_hr", "level"),
    [
        ("rain", 0, 0),
        ("rain", 0.099, 0),
        ("rain", 0.10, 1),
        ("rain", 0.249, 1),
        ("rain", 0.25, 2),
        ("rain", 0.499, 2),
        ("rain", 0.50, 3),
        ("rain", 1.00, 3),
        ("rain", 1.001, 4),
        ("snow", 0, 0),
        ("snow", 0.499, 0),
        ("snow", 0.5, 1),
        ("snow", 0.999, 1),
        ("snow", 1.0, 2),
        ("snow", 1.999, 2),
        ("snow", 2.0, 3),
        ("snow", 3.0, 3),
        ("snow", 3.001, 4),
        ("snow", None, None),
    ],
)
def test_precipitation_bins(kind, in_hr, level):
    assert precipitation_level(kind, in_hr) == level


@pytest.mark.parametrize(
    ("mph", "load_lb", "level", "adjusted"),
    [
        (34.9, 80_000, 1, False),
        (35, 40_000, 2, False),
        (35, 40_001, 3, True),
        (44.9, 40_001, 3, True),
        (45, 30_000, 3, False),
        (45, 30_001, 4, True),
        (54.9, 30_001, 4, True),
        (54.9, 1, 3, False),
        (55, 1, 4, False),
        (55, 80_000, 4, False),
    ],
)
def test_load_rules(mph, load_lb, level, adjusted):
    result = assess(mph, 0, 0, load_lb)
    assert (result.level, result.levels["wind"], result.load_adjusted) == (level, level, adjusted)


def test_load_does_not_change_rain_or_snow():
    result = assess(0, 0.3, 2.5, 80_000)
    assert result.levels == {"wind": 0, "rain": 2, "snow": 3}
    assert result.level == 3
    assert not result.load_adjusted


@pytest.mark.parametrize(
    ("weather", "level"),
    [
        ((None, None, None), None),
        ((10, None, 0), None),
        ((50, 0, None), None),
        ((60, None, 0), 4),
        ((None, 0, 3.5), 4),
    ],
)
def test_missing_reading_is_unknown_unless_no_travel_is_certain(weather, level):
    assert assess(*weather, 10_000).level == level
