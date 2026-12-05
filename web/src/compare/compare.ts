// compare/ owns the side-by-side comparison of two people: its flow and its scenes.
// The comparison flow: the route, the form that asks for two names, the loader and the
// player. It owns its own canvas and field (two years of cells) so the story's field is untouched.

import "../styles/compare.css";
import { ERROR_COPY, RecapError, isLogin, loadRecap, type Recap } from "../data/api";
import { track } from "../data/analytics";
import { PeopleField, peopleGroup } from "../ui/people";
import { h, reduced, rise, riseAll } from "../ui/anim";
import { Field } from "../field/field";
import { icon } from "../ui/icons";
import { boxOf } from "../field/layouts";
import { ambient } from "../field/ambient";
import { playScenes } from "../story/player";
import { onTheme } from "../ui/theme";
import { compareHref, type Pair } from "../data/compare-data";
import { CELLS, lines } from "../field/compare-layouts";
import { compareScenes, dayRank } from "./compare-scenes";

const MIN_LOADER_MS = 1100;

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
  header(current?: "compare"): HTMLElement;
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
  field?.shimmer(false);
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
  if (parts.length > 1 && parts.every((x) => x.kind === parts[0]!.kind && x.kind !== "not-found" && x.kind !== "organization")) {
    return `${parts.map((x) => `@${x.login}`).join(" and ")}: ${parts[0]!.text}`;
  }
  return parts.map((x) => (x.kind === "not-found" ? `We couldn't find @${x.login} on GitHub.` : x.kind === "organization" ? `@${x.login} is an organization. Use a person's username.` : `@${x.login}: ${x.text}`)).join(" ");
}

// ---- Entry control on the landing page: "Compare two people" adds a second field ----

