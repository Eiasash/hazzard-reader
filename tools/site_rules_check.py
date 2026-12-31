"""Release checks for the reader. Run the default command on a built checkout."""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Thread

if __package__:
    from .question_standard import us_hits
else:
    from question_standard import us_hits

ROOT = Path(__file__).resolve().parents[1]

# Owner, allowed implementation files, signatures, shared entry point.
OWNERS = [
    ('has he answered a question', ('js/mcq.js', 'js/stats.js', 'js/changed-questions.js', 'js/mcq-review.js', 'js/reader-storage.js', 'js/reader-backup.js'),
     r"'hazzard-mcq-(?:v1|log-v1|review-v1)'|localStorage\.getItem\((?:HazzardMCQ\.)?(?:KEY|LOG_KEY)\)|\bolderVersion\b|\b(?:const|let|function)\s+answered\b",
     'HazzardMCQ.answered (js/mcq.js), counts from HazzardStats.model().measure (js/stats.js)'),
    ('picking a question set', ('js/mcq.js', 'js/mcq-review.js'),
     r"Math\.random\(\)|\bshuffle\s*\(|\bonePerDecision\s*\(|\bseededRandom\s*\(|\bdrawToday\w*\s*\(|\b(?:overdue|next|today)Batch\s*\(|\bstartSet\s*\(|\bunansweredOf\s*\(",
     'HazzardMCQ.pick(kind, options) (js/mcq.js)'),
    ('showing a question explanation', ('js/question-explanation.js', 'js/chapter-content.js', 'js/mcq.js'),
     r"""['"]mcq-explanation['"]|class=\\?["']mcq-explanation\\?["']|mcq-option-explanation['"]|\bexplanationHTML\s*\(|\banswerOverview\s*\(|\bexplanationReviewHTML\s*\(|['"](?:Trap|Key note|Current practice|מלכודת|הערת מפתח)\s*:""",
     'HazzardMCQ.explanationSection / HazzardMCQ.finishExplanation (js/question-explanation.js)'),
    ('back and resume state', ('js/reading-companion.js', 'js/reader-app.js', 'js/reader-status.js'),
     r"history\.(?:replaceState|pushState)\s*\(|'hazzard-(?:last-screen-v1|screen-resume-v1)'|hazzard-tab-visits|hazzard-nav-trail",
     'HazzardScreenResume.keep / drop / push (js/reading-companion.js)'),
]

# Full-tree checks also work from an exported site. A reference adds the
# conservative review of ambiguous new uses, e.g. a generic getItem(KEY).
def _additions(root, base_ref):
    if not base_ref:
        return {}
    diff = subprocess.run(
        ["git", "diff", "--no-ext-diff", "--no-color", "--no-renames", "-U0", base_ref, "--", "js", "index.html"],
        cwd=root, check=True, capture_output=True, encoding="utf-8",
    ).stdout
    added = {}
    path = None
    for line in diff.splitlines():
        if line.startswith("+++ b/"):
            path = line[6:]
        elif line.startswith("+") and path:
            added.setdefault(path, set()).add(line[1:])
    return added


def _consumer(path, line, token):
    # These tokens also occur in consumers. They may never introduce a new
    # owner pattern in a release diff, even in a consumer.
    if token in ("let answered", "const answered"):
        return bool(re.search(r"\banswered\s*=\s*(?:0\b|null\b|\$\(|(?:list|scoredList)\.filter\()", line))
    if token == "localStorage.getItem(KEY)":
        return path in {"js/answer-highlight-view.js", "js/reader-whats-new.js", "js/study-plan.js"} or (
            path == "js/mcq-view.js" and "rawStore=" in line and "rawReview=" in line)
    if token == "onePerDecision(":
        return path == "js/mcq-view.js" and "function onePerDecision" not in line
    if token == "Math.random()":
        return path == "js/reading-companion.js" and "function makeId()" in line
    if path == "js/answer-highlight-view.js":
        return token.startswith("mcq-option-explanation") and ".mcq-option-explanation" in line or (
            token == "explanationHTML(" and "HazzardMCQ.explanationHTML(" in line)
    if path == "index.html" and token in ("'hazzard-last-screen-v1'", "history.replaceState("):
        return ("localStorage.getItem('hazzard-last-screen-v1')" in line or
                "history.replaceState(history.state,'',pageURL)" in line)
    return False


