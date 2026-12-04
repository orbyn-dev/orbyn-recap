// Phones: while the on-screen keyboard is up, the page lives in the visible part of the window,
// so the field being typed in (and its suggestions) are never under the keyboard.

export function initKeyboardMode(): void {
  const vv = window.visualViewport;
  if (!vv) return;
  const root = document.documentElement;
  const sync = () => {
    const open = vv.height < window.innerHeight - 120 && document.activeElement instanceof HTMLInputElement;
    root.classList.toggle("kb-open", open);
    root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    root.style.setProperty("--vvt", `${Math.round(vv.offsetTop)}px`);
  };
  vv.addEventListener("resize", sync);
  vv.addEventListener("scroll", sync);
  document.addEventListener("focusin", () => setTimeout(sync, 50));
  document.addEventListener("focusout", () => setTimeout(sync, 50));
}
