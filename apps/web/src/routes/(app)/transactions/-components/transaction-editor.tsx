import { useForm, useStore } from "@tanstack/react-form";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { CopyIcon, MagnifyingGlassIcon, TrashIcon, XIcon } from "@phosphor-icons/react";
import { useMemo, useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { DatePicker } from "#/components/date-picker.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Amount } from "#/components/money/amount.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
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
import { InputGroupAddon } from "#/components/ui/input-group.tsx";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "#/components/ui/select.tsx";
import { Spinner } from "#/components/ui/spinner.tsx";
import { Tabs, TabsList, TabsTrigger } from "#/components/ui/tabs.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { toast } from "#/components/ui/toast.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryColor } from "#/lib/category.ts";
import { hiddenGroups } from "#/lib/device-preferences.ts";
import { topCategoryOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { amountInputText, evaluateAmount } from "#/lib/money.ts";
import { dateOf, isoDate } from "#/lib/month.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { accountGroup, type Account } from "#/shared/api/zenmoney/accounts.ts";
import {
  useDeleteTransaction,
  useSaveTransaction,
  useTransaction,
  type Transaction,
} from "#/shared/api/zenmoney/transactions.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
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
          <MagnifyingGlassIcon />
        </EmptyMedia>
        <EmptyTitle>{m.editor_gone_title()}</EmptyTitle>
        <EmptyDescription>{m.editor_gone_description()}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="secondary" onClick={onClose}>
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
  const hidden = useSelector(hiddenGroups.atom);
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
  useHotkey(shortcuts.close, onClose);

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

  // A payee the reader types that is not in the list is offered as a new one, first.
  const [payeeQuery, setPayeeQuery] = useState("");
  const payeeItems = useMemo(() => {
    const values = payees.map((p) => p.value);
    const typed = payeeQuery.trim();
    const known = payees.some(
      (p) => p.label.toLocaleLowerCase(locale) === typed.toLocaleLowerCase(locale),
    );
    return typed && !known ? [payeeValue.text(typed), ...values] : values;
  }, [payees, payeeQuery, locale]);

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
          tone={after.units < 0 && !hidden.includes(accountGroup(account)) ? "negative" : "muted"}
          size="label"
          // an account balance, stated outright: dots when its panel group is hidden
          hidden={hidden.includes(accountGroup(account))}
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
      <div className="flex items-center gap-2 px-6 pt-5 pb-3">
        <form.Field name="kind">
          {(field) => (
            <Tabs
              value={field.state.value}
              onValueChange={(next: EditorKind) => field.handleChange(next)}
            >
              <TabsList aria-label={m.editor_kind()}>
                {EDITOR_KINDS.map((option) => (
                  <TabsTrigger key={option} value={option}>
                    {kindLabel[option]()}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
        </form.Field>
        <span className="flex-1" />
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="quiet"
                size="icon-sm"
                aria-label={m.close()}
                onClick={onClose}
              />
            }
          >
            <XIcon />
          </TooltipTrigger>
          <TooltipContent>{m.close()}</TooltipContent>
        </Tooltip>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-3">
        <FieldGroup className="gap-5">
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
                      items={categories.map((c) => c.value)}
                      itemToStringLabel={(value: string) => labelOf(categories, value)}
                      value={field.state.value || null}
                      onValueChange={(next: string | null) => field.handleChange(next ?? "")}
                    >
                      <ComboboxInput
                        id="editor-category"
                        placeholder={m.editor_category_placeholder()}
                        showClear={Boolean(field.state.value)}
                        className="w-full"
                      >
                        {/* the chosen category's chip, as the open list shows it */}
                        <CategoryAddon id={field.state.value} ledger={ledger} />
                      </ComboboxInput>
                      <ComboboxContent>
                        <ComboboxEmpty>{m.editor_category_empty()}</ComboboxEmpty>
                        <ComboboxList>
                          {(value: string) => {
                            const tag = ledger.tagsById.get(value);
                            return (
                              <ComboboxItem key={value} value={value}>
                                {tag && <CategoryMark tag={tag} ledger={ledger} />}
                                {labelOf(categories, value)}
                              </ComboboxItem>
                            );
                          }}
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
                  items={payeeItems}
                  itemToStringLabel={(value: string) => labelOf(payees, value)}
                  value={field.state.value || null}
                  onValueChange={(next: string | null) => field.handleChange(next ?? "")}
                  onInputValueChange={setPayeeQuery}
                >
                  <ComboboxInput
                    id="editor-payee"
                    placeholder={m.editor_payee_placeholder()}
                    showClear={Boolean(field.state.value)}
                    className="w-full"
                  />
                  <ComboboxContent>
                    <ComboboxEmpty>{m.editor_payee_empty()}</ComboboxEmpty>
                    <ComboboxList>
                      {(value: string) => (
                        <ComboboxItem key={value} value={value}>
                          {payees.some((p) => p.value === value)
                            ? labelOf(payees, value)
                            : m.editor_payee_new({ name: labelOf(payees, value) })}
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
                  value={dateOf(field.state.value)}
                  onValueChange={(date) => field.handleChange(isoDate(date))}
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

      <div className="flex flex-wrap items-center gap-2 px-6 pt-3 pb-5">
        {original && (
          <>
            <AlertDialog>
              <AlertDialogTrigger render={<Button type="button" variant="destructive" />}>
                <TrashIcon data-icon="inline-start" />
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
              onClick={() =>
                void navigate({ search: (prev) => ({ ...prev, open: "new", copy: original.id }) })
              }
            >
              <CopyIcon data-icon="inline-start" />
              {m.editor_duplicate()}
            </Button>
          </>
        )}
        <Button type="submit" className="ml-auto" disabled={save.isPending}>
          {save.isPending && <Spinner data-icon="inline-start" />}
          {m.editor_save()}
          <ShortcutKeys keys={caps(shortcuts.save)} />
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
      <Select
        items={accounts.map((account) => ({ value: account.id, label: account.title }))}
        value={value || null}
        onValueChange={(next: string | null) => onChange(next ?? "")}
      >
        <SelectTrigger id={id} aria-invalid={error ? true : undefined} className="w-full">
          {/* the chosen account with its mark, as the open list shows it */}
          <SelectValue>
            {(selected: string | null) => {
              const account = accounts.find((a) => a.id === selected);
              if (!account) return m.editor_account_placeholder();
              return (
                <>
                  <AccountGlyph
                    type={account.type}
                    company={account.company}
                    savings={accountGroup(account) === "savings"}
                    className="-ml-1.5"
                  />
                  <span className="truncate">{account.title}</span>
                </>
              );
            }}
          </SelectValue>
        </SelectTrigger>
        <SelectContent alignItemWithTrigger={false}>
          <SelectGroup>
            {accounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                <AccountGlyph
                  type={account.type}
                  company={account.company}
                  savings={accountGroup(account) === "savings"}
                />
                {account.title}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {error ? <FieldError>{error}</FieldError> : hint}
    </Field>
  );
}

/** A category's 32px chip in its colour, in the category field and its list. */
function CategoryMark({ tag, ledger }: { tag: Tag; ledger: Ledger }) {
  return (
    <IconChip size="sm" color={categoryColor(tag, ledger.tagsById)}>
      <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
    </IconChip>
  );
}

/** The chosen category's chip at the start of the category field, or nothing before a choice. */
function CategoryAddon({ id, ledger }: { id: string; ledger: Ledger }) {
  const tag = ledger.tagsById.get(id);
  if (!tag) return null;
  return (
    <InputGroupAddon className="pl-1">
      <CategoryMark tag={tag} ledger={ledger} />
    </InputGroupAddon>
  );
}

interface Option {
  value: string;
  label: string;
}

/** An option's label; a payee typed by hand (`payee:<text>`) is its own text. */
const labelOf = (options: readonly Option[], value: string) =>
  options.find((option) => option.value === value)?.label ??
  (value.startsWith("payee:") ? value.slice("payee:".length) : "");
