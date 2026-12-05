/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
// Browser test driver, Node built-ins only. It talks to Chrome or Edge over the
// DevTools Protocol, and sends real pointer and keyboard events, so the tests
// use the app the way a person does.

/** @param {number} ms */
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Keys the tests use, as DevTools key event descriptions. */
const KEYS = {
  Enter: { key: "Enter", code: "Enter", vk: 13, text: "\r" },
  Tab: { key: "Tab", code: "Tab", vk: 9 },
  Shift: { key: "Shift", code: "ShiftLeft", vk: 16 },
  Escape: { key: "Escape", code: "Escape", vk: 27 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", vk: 37 },
  ArrowUp: { key: "ArrowUp", code: "ArrowUp", vk: 38 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", vk: 39 },
  ArrowDown: { key: "ArrowDown", code: "ArrowDown", vk: 40 },
  Space: { key: " ", code: "Space", vk: 32, text: " " },
};

/** Minimal DevTools client over one WebSocket. */
export class Cdp {
  /** @param {string} wsUrl */
  static async connect(wsUrl) {
    const ws = new WebSocket(wsUrl);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", () => reject(new Error("could not open the DevTools socket")), { once: true });
    });
    return new Cdp(ws);
  }

  /** @param {WebSocket} ws */
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    /** @type {Map<number, { resolve: (v: any) => void, reject: (e: Error) => void }>} */
    this.pending = new Map();
    /** @type {((msg: any) => void)[]} */
    this.listeners = [];
    ws.addEventListener("message", (e) => {
      const msg = JSON.parse(String(e.data));
      if (msg.id && this.pending.has(msg.id)) {
        const p = /** @type {{ resolve: (v: any) => void, reject: (e: Error) => void }} */ (this.pending.get(msg.id));
        this.pending.delete(msg.id);
        if (msg.error) p.reject(new Error(msg.error.message));
        else p.resolve(msg.result);
      } else {
        for (const l of this.listeners) l(msg);
      }
    });
  }

  /** @param {string} method @param {object} [params] @returns {Promise<any>} */
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }

  close() {
    this.ws.close();
  }
}

/** One page under test, with helpers that act like a person. */
export class Page {
  /** @param {Cdp} cdp */
  constructor(cdp) {
    this.cdp = cdp;
  }

  /** @param {string} expression @returns {Promise<any>} */
  async eval(expression) {
    const r = await this.cdp.send("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
    return r.result.value;
  }

  /**
   * Waits until an expression is truthy.
   * @param {string} expression
   * @param {string} what for the error message
   * @param {number} [timeout]
   */
  async waitFor(expression, what, timeout = 8000) {
    const deadline = Date.now() + timeout;
    while (true) {
      const ok = await this.eval(expression).catch(() => false);
      if (ok) return;
      if (Date.now() > deadline) throw new Error(`timed out waiting for ${what}`);
      await sleep(50);
    }
  }

  /**
   * Waits for the entrance animations to finish. Looping animations (the drifting
   * background, the loading shimmer) never finish, so they are left out. Layout
   * measured mid-animation is scaled, which is not what a person touches.
   */
  async settle() {
    await this.waitFor(
      `document.getAnimations().every((a) => a.playState === "finished" || a.effect?.getComputedTiming().iterations === Infinity)`,
      "the entrance animations to finish",
      6000,
    );
  }

  /** @param {string} url */
  async goto(url) {
    await this.cdp.send("Page.navigate", { url });
    await this.waitLoaded(url);
  }

  /** @param {string} url */
  async waitLoaded(url) {
    const target = url.split("#")[0];
    await this.waitFor(`document.readyState === "complete" && location.href.split("#")[0] === ${JSON.stringify(target)}`, `${target} to load`);
  }

  /**
   * Reloads the way the browser's reload button does. A hard reload would skip
   * the service worker, which is not what these tests check.
   */
  async reload() {
    const url = await this.eval("location.href");
    await this.cdp.send("Page.reload", { ignoreCache: false });
    await sleep(150);
    await this.waitLoaded(url);
  }

  /** @param {string} selector */
  async center(selector) {
    // A view transition overlays the page and takes the pointer until it ends.
    await this.waitFor("!document.activeViewTransition", "the view change to finish");
    await this.eval(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) throw new Error("no element ${selector.replace(/"/g, "'")}"); el.scrollIntoView({ block: "center", inline: "nearest" }); })()`);
    const rect = await this.eval(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height }; })()`);
    return rect;
  }

  /**
   * Clicks an element with a real mouse press and release at its centre.
   * @param {string} selector
   */
  async click(selector) {
    const { x, y } = await this.center(selector);
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y });
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await this.cdp.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    await sleep(30);
  }

  /**
   * Presses and releases a key.
   * @param {keyof typeof KEYS} name
   * @param {{ ctrl?: boolean }} [opts]
   */
  async press(name, opts = {}) {
    const k = KEYS[name];
    const modifiers = opts.ctrl ? 2 : 0;
    // Keys with text (Enter, Space) need a full keyDown, which also sends the
    // character; without it, Enter never commits a text field.
    const down = "text" in k ? "keyDown" : "rawKeyDown";
    await this.cdp.send("Input.dispatchKeyEvent", { type: down, modifiers, ...k });
    await this.cdp.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, ...k });
    await sleep(30);
  }

  /**
   * Focuses an element with a real click, then replaces its text by typing.
   * @param {string} selector
   * @param {string} text
   */
  async type(selector, text) {
    await this.click(selector);
    // Select the old text, so the new text replaces it. Ctrl+A does not reliably
    // select inside a text field when the key is sent this way.
    await this.eval(`document.querySelector(${JSON.stringify(selector)}).select()`);
    await this.cdp.send("Input.insertText", { text });
    await sleep(30);
  }

  /** @param {string} selector */
  async focus(selector) {
    await this.eval(`document.querySelector(${JSON.stringify(selector)}).focus()`);
  }

  /** @param {string} selector */
  async count(selector) {
    return this.eval(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  }

  /** @param {string} selector */
  async text(selector) {
    return this.eval(`(document.querySelector(${JSON.stringify(selector)}) || {}).textContent ?? null`);
  }
}
