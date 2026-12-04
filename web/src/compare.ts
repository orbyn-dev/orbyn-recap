// The comparison flow: the route, the form that asks for two names, the loader and the
// player. It owns its own canvas and field (two years of cells) so the story's field is untouched.

import "./compare.css";
import { ERROR_COPY, RecapError, loadRecap, type Recap } from "./api";
import { fadeOut, h, reduced, rise, riseAll } from "./anim";
import { Field } from "./field";
import { icon } from "./icons";
import { boxOf } from "./layouts";
import { onTheme, themeSwitch } from "./theme";
import { compareHref, type Pair } from "./compare-data";
import { CELLS, lines } from "./compare-layouts";
import { compareScenes, dayRank, type CompareScene } from "./compare-scenes";

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const MIN_LOADER_MS = 1100;
const HOLD_MS = 220;

export interface CompareRoute {
  a: string;
  b: string | null; // null: ask for the second name
  year: number | null;
}

/** What the comparison needs from the page around it. */
export interface Host {
  app: HTMLElement;
  /** The newest year the server offers. */
  thisYear(): number;
  header(): HTMLElement;
  footer(): HTMLElement;
  /** Moves to another URL inside the site and shows it. */
  go(url: string): void;
  /** Lets the story's own cells go before ours appear. */
  clearField(): void;
}

/** `/compare/{a}` or `/compare/{a}/{b}`, already decoded. Anything else is not ours. */
export function parseCompare(path: string, year: number | null): CompareRoute | null {
  const m = /^compare\/([^/]+)(?:\/([^/]+))?$/i.exec(path);
  return m ? { a: m[1]!, b: m[2] ?? null, year } : null;
}

export const compareUrl = (a: string, b: string, year: number | null) => compareHref(a, b, year);

// ---- The field: one instance, its own canvas, made the first time it is needed. ----

let field: Field | null = null;
let canvas: HTMLCanvasElement | null = null;
let retarget: (() => void) | null = null;

function ensureField(): Field {
  if (!field) {
    canvas = h("canvas", { attrs: { id: "field-compare", "aria-hidden": "true" } });
    document.body.append(canvas);
    field = new Field(canvas, CELLS);
    // The theme changes colours and the ghost alpha; the cells and their targets follow.
    onTheme(() => {
      field?.readPalette();
      retarget?.();
    });
  }
  canvas!.hidden = false;
  return field;
}

function releaseField() {
  retarget = null;
  field?.to([], { spread: 0 });
  if (canvas) canvas.hidden = true;
}

// ---- Errors that name the login ----

function failureText(failed: { login: string; error: unknown }[]): string {
  const parts = failed.map(({ login, error }) => {
    const kind = error instanceof RecapError ? error.kind : "network";
    const text = error instanceof RecapError ? error.message : ERROR_COPY.network;
    return { login, kind, text };
  });
  if (parts.length > 1 && parts.every((x) => x.kind === parts[0]!.kind && x.kind !== "not-found")) {
    return `${parts.map((x) => `@${x.login}`).join(" and ")}: ${parts[0]!.text}`;
  }
  return parts.map((x) => (x.kind === "not-found" ? `We couldn't find @${x.login} on GitHub.` : `@${x.login}: ${x.text}`)).join(" ");
}

// ---- Entry control on the landing page: "Compare two people" adds a second field ----

export function compareControl(
  form: HTMLFormElement,
  first: HTMLInputElement,
  launch: HTMLButtonElement,
): { button: HTMLButtonElement; second(): string | null } {
  const input = h("input", {
    attrs: {
      name: "login2",
      placeholder: "second username",
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: "false",
      "aria-label": "Second GitHub username",
      maxlength: "40",
    },
  });
  const wrap = h("label", { class: "input-wrap input-second" }, h("i", { class: "who-dot is-b", attrs: { "aria-hidden": "true" } }), h("span", { class: "at mono", text: "@" }), input);
  const button = h("button", { class: "link link-btn", text: "Compare two people", attrs: { type: "button", "aria-expanded": "false" } });
  const dotA = h("i", { class: "who-dot is-a", attrs: { "aria-hidden": "true" } });
  let on = false;
  button.addEventListener("click", () => {
    on = !on;
    form.classList.toggle("is-compare", on);
    button.setAttribute("aria-expanded", String(on));
    button.textContent = on ? "Just one person" : "Compare two people";
    launch.textContent = on ? "Compare" : "Launch";
    if (on) {
      const firstWrap = first.closest(".input-wrap");
      firstWrap?.insertAdjacentElement("afterend", wrap);
      firstWrap?.prepend(dotA);
      input.focus();
    } else {
      wrap.remove();
      dotA.remove();
    }
  });
  return { button, second: () => (on ? input.value.trim().replace(/^@/, "") : null) };
}

