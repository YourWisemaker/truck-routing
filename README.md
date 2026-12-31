# Weather-aware truck routing

Compares three truck routes, grades the forecast at the hour the truck reaches each point, and says which one to take.

**Live app: https://truckrouting.wisemaker.web.id**

The API runs on a free Render instance that sleeps when idle. The first visit can take about a minute to wake it, and the page says so.

![Sacramento to Salt Lake City during a Sierra snowstorm](docs/images/app.png)

**Contents:** [What it does](#what-it-does) · [Screenshots](#screenshots) · [How it works](#how-it-works) · [Risk rules](#risk-rules) · [Data and storage](#data-and-storage) · [API](#api) · [Project structure](#project-structure) · [Run it locally](#run-it-locally) · [Tests](#tests) · [Deployment](#deployment) · [Known limits](#known-limits)

## What it does
- Three distinct routes for a loaded truck (Valhalla truck profile). Trips over 1,500 km fall back to a car router, and the app tells you.
- A checkpoint every 10, 25 or 50 miles, each with its own ETA, wind, rain, snow and risk level.
- The brief's risk table and load rules, with the ranking: No Travel miles, Severe miles, High miles, average risk, travel time.
- A heatmap along the corridor with a 0 to 48 hour slider. All 49 hours load once, so dragging makes no network calls.

## Two readings of the brief worth knowing
- **No Travel miles rank first.** The brief's list starts at Severe. Read literally, a route with No Travel miles and no Severe miles would win. If every route has No Travel miles, the app says "Do not depart".
- **Hour 0 on the slider is departure**, not now, so the map matches the trip being planned.

## Screenshots

**The same trip with two loads.** Roswell to Albuquerque in high wind. At 42,000 lb two routes have No Travel miles. At 29,000 lb the same miles are Severe.

| 42,000 lb | 29,000 lb |
|---|---|
| ![Two of three routes have No Travel miles](docs/images/load-rules.png) | ![The same routes are Severe at worst](docs/images/load-rules-light.png) |

**Checkpoint detail and the wind layer.** Each checkpoint shows the forecast for the hour the truck arrives, and says when the load raised the level.

| Checkpoint | Wind, 9 hours after departure |
|---|---|
| ![Mile 50, wind 37.2 mph, Severe, raised for load weight](docs/images/checkpoint.png) | ![Wind shading over New Mexico](docs/images/wind.png) |

**Trip form, and the warning when no route is safe.** The second one uses the built-in mock storm.

| Trip form | Do not depart (mock data) |
|---|---|
| ![Trip form](docs/images/form.png) | ![Do not depart](docs/images/do-not-depart.png) |

**Phone**

<img src="docs/images/phone.png" width="280" alt="Results on a phone"> <img src="docs/images/phone-checkpoint.png" width="280" alt="Checkpoint detail on a phone">

## How it works

### Services

```mermaid
flowchart LR
  subgraph Vercel
    W[React app<br/>MapLibre]
    R[Weather relay<br/>api/weather.ts]
  end
  subgraph Render
    D[Django API]
    C[(In-memory cache)]
    D <--> C
  end
  W -->|plan, heatmap| D
  W -->|place search| P[Photon]
  W -->|map tiles| T[OpenFreeMap]
  D -->|truck routes| V[Valhalla]
  D -->|over 1,500 km| O[OSRM]
  D -->|forecast| R
  R --> M[Open-Meteo]
```

The relay exists because Open-Meteo limits calls per IP, and Render's shared IPs had none left ([ADR 0003](docs/adr/0003-weather.md)).

### One plan, step by step

```mermaid
sequenceDiagram
  actor Driver
  participant Web as React app
  participant API as Django API
  participant Router as Valhalla or OSRM
  participant Weather as Relay and Open-Meteo
  Driver->>Web: Origin, destination, departure, load
  Web->>Web: Convert origin local time to UTC
  Web->>API: POST /api/plan
  API->>Router: Routes and alternates
  Router-->>API: Shapes with time per road section
  API->>API: Checkpoint every 10, 25 or 50 miles, with ETA
  API->>Weather: Forecast for unique grid points
  Weather-->>API: Hourly wind, rain, snow
  API->>API: Grade risk, apply load rules, rank routes
  API-->>Web: Ranked routes and the reason
  Web->>API: POST /api/heatmap
  API-->>Web: 49 hours of corridor weather
  Driver->>Web: Drag the slider (no network calls)
```

### Getting to three distinct routes

The truck router often returns only one or two.

```mermaid
flowchart TD
  A[Trip] --> B{Over 1,500 km<br/>straight line?}
  B -->|Yes| O[OSRM car routes]
  B -->|No| V[Valhalla truck routes]
  V --> C{Three distinct?}
  C -->|No| D[Find car corridors not used yet<br/>and send the truck through them]
  D --> E{Three distinct?}
  O --> E
  E -->|No| F[Try detours either side of the middle]
  C -->|Yes| G[Return routes]
  E -->|Yes| G
  F --> G
```

A candidate counts when at least 20% of it runs more than about a mile from each route already held, it takes at most 1.4 times the fastest route, and it has no out-and-back spur. If fewer than three survive, the app says so.

## Risk rules

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind (mph) | under 25 | 25 to 35 | 35 to 45 | 45 to 55 | 55 and over |
| Rain (in/hr) | under 0.10 | 0.10 to 0.25 | 0.25 to 0.50 | 0.50 to 1.00 | over 1.00 |
| Snow (in/hr) | under 0.5 | 0.5 to 1.0 | 1.0 to 2.0 | 2.0 to 3.0 | over 3.0 |

A value on a shared edge takes the higher level. Exactly 1.00 rain and 3.0 snow stay Severe.

```mermaid
flowchart LR
  W[Wind level] --> L{Load rules}
  L -->|High wind and over 40,000 lb| S[Raise to Severe]
  L -->|Severe wind and over 30,000 lb| N[Raise to No Travel]
  L -->|Otherwise| K[Keep]
  S --> X[Worst of wind, rain, snow]
  N --> X
  K --> X
  RA[Rain level] --> X
  SN[Snow level] --> X
  X --> CP[Checkpoint level]
```

Each checkpoint's level covers the road halfway to its neighbours. Routes are then ranked by, in order:

1. Fewest No Travel miles
2. Fewest Severe miles (miles without a forecast count here)
3. Fewest High miles
4. Lowest average risk
5. Shortest driving time

## Data and storage

**There is no database.** A plan depends only on the trip and the current forecast, and the brief asks for no accounts or saved trips, so there is nothing to store ([ADR 0001](docs/adr/0001-stack-and-hosting.md)). Slow results are cached in memory and lost on restart:

| Cache | Key | Lifetime | Why |
|---|---|---|---|
| Routes | Both places, load rounded up to 1,000 lb | 24 hours, or 5 minutes if the router failed partway | Changing the interval doesn't search again |
| Forecasts | Grid point and time window | 30 minutes | Routes, intervals and the heatmap share points |
| Relay (Vercel CDN) | Request URL | 30 minutes | Survives an API restart |

This is the data behind one plan. It lives only for the length of a request.

```mermaid
erDiagram
  TRIP ||--|| PLAN : produces
  PLAN ||--|{ ROUTE : ranks
  PLAN ||--|| RECOMMENDATION : has
  ROUTE ||--|{ CHECKPOINT : "sampled into"
  ROUTE ||--|{ SEGMENT : "colored by"
  ROUTE ||--|| SUMMARY : has
  FORECAST ||--o{ CHECKPOINT : "graded for"
  TRIP {
    point origin
    point destination
    datetime departure
    number load_lb
  }
  ROUTE {
    string id
    string name
    number distance_mi
    number duration_s
    int rank
  }
  CHECKPOINT {
    number mile
    datetime eta
    number wind_mph
    number rain_in_hr
    number snow_in_hr
    int level
    bool load_adjusted
  }
  SEGMENT {
    int start_index
    int end_index
    int level
  }
  SUMMARY {
    map miles_by_level
    number average_risk
    int worst_level
  }
  FORECAST {
    point grid_point
    list wind
    list rain
    list snow
  }
  RECOMMENDATION {
    string route_id
    bool do_not_depart
    string reason
  }
```

## API

| Endpoint | What it does |
|---|---|
| `GET /api/health` | Wakes the server. No outside calls |
| `POST /api/plan` | Ranked routes, checkpoints, risk and the recommendation |
| `POST /api/heatmap` | 49 hours of weather for the corridor |

```bash
curl -X POST https://truck-routing-api-w4r7.onrender.com/api/plan \
  -H 'Content-Type: application/json' \
  -d '{"origin": {"lat": 41.8781, "lon": -87.6298},
       "destination": {"lat": 39.7392, "lon": -104.9903},
       "departure": "2027-01-04T14:00:00Z",
       "load_lb": 42000, "interval_mi": 25}'
```

`departure` must be within the next 10 days. Every field and error code is in the [API contract](docs/api-contract.md).

## Project structure

```text
backend/                     Django API (package.json only holds the Turborepo scripts)
  config/                    Settings, URLs, CORS
  planner/
    views.py  validation.py  HTTP layer and input checks
    plan.py  heatmap.py      Join routing, weather and risk into a response
    routing/                 Valhalla, OSRM, picking distinct routes
    sampling.py              Checkpoints, ETAs, miles per checkpoint
    weather.py               Forecast lookup, grid, cache
    risk.py                  Thresholds and load rules
    recommendation.py        Summaries, ranking, the reason sentence
  tests/                     No network, except tests marked "live"
frontend/                    React app
  api/weather.ts             Forecast relay (Vercel function)
  src/
    api/                     Backend and place search clients
    components/              Form, route cards, table, timeline
    hooks/                   Data loading and playback
    lib/                     Time zones, interpolation, risk colors
    map/                     MapLibre layers and the heatmap canvas
    mocks/                   Mock storm for development
docs/                        PRD, architecture, API contract, ADRs
render.yaml                  Render service definition
turbo.json                   Turborepo tasks for both apps
.github/workflows/ci.yml     Lint, tests and web build on PRs and main
```

## Run it locally
Needs Python 3.13 with [uv](https://docs.astral.sh/uv/), Node 24 and pnpm. No API keys.

```bash
pnpm install && (cd backend && uv sync)
pnpm dev                                     # web on http://localhost:5173, API on port 8000
```

`cd frontend && pnpm dev:mock` runs the web app alone with a built-in storm. Add `?scenario=blocked` to see "Do not depart".

## Tests
```bash
pnpm turbo run lint test build               # both apps, no network, same as CI
cd backend && uv run pytest -m live          # calls the real APIs
```

## Deployment

A push to `main` deploys both sides.

| Part | Host | Settings |
|---|---|---|
| Web app and relay | Vercel, root folder `frontend` | `VITE_API_URL` |
| API | Render free plan, from `render.yaml` | `SECRET_KEY`, `ALLOWED_HOSTS`, `CORS_ORIGINS`, `WEATHER_API_URL` |

The API runs one process on purpose, so every request shares the same cache. Three route searches run at once at most, which keeps it inside Render's 512 MB.

## Docs
[PRD](docs/PRD.md), [architecture](docs/architecture.md), [API contract](docs/api-contract.md), [decision records](docs/adr/README.md), [build plan](docs/plan.md).

## Known limits
- Driving time only. No rest breaks, traffic or closures, so real arrivals on long trips are later.
- Wind is sustained wind, not gusts.
- Routing, place search and weather are free public services with shared limits and no uptime promise.
- The full list is in the [PRD](docs/PRD.md#9-known-limitations).

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Routes and map data © OpenStreetMap contributors.
