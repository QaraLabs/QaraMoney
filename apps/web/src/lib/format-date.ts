import { enGB } from "react-day-picker/locale/en-GB";
import { ru } from "react-day-picker/locale/ru";

import { dateOf, isoDate, monthStart, type Month } from "./month";

// Dates in the reader's language through Intl. English dates read day first ("Monday, 30 November"), as the
// designs set them, so English formats with the British calendar conventions.

/** The locale dates are written in: day-first British English for English. */
export const dateLocale = (locale: string) => (locale === "en" ? "en-GB" : locale);

const capitalize = (text: string, locale: string) =>
  text.charAt(0).toLocaleUpperCase(locale) + text.slice(1);

/**
 * What the date picker's calendar needs for the reader's language: its own locale data (month
 * and weekday names, and the week starting on Monday, as it does in both languages) and the
 * month heading written as `formatMonth` writes it. The picker's `locale` string only reaches
 * its field labels.
 */
export const calendarOptions = (locale: string) => ({
  locale: locale === "ru" ? ru : enGB,
  formatters: { formatCaption: (date: Date) => capitalize(monthText(date, locale), locale) },
});

const monthText = (date: Date, locale: string) =>
  new Intl.DateTimeFormat(dateLocale(locale), { month: "long", year: "numeric" }).format(date);

/** A month on its own, as a heading or a control: "December 2026", "Декабрь 2026 г.". */
export function formatMonth(month: Month, locale: string): string {
  return capitalize(formatMonthInText(month, locale), locale);
}

/**
 * A month inside a sentence, as the language writes it there: "December 2026", "декабрь 2026 г."
 * ("Последние операции за декабрь 2026 г.").
 */
export function formatMonthInText(month: Month, locale: string): string {
  return monthText(monthStart(month), locale);
}

/**
 * A day heading: "Today, 2 December", "Yesterday, 1 December", "Monday, 30 November", with the year only when it
 * is not this year.
 */
export function formatDay(date: string, locale: string, now: Date = new Date()): string {
  const day = dateOf(date);
  const sameYear = day.getFullYear() === now.getFullYear();
  const dayMonth = new Intl.DateTimeFormat(dateLocale(locale), {
    day: "numeric",
    month: "long",
    ...(sameYear ? {} : { year: "numeric" }),
  }).format(day);
  const today = isoDate(now);
  const yesterday = isoDate(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const relative = new Intl.RelativeTimeFormat(dateLocale(locale), { numeric: "auto" });
  const lead =
    date === today
      ? relative.format(0, "day")
      : date === yesterday
        ? relative.format(-1, "day")
        : new Intl.DateTimeFormat(dateLocale(locale), { weekday: "long" }).format(day);
  return `${capitalize(lead, locale)}, ${dayMonth}`;
}

/** "2 December 2026": a rate date (unix seconds) or a calendar date. */
export function formatDate(value: number | string, locale: string): string {
  const date = typeof value === "number" ? new Date(value * 1000) : dateOf(value);
  return new Intl.DateTimeFormat(dateLocale(locale), {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
}

/** "now", "3 minutes ago", "2 hours ago", "yesterday" for a moment in ms. */
export function formatAgo(at: number, locale: string, now: number = Date.now()): string {
  const seconds = Math.round((at - now) / 1000);
  const relative = new Intl.RelativeTimeFormat(dateLocale(locale), { numeric: "auto" });
  if (Math.abs(seconds) < 60) return relative.format(0, "second");
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return relative.format(minutes, "minute");
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, "hour");
  return relative.format(Math.round(hours / 24), "day");
}

/**
 * A month named after a preposition, as the language needs it there: "November" in "vs November",
 * "ноября" in "против ноября" (the genitive, which Intl writes in a day-and-month date).
 */
export function formatComparedMonth(month: Month, locale: string): string {
  const date = monthStart(month);
  if (locale !== "ru")
    return new Intl.DateTimeFormat(dateLocale(locale), { month: "long" }).format(date);
  return new Intl.DateTimeFormat("ru", { day: "numeric", month: "long" })
    .format(date)
    .replace(/[\d\s]+/g, "");
}

/** "6 Sept", or "6 Sept 2025" outside this year: a date in a crowded row. */
export function formatShortDate(date: string, locale: string, now: Date = new Date()): string {
  const day = dateOf(date);
  return new Intl.DateTimeFormat(dateLocale(locale), {
    day: "numeric",
    month: "short",
    ...(day.getFullYear() === now.getFullYear() ? {} : { year: "numeric" }),
  }).format(day);
}
