import { CaretDownIcon } from "@phosphor-icons/react";
import { barY, defineChart, ruleY } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { useHotkey } from "@tanstack/react-hotkeys";
import { Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { cn } from "cn";
import { useMemo, useRef, useState } from "react";

import { chartTheme, money as paint } from "#/components/charts/chart-theme.ts";
import { Amount } from "#/components/money/amount.tsx";
import { ValuedAmount } from "#/components/money/valued-amount.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "#/components/ui/collapsible.tsx";
import { SheetDescription, SheetHeader, SheetTitle } from "#/components/ui/sheet.tsx";
import { TransactionRow } from "#/features/transaction-row/index.ts";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { formatDate, formatMonth, formatMonthInText, formatShortDate } from "#/lib/format-date.ts";
import { formatChange } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import {
  convertAtRate,
  fromUnits,
  quoteAtRate,
  SCALE,
  type CurrencyInfo,
  type Money,
} from "#/lib/money.ts";
import { monthOf } from "#/lib/month.ts";
import type { RateQuote } from "#/lib/rates.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  bucketMonths,
  explainExchange,
  type BucketMonth,
  type ExchangeExplanation,
  type FxCurrency,
  type FxTransfer,
} from "../-lib/exchange.ts";
import type { SavingsInput, WaterfallBucket } from "../-lib/savings.ts";
import { bucketLabel } from "./what-changed.tsx";

// The sheet a waterfall step opens (DESIGN.md, Savings 3). Every bucket states its total and how
// many transactions are behind it. A bucket made of transactions lists them by month, newest
// first, each month with its subtotal. Exchange-rate change has no transactions of its own, so it
// is explained instead (`explainExchange`): how it is calculated, then one row per currency held
// (its balance and rate at both ends, and the effect), which opens to the split between money
// held all period and money moved, the effect week by week or month by month, and the accounts;
// then the transfers between savings accounts whose conversion left a spread, each opening its
// transaction; then any rounding. The rows add up to the bar.

