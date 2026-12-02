import type { Ledger } from "#/hooks/use-ledger.ts";
import { foldGroups, type MonthBreakdown } from "#/lib/breakdown.ts";
import { categoryColor, paletteIndex } from "#/lib/category.ts";
import type { Money } from "#/lib/money.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { m } from "#/shared/i18n/messages.js";

// One month's breakdown as the lines a chart and its ranked list draw: the largest groups and the
// rest folded into one line, each with its name and colour. A category keeps its own colour
// (`categoryColor`); a payee takes a palette colour picked by its name, so it keeps it too.

export interface BreakdownSlice {
  readonly key: string;
  /** The line it belongs to: its own key for a top-level line. */
  readonly group: string;
  readonly label: string;
  readonly color: string;
  readonly total: Money;
  readonly share: number | null;
}

export interface BreakdownItem extends BreakdownSlice {
  readonly tag: Tag | null;
  /** Relative change against the month before; null when it had nothing then. */
  readonly change: number | null;
  readonly count: number;
  /** Subcategories, for the donut's outer ring; empty for payees and the folded rest. */
  readonly children: readonly BreakdownSlice[];
}

export const REST_KEY = "\u0000rest";

export function breakdownItems(b: MonthBreakdown, ledger: Ledger, limit = 8): BreakdownItem[] {
  const { top, rest } = foldGroups(b, limit);
  const items = top.map((g): BreakdownItem => {
    const key = g.key === "" ? "\u0000none" : g.key;
    const color =
      b.grouping === "category"
        ? g.tag
          ? categoryColor(g.tag, ledger.tagsById)
          : "var(--on-surface-faint)"
        : g.payee
          ? `var(--category-${paletteIndex(g.key) + 1})`
          : "var(--on-surface-faint)";
    const label =
      b.grouping === "category"
        ? (g.tag?.title ?? m.tx_no_category())
        : (g.payee ?? m.breakdown_no_payee());
    return {
      key,
      group: key,
      label,
      color,
      tag: g.tag,
      total: g.total,
      share: g.share,
      change: g.change,
      count: g.transactionIds.length,
      children: g.children.map((c) => ({
        key: `${key}/${c.key}`,
        group: key,
        label: c.tag?.title ?? label,
        color,
        total: c.total,
        share: c.share,
      })),
    };
  });
  if (rest)
    items.push({
      key: REST_KEY,
      group: REST_KEY,
      label: m.overview_more_rows({ count: rest.count }),
      color: "var(--chart-4)",
      tag: null,
      total: rest.total,
      share: rest.share,
      change: null,
      count: rest.count,
      children: [],
    });
  return items;
}

/**
 * How the list beside a chart lights up a line in it: the chart sets this when it renders to a
 * function that focuses that line's mark (through its own controlled focus, so its focus states
 * follow), or clears the focus for null.
 */
export type FocusLink = { current: ((group: string | null) => void) | null };
