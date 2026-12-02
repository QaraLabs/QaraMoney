import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { matchesSearch } from "./search";

const d = demoDiff(new Date(2026, 10, 18));
const lookups = {
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  accountsById: new Map((d.account ?? []).map((a) => [a.id, a])),
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
};
const base = d.transaction?.[0];
if (!base) throw new Error("fixture changed");
const groceries: Transaction = {
  ...base,
  incomeAccount: demoIds.account.card,
  outcomeAccount: demoIds.account.card,
  income: 0,
  outcome: 31240.5,
  tag: [demoIds.tag.groceries],
  merchant: demoIds.merchant.greenMarket,
  payee: "Green Market",
  comment: "Ёлка на праздник",
};

describe("search", () => {
  it("matches payee, category, its parent, account and comment, every word", () => {
    expect(matchesSearch(groceries, "green", lookups)).toBe(true);
    expect(matchesSearch(groceries, "groceries", lookups)).toBe(true);
    expect(matchesSearch(groceries, "food", lookups)).toBe(true);
    expect(matchesSearch(groceries, "steppe market", lookups)).toBe(true);
    expect(matchesSearch(groceries, "елка", lookups)).toBe(true);
    expect(matchesSearch(groceries, "green taxi", lookups)).toBe(false);
  });

  it("matches the start of an amount however it is typed", () => {
    expect(matchesSearch(groceries, "31240", lookups)).toBe(true);
    expect(matchesSearch(groceries, "31 240", lookups)).toBe(true);
    expect(matchesSearch(groceries, "31240,5", lookups)).toBe(true);
    expect(matchesSearch(groceries, "3124", lookups)).toBe(true);
    expect(matchesSearch(groceries, "1240", lookups)).toBe(false);
  });

  it("lets everything through an empty query", () => {
    expect(matchesSearch(groceries, "  ", lookups)).toBe(true);
  });
});
