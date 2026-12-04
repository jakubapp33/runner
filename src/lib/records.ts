import type { DistKey, Run } from '../types'
import { DISTANCES } from './efforts'

export type RecordKey = DistKey | 'longest'

export interface PR {
  key: RecordKey
  runId: number
  date: string
  value: number // s (dystanse) albo m (najdłuższy)
  from?: number // m – gdzie w biegu zaczął się najlepszy odcinek
  prev?: { value: number; date: string; runId: number }
}

/** historia rekordów: każdy kolejny bieg, który poprawił wynik, w kolejności dat */
export function recordHistory(runs: Run[]): Record<RecordKey, PR[]> {
  const sorted = [...runs].sort((a, b) => a.start - b.start)
  const out = { longest: [] } as unknown as Record<RecordKey, PR[]>
  for (const d of DISTANCES) out[d.key] = []
  for (const r of sorted) {
    for (const d of DISTANCES) {
      const e = r.efforts?.[d.key]
      if (!e) continue
      const hist = out[d.key]
      const cur = hist[hist.length - 1]
      if (!cur || e.t < cur.value - 0.05) {
        hist.push({ key: d.key, runId: r.id, date: r.date, value: e.t, from: e.from, prev: cur && { value: cur.value, date: cur.date, runId: cur.runId } })
      }
    }
    const lh = out.longest
    const lc = lh[lh.length - 1]
    if (r.distance > 0 && (!lc || r.distance > lc.value + 1)) {
      lh.push({ key: 'longest', runId: r.id, date: r.date, value: r.distance, prev: lc && { value: lc.value, date: lc.date, runId: lc.runId } })
    }
  }
  return out
}

/** rekordy ustanowione w danym biegu */
export function prsInRun(hist: Record<RecordKey, PR[]>, runId: number): PR[] {
  return Object.values(hist).flatMap((h) => h.filter((p) => p.runId === runId))
}

/** najlepsze wyniki w przedziale dat (np. ostatnie 120 dni) – do prognoz */
export function bestSince(runs: Run[], sinceMs: number): Partial<Record<DistKey, { t: number; runId: number; date: string }>> {
  const out: Partial<Record<DistKey, { t: number; runId: number; date: string }>> = {}
  for (const r of runs) {
    if (r.start < sinceMs) continue
    for (const d of DISTANCES) {
      const e = r.efforts?.[d.key]
      if (e && (!out[d.key] || e.t < out[d.key]!.t)) out[d.key] = { t: e.t, runId: r.id, date: r.date }
    }
  }
  return out
}
