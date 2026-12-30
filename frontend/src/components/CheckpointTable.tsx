import { useEffect, useRef } from 'react'
import type { Route } from '../api/types'
import { formatPrecipitation, formatWind } from '../lib/format'
import { formatDay, formatTime, zoneLabel } from '../lib/time'
import { LevelBadge } from './LevelBadge'

interface Props {
  route: Route
  zone: string
  activeIndex: number | null
  onSelect: (index: number | null) => void
}

export function CheckpointTable({ route, zone, activeIndex, onSelect }: Props) {
  const activeRow = useRef<HTMLTableRowElement>(null)

  const etas = route.checkpoints.map(({ eta }) => new Date(eta))
  const zones = etas.map((eta) => zoneLabel(eta, zone))
  // Clocks can change during the drive. Then one label in the header would be wrong for some rows.
  const isOneZone = zones.every((label) => label === zones[0])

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
          <th scope="col">ETA{isOneZone && ` (${zones[0]})`}</th>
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
              <td>
                <span className="day">{formatDay(etas[index], zone)}</span> {formatTime(etas[index], zone)}
                {!isOneZone && ` ${zones[index]}`}
              </td>
              <td>{formatWind(checkpoint.wind_mph)}</td>
              <td>{formatPrecipitation(checkpoint.rain_in_hr)}</td>
              <td>{formatPrecipitation(checkpoint.snow_in_hr)}</td>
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
