// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { LanguageSwitcher } from "./language-switcher.tsx";

// Tells React this environment flushes updates through act().
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
  localStorage.clear();
});

test("switching to Russian re-renders messages without reloading the page", async () => {
  const reload = vi.spyOn(window.location, "reload").mockImplementation(() => {});
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(<LanguageSwitcher />);
  });
  expect(container.querySelector("label")?.firstChild?.textContent).toBe("Language");

  const select = container.querySelector("select");
  if (!select) throw new Error("The switcher renders no select");
  await act(async () => {
    select.value = "ru";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });

  expect(container.querySelector("label")?.firstChild?.textContent).toBe("Язык");
  expect(localStorage.getItem("PARAGLIDE_LOCALE")).toBe("ru");
  expect(reload).not.toHaveBeenCalled();

  await act(async () => {
    root.unmount();
  });
});
