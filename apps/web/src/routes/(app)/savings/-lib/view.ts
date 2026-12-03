import { m } from "#/shared/i18n/messages.js";

// What the Savings page can show, as its search params spell it. Apart from the page and its
// helpers, so validating the URL does not load them before the page is opened.

/** The periods the headline offers (DESIGN.md, Segmented control). */
export const SAVINGS_PERIODS = ["1M", "3M", "YTD", "1Y", "All"] as const;
export type SavingsPeriod = (typeof SAVINGS_PERIODS)[number];

/** A period's name, as its control's label and the page title say it. */
export const periodLabel = (period: SavingsPeriod): string =>
  ({
    "1M": m.period_1m(),
    "3M": m.period_3m(),
    YTD: m.period_ytd(),
    "1Y": m.period_1y(),
    All: m.period_all(),
  })[period];

/** How the growth chart's area is split: one total, or stacked by account or by currency. */
export const GROWTH_VIEWS = ["total", "account", "currency"] as const;
export type GrowthView = (typeof GROWTH_VIEWS)[number];

/** The waterfall's bars between opening and closing, in this order. */
export const WATERFALL_KINDS = [
  "contributions",
  "withdrawals",
  "interest",
  "expenses",
  "other-income",
  "exchange-rate",
] as const;
export type WaterfallKind = (typeof WATERFALL_KINDS)[number];
