"""Build the reader links from IMA records, chapter-level 7e matches and the served book."""
import json
import re
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data/mcq'


def read(path):
    return json.loads(path.read_text(encoding='utf-8'))


def page_destinations(manifest, toc):
    html = (ROOT / 'index.html').read_text(encoding='utf-8')
    result, paragraphs = {}, {}
    for chapter in manifest:
        number = chapter['number']
        if not number.isdigit() or chapter['kind'] != 'chapter':
            continue
        template = re.search(r'<template\b[^>]*id="chapter' + number + r'Template"[^>]*>(.*?)</template>', html, re.S)
        content = template[1] if template else (ROOT / 'chapters' / chapter['file']).read_text(encoding='utf-8')
        markers = set(map(int, re.findall(r'id="p(\d+)"', content)))
        extent = toc[number]
        for page in range(extent['start'], extent['end'] + 1):
            result[page] = dict(page=page, chapter=number, available=page in markers)
        current_page = None
        for tag in re.finditer(r'<(?:a|span)\b[^>]*>', content):
            attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', tag[0]))
            anchor = attrs.get('id', '')
            if re.fullmatch(r'p\d+', anchor):
                current_page = int(anchor[1:])
            if anchor and 'data-exam-ids' in attrs:
                printed = int(attrs.get('data-exam-read-page') or current_page or 0)
                for ident in attrs['data-exam-ids'].split():
                    paragraphs.setdefault((ident, printed), anchor)
    return result, paragraphs


