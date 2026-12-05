// Anonymous product analytics with PostHog. This module owns all of it: loading the SDK late, queuing events until
// it is there, the experiment flag and the survey's events. Nothing here stores anything in the browser (memory
// persistence, no cookies) and no GitHub username leaves it (analytics-sanitize.ts rewrites every event).
// Without VITE_POSTHOG_KEY there is no PostHog at all: every call below is a no-op.

import type { PostHog, Survey } from "posthog-js";
import { cleanUrl, sanitizeEvent } from "./analytics-sanitize";

const KEY = import.meta.env.VITE_POSTHOG_KEY as string | undefined;
const HOST = (import.meta.env.VITE_POSTHOG_HOST as string | undefined) || "/ingest";

export type Props = Record<string, string | number | boolean | null | Record<string, unknown>[]>;

let ph: PostHog | null = null;
let started = false;
const queue: (() => void)[] = [];
const QUEUE_MAX = 200;

/** Calls wait here until PostHog has loaded; they run in order. */
function whenLoaded(fn: () => void): void {
  if (!KEY) return;
  if (ph) fn();
  else if (queue.length < QUEUE_MAX) queue.push(fn);
}

/** After the page has painted and gone idle, so the SDK never competes with the first paint. */
function afterPaint(run: () => void): void {
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    run();
  };
  const idle = () => {
    if ("requestIdleCallback" in window) window.requestIdleCallback(once, { timeout: 4000 });
    else setTimeout(once, 2000);
    setTimeout(once, 6000); // a busy page still gets measured
  };
  if (document.readyState === "complete") idle();
  else window.addEventListener("load", idle, { once: true });
}

/** Starts PostHog once, after the page has loaded. Safe to call from every entry. */
export function startAnalytics(): void {
  if (started) return;
  started = true;
  if (!KEY) {
    if (import.meta.env.DEV) console.error("VITE_POSTHOG_KEY variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once VITE_POSTHOG_KEY is configured");
    return;
  }
  afterPaint(() => {
    void import("posthog-js").then(({ posthog }) => {
      posthog.init(KEY, {
        api_host: HOST,
        ui_host: "https://us.posthog.com",
        defaults: "2026-08-30",
        persistence: "memory", // no cookies and no localStorage: the site promises none
        person_profiles: "identified_only", // and identify is never called
        capture_pageview: "history_change",
        capture_pageleave: true,
        autocapture: true,
        mask_all_text: true,
        mask_all_element_attributes: true,
        capture_exceptions: true,
        capture_performance: { web_vitals: true, network_timing: false },
        disable_session_recording: true,
        before_send: (event) => sanitizeEvent(event as never, location.host, location.pathname) as never,
        loaded: () => {
          // The /flags request sends the first page's address as person properties, and before_send never sees it.
          // Replace that address with the clean one, so a username cannot leave this way either.
          posthog.persistence?.register({
            $initial_person_info: { r: document.referrer ? cleanUrl(document.referrer, location.host) : "$direct", u: cleanUrl(location.href, location.host) },
          });
          ph = posthog;
          posthog.onFeatureFlags(checkSurvey);
          posthog.onSurveysLoaded(checkSurvey);
          for (const fn of queue.splice(0)) fn();
        },
      });
    });
  });
}

/** One event, snake_case, with no username, name or repository in its properties. */
export function track(event: string, props: Props = {}): void {
  whenLoaded(() => ph?.capture(event, props));
}

/** The variant of an experiment flag, or undefined while PostHog has not loaded. Reading it sends the exposure, so read it only where the variant is used. */
export function flag(key: string): string | boolean | undefined {
  return ph?.getFeatureFlag(key);
}

// ---- The survey: PostHog decides whether it is active, we draw it ----

export const SURVEY_ID = "01a2440c-2cda-0000-3b4c-79c021a95215";
export const SURVEY_QUESTION_ID = "4cea01fe-f188-404b-934b-e829c63e552b";

export interface SurveyOffer {
  /** The question as the survey defines it. */
  question: string;
  scale: number;
  low: string;
  high: string;
  shown(): void;
  sent(rating: number): void;
  dismissed(): void;
}

let offerTo: ((offer: SurveyOffer) => boolean) | null = null;
let offeredThisLoad = false;
let checking = false;
let retries = 0;

function makeOffer(survey: Survey): SurveyOffer | null {
  const q = survey.questions.find((x) => x.id === SURVEY_QUESTION_ID);
  if (!q || q.type !== "rating") return null;
  const base = { $survey_id: survey.id, $survey_iteration: survey.current_iteration ?? null };
  return {
    question: q.question,
    scale: q.scale ?? 5,
    low: q.lowerBoundLabel || "Meh",
    high: q.upperBoundLabel || "Loved it",
    shown: () => track("survey shown", base),
    sent: (rating) =>
      track("survey sent", {
        ...base,
        $survey_submission_id: crypto.randomUUID(),
        $survey_completed: true,
        $survey_questions: [{ id: q.id ?? SURVEY_QUESTION_ID, question: q.question }],
        [`$survey_response_${q.id}`]: rating,
      }),
    dismissed: () => track("survey dismissed", base),
  };
}

/** Looks for the survey once PostHog, its flags and its surveys are in, and hands it to whoever asked. */
function checkSurvey(): void {
  if (!ph || !offerTo || offeredThisLoad || checking) return;
  checking = true;
  ph.getActiveMatchingSurveys((surveys) => {
    checking = false;
    const survey = surveys.find((s) => s.id === SURVEY_ID);
    const offer = survey && makeOffer(survey);
    if (!offerTo || offeredThisLoad || !offer) return;
    // The drawer says false while its page is not on screen yet (or has gone): try again shortly, a few times.
    if (offerTo(offer)) {
      offeredThisLoad = true;
      offerTo = null;
    } else if (retries++ < 8) setTimeout(checkSurvey, 500);
  });
}


/** Asks for the survey to be drawn when PostHog says it is active. At most once per page load. Returns a way to withdraw. */
export function offerSurvey(draw: (offer: SurveyOffer) => boolean): () => void {
  if (!KEY || offeredThisLoad) return () => {};
  offerTo = draw;
  retries = 0;
  whenLoaded(checkSurvey);
  return () => {
    if (offerTo === draw) offerTo = null;
  };
}
