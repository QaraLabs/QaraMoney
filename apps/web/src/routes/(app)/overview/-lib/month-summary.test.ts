import { describe, expect, it } from "vite-plus/test";

import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { money } from "#/lib/money.ts";
import { buildRateTable } from "#/lib/rates.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { monthSummary } from "./month-summary";

const d = demoDiff(new Date(2026, 10, 18));
const KZT = demoIds.instrument.KZT;
const USD = demoIds.instrument.USD;
// no historical days: every conversion is the fixture's current rate
const context: AnalyticsContext = {
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchantsById: new Map(),
  rates: buildRateTable({ base: KZT, instruments: d.instrument ?? [], days: [], maxAgeDays: 0 }),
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
  it("counts loan payments apart from expenses and savings, so the figures still add up", () => {
    const summary = monthSummary(
      [
        income(1000),
        expense(300),
        toSavings(400),
        // a payment from the card and one straight from savings
        row({ outcomeAccount: A.card, incomeAccount: A.loan, outcome: 100, income: 100 }),
        row({ outcomeAccount: A.deposit, incomeAccount: A.loan, outcome: 50, income: 50 }),
      ],
      [],
      context,
    );
    expect(summary.expenses.total).toEqual(money(300, KZT));
    expect(summary.loans.total).toEqual(money(150, KZT));
    expect(summary.loans.paid).toEqual(money(150, KZT));
    expect(summary.loans.borrowed).toEqual(money(0, KZT));
    expect(summary.loans.withExpenses).toEqual(money(450, KZT));
    // the payment from savings is money taken from them
    expect(summary.savings.total).toEqual(money(350, KZT));
    // 1000 − 300 − 150 − 350
    expect(summary.leftOver.total).toEqual(money(200, KZT));
  });

  it("nets a loan paid out against what was repaid", () => {
    const summary = monthSummary(
      [row({ outcomeAccount: A.loan, incomeAccount: A.card, outcome: 600, income: 600 })],
      [],
      context,
    );
    expect(summary.loans.total).toEqual(money(-600, KZT));
    expect(summary.loans.borrowed).toEqual(money(600, KZT));
    // the borrowed money sits on the card
    expect(summary.leftOver.total).toEqual(money(600, KZT));
  });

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
    expect(summary.income.total).toEqual(money(1000, KZT));
    expect(summary.expenses.total).toEqual(money(600, KZT));
    expect(summary.savings.total).toEqual(money(250, KZT));
    expect(summary.savings.added).toEqual(money(250, KZT));
    expect(summary.savings.taken).toEqual(money(0, KZT));
    expect(summary.leftOver.total).toEqual(money(150, KZT));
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
    expect(summary.leftOver.total).toEqual(money(-10, KZT));
  });

  it("gives no share of income where the figure is not a part of it", () => {
    // early in a month: little income so far, more moved and spent than came in
    const summary = monthSummary([income(100), toSavings(108), expense(52)], [], context);
    // 108% of income is not a share of it
    expect(summary.savings.share).toBeNull();
    // nor is a negative amount left over
    expect(summary.leftOver.total).toEqual(money(-60, KZT));
    expect(summary.leftShare).toBeNull();
  });

  it("nets what was taken from savings against what was added, and keeps both", () => {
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
    expect(summary.savings.added).toEqual(money(100, KZT));
    expect(summary.savings.taken).toEqual(money(300, KZT));
    expect(summary.savings.total).toEqual(money(-200, KZT));
    // no share of income: nothing of the income stayed in savings
    expect(summary.savings.share).toBeNull();
    // what came back from savings is left to spend
    expect(summary.leftOver.total).toEqual(money(300, KZT));
  });

  it("nets a refund against expenses instead of counting it as income, as the donuts do", () => {
    // money back in an expense-only category
    const refund = income(40, demoIds.tag.groceries);
    const summary = monthSummary(
      [income(1000), expense(600, demoIds.tag.groceries), refund],
      [],
      context,
    );
    expect(summary.income.total).toEqual(money(1000, KZT));
    expect(summary.expenses.total).toEqual(money(560, KZT));
    expect(summary.leftOver.total).toEqual(money(440, KZT));
  });

  it("counts interest paid onto a deposit as added to savings, not as left over", () => {
    const interest = row({
      incomeAccount: A.deposit,
      outcomeAccount: A.deposit,
      income: 70,
      outcome: 0,
      tag: [demoIds.tag.interest],
    });
    const summary = monthSummary(
      [income(1000), expense(600), toSavings(100), interest],
      [],
      context,
    );
    expect(summary.income.total).toEqual(money(1070, KZT));
    expect(summary.savings.added).toEqual(money(170, KZT));
    // income − expenses = added to savings + left over
    expect(summary.leftOver.total).toEqual(money(300, KZT));
  });

  it("values a move into foreign-currency savings by what left the account", () => {
    const bought = row({
      outcomeAccount: A.card,
      outcomeInstrument: KZT,
      outcome: 51000,
      incomeAccount: A.savingsUsd,
      incomeInstrument: USD,
      income: 100,
    });
    const summary = monthSummary([income(60000), bought], [], context);
    expect(summary.savings.added).toEqual(money(51000, KZT));
    expect(summary.leftOver.total).toEqual(money(9000, KZT));
  });
});
