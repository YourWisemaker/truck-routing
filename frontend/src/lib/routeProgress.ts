import type { Level, Route } from '../api/types'
import { hoursBetween } from './time'

type LonLat = [lon: number, lat: number]

function distance([lon1, lat1]: LonLat, [lon2, lat2]: LonLat) {
  const rad = Math.PI / 180
  const h =
    Math.sin(((lat2 - lat1) * rad) / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(((lon2 - lon1) * rad) / 2) ** 2
  return 2 * Math.asin(Math.sqrt(h))
}

/** Index of the last entry at or below `target`, leaving room for a next entry. */
function intervalAt(sorted: number[], target: number) {
  let low = 0
  let high = sorted.length - 2
  while (low < high) {
    const middle = Math.ceil((low + high) / 2)
    if (sorted[middle] <= target) low = middle
    else high = middle - 1
  }
  return low
}

function interpolate(xs: number[], ys: number[], x: number) {
  const i = intervalAt(xs, x)
  const span = xs[i + 1] - xs[i]
  const t = span > 0 ? Math.min(Math.max((x - xs[i]) / span, 0), 1) : 0
  return ys[i] + (ys[i + 1] - ys[i]) * t
}

const checkpointHours = ({ checkpoints }: Route) =>
  checkpoints.map(({ eta }) => hoursBetween(checkpoints[0].eta, eta))

/** Where the truck is at a given hour, following the road. Holds at both ends of the trip. */
export function createTruckLocator(route: Route): (hour: number) => LonLat {
  const hours = checkpointHours(route)
  const miles = route.checkpoints.map(({ mile }) => mile)
  const along = [0]
  for (let i = 1; i < route.geometry.length; i++) {
    along.push(along[i - 1] + distance(route.geometry[i - 1], route.geometry[i]))
  }
  const perMile = along[along.length - 1] / miles[miles.length - 1]
  const lons = route.geometry.map(([lon]) => lon)
  const lats = route.geometry.map(([, lat]) => lat)

  return (hour) => {
    const at = interpolate(hours, miles, hour) * perMile
    return [interpolate(along, lons, at), interpolate(along, lats, at)]
  }
}

export interface DriveSpan {
  from: number
  to: number
  level: Level
}

/** The level the truck meets hour by hour. Each checkpoint covers half the way to its neighbors. */
export function driveSpans(route: Route): DriveSpan[] {
  const hours = checkpointHours(route)
  const last = hours.length - 1
  const spans: DriveSpan[] = []
  route.checkpoints.forEach(({ level }, i) => {
    const from = i === 0 ? 0 : (hours[i - 1] + hours[i]) / 2
    const to = i === last ? hours[i] : (hours[i] + hours[i + 1]) / 2
    const previous = spans.at(-1)
    if (previous?.level === level) previous.to = to
    else spans.push({ from, to, level })
  })
  return spans
}
