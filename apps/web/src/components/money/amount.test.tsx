// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vite-plus/test";

import { money } from "#/lib/money.ts";

import { Amount } from "./amount.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
});

const KZT = { shortTitle: "KZT" };
const USDT = { shortTitle: "USDT" };

async function render(element: React.ReactElement) {
  const container = document.createElement("div");
  document.body.append(container);
  await act(async () => {
    createRoot(container).render(element);
  });
  const amount = container.querySelector("[data-slot=amount]");
  if (!amount) throw new Error("No amount rendered");
  return amount;
}

test("income leads with a plus and dims the minor units", async () => {
  const amount = await render(<Amount value={money(26320, 10543)} currency={KZT} tone="income" />);
  expect(amount.textContent).toMatch(/^\+/);
  expect(amount.querySelector(".text-faint")?.textContent).toBe(".00");
});

test("a negative balance uses the minus sign, not a hyphen", async () => {
  const amount = await render(
    <Amount value={money(-7.5, 90001)} currency={USDT} tone="negative" />,
  );
  expect(amount.textContent).toMatch(/^−7\.50\sUSDT$/);
});

test("a hidden amount shows dots and the currency, never the digits", async () => {
  const amount = await render(<Amount value={money(8519200, 10543)} currency={KZT} hidden />);
  expect(amount.textContent).not.toMatch(/\d/);
  expect(amount.textContent).toContain("••••");
});

test("the currency symbol follows the number, after a no-break space", async () => {
  const amount = await render(<Amount value={money(31240, 10543)} currency={KZT} />);
  expect(amount.textContent).toBe("31 240.00 ₸");
});
