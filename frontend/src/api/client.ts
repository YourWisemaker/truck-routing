import type { Heatmap, Plan, TripRequest } from './types'

const BASE_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/$/, '')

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

async function request<T>(path: string, init: RequestInit): Promise<T> {
  let response: Response
  try {
    response = await fetch(`${BASE_URL}${path}`, init)
  } catch (cause) {
    if (init.signal?.aborted) throw cause
    throw new ApiError('network', 'Could not reach the server. Check the connection and try again.')
  }
  if (!response.ok) throw await parseError(response)
  return response.json()
}

function post<T>(path: string, body: unknown, signal: AbortSignal) {
  return request<T>(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

export const getHealth = (signal: AbortSignal) =>
  request<{ status: string }>('/api/health', { signal })

export const postPlan = (trip: TripRequest, signal: AbortSignal) =>
  post<Plan>('/api/plan', trip, signal)

export const postHeatmap = (trip: TripRequest, signal: AbortSignal) =>
  post<Heatmap>('/api/heatmap', trip, signal)