// ---- The route ----

export function showCompare(route: CompareRoute, host: Host): () => void {
  const ctl = new AbortController();
  let teardown: () => void = () => {};
  let stopped = false;
  host.clearField();
  document.title = "Compare · Orbyn Recap";

  const stop = () => {
    stopped = true;
    ctl.abort();
    teardown();
    releaseField();
    document.title = "Orbyn Recap";
  };

  const a = route.a.replace(/^@/, "");
  const b = route.b?.replace(/^@/, "") ?? null;
  const bad = [a, b].filter((x): x is string => x !== null && !LOGIN.test(x));
  if (b === null) {
    teardown = form(host, { a, b: "", year: route.year, error: bad.includes(a) ? invalidText(a) : "", focusSecond: true });
  } else if (bad.length) {
    teardown = form(host, { a, b, year: route.year, error: bad.map(invalidText).join(" ") });
  } else if (a.toLowerCase() === b.toLowerCase()) {
    teardown = form(host, { a, b, year: route.year, error: "Pick two different people." });
  } else {
    void load(a, b);
  }

  async function load(la: string, lb: string) {
    const f = ensureField();
    const rowA = h("div", { class: "slot loader-row", attrs: { "aria-hidden": "true" } });
    const rowB = h("div", { class: "slot loader-row", attrs: { "aria-hidden": "true" } });
    const text = h("p", { class: "lede loader-line", text: `Reading ${route.year ?? host.thisYear()} for @${la} and @${lb}` });
    const el = h("div", { class: "page" }, host.header(), h("main", { class: "loading", attrs: { role: "status" } }, h("div", { class: "loader-pair" }, rowA, rowB), text), host.footer());
    host.app.replaceChildren(el);
    rise(text, 0);
    const targets = () => lines(boxOf(rowA), boxOf(rowB));
    f.to(targets(), { spread: 400, rank: dayRank });
    f.shimmer(true);
    const watch = new ResizeObserver(() => f.to(targets(), { spread: 0 }));
    watch.observe(rowA);
    teardown = () => watch.disconnect();

    const done = await Promise.allSettled([
      loadRecap(la, route.year, ctl.signal),
      loadRecap(lb, route.year, ctl.signal),
      new Promise((r) => setTimeout(r, MIN_LOADER_MS)),
    ]);
    if (stopped) return;
    watch.disconnect();
    const [ra, rb] = done;
    const failed = [
      { login: la, result: ra },
      { login: lb, result: rb },
    ].flatMap((x) => (x.result.status === "rejected" ? [{ login: x.login, error: x.result.reason as unknown }] : []));
    if (ra.status !== "fulfilled" || rb.status !== "fulfilled") {
      f.shimmer(false);
      f.to([], { spread: 0 });
      const message = failureText(failed);
      history.replaceState(null, "", compareUrl(la, lb, route.year));
      teardown = form(host, { a: la, b: lb, year: route.year, error: message });
      return;
    }
    const pair: Pair = { a: ra.value as Recap, b: rb.value as Recap };
    f.shimmer(false);
    document.title = `${pair.a.login} and ${pair.b.login} · ${pair.a.year} · Orbyn Recap`;
    teardown = play(host, f, pair, route.year);
  }

  return stop;
}

function invalidText(login: string): string {
  return `@${login}: ${ERROR_COPY.invalid}`;
}

// ---- The form that asks for two names ----

interface FormState {
  a: string;
  b: string;
  year: number | null;
  error: string;
  focusSecond?: boolean;
}

