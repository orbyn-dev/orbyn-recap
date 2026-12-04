// What the studio offers: the templates and the formats, and the sizes the PNGs are drawn at.

export type FormatId = "post" | "story" | "square" | "wide";

export interface Format {
  id: FormatId;
  label: string;
  w: number;
  h: number;
  /** Where it is meant to be posted. */
  note: string;
  /** How the layouts restack: tall, square or wide. */
  shape: "tall" | "square" | "wide";
}

export const FORMATS: Format[] = [
  { id: "post", label: "Post", w: 1080, h: 1350, note: "Instagram and LinkedIn feeds", shape: "tall" },
  { id: "story", label: "Story", w: 1080, h: 1920, note: "Instagram, TikTok and Facebook stories", shape: "tall" },
  { id: "square", label: "Square", w: 1080, h: 1080, note: "X and general use", shape: "square" },
  { id: "wide", label: "Wide", w: 1200, h: 630, note: "Link-style posts on X, LinkedIn and Bluesky", shape: "wide" },
];

export const formatOf = (id: string | null | undefined): Format => FORMATS.find((f) => f.id === id) ?? FORMATS[0]!;

export type TemplateId = "calendar" | "depth" | "sorted" | "portrait" | "languages" | "rhythm";
export type CompareTemplateId = "scorecard" | "side";

export interface TemplateInfo<T extends string = string> {
  id: T;
  label: string;
}

export const TEMPLATES: TemplateInfo<TemplateId>[] = [
  { id: "calendar", label: "Calendar" },
  { id: "depth", label: "Depth" },
  { id: "sorted", label: "Sorted" },
  { id: "portrait", label: "Portrait" },
  { id: "languages", label: "Languages" },
  { id: "rhythm", label: "Rhythm" },
];

export const COMPARE_TEMPLATES: TemplateInfo<CompareTemplateId>[] = [
  { id: "scorecard", label: "Scorecard" },
  { id: "side", label: "Side by side" },
];

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}
