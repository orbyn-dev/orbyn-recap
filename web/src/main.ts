import "@fontsource-variable/geist";
import "@fontsource/jetbrains-mono/400.css";
import "./tokens.css";
import "./style.css";

import { ERROR_COPY, RecapError, SAMPLE_LOGIN, isLogin, isSample, loadRecap, nameOf, serverYear, type Recap } from "./api";
import { avatarEl, loadAvatar } from "./avatar";
import { MOTION, h, reduced, rise, riseAll } from "./anim";
import { Field, type Target } from "./field";
import { icon } from "./icons";
import { blankYear, boxOf, calendar, line, type Year } from "./layouts";
import { compareControl, compareUrl, parseCompare, showCompare, type CompareRoute } from "./compare";
import { playStory } from "./story";
import { ambient, startAmbient } from "./ambient";
import { finalView, type FinalView } from "./summary";
import { initTheme, onTheme } from "./theme";
import { REPO_URL, onNavigate, siteNav, type NavPage } from "./nav";

initTheme();
const ambientField = startAmbient();
if (new URLSearchParams(location.search).has("ambient-cost")) (window as unknown as { __ambient: unknown }).__ambient = ambientField;

const app = document.getElementById("app")!;
// One cell for each day of a leap year; a common year leaves one cell unused.
const field = new Field(document.getElementById("field") as HTMLCanvasElement, 366);
onTheme(() => field.readPalette());

const MIN_LOADER_MS = 1100;

interface Route {
  login: string | null; // null means the sample
  year: number | null;
  /** The poster on its own, without the story. */
  card?: boolean;
  /** The studio's template and format, from the card page's address. */
  template?: string;
  format?: string;
}

let teardown: (() => void) | null = null;
let pending: AbortController | null = null;
let thisYear = new Date().getFullYear();
let sampleYear: Promise<Year> | null = null;

function parseRoute(): Route | CompareRoute | "home" {
  let path: string;
  try {
    path = decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g, ""));
  } catch {
    return "home"; // a malformed % escape is not a page
  }
  const parts = path.split("/");
  const year = Number(new URLSearchParams(location.search).get("year")) || null;
  const [first = "", second] = parts;
  if (!first) return "home";
  const pair = parseCompare(parts.join("/"), year);
  if (pair) return pair;
  const query = new URLSearchParams(location.search);
  const choice = { template: query.get("t") ?? undefined, format: query.get("f") ?? undefined };
  if (parts.length === 1 && first === "sample") return { login: null, year };
  if (parts.length === 2 && first === "sample" && second === "card") return { login: null, year, card: true, ...choice };
  if (parts.length === 1 && isLogin(first)) return { login: first, year };
  if (parts.length === 2 && second === "card" && isLogin(first)) return { login: first, year, card: true, ...choice };
  return "home";
}

function urlFor(r: Route): string {
  const base = r.login ? `/${r.login}` : "/sample";
  const path = r.card ? `${base}/card` : base;
  const query = new URLSearchParams();
  if (r.year) query.set("year", String(r.year));
  if (r.card && r.template) query.set("t", r.template);
  if (r.card && r.format) query.set("f", r.format);
  const text = query.toString();
  return text ? `${path}?${text}` : path;
}

/** The sample year's calendar, fetched once. If the server is down the cells rest empty. */
function sample(): Promise<Year> {
  sampleYear ??= loadRecap(null, null).catch(() => blankYear(thisYear));
  return sampleYear;
}

function leave() {
  teardown?.();
  teardown = null;
  pending?.abort();
  pending = null;
}

/** Keeps the cells on a slot while its size changes. Returns a stop function. */
function follow(slotEl: Element, targets: () => Target[]): () => void {
  let last = "";
  const watch = new ResizeObserver(() => {
    const b = boxOf(slotEl);
    const key = `${b.x}|${b.y}|${b.w}|${b.h}`;
    if (last && key !== last) field.to(targets(), { spread: 0 });
    last = key;
  });
  watch.observe(slotEl);
  return () => watch.disconnect();
}

/** The nav bar every page but the running story carries. */
function header(current?: NavPage): HTMLElement {
  return siteNav(current);
}

function footer(): HTMLElement {
  return h(
    "footer",
    { class: "foot" },
    h("span", { class: "caption", text: "Public GitHub data only. Nothing is stored." }),
    h("a", { class: "link caption", attrs: { href: REPO_URL }, text: "GitHub" }),
  );
}

