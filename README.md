# QaraMoney

See where your money went and what you have kept. QaraMoney is an independent, open-source web app
for [ZenMoney](https://zenmoney.ru) that puts your accounts, transactions, budgets and savings on a
big screen. Try the demo from the landing page or connect your ZenMoney account.

- See every account and currency in one balance, the month at a glance, and receipts down to the
  line.
- Follow your savings: what you put in, the interest it earned and what exchange rates did to it.
- Add and edit transactions, plans and budgets. Changes sync back to ZenMoney, so your phone sees
  them too.

[Open QaraMoney](https://qaramoney.romanv.dev) · [Deploy your own](DEPLOYMENT.md) ·
[Report a bug](https://github.com/QaraLabs/QaraMoney/issues)

<!-- The landing page's own screenshot (apps/web/public/landing), so the two never drift apart. -->
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="apps/web/public/landing/en/overview-dark.webp">
  <img alt="QaraMoney's month overview, showing the demo data" src="apps/web/public/landing/en/overview-light.webp">
</picture>

## Privacy

QaraMoney runs in your browser and syncs with the ZenMoney API directly. It keeps your token and its
copy of your data in this browser's storage, unencrypted, until you sign out. There is nothing to sign
up for and no analytics.

A browser cannot read a receipt's items, because ZenMoney's receipt endpoint does not allow calls
from websites. For that one call, the app's own server forwards your token and the receipt's QR
text to ZenMoney and keeps nothing.

## Inspired by

QaraMoney learns from other ZenMoney clients. Try them too:

- [ZenMoney](https://zenmoney.ru), the official mobile app.
- [Zerro](https://zerro.app), an open-source web app for envelope budgeting with ZenMoney
  ([source](https://github.com/ardov/zerro)).
- [Budgera](https://budgera.com), a web version of ZenMoney.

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
