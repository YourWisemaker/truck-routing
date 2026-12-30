/**
 * Relays forecast requests from the Django API to Open-Meteo.
 *
 * Open-Meteo's free quota is per IP, and the shared IPs of our backend host have none left
 * (docs/adr/0003-weather.md). Only coordinates and the time window are taken from the caller,
 * so this cannot be used as a general proxy.
 */
const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast'
const FIXED_PARAMS = {
  hourly: 'wind_speed_10m,rain,showers,snowfall',
  wind_speed_unit: 'mph',
  precipitation_unit: 'inch',
  timeformat: 'unixtime',
  timezone: 'GMT',
}
const MAX_POINTS = 100
const TIMEOUT_MS = 6_000
const COORDINATES = /^-?\d+(\.\d+)?(,-?\d+(\.\d+)?)*$/
const HOUR = /^\d{4}-\d{2}-\d{2}T\d{2}:00$/

/** Open-Meteo sometimes stalls a new connection. A second try usually answers at once. */
async function fetchTwice(url: string): Promise<Response> {
  const attempt = () => fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
  return attempt().catch(attempt)
}

export async function GET(request: Request): Promise<Response> {
  const params = new URL(request.url).searchParams
  const latitude = params.get('latitude') ?? ''
  const longitude = params.get('longitude') ?? ''
  const start_hour = params.get('start_hour') ?? ''
  const end_hour = params.get('end_hour') ?? ''

  const isValid =
    COORDINATES.test(latitude) &&
    COORDINATES.test(longitude) &&
    HOUR.test(start_hour) &&
    HOUR.test(end_hour) &&
    latitude.split(',').length <= MAX_POINTS
  if (!isValid) return Response.json({ error: true, reason: 'Invalid parameters' }, { status: 400 })

  const query = new URLSearchParams({ latitude, longitude, start_hour, end_hour, ...FIXED_PARAMS })
  try {
    const upstream = await fetchTwice(`${FORECAST_URL}?${query}`)
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        'Content-Type': 'application/json',
        'Cache-Control': upstream.ok ? 'public, s-maxage=1800' : 'no-store',
      },
    })
  } catch {
    return Response.json({ error: true, reason: 'Forecast service unreachable' }, { status: 502 })
  }
}
