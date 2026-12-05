/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// The main flow, driven with real pointer and key events: build, lock, pick,
// compare, export, save, reload, and delete. Results are checked against the
// same pure modules the unit tests cover.

import { hexToHsl } from "../../src/core/color.js";
import { apcaLc, contrastRatio } from "../../src/core/contrast.js";

/** @param {import("./harness.js").Page} page */
const hexes = (page) => page.eval(`[...document.querySelectorAll("#swatches .hex-text")].map((e) => e.textContent)`);
/** @param {import("./harness.js").Page} page */
const selectedHex = (page) => page.eval(`document.querySelector("#swatches .swatch.selected .hex-text")?.textContent ?? null`);
/** @param {import("./harness.js").Page} page */
const visible = (page, id) => page.eval(`!document.getElementById(${JSON.stringify(id)}).hidden`);

/**
 * Starts from an empty browser storage, so each suite is independent.
 * @param {import("./harness.js").Page} page
 * @param {string} app
 */
export async function fresh(page, app) {
  await page.goto(app);
  await page.eval("localStorage.clear(), true");
  await page.reload();
  await page.waitFor(`document.querySelectorAll("#swatches li").length > 0`, "the starter palette");
}

/**
 * @param {import("./harness.js").Page} page
 * @param {{ app: string }} ctx
 */
