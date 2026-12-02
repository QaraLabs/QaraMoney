import { Link, useMatchRoute, useSearch } from "@tanstack/react-router";
import {
  ArrowLeftRightIcon,
  CommandIcon,
  LayoutGridIcon,
  PanelLeftIcon,
  SettingsIcon,
} from "lucide-react";

import { Logo } from "#/components/logo.tsx";
import { Button } from "#/components/ui/button.tsx";
import { Tooltip, TooltipGroup } from "#/components/ui/tooltip.tsx";
import { SyncButton } from "#/features/sync-status/index.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// The rail (DESIGN.md, Layout): the mark, the screens that exist, and at the bottom the accounts
// panel, the command menu, sync and settings. Icons with tooltips that name the shortcut; the
// active screen sits on the raised surface. Moving between screens keeps the selected account
// and month.
export function AppRail({
  panelOpen,
  onTogglePanel,
  onOpenPalette,
}: {
  panelOpen: boolean;
  onTogglePanel: () => void;
  onOpenPalette: () => void;
}) {
  const caps = useShortcutCaps();
  const matchRoute = useMatchRoute();
  const { account, month } = useSearch({ strict: false });
  const keep = { account, month: month === "all" ? undefined : month };

  return (
    <nav
      aria-label={m.rail_label()}
      className="flex w-rail shrink-0 flex-col items-center gap-1 py-3"
    >
      <Logo className="mb-4 h-4" aria-label={m.app_name()} />
      <TooltipGroup>
        <Tooltip content={m.nav_overview()} shortcut={caps(shortcuts.overview)} side="right">
          <Button
            variant="ghost"
            size="icon"
            aria-label={m.nav_overview()}
            active={Boolean(matchRoute({ to: "/overview" }))}
            render={<Link to="/overview" search={keep} />}
          >
            <LayoutGridIcon />
          </Button>
        </Tooltip>
        <Tooltip
          content={m.nav_transactions()}
          shortcut={caps(shortcuts.transactions)}
          side="right"
        >
          <Button
            variant="ghost"
            size="icon"
            aria-label={m.nav_transactions()}
            active={Boolean(matchRoute({ to: "/transactions" }))}
            render={<Link to="/transactions" search={{ account, month }} />}
          >
            <ArrowLeftRightIcon />
          </Button>
        </Tooltip>
        <span className="flex-1" />
        <Tooltip
          content={panelOpen ? m.rail_hide_accounts() : m.rail_show_accounts()}
          shortcut={caps(shortcuts.togglePanel)}
          side="right"
        >
          <Button
            variant="ghost"
            size="icon"
            aria-label={panelOpen ? m.rail_hide_accounts() : m.rail_show_accounts()}
            aria-pressed={panelOpen}
            onClick={onTogglePanel}
          >
            <PanelLeftIcon />
          </Button>
        </Tooltip>
        <Tooltip content={m.palette_title()} shortcut={caps(shortcuts.palette)} side="right">
          <Button
            variant="ghost"
            size="icon"
            aria-label={m.palette_title()}
            onClick={onOpenPalette}
          >
            <CommandIcon />
          </Button>
        </Tooltip>
        <SyncButton />
        <Tooltip content={m.nav_settings()} shortcut={caps(shortcuts.settings)} side="right">
          <Button
            variant="ghost"
            size="icon"
            aria-label={m.nav_settings()}
            active={Boolean(matchRoute({ to: "/settings" }))}
            render={<Link to="/settings" search={{ account }} />}
          >
            <SettingsIcon />
          </Button>
        </Tooltip>
      </TooltipGroup>
    </nav>
  );
}
