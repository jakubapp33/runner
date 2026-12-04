import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Chart } from '../components/Chart'
import { Icon } from '../components/Icon'
import { RouteMap } from '../components/RouteMap'
import { Empty, Section, Sheet, Stat, TopBar, TypeTag } from '../components/ui'
import { db } from '../db/db'
import { hardestMoments, kmSplits, seriesByDistance } from '../lib/analysis'
import { TYPE_INFO, TYPES, runType } from '../lib/classify'
import { DISTANCES, DIST_LABEL } from '../lib/efforts'
import { agoBetween, delta, dur, gap, fmtDate, fmtDay, km, num, pace, paceOf, timeOfDay } from '../lib/format'
import { decodePolyline } from '../lib/geo'
import { useHr, useRecords, useRuns } from '../lib/hooks'
import { prsInRun } from '../lib/records'
import { refetchRun } from '../lib/sync'
import { hrZones, timeInZones } from '../lib/zones'
import type { DistKey, Run, RunType, Split } from '../types'

export function SplitsTable({ splits }: { splits: Split[] }) {
  const full = splits.filter((s) => s.dist >= 900)
  const fastest = full.length ? Math.min(...full.map((s) => s.pace)) : 0
  const slowest = full.length ? Math.max(...full.map((s) => s.pace)) : 0
  const range = Math.max(1, slowest - fastest)
  return (
    <div className="card flush table-scroll">
      <table className="table">
        <thead>
          <tr>
            <th>km</th>
            <th className="bar-cell">tempo</th>
            <th>tętno</th>
            <th>↑↓ m</th>
          </tr>
        </thead>
        <tbody>
          {splits.map((s) => (
            <tr key={s.km}>
              <td className="num">{s.dist < 990 ? num(s.dist / 1000, 2) : s.km}</td>
              <td className="bar-cell">
                <div className={'pace-bar' + (s.pace === fastest && full.length > 1 ? ' best' : '')}>
                  <span className="num" style={{ minWidth: 34 }}>{pace(s.pace)}</span>
                  {/* szybszy km = dłuższy pasek */}
                  <i style={{ width: `${20 + (1 - (Math.min(s.pace, slowest) - fastest) / range) * 60}%` }} />
                </div>
              </td>
              <td className="num" style={{ color: 'var(--hr)' }}>{s.hr ?? '–'}</td>
              <td className="num muted">
                {s.elevGain || s.elevLoss ? `+${Math.round(s.elevGain)} −${Math.round(s.elevLoss)}` : '–'}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function RunDetail() {
  const { id } = useParams()
  const runId = Number(id)
  const nav = useNavigate()
  const run = useLiveQuery(() => db.runs.get(runId), [runId])
  const streams = useLiveQuery(async () => (await db.streams.get(runId)) ?? null, [runId])
  const runs = useRuns()
  const hist = useRecords(runs)
  const hr = useHr(runs)
  const [sheet, setSheet] = useState<'type' | 'compare' | null>(null)
  const [cursor, setCursor] = useState<number | null>(null)
  const [hl, setHl] = useState<DistKey | null>(null)
  const [busy, setBusy] = useState(false)

  const splits = useMemo(() => (streams ? kmSplits(streams) : run?.stravaSplits ?? []), [streams, run?.stravaSplits])
  const series = useMemo(() => (streams ? seriesByDistance(streams) : []), [streams])
  const moments = useMemo(() => (streams ? hardestMoments(streams, splits) : []), [streams, splits])
  const latlng = useMemo(() => streams?.latlng ?? (run?.polyline ? decodePolyline(run.polyline) : undefined), [streams, run?.polyline])
  const zones = useMemo(() => hrZones(hr), [hr])
  const zt = useMemo(() => (streams ? timeInZones(streams, zones) : null), [streams, zones])

  if (run === undefined || streams === undefined) return <div className="page" />
  if (!run)
    return (
      <div className="page">
        <TopBar title="Bieg" />
        <Empty icon="run">Nie ma takiego biegu.</Empty>
      </div>
    )

  const t = runType(run)
  const prs = hist ? prsInRun(hist, run.id) : []
  const beaten = prs.filter((p) => p.prev)
  const avgPace = paceOf(run.distance, run.moving)

  // punkt na mapie dla kursora wykresu (km)
  const markerAt = (() => {
    if (cursor === null || !streams?.latlng || !streams.distance) return null
    const m = cursor * 1000
    let i = 0
    while (i + 1 < streams.distance.length && streams.distance[i] < m) i++
    return streams.latlng[i]
  })()
  const highlight = (() => {
    if (!hl || !streams?.latlng || !streams.distance) return undefined
    const e = run.efforts?.[hl]
    if (!e || e.from < 0) return undefined
    const len = DISTANCES.find((d) => d.key === hl)!.m
    return streams.latlng.filter((_, i) => streams.distance![i] >= e.from && streams.distance![i] <= e.from + len)
  })()

  const halves = (() => {
    if (!streams?.distance) return null
    const d = streams.distance
    const total = d[d.length - 1]
    let i = 0
    while (i + 1 < d.length && d[i] < total / 2) i++
    const first = streams.time[i] - streams.time[0]
    const second = streams.time[streams.time.length - 1] - streams.time[i]
    return { first, second }
  })()

  const efforts = DISTANCES.filter((d) => run.efforts?.[d.key])
  const cmpCandidates = (runs ?? []).filter((r) => r.id !== run.id && Math.abs(r.distance - run.distance) < run.distance * 0.2).slice(0, 20)

  return (
    <div className="page">
      <TopBar title={run.name} />
      <div className="row wrap" style={{ marginTop: -10 }}>
        <span className="muted small">{fmtDay(run.date)}, {timeOfDay(run.local)}</span>
        <div className="spacer" />
        <TypeTag type={t} onClick={() => setSheet('type')} />
      </div>

      <div className="hero-num">
        <span className="big">{km(run.distance)}</span>
        <span className="unit">km</span>
      </div>
      <div className="card">
        <div className="stats">
          <Stat v={dur(run.moving)} l={run.elapsed - run.moving > 60 ? `czas (z postojami ${dur(run.elapsed)})` : 'czas'} />
          <Stat v={pace(avgPace)} unit="/km" l="średnie tempo" />
          <Stat v={run.avgHr ? Math.round(run.avgHr) : '–'} unit={run.avgHr ? 'bpm' : undefined} l={run.maxHr ? `tętno (max ${Math.round(run.maxHr)})` : 'tętno'} color="var(--hr)" />
          <Stat v={Math.round(run.elevGain)} unit="m" l="w górę" />
          <Stat v={run.cadence ?? '–'} unit={run.cadence ? 'spm' : undefined} l="kadencja" />
          <Stat v={halves ? delta(halves.second - halves.first) : '–'} l={halves ? (halves.second < halves.first ? 'negative split' : '2. połowa vs 1.') : 'połowy'} />
        </div>
      </div>

      {beaten.length > 0 && (
        <div className="card gold stack">
          {beaten.map((p) => (
            <div key={p.key} className="row" style={{ alignItems: 'flex-start' }}>
              <Icon name="trophy" className="gold-ic" />
              <div>
                <b>
                  {p.key === 'longest' ? `Najdłuższy bieg: ${km(p.value)} km` : `Rekord ${DIST_LABEL[p.key as DistKey]}: ${dur(p.value)}`}
                </b>
                <div className="small muted">
                  {p.key === 'longest' ? `o ${km(p.value - p.prev!.value, 1)} km dłużej` : `o ${gap(p.prev!.value - p.value)} szybciej`} niż {p.key === 'longest' ? `${km(p.prev!.value, 1)} km` : dur(p.prev!.value)}{' '}
                  <Link to={`/bieg/${p.prev!.runId}`} style={{ textDecoration: 'underline' }}>z {fmtDate(p.prev!.date, true)}</Link> ({agoBetween(p.prev!.date, run.date)})
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {latlng && latlng.length > 1 && !run.trainer ? (
        <div className="stack">
          <RouteMap tracks={[{ latlng, color: '#2456c7' }]} highlight={highlight} marker={markerAt} />
          {efforts.length > 0 && streams?.latlng && (
            <div className="chips" aria-label="Pokaż na mapie najlepszy odcinek">
              {efforts.filter((d) => (run.efforts?.[d.key]?.from ?? -1) >= 0).map((d) => (
                <button key={d.key} className={'chip' + (hl === d.key ? ' on' : '')} onClick={() => setHl(hl === d.key ? null : d.key)}>
                  Najlepsze {d.label}
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="banner">
          <Icon name="map" size={18} />
          {run.trainer ? 'Bieg na bieżni – bez mapy.' : 'Brak trasy GPS dla tego biegu.'}
        </div>
      )}

      {series.length > 1 && (
        <Section title="Wykresy">
          <div className="card stack" style={{ gap: 16 }}>
            <Chart title="Tempo" series={[{ x: series.map((p) => p.x), y: series.map((p) => p.pace), color: 'var(--lane)', fill: true }]} invert yFmt={pace} xFmt={(x) => `${num(x, 1)} km`} onCursor={setCursor} readFmt={(x, ys) => `${num(x, 2)} km · ${ys[0] ? pace(ys[0]) : '–'} /km`} />
            {series.some((p) => p.hr) && (
              <Chart title="Tętno" series={[{ x: series.map((p) => p.x), y: series.map((p) => p.hr), color: 'var(--hr)' }]} yFmt={(v) => String(Math.round(v))} xFmt={(x) => `${num(x, 1)} km`} onCursor={setCursor} readFmt={(x, ys) => `${num(x, 2)} km · ${ys[0] ?? '–'} bpm`} />
            )}
            {series.some((p) => p.alt !== undefined) && (
              <Chart title="Wysokość" height={110} series={[{ x: series.map((p) => p.x), y: series.map((p) => p.alt), color: 'var(--alt)', fill: true }]} yFmt={(v) => `${Math.round(v)}`} xFmt={(x) => `${num(x, 1)} km`} onCursor={setCursor} readFmt={(x, ys) => `${num(x, 2)} km · ${ys[0] !== undefined ? Math.round(ys[0]) : '–'} m n.p.m.`} />
            )}
            <p className="tiny muted">Przesuń palcem po wykresie – na mapie pokaże się to miejsce.</p>
          </div>
        </Section>
      )}

      {splits.length > 0 && (
        <Section title="Kilometr po kilometrze">
          <SplitsTable splits={splits} />
        </Section>
      )}

      {moments.length > 0 && (
        <Section title="Najtrudniejsze momenty">
          <div className="card flush">
            {moments.map((m, i) => (
              <div key={i} className="run-row" style={{ cursor: 'default' }}>
                <div className="thumb" aria-hidden="true" style={{ color: m.kind === 'hr' ? 'var(--hr)' : m.kind === 'climb' ? 'var(--alt)' : 'var(--lane)' }}>
                  <Icon name={m.kind === 'hr' ? 'heart' : m.kind === 'climb' ? 'mountain' : m.kind === 'drift' ? 'heart' : 'clock'} />
                </div>
                <div className="main">
                  <div className="name">{m.title}</div>
                  <div className="small muted" style={{ whiteSpace: 'normal' }}>{m.where}</div>
                </div>
                <div className="num" style={{ textAlign: 'right', maxWidth: '45%' }}>{m.value}</div>
              </div>
            ))}
          </div>
        </Section>
      )}

      {zt && zt.some((x) => x > 0) && (
        <Section title="Strefy tętna">
          <div className="card stack">
            <div className="zonebar" role="img" aria-label="Czas w strefach tętna">
              {zt.map((s, i) => <i key={i} className={`zone-c${i + 1}`} style={{ width: `${(s / zt.reduce((a, b) => a + b, 0)) * 100}%` }} />)}
            </div>
            {zones.map((z, i) => (
              <div key={z.n} className="row small">
                <i className={`zone-c${i + 1}`} style={{ width: 10, height: 10, borderRadius: 3 }} />
                <span className="spacer">{z.name} <span className="muted tiny">{z.lo}–{z.hi}</span></span>
                <span className="num">{dur(zt[i])}</span>
                <span className="num muted" style={{ width: 40, textAlign: 'right' }}>{Math.round((zt[i] / Math.max(1, zt.reduce((a, b) => a + b, 0))) * 100)}%</span>
              </div>
            ))}
          </div>
        </Section>
      )}

      {efforts.length > 0 && hist && (
        <Section title="Najlepsze odcinki w tym biegu">
          <div className="card flush">
            <table className="table">
              <thead>
                <tr><th>dystans</th><th>czas</th><th>tempo</th><th>do rekordu</th></tr>
              </thead>
              <tbody>
                {efforts.map((d) => {
                  const e = run.efforts![d.key]!
                  const rec = hist[d.key][hist[d.key].length - 1]
                  const diff = rec ? e.t - rec.value : 0
                  return (
                    <tr key={d.key}>
                      <td>{d.label}</td>
                      <td className="num">{dur(e.t)}</td>
                      <td className="num muted">{pace(paceOf(d.m, e.t))}</td>
                      <td className={'num ' + (diff <= 0.05 ? 'faster' : '')}>{diff <= 0.05 ? 'rekord' : delta(diff)}</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      {run.laps && run.laps.length > 1 && (
        <Section title="Okrążenia (z zegarka)">
          <div className="card flush table-scroll">
            <table className="table">
              <thead>
                <tr><th>#</th><th>dystans</th><th>czas</th><th>tempo</th><th>tętno</th></tr>
              </thead>
              <tbody>
                {run.laps.map((l, i) => (
                  <tr key={i}>
                    <td className="num">{i + 1}</td>
                    <td className="num">{l.distance >= 1000 ? `${km(l.distance)} km` : `${Math.round(l.distance)} m`}</td>
                    <td className="num">{dur(l.elapsed)}</td>
                    <td className="num">{pace(paceOf(l.distance, l.moving))}</td>
                    <td className="num" style={{ color: 'var(--hr)' }}>{l.avgHr ? Math.round(l.avgHr) : '–'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Section>
      )}

      <div className="stack">
        <button className="btn block" onClick={() => setSheet('compare')}>
          <Icon name="swap" size={18} /> Porównaj z innym biegiem
        </button>
        {!run.demo && (
          <>
            <a className="btn block" href={`https://connect.garmin.com/modern/activity/${run.id}`} target="_blank" rel="noreferrer">Zobacz w Garmin Connect</a>
            <button className="btn block" disabled={busy} onClick={async () => { setBusy(true); try { await refetchRun(run.id) } catch { /* limit lub brak sieci */ } setBusy(false) }}>
              <Icon name="refresh" size={18} /> {busy ? 'Pobieram…' : 'Pobierz ponownie z Garmina'}
            </button>
          </>
        )}
      </div>

      {sheet === 'type' && <TypeSheet run={run} onClose={() => setSheet(null)} />}
      {sheet === 'compare' && (
        <Sheet title="Porównaj z…" onClose={() => setSheet(null)}>
          <p className="small muted">Biegi o podobnym dystansie, od najnowszych.</p>
          {cmpCandidates.length === 0 && <p className="muted">Brak biegów o podobnym dystansie.</p>}
          {cmpCandidates.map((r) => (
            <button key={r.id} className="option" onClick={() => nav(`/porownaj?a=${r.id}&b=${run.id}`)}>
              <div className="spacer">
                <b>{r.name}</b>
                <div className="small muted">{fmtDate(r.date, true)} · {km(r.distance, 1)} km · {pace(paceOf(r.distance, r.moving))} /km</div>
              </div>
              <TypeTag type={runType(r)} />
            </button>
          ))}
        </Sheet>
      )}
    </div>
  )
}

function TypeSheet({ run, onClose }: { run: Run; onClose: () => void }) {
  const set = async (t: RunType | undefined) => {
    await db.runs.update(run.id, { type: t })
    onClose()
  }
  const auto = run.autoType ?? 'easy'
  return (
    <Sheet title="Typ biegu" onClose={onClose}>
      <div className="card small">
        <b>Rozpoznano: {TYPE_INFO[auto].label}</b>
        {run.typeReasons?.length ? <ul style={{ margin: '6px 0 0', paddingLeft: 18 }}>{run.typeReasons.map((r, i) => <li key={i} className="muted">{r}</li>)}</ul> : null}
      </div>
      <button className={'option' + (!run.type ? ' on' : '')} onClick={() => set(undefined)}>
        <div><b>Automatycznie</b><div className="small muted">{TYPE_INFO[auto].label}</div></div>
      </button>
      {TYPES.map((t) => (
        <button key={t} className={'option' + (run.type === t ? ' on' : '')} onClick={() => set(t)}>
          <i style={{ width: 14, height: 5, borderRadius: 3, background: TYPE_INFO[t].color, marginTop: 9, flex: 'none' }} />
          <div>
            <b>{TYPE_INFO[t].label}</b>
            <div className="small muted">{TYPE_INFO[t].slang}</div>
          </div>
        </button>
      ))}
      <Link to="/slownik" className="btn block" onClick={onClose}>Co oznaczają te nazwy? Słownik biegacza</Link>
    </Sheet>
  )
}
