import {
  ArrowDownLeftIcon,
  ArrowsLeftRightIcon,
  HandCoinsIcon,
  PiggyBankIcon,
  ReceiptIcon,
} from "@phosphor-icons/react";

import { IconChip } from "#/components/icon-chip.tsx";
import { categoryColor } from "#/lib/category.ts";
import type { Movement } from "#/lib/ledger.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

import { categoryIcon } from "../lib/category-icon.ts";

// The 40px chip in front of a transaction (DESIGN.md, Color). A category shows its icon (our Phosphor
// reading of ZenMoney's icon id, see category-icon.ts) or else its initial, in the category's
// colour; a transfer, a move into savings and a debt show what they are in their money colour.
export function CategoryChip({
  movement,
  category,
  tagsById,
}: {
  movement: Movement;
  category: Tag | undefined;
  tagsById: ReadonlyMap<string, Tag>;
}) {
  if (movement === "to-savings") {
    return (
      <IconChip tone="savings">
        <PiggyBankIcon />
      </IconChip>
    );
  }
  if (movement === "transfer" || movement === "from-savings") {
    return (
      <IconChip tone="transfer">
        <ArrowsLeftRightIcon />
      </IconChip>
    );
  }
  if (movement === "debt") {
    return (
      <IconChip>
        <HandCoinsIcon />
      </IconChip>
    );
  }
  if (!category) {
    return movement === "income" ? (
      <IconChip tone="income">
        <ArrowDownLeftIcon />
      </IconChip>
    ) : (
      <IconChip>
        <ReceiptIcon />
      </IconChip>
    );
  }
  const Icon = categoryIcon(category, tagsById);
  return (
    <IconChip color={categoryColor(category, tagsById)}>
      {Icon ? (
        <Icon />
      ) : (
        <span className="type-label">{category.title.trim().charAt(0).toLocaleUpperCase()}</span>
      )}
    </IconChip>
  );
}
