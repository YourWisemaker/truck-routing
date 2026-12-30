import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { TripForm } from './TripForm'

const omaha = {
  properties: { name: 'Omaha', state: 'Nebraska', country: 'United States', countrycode: 'US' },
  geometry: { coordinates: [-95.94, 41.26] },
}
const oxford = { ...omaha, properties: { ...omaha.properties, name: 'Omaha Heights' } }
const sacramento = {
  properties: { ...omaha.properties, name: 'Sacramento', state: 'California' },
  geometry: { coordinates: [-121.49, 38.58] },
}

const fetchMock = vi.fn(async (url: string) =>
  Response.json({ features: url.includes('sacramento') ? [sacramento] : [omaha, oxford] }),
)

function renderForm(props = {}) {
  const onSubmit = vi.fn()
  const onIntervalChange = vi.fn()
  render(
    <TripForm
      isOpen
      submittedTrip={null}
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

async function pickSacramento(user: ReturnType<typeof userEvent.setup>) {
  const origin = screen.getByRole('combobox', { name: 'Origin' })
  await user.clear(origin)
  await user.type(origin, 'sacramento')
  await user.click(await screen.findByRole('option', { name: /Sacramento/ }))
}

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

it('does not let Enter pick from the list of an earlier search', async () => {
  const { user } = renderForm()
  const origin = screen.getByRole('combobox', { name: 'Origin' })
  await user.clear(origin)
  await user.type(origin, 'oma')
  await screen.findByRole('option', { name: /Omaha Heights/ })
  await user.type(origin, 'ha h{Enter}', { skipClick: true })
  expect((origin as HTMLInputElement).value).toBe('omaha h')
})

it('moves the default departure to the clock of a new origin', async () => {
  const { user } = renderForm()
  const departure = screen.getByLabelText(/^Departure/) as HTMLInputElement
  const inChicago = departure.value
  await pickSacramento(user)
  const hoursBehind = (Date.parse(inChicago) - Date.parse(departure.value)) / 3_600_000
  expect(hoursBehind).toBe(2)
})

it('keeps a departure the user typed when the origin changes', async () => {
  const { user } = renderForm()
  const departure = screen.getByLabelText(/^Departure/) as HTMLInputElement
  fireEvent.change(departure, { target: { value: '2027-01-05T06:00' } })
  await pickSacramento(user)
  expect(departure.value).toBe('2027-01-05T06:00')
})

it('moves focus to the first field that needs fixing', async () => {
  const { user } = renderForm()
  await user.clear(screen.getByLabelText(/^Load weight/))
  await user.clear(screen.getByRole('combobox', { name: 'Destination' }))
  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Destination' }))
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

it('reports a new checkpoint interval only once the form is closed', async () => {
  const open = renderForm()
  await open.user.click(screen.getByRole('radio', { name: '10 mi' }))
  expect(open.onIntervalChange).not.toHaveBeenCalled()
  cleanup()

  const closed = renderForm({ isOpen: false })
  await closed.user.click(screen.getByRole('radio', { name: '10 mi' }))
  expect(closed.onIntervalChange).toHaveBeenCalledWith(10)
})
