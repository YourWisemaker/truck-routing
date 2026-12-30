import { cleanup, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TripForm } from './TripForm'

const omaha = {
  properties: { name: 'Omaha', state: 'Nebraska', country: 'United States', countrycode: 'US' },
  geometry: { coordinates: [-95.94, 41.26] },
}
const oxford = { ...omaha, properties: { ...omaha.properties, name: 'Omaha Heights' } }

const fetchMock = vi.fn(async () => Response.json({ features: [omaha, oxford] }))

function renderForm(props = {}) {
  const onSubmit = vi.fn()
  const onIntervalChange = vi.fn()
  render(
    <TripForm
      isOpen
      submittedTrip={null}
      isPlanning={false}
      serverErrors={{}}
      onSubmit={onSubmit}
      onEdit={vi.fn()}
      onIntervalChange={onIntervalChange}
      {...props}
    />,
  )
  return { onSubmit, onIntervalChange, user: userEvent.setup() }
}

beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => {
  cleanup()
  fetchMock.mockClear()
  vi.unstubAllGlobals()
})

it('submits the example trip with one click', async () => {
  const { user, onSubmit } = renderForm()
  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({
      origin: expect.objectContaining({ zone: 'America/Chicago' }),
      loadLb: 42_000,
      intervalMi: 25,
    }),
  )
})

it('refuses typed text until a place is picked, then picks with the keyboard', async () => {
  const { user, onSubmit } = renderForm()
  const origin = screen.getByRole('combobox', { name: 'Origin' })
  await user.clear(origin)
  await user.type(origin, 'omaha')
  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  expect(onSubmit).not.toHaveBeenCalled()
  expect(screen.getByText('Pick the origin from the list.')).toBeTruthy()
  expect(origin.getAttribute('aria-invalid')).toBe('true')

  await user.click(origin)
  await screen.findByRole('option', { name: /Omaha Heights/ })
  expect(fetchMock).toHaveBeenCalledTimes(1)
  await user.keyboard('{ArrowDown}{Enter}')
  expect((origin as HTMLInputElement).value).toBe('Omaha Heights, Nebraska, United States')
  expect(screen.queryByRole('option')).toBeNull()

  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  expect(onSubmit).toHaveBeenCalledTimes(1)
})

it('says so when place search is down', async () => {
  fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'))
  const { user } = renderForm()
  await user.type(screen.getByRole('combobox', { name: 'Destination' }), ' tulsa')
  await waitFor(() => expect(screen.getByText(/Place search is not responding/)).toBeTruthy())
})

it('ties a server error to its field', () => {
  renderForm({ serverErrors: { departure: 'Too far ahead.' } })
  const field = screen.getByLabelText(/^Departure/)
  const message = document.getElementById(field.getAttribute('aria-describedby')!)
  expect(message?.textContent).toBe('Too far ahead.')
})

it('reports a new checkpoint interval', async () => {
  const { user, onIntervalChange } = renderForm()
  await user.click(screen.getByRole('radio', { name: '10 mi' }))
  expect(onIntervalChange).toHaveBeenCalledWith(10)
})
