import { useEffect, useEffectEvent, useRef } from 'react'
import type { ApiError } from '../api/client'
import type { Route } from '../api/types'
import { useIsCompact } from '../hooks/useIsCompact'
import type { PlanResult } from '../hooks/usePlan'
import { tripKey } from '../lib/trip'
import { CheckpointTable } from './CheckpointTable'
import { PlanProgress } from './PlanProgress'
import { Recommendation } from './Recommendation'
import { RouteList } from './RouteList'

interface Props {
  result: PlanResult | null
  isPlanning: boolean
  error: ApiError | null
  route: Route | null
  checkpointIndex: number | null
  onRetry: () => void
  onSelectRoute: (id: string) => void
  onSelectCheckpoint: (index: number | null) => void
}

export function Results(props: Props) {
  const { result, isPlanning, error, route, checkpointIndex } = props
  const isCompact = useIsCompact()
  const results = useRef<HTMLDivElement>(null)
  const key = result && tripKey(result.trip)

  const showAnswer = useEffectEvent(() => {
    if (isCompact) results.current?.scrollIntoView({ block: 'start' })
  })
  useEffect(() => {
    if (key) showAnswer()
  }, [key])

  // Sending the same values again would fail the same way.
  const hasFieldErrors = error !== null && Object.keys(error.fields).length > 0
  return (
    <>
      <div aria-live="polite">
        {isPlanning && <PlanProgress hasResult={result !== null} />}
        {!isPlanning && result && (
          <p className="sr-only">
            {result.plan.routes.length} routes compared. {result.plan.recommendation.reason}
          </p>
        )}
      </div>
      {error && (
        <div className="alert" role="alert">
          <p>{error.message}</p>
          {!hasFieldErrors && (
            <button type="button" className="quiet-button" onClick={props.onRetry}>
              Try again
            </button>
          )}
        </div>
      )}
      {result && route && (
        <div ref={results} className="results" aria-busy={isPlanning}>
          <Recommendation plan={result.plan} />
          {!result.plan.truck_profile && (
            <p className="notice">Car routing used: truck restrictions not applied</p>
          )}
          {result.plan.notices.map((notice) => (
            <p key={notice} className="notice">
              {notice}
            </p>
          ))}
          <RouteList
            plan={result.plan}
            zone={result.trip.origin.zone}
            selectedId={route.id}
            onSelect={props.onSelectRoute}
          />
          <CheckpointTable
            route={route}
            zone={result.trip.origin.zone}
            activeIndex={checkpointIndex}
            onSelect={props.onSelectCheckpoint}
          />
        </div>
      )}
    </>
  )
}