# Restrict the labels to UI. 'unsure' also names a legacy grade, and the
# highlight editor still has its own More button outside the reading controls.
RETIRED_LABELS = (
    r"Skip answered|Reshuffle|Undo answer|Hide question|Why did you miss it\??|Review intervals?|"
    r"Changed questions|Optional wording updates|Saved topics|Questions I reported|Private packs?|"
    r"More details?|Less details?|⋯"
)
RETIRED = re.compile(
    rf"""(?:>|["'])\s*(?:{RETIRED_LABELS})\s*(?=<|["'])"""
    r"""|(?:>|(?:title|aria-label|textContent)\s*=\s*["'])\s*(?:Unsure|Practice settings)\s*(?=<|["'])"""
    r"""|data-(?:mcq|sim|action)\s*=\s*["'](?:unsure|why-missed|miss-reason|menu|more|less|changed|review-intervals)["']"""
    r"""|(?:class|id)=["'](?:changed-questions|saved-topics|review-intervals|mcq-more|mcq-menu|mcq-unsure)\b""",
    re.I,
)


def _code(root, base_ref):
    faults = []
    added = _additions(root, base_ref)
    files = [root / "index.html", *sorted((root / "js").glob("**/*.js"))]
    for file in files:
        name = file.relative_to(root).as_posix()
        rules = [(re.compile(pattern), use) for _, owners, pattern, use in OWNERS if name not in owners]
        for num, line in enumerate(file.read_text(encoding="utf-8").splitlines(), 1):
            if line.lstrip().startswith(("//", "/*", "<!--")):
                continue
            for pattern, use in rules:
                for hit in pattern.finditer(line):
                    if line in added.get(name, ()) or not _consumer(name, line, hit[0]):
                        faults.append(f"OWNERS {name}:{num} use {use} instead of {hit[0]!r}")
            # Older release notes map previous names to prose, never to actions.
            if name == "js/reader-whats-new.js":
                line = line.replace("'updated questions':'Changed questions'", "")
            control = RETIRED.search(line)
            if control:
                faults.append(f"CONTROLS {name}:{num} retired control {control[0]!r}")
    for name, call in (
        ("js/study-home.js", r"HazzardStats\.progressCounts\s*\("),
        ("js/stats.js", r"M\(\)\.answered\s*\("),
        ("js/stats.js", r"\bmeasure\s*=\s*\w+\s*=>"),
        ("js/mcq-view.js", r"\bpick\s*\("),
        ("js/mcq-view.js", r"\bexplanationSection\s*\("),
        ("js/exam-simulation.js", r"\bexplanationSection\s*\("),
        ("js/reader-app.js", r"HazzardStats\.chapterMeasure\s*\("),
    ):
        if not re.search(call, (root / name).read_text(encoding="utf-8")):
            faults.append(f"OWNERS {name} missing shared call or definition {call}")
    return faults


def _teaching(root):
    # Questions (including official quotations) belong to question_standard.
    # Original Book transcription is not a localized teaching summary.
    chapters = root / "chapters"
    paths = {*chapters.glob("*_study.md"), chapters / "required_articles.md",
             *(root / "data/memory-aids").glob("*.json")}
    paths.update((root / "data/reader-cards").glob("*.json"))
    for name in ("memory-aids", "cram-key-numbers", "law-cards", "flashcards", "mistake-cards"):
        paths.add(root / f"data/{name}.json")
    faults = []
    for path in sorted(paths):
        raw = path.read_text(encoding="utf-8")
        if path.suffix == ".json":
            # Decode escaped text before checking the user-visible content.
            raw = json.dumps(json.loads(raw), ensure_ascii=False, indent=1)
        for number, line in enumerate(raw.splitlines(), 1):
            hits = us_hits(line)
            if hits:
                faults.append(f"US {path.relative_to(root).as_posix()}:{number} {', '.join(hits)}")
    return faults


