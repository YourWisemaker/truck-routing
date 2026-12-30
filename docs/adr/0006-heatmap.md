# ADR 0006: Heatmap and forecast slider

- Status: Accepted
- Date: 2026-12-31
- Decision-maker: Arief Fitranto

## Context

The brief asks for a weather heatmap along the trip corridor with a 0 to 48 hour forecast slider, and puts heavy weight on smoothness. Dragging a slider fires dozens of changes a second. Anything that hits the network or re-renders the React tree per change will stutter.

## Decision

- Hour 0 is the departure time. Hour `h` is departure plus `h` hours.
- `POST /api/heatmap` returns all 49 hours (0 to 48) in one response, for a regular lattice of nodes near the routes. The lattice step is returned as `step_deg` and grows for long corridors to keep the node count inside the weather call budget (ADR 0003).
- The backend computes the risk value per node and hour, load rules included. The browser never classifies weather. It gets the thresholds only to draw legends.
- The browser interpolates node values for the selected hour onto a small canvas and gives that canvas to MapLibre as a canvas source. The GPU scales it and keeps it pinned to the map during pan and zoom.
- The slider value lives outside React state. A slider change schedules one draw with `requestAnimationFrame` and updates the hour label directly. Zero network calls, no React tree re-render.
- Null values draw as "no data", not as Low. Pixels far from any node are transparent, so the heatmap covers the corridor and nothing else.

## Alternatives

- MapLibre's built-in heatmap layer. It draws point density: colour depends on how many points overlap and on zoom, not on the weather value. Two calm nodes close together would look worse than one stormy node. Rejected.
- Fetch one hour per slider step. Network latency on every drag, and 49 times the requests.
- Hour 0 = now. With a departure days ahead, the slider would not reach the trip at all.
- Server-rendered raster tiles per hour. Smooth to display, but needs image rendering on a fraction of a free CPU and 49 tile sets.
- GeoJSON grid cells with a fill colour per hour. Blocky, and it pushes thousands of property updates through MapLibre per frame.
- deck.gl or a custom WebGL layer. Would work. A large dependency or shader code for something a 2D canvas does within the frame budget.
- Send raw weather only and classify in the browser. The rules would exist in Python and in TypeScript and drift apart.

## Consequences

- One response holds 49 x nodes x 4 values. A few hundred nodes is a few hundred KB of JSON before compression. Acceptable once per plan. Node count is capped.
- The heatmap costs one weather location call per node, on top of the checkpoints.
- Frame cost depends on canvas size, not on screen size. The canvas is kept small and the frame time is measured (PRD FR-13 AC4).
- Risk is a category (0 to 4). Interpolating it between nodes produces in-between colours that are a drawing aid, not a classification. The checkpoints carry the real levels.
- The map is Web Mercator and the lattice is in degrees, so the canvas rows have to be placed by Mercator y. Skipping this shifts the picture north-south on tall corridors.
- The heatmap is the weather at one clock time across the whole corridor. It is not the weather the truck meets, since the truck is in one place per hour. The UI text says so.
- Trips over 48 driving hours run past the slider.
- If the heatmap call fails, the routes still work. The two calls are independent.
