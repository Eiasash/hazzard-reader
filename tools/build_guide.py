"""Build the first-user picture guide: guide.html and guide/NN.webp.

Each step is a real screenshot of this checkout at 360 px (his phone) in both themes, in an empty
browser profile (never a backup or personal data), with the control outlined and a short arrow pointing to it.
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
WIDTH, HEIGHT, SCALE = 360, 700, 2  # his phone
LIMIT = 33_000          # bytes per picture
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


def metrics(page, targets):
    pointers = [item if isinstance(item,tuple) else (item,'auto') for item in targets]
    for target, _ in pointers:
        target.scroll_into_view_if_needed()
    page.evaluate("async () => { await document.fonts.ready; await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))); }")
    boxes = []
    for target, direction in pointers:
        bounds = target.bounding_box()
        assert bounds and bounds['width'] > 0 and bounds['height'] > 0, f'guide target missing: {target}'
        # Some rows span the entire screen. Circle the actual label, keeping neighbours clear.
        if target.evaluate("e=>e.matches('summary.all-topics,.directory-start,.exam-start-card [type=submit]')"):
            bounds=target.evaluate('''e=>{
                const label=document.createRange();label.selectNodeContents(e);
                const r=label.getBoundingClientRect();
                const marker=e.matches('summary') ? 16 : 0;
                return {x:r.x-5-marker,y:r.y-4,width:r.width+10+marker,height:r.height+8};
            }''')
        boxes.append((bounds['x'],bounds['y'],bounds['width'],bounds['height'],direction))
    return boxes


def visit(page, url, route, ms=370):
    page.goto(url + route, wait_until='load')
    page.wait_for_function('()=>!!window.HazzardRouter')
    page.evaluate('HazzardRouter.settled()')
    settle(page, ms)


def prepare(page, url):
    """Build a study history through the reader only, without importing a notebook."""
    go = functools.partial(visit, page, url)
    go('?chapter=bank&review=1&today=1')
    # Work through an actual Today set up to its last question, so that Home still says Today and not Done.
    # A few missed questions populate the retry and topic views.
    def answer(miss):
        question = page.locator('#mcqViewport [data-bank-id]').first
        question.locator('button[data-option]:enabled').first.wait_for()
        choice = question.evaluate("""async (el, miss) => {
            const q=(await HazzardStudyHome.catalog()).find(q=>q.id===el.dataset.bankId);
            const available=[...el.querySelectorAll('button[data-option]')].map(b=>Number(b.dataset.option));
            return (miss && available.find(i=>!q.accepted.includes(i))!==undefined)
                ? available.find(i=>!q.accepted.includes(i)) : q.accepted[0];
        }""", miss)
        question.locator(f'button[data-option="{choice}"]').click()
        page.locator('.mcq-explanation:visible').first.wait_for()

    for i in range(40):
        page.locator('.mcq-stem').first.wait_for()
        done, total = map(int, re.findall(r'\d+', page.locator('.question-counter:visible').first.inner_text()))
        if done == total - 1:
            break
        answer(i % 2 == 0)
        page.locator('[data-mcq=next]:visible').last.click()

    # Use the actual book link shown later, before photographing either score card.
    go('?chapter=bank&q=mcq-811bbe2e4f19b983c1f44c2d')
    if not page.locator('.mcq-explanation').is_visible():
        page.locator('.mcq-options [data-option="0"]').click()
    page.locator('.mcq-explanation').wait_for()

    # Today now mixes sources. Reach the past-paper threshold for the Home ring.
    more = page.evaluate("""async () => {
      await HazzardLoadScript('js/stats.js');
      const model=HazzardStats.model(await HazzardStats.files());
      const need=HazzardStats.MIN_FIRST_TRY-HazzardStats.progressCounts(model).past.answered;
      return model.questions.filter(q=>q.kind==='past'&&!model.answered(q)&&q.accepted.length===1)
        .slice(0,Math.max(0,need)).map(q=>q.id);
    }""")
    for i, qid in enumerate(more):
        go('?chapter=bank&q='+qid)
        answer(i==0)

    for chapter in ('50','43','59','46'):
        go('?chapter='+chapter+'s&focus=full')
        page.locator('#copy h1').first.wait_for()
        page.mouse.move(WIDTH//2, HEIGHT//2)
        page.mouse.wheel(0, 230)
        page.wait_for_timeout(790)
    go('?home=1')
    page.locator('#homeRecent li').first.wait_for()
    page.wait_for_function("document.querySelector('#desk .home-ring').innerText.includes('%')")
    assert page.locator('#desk .home-bar').count()==2


def steps(page, url):
    prepare(page, url)
    go = functools.partial(visit, page, url)
    def control(selector):
        return page.locator(selector).first

    def centre(target):
        target.evaluate("e=>e.scrollIntoView({block:'center',behavior:'instant'})")
        page.wait_for_timeout(250)

    yield ('Put it on your phone',
           'On Android, open the site in Chrome, open the menu and tap Add to Home screen. On iPhone, open it in Safari, tap Share, then Add to Home Screen. Open it from its icon from then on. Settings tells you when everything is saved for use without a connection. When a newer version is ready, Update stands above the bottom bar with its number. Tap it, and the same page opens again in the new version. To look for one yourself, pull down at the top of any page.',
           None, [])

    go('?tab=settings&panel=exam-date')
    control('#examDateInput:visible').wait_for()
    control('#examDateInput').fill('30/06/2027')
    control('#examDateSave:visible').wait_for()
    yield ('Set your exam date',
           'In Settings, enter the date and tap Save. The site then plans your reviews so that they come back before the exam.',
           290, [control('#examDateInput')])

    go('?home=1')
    control('#homeStudy [data-review-link]').wait_for()
    yield ('Every day, tap Today',
           'Today mixes new questions with the ones that are due for review, and brings back up to five that you last got wrong. Questions you missed twice or more come first, up to four of them. A question you miss comes back after 3 days. Get it right then, and it comes one last time after 60 days. Miss it again, and it comes after 7, then 16, 35 and 60 days. Stop whenever you like and tap Today again to go on. When the day’s set is finished, the button says Done. A new day starts at 04:00, so an evening that runs past midnight stays one day. Have reviews piled up? In Practice, tap Spread them out: they come back a few a day.',
           400, [control('#homeStudy [data-review-link]')])

    go('?home=1')
    control('#homeQuick').wait_for()
    yield ('Five minutes free? Quick 4',
           'Quick 4, on Home, gives you four questions and a score.',
           410, [control('#homeQuick')])

    go('?chapter=bank&q=mcq-6a7579842d9fd2be047cd3ef')
    cross=page.locator('#mcqViewport [data-cross]').nth(2)
    cross.wait_for()
    yield ('Answer a question',
           'Tap the crossed circle to rule out a choice, and tap your answer. The strip above Previous and Next says at once if you were right, and why. Tap it for the whole explanation, which goes through the choices from A to D, with yours and the right one named. On a computer, press A to D or 1 to 4 to answer, and Enter to go on.',
           546, [cross])

    go('?chapter=bank&q=mcq-8eb8a18021db101dfe15cbd9')
    language=control('#mcqViewport [data-mcq=language]')
    language.wait_for()
    yield ('Hebrew or English',
           'Past exam questions are in Hebrew, as printed. Many practice questions exist in both languages: tap the language above the question to switch.',
           400, [language])

    go('?chapter=bank&q=mcq-811bbe2e4f19b983c1f44c2d')
    page.locator('.mcq-explanation').wait_for()
    link=page.locator('.answer-study-link:visible').last
    link.wait_for()
    centre(link)
    yield ('Read more about the answer',
           'Under the explanation, tap Read the summary. It opens the page at the sentence that answers the question. Back to question brings you back. For the book itself, open Sources just below and tap the page.',
           (60,300), [link])

    go('?chapter=bank&q=mcq-6a7579842d9fd2be047cd3ef')
    control('#mcqViewport [data-review-later]').wait_for()
    yield ('Keep a question',
           'Tap Save to keep it. Your saved questions are in Questions & progress, under Filter, Only saved. Tap Note to write a few words, and Flag a mistake at the end of an explanation if something is wrong with the question.',
           (70,50), [control('#mcqViewport [data-review-later]')])

    go('?stats=1#weak-spots',1500)
    control('#questions .topic-performance-row').wait_for()
    centre(control('#questions .topic-performance-row'))
    yield ('Find the questions you want',
           'In Practice, open Questions & progress. Choose All, Not answered or Weak, and tap Start. Weak holds your mistakes, and the topics that weigh most in the subspecialty exam come first. Tap a topic to do only its mistakes. Filter narrows any list to past exams, practice questions, saved questions, topics or one exam year.',
           HEIGHT, [control('#questions [data-mode=weak]')])

    go('?stats=1')
    control('#statsViewport a[href*="simulation=1"]').wait_for()
    yield ('Sit a past exam',
           'In Questions & progress, tap Past papers and choose one. The list shows how many questions of each paper you have already seen. The clock runs as in the real exam. Called away? Tap Pause. If you only switch to another app and the time runs out, the paper waits where you left it; left open on the screen, it is submitted. Create a test, beside it, makes a shorter one from the topics you choose.',
           HEIGHT, [control('#statsViewport a[href*="simulation=1"]')])

    go('?stats=1')
    centre(control('#stats-overview'))
    yield ('See how you are doing',
           'The ring shows how many past exam questions you got right at the first try. The bars show how many you have answered.',
           (49,435), [control('#stats-overview .home-ring svg')])

    go('?chapter=43s&focus=revision')
    page.locator('#chapterHeader .chapter-switch').wait_for()
    yield ('Read a chapter',
           'Revision is the short version for the days before the exam. Summary explains the chapter. Book is the full text, page by page. Questions holds everything the exams asked about it. Sections, at the bottom, lists the headings.',
           310, [(page.locator('#chapterHeader .chapter-switch a',has_text='Summary').first,'above')])

    go('?chapter=105s&focus=full')
    now=page.locator('#copy p:visible',has_text='Take blood cultures only in hospital').locator('strong,b').first
    now.wait_for()
    centre(now)
    yield ('What has changed since the book',
           'The exam asks what the book says. Where practice has moved on, the page gives both. Exam is the answer for the paper. Now is what is done today.',
           (120,100), [(now,'above')])

    go('?chapter=58s&focus=revision')
    frame=control('#study-key-numbers .reading-table-frame')
    centre(frame.locator('.reading-table-subject').first)
    yield ('Open a table',
           'On Summary and Revision a long table shows its first rows, and the button below it names the rest. Tap it, or the arrows beside the title for the full screen. There, Grid puts the columns side by side, Cards puts each row under the other, and + and - change the size. In the Book, tap the name of a table in the text, such as Table 99-1, to open that table. Back returns you to the sentence.',
           313, [(frame.locator('.open-table').first,'left')])

    go('?chapter=76&chapterTop=1')
    figure=page.locator('figure.reading-table-frame').filter(has_text='Figure 76-4').first
    centre(figure.locator('.open-table'))
    yield ('Enlarge a picture',
           'Tap any figure or ECG to see it large. Turn the phone sideways for more room.',
           HEIGHT, [(figure.locator('.open-table').first,'left')])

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
    marked = control('#copy :is([data-marked],[data-range]):visible')
    page.locator('#highlightEditor').wait_for()
    yield ('Highlight',
           'Hold a word, drag to the end of the passage and let go. Tap the highlight for its menu. Number starts a numbered list: every highlight after it takes the next number, until you tap Done. Erase removes it. More has the colours, a note and Erase several. The notebook icon at the top keeps them all.',
           (38,HEIGHT), [marked])

    go('?tab=chapters')
    page.locator('#chapterSearch').fill('הזיות פרקינסון')
    page.locator('#chapterResults .search-source').first.wait_for()
    page.wait_for_function("()=>{const status=document.querySelector('#chapterSearchStatus');return status.textContent.includes('matches')&&!status.textContent.includes('Searching')}")
    yield ('Search',
           'In Chapters, search in Hebrew or English. Try a symptom with a condition, such as hallucinations in Parkinson disease. Or compare two, such as delirium vs dementia. You can also use CAM, a medicine brand such as Clexane, or a number such as ferritin 75. Tap a result to open the passage.',
           420, [control('#chapterSearch')])

    go('?practice=1')
    yield ('Flashcards and medicines',
           'Both are in Practice. Flashcards bring back what you are about to forget. Medicines opens a drug on what the pages teach of it, such as its dose, its kidney limit and what to watch for, then gives the Israeli brands and every page that speaks of it. Tap the magnifying glass at the top to search for another medicine.',
           300, [control('#practicePane a[href*="tab=flashcards"],a[href*="tab=flashcards"]:visible')])

    go('?tab=settings&panel=backup')
    save=control('#backupNotebook')
    centre(save)
    yield ('Back up your work',
           'In Settings, open Backup and tap Save file. The file includes your notebook and a study log with your searches, question IDs, chosen answers and steps in order. The line under the buttons then says Saved today, with the time. Its name begins with the day and the time. On a new phone or computer, tap Restore and choose the newest file. Your work on both devices is kept.',
           228, [(save,'above-right')])

def webp(png, crop_height, top, boxes):
    full = Image.open(io.BytesIO(png)).convert('RGB').crop((0, top * SCALE, WIDTH * SCALE, (top + crop_height) * SCALE))
    pad = 4
    # A full-width control still needs padding on both sides of its outline.
    margin = pad+2 if any(x<pad or x+w>WIDTH-pad for x,_,w,_,_ in boxes) else 0
    if margin:
        full=ImageOps.expand(full,border=(margin*SCALE,0,margin*SCALE,0),fill=full.getpixel((0,0)))
    draw = ImageDraw.Draw(full)
    right, low = WIDTH + 2 * margin, crop_height
    for x, y, w, h, direction in boxes:
        x += margin
        y -= top
        assert 0 <= x and x + w <= right and 0 <= y and y + h <= low, (x, y, w, h)
        # A circle around the control (an ellipse wide enough to take in its corners), kept inside the picture.
        cx, cy, rx, ry = x + w / 2, y + h / 2, w / 2 * 1.06 + pad, h / 2 + pad + 2
        ring = (max(2, cx - rx), max(2, cy - ry), min(right - 2, cx + rx), min(low - 2, cy + ry))
        draw.ellipse(tuple(round(n * SCALE) for n in ring), outline=MARK, width=3 * SCALE)
        # Point to the outside of the ring. Keep the label and the tap area clear.
        left, upper, end, lower = ring
        if direction == 'auto':
            direction = 'right' if right-end >= 36 else 'left' if left >= 36 else 'above'
        if direction == 'right':
            tail, tip = (end + 30, cy - 10), (end, cy)
        elif direction == 'left':
            tail, tip = (left - 30, cy - 10), (left, cy)
        else:
            sign = 1 if direction.startswith('above') else -1
            # Stay away from the centred app header above a wide control.
            inset = 0.75 if direction.endswith('-right') else 0.25 if w > 230 else 0.5
            tip = (left + inset*(end-left), (upper+lower)/2 - sign*(lower-upper)/2*(0.866 if inset!=0.5 else 1))
            run = 50 if direction=='above-right' and w<100 else 24
            tail = (tip[0] + (run if direction.endswith('-right') else -22), tip[1] - sign * 24)
        dx, dy = tip[0] - tail[0], tip[1] - tail[1]
        length = (dx*dx + dy*dy)**.5
        ux, uy = dx/length, dy/length
        points = [tip, (tip[0]-10*ux+5*uy, tip[1]-10*uy-5*ux),
                  (tip[0]-10*ux-5*uy, tip[1]-10*uy+5*ux)]
        assert all(0<=px<=right and 0<=py<=low for px,py in [tail,*points]), 'arrow clipped'
        draw.line(tuple(round(n * SCALE) for n in (*tail, *tip)), fill=MARK, width=3 * SCALE)
        draw.polygon([tuple(round(n * SCALE) for n in pt) for pt in points], fill=MARK)
    # Sharpest first: twice the display width, then 1.5 times, then the display width itself for a text-heavy screen.
    for width in (full.width, full.width * 3 // 4, full.width // 2):
        image = full if width == full.width else full.resize((width, round(full.height * width / full.width)), Image.LANCZOS)
        for quality in (76, 64, 52, 43, 34):
            data = io.BytesIO()
            image.save(data, 'WEBP', quality=quality, method=6)
            if data.tell() <= LIMIT:
                return data.getvalue(), image.size
    raise SystemExit('a guide picture stays over %d bytes even at low quality' % LIMIT)


PAGE = '''<!doctype html>
<html lang="en" translate="no"><head><meta charset="utf-8"><meta name="google" content="notranslate">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="description" content="Learn how to study chapters, answer exam questions, review flashcards and back up your Hazzard Reader notebook.">
<title>How to use this site \u2014 Hazzard Reader</title>
<link rel="icon" href="icons/hazzard-192.png">
<link rel="preload" href="fonts/noto-sans-latin-400.woff2" as="font" type="font/woff2" crossorigin>
<script src="js/standalone-display.js"></script>
<link rel="stylesheet" href="css/reader-fonts.css">
<style>
*{box-sizing:border-box}
:root{--app-column:100%;--app-gutter:max(var(--gutter),var(--safe-side));--row-pad-inline:12px;--s1:4px;--s2:8px;--s3:12px}
@media(min-width:1200px){:root{--app-column:calc(40 * var(--type-body) + 2 * var(--app-gutter))}}
body{margin:0;background:var(--page);color:var(--ink);font:400 var(--page-size)/var(--page-line) var(--ui)}
main{max-width:500px;margin:0 auto;padding:var(--heading-gap) max(var(--gutter),env(safe-area-inset-right)) calc(3.75rem + env(safe-area-inset-bottom)) max(var(--gutter),env(safe-area-inset-left))}
main>p{margin:0 0 18px;color:var(--muted);font-size:var(--type-control)}
section{margin:0 0 28px}
h2{margin:0 0 8px;color:var(--title);font:700 var(--section-size)/var(--section-line) var(--ui)}
figure{position:relative;margin:0 0 8px;border:1px solid var(--line);border-radius:var(--radius);overflow:hidden;background:var(--surface)}
img{display:block;width:100%;height:auto}
 :root[data-theme=dark] .guide-light,:root:not([data-theme=dark]) .guide-dark{display:none}
 section[id] {scroll-margin-block-start:calc(62px + env(safe-area-inset-top,0px))}
</style>
<link rel="stylesheet" href="css/reader-theme.css">
<link rel="stylesheet" href="css/reader-chrome.css">
<link rel="stylesheet" href="css/reader-sections.css">
<link rel="stylesheet" href="css/reader-controls.css">
<script defer src="js/reader-controls.js"></script>
<script defer src="js/reading-companion.js"></script>
<script defer src="js/reader-health.js"></script>
<script defer src="js/reader-debug.js"></script>
</head><body class="reader-standalone">
<header id="chapterHeader"><a id="navBack" href="./?home=1" aria-label="Back to Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg></a><div class="nav-page-title"><h1>How to use this site</h1></div><button type="button" id="guideSectionsButton" aria-label="Sections" title="Sections" aria-haspopup="dialog" aria-controls="guideSections"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg></button></header>
<main class="guide-content">%(steps)s</main>
<ol hidden id="guideSectionsList" class="section-picker-list sheet-list">%(contents)s</ol>
%(navigation)s
</body></html>
'''


def navigation():
    # Use the app's initial links and icon artwork in the standalone guide.
    index=(ROOT / 'index.html').read_text(encoding='utf-8')
    start='<div id="bottomSlot"><nav id="appTabs" aria-label="Main navigation">'
    nav=index.split(start,1)[1].split('</nav></div>',1)[0]
    nav=nav.replace('href="?', 'href="./?').replace('href="./?home=1"', 'href="./?home=1" aria-current="page"')
    return start+nav+'</nav></div>'


def main():
    parser=argparse.ArgumentParser(description=__doc__)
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
            ctx = browser.new_context(viewport={'width':WIDTH,'height':HEIGHT},device_scale_factor=SCALE,color_scheme=theme,has_touch=True,service_workers='block')
            page = ctx.new_page()
            page.goto(url+'?tab=settings')
            page.evaluate("theme=>localStorage.setItem('stage-a-display-v4',JSON.stringify({size:'small',theme,font:'noto',guideOpened:true}))",theme)
            page.set_default_timeout(15_000)
            for number,(title,text,height,targets) in enumerate(steps(page,url),1):
                anchor='step-%d' % number
                if theme=='light':
                    contents.append('<li><a class="reader-section-link" href="#%s">%d. %s</a></li>' % (anchor,number,html.escape(title)))
                    if only and number not in only:
                        sections[number]=re.search(r'<section id="%s"[^>]*>.*?</section>\n' % anchor,kept,re.S).group(0).removesuffix('</section>\n')
                    else:
                        sections[number]='<section id="%s" tabindex="-1"><h2>%d. %s</h2><p>%s</p>' % (anchor,number,html.escape(title),html.escape(text))
                if only and number not in only:
                    continue
                if height is None:  # words only
                    continue
                name='guide/%02d%s.webp' % (number,'-dark' if theme=='dark' else '')
                data,(w,h)=capture(page,name,height,targets)
                pictures[name]=data
                source = 'src' if number == 1 else 'data-src'
                figures.setdefault(number,[]).append('<img class="guide-%s" %s="%s" alt="%s" width="%d" height="%d" style="aspect-ratio:%d/%d" loading="lazy" decoding="async">' % (theme,source,name,html.escape(title),w,h,w,h))
                if theme=='dark':
                    sections[number]+='<figure>'+''.join(figures.pop(number))+'</figure>'
                print('%s %6d bytes  %s' % (name,len(data),title),flush=True)
            ctx.close()
        browser.close()
    server.shutdown()
    body=''.join(section+'</section>\n' for section in sections.values())
    page_html = PAGE.replace('%(contents)s',''.join(contents)).replace('%(steps)s',body).replace('%(navigation)s',navigation())
    # A partial refresh still ships every referenced image. Count shared images once.
    assets = set(re.findall(r'src="(guide/[^"]+\.webp)"', page_html))
    total = len(page_html.encode('utf-8')) + sum(
        len(pictures[name]) if name in pictures else (ROOT / name).stat().st_size
        for name in assets)
    assert len(assets)==2*sum('<figure>' in s for s in sections.values()) and set(pictures) <= assets, 'Guide capture missing from the page'
    assert total<1_350_000,'the two guide themes are over 1.35 MB'
    for name,data in pictures.items():
        (ROOT/name).write_bytes(data)
    for old in out.glob('*.webp'):  # a picture no step shows any more
        if 'guide/'+old.name not in assets:
            old.unlink()
    (ROOT / 'guide.html').write_text(page_html, encoding='utf-8', newline='\n')
    print('guide.html %d bytes; total %d bytes in %d pictures' % (len(page_html.encode('utf-8')), total, len(assets)))


def capture(page, name, height, targets):
    boxes=metrics(page,targets)
    first=min(y for _,y,_,_,_ in boxes)
    last=max(y+h for _,y,_,h,_ in boxes)
    if isinstance(height,tuple):
        before,after=height
        top=max(0,int(first-before))
        bottom=min(HEIGHT,int(last+after))
    else:
        bottom=min(HEIGHT,max(height,int(last+33)))
        top=max(0,min(int(first-36),bottom-height))
    if top < 46:
        top=0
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
