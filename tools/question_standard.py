"""Question-bank standard. Pure checks are shared by the release generator, vet and push."""
from __future__ import annotations

import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
from collections import Counter, defaultdict
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
BANK = "data/mcq/all.json"
PENDING = "data/mcq/standard-pending.json"
CONTENT_ALLOWLIST = "tools/content-allowlist.json"
PAPER_ALLOWLIST = "tools/official-paper-v776.json"
TRAP_EXEMPT = {
    "mcq-1b9947447ef263b529e44bd0",  # 2020, Q62
    "mcq-3d120d60b44ebbce0e55c23d",  # 2024 May basic, Q117
}

# "US" alone can mean ultrasound. The name of a clinical task force is not a
# claim about the population of the United States.
US = re.compile(
    r"\b(?:Medicare|Medicaid|CMS|NHANES|NSHAP|NSQIP(?!\s+(?:Surgical Risk Calculator|MICA)\b)|SEER|Medigap|CHIP coverage|"
    r"Social Security Administration|Veterans (?:Health Administration|Affairs) (?:coverage|benefits))\b"
    r"|\b(?:United States\b|U\.S\.A?\.?(?!\w)|USA\b)(?![\s-]+Preventive Services)"
    r"|\b(?:in|across|throughout|from) the US\b(?![\s-]+Preventive Services)"
    r"|\b(?:US|(?<!African )(?<!African-)(?<!Native )(?<!North )(?<!Latin )(?<!South )American)"
    r"[\s-]+(?:adults|population|health[\s-]*care (?:system|coverage)|cohorts?|"
    r"patients|data|decedents|deaths|census|residents|women|men|veterans|hospitals|nursing homes|"
    r"mortality|insurance|coverage|services|health plans|beneficiaries|reimbursement|statistics|"
    r"rates|life expectancy|prevalence|incidence|only)\b"
    r"|ארה[\"״׳']?ב|ארצות הברית|מדיקייר|מדיקאיד",
    re.IGNORECASE,
)


def us_hits(text: str) -> list[str]:
    return [match.group() for match in US.finditer(text)]


def no_us(text: str) -> bool:
    return not US.search(text)


# Page numbers belong only on the final reference, never in the teaching text.
LETTERS = ("ABCDEFGHIJ", "אבגדהוזחטי")
REFERENCE_LABELS = ("Reference", "אסמכתא")
HEBREW = re.compile(r"[א-ת]")
REFERENCE = re.compile(r"^(Reference|אסמכתא|מקור) · (.+)$")
HEADING = re.compile(r"^\*\*([A-Jא-י])\. (.*?)\*\*(.*)$")
TRAP = ("Trap:", "מלכודת:")
KEY_NOTE = ("Key note:", "הערת מפתח:")
CURRENT = ("Current practice", "נוהג עדכני", "פרקטיקה עדכנית")
LOCATOR = re.compile(
    r"(?<!\w)(?:pp?\.|pages?|§{1,2}|sections?|articles?|recommendations?|tables?|figures?|"
    r"עמ[׳'״.]?|עמודים|סעיפים?|סעיף|תקנה|טבלה)\s*[A-Z]?\d+(?:[.:-]\d+)*(?:[–-]\d+)?", re.I)
PAGE = re.compile(r"(?<!\w)(?:pp?\.|pages?\b|עמודים|עמוד|עמ[׳'״.]?)\s*[A-Z]?\d+", re.I)
SOURCE_IN_STEM = re.compile(
    r"\b(?:Hazzard|Harrison|Ham['’]s|Kaplan|USMLE|the book|(?:the|this) chapter|according to|Beers|"
    r"(?:table|figure|chapter|ch\.)\s*\d+)\b|לפי הספר|לפי הפרק|על פי הספר|הריסון|האזרד", re.I)
SOURCE_TALK = re.compile(
    r"\b(?:Hazzard|Harrison|Ham['’]s|the book|the chapter|official key|answer key|the source|"
    r"according to (?:the )?(?:book|chapter|text|source|key)|full text unavailable|exam (?:also )?accepts)\b"
    r"|לפי הספר|המפתח הרשמי|לפי המפתח", re.I)
LETTER_TALK = re.compile(
    r"\b(?i:options?|answers?|choices?|responses?)\s+(?:(?i:is|are)\s+)?[A-Jא-י]\b"
    r"|(?<![\w)])\([A-Jא-י]\)(?!\w)|(?:אפשרות|תשובה|חלופה)\s+(?:הנכונה\s+)?(?:היא\s+)?[א-יA-J]\b")
SYMBOL = re.compile(r"[<>≤≥~≈×±]|(?<![A-Za-z])\d+(?:\.\d+)?\s?[xX]\b|\bvs\.?(?=\s)")
US_UNITS = re.compile(
    r"(?:\d\s*(?:°\s*F\b|fahrenheit|lbs?\.?\b|pounds?\b|oz\b|ounces?\b|inches\b|"
    r"feet\b|ft\b|miles?\b|gallons?\b)|\d+\s*(?:['′])\s*\d+\s*[\"″])", re.I)
ABBREVIATION = re.compile(r"\b[A-Z]{3,7}\b")
# Units, technical notation, and words often set in uppercase in English. Roman numerals (factor VII, stage III)
# and GOLD, the lung report every ward calls by that name, need no words in brackets.
NOT_ABBREVIATIONS = set("MOL MMOL MCG AND NOT ALL EXCEPT TRUE FALSE III VII VIII XII XIII GOLD".split())
# Short forms the official papers print bare in stems and choices (MMSE, COPD, CRP, CSF, CURB...). A practice stem or
# choice may use them bare too, as the board does; scan() fills this from the bank's official items (Eias, 20.12.2026).
# An explanation uses them bare as well, and every short form its own question prints: a doctor reads TSH, not thyrotropin.
EXAM_ABBREVIATIONS = set()


def source_language(q, reference=None):
    """Infer the language from the underlying source, never the published explanation."""
    if q.get("sourceType") in {"Law", "Circular", "Procedure", "Yearbook"}:
        return "he"
    source = " ".join(str(x or "") for x in (
        q.get("t"), q.get("ref"), (q.get("sourceChecked") or {}).get("source"),
        (reference or {}).get("reference")))
    if re.search(r"\b(?:Israeli law|MoH (?:circular|procedure))\b"
                 r"|משרד הבריאות|חוזר מינהל|חוק החולה|חוק הכשרות", source, re.I):
        return "he"
    # A Hazzard item may cite the Ministry in English for its Current practice line; its teaching stays English.
    if re.search(r"\bIsrael(?:i)? Ministry of Health\b", source, re.I) and not re.match(r"Hazzard\b", str(q.get("t") or "")):
        return "he"
    # A chapter/collection flag alone does not turn an English textbook into Israeli law.
    return "en"


def language(text):
    return "he" if len(HEBREW.findall(text)) > len(re.findall("[a-zA-Z]", text)) else "en"


def header(letter, option):
    """The option is literal. Its existing full stop, if present, closes the header."""
    return "**" + letter + ". " + option + ("" if option.endswith(".") else ".") + "**"


def words(text):
    return re.findall(r"[^\W_]+(?:[.'’־-][^\W_]+)*", text.lower())


COMMON = set(
    "who what which where when likely first most cause therapy next best change only these those option this "
    "patient patients clinical care finding treatment management older after before common adult daily with into "
    "than that while have from woman year years history more under should following their other same there "
    "effective medical hospital pressure taking cause appropriate normal disease symptoms problem medication "
    "של אל עם את אך או לכן אין יש היא הוא מה איזה איזו לפני אחרי לא נכון יותר אשר בין טיפול טיפולי".split())


def terms(text):
    return {w[:5] for w in words(text) if (len(w) >= 4 or (HEBREW.search(w) and len(w) >= 3)
                                        or w.isnumeric()) and w not in COMMON}


def sentence_count(text):
    # Count terminal marks, excluding common locators and decimals.
    text = LOCATOR.sub("", text)
    text = re.sub(r"\b(?:Dr|Mr|Ms|Mrs|e\.g|i\.e|vs|etc|a\.m|p\.m)\.", "", text)
    return len(re.findall(r"""[.!?]+['"’”)]*(?=\s|$)""", text))


