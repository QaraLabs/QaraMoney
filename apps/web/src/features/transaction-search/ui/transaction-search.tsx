import {
  ArrowsLeftRightIcon,
  BankIcon,
  CalendarBlankIcon,
  CoinsIcon,
  MagnifyingGlassIcon,
  StorefrontIcon,
  TagIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { useHotkey } from "@tanstack/react-hotkeys";
import { useLayoutEffect, useMemo, useRef, useState } from "react";

import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
} from "#/components/ui/combobox.tsx";
import { InputGroupAddon } from "#/components/ui/input-group.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import {
  applySuggestion,
  FILTER_KEYS,
  suggest,
  tokenAt,
  type FilterKey,
  type Suggestion,
  type TypeValue,
} from "#/lib/transaction-query.ts";
import { m } from "#/shared/i18n/messages.js";

// The transaction search (DESIGN.md, Transaction search): one field that takes free words and
// `key:value` qualifiers, as GitHub's issue search does. The query is the caller's (the `q` search
// param); this field only edits it. While the caret is in a word it offers the qualifiers that
// word could start, the whole list in an empty one, and after `key:` the values of that key from
// the ledger. Picking a qualifier leaves the list open on its values; picking a value ends the
// token and closes it. `/` focuses the field; Esc closes the list, then clears, then leaves.

const KEYS = {
  account: { label: m.search_key_account, Icon: BankIcon },
  category: { label: m.search_key_category, Icon: TagIcon },
  payee: { label: m.search_key_payee, Icon: StorefrontIcon },
  type: { label: m.search_key_type, Icon: ArrowsLeftRightIcon },
  amount: { label: m.search_key_amount, Icon: CoinsIcon },
  date: { label: m.search_key_date, Icon: CalendarBlankIcon },
  show: { label: m.search_key_show, Icon: TrashIcon },
} satisfies Record<FilterKey, unknown>;

const TYPES = {
  expense: m.search_type_expense,
  income: m.search_type_income,
  transfer: m.search_type_transfer,
  debt: m.search_type_debt,
} satisfies Record<TypeValue, () => string>;

const isType = (value: string): value is TypeValue => value in TYPES;

// what each value of a key without free values reads as in the list
const valueLabel = (s: Extract<Suggestion, { kind: "value" }>): string | undefined => {
  if (s.key === "type" && isType(s.value)) return TYPES[s.value]();
  if (s.key === "show" && s.value === "deleted") return m.search_show_deleted();
  return undefined;
};

export function TransactionSearch({
  value,
  onChange,
  ledger,
  keys = FILTER_KEYS,
  className,
}: {
  value: string;
  onChange: (query: string) => void;
  ledger: Ledger;
  /** The keys offered; `show:` only where the list honours it. */
  keys?: readonly FilterKey[];
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [caret, setCaret] = useState(value.length);
  const [open, setOpen] = useState(false);
  // where the caret goes once a picked suggestion is in the field
  const pendingCaret = useRef<number | null>(null);
  const caps = useShortcutCaps();
  const searchCaps = caps(shortcuts.search);
  useHotkey(shortcuts.search, () => inputRef.current?.focus());

  const candidates = useMemo(
    () => ({
      account: ledger.accounts.map((a) => a.title),
      category: ledger.tags.map((t) => t.title),
      payee: ledger.merchants.map((p) => p.title),
    }),
    [ledger],
  );
  const token = tokenAt(value, Math.min(caret, value.length));
  const suggestions = suggest(token, candidates, keys);
  const valueKey = suggestions[0]?.kind === "value" ? suggestions[0].key : undefined;

  useLayoutEffect(() => {
    const input = inputRef.current;
    const at = pendingCaret.current;
    if (!input || at === null || input.value !== value) return;
    pendingCaret.current = null;
    input.setSelectionRange(at, at);
    setCaret(at);
  }, [value]);

  const pick = (suggestion: Suggestion | null) => {
    if (!suggestion) return;
    const next = applySuggestion(value, token, suggestion);
    pendingCaret.current = next.caret;
    onChange(next.query);
    setOpen(suggestion.kind === "key");
  };

  return (
    <search className={className}>
      <Combobox<Suggestion | null>
        items={suggestions}
        filter={null}
        value={null}
        onValueChange={pick}
        inputValue={value}
        // a picked suggestion is applied by `pick`; only typing edits the text directly
        onInputValueChange={(next, details) => {
          // (Base UI also clears the field after a pick, since nothing stays selected)
          if (details.reason !== "input-change") return;
          onChange(next);
          setCaret(inputRef.current?.selectionStart ?? next.length);
          // typing offers again what fits the word, after an Esc too
          setOpen(true);
        }}
        open={open && suggestions.length > 0}
        onOpenChange={(next, details) => {
          // `pick` decides whether the list stays open for the qualifier's values
          if (details.reason !== "item-press") setOpen(next);
        }}
        autoHighlight={valueKey !== undefined}
        itemToStringLabel={(s) => (s === null ? "" : s.kind === "key" ? `${s.key}:` : s.value)}
      >
        <ComboboxInput
          ref={inputRef}
          type="search"
          showTrigger={false}
          className="w-full"
          aria-label={m.tx_search_label()}
          placeholder={m.tx_search_placeholder()}
          autoComplete="off"
          spellCheck={false}
          onSelect={(event) => setCaret(event.currentTarget.selectionStart ?? 0)}
          onKeyDown={(event) => {
            // with the list closed, Escape clears the search first, then leaves it
            if (event.key !== "Escape" || (open && suggestions.length > 0)) return;
            if (value) {
              event.preventDefault();
              onChange("");
            } else event.currentTarget.blur();
          }}
        >
          <InputGroupAddon>
            <MagnifyingGlassIcon />
          </InputGroupAddon>
          {searchCaps && (
            <InputGroupAddon align="inline-end">
              <ShortcutKeys keys={searchCaps} />
            </InputGroupAddon>
          )}
        </ComboboxInput>
        <ComboboxContent className="min-w-64">
          <ComboboxList>
            <ComboboxGroup>
              <ComboboxLabel>
                {valueKey ? KEYS[valueKey].label() : m.search_keys_heading()}
              </ComboboxLabel>
              {suggestions.map((s) => (
                <ComboboxItem
                  key={s.kind === "key" ? s.key : `${s.key}:${s.value}`}
                  value={s}
                  className="pr-3"
                >
                  {s.kind === "key" ? <KeyOption filterKey={s.key} /> : <ValueOption value={s} />}
                </ComboboxItem>
              ))}
            </ComboboxGroup>
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </search>
  );
}

function KeyOption({ filterKey }: { filterKey: FilterKey }) {
  const { label, Icon } = KEYS[filterKey];
  return (
    <>
      <Icon />
      <span className="flex-1 truncate">{label()}</span>
      <span className="text-muted-foreground">{filterKey}:</span>
    </>
  );
}

function ValueOption({ value: s }: { value: Extract<Suggestion, { kind: "value" }> }) {
  const label = valueLabel(s);
  if (label !== undefined) {
    return (
      <>
        <span className="flex-1 truncate">{label}</span>
        <span className="text-muted-foreground">{s.value}</span>
      </>
    );
  }
  return <span className="flex-1 truncate">{s.value}</span>;
}
