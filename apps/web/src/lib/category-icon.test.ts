import { GasPumpIcon } from "@phosphor-icons/react";
import { describe, expect, it } from "vite-plus/test";

import { buildTag, type Tag } from "#/shared/api/zenmoney/tags.ts";

import { categoryGlyph, categoryIconAsset } from "./category-icon";

const tag = (id: string, icon: string | null, parent: string | null = null): Tag => ({
  ...buildTag({ title: id, parent }, { user: 1, id, now: 0 }),
  icon,
});

describe("categoryIconAsset", () => {
  it("finds ZenMoney's artwork by the full icon id", () => {
    expect(categoryIconAsset("3004_taxi")).toMatch(/a3004_taxi.*\.svg/);
    // Two ids share the numeric prefix 3004.
    expect(categoryIconAsset("3004_motorcycle")).toMatch(/a3004_motorcycle.*\.svg/);
  });

  it("has nothing for an unknown id or a category without an icon", () => {
    expect(categoryIconAsset("0000_nothing")).toBeUndefined();
    expect(categoryIconAsset(null)).toBeUndefined();
  });
});

describe("categoryGlyph", () => {
  it("prefers ZenMoney's artwork over our Phosphor reading of the same id", () => {
    const taxi = tag("taxi", "3004_taxi");
    expect(categoryGlyph(taxi, new Map([[taxi.id, taxi]]))).toEqual({
      kind: "asset",
      url: categoryIconAsset("3004_taxi"),
    });
  });

  it("falls back to our Phosphor reading when ZenMoney's artwork lacks the id", () => {
    const fuel = tag("fuel", "3003_gas_station");
    expect(categoryGlyph(fuel, new Map([[fuel.id, fuel]]))).toEqual({
      kind: "icon",
      icon: GasPumpIcon,
    });
  });

  it("uses the parent's icon for a subcategory without its own", () => {
    const parent = tag("car", "3002_cars");
    const child = tag("tyres", null, parent.id);
    const tagsById = new Map([
      [parent.id, parent],
      [child.id, child],
    ]);
    expect(categoryGlyph(child, tagsById)).toEqual({
      kind: "asset",
      url: categoryIconAsset("3002_cars"),
    });
  });

  it("has nothing when neither the category nor its parent has a known icon", () => {
    const other = tag("other", "0000_nothing");
    expect(categoryGlyph(other, new Map([[other.id, other]]))).toBeUndefined();
  });
});
