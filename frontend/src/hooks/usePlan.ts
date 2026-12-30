import { useEffect, useRef, useState } from 'react'
import { ApiError, postPlan } from '../api/client'
import type { Plan } from '../api/types'
import { toRequest, tripKey, type Trip } from '../lib/trip'

export interface PlanResult {
  trip: Trip
  plan: Plan
}

const asApiError = (error: unknown) =>
  error instanceof ApiError
    ? error
    : new ApiError('unexpected', 'The server sent an answer this page cannot read. Try again.')

/**
 * Runs one plan request at a time. The last result stays until the next one lands, but not past
 * the failure of a different trip: advice for one trip must not stand next to another.
 */
export function usePlan() {
  const [result, setResult] = useState<PlanResult | null>(null)
  const [pending, setPending] = useState<Trip | null>(null)
  const [failure, setFailure] = useState<{ trip: Trip; error: ApiError } | null>(null)
  const inFlight = useRef<AbortController | null>(null)

  useEffect(() => () => inFlight.current?.abort(), [])

  async function run(trip: Trip) {
    inFlight.current?.abort()
    const abort = new AbortController()
    inFlight.current = abort
    setPending(trip)
    setFailure(null)
    try {
      const plan = await postPlan(toRequest(trip), abort.signal)
      if (abort.signal.aborted) return
      setResult({ trip, plan })
    } catch (error) {
      if (abort.signal.aborted) return
      setFailure({ trip, error: asApiError(error) })
      setResult((last) => (last && tripKey(last.trip) === tripKey(trip) ? last : null))
    }
    setPending(null)
  }

  return { result, pending, failure, run }
}
