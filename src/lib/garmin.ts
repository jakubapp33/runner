import type { Run } from '../types'
import { paceOf } from './format'

/**
 * Garmin Connect Personal API (darmowy osobisty klucz z connect.garmin.com).
 * Garmin nie pozwala na zapytania z przeglądarki, więc idą przez przekaźnik na Cloudflare (worker/worker.js).
 */
export const DEFAULT_PROXY = 'https://runner-garmin.jakubapp33.workers.dev'
export const TOKEN_PATH = '/personalapitoken-service/personal-api/personal-api-key/token'
export const KEY_PAGE = 'https://connect.garmin.com/app/settings/personalApiToken'

type J = Record<string, unknown>
const n = (v: unknown): number | undefined => (typeof v === 'number' && isFinite(v) ? v : typeof v === 'string' && v.trim() !== '' && isFinite(Number(v)) ? Number(v) : undefined)
const s = (v: unknown): string => (typeof v === 'string' ? v : '')
const pick = (o: J, ...keys: string[]) => {
  for (const k of keys) if (o[k] !== undefined && o[k] !== null) return o[k]
  return undefined
}

/** czas wygaśnięcia (ms) z pola exp tokenu JWT; undefined gdy to nie JWT */
export function jwtExpiry(token: string): number | undefined {
  try {
    const part = token.split('.')[1]
    if (!part) return undefined
    const json = JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (part.length % 4)) % 4)))
    return typeof json.exp === 'number' ? json.exp * 1000 : undefined
  } catch {
    return undefined
  }
}

/**
 * Odpowiedź z wymiany klucza na token. Oficjalny klient Garmina czyta ją jako zwykły tekst (JWT);
 * na wszelki wypadek obsługujemy też JSON z polem access_token.
 */
export function parseToken(body: string | J): { token: string; expiresAt: number } {
  let token = ''
  let expiresAt: number | undefined
  const text = typeof body === 'string' ? body.trim() : ''
  if (typeof body === 'string' && !text.startsWith('{')) token = text.replace(/^"|"$/g, '')
  else {
    const j = (typeof body === 'string' ? JSON.parse(text) : body) as J
    token = s(pick(j, 'access_token', 'accessToken', 'token'))
    const exp = n(pick(j, 'expires_in', 'expiresIn'))
    if (exp) expiresAt = Date.now() + exp * 1000
  }
  if (!token) throw new Error('Garmin nie zwrócił tokenu')
  expiresAt = jwtExpiry(token) ?? expiresAt ?? Date.now() + 12 * 3600e3
  return { token, expiresAt: Math.min(expiresAt, Date.now() + 23 * 3600e3) }
}

export const RUN_TYPES = /run/i

function typeKey(a: J): string {
  const t = (pick(a, 'activityType', 'activityTypeDTO') ?? {}) as J
  return s(t.typeKey) || s(a.activityTypeKey) || s(a.type)
}

export function isGarminRun(a: J): boolean {
  return RUN_TYPES.test(typeKey(a))
}

/** „2026-11-02 07:10:00” / „2026-11-02T07:10:00.0” → „2026-11-02T07:10:00” */
function normLocal(v: unknown): string {
  return s(v).replace(' ', 'T').slice(0, 19)
}

/** aktywność z wyszukiwania albo ze szczegółów (summaryDTO) → Run */
export function parseGarminActivity(a: J): Run {
  const sum = ((a.summaryDTO as J) ?? a) as J
  const local = normLocal(pick(sum, 'startTimeLocal') ?? pick(a, 'startTimeLocal'))
  const gmt = s(pick(sum, 'startTimeGMT') ?? pick(a, 'startTimeGMT'))
  const tk = typeKey(a)
  const distance = n(pick(sum, 'distance')) ?? 0
  const moving = n(pick(sum, 'movingDuration', 'duration')) ?? 0
  const elapsed = n(pick(sum, 'elapsedDuration', 'duration')) ?? moving
  const cad = n(pick(sum, 'averageRunningCadenceInStepsPerMinute', 'averageRunCadence'))
  const event = s(((pick(a, 'eventType', 'eventTypeDTO') ?? {}) as J).typeKey)
  return {
    id: Number(pick(a, 'activityId')),
    name: s(pick(a, 'activityName')) || 'Bieg',
    sport: tk || 'running',
    start: gmt ? Date.parse(gmt.replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(gmt) ? '' : 'Z')) : Date.parse(local),
    local,
    date: local.slice(0, 10),
    distance,
    moving,
    elapsed,
    elevGain: n(pick(sum, 'elevationGain')) ?? 0,
    avgHr: n(pick(sum, 'averageHR', 'averageHeartRate')),
    maxHr: n(pick(sum, 'maxHR', 'maxHeartRate')),
    avgSpeed: n(pick(sum, 'averageSpeed')) ?? (moving > 0 ? distance / moving : 0),
    maxSpeed: n(pick(sum, 'maxSpeed')),
    // Garmin podaje kadencję biegu już w krokach na minutę (obie nogi)
    cadence: cad ? Math.round(cad) : undefined,
    trainer: /treadmill|indoor|virtual/i.test(tk),
    workoutType: event === 'race' ? 1 : undefined,
    calories: n(pick(sum, 'calories')),
    description: s(pick(a, 'description')) || undefined,
  }
}

/** krótki opis biegu na liście ustawień (do sprawdzania, czy dane się zgadzają) */
export function describe(r: Run): string {
  return `${r.date} ${(r.distance / 1000).toFixed(1)} km ${Math.round(paceOf(r.distance, r.moving))} s/km`
}
