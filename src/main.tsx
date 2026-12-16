import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { fitHomeScreenApp, trackViewportHeight } from './lib/device'
import { keepUpToDate } from './lib/updates'
import './styles/index.css'
import App from './App'
import Legal, { type LegalPage } from './screens/Legal'

fitHomeScreenApp()
trackViewportHeight()
keepUpToDate()

// /privacy and /terms are open to anyone: no splash, no sign-in
const path = location.pathname.replace(/\/+$/, '')
const legal: LegalPage | null = path === '/privacy' ? 'privacy' : path === '/terms' ? 'terms' : null

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    {legal ? <Legal page={legal} /> : <App />}
  </StrictMode>,
)
