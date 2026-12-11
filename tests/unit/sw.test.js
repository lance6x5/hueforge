/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const sw = fs.readFileSync(path.join(ROOT, "sw.js"), "utf8");

/** @returns {string[]} the PRECACHE list from sw.js */
function precache() {
  const block = sw.slice(sw.indexOf("// PRECACHE-START"), sw.indexOf("// PRECACHE-END"));
  return [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
}

/** @param {string} dir */
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(rel));
    else out.push(rel);
  }
  return out;
}

test("every precached file exists on disk", () => {
  for (const entry of precache()) {
    if (entry === "./") continue;
    assert.ok(fs.existsSync(path.join(ROOT, entry)), `missing ${entry}`);
  }
});

test("every app file is precached, so the app works offline after one visit", () => {
  const listed = new Set(precache());
  const shell = [...walk("src"), ...walk("fonts"), "index.html", "manifest.webmanifest", "icons/icon.svg"];
  for (const f of shell) {
    if (!/\.(js|css|html|webmanifest|svg|woff2)$/.test(f)) continue;
    assert.ok(listed.has(f), `${f} is not in PRECACHE`);
  }
});

test("precached paths are relative and the cache is named for this version", () => {
  for (const entry of precache()) assert.ok(!entry.startsWith("/"), entry);
  assert.match(sw, /const SHELL = `hueforge-shell-\$\{VERSION\}`/);
  assert.match(sw, /event\.respondWith\(networkFirst\(request\)\)/);
});
