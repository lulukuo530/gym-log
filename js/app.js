import { BUILTIN, MIGRATE } from "./library.js";
import { ANIM, draw, startAnim } from "./anim.js";
import { parseEntry, groupSets, chipText, topSet, toKg, fmtSet } from "./parse.js";
import * as db from "./db.js";
import { SEED, ADDED } from "./seed.js";
import { parsePaste, matchExercise, keyOf } from "./match.js";

const VERSION = 1;
const app = document.getElementById("app");
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const go = h => { location.hash = h; };
const WD = "日一二三四五六";
const fmtDate = d => { const [y, m, dd] = d.split("-").map(Number); return `${m}/${dd}`; };
const fmtDateLong = d => { const t = new Date(d + "T00:00"); return `${t.getFullYear()}/${t.getMonth() + 1}/${t.getDate()}（${WD[t.getDay()]}）`; };
const today = () => { const t = new Date(); t.setMinutes(t.getMinutes() - t.getTimezoneOffset()); return t.toISOString().slice(0, 10); };
const isStandalone = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;

// Animation templates for custom moves: key -> first built-in move that uses it
const ANIM_LABEL = {};
for (const [, m] of Object.entries(BUILTIN)) {
  if (!ANIM_LABEL[m.a]) ANIM_LABEL[m.a] = m.n;
  for (const v of m.variants || []) if (v.a && !ANIM_LABEL[v.a]) ANIM_LABEL[v.a] = `${m.n} ${v.n}`;
}

let S; // app state: {v, exercises:{id:{...}}, sessions:[...], lastBackup}

// ---------- state ----------
function freshState() {
  const s = { v: VERSION, exercises: {}, sessions: [], lastBackup: null };
  for (const x of SEED) s.sessions.push({
    id: uid(), date: x.date, note: "",
    items: x.items.map(([ex, src]) => ({ id: uid(), ex, src, sets: parseEntry(src).sets })),
  });
  return s;
}
function mergeAdded() {
  S.added = S.added || [];
  for (const x of ADDED) {
    if (S.added.includes(x.id)) continue;
    S.added.push(x.id);
    if (S.sessions.some(s => s.id === x.id)) continue;
    S.sessions.push({ id: x.id, date: x.date, note: "", items: x.items.map(([ex, src]) => ({ id: uid(), ex, src, sets: parseEntry(src).sets })) });
  }
  sortSessions();
}
function mergeBuiltins() {
  // Built-in moves follow app updates unless you've edited them yourself.
  for (const [id, m] of Object.entries(BUILTIN)) {
    const cur = S.exercises[id];
    if (!cur || (cur.builtin && !cur.edited)) S.exercises[id] = { id, ...m, builtin: true };
  }
}
// Old separate moves (e.g. cope, cope2) became one move with variants.
function migrate() {
  S.exercises = S.exercises || {};
  for (const [old, [id, v]] of Object.entries(MIGRATE)) {
    const o = S.exercises[old];
    if (o && o.builtin) {
      // keep cues you had edited yourself, on the matching variant
      const p = S.exercises[id], pv = p && (p.variants || []).find(x => x.id === v);
      if (o.edited && pv && o.cues?.length) { pv.cues = o.cues; p.edited = true; }
      delete S.exercises[old];
    }
  }
  for (const s of S.sessions) for (const it of s.items) {
    const t = MIGRATE[it.ex];
    if (t && !S.exercises[it.ex]) { it.ex = t[0]; it.v = t[1]; }
  }
  for (const [k, val] of Object.entries(S.learned || {})) { const t = MIGRATE[val]; if (t && !S.exercises[val]) S.learned[k] = t.join("#"); }
  adoptCustom();
}
// A move you added yourself (name only, no animation or cues) that the library now has:
// move its records onto the built-in one, which comes with animation and cues.
function adoptCustom() {
  const byName = {};
  for (const [id, m] of Object.entries(BUILTIN))
    for (const n of [m.n, ...String(m.alias || "").split(/[,，、/]/)]) if (n.trim() && !byName[keyOf(n)]) byName[keyOf(n)] = id;
  for (const [cid, c] of Object.entries(S.exercises)) {
    if (!c.custom || c.a || (c.cues || []).length || (c.variants || []).length) continue;
    const id = byName[keyOf(c.n)];
    if (!id || !S.exercises[id]) continue;
    for (const s of S.sessions) for (const it of s.items) if (it.ex === cid) { it.ex = id; delete it.v; }
    for (const [k, v] of Object.entries(S.learned || {})) if (v === cid || String(v).startsWith(cid + "#")) S.learned[k] = id;
    delete S.exercises[cid];
  }
}
const save = () => db.save(S);
const ex = id => S.exercises[id] || { id, n: "（已刪除的動作）", part: "", cues: [] };
const sortSessions = () => S.sessions.sort((a, b) => b.date.localeCompare(a.date));
const variantsOf = m => (m && m.variants) || [];
const varOf = (m, v) => v ? variantsOf(m).find(x => x.id === v) || null : null;
// The move as done in a variant: variant cues / animation / video keywords override the move's
function eff(id, v) {
  const m = ex(id), x = varOf(m, v);
  if (!x) return m;
  return { ...m, ...x, id: m.id, n: m.n, vn: x.n, q: x.q || `${m.q || m.n} ${x.n}` };
}
const fullName = (id, v) => { const m = eff(id, v); return m.vn ? `${m.n}・${m.vn}` : m.n; };

