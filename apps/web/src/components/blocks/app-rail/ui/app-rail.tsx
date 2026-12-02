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
import { useMediaQuery } from "#/hooks/use-media-query.ts";
import { shortcuts, useShortcutCaps } from "#/lib/shortcuts.ts";
import { m } from "#/shared/i18n/messages.js";

// The rail (DESIGN.md, Layout): the mark, the screens that exist, and at the bottom the accounts
// panel, the command menu, sync and settings. Icons with tooltips that name the shortcut; the
// active screen sits on the raised surface. Moving between screens keeps the selected account
// and month.
//
// On a phone (below `sm`) the same items are a bar along the bottom of the screen, in thumb
// reach: the screens, the accounts sheet, sync and settings. The mark and the command menu stay
// off it, since a phone has no keyboard to drive the menu and the screen title names the place.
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
  const side = useMediaQuery("(min-width: 640px)") ? "right" : "top";

  return (
    <nav
      aria-label={m.rail_label()}
      className="flex shrink-0 items-center max-sm:order-last max-sm:h-14 max-sm:justify-around max-sm:px-2 sm:w-rail sm:flex-col sm:gap-1 sm:pb-3"
    >
      <RailMark />
      <TooltipGroup>
        <Tooltip content={m.nav_overview()} shortcut={caps(shortcuts.overview)} side={side}>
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
        <Tooltip content={m.nav_transactions()} shortcut={caps(shortcuts.transactions)} side={side}>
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
        <span className="flex-1 max-sm:hidden" />
        <Tooltip
          content={panelOpen ? m.rail_hide_accounts() : m.rail_show_accounts()}
          shortcut={caps(shortcuts.togglePanel)}
          side={side}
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
        <Tooltip content={m.palette_title()} shortcut={caps(shortcuts.palette)} side={side}>
          <Button
            variant="ghost"
            size="icon"
            aria-label={m.palette_title()}
            className="max-sm:hidden"
            onClick={onOpenPalette}
          >
            <CommandIcon />
          </Button>
        </Tooltip>
        <SyncButton side={side} />
        <Tooltip content={m.nav_settings()} shortcut={caps(shortcuts.settings)} side={side}>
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

// The mark at the top of the rail, centred in the rail's width and level with the main zone's
// first line. Shared with the shell's loading frame, so the mark stays put when the session opens.
export function RailMark() {
  return (
    <div className="flex h-16 items-center max-sm:hidden">
      <Logo className="h-4.5" aria-label={m.app_name()} />
    </div>
  );
}