def unexplained(text, allowed=frozenset()):
    """Conservative first-use screen. A reader still checks names, links and short forms."""
    seen = set()
    for match in ABBREVIATION.finditer(text):
        code = match.group()
        if code in seen or code in NOT_ABBREVIATIONS or code in allowed:
            continue
        seen.add(code)
        # Full name followed by (ABC), or ABC (full name).
        before, after = text[:match.start()], text[match.end():]
        if re.search(r"(?:[A-Za-zא-ת-]{2,}\s+){2,}\($", before[-120:]):
            continue
        if re.match(r"\s*\([A-Za-zא-ת-]{2,}\s+[A-Za-zא-ת-]{2,}", after):
            continue
        return code
    return None


# Meaning screen, calibrated against real short and long reasons. A count alone is
# never sufficient. Remove citations first, so a page number cannot rescue a stub.
EMPTY_REASON = re.compile(
    r"^(?:(?:this|that|it|these) (?:is|are|was|were|follows?|matches?|fits?|illustrates?|reflects?) "
    r"(?:exactly |simply )?(?:what |(?:the |a |an )?(?:human |clinical |right |best )?"
    r"(?:evidence|reason|problem|rule|answer|point|key|finding|fact|definition|correct|cause|trap|"
    r"mechanism|distinction|recommendation|rationale|approach|choice|option|next step|immediate plan)\b)"
    r"|(?:population )?studies hint at the opposite\b|(?:not )?(?:the )?(?:wrong|correct|right|best) "
    r"(?:answer|choice|option)\b|(?:זו|זה|זוהי|זהו) (?:התשובה|ההמלצה|הסיבה|האפשרות|הבחירה)\b)", re.I)
FACT = re.compile(
    r"\d|\b(?:because|whereas|unlike|rather than|instead of|therefore|hence|thus|below|above|"
    r"unless|requires?|defined?|indicat(?:es?|ed)|contraindicat\w+|raises?|reduces?|decreases?|increases?|"
    r"worsen\w*|causes?|prevents?|predicts?|avoids?|triggers?|relieves?|excludes?|inhibits?|"
    r"improves?|damages?|exceeds?|produces?|distinguishes?|impairs?|limits?|protects?|"
    r"addresses?|is for|depends on|can lead|can cause|only if|compared with|instead|"
    r"recur\w*|resolve\w*|is a form of|is not a component of|needs? multiple)\b|,\s*not\b"
    r"|(?:\bכי\b|משום|מכיוון|כאשר|בניגוד|ולכן|מחייב|בנוכחות|חובה|אינה מקנה|אינו מקנה|"
    r"לעומת|מעלה|מוריד|מפחית|גורם|מונע|אסור|רק כש|אלא|חלה על|אינו מסוגל|נועד לטיפול)", re.I)


def teaches(reason):
    text = re.sub(r"\s+", " ", LOCATOR.sub("", reason)).strip(" \t().*")
    n = len(text.split())
    if not text or n <= 2 or re.search(r"\b(?:is often more appropriate|without the risks of other drugs)$", text, re.I):
        return False
    if EMPTY_REASON.match(text) and (n <= 11 or not FACT.search(text)):
        return False
    if re.match(r"^(?:this|that|it|these|not the|not a|זו|זהו|זוהי|אלה|אלו)\b", text, re.I) and n <= 6:
        return False
    if n < 12 and not FACT.search(text):
        # A named clinical relationship or a contrast may be concise and specific.
        return bool(n >= 5 and re.search(
            r"\b(?:without|despite|describe[sd]?|needs?|uses?|measures?|suggests?|confirms?|"
            r"manifests?|ineffective|failed|unproven|typically|after|before|risk of|associated with|"
            r"protective|characteristic|presents?|precede[sd]?|not .+ but)\b"
            r"|(?:ולא|כאשר|חובת|היעדר|עם תחילת|מותר|כשאין|בהיעדר|מונעת|מבחין)", text, re.I))
    return True


AGE = re.compile(
    r"\b\d{1,3}[- ](?:years?[- ]old|y[/ ]?o)\b|\b(?:aged?|age of)\s*\d+\b|"
    r"\b(?:man|woman|patient),?\s+\d{2,3}\b|(?:ב?[הל]?ב[ןת])\s*[-־]?\s*\d{1,3}\b", re.I)
SETTING = re.compile(
    r"\b(?:clinic|ward|hospital\w*|admitted|outpatient|inpatient|home|emergency department|"
    r"long-term care|rehab\w*|facility|hospice|surgery|postoperative|consultation|"
    r"resident|patient|caregiver|intubated|on dialysis|follow-up|nursing)\b|"
    r"מאושפז|אשפוז|מחלקה|בית אבות|בקופה|במוסד|בקהילה|במרפאה|מטופל|בדייר|בחדר מיון|בבית", re.I)
FINDING = re.compile(
    r"\d|\b(?:new|taking|takes|started|receives|history|exam\w*|has|reports|known|presents|"
    r"shows?|finds?|reveals?|found|remains|after|abnormal|unable|difficulty|develop\w*|"
    r"denies|progressive|worsening|decline|falls?|pain|loss|risk|intoleran\w*|"
    r"positive|negative|on [a-z]+ therapy|with [a-z-]+ [a-z-]+)\b|"
    r"סובל|עם |יש |לאחר|ברקע|בבדיק|אובח|נמצא|מסרב|חשד|מתקשה|זקוק|ירידה|לוקה|נקבע|נוטל|מבקש", re.I)
ASK = re.compile(
    r"\b(?:what|which|how|when|who|why|where|should|would|recommend|choose|select|most likely)\b"
    r"|(?:^|\s)(?:מה|מהו|מהי|מתי|מהם|מי|ממי|כיצד|איך|איזה|איזו|אילו|האם|למי|באיזה|באיזו|לאן|לאיזה|לאיזו|אל מי)\b", re.I)
RECALL = re.compile(
    r"\b(?:by definition|definition of|defined as|what (?:does|do) .* stand for|"
    r"which (?:description|definition|pair of|listed .{0,28} belongs to)|"
    r"what (?:percentage|proportion|fraction) of|in what proportion|which intervention achieved this|"
    r"which (?:of the following )?(?:statement|option)s? (?:about .{0,40} )?(?:is|are) (?:true|false|correct))\b"
    r"|^(?:what is (?!the .{0,30}(?:step|treatment|management|approach|action|strategy|test|plan|diagnosis|"
    r"cause|dose|drug|setting|placement|referral|disposition|goal))"
    r"[\w -]{1,30}\?|which .{0,36} belongs to)|מהי ההגדרה|מה פירוש|מה נכון לגבי|מה קובע חוק", re.I)
NEGATIVE_ASK = re.compile(r"\b(?:not|except|least|incorrect|false|never)\b|(?:^|\s)(?:לא|אינו|אינה|מלבד|חוץ|שגוי|שגויה)\b", re.I)
EXCLUDES = re.compile(
    r"\b(?:no|not|without|denies|denied|never|nor|free of|excluded|ruled out|negative for)\b"
    r"|(?:^|\s)(?:ללא|אין|שולל|שוללת|נשלל|לא נמצאו)\s", re.I)
ABSOLUTE = re.compile(
    r"\b(?:always|never|only|all|none|must|exclusively|regardless|impossible|every patient)\b"
    r"|(?:^|\s)(?:תמיד|לעולם|אף פעם|בשום|אסור בכל|בכל מקרה|לחלוטין|אך ורק)\b", re.I)
HEDGE = re.compile(r"\b(?:may|can|usually|often|generally|some|might|typically)\b|בדרך כלל|לרוב|עשוי|ייתכן|לפעמים|עלול", re.I)
# Additional commitment cues for choices.hedge only. Keep the original
# whole-option test and the independent absolute-choice rules intact.
CAUTIOUS = re.compile(
    HEDGE.pattern +
    r"|\b(?:could|possibly|probably|likely|plausible|consider|discuss|review|reassess(?:ment)?|"
    r"evaluat(?:e|ion)|assess(?:ment)?|merits?|warrants?|remains?|still|uncertain|unclear|"
    r"caution|cautious(?:ly)?|individuali[sz]e|favou?rs?|suggests?|supports?|contributing|"
    r"depends|tailor|weigh|monitor|explore|if possible|undermines?)\b"
    r"|\b(?:ו?ש?(?:רשאי(?:ת|ם)?|רשאיות|מותר(?:ת|ים|ות)?|ניתן|יוכל|תוכל|אפשר|לאפשר|לשקול|שקילת|בחינת)"
    r"|ו?[בלמכ]?הערכה)\b", re.I)
