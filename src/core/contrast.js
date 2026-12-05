/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Contrast: WCAG 2.2 contrast ratio and pass marks, and APCA lightness
// contrast (the published APCA-W3 0.0.98G algorithm, as used by SAPC-based tools).

import { hexToRgb, srgbToLinear } from "./color.js";

/** @typedef {{ normalAA: boolean, normalAAA: boolean, largeAA: boolean, largeAAA: boolean, nonText: boolean }} WcagGrades */

/**
 * WCAG relative luminance of a hex colour (WCAG 2.2, section 1.4.3).
 * @param {string} hex
 */
export function relativeLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  return (
    0.2126 * srgbToLinear(r / 255) +
    0.7152 * srgbToLinear(g / 255) +
    0.0722 * srgbToLinear(b / 255)
  );
}

/**
 * WCAG contrast ratio between two colours, from 1 to 21.
 * @param {string} hexA
 * @param {string} hexB
 */
export function contrastRatio(hexA, hexB) {
  const la = relativeLuminance(hexA);
  const lb = relativeLuminance(hexB);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Which WCAG 2.2 level text and non-text contrast marks a ratio meets.
 * Normal text: AA 4.5:1, AAA 7:1. Large text (24px, or 18.66px bold): AA 3:1, AAA 4.5:1.
 * Non-text (UI components and graphics, 1.4.11): 3:1.
 * @param {number} ratio
 * @returns {WcagGrades}
 */
export function wcagGrades(ratio) {
  return {
    normalAA: ratio >= 4.5,
    normalAAA: ratio >= 7,
    largeAA: ratio >= 3,
    largeAAA: ratio >= 4.5,
    nonText: ratio >= 3,
  };
}

// APCA-W3 0.0.98G constants.
const MAIN_TRC = 2.4;
const R_CO = 0.2126729;
const G_CO = 0.7151522;
const B_CO = 0.072175;
const NORM_BG = 0.56;
const NORM_TXT = 0.57;
const REV_TXT = 0.62;
const REV_BG = 0.65;
const BLK_THRS = 0.022;
const BLK_CLMP = 1.414;
const SCALE_BOW = 1.14;
const SCALE_WOB = 1.14;
const LO_BOW_OFFSET = 0.027;
const LO_WOB_OFFSET = 0.027;
const DELTA_Y_MIN = 0.0005;
const LO_CLIP = 0.1;

/**
 * APCA screen luminance: a plain 2.4 power curve, not the WCAG piecewise one.
 * @param {string} hex
 */
export function apcaLuminance(hex) {
  const { r, g, b } = hexToRgb(hex);
  const f = (/** @type {number} */ c) => Math.pow(c / 255, MAIN_TRC);
  return R_CO * f(r) + G_CO * f(g) + B_CO * f(b);
}

/** @param {number} y */
function softClamp(y) {
  return y > BLK_THRS ? y : y + Math.pow(BLK_THRS - y, BLK_CLMP);
}

/**
 * APCA lightness contrast (Lc) for text colour on a background colour.
 * Positive: dark text on a light background. Negative: light text on a dark
 * background. Roughly -108 to 106 at the extremes; near 0 means no contrast.
 * @param {string} textHex
 * @param {string} bgHex
 */
export function apcaLc(textHex, bgHex) {
  const txt = softClamp(apcaLuminance(textHex));
  const bg = softClamp(apcaLuminance(bgHex));
  if (Math.abs(bg - txt) < DELTA_Y_MIN) return 0;
  if (bg > txt) {
    const sapc = (Math.pow(bg, NORM_BG) - Math.pow(txt, NORM_TXT)) * SCALE_BOW;
    return sapc < LO_CLIP ? 0 : (sapc - LO_BOW_OFFSET) * 100;
  }
  const sapc = (Math.pow(bg, REV_BG) - Math.pow(txt, REV_TXT)) * SCALE_WOB;
  return sapc > -LO_CLIP ? 0 : (sapc + LO_WOB_OFFSET) * 100;
}
