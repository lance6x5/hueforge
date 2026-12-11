/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// @ts-check
// Motion helpers: count-up numbers, celebration bursts, a soft chime, and the
// reduced-motion check. Each one does its job instantly when motion is reduced.

/** @returns {boolean} */
export function motionReduced() {
  return typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** @type {WeakMap<Element, number>} */
const running = new WeakMap();

/**
 * Animates a number from its shown value to a new one. Stops any count still
 * running on the same element. With reduced motion the final text is shown at once.
 * @param {HTMLElement} el
 * @param {number} to
 * @param {(v: number) => string} format
 * @param {{ from?: number, duration?: number }} [opts]
 */
export function countTo(el, to, format, opts = {}) {
  const prev = running.get(el);
  if (prev !== undefined) cancelAnimationFrame(prev);
  const fromValue = opts.from ?? (Number.parseFloat(el.dataset.value ?? "") || 0);
  el.dataset.value = String(to);
  if (motionReduced() || fromValue === to) {
    el.textContent = format(to);
    running.delete(el);
    return;
  }
  const duration = opts.duration ?? 520;
  const start = performance.now();
  /** @param {number} now */
  const step = (now) => {
    const t = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - t, 3);
    el.textContent = format(fromValue + (to - fromValue) * eased);
    if (t < 1) {
      running.set(el, requestAnimationFrame(step));
    } else {
      el.textContent = format(to);
      running.delete(el);
    }
  };
  running.set(el, requestAnimationFrame(step));
}

/**
 * Restarts a CSS class animation on an element (for a small "tick").
 * @param {HTMLElement} el
 * @param {string} cls
 */
export function retrigger(el, cls) {
  if (motionReduced()) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// Fallback only: callers pass the theme's own red, yellow and blue.
const SPARK_COLORS = ["#c8231a", "#f2b705", "#1d4f9c", "#121212"];
const SPARK_SHAPES = ["circle", "square", "triangle"];

/**
 * A short burst of coloured circles, squares and triangles from a point on screen. Removed when done.
 * @param {HTMLElement} layer
 * @param {{ x?: number, y?: number, count?: number, colors?: string[] }} [opts]
 */
export function burst(layer, opts = {}) {
  if (motionReduced()) return;
  const x = opts.x ?? window.innerWidth / 2;
  const y = opts.y ?? window.innerHeight / 3;
  const count = opts.count ?? 28;
  const colors = opts.colors?.length ? opts.colors : SPARK_COLORS;
  for (let i = 0; i < count; i++) {
    const s = document.createElement("span");
    s.className = `spark ${SPARK_SHAPES[i % SPARK_SHAPES.length]}`;
    const angle = (Math.PI * 2 * i) / count + Math.random() * 0.3;
    const dist = 90 + Math.random() * 140;
    s.style.setProperty("--x", `${x}px`);
    s.style.setProperty("--y", `${y}px`);
    s.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    s.style.setProperty("--dy", `${Math.sin(angle) * dist + 60}px`);
    s.style.setProperty("--rot", `${Math.round(Math.random() * 540 - 270)}deg`);
    s.style.setProperty("--c", colors[i % colors.length]);
    layer.appendChild(s);
    s.addEventListener("animationend", () => s.remove(), { once: true });
  }
}

/** @type {AudioContext | null} */
let audio = null;

/**
 * A soft two-note chime made with the Web Audio API. Nothing is loaded, so it
 * works offline. Only called from a user gesture, so browsers allow it.
 */
export function chime() {
  /** @type {any} */
  const w = window;
  const AC = w.AudioContext || w.webkitAudioContext;
  if (!AC) return;
  try {
    audio ??= new AC();
    const ctx = /** @type {AudioContext} */ (audio);
    if (ctx.state === "suspended") ctx.resume();
    const t0 = ctx.currentTime;
    for (const [freq, delay] of /** @type {[number, number][]} */ ([[880, 0], [1318.5, 0.11]])) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t0 + delay);
      gain.gain.exponentialRampToValueAtTime(0.16, t0 + delay + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + delay + 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t0 + delay);
      osc.stop(t0 + delay + 1);
    }
  } catch {
    // Sound is a nicety; a failure here must not break the app.
  }
}
