/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// App wiring: state, events and rendering. The maths lives in src/core and is
// covered by unit tests; this file only connects it to the page.

import {
  clamp,
  hexToHsl,
  hexToOklch,
  hexToRgb,
  hslToHex,
  normalizeHex,
  oklchToHex,
  rgbToHex,
  rgbToHsv,
  hsvToRgb,
} from "./core/color.js";
import { apcaLc, contrastRatio, wcagGrades } from "./core/contrast.js";
import { HARMONIES, isHarmony } from "./core/harmony.js";
import {
  addSwatch,
  applyHarmony,
  canAdd,
  createPalette,
  hexesOf,
  moveSwatch,
  removeSwatch,
  selectSwatch,
  setSwatchHex,
  toggleLock,
  MAX_SWATCHES,
} from "./core/palette.js";
import { exportText, EXPORT_FORMATS } from "./core/exporters.js";
import { simulateHex } from "./core/vision.js";
import {
  makeId,
  parseLibrary,
  parseWorking,
  readKey,
  serializeLibrary,
  serializeWorking,
  writeKey,
  SAVED_KEY,
  SOUND_KEY,
  THEME_KEY,
  WORKING_KEY,
} from "./core/storage.js";
import { burst, chime, countTo, motionReduced, retrigger } from "./ui/fx.js";
import { VERSION } from "./version.js";

/** @typedef {import("./core/palette.js").Palette} Palette */
/** @typedef {import("./core/palette.js").Swatch} Swatch */
/** @typedef {import("./core/harmony.js").HarmonyKind} HarmonyKind */
/** @typedef {import("./core/vision.js").VisionMode} VisionMode */
/** @typedef {import("./core/exporters.js").ExportFormat} ExportFormat */
/** @typedef {import("./core/storage.js").SavedPalette} SavedPalette */
/** @typedef {import("./core/storage.js").LibraryStatus} LibraryStatus */
/** @typedef {import("./core/storage.js").KeyValue} KeyValue */
/** @typedef {"build" | "contrast" | "export" | "library"} ViewName */

const DEFAULT_COLORS = ["#2d6cdf", "#f0a35e", "#3fb68b", "#d9455f"];
const DRAFT_START = "#1d4f9c";
const VIEWS = /** @type {ViewName[]} */ (["build", "contrast", "export", "library"]);
const VISION_LABEL = /** @type {Record<VisionMode, string>} */ ({
  normal: "normal vision",
  protanopia: "protanopia",
  deuteranopia: "deuteranopia",
  tritanopia: "tritanopia",
});

/** Lookup for an element by id. Typed loosely: each id is known in index.html. */
/** @param {string} id @returns {any} */
const $ = (id) => document.getElementById(id);

/** @returns {KeyValue} */
function storageOrMemory() {
  try {
    const ls = window.localStorage;
    ls.getItem(WORKING_KEY); // throws when storage is blocked
    return ls;
  } catch {
    /** @type {Map<string, string>} */
    const mem = new Map();
    return {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => {
        mem.set(k, v);
      },
    };
  }
}

const kv = storageOrMemory();

const state = {
  /** @type {Palette} */
  palette: createPalette(DEFAULT_COLORS),
  /** Picker colour when the palette is empty. */
  draft: DRAFT_START,
  /** @type {ViewName} */
  view: "build",
  fg: 0,
  bg: 1,
  /** @type {VisionMode} */
  vision: "normal",
  /** @type {ExportFormat} */
  format: "css",
  /** @type {HarmonyKind} */
  harmony: "triadic",
  /** @type {SavedPalette[]} */
  library: [],
  /** @type {LibraryStatus} */
  libraryStatus: "empty",
  sound: false,
  /** Whether the current pair already reached WCAG AAA, to celebrate only the change. */
  aaa: false,
  /** @type {number | null} */
  lastRatio: null,
  /** @type {number | null} */
  lastLc: null,
  /** Pending pointer position, coalesced to one update per frame. */
  /** @type {number | null} */
  pendingFrame: null,
};

// ---------------------------------------------------------------- messages

/** @param {string} text @param {"ok" | "error"} [kind] */
function say(text, kind = "ok") {
  const s = $("status");
  s.textContent = text;
  s.className = `status ${kind}`;
}

/** @param {string} id @param {string} text @param {"ok" | "error" | ""} [kind] */
function formMsg(id, text, kind = "") {
  const el = $(id);
  el.textContent = text;
  el.className = `form-msg ${kind}`;
}

// ---------------------------------------------------------------- persistence

function saveWorking() {
  const r = writeKey(kv, WORKING_KEY, serializeWorking({ swatches: state.palette.swatches, selected: state.palette.selected }));
  if (!r.ok) say(r.error, "error");
}

function loadWorking() {
  const parsed = parseWorking(readKey(kv, WORKING_KEY));
  if (!parsed || parsed.swatches.length === 0) return;
  state.palette = selectSwatch({ swatches: parsed.swatches.slice(0, MAX_SWATCHES), selected: 0 }, parsed.selected);
}

