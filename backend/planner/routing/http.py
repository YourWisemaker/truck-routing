"""Shared HTTP call for the routing providers."""

from time import monotonic

import requests

from planner.domain import UpstreamError

USER_AGENT = "truck-routing-demo/1.0"
CALL_TIMEOUT_S = 12


def fetch_json(method: str, url: str, deadline: float, **kwargs) -> dict:
    """Return the JSON body, including 4xx bodies, which hold the provider's own error code."""
    remaining = deadline - monotonic()
    if remaining <= 0:
        raise unavailable()
    try:
        response = requests.request(
            method,
            url,
            headers={"User-Agent": USER_AGENT},
            timeout=min(CALL_TIMEOUT_S, remaining),
            **kwargs,
        )
        body = response.json()
    except requests.RequestException as error:
        raise unavailable() from error
    if response.status_code not in (200, 400) or not isinstance(body, dict):
        raise unavailable()
    return body


def unavailable() -> UpstreamError:
    return UpstreamError(
        "routing_unavailable", "The routing service is not responding. Try again in a minute."
    )


def no_route() -> UpstreamError:
    return UpstreamError("no_route", "No drivable route connects these two places.", status=422)
