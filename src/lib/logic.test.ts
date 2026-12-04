import { describe, expect, it } from 'vitest'
import type { Run } from '../types'
import { detectReps, hardestMoments, kmSplits, seriesByDistance } from './analysis'
import { analyzeRun } from './analyze'
import { classify, contextFor } from './classify'
import { makeDemo, makeRun } from './demo'
import { bestEffort, runEfforts } from './efforts'
import { agoBetween, dur, pace, parseDur } from './format'
import { decodePolyline, encodePolyline } from './geo'
import { prsInRun, recordHistory } from './records'
import { formSeries, predictions, riegel, weekly } from './stats'
import { decodeOAuthParams } from './oauth'
import { isRun, parseDetail, parseStreams, parseSummary } from './strava'
import { LIMIT_15, LIMIT_DAY, nextAllowed, quarterStart } from './sync'
import { hrProfile, hrZones } from './zones'
import { advise } from './advice'

describe('best effort – okno przesuwne', () => {
  it('stałe tempo 4:00/km → 5 km w 20:00', () => {
    const time: number[] = []
    const dist: number[] = []
    for (let t = 0; t <= 1500; t++) {
      time.push(t)
      dist.push(t * (1000 / 240))
    }
    const e = bestEffort(dist, time, 5000)!
    expect(e.t).toBeCloseTo(1200, 0)
  })
  it('znajduje szybki odcinek w środku i interpoluje początek', () => {
    const time: number[] = []
    const dist: number[] = []
    let d = 0
    for (let t = 0; t <= 1200; t += 3) {
      time.push(t)
      dist.push(d)
      d += (t >= 300 && t < 600 ? 5 : 3) * 3 // 300 s po 5 m/s = 1500 m
    }
    const e = bestEffort(dist, time, 1000)!
    expect(e.t).toBeCloseTo(200, 0)
    expect(e.from).toBeGreaterThanOrEqual(900)
  })
  it('za krótki bieg → brak wyniku', () => {
    expect(bestEffort([0, 100, 200], [0, 30, 60], 400)).toBeNull()
  })
  it('bez strumieni bierze best_efforts Stravy, skok GPS odrzuca', () => {
    const run = { id: 1, distance: 5200, bestEfforts: [{ name: '5K', distance: 5000, elapsed: 1250 }, { name: '400m', distance: 400, elapsed: 20 }] } as unknown as Run
    const e = runEfforts(run, null)
    expect(e['5k']?.t).toBe(1250)
    expect(e['400']).toBeUndefined() // 20 m/s – niemożliwe
    expect(e['10k']).toBeUndefined()
  })
})

