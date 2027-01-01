# Derive the runtime catalogue and body chunks from canonical data/mcq/all.json.
import hashlib
import json
import re
from pathlib import Path
if __package__:
    from . import question_standard
    from .build_exam_references import build as build_exam_references
else:
    import question_standard
    from build_exam_references import build as build_exam_references
ROOT = Path(__file__).resolve().parents[1]
FIELDS = set('id sourceIndex kind q c accepted t topic topics law chapter studyChapter source sourceLine examNumber retired mockEligible content_changed suppliedArticle he'.split())
SOURCE_CHECKED_KEYS = ('release', 'route', 'source', 'locator', 'outcome', 'changedAt')
HAZZARD_TITLE = "Hazzard's Geriatric Medicine and Gerontology, 8th ed."
BEERS_TITLE = 'American Geriatrics Society 2023 Updated AGS Beers Criteria'
FILE_TITLES = (
    ('hazzard marked .pdf', HAZZARD_TITLE),
    ('Hazzard 8e (marked)', HAZZARD_TITLE),
    ('1_AGS-Beers-2023.pdf', BEERS_TITLE),
    ('חוק זכויות החולה, תשנ_ו-1996.pdf', 'חוק זכויות החולה, התשנ״ו-1996'),
    ('חוק החולה הנוטה למות, תשס_ו-2005.pdf', 'חוק החולה הנוטה למות, התשס״ו-2005'),
    ('A_dying-patient-law_nevo-consolidated.htm', 'חוק החולה הנוטה למות, התשס״ו-2005'),
    ('חוק הכשרות המשפטית והאפוטרופסות, תשכ_ב-1962.pdf', 'חוק הכשרות המשפטית והאפוטרופסות, התשכ״ב-1962'),
    ('9Procedurefortreatingelderly.pdf', 'משרד הבריאות, חוזר המנהל הכללי 22/03: נוהל טיפול בזקנים נפגעי התעמרות'),
    ('4Recommendations.pdf', 'המלצות מותב הוועדה הארצית לחוק החולה הנוטה למות: PEG לחולה עם קיהיון שהוא נוטה למות'),
    ('10Redefiningtheobligation.pdf', 'משרד הבריאות, חוזר המנהל הכללי 6/2023: הגדרה מחדש של חובת ההודעה על נהגים עם מצבי בריאות העלולים לסכן את עצמם וזולתם'),
    ('B2_enduring-POA_guide_justice-ministry.pdf', 'משרד המשפטים, מדריך לממנה – ייפוי כוח מתמשך'),
    ('5MedicalGuardianHospitalization.pdf', 'משרד הבריאות, מינוי אפוטרופוס על גופו של אדם ו/או רכושו במסגרת אשפוז ממושך'),
    ('6Activating.pdf', 'משרד הבריאות והאפוטרופוס הכללי, הפעלת ייפוי כוח מתמשך בביה״ח במקרים דחופים'),
    ('7Temporarydecision.pdf', 'משרד הבריאות, מקבל החלטות זמני לעניינים רפואיים'),
    ('1GeriatricsDivisionBroad.pdf', 'משרד הבריאות, האגף לגריאטריה, נוהל 0.2.1: הגדרת מושגים'),
    ('2MedicalDirectorCircular.pdf', 'משרד הבריאות, חוזר מינהל הרפואה 26/2010: קביעת מצבו התפקודי של חולה המאושפז בבית חולים כללי'),
    ('8LicensingandOperating.pdf', 'משרד הבריאות, אמות מידה לרישוי ותפעול מחלקה גריאטרית ״סיעוד מורכב״'),
    ('C_supported-decision-making_supporter-role.pdf', 'משרד המשפטים, מדריך תפקיד התומכת והתומך בקבלת החלטות'),
)
_LOCAL_DIR_RE = re.compile(r'(?:[A-Za-z]:)?[/\\][Uu]sers[/\\][^/\\;\s]+(?:[/\\][^/\\;\s]+)*[/\\]')


