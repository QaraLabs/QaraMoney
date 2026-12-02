import { useSelector } from "@tanstack/react-store";
import { MonitorIcon, MoonIcon, SunIcon } from "@phosphor-icons/react";
import { useId } from "react";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { Field, FieldTitle } from "#/components/ui/field.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { changeTheme, themeAtom, themePreferences } from "#/lib/theme.ts";
import { m } from "#/shared/i18n/messages.js";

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
      >
        <ToggleGroupItem value="system">
          <MonitorIcon data-icon="inline-start" />
          {m.theme_system()}
        </ToggleGroupItem>
        <ToggleGroupItem value="dark">
          <MoonIcon data-icon="inline-start" />
          {m.theme_dark()}
        </ToggleGroupItem>
        <ToggleGroupItem value="light">
          <SunIcon data-icon="inline-start" />
          {m.theme_light()}
        </ToggleGroupItem>
      </SegmentedControl>
    </Field>
  );
}
