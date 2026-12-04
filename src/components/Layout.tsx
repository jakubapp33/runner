import { useEffect } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router'
import { autoSync } from '../lib/sync'
import { reanalyzeOutdated } from '../lib/analyze'
import { Icon } from './Icon'

const TABS = [
  { to: '/', label: 'Biegi', icon: 'run' },
  { to: '/rekordy', label: 'Rekordy', icon: 'trophy' },
  { to: '/postep', label: 'Postęp', icon: 'chart' },
  { to: '/trener', label: 'Trener', icon: 'coach' },
  { to: '/ustawienia', label: 'Ustawienia', icon: 'gear' },
]

export function Layout() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  // przy otwarciu i po powrocie do aplikacji – pobierz nowe biegi
  useEffect(() => {
    reanalyzeOutdated().catch(() => {})
    autoSync().catch(() => {})
    const onVis = () => {
      if (document.visibilityState === 'visible') autoSync().catch(() => {})
    }
    document.addEventListener('visibilitychange', onVis)
    return () => document.removeEventListener('visibilitychange', onVis)
  }, [])
  return (
    <div className="app">
      <Outlet />
      <div className="tabbar">
        <nav>
          {TABS.map((t) => (
            <NavLink key={t.to} to={t.to} end={t.to === '/'}>
              <Icon name={t.icon} size={24} />
              {t.label}
            </NavLink>
          ))}
        </nav>
      </div>
    </div>
  )
}
