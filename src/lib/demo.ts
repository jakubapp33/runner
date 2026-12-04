import { db } from '../db/db'
import type { Lap, Run, Streams } from '../types'
import { analyzeRun, reclassifyAll } from './analyze'
import { addDays, isoDate } from './format'
import { encodePolyline, thin } from './geo'

/** przykładowe biegi (do obejrzenia aplikacji przed połączeniem z Garminem i do testów) */

function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

interface Seg {
  m: number // metry
  v: number // m/s
  lap?: boolean
}

const CENTER: [number, number] = [52.2118, 20.9935]
const HR_MAX = 194
const HR_REST = 50

function route(d: number, hilly: boolean): [number, number] {
  // pętla ~2,4 km z lekkim „falowaniem”, żeby wyglądała jak prawdziwa trasa
  const L = hilly ? 1600 : 2400
  const a = (d / L) * 2 * Math.PI
  const rx = (L / (2 * Math.PI)) * 1.25
  const ry = (L / (2 * Math.PI)) * 0.8
  const x = rx * Math.cos(a) + 25 * Math.sin(3 * a)
  const y = ry * Math.sin(a) + 18 * Math.cos(5 * a)
  return [CENTER[0] + y / 111320, CENTER[1] + x / (111320 * Math.cos((CENTER[0] * Math.PI) / 180))]
}

function altitude(d: number, hilly: boolean): number {
  if (hilly) return 110 + 14 * Math.sin((2 * Math.PI * d) / 400) + 4 * Math.sin((2 * Math.PI * d) / 1600)
  return 104 + 5 * Math.sin((2 * Math.PI * d) / 900) + 3 * Math.sin((2 * Math.PI * d) / 2400)
}

export function makeRun(id: number, date: string, hour: number, name: string, segs: Seg[], opts: { treadmill?: boolean; hilly?: boolean; workoutType?: number; seed: number; vt: number }): { run: Run; streams: Streams } {
  const rnd = rng(opts.seed)
  const dt = 2
  const time: number[] = []
  const dist: number[] = []
  const hr: number[] = []
  const alt: number[] = []
  const vel: number[] = []
  const cad: number[] = []
  const latlng: [number, number][] = []
  const laps: Lap[] = []
  let t = 0
  let d = 0
  let h = 95
  let lapStart = { t: 0, d: 0, hr: 0, n: 0 }
  time.push(0)
  dist.push(0)
  hr.push(Math.round(h))
  vel.push(0)
  cad.push(0)
  if (!opts.treadmill) {
    alt.push(Math.round(altitude(0, !!opts.hilly) * 10) / 10)
    latlng.push(route(0, !!opts.hilly).map((x) => Math.round(x * 1e5) / 1e5) as [number, number])
  }
  for (const sg of segs) {
    const end = d + sg.m
    while (d < end) {
      const grade = opts.hilly ? (altitude(d + 5, true) - altitude(d - 5, true)) / 10 : 0
      const v = Math.max(1.2, sg.v * (1 + (rnd() - 0.5) * 0.06) * (1 - grade * 2.5))
      d = Math.min(end, d + v * dt)
      t += dt
      // tętno goni wysiłek (bezwładność ~25 s) + lekki dryf w czasie
      const effort = Math.min(1.05, (v / opts.vt) * (1 + grade * 3)) ** 2.2
      const target = HR_REST + (HR_MAX - HR_REST) * (0.38 + 0.5 * effort) + t / 600
      h += (target - h) * (dt / 25)
      time.push(t)
      dist.push(Math.round(d * 10) / 10)
      hr.push(Math.round(Math.min(HR_MAX, h + (rnd() - 0.5) * 2)))
      vel.push(Math.round(v * 100) / 100)
      cad.push(Math.round(150 + v * 9 + (rnd() - 0.5) * 3))
      if (!opts.treadmill) {
        alt.push(Math.round(altitude(d, !!opts.hilly) * 10) / 10)
        latlng.push(route(d, !!opts.hilly).map((x) => Math.round(x * 1e5) / 1e5) as [number, number])
      }
      lapStart.hr += h
      lapStart.n++
    }
    if (sg.lap) {
      laps.push({ distance: d - lapStart.d, elapsed: t - lapStart.t, moving: t - lapStart.t, avgSpeed: (d - lapStart.d) / (t - lapStart.t), avgHr: Math.round(lapStart.hr / lapStart.n) })
      lapStart = { t, d, hr: 0, n: 0 }
    }
  }
  let gain = 0
  for (let i = 1; i < alt.length; i++) if (alt[i] > alt[i - 1]) gain += alt[i] - alt[i - 1]
  const avgHr = hr.reduce((a, b) => a + b, 0) / hr.length
  const run: Run = {
    id,
    name,
    sport: 'Run',
    start: new Date(`${date}T${String(hour).padStart(2, '0')}:10:00`).getTime(),
    local: `${date}T${String(hour).padStart(2, '0')}:10:00`,
    date,
    distance: Math.round(d),
    moving: t,
    elapsed: t,
    elevGain: Math.round(gain * 0.6),
    avgHr: Math.round(avgHr * 10) / 10,
    maxHr: Math.max(...hr),
    avgSpeed: d / t,
    cadence: Math.round(cad.reduce((a, b) => a + b, 0) / cad.length),
    trainer: !!opts.treadmill,
    workoutType: opts.workoutType,
    polyline: opts.treadmill ? undefined : encodePolyline(thin(latlng, 200)),
    hasDetail: true,
    laps: laps.length > 1 ? laps : undefined,
    hasStreams: true,
    demo: true,
  }
  const streams: Streams = {
    id,
    time,
    distance: dist,
    heartrate: hr,
    velocity: vel,
    cadence: cad,
    altitude: opts.treadmill ? undefined : alt,
    latlng: opts.treadmill ? undefined : latlng,
  }
  return { run, streams }
}

