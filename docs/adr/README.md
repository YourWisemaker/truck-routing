# Architecture decision records

One file per decision. A decision that changes gets a new ADR that supersedes the old one. The old file stays.

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-stack-and-hosting.md) | React on Vercel, stateless Django on Render free tier | Accepted |
| [0002](0002-routing.md) | Valhalla truck routing, via-point alternates, OSRM fallback for long trips | Accepted |
| [0003](0003-weather.md) | Open-Meteo forecast, how a value is picked for an ETA, call budget | Accepted |
| [0004](0004-risk-and-load-rules.md) | Bin boundaries, load rules, how miles get a level | Accepted |
| [0005](0005-recommendation.md) | Lexicographic ranking with No Travel miles first | Accepted |
| [0006](0006-heatmap.md) | 49 hours in one response, canvas drawn in the browser | Accepted |
| [0007](0007-time-zones.md) | UTC in the API, origin's local time on screen | Accepted |
| [0008](0008-map-and-geocoding.md) | MapLibre GL, OpenFreeMap tiles, Photon geocoding from the browser | Accepted |

Related: [PRD](../PRD.md), [API contract](../api-contract.md).