COMMITTED = re.compile(
    ABSOLUTE.pattern +
    r"|\b(?:requires?|required|establish(?:es)?|proves?|confirms?|excludes?|rules?\s+out|"
    r"sufficient|removes?|eliminates?|entire(?:ly)?|cannot|by itself|alone)\b"
    r"|\bו?ש?(?:חובה|חייב(?:ת|ים|ות)?|נדרש(?:ת|ים|ות)?|אסור(?:ה|ים|ות)?)\b", re.I)
# A distinctive close can give away the answer even after a long first
# action. Keep concrete follow-up after starting a treatment out of this.
FOLLOW_UP = re.compile(
    r"\band\s+(?:reassess(?:\s+(?:him|her))?\s*[.!]?$|tailor\b)"
    r"|^(?:stop|hold|withhold|defer|withdraw|pause|discontinue)\b.*\band\s+(?:reassess|monitor)\b", re.I)
SELF_REASON = re.compile(
    r",\s*(?:as\s+(?!(?:far|soon|needed|required|appropriate|tolerated|well|long|part)\b)"
    r"|since\s+(?!\d)|for\s+this\s+reason\b)|\bbecause\b|"
    r"(?:^|\s)(?:כי|שכן|משום|מפני|כיוון|מכיוון|מאחר)\s", re.I)
GIVEAWAY = re.compile(
    r"before (?:evaluating|investigating|medical|clinical|assessing|precipitant)|"
    r"prioritize (?:sedation|mood treatment) before|defer .{0,80} evaluation until|"
    r"makes people more alert|increase ibuprofen to permit|function is preserved despite|"
    r"without (?:any )?(?:clinical|medical|diagnostic) (?:evaluation|assessment)|"
    r"(?:all|none) of the above|כל התשובות נכונות|אף תשובה", re.I)
CONTRAST = re.compile(r"\b(?:mild|severe|before|after|prior to|following|קל|קלה|חמור|חמורה|קשה|לפני|אחרי|לאחר)\b", re.I)
NUMBER = re.compile(r"\d+(?:[.,]\d+)?")
DETAIL = re.compile(
    r"\b(?:cut[- ]?off|threshold|criterion|criteria|percentile|ratio|stage \w|table [\dA-Z]|"
    r"dose|duration|interval|score|target|range|timing|maximum|minimum|frequency)\b"
    r"|סף|לפחות|לכל היותר|מינון|תדירות|טווח|תקופה|קריטריו", re.I)


def stem_rules(stem):
    """Screen for interpretable case data and an actual decision, independent of the options."""
    faults = set()
    clauses = re.split(r"(?<=[.!?])\s+", stem.strip())
    ask = clauses[-1]
    # A bare age in a query is not an observation.
    case = " ".join(clauses[:-1]) or stem
    context = AGE.search(case) or SETTING.search(case)
    if not context or not FINDING.search(AGE.sub("", case)):
        faults.add("stem.case")
    if not ASK.search(ask) or "?" not in ask:
        faults.add("stem.decision")
    if RECALL.search(ask) or (not context and ASK.match(stem.strip())):
        faults.add("stem.recall")
    if NEGATIVE_ASK.search(ask):
        faults.add("stem.negative")
    if len(stem.split()) < (16 if language(stem) == "he" else 22):
        faults.add("stem.short")
    return faults


CLAUSE_BREAK = re.compile(
    r"(?:;|,(?!\d{3}\b))\s*(?:and\s+)?|\s*\+\s*|\s+(?:and|with|plus|despite|alongside|to|for|over)\s+| ו-"
)


def converges(options, key):
    """Only one option combines the most frequent value in every parallel slot."""
    rows = [CLAUSE_BREAK.split(" ".join(t.casefold().split()).rstrip(".")) for t in options]
    if len(rows[key]) < 2 or any(len(row) != len(rows[key]) for row in rows):
        return False
    candidates = set(range(len(rows)))
    varying = 0
    for column in zip(*rows):
        # A long repeated phrase may lose a leading modifier in one choice.
        # Keep short values, negations and numerical cutoffs distinct.
        values = []
        for phrase in column:
            first, _, rest = phrase.partition(" ")
            if (rest in column and len(rest.split()) >= 4 and first.isalpha()
                    and first not in {"no", "not", "without", "never", "avoid", "stop"}):
                phrase = rest
            values.append(phrase)
        counts = Counter(values)
        if len(counts) == 1:
            continue
        varying += 1
        (mode, n), (_, runner_up) = counts.most_common(2)
        if n == runner_up or values[key] != mode:
            return False
        candidates.intersection_update(i for i, v in enumerate(values) if v == mode)
    return varying >= 2 and candidates == {key}


def hedge_cue(options, key):
    """Detect a unique hedge, a cautious opening or follow-up, or a contrast with firm alternatives."""
    answer = options[key]
    if not CAUTIOUS.search(answer):
        return False
    others = [text for i, text in enumerate(options) if i != key]
    if HEDGE.search(answer) and not any(HEDGE.search(t) for t in others):
        return True

    if FOLLOW_UP.search(answer) and not any(FOLLOW_UP.search(t) for t in others):
        return True

    def opens_cautiously(text):
        # A follow-up after a firm first action is not a cautious opening.
        opening = re.split(r"[;:]|\s+(?:and|then|but)\s+", text, maxsplit=1, flags=re.I)[0]
        return CAUTIOUS.search(" ".join(opening.split()[:3]))

    return (opens_cautiously(answer) and not any(map(opens_cautiously, others))
            or sum(bool(COMMITTED.search(t)) for t in others) >= 2)


def choice_rules(q):
    stem, opts, key = q["q"], q["o"], q["c"]
    faults = set()
    if len(opts) not in {4, 5} or q.get("accepted") != [key]:
        faults.add("choices.single-best")
    if len(set(t.strip().casefold() for t in opts)) != len(opts):
        faults.add("choices.duplicate")
    others = [i for i in range(len(opts)) if i != key]
    # Length, numbers and words shared with the stem never fail an item on their own: the
    # 2023-26 papers have them (Eias, 20.12.2026). The blind test decides.
    if hedge_cue(opts, key):
        faults.add("choices.hedge")
    if any(GIVEAWAY.search(t) for t in opts):
        faults.add("choices.giveaway")
    similar = [CONTRAST.sub("#", t.casefold()).strip() for t in opts]
    if any("#" in t and similar.count(t) > 1 for t in similar):
        faults.add("choices.pair")
    if converges(opts, key):
        faults.add("choices.convergence")
    article = re.search(r"\b(a|an)\s*\??$", stem, re.I)
    if article:
        fits = [bool(re.match("[aeiou]", t.strip(), re.I)) == (article[1].lower() == "an") for t in opts]
        if fits[key] and sum(fits) == 1:
            faults.add("choices.grammar")
    opt_terms = [terms(t) for t in opts]
    if any(len(t.strip()) >= 5 and re.search(r"(?<!\w)" + re.escape(t.strip()) + r"(?!\w)", stem, re.I)
           for t in opts):
        faults.add("stem.names-choice")
    negative = set()
    for match in EXCLUDES.finditer(stem):
        clause = re.split(r"[.;:?!]", stem[match.end():], maxsplit=1)[0]
        negative.update(terms(clause))
    negative -= {"other", "patie", "older", "daily", "recen", "chang", "sympt", "signs", "histo",
                 "drugs", "medic", "treat", "anyth", "night", "since", "still", "chann", "longe",
                 "speci", "clear", "known", "their", "there", "prima"}
    if any(negative & opt_terms[i] for i in others):
        faults.add("stem.rules-out-choice")
    return faults


def rendered_lines(q):
    """Reassemble precisely what the reader consumes, retaining order and directional marks."""
    labels = []
    text = []
    slots = q["optionRationales"]
    if len(slots) != len(q["o"]) or any(len(rs) != 1 for rs in slots):
        raise ValueError("expected one rationale per option")
    for part in q["explanationParts"]:
        if "text" in part:
            text.append(part["text"])
        else:
            for i, j in part["options"]:
                r = slots[i][j]
                labels.append((i, j))
                text.append(r["prefix"] + r["sourceLabel"] + r["body"])
    if labels != [(i, 0) for i in range(len(slots))]:
        raise ValueError("rationale order or coverage")
    return "\n".join(text)


