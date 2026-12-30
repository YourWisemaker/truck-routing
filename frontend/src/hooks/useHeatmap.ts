import { useEffect, useEffectEvent, useState } from 'react'
import { postHeatmap } from '../api/client'
import type { Heatmap } from '../api/types'
import { toRequest, tripKey, type Trip } from '../lib/trip'

interface Settled {
  key: string
  heatmap: Heatmap | null
}

/** Loads the 48 hour forecast for a planned trip. A failure stays here and never touches the plan. */
export function useHeatmap(trip: Trip | null) {
  const [settled, setSettled] = useState<Settled | null>(null)
  const [attempt, setAttempt] = useState(0)
  const key = trip && `${tripKey(trip)}#${attempt}`

  const request = useEffectEvent((signal: AbortSignal) =>
    trip ? postHeatmap(toRequest(trip), signal) : Promise.reject(new Error('No trip')),
  )

  useEffect(() => {
    if (!key) return
    const abort = new AbortController()
    const settle = (heatmap: Heatmap | null) => {
      if (!abort.signal.aborted) setSettled({ key, heatmap })
    }
    request(abort.signal).then(settle, () => settle(null))
    return () => abort.abort()
  }, [key])

  const current = settled?.key === key ? settled : null
  const heatmap = current?.heatmap ?? null
  return {
    heatmap,
    status: heatmap ? 'ready' : current ? 'failed' : 'loading',
    retry: () => setAttempt((count) => count + 1),
  } as const
}
