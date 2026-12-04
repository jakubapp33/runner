import type { Lap, Run, RunFeatures, Split, Streams } from '../types'
import { paceOf } from './format'

/** średnia ruchoma (okno ±w próbek) */
export function smooth(a: number[], w: number): number[] {
  const out = new Array<number>(a.length)
  let sum = 0
  let cnt = 0
  let lo = 0
  let hi = -1
  for (let i = 0; i < a.length; i++) {
    while (hi < Math.min(a.length - 1, i + w)) {
      hi++
      sum += a[hi]
      cnt++
    }
    while (lo < i - w) {
      sum -= a[lo]
      cnt--
      lo++
    }
    out[i] = sum / cnt
  }
  return out
}

/** wartość strumienia w danym punkcie dystansu (interpolacja) */
function interpAt(dist: number[], vals: number[], d: number, hint = 0): { v: number; i: number } {
  let i = hint
  while (i + 1 < dist.length && dist[i + 1] < d) i++
  if (i + 1 >= dist.length) return { v: vals[vals.length - 1], i }
  const dd = dist[i + 1] - dist[i]
  const f = dd > 0 ? Math.max(0, Math.min(1, (d - dist[i]) / dd)) : 0
  return { v: vals[i] + (vals[i + 1] - vals[i]) * f, i }
}

/** odcinki kilometrowe ze strumieni: tempo, średnie tętno (ważone czasem), przewyższenia, kadencja */
export function kmSplits(s: Streams): Split[] {
  const d = s.distance
  if (!d || d.length < 2) return []
  const total = d[d.length - 1]
  const alt = s.altitude ? smooth(s.altitude, 3) : undefined
  const out: Split[] = []
  let hint = 0
  let prevT = s.time[0]
  let prevD = d[0]
  let idx = 0
  for (let k = 1; prevD < total - 1; k++) {
    const endD = Math.min(k * 1000, total)
    if (endD - prevD < 50 && endD === total) break
    const r = interpAt(d, s.time, endD, hint)
    hint = r.i
    const endT = r.v
    let hrSum = 0
    let hrT = 0
    let cadSum = 0
    let cadT = 0
    let gain = 0
    let loss = 0
    const startIdx = idx
    while (idx + 1 < d.length && d[idx + 1] <= endD) {
      idx++
      const dt = s.time[idx] - s.time[idx - 1]
      if (dt > 0 && dt <= 30) {
        if (s.heartrate) {
          hrSum += s.heartrate[idx] * dt
          hrT += dt
        }
        if (s.cadence && s.cadence[idx] > 0) {
          cadSum += s.cadence[idx] * dt
          cadT += dt
        }
      }
      if (alt) {
        const da = alt[idx] - alt[idx - 1]
        if (da > 0) gain += da
        else loss -= da
      }
    }
    if (idx === startIdx && s.heartrate) {
      hrSum = s.heartrate[idx]
      hrT = 1
    }
    const dist = endD - prevD
    const time = endT - prevT
    out.push({
      km: k,
      dist: Math.round(dist),
      time,
      pace: paceOf(dist, time),
      hr: hrT ? Math.round(hrSum / hrT) : undefined,
      elevGain: Math.round(gain),
      elevLoss: Math.round(loss),
      cadence: cadT ? Math.round(cadSum / cadT) : undefined,
    })
    prevT = endT
    prevD = endD
  }
  return out
}

export interface SeriesPoint {
  x: number // km
  pace?: number // s/km
  hr?: number
  alt?: number
}

