import { describe, expect, it } from "vite-plus/test";

import { formatAgo, formatDay, formatMonth } from "./format-date";
import { monthSchema } from "./month";

const now = new Date(2026, 11, 2, 15);

describe("dates in the reader's language", () => {
  it("names months, capitalised", () => {
    expect(formatMonth(monthSchema.parse("2026-12"), "en")).toBe("December 2026");
    expect(formatMonth(monthSchema.parse("2026-12"), "ru")).toMatch(/^Декабрь 2026/);
  });

  it("heads days relative to today, day first", () => {
    expect(formatDay("2026-12-02", "en", now)).toBe("Today, 2 December");
    expect(formatDay("2026-12-01", "en", now)).toBe("Yesterday, 1 December");
    expect(formatDay("2026-11-30", "en", now)).toBe("Monday, 30 November");
    expect(formatDay("2026-12-02", "ru", now)).toBe("Сегодня, 2 декабря");
    expect(formatDay("2025-11-30", "en", now)).toBe("Sunday, 30 November 2025");
  });

  it("says how long ago a sync was", () => {
    const at = now.getTime();
    expect(formatAgo(at - 10_000, "en", at)).toBe("now");
    expect(formatAgo(at - 3 * 60_000, "en", at)).toBe("3 minutes ago");
    expect(formatAgo(at - 3 * 60_000, "ru", at)).toBe("3 минуты назад");
  });
});
