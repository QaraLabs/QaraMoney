import { useSelector } from "@tanstack/react-store";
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
} from "#/components/ui/combobox.tsx";
import type { Ledger } from "#/hooks/use-ledger.ts";
import { categoryColor } from "#/lib/category.ts";
import { topCategoryOf } from "#/lib/ledger.ts";
import { localeAtom } from "#/lib/locale.ts";
import { m } from "#/shared/i18n/messages.js";

/** A searchable category for an expense or income: the ones shown for that direction, `Parent › Child` named. */
export function CategoryCombobox({
  ledger,
  income,
  value,
  onValueChange,
  ...props
}: {
  ledger: Ledger;
  income: boolean;
  /** Tag id, or '' for none. */
  value: string;
  onValueChange: (value: string) => void;
} & Omit<React.ComponentProps<typeof ComboboxInput>, "value" | "onChange">) {
  const locale = useSelector(localeAtom);
  const categories = useMemo(() => {
    const visible = ledger.tags.filter(
      (t) => t.id === value || (!t.archive && (income ? t.showIncome : t.showOutcome)),
    );
    const label = (t: (typeof visible)[number]) => {
      const top = topCategoryOf(t, ledger.tagsById);
      return top.id === t.id ? t.title : `${top.title} › ${t.title}`;
    };
    return new Map(
      visible
        .map((t) => [t.id, label(t)] as const)
        .sort((a, b) => a[1].localeCompare(b[1], locale)),
    );
  }, [ledger, income, value, locale]);

  return (
    <Combobox
      items={[...categories.keys()]}
      itemToStringLabel={(id: string) => categories.get(id) ?? ""}
      value={value || null}
      onValueChange={(next: string | null) => onValueChange(next ?? "")}
    >
      <ComboboxInput
        placeholder={m.editor_category_placeholder()}
        showClear={Boolean(value)}
        className="w-full"
        {...props}
      />
      <ComboboxContent>
        <ComboboxEmpty>{m.editor_category_empty()}</ComboboxEmpty>
        <ComboboxList>
          {(id: string) => {
            const tag = ledger.tagsById.get(id);
            return (
              <ComboboxItem key={id} value={id}>
                {tag && (
                  <IconChip size="sm" color={categoryColor(tag, ledger.tagsById)}>
                    <CategoryGlyph tag={tag} tagsById={ledger.tagsById} label={tag.title} />
                  </IconChip>
                )}
                {categories.get(id)}
              </ComboboxItem>
            );
          }}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
