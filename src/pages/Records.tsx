import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { Chart } from '../components/Chart'
import { Icon } from '../components/Icon'
import { Empty, PageHead, Seg } from '../components/ui'
import { DISTANCES } from '../lib/efforts'
import { agoBetween, dur, gap, fmtDate, isoDate, km, num, pace, paceOf } from '../lib/format'
import { useRuns } from '../lib/hooks'
import { recordHistory, type PR, type RecordKey } from '../lib/records'

const LABELS: Record<RecordKey, string> = { ...Object.fromEntries(DISTANCES.map((d) => [d.key, d.label])), longest: 'Najdłuższy bieg' } as Record<RecordKey, string>
const METERS: Partial<Record<RecordKey, number>> = Object.fromEntries(DISTANCES.map((d) => [d.key, d.m]))

function RecordCard({ k, hist }: { k: RecordKey; hist: PR[] }) {
  const [open, setOpen] = useState(false)
  const cur = hist[hist.length - 1]
  const isLong = k === 'longest'
  const fmt = (v: number) => (isLong ? `${km(v)} km` : dur(v))
  return (
    <div className="card stack" style={{ gap: 8 }}>
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="spacer">
          <div className="muted small" style={{ fontWeight: 600 }}>{LABELS[k]}</div>
          <Link to={`/bieg/${cur.runId}`} className="big" style={{ fontSize: 44, display: 'block' }}>{fmt(cur.value)}</Link>
          <div className="small muted">
            {fmtDate(cur.date, true)}
            {!isLong && ` · ${pace(paceOf(METERS[k]!, cur.value))} /km`}
          </div>
        </div>
        <Icon name="trophy" size={26} className="gold-ic" />
      </div>
      {cur.prev && (
        <div className="small">
          {isLong ? `o ${km(cur.value - cur.prev.value, 1)} km dłużej` : `o ${gap(cur.prev.value - cur.value)} szybciej`} niż {fmt(cur.prev.value)} z {fmtDate(cur.prev.date, true)} ({agoBetween(cur.prev.date, cur.date)})
        </div>
      )}
      {hist.length > 1 && (
        <button className="btn small" style={{ alignSelf: 'flex-start' }} onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? 'Ukryj historię' : `Historia rekordów (${hist.length})`}
        </button>
      )}
      {open && (
        <div className="stack">
          {hist.length > 2 && (
            <Chart
              series={[{ x: hist.map((p) => new Date(p.date).getTime()), y: hist.map((p) => (isLong ? p.value / 1000 : p.value)), color: 'var(--gold)' }]}
              invert={!isLong}
              height={120}
              yFmt={(v) => (isLong ? num(v, 0) : dur(v))}
              xFmt={(x) => fmtDate(isoDate(new Date(x)), true)}
            />
          )}
          <div className="card flush">
            {[...hist].reverse().map((p) => (
              <Link key={p.runId} to={`/bieg/${p.runId}`} className="run-row">
                <div className="main">
                  <div className="num" style={{ fontSize: 18 }}>{fmt(p.value)}</div>
                  <div className="meta">{fmtDate(p.date, true)}</div>
                </div>
                {p.prev && <span className="num faster small">{isLong ? `+${km(p.value - p.prev.value, 1)} km` : `−${gap(p.prev.value - p.value)}`}</span>}
                <Icon name="chev" size={18} />
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

export function Records() {
  const runs = useRuns()
  const [range, setRange] = useState<'all' | 'year'>('all')
  const hist = useMemo(() => {
    if (!runs) return undefined
    const from = Date.now() - 365 * 864e5
    return recordHistory(range === 'all' ? runs : runs.filter((r) => r.start >= from))
  }, [runs, range])
  if (!runs || !hist) return <div className="page" />
  const keys = ([...DISTANCES.map((d) => d.key), 'longest'] as RecordKey[]).filter((k) => hist[k].length)
  return (
    <div className="page">
      <PageHead title="Rekordy" sub="Najszybsze odcinki z każdego biegu – także ze środka dłuższych biegów." />
      <Seg value={range} onChange={setRange} options={[{ value: 'all', label: 'Wszech czasów' }, { value: 'year', label: 'Ostatnie 12 miesięcy' }]} />
      {keys.length === 0 ? (
        <div className="card">
          <Empty icon="trophy">Rekordy pojawią się po pobraniu biegów z Garmina.</Empty>
        </div>
      ) : (
        keys.map((k) => <RecordCard key={k + range} k={k} hist={hist[k]} />)
      )}
    </div>
  )
}
