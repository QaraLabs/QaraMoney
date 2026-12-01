// Settings: a sub-nav and one component per section (`/settings/:section`, `/settings` = General).
import type { ComponentType } from 'react'
import { useT, type Key } from '../../i18n/index.ts'
import { Link } from '../../router.tsx'
import { CategoriesSettings } from './Categories.tsx'
import { DataSettings } from './Data.tsx'
import { ExportSettings } from './Export.tsx'
import { GeneralSettings } from './General.tsx'
import { MerchantsSettings } from './Merchants.tsx'
import './settings.css'

const SECTIONS: { id: string; title: Key; Page: ComponentType }[] = [
  { id: 'general', title: 'set.general', Page: GeneralSettings },
  { id: 'categories', title: 'set.categories', Page: CategoriesSettings },
  { id: 'merchants', title: 'set.merchants', Page: MerchantsSettings },
  { id: 'export', title: 'set.export', Page: ExportSettings },
  { id: 'data', title: 'set.data', Page: DataSettings },
]

export function SettingsPage({ params }: { params: Record<string, string> }) {
  const t = useT()
  const section = SECTIONS.find(s => s.id === (params.section ?? 'general'))
  return (
    // phones show the menu at /settings and one section at /settings/:section
    <section className="page settings" data-section={params.section ? '' : undefined}>
      <h1>{t('nav.settings')}</h1>
      <Link to="/settings" className="settings-back mobile-only">
        ‹ {t('nav.settings')}
      </Link>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label={t('set.sections')}>
          {SECTIONS.map(s => (
            <Link key={s.id} to={`/settings/${s.id}`} className="nav-link" aria-current={s === section ? 'page' : undefined}>
              {t(s.title)}
            </Link>
          ))}
        </nav>
        <div className="settings-body">{section ? <section.Page /> : <p className="muted">{t('set.unknown')}</p>}</div>
      </div>
    </section>
  )
}
