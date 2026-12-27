"use strict";
// خزانۃ الاحناف — static reader. No server: everything is JSON in data/.
const REPORT_URL = ""; // later: basiqa-comments worker endpoint for corrections
const $ = (s, el = document) => el.querySelector(s);
const app = $("#app");
const cache = {};
let BOOKS = [], ABWAB = [];

const getJSON = (u) => cache[u] || (cache[u] = fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); }));
const book = (id) => getJSON(`data/${id}.json`);
const sims = (id) => getJSON(`data/sim/${id}.json`).catch(() => ({}));
const esc = (s) => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const urNum = (n) => String(n).replace(/\d/g, d => "۰۱۲۳۴۵۶۷۸۹"[d]);
const jsLoc = (meta, pg) => `ج ${urNum(meta.jild || 1)} ص ${urNum(pg.n || pg.p)}`;

// Arabic normalisation (same rules as the build script)
const TASH = /[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]/g;
const norm = (s) => s.replace(TASH, "").replace(/[إأآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي");
function makeRx(q) {
  const cls = { "ا": "[اأإآٱ]", "ي": "[يىئ]", "ه": "[هة]", "و": "[وؤ]" };
  const parts = [...norm(q).trim()].map(ch => ch === " " ? "\\s+" : (cls[ch] || ch.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")) + "[\\u0610-\\u061A\\u064B-\\u065F\\u0670\\u0640]*");
  return parts.length ? new RegExp(parts.join(""), "g") : null;
}
const hl = (text, rx) => rx ? esc(text).replace(rx, m => `<mark>${m}</mark>`) : esc(text);

// bookmarks and notes, kept in this browser only (no login, no server)
const store = { get(k) { try { return JSON.parse(localStorage.getItem(k) || "{}"); } catch (e) { return {}; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} } };

// themes
$("#tbtn").onclick = () => { $("#tmenu").hidden = !$("#tmenu").hidden; };
document.querySelectorAll("#tmenu button").forEach(b => {
  if (b.dataset.t === document.documentElement.dataset.theme) b.classList.add("on");
  b.onclick = () => {
    document.documentElement.dataset.theme = b.dataset.t;
    try { localStorage.setItem("theme", b.dataset.t); } catch (e) {}
    document.querySelectorAll("#tmenu button").forEach(x => x.classList.toggle("on", x === b));
    $("#tmenu").hidden = true;
  };
});
$("#qform").onsubmit = (e) => { e.preventDefault(); const v = $("#q").value.trim(); if (v) location.hash = `#/s?q=${encodeURIComponent(v)}`; };

function parse() {
  const h = location.hash.replace(/^#\/?/, "");
  const [path, qs] = h.split("?");
  return { parts: path.split("/").filter(Boolean).map(decodeURIComponent), q: new URLSearchParams(qs || "") };
}

async function route() {
  const { parts, q } = parse();
  window.scrollTo(0, 0);
  try {
    if (!parts.length) return home();
    if (parts[0] === "b") return reader(parts[1], +(parts[2] || 1), q);
    if (parts[0] === "s") return search(q.get("q") || "", q.get("b"));
    if (parts[0] === "abwab") return abwabPage();
    if (parts[0] === "about") return about();
    if (parts[0] === "notes") return notesPage();
    if (parts[0] === "basket") return basketPage(q);
    if (parts[0] === "sh") return shuruhView(parts[1], +parts[2]);
    if (parts[0] === "m") return maqamat(q.get("q") || "");
    home();
  } catch (e) { app.innerHTML = `<p class="center muted">یہ صفحہ نہیں کھل سکا۔</p>`; console.error(e); }
}

function home() {
  document.title = "خزانۃ الاحناف";
  app.innerHTML = `<h2>فقہ حنفی · کتاب الطہارۃ (نمونہ)</h2>
  <p class="muted">ہدایہ کی کتاب الطہارات اپنی شروح اور ردالمحتار کے ساتھ۔ کسی عبارت پر کلک کریں تو دوسری کتابوں میں اسی بحث کے مقامات سامنے آ جائیں گے۔</p>
  <div class="grid">${BOOKS.map(b => `<a class="card" href="#/b/${b.id}/1">
    <div class="t">${esc(b.title)}</div>
    <div><span class="ar" style="font-size:18px">${esc(b.author)}</span> <span class="muted">(م ${urNum(b.death)}ھ)</span></div>
    <div class="muted small"><span class="ar" style="font-size:16px">${esc(b.role)}</span><span class="badge">${urNum(b.count)} صفحات</span>${b.partial ? '<span class="badge">جاری</span>' : ""}</div></a>`).join("")}</div>`;
}

async function abwabPage() {
  document.title = "ابواب · خزانۃ الاحناف";
  app.innerHTML = `<h2>ابواب کا نقشہ</h2><p class="muted">ہر باب ہر کتاب میں کہاں ہے، یہ خودکار طریقے سے عنوانات ملا کر بنایا گیا ہے۔</p>
  <table class="ab"><tr><th>باب</th>${BOOKS.map(b => `<th class="ar">${esc(b.title)}</th>`).join("")}</tr>
  ${ABWAB.map(a => `<tr><td>${esc(a.name)}</td>${BOOKS.map(b => { const x = a.at[b.id]; return `<td>${x ? `<a href="#/b/${b.id}/${x[1] + 1}">${esc(x[0])}</a>` : "—"}</td>`; }).join("")}</tr>`).join("")}</table>`;
}

function about() {
  document.title = "تعارف · خزانۃ الاحناف";
  app.innerHTML = `<h2>تعارف</h2>
  <p>خزانۃ الاحناف اہلِ سنت و جماعت کی حنفی کتب کا مفت آن لائن مکتبہ ہے۔ اس میں صرف اہلِ سنت کی معتبر کتب شامل کی جاتی ہیں۔</p>
  <p>یہ نمونہ ہے: ہدایہ کی کتاب الطہارات، عنایہ، فتح القدیر، بنایہ اور ردالمحتار۔ متن الجامع کے کتب خانے (مکتبۃ المسجد النبوی کے نسخے) سے خودکار طریقے سے لیا گیا ہے، اس لیے اس میں غلطیاں ہو سکتی ہیں۔ ہر صفحے پر «غلطی بتائیں» کا بٹن ہے۔</p>
  <p>«مشابہ مباحث» کا پینل خودکار ہے: عبارتوں کی لفظی مشابہت سے دوسری کتابوں کے مقامات دکھاتا ہے۔ کوئی ربط غلط لگے تو اسے بھی بتائیں۔</p>`;
}

const MODES = { t: "متن", ts: "متن و اصل", s: "اصل" };
async function reader(id, n, q) {
  const data = await book(id);
  const meta = data.meta, total = data.pages.length;
  n = Math.min(Math.max(1, n || 1), total);
  const mode = q.get("m") || localStorage.getItem("mode") || "t";
  const rx = q.get("h") ? makeRx(q.get("h")) : null;
  const pg = data.pages[n - 1];
  document.title = `${meta.title} · خزانۃ الاحناف`;
  const tocOpts = data.toc.map(([t, i]) => `<option value="${i + 1}" ${i + 1 <= n ? "data-past" : ""}>${esc(t.slice(0, 60))}</option>`).join("");
  const go = (k) => `#/b/${id}/${k}${mode !== "t" ? `?m=${mode}` : ""}`;
  app.innerHTML = `<div class="bar">
    <a href="#/">کتب</a> ‹ <b class="ar" style="font-size:20px">${esc(meta.title)}</b>
    <select id="toc"><option value="">فہرست</option>${tocOpts}</select>
    <a class="btn" href="${go(Math.max(1, n - 1))}">→ پچھلا</a>
    <span>صفحہ <input id="pn" type="number" min="1" max="${total}" value="${n}" style="width:70px"> / ${urNum(total)}</span>
    <a class="btn" href="${go(Math.min(total, n + 1))}">اگلا ←</a>
    <button class="btn" id="bm">${store.get("bookmarks")[`${id}/${n}`] ? "★ نشان لگا ہے" : "☆ نشان لگائیں"}</button>
    <form id="inq" class="inq"><input placeholder="اس کتاب میں تلاش" class="ar"></form>
    <span class="seg">${Object.entries(MODES).map(([k, v]) => `<button data-m="${k}" class="${k === mode ? "on" : ""}">${v}</button>`).join("")}</span>
  </div>
  <div class="reader ${mode === "ts" ? "scanmode" : mode === "s" ? "onlyscan" : ""}">
    <section class="textcol"><div class="page ptext" id="ptext">${pg.t.map((p, j) => `<p data-j="${j}" data-m="${pg.m ? pg.m[j] : j}" class="${/^\s*[\(\[«]?\s*(كتاب|باب|فصل|مطلب)/.test(p) && p.length < 70 ? "h" : ""} ${pg.m && data.ms[pg.m[j]] && data.ms[pg.m[j]][0] === n - 1 && data.ms[pg.m[j]][1] === j ? "m0" : ""}">${hl(p, rx)}</p>`).join("") || '<p class="muted">اس صفحے پر متن نہیں۔</p>'}
      <div class="pmeta"><span><span class="ar" style="font-size:16px">${esc(meta.edition)}</span> · ${jsLoc(meta, pg)}</span>
      <span><a href="${meta.aljam3}" target="_blank" rel="noopener">الجامع پر ماخذ</a> · <a href="#" id="rep">غلطی بتائیں</a></span></div></div></section>
    ${mode !== "t" ? `<section class="scan" id="scan"><p class="muted">اصل صفحہ لوڈ ہو رہا ہے…</p></section>` : ""}
    <aside class="side" id="side"></aside>
  </div>`;
  const toc = $("#toc"); const past = [...toc.querySelectorAll("option[data-past]")].pop(); if (past) past.selected = true;
  toc.onchange = () => { if (toc.value) location.hash = go(toc.value); };
  $("#pn").onchange = (e) => { location.hash = go(e.target.value); };
  document.querySelectorAll(".seg button").forEach(b => b.onclick = () => { localStorage.setItem("mode", b.dataset.m); location.hash = `#/b/${id}/${n}?m=${b.dataset.m}`; });
  $("#rep").onclick = (e) => { e.preventDefault(); report(meta, pg, ""); };
  const pick = (m) => {
    document.querySelectorAll("#ptext p.sel").forEach(x => x.classList.remove("sel"));
    document.querySelectorAll(`#ptext p[data-m="${m}"]`).forEach(x => x.classList.add("sel"));
    similar(id, m);
  };
  document.querySelectorAll("#ptext p[data-j]").forEach(p => p.onclick = () => { if (!String(getSelection() || "").trim()) pick(+p.dataset.m); });
  if (q.get("mm")) { pick(+q.get("mm")); const f = $(`#ptext p[data-m="${q.get("mm")}"]`); if (f) f.scrollIntoView({ block: "center" }); }
  $("#bm").onclick = () => {
    const b = store.get("bookmarks"), k = `${id}/${n}`;
    if (b[k]) delete b[k]; else b[k] = { title: meta.title, page: n, at: Date.now() };
    store.set("bookmarks", b); $("#bm").textContent = b[k] ? "★ نشان لگا ہے" : "☆ نشان لگائیں";
  };
  $("#inq").onsubmit = (e) => { e.preventDefault(); const v = $("#inq input").value.trim(); if (v) location.hash = `#/s?q=${encodeURIComponent(v)}&b=${id}`; };
  babPanel(id, n - 1);
  hookSelection(id, data, n - 1);
  if (mode !== "t") scan(meta, pg.p);
}

function noteBox(k) {
  setTimeout(() => { const t = $("#note"); if (t) t.onchange = () => { const n = store.get("notes"); if (t.value.trim()) n[k] = { text: t.value, at: Date.now() }; else delete n[k]; store.set("notes", n); }; });
  return `<h3>میری یادداشت</h3><textarea id="note" rows="3" class="notebox" placeholder="اس صفحے پر اپنی یادداشت لکھیں">${esc((store.get("notes")[k] || {}).text || "")}</textarea>`;
}

function notesPage() {
  document.title = "یادداشتیں · خزانۃ الاحناف";
  const bm = Object.entries(store.get("bookmarks")).sort((a, b) => b[1].at - a[1].at);
  const nt = Object.entries(store.get("notes")).sort((a, b) => b[1].at - a[1].at);
  const title = (k) => { const b = BOOKS.find(x => x.id === k.split("/")[0]); return b ? b.title : k; };
  app.innerHTML = `<h2>نشانات اور یادداشتیں</h2><p class="muted">یہ صرف آپ کے اسی براؤزر میں محفوظ ہیں۔</p>
  <h3>نشانات</h3>${bm.map(([k]) => `<div class="hit"><a href="#/b/${k}">${esc(title(k))} · صفحہ ${urNum(k.split("/")[1])}</a></div>`).join("") || '<p class="muted">کوئی نشان نہیں۔</p>'}
  <h3>یادداشتیں</h3>${nt.map(([k, v]) => `<div class="hit"><a href="#/b/${k}">${esc(title(k))} · صفحہ ${urNum(k.split("/")[1])}</a><div>${esc(v.text)}</div></div>`).join("") || '<p class="muted">کوئی یادداشت نہیں۔</p>'}`;
}

// مقامات: where a topic is discussed in each book (bab / fasl / matlab + jild and page)
async function maqamat(qs) {
  document.title = "مقامات · خزانۃ الاحناف";
  app.innerHTML = `<h2>مقامات</h2><p class="muted">مسئلہ یا موضوع عربی میں لکھیں، ہر کتاب میں اس کے باب، فصل یا مطلب اور جلد و صفحہ سامنے آ جائیں گے۔</p>
  <form id="mform" class="mform"><input id="mq" class="ar" value="${esc(qs)}" placeholder="مثلاً: مسح الخف، الماء المستعمل"><button class="pri">تلاش</button></form><div id="mres"></div>`;
  $("#mform").onsubmit = (e) => { e.preventDefault(); const v = $("#mq").value.trim(); if (v) location.hash = `#/m?q=${encodeURIComponent(v)}`; };
  const words = norm(qs).split(/\s+/).filter(w => w.length > 1);
  if (!words.length) return;
  const res = $("#mres"); res.innerHTML = `<p class="muted">کتابیں پڑھی جا رہی ہیں…</p>`;
  const rxs = words.map(w => makeRx(w)), phrase = makeRx(qs);
  const score = (t) => { let k = 0; for (const r of rxs) { r.lastIndex = 0; if (r.test(t)) k++; } return k; };
  const out = [];
  for (const b of BOOKS) {
    const d = await book(b.id); const toc = d.toc;
    const secOf = (pi) => { let s = -1; for (let i = 0; i < toc.length && toc[i][1] <= pi; i++) s = i; return s; };
    const rows = {}; const keyOf = (si) => si < 0 ? "—" : norm(toc[si][0]).replace(/[^\u0621-\u064A ]/g, "").trim();
    const get = (si) => { const k = keyOf(si); return rows[k] || (rows[k] = { head: si < 0 ? "" : toc[si][0], pi: si < 0 ? 0 : toc[si][1], hk: 0, n: 0, first: -1, snip: "" }); };
    toc.forEach(([t, pi], i) => { const k = score(t); if (k) { const r = get(i); r.hk = Math.max(r.hk, k); } });
    d.pages.forEach((pg, pi) => pg.t.forEach(t => {
      if (score(t) < words.length) return;
      const r = get(secOf(pi)); if (r.first < 0) { r.first = pi; r.snip = norm(t).includes(norm(r.head || "\u0000")) || norm(r.head).includes(norm(t)) ? "" : t; } r.n++;
    }));
    const list = Object.values(rows).filter(r => r.n || r.hk).sort((a, c) => (c.hk * 10 + Math.min(c.n, 9)) - (a.hk * 10 + Math.min(a.n, 9))).slice(0, 6);
    if (list.length) out.push([b, d, list]);
  }
  const cut = (t) => { rxs[0].lastIndex = 0; const m = rxs[0].exec(t); const i = m ? Math.max(0, m.index - 60) : 0; return (i ? "… " : "") + t.slice(i, i + 170) + (t.length > i + 170 ? " …" : ""); };
  const dth = LANG === "ar" ? "ت" : "م";
  const hlx = (t) => { let h = esc(t); for (const r of rxs) { r.lastIndex = 0; h = h.replace(r, m => `<mark>${m}</mark>`); } return h; };
  res.innerHTML = out.map(([b, d, list]) => `<section class="mbook"><div class="mhead"><b class="ar">${esc(b.title)}</b><div class="muted small ar">${esc(b.author)} (${dth} ${urNum(b.death)}ھ)</div></div>
    ${list.map(r => { const go = r.n ? r.first : r.pi; const pg = d.pages[go];
      return `<a class="mrow" href="#/b/${b.id}/${go + 1}?h=${encodeURIComponent(qs)}"><span class="mtx"><span class="ar mh">${r.head ? hlx(r.head) : "—"}</span>${r.snip ? `<span class="ar msn">${hlx(cut(r.snip))}</span>` : ""}</span>
      <span class="mloc">${jsLoc(d.meta, pg)}${r.n > 1 ? ` · ${urNum(r.n)} جگہ` : ""}</span></a>`; }).join("")}</section>`).join("")
    || `<p class="muted">کچھ نہیں ملا۔</p>`;
}

// bab-level panel: the same bab in the other books
function babPanel(id, idx) {
  let cur = null;
  for (const a of ABWAB) { const x = a.at[id]; if (x && x[1] <= idx && (!cur || x[1] > cur.at[id][1])) cur = a; }
  const others = cur ? BOOKS.filter(b => b.id !== id && cur.at[b.id]) : [];
  const nk = `${id}/${idx + 1}`;
  $("#side").innerHTML = noteBox(nk) + `<h3>مشابہ مباحث</h3><div class="note">خودکار · کسی عبارت پر کلک کریں تو اس کے مشابہ مقامات یہاں آئیں گے</div>
  ${cur ? `<div class="b"><b>باب: ${esc(cur.name)}</b></div>${others.map(b => `<div class="sitem"><a class="ar" style="font-size:17px" href="#/b/${b.id}/${cur.at[b.id][1] + 1}">${esc(b.title)}</a><div class="b ar">${esc(cur.at[b.id][0])}</div></div>`).join("") || '<p class="muted small">دوسری کتابوں میں یہ باب نہیں ملا۔</p>'}` : '<p class="muted small">اس صفحے کا باب طے نہیں ہو سکا۔</p>'}`;
}

async function similar(id, m) {
  const side = $("#side");
  side.innerHTML = `<h3>مشابہ مباحث</h3><div class="note">خودکار · لوڈ ہو رہا ہے…</div>`;
  const sm = await sims(id), d0 = await book(id), sh = await shuruhPanelBits(id, m);
  const ps = maslaParas(d0, m), whole = ps.map(x => x[2]).join(" ");
  const tools = `<div class="mbox"><b>یہ مسئلہ</b> <span class="small muted">${maslaLoc(d0, m)} · ${urNum(ps.length)} پیراگراف${ps.length && ps[ps.length - 1][0] !== ps[0][0] ? " · اگلے صفحے تک جاری" : ""}</span>
    <div class="row small"><button id="ccite">حوالہ نقل</button><button id="cbask">ذخیرۂ مطالعہ میں ڈالیں</button><button id="cset">حوالے کا انداز</button></div></div>`;
  const hits = sm[String(m)] || [];
  const rows = await Promise.all(hits.map(async ([bid, mm, s]) => {
    const d = await book(bid); const b = BOOKS.find(x => x.id === bid); if (!d.ms || !d.ms[mm]) return "";
    return `<div class="sitem"><a href="#/b/${bid}/${d.ms[mm][0] + 1}?mm=${mm}">${esc(b ? b.title : bid)} · ${maslaLoc(d, mm)}</a>
      <div class="x">${esc(maslaText(d, mm).slice(0, 300))}…</div>
      <button class="bad" data-r="${bid}|${mm}">غلط ربط بتائیں</button></div>`;
  }));
  side.innerHTML = tools + sh + `<h3>مشابہ مباحث</h3><div class="note">خودکار · مسئلہ بہ مسئلہ لفظی مشابہت سے، نظرِ ثانی کے بغیر</div>
    ${rows.join("") || '<p class="muted small">اس مسئلے کے مشابہ مقامات نہیں ملے۔</p>'}
    <p><a href="#" id="back" class="small">باب کے مقامات دیکھیں</a></p>`;
  translate && LANG === "ar" && translate(side);
  $("#back").onclick = (e) => { e.preventDefault(); babPanel(id, ps.length ? ps[0][0] : 0); };
  const pa = ps.length ? ps[0][0] : 0, pz = ps.length ? ps[ps.length - 1][0] : 0;
  $("#ccite").onclick = () => copyCite(d0, pa, whole, pz);
  $("#cbask").onclick = () => addDialog(id, d0, pa, whole, pz);
  $("#cset").onclick = citeSettings;
  side.querySelectorAll(".bad").forEach(b => b.onclick = () => report(d0.meta, d0.pages[pa], `غلط ربط: ${b.dataset.r}`));
}

let pdfjs = null; const pdfDocs = {};
async function scan(meta, pageNo) {
  const box = $("#scan");
  const fail = () => { box.innerHTML = `<p class="muted">اصل صفحہ یہاں نہیں کھل سکا۔</p><p><a href="${meta.aljam3}" target="_blank" rel="noopener">الجامع پر اصل نسخہ کھولیں</a></p>`; };
  try {
    if (!pdfjs) {
      await new Promise((ok, no) => { const s = document.createElement("script"); s.src = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"; s.onload = ok; s.onerror = no; document.head.appendChild(s); });
      pdfjs = window.pdfjsLib; pdfjs.GlobalWorkerOptions.workerSrc = "https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
    }
    const doc = await (pdfDocs[meta.id] || (pdfDocs[meta.id] = pdfjs.getDocument({ url: meta.pdf, disableAutoFetch: true, disableStream: true, rangeChunkSize: 262144 }).promise));
    const page = await doc.getPage(Math.min(pageNo, doc.numPages));
    const vp = page.getViewport({ scale: 1.6 });
    const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
    await page.render({ canvasContext: c.getContext("2d"), viewport: vp }).promise;
    box.innerHTML = ""; box.appendChild(c);
  } catch (e) { console.warn(e); delete pdfDocs[meta.id]; fail(); }
}

async function search(qs, only) {
  $("#q").value = qs;
  document.title = `تلاش: ${qs} · خزانۃ الاحناف`;
  const rx = makeRx(qs);
  if (!rx || norm(qs).trim().length < 2) { app.innerHTML = `<p class="muted">کم از کم دو حرف لکھیں۔</p>`; return; }
  const ob = only && BOOKS.find(x => x.id === only);
  app.innerHTML = `<h2>تلاش: <span class="ar">${esc(qs)}</span>${ob ? ` <span class="badge">${esc(ob.title)}</span> <a class="small" href="#/s?q=${encodeURIComponent(qs)}">سب کتب میں</a>` : ""}</h2><p class="muted" id="st">کتابیں پڑھی جا رہی ہیں…</p><div id="res"></div>`;
  const res = $("#res"); let count = 0; const per = [];
  for (const b of BOOKS.filter(x => !only || x.id === only)) {
    const d = await book(b.id); const hits = [];
    d.pages.forEach((pg, i) => pg.t.forEach(t => { rx.lastIndex = 0; if (rx.test(t)) hits.push([i, t]); }));
    count += hits.length; per.push([b, hits]);
    $("#st").textContent = `${urNum(count)} مقامات ملے`;
  }
  res.innerHTML = per.filter(x => x[1].length).map(([b, hits]) => `<h3><span class="ar">${esc(b.title)}</span> <span class="badge">${urNum(hits.length)}</span></h3>
    ${hits.slice(0, 40).map(([i, t]) => { rx.lastIndex = 0; const m = rx.exec(t); const at = m ? Math.max(0, m.index - 90) : 0;
      return `<div class="hit"><a href="#/b/${b.id}/${i + 1}?h=${encodeURIComponent(qs)}">صفحہ ${urNum(i + 1)}</a><div class="snip">${at ? "… " : ""}${hl(t.slice(at, at + 260), rx)} …</div></div>`; }).join("")}
    ${hits.length > 40 ? `<p class="muted small">مزید ${urNum(hits.length - 40)} مقامات</p>` : ""}`).join("") || `<p class="muted">کچھ نہیں ملا۔</p>`;
}

function report(meta, pg, extra) {
  const dlg = $("#report");
  $("#repwhere").textContent = `${meta.title} · اصل صفحہ ${urNum(pg.p)}${extra ? " · " + extra : ""}`;
  $("#repold").value = (window.getSelection() + "").trim(); $("#repnew").value = ""; $("#repnote").textContent = "";
  dlg.showModal();
  $("#repsend").onclick = async (e) => {
    const r = { book: meta.id, page: pg.p, old: $("#repold").value, new: $("#repnew").value, extra, at: new Date().toISOString() };
    if (REPORT_URL) { e.preventDefault(); try { await fetch(REPORT_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) }); dlg.close(); } catch (x) { $("#repnote").textContent = "رپورٹ نہیں جا سکی، دوبارہ کوشش کریں۔"; } return; }
    e.preventDefault();
    try { const a = JSON.parse(localStorage.getItem("reports") || "[]"); a.push(r); localStorage.setItem("reports", JSON.stringify(a)); } catch (x) {}
    $("#repnote").textContent = "شکریہ۔ رپورٹ بھیجنے کا نظام جلد چالو ہوگا، تب تک یہ رپورٹ آپ کے آلے پر محفوظ ہے۔";
  };
}

Promise.all([getJSON("data/books.json"), getJSON("data/abwab.json")]).then(([b, a]) => { BOOKS = b; ABWAB = a; addEventListener("hashchange", route); route(); })
  .catch(() => { app.innerHTML = `<p class="center muted">کتابوں کا ڈیٹا ابھی تیار نہیں ہوا۔</p>`; });
