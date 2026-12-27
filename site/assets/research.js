"use strict";
// Researcher tools: citation copy, research basket, matn with all its shuruh side by side.

// ---------- masla units ----------
function maslaParas(d, m) {
  const out = []; if (!d.ms || !d.ms[m]) return out;
  let [pi, j] = d.ms[m];
  for (; pi < d.pages.length; pi++, j = 0) {
    const pg = d.pages[pi];
    for (; j < pg.t.length; j++) { if (pg.m[j] !== m) return out; out.push([pi, j, pg.t[j]]); }
  }
  return out;
}
function locOf(d, ps) {
  if (!ps.length) return ""; const a = d.pages[ps[0][0]], b = d.pages[ps[ps.length - 1][0]], na = a.n || a.p, nb = b.n || b.p;
  return `ج ${urNum(d.meta.jild || 1)} ص ${urNum(na)}${nb !== na ? "–" + urNum(nb) : ""}`;
}
const maslaText = (d, m) => maslaParas(d, m).map(x => x[2]).join(" ");
function maslaLoc(d, m) {
  const ps = maslaParas(d, m); if (!ps.length) return "";
  const a = d.pages[ps[0][0]], b = d.pages[ps[ps.length - 1][0]];
  const na = a.n || a.p, nb = b.n || b.p;
  return `ج ${urNum(d.meta.jild || 1)} ص ${urNum(na)}${nb !== na ? "–" + urNum(nb) : ""}`;
}

// ---------- citation ----------
const CITE_FMTS = {
  saylani: { name: "سیلانی انداز", tpl: "{مصنف} (المتوفی: {وفات}ھ) فرماتے ہیں: \"{عبارت}\". ترجمہ: ... ({کتاب}، ج {جلد}، ص {صفحہ}، مطبوعہ {ناشر})" },
  arabi: { name: "عربی تحقیقی انداز", tpl: "\"{عبارت}\" ({مصنف}، {کتاب}، {ناشر}، {جلد}/{صفحہ})" },
  short: { name: "مختصر", tpl: "{کتاب}، ج {جلد}، ص {صفحہ}" },
  custom: { name: "اپنا انداز", tpl: "" },
};
const citeFmt = () => localStorage.getItem("citefmt") || "saylani";
const citeTpl = (f) => f === "custom" ? (localStorage.getItem("citetpl") || CITE_FMTS.saylani.tpl) : CITE_FMTS[f].tpl;
function headingAt(d, pi) { let h = ""; for (const [t, i] of d.toc) { if (i <= pi) h = t; else break; } return h; }
function citeOf(d, pi, text, pe) {
  const m = d.meta, pg = d.pages[pi], pz = d.pages[pe == null ? pi : pe];
  const sa = pg.n || pg.p, sb = pz.n || pz.p;
  const v = { "عبارت": text.trim(), "کتاب": m.title, "مصنف": m.author, "جلد": m.jild || 1, "صفحہ": sb !== sa ? `${sa}-${sb}` : sa, "ناشر": m.edition, "باب": headingAt(d, pi), "وفات": m.death || "" };
  return citeTpl(citeFmt()).replace(/\{([^}]+)\}/g, (x, k) => k in v ? v[k] : x);
}
function toast(msg) {
  let t = $("#toast"); if (!t) { t = document.createElement("div"); t.id = "toast"; document.body.appendChild(t); }
  t.textContent = LANG === "ar" ? trText(msg) : msg; t.className = "show"; clearTimeout(t._h); t._h = setTimeout(() => t.className = "", 1800);
}
async function copyCite(d, pi, text, pe) {
  const c = citeOf(d, pi, text, pe);
  try { await navigator.clipboard.writeText(c); toast("حوالہ نقل ہو گیا"); } catch (e) { prompt("حوالہ", c); }
}
function citeSettings() {
  const dlg = document.createElement("dialog"); dlg.className = "rdlg";
  const f = citeFmt();
  dlg.innerHTML = `<h3>حوالے کا انداز</h3>
    ${Object.entries(CITE_FMTS).map(([k, x]) => `<label class="opt"><input type="radio" name="cf" value="${k}" ${k === f ? "checked" : ""}> ${x.name}${x.tpl ? `<div class="ar small muted">${esc(x.tpl)}</div>` : ""}</label>`).join("")}
    <textarea id="ctpl" class="ar" rows="3">${esc(localStorage.getItem("citetpl") || CITE_FMTS.saylani.tpl)}</textarea>
    <p class="small muted">اپنے انداز میں یہ خانے لکھ سکتے ہیں: {عبارت} {کتاب} {مصنف} {وفات} {جلد} {صفحہ} {ناشر} {باب}</p>
    <div class="row"><button class="pri" id="cok">محفوظ کریں</button><button id="cno">بند کریں</button></div>`;
  document.body.appendChild(dlg); LANG === "ar" && translate(dlg); dlg.showModal();
  $("#cok", dlg).onclick = () => {
    localStorage.setItem("citefmt", $("input[name=cf]:checked", dlg).value);
    localStorage.setItem("citetpl", $("#ctpl", dlg).value); dlg.close(); dlg.remove(); toast("محفوظ ہو گیا");
  };
  $("#cno", dlg).onclick = () => { dlg.close(); dlg.remove(); };
}

