// Mirrors docs/api-contract.md. Change that file first.

export type Level = 0 | 1 | 2 | 3 | 4 | null
export type Hazard = 'wind' | 'rain' | 'snow'
export type IntervalMi = 10 | 25 | 50

export interface LatLon {
  lat: number
  lon: number
}

export interface TripRequest {
  origin: LatLon
  destination: LatLon
  departure: string
  load_lb: number
  interval_mi: IntervalMi
}

export interface Checkpoint extends LatLon {
  mile: number
  eta: string
  wind_mph: number | null
  rain_in_hr: number | null
  snow_in_hr: number | null
  levels: Record<Hazard, Level>
  level: Level
  load_adjusted: boolean
}

export interface Segment {
  start_index: number
  end_index: number
  level: Level
}

export interface MilesByLevel {
  low: number
  moderate: number
  high: number
  severe: number
  no_travel: number
  unknown: number
}

export interface Route {
  id: string
  name: string
  distance_mi: number
  duration_s: number
  arrival: string
  geometry: [lon: number, lat: number][]
  segments: Segment[]
  checkpoints: Checkpoint[]
  summary: {
    miles_by_level: MilesByLevel
    average_risk: number | null
    worst_level: Level
  }
  rank: number
}

export interface Plan {
  routes: Route[]
  recommendation: { route_id: string; do_not_depart: boolean; reason: string }
  truck_profile: boolean
  notices: string[]
  weather_grid_deg: number
}

export type HourlyGrid = (number | null)[][]

export interface Heatmap {
  start: string
  hours: number
  step_deg: number
  nodes: [lat: number, lon: number][]
  wind: HourlyGrid
  rain: HourlyGrid
  snow: HourlyGrid
  risk: HourlyGrid
  thresholds: Record<Hazard, number[]>
}