function history(exId, v) {
  const out = [];
  for (const s of S.sessions) for (const it of s.items) if (it.ex === exId && (v === undefined || it.v === v)) out.push({ s, it });
  return out.sort((a, b) => b.s.date.localeCompare(a.s.date));
}
// Variant to start with: the one you did last time, else the first
function defaultV(exId) {
  const vs = variantsOf(ex(exId));
  if (!vs.length) return undefined;
  const last = history(exId).find(({ it }) => it.v && vs.some(x => x.id === it.v));
  return last ? last.it.v : vs[0].id;
}
function lastUse() {
  const m = {};
  for (const s of S.sessions) for (const it of s.items) if (!m[it.ex] || m[it.ex] < s.date) m[it.ex] = s.date;
  return m;
}

// ---------- shared bits ----------
const fig = (a, label) => a && ANIM[a] ? `<svg class="fig" viewBox="0 -8 120 104" data-a="${esc(a)}" role="img" aria-label="${esc(label)} 動作示範（火柴人動畫）"></svg>` : "";
const chipsHTML = sets => `<div class="chips">${groupSets(sets).map(g => `<span class="chip">${esc(chipText(g))}</span>`).join("")}</div>`;
const vchips = (m, cur, act = "var", all = false) => variantsOf(m).length ? `<div class="vchips">${all ? `<button class="vchip" data-act="${act}" data-v="" aria-pressed="${!cur}">全部</button>` : ""}${variantsOf(m).map(x => `<button class="vchip" data-act="${act}" data-v="${esc(x.id)}" aria-pressed="${cur === x.id}">${esc(x.n)}</button>`).join("")}</div>` : "";
const yt = (m, cls = "") => m.q || m.n ? `<a class="btn ${cls}" target="_blank" rel="noopener" href="https://www.youtube.com/results?search_query=${encodeURIComponent(m.q || m.n)}">示範影片 ↗</a>` : "";
const drawAll = () => document.querySelectorAll("svg.fig[data-a]").forEach(s => draw(s, 0));
function setNav(tab) { document.querySelectorAll("#nav a").forEach(a => a.setAttribute("aria-current", a.dataset.tab === tab ? "page" : "false")); }
function render(html, tab) { app.innerHTML = html; app.onclick = null; app.oninput = null; app.onchange = null; setNav(tab); drawAll(); }

// ---------- router ----------
let dirty = false;
function route() {
  const p = (location.hash.slice(1) || "/").split("/").filter(Boolean);
  const [a, b, c, d] = p;
  if (!a) viewHome();
  else if (a === "s" && b) viewSession(b);
  else if (a === "edit" && b) viewEdit(b);
  else if (a === "lib") viewLib();
  else if (a === "ex" && b === "new") viewExEdit(null);
  else if (a === "ex" && c === "edit") viewExEdit(b);
  else if (a === "ex" && b) viewEx(b, c === "v" ? d : undefined);
  else if (a === "set") viewSettings();
  else viewHome();
  window.scrollTo(0, 0);
}

// ---------- 紀錄：課程列表 ----------
function viewHome() {
  sortSessions();
  const needBackup = S.sessions.length && (!S.lastBackup || Date.now() - S.lastBackup > 14 * 864e5);
  render(`
    <header class="bar"><h1>重訓紀錄本</h1><a class="btn p" href="#/edit/new">＋ 補記一堂課</a></header>
    ${!isStandalone() ? `<div class="tip">在 Safari 點<b>分享 → 加入主畫面</b>，用主畫面的圖示開啟，資料才不會被清除。</div>` : ""}
    ${needBackup ? `<div class="tip">${S.lastBackup ? "已經超過兩週沒有備份" : "還沒有備份過"}，<a href="#/set">到設定匯出一份</a>。</div>` : ""}
    <div class="list">
    ${S.sessions.map(s => `
      <a class="card row-link" href="#/s/${s.id}">
        <div class="date"><b>${fmtDate(s.date)}</b><span>週${WD[new Date(s.date + "T00:00").getDay()]}</span></div>
        <div class="grow"><div class="sum">${s.items.length} 個動作${s.note ? " · " + esc(s.note) : ""}</div>
        <div class="muted clip">${s.items.map(it => esc(fullName(it.ex, it.v))).join("、")}</div></div>
      </a>`).join("") || `<p class="muted">還沒有紀錄，點「補記一堂課」開始。</p>`}
    </div>`, "home");
}

