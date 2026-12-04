import { useRef, useState, type PointerEvent } from 'react'

export interface Series {
  x: number[]
  y: (number | undefined)[]
  color: string
  label?: string
  fill?: boolean
}

/**
 * Wykres liniowy w SVG bez bibliotek. Dotknięcie / przeciągnięcie palcem pokazuje odczyt.
 * invert – mniejsze wartości wyżej (tempo: wyżej = szybciej).
 */
export function Chart({
  series, height = 150, yFmt, xFmt, invert, title, readFmt, zero, markers, onCursor,
}: {
  series: Series[]
  height?: number
  yFmt: (v: number) => string
  xFmt: (v: number) => string
  invert?: boolean
  title?: string
  readFmt?: (x: number, ys: (number | undefined)[]) => string
  zero?: boolean
  markers?: { x: number; color: string }[]
  onCursor?: (x: number | null) => void
}) {
  const ref = useRef<SVGSVGElement>(null)
  const [cur, setCur] = useState<number | null>(null)
  const all = series.flatMap((s) => s.y.filter((v): v is number => v !== undefined && isFinite(v)))
  const xs = series.flatMap((s) => s.x)
  if (all.length < 2 || !xs.length) return null
  const W = 340
  const H = height
  const padL = 36
  const padR = 8
  const padT = 8
  const padB = 20
  let minY = Math.min(...all)
  let maxY = Math.max(...all)
  if (zero) minY = Math.min(0, minY)
  if (minY === maxY) {
    minY -= 1
    maxY += 1
  }
  const pad = (maxY - minY) * 0.08
  minY -= zero && minY === 0 ? 0 : pad
  maxY += pad
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const sx = (x: number) => padL + ((x - minX) / Math.max(1e-9, maxX - minX)) * (W - padL - padR)
  const sy = (y: number) => padT + (invert ? (y - minY) / (maxY - minY) : 1 - (y - minY) / (maxY - minY)) * (H - padT - padB)
  const paths = series.map((s) => {
    let d = ''
    let open = false
    s.y.forEach((y, i) => {
      if (y === undefined || !isFinite(y)) {
        open = false
        return
      }
      d += `${open ? 'L' : 'M'}${sx(s.x[i]).toFixed(1)} ${sy(y).toFixed(1)}`
      open = true
    })
    return d
  })
  const ticks = [minY + pad, (minY + maxY) / 2, maxY - pad]
  const xTicks = [minX, minX + (maxX - minX) / 2, maxX]

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = ref.current?.getBoundingClientRect()
    if (!r) return
    const px = ((e.clientX - r.left) / r.width) * W
    const x = minX + ((px - padL) / (W - padL - padR)) * (maxX - minX)
    const c = Math.max(minX, Math.min(maxX, x))
    setCur(c)
    onCursor?.(c)
  }
  const nearest = (s: Series, x: number) => {
    let bi = 0
    for (let i = 1; i < s.x.length; i++) if (Math.abs(s.x[i] - x) < Math.abs(s.x[bi] - x)) bi = i
    return s.y[bi]
  }
  const reading = cur !== null ? series.map((s) => nearest(s, cur)) : null

  return (
    <div>
      {title && (
        <div className="chart-head">
          <b>{title}</b>
          <span className="read">{reading && cur !== null ? (readFmt ? readFmt(cur, reading) : `${xFmt(cur)} · ${reading.map((v) => (v === undefined ? '–' : yFmt(v))).join(' / ')}`) : ''}</span>
        </div>
      )}
      <svg
        ref={ref}
        className="chart"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={title ?? 'Wykres'}
        onPointerDown={onMove}
        onPointerMove={(e) => (e.buttons || e.pointerType === 'mouse') && onMove(e)}
        onPointerLeave={() => {
          setCur(null)
          onCursor?.(null)
        }}
      >
        {ticks.map((t, i) => (
          <g key={i}>
            <line className="grid" x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} />
            <text className="axis" x={padL - 5} y={sy(t) + 3} textAnchor="end">{yFmt(t)}</text>
          </g>
        ))}
        {xTicks.map((x, i) => (
          <text key={i} className="axis" x={sx(x)} y={H - 5} textAnchor={i === 0 ? 'start' : i === 2 ? 'end' : 'middle'}>{xFmt(x)}</text>
        ))}
        {markers?.map((m, i) => <line key={i} x1={sx(m.x)} x2={sx(m.x)} y1={padT} y2={H - padB} stroke={m.color} strokeWidth={2} opacity={0.6} />)}
        {series.map((s, i) =>
          s.fill ? <path key={'f' + i} d={`${paths[i]} L${sx(s.x[s.x.length - 1])} ${H - padB} L${sx(s.x[0])} ${H - padB} Z`} fill={s.color} opacity={0.12} /> : null,
        )}
        {series.map((s, i) => <path key={i} d={paths[i]} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />)}
        {cur !== null && <line className="cursor" x1={sx(cur)} x2={sx(cur)} y1={padT} y2={H - padB} />}
      </svg>
    </div>
  )
}

/** słupki (kilometry w tygodniach / miesiącach); target – przerywana linia celu */
export function Bars({ items, unit = 'km', target }: { items: { label: string; value: number; now?: boolean }[]; unit?: string; target?: number }) {
  const max = Math.max(1, target ?? 0, ...items.map((i) => i.value))
  return (
    <div className="bars" role="img" aria-label={`Wykres słupkowy, ostatnia wartość ${Math.round(items[items.length - 1]?.value ?? 0)} ${unit}`}>
      {target ? (
        <div className="bars-target">
          <div style={{ bottom: `${(target / max) * 100}%` }} />
        </div>
      ) : null}
      {items.map((it, i) => (
        <div key={i} className={'b' + (it.now ? ' now' : '')}>
          <em>{it.value >= 1 ? Math.round(it.value) : ''}</em>
          <div className="plot">
            <i style={{ height: `${(it.value / max) * 100}%` }} />
          </div>
          <span>{it.label}</span>
        </div>
      ))}
    </div>
  )
}
