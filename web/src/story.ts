// The story player: segmented progress, tap sides or keys to move, hold to pause.
// The player owns the field's targets: each scene says where the days go.

import type { Recap } from "./api";
import { fadeOut, h, reduced } from "./anim";
import type { Field } from "./field";
import { icon } from "./icons";
import { sceneFactories, type Scene } from "./scenes";
import { summaryScene } from "./summary";
import { themeSwitch } from "./theme";

const HOLD_MS = 220;

export function playStory(root: HTMLElement, recap: Recap, field: Field, onExit: () => void): () => void {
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
  const top = h("div", { class: "story-top" }, bar, h("div", { class: "story-bar" }, themeSwitch(), h("div", { class: "story-buttons" }, pauseBtn, closeBtn)));
  const hint = h("p", { class: "story-hint caption", text: "Arrow keys to move. Space to pause. Escape to close." });
  const story = h("div", { class: "story" }, top, stage, hint);
  root.replaceChildren(story);

  const factories: (() => Scene)[] = [
    ...sceneFactories(recap),
    () => summaryScene(recap, { replay: () => go(0, true), restart: onExit }),
  ];
  const labels = ["Hello", "Total", "By weekday", "By month", "Longest streak", "Languages", "With others", "Repositories", "Persona", "Summary"];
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
    if (p) spent += performance.now() - startedAt;
    else startedAt = performance.now();
    syncPause();
    stage.getAnimations({ subtree: true }).forEach((a) => (p ? a.pause() : a.play()));
  };

  const retarget = (spread?: number) => {
    if (!current || disposed) return;
    field.to(current.targets(), { spread: spread ?? current.spread });
  };

  function go(next: number, force = false) {
    if (next < 0 || next >= factories.length || (next === index && !force)) return;
    index = next;
    const scene = factories[index]!();
    // With reduced motion the story only moves when asked.
    if (reduced()) scene.duration = 0;
    current = scene;
    paused = false;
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
    field.shimmer(false);
    retarget();
    scene.play();
  }

  const next = () => go(index + 1);
  const prev = () => go(index - 1);

  const tick = (now: number) => {
    const scene = current;
    if (scene && scene.duration > 0 && !paused) {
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
  const onButton = (e: Event) => (e.target as HTMLElement).closest("button, a, input, select");
  stage.addEventListener("pointerdown", (e) => {
    if (onButton(e)) return;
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

  const onKey = (e: KeyboardEvent) => {
    const inControl = (e.target as HTMLElement).closest("button, a, input, select");
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
    else if (e.key === " " && !inControl) {
      e.preventDefault();
      setPaused(!paused);
    } else if (e.key === "Escape") onExit();
  };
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

  return () => {
    disposed = true;
    cancelAnimationFrame(raf);
    clearTimeout(holdTimer);
    watch.disconnect();
    window.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", onHide);
  };
}
