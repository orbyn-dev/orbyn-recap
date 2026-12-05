// game/ owns Guess your year: the question cards, the flow around the story and the scoring rules.
// Guess your year: the question cards and the game's state. The story player asks for a card before
// each round's scene, and for the result line and the score row after it. The rules are in docs/design.md.

import type { Recap } from "../data/api";
import { track } from "../data/analytics";
import { MOTION, fmt, h, plural, reduced, rise, riseAll } from "../ui/anim";
import { buildRounds, scoreRound, sliderSteps, sliderValue, type Round } from "./guess-score";
import type { Scene } from "../story/scenes";

interface Answer {
  pick: number | string;
  points: number;
}

export interface Game {
  rounds: Round[];
  answers: Map<string, Answer>;
  total(): number;
  max(): number;
}

/** The game for one recap, or null when no round can make a fair question. */
export function newGame(recap: Recap): Game | null {
  const rounds = buildRounds(recap);
  if (!rounds.length) return null;
  const answers = new Map<string, Answer>();
  return {
    rounds,
    answers,
    total: () => [...answers.values()].reduce((sum, a) => sum + a.points, 0),
    max: () => rounds.length * 100,
  };
}

const roundAt = (game: Game, sceneIds: readonly string[], index: number) => game.rounds.find((r) => r.scene === sceneIds[index]);

/** Forward moves stop at the first round not yet guessed, so no question is skipped. */
export function gate(game: Game, sceneIds: readonly string[], from: number, to: number): number {
  for (let i = from + 1; i <= to; i++) {
    const r = roundAt(game, sceneIds, i);
    if (r && !game.answers.has(r.id)) return i;
  }
  return to;
}

/** The scene factories with the game wired in: a card first, then the scene with its result line. */
export function withGuess(game: Game, sceneIds: readonly string[], base: (() => Scene)[], go: (index: number, force?: boolean) => void): (() => Scene)[] {
  return base.map((make, i) => {
    const round = roundAt(game, sceneIds, i);
    if (!round) return make;
    return () => {
      const answer = game.answers.get(round.id);
      if (!answer) {
        const lock = (pick: number | string) => {
          game.answers.set(round.id, { pick, points: scoreRound(round, pick) });
          go(i, true);
        };
        return card(round, game.rounds.indexOf(round) + 1, game.rounds.length, lock);
      }
      return withResult(make(), round, answer);
    };
  });
}

// ---- The result under the scene's caption ----

/** One line, in body text: what was guessed and what it scored. Full points are lit. */
function withResult(scene: Scene, round: Round, a: Answer): Scene {
  const said = round.kind === "slider" ? `You guessed ${fmt(Number(a.pick))}` : `You picked ${a.pick}`;
  const points = h("span", { class: a.points === 100 ? "hl" : "", text: plural(a.points, "point") });
  const line = h("p", { class: "caption guess-result" }, `${said} · `, points);
  // Under the scene's own last caption when it has one; else at the foot. Only direct children count:
  // a caption inside a row (a repository's language line) belongs to that row, not to the scene.
  const anchor = [...scene.el.children].filter((c) => c.matches(".caption, .lede")).pop();
  if (anchor) anchor.after(line);
  else scene.el.append(line);
  const play = scene.play.bind(scene);
  scene.play = () => {
    play();
    rise(line, 560);
  };
  return scene;
}

// ---- The card ----

