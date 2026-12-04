/** liczba po polsku (przecinek dziesiętny) */
export function num(v: number, digits = 1): string {
  if (!isFinite(v)) return '–'
  const r = Number(v.toFixed(digits))
  return r.toLocaleString('pl-PL', { maximumFractionDigits: digits, minimumFractionDigits: 0 }).replace(/ /g, ' ')
}

export function parseNum(s: string): number | undefined {
  const t = s.replace(/\s/g, '').replace(',', '.')
  if (!t) return undefined
  const v = Number(t)
  return isFinite(v) ? v : undefined
}

/** km z metrów: 10,24 */
export function km(m: number, digits = 2): string {
  return num(m / 1000, m >= 100000 ? 1 : digits)
}

/** czas: 19:05 albo 1:02:03 */
export function dur(sec: number): string {
  if (!isFinite(sec)) return '–'
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const ss = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}` : `${m}:${String(ss).padStart(2, '0')}`
}

/** tempo s/km → 4:35 */
export function pace(secPerKm: number): string {
  if (!isFinite(secPerKm) || secPerKm <= 0) return '–'
  const s = Math.round(secPerKm)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function paceOf(meters: number, seconds: number): number {
  return meters > 0 ? seconds / (meters / 1000) : NaN
}

/** różnica czasu ze znakiem: −0:12 / +1:05 */
export function delta(sec: number): string {
  const sign = sec < 0 ? '−' : '+'
  const a = Math.abs(sec)
  return sign + (a < 59.5 ? `${Math.round(a)} s` : dur(a))
}

/** parsuje 19:00 / 1:05:30 / 95 (min) → sekundy */
export function parseDur(s: string): number | undefined {
  const t = s.trim()
  if (!t) return undefined
  const parts = t.split(/[:.]/).map((x) => Number(x))
  if (parts.some((x) => !isFinite(x))) return undefined
  if (parts.length === 1) return parts[0] * 60
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return parts[0] * 3600 + parts[1] * 60 + parts[2]
}

const MONTHS = ['sty', 'lut', 'mar', 'kwi', 'maj', 'cze', 'lip', 'sie', 'wrz', 'paź', 'lis', 'gru']
const MONTHS_FULL = ['styczeń', 'luty', 'marzec', 'kwiecień', 'maj', 'czerwiec', 'lipiec', 'sierpień', 'wrzesień', 'październik', 'listopad', 'grudzień']
const DAYS = ['nd', 'pn', 'wt', 'śr', 'czw', 'pt', 'sob']

/** '2026-02-12' → '12 lut 2026' (bez roku, gdy bieżący) */
export function fmtDate(iso: string, withYear?: boolean): string {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number)
  const showYear = withYear ?? y !== new Date().getFullYear()
  return `${d} ${MONTHS[m - 1]}${showYear ? ' ' + y : ''}`
}

export function fmtDay(iso: string): string {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00')
  return `${DAYS[d.getDay()]}, ${fmtDate(iso)}`
}

export function monthName(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return `${MONTHS_FULL[m - 1]} ${y}`
}

export function monthShort(ym: string): string {
  const [, m] = ym.split('-').map(Number)
  return MONTHS[m - 1]
}

export function isoDate(d = new Date()): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function addDays(iso: string, n: number): string {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00')
  d.setDate(d.getDate() + n)
  return isoDate(d)
}

export function daysBetween(a: string, b: string): number {
  return Math.round((new Date(b.slice(0, 10) + 'T12:00:00').getTime() - new Date(a.slice(0, 10) + 'T12:00:00').getTime()) / 864e5)
}

/** poniedziałek tygodnia danej daty */
export function weekStart(iso: string): string {
  const d = new Date(iso.slice(0, 10) + 'T12:00:00')
  const wd = (d.getDay() + 6) % 7
  return addDays(iso, -wd)
}

/** „10 mies. wcześniej”, „3 tyg. wcześniej”, „5 dni wcześniej” */
export function agoBetween(earlier: string, later: string): string {
  const days = daysBetween(earlier, later)
  if (days <= 0) return 'tego samego dnia'
  if (days === 1) return 'dzień wcześniej'
  if (days < 14) return `${days} dni wcześniej`
  if (days < 60) return `${Math.round(days / 7)} tyg. wcześniej`
  if (days < 365 * 2) return `${Math.round(days / 30.4)} mies. wcześniej`
  return `${num(days / 365.25, 1)} roku wcześniej`.replace(/ roku/, days / 365.25 >= 5 ? ' lat' : ' roku')
}

/** odmiana: 1 bieg, 2 biegi, 5 biegów */
export function plural(n: number, one: string, few: string, many: string): string {
  const n10 = n % 10
  const n100 = n % 100
  if (n === 1) return one
  if (n10 >= 2 && n10 <= 4 && (n100 < 12 || n100 > 14)) return few
  return many
}

export function timeOfDay(local: string): string {
  return local.slice(11, 16)
}

/** różnica czasu po ludzku: „12 s” albo „1:05” */
export function gap(sec: number): string {
  const s = Math.abs(sec)
  return s < 59.5 ? `${Math.round(s)} s` : dur(s)
}
