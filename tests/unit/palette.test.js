/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import {
  addSwatch,
  applyHarmony,
  createPalette,
  hexesOf,
  MAX_SWATCHES,
  moveSwatch,
  removeSwatch,
  selectSwatch,
  setSwatchHex,
  toggleLock,
} from "../../src/core/palette.js";

test("createPalette normalises hex, drops invalid entries and caps the length", () => {
  const p = createPalette(["ABC", "nope", "#00ff00", ...Array(20).fill("#123456")]);
  assert.equal(p.swatches[0].hex, "#aabbcc");
  assert.equal(p.swatches[1].hex, "#00ff00");
  assert.equal(p.swatches.length, MAX_SWATCHES);
  assert.equal(p.selected, 0);
});

test("addSwatch appends and selects the new colour", () => {
  const p = addSwatch(createPalette(["#111111"]), "#222222");
  assert.deepEqual(hexesOf(p), ["#111111", "#222222"]);
  assert.equal(p.selected, 1);
});

test("addSwatch refuses a full palette and an invalid colour", () => {
  const full = createPalette(Array(MAX_SWATCHES).fill("#101010"));
  assert.equal(addSwatch(full, "#202020"), full);
  const p = createPalette(["#111111"]);
  assert.equal(addSwatch(p, "xyz"), p);
});

test("removeSwatch keeps the selection inside the palette", () => {
  const p = { swatches: createPalette(["#111111", "#222222", "#333333"]).swatches, selected: 2 };
  const q = removeSwatch(p, 2);
  assert.deepEqual(hexesOf(q), ["#111111", "#222222"]);
  assert.equal(q.selected, 1);
  assert.equal(removeSwatch(q, 0).selected, 0);
  const empty = removeSwatch(removeSwatch(q, 0), 0);
  assert.equal(empty.swatches.length, 0);
  assert.equal(empty.selected, 0);
});

test("moveSwatch swaps neighbours and the selection follows the moved colour", () => {
  const p = createPalette(["#111111", "#222222", "#333333"]);
  const q = moveSwatch(p, 0, 1);
  assert.deepEqual(hexesOf(q), ["#222222", "#111111", "#333333"]);
  assert.equal(q.selected, 1);
  assert.equal(moveSwatch(p, 0, -1), p, "cannot move past the start");
  assert.equal(moveSwatch(p, 2, 1), p, "cannot move past the end");
});

test("toggleLock flips one swatch", () => {
  const p = toggleLock(createPalette(["#111111", "#222222"]), 1);
  assert.deepEqual(p.swatches.map((s) => s.locked), [false, true]);
  assert.equal(toggleLock(p, 1).swatches[1].locked, false);
});

test("selectSwatch clamps to the palette", () => {
  const p = createPalette(["#111111", "#222222"]);
  assert.equal(selectSwatch(p, 9).selected, 1);
  assert.equal(selectSwatch(p, -3).selected, 0);
});

test("setSwatchHex changes one colour and ignores invalid input", () => {
  const p = createPalette(["#111111", "#222222"]);
  assert.deepEqual(hexesOf(setSwatchHex(p, 1, "#ABCDEF")), ["#111111", "#abcdef"]);
  assert.equal(setSwatchHex(p, 1, "not-a-colour"), p);
  assert.equal(setSwatchHex(p, 5, "#000000"), p);
});

test("applyHarmony builds the harmony from the selected colour", () => {
  const p = { swatches: createPalette(["#ff0000"]).swatches, selected: 0 };
  assert.deepEqual(hexesOf(applyHarmony(p, "triadic")), ["#ff0000", "#00ff00", "#0000ff"]);
});

test("applyHarmony keeps locked colours in place", () => {
  const base = createPalette(["#ff0000", "#123456", "#654321"]);
  const locked = toggleLock(base, 1);
  const out = applyHarmony(locked, "triadic");
  assert.equal(out.swatches[1].hex, "#123456");
  assert.equal(out.swatches[1].locked, true);
  assert.equal(out.swatches[0].hex, "#ff0000");
  assert.equal(out.swatches.length, 3);
});

test("applyHarmony keeps a locked colour that lies beyond the new length", () => {
  const p = toggleLock(createPalette(["#ff0000", "#111111", "#222222", "#333333", "#444444"]), 4);
  const out = applyHarmony(p, "complementary");
  assert.equal(out.swatches.length, 3);
  assert.equal(out.swatches[2].hex, "#444444");
});

test("applyHarmony on an empty palette or an unknown kind changes nothing", () => {
  const empty = createPalette([]);
  assert.equal(applyHarmony(empty, "triadic"), empty);
  const p = createPalette(["#ff0000"]);
  assert.equal(applyHarmony(p, "pentadic"), p);
});
