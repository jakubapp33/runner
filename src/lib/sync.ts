import { useSyncExternalStore } from 'react'
import { db, delSetting, getSetting, setSetting } from '../db/db'
import type { Run } from '../types'
import { analyzeRun, reanalyzeOutdated, reclassifyAll } from './analyze'
import { fitFromDownload, fitLaps, fitToStreams } from './fit'
import { DEFAULT_PROXY, TOKEN_PATH, isGarminRun, parseGarminActivity, parseToken } from './garmin'

/* ── klucz Garmina i token (tylko w IndexedDB na telefonie) ── */

export interface GarminCreds {
  key: string
  proxy?: string
}
interface TokenRow {
  token: string
  expiresAt: number // ms
}
interface SyncInfo {
  listDone?: boolean // cała historia przejrzana
  nextStart?: number // przesunięcie przy przeglądaniu historii
  lastSync?: number // ms
}

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

class RateLimited extends Error {
  until: number
  constructor(until: number) {
    super('limit')
    this.until = until
  }
}

async function base(): Promise<{ proxy: string; key: string }> {
  const c = await getSetting<GarminCreds>('garmin')
  if (!c?.key) throw new ApiError(401, 'Brak klucza Garmina.')
  // klucz bez spacji i nowych linii (kopiowanie z telefonu potrafi je dodać)
  return { proxy: (c.proxy || DEFAULT_PROXY).replace(/\/$/, ''), key: c.key.replace(/\s+/g, '').replace(/^ApiKey/i, '') }
}

async function newToken(): Promise<string> {
  const { proxy, key } = await base()
  const res = await fetch(proxy + TOKEN_PATH, { method: 'POST', headers: { Authorization: `ApiKey ${key}`, Accept: '*/*' } })
  if (res.status === 401) throw new ApiError(401, 'Garmin nie przyjął klucza (błąd 401). Sprawdź, czy skopiował się cały, albo utwórz nowy – stary mógł wygasnąć albo zostać usunięty.')
  if (!res.ok) {
    const body = (await res.text().catch(() => '')).replace(/\s+/g, ' ').slice(0, 120)
    throw new ApiError(res.status, `Garmin odpowiedział błędem ${res.status} przy logowaniu.${body ? ` (${body})` : ''}`)
  }
  let t
  try {
    t = parseToken(await res.text())
  } catch {
    throw new ApiError(500, 'Garmin przyjął klucz, ale odpowiedź ma nieznany format. Napisz o tym – poprawię aplikację.')
  }
  await setSetting('garminToken', t)
  return t.token
}

async function token(force = false): Promise<string> {
  const t = await getSetting<TokenRow>('garminToken')
  if (!force && t && t.expiresAt > Date.now() + 5 * 60_000) return t.token
  return newToken()
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

async function api(path: string, as: 'json' | 'bytes' = 'json', retry = true): Promise<unknown> {
  const { proxy } = await base()
  const res = await fetch(proxy + path, { headers: { Authorization: `Bearer ${await token()}`, Accept: as === 'json' ? 'application/json' : 'application/zip, application/x-zip-compressed, application/octet-stream' } })
  if (res.status === 401 && retry) {
    await token(true)
    return api(path, as, false)
  }
  if (res.status === 429) {
    const ra = Number(res.headers.get('retry-after'))
    throw new RateLimited(Date.now() + (ra > 0 ? ra * 1000 : 15 * 60_000))
  }
  if (!res.ok) throw new ApiError(res.status, `Garmin odpowiedział błędem ${res.status} (${path.split('?')[0].split('/')[1]}).`)
  // grzecznie – bez zalewania Garmina zapytaniami
  await wait(250)
  return as === 'json' ? res.json() : new Uint8Array(await res.arrayBuffer())
}

/** sprawdzenie klucza: token + pierwsza strona aktywności */
export async function testConnection(): Promise<number> {
  await token(true)
  const list = (await api('/activitylist-service/activities/search/activities?start=0&limit=20')) as Record<string, unknown>[]
  if (!Array.isArray(list)) throw new ApiError(500, 'Nieoczekiwana odpowiedź Garmina.')
  return list.filter(isGarminRun).length
}

export async function disconnect() {
  await delSetting('garmin')
  await delSetting('garminToken')
}

/* ── stan synchronizacji dla UI ── */

export interface SyncState {
  running: boolean
  phase: 'idle' | 'list' | 'details' | 'done' | 'paused' | 'error'
  done: number
  total: number
  found: number
  message: string
  pausedUntil?: number
}

let state: SyncState = { running: false, phase: 'idle', done: 0, total: 0, found: 0, message: '' }
const listeners = new Set<() => void>()
function set(p: Partial<SyncState>) {
  state = { ...state, ...p }
  listeners.forEach((l) => l())
}
export function useSync(): SyncState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => state,
  )
}

let resumeTimer: ReturnType<typeof setTimeout> | undefined

export async function isConnected(): Promise<boolean> {
  return !!(await getSetting<GarminCreds>('garmin'))?.key
}

