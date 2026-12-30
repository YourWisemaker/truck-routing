# ADR 0003: Weather source and sampling

- Status: Accepted
- Date: 2026-12-31
- Decision-maker: Arief Fitranto

## Context

We need wind, rain and snow at each checkpoint for the hour the truck gets there, for three routes, plus 49 hours of the same for the heatmap lattice. Coverage: US, Canada, Mexico. Departure can be 10 days out. No API key budget.

## Decision

Source: Open-Meteo free forecast API. No key. Units requested as mph and inches.

Picking a value for an ETA `t`. Open-Meteo documents `wind_speed_10m` as instantaneous at the hour, and `rain`, `showers` and `snowfall` as the sum over the preceding hour. So:
- Wind: the value at the hour nearest `t`.
- Rain and snow: the bucket that contains `t`, which is the first timestamp at or after `t`. A 14:10 ETA reads the 15:00 value (covering 14:00 to 15:00).
- Rain = `rain` + `showers`. An hourly sum in inches is the average rate in in/hr.
- Sustained wind is classified, not gusts. The brief says "wind".
- A missing or null value makes that condition unknown. Unknown is never Low.

Call budget. Free limits are 600 calls per minute, 5,000 per hour, 10,000 per day. We count one call per location, including inside a multi-location request. So:
- Points snap to a 0.1 degree grid and are deduplicated across all routes of a plan.
- When a trip still exceeds the point budget (320 for checkpoints, 170 for heatmap nodes, so one trip stays under the 600 a minute limit), the grid step is coarsened until it fits. The step is sized for 10 mile sampling, so switching between 10, 25 and 50 reuses the same forecasts. The step used is returned as `weather_grid_deg`.
- Locations are sent in batches, and results are cached in process by grid point for 30 minutes.
- Django reaches Open-Meteo through a relay function on our Vercel project (`frontend/api/weather.ts`), set by `WEATHER_API_URL`. The relay takes only coordinates and a time window, and Vercel's CDN caches good responses for 30 minutes.
- HTTP 429 for the per-minute limit: wait for the next minute and try once more. Three long trips inside 30 seconds triggered it on the hosted app. Hourly and daily limits become `weather_rate_limited` with a clear message right away.

## Alternatives

- US National Weather Service API. Free and keyless, but US only, so no Canada or Mexico, and about 7 days of forecast.
- Keyed free tiers (OpenWeather, Tomorrow.io and similar). Daily caps are far below what three routes of checkpoints need, and a key has to be managed.
- Gusts for the wind level. More cautious, but the brief's thresholds are written for "wind", and gusts would push most windy days up a level.
- Calling Open-Meteo from the browser. Each user gets their own quota, but Django would have to grade forecast values supplied by the client.
- MET Norway. Reachable from Render, but one point per request and no snowfall rate.
- Interpolating wind between hours. Nearest hour is at most 30 minutes off and easier to check by hand.
- Precipitation from the nearest hour, like wind. Wrong by the API's own definition: an ETA at 14:10 would read the 13:00 to 14:00 total.
- Exact coordinates per checkpoint. No dedupe across routes that share a highway, several times the calls, no gain: the forecast models are coarser than 0.1 degree.

## Consequences

- 0.1 degree is about 7 miles. A checkpoint reads the forecast for a point up to roughly 5 miles away. Coarsened grids on long trips are less precise, and the UI shows the step.
- An hourly total hides short bursts. A violent 10 minute cell can sit inside a Moderate hour.
- One long trip at a 10 mile interval plus its heatmap can use several hundred location calls. The daily limit allows a few dozen such trips per server IP. The cache helps only for repeated or overlapping trips, and it is lost on restart (ADR 0001).
- Forecasts past about a week are low resolution in time and skill. We return them anyway and note it in the limitations.
- Measured from Render on 2026-12-31: a direct 100-point request failed 3 times out of 3 with HTTP 429, "Daily API request limit exceeded", before our app had used any quota. Open-Meteo's terms warn about this for shared hosts. The same request from a Vercel function passed 3 out of 3. That is why the relay exists.
- The relay adds a hop and a second deployment to keep working. Vercel IPs are shared as well, so the same limit can appear there. If it does the user sees `weather_rate_limited`, and the real fix is a paid key: change `WEATHER_API_URL` and add the key.
- The relay is public. Fixed parameters and a 100-point cap keep it from being a general proxy, but someone could still burn quota with it.
- Free tier terms are non-commercial. Fine for a demo, not for a product.