def build(write=True):
    bank = read(DATA / 'all.json')
    official = {(r['sitting'], r['number']): r for r in read(DATA / 'exam-catalog.json')['records'].values()}
    historical = read(DATA / 'hazzard7e-chapter-links.json')['questions']
    toc = {row['chapter']: row for row in read(DATA / 'hazzard8e-toc.json')['chapters']}
    chapters = read(ROOT / 'manifest.json')['chapters']
    pages, paragraphs = page_destinations(chapters, toc)
    # Older Harrison papers use different numbering. A reader chapter is eligible
    # only when its own question list names the exact official ID.
    harrison = {}
    for chapter in chapters:
        match = re.fullmatch(r'H(\d+)s', chapter['number'])
        if not match:
            continue
        content = (ROOT / 'chapters' / chapter['file']).read_text(encoding='utf-8')
        for ident in re.findall(r'<p class="study-question-row">.*?q=(mcq-[0-9a-f]{24})', content):
            harrison.setdefault(ident, []).append(match[1])
    index = read(DATA / 'index.json')
    prev_study = read(DATA / 'exam-references.json').get('study', {}) if (DATA / 'exam-references.json').exists() else {}
    study = {}
    for chapter in toc:
        ch_file = DATA / (chapter + '.json')
        before = sum(q['kind']=='past' for q in read(ch_file)) if chapter in index and ch_file.exists() else prev_study.get(chapter, {}).get('before', 0)
        study[chapter] = dict(ids=[], before=before, past=0,
                              resolved=0, fallback=0, practice=0, chapterLinked=0)

    entries = {}
    for question in bank:
        if question['kind'] != 'past':
            chapter = str(question.get('chapter'))
            if chapter in study and not question.get('retired'):
                study[chapter]['practice'] += 1
            continue
        ident = question['id']
        sitting = question['t'].removesuffix('-Subspec')
        record = official[sitting, question['examNumber']]
        mapping = record.get('readerMapping', {})
        entry = dict(sitting=sitting, number=record['number'], edition=record['edition'], source=record['source'],
                     reference=record['reference'], questionRef=question['ref'], status='unresolved',
                     reason='The bibliography gives no Hazzard 8e page for this question.', pages=[], tables=[], chapters=[])
        entries[ident] = entry
        for field in ('bankChapter', 'bankChapterTitle', 'relatedTeaching'):
            if field in mapping:
                entry[field] = mapping[field]
        if record.get('referenceNote'):
            entry['referenceNote'] = record['referenceNote']
        old = historical.get(ident)
        if int(sitting[:4]) < 2023:
            if old and not old.get('hold'):
                entry.update(chapters=[old['chapter']], status=old['method'],
                             reason='Eighth-edition topic or chapter match. Seventh-edition page numbers are not transferable.')
                for field in ('chapter7', 'title7', 'tables'):
                    if field in old:
                        entry[field] = old[field]
            elif old and old.get('hold'):
                entry['reason'] = old['hold']
        elif 'printedPages' in mapping:
            cited = mapping['printedPages']
            # Distinguish an official but misleading locator from a verified teaching passage.
            entry['pages'] = [{**pages[p], **({'citationOnly': True} if p in mapping.get('citationOnly', []) else {})}
                              for p in cited if p in pages and not mapping.get('topicOnly')]
            if mapping.get('supportPages'):
                entry['supportPages'] = [dict(pages[p]) for p in mapping['supportPages']]
            for location in [*entry['pages'], *entry.get('supportPages', [])]:
                alias = mapping.get('printedAnchorAliases', {}).get(str(location['page']))
                if alias and location.get('citationOnly'):
                    location['printedAnchorAlias'] = alias
                anchor = paragraphs.get((ident, location['page']))
                if anchor and not location.get('citationOnly'):
                    location['anchor'] = anchor
                cue = mapping.get('passages', {}).get(str(location['page']))
                if cue and not anchor and not location.get('citationOnly'):
                    if isinstance(cue, dict):
                        location.update({key: cue[key] for key in ('contextPage', 'rangeText', 'imageFile') if key in cue})
                        cue = cue['text']
                    location.update(anchor=f"exam-p{location['page']}-{ident}", passage=cue)
            entry['chapters'] = mapping.get('chapters', list(dict.fromkeys(p['chapter'] for p in entry['pages'])))
            entry['tables'] = mapping.get('tables', [])
            if mapping.get('figures'):
                entry['figures'] = mapping['figures']
            if entry['pages']:
                entry.update(status='resolved', reason='')
            elif entry['chapters']:
                status = 'topic-8e' if mapping.get('topicOnly') else 'chapter-only'
                entry.update(status=status, reason='Topic match to the eighth edition.' if status=='topic-8e'
                             else 'The bibliography names the chapter without giving a printed page.')
        # A mapped Summary was read and answers the question, whatever edition the bibliography cites.
        summaries = mapping.get('harrisonChapters') or (harrison.get(ident) if record['type'] == 'Harrison' else None)
        if entry['status'] == 'unresolved' and summaries:
            # Chapter links are distinct from Hazzard page evidence. Prefer the
            # actual 22e assignment when several summaries teach the topic.
            assigned = str(question.get('chapter', '')).removeprefix('ima-harrison-22e-ch')
            links = sorted(set(summaries), key=lambda n: (n != assigned, int(n)))
            entry.update(status='harrison-22e', harrisonChapters=links,
                         reason='Harrison 22e Summary that teaches the answer.' if 'harrisonChapters' in mapping
                         else 'Harrison 22e Summary linked by official question ID.')
        elif entry['status'] == 'unresolved' and entry.get('relatedTeaching'):
            entry.update(status='site-teaching', reason='A passage on this site teaches the answer. The official source gives no Hazzard 8e page.')
        membership = {str(mapping.get('bankChapter', question.get('chapter'))), *entry['chapters']}
        for chapter in membership.intersection(study):
            row = study[chapter]
            row['ids'].append(ident)
            row['past'] += 1
            if entry['status'] == 'resolved':
                row['resolved'] += 1
            elif entry['chapters']:
                row['chapterLinked'] += 1
            else:
                row['fallback'] += 1
    # Exam results can link to a Harrison lesson only when the article reader
    # has teaching for it. Keep the available keys with the already loaded
    # references so showing a result does not fetch the entire card collection.
    cards = read(ROOT / 'data/law-cards.json')
    lessons = sorted(card['id'] for card in cards['cards']
                     if card['id'].startswith('ima-harrison-') and card['id'] != 'ima-harrison-22e'
                     and not card.get('companionOf') and not card.get('coverage', '').lower().startswith('not read')
                     and any(line.strip() for line in card.get('bullets', [])))
    result = dict(version=1, edition=8, tocSource='hazzard8e-toc.json', questions=entries, study=study, harrisonCards=lessons)
    if write:
        (DATA / 'exam-references.json').write_text(json.dumps(result, ensure_ascii=False, indent=2) + '\n',
                                                  encoding='utf-8', newline='\n')
    print(f'{len(entries)} official questions: {dict(Counter(e["status"] for e in entries.values()))}')
    return result


