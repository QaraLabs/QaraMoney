import { DotsThreeIcon } from "@phosphor-icons/react";
import { cn } from "cn";
import { useMemo } from "react";

import { CategoryGlyph } from "#/components/category-glyph.tsx";
import { IconChip } from "#/components/icon-chip.tsx";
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

/** How many categories sit beside More; a transaction with more than that shows all of its own. */
const TILES = 4;

// The categories of an expense or an income, under its amount: a row of tiles, each a category's
// ZenMoney icon over its name, then More. The chosen ones come first (ZenMoney keeps several on a
// transaction; the first is the category reports count it under), then the likeliest for what has
// been typed (`suggested`, lib/suggest.ts), then the list's own order while there is no history.
// A tile is a toggle: a press picks its category, another drops it. More opens the whole list, to
// find one that is not on a tile or to pick several.
export function EditorCategories({
  ledger,
  options,
  suggested,
  value,
  onValueChange,
}: {
  ledger: Ledger;
  options: readonly CategoryOption[];
  /** Category ids, likeliest first. */
  suggested: readonly string[];
  value: readonly string[];
  onValueChange: (value: string[]) => void;
}) {
  const byId = useMemo<OptionsById>(() => new Map(options.map((o) => [o.value, o])), [options]);
  const labelOf = (id: string) => byId.get(id)?.label ?? "";
  const tiles = [
    ...new Set([
      ...value,
      ...suggested,
      ...options.filter((o) => o.parent === null).map((o) => o.value),
    ]),
  ]
    .filter((id) => byId.has(id))
    .slice(0, Math.max(TILES, value.length));
  return (
    <div className="grid grid-cols-5 gap-1">
      {tiles.map((id) => {
        const tag = ledger.tagsById.get(id);
        const chosen = value.includes(id);
        return (
          <button
            key={id}
            type="button"
            aria-pressed={chosen}
            aria-label={labelOf(id)}
            className={tile({ chosen })}
            onClick={() =>
              onValueChange(chosen ? value.filter((other) => other !== id) : [...value, id])
            }
          >
            {tag && <CategoryMark tag={tag} ledger={ledger} size="default" />}
            <span className="w-full truncate">{byId.get(id)?.title}</span>
          </button>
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
          aria-label={m.editor_category_all()}
          className={tile({ chosen: false })}
        >
          <IconChip>
            <DotsThreeIcon />
          </IconChip>
          <span className="w-full truncate">{m.editor_category_more()}</span>
        </ComboboxTrigger>
        <CategoryPopup ledger={ledger} byId={byId} />
      </Combobox>
    </div>
  );
}

/** A tile: the chip over a one-line name, on the `selected` fill once its category is chosen. */
const tile = ({ chosen }: { chosen: boolean }) =>
  cn(
    "flex min-w-0 flex-col items-center gap-1.5 rounded-2xl px-1 py-2 text-center type-label transition-colors outline-none hover:bg-accent hover:text-foreground",
    chosen ? "bg-selected text-foreground" : "text-muted-foreground",
  );

/** The searchable list More opens, as wide as a row of the editor. */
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

/** A category's chip in its colour: 40px on a tile, 32px in the list. */
function CategoryMark({
  tag,
  ledger,
  size = "sm",
}: {
  tag: Tag;
  ledger: Ledger;
  size?: "default" | "sm";
}) {
  return (
    <IconChip size={size} color={categoryColor(tag, ledger.tagsById)}>
      <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
    </IconChip>
  );
}
