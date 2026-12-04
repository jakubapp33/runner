import { db, getSetting } from '../db/db'
import type { HrSettings, Run, Streams } from '../types'
import { extractFeatures } from './analysis'
import { classify, contextFor } from './classify'
import { runEfforts } from './efforts'
import { hrProfile, intensity, trimpFromHr, type HrProfile } from './zones'

/** podnieś, gdy zmieni się sposób liczenia rekordów / cech – biegi zostaną przeliczone */
export const ANALYSIS_V = 1

/** rekordy i cechy biegu ze strumieni */
export function analyzeRun(run: Run, s?: Streams | null): Run {
  return { ...run, efforts: runEfforts(run, s), features: extractFeatures(run, s), analyzedV: ANALYSIS_V }
}

export async function currentHrProfile(runs?: Run[]): Promise<HrProfile> {
  const hr = await getSetting<HrSettings>('hr')
  return hrProfile(hr, runs ?? (await db.runs.toArray()))
}

/** typy biegów i obciążenie (TRIMP) dla wszystkich – tanie, bez czytania strumieni */
export async function reclassifyAll() {
  const runs = await db.runs.orderBy('start').toArray()
  const hr = await currentHrProfile(runs)
  const changed: Run[] = []
  for (const r of runs) {
    const { type, reasons } = classify(r, contextFor(r, runs, hr))
    const trimp = r.avgHr ? Math.round(trimpFromHr(r.moving / 60, intensity(r.avgHr, hr))) : undefined
    if (type !== r.autoType || trimp !== r.trimp || JSON.stringify(reasons) !== JSON.stringify(r.typeReasons)) {
      changed.push({ ...r, autoType: type, typeReasons: reasons, trimp })
    }
  }
  if (changed.length) await db.runs.bulkPut(changed)
}

/** przelicz biegi analizowane starszą wersją (np. po aktualizacji aplikacji) */
export async function reanalyzeOutdated() {
  const old = await db.runs.filter((r) => (r.analyzedV ?? 0) < ANALYSIS_V && (r.hasStreams || r.hasDetail === true)).toArray()
  if (!old.length) return
  for (const r of old) {
    const s = r.hasStreams ? await db.streams.get(r.id) : null
    await db.runs.put(analyzeRun(r, s))
  }
  await reclassifyAll()
}
