"""Small view-specific projections of the canonical bank and flashcard data."""
from collections import Counter
from datetime import datetime, timezone
from pathlib import Path
import base64
import hashlib
import json
import re
from unicodedata import normalize

ROOT = Path(__file__).resolve().parents[1]


def _writer(out, paths):
    def write(name, data, *, ascii_only=False, end="\n"):
        path = out / name
        path.parent.mkdir(parents=True, exist_ok=True)
        text = json.dumps(data, ensure_ascii=ascii_only, separators=(",", ":"))
        path.write_text(text + end, encoding="utf-8", newline="\n")
        paths.add(name)
    return write


def _extract_cram_key_numbers(src, manifest, yield_order):
    titles = {str(c["number"]): c["title"] for c in manifest["chapters"] if c.get("kind") == "chapter"}
    studies = {str(c["number"]): c["file"] for c in manifest["chapters"] if c.get("kind") == "study"}
    cram_rows = []
    order = list(yield_order)
    if "law" not in order and "laws" in studies:
        order.append("law")
    for ch_num in order:
        study_file = studies.get("laws" if ch_num == "law" else ch_num + "s")
        if not study_file:
            continue
        md = (src / "chapters" / study_file).read_text(encoding="utf-8").replace("\r\n", "\n")
        # The Ham's 8e section (<h2 id="hams-8e">) closes a Study file and is never part of its Key numbers.
        match = re.search(r"^## Key numbers[ \t]*\n([\s\S]*?)(?=^## |^<h2 id=\"hams-8e\">|^<nav\b[^>]*\bchapter-nav\b|\Z)", md, re.M)
        if not match:
            continue
        body_md = match.group(1)
        body_md = re.sub(
            r"\n+[ \t]*>[ \t]*\*?\*?Current practice[^\n]*(?:\n[ \t]*>[^\n]*)*",
            "",
            body_md,
            flags=re.I,
        )
        body_md = re.sub(
            r'\n+<(?:div|aside|p)\b[^>]*\bclass="[^"]*\bnote\b[^"]*"[^>]*>[\s\S]*?</(?:div|aside|p)>',
            "",
            body_md,
            flags=re.I,
        ).strip()
        # Printed tables and figures stay on the chapter's own Revision page: drop each lead-in line with its pictures,
        # also one that names the table later in the sentence ("In Table 61-4 more plus signs ...").
        body_md = re.sub(r"^(?:(?=[^\n]*\b(?:Table|Figure) \d)[^\n|<>#!-][^\n]*\n+)?(?:!\[[^\n]*\]\([^\n)]*\)(?:\n+|\Z))+", "", body_md, flags=re.M).strip()
        if body_md:
            title = "Israeli law" if ch_num == "law" else titles.get(ch_num, f"Chapter {ch_num}")
            cram_rows.append({"id": ch_num, "title": title, "md": body_md})
    return cram_rows


