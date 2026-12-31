# AGENTS.md

Weather-aware truck routing. React app on Vercel, stateless Django API on Render. No database, no API keys.

## Commands
| Task | Command |
|---|---|
| Install both | `pnpm install && (cd backend && uv sync)` |
| Both dev servers | `pnpm dev` |
| Everything CI checks | `pnpm turbo run lint test build` |
| API install | `cd backend && uv sync` |
| API dev server (port 8000) | `cd backend && DEBUG=1 uv run python -m django runserver --settings config.settings` |
| API tests | `cd backend && uv run pytest` |
| One API test | `cd backend && uv run pytest tests/test_risk.py -k wind` |
| Tests against real APIs | `cd backend && uv run pytest -m live` |
| API lint and format | `cd backend && uv run ruff check . && uv run ruff format .` |
| Web install | `pnpm install` from the repo root (one lockfile, at the root) |
| Web dev server (port 5173) | `cd frontend && pnpm dev`, or `pnpm dev:mock` without the API |
| Web checks | `cd frontend && pnpm lint && pnpm test && pnpm build` |

## Where things are
| Path | Owns |
|---|---|
| `docs/api-contract.md` | The interface between the two apps |
| `backend/planner/plan.py`, `heatmap.py` | Joining routing, weather and risk into a response |
| `backend/planner/risk.py` | Risk thresholds and load rules, the only copy |
| `backend/planner/routing/` | Finding three distinct routes |
| `frontend/src/hooks/` | Data loading |
| `frontend/src/map/` | Everything that touches MapLibre |
| `frontend/api/weather.ts` | Weather relay, runs on Vercel, not in the bundle |
| `turbo.json`, `.github/workflows/ci.yml` | Tasks for both apps, and the checks on every PR and push to `main` |
| `docs/adr/` | Why things are the way they are |

## Rules
- Changing a response shape: edit `docs/api-contract.md` first, then both apps.
- Never copy risk thresholds or load rules into the frontend. It draws the levels it receives.
- Missing weather is `null` and shows as Unknown. Never treat it as Low.
- The API speaks UTC only. Convert zones in `frontend/src/lib/time.ts`.
- Dragging the slider must not call the network or re-render React. Draw through the map controller.
- Keep one gunicorn worker. The cache is in process memory (ADR 0001).
- Tests never call the network unless marked `live`.
- A decision that changes an ADR updates that ADR in the same commit.

## Gotchas
- Open-Meteo returns 429 to Render's shared IPs, so production goes through the relay (`WEATHER_API_URL`). Photon refuses Render too, so the browser calls it directly.
- Open-Meteo wind is a reading at the hour. Rain and snow are totals of the hour before the timestamp.
- Valhalla rejects trips over 1,500 km straight-line. Those use OSRM.
- A push to `main` deploys both apps. Requests in flight on Render are cut during the swap.
- `truck-routing-api.onrender.com` belongs to someone else. Ours is `truck-routing-api-w4r7.onrender.com`.
