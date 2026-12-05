import { describe, expect, it } from "vite-plus/test";

import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { money, sumMoney } from "#/lib/money.ts";
import { buildRateTable } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { balanceWaterfall, type BalanceKind } from "./balance-waterfall.ts";

const d = demoDiff(new Date(2026, 10, 18));
const KZT = demoIds.instrument.KZT;
const A = demoIds.account;
const base = d.transaction?.[0];
if (!base) throw new Error("fixture changed");

// every account in tenge with a known balance today, so the figures are plain sums
const balances: Record<string, number> = { [A.card]: 10_000, [A.wallet]: 500 };
const accounts: Account[] = (d.account ?? []).map((a) => ({
  ...a,
  instrument: KZT,
  balance: balances[a.id] ?? 0,
}));
const ctx: AnalyticsContext = {
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchantsById: new Map(),
  rates: buildRateTable({ base: KZT, instruments: d.instrument ?? [], days: [], maxAgeDays: 0 }),
};

let next = 0;
const row = (date: string, over: Partial<Transaction>): Transaction => ({
  ...base,
  id: `t${next++}`,
  date,
  deleted: false,
  tag: null,
  incomeInstrument: KZT,
  outcomeInstrument: KZT,
  ...over,
});
const move = (date: string, from: string, to: string, amount: number) =>
  row(date, { outcomeAccount: from, incomeAccount: to, outcome: amount, income: amount });
const own = (date: string, income: number, outcome: number, account: string = A.card) =>
  row(date, { incomeAccount: account, outcomeAccount: account, income, outcome });

const marker = (date: string, outcome: number, state = "planned"): ReminderMarker => ({
  ...own(date, 0, outcome),
  incomeAccount: A.card,
  outcomeAccount: A.card,
  reminder: "r",
  state,
  notify: false,
  isForecast: false,
});

const period = { from: "2026-11-01", to: "2026-12-01" };
const valueOf = (w: ReturnType<typeof balanceWaterfall>, kind: BalanceKind) =>
  w.buckets.find((b) => b.kind === kind)?.value.units;

describe("balance waterfall", () => {
  it("splits the month by what moved the set and adds up to the expected closing", () => {
    const transactions = [
      own("2026-10-20", 100, 0), // before the period: in the opening balance
      own("2026-11-02", 3000, 0),
      own("2026-11-03", 0, 1200),
      move("2026-11-04", A.card, A.deposit, 800),
      move("2026-11-05", A.deposit, A.card, 300),
      move("2026-11-06", A.card, A.loan, 400),
      own("2026-11-25", 0, 50), // recorded ahead of time: still to come
    ];
    const w = balanceWaterfall({
      accounts,
      transactions,
      markers: [
        marker("2026-11-28", 700),
        marker("2026-11-10", 999),
        marker("2026-11-29", 5, "deleted"),
      ],
      ids: new Set([A.card]),
      period,
      today: "2026-11-18",
      ctx,
    });

    expect(w.opening.date).toBe("2026-10-31");
    // today's 10 000, less the period's net 900 and plus the 50 recorded ahead
    expect(w.opening.value).toEqual(money(9150, KZT));
    expect(valueOf(w, "income")).toBe(money(3000, KZT).units);
    expect(valueOf(w, "expenses")).toBe(money(-1200, KZT).units);
    expect(valueOf(w, "transfers-out")).toBe(money(-800, KZT).units);
    expect(valueOf(w, "transfers-in")).toBe(money(300, KZT).units);
    expect(valueOf(w, "debts")).toBe(money(-400, KZT).units);
    expect(valueOf(w, "new-accounts")).toBe(0);
    expect(valueOf(w, "exchange-rate")).toBe(0);
    // the 50 recorded ahead and the 700 planned; an overdue and a skipped marker are not
    expect(valueOf(w, "planned")).toBe(money(-750, KZT).units);
    expect(w.closing).toMatchObject({ date: "2026-11-30", value: money(9300, KZT) });
    expect(sumMoney(KZT, [w.opening.value, ...w.buckets.map((b) => b.value)])).toEqual(
      w.closing.value,
    );
  });

  it("counts a move inside the set as nothing and an account opened in the period as new", () => {
    const w = balanceWaterfall({
      accounts,
      transactions: [own("2026-10-01", 10, 0), move("2026-11-04", A.card, A.wallet, 200)],
      markers: [],
      ids: new Set([A.card, A.wallet]),
      period,
      today: "2026-11-18",
      ctx,
    });
    // the wallet's first transaction is in the period: it opened with 300 and that is new money here
    expect(w.opening.value).toEqual(money(10_200, KZT));
    expect(valueOf(w, "new-accounts")).toBe(money(300, KZT).units);
    expect(valueOf(w, "transfers-in")).toBe(0);
    expect(valueOf(w, "transfers-out")).toBe(0);
    expect(w.closing.value).toEqual(money(10_500, KZT));
  });
});
