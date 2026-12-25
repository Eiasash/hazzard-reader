"""Project existing Book tables and figure notes needed by the reading tabs."""
import json
import re
from html import unescape
from pathlib import Path
from urllib.parse import unquote, urlsplit

ROOT = Path(__file__).resolve().parents[1]
TABLE_NUMBER = r'(\d{1,3})\s*[-–—‑._]\s*(\d{1,3}[a-z]?)'
TABLE_LABEL = re.compile(r'^table\s+' + TABLE_NUMBER + r'(?!\w)', re.I)
TABLE_FILE = re.compile(r'(?:^|[_-])table[-_]?' + TABLE_NUMBER + r'(?=$|[_\-.])', re.I)
MARKDOWN_IMAGE = re.compile(r'!\[((?:[^\[\]\n]|\[[^\[\]\n]*\])*)\]\(\s*<?([^\s)>]+)>?(?:\s+[^)]*)?\)')
HTML_IMAGE = re.compile(r'<img\b[^>]*>', re.I)
HTML_ATTRIBUTE = re.compile(r'''([\w-]+)\s*=\s*["']([^"']*)["']''')
TABLE_CAPTION = re.compile(r'^\s*(?:#{1,6}\s+)?(\*{1,3}|_{1,3})(Table\s+.+?)\1', re.I)
PRINT_NOTE = re.compile(r'^\s*(?:>\s*)?\**\[sic\b', re.I)
FOOTNOTE_CAPTION = re.compile(r'^footnotes?\b', re.I)
CONTINUED = re.compile(r'^\s*[_*]*(?:\(\s*)?continued\b.*?[_*]*\s*$', re.I)
GRID_LINE = re.compile(r'^\s{0,3}\|')
GRID_DIVIDER = re.compile(r'^\s{0,3}\|\s*:?-')
LIST_LINE = re.compile(r'^(?:[-+*] |\d+[.)] )')
# These authored print blocks place their directions or introductory sentence
# between their explicit caption/photo and the first Markdown grid.
PRINT_PREAMBLES = {'18-5', '33-3', '59-5', '101-1'}
GRID_AFTER_PROSE = PRINT_PREAMBLES | {'50-6'}


def identifier(match):
    return f'{match[1]}-{match[2].lower()}'


def image_references(line):
    for match in MARKDOWN_IMAGE.finditer(line):
        yield match[1], match[2]
    for match in HTML_IMAGE.finditer(line):
        attrs = {k.lower(): v for k, v in HTML_ATTRIBUTE.findall(match[0])}
        yield attrs.get('alt', ''), attrs.get('data-src') or attrs.get('src', '')


def printed_table_numbers(line):
    for alt, src in image_references(line):
        name = Path(unquote(urlsplit(src).path)).name
        if not name or not (ROOT/'chapters'/name).is_file():
            continue
        alt = unescape(alt).strip()
        # The authored number takes precedence over the crop's legacy suffix:
        # e.g. table51-5b and table59-x are explicit continuations.
        label = TABLE_LABEL.match(alt) or TABLE_FILE.search(name)
        if label:
            yield identifier(label)


def caption_for(line):
    match = TABLE_CAPTION.match(line)
    if not match or not (label := TABLE_LABEL.match(match[2])):
        return None
    title = match[2][label.end():].strip(' .:—–-■')
    title = re.sub(r'\s*\(?continued\)?$', '', title, flags=re.I).strip(' .:—–-■')
    return identifier(label), title


def grid_or_list(lines, start, grid_only):
    if GRID_LINE.match(lines[start]):
        end = start
        while end < len(lines) and GRID_LINE.match(lines[end]):
            end += 1
        if end-start >= 3 and GRID_DIVIDER.match(lines[start+1]):
            return tuple(lines[start:end])
    if not grid_only and LIST_LINE.match(lines[start]):
        end = start+1
        while end < len(lines) and (LIST_LINE.match(lines[end]) or lines[end].startswith('  ')):
            end += 1
        return tuple(lines[start:end])
    return None


def table_block(lines, start, number):
    lead = []
    for i in range(start, len(lines)):
        line = lines[i]
        if rows := grid_or_list(lines, i, number in GRID_AFTER_PROSE):
            return rows, '\n'.join(lead).strip()
        caption = caption_for(line)
        if caption:
            if caption[0] != number or FOOTNOTE_CAPTION.match(caption[1]):
                break
            continue
        plates = list(printed_table_numbers(line))
        if plates:
            if all(plate == number for plate in plates):
                continue
            break
        if not line.strip() or PRINT_NOTE.match(line) or CONTINUED.match(line):
            if lead and not line.strip():
                lead.append('')
            continue
        if number not in GRID_AFTER_PROSE or line.lstrip().startswith(('#', '<a id=', '<p data-content-block', '![', '>')):
            break
        if number in PRINT_PREAMBLES:
            lead.append(line)
    return None


