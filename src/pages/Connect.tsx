import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { Icon } from '../components/Icon'
import { Field, TopBar } from '../components/ui'
import { setSetting } from '../db/db'
import { clearDemo } from '../lib/demo'
import { KEY_PAGE } from '../lib/garmin'
import { useSetting } from '../lib/hooks'
import { disconnect, syncNow, testConnection, type GarminCreds } from '../lib/sync'

function Copy({ text }: { text: string }) {
  const [ok, setOk] = useState(false)
  return (
    <div className="copy-line">
      <span className="spacer">{text}</span>
      <button
        className="btn small"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(text)
            setOk(true)
            setTimeout(() => setOk(false), 1500)
          } catch {
            /* brak dostępu do schowka */
          }
        }}
      >
        {ok ? 'Skopiowano' : 'Kopiuj'}
      </button>
    </div>
  )
}

const isStandalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true || !!window.matchMedia?.('(display-mode: standalone)').matches

export function Connect() {
  const creds = useSetting<GarminCreds>('garmin')
  const [step, setStep] = useState(isStandalone() ? 1 : 0)
  const [key, setKey] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [ok, setOk] = useState<number | null>(null)
  const nav = useNavigate()
  useEffect(() => {
    if (creds?.key) setKey((v) => v || creds.key)
  }, [creds])

  const STEPS = 3
  const connect = async () => {
    setBusy(true)
    setErr('')
    try {
      await setSetting('garmin', { key: key.replace(/\s+/g, '') })
      await setSetting('garminToken', null)
      const n = await testConnection()
      await clearDemo()
      setOk(n)
      syncNow()
    } catch (e) {
      await disconnect()
      setErr(e instanceof TypeError ? 'Brak połączenia z internetem albo z przekaźnikiem. Spróbuj za chwilę.' : e instanceof Error ? e.message : String(e))
    }
    setBusy(false)
  }

  return (
    <div className="page">
      <TopBar title="Połącz z Garminem" back="/ustawienia" />
      <div className="step-dots" aria-label={`Krok ${step + 1} z ${STEPS}`}>
        {Array.from({ length: STEPS }, (_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}
      </div>
      <p className="small muted">Krok {step + 1} z {STEPS}</p>

      {step === 0 && (
        <div className="card stack">
          <h2>Dodaj Runnera do ekranu początkowego</h2>
          <p>W Safari stuknij <b>Udostępnij</b> (kwadrat ze strzałką) → <b>Do ekranu początkowego</b> → <b>Dodaj</b>.</p>
          <p>Potem otwórz Runnera z nowej ikony i wejdź tu jeszcze raz (Ustawienia → Połącz z Garminem).</p>
          <p className="small muted">Dane z Safari i z ikony są w telefonie osobno – dlatego łączymy w aplikacji z ikony.</p>
          <button className="btn primary lg block" onClick={() => setStep(1)}>Mam ikonę, dalej</button>
        </div>
      )}

      {step === 1 && (
        <div className="card stack">
          <h2>Utwórz klucz w Garmin Connect</h2>
          <p>Otwórz w Safari ten adres i zaloguj się kontem Garmina:</p>
          <Copy text={KEY_PAGE} />
          <a className="btn block" href={KEY_PAGE} target="_blank" rel="noreferrer">Otwórz stronę klucza</a>
          <p>Na stronie stuknij <b>Create Key</b> → zaakceptuj warunki → ważność <b>1 rok</b> → <b>Create</b>.</p>
          <p>Klucz pokaże się tylko raz – stuknij <b>Copy</b> (albo zaznacz go i skopiuj).</p>
          <p className="small muted">Jeśli zamiast strony otworzy się aplikacja Garmin Connect, skopiuj adres przyciskiem „Kopiuj” i wklej go w pasek Safari.</p>
          <button className="btn primary lg block" onClick={() => setStep(2)}>Mam skopiowany klucz, dalej</button>
        </div>
      )}

      {step === 2 && (
        <div className="card stack">
          <h2>Wklej klucz</h2>
          {ok === null ? (
            <>
              <Field label="Klucz Garmina" hint="Zostaje tylko w tym telefonie.">
                <textarea className="input" autoComplete="off" autoCapitalize="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value.replace(/\s+/g, ''))} placeholder="Wklej tutaj" rows={3} />
              </Field>
              {err && <div className="banner bad">{err}</div>}
              <button className="btn primary lg block" disabled={key.length < 10 || busy} onClick={connect}>
                {busy ? <span className="spin" /> : <Icon name="link" size={20} />} {busy ? 'Łączę…' : 'Połącz'}
              </button>
            </>
          ) : (
            <>
              <div className="banner">
                <Icon name="check" size={18} /> Połączono z Garminem{ok ? ` – widzę biegi (${ok} wśród ostatnich aktywności)` : ''}.
              </div>
              <p>Biegi pobierają się teraz same. Pierwsze pobranie całej historii może potrwać kilka minut – możesz w tym czasie korzystać z aplikacji.</p>
              <button className="btn primary lg block" onClick={() => nav('/')}>Zobacz biegi</button>
            </>
          )}
        </div>
      )}

      {step > 0 && ok === null && (
        <button className="btn block" onClick={() => setStep(step - 1)}>Wstecz</button>
      )}
    </div>
  )
}
