import { describe, expect, it } from "vite-plus/test";

import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";

import { monthEnd } from "./month-end.ts";
import { monthSchema } from "./month.ts";

const d = demoDiff(new Date(2026, 10, 18));
const accounts = d.account ?? [];
const rates = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const [planned] = d.reminderMarker ?? [];
if (!planned) throw new Error("fixture changed");
const { KZT } = demoIds.instrument;
const A = demoIds.account;
const NOV = monthSchema.parse("2026-11");

const marker = (from: string, to: string, amount: number, more: Partial<ReminderMarker> = {}) => ({
  ...planned,
  outcomeAccount: from,
  incomeAccount: to,
  outcomeInstrument: KZT,
  incomeInstrument: KZT,
  outcome: amount,
  income: from === to ? 0 : amount,
  date: "2026-11-25",
  state: "planned",
  ...more,
});
const end = (markers: ReminderMarker[]) => monthEnd(accounts, markers, NOV, KZT, rates);
const plannedUnits = (markers: ReminderMarker[]) => end(markers).planned.money.units / 10_000;

describe("free at the end of the month", () => {
  it("is the in-balance balance when nothing is planned", () => {
    const result = end([]);
    expect(result.free).toEqual(result.now.money);
    expect(result.now.money.units).toBeGreaterThan(0);
  });

  it("takes a planned expense away and adds planned income", () => {
    expect(plannedUnits([marker(A.card, A.card, 1000)])).toBe(-1000);
    expect(plannedUnits([marker(A.card, A.card, 500, { outcome: 0, income: 500 })])).toBe(500);
    const result = end([marker(A.card, A.card, 1000)]);
    expect(result.free.units).toBe(result.now.money.units - 1000 * 10_000);
  });

  it("counts a transfer only when money leaves or joins the balance", () => {
    // card and wallet are both in balance: nothing changes
    expect(plannedUnits([marker(A.card, A.wallet, 1000)])).toBe(0);
    // the deposit is out of balance: what goes there is gone, what comes back is there
    expect(plannedUnits([marker(A.card, A.deposit, 1000)])).toBe(-1000);
    expect(plannedUnits([marker(A.deposit, A.card, 1000)])).toBe(1000);
  });

  it("leaves out processed, skipped and other months' operations, and keeps overdue ones", () => {
    expect(
      plannedUnits([
        marker(A.card, A.card, 1, { state: "processed" }),
        marker(A.card, A.card, 2, { state: "deleted" }),
        marker(A.card, A.card, 4, { date: "2026-12-01" }),
        marker(A.card, A.card, 8, { date: "2026-10-31" }),
        marker(A.card, A.card, 16, { date: "2026-11-02" }),
      ]),
    ).toBe(-16);
  });
});
