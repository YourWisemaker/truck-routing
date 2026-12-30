import type { FeatureCollection } from 'geojson'
import type {
  ExpressionSpecification,
  GeoJSONSource,
  LayerSpecification,
  Map as MapLibreMap,
  SymbolLayerSpecification,
} from 'maplibre-gl'
import type { Plan } from '../api/types'
import { ALL_LEVELS, levelStyle } from '../lib/risk'

export const ROUTE_HIT_LAYER = 'route-hit'
export const CHECKPOINT_LAYER = 'checkpoint'

const SEGMENTS = 'segments'
const ROUTES = 'routes'
const CHECKPOINTS = 'checkpoints'
const EMPTY: FeatureCollection = { type: 'FeatureCollection', features: [] }

const UNKNOWN_CODE = '?'
const isUnknown: ExpressionSpecification = ['==', ['get', 'code'], UNKNOWN_CODE]
const isKnown: ExpressionSpecification = ['!=', ['get', 'code'], UNKNOWN_CODE]
const inRoute = (id: string): ExpressionSpecification => ['==', ['get', 'route'], id]
const notInRoute = (id: string): ExpressionSpecification => ['!=', ['get', 'route'], id]

const changesLevel: ExpressionSpecification = ['get', 'changesLevel']

const byCode = (field: 'color' | 'ink') =>
  [
    'match',
    ['get', 'code'],
    ...ALL_LEVELS.flatMap((style) => [style.code, style[field]]),
    ALL_LEVELS[0][field],
  ] as unknown as ExpressionSpecification

const lineWidth = (thin: number, thick: number): ExpressionSpecification => [
  'interpolate',
  ['linear'],
  ['zoom'],
  4,
  thin,
  10,
  thick,
]

const ROUND = { 'line-cap': 'round', 'line-join': 'round' } as const
const CASING = '#14232a'
const DASH = [1.2, 1.2]
const BADGE_RADIUS = 8

const LINES: LayerSpecification[] = [
  {
    id: 'other-casing',
    type: 'line',
    source: ROUTES,
    layout: ROUND,
    paint: { 'line-color': '#ffffff', 'line-width': lineWidth(5, 9), 'line-opacity': 0.8 },
  },
  {
    id: 'other-known',
    type: 'line',
    source: SEGMENTS,
    // No round caps: they would overlap and show as dots through the opacity.
    layout: { 'line-join': 'round' },
    paint: {
      'line-color': byCode('color'),
      'line-width': lineWidth(3, 5),
      'line-opacity': 0.7,
    },
  },
  {
    id: 'other-unknown',
    type: 'line',
    source: SEGMENTS,
    paint: {
      'line-color': byCode('color'),
      'line-width': lineWidth(2.5, 5),
      'line-dasharray': DASH,
    },
  },
  {
    id: 'selected-casing',
    type: 'line',
    source: ROUTES,
    layout: ROUND,
    paint: { 'line-color': CASING, 'line-width': lineWidth(8, 14) },
  },
  {
    id: 'selected-known',
    type: 'line',
    source: SEGMENTS,
    layout: ROUND,
    paint: { 'line-color': byCode('color'), 'line-width': lineWidth(5, 10) },
  },
  {
    id: 'selected-unknown',
    type: 'line',
    source: SEGMENTS,
    paint: {
      'line-color': '#ffffff',
      'line-width': lineWidth(5, 10),
      'line-dasharray': DASH,
    },
  },
  {
    id: ROUTE_HIT_LAYER,
    type: 'line',
    source: ROUTES,
    paint: { 'line-color': '#000000', 'line-opacity': 0, 'line-width': 24 },
  },
]

const CODE_LAYOUT = {
  'text-field': ['get', 'code'],
  'text-font': ['Noto Sans Bold'],
  'text-size': 11,
  'text-allow-overlap': true,
  'text-ignore-placement': true,
} satisfies SymbolLayerSpecification['layout']

const POINTS: LayerSpecification[] = [
  {
    id: CHECKPOINT_LAYER,
    type: 'circle',
    source: CHECKPOINTS,
    layout: { 'circle-sort-key': ['case', changesLevel, 1, 0] },
    paint: {
      'circle-color': byCode('color'),
      'circle-stroke-color': '#ffffff',
      'circle-stroke-width': 1.5,
    },
  },
  {
    id: 'checkpoint-code',
    type: 'symbol',
    source: CHECKPOINTS,
    layout: CODE_LAYOUT,
    paint: { 'text-color': byCode('ink') },
  },
  {
    id: 'active-checkpoint',
    type: 'circle',
    source: CHECKPOINTS,
    paint: {
      'circle-color': byCode('color'),
      'circle-radius': 11,
      'circle-stroke-color': CASING,
      'circle-stroke-width': 3,
    },
  },
  {
    id: 'active-code',
    type: 'symbol',
    source: CHECKPOINTS,
    layout: CODE_LAYOUT,
    paint: { 'text-color': byCode('ink') },
  },
]

