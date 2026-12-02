---
version: "alpha"
name: "QaraMoney"
description: "Ink-black ledger with quiet neutrals, four money colors that each mean one thing, tabular numerals that never show a zero fraction, and charts you can hover."
colors:
  background: "#0B0B0C"
  surface: "#131315"
  surface-raised: "#1B1B1E"
  outline: "#26262A"
  on-surface: "#EDEDEB"
  on-surface-variant: "#8E8E93"
  on-surface-faint: "#5C5C61"
  primary: "#EDEDEB"
  on-primary: "#0B0B0C"
  income: "#4CC38A"
  negative: "#F2685F"
  savings: "#E9B949"
  transfer: "#6FA8DC"
colors-light:
  background: "#F4F4F2"
  surface: "#FFFFFF"
  surface-raised: "#EFEFED"
  outline: "#E6E6E3"
  on-surface: "#111113"
  on-surface-variant: "#6B6B70"
  on-surface-faint: "#A0A0A5"
  primary: "#111113"
  on-primary: "#FFFFFF"
  income: "#1F9D63"
  negative: "#D93F36"
  savings: "#B7820F"
  transfer: "#3B7CC0"
typography:
  display:
    fontFamily: "Geist"
    fontSize: 40px
    fontWeight: 500
    lineHeight: 1.1
    letterSpacing: -0.03em
  title:
    fontFamily: "Geist"
    fontSize: 20px
    fontWeight: 500
    letterSpacing: -0.015em
  body:
    fontFamily: "Geist"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
  label:
    fontFamily: "Geist"
    fontSize: 12px
    fontWeight: 500
  amount:
    fontFamily: "Geist"
    fontFeatureSettings: "tnum"
rounded:
  sm: 6px
  md: 8px
  lg: 12px
  full: 999px
spacing:
  unit: 4px
  row: 44px
  rail: 56px
  panel: 300px
---

# QaraMoney

> A ledger on black. Neutral surfaces, numbers set like a bank statement, and color spent only
> where money changes meaning: earned, lost, saved, moved.

"Qara" is Kazakh for black. The app is dark-first, with a light theme that keeps the same roles.
The pen.dev source is [`design/qaramoney.pen`](design/qaramoney.pen); its variables carry the same
names as the tokens above.

## What we take from the analogs, and what we fix

- **Zerro** has the visuals worth keeping: dark canvas, one soft panel per region,
  a balance sparkline behind every account. It has no savings breakdown, monthly-only exchange
  rates, and almost no keyboard.
- **Budgera** has the structure worth keeping: a persistent accounts panel grouped by purpose, a
  month dashboard, an editor with expense, income, transfer and debt tabs. Its analytics stop at a
  category donut.
- **Neither answers the savings question.** Money leaves a deposit, pays for something large, and
  comes back months later into another account in another currency. The Savings screen is the
  product's reason to exist and gets the most design attention.

## Logo

The mark is a lowercase `qm`: the `q` in gold `#E9B949`, the `m` in the text colour. Gold is the
logo's one fixed colour and does not change with the theme. Sources are in `design/logo/`; the
single-colour version is for places where gold cannot be used.

- In the app the mark sits at the top of the rail with no tile behind it, 18px tall (38px wide),
  centred in the rail's width and level with the main zone's first line. On the connect and
  unlock screens it is 28px tall above the title. The component's view box is the mark's own
  bounds, so a height sizes the whole mark, and the counter of the `q` is a hole, so the mark
  reads on any surface.
- The app icon and favicon put the mark on a `#0B0B0C` tile: rounded for the browser tab,
  full-bleed square for touch icons, which the system masks itself.
- Favicon files live in `apps/web/public`: `favicon.ico` (32px), `icon.svg`,
  `apple-touch-icon.png` (180px), `icon-192.png`, `icon-512.png` and `manifest.webmanifest`.
  Regenerate all of them from `design/logo/` when the mark changes.

## Principles

1. **A number is never alone.** Every amount shows its currency. Every converted amount can show
   the native amount and the rate date on hover.
2. **Transfers are not spending.** Income, expenses and transfers are three things with three
   treatments. No total mixes them.
3. **Color means one thing.** Green is money earned. Red is a negative balance or an overspend.
   Gold is savings. Blue is money moving between your own accounts. Expenses are plain ink, because
   spending is the normal case and should not shout.
4. **Charts answer on hover.** Every chart has a crosshair and a tooltip with the exact figures and
   their breakdown. A chart that cannot be read exactly is decoration.
