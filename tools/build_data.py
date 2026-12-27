"""Download the pilot books' text (Aljam3 / ieasybooks prophet-mosque-library TXT),
cut out Kitab al-Taharah, split into pages and paragraphs, detect headings,
map headings to common abwab and compute "similar passages" across books.

Run in GitHub Actions:  python tools/build_data.py
Writes data/*.json (committed back to the repo by the workflow).
"""
import json, os, re, sys, urllib.parse, urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC = json.load(open(os.path.join(ROOT, "tools", "sources.json"), encoding="utf-8"))
OUT = os.path.join(ROOT, "data")
CACHE = os.path.join(ROOT, ".cache")
BASE = "https://huggingface.co/datasets/ieasybooks-org/prophet-mosque-library/resolve/main"
os.makedirs(OUT, exist_ok=True); os.makedirs(os.path.join(OUT, "sim"), exist_ok=True); os.makedirs(CACHE, exist_ok=True)

def q(s): return urllib.parse.quote(s, safe="=")
def file_url(kind, b): return f"{BASE}/{kind}/{q(SRC['category'])}/{q(b['folder'])}/{b['file']}.{kind}"

def download(b):
    path = os.path.join(CACHE, b["id"] + ".txt")
    if not os.path.exists(path):
        print("download", b["id"], flush=True)
        req = urllib.request.Request(file_url("txt", b), headers={"User-Agent": "khazanat-al-ahnaf-build"})
        with urllib.request.urlopen(req, timeout=300) as r, open(path, "wb") as f:
            f.write(r.read())
    return open(path, encoding="utf-8", errors="replace").read()

SEPS = [("formfeed", re.compile(r"\f")),
        ("page_separator", re.compile(r"\n*PAGE_SEPARATOR\n*")),
        ("dashes", re.compile(r"\n\s*-{5,}\s*\n")),
        ("equals_page", re.compile(r"\n\s*=+\s*\[?\s*\d+\s*\]?\s*=+\s*\n")),
        ("page_marker", re.compile(r"\n\s*\[\s*(?:ص|صفحة|Page)\s*:?\s*\d+\s*\]\s*\n"))]

