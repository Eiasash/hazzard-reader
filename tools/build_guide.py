"""Build the first-user picture guide: guide.html and guide/NN.webp.

Each step is a real screenshot of this checkout at 360 px (his phone) in both themes, in an empty
browser profile (never a backup or personal data), with the control outlined in the screenshot.
Run after a release changes a screen the guide shows (step numbers rebuild only those steps),
then run tools/generate_asset_list.py:

    python tools/build_guide.py
    python tools/build_guide.py 6 9
"""
import argparse
import functools
import html
import io
import re
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

from PIL import Image, ImageDraw, ImageOps
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CHROME = 'C:/Program Files/Google/Chrome/Application/chrome.exe'
WIDTH, HEIGHT, SCALE = 360, 644, 2  # his phone
LIMIT = 35_000          # bytes per picture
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
    return page.locator(selector).first


def metrics(page, targets):
    for target in targets:
        target.scroll_into_view_if_needed()
    page.evaluate("async () => { await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); }")
    boxes = []
    for target in targets:
        bounds = target.bounding_box()
        assert bounds and bounds['width'] > 0 and bounds['height'] > 0, f'guide target missing: {target}'
        boxes.append(tuple(bounds[key] for key in ('x', 'y', 'width', 'height')))
    return boxes


def steps(page, url):
    def go(route, ms=900):
        page.goto(url + route)
        settle(page, ms)

    go('?home=1')
    guide_link = '#desk a[href="guide.html"]'
    page.locator(guide_link).scroll_into_view_if_needed()
    guide = box(page, guide_link)
    yield ('Reopen this guide',
           'Tap How to use this site on Home. To keep the reader on your Android home screen, open Chrome’s menu and choose Add to Home screen.',
           120, [guide], [])

    go('?practice=1')
    page.locator('[data-pane=practice] [data-review-link]').scroll_into_view_if_needed()
    today = box(page, '[data-pane=practice] [data-review-link]')
    create_test = box(page, '[data-pane="practice"] a[href*="chapter=mock"][href*="&n="]')
    questions = box(page, '[data-pane="practice"] .practice-pools a[href*="kind=practice"]')
    yield ('Today',
           'Tap Today on Home or in Practice. Stop after a few questions and come back when you have time. At the end, choose Next questions for new ones, Review mistakes for this set, or Flashcards.',
           530, [today, questions, create_test], None)
    go('?chapter=bank&review=1&today=1')
    for _ in range(50):
        page.locator('.today-complete h2,.mcq-stem').first.wait_for()
        if page.locator('.today-complete h2').is_visible():
            break
        if not page.locator('.mcq-result').is_visible():
            page.locator('.mcq-option:enabled').first.click()
        page.locator('[data-mcq="next"]:visible').last.click()
    complete=page.locator('.today-complete')
    complete.wait_for()
    yield (None, 'After the questions, Home and Practice show the day’s result. You can start Today again and keep your saved answers.', 380,
           [box(page,'.today-complete h2'), box(page,'[data-mcq=today-reset]')], [])
    go('?tab=flashcards&order=due&daily=1')
    page.locator('#flashcardReveal:visible,#flashcardCompletion:visible').first.wait_for()
    for _ in range(16):
        if page.locator('#flashcardCompletion').is_visible():
            break
        card=page.locator('#flashcardArticle').get_attribute('data-card-id')
        reveal=page.locator('#flashcardReveal')
        if reveal.get_attribute('aria-expanded')!='true':
            reveal.click()
        page.locator('[data-flash-grade="know"]:enabled').click()
        page.wait_for_function("""id => !document.querySelector('#flashcardCompletion').hidden ||
            document.querySelector('#flashcardArticle').dataset.cardId !== id""",arg=card)
    finish=page.get_by_role('button', name='Finish today')
    if finish.is_visible():
        finish.click()
    page.locator('.today-complete .mcq-score-value').wait_for()
    yield (None, 'Finish today returns to the day’s finish screen: your score, the questions you missed and what is left to do.', 420,
           [box(page,'.today-complete h2'), box(page,'.today-complete .mcq-score-value')], [])

    go('?chapter=50s', 1500)
    yield ('Read a chapter',
           'Open a chapter for Revision. Tap Summary for more detail, Book for the original text or Questions to practice.',
           440, [box(page, '#chapterHeader .chapter-switch')], [])
    go('?chapter=59s&focus=revision')
    yield (None, 'Key numbers in Revision', 560, [box(page, '#study-key-numbers > summary')], [])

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
    marked = box(page,'#copy :is([data-marked],[data-range]):visible')
    editor = box(page, '#highlightEditor')
    yield ('Highlight a passage',
           'Press a word, drag across the passage and lift your finger. Tap the highlight for Note or Remove, or tap More for colours, numbering and Flashcard.',
           420, [marked, editor], [])

    go('?tab=notebook', 1200)
    page.locator('#notebookSearch').wait_for(state='visible')
    for group in page.locator('#notebookChapterList>details[open]>summary').all():
        group.click()
    chapter=page.locator('#notebookChapterList .nb-chapter-summary').first
    chapter.click()
    page.locator('#notebookChapterList .nb-highlight a.nb-quote').first.wait_for()
    mark=box(page,'#notebookChapterList .nb-highlight a.nb-quote')
    yield ('Find a saved passage',
           'Open Notebook from the header. Open a chapter, then its Book, Summary, Revision, Tables or Questions group, or use Search notebook. Tap a highlight to open it in the book, summary or answer explanation.',
           420, [box(page, '#notebookSearch'), mark], [])

    go('?chapter=bank&q=mcq-834756aabc08598d8f45a7f5', 1500)
    if not page.locator('.mcq-result').is_visible():
        page.locator('.mcq-options [data-option="0"]').click()
    page.locator('.mcq-explanation').wait_for()
    settle(page, 300)
    result = page.locator('.mcq-result').first
    result.evaluate("element => element.scrollIntoView({block: 'center'})")
    result_box = box(page, '.mcq-result')
    yield ('Check an answer',
           'Tap the crossed-circle icon to cross out or restore an option. Choose an answer, then scroll down for the explanation and teaching figures. Open a link under Sources and tap Back to return to that line. Back goes to the previous question in a set, or to the list you opened the question from. Try again clears an answered question so you can answer it again.',
           420, [result_box], [])

    save = page.locator('[data-review-later]').first
    if save.get_attribute('aria-pressed') != 'true':
        save.click()
    go('?tab=notebook')
    saved = page.get_by_role('link', name='Saved questions', exact=True)
    saved.wait_for()
    yield ('Find saved questions',
           'Tap Save on a question. Open Saved questions from Notebook. Tap the same Save button on the question to remove it.',
           330, [saved], [])
    go('?chapter=bank#saved')
    practice_saved = page.locator('[data-mcq=practice-saved]')
    practice_saved.wait_for()
    yield (None, 'Practice from Saved questions',
           420, [practice_saved], [])

    go('?chapter=58s&focus=revision', 1500)
    first_numbers = '#study-key-numbers > summary'
    page.locator(first_numbers).first.wait_for()
    page.locator(first_numbers).first.evaluate("e=>e.scrollIntoView({block:'center'})")
    settle(page, 300)
    key_controls='#study-key-numbers .reading-table-frame'
    page.locator(key_controls).first.scroll_into_view_if_needed()
    yield ('Review key numbers',
           'Tables start closed. Tap a title to see the rows here, Full screen to enlarge the table, or the bookmark to save it in Notebook.',
           HEIGHT, [box(page, key_controls)], [])

    yield ('Create a test or sit a past exam',
           'Open Questions to filter by source, topic or sitting, then tap Start questions at the bottom. Every list ends on a finish screen with your score. In Create a test, choose how many questions you have time for. Submit to record your score. A retry gives you a timed set of the questions you missed or skipped. Use Full past papers for an official sitting.',
           0, [], 2)
    go('?chapter=mock&simulation=1')
    page.locator('[data-exam-sitting]').first.click()
    yield (None,'Confirm the sitting, track and duration',HEIGHT,[box(page,'.exam-start-card [type="submit"]')],[])

    go('?chapter=bank&browse=1')
    page.locator('.directory-topic-line').click()
    yield (None,'Choose chapters in Topics. All and None apply to the whole list. Use Find a chapter to narrow the list, then tap Done.',
           HEIGHT,[box(page,'.directory-topic-header')],[])

    go('?chapter=drugs&via=practice', 1500)
    page.locator('#drugSearch').fill('Donepezil'); page.wait_for_timeout(1300)
    page.locator('summary', has_text='Donepezil').first.click(); page.wait_for_timeout(1000)
    yield ('Look up a medicine',
           'Open Medicines in Practice. Search by name or tap or drag along the letters on the right. Expand a medicine for Israeli brands, book passages and linked questions.',
           500, [box(page, '#drugSearch')], [])
    go('?chapter=drugs&via=practice')
    page.locator('#drugSearch').fill('')
    page.locator('#drugLetters [data-letter="D"]').click()
    yield (None,'The A–Z rail',740,[box(page,'#drugLetters [data-letter="D"]')],[])

    go('?tab=settings', 1200)
    theme = box(page, '#themeChoices')
    yield ('Adjust the display',
           'In Settings, choose your text size, font and colour theme. Tap Update when a new version is ready.',
           510,
           [box(page, '#sizeChoices'), box(page, '#fontChoices'), theme], [])

    go('?tab=settings&panel=backup', 1200)
    page.locator('#backupNotebook').scroll_into_view_if_needed()
    page.wait_for_timeout(300)
    save_button = box(page, '#backupNotebook')
    restore_button = box(page, '#restoreNotebook')
    yield ('Back up your progress',
           'Tap Save file to keep a copy of your progress. On a new phone, open Backup in Settings, tap Restore and choose that file.',
           420, [save_button, restore_button], [])

    go('?stats=1#weak-spots')
    topic=page.locator('#weak-spots a.topic-performance-row').first
    fold=page.locator('#weak-spots details.weak-concepts').first
    if fold.count():
        fold.locator('summary').click()
    target=box(page,'#weak-spots a.topic-performance-row') if topic.count() else box(page,'.weak-empty')
    yield ('Review Weak spots',
           'Open Weak spots from Practice. Topics are ranked as in Progress, lowest first-try percentage first, once they have 10 answers. Tap a topic to review open misses and saved questions. A correct retry lowers the missed count. Your first-try percentage stays the same. Open the Summary at the end of the set.',
           580, [box(page,'#weak-spots .topic-pool'), target], [])
    # An empty profile has no misses, so the card opens by its own address (the same screen Concept cards opens).
    if fold.count():
        page.locator('.weak-concepts[open] a').first.click()
    else:
        go('?chapter=bank&concept=dementia-behavioral-symptoms-dice-and-antipsychotics')
    page.locator('.mistake-card h1').wait_for()
    yield (None,'A Weak spots concept card',HEIGHT,[box(page,'.mistake-card h1')],[])

    go('?chapter=59s&focus=full&chapterTop=1')
    page.locator('#copy .open-table:visible').first.click()
    page.locator('#tableViewer[open]').wait_for()
    yield ('Compare values in a table',
           'Tap Full screen. Cards is the phone view. Choose Grid to compare columns. Fit and the zoom buttons appear in Grid. Bookmark the table for Notebook or tap Close to return.',
           640,[box(page,'#tableViewer .table-views'),box(page,'#tableViewer .table-close')],[])

    go('?chapter=59&chapterTop=1')
    page.locator('#copy .open-printed-table:visible').first.click()
    page.locator('#imageZoom.printed-table-viewer[open]').wait_for()
    yield ('Read a printed table',
           'Tap Full screen beside a printed table to enlarge it. Pan to read it, tap Fit for an overview or Actual size for the original scale. The bookmark and Close controls are at the top.',
           440,[box(page,'#imageZoom .table-zoom-controls'),box(page,'#imageZoom .zoom-close')],[])

    go('?tab=chapters')
    page.locator('#chapterSearch').fill('FAST')
    page.locator('#chapterResults .search-source').first.wait_for()
    yield ('Search the reader',
           'Search Chapters by name, number or abbreviation. Try CHF for Heart Failure. Choose a filter to narrow the results. Use Medicines for drug names and brands.',
           650,[box(page,'.library-search')],[])


