// The "How was your recap?" row under the final page's links. PostHog decides whether the survey is active
// (data/analytics.ts); this draws it: five numbers, a close button and a short thanks. It adds a row in free room,
// never moves what is already on screen, and stores nothing in the browser.

import type { SurveyOffer } from "../data/analytics";
import { h, reduced } from "../ui/anim";
import { icon } from "../ui/icons";

let uid = 0;

export function surveyRow(offer: SurveyOffer): HTMLElement {
  const titleId = `survey-q-${++uid}`;
  const root = h("div", { class: "survey", attrs: { role: "group", "aria-labelledby": titleId, "aria-live": "polite" } });
  let answered = false;

  const close = h("button", { class: "icon-btn survey-x", attrs: { type: "button", "aria-label": "Close survey" } });
  close.append(icon("close"));
  const scale = h("div", { class: "survey-scale" });
  for (let n = 1; n <= offer.scale; n++) {
    const label = n === 1 ? `${n} of ${offer.scale}, ${offer.low}` : n === offer.scale ? `${n} of ${offer.scale}, ${offer.high}` : `${n} of ${offer.scale}`;
    const b = h("button", { class: "chip survey-n", text: String(n), attrs: { type: "button", "aria-label": label } });
    b.addEventListener("click", () => {
      if (answered) return;
      answered = true;
      offer.sent(n);
      root.style.minHeight = `${root.offsetHeight}px`; // the row keeps its height, so nothing below it moves
      root.replaceChildren(h("p", { class: "caption", text: "Thanks." }));
    });
    scale.append(b);
  }
  close.addEventListener("click", () => {
    if (!answered) offer.dismissed();
    answered = true;
    const next = root.nextElementSibling?.querySelector<HTMLElement>("button, a");
    root.remove();
    next?.focus();
  });

  // The question with its close button, then the numbers. The end labels live in each button's name and tooltip.
  scale.firstElementChild?.setAttribute("title", offer.low);
  scale.lastElementChild?.setAttribute("title", offer.high);
  root.append(h("p", { class: "caption survey-q", text: offer.question, attrs: { id: titleId } }), close, scale);
  offer.shown();
  if (!reduced()) root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
  return root;
}
