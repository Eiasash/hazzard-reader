"""Project existing Book tables and figure notes into the reading tabs."""
import json
import re
from collections import defaultdict
from dataclasses import dataclass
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
PRINTED_FOOTNOTE = re.compile(
    r'^(?:<sup>[a-z0-9†‡*]+</sup>|[ᵃᵇᶜᵈᵉᶠᵍʰⁱ†‡]+|'
    r'(?:Notes?|Footnotes?|Abbreviations?|Source)\s*[*_]*\s*:|'
    r'(?:Includes )?Data from\b|(?:Reproduced|Modified|Adapted) (?:with permission|from)\b)',
    re.I,
)
ABBREVIATION_LINE = re.compile(r'^(?:[A-Z][A-Z\d-]+|[a-z][A-Z]{2,}),\s+[A-Za-z]')
SCORE_BAND = re.compile(r'^(?:[≤≥]\s*)?\d+(?:\s*[-–—]\s*\d+)?\s+points?\s*:', re.I)
FIGURE_MARKER = re.compile(r'^\s*<!--\s*typed-figure:\s*([\w.-]+\.(?:webp|png|jpe?g))\s*-->\s*$', re.I)
FIGURE_CAPTION = re.compile(r'^\s*(\*{1,3}|_{1,3})(Figure\s+'+TABLE_NUMBER+r'(?!\w).*?)\1', re.I)
PROJECTION_COMMENT = re.compile(r'^\s*<!--\s*(?:/?reading-only-table|medicine-source-prose:.*?)\s*-->\s*$', re.I)


@dataclass(frozen=True)
class Plate:
    number: str
    file: str
    alt: str


def identifier(match):
    return f'{match[1]}-{match[2].lower()}'


def image_references(line):
    for match in MARKDOWN_IMAGE.finditer(line):
        yield match[1], match[2]
    for match in HTML_IMAGE.finditer(line):
        attrs = {k.lower(): v for k, v in HTML_ATTRIBUTE.findall(match[0])}
        yield attrs.get('alt', ''), attrs.get('data-src') or attrs.get('src', '')


def printed_plates(line):
    for alt, src in image_references(line):
        name = Path(unquote(urlsplit(src).path)).name
        if not name or not (ROOT/'chapters'/name).is_file():
            continue
        alt = unescape(alt).strip()
        # The authored number takes precedence over the crop's legacy suffix:
        # e.g. table51-5b and table59-x are explicit continuations.
        label = TABLE_LABEL.match(alt) or TABLE_FILE.search(name)
        if label:
            yield Plate(identifier(label), name, alt)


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
            return rows, '\n'.join(lead).strip(), i+len(rows)
        caption = caption_for(line)
        if caption:
            if caption[0] != number or FOOTNOTE_CAPTION.match(caption[1]):
                break
            continue
        plates = list(printed_plates(line))
        if plates:
            if all(plate.number == number for plate in plates):
                continue
            break
        if not line.strip() or PRINT_NOTE.match(line) or CONTINUED.match(line) or PROJECTION_COMMENT.match(line):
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
            rows = (f'| {content[0]} |', '|---|', *(f'| {line} |' for line in content[1:-1]))
            return rows, content[-1]
    return None


def attached_footer(lines, start):
    footer = []
    for line in lines[start:]:
        plain = line.strip().strip('*_').lstrip()
        if not line.strip():
            if footer:
                footer.append('')
            continue
        if (line.strip().startswith(r'\*') or PRINTED_FOOTNOTE.match(plain) or ABBREVIATION_LINE.match(plain) or SCORE_BAND.match(plain)):
            footer.append(line)
            continue
        break
    return '\n'.join(footer).strip()


# A projected Book table has no surrounding paragraphs. Keep the adjacent editorial
# notes separately from the printed key. The Book itself uses the original nodes.
def projection_notes(lines, start):
    notes = []
    while start < len(lines):
        line = lines[start].strip()
        start += 1
        if not line:
            continue
        if PRINT_NOTE.match(line) or line.startswith('> **US drug information.**'):
            notes.append(line.removeprefix('> ').strip())
        elif (line.startswith('<sub>') and line.endswith('</sub>')) or line.startswith('M, myelosuppression;'):
            notes.append(line)
        elif not attached_footer([line], 0):
            break
    return notes


