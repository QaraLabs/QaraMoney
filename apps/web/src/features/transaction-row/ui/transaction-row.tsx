import { Amount } from "#/components/money/amount.tsx";
import {
  Row,
  RowContent,
  RowDescription,
  RowTitle,
  RowTrailing,
  type RowProps,
} from "#/components/row.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import {
  categoryOf,
  counterAmount,
  movementOf,
  originalAmount,
  shownAmount,
  type Movement,
} from "#/lib/ledger.ts";
import type { Transaction } from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import { CategoryChip } from "./category-chip.tsx";

// One transaction as a Row (DESIGN.md, Row): the category chip, the category or `A → B` for a
// transfer, the account and payee under it, and the amount in the colour of what happened.
// A cross-currency transfer shows both sides; a purchase in another currency shows what it cost there. Navigation is the caller's, through `render`.

const tones = {
  income: "income",
  expense: "plain",
  transfer: "transfer",
  "from-savings": "transfer",
  "to-savings": "savings",
  debt: "transfer",
} as const satisfies Record<Movement, string>;

interface TransactionRowProps extends Omit<RowProps, "children"> {
  transaction: Transaction;
  ledger: Ledger;
}

export function TransactionRow({ transaction: t, ledger, ...props }: TransactionRowProps) {
  const movement = movementOf(t, ledger.accountsById);
  const category = categoryOf(t, ledger.tagsById);
  const from = ledger.accountsById.get(t.outcomeAccount ?? "")?.title ?? m.tx_unknown_account();
  const to = ledger.accountsById.get(t.incomeAccount ?? "")?.title ?? m.tx_unknown_account();
  const merchant = t.merchant === null ? undefined : ledger.merchantsById.get(t.merchant);
  const payee = merchant?.title ?? t.payee;

  let title: string;
  let detail: (string | null)[];
  switch (movement) {
    case "income":
    case "expense":
      title = category?.title ?? (movement === "income" ? m.tx_income() : m.tx_no_category());
      detail = [movement === "income" ? to : from, payee];
      break;
    case "debt":
      title = payee ?? m.tx_debt();
      detail = [`${from} → ${to}`];
      break;
    default:
      title = `${from} → ${to}`;
      detail = [
        movement === "to-savings"
          ? m.tx_to_savings()
          : movement === "from-savings"
            ? m.tx_from_savings()
            : m.tx_transfer(),
      ];
  }
  if (t.comment) detail.push(t.comment);

  const amount = shownAmount(t, movement);
  const counter = counterAmount(t, movement);
  const paid = originalAmount(t, movement);

  return (
    <Row data-id={t.id} {...props}>
      <CategoryChip movement={movement} category={category} tagsById={ledger.tagsById} />
      <RowContent>
        <RowTitle>{title}</RowTitle>
        <RowDescription>{detail.filter(Boolean).join(" · ")}</RowDescription>
      </RowContent>
      <RowTrailing>
        <Amount
          value={amount}
          currency={ledger.currencyOf(amount.instrument)}
          tone={tones[movement]}
        />
        {counter && (
          <span className="type-label font-normal text-muted-foreground">
            →{" "}
            <Amount
              value={counter}
              currency={ledger.currencyOf(counter.instrument)}
              tone="muted"
              size="label"
            />
          </span>
        )}
        {paid && (
          <Amount
            value={paid}
            currency={ledger.currencyOf(paid.instrument)}
            tone="muted"
            size="label"
          />
        )}
      </RowTrailing>
    </Row>
  );
}