# Inspect the real DOM after routing and font layout. HTML tables have a
# measurable row count. A printed image has a title but no machine-readable rows.
_INSPECT = r"""([view, retiredLabels]) => {
  const retired = new RegExp("^(?:" + retiredLabels + "|Unsure|Practice settings|More|Less|…|[.]{3})$", "i");
  const all = selector => [...document.querySelectorAll(selector)];
  const visible = e => e.checkVisibility({visibilityProperty: true}) && e.offsetWidth && e.offsetHeight;
  const faults = [], check = (ok, rule) => { if (!ok) faults.push(rule + ' on ' + view); };
  const sameRow = els => els.length && els.every(e => visible(e) &&
      Math.abs(e.getBoundingClientRect().top - els[0].getBoundingClientRect().top) <= 1);
  const text = e => e.textContent.trim();
  // Every question list has the same head: All, Not answered and Weak on one row, and one Filter line.
  const listHead = root => {
    const modes = all(root + ' [data-mode]').filter(visible);
    return ['all,unanswered,weak','all,unanswered,wrong,saved'].includes(modes.map(e => e.dataset.mode).join()) && sameRow(modes) &&
      modes.filter(e => e.ariaPressed === 'true').length === 1 &&
      all(root + ' .directory-filter-trigger').filter(visible).length === 1;
  };
  const controls = all('a,button,summary,[role=button]').filter(visible);
  for (const el of controls) {
    for (const label of [text(el), el.title, el.getAttribute('aria-label')]) {
      if (!label) continue;
      check(!retired.test(label.trim()),
            'CONTROLS unexpected ' + label.slice(0, 30));
    }
  }
  check(document.documentElement.scrollWidth <= innerWidth + 1, 'LAYOUT horizontal overflow');
  const split = HazzardRelease.version === 'v781';
  // Content-only releases may still carry the complete v782 Practice menu.
  const separate = !!document.querySelector('[data-pane=practice] .practice-pools + .practice-grid #practiceSaved');
  if (view === 'Home') {
    check(all('#appTabs [data-tab]').map(e => e.dataset.tab).join() === 'home,chapters,practice,tools',
          'ROUTES main navigation order');
    check(all('#desk [data-review-link]').length === 1 &&
          all('[data-pane=practice] [data-review-link]').length === 1 &&
          all('[data-review-link]').every(e => e.getAttribute('href') === '?chapter=bank&review=1&today=1'),
          'ROUTES Home and Practice must open the same Today set');
    if (!split) {
      check(!all('#desk [data-practice-due],#desk [data-today-overdue],#desk #homeAnsweredToday,#desk #homeRead,#desk #homeStudied').length,
            'ROUTES keep daily counts in Practice and detailed totals in Progress');
    }
  }
  if (view === 'Home' || (view === 'Progress' && !split)) {
    const scope = view === 'Home' ? '#desk' : '#statsViewport';
    const cards = all(scope + ' .home-progress-card');
    check(cards.length === 1 && all(scope + ' .home-ring').length === 1, 'ROUTES one progress card with one ring');
    if (!split) {
      check(all('.home-progress-card').length === 1 && cards[0]?.querySelectorAll('.home-bar').length === 2 &&
            cards[0].querySelector('#homeAnswered') && cards[0].querySelector('#homePractice'),
            'ROUTES one shared ring card with past and practice bars');
    }
  }
  if (view === 'Progress' && !split) {
    check(all('#questions').length === 1 && !all('#weak-spots,#saved,#stats-weak').length && listHead('#questions'),
          'ROUTES one questions panel with All, Not answered, Weak and one Filter line in Progress');
    if (!separate) {
      const parts = all('#statsViewport :is(#stats-overview,#questions,#stats-reading)');
      check(parts.map(e => e.id).join() === 'stats-overview,questions,stats-reading',
            'ROUTES progress card, then the one questions panel, then reading');
      const tests = all('#statsViewport a[href*="chapter=mock"]').filter(visible);
      check(tests.length === 2 && tests.filter(a => new URL(a.href).searchParams.has('simulation')).length === 1 &&
            tests.some(a => new URL(a.href).searchParams.has('n')), 'ROUTES one timed test and one full paper entry');
    }
  }
  if (view === 'Practice') {
    const links = all('[data-pane=practice] a[href]').filter(visible);
    const routes = links.map(e => {const url = new URL(e.href);url.searchParams.sort();return url.href;});
    check(links.length === new Set(routes).size, 'ROUTES duplicate Practice destination');
    if (!separate) {
      const questions = links.filter(a => {
        const p = new URL(a.href).searchParams;
        return p.has('stats') || p.has('browse') || p.get('chapter') === 'mock' ||
               (p.get('chapter') === 'bank' && !p.has('review'));
      });
      check(questions.length === 1 && questions[0].getAttribute('href') === '?stats=1',
            'ROUTES one entry for questions and progress');
    } else {
      const sources = links.filter(e => new URL(e.href).searchParams.has('browse'));
      check(sameRow(sources) && sources.map(e => new URL(e.href).searchParams.get('kind')).join() === 'past,practice',
            'ROUTES two side-by-side question sources');
      check(links.filter(e => new URL(e.href).searchParams.has('stats')).length === (split ? 2 : 1),
            'ROUTES Progress and Weak spots share one Practice entry after v781');
      for (const route of ['?stats=1', ...(split ? ['?stats=1#weak-spots'] : []), '?chapter=bank#saved', '?chapter=mock&n=20']) {
        check(links.filter(e => e.getAttribute('href') === route).length === 1, 'ROUTES one link to ' + route);
      }
    }
  }
  if (view === 'Chapters') {
    const rows = all('#chapterRows [data-chapter-row]');
    check(rows.length && rows.every(row => row.querySelectorAll('a,button').length === 1 &&
          row.querySelector('a.chapter-name')?.dataset.chapter === row.dataset.readingChapter),
          'ROUTES one direct link per chapter row');
  }
  if (['Revision','Summary','Book','Questions'].includes(view)) {
    const tabs = all('#chapterHeader .chapter-switch :is(a,button)');
    check(tabs.map(text).join() === 'Revision,Summary,Book,Questions' && sameRow(tabs) &&
          tabs.filter(e => e.hasAttribute('aria-current')).map(text).join() === view,
          'TABS four chapter views on one row with correct selection');
    check(!all('#copy .chapter-switch,#copy .study-view-tabs').some(visible), 'TABS duplicate switch');
  }
  if (['Revision','Summary','Book','Articles','Harrison','Law'].includes(view)) {
    const endFold = ':is([data-reading-extra=hams],.chapter-sources,.chapter-misprints,.earlier-text)';
    // The long tables of a law or an article may stand closed under their own article, never anywhere else.
    const lookup = ['Articles','Law'].includes(view) ? '#copy .law-lesson > details.reading-extra.reading-guide' : '#no-lookup';
    const media = all('#copy table,#copy img[alt],#copy .reading-table-frame > svg').filter(item =>
      visible(item) && (item.matches('table,svg') || /^(?:(?:Table|Figure)\b|Fig\.)/i.test(item.alt) ||
        !!item.closest('figure.reading-table-frame')));
    for (const fold of all('#copy details').filter(visible)) {
      const later = [];
      for (let sibling=fold.nextElementSibling; sibling; sibling=sibling.nextElementSibling) {
        if (visible(sibling)) later.push(sibling);
      }
      check(!fold.open && (fold.matches(lookup) || fold.matches(endFold) && later.every(e => e.matches(endFold))),
            'READING only closed end disclosures and closed article lookups in the reading column');
    }
    for (const guide of all('#copy [data-content-block="how-to-read"]')) {
      check(!visible(guide) || guide.matches('button') && text(guide),
            'READING guidance opens from a control below the media');
    }
    for (const item of media) {
      const box = item.closest('.reading-table-frame');
      const title = box?.querySelector(':scope > .reading-table-title');
      const subject = title?.querySelector('.reading-table-subject');
      // A table without a title of its own does not repeat the section title that stands right above it (Eias, 31.12.2026).
      const above = subject?.hidden && all('#copy :is(h2,h3,h4)').filter(h => visible(h) && !title.contains(h) &&
        h.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING).at(-1);
      check(subject && text(subject) && (visible(subject) || above && text(above) === text(subject)) &&
            (title.compareDocumentPosition(item) & Node.DOCUMENT_POSITION_FOLLOWING) &&
            title.querySelector('.open-table[aria-label],.open-printed-table[aria-label]'),
            'MEDIA visible title before content and full-screen action');
      if (item.tagName !== 'TABLE' || !box) continue;
      // The strip that names a printed group of rows is not a row of its own.
      const rows = [...item.tBodies].flatMap(body => [...body.rows]).filter(row => !row.hasAttribute('data-group-band'));
      const more = box.querySelector('.reading-more-rows');
      const expanded = box.hasAttribute('data-expanded');
      // Summary and Revision may show up to twelve rows whole; a longer table there then names the rows that it hides
      // (Eias, 31.12.2026: he took six rows for the whole table). A table of the Book page stands whole (Eias, 31.12.2026).
      const study = /\ds$/.test(document.querySelector('#copy')?.dataset.chapterId || '');
      const shown = rows.filter(row => visible(row)).length;
      const hides = rows.length - shown;
      check(rows.length > 0 && !item.closest('details.reading-table') &&
            parseFloat(getComputedStyle(item).borderTopWidth) >= 1 &&
            (view === 'Book' && !hides || rows.length <= 8 || study && rows.length <= 12 && !hides || more && (expanded || text(more).includes(String(rows.length)) ||
             study && text(more).includes(String(hides)) && /:\s*\S/.test(text(more)))),
            'TABLES open bordered grid with full count on longer tables');
      check(view === 'Book' && !hides || rows.every((row,i) => !!visible(row) === (expanded || rows.length <= 8 || i < 6)) ||
            study && rows.every((row,i) => !!visible(row) === (expanded || rows.length <= 12 || i < 8)),
            'TABLES show all through eight rows, otherwise six until opened (Summary and Revision: twelve, otherwise eight)');
    }
  }
  if (['Questions','Directory','Filter'].includes(view)) {
    const root = view === 'Questions' ? '#mcqViewport' : '#statsViewport #questions';
    const sheet = root + ' .directory-filter-sheet';
    const sources = all(sheet + ' .source-toggles button');
    check(sources.map(b => b.dataset.kind).join() === 'past,practice' && sources.some(b => b.ariaPressed === 'true'),
          'ROUTES two question sources with one or both selected');
    if (view === 'Filter') {
      for (const selector of ['.source-toggles button', '[data-track]', '[data-picture]',
                              '.directory-topic-line:not(.directory-year-line)', '.directory-year-line', '.directory-filter-done']) {
        check(all(sheet + '[open] ' + selector).some(visible), 'ROUTES missing bank filter ' + selector);
      }
    } else {
      check(listHead(root), 'ROUTES All, Not answered, Weak and one Filter line above the list');
      check(all(root + ' .directory-start').filter(visible).length === 1, 'ROUTES one Start questions link');
    }
    if (view === 'Directory') {
      check(location.hash === '#questions' && location.search.includes('stats=1'),
            'ROUTES old bank link opens the full question list');
    }
  }
  if (['Today','Feedback','Exam'].includes(view)) {
    const buttons = all('#mcqViewport :is(.mcq-actions,.sim-actions) > button').filter(visible);
    check(buttons.map(text).join() === 'Previous,Next question' && sameRow(buttons) &&
          Math.abs(buttons[0].offsetWidth - buttons[1].offsetWidth) <= 1 &&
          buttons[0].offsetWidth * 2 >= buttons[0].parentElement.clientWidth * 0.9 &&
          buttons[0].parentElement.parentElement.matches('#mcqViewport') &&
          ['auto','scroll'].includes(getComputedStyle(buttons[0].parentElement.parentElement).overflowY) &&
          getComputedStyle(buttons[0].parentElement).position === 'sticky',
          'NAV Previous and Next question share the scrollable row equally');
    check(!all('#mcqViewport [data-today-overdue]').length, 'ROUTES overdue action inside a question set');
  }
  return [...new Set(faults)];
}"""

