import { formatForDisplay } from "@tanstack/react-hotkeys";
import { describe, expect, it } from "vite-plus/test";

import { hideGroupShortcut, shortcutCaps, shortcuts } from "./shortcuts.ts";

describe("shortcuts", () => {
  it("goes to the screens with Option or Alt and the digit keys, in the rail's order", () => {
    expect([
      shortcuts.overview,
      shortcuts.transactions,
      shortcuts.plan,
      shortcuts.breakdown,
      shortcuts.savings,
      shortcuts.trends,
    ]).toEqual([
      "Alt+[Digit1]",
      "Alt+[Digit2]",
      "Alt+[Digit3]",
      "Alt+[Digit4]",
      "Alt+[Digit5]",
      "Alt+[Digit6]",
    ]);
  });

  it("gives every action its own keys, `/` aside", () => {
    // `/` searches Overview, Transactions and Payees and switches the kind on Breakdown and Plan,
    // screens that never show both
    const { switchKind, ...rest } = shortcuts;
    expect(switchKind).toBe(shortcuts.search);
    const all = Object.values(rest);
    expect(new Set(all).size).toBe(all.length);
  });

  it("hides each account group with Shift and a letter, Savings keeping H", () => {
    expect(hideGroupShortcut).toEqual({
      accounts: "Shift+A",
      savings: "Shift+H",
      debts: "Shift+D",
      loans: "Shift+L",
    });
  });

  it("writes one cap per key: symbols on a Mac, names elsewhere", () => {
    const caps = (
      shortcut: (typeof shortcuts)[keyof typeof shortcuts],
      platform: "mac" | "windows" | "linux",
    ) => shortcutCaps(shortcut, formatForDisplay, platform);
    expect(caps(shortcuts.overview, "mac")).toEqual(["⌥", "1"]);
    expect(caps(shortcuts.trends, "windows")).toEqual(["Alt", "6"]);
    expect(caps(shortcuts.save, "mac")).toEqual(["⌘", "↵"]);
    expect(caps(shortcuts.save, "linux")).toEqual(["Ctrl", "Enter"]);
    expect(caps(shortcuts.hideSavings, "windows")).toEqual(["Shift", "H"]);
    expect(caps(shortcuts.hideAccounts, "mac")).toEqual(["⇧", "A"]);
    expect(caps(shortcuts.palette, "mac")).toEqual(["⌘", "K"]);
  });
});
