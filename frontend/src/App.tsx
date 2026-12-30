import { useState } from 'react'
import type { IntervalMi, Plan } from './api/types'
import { MapStage } from './components/MapStage'
import { Results } from './components/Results'
import { ServerNotice } from './components/ServerNotice'
import { TripForm } from './components/TripForm'
import { usePlan } from './hooks/usePlan'
import { useServerWake } from './hooks/useServerWake'
import { tripKey, type Trip } from './lib/trip'

interface Selection {
  tripKey: string
  routeId: string
}

interface ActiveCheckpoint {
  plan: Plan
  routeId: string
  index: number
}

export default function App() {
  const server = useServerWake()
  const { result: lastResult, pending, failure, run } = usePlan()
  const [isEditing, setIsEditing] = useState(true)
  const [isPanelOpen, setIsPanelOpen] = useState(true)
  const [selection, setSelection] = useState<Selection | null>(null)
  const [active, setActive] = useState<ActiveCheckpoint | null>(null)

  // The trip the driver asked for last. Never the form's text, which may have changed since.
  const trip = pending ?? failure?.trip ?? lastResult?.trip ?? null
  // Advice for an earlier trip must not stand next to a different trip that failed.
  const isStale = failure && lastResult && tripKey(failure.trip) !== tripKey(lastResult.trip)
  const result = isStale ? null : lastResult

  const plan = result?.plan ?? null
  const key = result && tripKey(result.trip)
  // A selection outlives a new checkpoint interval, but not a new trip.
  const routeId =
    selection?.tripKey === key && plan?.routes.some((route) => route.id === selection?.routeId)
      ? selection!.routeId
      : plan?.recommendation.route_id
  const route = plan?.routes.find(({ id }) => id === routeId) ?? null
  const checkpointIndex = active?.plan === plan && active?.routeId === routeId ? active!.index : null

  const fieldErrors = failure?.error.fields ?? {}
  const isFormOpen = isEditing || !result || Object.keys(fieldErrors).length > 0

  function submit(next: Trip) {
    setIsEditing(false)
    run(next)
  }

  function changeInterval(intervalMi: IntervalMi) {
    if (trip) run({ ...trip, intervalMi })
  }

  const selectRoute = (id: string) => key && setSelection({ tripKey: key, routeId: id })

  const selectCheckpoint = (index: number | null) =>
    setActive(index !== null && plan && routeId ? { plan, routeId, index } : null)

  return (
    <div className="app" data-planned={result !== null} data-panel={isPanelOpen ? 'open' : 'closed'}>
      <main className="panel">
        <header className="masthead">
          <h1>Truck route planner</h1>
          <button
            type="button"
            className="panel-toggle"
            aria-expanded={isPanelOpen}
            aria-controls="panel-body"
            onClick={() => setIsPanelOpen(!isPanelOpen)}
          >
            {isPanelOpen ? 'Hide panel' : 'Show panel'}
          </button>
        </header>
        <div id="panel-body" className="panel-body">
          <ServerNotice status={server.status} onRetry={server.retry} />
          <TripForm
            isOpen={isFormOpen}
            submittedTrip={trip}
            isPlanning={pending !== null}
            serverErrors={fieldErrors}
            onSubmit={submit}
            onEdit={() => setIsEditing(true)}
            onIntervalChange={changeInterval}
          />
          <Results
            result={result}
            isPlanning={pending !== null}
            error={failure?.error ?? null}
            route={route}
            checkpointIndex={checkpointIndex}
            onRetry={() => failure && run(failure.trip)}
            onSelectRoute={selectRoute}
            onSelectCheckpoint={selectCheckpoint}
          />
        </div>
      </main>
      <MapStage
        result={result}
        route={route}
        checkpointIndex={checkpointIndex}
        onSelectRoute={selectRoute}
        onSelectCheckpoint={selectCheckpoint}
      />
    </div>
  )
}
