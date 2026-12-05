import { describe, expect, it } from "vite-plus/test";

import type { MerchantUsage } from "#/lib/merchant-usage.ts";
import { buildMerchant } from "#/shared/api/zenmoney/merchants.ts";

import { payeeEntries } from "./payees.ts";

describe("payeeEntries", () => {
  const context = { user: 1, now: 0 };
  const merchants = [
    buildMerchant({ title: "Green market" }, { ...context, id: "b" }),
    buildMerchant({ title: "City Taxi" }, { ...context, id: "c" }),
    buildMerchant({ title: "GREEN MARKET" }, { ...context, id: "a" }),
    buildMerchant({ title: "Ёлка" }, { ...context, id: "d" }),
  ];
  const used: MerchantUsage = {
    count: 3,
    place: true,
    person: false,
    terms: ["grn mkt 015"],
    domain: "green.example",
  };
  const usage = new Map([["a", used]]);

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

  it("finds a payee by the bank's wording of it", () => {
    expect(payeeEntries(merchants, usage, "mkt 015", "en")).toEqual([
      { merchant: merchants[2], count: 3, domain: "green.example" },
    ]);
  });
});
