"""Project only the Book passages needed by the other reading tab."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def reading_material(numbers, pairs):
    files = {str(c['number']): ROOT/'chapters'/c['file'] for c in json.loads((ROOT/'manifest.json').read_bytes())['chapters']}
    sections = {}
    for number in numbers:
        book = files[number].read_text(encoding='utf-8')
        summary = files[number+'s'].read_text(encoding='utf-8')
        quirks = re.search(r"^## (?:Book quirks|Quirks in the book)\s*\n(.*?)(?=^## |^<h2 |\Z)", summary, re.M|re.S|re.I)
        plates = set(re.findall(r'^!\[Table (\d+[-–]\d+[a-z]?)\b', summary, re.M|re.I))
        grids = {}
        for key in sorted(plates):
            printed = re.compile(r'^\*\*Table '+re.escape(key)+r'\b(.+?)\*\*.*?\n\s*(?P<rows>(?:^\|[^\n]*\n)+|(?:^- [^\n]*\n(?:^ +[^\n]*\n)*)+)', re.M|re.I)
            match = printed.search(book)
            if not match:
                continue
            grids[key] = {'rows':match['rows'], 'title':match[1].strip(' .:—–-')}
            if paired := pairs.get(number, {}).get(key):
                grids[key]['partner'] = paired
        words = {}
        for match in re.finditer(r'^\*\*In words \((Figure [\d–.-]+[a-z]?)\)\*\*\s*\n(.+?)(?=\n\n|\Z)', book, re.S|re.I|re.M):
            words[match[1].lower()] = match[2]
        sections[number] = {'tables':grids,'words':words,'quirks':quirks[1].strip() if quirks else ''}
    target=ROOT/'data/reading-material.json'
    target.write_text(json.dumps(sections,ensure_ascii=False,separators=(',',':'))+'\n',encoding='utf-8',newline='\n')
    return target
