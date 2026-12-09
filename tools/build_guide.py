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
    const homeRelease = document.getElementById('whatsNewButton');
    if (homeRelease) {
        const stripVersion = () => {
            const text = homeRelease.textContent.replace(/\\s*·\\s*v\\d+$/, '');
            if (text !== homeRelease.textContent) homeRelease.textContent = text;
        };
        stripVersion();
        new MutationObserver(stripVersion).observe(homeRelease, {childList: true, subtree: true});
    }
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
    guide_link = '#desk a[href="guide.html"]'
    page.locator(guide_link).scroll_into_view_if_needed()
    guide = box(page, guide_link)
    top = max(0, int(guide[1]) - 12)
    yield ('Keep the reader handy',
           'In Chrome, open the browser menu and choose Add to Home screen. You can reopen this guide from Home.',
           (top, min(int(guide[3] + 70), HEIGHT - top)), [guide], [])

    # Show the returning-reader Home with an answer from the public bank.
    go('?chapter=bank&q=mcq-3bde7ff46a9992e97fc59c24')
    page.locator('.mcq-options [data-option="0"]').click()
    page.locator('.mcq-result').wait_for()
    go('?practice=1')
    page.locator('[data-review-link]').scroll_into_view_if_needed()
    today = box(page, '[data-review-link]')
    yield ('Today',
           'Tap Today in Practice to see your daily review and new questions, then continue with the flashcards and memory hook for the day.',
           min(HEIGHT, max(360, int(today[1] + today[3] + 24))), [today], [])

    go('?chapter=50s', 1500)
    yield ('Read a chapter',
           'Open a chapter for Revision. Tap Summary for more detail, Book for the original text or Questions to practise.',
           440, [box(page, '#chapterHeader .chapter-switch')], [])

    go('?chapter=50', 1500)
    target = page.evaluate(r"""async () => {
        const passages = [...document.querySelectorAll('#copy p')].filter(p =>
            p.innerText.length > 260 &&
            !p.closest('details') &&
            !/\$|United States|U\.S\.|American|Medicare|Medicaid/i.test(p.innerText)
        );
        const p = passages[4] || passages[0];
        document.querySelector('#readerScroll').scrollTop += p.getBoundingClientRect().top - 510;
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
    editor = box(page, '#highlightEditor')
    top = max(0, int(min(marked[1], editor[1])) - 28)
    bottom = min(HEIGHT, int(max(marked[1]+marked[3], editor[1]+editor[3])) + 30)
    yield ('Highlight a passage',
           'Press a word, drag across the passage and lift your finger. Tap the highlight for Colours, Note or Remove; Colours also holds numbering.',
           (top, bottom - top), [marked, editor], [])

    go('?tab=notebook', 1200)
    page.locator('#notebookSearch').wait_for(state='visible')
    passage = page.locator('#notebookChapterList .nb-chapter-summary').first
    saved_open = page.locator('#notebookChapterList .nb-open:visible').first
    if not saved_open.is_visible():
        passage.click()
    saved_open.wait_for()
    rect = saved_open.bounding_box()
    mark = [rect[k] for k in ('x', 'y', 'width', 'height')]
    yield ('Find a saved passage',
           'Open Notebook from the header. Tap a saved excerpt to read it in place, or choose Open to return to the chapter.',
           min(HEIGHT, round(mark[1] + mark[3] + 16)), [box(page, '#notebookSearch'), mark], [])

    go('?chapter=bank&q=mcq-834756aabc08598d8f45a7f5', 1500)
    page.locator('.mcq-options [data-option="0"]').click()
    page.locator('.mcq-explanation').wait_for()
    settle(page, 300)
    result = page.locator('.mcq-result').first
    result.evaluate("element => element.scrollIntoView({block: 'center'})")
    result_box = box(page, '.mcq-result')
    top = max(0, int(result_box[1]) - 64)
    bottom = min(HEIGHT, int(result_box[1] + result_box[3]) + 180)
    yield ('Check an answer',
           'Choose an answer in Questions. The result identifies the correct choice. Scroll down for the key point and the option explanations.',
           (top, bottom - top), [result_box], [])

    go('?chapter=mock&n=builder', 1500)
    pools = page.locator('.test-pool-row')
    pools.first.wait_for()
    yield ('Choose questions',
           'In Create a test, choose Saved questions for saved or unsure questions, Missed to try errors again, or a chapter or topic.',
           550, [box(page, '[data-mock-status="review"]')], [])

    go('?chapter=58s&focus=revision', 1500)
    first_numbers = '#study-key-numbers > summary'
    page.locator(first_numbers).first.wait_for()
    page.locator(first_numbers).first.evaluate("e=>e.scrollIntoView({block:'center'})")
    settle(page, 300)
    yield ('Review key numbers',
           'Revision opens with Key numbers and Memory hooks expanded when available. Tap a heading to collapse it.',
           HEIGHT, [box(page, first_numbers)], [])

    go('?practice=1', 1200)
    create_test = box(page, '[data-pane="practice"] a[href*="chapter=mock"][href*="&n="]')
    past_exam = box(page, '[data-pane="practice"] a[href*="simulation=1"]')
    top = max(0, int(min(create_test[1], past_exam[1])) - 200)
    bottom = min(HEIGHT, int(max(create_test[1]+create_test[3], past_exam[1]+past_exam[3])) + 30)
    yield ('Create a test or sit a past exam',
           'In Practice, choose Create a test to select topics, length and mode. In Past exams, choose a sitting and check its details before tapping Start exam.',
           (top, bottom - top), [create_test, past_exam], [])

    go('?chapter=drugs&via=practice', 1500)
    page.locator('#drugSearch').fill('Donepezil'); page.wait_for_timeout(1300)
    page.locator('summary', has_text='Donepezil').first.click(); page.wait_for_timeout(1000)
    yield ('Look up a medicine',
           'Open Medicines in Practice. Search for a medicine or choose Jump to letter. Expand a medicine for Israeli brands, book passages and linked questions.',
           500, [box(page, '#drugSearch')], [])

    go('?tab=settings', 1200)
    theme = box(page, '#themeChoices')
    yield ('Adjust the display',
           'In Settings, choose your text size, font and colour theme. Tap Update when a new version is ready.',
           round(theme[1] + theme[3] + 12),
           [box(page, '#sizeChoices'), box(page, '#fontChoices'), theme], [])

    go('?tab=settings&panel=backup', 1200)
    with page.expect_download():
        page.locator('#backupNotebook').click()
    go('?tab=settings&panel=backup', 1200)
    page.locator('#backupNotebook').scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    save_button = box(page, '#backupNotebook')
    restore_button = box(page, '#restoreNotebook')
    top = max(0, int(min(save_button[1], restore_button[1])) - 65)
    bottom = min(HEIGHT, int(max(save_button[1]+save_button[3], restore_button[1]+restore_button[3])) + 8)
    yield ('Back up your progress',
           'Tap Save file to keep a copy of your progress. On a new phone, open Backup in Settings, tap Restore and choose that file.',
           (top, bottom-top), [save_button, restore_button], [])


def webp(png, crop_height, top=0):
    full = Image.open(io.BytesIO(png)).convert('RGB').crop((0, top * SCALE, WIDTH * SCALE, (top + crop_height) * SCALE))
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
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Reader guide \u2014 Hazzard Reader</title>
<link rel="icon" href="icons/hazzard-192.png">
<link rel="preload" href="fonts/noto-sans-latin-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="fonts/noto-sans-hebrew-hebrew-400.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="css/reader-fonts.css">
<style>
*{box-sizing:border-box}
body{margin:0;background:var(--page);color:var(--ink);font:400 var(--type-body)/1.55 var(--ui)}
main{max-width:500px;margin:0 auto;padding:18px 16px calc(3.75rem + env(safe-area-inset-bottom))}
main>p{margin:0 0 18px;color:var(--muted);font-size:var(--type-control)}
section{margin:0 0 28px}
h2{margin:0 0 8px;font:600 var(--type-heading)/1.3 var(--ui)}
figure{position:relative;margin:0 0 8px;border:1px solid var(--rule);border-radius:10px;overflow:hidden;background:var(--surface)}
img{display:block;width:100%;height:auto}
:root[data-theme=dark] figure img{filter:brightness(.81)}
figure svg{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;fill:none;stroke:%(mark)s;stroke-width:3px;stroke-linecap:round}
figure svg *{vector-effect:non-scaling-stroke}
 section p{margin:0}
 .guide-contents {margin-block-end:24px}
 .guide-contents ol {padding-inline-start:1.55em;margin:4px 0}
 .guide-contents a {display:inline-flex;min-height:36px;align-items:center}
 section[id] {scroll-margin-block-start:60px}
</style>
<link rel="stylesheet" href="css/reader-theme.css">
<link rel="stylesheet" href="css/reader-chrome.css">
<script src="js/standalone-display.js"></script>
</head><body class="reader-standalone">
<svg width="0" height="0" style="position:absolute"><defs><marker id="tip" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0 0 10 5 0 10z" fill="%(mark)s" stroke="none"/></marker></defs></svg>
<header id="chapterHeader"><a id="navBack" href="./?home=1" aria-label="Back to Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg></a><div class="nav-page-title"><h1>Reader guide</h1></div></header>
<main>
<p>The orange outlines show where to tap.</p>
%(contents)s%(steps)s</main>
<div id="bottomSlot"><nav id="appTabs" aria-label="Main navigation">
<a href="./?home=1" aria-current="page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7M5 9v12h14V9M10 21v-7h4v7"/></svg><span>Home</span></a>
<a href="./?tab=chapters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3zM12 6v15"/></svg><span>Chapters</span></a>
<a href="./?practice=1"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 9 2 2 5-5M8 16h8"/></svg><span>Practice</span></a>
<a href="./?tab=settings"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="m9 3 1-2h4l1 2 2 1 2-.3 2 3-1.1 1.8.1 2.2 1.5 1.6-1 3.5-2.2.5-1.6 1.6-.5 2.1-3.5 1-1.7-1.4-2.2-.1L6.9 21l-3-2 .3-2-1.1-2L1 14v-4l2-1 1-2-.3-2 3-2L9 4z"/></svg><span>Settings</span></a>
</nav></div>
</body></html>
'''


def main():
    only = {int(n) for n in sys.argv[1:]}          # picture numbers to retake; none given: all of them
    kept = (ROOT / 'guide.html').read_text(encoding='utf-8') if only else ''
    out = ROOT / 'guide'
    out.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    server.daemon_threads = True
    Thread(target=server.serve_forever, daemon=True).start()
    url = 'http://127.0.0.1:%d/' % server.server_port
    sections, contents, total = [], [], 0
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, headless=True)
        ctx = browser.new_context(viewport={'width': WIDTH, 'height': HEIGHT}, device_scale_factor=SCALE, color_scheme='light', service_workers='block')
        page = ctx.new_page()
        for number, (title, text, height, boxes, arrows) in enumerate(steps(page, url), 1):
            name = 'guide/%02d.webp' % number
            anchor = 'step-%d' % number
            contents.append('<li><a href="#%s">%s</a></li>' % (anchor, html.escape(title)))
            if only and number not in only:
                section = re.search(r'<section(?: id="step-\d+")?><h2>%d\. .*?</section>\n' % number, kept, re.S).group(0)
                sections.append(re.sub(r'^<section[^>]*>', '<section id="%s">' % anchor, section))
                total += (ROOT / name).stat().st_size
                continue
            top = 0
            if isinstance(height, tuple):
                top, height = height
                boxes = [(x, y-top, w, h) for x, y, w, h in boxes]
            data, (w, h) = webp(page.screenshot(), height, top)
            (ROOT / name).write_bytes(data)
            total += len(data)
            alt = 'Screenshot for step %d, %s; the orange marks show where to tap.' % (number, title)
            sections.append('<section id="%s"><h2>%d. %s</h2><figure><img src="%s" alt="%s" width="%d" height="%d" loading="lazy" decoding="async">%s</figure><p>%s</p></section>\n'
                            % (anchor, number, html.escape(title), name, html.escape(alt), w, h, overlay(height, boxes, arrows), html.escape(text)))
            print('%s %6d bytes  %s' % (name, len(data), title))
        browser.close()
    server.shutdown()
    navigation = '<nav class="guide-contents" aria-label="Guide contents"><h2>Contents</h2><ol>' + ''.join(contents) + '</ol></nav>\n'
    page_html = PAGE.replace('%(mark)s', MARK).replace('%(contents)s', navigation).replace('%(steps)s', ''.join(sections))
    (ROOT / 'guide.html').write_text(page_html, encoding='utf-8', newline='\n')
    total += len(page_html.encode('utf-8'))
    print('guide.html %d bytes; guide total %d bytes in %d pictures' % (len(page_html.encode('utf-8')), total, len(sections)))
    assert total < 400_000, 'the guide is over 400 KB'


if __name__ == '__main__':
    main()
