"""Publish the Study self-checks in the graded flashcard deck.

The original drill key identifies the card across wording changes. Editorial
matches in recallKeys allow two prompts to share an existing clinical card.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LAW_ANCHORS = [
    'law-dying-15', 'law-dying-16', 'law-dying-17', 'law-dying-16',
    'law-patient-14a', 'law-patient-14b', 'law-patient-14a', 'law-patient-14b',
    'law-capacity-32v', 'law-capacity-74a', 'law-capacity-32v', 'law-informed-consent',
    'law-brookdale-2024', 'law-brookdale-2024', 'law-brookdale-2024',
    'law-care-classification', 'law-care-classification', 'law-complex-nursing',
]

_EXT_SOURCE_TOKEN = (
    r'(?:Harrison|Ham[’\']?s|Beers\s+Criteria|N\s+Engl\s+J\s+Med|Lancet|Haematologica|Brookdale|Shnaton|'
    r'GOLD|NICE|NEJM|JAMA|BMJ|WHO|CDC|IDSA|AHA|ESC|ADA|KDIGO|USPSTF|NPIAP|CBS|ACR|EULAR|AAN|APA|ATS|ASCO|ESPEN|ACG|EAU|AUA|AGA)'
)
_EXT_INLINE_RE = re.compile(rf'\b{_EXT_SOURCE_TOKEN}\b(?:(?!\bHazzard\b)[^;()\n])*')
_PAGE_RE = re.compile(r'\b(?:[Pp]ages?\.?\s*|[Pp]p?\.\s*|pp?\s+|pp?(?=\d))(\d{1,4})\b')


def _resolve_page_and_book(row, chapter, printed_pages, key):
    candidates = []
    # 1. Explicit Hazzard chapter/page links in row['link'] or answer/front HTML
    for src in (row.get('link') or '', row.get('back') or '', row.get('front') or ''):
        for m in re.finditer(r'\?chapter=(\d+)#p(\d+)\b', src):
            candidates.append((m.group(1), int(m.group(2)), True))
    # 2. Fallback text search after stripping external citation sub-clauses
    cleaned = _EXT_INLINE_RE.sub(' ', (row.get('back') or '') + ' ' + (row.get('front') or ''))
    for m in _PAGE_RE.finditer(cleaned):
        candidates.append((chapter, int(m.group(1)), False))
    if not candidates:
        raise ValueError(f'Missing printed page for {key}')
    own_pages = printed_pages.get(chapter, set())
    # Prefer candidates whose page belongs to the card's own chapter (explicit links first)
    for explicit in (True, False):
        for book, page, is_exp in candidates:
            if is_exp == explicit and book == chapter and page in own_pages:
                return chapter, page
    for book, page, _ in candidates:
        if page in own_pages:
            return chapter, page
    # Otherwise prefer an explicit cross-chapter link with a valid printed page
    for book, page, is_exp in candidates:
        if is_exp and page in printed_pages.get(book, set()):
            return book, page
    # Final fallback: unique cross-chapter page match
    for book, page, _ in candidates:
        matches = [n for n, pages in printed_pages.items() if page in pages]
        if len(matches) == 1:
            return matches[0], page
    raise ValueError(f'Ambiguous printed page {candidates[0][1]} for {key}')


def publish(rows, printed_pages):
    path = ROOT / 'data/flashcards.json'
    previous = json.loads(path.read_bytes())
    cards = [c for c in previous if not c.get('fromRecall')]
    by_key = {key: c for c in cards for key in c.get('recallKeys', [])}
    seen = set()
    for row in rows:
        key = row['key']
        if key in seen:
            raise ValueError(f'Two Study prompts use the same grade key: {key}')
        seen.add(key)
        if key in by_key:
            continue
        chapter = row['chapter']
        suffix = key.partition(':')[2]
        card = {
            'id': f"ch{chapter if chapter != 'law' else '0'}-study-{suffix}",
            'chapter': chapter, 'front': row['front'], 'back': row['back'],
            'questionIds': [], 'recallKeys': [key], 'fromRecall': True,
        }
        if row.get('answerSource'):
            card['answerSource'] = row['answerSource']
        if row.get('studyReference'):
            card['studyReference'] = row['studyReference']
        if chapter == 'law':
            card.update(anchor=LAW_ANCHORS[int(suffix)-1], sourceLabel='Read the legal provision', page=None)
        else:
            book, page = _resolve_page_and_book(row, chapter, printed_pages, key)
            card.update(anchor=f'p{page}', page=page)
            if chapter != book:
                card['readChapter'] = book
        cards.append(card)
    if len({c['id'] for c in cards}) != len(cards):
        raise ValueError('Flashcard ID collision')
    path.write_text(json.dumps(cards, ensure_ascii=False, indent=2)+'\n', encoding='utf8', newline='\n')
    print(f'{len(seen)} Study prompts, {len(cards)} graded cards')
