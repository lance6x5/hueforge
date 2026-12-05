/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// Browser tests without npm: launches the installed Chrome or Edge headless,
// drives it over the DevTools Protocol, and runs the suites in tests/browser/.
// Every suite runs twice: served at the root, and under /hueforge/ as GitHub
// Pages serves it. A suite fails on any 404, any console error, or any request
// to another origin.
//   node scripts/test-browser.mjs
// Set CHROME_PATH to use a specific browser.
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { normalizeBase, startServer } from "./serve.mjs";
import { Cdp, Page, sleep } from "../tests/browser/harness.js";
import appFlow from "../tests/browser/app.e2e.js";
import mobileAndKeyboard from "../tests/browser/a11y.e2e.js";
import reducedMotion from "../tests/browser/reduced.e2e.js";
import { offlinePrepare, offlineVerify } from "../tests/browser/offline.e2e.js";

const BASES = ["/", "/hueforge/"];
const TIMEOUT_MS = 90_000;

/** @returns {string} */
function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe",
    "C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe",
    "C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ].filter(Boolean);
  const found = candidates.find((p) => fs.existsSync(/** @type {string} */ (p)));
  if (!found) throw new Error("No Chrome or Edge found. Set CHROME_PATH.");
  return /** @type {string} */ (found);
}

/**
 * @typedef {{ name: string, ok: boolean, detail?: string }} Result
 * @typedef {{ errors: string[], failures: string[], outside: string[] }} Monitor
 */

async function main() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), "hueforge-test-"));
  const browserPath = findBrowser();
  const browser = spawn(
    browserPath,
    [
      "--headless=new",
      "--remote-debugging-port=0",
      `--user-data-dir=${profile}`,
      "--no-first-run",
      "--no-default-browser-check",
      "--disable-extensions",
      "--disable-sync",
      "--disable-background-networking",
      "--disable-component-update",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "pipe"] },
  );

  const wsUrl = await new Promise((resolve, reject) => {
    let buf = "";
    const timer = setTimeout(() => reject(new Error("Browser didn't start")), TIMEOUT_MS);
    browser.stderr.on("data", (d) => {
      buf += d;
      const m = buf.match(/DevTools listening on (ws:\/\/\S+)/);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    browser.once("exit", (code) => reject(new Error(`Browser exited (${code})`)));
  });
  const debugPort = new URL(wsUrl).port;

  let failed = 0;
  let passed = 0;
  /** @type {Monitor} */
  const monitor = { errors: [], failures: [], outside: [] };
  /** @type {import("node:http").Server | null} */
  let server = null;
  try {
    const targets = await (await fetch(`http://127.0.0.1:${debugPort}/json/list`)).json();
    const target = targets.find((/** @type {any} */ t) => t.type === "page");
    const cdp = await Cdp.connect(target.webSocketDebuggerUrl);
    const page = new Page(cdp);
    let origin = "";
    /** Requests the app may make: its own origin, and local-only schemes. */
    const allowed = (/** @type {string} */ url) => url.startsWith(origin) || /^(data|blob|about):/.test(url);

    cdp.listeners.push((msg) => {
      if (msg.method === "Runtime.exceptionThrown") {
        monitor.errors.push(msg.params.exceptionDetails.exception?.description ?? "exception");
      }
      if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") {
        monitor.errors.push(msg.params.args.map((/** @type {any} */ a) => a.value ?? a.description).join(" "));
      }
      if (msg.method === "Network.responseReceived" && msg.params.response.status >= 400) {
        monitor.failures.push(`${msg.params.response.status} ${msg.params.response.url}`);
      }
      if (msg.method === "Network.requestWillBeSent" && !allowed(msg.params.request.url)) {
        monitor.outside.push(msg.params.request.url);
      }
    });
    await cdp.send("Runtime.enable");
    await cdp.send("Page.enable");
    await cdp.send("Network.enable");

    console.log(`Browser: ${browserPath}`);
    for (const base of BASES) {
      const prefix = normalizeBase(base);
      server = await startServer({ port: 0, base: prefix });
      const port = /** @type {import("node:net").AddressInfo} */ (server.address()).port;
      origin = `http://127.0.0.1:${port}`;
      const app = `${origin}${prefix}`;
      const ctx = { app, origin, base: prefix };
      console.log(`\nServed at ${prefix}`);

      /**
       * Runs one suite and adds the monitor results to it.
       * @param {string} name
       * @param {() => Promise<Result[]>} fn
       */
      const suite = async (name, fn) => {
        monitor.errors.length = 0;
        monitor.failures.length = 0;
        monitor.outside.length = 0;
        /** @type {Result[]} */
        let results;
        try {
          results = await fn();
        } catch (err) {
          results = [{ name: "the suite ran to the end", ok: false, detail: err instanceof Error ? err.message : String(err) }];
        }
        results.push(
          monitor.errors.length === 0
            ? { name: "no console errors", ok: true }
            : { name: "no console errors", ok: false, detail: monitor.errors.join(" | ") },
          monitor.failures.length === 0
            ? { name: "no 404s or other failed responses", ok: true }
            : { name: "no 404s or other failed responses", ok: false, detail: monitor.failures.join(" | ") },
          monitor.outside.length === 0
            ? { name: "no requests outside the app", ok: true }
            : { name: "no requests outside the app", ok: false, detail: monitor.outside.join(" | ") },
        );
        console.log(`\n${name}`);
        for (const r of results) {
          console.log(`  ${r.ok ? "ok  " : "FAIL"} ${r.name}${r.detail ? ` (${r.detail})` : ""}`);
          if (r.ok) passed++;
          else failed++;
        }
      };

      // The motion setting is pinned for each suite: a machine with "animation
      // effects" off would otherwise test the reduced-motion path by accident.
      /** @param {"no-preference" | "reduce"} value */
      const motion = (value) => cdp.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value }] });

      await suite("palette flow with pointer and keyboard", async () => {
        await motion("no-preference");
        return appFlow(page, ctx);
      });

      await suite("reduced motion", async () => {
        await motion("reduce");
        try {
          return await reducedMotion(page, ctx);
        } finally {
          await motion("no-preference");
        }
      });

      await suite("phone size and keyboard access", async () => {
        await motion("no-preference");
        await cdp.send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
        try {
          return await mobileAndKeyboard(page, ctx);
        } finally {
          await cdp.send("Emulation.clearDeviceMetricsOverride");
        }
      });

      // Last for this base, because it stops the server.
      await suite("offline after one visit", async () => {
        await motion("no-preference");
        const prepared = await offlinePrepare(page, ctx);
        const srv = /** @type {import("node:http").Server} */ (server);
        srv.closeAllConnections();
        await new Promise((r) => srv.close(r));
        server = null;
        const down = await fetch(app).then(() => false, () => true);
        await sleep(300);
        return [...prepared, { name: "the local server is stopped", ok: down }, ...(await offlineVerify(page))];
      });
      if (server) {
        await new Promise((r) => /** @type {import("node:http").Server} */ (server).close(r));
        server = null;
      }
    }
    cdp.close();
  } finally {
    if (server) server.close();
    const exited = new Promise((r) => browser.once("exit", r));
    browser.kill();
    await Promise.race([exited, sleep(5000)]);
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exitCode = failed ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
