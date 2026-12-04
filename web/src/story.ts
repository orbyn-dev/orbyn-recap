// The story player: segmented progress, tap or keys to move, hold to pause.

import type { Recap } from "./api";
import { EASE, animate, h, reduced } from "./anim";
import type { Sky } from "./fx/sky";
import { sceneFactories, type Scene } from "./scenes";
import { summaryScene } from "./summary";

export function playStory(root: HTMLElement, recap: Recap, sky: Sky, onExit: () => void): () => void {
  let factories: (() => Scene)[] = [];
  let current: Scene | null = null;
  let index = -1;
  let startedAt = 0;
  let elapsedBeforePause = 0;
  let paused = false;
  let raf = 0;

  const stage = h("div", { class: "stage" });
  const bar = h("div", { class: "progress", attrs: { role: "tablist", "aria-label": "Story" } });
  const pauseBtn = h("button", { class: "icon-btn", attrs: { "aria-label": "Pause" } });
  const closeBtn = h("button", { class: "icon-btn", attrs: { "aria-label": "Close story" }, text: "×" });
  const top = h("div", { class: "story-top" }, bar, pauseBtn, closeBtn);
  const hint = h("p", { class: "story-hint", text: "Tap the sides or use ← → · Hold to pause" });
  const story = h("div", { class: "story" }, top, stage, hint);
  root.replaceChildren(story);

  const build = () => {
    factories = [
      ...sceneFactories(recap),
      () =>
        summaryScene(recap, {
          replay: () => go(0, true),
          restart: onExit,
        }),
    ];
    const labels = ["Hello", "Total", "Rhythm", "Seasons", "Streak", "Languages", "Together", "Repositories", "Persona", "Summary"];
    bar.replaceChildren(
      ...factories.map((_, i) => {
        const seg = h("button", { class: "seg", attrs: { "aria-label": `Scene ${i + 1}: ${labels[i] ?? ""}` } }, h("span", { class: "seg-fill" }));
        seg.addEventListener("click", (e) => {
          e.stopPropagation();
          go(i);
        });
        return seg;
      }),
    );
  };

  const setPaused = (p: boolean) => {
    if (p === paused) return;
    paused = p;
    if (p) elapsedBeforePause += performance.now() - startedAt;
    else startedAt = performance.now();
    pauseBtn.setAttribute("aria-label", p ? "Play" : "Pause");
    pauseBtn.classList.toggle("is-paused", p);
    story.classList.toggle("paused", p);
    stage.getAnimations({ subtree: true }).forEach((a) => (p ? a.pause() : a.play()));
  };

  function go(next: number, force = false) {
    if (next < 0 || next >= factories.length || (next === index && !force)) return;
    const forward = next > index || force;
    index = next;
    const scene = factories[index]!();
    // With reduced motion the story does not move on its own.
    if (reduced()) scene.duration = 0;
    current = scene;
    paused = false;
    story.classList.remove("paused");
    pauseBtn.classList.remove("is-paused");
    elapsedBeforePause = 0;
    startedAt = performance.now();
    document.documentElement.style.setProperty("--accent", scene.accent);
    sky.setTint(scene.accent);
    sky.jump(forward ? 1 : -0.6);

    [...bar.children].forEach((seg, i) => {
      seg.classList.toggle("done", i < index);
      seg.classList.toggle("active", i === index);
      seg.setAttribute("aria-current", String(i === index));
      (seg.firstElementChild as HTMLElement).style.transform = i < index ? "scaleX(1)" : "scaleX(0)";
    });

    // Every scene still on stage leaves, even when skipping fast.
    for (const old of stage.querySelectorAll(".scene:not(.leaving)")) {
      old.classList.add("leaving");
      old.getAnimations({ subtree: true }).forEach((a) => a.play());
      const out = animate(
        old,
        [
          { opacity: 1, transform: "none", filter: "blur(0)" },
          { opacity: 0, transform: `translateX(${forward ? -60 : 60}px) scale(.94)`, filter: "blur(10px)" },
        ],
        { duration: 450, easing: EASE.inOut },
      );
      out.finished.then(() => old.remove(), () => old.remove());
    }
    stage.append(scene.el);
    scene.play(sky);
  }

  const next = () => (index < factories.length - 1 ? go(index + 1) : undefined);
  const prev = () => go(index - 1);

  const tick = (now: number) => {
    const scene = current;
    if (scene && scene.duration > 0 && !paused) {
      const t = (elapsedBeforePause + now - startedAt) / scene.duration;
      const fill = bar.children[index]?.firstElementChild as HTMLElement | undefined;
      if (fill) fill.style.transform = `scaleX(${Math.min(1, t)})`;
      if (t >= 1) next();
    }
    raf = requestAnimationFrame(tick);
  };

  // Tap zones and hold-to-pause.
  let downAt = 0;
  let holdTimer = 0;
  stage.addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest("button, a")) return;
    downAt = performance.now();
    holdTimer = window.setTimeout(() => setPaused(true), 220);
  });
  stage.addEventListener("pointerup", (e) => {
    clearTimeout(holdTimer);
    if ((e.target as HTMLElement).closest("button, a")) return;
    if (performance.now() - downAt > 220) return setPaused(false);
    const x = e.clientX / window.innerWidth;
    if (x < 0.3) prev();
    else next();
  });
  stage.addEventListener("pointercancel", () => {
    clearTimeout(holdTimer);
    setPaused(false);
  });
  pauseBtn.addEventListener("click", () => setPaused(!paused));
  closeBtn.addEventListener("click", onExit);

  const onKey = (e: KeyboardEvent) => {
    if (e.key === "ArrowRight") next();
    else if (e.key === "ArrowLeft") prev();
    else if (e.key === " ") {
      e.preventDefault();
      setPaused(!paused);
    } else if (e.key === "Escape") onExit();
  };
  window.addEventListener("keydown", onKey);
  const onHide = () => document.hidden && setPaused(true);
  document.addEventListener("visibilitychange", onHide);

  build();
  go(0);
  raf = requestAnimationFrame(tick);
  animate(top, [{ opacity: 0, transform: "translateY(-12px)" }, { opacity: 1, transform: "none" }], { duration: 600 });

  return () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", onHide);
  };
}
