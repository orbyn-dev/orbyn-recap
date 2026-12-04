// Drag, tap, hover and arrow keys for a 3D year on the field. The story's depth scene and
// the comparison's both use this one implementation.

import type { Field } from "./field";

export interface DepthControls {
  /** The element that takes the pointer and keys. */
  target: HTMLElement;
  field: Field;
  /** Set to true once the person touches the view, so the scene stops auto-advancing. */
  scene: { interacted?: boolean };
  /** The floating chip that names the day under the pointer. */
  tip: HTMLElement;
  /** The tooltip text for the cell index under the pointer, or null for none. */
  text(index: number): string | null;
}

export function attachDepthControls({ target, field, scene, tip, text }: DepthControls): void {
  const hide = () => tip.classList.remove("on");
  const show = (x: number, y: number) => {
    const i = field.pick(x, y);
    const label = i === null ? null : text(i);
    const at = i === null ? null : field.anchor(i);
    if (!label || !at) return hide();
    tip.textContent = label;
    tip.classList.add("on");
    // The tip stays inside the screen: it slides in from an edge and never rises above the screen.
    const half = tip.offsetWidth / 2;
    tip.style.left = `${Math.min(Math.max(at.x, half + 8), document.documentElement.clientWidth - half - 8)}px`;
    tip.style.top = `${Math.max(at.y - 10, tip.offsetHeight + 8)}px`;
  };

  let drag: { x: number; y: number; moved: boolean } | null = null;
  target.addEventListener("pointerdown", (e) => {
    drag = { x: e.clientX, y: e.clientY, moved: false };
    target.setPointerCapture(e.pointerId);
    scene.interacted = true;
  });
  target.addEventListener("pointermove", (e) => {
    if (!drag) return show(e.clientX, e.clientY);
    const dx = e.clientX - drag.x;
    const dy = e.clientY - drag.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
    if (!drag.moved) return;
    hide();
    const v = field.getView();
    field.setView({ yaw: v.yaw + dx * 0.35, pitch: v.pitch + dy * 0.25 });
    drag.x = e.clientX;
    drag.y = e.clientY;
  });
  const release = (e: PointerEvent) => {
    if (!drag) return;
    const tapped = !drag.moved;
    drag = null;
    if (tapped) show(e.clientX, e.clientY);
    else field.snapYaw();
  };
  target.addEventListener("pointerup", release);
  target.addEventListener("pointercancel", release);
  target.addEventListener("pointerleave", () => {
    if (!drag) hide();
  });
  target.addEventListener("keydown", (e) => {
    const v = field.getView();
    const step = 10;
    const next =
      e.key === "ArrowLeft" ? { yaw: v.yaw - step } : e.key === "ArrowRight" ? { yaw: v.yaw + step } : e.key === "ArrowUp" ? { pitch: v.pitch + step } : e.key === "ArrowDown" ? { pitch: v.pitch - step } : null;
    if (!next) return;
    e.preventDefault();
    e.stopPropagation(); // arrows turn the view while it has focus; they do not change scene
    scene.interacted = true;
    hide();
    field.setView(next);
  });
}