function card(round: Round, n: number, of: number, lock: (pick: number | string) => void): Scene {
  const eyebrow = h("p", { class: "eyebrow", text: `Guess ${n} of ${of}` });
  const head = h("h2", { class: "headline", text: round.question, attrs: { id: `guess-q-${round.id}` } });
  const control = round.kind === "slider" ? sliderControl(round, head.id) : choiceControl(round, head.id);
  const button = h("button", { class: "btn btn-accent guess-lock", text: "Lock it in", attrs: { type: "button" } });
  const actions = h("div", { class: "guess-actions" }, button);
  const el = h("section", { class: "scene scene-guess", attrs: { "aria-label": `Guess ${n} of ${of}` } }, eyebrow, head, control.el, actions);

  let locked = false;
  const submit = () => {
    const pick = control.pick();
    if (locked || pick === null) return;
    locked = true;
    window.removeEventListener("keydown", onKey);
    lock(pick);
  };
  const sync = () => (button.disabled = control.pick() === null);
  control.onChange(sync);
  sync();
  button.addEventListener("click", submit);

  // Enter locks in from anywhere in the card (or with nothing focused), whatever else the story does with keys.
  function onKey(e: KeyboardEvent) {
    if (!el.isConnected) return window.removeEventListener("keydown", onKey);
    const t = e.target as HTMLElement;
    if (e.key !== "Enter" || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (t !== document.body && !el.contains(t)) return;
    if (t.closest(".guess-actions")) return; // the button's own click does it
    e.preventDefault();
    control.enter(t);
    submit();
  }
  window.addEventListener("keydown", onKey);

  return {
    id: `guess-${round.id}`,
    label: `Guess ${n}`,
    duration: 0,
    spread: MOTION.spread.default,
    hold: true,
    el,
    // The field's cells draw above the page, so they give way while a card is up: only the ambient grid stays behind it.
    targets: () => [],
    play() {
      riseAll([eyebrow, head, control.el, actions], 0, 70);
      control.focus();
    },
  };
}

interface Control {
  el: HTMLElement;
  /** The current pick, or null when the person has not chosen yet. */
  pick(): number | string | null;
  onChange(fn: () => void): void;
  /** Enter pressed on `target`: a focused choice counts as picked. */
  enter(target: HTMLElement): void;
  focus(): void;
}

// ---- Choices: a radio group ----

function choiceControl(round: Round, labelId: string): Control {
  const options = round.options ?? [];
  let picked = -1;
  let notify = () => {};
  const group = h("div", { class: `guess-choices choices-${round.id}`, attrs: { role: "radiogroup", "aria-labelledby": labelId, tabindex: "-1" } });
  const buttons = options.map((name, i) => {
    const b = h("button", { class: "guess-choice", attrs: { type: "button", role: "radio", "aria-checked": "false", tabindex: i === 0 ? "0" : "-1" } }, h("span", { text: name }));
    b.addEventListener("click", () => choose(i, false));
    return b;
  });
  group.append(...buttons);

  function choose(i: number, move: boolean) {
    picked = i;
    buttons.forEach((b, k) => {
      b.setAttribute("aria-checked", String(k === i));
      b.tabIndex = k === i ? 0 : -1;
    });
    if (move) buttons[i]!.focus();
    notify();
  }
  // Arrow keys move the choice with the focus, as a native radio group does.
  group.addEventListener("keydown", (e) => {
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? -1 : 0;
    // From the group itself with nothing picked, the first arrow lands on the first (or last) choice.
    const from = at >= 0 ? at : picked >= 0 ? picked : step > 0 ? -1 : 0;
    if (step) choose((from + step + buttons.length) % buttons.length, true);
    else if (e.key === " " && at >= 0) choose(at, false);
    else if (e.key === "Home") choose(0, true);
    else if (e.key === "End") choose(buttons.length - 1, true);
    else return;
    e.preventDefault();
  });

  return {
    el: group,
    pick: () => (picked < 0 ? null : options[picked]!),
    onChange: (fn) => (notify = fn),
    enter: (target) => {
      const i = buttons.indexOf(target as HTMLButtonElement);
      if (i >= 0) choose(i, false);
    },
    // Nothing picked yet: the group takes focus, so no single choice looks chosen before it is.
    focus: () => (picked >= 0 ? buttons[picked]! : group).focus({ preventScroll: true }),
  };
}

// ---- Sliders: our own, so the number can ride above the thumb ----

function sliderControl(round: Round, labelId: string): Control {
  const steps = sliderSteps(round);
  const max = round.max ?? 0;
  let goal = Math.round(steps / 2); // where the thumb is going
  let shown = goal; // where it is drawn, on a spring toward the goal
  let velocity = 0;
  let raf = 0;
  let dragging = false;
  let notify = () => {};

  const num = h("span", { class: "guess-num", attrs: { "aria-hidden": "true" } });
  const readout = h("div", { class: "guess-readout" }, num);
  const fill = h("i", { class: "guess-fill" });
  const thumb = h("i", { class: "guess-thumb" });
  const track = h(
    "div",
    {
      class: "guess-track",
      attrs: { role: "slider", tabindex: "0", "aria-labelledby": labelId, "aria-valuemin": String(round.min ?? 0), "aria-valuemax": String(max), "data-interactive": "" },
    },
    h("i", { class: "guess-rail" }),
    fill,
    thumb,
  );
  const ends = h("div", { class: "guess-ends caption" }, h("span", { text: fmt(round.min ?? 0) }), h("span", { text: fmt(max) }));
  const el = h("div", { class: "guess-slider" }, readout, h("div", { class: "guess-track-wrap" }, track), ends);

  const value = () => sliderValue(round, goal);

  function render() {
    const pct = (shown / steps) * 100;
    thumb.style.left = fill.style.width = `${pct}%`;
    num.textContent = fmt(sliderValue(round, Math.round(shown)));
    // The number rides above the thumb and stays inside the card.
    const at = track.offsetLeft + (pct / 100) * track.clientWidth;
    const half = num.offsetWidth / 2;
    num.style.left = `${Math.min(Math.max(at, half), Math.max(half, readout.clientWidth - half))}px`;
  }

  function fly() {
    cancelAnimationFrame(raf);
    if (reduced() || dragging) {
      shown = goal;
      velocity = 0;
      return render();
    }
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.032, (now - last) / 1000);
      last = now;
      const { stiffness, damping } = MOTION.spring;
      velocity += (stiffness * (goal - shown) - damping * velocity) * dt;
      shown += velocity * dt;
      const settled = Math.abs(goal - shown) < 0.02 && Math.abs(velocity) < 0.05;
      if (settled) {
        shown = goal;
        velocity = 0;
      }
      render();
      if (!settled && el.isConnected) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
  }

  function set(next: number) {
    goal = Math.min(steps, Math.max(0, Math.round(next)));
    track.setAttribute("aria-valuenow", String(value()));
    track.setAttribute("aria-valuetext", fmt(value()));
    fly();
    notify();
  }

  /** An arrow moves a step; on the log track it moves on to the next different number. */
  function nudge(dir: number, count: number) {
    let next = goal + dir * count;
    if (count === 1) while (next > 0 && next < steps && sliderValue(round, next) === value()) next += dir;
    set(next);
  }

  track.addEventListener("keydown", (e) => {
    if (e.key === "ArrowRight" || e.key === "ArrowUp") nudge(1, 1);
    else if (e.key === "ArrowLeft" || e.key === "ArrowDown") nudge(-1, 1);
    else if (e.key === "PageUp") nudge(1, 10);
    else if (e.key === "PageDown") nudge(-1, 10);
    else if (e.key === "Home") set(0);
    else if (e.key === "End") set(steps);
    else return;
    e.preventDefault();
  });

  const fromPointer = (e: PointerEvent) => {
    const box = track.getBoundingClientRect();
    set(((e.clientX - box.left) / Math.max(1, box.width)) * steps);
  };
  track.addEventListener("pointerdown", (e) => {
    track.setPointerCapture(e.pointerId);
    track.focus({ preventScroll: true });
    fromPointer(e); // a press springs to the spot, a drag then follows the finger
    dragging = true;
  });
  track.addEventListener("pointermove", (e) => {
    if (dragging) fromPointer(e);
  });
  const release = () => (dragging = false);
  track.addEventListener("pointerup", release);
  track.addEventListener("pointercancel", release);

  // The track's width changes with the window and with --k: place the number again.
  new ResizeObserver(() => render()).observe(el);
  set(goal);
  shown = goal;

  return {
    el,
    pick: () => value(),
    onChange: (fn) => (notify = fn),
    enter: () => {},
    focus: () => track.focus({ preventScroll: true }),
  };
}

