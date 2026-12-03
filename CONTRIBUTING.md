# Contributing

How changes reach `main`, for people and agents alike. Coding rules live in
[AGENTS.md](AGENTS.md). Visual rules live in [DESIGN.md](DESIGN.md).

## Development

The repository is a [Vite+](https://viteplus.dev) monorepo. Install the `vp` CLI, then:

```bash
vp install        # install dependencies
vp run dev        # start the web app on http://localhost:3000
vp check          # format, lint and type-check
vp run ready      # check, test and build everything
```

- `apps/web` is the TanStack Start application, one Cloudflare Worker. The build prerenders a
  single HTML shell into `apps/web/dist/client`, which Cloudflare serves for every page; the
  worker (`apps/web/dist/server`) only renders the landing page (`/`) and answers `/api/receipt`. `vp run dev` and
  `vp -C apps/web preview` run it in the Workers runtime locally.
- `design/` holds the pen.dev design source, its exported previews, and the English dark demo
  screenshots it uses in `design/screens/`.
- Try your change on the demo (**Try the demo** on the landing page). Its data is synthetic and
  lives in `apps/web/src/shared/api/zenmoney/fixture.ts`.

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

## One problem per PR

- Each PR solves one underlying problem. Count problems, not files. One fix may touch a package,
  the app, tests, and docs.
- A cleanup, refactor, dependency bump, or second fix goes in its own PR unless the first change
  cannot work without it.
- A large diff that solves one problem is fine. A small diff that does two things is not.
- Read your diff against `main` before opening the PR. Remove what the problem does not need:
  drive-by formatting, renames, debug leftovers.
- Do not widen scope while working. Report unrelated problems you find instead of fixing them in
  passing.

## Stack dependent changes

When work has several parts that depend on each other, open a stack instead of one combined PR.
Each layer is one PR and one problem, and reviewers see only that layer's diff.

- Plan the layers before writing code. Splitting a finished branch afterwards tends to leave
  layers that only work together.
- Put foundations at the bottom: a data-model change below its consumers, a refactor below the
  feature that needs it.
- Every layer builds and passes its checks on its own, so `main` stays green after each merge.
- Fix a problem in the layer that owns it, then sync the layers above. Do not patch a lower
  layer's concern from the top.
- Independent changes are not a stack. Open them as separate PRs against `main` so one can merge
  without waiting for the other.
- Merge from the bottom up.

Use [bstack](https://github.com/wsehl/bstack), where each commit on one local branch becomes
one PR, or [`gh stack`](https://github.com/github/gh-stack), where each layer is its own branch.
Both produce a native GitHub stack. Pick one per stack and let it own the branches, bases, and PR
fields. Do not edit those by hand or mix the two tools on one stack.

## Titles

PRs are squash-merged, so the PR title becomes the commit on `main`. Use Conventional Commits.

- Use `type(scope): summary` with the area as scope, such as `web`, `sync`, `savings`, `design`,
  or `repo`.
- Say what changes for the person using the app, not which functions moved.
  - Good: `fix(savings): count a cross-currency transfer once in the period total`
  - Bad: `fix(savings): update sumTransfers to check instrument`
- Use `feat` and `fix` only for changes to what the app does. Everything else is `refactor`,
  `test`, `docs`, `build`, `ci`, or `chore`.

## Descriptions

Follow the [PR template](.github/pull_request_template.md): Problem, Change, Verification. With
bstack the commit body is the PR description, so write it the same way.

- Problem: the problem in a sentence or two.
- Change: how this solves it. If it spans areas, say why each part belongs to the same fix. Do not
  list files or summarize the diff.
- Verification: say how you checked the change and what you saw. "Tests pass" is not evidence.
  State what you could not check.
- Use short, plain sentences. One fact per sentence.
- Write what a reviewer needs to judge the change. A complex change can take more room. Do not pad
  a simple one.
- UI changes need before and after screenshots, in light and dark when both are affected. Add a
  short video when the change is about motion or timing.
- Take screenshots from the demo account. Never show a real account's data.
- Upload evidence to the PR. Do not commit it.
- Never write to a real ZenMoney account to verify a change unless the task explicitly calls for
  it.

## Design

A change to how the product looks or behaves starts in `design/` and `DESIGN.md`. Update them in
the same PR as the code, or in the layer directly below it in a stack.
