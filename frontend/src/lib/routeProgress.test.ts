import { expect, it } from 'vitest'
import type { Checkpoint, Route } from '../api/types'
import { createTruckLocator, driveSpans } from './routeProgress'

const checkpoint = (mile: number, eta: string, level: Checkpoint['level']) =>
  ({ mile, eta, level }) as Checkpoint

// Slow first half, fast second half, with a bend in the road at the middle.
const route = {
  geometry: [
    [-100, 0],
    [-99, 0],
    [-99, 1],
  ],
  checkpoints: [
    checkpoint(0, '2027-01-02T00:00:00Z', 0),
    checkpoint(50, '2027-01-02T02:00:00Z', 3),
    checkpoint(100, '2027-01-02T03:00:00Z', 3),
  ],
} as unknown as Route

it('follows the road and the checkpoint times', () => {
  const locate = createTruckLocator(route)
  const expectAt = (hour: number, lon: number, lat: number) => {
    expect(locate(hour)[0]).toBeCloseTo(lon, 3)
    expect(locate(hour)[1]).toBeCloseTo(lat, 3)
  }
  expectAt(0, -100, 0)
  expectAt(1, -99.5, 0)
  expectAt(2.5, -99, 0.5)
  expectAt(48, -99, 1)
})

it('switches level halfway between checkpoints and joins equal neighbors', () => {
  expect(driveSpans(route)).toEqual([
    { from: 0, to: 1, level: 0 },
    { from: 1, to: 3, level: 3 },
  ])
})
