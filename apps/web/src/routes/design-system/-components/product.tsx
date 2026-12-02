import {
  ArrowLeftRightIcon,
  BriefcaseBusinessIcon,
  ChartColumnIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  CommandIcon,
  HouseIcon,
  LayoutGridIcon,
  PiggyBankIcon,
  RefreshCwIcon,
  SettingsIcon,
  ShoppingBasketIcon,
  TargetIcon,
  TriangleAlertIcon,
  WalletIcon,
} from "lucide-react";
import { useState } from "react";

import { FilterChip, FilterChipLabel, FilterChipRemove } from "#/components/filter-chip.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { DeltaPill } from "#/components/money/delta-pill.tsx";
import { PageHeader, PageHeaderActions, PageHeaderTitle } from "#/components/page-header.tsx";
import { Row, RowContent, RowDescription, RowTitle, RowTrailing } from "#/components/row.tsx";
import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Stat, StatDetail, StatGroup, StatLabel, StatValue } from "#/components/stat.tsx";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "#/components/ui/alert.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import { Skeleton } from "#/components/ui/skeleton.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { Tooltip, TooltipGroup } from "#/components/ui/tooltip.tsx";
import { CATEGORY_PALETTE_SIZE } from "#/lib/category.ts";
import { money } from "#/lib/money.ts";

import { KZT, RUB, USD, USDT, accounts, categories, currencyOf, transactions } from "./fixtures.ts";
import { Example, Section } from "./showcase.tsx";

const tones = ["plain", "income", "negative", "savings", "transfer", "muted"] as const;

function Amounts() {
  return (
    <Section
      id="amounts"
      title="Amounts"
      description="Amount formats through lib/money.ts in the reader's locale: tabular numerals, minor units only when not zero and in the same ink, a + for income and a U+2212 minus for a negative balance. Amounts never animate."
    >
      <Example title="Tones">
        <div className="grid w-full grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-4">
          {tones.map((tone) => {
            const value =
              tone === "negative"
                ? money(-7200, KZT)
                : money(tone === "plain" ? 31240 : 160000, KZT);
            return (
              <div key={tone} className="flex flex-col gap-1">
                <span className="font-mono type-label font-normal text-muted-foreground">
                  {tone}
                </span>
                <Amount value={value} currency={currencyOf(value)} tone={tone} />
              </div>
            );
          })}
        </div>
      </Example>
      <Example title="Sizes" caption="label, body, title and the one display number of a screen.">
        <div className="flex flex-wrap items-baseline gap-6">
          {(["label", "body", "title", "display"] as const).map((size) => (
            <Amount
              key={size}
              value={money(8519200, KZT)}
              currency={{ shortTitle: "KZT" }}
              size={size}
            />
          ))}
        </div>
      </Example>
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Currencies" caption="USDT is not ISO: the code goes after the number.">
          <div className="flex flex-col gap-1">
            {[money(26320, KZT), money(18.99, USD), money(1250.5, RUB), money(61.4, USDT)].map(
              (value) => (
                <Amount key={value.instrument} value={value} currency={currencyOf(value)} />
              ),
            )}
          </div>
        </Example>
        <Example
          title="Hidden and whole"
          caption="Hidden savings show dots and keep the currency; a whole amount has no minor units."
        >
          <div className="flex flex-col gap-1">
            <Amount
              value={money(3940000, KZT)}
              currency={{ shortTitle: "KZT" }}
              tone="savings"
              hidden
            />
            <Amount value={money(5680, USDT)} currency={{ shortTitle: "USDT" }} hidden />
            <Amount value={money(73688, KZT)} currency={{ shortTitle: "KZT" }} />
            <Amount value={money(9384.5, KZT)} currency={{ shortTitle: "KZT" }} />
          </div>
        </Example>
      </div>
    </Section>
  );
}