def _clean_source_title(raw):
    s = str(raw or '').strip()
    if not s:
        return ''
    if ';' in s and any(fname in s for fname, _ in FILE_TITLES):
        parts = [_clean_source_title(p) for p in s.split(';')]
        return '; '.join(dict.fromkeys(p for p in parts if p))
    norm = s.replace('\\', '/')
    for fname, title in FILE_TITLES:
        if norm == fname or norm.endswith('/' + fname):
            return title
    for fname, title in FILE_TITLES:
        if fname in s:
            s = s.replace(fname, title)
    s = _LOCAL_DIR_RE.sub('', s).strip()
    if s in ('Hazzard 8e', 'Hazzard 8e.'):
        return HAZZARD_TITLE
    if s in ('AGS Beers Criteria 2023', 'AGS Beers 2023', '2023 AGS Beers Criteria'):
        return BEERS_TITLE
    return s


def clean_source_checked(sc):
    if not isinstance(sc, dict):
        return sc
    src = _clean_source_title(sc.get('source', ''))
    loc = _LOCAL_DIR_RE.sub('', str(sc.get('locator', '') or '')).strip()
    for fname, title in FILE_TITLES:
        if fname in loc:
            loc = loc.replace(fname, title)
    out = {}
    for key in SOURCE_CHECKED_KEYS:
        if key == 'source':
            if src:
                out['source'] = src
        elif key == 'locator':
            if loc:
                out['locator'] = loc
        elif key in sc:
            out[key] = sc[key]
    return out


def review_chapters(q):
    """The teaching reference, not the older review pack's chapter order, owns the destination."""
    if q.get('source') != 'harrison-rq' or q.get('retired'):
        return []
    line = q.get('explanation', '').strip().splitlines()[-1]
    if not line.startswith('Reference · Harrison 22e'):
        return []
    chapters = []
    for clause in line.split(';'):
        clause = clause.strip().removeprefix('Reference · ')
        hit = re.match(r'(?:Harrison 22e, )?Chs?\. (\d+(?:(?:, | and )\d+)*)', clause)
        if not hit:
            break
        chapters.extend(int(n) for n in re.findall(r'\d+', hit[1]))
    return list(dict.fromkeys(chapters))


def align_review(q, titles):
    cited = review_chapters(q)
    if not cited:
        return q
    old = q.get('harrisonChapters', [])
    primary = q.get('harrisonChapter')
    if primary not in cited:
        checked = (q.get('sourceChecked') or {}).get('source', '')
        locators = re.findall(r'\bChs?\. (\d+)', checked)
        preferred = [int(n) for n in locators] + old
        primary = next((n for n in preferred if n in cited), cited[0])
    # Do not expand secondary citations into unsolicited Summary links.
    chapters = [primary] + [n for n in old if n in cited and n != primary]
    if primary == q.get('harrisonChapter') and chapters == old:
        return q
    title = titles.get(primary)
    label = f'Harrison 22e review question · Harrison ch. {primary}' + (f', {title}' if title else '')
    return dict(q, harrisonChapter=primary, harrisonChapters=chapters, sourceLine=label, ref=label)


def review_titles(bank):
    titles = {}
    for q in bank:
        label = re.fullmatch(r'Harrison 22e review question · Harrison ch\. (\d+), (.+)', q.get('sourceLine', ''))
        if label:
            titles[int(label[1])] = label[2]
    return titles


# The layout of a printed review counts the letters of the printed text. Our notes are not in that count:
# without them every letter behind a note stands one place too far, and a table is cut into wrong cells.
REVIEW_NOTE = re.compile(
    r"\s*\(\s*(?:[Ee]ditor[\u2019']s note\b|Note:)(?:[^()]|\([^()]*\))*\)"
    r"|[;,]?\s*[Ee]ditor[\u2019']s note\b(?:[^()]|\([^()]*\))*(?=\))"
    r"|\n+(?:Key note|Current practice|Now|Editor[\u2019']s note|Note)(?:, [^:\n]{1,40})?: [^\n]*")


