import { lazy, Suspense, useMemo, useState } from 'react'
import type { Route } from '../api/types'
import { useHeatmap } from '../hooks/useHeatmap'
import { useIsCompact } from '../hooks/useIsCompact'
import type { PlanResult } from '../hooks/usePlan'
import { createClock } from '../lib/clock'
import type { HeatLayer } from '../lib/risk'
import { tripKey } from '../lib/trip'
import { CheckpointSheet } from './CheckpointSheet'
import { HeatmapStatus } from './HeatmapStatus'
import { Legend } from './Legend'
import { MapBoundary } from './MapBoundary'
import { Segmented } from './Segmented'
import { Timeline } from './Timeline'

const MapView = lazy(() => import('../map/MapView'))

const LAYERS: { value: HeatLayer; label: string }[] = [
  { value: 'risk', label: 'Risk' },
  { value: 'wind', label: 'Wind' },
  { value: 'rain', label: 'Rain' },
  { value: 'snow', label: 'Snow' },
]

interface Props {
  result: PlanResult | null
  route: Route | null
  checkpointIndex: number | null
  onSelectRoute: (id: string) => void
  onSelectCheckpoint: (index: number | null) => void
}

export function MapStage(props: Props) {
  const { result, route, checkpointIndex, onSelectRoute, onSelectCheckpoint } = props
  const isCompact = useIsCompact()
  const [layer, setLayer] = useState<HeatLayer>('risk')
  const trip = result?.trip ?? null
  const key = trip && tripKey(trip)
  // A new trip starts at hour 0. A new checkpoint interval keeps the slider where it is.
  // oxlint-disable-next-line react/exhaustive-deps
  const clock = useMemo(() => createClock(), [key])
  const { heatmap, status, retry } = useHeatmap(trip)
  const checkpoint =
    (isCompact && checkpointIndex !== null && route?.checkpoints[checkpointIndex]) || null

  return (
    <section className="stage" aria-label="Map and forecast">
      <div className="map-frame">
        <MapBoundary>
          <Suspense fallback={<p className="map-message">Loading the map</p>}>
            <MapView
              plan={result?.plan ?? null}
              route={route}
              tripKey={key}
              zone={trip?.origin.zone ?? 'UTC'}
              hasPopup={!isCompact}
              checkpointIndex={checkpointIndex}
              heatmap={heatmap}
              layer={layer}
              clock={clock}
              onSelectRoute={onSelectRoute}
              onSelectCheckpoint={onSelectCheckpoint}
            />
          </Suspense>
        </MapBoundary>
        {trip && (
          <div className="map-tools">
            <Segmented
              legend="Map shading"
              name="layer"
              options={LAYERS}
              value={layer}
              onChange={setLayer}
            />
            <HeatmapStatus status={status} onRetry={retry} />
          </div>
        )}
      </div>
      {trip && route && (
        <div className="map-footer">
          {/* Kept mounted under the sheet, so the slider and playback carry on. */}
          <div inert={checkpoint !== null}>
            <Legend layer={layer} thresholds={heatmap?.thresholds} />
            <Timeline
              route={route}
              departure={trip.departure}
              zone={trip.origin.zone}
              clock={clock}
            />
          </div>
          {checkpoint && (
            <CheckpointSheet
              checkpoint={checkpoint}
              zone={trip.origin.zone}
              onClose={() => onSelectCheckpoint(null)}
            />
          )}
        </div>
      )}
    </section>
  )
}
