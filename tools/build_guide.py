"""Build the first-user picture guide: guide.html and guide/NN.webp.

Each step is a real screenshot of this checkout at 360 px (light theme, an empty profile, so nothing
personal is published), with the control it explains marked by an inline SVG laid over the image.
The release number is kept out of every picture (NO_VERSION), so a release does not make them stale.
Run after a release changes a screen the guide shows, then run tools/generate_asset_list.py:

    python tools/build_guide.py        (needs Playwright and Chrome, like tools/release_update.py)
    python tools/build_guide.py 10     (retakes only picture 10; the other pictures and their steps stay as they are)
"""
import functools
import html
import io
import re
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
WIDTH, HEIGHT, SCALE = 360, 640, 2
LIMIT = 80_000          # bytes per picture
MARK = '#d9480f'


class Quiet(SimpleHTTPRequestHandler):
    extensions_map = {**SimpleHTTPRequestHandler.extensions_map, '.js': 'text/javascript', '.webp': 'image/webp'}

    def log_message(self, *args):
        pass


def settle(page, ms=900):
    try:
        page.wait_for_load_state('networkidle', timeout=6000)
    except Exception:
        pass
    page.evaluate('document.fonts.ready')
    page.wait_for_timeout(ms)


def box(page, selector):
    """The control's box in CSS px; fails loudly when a screen no longer has the control the guide points at."""
    rect = page.evaluate("s => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return [r.x, r.y, r.width, r.height]; }", selector)
    assert rect and rect[2] > 0 and rect[3] > 0, 'guide target missing: ' + selector
    return rect


# The release number never shows in a guide picture, so a later release does not make the pictures stale:
# the Settings header's version line is hidden, and the status line loses its leading "vNNN · " (also when the app rewrites it).
NO_VERSION = """() => {
    const style = document.createElement('style');
    style.textContent = '#settingsVersion{display:none!important}';
    document.head.append(style);
    const line = document.getElementById('appearanceSummary');
    if (!line) return;
    const strip = () => { const text = line.textContent.replace(/^v\\d+ \\u00b7 /, ''); if (text !== line.textContent) line.textContent = text; };
    strip();
    new MutationObserver(strip).observe(line, {childList: true, characterData: true, subtree: true});
}"""


