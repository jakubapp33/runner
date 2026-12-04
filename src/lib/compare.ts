import type { Run, Split } from '../types'
import { gap, num } from './format'

const signed = (s: number) => `${s < 0 ? '−' : '+'}${gap(s)}`

export interface KmDiff {
  km: number
  a?: Split
  b?: Split
  diff?: number // s, B − A (ujemne = B szybciej)
}

/** porównanie dwóch biegów kilometr po kilometrze i podsumowanie, gdzie zyskano czas */
export function compareRuns(a: Run, b: Run, sa: Split[], sb: Split[]): { rows: KmDiff[]; summary: string[] } {
  const n = Math.max(sa.length, sb.length)
  const rows: KmDiff[] = []
  for (let i = 0; i < n; i++) {
    const x = sa[i]
    const y = sb[i]
    const both = x && y && x.dist >= 900 && y.dist >= 900
    rows.push({ km: i + 1, a: x, b: y, diff: both ? y.time - x.time : undefined })
  }
  const summary: string[] = []
  const common = rows.filter((r) => r.diff !== undefined)
  if (!common.length) return { rows, summary: ['Za mało danych kilometrowych, żeby porównać odcinki.'] }

  const total = common.reduce((s, r) => s + r.diff!, 0)
  const kmN = common.length
  if (Math.abs(total) < 2) summary.push(`Na wspólnych ${kmN} km praktycznie ten sam czas.`)
  else summary.push(`Na wspólnych ${kmN} km bieg ${total < 0 ? 'B' : 'A'} był szybszy o ${gap(total)} (${num(Math.abs(total) / kmN, 1)} s/km).`)

  // gdzie kto zyskał najwięcej (dla obu stron, bo kilometry mogą się przeplatać)
  const list = (rows: KmDiff[]) => rows.map((g) => `${g.km}. km (${gap(g.diff!)})`).join(', ')
  const bWins = [...common].filter((r) => r.diff! < -2).sort((p, q) => p.diff! - q.diff!).slice(0, 3)
  const aWins = [...common].filter((r) => r.diff! > 2).sort((p, q) => q.diff! - p.diff!).slice(0, 3)
  const first = total <= 0 ? ['B', bWins, 'A', aWins] as const : ['A', aWins, 'B', bWins] as const
  if (first[1].length) summary.push(`${first[0]} zyskał najwięcej na ${list(first[1])}.`)
  if (first[3].length) summary.push(`${first[2]} był szybszy na ${list(first[3])}.`)
  // połowy
  const h = Math.floor(kmN / 2)
  if (kmN >= 4) {
    const h1 = common.slice(0, h).reduce((s, r) => s + r.diff!, 0)
    const h2 = common.slice(h).reduce((s, r) => s + r.diff!, 0)
    if (Math.abs(h1 - h2) > 5) {
      const where = Math.abs(h2) > Math.abs(h1) ? 'w drugiej połowie' : 'w pierwszej połowie'
      summary.push(`Różnica powstała głównie ${where} (B względem A: 1. połowa ${signed(h1)}, 2. połowa ${signed(h2)}).`)
    }
  }
  // tętno i ekonomia
  if (a.avgHr && b.avgHr) {
    const dh = b.avgHr - a.avgHr
    const ea = a.avgSpeed / a.avgHr
    const eb = b.avgSpeed / b.avgHr
    const de = ((eb - ea) / ea) * 100
    summary.push(
      `Średnie tętno: A ${Math.round(a.avgHr)}, B ${Math.round(b.avgHr)} bpm (${dh > 0 ? '+' : dh < 0 ? '−' : ''}${Math.abs(Math.round(dh))}). ` +
        (Math.abs(de) >= 2 ? `Na każde uderzenie serca B przebiegł ${de > 0 ? 'więcej' : 'mniej'} o ${num(Math.abs(de), 0)}% – ${de > 0 ? 'lepsza ekonomia / forma' : 'gorsza ekonomia (zmęczenie, upał, teren?)'}.` : 'Ekonomia biegu podobna.'),
    )
  }
  // przewyższenia
  if (Math.abs(a.elevGain - b.elevGain) > 25) summary.push(`Uwaga na teren: przewyższenie A ${Math.round(a.elevGain)} m, B ${Math.round(b.elevGain)} m.`)
  return { rows, summary }
}