def notes_outside(text, missing):
    """The notes that the layout does not count, as [start, end]: together they have the missing letters."""
    spans = []
    for note in REVIEW_NOTE.finditer(text):
        # The blank or line in front of a note may belong to the print.
        lead = len(note[0]) - len(note[0].lstrip())
        spans.append([(note.start() + k, note.end()) for k in range(lead + 1)])

    def pick(i, left):
        if not left:
            return []
        if i == len(spans):
            return None
        for start, end in spans[i]:
            if end - start <= left:
                rest = pick(i + 1, left - (end - start))
                if rest is not None:
                    return [(start, end), *rest]
        return pick(i + 1, left)
    return pick(0, missing)


def fit_review_layout(q):
    """Lay our notes into the layout of the printed explanation. The record itself stays as it was approved."""
    review, text = q['reviewLayout'], q['explanation']
    layout, missing = review['explanation'], len(text) - sum(n for n in review['explanation'] if isinstance(n, int))
    if not missing:
        return q
    notes = notes_outside(text, missing) if missing > 0 else None
    if not notes:
        raise ValueError(f"The layout of {q['id']} does not fit its explanation: {missing} letters")
    fitted, read = [], 0  # read: letters of the text so far
    for part in layout:
        if not isinstance(part, int):
            fitted.append(part)
            continue
        size = part
        # A note stands with the words in front of it, a note on its own line at the end stands for itself below.
        while notes and notes[0][0] - read <= size and not (text[notes[0][0]] == '\n' and not REVIEW_NOTE.sub('', text[notes[0][0]:]).strip()):
            size += notes[0][1] - notes[0][0]
            notes.pop(0)
        fitted.append(size)
        read += size
    for start, end in notes:
        fitted.extend(['p', end - start, '/p'])
    if sum(n for n in fitted if isinstance(n, int)) != len(text):
        raise ValueError(f"The notes of {q['id']} do not fit its layout")
    return dict(q, reviewLayout=dict(review, explanation=fitted))


def clean_question(question):
    cleaned = dict(question)
    if cleaned.get('source') == 'harrison-rq' and cleaned.get('images') and not cleaned.get('reviewLayout'):
        # Captions naming the source can also name the disease. Keep every
        # attribution, but put it in Sources only, including in preview lists.
        blocks = []
        credits = []
        for part in cleaned['q'].split('\n\n'):
            body = re.sub(r'^\*+(?:Figure|Pictures A and B)\.?\*+\s*', '', part, flags=re.I)
            if re.match(r'^[*(\s]*(?:Figure )?(?:(?:used|reproduced|reprinted) with permission|(?:images? |photos? )?(?:provided by|(?:reprinted )?courtesy of)|source:|©)|^\**\(\**from [A-Z]', body, re.I):
                credits.append(body.replace('*', '').strip())
            elif not re.fullmatch(r'\*\*(?:(?:First|Second) )?Figure(?: [IVX]+-\d+[A-Z]?)?\.?\*\*', part.strip(), re.I):
                blocks.append(part)
        if credits:
            cleaned['imageCredit'] = ' · '.join(credits)
        cleaned['q'] = '\n\n'.join(blocks).strip()
        if not 0 <= cleaned.get('stemImageCount', len(cleaned['images'])) <= len(cleaned['images']):
            raise ValueError(f"Invalid image split for {cleaned['id']}")
    if cleaned.get('reviewLayout') and not cleaned.get('retired'):
        cleaned = fit_review_layout(cleaned)
    if 'sourceChecked' in cleaned:
        cleaned['sourceChecked'] = clean_source_checked(cleaned['sourceChecked'])
    if isinstance(cleaned.get('explanationSource'), dict) and 'evidence' in cleaned['explanationSource']:
        es = dict(cleaned['explanationSource'])
        es.pop('evidence', None)
        cleaned['explanationSource'] = es
    return cleaned


