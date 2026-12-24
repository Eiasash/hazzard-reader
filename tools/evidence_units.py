"""Canonical reader content for the evidence check. No imports from a candidate checkout.

A keyed answer/card keeps its identity across edits. Prose without an ID uses a
digest of the visible words, independently of line number, order or formatting.
The freeze comparison aligns sentences and table rows inside their own sections.
"""
from collections import defaultdict
from difflib import SequenceMatcher
from hashlib import sha256
from html import unescape
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import unicodedata


def _read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def _plain(text):
    # Preserve clinical punctuation, comparisons, negations and units. Ignore
    # layout controls, Markdown emphasis and the targets of inline links.
    text = re.sub(r"!?\[([^\]\n]*)\]\([^)\n]*\)", r"\1", unescape(text))
    text = re.sub(r"\[pp?\.\s*\d+(?:\s*[-–,]\s*\d+)*\]", "", text, flags=re.I)
    text = re.sub(r"\*\*|__|(?<!\w)[*_](?!\s)|(?<!\s)[*_](?!\w)", "", text)
    text = re.sub(r"[\u200b-\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]", "", text)
    return " ".join(unicodedata.normalize("NFC", text).split())


def _digest(text):
    return sha256(text.encode("utf-8")).hexdigest()[:20]


class _StudyHTML(HTMLParser):
    """Convert mixed Markdown/HTML to blocks, preserving paragraphs and table cells."""
    skip = {"section-sources", "study-question-row", "exam-chip", "study-source-link",
            "memory-aid-label", "hams-notes-intro"}
    blocks = {"p", "li", "div", "blockquote", "details", "summary", "figcaption", "section"}
    void = {"br", "hr", "img", "input", "meta", "link", "source", "wbr"}

    def __init__(self):
        super().__init__()
        self.out = []
        self.ignored = []

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if (self.ignored or tag in {"script", "style", "template"} or "hidden" in a
                or self.skip.intersection((a.get("class") or "").split())):
            if tag not in self.void:
                self.ignored.append(tag)
            return
        if tag in self.blocks:
            self.out.append("\n\n")
        elif tag == "pre":
            self.out.append("\n~~~\n")
        elif re.fullmatch(r"h[1-6]", tag):
            self.out.append("\n\n" + "#" * int(tag[1]) + " ")
        elif tag == "tr":
            self.out.append("\n|")
        elif tag == "br":
            self.out.append(" ")
        elif tag == "img" and a.get("alt"):
            self.out.append(a["alt"])

    def handle_endtag(self, tag):
        if self.ignored:
            if self.ignored[-1] == tag:
                self.ignored.pop()
            return
        if tag in self.blocks or re.fullmatch(r"h[1-6]", tag):
            self.out.append("\n\n")
        elif tag == "pre":
            self.out.append("\n~~~\n")
        elif tag in {"td", "th"}:
            self.out.append("|")
        elif tag == "tr":
            self.out.append("\n")

    def handle_data(self, text):
        if not self.ignored:
            self.out.append(text)


def _html(text):
    if "<" not in text:
        return text
    # In Study prose a comparison such as “<two-thirds” is not an opening
    # HTML element. Otherwise the parser consumes prose up to the next tag.
    text = re.sub(r"<(?=[A-Za-z])(?![^<>]*>)", "&lt;", text)
    parser = _StudyHTML()
    parser.feed(text)
    parser.close()
    if parser.ignored:
        raise ValueError("Unclosed Study metadata block")
    return "".join(parser.out)


_REFERENCE = re.compile(r"^(?:Reference|אסמכתא|מקור)\s*·\s*.+")
_LOCATOR = re.compile(r"\[(?:Harrison \d+e, pp?\.?\s*\d|עמ[׳']\s*\d|שנתון \d|למ״ס \d)[^\]]*\][.]?")
_PARTS = {
    "trap": r"(?:Trap|מלכודת)",
    "key-note": r"(?:Key note|הערת מפתח)",
    "current-practice": r"(?:Current practice|נוהג עדכני|פרקטיקה עדכנית)",
}


