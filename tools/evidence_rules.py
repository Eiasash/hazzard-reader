"""Evidence for changed teaching. Public files contain locators, never source passages."""
import hashlib
import json
import re
import unicodedata
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
from itertools import product

if __package__:
    from . import evidence_units
else:
    import evidence_units

LEDGER = "data/teaching-evidence.json"
APPROVALS = "tools/content-allowlist.json"
TOKEN = re.compile(r"[\w]+(?:[.'/-]\w+)*")
HASH = re.compile("[0-9a-f]{64}")
VERSION = re.compile(r"\bCACHE_VERSION\s*=\s*['\"]v(\d+)['\"]")
QUOTES = str.maketrans("‘’“”", "''\"\"")


def normalized(text):
    s = unicodedata.normalize("NFKC", text).translate(QUOTES)
    s = re.sub(r"[\u00ad\u200b-\u200f\u202a-\u202e\u2060-\u2069\ufeff]", "", s)
    s = re.sub(r"(?<=\w)-[ \t]*\n(?=[a-z])", "", s)
    return " ".join(s.split()).strip("\"' ")


def digest(value):
    payload = json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(payload.encode()).hexdigest()


def sentence_hash(text):
    return hashlib.sha256(normalized(text).encode()).hexdigest()


def sentences(text):
    for fragment in evidence_units.sentences(normalized(text)):
        if TOKEN.search(fragment):
            yield normalized(fragment)


def page_body(source, text):
    if source == "Hazzard 8e":
        text = re.sub(r"^\s*\d+\s*\n(?:PART|CHAPTER) [IVX\d]+\s*\n[^\n]+\n", "", text)
        text = re.sub(r"(?m)^[ \t-]+$", "", text)
    return text.strip()


def source_blocks(text):
    """Separate table cells and list items from neighboring clinical prose."""
    for block in re.split(r"(?m)(?=^[ \t]*(?:TABLE\s+\d+[-–]|[•▪]\s))", text):
        if re.match(r"\s*TABLE\s+", block):
            # A row label on a line by itself followed by its numeric cells.
            yield from re.split(r"(?m)(?=^[^\W\d_][^\n]{0,60}\n[ \t]*\d)", block)
        else:
            yield block


def source_sentences(reader, source, locator, continues=False):
    variants = reader.read_variants(source, locator)
    if not variants or not any(v.strip() for v in variants):
        raise ValueError("empty source")
    if not continues:
        for variant in variants:
            if source.startswith(("subspecialty/", "basic/")) and "key" in source.lower():
                # The official score table has one decision per line and no full stops.
                blocks = variant.splitlines()
            else:
                blocks = source_blocks(page_body(source, variant))
            for block in blocks:
                yield from sentences(block)
        return

    # Never search adjacent pages. Join only the unfinished final sentence
    # on the cited page to the continuation at the top of the next page.
    number = re.fullmatch(r"((?:PDF )?p\. )([1-9]\d*)", locator)
    if not number:
        raise ValueError("a continuation needs an exact starting page")
    current = page_body(source, variants[0])
    fragments = list(sentences(list(source_blocks(current))[-1]))
    if not fragments or re.search(r"[.!?。؟][\"')\]]*$", current):
        raise ValueError("the cited page ends a sentence")
    following = number[1] + str(int(number[2]) + 1)
    try:
        other = page_body(source, reader.read_locator(source, following))
    except reader.NoText as error:
        raise ValueError("unreadable continuation page") from error
    start = fragments[-1]
    end = next(sentences(other), "")
    if not re.search(r"[^\W\d_]", start) or not end or not re.match(r"[a-zא-ת\d(]", end):
        raise ValueError("no defensible continuation across this page break")
    yield normalized(start + "\n" + end)


def receipt(source, locator, sentence, continues=False):
    record = {"source": source, "locator": locator,
              "firstSix": " ".join(TOKEN.findall(normalized(sentence))[:6]), "sha256": sentence_hash(sentence)}
    if continues:
        record["continues"] = True
    return record


