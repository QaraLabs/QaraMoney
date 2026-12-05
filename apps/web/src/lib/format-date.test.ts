import { describe, expect, it } from "vite-plus/test";

import { calendarOptions } from "./calendar-options";
import {
  formatAgo,
  formatDay,
  formatMonth,
  formatComparedDays,
  formatComparedMonth,
  formatMonthInText,
  formatShortDate,
} from "./format-date";
import { monthSchema } from "./month";

const now = new Date(2026, 11, 2, 15);

describe("dates in the reader's language", () => {
  it("names months, capitalised", () => {
    expect(formatMonth(monthSchema.parse("2026-12"), "en")).toBe("December 2026");
    expect(formatMonth(monthSchema.parse("2026-12"), "ru")).toMatch(/^Декабрь 2026/);
  });

  it("writes a month inside a sentence in the language's own case", () => {
    expect(formatMonthInText(monthSchema.parse("2026-12"), "en")).toBe("December 2026");
    expect(formatMonthInText(monthSchema.parse("2026-12"), "ru")).toMatch(/^декабрь 2026/);
  });

  it("gives the calendar the reader's language and a Monday-first week", () => {
    for (const locale of ["en", "ru"]) {
      expect(calendarOptions(locale).locale.options?.weekStartsOn).toBe(1);
    }
    expect(calendarOptions("ru").formatters.formatCaption(new Date(2026, 11, 1))).toMatch(
      /^Декабрь 2026/,
    );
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

describe("compared month", () => {
  it("names the month as it reads after a preposition", () => {
    const nov = monthSchema.parse("2026-11");
    expect(formatComparedMonth(nov, "en")).toBe("November");
    expect(formatComparedMonth(nov, "ru")).toBe("ноября");
  });

  it("names the same days of a month, across its end too", () => {
    expect(formatComparedDays({ from: "2026-11-01", to: "2026-11-06" }, "ru")).toBe("1–5 ноября");
    expect(formatComparedDays({ from: "2026-11-25", to: "2026-12-03" }, "ru")).toBe(
      "25 ноября – 2 декабря",
    );
    expect(formatComparedDays({ from: "2026-11-01", to: "2026-11-02" }, "en")).toBe("1 November");
  });
});

describe("short date", () => {
  it("drops the year inside the current one", () => {
    expect(formatShortDate("2026-09-06", "en", now)).toBe("6 Sept");
    expect(formatShortDate("2025-09-06", "en", now)).toBe("6 Sept 2025");
  });
});
