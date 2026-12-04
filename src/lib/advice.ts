import type { Run, RunType } from '../types'
import { TYPE_INFO, runType } from './classify'
import { daysBetween, isoDate, km as fmtKm, num, pace as fmtPace } from './format'
import { intensitySplit, predictions, weekly } from './stats'
import { hrZones, type HrProfile } from './zones'

export interface Tip {
  tone: 'good' | 'warn' | 'info'
  title: string
  text: string
}

export interface PaceRange {
  lo: number // s/km (szybsze)
  hi: number // s/km (wolniejsze)
}

export interface Targets {
  pace?: Partial<Record<RunType | 'strides', PaceRange>>
  hr: Partial<Record<RunType, [number, number]>>
}

/**
 * Tempa treningowe z prognozy na 5 km (proporcje zbliżone do tabel VDOT):
 * rozbieganie ~1,22–1,38 × tempo 5 km, tempo (BC2) ~1,10–1,15, próg (BC3) ~1,04–1,08, interwały ~0,97–1,0.
 */
export function trainingTargets(runs: Run[], hr: HrProfile, now = Date.now()): Targets {
  const z = hrZones(hr)
  const out: Targets = {
    hr: {
      recovery: [z[0].lo, z[1].lo],
      easy: [z[1].lo, z[1].hi],
      long: [z[1].lo, z[2].lo + Math.round((z[2].hi - z[2].lo) / 3)],
      tempo: [z[2].lo, z[2].hi],
      threshold: [z[3].lo, z[3].hi],
      intervals: [z[4].lo, z[4].hi],
    },
  }
  const p5 = predictions(runs, now).find((p) => p.key === '5k')
  if (p5) {
    const p = p5.t / 5
    const r = (a: number, b: number): PaceRange => ({ lo: Math.round(p * a), hi: Math.round(p * b) })
    out.pace = {
      recovery: r(1.38, 1.55),
      easy: r(1.22, 1.38),
      long: r(1.2, 1.35),
      tempo: r(1.1, 1.15),
      threshold: r(1.04, 1.08),
      intervals: r(0.96, 1.0),
      strides: r(0.85, 0.92),
    }
  }
  return out
}

export function fmtRange(r?: PaceRange): string {
  return r ? `${fmtPace(r.lo)}–${fmtPace(r.hi)} /km` : ''
}

export interface NextRun {
  type: RunType
  title: string
  text: string
}

/** porady z ostatnich tygodni – zasady oparte na badaniach, bez cytatów w UI */
export function advise(runs: Run[], hr: HrProfile, today = isoDate()): { tips: Tip[]; next: NextRun | null } {
  const tips: Tip[] = []
  const sorted = [...runs].sort((a, b) => b.start - a.start)
  if (!sorted.length) return { tips: [{ tone: 'info', title: 'Brak biegów', text: 'Połącz Garmina w Ustawieniach – porady pojawią się po pierwszych biegach.' }], next: null }
  const t = trainingTargets(runs, hr)
  const last28 = sorted.filter((r) => daysBetween(r.date, today) < 28)
  const weeks = weekly(runs, 5, today)
  const thisWeek = weeks[4]
  const prev3 = weeks.slice(1, 4)
  const avgPrev = prev3.reduce((a, b) => a + b.km, 0) / 3

  // 1. rozkład intensywności 80/20
  if (last28.length >= 4) {
    const { easy, hard } = intensitySplit(last28)
    const share = hard / Math.max(1, easy + hard)
    if (share > 0.25)
      tips.push({ tone: 'warn', title: `Za dużo mocnego biegania (${Math.round(share * 100)}%)`, text: `Ok. 80% czasu biegaj spokojnie, ok. 20% mocno. U ciebie mocno to ${Math.round(share * 100)}% z ostatnich 4 tygodni. Zwolnij rozbiegania${t.pace?.easy ? ` do ${fmtRange(t.pace.easy)}` : ''} – spokojne bieganie buduje bazę i pozwala lepiej wykonać mocne treningi.` })
    else if (share < 0.05 && last28.length >= 8)
      tips.push({ tone: 'info', title: 'Same spokojne biegi', text: 'Baza jest, ale bez bodźca prędkości forma szybko stanie. Dodaj 1 mocniejszy trening w tygodniu (tempo, próg albo interwały) albo chociaż przebieżki.' })
    else tips.push({ tone: 'good', title: `Dobry rozkład: ${Math.round((1 - share) * 100)}/${Math.round(share * 100)}`, text: 'Większość biegania spokojnie, część mocno – tak trenują biegacze na każdym poziomie.' })
  }

  // 2. przyrost objętości tygodnia
  if (avgPrev > 5 && thisWeek.km > avgPrev * 1.3)
    tips.push({ tone: 'warn', title: 'Duży skok kilometrażu', text: `Ten tydzień: ${num(thisWeek.km)} km, średnio wcześniej ${num(avgPrev)} km (+${Math.round((thisWeek.km / avgPrev - 1) * 100)}%). Zwiększaj kilometraż stopniowo i co 3–4 tygodnie zrób lżejszy tydzień.` })

  // 3. skok długości pojedynczego biegu (> 10% powyżej najdłuższego z 30 dni)
  const lastRun = sorted[0]
  const before30 = sorted.filter((r) => r.id !== lastRun.id && r.start < lastRun.start && daysBetween(r.date, lastRun.date) <= 30)
  const longest30 = Math.max(0, ...before30.map((r) => r.distance))
  if (longest30 > 3000 && lastRun.distance > longest30 * 1.1 && daysBetween(lastRun.date, today) <= 7)
    tips.push({ tone: 'warn', title: 'Bieg dużo dłuższy niż zwykle', text: `Ostatni bieg (${fmtKm(lastRun.distance, 1)} km) był o ${Math.round((lastRun.distance / longest30 - 1) * 100)}% dłuższy niż najdłuższy z poprzednich 30 dni (${fmtKm(longest30, 1)} km). Nagłe wydłużenie pojedynczego biegu o ponad 10% wiąże się z większym ryzykiem kontuzji – wydłużaj stopniowo.` })

  // 4. długie wybieganie
  const lastLong = sorted.find((r) => runType(r) === 'long' || r.distance >= Math.max(12000, avgPrev * 1000 * 0.3))
  const daysSinceLong = lastLong ? daysBetween(lastLong.date, today) : 99
  if (avgPrev >= 15 && daysSinceLong > 12)
    tips.push({ tone: 'info', title: 'Czas na długie wybieganie', text: `Ostatni długi bieg ${lastLong ? daysSinceLong + ' dni temu' : 'dawno'}. Raz w tygodniu albo co 10 dni biegnij długo i spokojnie: ok. 25–30% tygodniowego kilometrażu (u ciebie ${num(avgPrev * 0.25, 0)}–${num(avgPrev * 0.3, 0)} km)${t.pace?.long ? `, tempo ${fmtRange(t.pace.long)}` : ''}.` })

  // 5. mocne dni pod rząd
  const hardDays = sorted.filter((r) => TYPE_INFO[runType(r)].hard && daysBetween(r.date, today) < 14)
  const b2b = hardDays.some((a, i) => hardDays.slice(i + 1).some((b) => daysBetween(b.date, a.date) === 1))
  if (b2b) tips.push({ tone: 'warn', title: 'Mocne treningi dzień po dniu', text: 'Po mocnym treningu (interwały, próg, zawody) daj sobie 1–2 dni spokojnego biegania albo odpoczynku. Adaptacja dzieje się w czasie regeneracji.' })

  // 6. regularność
  const perWeek = prev3.reduce((a, b) => a + b.runs, 0) / 3
  if (perWeek > 0 && perWeek < 3)
    tips.push({ tone: 'info', title: 'Regularność > pojedyncze zrywy', text: `Średnio ${num(perWeek)} biegu na tydzień. Trzy–cztery krótsze biegi dadzą więcej niż jeden–dwa długie. Dodaj choćby 30 min spokojnie.` })

  // 7. przebieżki
  const anyFast = last28.some((r) => ['intervals', 'fartlek', 'race', 'hills'].includes(runType(r)))
  if (!anyFast && last28.length >= 3)
    tips.push({ tone: 'info', title: 'Dodaj przebieżki', text: `Po 1–2 rozbieganiach w tygodniu zrób 4–6 przebieżek po 15–20 s${t.pace?.strides ? ` (ok. ${fmtRange(t.pace.strides)})` : ''} z pełnym odpoczynkiem. Poprawiają technikę i szybkość bez zmęczenia.` })

  return { tips, next: nextRun(sorted, t, today, avgPrev, daysSinceLong) }
}

