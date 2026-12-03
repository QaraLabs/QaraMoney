// POST /api/receipt: a receipt's items from ZenMoney, for shared/api/zenmoney/receipts.ts. A
// server route rather than a server function: the token travels in the Authorization header,
// never in a serialized payload, and ZenMoney's status reaches the app unchanged.
import { createFileRoute } from "@tanstack/react-router";
import { env } from "cloudflare:workers";

import { relayReceipt } from "./-lib/relay.server";

export const Route = createFileRoute("/api/receipt/")({
  server: {
    handlers: {
      POST: ({ request }) =>
        relayReceipt(request, {
          limiter: env.RECEIPT_LIMIT,
          ip: request.headers.get("CF-Connecting-IP") ?? "unknown",
        }),
    },
  },
});
