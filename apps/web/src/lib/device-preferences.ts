import { createAtom } from "@tanstack/react-store";
import { z } from "zod";

import { CURRENCY_FORMATS } from "#/lib/money.ts";

// Choices that belong to this device, not to the ZenMoney account: kept in localStorage, read once at start, and
// published as atoms React subscribes to. Storage can be blocked (private modes, site settings); the choice then
// lasts for this visit only.

const PREFIX = "qaramoney-";

function persistedAtom<T>(key: string, schema: z.ZodType<T>, fallback: T) {
  let initial = fallback;
  if (typeof window !== "undefined") {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      const parsed = raw === null ? null : schema.safeParse(JSON.parse(raw));
      if (parsed?.success) initial = parsed.data;
    } catch {
      // unreadable or blocked: keep the fallback
    }
  }
  const atom = createAtom<T>(initial);
  const set = (value: T) => {
    atom.set(value);
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      // not remembered, but applied for this visit
    }
  };
  return { atom, set };
}

/** Savings balances drawn as dots everywhere (DESIGN.md, Hiding savings). */
export const hideSavings = persistedAtom("hide-savings", z.boolean(), false);

/**
 * The accounts the Savings screen counts, by id; null for the default set (`defaultSavingsIds`:
 * accounts marked as savings, and deposits), so a new savings account joins without a visit here.
 */
export const savingsSet = persistedAtom("savings-set", z.array(z.string()).nullable(), null);

/** The accounts panel folded away on wide screens. */
export const panelCollapsed = persistedAtom("panel-collapsed", z.boolean(), false);

/** Account groups whose rows are folded in the panel. */
export const collapsedGroups = persistedAtom("collapsed-groups", z.array(z.string()), []);

/** Account groups whose archived accounts are shown in the panel ("More accounts"). */
export const archivedShown = persistedAtom("archived-shown", z.array(z.string()), []);

/** Single-key shortcuts (N, /, J, K, G then O) on or off, so they can be turned off (WCAG 2.1.4). */
export const characterKeyShortcuts = persistedAtom("character-key-shortcuts", z.boolean(), true);

/** How amounts are written (Settings, Currency format): automatic by language, or a fixed format. */
export const currencyFormat = persistedAtom("currency-format", z.enum(CURRENCY_FORMATS), "auto");
