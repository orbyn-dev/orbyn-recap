// Light, Dark and Dim. The theme is a data-theme attribute on <html>; the house
// tokens do the rest. The first visit follows the system, later visits the choice.

import { h } from "./anim";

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

/** The three-way switch for the header and the story chrome. */
export function themeSwitch(): HTMLElement {
  const group = h("div", { class: "theme-switch", attrs: { role: "radiogroup", "aria-label": "Theme" } });
  const buttons = THEMES.map(({ id, label }) => {
    const b = h("button", { class: "theme-opt", text: label, attrs: { type: "button", role: "radio", "data-theme-id": id } });
    b.addEventListener("click", () => setTheme(id));
    return b;
  });
  const sync = (t: Theme) =>
    buttons.forEach((b) => {
      const on = b.dataset.themeId === t;
      b.setAttribute("aria-checked", String(on));
      b.tabIndex = on ? 0 : -1;
    });
  group.addEventListener("keydown", (e) => {
    const i = THEMES.findIndex((t) => t.id === currentTheme());
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const next = THEMES[(i + step + THEMES.length) % THEMES.length]!;
    setTheme(next.id);
    buttons.find((b) => b.dataset.themeId === next.id)?.focus();
  });
  group.append(...buttons);
  sync(currentTheme());
  const onChange = (t: Theme) => {
    // A switch from a screen that has been replaced stops listening.
    if (!group.isConnected) listeners.delete(onChange);
    else sync(t);
  };
  listeners.add(onChange);
  return group;
}
