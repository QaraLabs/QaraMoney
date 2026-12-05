import { expect, it } from "vite-plus/test";

import { money } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { expensesByCategory } from "./summary.ts";

const d = demoDiff(new Date(2026, 10, 18));
const context = {
  currency: demoIds.instrument.KZT,
  rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
};
const base = d.transaction?.[0];
if (!base) throw new Error("fixture changed");
const expense = (outcome: number, tag: string | null): Transaction => ({
  ...base,
  deleted: false,
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: 0,
  outcome,
  incomeInstrument: demoIds.instrument.KZT,
  outcomeInstrument: demoIds.instrument.KZT,
  tag: tag === null ? null : [tag],
});

it("sums expenses by top-level category, largest first, and leaves transfers out", () => {
  const lines = expensesByCategory(
    [
      expense(100, demoIds.tag.groceries),
      expense(50, demoIds.tag.cafe),
      expense(400, demoIds.tag.rent),
      expense(20, null),
      { ...expense(999, null), incomeAccount: demoIds.account.wallet, income: 999 },
    ],
    context,
  );
  expect(lines.map((l) => [l.tag?.id ?? null, l.total.money])).toEqual([
    [demoIds.tag.home, money(400, demoIds.instrument.KZT)],
    [demoIds.tag.food, money(150, demoIds.instrument.KZT)],
    [null, money(20, demoIds.instrument.KZT)],
  ]);
});

it("leaves an opening amount dated at the epoch out of the expenses", () => {
  const lines = expensesByCategory(
    [expense(100, demoIds.tag.groceries), { ...expense(700, null), date: "1970-01-01" }],
    context,
  );
  expect(lines.map((l) => l.total.money)).toEqual([money(100, demoIds.instrument.KZT)]);
});
