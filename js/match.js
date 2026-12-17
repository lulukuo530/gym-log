// "Paste a whole session": split each line into a move name and its sets,
// then find the move in the library.

// A token that starts the "sets" part of a line.
const BANDS = "藍綠|黃|橘|綠|紅|藍|黑|紫";
const DATA_RE = new RegExp([
  String.raw`\d+(?:\.\d+)?\s*(?:kg|lbs?|公斤|磅|秒|sec|min|分鐘|分|格|下|組|rpm)`,
  String.raw`\bS\s*\d+\s*R\s*\d`,
  String.raw`\d+\s*[×xX*✕]\s*\d`,
  String.raw`\bair\b`,
  String.raw`@\s*\d`,
  String.raw`\d+(?:\.\d+)?(?:\s*\/\s*\d+(?:\.\d+)?)+`,
  `(?:${BANDS})(?:色|彈力帶|\\s*[+/]|\\s+(?=\\d|S\\d))`,
].join("|"), "gi");

const DATE_RE = /^(?:(\d{4})\s*[\/\-.年]\s*)?(\d{1,2})\s*[\/\-.月]\s*(\d{1,2})\s*日?\s*(?:[（(]?\s*(?:週|周|星期)?[一二三四五六日天]\s*[)）]?)?\s*$/;

export function splitLine(line) {
  DATA_RE.lastIndex = 0;
  let m;
  while ((m = DATA_RE.exec(line))) {
    // "Air Bike ..." at the very start is a name, not "Air" (empty bar)
    if (/^air$/i.test(m[0]) && m.index === 0 && /^air\s+[a-z]/i.test(line)) continue;
    return { name: line.slice(0, m.index).trim(), src: line.slice(m.index).trim() };
  }
  return { name: line.trim(), src: "" };
}

export function parsePaste(text, year) {
  let date = null;
  const entries = [];
  for (let line of String(text || "").split(/\r?\n/)) {
    line = line.normalize("NFKC").replace(/^\s*(?:[-•*・]|\d+[.、)])\s+/, "").trim();
    if (!line) continue;
    const d = line.match(DATE_RE);
    if (d && !date) {
      const y = d[1] ? +d[1] : year, mo = +d[2], da = +d[3];
      if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) { date = `${y}-${String(mo).padStart(2, "0")}-${String(da).padStart(2, "0")}`; continue; }
    }
    const { name, src } = splitLine(line);
    if (!name) {
      if (entries.length) entries.at(-1).src += (entries.at(-1).src ? "\n" : "") + line;
      continue;
    }
    entries.push({ raw: name, src });
  }
  return { date, entries };
}

// ---------- fuzzy matching ----------
export const keyOf = s => String(s || "").normalize("NFKC").toLowerCase().replace(/[\s()（）\[\]【】\-–—·・,，、.。:：+＋\/／~～→]/g, "");

// Coach shorthand → words used in the library
const SYN = {
  dl: ["硬舉"], rdl: ["羅馬尼亞", "硬舉"], bs: ["背蹲舉"], fs: ["前蹲舉"], bp: ["臥推"], ohp: ["肩推"], sq: ["蹲"], squat: ["蹲"],
  warm: ["暖身"], kb: ["壺鈴"], db: ["啞鈴"], bb: ["槓鈴"], row: ["划船"], lpd: ["下拉"], pulldown: ["下拉"],
  側棒: ["side", "plank"], 寬: ["寬距"], 窄: ["窄距"], 硬拉: ["硬舉"], 引體: ["chin", "pull"], 棒式: ["plank"], plank: ["棒式"],
};
const STOP = new Set(["up", "the", "and", "with", "a", "of"]);

function baseTokens(s) {
  s = String(s || "").normalize("NFKC").toLowerCase();
  const out = [];
  for (const m of s.matchAll(/[a-z0-9]+|[㐀-鿿]+/g)) {
    const t = m[0];
    if (/^[a-z0-9]+$/.test(t)) { if (!STOP.has(t)) out.push(t); continue; }
    if (t.length === 1) out.push(t);
    else for (let i = 0; i < t.length - 1; i++) out.push(t.slice(i, i + 2));
  }
  return out;
}
const groupsOf = s => baseTokens(s).map(t => {
  const g = new Set([t]);
  for (const syn of SYN[t] || []) baseTokens(syn).forEach(x => g.add(x));
  return g;
});

// How well a query covers one name (0..1)
function scoreName(groups, name) {
  const kt = new Set(baseTokens(name));
  if (!kt.size) return 0;
  const hit = new Set();
  let qm = 0;
  for (const g of groups) {
    let ok = false;
    for (const t of g) {
      // a single CJK char also matches any bigram starting with it (寬 → 寬距)
      for (const k of kt) if (k === t || (t.length === 1 && /[㐀-鿿]/.test(t) && k.startsWith(t))) { hit.add(k); ok = true; }
    }
    if (ok) qm++;
  }
  return 0.7 * (qm / groups.length) + 0.3 * (hit.size / kt.size);
}
// ex: {n, alias}; the best of its name and each alias
function score(query, ex) {
  const qk = keyOf(query);
  const names = [ex.n, ...String(ex.alias || "").split(/[,，、/]/).map(x => x.trim())].filter(Boolean);
  if (names.some(n => keyOf(n) === qk)) return 1;
  const groups = groupsOf(query);
  if (!groups.length) return 0;
  return Math.max(...names.map(n => scoreName(groups, n)));
}

// Each move is a candidate, and so is each of its variants ("L-P Down 寬距").
function candidates(exercises) {
  const out = [];
  for (const ex of Object.values(exercises)) {
    out.push({ id: ex.id, v: null, m: ex });
    for (const v of ex.variants || []) out.push({ id: ex.id, v: v.id, m: { n: `${ex.n} ${v.n}`, alias: String(ex.alias || "").split(/[,，、/]/).filter(Boolean).map(a => `${a} ${v.n}`).concat(String(v.alias || "").split(/[,，、/]/).filter(Boolean)).join(",") } });
  }
  return out;
}

// → {id, v, status: "sure" | "unsure" | "none"}   (v = variant id or null)
export function matchExercise(name, exercises, learned = {}) {
  const lk = learned[keyOf(name)];
  if (lk) {
    const [id, v = null] = String(lk).split("#");
    if (exercises[id]) return { id, v: v && (exercises[id].variants || []).some(x => x.id === v) ? v : null, status: "sure" };
  }
  const ranked = candidates(exercises).map(c => ({ id: c.id, v: c.v, s: score(name, c.m) })).sort((a, b) => b.s - a.s);
  const a = ranked[0];
  if (!a || a.s < 0.5) return { id: null, v: null, status: "none" };
  // only a different move counts as a rival; its own variants don't
  const b = ranked.find(x => x.id !== a.id);
  const sure = a.s >= 0.85 && (!b || a.s - b.s >= 0.08);
  return { id: a.id, v: a.v, status: sure ? "sure" : "unsure" };
}