def practice_wording(q):
    # Only the words a reader answers. The ID binds this fingerprint to one
    # question even when another item happens to share its text.
    data = json.dumps([q['id'], q['q'], q['o']], ensure_ascii=False, separators=(',', ':'))
    return hashlib.sha256(data.encode('utf-8')).hexdigest()[:24]


def decision_groups(questions):
    """Match repeated decisions, not consecutive questions using the same vignette."""
    from collections import defaultdict
    from unicodedata import normalize

    def words(text):
        return re.findall(r'\w+', normalize('NFKC', text).casefold())

    # Look up pairs by answer words. Keep printed order and numbers significant.
    index, records, parent = defaultdict(list), {}, {}
    def root(key):
        while key in parent:
            key = parent[key]
        return key

    chapters = {q['id']: q.get('chapter') for q in questions}
    for q in questions:
        if q.get('retired') or not isinstance(q.get('c'), int):
            continue
        key = q['id']
        stem = set(words(q['q']))
        key_text = q['o'][q['c']]
        answer = words(re.sub(r'\([^()]+\)', '', key_text)) or words(key_text)
        if not answer or not stem:
            continue
        tokens = set(answer)
        numbers = [w for w in answer if any(c.isdigit() for c in w)]
        candidates = {k for w in tokens for k in index[w]}
        for k in candidates:
            old, target, digits = records[k]
            if numbers != digits or len(stem & old) * 5 < 2 * len(stem | old):
                continue
            # Exact keys or minor spelling and wording changes in a long key.
            overlap = len(tokens & target)
            common = len(stem & old) / len(stem | old)
            direction = {'normal', 'decreased', 'increased', 'increase', 'decrease', 'not', 'no'}
            if (tokens ^ target) & direction or (tokens == {'all', 'of', 'the', 'above'} and common < .75):
                continue
            if common < .5 and q.get('chapter') != chapters[k]:
                continue
            subset = overlap >= 5 and overlap == min(len(target),len(tokens))
            if tokens == target or subset or (common >= .75 and overlap >= 4 and
                    (overlap >= .8 * max(len(tokens),len(target)) or
                     overlap >= .55 * min(len(tokens),len(target)) and overlap >= 9)):
                if root(k) != root(key):
                    parent[root(k)] = root(key)
        records[key] = stem, tokens, numbers
        for w in tokens:
            index[w].append(key)
    # With sertraline, avoiding tramadol and recognizing its toxicity test
    # the same interaction. The correct answers use different drug names.
    avoid, recognize = 'mcq-418181d0d42e11ba5022305b', 'mcq-9473f585c05227b480d76ac8'
    if avoid in records and recognize in records and root(avoid) != root(recognize):
        parent[root(avoid)] = root(recognize)

    groups = defaultdict(list)
    for k in records:
        groups[root(k)].append(k)
    return sorted(sorted(g) for g in groups.values() if len(g) > 1)


def write_decisions(questions):
    # Keep the map available even for a direct question link before the catalogue arrives.
    owner = ROOT / 'js/mcq.js'
    script = owner.read_text(encoding='utf-8')
    table = json.dumps(decision_groups(questions), separators=(',', ':'))
    updated, count = re.subn(r'(?m)^  const decisionGroups = .*;$',
                            lambda m: '  const decisionGroups = ' + table + ';', script)
    if count != 1:
        raise ValueError('Missing generated decision groups')
    if updated != script:
        owner.write_text(updated, encoding='utf-8', newline='\n')


