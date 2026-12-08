"""Precompute bidirectional runs in required-reading cards without altering source wording."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
HEBREW = re.compile(r'[\u0590-\u05ff]')
STRONG = re.compile(r'[A-Za-z\u05d0-\u05ea]')
SUBCLAUSE = r'\((?:\d+|[\u05d0-\u05ea]{1,3})\)'
SEC_ATOM = rf'\d+(?:\.\d+)*[\u05d0-\u05ea]{{0,3}}(?:{SUBCLAUSE})*'
SEC_RANGE_LET = r'(?<=[\u05d0-\u05ea])[ \t]*[–—−-][ \t]*[\u05d0-\u05ea]{1,2}(?![\u05d0-\u05ea])'
SEC_CONT = rf'[ \t]*[,/–—−-][ \t]*(?:(?:§{{1,2}}[ \t]*)?{SEC_ATOM}|(?:{SUBCLAUSE})+)|{SEC_RANGE_LET}'
SECTION = rf'§{{1,2}}[ \t]*{SEC_ATOM}(?:{SEC_CONT})*'
RUN = re.compile(
    rf'(?:\(\s*{SECTION}\s*\)|'
    rf'{SECTION}|'
    r'(?<=\[)[A-Za-z0-9][^\]\u0590-\u05ff]*[A-Za-z][^\]\u0590-\u05ff]*(?=\])|'
    r'\d{1,2}[./]\d{1,2}[./]\d{2,4}|'
    r'\d{4}-[A-Z][a-z]{2}\b|'
    r'(?<![A-Za-z\u05d0-\u05ea\d])[+−]?\d+(?:[.,]\d+)*[%‰]?(?:(?:\s*[-–−]\s*|[—/])\d+(?:[.,]\d+)*[%‰]?)+(?:[%‰+])?|'
    r'(?<![A-Za-z\u05d0-\u05ea\d])[+−]?\d+(?:[.,]\d+)*[%‰+]|'
    r'[A-Za-z][A-Za-z0-9’/_+–-]*(?:\.[A-Za-z0-9’/_+–-]+)*(?:[ \t]+[A-Za-z0-9][A-Za-z0-9’/_+–-]*(?:\.[A-Za-z0-9’/_+–-]+)*%?)*)'
)

def generate(out_path=None):
    data = json.loads((ROOT / 'data/law-cards.json').read_bytes())
    # A lesson can quote Hebrew as its first term while its sentence is English.
    # Ignore bracketed bibliography when deciding the language of a teaching bullet.
    english_bullets = set()
    for card in [*data['cards'], *data['articles']['cards']]:
        for bullet in card.get('bullets', []):
            prose = re.sub(r'\[[^\]]*\]', '', bullet)
            if HEBREW.search(prose) and len(re.findall(r'[A-Za-z]+', prose)) > len(re.findall(r'[\u05d0-\u05ea]+', prose)):
                english_bullets.add(bullet)
    layout = {}
    def collect(value):
        if isinstance(value, list):
            for item in value:
                collect(item)
        elif isinstance(value, dict):
            for item in value.values():
                collect(item)
        elif isinstance(value, str) and HEBREW.search(value):
            if value in english_bullets:
                layout[value] = [False, [value], 'en']
                return
            first = STRONG.search(value)
            if first is None:
                return
            parts = []
            end = 0
            for match in RUN.finditer(value):
                parts.extend([value[end:match.start()], match.group()])
                end = match.end()
            parts.append(value[end:])
            layout[value] = [bool(HEBREW.match(first.group())), parts]
    collect(data)
    out = Path(out_path) if out_path else ROOT / 'data/law-card-layout.json'
    out.write_text(json.dumps(layout, ensure_ascii=False, separators=(',',':')) + '\n', encoding='utf8', newline='\n')
    return str(out.relative_to(ROOT)).replace('\\','/') if out_path is None else str(out)

if __name__ == '__main__':
    generate()
