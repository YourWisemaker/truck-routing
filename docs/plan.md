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
- [ ] Independent review, fix what is real
- [ ] Deploy, then run the live checks below
- [ ] README, AGENTS.md, CLAUDE.md, walkthrough script

## Live checks
Run on the hosted app after each release.
- [ ] Dallas to Houston, Chicago to Denver, New York to Los Angeles
- [ ] Intervals 10, 25 and 50
- [ ] Slider 0 to 48 h: no network requests, smooth
- [ ] Phone width (375 px)
- [ ] Bad input shows a message next to the field
- [ ] Each route's miles by level add up to its distance