def generate():
    # Check the source bank before sanitising paths or writing any release output.
    faults = question_standard.check(ROOT)
    if faults:
        raise ValueError(f'Question standard failed ({len(faults)}):\n' + '\n'.join(faults[:30]))
    print('Question standard PASS')
    bank = json.loads((ROOT / 'data/mcq/all.json').read_text(encoding='utf-8'))
    # Before the reader recorded wording on a grade, the only comparable
    # value was its date. The frozen release history maps each old wording
    # to the main merge that last changed its stem or choices (0 for the
    # original). Later wordings use their own fingerprint, including when
    # a source check only changes the explanation or was done days earlier.
    history = json.loads((ROOT / 'tools/practice-wording.json').read_bytes())
    previous = {key: int(at) for at, keys in history['releases'].items() for key in keys}
    wording = {}
    for q in bank:
        if q['kind'] == 'practice' and not q.get('retired'):
            key = practice_wording(q)
            wording[q['id']] = previous.get(key, key)
    write_decisions(bank)
    titles = review_titles(bank)
    all_questions = [clean_question(align_review(q, titles)) for q in bank]
    # A published case keeps its source identity. Its study destination
    # is separate and must cite an actual exam question. Other cases stay
    # in the Harrison review menu, without a fallback study chapter.
    placement = json.loads((ROOT / 'data/mcq/review-study.json').read_bytes())
    papers = {q['id'] for q in bank if q['kind']=='past' and not q.get('retired')}
    lessons = {str(c['number']) for c in json.loads((ROOT/'manifest.json').read_bytes())['chapters']}
    for question in all_questions:
        if question.get('source') != 'harrison-rq' or question.get('retired'):
            continue
        assigned = placement.pop(question['id'], None)
        question['studyChapter'] = None
        if assigned:
            chapter, *evidence = assigned
            if chapter+'s' not in lessons or not evidence or not set(evidence) <= papers:
                raise ValueError(f"Check the study assignment for {question['id']}")
            question['studyChapter'] = 'ima-harrison-22e-ch'+chapter[1:] if chapter.startswith('H') else chapter
    if placement:
        raise ValueError(f"Unknown review assignment {next(iter(placement))}")
    # Preserve the publisher's key and wording. A separately reviewed explanation
    # can grant additional practice credit in every view, including the score index.
    clarifications = json.loads((ROOT / 'data/mcq/review-clarifications.json').read_text(encoding='utf-8'))
    for question in all_questions:
        correction = clarifications.get(question['id'])
        if not correction:
            continue
        if question.get('source') != 'harrison-rq' or not question.get('reviewLayout'):
            raise ValueError('A review clarification must refer to a printed review')
        question['reviewClarification'] = correction
        if 'alsoCredit' in correction:
            extra = question['o'].index(correction['alsoCredit'])
            question['accepted'] = sorted({*question['accepted'], extra})
    # The save validator runs before fetch; derive its exact Basic sitting IDs here.
    sittings = json.loads((ROOT / 'data/mcq/exam-catalog.json').read_text(encoding='utf-8')).get('basicSittings', {})
    simulation = ROOT / 'js/exam-attempt-store.js'
    original = simulation.read_text(encoding='utf-8')
    updated, count = re.subn(r'(  // BEGIN GENERATED BASIC SITTINGS\n).*?(\n  // END GENERATED BASIC SITTINGS)',
                             lambda m: m[1] + '  const BASIC_SITTINGS = ' + json.dumps(sittings, separators=(',', ':')) + ';' + m[2], original, flags=re.S)
    if count != 1:
        raise ValueError('Missing Basic sitting catalogue markers')
    if updated != original:
        simulation.write_text(updated, encoding='utf-8', newline='\n')
    catalog, chunks = [], {}
    references = build_exam_references(write=True)['questions']
    chapters = json.loads((ROOT / 'manifest.json').read_text(encoding='utf-8'))['chapters']
    chapter_titles = {str(c['number']): c['title'] for c in chapters}
    reader_chapters = {}
    for q in all_questions:
        reference = references.get(q['id'], {})
        if 'bankChapter' in reference:
            chapter = reference['bankChapter']
            title = reference.get('bankChapterTitle') or ('' if chapter is None else chapter_titles[chapter])
            if (q.get('chapter'), q.get('chapterTitle')) != (chapter, title):
                reader_chapters[q['id']] = [chapter, title]
        # Hash prefixes keep chunk URLs stable when questions are added or moved.
        chunk = q['id'][4:6]
        chunks.setdefault(chunk, []).append(q)
        row = {k: v for k, v in q.items() if k in FIELDS}
        row['o'] = [None] * len(q['o'])
        if q['id'] in wording:
            row['wording'] = wording[q['id']]
        if 'sourceChecked' in q:
            row['sourceChecked'] = {k: v for k, v in q['sourceChecked'].items()
                                    if k == 'changedAt' or (k == 'source' and not q.get('sourceLine'))}
        catalog.append(row)
    outputs = {'data/mcq/reader-chapters.json': reader_chapters, 'data/mcq/catalog.json': catalog, 'data/mcq/content-changes.json': [{'id': q['id'], 'label': 'Practice \u00b7 '+q['q'][:90], 'changedAt': q['sourceChecked']['changedAt'], 'release': q['sourceChecked']['release'], 'content_changed': True} for q in all_questions if q.get('content_changed')]}
    # Chapters search uses catalogue stems and these options; full-bank search uses search-text.json.
    outputs['data/mcq/search-options.json'] = {q['id']: q['o'] for q in all_questions if not q.get('retired')}
    outputs['data/mcq/search-text.json'] = {q['id']: re.sub(r'\s+', ' ', q.get('explanation') or '').strip() for q in all_questions if not q.get('retired')}
    outputs.update({f'data/mcq/chunks/{key}.json': value for key, value in sorted(chunks.items())})
    for name, value in outputs.items():
        path = ROOT / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    return outputs


