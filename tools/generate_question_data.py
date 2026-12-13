# Derive the runtime catalogue and body chunks from canonical data/mcq/all.json.
import json
import re
from pathlib import Path
if __package__:
    from .build_exam_references import build as build_exam_references
else:
    from build_exam_references import build as build_exam_references
ROOT = Path(__file__).resolve().parents[1]
FIELDS = set('id sourceIndex kind q c accepted t topic topics law chapter source sourceLine examNumber retired mockEligible content_changed suppliedArticle'.split())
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


def clean_question(question):
    cleaned = dict(question)
    if 'sourceChecked' in cleaned:
        cleaned['sourceChecked'] = clean_source_checked(cleaned['sourceChecked'])
    if isinstance(cleaned.get('explanationSource'), dict) and 'evidence' in cleaned['explanationSource']:
        es = dict(cleaned['explanationSource'])
        es.pop('evidence', None)
        cleaned['explanationSource'] = es
    return cleaned


OPTION_HEADING = re.compile(r'^\*\*([A-Jא-י])\. (.*?)\*\*', re.M)
HEADING_INDEX = {c: i for letters in ('ABCDEFGHIJ', 'אבגדהוזחטי') for i, c in enumerate(letters)}
REFERENCE_LINE = ('Reference ·', 'אסמכתא ·', 'מקור ·')
TRAP_LINE = ('Trap:', 'מלכודת:')
FORMAT_PENDING = 'tools/explanation-format-pending.json'


def _shown_option(text):
    # The option as the screen shows it: markdown italics (*Yersinia pestis*) render without their asterisks.
    text = re.sub(r'(?<!\*)\*(?!\*)', '', str(text)).strip()
    return text[:-1] if text.endswith('.') else text


def explanation_format_faults(q):
    """The canonical explanation layout every served item must keep: one '**X. <exact option text>.**' heading per
    option (A-J or א-י; the text equals the option after trimming a final period), a Trap line on practice items, and
    exactly one Reference line, last."""
    expl = q.get('explanation') or ''
    lines = [l.strip() for l in expl.split('\n') if l.strip()]
    options = [_shown_option(o) for o in q.get('o') or []]
    faults, seen = [], set()
    for letter, text in OPTION_HEADING.findall(expl):
        i = HEADING_INDEX[letter]
        text = text[:-1] if text.endswith('.') else text
        if i >= len(options):
            faults.append(f'heading {letter}. has no option')
        elif text != options[i]:
            faults.append(f'heading {letter}. is not the option text: {text[:60]!r}')
        seen.add(i)
    missing = [i for i in range(len(options)) if i not in seen]
    if missing:
        faults.append('no heading for option(s) ' + ', '.join(str(i + 1) for i in missing))
    if q.get('kind') == 'practice' and not any(l.startswith(TRAP_LINE) for l in lines):
        faults.append('no Trap line')
    refs = [i for i, l in enumerate(lines) if l.startswith(REFERENCE_LINE)]
    if len(refs) != 1:
        faults.append(f'{len(refs)} Reference lines (one is required)')
    elif refs[0] != len(lines) - 1:
        faults.append('Reference line is not last')
    return faults


def check_explanation_format(all_questions, root=ROOT):
    """Refuse to generate while a served item breaks the explanation layout. Items not yet rewritten (official items and
    the published Harrison review questions, pq-) are listed in FORMAT_PENDING and reported, not refused; each catch-up
    batch removes the ids it fixes (a listed id that now passes is refused too, so the list only shrinks). Returns the
    number still pending."""
    pending_path = root / FORMAT_PENDING
    pending = set(json.loads(pending_path.read_text(encoding='utf-8'))['ids']) if pending_path.exists() else set()
    errors, still_pending = [], 0
    for q in all_questions:
        if q.get('retired'):
            continue
        faults = explanation_format_faults(q)
        if q['id'] in pending:
            if q.get('kind') != 'past' and not q['id'].startswith('pq-'):
                errors.append(f"{q['id']}: only official items and Harrison review questions may be listed in {FORMAT_PENDING}")
            elif not faults:
                errors.append(f"{q['id']}: now in canonical format; remove it from {FORMAT_PENDING}")
            else:
                still_pending += 1
        elif faults:
            errors.append(f"{q['id']} ({q.get('kind')}, ch {q.get('chapter')}): " + '; '.join(faults))
    if errors:
        raise ValueError(f'{len(errors)} explanation(s) break the canonical layout:\n  ' + '\n  '.join(errors[:40]))
    return still_pending


