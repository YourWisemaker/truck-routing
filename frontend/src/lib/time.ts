// The API speaks UTC. The UI speaks the origin's local time ("wall time", as 2027-01-02T08:00).

const MINUTE_MS = 60_000
const HOUR_MS = 60 * MINUTE_MS
const DAY_MS = 24 * HOUR_MS

const formatters = new Map<string, Intl.DateTimeFormat>()

// Building a formatter is slow and the slider formats on every frame.
function formatter(zone: string, options: Intl.DateTimeFormatOptions) {
  const key = zone + JSON.stringify(options)
  let cached = formatters.get(key)
  if (!cached) {
    cached = new Intl.DateTimeFormat('en-US', { timeZone: zone, ...options })
    formatters.set(key, cached)
  }
  return cached
}

export function utcToWallTime(utc: Date, zone: string): string {
  const parts = formatter(zone, {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(utc)
  const get = (type: string) => parts.find((part) => part.type === type)?.value
  return `${get('year')}-${get('month')}-${get('day')}T${get('hour')}:${get('minute')}`
}

function offsetMs(utcMs: number, zone: string) {
  const minute = Math.floor(utcMs / MINUTE_MS) * MINUTE_MS
  return Date.parse(`${utcToWallTime(new Date(minute), zone)}Z`) - minute
}

/**
 * A repeated hour (clocks go back) means the first of the two.
 * A skipped hour (clocks go forward) moves on by the skipped amount, so 2:30 becomes 3:30.
 */
export function wallTimeToUtc(wall: string, zone: string): Date {
  const asIfUtc = Date.parse(`${wall}Z`)
  if (Number.isNaN(asIfUtc)) return new Date(Number.NaN)
  const before = offsetMs(asIfUtc - DAY_MS, zone)
  const after = offsetMs(asIfUtc + DAY_MS, zone)
  const match = [before, after].find((offset) => offsetMs(asIfUtc - offset, zone) === offset)
  return new Date(asIfUtc - (match ?? before))
}

/** Every zone in use is a multiple of 15 minutes from UTC, so rounding in UTC is safe. */
export function nextQuarterHour(now: Date, zone: string): string {
  const quarter = 15 * MINUTE_MS
  return utcToWallTime(new Date(Math.ceil(now.getTime() / quarter) * quarter), zone)
}

/** "Sat, Jan 2, 8:00 AM CST" */
export const formatDateTime = (utc: Date, zone: string) =>
  formatter(zone, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(utc)

/** "Sat" */
export const formatDay = (utc: Date, zone: string) =>
  formatter(zone, { weekday: 'short' }).format(utc)

/** "8:00 AM" */
export const formatTime = (utc: Date, zone: string) =>
  formatter(zone, { hour: 'numeric', minute: '2-digit' }).format(utc)

/** "CST" */
export const zoneLabel = (utc: Date, zone: string) =>
  formatter(zone, { timeZoneName: 'short' })
    .formatToParts(utc)
    .find((part) => part.type === 'timeZoneName')?.value ?? zone

export const addHours = (utc: Date, hours: number) => new Date(utc.getTime() + hours * HOUR_MS)

export const hoursBetween = (start: string, end: string) =>
  (Date.parse(end) - Date.parse(start)) / HOUR_MS

export function formatDuration(seconds: number) {
  const minutes = Math.round(seconds / 60)
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, '0')} min`
}
