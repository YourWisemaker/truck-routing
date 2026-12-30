import type { MilesByLevel } from '../api/types'
import { ALL_LEVELS } from '../lib/risk'

/** Miles at each level. The list under the bar repeats it in words. */
export function RiskBar({ miles }: { miles: MilesByLevel }) {
  const parts = ALL_LEVELS.map((style) => ({ ...style, miles: miles[style.key] })).filter(
    (part) => part.miles > 0,
  )
  return (
    <div className="risk-miles">
      <div className="risk-bar" aria-hidden="true">
        {parts.map((part) => (
          <span
            key={part.key}
            data-level={part.key}
            style={{ flexGrow: part.miles, background: part.color }}
          />
        ))}
      </div>
      <ul>
        {parts.map((part) => (
          <li key={part.key}>
            <span className="swatch" style={{ background: part.color }} aria-hidden="true" />
            {part.label} {Math.max(1, Math.round(part.miles)).toLocaleString('en-US')} mi
          </li>
        ))}
      </ul>
    </div>
  )
}
