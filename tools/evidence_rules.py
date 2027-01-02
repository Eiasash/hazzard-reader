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
# A dash after a percent or degree sign is a range (35°-40°), not a minus.
NUMBER = re.compile(r"(?<![\d.])(?:(?<![\w%°])[−-])?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?|(?<!\d)\.\d+")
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
_HE = ("אפס אחד|אחת שניים|שתיים|שני|שתי|שעתיים|יומיים|שבועיים|חודשיים|שנתיים|פעמיים שלוש|שלושה ארבע|ארבעה חמש|חמישה שש|שישה "
       "שבע|שבעה שמונה תשע|תשעה עשר|עשרה").split()
CARDINAL = {word: i for names in (_EN, _HE) for i, forms in enumerate(names) for word in forms.split("|")}
TENS = {word: i * 10 for names in ("twenty thirty forty fifty sixty seventy eighty ninety",
                                    "עשרים שלושים ארבעים חמישים שישים שבעים שמונים תשעים")
        for i, word in enumerate(names.split(), 2)}
WRITTEN = re.compile(r"\b(" + "|".join(TENS) + r")(?:[- ]ו?(" +
                      "|".join(w for w, n in CARDINAL.items() if 0 < n < 10) +
                      r"))?\b|\b(" + "|".join(CARDINAL) + r")\b", re.I)


# What a claim has to prove. A digit inside a name (COVID-19, VES-13, V4, HbA1c), the year of a named source and a
# number word that counts nothing measurable ("one of them", "the two drugs") are words: a writer who had to prove
# them took the name or the number off the page.
YEAR = re.compile(r"19[5-9]\d|20[0-3]\d")
AMOUNT = re.compile(r"\s*(?:IU|units?|kcal|calories|steps|patients|people|women|men|adults|participants|residents)\b", re.I)
LIMIT = re.compile(r"\b(?:about|over|under|above|below|than|to|least|most|of|or|nearly|almost)\s*$", re.I)
# "The guideline of 2024 asks for" names its source as "the 2024 guideline" does: a year behind the name of a source, at the
# end of a phrase or before what the source does. "A study of 2000 frail patients" counts and needs its source.
SOURCE_OF = re.compile(
    r"\b(?:guidelines?|guidance|consensus|statements?|criteria|definitions?|standards?|recommendations?|reviews?|trials?|"
    r"stud(?:y|ies)|surveys?|papers?|reports?|labels?|limits|editions?|regulations?|circulars?|laws?|acts?)\s+of\s*$", re.I)
SOURCE_DOES = re.compile(
    r"\s*(?:[,.;:()\]]|$|(?:above|advises?|adds?|allows?|also|and|are|asks?|begins?|below|calls?|considers?|counts?|credited|did|do|does|draws?|"
    r"even|finds?|forbids?|found|gave|gives?|goes|had|has|have|is|keeps?|limits?|lists?|lowers?|makes?|names?|no|now|offers?|only|"
    r"opens?|prefers?|puts?|recommends?|requires?|says?|sets?|showed|shows?|starts?|suggests?|takes?|uses?|waits?|wants?|was|were)\b)",
    re.I)
COUNTED = re.compile(
    r"(?:[ -](?:or|to|and)[ -][\w-]+)?[ -](?:[^\W\d_]+[ -])?"
    r"(?:days?|weeks?|months?|years?|hours?|minutes?|seconds?|doses?|tablets?|grams?|milligrams?|kilograms?|percent|"
    r"points?|criteria|items?|thirds?|quarters?|half|halves|fold|times|sessions?|episodes?|visits?|injections?|"
    r"met(?:er|re)s?|lit(?:er|re)s?|symptoms?|signs?|features?|findings?|falls?|deficits?|ימים|יום|שבועות|שבוע|חודשים|חודש|שנים|שנה|שעות|שעה|דקות|דקה|פעמים|מנות|נקודות|"
    r"אחוזים|אחוז|קריטריונים)\b|\s+(?:or more\s+)?(?:out\s+)?(?:of\s+(?:the\s+|these\s+|those\s+)?|מתוך\s+)"
    r"(?:\d|(?:two|three|four|five|six|seven|eight|nine|ten)\b)", re.I)