function loadLibrary() {
  const lib = parseLibrary(readKey(kv, SAVED_KEY));
  state.library = lib.palettes;
  state.libraryStatus = lib.status;
}

/**
 * Writes the saved library. Refuses when the stored data came from a newer
 * version, so that data is never overwritten.
 * @param {SavedPalette[]} palettes
 */
function writeLibrary(palettes) {
  if (state.libraryStatus === "newer") {
    return { ok: false, error: "Saved palettes were made by a newer Hueforge, so this version won't change them." };
  }
  return writeKey(kv, SAVED_KEY, serializeLibrary(palettes));
}

// ---------------------------------------------------------------- palette edits

/** @returns {string} the colour the picker edits */
function currentHex() {
  const s = state.palette.swatches[state.palette.selected];
  return s ? s.hex : state.draft;
}

/**
 * @param {Palette} next
 * @param {string} [source] picker group that caused the change, so it keeps its own values
 */
function commit(next, source = "") {
  state.palette = next;
  saveWorking();
  renderAll(source);
}

/**
 * @param {string} hex
 * @param {string} [source]
 */
function setCurrentHex(hex, source = "") {
  const n = normalizeHex(hex);
  if (!n) return;
  if (state.palette.swatches.length === 0) {
    if (n === state.draft) return;
    state.draft = n;
    renderAll(source);
    return;
  }
  if (n === currentHex()) return;
  commit(setSwatchHex(state.palette, state.palette.selected, n), source);
}

// ---------------------------------------------------------------- rendering

/** @param {string} [source] */
function renderAll(source = "") {
  renderSwatches();
  renderWheel();
  renderPicker(source);
  renderContrast();
  renderExport();
  renderLibraryHeader();
}

function renderSwatches() {
  const list = $("swatches");
  const sw = state.palette.swatches;
  const n = sw.length;
  list.hidden = n === 0;
  $("palette-empty").hidden = n > 0;
  $("palette-count").textContent = `${n} of ${MAX_SWATCHES} colours`;
  $("add-swatch").disabled = !canAdd(state.palette);
  $("apply-harmony").disabled = n === 0;

  while (list.children.length > n) list.lastElementChild?.remove();
  sw.forEach((s, i) => {
    let li = /** @type {HTMLElement | undefined} */ (list.children[i]);
    if (!li) {
      li = buildSwatch();
      li.style.setProperty("--i", String(i));
      li.classList.add("is-new");
      li.addEventListener("animationend", () => li?.classList.remove("is-new"), { once: true });
      list.appendChild(li);
    }
    updateSwatch(li, s, i);
  });
}

function buildSwatch() {
  const li = document.createElement("li");
  li.className = "swatch";
  li.innerHTML = `
    <button type="button" class="swatch-color" data-action="select"><span class="swatch-n" aria-hidden="true"></span></button>
    <p class="swatch-hex"><span class="hex-text"></span><span class="sim"></span></p>
    <div class="swatch-tools">
      <button type="button" class="mini" data-action="lock" aria-pressed="false"><svg class="i" aria-hidden="true"><use href="#i-unlock"></use></svg></button>
      <button type="button" class="mini" data-action="remove"><svg class="i" aria-hidden="true"><use href="#i-remove"></use></svg></button>
      <button type="button" class="mini" data-action="left"><svg class="i" aria-hidden="true"><use href="#i-left"></use></svg></button>
      <button type="button" class="mini" data-action="right"><svg class="i" aria-hidden="true"><use href="#i-right"></use></svg></button>
    </div>`;
  return li;
}

/**
 * @param {HTMLElement} li
 * @param {Swatch} s
 * @param {number} i
 */
function updateSwatch(li, s, i) {
  const n = i + 1;
  const last = state.palette.swatches.length - 1;
  const selected = i === state.palette.selected;
  li.dataset.index = String(i);
  li.classList.toggle("selected", selected);
  const shown = simulateHex(s.hex, state.vision);
  const btn = /** @type {HTMLButtonElement} */ (li.querySelector('[data-action="select"]'));
  btn.style.setProperty("--c", shown);
  btn.setAttribute("aria-label", `Colour ${n}, ${s.hex}${selected ? ", selected" : ""}`);
  btn.setAttribute("aria-pressed", String(selected));
  /** @type {HTMLElement} */ (li.querySelector(".swatch-n")).textContent = String(n).padStart(2, "0");
  /** @type {HTMLElement} */ (li.querySelector(".hex-text")).textContent = s.hex;
  /** @type {HTMLElement} */ (li.querySelector(".sim")).textContent =
    state.vision === "normal" ? "" : `Shown as ${VISION_LABEL[state.vision]}`;
  const lock = /** @type {HTMLButtonElement} */ (li.querySelector('[data-action="lock"]'));
  lock.querySelector("use")?.setAttribute("href", s.locked ? "#i-lock" : "#i-unlock");
  lock.title = s.locked ? "Locked" : "Lock";
  lock.setAttribute("aria-pressed", String(s.locked));
  lock.setAttribute("aria-label", `${s.locked ? "Unlock" : "Lock"} colour ${n}`);
  const remove = /** @type {HTMLButtonElement} */ (li.querySelector('[data-action="remove"]'));
  remove.setAttribute("aria-label", `Remove colour ${n}`);
  remove.title = "Remove";
  const left = /** @type {HTMLButtonElement} */ (li.querySelector('[data-action="left"]'));
  left.disabled = i === 0;
  left.setAttribute("aria-label", `Move colour ${n} left`);
  left.title = "Move left";
  const right = /** @type {HTMLButtonElement} */ (li.querySelector('[data-action="right"]'));
  right.disabled = i === last;
  right.setAttribute("aria-label", `Move colour ${n} right`);
  right.title = "Move right";
}

