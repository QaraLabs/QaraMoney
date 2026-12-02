import { useForm, useStore } from "@tanstack/react-form";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { CopyIcon, SearchXIcon, Trash2Icon, XIcon } from "lucide-react";
import { useMemo } from "react";

import { Amount } from "#/components/money/amount.tsx";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import { DatePicker } from "#/components/ui/date-picker.tsx";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "#/components/ui/empty.tsx";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "#/components/ui/field.tsx";
import { Input } from "#/components/ui/input.tsx";
import { Select, SelectContent, SelectItem, SelectTrigger } from "#/components/ui/select.tsx";
import { Tabs, TabsItem } from "#/components/ui/tabs.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Tooltip } from "#/components/ui/tooltip.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { hideSavings } from "#/lib/device-preferences.ts";
import { calendarOptions, dateLocale } from "#/lib/format-date.ts";
import { KeyCaps } from "#/lib/key-cap.tsx";
import { isSavingsAccount, topCategoryOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { amountInputText, evaluateAmount } from "#/lib/money.ts";
import { dateOf, isoDate } from "#/lib/month.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import type { Account } from "#/shared/api/zenmoney/accounts.ts";
import {
  useDeleteTransaction,
  useSaveTransaction,
  useTransaction,
  type Transaction,
} from "#/shared/api/zenmoney/transactions.ts";
import { m } from "#/shared/i18n/messages.js";

import {
  balanceAfter,
  crossCurrency,
  EDITOR_KINDS,
  newValues,
  payeeValue,
  suggestedReceived,
  toDraft,
  transactionFrom,
  valuesOf,
  type EditorKind,
  type EditorProblem,
  type EditorValues,
} from "../-lib/draft.ts";
import { AmountInput } from "./amount-input.tsx";

const route = getRouteApi("/(app)/transactions/");

const kindLabel: Record<EditorKind, () => string> = {
  expense: m.editor_expense,
  income: m.editor_income,
  transfer: m.editor_transfer,
};

function problemMessage(problem: EditorProblem): string {
  switch (problem) {
    case "amount-invalid":
      return m.editor_problem_amount_invalid();
    case "amount-not-positive":
      return m.editor_problem_amount_not_positive();
    case "currency-mismatch":
      return m.editor_problem_currency_mismatch();
    case "received-missing":
      return m.editor_problem_received_missing();
    case "account-missing":
      return m.editor_problem_account_missing();
    case "same-account":
      return m.editor_problem_same_account();
  }
}

export function TransactionEditor({
  ledger,
  open,
  copy,
  onClose,
}: {
  ledger: Ledger;
  open: string;
  copy: string | undefined;
  onClose: () => void;
}) {
  const isNew = open === "new";
  const original = useTransaction(isNew ? undefined : open);
  const source = useTransaction(isNew ? copy : undefined);

  if (!isNew && original.data === undefined && !original.isPending) {
    return <Gone onClose={onClose} />;
  }
  if ((!isNew && original.isPending) || (copy && source.isPending)) return null;
  if (!isNew && original.data?.deleted) return <Gone onClose={onClose} />;

  return (
    <EditorForm
      ledger={ledger}
      original={isNew ? undefined : original.data}
      source={source.data}
      onClose={onClose}
    />
  );
}

function Gone({ onClose }: { onClose: () => void }) {
  return (
    <Empty className="flex-1">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <SearchXIcon />
        </EmptyMedia>
        <EmptyTitle>{m.editor_gone_title()}</EmptyTitle>
        <EmptyDescription>{m.editor_gone_description()}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="secondary" size="compact" onClick={onClose}>
          {m.close()}
        </Button>
      </EmptyContent>
    </Empty>
  );
}

function EditorForm({
  ledger,
  original,
  source,
  onClose,
}: {
  ledger: Ledger;
  original: Transaction | undefined;
  source: Transaction | undefined;
  onClose: () => void;
}) {
  const { account: filtered } = route.useSearch();
  const navigate = route.useNavigate();
  const locale = useSelector(localeAtom);
  const hidden = useSelector(hideSavings.atom);
  const caps = useShortcutCaps();
  const save = useSaveTransaction();
  const remove = useDeleteTransaction();

  const initial = useMemo((): EditorValues => {
    if (original) return valuesOf(original, ledger, locale);
    // a duplicate starts as a copy dated today
    if (source) return { ...valuesOf(source, ledger, locale), date: isoDate(new Date()) };
    return newValues(ledger, filtered);
    // the editor is keyed by what it opened; later data changes must not reset the form
  }, []);

  const form = useForm({
    defaultValues: initial,
    validators: {
      onSubmit: ({ value }) => {
        const result = toDraft(value, ledger);
        return result.ok
          ? undefined
          : { fields: { [result.field]: problemMessage(result.problem) } };
      },
    },
    onSubmit: ({ value }) => {
      const result = toDraft(value, ledger);
      if (!result.ok) return;
      const row = transactionFrom(result.draft, original, ledger.user.id);
      // saved here at once; ZenMoney is told in the background, and a refusal undoes it here too
      save.mutate(row, {
        onError: () =>
          toast.add({
            title: m.editor_save_failed(),
            description: m.editor_undone(),
            type: "error",
          }),
      });
      onClose();
    },
  });

  const values = useStore(form.store, (state) => state.values);
  const kind = values.kind;
  const currencyOf = (accountId: string) => {
    const account = ledger.accountsById.get(accountId);
    const instrument = account ? ledger.instruments.get(account.instrument) : undefined;
    return {
      info: account ? ledger.currencyOf(account.instrument) : undefined,
      symbol: instrument?.symbol ?? instrument?.shortTitle ?? "",
    };
  };
  const amountAccount = kind === "transfer" ? values.from : values.account;
  const evaluated = evaluateAmount(values.amount);
  const amountCurrency = currencyOf(amountAccount);
  const isExpression = /[+\-*/×÷()]/.test(values.amount.trim().replace(/^[-−]/, ""));
  const cross = crossCurrency(values, ledger);
  const suggested = cross ? suggestedReceived(values, ledger) : null;

  useHotkey(shortcuts.save, () => void form.handleSubmit());
  useHotkey("Escape", onClose);

  const accountsFor = (forKind: EditorKind) =>
    ledger.accounts.filter((a) => forKind === "transfer" || a.type !== "debt");

  const categories = useMemo(() => {
    const visible = ledger.tags.filter(
      (t) =>
        t.id === values.category ||
        (!t.archive && (kind === "income" ? t.showIncome : t.showOutcome)),
    );
    const label = (t: (typeof visible)[number]) => {
      const top = topCategoryOf(t, ledger.tagsById);
      return top.id === t.id ? t.title : `${top.title} › ${t.title}`;
    };
    return visible
      .map((t) => ({ value: t.id, label: label(t) }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
  }, [ledger, kind, values.category, locale]);

  const payees = useMemo(() => {
    const list = ledger.merchants
      .map((merchant) => ({ value: payeeValue.merchant(merchant.id), label: merchant.title }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
    if (values.payee.startsWith("payee:")) {
      list.unshift({ value: values.payee, label: values.payee.slice("payee:".length) });
    }
    return list;
  }, [ledger, values.payee, locale]);

  const accountHint = (accountId: string) => {
    const account = ledger.accountsById.get(accountId);
    if (!account) return null;
    const after = balanceAfter(account, values, original);
    if (!after) return null;
    return (
      <FieldDescription>
        {m.editor_balance_after()}{" "}
        <Amount
          value={after}
          currency={ledger.currencyOf(account.instrument)}
          tone={after.units < 0 ? "negative" : "muted"}
          size="label"
          hidden={hidden && isSavingsAccount(account)}
        />
      </FieldDescription>
    );
  };

  return (
    <form
      noValidate
      className="flex min-h-0 flex-1 flex-col"
      aria-label={original ? m.editor_title_edit() : m.editor_title_new()}
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <div className="flex items-center gap-2 px-4 pt-4 pb-2">
        <form.Field name="kind">
          {(field) => (
            <Tabs
              size="compact"
              selectedIndex={EDITOR_KINDS.indexOf(field.state.value)}
              onSelect={(index) => field.handleChange(EDITOR_KINDS[index] ?? "expense")}
              aria-label={m.editor_kind()}
            >
              {EDITOR_KINDS.map((option, index) => (
                <TabsItem key={option} index={index} label={kindLabel[option]()} />
              ))}
            </Tabs>
          )}
        </form.Field>
        <span className="flex-1" />
        <KeyCaps keys={["Esc"]} aria-hidden className="max-sm:hidden" />
        <Tooltip content={m.close()} shortcut={["Esc"]}>
          <Button
            type="button"
            variant="ghost"
            size="icon-compact"
            aria-label={m.close()}
            onClick={onClose}
          >
            <XIcon />
          </Button>
        </Tooltip>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-2">
        <FieldGroup>
          <form.Field name="amount">
            {(field) => {
              const error = field.state.meta.errors.find((e) => typeof e === "string");
              return (
                <Field data-invalid={error ? true : undefined}>
                  <FieldLabel htmlFor="editor-amount" className="sr-only">
                    {m.editor_amount()}
                  </FieldLabel>
                  <AmountInput
                    id="editor-amount"
                    // the first thing to type when the editor opens
                    autoFocus={!original}
                    currency={amountCurrency.symbol}
                    placeholder="0"
                    value={field.state.value}
                    onChange={(event) => field.handleChange(event.target.value)}
                    onBlur={field.handleBlur}
                    aria-invalid={error ? true : undefined}
                    aria-describedby="editor-amount-hint"
                  />
                  {error ? (
                    <FieldError>{error}</FieldError>
                  ) : (
                    <FieldDescription id="editor-amount-hint">
                      {isExpression && evaluated !== null && amountCurrency.info ? (
                        <>
                          ={" "}
                          <Amount
                            value={{
                              units: evaluated,
                              instrument:
                                ledger.accountsById.get(amountAccount)?.instrument ??
                                ledger.currency,
                            }}
                            currency={amountCurrency.info}
                            tone="muted"
                            size="label"
                          />
                        </>
                      ) : (
                        m.editor_amount_hint()
                      )}
                    </FieldDescription>
                  )}
                </Field>
              );
            }}
          </form.Field>

          {kind === "transfer" ? (
            <>
              <form.Field name="from">
                {(field) => (
                  <AccountField
                    id="editor-from"
                    label={m.editor_from()}
                    accounts={accountsFor("transfer")}
                    value={field.state.value}
                    onChange={field.handleChange}
                    error={field.state.meta.errors.find((e) => typeof e === "string")}
                    hint={accountHint(field.state.value)}
                  />
                )}
              </form.Field>
              <form.Field name="to">
                {(field) => (
                  <AccountField
                    id="editor-to"
                    label={m.editor_to()}
                    accounts={accountsFor("transfer")}
                    value={field.state.value}
                    onChange={field.handleChange}
                    error={field.state.meta.errors.find((e) => typeof e === "string")}
                  />
                )}
              </form.Field>
              {cross && (
                <form.Field name="received">
                  {(field) => {
                    const error = field.state.meta.errors.find((e) => typeof e === "string");
                    const to = currencyOf(values.to);
                    return (
                      <Field data-invalid={error ? true : undefined}>
                        <FieldLabel htmlFor="editor-received">
                          {m.editor_received({ currency: to.info?.shortTitle ?? "" })}
                        </FieldLabel>
                        <Input
                          id="editor-received"
                          inputMode="decimal"
                          autoComplete="off"
                          placeholder={
                            suggested ? amountInputText(suggested.units, locale) : undefined
                          }
                          value={field.state.value}
                          onChange={(event) => field.handleChange(event.target.value)}
                          onBlur={field.handleBlur}
                          aria-invalid={error ? true : undefined}
                        />
                        {error ? (
                          <FieldError>{error}</FieldError>
                        ) : (
                          <FieldDescription>{m.editor_received_hint()}</FieldDescription>
                        )}
                      </Field>
                    );
                  }}
                </form.Field>
              )}
            </>
          ) : (
            <>
              <form.Field name="category">
                {(field) => (
                  <Field>
                    <FieldLabel htmlFor="editor-category">{m.editor_category()}</FieldLabel>
                    <Combobox
                      items={categories}
                      value={field.state.value}
                      onValueChange={(next) => field.handleChange(next)}
                    >
                      <ComboboxInput
                        id="editor-category"
                        placeholder={m.editor_category_placeholder()}
                        clearable
                      />
                      <ComboboxContent>
                        <ComboboxEmpty>{m.editor_category_empty()}</ComboboxEmpty>
                        <ComboboxList>
                          {(item) => (
                            <ComboboxItem key={itemValue(item)} value={itemValue(item)}>
                              {itemLabel(item)}
                            </ComboboxItem>
                          )}
                        </ComboboxList>
                      </ComboboxContent>
                    </Combobox>
                  </Field>
                )}
              </form.Field>
              <form.Field name="account">
                {(field) => (
                  <AccountField
                    id="editor-account"
                    label={m.editor_account()}
                    accounts={accountsFor(kind)}
                    value={field.state.value}
                    onChange={field.handleChange}
                    error={field.state.meta.errors.find((e) => typeof e === "string")}
                    hint={accountHint(field.state.value)}
                  />
                )}
              </form.Field>
            </>
          )}

          <form.Field name="payee">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="editor-payee">{m.editor_payee()}</FieldLabel>
                <Combobox
                  items={payees}
                  value={field.state.value}
                  onValueChange={(next) => field.handleChange(next)}
                  onCreate={(text) => ({ value: payeeValue.text(text), label: text })}
                >
                  <ComboboxInput
                    id="editor-payee"
                    placeholder={m.editor_payee_placeholder()}
                    clearable
                  />
                  <ComboboxContent>
                    <ComboboxEmpty>{m.editor_payee_empty()}</ComboboxEmpty>
                    <ComboboxList>
                      {(item) => (
                        <ComboboxItem key={itemValue(item)} value={itemValue(item)}>
                          {itemLabel(item)}
                        </ComboboxItem>
                      )}
                    </ComboboxList>
                  </ComboboxContent>
                </Combobox>
              </Field>
            )}
          </form.Field>

          <form.Field name="date">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="editor-date">{m.editor_date()}</FieldLabel>
                <DatePicker
                  id="editor-date"
                  locale={dateLocale(locale)}
                  calendarProps={calendarOptions(locale)}
                  clearable={false}
                  value={dateOf(field.state.value)}
                  onValueChange={(date) => date && field.handleChange(isoDate(date))}
                />
              </Field>
            )}
          </form.Field>

          <form.Field name="comment">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="editor-comment">{m.editor_comment()}</FieldLabel>
                <Textarea
                  id="editor-comment"
                  rows={2}
                  placeholder={m.editor_comment_placeholder()}
                  value={field.state.value}
                  onChange={(event) => field.handleChange(event.target.value)}
                />
              </Field>
            )}
          </form.Field>
        </FieldGroup>
      </div>

      <div className="flex flex-wrap items-center gap-2 px-4 pt-2 pb-4">
        {original && (
          <>
            <AlertDialog>
              <AlertDialogTrigger
                render={
                  <Button
                    type="button"
                    variant="destructive"
                    size="compact"
                    leadingIcon={Trash2Icon}
                  />
                }
              >
                {m.editor_delete()}
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{m.editor_delete_title()}</AlertDialogTitle>
                  <AlertDialogDescription>{m.editor_delete_description()}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{m.cancel()}</AlertDialogCancel>
                  <AlertDialogAction
                    variant="destructive"
                    onClick={() => {
                      remove.mutate(original, {
                        onError: () =>
                          toast.add({
                            title: m.editor_delete_failed(),
                            description: m.editor_undone(),
                            type: "error",
                          }),
                      });
                      onClose();
                    }}
                  >
                    {m.editor_delete()}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
            <Button
              type="button"
              variant="ghost"
              size="compact"
              leadingIcon={CopyIcon}
              onClick={() =>
                void navigate({ search: (prev) => ({ ...prev, open: "new", copy: original.id }) })
              }
            >
              {m.editor_duplicate()}
            </Button>
          </>
        )}
        <Button type="submit" shortcut={caps(shortcuts.save)} className="ml-auto">
          {m.editor_save()}
        </Button>
      </div>
    </form>
  );
}

function AccountField({
  id,
  label,
  accounts,
  value,
  onChange,
  error,
  hint,
}: {
  id: string;
  label: string;
  accounts: readonly Account[];
  value: string;
  onChange: (value: string) => void;
  error: string | undefined;
  hint?: React.ReactNode;
}) {
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          id={id}
          placeholder={m.editor_account_placeholder()}
          aria-invalid={error ? true : undefined}
        />
        <SelectContent>
          {accounts.map((account, index) => (
            <SelectItem key={account.id} index={index} value={account.id}>
              {account.title}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {error ? <FieldError>{error}</FieldError> : hint}
    </Field>
  );
}

type Item = string | { value: string; label: string };
const itemValue = (item: Item) => (typeof item === "string" ? item : item.value);
const itemLabel = (item: Item) => (typeof item === "string" ? item : item.label);