// ---------- research basket ----------
const basket = { all() { try { return JSON.parse(localStorage.getItem("basket") || "[]"); } catch (e) { return []; } }, save(a) { localStorage.setItem("basket", JSON.stringify(a)); } };
function babOf(id, pi) {
  let cur = null;
  for (const a of ABWAB) { const x = a.at[id]; if (x && x[1] <= pi && (!cur || x[1] > cur.at[id][1])) cur = a; }
  return cur ? cur.name : "";
}
const cleanHead = (h) => h.replace(/^\s*[\(\[«]+|[\)\]»]+\s*$/g, "").replace(/^كتاب الطهار[ةه]\s*\/\s*/, "").trim();
function askBasket(id, d, pi, text, x, y) {
  closePop();
  const pop = document.createElement("div"); pop.id = "selpop";
  pop.innerHTML = `<span>ذخیرۂ مطالعہ میں ڈالنا ہے؟</span><button class="pri" data-a="y">ہاں</button><button data-a="c">حوالہ نقل</button><button data-a="n">نہیں</button>`;
  pop.style.top = (y + window.scrollY + 10) + "px"; pop.style.left = Math.max(8, Math.min(x - 120, innerWidth - 330)) + "px";
  document.body.appendChild(pop); LANG === "ar" && translate(pop);
  pop.onmousedown = (e) => e.preventDefault();
  pop.querySelector("[data-a=y]").onclick = () => { closePop(); addDialog(id, d, pi, text); };
  pop.querySelector("[data-a=c]").onclick = () => { closePop(); copyCite(d, pi, text); };
  pop.querySelector("[data-a=n]").onclick = closePop;
}
function closePop() { const p = $("#selpop"); if (p) p.remove(); }
function addDialog(id, d, pi, text, pe, m) {
  const items = basket.all();
  const bs = [...new Set(items.map(i => i.basket))], subs = [...new Set(items.map(i => i.sub).filter(Boolean))];
  const sugB = babOf(id, pi) || cleanHead(headingAt(d, pi)) || "عمومی", sugS = cleanHead(headingAt(d, pi));
  const dlg = document.createElement("dialog"); dlg.className = "rdlg";
  dlg.innerHTML = `<h3>ذخیرۂ مطالعہ میں ڈالیں</h3>
    <div class="ar quote">${esc(text.slice(0, 400))}${text.length > 400 ? " …" : ""}</div>
    <label>عنوان <input id="bb" list="bbl" value="${esc(bs.includes(sugB) ? sugB : sugB)}"></label>
    <datalist id="bbl">${bs.map(b => `<option value="${esc(b)}">`).join("")}</datalist>
    <div class="chips">${[...new Set([sugB, ...bs])].slice(0, 8).map(b => `<button class="chip" data-b="${esc(b)}">${esc(b)}</button>`).join("")}</div>
    <label>ذیلی عنوان <input id="bs" class="ar" list="bsl" value="${esc(sugS)}"></label>
    <datalist id="bsl">${subs.map(b => `<option value="${esc(b)}">`).join("")}</datalist>
    <label>یادداشت <input id="bn" placeholder="اختیاری"></label>
    <p class="small muted">عنوان اور ذیلی عنوان کتاب کے باب اور فصل سے تجویز کیے گئے ہیں، بدل سکتے ہیں۔</p>
    <div class="row"><button class="pri" id="bok">ڈال دیں</button><button id="bno">رہنے دیں</button></div>`;
  document.body.appendChild(dlg); LANG === "ar" && translate(dlg); dlg.showModal();
  dlg.querySelectorAll(".chip").forEach(c => c.onclick = () => { $("#bb", dlg).value = c.dataset.b; });
  $("#bno", dlg).onclick = () => { dlg.close(); dlg.remove(); };
  $("#bok", dlg).onclick = () => {
    const pg = d.pages[pi], all = basket.all();
    all.push({ id: Date.now(), book: id, pi, pe: pe == null ? pi : pe, m: m == null ? null : m, text: text.trim(), basket: $("#bb", dlg).value.trim() || "عمومی", sub: $("#bs", dlg).value.trim(), note: $("#bn", dlg).value.trim(), at: Date.now() });
    basket.save(all); dlg.close(); dlg.remove(); toast("ذخیرۂ مطالعہ میں ڈال دیا");
  };
}
function hookSelection(id, d, pi) {
  const el = $("#ptext"); if (!el) return;
  el.addEventListener("mouseup", () => setTimeout(() => {
    const s = getSelection(), t = s ? s.toString().trim() : "";
    if (t.length < 4 || !el.contains(s.anchorNode)) return;
    const r = s.getRangeAt(0).getBoundingClientRect(); askBasket(id, d, pi, t, r.left + r.width / 2, r.bottom);
  }, 10));
  document.addEventListener("mousedown", (e) => { if (!e.target.closest("#selpop")) closePop(); }, { once: true });
}
async function basketPage(q) {
  document.title = "ذخیرۂ مطالعہ · خزانۃ الاحناف";
  const all = basket.all(), fb = q.get("k") || "", fs = q.get("s") || "";
  const counts = {}; all.forEach(i => counts[i.basket] = (counts[i.basket] || 0) + 1);
  const inB = fb ? all.filter(i => i.basket === fb) : all;
  const subs = {}; inB.forEach(i => { if (i.sub) subs[i.sub] = (subs[i.sub] || 0) + 1; });
  const list = fs ? inB.filter(i => i.sub === fs) : inB;
  const books = {}; for (const i of list) books[i.book] = await book(i.book);
  const link = (k, s) => `#/basket${k || s ? "?" : ""}${k ? "k=" + encodeURIComponent(k) : ""}${s ? "&s=" + encodeURIComponent(s) : ""}`;
  app.innerHTML = `<h2>ذخیرۂ مطالعہ</h2>
    <p class="muted">کتاب پڑھتے ہوئے عبارت منتخب کریں تو اسے یہاں ڈال سکتے ہیں۔ یہ سب اسی براؤزر میں محفوظ رہتا ہے۔</p>
    <div class="chips"><a class="chip ${fb ? "" : "on"}" href="#/basket">سب (${urNum(all.length)})</a>${Object.entries(counts).map(([k, n]) => `<a class="chip ${k === fb ? "on" : ""}" href="${link(k)}">${esc(k)} (${urNum(n)})</a>`).join("")}</div>
    ${Object.keys(subs).length ? `<div class="chips sub">${Object.entries(subs).map(([k, n]) => `<a class="chip ar ${k === fs ? "on" : ""}" href="${link(fb, k)}">${esc(k)} (${urNum(n)})</a>`).join("")}</div>` : ""}
    <div class="row"><button id="xw" class="pri">ورڈ میں نکالیں</button><button id="xp">پی ڈی ایف (پرنٹ)</button><button id="cs">حوالے کا انداز</button></div>
    <div id="blist">${list.map(i => { const d = books[i.book]; return `<div class="bitem" data-i="${i.id}">
      <div class="bh"><b>${esc(i.basket)}</b>${i.sub ? ` › <span class="ar">${esc(i.sub)}</span>` : ""}</div>
      <div class="ar quote">${esc(i.text)}</div>${i.note ? `<div class="small">${esc(i.note)}</div>` : ""}
      <div class="ar cite">${esc(CITE_FMTS.short.tpl.replace("{کتاب}", d.meta.title).replace("{جلد}", d.meta.jild || 1).replace("{صفحہ}", citeOf(d, i.pi, "", i.pe).match(/ص ([\d-]+)/) ? citeOf(d, i.pi, "", i.pe).match(/ص ([\d-]+)/)[1] : ""))}</div>
      <div class="row small"><a href="#/b/${i.book}/${i.pi + 1}${i.m != null ? "?mm=" + i.m : ""}">کتاب میں دیکھیں</a><button data-c="${i.id}">حوالہ نقل</button><button data-d="${i.id}" class="bad">نکال دیں</button></div></div>`; }).join("") || '<p class="muted">ذخیرۂ مطالعہ ابھی خالی ہے۔</p>'}</div>`;
  const byId = (x) => list.find(i => String(i.id) === x);
  app.querySelectorAll("[data-c]").forEach(b => b.onclick = () => { const i = byId(b.dataset.c); copyCite(books[i.book], i.pi, i.text, i.pe); });
  app.querySelectorAll("[data-d]").forEach(b => b.onclick = () => { basket.save(basket.all().filter(i => String(i.id) !== b.dataset.d)); route(); });
  $("#cs").onclick = citeSettings;
  $("#xp").onclick = () => print();
  $("#xw").onclick = () => {
    const groups = {}; list.forEach(i => { const k = i.basket + (i.sub ? " › " + i.sub : ""); (groups[k] = groups[k] || []).push(i); });
    const body = Object.entries(groups).map(([k, arr]) => `<h2 style="font-family:'Jameel Noori Nastaleeq'">${esc(k)}</h2>` + arr.map(i =>
      `<p style="font-family:'Trad Arabic Bold Unicode';font-size:16pt">${esc(citeOf(books[i.book], i.pi, i.text, i.pe))}</p>${i.note ? `<p style="font-family:'Jameel Noori Nastaleeq'">${esc(i.note)}</p>` : ""}`).join("")).join("");
    const html = `<html xmlns:w="urn:schemas-microsoft-com:office:word"><head><meta charset="utf-8"><title>ذخیرۂ مطالعہ</title></head><body dir="rtl" lang="ar">${body}</body></html>`;
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff" + html], { type: "application/msword" }));
    a.download = `ذخیرۂ-مطالعہ${fb ? "-" + fb : ""}.doc`; a.click();
  };
}