/** dane do wykresów: równe przedziały dystansu (domyślnie ~200 punktów) */
export function seriesByDistance(s: Streams, bins = 200): SeriesPoint[] {
  const d = s.distance
  if (!d || d.length < 2) return []
  const total = d[d.length - 1]
  if (total < 100) return []
  const step = Math.max(10, total / bins)
  const out: SeriesPoint[] = []
  let i = 0
  for (let b = 0; b * step < total; b++) {
    const lo = b * step
    const hi = Math.min(total, lo + step)
    const i0 = i
    while (i + 1 < d.length && d[i + 1] <= hi) i++
    const dd = d[i] - d[i0]
    const dt = s.time[i] - s.time[i0]
    let hr = 0
    let alt = 0
    let c = 0
    for (let k = i0; k <= i; k++) {
      if (s.heartrate) hr += s.heartrate[k]
      if (s.altitude) alt += s.altitude[k]
      c++
    }
    const p = dd > 2 && dt > 0 ? (dt / dd) * 1000 : undefined
    out.push({
      x: (lo + hi) / 2 / 1000,
      // postój albo marsz – obetnij, żeby wykres był czytelny
      pace: p !== undefined ? Math.min(p, 900) : undefined,
      hr: s.heartrate ? Math.round(hr / c) : undefined,
      alt: s.altitude ? alt / c : undefined,
    })
  }
  // wygładź tempo (GPS skacze)
  const paces = out.map((p) => p.pace)
  out.forEach((p, k) => {
    const near = paces.slice(Math.max(0, k - 2), k + 3).filter((x): x is number => x !== undefined)
    if (near.length) p.pace = near.reduce((a, b) => a + b, 0) / near.length
  })
  return out
}

export interface Moment {
  kind: 'climb' | 'hr' | 'drop' | 'drift' | 'slowest'
  title: string
  value: string
  where: string
  atKm?: number
}

/** najtrudniejsze momenty biegu */
export function hardestMoments(s: Streams, splits: Split[]): Moment[] {
  const out: Moment[] = []
  const d = s.distance
  // najbardziej stromy podbieg: okno ≥ 200 m
  if (d && s.altitude) {
    const alt = smooth(s.altitude, 5)
    let best = { grade: 0, i: 0, j: 0 }
    let i = 0
    for (let j = 1; j < d.length; j++) {
      while (i + 1 < j && d[j] - d[i + 1] >= 200) i++
      const dd = d[j] - d[i]
      if (dd < 200) continue
      const g = (alt[j] - alt[i]) / dd
      if (g > best.grade) best = { grade: g, i, j }
    }
    if (best.grade >= 0.025) {
      const gain = alt[best.j] - alt[best.i]
      out.push({
        kind: 'climb',
        title: 'Najbardziej stromy podbieg',
        value: `${(best.grade * 100).toFixed(1).replace('.', ',')}% · +${Math.round(gain)} m`,
        where: `${kmLabel(d[best.i])}–${kmLabel(d[best.j])}`,
        atKm: d[best.i] / 1000,
      })
    }
  }
  // najwyższe tętno (wygładzone, bez pojedynczych skoków czujnika)
  if (s.heartrate) {
    const hr = smooth(s.heartrate, 3)
    let mi = 0
    for (let k = 1; k < hr.length; k++) if (hr[k] > hr[mi]) mi = k
    out.push({
      kind: 'hr',
      title: 'Najwyższe tętno',
      value: `${Math.round(hr[mi])} bpm`,
      where: d ? `${kmLabel(d[mi])} · ${clock(s.time[mi] - s.time[0])}` : clock(s.time[mi] - s.time[0]),
      atKm: d ? d[mi] / 1000 : undefined,
    })
  }
  // największy spadek tempa między kolejnymi pełnymi kilometrami
  const full = splits.filter((x) => x.dist >= 900)
  if (full.length >= 2) {
    let best = { diff: 0, k: 0 }
    for (let k = 1; k < full.length; k++) {
      const diff = full[k].pace - full[k - 1].pace
      if (diff > best.diff) best = { diff, k }
    }
    if (best.diff >= 8) {
      const sp = full[best.k]
      const why = sp.elevGain >= 8 ? ` (pod górę +${sp.elevGain} m)` : sp.hr && full[best.k - 1].hr && sp.hr < full[best.k - 1].hr! - 3 ? ' (tętno też spadło – odpuszczenie)' : ''
      out.push({
        kind: 'drop',
        title: 'Największy spadek tempa',
        value: `+${Math.round(best.diff)} s/km${why}`,
        where: `km ${full[best.k - 1].km} → ${sp.km}`,
        atKm: sp.km - 0.5,
      })
    }
    const slow = full.reduce((a, b) => (b.pace > a.pace ? b : a))
    out.push({ kind: 'slowest', title: 'Najwolniejszy kilometr', value: `${fmtP(slow.pace)} /km`, where: `km ${slow.km}`, atKm: slow.km - 0.5 })
  }
  const drift = hrDrift(s)
  if (drift !== undefined && Math.abs(drift) >= 3) {
    out.push({
      kind: 'drift',
      title: 'Dryf tętna',
      value: `${drift > 0 ? '+' : ''}${drift.toFixed(1).replace('.', ',')}%`,
      where: drift > 5 ? 'druga połowa wyraźnie kosztowniejsza – zmęczenie, upał albo za szybki start' : drift > 0 ? 'lekki wzrost w drugiej połowie – normalne' : 'druga połowa tańsza – dobre rozłożenie sił',
    })
  }
  return out
}

