# ADR 0001: Stack and hosting

- Status: Accepted
- Date: 2026-12-31
- Decision-maker: Arief Fitranto

## Context

The brief asks for a React + Django web app, hosted. The app stores nothing: a plan is a function of the trip and the current forecast. It calls three kinds of third-party API (routing, weather, geocoding) that all have fair-use limits, so responses must be cached somewhere. Hosting budget is zero.

## Decision

Frontend: React + Vite + TypeScript, static build on Vercel at `truckrouting.wisemaker.web.id`.

Backend: Django on Render free tier. Plain Django views returning `JsonResponse`. No Django REST Framework, no database, no ORM models, no sessions, no auth.

Process model: one gunicorn worker with threads (`--workers 1 --threads 8`). The cache is an in-process dictionary, so one process means every request sees the same cache. Threads cover the concurrency we need because the work is waiting on upstream HTTP. At most three route searches run at once. Eight parallel coast to coast plans peaked at 612 MB without that cap and 254 MB with it, on a host with 512 MB.

Cold start: Render free instances sleep after idle. The frontend pings `GET /api/health` on page load, and shows a "Waking the server" state until it answers. `/api/health` makes no upstream calls.

Repository: one pnpm workspace with Turborepo, run from the root. The API has a `package.json` that only wraps its `uv` commands, so one command checks both apps, and GitHub Actions runs the same tasks. The app folders stay put because Vercel and Render use them as root folders.

## Alternatives

- Django REST Framework. Three endpoints, no models, no browsable API needed. Serializers would wrap one validation function and add a dependency. Rejected.
- Several gunicorn workers. Each would hold its own cache, so the hit rate drops and upstream calls multiply against per-IP limits. Would need Redis to fix. Rejected.
- Redis or a database cache. Another service to provision and keep alive on a free plan, for a cache we can afford to lose. Rejected.
- Django on Vercel serverless functions. No shared memory between invocations, per-function cold starts and execution time limits that a long plan can hit. Rejected.
- Everything on Render (static site plus web service). Works, but Vercel gives faster static delivery and the custom domain is already managed there.
- A paid Render instance. Removes the cold start. Not justified for a demo.

## Consequences

- No state to migrate, back up or leak. Deploys are a restart.
- The cache dies on every restart, deploy and sleep. The first plan after a wake pays full upstream cost.
- The first visitor after idle waits for the instance to wake (tens of seconds). The UI says so, but it is still a wait.
- Free tier CPU is a fraction of a core. Geometry work (dedupe, checkpoint placement, lattice building) is CPU-bound and runs under the GIL, so two long plans at once slow each other down. Fine for a demo, not for real traffic.
- One process cannot scale out. Going past one instance means moving the cache to Redis first.
- All upstream calls leave from Render's shared IPs. Limits that are per IP are shared with other tenants (see ADR 0003).
- Input validation is hand-written. It lives in one function per endpoint and is covered by tests.
- Frontend and backend are on different origins. The backend allows the frontend origin through `CORS_ORIGINS`.