def option_blocks(q):
    """Yield the option index and its reason from the authored display blocks."""
    for line in q.get("explanation", "").splitlines():
        match = HEADING.match(line)
        if match:
            idx = next(alphabet.index(match[1]) for alphabet in LETTERS if match[1] in alphabet)
            yield idx, match[3].strip()


def names_distractor(q, trap):
    """A non-generic cue shared with a distractor must distinguish it from the key."""
    wrong = [i for i in range(len(q["o"])) if i not in q["accepted"]]
    if not wrong:
        return True  # No rejected option in an all-accepted sitting. Review the tempting error by hand.
    # The immutable AS/MS/TR/MVP choices have no four-letter token.
    # An exact, case-sensitive wrong abbreviation is still a specific trap.
    if q["kind"] == "past" and all(re.fullmatch(r"[A-Z]{2,3}", o) for o in q["o"]):
        tokens = set(re.findall(r"\b[A-Z]{2,3}\b", trap))
        accepted = {q["o"][i] for i in q["accepted"]}
        return any(q["o"][i] in tokens - accepted for i in wrong)
    # Source-language prose often translates the immutable Hebrew choices.
    # A lexical match across scripts cannot establish which one was named.
    if language(" ".join(q["o"])) != language(trap):
        return True
    # "Stopping it is tempting because ..." names the choice before the word,
    # "It is tempting to stop the drug, because ..." names it after the word.
    before, *after = re.split(r"\btempt\w*|מפת\w*", trap, maxsplit=1, flags=re.I)
    name = terms(re.split(r",\s*but\b", before, maxsplit=1, flags=re.I)[0])
    if not name and after:
        name = terms(re.split(r"\b(?:because|since|but)\b|אבל|אך|משום|מפני|\bכי\b", after[0], maxsplit=1, flags=re.I)[0])
    overlap = [len(name & terms(t)) for t in q["o"]]
    return max(overlap[i] for i in wrong) > max(overlap[i] for i in q["accepted"])


# A scoring announcement is not a clinical discrepancy. Look for both the
# competing claim and a basis for it; a reader must still verify either claim.
NOTE_EVIDENCE = re.compile(
    r"\b(?:Hazzard|Harrison|book|text(?:book)?|chapter|ch\.|table|guidelines?|criteria|"
    r"recommendations?|trial|study|scale|edition|source|prescribing information|label|"
    r"standards?|row|passage|version|guidance|misprint\w*|erratum|printed)\b|"
    r"הספר|בטבלה|פרק|בהנחיות|המקור|הקריטריונים|במחקר|בהוראות|טעות דפוס", re.I)
NOTE_CONTRAST = re.compile(
    r"\b(?:but|whereas|although|instead|yet|while|rather than|unlike|contradict\w*|"
    r"conflict\w*|disagree\w*|differs?|misprint\w*|incorrectly|versus|no longer|"
    r"by contrast|in contrast|inconsistent|wrongly|contrary to)\b|,\s+not\b|"
    r"אבל|לעומת|ואילו|בניגוד|סותר|סתירה|בעוד|שגיאת|טעות דפוס", re.I)
NOTE_SCORING = re.compile(
    r"\b(?:the (?:official |final )?key|(?:also )?accept(?:s|ed)|credit(?:s|ed)?|scoring)\b"
    r"|המפתח|התקבלו|התקבלה|זיכתה|ניקוד", re.I)
NOTE_CLAIM = re.compile(
    r"\b(?:says?|states?|describes?|lists?|prints?|defines?|recommends?|reports?|requires?|"
    r"advises?|identif(?:y|ies)|supports?|gives?|excludes?|specif(?:y|ies)|classif(?:y|ies)|puts?)\b"
    r"|מצוין|מתאר|מגדיר|נכתב|ממליץ|קובע|מחייב", re.I)


def states_conflict(note):
    if not NOTE_EVIDENCE.search(note):
        return False
    if NOTE_CONTRAST.search(note):
        return True
    # Two distinct statements can disagree without an explicit "but".
    claims = re.split(r"[.;]\s+", PAGE.sub("", note))
    # A named statement of what the source teaches must be separate from
    # the account of how credit was assigned or what the other source teaches.
    evidence = [i for i, s in enumerate(claims) if NOTE_EVIDENCE.search(s)]
    scoring = [i for i, s in enumerate(claims) if NOTE_SCORING.search(s)]
    return (any(NOTE_CLAIM.search(claims[i]) and any(i != j for j in scoring) for i in evidence)
            or len(evidence) >= 2 and any(NOTE_CLAIM.search(s) for s in claims))


# Identify attribution in teaching prose. The immutable option heading, the
# final citation, source conflicts and current-practice box stay separate.
ATTRIBUTION = re.compile(
    r"\b(?:Cochrane|et al\b|the (?:official |final |answer )?key (?:accepts?|credits?|gives?|lists?)|"
    r"(?:the|this) (?:table|text|article|paper|guideline|source|passage|authors?) "
    r"(?:used|cited|quoted|shown|above|below|here|says?|states?|lists?|recommends?|"
    r"reports?|found|concludes?|shows?|showed|describes?|according)|"
    r"(?:according to|as (?:described|reported|shown|stated) in) (?:the |this )?"
    r"(?:article|paper|review|table|guidelines?|study|trial|authors?)|"
    r"(?:table|figure|chapter)\s+\d+(?:[-.]\d+)?\s+(?:shows?|gives?|supports?|lists?|states?|reports?))\b"
    r"|לפי (?:הטבלה|המאמר|המחקר|המקור)|הטבלה (?:כאן|שבה|מציינת)|המפתח (?:מקבל|מזכה)", re.I)
BYLINE = re.compile(
    r"\b(?:[A-Z][a-z]+(?:[A-Z][a-z]+)?(?: (?:and|&) [A-Z][a-z]+)?"
    r"(?: \((?:19|20)\d{2}\))? (?:reported|reports|writes?|wrote|describes?|described|"
    r"concluded|found|demonstrated|showed|argues?|proposed)|"
    r"(?:[A-Z][a-z]+ and [A-Z][a-z]+|[A-Z][a-z]+['’]s) (?:article|study|paper|review)|"
    r"(?!(?:ICU|MRI|PET|EEG|ECG|EP|IPF|RCT|BMD|CT|III|II|ICD|PPI|GET)\b)[A-Z][A-Z0-9-]{2,}(?: [IVX]+)? (?:study|trials?|review))\b")
CITED_AUTHOR = re.compile(
    r"(?:^|[.;:]\s+)([A-Z][a-zA-Z'’\-]{2,}(?: (?:and|&) [A-Z][a-zA-Z'’\-]+)?)"
    r"(?: [A-Z]{1,3})?(?: et al\.?)?,\s+(?=[A-Z])")
TITLE = re.compile(r"(?:^|[;,]\s+)([A-Z][^,;\n]{15,130})(?=[,;]|$)")


def body_attribution(prose, reference):
    mention = re.search(
        r"\b(?:[Aa]ccording to|[Rr]eported by|[Aa]s described by|(?:article|review|study|paper) by) "
        r"[A-Z][a-zA-Z-]{2,}(?=[,;.]| (?:and|et al|\(\d{4}\)))", prose)
    if mention:
        return mention[0]
    match = ATTRIBUTION.search(prose)
    if match:
        return match[0]
    for match in BYLINE.finditer(prose):
        phrase = match[0]
        if not re.match(r"(?:[A-Z]{3,}|.* (?:and|&) |.*['’]s |.*\(\d{4}\))", phrase):
            if phrase.split()[0] not in CITED_AUTHOR.findall(reference):
                continue
        return phrase
    for name in CITED_AUTHOR.findall(reference):
        if re.search(r"\b" + re.escape(name) + r"\b", prose):
            return name
    for title in TITLE.findall(reference):
        if len(title.split()) >= 4 and title.casefold() in prose.casefold():
            return title
    return None