def printed_rows(text, number, photo_anchors=True):
    lines = text.splitlines()
    captions = [(i,caption[1]) for i,line in enumerate(lines)
                if (caption := caption_for(line)) and caption[0] == number]
    titles = [(i,title) for i,title in captions if not FOOTNOTE_CAPTION.match(title)]
    starts = {i for i,_title in titles}
    if photo_anchors:
        starts.update(i for i,line in enumerate(lines) if any(plate.number==number for plate in printed_plates(line)))
    title = next((title for _i,title in titles if title), '')
    if number == '59-2' and (mci := prose_mci_table(lines, sorted(starts))):
        rows, note = mci
        return {'rows':'\n'.join(rows)+'\n', 'title':title, 'afterRows':note+'\n'}

    # The crop, its caption, and repeat citations can locate the same rows.
    # An explicit continuation with matching headers adds all its body rows.
    blocks = {}
    remarks = []
    for i in sorted(starts):
        if block := table_block(lines, i+1, number):
            rows, lead, end = block
            if rows not in blocks or lead:
                blocks[rows] = (lead, attached_footer(lines,end))
                if photo_anchors and number in {'60-9','61-4','68-6','89-4','95-1','97-9','106-6'}:
                    remarks.extend(projection_notes(lines, end))
    if not blocks:
        return None

    note = next((lead for lead,_footer in blocks.values() if lead), '')
    footers = list(dict.fromkeys(footer for _lead,footer in blocks.values() if footer))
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
            footers.append('\n'.join((lines[i], '', *grid_or_list(lines,start,False))))
            break
    for line in dict.fromkeys(remarks):
        if line.startswith(('<sub>', 'M, myelosuppression;')):
            footers.append(line)
        else:
            result.setdefault('remarks', []).append(line)
    if footers:
        result['afterRows'] = '\n\n'.join(dict.fromkeys(footers))+'\n'
    return result


def plate_caption(plate):
    label = TABLE_LABEL.match(plate.alt)
    text = plate.alt[label.end():] if label else plate.alt
    text = re.sub(r'\((?:continued|p\.)[^)]*\)', '', text, flags=re.I)
    text = re.sub(r'^\s*continued\b', '', text, flags=re.I)
    return text.strip(' .:—–-■')


def figure_tables(text):
    files, tables = {}, {}
    names = []
    lines = text.splitlines()
    for i, line in enumerate(lines):
        if mark := FIGURE_MARKER.match(line):
            names.append(mark[1])
            continue
        if not names or not line.strip() or PROJECTION_COMMENT.match(line):
            continue
        heading = FIGURE_CAPTION.match(line)
        if not heading:
            raise ValueError(f'Missing typed figure title after {names}')
        start = next((j for j in range(i+1,len(lines)) if lines[j].strip() and not PROJECTION_COMMENT.match(lines[j])),None)
        rows = grid_or_list(lines,start,True) if start is not None else None
        if not rows:
            raise ValueError(f'Missing typed figure grid after {names}')
        anchor = re.search(r'book-figure-(\d+-\d+[a-z]?)',line,re.I)
        number = anchor[1].lower() if anchor else f'{heading[3]}-{heading[4].lower()}'
        tables[number] = {'rows':'\n'.join(rows)+'\n','title':heading[2]}
        files.update((name,number) for name in names)
        names.clear()
    if names:
        raise ValueError(f'Missing typed figure title and grid after {names}')
    return files,tables


