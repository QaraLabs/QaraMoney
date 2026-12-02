# QaraMoney

Open-source personal finance web app for [ZenMoney](https://zenmoney.ru) users: accounts, transactions, budgets and analytics.
Everything runs in your browser. There is no backend: the app talks to the ZenMoney API directly and keeps its copy of your data encrypted on your device.

## Development

The repository is a [Vite+](https://viteplus.dev) monorepo. Install the `vp` CLI, then:

```bash
vp install        # install dependencies
vp run dev        # start the web app on http://localhost:3000
vp check          # format, lint and type-check
vp run ready      # check, test and build everything
```

- `apps/web` is the TanStack Start application. It builds to static files in `apps/web/dist/client`. CI deploys `main` to GitHub Pages and sets `BASE_PATH=/QaraMoney/` for the sub-path.
- `design/` holds the pen.dev design source and exported previews.
- [`DESIGN.md`](DESIGN.md) is the design system. [`AGENTS.md`](AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md) cover how to work in the repository.

## License

The code is MIT. The bank logos and category icons in `apps/web/src/shared/zenmoney-assets/` are ZenMoney's artwork, used with ZenMoney's permission and not covered by the MIT licence; see [`NOTICE.md`](NOTICE.md).