// ---------- 一堂課 ----------
function viewSession(id) {
  const s = S.sessions.find(x => x.id === id);
  if (!s) return go("#/");
  const open = {};
  render(`
    <header class="bar"><a class="btn" href="#/">‹ 紀錄</a><h1>${fmtDateLong(s.date)}</h1><a class="btn" href="#/edit/${s.id}">編輯</a></header>
    ${s.note ? `<p class="note">${esc(s.note)}</p>` : ""}
    ${s.items.map((it, i) => {
      const m = eff(it.ex, it.v), notes = parseEntry(it.src).notes;
      return `<section class="card">
        <div class="top"><span class="num">${String(i + 1).padStart(2, "0")}</span>
          <div class="grow"><a class="name" href="#/ex/${esc(it.ex)}${it.v ? "/v/" + esc(it.v) : ""}">${esc(m.n)}${m.vn ? ` <span class="vtag">${esc(m.vn)}</span>` : ""}</a><div class="tag">${esc(m.part)}</div></div>${yt(m, "p top-btn")}</div>
        ${chipsHTML(it.sets)}
        ${notes.length ? `<div class="muted small">📝 ${notes.map(esc).join(" / ")}</div>` : ""}
        <div class="row"><button class="btn" data-tog="${i}" aria-expanded="false">動作要點</button></div>
        <div class="info">${fig(m.a, m.n)}<ul>${(m.cues || []).map(c => `<li>${esc(c)}</li>`).join("")}</ul></div>
      </section>`;
    }).join("")}`, "home");
  app.onclick = ev => {
    const b = ev.target.closest("[data-tog]"); if (!b) return;
    const i = b.dataset.tog; open[i] = !open[i];
    const info = b.closest(".card").querySelector(".info");
    info.classList.toggle("on", open[i]);
    b.textContent = open[i] ? "收起要點" : "動作要點"; b.setAttribute("aria-expanded", open[i]);
    const svg = info.querySelector("svg"); if (svg) draw(svg, 0);
  };
}

// ---------- 補記 / 編輯一堂課 ----------
let draft;
function viewEdit(id) {
  if (id === "new") draft = { id: uid(), date: today(), note: "", items: [], isNew: true };
  else {
    const s = S.sessions.find(x => x.id === id);
    if (!s) return go("#/");
    draft = structuredClone(s);
  }
  dirty = false;
  renderEdit();
}

function prevFor(exId, v) {
  // Most recent earlier session that has this move (not the one being edited); same variant first
  const h = history(exId).filter(({ s }) => s.id !== draft.id && s.date <= draft.date);
  return (v && h.find(({ it }) => it.v === v)) || h[0] || null;
}

function previewHTML(src) {
  const r = parseEntry(src);
  if (!src.trim()) return `<span class="muted small">還沒輸入</span>`;
  return (r.sets.length ? chipsHTML(r.sets) : `<span class="warn small">看不出組數，會存成備註</span>`)
    + (r.notes.length ? `<div class="muted small">📝 ${r.notes.map(esc).join(" / ")}</div>` : "");
}

function itemEditHTML(it, i, n) {
  const m = ex(it.ex), prev = it.ex ? prevFor(it.ex, it.v) : null;
  const title = it.ex ? `<div class="name">${esc(m.n)}</div><div class="tag">${esc(m.part)}</div>`
    : `<div class="name warn">⚠️ 找不到「${esc(it.from)}」</div><div class="tag">選一個現有的動作，或新增成新動作</div>`;
  const fix = !it.ex ? `<div class="row fix"><button class="btn sm p" data-act="swap">選動作</button><button class="btn sm" data-act="newFromRaw">＋ 新增「${esc(it.from)}」</button></div>`
    : it.unsure ? `<div class="row fix"><span class="warn small">⚠️ 從「${esc(it.from)}」猜的，對嗎？</span><button class="btn sm p" data-act="ok">對</button><button class="btn sm" data-act="swap">換動作</button></div>` : "";
  return `<section class="card${!it.ex || it.unsure ? " attn" : ""}" data-i="${i}">
    <div class="top"><span class="num">${String(i + 1).padStart(2, "0")}</span>
      <div class="grow">${title}</div>
      <div class="mini">
        ${it.ex && !it.unsure ? `<button class="icon" data-act="swap" aria-label="換動作">⇄</button>` : ""}
        <button class="icon" data-act="up" ${i === 0 ? "disabled" : ""} aria-label="上移">↑</button>
        <button class="icon" data-act="down" ${i === n - 1 ? "disabled" : ""} aria-label="下移">↓</button>
        <button class="icon" data-act="rm" aria-label="移除">✕</button></div></div>
    ${fix}
    ${it.ex ? vchips(m, it.v) : ""}
    <textarea data-src rows="2" placeholder="例：80/90/95 KG × 5/5/3" autocapitalize="off" autocomplete="off" spellcheck="false">${esc(it.src)}</textarea>
    <div class="preview">${previewHTML(it.src)}</div>
    ${prev ? `<div class="prev"><span class="muted small">上次 ${fmtDate(prev.s.date)}${prev.it.v && prev.it.v !== it.v ? `（${esc(varOf(m, prev.it.v)?.n || "")}）` : ""}：${esc(groupSets(prev.it.sets).map(chipText).join(" · ") || prev.it.src)}</span>
      <button class="btn sm" data-act="usePrev">帶入</button></div>` : ""}
  </section>`;
}

