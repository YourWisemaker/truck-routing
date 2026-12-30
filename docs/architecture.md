# Architecture

```mermaid
flowchart LR
  B[Browser: React + MapLibre<br/>Vercel] -->|plan, heatmap| D[Django API<br/>Render]
  B -->|place search| P[Photon]
  B -->|tiles| T[OpenFreeMap]
  D -->|truck routes| V[Valhalla]
  D -->|trips over 1,500 km| O[OSRM]
  D -->|forecast| R[Weather relay<br/>Vercel function]
  R --> M[Open-Meteo]
```

## What happens on "plan"
1. The browser converts the departure from the origin's local time to UTC and posts the trip to `/api/plan`.
2. Routing returns up to three distinct routes. Each vertex has cumulative miles and driving seconds.
3. Sampling places a checkpoint every 10, 25 or 50 miles, plus the destination, with an ETA from those seconds.
4. Weather snaps checkpoints to a grid, removes duplicates across routes, and fetches the forecast once per point.
5. Risk grades wind, rain and snow at the ETA, applies the load rules to wind, and keeps the worst.
6. Each checkpoint's level covers the miles halfway to its neighbours. Totals feed the ranking.
7. The browser then asks `/api/heatmap` for the same trip. Routes and forecasts come from cache where possible.

## Rules that hold everywhere
- Risk rules live only in the backend. The browser draws the levels it receives.
- Missing weather is `null` (unknown), never Low.
- The API speaks UTC. Only the browser knows about time zones.
- The slider never touches the network.
- Routing, weather and risk don't import each other. The plan module joins them.

Reasons for these choices are in the [ADRs](adr/README.md).
