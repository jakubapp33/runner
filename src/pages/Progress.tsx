import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Bars, Chart } from '../components/Chart'
import { Icon } from '../components/Icon'
import { Empty, Field, NumInput, PageHead, Section, Seg, Sheet } from '../components/ui'
import { setSetting } from '../db/db'
import { DIST_LABEL, DIST_M, DISTANCES } from '../lib/efforts'
import { addDays, dur, fmtDate, isoDate, monthShort, num, pace, parseDur, weekStart } from '../lib/format'
import { useGoals, useRecords, useRuns } from '../lib/hooks'
import { bestSince } from '../lib/records'
import { formSeries, monthly, predictions, weekly } from '../lib/stats'
import type { DistKey, Goal, Run } from '../types'

function GoalRow({ g, runs, onEdit }: { g: Goal; runs: Run[]; onEdit: () => void }) {
  const today = isoDate()
  if (g.kind === 'time') {
    const best = bestSince(runs, Date.now() - 120 * 864e5)[g.dist!]
    const allBest = bestSince(runs, 0)[g.dist!]
    const pred = predictions(runs).find((p) => p.key === g.dist)
    const cur = best?.t ?? pred?.t
    const done = allBest && allBest.t <= g.seconds!
    const gap = cur ? cur - g.seconds! : undefined
    // postęp: od wyniku sprzed roku do celu
    const yearAgo = bestSince(runs.filter((r) => r.start < Date.now() - 300 * 864e5), 0)[g.dist!]?.t
    const startT = Math.max(yearAgo ?? (cur ?? 0) * 1.08, (cur ?? 0) + 1)
    const pct = done ? 100 : cur ? Math.max(3, Math.min(97, ((startT - cur) / Math.max(1, startT - g.seconds!)) * 100)) : 0
    return (
      <button className="card stack" style={{ textAlign: 'left', gap: 8 }} onClick={onEdit}>
        <div className="row">
          <b className="spacer">{DIST_LABEL[g.dist!]} poniżej {dur(g.seconds!)}</b>
          {done ? <span className="pr-badge"><Icon name="check" size={14} /> zrobione</span> : <span className="small muted">{pace(g.seconds! / (DIST_M[g.dist!] / 1000))} /km</span>}
        </div>
        <div className={'progress' + (done ? ' done' : '')}><i style={{ width: `${pct}%` }} /></div>
        <div className="small muted">
          {done
            ? `Rekord ${dur(allBest!.t)} z ${fmtDate(allBest!.date, true)}.`
            : best
              ? `Najlepiej w ostatnich 4 mies.: ${dur(best.t)} – brakuje ${dur(gap!)} (${num(gap! / (DIST_M[g.dist!] / 1000), 0)} s/km).`
              : pred
                ? `Prognoza z innych dystansów: ${dur(pred.t)} – brakuje ${dur(Math.max(0, gap!))}.`
                : 'Brak wyników na tym dystansie.'}
          {g.deadline && ` Termin: ${fmtDate(g.deadline, true)}.`}
        </div>
      </button>
    )
  }
  const isWeek = g.kind === 'weekKm'
  const from = isWeek ? weekStart(today) : today.slice(0, 8) + '01'
  const done = runs.filter((r) => r.date >= from).reduce((a, r) => a + r.distance / 1000, 0)
  const pct = Math.min(100, (done / g.km!) * 100)
  const left = Math.max(0, g.km! - done)
  return (
    <button className="card stack" style={{ textAlign: 'left', gap: 8 }} onClick={onEdit}>
      <div className="row">
        <b className="spacer">{num(g.km!, 0)} km {isWeek ? 'w tygodniu' : 'w miesiącu'}</b>
        <span className="num">{num(done, 1)} / {num(g.km!, 0)}</span>
      </div>
      <div className={'progress' + (pct >= 100 ? ' done' : '')}><i style={{ width: `${pct}%` }} /></div>
      <div className="small muted">{pct >= 100 ? 'Cel osiągnięty.' : `Zostało ${num(left, 1)} km.`}</div>
    </button>
  )
}

