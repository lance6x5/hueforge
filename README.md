<!-- Hueforge · © 2026 Silverlight DevTech. All rights reserved. -->
# Hueforge

Colour palettes and contrast, on your device.

Use it online: https://lance6x5.github.io/hueforge/

## What it does

- **Build**: add, remove, reorder and lock colours. Apply a harmony (complementary, analogous, triadic, split-complementary or tetradic) to the selected colour. The hue wheel shows where each colour sits.
- **Pick**: a saturation and brightness field, sliders for HSL, RGB and OKLCH, and a HEX box. On browsers with the EyeDropper API (Chrome, Edge), "Pick from screen" reads a colour from anywhere on your screen.
- **Contrast**: the WCAG 2.2 contrast ratio for any two colours, with AA and AAA pass marks for normal and large text and the 3:1 mark for UI parts. The APCA lightness contrast (Lc) is shown beside it, and a sample shows the text on the colour. A grid shows every pair in the palette.
- **Colour vision**: preview the palette as seen with protanopia, deuteranopia or tritanopia (Machado et al., 2009).
- **Export**: CSS custom properties, Tailwind-style JSON, Sass variables and plain JSON. Copy the text, or download it.
- **Library**: save palettes in this browser's local storage. Nothing is uploaded.

Light and dark themes follow your system setting. The toggle in the top bar overrides it and is remembered. The sound toggle (off by default) turns on a soft chime for celebrations.

## Run it

Needs Node.js 22 or later, or nothing at all on Windows (see below).

```
node scripts/serve.mjs --open        http://localhost:5245/
```

On Windows, double-click `start.cmd`. Without Node.js it uses the PowerShell server built into Windows. On a Mac, double-click `start.command`.

Once a page has loaded, the app keeps working offline: the service worker caches the app shell.

## Test

```
node --test "tests/unit/**/*.test.js"   unit tests (colour maths, contrast, harmonies, vision, state, export, storage)
node scripts/typecheck.mjs              type check of src/ and tests/ (needs VS Code's bundled TypeScript)
node scripts/test-browser.mjs           headless browser tests at / and at /hueforge/ (needs Chrome or Edge)
```

The browser tests fail on any 404, any console error and any request to another origin.

## Project layout

- `index.html`, `src/styles.css`: the page and its Bauhaus theme (light and dark).
- `fonts/`: the Outfit typeface (SIL Open Font License; see THIRD-PARTY-NOTICES.md).
- `src/core/`: pure logic (colour, contrast, harmony, vision, palette state, export, storage). No DOM.
- `src/main.js`, `src/ui/fx.js`: wiring, rendering and motion.
- `sw.js`, `manifest.webmanifest`: offline use and install.
- `tests/unit/`, `tests/browser/`: the tests.
- `scripts/`: the local server, the type check and the browser test runner.

## Rules this project keeps

- No npm packages, no build step, no CDN. Plain ES modules with JSDoc types.
- No network requests at runtime. Everything stays on the device.
- Animations stop for people who ask for reduced motion, and every value still shows.
