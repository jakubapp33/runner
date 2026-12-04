import { useSyncExternalStore } from 'react'
import { db, delSetting, getSetting, setSetting } from '../db/db'
import type { Run } from '../types'
import { analyzeRun, reanalyzeOutdated, reclassifyAll } from './analyze'
import { API, STREAM_KEYS, StravaError, isRun, parseDetail, parseStreams, parseSummary } from './strava'

/* ── klucze i tokeny (tylko w IndexedDB na telefonie) ── */

export interface Creds {
  clientId: string
  clientSecret: string
}
export interface Tokens {
  access: string
  refresh: string
  expiresAt: number // s
  scope?: string
  athlete?: string
}
interface SyncInfo {
  newest?: number // s – najnowsza znana aktywność
  oldest?: number // s – kursor pobierania historii wstecz
  listDone?: boolean
  lastSync?: number // ms
}

export const TOKEN_URL = 'https://www.strava.com/oauth/token'

export function redirectUri(): string {
  return window.location.origin + window.location.pathname
}

export function authorizeUrl(clientId: string): string {
  const q = new URLSearchParams({
    client_id: clientId.trim(),
    redirect_uri: redirectUri(),
    response_type: 'code',
    approval_prompt: 'auto',
    scope: 'read,activity:read_all',
    state: 'runner',
  })
  return `https://www.strava.com/oauth/authorize?${q}`
}

async function tokenRequest(params: Record<string, string>): Promise<Tokens> {
  // formularz (application/x-www-form-urlencoded) – Strava pozwala na to z przeglądarki (CORS)
  const res = await fetch(TOKEN_URL, { method: 'POST', body: new URLSearchParams(params) })
  const j = (await res.json().catch(() => ({}))) as Record<string, unknown>
  if (!res.ok) {
    const bad = JSON.stringify(j).includes('client_id') || JSON.stringify(j).includes('Application')
    throw new StravaError(res.status, bad ? 'Strava nie rozpoznała klucza. Sprawdź Client ID i Client Secret.' : res.status === 400 ? 'Kod logowania wygasł albo był już użyty. Połącz jeszcze raz.' : `Strava odpowiedziała błędem ${res.status}.`)
  }
  const ath = j.athlete as { firstname?: string; lastname?: string } | undefined
  return {
    access: String(j.access_token),
    refresh: String(j.refresh_token),
    expiresAt: Number(j.expires_at),
    scope: typeof j.scope === 'string' ? j.scope : undefined,
    athlete: ath ? `${ath.firstname ?? ''} ${ath.lastname ?? ''}`.trim() : undefined,
  }
}

const usedCodes = new Set<string>()

/** wymiana kodu z przekierowania na tokeny */
export async function exchangeCode(code: string, scope?: string) {
  if (usedCodes.has(code)) return
  usedCodes.add(code)
  const c = await getSetting<Creds>('strava')
  if (!c?.clientId || !c.clientSecret) throw new Error('Najpierw wpisz Client ID i Client Secret.')
  const t = await tokenRequest({ client_id: c.clientId.trim(), client_secret: c.clientSecret.trim(), code: code.trim(), grant_type: 'authorization_code' })
  await setSetting('tokens', { ...t, scope: scope ?? t.scope })
  // dane przykładowe znikają po prawdziwym połączeniu
  const demo = await db.runs.filter((r) => r.demo === true).primaryKeys()
  if (demo.length) {
    await db.runs.bulkDelete(demo)
    await db.streams.bulkDelete(demo)
  }
}

async function accessToken(force = false): Promise<string> {
  const t = await getSetting<Tokens>('tokens')
  if (!t) throw new StravaError(401, 'Brak połączenia ze Stravą.')
  if (!force && t.expiresAt * 1000 > Date.now() + 120_000) return t.access
  const c = await getSetting<Creds>('strava')
  if (!c) throw new StravaError(401, 'Brak kluczy Stravy.')
  // refresh token się zmienia – stary przestaje działać, więc od razu zapisujemy nowy
  const n = await tokenRequest({ client_id: c.clientId.trim(), client_secret: c.clientSecret.trim(), refresh_token: t.refresh, grant_type: 'refresh_token' })
  await setSetting('tokens', { ...t, access: n.access, refresh: n.refresh, expiresAt: n.expiresAt })
  return n.access
}

