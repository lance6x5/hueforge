/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Export formats for a palette. Each function takes lower-case hex strings and
// returns the text to show, copy or download.

/** @typedef {"css" | "tailwind" | "sass" | "json"} ExportFormat */

/** @type {{ id: ExportFormat, label: string, file: string, type: string }[]} */
export const EXPORT_FORMATS = [
  { id: "css", label: "CSS custom properties", file: "hueforge-palette.css", type: "text/css" },
  { id: "tailwind", label: "Tailwind JSON", file: "hueforge-tailwind.json", type: "application/json" },
  { id: "sass", label: "Sass variables", file: "hueforge-palette.scss", type: "text/plain" },
  { id: "json", label: "Plain JSON", file: "hueforge-palette.json", type: "application/json" },
];

/**
 * Names are "color-1", "color-2", ... so every format refers to a colour the same way.
 * @param {number} i
 */
export function colorName(i) {
  return `color-${i + 1}`;
}

/**
 * @param {string[]} hexes
 * @returns {string}
 */
export function toCssVariables(hexes) {
  const lines = hexes.map((hex, i) => `  --${colorName(i)}: ${hex};`);
  return [":root {", ...lines, "}", ""].join("\n");
}

/**
 * A Tailwind config fragment: `theme.extend.colors`, so the colours can be used as
 * `bg-color-1`, `text-color-2` and so on.
 * @param {string[]} hexes
 * @returns {string}
 */
export function toTailwind(hexes) {
  /** @type {Record<string, string>} */
  const colors = {};
  hexes.forEach((hex, i) => {
    colors[colorName(i)] = hex;
  });
  return JSON.stringify({ theme: { extend: { colors } } }, null, 2) + "\n";
}

/**
 * @param {string[]} hexes
 * @returns {string}
 */
export function toSass(hexes) {
  return hexes.map((hex, i) => `$${colorName(i)}: ${hex};`).join("\n") + "\n";
}

/**
 * @param {string} name
 * @param {string[]} hexes
 * @returns {string}
 */
export function toPlainJson(name, hexes) {
  return JSON.stringify({ name, colors: hexes }, null, 2) + "\n";
}

/**
 * @param {ExportFormat} format
 * @param {{ name: string, hexes: string[] }} palette
 * @returns {string}
 */
export function exportText(format, palette) {
  switch (format) {
    case "css":
      return toCssVariables(palette.hexes);
    case "tailwind":
      return toTailwind(palette.hexes);
    case "sass":
      return toSass(palette.hexes);
    case "json":
      return toPlainJson(palette.name, palette.hexes);
  }
}