function Rows() {
  const [selected, setSelected] = useState<string>("t1");
  return (
    <Section
      id="rows"
      title="Rows, chips, stats"
      description="Product components composed from the primitives, each a set of slots."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Row" caption="44px; selection is the raised fill. These rows are buttons.">
          <div className="flex w-full flex-col gap-0.5" role="list">
            {transactions.map((item) => (
              <Row
                key={item.id}
                role="listitem"
                selected={selected === item.id}
                render={<button type="button" onClick={() => setSelected(item.id)} />}
              >
                {item.category ? (
                  <IconChip color={item.category.color}>
                    {item.category.value === "household" ? <HouseIcon /> : <ShoppingBasketIcon />}
                  </IconChip>
                ) : item.tone === "income" ? (
                  <IconChip tone="income">
                    <BriefcaseBusinessIcon />
                  </IconChip>
                ) : (
                  <IconChip tone="transfer">
                    <ArrowLeftRightIcon />
                  </IconChip>
                )}
                <RowContent>
                  <RowTitle>{item.title}</RowTitle>
                  <RowDescription>{item.detail}</RowDescription>
                </RowContent>
                <RowTrailing>
                  <Amount value={item.amount} currency={currencyOf(item.amount)} tone={item.tone} />
                </RowTrailing>
              </Row>
            ))}
            <Row>
              <IconChip tone="savings">
                <PiggyBankIcon />
              </IconChip>
              <RowContent>
                <RowTitle>Kaspi Gold → Crypto wallet</RowTitle>
                <RowDescription>Transfer to savings · a static row</RowDescription>
              </RowContent>
              <RowTrailing>
                <Amount value={money(27750, KZT)} currency={{ shortTitle: "KZT" }} tone="savings" />
                <span className="type-label font-normal text-muted-foreground">
                  →{" "}
                  <Amount
                    value={money(61.4, USDT)}
                    currency={{ shortTitle: "USDT" }}
                    tone="muted"
                    size="label"
                  />
                </span>
              </RowTrailing>
            </Row>
          </div>
        </Example>
        <Example
          title="Icon chips"
          caption="28px, 16% fill, icon in full colour. A category brings its ZenMoney colour, else one of the eight palette colours picked by its id; its icon, else its initial."
        >
          {categories.map((category) => (
            <IconChip key={category.value} color={category.color}>
              <WalletIcon />
            </IconChip>
          ))}
          {Array.from({ length: CATEGORY_PALETTE_SIZE }, (_, index) => (
            <IconChip key={index} color={`var(--category-${index + 1})`}>
              <span className="type-label">{"ABCDEFGH".charAt(index)}</span>
            </IconChip>
          ))}
          <IconChip tone="income">
            <BriefcaseBusinessIcon />
          </IconChip>
          <IconChip tone="transfer">
            <ArrowLeftRightIcon />
          </IconChip>
          <IconChip>
            <WalletIcon />
          </IconChip>
        </Example>
        <Example title="Stats" stage="page" caption="Several stats share one surface.">
          <Card className="w-full">
            <CardContent>
              <StatGroup>
                <Stat>
                  <StatLabel>Income</StatLabel>
                  <StatValue>
                    <Amount
                      value={money(648000, KZT)}
                      currency={{ shortTitle: "KZT" }}
                      tone="income"
                      size="title"
                    />
                  </StatValue>
                  <StatDetail>4% more than October</StatDetail>
                </Stat>
                <Stat>
                  <StatLabel>Expenses</StatLabel>
                  <StatValue>
                    <Amount
                      value={money(412600, KZT)}
                      currency={{ shortTitle: "KZT" }}
                      size="title"
                    />
                  </StatValue>
                  <StatDetail>8% less than October</StatDetail>
                </Stat>
                <Stat>
                  <StatLabel>Total savings</StatLabel>
                  <StatValue>
                    <Amount
                      value={money(8519200, KZT)}
                      currency={{ shortTitle: "KZT" }}
                      size="title"
                    />
                    <DeltaPill tone="savings">+19,1%</DeltaPill>
                  </StatValue>
                </Stat>
              </StatGroup>
            </CardContent>
          </Card>
        </Example>
        <Example title="Filter chips and delta pills">
          <FilterChip>
            <FilterChipLabel>December 2026</FilterChipLabel>
            <FilterChipRemove aria-label="Remove December 2026" />
          </FilterChip>
          <FilterChip>
            <FilterChipLabel>Kaspi Gold</FilterChipLabel>
            <FilterChipRemove aria-label="Remove Kaspi Gold" />
          </FilterChip>
          <DeltaPill tone="income">+6,7%</DeltaPill>
          <DeltaPill tone="negative">−3,2%</DeltaPill>
          <DeltaPill>0%</DeltaPill>
        </Example>
      </div>
    </Section>
  );
}

