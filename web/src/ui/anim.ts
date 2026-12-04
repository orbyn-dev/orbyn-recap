// ui/ owns the pieces any page uses: motion helpers, icons, avatars, the people field, the mark and the theme.
// Motion tokens and small helpers. Every number the design record fixes lives
// in MOTION, so a change to the feel of the site happens in one place.

/** A headline that wraps past two lines steps down one display size, so it never swallows the scene. */
export function fitHeadline(el: HTMLElement): void {
  el.classList.remove("headline-sm");
  if (!el.isConnected || el.offsetHeight === 0) return;
  const line = parseFloat(getComputedStyle(el).lineHeight);
  if (line > 0 && el.offsetHeight / line > 2.4) el.classList.add("headline-sm");
}

/** How long a scene holds: the same for every scene, longer on a phone when its text wraps to two lines or more. */
export function dwellFor(el: HTMLElement): number {
  if (!window.matchMedia("(max-width: 640px)").matches) return MOTION.dwellMs;
  for (const t of el.querySelectorAll<HTMLElement>(".headline, .display, .lede, .caption")) {
    const line = parseFloat(getComputedStyle(t).lineHeight);
    if (line > 0 && t.offsetHeight / line >= 1.8) return MOTION.dwellLongMs;
  }
  return MOTION.dwellMs;
}

export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export const MOTION = {
  /** Field spring, integrated per cell from its presented value. */
  spring: { stiffness: 140, damping: 22 },
  /** Wave: a cell starts after rank × spread, rank being 0..1 in day order. */
  spread: { default: 520, hello: 900, languages: 700, persona: 1100 },
  /** Cells cross-fade colour and tone alpha over this long once they start. */
  colorMs: 330,
  text: {
    riseMs: 420,
    rise: 10,
    titleRise: 18,
    ease: "cubic-bezier(.16,1,.3,1)",
    staggerMs: 90,
  },
  odometerMs: 1400,
  countUpMs: 1000,
  exitMs: 200,
  /** Idle shimmer period, landing page and loader only. */
  shimmerMs: 4200,
  reducedFadeMs: 150,
  /** Story dwell: each scene fills its segment linearly over 6000ms, 8000ms when its text runs to two lines or more on a phone. */
  dwellMs: 6000,
  dwellLongMs: 8000,
  /** The scan band: 7 columns of flat alpha steps, and the loader reveal and wrap. */
  scanBand: [0.16, 0.28, 0.42, 0.56, 0.42, 0.28, 0.16],
  scanFadeMs: 330,
  errorFadeMs: 150,
  /** The nav bar fades in over 330ms and tightens to 48px over 200ms past 80px of scroll. */
  navFadeMs: 330,
  navTightenMs: 200,
  navTightenAt: 80,
  /** No transition takes longer than the longest start delay plus the spring settling, about 1.1s. */
  maxSpread: 600,
} as const;

/** A damped spring sampled into a CSS linear() easing, fitted to a unit duration. */
export function spring(stiffness: number, damping: number, samples = 40): string {
  const omega = Math.sqrt(stiffness);
  const zeta = damping / (2 * omega);
  const settle = 6 / (zeta * omega);
  const points: string[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = (i / samples) * settle;
    let v: number;
    if (zeta < 1) {
      const wd = omega * Math.sqrt(1 - zeta * zeta);
      v = 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega) / wd) * Math.sin(wd * t));
    } else {
      v = 1 - Math.exp(-omega * t) * (1 + omega * t);
    }
    points.push(v.toFixed(4));
  }
  return `linear(${points.join(", ")})`;
}

const SOFT = spring(120, 20);

/** Fades a text element in, rising `rise` px. Reduced motion: a short fade, no movement. */
export function rise(el: Element, delayMs = 0, rise: number = MOTION.text.rise): Animation {
  if (reduced()) {
    return el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.reducedFadeMs, fill: "both" });
  }
  return el.animate(
    [
      { opacity: 0, transform: `translateY(${rise}px)` },
      { opacity: 1, transform: "none" },
    ],
    { delay: delayMs, duration: MOTION.text.riseMs, easing: MOTION.text.ease, fill: "both" },
  );
}

/** Rises a list of elements with the standard stagger; the first starts at `startMs`. */
export function riseAll(els: Element[], startMs = 0, staggerMs: number = MOTION.text.staggerMs): void {
  els.forEach((el, i) => rise(el, startMs + i * staggerMs));
}

/** Fades an element out in place, with no movement. Resolves when it is gone. */
export function fadeOut(el: Element): Promise<void> {
  const ms = reduced() ? MOTION.reducedFadeMs : MOTION.exitMs;
  const a = el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: ms, fill: "forwards", easing: "linear" });
  return a.finished.then(
    () => undefined,
    () => undefined,
  );
}

/** Odometer: each digit is a rolling column of 0 to 9. Reduced motion shows the number. */
export function odometer(el: HTMLElement, value: number, delayMs = 0): void {
  const text = value.toLocaleString("en-US");
  el.textContent = "";
  el.setAttribute("aria-label", text);
  el.setAttribute("role", "text");
  if (reduced()) {
    el.append(Object.assign(document.createElement("span"), { textContent: text }));
    rise(el);
    fitFigure(el);
    return;
  }
  el.classList.add("odo");
  const chars = [...text];
  chars.forEach((ch, i) => {
    if (!/\d/.test(ch)) {
      el.append(Object.assign(document.createElement("span"), { className: "odo-sep", textContent: ch }));
      return;
    }
    const target = Number(ch);
    // Higher places spin less: the last digit rolls two turns, the first only to its value.
    const turns = Math.min(2, chars.length - i - 1);
    const steps = 10 * turns + target;
    const cell = document.createElement("span");
    cell.className = "odo-cell";
    cell.setAttribute("aria-hidden", "true");
    const col = document.createElement("span");
    col.className = "odo-col";
    for (let n = 0; n <= steps; n++) col.append(Object.assign(document.createElement("span"), { textContent: String(n % 10) }));
    cell.append(col);
    el.append(cell);
    col.animate(
      [{ transform: "translateY(0)" }, { transform: `translateY(-${(steps / (steps + 1)) * 100}%)` }],
      { delay: delayMs + i * 60, duration: MOTION.odometerMs, easing: SOFT, fill: "both" },
    );
  });
  fitFigure(el);
}

/** Shrinks a figure that is wider than its column, so six digits still fit a phone. */
function fitFigure(el: HTMLElement) {
  el.style.fontSize = "";
  const over = el.scrollWidth / Math.max(1, el.clientWidth);
  if (over > 1) el.style.fontSize = `${(parseFloat(getComputedStyle(el).fontSize) / over) * 0.98}px`;
}

/** Counts a small stat up to its value. Reduced motion shows the value. */
export function countUp(el: HTMLElement, to: number, delayMs = 0, durationMs: number = MOTION.countUpMs): void {
  const fmt = (n: number) => Math.round(n).toLocaleString("en-US");
  el.textContent = fmt(reduced() ? to : 0);
  if (reduced() || to === 0) return;
  const start = performance.now() + delayMs;
  const tick = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / durationMs));
    el.textContent = fmt(to * (1 - Math.pow(1 - t, 4)));
    if (t < 1 && el.isConnected) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: { class?: string; text?: string; attrs?: Record<string, string> } = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props.class) el.className = props.class;
  if (props.text !== undefined) el.textContent = props.text;
  for (const [k, v] of Object.entries(props.attrs ?? {})) el.setAttribute(k, v);
  el.append(...children);
  return el;
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function prettyDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}`;
}

export const fmt = (n: number) => n.toLocaleString("en-US");
export const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;
