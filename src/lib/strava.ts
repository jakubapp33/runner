import type { DistKey, Lap, Run, Split, StravaBestEffort, Streams } from '../types'
import { paceOf } from './format'

/* ── parsowanie odpowiedzi Strava API (czyste funkcje, testowane) ── */

type J = Record<string, unknown>
const n = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) ? v : undefined)
const s = (v: unknown): string => (typeof v === 'string' ? v : '')

export const RUN_SPORTS = ['Run', 'TrailRun', 'VirtualRun']

export function isRun(a: J): boolean {
  return RUN_SPORTS.includes(s(a.sport_type)) || s(a.type) === 'Run' || s(a.type) === 'VirtualRun'
}

/** aktywność z listy /athlete/activities albo ze szczegółów → Run */
export function parseSummary(a: J): Run {
  const local = s(a.start_date_local).replace('Z', '').slice(0, 19)
  const cad = n(a.average_cadence)
  const map = (a.map ?? {}) as J
  return {
    id: Number(a.id),
    name: s(a.name) || 'Bieg',
    sport: s(a.sport_type) || s(a.type) || 'Run',
    start: Date.parse(s(a.start_date)) || Date.parse(local + 'Z') || 0,
    local,
    date: local.slice(0, 10),
    distance: n(a.distance) ?? 0,
    moving: n(a.moving_time) ?? 0,
    elapsed: n(a.elapsed_time) ?? n(a.moving_time) ?? 0,
    elevGain: n(a.total_elevation_gain) ?? 0,
    avgHr: n(a.average_heartrate),
    maxHr: n(a.max_heartrate),
    avgSpeed: n(a.average_speed) ?? 0,
    maxSpeed: n(a.max_speed),
    // Strava podaje kadencję biegu jako kroki jednej nogi
    cadence: cad ? Math.round(cad * 2) : undefined,
    trainer: a.trainer === true || s(a.sport_type) === 'VirtualRun',
    workoutType: n(a.workout_type),
    polyline: s(map.polyline) || s(map.summary_polyline) || undefined,
    calories: n(a.calories),
    description: s(a.description) || undefined,
  }
}

export function parseSplits(list: unknown): Split[] {
  if (!Array.isArray(list)) return []
  return list
    .map((x: J, i) => {
      const dist = n(x.distance) ?? 0
      const time = n(x.elapsed_time) ?? n(x.moving_time) ?? 0
      const diff = n(x.elevation_difference) ?? 0
      return {
        km: n(x.split) ?? i + 1,
        dist,
        time,
        pace: paceOf(dist, time),
        hr: n(x.average_heartrate),
        elevGain: Math.max(0, diff),
        elevLoss: Math.max(0, -diff),
      }
    })
    .filter((x) => x.dist > 0)
}

export function parseLaps(list: unknown): Lap[] {
  if (!Array.isArray(list)) return []
  return list.map((x: J) => ({
    name: s(x.name) || undefined,
    distance: n(x.distance) ?? 0,
    elapsed: n(x.elapsed_time) ?? 0,
    moving: n(x.moving_time) ?? n(x.elapsed_time) ?? 0,
    avgSpeed: n(x.average_speed) ?? 0,
    avgHr: n(x.average_heartrate),
    maxHr: n(x.max_heartrate),
    elevGain: n(x.total_elevation_gain),
  }))
}

export function parseBestEfforts(list: unknown): StravaBestEffort[] {
  if (!Array.isArray(list)) return []
  return list
    .map((x: J) => ({ name: s(x.name), distance: n(x.distance) ?? 0, elapsed: n(x.elapsed_time) ?? 0 }))
    .filter((x) => x.elapsed > 0)
}

/** szczegóły /activities/:id → pola biegu */
export function parseDetail(a: J): Run {
  return {
    ...parseSummary(a),
    hasDetail: true,
    stravaSplits: parseSplits(a.splits_metric),
    laps: parseLaps(a.laps),
    bestEfforts: parseBestEfforts(a.best_efforts),
  }
}

/** nazwy best_efforts Stravy → nasze dystanse */
export const STRAVA_EFFORT_NAMES: Record<string, DistKey> = {
  '400m': '400',
  '1K': '1k',
  '1k': '1k',
  '5K': '5k',
  '5k': '5k',
  '10K': '10k',
  '10k': '10k',
  'Half-Marathon': 'half',
  'Half Marathon': 'half',
  Marathon: 'marathon',
}

/** strumienie: obsługuje key_by_type=true (obiekt) i starszą postać (tablica) */
export function parseStreams(id: number, json: unknown): Streams | null {
  const byType: Record<string, unknown[]> = {}
  if (Array.isArray(json)) {
    for (const x of json as J[]) if (typeof x.type === 'string' && Array.isArray(x.data)) byType[x.type] = x.data
  } else if (json && typeof json === 'object') {
    for (const [k, v] of Object.entries(json as J)) {
      const d = (v as J)?.data
      if (Array.isArray(d)) byType[k] = d
    }
  }
  const time = byType.time as number[] | undefined
  if (!time?.length) return null
  const len = time.length
  const ok = <T,>(a: unknown[] | undefined): T[] | undefined => (a && a.length === len ? (a as T[]) : undefined)
  const latlng = ok<[number, number]>(byType.latlng)
  // zaokrąglenie – mniej miejsca w telefonie i w kopii zapasowej
  const r = (a: number[] | undefined, k: number) => a?.map((x) => Math.round(x * k) / k)
  return {
    id,
    time,
    distance: r(ok<number>(byType.distance), 10),
    latlng: latlng && latlng.some((p) => Array.isArray(p) && (p[0] !== 0 || p[1] !== 0)) ? latlng.map((p) => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5]) : undefined,
    heartrate: ok<number>(byType.heartrate),
    altitude: r(ok<number>(byType.altitude), 10),
    velocity: r(ok<number>(byType.velocity_smooth), 100),
    // kadencja w strumieniu – kroki jednej nogi
    cadence: ok<number>(byType.cadence)?.map((c) => c * 2),
  }
}

/* ── zapytania do API ── */

export const API = 'https://www.strava.com/api/v3'
export const STREAM_KEYS = 'time,distance,latlng,heartrate,altitude,velocity_smooth,cadence'

export class StravaError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}
