# Deploying your own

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