def _extract_study_passages(src, manifest, toc_chapters, positions):
    toc_map = {str(c["chapter"]): (int(c["start"]), int(c["end"])) for c in toc_chapters}
    studies = {str(c["number"]): c["file"] for c in manifest["chapters"] if c.get("kind") == "study"}
    out = {}
    for ch, (start_p, end_p) in toc_map.items():
        study_file = studies.get(ch + "s")
        if not study_file:
            continue
        md = (src / "chapters" / study_file).read_text(encoding="utf-8").replace("\r\n", "\n")
        body = re.split(r"\n##\s+Past-exam questions|\nPast-exam questions linked to this chapter", md, maxsplit=1)[0]
        # Only teaching text the full Summary shows is a passage (findStudyTarget lands on nothing else): "Test yourself"
        # only links back to questions, and Key numbers and the memory hooks show only on Revision.
        body = re.sub(r"\n## (?:Test yourself|Key numbers|Past[ -]exam questions)[ \t]*\n.*?(?=\n## |\n<h2\b|<nav\b[^>]*\bchapter-nav\b|\Z)", "\n", body, flags=re.S)
        qids = {positions[qid] for qid in re.findall(r"mcq-[a-f0-9]{24}|pq-[a-f0-9]{16}", body) if qid in positions}
        pages = set()
        # A section's Sources line is a bare page list (the layout moves it into the section's Sources fold), not a passage.
        clinical_lines = [
            line for line in body.splitlines()
            if not re.match(r"^\s*>\s*\*?\*?Current (?:practice|guidance|clinical)", line, re.I)
            and not re.match(r"^\s*<p\b[^>]*\bclass=\"[^\"]*\bsection-sources\b", line)
        ]
        for line in clinical_lines:
            for m in re.finditer(r"#p(\d+)\b", line):
                p = int(m.group(1))
                if start_p <= p <= end_p:
                    pages.add(p)
            plain = re.sub(r"<cite\b[^>]*>.*?</cite>", " ", line)
            # Page words in the text only: a tag's attributes (an <a id="p208"> anchor) are not a cite.
            cleaned = re.sub(r"\b(?:Tables?|Fig(?:ure)?s?\.?|Box|Ch(?:apter)?\.?)\s*\d+(?:\s*[-–]\s*\d+[a-z]?)?", " ", re.sub(r"</?[A-Za-z][^<>]*>", " ", plain), flags=re.I)
            for m in re.finditer(r"(?:\b(?:pp?\.?\s*|[Pp]ages?\s+)(?=\d))([\d\s,–-]+)", cleaned):
                for seg in m.group(1).split(","):
                    ds = [int(x) for x in re.findall(r"\d+", seg)]
                    if not ds:
                        continue
                    a, b = ds[0], (ds[1] if len(ds) > 1 else ds[0])
                    if start_p <= a <= end_p and start_p <= b <= end_p and 0 <= b - a <= 30:
                        pages.update(range(a, b + 1))
        if qids or pages:
            out[ch] = {"q": sorted(qids), "p": sorted(pages)}
    return out


