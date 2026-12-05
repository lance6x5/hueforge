/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import {
  clamp,
  hexToHsl,
  hexToOklch,
  hexToRgb,
  hslToHex,
  hsvToRgb,
  normalizeHex,
  oklchToHex,
  rgbToHex,
  rgbToHsv,
  rgbToOklch,
} from "../../src/core/color.js";

/** A grid of colours covering the cube, including the edges. */
function samples() {
  const out = [];
  for (let r = 0; r <= 255; r += 17) for (let g = 0; g <= 255; g += 17) for (let b = 0; b <= 255; b += 17) {
    out.push(rgbToHex({ r, g, b }));
  }
  return out;
}

test("normalizeHex accepts short and long forms in any case, and rejects the rest", () => {
  assert.equal(normalizeHex("#ABC"), "#aabbcc");
  assert.equal(normalizeHex("112233"), "#112233");
  assert.equal(normalizeHex("  #FfEeDd "), "#ffeedd");
  assert.equal(normalizeHex("#12345"), null);
  assert.equal(normalizeHex("zzzzzz"), null);
  assert.equal(normalizeHex(""), null);
});

test("hex and RGB convert both ways exactly", () => {
  for (const hex of samples()) assert.equal(rgbToHex(hexToRgb(hex)), hex);
  assert.deepEqual(hexToRgb("#1a7f3c"), { r: 26, g: 127, b: 60 });
});

test("rgbToHex clamps and rounds", () => {
  assert.equal(rgbToHex({ r: 300, g: -5, b: 127.6 }), "#ff0080");
});

test("HSL known values", () => {
  const red = hexToHsl("#ff0000");
  assert.equal(red.h, 0);
  assert.equal(red.s, 100);
  assert.equal(red.l, 50);
  assert.equal(hexToHsl("#00ff00").h, 120);
  assert.equal(hexToHsl("#0000ff").h, 240);
  assert.equal(hexToHsl("#808080").s, 0);
});

test("HEX to HSL to HEX round trips exactly across the sample grid", () => {
  for (const hex of samples()) assert.equal(hslToHex(hexToHsl(hex)), hex, hex);
});

test("HSV round trip is within half a step per channel", () => {
  for (const hex of samples()) {
    const back = hsvToRgb(rgbToHsv(hexToRgb(hex)));
    const rgb = hexToRgb(hex);
    for (const k of /** @type {const} */ (["r", "g", "b"])) assert.ok(Math.abs(back[k] - rgb[k]) <= 0.5 + 1e-6, `${hex} ${k}`);
  }
});

test("OKLCH matches the published values for pure red and white", () => {
  // CSS Color 4 gives oklch(62.8% 0.2577 29.23) for #ff0000.
  const red = hexToOklch("#ff0000");
  assert.ok(Math.abs(red.l - 0.628) < 0.001, `L ${red.l}`);
  assert.ok(Math.abs(red.c - 0.2577) < 0.001, `C ${red.c}`);
  assert.ok(Math.abs(red.h - 29.23) < 0.05, `H ${red.h}`);
  const white = rgbToOklch({ r: 255, g: 255, b: 255 });
  assert.ok(Math.abs(white.l - 1) < 1e-6);
  assert.ok(white.c < 1e-6);
});

test("HEX to OKLCH to HEX round trips within one step per channel", () => {
  for (const hex of samples()) {
    const back = hexToRgb(oklchToHex(hexToOklch(hex)));
    const rgb = hexToRgb(hex);
    for (const k of /** @type {const} */ (["r", "g", "b"])) assert.ok(Math.abs(back[k] - rgb[k]) <= 1, `${hex} ${k}`);
  }
});

test("out-of-gamut OKLCH is brought into gamut by lowering chroma, keeping lightness and hue", () => {
  const hex = oklchToHex({ l: 0.5, c: 0.5, h: 150 });
  assert.match(hex, /^#[0-9a-f]{6}$/);
  const got = hexToOklch(hex);
  assert.ok(Math.abs(got.l - 0.5) < 0.02, `L ${got.l}`);
  assert.ok(got.c < 0.5, "chroma was reduced");
  assert.ok(Math.abs(got.h - 150) < 3, `H ${got.h}`);
});

test("clamp keeps values inside the range", () => {
  assert.equal(clamp(-1, 0, 10), 0);
  assert.equal(clamp(11, 0, 10), 10);
  assert.equal(clamp(5, 0, 10), 5);
});
