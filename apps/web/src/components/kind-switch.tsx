import { useHotkey } from "@tanstack/react-hotkeys";

import { SegmentedControl } from "#/components/segmented-control.tsx";
import { ShortcutKeys } from "#/components/shortcut-keys.tsx";
import { ToggleGroupItem } from "#/components/ui/toggle-group.tsx";
import { Tooltip, TooltipContent, TooltipTrigger } from "#/components/ui/tooltip.tsx";
import type { BreakdownKind } from "#/lib/breakdown.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// Expenses or income (DESIGN.md, Breakdown and Plans): the side a page shows, in its header. Each
// side has its own key, `E` and `I`, named in the segment's tooltip, so a press always lands on
// the side it names whichever one is showing.

const KINDS = ["expense", "income"] as const;

function KindSwitch({
  kind,
  onKindChange,
  className,
}: {
  kind: BreakdownKind;
  onKindChange: (kind: BreakdownKind) => void;
  className?: string;
}) {
  const caps = useShortcutCaps();
  useHotkey(shortcuts.showExpenses, () => onKindChange("expense"));
  useHotkey(shortcuts.showIncome, () => onKindChange("income"));
  return (
    <SegmentedControl
      aria-label={m.analytics_kind()}
      values={KINDS}
      value={kind}
      onValueChange={onKindChange}
      className={className}
    >
      <Tooltip>
        <TooltipTrigger render={<ToggleGroupItem value="expense" />}>
          {m.overview_expenses()}
        </TooltipTrigger>
        <TooltipContent>
          {m.overview_expenses()}
          <ShortcutKeys keys={caps(shortcuts.showExpenses)} />
        </TooltipContent>
      </Tooltip>
      <Tooltip>
        <TooltipTrigger render={<ToggleGroupItem value="income" />}>
          {m.overview_income()}
        </TooltipTrigger>
        <TooltipContent>
          {m.overview_income()}
          <ShortcutKeys keys={caps(shortcuts.showIncome)} />
        </TooltipContent>
      </Tooltip>
    </SegmentedControl>
  );
}

export { KindSwitch };
