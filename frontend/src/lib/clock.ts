/**
 * The slider hour. It lives outside React so dragging redraws the map and labels directly
 * and never re-renders the component tree.
 */
export interface Clock {
  readonly hour: number
  set(hour: number): void
  /** Calls the listener now, then at most once per frame after a change. */
  subscribe(listener: (hour: number) => void): () => void
}

export const MAX_HOUR = 48

export function createClock(): Clock {
  const listeners = new Set<(hour: number) => void>()
  let hour = 0
  let frame = 0

  const flush = () => {
    frame = 0
    for (const listener of listeners) listener(hour)
  }

  return {
    get hour() {
      return hour
    },
    set(next) {
      hour = Math.min(Math.max(next, 0), MAX_HOUR)
      frame ||= requestAnimationFrame(flush)
    },
    subscribe(listener) {
      listeners.add(listener)
      listener(hour)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