function GoalSheet({ goal, goals, onClose }: { goal: Goal | null; goals: Goal[]; onClose: () => void }) {
  const [kind, setKind] = useState<Goal['kind']>(goal?.kind ?? 'time')
  const [dist, setDist] = useState<DistKey>(goal?.dist ?? '5k')
  const [time, setTime] = useState(goal?.seconds ? dur(goal.seconds) : '')
  const [kmv, setKm] = useState<number | undefined>(goal?.km ?? 30)
  const [deadline, setDeadline] = useState(goal?.deadline ?? '')
  const secs = parseDur(time)
  const valid = kind === 'time' ? !!secs && secs > 30 : !!kmv && kmv > 0
  const save = async () => {
    const g: Goal = { id: goal?.id ?? String(Date.now()), kind, ...(kind === 'time' ? { dist, seconds: secs } : { km: kmv }), deadline: deadline || undefined }
    await setSetting('goals', goal ? goals.map((x) => (x.id === goal.id ? g : x)) : [...goals, g])
    onClose()
  }
  return (
    <Sheet title={goal ? 'Edytuj cel' : 'Nowy cel'} onClose={onClose}>
      <Seg value={kind} onChange={setKind} options={[{ value: 'time', label: 'Czas' }, { value: 'weekKm', label: 'km / tydzień' }, { value: 'monthKm', label: 'km / miesiąc' }]} />
      {kind === 'time' ? (
        <>
          <div className="chips">
            {DISTANCES.filter((d) => d.key !== '400').map((d) => (
              <button key={d.key} className={'chip' + (dist === d.key ? ' on' : '')} onClick={() => setDist(d.key)}>{d.label}</button>
            ))}
          </div>
          <Field label="Czas poniżej" hint="np. 19:00 albo 1:35:00">
            <input className="input" inputMode="numeric" value={time} placeholder="19:00" onChange={(e) => setTime(e.target.value.replace(/[^0-9:]/g, ''))} />
          </Field>
          {secs && secs > 30 ? <p className="small muted">To tempo {pace(secs / (DIST_M[dist] / 1000))} /km.</p> : null}
        </>
      ) : (
        <Field label="Kilometry">
          <NumInput value={kmv} onChange={setKm} ariaLabel="Kilometry" />
        </Field>
      )}
      <Field label="Termin (opcjonalnie)">
        <input className="input" type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
      </Field>
      <button className="btn primary lg block" disabled={!valid} onClick={save}>Zapisz cel</button>
      {goal && (
        <button className="btn danger block" onClick={async () => { await setSetting('goals', goals.filter((x) => x.id !== goal.id)); onClose() }}>Usuń cel</button>
      )}
    </Sheet>
  )
}