function nextRun(sorted: Run[], t: Targets, today: string, avgWeekKm: number, daysSinceLong: number): NextRun {
  const last = sorted[0]
  const lastType = runType(last)
  const daysSince = daysBetween(last.date, today)
  const lastHard = sorted.find((r) => TYPE_INFO[runType(r)].hard)
  const daysSinceHard = lastHard ? daysBetween(lastHard.date, today) : 99
  const desc = (type: RunType, mins: string) => {
    const hr = t.hr[type]
    const p = t.pace?.[type]
    return `${mins}${p ? `, tempo ${fmtRange(p)}` : ''}${hr ? `, tętno ${hr[0]}–${hr[1]} bpm` : ''}.`
  }
  if (daysSince === 0 && TYPE_INFO[lastType].hard)
    return { type: 'recovery', title: 'Jutro: rozruch albo wolne', text: `Dziś był mocny trening (${TYPE_INFO[lastType].label.toLowerCase()}). Jutro odpoczynek albo ${desc('recovery', '20–30 min truchtu')}` }
  if (daysSinceHard <= 1)
    return { type: 'easy', title: 'Następny: rozbieganie', text: `Po mocnym treningu – spokojnie. ${desc('easy', '30–50 min')} Na koniec możesz dodać 4–6 przebieżek.` }
  if (daysSinceLong > 6 && avgWeekKm >= 15)
    return { type: 'long', title: 'Następny: długie wybieganie', text: desc('long', `${num(Math.max(10, avgWeekKm * 0.28), 0)} km spokojnie`) + ' Nie dłużej niż o 10% od najdłuższego biegu z ostatniego miesiąca.' }
  if (daysSinceHard >= 3) {
    const pick: RunType = (sorted.filter((r) => runType(r) === 'threshold').length <= sorted.filter((r) => runType(r) === 'intervals').length) ? 'threshold' : 'intervals'
    return pick === 'threshold'
      ? { type: 'threshold', title: 'Następny: próg (BC3)', text: `15 min rozgrzewki, potem 3 × 8–10 min ${t.pace?.threshold ? `w tempie ${fmtRange(t.pace.threshold)}` : 'komfortowo ciężko'}${t.hr.threshold ? ` (tętno ${t.hr.threshold[0]}–${t.hr.threshold[1]})` : ''} z 2 min truchtu, 10 min schłodzenia.` }
      : { type: 'intervals', title: 'Następny: interwały', text: `Rozgrzewka 15 min, potem 5 × 3 min ${t.pace?.intervals ? `w tempie ${fmtRange(t.pace.intervals)}` : 'mocno (tempo na 5 km)'} z 2–3 min truchtu, 10 min schłodzenia.` }
  }
  return { type: 'easy', title: 'Następny: rozbieganie', text: desc('easy', '30–50 min') }
}
