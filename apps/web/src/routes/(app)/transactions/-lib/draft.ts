import type { Ledger } from "#/hooks/use-ledger.ts";
import { movementOf } from "#/lib/ledger.ts";
import {
  amountInputText,
  convert,
  evaluateAmount,
  money,
  negate,
  roundUnits,
  sumMoney,
  toUnits,
  type Money,
} from "#/lib/money.ts";
import { isoDate } from "#/lib/month.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import {
  buildTransaction,
  InvalidDraftError,
  type DraftProblem,
  type Transaction,
  type TransactionDraft,
} from "#/shared/api/zenmoney/transactions.ts";

// The editor's values and the transaction they become. The form holds text as typed (an amount
// may be `1200+350*2`); turning it into a row goes through `buildTransaction`, whose problems the
// editor shows next to the field they belong to.

export type EditorKind = "expense" | "income" | "transfer";
export const EDITOR_KINDS: readonly EditorKind[] = ["expense", "income", "transfer"];

export interface EditorValues {
  readonly kind: EditorKind;
  /** What was spent or earned; for a transfer, what left `from`. Text as typed, math allowed. */
  readonly amount: string;
  /** A transfer between currencies: what arrived in `to`, in its currency. */
  readonly received: string;
  readonly account: string;
  readonly from: string;
  readonly to: string;
  /** Tag id, or '' for none. */
  readonly category: string;
  /** `merchant:<id>`, `payee:<text>`, or ''. */
  readonly payee: string;
  /** 'YYYY-MM-DD'. */
  readonly date: string;
  readonly comment: string;
}

export type EditorField = "amount" | "received" | "account" | "from" | "to";
export type EditorProblem =
  | DraftProblem
  | "amount-invalid"
  | "received-missing"
  | "account-missing";

export const payeeValue = {
  merchant: (id: string) => `merchant:${id}`,
  text: (text: string) => `payee:${text}`,
};

/** The account a new transaction starts on: the filtered one when it can hold one, else the first in balance. */
export function defaultAccount(ledger: Ledger, preferred: string | undefined): string {
  const usable = ledger.accounts.filter((a) => a.type !== "debt");
  const chosen =
    usable.find((a) => a.id === preferred) ?? usable.find((a) => a.inBalance) ?? usable[0];
  return chosen?.id ?? "";
}

export function newValues(
  ledger: Ledger,
  account: string | undefined,
  today: Date = new Date(),
): EditorValues {
  const first = defaultAccount(ledger, account);
  const second = ledger.accounts.find((a) => a.id !== first && a.type !== "debt")?.id ?? "";
  return {
    kind: "expense",
    amount: "",
    received: "",
    account: first,
    from: first,
    to: second,
    category: "",
    payee: "",
    date: isoDate(today),
    comment: "",
  };
}

/** The values of an existing row; a debt is edited as the transfer it is. */
export function valuesOf(t: Transaction, ledger: Ledger, locale: string): EditorValues {
  const amountText = (amount: number) => amountInputText(toUnits(amount), locale);
  const movement = movementOf(t, ledger.accountsById);
  const kind: EditorKind =
    movement === "income" ? "income" : movement === "expense" ? "expense" : "transfer";
  const account = (kind === "income" ? t.incomeAccount : t.outcomeAccount) ?? "";
  return {
    kind,
    amount: amountText(kind === "income" ? t.income : t.outcome),
    received:
      kind === "transfer" && t.incomeInstrument !== t.outcomeInstrument ? amountText(t.income) : "",
    account,
    from: t.outcomeAccount ?? "",
    to: t.incomeAccount ?? "",
    category: t.tag?.[0] ?? "",
    payee:
      t.merchant !== null
        ? payeeValue.merchant(t.merchant)
        : t.payee
          ? payeeValue.text(t.payee)
          : "",
    date: t.date,
    comment: t.comment ?? "",
  };
}

/** Whether a transfer between these accounts needs the received amount typed separately. */
export function crossCurrency(values: EditorValues, ledger: Ledger): boolean {
  const from = ledger.accountsById.get(values.from);
  const to = ledger.accountsById.get(values.to);
  return values.kind === "transfer" && !!from && !!to && from.instrument !== to.instrument;
}

/** What a cross-currency transfer would bring at today's rate, offered as the received amount's placeholder. */
export function suggestedReceived(values: EditorValues, ledger: Ledger): Money | null {
  const from = ledger.accountsById.get(values.from);
  const to = ledger.accountsById.get(values.to);
  const units = evaluateAmount(values.amount);
  if (!from || !to || units === null || units <= 0) return null;
  const { money: converted } = convert(
    { units, instrument: from.instrument },
    to.instrument,
    ledger.instruments,
  );
  // a suggestion in cents, as the amount would be typed
  return { units: roundUnits(converted.units, 2), instrument: converted.instrument };
}

