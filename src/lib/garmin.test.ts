import { zipSync } from 'fflate'
import { describe, expect, it } from 'vitest'
import { fitFromDownload, fitLaps, fitToStreams, parseFit } from './fit'
import { isGarminRun, parseGarminActivity, parseToken } from './garmin'

/* ── mały koder FIT do testów ── */
type F = [num: number, size: number, base: number, value: number]
class FitWriter {
  parts: number[] = []
  def(local: number, global: number, fields: F[]) {
    this.parts.push(0x40 | local, 0, 0, global & 0xff, global >> 8, fields.length)
    for (const [num, size, base] of fields) this.parts.push(num, size, base)
  }
  data(local: number, fields: F[], compressedOffset?: number) {
    this.parts.push(compressedOffset !== undefined ? 0x80 | (local << 5) | compressedOffset : local)
    for (const [, size, , value] of fields) {
      const dv = new DataView(new ArrayBuffer(size))
      if (size === 1) dv.setUint8(0, value)
      else if (size === 2) dv.setUint16(0, value, true)
      else dv.setInt32(0, value, true)
      this.parts.push(...new Uint8Array(dv.buffer))
    }
  }
  build(): Uint8Array {
    const body = new Uint8Array(this.parts)
    const out = new Uint8Array(14 + body.length + 2)
    const dv = new DataView(out.buffer)
    out[0] = 14
    out[1] = 0x20
    dv.setUint16(2, 2100, true)
    dv.setUint32(4, body.length, true)
    out.set([0x2e, 0x46, 0x49, 0x54], 8) // ".FIT"
    out.set(body, 14)
    return out
  }
}

const T0 = 1100000000 // czas FIT
const semi = (deg: number) => Math.round((deg / 180) * 2 ** 31)

function makeFit(): Uint8Array {
  const w = new FitWriter()
  // rekord: timestamp, lat, lng, distance(×100), hr, enhanced_altitude(+500)×5, enhanced_speed×1000, cadence
  const recFields = (i: number): F[] => [
    [253, 4, 0x86, T0 + i],
    [0, 4, 0x85, semi(52.2 + i * 0.0001)],
    [1, 4, 0x85, semi(21.0)],
    [5, 4, 0x86, i * 300],
    [3, 1, 0x02, 140 + (i % 10)],
    [78, 4, 0x86, (100 + i * 0.1 + 500) * 5],
    [73, 4, 0x86, 3000],
    [4, 1, 0x02, 85],
  ]
  w.def(0, 20, recFields(0))
  for (let i = 0; i < 400; i++) w.data(0, recFields(i))
  // rekord ze skompresowanym czasem (bez pola 253)
  const noTs = recFields(400).slice(1)
  w.def(1, 20, noTs)
  w.data(1, noTs, (T0 + 400) & 0x1f)
  // okrążenie: start, elapsed×1000, timer×1000, distance×100, avg hr, max hr, avg speed×1000
  const lap: F[] = [
    [2, 4, 0x86, T0],
    [7, 4, 0x86, 400000],
    [8, 4, 0x86, 400000],
    [9, 4, 0x86, 120000],
    [15, 1, 0x02, 145],
    [16, 1, 0x02, 149],
    [13, 2, 0x84, 3000],
  ]
  w.def(2, 19, lap)
  w.data(2, lap)
  w.data(2, lap)
  return w.build()
}

