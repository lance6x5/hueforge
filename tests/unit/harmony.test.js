/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { hexToHsl } from "../../src/core/color.js";
import { generateHarmony, harmonyHues, HARMONIES, isHarmony } from "../../src/core/harmony.js";

/** @param {number} a @param {number} b */
const angleDiff = (a, b) => Math.abs(((a - b + 540) % 360) - 180);

test("every harmony includes the base colour (offset 0)", () => {
  for (const [id, h] of Object.entries(HARMONIES)) {
    assert.ok(h.offsets.includes(0), id);
    assert.ok(isHarmony(id));
  }
  assert.equal(isHarmony("toString"), false);
  assert.equal(isHarmony("pentadic"), false);
});

test("complementary and triadic from pure red land on the primaries", () => {
  assert.deepEqual(generateHarmony("#ff0000", "complementary"), ["#ff0000", "#00ffff"]);
  assert.deepEqual(generateHarmony("#ff0000", "triadic"), ["#ff0000", "#00ff00", "#0000ff"]);
});

test("hue offsets hold for a muted base, within hex rounding", () => {
  const base = hexToHsl("#3366cc").h;
  const cases = /** @type {const} */ ([
    ["complementary", [0, 180]],
    ["analogous", [-30, 0, 30]],
    ["triadic", [0, 120, 240]],
    ["split-complementary", [0, 150, 210]],
    ["tetradic", [0, 90, 180, 270]],
  ]);
  for (const [kind, offsets] of cases) {
    const hexes = generateHarmony("#3366cc", kind);
    assert.equal(hexes.length, offsets.length, kind);
    hexes.forEach((hex, i) => {
      const got = hexToHsl(hex).h;
      const want = (base + offsets[i] + 360) % 360;
      assert.ok(angleDiff(got, want) < 2.5, `${kind} ${i}: got ${got}, want ${want}`);
    });
  }
});

test("harmonies keep the base saturation and lightness", () => {
  const base = hexToHsl("#2d6cdf");
  for (const kind of /** @type {const} */ (Object.keys(HARMONIES))) {
    for (const hex of generateHarmony("#2d6cdf", kind)) {
      const got = hexToHsl(hex);
      assert.ok(Math.abs(got.s - base.s) < 2, `${kind} saturation`);
      assert.ok(Math.abs(got.l - base.l) < 1, `${kind} lightness`);
    }
  }
});

test("harmonyHues wraps around 360", () => {
  assert.deepEqual(harmonyHues(350, "triadic"), [350, 110, 230]);
  assert.deepEqual(harmonyHues(10, "analogous"), [340, 10, 40]);
});