def prose_mci_table(lines, starts):
    # Table 59-2 is published as an explicit heading, four criterion paragraphs
    # and one footnote. Do not substitute the Summary's explanation of it.
    for start in starts:
        content = []
        for line in lines[start+1:]:
            if not line.strip():
                continue
            if line.lstrip().startswith(('<p data-content-block', '#', '![', '<a id=')):
                break
            if caption_for(line):
                continue
            content.append(line.strip())
        if len(content)==6 and content[0].startswith('**MILD COGNITIVE IMPAIRMENT') and content[-1].startswith('<sup>a</sup>'):
            return tuple([f'| {content[0]} |', '|---|']+[f'| {line} |' for line in content[1:]])
    return None


def printed_rows(text, number):
    lines = text.splitlines()
    captions = [(i,caption[1]) for i,line in enumerate(lines)
                if (caption := caption_for(line)) and caption[0] == number]
    titles = [(i,title) for i,title in captions if not FOOTNOTE_CAPTION.match(title)]
    starts = {i for i,_title in titles}
    starts.update(i for i,line in enumerate(lines) if number in printed_table_numbers(line))
    title = next((title for _i,title in titles if title), '')
    if number == '59-2' and (rows := prose_mci_table(lines, sorted(starts))):
        return {'rows':'\n'.join(rows)+'\n', 'title':title}

    # The crop, its caption, and repeat citations can locate the same rows.
    # An explicit continuation with matching headers adds all its body rows.
    blocks = {}
    for i in sorted(starts):
        if block := table_block(lines, i+1, number):
            rows, lead = block
            if rows not in blocks or lead:
                blocks[rows] = lead
    if not blocks:
        return None

    note = next((lead for lead in blocks.values() if lead), '')
    row_sets = list(blocks)
    rows = list(row_sets[0])
    if len(row_sets)>1:
        for continuation in row_sets[1:]:
            if not GRID_LINE.match(rows[0]) and not GRID_LINE.match(continuation[0]):
                rows.extend(continuation)
            elif (GRID_LINE.match(rows[0]) and GRID_LINE.match(continuation[0])
                  and rows[0].strip().casefold()==continuation[0].strip().casefold()):
                rows.extend(continuation[2:])
            else:
                raise ValueError(f'Inconsistent typed continuations for Table {number}')
    result = {'rows':'\n'.join(rows)+'\n', 'title':title}
    if note:
        result['beforeRows'] = note
    for i,title in captions:
        if not FOOTNOTE_CAPTION.match(title):
            continue
        start = next((j for j in range(i+1,len(lines)) if lines[j].strip()), None)
        if start is not None and LIST_LINE.match(lines[start]):
            result['afterRows'] = '\n'.join((lines[i], '', *grid_or_list(lines,start,False)))+'\n'
            break
    return result


def reading_sections():
    manifest = json.loads((ROOT/'manifest.json').read_bytes())
    files = {str(c['number']): ROOT/'chapters'/c['file'] for c in manifest['chapters']}
    texts = {number:path.read_text(encoding='utf-8') for number,path in files.items() if re.fullmatch(r'\d+s?',number)}
    mapping = ROOT/'data/table-pairs.json'
    pairs = json.loads(mapping.read_bytes()) if mapping.exists() else {}
    sections = {}
    for number in sorted(key for key in texts if key.isdecimal()):
        book = texts[number]
        summary = texts.get(number+'s', '')
        quirks = re.search(r"^## (?:Book quirks|Quirks in the book)\s*\n(.*?)(?=^## |^<h2 |\Z)", summary, re.M|re.S|re.I)
        summary_plates = {key for line in summary.splitlines() for key in printed_table_numbers(line)}
        chapter_pairs = pairs.get(number, {})
        grids = {}
        for key in sorted(summary_plates | chapter_pairs.keys()):
            owner = key.split('-', 1)[0]
            if grid := printed_rows(texts.get(owner, book), key):
                grids[key] = grid
        words = {}
        for match in re.finditer(r'^\*\*In words \((Figure [\d–.-]+[a-z]?)\)\*\*\s*\n(.+?)(?=\n\n|\Z)', book, re.S|re.I|re.M):
            words[match[1].lower()] = match[2]
        figure_titles = {}
        for text in (summary, book):
            for image in re.finditer(r'!\[(Figure [\d–.-]+[a-z]?\s*[:. —–-]\s*[^\]\n]+)\]\(([^)\s]+)\)', text, re.I):
                title = re.sub(r'\s*\(p\.\s*\d+\)\s*$', '', image[1].strip())
                if len(title.split()) > 2:
                    figure_titles.setdefault(Path(image[2]).name, title)
        if grids or words or quirks or figure_titles or chapter_pairs:
            sections[number] = {'tables':grids, 'words':words, 'figureTitles':figure_titles,
                                'pairs':chapter_pairs,
                                'quirks':quirks[1].strip() if quirks else ''}
    return sections


def reading_material():
    target = ROOT/'data/reading-material.json'
    target.write_text(json.dumps(reading_sections(),ensure_ascii=False,separators=(',',':'))+'\n',
                      encoding='utf-8',newline='\n')
    return target