def editorial_inputs(chapter=None):
    """Return the question and evidence locators from which an editor writes a fresh explanation."""
    bank = [clean_question(q) for q in json.loads((ROOT / 'data/mcq/all.json').read_text(encoding='utf-8'))]
    references = json.loads((ROOT / 'data/mcq/exam-references.json').read_text(encoding='utf-8'))['questions']
    for question in bank:
        reference = references.get(question['id'], {})
        assignment = reference.get('bankChapter', question.get('chapter'))
        links = {str(assignment), *map(str, reference.get('chapters', []))}
        if question.get('studyChapter') is not None:
            links.add(str(question['studyChapter']))
        links.update(str(p.get('readerChapter') or p.get('chapter')) for p in reference.get('pages', []))
        if chapter is not None and str(chapter) not in links:
            continue
        fields = ('id', 'kind', 'q', 'o', 'c', 'accepted', 't', 'examNumber', 'ref', 'images',
                  'sourceType', 'chapter', 'studyChapter', 'bookChapter', 'retired')
        item = {key: question[key] for key in fields if key in question}
        item['explanationLanguage'] = question_standard.source_language(question, reference)
        item['effectiveChapter'] = assignment
        item['examReference'] = {k: reference[k] for k in ('edition', 'reference', 'chapters', 'pages', 'tables', 'status', 'source', 'sitting', 'number') if k in reference}
        checked = question.get('sourceChecked') or {}
        item['reading'] = {key: checked[key] for key in ('source', 'locator') if key in checked}
        yield item


if __name__ == '__main__':
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument('--editorial-input', metavar='CHAPTER', help='Write source-first drafting inputs to stdout. Use all for the whole bank.')
    args = parser.parse_args()
    if args.editorial_input:
        chapter = None if args.editorial_input == 'all' else args.editorial_input
        for item in editorial_inputs(chapter):
            print(json.dumps(item, ensure_ascii=False))
    else:
        outputs = generate()
        print(f'Generated catalogue and {sum("/chunks/" in name for name in outputs)} question chunks')
