import type { IntervalMi, LatLon, TripRequest } from '../api/types'
import { nextQuarterHour, wallTimeToUtc } from './time'

export interface Place extends LatLon {
  label: string
  /** IANA name, such as America/Chicago. */
  zone: string
}

export interface TripDraft {
  origin: Place | null
  destination: Place | null
  /** Wall time at the origin. */
  departure: string
  loadLb: string
  intervalMi: IntervalMi
}

/** A validated trip. `departure` is UTC. */
export interface Trip {
  origin: Place
  destination: Place
  departure: string
  loadLb: number
  intervalMi: IntervalMi
}

export type TripErrors = Partial<Record<'origin' | 'destination' | 'departure' | 'load_lb', string>>

const MAX_LOAD_LB = 80_000
const HOUR_MS = 3_600_000
const EARLIEST_MS = -HOUR_MS
const LATEST_MS = 10 * 24 * HOUR_MS

const CHICAGO: Place = {
  label: 'Chicago, Illinois, United States',
  lat: 41.8781,
  lon: -87.6298,
  zone: 'America/Chicago',
}
const DENVER: Place = {
  label: 'Denver, Colorado, United States',
  lat: 39.7392,
  lon: -104.9903,
  zone: 'America/Denver',
}

export const exampleDraft = (now: Date): TripDraft => ({
  origin: CHICAGO,
  destination: DENVER,
  departure: nextQuarterHour(now, CHICAGO.zone),
  loadLb: '42000',
  intervalMi: 25,
})

export function validateTrip(
  draft: TripDraft,
  now: Date,
): { trip: Trip; errors: null } | { trip: null; errors: TripErrors } {
  const { origin, destination, intervalMi } = draft
  const loadLb = Number(draft.loadLb.replaceAll(',', ''))

  const errors: TripErrors = {}
  if (!origin) errors.origin = 'Pick the origin from the list.'
  if (!destination) errors.destination = 'Pick the destination from the list.'
  if (!(loadLb > 0 && loadLb <= MAX_LOAD_LB)) errors.load_lb = 'Enter a weight from 1 to 80,000 lb.'

  // The typed time has no meaning until the origin gives it a zone.
  const departure = wallTimeToUtc(draft.departure, origin?.zone ?? 'UTC')
  const ahead = departure.getTime() - now.getTime()
  if (Number.isNaN(ahead)) errors.departure = 'Enter a departure date and time.'
  else if (origin && ahead < EARLIEST_MS) errors.departure = 'Departure is in the past.'
  else if (origin && ahead > LATEST_MS) {
    errors.departure = 'The forecast covers departures up to 10 days ahead.'
  }

  if (!origin || !destination || Object.keys(errors).length > 0) return { trip: null, errors }
  return {
    trip: { origin, destination, departure: departure.toISOString(), loadLb, intervalMi },
    errors: null,
  }
}

const point = ({ lat, lon }: LatLon) => ({ lat, lon })

export const toRequest = (trip: Trip): TripRequest => ({
  origin: point(trip.origin),
  destination: point(trip.destination),
  departure: trip.departure,
  load_lb: trip.loadLb,
  interval_mi: trip.intervalMi,
})

/** Same key, same weather. The checkpoint interval changes neither the heatmap nor the routes. */
export const tripKey = (trip: Trip) => JSON.stringify({ ...toRequest(trip), interval_mi: null })

/** "Chicago, Illinois" */
export const shortLabel = (place: { label: string }) =>
  place.label.split(', ').slice(0, 2).join(', ')
