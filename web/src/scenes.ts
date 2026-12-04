// The story's scenes. Each builds its DOM, then `play` starts its motion
// once the scene is on screen. All choreography here is original.

import type { Recap } from "./api";
import {
  EASE,
  MONTHS,
  MONTHS_LONG,
  WEEKDAYS,
  animate,
  countUp,
  h,
  odometer,
  prettyDate,
  reduced,
  riseLetters,
  svg,
} from "./anim";
import type { Sky } from "./fx/sky";

export interface Scene {
  id: string;
  accent: string;
  /** Milliseconds before auto-advance; 0 means stay. */
  duration: number;
  el: HTMLElement;
  play(sky: Sky): void;
}

const fmt = (n: number) => n.toLocaleString("en-US");
const plural = (n: number, one: string, many = `${one}s`) => `${fmt(n)} ${n === 1 ? one : many}`;

function shell(id: string, ...children: Node[]): HTMLElement {
  return h("section", { class: `scene scene-${id}`, attrs: { "aria-live": "polite" } }, ...children);
}

function fadeUp(el: Element, delay: number, distance = 24) {
  animate(
    el,
    [
      { opacity: 0, transform: `translateY(${distance}px)`, filter: "blur(6px)" },
      { opacity: 1, transform: "translateY(0)", filter: "blur(0)" },
    ],
    { delay, duration: 900 },
  );
}

/* 1. Hello: the avatar lands at the centre of its own orbit. */
function hello(r: Recap): Scene {
  const orbit = h("div", { class: "hello-orbit" });
  const rings = svg("svg", { viewBox: "-200 -200 400 400", class: "hello-rings", "aria-hidden": "true" });
  const tilts = [-18, 24, -52];
  tilts.forEach((tilt, i) => {
    const g = svg("g", { transform: `rotate(${tilt})` });
    const rx = 120 + i * 34;
    const ry = 42 + i * 14;
    g.append(svg("ellipse", { rx, ry, class: `ring ring-${i}` }));
    const moon = svg("circle", { r: 5 - i, class: `moon moon-${i}` });
    const motion = svg("animateMotion", {
      dur: `${7 + i * 3}s`,
      repeatCount: "indefinite",
      path: `M ${rx} 0 A ${rx} ${ry} 0 1 1 ${-rx} 0 A ${rx} ${ry} 0 1 1 ${rx} 0`,
    });
    if (i % 2) motion.setAttribute("keyPoints", "1;0"), motion.setAttribute("keyTimes", "0;1");
    moon.append(motion);
    g.append(moon);
    rings.append(g);
  });
  const avatar = r.avatar_url
    ? h("img", { class: "avatar", attrs: { src: `${r.avatar_url}&s=240`, alt: "", width: "120", height: "120" } })
    : h("div", { class: "avatar avatar-letter", text: (r.name ?? r.login).charAt(0).toUpperCase() });
  orbit.append(rings, avatar);

  const kicker = h("p", { class: "kicker", text: `${r.year} recap` });
  const title = h("h1", { class: "display", text: r.name ?? `@${r.login}` });
  const sub = h("p", { class: "lede", text: `@${r.login}, this was your year in orbit.` });
  const el = shell("hello", orbit, kicker, title, sub);

  return {
    id: "hello",
    accent: "#b8a6ff",
    duration: 5200,
    el,
    play() {
      // Avatar spirals in from off-screen and settles with a spring.
      animate(
        avatar,
        [
          { transform: "translate(160px,-220px) scale(.2) rotate(-200deg)", opacity: 0 },
          { transform: "translate(-60px,-40px) scale(.7) rotate(-60deg)", opacity: 1, offset: 0.55 },
          { transform: "translate(0,0) scale(1) rotate(0)", opacity: 1 },
        ],
        { duration: 1500, easing: EASE.inOut },
      );
      animate(rings, [{ transform: "scale(.4) rotate(-40deg)", opacity: 0 }, { transform: "scale(1)", opacity: 1 }], {
        delay: 500,
        duration: 1400,
        easing: EASE.soft,
      });
      fadeUp(kicker, 900);
      riseLetters(title, 1050);
      fadeUp(sub, 1500);
    },
  };
}