export function compareControl(
  form: HTMLFormElement,
  firstField: PeopleField,
  launch: HTMLButtonElement,
  year?: { select: HTMLSelectElement; latest: () => number },
): { button: HTMLButtonElement; second(): string | null; refresh(): void } {
  const first = firstField.input;
  const input = h("input", {
    attrs: {
      name: "who2",
      placeholder: "second username",
      autocomplete: "off", type: "search", enterkeyhint: "go", "data-1p-ignore": "", "data-lpignore": "true", "data-form-type": "other", 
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
  let refresh = () => {};
  const second = new PeopleField(input, wrap, () => refresh());
  // One caption line for each name, in the form's own grid under its field.
  firstField.line.classList.add("line-a");
  second.line.classList.add("line-b");
  form.append(firstField.line, second.line);
  const say = (text: string) => {
    const msg = form.parentElement?.querySelector<HTMLElement>(".form-msg");
    msg?.replaceChildren(...(text ? [icon("alert"), h("span", { text })] : []));
  };
  // Launch, or Compare once the second field is there, waits for every name it needs.
  const group = peopleGroup({ fields: () => (on ? [firstField, second] : [firstField]), button: launch, form, say, year });
  refresh = group.refresh;
  button.addEventListener("click", () => {
    on = !on;
    form.classList.toggle("is-compare", on);
    button.setAttribute("aria-expanded", String(on));
    button.textContent = on ? "Just one person" : "Compare two people";
    launch.textContent = on ? "Compare" : "Launch";
    refresh();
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
  return { button, second: () => (on ? second.login() : null), refresh: () => group.refresh() };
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
  const bad = [a, b].filter((x): x is string => x !== null && !isLogin(x));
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
    track("compare_launched", { year: route.year ?? host.thisYear(), past_year: route.year !== null && route.year < host.thisYear() });
    const rowA = h("div", { class: "slot loader-row", attrs: { "data-clear": "", "aria-hidden": "true" } });
    const rowB = h("div", { class: "slot loader-row", attrs: { "data-clear": "", "aria-hidden": "true" } });
    const text = h("p", { class: "lede loader-line", text: `Reading ${route.year ?? host.thisYear()} for @${la} and @${lb}` });
    const el = h("div", { class: "page" }, host.header("compare"), h("main", { class: "loading", attrs: { role: "status" } }, h("div", { class: "loader-pair" }, rowA, rowB), text), host.footer());
    host.app.replaceChildren(el);
    rise(text, 0);
    const targets = () => lines(boxOf(rowA), boxOf(rowB));
    f.to(targets(), { spread: 400, rank: dayRank });
    f.shimmer(true);
    ambient.loading(true);
    const watch = new ResizeObserver(() => f.to(targets(), { spread: 0 }));
    watch.observe(rowA);
    teardown = () => watch.disconnect();

    const done = await Promise.allSettled([
      loadRecap(la, route.year, ctl.signal),
      loadRecap(lb, route.year, ctl.signal),
      new Promise((r) => setTimeout(r, MIN_LOADER_MS)),
    ]);
    ambient.loading(false);
    if (stopped) {
      f.shimmer(false);
      return;
    }
    watch.disconnect();
    const [ra, rb] = done;
    const failed = [
      { login: la, result: ra },
      { login: lb, result: rb },
    ].flatMap((x) => (x.result.status === "rejected" ? [{ login: x.login, error: x.result.reason as unknown }] : []));
    if (ra.status !== "fulfilled" || rb.status !== "fulfilled") {
      f.shimmer(false);
      f.to([], { spread: 0 });
      for (const x of failed) track("recap_failed", { reason: x.error instanceof RecapError ? x.error.kind : "network", compare: true });
      const message = failureText(failed);
      history.replaceState(null, "", compareUrl(la, lb, route.year));
      teardown = form(host, { a: la, b: lb, year: route.year, error: message });
      return;
    }
    const pair: Pair = { a: ra.value as Recap, b: rb.value as Recap };
    ambient.years([pair.a, pair.b]);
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
        name: `who-${who}`,
        placeholder: who === "a" ? "first username" : "second username",
        autocomplete: "off", type: "search", enterkeyhint: "go", "data-1p-ignore": "", "data-lpignore": "true", "data-form-type": "other", 
        autocapitalize: "off",
        spellcheck: "false",
        "aria-label": label,
        maxlength: "40",
        required: "",
      },
    });
    input.value = value;
    return { input, wrap: h("label", { class: who === "b" ? "input-wrap input-second" : "input-wrap" }, h("i", { class: `who-dot is-${who}`, attrs: { "aria-hidden": "true" } }), h("span", { class: "at mono", text: "@" }), input) };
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
  // Compare waits until both names are found and are two different people.
  let refresh = () => {};
  const pa = new PeopleField(fa.input, fa.wrap, () => refresh());
  const pb = new PeopleField(fb.input, fb.wrap, () => refresh());
  refresh = peopleGroup({ fields: () => [pa, pb], button: go, form: f, say, year: { select: year, latest: () => host.thisYear() } }).refresh;
  refresh();
  pa.line.classList.add("line-a");
  pb.line.classList.add("line-b");
  f.append(pa.line, pb.line);
  const back = h("a", { class: "link", attrs: { href: "/" }, text: "Back to one person" });
  const more = h("p", { class: "land-more caption" }, back, ".");
  host.app.replaceChildren(h("div", { class: "page" }, host.header("compare"), h("main", { class: "land" }, title, f, msg, more), host.footer()));
  riseAll([title, f, msg, more], 0, 80);
  if (!reduced()) (s.focusSecond || s.a ? (s.b ? fa.input : fb.input) : fa.input).focus({ preventScroll: true });

  f.addEventListener("submit", (e) => {
    e.preventDefault();
    const la = pa.login();
    const lb = pb.login();
    const bad = [la, lb].filter((x) => !isLogin(x));
    if (bad.length) {
      say(bad.map((x) => (x ? invalidText(x) : ERROR_COPY.invalid)).join(" "));
      (isLogin(la) ? fb.input : fa.input).focus();
      return;
    }
    if (la.toLowerCase() === lb.toLowerCase()) {
      say("Pick two different people.");
      return;
    }
    if (go.disabled) return;
    const picked = Number(year.value);
    host.go(compareUrl(la, lb, picked === host.thisYear() ? null : picked));
  });
  back.addEventListener("click", (e) => {
    e.preventDefault();
    host.go("/");
  });
  return () => {};
}

// ---- The player: the story's, on the comparison's field ----

function play(host: Host, f: Field, pair: Pair, year: number | null): () => void {
  const labels = ["Face-off", "Totals", "Day by day", "Rhythm", "Languages", "Scorecard", "Compare poster"];
  const player = playScenes(host.app, {
    field: f,
    labels,
    onExit: () => host.go("/"),
    onScene: (index, scene, total) => track("scene_viewed", { scene, index, total, mode: "story", compare: true }),
    scenes: () =>
      compareScenes(pair, f, {
        swap: () => host.go(compareUrl(pair.b.login, pair.a.login, year)),
        others: () => host.go(`/compare/${encodeURIComponent(pair.a.login)}/`),
        back: () => host.go(`/${encodeURIComponent(pair.a.login)}${year ? `?year=${year}` : ""}`),
      }),
  });
  retarget = player.refresh; // a theme change moves the ghost alpha, so the targets are rebuilt
  return player.stop;
}
