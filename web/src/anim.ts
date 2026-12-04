// Small motion toolkit. Everything here is our own: WAAPI keyframes,
// spring curves rendered to linear() easing, and rAF counters.

export const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A damped spring sampled into a CSS linear() easing string. */
export function spring(stiffness = 170, damping = 18, samples = 40): string {
  const points: string[] = [];
  const omega = Math.sqrt(stiffness);
  const zeta = damping / (2 * omega);
  // Settle time scaled so the curve fits a unit duration.
  const T = 6 / (zeta * omega);
  for (let i = 0; i <= samples; i++) {
    const t = (i / samples) * T;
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

export const EASE = {
  out: "cubic-bezier(.16,1,.3,1)",
  inOut: "cubic-bezier(.65,0,.35,1)",
  pop: spring(220, 14),
  soft: spring(120, 20),
};

export function animate(
  el: Element,
  frames: Keyframe[],
  opts: KeyframeAnimationOptions = {},
): Animation {
  const o: KeyframeAnimationOptions = { duration: 700, easing: EASE.out, fill: "both", ...opts };
  if (reduced()) {
    // Keep fades, drop movement.
    const last = frames[frames.length - 1] ?? {};
    const first = frames[0] ?? {};
    return el.animate(
      [{ opacity: first.opacity ?? 0 }, { opacity: last.opacity ?? 1 }],
      { ...o, duration: Math.min(Number(o.duration) || 300, 300), delay: 0 },
    );
  }
  return el.animate(frames, o);
}

/** Splits text into spans so letters can move on their own. */
export function splitLetters(el: HTMLElement): HTMLSpanElement[] {
  const text = el.textContent ?? "";
  el.textContent = "";
  el.setAttribute("aria-label", text);
  const spans: HTMLSpanElement[] = [];
  for (const word of text.split(/(\s+)/)) {
    if (/^\s+$/.test(word)) {
      el.append(document.createTextNode(" "));
      continue;
    }
    const w = document.createElement("span");
    w.className = "word";
    w.setAttribute("aria-hidden", "true");
    for (const ch of word) {
      const s = document.createElement("span");
      s.className = "ch";
      s.textContent = ch;
      w.append(s);
      spans.push(s);
    }
    el.append(w);
  }
  return spans;
}

/** Letters rise out of a mask with a stagger. */
export function riseLetters(el: HTMLElement, delay = 0, stagger = 28): void {
  const spans = splitLetters(el);
  spans.forEach((s, i) =>
    animate(
      s,
      [
        { transform: "translateY(110%) rotate(8deg)", opacity: 0 },
        { transform: "translateY(0) rotate(0)", opacity: 1 },
      ],
      { delay: delay + i * stagger, duration: 900, easing: EASE.pop },
    ),
  );
}

/** Odometer: each digit is a rolling column of 0-9. */
export function odometer(el: HTMLElement, value: number, delay = 0, duration = 1800): void {
  const text = value.toLocaleString("en-US");
  el.textContent = "";
  el.setAttribute("aria-label", text);
  el.classList.add("odo");
  const digits = [...text];
  digits.forEach((ch, i) => {
    if (!/\d/.test(ch)) {
      const sep = document.createElement("span");
      sep.className = "odo-sep";
      sep.textContent = ch;
      sep.setAttribute("aria-hidden", "true");
      el.append(sep);
      return;
    }
    const d = Number(ch);
    const cell = document.createElement("span");
    cell.className = "odo-cell";
    cell.setAttribute("aria-hidden", "true");
    const col = document.createElement("span");
    col.className = "odo-col";
    // Two full spins plus the target, so higher places spin less.
    const spins = Math.max(0, digits.length - i - 1);
    const steps = 10 * Math.min(spins, 2) + d;
    for (let n = 0; n <= steps; n++) {
      const s = document.createElement("span");
      s.textContent = String(n % 10);
      col.append(s);
    }
    cell.append(col);
    el.append(cell);
    animate(
      col,
      [{ transform: "translateY(0)" }, { transform: `translateY(-${(steps / (steps + 1)) * 100}%)` }],
      { delay: delay + i * 60, duration, easing: EASE.soft },
    );
  });
}

/** Plain count-up for small labels. */
export function countUp(el: HTMLElement, to: number, delay = 0, duration = 1200, decimals = 0): void {
  const fmt = (n: number) =>
    n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
  if (reduced()) {
    el.textContent = fmt(to);
    return;
  }
  el.textContent = fmt(0);
  const start = performance.now() + delay;
  const tick = (now: number) => {
    const t = Math.min(1, Math.max(0, (now - start) / duration));
    const eased = 1 - Math.pow(1 - t, 4);
    el.textContent = fmt(to * eased);
    if (t < 1) requestAnimationFrame(tick);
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

export const SVG_NS = "http://www.w3.org/2000/svg";
export function svg<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number> = {},
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
  return el;
}

export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function prettyDate(iso: string): string {
  const [, m, d] = iso.split("-").map(Number);
  return `${MONTHS[(m ?? 1) - 1]} ${d}`;
}