describe('parsowanie odpowiedzi Stravy', () => {
  const summary = {
    id: 123, name: 'Bieg poranny', type: 'Run', sport_type: 'Run', start_date: '2026-11-02T06:10:00Z', start_date_local: '2026-11-02T07:10:00Z',
    distance: 10234.5, moving_time: 2950, elapsed_time: 3010, total_elevation_gain: 42, average_heartrate: 151.3, max_heartrate: 178,
    average_speed: 3.47, average_cadence: 84.5, trainer: false, workout_type: 0, map: { summary_polyline: '_p~iF~ps|U_ulLnnqC' },
  }
  it('lista aktywności → bieg', () => {
    const r = parseSummary(summary)
    expect(r).toMatchObject({ id: 123, date: '2026-11-02', local: '2026-11-02T07:10:00', distance: 10234.5, moving: 3010 - 60, avgHr: 151.3, cadence: 169, trainer: false })
    expect(r.start).toBe(Date.parse('2026-11-02T06:10:00Z'))
    expect(isRun(summary)).toBe(true)
    expect(isRun({ sport_type: 'Ride', type: 'Ride' })).toBe(false)
    expect(isRun({ sport_type: 'TrailRun' })).toBe(true)
  })
  it('szczegóły: splity, okrążenia, best_efforts', () => {
    const r = parseDetail({
      ...summary,
      splits_metric: [{ split: 1, distance: 1001.2, elapsed_time: 290, moving_time: 288, elevation_difference: -3.2, average_heartrate: 148 }],
      laps: [{ name: 'Lap 1', distance: 1000, elapsed_time: 240, moving_time: 240, average_speed: 4.17, average_heartrate: 170 }],
      best_efforts: [{ name: '5K', distance: 5000, elapsed_time: 1400 }],
    })
    expect(r.hasDetail).toBe(true)
    expect(r.stravaSplits![0]).toMatchObject({ km: 1, time: 290, elevLoss: 3.2, hr: 148 })
    expect(r.stravaSplits![0].pace).toBeCloseTo(289.65, 1)
    expect(r.laps![0]).toMatchObject({ distance: 1000, avgHr: 170 })
    expect(r.bestEfforts![0]).toEqual({ name: '5K', distance: 5000, elapsed: 1400 })
  })
  it('strumienie key_by_type i tablica; kadencja ×2; brak GPS', () => {
    const obj = parseStreams(5, {
      time: { data: [0, 1, 2] }, distance: { data: [0, 3.33, 6.71] }, heartrate: { data: [120, 121, 123] },
      latlng: { data: [[52.1, 21.1], [52.10001, 21.10001], [52.10002, 21.10003]] }, cadence: { data: [85, 86, 86] }, velocity_smooth: { data: [0, 3.333, 3.38] },
    })!
    expect(obj.distance).toEqual([0, 3.3, 6.7])
    expect(obj.cadence).toEqual([170, 172, 172])
    expect(obj.latlng).toHaveLength(3)
    const arr = parseStreams(6, [{ type: 'time', data: [0, 1] }, { type: 'distance', data: [0, 3] }, { type: 'latlng', data: [[0, 0], [0, 0]] }])!
    expect(arr.distance).toEqual([0, 3])
    expect(arr.latlng).toBeUndefined()
    expect(parseStreams(7, {})).toBeNull()
  })
  it('polilinia', () => {
    expect(decodePolyline('_p~iF~ps|U_ulLnnqC_mqNvxq`@')).toEqual([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]])
    expect(encodePolyline([[38.5, -120.2], [40.7, -120.95], [43.252, -126.453]])).toBe('_p~iF~ps|U_ulLnnqC_mqNvxq`@')
  })
  it('kod OAuth z przekierowania (query przed #)', () => {
    expect(decodeOAuthParams('?state=runner&code=abc123&scope=read,activity:read_all')).toEqual({ code: 'abc123', scope: 'read,activity:read_all', error: undefined })
    expect(decodeOAuthParams('?state=runner&error=access_denied')).toEqual({ code: undefined, scope: undefined, error: 'access_denied' })
    expect(decodeOAuthParams('')).toBeNull()
  })
})

describe('limity zapytań', () => {
  it('90 w kwadransie → czekaj do następnego', () => {
    const now = Date.parse('2026-12-03T10:07:00Z')
    const log = Array.from({ length: LIMIT_15 }, (_, i) => now - i * 1000)
    expect(nextAllowed(log, now)).toBe(quarterStart(now) + 15 * 60_000 + 5_000)
    expect(nextAllowed(log.slice(1), now)).toBe(0)
  })
  it('dzienny limit → jutro', () => {
    const now = Date.parse('2026-12-03T22:00:00Z')
    const log = Array.from({ length: LIMIT_DAY }, (_, i) => now - 3600e3 - i * 10_000)
    expect(nextAllowed(log, now)).toBeGreaterThan(Date.parse('2026-12-04T00:00:00Z'))
  })
})