class _LocalReader(SimpleHTTPRequestHandler):
    def log_message(self, *_):
        pass


def _views(page, size):
    faults = []

    def visit(view, url=None, ready=None):
        if url:
            page.evaluate("""async url => {
                await Promise.race([HazzardRouter.go(url),
                    new Promise((_, reject) => setTimeout(() => reject(Error('Route timed out ' + url)), 12000))]);
                await document.fonts.ready;
                await new Promise(requestAnimationFrame);
            }""", url)
        if ready:
            page.locator(ready).first.wait_for(state="visible")
        faults.extend(f"{message} ({size})" for message in page.evaluate(_INSPECT, [view, RETIRED_LABELS]))

    visit("Settings", "?tab=settings", "#sizeChoices")
    page.locator(f'#sizeChoices [data-size="{size}"]').click()
    if page.locator("html").get_attribute("data-text-size") != size:
        faults.append(f"CONTROLS could not select {size}")
    visit("Home", "?home=1", "#desk .home-ring")
    shared = page.locator("#desk .home-progress-card").element_handle()
    visit("Practice", "?practice=1", "#openStatistics")
    visit("Progress", "?stats=1", "#stats-overview")
    if not page.evaluate("""card => HazzardRelease.version === 'v781' ||
            card === document.querySelector('#statsViewport .home-progress-card')""", shared):
        faults.append(f"ROUTES Home and Progress must reuse the same score card ({size})")
    visit("Saved", "?chapter=bank#changed",
          "#questions :is(.directory-filter-trigger[data-saved],.question-modes [data-filter-list=saved][aria-pressed=true])")
    if page.evaluate("location.hash") != "#saved":
        faults.append("ROUTES legacy changed route must resolve to Saved")
    visit("Chapters", "?tab=chapters", "#chapterRows .chapter-name")
    # One ordinary chapter covers both text tables and scanned plates.
    visit("Revision", "?chapter=43s")
    visit("Summary", "?chapter=43s&focus=full")
    visit("Book", "?chapter=43")
    visit("Law", "?chapter=law")
    visit("Articles", "?chapter=articles")
    visit("Harrison", "?chapter=H382s")
    visit("Questions", "?chapter=43s&view=questions", ".directory-question")
    visit("Directory", "?chapter=bank&browse=1&kind=past", ".directory-question")
    # The sources stand in the Filter sheet. Toggle the last active one, then add a source and turn the old one off.
    directory = "#statsViewport #questions"
    sheet = directory + " .directory-filter-sheet"
    page.locator(directory + " .directory-filter-trigger").click()
    visit("Filter", ready=sheet + " .directory-filter-done")
    buttons = page.locator(sheet + " .source-toggles button")
    for choice, wanted in (("past", ["past"]), ("practice", ["past", "practice"]), ("past", ["practice"])):
        page.locator(f"{sheet} .source-toggles [data-kind={choice}]").click()
        if buttons.evaluate_all("els => els.filter(e=>e.ariaPressed==='true').map(e=>e.dataset.kind)") != wanted:
            faults.append(f"ROUTES invalid question-source toggle after {choice} ({size})")
    page.locator(sheet + " .directory-filter-done").click()
    visit("Directory practice", "?chapter=bank&browse=1&kind=practice", "#questions .directory-question")
    if not page.locator("#questions [data-kind=practice][aria-pressed=true]").count():
        faults.append(f"ROUTES lost legacy practice source ({size})")
    visit("Today", "?chapter=bank&review=1&today=1", "#mcqViewport [data-option]")
    page.locator("#mcqViewport [data-option]").first.click()
    visit("Feedback", ready="#mcqViewport .mcq-explanation")
    page.evaluate("() => HazzardRouter.go('?chapter=mock&simulation=1')")
    page.locator("[data-exam-sitting]").first.click()
    page.locator(".exam-start-card [type=submit]").click()
    visit("Exam", ready=".sim-actions [data-sim=next]")
    return faults



