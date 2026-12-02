import { useFormatForDisplay } from "@tanstack/react-hotkeys";

import { useTouchPrimary } from "#/hooks/use-touch-primary.tsx";

// The app's keyboard shortcuts in TanStack Hotkeys syntax: each is registered with `useHotkey`
// where its action lives, and the same value is shown next to the action (DESIGN.md,
// Principles 6). A sequence is an array of steps.

export const shortcuts = {
  palette: "Mod+K",
  overview: ["G", "O"],
  transactions: ["G", "T"],
  // G S was already Settings; V for the vault the savings sit in
  savings: ["G", "V"],
  analytics: ["G", "A"],
  settings: ["G", "S"],
  newTransaction: "N",
  search: "/",
  hideSavings: "Shift+H",
  togglePanel: "Mod+B",
  save: "Mod+Enter",
  close: "Escape",
  previousMonth: "[",
  nextMonth: "]",
} as const;

export type Shortcut = (typeof shortcuts)[keyof typeof shortcuts];

/**
 * A shortcut as key caps for this platform, one cap per key: ["⌘", "K"] on a Mac, ["Ctrl", "K"]
 * elsewhere, ["G", "O"] for a sequence. None on a touch-first device (a phone, a tablet without a
 * keyboard), where there is no key to press and the caps would only take room from labels.
 */
export function useShortcutCaps(): (shortcut: Shortcut) => string[] | undefined {
  const format = useFormatForDisplay();
  const touch = useTouchPrimary();
  return (shortcut) => {
    if (touch) return undefined;
    return typeof shortcut === "string"
      ? format(shortcut, { parts: true })
      : format(shortcut, { parts: true }).flat();
  };
}