def multiple_credit(q, note, he):
    # Match paper order exactly. The reader remaps this one list on a shuffle.
    alphabet = LETTERS[1 if HEBREW.search(q["q"]) else 0]
    labels = ", ".join(alphabet[i] for i in sorted(q["accepted"]))
    prefix = ("המפתח מקבל " if he else "The key accepts ") + labels + ". "
    if not note.startswith(prefix):
        return False
    outcome, _, evidence = note[len(prefix):].partition(". ")
    if len(q["accepted"]) == len(q["o"]):
        valid = outcome in {"Question cancelled", "Question cancelled on appeal", "השאלה בוטלה", "השאלה בוטלה בערעור"}
    else:
        valid = outcome in {
            "An answer was added on appeal", "Two answers were added on appeal",
            "The original key already credited multiple answers",
            "The published key gives credit for multiple answers",
            "נוספה תשובה בערעור", "נוספו שתי תשובות בערעור",
            "כבר במפתח המקורי התקבלו כמה תשובות", "במפתח שפורסם התקבלו כמה תשובות",
        }
    # A score or a bare citation cannot substitute for a clinical explanation.
    return valid and teaches(evidence) and not NOTE_SCORING.match(evidence)


def explanation_rules(q, reference=None, *, revision=True):
    """Run every teaching test for every live item, official papers included."""
    bad = set()
    text, opts = q.get("explanation", ""), q["o"]
    lines = text.splitlines()
    he = source_language(q, reference) == "he"
    opening = re.match(r"^\*\*(.+?)\*\*", text)
    if not opening or not 1 <= sentence_count(opening[1]) <= 2 or len(opening[1].split()) > 40:
        bad.add("opening")
    if text.count("**") % 2:
        bad.add("bold")
    if not q.get("optionRationales") or not q.get("explanationParts"):
        bad.add("blocks")
    else:
        try:
            if rendered_lines(q) != text:
                bad.add("rendered-copy")
        except (KeyError, ValueError, IndexError, TypeError):
            bad.add("rendered-copy")

    refs = [(i, REFERENCE.match(line)) for i, line in enumerate(lines) if REFERENCE.match(line)]
    ref = refs[-1][1][2] if refs else ""
    if len(refs) != 1 or refs[0][0] != len(lines) - 1 or not LOCATOR.search(ref):
        bad.add("reference")
    if refs and refs[-1][1][1] != REFERENCE_LABELS[he]:
        bad.add("reference-label")
    if q["kind"] == "practice" and ref:
        title = q.get("t", "")
        # A mixed citation may legitimately list a second source. Match the
        # named item source, not the bare presence of some other textbook.
        named = re.search(r"\b(?:Hazzard|Harrison|Beers|NICE|Precedex|4AT|AMT4)\b", title, re.I)
        if not title.strip() or (named and named[0].casefold() not in ref.casefold()):
            bad.add("source-field")
    cited = ref if q["kind"] == "past" else " ".join(
        (ref, q.get("ref", ""), q.get("t", ""), (q.get("sourceChecked") or {}).get("source", "")))
    if re.search(r"\b(?:UpToDate|GRS)\b", cited, re.I):
        bad.add("forbidden-source")

    letters, reasons, body, section_order = [], [], [], []
    blocks_at, traps, notes, updates = [], [], [], []
    # Only byte-identical official choice quotations are exempt. Keeping the rest
    # of the same line ensures a US claim after the header is still checked.
    authored = []
    for i, line in enumerate(lines):
        if not line.strip():
            continue
        block = HEADING.match(line)
        if block:
            label, value, reason = block.groups()
            exact = len(letters) < len(opts) and line.startswith(header(label, opts[len(letters)]))
            if not exact:
                bad.add("header")
            letters.append(label)
            blocks_at.append(i)
            section_order.append(1)
            reasons.append(reason.strip())
            body.append(reason)
            authored.append(reason if q["kind"] == "past" and exact else line)
            continue
        authored.append(line)
        if line.startswith(TRAP):
            traps.append(i)
            section_order.append(2)
            body.append(line)
        elif line.startswith(KEY_NOTE):
            notes.append(i)
            section_order.append(3)
        elif line.startswith(CURRENT):
            updates.append(i)
            section_order.append(4)
        elif REFERENCE.match(line):
            section_order.append(5)
        else:
            body.append(line)
            section_order.append(0)

    if len(opts) != len(letters) or "".join(letters) not in [alphabet[:len(opts)] for alphabet in LETTERS]:
        bad.add("blocks")
    if "blocks" in bad or any(not teaches(r) for r in reasons):
        bad.add("teaching")
    for reason in reasons:
        if not re.match(r"""^[^\w]*[A-Zא-ת0-9]""", reason):
            bad.add("capital")
        if not 1 <= sentence_count(reason) <= 2 or not re.search(r"""[.!?]['"’”)]*$""", reason):
            bad.add("sentences")
    if blocks_at and blocks_at[-1] - blocks_at[0] + 1 != len(blocks_at):
        bad.add("block-spacing")
    if section_order != sorted(section_order) or len(notes) > 1 or len(updates) > 1:
        bad.add("order")
    if (len(traps) != 1 and q["id"] not in TRAP_EXEMPT) or len(traps) > 1:
        bad.add("trap")
    for i in traps:
        trap = lines[i].partition(":")[2].strip()
        if not lines[i].startswith(TRAP[he]):
            bad.add("trap-label")
        if not trap or not names_distractor(q, trap) or not teaches(trap):
            bad.add("trap-content")
        if i + 1 >= len(lines) or lines[i + 1].strip():
            bad.add("trap-spacing")
    if revision and any(any(prefix in line for prefix in KEY_NOTE) and not line.startswith(KEY_NOTE)
                        for line in lines):
        bad.add("key-note")
    multiple = len(q["accepted"]) > 1
    if multiple and len(notes) != 1:
        bad.add("key-note")
    for i in notes:
        note = lines[i].partition(":")[2].strip()
        valid = multiple_credit(q, note, he) if multiple else (not revision or states_conflict(note))
        if not note or not lines[i].startswith(KEY_NOTE[he]) or not valid:
            bad.add("key-note")
        if q["kind"] == "practice" and not he and (
                "Hazzard" not in note or not re.search(r"Hazzard[^;]*?(?:pp?\.|pages?)\s*\d", ref, re.I)):
            bad.add("key-note")
    for i in updates:
        if not re.search(r"\b(?:19|20)\d{2}\b", lines[i]):
            bad.add("current-practice")

    prose = "\n".join(body)
    all_text = "\n".join(authored)
    if PAGE.search("\n".join(line for line in authored if not REFERENCE.match(line))):
        bad.add("body-page")
    if (language(prose) == "he") != he:
        bad.add("language-yearbook" if q.get("sourceType") == "Yearbook" else "language-he" if he else "language-en")
    if SOURCE_TALK.search(prose) or (revision and body_attribution(prose, ref)):
        bad.add("source-talk")
    if LETTER_TALK.search(prose + "\n" + "\n".join(lines[i] for i in notes + updates)):
        bad.add("fixed-letter")
    if US.search(all_text):
        bad.add("us")
    if SYMBOL.search(prose):
        bad.add("relations")
    if US_UNITS.search(all_text):
        bad.add("units")
    if unexplained(prose, EXAM_ABBREVIATIONS | set(ABBREVIATION.findall("\n".join([q["q"], *q["o"]])))):
        bad.add("abbreviation")
    return {"explanation." + rule for rule in bad}


def harrison_review(q):
    return q.get("kind") == "practice" and q.get("source") == "harrison-rq"


def item_rules(q, reference=None, *, revision=True):
    if q.get("retired"):
        return set()
    # A printed review carries its own key and prose. compare() binds every
    # imported field to the exact record approved on the trusted base.
    if harrison_review(q) and q.get("reviewLayout"):
        return set()
    rules = explanation_rules(q, reference, revision=revision)
    if q["kind"] == "practice":
        material = "\n".join([q["q"], *q["o"]])
        key = q["o"][q["c"]]
        others = [option for i, option in enumerate(q["o"]) if i != q["c"]]
        if SELF_REASON.search(key) and not any(SELF_REASON.search(t) for t in others):
            rules.add("choices.key-reason")
        if ABSOLUTE.search(key):
            rules.add("choices.absolute")
        elif any(ABSOLUTE.search(t) for t in others):
            rules.add("choices.distractor-absolute")
        if not all(o.strip() for o in q["o"]):
            rules.add("choices.empty")
        if SOURCE_IN_STEM.search(material):
            rules.add("stem.source")
        if US.search(material):
            rules.add("choices.us")
        if US_UNITS.search(material):
            rules.add("choices.units")
        if SYMBOL.search(material):
            rules.add("choices.relations")
        if unexplained(material, EXAM_ABBREVIATIONS):
            rules.add("stem.abbreviation")
        if (language(material) == "he") != (source_language(q, reference) == "he"):
            rules.add("stem.language")
        # Published review items remain in the format check but outside the case rewrite.
        if published(q):
            if converges(q["o"], q["c"]):
                rules.add("choices.convergence")
        elif q.get("examForm") in EXAM_FORMS:
            # A fact or statement question follows its own section in place of the case screens.
            rules.update(form_rules(q) | choice_rules(q))
        else:
            screens = stem_rules(q["q"]) | choice_rules(q)
            if blind_test_passed(q):
                screens -= BLIND_TEST_SCREENS
            rules.update(screens)
    return rules


