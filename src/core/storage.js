/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Saving to localStorage, with a schema version and migrations. The storage is
// passed in, so the logic runs in tests with a plain Map-backed object.

import { normalizeHex } from "./color.js";

export const SAVED_KEY = "hueforge.saved";
export const WORKING_KEY = "hueforge.working";
export const THEME_KEY = "hueforge.theme";
export const SOUND_KEY = "hueforge.sound";
export const SCHEMA_VERSION = 1;
export const MAX_NAME_LENGTH = 40;

/** @typedef {{ id: string, name: string, colors: string[], savedAt: string }} SavedPalette */
/** @typedef {"empty" | "ok" | "recovered" | "newer"} LibraryStatus */
/** @typedef {{ palettes: SavedPalette[], status: LibraryStatus }} Library */
/** @typedef {{ getItem(key: string): string | null, setItem(key: string, value: string): void }} KeyValue */

/** @param {unknown} v @returns {v is Record<string, unknown>} */
function isRecord(v) {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/**
 * Keeps only entries that are well formed. Anything else is dropped rather than
 * failing the whole library.
 * @param {unknown} list
 * @returns {SavedPalette[]}
 */
function cleanList(list) {
  if (!Array.isArray(list)) return [];
  /** @type {SavedPalette[]} */
  const out = [];
  for (const item of list) {
    if (!isRecord(item) || typeof item.id !== "string" || item.id === "") continue;
    if (typeof item.name !== "string" || Array.isArray(item.colors) === false) continue;
    const colors = /** @type {unknown[]} */ (item.colors).map((c) => (typeof c === "string" ? normalizeHex(c) : null));
    if (colors.length === 0 || colors.some((c) => c === null)) continue;
    out.push({
      id: item.id,
      name: item.name.slice(0, MAX_NAME_LENGTH) || "Untitled",
      colors: /** @type {string[]} */ (colors),
      savedAt: typeof item.savedAt === "string" ? item.savedAt : "",
    });
  }
  return out;
}

/**
 * Reads the saved-palette library from its stored text. Handles:
 * - nothing stored yet (empty),
 * - version 1 (ok),
 * - the unversioned list used before versioning (migrated, ok),
 * - damaged JSON (recovered, starts empty),
 * - a newer version written by a later release (newer: left alone, not overwritten).
 * @param {string | null} raw
 * @returns {Library}
 */
export function parseLibrary(raw) {
  if (raw === null || raw.trim() === "") return { palettes: [], status: "empty" };
  /** @type {unknown} */
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return { palettes: [], status: "recovered" };
  }
  if (Array.isArray(data)) return { palettes: cleanList(data), status: "ok" };
  if (isRecord(data) && typeof data.version === "number") {
    if (data.version > SCHEMA_VERSION) return { palettes: [], status: "newer" };
    if (data.version === SCHEMA_VERSION) return { palettes: cleanList(data.palettes), status: "ok" };
  }
  return { palettes: [], status: "recovered" };
}

/** @param {SavedPalette[]} palettes */
export function serializeLibrary(palettes) {
  return JSON.stringify({ version: SCHEMA_VERSION, palettes });
}

/**
 * @param {string | null} raw
 * @returns {{ swatches: { hex: string, locked: boolean }[], selected: number } | null}
 */
export function parseWorking(raw) {
  if (raw === null) return null;
  /** @type {unknown} */
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!isRecord(data) || data.version !== SCHEMA_VERSION || !Array.isArray(data.swatches)) return null;
  const swatches = [];
  for (const s of data.swatches) {
    if (!isRecord(s) || typeof s.hex !== "string") continue;
    const hex = normalizeHex(s.hex);
    if (hex) swatches.push({ hex, locked: s.locked === true });
  }
  const selected = typeof data.selected === "number" ? data.selected : 0;
  return { swatches, selected };
}

/**
 * @param {{ swatches: { hex: string, locked: boolean }[], selected: number }} p
 */
export function serializeWorking(p) {
  return JSON.stringify({ version: SCHEMA_VERSION, swatches: p.swatches, selected: p.selected });
}

/**
 * Reads a key, treating a blocked or throwing storage as empty.
 * @param {KeyValue} kv
 * @param {string} key
 * @returns {string | null}
 */
export function readKey(kv, key) {
  try {
    return kv.getItem(key);
  } catch {
    return null;
  }
}

/**
 * Writes a key. Returns a friendly error instead of throwing.
 * @param {KeyValue} kv
 * @param {string} key
 * @param {string} value
 * @returns {{ ok: true } | { ok: false, error: string }}
 */
export function writeKey(kv, key, value) {
  try {
    kv.setItem(key, value);
    return { ok: true };
  } catch (err) {
    const quota = err instanceof Error && (err.name === "QuotaExceededError" || /quota/i.test(err.message));
    return {
      ok: false,
      error: quota
        ? "This browser's storage is full. Delete a saved palette and try again."
        : "This browser won't keep data right now, so the change may not be saved.",
    };
  }
}

/**
 * @param {number} now milliseconds since the epoch
 * @param {() => number} random returns 0..1
 */
export function makeId(now, random) {
  return `${now.toString(36)}-${Math.floor(random() * 1e9).toString(36)}`;
}
