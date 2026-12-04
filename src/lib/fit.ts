import { unzipSync } from 'fflate'
import type { Lap, Streams } from '../types'

/**
 * Minimalny czytnik plików FIT (format Garmina) – tylko to, czego potrzebuje Runner:
 * rekordy (record, 20), okrążenia (lap, 19) i sesja (session, 18).
 */

export interface FitRecord {
  t: number // s od 1989-12-31 (czas FIT)
  lat?: number
  lng?: number
  dist?: number // m
  hr?: number
  alt?: number // m
  speed?: number // m/s
  cad?: number // kroki jednej nogi / min
}

export interface FitLap {
  start?: number
  elapsed?: number
  timer?: number
  distance?: number
  avgHr?: number
  maxHr?: number
  avgSpeed?: number
  ascent?: number
}

export interface FitData {
  records: FitRecord[]
  laps: FitLap[]
  session?: { sport?: number; subSport?: number; start?: number; distance?: number; elapsed?: number; timer?: number; ascent?: number; avgHr?: number; maxHr?: number }
}

const FIT_EPOCH = Date.UTC(1989, 11, 31) / 1000

interface FieldDef {
  num: number
  size: number
  base: number
}
interface Def {
  global: number
  little: boolean
  fields: FieldDef[]
  devSize: number
}

/** surowa wartość pola; null = „brak” wg FIT (same 0xFF…) */
function readField(dv: DataView, off: number, f: FieldDef, little: boolean): number | null {
  const t = f.base & 0x1f
  const one = (o: number): number | null => {
    switch (t) {
      case 0x00: // enum
      case 0x02: {
        const v = dv.getUint8(o)
        return v === 0xff ? null : v
      }
      case 0x01: {
        const v = dv.getInt8(o)
        return v === 0x7f ? null : v
      }
      case 0x0a: {
        const v = dv.getUint8(o)
        return v === 0x00 ? null : v
      }
      case 0x03: {
        const v = dv.getInt16(o, little)
        return v === 0x7fff ? null : v
      }
      case 0x04: {
        const v = dv.getUint16(o, little)
        return v === 0xffff ? null : v
      }
      case 0x0b: {
        const v = dv.getUint16(o, little)
        return v === 0 ? null : v
      }
      case 0x05: {
        const v = dv.getInt32(o, little)
        return v === 0x7fffffff ? null : v
      }
      case 0x06: {
        const v = dv.getUint32(o, little)
        return v === 0xffffffff ? null : v
      }
      case 0x0c: {
        const v = dv.getUint32(o, little)
        return v === 0 ? null : v
      }
      case 0x08: {
        const v = dv.getFloat32(o, little)
        return isFinite(v) ? v : null
      }
      default:
        return null
    }
  }
  const sizes: Record<number, number> = { 0: 1, 1: 1, 2: 1, 10: 1, 3: 2, 4: 2, 11: 2, 5: 4, 6: 4, 12: 4, 8: 4 }
  const s = sizes[t]
  if (!s || f.size < s) return null
  return one(off)
}

export function parseFit(buf: ArrayBuffer | Uint8Array): FitData {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const headerSize = dv.getUint8(0)
  if (String.fromCharCode(...bytes.slice(8, 12)) !== '.FIT') throw new Error('To nie jest plik FIT')
  const dataSize = dv.getUint32(4, true)
  const end = Math.min(bytes.length, headerSize + dataSize)
  const defs = new Map<number, Def>()
  const out: FitData = { records: [], laps: [] }
  let off = headerSize
  let lastTs = 0
  while (off < end) {
    const h = dv.getUint8(off++)
    if (h & 0x80) {
      // skompresowany nagłówek z przesunięciem czasu
      const local = (h >> 5) & 0x03
      const offset = h & 0x1f
      const def = defs.get(local)
      if (!def) throw new Error('Uszkodzony plik FIT')
      let ts = (lastTs & ~0x1f) + offset
      if (offset < (lastTs & 0x1f)) ts += 0x20
      lastTs = ts
      off = readData(dv, off, def, out, ts)
      continue
    }
    const local = h & 0x0f
    if (h & 0x40) {
      // definicja
      const hasDev = (h & 0x20) !== 0
      off++ // reserved
      const little = dv.getUint8(off++) === 0
      const global = dv.getUint16(off, little)
      off += 2
      const n = dv.getUint8(off++)
      const fields: FieldDef[] = []
      for (let i = 0; i < n; i++) {
        fields.push({ num: dv.getUint8(off), size: dv.getUint8(off + 1), base: dv.getUint8(off + 2) })
        off += 3
      }
      let devSize = 0
      if (hasDev) {
        const nd = dv.getUint8(off++)
        for (let i = 0; i < nd; i++) {
          devSize += dv.getUint8(off + 1)
          off += 3
        }
      }
      defs.set(local, { global, little, fields, devSize })
    } else {
      const def = defs.get(local)
      if (!def) throw new Error('Uszkodzony plik FIT')
      off = readData(dv, off, def, out, null, (ts) => (lastTs = ts))
    }
  }
  return out
}