BOUND = re.compile(
    r"(?:\b(?:at least|at most|no more than|no fewer than|no less than|more than|fewer than|less than|up to|"
    r"minimum of|maximum of)|לפחות|לכל היותר|יותר מ-?|פחות מ-?|עד)\s*$", re.I)
OPEN_END = re.compile(r"\s+(?:or (?:more|fewer|less)|ומעלה|או יותר|או פחות)\b", re.I)


# The rate behind a unit, in words: "200 mg a day" is 200 mg/day. It belongs to this one number and to no other.
PER = {"/day": r"\s+(?:a|per|each)\s+day\b", "/h": r"\s+(?:an|per|each)\s+hour\b", "/min": r"\s+(?:a|per|each)\s+minute\b"}


class Unit(str):
    """The unit of a number in a claim, with the rate that stands behind it in words."""
    per = ""


def demanded(text):
    """The quantities of a claim that need a source."""
    text = normalized(text)
    for match in NUMBER.finditer(text):
        start = match.start() + (match[0][0] in "-−")
        if re.search(r"[A-Z]", re.search(r"[\w/-]*$", text[:start])[0]):
            continue
        unit = UNIT.match(text, match.end())
        if (YEAR.fullmatch(match[0]) and not unit and not AMOUNT.match(text, match.end())
                and (not LIMIT.search(text[:match.start()])
                     or SOURCE_OF.search(text[:match.start()]) and SOURCE_DOES.match(text, match.end()))):
            continue
        name = Unit(unit[0].strip().casefold() if unit else "")
        name.per = next((sign for sign, words in PER.items() if unit and re.match(words, text[unit.end():], re.I)), "")
        yield value(match[0]), name
    text = text.casefold()
    for match in WRITTEN.finditer(text):
        if match[3] and not (COUNTED.match(text, match.end()) or OPEN_END.match(text, match.end())
                             or BOUND.search(text[:match.start()])):
            continue
        yield Decimal(CARDINAL[match[3]] if match[3] else TENS[match[1]] + CARDINAL.get(match[2], 0)), ""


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


def beside(text, number, units):
    """Does this number stand in the text with one of these units, also as the lower end of a range (10 to 20 lb)?"""
    text = re.sub(r"(?:(\d+) )?([13])[\u2044/]([24])(?!\d)", lambda m: str(int(m[1] or 0) + int(m[2]) / int(m[3])),
                  normalized(text)).casefold()
    return any(value(match[0]) == number and re.match(
        r"(?:\s*(?:[-–—−]|to|or|and)\s*[\d.,]+)?[\s-]*(?:" + "|".join(map(re.escape, sorted(units, key=len, reverse=True)))
        + r")(?![^\W\d_])", text[match.end():]) for match in NUMBER.finditer(text))


US = {name: (unit, Decimal(size)) for names, unit, size in (
    ("lb lbs pound pounds", "kg", "0.45359237"), ("oz ounce ounces", "g", "28.349523"),
    ("ft foot feet", "m", "0.3048"), ("in inch inches", "cm", "2.54"), ("yard yards", "m", "0.9144"),
    ("mile miles", "km", "1.609344"), ("pint pints", "ml", "473.176"), ("quart quarts", "ml", "946.353"),
    ("gallon gallons", "l", "3.785412"), ("psi", "kpa", "6.894757")) for name in names.split()}
US.update({"fl oz": ("ml", Decimal("29.57353")), "fluid ounces": ("ml", Decimal("29.57353"))})
METRIC = {"kg": {"kg", "kilogram", "kilograms"}, "g": {"g", "gram", "grams"}, "m": {"m", "meter", "meters", "metre", "metres"},
          "cm": {"cm", "centimeters", "centimetres"}, "km": {"km", "kilometers", "kilometres"}, "ml": {"ml", "milliliters"},
          "l": {"l", "liter", "liters", "litre", "litres"}, "kpa": {"kpa"}, "°c": {"°c", "° c", "degrees celsius"}}


