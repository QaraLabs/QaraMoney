# AqMoney

An open-source web client for [ZenMoney](https://zenmoney.ru).

[Web app](https://aqmoney.app) · [Self-hosting](DEPLOYMENT.md) ·
[Issues](https://github.com/QaraLabs/aqmoney/issues)

<!-- The landing page's own screenshot (apps/web/public/landing), so the two never drift apart. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/landing/en/overview-dark.webp">
  <img alt="AqMoney month overview with demo data" src="apps/web/public/landing/en/overview-light.webp">
</picture>

## What it does

- **Accounts and overview** — balances across accounts and currencies, monthly totals, and daily
  spending.
- **Transactions and receipts** — search, filter, edit, split, merge, and view items from scanned
  fiscal receipts.
- **Savings and trends** — track contributions, interest, exchange-rate changes, and net worth over
  time.
- **Plans and budgets** — manage recurring plans and monthly or yearly category budgets.
- **Two-way sync** — reads from and writes back to the ZenMoney API directly.

You can try it with synthetic demo data from the landing page before connecting a ZenMoney account.

## How it works

AqMoney runs in your browser and talks to the ZenMoney API directly. Your ZenMoney token and a
cached copy of your data stay in the browser's IndexedDB (unencrypted) until you sign out. There are
no user accounts and no analytics.

One exception: ZenMoney's fiscal receipt endpoint does not allow cross-origin browser requests, so
`POST /api/receipt` forwards your token and the receipt QR text to ZenMoney without storing or
logging either.

## Development

Requires [Vite+](https://viteplus.dev) (`vp`):

```bash
vp install
vp run dev
```

See [CONTRIBUTING.md](CONTRIBUTING.md) for checks, releases, and PR guidelines, and
[DEPLOYMENT.md](DEPLOYMENT.md) for deploying your own instance.

## Contributing

AqMoney is a small project with limited review bandwidth. Small, focused fixes are the easiest to
merge; please open an issue before starting on a larger feature.

- [CONTRIBUTING.md](CONTRIBUTING.md) — development setup and PR workflow
- [AGENTS.md](AGENTS.md) — codebase conventions
- [DESIGN.md](DESIGN.md) — design system

## Related projects

Other third-party ZenMoney clients worth checking out, both of which inspired AqMoney:

- [Zerro](https://zerro.app) ([source](https://github.com/ardov/zerro)) — open-source envelope
  budgeting client
- [Budgera](https://budgera.com) — web client for ZenMoney

## License

Source code is licensed under the [MIT License](LICENSE). Bank logos and category icons in
`apps/web/src/shared/zenmoney-assets/` are ZenMoney artwork, used with permission and not covered by
the MIT License. See [NOTICE.md](NOTICE.md).
