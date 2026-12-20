"""Join the styles every screen uses into css/reader-core.css, in cascade order.

Edit the source files, never the joined one. A style only some screens need stays its own data-screen-href link."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CORE = ['reader-accessibility', 'site', 'reader-overhaul', 'practice', 'study-plan',
        'compact', 'reading-layout', 'reader-theme', 'reader-design', 'home-dashboard',
        'reader-navigation', 'reader-chrome', 'content-blocks', 'reader-controls']


def build():
    parts = []
    for name in CORE:
        text = (ROOT / f'css/{name}.css').read_text(encoding='utf-8')
        parts.append(f'/* css/{name}.css */\n' + text.rstrip('\n') + '\n')
    target = ROOT / 'css/reader-core.css'
    joined = ''.join(parts)
    if not target.is_file() or target.read_text(encoding='utf-8') != joined:
        target.write_text(joined, encoding='utf-8', newline='\n')
    return 'css/reader-core.css', {f'css/{name}.css' for name in CORE}
