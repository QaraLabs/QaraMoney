import { useForm, useStore } from "@tanstack/react-form";
import { useHotkey } from "@tanstack/react-hotkeys";
import { getRouteApi } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  ArrowsSplitIcon,
  CopyIcon,
  DotsThreeIcon,
  MagnifyingGlassIcon,
  QrCodeIcon,
  ReceiptIcon,
  StorefrontIcon,
  TrashIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useMemo, useState } from "react";

import { AccountGlyph } from "#/components/account-glyph.tsx";
import { DatePicker } from "#/components/date-picker.tsx";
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
} from "#/components/ui/alert-dialog.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from "#/components/ui/combobox.tsx";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "#/components/ui/dropdown-menu.tsx";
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
import { toast } from "#/components/ui/toast.tsx";
import { Textarea } from "#/components/ui/textarea.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { hiddenGroups } from "#/lib/device-preferences.ts";
import { formatDate } from "#/lib/format-date.ts";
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
import { m } from "#/shared/i18n/messages.js";

import {
  balanceAfter,
  crossCurrency,
  EDITOR_KINDS,
  newValues,
  originalCurrency,
  payeeValue,
  suggestedCharged,
  suggestedReceived,
  toDraft,
  transactionFrom,
  valuesOf,
  type EditorKind,
  type EditorProblem,
  type EditorValues,
} from "../-lib/draft.ts";
import { parseReceipt } from "../-lib/receipt.ts";
import { canSplit } from "../-lib/split.ts";
import { AmountInput } from "./amount-input.tsx";
import { CategoryCombobox } from "./category-combobox.tsx";
import { ReceiptScanner } from "./receipt-scanner.tsx";
import { ReceiptDialog, ReceiptItems } from "./receipt-view.tsx";
import { SplitDialog } from "./split-dialog.tsx";

const route = getRouteApi("/(app)/transactions/");

export const kindLabel: Record<EditorKind, () => string> = {
  expense: m.editor_expense,
  income: m.editor_income,
  transfer: m.editor_transfer,
};

