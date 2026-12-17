import { test } from "node:test";
import assert from "node:assert/strict";
import { parsePaste, matchExercise, splitLine } from "../js/match.js";
import { BUILTIN } from "../js/library.js";

const EX = Object.fromEntries(Object.entries(BUILTIN).map(([id, m]) => [id, { id, ...m }]));
const PASTE = `12/15
Air Bike Warm Up 3min. 55→65RPM 不太行
弓步胸椎旋轉 S1R8
6→4 前爬 S2R6
髖飛機 S2R8
髖屈肌等長 Bench 30sec. + 髖屈OHP S2R8
暫停DL 50KG S1R5
DL 六角槓 80KG S1R3；100KG S3R2/3/0
Smith RDL + Bent Row Air S3R12
L-P Down 寬 60/55KG S3R10/12/12
揹槓登階 Air S3R6`;

test("split name from sets", () => {
  assert.deepEqual(splitLine("DL 六角槓 80KG S1R3"), { name: "DL 六角槓", src: "80KG S1R3" });
  assert.deepEqual(splitLine("Air Bike Warm Up 3min."), { name: "Air Bike Warm Up", src: "3min." });
  assert.deepEqual(splitLine("Smith RDL + Bent Row Air S3R12"), { name: "Smith RDL + Bent Row", src: "Air S3R12" });
  assert.deepEqual(splitLine("Chin Up 橘+藍綠 S3R8"), { name: "Chin Up", src: "橘+藍綠 S3R8" });
  assert.deepEqual(splitLine("90-90 Hip Switch 起身 2×10"), { name: "90-90 Hip Switch 起身", src: "2×10" });
  assert.deepEqual(splitLine("Dead Bug"), { name: "Dead Bug", src: "" });
});

test("whole paste: date and every move matched", () => {
  const r = parsePaste(PASTE, 2026);
  assert.equal(r.date, "2026-12-15");
  const got = r.entries.map(e => { const m = matchExercise(e.raw, EX); return m.v ? `${m.id}#${m.v}` : m.id; });
  assert.deepEqual(got, ["bike", "lunge", "crawl", "hipair", "hipflexohp", "deadlift#pause", "deadlift#hex", "smithrdlrow", "pulldown#wide", "stepup2#bar"]);
});

test("continuation lines join the move above", () => {
  const r = parsePaste("六角槓硬舉 80KG S1R3\n100KG S3R2/3/0", 2026);
  assert.equal(r.entries.length, 1);
  assert.equal(r.entries[0].src, "80KG S1R3\n100KG S3R2/3/0");
});

test("unknown move is reported, learned names win", () => {
  assert.equal(matchExercise("土耳其起立", EX).status, "none");
  assert.deepEqual(matchExercise("土耳其起立", EX, { "土耳其起立": "dead" }), { id: "dead", v: null, status: "sure" });
  assert.deepEqual(matchExercise("哥本", EX, { "哥本": "copenhagen#kick" }), { id: "copenhagen", v: "kick", status: "sure" });
});

test("variants", () => {
  assert.deepEqual(matchExercise("L-P Down 窄", EX), { id: "pulldown", v: "narrow", status: "sure" });
  assert.deepEqual(matchExercise("L-P Down", EX), { id: "pulldown", v: null, status: "sure" });
  assert.equal(matchExercise("哥本哈根 摸斜對角", EX).v, "touch");
  assert.equal(matchExercise("Copenhagen Plank", EX).id, "copenhagen");
  assert.equal(matchExercise("Swing 單手", EX).v, "one");
  assert.equal(matchExercise("90-90 Hip Switch 起身", EX).v, "stand");
  assert.equal(matchExercise("Side SQ + Front Raise", EX).v, "raise");
  assert.equal(matchExercise("BS", EX).id, "bs");
  assert.deepEqual(matchExercise("登階", EX), { id: "stepup2", v: null, status: "sure" });
  assert.deepEqual(matchExercise("硬舉", EX), { id: "deadlift", v: null, status: "sure" });
  assert.equal(matchExercise("六角槓硬舉", EX).v, "hex");
  assert.deepEqual(matchExercise("單手啞鈴划船", EX), { id: "rows", v: "db", status: "sure" });
  assert.equal(matchExercise("C-T Row 窄距", EX).v, "ct");
  assert.equal(matchExercise("Bent Row BB", EX).v, "bb");
  assert.equal(matchExercise("Push Up Plus", EX).v, "plus");
  assert.equal(matchExercise("肩胛 Push Up", EX).v, "scap");
  assert.deepEqual(matchExercise("伏地挺身", EX), { id: "pushup", v: null, status: "sure" });
});
