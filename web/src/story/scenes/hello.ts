import type { Recap } from "../../data/api";
import { MOTION, MONTHS, reduced, h, rise } from "../../ui/anim";
import { avatarEl, avatarNow, levelsFromImage } from "../../ui/avatar";
import type { Field } from "../../field/field";
import * as layout from "../../field/layouts";
import { boxOf } from "../../field/layouts";
import { caption, eyebrow, fit, mark, marksLayer, section, slot, type Scene } from "./parts";

/** How long the face holds before the days leave it for the month grids. */
const FACE_HOLD_MS = 1400;
const FACE_N = 19;

export function hello(r: Recap, field: Field): Scene {
  const e = eyebrow(`@${r.login} · ${r.year} on GitHub`);
  const title = h("h1", { class: "display", text: r.name ?? `@${r.login}` });
  const pic = avatarEl(r, 88);
  pic.classList.add("avatar-hello");
  const who = h("div", { class: "hello-name" }, pic, title);
  const s = slot("Twelve month grids like a wall calendar, one square for each day, shaded by how busy it was", "slot-fit clear");
  const c = caption("Every square is one day of your year. The stronger the square, the busier the day.");
  const marks = marksLayer();
  // The face first, drawn in the days, when the picture is ready and motion is allowed.
  const img = avatarNow(r);
  const face = !reduced() && img !== undefined ? levelsFromImage(img, r, FACE_N) : null;
  let phase: "face" | "months" = face ? "face" : "months";
  const el = section("hello", "Hello", e, who, s, c, marks);
  const fitSlot = () => fit(s, (room) => layout.monthMetrics(room) && { w: layout.monthMetrics(room).totalW, h: layout.monthMetrics(room).totalH });
  const months = () => {
    fitSlot();
    return layout.monthGrids(r, boxOf(s)).targets;
  };
  if (face) pic.style.opacity = "0";
  return {
    id: "hello",
    label: "Hello",
    duration: face ? 5600 + FACE_HOLD_MS : 5600,
    spread: phase === "face" ? 520 : MOTION.spread.hello,
    el,
    targets: () => {
      const m = months(); // the slot is always the month grids' size, so the words never move when the face gives way
      return phase === "face" ? layout.portrait(face!, FACE_N, boxOf(s), r.calendar.length) : m;
    },
    place() {
      marks.replaceChildren();
      if (phase === "face") return;
      const g = layout.monthGrids(r, boxOf(s));
      if (g.labels) for (const b of g.blocks) mark(marks, MONTHS[b.month]!, b.x, b.y + 2, { anchor: "l" });
    },
    play() {
      rise(e, 0);
      rise(title, 90, MOTION.text.titleRise);
      rise(c, 200);
      if (!face) return void rise(marks, 300);
      marks.style.opacity = "0";
      window.setTimeout(() => {
        if (!el.isConnected || el.classList.contains("leaving")) return;
        phase = "months";
        field.to(months(), { spread: MOTION.spread.hello });
        this.place?.();
        pic.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 420, fill: "both" });
        pic.style.opacity = "";
        marks.style.opacity = "";
        rise(marks, 200);
      }, FACE_HOLD_MS);
    },
  };
}
