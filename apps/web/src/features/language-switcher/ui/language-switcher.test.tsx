// @vitest-environment happy-dom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vite-plus/test";

import { LanguageSwitcher } from "./language-switcher.tsx";

// Tells React this environment flushes updates through act().
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
  document.cookie = "PARAGLIDE_LOCALE=; max-age=0; path=/";
});

test("switching to Russian re-renders messages without reloading the page", async () => {
  const reload = vi.spyOn(window.location, "reload").mockImplementation(() => {});
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);

  await act(async () => {
    root.render(<LanguageSwitcher />);
  });
  const title = () => container.querySelector("[data-slot=field-label]")?.textContent;
  expect(title()).toBe("Language");

  const russian = [...container.querySelectorAll("button")].find(
    (button) => button.textContent === "Русский",
  );
  if (!russian) throw new Error("The switcher offers no Russian option");
  await act(async () => {
    russian.click();
  });

  expect(title()).toBe("Язык");
  expect(russian.getAttribute("aria-pressed")).toBe("true");
  expect(document.cookie).toContain("PARAGLIDE_LOCALE=ru");
  expect(reload).not.toHaveBeenCalled();

  await act(async () => {
    root.unmount();
  });
});
