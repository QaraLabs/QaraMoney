import { useSelector } from "@tanstack/react-store";

import { changeLocale, localeAtom } from "#/lib/locale.ts";
import { m } from "#/shared/i18n/messages.js";
import { isLocale, locales } from "#/shared/i18n/runtime.js";

export function LanguageSwitcher() {
  const locale = useSelector(localeAtom);

  return (
    <label className="inline-flex items-center gap-2 text-sm">
      {m.language_label()}
      <select
        className="rounded-md border border-input bg-background px-2 py-1"
        value={locale}
        onChange={(event) => {
          const next = event.target.value;
          if (isLocale(next)) changeLocale(next);
        }}
      >
        {locales.map((option) => (
          // Each language is named in itself, so a reader can find theirs in any locale.
          <option key={option} value={option} lang={option}>
            {m.language_name({}, { locale: option })}
          </option>
        ))}
      </select>
    </label>
  );
}