/** ~26 tygodni treningu z postępem formy */
export function makeDemo(today = isoDate()): { run: Run; streams: Streams }[] {
  const out: { run: Run; streams: Streams }[] = []
  const weeks = 27
  const startMonday = addDays(today, -(weeks - 1) * 7 - ((new Date(today + 'T12:00:00').getDay() + 6) % 7))
  let id = 9_000_000_001
  for (let w = 0; w < weeks; w++) {
    const fit = 1 + (w / weeks) * 0.08 // forma rośnie o ~8%
    const vt = 3.75 * fit // prędkość progowa m/s (~4:27 /km → ~4:07)
    const easy = vt * 0.78
    const mon = addDays(startMonday, w * 7)
    const day = (n: number) => addDays(mon, n)
    const seed = w * 7 + 3
    if (day(1) > today) break
    // wtorek – rozbieganie
    out.push(makeRun(id++, day(1), 18, 'Bieg wieczorny', [{ m: 7000 + (w % 3) * 1000, v: easy }], { seed: seed + 1, vt }))
    // czwartek – akcent
    const kind = w % 5
    const wu: Seg = { m: 2000, v: easy, lap: true }
    const cd: Seg = { m: 1500, v: easy * 0.95, lap: true }
    let segs: Seg[]
    let name = 'Bieg wieczorny'
    let hilly = false
    if (kind === 0) {
      segs = [wu]
      for (let i = 0; i < 5; i++) segs.push({ m: 1000, v: vt * 1.12, lap: true }, { m: 400, v: easy * 0.75, lap: true })
      segs.push(cd)
    } else if (kind === 1) segs = [wu, { m: 6000, v: vt * 0.88 }, cd]
    else if (kind === 2) segs = [wu, { m: 3000, v: vt }, { m: 400, v: easy * 0.8 }, { m: 3000, v: vt }, cd]
    else if (kind === 3) {
      segs = [wu]
      const ls = [300, 800, 200, 600, 400, 1000, 250]
      for (const l of ls) segs.push({ m: l, v: vt * 1.13 }, { m: 300 + (l % 3) * 100, v: easy * 0.9 })
      segs.push(cd)
    } else {
      segs = [wu, { m: 6000, v: easy * 1.02 }, cd]
      hilly = true
      name = 'Podbiegi'
    }
    if (day(3) <= today) out.push(makeRun(id++, day(3), 18, name, segs, { seed: seed + 2, vt, hilly }))
    // sobota – bieżnia co 4 tyg., zawody w tyg. 12 i 24, inaczej luźno
    if (day(5) <= today) {
      if (w === 12) out.push(makeRun(id++, day(5), 9, 'Parkrun', [{ m: 1200, v: easy }, { m: 5000, v: vt * 1.06 }], { seed: seed + 3, vt, workoutType: 1 }))
      else if (w === 24) out.push(makeRun(id++, day(5), 10, 'Bieg Niepodległości 10 km', [{ m: 10000, v: vt * 1.01 }], { seed: seed + 3, vt, workoutType: 1 }))
      else if (w % 4 === 2) out.push(makeRun(id++, day(5), 8, 'Bieżnia', [{ m: 6000, v: easy }], { seed: seed + 3, vt, treadmill: true }))
      else out.push(makeRun(id++, day(5), 8, 'Bieg poranny', [{ m: 4000 + (w % 2) * 1000, v: easy * 0.88 }], { seed: seed + 3, vt }))
    }
    // niedziela – długie wybieganie
    if (day(6) <= today) out.push(makeRun(id++, day(6), 9, 'Bieg poranny', [{ m: 12000 + Math.min(8000, w * 350), v: easy * 0.98 }], { seed: seed + 4, vt }))
  }
  return out
}

export async function loadDemo() {
  const all = makeDemo()
  await db.transaction('rw', db.runs, db.streams, async () => {
    for (const { run, streams } of all) {
      await db.streams.put(streams)
      await db.runs.put(analyzeRun(run, streams))
    }
  })
  await reclassifyAll()
}

export async function clearDemo() {
  const ids = await db.runs.filter((r) => r.demo === true).primaryKeys()
  await db.runs.bulkDelete(ids)
  await db.streams.bulkDelete(ids)
}