def compute_exam_shares(manifest, references, collections):
    """Rank chapters, law, and articles by their share of Subspecialty past exam questions.
    2023-26 questions count by valid cited Hazzard pages (falling back to supportPages/bankChapter
    only when every cited page is a citationOnly misprint); 2020-22 questions count by their
    Hazzard 7e chapter label; Israeli law and required articles count by collection membership.
    Multi-target questions split credit 1/k so shares sum cleanly across targets."""
    numeric = [str(item['number']) for item in manifest['chapters']
               if item.get('kind') == 'chapter' and str(item.get('number', '')).isdigit()]
    numeric_set = set(numeric)
    all_keys = [*numeric, 'law', 'articles']
    law_ids = set(collections.get('israeliLawEthics', {}).get('ids', []))
    article_ids = set(collections.get('suppliedArticles', {}).get('ids', []))
    questions = references.get('questions', {})
    years = sorted({q['sitting'][:4] for q in questions.values() if not q['sitting'].endswith('-Basic')}, reverse=True)
    credits = {k: 0.0 for k in all_keys}
    per_year = {k: Counter() for k in all_keys}
    total = 0
    for qid, entry in questions.items():
        sitting = entry.get('sitting', '')
        if sitting.endswith('-Basic'):
            continue
        total += 1
        year_str = sitting[:4]
        year = int(year_str)
        targets = set()
        if qid in law_ids:
            targets.add('law')
        if qid in article_ids:
            targets.add('articles')
        if year >= 2023:
            pages = entry.get('pages') or []
            valid_pages = [p for p in pages if not p.get('citationOnly')]
            if valid_pages:
                for p in valid_pages:
                    ch = str(p.get('chapter', ''))
                    if ch in numeric_set:
                        targets.add(ch)
            elif pages:
                support = [str(p.get('chapter', '')) for p in (entry.get('supportPages') or [])
                           if str(p.get('chapter', '')) in numeric_set]
                if support:
                    targets.update(support)
                else:
                    bc = str(entry.get('bankChapter', ''))
                    if bc in numeric_set:
                        targets.add(bc)
                    else:
                        for ch in entry.get('chapters') or []:
                            if str(ch) in numeric_set:
                                targets.add(str(ch))
            elif entry.get('status') == 'chapter-only':
                for ch in entry.get('chapters') or []:
                    if str(ch) in numeric_set:
                        targets.add(str(ch))
        else:
            for ch in entry.get('chapters') or []:
                if str(ch) in numeric_set:
                    targets.add(str(ch))
        if not targets:
            continue
        weight = 1.0 / len(targets)
        for key in targets:
            credits[key] += weight
            per_year[key][year_str] += weight
    denom = total or 1
    shares = {k: round(credits[k] / denom, 6) for k in all_keys}
    share_order = sorted(
        all_keys,
        key=lambda k: (
            -round(credits[k], 9),
            *(-round(per_year[k][y], 9) for y in years),
            0 if k.isdigit() else 1,
            int(k) if k.isdigit() else k,
        ),
    )
    yield_order = [k for k in share_order if k.isdigit()]
    return shares, share_order, yield_order


if __name__ == '__main__':
    build()
