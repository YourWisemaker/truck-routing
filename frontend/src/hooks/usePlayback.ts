import { useEffect, useEffectEvent } from 'react'
import { MAX_HOUR, type Clock } from '../lib/clock'

const HOURS_PER_SECOND = 3
const REDUCED_MOTION_STEP_MS = 1_000

/** Moves the clock while playing. With reduced motion it steps once a second instead of gliding. */
export function usePlayback(clock: Clock, isPlaying: boolean, onEnd: () => void) {
  const end = useEffectEvent(onEnd)

  useEffect(() => {
    if (!isPlaying) return
    if (clock.hour >= MAX_HOUR) clock.set(0)

    const advance = (hours: number) => {
      clock.set(clock.hour + hours)
      if (clock.hour >= MAX_HOUR) end()
    }

    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const timer = setInterval(() => advance(1), REDUCED_MOTION_STEP_MS)
      return () => clearInterval(timer)
    }

    let previous = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      frame = requestAnimationFrame(tick)
      advance(((now - previous) / 1000) * HOURS_PER_SECOND)
      previous = now
    })
    return () => cancelAnimationFrame(frame)
  }, [clock, isPlaying])
}