function segmentFeatures(plan: Plan): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: plan.routes.flatMap((route) =>
      route.segments.map((segment) => ({
        type: 'Feature' as const,
        properties: { route: route.id, code: levelStyle(segment.level).code },
        geometry: {
          type: 'LineString' as const,
          coordinates: route.geometry.slice(segment.start_index, segment.end_index + 1),
        },
      })),
    ),
  }
}

function routeFeatures(plan: Plan): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: plan.routes.map((route) => ({
      type: 'Feature',
      properties: { route: route.id },
      geometry: { type: 'LineString', coordinates: route.geometry },
    })),
  }
}

function checkpointFeatures(plan: Plan): FeatureCollection {
  return {
    type: 'FeatureCollection',
    features: plan.routes.flatMap((route) =>
      route.checkpoints.map((checkpoint, index) => ({
        type: 'Feature' as const,
        properties: {
          route: route.id,
          index,
          code: levelStyle(checkpoint.level).code,
          changesLevel: checkpoint.level !== route.checkpoints[index - 1]?.level,
        },
        geometry: { type: 'Point' as const, coordinates: [checkpoint.lon, checkpoint.lat] },
      })),
    ),
  }
}

export function addRouteLayers(map: MapLibreMap, beforeId: string | undefined) {
  for (const id of [SEGMENTS, ROUTES, CHECKPOINTS]) {
    map.addSource(id, { type: 'geojson', data: EMPTY })
  }
  for (const layer of LINES) map.addLayer(layer, beforeId)
  // On top of place names, or the level numbers would be lost under them.
  for (const layer of POINTS) map.addLayer(layer)
}

/**
 * When checkpoints are too close on screen for a number each, only those where the level changes
 * keep theirs and the rest shrink to dots.
 */
function fitCheckpointsToInterval(map: MapLibreMap, plan: Plan) {
  const [first, second] = plan.routes[0].checkpoints
  // The zoom at which neighbors sit one badge apart, near 40 degrees north.
  const roomyZoom = Math.log2(637 / (second.mile - first.mile))
  map.setPaintProperty(CHECKPOINT_LAYER, 'circle-radius', [
    'interpolate',
    ['linear'],
    ['zoom'],
    roomyZoom - 0.5,
    ['case', changesLevel, BADGE_RADIUS, 3],
    roomyZoom,
    BADGE_RADIUS,
  ])
  map.setPaintProperty('checkpoint-code', 'text-opacity', [
    'step',
    ['zoom'],
    ['case', changesLevel, 1, 0],
    roomyZoom,
    1,
  ])
}

export function setPlanData(map: MapLibreMap, plan: Plan) {
  map.getSource<GeoJSONSource>(SEGMENTS)?.setData(segmentFeatures(plan))
  map.getSource<GeoJSONSource>(ROUTES)?.setData(routeFeatures(plan))
  map.getSource<GeoJSONSource>(CHECKPOINTS)?.setData(checkpointFeatures(plan))
  fitCheckpointsToInterval(map, plan)
}

export function clearPlanData(map: MapLibreMap) {
  for (const id of [SEGMENTS, ROUTES, CHECKPOINTS]) map.getSource<GeoJSONSource>(id)?.setData(EMPTY)
}

export function highlightRoute(map: MapLibreMap, routeId: string) {
  map.setFilter('other-casing', notInRoute(routeId))
  map.setFilter('other-known', ['all', notInRoute(routeId), isKnown])
  map.setFilter('other-unknown', ['all', notInRoute(routeId), isUnknown])
  map.setFilter('selected-casing', inRoute(routeId))
  map.setFilter('selected-known', ['all', inRoute(routeId), isKnown])
  map.setFilter('selected-unknown', ['all', inRoute(routeId), isUnknown])
  map.setFilter(CHECKPOINT_LAYER, inRoute(routeId))
  map.setFilter('checkpoint-code', inRoute(routeId))
}

export function highlightCheckpoint(map: MapLibreMap, routeId: string, index: number | null) {
  const isActive: ExpressionSpecification = [
    'all',
    inRoute(routeId),
    ['==', ['get', 'index'], index ?? -1],
  ]
  map.setFilter('active-checkpoint', isActive)
  map.setFilter('active-code', isActive)
}
