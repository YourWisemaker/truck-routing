import { describe, expect, it } from 'vitest'
import { formatDateTime, formatDuration, nextQuarterHour, wallTimeToUtc, zoneLabel } from './time'

const utc = (wall: string, zone: string) => wallTimeToUtc(wall, zone).toISOString().slice(0, 16)

describe('wallTimeToUtc', () => {
  it.each([
    ['winter', '2027-01-02T08:00', 'America/Chicago', '2027-01-02T14:00'],
    ['summer', '2027-07-02T08:00', 'America/Chicago', '2027-07-02T13:00'],
    ['a zone without daylight saving', '2027-07-02T08:00', 'America/Phoenix', '2027-07-02T15:00'],
    ['a half hour zone', '2027-01-02T08:00', 'America/St_Johns', '2027-01-02T11:30'],
    ['the last minute before clocks go forward', '2027-03-14T01:59', 'America/Chicago', '2027-03-14T07:59'],
    ['the first minute after clocks go forward', '2027-03-14T03:00', 'America/Chicago', '2027-03-14T08:00'],
    ['a skipped time, moved on an hour', '2027-03-14T02:30', 'America/Chicago', '2027-03-14T08:30'],
    ['a repeated time, first of the two', '2027-11-07T01:30', 'America/Chicago', '2027-11-07T06:30'],
    ['just after the repeated hour', '2027-11-07T02:00', 'America/Chicago', '2027-11-07T08:00'],
  ])('converts %s', (_case, wall, zone, expected) => {
    expect(utc(wall, zone)).toBe(expected)
  })

  it('gives an invalid date for an empty field', () => {
    expect(wallTimeToUtc('', 'America/Chicago').getTime()).toBeNaN()
  })
})

describe('nextQuarterHour', () => {
  it.each([
    ['2027-01-02T14:07:20Z', '2027-01-02T08:15'],
    ['2027-01-02T14:15:00Z', '2027-01-02T08:15'],
    ['2027-01-03T05:50:00Z', '2027-01-03T00:00'],
  ])('rounds %s up on the clock at the origin', (now, expected) => {
    expect(nextQuarterHour(new Date(now), 'America/Chicago')).toBe(expected)
  })
})

describe('formatting', () => {
  it('shows the zone in force at that moment', () => {
    expect(zoneLabel(new Date('2027-03-14T07:59:00Z'), 'America/Chicago')).toBe('CST')
    expect(zoneLabel(new Date('2027-03-14T08:00:00Z'), 'America/Chicago')).toBe('CDT')
  })

  it('formats in the given zone and not the browser zone', () => {
    const text = formatDateTime(new Date('2027-01-02T14:00:00Z'), 'America/Chicago')
    expect(text).toBe('Sat, Jan 2, 8:00 AM CST')
  })

  it('carries rounded minutes into the hour', () => {
    expect(formatDuration(7_199)).toBe('2 h 00 min')
  })
})
