// Przekaźnik Runner → Garmin Connect Personal API.
// Garmin nie pozwala na zapytania prosto z przeglądarki (brak CORS), więc ten mały Worker
// przekazuje je dalej i dokłada nagłówki CORS. Niczego nie zapisuje; klucz zostaje w telefonie.
const GARMIN = 'https://personal.connectapi.garmin.com'
const PATHS = ['/personalapitoken-service/', '/activitylist-service/', '/activity-service/', '/download-service/', '/userprofile-service/', '/biometric-service/']

function allowedOrigin(origin) {
  return origin === 'https://jakubapp33.github.io' || /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin)
}

export default {
  async fetch(req) {
    const origin = req.headers.get('Origin') || ''
    const cors = {
      'Access-Control-Allow-Origin': allowedOrigin(origin) ? origin : 'https://jakubapp33.github.io',
      'Access-Control-Allow-Headers': 'authorization, content-type, accept',
      'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
      'Access-Control-Expose-Headers': 'retry-after, content-type',
      'Access-Control-Max-Age': '86400',
      Vary: 'Origin',
    }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    const url = new URL(req.url)
    if (url.pathname === '/') return new Response('Runner – przekaźnik Garmina działa.', { headers: { ...cors, 'content-type': 'text/plain; charset=utf-8' } })
    if (!allowedOrigin(origin)) return new Response('Niedozwolone źródło', { status: 403, headers: cors })
    if (!PATHS.some((p) => url.pathname.startsWith(p))) return new Response('Niedozwolona ścieżka', { status: 404, headers: cors })
    if (req.method !== 'GET' && req.method !== 'POST') return new Response('Niedozwolona metoda', { status: 405, headers: cors })
    const res = await fetch(GARMIN + url.pathname + url.search, {
      method: req.method,
      headers: {
        Authorization: req.headers.get('Authorization') || '',
        Accept: req.headers.get('Accept') || 'application/json',
        'User-Agent': 'Runner-PWA/1.0 (personal use)',
      },
      body: req.method === 'POST' ? await req.arrayBuffer() : undefined,
    })
    const headers = new Headers(res.headers)
    for (const [k, v] of Object.entries(cors)) headers.set(k, v)
    headers.delete('set-cookie')
    return new Response(res.body, { status: res.status, headers })
  },
}
