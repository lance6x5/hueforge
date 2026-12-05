/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import { EXPORT_FORMATS, exportText, toCssVariables, toPlainJson, toSass, toTailwind } from "../../src/core/exporters.js";

const HEXES = ["#aabbcc", "#112233"];

test("CSS custom properties: exact format", () => {
  assert.equal(toCssVariables(HEXES), ":root {\n  --color-1: #aabbcc;\n  --color-2: #112233;\n}\n");
});

test("Sass variables: exact format", () => {
  assert.equal(toSass(HEXES), "$color-1: #aabbcc;\n$color-2: #112233;\n");
});

test("Tailwind JSON: theme.extend.colors with the same names as the CSS", () => {
  const text = toTailwind(HEXES);
  assert.equal(
    text,
    '{\n  "theme": {\n    "extend": {\n      "colors": {\n        "color-1": "#aabbcc",\n        "color-2": "#112233"\n      }\n    }\n  }\n}\n',
  );
  assert.deepEqual(JSON.parse(text).theme.extend.colors["color-2"], "#112233");
});

test("Plain JSON: name and colour list", () => {
  assert.equal(toPlainJson("Sunset", HEXES), '{\n  "name": "Sunset",\n  "colors": [\n    "#aabbcc",\n    "#112233"\n  ]\n}\n');
});

test("exportText dispatches to each format, and every format is listed for download", () => {
  const palette = { name: "Test", hexes: HEXES };
  assert.equal(exportText("css", palette), toCssVariables(HEXES));
  assert.equal(exportText("sass", palette), toSass(HEXES));
  assert.equal(exportText("tailwind", palette), toTailwind(HEXES));
  assert.equal(exportText("json", palette), toPlainJson("Test", HEXES));
  assert.deepEqual(
    EXPORT_FORMATS.map((f) => f.id),
    ["css", "tailwind", "sass", "json"],
  );
  for (const f of EXPORT_FORMATS) assert.match(f.file, /^hueforge-/);
});

test("an empty palette exports valid, empty text", () => {
  assert.equal(toCssVariables([]), ":root {\n}\n");
  assert.equal(toSass([]), "\n");
  assert.deepEqual(JSON.parse(toTailwind([])).theme.extend.colors, {});
});
