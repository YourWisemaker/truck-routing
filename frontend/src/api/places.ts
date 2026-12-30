// Place search goes from the browser straight to Photon (docs/adr/0008-map-and-geocoding.md).
import type { Place } from '../lib/trip'

const PHOTON_URL = 'https://photon.komoot.io/api/'
const COUNTRIES = new Set(['US', 'CA', 'MX'])
const NORTH_AMERICA = '-170,14,-50,72'
const MAX_RESULTS = 6
// The country filter and duplicates drop some results, so ask for more than we show.
const REQUEST_LIMIT = 15
export const MIN_QUERY_LENGTH = 3

interface PhotonProperties {
  name?: string
  housenumber?: string
  street?: string
  city?: string
  state?: string
  country?: string
  countrycode?: string
}

interface PhotonFeature {
  properties: PhotonProperties
  geometry: { coordinates: [lon: number, lat: number] }
}

const cache = new Map<string, Place[]>()

function labelOf({ name, housenumber, street, city, state, country }: PhotonProperties) {
  const address = [housenumber, street].filter(Boolean).join(' ')
  const parts = [name ?? address, city, state, country].filter(Boolean)
  return parts.filter((part, index) => parts.indexOf(part) === index).join(', ')
}

export function toPlaces(
  features: PhotonFeature[],
  zoneOf: (lat: number, lon: number) => string,
): Place[] {
  const places = new Map<string, Place>()
  for (const { properties, geometry } of features) {
    if (!COUNTRIES.has(properties.countrycode ?? '')) continue
    const label = labelOf(properties)
    const [lon, lat] = geometry.coordinates
    if (!places.has(label)) places.set(label, { label, lat, lon, zone: zoneOf(lat, lon) })
    if (places.size === MAX_RESULTS) break
  }
  return [...places.values()]
}

export async function searchPlaces(query: string, signal: AbortSignal): Promise<Place[]> {
  const key = query.trim().toLowerCase()
  if (key.length < MIN_QUERY_LENGTH) return []
  const cached = cache.get(key)
  if (cached) return cached

  const params = new URLSearchParams({
    q: key,
    limit: String(REQUEST_LIMIT),
    lang: 'en',
    bbox: NORTH_AMERICA,
  })
  const [response, { default: zoneOf }] = await Promise.all([
    fetch(`${PHOTON_URL}?${params}`, { signal }),
    // About 70 KB of zone borders, not needed until someone searches.
    import('@photostructure/tz-lookup'),
  ])
  if (!response.ok) throw new Error(`Photon answered HTTP ${response.status}`)
  const places = toPlaces((await response.json()).features, zoneOf)
  cache.set(key, places)
  return places
}
