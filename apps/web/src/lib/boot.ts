// Which screen the prerendered page prepares for before the app's scripts have loaded: the app for
// a reader who was let in last time (an open vault or the demo), else the connect or unlock
// screen. It picks the skeleton shown first and the screen's code the page starts loading at once
// (vite.config.ts). The hint is one word in localStorage and says nothing about the data; a wrong
// guess only shows the other skeleton and loads the other screen's code.

const STORAGE_KEY = "qaramoney-boot";

export type BootScreen = "app" | "connect" | "unlock";

/**
 * Runs as an inline script in the document head, before the first paint of the prerendered
 * shell. It sets `data-boot` on <html>, which the boot skeleton's classes and the route preloads
 * of the built page read.
 */
export const bootScript = `(function () {
  var screen = "connect";
  try { screen = localStorage.getItem(${JSON.stringify(STORAGE_KEY)}) || screen; } catch (e) {}
  if (!/^(app|connect|unlock)$/.test(screen)) screen = "connect";
  document.documentElement.dataset.boot = screen;
})();`;

/** Called by the session gates with the screen they let the reader into. */
export function rememberBootScreen(screen: BootScreen) {
  try {
    localStorage.setItem(STORAGE_KEY, screen);
  } catch {
    // Not remembered: the next load prepares for the connect screen.
  }
}
