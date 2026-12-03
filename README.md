# QaraMoney

See where your money went and what you have kept. QaraMoney is an independent, open-source web app
for [ZenMoney](https://zenmoney.ru) that puts your accounts, transactions, budgets and savings on a
big screen. Try the demo from the landing page or connect your ZenMoney account.

- See every account and currency in one balance, the month at a glance, and receipts down to the
  line.
- Follow your savings: what you put in, the interest it earned and what exchange rates did to it.
- Add and edit transactions, plans and budgets. Changes sync back to ZenMoney, so your phone sees
  them too.

[Open QaraMoney](https://qaramoney.romanv.dev) · [Deploy your own](#deploying-your-own) ·
[Report a bug](https://github.com/QaraLabs/QaraMoney/issues)

![QaraMoney's month overview on a laptop and a phone, showing the demo data](.github/assets/qaramoney.png)

## Privacy

QaraMoney runs in your browser and syncs with the ZenMoney API directly. It keeps your token and its
copy of your data in this browser's storage, unencrypted, until you sign out. There is nothing to sign
up for and no analytics.

A browser cannot read a receipt's items, because ZenMoney's receipt endpoint does not allow calls
from websites. For that one call, the app's own server forwards your token and the receipt's QR
text to ZenMoney and keeps nothing.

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

## Contributing

QaraMoney is a small project with limited review time. Small, focused fixes are the most likely to
be merged. Open an issue before you start on a feature.

- Read [CONTRIBUTING.md](CONTRIBUTING.md) before you open a pull request.
- Report bugs and suggest features in [Issues](https://github.com/QaraLabs/QaraMoney/issues).
- Build from source with the [development setup](CONTRIBUTING.md#development).
  [AGENTS.md](AGENTS.md) covers the code and [DESIGN.md](DESIGN.md) the design system.

## License

The source code in this repository is licensed under the [MIT License](LICENSE). The bank logos and
category icons in `apps/web/src/shared/zenmoney-assets/` are ZenMoney's artwork, used with
ZenMoney's permission and not covered by the MIT License. See [NOTICE.md](NOTICE.md).