function form(host: Host, s: FormState): () => void {
  const years = Array.from({ length: 6 }, (_, i) => host.thisYear() - i);
  const title = h("h1", { class: "headline landing-title", text: s.a ? `Compare @${s.a.replace(/^@/, "")} with someone.` : "Compare two years on GitHub." });
  const field = (who: "a" | "b", value: string, label: string) => {
    const input = h("input", {
      attrs: {
        name: who,
        placeholder: who === "a" ? "first username" : "second username",
        autocomplete: "off",
        autocapitalize: "off",
        spellcheck: "false",
        "aria-label": label,
        maxlength: "40",
        required: "",
      },
    });
    input.value = value;
    return { input, wrap: h("label", { class: "input-wrap" }, h("i", { class: `who-dot is-${who}`, attrs: { "aria-hidden": "true" } }), h("span", { class: "at mono", text: "@" }), input) };
  };
  const fa = field("a", s.a, "First GitHub username");
  const fb = field("b", s.b, "Second GitHub username");
  const year = h("select", { class: "year", attrs: { name: "year", "aria-label": "Year" } });
  year.append(...years.map((y) => h("option", { text: String(y), attrs: { value: String(y) } })));
  year.value = String(s.year ?? host.thisYear());
  const go = h("button", { class: "btn btn-accent", text: "Compare", attrs: { type: "submit" } });
  const f = h("form", { class: "launcher compare-form", attrs: { novalidate: "" } }, fa.wrap, fb.wrap, year, go);
  const msg = h("p", { class: "form-msg", attrs: { role: "alert" } });
  const say = (text: string) => msg.replaceChildren(...(text ? [icon("alert"), h("span", { text })] : []));
  say(s.error);
  const back = h("a", { class: "link", attrs: { href: "/" }, text: "Back to one person" });
  const more = h("p", { class: "sample caption" }, back, ".");
  host.app.replaceChildren(h("div", { class: "page" }, host.header(), h("main", { class: "land" }, title, f, msg, more), host.footer()));
  riseAll([title, f, msg, more], 0, 80);
  if (!reduced()) (s.focusSecond || s.a ? (s.b ? fa.input : fb.input) : fa.input).focus({ preventScroll: true });

  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const la = fa.input.value.trim().replace(/^@/, "");
    const lb = fb.input.value.trim().replace(/^@/, "");
    const bad = [la, lb].filter((x) => !LOGIN.test(x));
    if (bad.length) {
      say(bad.map((x) => (x ? invalidText(x) : ERROR_COPY.invalid)).join(" "));
      (LOGIN.test(la) ? fb.input : fa.input).focus();
      return;
    }
    if (la.toLowerCase() === lb.toLowerCase()) {
      say("Pick two different people.");
      return;
    }
    const picked = Number(year.value);
    host.go(compareUrl(la, lb, picked === host.thisYear() ? null : picked));
  });
  back.addEventListener("click", (e) => {
    e.preventDefault();
    host.go("/");
  });
  return () => {};
}

// ---- The player ----