/* 2. Total: an odometer, then the calendar ignites in a diagonal wave. */
function total(r: Recap): Scene {
  const kicker = h("p", { class: "kicker", text: "You made" });
  const big = h("div", { class: "big-number" });
  const label = h("p", { class: "lede", text: `contributions in ${r.year}` });

  const max = Math.max(1, ...r.calendar.map((d) => d.count));
  const grid = h("div", { class: "calendar", attrs: { role: "img", "aria-label": `Contribution calendar for ${r.year}` } });
  const firstWeekday = r.calendar[0]?.weekday ?? 0;
  const cells: { el: HTMLElement; col: number; row: number }[] = [];
  r.calendar.forEach((d, i) => {
    const idx = i + firstWeekday;
    const col = Math.floor(idx / 7);
    const row = idx % 7;
    const level = d.count === 0 ? 0 : Math.min(4, Math.ceil((d.count / max) * 4));
    const cell = h("span", { class: `cell l${level}` });
    cell.style.gridColumn = String(col + 1);
    cell.style.gridRow = String(row + 1);
    if (r.busiest_day?.date === d.date) cell.classList.add("peak");
    grid.append(cell);
    cells.push({ el: cell, col, row });
  });
  const foot = h(
    "p",
    { class: "foot" },
    h("strong", { text: fmt(r.active_days) }),
    ` active days · `,
    h("strong", { text: fmt(r.totals.commits) }),
    " commits",
  );
  const el = shell("total", kicker, big, label, grid, foot);
  return {
    id: "total",
    accent: "#7ee0c8",
    duration: 6400,
    el,
    play() {
      fadeUp(kicker, 0);
      odometer(big, r.totals.contributions, 150);
      fadeUp(label, 500);
      fadeUp(foot, 1800);
      if (reduced()) return;
      for (const c of cells) {
        c.el.animate(
          [
            { transform: "scale(0)", opacity: 0 },
            { transform: "scale(1.6)", opacity: 1, offset: 0.4 },
            { transform: "scale(1)", opacity: 1 },
          ],
          { delay: 700 + (c.col + c.row * 1.5) * 16, duration: 600, easing: EASE.out, fill: "both" },
        );
      }
    },
  };
}

/* 3. Rhythm: weekday bars spring up; the best day keeps glowing. */
function rhythm(r: Recap): Scene {
  const best = r.weekdays.indexOf(Math.max(...r.weekdays));
  const max = Math.max(1, ...r.weekdays);
  const bars = h("div", { class: "bars", attrs: { role: "img", "aria-label": "Contributions by weekday" } });
  const cols: HTMLElement[] = [];
  r.weekdays.forEach((n, i) => {
    const fill = h("span", { class: "bar-fill" });
    fill.style.setProperty("--v", String(n / max));
    const col = h(
      "div",
      { class: `bar ${i === best ? "best" : ""}` },
      h("span", { class: "bar-value", text: fmt(n) }),
      h("span", { class: "bar-track" }, fill),
      h("span", { class: "bar-label", text: WEEKDAYS[i]!.slice(0, 3) }),
    );
    bars.append(col);
    cols.push(fill);
  });
  const weekend = (r.weekdays[0] ?? 0) + (r.weekdays[6] ?? 0);
  const allDays = r.weekdays.reduce((a, b) => a + b, 0) || 1;
  const kicker = h("p", { class: "kicker", text: "Your rhythm" });
  const title = h("h2", { class: "headline", text: `${WEEKDAYS[best]}s were your day.` });
  const sub = h("p", {
    class: "lede",
    text: `${Math.round((weekend / allDays) * 100)}% of your work landed on a weekend.`,
  });
  const el = shell("rhythm", kicker, title, bars, sub);
  return {
    id: "rhythm",
    accent: "#ffb86b",
    duration: 5600,
    el,
    play() {
      fadeUp(kicker, 0);
      riseLetters(title, 100, 22);
      cols.forEach((c, i) =>
        animate(c, [{ transform: "scaleY(0)" }, { transform: "scaleY(1)" }], {
          delay: 500 + i * 90,
          duration: 1100,
          easing: EASE.pop,
        }),
      );
      fadeUp(sub, 1500);
    },
  };
}

