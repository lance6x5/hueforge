/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// With "reduce motion" switched on in the system: nothing loops, no
// celebration particles, and every value shown at once with no count-up.

import { contrastRatio } from "../../src/core/contrast.js";
import { fresh } from "./app.e2e.js";

/**
 * @param {import("./harness.js").Page} page
 * @param {{ app: string }} ctx
 */
export default async function reducedMotion(page, { app }) {
  /** @type {{ name: string, ok: boolean, detail?: string }[]} */
  const out = [];
  /** @param {string} name @param {unknown} cond @param {string} [detail] */
  const ok = (name, cond, detail) => out.push({ name, ok: Boolean(cond), ...(cond ? {} : { detail }) });

  await fresh(page, app);
  ok("the browser reports reduced motion", (await page.eval(`matchMedia("(prefers-reduced-motion: reduce)").matches`)) === true);
  await page.settle();
  const looping = await page.eval(`document.getAnimations().filter((a) => a.effect?.getComputedTiming().iterations === Infinity).length`);
  ok("nothing loops or drifts in the background", looping === 0, `${looping} looping animations`);

  // The ratio is shown at once, with no count-up.
  await page.click(`.tab[data-view="contrast"]`);
  await page.waitFor(`!document.getElementById("view-contrast").hidden`, "the Contrast view");
  await page.focus("#fg");
  await page.press("ArrowDown");
  await page.focus("#bg");
  await page.press("ArrowUp");
  const pal = await page.eval(`[...document.querySelectorAll("#swatches .hex-text")].map((e) => e.textContent)`);
  const expected = contrastRatio(pal[1], pal[0]).toFixed(2);
  const shown = await page.eval(`document.getElementById("ratio").textContent`);
  ok("the ratio is final the moment it changes", shown === expected, `shown ${shown}, want ${expected}`);

  // Saving shows no celebration particles.
  await page.click(`.tab[data-view="library"]`);
  await page.click("#save-btn");
  await page.waitFor(`document.querySelectorAll("#saved .saved-item").length === 1`, "the saved palette");
  ok("saving shows no celebration particles", (await page.count("#fx .spark")) === 0);

  // Clean up what this suite saved.
  await page.click(`#saved button[data-action="delete"]`);
  await page.waitFor(`document.querySelectorAll("#saved .saved-item").length === 0`, "the deletion");
  return out;
}