KIND = {"km": ("length", 1000), "m": ("length", 1), "cm": ("length", Decimal("0.01")), "kg": ("mass", 1000),
        "g": ("mass", 1), "l": ("volume", 1000), "ml": ("volume", 1)}


def metric(pair, claim, text, source):
    """A unit of the American source in the metric unit of the page: 10 lb is 4.5 kg, 101.5 °F is 38.6 °C.
    A plus sign on both sides marks a rise: +2.4 °F is +1.3 °C."""
    if not isinstance(pair, dict) or set(pair) != {"from", "to"}:
        return None
    raw = [normalized(str(pair[name])).casefold() for name in ("from", "to")]
    rise = all(text.startswith("+") for text in raw)
    sides = [re.fullmatch(r"([\d.,]+)\s*-?(\D+)", text.lstrip("+") if rise else text) for text in raw]
    if not all(sides) or not (sides[0][2] in US or sides[0][2] == "°f"):
        return None
    amount, result, unit = value(sides[0][1]), value(sides[1][1]), sides[1][2]
    if sides[0][2] == "°f":
        exact, wanted, printed = (amount - (0 if rise else 32)) * 5 / 9, "°c", {"°f", "° f", "degrees fahrenheit"}
    else:
        wanted, size = US[sides[0][2]]
        exact, printed = amount * size, {name for name, row in US.items() if row == (wanted, size)}
        # Drinks are printed in plain ounces, pressures in pounds per square inch.
        printed |= {"ml": {"oz", "ounce", "ounces"}, "kpa": {"lb per square inch", "pounds per square inch"}}.get(wanted, set())
    # Half a mile is 800 m on the page, a foot 30 cm: another unit of the same kind.
    given = next((name for name, words in METRIC.items() if unit in words), wanted)
    if given != wanted and KIND.get(given, (0,))[0] == KIND.get(wanted, (1,))[0]:
        exact, wanted = exact * KIND[wanted][1] / KIND[given][1], given
    step = Decimal(1).scaleb(result.as_tuple().exponent)
    near = exact.quantize(step, rounding=ROUND_HALF_UP) == result or wanted != "°c" and abs(exact - result) <= exact / 50
    tokens = {token for token in claim if token[0] == result and token[1] in METRIC[wanted] | {""}}
    if (unit not in METRIC[wanted] or not near or not tokens or not beside(text, result, METRIC[wanted])
            or not beside(source, amount, printed)):
        raise ValueError("invalid conversion to metric units")
    return tokens


PER_LITER = r"\s*[×x*]\s*109\s*/\s*l(?![^\W\d_])"
PER_MICRO = r"\s*(?:/|per )\s*(?:μl|mm3|microliter|cubic millimeter)(?![^\W\d_])"


def cells(pair, claim, text, source):
    """A cell count per liter and per microliter: 50 × 10⁹/L is 50,000/μL. Only the exact equal passes, and each count
    stands beside its own unit in the source and in the claim, also as the lower end of a range."""
    if not isinstance(pair, dict) or set(pair) != {"from", "to"}:
        return None
    sides = []
    for name in ("from", "to"):
        raw = normalized(str(pair[name])).casefold()
        unit = next((unit for unit in (PER_LITER, PER_MICRO) if re.fullmatch(r"[\d.,]+" + unit, raw)), None)
        if not unit:
            return None
        sides.append((value(re.match(r"[\d.,]+", raw)[0]), unit))
    (a, given), (b, wanted) = sides
    beside_unit = lambda amount, unit, words: any(
        value(match[0]) == amount and re.match(r"(?:\s*(?:[-–—−]|to|or|and)\s*[\d.,]+)?" + unit, words[match.end():])
        for words in [normalized(words).casefold()] for match in NUMBER.finditer(words))
    if (given == wanted or (a * 1000 != b if given == PER_LITER else a != b * 1000)
            or not beside_unit(a, given, source) or not beside_unit(b, wanted, text) or (b, "") not in set(claim)):
        raise ValueError("invalid cell count conversion")
    return {(b, "")} | ({(Decimal(109), "")} if wanted == PER_LITER else set())


