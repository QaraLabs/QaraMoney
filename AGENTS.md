# Repository Instructions

QaraMoney is an open-source, frontend-only personal finance web app on top of the ZenMoney API.
Local notes and research live in `docs/` (gitignored, read them if present); never commit anything under `docs/`.

- pnpm monorepo: `apps/web` (Vite + React + TS), `packages/zenmoney-api` (types, diff client, fixture), `packages/domain` (pure maths).
- Frontend only, no backend or proxy: the browser calls `api.zenmoney.ru/v8/diff/` directly behind `DataSource` (`apps/web/src/data/source.ts`).
- ZenMoney is the source of truth. Writes go only to a test account (`ZENMONEY_TEST_TOKEN` in `.env.test.local`); never print or commit tokens. Otherwise use synthetic fixtures.
- The token and cached data are stored only encrypted (`apps/web/src/data/vault.ts`); never in plain localStorage, logs or source.
- Design and implement our own UI; do not copy code, styles, icons, fonts or assets from other apps, and do not name other apps in the repo.
- Money: integer 1/10000 units (`packages/domain/src/money.ts`), never float sums.
- Smallest change that fully solves the task; no new dependency for a few lines; add the smallest test that protects new logic.
- Commit or push only when the owner asks. No Claude attribution in commits or PRs.