def steps(page, url):
    def go(route, ms=900):
        page.goto(url + route)
        page.evaluate(NO_VERSION)
        settle(page, ms)

    go('?home=1')
    yield ('Put it on your phone\u2019s home screen',
           'Open the site in Chrome. Tap the three dots at the top right of Chrome and choose \u201cAdd to Home screen\u201d. '
           'After that it opens like an app, and it works without internet.',
           330, [], [(250, 70, 345, 6)])

    go('?chapter=58s', 1500)
    yield ('Open a chapter',
           'Tap Chapters at the bottom and pick a chapter. Each chapter has three pages: Summary (the short version), '
           'Book text (the whole book chapter) and Questions. Tap the names at the top to move between them. '
           'Where a chapter has notes from Ham’s Primary Care Geriatrics 8e, the Ham’s 8e notes link under the Book text title opens them at the end of the Summary.',
           400, [box(page, '#chapterHeader .chapter-switch')], [])

    go('?chapter=58', 1500)
    target = page.evaluate("""async () => {
        const p = [...document.querySelectorAll('#copy p')].find(p => p.innerText.length > 260 && !p.closest('details'));
        document.querySelector('#readerScroll').scrollTop += p.getBoundingClientRect().top - 190;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let node = walk.nextNode();
        while (node && node.data.trim().length < 60) node = walk.nextNode();
        const at = i => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; };
        return {from: at(2), to: at(46), word: node.data.trim().split(/\\s+/)[1]};
    }""")
    page.mouse.move(*target['from']); page.mouse.down(); page.wait_for_timeout(250)
    page.mouse.move(*target['to'], steps=10); page.mouse.up(); page.wait_for_timeout(900)
    page.locator('#copy [data-marked], #copy [data-range]').first.click(); page.wait_for_timeout(900)
    marked = page.evaluate("() => { const m = [...document.querySelectorAll('#copy [data-marked], #copy [data-range]')].map(e => e.getBoundingClientRect()); const x = Math.min(...m.map(r => r.left)), y = Math.min(...m.map(r => r.top)); return [x, y, Math.max(...m.map(r => r.right)) - x, Math.max(...m.map(r => r.bottom)) - y]; }")
    yield ('Highlight what matters',
           'Press on the text, slide your finger across the words, then let go: they turn yellow. '
           'Tap a highlighted line and a row of colours and icons opens beside it: tap a colour to change it, the pencil to write a note, or the bin to remove it.',
           HEIGHT, [marked, box(page, '#highlightEditor')], [])
    word = target['word']

    go('?tab=chapters')
    page.locator('[data-search-in=notes]').click()
    page.locator('#chapterSearch').fill(word[:5]); page.wait_for_timeout(1500)
    yield ('Find your highlights again',
           'Tap Chapters at the bottom, then My notes, and type a word. Everything you highlighted with that word is listed. Tap a line to jump to it. '
           'The notebook button at the top right lists all your highlights, notes and saved places.',
           250, [box(page, '[data-search-in=notes]'), box(page, '#myNoteResults .rows li')], [])

    go('?chapter=bank&startPractice=1&source=past', 1500)
    page.locator('.mcq-options [data-option]:not([disabled])').first.click()
    page.locator('.mcq-explanation').wait_for(); page.wait_for_timeout(900)
    yield ('Practise exam questions',
           'Tap Practice at the bottom, then Question bank under More tools, and Start. Tap an answer: the right one turns green, '
           'and the explanation under it tells you why. Tap the green Next button for another question.',
           HEIGHT, [box(page, '.mcq-options'), box(page, '.mcq-docked-actions [data-mcq="next"]')], [])

    go('?practice=1')
    page.evaluate("document.querySelector('#practiceExamGroup').scrollIntoView({block: 'center'})"); page.wait_for_timeout(500)
    yield ('Sit a whole past exam',
           'Tap Practice at the bottom, then Official sittings: the Exam simulation page opens. Pick a sitting and tap Start simulation to answer the full paper against the clock, as on exam day. Your score is shown at the end.',
           560, [box(page, '#practiceExamGroup a.sim-entry')], [])

    go('?tab=chapters&chapterSort=weak', 1500)
    yield ('See what to study next',
           'Tap Chapters, then choose Weakest chapters in the Sort by box. The chapters you get wrong most often come first. Tap one to read its summary.',
           420, [box(page, '#chapterSortSelect')], [])

    go('?chapter=drugs', 1500)
    page.locator('#drugSearch').fill('Donepezil'); page.wait_for_timeout(1300)
    page.locator('summary', has_text='Donepezil').first.click(); page.wait_for_timeout(1000)
    yield ('Look up a medicine',
           'Tap Chapters, then Browse all drugs, and type the name of the medicine. You see where the book talks about it, the exam questions on it and its Israeli brand names.',
           440, [box(page, '#drugSearch')], [])

    go('?tab=settings')
    yield ('Make the text comfortable',
           'Tap Settings at the bottom. Tap a smaller or a larger A for the text size, and the sun or the moon for light or dark colours.',
           330, [box(page, '#sizeChoices'), box(page, '#themeChoices')], [])

    go('?tab=settings&panel=backup', 1200)
    # Save a backup file first (the download is discarded), so the picture shows the card once a backup exists.
    with page.expect_download():
        page.locator('#backupNotebook').click()
    go('?tab=settings&panel=backup', 1200)
    page.evaluate("document.querySelector('#sendNotebook').scrollIntoView({block: 'center'})"); page.wait_for_timeout(500)
    yield ('Keep a copy of your work',
           'Your highlights and answers are kept only on this phone. Now and then tap Settings, then Save file under Backup, and keep the file somewhere safe; '
           'Send opens the phone\u2019s share menu, to e-mail the file to yourself or put it in Drive. '
           'On a new phone, tap Restore and choose that file.',
           HEIGHT, [box(page, '#backupNotebook'), box(page, '#restoreNotebook')], [])


