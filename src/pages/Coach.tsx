import { useMemo } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icon'
import { Empty, PageHead, Section, TypeTag } from '../components/ui'
import { GLOSSARY } from '../data/glossary'
import { advise, fmtRange, trainingTargets } from '../lib/advice'
import { TYPE_INFO } from '../lib/classify'
import { daysBetween, dur, isoDate, num } from '../lib/format'
import { useHr, useRuns } from '../lib/hooks'
import { intensitySplit } from '../lib/stats'
import { hrZones } from '../lib/zones'
import type { RunType } from '../types'

const SHOW: RunType[] = ['recovery', 'easy', 'long', 'tempo', 'threshold', 'intervals']

export function Coach() {
  const runs = useRuns()
  const hr = useHr(runs)
  const today = isoDate()
  const adv = useMemo(() => (runs ? advise(runs, hr, today) : null), [runs, hr, today])
  const targets = useMemo(() => (runs ? trainingTargets(runs, hr) : null), [runs, hr])
  const last28 = useMemo(() => (runs ?? []).filter((r) => daysBetween(r.date, today) < 28), [runs, today])
  const split = useMemo(() => intensitySplit(last28), [last28])
  if (!runs || !adv || !targets) return <div className="page" />
  const zones = hrZones(hr)
  const total = split.easy + split.hard
  const hardPct = total ? Math.round((split.hard / total) * 100) : 0

  return (
    <div className="page">
      <PageHead title="Trener" sub="Wskazówki z twoich ostatnich tygodni." />

      {adv.next && (
        <div className="card stack" style={{ borderColor: TYPE_INFO[adv.next.type].color, borderWidth: 2 }}>
          <div className="row">
            <h2 className="spacer" style={{ fontSize: 24 }}>{adv.next.title}</h2>
            <TypeTag type={adv.next.type} />
          </div>
          <p>{adv.next.text}</p>
        </div>
      )}

      {runs.length === 0 && (
        <div className="card"><Empty icon="coach">Połącz Garmina, a trener podpowie, co biegać dalej.</Empty></div>
      )}

      {adv.tips.length > 0 && (
        <Section title="Co widać w twoim bieganiu">
          {adv.tips.map((t, i) => (
            <div key={i} className={'tip ' + t.tone}>
              <b>{t.title}</b>
              <p>{t.text}</p>
            </div>
          ))}
        </Section>
      )}

      {total > 0 && (
        <Section title="Spokojnie / mocno (4 tygodnie)">
          <div className="card stack">
            <div className="zonebar" role="img" aria-label={`Spokojnie ${100 - hardPct}%, mocno ${hardPct}%`}>
              <i className="zone-c2" style={{ width: `${100 - hardPct}%` }} />
              <i className="zone-c4" style={{ width: `${hardPct}%` }} />
            </div>
            <div className="row small">
              <span className="spacer">Spokojnie <b className="num">{100 - hardPct}%</b> ({dur(split.easy)})</span>
              <span>Mocno <b className="num">{hardPct}%</b> ({dur(split.hard)})</span>
            </div>
            <div className="stack" style={{ gap: 6 }}>
              {(Object.entries(split.byType) as [RunType, { n: number; time: number; km: number }][])
                .sort((a, b) => b[1].time - a[1].time)
                .map(([t, v]) => (
                  <div key={t} className="row small">
                    <TypeTag type={t} />
                    <span className="spacer" />
                    <span className="num">{v.n}×</span>
                    <span className="num muted" style={{ width: 64, textAlign: 'right' }}>{num(v.km, 0)} km</span>
                  </div>
                ))}
            </div>
            <p className="tiny muted">Cel: ok. 80% czasu spokojnie, ok. 20% mocno.</p>
          </div>
        </Section>
      )}

      <Section title="Twoje tempa i tętno">
        <div className="card flush table-scroll">
          <table className="table">
            <thead><tr><th>trening</th><th>tempo /km</th><th>tętno</th></tr></thead>
            <tbody>
              {SHOW.map((t) => (
                <tr key={t}>
                  <td><TypeTag type={t} /></td>
                  <td className="num">{targets.pace?.[t] ? fmtRange(targets.pace[t]).replace(' /km', '') : '–'}</td>
                  <td className="num" style={{ color: 'var(--hr)' }}>{targets.hr[t] ? `${targets.hr[t]![0]}–${targets.hr[t]![1]}` : '–'}</td>
                </tr>
              ))}
              {targets.pace?.strides && (
                <tr><td><span className="type-tag">Przebieżki</span></td><td className="num">{fmtRange(targets.pace.strides).replace(' /km', '')}</td><td className="muted">–</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="tiny muted">
          HRmax {hr.max} ({hr.source}){hr.rest ? `, spoczynkowe ${hr.rest} – strefy metodą Karvonena` : ' – wpisz tętno spoczynkowe w Ustawieniach, strefy będą dokładniejsze'}. Tempa z twojej prognozy na 5 km.{' '}
          <Link to="/ustawienia" style={{ textDecoration: 'underline' }}>Zmień tętno</Link>
        </p>
      </Section>

      <Section title="Strefy tętna">
        <div className="card flush">
          {zones.map((z, i) => (
            <div key={z.n} className="run-row" style={{ cursor: 'default' }}>
              <i className={`zone-c${i + 1}`} style={{ width: 6, alignSelf: 'stretch', borderRadius: 3 }} />
              <div className="main">
                <div className="name">{z.name}</div>
                <div className="small muted">{z.desc}</div>
              </div>
              <span className="num">{z.lo}–{z.hi}</span>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Jak biegać każdy trening">
        <div className="card flush">
          {GLOSSARY.filter((g) => g.type && g.how).map((g) => (
            <details key={g.id} className="term">
              <summary>
                <span className="t">{TYPE_INFO[g.type!].label}</span>
                <span className="tiny muted">{g.term.split(' – ')[0]}</span>
                <Icon name="chev" size={18} />
              </summary>
              <div className="body">
                <p>{g.text}</p>
                <p className="how">{g.how}</p>
              </div>
            </details>
          ))}
        </div>
      </Section>

      <Link className="btn block lg" to="/slownik">
        <Icon name="book" size={20} /> Słownik biegacza
      </Link>
    </div>
  )
}
