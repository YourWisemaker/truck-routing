import type { Heatmap } from '../api/types'
import { LEVELS, UNKNOWN, type HeatLayer } from '../lib/risk'

interface Props {
  layer: HeatLayer
  thresholds: Heatmap['thresholds'] | undefined
}

const SHADING = {
  risk: 'risk',
  wind: 'wind in mph, before load weight rules,',
  rain: 'rain in inches per hour',
  snow: 'snow in inches per hour',
}

function rangeLabel(level: number, limits: number[], layer: HeatLayer) {
  if (level === 0) return `under ${limits[0]}`
  if (level < limits.length) return `${limits[level - 1]} to ${limits[level]}`
  // The rules put wind of exactly 55 in No Travel, but rain and snow only above their limit.
  return `${layer === 'wind' ? 'from' : 'over'} ${limits[level - 1]}`
}

export function Legend({ layer, thresholds }: Props) {
  const limits = layer === 'risk' ? undefined : thresholds?.[layer]
  return (
    <section className="legend" aria-label="Legend">
      <ul>
        {LEVELS.map((style, level) => (
          <li key={style.key}>
            <span className="level-code" style={{ background: style.color, color: style.ink }}>
              {style.code}
            </span>
            {style.label}
            {limits && <span className="muted">{rangeLabel(level, limits, layer)}</span>}
          </li>
        ))}
        <li>
          <span className="level-code legend-unknown">{UNKNOWN.code}</span>
          Unknown
          {limits && <span className="muted">no forecast</span>}
        </li>
      </ul>
      <p>
        Route and slider colors: risk when the truck gets there. Map shading: {SHADING[layer]} at the slider
        time, none where there is no forecast.
      </p>
    </section>
  )
}
