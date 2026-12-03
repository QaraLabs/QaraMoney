import type { PeriodPreset } from "#/lib/period.ts";

// What the Trends page can show, as its search params spell it. Apart from the page and its
// helpers, so validating the URL does not load them before the page is opened.

/** The presets the period picker offers here (DESIGN.md, Period picker); a year when none is set. */
export const TRENDS_PRESETS: readonly PeriodPreset[] = ["ytd", "1y", "last-year", "3y", "all"];
export const TRENDS_DEFAULT_PERIOD = "1y" satisfies PeriodPreset;

/** The spans Trends once offered as `range`, still read from old links and mapped to presets. */
export const TREND_RANGES = ["1Y", "3Y", "All"] as const;
export type TrendRange = (typeof TREND_RANGES)[number];
