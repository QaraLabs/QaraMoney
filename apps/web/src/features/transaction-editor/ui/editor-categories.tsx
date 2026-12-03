import { PlusIcon } from "@phosphor-icons/react";
import { useMemo } from "react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import {
  FilterChip,
  FilterChipLabel,
  FilterChipRemove,
  FilterChipTrigger,
} from "#/components/filter-chip.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
  useComboboxFilteredItems,
} from "#/components/ui/combobox.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryColor } from "#/lib/category.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { m } from "#/shared/i18n/messages.js";

import type { CategoryOption } from "../lib/options.ts";

type OptionsById = ReadonlyMap<string, CategoryOption>;

// The categories of an expense or an income, under its amount: a chip for each, with its ZenMoney
// icon, then a button that opens the list to pick one or add another (ZenMoney keeps several on a
// transaction; the first is the category reports count it under). A chip opens the same list to
// swap its category in place, so the first stays first; its cross removes it.
export function EditorCategories({
  ledger,
  options,
  value,
  onValueChange,
}: {
  ledger: Ledger;
  options: readonly CategoryOption[];
  value: readonly string[];
  onValueChange: (value: string[]) => void;
}) {
  const byId = useMemo<OptionsById>(() => new Map(options.map((o) => [o.value, o])), [options]);
  const labelOf = (id: string) => byId.get(id)?.label ?? "";
  const empty = value.length === 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {value.map((id) => {
        const tag = ledger.tagsById.get(id);
        return (
          <FilterChip key={id}>
            <Combobox
              // the chip's own category and the ones not chosen yet
              items={options
                .filter((o) => o.value === id || !value.includes(o.value))
                .map((o) => o.value)}
              itemToStringLabel={labelOf}
              value={id}
              onValueChange={(next: string | null) => {
                if (next) onValueChange(value.map((other) => (other === id ? next : other)));
              }}
            >
              <ComboboxTrigger
                showIcon={false}
                aria-label={m.editor_category_replace({ name: labelOf(id) })}
                render={<FilterChipTrigger />}
              >
                {tag && <CategoryMark tag={tag} ledger={ledger} />}
                <FilterChipLabel>{labelOf(id)}</FilterChipLabel>
              </ComboboxTrigger>
              <CategoryPopup ledger={ledger} byId={byId} />
            </Combobox>
            <FilterChipRemove
              aria-label={m.editor_category_remove({ name: labelOf(id) })}
              onClick={() => onValueChange(value.filter((other) => other !== id))}
            />
          </FilterChip>
        );
      })}
      <Combobox
        multiple
        items={options.map((o) => o.value)}
        itemToStringLabel={labelOf}
        value={[...value]}
        onValueChange={(next: string[]) => onValueChange(next)}
      >
        <ComboboxTrigger
          showIcon={false}
          render={
            <Button
              type="button"
              variant="secondary"
              size={empty ? "default" : "icon"}
              aria-label={empty ? undefined : m.editor_category_add()}
            />
          }
        >
          <PlusIcon data-icon={empty ? "inline-start" : undefined} />
          {empty && m.editor_category()}
        </ComboboxTrigger>
        <CategoryPopup ledger={ledger} byId={byId} />
      </Combobox>
    </div>
  );
}

/** The searchable list a chip or the add button opens, as wide as a row of the editor. */
function CategoryPopup({ ledger, byId }: { ledger: Ledger; byId: OptionsById }) {
  return (
    <ComboboxContent className="w-72">
      <ComboboxInput showTrigger={false} placeholder={m.editor_category_search()} />
      <ComboboxEmpty>{m.editor_category_empty()}</ComboboxEmpty>
      <CategoryList ledger={ledger} byId={byId} />
    </ComboboxContent>
  );
}

// The options as a tree: a subcategory sits indented under its category, by its own name. While a
// search hides the category, the subcategory stands alone under its full "Food › Groceries" label.
function CategoryList({ ledger, byId }: { ledger: Ledger; byId: OptionsById }) {
  const shown = new Set(useComboboxFilteredItems<string>());
  return (
    <ComboboxList>
      {(id: string) => {
        const option = byId.get(id);
        const tag = ledger.tagsById.get(id);
        const nested = option?.parent != null && shown.has(option.parent);
        return (
          <ComboboxItem key={id} value={id} inset={nested}>
            {tag && <CategoryMark tag={tag} ledger={ledger} />}
            {nested ? option.title : option?.label}
          </ComboboxItem>
        );
      }}
    </ComboboxList>
  );
}

/** A category's 32px chip in its colour, in the chips and their list. */
function CategoryMark({ tag, ledger }: { tag: Tag; ledger: Ledger }) {
  return (
    <IconChip size="sm" color={categoryColor(tag, ledger.tagsById)}>
      <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
    </IconChip>
  );
}
