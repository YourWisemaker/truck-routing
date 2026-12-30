import type { Route } from '../api/types'
import { formatDateTime, formatDuration } from '../lib/time'
import { LevelBadge } from './LevelBadge'
import { RiskBar } from './RiskBar'
import { RouteName } from './RouteName'

interface Props {
  route: Route
  zone: string
  isSelected: boolean
  isRecommended: boolean
  onSelect: () => void
}

export function RouteCard({ route, zone, isSelected, isRecommended, onSelect }: Props) {
  const { summary } = route
  return (
    <li className="route-card" data-selected={isSelected}>
      <h3>
        <button type="button" aria-pressed={isSelected} onClick={onSelect}>
          <span className="rank">{route.rank}</span>
          <RouteName name={route.name} />
          {isRecommended && <span className="tag">Recommended</span>}
        </button>
      </h3>
      <dl className="figures">
        <div>
          <dt>Distance</dt>
          <dd>{Math.round(route.distance_mi).toLocaleString('en-US')} mi</dd>
        </div>
        <div>
          <dt>Driving</dt>
          <dd>{formatDuration(route.duration_s)}</dd>
        </div>
        <div>
          <dt>Arrives</dt>
          <dd>{formatDateTime(new Date(route.arrival), zone)}</dd>
        </div>
      </dl>
      <RiskBar miles={summary.miles_by_level} />
      <p className="risk-line">
        <span>
          Average risk <strong>{summary.average_risk?.toFixed(2) ?? 'unknown'}</strong>
          {summary.average_risk !== null && ' of 4'}
        </span>
        <span>
          Worst <LevelBadge level={summary.worst_level} />
        </span>
      </p>
    </li>
  )
}
