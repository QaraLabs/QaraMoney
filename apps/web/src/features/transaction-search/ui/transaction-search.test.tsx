// @vitest-environment happy-dom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vite-plus/test";

import type { Ledger } from "#/hooks/use-ledger.ts";

import { TransactionSearch } from "./transaction-search.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
});

// only what the field reads of the ledger: the names it offers
const ledger = {
  accounts: [],
  tags: [{ title: "Eating out" }, { title: "Groceries" }],
  merchants: [],
} as unknown as Ledger;

let seen = "";
function Harness() {
  const [value, setValue] = useState("");
  seen = value;
  return <TransactionSearch value={value} onChange={setValue} ledger={ledger} />;
}

const input = () => document.querySelector<HTMLInputElement>("input[type=search]");
const options = () => [...document.querySelectorAll<HTMLElement>("[role=option]")];

async function type(text: string) {
  const field = input();
  if (!field) throw new Error("no field");
  await act(async () => {
    field.focus();
    // through the prototype's setter, past React's own, so React sees the change as typing
    Reflect.set(HTMLInputElement.prototype, "value", text, field);
    field.setSelectionRange(text.length, text.length);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(element: HTMLElement | undefined) {
  if (!element) throw new Error("no option");
  await act(async () => {
    element.click();
  });
}

test("a picked qualifier stays open on its values, and a picked value ends the token", async () => {
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  await act(async () => root.render(<Harness />));

  await type("kaspi cat");
  expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining("category:")]);
  await click(options()[0]);
  expect(seen).toBe("kaspi category:");

  expect(options().map((o) => o.textContent)).toEqual(
    expect.arrayContaining(["Eating out", "Groceries"]),
  );
  await click(options().find((o) => o.textContent === "Eating out"));
  expect(seen).toBe('kaspi category:"Eating out" ');
  expect(options()).toEqual([]);

  await type("");
  expect(seen).toBe("");
  root.unmount();
});
