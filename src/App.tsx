import { createHashRouter } from 'react-router'
import { Layout } from './components/Layout'
import { Coach } from './pages/Coach'
import { Compare } from './pages/Compare'
import { Connect } from './pages/Connect'
import { Glossary } from './pages/Glossary'
import { Progress } from './pages/Progress'
import { Records } from './pages/Records'
import { RunDetail } from './pages/RunDetail'
import { Runs } from './pages/Runs'
import { Settings } from './pages/Settings'

// HashRouter – działa na GitHub Pages bez konfiguracji serwera
export const router = createHashRouter([
  {
    element: <Layout />,
    children: [
      { path: '/', element: <Runs /> },
      { path: '/bieg/:id', element: <RunDetail /> },
      { path: '/rekordy', element: <Records /> },
      { path: '/porownaj', element: <Compare /> },
      { path: '/postep', element: <Progress /> },
      { path: '/trener', element: <Coach /> },
      { path: '/slownik', element: <Glossary /> },
      { path: '/ustawienia', element: <Settings /> },
      { path: '/polacz', element: <Connect /> },
    ],
  },
])
