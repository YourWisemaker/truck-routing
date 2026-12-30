# ADR 0002: Routing

- Status: Accepted
- Date: 2026-12-31
- Decision-maker: Arief Fitranto

## Context

The brief wants 3 route options from a routing API, for a truck, with an ETA at each checkpoint. No budget for a paid truck router and no API keys.

Measured on 2026-12-31 against the public Valhalla server run by FOSSGIS, asking for alternates:

| Trip | `truck` costing | `auto` costing |
|---|---|---|
| Dallas to Houston | 1 route | 3 |
| Chicago to Denver | 2 | 3 |
| New York to Boston | 2 | 3 |
| Atlanta to Nashville | 3 | 3 |

The same server rejects trips over 1,500 km straight-line.

## Decision

1. Router: public Valhalla (FOSSGIS), `truck` costing. Vehicle gross weight sent to Valhalla is load weight plus a 35,000 lb tare (tractor and empty trailer). The total is capped at 80,000 lb, the US federal limit, because heavier values describe a permit load and would push the router onto odd roads.
2. When truck costing returns fewer than 3 routes: ask for `auto` alternates, find the point where an auto alternate lies farthest from the routes already held, and re-route with truck costing through that point. The result is a truck route shaped like the car alternate. If that is still short of 3, try via-points beside the middle of the fastest route, 10% and then 20% of the trip length to either side.
3. Filters on every candidate: drop it unless at least 20% of its length runs more than about a mile from each route already held, compared one at a time, drop it if it takes over 1.4 times the fastest route, or if it contains a U-turn spur at the via-point.
4. If fewer than 3 distinct routes survive, return what exists with a notice. Never pad with duplicates.
5. Trips over 1,500 km straight-line (we switch at 927 miles, 1,492 km, to stay clear of the limit): OSRM demo server (car profile), its own alternates first, then the same offset via-points. The response has `truck_profile: false` and the UI shows it.
6. ETAs: cumulative time along the shape from per-maneuver (Valhalla) or per-step (OSRM) durations, interpolated by distance inside a maneuver, instead of distance divided by trip average speed.
7. Times are driving time. No hours-of-service rest breaks.

## Alternatives

- Show whatever truck costing returns. Dallas to Houston would have one option. Fails the brief.
- Use `auto` routes directly. Three routes every time, but they can cross roads a loaded truck may not use.
- Commercial truck routers (HERE, TomTom, and similar). Better truck data, but keys, quotas and billing terms.
- OpenRouteService heavy-vehicle profile. Needs a key, has a daily quota, and its alternative routes are restricted on long trips.
- Self-hosted Valhalla. North America tiles need far more memory and disk than a free instance has.
- Trip average speed for ETAs. A mountain or city stretch would shift every later checkpoint's forecast hour. Rejected.
- Refuse trips over 1,500 km. Cuts out normal long-haul trips. A flagged car route is more useful than nothing.

## Consequences

- A plan can take several router calls (3 to 5 in the trips measured, about 14 at worst). The public server is shared and asks for fair use, so results are cached for 24 hours and a 20 second budget stops the search.
- Via-point routes are our construction, not the router's own idea of a good alternate. The filters remove the bad ones, at the cost of sometimes returning 2 routes where a looser filter would return 3.
- Overlap and detour thresholds are tuning constants. They live in one place in the routing module with tests on recorded responses.
- Long trips lose truck restrictions and use car speeds, so ETAs are optimistic. The flag makes this visible but does not fix it.
- No rest breaks: on trips past about 11 driving hours the real truck is behind our ETAs, and late checkpoints are graded against the wrong forecast hour.
- No traffic. ETAs are free-flow.
- Tare is fixed at 35,000 lb. A light straight truck is routed as a heavier vehicle than it is.
- Both public servers can be down or slow. That surfaces as `routing_unavailable`.
