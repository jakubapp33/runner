import { useLiveQuery } from 'dexie-react-hooks'
import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Chart } from '../components/Chart'
import { RouteMap } from '../components/RouteMap'
import { Empty, Field, Section, TopBar, TypeTag } from '../components/ui'
import { db } from '../db/db'
import { kmSplits, seriesByDistance } from '../lib/analysis'
import { runType } from '../lib/classify'
import { compareRuns } from '../lib/compare'
import { delta, dur, fmtDate, km, num, pace, paceOf } from '../lib/format'
import { decodePolyline } from '../lib/geo'
import { useRuns } from '../lib/hooks'
import type { Run, Streams } from '../types'

const CA = '#2456c7'
const CB = '#e0731f'

function useRunData(id: number) {
  return useLiveQuery(async () => {
    if (!id) return null
    const run = await db.runs.get(id)
    if (!run) return null
    const streams = (await db.streams.get(id)) ?? null
    return { run, streams }
  }, [id])
}

function splitsOf(run: Run, s: Streams | null) {
  return s ? kmSplits(s) : run.stravaSplits ?? []
}

export function Compare() {
  const [q, setQ] = useSearchParams()
  const ida = Number(q.get('a') ?? 0)
  const idb = Number(q.get('b') ?? 0)
  const runs = useRuns()
  const A = useRunData(ida)
  const B = useRunData(idb)

  const data = useMemo(() => {
    if (!A || !B) return null
    const sa = splitsOf(A.run, A.streams)
    const sb = splitsOf(B.run, B.streams)
    return { sa, sb, cmp: compareRuns(A.run, B.run, sa, sb), pa: A.streams ? seriesByDistance(A.streams) : [], pb: B.streams ? seriesByDistance(B.streams) : [] }
  }, [A, B])

  const picker = (key: 'a' | 'b', value: number) => (
    <Field label={key === 'a' ? 'Bieg A' : 'Bieg B'}>
      <select className="input" value={value || ''} onChange={(e) => { q.set(key, e.target.value); setQ(q, { replace: true }) }}>
        <option value="">Wybierz bieg…</option>
        {runs?.map((r) => (
          <option key={r.id} value={r.id}>{fmtDate(r.date, true)} – {km(r.distance, 1)} km – {r.name}</option>
        ))}
      </select>
    </Field>
  )

  if (!runs) return <div className="page" />
  return (
    <div className="page">
      <TopBar title="Porównanie" />
      {runs.length < 2 ? (
        <Empty icon="swap">Do porównania potrzebne są co najmniej dwa biegi.</Empty>
      ) : (
        <div className="grid2">
          {picker('a', ida)}
          {picker('b', idb)}
        </div>
      )}
      {A && B && data && (
        <>
          <div className="card flush">
            <table className="table">
              <thead>
                <tr>
                  <th />
                  <th style={{ color: CA }}>A</th>
                  <th style={{ color: CB }}>B</th>
                  <th>B − A</th>
                </tr>
              </thead>
              <tbody>
                <tr><td>Data</td><td><Link to={`/bieg/${A.run.id}`}>{fmtDate(A.run.date, true)}</Link></td><td><Link to={`/bieg/${B.run.id}`}>{fmtDate(B.run.date, true)}</Link></td><td /></tr>
                <tr><td>Typ</td><td><TypeTag type={runType(A.run)} /></td><td><TypeTag type={runType(B.run)} /></td><td /></tr>
                <tr><td>Dystans</td><td className="num">{km(A.run.distance)}</td><td className="num">{km(B.run.distance)}</td><td className="num muted">{`${B.run.distance < A.run.distance ? '−' : '+'}${num(Math.abs(B.run.distance - A.run.distance) / 1000, 2)}`}</td></tr>
                <tr><td>Czas</td><td className="num">{dur(A.run.moving)}</td><td className="num">{dur(B.run.moving)}</td><td className="num muted">{delta(B.run.moving - A.run.moving)}</td></tr>
                <tr>
                  <td>Tempo</td>
                  <td className="num">{pace(paceOf(A.run.distance, A.run.moving))}</td>
                  <td className="num">{pace(paceOf(B.run.distance, B.run.moving))}</td>
                  {(() => { const d = paceOf(B.run.distance, B.run.moving) - paceOf(A.run.distance, A.run.moving); return <td className={'num ' + (d < 0 ? 'faster' : 'slower')}>{delta(d)}</td> })()}
                </tr>
                <tr><td>Tętno</td><td className="num">{A.run.avgHr ? Math.round(A.run.avgHr) : '–'}</td><td className="num">{B.run.avgHr ? Math.round(B.run.avgHr) : '–'}</td><td className="num muted">{A.run.avgHr && B.run.avgHr ? `${B.run.avgHr < A.run.avgHr ? '−' : '+'}${Math.abs(Math.round(B.run.avgHr - A.run.avgHr))}` : ''}</td></tr>
                <tr><td>W górę</td><td className="num">{Math.round(A.run.elevGain)} m</td><td className="num">{Math.round(B.run.elevGain)} m</td><td /></tr>
              </tbody>
            </table>
          </div>

          <Section title="Gdzie był zysk czasu">
            <div className="card stack">
              {data.cmp.summary.map((s, i) => <p key={i}>{s}</p>)}
            </div>
          </Section>

          {(A.streams?.latlng || A.run.polyline || B.streams?.latlng || B.run.polyline) && (
            <RouteMap
              tracks={[
                { latlng: A.streams?.latlng ?? (A.run.polyline ? decodePolyline(A.run.polyline) : []), color: CA },
                { latlng: B.streams?.latlng ?? (B.run.polyline ? decodePolyline(B.run.polyline) : []), color: CB },
              ]}
            />
          )}

          {data.pa.length > 1 && data.pb.length > 1 && (
            <Section title="Wykresy">
              <div className="card stack" style={{ gap: 16 }}>
                <div className="legend"><span><i style={{ background: CA }} />A</span><span><i style={{ background: CB }} />B</span></div>
                <Chart
                  title="Tempo"
                  invert
                  series={[
                    { x: data.pa.map((p) => p.x), y: data.pa.map((p) => p.pace), color: CA },
                    { x: data.pb.map((p) => p.x), y: data.pb.map((p) => p.pace), color: CB },
                  ]}
                  yFmt={pace}
                  xFmt={(x) => `${num(x, 1)} km`}
                  readFmt={(x, ys) => `${num(x, 1)} km · ${ys.map((y) => (y ? pace(y) : '–')).join(' / ')}`}
                />
                {data.pa.some((p) => p.hr) && data.pb.some((p) => p.hr) && (
                  <Chart
                    title="Tętno"
                    series={[
                      { x: data.pa.map((p) => p.x), y: data.pa.map((p) => p.hr), color: CA },
                      { x: data.pb.map((p) => p.x), y: data.pb.map((p) => p.hr), color: CB },
                    ]}
                    yFmt={(v) => String(Math.round(v))}
                    xFmt={(x) => `${num(x, 1)} km`}
                  />
                )}
                {data.pa.some((p) => p.alt !== undefined) && data.pb.some((p) => p.alt !== undefined) && (
                  <Chart
                    title="Wysokość"
                    height={100}
                    series={[
                      { x: data.pa.map((p) => p.x), y: data.pa.map((p) => p.alt), color: CA },
                      { x: data.pb.map((p) => p.x), y: data.pb.map((p) => p.alt), color: CB },
                    ]}
                    yFmt={(v) => String(Math.round(v))}
                    xFmt={(x) => `${num(x, 1)} km`}
                  />
                )}
              </div>
            </Section>
          )}

          <Section title="Kilometr po kilometrze">
            <div className="card flush table-scroll">
              <table className="table">
                <thead>
                  <tr><th>km</th><th style={{ color: CA }}>A</th><th style={{ color: CB }}>B</th><th>różnica</th><th>tętno A/B</th><th>↑ A/B</th></tr>
                </thead>
                <tbody>
                  {data.cmp.rows.map((r) => (
                    <tr key={r.km}>
                      <td className="num">{r.km}</td>
                      <td className="num">{r.a ? pace(r.a.pace) : '–'}</td>
                      <td className="num">{r.b ? pace(r.b.pace) : '–'}</td>
                      <td className={'num ' + (r.diff === undefined ? '' : r.diff < 0 ? 'faster' : r.diff > 0 ? 'slower' : '')}>{r.diff === undefined ? '' : delta(r.diff)}</td>
                      <td className="num muted">{r.a?.hr ?? '–'}/{r.b?.hr ?? '–'}</td>
                      <td className="num muted">{r.a ? Math.round(r.a.elevGain) : '–'}/{r.b ? Math.round(r.b.elevGain) : '–'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="tiny muted">Różnica: na zielono – B szybciej, na czerwono – B wolniej.</p>
          </Section>
        </>
      )}
    </div>
  )
}
