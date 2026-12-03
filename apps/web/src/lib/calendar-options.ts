import { enGB } from "react-day-picker/locale/en-GB";
import { ru } from "react-day-picker/locale/ru";

import { formatMonthOfDate } from "./format-date";

// Apart from format-date: the calendar's locale data (date-fns) loads only with a date picker.

/**
 * What the date picker's calendar needs for the reader's language: its own locale data (month
 * and weekday names, and the week starting on Monday, as it does in both languages) and the
 * month heading written as `formatMonth` writes it. The picker's `locale` string only reaches
 * its field labels.
 */
export const calendarOptions = (locale: string) => ({
  locale: locale === "ru" ? ru : enGB,
  formatters: { formatCaption: (date: Date) => formatMonthOfDate(date, locale) },
});
