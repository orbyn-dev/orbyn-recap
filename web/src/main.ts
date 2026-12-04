import "@fontsource-variable/geist";
import "@fontsource/jetbrains-mono/400.css";
import "@fontsource/jetbrains-mono/500.css";
import "./style.css";

import { RecapError, loadRecap, serverYear } from "./api";
import { EASE, animate, h, riseLetters, svg } from "./anim";
import { Sky } from "./fx/sky";
import { playStory } from "./story";

const app = document.getElementById("app")!;
const sky = new Sky(document.getElementById("sky") as HTMLCanvasElement);
let stopStory: (() => void) | null = null;
let pending: AbortController | null = null;

const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const LOADING_LINES = ["Reading your commits", "Counting the stars you gave", "Mapping your languages", "Plotting your orbit"];

interface Route {
  login: string | null; // null = sample
  year: number | null;
}

function parseRoute(): Route | "home" {
  const path = decodeURIComponent(location.pathname.replace(/^\/+|\/+$/g, ""));
  const year = Number(new URLSearchParams(location.search).get("year")) || null;
  if (!path) return "home";
  if (path === "sample") return { login: null, year };
  if (LOGIN.test(path)) return { login: path, year };
  return "home";
}

function urlFor(r: Route): string {
  const base = r.login ? `/${r.login}` : "/sample";
  return r.year ? `${base}?year=${r.year}` : base;
}

function orbitArt(): SVGSVGElement {
  const art = svg("svg", { viewBox: "-300 -300 600 600", class: "hero-art", "aria-hidden": "true" });
  const glow = svg("circle", { r: 46, class: "hero-sun" });
  art.append(glow);
  const specs = [
    { rx: 130, ry: 50, tilt: -20, dur: 9, size: 9, cls: "a" },
    { rx: 200, ry: 78, tilt: 14, dur: 15, size: 13, cls: "b" },
    { rx: 270, ry: 104, tilt: -34, dur: 24, size: 7, cls: "c" },
  ];
  for (const s of specs) {
    const g = svg("g", { transform: `rotate(${s.tilt})` });
    g.append(svg("ellipse", { rx: s.rx, ry: s.ry, class: "hero-ring" }));
    const planet = svg("circle", { r: s.size, class: `hero-planet p-${s.cls}` });
    planet.append(
      svg("animateMotion", {
        dur: `${s.dur}s`,
        repeatCount: "indefinite",
        path: `M ${s.rx} 0 A ${s.rx} ${s.ry} 0 1 1 ${-s.rx} 0 A ${s.rx} ${s.ry} 0 1 1 ${s.rx} 0`,
      }),
    );
    g.append(planet);
    art.append(g);
  }
  return art;
}

