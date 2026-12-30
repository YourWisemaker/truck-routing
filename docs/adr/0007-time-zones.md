# ADR 0007: Time zones

- Status: Accepted
- Date: 2026-12-31
- Decision-maker: Arief Fitranto

## Context

A departure time means nothing without a zone, and a truck route often crosses one or two. The person planning may not be at the origin: a dispatcher in New York plans a 06:00 departure from Denver. If the app reads "06:00" in the browser's zone, the whole forecast is shifted by two hours and nothing on screen shows it.

## Decision

- The API is UTC only, in and out (ISO 8601 with `Z`). The backend never deals with local time.
- The user enters the departure in the origin's local time.
- Every time on screen (departure, checkpoint ETAs, arrival, slider label) is shown in the origin's time zone, with the zone label next to it.
- The zone is found in the browser from the origin's coordinates with a small lookup library. Formatting uses the browser's built-in `Intl.DateTimeFormat` with that zone.

## Alternatives

- Browser's local zone. No lookup needed, and right when the driver plans from the truck. Wrong without warning for anyone planning from elsewhere. Rejected.
- UTC on screen. Always unambiguous, and nobody thinks in it.
- Each checkpoint in its own local zone. Best for "what will the clock say when I get there". But a list where the clock jumps back an hour mid-route makes elapsed time hard to read, and it needs a lookup per checkpoint. Could be added later as a second line on the destination.
- Zone lookup in the backend. Python zone-from-coordinates libraries carry large boundary data, which matters on a 512 MB instance, and the contract would need a zone field. The browser needs the zone before the first request anyway, to turn the typed time into UTC.
- Ask the user to pick a zone. One more field, and people get it wrong.

## Consequences

- One clock for the whole trip. Elapsed time between two rows is a subtraction.
- Arrival in another zone is shown in the origin's zone. Chicago to Denver shows the Denver arrival in Central time. The label makes that explicit, but the driver has to do the hour offset themselves.
- The lookup library adds to the bundle, and small libraries simplify zone borders. An origin within a few miles of a zone line can get the neighbouring zone. The label shows which zone was used, so the user can catch it.
- Turning a wall-clock time in a named zone into UTC is not built into browsers. It needs a short conversion function, with tests around daylight saving changes.
- Daylight saving edges: a time that does not exist (spring forward) or exists twice (fall back) is resolved by the conversion function without asking the user. An ETA after a clock change shows the new offset, with its label.
- The backend's range check on `departure` is in UTC and needs no zone knowledge.
