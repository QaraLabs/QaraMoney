// Add a screen: a component in pages/ plus one entry here. `nav` puts it in the sidebar.
import type { ComponentType } from 'react'
import { AccountPage } from './pages/AccountPage.tsx'
import { AccountsPage } from './pages/AccountsPage.tsx'
import { AnalyticsPage } from './pages/AnalyticsPage.tsx'
import { Placeholder } from './pages/Placeholder.tsx'
import { PlansPage } from './pages/PlansPage.tsx'
import { SettingsPage } from './pages/settings/SettingsPage.tsx'
import { TransactionsPage } from './pages/TransactionsPage.tsx'

export interface Route {
  path: string
  title: string
  nav?: boolean
  Page: ComponentType<{ params: Record<string, string> }>
}

export const routes: Route[] = [
  { path: '/accounts', title: 'Accounts', nav: true, Page: AccountsPage },
  { path: '/accounts/:id', title: 'Account', Page: AccountPage },
  { path: '/transactions', title: 'Transactions', nav: true, Page: TransactionsPage },
  { path: '/plans', title: 'Plans', nav: true, Page: PlansPage },
  { path: '/analytics', title: 'Analytics', nav: true, Page: AnalyticsPage },
  { path: '/settings', title: 'Settings', nav: true, Page: SettingsPage },
  { path: '/settings/:section', title: 'Settings', Page: SettingsPage },
]

export const DEFAULT_PATH = '/accounts'
