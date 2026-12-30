import 'maplibre-gl/dist/maplibre-gl.css'
import './pins.css'
import { useEffect, useEffectEvent, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Heatmap, Plan, Route } from '../api/types'
import { CheckpointDetail } from '../components/CheckpointDetail'
import type { Clock } from '../lib/clock'
import type { HeatLayer } from '../lib/risk'
import { createMapController, type MapController } from './controller'

interface Props {
  plan: Plan | null
  route: Route | null
  /** Changes when a different trip is shown, which is when the map should reframe. */
  tripKey: string | null
  zone: string
  /** Off on small screens, where the checkpoint is shown under the map. */
  hasPopup: boolean
  checkpointIndex: number | null
  heatmap: Heatmap | null
  layer: HeatLayer
  clock: Clock
  onSelectRoute: (id: string) => void
  onSelectCheckpoint: (index: number | null) => void
}

export default function MapView(props: Props) {
  const { plan, route, tripKey, zone, hasPopup, checkpointIndex, heatmap, layer, clock } = props
  const container = useRef<HTMLDivElement>(null)
  const [controller, setController] = useState<MapController | null>(null)
  const onSelectRoute = useEffectEvent(props.onSelectRoute)
  const onSelectCheckpoint = useEffectEvent(props.onSelectCheckpoint)
  const checkpoint = checkpointIndex === null ? null : (route?.checkpoints[checkpointIndex] ?? null)

  useEffect(() => {
    const created = createMapController(container.current!, {
      onReady: () => setController(created),
      onSelectRoute: (id) => onSelectRoute(id),
      onSelectCheckpoint: (index) => onSelectCheckpoint(index),
    })
    return () => {
      setController(null)
      created.destroy()
    }
  }, [])

  useEffect(() => {
    if (plan) controller?.showPlan(plan)
    else controller?.clear()
  }, [controller, plan])

  const fitPlan = useEffectEvent(() => {
    if (plan) controller?.fitPlan(plan)
  })
  useEffect(() => {
    if (controller && tripKey) fitPlan()
  }, [controller, tripKey])

  useEffect(() => {
    if (route) controller?.selectRoute(route)
  }, [controller, route])

  useEffect(() => {
    if (route) controller?.selectCheckpoint(route, checkpointIndex, hasPopup)
  }, [controller, route, checkpointIndex, hasPopup])

  useEffect(() => controller?.setHeatmap(heatmap), [controller, heatmap])
  useEffect(() => controller?.setLayer(layer), [controller, layer])
  useEffect(() => {
    if (controller) return clock.subscribe(controller.setHour)
  }, [controller, clock])

  return (
    <>
      <div ref={container} className="map-canvas" role="region" aria-label="Route map" />
      {controller &&
        hasPopup &&
        checkpoint &&
        createPortal(<CheckpointDetail checkpoint={checkpoint} zone={zone} />, controller.popupContent)}
    </>
  )
}
