import { TagIcon, WarningIcon } from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { useMemo } from "react";

import { BreakdownBlock } from "#/components/breakdown/breakdown-block.tsx";
import { CategoryTrend } from "#/components/breakdown/category-trend.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { Page, PageHeader, PageHeaderControls, PageHeaderTitle } from "#/components/page.tsx";
import {
  StatCard,
  StatCards,
  StatDetail,
  StatFact,
  StatFactLabel,
  StatFactValue,
  StatFacts,
  StatLabel,
  StatValue,
} from "#/components/stat.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { YearStepper } from "#/components/year-stepper.tsx";
import { syncErrorMessage } from "#/features/sync-status/index.ts";
import { useAnalyticsData } from "#/hooks/use-analytics-data.ts";
import { useFirstMonth } from "#/hooks/use-first-month.ts";
import { useLedger, type Ledger } from "#/hooks/use-ledger.ts";
import { hiddenGroups } from "#/lib/device-preferences.ts";
import { formatChange } from "#/lib/format-percent.ts";
import { localeAtom } from "#/lib/locale.ts";
import { change, subtractMoney, type Money } from "#/lib/money.ts";
import { currentYear, isoDate, monthOf } from "#/lib/month.ts";
import { formatDateRange, rangeDays } from "#/lib/period.ts";
import { shiftDate } from "#/lib/rates.ts";
import { monthStepOptions, shortcuts } from "#/lib/shortcuts.ts";
import { ACCOUNT_GROUPS } from "#/shared/api/zenmoney/accounts.ts";
import type { Instrument } from "#/shared/api/zenmoney/instruments.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";

import { yearReview, yearSpan, type WorthChange, type YearSpan } from "../-lib/review.ts";
import { LargestPurchases } from "./largest-purchases.tsx";
import { TopPayeeCard } from "./top-payee.tsx";

// Year in review (DESIGN.md, Year in review): one calendar year in the order a reader asks about
// it. What came in and went out, what was kept and how net worth moved, each against the year
// before; then income month by month, both sides by category, where the money went most, the
// largest purchases, and what still has no category. The year is the page's one switch.

const route = getRouteApi("/(app)/review/");

export function ReviewPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const state = useLedger();
  const syncNow = useSyncNow();
  const now = currentYear();
  // a year ahead has nothing to review: this year stands in
  const year = Math.min(search.year ?? now, now);
  const firstMonth = useFirstMonth();
  const first = firstMonth === undefined ? undefined : Number(firstMonth.slice(0, 4));
  const show = (next: number) =>
    void navigate({ search: (prev) => ({ ...prev, year: next === now ? undefined : next }) });
  useHotkey(shortcuts.previousMonth, () => show(year - 1), {
    ...monthStepOptions,
    enabled: first === undefined || year > first,
  });
  useHotkey(shortcuts.nextMonth, () => show(year + 1), {
    ...monthStepOptions,
    enabled: year < now,
  });
  // everything is valued in the main currency, which always has its instrument row
  const base = state.ledger?.instruments.get(state.ledger.currency);

  return (
    <Page>
      <PageHeader>
        <PageHeaderTitle>{m.nav_review()}</PageHeaderTitle>
        <PageHeaderControls>
          <YearStepper
            year={year}
            first={first}
            last={now}
            label={m.review_year()}
            onYearChange={show}
          />
        </PageHeaderControls>
      </PageHeader>
      {base && state.status === "ready" ? (
        <ReviewContent ledger={state.ledger} base={base} year={year} />
      ) : state.status === "error" ? (
        <Card>
          <CardContent>
            <Alert variant="destructive">
              <WarningIcon />
              <AlertTitle>{m.region_error_title()}</AlertTitle>
              <AlertDescription>{syncErrorMessage(state.error.code)}</AlertDescription>
              <AlertAction>
                <Button variant="secondary" size="sm" onClick={() => syncNow.mutate()}>
                  {m.sync_retry()}
                </Button>
              </AlertAction>
            </Alert>
          </CardContent>
        </Card>
      ) : (
        <ReviewSkeleton />
      )}
    </Page>
  );
}

