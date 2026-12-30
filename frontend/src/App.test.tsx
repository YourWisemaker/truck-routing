import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import type { Plan, TripRequest } from './api/types'
import { mockPlan } from './mocks/plan'

// WebGL does not exist in jsdom. The map is covered by browser checks.
const mapPlans: (Plan | null)[] = []
vi.mock('./map/MapView', () => ({
  default: ({ plan }: { plan: Plan | null }) => {
    mapPlans.push(plan)
    return null
  },
}))

let answerPlan: (response: Response) => void
let sent: TripRequest[]

const succeed = () => answerPlan(Response.json(mockPlan(sent.at(-1)!, 1)))
const fail = () =>
  answerPlan(
    Response.json(
      { error: { code: 'routing_unavailable', message: 'Routing service is not responding.' } },
      { status: 503 },
    ),
  )

beforeEach(() => {
  sent = []
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
  Element.prototype.scrollIntoView = vi.fn()
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/api/health')) return Response.json({ status: 'ok' })
    if (url.endsWith('/api/heatmap')) return new Response('', { status: 503 })
    sent.push(JSON.parse(String(init.body)))
    return new Promise<Response>((resolve) => {
      answerPlan = resolve
    })
  })
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

async function setLoad(user: ReturnType<typeof userEvent.setup>, value: string) {
  const load = screen.getByLabelText(/^Load weight/)
  await user.clear(load)
  await user.type(load, value)
}

it('sends the edited trip when the form was changed while waiting', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  await user.click(screen.getByRole('button', { name: 'Edit trip' }))
  await setLoad(user, '20000')
  succeed()
  await screen.findByRole('region', { name: 'Recommendation' })
  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  succeed()
  expect(await screen.findByText(/20,000 lb/)).toBeTruthy()
  expect(sent.map((trip) => trip.load_lb)).toEqual([42_000, 20_000])
})

it('drops the old recommendation when a different trip fails', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  succeed()
  await screen.findByRole('region', { name: 'Recommendation' })
  await user.click(screen.getByRole('button', { name: 'Edit trip' }))
  await setLoad(user, '20000')
  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  fail()
  await screen.findByRole('alert')
  expect(screen.queryByRole('region', { name: 'Recommendation' })).toBeNull()
  expect(mapPlans.at(-1)).toBeNull()
  await user.click(screen.getByRole('button', { name: 'Try again' }))
  expect(screen.queryByRole('region', { name: 'Recommendation' })).toBeNull()
})

it('keeps the old result when only a new interval fails, and retries the new one', async () => {
  const user = userEvent.setup()
  render(<App />)
  await user.click(screen.getByRole('button', { name: 'Compare routes' }))
  succeed()
  await screen.findByRole('region', { name: 'Recommendation' })
  await user.click(screen.getByRole('radio', { name: '50 mi' }))
  fail()
  await screen.findByRole('alert')
  expect(screen.getByRole('region', { name: 'Recommendation' })).toBeTruthy()
  await user.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Try again' }))
  expect(sent.map((trip) => trip.interval_mi)).toEqual([25, 50, 50])
})
