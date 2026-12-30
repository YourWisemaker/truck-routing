# PRD: Weather-aware truck routing

Status: accepted, 2026-12-31. Owner: Arief Fitranto.
Related: [API contract](api-contract.md), [ADR index](adr/README.md).

## 1. Problem

A truck driver picking between highways has two questions: which way is fastest, and which way keeps the truck out of wind, rain and snow that are dangerous for the weight on the trailer. Map apps answer the first. Weather apps show conditions for a place right now, not for the place the truck will be in six hours. The driver ends up doing the join by hand.

This app does the join. It takes a trip, builds up to three routes, works out when the truck reaches each point, reads the forecast for that point at that time, grades it with the brief's risk and load rules, and says which route to take.

## 2. User

One user type: a truck driver (or a dispatcher acting for one) planning a single trip in the US, Canada or Mexico, usually on a phone or a cab tablet, sometimes on a laptop. They know their load weight in pounds. They do not want to read a manual. No account, no saved trips.

## 3. Goals

1. Correct risk numbers. Every checkpoint level can be traced to a forecast value, a threshold and a rule. Missing data is shown as unknown, never as Low.
2. A recommendation the driver can check: one route named, with the reason in a sentence.
3. A map that stays smooth: the forecast slider moves the heatmap without network calls or UI stutter.
4. Honest output. If only two distinct routes exist, or the truck router could not be used, or the forecast is missing, the screen says so.

## 4. Non-goals

- Building a routing engine. The brief allows third-party APIs for routing, geocoding and weather.
- Hours-of-service rest breaks, fuel stops, traffic, road closures, chain laws, bridge heights.
- Accounts, saved trips, history, sharing. The backend has no database.
- Turn-by-turn navigation.
- Trips outside the US, Canada and Mexico.
- Extra weather types (ice, fog, visibility, gusts). The brief's rules cover wind, rain and snow only, and it asks for correctness and clarity over extra features.

## 5. Functional requirements

Each FR has acceptance criteria (AC) that can be tested. "Level" means 0 Low, 1 Moderate, 2 High, 3 Severe, 4 No Travel, or unknown.

### FR-1 Origin and destination
The user types a place and picks from suggestions.
- AC1: typing 3 or more characters shows up to 6 suggestions from the US, Canada or Mexico. Under 3 characters shows none and makes no geocoding call.
- AC2: keystrokes are debounced. Typing "denver" at normal speed makes at most 2 geocode requests.
- AC3: the form cannot be submitted until both origin and destination are picked from the list. Free text alone is not accepted.
- AC4: the suggestion list works with keyboard only (arrow keys, Enter, Escape).

### FR-2 Departure date and time
- AC1: the user enters date and time in the origin's local time. The zone label (for example "CST") is shown next to the field once an origin is picked.
- AC2: the default is the current time in the origin's zone, rounded up to the next quarter hour.
- AC3: values earlier than one hour ago or later than 10 days ahead are rejected with a message next to the field. The backend rejects the same range with `invalid_input` and `fields.departure`.
- AC4: the request carries the departure in UTC.

### FR-3 Load weight
- AC1: input is pounds of load (cargo), not gross vehicle weight. The label says so.
- AC2: values at or below 0, above 80,000, or not a number are rejected in the form and by the backend (`fields.load_lb`).

### FR-4 Sampling interval
- AC1: the user picks 10, 25 or 50 miles. Default 25. Any other value is rejected by the backend.

### FR-5 Three route options
- AC1: a plan returns up to 3 routes from a routing API. No two returned routes are duplicates of each other (see ADR 0002 for the overlap test).
- AC2: when fewer than 3 distinct routes exist, the response has a notice saying how many exist and the UI shows it. Duplicates are never used to pad the list.
- AC3: trips the truck router refuses (over 1,500 km straight-line) still return routes from the fallback router, with `truck_profile: false` and a visible banner "Car routing used: truck restrictions not applied".
- AC4: test trips: Dallas to Houston, Chicago to Denver, Atlanta to Nashville, New York to Boston each return 3 distinct routes or a notice. Chicago to Los Angeles returns routes with `truck_profile: false`.