// ---- The score row on the final page ----

const bestKey = (r: Recap) => `orbyn-recap-guess-best:${r.login.toLowerCase()}:${r.year}`;

function readBest(r: Recap): number | null {
  try {
    const n = Number(localStorage.getItem(bestKey(r)));
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch {
    return null;
  }
}

function saveBest(r: Recap, score: number) {
  try {
    localStorage.setItem(bestKey(r), String(score));
  } catch {
    // Storage can be blocked: the score still shows, it just isn't kept.
  }
}

/** "Guess score 412 / 600", a square for each round, and the best score when this one is lower. */
export function scoreRow(game: Game, recap: Recap): { row: HTMLElement; suffix: string } {
  const score = game.total();
  const max = game.max();
  track("game_finished", { score, max });
  const best = readBest(recap);
  if (best === null || score > best) saveBest(recap, score);
  const squares = game.rounds.map((round) => {
    const points = game.answers.get(round.id)?.points ?? 0;
    const sq = h("i", { class: "guess-sq", attrs: { role: "img", "aria-label": `${round.question} ${plural(points, "point")}` } });
    sq.style.setProperty("--p", String(points / 100));
    return sq;
  });
  const row = h(
    "div",
    { class: "guess-score", attrs: { role: "group", "aria-label": `Guess score ${score} out of ${max}` } },
    h("p", { class: "guess-score-text", text: `Guess score ${fmt(score)} / ${fmt(max)}` }),
    h("span", { class: "guess-squares" }, ...squares),
    ...(best !== null && best > score ? [h("p", { class: "caption", text: `Best ${fmt(best)}` })] : []),
  );
  return { row, suffix: ` · I scored ${score}/${max} guessing my year` };
}