function RegionStates() {
  return (
    <Section
      id="states"
      title="Region states"
      description="The recipe every data region follows: Skeleton rows the size of the real ones while loading, Empty with a way forward, and an Alert with a retry on error. All inside the region's Card."
    >
      <div className="grid gap-4 md:grid-cols-3">
        <Example title="Loading" stage="page">
          <Card className="w-full" size="sm" aria-busy>
            <CardHeader>
              <CardTitle>Transactions</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              {[0, 1, 2].map((row) => (
                <div key={row} className="flex h-9 items-center gap-3">
                  <Skeleton className="size-7 rounded-full" />
                  <Skeleton className="h-3.5 flex-1" />
                  <Skeleton className="h-3.5 w-14" />
                </div>
              ))}
            </CardContent>
          </Card>
        </Example>
        <Example title="Empty" stage="page">
          <Card className="w-full" size="sm">
            <CardHeader>
              <CardTitle>Transactions</CardTitle>
            </CardHeader>
            <CardContent>
              <Empty className="p-2">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <ArrowLeftRightIcon />
                  </EmptyMedia>
                  <EmptyTitle>Nothing on 15 November</EmptyTitle>
                  <EmptyDescription>Pick another day on the chart.</EmptyDescription>
                </EmptyHeader>
              </Empty>
            </CardContent>
          </Card>
        </Example>
        <Example title="Error" stage="page">
          <Card className="w-full" size="sm">
            <CardHeader>
              <CardTitle>Transactions</CardTitle>
            </CardHeader>
            <CardContent>
              <Alert variant="destructive">
                <TriangleAlertIcon />
                <AlertTitle>Could not load</AlertTitle>
                <AlertDescription>The local copy could not be read.</AlertDescription>
                <AlertAction>
                  <Button variant="secondary" size="compact">
                    Retry
                  </Button>
                </AlertAction>
              </Alert>
            </CardContent>
          </Card>
        </Example>
      </div>
    </Section>
  );
}

function EdgeCases() {
  return (
    <Section id="edge-cases" title="Edge cases">
      <div className="grid gap-4 md:grid-cols-2">
        <Example title="Long names truncate; amounts never wrap">
          <div className="flex w-full flex-col gap-0.5">
            <Row>
              <IconChip color={categories[2].color}>
                <ShoppingBasketIcon />
              </IconChip>
              <RowContent>
                <RowTitle>
                  Restaurants and cafés with a very long subcategory name that keeps going
                </RowTitle>
                <RowDescription>
                  Kaspi Gold · Ресторан «Достархан» на проспекте Абая, второй этаж
                </RowDescription>
              </RowContent>
              <RowTrailing>
                <Amount value={money(123456789012.34, KZT)} currency={{ shortTitle: "KZT" }} />
              </RowTrailing>
            </Row>
            <Row>
              <IconChip tone="negative">
                <WalletIcon />
              </IconChip>
              <RowContent>
                <RowTitle>Credit card</RowTitle>
                <RowDescription>A negative balance</RowDescription>
              </RowContent>
              <RowTrailing>
                <Amount
                  value={money(-1250000.5, KZT)}
                  currency={{ shortTitle: "KZT" }}
                  tone="negative"
                />
              </RowTrailing>
            </Row>
          </div>
        </Example>
        <Example title="Huge, tiny and non-ISO">
          <div className="flex flex-col gap-1">
            <Amount
              value={money(987654321098, KZT)}
              currency={{ shortTitle: "KZT" }}
              size="title"
            />
            <Amount value={money(0.0001, USDT)} currency={{ shortTitle: "USDT" }} />
            <Amount value={money(0, KZT)} currency={{ shortTitle: "KZT" }} />
            {accounts.map((account) => (
              <Amount
                key={account.value}
                value={account.balance}
                currency={currencyOf(account.balance)}
                hidden={account.value === "deposit"}
              />
            ))}
          </div>
        </Example>
      </div>
    </Section>
  );
}

function DoAndDont() {
  return (
    <Section
      id="rules"
      title="Do and don't"
      description="The DESIGN.md rules that are easiest to break."
    >
      <div className="grid gap-4 md:grid-cols-2">
        <Example verdict="do" title="Expenses are plain ink" caption="Spending is the normal case.">
          <Amount value={money(11300, KZT)} currency={{ shortTitle: "KZT" }} />
        </Example>
        <Example
          verdict="dont"
          title="Colour an expense red"
          caption="Red means a negative balance or an overspend."
        >
          <Amount value={money(11300, KZT)} currency={{ shortTitle: "KZT" }} tone="negative" />
        </Example>
        <Example verdict="do" title="One step: a fill without a border" stage="page">
          <Card size="sm" className="w-48">
            <CardContent>Surface</CardContent>
          </Card>
        </Example>
        <Example verdict="dont" title="A border and a fill, or a card in a card" stage="page">
          <Card size="sm" className="w-48 border border-border">
            <CardContent>
              <Card size="sm">
                <CardContent>Nested</CardContent>
              </Card>
            </CardContent>
          </Card>
        </Example>
        <Example verdict="do" title="A conversion at a known rate is exact">
          <Amount value={money(27750, KZT)} currency={{ shortTitle: "KZT" }} />
        </Example>
        <Example verdict="dont" title="Mark amounts as approximate">
          <span className="tabular-nums">≈ 27 750 ₸</span>
        </Example>
      </div>
    </Section>
  );
}

const rail = [
  { label: "Overview", icon: LayoutGridIcon },
  { label: "Transactions", icon: ArrowLeftRightIcon },
  { label: "Savings", icon: PiggyBankIcon },
  { label: "Analytics", icon: ChartColumnIcon },
  { label: "Budgets", icon: TargetIcon },
] as const;

