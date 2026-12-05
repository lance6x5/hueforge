/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { hexToRgb } from "../../src/core/color.js";
import { MACHADO_MATRICES, simulateHex, VISION_MODES } from "../../src/core/vision.js";

test("each Machado matrix has rows summing to 1, so white and grey stay neutral", () => {
  for (const [mode, m] of Object.entries(MACHADO_MATRICES)) {
    for (const row of m) {
      const sum = row[0] + row[1] + row[2];
      assert.ok(Math.abs(sum - 1) < 1e-5, `${mode} row sums to ${sum}`);
    }
  }
});

test("white and black are unchanged in every mode", () => {
  for (const mode of VISION_MODES) {
    assert.equal(simulateHex("#ffffff", mode), "#ffffff", mode);
    assert.equal(simulateHex("#000000", mode), "#000000", mode);
  }
});

test("normal vision returns the colour unchanged", () => {
  assert.equal(simulateHex("#1A7F3C", "normal"), "#1a7f3c");
});

test("protanopia and deuteranopia change saturated red and green", () => {
  assert.notEqual(simulateHex("#ff0000", "protanopia"), "#ff0000");
  assert.notEqual(simulateHex("#00ff00", "deuteranopia"), "#00ff00");
});

test("regression: protanopia of pure red under the Machado matrices", () => {
  // Computed from the published severity-1.0 matrix in linear light.
  assert.equal(simulateHex("#ff0000", "protanopia"), "#6d5f00");
});

test("simulated colours are valid hex strings", () => {
  for (const mode of VISION_MODES) {
    const out = simulateHex("#c0ffee", mode);
    assert.match(out, /^#[0-9a-f]{6}$/);
    const rgb = hexToRgb(out);
    assert.ok(rgb.r >= 0 && rgb.r <= 255);
  }
});
