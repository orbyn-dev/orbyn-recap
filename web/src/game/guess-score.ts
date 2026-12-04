// Guess your year: the question set and the scoring, as pure functions (no DOM).
// The cards and the flow that use them live in guess.ts; docs/design.md has the rules.

// The ".js" lets the server project's NodeNext check read this file, which its tests import. It is a type import.
import type { Recap } from "../data/api.js";

export type RoundId = "total" | "weekdays" | "months" | "streak" | "languages" | "repositories";

export interface Round {
  id: RoundId;
  /** The id of the story scene that reveals the answer. */
  scene: RoundId;
  question: string;
  kind: "slider" | "choice";
  /** Choices, in the order they are shown. */
  options?: string[];
  /** Slider range and how the track maps to it. */
  min?: number;
  max?: number;
  scale?: "log" | "linear";
  answer: number | string;
}

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** What fills a language question when the person has fewer than four languages. */
const FILLER = ["TypeScript", "Python", "JavaScript", "Go", "Rust", "Java"];
const TOTAL_MAX = 50000;
const CHOICES = 4;

const argmax = (xs: number[]): number => xs.indexOf(Math.max(...xs));
const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0);

/** A repeatable shuffle: the same login and round always give the same order, so a replay asks the same question. */
function shuffled<T>(items: T[], seed: string): T[] {
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  let s = h >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

function languageOptions(r: Recap): string[] {
  const own = r.languages.map((l) => l.name);
  const fill = FILLER.filter((n) => !own.includes(n));
  return [...own, ...fill].slice(0, CHOICES);
}

/** The rounds this year can ask, in story order. A round that can't make a fair question is left out. */
export function buildRounds(r: Recap): Round[] {
  const rounds: Round[] = [];
  const year = r.year;
  if (r.totals.contributions > 0) {
    rounds.push({
      id: "total",
      scene: "total",
      question: `How many contributions did you make in ${year}?`,
      kind: "slider",
      min: 0,
      max: TOTAL_MAX,
      scale: "log",
      answer: r.totals.contributions,
    });
  }
  if (sum(r.weekdays) > 0) {
    rounds.push({ id: "weekdays", scene: "weekdays", question: "Which day of the week were you busiest?", kind: "choice", options: DAYS, answer: DAYS[argmax(r.weekdays)]! });
  }
  if (sum(r.months) > 0) {
    rounds.push({ id: "months", scene: "months", question: "Which month was your busiest?", kind: "choice", options: MONTHS, answer: MONTHS[argmax(r.months)]! });
  }
  if (r.longest_streak.days > 0) {
    rounds.push({
      id: "streak",
      scene: "streak",
      question: "How many days in a row was your longest streak?",
      kind: "slider",
      min: 0,
      max: r.calendar.length || 365,
      scale: "linear",
      answer: r.longest_streak.days,
    });
  }
  const top = r.languages[0];
  if (top) {
    rounds.push({
      id: "languages",
      scene: "languages",
      question: "What was your top language?",
      kind: "choice",
      options: shuffled(languageOptions(r), `${r.login}:languages`),
      answer: top.name,
    });
  }
  // Private repositories are never offered: their names stay on the server.
  const open = r.top_repos.filter((x) => !x.private).slice(0, CHOICES);
  if (open.length >= 2) {
    const best = open.reduce((a, b) => (b.commits > a.commits ? b : a));
    rounds.push({
      id: "repositories",
      scene: "repositories",
      question: "Which repository got most of your commits?",
      kind: "choice",
      options: shuffled(open.map((x) => x.name), `${r.login}:repositories`),
      answer: best.name,
    });
  }
  return rounds;
}

/** 100 at the exact number, falling to 0 at a factor of four away (on the +1 log scale, so zero is a fair guess). */
export function scoreSlider(guess: number, actual: number): number {
  const off = Math.abs(Math.log(guess + 1) - Math.log(actual + 1));
  return Math.round(100 * Math.max(0, 1 - off / Math.log(4)));
}

/** 100 for the right choice; weekdays and months give half for the neighbour either side, wrapping round. */
export function scoreChoice(round: Round, pick: string): number {
  if (pick === round.answer) return 100;
  if (round.id !== "weekdays" && round.id !== "months") return 0;
  const list = round.options ?? [];
  const a = list.indexOf(String(round.answer));
  const b = list.indexOf(pick);
  if (a < 0 || b < 0) return 0;
  const gap = Math.abs(a - b);
  return Math.min(gap, list.length - gap) === 1 ? 50 : 0;
}

export const scoreRound = (round: Round, pick: number | string): number =>
  round.kind === "slider" ? scoreSlider(Number(pick), Number(round.answer)) : scoreChoice(round, String(pick));

/** A log slider is walked in this many steps, so an arrow key always moves it by about the same share. */
export const LOG_STEPS = 300;

/** The number of steps along a slider's track: one per value when linear. */
export const sliderSteps = (round: Round): number => (round.scale === "log" ? LOG_STEPS : (round.max ?? 0) - (round.min ?? 0));

/** The value at a step of the track. */
export function sliderValue(round: Round, step: number): number {
  const min = round.min ?? 0;
  const max = round.max ?? 0;
  if (round.scale !== "log") return Math.round(min + step);
  return Math.round(Math.expm1((step / LOG_STEPS) * Math.log1p(max)));
}
