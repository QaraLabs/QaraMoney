import { describe, expect, it } from "vite-plus/test";

import type { AnalyticsContext } from "#/lib/breakdown.ts";
import { toUnits } from "#/lib/money.ts";
import { buildRateTable } from "#/lib/rates.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";

import { yearReview, yearSpan } from "./review.ts";

const KZT = 10543;
const changed = Date.UTC(2026, 0, 1) / 1000;
const rates = buildRateTable({
  base: KZT,
  instruments: [{ id: KZT, shortTitle: "KZT", rate: 0.2, changed }],
  days: [],
  maxAgeDays: 40,
});

function account(a: Pick<Account, "id" | "type" | "balance"> & Partial<Account>): Account {
  return {
    changed,
    user: 1,
    role: null,
    company: null,
    title: a.id,
    instrument: KZT,
    syncID: null,
    startBalance: 0,
    creditLimit: 0,
    inBalance: true,
    savings: false,
    enableCorrection: false,
    enableSMS: false,
    archive: false,
    private: false,
    capitalization: null,
    percent: null,
    startDate: null,
    endDateOffset: null,
    endDateOffsetInterval: null,
    payoffStep: null,
    payoffInterval: null,
    ...a,
  };
}

function tag(id: string, side: "income" | "expense"): Tag {
  return {
    id,
    changed,
    user: 1,
    title: id,
    parent: null,
    icon: null,
    picture: null,
    color: null,
    showIncome: side === "income",
    showOutcome: side === "expense",
    budgetIncome: false,
    budgetOutcome: false,
    required: null,
    archive: false,
    staticId: null,
  };
}

let n = 0;
function tx(
  date: string,
  from: string,
  outcome: number,
  to: string,
  income: number,
  more: Partial<Transaction> = {},
): Transaction {
  n += 1;
  return {
    id: `t${n}`,
    changed,
    created: changed,
    user: 1,
    deleted: false,
    hold: null,
    source: null,
    qrCode: null,
    incomeBankID: null,
    outcomeBankID: null,
    incomeAccount: to,
    incomeInstrument: KZT,
    income,
    outcomeAccount: from,
    outcomeInstrument: KZT,
    outcome,
    tag: null,
    merchant: null,
    payee: null,
    originalPayee: null,
    comment: null,
    date,
    mcc: null,
    reminderMarker: null,
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    latitude: null,
    longitude: null,
    ...more,
  };
}
const spend = (date: string, amount: number, more: Partial<Transaction> = {}) =>
  tx(date, "card", amount, "card", 0, { tag: ["food"], ...more });
const earn = (date: string, amount: number, more: Partial<Transaction> = {}) =>
  tx(date, "card", 0, "card", amount, { tag: ["salary"], ...more });

// Card 100 000 and deposit 300 000 today, after everything below.
const accounts = [
  account({ id: "card", type: "ccard", balance: 100_000 }),
  account({ id: "dep", type: "deposit", savings: true, balance: 300_000 }),
];
const tags = [tag("food", "expense"), tag("salary", "income")];
const ctx: AnalyticsContext = {
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tagsById: new Map(tags.map((t) => [t.id, t])),
  merchantsById: new Map(),
  rates,
  // the user's months start on the 10th; the year still runs by the calendar
  monthStartDay: 10,
};

const transactions = [
  // 2025
  earn("2025-03-01", 400_000),
  spend("2025-06-01", 100_000),
  // 2026
  earn("2026-01-05", 500_000),
  earn("2026-07-01", 100_000, { tag: null }), // uncategorised income
  spend("2026-02-01", 30_000, { payee: "Magnum" }),
  spend("2026-04-01", 20_000, { payee: "magnum" }), // the same payee
  earn("2026-04-02", 5_000, { tag: ["food"], payee: "Magnum" }), // a refund there
  spend("2026-05-01", 40_000, { payee: "Technodom" }),
  spend("2026-08-01", 60_000, { tag: null }), // uncategorised expense
  tx("2026-09-01", "card", 200_000, "dep", 200_000), // into savings: neither side
  spend("2027-01-05", 1_000), // next year
];

describe("yearSpan", () => {
  it("covers a finished year against the whole year before", () => {
    expect(yearSpan(2025, "2026-12-05")).toEqual({
      year: 2025,
      range: { from: "2025-01-01", to: "2026-01-01" },
      previous: { from: "2024-01-01", to: "2025-01-01" },
      partial: false,
    });
  });

  it("compares a running year with the same days of the year before", () => {
    const span = yearSpan(2026, "2026-12-05");
    expect(span.range).toEqual({ from: "2026-01-01", to: "2026-12-06" });
    expect(span.previous).toEqual({ from: "2025-01-01", to: "2025-12-06" });
    expect(span.partial).toBe(true);
    // 29 February has no day a year before
    expect(yearSpan(2028, "2028-02-29").previous.to).toBe("2027-03-01");
  });
});

describe("yearReview", () => {
  const review = yearReview(transactions, accounts, yearSpan(2026, "2026-12-31"), ctx);

  it("counts income and expenses with refunds netted, against the year before", () => {
    expect(review.income.total.units).toBe(toUnits(600_000));
    expect(review.expense.total.units).toBe(toUnits(145_000));
    expect(review.income.previous.units).toBe(toUnits(400_000));
    expect(review.expense.previous.units).toBe(toUnits(100_000));
    expect(review.kept.units).toBe(toUnits(455_000));
    expect(review.keptChange).toBeCloseTo(455_000 / 300_000 - 1);
  });

  it("splits income by calendar month, whatever day the user's months start on", () => {
    expect(review.incomeMonths).toHaveLength(12);
    expect(review.incomeMonths[0]?.total.units).toBe(toUnits(500_000));
    expect(review.incomeMonths[6]?.total.units).toBe(toUnits(100_000));
  });

  it("names the payee spent at most, its purchases without refunds, and the average", () => {
    expect(review.topPayee?.payee).toBe("Magnum");
    expect(review.topPayee?.total.units).toBe(toUnits(45_000));
    expect(review.topPayee?.purchases).toBe(2);
    expect(review.topPayee?.average?.units).toBe(toUnits(22_500));
  });

  it("lists the largest purchases and counts what has no category", () => {
    expect(review.largest.map((l) => l.value.units)).toEqual(
      [60_000, 40_000, 30_000, 20_000].map(toUnits),
    );
    expect(review.uncategorised).toBe(2);
  });

  it("reads net worth and savings at the year's ends", () => {
    // 2027's expense is undone: the card held 101 000 on 31 December 2026
    expect(review.worth.end.date).toBe("2026-12-31");
    expect(review.worth.end.total.units).toBe(toUnits(401_000));
    expect(review.worth.end.byGroup.get("savings")?.units).toBe(toUnits(300_000));
    expect(review.worth.start.date).toBe("2025-12-31");
    expect(review.worth.start.byGroup.get("savings")?.units).toBe(toUnits(100_000));
    expect(review.worth.start.total.units).toBe(toUnits(401_000 - 455_000));
  });
});