5. **Dense, not cramped.** One compact density across the app. Separation comes from spacing and
   one surface step, not from borders around everything.
6. **Keyboard first.** Every action has a shortcut, shown next to the action.

## Layout

Three zones, left to right:

- **Rail, 56px.** Logo, then the screens that exist: Overview and Transactions today; Savings,
  Analytics and Budgets join when they are built, never as placeholders. At the bottom: show or
  hide the accounts panel, the command menu, sync state (sync now on press, the last sync or the
  error in the tooltip) and Settings. Icons with tooltips that name the shortcut; the active item
  sits on a raised surface.
- **Accounts panel, 300px, collapsible.** Named and grouped as in ZenMoney, so nothing needs
  relearning. "Balance" on top is the total of in-balance accounts. Groups: Cards and accounts,
  Savings, Debts, Loans. Each group header shows its converted total and a chevron that collapses
  it, remembered on the device; Debts shows owed to me / I owe, with one row per person. Each row
  shows a glyph by account type (bank logos are ZenMoney's artwork and not ours to ship), the
  name, and the native balance. Selecting an account filters the main zone and is stored in the
  URL; selecting it again clears it. The converted totals name their rate date on hover.
- **Hiding savings.** The Savings header has an eye toggle right after the group name. When off, the group total and every
  savings balance are replaced with dots everywhere in the app, including the Savings screen and
  chart tooltips. The choice is remembered on the device. Shortcut shown in the tooltip.
- **Main zone.** One purpose per screen. A detail (a transaction, an account) opens as a right
  pane, 400px, without leaving the list. On narrow screens the panel becomes a sheet and the detail
  becomes a full page.
- **Phones (below 640px).** The rail becomes a bar along the bottom of the screen, in thumb reach:
  the screens, the accounts sheet, sync and Settings, the active one on `surface-raised`. The mark
  and the command menu stay off it: the screen title names the place, and a phone has no keyboard
  to drive the menu (its actions are on the screens and in Settings). The main zone takes the full
  width with an 8px gutter, the month stats sit two to a row, and key caps are not shown on a
  touch-first device.
- **Demo.** The demo shows a slim note above the main zone, on every screen, with a way to leave
  it; on a phone the note is one short line. The demo data is made up and kept in memory only.

In both themes the cards stand out from the page: near-black cards on black in dark, white cards
on a light gray page in light. The page background is `background`. The accounts panel and each main region sit on `surface` with
a 12px radius and no border. Content inside every main-zone card starts 16px in, on the page
title's edge, and a card's header action (a total, a link) ends on the same edge as the amounts
below it. Selection uses `surface-raised`; hover on a row is a light wash part of the way toward
it, never brighter than the selection. `outline` is for dividers inside a surface and for field borders.

The theme is the reader's choice of system, dark or light, remembered on the device and applied
before the first paint. Dark is the design's first theme; light keeps every role.

## Color

| Token                | Role                                               |
| -------------------- | -------------------------------------------------- |
| `background`         | The page.                                          |
| `surface`            | Panels and cards.                                  |
| `surface-raised`     | Selection, chips, skeletons.                       |
| `outline`            | Dividers and field borders.                        |
| `on-surface`         | Text, expense amounts, primary buttons.            |
| `on-surface-variant` | Secondary text and labels.                         |
| `on-surface-faint`   | Disabled text, placeholders, chart axes.           |
| `income`             | Income amounts and positive deltas.                |
| `negative`           | Negative balances, overspend, destructive actions. |
| `savings`            | Savings balances, contributions, the savings line. |
| `transfer`           | Transfers between own accounts.                    |

Rules:

- The primary button is ink on black: `primary` fill, `on-primary` text. There is no brand accent.
- A money color is used for text, a 2px line, or a fill at 12 to 16% opacity. Never as a solid
  panel background.
- Category colors come from the user's ZenMoney categories. Show them as a 28px round icon chip at
  16% fill with the icon in full color, and as the dot of a ranked list. Do not color the row. A
  ZenMoney colour is RGB in the low 24 bits of an integer; the top byte is ignored, so a category
  colour is always opaque. A category without a colour takes its parent's, else one of eight
  palette colours (`--category-1` to `--category-8`, set for each theme) picked by the top-level
  category's id, so it keeps its colour everywhere.
- ZenMoney's category icons are its artwork. The chip shows our own reading of the common ZenMoney
  icon ids as Lucide icons (`category-icon.ts`), the parent's when the category has none, and the
  category's initial for any other id. Transfers, savings moves and debts show their own icon in
  their money color.
- Charts with several series use `on-surface` at stepped opacity (80, 55, 35, 20%) before reaching
  for more hues. The series that the screen is about takes its money color.
- Fields (input, select, combobox, date picker, textarea) are a 1px `outline` border on the
  surface with no fill, so no field is a border and a fill at once. Hover adds the hover wash and
  focus darkens the border.

### Tokens in code

`apps/web/src/styles.css` holds every token above under its own name (`--surface`,
`--on-surface-faint`, ...) for dark and light, and points the shadcn variables at them. Components
use classes, never raw colours:

| Role                                      | Class                                                                             |
| ----------------------------------------- | --------------------------------------------------------------------------------- |
| `background`, `surface`, `surface-raised` | `bg-background`, `bg-card` or `bg-surface`, `bg-surface-raised`                   |
| `outline`                                 | `border-border`                                                                   |
| `on-surface`, `-variant`, `-faint`        | `text-foreground`, `text-muted-foreground`, `text-faint`                          |
| `primary`, `on-primary`                   | `bg-primary`, `text-primary-foreground`                                           |
| Money colours                             | `text-income`, `bg-income/12`, and the same for `negative`, `savings`, `transfer` |
| Category colours without a ZenMoney one   | `var(--category-1)` to `var(--category-8)`, through `categoryColor`               |
| Behind dialogs and sheets                 | `bg-scrim`                                                                        |
| Hover and pressed washes                  | `bg-hover`, `bg-active` (Fluid)                                                   |

Radius classes: `rounded-md` 6px (sm), `rounded-lg` 8px (md), `rounded-xl` 12px (lg),
`rounded-full`. Fixed sizes: `h-row` 44px, `w-rail` 56px, `w-panel` 300px, `w-pane` 400px.
Surfaces have no shadow; only floating layers (menus, popovers, toasts, dialogs) take Fluid's
elevation shadow.

Contrast: in light, `income`, `negative`, `savings` and `transfer` measure 3.4 to 4.5 on `surface`
(large-text level), and `on-surface-faint` fails in both themes by design, since it is reserved for
disabled text, placeholders and chart axes, never for figures. The gold focus ring is 1.8:1 on white.
The category palette's icons measure 3.1 to 4.3 on their chip in light and 5 to 7.7 in dark.
`outline` as a field border is 1.1 to 1.3 against the surfaces it sits on, so a field reads by its
label and position more than by its border; in dark dialogs (`surface-raised`) it is faintest.

## Typography

Geist for everything, Geist Mono only for identifiers and keyboard hints. Cyrillic and the tenge
sign must render; verify both when changing fonts. Geist has no `₸` and no arrows, so those glyphs
come from the system UI face, next in the font stack.

| Style     | Size / weight          | Use                                            |
| --------- | ---------------------- | ---------------------------------------------- |
| `display` | 40 / 500, -3% tracking | The one headline number of a screen.           |
| `title`   | 20 / 500               | Screen titles, tile values.                    |
| `body`    | 14 / 400               | Rows, forms, most text.                        |
| `label`   | 12 / 500               | Column heads, group heads, chips, axis labels. |

In code these are the `type-display`, `type-title`, `type-body` and `type-label` utilities. A
`font-*` class next to one of them wins. Sentence case everywhere. No uppercase labels.

### Amounts

- Always `tabular-nums`, right-aligned in columns.
- Space as the thousands separator, comma or point by locale: `26 320,00 ₸`, `31 240.00 ₸`. The
  currency follows the number after a no-break space in every language, also in English.
- Minor units appear only when they are not zero, in the same ink as the integer part:
  `623 362.47 ₸`, `61.40 USDT`. A whole amount has none: `37 300 ₸`, `0 ₸`, never `5 000.00 ₸`.
- Income has a leading `+` and the `income` color. Expenses have no sign and plain ink. A negative
  balance has a leading `−` (U+2212) and the `negative` color.
- A converted amount is shown as an exact figure, with no `≈`. Its tooltip gives the native amount,
  the rate, and the rate date.
- Cross-currency transfers show both sides: `27 750 ₸ → 61,40 USDT`.

## Components

Built from shadcn/ui on Base UI (`base-nova`), themed through CSS variables. Use the primitive
before writing markup. Primitives live in `apps/web/src/components/ui`; the product components
below live in `apps/web/src/components` as compound slots. `/design-system` renders all of them.

| Source           | Primitives                                                                                                                                            |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fluid (`@fluid`) | button, tabs, select, combobox, command menu, dropdown, date picker, calendar, dialog, tooltip, switch, checkbox, field, input, textarea, scroll area |
| shadcn/ui        | Shell and the primitives Fluid does not provide (see Components).                                                                                     |

Key caps are `KeyCaps` from `lib/key-cap`, not shadcn `kbd`.

- **Surface.** `Card`: `surface` fill, 12px, no border, no shadow. Every panel and main region.

- **Row.** 44px, icon chip, title, muted second line (account, payee), amount on the right.
  Selection is a `surface-raised` fill with an 8px radius. Used for transactions, accounts, and
  movements.
- **Stat.** Label, value in `title`, optional delta. No card of its own when several sit in a row;
  they share one surface and are separated by spacing.
- **Delta pill.** `+6,7%` on a 12% tint of its money color, full radius.
- **Segmented control.** Periods (`1M 3M YTD 1Y All`) and view switches. `SegmentedControl`, on
  the `segmented` ToggleGroup: an outlined group, the chosen item on `surface-raised`.
- **Chip filter.** Removable chips above a list; each maps to a URL search param.
- **Editor.** Tabs for Expense, Income, Transfer (Debt joins when lending is designed; a debt is
  edited as the transfer it is). The amount field is first, large, and accepts math
  (`1200+350*2`); the result shows under it. A transfer between currencies asks for both amounts.
  Save `⌘↵`, close `Esc`, Delete asks first, Duplicate opens a copy dated today.
- **Command palette.** `⌘K` for navigation, actions (new transaction, sync, hide savings, the
  panel, lock), theme and language.
- **Shortcuts.** Shown as key caps beside their action, except on a touch-first device. `⌘K` menu, `G O` / `G T` / `G S` screens, `N` new transaction, `/` search,
  `J` `K` move through a list and `Enter` opens, `[` `]` previous and next month, `⇧H` hide
  savings, `⌘B` accounts panel, `⌘↵` save. Single-key shortcuts can be turned off in Settings.
- **Empty, loading, error.** shadcn `Empty`, `Skeleton`, `Alert`. Every data region has all three,
  inside its Card: skeleton rows the size of the real ones, an Empty with a way forward, an Alert
  with a retry.

## Charts

TanStack Charts. Load its Intent skills before building one.

- Prefer classic chart types that people already know how to read: bars for amounts per period,
  diverging bars for income against expenses, a line for a running total. Reach for an area only
  when the filled region itself means something, as in the savings growth chart.
- Lines are 2px. Areas fill at 12 to 16% of the line color, flat, no gradient.
- Axes: no axis lines, horizontal grid in `outline`, labels in `on-surface-faint` at 12px.
- Hover: a vertical crosshair in `on-surface-variant`, a dot on each series, and a tooltip on
  `surface-raised` listing every series with its exact value, then the total.
- Legends are chips that toggle series.
- Sankey for cash flow: income sources on the left, spending groups and savings on the right.
  Links take the color of their destination at 30% and highlight their whole path on hover.
- Category breakdowns show a donut and a ranked list side by side, never behind a toggle. The
  donut's inner ring is categories and its outer ring is their subcategories in a lighter tint.
  Hovering a slice or a row highlights both; the donut's center shows that item's name, amount
  and share, or the total when nothing is hovered. Income gets the same block as expenses.
- Analytics adds three alternative chart types for the same breakdown: Trend (bars stacked by
  category across months, with an average line), Tiles (treemap) and Bubbles.

## Screens

| Screen       | Question it answers                                                 |
| ------------ | ------------------------------------------------------------------- |
| Overview     | How is this month going?                                            |
| Transactions | What happened, and is it recorded right?                            |
| Savings      | How much have I saved, where did it come from, and where did it go? |
| Analytics    | Where does my money go over time, and how is my net worth moving?   |
| Budgets      | Am I within plan?                                                   |
| Account      | What happened on this account?                                      |

### Overview

Top to bottom: month stats, the spending chart, transactions next to planned operations, then
"Where it came from" (income, left) and "Where it went" (expenses, right).

Built so far: the month stats against the month before, the month's latest transactions, and the
two ranked lists by top-level category. The spending chart, planned operations, the forecast and
the donuts come next; until then they are left out rather than drawn as empty boxes.

The spending chart drives the transaction list. With nothing selected the list shows the latest
transactions of the month. Hovering or clicking a day puts a crosshair on the chart and the list
shows that day's transactions, with a control to clear the day.

A finished month shows the whole month: the spending line runs to the last day against the
previous month, the fourth stat is "Left over", and planned operations show what was paid.

The current month adds a forecast. The actual line stops at today; a dashed line continues to the
end of the month with a shaded range around it. The forecast is planned operations still to come
plus the average daily spend of recent months. The Expenses stat states the forecast total, and the
fourth stat becomes "Left to spend" with a per-day figure.

### Analytics

Three tabs. Breakdown: one month of expenses or income, by category or payee, as a donut, trend,
tiles or bubbles, with a month strip, the change against the previous month, what grew and fell,
and the largest transactions. Trends: net worth by month stacked by account group, income and
expenses as diverging monthly bars (income up, expenses down) with a line for the amount kept, and
balance history: one overall row for cards and accounts, one for savings, then a row per account.
Hovering any row moves one shared crosshair, and every row reads out that day. Year in review: not designed yet.

### Savings

The savings set is every account marked as savings or of type deposit, editable by the user.
Everything is shown in one display currency with daily historical rates.

1. **Headline.** Total savings, change over the period as a delta pill, period and currency
   controls.
2. **Growth chart.** The value line in `savings` over a dashed net-contributions line. The gap
   between them is growth that the user did not deposit: interest and exchange-rate change. Hover
   shows the date, the total, each account, and contributions to date. A toggle stacks the area by
   account or by currency.
3. **What changed.** A waterfall from opening to closing balance: contributions, withdrawals,
   interest, direct expenses, exchange-rate change. Each bar opens the transactions behind it.
4. **Movements.** Every transfer into or out of the savings set. A contribution names the income
   it came from. A withdrawal names the expenses it paid for. A withdrawal that is later repaid,
   in any account or currency, is shown as one chain: taken, repaid, outstanding.
5. **Accounts.** One row per savings account: native balance, converted balance, share of the
   total, change over the period, and a sparkline.

## Motion

Interactive controls come from [Fluid Functionalism](https://www.fluidfunctionalism.com) (`@fluid`,
Base UI flavour), so they share one motion system: three spring speeds, a hover highlight that
glides between items, and labels that change weight without shifting layout. Use it where motion
helps someone track what changed, and nowhere else.

- **From Fluid:** button, tabs, dropdown and context menu, select and combobox, command menu,
  date picker and calendar, dialog, tooltip, switch, checkbox, input and field, scroll area.
  Fluid has no segmented control or toggle group; those are shadcn's ToggleGroup. Add one when a screen needs it: `pnpm dlx shadcn@latest add @fluid/base/<name> --overwrite`,
  from `apps/web`.
- **Not from Fluid:** layout, the rail and accounts panel, cards and surfaces, rows, charts,
  tables. These follow the rules in this file. Do not install the full Fluid set or its starter.
- **Settings** live in one place, `FluidProvider` in the root route: `shape="rounded"` to match the
  8px controls here, the default size step, Lucide icons. The accent (`--fluid-accent`, used for
  focus rings, selection and the switch) is the logo gold.
- Amounts never animate their weight or position. Motion is for controls, not for money.
- App shortcuts go through TanStack Hotkeys. The command menu's own `⌘K` listener stays off
  (`shortcut={null}`) and a `useHotkey("Mod+K")` opens it.
- Load the `fluid-functionalism` skill before hand-writing any animation, so custom code uses the
  system's timings.

## Registries

Vetted for this stack (React 19, Tailwind 4, Base UI). Dry-run before adding.

| Registry            | Use                                                                             |
| ------------------- | ------------------------------------------------------------------------------- |
| shadcn/ui           | Shell, primitives, `sidebar`, `command`, `kbd`, `calendar`.                     |
| Dice UI (`@diceui`) | `data-table`, `data-grid`, `mask-input`, `action-bar`.                          |
| coss ui (`@coss`)   | Date-range and number-field particles only. Its base components overwrite ours. |
| ReUI (`@reui`)      | `date-selector` for month, quarter and year periods.                            |
| bklit (`@bklit`)    | Reference for Sankey and crosshair interaction.                                 |

Also from npm: `@number-flow/react` for animated amounts, `@tanstack/react-virtual` for long lists,
`frimousse` for the emoji picker. Avoid Tremor (stale), Kibo UI (Radix-only), and the `@tablecn`
namespace (not the well-known project).

## Do not

- Do not use gradients, glows, glass, or shadows on surfaces.
- Do not put a border and a fill on the same container.
- Do not nest cards.
- Do not color an expense red.
- Do not mark amounts as approximate. A conversion at a known rate is exact.
- Do not add a control that does nothing.