/**
 * Dryf tętna (Pa:HR): o ile % pogorszył się stosunek prędkości do tętna w drugiej połowie.
 * Ma sens tylko dla równych biegów; < 5% = dobra baza tlenowa.
 */
export function hrDrift(s: Streams): number | undefined {
  if (!s.heartrate || !s.distance || s.time.length < 60) return undefined
  const T = s.time[s.time.length - 1] - s.time[0]
  if (T < 20 * 60) return undefined
  const mid = s.time[0] + T / 2
  const half = (from: number, to: number) => {
    let hr = 0
    let dt = 0
    let d0 = NaN
    let d1 = NaN
    for (let i = 1; i < s.time.length; i++) {
      if (s.time[i] < from || s.time[i] > to) continue
      const t = s.time[i] - s.time[i - 1]
      if (t <= 0 || t > 30) continue
      if (isNaN(d0)) d0 = s.distance![i - 1]
      d1 = s.distance![i]
      hr += s.heartrate![i] * t
      dt += t
    }
    return dt > 0 ? (d1 - d0) / dt / (hr / dt) : NaN
  }
  const a = half(s.time[0], mid)
  const b = half(mid, s.time[s.time.length - 1])
  if (!isFinite(a) || !isFinite(b) || a <= 0) return undefined
  return ((a - b) / a) * 100
}

/** cechy do klasyfikacji typu biegu */
export function extractFeatures(run: Run, s?: Streams | null): RunFeatures {
  const f: RunFeatures = { reps: 0, repCv: 0, repRatio: 1, lapReps: lapReps(run.laps ?? []), climbs: 0, gainPerKm: run.distance > 0 ? run.elevGain / (run.distance / 1000) : 0 }
  if (!s) return f
  if (s.velocity) Object.assign(f, detectReps(s.time, s.velocity))
  if (s.altitude) f.climbs = countClimbs(s.altitude)
  f.hrDrift = hrDrift(s)
  if (s.heartrate && s.heartrate.length > 30) {
    const hr = s.heartrate.filter((x) => x > 60).sort((a, b) => a - b)
    if (hr.length) f.hrP75 = hr[Math.floor(hr.length * 0.75)]
  }
  return f
}