/** zapisz biegi z listy; zwraca [nowe, czy trafiliśmy na znany bieg] */
async function storeList(list: Record<string, unknown>[]): Promise<[number, boolean]> {
  let added = 0
  let known = false
  for (const a of list) {
    if (!isGarminRun(a)) continue
    const r = parseGarminActivity(a)
    if (!r.id) continue
    const old = await db.runs.get(r.id)
    if (old) {
      known = true
      await db.runs.update(r.id, { name: r.name, workoutType: r.workoutType ?? old.workoutType })
    } else {
      await db.runs.put(r)
      added++
    }
  }
  return [added, known]
}

/** pobierz plik FIT biegu (trasa, tętno, wysokość, kadencja, okrążenia) */
export async function fetchRun(r: Run): Promise<Run> {
  let run = r
  let streams = null
  if (!run.hasStreams && !run.noStreams) {
    try {
      const fit = fitFromDownload((await api(`/download-service/files/activity/${run.id}`, 'bytes')) as Uint8Array)
      streams = fitToStreams(run.id, fit)
      const laps = fitLaps(fit)
      run = { ...run, hasDetail: true, laps: laps.length > 1 ? laps : undefined }
    } catch (e) {
      if (e instanceof RateLimited) throw e
      if (e instanceof ApiError && e.status !== 404 && e.status !== 403 && e.status < 500) throw e
      // plik niedostępny albo nieczytelny – bieg zostaje z samym podsumowaniem
    }
    if (streams) {
      await db.streams.put(streams)
      run = { ...run, hasStreams: true, hasDetail: true }
    } else run = { ...run, noStreams: true, hasDetail: true }
  } else if (run.hasStreams) streams = await db.streams.get(run.id)
  run = analyzeRun(run, streams)
  await db.runs.put(run)
  return run
}

export async function refetchRun(id: number) {
  const r = await db.runs.get(id)
  if (!r) return
  await db.streams.delete(id)
  await fetchRun({ ...r, hasDetail: false, hasStreams: false, noStreams: false })
  await reclassifyAll()
}

const PAGE = 100

/** synchronizacja: nowe biegi → cała historia (od najnowszych) → pliki FIT */
export async function syncNow(): Promise<void> {
  if (state.running) return
  if (!(await isConnected())) return
  clearTimeout(resumeTimer)
  set({ running: true, phase: 'list', message: 'Sprawdzam nowe biegi…', pausedUntil: undefined })
  const info: SyncInfo = (await getSetting<SyncInfo>('sync')) ?? {}
  let found = 0
  try {
    // 1. nowe aktywności – od najnowszych, aż trafimy na znany bieg
    if (info.listDone) {
      for (let start = 0; start < 2000; start += PAGE) {
        const list = (await api(`/activitylist-service/activities/search/activities?start=${start}&limit=${PAGE}`)) as Record<string, unknown>[]
        const [added, known] = await storeList(list)
        found += added
        if (known || list.length < PAGE) break
      }
    }
    // 2. cała historia (pierwsze połączenie albo dokończenie przerwanego)
    while (!info.listDone) {
      const start = info.nextStart ?? 0
      set({ message: `Pobieram listę biegów… (${await db.runs.filter((r) => !r.demo).count()})` })
      const list = (await api(`/activitylist-service/activities/search/activities?start=${start}&limit=${PAGE}`)) as Record<string, unknown>[]
      if (!Array.isArray(list)) throw new ApiError(500, 'Nieoczekiwana odpowiedź Garmina.')
      found += (await storeList(list))[0]
      info.nextStart = start + list.length
      if (list.length < PAGE) info.listDone = true
      await setSetting('sync', info)
    }
    if (found) await reclassifyAll()
    // 3. pliki FIT, od najnowszych
    const todo = (await db.runs.orderBy('start').reverse().toArray()).filter((r) => !r.demo && !r.hasStreams && !r.noStreams)
    const total = await db.runs.filter((r) => !r.demo).count()
    let done = total - todo.length
    set({ phase: 'details', done, total, found })
    let sinceClassify = 0
    for (const r of todo) {
      set({ message: `Pobieram szczegóły biegów: ${done} z ${total}` })
      await fetchRun(r)
      done++
      sinceClassify++
      set({ done })
      if (sinceClassify >= 25) {
        await reclassifyAll()
        sinceClassify = 0
      }
    }
    await reanalyzeOutdated()
    await reclassifyAll()
    info.lastSync = Date.now()
    await setSetting('sync', info)
    set({ running: false, phase: 'done', found, message: found ? `Nowe biegi: ${found}` : 'Wszystko aktualne' })
  } catch (e) {
    await reclassifyAll().catch(() => {})
    if (e instanceof RateLimited) {
      const at = new Date(e.until)
      set({ running: false, phase: 'paused', pausedUntil: e.until, message: `Garmin prosi o przerwę – reszta pobierze się o ${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')} albo przy następnym otwarciu.` })
      resumeTimer = setTimeout(() => syncNow(), Math.min(e.until - Date.now(), 2 ** 31 - 1))
    } else {
      const offline = e instanceof TypeError
      set({ running: false, phase: 'error', message: offline ? 'Brak internetu – spróbuję przy następnym otwarciu.' : e instanceof Error ? e.message : String(e) })
    }
  }
}

/** przy otwarciu aplikacji – nie częściej niż co 5 min */
export async function autoSync() {
  const info = await getSetting<SyncInfo>('sync')
  if (info?.lastSync && Date.now() - info.lastSync < 5 * 60_000 && info.listDone) return
  await syncNow()
}

export async function resetSync() {
  await delSetting('sync')
}
