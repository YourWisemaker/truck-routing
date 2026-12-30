import type { Level } from '../api/types'
import { levelStyle } from '../lib/risk'

/** Number and color together. The word next to it carries the meaning. */
export function LevelBadge({ level }: { level: Level }) {
  const { code, label, color, ink } = levelStyle(level)
  return (
    <span className="level">
      <span className="level-code" style={{ background: color, color: ink }} aria-hidden="true">
        {code}
      </span>
      {label}
    </span>
  )
}
