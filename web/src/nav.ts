// The site's one nav bar: a floating pill with the Recap mark, the page links, GitHub and the theme button.
// Every page except the running story builds its header here. Rules: docs/design.md, "Nav bar".

import { MOTION, h, reduced } from "./anim";
import { icon } from "./icons";
import { LOGOS } from "./poster/logos";
import { themeButton } from "./theme";
// The 24px mark is the file in public/brand, inlined so it takes the text colour and the accent variable.
import mark24 from "../public/brand/symbol-24.svg?raw";

export const REPO_URL = "https://github.com/orbyn-dev/orbyn-recap";

export type NavPage = "sample" | "compare";

let navigate: (url: string) => void = (url) => location.assign(url);
/** The page's own router, so the links move inside the site without a reload. */
export function onNavigate(fn: (url: string) => void): void {
  navigate = fn;
}

/** The Recap mark at 24px, as markup that can sit inside a link. */
export function markEl(): HTMLSpanElement {
  const el = h("span", { class: "mark-24", attrs: { "aria-hidden": "true" } });
  el.innerHTML = mark24.replace(/<!--[\s\S]*?-->/g, "").replace(/<title>[\s\S]*?<\/title>/, "").replace(' role="img"', "");
  return el;
}

function githubIcon(): HTMLSpanElement {
  const el = h("span", { class: "icon" });
  el.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="${LOGOS.github}"/></svg>`;
  return el;
}

/** The floating bar. `current` marks the page's own link. */
export function siteNav(current?: NavPage): HTMLElement {
  const link = (cls: string, text: string, href: string, page: NavPage) => {
    const a = h("a", { class: cls, text, attrs: { href } });
    if (current === page) a.setAttribute("aria-current", "page");
    return a;
  };
  const home = h("a", { class: "nav-home", attrs: { href: "/", "aria-label": "Orbyn Recap home" } }, markEl(), h("span", { class: "wordmark", text: "Orbyn Recap" }));
  const gh = h("a", { class: "icon-btn nav-gh", attrs: { href: REPO_URL, target: "_blank", rel: "noopener", "aria-label": "Orbyn Recap on GitHub", title: "GitHub" } }, githubIcon());

  const menu = h("button", { class: "icon-btn nav-menu", attrs: { type: "button", "aria-label": "Menu", "aria-expanded": "false", "aria-haspopup": "true" } }, icon("menu"));
  const pop = h(
    "div",
    { class: "nav-pop" },
    link("nav-item", "Sample", "/sample", "sample"),
    link("nav-item", "Compare", "/?compare", "compare"),
    h("a", { class: "nav-item", text: "GitHub", attrs: { href: REPO_URL, target: "_blank", rel: "noopener" } }),
  );
  pop.hidden = true;

  const pill = h(
    "nav",
    { class: "nav", attrs: { "aria-label": "Orbyn Recap" } },
    home,
    h("div", { class: "nav-right" }, link("nav-link", "Sample", "/sample", "sample"), link("nav-link", "Compare", "/?compare", "compare"), gh, h("span", { class: "nav-menu-wrap" }, menu, pop), themeButton()),
  );
  const bar = h("header", { class: "top" }, pill);

  // Links to this site move without a reload; GitHub opens in a new tab as usual.
  pill.addEventListener("click", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!a || a.target === "_blank" || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    close(false);
    navigate(a.getAttribute("href")!);
  });

  function close(refocus: boolean) {
    if (pop.hidden) return;
    pop.hidden = true;
    menu.setAttribute("aria-expanded", "false");
    if (refocus) menu.focus();
  }
  menu.addEventListener("click", () => {
    pop.hidden = !pop.hidden;
    menu.setAttribute("aria-expanded", String(!pop.hidden));
  });
  const onKey = (e: KeyboardEvent) => {
    if (!bar.isConnected) return document.removeEventListener("keydown", onKey);
    if (e.key === "Escape" && !pop.hidden) close(true);
  };
  const onDown = (e: PointerEvent) => {
    if (!bar.isConnected) return document.removeEventListener("pointerdown", onDown, true);
    if (!pop.hidden && !(e.target as Element).closest(".nav-menu-wrap")) close(false);
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("pointerdown", onDown, true);

  // Past 80px of scroll in any scroller the pill tightens to 48px. Reduced motion keeps it at 56.
  const onScroll = (e: Event) => {
    if (!bar.isConnected) return document.removeEventListener("scroll", onScroll, true);
    const t = e.target;
    const y = t instanceof Element ? t.scrollTop : window.scrollY;
    pill.classList.toggle("is-tight", !reduced() && y > MOTION.navTightenAt);
  };
  document.addEventListener("scroll", onScroll, { capture: true, passive: true });

  if (!reduced()) pill.animate([{ opacity: 0 }, { opacity: 1 }], { duration: MOTION.navFadeMs, easing: "ease-out" });
  return bar;
}