# Fact and statement questions (docs/QUESTION_STANDARD.md). One field on a practice record marks the kind.
EXAM_FORMS = frozenset({"fact", "statement"})
NAMED_SOURCE = re.compile(
    r"\b(?:19|20)\d{2}\b|\b(?:guidelines?|criteria|classification|scale|score|index|trial|study|commission|"
    r"law|act|circular|yearbook|society|association)\b"
    r"|חוק|תקנות|חוזר|נוהל|שנתון|ברוקדייל|ביטוח לאומי|משרד הבריאות|ועדת|מחקר|קריטריונ", re.I)


def form_rules(q):
    """The measurable rules of a marked item: the stem, the patient, the choice lengths and the true-statement ask."""
    stem, opts, key = q["q"], q["o"], q["c"]
    faults = set()
    words = [len(t.split()) for t in opts]
    chars = [len(t.strip()) for t in opts]
    wrong = [n for i, n in enumerate(chars) if i != key] or [1]
    mean_words, mean_wrong = sum(words) / len(words), sum(wrong) / len(wrong)
    patient = bool(AGE.search(stem))
    count = len(stem.split())
    if len(opts) != 4:
        faults.add("form.choices")
    if q["examForm"] == "fact" and patient:
        faults.add("form.patient")
    if not stem.rstrip().endswith("?") or count > 60 or (not patient and (
            sentence_count(stem) != 1 or not 4 <= count <= (28 if NAMED_SOURCE.search(stem) else 16))):
        faults.add("form.stem")
    if q["examForm"] == "fact":
        if (not 1 <= mean_words <= 12 or max(words) - min(words) > 6
                or (mean_words > 3 and chars[key] >= 1.5 * mean_wrong)):
            faults.add("form.choice-length")
    else:
        if (min(words) < 4 or not 6 <= mean_words <= 15 or max(words) - min(words) > 8
                or chars[key] >= 1.5 * mean_wrong):
            faults.add("form.choice-length")
        if NEGATIVE_ASK.search(re.split(r"(?<=[.!?])\s+", stem.strip())[-1]):
            faults.add("form.negative")
    return faults


BLIND_TEST_SCREENS = frozenset({
    "stem.case", "stem.decision", "stem.recall", "choices.hedge",
})


def blind_test_passed(q):
    return (q.get("sourceChecked") or {}).get("blindTest") == "two-step decision"


def form_cues(q):
    """Screen new wording for a lone stop/wait or a lone mixed plan."""
    for cue, pattern in (
        ("choices.odd-one-out", r"^(?:stop|hold|defer|wait|watch|withdraw|pause|discontinue|observe|להפסיק|להמתין|לדחות)\b"),
        ("choices.middle-ground", r"\b(?:both|combine|plus|individuali[sz]e|לשלב|שניהם)\b|\s\+\s"),
    ):
        hits = [i for i, option in enumerate(q["o"]) if re.search(pattern, option.strip(), re.I)]
        if hits == [q["c"]]:
            yield cue


def published(q):
    return q.get("source") == "harrison-rq" or q.get("t", "").startswith("Harrison 22e")


def groups(bank):
    pools = defaultdict(list)
    for q in bank:
        if q["kind"] == "practice" and not q.get("retired") and not published(q):
            pools[str(q["chapter"])].append(q)
    return pools


def key_spread(batch):
    """A release of eight or more changed items must not put most of its keys on one letter."""
    bad = set()
    for width in {len(q["o"]) for q in batch}:
        keys = Counter(q["c"] for q in batch if len(q["o"]) == width)
        count = sum(keys.values())
        if count >= 8 and max(keys.values()) > count // 2:
            bad.add("key-cluster")
    return bad


def read_json(path):
    return json.loads(Path(path).read_text(encoding="utf-8"))


def load_bank(root):
    bank = read_json(Path(root) / BANK)
    validate_bank(bank)
    return bank


def translation_numbers(text):
    """Written values in reading order. Keep signs and decimal fractions together."""
    text = re.sub(r'[\u200e\u200f\u202a-\u202e\u2066-\u2069]', '', text)
    text = re.sub(r'(?<=\d),(?=\d{3}(?!\d))', '', text).replace('−', '-')
    text = re.sub(r'\bminus (?=\d)', '-', text, flags=re.I)
    text = re.sub(r'(?<=m)[23]\b', '', text)  # kg/m2 and kg/m² are one unit
    return re.findall(r'(?<![\w.])[+-]?\d+(?:\.\d+)?|\d+(?:\.\d+)?', text)


def check_translation(record):
    he = record['he']
    if (record.get('kind') != 'practice' or record.get('source') == 'harrison-rq' or
            not isinstance(he, dict) or set(he) != {'q', 'o'} or
            not isinstance(he['o'], list) or len(he['o']) != len(record['o']) or
            not all(isinstance(x, str) and x.strip() for x in [he['q'], *he['o']])):
        raise ValueError(f"{record['id']}: invalid Hebrew practice stem or choices")
    for i, (source, translated) in enumerate(zip([record['q'], *record['o']], [he['q'], *he['o']])):
        if translation_numbers(source) == translation_numbers(translated):
            continue
        # The dual carries a number. Match it only to the corresponding time unit.
        for unit, dual in [('years', 'שנתיים'), ('months', 'חודשיים'), ('weeks', 'שבועיים'),
                           ('days', 'יומיים'), ('hours', 'שעתיים')]:
            if re.search(r'\b2[ -]'+unit+r'\b', source, re.I):
                translated = re.sub(r'(?<![א-ת])[ובלכמשה]{0,2}'+dual+r'(?![א-ת])', ' 2 ', translated)
        # Expand only a matching named test. A different digit in the name still fails.
        for long_name, short_name in [('glycated hemoglobin', 'HbA1c'),
                                      ('forced expiratory volume in one second', 'FEV1'),
                                      ('nine-item Patient Health Questionnaire', 'PHQ-9'),
                                      ('free thyroxine', 'Free T4'), ('free triiodothyronine', 'Free T3'),
                                      ('arterial oxygen pressure', 'PaO2'), ('Forty-eight', '48')]:
            if short_name.casefold() in translated.casefold():
                source = re.sub(re.escape(long_name), short_name, source, flags=re.I)
        if translation_numbers(source) != translation_numbers(translated):
            field = f'choice {i}' if i else 'stem'
            raise ValueError(f"{record['id']}: Hebrew {field} numbers differ from the original")


def validate_bank(bank):
    if not isinstance(bank, list) or not bank:
        raise ValueError("Missing or empty question bank")
    seen = set()
    for q in bank:
        qid = q["id"]
        if qid in seen:
            raise ValueError("Duplicate question ID " + qid)
        seen.add(qid)
        if "he" in q:
            check_translation(q)
        if q.get("kind") not in {"past", "practice"}:
            raise ValueError(f"{qid}: invalid kind")
        if "examForm" in q and (q["kind"] != "practice" or q["examForm"] not in EXAM_FORMS):
            raise ValueError(f"{qid}: examForm marks a practice fact or statement question")
        if q.get("retired"):
            continue
        options = q.get("o")
        if (not isinstance(options, list) or len(options) < 2 or len(options) > 10
                or not all(isinstance(o, str) for o in options)
                or not isinstance(q.get("q"), str) or not q["q"].strip()
                or not isinstance(q.get("explanation"), str)
                or not isinstance(q.get("accepted"), list) or not q["accepted"]
                or type(q.get("c")) is not int or q.get("c") not in q["accepted"]
                or any(type(i) is not int or not 0 <= i < len(options) for i in q["accepted"])):
            raise ValueError(f"{qid}: invalid question, options, explanation or answer")
        if harrison_review(q) and (not all(o.strip() for o in options) or not q["explanation"].strip()):
            raise ValueError(f"{qid}: empty published choice or explanation")
        if q["kind"] == "past" and ("sourceChecked" in q or "content_changed" in q):
            raise ValueError(f"{qid}: official question has practice revision metadata")