RATIO = re.compile(r"\b(?:RR|HR|OR|(?i:relative risks?|(?:risk|hazard|odds|rate) ratios?))\b")
BOUNDED = re.compile(r"(?:[<>≤≥=]|\b(?:over|under|above|below))\s*$", re.I)
MEASURED = re.compile(r"a1c|satur|spo2|ejection|\bL?VEF\b|fev1|hematocrit|transferrin", re.I)
# A cut-off is often written without a sign: "the diagnostic threshold is 86.3%". Such words forbid rounding, in the claim and in its source.
CUTOFF = re.compile(r"threshold|cut[- ]?(?:off|point)|\b(?:limits?|targets?|goals?|criteri(?:on|a)|diagnos\w*|normal|reference (?:range|value))\b"
                    r"|\b(?:treat|start|stop|avoid|give|refer|operate)\b[^.;]{0,40}\b(?:when|if|at|from)\b|סף|יעד|גבול|אבחנ", re.I)
SIGN = {"%": r"\s*(?:%|percent\b)", "°": r"\s*(?:°|degrees?\b)"}


def carries(text, number, unit):
    """Does this number stand in the text with this very unit? A deviation in brackets may stand between: 46 (SD 12) degrees."""
    return any(value(match[0]) == number and re.match(r"(?:\s*\([^)]*\))?" + SIGN[unit], text[match.end():], re.I)
               for match in NUMBER.finditer(text))


def is_ratio(source, number):
    """Does this number stand in the source as a ratio: the name of the ratio shortly before it, and no percent or degree sign after it?"""
    return any(value(match[0]) == number and RATIO.search(source[max(0, match.start() - 60):match.start()])
               and not re.match(SIGN["%"] + "|" + SIGN["°"], source[match.end():], re.I) for match in NUMBER.finditer(source))


def rounded(pair, claim, text, source):
    """A result of a study as a whole number: 86.3% is 86%, about 45° is 46°, a hazard ratio of 5.1 is 5 times, a relative
    risk of 1.23 is 23% more, 30.6% is about 3 in 10. Only a declared percentage, angle or ratio. A cut-off, a dose and a laboratory value stay as printed."""
    if not isinstance(pair, dict) or set(pair) != {"from", "to"}:
        return None
    part = re.fullmatch(r"(\d) in (\d+)", normalized(str(pair["to"])))
    if part:   # 65.4% as two thirds, 30.6% as 3 in 10: within two points
        share = re.fullmatch(r"(\d+(?:\.\d+)?)%", normalized(str(pair["from"])))
        a, b = Decimal(part[1]), Decimal(part[2])
        words = normalized(text).casefold()
        if (not share or not b or abs(value(share[1]) - 100 * a / b) > 2 or not carries(normalized(source), value(share[1]), "%") or CUTOFF.search(normalized(text + " " + source))
                or not (f"{a} in {b}" in words or b == 3 and a == 2 and "two thirds" in words)):
            raise ValueError("invalid rounding")
        return {(a, ""), (b, "")}
    sides = [re.fullmatch(r"(\d+(?:\.\d+)?)\s*(%|°|ratio|times)", normalized(str(pair[name])).casefold()) for name in ("from", "to")]
    if not all(sides) or sides[0][2] == "times" or sides[1][2] == "ratio":
        return None
    amount, given, result, wanted = value(sides[0][1]), sides[0][2], value(sides[1][1]), sides[1][2]
    text, source = normalized(text), normalized(source)
    places = [match for match in NUMBER.finditer(text) if value(match[0]) == result]
    whole = amount.quantize(Decimal(1), rounding=ROUND_HALF_UP)
    if given == "ratio":
        printed = is_ratio(source, amount)
        near = whole == result if wanted == "times" else wanted == "%" and (amount - 1) * 100 == result
    else:
        printed = carries(source, amount, given)
        near = wanted == given and (amount != result == whole or given == "°" and result % 5 == 0 and abs(amount - result) <= 2
                                    and all(re.search(r"\babout\s*$", text[:match.start()], re.I) for match in places))
    limit = any(BOUND.search(text[:match.start()]) or BOUNDED.search(text[:match.start()]) or OPEN_END.match(re.sub(r"^\s*[%°]", "", text[match.end():]))
                for match in places)
    names = [str(result)] + [word for word, number in CARDINAL.items() if number == result]
    stated = carries(text, result, wanted) if wanted in SIGN else re.search(r"\b(?:" + "|".join(names) + r")[ -]?(?:times|fold)\b", text, re.I)
    if ("." in sides[1][1] or not near or not printed or not stated or limit or MEASURED.search(text) or CUTOFF.search(text + " " + source)
            or (result, "") not in set(claim)):
        raise ValueError("invalid rounding")
    return {(result, "")}


