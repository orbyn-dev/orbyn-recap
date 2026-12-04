// The few icons the site needs, as inline SVG. They take the colour of their text.

const wrap = (body: string) =>
  `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;

export const ICONS = {
  pause: wrap('<path d="M5.5 3.5v9M10.5 3.5v9"/>'),
  play: wrap('<path d="M5 3.4v9.2a.4.4 0 0 0 .6.3l7.2-4.6a.4.4 0 0 0 0-.6L5.6 3.1a.4.4 0 0 0-.6.3Z" fill="currentColor"/>'),
  close: wrap('<path d="m4 4 8 8M12 4l-8 8"/>'),
  sun: wrap('<circle cx="8" cy="8" r="2.8"/><path d="M8 1.8v1.5M8 12.7v1.5M1.8 8h1.5M12.7 8h1.5M3.6 3.6l1 1M11.4 11.4l1 1M3.6 12.4l1-1M11.4 4.6l1-1"/>'),
  moon: wrap('<path d="M13.2 9.6A5.6 5.6 0 0 1 6.4 2.8a5.6 5.6 0 1 0 6.8 6.8Z"/>'),
  half: wrap('<circle cx="8" cy="8" r="5.6"/><path d="M8 2.4a5.6 5.6 0 0 1 0 11.2Z" fill="currentColor"/>'),
  menu: wrap('<path d="M2.5 4.5h11M2.5 8h11M2.5 11.5h11"/>'),
  chevron: wrap('<path d="m4 6 4 4 4-4"/>'),
  alert: wrap('<circle cx="8" cy="8" r="6"/><path d="M8 4.8v3.6M8 11h.01"/>'),
} as const;

export function icon(name: keyof typeof ICONS): HTMLSpanElement {
  const el = document.createElement("span");
  el.className = "icon";
  el.innerHTML = ICONS[name]; // static markup above, never user text
  return el;
}