def scan(bank, refs, *, previous=()):
    EXAM_ABBREVIATIONS.update(code for q in bank if q.get("kind") == "past"
                              for code in ABBREVIATION.findall(q.get("q", "") + " " + " ".join(q.get("o") or [])))
    by_rule = defaultdict(set)
    # A full inventory (no previous bank) measures every item. The release
    # ratchet must leave existing entries unchanged until edited: admitting
    # extra rule/ID pairs to the pending file would weaken its ceiling.
    prior = {q["id"]: q for q in previous if not q.get("retired")}
    for q in bank:
        before = prior.get(q["id"])
        revision = before is None or any(before.get(k) != q.get(k) for k in EXPLANATION)
        for rule in item_rules(q, refs.get(q["id"]), revision=revision):
            by_rule[rule].add(q["id"])
    return {rule: sorted(ids) for rule, ids in sorted(by_rule.items())}


REFERENCES = "data/mcq/exam-references.json"


def findings(root=ROOT):
    """All current faults, including pending ones. Explanation checks start with 'explanation.'."""
    root = Path(root)
    return scan(load_bank(root), read_json(root / REFERENCES)["questions"])


EXPLANATION = frozenset({"explanation", "explanationParts", "optionRationales"})
WORDING = frozenset({"q", "o", "c", "accepted"})


def changed_fields(a, b):
    # Distinguish absence from null and true from 1.
    return {k for k in a.keys() | b.keys() if k not in a or k not in b
            or json.dumps(a[k], sort_keys=True) != json.dumps(b[k], sort_keys=True)}


def revision_errors(previous, q):
    problems = []
    sc = q.get("sourceChecked") or {}
    if q.get("content_changed") is not True or not isinstance(sc, dict) or any(
            not isinstance(sc.get(k), str) or not sc[k].strip()
            for k in ("source", "locator", "release", "changedAt", "outcome")):
        return ["wording requires content_changed and complete sourceChecked metadata"]
    if sc["outcome"] != "VERIFIED":
        problems.append("a new active revision needs verified source evidence")
    try:
        dt = datetime.fromisoformat(sc["changedAt"].replace("Z", "+00:00"))
        if dt.tzinfo is None or dt >= datetime.now(timezone.utc):
            problems.append("changedAt must be timezone-aware and in the past")
        prior = (previous.get("sourceChecked") or {}).get("changedAt")
        if prior:
            if re.fullmatch(r"\d{4}-\d{2}-\d{2}", prior):
                # A date-only record covers the whole local day, including DST.
                later = (dt.tzinfo is not None and dt.astimezone(ZoneInfo("Asia/Jerusalem")).date()
                         > datetime.fromisoformat(prior).date())
            else:
                later = dt > datetime.fromisoformat(prior.replace("Z", "+00:00"))
            if not later:
                problems.append("the revised wording needs a later changedAt")
    except (ValueError, TypeError):
        problems.append("invalid changedAt")
    return problems


def reference_chapters(q):
    """Source identifiers in the teaching reference, preserving book boundaries."""
    if harrison_review(q):
        # The review's own filing survives multiple teaching citations and
        # original prose explanations with no separate final Reference line.
        n = q.get("harrisonChapter")
        if (type(n) is int and n in q.get("harrisonChapters", [])
                and q.get("sourceLine", "").startswith(f"Harrison 22e review question · Harrison ch. {n}, ")):
            return {f"ima-harrison-22e-ch{n}"}
        return set()
    line = q["explanation"].strip().splitlines()[-1]
    text = REFERENCE.fullmatch(line)
    if not text:
        return set()
    citation = text[2]
    if q.get("sourceType") in {"Law", "Procedure", "Circular", "Yearbook"}:
        return {"law"}
    if re.match(r"(?:חוק |חוזר |משרד הבריאות|פקודת |הנחיה משותפת|מכון מאיירס|מאיירס|המוסד לביטוח|Brookdale)", citation):
        return {"law"}
    parts = re.split(r"\b(Harrison|Hazzard)\b", citation, flags=re.I)
    result = {"law"} if re.search(r";\s*(?:חוק |משרד הבריאות|פקודת )", citation) else set()
    for book, section in zip(parts[1::2], parts[2::2]):
        prefix = "ima-harrison-22e-ch" if book.lower() == "harrison" else ""
        for match in re.finditer(r"\bch(?:apter)?s?\.?\s*(\d{1,3}(?:(?:,\s*|\s+and\s+|,\s*and\s+|[–-])\d{1,3})*)\b", section, re.I):
            result.update(prefix + n for n in re.findall(r"\d+", match[1]))
    return result


def filing_errors(bank, chapters, topics):
    """The teaching citation and assignment data are independent of the stem."""
    for q in bank:
        if q.get("retired"):
            continue
        key = str(q.get("chapter") or "unassigned")
        rule = chapters.get(key, {})
        allowed = rule.get("allowed", [])
        assigned = [q.get("topic"), *q.get("topics", [])]
        if rule.get("topic") not in allowed or any(
                type(t) is not int or t not in allowed or not 0 <= t < len(topics) for t in assigned):
            yield f"{q['id']}: topic {assigned} outside chapter {key}"
        cited = reference_chapters(q)
        if harrison_review(q) and not cited:
            yield f"{q['id']}: missing or inconsistent Harrison review chapter"
        if cited and key not in cited:
            yield f"{q['id']}: chapter {key} outside reference {sorted(cited)}"
        # A page-only Harrison citation still identifies the book.
        line = q["explanation"].strip().splitlines()[-1]
        if (q.get("source") == "harrison-rq" or q.get("sourceType") == "Harrison"
                or re.match(r"Reference · Harrison\b", line, re.I) and not cited):
            if not re.fullmatch(r"ima-harrison-22e-ch[1-9]\d*", key):
                yield f"{q['id']}: Harrison question filed under {key}"


def paper_fields(before, after, approvals):
    """Compare the complete approved projection, including missing vs present fields."""
    row = approvals.get(before["id"])
    if not row:
        return set()
    old, new = row["stored"], row["paper"]
    fields = old.keys() | new.keys()
    labels = fields & {"topic", "topics", "chapter", "chapterTitle"}
    if labels and (not row.get("basis") or not labels <= old.keys() & new.keys()):
        return set()
    if fields - labels and (not fields - labels <= {"q", "labTable", "optionTable", "keySource", "ref", "referenceSource"}
                            or not row["paperFile"].lower().endswith(".pdf")
                            or type(row["page"]) is not int or row["page"] < 1):
        return set()
    for record, expected in ((before, old), (after, new)):
        if changed_fields({k: record[k] for k in fields if k in record}, expected):
            return set()
    return changed_fields(old, new)


