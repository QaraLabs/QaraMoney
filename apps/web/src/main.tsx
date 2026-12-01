import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { App } from './shell/App.tsx'
import { applyNumberFormat } from './pages/settings/numberFormat.ts'
import { applyTheme } from './theme.ts'
import './styles.css'

applyTheme()
applyNumberFormat()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
