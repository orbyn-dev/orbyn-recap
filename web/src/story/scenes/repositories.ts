import type { Recap } from "../../data/api";
import { MOTION, fmt, h, plural, rise, riseAll } from "../../ui/anim";
import * as layout from "../../field/layouts";
import { boxOf } from "../../field/layouts";
import { eyebrow, headline, mark, marksLayer, section, type Scene } from "./parts";

export function repositories(r: Recap): Scene {
  const e = eyebrow("Repositories");
  const head = headline(r.top_repos.length ? "Where your commits went." : "No repository commits this year.");
  const list = h("ol", { class: "repos" });
  const bars: HTMLElement[] = [];
  for (const repo of r.top_repos) {
    const bar = h("div", { class: "repo-bar", attrs: { "aria-hidden": "true" } });
    bars.push(bar);
    const name = repo.private ? "Private repository" : repo.name;
    const meta = repo.private ? "" : [repo.language ?? "No language", plural(repo.stars, "star")].join(" · ");
    list.append(h("li", { class: "repo" }, h("div", { class: "repo-id" }, h("span", { class: "repo-name", text: name }), h("span", { class: "caption", text: meta })), bar));
  }
  const marks = marksLayer();
  return {
    id: "repositories",
    label: "Repositories",
    duration: 6200,
    spread: MOTION.spread.default,
    el: section("repositories", "Repositories", e, head, list, marks),
    targets: () => layout.repoBars(r, bars.map(boxOf)),
    place() {
      marks.replaceChildren();
      layout.repoRuns(r, bars.map(boxOf)).forEach((run, i) => mark(marks, fmt(r.top_repos[i]!.commits), run.end + 10, run.y - 11, { anchor: "l", cls: "strong" }));
    },
    play() {
      riseAll([e, head], 0);
      riseAll([...list.children], 140, 70);
      rise(marks, 360);
    },
  };
}