/* 4. Seasons: twelve arcs draw around an orbit clock. */
function seasons(r: Recap): Scene {
  const peak = r.months.indexOf(Math.max(...r.months));
  const max = Math.max(1, ...r.months);
  const clock = svg("svg", { viewBox: "-160 -160 320 320", class: "clock", role: "img" });
  clock.setAttribute("aria-label", "Contributions by month");
  clock.append(svg("circle", { r: 58, class: "clock-core" }));
  // Radial bars: each month is a ray from the core, longer when busier.
  const arcs: SVGPathElement[] = [];
  const inner = 74;
  r.months.forEach((n, i) => {
    const a = ((i + 0.5) / 12) * Math.PI * 2 - Math.PI / 2;
    const len = 6 + Math.sqrt(n / max) * 70;
    const [c, sn] = [Math.cos(a), Math.sin(a)];
    const p = svg("path", {
      d: `M ${c * inner} ${sn * inner} L ${c * (inner + len)} ${sn * (inner + len)}`,
      class: `arc ${i === peak ? "peak" : ""}`,
      pathLength: 1,
      "stroke-width": 16,
    });
    arcs.push(p);
    clock.append(p);
    const t = svg("text", { x: c * 64, y: sn * 64 + 3.5, class: "clock-label" });
    t.textContent = MONTHS[i]!.charAt(0);
    clock.append(t);
  });
  const centre = svg("text", { x: 0, y: 6, class: "clock-centre" });
  centre.textContent = MONTHS[peak] ?? "";
  clock.append(centre);

  const kicker = h("p", { class: "kicker", text: "Your seasons" });
  const title = h("h2", { class: "headline", text: `${MONTHS_LONG[peak]} was your peak.` });
  const sub = h("p", { class: "lede", text: `${plural(r.months[peak] ?? 0, "contribution")} in one month.` });
  const el = shell("seasons", kicker, title, clock, sub);
  return {
    id: "seasons",
    accent: "#ff7eb6",
    duration: 5600,
    el,
    play() {
      fadeUp(kicker, 0);
      riseLetters(title, 100, 22);
      animate(clock, [{ transform: "rotate(-90deg) scale(.7)", opacity: 0 }, { transform: "rotate(0) scale(1)", opacity: 1 }], {
        delay: 200,
        duration: 1600,
        easing: EASE.soft,
      });
      arcs.forEach((a, i) =>
        animate(a, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], {
          delay: 500 + i * 80,
          duration: 900,
          easing: EASE.out,
        }),
      );
      fadeUp(sub, 1600);
    },
  };
}

/* 5. Streak: a comet draws its tail across the screen, one day per mark. */
function streak(r: Recap): Scene {
  const s = r.longest_streak;
  const path = "M -20 220 C 180 40, 420 300, 620 120 S 900 60, 1020 160";
  const sky = svg("svg", { viewBox: "0 0 1000 300", class: "comet", "aria-hidden": "true", preserveAspectRatio: "none" });
  const defs = svg("defs");
  const grad = svg("linearGradient", { id: "tail", x1: 0, x2: 1 });
  grad.append(svg("stop", { offset: "0", "stop-color": "var(--accent)", "stop-opacity": "0" }));
  grad.append(svg("stop", { offset: "1", "stop-color": "var(--accent)", "stop-opacity": "1" }));
  defs.append(grad);
  const trail = svg("path", { d: path, class: "comet-tail", pathLength: 1 });
  const head = svg("circle", { r: 9, class: "comet-head" });
  sky.append(defs, trail, head);

  const kicker = h("p", { class: "kicker", text: "Longest streak" });
  const big = h("div", { class: "big-number" });
  const label = h("p", {
    class: "lede",
    text: s.days > 0 && s.start && s.end ? `days in a row, ${prettyDate(s.start)} to ${prettyDate(s.end)}` : "days in a row",
  });
  const busy = r.busiest_day;
  const card = h(
    "div",
    { class: "note-card" },
    h("span", { class: "note-kicker", text: "Busiest day" }),
    h("strong", { text: busy ? prettyDate(busy.date) : "None yet" }),
    h("span", { text: busy ? plural(busy.count, "contribution") : "" }),
  );
  const el = shell("streak", sky, kicker, big, label, card);
  return {
    id: "streak",
    accent: "#ffd36b",
    duration: 5600,
    el,
    play() {
      fadeUp(kicker, 0);
      odometer(big, s.days, 200, 1500);
      fadeUp(label, 500);
      animate(card, [{ opacity: 0, transform: "translateY(30px) rotate(-4deg)" }, { opacity: 1, transform: "none" }], {
        delay: 1400,
        duration: 900,
        easing: EASE.pop,
      });
      if (reduced()) return;
      animate(trail, [{ strokeDashoffset: 1 }, { strokeDashoffset: 0 }], { duration: 2200, easing: EASE.inOut });
      const geom = trail as SVGPathElement;
      const len = geom.getTotalLength();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / 2200);
        const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
        const p = geom.getPointAtLength(e * len);
        head.setAttribute("cx", String(p.x));
        head.setAttribute("cy", String(p.y));
        if (t < 1 && el.isConnected) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
  };
}