export default async function appFlow(page, { app }) {
  /** @type {{ name: string, ok: boolean, detail?: string }[]} */
  const out = [];
  /** @param {string} name @param {unknown} cond @param {string} [detail] */
  const ok = (name, cond, detail) => out.push({ name, ok: Boolean(cond), ...(cond ? {} : { detail }) });

  await fresh(page, app);
  let h = await hexes(page);
  ok("the starter palette has four colours", h.length === 4, `got ${h.length}`);

  // Add a colour with the pointer.
  await page.click("#add-swatch");
  h = await hexes(page);
  ok("Add current colour appends a swatch", h.length === 5, `got ${h.length}`);

  // Choose a harmony with the keyboard, then apply it with the pointer.
  await page.focus("#harmony");
  for (let i = 0; i < 6 && (await page.eval(`document.getElementById("harmony").value`)) !== "complementary"; i++) {
    await page.press("ArrowUp");
  }
  ok("the harmony menu can be operated from the keyboard", (await page.eval(`document.getElementById("harmony").value`)) === "complementary");
  const base = await selectedHex(page);
  await page.click("#apply-harmony");
  h = await hexes(page);
  ok("complementary leaves two colours", h.length === 2, `got ${h.length}`);
  if (h.length === 2 && base) {
    const diff = Math.abs(((hexToHsl(h[1]).h - hexToHsl(base).h - 180 + 540) % 360) - 180);
    ok("the second colour sits 180 degrees round the hue wheel", diff < 2.5, `off by ${diff.toFixed(1)}`);
  }

  // Lock the second colour: a new harmony must keep it.
  await page.click(`#swatches li:nth-child(2) [data-action="lock"]`);
  const locked = (await hexes(page))[1];
  await page.focus("#harmony");
  await page.press("ArrowDown");
  await page.press("ArrowDown");
  await page.click("#apply-harmony");
  h = await hexes(page);
  ok("a locked colour survives a new harmony", h[1] === locked && h.length === 3, `${JSON.stringify(h)}`);

  // Type a colour into the HEX box.
  await page.type("#hex", "#ff0000");
  await page.press("Enter");
  ok("typing a HEX value changes the selected colour", (await selectedHex(page)) === "#ff0000", `got ${await selectedHex(page)}`);

  // Sliders and the colour field, by keyboard.
  const hexBefore = await page.eval(`document.getElementById("hex").value`);
  await page.focus("#hsl-l");
  await page.press("ArrowRight");
  const hexAfter = await page.eval(`document.getElementById("hex").value`);
  ok("the lightness slider responds to arrow keys", hexBefore !== hexAfter, `${hexBefore} -> ${hexAfter}`);
  await page.focus("#field");
  await page.press("ArrowLeft", {});
  await page.press("ArrowDown", {});
  const fieldHex = await page.eval(`document.getElementById("hex").value`);
  ok("the colour field responds to arrow keys", fieldHex !== hexAfter, `${hexAfter} -> ${fieldHex}`);

  // Drag in the colour field with the pointer: bottom-left is near black.
  const field = await page.center("#field");
  // Inside the rounded bottom-left corner, which is where near-black lives.
  const box = { x: field.x - field.w / 2 + 14, y: field.y + field.h / 2 - 14 };
  await page.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y });
  await page.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "left", clickCount: 1 });
  await page.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "left", clickCount: 1 });
  await page.waitFor(`document.getElementById("hex").value === "#000000" || Number.parseInt(document.getElementById("hex").value.slice(1, 3), 16) < 12`, "the field to go dark");
  ok("pointer on the colour field picks a colour", true);

  // Reorder and remove.
  h = await hexes(page);
  await page.click(`#swatches li:nth-child(1) [data-action="right"]`);
  const moved = await hexes(page);
  ok("move right swaps neighbours", moved[1] === h[0] && moved[0] === h[1], `${JSON.stringify(moved)}`);
  await page.click(`#swatches li:last-child [data-action="remove"]`);
  ok("remove deletes a swatch", (await hexes(page)).length === moved.length - 1);

  // Colour vision preview.
  await page.click(`#vision label:nth-child(2) span`);
  const sim = await page.text(`#swatches .sim`);
  ok("the vision preview is labelled on each swatch", /protanopia/.test(sim ?? ""), `got ${sim}`);
  await page.click(`#vision label:nth-child(1) span`);

  // Contrast: pick a pair by keyboard; the counters must settle on the exact values.
  await page.click(`.tab[data-view="contrast"]`);
  await page.waitFor(`!document.getElementById("view-contrast").hidden`, "the Contrast view");
  const pal = await hexes(page);
  // Text colour 2 on background colour 1.
  await page.focus("#fg");
  if ((await page.eval(`document.getElementById("fg").value`)) !== "1") await page.press("ArrowDown");
  await page.focus("#bg");
  if ((await page.eval(`document.getElementById("bg").value`)) !== "0") await page.press("ArrowUp");
  const fg = pal[1];
  const bg = pal[0];
  const ratio = contrastRatio(fg, bg).toFixed(2);
  const lc = String(Math.round(apcaLc(fg, bg)));
  await page.waitFor(`document.getElementById("ratio").textContent === ${JSON.stringify(ratio)}`, `the ratio ${ratio}`);
  await page.waitFor(`document.getElementById("apca").textContent === ${JSON.stringify(lc)}`, `the Lc ${lc}`);
  ok("the WCAG ratio counter settles on the computed value", true, ratio);
  ok("the APCA counter settles on the computed value", true, lc);
  const grades = await page.count("#grades li");
  ok("five pass marks are shown", grades === 5, `got ${grades}`);
  const cells = await page.count("#matrix td");
  ok("the all-pairs grid has a cell for every pair", cells === pal.length * pal.length, `got ${cells}`);

  // Export: pick Tailwind, copy, and download.
  await page.click(`.tab[data-view="export"]`);
  await page.click(`#export-formats label:nth-child(2) span`);
  const code = await page.text("#export-out");
  ok("Tailwind export names colours color-1 onwards", code.includes(`"color-1": "${pal[0]}"`), code.slice(0, 80));
  await page.click("#copy-export");
  await page.waitFor(`document.getElementById("status").textContent.length > 0`, "a copy message");
  const copied = await page.text("#status");
  ok("copy gives a clear result", /Copied|clipboard/.test(copied ?? ""), copied);
  await page.click("#download-export");
  ok("download names the file", /hueforge-tailwind\.json/.test((await page.text("#status")) ?? ""));

  // Save to the library: type a name with the keyboard, save with the pointer.
  await page.click(`.tab[data-view="library"]`);
  await page.type("#save-name", "Test sunset");
  await page.click("#save-btn");
  ok("saving bursts celebration pieces when motion is allowed", (await page.count("#fx .spark")) > 0);
  await page.waitFor(`document.querySelectorAll("#saved .saved-item").length === 1`, "the saved palette");
  ok("saving lists the palette", (await page.count("#saved .saved-item")) === 1);
  ok("saving confirms on the page", /Saved "Test sunset"/.test((await page.text("#save-msg")) ?? ""));

  // Reload: the working palette and the library both survive.
  const before = await hexes(page);
  await page.reload();
  ok("the working palette survives a reload", JSON.stringify(await hexes(page)) === JSON.stringify(before));
  await page.click(`.tab[data-view="library"]`);
  await page.waitFor(`document.querySelectorAll("#saved .saved-item").length === 1`, "the saved palette after reload");
  ok("the saved palette survives a reload", /Test sunset/.test((await page.text("#saved")) ?? ""));

  // Load it back, then delete it.
  await page.click(`#saved button[data-action="load"]`);
  await page.waitFor(`!document.getElementById("view-build").hidden`, "Build after Load");
  ok("Load brings back the saved colours", JSON.stringify(await hexes(page)) === JSON.stringify(before));
  await page.click(`.tab[data-view="library"]`);
  await page.click(`#saved button[data-action="delete"]`);
  await page.waitFor(`document.getElementById("saved-empty").hidden === false`, "the empty library state");
  ok("deleting the last palette shows the empty state", await visible(page, "saved-empty"));
  await page.reload();
  await page.click(`.tab[data-view="library"]`);
  ok("the deletion survives a reload", (await page.count("#saved .saved-item")) === 0);

  // Theme and sound are remembered.
  await page.click("#theme-toggle");
  ok("the theme toggle switches to dark", (await page.eval(`document.documentElement.dataset.theme`)) === "dark");
  await page.click("#sound-toggle");
  await page.reload();
  ok("the theme choice is remembered", (await page.eval(`document.documentElement.dataset.theme`)) === "dark");
  ok("the sound choice is remembered", (await page.eval(`document.getElementById("sound-toggle").getAttribute("aria-pressed")`)) === "true");

  // Tabs move with the arrow keys.
  await page.click(`.tab[data-view="build"]`);
  await page.focus(`.tab[data-view="build"]`);
  await page.press("ArrowRight");
  await page.waitFor(`!document.getElementById("view-contrast").hidden`, "the Contrast view by arrow key");
  ok("arrow keys move between sections", true);
  await page.press("ArrowLeft");
  await page.waitFor(`!document.getElementById("view-build").hidden`, "Build view by arrow key");

  // A bad colour gets a plain-language message.
  await page.type("#hex", "zzz");
  await page.press("Enter");
  ok("a bad HEX value gets a plain message", /isn't a colour/.test((await page.text("#hex-msg")) ?? ""));

  // Empty palette: the empty state appears, and can start a palette again.
  for (let i = 0; i < 20 && (await hexes(page)).length > 0; i++) {
    await page.click(`#swatches li:last-child [data-action="remove"]`);
  }
  ok("an empty palette shows its empty state", await visible(page, "palette-empty"));
  await page.click("#empty-add");
  ok("the empty state's button starts a palette", (await hexes(page)).length === 1);

  return out;
}
