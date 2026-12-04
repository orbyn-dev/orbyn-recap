// The share studio: the final page. A live preview of the poster, the templates as live
// thumbnails, the formats, and every way to take it away. The preview, the thumbnails and the
// exported PNG all come from one drawing (poster/render.ts), so what you see is what you save.

import { ERROR_COPY, isLogin, nameOf } from "./api";
import { MOTION, h, reduced, rise, riseAll, spring } from "./anim";
import type { Target } from "./field";
import type { Job } from "./poster/job";
import { ensureFonts, paintInto, renderBlob } from "./poster/render";
import { NETWORKS, canCopyImage, canShareFiles, download } from "./poster/share";
import { FORMATS, formatOf, type Format, type Rect, type TemplateInfo } from "./poster/spec";
import { onTheme } from "./theme";

export interface StudioSpec {
  templates: TemplateInfo[];
  start: { template: string; format: string };
  /** Remembers the choice for the session under this key. */
  storeKey: string;
  /** What to draw for a template and format. Avatars may still be loading; `ready` redraws. */
  job(template: string, format: Format): Job;
  ready?: Promise<unknown>;
  /** The calendar's cells for the field to take over, given where the calendar sits on screen. */
  field?(calendar: Rect): Target[];
  /** The field should go back to these targets after the layout changes. */
  onLayout(): void;
  text: string;
  url(template: string, format: Format): string;
  file(template: string, format: Format): string;
  links: { label: string; run(): void; hidden?: boolean }[];
  /** "Compare with someone" for a single person. Absent for the sample and on the compare page. */
  compare?: (login: string) => void;
  /** Called when the choice changes, so the address can carry it. */
  onChoice?(template: string, format: Format): void;
}

export interface Studio {
  el: HTMLElement;
  /** Where the field's cells go: the calendar inside the preview, or nowhere. */
  targets(): Target[];
  play(): void;
}

const remember = (key: string, value: { t: string; f: string }) => {
  try {
    sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The choice still applies on this page.
  }
};
const recall = (key: string): { t?: string; f?: string } => {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? "{}") as { t?: string; f?: string };
  } catch {
    return {};
  }
};

const NETWORK_ICON: Record<string, string> = {
  x: '<path d="M3 3l10 10M13 3L3 13"/>',
  linkedin: '<rect x="2.5" y="6.2" width="2.2" height="7.3" fill="currentColor" stroke="none"/><circle cx="3.6" cy="3.6" r="1.4" fill="currentColor" stroke="none"/><path d="M7 13.5V6.2h2.1v1c.5-.8 1.3-1.2 2.3-1.2 1.8 0 2.6 1.1 2.6 3.1v4.4h-2.2V9.5c0-.9-.3-1.4-1.1-1.4-.9 0-1.5.6-1.5 1.7v3.7z" fill="currentColor" stroke="none"/>',
  bluesky: '<path d="M8 7.4C7 5.4 4.9 3.2 3.2 2.8c-1 .4-.4 3 .1 4 .5 1 1.6 1.3 2.9 1-1.8.5-2.3 1.5-1.3 2.6 1.9 2 2.8-.6 3.1-1.6.3 1 1.2 3.6 3.1 1.6 1-1.1.5-2.1-1.3-2.6 1.3.3 2.4 0 2.9-1 .5-1 1.1-3.6.1-4C11.1 3.2 9 5.4 8 7.4z" fill="currentColor" stroke="none"/>',
  threads: '<path d="M11 7.8c-.3-2.1-1.5-3.1-3.2-3.1-1.9 0-3.2 1.5-3.2 3.6 0 2.3 1.3 3.6 3.3 3.6 1.7 0 2.9-.8 2.9-2.1 0-1.8-2-2.1-3.3-1.9"/><path d="M11 7.8c1.6.4 2.2 1.4 2.2 2.6"/>',
};

const networkIcon = (id: string): HTMLElement => {
  const el = h("span", { class: "icon" });
  el.innerHTML = `<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${NETWORK_ICON[id] ?? ""}</svg>`;
  return el;
};