function renderEdit() {
  const needFix = draft.items.filter(it => !it.ex || it.unsure).length;
  const last = S.sessions.filter(s => s.id !== draft.id).sort((a, b) => b.date.localeCompare(a.date))[0];
  render(`
    <header class="bar"><button class="btn" data-act="cancel">取消</button><h1>${draft.isNew ? "補記一堂課" : "編輯"}</h1><button class="btn p" data-act="save">儲存</button></header>
    <div class="card">
      <label class="field">日期<input type="date" id="date" value="${draft.date}"></label>
      <label class="field">備註<input type="text" id="snote" value="${esc(draft.note)}" placeholder="選填，例如：今天精神不好"></label>
    </div>
    ${draft.isNew && !draft.items.length && last ? `<button class="btn wide" data-act="copyLast">複製上一堂（${fmtDate(last.date)}）的動作當起點</button>` : ""}
    ${needFix ? `<div class="tip">有 ${needFix} 個動作要確認（⚠️），確認完再儲存。</div>` : ""}
    <div id="items">${draft.items.map((it, i) => itemEditHTML(it, i, draft.items.length)).join("")}</div>
    <div class="row two"><button class="btn wide p2" data-act="add">＋ 加動作</button><button class="btn wide p2" data-act="paste">📋 貼上整堂課</button></div>
    <details class="help"><summary>快速輸入怎麼寫？</summary>
      <table>
        <tr><td><code>80/90/95 × 5/5/3</code></td><td>三組：80×5、90×5、95×3</td></tr>
        <tr><td><code>3 × 12 @15</code></td><td>15 KG，三組各 12 下</td></tr>
        <tr><td><code>15 KG</code>（換行）<code>3 × 12</code></td><td>重量寫在上一行也可以</td></tr>
        <tr><td><code>橘+藍綠 3 × 8</code></td><td>彈力帶輔助</td></tr>
        <tr><td><code>9 格 3 × 12</code></td><td>架子格數</td></tr>
        <tr><td><code>4 組 × 40 秒</code></td><td>計時動作</td></tr>
        <tr><td><code>Air 3 × 10</code></td><td>空槓 / 徒手</td></tr>
        <tr><td><code>30 LB 3 組</code></td><td>磅數會另外標示</td></tr>
      </table>
      <p class="muted small">一行是一批組數；看不懂的文字會存成備註。打完看下面的預覽確認就好。</p>
    </details>
    ${!draft.isNew ? `<button class="btn wide danger" data-act="del">刪除這堂課</button>` : ""}
  `, "home");

  app.oninput = ev => {
    dirty = true;
    const t = ev.target;
    if (t.id === "date") draft.date = t.value;
    else if (t.id === "snote") draft.note = t.value;
    else if (t.matches("[data-src]")) {
      const card = t.closest("[data-i]"), it = draft.items[+card.dataset.i];
      it.src = t.value;
      card.querySelector(".preview").innerHTML = previewHTML(t.value);
      autosize(t);
    }
  };
  app.onclick = ev => {
    const b = ev.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act, card = b.closest("[data-i]"), i = card ? +card.dataset.i : -1;
    if (act === "save") return saveDraft();
    if (act === "cancel") { if (!dirty || confirm("放棄這次的修改？")) { dirty = false; go(draft.isNew ? "#/" : "#/s/" + draft.id); } return; }
    if (act === "del") {
      if (confirm(`確定刪除 ${fmtDate(draft.date)} 這堂課？`)) { S.sessions = S.sessions.filter(s => s.id !== draft.id); save().then(() => go("#/")); }
      return;
    }
    if (act === "add") return openPicker(exId => { draft.items.push({ id: uid(), ex: exId, v: defaultV(exId), src: "", sets: [] }); dirty = true; renderEdit(); focusLast(); });
    if (act === "paste") return openPaste();
    if (act === "swap") return openPicker(id => { const it = draft.items[i]; if (it.ex !== id) { it.ex = id; it.v = defaultV(id); } it.unsure = false; dirty = true; renderEdit(); });
    if (act === "var") { draft.items[i].v = b.dataset.v; dirty = true; return renderEdit(); }
    if (act === "ok") { draft.items[i].unsure = false; dirty = true; return renderEdit(); }
    if (act === "newFromRaw") {
      const it = draft.items[i], id = "c_" + uid().slice(0, 8);
      S.exercises[id] = { id, n: it.from, part: "", q: "", a: "", cues: [], custom: true };
      save(); it.ex = id; it.v = undefined; it.unsure = false; dirty = true; return renderEdit();
    }
    if (act === "copyLast") {
      const last = S.sessions.filter(s => s.id !== draft.id).sort((a, b) => b.date.localeCompare(a.date))[0];
      draft.items = last.items.map(it => ({ id: uid(), ex: it.ex, v: it.v, src: it.src, sets: [] }));
      dirty = true; return renderEdit();
    }
    if (act === "up" && i > 0) { [draft.items[i - 1], draft.items[i]] = [draft.items[i], draft.items[i - 1]]; dirty = true; return renderEdit(); }
    if (act === "down" && i < draft.items.length - 1) { [draft.items[i + 1], draft.items[i]] = [draft.items[i], draft.items[i + 1]]; dirty = true; return renderEdit(); }
    if (act === "rm") { if (!draft.items[i].src.trim() || confirm(`移除「${fullName(draft.items[i].ex, draft.items[i].v)}」？`)) { draft.items.splice(i, 1); dirty = true; renderEdit(); } return; }
    if (act === "usePrev") {
      const prev = prevFor(draft.items[i].ex, draft.items[i].v); if (!prev) return;
      draft.items[i].src = prev.it.src; dirty = true;
      const ta = card.querySelector("[data-src]"); ta.value = prev.it.src; autosize(ta);
      card.querySelector(".preview").innerHTML = previewHTML(prev.it.src);
    }
  };
  app.querySelectorAll("[data-src]").forEach(autosize);
}
// opening a <details> reveals textareas that need sizing
document.addEventListener("toggle", e => e.target.querySelectorAll?.("textarea").forEach(autosize), true);
function autosize(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; }
function focusLast() { const all = app.querySelectorAll("[data-src]"); const t = all[all.length - 1]; if (t) { t.focus(); t.scrollIntoView({ block: "center" }); } }

