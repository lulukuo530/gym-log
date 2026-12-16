// Run: node --test tests/
import { test } from "node:test";
import assert from "node:assert/strict";
import { parseEntry, groupSets, chipText, topSet } from "../js/parse.js";
import { SEED } from "../js/seed.js";

const chips = src => groupSets(parseEntry(src).sets).map(chipText);

test("weight list × rep list", () => {
  assert.deepEqual(chips("80/90/95 × 5/5/3"), ["80 KG × 5", "90 KG × 5", "95 KG × 3"]);
  assert.deepEqual(chips("80 / 90 / 95 KG\n3 組 × 5 / 5 / 3"), ["80 KG × 5", "90 KG × 5", "95 KG × 3"]);
});

test("sets × reps with @weight", () => {
  assert.deepEqual(chips("3x12 @15"), ["15 KG × 12（3 組）"]);
  assert.deepEqual(chips("3*12@15kg"), ["15 KG × 12（3 組）"]);
});

test("weight on its own line applies to the next line", () => {
  assert.deepEqual(chips("15 KG\n3 × 12"), ["15 KG × 12（3 組）"]);
  assert.deepEqual(chips("12 / 20 KG\n2 × 20"), ["12 KG × 20", "20 KG × 20"]);
});

test("big unitless number × reps is weight × reps", () => {
  assert.deepEqual(chips("50 × 8"), ["50 KG × 8"]);
  assert.deepEqual(chips("3 × 8"), ["8 下（3 組）"]);
});

test("bands, levels, time, Air, pounds", () => {
  assert.deepEqual(chips("黃 / 橘 / 橘 + 藍綠\n3 × 6"), ["黃彈力帶 × 6", "橘彈力帶 × 6", "橘+藍綠彈力帶 × 6"]);
  assert.deepEqual(chips("9 格\n3 × 12"), ["9 格 × 12（3 組）"]);
  assert.deepEqual(chips("4 組 × 40 秒"), ["40 秒（4 組）"]);
  assert.deepEqual(chips("3 分鐘"), ["3 分鐘"]);
  assert.deepEqual(chips("Air\n3 × 10"), ["Air × 10（3 組）"]);
  assert.deepEqual(chips("20 + 30 LB\n3 組"), ["20+30 LB（3 組）"]);
});

test("reps with a plus and tags/notes are kept", () => {
  const r = parseEntry("SSB Air 1 × 8\n50 KG 3 組 × 5 / 5 / 5+3\n箱上 6 格");
  assert.deepEqual(groupSets(r.sets).map(chipText), ["SSB Air × 8", "50 KG × 5（2 組）", "50 KG × 5+3"]);
  assert.deepEqual(r.notes, ["箱上 6 格"]);
  assert.deepEqual(parseEntry("3 分鐘\n50→60 RPM").notes, ["50→60 RPM"]);
});

test("top set converts pounds", () => {
  assert.equal(topSet(parseEntry("80/90/95 KG × 5/5/3").sets).w, 95);
  assert.equal(topSet(parseEntry("Air 3 × 10").sets), null);
});

test("every seed entry produces at least one set", () => {
  for (const s of SEED) for (const [ex, src] of s.items) {
    const r = parseEntry(src);
    assert.ok(r.sets.length > 0, `${s.date} ${ex}: ${src}`);
  }
});

test("print seed (visual check)", () => {
  for (const s of SEED) for (const [ex, src] of s.items) {
    const r = parseEntry(src);
    console.log(s.date, ex.padEnd(10), "|", groupSets(r.sets).map(chipText).join(" · "), r.notes.length ? "  📝 " + r.notes.join(" / ") : "");
  }
});
