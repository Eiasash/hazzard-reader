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
    # Complete an actual Today set. A few missed questions populate the retry and topic views.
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
        page.locator('.mcq-result:visible').first.wait_for()

    for i in range(40):
        page.locator('.today-complete h2,.mcq-stem').first.wait_for()
        if page.locator('.today-complete h2').is_visible():
            break
        answer(i % 2 == 0)
        page.locator('[data-mcq=next]:visible').last.click()
    page.locator('.today-complete [data-mcq=review-todays-mistakes]').wait_for()

    # Use the actual book link shown later, before photographing either score card.
    go('?chapter=bank&q=mcq-811bbe2e4f19b983c1f44c2d')
    if not page.locator('.mcq-result').is_visible():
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

    # A different daily draw may overlap a single topic.
    for _ in range(6):
        go('?stats=1#weak-spots')
        page.locator('#questions .directory-weak .topic-performance-row').first.wait_for()
        extra = page.evaluate("""async () => {
          const {rows,topics}=await HazzardStats.weakSpots();
          if(rows.length===5)return null;
          const answers=HazzardMCQ.readStore().answers;
          const next=topics.find(row=>!row.misses.length&&row.list.some(q=>q.accepted.length===1&&!HazzardMCQ.answered(q,answers[q.id])));
          return next.list.find(q=>q.accepted.length===1&&!HazzardMCQ.answered(q,answers[q.id])).id;
        }""")
        if not extra:
            break
        go('?chapter=bank&q='+extra)
        answer(True)
    assert page.locator('#questions .directory-weak .topic-performance-row').count()==5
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

    yield ('Start on Home',
           'Quick 4 starts or resumes a short round from Today. The score shows how many more you can take. Tap Done for Home. After Today, Quick 4 takes up to four new questions from Next. Resume opens your last chapter. Recently read lists earlier chapters. How to use this site reopens this guide, and What’s new shows recent changes.',
           558, [control('#homeQuick'), control('#homeGuide')])

    # Installing happens in the phone's own menu: words only.
    yield ('Put the reader on your phone',
           'On Android, open the site in Chrome, open the menu and tap Add to Home screen, then Install. On iPhone, open it in Safari, tap Share, then Add to Home Screen. From then on, open the reader from its icon. In Settings, Offline says Offline copy complete once you can study without a connection.',
           None, [])

    go('?tab=settings&panel=exam-date')
    page.locator('#examDateInput:visible').wait_for()
    yield ('Set your exam date',
           'In Settings, enter your exam date and tap Save. Your reviews then come back before the exam.',
           190, [control('#examDateInput')])

    go('?practice=1')
    page.locator('#openStatistics').wait_for()
    yield ('Start Today',
           'Today brings 15 new questions, mixed from past exams and practice, and the reviews that are due: up to 15, or 30 when some are overdue. Tap Today on Home or in Practice. Both open the same set. Stop between patients and tap Today again to continue. Practice shows your score for the day and any overdue reviews. Tap Overdue reviews to start with the oldest. Tap Harrison review to start the whole book or a section. Choose By chapter to search by number or title. When two counts appear, Now shows what you can start today and Total includes every question in that chapter.',
           292, [control('.practice-today [data-review-link]')])

    control('#openStatistics').click()
    control('#questions .directory-question').wait_for()
    only = control('#questions [data-filter-unanswered]')
    only.click()
    page.locator('.directory-start:visible').wait_for()
    assert only.get_attribute('aria-pressed')=='true'
    yield ('Find questions you haven’t answered',
           'In Practice, tap Questions & progress. The question list is open under your score. Choose past exams, practice questions or both. Open Topics to choose whole groups or individual chapters. Tap Done. You can also filter by track or exam sitting. Tap Not answered, then Start questions. All opens every question shown, unanswered first. With picture keeps only questions with a picture above the choices. Last try wrong lets you retry a question until you get it right. Saved and Weak spots each show a separate list.',
           HEIGHT, [(only,'above-right'), control('.directory-start')])

    go('?chapter=bank&q=mcq-6a7579842d9fd2be047cd3ef')
    cross=page.locator('#mcqViewport [data-cross]').nth(2)
    cross.wait_for()
    yield ('Answer a question',
           'Tap the crossed circle to rule out a choice. Tap that choice or its circle to restore it. Tap the restored choice to answer. After a miss, the reason for your choice comes first. Tap Next to continue. On a computer, press the letter shown beside a choice, or its number. Enter goes on.',
           546, [cross])

    save_first=page.url
    go('?chapter=bank&q=mcq-8eb8a18021db101dfe15cbd9')
    language=control('#mcqViewport [data-mcq=language]')
    language.wait_for()
    yield ('Switch between Hebrew and English',
           'Past-exam questions are in Hebrew, as printed. Many practice questions also open in Hebrew. Tap English above the question for the original, and עברית to go back. Both share one result.',
           400, [language])
    page.goto(save_first,wait_until='load')
    page.locator('#mcqViewport [data-review-later]').first.wait_for()
    settle(page,370)

    yield ('Save a question',
           'Tap Save above a question. To find it again, open Practice, tap Questions & progress, then tap Saved above the list. Tap Saved on the question to remove it from the list.',
           (70,8), [(control('#mcqViewport [data-review-later]'),'left')])
    control('#mcqViewport [data-review-later]').click()
    page.locator('#mcqViewport [data-review-later][aria-pressed=true]').wait_for()

    go('?chapter=bank&q=mcq-811bbe2e4f19b983c1f44c2d')
    page.locator('.mcq-explanation').wait_for()
    source=page.locator('.answer-sources').last
    if not source.evaluate('e=>e.open'):
        source.locator('summary').click()
    ref=source.locator('a.mcq-ref-page').last
    ref.wait_for()
    source.locator('.answer-study-link').wait_for()
    centre(source)
    yield ('Check the source',
           'Open Sources below the explanation. Tap a page number to read the book or Chapter summary to review the topic. Back to question returns you to the same line.',
           (58,119), [ref])

    go('?chapter=bank&review=1&today=1')
    review=control('.today-complete [data-mcq=review-todays-mistakes]')
    review.wait_for()
    yield ('Review your mistakes',
           'This score is for the set you just finished. Tap Review mistakes to try again. A correct answer clears the mistake and keeps your original score. Tap Next questions for a new set.',
           306, [(review,'below')])

    go('?stats=1#weak-spots')
    page.locator('#questions .directory-weak .topic-performance-row').first.wait_for()
    assert page.locator('#questions .directory-weak .topic-performance-row').count()==5
    assert not page.locator('#questions .directory-weak .all-topics').evaluate('e=>e.parentElement.open')
    weak=control('#questions [data-filter-list=weak]')
    assert weak.get_attribute('aria-pressed')=='true'
    # Keep both annotations above the fixed Start questions button.
    centre(control('#questions .directory-topic-line'))
    yield ('Practise your weak spots',
           'In Questions & progress, tap Weak spots. It shows up to five topics where mistakes could cost you the most marks. Tap a topic to retry its questions, or tap Start questions to retry them all. All topics keeps that order. Only rows with misses open a retry.',
           HEIGHT, [weak, control('#questions .directory-weak .topic-performance-row')])

    go('?stats=1')
    centre(control('#stats-overview'))
    yield ('Read your progress',
           'Your score is at the top of Questions & progress, the same ring as on Home. It shows your first-try score after ten past-exam questions. The bars show how many questions you’ve answered in each group.',
           (49,435), [control('#stats-overview .home-ring')])

    go('?tab=flashcards&order=due')
    page.locator('#flashcardReveal:visible,#flashcardCompletion:visible').first.wait_for()
    first=page.get_by_role('button',name='Learn 10 new cards')
    first.wait_for()
    yield ('Review flashcards',
           'In Practice, open Flashcards. Tap the count at the top to review up to ten due cards, oldest first. If nothing is due, tap Learn 10 new cards. Recall the answer before you tap Show answer. Then choose Again or Got it.',
           303, [(first,'above-right')])
    first.click()
    page.locator('#flashcardReveal:visible').click()
    page.locator('[data-flash-grade=know]:enabled').wait_for()

    go('?stats=1')
    control('#statsViewport [data-timed-test]').click()
    page.locator('[data-mcq=start]:enabled').wait_for()
    yield ('Create a timed test',
           'In Questions & progress, tap Create a test. Use Choose questions to narrow the list. Set the number of questions and tap Start timed test. Submit the test to get your score.',
           366, [control('[data-mcq=start]')])

    go('?stats=1')
    control('#statsViewport a[href*="simulation=1"]').click()
    control('[data-exam-sitting]').click()
    yield ('Sit a full past paper',
           'In Questions & progress, tap Full past papers. Choose a date and track. Check the time limit, then tap Start exam.',
           373, [control('.exam-start-card [type=submit]')])

    go('?tab=chapters')
    page.locator('#chapterSearch').fill('Falls')
    page.locator('#chapterResults .search-source').first.wait_for()
    page.wait_for_function("()=>{const s=document.querySelector('#chapterSearchStatus');return !s.hidden&&s.textContent.includes('matches')&&!s.textContent.includes('Searching')}")
    yield ('Search the reader',
           'Chapters lists chapters by number or by Exam yield. Exam yield counts past questions in your track, even with Practice on. To search, enter a chapter number, a topic such as Falls or an abbreviation. Tap a result to open its passage in the tab shown. Use the filters to search in the book, summaries, questions or tables.',
           420, [control('#chapterSearch')])

    go('?chapter=43s&focus=revision')
    page.locator('#chapterHeader .chapter-switch').wait_for()
    yield ('Read a chapter',
           'Choose a chapter in Chapters. Start with Revision for the main points. Tap Summary for more detail, Book for the full text or Questions to practise. When you open Summary from Revision, tap Back to Revision at the end of the section to return to your line. Sections at the bottom lists the headings of the page.',
           310, [(page.locator('#chapterHeader .chapter-switch a',has_text='Summary').first,'above')])

    go('?chapter=75s&focus=full')
    practice=control('#copy details.study-current-practice')
    practice.wait_for()
    centre(practice)
    assert practice.evaluate('e=>e.open')
    yield ('See what has changed since the book',
           'The book is what the exam asks. Where practice has moved on, a yellow Current practice box gives both. Exam is the answer the exam expects. Now is what is done today.',
           (70,150), [(practice.locator('summary').first,'above-right')])

    go('?chapter=58s&focus=revision')
    frame=control('#study-key-numbers .reading-table-frame')
    centre(frame.locator('summary').first)
    yield ('Open a table',
           'Tables with up to six rows open automatically. Tap the title to open or close a table. Full screen enlarges it. The bookmark saves it in Notebook. Where you see How to read, tap it for a short explanation.',
           313, [(frame.locator('.open-table').first,'left')])

    go('?chapter=59s&focus=full&chapterTop=1')
    control('#copy .open-table:visible').click()
    page.locator('#tableViewer[open]').wait_for()
    yield ('Compare columns',
           'In a full-screen table, tap Grid to compare values side by side. Use Fit to see the whole table or switch to Cards to read one row at a time.',
           410, [control('#tableViewer .table-views [data-layout=grid]')])

    go('?chapter=59&chapterTop=1')
    control('#copy .open-printed-table:visible').click()
    page.locator('#imageZoom.printed-table-viewer[open]').wait_for()
    yield ('Enlarge a printed table',
           'Tap Printed page beside a text table, or Full screen for a photograph. Use Next and Prev for extra pages. Tap Actual size to enlarge and Fit to see the whole page. Figures and question pictures open the same way with a tap. Turn the phone sideways for more room.',
           366, [(control('#imageZoom .zoom-actual'),'below-right')])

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
    yield ('Highlight a passage',
           'Hold a word, drag across the passage and lift your finger. Tap the highlight to add a note or remove it. Tap More to change the colour, underline or number the mark.',
           (38,HEIGHT), [marked])

    go('?tab=notebook')
    page.locator('#notebookSearch').wait_for()
    control('#notebookOrder [data-order=chapter]').click()
    page.locator('#notebookChapterList .nb-chapter-summary:visible').first.wait_for()
    for group in page.locator('#notebookChapterList>details[open]>summary').all():
        group.click()
    control('#notebookChapterList .nb-chapter-summary').click()
    mark=control('#notebookChapterList .nb-highlight a.nb-quote')
    mark.wait_for()
    yield ('Find a highlight',
           'Tap the notebook icon at the top. In Highlights, search for a word or choose a colour. Tap the text to return to the passage. Choose By chapter to browse by chapter.',
           390, [(mark,'below-right')])

    go('?chapter=drugs&via=practice')
    page.locator('#drugSearch').fill('Donepezil')
    drug=page.locator('summary',has_text='Donepezil').first
    drug.click()
    page.wait_for_timeout(450)
    yield ('Look up a medicine',
           'Tap Medicines in Practice. Type a name, or use the letters on the right. Tap the medicine for Israeli brands, book passages and questions.',
           411, [control('#drugSearch')])

    go('?tab=settings')
    yield ('Make the text easier to read',
           'Open Settings. Choose Small, Medium or Large, then pick the font and theme that feel comfortable on your phone. Device follows your phone’s theme.',
           337, [control('#sizeChoices [data-size=large]')])

    go('?tab=settings&panel=backup')
    save=control('#backupNotebook')
    restore=control('#restoreNotebook')
    centre(save)
    yield ('Back up your progress',
           'In Settings, go to Backup and tap Save file. On the new phone, open Backup, tap Restore and choose the file. Your answers and reading place transfer. Today and Next may start a different set. On iPhone, Safari and the Home Screen app keep separate notebooks. Save the backup from Safari to Files, then restore it in the Home Screen app.',
           228, [(save,'above-right'),restore])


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
<html lang="en"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self'; font-src 'self'; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Learn how to study chapters, answer exam questions, review flashcards and back up your Hazzard Reader notebook.">
<title>Reader guide \u2014 Hazzard Reader</title>
<link rel="icon" href="icons/hazzard-192.png">
<link rel="preload" href="fonts/noto-sans-latin-400.woff2" as="font" type="font/woff2" crossorigin>
<script src="js/standalone-display.js"></script>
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
 #guideSectionsButton {min-height:44px;color:var(--accent);background:transparent;border:0;font:600 var(--type-label)/1.2 var(--ui)}
  #chapterHeader {display:flex;align-items:center;justify-content:space-between;gap:6px;padding-inline-end:10px}
  .reader-standalone #chapterHeader .nav-page-title {position:static;flex:1;height:auto}
  .reader-standalone #chapterHeader h1 {font-size:var(--type-control)}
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
<header id="chapterHeader"><a id="navBack" href="./?home=1" aria-label="Back to Home"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg></a><div class="nav-page-title"><h1>Reader guide</h1></div><button type="button" id="guideSectionsButton" aria-label="Sections" title="Sections" aria-haspopup="dialog" aria-controls="guideSections"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01"/></svg></button></header>
<main class="guide-content">%(steps)s</main>
<ol hidden id="guideSectionsList" class="section-picker-list sheet-list">%(contents)s</ol>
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
            page.locator('[data-size=small]').click()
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
    page_html = PAGE.replace('%(contents)s',''.join(contents)).replace('%(steps)s',body)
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