/* 6. Languages: a small solar system, one planet per language. */
function languages(r: Recap): Scene {
  const langs = r.languages.length ? r.languages : [{ name: "No languages yet", color: "#8b8fa3", share: 100 }];
  const system = h("div", { class: "system", attrs: { "aria-hidden": "true" } });
  const top = langs[0]!;
  const sun = h("div", { class: "sun" });
  sun.style.setProperty("--c", top.color);
  system.append(sun);
  const planets: HTMLElement[] = [];
  langs.slice(1).forEach((l, i) => {
    const orbit = h("div", { class: "orbit" });
    const size = 118 + i * 30;
    orbit.style.setProperty("--d", `${size}%`);
    orbit.style.setProperty("--t", `${10 + i * 5}s`);
    const planet = h("span", { class: "planet" });
    planet.style.setProperty("--c", l.color);
    planet.style.setProperty("--s", `${10 + Math.sqrt(l.share) * 3.2}px`);
    orbit.append(planet);
    system.append(orbit);
    planets.push(orbit);
  });
  const legend = h("ol", { class: "legend" });
  const shares: [HTMLElement, number][] = [];
  langs.forEach((l) => {
    const pct = h("span", { class: "legend-pct" });
    const fill = h("span", { class: "legend-fill" });
    fill.style.setProperty("--c", l.color);
    fill.style.setProperty("--v", String(l.share / 100));
    const li = h(
      "li",
      {},
      h("span", { class: "legend-name", text: l.name }),
      pct,
      h("span", { class: "legend-track" }, fill),
    );
    legend.append(li);
    shares.push([pct, l.share]);
  });
  const kicker = h("p", { class: "kicker", text: "Your languages" });
  const title = h("h2", { class: "headline", text: `${top.name} was your sun.` });
  const el = shell("languages", kicker, title, h("div", { class: "split" }, system, legend));
  return {
    id: "languages",
    accent: top.color.length === 7 ? top.color : "#b8a6ff",
    duration: 6400,
    el,
    play() {
      fadeUp(kicker, 0);
      riseLetters(title, 100, 22);
      animate(sun, [{ transform: "scale(0)" }, { transform: "scale(1)" }], { delay: 300, duration: 1200, easing: EASE.pop });
      planets.forEach((p, i) =>
        animate(p, [{ opacity: 0, transform: "translate(-50%,-50%) scale(.3)" }, { opacity: 1, transform: "translate(-50%,-50%) scale(1)" }], {
          delay: 600 + i * 160,
          duration: 1200,
          easing: EASE.soft,
        }),
      );
      [...legend.children].forEach((li, i) => {
        fadeUp(li, 700 + i * 110, 14);
        const fill = li.querySelector<HTMLElement>(".legend-fill");
        if (fill) animate(fill, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { delay: 900 + i * 110, duration: 1100 });
      });
      shares.forEach(([pct, v], i) => countUp(pct, v, 900 + i * 110, 1100, 1));
    },
  };
}

/* 7. Together: three cards flip over like a hand being dealt. */
function together(r: Recap): Scene {
  const items: [string, number, string][] = [
    ["Pull requests", r.totals.pull_requests, "opened"],
    ["Reviews", r.totals.reviews, "given"],
    ["Issues", r.totals.issues, "opened"],
  ];
  const deck = h("div", { class: "deck" });
  const nums: [HTMLElement, number][] = [];
  for (const [name, n, verb] of items) {
    const num = h("strong", { class: "card-num", text: "0" });
    deck.append(h("div", { class: "card" }, h("span", { class: "card-name", text: name }), num, h("span", { class: "card-verb", text: verb })));
    nums.push([num, n]);
  }
  const pills = h(
    "div",
    { class: "pills" },
    h("span", { class: "pill", text: `★ ${plural(r.totals.stars_given, "star")} given` }),
    h("span", { class: "pill", text: plural(r.totals.repositories, "repository", "repositories") }),
    h("span", { class: "pill", text: plural(r.totals.followers, "follower") }),
  );
  const kicker = h("p", { class: "kicker", text: "Working with others" });
  const title = h("h2", { class: "headline", text: "Code is a team sport." });
  const el = shell("together", kicker, title, deck, pills);
  return {
    id: "together",
    accent: "#6bb8ff",
    duration: 5600,
    el,
    play() {
      fadeUp(kicker, 0);
      riseLetters(title, 100, 22);
      [...deck.children].forEach((c, i) =>
        animate(
          c,
          [
            { transform: "perspective(900px) translateY(80px) rotateY(-100deg) rotateZ(-8deg)", opacity: 0 },
            { transform: "perspective(900px) translateY(0) rotateY(0) rotateZ(0)", opacity: 1 },
          ],
          { delay: 450 + i * 180, duration: 1200, easing: EASE.pop },
        ),
      );
      nums.forEach(([n, v], i) => countUp(n, v, 700 + i * 180, 1300));
      [...pills.children].forEach((p, i) => fadeUp(p, 1500 + i * 120, 12));
    },
  };
}