async function home(prefill = "", error = "") {
  stopStory?.();
  stopStory = null;
  document.documentElement.style.setProperty("--accent", "#b8a6ff");
  sky.setTint("#b8a6ff");

  const thisYear = await serverYear();
  const years = Array.from({ length: 6 }, (_, i) => thisYear - i);

  const title = h("h1", { class: "hero-title", text: "Your GitHub year, in orbit." });
  const lede = h("p", {
    class: "hero-lede",
    text: "Type a username. We turn a year of commits, reviews and languages into a short animated story.",
  });
  const input = h("input", {
    class: "field",
    attrs: {
      name: "login",
      placeholder: "username",
      autocomplete: "off",
      autocapitalize: "off",
      spellcheck: "false",
      "aria-label": "GitHub username",
      maxlength: "39",
      required: "",
    },
  });
  input.value = prefill;
  const year = h("select", { class: "year", attrs: { name: "year", "aria-label": "Year" } });
  for (const y of years) year.append(h("option", { text: String(y), attrs: { value: String(y) } }));
  const go = h("button", { class: "btn primary launch", attrs: { type: "submit" } }, h("span", { text: "Launch" }));
  const msg = h("p", { class: "form-msg", attrs: { role: "alert" }, text: error });
  const form = h(
    "form",
    { class: "launcher", attrs: { novalidate: "" } },
    h("span", { class: "at", text: "@" }),
    input,
    year,
    go,
  );
  const sample = h("a", { class: "sample-link", attrs: { href: "/sample" }, text: "Or watch a sample story" });
  const brand = h(
    "header",
    { class: "brand" },
    h("span", { class: "brand-mark", attrs: { "aria-hidden": "true" } }),
    h("span", { text: "Orbyn Recap" }),
  );
  const foot = h(
    "footer",
    { class: "site-foot" },
    h("span", { text: "Public GitHub data only. Nothing is stored." }),
    h("a", { attrs: { href: "https://github.com/orbyn-dev" }, text: "orbyn-dev" }),
  );
  const page = h("div", { class: "home" }, brand, orbitArt(), h("div", { class: "hero" }, title, lede, form, msg, sample), foot);
  app.replaceChildren(page);

  riseLetters(title, 150, 24);
  for (const [i, el] of [lede, form, sample].entries()) {
    animate(el, [{ opacity: 0, transform: "translateY(24px)" }, { opacity: 1, transform: "none" }], {
      delay: 700 + i * 120,
      duration: 900,
    });
  }
  animate(page.querySelector(".hero-art")!, [{ opacity: 0, transform: "scale(.6) rotate(-30deg)" }, { opacity: 1, transform: "none" }], {
    duration: 1800,
    easing: EASE.soft,
  });
  if (error) animate(form, [{ transform: "translateX(-10px)" }, { transform: "translateX(10px)" }, { transform: "none" }], { duration: 400, iterations: 2, easing: "ease-in-out" });
  if (!prefill) input.focus({ preventScroll: true });

  form.addEventListener("submit", (e) => {
    e.preventDefault();
    const login = input.value.trim().replace(/^@/, "");
    if (!LOGIN.test(login)) {
      msg.textContent = "Use a GitHub username: letters, numbers and single hyphens.";
      input.focus();
      return;
    }
    const route = { login, year: Number(year.value) === thisYear ? null : Number(year.value) };
    history.pushState(null, "", urlFor(route));
    start(route);
  });
  sample.addEventListener("click", (e) => {
    e.preventDefault();
    history.pushState(null, "", "/sample");
    start({ login: null, year: null });
  });
}

function loader(login: string | null): HTMLElement {
  const line = h("p", { class: "loader-line", text: LOADING_LINES[0]! });
  const atom = h("div", { class: "loader-atom", attrs: { "aria-hidden": "true" } }, h("span"), h("span"), h("span"), h("i"));
  const el = h(
    "div",
    { class: "loader", attrs: { role: "status", "aria-live": "polite" } },
    atom,
    h("p", { class: "loader-who", text: login ? `@${login}` : "Sample story" }),
    line,
  );
  let i = 0;
  const timer = setInterval(() => {
    if (!el.isConnected) return clearInterval(timer);
    i = (i + 1) % LOADING_LINES.length;
    animate(line, [{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-8px)" }], { duration: 250 }).finished.then(() => {
      line.textContent = LOADING_LINES[i]!;
      animate(line, [{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 300 });
    });
  }, 1400);
  return el;
}

async function start(route: Route) {
  stopStory?.();
  pending?.abort();
  const ctl = new AbortController();
  pending = ctl;
  app.replaceChildren(loader(route.login));
  sky.jump(1.4);
  try {
    // Hold the loader briefly so it reads as a moment, not a flicker.
    const [recap] = await Promise.all([loadRecap(route.login, route.year, ctl.signal), new Promise((r) => setTimeout(r, 900))]);
    if (ctl.signal.aborted) return;
    document.title = `${recap.name ?? recap.login} · ${recap.year} · Orbyn Recap`;
    stopStory = playStory(app, recap, sky, () => {
      history.pushState(null, "", "/");
      document.title = "Orbyn Recap";
      home(route.login ?? "");
    });
  } catch (e) {
    if ((e as Error).name === "AbortError") return;
    history.replaceState(null, "", "/");
    home(route.login ?? "", e instanceof RecapError ? e.message : "Something went wrong. Try again.");
  }
}

function route() {
  const r = parseRoute();
  if (r === "home") home();
  else start(r);
}

window.addEventListener("popstate", route);
const scheme = window.matchMedia("(prefers-color-scheme: light)");
const applyScheme = () => document.documentElement.classList.toggle("light", scheme.matches);
scheme.addEventListener("change", applyScheme);
applyScheme();
route();
