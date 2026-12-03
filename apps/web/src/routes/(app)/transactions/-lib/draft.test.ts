import { describe, expect, it } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";
import { money, toUnits } from "#/lib/money.ts";
import { demoDiff, demoIds } from "#/shared/api/zenmoney/fixture.ts";

import { balanceAfter, newValues, toDraft, transactionFrom, valuesOf } from "./draft";

const d = demoDiff(new Date(2026, 10, 18));
const instruments = new Map((d.instrument ?? []).map((i) => [i.id, i]));
const accounts = (d.account ?? []).filter((a) => a.id !== demoIds.account.service);
const ledger: Ledger = {
  user: (d.user ?? [])[0]!,
  currency: demoIds.instrument.KZT,
  instruments,
  accounts,
  accountsById: new Map(accounts.map((a) => [a.id, a])),
  tags: d.tag ?? [],
  tagsById: new Map((d.tag ?? []).map((t) => [t.id, t])),
  merchants: d.merchant ?? [],
  merchantsById: new Map((d.merchant ?? []).map((m) => [m.id, m])),
  currencyOf: (id) => instruments.get(id) ?? { shortTitle: "?" },
};
const A = demoIds.account;
const today = new Date(2026, 10, 18);
const card = ledger.accountsById.get(A.card)!;

describe("editor draft", () => {
  it("starts a new expense on the filtered account, today", () => {
    const values = newValues(ledger, A.usdCard, today);
    expect(values).toMatchObject({ kind: "expense", account: A.usdCard, date: "2026-11-18" });
    // a debt account cannot take an expense
    expect(newValues(ledger, A.debt, today).account).not.toBe(A.debt);
  });

  it("evaluates math and builds an expense with its category", () => {
    const result = toDraft(
      { ...newValues(ledger, A.card, today), amount: "1200+350*2", category: demoIds.tag.cafe },
      ledger,
    );
    expect(result).toMatchObject({
      ok: true,
      draft: {
        kind: "expense",
        amount: money(1900, demoIds.instrument.KZT),
        tags: [demoIds.tag.cafe],
      },
    });
  });

  it("puts each problem next to its field", () => {
    const base = newValues(ledger, A.card, today);
    expect(toDraft({ ...base, amount: "12+" }, ledger)).toMatchObject({
      field: "amount",
      problem: "amount-invalid",
    });
    expect(toDraft({ ...base, amount: "0" }, ledger)).toMatchObject({
      field: "amount",
      problem: "amount-not-positive",
    });
    expect(
      toDraft({ ...base, kind: "transfer", amount: "10", from: A.card, to: A.card }, ledger),
    ).toMatchObject({ field: "to", problem: "same-account" });
    expect(
      toDraft({ ...base, kind: "transfer", amount: "10", from: A.card, to: A.usdt }, ledger),
    ).toMatchObject({ field: "received", problem: "received-missing" });
  });

  it("takes both sides of a cross-currency transfer", () => {
    const result = toDraft(
      {
        ...newValues(ledger, A.card, today),
        kind: "transfer",
        amount: "27750",
        received: "61,40",
        from: A.card,
        to: A.usdt,
      },
      ledger,
    );
    expect(result).toMatchObject({
      ok: true,
      draft: {
        outcome: money(27750, demoIds.instrument.KZT),
        income: money(61.4, demoIds.instrument.USDT),
      },
    });
  });

  it("records a purchase in another currency with what the account was charged", () => {
    const usd = String(demoIds.instrument.USD);
    const base = { ...newValues(ledger, A.card, today), amount: "100", currency: usd };
    expect(toDraft(base, ledger)).toMatchObject({ field: "charged", problem: "charged-missing" });
    const result = toDraft({ ...base, charged: "51 200" }, ledger);
    if (!result.ok) throw new Error(result.problem);
    const saved = transactionFrom(result.draft, undefined, ledger.user.id);
    expect(saved).toMatchObject({
      outcome: 51200,
      outcomeInstrument: demoIds.instrument.KZT,
      opOutcome: 100,
      opOutcomeInstrument: demoIds.instrument.USD,
    });
    // and reads back the same way
    expect(valuesOf(saved, ledger, "en")).toMatchObject({
      amount: "100",
      currency: usd,
      charged: "51 200",
    });
    // the account moves by what it was charged
    expect(balanceAfter(card, { ...base, charged: "51 200" }, undefined)).toEqual(
      money(card.balance - 51200, card.instrument),
    );
  });

  it("edits a row in place and keeps what the editor does not show", () => {
    const original = (d.transaction ?? []).find((t) => t.outcomeBankID === "op-1002")!;
    const values = valuesOf(original, ledger, "en");
    expect(values.kind).toBe("expense");
    const result = toDraft({ ...values, amount: `${values.amount}+100` }, ledger);
    if (!result.ok) throw new Error(result.problem);
    const saved = transactionFrom(result.draft, original, ledger.user.id);
    expect(saved.id).toBe(original.id);
    expect(saved.outcomeBankID).toBe("op-1002");
    expect(toUnits(saved.outcome)).toBe(toUnits(original.outcome) + toUnits(100));
  });

  it("shows the balance after the edit, not counting the original twice", () => {
    const original = (d.transaction ?? []).find(
      (t) => t.outcomeAccount === A.card && t.incomeAccount === A.card && !t.deleted,
    )!;
    const values = {
      ...valuesOf(original, ledger, "en"),
      amount: valuesOf(original, ledger, "en").amount,
    };
    // unchanged amount: the balance stays as it is
    expect(balanceAfter(card, values, original)).toEqual(money(card.balance, card.instrument));
    // a new 1 000 expense lowers it by 1 000
    expect(
      balanceAfter(card, { ...newValues(ledger, A.card, today), amount: "1000" }, undefined),
    ).toEqual(money(card.balance - 1000, card.instrument));
  });
});
