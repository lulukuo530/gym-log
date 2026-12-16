// Quick-entry parser: turns what you'd scribble in a notebook into structured sets.
//
//   80/90/95 KG × 5/5/3     → 80×5, 90×5, 95×3
//   3 × 12 @ 15             → 3 sets of 15 KG × 12
//   橘 + 藍綠 3 × 8          → 3 sets, band-assisted, 8 reps
//   9 格 3 × 12             → 3 sets at rack level 9
//   4 組 × 40 秒            → 4 sets of 40 s
//   100KG S3R2/3/0          → coach shorthand: 3 sets, 2/3/0 reps
//
// One line = one group of sets. A line that only has a load (weight / band / level / Air)
// applies to the next line. A line with nothing recognisable is kept as a note.
//
// A set is {w,wt,u, r,rt, s, band, lvl, air, tag}; only present keys are stored.

const BANDS = ["藍綠","黃","橘","綠","紅","藍","黑","紫","灰","粉","白"];
const NUM = String.raw`\d+(?:\.\d+)?`;
const WITEM = String.raw`${NUM}(?:\s*\+\s*${NUM})*`;
const WLIST = String.raw`${WITEM}(?:\s*\/\s*${WITEM})*`;
const UNIT = String.raw`(kg|lbs?|公斤|磅)`;
const RITEM = String.raw`\d+(?:\s*\+\s*\d+)*`;
const RLIST = String.raw`${RITEM}(?:\s*\/\s*${RITEM})*`;
const TUNIT = String.raw`(秒|sec\b|s\b|分鐘|分|min\b)?`;
const BAND = `(?:${BANDS.join("|")})`;
const BGROUP = String.raw`${BAND}(?:\s*\+\s*${BAND})*`;

const RE = {
  wUnit: new RegExp(String.raw`(${WLIST})\s*${UNIT}`, "i"),
  wAt: new RegExp(String.raw`@\s*(${WLIST})\s*${UNIT}?`, "i"),
  wxr: new RegExp(String.raw`(${WITEM}(?:\s*\/\s*${WITEM})+)\s*×\s*(${RLIST})`),
  sxr: new RegExp(String.raw`(\d+)\s*(組)?\s*×\s*(${RLIST})\s*${TUNIT}`, "i"),
  xr: new RegExp(String.raw`×\s*(${RLIST})\s*${TUNIT}`, "i"),
  sets: /(\d+)\s*組/,
  sec: /(\d+(?:\.\d+)?)\s*(秒|sec\b|s\b)/i,
  min: /(\d+(?:\.\d+)?)\s*(分鐘|分|min\b)/i,
  lvl: /(\d+)\s*格/,
  band: new RegExp(String.raw`(${BGROUP}(?:\s*\/\s*${BGROUP})*)\s*色?\s*(?:彈力帶|彈力繩)?`),
  air: /\bair\b|空槓|徒手/i,
};

const sum = s => s.split("+").reduce((a, b) => a + parseFloat(b), 0);
const listOf = (txt, f) => txt.split("/").map(x => x.replace(/\s+/g, "")).filter(Boolean).map(f);
const wItem = x => x.includes("+") ? { v: round(sum(x)), t: x } : { v: parseFloat(x) };
const rItem = x => x.includes("+") ? { v: sum(x), t: x } : { v: parseInt(x, 10) };
const round = v => Math.round(v * 100) / 100;
const unitOf = u => !u ? "kg" : /^(lb|lbs|磅)$/i.test(u) ? "lb" : "kg";
const timeMult = u => u && /^(分鐘|分|min)$/i.test(u) ? 60 : 1;

function normalize(line) {
  return line.normalize("NFKC")
    .replace(/([\d組])\s*[xX*✕✖]\s*(?=\d)/g, "$1×")
    // Coach shorthand: S3R12 = 3 sets × 12 reps
    .replace(/(^|[^A-Za-z])S\s*(\d+)\s*R\s*(?=\d)/gi, "$1$2組×")
    .replace(/\s+/g, " ").trim();
}

