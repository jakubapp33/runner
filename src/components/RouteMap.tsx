import 'leaflet/dist/leaflet.css'
import { useEffect, useRef, useState } from 'react'
import { thin } from '../lib/geo'
import { Icon } from './Icon'

export interface Track {
  latlng: [number, number][]
  color: string
}

/** mapa trasy: Leaflet + OpenStreetMap (darmowe). Na telefonie przesuwanie jednym palcem przewija stronę – „Powiększ” włącza przesuwanie mapy. */
export function RouteMap({ tracks, highlight, marker }: { tracks: Track[]; highlight?: [number, number][]; marker?: [number, number] | null }) {
  const el = useRef<HTMLDivElement>(null)
  const map = useRef<import('leaflet').Map | null>(null)
  const markerLayer = useRef<import('leaflet').CircleMarker | null>(null)
  const [tall, setTall] = useState(false)
  const key = tracks.map((t) => t.latlng.length + ':' + (t.latlng[0]?.join(',') ?? '')).join('|') + '|' + (highlight?.length ?? 0)

  useEffect(() => {
    let cancelled = false
    let m: import('leaflet').Map | null = null
    ;(async () => {
      const L = (await import('leaflet')).default
      if (cancelled || !el.current) return
      try {
        m = L.map(el.current, { zoomControl: true, attributionControl: true, dragging: !L.Browser.mobile, scrollWheelZoom: false })
        L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 19, attribution: '© OpenStreetMap' }).addTo(m)
        const bounds = L.latLngBounds([])
        for (const t of tracks) {
          if (t.latlng.length < 2) continue
          const pts = thin(t.latlng, 1500)
          L.polyline(pts, { color: '#ffffff', weight: 7, opacity: 0.85 }).addTo(m)
          L.polyline(pts, { color: t.color, weight: 4 }).addTo(m)
          L.circleMarker(pts[0], { radius: 6, color: '#ffffff', weight: 2, fillColor: '#1f8a5b', fillOpacity: 1 }).addTo(m)
          L.circleMarker(pts[pts.length - 1], { radius: 6, color: '#ffffff', weight: 2, fillColor: '#0f1b33', fillOpacity: 1 }).addTo(m)
          pts.forEach((p) => bounds.extend(p))
        }
        if (highlight && highlight.length > 1) L.polyline(thin(highlight, 600), { color: '#f2b51d', weight: 6 }).addTo(m)
        if (bounds.isValid()) m.fitBounds(bounds, { padding: [18, 18] })
        map.current = m
      } catch {
        // jsdom / brak rozmiaru – mapa po prostu się nie pokaże
      }
    })()
    return () => {
      cancelled = true
      m?.remove()
      map.current = null
      markerLayer.current = null
    }
  }, [key])

  // znacznik z wykresu (dotknięcie wykresu pokazuje miejsce na mapie)
  useEffect(() => {
    const m = map.current
    if (!m) return
    ;(async () => {
      const L = (await import('leaflet')).default
      markerLayer.current?.remove()
      markerLayer.current = marker ? L.circleMarker(marker, { radius: 8, color: '#ffffff', weight: 3, fillColor: '#d6455d', fillOpacity: 1 }).addTo(m) : null
    })()
  }, [marker?.[0], marker?.[1]])

  useEffect(() => {
    const m = map.current
    if (!m) return
    setTimeout(() => {
      m.invalidateSize()
      if (tall) m.dragging.enable()
      else if ((m.options as { dragging?: boolean }).dragging === false) m.dragging.disable()
    }, 50)
  }, [tall])

  return (
    <div className={'map' + (tall ? ' tall' : '')}>
      <div ref={el} style={{ position: 'absolute', inset: 0 }} />
      <div className="map-tools">
        <button className="btn small" onClick={() => setTall(!tall)} aria-label={tall ? 'Zmniejsz mapę' : 'Powiększ mapę'}>
          <Icon name="expand" size={16} />
          {tall ? 'Zmniejsz' : 'Powiększ'}
        </button>
      </div>
    </div>
  )
}

/** miniatura trasy (bez kafelków mapy) */
export function RouteThumb({ latlng, size = 46 }: { latlng?: [number, number][]; size?: number }) {
  if (!latlng || latlng.length < 2)
    return (
      <div className="thumb" aria-hidden="true">
        <Icon name="run" size={22} />
      </div>
    )
  const pts = thin(latlng, 80)
  const lats = pts.map((p) => p[0])
  const lngs = pts.map((p) => p[1])
  const k = Math.cos((lats[0] * Math.PI) / 180)
  const minX = Math.min(...lngs) * k
  const maxX = Math.max(...lngs) * k
  const minY = Math.min(...lats)
  const maxY = Math.max(...lats)
  const span = Math.max(maxX - minX, maxY - minY) || 1
  const pad = 6
  const sc = (size - pad * 2) / span
  const ox = pad + (size - pad * 2 - (maxX - minX) * sc) / 2
  const oy = pad + (size - pad * 2 - (maxY - minY) * sc) / 2
  const d = pts.map((p, i) => `${i ? 'L' : 'M'}${(ox + (p[1] * k - minX) * sc).toFixed(1)} ${(oy + (maxY - p[0]) * sc).toFixed(1)}`).join('')
  return (
    <div className="thumb" aria-hidden="true">
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <path d={d} />
      </svg>
    </div>
  )
}
