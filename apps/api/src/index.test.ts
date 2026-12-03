import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import worker, { isAllowedOrigin, type Env } from "./index.ts";

const env: Env = {
  ALLOWED_ORIGINS: "https://qaramoney.example.dev, https://*.qaramoney.pages.dev",
};
const APP = "https://qaramoney.example.dev";

const call = (init: RequestInit & { path?: string; origin?: string } = {}, withEnv = env) =>
  worker.fetch(
    new Request(`https://api.example.dev${init.path ?? "/receipt"}`, {
      method: "POST",
      ...init,
      headers: {
        Origin: init.origin ?? APP,
        Authorization: "Bearer token-123",
        ...(init.headers as Record<string, string>),
      },
    }),
    withEnv,
  );

afterEach(() => vi.unstubAllGlobals());

describe("origins", () => {
  it("matches exact origins and subdomains of a wildcard", () => {
    expect(isAllowedOrigin(APP, env.ALLOWED_ORIGINS)).toBe(true);
    expect(isAllowedOrigin("https://feat-x.qaramoney.pages.dev", env.ALLOWED_ORIGINS)).toBe(true);
    expect(isAllowedOrigin("https://qaramoney.pages.dev", env.ALLOWED_ORIGINS)).toBe(false);
    expect(isAllowedOrigin("https://evil.dev/.qaramoney.pages.dev", env.ALLOWED_ORIGINS)).toBe(
      false,
    );
    expect(isAllowedOrigin("http://feat.qaramoney.pages.dev", env.ALLOWED_ORIGINS)).toBe(false);
    expect(isAllowedOrigin("", env.ALLOWED_ORIGINS)).toBe(false);
  });
});

describe("receipt relay", () => {
  it("refuses other sites without CORS headers", async () => {
    const response = await call({ origin: "https://evil.dev", body: '{"code":"x"}' });
    expect(response.status).toBe(403);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBeNull();
  });

  it("answers the preflight", async () => {
    const response = await call({ method: "OPTIONS" });
    expect(response.status).toBe(204);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(APP);
    expect(response.headers.get("Access-Control-Allow-Headers")).toContain("Authorization");
  });

  it("forwards the code and token to ZenMoney and returns its answer", async () => {
    const upstream = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ items: [{ name: "Milk", quantity: 1, price: 500, sum: 500 }] }),
    );
    vi.stubGlobal("fetch", upstream);
    const response = await call({ body: JSON.stringify({ code: " t=1&s=2 " }) });
    expect(response.status).toBe(200);
    expect(response.headers.get("Access-Control-Allow-Origin")).toBe(APP);
    expect(await response.json()).toEqual({
      items: [{ name: "Milk", quantity: 1, price: 500, sum: 500 }],
    });
    const [url, init] = upstream.mock.calls[0] ?? [];
    expect(url).toBe("https://api.zenmoney.ru/parse_qr_code/");
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer token-123");
    expect(init?.body).toBe('{"code":"t=1&s=2"}');
  });

  it("passes ZenMoney's status through", async () => {
    vi.stubGlobal("fetch", async () => new Response("{}", { status: 401 }));
    expect((await call({ body: '{"code":"x"}' })).status).toBe(401);
  });

  it("rejects bad input before calling ZenMoney", async () => {
    const upstream = vi.fn();
    vi.stubGlobal("fetch", upstream);
    expect((await call({ body: "{}" })).status).toBe(400);
    expect((await call({ body: JSON.stringify({ code: "x".repeat(3000) }) })).status).toBe(400);
    expect((await call({ body: '{"code":"x"}', headers: { Authorization: "" } })).status).toBe(401);
    expect((await call({ path: "/other" })).status).toBe(404);
    expect((await call({ method: "GET" })).status).toBe(405);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("applies the rate limit", async () => {
    const limited = { ...env, RECEIPT_LIMIT: { limit: async () => ({ success: false }) } };
    expect((await call({ body: '{"code":"x"}' }, limited)).status).toBe(429);
  });
});