describe('analiza strumieni', () => {
  const { run, streams } = makeRun(1, '2026-10-01', 8, 'x', [{ m: 3000, v: 3.3 }, { m: 2000, v: 4.2 }], { seed: 1, vt: 3.9, hilly: true })
  it('odcinki km: pełne kilometry, tempo, tętno, przewyższenia', () => {
    const sp = kmSplits(streams)
    expect(sp).toHaveLength(5)
    expect(sp[0].dist).toBe(1000)
    expect(sp.reduce((a, b) => a + b.time, 0)).toBeCloseTo(streams.time[streams.time.length - 1], -1)
    expect(sp[4].pace).toBeLessThan(sp[0].pace)
    expect(sp[0].hr).toBeGreaterThan(100)
    expect(sp.some((s) => s.elevGain > 5)).toBe(true)
  })
  it('wykresy po dystansie', () => {
    const pts = seriesByDistance(streams, 100)
    expect(pts.length).toBeGreaterThan(90)
    expect(pts[pts.length - 1].x).toBeCloseTo(4.975, 1)
    expect(pts[10].pace).toBeGreaterThan(200)
  })
  it('najtrudniejsze momenty: podbieg, tętno, spadek tempa', () => {
    const m = hardestMoments(streams, kmSplits(streams))
    const kinds = m.map((x) => x.kind)
    expect(kinds).toContain('climb')
    expect(kinds).toContain('hr')
    const hr = m.find((x) => x.kind === 'hr')!
    expect(hr.atKm!).toBeGreaterThan(3) // najwyższe tętno w szybkiej części
  })
  it('wykrywa interwały w prędkości, a równy bieg nie', () => {
    const iv = makeRun(2, '2026-10-01', 8, 'x', [{ m: 2000, v: 3 }, ...Array.from({ length: 6 }, () => [{ m: 800, v: 4.6 }, { m: 400, v: 2.4 }]).flat(), { m: 1500, v: 3 }], { seed: 2, vt: 3.9 })
    const r = detectReps(iv.streams.time, iv.streams.velocity!)
    expect(r.reps).toBe(6)
    expect(r.repRatio).toBeGreaterThan(1.3)
    const easy = makeRun(3, '2026-10-01', 8, 'x', [{ m: 8000, v: 3 }], { seed: 3, vt: 3.9 })
    expect(detectReps(easy.streams.time, easy.streams.velocity!).reps).toBeLessThan(2)
  })
})

describe('klasyfikacja biegów (dane przykładowe)', () => {
  const demo = makeDemo('2026-12-03').map(({ run, streams }) => analyzeRun(run, streams))
  const hr = hrProfile({ max: 194, rest: 50 }, demo)
  const typeOf = (r: Run) => classify(r, contextFor(r, demo, hr)).type
  it('rozpoznaje typy', () => {
    const counts: Record<string, number> = {}
    for (const r of demo) counts[typeOf(r)] = (counts[typeOf(r)] ?? 0) + 1
    const parkrun = demo.find((r) => r.name === 'Parkrun')!
    expect(typeOf(parkrun)).toBe('race')
    expect(typeOf(demo.find((r) => r.trainer)!)).toBe('treadmill')
    // czwartki: interwały 5×1 km
    const thursdays = demo.filter((r) => new Date(r.date + 'T12:00').getDay() === 4)
    expect(typeOf(thursdays[0])).toBe('intervals')
    expect(typeOf(thursdays[3])).toBe('fartlek')
    expect(['threshold', 'tempo']).toContain(typeOf(thursdays[1]))
    expect(['threshold', 'tempo']).toContain(typeOf(thursdays[2]))
    // niedziele – długie
    const sundays = demo.filter((r) => new Date(r.date + 'T12:00').getDay() === 0)
    expect(sundays.slice(-6).every((r) => typeOf(r) === 'long')).toBe(true)
    // wtorki – rozbieganie
    const tuesdays = demo.filter((r) => new Date(r.date + 'T12:00').getDay() === 2)
    expect(tuesdays.filter((r) => typeOf(r) === 'easy').length).toBeGreaterThan(tuesdays.length * 0.7)
    expect(counts.hills).toBeGreaterThan(0)
  })
  it('podbiegi bez nazwy też rozpoznane po profilu', () => {
    const h = demo.find((r) => r.name === 'Podbiegi')!
    expect(typeOf({ ...h, name: 'Bieg wieczorny' })).toBe('hills')
  })
  it('bez tętna – po tempie względem typowego', () => {
    const fast = demo.find((r) => r.name === 'Parkrun')!
    const noHr = { ...demo.filter((r) => new Date(r.date + 'T12:00').getDay() === 2).slice(-1)[0], avgHr: undefined, name: 'Bieg' }
    expect(classify({ ...fast, avgHr: undefined, workoutType: 0, name: 'Bieg', features: undefined }, contextFor(fast, demo, hr)).type).toBe('threshold')
    expect(['easy', 'long', 'recovery']).toContain(classify({ ...noHr, features: undefined }, contextFor(noHr, demo, hr)).type)
  })
})

