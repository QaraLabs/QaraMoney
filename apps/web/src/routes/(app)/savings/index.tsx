import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";

import { documentTitle } from "#/lib/document-title.ts";
import { isoDate } from "#/lib/month.ts";
import { periodFromSearch, periodSearchSchema, resolvePeriod } from "#/lib/period.ts";
import { periodLabel } from "#/lib/period-label.ts";
import { getLocale } from "#/shared/i18n/runtime.js";
import { m } from "#/shared/i18n/messages.js";

import { SavingsPage } from "./-components/savings-page.tsx";
import {
  GROWTH_VIEWS,
  SAVINGS_DEFAULT_PERIOD,
  SAVINGS_PRESETS,
  WATERFALL_KINDS,
} from "./-lib/view.ts";

// The period (a preset, or the first and last day: `lib/period.ts`), the display currency (its
// code), the growth chart's split and the opened waterfall bar are in the URL, so a view can be
// shared and comes back on reload. Without them: the past 12 months, in the main currency, as one
// total.
export const Route = createFileRoute("/(app)/savings/")({
  validateSearch: z.object({
    ...periodSearchSchema,
    currency: z
      .string()
      .regex(/^[A-Za-z0-9]{2,10}$/)
      .optional()
      .catch(undefined),
    view: z.enum(GROWTH_VIEWS).optional().catch(undefined),
    bucket: z.enum(WATERFALL_KINDS).optional().catch(undefined),
  }),
  head: ({ match: { search } }) => {
    const today = isoDate(new Date());
    const period = periodFromSearch(search, {
      presets: SAVINGS_PRESETS,
      fallback: SAVINGS_DEFAULT_PERIOD,
      today,
    });
    const range = resolvePeriod(period, { today, first: null });
    return {
      meta: [
        { title: documentTitle(m.nav_savings(), periodLabel(period, range, today, getLocale())) },
      ],
    };
  },
  component: SavingsPage,
});
