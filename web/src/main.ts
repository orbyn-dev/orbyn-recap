import "@fontsource-variable/geist";
import "@fontsource/jetbrains-mono/400.css";
import "./tokens.css";
import "./style.css";

import { ERROR_COPY, RecapError, isLogin, loadRecap, serverYear, type Recap } from "./api";
import { avatarEl, loadAvatar } from "./avatar";
import { MOTION, h, reduced, rise, riseAll } from "./anim";
import { Field, type Target } from "./field";
import { icon } from "./icons";
import { blankYear, boxOf, calendar, line } from "./layouts";
import { compareControl, compareUrl, parseCompare, showCompare, type CompareRoute } from "./compare";
import { PeopleField } from "./people";
import { playStory } from "./story";
import { fitCalendar } from "./scenes";
import { ambient, startAmbient } from "./ambient";
import { finalView, type FinalView } from "./summary";
import { initTheme, onTheme } from "./theme";
import { REPO_URL, onNavigate, siteNav, type NavPage } from "./nav";

initTheme();
const ambientField = startAmbient();
if (new URLSearchParams(location.search).has("ambient-cost")) (window as unknown as { __ambient: unknown }).__ambient = ambientField;

const app = document.getElementById("app")!;

// Phones: while the on-screen keyboard is up, the page lives in the visible part of the window,
// so the field being typed in (and its suggestions) are never under the keyboard.
const vv = window.visualViewport;
if (vv) {
  const root = document.documentElement;
  const sync = () => {
    const open = vv.height < window.innerHeight - 120 && document.activeElement instanceof HTMLInputElement;
    root.classList.toggle("kb-open", open);
    root.style.setProperty("--vvh", `${Math.round(vv.height)}px`);
    root.style.setProperty("--vvt", `${Math.round(vv.offsetTop)}px`);
  };
  vv.addEventListener("resize", sync);
  vv.addEventListener("scroll", sync);
  document.addEventListener("focusin", () => setTimeout(sync, 50));
  document.addEventListener("focusout", () => setTimeout(sync, 50));
}
// One cell for each day of a leap year; a common year leaves one cell unused.
const field = new Field(document.getElementById("field") as HTMLCanvasElement, 366);
onTheme(() => field.readPalette());

const MIN_LOADER_MS = 1100;

interface Route {
  login: string;
  year: number | null;
  /** The poster on its own, without the story. */
  card?: boolean;
  /** Play the story as a game: a question before each scene. */
  guess?: boolean;
  /** The studio's template and format, from the card page's address. */
  template?: string;
  format?: string;
}

let teardown: (() => void) | null = null;
let pending: AbortController | null = null;
let thisYear = new Date().getFullYear();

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
  if (parts.length === 1 && isLogin(first)) return { login: first, year, guess: query.has("guess") };
  if (parts.length === 2 && second === "card" && isLogin(first)) return { login: first, year, card: true, ...choice };
  return "home";
}

function urlFor(r: Route): string {
  const base = `/${r.login}`;
  const path = r.card ? `${base}/card` : base;
  const query = new URLSearchParams();
  if (r.year) query.set("year", String(r.year));
  if (r.card && r.template) query.set("t", r.template);
  if (r.card && r.format) query.set("f", r.format);
  // The game flag leads: /name?guess&year=2025.
  const text = [r.guess && !r.card ? "guess" : "", query.toString()].filter(Boolean).join("&");
  return text ? `${path}?${text}` : path;
}

function leave() {
  teardown?.();
  teardown = null;
  pending?.abort();
  pending = null;
}

/** Keeps the cells on a slot while its size changes. Returns a stop function. */
function follow(slotEl: Element, targets: () => Target[]): () => void {
  // Cells live on a fixed canvas in window coordinates, so they move whenever the slot does:
  // a resize, a sibling growing, the fonts arriving late or the page scrolling.
  const keyOf = () => {
    const b = boxOf(slotEl);
    return `${b.x}|${b.y}|${b.w}|${b.h}`;
  };
  let last = keyOf();
  let raf = 0;
  const check = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!slotEl.isConnected) return;
      const key = keyOf();
      if (key === last) return;
      last = key;
      field.to(targets(), { spread: 0 });
    });
  };
  const watch = new ResizeObserver(check);
  watch.observe(slotEl);
  // The slot also moves when what is around it changes height (a caption, a second field): watch its siblings too.
  for (const sib of Array.from(slotEl.parentElement?.children ?? [])) if (sib !== slotEl) watch.observe(sib);
  document.addEventListener("scroll", check, { capture: true, passive: true });
  window.addEventListener("resize", check);
  void document.fonts?.ready.then(check);
  return () => {
    cancelAnimationFrame(raf);
    watch.disconnect();
    document.removeEventListener("scroll", check, { capture: true });
    window.removeEventListener("resize", check);
  };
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
    h(
      "span",
      { class: "foot-links" },
      h("a", { class: "link caption", attrs: { href: "/about" }, text: "About" }),
      h("a", { class: "link caption foot-gh", attrs: { href: REPO_URL }, text: "GitHub" }),
    ),
  );
}