export function BucketSheetBody({
  bucket,
  input,
  ledger,
  currency,
  hidden,
}: {
  bucket: WaterfallBucket;
  input: SavingsInput;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const fx = useMemo(
    () => (bucket.kind === "exchange-rate" ? explainExchange(input) : null),
    [bucket.kind, input],
  );
  const months = useMemo(
    () => (bucket.kind === "exchange-rate" ? [] : bucketMonths(input, bucket.kind)),
    [bucket.kind, input],
  );
  const count = fx ? fx.transfers.length : bucket.transactionIds.length;
  return (
    <>
      <SheetHeader>
        <SheetTitle>{bucketLabel(bucket.kind)}</SheetTitle>
        <SheetDescription render={<div />} className="flex flex-wrap items-baseline gap-x-2">
          <ValuedAmount
            value={bucket.value}
            rates={bucket.rates}
            currency={currency}
            signed
            hidden={hidden}
          />
          {!fx && <span>· {m.savings_transactions_count({ count })}</span>}
        </SheetDescription>
      </SheetHeader>
      <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4">
        {fx ? (
          <Exchange fx={fx} ledger={ledger} currency={currency} hidden={hidden} />
        ) : months.length === 0 ? (
          <p className="px-3 py-2 text-muted-foreground">{m.savings_bucket_none()}</p>
        ) : (
          <MonthList
            months={months}
            transactions={input.transactions}
            ledger={ledger}
            currency={currency}
            hidden={hidden}
          />
        )}
      </div>
    </>
  );
}

function MonthList({
  months,
  transactions,
  ledger,
  currency,
  hidden,
}: {
  months: readonly BucketMonth[];
  transactions: SavingsInput["transactions"];
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const byId = useMemo(() => new Map(transactions.map((t) => [t.id, t])), [transactions]);
  return months.map((group) => (
    <section key={group.month} aria-label={formatMonth(group.month, locale)}>
      <Heading>
        <span className="truncate">{formatMonth(group.month, locale)}</span>
        <Amount
          value={group.total}
          currency={currency}
          tone="muted"
          size="label"
          signed
          hidden={hidden}
        />
      </Heading>
      {group.transactionIds.map((id) => {
        const t = byId.get(id);
        return (
          t && (
            <TransactionRow
              key={id}
              transaction={t}
              ledger={ledger}
              render={<Link to="/transactions" search={{ month: monthOf(t.date), open: t.id }} />}
            />
          )
        );
      })}
    </section>
  ));
}

/** A list's group heading: a muted label with its figure at the end, as the transaction list's days. */
function Heading({ children }: { children: React.ReactNode }) {
  return (
    <h3 className="flex h-11 items-end justify-between gap-3 px-3 pb-2 type-label text-muted-foreground">
      {children}
    </h3>
  );
}

function Exchange({
  fx,
  ledger,
  currency,
  hidden,
}: {
  fx: ExchangeExplanation;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  if (fx.currencies.length === 0 && fx.transfers.length === 0)
    return <p className="px-3 py-2 text-muted-foreground">{m.savings_fx_none()}</p>;
  return (
    <>
      <div className="flex flex-col gap-1 px-3 pb-2 type-label font-normal text-muted-foreground">
        <p>{m.savings_fx_how()}</p>
        <p>
          {m.savings_fx_source({
            from: formatDate(fx.openingDate, locale),
            to: formatDate(fx.closingDate, locale),
          })}
        </p>
      </div>
      {fx.currencies.length > 0 && (
        <section aria-label={m.savings_fx_currencies()}>
          <Heading>{m.savings_fx_currencies()}</Heading>
          <ul>
            {fx.currencies.map((c) => (
              <CurrencyLine
                key={c.instrument}
                fx={fx}
                line={c}
                ledger={ledger}
                currency={currency}
                hidden={hidden}
              />
            ))}
          </ul>
        </section>
      )}
      {fx.transfers.length > 0 && (
        <section aria-label={m.savings_fx_transfers()}>
          <Heading>
            <span className="truncate">{m.savings_fx_transfers()}</span>
            <Amount
              value={fx.transfersTotal}
              currency={currency}
              tone="muted"
              size="label"
              signed
              hidden={hidden}
            />
          </Heading>
          {fx.transfers.map((t) => (
            <TransferLine
              key={t.transaction.id}
              transfer={t}
              ledger={ledger}
              currency={currency}
              hidden={hidden}
            />
          ))}
        </section>
      )}
      {/* shown once it reaches half a cent, the smallest a figure here displays */}
      {Math.abs(fx.rounding.units) >= SCALE / 200 && (
        <Row density="compact">
          <RowContent>
            <RowTitle>{m.savings_fx_rounding()}</RowTitle>
          </RowContent>
          <RowTrailing>
            <Amount value={fx.rounding} currency={currency} signed hidden={hidden} />
          </RowTrailing>
        </Row>
      )}
    </>
  );
}

/**
 * One currency: its row opens and closes the detail in place (Enter or Space, or the right and
 * left arrows), as the breakdown list's categories do.
 */
function CurrencyLine({
  fx,
  line,
  ledger,
  currency,
  hidden,
}: {
  fx: ExchangeExplanation;
  line: FxCurrency;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const [open, setOpen] = useState(false);
  // in state, not a ref: the sheet's content mounts after this component first renders, and the
  // hotkeys register on the element once it is there
  const [trigger, setTrigger] = useState<HTMLButtonElement | null>(null);
  const root = useRef<HTMLLIElement>(null);
  const toggle = (next: boolean) => {
    setOpen(next);
    if (next) requestAnimationFrame(() => root.current?.scrollIntoView({ block: "nearest" }));
  };
  // in the capture phase, so on the row itself: the sheet's portal stops key events on their way
  // to the document, where a hotkey otherwise listens to run after React's handlers
  const keys = { target: trigger, capture: true };
  useHotkey("ArrowRight", () => toggle(true), keys);
  useHotkey("ArrowLeft", () => toggle(false), keys);

  const held = ledger.currencyOf(line.instrument);
  // both ends priced for the same quantity: one unit, or more of a cheap currency ("1 000 ₸")
  const start = quoteAtRate(line.instrument, line.effect.instrument, line.start.rate);
  const end = convertAtRate(start.quantity, line.effect.instrument, line.end.rate);
  const rateDate = (q: RateQuote) =>
    q.rateDate === null
      ? ""
      : q.source === "current"
        ? m.savings_fx_today({ date: formatDate(q.rateDate, locale) })
        : formatDate(q.rateDate, locale);
  const largest = line.steps.reduce<FxCurrency["steps"][number] | null>(
    (best, s) =>
      s.effect.units !== 0 &&
      (best === null || Math.abs(s.effect.units) > Math.abs(best.effect.units))
        ? s
        : best,
    null,
  );

  return (
    <Collapsible open={open} onOpenChange={toggle} render={<li ref={root} />}>
      <Row
        density="compact"
        render={<CollapsibleTrigger ref={setTrigger} />}
        className="items-start"
      >
        <RowContent>
          <RowTitle className="flex items-center gap-2">
            {held.shortTitle}
            <CaretDownIcon
              aria-hidden
              className={cn(
                "size-4 shrink-0 text-muted-foreground transition-transform duration-150 motion-reduce:transition-none",
                open && "rotate-180",
              )}
            />
          </RowTitle>
          <RowDescription className="whitespace-normal">
            {m.savings_fx_balance()}{" "}
            <Amount
              value={line.opening}
              currency={held}
              size="label"
              tone="muted"
              hidden={hidden}
            />
            {" → "}
            <Amount
              value={line.closing}
              currency={held}
              size="label"
              tone="muted"
              hidden={hidden}
            />
          </RowDescription>
          <RowDescription className="whitespace-normal">
            {m.savings_fx_rate()}{" "}
            {start.quantity.units !== SCALE && (
              <>
                <Amount value={start.quantity} currency={held} size="label" tone="muted" /> ={" "}
              </>
            )}
            <Amount value={start.value} currency={currency} size="label" tone="muted" />
            {" → "}
            <Amount value={end} currency={currency} size="label" tone="muted" />
            {` · ${formatChange(line.rateChange, locale, 1)}`}
          </RowDescription>
          {line.currentRate && (
            <RowDescription className="whitespace-normal">
              {m.savings_fx_approximate()}
            </RowDescription>
          )}
        </RowContent>
        <RowTrailing>
          <Amount value={line.effect} currency={currency} signed hidden={hidden} />
        </RowTrailing>
      </Row>
      <CollapsibleContent className="[&[hidden]]:hidden">
        <div className="flex flex-col gap-1 pb-2 pl-6">
          <p className="px-3 type-label font-normal text-muted-foreground">
            {m.savings_fx_rate_dates({ start: rateDate(line.start), end: rateDate(line.end) })}
          </p>
          {!hidden && line.steps.length > 1 && <StepBars line={line} />}
          {largest && (
            <p className="flex flex-wrap gap-x-1 px-3 type-label font-normal text-muted-foreground">
              {fx.step === "month"
                ? m.savings_fx_largest_month({
                    month: formatMonthInText(monthOf(largest.end), locale),
                  })
                : m.savings_fx_largest_week({ date: formatShortDate(largest.end, locale) })}
              <Amount
                value={largest.effect}
                currency={currency}
                size="label"
                tone="muted"
                signed
                hidden={hidden}
              />
            </p>
          )}
          <Part
            label={m.savings_fx_on_held()}
            value={line.held}
            currency={currency}
            hidden={hidden}
          />
          <Part
            label={m.savings_fx_on_flows()}
            value={line.flows}
            currency={currency}
            hidden={hidden}
          />
          {line.accounts.map((a) => (
            <Row key={a.account.id} density="compact">
              <RowContent>
                <RowTitle>{a.account.title}</RowTitle>
                <RowDescription>
                  <Amount
                    value={a.opening}
                    currency={held}
                    size="label"
                    tone="muted"
                    hidden={hidden}
                  />
                  {" → "}
                  <Amount
                    value={a.closing}
                    currency={held}
                    size="label"
                    tone="muted"
                    hidden={hidden}
                  />
                </RowDescription>
              </RowContent>
              <RowTrailing>
                <Amount value={a.effect} currency={currency} signed hidden={hidden} />
              </RowTrailing>
            </Row>
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}

function Part({
  label,
  value,
  currency,
  hidden,
}: {
  label: string;
  value: Money;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  return (
    <Row density="compact">
      <RowContent>
        <RowDescription className="whitespace-normal type-body">{label}</RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount value={value} currency={currency} tone="muted" signed hidden={hidden} />
      </RowTrailing>
    </Row>
  );
}

/** The effect per step as small bars, up for a gain and down for a loss; the figures are beside it. */
function StepBars({ line }: { line: FxCurrency }) {
  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          barY(
            line.steps.map((s) => ({ key: s.end, value: fromUnits(s.effect.units) })),
            {
              x: "key",
              y: "value",
              fill: (d) => (d.value < 0 ? paint.negative : paint.income),
              radius: 2,
            },
          ),
          ruleY([0], { stroke: "var(--outline)" }),
        ],
        scales: {
          x: { scale: () => scaleBand<string>().padding(0.25) },
          y: { scale: scaleLinear },
        },
        guides: false,
        margin: 2,
        theme: chartTheme,
        keyboard: false,
        pointer: false,
        focusRing: false,
      }),
    [line],
  );
  return (
    <div aria-hidden className="px-3 py-1">
      <Chart definition={definition} height={40} initialWidth={320} ariaLabel="" tabIndex={-1} />
    </div>
  );
}

function TransferLine({
  transfer: t,
  ledger,
  currency,
  hidden,
}: {
  transfer: FxTransfer;
  ledger: Ledger;
  currency: CurrencyInfo;
  hidden: boolean;
}) {
  const locale = useSelector(localeAtom);
  const title = (id: string | null) =>
    (id === null ? undefined : ledger.accountsById.get(id)?.title) ?? m.tx_unknown_account();
  const { transaction: tx } = t;
  return (
    <Row
      density="compact"
      className="items-start"
      render={<Link to="/transactions" search={{ month: monthOf(tx.date), open: tx.id }} />}
    >
      <RowContent>
        <RowTitle>
          {title(tx.outcomeAccount)} → {title(tx.incomeAccount)}
        </RowTitle>
        <RowDescription className="whitespace-normal">
          {formatShortDate(tx.date, locale)} ·{" "}
          <Amount
            value={t.sent}
            currency={ledger.currencyOf(t.sent.instrument)}
            size="label"
            tone="muted"
            hidden={hidden}
          />
          {" → "}
          <Amount
            value={t.received}
            currency={ledger.currencyOf(t.received.instrument)}
            size="label"
            tone="muted"
            hidden={hidden}
          />
        </RowDescription>
        <RowDescription className="whitespace-normal">
          {m.savings_fx_market()}{" "}
          <Amount
            value={t.sentValue.money}
            currency={currency}
            size="label"
            tone="muted"
            hidden={hidden}
          />
          {" → "}
          <Amount
            value={t.receivedValue.money}
            currency={currency}
            size="label"
            tone="muted"
            hidden={hidden}
          />
        </RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount value={t.spread} currency={currency} signed hidden={hidden} />
      </RowTrailing>
    </Row>
  );
}