function play(host: Host, f: Field, pair: Pair, year: number | null): () => void {
  let current: CompareScene | null = null;
  let index = -1;
  let startedAt = 0;
  let spent = 0;
  let paused = false;
  let raf = 0;
  let disposed = false;

  const stage = h("div", { class: "stage" });
  const bar = h("div", { class: "progress", attrs: { role: "group", "aria-label": "Story progress" } });
  const pauseBtn = h("button", { class: "icon-btn", attrs: { type: "button", "aria-label": "Pause" } });
  const closeBtn = h("button", { class: "icon-btn", attrs: { type: "button", "aria-label": "Close story" } });
  closeBtn.append(icon("close"));
  const themeSlot = h("div", { class: "story-theme" });
  const top = h("div", { class: "story-top" }, bar, h("div", { class: "story-bar" }, themeSlot, h("div", { class: "story-buttons" }, pauseBtn, closeBtn)));
  const hint = h("p", { class: "story-hint caption", text: "Arrow keys to move. Space to pause. Escape to close." });
  const story = h("div", { class: "story" }, top, stage, hint);
  host.app.replaceChildren(story);

  const factories = compareScenes(pair, {
    swap: () => host.go(compareUrl(pair.b.login, pair.a.login, year)),
    others: () => host.go(`/compare/${encodeURIComponent(pair.a.login)}/`),
    back: () => host.go(`/${encodeURIComponent(pair.a.login)}${year ? `?year=${year}` : ""}`),
  });
  const labels = factories.map((make) => make().label);
  bar.replaceChildren(
    ...factories.map((_, i) => {
      const seg = h("button", { class: "seg", attrs: { type: "button", "aria-label": `Scene ${i + 1}: ${labels[i] ?? ""}` } }, h("i"));
      seg.addEventListener("click", () => go(i));
      return seg;
    }),
  );

  const syncPause = () => {
    pauseBtn.replaceChildren(icon(paused ? "play" : "pause"));
    pauseBtn.setAttribute("aria-label", paused ? "Play" : "Pause");
  };
  const setPaused = (p: boolean) => {
    if (p === paused) return;
    paused = p;
    if (p) spent += performance.now() - startedAt;
    else startedAt = performance.now();
    syncPause();
    stage.getAnimations({ subtree: true }).forEach((a) => (p ? a.pause() : a.play()));
  };

  const place = (spread?: number) => {
    if (!current || disposed) return;
    f.to(current.targets(), { spread: spread ?? current.spread, rank: current.rank ?? dayRank });
  };
  retarget = () => place(0);

  function go(next: number, force = false) {
    if (next < 0 || next >= factories.length || (next === index && !force)) return;
    index = next;
    const scene = factories[index]!();
    if (reduced()) scene.duration = 0;
    current = scene;
    paused = false;
    syncPause();
    spent = 0;
    startedAt = performance.now();
    [...bar.children].forEach((seg, i) => {
      seg.setAttribute("aria-current", String(i === index));
      (seg.firstElementChild as HTMLElement).style.transform = `scaleX(${i < index ? 1 : 0})`;
    });
    themeSlot.replaceChildren(...(scene.theme ? [themeSwitch()] : []));
    for (const old of stage.querySelectorAll(".scene:not(.leaving)")) {
      old.classList.add("leaving");
      old.getAnimations({ subtree: true }).forEach((a) => a.play());
      void fadeOut(old).then(() => old.remove());
    }
    stage.append(scene.el);
    place();
    scene.play();
  }

  const next = () => go(index + 1);
  const prev = () => go(index - 1);

  const tick = (now: number) => {
    const scene = current;
    if (scene && scene.duration > 0 && !paused) {
      const t = (spent + now - startedAt) / scene.duration;
      const fill = bar.children[index]?.firstElementChild as HTMLElement | undefined;
      if (fill) fill.style.transform = `scaleX(${Math.min(1, t)})`;
      if (t >= 1) next();
    }
    raf = requestAnimationFrame(tick);
  };

  let downAt = 0;
  let holdTimer = 0;
  const onButton = (e: Event) => (e.target as HTMLElement).closest("button, a, input, select");
  stage.addEventListener("pointerdown", (e) => {
    if (onButton(e)) return;
    downAt = performance.now();
    holdTimer = window.setTimeout(() => setPaused(true), HOLD_MS);
  });
  stage.addEventListener("pointerup", (e) => {
    clearTimeout(holdTimer);
    if (onButton(e) || !downAt) return;
    const held = performance.now() - downAt > HOLD_MS;
    downAt = 0;
    if (held) return setPaused(false);
    if (e.clientX / window.innerWidth < 0.3) prev();
    else next();
  });
  stage.addEventListener("pointercancel", () => {
    clearTimeout(holdTimer);
    downAt = 0;
    setPaused(false);
  });
  pauseBtn.addEventListener("click", () => setPaused(!paused));
  closeBtn.addEventListener("click", () => host.go("/"));

  const onKey = (e: KeyboardEvent) => {
    const inControl = (e.target as HTMLElement).closest("button, a, input, select");
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
    else if (e.key === " " && !inControl) {
      e.preventDefault();
      setPaused(!paused);
    } else if (e.key === "Escape") host.go("/");
  };
  window.addEventListener("keydown", onKey);
  const onHide = () => {
    if (document.hidden) setPaused(true);
  };
  document.addEventListener("visibilitychange", onHide);

  let lastSize = "";
  const watch = new ResizeObserver(() => {
    const size = `${stage.clientWidth}x${stage.clientHeight}`;
    if (lastSize && size !== lastSize) place(0);
    lastSize = size;
  });
  watch.observe(stage);
  void document.fonts.ready.then(() => place(0));

  syncPause();
  go(0);
  raf = requestAnimationFrame(tick);

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    clearTimeout(holdTimer);
    watch.disconnect();
    window.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", onHide);
  };
}
