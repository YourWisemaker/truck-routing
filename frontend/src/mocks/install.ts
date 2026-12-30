/**
 * Stands in for the backend in development (`pnpm dev:mock`). Add ?scenario= to the page address:
 * blocked, plan-error, field-error, heatmap-error, sleeping.
 */
import type { TripRequest } from '../api/types'
import { mockHeatmap, mockPlan } from './plan'

type Answer = (scenario: string, trip: TripRequest) => unknown

class MockFailure {
  readonly status: number
  readonly error: object

  constructor(status: number, error: object) {
    this.status = status
    this.error = error
  }
}

const strengthFor = (scenario: string) => (scenario === 'blocked' ? 2.6 : 1)

const ANSWERS: Record<string, { delayMs: number; answer: Answer }> = {
  '/api/health': { delayMs: 100, answer: () => ({ status: 'ok' }) },
  '/api/plan': {
    delayMs: 1_500,
    answer: (scenario, trip) => {
      if (scenario === 'plan-error') {
        throw new MockFailure(503, {
          code: 'routing_unavailable',
          message: 'Routing service is not responding.',
        })
      }
      if (scenario === 'field-error') {
        throw new MockFailure(400, {
          code: 'invalid_input',
          message: 'Some trip details need fixing.',
          fields: { departure: 'Departure must be within the next 10 days.' },
        })
      }
      return mockPlan(trip, strengthFor(scenario))
    },
  },
  '/api/heatmap': {
    delayMs: 1_000,
    answer: (scenario, trip) => {
      if (scenario === 'heatmap-error') {
        throw new MockFailure(503, {
          code: 'weather_unavailable',
          message: 'Forecast service is not responding.',
        })
      }
      return mockHeatmap(trip, strengthFor(scenario))
    },
  },
}

export function installMockApi() {
  const realFetch = window.fetch
  const scenario = new URLSearchParams(location.search).get('scenario') ?? ''

  window.fetch = async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href)
    const mock = ANSWERS[url.pathname]
    if (!mock) return realFetch(input, init)
    const isSleeping = scenario === 'sleeping' && url.pathname === '/api/health'
    await new Promise((resolve) => setTimeout(resolve, isSleeping ? 15_000 : mock.delayMs))
    init?.signal?.throwIfAborted()
    try {
      return Response.json(mock.answer(scenario, init?.body ? JSON.parse(String(init.body)) : null))
    } catch (failure) {
      if (!(failure instanceof MockFailure)) throw failure
      return Response.json({ error: failure.error }, { status: failure.status })
    }
  }
}
