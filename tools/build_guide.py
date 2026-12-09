"""Build the first-user picture guide: guide.html and guide/NN.webp.

Each step is a real screenshot of this checkout at 412 px in both themes, with the control
outlined in the screenshot. A refresh uses a restored profile and excludes personal free text.
The release number is kept out of every picture (NO_VERSION), so a release does not make them stale.
Run after a release changes a screen the guide shows, then run tools/generate_asset_list.py:

    python tools/build_guide.py --backup PATH
    python tools/build_guide.py --backup PATH 10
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
WIDTH, HEIGHT, SCALE = 412, 820, 2
LIMIT = 38_000          # bytes per picture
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


def restore(page, url, backup):
    page.goto(url+'?tab=settings&panel=backup', wait_until='domcontentloaded')
    page.locator('#restoreNotebook').wait_for()
    page.locator('#notebookBackupFile').set_input_files(backup)
    page.wait_for_function("() => /^(Backup merged|Everything in this backup is already saved)/.test(document.querySelector('#backupStatus')?.textContent)", timeout=90000)


def steps(page, url):
    def go(route, ms=900):
        page.goto(url + route)
        page.evaluate(NO_VERSION)
        settle(page, ms)

    go('?home=1')
    guide_link = '#desk a[href="guide.html"]'
    page.locator(guide_link).scroll_into_view_if_needed()
    guide = box(page, guide_link)
    yield ('Reopen this guide',
           'Tap How to use this site on Home. To keep the reader on your Android home screen, open Chrome’s menu and choose Add to Home screen.',
           120, [guide], [])

    go('?practice=1')
    page.locator('[data-review-link]').scroll_into_view_if_needed()
    today = box(page, '[data-review-link]')
    yield ('Today',
           'Tap Today in Practice for your daily review and new questions. When the questions are complete, continue with the day’s flashcards and memory hook. Bonus practice is optional.',
           400, [today], [])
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
    yield (None, 'After the questions', 380, [box(page,'.today-complete h2')], [])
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
    if not page.get_by_text('Today complete', exact=True).is_visible():
        finish.click()
    page.get_by_text('Today complete', exact=True).wait_for()
    yield (None, 'Today complete', 420, [box(page,'#flashcardDone:visible')], [])

    go('?chapter=50s', 1500)
    yield ('Read a chapter',
           'Open a chapter for Revision. Tap Summary for more detail, Book for the original text or Questions to practise.',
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
           'Press a word, drag across the passage and lift your finger. Tap the highlight for Colours, Note or Remove; Colours also holds numbering.',
           420, [marked, editor], [])

    go('?tab=notebook', 1200)
    page.locator('#notebookSearch').wait_for(state='visible')
    for group in page.locator('#notebookChapterList>details[open]>summary').all():
        group.click()
    mark=box(page,'#notebookChapterList .nb-chapter-summary')
    yield ('Find a saved passage',
           'Open Notebook from the header. Find a chapter and source group or use Search notebook. Open beside a book highlight returns to the chapter; Open beside a saved answer returns to its explanation.',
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
           'Tap the crossed-circle icon to cross out or restore an option. Choose an answer, then scroll down for the result and explanation.',
           420, [result_box], [])

    go('?chapter=bank&lists=1#saved')
    page.get_by_role('link',name='Unsure',exact=True).wait_for()
    yield ('Find saved or unsure questions',
           'Tap Save on a question. From Questions, open My lists to find Saved questions, Missed, Unsure and Changed questions.',
           500, [page.get_by_role('link', name='Saved questions', exact=True)], [])
    go('?chapter=mock&n=builder', 1500)
    pools = page.locator('.test-pool-row')
    pools.first.wait_for()
    yield (None, 'The separate Saved questions pool in Create a test',
           550, [box(page, '[data-mock-status="review"]')], [])

    go('?chapter=58s&focus=revision', 1500)
    first_numbers = '#study-key-numbers > summary'
    page.locator(first_numbers).first.wait_for()
    page.locator(first_numbers).first.evaluate("e=>e.scrollIntoView({block:'center'})")
    settle(page, 300)
    key_controls='#study-key-numbers .table-actions'
    page.locator(key_controls).first.scroll_into_view_if_needed()
    yield ('Review key numbers',
           'Revision opens with Key numbers and Memory hooks expanded when available. Tap Open table to enlarge a reference, or tap its bookmark icon to save it in Notebook.',
           HEIGHT, [box(page, key_controls)], [])

    go('?practice=1', 1200)
    create_test = box(page, '[data-pane="practice"] a[href*="chapter=mock"][href*="&n="]')
    past_exam = box(page, '[data-pane="practice"] a[href*="simulation=1"]')
    yield ('Create a test or sit a past exam',
           'In Practice, choose Create a test to select topics, length and mode. In Past exams, choose a sitting and check its details before tapping Start exam.',
           400, [create_test, past_exam], [])
    go('?chapter=mock&simulation=1')
    page.locator('[data-exam-sitting]').first.click()
    yield (None,'Confirm the sitting, track and duration',HEIGHT,[box(page,'.exam-start-card [type="submit"]')],[])

    go('?chapter=drugs&via=practice', 1500)
    page.locator('#drugSearch').fill('Donepezil'); page.wait_for_timeout(1300)
    page.locator('summary', has_text='Donepezil').first.click(); page.wait_for_timeout(1000)
    yield ('Look up a medicine',
           'Open Medicines in Practice. Search by name or tap or drag along the letters on the right. Expand a medicine for Israeli brands, book passages and linked questions.',
           500, [box(page, '#drugSearch')], [])
    go('?chapter=drugs&via=practice')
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
    topic=page.locator('[data-weak-topic]').first
    topic.click()
    yield ('Review Weak spots',
           'Open Weak spots from Practice. Tap a topic for its concepts, or practise its missed questions. Back steps through the questions to Weak spots. Resume practice returns you to the next question.',
           580, [box(page,'.weak-topic-practice')], [])
    page.locator('.weak-topic-concepts:visible a').first.click()
    page.locator('.mistake-card h1').wait_for()
    yield (None,'A Weak spots concept card',HEIGHT,[box(page,'.mistake-card h1')],[])

    go('?chapter=59s&focus=full&chapterTop=1')
    page.locator('#copy .open-table:visible').first.click()
    page.locator('#tableViewer[open]').wait_for()
    yield ('Compare values in a table',
           'Tap Open table. Cards is the phone view; choose Grid to compare columns. Fit and the zoom buttons appear in Grid. Bookmark the table for Notebook or tap Close to return.',
           640,[box(page,'#tableViewer .table-views'),box(page,'#tableViewer .table-close')],[])

    go('?chapter=59&chapterTop=1')
    page.locator('#copy .open-table:visible').first.click()
    page.locator('#imageZoom.printed-table-viewer[open]').wait_for()
    yield ('Read a printed table',
           'Open a printed table to see the original page crop. Pan to read it, tap Fit for an overview or Actual size for the original scale. The bookmark and Close controls are at the top.',
           440,[box(page,'#imageZoom .table-zoom-controls'),box(page,'#imageZoom .zoom-close')],[])

    go('?tab=chapters')
    page.locator('#chapterSearch').fill('FAST')
    page.locator('#chapterResults .search-source').first.wait_for()
    yield ('Search the reader',
           'On Chapters, search by chapter or term. Choose where to search and how to sort the results. Search matches whole words by default; turn on Include partial words to match parts of words too.',
           650,[box(page,'.library-search')],[])


def webp(png, crop_height, top, boxes):
    full = Image.open(io.BytesIO(png)).convert('RGB').crop((0, top * SCALE, WIDTH * SCALE, (top + crop_height) * SCALE))
    pad = 4
    # A full-width control still needs padding on both sides of its outline.
    margin = pad+2 if any(x<pad or x+w>WIDTH-pad for x,_,w,_ in boxes) else 0
    if margin:
        full=ImageOps.expand(full,border=(margin*SCALE,0,margin*SCALE,0),fill=full.getpixel((0,0)))
    draw = ImageDraw.Draw(full)
    for x, y, w, h in boxes:
        x += margin
        y -= top
        outline = (x - pad, y - pad, x + w + pad, y + h + pad)
        assert 0 <= outline[0] < x < x+w < outline[2] <= WIDTH+2*margin, (x, w, outline)
        assert 0 <= outline[1] < y < y+h < outline[3] <= crop_height, (y, h, outline)
        draw.rounded_rectangle(tuple(round(n * SCALE) for n in outline),radius=5*SCALE,outline=MARK,width=3*SCALE)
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
 section p{margin:0 0 8px}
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
<script src="js/standalone-display.js"></script>
</head><body class="reader-standalone">
<header id="chapterHeader"><a id="navBack" href="./?home=1" aria-label="Back to Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg></a><div class="nav-page-title"><h1>Reader guide</h1></div><button type="button" id="guideSectionsButton" aria-haspopup="dialog" aria-controls="guideSections">Sections</button></header>
<main>%(steps)s</main>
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
    parser.add_argument('--backup',required=True,type=Path)
    parser.add_argument('sections',type=int,nargs='*')
    args=parser.parse_args()
    only=set(args.sections)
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
            ctx = browser.new_context(viewport={'width':WIDTH,'height':HEIGHT},device_scale_factor=SCALE,color_scheme=theme,service_workers='block')
            page = ctx.new_page()
            restore(page,url,args.backup)
            page.goto(url+'?tab=settings')
            page.locator('[data-theme-choice='+theme+']').click()
            page.locator('[data-size=medium]').click()
            number=0
            for title, text, height, targets, _ in steps(page, url):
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
                name='guide/%02d%s%s.webp' % (number,suffix,'-dark' if theme=='dark' else '')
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
                    data,(w,h)=webp(page.screenshot(),bottom-top,top,boxes)
                except AssertionError as exc:
                    raise AssertionError(f'{name}: outline outside capture: {exc}') from exc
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
    total=sum(len(data) for data in pictures.values())+len(page_html.encode('utf-8'))
    assert total<1_350_000,'the two guide themes are over 1.35 MB'
    for name,data in pictures.items():
        (ROOT/name).write_bytes(data)
    (ROOT / 'guide.html').write_text(page_html, encoding='utf-8', newline='\n')
    print('guide.html %d bytes; generated %d bytes in %d pictures' % (len(page_html.encode('utf-8')), total, len(pictures)))


if __name__ == '__main__':
    main()
