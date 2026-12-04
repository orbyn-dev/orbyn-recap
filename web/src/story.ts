// The story player: segmented progress, tap sides or keys to move, hold to pause.
// The player owns the field's targets: each scene says where the days go.

import type { Recap } from "./api";
import { ambient } from "./ambient";
import { dwellFor, fadeOut, fitHeadline, h, reduced } from "./anim";
import type { Field } from "./field";
import { icon } from "./icons";
import { markEl, wireMark } from "./mark";
import { themeButton } from "./theme";
import { SCENE_IDS, sceneFactories, type Scene } from "./scenes";
import { gate, newGame, scoreRow, withGuess } from "./guess";
import { summaryScene } from "./summary";

const HOLD_MS = 220;

/**
 * Fit, at any screen: lays the scene out at full size, and while its words and rooms overflow the stage
 * (or leave its field too little room), steps `--k` down so type and fixed rooms shrink together.
 * Pages that scroll the document (the studio) are left alone.
 */
function fitScene<T>(el: HTMLElement, stage: HTMLElement, layout: () => T): T {
  el.style.removeProperty("--k");
  let out = layout();
  if (document.documentElement.classList.contains("doc-scroll")) return out;
  const tooTight = () => {
    if (el.scrollHeight > stage.clientHeight + 1) return true;
    const least = Math.min(72, stage.clientHeight * 0.16);
    return [...el.querySelectorAll<HTMLElement>(".slot-fit")].some((s) => s.offsetHeight > 0 && s.offsetHeight < least);
  };
  for (let step = 9; step >= 6 && tooTight(); step--) {
    el.style.setProperty("--k", (step / 10).toFixed(2));
    out = layout();
  }
  return out;
}

/** `guess` plays the story as a game: a question card before each round's scene (see guess.ts). */
export function playStory(root: HTMLElement, recap: Recap, field: Field, onExit: () => void, compareTo?: (login: string) => void, guess = false): () => void {
  const game = guess ? newGame(recap) : null;
  const labels = ["Hello", "Total", "By weekday", "By month", "Longest streak", "Languages", "With others", "Repositories", "Persona", "Summary"];
  const player = playScenes(root, {
    field,
    labels,
    onExit,
    guard: game ? (from, to) => gate(game, SCENE_IDS, from, to) : undefined,
    scenes: (go) => [
      ...(game ? withGuess(game, SCENE_IDS, sceneFactories(recap, field), go) : sceneFactories(recap, field)),
      () => {
        // Watch again keeps the mode: a game starts over with every card back.
        const replay = () => {
          game?.answers.clear();
          go(0, true);
        };
        const score = game ? scoreRow(game, recap) : null;
        return summaryScene(recap, { replay: { label: "Watch again", run: replay }, restart: onExit, compare: compareTo }, field, score ? { score: score.row, shareSuffix: score.suffix } : undefined);
      },
    ],
  });
  return player.stop;
}

export interface PlayOptions {
  field: Field;
  /** Accessible names of the progress segments, one per scene. */
  labels: string[];
  onExit: () => void;
  /** The scene factories; `go` lets a scene send the player to another scene. */
  scenes: (go: (index: number, force?: boolean) => void) => (() => Scene)[];
  /** Where a move from one scene to another really lands (the game stops at an unanswered card). */
  guard?: (from: number, to: number) => number;
}