/** Hue wheel: each colour is a dot at its hue; the line joins them in palette order. */
function renderWheel() {
  const pts = state.palette.swatches.map((s) => {
    const hsl = hexToHsl(s.hex);
    const r = 16 + 62 * (hsl.s / 100);
    const a = ((hsl.h - 90) * Math.PI) / 180;
    return { x: r * Math.cos(a), y: r * Math.sin(a), hex: s.hex };
  });
  const line = $("wheel-line");
  line.setAttribute("d", pts.length > 1 ? `M${pts.map((p) => `${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(" L")}${pts.length > 2 ? " Z" : ""}` : "");
  line.classList.remove("drawing");
  void line.getBoundingClientRect();
  if (pts.length > 1) line.classList.add("drawing");
  const dots = $("wheel-dots");
  dots.replaceChildren(
    ...pts.map((p) => {
      const c = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      c.setAttribute("class", "wheel-dot");
      c.setAttribute("cx", p.x.toFixed(2));
      c.setAttribute("cy", p.y.toFixed(2));
      c.setAttribute("r", "7");
      c.setAttribute("fill", p.hex);
      return c;
    }),
  );
}

/**
 * Keeps the picker in step with the current colour. The group that caused a
 * change is left alone so a slider under the pointer doesn't jump.
 * @param {string} source
 */
function renderPicker(source) {
  const hex = currentHex();
  const hsl = hexToHsl(hex);
  const rgb = hexToRgb(hex);
  const lch = hexToOklch(hex);
  const hsv = rgbToHsv(rgb);
  const set = (/** @type {string} */ id, /** @type {number} */ v) => {
    $(id).value = String(v);
  };
  if (source !== "hsl") {
    set("hsl-h", Math.round(hsl.h) % 360);
    set("hsl-s", Math.round(hsl.s));
    set("hsl-l", Math.round(hsl.l));
  }
  if (source !== "rgb") {
    set("rgb-r", Math.round(rgb.r));
    set("rgb-g", Math.round(rgb.g));
    set("rgb-b", Math.round(rgb.b));
  }
  if (source !== "lch") {
    set("lch-l", Math.round(lch.l * 1000) / 10);
    set("lch-c", Math.round(lch.c * 1000) / 10);
    set("lch-h", Math.round(lch.h * 2) / 2);
  }
  for (const id of ["hsl-h", "hsl-s", "hsl-l", "rgb-r", "rgb-g", "rgb-b", "lch-l", "lch-c", "lch-h"]) {
    const input = $(id);
    outputFor(input);
  }
  if (source !== "hex") $("hex").value = hex;

  const field = $("field");
  const thumb = $("field-thumb");
  if (source !== "field") {
    thumb.style.left = `${hsv.s.toFixed(2)}%`;
    thumb.style.top = `${(100 - hsv.v).toFixed(2)}%`;
  }
  field.style.setProperty("--field-hue", hslToHex({ h: Number($("hsl-h").value), s: 100, l: 50 }));
  field.setAttribute("aria-valuetext", `Saturation ${Math.round(hsv.s)} percent, brightness ${Math.round(hsv.v)} percent`);
  for (const el of [field, thumb, $("picker-chip")]) el.style.setProperty("--picked", hex);
  const hasSwatch = state.palette.swatches.length > 0;
  $("picker-target").textContent = hasSwatch
    ? `Editing colour ${state.palette.selected + 1}: ${hex}`
    : `Draft colour: ${hex}. Add it to start a palette.`;
}

/** @param {HTMLInputElement} input */
function outputFor(input) {
  const out = $(`out-${input.id}`);
  if (!out) return;
  const v = Number(input.value);
  if (input.id === "lch-c") out.textContent = (v / 100).toFixed(3);
  else if (input.id === "lch-l") out.textContent = `${v.toFixed(1)}%`;
  else if (input.id === "lch-h") out.textContent = `${v.toFixed(1)}°`;
  else if (input.id === "hsl-h") out.textContent = `${Math.round(v)}°`;
  else out.textContent = String(Math.round(v));
}

/** Contrast view: pair selectors, metrics, pass marks, and the all-pairs grid. */
function renderContrast() {
  const hexes = hexesOf(state.palette);
  const n = hexes.length;
  $("pair-empty").hidden = n >= 2;
  $("pair-body").hidden = n < 2;
  $("matrix").closest(".matrix-wrap").hidden = n < 2;
  if (n < 2) {
    $("matrix").replaceChildren();
    state.aaa = false;
    state.lastRatio = null;
    return;
  }
  state.fg = clamp(state.fg, 0, n - 1);
  state.bg = clamp(state.bg, 0, n - 1);
  rebuildPairOptions(hexes);
  const fgHex = hexes[state.fg];
  const bgHex = hexes[state.bg];
  const ratio = contrastRatio(fgHex, bgHex);
  const lc = apcaLc(fgHex, bgHex);
  const grades = wcagGrades(ratio);

  formMsg("pair-msg", state.fg === state.bg ? "Pick two different colours to compare them." : "", "error");
  const pair = $("pair-preview");
  pair.style.setProperty("--fg", fgHex);
  pair.style.setProperty("--bg-pair", bgHex);

  const ratioEl = $("ratio");
  if (state.lastRatio !== ratio) {
    countTo(ratioEl, ratio, (v) => v.toFixed(2));
    retrigger(ratioEl, "tick");
    state.lastRatio = ratio;
  }
  const apcaEl = $("apca");
  if (state.lastLc !== lc) {
    countTo(apcaEl, lc, (v) => String(Math.round(v)));
    retrigger(apcaEl, "tick");
    state.lastLc = lc;
  }

  /** @type {[string, boolean][]} */
  const rows = [
    ["Normal text, AA (4.5:1)", grades.normalAA],
    ["Normal text, AAA (7:1)", grades.normalAAA],
    ["Large text, AA (3:1)", grades.largeAA],
    ["Large text, AAA (4.5:1)", grades.largeAAA],
    ["UI parts and graphics (3:1)", grades.nonText],
  ];
  $("grades").replaceChildren(
    ...rows.map(([label, pass]) => {
      const li = document.createElement("li");
      li.className = pass ? "pass" : "fail";
      const span = document.createElement("span");
      span.textContent = label;
      const badge = document.createElement("span");
      badge.className = "badge";
      badge.textContent = pass ? "Pass" : "Fail";
      li.append(span, badge);
      return li;
    }),
  );

  const passesAAA = grades.normalAAA;
  if (passesAAA && !state.aaa && state.view === "contrast") {
    burst(/** @type {HTMLElement} */ ($("fx")), { x: window.innerWidth / 2, y: window.innerHeight * 0.35, colors: [fgHex, bgHex, ...themePrimaries()] });
    if (state.sound) chime();
  }
  state.aaa = passesAAA;

  renderMatrix(hexes);
}

/** @param {string[]} hexes */
function rebuildPairOptions(hexes) {
  for (const [id, index] of /** @type {[string, number][]} */ ([["fg", state.fg], ["bg", state.bg]])) {
    const sel = $(id);
    const want = hexes.map((h, i) => `${i}:${h}`).join(",");
    if (sel.dataset.sig !== want) {
      sel.dataset.sig = want;
      sel.replaceChildren(
        ...hexes.map((h, i) => {
          const o = document.createElement("option");
          o.value = String(i);
          o.textContent = `Colour ${i + 1}: ${h}`;
          return o;
        }),
      );
    }
    sel.value = String(index);
  }
}

/** @param {string[]} hexes */
function renderMatrix(hexes) {
  const table = $("matrix");
  const head = document.createElement("tr");
  head.appendChild(document.createElement("th"));
  hexes.forEach((h, i) => {
    const th = document.createElement("th");
    th.scope = "col";
    th.innerHTML = `<span class="sw" aria-hidden="true"></span>`;
    /** @type {HTMLElement} */ (th.querySelector(".sw")).style.setProperty("--c", h);
    th.setAttribute("aria-label", `Colour ${i + 1}, ${h}`);
    head.appendChild(th);
  });
  const body = hexes.map((rowHex, r) => {
    const tr = document.createElement("tr");
    const th = document.createElement("th");
    th.scope = "row";
    th.innerHTML = `<span class="sw" aria-hidden="true"></span>`;
    /** @type {HTMLElement} */ (th.querySelector(".sw")).style.setProperty("--c", rowHex);
    th.setAttribute("aria-label", `Background colour ${r + 1}, ${rowHex}`);
    tr.appendChild(th);
    hexes.forEach((textHex, c) => {
      const td = document.createElement("td");
      if (r === c) {
        td.className = "self";
        td.textContent = "-";
      } else {
        const ratio = contrastRatio(textHex, rowHex);
        const grade = wcagGrades(ratio).normalAAA ? "AAA" : wcagGrades(ratio).normalAA ? "AA" : "Fail";
        td.style.setProperty("--cell-bg", rowHex);
        td.style.setProperty("--cell-text", textHex);
        td.setAttribute("aria-label", `Text colour ${c + 1} on background colour ${r + 1}: ${ratio.toFixed(2)} to 1, ${grade}`);
        td.innerHTML = `${ratio.toFixed(2)}<span class="grade" aria-hidden="true">${grade}</span>`;
      }
      tr.appendChild(td);
    });
    return tr;
  });
  table.replaceChildren(head, ...body);
}

/** Export view. */
function renderExport() {
  const hexes = hexesOf(state.palette);
  $("export-empty").hidden = hexes.length > 0;
  $("export-body").hidden = hexes.length === 0;
  for (const input of document.querySelectorAll('input[name="format"]')) {
    const el = /** @type {HTMLInputElement} */ (input);
    el.checked = el.value === state.format;
  }
  if (hexes.length === 0) return;
  const text = exportText(state.format, { name: "Current palette", hexes });
  const pre = $("export-out");
  if (pre.textContent !== text) {
    pre.textContent = text;
    retrigger(pre, "swap");
    pre.classList.add("code");
  }
}

function renderLibraryHeader() {
  countTo($("saved-count"), state.library.length, (v) => `${Math.round(v)} saved`);
  $("library-warning").hidden = state.libraryStatus !== "recovered" && state.libraryStatus !== "newer";
  $("library-warning").textContent =
    state.libraryStatus === "recovered"
      ? "The saved list on this device was damaged, so it has been reset. Save palettes again to keep them."
      : state.libraryStatus === "newer"
        ? "Saved palettes were made by a newer Hueforge. They are hidden here and won't be changed."
        : "";
  $("library-warning").className = "form-msg error";
  renderLibrary();
}

function renderLibrary() {
  const list = $("saved");
  const items = state.library;
  list.setAttribute("aria-busy", "false");
  list.hidden = items.length === 0;
  $("saved-empty").hidden = items.length > 0;
  list.replaceChildren(
    ...items.map((p, i) => {
      const li = document.createElement("li");
      li.className = "saved-item";
      li.dataset.id = p.id;
      li.style.setProperty("--i", String(i));
      const info = document.createElement("div");
      info.style.minWidth = "0";
      const name = document.createElement("p");
      name.className = "saved-name";
      name.textContent = p.name;
      const meta = document.createElement("p");
      meta.className = "saved-meta";
      const when = new Date(p.savedAt);
      const date = Number.isNaN(when.getTime()) ? "" : ` · saved ${when.toLocaleDateString()}`;
      meta.textContent = `${p.colors.length} colours${date}`;
      const chips = document.createElement("div");
      chips.className = "chips";
      chips.setAttribute("aria-hidden", "true");
      for (const c of p.colors) {
        const chip = document.createElement("span");
        chip.style.setProperty("--c", c);
        chips.appendChild(chip);
      }
      info.append(name, meta, chips);
      const actions = document.createElement("div");
      actions.className = "saved-actions";
      const load = document.createElement("button");
      load.type = "button";
      load.className = "mini";
      load.dataset.action = "load";
      load.textContent = "Load";
      load.setAttribute("aria-label", `Load ${p.name}`);
      const del = document.createElement("button");
      del.type = "button";
      del.className = "mini danger";
      del.dataset.action = "delete";
      del.textContent = "Delete";
      del.setAttribute("aria-label", `Delete ${p.name}`);
      actions.append(load, del);
      const num = document.createElement("span");
      num.className = "saved-n";
      num.setAttribute("aria-hidden", "true");
      num.textContent = String(i + 1).padStart(2, "0");
      li.append(num, info, actions);
      return li;
    }),
  );
}

// ---------------------------------------------------------------- views and theme

/** @param {ViewName} name */
function showView(name) {
  const apply = () => {
    state.view = name;
    for (const s of document.querySelectorAll("section.view")) {
      /** @type {HTMLElement} */ (s).hidden = /** @type {HTMLElement} */ (s).dataset.view !== name;
    }
    for (const t of document.querySelectorAll(".tab")) {
      t.setAttribute("aria-selected", String(/** @type {HTMLElement} */ (t).dataset.view === name));
    }
    if (name === "contrast") renderContrast();
  };
  const doc = /** @type {any} */ (document);
  if (typeof doc.startViewTransition === "function" && !motionReduced()) doc.startViewTransition(apply);
  else apply();
}

/** @returns {boolean} */
function systemPrefersDark() {
  return matchMedia("(prefers-color-scheme: dark)").matches;
}

/** @returns {boolean} */
function isDarkNow() {
  const stored = readKey(kv, THEME_KEY);
  if (stored === "dark") return true;
  if (stored === "light") return false;
  return systemPrefersDark();
}

/** @param {boolean} dark */
function applyTheme(dark) {
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  const toggle = $("theme-toggle");
  toggle.querySelector(".chip-label").textContent = dark ? "Light theme" : "Dark theme";
  toggle.setAttribute("aria-pressed", String(dark));
  const ground = getComputedStyle(root).getPropertyValue("--bg").trim();
  const meta = document.querySelectorAll('meta[name="theme-color"]');
  meta.forEach((m) => m.setAttribute("content", ground));
}

/** The interface's red, yellow and blue in the current theme. @returns {string[]} */
function themePrimaries() {
  const css = getComputedStyle(document.documentElement);
  return ["--red", "--yellow", "--blue"].map((v) => css.getPropertyValue(v).trim()).filter(Boolean);
}

function toggleTheme() {
  const next = !isDarkNow();
  const doc = /** @type {any} */ (document);
  const apply = () => applyTheme(next);
  if (typeof doc.startViewTransition === "function" && !motionReduced()) {
    // The new theme opens as a circle from the toggle.
    const r = $("theme-toggle").getBoundingClientRect();
    const root = document.documentElement;
    root.style.setProperty("--flip-x", `${Math.round(r.left + r.width / 2)}px`);
    root.style.setProperty("--flip-y", `${Math.round(r.top + r.height / 2)}px`);
    root.classList.add("theme-flip");
    const vt = doc.startViewTransition(apply);
    vt.finished.finally(() => root.classList.remove("theme-flip"));
  } else apply();
  writeKey(kv, THEME_KEY, next ? "dark" : "light");
}

function applySound() {
  const btn = $("sound-toggle");
  btn.querySelector(".chip-label").textContent = state.sound ? "Sound: on" : "Sound: off";
  btn.setAttribute("aria-pressed", String(state.sound));
}

// ---------------------------------------------------------------- event wiring

/** Canvas-free eyedropper: uses the browser's EyeDropper where it exists. */
function setupEyedropper() {
  /** @type {any} */
  const w = window;
  if (typeof w.EyeDropper !== "function") {
    $("eyedrop-msg").hidden = false;
    $("eyedrop-msg").textContent = "Picking from the screen needs a browser with the EyeDropper API, such as Chrome or Edge.";
    return;
  }
  $("eyedrop").hidden = false;
  $("eyedrop").addEventListener("click", async () => {
    try {
      const result = await new w.EyeDropper().open();
      setCurrentHex(result.sRGBHex, "eyedrop");
      say("Picked a colour from the screen.");
    } catch (err) {
      if (/** @type {Error} */ (err).name !== "AbortError") formMsg("hex-msg", "Couldn't read that colour. Try again.", "error");
    }
  });
}

/** @param {HTMLElement} field */
function setupField(field) {
  /** @param {PointerEvent} e */
  const fromPointer = (e) => {
    const r = field.getBoundingClientRect();
    const s = clamp(((e.clientX - r.left) / r.width) * 100, 0, 100);
    const v = clamp((1 - (e.clientY - r.top) / r.height) * 100, 0, 100);
    const hex = rgbToHex(hsvToRgb({ h: Number($("hsl-h").value), s, v }));
    if (state.pendingFrame !== null) return;
    state.pendingFrame = requestAnimationFrame(() => {
      state.pendingFrame = null;
      setCurrentHex(hex, "field");
    });
  };
  let dragging = false;
  field.addEventListener("pointerdown", (/** @type {any} */ e) => {
    dragging = true;
    field.setPointerCapture(e.pointerId);
    fromPointer(e);
  });
  field.addEventListener("pointermove", (/** @type {any} */ e) => {
    if (dragging) fromPointer(e);
  });
  field.addEventListener("pointerup", () => {
    dragging = false;
  });
  field.addEventListener("keydown", (/** @type {any} */ e) => {
    const step = e.shiftKey ? 10 : 1;
    const hsv = rgbToHsv(hexToRgb(currentHex()));
    let { s, v } = hsv;
    if (e.key === "ArrowLeft") s -= step;
    else if (e.key === "ArrowRight") s += step;
    else if (e.key === "ArrowUp") v += step;
    else if (e.key === "ArrowDown") v -= step;
    else return;
    e.preventDefault();
    const hex = rgbToHex(hsvToRgb({ h: hsv.h, s: clamp(s, 0, 100), v: clamp(v, 0, 100) }));
    setCurrentHex(hex, "field");
  });
}

function setupEvents() {
  // Tabs
  const tabs = /** @type {HTMLElement[]} */ ([...document.querySelectorAll(".tab")]);
  tabs.forEach((t, i) => {
    t.addEventListener("click", () => showView(/** @type {ViewName} */ (t.dataset.view)));
    t.addEventListener("keydown", (/** @type {any} */ e) => {
      if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
      e.preventDefault();
      const next = tabs[(i + (e.key === "ArrowRight" ? 1 : tabs.length - 1)) % tabs.length];
      next.focus();
      showView(/** @type {ViewName} */ (next.dataset.view));
    });
  });
  $("theme-toggle").addEventListener("click", toggleTheme);
  $("sound-toggle").addEventListener("click", () => {
    state.sound = !state.sound;
    writeKey(kv, SOUND_KEY, state.sound ? "on" : "off");
    applySound();
    if (state.sound) chime();
  });

  // Palette
  $("harmony").addEventListener("input", (/** @type {any} */ e) => {
    const v = e.target.value;
    if (isHarmony(v)) state.harmony = v;
  });
  $("apply-harmony").addEventListener("click", () => {
    if (state.palette.swatches.length === 0) {
      say("Add a colour first, then apply a harmony to it.", "error");
      return;
    }
    const before = hexesOf(state.palette).join();
    commit(applyHarmony(state.palette, state.harmony));
    const after = hexesOf(state.palette).join();
    say(before === after ? "That harmony is already applied." : `Applied ${HARMONIES[state.harmony].label.toLowerCase()} harmony.`);
  });
  const addColour = () => {
    if (!canAdd(state.palette)) {
      say(`The palette is full at ${MAX_SWATCHES} colours. Remove one to add another.`, "error");
      return;
    }
    commit(addSwatch(state.palette, currentHex()));
    say(`Added colour ${state.palette.selected + 1}.`);
  };
  $("add-swatch").addEventListener("click", addColour);
  $("empty-add").addEventListener("click", addColour);

  $("swatches").addEventListener("click", (/** @type {any} */ e) => {
    const btn = /** @type {HTMLElement | null} */ (e.target instanceof Element ? e.target.closest("button[data-action]") : null);
    if (!btn) return;
    const li = /** @type {HTMLElement} */ (btn.closest("li"));
    const i = Number(li.dataset.index);
    const action = btn.dataset.action;
    const p = state.palette;
    if (action === "select") {
      state.palette = selectSwatch(p, i);
      renderAll();
    } else if (action === "lock") {
      commit(toggleLock(p, i));
    } else if (action === "remove") {
      commit(removeSwatch(p, i));
      say(`Removed colour ${i + 1}.`);
    } else if (action === "left" || action === "right") {
      commit(moveSwatch(p, i, action === "left" ? -1 : 1));
    }
  });

  document.querySelectorAll('input[name="vision"]').forEach((input) => {
    input.addEventListener("change", () => {
      state.vision = /** @type {VisionMode} */ (/** @type {HTMLInputElement} */ (input).value);
      renderSwatches();
    });
  });

  // Picker
  for (const id of ["hsl-h", "hsl-s", "hsl-l"]) $(id).addEventListener("input", () => onPicker("hsl"));
  for (const id of ["rgb-r", "rgb-g", "rgb-b"]) $(id).addEventListener("input", () => onPicker("rgb"));
  for (const id of ["lch-l", "lch-c", "lch-h"]) $(id).addEventListener("input", () => onPicker("lch"));
  $("hex").addEventListener("change", (/** @type {any} */ e) => {
    const n = normalizeHex(e.target.value);
    if (!n) {
      formMsg("hex-msg", "That isn't a colour. Use three or six hex digits, such as #1a7f3c.", "error");
      e.target.value = currentHex();
      return;
    }
    formMsg("hex-msg", "");
    setCurrentHex(n, "hex");
  });
  setupField($("field"));
  setupEyedropper();

  // Contrast
  // Selects fire "input" as soon as the choice changes; "change" covers the rest.
  for (const id of ["fg", "bg"]) {
    for (const type of ["input", "change"]) {
      $(id).addEventListener(type, (/** @type {any} */ e) => {
        if (id === "fg") state.fg = Number(e.target.value);
        else state.bg = Number(e.target.value);
        renderContrast();
      });
    }
  }
  $("swap").addEventListener("click", () => {
    [state.fg, state.bg] = [state.bg, state.fg];
    renderContrast();
  });
  $("pair-empty-build").addEventListener("click", () => showView("build"));
  $("export-empty-build").addEventListener("click", () => showView("build"));
  $("saved-empty-build").addEventListener("click", () => showView("build"));

  // Export
  for (const input of document.querySelectorAll('input[name="format"]')) {
    input.addEventListener("change", () => {
      state.format = /** @type {ExportFormat} */ (/** @type {HTMLInputElement} */ (input).value);
      renderExport();
    });
  }
  $("copy-export").addEventListener("click", copyExport);
  $("download-export").addEventListener("click", downloadExport);

  // Library
  $("save-form").addEventListener("submit", (/** @type {any} */ e) => {
    e.preventDefault();
    saveCurrentPalette();
  });
  $("saved").addEventListener("click", (/** @type {any} */ e) => {
    const btn = /** @type {HTMLElement | null} */ (e.target instanceof Element ? e.target.closest("button[data-action]") : null);
    if (!btn) return;
    const id = /** @type {HTMLElement} */ (btn.closest("li")).dataset.id;
    const item = state.library.find((p) => p.id === id);
    if (!item) return;
    if (btn.dataset.action === "load") {
      commit(createPalette(item.colors));
      showView("build");
      say(`Loaded "${item.name}".`);
    } else if (btn.dataset.action === "delete") {
      const next = state.library.filter((p) => p.id !== id);
      const r = writeLibrary(next);
      if (!r.ok) {
        say(r.error, "error");
        return;
      }
      state.library = next;
      renderLibraryHeader();
      say(`Deleted "${item.name}".`);
    }
  });

  // Keep the picker in step when the window regains focus after a change elsewhere.
  window.addEventListener("storage", (/** @type {any} */ e) => {
    if (e.key === WORKING_KEY) {
      loadWorking();
      renderAll();
    }
  });
}

/** @param {"hsl" | "rgb" | "lch"} space */
function onPicker(space) {
  let hex = null;
  if (space === "hsl") {
    hex = hslToHex({ h: Number($("hsl-h").value), s: Number($("hsl-s").value), l: Number($("hsl-l").value) });
  } else if (space === "rgb") {
    hex = rgbToHex({ r: Number($("rgb-r").value), g: Number($("rgb-g").value), b: Number($("rgb-b").value) });
  } else {
    hex = oklchToHex({
      l: Number($("lch-l").value) / 100,
      c: Number($("lch-c").value) / 100,
      h: Number($("lch-h").value),
    });
  }
  setCurrentHex(hex, space);
}

/** @returns {string} */
function currentExportText() {
  return exportText(state.format, { name: "Current palette", hexes: hexesOf(state.palette) });
}

async function copyExport() {
  const text = currentExportText();
  try {
    await navigator.clipboard.writeText(text);
    say("Copied to the clipboard.");
  } catch {
    // Clipboard access is blocked in some contexts: select the text so Ctrl+C works.
    const pre = $("export-out");
    const range = document.createRange();
    range.selectNodeContents(pre);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    say("Couldn't use the clipboard here. The text is selected, so press Ctrl+C.", "error");
  }
}

function downloadExport() {
  const fmt = EXPORT_FORMATS.find((f) => f.id === state.format) ?? EXPORT_FORMATS[0];
  const blob = new Blob([currentExportText()], { type: `${fmt.type};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fmt.file;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  say(`Downloaded ${fmt.file}.`);
}

function saveCurrentPalette() {
  if (state.palette.swatches.length === 0) {
    formMsg("save-msg", "Add a colour in Build before saving.", "error");
    return;
  }
  const input = /** @type {HTMLInputElement} */ ($("save-name"));
  const name = input.value.trim().slice(0, 40) || `Palette ${state.library.length + 1}`;
  const entry = {
    id: makeId(Date.now(), Math.random),
    name,
    colors: hexesOf(state.palette),
    savedAt: new Date().toISOString(),
  };
  const next = [entry, ...state.library];
  const r = writeLibrary(next);
  if (!r.ok) {
    formMsg("save-msg", r.error, "error");
    return;
  }
  state.library = next;
  input.value = "";
  formMsg("save-msg", `Saved "${name}" on this device.`, "ok");
  const btn = $("save-btn");
  btn.classList.add("saved");
  setTimeout(() => btn.classList.remove("saved"), 1400);
  const rect = btn.getBoundingClientRect();
  burst($("fx"), { x: rect.left + rect.width / 2, y: rect.top, count: 34, colors: [...themePrimaries(), ...state.library[0].colors] });
  if (state.sound) chime();
  renderLibraryHeader();
}

// ---------------------------------------------------------------- start

function start() {
  state.sound = readKey(kv, SOUND_KEY) === "on";
  applySound();
  applyTheme(isDarkNow());
  loadWorking();
  loadLibrary();
  $("version").textContent = VERSION;
  $("harmony").replaceChildren(
    ...Object.entries(HARMONIES).map(([id, h]) => {
      const o = document.createElement("option");
      o.value = id;
      o.textContent = h.label;
      return o;
    }),
  );
  $("harmony").value = state.harmony;
  setupEvents();
  renderAll();
  if (state.palette.swatches.length === 0) say("Your palette is empty. Add a colour to begin.");
  systemThemeListener();
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("sw.js").catch(() => {
      say("Offline use isn't available in this browser.", "error");
    });
  }
}

function systemThemeListener() {
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (readKey(kv, THEME_KEY) === null) applyTheme(systemPrefersDark());
  });
}

try {
  start();
} catch (err) {
  console.error(err);
  const s = document.getElementById("status");
  if (s) {
    s.textContent = "Hueforge couldn't start. Reload the page. If it keeps happening, clear this site's stored data.";
    s.className = "status error";
  }
}
