# Build plan

Work items and their state. Tick an item only after it is coded and checked. Requirements are in [PRD.md](PRD.md).

## Who owns what
| Area | Files | Depends on |
|---|---|---|
| Routing | `backend/planner/routing/` | `planner/domain.py` |
| Weather, risk, ranking, API | the rest of `backend/planner/`, `backend/config/` | `planner/domain.py`, routing |
| Web app | `frontend/src/` | [api-contract.md](api-contract.md) |
| Hosting and relay | `render.yaml`, `frontend/api/`, `frontend/vercel.json` | all |

Each area is built in parallel. The contract and `domain.py` are the only shared edges, so change those first and tell the other owners.

## Tasks
- [x] Test third-party APIs from a laptop
- [x] PRD, ADRs, API contract
- [x] Deploy a skeleton to Render and Vercel, test the APIs from there
- [x] DNS and HTTPS for truckrouting.wisemaker.web.id
- [x] Weather relay on Vercel (ADR 0003)
- [x] Routing: three distinct truck routes with real per-segment times
- [x] Weather sampling, risk, load rules, ranking, heatmap endpoint
- [x] Web app: form, results, map, heatmap slider
- [x] Remove the temporary `/api/probe` endpoint
- [x] End to end run against real APIs
- [x] Independent review, fix what is real
- [x] Deploy, then run the live checks below
- [x] README, AGENTS.md, CLAUDE.md, walkthrough script

## Live checks
Run on the hosted app after each release. Last run: 2026-12-31.
- [x] Dallas to Houston, Chicago to Denver, Los Angeles to New York, Sacramento to Salt Lake City
- [x] Intervals 10, 25 and 50: 0.3 to 3.2 s after the first plan
- [x] Cold plan, Chicago to Denver at 25 miles: 8.0 s (target about 10 s)
- [x] Slider 0 to 48 h: no network requests, 16.7 ms frames at the 95th percentile (60 fps)
- [x] Phone width (375 px), no sideways scroll
- [x] Bad input is rejected with a message for each field
- [x] Each route's miles by level add up to its distance
- [x] Load rules on real wind: Roswell to Albuquerque, Jan 3, at 42,000 and 29,000 lb
- [x] Cold start after 35 idle minutes: server awake in 18 s, first plan at 28 s, "Waking the server" shown

## Still open
- [ ] Record the walkthrough ([script](walkthrough.md))
- [ ] Safari, Firefox and a real phone, screen reader pass