# Numeric tokens are compared as exact values. Never accept a substring of
# another magnitude, an arbitrary multiplier, or a new unit without its value.
NUMBER = re.compile(r"(?<![\d.])(?:(?<!\d)[−-])?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|(?<!\d)\.\d+")
SCALES = {
    "kg": ("mass", 10**9), "g": ("mass", 10**6), "mg": ("mass", 1000),
    "mcg": ("mass", 1), "μg": ("mass", 1), "ng": ("mass", Decimal("0.001")),
    "l": ("volume", 1000), "dl": ("volume", 100), "ml": ("volume", 1),
    "m": ("length", 1000), "cm": ("length", 10), "mm": ("length", 1),
    "h": ("time", 3600), "min": ("time", 60), "s": ("time", 1),
    "day": ("time", 86400), "days": ("time", 86400),
    "mol": ("amount", 10**6), "mmol": ("amount", 1000), "μmol": ("amount", 1),
}
UNIT = re.compile(r"\s*(" + "|".join(SCALES) + r")(?:/(" + "|".join(SCALES) + r"))?(?![\w/])", re.I)


def value(number):
    return Decimal(number.replace(",", "").replace("−", "-"))


# Common written cardinals must not evade the numeral check ("two weeks").
_EN = ("zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen "
       "fifteen sixteen seventeen eighteen nineteen").split()
_HE = ("אפס אחד|אחת שניים|שתיים|שני|שתי שלוש|שלושה ארבע|ארבעה חמש|חמישה שש|שישה "
       "שבע|שבעה שמונה תשע|תשעה עשר|עשרה").split()
CARDINAL = {word: i for names in (_EN, _HE) for i, forms in enumerate(names) for word in forms.split("|")}
TENS = {word: i * 10 for names in ("twenty thirty forty fifty sixty seventy eighty ninety",
                                    "עשרים שלושים ארבעים חמישים שישים שבעים שמונים תשעים")
        for i, word in enumerate(names.split(), 2)}
WRITTEN = re.compile(r"\b(" + "|".join(TENS) + r")(?:[- ]ו?(" +
                      "|".join(w for w, n in CARDINAL.items() if 0 < n < 10) +
                      r"))?\b|\b(" + "|".join(CARDINAL) + r")\b", re.I)


def quantities(text):
    text = normalized(text)
    for match in NUMBER.finditer(text):
        unit = UNIT.match(text, match.end())
        yield value(match[0]), unit[0].strip().casefold() if unit else ""
    for match in WRITTEN.finditer(text.casefold()):
        number = CARDINAL[match[3]] if match[3] else TENS[match[1]] + CARDINAL.get(match[2], 0)
        yield Decimal(number), ""


def acuity(pair, claim, source):
    """Visual acuity from 20 feet and from 6 metres: 20/40 is 6/12. Only the exact equal passes."""
    if not isinstance(pair, dict) or set(pair) != {"from", "to"}:
        return None
    sides = [re.fullmatch(r"(20|6)/(\d+(?:\.\d+)?)", str(pair[name])) for name in ("from", "to")]
    if not all(sides):
        return None
    (a, b), (c, d) = ((value(side[1]), value(side[2])) for side in sides)
    if a == c or a * d != c * b or not {(a, ""), (b, "")} <= set(source) or not {(c, ""), (d, "")} <= set(claim):
        raise ValueError("invalid acuity conversion")
    return {(c, ""), (d, "")}


def converted(pair, claim, source):
    def side(name, values):
        raw = normalized(pair[name])
        tokens = list(quantities(raw))
        number = NUMBER.match(raw)
        unit = UNIT.fullmatch(raw, number.end()) if number else None
        if not unit or len(tokens) != 1 or tokens[0] not in values:
            raise ValueError("conversion must use exact quantities on both sides")
        amount, name = tokens[0]
        top, _, bottom = name.partition("/")
        dimension, scale = SCALES[top]
        divisor, denom = SCALES[bottom] if bottom else ("", 1)
        return tokens[0], (dimension, divisor), amount * scale, denom
    if not isinstance(pair, dict) or set(pair) != {"from", "to"}:
        raise ValueError("declare from and to with their units")
    _, lhs, a, b = side("from", source)
    result, rhs, c, d = side("to", claim)
    if lhs != rhs or a * d != c * b:
        raise ValueError("invalid unit conversion")
    return result


def _compatible(left, right):
    return not left or not right or left == right


