// The site's one nav bar: a floating pill with the Recap mark and wordmark, GitHub and the theme button.
// Every page except the running story builds its header here. Rules: docs/design.md, "Nav bar".

import { MOTION, h, reduced } from "../ui/anim";
import { LOGOS } from "../share/poster/logos";
import { markEl, wireMark } from "../ui/mark";
import { themeButton } from "../ui/theme";

export const REPO_URL = "https://github.com/orbyn-dev/orbyn-recap";

/** Pages that may mark a nav link as current. None do since Compare left the bar. */
export type NavPage = "compare";

let navigate: (url: string) => void = (url) => location.assign(url);
/** The page's own router, so the links move inside the site without a reload. */
export function onNavigate(fn: (url: string) => void): void {
  navigate = fn;
}

function githubIcon(): HTMLSpanElement {
  const el = h("span", { class: "icon" });
  el.innerHTML = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="${LOGOS.github}"/></svg>`;
  return el;
}

/** The floating bar. `_current` is kept for callers; no link in the bar is page-specific now. */
export function siteNav(_current?: NavPage): HTMLElement {
  const logo = markEl(24);
  const home = h("a", { class: "nav-home", attrs: { href: "/", "aria-label": "Orbyn Recap home" } }, logo, h("span", { class: "wordmark", text: "Orbyn Recap" }));
  wireMark(home, logo);
  const gh = h("a", { class: "icon-btn nav-gh", attrs: { href: REPO_URL, target: "_blank", rel: "noopener", "aria-label": "Orbyn Recap on GitHub", title: "GitHub" } }, githubIcon());

  const pill = h("nav", { class: "nav", attrs: { "aria-label": "Orbyn Recap" } }, home, h("div", { class: "nav-right" }, gh, themeButton()));
  const bar = h("header", { class: "top" }, pill);

  // The home link moves without a reload; GitHub opens in a new tab as usual.
  pill.addEventListener("click", (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>("a[href]");
    if (!a || a.target === "_blank" || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    navigate(a.getAttribute("href")!);
  });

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

export function footer(): HTMLElement {
  return h(
    "footer",
    { class: "foot" },
    h("span", { class: "caption", text: "Public GitHub data only. No cookies." }),
    h(
      "span",
      { class: "foot-links" },
      h("a", { class: "link caption", attrs: { href: "/about" }, text: "About" }),
      h("a", { class: "link caption", attrs: { href: "/stats" }, text: "Stats" }),
      h("a", { class: "link caption foot-gh", attrs: { href: REPO_URL }, text: "GitHub" }),
    ),
  );
}