def split_pages(text, expected):
    best = None
    for name, rx in SEPS:
        parts = rx.split(text)
        if len(parts) > 1:
            score = abs(len(parts) - expected)
            if best is None or score < best[0]:
                best = (score, name, parts)
    if best is None:  # fallback: equal chunks
        n = max(1, expected); size = max(1, len(text) // n)
        return "chunks", [text[i:i + size] for i in range(0, len(text), size)]
    return best[1], best[2]

HEAD = re.compile(r"^\s*[\(\[«]?\s*(كتاب|باب|فصل|مطلب|كتابُ|بابُ|فصلٌ|مَطْلَبٌ)\b")
def is_start(line, key): return len(line.strip()) < 60 and re.match(r"^\s*[\(\[«]?\s*" + re.escape(norm(key)), norm(line))
def is_end(line): return len(line.strip()) < 60 and re.match(r"^\s*[\(\[«]?\s*كتاب\s*الصلاه", norm(line))

def cut_taharah(pages, key):
    start = end = None
    for i, pg in enumerate(pages):
        lines = pg.split("\n")
        if start is None and 3 < i < len(pages) * 0.8 and any(is_start(l, key) for l in lines):
            start = i
        elif start is not None and any(is_end(l) for l in lines):
            end = i; break
    if start is None:
        start = 0
    return start, (end if end is not None else len(pages)), end is None

NUM = re.compile(r"^\s*[-\(\[]?\s*([0-9\u0660-\u0669\u06F0-\u06F9]{1,4})\s*[-\)\]]?\s*$")
def printed_no(page):
    lines = [l for l in page.split("\n") if l.strip()]
    for l in lines[::-1][:3] + lines[:2]:
        m = NUM.match(l)
        if m:
            t = m.group(1).translate(str.maketrans("٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹", "01234567890123456789"))
            return int(t)
    return None

def paragraphs(page):
    blocks = [b.strip() for b in re.split(r"\n\s*\n", page) if b.strip()]
    out = []
    for b in blocks:
        lines = [l.strip() for l in b.split("\n") if l.strip()]
        cur = []
        for l in lines:
            if HEAD.match(l) and len(l) < 70:
                if cur: out.append(" ".join(cur)); cur = []
                out.append(l); continue
            cur.append(l)
            if l.endswith((".", ":", "۔")) and sum(len(x) for x in cur) > 200:
                out.append(" ".join(cur)); cur = []
        if cur: out.append(" ".join(cur))
    return out

TASHKEEL = re.compile(r"[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED\u0640]")
def norm(s):
    s = TASHKEEL.sub("", s)
    s = re.sub("[إأآٱ]", "ا", s).replace("ى", "ي").replace("ة", "ه").replace("ؤ", "و").replace("ئ", "ي")
    return re.sub(r"[^\u0621-\u064A\s]", " ", s)


# ---------- masla segmentation ----------
END = (".", ":", "؟", "!", "»", ")", "]", "۔", "؛")
LMAP = {"إ": "ا", "أ": "ا", "آ": "ا", "ٱ": "ا", "ى": "ي", "ة": "ه", "ؤ": "و", "ئ": "ي"}
def letters(s):
    out, idx = [], []
    for i, ch in enumerate(s):
        c = LMAP.get(ch, ch)
        if "\u0621" <= c <= "\u064A": out.append(c); idx.append(i)
    return "".join(out), idx
PAREN = re.compile(r"(?:^|(?<=[\s.:،]))\((?=[^()]{8,}\))")
QAWL = re.compile(r"(?:^|(?<=[.:]\s)|(?<=[.:])|(?<=\())\s*قوله\b|(?:^|(?<=\s))\(\s*قوله\b")
def is_head(t): return bool(HEAD.match(t)) and len(t) < 70

def segment(out_pages, kind, keys=None):
    """Split paragraphs so each belongs to one masla; return masla starts and (for shuruh) matn-key -> masla id."""
    stream = [(pi, j, t) for pi, pg in enumerate(out_pages) for j, t in enumerate(pg["t"])]
    bounds = {}  # stream index -> {offset: tag}
    def add(k, off, tag=None):
        d = bounds.setdefault(k, {})
        if off not in d or tag is not None: d[off] = tag
    seen, realhead = set(), set()
    for k, (pi, j, t) in enumerate(stream):
        if is_head(t) and "/" not in t:
            nh = norm(t).replace(" ", "")
            if nh not in seen: realhead.add(k)
            seen.add(nh)
    for k, (pi, j, t) in enumerate(stream):
        if k == 0 or k in realhead or (k - 1) in realhead: add(k, 0)
        if is_head(t): continue
        if kind == "matn":
            for m in PAREN.finditer(t): add(k, m.start())
        elif kind == "hashiya":
            for m in QAWL.finditer(t): add(k, m.start())
    if kind == "sharh" and keys:
        L, starts, maps = [], [], []
        pos = 0
        for (pi, j, t) in stream:
            l, idx = letters(t); starts.append(pos); maps.append(idx); L.append(l); pos += len(l)
        big = "".join(L); cur = 0
        import bisect
        for tag, key in keys:
            if len(key) < 12: continue
            f = -1
            for kk in (key[:18], key[6:24], key[12:30], key[:12]):
                if len(kk) >= 12:
                    f = big.find(kk, cur, cur + 150000)
                    if f >= 0: break
            if f < 0: continue
            k = bisect.bisect_right(starts, f) - 1; off = maps[k][f - starts[k]]
            t = stream[k][2]
            while off > 0 and t[off - 1] in "(«[ ": off -= 1
            add(k, off, tag); cur = f + len(key)
    # split and number
    new_pages = [{**pg, "t": [], "m": []} for pg in out_pages]
    mid, ms, tagged = -1, [], {}
    for k, (pi, j, t) in enumerate(stream):
        offs = sorted(bounds.get(k, {}).items())
        cuts = [o for o, _ in offs if 0 < o < len(t)]
        pieces, last = [], 0
        for o in cuts: pieces.append((last, t[last:o])); last = o
        pieces.append((last, t[last:]))
        tags = dict(offs)
        for o, piece in pieces:
            if not piece.strip(): continue
            if o in tags or mid < 0:
                mid += 1; ms.append([pi, len(new_pages[pi]["t"])])
                if tags.get(o) is not None: tagged[tags[o]] = mid
            new_pages[pi]["t"].append(piece.strip()); new_pages[pi]["m"].append(mid)
    return new_pages, ms, tagged

def masla_texts(pages, ms):
    out = [""] * len(ms)
    for pg in pages:
        for t, m in zip(pg["t"], pg["m"]): out[m] += (" " if out[m] else "") + t
    return out

def matn_key(t):
    m = re.match(r"\s*\(([^()]+)\)", t)
    l, _ = letters(m.group(1) if m else t)
    for pre in ("مساله", "قالرضياللهعنه", "قال"):
        if l.startswith(pre): l = l[len(pre):]
    if l.startswith("و"): l = l[1:]
    return l[:30]

def main():
    books, debug, allp, held = [], {}, [], {}
    for b in SRC["books"]:
        text = download(b)
        how, pages = split_pages(text, b["pages"])
        s, e, open_end = cut_taharah(pages, b["start"])
        debug[b["id"]] = {"split": how, "pages_found": len(pages), "expected": b["pages"],
                          "taharah_from": s + 1, "taharah_to": e, "end_found": not open_end,
                          "sample": pages[s][:400] if pages else ""}
        out_pages, toc = [], []
        for i in range(s, e):
            paras = paragraphs(pages[i])
            heads = [p for p in paras if HEAD.match(p) and len(p) < 70]
            for h in heads: toc.append([h, len(out_pages)])
            n = printed_no(pages[i])
            paras = [x for x in paras if not NUM.match(x) and re.search(r"[\u0621-\u064A]", x)]
            if paras: paras[-1] = re.sub(r"\s+[0-9\u0660-\u0669\u06F0-\u06F9]{1,4}\s*$", "", paras[-1])
            out_pages.append({"p": i + 1, "n": n, "t": paras})
        from collections import Counter
        offs = Counter(x["n"] - x["p"] for x in out_pages if x["n"])
        off = offs.most_common(1)[0][0] if offs else 0
        for x in out_pages: x["n"] = x["p"] + off
        meta = {k: b[k] for k in ("id", "title", "author", "death", "role", "edition", "aljam3", "jild")}
        if b.get("sharh_of"): meta["sharh_of"] = b["sharh_of"]
        meta.update({"pdf": file_url("pdf", b), "txt": file_url("txt", b), "partial": open_end, "count": len(out_pages)})
        held[b["id"]] = (meta, toc, out_pages)
        books.append(dict(meta, toc_count=len(toc)))
        print(b["id"], debug[b["id"]], flush=True)

    # masla segmentation: matn books first, then shuruh aligned to their matn, then hawashi
    MS, ALIGN = {}, {}
    order = sorted(SRC["books"], key=lambda b: 0 if b.get("role") == "متن" or not (b.get("sharh_of") or b["id"] == "radd") else 1)
    mkeys = {}
    for b in order:
        meta, toc, pages = held[b["id"]]
        kind = "sharh" if b.get("sharh_of") else ("hashiya" if b["id"] == "radd" else "matn")
        pages, ms, tagged = segment(pages, kind, mkeys.get(b.get("sharh_of")))
        if kind == "matn":
            mt = masla_texts(pages, ms)
            mkeys[b["id"]] = [(i, matn_key(t)) for i, t in enumerate(mt) if not is_head(t)]
        else:
            ALIGN[b["id"]] = tagged
        meta["masail"] = len(ms); MS[b["id"]] = ms
        for i, t in enumerate(masla_texts(pages, ms)):
            if len(t) >= 80: allp.append((b["id"], i, None, norm(t)))
        json.dump({"meta": meta, "toc": toc, "pages": pages, "ms": ms}, open(os.path.join(OUT, b["id"] + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        debug[b["id"]]["masail"] = len(ms); debug[b["id"]]["aligned"] = len(tagged)
        print(b["id"], "masail", len(ms), "aligned", len(tagged), flush=True)

    # abwab: first heading of each book that contains a keyword
    abwab = []
    for a in SRC["abwab"]:
        row = {"id": a["id"], "name": a["name"], "at": {}}
        for b in SRC["books"]:
            toc = json.load(open(os.path.join(OUT, b["id"] + ".json"), encoding="utf-8"))["toc"]
            for title, pg in toc:
                if any(k in norm(title) for k in (norm(x) for x in a["kw"])):
                    row["at"][b["id"]] = [title, pg]; break
        abwab.append(row)

    # similar passages across books (character n-gram TF-IDF, cosine)
    from sklearn.feature_extraction.text import TfidfVectorizer
    import numpy as np
    vec = TfidfVectorizer(analyzer="char_wb", ngram_range=(3, 5), min_df=2, max_features=400000, sublinear_tf=True)
    X = vec.fit_transform([p[3] for p in allp])
    ids = [p[0] for p in allp]
    sim = {b["id"]: {} for b in SRC["books"]}
    step = 1500
    bookarr = np.array(ids)
    for a in range(0, X.shape[0], step):
        S = (X[a:a + step] @ X.T).toarray()
        for r in range(S.shape[0]):
            i = a + r; row = S[r]
            row[bookarr == ids[i]] = 0
            top = np.argsort(-row)[:5]
            hits = [[ids[k], allp[k][1], round(float(row[k]), 2)] for k in top if row[k] >= 0.2]
            if hits: sim[ids[i]][str(allp[i][1])] = hits
    for bid, m in sim.items():
        json.dump(m, open(os.path.join(OUT, "sim", bid + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))

    # matn -> shuruh: for each matn paragraph, the best place in each of its shuruh
    os.makedirs(os.path.join(OUT, "shuruh"), exist_ok=True)
    for m in {b["sharh_of"] for b in SRC["books"] if b.get("sharh_of")}:
        sh = [b["id"] for b in SRC["books"] if b.get("sharh_of") == m]
        mi = np.where(bookarr == m)[0]; res = {}
        for s_id in sh:
            si = np.where(bookarr == s_id)[0]
            S = (X[mi] @ X[si].T).toarray()
            best = S.argmax(axis=1)
            for r, i in enumerate(mi):
                sc = float(S[r, best[r]]); k = si[best[r]]
                if sc >= 0.12: res.setdefault(str(allp[i][1]), {})[s_id] = [allp[k][1], round(sc, 2)]
            for mm, sm in ALIGN.get(s_id, {}).items():  # direct alignment wins
                res.setdefault(str(mm), {})[s_id] = [sm, 1.0]
        json.dump(res, open(os.path.join(OUT, "shuruh", m + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        print("shuruh", m, len(res))

    json.dump(books, open(os.path.join(OUT, "books.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(abwab, open(os.path.join(OUT, "abwab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(debug, open(os.path.join(OUT, "_debug.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("paragraphs indexed:", len(allp))

if __name__ == "__main__":
    main()