# Exercise the two actual render paths: answer buttons and explanation headings.
# Compare their DOM text literally, including invisible bidi marks. A pending
# source header can still be rendered correctly, so no ID is skipped here.
_HEADING_BATCH = r"""async (questions, start) => {
  const m = HazzardMCQ, host = document.createElement('div'), failures = [];
  const live = document.querySelector('#mcqViewport .mcq-question');
  const rtl = [];
  let count = 0, shuffled = 0;
  for (const q of questions.slice(start, start + 120)) {
    const order = m.optionOrder(q);
    if (order.some((index, n) => index !== n)) shuffled++;
    host.innerHTML = m.optionRowsHTML({q, order}) + m.explanationSection(q, order);
    const section = host.querySelector('.mcq-explanation');
    m.finishExplanation(section, q, order);
    const buttons = host.querySelectorAll('.mcq-option[data-option]');
    const blocks = section.querySelectorAll('.mcq-option-explanation');
    if (buttons.length !== q.o.length || blocks.length !== q.o.length ||
        order.length !== q.o.length || new Set(order).size !== q.o.length) {
      failures.push(q.id + ' option coverage');
      continue;
    }
    const script = m.questionScript(q);
    if (section.dir === 'rtl') rtl.push({id:q.id, section, blocks});
    for (const [position, index] of order.entries()) {
      const button = buttons[position], block = blocks[position];
      const heading = block.querySelector('.mcq-option-lead:not(.answer-option-original),.answer-option-alias');
      const icon = block.querySelector('.mcq-explanation-icon');
      const letter = heading?.querySelector('.mcq-option-letter'), name = letter?.nextElementSibling;
      const label = button.querySelector('.mcq-letter')?.textContent;
      // The Markdown wrapper leaves a newline outside a lone paragraph.
      // Read the paragraph itself without stripping any marks or punctuation.
      const choice = button.querySelector('.mcq-mixed');
      const expected = (choice?.querySelector(':scope > p:only-child') || choice)?.textContent;
      const reason = block.querySelector('.mcq-option-rationale');
      const issue = button.dataset.option !== String(index) || block.dataset.optionIndex !== String(index) ? 'order' :
          !name || !expected || name.textContent !== expected ? 'choice text' :
          !label || letter.textContent.trim() !== label + '.' || label !== script.letters[position] ? 'letter' :
          icon?.textContent !== label || !block.classList.contains(q.accepted.includes(index) ? 'correct' : 'wrong') ? 'mark' :
          heading.dir !== HazzardChapterContent.textDir(name.textContent) ? 'direction' :
          !reason?.textContent.trim() ? 'missing rationale' : '';
      if (issue) failures.push(q.id + ' option ' + (position + 1) + ' ' + issue);
      count++;
    }
  }
  // A detached tree reports zero for every column. Lay out one batch in the
  // real phone question container and compare CSS pixels after the fonts load.
  live.replaceChildren(...rtl.map(item => item.section));
  await document.fonts.ready;
  for (const {id, blocks} of rtl) {
    let first;
    for (const block of blocks) {
      const lead = block.querySelector('.mcq-option-lead:not(.answer-option-original),.answer-option-alias');
      const icon = block.querySelector(':scope > .mcq-explanation-icon');
      const reason = block.querySelector('.mcq-option-reason');
      if (!lead || !icon || !reason) continue; // Missing content was reported above.
      const body = reason.getBoundingClientRect(), mark = icon.getBoundingClientRect();
      const column = (mark.left + mark.right) / 2;
      first ??= {body, column};
      const issue = !body.width || !mark.width ? 'unmeasurable block' :
          [block, lead.parentElement].some(el => getComputedStyle(el).direction !== 'rtl') ? 'block direction' :
          Math.abs(body.left - first.body.left) > 0.5 || Math.abs(body.right - first.body.right) > 0.5 ? 'rationale indent' :
          Math.abs(column - first.column) > 0.5 ? 'marker column' : '';
      if (issue) failures.push(id + ' option ' + block.dataset.optionIndex + ' ' + issue);
    }
  }
  live.replaceChildren();
  return {count, shuffled, hebrew:rtl.length, failures};
}"""