export function problemMessage(problem: EditorProblem): string {
  switch (problem) {
    case "amount-invalid":
      return m.editor_problem_amount_invalid();
    case "amount-not-positive":
      return m.editor_problem_amount_not_positive();
    case "currency-mismatch":
      return m.editor_problem_currency_mismatch();
    case "received-missing":
      return m.editor_problem_received_missing();
    case "charged-missing":
      return m.editor_problem_charged_missing();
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
  const [dialog, setDialog] = useState<"delete" | "split" | "receipt" | "scan" | null>(null);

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
  const symbolOf = (instrument: number | undefined) => {
    const info = instrument === undefined ? undefined : ledger.instruments.get(instrument);
    return info?.symbol ?? info?.shortTitle ?? "";
  };
  const amountAccount = ledger.accountsById.get(kind === "transfer" ? values.from : values.account);
  const opCurrency = originalCurrency(values, ledger);
  // the amount is typed in the purchase's currency when it has one, else in the account's
  const amountInstrument = opCurrency ?? amountAccount?.instrument ?? ledger.currency;
  const evaluated = evaluateAmount(values.amount);
  const isExpression = /[+\-*/×÷()]/.test(values.amount.trim().replace(/^[-−]/, ""));
  const cross = crossCurrency(values, ledger);
  const suggested = cross ? suggestedReceived(values, ledger) : null;
  const suggestedCharge = opCurrency !== null ? suggestedCharged(values, ledger) : null;
  const receipt = values.qrCode ? parseReceipt(values.qrCode) : null;
  const splittable = original !== undefined && canSplit(original);
  // a split shares out the saved row, so it is offered for the receipt the row was saved with
  const savedReceipt = original?.qrCode ? parseReceipt(original.qrCode) : null;

  useHotkey(shortcuts.save, () => void form.handleSubmit());
  useHotkey(shortcuts.close, onClose);

  const accountsFor = (forKind: EditorKind) =>
    ledger.accounts.filter((a) => forKind === "transfer" || a.type !== "debt");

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
      <div className="flex items-center gap-1 px-6 pt-5 pb-3 max-sm:px-4">
        <form.Field name="kind">
          {(field) => (
            <Tabs
              value={field.state.value}
              onValueChange={(next: EditorKind) => field.handleChange(next)}
              className="min-w-0 flex-1"
            >
              <TabsList aria-label={m.editor_kind()} className="w-full">
                {EDITOR_KINDS.map((option) => (
                  <TabsTrigger key={option} value={option} className="flex-1">
                    {kindLabel[option]()}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          )}
        </form.Field>
        {original && (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button type="button" variant="quiet" size="icon-sm" aria-label={m.editor_more()} />
              }
            >
              <DotsThreeIcon weight="bold" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {splittable && (
                <DropdownMenuItem onClick={() => setDialog("split")}>
                  <ArrowsSplitIcon />
                  {m.split_action()}
                </DropdownMenuItem>
              )}
              <DropdownMenuItem
                onClick={() =>
                  void navigate({ search: (prev) => ({ ...prev, open: "new", copy: original.id }) })
                }
              >
                <CopyIcon />
                {m.editor_duplicate()}
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onClick={() => setDialog("delete")}>
                <TrashIcon />
                {m.editor_delete()}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        )}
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

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-3 max-sm:px-4">
        <FieldGroup className="gap-4">
          {/* The amount and what it is for, large and centred, as a receipt states its total. */}
          <div className="flex flex-col items-center gap-3 pt-4 pb-2">
            <form.Field name="amount">
              {(field) => {
                const error = field.state.meta.errors.find((e) => typeof e === "string");
                return (
                  <Field data-invalid={error ? true : undefined} className="items-center">
                    <FieldLabel htmlFor="editor-amount" className="sr-only">
                      {m.editor_amount()}
                    </FieldLabel>
                    <AmountInput
                      id="editor-amount"
                      className="justify-center"
                      // the first thing to type when the editor opens
                      autoFocus={!original}
                      currency={symbolOf(amountInstrument)}
                      placeholder="0"
                      value={field.state.value}
                      onChange={(event) => field.handleChange(event.target.value)}
                      onBlur={field.handleBlur}
                      aria-invalid={error ? true : undefined}
                      aria-describedby="editor-amount-hint"
                    />
                    {error ? (
                      <FieldError className="text-center">{error}</FieldError>
                    ) : (
                      <FieldDescription id="editor-amount-hint" className="text-center">
                        {isExpression && evaluated !== null ? (
                          <>
                            ={" "}
                            <Amount
                              value={{ units: evaluated, instrument: amountInstrument }}
                              currency={ledger.currencyOf(amountInstrument)}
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

            {kind !== "transfer" && (
              <div className="flex w-full max-w-80 items-center gap-2">
                <form.Field name="category">
                  {(field) => (
                    <Field className="min-w-0 flex-1">
                      <FieldLabel htmlFor="editor-category" className="sr-only">
                        {m.editor_category()}
                      </FieldLabel>
                      <CategoryCombobox
                        id="editor-category"
                        ledger={ledger}
                        income={kind === "income"}
                        value={field.state.value}
                        onValueChange={field.handleChange}
                      />
                    </Field>
                  )}
                </form.Field>
                <form.Field name="currency">
                  {(field) => (
                    <CurrencyPicker
                      ledger={ledger}
                      account={amountAccount?.instrument}
                      value={opCurrency}
                      onValueChange={(instrument) =>
                        field.handleChange(
                          instrument === amountAccount?.instrument ? "" : String(instrument),
                        )
                      }
                    />
                  )}
                </form.Field>
              </div>
            )}
          </div>

          {kind !== "transfer" && opCurrency !== null && amountAccount && (
            <form.Field name="charged">
              {(field) => {
                const error = field.state.meta.errors.find((e) => typeof e === "string");
                const short = ledger.currencyOf(amountAccount.instrument).shortTitle;
                return (
                  <Field data-invalid={error ? true : undefined}>
                    <FieldLabel htmlFor="editor-charged">
                      {kind === "income"
                        ? m.editor_charged_income({ currency: short })
                        : m.editor_charged_expense({ currency: short })}
                    </FieldLabel>
                    <Input
                      id="editor-charged"
                      inputMode="decimal"
                      autoComplete="off"
                      placeholder={
                        suggestedCharge ? amountInputText(suggestedCharge.units, locale) : undefined
                      }
                      value={field.state.value}
                      onChange={(event) => field.handleChange(event.target.value)}
                      onBlur={field.handleBlur}
                      aria-invalid={error ? true : undefined}
                    />
                    {error ? (
                      <FieldError>{error}</FieldError>
                    ) : (
                      <FieldDescription>{m.editor_charged_hint()}</FieldDescription>
                    )}
                  </Field>
                );
              }}
            </form.Field>
          )}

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
                    const to = ledger.accountsById.get(values.to);
                    return (
                      <Field data-invalid={error ? true : undefined}>
                        <FieldLabel htmlFor="editor-received">
                          {m.editor_received({
                            currency: to ? ledger.currencyOf(to.instrument).shortTitle : "",
                          })}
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
          )}

          <form.Field name="date">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="editor-date" className="sr-only">
                  {m.editor_date()}
                </FieldLabel>
                <DatePicker
                  id="editor-date"
                  value={dateOf(field.state.value)}
                  onValueChange={(date) => field.handleChange(isoDate(date))}
                />
              </Field>
            )}
          </form.Field>

          <form.Field name="payee">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="editor-payee" className="sr-only">
                  {m.editor_payee()}
                </FieldLabel>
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
                  >
                    <InputGroupAddon>
                      <StorefrontIcon />
                    </InputGroupAddon>
                  </ComboboxInput>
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

          <form.Field name="comment">
            {(field) => (
              <Field>
                <FieldLabel htmlFor="editor-comment" className="sr-only">
                  {m.editor_comment()}
                </FieldLabel>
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

          {receipt ? (
            <div className="flex flex-col gap-2 rounded-2xl bg-muted p-4">
              <div className="flex items-center gap-3">
                <ReceiptIcon className="size-5 shrink-0 text-muted-foreground" />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="type-body text-foreground">{m.receipt_title()}</span>
                  <span className="type-label text-muted-foreground">
                    {[receipt.date && formatDate(receipt.date, locale), receipt.time]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </div>
                <form.Field name="qrCode">
                  {(field) => (
                    <Button
                      type="button"
                      variant="quiet"
                      size="icon-sm"
                      aria-label={m.receipt_remove()}
                      onClick={() => field.handleChange("")}
                    >
                      <XIcon />
                    </Button>
                  )}
                </form.Field>
              </div>
              <ReceiptItems code={receipt.code} ledger={ledger} instrument={amountInstrument} />
              <div className="flex flex-wrap gap-2">
                {receipt.url && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setDialog("receipt")}
                  >
                    <ReceiptIcon data-icon="inline-start" />
                    {m.receipt_open()}
                  </Button>
                )}
                {splittable && savedReceipt?.code === receipt.code && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setDialog("split")}
                  >
                    <ArrowsSplitIcon data-icon="inline-start" />
                    {m.split_action()}
                  </Button>
                )}
              </div>
            </div>
          ) : (
            kind !== "transfer" && (
              <Button
                type="button"
                variant="secondary"
                className="self-start"
                onClick={() => setDialog("scan")}
              >
                <QrCodeIcon data-icon="inline-start" />
                {m.receipt_scan()}
              </Button>
            )
          )}
        </FieldGroup>
      </div>

      <div className="px-6 pt-3 pb-5 max-sm:px-4 max-sm:pb-[max(1rem,env(safe-area-inset-bottom))]">
        <Button type="submit" className="w-full" disabled={save.isPending}>
          {save.isPending && <Spinner data-icon="inline-start" />}
          {m.editor_save()}
          <ShortcutKeys keys={caps(shortcuts.save)} />
        </Button>
      </div>

      {original && (
        <>
          <AlertDialog
            open={dialog === "delete"}
            onOpenChange={(next) => setDialog(next ? "delete" : null)}
          >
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
          {splittable && (
            <SplitDialog
              ledger={ledger}
              transaction={original}
              receipt={savedReceipt}
              open={dialog === "split"}
              onOpenChange={(next) => setDialog(next ? "split" : null)}
              onDone={onClose}
            />
          )}
        </>
      )}
      {receipt && (
        <ReceiptDialog
          receipt={receipt}
          open={dialog === "receipt"}
          onOpenChange={(next) => setDialog(next ? "receipt" : null)}
        />
      )}
      <ReceiptScanner
        open={dialog === "scan"}
        onOpenChange={(next) => setDialog(next ? "scan" : null)}
        onScan={(scanned) => {
          // the receipt states what was paid and when; the reader can still change both
          form.setFieldValue("qrCode", scanned.code);
          if (scanned.total !== null)
            form.setFieldValue("amount", amountInputText(scanned.total, locale));
          if (scanned.date !== null) form.setFieldValue("date", scanned.date);
          setDialog(null);
        }}
      />
    </form>
  );
}

/**
 * The currency an expense or income was in: the account's own unless it was paid in another,
 * such as $100 on a tenge card. Searchable, since ZenMoney knows every currency; the account's
 * comes first, then those of the reader's accounts.
 */
function CurrencyPicker({
  ledger,
  account,
  value,
  onValueChange,
}: {
  ledger: Ledger;
  account: number | undefined;
  /** Another currency than the account's, or null for the account's own. */
  value: number | null;
  onValueChange: (instrument: number) => void;
}) {
  const locale = useSelector(localeAtom);
  const items = useMemo(() => {
    const used = new Set(ledger.accounts.map((a) => a.instrument));
    const rank = (id: number) => (id === account ? 0 : used.has(id) ? 1 : 2);
    return [...ledger.instruments.values()]
      .sort((a, b) => rank(a.id) - rank(b.id) || a.shortTitle.localeCompare(b.shortTitle, locale))
      .map((i) => i.id);
  }, [ledger, account, locale]);
  const selected = value ?? account ?? null;
  const short = (id: number) => ledger.instruments.get(id)?.shortTitle ?? "";

  return (
    <Combobox
      items={items}
      itemToStringLabel={(id: number) => `${short(id)} ${ledger.instruments.get(id)?.title ?? ""}`}
      value={selected}
      onValueChange={(next: number | null) => next !== null && onValueChange(next)}
    >
      <ComboboxTrigger
        render={<Button type="button" variant="outline" aria-label={m.editor_currency()} />}
      >
        {selected === null ? "" : short(selected)}
      </ComboboxTrigger>
      <ComboboxContent align="end" className="w-72">
        <ComboboxInput showTrigger={false} placeholder={m.editor_currency()} />
        <ComboboxEmpty>{m.editor_currency_empty()}</ComboboxEmpty>
        <ComboboxList>
          {(id: number) => (
            <ComboboxItem key={id} value={id}>
              <span className="w-12 shrink-0 font-medium">{short(id)}</span>
              <span className="truncate text-muted-foreground">
                {ledger.instruments.get(id)?.title}
              </span>
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}

export function AccountField({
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
          <SelectValue placeholder={m.editor_account_placeholder()} />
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

interface Option {
  value: string;
  label: string;
}

/** An option's label; a payee typed by hand (`payee:<text>`) is its own text. */
const labelOf = (options: readonly Option[], value: string) =>
  options.find((option) => option.value === value)?.label ??
  (value.startsWith("payee:") ? value.slice("payee:".length) : "");