def webp(png, crop_height):
    full = Image.open(io.BytesIO(png)).convert('RGB').crop((0, 0, WIDTH * SCALE, crop_height * SCALE))
    # Sharpest first: twice the display width, then 1.5 times, then the display width itself for a text-heavy screen.
    for width in (WIDTH * 2, WIDTH * 3 // 2, WIDTH):
        image = full if width == full.width else full.resize((width, round(full.height * width / full.width)), Image.LANCZOS)
        for quality in (70, 58, 46):
            data = io.BytesIO()
            image.save(data, 'WEBP', quality=quality, method=6)
            if data.tell() <= LIMIT:
                return data.getvalue(), image.size
    raise SystemExit('a guide picture stays over %d bytes even at low quality' % LIMIT)


def overlay(height, boxes, arrows):
    """Marks in a 0-100 by 0-(100*height/width) box, so they sit on the same spot at any display size."""
    unit = 100 / WIDTH
    parts = ['<svg viewBox="0 0 100 %.2f" aria-hidden="true">' % (height * unit)]
    for x, y, w, h in boxes:
        assert y + h / 2 < height, 'a guide mark lies below its picture; make the picture taller or scroll the control up'
        pad = 4
        x, y, w, h = max(1.5, x - pad), max(1.5, y - pad), min(w + 2 * pad, WIDTH - 3), h + 2 * pad
        y, h = min(y, height - 3), min(h, height - max(1.5, y) - 1.5)
        parts.append('<rect x="%.2f" y="%.2f" width="%.2f" height="%.2f" rx="%.2f"/>' % (x * unit, y * unit, w * unit, h * unit, min(h / 2, 14) * unit))
    for x1, y1, x2, y2 in arrows:
        parts.append('<path d="M%.2f %.2f L%.2f %.2f" marker-end="url(#tip)"/>' % (x1 * unit, y1 * unit, x2 * unit, y2 * unit))
    return ''.join(parts) + '</svg>'


PAGE = '''<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>How to use this site \u2014 Hazzard Reader</title>
<link rel="icon" href="icons/hazzard-192.png">
<style>
:root{color-scheme:light dark;--page:#f7f6f1;--surface:#fffefa;--ink:#1b3029;--muted:#50625b;--accent:#205b45;--rule:#ced9cf}
@media(prefers-color-scheme:dark){:root{--page:#15231e;--surface:#1c2d26;--ink:#f0f4ef;--muted:#b9cbbf;--accent:#a5d7b7;--rule:#44594a}}
@font-face{font-family:"Source Sans 3";font-weight:400;font-display:swap;src:url(fonts/source-sans-3-latin-400-normal.woff2) format("woff2")}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:400 15px/1.65 "Source Sans 3",system-ui,-apple-system,"Segoe UI",sans-serif}
header{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:6px;min-height:40px;padding:2px 4px;background:var(--surface);border-bottom:1px solid var(--rule)}
header a{display:inline-flex;align-items:center;justify-content:center;width:38px;height:36px;color:var(--accent);font:650 18px/1 system-ui,sans-serif;text-decoration:none}
header h1{margin:0;font:700 15px/1.2 system-ui,sans-serif}
main{max-width:420px;margin:0 auto;padding:12px 16px 40px}
main>p{margin:0 0 16px;color:var(--muted)}
section{margin:0 0 26px}
h2{margin:0 0 6px;font:700 15px/1.3 system-ui,sans-serif}
figure{position:relative;margin:0 0 8px;border:1px solid var(--rule);border-radius:10px;overflow:hidden;background:var(--surface)}
img{display:block;width:100%;height:auto}
svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;fill:none;stroke:%(mark)s;stroke-width:3px;stroke-linecap:round}
svg *{vector-effect:non-scaling-stroke}
section p{margin:0}
</style></head><body>
<svg width="0" height="0" style="position:absolute"><defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="%(mark)s" stroke="none"/></marker></defs></svg>
<header><a href="./?home=1" aria-label="Back to Home">\u2039</a><h1>How to use this site</h1></header>
<main>
<p>Ten short steps. The orange marks show where to tap.</p>
%(steps)s</main></body></html>
'''


def main():
    only = {int(n) for n in sys.argv[1:]}          # picture numbers to retake; none given: all of them
    kept = (ROOT / 'guide.html').read_text(encoding='utf-8') if only else ''
    out = ROOT / 'guide'
    out.mkdir(exist_ok=True)
    for old in ([] if only else out.glob('*.webp')):
        old.unlink()
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    server.daemon_threads = True
    Thread(target=server.serve_forever, daemon=True).start()
    url = 'http://127.0.0.1:%d/' % server.server_port
    sections, total = [], 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, headless=True)
        ctx = browser.new_context(viewport={'width': WIDTH, 'height': HEIGHT}, device_scale_factor=SCALE, color_scheme='light', service_workers='block')
        page = ctx.new_page()
        for number, (title, text, height, boxes, arrows) in enumerate(steps(page, url), 1):
            name = 'guide/%02d.webp' % number
            if only and number not in only:
                sections.append(re.search(r'<section><h2>%d\. .*?</section>\n' % number, kept, re.S).group(0))
                total += (ROOT / name).stat().st_size
                continue
            data, (w, h) = webp(page.screenshot(), height)
            (ROOT / name).write_bytes(data)
            total += len(data)
            alt = 'Screenshot for step %d, %s; the orange marks show where to tap.' % (number, title)
            sections.append('<section><h2>%d. %s</h2><figure><img src="%s" alt="%s" width="%d" height="%d" loading="lazy" decoding="async">%s</figure><p>%s</p></section>\n'
                            % (number, html.escape(title), name, html.escape(alt), w, h, overlay(height, boxes, arrows), html.escape(text)))
            print('%s %6d bytes  %s' % (name, len(data), title))
        browser.close()
    server.shutdown()
    page_html = PAGE.replace('%(mark)s', MARK).replace('%(steps)s', ''.join(sections))
    (ROOT / 'guide.html').write_text(page_html, encoding='utf-8', newline='\n')
    total += len(page_html.encode('utf-8'))
    print('guide.html %d bytes; guide total %d bytes in %d pictures' % (len(page_html.encode('utf-8')), total, len(sections)))
    assert total < 400_000, 'the guide is over 400 KB'


if __name__ == '__main__':
    main()
