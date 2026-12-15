"""Independently verify every bolded, page-cited number in each study page against its source
chapter. Does NOT trust the writer agents' self-reported verification.

Fixed 23-24 Sep 2026: the previous version scoped each bolded span's citation-search window to
"up to the NEXT ** marker", which meant that on a line with more than one bolded number sharing
one trailing citation -- e.g. "**11.5%**... but **47%** in adults (p1278)" -- every bold EXCEPT
the last was silently skipped (its window was cut off by the next `**` before ever reaching the
"(p1278)"). Proven with an injected-defect fixture before trusting this fix (see
test_verify_study_pages_fix.py): swap a correct earlier-in-line number for a wrong one and require
the checker to flag it, which the old version did not.

Fix: citation-search is now per LINE, not per "gap between bold markers". Every bolded number span
on a line looks forward to the NEAREST following (p123) citation anywhere later on that same line
(not stopped by an intervening ** marker) -- so multiple bolds sharing one trailing citation are
all now checked, while a line with more than one citation still assigns each bold to its own
nearest-following one, not an earlier claim's citation.

Widened 24 Sep 2026: CITE_RE was a bare "(pNNN)" only. A scan of all 32 study pages found 207
citations in other styles -- "(pNNN, Table X)", "(Table X, pNNN)", "(pNNN-NNN)" page ranges,
"(pNNN, image)", multi-page "(pNNN, pNNN)", and a few freeform asides with more than one page
number -- none of which the old CITE_RE matched, so every bolded number attached to one of these
was silently skipped: not checked, not flagged as a miss, a NOT-RUN folded into a clean result
(this is exactly how ch77's and ch99's misattributions happened in the first place). CITE_GROUP_RE
now matches any parenthetical containing at least one "pNNN" (excluding a leading "#", which is a
markdown link-anchor target like "[p. 695](#p695)" in a Drill question header, not a citation).
extract_pages() pulls every page number out of that group's content, expanding a "pNNN-MMM" or
"pNNN-pMMM" range to every integer in between (all observed ranges are 2-3 pages) and picking up
every other bare "pNNN" in the same parens, so "(pNNN, image)", "(Table X, pNNN)" and multi-page
"(p894, p897)" are all read correctly regardless of where the page number sits or what else shares
the parens with it.
"""
import re, os, sys, json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
REPO = os.environ.get("HAZZARD_CHAPTERS") or str(ROOT / "chapters")


MANIFEST = json.loads((ROOT / "manifest.json").read_text(encoding="utf-8"))


def load_chapters():
    manifest = MANIFEST
    by_num = {str(c["number"]): c["file"] for c in manifest["chapters"] if c.get("file")}
    pairs = []
    for c in manifest["chapters"]:
        num = str(c["number"])
        if c.get("kind") == "chapter" and num.isdigit() and (num + "s") in by_num:
            pairs.append((num, c["file"], by_num[num + "s"]))
    return sorted(pairs, key=lambda x: int(x[0]))


CHAPTERS = load_chapters()

PAGE_ANCHOR_RE = re.compile(r'<a id="p(\d+)"></a>')
NUM_RE = re.compile(r'\d[\d,.]*')
BOLD_RE = re.compile(r"\*\*([^*\n]+)\*\*")
ANCHOR_TAG_RE = re.compile(r'<a\b[^>]*>(.*?)</a>', re.I)
CITE_GROUP_RE = re.compile(r"\(([^)]*\b(?:[Pp]ages?\.?\s*|[Pp]p?\.\s*|pp?\s+|pp?(?=\d))\d+[^)]*)\)")
PAGE_LIST_RE = re.compile(r"\b(?:[Pp]ages?\.?\s*|[Pp]p?\.\s*|pp?\s+|pp?(?=\d))(\d+(?:\s*[–-]\s*p?\d+)?(?:\s*,\s*(?:p\.?\s*)?\d+(?:\s*[–-]\s*p?\d+)?)*)")

def extract_pages(group_content):
    """Every page number mentioned inside one citation's parens, range- and comma-list expanded."""
    cleaned = ANCHOR_TAG_RE.sub(r"\1", group_content)
    pages = set()
    for m in PAGE_LIST_RE.finditer(cleaned):
        for seg in m.group(1).split(","):
            ds = [int(x) for x in re.findall(r"\d+", seg)]
            if not ds:
                continue
            start = ds[0]
            pages.add(start)
            if len(ds) >= 2:
                end = ds[1]
                if end < start:
                    end = start
                if end - start <= 10:
                    pages.update(range(start, end + 1))
                else:
                    pages.add(end)
    return pages

def page_buckets(src_text):
    """Map printed page -> concatenated text on that page (between its anchor and the next)."""
    anchors = list(PAGE_ANCHOR_RE.finditer(src_text))
    buckets = {}
    for i, m in enumerate(anchors):
        page = m.group(1)
        start = m.end()
        end = anchors[i + 1].start() if i + 1 < len(anchors) else len(src_text)
        buckets.setdefault(page, "")
        buckets[page] += src_text[start:end]
    return buckets

PRINTED_LINK = re.compile(r"\?chapter=(\d+)#p(\d+)\b")


