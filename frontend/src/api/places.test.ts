import { expect, it } from 'vitest'
import { toPlaces } from './places'

const feature = (properties: object, lon = -100) => ({
  properties: { countrycode: 'US', country: 'United States', ...properties },
  geometry: { coordinates: [lon, 40] as [number, number] },
})
const zoneOf = () => 'America/Chicago'

it('keeps North America, drops duplicates and stops at six', () => {
  const places = toPlaces(
    [
      feature({ name: 'Denver', state: 'Colorado' }, -105),
      feature({ name: 'Denver', state: 'Colorado' }, -104),
      feature({ name: 'Denver', country: 'Germany', countrycode: 'DE' }),
      ...['Iowa', 'Indiana', 'Ohio', 'Texas', 'Utah', 'Maine'].map((state) =>
        feature({ name: 'Denver', state }),
      ),
    ],
    zoneOf,
  )
  expect(places).toHaveLength(6)
  expect(places[0]).toEqual({
    label: 'Denver, Colorado, United States',
    lat: 40,
    lon: -105,
    zone: 'America/Chicago',
  })
})

it('builds an address when the place has no name', () => {
  const [place] = toPlaces(
    [feature({ housenumber: '12', street: 'Main St', city: 'Omaha', state: 'Nebraska' })],
    zoneOf,
  )
  expect(place.label).toBe('12 Main St, Omaha, Nebraska, United States')
})