def _product_units(left, right, result):
    """Match left * right = result by cancelling equal units, without rescaling."""
    a, _, b = left.partition("/")
    c, _, d = right.partition("/")
    x, _, y = result.partition("/")
    return sorted((a, c, y)) == sorted((b, d, x))


def _one_step(number, unit, inputs):
    precision = Decimal(1).scaleb(number.as_tuple().exponent)

    def matches(result):
        return result.quantize(precision, rounding=ROUND_HALF_UP) == number

    for (a, u), (b, v) in product(inputs, repeat=2):
        if _compatible(u, v) and _compatible(unit, u or v):
            if matches(a + b) or matches(a - b):
                return True
        unspecified = not unit or not (u or v)
        if (unspecified or _product_units(u, v, unit)) and matches(a * b):
            return True
        if b and (unspecified or _product_units(unit, v, u)) and matches(a / b):
            return True
    return False


def verify_claim(claim, evidence, lookup, question_inputs=()):
    fields = {"source", "locator", "firstSix", "sha256"}
    if not isinstance(evidence, dict) or not fields <= evidence.keys() <= fields | {"continues", "conversions"}:
        raise ValueError("use source, locator, firstSix, sha256 and optional continues or conversions only")
    if any(not isinstance(evidence[k], str) or not evidence[k].strip() for k in fields):
        raise ValueError("missing evidence field")
    if not HASH.fullmatch(evidence["sha256"]) or len(evidence["firstSix"].split()) > 6:
        raise ValueError("invalid sentence locator")
    continues = evidence.get("continues", False)
    if type(continues) is not bool or not isinstance(evidence.get("conversions", []), list):
        raise ValueError("invalid evidence metadata")
    source, locator = evidence["source"], evidence["locator"]
    sentence = lookup(source, locator, continues).get(evidence["sha256"])
    if not sentence or receipt(source, locator, sentence)["firstSix"] != evidence["firstSix"]:
        raise ValueError("sentence or first six words do not match this locator")
    # Keep each printed precision. Decimal("1.5") and Decimal("1.50") compare equal.
    facts, cited = list(quantities(claim)), set(quantities(sentence))
    supplied = {token for pair in evidence.get("conversions", [])
                for token in acuity(pair, facts, cited) or {converted(pair, facts, cited)}}
    # Only direct inputs may be operands. Never feed a result back into the pool.
    inputs = cited.union(*(quantities(text) for text in question_inputs))
    for number, unit in facts:
        if (number, unit) in supplied or any(n == number and _compatible(unit, u) for n, u in inputs):
            continue
        if not _one_step(number, unit, inputs):
            raise ValueError(f"unverified number {number} {unit}".rstrip())


def read_object(path, default=None):
    if default is not None and not path.exists():
        return default
    def object_pairs(pairs):
        if len(dict(pairs)) != len(pairs):
            raise ValueError(f"duplicate JSON key in {path.name}")
        return dict(pairs)
    if path.resolve() != path.absolute():
        raise ValueError("redirected evidence file")
    obj = json.loads(path.read_bytes(), object_pairs_hook=object_pairs)
    if not isinstance(obj, dict):
        raise ValueError(f"{path.name} must be a JSON object")
    return obj


def release(root):
    return int(VERSION.search((root / "sw.js").read_text(encoding="utf-8"))[1])


def claim_map(key, text):
    return {key + "@" + sentence_hash(s): s for line in text.splitlines() for s in sentences(line)}


