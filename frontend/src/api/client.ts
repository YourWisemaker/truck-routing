import type { Heatmap, Plan, TripRequest } from './types'

const BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')

// A sleeping free host takes about a minute to wake, and the plan runs after that.
const TIMEOUT_MS = 90_000
const RETRY_DELAY_MS = 2_000

export class ApiError extends Error {
  readonly code: string
  readonly fields: Record<string, string>

  constructor(code: string, message: string, fields: Record<string, string> = {}) {
    super(message)
    this.name = 'ApiError'
    this.code = code
    this.fields = fields
  }
}

/** Host error pages are HTML, so anything that is not our error shape gets a plain message. */
export async function parseError(response: Response): Promise<ApiError> {
  const body = await response.json().catch(() => null)
  const error = body?.error
  if (typeof error?.message === 'string') {
    return new ApiError(error.code ?? 'unknown', error.message, error.fields ?? {})
  }
  return new ApiError(
    'bad_response',
    `The server answered with an error (HTTP ${response.status}). Try again in a minute.`,
  )
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** `fetch` throws a TypeError when no answer came at all, as when the host swaps instances. */
async function fetchWithRetry(url: string, init: RequestInit) {
  try {
    return await fetch(url, init)
  } catch (cause) {
    if (!(cause instanceof TypeError)) throw cause
    await sleep(RETRY_DELAY_MS)
    return fetch(url, init)
  }
}

async function request<T>(path: string, init: RequestInit, userSignal: AbortSignal): Promise<T> {
  const timeout = AbortSignal.timeout(TIMEOUT_MS)
  const signal = AbortSignal.any([userSignal, timeout])
  try {
    const response = await fetchWithRetry(`${BASE_URL}${path}`, { ...init, signal })
    if (!response.ok) throw await parseError(response)
    return await response.json()
  } catch (cause) {
    if (userSignal.aborted) throw cause
    if (timeout.aborted || cause instanceof TypeError) {
      throw new ApiError('network', 'Could not reach the server. Check the connection and try again.')
    }
    throw cause
  }
}

function post<T>(path: string, body: unknown, signal: AbortSignal) {
  const init = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  }
  return request<T>(path, init, signal)
}

export const getHealth = (signal: AbortSignal) =>
  request<{ status: string }>('/api/health', {}, signal)

export const postPlan = (trip: TripRequest, signal: AbortSignal) =>
  post<Plan>('/api/plan', trip, signal)

export const postHeatmap = (trip: TripRequest, signal: AbortSignal) =>
  post<Heatmap>('/api/heatmap', trip, signal)
