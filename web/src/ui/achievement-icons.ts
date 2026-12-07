// Bespoke Orbyn vector icon medallions for public GitHub achievements.
// Shared between the Persona slide DOM (SVG) and Share Studio posters (Canvas Path2D).

export interface Achievement {
  slug: string;
  name: string;
  tier: number;
}

export interface TierStyle {
  rim: string;
  glow: string;
  badgeBg: string;
  badgeFg: string;
}

export interface AchievementCanvasPal {
  surface: string;
  bd: string;
  body: string;
  heading: string;
  bg: string | readonly [number, number, number];
  mono: string;
  dark: boolean;
}

const SVG_NS = "http://www.w3.org/2000/svg";

/** Rounded pointy-top hexagon on a 44×44 viewBox, shared identically by SVG and Canvas Path2D. */
export const HEX_PATH =
  "M18.97 3.75Q22 2 25.03 3.75L36.29 10.25Q39.32 12 39.32 15.5L39.32 28.5Q39.32 32 36.29 33.75L25.03 40.25Q22 42 18.97 40.25L7.71 33.75Q4.68 32 4.68 28.5L4.68 15.5Q4.68 12 7.71 10.25Z";

/**
 * Pure SVG path `d` strings on a 24×24 viewBox (1.75px round stroke, fill="none").
 * Using pure `d` paths (including arcs for circles) guarantees identical rendering
 * across inline SVG and Canvas `new Path2D(d)`.
 */
export const ACHIEVEMENT_PATHS: Record<string, readonly string[]> = {
  "pull-shark": [
    "M3.5 17.5c2.1-1.3 4.2-1.3 6.3 0s4.2 1.3 6.3 0c1.4-.9 2.9-1.1 4.4-.6",
    "M7.5 16.2C8.3 10.6 11.4 6.4 16 5c-1.4 3.4-1.2 7.2.4 11.2",
    "M11.5 12.2a3.8 3.8 0 0 1 2.4-1.2",
  ],
  "pair-extraordinaire": [
    "M6.75 8.5a2.75 2.75 0 1 0 5.5 0a2.75 2.75 0 1 0-5.5 0",
    "M4.5 18.5v-.8a4.5 4.5 0 0 1 9 0v.8",
    "M13.25 9.2a2.25 2.25 0 1 0 4.5 0a2.25 2.25 0 1 0-4.5 0",
    "M15.8 13.8a3.8 3.8 0 0 1 3.7 3.8v.9",
  ],
  "galaxy-brain": [
    "M5.45 16.59A8 3.4-35 1 0 18.55 7.41A8 3.4-35 1 0 5.45 16.59",
    "M5.45 7.41A8 3.4 35 1 0 18.55 16.59A8 3.4 35 1 0 5.45 7.41",
    "M10.2 12a1.8 1.8 0 1 0 3.6 0a1.8 1.8 0 1 0-3.6 0",
  ],
  starstruck: [
    "M11.5 4.8l2.1 4.5 4.9.6-3.6 3.4.9 4.9-4.3-2.4-4.3 2.4.9-4.9-3.6-3.4 4.9-.6Z",
    "M19 4.2v3.6M17.2 6h3.6",
  ],
  quickdraw: ["M13.2 3.5L5.8 13.2h5.4l-1.4 7.3 8.4-10.2h-5.4l.4-6.8Z"],
  yolo: [
    "M12 3.8c2.8 2.2 4.2 5.4 4.2 8.8l-1.5 2.4H9.3l-1.5-2.4C7.8 9.2 9.2 6 12 3.8Z",
    "M7.8 12.4l-2.6 2.6v2.2l3.4-1.4",
    "M16.2 12.4l2.6 2.6v2.2l-3.4-1.4",
    "M10.6 10.2a1.4 1.4 0 1 0 2.8 0a1.4 1.4 0 1 0-2.8 0",
    "M10.4 17.8l1.6 2.6 1.6-2.6",
  ],
  "public-sponsor": [
    "M12 19.6L5.6 13.5a4.35 4.35 0 0 1 6.15-6.15L12 7.6l.25-.25a4.35 4.35 0 0 1 6.15 6.15L12 19.6Z",
  ],
  "arctic-code-vault-contributor": [
    "M12 3.8v16.4",
    "M4.9 7.9l14.2 8.2",
    "M19.1 7.9L4.9 16.1",
    "M9.8 5.8L12 7.5l2.2-1.7M9.8 18.2L12 16.5l2.2 1.7",
    "M5.7 10.6l2.4-.7-.5-2.5M18.3 13.4l-2.4.7.5 2.5",
    "M16.4 7.4l-.5 2.5 2.4.7M7.6 16.6l.5-2.5-2.4-.7",
  ],
  "mars-2020-contributor": [
    "M7.2 12a4.8 4.8 0 1 0 9.6 0a4.8 4.8 0 1 0-9.6 0",
    "M16.5 9.8c2.4-.5 4.1-.3 4.4.7.5 1.5-2.7 3.9-7.2 5.4s-8.5 1.5-9 0c-.3-1 .9-2.4 3.1-3.6",
  ],
  "heart-on-your-sleeve": [
    "M10.8 19.2L5.2 13.9a3.85 3.85 0 0 1 5.45-5.45l.15.15.15-.15a3.85 3.85 0 0 1 5.45 5.45l-5.6 5.3Z",
    "M18.2 4.2v4M16.2 6.2h4",
  ],
  "open-sourcerer": [
    "M8.2 8.2L4.2 12l4 3.8",
    "M15.8 8.2l4 3.8-4 3.8",
    "M13.4 6.5l-2.8 11",
    "M12 3.2v1.6M11.2 4h1.6",
  ],
};

