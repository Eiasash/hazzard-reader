"""Build the first-user picture guide: guide.html and guide/NN.webp.

Each step is a real screenshot of this checkout at 412 px (light theme, an empty profile, so nothing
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
WIDTH, HEIGHT, SCALE = 412, 760, 2
LIMIT = 30_000          # bytes per picture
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

    # Start with a clean profile and mark guideOpened so Home shows the footer Guide link, not the first-run card.
    go('?home=1')
    page.evaluate("() => localStorage.setItem('stage-a-display-v4', JSON.stringify({guideOpened: true}))")
    go('?home=1')
    assert page.evaluate("() => Boolean(document.getElementById('homeGuide')?.closest('.home-foot'))"), 'Guide link should sit in .home-foot'
    yield ('Put it on your phone\u2019s home screen',
           'Open the site in Chrome. Tap the three dots at the top right of Chrome and choose \u201cAdd to Home screen\u201d. '
           'After that it opens like an app, and it works without internet. '
           'The Guide link at the bottom of Home reopens this guide anytime.',
           430, [], [(346, 16, 409, 2)])

    yield ('Start today',
           'Tap Start today on Home each day to run your due review questions followed by 10 new past-paper questions '
           'from the chapters tested most on recent exams.',
           430, [box(page, '#homeStartToday')], [])

    go('?chapter=50s', 1500)
    yield ('Open a chapter',
           'Tap Chapters at the bottom and pick a chapter. Each chapter has three pages: Summary (the short version), '
           'Book text (the whole book chapter) and Questions. Tap the names at the top to move between them.',
           440, [box(page, '#chapterHeader .chapter-switch')], [])

    go('?chapter=50', 1500)
    target = page.evaluate(r"""async () => {
        const p = [...document.querySelectorAll('#copy p')].find(p =>
            p.innerText.length > 260 &&
            !p.closest('details') &&
            !/\$|United States|U\.S\.|American|Medicare|Medicaid/i.test(p.innerText)
        );
        document.querySelector('#readerScroll').scrollTop += p.getBoundingClientRect().top - 190;
        await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
        const walk = document.createTreeWalker(p, NodeFilter.SHOW_TEXT); let node = walk.nextNode();
        while (node && node.data.trim().length < 60) node = walk.nextNode();
        const at = i => { const r = document.createRange(); r.setStart(node, i); r.setEnd(node, i + 1); const b = r.getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; };
        return {from: at(2), to: at(46), word: node.data.trim().split(/\s+/)[1]};
    }""")
    page.mouse.move(*target['from']); page.mouse.down(); page.wait_for_timeout(250)
    page.mouse.move(*target['to'], steps=10); page.mouse.up(); page.wait_for_timeout(900)
    page.locator('#copy [data-marked], #copy [data-range]').first.click(); page.wait_for_timeout(900)
    marked = page.evaluate("() => { const m = [...document.querySelectorAll('#copy [data-marked], #copy [data-range]')].map(e => e.getBoundingClientRect()); const x = Math.min(...m.map(r => r.left)), y = Math.min(...m.map(r => r.top)); return [x, y, Math.max(...m.map(r => r.right)) - x, Math.max(...m.map(r => r.bottom)) - y]; }")
    yield ('Highlight what matters',
           'Press on the text, slide your finger across the words, then let go: they turn yellow. '
           'Tap a highlighted line and a row of colours and icons opens beside it: tap a colour to change it, the pencil to write a note, or the bin to remove it.',
           440, [marked, box(page, '#highlightEditor')], [])

    go('?tab=notebook', 1200)
    assert page.locator('#notebookByChapterHeading').is_visible(), 'By chapter heading should be visible in Notebook'
    yield ('Use your Notebook',
           'Tap the Notebook icon at the top right to see all your highlights, notes, saved places and saved questions grouped by chapter. '
           'Type in the search box to filter them, or tap any item to jump straight back to it.',
           430, [box(page, '#notebookSearch'), box(page, '.nb-chapter')], [])

    go('?chapter=bank&startPractice=1&source=past', 1500)
    page.locator('.mcq-options [data-option]:not([disabled])').first.click()
    page.locator('.mcq-explanation').wait_for(); page.wait_for_timeout(900)
    yield ('Practise exam questions',
           'Tap Practice at the bottom, then Question bank under More tools, and Start. Tap an answer: the right one turns green, '
           'and the explanation under it tells you why. Questions linked to a common exam trap also show \u201cWhy this trips you\u201d at the end of the explanation. '
           'Tap the green Next button for another question.',
           HEIGHT, [box(page, '.mcq-options'), box(page, '.mcq-docked-actions [data-mcq="next"]')], [])

    go('?chapter=bank&concepts=1', 1500)
    page.locator('.weak-card-open').first.wait_for()
    yield ('Weak concepts',
           'Open Practice, then More tools, then Weak concepts to read one-screen cards explaining tricky distinctions. '
           'Tap Redo these questions on any card to practise its questions right away.',
           480, [box(page, '.weak-card-open'), box(page, '.weak-card-redo')], [])

    go('?panel=cram', 1800)
    page.locator('#cramNumbers .cram-card').first.wait_for()
    yield ('Last-week cram',
           'Open Practice, then More tools, then Last-week cram for a compact review of missed official questions, your error log, '
           'and key numbers by chapter before the exam.',
           480, [box(page, '#cramNumbers .cram-card')], [])

    go('?practice=1', 1200)
    page.evaluate("document.querySelector('#practiceExamGroup').scrollIntoView({block: 'center'})"); page.wait_for_timeout(500)
    yield ('Sit a whole past exam',
           'Tap Practice at the bottom, then Official sittings: the Exam simulation page opens. Pick a sitting and tap Start simulation to answer the full paper against the clock, as on exam day. Your score is shown at the end.',
           560, [box(page, '#practiceExamGroup a.sim-entry')], [])

    go('?chapter=drugs', 1500)
    page.locator('#drugSearch').fill('Donepezil'); page.wait_for_timeout(1300)
    page.locator('summary', has_text='Donepezil').first.click(); page.wait_for_timeout(1000)
    yield ('Look up a medicine & weakest chapters',
           'Tap Chapters, then Browse all drugs, and type the name of the medicine to see where the book discusses it, exam questions on it, and its Israeli brand names. '
           'On the Chapters page you can also sort by Weakest chapters to see what to study next.',
           460, [box(page, '#drugSearch')], [])

    go('?tab=settings', 1200)
    page.evaluate("() => { const b = document.getElementById('readerUpdateButton'); if (b) { b.textContent = 'Update ready - tap to reload'; b.hidden = false; } }")
    yield ('Text size, colours, and updates',
           'Tap Settings at the bottom to change text size and switch between light and dark colours. '
           'When a new release is ready, the Update ready - tap to reload button appears so you can update in one tap without losing your saved work.',
           HEIGHT, [box(page, '#sizeChoices'), box(page, '#themeChoices'), box(page, '#readerUpdateButton')], [])
    page.evaluate("() => { const b = document.getElementById('readerUpdateButton'); if (b) b.hidden = true; }")

    go('?tab=settings&panel=backup', 1500)
    # Save a backup file first (the download is discarded), so the picture shows the card once a backup exists.
    with page.expect_download():
        page.locator('#backupNotebook').click()
    go('?tab=settings&panel=backup', 1500)
    page.wait_for_function("() => document.getElementById('appearanceSummary')?.textContent.includes('Offline ready')", timeout=30000)
    page.evaluate("document.querySelector('#appearanceSummary').scrollIntoView({block: 'center'})"); page.wait_for_timeout(500)
    yield ('Offline ready & backup',
           'Once the status line says Offline ready, the whole book and question bank work without internet. '
           'Your highlights and answers are kept only on this phone, so tap Save file or Send under Backup now and then to keep a safe copy. '
           'On a new phone, tap Restore and choose that file.',
           250, [box(page, '#backupNotebook'), box(page, '#restoreNotebook'), box(page, '#appearanceSummary')], [])


def webp(png, crop_height):
    full = Image.open(io.BytesIO(png)).convert('RGB').crop((0, 0, WIDTH * SCALE, crop_height * SCALE))
    # Sharpest first: twice the display width, then 1.5 times, then the display width itself for a text-heavy screen.
    for width in (WIDTH * 2, WIDTH * 3 // 2, WIDTH):
        image = full if width == full.width else full.resize((width, round(full.height * width / full.width)), Image.LANCZOS)
        for quality in (70, 58, 46, 36):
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
@media(prefers-color-scheme:dark){:root{--page:#121212;--surface:#1d1d1d;--ink:#f5f5f5;--muted:#d6ddd8;--accent:#a9d6ff;--rule:#777d80}main>p{font-weight:500}header a[href]{text-decoration:underline}}
@font-face{font-family:"Source Sans 3";font-weight:400;font-display:swap;src:url(fonts/source-sans-3-latin-400-normal.woff2) format("woff2")}
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:400 15px/1.65 "Source Sans 3",system-ui,-apple-system,"Segoe UI",sans-serif}
header{position:sticky;top:0;z-index:1;display:flex;align-items:center;gap:6px;min-height:40px;padding:2px 4px;background:var(--surface);border-bottom:1px solid var(--rule)}
header a{display:inline-flex;align-items:center;justify-content:center;width:38px;height:36px;color:var(--accent);font:650 18px/1 system-ui,sans-serif;text-decoration:none}
header h1{margin:0;font:700 15px/1.2 system-ui,sans-serif}
main{max-width:440px;margin:0 auto;padding:12px 16px calc(3.75rem + env(safe-area-inset-bottom))}
main>p{margin:0 0 16px;color:var(--muted)}
section{margin:0 0 26px}
h2{margin:0 0 6px;font:700 15px/1.3 system-ui,sans-serif}
figure{position:relative;margin:0 0 8px;border:1px solid var(--rule);border-radius:10px;overflow:hidden;background:var(--surface)}
img{display:block;width:100%;height:auto}
figure svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;fill:none;stroke:%(mark)s;stroke-width:3px;stroke-linecap:round}
figure svg *{vector-effect:non-scaling-stroke}
section p{margin:0}
.reader-links{position:fixed;inset-inline:0;bottom:0;z-index:3;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));padding:0 max(0px,calc((100vw - 680px)/2)) env(safe-area-inset-bottom);background:var(--surface);border-top:1px solid var(--rule)}
.reader-links a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-width:0;height:2.75rem;color:var(--accent);font:500 max(13px,.8125rem)/1.1 system-ui,sans-serif;text-decoration:none}
.reader-links a:is(:focus-visible,:hover){text-decoration:underline;text-underline-offset:.15em}
.reader-links svg{width:16px;height:16px;fill:none;stroke:currentColor;stroke-width:1.6;stroke-linecap:round;stroke-linejoin:round}
@media(prefers-color-scheme:dark){.reader-links a{text-decoration:underline;text-underline-offset:.15em}}
</style></head><body>
<svg width="0" height="0" style="position:absolute"><defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="%(mark)s" stroke="none"/></marker></defs></svg>
<header><a href="./?home=1" aria-label="Back to Home">\u2039</a><h1>How to use this site</h1></header>
<main>
<p>Twelve short steps. The orange marks show where to tap.</p>
%(steps)s</main>
<nav class="reader-links" aria-label="Main navigation">
<a href="./?home=1"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7M5 9v12h14V9M10 21v-7h4v7"/></svg><span>Home</span></a>
<a href="./?tab=chapters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3zM12 6v15"/></svg><span>Chapters</span></a>
<a href="./?practice=1"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 9 2 2 5-5M8 16h8"/></svg><span>Practice</span></a>
<a href="./?tab=settings"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="m9 3 1-2h4l1 2 2 1 2-.3 2 3-1.1 1.8.1 2.2 1.5 1.6-1 3.5-2.2.5-1.6 1.6-.5 2.1-3.5 1-1.7-1.4-2.2-.1L6.9 21l-3-2 .3-2-1.1-2L1 14v-4l2-1 1-2-.3-2 3-2L9 4z"/></svg><span>Settings</span></a>
</nav>
</body></html>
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
        ctx = browser.new_context(viewport={'width': WIDTH, 'height': HEIGHT}, device_scale_factor=SCALE, color_scheme='light', service_workers='allow')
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