### FR-6 Checkpoints and ETAs
- AC1: each route has a checkpoint at mile 0, at every multiple of the interval, and at the destination.
- AC2: each checkpoint ETA is departure plus the driving time to that mile, taken from the router's per-maneuver (or per-edge) durations along the shape. The destination ETA equals departure plus the route duration to the second.
- AC3: ETAs increase along the route, and a slow stretch shows up in the ETAs of the checkpoints inside it (unit test with a synthetic route: 10 miles at 20 mph then 50 miles at 60 mph).

### FR-7 Weather at each checkpoint
- AC1: each checkpoint shows wind (mph), rain (in/hr) and snow (in/hr) for its own ETA, not for departure time.
- AC2: wind is the forecast value at the hour nearest the ETA. Rain and snow come from the hourly bucket that contains the ETA. Rain is rain plus showers. (ADR 0003.)
- AC3: a checkpoint with no forecast value has level unknown and is drawn and labelled as unknown.
- AC4: unit tests with a fixed forecast fixture cover an ETA at 14:10, 14:30, 14:50 and exactly 15:00.

### FR-8 Risk classification
Thresholds from the brief, with boundaries pinned down in ADR 0004:

| Condition | Low | Moderate | High | Severe | No Travel |
|---|---|---|---|---|---|
| Wind (mph) | under 25 | 25 to under 35 | 35 to under 45 | 45 to under 55 | 55 and over |
| Rain (in/hr) | under 0.10 | 0.10 to under 0.25 | 0.25 to under 0.50 | 0.50 to 1.00 | over 1.00 |
| Snow (in/hr) | under 0.5 | 0.5 to under 1.0 | 1.0 to under 2.0 | 2.0 to 3.0 | over 3.0 |

- AC1: table-driven unit tests cover every boundary and one value on each side of it, including wind 24.9, 25, 34.5, 35, 54.9, 55; rain 0.10, 0.25, 0.50, 1.00, 1.01; snow 0.5, 1.0, 2.0, 3.0, 3.1.
- AC2: a checkpoint's level is the worst of its wind, rain and snow levels. The three per-condition levels are returned as well.

### FR-9 Load rules
- AC1: wind 55 mph and over is No Travel for any load.
- AC2: wind 45 to under 55 mph with load over 30,000 lb is No Travel.
- AC3: wind 35 to under 45 mph with load over 40,000 lb is Severe.
- AC4: exactly 30,000 lb and exactly 40,000 lb do not trigger the rules. Load rules never change the rain or snow level.
- AC5: a checkpoint raised by a load rule has `load_adjusted: true` and the UI says "raised for load weight".

### FR-10 Route summary
- AC1: each route shows distance, driving time, arrival time, miles at each level (including unknown), mile-weighted average risk and worst level.
- AC2: miles by level add up to the route distance within 0.5 mi. Every mile is attributed, including the last partial interval.

### FR-11 Recommendation
- AC1: routes are ranked by, in order: fewest No Travel miles, fewest Severe miles, fewest High miles, lowest average risk, shortest travel time (ADR 0005). The first route in the list is the recommendation and is marked as such.
- AC2: the recommendation carries a one-sentence reason naming the rule that decided it.
- AC3: if every route has No Travel miles, the UI shows "Do not depart" as the headline and shows the least bad route as such, not as a recommendation.
- AC4: unit tests cover: a tie on Severe decided by High, a tie on everything but time, float noise in miles not blocking the time tie-break, unknown miles counted as Severe, and the all-No-Travel case.

### FR-12 Map
- AC1: all returned routes are drawn at once. Each route line is coloured per segment by risk level. The selected route is drawn on top and thicker.
- AC2: checkpoints of the selected route are markers carrying the level as a number or letter, not colour alone. Selecting one (click, tap, or keyboard) shows mile, ETA, wind, rain, snow, the three levels, the final level and the load flag.
- AC3: each route has a summary card (FR-10). Selecting a card selects the route on the map and the other way round.
- AC4: a legend maps colours to level names, including unknown.
- AC5: the same checkpoint data is available as a table for screen readers and keyboard users.