/** The player for any list of scenes on any field: the story and the comparison both use it. */
export function playScenes(root: HTMLElement, { field, labels, onExit, scenes, guard }: PlayOptions): { stop(): void; refresh(): void } {
  let current: Scene | null = null;
  let index = -1;
  let startedAt = 0;
  let spent = 0; // ms of the scene already played before the last pause
  let paused = false;
  let raf = 0;
  let disposed = false;

  const stage = h("div", { class: "stage" });
  const bar = h("div", { class: "progress", attrs: { role: "group", "aria-label": "Story progress" } });
  const pauseBtn = h("button", { class: "icon-btn", attrs: { type: "button", "aria-label": "Pause" } });
  const closeBtn = h("button", { class: "icon-btn", attrs: { type: "button", "aria-label": "Close story" } });
  closeBtn.append(icon("close"));
  // The mark and wordmark are a home link that leaves the story, the same as close.
  const logo = markEl(20);
  const homeLink = h("a", { class: "story-home", attrs: { href: "/", "aria-label": "Orbyn Recap home" } }, logo, h("span", { text: "Orbyn Recap" }));
  wireMark(homeLink, logo);
  const top = h("div", { class: "story-top" }, bar, h("div", { class: "story-bar" }, homeLink, h("span", { class: "story-tools" }, themeButton(), pauseBtn, closeBtn)));
  const story = h("div", { class: "story" }, top, stage);
  root.replaceChildren(story);

  const factories = scenes((i, force) => go(i, force));
  bar.replaceChildren(
    ...factories.map((_, i) => {
      const seg = h("button", { class: "seg", attrs: { type: "button", "aria-label": `Scene ${i + 1}: ${labels[i] ?? ""}` } }, h("i"));
      seg.addEventListener("click", () => go(i));
      return seg;
    }),
  );

  const syncPause = () => {
    pauseBtn.replaceChildren(icon(paused ? "play" : "pause"));
    pauseBtn.setAttribute("aria-label", paused ? "Play" : "Pause");
  };

  const setPaused = (p: boolean) => {
    if (p === paused) return;
    paused = p;
    bar.classList.toggle("is-held", p);
    if (p) spent += performance.now() - startedAt;
    else startedAt = performance.now();
    syncPause();
    stage.getAnimations({ subtree: true }).forEach((a) => (p ? a.pause() : a.play()));
  };

  const retarget = (spread?: number) => {
    if (!current || disposed) return;
    const scene = current;
    const targets = fitScene(scene.el, stage, () => {
      scene.el.querySelectorAll<HTMLElement>(".headline").forEach(fitHeadline);
      return scene.targets();
    });
    field.to(targets, { spread: spread ?? current.spread, rank: current.rank });
    current.place?.();
  };

  function go(next: number, force = false) {
    if (next < 0 || next >= factories.length || (next === index && !force)) return;
    if (current?.hold && !force) return; // a card holds the story until it is answered
    if (guard && next !== index) next = guard(index, next);
    index = next;
    const scene = factories[index]!();
    // With reduced motion the story only moves when asked.
    if (reduced()) scene.duration = 0;
    current = scene;
    paused = false;
    bar.classList.remove("is-held");
    syncPause();
    spent = 0;
    startedAt = performance.now();

    [...bar.children].forEach((seg, i) => {
      seg.setAttribute("aria-current", String(i === index));
      (seg.firstElementChild as HTMLElement).style.transform = `scaleX(${i < index ? 1 : 0})`;
    });

    // Old text leaves in place; the field carries the transition.
    for (const old of stage.querySelectorAll(".scene:not(.leaving)")) {
      old.classList.add("leaving");
      old.getAnimations({ subtree: true }).forEach((a) => a.play());
      void fadeOut(old).then(() => old.remove());
    }
    stage.append(scene.el);
    if (scene.duration > 0) scene.duration = dwellFor(scene.el);
    field.shimmer(false);
    scene.play(); // text first: a figure's height moves the slot below it
    retarget();
    // One ring ripples out from the middle of the scene's field slot.
    const at = (scene.el.querySelector(".slot") ?? stage).getBoundingClientRect();
    ambient.scene(at.left + at.width / 2, at.top + at.height / 2);
  }

  const next = () => go(index + 1);
  const prev = () => go(index - 1);

  const tick = (now: number) => {
    const scene = current;
    if (scene && scene.duration > 0 && !paused && !scene.interacted) {
      const t = (spent + now - startedAt) / scene.duration;
      const fill = bar.children[index]?.firstElementChild as HTMLElement | undefined;
      if (fill) fill.style.transform = `scaleX(${Math.min(1, t)})`;
      if (t >= 1) next();
    }
    raf = requestAnimationFrame(tick);
  };

  // Tap the right 70% to go forward, the left 30% to go back, hold to pause.
  let downAt = 0;
  let holdTimer = 0;
  const onButton = (e: Event) => (e.target as HTMLElement).closest("button, a, input, select, label, form, [data-interactive]");
  stage.addEventListener("pointerdown", (e) => {
    if (onButton(e) || current?.hold) return;
    downAt = performance.now();
    holdTimer = window.setTimeout(() => setPaused(true), HOLD_MS);
  });
  stage.addEventListener("pointerup", (e) => {
    clearTimeout(holdTimer);
    if (onButton(e) || !downAt) return;
    const held = performance.now() - downAt > HOLD_MS;
    downAt = 0;
    if (held) return setPaused(false);
    if (e.clientX / window.innerWidth < 0.3) prev();
    else next();
  });
  stage.addEventListener("pointercancel", () => {
    clearTimeout(holdTimer);
    downAt = 0;
    setPaused(false);
  });
  pauseBtn.addEventListener("click", () => setPaused(!paused));
  closeBtn.addEventListener("click", onExit);
  homeLink.addEventListener("click", (e) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    onExit();
  });

  // Keys work whatever has focus, except where the key belongs to the control: typing, a select, a slider.
  const takesKeys = (t: EventTarget | null) => {
    const el = t as HTMLElement | null;
    if (!el?.closest) return false;
    if (el.closest("textarea, select, [contenteditable=true]")) return true;
    const input = el.closest("input");
    return !!input && !["button", "checkbox", "radio", "submit", "reset"].includes(input.type);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey || takesKeys(e.target)) return;
    if (current?.hold && e.key !== "Escape") return;
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
    else if (e.key === " ") {
      e.preventDefault(); // a focused button would also click on release: the story handles Space once
      setPaused(!paused);
    } else if (e.key === "Escape") onExit();
  };
  const onKeyUp = (e: KeyboardEvent) => {
    if (e.key === " " && !takesKeys(e.target)) e.preventDefault();
  };
  window.addEventListener("keyup", onKeyUp);
  // A pointer click lets go of the button's focus; keyboard focus keeps its ring through :focus-visible.
  story.addEventListener("pointerup", (e) => (e.target as HTMLElement).closest("button")?.blur());
  window.addEventListener("keydown", onKey);
  const onHide = () => {
    if (document.hidden) setPaused(true);
  };
  document.addEventListener("visibilitychange", onHide);

  // The slots move when the window resizes or the fonts arrive; the cells follow.
  let lastSize = "";
  const watch = new ResizeObserver(() => {
    const size = `${stage.clientWidth}x${stage.clientHeight}`;
    if (lastSize && size !== lastSize) retarget(0);
    lastSize = size;
  });
  watch.observe(stage);
  void document.fonts.ready.then(() => retarget(0));

  syncPause();
  go(0);
  raf = requestAnimationFrame(tick);

  return {
    refresh: () => retarget(0),
    stop() {
      disposed = true;
      cancelAnimationFrame(raf);
      clearTimeout(holdTimer);
      watch.disconnect();
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("keyup", onKeyUp);
      document.removeEventListener("visibilitychange", onHide);
    },
  };
}