def reading_sections(parallel=None):
    manifest = json.loads((ROOT/'manifest.json').read_bytes())
    files = {str(c['number']): ROOT/'chapters'/c['file'] for c in manifest['chapters']}
    texts = {number:path.read_text(encoding='utf-8') for number,path in files.items() if re.fullmatch(r'\d+s?',number)}
    mapping = ROOT/'data/table-pairs.json'
    pairs = json.loads(mapping.read_bytes()) if mapping.exists() else {}
    original_captions = json.loads((ROOT/'data/printed-captions.json').read_bytes())
    sections = {}
    for number in sorted(key for key in texts if key.isdecimal()):
        book = texts[number]
        summary = texts.get(number+'s', '')
        quirks = re.search(r"^## (?:Book quirks|Quirks in the book)\s*\n(.*?)(?=^## |^<h2 |\Z)", summary, re.M|re.S|re.I)
        by_number = defaultdict(list)
        for text in (book, summary):
            for line in text.splitlines():
                for plate in printed_plates(line):
                    by_number[plate.number].append(plate)
        chapter_pairs = pairs.get(number, {})
        grids, typed_photos, photo_only = {}, {}, []
        for key in sorted(by_number.keys() | chapter_pairs.keys()):
            owner = key.split('-', 1)[0]
            grid = printed_rows(texts.get(owner, book), key)
            if not grid:
                # An explicitly numbered second source can supply a real
                # transcription. A mere plate caption or name in prose cannot.
                grid = printed_rows(texts.get(owner+'s', summary), key, photo_anchors=False)
            if grid:
                # A bare number over the typed rows: the caption as it is printed under the picture names the table.
                grid['title'] = grid['title'] or next((name for plate in by_number.get(key, []) if (name := original_captions.get(plate.file))), '')
                layout = (parallel or {}).get(key)
                if isinstance(layout, dict) and layout.get('practice'):
                    line = next((line for line in texts[owner].splitlines()
                                 if line.startswith('> Current practice') and layout['practice'] in line), None)
                    if line:
                        grid['practice'] = line[2:]
                grids[key] = grid
                typed_photos.update((plate.file,key) for plate in by_number.get(key,[]))
                continue
            if key not in by_number:
                continue
            candidates = by_number[key]
            title = next((title for line in book.splitlines()
                          if (caption := caption_for(line)) and caption[0] == key and (title := caption[1])), '')
            title = title or max((plate_caption(plate) for plate in candidates),key=len)
            for file in sorted({plate.file for plate in candidates}):
                photo_only.append({'file':file,'number':key,'title':title or original_captions.get(file) or f'Table {key}'})
        words = {}
        for match in re.finditer(r'^\*\*In words \((Figure [\d–.-]+[a-z]?)\)\*\*\s*\n(.+?)(?=\n\n|\Z)', book, re.S|re.I|re.M):
            words[match[1].lower()] = match[2]
        # A correction that names its figure goes with the picture wherever it opens.
        corrections = {}
        for match in re.finditer(r'^<strong>(Route correction\b[^\n]*?\b(Figure [\d–-]+[a-z]?)\b[^\n]*?)</strong>', book, re.M):
            corrections[match[2].lower()] = match[1]
        # So does a note under a caption that says the picture shows something else than its caption.
        figure = None
        # In Summary the picture of a continued figure has its own note (Figure 15-2, the RASS panel).
        for match in re.finditer(r'^!\[(Figure [\d–-]+[a-z]? \(continued\))[^\n]*\n+\*\[sic — ([^\n]+)\]\*\s*$', summary, re.M):
            corrections[match[1].lower()] = match[2]
        for line in book.splitlines():
            if caption := re.match(r'^>?\s*[*_]*(figure \d+-\d+[a-z]?)[.:]?\s', line, re.I):
                figure = caption[1].lower()
            elif picture := re.match(r'^!\[(figure \d+-\d+[a-z]?)\]\(', line, re.I):
                figure = picture[1].lower()
            elif line.startswith(('#', '![')) and not line.startswith('![Figure'):
                figure = None
            note = re.search(r'(?:^>?\s*|\*\s*)\*\[sic — (.+)\]\*\s*$', line)
            if figure and note and re.search(r'\b(?:legend labels|x-axis|scan|illustrates|printed chart|printed plots|Figure [\d-]+ chart|The diagram shows|The artwork shows)\b', note[1]):
                text = re.sub(r'\*([^*]+)\*', r'\1', note[1]).strip()
                corrections.setdefault(figure, text[0].upper()+text[1:]+('' if text.endswith('.') else '.'))
        figure_titles = {}
        for text in (summary, book):
            for image in re.finditer(r'!\[(Figure [\d–.-]+[a-z]?\s*[:. —–-]\s*[^\]\n]+)\]\(([^)\s]+)\)', text, re.I):
                title = re.sub(r'\s*\(p\.\s*\d+\)\s*$', '', image[1].strip())
                if len(title.split()) > 2:
                    figure_titles.setdefault(Path(image[2]).name, title)
        typed_figures, figure_grids = figure_tables(book)
        if grids or words or quirks or figure_titles or chapter_pairs or photo_only or figure_grids:
            sections[number] = {'tables':grids, 'typedPhotoFiles':typed_photos, 'photoOnlyTables':photo_only,
                                'words':words, **({'corrections':corrections} if corrections else {}), 'figureTitles':figure_titles, 'pairs':chapter_pairs,
                                'typedFigureFiles':typed_figures, 'figureTables':figure_grids,
                                'quirks':quirks[1].strip() if quirks else ''}
    return sections


def reading_material():
    target = ROOT/'data/reading-material.json'
    parallel = json.loads((ROOT/'data/reading-parallel-tables.json').read_text(encoding='utf-8'))
    sections = reading_sections(parallel)
    placements = json.loads((ROOT/'data/reading-placements.json').read_text(encoding='utf-8'))
    for chapter, entries in placements.items():
        sections.setdefault(chapter, {})['placements'] = entries
    loose = json.loads((ROOT/'data/reading-loose-ends.json').read_text(encoding='utf-8'))
    for chapter, entries in loose.items():
        sections.setdefault(chapter, {})['looseEnds'] = entries
    doses = json.loads((ROOT/'data/reading-dose-notes.json').read_text(encoding='utf-8'))
    for chapter, entries in doses.items():
        sections.setdefault(chapter.rstrip('s'), {}).setdefault('doseNotes', {})[chapter] = entries
    for chapter, section in sections.items():
        # A table that the book sets as a list has no typed table: its box still belongs to it.
        layouts = {number:layout for number,layout in parallel.items() if number in section.get('tables', {})
                   or isinstance(layout, dict) and 'practice' in layout and number.split('-')[0] == chapter}
        if layouts:
            section['parallelTables'] = layouts
    for entry in parallel.get('named', []):
        chapter = entry['chapter'].removesuffix('s') if entry['chapter'] != 'articles' else 'articles'
        sections.setdefault(chapter, {}).setdefault('namedParallelTables', []).append(entry)
    target.write_text(json.dumps(sections,ensure_ascii=False,separators=(',',':'))+'\n',
                      encoding='utf-8',newline='\n')
    return target