/** szybkie odcinki w prędkości: dwa poziomy (szybko / wolno), histereza, odcinki ≥ 20 s */
export function detectReps(time: number[], v: number[]): { reps: number; repCv: number; repRatio: number } {
  const none = { reps: 0, repCv: 0, repRatio: 1 }
  const moving = v.filter((x) => x > 0.8).sort((a, b) => a - b)
  if (moving.length < 60) return none
  const q = (p: number) => moving[Math.floor(p * (moving.length - 1))]
  const slow = q(0.2)
  const fast = q(0.85)
  if (fast / slow < 1.15) return none
  const sm = smooth(v, 2)
  const hiT = slow + (fast - slow) * 0.6
  const loT = slow + (fast - slow) * 0.4
  const segs: { t0: number; t1: number; v: number; n: number }[] = []
  let cur: { t0: number; t1: number; v: number; n: number } | null = null
  for (let i = 0; i < sm.length; i++) {
    if (!cur && sm[i] >= hiT) cur = { t0: time[i], t1: time[i], v: 0, n: 0 }
    if (cur) {
      if (sm[i] < loT) {
        segs.push(cur)
        cur = null
      } else {
        cur.t1 = time[i]
        cur.v += sm[i]
        cur.n++
      }
    }
  }
  if (cur) segs.push(cur)
  // połącz odcinki przedzielone przerwą < 8 s (np. zakręt)
  const merged: typeof segs = []
  for (const sg of segs) {
    const last = merged[merged.length - 1]
    if (last && sg.t0 - last.t1 < 8) {
      last.t1 = sg.t1
      last.v += sg.v
      last.n += sg.n
    } else merged.push({ ...sg })
  }
  const reps = merged.filter((x) => x.t1 - x.t0 >= 20)
  if (reps.length < 2) return { reps: reps.length, repCv: 0, repRatio: fast / slow }
  const durs = reps.map((x) => x.t1 - x.t0)
  const mean = durs.reduce((a, b) => a + b, 0) / durs.length
  const sd = Math.sqrt(durs.reduce((a, b) => a + (b - mean) ** 2, 0) / durs.length)
  const repV = reps.reduce((a, b) => a + b.v, 0) / reps.reduce((a, b) => a + b.n, 0)
  // prędkość poza odcinkami
  let restV = 0
  let restN = 0
  for (let i = 0; i < sm.length; i++) {
    if (sm[i] <= 0.8) continue
    if (reps.some((r) => time[i] >= r.t0 && time[i] <= r.t1)) continue
    restV += sm[i]
    restN++
  }
  const ratio = restN ? repV / (restV / restN) : fast / slow
  return { reps: reps.length, repCv: mean > 0 ? sd / mean : 0, repRatio: ratio }
}

/** okrążenia (laps) z wyraźnie szybszym tempem, krótsze niż 2,5 km */
export function lapReps(laps: Lap[]): number {
  if (laps.length < 4) return 0
  const speeds = laps.map((l) => l.avgSpeed).filter((x) => x > 0).sort((a, b) => a - b)
  const med = speeds[Math.floor(speeds.length / 2)]
  const fast = laps.filter((l) => l.avgSpeed > med * 1.12 && l.distance < 2500)
  const slow = laps.filter((l) => l.avgSpeed < med * 0.95)
  return fast.length >= 3 && slow.length >= 2 ? fast.length : 0
}

/** podbiegi: wzrost ≥ 8 m, oddzielone zejściem ≥ 3 m */
export function countClimbs(altitude: number[]): number {
  const alt = smooth(altitude, 5)
  let count = 0
  let low = alt[0]
  let peak = -Infinity
  let climbing = false
  for (let i = 1; i < alt.length; i++) {
    if (!climbing) {
      if (alt[i] < low) low = alt[i]
      if (alt[i] - low >= 8) {
        count++
        climbing = true
        peak = alt[i]
      }
    } else {
      if (alt[i] > peak) peak = alt[i]
      if (peak - alt[i] >= 3) {
        climbing = false
        low = alt[i]
      }
    }
  }
  return count
}

function kmLabel(m: number): string {
  return `${(m / 1000).toFixed(1).replace('.', ',')} km`
}
function clock(sec: number): string {
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  return h ? `${h}:${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}` : `${m}:${String(s % 60).padStart(2, '0')}`
}
function fmtP(p: number): string {
  const s = Math.round(p)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}
