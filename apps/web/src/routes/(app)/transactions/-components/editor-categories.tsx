import { PlusIcon } from "@phosphor-icons/react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { FilterChip, FilterChipLabel, FilterChipRemove } from "#/components/filter-chip.tsx";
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
} from "#/components/ui/combobox.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryColor } from "#/lib/category.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";
import { m } from "#/shared/i18n/messages.js";

import type { CategoryOption } from "../-lib/options.ts";

// The categories of an expense or an income, under its amount: a removable chip for each, with its
// ZenMoney icon, then a button that opens the list to pick one or add another (ZenMoney keeps
// several on a transaction; the first is the category reports count it under).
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
  const labelOf = (id: string) => options.find((o) => o.value === id)?.label ?? "";
  const empty = value.length === 0;
  return (
    <div className="flex flex-wrap items-center justify-center gap-2">
      {value.map((id) => {
        const tag = ledger.tagsById.get(id);
        return (
          <FilterChip key={id}>
            {tag && <CategoryMark tag={tag} ledger={ledger} />}
            <FilterChipLabel>{labelOf(id)}</FilterChipLabel>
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
        {/* as wide as a row of the editor, whatever the button it opens from */}
        <ComboboxContent className="w-72">
          <ComboboxInput showTrigger={false} placeholder={m.editor_category_search()} />
          <ComboboxEmpty>{m.editor_category_empty()}</ComboboxEmpty>
          <ComboboxList>
            {(id: string) => {
              const tag = ledger.tagsById.get(id);
              return (
                <ComboboxItem key={id} value={id}>
                  {tag && <CategoryMark tag={tag} ledger={ledger} />}
                  {labelOf(id)}
                </ComboboxItem>
              );
            }}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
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
