import { describe, expect, it } from 'vitest'
import { boundariesFor, buildColorRamp, LEVELS, levelIndexFor, levelStyle } from './risk'

const thresholds = { wind: [25, 35, 45, 55], rain: [0.1, 0.25, 0.5, 1], snow: [0.5, 1, 2, 3] }

function colorAt(value: number, boundaries: number[]) {
  const { rgba, max } = buildColorRamp(boundaries)
  const step = Math.min(rgba.length / 4 - 1, Math.round((value / max) * (rgba.length / 4 - 1)))
  const hex = [...rgba.slice(step * 4, step * 4 + 3)].map((n) => n.toString(16).padStart(2, '0'))
  return `#${hex.join('')}`
}

describe('levelIndexFor', () => {
  it.each([
    [0, 0],
    [24.9, 0],
    [25, 1],
    [34.9, 1],
    [35, 2],
    [54.9, 3],
    [55, 4],
    [120, 4],
  ])('puts wind of %s mph at level %s', (value, level) => {
    expect(levelIndexFor(value, thresholds.wind)).toBe(level)
  })
})

describe('buildColorRamp', () => {
  it('uses the legend color in the middle of each level', () => {
    const middles = [10, 30, 40, 50, 65]
    expect(middles.map((value) => colorAt(value, thresholds.wind))).toEqual(
      LEVELS.map((style) => style.color),
    )
  })

  it('gives each whole risk level its own color', () => {
    const boundaries = boundariesFor('risk', thresholds)
    expect([0, 1, 2, 3, 4].map((level) => colorAt(level, boundaries))).toEqual(
      LEVELS.map((style) => style.color),
    )
  })
})

it('names a missing level Unknown, never Low', () => {
  expect(levelStyle(null).label).toBe('Unknown')
  expect(levelStyle(0).label).toBe('Low')
})
