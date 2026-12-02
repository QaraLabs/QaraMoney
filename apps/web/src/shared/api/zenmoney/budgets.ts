// Monthly budgets: one row per (tag, month), no id. Saving a row for an existing (tag, month) replaces it.
import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";

import { fromUnits, type Money } from "#/lib/money";

import type { Collection } from "./replica";
import { GLOBAL_BUDGET_TAG, type Budget } from "./schema";
import { toRows, useCollection, useReplica } from "./session";

export type { Budget };
export { GLOBAL_BUDGET_TAG };

/** Budgets of a month ('YYYY-MM'). Amounts are in the user's main currency. */
export function useBudgets(month: string) {
  const select = useCallback(
    (c: Collection<Budget>) => c.list.filter((b) => b.date === `${month}-01`),
    [month],
  );
  return useCollection("budget", select);
}

export function useSaveBudget() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Budget | readonly Budget[]) => replica().save({ budget: toRows(rows) }),
  });
}

/**
 * A budget row. `outcome`/`income` are exact limits (locked); leave one out to keep it unlocked, which ZenMoney reads
 * as "0 plus the month's planned operations". `null` tag = uncategorised, GLOBAL_BUDGET_TAG = the month total.
 */
export function buildBudget(
  input: {
    readonly month: string;
    readonly tag: string | null;
    readonly outcome?: Money;
    readonly income?: Money;
  },
  context: { readonly user: number; readonly now?: number },
): Budget {
  return {
    user: context.user,
    changed: context.now ?? Math.floor(Date.now() / 1000),
    tag: input.tag,
    date: `${input.month}-01`,
    income: input.income ? fromUnits(input.income.units) : 0,
    incomeLock: input.income !== undefined,
    outcome: input.outcome ? fromUnits(input.outcome.units) : 0,
    outcomeLock: input.outcome !== undefined,
    isIncomeForecast: false,
    isOutcomeForecast: false,
  };
}
