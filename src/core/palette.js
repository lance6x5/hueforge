/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// The working palette as a pure state model. Every operation returns a new
// state and leaves the old one untouched, so the UI can diff and animate.

import { normalizeHex } from "./color.js";
import { generateHarmony, isHarmony } from "./harmony.js";

export const MAX_SWATCHES = 12;

/** @typedef {{ hex: string, locked: boolean }} Swatch */
/** @typedef {{ swatches: Swatch[], selected: number }} Palette */

/**
 * @param {string[]} hexes
 * @returns {Palette}
 */
export function createPalette(hexes) {
  const swatches = hexes
    .map((h) => normalizeHex(h))
    .filter((h) => h !== null)
    .slice(0, MAX_SWATCHES)
    .map((hex) => ({ hex: /** @type {string} */ (hex), locked: false }));
  return { swatches, selected: 0 };
}

/**
 * @param {Palette} p
 * @param {number} i
 */
function clampSelected(p, i) {
  return p.swatches.length === 0 ? 0 : Math.min(Math.max(0, i), p.swatches.length - 1);
}

/** @param {Palette} p */
export function canAdd(p) {
  return p.swatches.length < MAX_SWATCHES;
}

/**
 * Appends a colour and selects it. Returns the state unchanged when the
 * palette is full or the colour isn't valid.
 * @param {Palette} p
 * @param {string} hex
 * @returns {Palette}
 */
export function addSwatch(p, hex) {
  const n = normalizeHex(hex);
  if (!n || !canAdd(p)) return p;
  const swatches = [...p.swatches, { hex: n, locked: false }];
  return { swatches, selected: swatches.length - 1 };
}

/**
 * @param {Palette} p
 * @param {number} i
 * @returns {Palette}
 */
export function removeSwatch(p, i) {
  if (i < 0 || i >= p.swatches.length) return p;
  const swatches = p.swatches.filter((_, j) => j !== i);
  return { swatches, selected: clampSelected({ swatches, selected: 0 }, i) };
}

/**
 * Moves a swatch one place left (-1) or right (+1). The selection follows it.
 * @param {Palette} p
 * @param {number} i
 * @param {-1 | 1} dir
 * @returns {Palette}
 */
export function moveSwatch(p, i, dir) {
  const j = i + dir;
  if (i < 0 || j < 0 || i >= p.swatches.length || j >= p.swatches.length) return p;
  const swatches = [...p.swatches];
  [swatches[i], swatches[j]] = [swatches[j], swatches[i]];
  return { swatches, selected: j };
}

/**
 * @param {Palette} p
 * @param {number} i
 * @returns {Palette}
 */
export function toggleLock(p, i) {
  if (i < 0 || i >= p.swatches.length) return p;
  const swatches = p.swatches.map((s, j) => (j === i ? { ...s, locked: !s.locked } : s));
  return { swatches, selected: p.selected };
}

/**
 * @param {Palette} p
 * @param {number} i
 * @returns {Palette}
 */
export function selectSwatch(p, i) {
  return { swatches: p.swatches, selected: clampSelected(p, i) };
}

/**
 * Replaces the colour of one swatch. Invalid colours leave the state unchanged.
 * @param {Palette} p
 * @param {number} i
 * @param {string} hex
 * @returns {Palette}
 */
export function setSwatchHex(p, i, hex) {
  const n = normalizeHex(hex);
  if (!n || i < 0 || i >= p.swatches.length) return p;
  const swatches = p.swatches.map((s, j) => (j === i ? { ...s, hex: n } : s));
  return { swatches, selected: p.selected };
}

/**
 * Replaces the palette with a harmony built from the selected swatch.
 * Locked swatches keep their colour and their position. A locked swatch past the
 * end of the harmony is kept at the end, so locks are never silently dropped.
 * @param {Palette} p
 * @param {string} kind
 * @returns {Palette}
 */
export function applyHarmony(p, kind) {
  if (!isHarmony(kind)) return p;
  const base = p.swatches[clampSelected(p, p.selected)];
  if (!base) return p;
  const generated = generateHarmony(base.hex, kind);
  const result = /** @type {Swatch[]} */ ([]);
  for (let i = 0; i < generated.length; i++) {
    const old = p.swatches[i];
    result.push(old && old.locked ? old : { hex: generated[i], locked: false });
  }
  for (let i = generated.length; i < p.swatches.length; i++) {
    if (p.swatches[i].locked) result.push(p.swatches[i]);
  }
  const swatches = result.slice(0, MAX_SWATCHES);
  return { swatches, selected: clampSelected({ swatches, selected: 0 }, p.selected) };
}

/** @param {Palette} p */
export function hexesOf(p) {
  return p.swatches.map((s) => s.hex);
}
