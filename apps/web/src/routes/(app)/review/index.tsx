import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod/mini";

import { documentTitle } from "#/lib/document-title.ts";
import { currentYear } from "#/lib/month.ts";
import { m } from "#/shared/i18n/messages.js";

import { ReviewPage } from "./-components/review-page.tsx";

// Year in review (DESIGN.md, Year in review): the year is in the URL, so a year can be shared and
// comes back on reload. Without it: this year. A year still ahead shows this one.
export const Route = createFileRoute("/(app)/review/")({
  validateSearch: z.object({
    year: z.catch(z.optional(z.int().check(z.minimum(1970), z.maximum(2100))), undefined),
  }),
  head: ({ match: { search } }) => ({
    meta: [
      {
        title: documentTitle(
          m.nav_review(),
          String(Math.min(search.year ?? currentYear(), currentYear())),
        ),
      },
    ],
  }),
  component: ReviewPage,
});