def _explanation(q):
    """Use the authored copy and its checked option coordinates, never an option as a claim."""
    text = q.get("explanation") or ""
    slots = q.get("optionRationales")
    parts = q.get("explanationParts")
    if not (slots and parts):
        # Older material may predate structured rationales.
        blocks = [text]
    else:
        blocks, rendered = [], []
        for part in parts:
            if "text" in part:
                blocks.append(part["text"])
                rendered.append(part["text"])
                continue
            for i, j in part["options"]:
                slot = slots[i][j]
                option = q["o"][i]
                line = slot["prefix"] + slot["sourceLabel"] + slot["body"]
                rendered.append(line)
                head = "**" + slot["sourceLabel"] + ". " + option + ("" if option.endswith(".") else ".") + "**"
                if not line.startswith(head):
                    raise ValueError("Unexpected option header: " + q["id"])
                yield f"option/{i}" + (f"/{j}" if j else ""), _plain(line[len(head):])
        if "\n".join(rendered) != text:
            raise ValueError("Explanation copies disagree: " + q["id"])
    first = True
    for block in blocks:
        for paragraph in re.split(r"\n\s*\n", block.strip()):
            kind, lines = ("opening" if first else "teaching"), []
            for line in paragraph.splitlines():
                stripped = line.strip()
                if not stripped or _REFERENCE.fullmatch(stripped):
                    continue
                for name, pattern in _PARTS.items():
                    label = re.match(pattern + r"\s*:\s*", stripped, re.I)
                    if label:
                        if lines:
                            yield kind, _plain(" ".join(lines))
                        kind, lines = name, []
                        stripped = stripped[label.end():]
                        break
                lines.append(stripped)
                first = False
            if lines:
                yield kind, _plain(" ".join(lines))


_END = re.compile(r"""[.!?؟。]+[)"'”’“‘\]»״׳]*(?=\s)""")
_SHORT = re.compile(r"(?i)(?:\b(?:e\.g|i\.e|et al|vs|dr|mr|mrs|ms|prof|figs?|refs?|no|ch|vol|pp?|approx)|(?:\b[A-Z]\.)+[A-Z])\.$")


def sentences(text: str):
    """Split a rendered line at sentence ends, preserving clinical numbers and initials."""
    text = _plain(_html(text))
    start = 0
    for end in _END.finditer(text):
        tail = text[max(start, end.end()-20):end.end()]
        if _SHORT.search(tail) or re.search(r"\b[A-Z]\.$", tail):
            continue
        yield text[start:end.end()].strip()
        start = end.end()
    if text[start:].strip():
        yield text[start:].strip()


def _blocks(markdown):
    """Yield semantic blocks. A wrapped paragraph is one stream, a table row one claim."""
    paragraph = []
    fence = False

    def flush():
        value = " ".join(paragraph)
        paragraph.clear()
        if value and not _REFERENCE.fullmatch(value):
            for sentence in sentences(value):
                yield "sentence", sentence

    lines = _html(markdown).splitlines() + [""]
    for number, line in enumerate(lines):
        line = line.strip()
        heading = re.match(r"^(#{1,6})\s+(.+)", line)
        bullet = re.match(r"^(?:[-+*]|\d+[.)])\s+(.+)", line)
        if (not line or heading or bullet or line.startswith(("|", ">", "```", "~~~")) or fence):
            yield from flush()
        if not line or re.fullmatch(r"(?:[-*_]\s*){3,}", line):
            continue
        if line.startswith(("```", "~~~")):
            fence = not fence
        elif fence:
            if re.fullmatch(r"type:\s*(?:bar|line)", line):
                continue
            yield "columns" if line.startswith("title:") else "diagram", _plain(line)
        elif heading:
            yield len(heading[1]), _plain(heading[2])
        elif line.startswith("|"):
            cells = [_plain(s) for s in re.split(r"(?<!\\)\|", line.strip("|"))]
            if not all(re.fullmatch(r":?-+:?", s) for s in cells):
                header = re.fullmatch(r"[\s|:-]+", lines[number+1]) and "|" in lines[number+1]
                yield "columns" if header else "row", " | ".join(cells)
        elif not re.match(r"^(?:Sources?|מקורות)\s*:", line, re.I):
            paragraph.append(bullet[1] if bullet else line.lstrip(">").strip())