const FALLBACK_PATHS: readonly string[] = [
  "M8 9.2a4 4 0 1 0 8 0a4 4 0 1 0-8 0",
  "M9.5 12.6L8.2 20l3.8-2 3.8 2-1.3-7.4",
];

/** Returns the 24×24 SVG `d` paths for an achievement slug, or the fallback award medal paths. */
export function achievementPaths(slug: string): string[] {
  const paths = Object.hasOwn(ACHIEVEMENT_PATHS, slug) ? ACHIEVEMENT_PATHS[slug]! : FALLBACK_PATHS;
  return [...paths];
}

/** Restrained, contrast-verified metallic tier palette for Light and Dark/Dim themes. */
export function tierStyle(tier: number, dark: boolean): TierStyle {
  if (tier >= 4) {
    return dark
      ? { rim: "#fbbf24", glow: "rgba(251,191,36,0.12)", badgeBg: "#fbbf24", badgeFg: "#141004" }
      : { rim: "#c2710a", glow: "rgba(194,113,10,0.10)", badgeBg: "#8f5004", badgeFg: "#ffffff" };
  }
  if (tier === 3) {
    return dark
      ? { rim: "#cbd5e1", glow: "rgba(203,213,225,0.10)", badgeBg: "#cbd5e1", badgeFg: "#0f172a" }
      : { rim: "#64748b", glow: "rgba(100,116,139,0.10)", badgeBg: "#475569", badgeFg: "#ffffff" };
  }
  if (tier === 2) {
    return dark
      ? { rim: "#d99058", glow: "rgba(217,144,88,0.12)", badgeBg: "#d99058", badgeFg: "#1a0e05" }
      : { rim: "#9a5b25", glow: "rgba(154,91,37,0.10)", badgeBg: "#7c4619", badgeFg: "#ffffff" };
  }
  return dark
    ? { rim: "rgba(255,255,255,0.18)", glow: "rgba(255,255,255,0.03)", badgeBg: "#27272a", badgeFg: "#f4f4f5" }
    : { rim: "#d0d0d0", glow: "rgba(0,0,0,0.02)", badgeBg: "#52525b", badgeFg: "#ffffff" };
}

function tierKey(tier: number): string {
  if (tier >= 4) return "4";
  if (tier === 3) return "3";
  if (tier === 2) return "2";
  return "1";
}

function svgEl<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string>): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