def _headings(page, root):
    page.goto(page.url.split("?", 1)[0] + "?chapter=bank&browse=1&kind=past")
    page.locator("#mcqViewport .directory-question:visible").first.click()
    page.locator("#mcqViewport .mcq-question .mcq-options").first.wait_for()
    bank = json.loads((root / "data/mcq/all.json").read_text(encoding="utf-8"))
    expected = {q["id"]: len(q["o"]) for q in bank if
                not q.get("retired") and q.get("optionRationales") and q.get("explanationParts")}
    questions = page.evaluate_handle("""async () => (await HazzardQuestionData.full())
        .filter(q => !q.retired && q.optionRationales?.length && q.explanationParts?.length)""")
    served = questions.evaluate("qs => qs.map(q => [q.id, q.o.length])")
    if not expected or len(served) != len(expected) or dict(served) != expected:
        return ["HEADINGS structured served IDs or option counts differ from the canonical bank"]
    count = shuffled = hebrew = 0
    failures = []
    for start in range(0, len(served), 120):
        result = questions.evaluate(_HEADING_BATCH, start)
        failures.extend("HEADINGS " + f for f in result["failures"])
        count += result["count"]
        shuffled += result["shuffled"]
        hebrew += result["hebrew"]
    if not hebrew:
        failures.append("HEADINGS no Hebrew items measured")
    if count != sum(expected.values()) or not shuffled:
        failures.append("HEADINGS incomplete option coverage or no shuffled questions")
    print(f"Rendered {count} headings on {len(served)} served items, {shuffled} shuffled, "
          f"{hebrew} Hebrew layouts, {len(failures)} findings",
          flush=True)
    return failures


