# ADR 0008: Map and geocoding

- Status: Accepted
- Date: 2026-12-31
- Decision-maker: Arief Fitranto

## Context

The map has to draw three long route lines coloured per segment, checkpoint markers, and a heatmap that changes every slider frame (ADR 0006), and stay responsive on a phone. The user needs to type places and get suggestions. No API keys, no billing account.

## Decision

- Map: MapLibre GL JS.
- Tiles: OpenFreeMap vector tiles and style. No key, no registration.
- Geocoding: Photon (the public server), with results limited to the US, Canada and Mexico, at most 6 per query.
- The browser calls Photon directly. Input is debounced, results are cached in memory, and queries under 3 characters make no call.

## Alternatives

- Leaflet with raster tiles. Lighter and simpler. But route lines with thousands of vertices and a per-frame canvas overlay are smoother on a GPU map, and MapLibre has a canvas source built in.
- Mapbox GL JS or Google Maps. Good data and geocoders. Both need a key and a billing account, and a public demo exposes the key to abuse.
- Keyed tile hosts (MapTiler, Stadia and similar). Free tiers exist, but it is a key to manage and a quota to watch.
- OpenStreetMap's own raster tile servers. Their usage policy does not allow this kind of app traffic.
- Nominatim for geocoding. Its public policy forbids autocomplete use. Photon is built for search-as-you-type.
- Proxying Photon through Django. This was the first choice, for one response shape and a shared cache. Measured on 2026-12-31, Photon refuses connections from Render's IPs, so it cannot work on our host. It would also tie place search to a sleeping backend.

## Consequences

- No keys anywhere in the frontend or backend.
- OpenFreeMap and the public Photon server are free services with no uptime promise. If tiles fail, routes still draw on a blank background. If Photon fails, the form says place search is not responding and a new plan cannot start.
- Place search works while the backend is still waking, so the wait overlaps with the user filling in the form.
- The country filter and result shaping live in one frontend module. Swapping the provider means a frontend release.
- Photon is built on OpenStreetMap data. Street addresses are patchy in places. City and town names, which is what a trip plan mostly needs, are well covered.
- MapLibre is a large script (several hundred KB compressed). It is the biggest part of the bundle and is accepted for what it does.
- Attribution for OpenStreetMap and OpenFreeMap must stay visible on the map.
