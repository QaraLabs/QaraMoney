import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { flowsOf, movementOf, type LedgerContext } from "./ledger";
import { convert, money, toUnits } from "./money";

const d = demoDiff(new Date(2026, 10, 18));
const accountsById = new Map((d.account ?? []).map((a) => [a.id, a]));
const rates = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const KZT = demoIds.instrument.KZT;
const USD = demoIds.instrument.USD;
const context: LedgerContext = { currency: KZT, rates, accountsById };
const A = demoIds.account;

const row = (over: Partial<Transaction>): Transaction => {
  const base = d.transaction?.[0];
  if (!base) throw new Error("fixture changed");
  return { ...base, deleted: false, tag: null, ...over };
};
const expense = (account: string, amount: number, instrument: number = KZT) =>
  row({
    incomeAccount: account,
    outcomeAccount: account,
    incomeInstrument: instrument,
    outcomeInstrument: instrument,
    income: 0,
    outcome: amount,
  });
const income = (account: string, amount: number) =>
  row({
    incomeAccount: account,
    outcomeAccount: account,
    incomeInstrument: KZT,
    outcomeInstrument: KZT,
    income: amount,
    outcome: 0,
  });
const transfer = (from: string, to: string, out: number, inc = out, toInstrument = KZT) =>
  row({
    outcomeAccount: from,
    incomeAccount: to,
    outcomeInstrument: KZT,
    incomeInstrument: toInstrument,
    outcome: out,
    income: inc,
  });

describe("what a transaction means", () => {
  it("tells savings transfers and debts from plain transfers", () => {
    expect(movementOf(transfer(A.card, A.deposit, 100), accountsById)).toBe("to-savings");
    expect(movementOf(transfer(A.deposit, A.card, 100), accountsById)).toBe("from-savings");
    expect(movementOf(transfer(A.card, A.wallet, 100), accountsById)).toBe("transfer");
    expect(movementOf(transfer(A.card, A.debt, 100), accountsById)).toBe("debt");
    expect(movementOf(expense(A.card, 5), accountsById)).toBe("expense");
  });
});

describe("flows", () => {
  it("keeps income, expenses and transfers apart and nets savings", () => {
    const flows = flowsOf(
      [
        income(A.card, 1000),
        expense(A.card, 300),
        transfer(A.card, A.wallet, 50),
        transfer(A.card, A.deposit, 200),
        transfer(A.deposit, A.card, 40),
        transfer(A.card, A.debt, 70),
        { ...expense(A.card, 999), deleted: true },
      ],
      context,
    );
    expect(flows.income.money).toEqual(money(1000, KZT));
    expect(flows.expenses.money).toEqual(money(300, KZT));
    expect(flows.transfers.money).toEqual(money(290, KZT));
    expect(flows.movedToSavings.money).toEqual(money(160, KZT));
    expect(flows.income.rateDate).toBeNull();
  });

  it("converts other currencies explicitly and names the rate date", () => {
    const flows = flowsOf([expense(A.usdCard, 10, USD), expense(A.card, 1)], context);
    const converted = convert(money(10, USD), KZT, rates).money.units;
    expect(flows.expenses.money.units).toBe(converted + toUnits(1));
    expect(flows.expenses.rateDate).not.toBeNull();
  });
});
