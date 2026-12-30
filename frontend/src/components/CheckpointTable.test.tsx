import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import type { Checkpoint, Route } from '../api/types'
import { CheckpointTable } from './CheckpointTable'

afterEach(cleanup)

const LOW = { wind: 0, rain: 0, snow: 0 } as const

function renderTable(...etas: string[]) {
  const checkpoints: Checkpoint[] = etas.map((eta, index) => ({
    mile: index * 25,
    lat: 41,
    lon: -90,
    eta,
    wind_mph: 24.6,
    rain_in_hr: 0.098,
    snow_in_hr: 0.496,
    levels: LOW,
    level: 0,
    load_adjusted: false,
  }))
  const route = { name: 'via I-80 W', checkpoints } as Route
  render(
    <CheckpointTable route={route} zone="America/Chicago" activeIndex={null} onSelect={vi.fn()} />,
  )
}

it('names the zone once when it holds for the whole drive', () => {
  renderTable('2027-01-02T14:00:00Z', '2027-01-02T15:00:00Z')
  expect(screen.getByRole('columnheader', { name: 'ETA (CST)' })).toBeTruthy()
})

it('names the zone per row when clocks change on the way', () => {
  renderTable('2027-03-14T07:30:00Z', '2027-03-14T08:30:00Z')
  expect(screen.getByRole('columnheader', { name: 'ETA' })).toBeTruthy()
  expect(screen.getByRole('cell', { name: 'Sun 1:30 AM CST' })).toBeTruthy()
  expect(screen.getByRole('cell', { name: 'Sun 3:30 AM CDT' })).toBeTruthy()
})

it('never rounds a Low value up to the Moderate limit', () => {
  renderTable('2027-01-02T14:00:00Z')
  const [, ...cells] = screen.getAllByRole('cell').map((cell) => cell.textContent)
  expect(cells.slice(0, 3)).toEqual(['24.6', '0.098', '0.496'])
})
