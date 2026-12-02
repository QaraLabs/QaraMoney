import { useSelector } from "@tanstack/react-store";
import { MonitorIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";
import { useId } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Field, FieldTitle } from "#/components/ui/field.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { changeTheme, themeAtom, themePreferences } from "#/lib/theme.ts";
import { m } from "#/shared/i18n/messages.js";

// On a phone the switch takes a full row under its label, and its segments drop their icons so the
// three names fit at 320px in Russian.
export function ThemeSwitcher({ className }: { className?: string }) {
  const theme = useSelector(themeAtom);
  const titleId = useId();

  return (
    <Field orientation="horizontal" className={className}>
      <FieldTitle id={titleId}>{m.theme_label()}</FieldTitle>
      <SegmentedControl
        aria-labelledby={titleId}
        value={theme}
        values={themePreferences}
        onValueChange={changeTheme}
        className="max-sm:w-full"
      >
        <ToggleGroupItem value="system">
          <MonitorIcon data-icon="inline-start" className="max-sm:hidden" />
          {m.theme_system()}
        </ToggleGroupItem>
        <ToggleGroupItem value="dark">
          <MoonIcon data-icon="inline-start" className="max-sm:hidden" />
          {m.theme_dark()}
        </ToggleGroupItem>
        <ToggleGroupItem value="light">
          <SunIcon data-icon="inline-start" className="max-sm:hidden" />
          {m.theme_light()}
        </ToggleGroupItem>
      </SegmentedControl>
    </Field>
  );
}
