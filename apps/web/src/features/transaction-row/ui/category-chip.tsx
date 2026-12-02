import {
  ArrowDownLeftIcon,
  ArrowLeftRightIcon,
  HandCoinsIcon,
  PiggyBankIcon,
  ReceiptIcon,
} from "lucide-react";

import { IconChip } from "#/components/icon-chip.tsx";
import { tagColor } from "#/lib/category.ts";
import { topCategoryOf, type Movement } from "#/lib/ledger.ts";
import type { Tag } from "#/shared/api/zenmoney/tags.ts";

// The 28px chip in front of a transaction (DESIGN.md, Color). A category shows its initial in the
// category's own ZenMoney colour (ZenMoney's icon artwork is not ours to ship); a transfer, a move
// into savings and a debt show what they are in their money colour.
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
        <ArrowLeftRightIcon />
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
  const color = tagColor(category.color) ?? tagColor(topCategoryOf(category, tagsById).color);
  return (
    <IconChip color={color} tone={color ? undefined : "neutral"}>
      <span className="type-label">{category.title.trim().charAt(0).toLocaleUpperCase()}</span>
    </IconChip>
  );
}