STEP = re.compile(r"([\d.,]+)\s*([+*/×÷−-])\s*([\d.,]+)\s*=\s*([\d.,]+)")


def worked(steps, inputs):
    """The results of a declared working, as for a corrected calcium: 4 - 2.1 = 1.9, 1.9 * 0.8 = 1.52, 9.7 + 1.52 = 11.2.
    Every operand stands in the source or in the case, or is the result of a step before it. Each result keeps its units:
    a sum needs one and the same, a product or quotient of two measured values may be in a third one ("?")."""
    if not isinstance(steps, list) or not 2 <= len(steps) <= 4:
        raise ValueError("a working has two to four steps")
    pool, results = {}, {}
    for number, unit in inputs:
        pool.setdefault(number, set()).add(unit)
    for step in steps:
        row = STEP.fullmatch(normalized(str(step)))
        if not row:
            raise ValueError("write each step as a + b = c")
        a, b, c = value(row[1]), value(row[3]), value(row[4])
        if a not in pool or b not in pool or row[2] in "/÷" and not b:
            raise ValueError("a step uses a number that is in no source, case or earlier step")
        left, right = pool[a], pool[b]
        if row[2] in "+-−":
            units = {u if u not in ("", "?") else v for u in left for v in right if "?" in (u, v) or _compatible(u, v)}
            if not units:
                raise ValueError("a step adds two different units")
            exact = a + b if row[2] == "+" else a - b
        else:
            units = {u for u in left | right if u} or {""}
            if any(left - {""}) and any(right - {""}):
                units.add("?")
            exact = a * b if row[2] in "*×" else a / b
        if exact.quantize(Decimal(1).scaleb(c.as_tuple().exponent), rounding=ROUND_HALF_UP) != c:
            raise ValueError("a step does not add up")
        pool[c] = results[c] = units
    return results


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


def _same_unit(unit, other):
    """One unit in other letters: mcg is μg, and "200 mg a day" in the claim is 200 mg/day in the source."""
    unit, rate, other = unit.replace("mcg", "μg"), getattr(unit, "per", ""), other.replace("mcg", "μg")
    return unit == other or bool(unit and rate) and other == unit + rate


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


