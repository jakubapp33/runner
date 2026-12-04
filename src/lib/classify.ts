import type { Run, RunType } from '../types'
import { intensity, type HrProfile } from './zones'

export const TYPE_INFO: Record<RunType, { label: string; slang: string; color: string; hard: boolean }> = {
  recovery: { label: 'Rozruch', slang: 'regeneracja, trucht, recovery run', color: '#7fb7a4', hard: false },
  easy: { label: 'Rozbieganie', slang: 'BC1, OWB1, easy run, „luźne”', color: '#4fb286', hard: false },
  long: { label: 'Długie wybieganie', slang: 'long run, „długi”, wybieganie', color: '#3f8fd6', hard: false },
  tempo: { label: 'Bieg tempowy', slang: 'BC2, tempo run, drugi zakres', color: '#e0a526', hard: true },
  threshold: { label: 'Próg', slang: 'BC3, próg mleczanowy, threshold, trzeci zakres', color: '#e87a2c', hard: true },
  intervals: { label: 'Interwały', slang: 'odcinki, WT, „interwałki”, VO2max', color: '#e04848', hard: true },
  fartlek: { label: 'Fartlek', slang: 'zabawa biegowa, ZB', color: '#c45fc4', hard: true },
  hills: { label: 'Podbiegi', slang: 'siła biegowa, SB, hills', color: '#a3743f', hard: true },
  treadmill: { label: 'Bieżnia', slang: 'mechaniczna, „kołowrotek”, treadmill', color: '#8b93a1', hard: false },
  race: { label: 'Zawody', slang: 'start, race, parkrun, „życiówka”', color: '#d4bf1d', hard: true },
}

export const TYPES = Object.keys(TYPE_INFO) as RunType[]

export function runType(r: Run): RunType {
  return r.type ?? r.autoType ?? 'easy'
}

export interface ClassifyContext {
  hr: HrProfile
  /** typowe tempo rozbiegania (mediana z ostatnich tygodni), s/km */
  easyPace?: number
  /** mediana dystansu z ostatnich 8 tygodni, m */
  medianDist?: number
}

const NAME_HINTS: [RegExp, RunType][] = [
  [/parkrun|zawod|\brace\b|maraton|marathon|półmaraton|\bstart\b|\bbieg (niepodległości|uliczny|charytatywny)/i, 'race'],
  [/interwa|interval|\b\d+\s?[x×]\s?\d+/i, 'intervals'],
  [/fartlek|zabaw/i, 'fartlek'],
  [/podbieg|\bhill|siła biegowa/i, 'hills'],
  [/próg|prog\b|threshold|bc3/i, 'threshold'],
  [/tempo|bc2/i, 'tempo'],
  [/długi|dlugi|long run|wybiegan/i, 'long'],
  [/regener|recovery|rozruch|trucht/i, 'recovery'],
  [/rozbiegan|easy|luźn|bc1|owb/i, 'easy'],
]

