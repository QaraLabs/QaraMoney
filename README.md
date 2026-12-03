# QaraMoney

Open-source personal finance web app for [ZenMoney](https://zenmoney.ru) users: accounts, transactions with receipt items, planned operations, budgets and analytics.
Everything runs in your browser: the app syncs with the ZenMoney API directly and keeps its copy of your data encrypted on your device. One thing a browser cannot do is read a receipt's items, because ZenMoney's receipt endpoint does not allow calls from websites; a small relay in `apps/api` makes that one call and keeps nothing. Without the relay the app works the same, minus receipt items.

Live at [qaramoney.romanv.dev](https://qaramoney.romanv.dev).

## Development

The repository is a [Vite+](https://viteplus.dev) monorepo. Install the `vp` CLI, then:

```bash
vp install        # install dependencies
vp run dev        # start the web app on http://localhost:3000
vp check          # format, lint and type-check
vp run ready      # check, test and build everything
```

- `apps/web` is the TanStack Start application. It builds to static files in `apps/web/dist/client`; `BASE_PATH` serves it from a sub-path if your host needs one.
- `apps/api` is the receipt relay, a Cloudflare Worker. `vp run @qaramoney/api#dev` runs it on http://localhost:8787; start the web app with `VITE_API_URL=http://localhost:8787` to use it.
- `design/` holds the pen.dev design source and exported previews.
- [`DESIGN.md`](DESIGN.md) is the design system. [`AGENTS.md`](AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md) cover how to work in the repository.

## Deploying your own

Both parts run on Cloudflare's free plan. CI (`.github/workflows/ci.yml`) deploys `main` to production and uploads every other branch as a preview at `https://<branch>-qaramoney.<your-subdomain>.workers.dev`.

1. Fork the repository and sign up at Cloudflare. A custom domain is optional; its zone must be on the same Cloudflare account.
2. Create an API token from the **Edit Cloudflare Workers** template (scope its zone policy to your domain).
3. In the fork's **Settings → Secrets and variables → Actions**, add:

| Name                    | Kind               | Value                                                                                                  |
| ----------------------- | ------------------ | ------------------------------------------------------------------------------------------------------ |
| `CLOUDFLARE_API_TOKEN`  | secret             | the token                                                                                              |
| `CLOUDFLARE_ACCOUNT_ID` | secret             | your account id                                                                                        |
| `API_URL`               | variable           | where the relay answers: `https://api.example.com`, or `https://qaramoney-api.<subdomain>.workers.dev` |
| `ALLOWED_ORIGINS`       | variable           | the app's origins, comma-separated; `https://*.<subdomain>.workers.dev` covers the previews            |
| `APP_DOMAIN`            | variable, optional | the app's custom domain, such as `money.example.com`                                                   |
| `API_DOMAIN`            | variable, optional | the relay's custom domain, such as `api.money.example.com`                                             |

4. Push to `main`. Without the token the deploy job skips itself, so a fork that only wants CI needs none of this.

By hand: `vp run -r build` with `VITE_API_URL` set, then `vp exec wrangler deploy` in `apps/api` and in `apps/web` (add `--domain` and, for the relay, `--var ALLOWED_ORIGINS:...`).

### Free plan limits

| What             | Limit                                                          | What it means here                                                                                                                                                                                                                                                                                      |
| ---------------- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Site requests    | Unlimited (static assets are free)                             | The app itself costs nothing to serve, however many people use it.                                                                                                                                                                                                                                      |
| Site files       | 20,000 per version, 25 MiB each                                | The build is about 700 files.                                                                                                                                                                                                                                                                           |
| Relay requests   | 100,000 a day per account, reset at 00:00 UTC                  | Opening a receipt makes one request, plus one CORS preflight that browsers cache (Chrome for two hours), and each receipt is read once per session: roughly 50,000 to 90,000 receipt opens a day. Past the limit the relay answers with an error until midnight UTC; the rest of the app is unaffected. |
| Relay CPU time   | 10 ms per request                                              | The relay only forwards; waiting for ZenMoney does not count.                                                                                                                                                                                                                                           |
| Relay rate limit | 30 requests a minute per IP (set in `apps/api/wrangler.jsonc`) | Keeps one visitor from spending the daily quota.                                                                                                                                                                                                                                                        |
| Preview versions | Kept per Cloudflare's version retention                        | One per pushed branch.                                                                                                                                                                                                                                                                                  |

## License

The code is MIT. The bank logos and category icons in `apps/web/src/shared/zenmoney-assets/` are ZenMoney's artwork, used with ZenMoney's permission and not covered by the MIT licence; see [`NOTICE.md`](NOTICE.md).
