import { describe, expect, it, vi } from "vite-plus/test";

import { toUnits } from "#/lib/money";

import { demoReceipt, fetchReceipt, ReceiptUnavailableError } from "./receipts";

const relay = "https://api.example.dev";

describe("receipt items", () => {
  it("asks the relay with the token and reads ZenMoney's answer", async () => {
    const fetch = vi.fn(async (_url: RequestInfo | URL, _init?: RequestInit) =>
      Response.json({
        payee: "Shop",
        items: [{ name: "Milk", quantity: "2", price: 250, sum: "500.00" }],
      }),
    );
    const details = await fetchReceipt("tok", "t=1&s=500", { relay, fetch });
    expect(details.items).toEqual([{ name: "Milk", quantity: 2, price: 250, sum: 500 }]);
    const [url, init] = fetch.mock.calls[0] ?? [];
    expect(url).toBe(`${relay}/receipt`);
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer tok");
  });

  it("names why items are unavailable", async () => {
    const reason = (promise: Promise<unknown>) =>
      promise.then(
        () => null,
        (error: unknown) => (error instanceof ReceiptUnavailableError ? error.reason : error),
      );
    expect(await reason(fetchReceipt("tok", "x", { relay: "" }))).toBe("no-relay");
    const status = (code: number) => async () => new Response("{}", { status: code });
    expect(await reason(fetchReceipt("tok", "x", { relay, fetch: status(404) }))).toBe("not-found");
    expect(await reason(fetchReceipt("tok", "x", { relay, fetch: status(502) }))).toBe("failed");
    const empty = async () => Response.json({ items: [] });
    expect(await reason(fetchReceipt("tok", "x", { relay, fetch: empty }))).toBe("not-found");
  });

  it("gives the demo items that add up to the receipt's total", () => {
    const { items } = demoReceipt("https://consumer.wofd.kz/?i=1&f=2&s=5320.00&t=20261203T183000");
    expect(items.reduce((sum, item) => sum + toUnits(item.sum), 0)).toBe(toUnits(5320));
  });
});
