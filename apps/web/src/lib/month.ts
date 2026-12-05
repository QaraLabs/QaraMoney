import { z } from "zod/mini";

// Calendar months as the URL carries them ('YYYY-MM') and the date ranges they cover. ZenMoney dates are local
// calendar dates ('YYYY-MM-DD') with no time zone, so everything here is string and calendar arithmetic.

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// The months the app goes to. A link or a step past either end lands on that end, so a mistyped
// year in a URL shows an empty month instead of failing on dates the calendar cannot write.
const FIRST_YEAR = 1900;
const LAST_YEAR = 2199;
const FIRST = `${FIRST_YEAR}-01`;
const LAST = `${LAST_YEAR}-12`;

/** 'YYYY-MM', checked and kept within the app's range: every Month value went through this schema. */
export const monthSchema = z
  .pipe(
    z.string().check(z.regex(MONTH)),
    z.transform((month) => (month < FIRST ? FIRST : month > LAST ? LAST : month)),
  )
  .brand<"Month">();
export type Month = z.infer<typeof monthSchema>;

export const isMonth = (value: string): boolean => MONTH.test(value);

const pad = (n: number) => String(n).padStart(2, "0");

/** 'YYYY-MM-DD' of a local date. */
export const isoDate = (date: Date): string =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export const monthOf = (date: string): Month => monthSchema.parse(date.slice(0, 7));

export const currentMonth = (now: Date = new Date()): Month => monthOf(isoDate(now));

export const currentYear = (now: Date = new Date()): number => now.getFullYear();

function parts(month: Month): [number, number] {
  const [year = 0, m = 1] = month.split("-").map(Number);
  return [year, m];
}

/** The month `count` months later (earlier when negative), stopping at the ends of the range. */
export function shiftMonth(month: Month, count: number): Month {
  const [year, m] = parts(month);
  const index = Math.min(
    Math.max(year * 12 + (m - 1) + count, FIRST_YEAR * 12),
    LAST_YEAR * 12 + 11,
  );
  return monthSchema.parse(`${Math.floor(index / 12)}-${pad((index % 12) + 1)}`);
}

/** The dates of a month as a filter takes them: inclusive `from`, exclusive `to`. */
export function monthRange(month: Month): { from: string; to: string } {
  return { from: `${month}-01`, to: `${shiftMonth(month, 1)}-01` };
}

/** A local Date at noon of the first day, for Intl formatting. */
export function monthStart(month: Month): Date {
  const [year, m] = parts(month);
  return new Date(year, m - 1, 1, 12);
}

/** A local Date at noon of a 'YYYY-MM-DD' date, for Intl formatting and date pickers. */
export function dateOf(date: string): Date {
  const [year = 0, m = 1, d = 1] = date.split("-").map(Number);
  return new Date(year, m - 1, d, 12);
}
