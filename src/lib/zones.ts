import type { HrSettings, Run, Streams } from '../types'

export interface Zone {
  n: number
  name: string
  lo: number
  hi: number
  desc: string
}

export interface HrProfile {
  max: number
  rest?: number
  source: 'ustawione' | 'z wieku' | 'z biegów' | 'domyślne'
}

/** HRmax: wpisane > najwyższe zmierzone w biegach > wzór Tanaki z wieku > 190 */
export function hrProfile(hr: HrSettings | undefined, runs: Run[]): HrProfile {
  if (hr?.max) return { max: hr.max, rest: hr.rest, source: 'ustawione' }
  const maxes = runs.map((r) => r.maxHr ?? 0).filter((x) => x > 120 && x < 225).sort((a, b) => b - a)
  // drugi najwyższy – pojedynczy skok czujnika nie zawyży HRmax
  const measured = maxes.length >= 3 ? maxes[1] : 0
  const tanaka = hr?.age ? Math.round(208 - 0.7 * hr.age) : 0
  if (measured && measured >= tanaka) return { max: measured, rest: hr?.rest, source: 'z biegów' }
  if (tanaka) return { max: tanaka, rest: hr?.rest, source: 'z wieku' }
  return { max: measured || 190, rest: hr?.rest, source: measured ? 'z biegów' : 'domyślne' }
}

const NAMES = [
  ['Z1 regeneracja', 'bardzo lekko, swobodna rozmowa'],
  ['Z2 tlenowa (BC1)', 'spokojnie, da się mówić pełnymi zdaniami'],
  ['Z3 tempo (BC2)', 'umiarkowanie ciężko, krótkie zdania'],
  ['Z4 próg (BC3)', 'ciężko, pojedyncze słowa'],
  ['Z5 VO2max', 'bardzo ciężko, bez rozmowy'],
]

/** 5 stref: metodą Karvonena (gdy znane tętno spoczynkowe) albo % HRmax */
export function hrZones(p: HrProfile): Zone[] {
  const fr = p.rest ? [0.5, 0.6, 0.7, 0.8, 0.9, 1] : [0.6, 0.7, 0.8, 0.87, 0.93, 1]
  const bpm = (f: number) => Math.round(p.rest ? p.rest + f * (p.max - p.rest) : f * p.max)
  return NAMES.map(([name, desc], i) => ({ n: i + 1, name, desc, lo: bpm(fr[i]), hi: bpm(fr[i + 1]) }))
}

/** intensywność 0–1: % rezerwy tętna (Karvonen) albo % HRmax przeliczony na podobną skalę */
export function intensity(hr: number, p: HrProfile): number {
  if (p.rest) return (hr - p.rest) / (p.max - p.rest)
  // %HRmax → przybliżony %HRR przy typowym tętnie spoczynkowym 60
  return (hr - 60) / (p.max - 60)
}

export function zoneOf(hr: number, zones: Zone[]): number {
  for (let i = zones.length - 1; i >= 0; i--) if (hr >= zones[i].lo) return i
  return 0
}

/** sekundy w każdej strefie (próbki ze strumienia tętna) */
export function timeInZones(s: Streams, zones: Zone[]): number[] {
  const out = zones.map(() => 0)
  if (!s.heartrate) return out
  for (let i = 1; i < s.time.length; i++) {
    const dt = s.time[i] - s.time[i - 1]
    if (dt <= 0 || dt > 30) continue
    out[zoneOf(s.heartrate[i], zones)] += dt
  }
  return out
}

/** TRIMP Banistera: minuty × HRR × 0,64 × e^(1,92 × HRR) */
export function trimpFromHr(minutes: number, hrr: number): number {
  const x = Math.max(0, Math.min(1.05, hrr))
  return minutes * x * 0.64 * Math.exp(1.92 * x)
}

export function trimpFromStreams(s: Streams, p: HrProfile): number | undefined {
  if (!s.heartrate) return undefined
  let t = 0
  for (let i = 1; i < s.time.length; i++) {
    const dt = s.time[i] - s.time[i - 1]
    if (dt <= 0 || dt > 30) continue
    t += trimpFromHr(dt / 60, intensity(s.heartrate[i], p))
  }
  return t
}
