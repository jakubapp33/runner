/** dekoder Google Encoded Polyline (map.summary_polyline ze Stravy) */
export function decodePolyline(str: string): [number, number][] {
  const out: [number, number][] = []
  let i = 0
  let lat = 0
  let lng = 0
  while (i < str.length) {
    for (const which of [0, 1]) {
      let shift = 0
      let result = 0
      let b: number
      do {
        b = str.charCodeAt(i++) - 63
        result |= (b & 0x1f) << shift
        shift += 5
      } while (b >= 0x20 && i < str.length)
      const d = result & 1 ? ~(result >> 1) : result >> 1
      if (which === 0) lat += d
      else lng += d
    }
    out.push([lat / 1e5, lng / 1e5])
  }
  return out
}

/** co n-ty punkt, żeby nie rysować tysięcy */
export function thin<T>(arr: T[], max: number): T[] {
  if (arr.length <= max) return arr
  const step = arr.length / max
  const out: T[] = []
  for (let i = 0; i < max; i++) out.push(arr[Math.floor(i * step)])
  out.push(arr[arr.length - 1])
  return out
}

export function haversine(a: [number, number], b: [number, number]): number {
  const R = 6371000
  const toR = Math.PI / 180
  const dLat = (b[0] - a[0]) * toR
  const dLng = (b[1] - a[1]) * toR
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * toR) * Math.cos(b[0] * toR) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

/** koder Google Encoded Polyline (dla danych przykładowych) */
export function encodePolyline(pts: [number, number][]): string {
  let out = ''
  let pLat = 0
  let pLng = 0
  const enc = (v: number) => {
    let x = v < 0 ? ~(v << 1) : v << 1
    let s = ''
    while (x >= 0x20) {
      s += String.fromCharCode((0x20 | (x & 0x1f)) + 63)
      x >>= 5
    }
    return s + String.fromCharCode(x + 63)
  }
  for (const [la, ln] of pts) {
    const a = Math.round(la * 1e5)
    const b = Math.round(ln * 1e5)
    out += enc(a - pLat) + enc(b - pLng)
    pLat = a
    pLng = b
  }
  return out
}
