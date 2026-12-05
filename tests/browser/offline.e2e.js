/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// Offline use: load once with the service worker in control, stop the server,
// then reload and use the app from the cache.

import { fresh } from "./app.e2e.js";

/**
 * Phase 1, while the server is up: install the service worker and let it take
 * control of the page.
 * @param {import("./harness.js").Page} page
 * @param {{ app: string }} ctx
 */
export async function offlinePrepare(page, { app }) {
  /** @type {{ name: string, ok: boolean, detail?: string }[]} */
  const out = [];
  await fresh(page, app);
  await page.eval(`navigator.serviceWorker.ready.then(() => true)`);
  await page.reload();
  await page.waitFor(`!!navigator.serviceWorker.controller`, "the service worker to take control");
  const cached = await page.eval(`caches.keys().then((keys) => keys.some((k) => k.startsWith("hueforge-shell-")))`);
  out.push({ name: "the app shell is cached after the first visit", ok: cached === true });
  return out;
}

/**
 * Phase 2, with the server stopped by the runner: reload and check the app works.
 * @param {import("./harness.js").Page} page
 */
export async function offlineVerify(page) {
  /** @type {{ name: string, ok: boolean, detail?: string }[]} */
  const out = [];
  /** @param {string} name @param {unknown} cond @param {string} [detail] */
  const ok = (name, cond, detail) => out.push({ name, ok: Boolean(cond), ...(cond ? {} : { detail }) });

  await page.reload();
  await page.waitFor(`document.querySelectorAll("#swatches li").length > 0`, "the palette offline");
  ok("the page loads with the server stopped", true);
  ok("the working palette is still there", (await page.count("#swatches li")) === 4);

  await page.click("#add-swatch");
  ok("editing works offline", (await page.count("#swatches li")) === 5);

  await page.click(`.tab[data-view="export"]`);
  await page.waitFor(`document.getElementById("export-out").textContent.includes("--color-1")`, "the CSS export");
  ok("export works offline", true);
  return out;
}