/** automatyczny typ biegu z tętna, tempa, okrążeń i kształtu prędkości */
export function classify(run: Run, ctx: ClassifyContext): { type: RunType; reasons: string[] } {
  const f = run.features
  const mins = run.moving / 60
  const km = run.distance / 1000

  if (run.workoutType === 1) return { type: 'race', reasons: ['oznaczony w zegarku / Garmin Connect jako zawody'] }
  for (const [re, t] of NAME_HINTS) if (re.test(run.name)) return { type: t, reasons: [`nazwa biegu: „${run.name}”`] }

  // podbiegi przed interwałami – na górkach prędkość też „skacze”
  if (f && ((f.climbs >= 5 && f.gainPerKm >= 12) || f.gainPerKm >= 35))
    return { type: 'hills', reasons: [`${f.climbs} podbiegów`, `${Math.round(f.gainPerKm)} m w górę na km`] }
  if (f && f.lapReps >= 3) return { type: 'intervals', reasons: [`${f.lapReps} szybkich okrążeń przedzielonych wolniejszymi`] }
  if (f && f.reps >= 4 && f.repRatio >= 1.18 && f.repCv < 0.45)
    return { type: 'intervals', reasons: [`${f.reps} równych szybkich odcinków`, `odcinki o ${Math.round((f.repRatio - 1) * 100)}% szybsze niż przerwy`] }
  if (f && f.reps >= 4 && f.repRatio >= 1.12)
    return { type: 'fartlek', reasons: [`${f.reps} przyspieszeń różnej długości`, 'bez stałego schematu – zabawa biegowa'] }
  if (run.trainer || run.sport === 'VirtualRun') return { type: 'treadmill', reasons: ['bieg na bieżni (bez GPS)'] }

  // intensywność: tętno (Karvonen / %HRmax) albo tempo względem typowego rozbiegania
  let level: number | undefined
  const reasons: string[] = []
  // progi zgodne ze strefami (Karvonen): rozbieganie ≈ Z1–Z2 (do ~72% rezerwy tętna), tempo (BC2) ≈ Z3, próg (BC3) ≈ Z4+;
  // 75. percentyl tętna mierzy główną część biegu (bez rozgrzewki), średnia jest zwykle trochę niższa
  let cuts = [0.58, 0.71, 0.8]
  if (f?.hrP75) {
    level = intensity(f.hrP75, ctx.hr)
    cuts = [0.6, 0.73, 0.82]
    reasons.push(`tętno w głównej części ok. ${Math.round(f.hrP75)} bpm (${Math.round(level * 100)}% ${ctx.hr.rest ? 'rezerwy tętna' : 'skali tętna'})`)
  } else if (run.avgHr) {
    level = intensity(run.avgHr, ctx.hr)
    reasons.push(`średnie tętno ${Math.round(run.avgHr)} bpm (${Math.round(level * 100)}% ${ctx.hr.rest ? 'rezerwy tętna' : 'skali tętna'})`)
  }
  const pace = run.moving > 0 && run.distance > 0 ? run.moving / km : 0
  let paceRatio: number | undefined
  if (ctx.easyPace && pace) {
    paceRatio = pace / ctx.easyPace
    if (level === undefined) reasons.push(`tempo ${paceRatio < 1 ? Math.round((1 - paceRatio) * 100) + '% szybsze' : Math.round((paceRatio - 1) * 100) + '% wolniejsze'} niż twoje typowe rozbieganie`)
  }

  let base: RunType = 'easy'
  if (level !== undefined) {
    if (level < cuts[0]) base = 'recovery'
    else if (level < cuts[1]) base = 'easy'
    else if (level < cuts[2]) base = 'tempo'
    else base = 'threshold'
  } else if (paceRatio !== undefined) {
    if (paceRatio > 1.07) base = 'recovery'
    else if (paceRatio > 0.94) base = 'easy'
    else if (paceRatio > 0.88) base = 'tempo'
    else base = 'threshold'
  } else reasons.push('brak tętna i historii tempa – domyślnie rozbieganie')

  // rozruch tylko krótki; dłuższy spokojny bieg = rozbieganie
  if (base === 'recovery' && mins > 50) base = 'easy'
  const longBy = Math.max(14000, (ctx.medianDist ?? 0) * 1.5)
  if ((run.distance >= longBy || mins >= 90) && (base === 'easy' || base === 'recovery' || base === 'tempo')) {
    reasons.push(`${km.toFixed(1).replace('.', ',')} km – dużo dłużej niż zwykle`)
    return { type: 'long', reasons }
  }
  // próg trwa zwykle 20–60 min; dłużej na takim tętnie to zawody albo mocny długi
  if (base === 'threshold' && mins < 15) base = 'tempo'
  return { type: base, reasons }
}

/** kontekst klasyfikacji z historii: typowe tempo i dystans z ostatnich tygodni przed biegiem */
export function contextFor(run: Run, all: Run[], hr: HrProfile): ClassifyContext {
  const from = run.start - 70 * 864e5
  const recent = all.filter((r) => r.start < run.start && r.start >= from && r.distance > 1500)
  const pool = recent.length >= 4 ? recent : all.filter((r) => r.distance > 1500)
  const paces = pool.map((r) => r.moving / (r.distance / 1000)).filter((p) => p > 150 && p < 720).sort((a, b) => a - b)
  // typowe rozbieganie ≈ 60. percentyl tempa (wolniejsza większość biegów)
  const easyPace = paces.length >= 3 ? paces[Math.floor(paces.length * 0.6)] : undefined
  const dists = pool.map((r) => r.distance).sort((a, b) => a - b)
  return { hr, easyPace, medianDist: dists.length ? dists[Math.floor(dists.length / 2)] : undefined }
}