def check_printed_links():
    """A cross-chapter citation must land on an actual printed anchor in its destination."""
    files = {str(c["number"]): c["file"] for c in MANIFEST["chapters"] if c.get("file")}
    pages = {num: set(PAGE_ANCHOR_RE.findall((Path(REPO) / filename).read_text(encoding="utf-8")))
             for num, filename in files.items() if num.isdigit()}
    checked, broken = 0, []
    for filename in files.values():
        path = Path(REPO) / filename
        if not path.is_file():
            broken.append(f"{filename}: missing source")
            continue
        for line_no, line in enumerate(path.read_text(encoding="utf-8").splitlines(), 1):
            for match in PRINTED_LINK.finditer(line):
                chapter, page = match.groups()
                checked += 1
                if page not in pages.get(chapter, ()):
                    broken.append(f"{filename}:{line_no}: no printed page at {match[0]}")
    return checked, broken


def normalize_num(tok):
    return tok.replace(",", "")

def number_tokens(text):
    """Whole-number tokens only (word-boundary), not naive substrings -- '5' must not match
    inside '0.25' or '45' or a page number like '101'. Trailing lookahead only rejects another
    digit (not a bare '.') so a number at a sentence end ('...above 35. Although') still counts."""
    return {normalize_num(m.group(0)) for m in re.finditer(r"(?<![\d.])\d[\d,]*(?:\.\d+)?(?!\d)", text)}

def find_bold_number_claims(study_text):
    """Per-line: every bolded number-bearing span, matched to the NEAREST FOLLOWING citation
    group anywhere later on the same line (not stopped by an intervening ** marker). A citation
    group can name more than one page (a range, or several bare mentions); the claim is checked
    against all of them. A "#pNNN" markdown link-anchor target (Drill question headers' "sourced
    to [p. N](#pN)") is not a citation and is excluded. A bold with no citation later on its own
    line is skipped -- unchanged from the original design, which never required every bolded term
    to carry a citation (eg a bolded drug name alone)."""
    claims = []
    for raw_line in study_text.split("\n"):
        line = ANCHOR_TAG_RE.sub(r"\1", raw_line)
        cites = []
        for m in CITE_GROUP_RE.finditer(line):
            if m.group(1).lstrip().startswith("#"):
                continue  # markdown link-anchor target, not a citation
            pages = extract_pages(m.group(1))
            if pages:
                cites.append((m.start(), pages))
        if not cites:
            continue
        for bm in BOLD_RE.finditer(line):
            bold_text = bm.group(1)
            nums = [normalize_num(n) for n in NUM_RE.findall(bold_text)]
            if not nums:
                continue  # bolded but no digits -- not a number claim
            end = bm.end()
            following = [c for c in cites if c[0] >= end]
            if not following:
                continue  # no citation later on this line -- not a checkable claim
            cited_pages = min(following, key=lambda c: c[0])[1]
            claims.append({"bold": bold_text, "cited_pages": cited_pages, "numbers": nums})
    return claims

def check_chapter(num, src_file, study_file):
    src_path = os.path.join(REPO, src_file)
    study_path = os.path.join(REPO, study_file)
    if not os.path.isfile(study_path):
        return {"chapter": num, "error": f"STUDY FILE MISSING: {study_path}"}
    src_text = open(src_path, encoding="utf-8").read()
    study_text = open(study_path, encoding="utf-8").read()
    buckets = page_buckets(src_text)
    all_pages = sorted(int(p) for p in buckets)

    misses = []
    checked = 0
    for claim in find_bold_number_claims(study_text):
        bold_text, cited_pages, nums = claim["bold"], claim["cited_pages"], claim["numbers"]
        checked += 1
        # check each number appears on one of the cited pages, or on any page immediately
        # adjacent (+/-1) to one of them, to tolerate a claim spanning a page break
        candidates = set(cited_pages)
        for cp in cited_pages:
            if cp - 1 in all_pages:
                candidates.add(cp - 1)
            if cp + 1 in all_pages:
                candidates.add(cp + 1)
        candidates = [str(c) for c in candidates]
        found = False
        for pg in candidates:
            bucket_tokens = number_tokens(buckets.get(pg, ""))
            if all(n in bucket_tokens for n in nums):
                found = True
                break
        if not found:
            # relaxed check: each individual number found as a whole token somewhere across
            # candidate pages (handles a bolded span combining two figures, e.g. "4x/12x")
            combined_tokens = set()
            for pg in candidates:
                combined_tokens |= number_tokens(buckets.get(pg, ""))
            if all(n in combined_tokens for n in nums):
                found = True
        if not found:
            cited_str = ",".join(str(c) for c in sorted(cited_pages))
            misses.append({"bold": bold_text, "cited_page": cited_str, "numbers": nums})

    return {"chapter": num, "checked": checked, "misses": misses, "n_misses": len(misses)}

if __name__ == "__main__":
    links, broken = check_printed_links()
    print(f"Printed page links: {links} checked, {len(broken)} missing")
    for error in broken:
        print(error)
    results = [check_chapter(*c) for c in CHAPTERS]
    total_checked = sum(r.get("checked", 0) for r in results)
    total_misses = sum(r.get("n_misses", 0) for r in results)
    print(f"TOTAL: {total_checked} number-claims checked, {total_misses} misses\n")
    for r in results:
        if r.get("error"):
            print(f"ch{r['chapter']}: ERROR {r['error']}")
            continue
        status = "OK" if r["n_misses"] == 0 else f"{r['n_misses']} MISS(ES)"
        print(f"ch{r['chapter']}: {r['checked']} checked, {status}")
        for miss in r["misses"]:
            print(f"    MISS: bold={miss['bold']!r} cited_page=p{miss['cited_page']} numbers={miss['numbers']}")
    json.dump(results, open(os.path.join(os.path.dirname(__file__), "verify_results.json"), "w", encoding="utf-8"), indent=2)
    if broken or any(r.get("error") for r in results):
        sys.exit("Printed page links or source files FAIL")
    print("Printed page links PASS")