def changes(base, root, *, question_inputs=None):
    after, new_items = evidence_units.snapshot(root, question_inputs=question_inputs)
    # Only complete published records approved on main have a source of
    # their own. Keep the addition and correction checks for those records.
    approved = read_object(base / APPROVALS, {"additions": {}})["additions"]
    reviews = {row["id"] for key, row in new_items.items()
               if key.startswith("practice/") and row.get("source") == "harrison-rq"
               and row.get("reviewLayout") and approved.get(key) == digest(row)}
    before, old_items = evidence_units.snapshot(base, returning_reviews=reviews)
    required, expired = {}, set()
    for key in before.keys() | after.keys():
        if before.get(key) == after.get(key):
            continue
        old = claim_map(key, before.get(key, ""))
        new = claim_map(key, after.get(key, ""))
        if not (key.startswith("question/") and key.split("/")[1] in reviews):
            required.update((k, new[k]) for k in new.keys() - old.keys())
        expired.update(old.keys() - new.keys())
    additions = {key: digest(new_items[key]) for key in evidence_units.additions(old_items, new_items)}
    fixes = {}
    if release(base) >= 777 or release(root) > 777:
        # Bind the issue reference to this exact edit. One correction can
        # affect several units in the same question, card or Study chapter.
        groups = {}
        for key in old_items.keys() | new_items.keys():
            old, new = old_items.get(key), new_items.get(key)
            if key not in additions and old != new:
                # A translation changes no teaching claim. Preserve the exact
                # digest for every other edit, addition and published review.
                if (key.startswith("practice/") and old and new and
                        old.get("source") != "harrison-rq" and
                        digest({k: v for k, v in old.items() if k != "he"}) ==
                        digest({k: v for k, v in new.items() if k != "he"})):
                    continue
                group = "/".join(key.split("/")[:2]).replace("practice/", "question/", 1)
                groups.setdefault(group, {})[key] = [digest(old), digest(new)]
        for key in before.keys() | after.keys():
            if (key.startswith("question/") and before.get(key) != after.get(key)
                    and "practice/" + key.split("/")[1] not in additions):
                groups.setdefault("/".join(key.split("/")[:2]), {})[key] = [
                    digest(before.get(key)), digest(after.get(key))]
        fixes = {key: digest(values) for key, values in groups.items()}
    return required, expired, additions, fixes


def check(root, base, reader):
    """Check only new teaching against the local sources and the base's approvals."""
    question_inputs = {}
    required, expired, additions, fixes = changes(base, root, question_inputs=question_inputs)
    previous = read_object(base / LEDGER, {"claims": {}, "corrections": {}})
    data = read_object(root / LEDGER)
    allowed = read_object(base / APPROVALS, {"additions": {}, "unreadable": {}})
    if set(data) != {"claims", "corrections"} or not all(isinstance(x, dict) for x in data.values()):
        return ["Invalid teaching-evidence.json structure"]
    issues = []
    if release(base) >= 777 or release(root) > 777:
        for key, fingerprint in additions.items():
            if allowed["additions"].get(key) != fingerprint:
                issues.append(f"{key}: frozen addition needs exact approval on main ({fingerprint})")
    for key, fingerprint in fixes.items():
        ref = data["corrections"].get(key)
        if not (isinstance(ref, dict) and set(ref) == {"issue", "change"}
                and ref["change"] == fingerprint and isinstance(ref["issue"], str)
                and re.fullmatch(r"[\w#./-]{2,120}", ref["issue"])):
            issues.append(f"{key}: name the error and bind the correction to {fingerprint}")
    for key in data["corrections"].keys() | previous["corrections"].keys():
        if key not in fixes and data["corrections"].get(key) != previous["corrections"].get(key):
            issues.append(f"{key}: correction record unrelated to this edit")

    @lru_cache(maxsize=64)
    def lookup(source, locator, continues):
        return {sentence_hash(s): s for s in source_sentences(reader, source, locator, continues)}

    current, prior = data["claims"], previous["claims"]
    for key in current.keys() | prior.keys():
        if key in expired and key in current:
            issues.append(f"{key}: remove superseded evidence")
        elif key not in required and key not in expired and (
                key not in current or key not in prior or current[key] != prior[key]):
            issues.append(f"{key}: unrelated evidence change")
    for key, text in sorted(required.items()):
        if key not in current:
            issues.append(f"{key}: missing sentence evidence")
            continue
        row = current[key]
        try:
            inputs = question_inputs[key.split("/", 2)[1]] if key.startswith("question/") else ()
            verify_claim(text, row, lookup, inputs)
        except reader.NoText:
            manual = {"source": row["source"], "locator": row["locator"], "record": digest(row)}
            if allowed["unreadable"].get(key) != manual:
                issues.append(f"{key}: unreadable source needs exact manual approval on main ({digest(row)})")
        except (KeyError, ValueError, TypeError, OSError) as error:
            issues.append(f"{key}: {error}")
    return issues
