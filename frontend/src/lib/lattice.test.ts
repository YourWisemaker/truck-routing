import { describe, expect, it } from 'vitest'
import { blendHours, buildLatticeRaster, paintRaster, type LatticeRaster } from './lattice'
import type { ColorRamp } from './risk'

const SQUARE: [number, number][] = [
  [40, -100],
  [40, -99],
  [41, -100],
  [41, -99],
]
// Red equals the value, so a test can read the interpolated number back from the pixels.
const identityRamp: ColorRamp = {
  max: 255,
  rgba: Uint8ClampedArray.from({ length: 1024 }, (_, i) => (i % 4 === 3 ? 255 : i >> 2)),
}

function pixelAt(raster: LatticeRaster, values: (number | null)[], lat: number, lon: number) {
  const rgba = new Uint8ClampedArray(raster.width * raster.height * 4)
  const nodes = new Float32Array(values.length)
  blendHours([values], 0, nodes)
  paintRaster(raster, nodes, identityRamp, rgba)
  const { west, east, north, south } = raster.bounds
  const mercator = (value: number) => Math.asinh(Math.tan((value * Math.PI) / 180))
  const x = Math.floor(((lon - west) / (east - west)) * raster.width)
  const y = Math.floor(
    ((mercator(north) - mercator(lat)) / (mercator(north) - mercator(south))) * raster.height,
  )
  const at = (y * raster.width + x) * 4
  return { value: rgba[at], alpha: rgba[at + 3] }
}

describe('raster', () => {
  const raster = buildLatticeRaster(SQUARE, 1)

  it('leaves one cell around the nodes for the fade', () => {
    expect(raster.bounds).toEqual({ west: -101, south: 39, east: -98, north: 42 })
  })

  it('blends the four corners and places rows by Mercator latitude', () => {
    expect(pixelAt(raster, [0, 0, 200, 200], 40.5, -99.5).value).toBeCloseTo(100, -0.5)
    expect(pixelAt(raster, [0, 200, 0, 200], 40.5, -99.25).value).toBeCloseTo(150, -0.5)
  })

  it('fades to nothing one cell outside the nodes', () => {
    const values = [80, 80, 80, 80]
    expect(pixelAt(raster, values, 40.5, -99.5)).toEqual({ value: 80, alpha: 255 })
    const outside = pixelAt(raster, values, 40.5, -98.5)
    expect(outside.value).toBe(80)
    expect(outside.alpha).toBeGreaterThan(100)
    expect(outside.alpha).toBeLessThan(150)
    expect(pixelAt(raster, values, 40.5, -98.02).alpha).toBeLessThan(3)
  })

  it('leaves a missing node out of the average instead of reading it as zero', () => {
    const nearGap = pixelAt(raster, [80, 80, 80, null], 40.5, -99.5)
    expect(nearGap.value).toBe(80)
    expect(nearGap.alpha).toBeLessThan(255)
    expect(pixelAt(raster, [null, null, null, null], 40.5, -99.5).alpha).toBe(0)
  })
})

describe('blendHours', () => {
  const grid = [
    [0, 10, null, null],
    [10, null, 20, null],
  ]
  const at = (hour: number) => {
    const out = new Float32Array(4)
    blendHours(grid, hour, out)
    return [...out]
  }

  it('moves between hours', () => {
    expect(at(0.25)[0]).toBe(2.5)
  })

  it('uses the known hour while the other is missing', () => {
    expect(at(0.5)).toEqual([5, 10, 20, Number.NaN])
  })

  it('shows a gap on the hour that has no forecast', () => {
    expect(at(0)[2]).toBeNaN()
    expect(at(1)[1]).toBeNaN()
  })

  it('stays inside the forecast', () => {
    expect(at(-3)[0]).toBe(0)
    expect(at(99)[0]).toBe(10)
  })
})
