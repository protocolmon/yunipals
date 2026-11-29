/** Keep pointer interactions from inheriting a previous keyboard focus ring. */
export function registerFocusInput(target: Window = window) {
  const root = target.document.documentElement;
  const onPointerDown = () => {
    root.dataset.focusInput = "pointer";
  };
  const onKeyDown = (event: KeyboardEvent) => {
    if (
      event.metaKey ||
      event.altKey ||
      event.ctrlKey ||
      ["Shift", "Control", "Alt", "Meta"].includes(event.key)
    ) {
      return;
    }
    delete root.dataset.focusInput;
  };

  // Capture also covers portals and controls that stop event propagation.
  target.addEventListener("pointerdown", onPointerDown, true);
  target.addEventListener("keydown", onKeyDown, true);
  return () => {
    target.removeEventListener("pointerdown", onPointerDown, true);
    target.removeEventListener("keydown", onKeyDown, true);
    delete root.dataset.focusInput;
  };
}
