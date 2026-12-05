/* Hueforge · © 2026 Silverlight DevTech. All rights reserved. */
import test from "node:test";
import assert from "node:assert/strict";
import {
  makeId,
  MAX_NAME_LENGTH,
  parseLibrary,
  parseWorking,
  readKey,
  SCHEMA_VERSION,
  serializeLibrary,
  serializeWorking,
  writeKey,
} from "../../src/core/storage.js";

/** @returns {import("../../src/core/storage.js").KeyValue & { map: Map<string, string> }} */
function memory() {
  const map = new Map();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v) };
}

const ENTRY = { id: "a1", name: "Sunset", colors: ["#ff8800", "#220044"], savedAt: "2026-12-04T10:00:00.000Z" };

test("nothing stored yet is an empty library", () => {
  assert.deepEqual(parseLibrary(null), { palettes: [], status: "empty" });
  assert.deepEqual(parseLibrary("   "), { palettes: [], status: "empty" });
});

test("a version 1 library round trips", () => {
  const text = serializeLibrary([ENTRY]);
  assert.equal(JSON.parse(text).version, SCHEMA_VERSION);
  assert.deepEqual(parseLibrary(text), { palettes: [ENTRY], status: "ok" });
});

test("the unversioned list from before versioning is migrated", () => {
  const legacy = JSON.stringify([{ id: "old", name: "Old one", colors: ["#ABC"] }]);
  const lib = parseLibrary(legacy);
  assert.equal(lib.status, "ok");
  assert.deepEqual(lib.palettes, [{ id: "old", name: "Old one", colors: ["#aabbcc"], savedAt: "" }]);
});

test("damaged JSON is recovered as an empty library instead of throwing", () => {
  assert.deepEqual(parseLibrary("{not json"), { palettes: [], status: "recovered" });
  assert.deepEqual(parseLibrary('{"version":"x"}'), { palettes: [], status: "recovered" });
});

test("a library from a newer version is reported and not read", () => {
  const future = JSON.stringify({ version: SCHEMA_VERSION + 1, palettes: [ENTRY] });
  assert.deepEqual(parseLibrary(future), { palettes: [], status: "newer" });
});

test("malformed entries are dropped one by one, keeping the good ones", () => {
  const text = JSON.stringify({
    version: 1,
    palettes: [
      ENTRY,
      { id: "", name: "no id", colors: ["#000000"] },
      { id: "b", name: "bad colour", colors: ["#zzzzzz"] },
      { id: "c", name: "no colours", colors: [] },
      "junk",
      null,
    ],
  });
  const lib = parseLibrary(text);
  assert.deepEqual(lib.palettes.map((p) => p.id), ["a1"]);
});

test("long names are cut to the maximum length, and a blank name becomes Untitled", () => {
  const long = "x".repeat(100);
  const lib = parseLibrary(JSON.stringify({ version: 1, palettes: [{ id: "n", name: long, colors: ["#000000"] }, { id: "m", name: "", colors: ["#000000"] }] }));
  assert.equal(lib.palettes[0].name.length, MAX_NAME_LENGTH);
  assert.equal(lib.palettes[1].name, "Untitled");
});

test("working palette round trips and tolerates bad data", () => {
  const p = { swatches: [{ hex: "#112233", locked: true }, { hex: "#445566", locked: false }], selected: 1 };
  assert.deepEqual(parseWorking(serializeWorking(p)), p);
  assert.equal(parseWorking(null), null);
  assert.equal(parseWorking("oops"), null);
  assert.equal(parseWorking(JSON.stringify({ version: 9, swatches: [] })), null);
  const partial = parseWorking(JSON.stringify({ version: 1, swatches: [{ hex: "#abc" }, { hex: "nope" }] }));
  assert.deepEqual(partial, { swatches: [{ hex: "#aabbcc", locked: false }], selected: 0 });
});

test("a blocked storage reads as empty and a full storage gives a friendly message", () => {
  const blocked = {
    getItem() {
      throw new Error("SecurityError");
    },
    setItem() {},
  };
  assert.equal(readKey(blocked, "k"), null);

  const full = {
    getItem: () => null,
    setItem() {
      const err = new Error("full");
      err.name = "QuotaExceededError";
      throw err;
    },
  };
  const r = writeKey(full, "k", "v");
  assert.equal(r.ok, false);
  assert.match(/** @type {{error: string}} */ (r).error, /storage is full/);

  const denied = { getItem: () => null, setItem() { throw new Error("denied"); } };
  const second = writeKey(denied, "k", "v");
  assert.equal(second.ok, false);
  assert.match(/** @type {{error: string}} */ (second).error, /won't keep data/);
});

test("writeKey stores the value when the storage works", () => {
  const kv = memory();
  assert.deepEqual(writeKey(kv, "k", "v"), { ok: true });
  assert.equal(readKey(kv, "k"), "v");
});

test("makeId is stable for a given clock and random source, and differs otherwise", () => {
  assert.equal(makeId(1000, () => 0.5), makeId(1000, () => 0.5));
  assert.notEqual(makeId(1000, () => 0.5), makeId(1001, () => 0.5));
  assert.match(makeId(1000, () => 0.5), /^[0-9a-z]+-[0-9a-z]+$/);
});
