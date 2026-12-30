import type { Checkpoint, Heatmap, Level, MilesByLevel, Plan, Route, Segment, TripRequest } from '../api/types'
import { ALL_LEVELS, levelStyle } from '../lib/risk'
import fixtures from './routes.json'
import { classify, THRESHOLDS, weatherAt } from './weather'

type LonLat = [number, number]

const HOUR_MS = 3_600_000
const STEP_DEG = 0.5
const CORRIDOR_DEG = 0.8
const SPEED_MPH = 57

const lerp = (a: number, b: number, t: number) => a + (b - a) * t

function milesAlong(path: LonLat[], total: number) {
  const along = [0]
  for (let i = 1; i < path.length; i++) {
    const [x0, y0] = path[i - 1]
    const [x1, y1] = path[i]
    along.push(along[i - 1] + Math.hypot((x1 - x0) * Math.cos((y0 * Math.PI) / 180), y1 - y0))
  }
  const scale = total / along[along.length - 1]
  return along.map((value) => value * scale)
}

/** Adds a vertex at every given mile, as the contract promises for segment boundaries. */
function withVertices(path: LonLat[], along: number[], miles: number[]) {
  const all = path.map((point, i) => ({ point, mile: along[i] }))
  for (const mile of miles) {
    const next = along.findIndex((value) => value >= mile)
    if (next < 1) continue
    const t = (mile - along[next - 1]) / (along[next] - along[next - 1])
    const [a, b] = [path[next - 1], path[next]]
    all.push({ mile, point: [lerp(a[0], b[0], t), lerp(a[1], b[1], t)] })
  }
  return all.sort((a, b) => a.mile - b.mile)
}

function buildRoute(index: number, request: TripRequest, strength: number): Route {
  const { name, distance_mi } = fixtures[index]
  const path = fixtures[index].geometry as LonLat[]
  const along = milesAlong(path, distance_mi)
  const departure = Date.parse(request.departure)

  const miles: number[] = []
  for (let mile = 0; mile < distance_mi - 1; mile += request.interval_mi) miles.push(mile)
  miles.push(distance_mi)
  const middles = miles.slice(1).map((mile, i) => (mile + miles[i]) / 2)
  const vertices = withVertices(path, along, [...miles, ...middles])

  const checkpoints: Checkpoint[] = miles.map((mile) => {
    const [lon, lat] = vertices.findLast((vertex) => vertex.mile <= mile + 1e-6)!.point
    const hour = mile / SPEED_MPH
    const weather = weatherAt(lat, lon, hour, strength)
    const eta = new Date(departure + hour * HOUR_MS).toISOString()
    return { mile, lat, lon, eta, ...weather, ...classify(weather, request.load_lb) }
  })

  const byLevel = Object.fromEntries(ALL_LEVELS.map(({ key }) => [key, 0])) as unknown as MilesByLevel
  const segments: Segment[] = []
  const edges = [0, ...middles, distance_mi]
  let start = 0
  checkpoints.forEach(({ level }, i) => {
    byLevel[levelStyle(level).key] += edges[i + 1] - edges[i]
    let end = vertices.findLastIndex((vertex) => vertex.mile <= edges[i + 1] + 1e-6)
    if (i === checkpoints.length - 1) end = vertices.length - 1
    segments.push({ start_index: start, end_index: end, level })
    start = end
  })

  const known = distance_mi - byLevel.unknown
  const weighted = byLevel.moderate + 2 * byLevel.high + 3 * byLevel.severe + 4 * byLevel.no_travel
  return {
    id: `r${index + 1}`,
    name,
    distance_mi,
    duration_s: Math.round((distance_mi / SPEED_MPH) * 3600),
    arrival: checkpoints[checkpoints.length - 1].eta,
    geometry: vertices.map((vertex) => vertex.point),
    segments,
    checkpoints,
    summary: {
      miles_by_level: byLevel,
      average_risk: known > 0 ? weighted / known : null,
      worst_level: Math.max(...checkpoints.map(({ level }) => level ?? 0)) as Level,
    },
    rank: 0,
  }
}

export function mockPlan(request: TripRequest, strength: number): Plan {
  const badness = ({ summary: { miles_by_level: miles, average_risk } }: Route) =>
    miles.no_travel * 1e6 + (miles.severe + miles.unknown) * 1e3 + miles.high * 10 + (average_risk ?? 4)
  const routes = fixtures
    .map((_, index) => buildRoute(index, request, strength))
    .sort((a, b) => badness(a) - badness(b))
    .map((route, index) => ({ ...route, rank: index + 1 }))
  const isBlocked = routes.every((route) => route.summary.miles_by_level.no_travel > 0)
  const [best, second] = routes.map((route) => Math.round(route.summary.miles_by_level.no_travel))
  return {
    routes,
    recommendation: {
      route_id: routes[0].id,
      do_not_depart: isBlocked,
      reason: isBlocked
        ? `Every route has No Travel miles. The least bad one has ${best}.`
        : `Fewest No Travel miles: ${best} against ${second} on the next route.`,
    },
    truck_profile: !isBlocked,
    notices: isBlocked ? ['Only 3 of the 4 routes found are distinct.'] : [],
    weather_grid_deg: 0.1,
  }
}

export function mockHeatmap(request: TripRequest, strength: number): Heatmap {
  const nodes = new Map<string, [number, number]>()
  for (const { geometry } of fixtures) {
    for (const [lon, lat] of geometry) {
      for (let dy = -CORRIDOR_DEG; dy <= CORRIDOR_DEG; dy += STEP_DEG / 2) {
        for (let dx = -CORRIDOR_DEG; dx <= CORRIDOR_DEG; dx += STEP_DEG / 2) {
          const node: [number, number] = [
            Math.round((lat + dy) / STEP_DEG) * STEP_DEG,
            Math.round((lon + dx) / STEP_DEG) * STEP_DEG,
          ]
          nodes.set(node.join(), node)
        }
      }
    }
  }
  const list = [...nodes.values()]
  const hours = Array.from({ length: 49 }, (_, hour) =>
    list.map(([lat, lon]) => weatherAt(lat, lon, hour, strength)),
  )
  return {
    start: request.departure,
    hours: 49,
    step_deg: STEP_DEG,
    nodes: list,
    wind: hours.map((row) => row.map((weather) => weather.wind_mph)),
    rain: hours.map((row) => row.map((weather) => weather.rain_in_hr)),
    snow: hours.map((row) => row.map((weather) => weather.snow_in_hr)),
    risk: hours.map((row) => row.map((weather) => classify(weather, request.load_lb).level)),
    thresholds: THRESHOLDS,
  }
}
