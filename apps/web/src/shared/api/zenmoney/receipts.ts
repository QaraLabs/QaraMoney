// A fiscal receipt's items, as ZenMoney's apps read them: POST /parse_qr_code/ with the QR text.
// That endpoint sends no CORS headers, so the browser reaches it through the relay in apps/api,
// at VITE_API_URL, which forwards the call and keeps nothing. Without a relay the items are
// unavailable and the app offers the receipt's own page instead.
import { z } from "zod";

import { fromUnits, shareOf, toUnits } from "#/lib/money";

/** The relay's origin, set at build time; '' when this build has none. */
export const RELAY_URL: string = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

// Numbers may come as strings; a missing price or quantity is left out rather than guessed.
const amount = z.union([
  z.number(),
  z
    .string()
    .regex(/^-?\d+(\.\d+)?$/)
    .transform(Number),
]);
export const receiptDetailsSchema = z.object({
  payee: z.string().nullish(),
  date: z.string().nullish(),
  items: z
    .array(
      z.object({
        name: z.string(),
        quantity: amount.nullish(),
        price: amount.nullish(),
        sum: amount,
      }),
    )
    .default([]),
});
export type ReceiptDetails = z.infer<typeof receiptDetailsSchema>;
export type ReceiptItem = ReceiptDetails["items"][number];

/**
 * Why the items could not be read: no relay in this build, ZenMoney does not know the receipt
 * (yet: the operator may still be sending it), or the request failed.
 */
export class ReceiptUnavailableError extends Error {
  readonly reason: "no-relay" | "not-found" | "failed";
  constructor(reason: ReceiptUnavailableError["reason"], status?: number) {
    super(`Receipt unavailable: ${reason}${status ? ` (HTTP ${status})` : ""}`);
    this.name = "ReceiptUnavailableError";
    this.reason = reason;
  }
}

export async function fetchReceipt(
  token: string,
  code: string,
  { relay = RELAY_URL, fetch: fetchImpl = globalThis.fetch.bind(globalThis) } = {},
): Promise<ReceiptDetails> {
  if (!relay) throw new ReceiptUnavailableError("no-relay");
  const response = await fetchImpl(`${relay}/receipt`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ code }),
    // above the relay's own 50 s wait for ZenMoney
    signal: AbortSignal.timeout(55_000),
  }).catch(() => {
    throw new ReceiptUnavailableError("failed");
  });
  const body: unknown = await response.json().catch(() => null);
  // a 500 is not "no such receipt": ZenMoney fails about half its calls that way, after ~30 s, and
  // answers the same code on the next try
  if ([400, 404, 422].includes(response.status))
    throw new ReceiptUnavailableError("not-found", response.status);
  if (!response.ok) throw new ReceiptUnavailableError("failed", response.status);
  const parsed = receiptDetailsSchema.safeParse(body);
  if (!parsed.success) throw new ReceiptUnavailableError("failed");
  if (parsed.data.items.length === 0) throw new ReceiptUnavailableError("not-found");
  return parsed.data;
}

/** The demo's receipt: a few groceries that add up to the QR's total (`s`). */
export function demoReceipt(code: string): ReceiptDetails {
  const total = Number(new URLSearchParams(code.split("?").pop() ?? "").get("s"));
  if (!(total > 0)) throw new ReceiptUnavailableError("not-found");
  const units = toUnits(total);
  const lines: [name: string, quantity: number, share: number][] = [
    ["Milk 3.2%, 1 l", 2, 22],
    ["Rye bread", 1, 9],
    ["Apples, kg", 1.25, 24],
    ["Coffee beans, 250 g", 1, 45],
  ];
  let left = units;
  const items = lines.map(([name, quantity, share], index) => {
    const sum = index === lines.length - 1 ? left : shareOf(units, share, 100);
    left -= sum;
    return { name, quantity, price: fromUnits(Math.round(sum / quantity)), sum: fromUnits(sum) };
  });
  return { payee: "Green Market", date: null, items };
}
