import { shiftMonth, type Month } from "#/lib/month.ts";

// What the Breakdown page can show, as its search params spell it (DESIGN.md, Breakdown).

export const BREAKDOWN_KINDS = ["expense", "income"] as const;
export const BREAKDOWN_GROUPINGS = ["category", "payee"] as const;
export const BREAKDOWN_CHARTS = ["donut", "trend", "tiles", "bubbles"] as const;

/** The strip shows twelve months with the chosen one in it: up to six after it, never the future. */
export function stripEnd(month: Month, now: Month): Month {
  const later = shiftMonth(month, 6);
  return later < now ? later : month > now ? month : now;
}
