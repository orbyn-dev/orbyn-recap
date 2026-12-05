// The loader between the form and the story, and what happens when the year cannot be read.

import { ERROR_COPY, RecapError, loadRecap } from "../data/api";
import { track } from "../data/analytics";
import { compareUrl } from "../compare/compare";
import { h, rise } from "../ui/anim";
import { avatarEl, loadAvatar } from "../ui/avatar";
import { ambient } from "../field/ambient";
import { boxOf, line } from "../field/layouts";
import { playStory } from "../story/story";
import { card } from "./card";
import { follow } from "./follow";
import { home } from "./landing";
import { footer, siteNav } from "./nav";
import { compareHost, leave, pageTitle, shell, state, type Route } from "./router";

const MIN_LOADER_MS = 1100;

function loader(route: Route): { el: HTMLElement; slot: HTMLElement } {
  const who = `@${route.login}`;
  const slot = h("div", { class: "slot loader-slot", attrs: { "data-clear": "", "aria-hidden": "true" } });
  const text = h("p", { class: "lede loader-line", text: `Reading ${route.year ?? state.thisYear} for ${who}` });
  const line = h("div", { class: "loader-who" }, avatarEl({ login: route.login }, 40), text);
  const el = h("div", { class: "page" }, siteNav(), h("main", { class: "loading", attrs: { role: "status" } }, slot, line), footer());
  return { el, slot };
}

export async function start(route: Route) {
  leave();
  const ctl = new AbortController();
  state.pending = ctl;
  // The card page opens the same loader but is not a launch: only a story or a game counts.
  if (!route.card) track("recap_launched", { mode: route.guess ? "guess" : "story", year: route.year ?? state.thisYear, past_year: route.year !== null && route.year < state.thisYear });
  const screen = loader(route);
  shell.app.replaceChildren(screen.el);
  rise(screen.el.querySelector(".loader-who")!, 0);
  void loadAvatar({ login: route.login }); // the face is drawn in days, so it should be ready first
  const targets = () => line(shell.field.size, boxOf(screen.slot));
  shell.field.to(targets(), { spread: 400 });
  shell.field.shimmer(true);
  const stopFollow = follow(shell.field, screen.slot, targets);
  ambient.loading(true);
  state.teardown = () => {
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
    pageTitle(`${recap.name && recap.name !== recap.login ? `${recap.name} (@${recap.login})` : `@${recap.login}`}: GitHub Wrapped ${recap.year}`);
    document.title = `${recap.name ?? recap.login} · ${recap.year} · Orbyn Recap`;
    const leaveToHome = () => {
      history.pushState(null, "", "/");
      document.title = "Orbyn Recap";
      home(route.login);
    };
    state.teardown = route.card
      ? card(recap, route, leaveToHome)
      : playStory(shell.app, recap, shell.field, leaveToHome, (other) => compareHost.go(compareUrl(recap.login, other, route.year)), route.guess);
  } catch (e) {
    ambient.loading(false);
    if ((e as Error).name === "AbortError") return;
    history.replaceState(null, "", "/");
    track("recap_failed", { reason: e instanceof RecapError ? e.kind : "network" });
    const gone = e instanceof RecapError && (e.kind === "not-found" || e.kind === "organization");
    home(route.login, e instanceof RecapError ? e.message : ERROR_COPY.network, route.year, gone);
  }
}
