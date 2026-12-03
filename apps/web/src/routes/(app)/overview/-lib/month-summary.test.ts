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
    expect(summary.savings.direction).toBe("moved");
    expect(summary.savings.total.money).toEqual(money(250, KZT));
    expect(summary.leftOver.total.money).toEqual(money(150, KZT));
    expect(summary.income.change).toBeCloseTo(0.25);
    expect(summary.expenses.change).toBeCloseTo(-0.2);
    // nothing was saved the month before
    expect(summary.savings.change).toBeNull();
    expect(summary.savings.share).toBeCloseTo(0.25);
    expect(summary.leftShare).toBeCloseTo(0.15);
  });

  it("has no shares in a month without income", () => {
    const summary = monthSummary([expense(10)], [], context);
    expect(summary.savings.share).toBeNull();
    expect(summary.leftOver.total.money).toEqual(money(-10, KZT));
  });

  it("gives no share of income where the figure is not a part of it", () => {
    // early in a month: little income so far, more moved and spent than came in
    const summary = monthSummary([income(100), toSavings(108), expense(52)], [], context);
    expect(summary.savings.direction).toBe("moved");
    // 108% of income is not a share of it
    expect(summary.savings.share).toBeNull();
    // nor is a negative amount left over
    expect(summary.leftOver.total.money).toEqual(money(-60, KZT));
    expect(summary.leftShare).toBeNull();
  });

  it("reads a month that took more out of savings than it put in as taken, with a positive amount", () => {
    const fromSavings = row({
      outcomeAccount: A.deposit,
      incomeAccount: A.card,
      outcome: 300,
      income: 300,
    });
    const summary = monthSummary(
      [income(1000), expense(900), toSavings(100), fromSavings],
      [],
      context,
    );
    expect(summary.savings.direction).toBe("taken");
    expect(summary.savings.total.money).toEqual(money(200, KZT));
    // no share of income: nothing of the income went to savings
    expect(summary.savings.share).toBeNull();
    // what came back from savings is left to spend
    expect(summary.leftOver.total.money).toEqual(money(300, KZT));
  });
});