def rendered_headings_required(root, base_ref):
    """A new rule, bank or renderer must show that every structured item still renders."""
    if not base_ref:
        return False
    files = ["data/mcq/all.json", "tools/question_standard.py", "tools/site_rules_check.py",
             "tools/site_rules_fixture.js", "js/question-explanation.js", "js/mcq.js",
             "js/mcq-view.js", "js/chapter-content.js", "js/reader-markdown.js",
             "js/exam-simulation.js", "js/question-data.js", "tools/generate_question_data.py",
             "css/mcq.css", "css/reader-overhaul.css", "css/reader-navigation.css"]
    diff = subprocess.run(["git", "diff", "--no-ext-diff", "--name-only", base_ref, "--", *files],
                          cwd=root, check=True, capture_output=True, encoding="utf-8")
    return bool(diff.stdout.strip())


def check_rendered_headings(root=ROOT):
    """Run just the rendered-bank check for external vetting."""
    return _browser(Path(root).resolve(), headings=True, headings_only=True)


class _Server(ThreadingHTTPServer):
    # The default queue of 5 lets Windows refuse a script of a busy page load.
    request_queue_size = 128


def _browser(root, *, headings=False, headings_only=False):
    from playwright.sync_api import sync_playwright

    faults = []
    fixture = Path(__file__).with_name("site_rules_fixture.js").read_text(encoding="utf-8")
    # Bind only to loopback. Each page gets a fresh, non-persistent profile.
    handler = partial(_LocalReader, directory=str(root))
    with _Server(("127.0.0.1", 0), handler) as server, sync_playwright() as pw:
        Thread(target=server.serve_forever, daemon=True).start()
        try:
            browser = pw.chromium.launch(channel="chrome", headless=True)
            cases = [] if headings_only else ["counts", "small", "medium"]
            if headings:
                cases.append("headings")
            for case in cases:
                page = browser.new_page(viewport={"width": 360, "height": 700}, device_scale_factor=3,
                                        is_mobile=True, has_touch=True, color_scheme="light", service_workers="block")
                page.set_default_timeout(10000)
                page.on("pageerror", lambda e: faults.append(f"RUNTIME {e}"))
                lost = []
                page.on("requestfailed", lambda r, lost=lost: lost.append(f"{r.url.rsplit('/', 1)[-1]} {r.failure}"))
                try:
                    page.goto(f"http://127.0.0.1:{server.server_port}/?stats=1")
                    page.locator("#stats-overview").wait_for()
                    if case == "headings":
                        faults.extend(_headings(page, root))
                    elif case == "counts":
                        faults.extend(page.evaluate(fixture))
                    else:
                        faults.extend(_views(page, case))
                except Exception as exc:
                    faults.append(f"RUNTIME {case} {exc}" + (f" Not loaded: {lost[:4]}" if lost else ""))
                finally:
                    page.close()
            browser.close()
        finally:
            server.shutdown()
    return faults


