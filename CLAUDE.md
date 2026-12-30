@AGENTS.md

## Claude Code
- Read `docs/plan.md` for the current state, and tick items only after checking them.
- Splitting work across subagents: backend routing, the rest of the backend, and the frontend don't share files. Give each one the contract and `backend/planner/domain.py`.
- For map or slider changes, look at the running app in a browser at 1440 px and 375 px before calling it done.
