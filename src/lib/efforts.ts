import type { DistKey, Effort, Run, Streams } from '../types'
import { STRAVA_EFFORT_NAMES } from './strava'

export const DISTANCES: { key: DistKey; m: number; label: string; long: string }[] = [
  { key: '400', m: 400, label: '400 m', long: '400 metrów' },
  { key: '1k', m: 1000, label: '1 km', long: '1 kilometr' },
  { key: '5k', m: 5000, label: '5 km', long: '5 kilometrów' },
  { key: '10k', m: 10000, label: '10 km', long: '10 kilometrów' },
  { key: 'half', m: 21097.5, label: 'Półmaraton', long: 'półmaraton (21,1 km)' },
  { key: 'marathon', m: 42195, label: 'Maraton', long: 'maraton (42,2 km)' },
]

export const DIST_M: Record<DistKey, number> = Object.fromEntries(DISTANCES.map((d) => [d.key, d.m])) as Record<DistKey, number>
export const DIST_LABEL: Record<DistKey, string> = Object.fromEntries(DISTANCES.map((d) => [d.key, d.label])) as Record<DistKey, string>

/** szybciej niż to (m/s) = błąd GPS, nie rekord (rekordy świata ≈ 9,3 / 7,6 / 6,6 / 6,3 / 6,1 / 5,9) */
const MAX_SPEED: Record<DistKey, number> = { '400': 9.3, '1k': 7.6, '5k': 6.6, '10k': 6.35, half: 6.1, marathon: 5.9 }

/**
 * Najszybszy odcinek o długości `target` metrów – okno przesuwne po strumieniach dystansu i czasu.
 * Początek okna interpolowany liniowo między próbkami. Czas = czas zegarowy (z postojami), jak w Stravie.
 */
export function bestEffort(distance: number[], time: number[], target: number): Effort | null {
  const len = Math.min(distance.length, time.length)
  if (len < 2 || distance[len - 1] - distance[0] < target) return null
  let best: Effort | null = null
  let i = 0
  for (let j = 1; j < len; j++) {
    const startDist = distance[j] - target
    if (startDist < distance[0]) continue
    // i = ostatnia próbka z dystansem <= startDist
    while (i + 1 < j && distance[i + 1] <= startDist) i++
    let tStart = time[i]
    const dd = distance[i + 1] - distance[i]
    if (i + 1 <= j && dd > 0 && startDist > distance[i]) tStart = time[i] + ((time[i + 1] - time[i]) * (startDist - distance[i])) / dd
    const t = time[j] - tStart
    if (t > 0 && (!best || t < best.t)) best = { t, from: startDist }
  }
  return best
}

/** rekordy biegu: ze strumieni (okno przesuwne), a gdy ich brak – z best_efforts Stravy */
export function runEfforts(run: Run, streams?: Streams | null): Partial<Record<DistKey, Effort>> {
  const out: Partial<Record<DistKey, Effort>> = {}
  const fromStrava: Partial<Record<DistKey, number>> = {}
  for (const be of run.bestEfforts ?? []) {
    const k = STRAVA_EFFORT_NAMES[be.name]
    if (k) fromStrava[k] = be.elapsed
  }
  for (const d of DISTANCES) {
    if (run.distance < d.m * 0.995) continue
    let e: Effort | null = null
    if (streams?.distance) e = bestEffort(streams.distance, streams.time, d.m)
    const sv = fromStrava[d.key]
    // sprawdzenie krzyżowe: wynik ze strumieni mocno szybszy niż Stravy = podejrzany skok GPS
    if (e && sv && e.t < sv * 0.93) e = { t: sv, from: e.from }
    if (!e && sv) e = { t: sv, from: -1 }
    if (e && d.m / e.t > MAX_SPEED[d.key]) e = null
    if (e) out[d.key] = { t: Math.round(e.t * 10) / 10, from: Math.round(e.from) }
  }
  return out
}
