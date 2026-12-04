import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { Icon } from '../components/Icon'
import { Field, TopBar } from '../components/ui'
import { getSetting, setSetting } from '../db/db'
import { useSetting } from '../lib/hooks'
import { decodeOAuthParams } from '../lib/oauth'
import { authorizeUrl, exchangeCode, syncNow, type Creds } from '../lib/sync'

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

const isStandalone = () => (navigator as Navigator & { standalone?: boolean }).standalone === true || window.matchMedia?.('(display-mode: standalone)').matches

/** powrót ze Stravy z kodem */
function CodeReturn({ code, scope, error }: { code?: string; scope?: string; error?: string }) {
  const nav = useNavigate()
  const [state, setState] = useState<'work' | 'nokeys' | 'error'>('work')
  const [msg, setMsg] = useState('')
  useEffect(() => {
    if (error || !code) {
      setState('error')
      setMsg(error === 'access_denied' ? 'Nie zezwolono na dostęp. Spróbuj jeszcze raz i stuknij „Authorize”.' : 'Strava nie przekazała kodu.')
      return
    }
    ;(async () => {
      const c = await getSetting<Creds>('strava')
      if (!c?.clientId || !c.clientSecret) {
        setState('nokeys')
        return
      }
      try {
        await exchangeCode(code, scope)
        syncNow()
        nav('/', { replace: true })
      } catch (e) {
        setState('error')
        setMsg(e instanceof Error ? e.message : String(e))
      }
    })()
  }, [code])

  if (state === 'work')
    return (
      <div className="banner">
        <span className="spin" /> Łączę ze Stravą…
      </div>
    )
  if (state === 'nokeys')
    return (
      <div className="card stack">
        <h2>Prawie gotowe</h2>
        <p>Strava otworzyła się w Safari, a nie w aplikacji. Skopiuj kod i wklej go w Runnerze:</p>
        {code && <Copy text={code} />}
        <p className="small muted">Otwórz Runnera z ekranu początkowego → Ustawienia → Połącz ze Stravą → ostatni krok → „Wklej kod”. Kod działa tylko kilka minut.</p>
      </div>
    )
  return (
    <div className="card stack">
      <div className="banner bad">{msg}</div>
      {scope && !scope.includes('activity:read') && <p className="small">Przy zgodzie zostaw zaznaczone „View data about your activities”.</p>}
      <Link className="btn primary block" to="/polacz">Spróbuj jeszcze raz</Link>
    </div>
  )
}