function ReviewSkeleton() {
  return (
    <div className="flex flex-col gap-3 max-sm:gap-2" aria-busy aria-label={m.status_loading()}>
      <StatCards>
        {[0, 1, 2, 3].map((i) => (
          <StatCard key={i}>
            <Skeleton className="h-5 w-24" />
            <Skeleton className="h-8 w-40" />
          </StatCard>
        ))}
      </StatCards>
      <Card>
        <CardContent>
          <Skeleton className="h-72 w-full" />
        </CardContent>
      </Card>
    </div>
  );
}

function ReviewContent({ ledger, base, year }: { ledger: Ledger; base: Instrument; year: number }) {
  const locale = useSelector(localeAtom);
  // the groups whose balances are hidden on this device (DESIGN.md, Hiding balances)
  const hiddenList = useSelector(hiddenGroups.atom);
  const today = isoDate(new Date());
  const span = useMemo(() => yearSpan(year, today), [year, today]);
  const accounts = useMemo(() => [...ledger.accountsById.values()], [ledger]);
  // rates from the evening before the year before (the start of its net worth) to the year's end
  const { transactions, ctx } = useAnalyticsData(
    ledger,
    base,
    monthOf(`${year - 2}-12-31`),
    monthOf(shiftDate(span.range.to, -1)),
    today,
  );
  const transactionsById = useMemo(
    () => new Map((transactions ?? []).map((t) => [t.id, t])),
    [transactions],
  );
  const review = useMemo(
    () => (transactions ? yearReview(transactions, accounts, span, ctx) : null),
    [transactions, accounts, span, ctx],
  );

  if (!review) return <ReviewSkeleton />;
  const currency = ledger.currencyOf(base.id);
  const { income, expense } = review;
  if (income.total.units === 0 && expense.total.units === 0 && review.largest.length === 0)
    return (
      <Card>
        <CardContent>
          <Empty>
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <TagIcon />
              </EmptyMedia>
              <EmptyTitle>{m.review_nothing({ year: String(year) })}</EmptyTitle>
              <EmptyDescription>{m.review_nothing_detail()}</EmptyDescription>
            </EmptyHeader>
          </Empty>
        </CardContent>
      </Card>
    );

  const comparison = compareWith(span, locale);
  const concealed = ACCOUNT_GROUPS.filter((g) => hiddenList.includes(g));
  // net worth includes every group, so it is dots while any group in it is hidden
  const worthHidden = concealed.some((g) =>
    [review.worth.start, review.worth.end].some((w) => (w.byGroup.get(g)?.units ?? 0) !== 0),
  );
  const savingsHidden = hiddenList.includes("savings");
  const worthChange = changeOf(review.worth);
  const previousWorthChange = changeOf(review.previousWorth);
  const zero: Money = { units: 0, instrument: base.id };
  const savingsChange = subtractMoney(
    review.worth.end.byGroup.get("savings") ?? zero,
    review.worth.start.byGroup.get("savings") ?? zero,
  );
  // the Transactions list over the year's days
  const days = rangeDays(span.range);
  const period = { from: days.first, to: days.last };

  return (
    <>
      {/* the year's figures, each against the year before (DESIGN.md, Year in review) */}
      <StatCards>
        <StatCard>
          <StatLabel>{m.review_earned()}</StatLabel>
          <StatValue>
            <Amount value={income.total} currency={currency} tone="income" size="headline" />
          </StatValue>
          <StatDetail>{comparison(income.change)}</StatDetail>
        </StatCard>
        <StatCard>
          <StatLabel>{m.review_spent()}</StatLabel>
          <StatValue>
            <Amount value={expense.total} currency={currency} size="headline" />
          </StatValue>
          <StatDetail>{comparison(expense.change)}</StatDetail>
        </StatCard>
        <StatCard>
          <StatLabel>{m.review_kept()}</StatLabel>
          <StatValue>
            <Amount
              value={review.kept}
              currency={currency}
              tone={review.kept.units < 0 ? "negative" : "plain"}
              size="headline"
              signed
            />
          </StatValue>
          <StatDetail>{comparison(review.keptChange)}</StatDetail>
        </StatCard>
        {/* How all the money moved over the year, operations and exchange rates together, and
            the part of it in savings. */}
        <StatCard>
          <StatLabel>{m.review_net_worth()}</StatLabel>
          <StatValue>
            <Amount
              value={worthChange}
              currency={currency}
              tone={worthChange.units < 0 ? "negative" : "plain"}
              size="headline"
              signed
              hidden={worthHidden}
            />
          </StatValue>
          {/* even a percentage of a hidden figure says something about it */}
          {!worthHidden && (
            <StatDetail>{comparison(change(worthChange, previousWorthChange))}</StatDetail>
          )}
          <StatFacts>
            <StatFact>
              <StatFactLabel>{m.review_savings_change()}</StatFactLabel>
              <StatFactValue>
                <Amount
                  value={savingsChange}
                  currency={currency}
                  tone="muted"
                  size="label"
                  signed
                  hidden={savingsHidden}
                />
              </StatFactValue>
            </StatFact>
            <StatFact>
              <StatFactLabel>
                {span.partial ? m.review_worth_today() : m.review_worth_end()}
              </StatFactLabel>
              <StatFactValue>
                <Amount
                  value={review.worth.end.total}
                  currency={currency}
                  tone="muted"
                  size="label"
                  hidden={worthHidden}
                />
              </StatFactValue>
            </StatFact>
          </StatFacts>
        </StatCard>
      </StatCards>

      {review.uncategorised > 0 && (
        <Alert>
          <TagIcon />
          <AlertTitle>{m.review_uncategorised({ count: review.uncategorised })}</AlertTitle>
          <AlertDescription>{m.review_uncategorised_detail()}</AlertDescription>
          <AlertAction>
            <Button
              variant="secondary"
              size="sm"
              nativeButton={false}
              render={
                <Link
                  to="/transactions"
                  search={{ ...period, q: "type:expense type:income no:category" }}
                />
              }
            >
              {m.review_uncategorised_show()}
            </Button>
          </AlertAction>
        </Alert>
      )}

      <Card>
        <CardHeader>
          <CardTitle>{m.review_earned_by_month()}</CardTitle>
        </CardHeader>
        <CardContent>
          <CategoryTrend months={review.incomeMonths} lines={income} ledger={ledger} />
        </CardContent>
      </Card>

      <div className="grid gap-3 max-sm:gap-2 xl:grid-cols-2">
        {(
          [
            [m.overview_came_from(), income, m.review_earned()],
            [m.overview_went(), expense, m.review_spent()],
          ] as const
        ).map(([heading, b, caption]) => (
          <Card key={heading}>
            <CardHeader>
              <CardTitle>{heading}</CardTitle>
            </CardHeader>
            <CardContent>
              <BreakdownBlock
                breakdown={b}
                ledger={ledger}
                title={caption}
                detail={String(year)}
                donutSize={200}
                showChange
              />
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-3 max-sm:gap-2 xl:grid-cols-2">
        <TopPayeeCard payee={review.topPayee} ledger={ledger} period={period} />
        <LargestPurchases
          largest={review.largest}
          transactionsById={transactionsById}
          ledger={ledger}
          period={period}
        />
      </div>
    </>
  );
}

const changeOf = (w: WorthChange): Money => subtractMoney(w.end.total, w.start.total);

/**
 * The line under a figure: its change against the year before, or against the same days of it
 * while this year runs ("+12% vs 1 Jan – 5 Dec 2025").
 */
function compareWith(span: YearSpan, locale: string) {
  const year = String(span.year - 1);
  const days = formatDateRange(span.previous, locale);
  return (value: number | null): string => {
    if (value === null) return m.review_no_comparison();
    if (Math.round(value * 100) === 0)
      return span.partial ? m.review_same_days({ days }) : m.review_same_year({ year });
    const text = formatChange(value, locale);
    return span.partial
      ? m.review_vs_days({ change: text, days })
      : m.review_vs_year({ change: text, year });
  };
}