// ---------- matn with all its shuruh ----------
const shuruhIdx = (id) => getJSON(`data/shuruh/${id}.json`).catch(() => ({}));
const shuruhOf = (id) => BOOKS.filter(b => b.sharh_of === id);
async function shuruhPanelBits(id, m) {
  if (!shuruhOf(id).length) return "";
  const idx = await shuruhIdx(id), hit = idx[String(m)] || {};
  const n = Object.keys(hit).length;
  return `<div class="shbox"><b>اس مسئلے کی شروح</b> <span class="small muted">(${urNum(n)} شروح میں ملا)</span>
    ${n ? `<p><a class="btn pri" href="#/sh/${id}/${m}">سب شروح ساتھ ساتھ کھولیں</a></p>` : '<p class="small muted">شروح میں اس کی جگہ نہیں ملی۔</p>'}</div>`;
}
async function shuruhView(id, m) {
  const d = await book(id), idx = await shuruhIdx(id), hit = idx[String(m)] || {};
  document.title = `شروح · ${d.meta.title} · خزانۃ الاحناف`;
  const col = async (bid, mm, isMatn) => {
    const b = await book(bid); let ps = maslaParas(b, mm);
    if (!isMatn && ps.map(x => x[2]).join(" ").length < 300 && b.ms[mm + 1]) ps = ps.concat(maslaParas(b, mm + 1));
    return `<section class="shcol"><div class="shh"><b class="ar">${esc(b.meta.title)}</b><span class="small muted">${isMatn ? "متن" : esc(b.meta.author)} · ${locOf(b, ps)}</span>
      <a class="small" href="#/b/${bid}/${ps[0][0] + 1}?mm=${mm}">کتاب میں کھولیں</a></div>
      <div class="ptext shp">${ps.map(x => `<p>${esc(x[2])}</p>`).join("")}</div></section>`;
  };
  const cols = [await col(id, m, true)];
  for (const b of shuruhOf(id)) { const h = hit[b.id]; cols.push(h ? await col(b.id, h[0], false) : `<section class="shcol"><div class="shh"><b class="ar">${esc(b.title)}</b></div><p class="muted small">یہاں اس مسئلے کی جگہ نہیں ملی۔</p></section>`); }
  app.innerHTML = `<div class="bar"><a href="#/b/${id}/${d.ms[m][0] + 1}?mm=${m}">← واپس ${esc(d.meta.title)}</a> <span class="muted small">متن کا ایک مسئلہ اور اس کی شروح میں وہی مسئلہ · خودکار ملاپ، نظرِ ثانی کے بغیر</span></div>
    <div class="shgrid" style="grid-template-columns:repeat(${cols.length},minmax(260px,1fr))">${cols.join("")}</div>`;
}
