/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const read = (/** @type {string} */ rel) => fs.readFileSync(path.join(ROOT, rel), "utf8");

/** Every file under a folder, relative to the project root, forward slashes. @param {string} dir */
function walk(dir) {
  const out = [];
  for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
    const rel = `${dir}/${entry.name}`;
    if (entry.isDirectory()) out.push(...walk(rel));
    else out.push(rel);
  }
  return out;
}

const HEADER = "Hueforge · © 2026 Silverlight DevTech. All rights reserved.";

test("first-party source files carry the copyright header near the top", () => {
  const files = [
    ...walk("src").filter((f) => /\.(js|css)$/.test(f)),
    ...walk("tests").filter((f) => /\.(js|mjs)$/.test(f)),
    ...walk("scripts").filter((f) => /\.(js|mjs|ps1)$/.test(f)),
    "sw.js",
    "index.html",
    "start.cmd",
    "start.command",
    "icons/icon.svg",
  ];
  for (const f of files) {
    const head = read(f).split("\n").slice(0, 3).join("\n");
    assert.ok(head.includes(HEADER), `${f} is missing the header in its first lines`);
  }
});

test("package.json has the required fields and no dependencies", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.equal(pkg.name, "hueforge");
  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(pkg.private, true);
  assert.equal(pkg.type, "module");
  assert.equal(pkg.license, "UNLICENSED");
  assert.equal(pkg.author, "Silverlight DevTech");
  assert.ok(!pkg.dependencies && !pkg.devDependencies, "no dependencies");
  for (const s of ["serve", "test", "typecheck"]) assert.ok(pkg.scripts[s], `script ${s}`);
});

test("the version is the same in package.json, src/version.js and sw.js", () => {
  const pkg = JSON.parse(read("package.json")).version;
  const app = read("src/version.js").match(/VERSION = "([^"]+)"/)?.[1];
  const sw = read("sw.js").match(/const VERSION = "([^"]+)"/)?.[1];
  assert.equal(app, pkg);
  assert.equal(sw, pkg);
});

test("CHANGELOG starts with its title and its newest entry matches the version", () => {
  const lines = read("CHANGELOG.md").split("\n");
  assert.equal(lines[0], "# Changelog");
  const newest = lines.find((l) => l.startsWith("## "));
  assert.match(newest ?? "", /^## \d+\.\d+\.\d+ — \d{4}-\d{2}-\d{2}$/);
  assert.equal(newest?.split(" ")[1], JSON.parse(read("package.json")).version);
});

test("the page sets a content security policy that allows only the app's own origin", () => {
  const html = read("index.html");
  const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? "";
  for (const directive of [
    "default-src 'self'",
    "script-src 'self'",
    "connect-src 'self'",
    "worker-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
  ]) {
    assert.ok(csp.includes(directive), `CSP lacks ${directive}`);
  }
  assert.ok(!/style-src[^;]*unsafe-inline/.test(csp), "no inline styles");
});

test("every URL in the page, manifest and service worker is relative", () => {
  const html = read("index.html");
  const attrs = [...html.matchAll(/\b(?:href|src)="([^"]*)"/g)].map((m) => m[1]);
  assert.ok(attrs.length > 0);
  for (const a of attrs) {
    assert.ok(!a.startsWith("/") && !/^https?:/.test(a), `absolute URL in index.html: ${a}`);
  }
  const manifest = JSON.parse(read("manifest.webmanifest"));
  assert.equal(manifest.start_url, "./");
  assert.equal(manifest.scope, "./");
  for (const icon of manifest.icons) assert.ok(!icon.src.startsWith("/"));
  assert.match(read("src/main.js"), /register\("sw\.js"\)/);
});

test("the project is ready for GitHub Pages", () => {
  assert.equal(fs.existsSync(path.join(ROOT, ".nojekyll")), true);
  assert.equal(fs.statSync(path.join(ROOT, ".nojekyll")).size, 0);
  assert.ok(read("README.md").includes("Use it online: https://lance6x5.github.io/hueforge/"));
});

test("the page and sources reference no network hosts", () => {
  const files = [...walk("src"), "index.html", "sw.js"].filter((f) => /\.(js|css|html)$/.test(f));
  for (const f of files) {
    const text = read(f);
    assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(text), `${f} mentions a remote URL`);
  }
});