export async function disconnect() {
  const t = await getSetting<Tokens>('tokens')
  if (t) fetch('https://www.strava.com/oauth/deauthorize', { method: 'POST', body: new URLSearchParams({ access_token: t.access }) }).catch(() => {})
  await delSetting('tokens')
}

/* ── limity: 100 zapytań / 15 min i 1000 / dzień (UTC) – zostawiamy zapas ── */

export const LIMIT_15 = 90
export const LIMIT_DAY = 900

export function quarterStart(ms: number): number {
  const d = new Date(ms)
  d.setUTCMinutes(Math.floor(d.getUTCMinutes() / 15) * 15, 0, 0)
  return d.getTime()
}
export function dayStartUtc(ms: number): number {
  const d = new Date(ms)
  d.setUTCHours(0, 0, 0, 0)
  return d.getTime()
}

/** kiedy można wysłać następne zapytanie (0 = teraz) */
export function nextAllowed(log: number[], now: number): number {
  const q = quarterStart(now)
  const day = dayStartUtc(now)
  if (log.filter((t) => t >= day).length >= LIMIT_DAY) return day + 864e5 + 60_000
  if (log.filter((t) => t >= q).length >= LIMIT_15) return q + 15 * 60_000 + 5_000
  return 0
}

class RateLimited extends Error {
  until: number
  constructor(until: number) {
    super('limit')
    this.until = until
  }
}

let apiLog: number[] | null = null

async function api<T>(path: string, retry = true): Promise<T> {
  apiLog ??= (await getSetting<number[]>('apiLog')) ?? []
  const now = Date.now()
  apiLog = apiLog.filter((t) => t > now - 864e5 - 60_000)
  const wait = nextAllowed(apiLog, now)
  if (wait) throw new RateLimited(wait)
  const token = await accessToken()
  apiLog.push(now)
  await setSetting('apiLog', apiLog)
  const res = await fetch(API + path, { headers: { Authorization: `Bearer ${token}` } })
  if (res.status === 401 && retry) {
    await accessToken(true)
    return api<T>(path, false)
  }
  if (res.status === 429) {
    const q = quarterStart(Date.now()) + 15 * 60_000 + 5_000
    throw new RateLimited(q)
  }
  if (!res.ok) throw new StravaError(res.status, res.status === 401 ? 'Strava odrzuciła dostęp. Połącz ponownie.' : `Błąd Stravy ${res.status}`)
  return (await res.json()) as T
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
  return !!(await getSetting<Tokens>('tokens'))
}

/** zapisz biegi z listy aktywności; zwraca liczbę nowych */
async function storeList(list: Record<string, unknown>[]): Promise<number> {
  let added = 0
  for (const a of list) {
    if (!isRun(a)) continue
    const r = parseSummary(a)
    const old = await db.runs.get(r.id)
    if (old) await db.runs.update(r.id, { name: r.name, workoutType: r.workoutType, trainer: r.trainer, sport: r.sport })
    else {
      await db.runs.put(r)
      added++
    }
  }
  return added
}

/** pobierz szczegóły i strumienie jednego biegu */
export async function fetchRun(r: Run): Promise<Run> {
  let run = r
  if (!run.hasDetail) {
    try {
      const d = parseDetail(await api<Record<string, unknown>>(`/activities/${run.id}?include_all_efforts=false`))
      run = { ...run, ...d, type: run.type, demo: undefined }
      await db.runs.put(run)
    } catch (e) {
      if (e instanceof StravaError && (e.status === 404 || e.status === 403)) run = { ...run, hasDetail: true }
      else throw e
    }
  }
  let streams = null
  if (!run.hasStreams && !run.noStreams) {
    try {
      streams = parseStreams(run.id, await api<unknown>(`/activities/${run.id}/streams?keys=${STREAM_KEYS}&key_by_type=true`))
    } catch (e) {
      if (!(e instanceof StravaError && (e.status === 404 || e.status === 403))) throw e
    }
    if (streams) {
      await db.streams.put(streams)
      run = { ...run, hasStreams: true }
    } else run = { ...run, noStreams: true }
  } else if (run.hasStreams) streams = await db.streams.get(run.id)
  run = analyzeRun(run, streams)
  await db.runs.put(run)
  return run
}