function home(prefill = "", error = "", kind = "", pickedYear: number | null = null) {
  leave();
  const years = () => Array.from({ length: 6 }, (_, i) => thisYear - i);

  // The nav bar's Compare link opens this page with the second name ready and the first one focused.
  const asCompare = new URLSearchParams(location.search).has("compare");
  const title = h("h1", { class: "display landing-title", text: "Your year on GitHub, one day at a time." });
  const slot = h("div", { class: "slot slot-calendar landing-slot", attrs: { role: "img", "aria-label": "A sample year of contributions, one square for each day" } });
  const input = h("input", {
    attrs: {
      name: "login",
      placeholder: "username",
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: "false",
      "aria-label": "GitHub username",
      maxlength: "40",
      required: "",
    },
  });
  input.value = prefill;
  const year = h("select", { class: "year", attrs: { name: "year", "aria-label": "Year" } });
  const fillYears = () => year.replaceChildren(...years().map((y) => h("option", { text: String(y), attrs: { value: String(y) } })));
  fillYears();
  if (pickedYear) {
    // A failed launch keeps the year that was asked for, even one the list does not offer.
    if (![...year.options].some((o) => o.value === String(pickedYear))) year.append(h("option", { text: String(pickedYear), attrs: { value: String(pickedYear) } }));
    year.value = String(pickedYear);
  }
  const launch = h("button", { class: "btn btn-accent", text: "Launch", attrs: { type: "submit" } });
  // Launch waits for a name: disabled while the field is empty, updated live.
  const syncLaunch = () => {
    launch.disabled = nameOf(input) === "";
  };
  input.addEventListener("input", syncLaunch);
  syncLaunch();
  const form = h("form", { class: "launcher", attrs: { novalidate: "" } }, h("label", { class: "input-wrap" }, h("span", { class: "at mono", text: "@" }), input), h("span", { class: "select" }, year, icon("chevron")), launch);
  const msg = h("p", { class: "form-msg", attrs: { role: "alert" } });
  const showError = (text: string) => {
    msg.replaceChildren(...(text ? [icon("alert"), h("span", { text })] : []));
    // The error fades in over 150ms, linear: no shake, no movement, no colour pulse.
    if (text) msg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.errorFadeMs, easing: "linear" });
  };
  showError(error);
  // A server with no GitHub token cannot read anyone, so the error offers the sample as a button.
  const watchSample = h("button", { class: "btn btn-ghost", text: "Watch the sample", attrs: { type: "button" } });
  watchSample.hidden = kind !== "no-token";
  const sampleLink = h("a", { class: "link", attrs: { href: "/sample" }, text: "Watch a sample" });
  const more = h("p", { class: "sample caption" }, sampleLink, h("span", { class: "tag", text: "Sample data" }));
  const compare = compareControl(form, input, launch);
  more.append(h("span", { class: "dot-sep", attrs: { "aria-hidden": "true" }, text: "·" }), compare.button);

  app.replaceChildren(h("div", { class: "page" }, header(asCompare ? "compare" : undefined), h("main", { class: "land" }, title, slot, h("div", { class: "land-actions" }, form, msg, watchSample, more)), footer()));

  if (asCompare) {
    compare.button.click();
    input.focus({ preventScroll: true });
  }
  riseAll([title, form, msg, more], 0, 80);
  const openSample = () => {
    history.pushState(null, "", "/sample");
    start({ login: null, year: null });
  };
  watchSample.addEventListener("click", openSample);
  let stopFollow = () => {};
  const mine = () => stopFollow();
  teardown = mine;
  void sample().then((demo) => {
    if (teardown !== mine) return; // another screen took over while the sample loaded
    const targets = () => calendar(demo, boxOf(slot));
    field.to(targets());
    field.shimmer(true);
    stopFollow = follow(slot, targets);
  });
  void serverYear().then((y) => {
    if (y === thisYear) return;
    thisYear = y;
    if (year.isConnected) fillYears();
  });
  if (!prefill && !reduced()) input.focus({ preventScroll: true });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const login = nameOf(input);
    if (!isLogin(login)) {
      showError(ERROR_COPY.invalid);
      input.focus();
      return;
    }
    const picked = Number(year.value);
    const route = { login, year: picked === thisYear ? null : picked };
    const other = compare.second();
    if (other !== null) {
      if (!isLogin(other)) return showError(ERROR_COPY.invalid);
      history.pushState(null, "", compareUrl(login, other, route.year));
      return void go();
    }
    history.pushState(null, "", urlFor(route));
    start(route);
  });
  sampleLink.addEventListener("click", (e) => {
    e.preventDefault();
    openSample();
  });
}

