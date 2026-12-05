import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import type { ReminderMarker } from "#/shared/api/zenmoney/reminders.ts";

import {
  money,
  negate,
  sumMoney,
  totalConverted,
  transactionLegs,
  type ConvertedTotal,
  type InstrumentId,
  type Money,
  type Rate,
} from "./money.ts";
import { isoDate, monthRange, type Month } from "./month.ts";
import type { RateNote } from "./rates.ts";

// "Will the money last to the end of the month": the in-balance accounts as they stand, plus what the
// month's planned operations still to happen will do to them. Only the in-balance side of each leg
// counts, so a transfer between two in-balance accounts changes nothing, and one to an account outside
// the balance (a deposit kept out of it) takes its amount away, as spending does.

export interface MonthEnd {
  /** The in-balance accounts now: the panel's Balance. */
  readonly now: ConvertedTotal;
  /** What the month's still-planned operations add to it; negative when they take more than they bring. */
  readonly planned: ConvertedTotal;
  /** `now + planned`. */
  readonly free: Money;
}

/** The tooltip note of totals converted at ZenMoney's current rates: the oldest rate's day. */
export function rateNoteOf(...totals: readonly ConvertedTotal[]): RateNote {
  const dates = totals.flatMap((t) => (t.rateDate === null ? [] : [t.rateDate]));
  return {
    rateDate: dates.length > 0 ? isoDate(new Date(Math.min(...dates) * 1000)) : null,
    currentRate: false,
  };
}

/**
 * Pass the open accounts and the markers of `month`. A marker still `planned` counts whatever its day,
 * an overdue one too: it has not touched a balance yet. A processed one is a transaction already in the
 * balance.
 */
export function monthEnd(
  accounts: readonly Account[],
  markers: readonly ReminderMarker[],
  month: Month,
  currency: InstrumentId,
  rates: ReadonlyMap<InstrumentId, Rate>,
): MonthEnd {
  const counted = accounts.filter((a) => a.inBalance && !a.archive);
  const inBalance = new Set(counted.map((a) => a.id));
  const { from, to } = monthRange(month);
  const planned: Money[] = [];
  for (const mk of markers) {
    if (mk.state !== "planned" || mk.date < from || mk.date >= to) continue;
    const legs = transactionLegs(mk);
    if (inBalance.has(mk.incomeAccount)) planned.push(legs.income);
    if (inBalance.has(mk.outcomeAccount)) planned.push(negate(legs.outcome));
  }
  const now = totalConverted(
    currency,
    counted.map((a) => money(a.balance, a.instrument)),
    rates,
  );
  const ahead = totalConverted(currency, planned, rates);
  return {
    now,
    planned: ahead,
    free: sumMoney(currency, [now.money, ahead.money]),
  };
}