def _reading_files(src, catalog, collections, evidence, manifest, write):
    # Descriptions are for indexing and publishing. Every route uses the
    # same chapter metadata and exam ranking without those long snippets.
    # An interrupted download can leave perfectly readable Markdown ending halfway through the lesson.
    # Give the first visit the same lengths as the offline copy, including on a CRLF checkout.
    if __package__:
        from .served_source import served_bytes
    else:
        from served_source import served_bytes

    def text_size(filename):
        path = src / "chapters" / filename
        return len(served_bytes(path.name, path.read_bytes()))

    chapters = []
    for row in manifest["chapters"]:
        item = {k: v for k, v in row.items() if k != "description"}
        if not item.get("preparedText"):
            item["textBytes"] = text_size(row["file"])
        chapters.append(item)
    projected = {**manifest, "chapters": chapters}
    if (src / "chapters/required_syllabus.md").is_file():
        projected["syllabusBytes"] = text_size("required_syllabus.md")
    write("data/reader-manifest.json", projected)

    # Reading needs Asked years and the special chapters' own tooltips, not the
    # Home statistics and the dictionary of all 108 chapters.
    definitions = json.loads((src / "data/abbreviations.json").read_bytes())["perChapter"]
    write("data/reader-index.json", {
        "years": {qid: ref["sitting"][:4] for qid, ref in evidence["questions"].items()},
        "perChapter": {ch: defs for ch, defs in definitions.items() if not ch.isdigit()},
    })
    # A Study page needs only its own definitions. Group adjacent chapters
    # so a short reading session can reuse a single small request.
    groups = {}
    for chapter, entries in definitions.items():
        if chapter.isdigit():
            group = (int(chapter) - 1) // 8
            groups.setdefault(group, {})[chapter] = entries
    for group, entries in groups.items():
        write(f"data/reader-abbreviations/{group}.json", {"perChapter": entries})

    # A saved, filtered or mixed official question list needs the stems,
    # without the options, answers and explanations for every paper it spans.
    by_paper = {}
    unnumbered = {}
    for row in catalog:
        if row["kind"] == "past":
            qid = row["id"]
            paper = row["t"].rsplit("-", 1)[0]
            by_paper.setdefault(paper, {})[qid] = row["q"]
            # Numbered chapters already carry the complete references.
            # Other official questions share four small groups by ID.
            if not str(row.get("studyChapter") or row["chapter"]).isdigit():
                unnumbered.setdefault(int(qid[4], 16) // 4, {})[qid] = evidence["questions"][qid]
    for group, refs in unnumbered.items():
        write(f"data/reader-references/other-{group}.json", {"questions": refs})
    for paper, stems in by_paper.items():
        write(f"data/reader-stems/{paper}.json", stems)

    # Give special directories the same small stem projection as numbered chapters.
    for chapter, group in [("law", "israeliLawEthics"), ("articles", "suppliedArticles")]:
        members = set(collections[group]["ids"])
        stems = {q["id"]: q["q"] for q in catalog if q["id"] in members or q.get("chapter") == chapter}
        official = {qid: {"sitting": ref["sitting"], "number": ref["number"]}
                    for qid, ref in evidence["questions"].items() if qid in members}
        write(f"data/reader-stems/chapter-{chapter}.json", stems)
        write(f"data/reader-references/{chapter}.json", {
              "study": {chapter: {"ids": list(official)}}, "questions": official})

    # Keep companion links in source order. A historical Harrison quote may
    # need its own lesson, without the Hebrew law and article collections.
    cards = json.loads((src / "data/law-cards.json").read_bytes())
    layout = json.loads((src / "data/law-card-layout.json").read_bytes())
    for chapter in ("laws", "articles", "harrison"):
        entries = cards["articles"]["cards"] if chapter == "articles" else cards["cards"]
        rows = [row for row in entries if row["id"].startswith("ima-harrison-") == (chapter == "harrison")]
        strings = set()
        def collect(value):
            if isinstance(value, str):
                strings.add(value)
            elif isinstance(value, (list, dict)):
                for item in value.values() if isinstance(value, dict) else value:
                    collect(item)
        collect(rows)
        write(f"data/reader-cards/{chapter}.json", {
            "cards": rows if chapter != "articles" else [],
            "articles": {"cards": rows if chapter == "articles" else []},
            "layout": {key: runs for key, runs in layout.items() if key in strings},
        })



def _search_parts(src, catalog, write):
    """Project the checked chapter index and actual question fields into fetchable groups.

    A whole-word hit must contain the query's contiguous letter/digit runs.
    The reader checks the original text for every suggested group, including
    punctuation, Unicode boundaries, aliases and multi-word combinations.
    """
    reading = json.loads((src / "data/search-index.json").read_bytes())
    options = json.loads((src / "data/mcq/search-options.json").read_bytes())
    parts = {}
    for page in reading:
        chapter = page[0]
        number = re.fullmatch(r"(\d+)s?", chapter)
        name = int(number[1]) // 3 if number else chapter
        if chapter.startswith("H"):
            name = "H" + str(int(chapter[1:-1]) // 100)
        parts.setdefault(name, []).append(page)

    tokens = re.compile(r"[0-9a-z_\u05d0-\u05ea]+")
    # Match search-terms.js. A name such as Sjögren belongs under one
    # complete word. Only lookup keys change, never its printed spelling.
    marks = re.compile(r"[\u0300-\u036f\u0591-\u05bd\u05bf\u05c1\u05c2\u05c4\u05c5\u05c7]")
    # Removing printed-page labels in cleanSearchSnippet can join two runs.
    page_label = re.compile(r"\(\s*(?:printed\s+|pp?\.?\s*)\d+(?:(?:\s*[-\u2013\u2014,]\s*)(?:pp?\.?\s*)?\d+)*\s*\)", re.I)

    def emit(folder, groups, texts):
        counts = {}
        for index, group in enumerate(groups):
            write(f"{folder}/{index}.json", group)
            for text in texts(group):
                for word in tokens.findall(marks.sub("", normalize("NFD", text)).lower()):
                    counts.setdefault(word, Counter())[index] += 1
        buckets = [{} for _ in range(16)]
        for word, counter in sorted(counts.items()):
            key = (ord(word[0]) + ord(word[-1]) + len(word)) % len(buckets)
            buckets[key][word] = [index for index, _ in counter.most_common()]
        for i, entries in enumerate(buckets):
            write(f"{folder}/terms-{i}.json", entries)
        write(f"{folder}/parts.json", {"count": len(groups), "buckets": len(buckets)})

    def question_text(group):
        for item, choices in group:
            if choices is not None:
                translation = item.get("he")
                extra = [translation["q"], *translation["o"]] if translation else []
                for value in [item["q"], *choices, *extra, item["id"]]:
                    yield page_label.sub("", value)

    emit("data/search", list(parts.values()), lambda group: (block for _, blocks, *_ in group for block in blocks))
    questions = [[item, options.get(item["id"])] for item in catalog]
    emit("data/mcq/search", [questions[i:i + 256] for i in range(0, len(questions), 256)], question_text)


def generate(out, paths, typed_chapter_plates=None):
    if __package__:
        from .generate_question_data import clean_question
        from .build_exam_references import compute_exam_shares
    else:
        from generate_question_data import clean_question
        from build_exam_references import compute_exam_shares

    write = _writer(out, paths)
    src = out if (out / "data/mcq/catalog.json").exists() and (out / "manifest.json").exists() else ROOT
    # Question menus in Medicines use the same revision tokens as the directory.
    catalog = json.loads((src / "data/mcq/catalog.json").read_text(encoding="utf-8"))
    wording = {q["id"]: q["wording"] for q in catalog if "wording" in q}
    # The chapter search needs drug names, not the full book and exam passages.
    drugs = json.loads((src / "data/drug-index.json").read_bytes())["entries"]
    lookup = []
    buckets = {}
    for drug in drugs:
        for passage in drug["passages"]:
            if typed_chapter_plates and passage.get("pageArt"):
                passage["pageArt"] = [typed_chapter_plates.get(photo, photo) for photo in passage["pageArt"]]
        aliases = list(drug.get("aliases", []))
        for brand in drug.get("israeliBrands", []):
            aliases.extend([brand.get("name"), brand.get("hebrewName"), *brand.get("searchNames", [])])
        for combination in drug.get("israeliCombinations", []):
            for brand in combination["brands"]:
                aliases.extend([brand.get("name"), brand.get("hebrewName")])
        bucket = hashlib.sha256(drug["id"].encode()).hexdigest()[:1]
        part = f"data/drug-details/{bucket}.json"
        for link in drug["questions"]:
            if link["id"] in wording:
                link["wording"] = wording[link["id"]]
        buckets.setdefault(part, {})[drug["id"]] = drug
        dedup_aliases = list(dict.fromkeys(a for a in aliases if a))
        lookup.append({**({"previousId": drug["previousId"]} if "previousId" in drug else {}), "detailFile": part, "bankOnly": drug.get("bankOnly", False), "id": drug["id"], "name": drug["name"], "class": drug.get("class", ""),
                       "kind": drug["kind"], "aliases": dedup_aliases,
                       "bookPages": len({(p["chapter"], p["page"]) for p in drug["passages"] if p["kind"] == "chapter" and p.get("page")}), "passages": len(drug["passages"]), "questions": len(drug["questions"]), "studyLines": len(drug.get("studyLines", []))})
    for name, entries in buckets.items():
        write(name, entries)
    # Parallel columns put repeated classes and field values next to each
    # other for transport. Keep all brand and Hebrew search terms available.
    columns = {k: [row.get(k) for row in lookup] for k in dict.fromkeys(k for row in lookup for k in row)}
    write("data/drug-lookup.json", columns)
    evidence = json.loads((src / "data/mcq/exam-references.json").read_text(encoding="utf-8"))
    collections = json.loads((src / "data/mcq/collections.json").read_text(encoding="utf-8"))
    assignments = json.loads((src / "data/mcq/reader-chapters.json").read_bytes())
    manifest = json.loads((src / "manifest.json").read_text(encoding="utf-8"))
    exam_shares, exam_share_order, exam_yield_order = compute_exam_shares(manifest, evidence, collections)
    write("data/cram-key-numbers.json", _extract_cram_key_numbers(src, manifest, exam_yield_order))
    memory_aids = json.loads((src / "data/memory-aids.json").read_text(encoding="utf-8")).get("chapters", {})
    for chapter in manifest["chapters"]:
        if chapter.get("kind") == "study":
            memory_aids.setdefault(str(chapter["number"]), [])
    for study_id, items in sorted(memory_aids.items()):
        write(f"data/memory-aids/{study_id}.json", items)
    catalog = [dict(q, chapter=assignments[q["id"]][0], chapterTitle=assignments[q["id"]][1]) if q["id"] in assignments else q for q in catalog]

    _reading_files(src, catalog, collections, evidence, manifest, write)
    _search_parts(src, catalog, write)
    # Never send old practice rows with a new set. A saved note, paper or
    # direct link can still request the original metadata by its stable ID.
    retired = [{key: q[key] for key in ("id", "kind", "chapter", "studyChapter", "topic", "topics",
                                       "sourceIndex", "source", "law", "t", "c", "accepted", "retired",
                                       "content_changed", "sourceChecked", "mockEligible") if key in q}
               for q in catalog if q.get("retired")]
    catalog = [q for q in catalog if not q.get("retired")]
    positions = {q["id"]: i for i, q in enumerate(catalog)}
    chapters = {}
    for i, q in enumerate(catalog):
        # A Harrison review keeps its numbered study set independent of its source chapter.
        study_chapter = q.get("studyChapter", q["chapter"])
        if study_chapter is not None:
            chapters.setdefault(str(study_chapter), []).append(i)
    for chapter, record in evidence["study"].items():
        chapters[chapter] = list(dict.fromkeys(chapters.get(chapter, []) + [positions[k] for k in record["ids"] if k in positions]))
    compact = {
        "chapters": chapters,
        "sittings": {positions[k]: v["sitting"] for k, v in evidence["questions"].items() if k in positions},
        "law": [positions[k] for k in collections["israeliLawEthics"]["ids"] if k in positions],
    }
    for chapter, membership in evidence["study"].items():
        if not chapter.isdigit():
            continue
        ids = set(membership["ids"])
        for qid, record in evidence["questions"].items():
            pages = record["pages"] + record.get("supportPages", []) + record.get("relatedTeaching", [])
            if chapter in record["chapters"] or any(chapter in (str(page.get("chapter")), str(page.get("readerChapter"))) for page in pages):
                ids.add(qid)
        current = [catalog[i]["id"] for i in chapters.get(chapter, [])]
        ids.update(current)
        subset = {"accepted": {qid: catalog[positions[qid]]["accepted"] for qid in sorted(ids) if qid in positions},
                  "study": {chapter: membership}, "currentChapters": {chapter: current},
                  "questions": {qid: record for qid, record in evidence["questions"].items() if qid in ids}}
        # A reading page needs citation targets. The Questions list adds the stems.
        write(f"data/reader-stems/chapter-{chapter}.json",
              {qid: catalog[positions[qid]]["q"] for qid in current if qid in positions})
        write(f"data/reader-references/{chapter}.json", subset)
    # Home needs the score inputs only. The placement index serves actual
    # study routes. Parallel columns compress repeated values and omit
    # repeated JSON keys. A shared digest rejects mixed releases.
    score = {
        "questions": [[q["id"], q["kind"] == "past", q["accepted"],
                       2 * int(bool(q.get("content_changed")))] for q in catalog],
        "t": [q["t"] for q in catalog],
        "c": [q["c"] for q in catalog],
        "sourceChecked": [({k: v for k, v in q["sourceChecked"].items() if k == "changedAt"}
                           if isinstance(q.get("sourceChecked"), dict) else None) for q in catalog],
    }
    compact["columns"] = {k: [q.get(k) for q in catalog] for k in
                          ("topic", "topics", "chapter", "law", "source", "mockEligible", "studyChapter", "wording")}
    # Keep consecutive source positions cheap even across gaps.
    compact["sourceIndex"] = [q["sourceIndex"] - (catalog[i-1]["sourceIndex"] if i else 0)
                              for i, q in enumerate(catalog)]
    # The initial Bank list is small. Full-text search and deeper pages may request the full catalogue.
    official = sorted((q for q in catalog if q["kind"] == "past"), key=lambda q: q.get("examNumber", 0))
    official.sort(key=lambda q: q["t"], reverse=True)
    practice = sorted((q for q in catalog if q["kind"] == "practice"), key=lambda q: q["sourceIndex"])
    first = {q["id"]: q["q"] for q in official[:48] + practice[:48]}
    write("data/mcq/directory-start.json", first)
    translated = {i: q["he"]["q"] for i, q in enumerate(catalog) if q.get("he")}
    if translated:
        compact["hebrew"] = translated
    compact["articleFilterEnabled"] = collections["suppliedArticles"]["enabled"]
    compact["topicFallbacks"] = collections["topicFallbacks"]
    compact["topics"] = json.loads((src / "data/mcq/topics.json").read_bytes())
    compact["toc"] = json.loads((src / "data/mcq/hazzard8e-toc.json").read_bytes())["chapters"]
    compact["studyIds"] = list(evidence["study"])
    compact["examShares"] = exam_shares
    compact["examShareOrder"] = exam_share_order
    compact["studyPassages"] = _extract_study_passages(src, manifest, compact["toc"], positions)
    compact["articles"] = [positions[k] for k in collections["suppliedArticles"]["ids"] if k in positions]
    # Share the official sitting directory with the chooser. Question bodies are
    # fetched only for the sitting the reader actually opens.
    sittings = {}
    # Keep the directory independent of the question bodies. As in questionImagesHTML,
    # older questions without a cut point put every picture before the choices.
    compact["stemImages"] = {}
    for question in json.loads((src / "data/mcq/all.json").read_text(encoding="utf-8")):
        count = question.get("stemImageCount", len(question.get("images", [])))
        if count and question["id"] in positions:
            compact["stemImages"][positions[question["id"]]] = count
        if question["kind"] == "past" and question.get("examNumber"):
            sitting = question["t"].rsplit("-", 1)[0]
            sittings.setdefault(sitting, []).append(clean_question(question))
    for sitting, questions in sittings.items():
        write(f"data/mcq/sittings/{sitting}.json", questions, end="")
    history = json.loads((src / "data/redo-history.json").read_text(encoding="utf-8"))["questions"]
    changes = json.loads((src / "data/mcq/content-changes.json").read_text(encoding="utf-8"))
    # Home needs the last correction date to score first attempts, not the
    # complete list of question labels and previous revisions.
    dates = {}
    for change in history + changes:
        qid, date = change["id"], change["changedAt"]
        stamp = datetime.fromisoformat(date.replace("Z", "+00:00"))
        if stamp.tzinfo is None:
            stamp = stamp.replace(tzinfo=timezone.utc)
        if qid not in dates or stamp > dates[qid][0]:
            dates[qid] = (stamp, date)
    dates = {qid: dated[1] for qid, dated in dates.items()}
    unique_dates = sorted(set(dates.values()))
    date_id = {date: i for i, date in enumerate(unique_dates)}
    # Many adjacent questions share one check time. The exact text is
    # needed for first-attempt credit and older notebooks.
    checks = score["sourceChecked"]
    checked_dates = list(dict.fromkeys(q["changedAt"] for q in checks if q and "changedAt" in q))
    check_indices = {v: i for i, v in enumerate(checked_dates)}
    score["checkedDates"] = checked_dates
    score["sourceChecked"] = [check_indices[q["changedAt"]] if q and "changedAt" in q else q for q in checks]
    score["changeDates"] = unique_dates
    score["changed"] = [date_id.get(dates.get(q["id"])) for q in catalog]
    # Correction history for a former ID still matters if it aliases a live ID.
    aliases = json.loads((src / "data/mcq/id-aliases.json").read_bytes())
    score["former"] = [[qid, date_id[date]] for qid, date in dates.items()
                       if qid not in positions and aliases.get(qid) in positions]
    # The ring and the sitting chooser only need official papers. Keep each record in
    # one file. Empty slots in the full sequence preserve the bank order.
    # The exam validator already carries the exact ID sequence of every
    # Basic sitting. Refer to that sequence instead of shipping 900 IDs twice.
    sittings = json.loads((src / "data/mcq/exam-catalog.json").read_bytes())["basicSittings"]
    basic = [qid for key in sorted(sittings)
             for qid in (sittings[key] if isinstance(sittings[key], list) else sittings[key]["ids"])]
    slots = {qid: i for i, qid in enumerate(basic)}
    past = []
    for index, question in enumerate(score["questions"]):
        if question[1]:
            question[0] = slots.get(question[0], question[0])
            past.append([question, score["t"][index], score["c"][index], catalog[index]["examNumber"]])
            score["questions"][index] = None
            score["t"][index] = score["c"][index] = None
    # Encode the original bytes, never a shortened key. All past-grade
    # comparisons still use the complete 24 hex digits or legacy timestamp.
    def encode_hex(values):
        return base64.b64encode(bytes.fromhex("".join(values))).decode("ascii")

    for entry in score["questions"]:
        if entry:
            qid = entry[0]
            if qid.startswith("mcq-") and len(qid) == 28:
                entry[0] = 12
            elif qid.startswith("pq-") and len(qid) == 19:
                entry[0] = 8
            else:
                raise ValueError(f"Unsupported question ID: {qid}")
    score["ids"] = encode_hex(q["id"].split("-", 1)[1] for q in catalog if q["kind"] == "practice")
    tokens = compact["columns"].pop("wording")
    wordings = encode_hex(v for v in tokens if isinstance(v, str))
    compact["legacy"] = {i: value for i, value in enumerate(tokens)
                         if catalog[i]["kind"] == "practice" and not isinstance(value, str)}
    pair = hashlib.sha256(json.dumps([basic, past, score, compact, retired, wordings], separators=(",", ":")).encode()).hexdigest()
    write("data/reader-wordings.json", {"pair": pair, "wordings": wordings})
    write("data/reader-archive.json", {"pair": pair, "rows": retired})
    for name, data in (("data/home-first.json", {"past": past}),
                       ("data/home-question-summary.json", score),
                       ("data/reader-question-index.json", compact)):
        data["pair"] = pair
        write(name, data, ascii_only=True, end="")
    generate_flashcard_data(src, out, paths)


def generate_flashcard_data(src, out, paths):
    write = _writer(out, paths)
    cards = json.loads((src/'data/flashcards.json').read_bytes())
    # The due index drives every deck. Fetch text only for the visible card and the next one.
    parts = {}
    for card in cards:
        part = hashlib.sha256(card["id"].encode()).hexdigest()[0]
        parts.setdefault(part, {})[card["id"]] = card
    for part, rows in parts.items():
        write(f"data/flashcard-text/{part}.json", rows)
    index = {
        "chapters": sorted({str(c["chapter"]) for c in cards}),
        "scope": [c["chapter"] for c in cards],
        "part": "".join(hashlib.sha256(c["id"].encode()).hexdigest()[0] for c in cards),
        "ids": [c["id"] for c in cards],
        "legacy": {c["id"]: c["recallKeys"] for c in cards if c.get("recallKeys")},
    }
    write("data/flashcard-due-index.json", index)
