/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Colour maths: parsing, sRGB <-> HSL, HSV and OKLCH (Björn Ottosson's OKLab).
// Pure functions, no DOM. RGB channels are 0..255, HSL and HSV use degrees and
// 0..100 percentages, OKLCH uses lightness 0..1 and hue in degrees.

/** @typedef {{ r: number, g: number, b: number }} RGB */
/** @typedef {{ h: number, s: number, l: number }} HSL */
/** @typedef {{ h: number, s: number, v: number }} HSV */
/** @typedef {{ l: number, c: number, h: number }} OKLCH */

/** @param {number} v @param {number} lo @param {number} hi */
export function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** @param {number} h */
export function wrapHue(h) {
  return ((h % 360) + 360) % 360;
}

/**
 * Accepts "#rgb", "#rrggbb", with or without the "#", in any letter case.
 * @param {string} input
 * @returns {string | null} "#rrggbb" in lower case, or null if it isn't a colour
 */
export function normalizeHex(input) {
  const s = String(input).trim().replace(/^#/, "");
  if (/^[0-9a-f]{3}$/i.test(s)) {
    return "#" + s.split("").map((c) => c + c).join("").toLowerCase();
  }
  if (/^[0-9a-f]{6}$/i.test(s)) return "#" + s.toLowerCase();
  return null;
}

/** @param {string} hex @returns {RGB} */
export function hexToRgb(hex) {
  const n = normalizeHex(hex);
  if (!n) throw new Error(`Not a colour: ${hex}`);
  return {
    r: parseInt(n.slice(1, 3), 16),
    g: parseInt(n.slice(3, 5), 16),
    b: parseInt(n.slice(5, 7), 16),
  };
}

/** @param {RGB} rgb @returns {string} "#rrggbb", clamped and rounded */
export function rgbToHex(rgb) {
  /** @param {number} v */
  const to = (v) => Math.round(clamp(v, 0, 255)).toString(16).padStart(2, "0");
  return `#${to(rgb.r)}${to(rgb.g)}${to(rgb.b)}`;
}

/** @param {RGB} rgb @returns {HSL} */
export function rgbToHsl(rgb) {
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h = wrapHue(h * 60);
  }
  return { h, s: s * 100, l: l * 100 };
}

/** @param {HSL} hsl @returns {RGB} fractional channels, 0..255 */
export function hslToRgb(hsl) {
  const h = wrapHue(hsl.h);
  const s = clamp(hsl.s, 0, 100) / 100;
  const l = clamp(hsl.l, 0, 100) / 100;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] :
    h < 120 ? [x, c, 0] :
    h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] :
    h < 300 ? [x, 0, c] :
    [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

/** @param {RGB} rgb @returns {HSV} */
export function rgbToHsv(rgb) {
  const hsl = rgbToHsl(rgb);
  const max = Math.max(rgb.r, rgb.g, rgb.b) / 255;
  const min = Math.min(rgb.r, rgb.g, rgb.b) / 255;
  const v = max;
  const s = max === 0 ? 0 : (max - min) / max;
  return { h: hsl.h, s: s * 100, v: v * 100 };
}

/** @param {HSV} hsv @returns {RGB} fractional channels, 0..255 */
export function hsvToRgb(hsv) {
  const h = wrapHue(hsv.h);
  const s = clamp(hsv.s, 0, 100) / 100;
  const v = clamp(hsv.v, 0, 100) / 100;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] =
    h < 60 ? [c, x, 0] :
    h < 120 ? [x, c, 0] :
    h < 180 ? [0, c, x] :
    h < 240 ? [0, x, c] :
    h < 300 ? [x, 0, c] :
    [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

/** @param {number} v 0..1 sRGB encoded */
export function srgbToLinear(v) {
  const a = Math.abs(v);
  const lin = a <= 0.04045 ? a / 12.92 : Math.pow((a + 0.055) / 1.055, 2.4);
  return Math.sign(v) * lin;
}

/** @param {number} v 0..1 linear light */
export function linearToSrgb(v) {
  const a = Math.abs(v);
  const enc = a <= 0.0031308 ? a * 12.92 : 1.055 * Math.pow(a, 1 / 2.4) - 0.055;
  return Math.sign(v) * enc;
}

/** @param {RGB} rgb @returns {OKLCH} */
export function rgbToOklch(rgb) {
  const r = srgbToLinear(rgb.r / 255);
  const g = srgbToLinear(rgb.g / 255);
  const b = srgbToLinear(rgb.b / 255);
  const l = 0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b;
  const m = 0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b;
  const s = 0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b;
  const l_ = Math.cbrt(l);
  const m_ = Math.cbrt(m);
  const s_ = Math.cbrt(s);
  const L = 0.2104542553 * l_ + 0.793617785 * m_ - 0.0040720468 * s_;
  const a = 1.9779984951 * l_ - 2.428592205 * m_ + 0.4505937099 * s_;
  const bb = 0.0259040371 * l_ + 0.7827717662 * m_ - 0.808675766 * s_;
  const c = Math.hypot(a, bb);
  // Achromatic colours have no hue; report 0 so the value is stable.
  const h = c < 1e-4 ? 0 : wrapHue((Math.atan2(bb, a) * 180) / Math.PI);
  return { l: L, c, h };
}

/** @param {OKLCH} lch @returns {RGB} fractional channels, may be outside 0..255 */
export function oklchToRgb(lch) {
  const hr = (lch.h * Math.PI) / 180;
  const a = lch.c * Math.cos(hr);
  const b = lch.c * Math.sin(hr);
  const l_ = lch.l + 0.3963377774 * a + 0.2158037573 * b;
  const m_ = lch.l - 0.1055613458 * a - 0.0638541728 * b;
  const s_ = lch.l - 0.0894841775 * a - 1.291485548 * b;
  const l = l_ * l_ * l_;
  const m = m_ * m_ * m_;
  const s = s_ * s_ * s_;
  const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  const g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  const bl = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  return {
    r: linearToSrgb(r) * 255,
    g: linearToSrgb(g) * 255,
    b: linearToSrgb(bl) * 255,
  };
}

/** @param {RGB} rgb */
function inGamut(rgb) {
  const eps = 0.5;
  return [rgb.r, rgb.g, rgb.b].every((v) => v >= -eps && v <= 255 + eps);
}

/**
 * OKLCH to a hex colour. When the colour is outside the sRGB gamut, chroma is
 * reduced (same lightness and hue) until it fits, rather than clipping channels.
 * @param {OKLCH} lch
 * @returns {string}
 */
export function oklchToHex(lch) {
  const l = clamp(lch.l, 0, 1);
  const h = wrapHue(lch.h);
  let c = Math.max(0, lch.c);
  if (!inGamut(oklchToRgb({ l, c, h }))) {
    let lo = 0;
    let hi = c;
    for (let i = 0; i < 24; i++) {
      const mid = (lo + hi) / 2;
      if (inGamut(oklchToRgb({ l, c: mid, h }))) lo = mid;
      else hi = mid;
    }
    c = lo;
  }
  return rgbToHex(oklchToRgb({ l, c, h }));
}

/** @param {string} hex @returns {HSL} */
export function hexToHsl(hex) {
  return rgbToHsl(hexToRgb(hex));
}

/** @param {string} hex @returns {OKLCH} */
export function hexToOklch(hex) {
  return rgbToOklch(hexToRgb(hex));
}

/** @param {HSL} hsl @returns {string} */
export function hslToHex(hsl) {
  return rgbToHex(hslToRgb(hsl));
}
