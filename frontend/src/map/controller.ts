import {
  type FitBoundsOptions,
  LngLatBounds,
  Map as MapLibreMap,
  Marker,
  NavigationControl,
  Popup,
  setWorkerUrl,
  type StyleSpecification,
} from 'maplibre-gl'
// MapLibre looks for its worker next to its own file, which bundling moves.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import type { Heatmap, Plan, Route } from '../api/types'
import type { HeatLayer } from '../lib/risk'
import { createTruckLocator } from '../lib/routeProgress'
import { addHeatmapLayer, type HeatmapLayer } from './heatmapLayer'
import {
  addRouteLayers,
  clearPlanData,
  CHECKPOINT_LAYER,
  highlightCheckpoint,
  highlightRoute,
  ROUTE_HIT_LAYER,
  setPlanData,
} from './routeLayers'

setWorkerUrl(workerUrl)

const STYLE_URL = 'https://tiles.openfreemap.org/styles/positron'
const BLANK_STYLE: StyleSpecification = {
  version: 8,
  glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
  sources: {},
  layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#f2f3f0' } }],
}
const LOWER_48: [number, number, number, number] = [-122, 26, -70, 48.5]
const ATTRIBUTION = 'Weather: <a href="https://open-meteo.com/">Open-Meteo</a>'

const SMALL_MAP_PX = 640
const LAYER_SWITCH_PX = 44
const PIN_ROOM_PX = 24

export interface MapEvents {
  onReady(): void
  onSelectRoute(id: string): void
  onSelectCheckpoint(index: number | null): void
}

export type MapController = ReturnType<typeof createMapController>

function pin(className: string) {
  const element = document.createElement('div')
  element.className = className
  return element
}

export function createMapController(container: HTMLElement, events: MapEvents) {
  const map = new MapLibreMap({
    container,
    style: STYLE_URL,
    bounds: LOWER_48,
    attributionControl: { compact: true, customAttribution: ATTRIBUTION },
    dragRotate: false,
    pitchWithRotate: false,
  })
  map.addControl(new NavigationControl({ showCompass: false }), 'top-right')
  map.touchZoomRotate.disableRotation()

  const originMarker = new Marker({ element: pin('pin pin-origin') })
  const destinationMarker = new Marker({ element: pin('pin pin-destination') })
  const truckMarker = new Marker({ element: pin('pin pin-truck') })
  const popupContent = document.createElement('div')
  const popup = new Popup({
    closeOnClick: false,
    maxWidth: '290px',
    offset: 14,
    focusAfterOpen: false,
    // Keeps the popup from opening behind the shading switch.
    padding: { top: LAYER_SWITCH_PX + 24, right: 0, bottom: 0, left: 0 },
  })
  popup.setDOMContent(popupContent)

  const heatState: { layer: HeatLayer; hour: number } = { layer: 'risk', hour: 0 }
  let heatmapLayer: HeatmapLayer | null = null
  /** The plan the map is framed on, until the user moves the map away from it. */
  let framed: Plan | null = null
  let framedSize = ''
  let locateTruck: ((hour: number) => [number, number]) | null = null

  const labelLayer = () => map.getStyle().layers.find((layer) => layer.type === 'symbol')?.id
  const size = () => `${container.clientWidth}x${container.clientHeight}`

  /** On a narrow map the open credits would cover the routes. Their button stays. */
  function foldCredits() {
    if (container.clientWidth >= SMALL_MAP_PX) return
    const shown = 'maplibregl-compact-show'
    container.querySelector(`.${shown}`)?.classList.remove(shown)
  }

  function frame(plan: Plan, options: FitBoundsOptions = {}) {
    const bounds = new LngLatBounds()
    for (const route of plan.routes) for (const point of route.geometry) bounds.extend(point)
    const side = Math.max(PIN_ROOM_PX, Math.min(container.clientWidth, container.clientHeight) * 0.08)
    framed = plan
    framedSize = size()
    map.fitBounds(bounds, {
      padding: { top: side + LAYER_SWITCH_PX, left: side, right: side, bottom: side },
      ...options,
    })
  }

  const drawHeatmap = () => heatmapLayer?.draw(heatState.layer, heatState.hour)

  map.once('style.load', () => {
    addRouteLayers(map, labelLayer())
    foldCredits()
    events.onReady()
  })
  map.on('error', () => {
    // Routes and forecast are still worth showing when the base map cannot load.
    if (!map.isStyleLoaded() && !map.getLayer(ROUTE_HIT_LAYER)) map.setStyle(BLANK_STYLE)
  })
  map.on('click', (event) => {
    const [checkpoint] = map.queryRenderedFeatures(event.point, { layers: [CHECKPOINT_LAYER] })
    if (checkpoint) return events.onSelectCheckpoint(checkpoint.properties.index)
    const [route] = map.queryRenderedFeatures(event.point, { layers: [ROUTE_HIT_LAYER] })
    if (route) events.onSelectRoute(route.properties.route)
  })
  for (const layer of [CHECKPOINT_LAYER, ROUTE_HIT_LAYER]) {
    map.on('mouseenter', layer, () => (map.getCanvas().style.cursor = 'pointer'))
    map.on('mouseleave', layer, () => (map.getCanvas().style.cursor = ''))
  }
  map.on('movestart', (event) => {
    if (event.originalEvent) framed = null
  })
  map.on('resize', () => {
    foldCredits()
    if (framed && size() !== framedSize) frame(framed, { animate: false })
  })
  // MapLibre also reports closes made from code, which must not drop the selection.
  let isClosing = false
  popup.on('close', () => {
    if (!isClosing) events.onSelectCheckpoint(null)
  })

  function closePopup() {
    isClosing = true
    popup.remove()
    isClosing = false
  }

  return {
    popupContent,

    showPlan(plan: Plan) {
      setPlanData(map, plan)
      const path = plan.routes[0].geometry
      originMarker.setLngLat(path[0]).addTo(map)
      destinationMarker.setLngLat(path[path.length - 1]).addTo(map)
    },

    fitPlan(plan: Plan) {
      framed = null
      // The timeline has just appeared under the map, before MapLibre noticed the new height.
      map.resize()
      frame(plan)
    },

    clear() {
      framed = null
      locateTruck = null
      clearPlanData(map)
      closePopup()
      for (const marker of [originMarker, destinationMarker, truckMarker]) marker.remove()
    },

    selectRoute(route: Route) {
      highlightRoute(map, route.id)
      locateTruck = createTruckLocator(route)
      truckMarker.setLngLat(locateTruck(heatState.hour)).addTo(map)
    },

    selectCheckpoint(route: Route, index: number | null, hasPopup: boolean) {
      highlightCheckpoint(map, route.id, index)
      if (index === null || !hasPopup) closePopup()
      if (index === null) return
      const checkpoint = route.checkpoints[index]
      const at: [number, number] = [checkpoint.lon, checkpoint.lat]
      popup.setLngLat(at)
      if (hasPopup && !popup.isOpen()) popup.addTo(map)
      if (!map.getBounds().contains(at)) map.easeTo({ center: at })
    },

    setHeatmap(heatmap: Heatmap | null) {
      heatmapLayer?.remove()
      heatmapLayer = heatmap && addHeatmapLayer(map, heatmap, 'other-casing')
      drawHeatmap()
    },

    setLayer(layer: HeatLayer) {
      heatState.layer = layer
      drawHeatmap()
    },

    setHour(hour: number) {
      heatState.hour = hour
      drawHeatmap()
      if (locateTruck) truckMarker.setLngLat(locateTruck(hour))
    },

    destroy() {
      map.remove()
    },
  }
}