def _card_text(obj):
    # Keep all prose, including front, title, column headings, rule rows,
    # nested answer text and traps. Stable IDs and routing data are not claims.
    if isinstance(obj, str):
        yield _plain(obj)
    elif type(obj) in (int, float):
        yield str(obj)
    elif isinstance(obj, list):
        for child in obj:
            yield from _card_text(child)
    elif isinstance(obj, dict):
        for key in sorted(obj, key=lambda k: (k != "front", k)):
            if key not in {"id", "lang", "chapter", "readChapter", "ruleType", "page",
                           "anchor", "href", "recallKeys", "questionIds"}:
                yield from _card_text(obj[key])


class _Index:
    def __init__(self):
        self.units, self.items = {}, {}
        self.copies = defaultdict(int)
        self.recall = {}

    def unique(self, path):
        self.copies[path] += 1
        count = self.copies[path]
        return path if count == 1 else f"{path}~{count}"

    def item(self, path, value):
        if path in self.items:
            raise ValueError("Duplicate canonical identity: " + path)
        self.items[path] = value

    def study(self, chapter, kind, value, section):
        if not value:
            return
        if kind == "sentence" and (value == "Answer" or _LOCATOR.fullmatch(value)):
            return
        key = self.unique(f"study/{chapter}/{kind}/{_digest(value)}")
        self.item(key, {"section": section, "text": value})
        if kind not in {"section", "columns"}:
            self.units[key] = value
        return key

    def page(self, chapter, source):
        # A generated recall card and its authored Study prompt have one evidence key.
        def prompt(match):
            key = match["key"] or chapter + ":" + match["number"]
            ident = self.recall.get(key)
            if not ident:
                return match[0]
            card = self.items[ident]
            value = re.sub(r"^\d+[.)]\s+", "", _plain(_html(match[0])))
            value = value.replace(" Answer ", " ") if match["number"] else value
            if value and value != _plain(card["front"] + " " + card["back"]):
                self.units[ident] += "\n" + value
            return "\n\n"

        source = re.sub(
            r'<details\b[^>]*\bdata-check-key="(?P<key>[^"]+)"[^>]*>.*?</details>'
            r'|\*\*(?P<number>\d+)\.\s+[^<]*?\*\*\s*<details><summary>[^<]*</summary>.*?</details>',
            prompt, source, flags=re.S,
        )
        stack = {}
        for kind, value in _blocks(source):
            if isinstance(kind, int):
                stack = {n: key for n, key in stack.items() if n < kind}
                parent = stack[max(stack)] if stack else ""
                stack[kind] = self.study(chapter, "section", value, parent)
            else:
                self.study(chapter, kind, value, stack[max(stack)] if stack else "")

    def lesson(self, chapter, key, title, paragraphs, rows=()):
        section = self.study(chapter, "section", _plain(title), key)
        for text in paragraphs:
            for sentence in sentences(text):
                self.study(chapter, "sentence", sentence, section)
        for row in rows:
            self.study(chapter, "row", " | ".join(map(_plain, row)), section)


def _study_pages(root):
    """The manifest cannot remove a Study page from evidence by renaming its type."""
    folder = root.resolve() / "chapters"
    special = {"israel_law.md": "law", "required_articles.md": "articles"}
    expected = {p.name for p in folder.iterdir()
                if p.name.lower().endswith("_study.md") or p.name in special}
    seen, files = set(), set()
    for entry in _read(root / "manifest.json")["chapters"]:
        number, name = str(entry["number"]), entry["file"]
        if not re.fullmatch(r"[\w.-]+\.md", name) or name in files or number in seen:
            raise ValueError(f"Ambiguous chapter in manifest: {number}")
        seen.add(number)
        files.add(name)
        study = entry["kind"] == "study"
        if not study and (name.lower().endswith("_study.md") or re.fullmatch(r"(?:H?\d+|law)s", number)):
            raise ValueError(f"Relabelled Study page: {number}")
        if name in special and number != special[name]:
            raise ValueError(f"Relabelled source page: {name}")
        if study or number in special.values():
            path = folder / name
            if path.resolve() != path or not path.is_file():
                raise ValueError(f"Unavailable Study page: {number}")
            expected.discard(name)
            yield number, path
    if expected:
        raise ValueError("Study pages missing from manifest: " + ", ".join(sorted(expected)))


