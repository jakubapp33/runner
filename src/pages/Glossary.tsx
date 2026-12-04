import { useState } from 'react'
import { Icon } from '../components/Icon'
import { TopBar } from '../components/ui'
import { GLOSSARY } from '../data/glossary'

const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l')

export function Glossary() {
  const [q, setQ] = useState('')
  const terms = GLOSSARY.filter((t) => !q || norm(`${t.term} ${t.aka ?? ''} ${t.text}`).includes(norm(q)))
  return (
    <div className="page">
      <TopBar title="Słownik biegacza" />
      <input className="input" type="search" placeholder="Szukaj, np. próg, BC2, kadencja" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Szukaj w słowniku" />
      <div className="card flush">
        {terms.map((t) => (
          <details key={t.id} className="term" open={!!q && terms.length <= 3}>
            <summary>
              <span className="t">{t.term}</span>
              <Icon name="chev" size={18} />
            </summary>
            <div className="body">
              {t.aka && <div className="aka">Też: {t.aka}</div>}
              <p>{t.text}</p>
              {t.how && <p className="how">{t.how}</p>}
            </div>
          </details>
        ))}
        {terms.length === 0 && <p className="muted" style={{ padding: 14 }}>Nic nie znaleziono.</p>}
      </div>
    </div>
  )
}
