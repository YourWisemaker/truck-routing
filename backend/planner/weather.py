"""Hourly forecasts from Open-Meteo: snapped to a grid, batched, cached per grid point."""

import logging
import time
from collections.abc import Iterable, Sequence
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import UTC, datetime
from typing import NamedTuple

import requests
from django.conf import settings
from django.core.cache import caches

from planner.domain import Point, UpstreamError

logger = logging.getLogger(__name__)

HOUR = 3600
DAY = 24 * HOUR
HORIZON_DAYS = 15  # Open-Meteo rejects the whole request past this many days after today (UTC)
HEATMAP_HOURS = 48
BATCH_SIZE = 100
MAX_CONCURRENT_BATCHES = 4
CACHE_SECONDS = 30 * 60
TIMEOUT_SECONDS = (5, 15)


class Weather(NamedTuple):
    wind_mph: float | None
    rain_in_hr: float | None
    snow_in_hr: float | None


class Window(NamedTuple):
    """Unix times of the first and last forecast hour."""

    start: int
    end: int


@dataclass(frozen=True)
class Forecast:
    """Parallel hourly series. The first entry is at `start`."""

    start: int
    wind: Sequence[float | None]
    rain: Sequence[float | None]
    snow: Sequence[float | None]

    def at(self, timestamp: int) -> Weather:
        """Wind is a reading at the hour. Rain and snow are totals of the hour before it."""
        offset = timestamp - self.start
        nearest_hour = (offset + HOUR // 2) // HOUR
        hour_ending = -(-offset // HOUR)
        return Weather(
            _value(self.wind, nearest_hour),
            _value(self.rain, hour_ending),
            _value(self.snow, hour_ending),
        )


def _value(series: Sequence[float | None], index: int) -> float | None:
    return series[index] if 0 <= index < len(series) else None


def forecast_window(departure: int, last_eta: int, now: float | None = None) -> Window:
    """Whole UTC days covering the trip and the heatmap.

    Plan and heatmap requests for one trip get the same window, so they share cached points.
    """
    now = time.time() if now is None else now
    last_needed = max(departure + HEATMAP_HOURS * HOUR, last_eta) + HOUR
    horizon = _day_start(now) + HORIZON_DAYS * DAY
    end_day = min(_day_start(last_needed), horizon)
    return Window(_day_start(departure), end_day + 23 * HOUR)


def _day_start(timestamp: float) -> int:
    return int(timestamp // DAY) * DAY


def snap(point: Point, step: float) -> Point:
    """Nearest grid node, rounded so the same node is always the same cache key."""
    return Point(
        round(round(point.lat / step) * step, 4),
        round(round(point.lon / step) * step, 4),
    )


def finest_step(points: Sequence[Point], steps: Sequence[float], budget: int) -> float:
    """First step whose unique grid nodes fit the budget, or the coarsest one."""
    for step in steps:
        if len({snap(point, step) for point in points}) <= budget:
            return step
    return steps[-1]


def get_forecasts(points: Iterable[Point], window: Window) -> dict[Point, Forecast]:
    cache = caches["weather"]
    # Sorted so the same trip sends the same URLs, which the relay's CDN can then cache.
    keys = {
        point: f"{point.lat},{point.lon},{window.start},{window.end}"
        for point in sorted(set(points), key=lambda p: (p.lat, p.lon))
    }
    cached = cache.get_many(keys.values())
    found = {point: cached[key] for point, key in keys.items() if key in cached}
    missing = [point for point in keys if point not in found]
    batches = [missing[i : i + BATCH_SIZE] for i in range(0, len(missing), BATCH_SIZE)]

    def fetch_and_cache(batch: list[Point]) -> dict[Point, Forecast]:
        fetched = dict(zip(batch, fetch_open_meteo(batch, window), strict=True))
        cache.set_many({keys[p]: forecast for p, forecast in fetched.items()}, CACHE_SECONDS)
        return fetched

    with ThreadPoolExecutor(MAX_CONCURRENT_BATCHES) as pool:
        for fetched in pool.map(fetch_and_cache, batches):
            found.update(fetched)
    return found


def fetch_open_meteo(points: list[Point], window: Window) -> list[Forecast]:
    """One forecast per point, in order. The only function that knows the provider."""
    params = {
        "latitude": ",".join(str(p.lat) for p in points),
        "longitude": ",".join(str(p.lon) for p in points),
        "hourly": "wind_speed_10m,rain,showers,snowfall",
        "wind_speed_unit": "mph",
        "precipitation_unit": "inch",  # snowfall is then inches of snow, not of melted water
        "timeformat": "unixtime",
        "timezone": "GMT",
        "start_hour": _iso_hour(window.start),
        "end_hour": _iso_hour(window.end),
    }
    try:
        response = _get(params)
        if response.status_code == 429 and "Minutely" in response.text:
            # A few long trips in a row can use up the minute. The next one starts a new count.
            time.sleep(61 - time.time() % 60)
            response = _get(params)
        if response.status_code == 429:
            logger.warning("Weather rate limit: %s", response.text[:200])
            raise UpstreamError(
                "weather_rate_limited",
                "The free weather service is over its request limit. Try again later.",
            )
        response.raise_for_status()
        body = response.json()
        # A single point comes back as a bare object.
        locations = body if isinstance(body, list) else [body]
        if len(locations) != len(points):
            raise ValueError(f"asked for {len(points)} points, got {len(locations)}")
        return [_parse(location["hourly"]) for location in locations]
    except (requests.RequestException, ValueError, KeyError, TypeError, IndexError) as error:
        logger.warning("Weather request failed: %s", error)
        raise UpstreamError(
            "weather_unavailable", "The weather service did not respond. Try again shortly."
        ) from error


def _get(params: dict) -> requests.Response:
    """Tries twice: Open-Meteo sometimes stalls a new connection, and one stall fails the plan."""

    def attempt() -> requests.Response:
        return requests.get(settings.WEATHER_API_URL, params=params, timeout=TIMEOUT_SECONDS)

    try:
        return attempt()
    except (requests.ConnectionError, requests.Timeout):
        return attempt()


def _iso_hour(timestamp: int) -> str:
    return datetime.fromtimestamp(timestamp, UTC).strftime("%Y-%m-%dT%H:%M")


def _parse(hourly: dict) -> Forecast:
    return Forecast(
        start=hourly["time"][0],
        wind=tuple(hourly["wind_speed_10m"]),
        rain=tuple(map(_total_rain, hourly["rain"], hourly["showers"])),
        snow=tuple(hourly["snowfall"]),
    )


def _total_rain(rain: float | None, showers: float | None) -> float | None:
    """Rounded to the source's precision: 0.01 + 0.09 must reach the 0.10 threshold."""
    return None if rain is None or showers is None else round(rain + showers, 3)