def verify_claim(claim, evidence, lookup, question_inputs=(), case_numbers=()):
    """case_numbers: numbers of an invented case, in a sentence restored on Eias's order. Every other number still needs its source."""
    fields = {"source", "locator", "firstSix", "sha256"}
    if not isinstance(evidence, dict) or not fields <= evidence.keys() <= fields | {"continues", "conversions", "also", "steps"}:
        raise ValueError("use source, locator, firstSix, sha256 and optional continues, conversions, steps or also only")
    also = evidence.get("also", [])
    if not isinstance(also, list) or len(also) > 2 or not isinstance(evidence.get("conversions", []), list):
        raise ValueError("invalid evidence metadata")
    # One claim may rest on up to three source sentences: the rule on one page, its number on another.
    cited, quoted = set(), []
    for row in (evidence, *also):
        if row is not evidence and (not isinstance(row, dict) or not fields <= row.keys() <= fields | {"continues"}):
            raise ValueError("a further receipt holds source, locator, firstSix, sha256 and optional continues only")
        if any(not isinstance(row[k], str) or not row[k].strip() for k in fields):
            raise ValueError("missing evidence field")
        if not HASH.fullmatch(row["sha256"]) or len(row["firstSix"].split()) > 6:
            raise ValueError("invalid sentence locator")
        continues = row.get("continues", False)
        if type(continues) is not bool:
            raise ValueError("invalid evidence metadata")
        sentence = lookup(row["source"], row["locator"], continues).get(row["sha256"])
        if not sentence or receipt(row["source"], row["locator"], sentence)["firstSix"] != row["firstSix"]:
            raise ValueError("sentence or first six words do not match this locator")
        cited |= set(quantities(sentence))
        quoted.append(sentence)
    # Keep each printed precision. Decimal("1.5") and Decimal("1.50") compare equal.
    facts = list(quantities(claim))
    supplied = {token for pair in evidence.get("conversions", []) for token in
                acuity(pair, facts, cited) or cells(pair, facts, claim, "\n".join(quoted)) or metric(pair, facts, claim, "\n".join(quoted))
                or rounded(pair, facts, claim, "\n".join(quoted)) or {converted(pair, facts, cited)}}
    # Only direct inputs may be operands. Never feed a result back into the pool.
    inputs = cited.union(*(quantities(text) for text in question_inputs))
    results = worked(evidence["steps"], inputs) if "steps" in evidence else {}
    printed = normalized("\n".join((*quoted, *question_inputs))).casefold()
    for number, unit in demanded(claim):
        if str(number) in case_numbers:
            continue
        units = results.get(number, ())
        # A result stands with the unit of its working. A third unit (mL/min from age, weight and creatinine) is printed there.
        if unit in units or unit and {"", "?"} & set(units) and unit in printed:
            continue
        if (number, unit) in supplied or any(
                n == number and (_compatible(unit, u) or _same_unit(unit, u)) for n, u in inputs):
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


def changes(base, root, *, question_inputs=None, texts=None):
    after, new_items = evidence_units.snapshot(root, question_inputs=question_inputs)
    if texts is not None:
        texts.update(after)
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
    question_inputs, texts = {}, {}
    required, expired, additions, fixes = changes(base, root, question_inputs=question_inputs, texts=texts)
    previous = read_object(base / LEDGER, {"claims": {}, "corrections": {}})
    data = read_object(root / LEDGER)
    allowed = read_object(base / APPROVALS, {"additions": {}, "unreadable": {}})
    # A sentence that stood word for word in an earlier release and that Eias named to be put back (29.12.2026). The key holds
    # the hash of the whole sentence, the entry its receipt and the case numbers that no source prints. Approved on main first.
    restored = allowed.get("restored", {})
    no_fact, let_through = allowed.get("noFact", {}), []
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
        elif key not in required and key not in expired and current.get(key) != prior.get(key):
            # A better receipt for a sentence that stays is welcome, if it proves the sentence as a new one would.
            sentence = claim_map(key.split("@")[0], texts.get(key.split("@")[0], "")).get(key)
            if key in current and key in prior and sentence:
                required[key] = sentence
            else:
                issues.append(f"{key}: unrelated evidence change")
    for key, text in sorted(required.items()):
        if key not in current:
            # A pointer, a lead-in or a name states no fact, so no source can hold it. It passes only when the exact sentence
            # stands in this list on main, and never with a number, a unit or a dose.
            if no_fact.get(key) == digest(text) and not any(demanded(text)):
                let_through.append(key)
            else:
                issues.append(f"{key}: missing sentence evidence")
            continue
        row = current[key]
        try:
            inputs = question_inputs[key.split("/", 2)[1]] if key.startswith("question/") else ()
            back = restored.get(key, {})
            verify_claim(text, row, lookup, inputs, back.get("caseNumbers", ()) if back.get("receipt") == digest(row) else ())
        except reader.NoText:
            manual = {"source": row["source"], "locator": row["locator"], "record": digest(row)}
            if allowed["unreadable"].get(key) != manual:
                issues.append(f"{key}: unreadable source needs exact manual approval on main ({digest(row)})")
        except (KeyError, ValueError, TypeError, OSError) as error:
            issues.append(f"{key}: {error}")
    if let_through:
        print(f"without a receipt, named on main as no fact: {len(let_through)}")
    return issues