function loader(route: Route): { el: HTMLElement; slot: HTMLElement } {
  const who = route.login ? `@${route.login}` : "sample data";
  const slot = h("div", { class: "slot loader-slot", attrs: { "aria-hidden": "true" } });
  const text = h("p", { class: "lede loader-line", text: `Reading ${route.year ?? thisYear} for ${who}` });
  const line = h("div", { class: "loader-who" }, avatarEl({ login: route.login ?? SAMPLE_LOGIN }, 40), text);
  const el = h("div", { class: "page" }, header(), h("main", { class: "loading", attrs: { role: "status" } }, slot, line), footer());
  return { el, slot };
}

/** The share studio on its own, so a shared link opens straight on it. */
function card(recap: Recap, route: Route, onExit: () => void): () => void {
  const story = { login: route.login, year: route.year };
  const view: FinalView = finalView(
    recap,
    {
      replay: {
        label: "Watch the story",
        run: () => {
          history.pushState(null, "", urlFor(story));
          void start(story);
        },
      },
      restart: onExit,
      compare: (other) => compareHost.go(compareUrl(recap.login, other, route.year)),
    },
    {
      start: { template: route.template, format: route.format },
      onLayout: () => field.to(view.targets(), { spread: 520 }),
      release: () => field.release(),
      onChoice: (template, format) => history.replaceState(null, "", urlFor({ ...route, template, format: format.id })),
    },
  );
  app.replaceChildren(h("div", { class: "page" }, header(isSample(recap) ? "sample" : undefined), h("main", { class: "card-main" }, view.el), footer()));
  field.shimmer(false);
  view.play();
  field.to(view.targets(), { spread: 520 });
  return () => {};
}

async function start(route: Route) {
  leave();
  const ctl = new AbortController();
  pending = ctl;
  const screen = loader(route);
  app.replaceChildren(screen.el);
  rise(screen.el.querySelector(".loader-who")!, 0);
  if (route.login) void loadAvatar({ login: route.login }); // the face is drawn in days, so it should be ready first
  const targets = () => line(field.size, boxOf(screen.slot));
  field.to(targets(), { spread: 400 });
  field.shimmer(true);
  const stopFollow = follow(screen.slot, targets);
  ambient.loading(true);
  teardown = () => {
    stopFollow();
    ambient.loading(false);
  };

  try {
    // Hold the loader long enough that the row of days reads as a moment, not a flicker.
    const [recap] = await Promise.all([loadRecap(route.login, route.year, ctl.signal), new Promise((r) => setTimeout(r, MIN_LOADER_MS))]);
    if (ctl.signal.aborted) return;
    // Give the picture a moment more: the story opens with the face drawn in days.
    await Promise.race([loadAvatar(recap), new Promise((r) => setTimeout(r, 1200))]);
    if (ctl.signal.aborted) return;
    stopFollow();
    ambient.loading(false);
    ambient.years([recap]);
    document.title = `${recap.name ?? recap.login} · ${recap.year} · Orbyn Recap`;
    const leaveToHome = () => {
      history.pushState(null, "", "/");
      document.title = "Orbyn Recap";
      home(route.login ?? "");
    };
    teardown = route.card
      ? card(recap, route, leaveToHome)
      : playStory(app, recap, field, leaveToHome, (other) => compareHost.go(compareUrl(recap.login, other, route.year)));
  } catch (e) {
    ambient.loading(false);
    if ((e as Error).name === "AbortError") return;
    history.replaceState(null, "", "/");
    home(route.login ?? "", e instanceof RecapError ? e.message : ERROR_COPY.network, e instanceof RecapError ? e.kind : "", route.year);
  }
}

const compareHost = {
  app,
  thisYear: () => thisYear,
  header,
  footer,
  go: (url: string) => {
    history.pushState(null, "", url);
    go();
  },
  clearField: () => {
    field.shimmer(false);
    field.to([], { spread: 0 });
  },
};

function go() {
  const r = parseRoute();
  if (r === "home") home();
  else if ("a" in r) {
    leave();
    teardown = showCompare(r, compareHost);
  } else void start(r);
}

onNavigate((url) => compareHost.go(url));
window.addEventListener("popstate", go);
go();
