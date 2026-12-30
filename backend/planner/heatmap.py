"""Weather lattice around the routes for every hour from departure to 48 hours later."""

from collections.abc import Iterable
from math import ceil, cos, floor, radians

from planner import routing
from planner.domain import Point, Route
from planner.geo import distance_mi
from planner.risk import THRESHOLDS, assess
from planner.sampling import checkpoints
from planner.timefmt import iso_utc
from planner.validation import Trip
from planner.weather import HEATMAP_HOURS, HOUR, forecast_window, get_forecasts, snap

CORRIDOR_MI = 40
STEPS_DEG = (0.25, 0.3, 0.4, 0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0)
NODE_BUDGET = 170
ROUTE_SAMPLE_MI = 5
MILES_PER_DEGREE = 69.1


def build_heatmap(trip: Trip) -> dict:
    routes = routing.get_routes(trip.origin, trip.destination, trip.load_lb).routes
    departure = int(trip.departure.timestamp())
    last_eta = departure + ceil(max(route.duration_s for route in routes))
    step, nodes = lattice(routes)
    forecasts = get_forecasts(nodes, forecast_window(departure, last_eta))
    hours = [
        [forecasts[node].at(departure + hour * HOUR) for node in nodes]
        for hour in range(HEATMAP_HOURS + 1)
    ]
    return {
        "start": iso_utc(departure),
        "hours": len(hours),
        "step_deg": step,
        "nodes": [[node.lat, node.lon] for node in nodes],
        "wind": [[weather.wind_mph for weather in row] for row in hours],
        "rain": [[weather.rain_in_hr for weather in row] for row in hours],
        "snow": [[weather.snow_in_hr for weather in row] for row in hours],
        "risk": [[assess(*weather, trip.load_lb).level for weather in row] for row in hours],
        "thresholds": THRESHOLDS,
    }


def lattice(routes: Iterable[Route]) -> tuple[float, list[Point]]:
    """Finest lattice that fits the budget, or the coarsest one."""
    samples = {c.point for route in routes for c in checkpoints(route, ROUTE_SAMPLE_MI)}
    for step in STEPS_DEG:
        nodes = {node for sample in samples for node in _nodes_around(sample, step)}
        if len(nodes) <= NODE_BUDGET:
            break
    return step, sorted(nodes, key=lambda n: (n.lat, n.lon))


def _nodes_around(sample: Point, step: float) -> set[Point]:
    """Nodes in the corridor, plus the corners of the cell so a coarse grid still surrounds it."""
    lat_reach = CORRIDOR_MI / MILES_PER_DEGREE
    lon_reach = lat_reach / cos(radians(sample.lat))
    corner_rows = _indices(sample.lat, 0, step)
    corner_columns = _indices(sample.lon, 0, step)
    nodes = {_node(row, column, step) for row in corner_rows for column in corner_columns}
    nearby = {
        _node(row, column, step)
        for row in _indices(sample.lat, lat_reach, step)
        for column in _indices(sample.lon, lon_reach, step)
    }
    return nodes | {node for node in nearby if distance_mi(node, sample) <= CORRIDOR_MI}


def _node(row: int, column: int, step: float) -> Point:
    return snap(Point(row * step, column * step), step)


def _indices(degrees: float, reach: float, step: float) -> range:
    """Lattice indices spanning degrees +/- reach, always including the ones on either side."""
    return range(floor((degrees - reach) / step), ceil((degrees + reach) / step) + 1)
