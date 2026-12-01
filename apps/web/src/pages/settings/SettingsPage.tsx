// Settings: a sub-nav and one component per section (`/settings/:section`, `/settings` = General).
import type { ComponentType } from 'react'
import { Link } from '../../router.tsx'
import { CategoriesSettings } from './Categories.tsx'
import { DataSettings } from './Data.tsx'
import { ExportSettings } from './Export.tsx'
import { GeneralSettings } from './General.tsx'
import { MerchantsSettings } from './Merchants.tsx'
import './settings.css'

const SECTIONS: { id: string; title: string; Page: ComponentType }[] = [
  { id: 'general', title: 'General', Page: GeneralSettings },
  { id: 'categories', title: 'Categories', Page: CategoriesSettings },
  { id: 'merchants', title: 'Merchants', Page: MerchantsSettings },
  { id: 'export', title: 'Export', Page: ExportSettings },
  { id: 'data', title: 'Security and data', Page: DataSettings },
]

export function SettingsPage({ params }: { params: Record<string, string> }) {
  const section = SECTIONS.find(s => s.id === (params.section ?? 'general'))
  return (
    <section className="page settings">
      <h1>Settings</h1>
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="Settings sections">
          {SECTIONS.map(s => (
            <Link key={s.id} to={`/settings/${s.id}`} className="nav-link" aria-current={s === section ? 'page' : undefined}>
              {s.title}
            </Link>
          ))}
        </nav>
        <div className="settings-body">{section ? <section.Page /> : <p className="muted">Unknown section.</p>}</div>
      </div>
    </section>
  )
}