async function saveDraft() {
  if (!draft.date) return alert("請選日期");
  const missing = draft.items.filter(it => !it.ex).length;
  if (missing) return alert(`還有 ${missing} 個動作沒有對應到動作庫，請先選動作或新增。`);
  const unsure = draft.items.filter(it => it.unsure).length;
  if (unsure && !confirm(`還有 ${unsure} 個 ⚠️ 沒確認，照目前的對應儲存？`)) return;
  S.learned = S.learned || {};
  for (const it of draft.items) if (it.from) S.learned[keyOf(it.from)] = it.v ? `${it.ex}#${it.v}` : it.ex;
  const s = { id: draft.id, date: draft.date, note: draft.note.trim(), items: draft.items.map(it => {
    const o = { id: it.id, ex: it.ex, src: it.src.trim(), sets: parseEntry(it.src).sets };
    if (it.v && varOf(ex(it.ex), it.v)) o.v = it.v;
    return o;
  }) };
  const i = S.sessions.findIndex(x => x.id === s.id);
  if (i >= 0) S.sessions[i] = s; else S.sessions.push(s);
  sortSessions();
  await save();
  dirty = false;
  location.replace("#/s/" + s.id);
}

// ---------- 貼上整堂課 ----------
const pasteDlg = document.getElementById("paste");
function openPaste() {
  $("#ptext", pasteDlg).value = "";
  pasteDlg.showModal();
  setTimeout(() => $("#ptext", pasteDlg).focus(), 50);
}
$("#pcancel", pasteDlg).addEventListener("click", () => pasteDlg.close());
$("#pgo", pasteDlg).addEventListener("click", () => {
  const r = parsePaste($("#ptext", pasteDlg).value, +(draft.date || today()).slice(0, 4));
  if (!r.entries.length) return alert("沒有讀到任何動作。一行寫一個動作，例如：DL 六角槓 80KG S1R3");
  if (r.date && (draft.isNew || !draft.items.length)) draft.date = r.date;
  for (const e of r.entries) {
    const m = matchExercise(e.raw, S.exercises, S.learned || {});
    draft.items.push({ id: uid(), ex: m.id, v: m.id ? m.v || defaultV(m.id) : undefined, src: e.src, sets: [], from: e.raw, unsure: m.status === "unsure" });
  }
  dirty = true;
  pasteDlg.close();
  renderEdit();
});

// ---------- 選動作 ----------
const pick = document.getElementById("pick");
let pickCb = null;
function openPicker(cb) {
  pickCb = cb;
  const q = $("#pq", pick); q.value = "";
  fillPicker("");
  pick.showModal();
  setTimeout(() => q.focus(), 50);
}
function matches(m, q) {
  if (!q) return true;
  q = q.toLowerCase();
  return [m.n, m.part, m.q, m.alias, ...variantsOf(m).map(v => v.n)].some(t => t && String(t).toLowerCase().includes(q));
}
function fillPicker(q) {
  const lu = lastUse();
  const list = Object.values(S.exercises).filter(m => matches(m, q))
    .sort((a, b) => (lu[b.id] || "").localeCompare(lu[a.id] || "") || a.n.localeCompare(b.n, "zh-Hant"));
  $("#plist", pick).innerHTML =
    (q.trim() ? `<li><button class="newex" data-new="${esc(q.trim())}">＋ 新增動作「${esc(q.trim())}」</button></li>` : "")
    + list.map(m => `<li><button data-id="${esc(m.id)}"><b>${esc(m.n)}</b><span class="muted small">${variantsOf(m).length ? `變化：${esc(variantsOf(m).map(v => v.n).join(" / "))}` : esc(m.part || "")}${lu[m.id] ? " · 上次 " + fmtDate(lu[m.id]) : ""}</span></button></li>`).join("");
}
$("#pq", pick).addEventListener("input", e => fillPicker(e.target.value));
$("#pclose", pick).addEventListener("click", () => pick.close());
$("#plist", pick).addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return;
  let id = b.dataset.id;
  if (b.dataset.new != null) {
    id = "c_" + uid().slice(0, 8);
    S.exercises[id] = { id, n: b.dataset.new, part: "", q: "", a: "", cues: [], custom: true };
    await save();
  }
  pick.close();
  pickCb && pickCb(id);
});