### FR-13 Heatmap and forecast slider
- AC1: a heatmap covers the corridor around all returned routes. Risk is shown by default. Wind, rain and snow can be selected.
- AC2: a slider runs from hour 0 to hour 48 in 1 hour steps. Hour 0 is the departure time. The label shows the hour offset and the clock time in the origin's zone.
- AC3: dragging the slider from 0 to 48 makes zero network requests.
- AC4: each slider frame (compute plus draw) takes under 16 ms on a mid-range laptop for the Chicago to Denver corridor.
- AC5: areas with no forecast are drawn as "no data", not as Low.
- AC6: the slider is operable with arrow keys and has an accessible name and value text.

### FR-14 Time zones
- AC1: every time on screen (departure, ETAs, arrival, slider label) is in the origin's time zone with the zone label.
- AC2: the API sends and receives UTC only.

### FR-15 Loading, waking and errors
- AC1: on page load the frontend pings `/api/health`. Until it answers, the UI shows "Waking the server" and keeps the form usable.
- AC2: every error code in the contract has a specific message (section 7). No raw error text or blank map.

### FR-16 Stack and delivery
- AC1: the frontend is React, the backend is Django.
- AC2: the app is hosted at https://truckrouting.wisemaker.web.id and the source is in a GitHub repository with a README covering setup, the decisions in the ADRs, and known limitations.
- AC3: a 5 to 10 minute recorded walkthrough covers a trip from input to recommendation, the heatmap slider, and the rules.

## 6. Non-functional requirements

Performance
- NFR-1: slider frame under 16 ms (FR-13 AC4), no React re-render of the map tree while dragging.
- NFR-2: a plan for Chicago to Denver at 25 mi returns in about 10 s or less when the server is awake and upstreams are healthy. Repeating the same plan within the cache lifetime is faster.
- NFR-3: map pan and zoom stay responsive with three routes and the heatmap on.

Accessibility
- NFR-4: colour is never the only signal. Levels always come with a name or number: markers, legend, cards, table.
- NFR-5: the whole flow works with a keyboard: form, suggestions, route cards, checkpoint table, slider. Focus is visible.
- NFR-6: text and controls meet WCAG AA contrast. Form errors are tied to their field and announced.

Mobile
- NFR-7: usable at 360 px width. The map stays visible, the form and cards sit in a panel that collapses. Touch targets are at least 44 px.

Operations
- NFR-8: no API keys and no secrets beyond Django's `SECRET_KEY`. No user data stored.
- NFR-9: upstream calls have timeouts. An upstream failure produces a contract error code, not a 500.

## 7. Error states

| Situation | Contract code | What the user sees |
|---|---|---|
| Bad or out-of-range input | `invalid_input` 400 | Message next to each field in `fields` |
| No drivable route between the points | `no_route` 422 | "No route found between these places" |
| Routing API down or timing out | `routing_unavailable` 503 | "Routing service is not responding", Retry button |
| Weather API down | `weather_unavailable` 503 | "Forecast service is not responding", Retry button |
| Weather API rate limit (HTTP 429) | `weather_rate_limited` 503 | "Forecast limit reached for now. Try again in a few minutes." |
| Geocoder down | none, called from the browser | "Place search is not responding" under the field |
| Server asleep (free tier cold start) | none, health ping pending | "Waking the server" state |
| Network offline or request timeout | none | "Could not reach the server", Retry button |
| Fewer than 3 distinct routes | 200 with `notices` | Notice above the route cards |
| Trip too long for the truck router | 200, `truck_profile: false` | Banner on the results |
| Forecast missing for some checkpoints | 200, `null` levels | Unknown markers and unknown miles in the summary |
| Every route has No Travel miles | 200, `do_not_depart: true` | "Do not depart" headline |
| Heatmap fails but plan succeeded | heatmap call errors | Routes stay on screen, heatmap panel shows the error |

