# QaraMoney

Open-source personal finance web app for [ZenMoney](https://zenmoney.ru) users: accounts, transactions, budgets and analytics.
Everything runs in your browser. There is no backend: the app talks to the ZenMoney API directly and keeps its copy of your data encrypted on your device.

Live: https://qaralabs.github.io/QaraMoney/ (add `?fixture` for demo data).

## Features

- **Accounts**: grouped balances, net worth and runway, month tiles, category donut, debts by person, recent and planned operations; account page with balance history, loan schedule, archive, include in balance, balance corrections; loans and deposits with terms.
- **Transactions**: day-grouped list with daily totals, search and filters (period, kind, account, category, merchant, amount, receipt, deleted), new-operations inbox, bulk category / merchant / delete, merge duplicates, combine into a transfer, copy; expenses, income, transfers and debts; repeating operations with weekdays; planned items: done, skip, edit, delete the chain, link to an existing operation; summary pane and keyboard shortcuts.
- **Plans**: category budgets vs actuals per period, category drawer, safe to spend per day, free at the end of the period, cashflow chart, year table with copy and fill presets (last month, 3/6/12-month average, cover overspend).
- **Analytics**: expenses and income by category or merchant with refunds netted; donut, trend, tiles and bubbles; custom periods; overview (net worth, savings rate, required vs optional); year in review; display currency.
- **Settings**: main currency, period start day, theme, number format, categories (icons, colours, archive, delete with replacement), merchants (merge, delete with replacement), CSV / JSON export, backup reminder, JSON restore with a preview, passphrase and data controls.
- **Mobile**: phone layout with a bottom tab bar, full-screen sheets, installable to the home screen.

## Monorepo layout

```
apps/web/              Vite + React + TS app; calls api.zenmoney.ru directly from the browser
  src/data/            DataSource (ZenMoney or fixture), in-memory store + sync, encrypted vault, React hooks
  src/shell/           vault gate (setup / unlock) and the app shell
  src/pages/           one component per screen; register it in src/routes.tsx
packages/zenmoney-api/ diff API types, synthetic fixture, diff client (chunks, retries, push verification)
packages/domain/       pure calculations: money in integer units, transaction kinds, balances, periods, plans, analytics
```

## Development

Requires Node >= 22.13 and pnpm.

```
pnpm install
pnpm dev         # http://localhost:5173
pnpm typecheck
pnpm test        # node:test, TypeScript run by Node's type stripping
pnpm build
```

- **Demo data** (no network, nothing stored): open `/?fixture`. The choice sticks for the tab; `?fixture=0` switches back.
- **Real data**: open `/`, paste your ZenMoney API token and choose a passphrase.

## Data flow

`DataSource.pull/push` (ZenMoney direct or fixture) -> `createStore` keeps raw entities by type and id plus the `serverTimestamp`
cursor: full sync first, incremental after; syncs on start, on focus and every 60 s while visible; open tabs take turns (Web Locks). Screens read with
`useList('transaction')` / `useCollection('account')` and write with `store.save({ transaction: [wholeObject] })`: optimistic apply,
push, then reconcile with the echo (a row ZenMoney silently dropped is rolled back and reported).

## Security

The browser talks to ZenMoney directly; there is no proxy. The token and the cached data are encrypted at rest in IndexedDB with
AES-GCM under a key derived from your passphrase (PBKDF2-SHA-256, 600k iterations); the key stays in memory only. "Lock" reloads
the page to drop it, Settings -> "Forget everything" deletes the database. This protects data at rest only: XSS, a malicious
extension or malware can read the token from an unlocked page. The production build ships a CSP that allows network only to
ZenMoney.

## License

MIT