/** Builds an accessible 44×44 hexagonal vector medallion `<li>` for the Persona slide. */
export function achievementBadgeEl(a: Achievement): HTMLLIElement {
  const label = a.tier > 1 ? `${a.name} ×${a.tier}` : a.name;
  const ariaLabel = a.tier > 1 ? `${a.name}, tier ×${a.tier}` : a.name;
  const li = document.createElement("li");
  li.className = "ach-medallion";
  li.dataset.tier = tierKey(a.tier);
  li.dataset.label = label;
  li.title = label;
  li.setAttribute("aria-label", ariaLabel);
  li.tabIndex = 0;

  const svg = svgEl("svg", {
    class: "ach-svg",
    viewBox: "0 0 44 44",
    width: "44",
    height: "44",
    fill: "none",
    "aria-hidden": "true",
  });
  svg.append(
    svgEl("path", { class: "ach-hex-bg", d: HEX_PATH }),
    svgEl("path", { class: "ach-hex-rim", d: HEX_PATH }),
  );
  const g = svgEl("g", { class: "ach-glyph", transform: "translate(10 10)" });
  for (const d of achievementPaths(a.slug)) {
    g.append(
      svgEl("path", {
        d,
        stroke: "currentColor",
        "stroke-width": "1.75",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
      }),
    );
  }
  svg.append(g);
  li.append(svg);

  if (a.tier > 1) {
    const tag = document.createElement("span");
    tag.className = "ach-tier-tag mono";
    tag.textContent = `×${a.tier}`;
    tag.setAttribute("aria-hidden", "true");
    li.append(tag);
  }
  return li;
}

function bgCss(bg: AchievementCanvasPal["bg"]): string {
  return typeof bg === "string" ? bg : `rgb(${bg[0] | 0},${bg[1] | 0},${bg[2] | 0})`;
}

/** Draws the rounded hexagon medallion + centered Path2D vector glyph + optional ×N tier pill on Canvas. */
export function drawAchievementMedallion(
  g: CanvasRenderingContext2D,
  a: Achievement,
  x: number,
  y: number,
  size: number,
  pal: AchievementCanvasPal,
): void {
  const style = tierStyle(a.tier, pal.dark);
  const scale = size / 44;
  const hex = new Path2D(HEX_PATH);

  g.save();
  g.translate(x, y);
  g.scale(scale, scale);

  g.fillStyle = pal.surface;
  g.fill(hex);
  if (a.tier > 1) {
    g.fillStyle = style.glow;
    g.fill(hex);
  }
  g.strokeStyle = a.tier <= 1 ? pal.bd : style.rim;
  g.lineWidth = 1.5;
  g.lineJoin = "round";
  g.stroke(hex);

  g.translate(10, 10);
  g.strokeStyle = pal.heading;
  g.lineWidth = 1.75;
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const d of achievementPaths(a.slug)) {
    g.stroke(new Path2D(d));
  }
  g.restore();

  if (a.tier > 1) {
    const badgeText = `×${a.tier}`;
    const fontSize = Math.max(12, Math.round(size * 0.25));
    g.save();
    g.font = `600 ${fontSize}px ${pal.mono}`;
    const tw = g.measureText(badgeText).width;
    const pillH = Math.round(size * 0.34);
    const pillW = Math.max(pillH * 1.15, tw + size * 0.18);
    const px = x + size - pillW + size * 0.04;
    const py = y + size - pillH + size * 0.04;

    g.beginPath();
    if (typeof g.roundRect === "function") g.roundRect(px, py, pillW, pillH, pillH / 2);
    else g.rect(px, py, pillW, pillH);
    g.fillStyle = style.badgeBg;
    g.fill();
    g.lineWidth = Math.max(1.5, size * 0.035);
    g.strokeStyle = bgCss(pal.bg);
    g.stroke();

    g.fillStyle = style.badgeFg;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(badgeText, px + pillW / 2, py + pillH / 2 + fontSize * 0.04);
    g.restore();
  }
}

/** Draws a matching hexagonal `+N` overflow medallion on Canvas when achievements exceed one row. */
export function drawAchievementOverflow(
  g: CanvasRenderingContext2D,
  count: number,
  x: number,
  y: number,
  size: number,
  pal: AchievementCanvasPal,
): void {
  const scale = size / 44;
  const hex = new Path2D(HEX_PATH);

  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.fillStyle = pal.surface;
  g.fill(hex);
  g.strokeStyle = pal.bd;
  g.lineWidth = 1.5;
  g.lineJoin = "round";
  g.stroke(hex);
  g.restore();

  const label = `+${count}`;
  const fontSize = Math.max(14, Math.round(size * 0.3));
  g.save();
  g.font = `600 ${fontSize}px ${pal.mono}`;
  g.fillStyle = pal.body;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillText(label, x + size / 2, y + size / 2 + fontSize * 0.04);
  g.restore();
}