const fieldOf: Record<EditorProblem, EditorField> = {
  "amount-invalid": "amount",
  "amount-not-positive": "amount",
  "currency-mismatch": "amount",
  "received-missing": "received",
  "account-missing": "account",
  "same-account": "to",
};

export type DraftResult =
  | { readonly ok: true; readonly draft: TransactionDraft }
  | { readonly ok: false; readonly field: EditorField; readonly problem: EditorProblem };

const fail = (problem: EditorProblem): DraftResult => ({
  ok: false,
  field: fieldOf[problem],
  problem,
});

/** The values as a draft for `buildTransaction`, or the first problem and the field it belongs to. */
export function toDraft(values: EditorValues, ledger: Ledger): DraftResult {
  const units = evaluateAmount(values.amount);
  if (units === null) return fail("amount-invalid");
  const [merchantId, payeeText] = values.payee.startsWith("merchant:")
    ? [
        values.payee.slice("merchant:".length),
        ledger.merchantsById.get(values.payee.slice("merchant:".length))?.title,
      ]
    : [null, values.payee.startsWith("payee:") ? values.payee.slice("payee:".length) : null];
  const details = {
    date: values.date,
    merchant: merchantId,
    payee: payeeText ?? null,
    comment: values.comment,
  };

  if (values.kind === "transfer") {
    const from = ledger.accountsById.get(values.from);
    const to = ledger.accountsById.get(values.to);
    if (!from) return fail("account-missing");
    if (!to) return { ok: false, field: "to", problem: "account-missing" };
    let income: Money = { units, instrument: to.instrument };
    if (from.instrument !== to.instrument) {
      const received = evaluateAmount(values.received);
      if (values.received.trim() === "") return fail("received-missing");
      if (received === null) return { ok: false, field: "received", problem: "amount-invalid" };
      if (received <= 0) return { ok: false, field: "received", problem: "amount-not-positive" };
      income = { units: received, instrument: to.instrument };
    }
    return check({
      ...details,
      kind: "transfer",
      from,
      to,
      outcome: { units, instrument: from.instrument },
      income,
    });
  }

  const account = ledger.accountsById.get(values.account);
  if (!account) return fail("account-missing");
  return check({
    ...details,
    kind: values.kind,
    account,
    amount: { units, instrument: account.instrument },
    tags: values.category ? [values.category] : [],
  });
}

/** Runs the builder's own checks, so the editor reports exactly what saving would refuse. */
function check(draft: TransactionDraft): DraftResult {
  try {
    buildTransaction(draft, { user: 0, now: 0, id: "check" });
    return { ok: true, draft };
  } catch (error) {
    if (error instanceof InvalidDraftError) return fail(error.problem);
    throw error;
  }
}

/**
 * The row to save: a new one from the draft, or the original with the draft's legs and details, so fields this
 * editor does not show (bank ids, the planned operation it came from) are kept.
 */
export function transactionFrom(
  draft: TransactionDraft,
  original: Transaction | undefined,
  user: number,
): Transaction {
  const built = buildTransaction(draft, { user });
  if (!original) return built;
  return {
    ...original,
    incomeAccount: built.incomeAccount,
    outcomeAccount: built.outcomeAccount,
    incomeInstrument: built.incomeInstrument,
    outcomeInstrument: built.outcomeInstrument,
    income: built.income,
    outcome: built.outcome,
    tag: built.tag,
    merchant: built.merchant,
    payee: built.payee,
    comment: built.comment,
    date: built.date,
    // the operation-currency amounts described the old legs
    opIncome: null,
    opIncomeInstrument: null,
    opOutcome: null,
    opOutcomeInstrument: null,
  };
}

/**
 * The account's balance once the edit is saved: today's balance, minus what the original row did to it, plus what
 * the edited one will. Null when the amount cannot be read yet.
 */
export function balanceAfter(
  account: Account,
  values: EditorValues,
  original: Transaction | undefined,
): Money | null {
  const units = evaluateAmount(values.amount);
  if (units === null) return null;
  const effects: Money[] = [money(account.balance, account.instrument)];
  if (original && !original.deleted) {
    if (original.incomeAccount === account.id)
      effects.push(negate(money(original.income, original.incomeInstrument)));
    if (original.outcomeAccount === account.id)
      effects.push(money(original.outcome, original.outcomeInstrument));
  }
  const value: Money = { units, instrument: account.instrument };
  effects.push(values.kind === "income" ? value : negate(value));
  return sumMoney(account.instrument, effects);
}
