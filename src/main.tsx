import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { RouterProvider } from 'react-router'
import { router } from './App'
import { routeOAuthRedirect } from './lib/oauth'
import './index.css'

// powrót ze Stravy: ?code=… → #/polacz?code=…
routeOAuthRedirect()
// trwałe przechowywanie – iOS nie usunie biegów przy braku miejsca
navigator.storage?.persist?.().catch(() => {})

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
)
