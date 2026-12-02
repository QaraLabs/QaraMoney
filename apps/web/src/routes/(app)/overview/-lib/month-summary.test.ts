import { describe, expect, it } from "vite-plus/test";

import { money } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { breakdown, monthSummary } from "./month-summary";

const d = demoDiff(new Date(2026, 10, 18));
const KZT = demoIds.instrument.KZT;
const context = {
  currency: KZT,
  rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
};
const tagsById = new Map((d.tag ?? []).map((t) => [t.id, t]));
const A = demoIds.account;
const T = demoIds.tag;
const base = d.transaction?.[0];
if (!base) throw new Error("fixture changed");

const row = (over: Partial<Transaction>): Transaction => ({
  ...base,
  deleted: false,
  tag: null,
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
  ...over,
});
const expense = (amount: number, tag: string | null = null) =>
  row({
    incomeAccount: A.card,
    outcomeAccount: A.card,
    income: 0,
    outcome: amount,
    tag: tag ? [tag] : null,
  });
const income = (amount: number, tag: string | null = null) =>
  row({
    incomeAccount: A.card,
    outcomeAccount: A.card,
    income: amount,
    outcome: 0,
    tag: tag ? [tag] : null,
  });
const toSavings = (amount: number) =>
  row({ outcomeAccount: A.card, incomeAccount: A.deposit, outcome: amount, income: amount });

describe("month summary", () => {
  it("leaves transfers out of income and expenses and keeps what was saved apart", () => {
    const summary = monthSummary(
      [
        income(1000),
        expense(600),
        toSavings(250),
        row({ outcomeAccount: A.card, incomeAccount: A.wallet, outcome: 50, income: 50 }),
      ],
      [income(800), expense(750)],
      context,
    );
    expect(summary.income.total.money).toEqual(money(1000, KZT));
    expect(summary.expenses.total.money).toEqual(money(600, KZT));
    expect(summary.movedToSavings.total.money).toEqual(money(250, KZT));
    expect(summary.leftOver.total.money).toEqual(money(150, KZT));
    expect(summary.income.change).toBeCloseTo(0.25);
    expect(summary.expenses.change).toBeCloseTo(-0.2);
    // nothing was saved the month before
    expect(summary.movedToSavings.change).toBeNull();
    expect(summary.savedShare).toBeCloseTo(0.25);
    expect(summary.leftShare).toBeCloseTo(0.15);
  });

  it("has no shares in a month without income", () => {
    const summary = monthSummary([expense(10)], [], context);
    expect(summary.savedShare).toBeNull();
    expect(summary.leftOver.total.money).toEqual(money(-10, KZT));
  });
});

describe("breakdown", () => {
  it("ranks expenses by top-level category with shares, uncategorised apart", () => {
    const result = breakdown(
      [
        expense(300, T.groceries),
        expense(100, T.cafe),
        expense(500, T.rent),
        expense(100),
        income(999, T.salary),
      ],
      "expense",
      context,
      tagsById,
    );
    expect(result.total.money).toEqual(money(1000, KZT));
    expect(result.rows.map((r) => [r.tag?.title ?? null, r.total, r.share])).toEqual([
      ["Home", money(500, KZT), 0.5],
      ["Food", money(400, KZT), 0.4],
      [null, money(100, KZT), 0.1],
    ]);
    expect(result.rest).toBeNull();
  });

  it("folds the tail into one line", () => {
    const tags = [T.food, T.transport, T.home, T.salary, T.interest, T.gifts, T.taxi];
    const result = breakdown(
      tags.map((tag, i) => income(100 * (i + 1), tag)),
      "income",
      context,
      tagsById,
      3,
    );
    expect(result.rows).toHaveLength(3);
    // taxi belongs to transport, so six top-level groups: three shown, three folded
    expect(result.rest?.count).toBe(3);
  });
});
