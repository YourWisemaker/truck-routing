// A made-up storm for development. The real rules live in the backend.
import type { Checkpoint, Hazard, Level } from '../api/types'

export const THRESHOLDS: Record<Hazard, number[]> = {
  wind: [25, 35, 45, 55],
  rain: [0.1, 0.25, 0.5, 1.0],
  snow: [0.5, 1.0, 2.0, 3.0],
}

type Weather = Pick<Checkpoint, 'wind_mph' | 'rain_in_hr' | 'snow_in_hr'>

const bell = (x: number, width: number) => Math.exp(-(x * x) / (2 * width * width))

/** A low crossing the plains from west to east over two days, snow on its north side, rain south. */
export function weatherAt(lat: number, lon: number, hour: number, strength: number): Weather {
  // A patch with no forecast, to show how gaps look.
  if (lat > 43.2 && lon > -99.5 && lon < -97.5) {
    return { wind_mph: null, rain_in_hr: null, snow_in_hr: null }
  }
  const stormLon = -105 + hour * 0.38
  const stormLat = 41.6 + Math.sin(hour / 9) * 0.6
  const dx = (lon - stormLon) * 0.76
  const dy = lat - stormLat
  const ripple = 1 + 0.18 * Math.sin(lon * 2.1 + hour * 0.4) * Math.cos(lat * 2.7)
  return {
    wind_mph: 9 + 52 * strength * ripple * bell(Math.hypot(dx, dy) - 0.7, 1.7),
    snow_in_hr: 3.3 * strength * ripple * bell(dx + 0.4, 1.6) * bell(dy - 0.7, 1),
    rain_in_hr: 0.9 * strength * ripple * bell(dx - 0.8, 1.8) * bell(dy + 2.1, 1),
  }
}

export function classify(weather: Weather, loadLb: number) {
  const levelOf = (value: number | null, limits: number[]) =>
    value === null ? null : (limits.filter((limit) => value >= limit).length as Level)
  const wind = weather.wind_mph
  const base = levelOf(wind, THRESHOLDS.wind)
  let raised = base
  if (wind !== null && wind >= 45 && loadLb > 30_000) raised = 4
  else if (wind !== null && wind >= 35 && loadLb > 40_000) raised = 3
  const levels = {
    wind: raised,
    rain: levelOf(weather.rain_in_hr, THRESHOLDS.rain),
    snow: levelOf(weather.snow_in_hr, THRESHOLDS.snow),
  }
  const known = Object.values(levels).filter((level) => level !== null)
  const level = known.length === 3 ? (Math.max(...known) as Level) : null
  return { levels, level, load_adjusted: raised !== base }
}
