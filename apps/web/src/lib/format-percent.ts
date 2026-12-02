/**
 * A ratio as a whole percent in the reader's language: 0.25 → "25%", "25 %". A negative ratio
 * takes the typographic minus (U+2212) that every other negative number in the app uses, where
 * `Intl` writes a hyphen.
 */
export function formatPercent(ratio: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 })
    .format(ratio)
    .replace("-", "−");
}

/** A relative change with its sign: 0.04 → "+4%", −0.86 → "−86%" (U+2212), 0 → "0%". */
export function formatChange(ratio: number, locale: string): string {
  const text = formatPercent(Math.abs(ratio), locale);
  const rounded = Math.round(Math.abs(ratio) * 100);
  return rounded === 0 ? text : `${ratio > 0 ? "+" : "−"}${text}`;
}
