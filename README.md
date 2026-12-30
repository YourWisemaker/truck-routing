# Weather-aware truck routing

Compares three truck routes, grades the forecast at the hour the truck reaches each point, and says which one to take.

**Live app: https://truckrouting.wisemaker.web.id**

The API runs on a free Render instance that sleeps when idle. The first visit can take about a minute to wake it, and the page says so.

![Sacramento to Salt Lake City during a Sierra snowstorm](docs/images/app.png)

## What it does
- Three distinct routes for a loaded truck (Valhalla truck profile). Trips over 1,500 km fall back to a car router, and the app tells you.
- A checkpoint every 10, 25 or 50 miles, each with its own ETA, wind, rain, snow and risk level.
- The brief's risk table and load rules, with the ranking: No Travel miles, Severe miles, High miles, average risk, travel time.
- A heatmap along the corridor with a 0 to 48 hour slider. All 49 hours load once, so dragging makes no network calls.

## Two readings of the brief worth knowing
- **No Travel miles rank first.** The brief's list starts at Severe. Read literally, a route with No Travel miles and no Severe miles would win. If every route has No Travel miles, the app says "Do not depart".
- **Hour 0 on the slider is departure**, not now, so the map matches the trip being planned.

## Run it locally
Needs Python 3.13 with [uv](https://docs.astral.sh/uv/), Node 24 and pnpm. No API keys.

```bash
cd backend && uv sync && DEBUG=1 uv run python -m django runserver --settings config.settings
cd frontend && pnpm install && pnpm dev      # http://localhost:5173
```

`pnpm dev:mock` runs the web app alone with a built-in storm. Add `?scenario=blocked` to see "Do not depart".

## Tests
```bash
cd backend && uv run pytest                  # no network
cd backend && uv run pytest -m live          # calls the real APIs
cd frontend && pnpm test && pnpm lint && pnpm build
```

## Layout
| Path | What is there |
|---|---|
| `backend/planner/risk.py` | Thresholds and load rules |
| `backend/planner/recommendation.py` | Summaries, ranking, the reason sentence |
| `backend/planner/sampling.py` | Checkpoints, ETAs, which miles each checkpoint covers |
| `backend/planner/weather.py` | Forecast lookup, grid, cache |
| `backend/planner/routing/` | Valhalla, OSRM, picking distinct alternates |
| `frontend/src/map/` | MapLibre layers and the heatmap canvas |
| `frontend/src/lib/` | Time zones, interpolation, risk colors |
| `frontend/api/weather.ts` | Forecast relay on Vercel |

## Docs
[PRD](docs/PRD.md), [architecture](docs/architecture.md), [API contract](docs/api-contract.md), [decision records](docs/adr/README.md), [build plan](docs/plan.md).

## Known limits
- Driving time only. No rest breaks, traffic or closures, so real arrivals on long trips are later.
- Wind is sustained wind, not gusts.
- Routing, place search and weather are free public services with shared limits and no uptime promise.
- The full list is in the [PRD](docs/PRD.md#9-known-limitations).

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Routes and map data © OpenStreetMap contributors.
