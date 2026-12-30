import { useEffect, useRef } from 'react'
import type { Route } from '../api/types'
import { formatAmount } from '../lib/format'
import { formatDayTime, zoneLabel } from '../lib/time'
import { LevelBadge } from './LevelBadge'

interface Props {
  route: Route
  zone: string
  activeIndex: number | null
  onSelect: (index: number | null) => void
}

export function CheckpointTable({ route, zone, activeIndex, onSelect }: Props) {
  const activeRow = useRef<HTMLTableRowElement>(null)

  useEffect(() => {
    activeRow.current?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  return (
    <table className="checkpoints">
      <caption>
        Checkpoints on {route.name.replace(/^via /, '')}
        <span className="muted">Pick one to see it on the map.</span>
      </caption>
      <thead>
        <tr>
          <th scope="col">Mile</th>
          <th scope="col">ETA ({zoneLabel(new Date(route.checkpoints[0].eta), zone)})</th>
          <th scope="col">
            Wind <span className="unit">mph</span>
          </th>
          <th scope="col">
            Rain <span className="unit">in/hr</span>
          </th>
          <th scope="col">
            Snow <span className="unit">in/hr</span>
          </th>
          <th scope="col">Level</th>
        </tr>
      </thead>
      <tbody>
        {route.checkpoints.map((checkpoint, index) => {
          const isActive = index === activeIndex
          return (
            <tr key={checkpoint.mile} ref={isActive ? activeRow : undefined} data-active={isActive}>
              <th scope="row">
                <button
                  type="button"
                  aria-pressed={isActive}
                  onClick={() => onSelect(isActive ? null : index)}
                >
                  {Math.round(checkpoint.mile).toLocaleString('en-US')}
                </button>
              </th>
              <td>{formatDayTime(new Date(checkpoint.eta), zone)}</td>
              <td>{formatAmount(checkpoint.wind_mph, 0)}</td>
              <td>{formatAmount(checkpoint.rain_in_hr, 2)}</td>
              <td>{formatAmount(checkpoint.snow_in_hr, 1)}</td>
              <td>
                <LevelBadge level={checkpoint.level} />
                {checkpoint.load_adjusted && <span className="raised">raised for load weight</span>}
              </td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