describe('pliki FIT z Garmina', () => {
  it('czyta rekordy, okrążenia i skompresowany czas', () => {
    const fit = parseFit(makeFit())
    expect(fit.records).toHaveLength(401)
    const r = fit.records[10]
    expect(r.t).toBe(T0 + 10)
    expect(r.lat).toBeCloseTo(52.201, 4)
    expect(r.lng).toBeCloseTo(21.0, 5)
    expect(r.dist).toBe(30)
    expect(r.hr).toBe(140)
    expect(r.alt).toBeCloseTo(101, 1)
    expect(r.speed).toBe(3)
    expect(r.cad).toBe(85)
    expect(fit.records[400].t).toBe(T0 + 400)
    expect(fit.laps).toHaveLength(2)
    expect(fitLaps(fit)[0]).toMatchObject({ distance: 1200, elapsed: 400, avgHr: 145, avgSpeed: 3 })
  })
  it('strumienie: czas od startu, kadencja ×2, dystans narastający', () => {
    const s = fitToStreams(7, parseFit(makeFit()))!
    expect(s.time[0]).toBe(0)
    expect(s.time[400]).toBe(400)
    expect(s.distance![400]).toBe(1200)
    expect(s.cadence![0]).toBe(170)
    expect(s.latlng![5]).toEqual([52.2005, 21])
    expect(s.heartrate).toHaveLength(401)
  })
  it('rozpakowuje ZIP z Garmina', () => {
    const zip = zipSync({ '123_ACTIVITY.fit': makeFit() })
    expect(fitFromDownload(zip).records).toHaveLength(401)
    expect(() => fitFromDownload(zipSync({ 'a.txt': new Uint8Array([1]) }))).toThrow(/FIT/)
  })
})

describe('odpowiedzi Garmin Connect', () => {
  const act = {
    activityId: 21234567890,
    activityName: 'Warszawa Bieganie',
    startTimeLocal: '2026-11-02 07:10:00',
    startTimeGMT: '2026-11-02 06:10:00',
    activityType: { typeKey: 'running' },
    eventType: { typeKey: 'race' },
    distance: 10012.5,
    duration: 2950.4,
    movingDuration: 2930,
    elapsedDuration: 3010,
    elevationGain: 42,
    averageHR: 151,
    maxHR: 178,
    averageSpeed: 3.39,
    averageRunningCadenceInStepsPerMinute: 171.4,
  }
  it('wyszukiwanie aktywności → bieg', () => {
    const r = parseGarminActivity(act)
    expect(r).toMatchObject({ id: 21234567890, name: 'Warszawa Bieganie', date: '2026-11-02', local: '2026-11-02T07:10:00', distance: 10012.5, moving: 2930, elapsed: 3010, avgHr: 151, cadence: 171, workoutType: 1, trainer: false })
    expect(r.start).toBe(Date.parse('2026-11-02T06:10:00Z'))
  })
  it('rodzaje: bieg, bieżnia, trail; rower odpada', () => {
    expect(isGarminRun(act)).toBe(true)
    expect(isGarminRun({ activityType: { typeKey: 'trail_running' } })).toBe(true)
    expect(isGarminRun({ activityType: { typeKey: 'cycling' } })).toBe(false)
    expect(parseGarminActivity({ ...act, activityType: { typeKey: 'treadmill_running' } }).trainer).toBe(true)
  })
  it('szczegóły z summaryDTO', () => {
    const r = parseGarminActivity({ activityId: 5, activityName: 'x', activityTypeDTO: { typeKey: 'running' }, summaryDTO: { startTimeLocal: '2026-10-01T18:00:00.0', startTimeGMT: '2026-10-01T16:00:00.0', distance: 5000, duration: 1500, averageHR: 160 } })
    expect(r).toMatchObject({ id: 5, date: '2026-10-01', distance: 5000, moving: 1500, avgHr: 160 })
  })
  it('token: zwykły tekst JWT (jak w oficjalnym kliencie) i JSON', () => {
    const exp = Math.floor(Date.now() / 1000) + 3600
    const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_')
    const jwt = `${b64({ alg: 'RS256' })}.${b64({ exp, sub: 'x' })}.podpis`
    const t = parseToken(jwt + '\n')
    expect(t.token).toBe(jwt)
    expect(t.expiresAt).toBe(exp * 1000)
    expect(parseToken(JSON.stringify({ access_token: 'abc', expires_in: 86400 })).token).toBe('abc')
    expect(parseToken({ accessToken: 'x' }).token).toBe('x')
    expect(parseToken('abc.def').expiresAt - Date.now()).toBeLessThanOrEqual(23 * 3600e3 + 1000)
    expect(() => parseToken('')).toThrow()
  })
})
