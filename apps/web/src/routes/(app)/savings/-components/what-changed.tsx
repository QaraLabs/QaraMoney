import { money } from "#/components/charts/chart-theme.ts";
import { WaterfallCard, type WaterfallSteps } from "#/components/charts/waterfall-card.tsx";
import type { CurrencyInfo } from "#/lib/money.ts";
import { m } from "#/shared/i18n/messages.js";

import type { SavingsWaterfall } from "../-lib/savings.ts";
import type { WaterfallKind } from "../-lib/view.ts";

// What changed (DESIGN.md, Savings 3): the savings waterfall; each step opens its bucket's sheet.

export const bucketLabel = (kind: WaterfallKind): string =>
  ({
    contributions: m.savings_bucket_contributions(),
    withdrawals: m.savings_bucket_withdrawals(),
    interest: m.savings_bucket_interest(),
    expenses: m.savings_bucket_expenses(),
    "other-income": m.savings_bucket_other_income(),
    "exchange-rate": m.savings_bucket_exchange_rate(),
  })[kind];

/** Money in by its meaning, money out plain ink. */
const COLOR: Record<WaterfallKind, string> = {
  contributions: money.transfer,
  withdrawals: "var(--chart-2)",
  interest: money.income,
  expenses: "var(--chart-2)",
  "other-income": money.income,
  "exchange-rate": money.transfer,
};

const STEPS: WaterfallSteps<WaterfallKind> = {
  label: bucketLabel,
  barLabel: (kind) =>
    ({
      contributions: m.savings_bar_contributions(),
      withdrawals: m.savings_bar_withdrawals(),
      interest: m.savings_bar_interest(),
      expenses: m.savings_bar_expenses(),
      "other-income": m.savings_bar_other_income(),
      "exchange-rate": m.savings_bar_exchange_rate(),
    })[kind],
  color: (kind) => COLOR[kind],
  tone: (kind, value) =>
    value.units < 0 ? "plain" : kind === "contributions" ? "transfer" : "income",
};

export function WhatChanged({
  waterfall,
  currency,
  hidden,
  onOpen,
}: {
  waterfall: SavingsWaterfall;
  currency: CurrencyInfo;
  hidden: boolean;
  onOpen: (kind: WaterfallKind) => void;
}) {
  return (
    <WaterfallCard
      data={waterfall}
      steps={STEPS}
      title={m.savings_what_changed()}
      currency={currency}
      hidden={hidden}
      onOpen={onOpen}
    />
  );
}
