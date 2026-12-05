// The landing page: the headline, the empty calendar and the launcher form.

import { ERROR_COPY, isLogin, serverYear } from "../data/api";
import { compareUrl, compareControl } from "../compare/compare";
import { MOTION, h, reduced, riseAll } from "../ui/anim";
import { blankYear, boxOf, calendar } from "../field/layouts";
import { icon } from "../ui/icons";
import { PeopleField } from "../ui/people";
import { fitCalendar } from "../story/scenes";
import { follow } from "./follow";
import { start } from "./loading";
import { footer, siteNav } from "./nav";
import { go, leave, shell, state, urlFor, type Route } from "./router";

export function home(prefill = "", error = "", pickedYear: number | null = null, missing = false) {
  leave();
  const years = () => Array.from({ length: 6 }, (_, i) => state.thisYear - i);

  // /?compare opens this page with the second name ready and the first one focused.
  const asCompare = new URLSearchParams(location.search).has("compare");
  // The words people search for, said once above the headline: the headline itself stays ours.
  const eyebrow = h("span", { class: "landing-eyebrow caption", text: `GitHub Wrapped ${state.thisYear} · your year in review` });
  const title = h("h1", { class: "landing-h1" }, eyebrow, h("span", { class: "display landing-title", text: "Your year on GitHub, one day at a time." }));
  const slot = h("div", { class: "slot landing-slot", attrs: { "data-clear": "", role: "img", "aria-label": "This year's calendar, one square for each day" } });
  const input = h("input", {
    attrs: {
      name: "who",
      placeholder: "username",
      autocomplete: "off", type: "search", enterkeyhint: "go", "data-1p-ignore": "", "data-lpignore": "true", "data-form-type": "other", 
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
  const compare = compareControl(form, first, launch, { select: year, latest: () => state.thisYear });
  refresh = compare.refresh;
  refresh();
  const more = h("p", { class: "land-more caption" }, compare.button);

  shell.app.replaceChildren(h("div", { class: "page" }, siteNav(asCompare ? "compare" : undefined), h("main", { class: "land" }, title, slot, h("div", { class: "land-actions" }, form, msg, more)), footer()));

  if (asCompare) {
    compare.button.click();
    input.focus({ preventScroll: true });
  }
  riseAll([title, form, msg, more], 0, 80);
  let stopFollow = () => {};
  const mine = () => stopFollow();
  state.teardown = mine;
  // The hero shows this year's calendar empty, every cell a ghost, with the idle shimmer. It is nobody's data.
  const targets = () => {
    // Typing on a phone hides the calendar (see .kb-open): its cells give way instead of collapsing to a corner.
    if (getComputedStyle(slot).display === "none") return [];
    const blank = blankYear(state.thisYear);
    // The calendar takes the room the words and the form leave (two half-years on phones), so the page never overflows.
    const hv = fitCalendar(slot, blank);
    return calendar(blank, boxOf(slot), { halves: hv });
  };
  shell.field.to(targets());
  shell.field.shimmer(true);
  stopFollow = follow(shell.field, slot, targets);
  void serverYear().then((y) => {
    if (y === state.thisYear) return;
    state.thisYear = y;
    eyebrow.textContent = `GitHub Wrapped ${y} · your year in review`;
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
    const route: Route = { login, year: picked === state.thisYear ? null : picked, guess: (e as SubmitEvent).submitter === guessFirst };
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
