// The share studio on its own page, so a shared link opens straight on it.

import type { Recap } from "../data/api";
import { compareUrl } from "../compare/compare";
import { h } from "../ui/anim";
import { finalView, type FinalView } from "../story/summary";
import { footer, siteNav } from "./nav";
import { start } from "./loading";
import { compareHost, shell, urlFor, type Route } from "./router";

/** The share studio on its own, so a shared link opens straight on it. */
export function card(recap: Recap, route: Route, onExit: () => void): () => void {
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
      start: { template: route.template, format: route.format, stats: route.stats, badges: route.badges, achievements: route.achievements },
      onLayout: () => shell.field.to(view.targets(), { spread: 520 }),
      release: () => shell.field.release(),
      onChoice: (template, format, poster) => history.replaceState(null, "", urlFor({ ...route, template, format: format.id, ...poster })),
    },
  );
  shell.app.replaceChildren(h("div", { class: "page" }, siteNav(), h("main", { class: "card-main" }, view.el), footer()));
  shell.field.shimmer(false);
  view.play();
  shell.field.to(view.targets(), { spread: 520 });
  return () => {};
}
