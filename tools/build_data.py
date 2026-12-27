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

def main():
    books, debug, allp = [], {}, []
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
            paras = [x for x in paras if not NUM.match(x)]
            out_pages.append({"p": i + 1, "n": n, "t": paras})
            for j, para in enumerate(paras):
                if len(para) >= 80: allp.append((b["id"], len(out_pages) - 1, j, norm(para)))
        from collections import Counter
        offs = Counter(x["n"] - x["p"] for x in out_pages if x["n"])
        off = offs.most_common(1)[0][0] if offs else 0
        for x in out_pages: x["n"] = x["p"] + off
        meta = {k: b[k] for k in ("id", "title", "author", "death", "role", "edition", "aljam3", "jild")}
        if b.get("sharh_of"): meta["sharh_of"] = b["sharh_of"]
        meta.update({"pdf": file_url("pdf", b), "txt": file_url("txt", b), "partial": open_end, "count": len(out_pages)})
        json.dump({"meta": meta, "toc": toc, "pages": out_pages}, open(os.path.join(OUT, b["id"] + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        books.append(dict(meta, toc_count=len(toc)))
        print(b["id"], debug[b["id"]], flush=True)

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
            hits = [[ids[k], allp[k][1], allp[k][2], round(float(row[k]), 2)] for k in top if row[k] >= 0.25]
            if hits: sim[ids[i]][f"{allp[i][1]}:{allp[i][2]}"] = hits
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
                sc = float(S[r, best[r]])
                if sc >= 0.12:
                    k = si[best[r]]
                    res.setdefault(f"{allp[i][1]}:{allp[i][2]}", {})[s_id] = [allp[k][1], allp[k][2], round(sc, 2)]
        json.dump(res, open(os.path.join(OUT, "shuruh", m + ".json"), "w", encoding="utf-8"), ensure_ascii=False, separators=(",", ":"))
        print("shuruh", m, len(res))

    json.dump(books, open(os.path.join(OUT, "books.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(abwab, open(os.path.join(OUT, "abwab.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    json.dump(debug, open(os.path.join(OUT, "_debug.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print("paragraphs indexed:", len(allp))

if __name__ == "__main__":
    main()
