import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import { buildMerchant } from "#/shared/api/zenmoney/merchants.ts";

import { merchantUsage, payeeEntries } from "./payees.ts";

const d = demoDiff(new Date(2026, 10, 18));
const transactions = d.transaction ?? [];
const M = demoIds.merchant;

describe("merchantUsage", () => {
  it("counts live linked transactions; a typed payee without a record is not counted", () => {
    const usage = merchantUsage(transactions);
    const linked = transactions.filter((t) => !t.deleted && t.merchant === M.greenMarket);
    expect(usage.get(M.greenMarket)).toBe(linked.length);
    expect(linked.length).toBeGreaterThan(0);
    const total = [...usage.values()].reduce((a, b) => a + b, 0);
    expect(total).toBe(transactions.filter((t) => !t.deleted && t.merchant !== null).length);
    // soft-deleted rows do not count
    expect(merchantUsage(linked.map((t) => ({ ...t, deleted: true }))).size).toBe(0);
  });
});

describe("payeeEntries", () => {
  const context = { user: 1, now: 0 };
  const merchants = [
    buildMerchant({ title: "Green market" }, { ...context, id: "b" }),
    buildMerchant({ title: "City Taxi" }, { ...context, id: "c" }),
    buildMerchant({ title: "GREEN MARKET" }, { ...context, id: "a" }),
    buildMerchant({ title: "Ёлка" }, { ...context, id: "d" }),
  ];
  const usage = new Map([["a", 3]]);

  it("sorts by name, case aside, so duplicates sit together, with their counts", () => {
    expect(payeeEntries(merchants, usage, "", "en").map((e) => [e.merchant.id, e.count])).toEqual([
      ["c", 0],
      ["b", 0],
      ["a", 3],
      ["d", 0],
    ]);
  });

  it("matches every word, case and ё aside", () => {
    expect(payeeEntries(merchants, usage, "market gr", "en").map((e) => e.merchant.id)).toEqual([
      "b",
      "a",
    ]);
    expect(payeeEntries(merchants, usage, "елка", "ru").map((e) => e.merchant.id)).toEqual(["d"]);
    expect(payeeEntries(merchants, usage, "nothing", "en")).toEqual([]);
  });
});
