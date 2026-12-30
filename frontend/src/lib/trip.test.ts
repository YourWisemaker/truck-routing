import { describe, expect, it } from 'vitest'
import { exampleDraft, toRequest, validateTrip } from './trip'

const now = new Date('2027-01-02T14:00:00Z')
const draft = exampleDraft(now)

describe('validateTrip', () => {
  it('turns the origin wall time into UTC', () => {
    const { trip } = validateTrip({ ...draft, departure: '2027-01-02T10:00', loadLb: '42,000' }, now)
    expect(toRequest(trip!)).toEqual({
      origin: { lat: 41.8781, lon: -87.6298 },
      destination: { lat: 39.7392, lon: -104.9903 },
      departure: '2027-01-02T16:00:00.000Z',
      load_lb: 42_000,
      interval_mi: 25,
    })
  })

  it.each([
    ['origin', { origin: null }],
    ['destination', { destination: null }],
    ['departure', { departure: '' }],
    ['departure', { departure: '2027-01-02T06:59' }],
    ['departure', { departure: '2027-01-12T08:01' }],
    ['load_lb', { loadLb: '' }],
    ['load_lb', { loadLb: '0' }],
    ['load_lb', { loadLb: '80001' }],
    ['load_lb', { loadLb: 'heavy' }],
  ])('reports %s for %o', (field, change) => {
    const { trip, errors } = validateTrip({ ...draft, ...change }, now)
    expect(trip).toBeNull()
    expect(Object.keys(errors!)).toEqual([field])
  })
})