def webp(png, crop_height, top, boxes):
    full = Image.open(io.BytesIO(png)).convert('RGB').crop((0, top * SCALE, WIDTH * SCALE, (top + crop_height) * SCALE))
    pad = 4
    # A full-width control still needs padding on both sides of its outline.
    margin = pad+2 if any(x<pad or x+w>WIDTH-pad for x,_,w,_ in boxes) else 0
    if margin:
        full=ImageOps.expand(full,border=(margin*SCALE,0,margin*SCALE,0),fill=full.getpixel((0,0)))
    draw = ImageDraw.Draw(full)
    right, low = WIDTH + 2 * margin, crop_height
    for x, y, w, h in boxes:
        x += margin
        y -= top
        assert 0 <= x and x + w <= right and 0 <= y and y + h <= low, (x, y, w, h)
        # A circle around the control (an ellipse wide enough to take in its corners), kept inside the picture.
        cx, cy, rx, ry = x + w / 2, y + h / 2, w / 2 * 1.06 + pad, h / 2 + pad + 2
        ring = (max(2, cx - rx), max(2, cy - ry), min(right - 2, cx + rx), min(low - 2, cy + ry))
        draw.ellipse(tuple(round(n * SCALE) for n in ring), outline=MARK, width=3 * SCALE)
        # A short arrow from the upper left, where the picture has room for it.
        tip = (ring[0] + (ring[2] - ring[0]) * 0.15, ring[1] + (ring[3] - ring[1]) * 0.15)
        tail = (tip[0] - 18, tip[1] - 18)
        if tail[0] > 2 and tail[1] > 2:
            draw.line(tuple(round(n * SCALE) for n in (*tail, *tip)), fill=MARK, width=3 * SCALE)
            head = [(tip[0], tip[1]), (tip[0] - 9, tip[1] - 2), (tip[0] - 2, tip[1] - 9)]
            draw.polygon([tuple(round(n * SCALE) for n in pt) for pt in head], fill=MARK)
    # Sharpest first: twice the display width, then 1.5 times, then the display width itself for a text-heavy screen.
    for width in (full.width, full.width * 3 // 4, full.width // 2):
        image = full if width == full.width else full.resize((width, round(full.height * width / full.width)), Image.LANCZOS)
        for quality in (70, 58, 46, 36, 28):
            data = io.BytesIO()
            image.save(data, 'WEBP', quality=quality, method=6)
            if data.tell() <= LIMIT:
                return data.getvalue(), image.size
    raise SystemExit('a guide picture stays over %d bytes even at low quality' % LIMIT)


PAGE = '''<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Learn how to study chapters, answer exam questions, review flashcards and back up your Hazzard Reader notebook.">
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
 :root[data-theme=dark] .guide-light,:root:not([data-theme=dark]) .guide-dark{display:none}
 section[id] {scroll-margin-block-start:76px}
 #guideSections {position:fixed;inset:auto 0 0;margin:0 auto;width:min(100%,500px);max-width:none;
   max-height:min(70dvh,560px);padding:0 12px 12px;background:var(--surface);color:var(--ink);border:1px solid var(--rule);
   border-radius:12px 12px 0 0}
 #guideSections::backdrop {background:rgb(0 0 0 / .45)}
 #guideSections header {position:sticky;top:0;display:flex;align-items:center;justify-content:space-between;background:var(--surface)}
 #guideSections button,#guideSectionsButton {min-height:44px;color:var(--accent);background:transparent;border:0;font:600 var(--type-label)/1.2 var(--ui)}
 #guideSections a {text-decoration:none}
  #chapterHeader {display:flex;align-items:center;justify-content:space-between;gap:6px;padding-inline-end:10px}
  .reader-standalone #chapterHeader .nav-page-title {position:static;flex:1;height:auto}
  .reader-standalone #chapterHeader h1 {font-size:var(--type-control)}
</style>
<link rel="stylesheet" href="css/reader-theme.css">
<link rel="stylesheet" href="css/reader-chrome.css">
<link rel="stylesheet" href="css/reader-sections.css">
<link rel="stylesheet" href="css/content-blocks.css">
<script defer src="js/reading-companion.js"></script>
<script src="js/standalone-display.js"></script>
</head><body class="reader-standalone">
<header id="chapterHeader"><a id="navBack" href="./?home=1" aria-label="Back to Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg></a><div class="nav-page-title"><h1>Reader guide</h1></div><button type="button" id="guideSectionsButton" aria-label="Sections" title="Sections" aria-haspopup="dialog" aria-controls="guideSections"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg></button></header>
<main class="guide-content">%(steps)s</main>
<dialog id="guideSections" aria-labelledby="guideSectionsTitle"><header><h2 id="guideSectionsTitle">Sections</h2><form method="dialog"><button>Close</button></form></header><ol class="section-picker-list">%(contents)s</ol></dialog>
<div id="bottomSlot"><nav id="appTabs" aria-label="Main navigation">
<a href="./?home=1" aria-current="page"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m3 10 9-7 9 7M5 9v12h14V9M10 21v-7h4v7"/></svg><span>Home</span></a>
<a href="./?tab=chapters"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h7l2 2 2-2h7v15h-7l-2 2-2-2H3zM12 6v15"/></svg><span>Chapters</span></a>
<a href="./?practice=1"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="m8 9 2 2 5-5M8 16h8"/></svg><span>Practice</span></a>
<a href="./?tab=settings"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="m9 3 1-2h4l1 2 2 1 2-.3 2 3-1.1 1.8.1 2.2 1.5 1.6-1 3.5-2.2.5-1.6 1.6-.5 2.1-3.5 1-1.7-1.4-2.2-.1L6.9 21l-3-2 .3-2-1.1-2L1 14v-4l2-1 1-2-.3-2 3-2L9 4z"/></svg><span>Settings</span></a>
</nav></div>
</body></html>
'''


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('sections',type=int,nargs='*')
    args=parser.parse_args()
    only=set(args.sections)
    if 2 in only:
        only.add(9)
    kept = (ROOT / 'guide.html').read_text(encoding='utf-8') if only else ''
    out = ROOT / 'guide'
    out.mkdir(exist_ok=True)
    server = ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(Quiet, directory=str(ROOT)))
    server.daemon_threads = True
    Thread(target=server.serve_forever, daemon=True).start()
    url = 'http://127.0.0.1:%d/' % server.server_port
    sections, contents, pictures, figures = {}, [], {}, {}
    with sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=CHROME, headless=True)
        for theme in ('light','dark'):
            ctx = browser.new_context(viewport={'width':WIDTH,'height':HEIGHT},device_scale_factor=SCALE,color_scheme=theme,has_touch=True,service_workers='block')
            page = ctx.new_page()
            page.goto(url+'?tab=settings')
            page.locator('[data-theme-choice='+theme+']').click()
            page.locator('[data-size=medium]').click()
            number=0
            for title, text, height, targets, reuse in steps(page, url):
                if title is not None:
                    number+=1
                    suffix=''
                    if theme=='light':
                        anchor='step-%d' % number
                        contents.append('<li><a class="reader-section-link" href="#%s">%d. %s</a></li>' % (anchor,number,html.escape(title)))
                        if only and number not in only:
                            sections[number]=re.search(r'<section id="%s"[^>]*>.*?</section>\n' % anchor,kept,re.S).group(0).removesuffix('</section>\n')
                        else:
                            sections[number]='<section id="%s" tabindex="-1"><h2>%d. %s</h2><p>%s</p>' % (anchor,number,html.escape(title),html.escape(text))
                else:
                    suffix='b' if not suffix else chr(ord(suffix)+1)
                if only and number not in only:
                    continue
                name='guide/%02d%s%s.webp' % (reuse or number,suffix,'-dark' if theme=='dark' else '')
                if reuse:
                    data = pictures.get(name) or (ROOT / name).read_bytes()
                    with Image.open(io.BytesIO(data)) as image:
                        w, h = image.size
                else:
                    data, (w, h) = capture(page, name, height, targets)
                    pictures[name]=data
                alt=title or text
                figures.setdefault((number,suffix),[]).append('<img class="guide-%s" src="%s" alt="%s" width="%d" height="%d" loading="lazy" decoding="async">' % (theme,name,html.escape(alt),w,h))
                if theme=='dark':
                    caption='<figcaption>'+html.escape(text)+'</figcaption>' if suffix else ''
                    sections[number]+='<figure>'+''.join(figures.pop((number,suffix)))+caption+'</figure>'
                print('%s %6d bytes  %s' % (name,len(data),alt),flush=True)
            ctx.close()
        browser.close()
    server.shutdown()
    body=''.join(section+'</section>\n' for section in sections.values())
    page_html = PAGE.replace('%(contents)s',''.join(contents)).replace('%(steps)s',body)
    # A partial refresh still ships every referenced image. Count shared images once.
    assets = set(re.findall(r'src="(guide/[^"]+\.webp)"', page_html))
    total = len(page_html.encode('utf-8')) + sum(
        len(pictures[name]) if name in pictures else (ROOT / name).stat().st_size
        for name in assets)
    assert assets and set(pictures) <= assets, 'Guide capture missing from the page'
    assert total<1_350_000,'the two guide themes are over 1.35 MB'
    for name,data in pictures.items():
        (ROOT/name).write_bytes(data)
    (ROOT / 'guide.html').write_text(page_html, encoding='utf-8', newline='\n')
    print('guide.html %d bytes; total %d bytes in %d pictures' % (len(page_html.encode('utf-8')), total, len(assets)))


def capture(page, name, height, targets):
    boxes=metrics(page,targets)
    first=min(y for _,y,_,_ in boxes)
    last=max(y+h for _,y,_,h in boxes)
    bottom=min(HEIGHT,max(height,int(last+15)))
    top=max(0,min(int(first-18),bottom-height))
    # No visible personal notes may intersect the crop.
    bottom=int(page.evaluate("""([top,bottom]) => {
        const notes=[...document.querySelectorAll(
            '.nb-error-note,.nb-quote>small:not(.nb-short-context),[data-note-text],[data-error-rule],#markNote'
        )].filter(el=>el.checkVisibility()&&(el.value||el.textContent.trim())).map(el=>el.getBoundingClientRect());
        return Math.min(bottom,...notes.filter(r=>r.width&&r.height&&r.bottom>top).map(r=>r.top-4));
    }""",[top,bottom]))
    assert bottom>top+8 and last+4<=bottom, f'{name}: crop would cut a target or expose a personal note'
    try:
        return webp(page.screenshot(),bottom-top,top,boxes)
    except AssertionError as exc:
        raise AssertionError(f'{name}: outline outside capture: {exc}') from exc


if __name__ == '__main__':
    main()