function home(prefill = "", error = "", pickedYear: number | null = null, missing = false) {
  leave();
  const years = () => Array.from({ length: 6 }, (_, i) => thisYear - i);

  // /?compare opens this page with the second name ready and the first one focused.
  const asCompare = new URLSearchParams(location.search).has("compare");
  const title = h("h1", { class: "display landing-title", text: "Your year on GitHub, one day at a time." });
  const slot = h("div", { class: "slot landing-slot", attrs: { "data-clear": "", role: "img", "aria-label": "This year's calendar, one square for each day" } });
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
  // The quiet second way in: the same story, but you guess each fact before it shows.
  const guessFirst = h("button", { class: "btn btn-ghost btn-guess", text: "Guess first", attrs: { type: "submit" } });
  new MutationObserver(() => (guessFirst.disabled = launch.disabled)).observe(launch, { attributes: true, attributeFilter: ["disabled"] });
  // Launch waits until the name is a real person: checked while typing, found by search, or both.
  let refresh = () => {};
  const wrap = h("label", { class: "input-wrap" }, h("span", { class: "at mono", text: "@" }), input);
  const first = new PeopleField(input, wrap, () => refresh());
  const form = h("form", { class: "launcher", attrs: { novalidate: "" } }, wrap, h("span", { class: "select" }, year, icon("chevron")), launch, guessFirst);
  const msg = h("p", { class: "form-msg", attrs: { role: "alert" } });
  const showError = (text: string) => {
    msg.replaceChildren(...(text ? [icon("alert"), h("span", { text })] : []));
    // The error fades in over 150ms, linear: no shake, no movement, no colour pulse.
    if (text) msg.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.errorFadeMs, easing: "linear" });
  };
  // A name the route found missing keeps its message under the field instead of repeating it.
  if (missing && prefill) first.missing(error);
  else showError(error);
  const compare = compareControl(form, first, launch, { select: year, latest: () => thisYear });
  refresh = compare.refresh;
  refresh();
  const more = h("p", { class: "land-more caption" }, compare.button);

  app.replaceChildren(h("div", { class: "page" }, header(asCompare ? "compare" : undefined), h("main", { class: "land" }, title, slot, h("div", { class: "land-actions" }, form, msg, more)), footer()));

  if (asCompare) {
    compare.button.click();
    input.focus({ preventScroll: true });
  }
  riseAll([title, form, msg, more], 0, 80);
  let stopFollow = () => {};
  const mine = () => stopFollow();
  teardown = mine;
  // The hero shows this year's calendar empty, every cell a ghost, with the idle shimmer. It is nobody's data.
  const targets = () => {
    // Typing on a phone hides the calendar (see .kb-open): its cells give way instead of collapsing to a corner.
    if (getComputedStyle(slot).display === "none") return [];
    const blank = blankYear(thisYear);
    // The calendar takes the room the words and the form leave (two half-years on phones), so the page never overflows.
    const hv = fitCalendar(slot, blank);
    return calendar(blank, boxOf(slot), { halves: hv });
  };
  field.to(targets());
  field.shimmer(true);
  stopFollow = follow(slot, targets);
  void serverYear().then((y) => {
    if (y === thisYear) return;
    thisYear = y;
    if (year.isConnected) {
      fillYears();
      refresh();
    }
  });
  if (!prefill && !reduced()) input.focus({ preventScroll: true });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const login = first.login();
    if (!isLogin(login)) {
      showError(ERROR_COPY.invalid);
      input.focus();
      return;
    }
    if (launch.disabled) return;
    const picked = Number(year.value);
    const route: Route = { login, year: picked === thisYear ? null : picked, guess: (e as SubmitEvent).submitter === guessFirst };
    const other = compare.second();
    if (other !== null) {
      if (!isLogin(other)) return showError(ERROR_COPY.invalid);
      history.pushState(null, "", compareUrl(login, other, route.year));
      return void go();
    }
    history.pushState(null, "", urlFor(route));
    start(route);
  });
}

function loader(route: Route): { el: HTMLElement; slot: HTMLElement } {
  const who = `@${route.login}`;
  const slot = h("div", { class: "slot loader-slot", attrs: { "data-clear": "", "aria-hidden": "true" } });
  const text = h("p", { class: "lede loader-line", text: `Reading ${route.year ?? thisYear} for ${who}` });
  const line = h("div", { class: "loader-who" }, avatarEl({ login: route.login }, 40), text);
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
  app.replaceChildren(h("div", { class: "page" }, header(), h("main", { class: "card-main" }, view.el), footer()));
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
  void loadAvatar({ login: route.login }); // the face is drawn in days, so it should be ready first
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
    pageTitle(`${recap.name && recap.name !== recap.login ? `${recap.name} (@${recap.login})` : `@${recap.login}`}: ${recap.year} on GitHub`);
    document.title = `${recap.name ?? recap.login} · ${recap.year} · Orbyn Recap`;
    const leaveToHome = () => {
      history.pushState(null, "", "/");
      document.title = "Orbyn Recap";
      home(route.login);
    };
    teardown = route.card
      ? card(recap, route, leaveToHome)
      : playStory(app, recap, field, leaveToHome, (other) => compareHost.go(compareUrl(recap.login, other, route.year)), route.guess);
  } catch (e) {
    ambient.loading(false);
    if ((e as Error).name === "AbortError") return;
    history.replaceState(null, "", "/");
    const gone = e instanceof RecapError && (e.kind === "not-found" || e.kind === "organization");
    home(route.login, e instanceof RecapError ? e.message : ERROR_COPY.network, route.year, gone);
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

/** The tab's title as the app moves between pages; the same wording the server writes for a fresh load (lib/seo.ts). */
const HOME_TITLE = "Orbyn Recap: your GitHub year in review, animated";
const pageTitle = (text: string) => (document.title = `${text} · Orbyn Recap`);

function go() {
  const r = parseRoute();
  if (r === "home") {
    document.title = HOME_TITLE;
    home();
  } else if ("a" in r) {
    pageTitle(r.b ? `@${r.a} and @${r.b}: ${r.year ?? thisYear} on GitHub, side by side` : `Compare @${r.a} on GitHub`);
    leave();
    teardown = showCompare(r, compareHost);
  } else void start(r);
}

onNavigate((url) => compareHost.go(url));
window.addEventListener("popstate", go);
go();