def check(root=ROOT, *, browser=True, base_ref=None, rendered_headings=None):
    """Return all findings. Missing files, invalid input and unavailable checks fail closed."""
    root = Path(root).resolve()
    faults = []
    try:
        faults.extend(_code(root, base_ref))
        faults.extend(_teaching(root))
        if browser:
            required = rendered_headings_required(root, base_ref)
            faults.extend(_browser(root, headings=required or bool(rendered_headings)))
    except Exception as exc:
        faults.append(f"Could not finish site rules ({type(exc).__name__}) {exc}")
    return faults


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=ROOT)
    parser.add_argument("--base-ref", help="also check added owner signatures against this Git ref")
    parser.add_argument("--source-only", action="store_true", help="build stage only, skips Chrome and counting fixtures")
    parser.add_argument("--rendered-headings", action="store_true", help="force full structured-bank heading checks")
    args = parser.parse_args()
    if args.source_only and args.rendered_headings:
        parser.error("--rendered-headings requires Chrome")
    faults = check(args.root, browser=not args.source_only, base_ref=args.base_ref,
                   rendered_headings=args.rendered_headings)
    for line in faults:
        print(line)
    scope = "source" if args.source_only else "source, counts and Chrome"
    print(f"Site rules ({scope}) " + ("FAIL" if faults else "PASS"))
    return int(bool(faults))


if __name__ == "__main__":
    sys.exit(main())