export function Progress() {
  const runs = useRuns()
  const goals = useGoals()
  const hist = useRecords(runs)
  const [per, setPer] = useState<'week' | 'month'>('week')
  const [edit, setEdit] = useState<Goal | null | 'new'>(null)
  const form = useMemo(() => (runs ? formSeries(runs, 90) : []), [runs])
  const preds = useMemo(() => (runs ? predictions(runs) : []), [runs])
  if (!runs) return <div className="page" />
  if (!runs.length)
    return (
      <div className="page">
        <PageHead title="Postęp" />
        <div className="card"><Empty icon="chart">Po pobraniu biegów zobaczysz tu kilometraż, formę i prognozy.</Empty></div>
      </div>
    )
  const today = isoDate()
  const buckets = per === 'week' ? weekly(runs, 12) : monthly(runs, 12)
  const weekGoal = goals.find((g) => (per === 'week' ? g.kind === 'weekKm' : g.kind === 'monthKm'))
  const avg = buckets.slice(0, -1).reduce((a, b) => a + b.km, 0) / Math.max(1, buckets.length - 1)
  const last = form[form.length - 1]
  const formWord = !last ? '' : last.form > 5 ? 'wypoczęty – dobry moment na start albo mocny trening' : last.form < -20 ? 'mocno zmęczony – czas na lżejsze dni' : last.form < -8 ? 'pod obciążeniem – normalne w okresie budowania' : 'w równowadze'

  return (
    <div className="page">
      <PageHead title="Postęp" />

      <Section title="Cele" right={<button onClick={() => setEdit('new')}>Dodaj</button>}>
        {goals.length === 0 ? (
          <button className="card row" onClick={() => setEdit('new')} style={{ textAlign: 'left' }}>
            <Icon name="target" />
            <span className="spacer">Dodaj cel, np. 5 km poniżej 19:00 albo 30 km tygodniowo.</span>
            <Icon name="plus" />
          </button>
        ) : (
          goals.map((g) => <GoalRow key={g.id} g={g} runs={runs} onEdit={() => setEdit(g)} />)
        )}
      </Section>

      <Section title="Kilometraż">
        <Seg value={per} onChange={setPer} options={[{ value: 'week', label: 'Tygodnie' }, { value: 'month', label: 'Miesiące' }]} />
        <div className="card stack">
          <Bars
            items={buckets.map((b, i) => ({ label: per === 'week' ? `${Number(b.key.slice(8))}.${b.key.slice(5, 7)}` : monthShort(b.key), value: b.km, now: i === buckets.length - 1 }))}
            target={weekGoal?.km}
          />
          <div className="small muted">
            Średnio {num(avg, 1)} km {per === 'week' ? 'tygodniowo' : 'miesięcznie'} (bez bieżącego). {per === 'week' ? `Ten tydzień: ${num(buckets[buckets.length - 1].km, 1)} km.` : ''}
          </div>
        </div>
      </Section>

      {form.length > 1 && (
        <Section title="Forma">
          <div className="card stack">
            <div className="legend">
              <span><i style={{ background: 'var(--lane)' }} />kondycja</span>
              <span><i style={{ background: 'var(--hr)' }} />zmęczenie</span>
              <span><i style={{ background: 'var(--gold)' }} />forma</span>
            </div>
            <Chart
              series={[
                { x: form.map((_, i) => i), y: form.map((f) => f.fitness), color: 'var(--lane)', fill: true },
                { x: form.map((_, i) => i), y: form.map((f) => f.fatigue), color: 'var(--hr)' },
                { x: form.map((_, i) => i), y: form.map((f) => f.form), color: 'var(--gold)' },
              ]}
              height={170}
              yFmt={(v) => num(v, 0)}
              xFmt={(x) => fmtDate(addDays(today, Math.round(x) - form.length + 1))}
              readFmt={(x, ys) => `${fmtDate(addDays(today, Math.round(x) - form.length + 1))} · ${ys.map((v) => (v === undefined ? '–' : num(v, 0))).join(' / ')}`}
            />
            <p className="small">
              Teraz jesteś <b>{formWord}</b> (forma {num(last.form, 0)}).
            </p>
            <p className="tiny muted">
              Kondycja = średnie obciążenie z ok. 6 tygodni, zmęczenie = z ostatniego tygodnia, forma = kondycja − zmęczenie. Obciążenie liczone z czasu i tętna. <Link to="/slownik" style={{ textDecoration: 'underline' }}>Więcej w słowniku</Link>
            </p>
          </div>
        </Section>
      )}

      {preds.length > 0 && (
        <Section title="Prognoza wyników">
          <div className="card flush">
            <table className="table">
              <thead><tr><th>dystans</th><th>prognoza</th><th>tempo</th><th>rekord</th></tr></thead>
              <tbody>
                {preds.map((p) => {
                  const rec = hist?.[p.key][hist[p.key].length - 1]
                  return (
                    <tr key={p.key}>
                      <td>{DIST_LABEL[p.key]}</td>
                      <td className="num">{dur(p.t)}</td>
                      <td className="num muted">{pace(p.t / (DIST_M[p.key] / 1000))}</td>
                      <td className="num muted">{rec ? dur(rec.value) : '–'}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="tiny muted">
            Z najlepszych wyników z ostatnich 4 miesięcy (np. {DIST_LABEL[preds[0].basis.key]} {dur(preds[0].basis.t)} z {fmtDate(preds[0].basis.date)}), wzorem Riegela. Maraton bez regularnych długich wybiegań zwykle wychodzi wolniej niż prognoza.
          </p>
        </Section>
      )}

      {edit && <GoalSheet goal={edit === 'new' ? null : edit} goals={goals} onClose={() => setEdit(null)} />}
    </div>
  )
}
