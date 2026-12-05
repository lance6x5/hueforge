/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Colour-vision simulation with the Machado, Oliveira and Fernandes (2009)
// matrices at full severity. The matrices act on linear-light RGB, so each
// colour is linearised, transformed, clamped and re-encoded.

import { hexToRgb, linearToSrgb, rgbToHex, srgbToLinear } from "./color.js";

/** @typedef {"normal" | "protanopia" | "deuteranopia" | "tritanopia"} VisionMode */

/** Row-major 3x3 matrices, severity 1.0, from Machado et al. (2009), Table 2. */
export const MACHADO_MATRICES = /** @type {const} */ ({
  protanopia: [
    [0.152286, 1.052583, -0.204868],
    [0.114503, 0.786281, 0.099216],
    [-0.003882, -0.048116, 1.051998],
  ],
  deuteranopia: [
    [0.367322, 0.860646, -0.227968],
    [0.280085, 0.672501, 0.047413],
    [-0.01182, 0.04294, 0.968881],
  ],
  tritanopia: [
    [1.255528, -0.076749, -0.178779],
    [-0.078411, 0.930809, 0.147602],
    [0.004733, 0.691367, 0.3039],
  ],
});

export const VISION_MODES = /** @type {VisionMode[]} */ (["normal", "protanopia", "deuteranopia", "tritanopia"]);

/**
 * Simulate how a hex colour looks to a viewer with the given condition.
 * @param {string} hex
 * @param {VisionMode} mode
 * @returns {string} "#rrggbb"
 */
export function simulateHex(hex, mode) {
  const rgb = hexToRgb(hex);
  if (mode === "normal") return rgbToHex(rgb);
  const m = MACHADO_MATRICES[mode];
  const lin = [rgb.r, rgb.g, rgb.b].map((c) => srgbToLinear(c / 255));
  const out = m.map((row) => row[0] * lin[0] + row[1] * lin[1] + row[2] * lin[2]);
  const enc = out.map((v) => linearToSrgb(Math.min(1, Math.max(0, v))) * 255);
  return rgbToHex({ r: enc[0], g: enc[1], b: enc[2] });
}
