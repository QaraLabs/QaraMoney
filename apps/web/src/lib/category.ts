// Category (ZenMoney tag) display helpers.
import { topCategoryOf } from "./ledger.ts";

import type { Tag } from "#/shared/api/zenmoney/tags.ts";

/**
 * A ZenMoney tag colour as a CSS colour, or undefined when the tag has none. ZenMoney packs the
 * colour into one integer, RGB in the low 24 bits; the top byte (alpha in some clients, often
 * 0xFF, sometimes 0, and negative when a client wrote it as a signed int) is ignored, as ZenMoney
 * and Zerro do, so a category colour is always opaque.
 */
export function tagColor(packed: number | null): string | undefined {
  if (packed === null || !Number.isInteger(packed)) return undefined;
  const rgb = packed & 0xffffff;
  return `rgb(${(rgb >> 16) & 0xff} ${(rgb >> 8) & 0xff} ${rgb & 0xff})`;
}

/** How many `--category-N` colours styles.css defines for categories without their own. */
export const CATEGORY_PALETTE_SIZE = 8;

/**
 * The colour a category is shown in (DESIGN.md, Color): its own ZenMoney colour, else its
 * parent's, else one of the palette tokens picked by the top-level category's id. The pick is
 * stable across sessions and devices, and a subcategory shares its parent's colour.
 */
export function categoryColor(tag: Tag, tagsById: ReadonlyMap<string, Tag>): string {
  const top = topCategoryOf(tag, tagsById);
  return (
    tagColor(tag.color) ?? tagColor(top.color) ?? `var(--category-${paletteIndex(top.id) + 1})`
  );
}

/** A stable 0-based palette slot for an id (FNV-1a). */
export function paletteIndex(id: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    hash ^= id.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0) % CATEGORY_PALETTE_SIZE;
}
