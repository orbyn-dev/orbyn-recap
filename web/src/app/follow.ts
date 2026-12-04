// Keeps the field's cells on a slot as the page moves around it.

import type { Field, Target } from "../field/field";
import { boxOf } from "../field/layouts";

/** Keeps the cells on a slot while its size changes. Returns a stop function. */
export function follow(field: Field, slotEl: Element, targets: () => Target[]): () => void {
  // Cells live on a fixed canvas in window coordinates, so they move whenever the slot does:
  // a resize, a sibling growing, the fonts arriving late or the page scrolling.
  const keyOf = () => {
    const b = boxOf(slotEl);
    return `${b.x}|${b.y}|${b.w}|${b.h}`;
  };
  let last = keyOf();
  let raf = 0;
  const check = () => {
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {
      if (!slotEl.isConnected) return;
      const key = keyOf();
      if (key === last) return;
      last = key;
      field.to(targets(), { spread: 0 });
    });
  };
  const watch = new ResizeObserver(check);
  watch.observe(slotEl);
  // The slot also moves when what is around it changes height (a caption, a second field): watch its siblings too.
  for (const sib of Array.from(slotEl.parentElement?.children ?? [])) if (sib !== slotEl) watch.observe(sib);
  document.addEventListener("scroll", check, { capture: true, passive: true });
  window.addEventListener("resize", check);
  void document.fonts?.ready.then(check);
  return () => {
    cancelAnimationFrame(raf);
    watch.disconnect();
    document.removeEventListener("scroll", check, { capture: true });
    window.removeEventListener("resize", check);
  };
}
