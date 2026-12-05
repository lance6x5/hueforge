/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// Phone-sized layout, touch targets, labels, focus rings and live regions.
// Runs at 390 x 844 with touch emulation.

import { fresh } from "./app.e2e.js";

/**
 * @param {import("./harness.js").Page} page
 * @param {{ app: string }} ctx
 */
export default async function mobileAndKeyboard(page, { app }) {
  /** @type {{ name: string, ok: boolean, detail?: string }[]} */
  const out = [];
  /** @param {string} name @param {unknown} cond @param {string} [detail] */
  const ok = (name, cond, detail) => out.push({ name, ok: Boolean(cond), ...(cond ? {} : { detail }) });

  await fresh(page, app);
  const width = await page.eval("window.innerWidth");
  ok("the phone-sized viewport is in effect", width === 390, `innerWidth ${width}`);

  // Every control a person can press is at least 44 CSS pixels in each direction.
  await page.settle();
  const small = await page.eval(`(() => {
    const picks = document.querySelectorAll("button, select, input[type=text], label.slider, .segmented span");
    const bad = [];
    for (const el of picks) {
      if (el.closest("[hidden]") || el.closest(".skip-link") || !el.getClientRects().length) continue;
      const r = el.getBoundingClientRect();
      if (r.height < 44 || (el.tagName === "BUTTON" && r.width < 44)) bad.push((el.id || el.className || el.tagName) + " " + Math.round(r.width) + "x" + Math.round(r.height));
    }
    return bad;
  })()`);
  ok("touch targets are at least 44 pixels", small.length === 0, small.join(", "));

  // No sideways scrolling on the page.
  const overflow = await page.eval(`document.documentElement.scrollWidth - window.innerWidth`);
  ok("nothing spills sideways on a phone", overflow <= 1, `overflow ${overflow}px`);

  // Every field has an accessible name.
  const unlabelled = await page.eval(`(() => {
    const out = [];
    for (const el of document.querySelectorAll("input, select, textarea")) {
      if (el.closest("[hidden]")) continue;
      const named = (el.labels && el.labels.length) || el.getAttribute("aria-label") || el.getAttribute("aria-labelledby");
      if (!named) out.push(el.id || el.name || el.type);
    }
    return out;
  })()`);
  ok("every input has a label", unlabelled.length === 0, unlabelled.join(", "));

  // Keyboard focus is visible.
  await page.press("Shift");
  await page.focus("#add-swatch");
  const ring = await page.eval(`(() => { const el = document.getElementById("add-swatch"); return { focusVisible: el.matches(":focus-visible"), outline: getComputedStyle(el).outlineStyle, width: getComputedStyle(el).outlineWidth }; })()`);
  ok("a focused button shows a focus ring", ring.focusVisible && ring.outline === "solid", JSON.stringify(ring));

  // Results are announced.
  const live = await page.eval(`["status", "hex-msg", "pair-msg", "save-msg"].map((id) => document.getElementById(id).getAttribute("aria-live") ?? document.getElementById(id).getAttribute("role"))`);
  ok("messages are in live regions", live.every((v) => v === "polite" || v === "status"), JSON.stringify(live));

  // Contrast view fits too.
  await page.click(`.tab[data-view="contrast"]`);
  await page.waitFor(`!document.getElementById("view-contrast").hidden`, "the Contrast view");
  const overflowContrast = await page.eval(`document.documentElement.scrollWidth - window.innerWidth`);
  ok("the Contrast view fits a phone", overflowContrast <= 1, `overflow ${overflowContrast}px`);

  return out;
}
