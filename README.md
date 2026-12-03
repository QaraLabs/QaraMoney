# QaraMoney

Open-source personal finance web app for [ZenMoney](https://zenmoney.ru) users: accounts, transactions with receipt items, planned operations, budgets and analytics.
Everything runs in your browser: the app syncs with the ZenMoney API directly and keeps your token and its copy of your data in this browser's storage, unencrypted, where they stay until you sign out. One thing a browser cannot do is read a receipt's items, because ZenMoney's receipt endpoint does not allow calls from websites; the app's own server makes that one call and keeps nothing.

Live at [qaramoney.romanv.dev](https://qaramoney.romanv.dev).

## Development

The repository is a [Vite+](https://viteplus.dev) monorepo. Install the `vp` CLI, then:

```bash
vp install        # install dependencies
vp run dev        # start the web app on http://localhost:3000
vp check          # format, lint and type-check
vp run ready      # check, test and build everything
```

- `apps/web` is the TanStack Start application, one Cloudflare Worker. The build prerenders a single HTML shell into `apps/web/dist/client`, which Cloudflare serves for every page; the worker (`apps/web/dist/server`) only answers `/api/receipt`. `vp run dev` and `vp -C apps/web preview` run it in the Workers runtime locally.
- `design/` holds the pen.dev design source and exported previews.
- [`DESIGN.md`](DESIGN.md) is the design system. [`AGENTS.md`](AGENTS.md) and [`CONTRIBUTING.md`](CONTRIBUTING.md) cover how to work in the repository.

## Deploying your own

The app runs on Cloudflare's free plan as one Worker, `qaramoney`. CI (`.github/workflows/ci.yml`) deploys `main` to production and uploads every other branch as a preview at `https://<branch>-qaramoney.<your-subdomain>.workers.dev`.

1. Fork the repository and sign up at Cloudflare. A custom domain is optional; its zone must be on the same Cloudflare account.
2. Create an API token from the **Edit Cloudflare Workers** template (scope its zone policy to your domain).
3. In the fork's **Settings → Secrets and variables → Actions**, add:

| Name                    | Kind               | Value                                                |
| ----------------------- | ------------------ | ---------------------------------------------------- |
| `CLOUDFLARE_API_TOKEN`  | secret             | the token                                            |
| `CLOUDFLARE_ACCOUNT_ID` | secret             | your account id                                      |
| `APP_DOMAIN`            | variable, optional | the app's custom domain, such as `money.example.com` |

4. Push to `main`. Without the token the deploy job skips itself, so a fork that only wants CI needs none of this.

By hand: `vp run @qaramoney/web#deploy` builds and runs `wrangler deploy` (add `--domain` for a custom domain). Wrangler deploys the built config, `apps/web/dist/server/wrangler.json`, which the build points it to.

### Free plan limits

| What               | Limit                                                          | What it means here                                                                                                                                                          |
| ------------------ | -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Pages and files    | Unlimited (static assets are free)                             | Every page is the static shell, so serving the app costs nothing and runs no code, however many people use it.                                                              |
| Files              | 20,000 per version, 25 MiB each                                | The build is about 730 files.                                                                                                                                               |
| Worker requests    | 100,000 a day per account, reset at 00:00 UTC                  | Only reading a receipt runs the worker: one request per receipt, read once per session. Past the limit receipts fail until midnight UTC; the rest of the app is unaffected. |
| Worker CPU time    | 10 ms per request                                              | The receipt call only forwards; waiting for ZenMoney does not count.                                                                                                        |
| Receipt rate limit | 30 requests a minute per IP (set in `apps/web/wrangler.jsonc`) | Keeps one visitor from spending the daily quota.                                                                                                                            |
| Worker size        | 3 MiB compressed                                               | The worker is about 1.2 MiB compressed.                                                                                                                                     |
| Preview versions   | Kept per Cloudflare's version retention                        | One per pushed branch.                                                                                                                                                      |

## License

The code is MIT. The bank logos and category icons in `apps/web/src/shared/zenmoney-assets/` are ZenMoney's artwork, used with ZenMoney's permission and not covered by the MIT licence; see [`NOTICE.md`](NOTICE.md).
