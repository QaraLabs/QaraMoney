import { describe, expect, it } from "vite-plus/test";

import { money } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { monthSummary } from "./month-summary";

const d = demoDiff(new Date(2026, 10, 18));
const KZT = demoIds.instrument.KZT;
const context = {
  currency: KZT,
  rates: new Map((d.instrument ?? []).map((i) => [i.id, i])),
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
};
const A = demoIds.account;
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