export function parseLine(raw) {
  let s = normalize(raw);
  const L = { S: null, W: [], u: null, R: [], rsec: 0, T: null, lvl: null, B: [], air: false, tag: "" };
  const take = (re, fn) => { const m = s.match(re); if (m) { s = s.slice(0, m.index) + " " + s.slice(m.index + m[0].length); fn(m); return true; } return false; };

  take(RE.wAt, m => { L.W = listOf(m[1], wItem); L.u = unitOf(m[2]); }) ||
    take(RE.wUnit, m => { L.W = listOf(m[1], wItem); L.u = unitOf(m[2]); });
  if (!L.W.length) take(RE.wxr, m => { L.W = listOf(m[1], wItem); L.u = "kg"; L.R = listOf(m[2], rItem); });
  if (!L.R.length) {
    take(RE.sxr, m => {
      L.S = parseInt(m[1], 10); L.R = listOf(m[3], rItem);
      if (m[4]) L.rsec = timeMult(m[4]);
      // "50 × 8" with no 組 and no unit elsewhere: a big first number is a weight, not a set count.
      if (!m[2] && !L.W.length && L.S >= 15) { L.W = [{ v: L.S }]; L.u = "kg"; L.S = null; }
    }) ||
      take(RE.xr, m => { L.R = listOf(m[1], rItem); if (m[2]) L.rsec = timeMult(m[2]); }) ||
      take(RE.sets, m => { L.S = parseInt(m[1], 10); });
  }
  take(RE.min, m => { L.T = Math.round(parseFloat(m[1]) * 60); }) || take(RE.sec, m => { L.T = Math.round(parseFloat(m[1])); });
  take(RE.lvl, m => { L.lvl = parseInt(m[1], 10); });
  take(RE.band, m => { L.B = listOf(m[1], x => x); });
  take(RE.air, () => { L.air = true; });
  L.tag = s.replace(/[·・,，、:：()（）.。]/g, " ").replace(/\s+/g, " ").trim().replace(/^[+＋\s]+|[+＋\s]+$/g, "");
  return L;
}

const hasSetInfo = L => L.S != null || L.R.length > 0 || L.T != null;
const hasLoad = L => L.W.length > 0 || L.B.length > 0 || L.lvl != null || L.air;

function expand(L) {
  const n = L.S ?? Math.max(L.W.length, L.R.length, L.B.length, 1);
  const pick = (a, i) => a.length ? a[Math.min(i, a.length - 1)] : null;
  const out = [];
  for (let i = 0; i < n; i++) {
    const w = pick(L.W, i), r = pick(L.R, i), b = pick(L.B, i), set = {};
    if (w) { set.w = w.v; if (w.t) set.wt = w.t; set.u = L.u || "kg"; }
    if (r && !L.rsec) { set.r = r.v; if (r.t) set.rt = r.t; }
    if (r && L.rsec) set.s = r.v * L.rsec;
    else if (L.T != null) set.s = L.T;
    if (b) set.band = b;
    if (L.lvl != null) set.lvl = L.lvl;
    if (L.air) set.air = true;
    if (L.tag) set.tag = L.tag;
    out.push(set);
  }
  return out;
}

export function parseEntry(src) {
  const sets = [], notes = [];
  let pending = null;
  for (const raw of String(src || "").split(/\n|;|；/)) {
    const line = raw.trim();
    if (!line) continue;
    const L = parseLine(line);
    if (hasSetInfo(L)) {
      if (pending) {
        if (!L.W.length) { L.W = pending.W; L.u = pending.u; }
        if (!L.B.length) L.B = pending.B;
        if (L.lvl == null) L.lvl = pending.lvl;
        L.air = L.air || pending.air;
        L.tag = [pending.tag, L.tag].filter(Boolean).join(" ");
        pending = null;
      }
      sets.push(...expand(L));
    } else if (hasLoad(L)) {
      if (pending) notes.push(pending.raw);
      pending = { ...L, raw: line };
    } else {
      notes.push(line);
    }
  }
  if (pending) {
    if (sets.length) notes.push(pending.raw);
    else sets.push(...expand(pending));
  }
  return { sets, notes };
}

// ---------- display ----------
const U = u => u === "lb" ? "LB" : "KG";
const fmtSec = s => s >= 60 && s % 60 === 0 ? `${s / 60} 分鐘` : `${s} 秒`;

export function fmtSet(s) {
  const load = s.w != null ? `${s.wt ?? s.w} ${U(s.u)}` : s.band ? `${s.band}彈力帶` : s.air ? "Air" : "";
  const head = [s.tag, load, s.lvl != null ? `${s.lvl} 格` : ""].filter(Boolean).join(" ");
  const r = s.r != null ? (s.rt ?? s.r) : null;
  const tail = r != null ? (head ? `× ${r}` : `${r} 下`) : s.s != null ? fmtSec(s.s) : "";
  return [head, tail].filter(Boolean).join(" ");
}

// Groups consecutive identical sets: [{text, count}]
export function groupSets(sets) {
  const out = [];
  for (const s of sets) {
    const t = fmtSet(s), last = out.at(-1);
    if (last && last.text === t) last.count++; else out.push({ text: t, count: 1 });
  }
  return out;
}

export const chipText = g => !g.text ? `${g.count} 組` : g.count > 1 ? `${g.text}（${g.count} 組）` : g.text;

export const toKg = s => s.w == null ? null : s.u === "lb" ? s.w * 0.4536 : s.w;

export function topSet(sets) {
  let best = null;
  for (const s of sets) {
    const kg = toKg(s);
    if (s.r === 0) continue; // a missed set doesn't count
    if (kg != null && kg > 0 && (!best || kg > toKg(best))) best = s;
  }
  return best;
}
