// The few icons the site needs, as inline SVG. They take the colour of their text.

const wrap = (body: string) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  pause: wrap('<path d="M5.5 3.5v9M10.5 3.5v9"/>'),
  play: wrap('<path d="M5 3.4v9.2a.4.4 0 0 0 .6.3l7.2-4.6a.4.4 0 0 0 0-.6L5.6 3.1a.4.4 0 0 0-.6.3Z" fill="currentColor"/>'),
  close: wrap('<path d="m4 4 8 8M12 4l-8 8"/>'),
  alert: wrap('<circle cx="8" cy="8" r="6"/><path d="M8 4.8v3.6M8 11h.01"/>'),
} as const;

export function icon(name: keyof typeof ICONS): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = "icon";
  el.innerHTML = ICONS[name]; // static markup above, never user text
  return el;
}
