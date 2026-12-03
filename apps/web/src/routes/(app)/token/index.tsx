import { createFileRoute } from "@tanstack/react-router";

import { documentTitle } from "#/lib/document-title.ts";
import { m } from "#/shared/i18n/messages.js";

import { TokenPage } from "./-components/token-page.tsx";

// The ZenMoney token this browser keeps. It is shown only on request and never enters the URL,
// the title or history state.
export const Route = createFileRoute("/(app)/token/")({
  head: () => ({ meta: [{ title: documentTitle(m.token_title()) }] }),
  component: TokenPage,
});
