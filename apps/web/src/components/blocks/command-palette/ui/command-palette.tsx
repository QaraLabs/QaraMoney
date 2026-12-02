import { useNavigate, useSearch } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import {
  ArrowLeftRightIcon,
  EyeIcon,
  EyeOffIcon,
  LanguagesIcon,
  LayoutGridIcon,
  LockIcon,
  LogOutIcon,
  MonitorIcon,
  MoonIcon,
  PanelLeftIcon,
  PlusIcon,
  RefreshCwIcon,
  SettingsIcon,
  SunIcon,
} from "lucide-react";

import {
  CommandMenu,
  CommandMenuDialog,
  CommandMenuEmpty,
  CommandMenuFooter,
  CommandMenuInput,
  CommandMenuList,
  type CommandMenuItemData,
} from "#/components/ui/command-menu.tsx";
import { hideSavings } from "#/lib/device-preferences.ts";
import { changeLocale } from "#/lib/locale.ts";
import { shortcuts, shortcutText } from "#/lib/shortcuts.ts";
import { changeTheme } from "#/lib/theme.ts";
import { useLock, useSession } from "#/shared/api/zenmoney/session.ts";
import { useSyncNow } from "#/shared/api/zenmoney/sync.ts";
import { m } from "#/shared/i18n/messages.js";
import { locales } from "#/shared/i18n/runtime.js";

// ⌘K (DESIGN.md, Components): go to a screen, run an action, switch theme or language. Each
// action with a shortcut shows it. The menu's own listener is off; the shell opens it with
// TanStack Hotkeys.
export function CommandPalette({
  open,
  onOpenChange,
  panelOpen,
  onTogglePanel,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  panelOpen: boolean;
  onTogglePanel: () => void;
}) {
  const navigate = useNavigate();
  const { account } = useSearch({ strict: false });
  const session = useSession();
  const lock = useLock();
  const syncNow = useSyncNow();
  const hidden = useSelector(hideSavings.atom);

  const go = m.palette_group_go();
  const actions = m.palette_group_actions();
  const preferences = m.palette_group_preferences();

  const items: CommandMenuItemData[] = [
    {
      value: "overview",
      label: m.nav_overview(),
      group: go,
      icon: LayoutGridIcon,
      shortcut: shortcutText(shortcuts.overview),
      onSelect: () => void navigate({ to: "/overview", search: { account } }),
    },
    {
      value: "transactions",
      label: m.nav_transactions(),
      group: go,
      icon: ArrowLeftRightIcon,
      shortcut: shortcutText(shortcuts.transactions),
      onSelect: () => void navigate({ to: "/transactions", search: { account } }),
    },
    {
      value: "settings",
      label: m.nav_settings(),
      group: go,
      icon: SettingsIcon,
      shortcut: shortcutText(shortcuts.settings),
      onSelect: () => void navigate({ to: "/settings", search: { account } }),
    },
    {
      value: "new",
      label: m.transactions_new(),
      group: actions,
      icon: PlusIcon,
      shortcut: shortcutText(shortcuts.newTransaction),
      onSelect: () => void navigate({ to: "/transactions", search: { account, open: "new" } }),
    },
    {
      value: "sync",
      label: m.sync_now(),
      group: actions,
      icon: RefreshCwIcon,
      onSelect: () => syncNow.mutate(),
    },
    {
      value: "hide-savings",
      label: hidden ? m.accounts_show_savings() : m.accounts_hide_savings(),
      group: actions,
      icon: hidden ? EyeIcon : EyeOffIcon,
      shortcut: shortcutText(shortcuts.hideSavings),
      onSelect: () => hideSavings.set(!hidden),
    },
    {
      value: "panel",
      label: panelOpen ? m.rail_hide_accounts() : m.rail_show_accounts(),
      group: actions,
      icon: PanelLeftIcon,
      shortcut: shortcutText(shortcuts.togglePanel),
      onSelect: onTogglePanel,
    },
    session === "demo"
      ? {
          value: "leave-demo",
          label: m.demo_leave(),
          group: actions,
          icon: LogOutIcon,
          onSelect: () => lock.mutate(),
        }
      : {
          value: "lock",
          label: m.lock_now(),
          group: actions,
          icon: LockIcon,
          onSelect: () => lock.mutate(),
        },
    {
      value: "theme-system",
      label: m.palette_theme({ theme: m.theme_system() }),
      group: preferences,
      icon: MonitorIcon,
      onSelect: () => changeTheme("system"),
    },
    {
      value: "theme-dark",
      label: m.palette_theme({ theme: m.theme_dark() }),
      group: preferences,
      icon: MoonIcon,
      onSelect: () => changeTheme("dark"),
    },
    {
      value: "theme-light",
      label: m.palette_theme({ theme: m.theme_light() }),
      group: preferences,
      icon: SunIcon,
      onSelect: () => changeTheme("light"),
    },
    ...locales.map((locale): CommandMenuItemData => ({
      value: `language-${locale}`,
      // named in itself, so a reader finds theirs in any language
      label: `${m.language_label()}: ${m.language_name({}, { locale })}`,
      // found by its English name ("Russian") and by the word for language in either
      keywords: [
        "language",
        "язык",
        new Intl.DisplayNames(["en"], { type: "language" }).of(locale) ?? locale,
      ],
      group: preferences,
      icon: LanguagesIcon,
      onSelect: () => changeLocale(locale),
    })),
  ];

  return (
    <CommandMenuDialog
      open={open}
      onOpenChange={onOpenChange}
      shortcut={null}
      title={m.palette_title()}
      description={m.palette_description()}
    >
      <CommandMenu items={items}>
        <CommandMenuInput placeholder={m.palette_placeholder()} />
        <CommandMenuList>
          <CommandMenuEmpty>{m.palette_empty()}</CommandMenuEmpty>
        </CommandMenuList>
        <CommandMenuFooter />
      </CommandMenu>
    </CommandMenuDialog>
  );
}
