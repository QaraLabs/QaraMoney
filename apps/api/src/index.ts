// QaraMoney's only server code: a relay for the one ZenMoney call a browser cannot make itself.
// ZenMoney's apps read a fiscal receipt's items with POST /parse_qr_code/, which, unlike the sync
// API, sends no CORS headers. This forwards that call and nothing else, to that one URL. It keeps
// nothing: no storage, no logs (observability is off in wrangler.jsonc); the user's token and the
// receipt pass through and are never read or kept.

export interface Env {
  /** Comma-separated origins of the app. `https://*.example.dev` matches any subdomain. */
  readonly ALLOWED_ORIGINS: string;
  /** Cloudflare's rate limiting binding; absent in tests and `wrangler dev` without it. */
  readonly RECEIPT_LIMIT?: { limit(options: { key: string }): Promise<{ success: boolean }> };
}

const RECEIPT_URL = "https://api.zenmoney.ru/parse_qr_code/";
/** A receipt QR is a short URL or query string; anything longer is not one. */
const MAX_CODE_LENGTH = 2048;
// ZenMoney asks the fiscal operator on a cache miss, which takes up to ~30 s; waiting costs no CPU time
const UPSTREAM_TIMEOUT_MS = 50_000;

export function isAllowedOrigin(origin: string, allowed: string): boolean {
  return allowed
    .split(",")
    .map((entry) => entry.trim())
    .some((entry) => {
      if (entry === origin) return true;
      const wildcard = entry.match(/^(https?:\/\/)\*(\.[^/*]+)$/);
      if (!wildcard) return false;
      const [, scheme = "", suffix = ""] = wildcard;
      // one or more labels before the suffix, nothing after it
      return (
        origin.startsWith(scheme) &&
        origin.endsWith(suffix) &&
        /^[a-z0-9.-]+$/i.test(origin.slice(scheme.length, -suffix.length))
      );
    });
}

const reply = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get("Origin") ?? "";
    // Only the app's own pages may spend this relay's quota; a browser elsewhere gets no CORS headers.
    if (!isAllowedOrigin(origin, env.ALLOWED_ORIGINS)) return reply(403, { error: "origin" });
    const cors = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };

    if (new URL(request.url).pathname !== "/receipt")
      return reply(404, { error: "not-found" }, cors);
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          ...cors,
          "Access-Control-Allow-Methods": "POST",
          "Access-Control-Allow-Headers": "Authorization, Content-Type",
          // browsers cap this (Chrome at 2 hours), which still saves most preflights
          "Access-Control-Max-Age": "86400",
        },
      });
    }
    if (request.method !== "POST") return reply(405, { error: "method" }, cors);

    const authorization = request.headers.get("Authorization") ?? "";
    if (!/^Bearer [\w.~+/=-]{1,512}$/.test(authorization))
      return reply(401, { error: "token" }, cors);

    const body: unknown = await request.json().catch(() => null);
    const code =
      typeof body === "object" && body !== null && "code" in body && typeof body.code === "string"
        ? body.code.trim()
        : "";
    if (code === "" || code.length > MAX_CODE_LENGTH) return reply(400, { error: "code" }, cors);

    const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
    if (env.RECEIPT_LIMIT && !(await env.RECEIPT_LIMIT.limit({ key: ip })).success) {
      return reply(429, { error: "rate-limit" }, { ...cors, "Retry-After": "60" });
    }

    let upstream: Response;
    try {
      upstream = await fetch(RECEIPT_URL, {
        method: "POST",
        headers: {
          Authorization: authorization,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({ code }),
        redirect: "manual",
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
    } catch {
      return reply(502, { error: "upstream" }, cors);
    }
    // ZenMoney's answer as it is, status included, so the app tells "no such receipt" from a bad token
    return new Response(upstream.body, {
      status: upstream.status,
      headers: {
        ...cors,
        "Content-Type": upstream.headers.get("Content-Type") ?? "application/json",
        "Cache-Control": "no-store",
      },
    });
  },
};