export function studio(spec: StudioSpec): Studio {
  const saved = recall(spec.storeKey);
  const known = (id: string | undefined) => spec.templates.find((t) => t.id === id)?.id;
  let template = known(spec.start.template) ?? known(saved.t) ?? spec.templates[0]!.id;
  let format = formatOf(spec.start.format === saved.f || !spec.start.format ? saved.f : spec.start.format);
  if (spec.start.format) format = formatOf(spec.start.format);
  let suspended = false;
  let last: { rect: Rect; scale: number } | null = null; // the calendar in the preview, and the preview's scale

  // ---- The preview ----
  const stage = h("div", { class: "studio-stage" });
  const frame = h("div", { class: "studio-frame" });
  stage.append(frame);
  let canvas: HTMLCanvasElement | null = null;
  let size = { w: 0, h: 0 };

  const phone = () => window.matchMedia("(max-width: 1099px)").matches;
  // The field only draws the calendar beside the panel; in one column the page scrolls, so the canvas draws it itself.
  const useField = () => !!spec.field && !phone();
  const fit = (f: Format) => {
    const aw = stage.clientWidth;
    const ah = phone() ? Math.min(window.innerHeight * 0.78, 9999) : stage.clientHeight;
    const s = Math.max(0, Math.min(aw / f.w, ah / f.h));
    return { w: Math.floor(f.w * s), h: Math.floor(f.h * s) };
  };

  const job = (t: string, f: Format, fieldCalendar = false): Job => {
    const j = spec.job(t, f);
    return j.kind === "single" ? { ...j, fieldCalendar } : j;
  };

  /** Draws the preview at the current template and format. */
  function redraw(animate: boolean) {
    const next = fit(format);
    if (next.w < 8) return;
    const fresh = h("canvas", { class: "studio-canvas", attrs: { role: "img", "aria-label": `Poster preview, ${spec.templates.find((t) => t.id === template)?.label ?? ""}, ${format.label}` } });
    const plan = paintInto(fresh, job(template, format, useField()), next.w);
    last = plan?.calendar ? { rect: plan.calendar, scale: next.w / format.w } : null;
    const old = canvas;
    const prev = size;
    size = next;
    canvas = fresh;
    frame.append(fresh);
    const fade = animate && !reduced() && old;
    if (fade) {
      fresh.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300, easing: "ease-out", fill: "both" });
      old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: "forwards" }).finished.then(() => old.remove(), () => old.remove());
      if (prev.w && (prev.w !== next.w || prev.h !== next.h)) {
        frame.animate([{ width: `${prev.w}px`, height: `${prev.h}px` }, { width: `${next.w}px`, height: `${next.h}px` }], { duration: 420, easing: spring(MOTION.spring.stiffness, MOTION.spring.damping), fill: "none" });
      }
    } else old?.remove();
    frame.style.width = `${next.w}px`;
    frame.style.height = `${next.h}px`;
  }

  /** The field lets go while the layout changes, then takes the calendar again. */
  function relayout(animate: boolean) {
    redraw(animate);
    if (!spec.field) return;
    if (!useField()) {
      spec.onLayout();
      return;
    }
    suspended = true;
    spec.onLayout();
    window.setTimeout(
      () => {
        suspended = false;
        spec.onLayout();
      },
      animate && !reduced() ? 420 : 0,
    );
  }

  // ---- The panel ----
  const section = (title: string, ...children: Node[]) => h("section", { class: "panel-sec" }, h("h3", { class: "panel-title", text: title }), ...children);

  const tiles: HTMLButtonElement[] = [];
  const grid = h("div", { class: "tpl-grid", attrs: { role: "group", "aria-label": "Template" } });
  const drawTiles = () => {
    spec.templates.forEach((t, i) => {
      const tile = tiles[i]!;
      const c = tile.querySelector("canvas")!;
      const w = Math.min(100, (100 * format.w) / format.h);
      paintInto(c, job(t.id, format), w);
    });
  };
  spec.templates.forEach((t) => {
    const tile = h("button", { class: "tpl", attrs: { type: "button", "aria-pressed": "false", "aria-label": t.label } }, h("span", { class: "tpl-art" }, h("canvas")), h("span", { class: "tpl-name caption", text: t.label }));
    tile.addEventListener("click", () => choose(t.id, format));
    tiles.push(tile);
    grid.append(tile);
  });

  const chips = h("div", { class: "chips", attrs: { role: "group", "aria-label": "Format" } });
  const chipEls = FORMATS.map((f) => {
    const chip = h("button", { class: "chip", text: f.label, attrs: { type: "button", "aria-pressed": "false", title: `${f.w}×${f.h} · ${f.note}` } });
    chip.addEventListener("click", () => choose(template, f));
    chips.append(chip);
    return chip;
  });

  const syncChoice = () => {
    tiles.forEach((tile, i) => tile.setAttribute("aria-pressed", String(spec.templates[i]!.id === template)));
    chipEls.forEach((chip, i) => chip.setAttribute("aria-pressed", String(FORMATS[i]!.id === format.id)));
    posts.forEach(({ a, net }) => (a.href = net.href(spec.text, spec.url(template, format))));
    remember(spec.storeKey, { t: template, f: format.id });
    spec.onChoice?.(template, format);
  };

  function choose(t: string, f: Format) {
    if (t === template && f.id === format.id) return;
    const formatChanged = f.id !== format.id;
    template = t;
    format = f;
    syncChoice();
    if (formatChanged) drawTiles();
    relayout(true);
  }

  // Share: every action confirms in place, in muted text beside its button.
  const timers = new WeakMap<HTMLElement, number>();
  const say = (el: HTMLElement, msg: string) => {
    el.textContent = msg;
    clearTimeout(timers.get(el));
    timers.set(el, window.setTimeout(() => (el.textContent = ""), 2600));
  };
  const makeBlob = () => renderBlob(job(template, format));

  const canShare = canShareFiles();
  const actionRow = (label: string, cls: string, run: (note: HTMLElement) => Promise<void> | void, extra = ""): { row: HTMLElement; btn: HTMLButtonElement } => {
    const btn = h("button", { class: `btn ${cls}`, text: label, attrs: { type: "button" } });
    const note = h("span", { class: "confirm caption", attrs: { role: "status" } });
    btn.addEventListener("click", () => void Promise.resolve(run(note)).catch(() => say(note, "Couldn't do that")));
    return { row: h("div", { class: `act ${extra}`.trim() }, btn, note), btn };
  };
  const doShare = async (note: HTMLElement) => {
    const blob = await makeBlob();
    const file = new File([blob], spec.file(template, format), { type: "image/png" });
    try {
      await navigator.share({ files: [file], text: spec.text, url: spec.url(template, format) });
    } catch (e) {
      if ((e as Error).name !== "AbortError") throw e;
    }
    void note;
  };
  const doSave = async (note: HTMLElement) => {
    say(note, "Drawing…");
    download(await makeBlob(), spec.file(template, format));
    say(note, "Saved");
  };
  const doCopyImage = async (note: HTMLElement) => {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": makeBlob() })]);
    say(note, "Copied");
  };
  const doCopyLink = async (note: HTMLElement) => {
    const url = spec.url(template, format);
    try {
      await navigator.clipboard.writeText(url);
      say(note, "Copied");
    } catch {
      say(note, url); // clipboard blocked: show it so it can be copied by hand
    }
  };

  const shareRow = canShare ? actionRow("Share…", "btn-primary", doShare, "act-share") : null;
  const saveRow = actionRow("Save image", canShare ? "btn-ghost" : "btn-primary", doSave, "act-save");
  const copyImg = canCopyImage() ? actionRow("Copy image", "btn-ghost", doCopyImage) : null;
  const copyLink = actionRow("Copy link", "btn-ghost", doCopyLink);
  const shareList = h("div", { class: "acts" }, ...[shareRow, saveRow, copyImg, copyLink].filter((x): x is NonNullable<typeof x> => !!x).map((x) => x.row));

  const posts = NETWORKS.map((net) => ({
    net,
    a: h("a", { class: "btn btn-ghost post", attrs: { target: "_blank", rel: "noopener noreferrer", href: "#" } }, networkIcon(net.id), h("span", { text: net.label })),
  }));
  const postGrid = h("div", { class: "post-grid" }, ...posts.map((p) => p.a));

  // "Compare with someone" lives in the panel: a normal field and a real button.
  const status = h("p", { class: "status caption", attrs: { role: "status" } });
  let ask: HTMLFormElement | null = null;
  if (spec.compare) {
    const input = h("input", { attrs: { name: "other", placeholder: "username", autocomplete: "off", autocapitalize: "off", spellcheck: "false", "aria-label": "Second GitHub username", maxlength: "40" } });
    const go = h("button", { class: "btn btn-accent", text: "Compare", attrs: { type: "submit" } });
    go.disabled = true;
    input.addEventListener("input", () => (go.disabled = nameOf(input) === ""));
    ask = h("form", { class: "panel-ask", attrs: { hidden: "", novalidate: "" } }, h("label", { class: "input-wrap" }, h("span", { class: "at mono", text: "@" }), input), go);
    ask.addEventListener("submit", (e) => {
      e.preventDefault();
      const login = nameOf(input);
      if (!isLogin(login)) {
        status.textContent = ERROR_COPY.invalid;
        return;
      }
      spec.compare!(login);
    });
  }
  const quiet = h("div", { class: "panel-links" });
  if (spec.compare) {
    const b = h("button", { class: "link link-quiet", text: "Compare with someone", attrs: { type: "button", "aria-expanded": "false" } });
    b.addEventListener("click", () => {
      ask!.hidden = !ask!.hidden;
      b.setAttribute("aria-expanded", String(!ask!.hidden));
      if (!ask!.hidden) ask!.querySelector("input")!.focus();
    });
    quiet.append(b);
  }
  for (const l of spec.links) {
    if (l.hidden) continue;
    const b = h("button", { class: "link link-quiet", text: l.label, attrs: { type: "button" } });
    b.addEventListener("click", l.run);
    quiet.append(b);
  }

  const panel = h("div", { class: "studio-panel" }, section("Template", grid), section("Format", chips), section("Share", shareList), section("Post to", postGrid), ...(ask ? [ask] : []), status, quiet);

  // The phone's sticky bar: the two actions that matter, wired to the same drawing.
  const bar = h("div", { class: "studio-bar" });
  for (const x of [canShare ? actionRow("Share…", "btn-primary", doShare) : null, actionRow("Save image", canShare ? "btn-ghost" : "btn-primary", doSave)]) if (x) bar.append(x.row);

  const el = h("div", { class: "studio", attrs: { "data-interactive": "1" } }, stage, panel, bar);

  // ---- Layout and life ----
  const watch = new ResizeObserver(() => {
    if (!el.isConnected) return;
    const next = fit(format);
    if (next.w !== size.w || next.h !== size.h) relayout(false);
  });
  watch.observe(stage);
  onTheme(() => {
    if (!el.isConnected) return;
    redraw(false);
    drawTiles();
  });
  syncChoice();
  void ensureFonts().then(() => {
    if (!el.isConnected && !stage.isConnected) return;
    drawTiles();
    relayout(false);
  });
  void spec.ready?.then(() => {
    drawTiles();
    redraw(false);
  });
  requestAnimationFrame(() => {
    drawTiles();
    relayout(false);
  });

  return {
    el,
    targets() {
      if (suspended || !last || !spec.field || !useField() || !canvas) return [];
      const c = canvas.getBoundingClientRect();
      const r = last.rect;
      return spec.field({ x: c.left + r.x * last.scale, y: c.top + r.y * last.scale, w: r.w * last.scale, h: r.h * last.scale });
    },
    play() {
      redraw(false); // the preview exists before the field looks for the calendar inside it
      rise(frame, 0, 0);
      riseAll([...panel.children, bar], 160, 60);
    },
  };
}
