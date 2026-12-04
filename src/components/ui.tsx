import { useEffect, useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { TYPE_INFO } from '../lib/classify'
import { num, parseNum } from '../lib/format'
import type { RunType } from '../types'
import { Icon } from './Icon'

export function PageHead({ title, sub, right }: { title: string; sub?: ReactNode; right?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        <h1>{title}</h1>
        {sub && <div className="sub">{sub}</div>}
      </div>
      {right}
    </header>
  )
}

export function TopBar({ title, right, back }: { title: string; right?: ReactNode; back?: string }) {
  const nav = useNavigate()
  return (
    <header className="topbar">
      <button className="icon-btn" aria-label="Wstecz" onClick={() => (back ? nav(back) : window.history.length > 1 ? nav(-1) : nav('/'))}>
        <Icon name="back" />
      </button>
      <h1>{title}</h1>
      {right}
    </header>
  )
}

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="section">
      <h2>
        <span>{title}</span>
        {right}
      </h2>
      {children}
    </section>
  )
}

export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = prev
    }
  }, [])
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <button className="icon-btn" aria-label="Zamknij" onClick={onClose}>
            <Icon name="x" />
          </button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  )
}

export function Seg<T extends string | number>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="seg" role="tablist">
      {options.map((o) => (
        <button key={String(o.value)} role="tab" aria-selected={o.value === value} className={o.value === value ? 'on' : ''} onClick={() => onChange(o.value)} type="button">
          {o.label}
        </button>
      ))}
    </div>
  )
}

/** pole liczbowe z przecinkiem (polska klawiatura iOS) */
export function NumInput({ value, onChange, placeholder, ariaLabel }: { value: number | undefined; onChange: (v: number | undefined) => void; placeholder?: string; ariaLabel?: string }) {
  const [text, setText] = useState(value === undefined ? '' : num(value, 2))
  useEffect(() => {
    if (parseNum(text) !== value) setText(value === undefined ? '' : num(value, 2))
  }, [value])
  return (
    <input
      className="input"
      inputMode="decimal"
      value={text}
      placeholder={placeholder}
      aria-label={ariaLabel}
      onChange={(e) => {
        const t = e.target.value.replace(/[^0-9.,]/g, '')
        setText(t)
        onChange(parseNum(t))
      }}
    />
  )
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
      {hint && <small className="muted tiny">{hint}</small>}
    </label>
  )
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return (
    <div className="empty">
      <Icon name={icon} size={40} stroke={1.6} />
      <div>{children}</div>
    </div>
  )
}

export function TypeTag({ type, onClick }: { type: RunType; onClick?: () => void }) {
  const info = TYPE_INFO[type]
  const style = { ['--c' as string]: info.color }
  if (onClick)
    return (
      <button className="type-tag" style={style} onClick={onClick} aria-label={`Typ biegu: ${info.label}. Zmień`}>
        {info.label}
        <Icon name="down" size={16} />
      </button>
    )
  return (
    <span className="type-tag" style={style}>
      {info.label}
    </span>
  )
}

export function Stat({ v, unit, l, color }: { v: ReactNode; unit?: string; l: string; color?: string }) {
  return (
    <div className="stat">
      <span className="v" style={color ? { color } : undefined}>
        {v}
        {unit && <small>{unit}</small>}
      </span>
      <span className="l">{l}</span>
    </div>
  )
}
