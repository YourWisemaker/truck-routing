import type { CanvasSource, Map as MapLibreMap } from 'maplibre-gl'
import type { Heatmap } from '../api/types'
import { blendHours, buildLatticeRaster, paintRaster } from '../lib/lattice'
import { boundariesFor, buildColorRamp, type HeatLayer } from '../lib/risk'

const ID = 'forecast'

export interface HeatmapLayer {
  draw(layer: HeatLayer, hour: number): void
  remove(): void
}

/** MapLibre's own heatmap layer shows how dense points are, so the forecast is a canvas instead. */
export function addHeatmapLayer(
  map: MapLibreMap,
  heatmap: Heatmap,
  beforeId: string | undefined,
): HeatmapLayer {
  const raster = buildLatticeRaster(heatmap.nodes, heatmap.step_deg)
  const values = new Float32Array(heatmap.nodes.length)
  const canvas = document.createElement('canvas')
  canvas.width = raster.width
  canvas.height = raster.height
  const context = canvas.getContext('2d')!
  const image = context.createImageData(raster.width, raster.height)
  const { west, south, east, north } = raster.bounds

  const rampFor = (layer: HeatLayer) => buildColorRamp(boundariesFor(layer, heatmap.thresholds))
  const ramps = {
    risk: rampFor('risk'),
    wind: rampFor('wind'),
    rain: rampFor('rain'),
    snow: rampFor('snow'),
  }

  map.addSource(ID, {
    type: 'canvas',
    canvas,
    animate: false,
    coordinates: [
      [west, north],
      [east, north],
      [east, south],
      [west, south],
    ],
  })
  map.addLayer(
    { id: ID, type: 'raster', source: ID, paint: { 'raster-fade-duration': 0 } },
    beforeId,
  )
  const source = map.getSource<CanvasSource>(ID)!

  return {
    draw(layer, hour) {
      blendHours(heatmap[layer], hour, values)
      paintRaster(raster, values, ramps[layer], image.data)
      context.putImageData(image, 0, 0)
      // A still canvas is uploaded once. Play then pause uploads this one frame, without
      // the constant repainting that `animate: true` causes.
      source.play()
      source.pause()
    },
    remove() {
      map.removeLayer(ID)
      map.removeSource(ID)
    },
  }
}
