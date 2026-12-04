export type RunType =
  | 'easy'
  | 'recovery'
  | 'long'
  | 'tempo'
  | 'threshold'
  | 'intervals'
  | 'fartlek'
  | 'hills'
  | 'treadmill'
  | 'race'

/** dystanse rekordów liczonych oknem przesuwnym */
export type DistKey = '400' | '1k' | '5k' | '10k' | 'half' | 'marathon'

export interface Split {
  km: number // numer kilometra (1, 2, …)
  dist: number // m (1000 albo krótszy ostatni)
  time: number // s
  pace: number // s/km
  hr?: number
  elevGain: number
  elevLoss: number
  cadence?: number // kroki/min
}

export interface Lap {
  name?: string
  distance: number
  elapsed: number
  moving: number
  avgSpeed: number
  avgHr?: number
  maxHr?: number
  elevGain?: number
}

export interface StravaBestEffort {
  name: string
  distance: number
  elapsed: number
}

export interface Effort {
  t: number // s
  from: number // m od startu
}

/** cechy wyciągnięte ze strumieni – wystarczą do ponownej klasyfikacji bez czytania strumieni */
export interface RunFeatures {
  reps: number // szybkie odcinki wykryte w prędkości
  repCv: number // zmienność długości odcinków (0 = równe)
  repRatio: number // prędkość odcinków / prędkość przerw
  lapReps: number // szybkie okrążenia (laps)
  climbs: number // powtarzane podbiegi
  gainPerKm: number
  hrDrift?: number // % dryfu tętna (druga połowa vs pierwsza)
  hrP75?: number // 75. percentyl tętna – intensywność głównej części (bez wpływu rozgrzewki)
}

export interface Run {
  id: number
  name: string
  sport: string
  start: number // ms UTC
  local: string // 'YYYY-MM-DDTHH:mm:ss' czas lokalny
  date: string // 'YYYY-MM-DD' lokalnie
  distance: number // m
  moving: number // s
  elapsed: number // s
  elevGain: number
  avgHr?: number
  maxHr?: number
  avgSpeed: number // m/s
  maxSpeed?: number
  cadence?: number // kroki/min
  trainer: boolean
  workoutType?: number
  polyline?: string
  calories?: number
  description?: string
  // szczegóły (/activities/:id)
  hasDetail?: boolean
  stravaSplits?: Split[]
  laps?: Lap[]
  bestEfforts?: StravaBestEffort[]
  // strumienie
  hasStreams?: boolean
  noStreams?: boolean
  // wyliczone
  efforts?: Partial<Record<DistKey, Effort>>
  features?: RunFeatures
  trimp?: number
  autoType?: RunType
  typeReasons?: string[]
  type?: RunType // ręcznie zmieniony
  analyzedV?: number
  demo?: boolean
}

export interface Streams {
  id: number
  time: number[]
  distance?: number[]
  latlng?: [number, number][]
  heartrate?: number[]
  altitude?: number[]
  velocity?: number[]
  cadence?: number[]
}

export interface Goal {
  id: string
  kind: 'time' | 'weekKm' | 'monthKm'
  dist?: DistKey
  seconds?: number
  km?: number
  deadline?: string
}

export interface HrSettings {
  max?: number
  rest?: number
  age?: number
}
