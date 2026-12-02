/* The outline follows the rendered edition, including the Study disclosures. */
window.HazzardSections = (() => {
  const headings = 'h1,h2,h3,h4,h5,h6';
  const cardTitles = '.law-cards > summary,.law-card > summary,#memory-aids > summary,#chapter-cram > summary';
  let targets, land, refreshHeading = () => {}, gesturesInstalled = false, dragState = null;

  function setSheetExpanded(panel, expanded) {
    if (!panel) return;
    panel.dataset.expanded = String(Boolean(expanded));
    const btn = document.getElementById('panelExpand');
    if (btn) {
      btn.setAttribute('aria-expanded', String(Boolean(expanded)));
      btn.setAttribute('aria-label', expanded ? 'Collapse panel' : 'Expand panel');
    }
    window.dispatchEvent(new Event('resize'));
  }

  function closeSheet() {
    document.getElementById('closePanel')?.click();
  }

  function installSheetGestures() {
    if (gesturesInstalled) return;
    const panel = document.getElementById('panel');
    if (!panel) return;
    gesturesInstalled = true;

    const isContents = () => panel.open && panel.dataset.currentPane === 'contents' && panel.dataset.primary !== 'true';
    const contentsPane = () => panel.querySelector('[data-pane="contents"]');

    panel.addEventListener('touchstart', event => {
      dragState = null;
      if (!isContents() || event.touches.length !== 1) return;
      const t = event.touches[0];
      const pane = contentsPane();
      dragState = {
        inHeader: !!event.target.closest?.('.dialog-head'),
        pane,
        startX: t.clientX,
        startY: t.clientY,
        startTime: performance.now(),
        startScrollTop: pane ? pane.scrollTop : 0,
        wasExpanded: panel.dataset.expanded === 'true',
        axisLocked: null
      };
    }, {passive: true});

    panel.addEventListener('touchmove', event => {
      if (!dragState || !isContents() || event.touches.length !== 1) { dragState = null; return; }
      const t = event.touches[0];
      const dx = t.clientX - dragState.startX;
      const dy = t.clientY - dragState.startY;
      if (!dragState.axisLocked && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
        dragState.axisLocked = Math.abs(dy) >= Math.abs(dx) * 1.1 ? 'y' : 'x';
      }
      if (dragState.axisLocked === 'x') { dragState = null; return; }
      if (dragState.axisLocked === 'y') {
        if (dragState.inHeader && event.cancelable) event.preventDefault();
        else if (dragState.startScrollTop <= 2 && dy > 0 && event.cancelable) event.preventDefault();
      }
    }, {passive: false});

    panel.addEventListener('touchend', event => {
      const drag = dragState;
      dragState = null;
      if (!drag || !isContents()) return;
      const t = event.changedTouches?.[0];
      if (!t) return;
      const dx = t.clientX - drag.startX;
      const dy = t.clientY - drag.startY;
      const dt = Math.max(1, performance.now() - drag.startTime);
      if (Math.abs(dy) < 36 || Math.abs(dy) <= Math.abs(dx) * 1.2) return;
      if (dy <= -36) {
        if (drag.inHeader || !drag.wasExpanded || (drag.pane && drag.pane.scrollTop <= 2)) {
          if (!drag.wasExpanded) {
            setSheetExpanded(panel, true);
            if (event.cancelable) event.preventDefault();
          }
        }
      } else if (dy >= 36) {
        if (drag.inHeader || drag.startScrollTop <= 2) {
          if (drag.wasExpanded) {
            const fullDismissThrow = dy >= 360 && dy / dt >= 1.8;
            if (fullDismissThrow) closeSheet();
            else setSheetExpanded(panel, false);
          } else {
            closeSheet();
          }
          if (event.cancelable) event.preventDefault();
        }
      }
    }, {passive: false});

    panel.addEventListener('touchcancel', () => { dragState = null; }, {passive: true});

    let pointerDrag = null;
    panel.addEventListener('pointerdown', event => {
      if (event.pointerType === 'touch' || event.button !== 0 || !isContents()) return;
      if (!event.target.closest?.('.dialog-head')) return;
      pointerDrag = {
        startX: event.clientX,
        startY: event.clientY,
        startTime: performance.now(),
        wasExpanded: panel.dataset.expanded === 'true'
      };
    });
    panel.addEventListener('pointerup', event => {
      if (!pointerDrag || event.pointerType === 'touch') { pointerDrag = null; return; }
      const drag = pointerDrag;
      pointerDrag = null;
      if (!isContents()) return;
      const dx = event.clientX - drag.startX;
      const dy = event.clientY - drag.startY;
      const dt = Math.max(1, performance.now() - drag.startTime);
      if (Math.abs(dy) < 36 || Math.abs(dy) <= Math.abs(dx) * 1.2) return;
      if (dy <= -36 && !drag.wasExpanded) {
        setSheetExpanded(panel, true);
      } else if (dy >= 36) {
        if (drag.wasExpanded) {
          const fullDismissThrow = dy >= 360 && dy / dt >= 1.8;
          if (fullDismissThrow) closeSheet();
          else setSheetExpanded(panel, false);
        } else {
          closeSheet();
        }
      }
    });
  }

  function jump(id) {
    const heading = targets?.get(id) || (id === 'chapter-cram' || id === 'study-key-numbers' ? document.getElementById(id) : null);
    if (!heading) return false;
    if (heading.tagName === 'DETAILS') heading.open = true;
    if (heading.tagName === 'SUMMARY' && heading.parentElement?.tagName === 'DETAILS') heading.parentElement.open = true;
    const cram = heading.closest('.study-cram'); if (cram) cram.open = true;
    const numbers = heading.closest('.study-numbers'); if (numbers) numbers.open = true;
    land(heading);
    if (!heading.matches('summary,[tabindex]')) {
      heading.tabIndex = -1;
      heading.addEventListener('blur', () => heading.removeAttribute('tabindex'), {once: true});
    }
    heading.focus({preventScroll: true});
    return true;
  }

  function sectionNodes(copy) {
    // Source cards and study Memory aids belong in the chapter outline.
    return [...copy.querySelectorAll(headings + ',' + cardTitles)].filter(node => {
      if (node.closest('.sr-only,[hidden]')) return false;
      if (node.matches('#chapter-cram > summary') && node.parentElement?.querySelector('#memory-aids')) return false;
      return !node.closest('[data-reader-metadata]') || node.closest('.law-cards,#memory-aids,#chapter-cram');
    });
  }

  // Sub-sections and the Cram card titles fold under their parent row. Closed by default,
  // except the group holding the current section. The reader's own choices are kept in
  // this chapter's place record (hazzard-place-v1): sheetOpen / sheetClosed with their own
  // times (sheetTimes per group, sheetAt for the latest). Only a tap on a group writes them;
  // position saves carry them over as stored.
  const PLACE_KEY = 'hazzard-place-v1';
  let groupChapter = '', groupTitle = () => '', groupOpen = new Set(), groupClosed = new Set(), activeGroupKey = null;
  // Keyed by the heading id, so two sections with the same title (treatment, treatment-2) stay independent.
  const groupKey = row => row.heading.matches('#chapter-cram > summary,#memory-aids > summary') ? 'cram' : 'sec:' + row.heading.id;
  function readPlaces() { try { const v = JSON.parse(localStorage.getItem(PLACE_KEY) || '{}'); return v && typeof v === 'object' && !Array.isArray(v) ? v : null; } catch { return null; } }
  function readGroupState() {
    const p = readPlaces()?.chapters?.[groupChapter];
    groupOpen = new Set(Array.isArray(p?.sheetOpen) ? p.sheetOpen : []);
    groupClosed = new Set(Array.isArray(p?.sheetClosed) ? p.sheetClosed : []);
  }
  function loadGroupState(chapter, title) {
    groupChapter = chapter; groupTitle = title || (() => ''); activeGroupKey = null;
    readGroupState();
  }
  function saveGroupChoice(key, open) {
    const all = readPlaces();
    if (!all) return false; // an unreadable record stays untouched for recovery
    all.chapters = all.chapters && typeof all.chapters === 'object' ? all.chapters : {};
    // The first choice on a page with no saved place yet creates a valid entry at the top of the
    // chapter with time 0, so any real reading position (here or in a backup) still wins.
    const entry = all.chapters[groupChapter] ||= {chapter: groupChapter, title: String(typeof groupTitle === 'function' ? groupTitle() : groupTitle), unit: null, snippet: '', ratio: 0, at: 0};
    // Start from what is stored now (another tab may have changed a different group).
    const opened = new Set(Array.isArray(entry.sheetOpen) ? entry.sheetOpen : []), closed = new Set(Array.isArray(entry.sheetClosed) ? entry.sheetClosed : []);
    if (open) { opened.add(key); closed.delete(key); } else { closed.add(key); opened.delete(key); }
    delete entry.sheetOpen; delete entry.sheetClosed;
    if (opened.size) entry.sheetOpen = [...opened];
    if (closed.size) entry.sheetClosed = [...closed];
    // Each group keeps the time of its own last tap (sheetTimes), so a backup restore merges
    // group by group and an unrelated choice made on another device survives.
    const now = Date.now(), times = entry.sheetTimes && typeof entry.sheetTimes === 'object' && !Array.isArray(entry.sheetTimes) ? {...entry.sheetTimes} : {};
    // A record from before sheetTimes: its other groups keep their old time, not this tap's.
    const old = Number.isFinite(entry.sheetAt) ? entry.sheetAt : 0;
    for (const k of [...opened, ...closed]) if (!Number.isFinite(times[k])) times[k] = old;
    entry.sheetTimes = {...times, [key]: now};
    entry.sheetAt = now;
    groupOpen = opened; groupClosed = closed;
    try { (window.HazzardStorage?.setItem || localStorage.setItem.bind(localStorage))(PLACE_KEY, JSON.stringify(all)); return true; } catch { return false; }
  }
  function setGroupOpen(group, open) {
    group.classList.toggle('is-open', open);
    group.querySelector(':scope > .section-group-head > .section-group-toggle')?.setAttribute('aria-expanded', String(open));
    const main = group.querySelector(':scope > .section-group-head > [data-group-toggle]');
    if (main) main.setAttribute('aria-expanded', String(open));
    const kids = group.querySelector(':scope > .section-group-children');
    if (kids) kids.hidden = !open;
  }
  function applyGroups(root) {
    readGroupState(); // a restore or another tab may have changed the stored choices
    for (const group of root?.querySelectorAll('.section-group') || []) {
      const key = group.dataset.groupKey;
      setGroupOpen(group, groupOpen.has(key) || (key === activeGroupKey && !groupClosed.has(key)));
    }
  }
  function toggleGroup(event) {
    const btn = event.target.closest('.section-group-toggle,[data-group-toggle]');
    if (!btn) return;
    const group = btn.closest('.section-group'), key = group?.dataset.groupKey;
    if (!key) return;
    event.preventDefault();
    const open = !group.classList.contains('is-open');
    saveGroupChoice(key, open);
    for (const root of document.querySelectorAll('.section-picker-list,#readerSectionOutline > ul')) {
      for (const g of root.querySelectorAll('.section-group')) if (g.dataset.groupKey === key) setGroupOpen(g, open);
    }
  }

  function makeList(rows, existing = new Map(), copyLang = '') {
    const flat = document.createDocumentFragment();
    const chapterTitle=rows.find(row=>row.heading.tagName==='H1');
    const items = [];
    for (const row of rows) {
      if(row===chapterTitle){existing.get(row.heading.id)?.remove();continue;}
      const item = existing.get(row.heading.id) || document.createElement('li');
      const button = item.querySelector('button') || document.createElement('button');
      const name = document.createElement('bdi'), count = document.createElement('span');
      name.textContent = row.title;
      count.className = 'section-exam-count';
      count.textContent = '';
      count.setAttribute('aria-label', 'Loading official exam count');
      const isHe = copyLang === 'he' || /^[^A-Za-z]*[\u05d0-\u05ea]/.test(row.title);
      button.type = 'button';
      button.dir = isHe ? 'rtl' : 'auto';
      item.dir = isHe ? 'rtl' : 'auto';
      button.dataset.jump = row.heading.id;
      button.className = 'reader-section-link';
      button.replaceChildren(name, count);
      item.className = row.level > 2 ? 'section-nested' : '';
      item.replaceChildren(button);
      items.push({row, item, button});
      row.counts.push(count);
    }
    for (let i = 0; i < items.length; i++) {
      const {row, item, button} = items[i];
      const kids = [];
      if (row.level <= 2) while (i + 1 < items.length && items[i + 1].row.level > 2) kids.push(items[++i]);
      if (!kids.length) { flat.append(item); continue; }
      const key = groupKey(row), cram = key === 'cram';
      const head = document.createElement('div'), toggle = document.createElement('button'), nested = document.createElement('ul');
      head.className = 'section-group-head';
      toggle.type = 'button';
      toggle.className = 'section-group-toggle';
      toggle.setAttribute('aria-label', (cram ? 'Cram cards' : 'Sub-sections') + ' of ' + row.title);
      if (cram) {
        // The Cram group is one row that opens to its card titles.
        delete button.dataset.jump;
        button.dataset.groupToggle = '';
        toggle.tabIndex = -1;
        toggle.setAttribute('aria-hidden', 'true');
      }
      nested.className = 'section-group-children';
      // Inherit the group's indentation edge; each label keeps its own bidi isolation.
      for (const kid of kids) {
        kid.item.removeAttribute('dir');
        kid.button.removeAttribute('dir');
        nested.append(kid.item);
      }
      head.append(toggle, button);
      item.className = 'section-group';
      item.dataset.groupKey = key;
      item.replaceChildren(head, nested);
      flat.append(item);
      setGroupOpen(item, false);
    }
    return flat;
  }

  async function officialCounts(copy, chapter, rows) {
    const base = /^(?:\d+|law)s$/.test(chapter) ? chapter.slice(0, -1) : chapter;
    const special = base === 'law' || base === 'articles';
    let data, official, specialIds = [];
    if (!special && /^\d+$/.test(base) && window.HazzardHomeSummary) {
      data = await HazzardEvidence.forChapter(base);
      official = new Set(Object.keys(data.questions || {}));
    } else {
      const [ev, catalog, ids] = await Promise.all([
        HazzardEvidence.load(), HazzardQuestionData.catalog(),
        special ? HazzardMCQ.preload().then(([, , , collections]) => base === 'law' ? collections.israeliLawEthics.ids : (collections.suppliedArticles?.ids || [])) : []
      ]);
      data = ev;
      specialIds = ids;
      official = new Set(catalog.filter(q => q.kind === 'past' && !q.retired && data.questions[q.id]).map(q => q.id));
    }
    const members = new Set(special ? specialIds : HazzardEvidence.studyIds(data, base));
    const title = rows.find(row => row.heading.tagName === 'H1');
    const byHeading = new Map(rows.map(row => [row.heading, row]));
    const badges = new Map(), linked = new Map(), printed = new Map(), cited = new Map();
    const pages = new Map();
    for (const id of official) {
      const entry = data.questions[id];
      if (!special && entry.chapters.includes(base)) members.add(id);
      if (special || entry.status !== 'resolved' || Number(entry.sitting.slice(0, 4)) < 2023) continue;
      for (const source of entry.pages) {
        if (!source.available || String(source.readerChapter || source.chapter) !== base) continue;
        members.add(id);
        if (!pages.has(source.page)) pages.set(source.page, new Set());
        pages.get(source.page).add(id);
      }
    }

    const legacyStudy = chapter !== base && !special && !copy.querySelector('[data-exam-ids],[data-exam-page]');
    const scan = [headings, cardTitles, 'a[href*="q="]', 'a[id^="p"]'];
    if (legacyStudy) scan.push('p,li');
    let section = title;
    function record(map, id) {
      if (!map.has(id)) map.set(id, new Set());
      map.get(id).add(section);
    }
    for (const node of copy.querySelectorAll(scan.join(','))) {
      const row = byHeading.get(node);
      if (row) { section = row; continue; }
      if (section && node.matches('a[href*="q="]') && node.closest('.chapter-exam-membership')) {
        const id = new URL(node.href).searchParams.get('q');
        if (members.has(id) && official.has(id)) section.ids.add(id);
        continue;
      }
      if (!section || (node.closest('[data-reader-metadata]') &&
          !node.closest('.exam-evidence,.law-cards,#memory-aids,#chapter-cram') && !node.matches('a.pg'))) continue;
      if (node.matches('a[href*="q="]')) {
        const url = new URL(node.href);
        const id = url.searchParams.get('q');
        if (url.origin !== location.origin || url.searchParams.get('chapter') !== 'bank' || !official.has(id)) continue;
        // A bank link in a reference drawer or practice list is not an Asked chip.
        if (node.closest('.exam-evidence')) record(badges, id);
        else if (members.has(id)) record(linked, id);
      } else if (node.matches('a[id]') && /^p\d+$/.test(node.id)) {
        for (const id of pages.get(Number(node.id.slice(1))) || []) record(printed, id);
      } else if (legacyStudy && section !== title && node.matches('p,li')) {
        // Some older notes have inline printed references instead of page anchors.
        // Use the first section citing a page so a later recall exercise does not
        // duplicate the same reference. Match only pages cited for this chapter.
        for (const match of node.textContent.matchAll(/\b(?:pp?|pages?)\.?\s*(\d{1,4})(?:\s*[-–—]\s*(\d{1,4}))?\b/gi)) {
          const first = Number(match[1]), last = Number(match[2] || match[1]);
          for (const page of pages.keys()) {
            if (page >= first && page <= last && !cited.has(page)) cited.set(page, section);
          }
        }
      }
    }
    const textSections = new Map();
    for (const [page, row] of cited) {
      for (const id of pages.get(page)) {
        if (!textSections.has(id)) textSections.set(id, new Set());
        textSections.get(id).add(row);
      }
    }
    // Explicit article badges take precedence over generic page breaks and
    // repeated links. A question genuinely cited in two sections belongs in both.
    for (const id of new Set([...members, ...badges.keys()])) {
      if (!official.has(id)) continue;
      const earlier = Number(data.questions[id].sitting.slice(0, 4)) < 2023;
      const located = !earlier && (badges.get(id) || printed.get(id) || textSections.get(id) || linked.get(id));
      for (const row of located || [title]) row?.ids.add(id);
    }
  }

  const baseId = id => id === 'laws' ? 'law' : id === 'articles' ? 'articles' : String(id || '').replace(/s$/, '');

  function buildChapterBar(copy, chapter) {
    const base = baseId(chapter);
    const study = base === 'law' ? 'laws' : base === 'articles' ? 'articles' : base + 's';
    const rowEl = document.querySelector('#chapterRows [data-chapter-row="' + CSS.escape(base) + '"]');
    const hasRead = base !== 'articles' && (chapter === base || !!rowEl?.querySelector('.library-read'));
    const hasStudy = base === 'articles' || chapter === study || !!rowEl?.querySelector('.library-study');
    const hasQuestions = hasStudy;
    const hasCram = (/^\d+$/.test(base) && hasStudy) || !!copy.querySelector('#chapter-cram,#study-key-numbers');

    const bar = document.createElement('nav');
    bar.className = 'sections-chapter-bar';
    bar.setAttribute('aria-label', 'This chapter');

    function syncActive() {
      const params = new URLSearchParams(location.search);
      const inQuestions = params.get('view') === 'questions';
      const inCram = !inQuestions && chapter === study && (location.hash === '#chapter-cram' || location.hash === '#study-key-numbers');
      const activeKey = inQuestions ? 'questions' : inCram ? 'cram' : (chapter === study ? 'study' : 'read');
      for (const el of bar.children) {
        if (el.dataset.sectionView === activeKey) el.setAttribute('aria-current', 'page');
        else el.removeAttribute('aria-current');
      }
    }

    function addLink(key, label, href) {
      const link = document.createElement('a');
      link.className = 'sections-view-pill';
      link.dataset.sectionView = key;
      link.href = href;
      link.textContent = label;
      link.addEventListener('click', event => {
        if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
        const target = new URL(link.href, location.href);
        const current = new URL(location.href);
        current.searchParams.delete('panel');
        if (target.search === current.search && target.hash === current.hash) {
          event.preventDefault();
          closeSheet();
        }
      });
      bar.append(link);
    }

    if (hasRead) addLink('read', 'Read', '?chapter=' + encodeURIComponent(base));
    if (hasStudy) addLink('study', 'Study', '?chapter=' + encodeURIComponent(study));
    if (hasQuestions) addLink('questions', 'Questions', '?chapter=' + encodeURIComponent(study) + '&view=questions');
    if (hasCram) {
      const params = new URLSearchParams(location.search);
      const onStudyNow = params.get('view') !== 'questions' && chapter === study;
      const localTarget = copy.querySelector('#chapter-cram') ? 'chapter-cram' : (copy.querySelector('#study-key-numbers') ? 'study-key-numbers' : null);
      if (onStudyNow && localTarget) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'sections-view-pill';
        btn.dataset.sectionView = 'cram';
        btn.dataset.jump = localTarget;
        btn.textContent = 'Cram';
        bar.append(btn);
      } else {
        addLink('cram', 'Cram', '?chapter=' + encodeURIComponent(study) + '#chapter-cram');
      }
    }
    syncActive();
    return {bar, syncActive};
  }

  const RECENT_SESSION_KEY = 'hazzard-recent-chapters-v1';
  function rememberOpenedChapter(chapter) {
    if (!/^(?:\d+s?|laws?|articles)$/.test(chapter)) return;
    try {
      const list = JSON.parse(sessionStorage.getItem(RECENT_SESSION_KEY) || '[]');
      const filtered = Array.isArray(list) ? list.filter(x => x && baseId(x.chapter) !== baseId(chapter)) : [];
      filtered.unshift({chapter, at: Date.now()});
      sessionStorage.setItem(RECENT_SESSION_KEY, JSON.stringify(filtered.slice(0, 12)));
    } catch {}
  }

  function buildRecentChapters(currentBase) {
    const byBase = new Map();
    const consider = (chapterStr, at, fallbackTitle) => {
      if (typeof chapterStr !== 'string' || !Number.isFinite(at)) return;
      if (['mock', 'bank', 'home', 'drugs'].includes(chapterStr)) return;
      const base = baseId(chapterStr);
      if (!base || base === currentBase) return;
      const rowEl = document.querySelector('#chapterRows [data-chapter-row="' + CSS.escape(base) + '"]');
      if (!rowEl) return;
      const prev = byBase.get(base);
      if (!prev || at > prev.at) {
        const rowTitle = rowEl.querySelector('.chapter-row-title')?.textContent?.trim();
        byBase.set(base, {
          base,
          chapter: chapterStr,
          at,
          title: rowTitle || fallbackTitle || ('Chapter ' + base)
        });
      }
    };
    try {
      const sessionList = JSON.parse(sessionStorage.getItem(RECENT_SESSION_KEY) || '[]');
      if (Array.isArray(sessionList)) {
        for (const item of sessionList) if (item) consider(item.chapter, item.at, '');
      }
    } catch {}
    try {
      const raw = localStorage.getItem('hazzard-place-v1');
      const places = raw ? JSON.parse(raw) : null;
      const chapters = places?.chapters;
      if (chapters && typeof chapters === 'object') {
        for (const [key, entry] of Object.entries(chapters)) {
          if (!entry || ['mock', 'bank', 'home', 'drugs', 'cram'].includes(key)) continue;
          consider(entry.chapter, entry.at, entry.title);
        }
      }
    } catch {}
    const recent = [...byBase.values()].sort((a, b) => b.at - a.at).slice(0, 5);
    if (!recent.length) return null;

    const section = document.createElement('section');
    section.className = 'sections-recent';
    section.setAttribute('aria-label', 'Recent chapters');
    const heading = document.createElement('h3');
    heading.textContent = 'Recent chapters';
    const list = document.createElement('ul');
    list.className = 'sections-recent-list';
    for (const item of recent) {
      const li = document.createElement('li');
      const link = document.createElement('a');
      link.className = 'sections-recent-link';
      link.href = '?chapter=' + encodeURIComponent(item.chapter);
      const name = document.createElement('bdi');
      name.textContent = (item.base === 'law' || item.base === 'articles') ? item.title : (item.base + ' · ' + item.title);
      link.append(name);
      if (item.chapter !== item.base && item.base !== 'articles') {
        const badge = document.createElement('span');
        badge.className = 'sections-recent-badge';
        badge.textContent = 'Study';
        link.append(' ', badge);
      }
      li.append(link);
      list.append(li);
    }
    section.append(heading, list);
    return section;
  }

  let loadCounts=()=>{};
  let release=()=>{};
  function mount({copy, scroll, landOnHeading, title}) {
    installSheetGestures();
    release();release=()=>{};targets=new Map();loadCounts=()=>{};refreshHeading=()=>{};
    document.body.classList.remove('with-section-outline');
    document.getElementById('readerSectionOutline')?.remove();
    const pane = document.querySelector('[data-pane="contents"]');
    pane.querySelector('.sections-chapter-bar')?.remove();
    pane.querySelector('.section-picker-list')?.remove();
    pane.querySelector('.sections-recent')?.remove();
    pane.querySelector('.sections-all-chapters')?.remove();
    const chapter = copy.dataset.chapterId;
    if (!/^(?:\d+s?|laws?|articles)$/.test(chapter) || copy.dataset.notLoaded) return;
    rememberOpenedChapter(chapter);
    const nodes = sectionNodes(copy);
    if (!nodes.length) return;
    land = landOnHeading;
    targets = new Map();
    const rows = nodes.map((heading, index) => {
      if (!heading.id) {
        let id = 'reader-heading-' + index;
        while (document.getElementById(id)) id += '-';
        heading.id = id;
      }
      targets.set(heading.id, heading);
      const name = heading.cloneNode(true);
      name.querySelectorAll('[data-reader-metadata]').forEach(node => node.remove());
      const level = heading.tagName === 'SUMMARY' ? (heading.parentElement.classList.contains('law-card') ? 3 : 2) : Number(heading.tagName.slice(1));
      return {heading, level, title: level===1?name.textContent.trim():HazzardChapterContent.headingLabel(name.textContent.trim(),chapter), ids: new Set(), counts: []};
    });
    pane.dataset.title = 'Sections';
    const list = pane.querySelector('.rows');
    const existing = new Map();
    for (const button of list.querySelectorAll('button[data-jump]')) {
      if (targets.has(button.dataset.jump)) existing.set(button.dataset.jump, button.closest('li'));
    }
    const {bar: chapterBar, syncActive: syncChapterBar} = buildChapterBar(copy, chapter);
    loadGroupState(chapter, title);
    const picker = document.createElement('ul');
    picker.className = 'section-picker-list';
    picker.append(makeList(rows, existing, copy.lang));
    picker.addEventListener('click', toggleGroup);
    pane.prepend(chapterBar);
    list.before(picker);

    const currentBase = baseId(chapter);
    let recentSection = buildRecentChapters(currentBase);
    const allChaptersWrap = document.createElement('div');
    allChaptersWrap.className = 'sections-all-chapters';
    const allChaptersBtn = document.createElement('button');
    allChaptersBtn.type = 'button';
    allChaptersBtn.className = 'sections-all-chapters-btn';
    allChaptersBtn.dataset.view = 'library';
    allChaptersBtn.textContent = 'All chapters';
    allChaptersWrap.append(allChaptersBtn);
    if (recentSection) pane.append(recentSection);
    pane.append(allChaptersWrap);

    const trigger = document.getElementById('chapterHeaderTitle');
    trigger.dataset.sections = 'Sections';
    trigger.setAttribute('aria-label', 'Sections, ' + trigger.textContent);
    trigger.setAttribute('aria-haspopup', 'dialog');
    trigger.setAttribute('aria-controls', 'panel');
    const reader = document.getElementById('reader');
    const disposers=[];
    // A separate strip occupies its own space only after the main chapter header scrolls away.
    const strip=document.createElement('button');strip.type='button';strip.id='readerSectionStrip';strip.dataset.panel='contents';
    strip.setAttribute('aria-controls','panel');strip.setAttribute('aria-haspopup','dialog');scroll.before(strip);
    const sections=rows.filter(row=>row.level>1);
    let frame=0,cachedOffsets=null,cachedViewHeight=0,activeHeadingId=null;
    function markActiveButtons(headingId) {
      activeHeadingId = headingId;
      let groupNow = null;
      for (const btn of picker.querySelectorAll('.reader-section-link')) {
        const isCurrent = !!headingId && btn.dataset.jump === headingId;
        btn.classList.toggle('is-active', isCurrent);
        if (isCurrent) {
          btn.setAttribute('aria-current', 'location');
          const group = btn.closest('.section-group');
          // Cram stays closed unless one of its cards is the current place.
          groupNow = group && !(group.dataset.groupKey === 'cram' && btn.closest('.section-group-head')) ? group.dataset.groupKey : null;
        }
        else btn.removeAttribute('aria-current');
      }
      const groupChanged = groupNow !== activeGroupKey;
      activeGroupKey = groupNow;
      const outline = document.getElementById('readerSectionOutline');
      // The full state (saved choices + the current group unless closed) on every change of group,
      // so a group opened only because it was current closes again once reading moves on.
      if (outline && groupChanged) applyGroups(outline);
      if (outline) {
        let activeOutlineBtn = null;
        for (const btn of outline.querySelectorAll('.reader-section-link')) {
          const isCurrent = !!headingId && btn.dataset.jump === headingId;
          btn.classList.toggle('is-active', isCurrent);
          if (isCurrent) { btn.setAttribute('aria-current', 'location'); activeOutlineBtn = btn; }
          else btn.removeAttribute('aria-current');
        }
        // A link inside a closed group has no boxes: leave the outline where the reader put it.
        if (activeOutlineBtn && !outline.hidden && activeOutlineBtn.getClientRects().length) {
          const ul = outline.querySelector('ul');
          if (ul && ul.scrollHeight > ul.clientHeight) {
            const ur = ul.getBoundingClientRect(), br = activeOutlineBtn.getBoundingClientRect();
            if (br.top < ur.top + 20 || br.bottom > ur.bottom - 20) {
              const delta = (br.top + br.height / 2) - (ur.top + ur.height / 2);
              ul.scrollTop = Math.max(0, Math.min(ul.scrollHeight - ul.clientHeight, ul.scrollTop + delta));
            }
          }
        }
      }
    }
    function invalidate(){cachedOffsets=null;queue();}
    function update(){
      frame=0;if(!copy.isConnected||scroll.inert||!document.body.classList.contains('reader-section-mode'))return;
      if(!cachedOffsets){
        const view=scroll.getBoundingClientRect(),y=scroll.scrollTop;
        cachedViewHeight=view.height;
        cachedOffsets=[];
        for(const row of sections){
          const h=row.heading,box=h.getBoundingClientRect();
          if(!box.width||!box.height||(h.checkVisibility&&!h.checkVisibility({visibilityProperty:true})))continue;
          cachedOffsets.push({row,top:box.top-view.top+y,bottom:box.bottom-view.top+y});
        }
      }
      const scrollY=scroll.scrollTop,lead=Math.min(96,cachedViewHeight/4);
      let previous=null,leading=null;
      for(const item of cachedOffsets){
        if(item.bottom<=scrollY){previous=item.row;continue;}
        // Prefer the heading already visible at the start of the reading area,
        // even before its top passes the strip. Otherwise stay with the prose.
        if(item.top<=scrollY+lead)leading=item.row;
        break;
      }
      const selected=leading||previous,active=selected?selected.title:'In this chapter';
      markActiveButtons(selected?.heading?.id || null);
      const canonical=copy.dataset.canonicalTitle||copy.querySelector('h1')?.innerText||'Sections';
      const base=/^(?:\d+|law)s$/.test(chapter)?chapter.slice(0,-1):chapter,chapterLabel=(base==='law'||base==='articles'?'':base+' · ')+canonical;
      if(trigger.textContent!==chapterLabel)trigger.textContent=chapterLabel;
      trigger.title=canonical;trigger.setAttribute('aria-label','Sections · '+chapterLabel+(selected?' · Current section: '+active:''));
      if(strip.textContent!==active)strip.textContent=active;
      strip.title=active;strip.setAttribute('aria-label','Sections · '+active);
    }
    function queue(){if(!frame)frame=requestAnimationFrame(update);}
    refreshHeading=invalidate;
    scroll.addEventListener('scroll',queue,{passive:true});copy.addEventListener('toggle',invalidate,true);copy.addEventListener('load',invalidate,true);
    const sizing=new ResizeObserver(invalidate);sizing.observe(copy);sizing.observe(scroll);
    disposers.push(()=>{sizing.disconnect();cancelAnimationFrame(frame);scroll.removeEventListener('scroll',queue);copy.removeEventListener('toggle',invalidate,true);copy.removeEventListener('load',invalidate,true);strip.remove();});
    queue();
    {
      const panelEl = document.getElementById('panel');
      let wasContentsOpen = false;
      const syncOnSheetOpen = () => {
        const openNow = !!panelEl?.open && panelEl.dataset.currentPane === 'contents';
        if (openNow && !wasContentsOpen) {
          syncChapterBar();
          const freshRecent = buildRecentChapters(currentBase);
          if (recentSection) {
            if (freshRecent) { recentSection.replaceWith(freshRecent); recentSection = freshRecent; }
            else { recentSection.remove(); recentSection = null; }
          } else if (freshRecent) {
            recentSection = freshRecent;
            allChaptersWrap.before(recentSection);
          }
          markActiveButtons(activeHeadingId);
          applyGroups(picker);
          requestAnimationFrame(() => {
            const activeBtn = picker.querySelector('.reader-section-link.is-active');
            if (activeBtn) activeBtn.scrollIntoView({block: 'nearest'});
          });
        }
        wasContentsOpen = openNow;
      };
      if (panelEl) {
        const panelObserver = new MutationObserver(syncOnSheetOpen);
        panelObserver.observe(panelEl, {attributes: true, attributeFilter: ['open', 'data-current-pane']});
        disposers.push(() => panelObserver.disconnect());
        syncOnSheetOpen();
      }
    }
    release=()=>{for(const dispose of disposers)dispose();};
    {
      const outline = document.createElement('nav'), label = document.createElement('h2'), links = document.createElement('ul');
      outline.id = 'readerSectionOutline';
      label.id = 'readerSectionOutlineTitle';
      label.textContent = 'Sections';
      outline.setAttribute('aria-labelledby', label.id);
      links.append(makeList(rows, new Map(), copy.lang));
      applyGroups(links); // saved open groups show from the first outline paint
      links.addEventListener('click', toggleGroup);
      const infoSrc = document.getElementById('chapterInfoButton');
      const outlineInfo = document.createElement('button');
      outlineInfo.type = 'button';
      outlineInfo.className = 'outline-info-btn';
      outlineInfo.dataset.chapterInfo = '';
      outlineInfo.textContent = 'Printed table notes';
      outlineInfo.hidden = !infoSrc || infoSrc.hidden;
      outlineInfo.onclick = () => document.getElementById('chapterInfoButton')?.click();
      outline.append(label, links, outlineInfo);
      const rv = document.getElementById('readerViewport');
      if (rv) rv.before(outline); else document.querySelector('main').prepend(outline);
      const desktop = matchMedia('(min-width: 1200px)');
      function layout() {
        const visible = desktop.matches && !reader.hidden && !scroll.inert;
        outline.hidden = !visible;
        const srcBtn = document.getElementById('chapterInfoButton');
        outlineInfo.hidden = !srcBtn || srcBtn.hidden;
        document.body.classList.toggle('with-section-outline', visible);
      }
      const observer = new MutationObserver(layout);
      observer.observe(reader, {attributes: true, attributeFilter: ['hidden']});
      observer.observe(scroll, {attributes: true, attributeFilter: ['inert']});
      if (infoSrc) observer.observe(infoSrc, {attributes: true, attributeFilter: ['hidden']});
      desktop.addEventListener('change', layout);
      disposers.push(()=>{observer.disconnect();desktop.removeEventListener('change',layout);});
      layout();
    }
    const desktopCounts=matchMedia('(min-width:1200px)');
    loadCounts=()=>{
      loadCounts=()=>{};desktopCounts.removeEventListener('change',visible);
      officialCounts(copy,chapter,rows).then(()=>updateCounts(true),()=>updateCounts(false));
    };
    function visible(){if(desktopCounts.matches||pane.closest('[open]')?.dataset.currentPane==='contents')loadCounts();}
    desktopCounts.addEventListener('change',visible);disposers.push(()=>desktopCounts.removeEventListener('change',visible));visible();
    function updateCounts(available) {
      for (const row of rows) {
        const n = row.ids.size;
        const description = available ? n + ' official exam question' + (n === 1 ? '' : 's') +
          (row.heading.tagName === 'H1' ? ' at the chapter heading' : ' in this section') : 'Official exam count unavailable';
        for (const badge of row.counts) {
          badge.textContent = available && n ? n + (n === 1 ? ' question' : ' questions') : '';
          badge.setAttribute('aria-label', description);
          badge.title = description;
        }
      }
    }
  }
  return {loadCounts:()=>loadCounts(),refresh:()=>refreshHeading(),mount,jump};
})();
