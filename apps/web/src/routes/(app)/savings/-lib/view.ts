// What the Savings page can show, as its search params spell it. Apart from the page and its
// helpers, so validating the URL does not load them before the page is opened.

/** The periods the headline offers (DESIGN.md, Segmented control). */
export const SAVINGS_PERIODS = ["1M", "3M", "YTD", "1Y", "All"] as const;
export type SavingsPeriod = (typeof SAVINGS_PERIODS)[number];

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
