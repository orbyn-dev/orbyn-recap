import { type ApiError, invalidLogin, invalidQuery, invalidYear } from "./errors.js";

export const FIRST_YEAR = 2008;
export const MIN_SIZE = 32;
export const MAX_SIZE = 512;
export const DEFAULT_SIZE = 256;

/** GitHub logins: 1 to 39 letters, digits or single hyphens, no leading or trailing hyphen. */
export function validLogin(login: string): boolean {
  return /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(login);
}

/** The search text: trimmed, 2 to 64 characters. */
export function parseSearch(raw: string | null): string | ApiError {
  const q = (raw ?? "").trim();
  return q.length >= 2 && q.length <= 64 ? q : invalidQuery();
}

export function parseLogin(raw: string): string | ApiError {
  return validLogin(raw) ? raw : invalidLogin();
}

/** The `year` query: absent or empty is this year; anything else must be a whole year from 2008 to now. */
export function parseYear(raw: string | null, now: number): number | ApiError {
  if (raw === null || raw === "") return now;
  const year = /^\d{1,5}$/.test(raw) ? Number(raw) : Number.NaN;
  return year >= FIRST_YEAR && year <= now ? year : invalidYear(FIRST_YEAR, now);
}

/** The avatar `s` query, clamped to 32 through 512. Absent or unreadable gives 256. */
export function parseSize(raw: string | null): number {
  if (raw === null || !/^\d{1,9}$/.test(raw)) return DEFAULT_SIZE;
  return Math.min(MAX_SIZE, Math.max(MIN_SIZE, Number(raw)));
}
