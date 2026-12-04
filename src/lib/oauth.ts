/** parametry, z którymi Strava wraca po logowaniu: ?state=runner&code=…&scope=… (przed #) */
export function decodeOAuthParams(search: string): { code?: string; scope?: string; error?: string } | null {
  const q = new URLSearchParams(search)
  if (!q.has('code') && !q.has('error')) return null
  return { code: q.get('code') ?? undefined, scope: q.get('scope') ?? undefined, error: q.get('error') ?? undefined }
}

/**
 * HashRouter nie widzi query przed „#”, więc przy starcie przenosimy je do trasy #/polacz
 * i czyścimy pasek adresu.
 */
export function routeOAuthRedirect() {
  const p = decodeOAuthParams(window.location.search)
  if (!p) return
  const q = new URLSearchParams()
  if (p.code) q.set('code', p.code)
  if (p.scope) q.set('scope', p.scope)
  if (p.error) q.set('error', p.error)
  window.history.replaceState(null, '', window.location.pathname + '#/polacz?' + q.toString())
}
