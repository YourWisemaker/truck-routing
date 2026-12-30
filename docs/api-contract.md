# API contract

Frozen interface between `frontend/` and `backend/`. Change this file first, then both sides.

Conventions: every time is UTC ISO 8601 (`2027-01-02T14:00:00Z`). Coordinates in JSON objects are `lat`, `lon`. Route geometry is GeoJSON order `[lon, lat]`. Distances are miles, durations are seconds, wind is mph, rain and snow are in/hr.

Risk levels: `0` Low, `1` Moderate, `2` High, `3` Severe, `4` No Travel, `null` unknown (no forecast).

Errors: non-2xx with `{"error": {"code": "string", "message": "human text", "fields": {"departure": "..."}}}`. `fields` appears only with `invalid_input` (400). Other codes: `no_route` (422), `routing_unavailable` (503), `weather_unavailable` (503), `weather_rate_limited` (503).

`no_route` also covers identical places. Wrong paths, methods and crashes answer in the same shape with `not_found`, `method_not_allowed` and `internal_error`.

## GET /api/health
`{"status": "ok"}`. No upstream calls. The frontend pings it on load to wake the free Render instance.

## POST /api/plan
Request (the same trip fields are used by `/api/heatmap`):
```json
{
  "origin": {"lat": 41.8781, "lon": -87.6298},
  "destination": {"lat": 39.7392, "lon": -104.9903},
  "departure": "2027-01-02T14:00:00Z",
  "load_lb": 42000,
  "interval_mi": 25
}
```
`interval_mi` is 10, 25 or 50. `load_lb` is above 0 and at most 80000. `departure` runs from one hour ago to 10 days ahead.

Response:
```json
{
  "routes": [
    {
      "id": "r1",
      "name": "via I-80 W, I-76 W",
      "distance_mi": 1017.2,
      "duration_s": 56880,
      "arrival": "2027-01-03T05:48:00Z",
      "geometry": [[-87.6298, 41.8781], [-87.6301, 41.8779]],
      "segments": [{"start_index": 0, "end_index": 412, "level": 1}],
      "checkpoints": [
        {
          "mile": 25.0, "lat": 41.7, "lon": -88.0, "eta": "2027-01-02T14:31:00Z",
          "wind_mph": 27.1, "rain_in_hr": 0.0, "snow_in_hr": 0.2,
          "levels": {"wind": 1, "rain": 0, "snow": 0},
          "level": 1,
          "load_adjusted": false
        }
      ],
      "summary": {
        "miles_by_level": {"low": 900.0, "moderate": 117.2, "high": 0.0, "severe": 0.0, "no_travel": 0.0, "unknown": 0.0},
        "average_risk": 0.12,
        "worst_level": 1
      },
      "rank": 1
    }
  ],
  "recommendation": {
    "route_id": "r1",
    "do_not_depart": false,
    "reason": "Lowest average risk (0.12 vs 0.31). No Severe or High miles on any route."
  },
  "truck_profile": true,
  "notices": ["Only 2 distinct routes exist for this trip."],
  "weather_grid_deg": 0.1
}
```
- `routes` stay in rank order, best first. An `id` belongs to a path, not a rank, so `r2` can be rank 1. Normally 3 entries.
- `average_risk` is mile-weighted over known miles, `null` when every mile is unknown. `worst_level` is `null` then too.
- Checkpoints start at mile 0, repeat every `interval_mi`, and include the destination.
- `segments` cover the whole geometry in order. `start_index` and `end_index` are inclusive and adjacent segments share a vertex. Vertices exist at every segment boundary.
- `load_adjusted` is true when a load rule raised the wind level.
- `do_not_depart` is true when every route has No Travel miles. `route_id` is then the least bad route.
- `truck_profile` is false when the trip was too long for the truck router and a car profile was used.

## POST /api/heatmap
Request: same body as `/api/plan`. `interval_mi` is ignored.

Response, hour `0` is departure:
```json
{
  "start": "2027-01-02T14:00:00Z",
  "hours": 49,
  "step_deg": 0.5,
  "nodes": [[41.75, -87.75], [41.75, -88.25]],
  "wind": [[12.1, 14.0]],
  "rain": [[0.0, 0.01]],
  "snow": [[0.0, 0.0]],
  "risk": [[0, 1]],
  "thresholds": {"wind": [25, 35, 45, 55], "rain": [0.1, 0.25, 0.5, 1.0], "snow": [0.5, 1.0, 2.0, 3.0]}
}
```
- `nodes` are `[lat, lon]` on a regular lattice of `step_deg`, only those near a route.
- `wind[h][n]`, `rain[h][n]`, `snow[h][n]`, `risk[h][n]`: hour `h`, node `n`. Values may be `null`. `risk` already includes the load rules.
- Wind is No Travel at or above its last threshold. Rain and snow are No Travel only above theirs.
- All 49 hours arrive in one response, so the slider makes no network calls.
