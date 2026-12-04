// Profile pictures. They load through our own server (`/api/avatar/{login}?s=`), so the
// canvas can read their pixels and the viewer's address never reaches GitHub. Where there is
// no picture, and for the sample, a monogram stands in: the first letter on a quiet surface.

import { SAMPLE_LOGIN, type Recap } from "./api";
import { h } from "./anim";
import { currentTheme } from "./theme";

export type Who = Pick<Recap, "login"> & { name?: string | null };

const loaded = new Map<string, Promise<HTMLImageElement | null>>();
const ready = new Map<string, HTMLImageElement | null>();

export const avatarSrc = (login: string, px = 256) => `/api/avatar/${encodeURIComponent(login)}?s=${Math.max(32, Math.min(512, Math.round(px)))}`;

const isSampleLogin = (login: string) => login === SAMPLE_LOGIN;

/** The picture, or null when there is none. Never rejects. The sample never fetches. */
export function loadAvatar(who: Who, px = 256): Promise<HTMLImageElement | null> {
  if (isSampleLogin(who.login)) return Promise.resolve(null);
  const key = `${who.login}|${px}`;
  let p = loaded.get(key);
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = avatarSrc(who.login, px);
    }).then((img) => {
      ready.set(key, img as HTMLImageElement | null);
      return img as HTMLImageElement | null;
    });
    loaded.set(key, p);
  }
  return p;
}

/** The picture if it has already loaded; undefined while unknown, null when there is none. */
export const avatarNow = (who: Who, px = 256): HTMLImageElement | null | undefined => (isSampleLogin(who.login) ? null : ready.get(`${who.login}|${px}`));

/** The first letter of the name, for the monogram. */
export const monogramOf = (who: Who): string => ([...(who.name?.trim() || who.login)][0] ?? "?").toUpperCase();

/** A round avatar for the page: the monogram at once, the picture fading in over it once it loads. */
export function avatarEl(who: Who, size: number): HTMLElement {
  const el = h("span", { class: "avatar", attrs: { "aria-hidden": "true" } }, h("span", { class: "avatar-mono", text: monogramOf(who) }));
  el.style.setProperty("--s", `${size}px`);
  void loadAvatar(who, Math.max(64, size * 2)).then((img) => {
    if (!img) return;
    const pic = h("img", { class: "avatar-img", attrs: { src: img.src, alt: "", decoding: "async" } });
    el.append(pic);
    pic.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 200, fill: "both" });
  });
  return el;
}

/**
 * The face as a square grid of ink levels, 0 (ghost) to 4, from the picture's tones, or the
 * monogram's shape when `img` is null. The ink follows the theme: darker pixels are ink on
 * the light theme, brighter ones on the dark themes, so the face reads as itself.
 */
export function levelsFromImage(img: HTMLImageElement | null, who: Who, n = 19): number[] {
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) return new Array<number>(n * n).fill(0);
  if (img) {
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, n, n);
    const px = ctx.getImageData(0, 0, n, n).data;
    const dark = currentTheme() === "light";
    const v = Array.from({ length: n * n }, (_, i) => {
      const lum = (0.2126 * px[i * 4]! + 0.7152 * px[i * 4 + 1]! + 0.0722 * px[i * 4 + 2]!) / 255;
      return dark ? 1 - lum : lum;
    });
    // Rank-based levels, so every face uses all five tones whatever its exposure.
    const order = v.map((x, i) => [x, i] as const).sort((a, b) => a[0] - b[0]);
    const out = new Array<number>(n * n).fill(0);
    order.forEach(([, i], k) => (out[i] = Math.min(4, Math.floor((k / order.length) * 5))));
    return out;
  }
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.font = `600 ${Math.round(n * 1.05)}px ${getComputedStyle(document.body).fontFamily}`;
  const letter = monogramOf(who);
  const m = ctx.measureText(letter);
  ctx.fillText(letter, n / 2, n / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
  const px = ctx.getImageData(0, 0, n, n).data;
  return Array.from({ length: n * n }, (_, i) => {
    const a = px[i * 4 + 3]! / 255;
    return a < 0.15 ? 0 : Math.min(4, 1 + Math.floor(a * 4));
  });
}

/** The face for a person, waiting for the picture if it has not loaded. */
export async function faceLevels(who: Who, n = 19): Promise<number[]> {
  return levelsFromImage(await loadAvatar(who, 256), who, n);
}