describe('rekordy i prognozy', () => {
  const demo = makeDemo('2026-12-03').map(({ run, streams }) => analyzeRun(run, streams))
  const hist = recordHistory(demo)
  it('historia rekordów rośnie w czasie, z poprzednim wynikiem', () => {
    const h5 = hist['5k']
    expect(h5.length).toBeGreaterThan(1)
    for (let i = 1; i < h5.length; i++) {
      expect(h5[i].value).toBeLessThan(h5[i - 1].value)
      expect(h5[i].prev!.value).toBe(h5[i - 1].value)
    }
    const last = h5[h5.length - 1]
    expect(prsInRun(hist, last.runId).some((p) => p.key === '5k')).toBe(true)
    expect(hist.longest[hist.longest.length - 1].value).toBeGreaterThan(19000)
  })
  it('Riegel: 5 km 20:00 → 10 km ≈ 41:42', () => {
    expect(dur(riegel(1200, 5000, 10000))).toBe('41:42')
  })
  it('prognozy z ostatnich miesięcy', () => {
    const p = predictions(demo, Date.parse('2026-12-03T12:00:00'))
    const p10 = p.find((x) => x.key === '10k')!
    const p5 = p.find((x) => x.key === '5k')!
    expect(p10.t).toBeGreaterThan(p5.t * 2)
    expect(p.find((x) => x.key === 'marathon')!.t).toBeGreaterThan(p10.t * 4)
  })
  it('tygodnie, forma, porady', () => {
    const w = weekly(demo, 8, '2026-12-03')
    expect(w).toHaveLength(8)
    expect(w[6].km).toBeGreaterThan(20)
    const f = formSeries(demo, 60, '2026-12-03')
    expect(f).toHaveLength(60)
    expect(f[59].fitness).toBeGreaterThan(10)
    const hr = hrProfile({ max: 194, rest: 50 }, demo)
    const a = advise(demo, hr, '2026-12-03')
    expect(a.tips.length).toBeGreaterThan(0)
    expect(a.next?.text).toMatch(/\/km/)
  })
})

describe('strefy i format', () => {
  it('Karvonen 194/50: Z2 = 136–151', () => {
    const z = hrZones({ max: 194, rest: 50, source: 'ustawione' })
    expect([z[1].lo, z[1].hi]).toEqual([136, 151])
  })
  it('HRmax z wieku (Tanaka), gdy brak biegów', () => {
    expect(hrProfile({ age: 20 }, []).max).toBe(194)
  })
  it('formaty', () => {
    expect(dur(3725)).toBe('1:02:05')
    expect(pace(275.4)).toBe('4:35')
    expect(parseDur('19:00')).toBe(1140)
    expect(parseDur('1:35:00')).toBe(5700)
    expect(agoBetween('2026-01-15', '2026-11-15')).toBe('10 mies. wcześniej')
  })
})

describe('porównanie dwóch biegów', () => {
  it('zysk czasu kilometr po kilometrze', async () => {
    const { compareRuns } = await import('./compare')
    const mk = (paces: number[]) => paces.map((p, i) => ({ km: i + 1, dist: 1000, time: p, pace: p, elevGain: 0, elevLoss: 0 }))
    const a = { avgHr: 160, avgSpeed: 3.5, elevGain: 10 } as Run
    const b = { avgHr: 155, avgSpeed: 3.6, elevGain: 12 } as Run
    const { rows, summary } = compareRuns(a, b, mk([300, 300, 300, 300, 300]), mk([300, 295, 290, 280, 302]))
    expect(rows.map((r) => r.diff)).toEqual([0, -5, -10, -20, 2])
    expect(summary[0]).toBe('Na wspólnych 5 km bieg B był szybszy o 33 s (6,6 s/km).')
    expect(summary[1]).toBe('B zyskał najwięcej na 4. km (20 s), 3. km (10 s), 2. km (5 s).')
    expect(summary.join(' ')).toMatch(/drugiej połowie/)
    expect(summary.join(' ')).toMatch(/więcej o \d+%/)
  })
})
