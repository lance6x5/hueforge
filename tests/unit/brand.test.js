/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { contrastRatio } from "../../src/core/contrast.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const css = fs.readFileSync(path.join(ROOT, "src/styles.css"), "utf8");

/**
 * Reads the custom properties declared in a rule block.
 * @param {string} selector the exact selector text, e.g. ":root" or ':root[data-theme="dark"]'
 * @returns {Record<string, string>}
 */
function tokens(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.ok(start >= 0, `no block for ${selector}`);
  const body = css.slice(start, css.indexOf("}", start));
  /** @type {Record<string, string>} */
  const out = {};
  for (const m of body.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2];
  return out;
}

// Text on surfaces, and text on each primary, must meet WCAG AA (4.5:1).
const PAIRS = [
  ["text", "bg"],
  ["text", "surface"],
  ["text", "surface-2"],
  ["muted", "bg"],
  ["muted", "surface"],
  ["muted", "surface-2"],
  ["accent-ink", "accent"],
  ["red-ink", "red"],
  ["yellow-ink", "yellow"],
  ["blue-ink", "blue"],
  ["danger", "bg"],
  ["danger", "surface"],
  ["ok", "bg"],
  ["ok", "surface"],
  ["code-text", "code-bg"],
];

// Rules, the focus ring and the red and blue marks must reach 3:1 against the page.
const PARTS = [
  ["line", "bg"],
  ["line", "surface"],
  ["ring", "bg"],
  ["red", "bg"],
  ["blue", "bg"],
];

for (const [name, selector] of /** @type {const} */ ([
  ["light", ":root"],
  ["dark", ':root[data-theme="dark"]'],
])) {
  test(`${name} theme: text pairs meet WCAG AA`, () => {
    const t = tokens(selector);
    for (const [fg, bg] of PAIRS) {
      const ratio = contrastRatio(t[fg], t[bg]);
      assert.ok(ratio >= 4.5, `${fg} ${t[fg]} on ${bg} ${t[bg]} is ${ratio.toFixed(2)}:1`);
    }
  });

  test(`${name} theme: rules, focus ring and marks meet 3:1`, () => {
    const t = tokens(selector);
    for (const [fg, bg] of PARTS) {
      const ratio = contrastRatio(t[fg], t[bg]);
      assert.ok(ratio >= 3, `${fg} ${t[fg]} on ${bg} ${t[bg]} is ${ratio.toFixed(2)}:1`);
    }
  });
}

test("the dark theme tokens are the ones the system-preference block uses", () => {
  const manual = tokens(':root[data-theme="dark"]');
  const start = css.indexOf("@media (prefers-color-scheme: dark)");
  const block = css.slice(start, css.indexOf("\n}\n", start));
  for (const [key, value] of Object.entries(manual)) {
    assert.ok(block.includes(`--${key}: ${value}`), `--${key} differs between the two dark blocks`);
  }
});
