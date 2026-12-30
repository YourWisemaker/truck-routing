/**
 * Turns the forecast nodes (a ragged strip of a regular lat/lon lattice) into a smooth raster.
 * Everything that depends only on node positions is computed once. A frame blends node values
 * and looks up a color, which keeps the time slider cheap.
 */
import type { ColorRamp } from './risk'

const LONG_SIDE_PX = 512

export interface LatticeRaster {
  width: number
  height: number
  bounds: { west: number; south: number; east: number; north: number }
  /** Index of each covered pixel, and its four corner nodes with bilinear weights. */
  pixels: Uint32Array
  corners: Uint32Array
  weights: Float32Array
}

const mercatorY = (lat: number) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360))
const latFromMercatorY = (y: number) => (360 / Math.PI) * Math.atan(Math.exp(y)) - 90

export function buildLatticeRaster(nodes: [number, number][], step: number): LatticeRaster {
  const lats = nodes.map(([lat]) => lat)
  const lons = nodes.map(([, lon]) => lon)
  // One extra cell on each side gives the edge room to fade out.
  const south = Math.min(...lats) - step
  const north = Math.max(...lats) + step
  const west = Math.min(...lons) - step
  const east = Math.max(...lons) + step

  const columns = Math.round((east - west) / step) + 1
  const nodeAt = new Map<number, number>()
  nodes.forEach(([lat, lon], index) => {
    nodeAt.set(Math.round((lat - south) / step) * columns + Math.round((lon - west) / step), index)
  })

  const top = mercatorY(north)
  const spanY = top - mercatorY(south)
  const spanX = ((east - west) * Math.PI) / 180
  const scale = LONG_SIDE_PX / Math.max(spanX, spanY)
  const width = Math.max(2, Math.round(spanX * scale))
  const height = Math.max(2, Math.round(spanY * scale))

  const pixels: number[] = []
  const corners: number[] = []
  const weights: number[] = []
  for (let y = 0; y < height; y++) {
    // Rows are evenly spaced on the map, which is Mercator, and not in latitude.
    const row = (latFromMercatorY(top - ((y + 0.5) / height) * spanY) - south) / step
    const row0 = Math.floor(row)
    const fy = row - row0
    for (let x = 0; x < width; x++) {
      const column = (((x + 0.5) / width) * (east - west)) / step
      const column0 = Math.floor(column)
      const fx = column - column0
      const base = row0 * columns + column0
      const ids = [base, base + 1, base + columns, base + columns + 1].map((id) => nodeAt.get(id))
      if (ids.every((id) => id === undefined)) continue
      const shares = [(1 - fx) * (1 - fy), fx * (1 - fy), (1 - fx) * fy, fx * fy]
      pixels.push(y * width + x)
      ids.forEach((id, corner) => {
        corners.push(id ?? 0)
        weights.push(id === undefined ? 0 : shares[corner])
      })
    }
  }
  return {
    width,
    height,
    bounds: { west, south, east, north },
    pixels: Uint32Array.from(pixels),
    corners: Uint32Array.from(corners),
    weights: Float32Array.from(weights),
  }
}

/** Blends two hours into `out`. NaN marks a node with no forecast in either hour. */
export function blendHours(grid: (number | null)[][], hour: number, out: Float32Array) {
  const last = grid.length - 1
  const clamped = Math.min(Math.max(hour, 0), last)
  const h0 = Math.floor(clamped)
  const from = grid[h0]
  const to = grid[Math.min(h0 + 1, last)]
  const mix = clamped - h0
  for (let n = 0; n < out.length; n++) {
    // On a whole hour only that hour counts, so a missing forecast is never filled from the next one.
    const a = from[n] ?? (mix > 0 ? to[n] : null) ?? Number.NaN
    const b = to[n] ?? a
    out[n] = mix > 0 ? a + (b - a) * mix : a
  }
}

/** Writes one RGBA frame. Missing corners drop out of the average and thin the color instead. */
export function paintRaster(
  raster: LatticeRaster,
  values: Float32Array,
  ramp: ColorRamp,
  rgba: Uint8ClampedArray,
) {
  const { pixels, corners, weights } = raster
  const lastStep = ramp.rgba.length / 4 - 1
  const toStep = lastStep / ramp.max
  for (let i = 0; i < pixels.length; i++) {
    let sum = 0
    let coverage = 0
    for (let k = i * 4; k < i * 4 + 4; k++) {
      const value = values[corners[k]]
      if (Number.isNaN(value)) continue
      sum += value * weights[k]
      coverage += weights[k]
    }
    const target = pixels[i] * 4
    if (coverage <= 0) {
      rgba[target + 3] = 0
      continue
    }
    const step = Math.min(lastStep, Math.round((sum / coverage) * toStep)) * 4
    const fade = coverage * coverage * (3 - 2 * coverage)
    rgba[target] = ramp.rgba[step]
    rgba[target + 1] = ramp.rgba[step + 1]
    rgba[target + 2] = ramp.rgba[step + 2]
    rgba[target + 3] = ramp.rgba[step + 3] * fade
  }
}
