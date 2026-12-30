# Walkthrough script

For a 5 to 10 minute recording. Open the app a minute early so the server is awake, and plan the demo trip once so it is cached.

**Pick a trip with weather.** Look for a storm first. As of Dec 31, 2026 the good ones are Sacramento to Salt Lake City (snow on Donner Pass) and, for a Jan 3 departure, Albuquerque to El Paso (wind over 40 mph, which shows the load rules).

| Time | Show | Say |
|---|---|---|
| 0:00 | The form | A driver knows origin, destination, departure and load. Departure is in the origin's time zone. |
| 0:45 | Compare routes | Three truck routes. When the router gives fewer, I steer it through a corridor it didn't pick, then drop near-duplicates. |
| 1:45 | The green sign | The reason names the rule that decided and both numbers. |
| 2:30 | Click a checkpoint | ETA at that mile, and the forecast for that hour. Not the weather now. |
| 3:15 | Switch 10, 25, 50 | Routes and forecasts are cached, so only the sampling changes. |
| 3:45 | Edit trip, change the load | Over 40,000 lb, wind of 35 to 44 mph becomes Severe. Show the "raised for load weight" note. |
| 4:30 | Drag the slider, then play | All 49 hours load once. No network calls and no React renders while dragging. Show the empty Network tab. |
| 5:30 | `risk.py`, `recommendation.py` | Pure functions, tested at every threshold edge. |
| 6:30 | One surprise | The weather API blocks Render's shared IP. I found that on day one with an empty deploy, so there is a small relay on Vercel. ADR 0003. |
| 7:30 | One judgement call | The brief's ranking leaves out No Travel miles. Read literally, an impassable route could win, so they rank first. |
| 8:15 | Limits | No rest breaks, free public APIs, car router past 1,500 km. |