## 8. Verification

| What | How |
|---|---|
| FR-6 to FR-11 (ETAs, weather lookup, risk, load, summary, ranking) | Backend unit tests with fixtures, no network. Boundary tables for FR-8 and FR-9. |
| FR-5 | Unit tests for dedupe and filters on recorded router responses. Live tests (pytest marker `live`, off by default) for the five trips in FR-5 AC4. |
| FR-2, FR-3, FR-4 validation | Backend tests on `/api/plan` with bad bodies. Frontend tests on the form. |
| FR-1, FR-12, FR-14, FR-15 | Browser check on the hosted app, desktop and 360 px, keyboard-only pass. |
| FR-13 AC3 | Browser network panel while dragging the slider: zero requests. |
| FR-13 AC4, NFR-1 | Frame time measured with `performance.now()` around the draw, plus a Chrome performance trace. |
| NFR-2 | Timed plan request against the hosted backend after a health ping. |
| NFR-4 to NFR-6 | Keyboard walk-through, contrast check, screen reader pass on the checkpoint table. |
| Contract | Backend responses checked against `docs/api-contract.md` shapes in tests. |

## 9. Known limitations

- Times are driving time. No rest breaks, so a 20 hour drive is shown as 20 hours. Real arrival on long trips is later, and the weather sampled for late checkpoints is for the wrong hour.
- No live traffic or closures in ETAs.
- Trips over 1,500 km straight-line use a car router. Truck restrictions (weight, height, hazmat) are not applied and car speeds make ETAs optimistic.
- The public routing and geocoding servers are shared, free, and have no uptime promise.
- Forecast precipitation is an hourly total. A 10 minute cloudburst inside a light hour is invisible.
- Sustained wind is classified, not gusts.
- Weather points snap to a 0.1 degree grid (about 7 miles). Very long trips use a coarser grid, and the response says which.
- The heatmap shows the weather everywhere at one clock time. It is not what the truck meets, the checkpoints are. Trips longer than 48 driving hours run past the end of the slider.
- Times are shown in the origin's zone, including arrival in another zone.
- Forecast skill drops with lead time. A departure 10 days out gets a rough answer.
- First load after idle waits for the free backend to wake (tens of seconds).
- Forecast quota is per IP. Requests leave through a relay on Vercel (ADR 0003), whose IPs are shared too, so heavy use by others can still cause a rate-limit error.

## 10. Traceability

| Brief | FR | ADR |
|---|---|---|
| React + Django web app | FR-16 | 0001 |
| User enters origin and destination | FR-1 | 0008 |
| User enters departure date/time | FR-2, FR-14 | 0007 |
| User enters load weight | FR-3 | 0002, 0004 |
| Generate 3 route options using a routing API | FR-5 | 0002 |
| Sample weather every 10 / 25 / 50 miles | FR-4, FR-6 | 0003 |
| ...using the truck's estimated arrival time at each checkpoint | FR-6, FR-7 | 0002, 0003 |
| Calculate weather risk using the risk rules (wind, rain, snow table) | FR-8 | 0004 |
| Load rules (three lines) | FR-9 | 0004 |
| Recommend the best route, balancing weather risk and travel time | FR-11 | 0005 |
| Prefer fewest Severe miles, fewest High miles, lowest average risk, shortest travel time | FR-10, FR-11 | 0004, 0005 |
| Show all routes, checkpoints, risk levels, ETAs and route summaries on a map | FR-10, FR-12 | 0008 |
| Weather heatmap along the trip corridor with a 0 to 48 hour forecast slider | FR-13 | 0006 |
| Third-party APIs allowed for routing, geocoding, weather | FR-1, FR-5, FR-7 | 0002, 0003, 0008 |
| Deliverables: GitHub repository, hosted application, 5 to 10 minute walkthrough | FR-16 | 0001 |
| Smooth and fast UI, map and heatmap | FR-13, NFR-1 to NFR-3 | 0006 |
| Correctness and clarity over extra features | Sections 3 and 4 | all |