/** ponowne pobranie biegu (np. po zmianie w Stravie) */
export async function refetchRun(id: number) {
  const r = await db.runs.get(id)
  if (!r) return
  await db.streams.delete(id)
  await fetchRun({ ...r, hasDetail: false, hasStreams: false, noStreams: false })
  await reclassifyAll()
}

/** główna synchronizacja: nowe biegi → historia wstecz → szczegóły i strumienie (od najnowszych) */
export async function syncNow(): Promise<void> {
  if (state.running) return
  if (!(await isConnected())) return
  clearTimeout(resumeTimer)
  set({ running: true, phase: 'list', message: 'Sprawdzam nowe biegi…', pausedUntil: undefined })
  const info: SyncInfo = (await getSetting<SyncInfo>('sync')) ?? {}
  let found = 0
  try {
    // 1. nowe aktywności od ostatniej znanej
    if (info.newest) {
      for (let page = 1; page < 20; page++) {
        const list = await api<Record<string, unknown>[]>(`/athlete/activities?after=${info.newest}&per_page=100&page=${page}`)
        found += await storeList(list)
        for (const a of list) info.newest = Math.max(info.newest ?? 0, Math.floor(Date.parse(String(a.start_date)) / 1000) || 0)
        if (list.length < 100) break
      }
      await setSetting('sync', info)
    }
    // 2. cała historia wstecz – po 200 aktywności na zapytanie
    while (!info.listDone) {
      const before = info.oldest ?? Math.floor(Date.now() / 1000) + 60
      set({ message: `Pobieram listę biegów… (${await db.runs.count()})` })
      const list = await api<Record<string, unknown>[]>(`/athlete/activities?before=${before}&per_page=200`)
      found += await storeList(list)
      for (const a of list) {
        const t = Math.floor(Date.parse(String(a.start_date)) / 1000)
        if (!t) continue
        info.oldest = Math.min(info.oldest ?? t, t)
        info.newest = Math.max(info.newest ?? 0, t)
      }
      if (!list.length) info.listDone = true
      await setSetting('sync', info)
    }
    if (found) await reclassifyAll()
    // 3. szczegóły i strumienie
    const todo = (await db.runs.orderBy('start').reverse().toArray()).filter((r) => !r.demo && (!r.hasDetail || (!r.hasStreams && !r.noStreams)))
    const total = await db.runs.count()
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
      const day = e.until - Date.now() > 3600e3
      set({ running: false, phase: 'paused', pausedUntil: e.until, message: `Limit Stravy – reszta pobierze się ${day ? 'jutro' : `o ${at.getHours()}:${String(at.getMinutes()).padStart(2, '0')}`}${day ? '' : ' (jeśli aplikacja będzie otwarta) albo przy następnym otwarciu'}.` })
      if (!day) resumeTimer = setTimeout(() => syncNow(), e.until - Date.now())
    } else {
      const msg = e instanceof Error ? e.message : String(e)
      const offline = e instanceof TypeError
      set({ running: false, phase: 'error', message: offline ? 'Brak internetu – spróbuję przy następnym otwarciu.' : msg })
    }
  }
}

/** przy otwarciu aplikacji – nie częściej niż co 5 min */
export async function autoSync() {
  const info = await getSetting<SyncInfo>('sync')
  if (info?.lastSync && Date.now() - info.lastSync < 5 * 60_000 && info.listDone) return
  await syncNow()
}

export async function syncInfo(): Promise<SyncInfo | undefined> {
  return getSetting<SyncInfo>('sync')
}

export async function resetSync() {
  await delSetting('sync')
}
