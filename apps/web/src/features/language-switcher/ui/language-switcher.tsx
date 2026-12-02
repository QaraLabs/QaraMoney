import { useSelector } from "@tanstack/react-store";
import { useId } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Field, FieldTitle } from "#/components/ui/field.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { changeLocale, localeAtom } from "#/lib/locale.ts";
import { m } from "#/shared/i18n/messages.js";
import { locales } from "#/shared/i18n/runtime.js";

export function LanguageSwitcher({ className }: { className?: string }) {
  const locale = useSelector(localeAtom);
  const titleId = useId();

  return (
    <Field orientation="horizontal" className={className}>
      <FieldTitle id={titleId}>{m.language_label()}</FieldTitle>
      <SegmentedControl
        aria-labelledby={titleId}
        value={locale}
        values={locales}
        onValueChange={changeLocale}
      >
        {locales.map((option) => (
          // Each language is named in itself, so a reader can find theirs in any locale.
          <ToggleGroupItem key={option} value={option} lang={option}>
            {m.language_name({}, { locale: option })}
          </ToggleGroupItem>
        ))}
      </SegmentedControl>
    </Field>
  );
}
