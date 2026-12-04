// The year as one calendar: 53 weeks by 7 days, or two stacked half-years on phones.

import type { Day, Recap } from "../../data/api";
import type { Target, Tone } from "../field";
import { levelTone, levels, maxPitch, type Box, type Year } from "./geometry";

/** A year of empty days, for screens drawn before any data arrives. */
export function blankYear(year: number): Year {
  const calendar: Day[] = [];
  for (let d = new Date(Date.UTC(year, 0, 1)); d.getUTCFullYear() === year; d.setUTCDate(d.getUTCDate() + 1)) {
    calendar.push({ date: d.toISOString().slice(0, 10), count: 0, weekday: d.getUTCDay() });
  }
  return { calendar };
}

export interface CalendarGeom {
  pitch: number;
  size: number;
  /** True when the weeks run down the box, for a tall narrow slot. */
  portrait: boolean;
  /** True when the year is drawn as two stacked half-years (phones, on screen only). */
  halves: boolean;
  /** Centre of day i. */
  at(i: number): { x: number; y: number };
  /** The rectangle the grid covers, labels of the half-years included. */
  bounds: Box;
  /** Half-year labels, as offsets from the box's top left. Empty unless drawn in halves. */
  labels: { text: string; dx: number; dy: number }[];
  /** Where each half's cells start, as the top of its first row. Empty unless drawn in halves. */
  rowTops: number[];
}

/** Room above each half-year for its label. */
const HALF_LABEL = 22;

/** Index of the first day of July, where the second half-year starts. */
const halfStart = (y: Year): number => {
  const i = y.calendar.findIndex((d) => d.date.slice(5, 7) >= "07");
  return i < 0 ? y.calendar.length : i;
};

/** Columns of the two half-years: January to June and July to December, 7 rows each. */
function halfColumns(y: Year): { cols: number; h2: number; dow: [number, number] } {
  const h2 = halfStart(y);
  const dow: [number, number] = [y.calendar[0]?.weekday ?? 0, y.calendar[h2]?.weekday ?? 0];
  const cols = Math.max(Math.ceil((h2 + dow[0]) / 7), Math.ceil((y.calendar.length - h2 + dow[1]) / 7), 1);
  return { cols, h2, dow };
}

/** The pitch two stacked half-years get in a room: 27 columns across, 15 cells and two label rows down. */
const halvesPitch = (y: Year, room: { w: number; h: number }) => Math.max(1, Math.min(room.w / halfColumns(y).cols, (room.h - 2 * HALF_LABEL) / 15, maxPitch()));

/**
 * Where each day of the calendar sits: 53 weeks by 7 days, centred in the box. With `halves` (the
 * phone layout) the year is two stacked half-years, each 27 weeks by 7 days, one cell apart.
 */
export function calendarGeom(y: Year, box: Box, opts: { halves?: boolean } = {}): CalendarGeom {
  if (opts.halves) {
    const { cols, h2, dow } = halfColumns(y);
    const pitch = halvesPitch(y, box);
    const w = pitch * cols;
    const h = 2 * (HALF_LABEL + 7 * pitch) + pitch;
    const left = box.x + (box.w - w) / 2;
    const top = box.y + (box.h - h) / 2;
    const rowTops = [top + HALF_LABEL, top + HALF_LABEL + 7 * pitch + pitch + HALF_LABEL];
    return {
      pitch,
      size: pitch * 0.8,
      portrait: false,
      halves: true,
      at(i) {
        const half = i >= h2 ? 1 : 0;
        const idx = half ? i - h2 + dow[1] : i + dow[0];
        return { x: left + (Math.floor(idx / 7) + 0.5) * pitch, y: rowTops[half]! + ((idx % 7) + 0.5) * pitch };
      },
      bounds: { x: left, y: top, w, h },
      labels: [
        { text: "Jan", dx: left - box.x, dy: top - box.y },
        { text: "Jul", dx: left - box.x, dy: rowTops[1]! - HALF_LABEL - box.y },
      ],
      rowTops,
    };
  }
  const first = y.calendar[0]?.weekday ?? 0;
  const weeks = Math.ceil((y.calendar.length + first) / 7);
  const portrait = box.h > box.w * 1.15;
  const cols = portrait ? 7 : weeks;
  const rows = portrait ? weeks : 7;
  const pitch = Math.max(1, Math.min(box.w / cols, box.h / rows, maxPitch()));
  const left = box.x + (box.w - pitch * cols) / 2;
  const top = box.y + (box.h - pitch * rows) / 2;
  return {
    pitch,
    size: pitch * 0.8,
    portrait,
    halves: false,
    at(i) {
      const idx = i + first;
      const week = Math.floor(idx / 7);
      const day = idx % 7;
      return portrait
        ? { x: left + (day + 0.5) * pitch, y: top + (week + 0.5) * pitch }
        : { x: left + (week + 0.5) * pitch, y: top + (day + 0.5) * pitch };
    },
    bounds: { x: left, y: top, w: pitch * cols, h: pitch * rows },
    labels: [],
    rowTops: [],
  };
}

/** The size the calendar draws at in a room: its natural size, never stretched to fill. */
export function calendarSize(y: Year, room: { w: number; h: number }, halves = false): { w: number; h: number } {
  if (halves) {
    const pitch = halvesPitch(y, room);
    return { w: pitch * halfColumns(y).cols, h: 2 * (HALF_LABEL + 7 * pitch) + pitch };
  }
  const first = y.calendar[0]?.weekday ?? 0;
  const weeks = Math.ceil((y.calendar.length + first) / 7);
  const portrait = room.h > room.w * 1.15;
  const cols = portrait ? 7 : weeks;
  const rows = portrait ? weeks : 7;
  const pitch = Math.max(1, Math.min(room.w / cols, room.h / rows, maxPitch()));
  return { w: pitch * cols, h: pitch * rows };
}

export function calendar(y: Year, box: Box, opts: { tone?: (i: number, level: number) => Tone; zoom?: (i: number) => number; halves?: boolean } = {}): Target[] {
  const g = calendarGeom(y, box, { halves: opts.halves });
  const lv = levels(y);
  return y.calendar.map((_, i) => {
    const zoom = opts.zoom?.(i) ?? 1;
    return {
      ...g.at(i),
      w: g.size * zoom,
      h: g.size * zoom,
      tone: opts.tone ? opts.tone(i, lv[i]!) : levelTone(lv[i]!),
      z: zoom > 1 ? 2 : 0,
    };
  });
}

/** The calendar with the longest streak in full ink and the busiest day lit and enlarged. */
export function streak(r: Recap, box: Box, halves = false): Target[] {
  const s = r.longest_streak;
  const busy = r.busiest_day?.date;
  return calendar(r, box, {
    halves,
    tone: (i) => {
      const date = r.calendar[i]!.date;
      if (date === busy) return { hl: true };
      if (s.start && s.end && date >= s.start && date <= s.end) return { ink: 1 };
      return { ghost: true };
    },
    zoom: (i) => (r.calendar[i]!.date === busy ? 1.7 : 1),
  });
}
