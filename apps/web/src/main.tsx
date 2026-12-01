import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { getLang, onLangChange } from './i18n/index.ts'
import { App } from './shell/App.tsx'
import { applyNumberFormat } from './pages/settings/numberFormat.ts'
import { applyTheme } from './theme.ts'
import './styles.css'

applyTheme()
applyNumberFormat()
onLangChange(applyNumberFormat) // the default number format follows the language
document.documentElement.lang = getLang()
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
