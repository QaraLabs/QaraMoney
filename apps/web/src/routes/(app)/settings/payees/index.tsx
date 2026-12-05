import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { m } from "#/shared/i18n/messages.js";

import { PayeesPage } from "./-components/payees-page.tsx";

// The search text and the open payee are in the URL, so a link or a reload restores both and Back
// closes the payee.
export const Route = createFileRoute("/(app)/settings/payees/")({
  validateSearch: z.object({
    q: z.catch(z.optional(z.string()), undefined),
    open: z.catch(z.optional(z.string().check(z.minLength(1))), undefined),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          search.open && m.payee_edit(),
          m.payees_title(),
          m.nav_settings(),
          search.q && m.title_search({ query: search.q }),
        ),
      },
    ],
  }),
  component: PayeesPage,
});
