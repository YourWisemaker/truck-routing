import { useEffect, useRef, useState } from 'react'
import type { Route } from '../api/types'
import { usePlayback } from '../hooks/usePlayback'
import { MAX_HOUR, type Clock } from '../lib/clock'
import { driveSpans } from '../lib/routeProgress'
import { levelStyle } from '../lib/risk'
import { addHours, formatDateTime } from '../lib/time'

interface Props {
  route: Route
  departure: string
  zone: string
  clock: Clock
}

const TICKS = [0, 12, 24, 36, 48]
const percent = (hour: number) => `${(Math.min(hour, MAX_HOUR) / MAX_HOUR) * 100}%`
const KEY_STEPS: Record<string, number> = {
  ArrowRight: 1,
  ArrowUp: 1,
  ArrowLeft: -1,
  ArrowDown: -1,
  PageUp: 6,
  PageDown: -6,
}

export function Timeline({ route, departure, zone, clock }: Props) {
  const [isPlaying, setIsPlaying] = useState(false)
  const slider = useRef<HTMLInputElement>(null)
  const offset = useRef<HTMLElement>(null)
  const time = useRef<HTMLSpanElement>(null)

  usePlayback(clock, isPlaying, () => setIsPlaying(false))

  useEffect(() => {
    const start = new Date(departure)
    return clock.subscribe((hour) => {
      const shown = Math.round(hour)
      const text = formatDateTime(addHours(start, shown), zone)
      offset.current!.textContent = `+${shown} h`
      time.current!.textContent = text
      slider.current!.value = String(hour)
      slider.current!.setAttribute('aria-valuetext', `${shown} hours after departure, ${text}`)
    })
  }, [clock, departure, zone])

  const moveTo = (hour: number) => {
    setIsPlaying(false)
    clock.set(hour)
  }

  return (
    <section className="timeline" aria-label="Forecast time">
      <button
        type="button"
        className="play-button"
        aria-label={isPlaying ? 'Pause forecast' : 'Play forecast'}
        onClick={() => setIsPlaying(!isPlaying)}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d={isPlaying ? 'M6 4h4v16H6zM14 4h4v16h-4z' : 'M7 4l13 8-13 8z'} />
        </svg>
      </button>
      <p className="timeline-readout">
        <strong ref={offset} />
        <span ref={time} />
      </p>
      <div className="timeline-track">
        <div className="drive-strip" aria-hidden="true">
          {driveSpans(route).map(({ from, to, level }) => (
            <span
              key={from}
              style={{
                left: percent(from),
                right: `calc(100% - ${percent(to)})`,
                background: levelStyle(level).color,
              }}
            />
          ))}
        </div>
        <input
          ref={slider}
          type="range"
          min={0}
          max={MAX_HOUR}
          step="any"
          defaultValue={0}
          aria-label="Hours after departure"
          onInput={(event) => moveTo(event.currentTarget.valueAsNumber)}
          // The forecast is hourly. Blending is for the motion, so letting go lands on an hour.
          onPointerUp={() => clock.set(Math.round(clock.hour))}
          onKeyDown={(event) => {
            const step = KEY_STEPS[event.key]
            if (!step) return
            event.preventDefault()
            moveTo(Math.round(clock.hour) + step)
          }}
        />
        <div className="timeline-ticks" aria-hidden="true">
          {TICKS.map((hour) => (
            <span key={hour} style={{ left: percent(hour) }}>
              +{hour}
            </span>
          ))}
        </div>
      </div>
    </section>
  )
}
