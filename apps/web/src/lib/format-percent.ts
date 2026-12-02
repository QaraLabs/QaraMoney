/** A ratio as a whole percent in the reader's language: 0.25 → "25%", "25 %". */
export function formatPercent(ratio: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(
    ratio,
  );
}
