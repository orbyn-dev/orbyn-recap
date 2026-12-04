// Light, Dark and Dim. The theme is a data-theme attribute on <html>; the house
// tokens do the rest. The first visit follows the system, later visits the choice.

import { h } from "./anim";
import { icon } from "./icons";

export type Theme = "light" | "dark" | "dim";
export const THEMES: { id: Theme; label: string }[] = [
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "dim", label: "Dim" },
];

const KEY = "orbyn-recap-theme";
const listeners = new Set<(t: Theme) => void>();

const isTheme = (v: unknown): v is Theme => v === "light" || v === "dark" || v === "dim";

function stored(): Theme | null {
  try {
    const v = localStorage.getItem(KEY);
    return isTheme(v) ? v : null;
  } catch {
    return null; // private mode or blocked storage: follow the system
  }
}

export function currentTheme(): Theme {
  const v = document.documentElement.dataset.theme;
  return isTheme(v) ? v : "light";
}

export function initTheme(): void {
  const t = stored() ?? (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
  document.documentElement.dataset.theme = t;
}

export function setTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  try {
    localStorage.setItem(KEY, t);
  } catch {
    // The choice still applies for this visit.
  }
  listeners.forEach((fn) => fn(t));
}

export function onTheme(fn: (t: Theme) => void): void {
  listeners.add(fn);
}

/** One 36px icon button that cycles Light, Dark and Dim. Its icon shows the current theme. */
export function themeButton(): HTMLButtonElement {
  const b = h("button", { class: "icon-btn theme-btn", attrs: { type: "button" } });
  const sync = (t: Theme) => {
    const label = THEMES.find((x) => x.id === t)?.label ?? "Light";
    b.setAttribute("aria-label", `Theme: ${label}`);
    b.title = `Theme: ${label}`;
    b.replaceChildren(icon(t === "light" ? "sun" : t === "dark" ? "moon" : "half"));
  };
  b.addEventListener("click", () => {
    const i = THEMES.findIndex((x) => x.id === currentTheme());
    setTheme(THEMES[(i + 1) % THEMES.length]!.id);
  });
  sync(currentTheme());
  const onChange = (t: Theme) => {
    // A button from a screen that has been replaced stops listening.
    if (!b.isConnected) listeners.delete(onChange);
    else sync(t);
  };
  listeners.add(onChange);
  return b;
}
