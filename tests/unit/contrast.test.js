/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { apcaLc, contrastRatio, relativeLuminance, wcagGrades } from "../../src/core/contrast.js";

test("WCAG ratio: black and white are 21:1, in either order", () => {
  assert.equal(Math.round(contrastRatio("#000000", "#ffffff") * 1000) / 1000, 21);
  assert.equal(contrastRatio("#ffffff", "#000000"), contrastRatio("#000000", "#ffffff"));
});

test("WCAG ratio matches published examples", () => {
  // #777777 on white is commonly quoted as 4.48:1.
  assert.ok(Math.abs(contrastRatio("#777777", "#ffffff") - 4.48) < 0.01);
  // #767676 is the lightest grey that passes AA on white: 4.54:1.
  assert.ok(Math.abs(contrastRatio("#767676", "#ffffff") - 4.54) < 0.01);
  // Pure blue on white: 8.59:1.
  assert.ok(Math.abs(contrastRatio("#0000ff", "#ffffff") - 8.59) < 0.01);
  // Black on yellow: 19.56:1.
  assert.ok(Math.abs(contrastRatio("#000000", "#ffff00") - 19.56) < 0.01);
});

test("WCAG relative luminance of the extremes", () => {
  assert.equal(relativeLuminance("#ffffff"), 1);
  assert.equal(relativeLuminance("#000000"), 0);
});

test("WCAG pass marks use the 2.2 thresholds", () => {
  const at45 = wcagGrades(4.5);
  assert.equal(at45.normalAA, true);
  assert.equal(at45.normalAAA, false);
  assert.equal(at45.largeAAA, true);
  const below = wcagGrades(4.49);
  assert.equal(below.normalAA, false);
  assert.equal(below.largeAA, true);
  assert.equal(wcagGrades(7).normalAAA, true);
  assert.equal(wcagGrades(2.9).nonText, false);
  assert.equal(wcagGrades(3).nonText, true);
});

test("APCA reference: black on white is Lc 106.04", () => {
  assert.ok(Math.abs(apcaLc("#000000", "#ffffff") - 106.04) < 0.05, String(apcaLc("#000000", "#ffffff")));
});

test("APCA reference: white on black is Lc -107.88", () => {
  assert.ok(Math.abs(apcaLc("#ffffff", "#000000") + 107.88) < 0.05, String(apcaLc("#ffffff", "#000000")));
});

test("APCA polarity: dark on light is positive, light on dark is negative", () => {
  assert.ok(apcaLc("#222222", "#eeeeee") > 0);
  assert.ok(apcaLc("#eeeeee", "#222222") < 0);
});

test("APCA gives 0 for identical colours and for very low contrast", () => {
  assert.equal(apcaLc("#336699", "#336699"), 0);
  assert.equal(apcaLc("#7a7a7a", "#7b7b7b"), 0);
});

test("APCA magnitude falls as the text gets closer to the background", () => {
  const strong = Math.abs(apcaLc("#000000", "#ffffff"));
  const medium = Math.abs(apcaLc("#555555", "#ffffff"));
  const weak = Math.abs(apcaLc("#999999", "#ffffff"));
  assert.ok(strong > medium && medium > weak);
});
