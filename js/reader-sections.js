/* The outline follows the rendered edition, including the Study disclosures. */
window.HazzardSections = (() => {
  const headings = 'h1,h2,h3,h4,h5,h6';
  const cardTitles = '.law-cards > summary,.law-card > summary,#chapter-cram > summary,details[data-reading-extra=hams] > summary,.chapter-exam-membership[data-exam-list-standalone] > summary';
  let targets, land, refreshHeading = () => {}, captureHeading = () => {}, gesturesInstalled = false, dragState = null;

  function setSheetExpanded(panel, expanded) {
    if (!panel) return;
    panel.dataset.expanded = String(Boolean(expanded));
    const btn = document.getElementById('panelExpand');
    if (btn) {
      btn.setAttribute('aria-expanded', String(Boolean(expanded)));
      const label = expanded ? 'Collapse panel' : 'Expand panel';
      btn.setAttribute('aria-label', label);
      btn.title = label;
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
        if ((dragState.inHeader || (!dragState.wasExpanded && dy < 0) || (dragState.startScrollTop <= 2 && dy > 0)) && event.cancelable) {
          event.preventDefault();
        }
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
    window.HazzardStudyPage?.reveal(heading);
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
    for(const old of document.querySelectorAll('.section-jump-flash'))old.classList.remove('section-jump-flash');
    heading.classList.add('section-jump-flash');
    clearTimeout(heading._sectionJumpTimer);
    heading._sectionJumpTimer=setTimeout(()=>heading.classList.remove('section-jump-flash'),1800);
    return true;
  }

  // Section jumps stop eight pixels below the reading edge.
  const sectionAt=(rows,top)=>Math.max(0,rows.findLastIndex(item=>item.top<=top+8.5));
  // Pin one return to the section where this history entry opened. Scrolling
  // through the Summary must not move it to the next section.
  function revisionReturn(copy,anchor){
    if(copy.dataset.summaryMode!=='full')return;
    const back=HazzardRouter.revisionReturn(copy.dataset.chapterId);
    if(!back)return;
    const view=visible();
    if(!view)return;
    const {rows,top}=view,target=document.getElementById(anchor);
    const saved=history.state?.revisionSection;
    let index=rows.findIndex(({row})=>row.heading.id===saved);
    if(index<0){
      index=target&&copy.contains(target)?rows.findLastIndex(({row:{heading}})=>
        heading.contains(target)||heading.compareDocumentPosition(target)&Node.DOCUMENT_POSITION_FOLLOWING):
        sectionAt(rows,top);
      index=Math.max(0,index);
      if(rows[index])HazzardScreenResume.keep({revisionSection:rows[index].row.heading.id});
    }

  }

  function sectionNodes(copy) {
    // Source cards and study Memory aids belong in the chapter outline.
    return [...copy.querySelectorAll(headings + ',p.reading-subtitle:not(.reading-table-subject,.memory-hook *,li *,table *),' + cardTitles + ',section.study-numbers:has(> h2.sr-only):not(:has(> h3[data-part]))')].filter(node => {
       if (!HazzardChapterContent.isProseNode(node)||window.HazzardRevisionFocus?.hides(node)||node.closest('.sr-only,[hidden],[data-table-heading-copy],.reading-past-list,.reading-section-footer')||node.matches('h1'))return false;
      const owner=node.parentElement.closest('summary');
      if(owner?.matches(cardTitles))return false;
      return !node.closest('[data-reader-metadata]') || node.closest('.law-cards,#chapter-cram,.study-tables,.chapter-exam-membership[data-exam-list-standalone]');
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
  const groupKey = row => row.heading.matches('#chapter-cram > summary') ? 'cram' : 'sec:' + row.heading.id;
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
      // Reveal the actual reading row on entry, without changing the saved
      // fold choice for when the reader moves out of this group.
      const current = key === activeGroupKey;
      group.classList.toggle('is-current-group',current);
      setGroupOpen(group, groupOpen.has(key) || current);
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

  function ownsSubsection(parent,child){
    if(parent.scope===child.scope)return true;
    // A heading in an independent section or disclosure has its own owner.
    // Only that container's own title can group sections inside it.
    return !!parent.scope&&parent.heading.parentElement===parent.scope&&
      (parent.heading.matches('summary')||parent.scope.firstElementChild===parent.heading)&&parent.scope.contains(child.heading);
  }
  function makeList(rows, copyLang) {
    const flat = document.createDocumentFragment();
    const items = [];
    for (const row of rows) {
      const item = document.createElement('li');
      const button = document.createElement('button');
      const name = document.createElement('bdi');
      name.textContent = row.title;
      const isHe = copyLang === 'he' || /^[^A-Za-z]*[\u05d0-\u05ea]/.test(row.title);
      button.type = 'button';
      // A Hebrew title that begins with Latin letters still reads from the right.
      button.dir = name.dir = isHe ? 'rtl' : 'auto';
      item.dir = isHe ? 'rtl' : 'auto';
      button.dataset.jump = row.heading.id;
       button.className = 'reader-section-link';
       button.setAttribute('aria-label','Jump to '+row.title);
      button.replaceChildren(name);
      if(row.number){
        const number=document.createElement('span');number.className='section-number';number.setAttribute('aria-hidden','true');
        number.textContent=row.number;button.prepend(number);
      }
      if(row.exams?.size){
        const count=document.createElement('small');
        count.className='section-exam-count';count.dir='ltr';
        count.textContent=String(row.exams.size);
        button.append(count);
        button.setAttribute('aria-label',button.getAttribute('aria-label')+' · '+row.exams.size+' exam question'+(row.exams.size===1?'':'s'));
      }
      item.className = row.level > 2 ? 'section-nested' : '';
      item.replaceChildren(button);
      items.push({row, item, button});

    }
    for (let i = 0; i < items.length; i++) {
      const {row, item, button} = items[i];
      const kids = [];
      // Israeli context is a part and its only section: one grey row that opens it.
      if(row.part===row.title)item.classList.add('section-part-row');
      else if(row.part){
        const label=document.createElement('li'),name=document.createElement('span');
        label.className='section-part';name.textContent=row.part;label.append(name);flat.append(label);
      }
      while (i + 1 < items.length && items[i + 1].row.level > row.level && ownsSubsection(row,items[i+1].row)) kids.push(items[++i]);
      if (!kids.length) { flat.append(item); continue; }
      const key = groupKey(row), cram = key === 'cram';
      const head = document.createElement('div'), toggle = document.createElement('button'), nested = document.createElement('ul');
      head.className = 'section-group-head';
      toggle.type = 'button';
       toggle.className = 'section-group-toggle';
      toggle.setAttribute('aria-label', (cram ? 'Memory hooks' : 'Sub-sections') + ' of ' + row.title);
      if (cram) {
        // The Cram group is one row that opens to its card titles.
         delete button.dataset.jump;
         button.dataset.groupToggle = row.heading.id;
         button.setAttribute('aria-label','Show Memory hooks');
        toggle.tabIndex = -1;
        toggle.setAttribute('aria-hidden', 'true');
      }
      nested.className = 'section-group-children';
      // A lower heading belongs to the preceding subheading. Keep one
      // disclosure for the group, even in chapters with several levels.
      const parents = [{row, list: nested}];
      for (const kid of kids) {
        while (parents.length>1&&(parents.at(-1).row.level>=kid.row.level||!ownsSubsection(parents.at(-1).row,kid.row))) parents.pop();
        const parent = parents.at(-1);
        if (!parent.list) {
          parent.list = document.createElement('ul');
          parent.list.className = 'section-group-children';
          parent.item.append(parent.list);
        }
        parent.list.append(kid.item);
        parents.push(kid);
      }
      head.append(button, toggle);
      item.classList.add('section-group');item.classList.remove('section-nested');
      item.dataset.groupKey = key;
      item.replaceChildren(head, nested);
      flat.append(item);
      setGroupOpen(item, false);
    }
    // What stands behind the chapter is parted from it by a line.
    [...flat.children].find(item=>!item.matches('.section-part,.section-part-row')&&EXTRA.test(item.querySelector('bdi')?.textContent||''))?.classList.add('section-extra-start');
    return flat;
  }

  const EXTRA = /^(Test yourself|Ham.s|Israeli context|Book quirks|Misprints|Sources|References|Memory hooks|Flashcards)/i;
  // Sections 1, 2, 3 and their subtitles 1.1, 1.2, on the page and in the list alike. Revision and what stands behind
  // the chapter have none. The page draws the number beside the title's first words (css/content-blocks.css).
  function numberRows(rows, copy) {
    for (const old of copy.querySelectorAll('[data-number]')) delete old.dataset.number;
    if (copy.dataset.summaryMode === 'quick') return;
    let section = 0, sub = 0, inSection = false;
    for (const row of rows) {
      const title = row.heading.matches('h2,h3,p') && !row.heading.closest('summary,details');
      if (row.level === 2) {
        inSection = title && !EXTRA.test(row.title);
        if (inSection) { row.number = String(++section); sub = 0; }
      } else if (row.level === 3 && inSection && title && !row.heading.closest('.reading-table-title')) row.number = section + '.' + (++sub);
      if (!row.number) continue;
      const words = [...row.heading.children].find(node => node.textContent.trim() && !node.matches('[hidden],.sr-only,.pg,.book-heading-prefix,.book-heading-prior,.print-note'));
      (row.heading.dataset.part ? words : row.heading)?.setAttribute('data-number', row.number);
    }
  }

  const baseId = id => id === 'laws' ? 'law' : id === 'articles' ? 'articles' : String(id || '').replace(/s$/, '');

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

  function recentChapters(currentBase) {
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
      if(places?.last)consider(places.last.chapter,places.last.at,places.last.title);
      const chapters = places?.chapters;
      if (chapters && typeof chapters === 'object') {
        for (const [key, entry] of Object.entries(chapters)) {
          if (!entry || ['mock', 'bank', 'home', 'drugs', 'cram'].includes(key)) continue;
          consider(entry.chapter, entry.at, entry.title);
        }
      }
    } catch {}
    return [...byBase.values()].sort((a, b) => b.at - a.at).slice(0, 5);
  }
  // Device layout is a preference outside the notebook and its backup keyspace.
  function panelPreference(key){
    try{return JSON.parse(localStorage.getItem('reader-panel-layout')||'{}')[key];}catch{return null;}
  }
  function setPanelPreference(key,value){
    try{const prefs=JSON.parse(localStorage.getItem('reader-panel-layout')||'{}');prefs[key]=value;localStorage.setItem('reader-panel-layout',JSON.stringify(prefs));}catch{}
  }
  function addPanelHandle(panel,side){
    const handle=document.createElement('div');
    handle.className='panel-resizer';handle.tabIndex=0;handle.setAttribute('role','separator');
    handle.setAttribute('aria-orientation','vertical');handle.setAttribute('aria-label','Resize '+side+' panel');
    const minimum=side==='sections'?224:180,maximum=()=>Math.round(innerWidth*.35);
    const initial=Number(panelPreference(side));
    const describe=()=>{
      const width=panel.offsetWidth;
      if(!width)return;
      handle.setAttribute('aria-valuemin',minimum);
      handle.setAttribute('aria-valuemax',maximum());
      handle.setAttribute('aria-valuenow',width);
      handle.setAttribute('aria-valuetext',width+' pixels');
    };
    const set=width=>{
      width=Math.round(Math.max(minimum,Math.min(maximum(),width)));
      document.body.style.setProperty('--preferred-'+side,width+'px');
      return width;
    };
    if(initial)set(initial);
    const sign=side==='sections'?1:-1;
    let start=null;
    handle.onpointerdown=e=>{start={x:e.clientX,width:panel.offsetWidth};handle.setPointerCapture(e.pointerId);};
    handle.onpointermove=e=>{if(start)set(start.width+sign*(e.clientX-start.x));};
    handle.onlostpointercapture=()=>{if(start)setPanelPreference(side,panel.offsetWidth);start=null;};
    handle.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight'].includes(e.key))return;
      e.preventDefault();setPanelPreference(side,set(panel.offsetWidth+sign*(e.key==='ArrowRight'?24:-24)));
    };
    panel.append(handle);
    const observer=new ResizeObserver(describe);
    observer.observe(panel);
    return ()=>observer.disconnect();
  }
  let release=()=>{},visible=()=>null,headingFor=()=>null;
  function mount({copy, scroll, scrollFromReadingGutter, readingTopEdge, landOnHeading, title, questions}) {
    installSheetGestures();
    release();release=()=>{};visible=()=>null;headingFor=()=>null;targets=new Map();refreshHeading=()=>{};captureHeading=()=>{};
    document.body.classList.remove('with-section-outline');
    scroll.querySelector(':scope > .section-outline-slot')?.remove();
    const pane = document.querySelector('[data-pane="contents"]');
    pane.querySelector('.section-picker-list')?.remove();
    const chapter = copy.dataset.chapterId;
    if (!/^(?:\d+s?|H\d+s|laws?|articles)$/.test(chapter) || copy.dataset.notLoaded || copy.hasAttribute('data-citation-lesson')) return;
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
      // The Key numbers heading is visually replaced by the table caption.
      // Measure its section, not the clipped text or the following hook.
      const numbers = heading.matches('section.study-numbers');
      const name = (numbers ? heading.querySelector('h2') : heading).cloneNode(true);
      name.querySelectorAll('[data-reader-metadata]').forEach(node => node.remove());
      const level = numbers || heading.matches('.study-numbers > h3[data-part]') ? 2 : heading.tagName === 'P' ? 3 : heading.tagName === 'SUMMARY' ? (heading.parentElement.classList.contains('law-card') ? 3 : 2) : Number(heading.tagName.slice(1));
      let title = numbers ? 'Key numbers' : heading.id==='hams-8e'?"Ham's":HazzardChapterContent.headingLabel(name.textContent.trim(),chapter);
      for(const correction of heading.querySelectorAll('.sic-replacement')){
        const printed=correction.dataset.printed||'',at=title.toLowerCase().indexOf(printed.toLowerCase());
        if(printed&&at>=0)title=title.slice(0,at)+correction.dataset.shown+title.slice(at+printed.length);
      }
      title=title.replace(/\s*\[sic\b[^\]]*\]/gi,'').trim();
      const part=level===2&&heading.closest('.law-lesson')?.previousElementSibling;
      return {heading,level,title,scope:heading.closest('details,section'),part:heading.matches('h2.part-title')?title:heading.matches('h2')&&heading.dataset.part||(part?.matches?.('.law-lessons-part')?part.textContent:'')};
    });
    numberRows(rows, copy);
    const list = pane.querySelector('.rows');
    // Count each linked paper question once per heading. A collapsed
    // chapter section includes the questions in its subsections.
    if(/^\d+$/.test(chapter)){
      const parents=[],byHeading=new Map(rows.map(row=>[row.heading,row]));
      for(const el of copy.querySelectorAll('h1,h2,h3,h4,h5,h6,summary,[data-exam-ids]')){
        const row=byHeading.get(el);
        if(row){
          while(parents.length&&parents.at(-1).level>=row.level)parents.pop();
          parents.push(row);
        }
        const ids=el.dataset.examIds;
        if(ids)for(const id of ids.split(/[,\s]+/))if(id.startsWith('mcq-'))
          for(const parent of parents)(parent.exams ||= new Set()).add(id);
      }
    }
    loadGroupState(chapter, title);
    const picker = document.createElement('ul');
    picker.className = 'section-picker-list';
    const copyLang=/^laws?$/.test(chapter)?'he':copy.lang;
    picker.dir=copyLang==='he'?'rtl':'ltr';
    picker.append(makeList(rows,copyLang));
    picker.addEventListener('click', toggleGroup);
    list.before(picker);

    const reader = document.getElementById('reader');
    const edge=document.getElementById('edgeSectionsTemplate').content.firstElementChild.cloneNode(true);
    const actions=document.getElementById('readerActions'),tabs=document.getElementById('appTabs');
    edge.setAttribute('aria-expanded','false');
    actions.prepend(edge);
    const disposers=[()=>edge.remove()];
    // A separate strip occupies its own space only after the main chapter header scrolls away.

    const sections=rows.filter(row=>row.level>1);
    let frame=0,cachedOffsets=null,activeHeadingId=null,captured=false;
    function markActiveButtons(headingId) {
      activeHeadingId = headingId;
      const matches = btn => !!headingId && (btn.dataset.jump || btn.dataset.groupToggle) === headingId;
      let groupNow = null;
      for (const btn of picker.querySelectorAll('.reader-section-link')) {
        const isCurrent = matches(btn);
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
      for(const group of picker.querySelectorAll('.section-group'))group.classList.toggle('is-current-group',group.dataset.groupKey===activeGroupKey);
      if (outline) {
        let activeOutlineBtn = null;
        for (const btn of outline.querySelectorAll('.reader-section-link')) {
          const isCurrent = matches(btn);
          btn.classList.toggle('is-active', isCurrent);
          if (isCurrent) { btn.setAttribute('aria-current', 'location'); activeOutlineBtn = btn; }
          else btn.removeAttribute('aria-current');
        }
        if (groupChanged || activeOutlineBtn?.closest('.section-group-children[hidden]')) applyGroups(outline);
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
    let outline,outlineSlot;
    function invalidate(){cachedOffsets=null;queue();}
    function offsets(){
      if(!cachedOffsets){
        const view=scroll.getBoundingClientRect(),y=scroll.scrollTop;
        cachedOffsets=[];
        for(const row of sections){
          const h=row.heading,box=h.getBoundingClientRect();
          if(!box.width||!box.height||(h.checkVisibility&&!h.checkVisibility({visibilityProperty:true})))continue;
          cachedOffsets.push({row,top:box.top-view.top+y});
        }
      }
      return cachedOffsets;
    }
    // Diagnostics reuses the printed outline. Only measure after a scroll settles.
    // Each section ends at the next visible heading, including in long chapters.
    visible=()=>{
      if(!copy.isConnected||scroll.inert||questions())return null;
      const top=scroll.scrollTop+readingTopEdge()-scroll.getBoundingClientRect().top;
      return {rows:offsets(),top,bottom:scroll.scrollTop+scroll.clientHeight};
    };
    headingFor=node=>{
      if(!node||!copy.contains(node))return null;
      return sections.findLast(({heading})=>heading.contains(node)||
        (heading.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING))?.title||null;
    };
    function update(){
      frame=0;if(!copy.isConnected||scroll.inert)return;
      offsets();
      const top=scroll.scrollTop+readingTopEdge()-scroll.getBoundingClientRect().top;
      // Follow the section occupying the largest part of the actual reading area.
      const bottom=scroll.scrollTop+scroll.clientHeight;
      let activeIndex=sectionAt(cachedOffsets,top),most=0;
      for(let i=activeIndex;i<cachedOffsets.length&&cachedOffsets[i].top<bottom;i++){
        const depth=Math.min(bottom,cachedOffsets[i+1]?.top??bottom)-Math.max(top,cachedOffsets[i].top);
        if(depth>most){most=depth;activeIndex=i;}
      }
      const selected=cachedOffsets[activeIndex]?.row;
      const active=selected?.title;
      const headingId=selected?.heading?.id||null;
      if(headingId!==activeHeadingId)markActiveButtons(headingId);
      const description=active?'Sections · '+active:'Sections';
      if(edge.title!==description)edge.title=description;
    }
    function queue(){
      if(!frame&&outline&&!outline.hidden)frame=requestAnimationFrame(update);
    }
    refreshHeading=invalidate;
    // Opening the phone sheet brings the header back and hides the tab strip.
    // Capture the line being read before either action moves the page.
    captureHeading=()=>{
      cancelAnimationFrame(frame);
      cachedOffsets=null;update();captured=true;
    };
    scroll.addEventListener('scroll',queue,{passive:true});copy.addEventListener('toggle',invalidate,true);copy.addEventListener('load',invalidate,true);
    const sizing=new ResizeObserver(invalidate);sizing.observe(copy);sizing.observe(scroll);
    disposers.push(()=>{sizing.disconnect();cancelAnimationFrame(frame);scroll.removeEventListener('scroll',queue);copy.removeEventListener('toggle',invalidate,true);copy.removeEventListener('load',invalidate,true);});
    {
      const panelEl = document.getElementById('panel');
      let wasContentsOpen = false;
      const syncOnSheetOpen = () => {
        const openNow = !!panelEl?.open && panelEl.dataset.currentPane === 'contents';
        if(openNow!==wasContentsOpen){
          if(openNow)tabs.querySelector('[data-tab=home]').after(edge);else actions.prepend(edge);
          edge.setAttribute('aria-expanded',String(openNow));
          if(openNow)edge.hidden=false;
        }
        if (openNow && !wasContentsOpen) {
          if(!captured){invalidate();update();}
          captured=false;
          applyGroups(picker);
          requestAnimationFrame(()=>{
            const row=picker.querySelector('[aria-current=location]'),head=row?.closest('.section-group')?.querySelector(':scope > .section-group-head')||row;
            if(!row||!head)return;
            const p=pane.getBoundingClientRect(),r=row.getBoundingClientRect(),h=head.getBoundingClientRect();
            if(h.top<p.top||r.bottom>p.bottom)pane.scrollTop+=r.top-p.top-Math.min(120,p.height/3);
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
      function mountOutline(){
        activeHeadingId=null;
        outline=document.createElement('nav');
        const label=document.createElement('h2'),links=document.createElement('ul');
        outline.id='readerSectionOutline';
        label.id='readerSectionOutlineTitle';
        label.textContent='Sections';
        outline.setAttribute('aria-labelledby',label.id);
        links.append(makeList(rows,copyLang));
        applyGroups(links);
        links.addEventListener('click',toggleGroup);
        const hide=document.createElement('button');hide.type='button';hide.textContent='Hide';hide.className='outline-hide';
        const head=document.createElement('header');head.append(label,hide);
        outline.append(head,links);
        // The wheel scrolls a list that is longer than the window. Over a short one it scrolls the text.
        outline.addEventListener('wheel',event=>{if(links.scrollHeight<=links.clientHeight+1||!links.contains(event.target))scrollFromReadingGutter(event);},{passive:false});
        disposers.push(addPanelHandle(outline,'sections'));
        hide.onclick=()=>{setPanelPreference('sectionsHidden',true);layout();};
         outlineSlot=document.createElement('div');outlineSlot.className='section-outline-slot';
         outlineSlot.append(outline);scroll.prepend(outlineSlot);
      }
      edge.onclick=event=>{
        if(!desktop.matches)return;
        event.stopPropagation();setPanelPreference('sectionsHidden',false);layout();
      };
      let startY=0;
      edge.addEventListener('touchstart',e=>{startY=e.touches[0].clientY;},{passive:true});
      edge.addEventListener('touchend',e=>{if(startY-e.changedTouches[0].clientY>32)edge.click();},{passive:true});
      const desktop = matchMedia('(min-width: 1200px)');
      function layout() {
        const reading=!reader.hidden&&!scroll.inert&&!questions?.();
        const visible=reading&&desktop.matches&&!panelPreference('sectionsHidden');
        const sheet=document.getElementById('panel');
        const showingSections=sheet.open&&sheet.dataset.currentPane==='contents';
        edge.hidden=!showingSections&&(!reading||visible);
        if(visible&&!outline)mountOutline();
         if(outline){outline.hidden=!visible;outlineSlot.hidden=!visible;}
        document.body.classList.toggle('with-section-outline', visible);
        if(visible)queue();
      }
      const observer = new MutationObserver(layout);
      observer.observe(reader, {attributes: true, attributeFilter: ['hidden']});
      observer.observe(scroll, {attributes: true, attributeFilter: ['inert']});
      desktop.addEventListener('change', layout);
      disposers.push(()=>{observer.disconnect();desktop.removeEventListener('change',layout);});
      layout();
    }
  }
  return {visible:()=>visible(),headingFor:node=>headingFor(node),addPanelHandle,panelPreference,setPanelPreference,recentChapterIds:()=>recentChapters('').map(item=>item.base),refresh:()=>refreshHeading(),capture:()=>captureHeading(),mount,jump,revisionReturn};
})();
