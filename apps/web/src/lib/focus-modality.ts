/**
 * Whether focus is being moved by the pointer or the keyboard, as `data-focus` on <html>, so the
 * focus ring (styles.css) is drawn for keyboard focus only.
 *
 * `:focus-visible` alone is not enough: once a click has focused a button, a segment or a chart,
 * Chrome starts matching it at the next key press of any kind, Shift or ⌘ on their own included,
 * so the clicked control lights up when the reader takes a screenshot or presses a shortcut. Here a
 * pointer press sets "pointer", and only a key that can move focus or act on it sets "keyboard":
 * a lone modifier and a ⌘ or Ctrl chord leave it as it was. It observes input and handles no
 * shortcut, which is why it is a plain listener and not a TanStack Hotkeys binding.
 *
 * Runs as an inline script in the document head, so it is in place before the first press.
 */
export const focusModalityScript = `(function () {
  var root = document.documentElement;
  function set(modality) {
    if (root.dataset.focus !== modality) root.dataset.focus = modality;
  }
  addEventListener("pointerdown", function () { set("pointer"); }, true);
  addEventListener("keydown", function (event) {
    if (event.metaKey || event.ctrlKey) return;
    if (/^(Shift|Alt|AltGraph|Meta|Control|CapsLock|Fn|OS)$/.test(event.key)) return;
    set("keyboard");
  }, true);
})();`;