def snapshot(root: Path, *, question_inputs=None, returning_reviews=()) -> tuple[dict[str, str], dict[str, object]]:
    """Return teaching text and freeze identities for the same on-disk tree."""
    root = Path(root)
    index = _Index()
    data = root / "data"
    for q in _read(data / "mcq/all.json"):
        if q.get("retired") and not (
                q.get("kind") == "practice" and q.get("source") == "harrison-rq"
                and q["id"] in returning_reviews):
            continue
        if question_inputs is not None:
            question_inputs[q["id"]] = (q["q"], *q["o"])
        if q["kind"] == "practice":
            index.item("practice/" + q["id"], q)
        for role, value in _explanation(q):
            if value:
                if role == "teaching":
                    role += "/" + _digest(value)
                index.units[index.unique("question/" + q["id"] + "/" + role)] = value
    for kind, cards in (("flashcard", _read(data / "flashcards.json")),
                        ("concept", _read(data / "mistake-cards.json")["cards"])):
        for card in cards:
            key = kind + "/" + card["id"]
            index.item(key, card)
            index.units[key] = "\n".join(_card_text(card))
            if card.get("fromRecall"):
                for check in card["recallKeys"]:
                    index.recall[check] = key
    for number, path in _study_pages(root):
        index.page(number, path.read_text(encoding="utf-8"))
    law = _read(data / "law-cards.json")
    for chapter, cards in (("laws", law["cards"]), ("articles", law["articles"]["cards"])):
        for card in cards:
            table = card.get("table") or {}
            rows = table.get("rows", [])
            # The linked exam stem and bibliographic fields are mirrors. The
            # lesson's own edition comparison and decision basis are authored.
            text = [*card["bullets"], card.get("gap")]
            for q in card["questions"]:
                text.extend((q.get("editionComparison"), q.get("basis") if q.get("showBasis") else None))
            text = list(dict.fromkeys(s for s in text if s))
            page = "articles" if card["id"].startswith("ima-harrison-") else chapter
            index.lesson(page, "lesson/" + card["id"], card.get("studyTitle") or card["title"], text, rows)
            if table:
                index.study(page, "columns", " | ".join(map(_plain, table["headers"])), "lesson/" + card["id"])
    for chapter, aids in _read(data / "memory-aids.json")["chapters"].items():
        for aid in aids:
            section = index.study(chapter, "section", _plain(aid["title"]), "memory")
            for sentence in sentences(aid["mnemonic"]):
                index.study(chapter, "sentence", sentence, section)
            for group in aid["groups"]:
                target = index.study(chapter, "section", _plain(group["title"]), section) or section
                for line in group["items"]:
                    for sentence in sentences(line):
                        index.study(chapter, "sentence", sentence, target)
    return index.units, index.items


def units(root: Path) -> dict[str, str]:
    return snapshot(root)[0]


def items(root: Path) -> dict[str, object]:
    return snapshot(root)[1]


def additions(before_items: dict, after_items: dict) -> set[str]:
    """New identities, plus inserted Study units between unchanged anchors.

    An edit may replace one old sentence or row in its original section. A
    shorter section cannot pay for a new fact elsewhere, even on the same page.
    """
    added = {k for k in after_items if not k.startswith("study/") and k not in before_items}

    def groups(values):
        result = defaultdict(list)
        for k, item in values.items():
            if k.startswith("study/"):
                _, chapter, kind, _ = k.split("/", 3)
                result[chapter, item["section"], kind].append(k)
        return result

    old = groups(before_items)
    renamed = {}
    for group, current in groups(after_items).items():
        chapter, section, kind = group
        prior = old[chapter, renamed.get(section, section), kind]
        if prior == current:
            continue
        for op, a, b, c, d in SequenceMatcher(None, prior, current, autojunk=False).get_opcodes():
            if op in ("insert", "replace"):
                new = [k for k in current[c:d] if k not in before_items]
                removed = [k for k in prior[a:b] if k not in after_items]
                if kind == "section":
                    # One-to-one heading corrections keep their existing contents.
                    renamed.update(zip(new, removed))
                added.update(new[len(removed):])
    return added