export function Connect() {
  const [q] = useSearchParams()
  const ret = decodeOAuthParams('?' + q.toString())
  const creds = useSetting<Creds>('strava')
  const [step, setStep] = useState(isStandalone() ? 1 : 0)
  const [id, setId] = useState('')
  const [secret, setSecret] = useState('')
  const [paste, setPaste] = useState('')
  const [err, setErr] = useState('')
  const nav = useNavigate()
  useEffect(() => {
    if (creds) {
      setId((v) => v || creds.clientId)
      setSecret((v) => v || creds.clientSecret)
    }
  }, [creds])

  if (ret) return (
    <div className="page">
      <TopBar title="Połącz ze Stravą" back="/ustawienia" />
      <CodeReturn {...ret} />
    </div>
  )

  const host = window.location.hostname
  const site = window.location.origin + window.location.pathname
  const STEPS = 5
  const next = () => setStep(step + 1)

  return (
    <div className="page">
      <TopBar title="Połącz ze Stravą" back="/ustawienia" />
      <div className="step-dots" aria-label={`Krok ${step + 1} z ${STEPS}`}>
        {Array.from({ length: STEPS }, (_, i) => <i key={i} className={i <= step ? 'on' : ''} />)}
      </div>
      <p className="small muted">Krok {step + 1} z {STEPS}</p>

      {step === 0 && (
        <div className="card stack">
          <h2>Dodaj Runnera do ekranu początkowego</h2>
          <p>W Safari stuknij <b>Udostępnij</b> (kwadrat ze strzałką) → <b>Do ekranu początkowego</b> → <b>Dodaj</b>.</p>
          <p>Potem otwórz Runnera z nowej ikony i wejdź tu jeszcze raz (Ustawienia → Połącz ze Stravą).</p>
          <p className="small muted">Dane z Safari i z ikony są w telefonie osobno – dlatego łączymy w aplikacji z ikony.</p>
          <button className="btn primary lg block" onClick={next}>Mam ikonę, dalej</button>
        </div>
      )}

      {step === 1 && (
        <div className="card stack">
          <h2>Otwórz ustawienia API Stravy</h2>
          <p>Zaloguj się, jeśli Strava poprosi. To darmowe – nie potrzebujesz Premium.</p>
          <a className="btn primary lg block" href="https://www.strava.com/settings/api" target="_blank" rel="noreferrer" onClick={() => setTimeout(next, 400)}>
            Otwórz strava.com/settings/api
          </a>
          <button className="btn block" onClick={next}>Już mam otwarte, dalej</button>
        </div>
      )}

      {step === 2 && (
        <div className="card stack">
          <h2>Wypełnij formularz</h2>
          <Field label="Application Name"><Copy text="Runner" /></Field>
          <Field label="Category"><span className="small">dowolna z listy</span></Field>
          <Field label="Website"><Copy text={site} /></Field>
          <Field label="Authorization Callback Domain"><Copy text={host} /></Field>
          <p className="small muted">Zaznacz zgodę na warunki i stuknij <b>Create</b>. Jeśli Strava poprosi o ikonę aplikacji – wgraj dowolny obrazek.</p>
          <button className="btn primary lg block" onClick={next}>Utworzone, dalej</button>
        </div>
      )}

      {step === 3 && (
        <div className="card stack">
          <h2>Wklej dwa klucze</h2>
          <p className="small">Na stronie Stravy znajdziesz <b>Client ID</b> (liczba) i <b>Client Secret</b> (stuknij „Show”). Skopiuj je tutaj.</p>
          <Field label="Client ID">
            <input className="input" inputMode="numeric" autoComplete="off" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))} placeholder="np. 123456" />
          </Field>
          <Field label="Client Secret" hint="Zostaje tylko w tym telefonie.">
            <input className="input" autoComplete="off" autoCapitalize="off" spellCheck={false} value={secret} onChange={(e) => setSecret(e.target.value.trim())} placeholder="40 znaków" />
          </Field>
          {err && <div className="banner bad">{err}</div>}
          <button
            className="btn primary lg block"
            disabled={!id || secret.length < 20}
            onClick={async () => {
              if (!/^[0-9a-f]{40}$/i.test(secret)) setErr('Client Secret ma zwykle 40 znaków (cyfry i litery a–f). Sprawdź, czy skopiował się cały.')
              else setErr('')
              await setSetting('strava', { clientId: id.trim(), clientSecret: secret.trim() })
              next()
            }}
          >
            Zapisz, dalej
          </button>
        </div>
      )}

      {step === 4 && (
        <div className="card stack">
          <h2>Połącz</h2>
          <p>Stuknij przycisk, a na stronie Stravy – <b>Authorize</b>. Wrócisz tu sam, a biegi zaczną się pobierać.</p>
          <button className="btn primary lg block" disabled={!creds} onClick={() => creds && (window.location.href = authorizeUrl(creds.clientId))}>
            <Icon name="link" size={20} /> Połącz ze Stravą
          </button>
          <details>
            <summary className="small muted">Strava otworzyła się w Safari i pokazała kod?</summary>
            <div className="stack" style={{ marginTop: 10 }}>
              <Field label="Wklej kod albo cały adres strony">
                <input className="input" autoCapitalize="off" spellCheck={false} value={paste} onChange={(e) => setPaste(e.target.value.trim())} />
              </Field>
              <button
                className="btn block"
                disabled={!paste}
                onClick={() => {
                  const m = paste.match(/[?&]code=([^&#]+)/)
                  nav(`/polacz?code=${encodeURIComponent(m ? m[1] : paste)}&scope=read,activity:read_all`)
                }}
              >
                Wklej kod
              </button>
            </div>
          </details>
        </div>
      )}

      {step > 0 && (
        <button className="btn block" onClick={() => setStep(step - 1)}>Wstecz</button>
      )}
    </div>
  )
}