function ExampleScreen() {
  const [period, setPeriod] = useState("1m");
  return (
    <Section
      id="screen"
      title="Example screen"
      description="Rail, accounts panel and a list region, built only from the kit. The rail and panel are layout, not Fluid."
    >
      <div className="flex min-h-[28rem] gap-2 overflow-x-auto rounded-xl border border-dashed border-border p-2">
        <nav
          aria-label="Example rail"
          className="flex w-rail shrink-0 flex-col items-center gap-1 py-2"
        >
          <TooltipGroup>
            {rail.map(({ label, icon: Icon }, index) => (
              <Tooltip key={label} content={label} side="right">
                <Button variant="ghost" size="icon" aria-label={label} active={index === 1}>
                  <Icon />
                </Button>
              </Tooltip>
            ))}
            <span className="flex-1" />
            <Tooltip content="Command menu" shortcut="⌘K" side="right">
              <Button variant="ghost" size="icon" aria-label="Command menu">
                <CommandIcon />
              </Button>
            </Tooltip>
            <Tooltip content="Synced 2 minutes ago" side="right">
              <Button variant="ghost" size="icon" aria-label="Sync now">
                <RefreshCwIcon />
              </Button>
            </Tooltip>
            <Tooltip content="Settings" side="right">
              <Button variant="ghost" size="icon" aria-label="Settings">
                <SettingsIcon />
              </Button>
            </Tooltip>
          </TooltipGroup>
        </nav>
        <Card className="w-panel shrink-0 max-lg:hidden" size="sm">
          <CardHeader>
            <CardDescription>Balance</CardDescription>
            <Amount value={money(82785.9, KZT)} currency={{ shortTitle: "KZT" }} size="title" />
          </CardHeader>
          <CardContent className="flex flex-col gap-0.5 px-1">
            {accounts.map((account) => (
              <Row
                key={account.value}
                selected={account.value === "kaspi"}
                render={<a href="#screen" />}
              >
                <IconChip>
                  <WalletIcon />
                </IconChip>
                <RowContent>
                  <RowTitle>{account.label}</RowTitle>
                </RowContent>
                <RowTrailing>
                  <Amount
                    value={account.balance}
                    currency={currencyOf(account.balance)}
                    tone={account.value === "deposit" ? "savings" : "plain"}
                  />
                </RowTrailing>
              </Row>
            ))}
          </CardContent>
        </Card>
        <div className="flex min-w-80 flex-1 flex-col gap-2">
          <PageHeader className="px-2">
            <PageHeaderTitle>Transactions</PageHeaderTitle>
            <PageHeaderActions>
              <SegmentedControl aria-label="Period" value={period} onValueChange={setPeriod}>
                <ToggleGroupItem value="1m">1M</ToggleGroupItem>
                <ToggleGroupItem value="3m">3M</ToggleGroupItem>
                <ToggleGroupItem value="1y">1Y</ToggleGroupItem>
              </SegmentedControl>
              <Button variant="ghost" size="icon-compact" aria-label="Previous month">
                <ChevronLeftIcon />
              </Button>
              <Button variant="ghost" size="icon-compact" aria-label="Next month">
                <ChevronRightIcon />
              </Button>
            </PageHeaderActions>
          </PageHeader>
          <Card size="sm" className="flex-1">
            <CardHeader>
              <CardTitle>Today, 2 December</CardTitle>
              <CardAction>
                <Amount
                  value={money(40024.5, KZT)}
                  currency={{ shortTitle: "KZT" }}
                  tone="muted"
                  size="label"
                />
              </CardAction>
            </CardHeader>
            <CardContent className="flex flex-col gap-0.5 px-1">
              {transactions.map((item, index) => (
                <Row key={item.id} selected={index === 0} render={<a href="#screen" />}>
                  <IconChip
                    color={item.category?.color}
                    tone={
                      item.tone === "income"
                        ? "income"
                        : item.tone === "transfer"
                          ? "transfer"
                          : "neutral"
                    }
                  >
                    {item.tone === "transfer" ? <ArrowLeftRightIcon /> : <WalletIcon />}
                  </IconChip>
                  <RowContent>
                    <RowTitle>{item.title}</RowTitle>
                    <RowDescription>{item.detail}</RowDescription>
                  </RowContent>
                  <RowTrailing>
                    <Amount
                      value={item.amount}
                      currency={currencyOf(item.amount)}
                      tone={item.tone}
                    />
                  </RowTrailing>
                </Row>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>
    </Section>
  );
}

export function Product() {
  return (
    <>
      <Amounts />
      <Rows />
      <RegionStates />
      <EdgeCases />
      <DoAndDont />
      <ExampleScreen />
    </>
  );
}
