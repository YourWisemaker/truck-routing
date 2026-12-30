import type { Hazard, Heatmap, Level, MilesByLevel } from '../api/types'

export type HeatLayer = 'risk' | Hazard

export interface LevelStyle {
  level: Level
  key: keyof MilesByLevel
  label: string
  /** Shown inside every badge and map checkpoint, so a level never depends on color alone. */
  code: string
  color: string
  ink: string
  heatAlpha: number
}

const INK = '#14232a'
const WHITE = '#ffffff'

// Darkens as risk rises, so the order survives color blindness and grayscale.
// All pairs were checked with a color-vision simulator against the basemap color.
export const LEVELS: LevelStyle[] = [
  { level: 0, key: 'low', label: 'Low', code: '0', color: '#26788a', ink: WHITE, heatAlpha: 0.2 },
  { level: 1, key: 'moderate', label: 'Moderate', code: '1', color: '#f0b400', ink: INK, heatAlpha: 0.5 },
  { level: 2, key: 'high', label: 'High', code: '2', color: '#e2620b', ink: INK, heatAlpha: 0.6 },
  { level: 3, key: 'severe', label: 'Severe', code: '3', color: '#ad1029', ink: WHITE, heatAlpha: 0.66 },
  { level: 4, key: 'no_travel', label: 'No Travel', code: '4', color: '#3a1145', ink: WHITE, heatAlpha: 0.72 },
]

export const UNKNOWN: LevelStyle = {
  level: null,
  key: 'unknown',
  label: 'Unknown',
  code: '?',
  color: '#8a8f96',
  ink: INK,
  heatAlpha: 0,
}

export const ALL_LEVELS = [...LEVELS, UNKNOWN]

export const levelStyle = (level: Level) => (level === null ? UNKNOWN : LEVELS[level])

/** Risk grids hold whole levels, so between two nodes the level changes halfway. */
const RISK_BOUNDARIES = [0.5, 1.5, 2.5, 3.5]

export const boundariesFor = (layer: HeatLayer, thresholds: Heatmap['thresholds']) =>
  layer === 'risk' ? RISK_BOUNDARIES : thresholds[layer]

/** Which of the five level colors a value gets. For drawing only: real levels come from the API. */
export const levelIndexFor = (value: number, boundaries: number[]) =>
  boundaries.filter((boundary) => value >= boundary).length

export interface ColorRamp {
  /** RGBA bytes, one entry per step from 0 to `max`. */
  rgba: Uint8ClampedArray
  max: number
}

const RAMP_STEPS = 1024
const SOFT_EDGE = 0.25

const rgbaOf = ({ color, heatAlpha }: LevelStyle) => [
  ...[1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)),
  heatAlpha * 255,
]

/** Flat color per level with a short blend at each boundary, so the map reads the same as the legend. */
export function buildColorRamp(boundaries: number[]): ColorRamp {
  const max = boundaries[boundaries.length - 1] * 1.25
  const softness = SOFT_EDGE * (boundaries[1] - boundaries[0])
  const colors = LEVELS.map(rgbaOf)
  const rgba = new Uint8ClampedArray(RAMP_STEPS * 4)

  for (let step = 0; step < RAMP_STEPS; step++) {
    const value = (step / (RAMP_STEPS - 1)) * max
    const lower = levelIndexFor(value - softness, boundaries)
    const upper = levelIndexFor(value + softness, boundaries)
    const mix = lower === upper ? 0 : (value - boundaries[lower] + softness) / (2 * softness)
    for (let channel = 0; channel < 4; channel++) {
      const from = colors[lower][channel]
      rgba[step * 4 + channel] = from + (colors[upper][channel] - from) * mix
    }
  }
  return { rgba, max }
}
