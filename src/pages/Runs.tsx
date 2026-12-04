import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Icon } from '../components/Icon'
import { RouteThumb } from '../components/RouteMap'
import { SyncBanner } from '../components/SyncBanner'
import { Empty, PageHead, TypeTag } from '../components/ui'
import { TYPE_INFO, TYPES, runType } from '../lib/classify'
import { decodePolyline } from '../lib/geo'
import { dur, fmtDay, isoDate, km, monthName, num, pace, paceOf, plural, timeOfDay, weekStart } from '../lib/format'
import { useRecords, useRuns } from '../lib/hooks'
import type { PR, RecordKey } from '../lib/records'
import { syncNow, useSync } from '../lib/sync'
import type { Run, RunType } from '../types'

function RunRow({ run, prs, selected, onClick }: { run: Run; prs: PR[]; selected?: boolean; onClick: () => void }) {
  const latlng = useMemo(() => (run.polyline ? decodePolyline(run.polyline) : undefined), [run.polyline])
  const t = runType(run)
  const best = prs.filter((p) => p.key !== 'longest' && p.prev)
  return (
    <button className={'run-row' + (selected ? ' sel' : '')} onClick={onClick}>
      {selected !== undefined ? (
        <div className="thumb" aria-hidden="true" style={selected ? { background: 'var(--lane)', color: 'var(--lane-ink)' } : undefined}>
          <Icon name={selected ? 'check' : 'plus'} />
        </div>
      ) : (
        <RouteThumb latlng={latlng} />
      )}
      <div className="main">
        <div className="name">{run.name}</div>
        <div className="meta">
          <span>{fmtDay(run.date)}, {timeOfDay(run.local)}</span>
          <TypeTag type={t} />
          {best.length > 0 && (
            <span className="pr-badge">
              <Icon name="trophy" size={13} /> rekord
            </span>
          )}
        </div>
        <div className="meta">
          <span className="num">{pace(paceOf(run.distance, run.moving))} /km</span>
          <span className="num">{dur(run.moving)}</span>
          {run.avgHr ? <span className="num">{Math.round(run.avgHr)} bpm</span> : null}
        </div>
      </div>
      <div className="dist">
        <span className="big">{km(run.distance, 1)}</span>
        <small>km</small>
      </div>
    </button>
  )
}

export function Runs() {
  const runs = useRuns()
  const hist = useRecords(runs)
  const nav = useNavigate()
  const sync = useSync()
  const [filter, setFilter] = useState<RunType | 'all'>('all')
  const [limit, setLimit] = useState(60)
  const [pick, setPick] = useState<number[] | null>(null)

  const prMap = useMemo(() => {
    const m = new Map<number, PR[]>()
    if (hist) for (const k of Object.keys(hist) as RecordKey[]) for (const p of hist[k]) m.set(p.runId, [...(m.get(p.runId) ?? []), p])
    return m
  }, [hist])

  if (!runs) return <div className="page" />
  const today = isoDate()
  const wk = weekStart(today)
  const thisWeek = runs.filter((r) => r.date >= wk)
  const thisMonth = runs.filter((r) => r.date.slice(0, 7) === today.slice(0, 7))
  const shown = runs.filter((r) => filter === 'all' || runType(r) === filter)
  const present = TYPES.filter((t) => runs.some((r) => runType(r) === t))

  const groups: { month: string; runs: Run[] }[] = []
  for (const r of shown.slice(0, limit)) {
    const m = r.date.slice(0, 7)
    if (groups[groups.length - 1]?.month !== m) groups.push({ month: m, runs: [] })
    groups[groups.length - 1].runs.push(r)
  }

  const togglePick = (id: number) => {
    const p = pick ?? []
    const next = p.includes(id) ? p.filter((x) => x !== id) : [...p, id].slice(-2)
    if (next.length === 2) nav(`/porownaj?a=${next[0]}&b=${next[1]}`)
    else setPick(next)
  }

  return (
    <div className="page">
      <PageHead
        title="Biegi"
        sub={runs.length ? `${runs.length} ${plural(runs.length, 'bieg', 'biegi', 'biegów')}, ${num(runs.reduce((a, r) => a + r.distance, 0) / 1000, 0)} km` : undefined}
        right={
          runs.length > 0 && (
            <button className="icon-btn" aria-label="Pobierz nowe biegi z Garmina" onClick={() => syncNow()} disabled={sync.running}>
              <Icon name="refresh" />
            </button>
          )
        }
      />
      <SyncBanner />
      {runs.length === 0 ? (
        <div className="card">
          <Empty icon="run">
            <p style={{ marginBottom: 12 }}>Tu pojawią się twoje biegi z Garmina – wszystkie, także te sprzed lat.</p>
            <Link className="btn primary block" to="/polacz">Połącz z Garminem</Link>
          </Empty>
        </div>
      ) : (
        <>
          <div className="card">
            <div className="stats">
              <div className="stat">
                <span className="v big" style={{ fontSize: 34 }}>{km(thisWeek.reduce((a, r) => a + r.distance, 0), 1)}</span>
                <span className="l">km w tym tygodniu</span>
              </div>
              <div className="stat">
                <span className="v big" style={{ fontSize: 34 }}>{km(thisMonth.reduce((a, r) => a + r.distance, 0), 0)}</span>
                <span className="l">km w tym miesiącu</span>
              </div>
              <div className="stat">
                <span className="v big" style={{ fontSize: 34 }}>{thisWeek.length}</span>
                <span className="l">{plural(thisWeek.length, 'bieg', 'biegi', 'biegów')} w tygodniu</span>
              </div>
            </div>
          </div>

          <div className="row">
            <div className="spacer" />
            <button className={'chip' + (pick ? ' on' : '')} onClick={() => setPick(pick ? null : [])}>
              <Icon name="swap" size={16} />
              {pick ? `Wybierz ${2 - pick.length} ${pick.length ? 'bieg' : 'biegi'}` : 'Porównaj dwa biegi'}
            </button>
          </div>
          <div className="chips" role="toolbar" aria-label="Filtr typu biegu">
            <button className={'chip' + (filter === 'all' ? ' on' : '')} onClick={() => setFilter('all')}>Wszystkie</button>
            {present.map((t) => (
              <button key={t} className={'chip' + (filter === t ? ' on' : '')} onClick={() => setFilter(t)}>
                {TYPE_INFO[t].label}
              </button>
            ))}
          </div>

          {groups.map((g) => (
            <div key={g.month} className="stack" style={{ gap: 6 }}>
              <div className="month">
                <span>{monthName(g.month)}</span>
                <span>{num(g.runs.reduce((a, r) => a + r.distance, 0) / 1000, 0)} km</span>
              </div>
              <div className="card flush">
                {g.runs.map((r) => (
                  <RunRow key={r.id} run={r} prs={prMap.get(r.id) ?? []} selected={pick ? pick.includes(r.id) : undefined} onClick={() => (pick ? togglePick(r.id) : nav(`/bieg/${r.id}`))} />
                ))}
              </div>
            </div>
          ))}
          {shown.length > limit && (
            <button className="btn block" onClick={() => setLimit(limit + 100)}>Pokaż starsze biegi</button>
          )}
        </>
      )}
    </div>
  )
}