/* 8. Repositories: a leaderboard races into place. */
function repos(r: Recap): Scene {
  const list = h("ol", { class: "board" });
  const max = Math.max(1, ...r.top_repos.map((x) => x.commits));
  r.top_repos.forEach((repo, i) => {
    const fill = h("span", { class: "board-fill" });
    fill.style.setProperty("--c", repo.color);
    fill.style.setProperty("--v", String(repo.commits / max));
    list.append(
      h(
        "li",
        {},
        h("span", { class: "board-rank", text: String(i + 1) }),
        h(
          "span",
          { class: "board-main" },
          h("span", { class: "board-name", text: repo.name }),
          h("span", { class: "board-meta", text: [repo.language, repo.private ? null : `★ ${fmt(repo.stars)}`].filter(Boolean).join(" · ") }),
          h("span", { class: "board-track" }, fill),
        ),
        h("span", { class: "board-count", text: plural(repo.commits, "commit") }),
      ),
    );
  });
  if (!r.top_repos.length) list.append(h("li", { class: "board-empty", text: "No public commits this year." }));
  const kicker = h("p", { class: "kicker", text: "Where you spent it" });
  const title = h("h2", { class: "headline", text: "Your top repositories." });
  const el = shell("repos", kicker, title, list);
  return {
    id: "repos",
    accent: "#8ef08a",
    duration: 6000,
    el,
    play() {
      fadeUp(kicker, 0);
      riseLetters(title, 100, 22);
      [...list.children].forEach((li, i) => {
        animate(li, [{ opacity: 0, transform: "translateX(120px) skewX(-12deg)" }, { opacity: 1, transform: "none" }], {
          delay: 500 + i * 130,
          duration: 1000,
          easing: EASE.pop,
        });
        const fill = li.querySelector(".board-fill");
        if (fill) animate(fill, [{ transform: "scaleX(0)" }, { transform: "scaleX(1)" }], { delay: 800 + i * 130, duration: 1200 });
      });
    },
  };
}

/* 9. Persona: a supernova, then the title. */
function persona(r: Recap): Scene {
  const ring = h("div", { class: "nova", attrs: { "aria-hidden": "true" } });
  const kicker = h("p", { class: "kicker", text: `In ${r.year} you were a` });
  const title = h("h2", { class: "display persona-title", text: r.persona.title });
  const line = h("p", { class: "lede", text: r.persona.line });
  const el = shell("persona", ring, kicker, title, line);
  return {
    id: "persona",
    accent: "#ff8a6b",
    duration: 5600,
    el,
    play(sky) {
      fadeUp(kicker, 0);
      animate(ring, [{ transform: "scale(0)", opacity: 1 }, { transform: "scale(3.2)", opacity: 0 }], {
        delay: 500,
        duration: 1400,
        easing: EASE.out,
      });
      setTimeout(() => {
        const box = title.getBoundingClientRect();
        sky.burst(box.left + box.width / 2, box.top + box.height / 2, ["#ff8a6b", "#ffd36b", "#b8a6ff", "#7ee0c8"]);
      }, 550);
      riseLetters(title, 600, 40);
      fadeUp(line, 1500);
    },
  };
}

/** Factories, so every visit gets fresh nodes and fresh motion. */
export function sceneFactories(r: Recap): (() => Scene)[] {
  return [hello, total, rhythm, seasons, streak, languages, together, repos, persona].map((f) => () => f(r));
}
