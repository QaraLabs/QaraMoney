// Add a screen: a component in pages/ plus one entry here. `nav` puts it in the sidebar.
import type { ComponentType } from 'react'
import type { Key } from './i18n/index.ts'
import { AccountPage } from './pages/AccountPage.tsx'
import { AccountsPage } from './pages/AccountsPage.tsx'
import { AnalyticsPage } from './pages/AnalyticsPage.tsx'
import { GoalsPage } from './pages/GoalsPage.tsx'
import { Placeholder } from './pages/Placeholder.tsx'
import { PlansPage } from './pages/PlansPage.tsx'
import { SettingsPage } from './pages/settings/SettingsPage.tsx'
import { TransactionsPage } from './pages/TransactionsPage.tsx'

export interface Route {
  path: string
  title: Key
  nav?: boolean
  Page: ComponentType<{ params: Record<string, string> }>
}

export const routes: Route[] = [
  { path: '/accounts', title: 'nav.accounts', nav: true, Page: AccountsPage },
  { path: '/accounts/:id', title: 'nav.account', Page: AccountPage },
  { path: '/transactions', title: 'nav.transactions', nav: true, Page: TransactionsPage },
  { path: '/plans', title: 'nav.plans', nav: true, Page: PlansPage },
  { path: '/goals', title: 'nav.goals', nav: true, Page: GoalsPage },
  { path: '/analytics', title: 'nav.analytics', nav: true, Page: AnalyticsPage },
  { path: '/settings', title: 'nav.settings', nav: true, Page: SettingsPage },
  { path: '/settings/:section', title: 'nav.settings', Page: SettingsPage },
]

export const DEFAULT_PATH = '/accounts'
