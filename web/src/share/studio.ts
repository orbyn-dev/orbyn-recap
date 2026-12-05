// share/ owns the share studio and the poster it draws.
// The share studio: the final page. A live preview of the poster, the templates as live
// thumbnails, the formats, and every way to take it away. The preview, the thumbnails and the
// exported PNG all come from one drawing (poster/render.ts), so what you see is what you save.

import { ERROR_COPY, isLogin } from "../data/api";
import { flag, track } from "../data/analytics";
import { PeopleField, peopleGroup } from "../ui/people";
import { MOTION, h, reduced, rise, riseAll, spring } from "../ui/anim";
import type { Target } from "../field/field";
import type { Job } from "./poster/job";
import { ensureFonts, paintInto, renderBlob } from "./poster/render";
import { LOGOS } from "./poster/logos";
import { NETWORKS, canCopyImage, canShareFiles, download, isApplePhoneOrTablet, saveViaSheet } from "./poster/share";
import { FORMATS, formatOf, type Format, type Rect, type TemplateInfo } from "./poster/spec";
import { onTheme } from "../ui/theme";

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
  /** Clears the field at once, when the calendar has been handed to the slot. */
  release?(): void;
  text: string;
  url(template: string, format: Format): string;
  file(template: string, format: Format): string;
  links: { label: string; run(): void; hidden?: boolean }[];
  /** "Compare with someone" for a single person. Absent on the compare page. */
  compare?: (login: string) => void;
  /** Called when the choice changes, so the address can carry it. */
  onChoice?(template: string, format: Format): void;
  /** An extra panel section after Format (what the poster shows). */
  options?: { title: string; el: HTMLElement };
}

