// Transactions: list and detail reads, saves, soft deletes, and the builder for a new row.
import { useMutation } from "@tanstack/react-query";
import { useCallback } from "react";

import { fromUnits, type Money } from "#/lib/money";

import type { Collection } from "./replica";
import type { Account, Transaction } from "./schema";
import { toRows, useCollection, useReplica } from "./session";

export type { Transaction };

export interface TransactionFilter {
  /** Either leg on this account. */
  readonly account?: string;
  /** Inclusive 'YYYY-MM-DD'. */
  readonly from?: string;
  /** Exclusive 'YYYY-MM-DD'. */
  readonly to?: string;
  /** Soft-deleted rows are left out unless asked for. */
  readonly includeDeleted?: boolean;
}

/** Newest first: by date, then by creation time. */
export function filterTransactions(
  list: readonly Transaction[],
  { account, from, to, includeDeleted = false }: TransactionFilter,
): Transaction[] {
  return list
    .filter(
      (t) =>
        (includeDeleted || !t.deleted) &&
        (account === undefined || t.incomeAccount === account || t.outcomeAccount === account) &&
        (from === undefined || t.date >= from) &&
        (to === undefined || t.date < to),
    )
    .sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
}

export function useTransactions(filter: TransactionFilter = {}) {
  const { account, from, to, includeDeleted } = filter;
  const select = useCallback(
    (c: Collection<Transaction>) =>
      filterTransactions(c.list, { account, from, to, includeDeleted }),
    [account, from, to, includeDeleted],
  );
  return useCollection("transaction", select);
}

export function useTransaction(id: string | undefined) {
  const select = useCallback(
    (c: Collection<Transaction>) => (id === undefined ? undefined : c.byId.get(id)),
    [id],
  );
  return useCollection("transaction", select);
}

/** Saves whole rows: a new one from `buildTransaction`, or an edited copy of a row read from a hook. */
export function useSaveTransaction() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Transaction | readonly Transaction[]) =>
      replica().save({ transaction: toRows(rows) }),
  });
}

/** Soft delete: ZenMoney deletes transactions with `deleted: true`, irreversibly for that id. */
export function useDeleteTransaction() {
  const replica = useReplica();
  return useMutation({
    mutationFn: (rows: Transaction | readonly Transaction[]) =>
      replica().save({
        transaction: toRows(rows).map(deletedTransaction),
      }),
  });
}

export const deletedTransaction = (t: Transaction): Transaction => ({ ...t, deleted: true });

// ---- builder ----

type AccountRef = Pick<Account, "id" | "instrument">;

interface DraftDetails {
  /** 'YYYY-MM-DD'. */
  readonly date: string;
  readonly payee?: string | null;
  readonly merchant?: string | null;
  readonly comment?: string | null;
}

export type TransactionDraft = DraftDetails &
  (
    | {
        readonly kind: "expense" | "income";
        readonly account: AccountRef;
        readonly amount: Money;
        /** The first tag is the category. */
        readonly tags?: readonly string[];
      }
    | {
        /** Also lending and repaying: a transfer to or from the debt account. */
        readonly kind: "transfer";
        readonly from: AccountRef;
        readonly to: AccountRef;
        /** What leaves `from`, in its currency. */
        readonly outcome: Money;
        /** What arrives in `to`, in its currency. */
        readonly income: Money;
      }
  );

export type DraftProblem = "amount-not-positive" | "currency-mismatch" | "same-account";

/** The draft cannot become a valid ZenMoney transaction. `problem` is for the UI to translate. */
export class InvalidDraftError extends Error {
  readonly problem: DraftProblem;
  constructor(problem: DraftProblem) {
    super(`Invalid transaction draft: ${problem}`);
    this.name = "InvalidDraftError";
    this.problem = problem;
  }
}

function amountOn(account: AccountRef, value: Money): number {
  if (value.units <= 0) throw new InvalidDraftError("amount-not-positive");
  // each leg is stored in its account's currency
  if (value.instrument !== account.instrument) throw new InvalidDraftError("currency-mismatch");
  return fromUnits(value.units);
}

/**
 * A complete new transaction row. Income and expense use one account on both legs with the other amount 0; a
 * transfer has both legs positive, each in its own account's currency. The engine stamps `changed` again on save.
 */
export function buildTransaction(
  draft: TransactionDraft,
  context: { readonly user: number; readonly now?: number; readonly id?: string },
): Transaction {
  const now = context.now ?? Math.floor(Date.now() / 1000);
  let legs: Pick<
    Transaction,
    | "incomeAccount"
    | "outcomeAccount"
    | "incomeInstrument"
    | "outcomeInstrument"
    | "income"
    | "outcome"
    | "tag"
  >;
  if (draft.kind === "transfer") {
    if (draft.from.id === draft.to.id) throw new InvalidDraftError("same-account");
    legs = {
      outcomeAccount: draft.from.id,
      outcomeInstrument: draft.from.instrument,
      outcome: amountOn(draft.from, draft.outcome),
      incomeAccount: draft.to.id,
      incomeInstrument: draft.to.instrument,
      income: amountOn(draft.to, draft.income),
      tag: null,
    };
  } else {
    const value = amountOn(draft.account, draft.amount);
    legs = {
      incomeAccount: draft.account.id,
      outcomeAccount: draft.account.id,
      incomeInstrument: draft.account.instrument,
      outcomeInstrument: draft.account.instrument,
      income: draft.kind === "income" ? value : 0,
      outcome: draft.kind === "expense" ? value : 0,
      tag: draft.tags && draft.tags.length > 0 ? [...draft.tags] : null,
    };
  }
  return {
    id: context.id ?? crypto.randomUUID(),
    user: context.user,
    created: now,
    changed: now,
    deleted: false,
    hold: null,
    viewed: true,
    source: null,
    qrCode: null,
    originalPayee: null,
    incomeBankID: null,
    outcomeBankID: null,
    mcc: null,
    reminderMarker: null,
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
    latitude: null,
    longitude: null,
    ...legs,
    merchant: draft.merchant ?? null,
    payee: draft.payee?.trim() || null,
    comment: draft.comment?.trim() || null,
    date: draft.date,
  };
}