// ---------- 動作庫 ----------
function viewLib() {
  const lu = lastUse(), count = {};
  for (const s of S.sessions) for (const it of s.items) count[it.ex] = (count[it.ex] || 0) + 1;
  const list = q => Object.values(S.exercises).filter(m => matches(m, q)).sort((a, b) => a.n.localeCompare(b.n, "zh-Hant"))
    .map(m => `<a class="card row-link" href="#/ex/${esc(m.id)}"><div class="grow"><div class="name">${esc(m.n)}${m.custom ? ` <span class="badge">自訂</span>` : ""}</div>
      <div class="tag">${esc(m.part || "")}</div>${variantsOf(m).length ? `<div class="tag">變化：${esc(variantsOf(m).map(v => v.n).join(" / "))}</div>` : ""}</div><div class="muted small right">${count[m.id] ? `${count[m.id]} 次<br>${fmtDate(lu[m.id])}` : ""}</div></a>`).join("")
    || `<p class="muted">找不到，可以新增一個。</p>`;
  render(`
    <header class="bar"><h1>動作庫</h1><a class="btn p" href="#/ex/new">＋ 新增動作</a></header>
    <input type="search" id="lq" placeholder="搜尋名稱或部位，例如：哥本、背" autocomplete="off">
    <div class="list" id="llist">${list("")}</div>`, "lib");
  app.oninput = e => { if (e.target.id === "lq") $("#llist").innerHTML = list(e.target.value); };
}

