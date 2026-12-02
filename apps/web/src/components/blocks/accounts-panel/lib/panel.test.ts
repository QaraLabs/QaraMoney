import { describe, expect, it } from "vite-plus/test";

import { convert, money } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { debtsOf, panelGroups } from "./panel";

const d = demoDiff(new Date(2026, 10, 18));
// the replica never publishes another client's service account
const accounts = (d.account ?? []).filter((a) => a.id !== demoIds.account.service);
const base = d.transaction?.[0];
if (!base) throw new Error("fixture changed");
const rates = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const merchants = new Map((d.merchant ?? []).map((m) => [m.id, m]));
const { KZT, USD } = demoIds.instrument;
const A = demoIds.account;

describe("accounts panel", () => {
  it("totals in-balance accounts in the main currency, converting the others explicitly", () => {
    const { balance, groups } = panelGroups(accounts, KZT, rates);
    const inBalance = accounts.filter((a) => a.inBalance);
    expect(inBalance.map((a) => a.id)).not.toContain(A.deposit);
    const expected = inBalance.reduce(
      (sum, a) => sum + convert(money(a.balance, a.instrument), KZT, rates).money.units,
      0,
    );
    expect(balance.money).toEqual({ units: expected, instrument: KZT });
    // the USD card was converted
    expect(inBalance.some((a) => a.instrument === USD)).toBe(true);
    expect(balance.rateDate).not.toBeNull();
    expect(groups.map((g) => g.group)).toEqual(["accounts", "savings", "debts"]);
  });

  it("lists debts per person, owed to me and I owe", () => {
    const debts = debtsOf(d.transaction ?? [], new Set([A.debt]), merchants, KZT, rates);
    expect(debts.people.every((p) => p.amount.units > 0)).toBe(true);
    const alex = debts.people.find((p) => p.name === "Alex");
    expect(alex).toBeDefined();
    const lent = debtsOf(
      [
        ...(d.transaction ?? []),
        // borrowed 500 from Sam: from the debt account into the wallet
        {
          ...base,
          id: "borrow",
          deleted: false,
          outcomeAccount: A.debt,
          incomeAccount: A.wallet,
          outcomeInstrument: KZT,
          incomeInstrument: KZT,
          outcome: 500,
          income: 500,
          merchant: null,
          payee: "Sam",
        },
      ],
      new Set([A.debt]),
      merchants,
      KZT,
      rates,
    );
    expect(lent.people.find((p) => p.name === "Sam")).toMatchObject({
      direction: "i-owe",
      amount: money(500, KZT),
    });
    expect(lent.iOwe).toEqual(money(500, KZT));
    expect(lent.owedToMe).toEqual(debts.owedToMe);
  });
});
