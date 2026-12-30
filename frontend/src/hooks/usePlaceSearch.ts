import { useEffect, useState } from 'react'
import { MIN_QUERY_LENGTH, searchPlaces } from '../api/places'
import type { Place } from '../lib/trip'

const DEBOUNCE_MS = 300

interface Answer {
  query: string
  places: Place[] | null
}

/** Suggestions for the text being typed. Pass null when there is nothing to look up. */
export function usePlaceSearch(query: string | null) {
  const [answer, setAnswer] = useState<Answer | null>(null)
  const isSearchable = query !== null && query.trim().length >= MIN_QUERY_LENGTH

  useEffect(() => {
    if (!isSearchable) return
    const abort = new AbortController()
    const timer = setTimeout(async () => {
      const places = await searchPlaces(query, abort.signal).catch(() => null)
      if (!abort.signal.aborted) setAnswer({ query, places })
    }, DEBOUNCE_MS)
    return () => {
      clearTimeout(timer)
      abort.abort()
    }
  }, [query, isSearchable])

  if (!isSearchable) return { status: 'idle', places: [] } as const
  if (answer?.query !== query) {
    // While a longer query loads, keep the shorter one's list up so it does not flicker.
    const isRefining = answer !== null && query.startsWith(answer.query)
    return { status: 'searching', places: (isRefining && answer.places) || [] } as const
  }
  if (!answer.places) return { status: 'failed', places: [] } as const
  return { status: 'done', places: answer.places } as const
}
