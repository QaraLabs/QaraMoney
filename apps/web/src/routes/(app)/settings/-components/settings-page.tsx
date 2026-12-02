import { Link, useNavigate } from "@tanstack/react-router";
import { useSelector } from "@tanstack/react-store";
import { ExternalLinkIcon, LockIcon, LogOutIcon } from "lucide-react";

import { PageHeader, PageHeaderTitle } from "#/components/page-header.tsx";
import { Button } from "#/components/ui/button.tsx";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "#/components/ui/card.tsx";
import { Separator } from "#/components/ui/separator.tsx";
import { Switch } from "#/components/ui/switch.tsx";
import { ForgetDataDialog } from "#/features/forget-data/index.ts";
import { LanguageSwitcher } from "#/features/language-switcher/index.ts";
import { SyncSummary } from "#/features/sync-status/index.ts";
import { ThemeSwitcher } from "#/features/theme-switcher/index.ts";
import { characterKeyShortcuts } from "#/lib/device-preferences.ts";
import { useLock, useSession } from "#/shared/api/zenmoney/session.ts";
import { m } from "#/shared/i18n/messages.js";

import { ChangePassphraseDialog } from "./change-passphrase-dialog.tsx";

const REPOSITORY = "https://github.com/QaraLabs/QaraMoney";

export function SettingsPage() {
  const session = useSession();
  const lock = useLock();
  const navigate = useNavigate();
  const characterKeys = useSelector(characterKeyShortcuts.atom);
  const demo = session === "demo";

  // One column of sections, each as tall as its content, at a width a line of help text reads
  // at; every row puts its label on the card's content edge and its control on the right.
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto">
      <PageHeader>
        <PageHeaderTitle>{m.nav_settings()}</PageHeaderTitle>
      </PageHeader>
      <div className="flex w-full max-w-2xl flex-col gap-2">
        <Card size="sm">
          <CardHeader>
            <CardTitle>{m.settings_appearance()}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <LanguageSwitcher className="justify-between" />
            <ThemeSwitcher className="justify-between" />
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>{m.settings_keyboard()}</CardTitle>
            <CardDescription>{m.settings_character_keys_help()}</CardDescription>
          </CardHeader>
          <CardContent>
            {/* The switch is a whole padded row; pulled out by that padding, its track starts
                on the content edge like every other control. */}
            <Switch
              label={m.settings_character_keys()}
              checked={characterKeys}
              onToggle={() => characterKeyShortcuts.set(!characterKeys)}
              className="-mx-3 -my-2"
            />
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>{m.settings_sync()}</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <SyncSummary />
            <Separator />
            <div className="flex flex-col gap-1">
              <h3 className="type-body font-medium">{m.settings_where_title()}</h3>
              <p className="text-muted-foreground">
                {demo ? m.settings_where_demo() : m.settings_where_body()}
              </p>
            </div>
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>{m.settings_security()}</CardTitle>
            <CardDescription>
              {demo ? m.settings_security_demo() : m.settings_security_description()}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            {demo ? (
              <Button
                variant="secondary"
                leadingIcon={LogOutIcon}
                loading={lock.isPending}
                onClick={() => lock.mutate()}
              >
                {m.demo_leave()}
              </Button>
            ) : (
              <>
                <ChangePassphraseDialog />
                <Button
                  variant="secondary"
                  leadingIcon={LockIcon}
                  loading={lock.isPending}
                  onClick={() => lock.mutate()}
                >
                  {m.lock_now()}
                </Button>
                <ForgetDataDialog
                  onForgotten={() => void navigate({ to: "/connect", replace: true })}
                />
              </>
            )}
          </CardContent>
        </Card>

        <Card size="sm">
          <CardHeader>
            <CardTitle>{m.settings_about()}</CardTitle>
            <CardDescription>
              {m.settings_version({ version: import.meta.env.APP_VERSION })}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button
              variant="tertiary"
              trailingIcon={ExternalLinkIcon}
              render={<a href={REPOSITORY} target="_blank" rel="noreferrer" />}
            >
              {m.settings_source()}
            </Button>
            <Button variant="tertiary" render={<Link to="/design-system" />}>
              {m.design_system_link()}
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