function chartHTML(h) {
  const pts = h.map(({ s, it }) => ({ d: s.date, t: topSet(it.sets) })).filter(p => p.t).reverse();
  if (pts.length < 2) return "";
  const kg = pts.map(p => toKg(p.t)), lo = Math.min(...kg), hi = Math.max(...kg), W = 300, H = 110, pad = 18;
  const x = i => pad + (W - 2 * pad) * (i / (pts.length - 1));
  const y = v => hi === lo ? H / 2 : H - pad - (H - 2 * pad) * ((v - lo) / (hi - lo));
  const line = kg.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="每堂最重一組的變化">
    <polyline points="${line}"/>
    ${kg.map((v, i) => `<circle cx="${x(i).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3.5"/>`).join("")}
    ${kg.map((v, i) => `<text x="${x(i).toFixed(1)}" y="${(y(v) - 8).toFixed(1)}" text-anchor="middle">${pts[i].t.wt ?? pts[i].t.w}</text>`).join("")}
    <text class="ax" x="${pad}" y="${H - 2}">${fmtDate(pts[0].d)}</text>
    <text class="ax" x="${W - pad}" y="${H - 2}" text-anchor="end">${fmtDate(pts.at(-1).d)}</text>
  </svg>`;
}

function viewEx(id, v) {
  const base = S.exercises[id];
  if (!base) return go("#/lib");
  const vs = variantsOf(base);
  // default: the variant you did most recently
  if (v === undefined) v = vs.length ? defaultV(id) : "";
  if (v && !varOf(base, v)) v = "";
  const show = sel => {
    const m = eff(id, sel || undefined), h = history(id, sel || undefined);
    let best = null;
    for (const { s, it } of h) { const t = topSet(it.sets); if (t && (!best || toKg(t) > toKg(best.t))) best = { t, s, it }; }
    const vname = it => it.v && !sel ? `<span class="vtag">${esc(varOf(base, it.v)?.n || "")}</span>` : "";
    render(`
    <header class="bar"><button class="btn" data-act="back">‹ 返回</button><h1 class="clip">${esc(base.n)}</h1><a class="btn" href="#/ex/${esc(id)}/edit">編輯</a></header>
    ${vchips(base, sel, "pickv", true)}
    <section class="card">
      <div class="tag">${esc(m.part || "")}${base.custom ? ` <span class="badge">自訂</span>` : ""}</div>
      ${fig(m.a, m.n)}
      ${(m.cues || []).length ? `<ul>${m.cues.map(c => `<li>${esc(c)}</li>`).join("")}</ul>` : `<p class="muted small">還沒有動作要點，按「編輯」補上教練的提醒。</p>`}
      <div class="row">${yt(m)}</div>
    </section>
    <section class="card">
      <div class="name">歷史紀錄${m.vn ? `：${esc(m.vn)}` : ""}</div>
      ${best ? `<div class="best">最重一組：<b>${esc(fmtSet(best.t))}</b>（${fmtDate(best.s.date)}${!sel && best.it.v ? "・" + esc(varOf(base, best.it.v)?.n || "") : ""}）</div>` : ""}
      ${sel || !vs.length ? chartHTML(h) : ""}
      ${h.map(({ s, it }) => `<a class="hist" href="#/s/${s.id}"><span class="d">${fmtDate(s.date)}</span><div class="grow">${vname(it)}${chipsHTML(it.sets)}</div></a>`).join("") || `<p class="muted small">還沒做過${m.vn ? "這個變化" : "這個動作"}。</p>`}
    </section>`, "lib");
    app.onclick = e => {
      if (e.target.closest("[data-act=back]")) return window.history.length > 1 ? window.history.back() : go("#/lib");
      const b = e.target.closest("[data-act=pickv]");
      if (b) show(b.dataset.v);
    };
  };
  show(v);
}

function viewExEdit(id) {
  const isNew = !id, m = isNew ? { id: "c_" + uid().slice(0, 8), n: "", part: "", q: "", a: "", cues: [], custom: true } : S.exercises[id];
  if (!m) return go("#/lib");
  const used = isNew ? 0 : history(id).length;
  const usedV = vid => isNew ? 0 : history(id, vid).length;
  let vars = structuredClone(variantsOf(m));
  const opts = `<option value="">（不顯示火柴人）</option>` + Object.keys(ANIM).map(k => `<option value="${k}" ${m.a === k ? "selected" : ""}>${esc(ANIM_LABEL[k] || k)}</option>`).join("");
  const varsHTML = () => vars.map((x, i) => `
      <div class="vrow" data-vi="${i}">
        <div class="row"><input class="grow" data-vn value="${esc(x.n)}" placeholder="例：膝撐、單手、寬距"><button class="icon" data-act="vrm" aria-label="移除這個變化">✕</button></div>
        <details${(x.cues || []).length ? " open" : ""}><summary class="muted small">這個變化自己的要點${usedV(x.id) ? `（記過 ${usedV(x.id)} 次）` : ""}</summary>
          <textarea data-vc rows="3" placeholder="留白就用上面的共同要點">${esc((x.cues || []).join("\n"))}</textarea></details>
      </div>`).join("");
  render(`
    <header class="bar"><button class="btn" data-act="cancel">取消</button><h1>${isNew ? "新增動作" : "編輯動作"}</h1><button class="btn p" data-act="save">儲存</button></header>
    <div class="card">
      <label class="field">名稱<input id="en" value="${esc(m.n)}" placeholder="例：哥本哈根 Copenhagen Plank"></label>
      <label class="field">部位<input id="ep" value="${esc(m.part)}" placeholder="例：髖內收肌 · 側核心"></label>
      <label class="field">別名（搜尋用，選填）<input id="ea" value="${esc(m.alias || "")}" placeholder="例：Copenhagen"></label>
      <label class="field">火柴人動畫：挑一個最像的
        <select id="eanim">${opts}</select></label>
      <svg class="fig" viewBox="0 -8 120 104" data-a="${esc(m.a || "")}" id="eprev" role="img" aria-label="動畫預覽"></svg>
      <label class="field"><span id="eclabel">${vars.length ? "共同要點（每個變化都適用，一行一點）" : "動作要點（一行一點）"}</span><textarea id="ec" rows="5" placeholder="教練提醒的重點…">${esc((m.cues || []).join("\n"))}</textarea></label>
      <label class="field">YouTube 搜尋關鍵字（選填）<input id="eq" value="${esc(m.q || "")}" placeholder="例：copenhagen plank" autocapitalize="off"></label>
    </div>
    <div class="card">
      <div class="name">變化</div>
      <p class="muted small">同一個動作的不同做法，例如哥本哈根的「膝撐 / 摸斜對角」。記錄時點一下選變化，歷史和最重一組會分開算。</p>
      <div id="vars">${varsHTML()}</div>
      <button class="btn" data-act="vadd">＋ 加一個變化</button>
    </div>
    ${!isNew ? `<button class="btn wide danger" data-act="del">刪除這個動作${used ? `（已用在 ${used} 堂課，不能刪除）` : ""}</button>` : ""}
  `, "lib");
  const prev = $("#eprev");
  $("#eanim").onchange = e => { prev.dataset.a = e.target.value; draw(prev, 0); };
  const sizeVars = () => app.querySelectorAll("[data-vc]").forEach(autosize);
  sizeVars();
  const redrawVars = () => { $("#vars").innerHTML = varsHTML(); sizeVars(); $("#eclabel").textContent = vars.length ? "共同要點（每個變化都適用，一行一點）" : "動作要點（一行一點）"; };
  app.oninput = e => {
    const row = e.target.closest("[data-vi]"); if (!row) return;
    const x = vars[+row.dataset.vi];
    if (e.target.matches("[data-vn]")) x.n = e.target.value;
    if (e.target.matches("[data-vc]")) { x.cues = e.target.value.split("\n"); autosize(e.target); }
  };
  app.onclick = async e => {
    const b = e.target.closest("[data-act]"); if (!b) return;
    const act = b.dataset.act;
    if (act === "cancel") return isNew ? go("#/lib") : go("#/ex/" + id);
    if (act === "vadd") { vars.push({ id: "v" + uid().slice(0, 6), n: "" }); redrawVars(); const ins = app.querySelectorAll("[data-vn]"); ins[ins.length - 1].focus(); return; }
    if (act === "vrm") {
      const i = +b.closest("[data-vi]").dataset.vi, x = vars[i], n = usedV(x.id);
      if (n) return alert(`「${x.n}」已經記在 ${n} 堂課裡，不能移除。可以改名字。`);
      vars.splice(i, 1); return redrawVars();
    }
    if (act === "del") {
      if (used) return alert(`這個動作已經記在 ${used} 堂課裡，先從那些課移除才能刪除。`);
      if (!confirm(`刪除「${m.n}」？`)) return;
      delete S.exercises[id]; await save(); return go("#/lib");
    }
    if (act === "save") {
      const n = $("#en").value.trim();
      if (!n) return alert("請填名稱");
      const clean = vars.map(x => {
        const o = { ...x, n: String(x.n || "").trim(), cues: (x.cues || []).map(c => c.trim()).filter(Boolean) };
        if (!o.cues.length) delete o.cues;
        return o;
      });
      const unnamed = clean.filter(x => !x.n);
      if (unnamed.some(x => usedV(x.id))) return alert("有記過的變化沒有名字，請填上。");
      const keep = clean.filter(x => x.n);
      Object.assign(m, {
        n, part: $("#ep").value.trim(), alias: $("#ea").value.trim(), a: $("#eanim").value, q: $("#eq").value.trim(),
        cues: $("#ec").value.split("\n").map(s => s.trim()).filter(Boolean),
        edited: true,
      });
      if (keep.length) m.variants = keep; else delete m.variants;
      S.exercises[m.id] = m;
      await save();
      location.replace("#/ex/" + m.id);
    }
  };
}

// ---------- 設定 / 備份 ----------
async function viewSettings() {
  const nSets = S.sessions.reduce((a, s) => a + s.items.reduce((b, it) => b + it.sets.length, 0), 0);
  const nCustom = Object.values(S.exercises).filter(m => m.custom).length;
  render(`
    <header class="bar"><h1>設定</h1></header>
    <section class="card">
      <div class="name">資料</div>
      <div class="muted small">${S.sessions.length} 堂課 · ${nSets} 組 · ${Object.keys(S.exercises).length} 個動作（自訂 ${nCustom} 個）</div>
      <div class="muted small">上次備份：${S.lastBackup ? new Date(S.lastBackup).toLocaleString("zh-TW") : "還沒有"}</div>
      <div class="muted small" id="pst"></div>
      <div class="row"><button class="btn p" data-act="export">匯出備份</button><label class="btn">匯入備份<input type="file" id="imp" accept="application/json,.json" hidden></label></div>
      <p class="muted small">資料只存在這支手機裡。匯出後選「儲存到檔案」放進 iCloud 雲碟，換手機時再匯入。</p>
    </section>
    <section class="card">
      <div class="name">安裝到主畫面</div>
      <div class="muted small">${isStandalone() ? "✅ 目前是從主畫面開啟。" : "用 Safari 開這個網址 → 點下方「分享」→「加入主畫面」。之後都從主畫面的圖示開啟。"}</div>
    </section>
    <p class="muted small center">重訓紀錄本 v${VERSION}</p>`, "set");
  db.persisted().then(p => { const el = $("#pst"); if (el) el.textContent = isStandalone() || p ? "儲存狀態：受保護，不會被自動清除" : "儲存狀態：未受保護（請加入主畫面）"; });
  app.onclick = async e => { if (e.target.closest("[data-act=export]")) await exportData(); };
  app.onchange = async e => { if (e.target.id === "imp" && e.target.files[0]) await importData(e.target.files[0]); };
}

async function exportData() {
  const stamp = today().replaceAll("-", "");
  const blob = new Blob([JSON.stringify({ app: "gym-log", ...S, exportedAt: new Date().toISOString() }, null, 1)], { type: "application/json" });
  const file = new File([blob], `重訓紀錄-${stamp}.json`, { type: "application/json" });
  try {
    if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: "重訓紀錄備份" });
    else { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); }
  } catch (err) { if (err.name === "AbortError") return; throw err; }
  S.lastBackup = Date.now(); await save(); viewSettings();
}

async function importData(f) {
  let d;
  try { d = JSON.parse(await f.text()); } catch { return alert("這不是有效的備份檔"); }
  if (!d || !Array.isArray(d.sessions) || typeof d.exercises !== "object") return alert("這不是重訓紀錄本的備份檔");
  if (!confirm(`匯入 ${d.sessions.length} 堂課？目前手機上的資料會被取代。`)) return;
  S = { v: VERSION, exercises: d.exercises, sessions: d.sessions, added: d.added || ADDED.map(x => x.id), learned: d.learned || {}, lastBackup: d.lastBackup || Date.now() };
  mergeBuiltins(); migrate(); await save(); go("#/");
}

// ---------- updates ----------
// A new release installs a new service worker; when it takes over, reload into the new version.
let updatePending = false;
function setupUpdates() {
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register("./sw.js").then(reg => {
    // iPhone home-screen apps resume without reloading: check again whenever the app comes back
    document.addEventListener("visibilitychange", () => { if (!document.hidden) reg.update().catch(() => {}); });
  });
  let done = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!had || done) return;
    done = true;
    if (!dirty) return location.reload();
    // don't throw away a session being typed in
    const bar = document.createElement("div");
    bar.className = "tip update";
    bar.textContent = "有新版本了，存好或取消這堂課後會自動更新。";
    app.prepend(bar);
    updatePending = true;
  });
}

// ---------- boot ----------
async function init() {
  try { S = await db.load(); } catch (e) { console.error(e); }
  if (!S) { S = freshState(); }
  mergeBuiltins();
  mergeAdded();
  migrate();
  await save();
  db.persist();
  addEventListener("hashchange", () => {
    if (dirty && !location.hash.startsWith("#/edit")) dirty = false;
    if (updatePending && !dirty) return location.reload();
    route();
  });
  route();
  startAnim();
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) setupUpdates();
}
init();
