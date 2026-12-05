/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Colour harmonies: hue offsets from a base colour, applied in HSL so that the
// saturation and lightness of the base are kept.

import { hexToRgb, hslToRgb, rgbToHex, rgbToHsl, wrapHue } from "./color.js";

/** Hue offsets in degrees from the base colour. The base is always included. */
export const HARMONIES = /** @type {const} */ ({
  complementary: { label: "Complementary", offsets: [0, 180] },
  analogous: { label: "Analogous", offsets: [-30, 0, 30] },
  triadic: { label: "Triadic", offsets: [0, 120, 240] },
  "split-complementary": { label: "Split-complementary", offsets: [0, 150, 210] },
  tetradic: { label: "Tetradic (square)", offsets: [0, 90, 180, 270] },
});

/** @typedef {keyof typeof HARMONIES} HarmonyKind */

/** @param {string} kind @returns {kind is HarmonyKind} */
export function isHarmony(kind) {
  return Object.prototype.hasOwnProperty.call(HARMONIES, kind);
}

/**
 * Hues of a harmony, in the order of its offsets.
 * @param {number} baseHue degrees
 * @param {HarmonyKind} kind
 * @returns {number[]}
 */
export function harmonyHues(baseHue, kind) {
  return HARMONIES[kind].offsets.map((o) => wrapHue(baseHue + o));
}

/**
 * Harmony colours as fractional RGB, before rounding to hex.
 * @param {string} baseHex
 * @param {HarmonyKind} kind
 */
export function harmonyRgb(baseHex, kind) {
  const base = rgbToHsl(hexToRgb(baseHex));
  return HARMONIES[kind].offsets.map((o) => hslToRgb({ h: base.h + o, s: base.s, l: base.l }));
}

/**
 * Harmony colours as lower-case hex strings.
 * @param {string} baseHex
 * @param {HarmonyKind} kind
 * @returns {string[]}
 */
export function generateHarmony(baseHex, kind) {
  return harmonyRgb(baseHex, kind).map((rgb) => rgbToHex(rgb));
}