def generate(root=ROOT):
    all_questions = [clean_question(q) for q in json.loads((root / 'data/mcq/all.json').read_text(encoding='utf-8'))]
    pending = check_explanation_format(all_questions, root)
    # The save validator runs before fetch; derive its exact Basic sitting IDs here.
    sittings = json.loads((root / 'data/mcq/exam-catalog.json').read_text(encoding='utf-8')).get('basicSittings', {})
    simulation = root / 'js/exam-attempt-store.js'
    original = simulation.read_text(encoding='utf-8')
    updated, count = re.subn(r'(  // BEGIN GENERATED BASIC SITTINGS\n).*?(\n  // END GENERATED BASIC SITTINGS)',
                             lambda m: m[1] + '  const BASIC_SITTINGS = ' + json.dumps(sittings, separators=(',', ':')) + ';' + m[2], original, flags=re.S)
    if count != 1:
        raise ValueError('Missing Basic sitting catalogue markers')
    if updated != original:
        simulation.write_text(updated, encoding='utf-8', newline='\n')
    catalog, chunks = [], {}
    references = build_exam_references(write=(root == ROOT))['questions']
    chapters = json.loads((root / 'manifest.json').read_text(encoding='utf-8'))['chapters']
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
        path = root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(value, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8', newline='\n')
    # Keep synchronous retired and hidden-practice sets in parity with canonical all.json.
    ui = root / 'js/mcq.js'
    source = ui.read_text(encoding='utf-8')
    retired_section = re.search(r'const RETIRED_IDS=(.*?)(?=const STANDOUT_IDS=)', source, flags=re.S)
    if not retired_section:
        raise ValueError('Missing RETIRED_IDS declaration in js/mcq.js')
    retired_ui = set(re.findall(r'"((?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16}))"', retired_section.group(1)))
    expected_retired = {q['id'] for q in all_questions if q.get('retired')}
    if retired_ui != expected_retired:
        raise ValueError(
            f'RETIRED_IDS in js/mcq.js out of sync with data/mcq/all.json: '
            f'missing={sorted(expected_retired - retired_ui)}, extra={sorted(retired_ui - expected_retired)}'
        )
    return outputs


def editorial_inputs(chapter=None):
    """Return the question and evidence locators from which an editor writes a fresh explanation."""
    bank = [clean_question(q) for q in json.loads((ROOT / 'data/mcq/all.json').read_text(encoding='utf-8'))]
    references = json.loads((ROOT / 'data/mcq/exam-references.json').read_text(encoding='utf-8'))['questions']
    for question in bank:
        reference = references.get(question['id'], {})
        assignment = reference.get('bankChapter', question.get('chapter'))
        links = {str(assignment), *map(str, reference.get('chapters', []))}
        links.update(str(p.get('readerChapter') or p.get('chapter')) for p in reference.get('pages', []))
        if chapter is not None and str(chapter) not in links:
            continue
        fields = ('id', 'kind', 'q', 'o', 'c', 'accepted', 't', 'examNumber', 'ref', 'images',
                  'sourceType', 'chapter', 'bookChapter', 'retired')
        item = {key: question[key] for key in fields if key in question}
        published = question.get('explanation') or ''
        item['explanationLanguage'] = 'he' if len(re.findall('[א-ת]', published)) > len(re.findall('[A-Za-z]', published)) else 'en'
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
        pending = len(json.loads((ROOT / FORMAT_PENDING).read_text(encoding='utf-8'))['ids']) if (ROOT / FORMAT_PENDING).exists() else 0
        print(f'Generated catalogue and {sum("/chunks/" in name for name in outputs)} question chunks; '
              f'explanation layout PASS, {pending} items pending rewrite ({FORMAT_PENDING})')
