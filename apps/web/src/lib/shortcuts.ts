import { formatShortcut, useIsMac } from "#/components/ui/command-menu.tsx";

// The app's keyboard shortcuts in TanStack Hotkeys syntax: each is registered with `useHotkey`
// where its action lives, and the same value is shown next to the action (DESIGN.md,
// Principles 6). A sequence is an array of steps.

export const shortcuts = {
  palette: "Mod+K",
  overview: ["G", "O"],
  transactions: ["G", "T"],
  settings: ["G", "S"],
  newTransaction: "N",
  search: "/",
  hideSavings: "Shift+H",
  togglePanel: "Mod+B",
  save: "Mod+Enter",
  previousMonth: "[",
  nextMonth: "]",
} as const;

type Shortcut = (typeof shortcuts)[keyof typeof shortcuts];

/** A shortcut as the command menu writes it: "Mod+K", or "G O" for a sequence. */
export const shortcutText = (shortcut: Shortcut): string =>
  typeof shortcut === "string" ? shortcut : shortcut.join(" ");

/** A shortcut as key caps for this platform: ["⌘", "K"] on a Mac, ["Ctrl", "K"] elsewhere. */
export function useShortcutCaps(): (shortcut: Shortcut) => string[] {
  const mac = useIsMac();
  return (shortcut) => formatShortcut(shortcutText(shortcut), mac);
}
