import { useLiveQuery } from 'dexie-react-hooks'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { Icon } from '../components/Icon'
import { SyncBanner } from '../components/SyncBanner'
import { Field, NumInput, PageHead, Section } from '../components/ui'
import { db, exportAll, importAll, setSetting } from '../db/db'
import { reclassifyAll } from '../lib/analyze'
import { clearDemo, loadDemo } from '../lib/demo'
import { isoDate, plural } from '../lib/format'
import { useHr, useRuns, useSetting } from '../lib/hooks'
import { disconnect, resetSync, syncNow, useSync, type GarminCreds } from '../lib/sync'
import type { HrSettings } from '../types'

async function saveFile(name: string, text: string) {
  const file = new File([text], name, { type: 'application/json' })
  const nav = navigator as Navigator & { canShare?: (d: { files: File[] }) => boolean }
  if (nav.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name })
      return
    } catch {
      /* anulowano – spróbuj pobrać */
    }
  }
  const a = document.createElement('a')
  a.href = URL.createObjectURL(file)
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export function Settings() {
  const runs = useRuns()
  const tokens = useSetting<GarminCreds>('garmin')
  const hrSet = useSetting<HrSettings>('hr')
  const hr = useHr(runs)
  const sync = useSync()
  const streamsCount = useLiveQuery(() => db.streams.count(), [])
  const [h, setH] = useState<HrSettings>({})
  const [msg, setMsg] = useState('')
  const file = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (hrSet) setH(hrSet)
  }, [hrSet])

  const demo = runs?.some((r) => r.demo)
  const real = runs?.filter((r) => !r.demo).length ?? 0
  const pending = runs?.filter((r) => !r.demo && (!r.hasDetail || (!r.hasStreams && !r.noStreams))).length ?? 0

  return (
    <div className="page">
      <PageHead title="Ustawienia" />

      <Section title="Garmin">
        <div className="card stack">
          {tokens?.key ? (
            <>
              <div className="row">
                <Icon name="check" />
                <div className="spacer">
                  <b>Połączono z Garmin Connect</b>
                  <div className="small muted">
                    {real} {plural(real, 'bieg', 'biegi', 'biegów')} w telefonie{pending ? `, ${pending} czeka na szczegóły` : ''}
                  </div>
                </div>
              </div>
              <SyncBanner quietWhenDone={false} />
              <button className="btn primary block" disabled={sync.running} onClick={() => syncNow()}>
                <Icon name="refresh" size={18} /> Pobierz nowe biegi
              </button>
              <details>
                <summary className="small muted">Więcej</summary>
                <div className="stack" style={{ marginTop: 10 }}>
                  <button className="btn block" disabled={sync.running} onClick={async () => { await resetSync(); syncNow() }}>Sprawdź całą historię jeszcze raz</button>
                  <Link className="btn block" to="/polacz">Wklej nowy klucz (np. po wygaśnięciu)</Link>
                  <button className="btn block danger" onClick={async () => { if (confirm('Rozłączyć z Garminem? Biegi zostaną w telefonie.')) await disconnect() }}>Rozłącz</button>
                </div>
              </details>
              <p className="tiny muted">Nowe biegi pobierają się przy każdym otwarciu aplikacji. Klucz Garmina działa najdłużej rok – Garmin przypomni mailem, wtedy utwórz nowy i wklej go tutaj.</p>
            </>
          ) : (
            <>
              <p>Runner pobiera biegi prosto z Garmin Connect – za darmo, osobistym kluczem. Połączenie zajmie ok. 2 minut.</p>
              <Link className="btn primary lg block" to="/polacz">Połącz z Garminem</Link>
            </>
          )}
        </div>
      </Section>

      <Section title="Tętno">
        <div className="card stack">
          <div className="grid2">
            <Field label="Tętno maksymalne" hint={!h.max ? `teraz: ${hr.max} (${hr.source})` : undefined}>
              <NumInput value={h.max} onChange={(v) => setH({ ...h, max: v })} placeholder={String(hr.max)} ariaLabel="Tętno maksymalne" />
            </Field>
            <Field label="Tętno spoczynkowe" hint="rano, zaraz po przebudzeniu">
              <NumInput value={h.rest} onChange={(v) => setH({ ...h, rest: v })} placeholder="np. 52" ariaLabel="Tętno spoczynkowe" />
            </Field>
          </div>
          <Field label="Wiek" hint="używany, gdy brak tętna maksymalnego">
            <NumInput value={h.age} onChange={(v) => setH({ ...h, age: v })} placeholder="np. 20" ariaLabel="Wiek" />
          </Field>
          <button
            className="btn primary block"
            onClick={async () => {
              const clean: HrSettings = {
                max: h.max && h.max > 120 && h.max < 230 ? Math.round(h.max) : undefined,
                rest: h.rest && h.rest > 30 && h.rest < 100 ? Math.round(h.rest) : undefined,
                age: h.age && h.age > 8 && h.age < 100 ? Math.round(h.age) : undefined,
              }
              await setSetting('hr', clean)
              await reclassifyAll()
              setMsg('Zapisano – strefy i typy biegów przeliczone.')
            }}
          >
            Zapisz tętno
          </button>
          {msg && <p className="small" role="status">{msg}</p>}
        </div>
      </Section>

      <Section title="Kopia zapasowa">
        <div className="card stack">
          <p className="small muted">Wszystko jest tylko w tym telefonie. Kopia (plik JSON) zawiera biegi, cele i ustawienia – bez klucza Garmina. {streamsCount ? `Szczegółowe dane ${streamsCount} biegów mogą zająć kilkadziesiąt MB.` : ''}</p>
          <button className="btn block" onClick={async () => saveFile(`runner-kopia-${isoDate()}.json`, JSON.stringify(await exportAll()))}>
            <Icon name="download" size={18} /> Zapisz kopię
          </button>
          <button className="btn block" onClick={() => file.current?.click()}>
            <Icon name="upload" size={18} /> Przywróć z kopii
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                await importAll(JSON.parse(await f.text()))
                await reclassifyAll()
                setMsg('Przywrócono kopię.')
              } catch (err) {
                setMsg(err instanceof Error ? err.message : 'Nie udało się wczytać pliku.')
              }
              e.target.value = ''
            }}
          />
        </div>
      </Section>

      {!tokens?.key && (
        <Section title="Dane przykładowe">
          <div className="card stack">
            <p className="small muted">Pół roku wymyślonych biegów, żeby zobaczyć, jak działa aplikacja. Znikną same po połączeniu z Garminem.</p>
            {demo ? (
              <button className="btn block" onClick={() => clearDemo()}>Usuń dane przykładowe</button>
            ) : (
              <button className="btn block" onClick={() => loadDemo()}>Pokaż dane przykładowe</button>
            )}
          </div>
        </Section>
      )}

      <Section title="O aplikacji">
        <div className="card stack small">
          <p>Runner – darmowa analiza biegów z Garmina. Wszystkie dane zostają w telefonie. Mapy © OpenStreetMap.</p>
          <Link to="/slownik" style={{ color: 'var(--lane)', fontWeight: 600 }}>Słownik biegacza</Link>
        </div>
      </Section>
    </div>
  )
}