def compare(old, bank, observed, *, approvals=None, additions=None):
    """Official records have no pending exceptions. The base can authorize a paper restoration."""
    issues = []
    if [q["id"] for q in old] != [q["id"] for q in bank[:len(old)]]:
        issues.append("question IDs or order changed")
    previous = {q["id"]: q for q in old}
    revised = []
    edited = defaultdict(set)
    for q in bank:
        qid = q["id"]
        former = previous.get(qid)
        if not former:
            # The only allowed insertion is a complete, approved practice
            # record appended after all existing IDs. Its own checks still run.
            data = json.dumps(q, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
            if (q["kind"] != "practice" or q.get("retired")
                    or (additions or {}).get("practice/" + qid) != hashlib.sha256(data).hexdigest()):
                issues.append(f"{qid}: unapproved new question")
            elif not published(q):
                revised.append(q)
            continue
        if q["kind"] != "past" and q == former:
            continue
        fields = changed_fields(former, q)
        if not fields:
            continue
        if q["kind"] != former["kind"]:
            issues.append(f"{qid}: question kind changed")
        if former["kind"] == "past" or q["kind"] == "past":
            protected = fields - EXPLANATION
            if protected and approvals:
                protected -= paper_fields(former, q, approvals)
            if protected:
                issues.append(f"{qid}: official question changed {sorted(protected)}")
        if harrison_review(former) or harrison_review(q):
            data = json.dumps(q, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()
            if (not harrison_review(former) or not harrison_review(q)
                    or former["packQuestionId"] != q.get("packQuestionId") or q.get("retired")
                    or (additions or {}).get("practice/" + qid) != hashlib.sha256(data).hexdigest()):
                issues.append(f"{qid}: preserve the approved Harrison review and its identity")
            continue
        if q.get("retired") or (q["kind"] == "practice" and fields == {"he"}):
            continue
        if q["kind"] == "practice":
            edited[qid].update(("choices.convergence", "choices.hedge"))
        if fields & EXPLANATION:
            edited[qid].add("explanation")
        if q["kind"] == "practice" and (fields & WORDING or former.get("retired")):
            edited[qid].update(("stem", "choices"))
            issues.extend(f"{qid}: {msg}" for msg in revision_errors(former, q))
            if not published(q):
                revised.append(q)
        if q["kind"] == "practice" and fields & {"chapter", "studyChapter"}:
            # A filing correction must agree with the independently checked
            # reference. A cross-study link may only keep the former chapter.
            if (q["chapter"] not in reference_chapters(q)
                    or q.get("studyChapter", former["chapter"]) != former["chapter"]
                    or former.get("studyChapter") is not None):
                issues.append(f"{qid}: unsupported practice chapter change")
    for rule, ids in observed.items():
        for qid in set(edited).intersection(ids):
            if rule in edited[qid] or rule.split(".", 1)[0] in edited[qid]:
                issues.append(f"{qid}: revised field still fails {rule}")
    # Previously reader-only cues apply to revised wording, never the pending backlog.
    for q in revised:
        if not blind_test_passed(q):
            issues.extend(f"{q['id']}: needs blind test for {cue}" for cue in form_cues(q))
    for rule in sorted(key_spread(revised)):
        issues.append(f"release: changed practice batch fails {rule} ({len(revised)} questions)")
    return issues


def get_base(root, base_root, base_ref, *, content=False):
    if not base_root and not base_ref:
        base_root = os.environ.get("READER_BASE_DIR")
    if base_root and base_ref:
        raise ValueError("choose either a base tree or a git revision")
    if base_root:
        other = Path(base_root)
        if other.resolve() == root.resolve():
            raise ValueError("--base-root must be independent of the candidate")
        load = lambda path: read_json(other / path)
        has_pending = (other / PENDING).is_file()
        has_paper = (other / PAPER_ALLOWLIST).is_file()
        has_content = (other / CONTENT_ALLOWLIST).is_file()
    else:
        def git(*args, optional=False):
            result = subprocess.run(["git", "-C", str(root), *args], stdout=subprocess.PIPE,
                                    stderr=subprocess.PIPE, check=False)
            if result.returncode and not optional:
                raise ValueError(result.stderr.decode("utf-8", "replace").strip() or "git base unavailable")
            return None if result.returncode else result.stdout
        if not base_ref:
            if not (root / ".git").exists():
                raise ValueError("No git history. Supply --base-root or READER_BASE_DIR pointing to the unmodified base tree.")
            base_ref = ("origin/main" if git("rev-parse", "--verify", "origin/main^{commit}", optional=True)
                        else "HEAD")
        rev = git("rev-parse", "--verify", "--end-of-options", base_ref + "^{commit}").decode().strip()
        load = lambda path: json.loads(git("show", rev + ":" + path).decode("utf-8"))
        has_pending = bool(git("ls-tree", "--name-only", rev, "--", PENDING))
        has_paper = bool(git("ls-tree", "--name-only", rev, "--", PAPER_ALLOWLIST))
        has_content = bool(git("ls-tree", "--name-only", rev, "--", CONTENT_ALLOWLIST))
    original = (load(BANK), load(PENDING) if has_pending else None, load(REFERENCES)["questions"],
                load(PAPER_ALLOWLIST) if has_paper else {})
    if not content:
        return original
    return (*original, load(CONTENT_ALLOWLIST)["additions"] if has_content else {})


def pending_map(raw):
    if not isinstance(raw, dict) or not all(
            isinstance(ids, list) and ids and all(isinstance(k, str) for k in ids) and ids == sorted(set(ids))
            for ids in raw.values()):
        raise ValueError(f"{PENDING} must map each rule to sorted, unique IDs")
    return raw


def difference(left, right, problem):
    return [f"{qid}: {problem} {rule}" for rule, ids in left.items()
            for qid in sorted(set(ids).difference(right.get(rule, ())))]


def check(root=ROOT, *, base_root=None, base_ref=None, write_pending=False):
    root = Path(root)
    bank = load_bank(root)
    refs = read_json(root / REFERENCES)["questions"]
    old, previous, old_refs, approvals, additions = get_base(root, base_root, base_ref, content=True)
    validate_bank(old)
    observed = scan(bank, refs, previous=old)
    issues = []
    for q in bank:
        if harrison_review(q) and q.get("reviewLayout") and not q.get("retired"):
            answer = re.match(r"\s*The answer is ([A-J])\b", q["explanation"])
            if (not answer or ord(answer[1]) - ord("A") != q["c"]
                    or q["accepted"] != [q["c"]] or q.get("sourceOptionOrder") is not True):
                issues.append(f"{q['id']}: printed answer disagrees with the key or choice order")
            for image in q["images"]:
                if (not re.fullmatch(r"data/mcq/images/[0-9a-f]{20}\.(jpg|png)", image)
                        or not (root / image).is_file()
                        or hashlib.sha256((root / image).read_bytes()).hexdigest()[:20] != Path(image).stem):
                    issues.append(f"{q['id']}: missing or changed Harrison review image {image}")
    issues.extend(filing_errors(bank, read_json(root / "data/mcq/chapter-topics.json"),
                                read_json(root / "data/mcq/topics.json")))
    issues.extend(compare(old, bank, observed, approvals=approvals, additions=additions))
    facts = [q["q"] for q in bank if q.get("examForm") == "fact" and not q.get("retired")]
    if 100 * sum(bool(NEGATIVE_ASK.search(stem)) for stem in facts) > 12 * len(facts):
        issues.append("fact questions: more than 12% ask for the exception")
    # First deployment: derive the ceiling from the trusted base, never
    # from a candidate-provided pending file.
    if previous is None:
        previous = observed if old == bank and old_refs == refs else scan(old, old_refs, previous=old)
    previous = pending_map(previous)
    # Install the stricter rule from the trusted bank only. Once cleared,
    # a clean base cannot grant a new or reintroduced item an exception.
    installing = {"choices.convergence", "choices.hedge"} & (observed.keys() - previous.keys())
    if installing:
        baseline = observed if old == bank else scan(old, old_refs, previous=old)
        for rule in installing:
            previous[rule] = baseline.get(rule, [])
    issues.extend(difference(observed, previous, "new violation of"))
    if write_pending:
        if not issues:
            (root / PENDING).write_text(json.dumps(observed, indent=2, ensure_ascii=False) + "\n",
                                        encoding="utf-8", newline="\n")
        return issues
    saved = pending_map(read_json(root / PENDING))
    # The previous checker rejects a new pending rule in the installation
    # PR. Allow its omission until the first --write-pending materializes it.
    # The comparison above still rejects every new violation.
    for rule in installing:
        saved.setdefault(rule, observed[rule])
    issues.extend(difference(observed, saved, "unlisted violation of"))
    issues.extend(difference(saved, observed, "remove resolved or unrecognized pending entry for"))
    return issues


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    base = parser.add_mutually_exclusive_group()
    base.add_argument("--base-root", type=Path)
    base.add_argument("--base-ref")
    parser.add_argument("--write-pending", action="store_true",
                        help="remove resolved failures after checking the base ceiling")
    args = parser.parse_args()
    try:
        issues = check(**vars(args))
    except (OSError, ValueError, TypeError, KeyError, IndexError) as exc:
        print(f"Question standard could not run: {exc}", file=sys.stderr)
        print("FAIL")
        return 1
    if issues:
        for issue in issues[:50]:
            print(issue)
        print(f"FAIL ({len(issues)} issues)")
        return 1
    print(f"Question standard: {len(load_bank(args.root))} records, no new rule/ID pairs")
    print("PASS")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
