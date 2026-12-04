import type { DistKey, Run, RunType } from '../types'
import { TYPE_INFO, runType } from './classify'
import { DIST_M, DISTANCES } from './efforts'
import { addDays, isoDate, weekStart } from './format'
import { bestSince } from './records'

export interface Bucket {
  key: string // początek tygodnia albo 'YYYY-MM'
  km: number
  runs: number
  time: number
}

/** kilometry w ostatnich n tygodniach (od poniedziałku) */
export function weekly(runs: Run[], n: number, today = isoDate()): Bucket[] {
  const cur = weekStart(today)
  const out: Bucket[] = []
  for (let i = n - 1; i >= 0; i--) out.push({ key: addDays(cur, -7 * i), km: 0, runs: 0, time: 0 })
  const idx = new Map(out.map((b, i) => [b.key, i]))
  for (const r of runs) {
    const i = idx.get(weekStart(r.date))
    if (i === undefined) continue
    out[i].km += r.distance / 1000
    out[i].runs++
    out[i].time += r.moving
  }
  return out
}

export function monthly(runs: Run[], n: number, today = isoDate()): Bucket[] {
  const [y, m] = today.split('-').map(Number)
  const out: Bucket[] = []
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date(y, m - 1 - i, 1)
    out.push({ key: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`, km: 0, runs: 0, time: 0 })
  }
  const idx = new Map(out.map((b, i) => [b.key, i]))
  for (const r of runs) {
    const i = idx.get(r.date.slice(0, 7))
    if (i === undefined) continue
    out[i].km += r.distance / 1000
    out[i].runs++
    out[i].time += r.moving
  }
  return out
}

/** TRIMP na minutę dla biegów bez tętna – przybliżenie z typu biegu */
const TRIMP_PER_MIN: Record<RunType, number> = {
  recovery: 1.1, easy: 1.5, long: 1.6, treadmill: 1.5, tempo: 2.2, threshold: 2.6, fartlek: 2.2, hills: 2.3, intervals: 2.6, race: 3.0,
}

export function runLoad(r: Run): number {
  return r.trimp ?? (r.moving / 60) * TRIMP_PER_MIN[runType(r)]
}

export interface FormDay {
  date: string
  fitness: number // CTL – 42 dni
  fatigue: number // ATL – 7 dni
  form: number // TSB = forma
  load: number
}

/** model formy (fitness–fatigue): wykładnicze średnie obciążenia z 42 i 7 dni */
export function formSeries(runs: Run[], days: number, today = isoDate()): FormDay[] {
  const loads = new Map<string, number>()
  for (const r of runs) loads.set(r.date, (loads.get(r.date) ?? 0) + runLoad(r))
  const first = runs.length ? runs.reduce((a, b) => (a.date < b.date ? a : b)).date : today
  const warm = Math.max(days, Math.min(400, Math.round((new Date(today).getTime() - new Date(first).getTime()) / 864e5) + 1))
  let ctl = 0
  let atl = 0
  const out: FormDay[] = []
  const kC = 1 - Math.exp(-1 / 42)
  const kA = 1 - Math.exp(-1 / 7)
  for (let i = warm - 1; i >= 0; i--) {
    const d = addDays(today, -i)
    const load = loads.get(d) ?? 0
    // forma na dany dzień = przed treningiem tego dnia
    const form = ctl - atl
    ctl += (load - ctl) * kC
    atl += (load - atl) * kA
    if (i < days) out.push({ date: d, fitness: ctl, fatigue: atl, form, load })
  }
  return out
}

/** wzór Riegela: T2 = T1 × (D2/D1)^1,06 */
export function riegel(t1: number, d1: number, d2: number, k = 1.06): number {
  return t1 * Math.pow(d2 / d1, k)
}

export interface Prediction {
  key: DistKey
  t: number
  basis: { key: DistKey; t: number; date: string; runId: number }
}

/**
 * Prognozy na 5 km / 10 km / półmaraton / maraton z najlepszych wyników z ostatnich 4 miesięcy
 * (gdy brak – z roku). Podstawa: najbliższy dystans ≥ 1 km (dłuższy lepiej przewiduje dłuższy).
 */
export function predictions(runs: Run[], now = Date.now()): Prediction[] {
  let best = bestSince(runs, now - 120 * 864e5)
  if (!Object.keys(best).some((k) => k !== '400')) best = bestSince(runs, now - 365 * 864e5)
  const out: Prediction[] = []
  for (const target of ['5k', '10k', 'half', 'marathon'] as DistKey[]) {
    const D = DIST_M[target]
    let pick: { key: DistKey; score: number } | null = null
    for (const d of DISTANCES) {
      const b = best[d.key]
      if (!b || d.m < 1000) continue
      // kara za odległość dystansów (logarytmicznie); krótszy dystans karany mocniej
      const ratio = Math.log(D / d.m)
      const score = Math.abs(ratio) * (ratio > 0 ? 1.4 : 1)
      if (!pick || score < pick.score) pick = { key: d.key, score }
    }
    if (!pick) continue
    const b = best[pick.key]!
    out.push({ key: target, t: target === pick.key ? b.t : riegel(b.t, DIST_M[pick.key], D), basis: { key: pick.key, ...b } })
  }
  return out
}

/** udział spokojnego i mocnego biegania (czas) – reguła 80/20 */
export function intensitySplit(runs: Run[]): { easy: number; hard: number; byType: Partial<Record<RunType, { n: number; time: number; km: number }>> } {
  let easy = 0
  let hard = 0
  const byType: Partial<Record<RunType, { n: number; time: number; km: number }>> = {}
  for (const r of runs) {
    const t = runType(r)
    const b = (byType[t] ??= { n: 0, time: 0, km: 0 })
    b.n++
    b.time += r.moving
    b.km += r.distance / 1000
    if (t === 'intervals' || t === 'fartlek' || t === 'hills') {
      // w biegu z odcinkami mocna część to mniej więcej 1/3 czasu, reszta to rozgrzewka i przerwy
      hard += r.moving / 3
      easy += (r.moving * 2) / 3
    } else if (TYPE_INFO[t].hard) hard += r.moving
    else easy += r.moving
  }
  return { easy, hard, byType }
}