function readData(dv: DataView, off: number, def: Def, out: FitData, ts: number | null, setTs?: (t: number) => void): number {
  const v: Record<number, number | null> = {}
  for (const f of def.fields) {
    v[f.num] = readField(dv, off, f, def.little)
    off += f.size
  }
  off += def.devSize
  if (v[253] != null) {
    ts = v[253]!
    setTs?.(ts)
  }
  const g = def.global
  if (g === 20 && ts != null) {
    const r: FitRecord = { t: ts }
    if (v[0] != null && v[1] != null) {
      r.lat = (v[0]! * 180) / 2 ** 31
      r.lng = (v[1]! * 180) / 2 ** 31
    }
    if (v[5] != null) r.dist = v[5]! / 100
    if (v[3] != null) r.hr = v[3]!
    if (v[78] != null) r.alt = v[78]! / 5 - 500
    else if (v[2] != null) r.alt = v[2]! / 5 - 500
    if (v[73] != null) r.speed = v[73]! / 1000
    else if (v[6] != null) r.speed = v[6]! / 1000
    if (v[4] != null) r.cad = v[4]!
    out.records.push(r)
  } else if (g === 19) {
    out.laps.push({
      start: v[2] ?? undefined,
      elapsed: v[7] != null ? v[7]! / 1000 : undefined,
      timer: v[8] != null ? v[8]! / 1000 : undefined,
      distance: v[9] != null ? v[9]! / 100 : undefined,
      avgHr: v[15] ?? undefined,
      maxHr: v[16] ?? undefined,
      avgSpeed: v[110] != null ? v[110]! / 1000 : v[13] != null ? v[13]! / 1000 : undefined,
      ascent: v[21] ?? undefined,
    })
  } else if (g === 18) {
    out.session = {
      sport: v[5] ?? undefined,
      subSport: v[6] ?? undefined,
      start: v[2] ?? undefined,
      distance: v[9] != null ? v[9]! / 100 : undefined,
      elapsed: v[7] != null ? v[7]! / 1000 : undefined,
      timer: v[8] != null ? v[8]! / 1000 : undefined,
      ascent: v[22] ?? undefined,
      avgHr: v[16] ?? undefined,
      maxHr: v[17] ?? undefined,
    }
  }
  return off
}

/** plik z Garmina: ZIP z FIT w środku albo sam FIT */
export function fitFromDownload(buf: ArrayBuffer | Uint8Array): FitData {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf)
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
    const files = unzipSync(bytes)
    const name = Object.keys(files).find((n) => n.toLowerCase().endsWith('.fit'))
    if (!name) throw new Error('W archiwum nie ma pliku FIT')
    return parseFit(files[name])
  }
  return parseFit(bytes)
}

/** rekordy FIT → strumienie jak w Runnerze (czas od startu, kadencja w krokach/min) */
export function fitToStreams(id: number, fit: FitData): Streams | null {
  const rec = fit.records.filter((r) => r.dist !== undefined || r.lat !== undefined || r.hr !== undefined)
  if (rec.length < 2) return null
  const t0 = rec[0].t
  // dystans narastający; brakujące wartości uzupełnij poprzednią
  let lastD = 0
  const distance = rec.map((r) => (r.dist !== undefined ? (lastD = Math.max(lastD, r.dist)) : lastD))
  const hasGps = rec.some((r) => r.lat !== undefined)
  let lastLL: [number, number] | null = null
  const latlng = hasGps
    ? rec.map((r) => {
        if (r.lat !== undefined && r.lng !== undefined) lastLL = [Math.round(r.lat * 1e5) / 1e5, Math.round(r.lng * 1e5) / 1e5]
        return (lastLL ?? [rec.find((x) => x.lat !== undefined)!.lat!, rec.find((x) => x.lng !== undefined)!.lng!]) as [number, number]
      })
    : undefined
  const fill = (k: 'hr' | 'alt' | 'speed' | 'cad') => {
    if (!rec.some((r) => r[k] !== undefined)) return undefined
    let last = rec.find((r) => r[k] !== undefined)![k]!
    return rec.map((r) => (r[k] !== undefined ? (last = r[k]!) : last))
  }
  const alt = fill('alt')
  const speed = fill('speed')
  const cad = fill('cad')
  return {
    id,
    time: rec.map((r) => r.t - t0),
    distance: distance.map((d) => Math.round(d * 10) / 10),
    latlng,
    heartrate: fill('hr'),
    altitude: alt?.map((a) => Math.round(a * 10) / 10),
    velocity: speed?.map((v) => Math.round(v * 100) / 100),
    cadence: cad?.map((c) => c * 2),
  }
}

export function fitLaps(fit: FitData): Lap[] {
  return fit.laps
    .filter((l) => (l.distance ?? 0) > 0 && (l.elapsed ?? l.timer ?? 0) > 0)
    .map((l) => ({
      distance: l.distance!,
      elapsed: l.elapsed ?? l.timer!,
      moving: l.timer ?? l.elapsed!,
      avgSpeed: l.avgSpeed ?? l.distance! / (l.timer ?? l.elapsed!),
      avgHr: l.avgHr,
      maxHr: l.maxHr,
      elevGain: l.ascent,
    }))
}

export function fitTimeToMs(t: number): number {
  return (t + FIT_EPOCH) * 1000
}