export interface Studio {
  el: HTMLElement;
  /** Where the field's cells go: the calendar inside the preview, or nowhere. */
  targets(): Target[];
  play(): void;
  /** Puts a quiet row in the panel above its links, where it takes up free room. False when this studio is no longer on the page. */
  addToPanel(row: HTMLElement): boolean;
  /** Draws again after something `job` reads has changed. */
  refresh(): void;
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

const networkIcon = (id: string): HTMLElement => {
  const el = h("span", { class: "icon" });
  el.innerHTML = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="${LOGOS[id] ?? ""}"/></svg>`;
  return el;
};

/** The studio whose page is scrolling the document, if any. */
let docOwner: HTMLElement | null = null;

export function studio(spec: StudioSpec): Studio {
  const saved = recall(spec.storeKey);
  const known = (id: string | undefined) => spec.templates.find((t) => t.id === id)?.id;
  // Experiment `studio-default-template`: only for one person, and only when nothing has chosen a template.
  // Reading the flag sends the exposure, so it is read here and nowhere else.
  const chosen = known(spec.start.template) ?? known(saved.t);
  const experiment = chosen || !spec.compare ? undefined : flag("studio-default-template") === "test" ? known("depth") : undefined;
  let template = chosen ?? experiment ?? spec.templates[0]!.id;
  const posterProps = (extra: Record<string, string> = {}) => ({ ...extra, template, format: format.id, compare: !spec.compare });
  let format = formatOf(spec.start.format === saved.f || !spec.start.format ? saved.f : spec.start.format);
  if (spec.start.format) format = formatOf(spec.start.format);
  // The field flies the calendar's cells in, then hands them to the poster canvas, which draws the
  // same cells in the same place and moves with the page. After that the field lets go.
  let handed = false;
  let flightTimer = 0;
  const FLIGHT_MS = 1500;
  let last: { rect: Rect; scale: number } | null = null; // the calendar in the preview, and the preview's scale

  // ---- The preview ----
  const stage = h("div", { class: "studio-stage" });
  const frame = h("div", { class: "studio-frame" });
  stage.append(frame);
  let canvas: HTMLCanvasElement | null = null;
  let size = { w: 0, h: 0 };

  // While a studio is on show the document itself scrolls (no inner scrollbars); body stops being fixed to the window.
  const claim = () => {
    if (docOwner === stage) return;
    docOwner = stage;
    document.documentElement.classList.add("doc-scroll");
    window.scrollTo(0, 0);
  };
  const release = () => {
    if (docOwner !== stage) return;
    docOwner = null;
    document.documentElement.classList.remove("doc-scroll");
  };
  const phone = () => window.matchMedia("(max-width: 1099px)").matches;
  // The field only draws the calendar beside the panel; in one column the page scrolls, so the canvas draws it itself.
  const useField = () => !!spec.field && !handed;
  const fit = (f: Format) => {
    const aw = stage.clientWidth;
    // The page scrolls, so the preview fits the window rather than its own column: the window less the bar above and the footer below.
    const ah = phone() ? window.innerHeight * 0.78 : Math.max(240, window.innerHeight - 140);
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
    // The ambient grid keeps out of the poster's calendar: an empty box where the calendar sits.
    const clear = frame.querySelector<HTMLElement>(".poster-clear") ?? frame.appendChild(h("div", { class: "poster-clear", attrs: { "data-clear": "", "aria-hidden": "true" } }));
    if (last) Object.assign(clear.style, { display: "block", left: `${last.rect.x * last.scale}px`, top: `${last.rect.y * last.scale}px`, width: `${last.rect.w * last.scale}px`, height: `${last.rect.h * last.scale}px` });
    else clear.style.display = "none";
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

  const onScroll = () => handOver(false);
  const handOver = (animate: boolean) => {
    if (handed) return;
    handed = true;
    clearTimeout(flightTimer);
    window.removeEventListener("scroll", onScroll, true);
    if (!el.isConnected) return; // the page has moved on; the field belongs to whatever is on show now
    redraw(animate);
    spec.release?.();
    spec.onLayout();
  };

  /** Draws, and while the cells are still arriving lets the field take the calendar's place. A change of layout during the flight finishes the hand-over at once. */
  function relayout(animate: boolean, initial = false) {
    if (!spec.field || handed) {
      redraw(animate);
      return;
    }
    if (flightTimer && !initial) {
      handOver(animate);
      return;
    }
    redraw(animate);
    spec.onLayout();
    if (!flightTimer) {
      flightTimer = window.setTimeout(() => handOver(false), FLIGHT_MS);
      window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    }
  }

  // ---- The panel ----
  const section = (title: string, ...children: Node[]) => h("section", { class: "panel-sec" }, h("h3", { class: "panel-title", text: title }), ...children);

  const tiles: HTMLButtonElement[] = [];
  const grid = h("div", { class: "tpl-grid", attrs: { role: "group", "aria-label": "Template" } });
  const drawTiles = () => {
    grid.style.setProperty("--ar", String(format.w / format.h));
    spec.templates.forEach((t, i) => {
      const tile = tiles[i]!;
      const c = tile.querySelector("canvas")!;
      paintInto(c, job(t.id, format), 140);
      c.style.width = "100%";
      c.style.height = "100%";
    });
  };
  spec.templates.forEach((t) => {
    const tile = h("button", { class: "tpl", attrs: { type: "button", "aria-pressed": "false", "aria-label": t.label } }, h("span", { class: "tpl-art" }, h("canvas")), h("span", { class: "tpl-name caption", text: t.label }));
    tile.addEventListener("click", () => {
      if (t.id !== template) track("poster_template_selected", { template: t.id, format: format.id, compare: !spec.compare });
      choose(t.id, format);
    });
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
    timers.set(el, window.setTimeout(() => (el.textContent = ""), 2400));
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
      track("poster_shared", { action: "share_sheet", ...posterProps() });
    } catch (e) {
      if ((e as Error).name !== "AbortError") throw e;
    }
    void note;
  };
  // On a phone, Save opens the share sheet with the image alone, so "Save Image" puts it in Photos.
  const viaSheet = saveViaSheet();
  const saveLabel = viaSheet && isApplePhoneOrTablet() ? "Save to Photos" : "Save image";
  const doSave = async (note: HTMLElement) => {
    say(note, "Drawing…");
    const blob = await makeBlob();
    const name = spec.file(template, format);
    if (viaSheet) {
      try {
        await navigator.share({ files: [new File([blob], name, { type: "image/png" })] });
        say(note, "");
        track("poster_shared", { action: "save", ...posterProps({ via: "sheet" }) });
        return;
      } catch (e) {
        if ((e as Error).name === "AbortError") return say(note, "");
        // Any other refusal: fall back to a plain download.
      }
    }
    download(blob, name);
    say(note, "Image saved");
    track("poster_shared", { action: "save", ...posterProps() });
  };
  const doCopyImage = async (note: HTMLElement) => {
    await navigator.clipboard.write([new ClipboardItem({ "image/png": makeBlob() })]);
    say(note, "Image copied");
    track("poster_shared", { action: "copy_image", ...posterProps() });
  };
  const doCopyLink = async (note: HTMLElement) => {
    const url = spec.url(template, format);
    try {
      await navigator.clipboard.writeText(url);
      say(note, "Link copied");
      track("poster_shared", { action: "copy_link", ...posterProps() });
    } catch {
      say(note, url); // clipboard blocked: show it so it can be copied by hand
    }
  };

  const shareRow = canShare ? actionRow("Share…", "btn-primary", doShare, "act-share") : null;
  const saveRow = actionRow(saveLabel, canShare ? "btn-ghost" : "btn-primary", doSave, "act-save");
  const copyImg = canCopyImage() ? actionRow("Copy image", "btn-ghost", doCopyImage) : null;
  const copyLink = actionRow("Copy link", "btn-ghost", doCopyLink);
  const shareList = h("div", { class: "acts" }, ...[shareRow, saveRow, copyImg, copyLink].filter((x): x is NonNullable<typeof x> => !!x).map((x) => x.row));

  const posts = NETWORKS.map((net) => ({
    net,
    a: h("a", { class: "btn btn-ghost post", attrs: { target: "_blank", rel: "noopener noreferrer", href: "#" } }, networkIcon(net.id), h("span", { text: net.label })),
  }));
  for (const { a, net } of posts) a.addEventListener("click", () => track("poster_shared", { action: "post", ...posterProps({ target: net.id }) }));
  const postGrid = h("div", { class: "post-grid" }, ...posts.map((p) => p.a));

  // "Compare with someone" lives in the panel: a normal field and a real button.
  const status = h("p", { class: "status caption", attrs: { role: "status" } });
  let ask: HTMLFormElement | null = null;
  if (spec.compare) {
    const input = h("input", { attrs: { name: "who-other", placeholder: "username", autocomplete: "off", type: "search", enterkeyhint: "go", "data-1p-ignore": "", "data-lpignore": "true", "data-form-type": "other",  autocapitalize: "off", spellcheck: "false", "aria-label": "Second GitHub username", maxlength: "40" } });
    const go = h("button", { class: "btn btn-accent", text: "Compare", attrs: { type: "submit" } });
    go.disabled = true;
    const wrap = h("label", { class: "input-wrap" }, h("span", { class: "at mono", text: "@" }), input);
    let refresh = () => {};
    const other = new PeopleField(input, wrap, () => refresh());
    ask = h("form", { class: "panel-ask", attrs: { hidden: "", novalidate: "" } }, wrap, go, other.line);
    refresh = peopleGroup({ fields: () => [other], button: go, form: ask, say: (t) => (status.textContent = t) }).refresh;
    refresh();
    ask.addEventListener("submit", (e) => {
      e.preventDefault();
      if (go.disabled) return;
      const login = other.login();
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

  const panel = h("div", { class: "studio-panel" }, section("Template", grid), section("Format", chips), ...(spec.options ? [section(spec.options.title, spec.options.el)] : []), section("Share", shareList), section("Post to", postGrid), ...(ask ? [ask] : []), status, quiet);

  // The phone's sticky bar: the two actions that matter, wired to the same drawing.
  const bar = h("div", { class: "studio-bar" });
  for (const x of [canShare ? actionRow("Share…", "btn-primary", doShare) : null, actionRow(saveLabel, canShare ? "btn-ghost" : "btn-primary", doSave)]) if (x) bar.append(x.row);

  const el = h("div", { class: "studio", attrs: { "data-interactive": "1" } }, stage, panel, bar);

  // ---- Layout and life ----
  const watch = new ResizeObserver(() => {
    if (!el.isConnected) return release();
    claim();
    const next = fit(format);
    if (next.w !== size.w || next.h !== size.h) relayout(false);
  });
  watch.observe(stage);
  window.addEventListener("resize", () => {
    if (!el.isConnected) return;
    const next = fit(format);
    if (next.w !== size.w || next.h !== size.h) relayout(false);
  });
  onTheme(() => {
    if (!el.isConnected) return;
    redraw(false);
    drawTiles();
  });
  syncChoice();
  void ensureFonts().then(() => {
    if (!el.isConnected && !stage.isConnected) return;
    drawTiles();
    relayout(false, true);
  });
  void spec.ready?.then(() => {
    drawTiles();
    redraw(false);
  });
  requestAnimationFrame(() => {
    drawTiles();
    relayout(false, true);
  });

  return {
    el,
    refresh() {
      syncChoice();
      drawTiles();
      relayout(true);
    },
    addToPanel(row) {
      if (!el.isConnected) return false;
      panel.insertBefore(row, quiet);
      return true;
    },
    targets() {
      if (!last || !spec.field || !useField() || !canvas) return [];
      const c = canvas.getBoundingClientRect();
      const r = last.rect;
      return spec.field({ x: c.left + r.x * last.scale, y: c.top + r.y * last.scale, w: r.w * last.scale, h: r.h * last.scale });
    },
    play() {
      claim();
      redraw(false); // the preview exists before the field looks for the calendar inside it
      if (reduced()) handOver(false); // no flight: the poster draws its own calendar at once
      rise(frame, 0, 0);
      riseAll([...panel.children, bar], 160, 60);
    },
  };
}
