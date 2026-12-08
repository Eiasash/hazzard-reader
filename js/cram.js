/* Last-week cram: one read-only page built from data the reader already has —
   missed official questions, the error log, Israeli law cards, each Study page's Key numbers
   (data/cram-key-numbers.json, generated from the Study pages by tools/generate_startup_data.py)
   and data/memory-aids.json. The Study page's Cram panel is built by the same code. */
window.HazzardCram = (() => {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  let numbersPromise = null, lawPromise = null, manifestPromise = null, ticket = 0;
  const json = path => {
    const early = window.HazzardEarlyFetch?.get(path);
    window.HazzardEarlyFetch?.delete(path);
    return (early || fetch(path)).then(r => { if (!r.ok) throw Error('unavailable'); return r.json(); });
  };
  function keyNumbers() {
    return numbersPromise ||= json('data/cram-key-numbers.json').then(rows => {
      if (!Array.isArray(rows)) throw Error('invalid');
      return new Map(rows.filter(c => c && c.id && c.md).map(c => [String(c.id), c]));
    }).catch(error => { numbersPromise = null; throw error; });
  }
  function manifest() {
    return manifestPromise ||= json('manifest.json').catch(error => { manifestPromise = null; throw error; });
  }
  function lawCards() {
    return lawPromise ||= Promise.all([
      json('data/law-cards.json'),
      json('data/law-card-layout.json').catch(() => ({})),
      window.HazzardLoadScript?.('js/law-cards.js').catch(() => {})
    ]).then(([data, layout]) => ({
      cards: data.cards.filter(c => !c.companionOf && c.id !== 'ima-harrison-22e' && !/^not read/i.test(c.coverage || '') && !c.id.startsWith('ima-harrison-') && !c.articleItem && c.bullets?.some(t => String(t).trim())),
      layout: layout || {}
    })).catch(error => { lawPromise = null; throw error; });
  }
  function formatLawInline(node, value, layout) {
    const runs = layout?.[value];
    const heCount = (value.match(/[א-ת]/g) || []).length;
    const enCount = (value.match(/[A-Za-z]/g) || []).length;
    const baseEn = runs?.[2] === 'en' || enCount > heCount;
    if (baseEn) {
      node.dir = 'ltr';
      node.lang = 'en';
      node.append(document.createTextNode(value));
      for (const child of [...node.childNodes]) {
        if (child.nodeType !== Node.TEXT_NODE) continue;
        const pieces = child.data.split(/([֐-׿]+(?:[ \t־’'"״׳-]+[֐-׿]+)*)/gu);
        if (pieces.length === 1) continue;
        const frag = document.createDocumentFragment();
        pieces.forEach((part, i) => {
          if (i % 2) { const bdi = document.createElement('bdi'); bdi.dir = 'rtl'; bdi.lang = 'he'; bdi.textContent = part; frag.append(bdi); }
          else frag.append(part);
        });
        child.replaceWith(frag);
      }
      window.HazzardChapterContent?.formatHebrewReferences?.(node);
      window.HazzardLawCards?.isolateLocators?.(node);
      return;
    }
    if (heCount > 0) { node.dir = 'rtl'; node.lang = 'he'; }
    if (runs?.[1]) {
      runs[1].forEach((part, i) => {
        if (!part) return;
        if (!(i % 2)) { node.append(document.createTextNode(part)); return; }
        const bdi = document.createElement('bdi'); bdi.dir = 'ltr';
        if (/[A-Za-z]/.test(part)) bdi.lang = 'en';
        bdi.textContent = part; node.append(bdi);
      });
    } else {
      node.append(document.createTextNode(value));
    }
    if (heCount > 0) window.HazzardChapterContent?.formatHebrewReferences?.(node);
    window.HazzardLawCards?.isolateLocators?.(node);
  }
  function renderLawCards(host, cards, layout) {
    const frag = document.createDocumentFragment();
    for (const c of cards) {
      const details = document.createElement('details'); details.className = 'cram-card';
      const summary = document.createElement('summary');
      const heTitle = (String(c.title || '').match(/[א-ת]/g) || []).length > (String(c.title || '').match(/[A-Za-z]/g) || []).length;
      if (heTitle) { details.dir = 'rtl'; summary.dir = 'rtl'; summary.lang = 'he'; }
      const titleBdi = document.createElement('bdi'); titleBdi.dir = heTitle ? 'rtl' : 'auto';
      titleBdi.textContent = c.title;
      window.HazzardChapterContent?.formatHebrewReferences?.(titleBdi);
      window.HazzardLawCards?.isolateLocators?.(titleBdi);
      summary.append(titleBdi);
      const ul = document.createElement('ul');
      let rtlCount = 0;
      for (const raw of c.bullets) {
        if (!String(raw || '').trim()) continue;
        const li = document.createElement('li');
        const parts = String(raw).split(/(<cite class="study-locator">[^<]+<\/cite>)/g);
        for (const part of parts) {
          if (!part) continue;
          if (part.startsWith('<cite class="study-locator">')) {
            const cite = document.createElement('cite'); cite.className = 'study-locator';
            formatLawInline(cite, part.slice('<cite class="study-locator">'.length, -'</cite>'.length), layout);
            li.append(cite);
          } else {
            formatLawInline(li, part, layout);
          }
        }
        if (li.dir === 'rtl') rtlCount++;
        ul.append(li);
      }
      if (ul.childElementCount > 0 && rtlCount === ul.childElementCount) ul.dir = 'rtl';
      else ul.dir = 'ltr';
      details.append(summary, ul);
      frag.append(details);
    }
    host.replaceChildren(frag);
  }
  function parseNumbersMarkdown(md) {
    const prepared = String(md || '').replace(/(?<![\\*])\*\*(?![\s*])([^*\n]*?\S)(?<![\\*])\*\*(?!\*)/g, (_, t) => '<strong>' + t.replace(/~/g, '&#126;') + '</strong>');
    return window.marked.parse(prepared);
  }
  // One chapter body for Cram and the Study page panel: Key numbers, then memory aids collapsed.
  function renderChapterBody(host, chapter, row, aids, onStudyPage, includeNumbers = true) {
    const frag = document.createDocumentFragment();
    const showNumbers = !!(row && includeNumbers);
    if (showNumbers) {
      const numbers = document.createElement('div'); numbers.className = 'cram-numbers';
      numbers.innerHTML = parseNumbersMarkdown(row.md);
      for (const link of numbers.querySelectorAll('a[href*="#p"]')) {
        link.classList.add('pg-cite', 'cram-cite');
      }
      frag.append(numbers);
    }
    if (aids.length) {
      if (onStudyPage && !showNumbers) {
        const body = document.createElement('div'); body.className = 'memory-aids-body';
        const sr = document.createElement('h2'); sr.className = 'sr-only'; sr.dataset.readerMetadata = 'cram-heading'; sr.textContent = 'Memory aids';
        body.append(sr, HazzardMemoryAids.render(chapter + 's', aids, onStudyPage));
        frag.append(body);
      } else {
        const box = document.createElement('details'); box.className = 'memory-aids';
        if (onStudyPage) box.id = 'memory-aids';
        const summary = document.createElement('summary'); summary.textContent = 'Memory aids · ' + aids.length;
        const body = document.createElement('div'); body.className = 'memory-aids-body';
        if (onStudyPage) {
          const sr = document.createElement('h2'); sr.className = 'sr-only'; sr.dataset.readerMetadata = 'cram-heading'; sr.textContent = 'Memory aids';
          body.append(sr);
        }
        body.append(HazzardMemoryAids.render(chapter + 's', aids, onStudyPage));
        box.append(summary, body);
        frag.append(box);
      }
    }
    host.replaceChildren(frag);
    const targets = [...host.querySelectorAll(':scope > .cram-numbers, section.memory-aid')];
    const roots = targets.length ? targets : [host];
    const decorate = () => {
      if (host.dataset.cramDecorated === '1') return;
      host.dataset.cramDecorated = '1';
      for (const el of roots) {
        window.HazzardStudyPage?.linkifyCitations?.(el, chapter, {allowCram: true});
        window.HazzardChapterContent?.wrapInlineCitations?.(el);
        window.HazzardStudyPage?.decorateAbbreviations?.(el, chapter, {allowMetadata: true});
      }
    };
    const outerPanel = onStudyPage ? host.closest('details.study-cram') : null;
    if (outerPanel) outerPanel._ensureCramDecorated = decorate;
    if (outerPanel && !outerPanel.open) {
      delete host.dataset.cramDecorated;
      outerPanel.addEventListener('toggle', () => { if (outerPanel.open) decorate(); });
    } else {
      decorate();
    }
  }
  async function revisionContent(study,includeNumbers){
    const chapter=study.replace(/s$/,'');
    const [numbers,aids]=await Promise.all([includeNumbers?keyNumbers():null,HazzardMemoryAids.forChapter(study)]);
    return {chapter,row:numbers?.get(chapter),aids};
  }
  async function showRevision(host,study){
    const body=document.createElement('div');host.replaceChildren(body);
    try{
      const {chapter,row,aids}=await revisionContent(study,true);
      if(!row&&!aids.length){body.textContent='No quick revision cards for this chapter.';return;}
      renderChapterBody(body,chapter,row,aids,false);
      if(row){
        const heading=document.createElement('h2');heading.textContent='Key numbers';
        body.prepend(heading);
      }
      const group=body.querySelector('details.memory-aids');if(group)group.open=true;
    }catch{
      body.textContent='Revision cards could not load. ';
      const retry=document.createElement('button');retry.type='button';retry.textContent='Retry';
      retry.onclick=()=>showRevision(host,study);body.append(retry);
    }
  }
  // Study page: one collapsed panel under the title, outside the mark units (added after they exist).
  // Every chapter in cram-key-numbers.json already has its own Key numbers section on its Study page,
  // so avoid fetching the 588 KB all-chapters key-numbers bundle during a single Study chapter open.
  async function studyPanel(copy, study) {
    const panel = document.createElement('details');
    panel.className = 'study-cram'; panel.id = 'chapter-cram'; panel.dataset.readerMetadata = 'cram-panel';
    const summary = document.createElement('summary');
    summary.textContent = 'Quick revision';
    const body = document.createElement('div'); body.className = 'study-cram-body';
    panel.append(summary, body);
    async function fill() {
      const {chapter,aids}=await revisionContent(study,false);
      if (!aids.length) return false;
      renderChapterBody(body, chapter, null, aids, true, false);
      return true;
    }
    try {
      if (!(await fill())) return null;
    } catch {
      const message = document.createElement('p'); message.setAttribute('role', 'alert');
      message.textContent = 'Revision cards could not load.';
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Retry';
      retry.onclick = () => fill().then(found => { if (!found) panel.remove(); }).catch(() => {});
      body.replaceChildren(message, retry);
    }
    const title = copy.querySelector(':scope > h1') || copy.querySelector('h1');
    const launch=document.createElement('a');launch.className='chapter-revision-link';launch.dataset.readerMetadata='revision-link';
    launch.href='?chapter='+encodeURIComponent(study)+'&focus=revision';launch.textContent='Quick revision';
    // Quick revision | Full summary as one two-part switch, the same on both views (Eias, 06.12).
    const sw=document.createElement('p');sw.className='revision-switch';sw.dataset.readerMetadata='revision-switch';
    const here=document.createElement('span');here.setAttribute('aria-current','page');here.textContent='Full summary';
    sw.append(launch,here);
    if (title) title.after(sw,panel); else copy.prepend(sw,panel);
    if (location.hash === '#chapter-cram') panel.open = true;
    return panel;
  }
  function rankText(r) {
    if (r.total === undefined) return '';
    if (!r.total) return 'No official questions';
    const exam = r.total + (r.total === 1 ? ' exam question' : ' exam questions');
    if (!r.answered) return exam + ' · not tried yet';
    return exam + ' · ' + HazzardStats.firstTry(r).label;
  }
  function section(title, body, id) { return '<section class="cram-section" id="cram-' + id + '"><h2>' + title + '</h2>' + body + '</section>'; }
  async function render(pane, snap = null) {
    const mine = ++ticket, body = pane.querySelector('#cramBody'), countdown = pane.querySelector('#cramCountdown');
    const left = HazzardPlan.daysLeft();
    countdown.hidden = left === null;
    if (left !== null) countdown.textContent = left === 0 ? 'Exam is today.' : 'Exam in ' + left + (left === 1 ? ' day' : ' days') + '.';
    const tags = new Map(HazzardPlan.TAGS), errors = HazzardPlan.errors();
    const errorList = errors.length ? '<ul class="rows cram-errors">' + errors.map(e => '<li><a href="?chapter=bank&amp;q=' + encodeURIComponent(e.id) + '">' + (e.rule ? '<span dir="auto">' + esc(e.rule) + '</span>' : '') + (tags.get(e.tag) ? '<small>' + esc(tags.get(e.tag)) + '</small>' : '') + '</a></li>').join('') + '</ul>' : '<p class="meta">Empty. After a wrong or unsure answer, tap why you missed it and write the rule.</p>';
    body.innerHTML = '<p class="meta" role="status">Loading cram sheet…</p>';
    const [missedRes, lawRes, numRes, aidRes, manifestRes] = await Promise.allSettled([HazzardStats.officialMissedIds(), lawCards(), keyNumbers(), HazzardMemoryAids.load(), manifest()]);
    if (mine !== ticket) return;
    let rows = null, statusText = 'Chapter summaries could not load. Reconnect and open again.';
    if (numRes.status === 'fulfilled' && aidRes.status === 'fulfilled' && manifestRes.status === 'fulfilled') {
      const numbers = numRes.value, aids = aidRes.value.chapters || {};
      const titles = new Map(manifestRes.value.chapters.filter(c => c.kind === 'chapter').map(c => [String(c.number), c.title]));
      const listed = new Set([...numbers.keys(), ...Object.keys(aids).filter(k => /^\d+s$/.test(k) && aids[k].length).map(k => k.slice(0, -1))]);
      const shareOrder = (manifestRes.value.examShareOrder || manifestRes.value.examYieldOrder || []).map(String);
      const allowed = new Set([...listed, 'law']);
      const ids = [...shareOrder.filter(id => allowed.has(id)), ...[...listed].filter(id => !shareOrder.includes(id)).sort((a, b) => a - b), ...(shareOrder.includes('law') ? [] : ['law'])];
      let order, note = 'weakest first (5+ answers) by first-try score and exam share; untried and under-5 chapters follow by share of past exam questions (2023–26 cited pages, 2020–22 chapter label), highest first; chapters off the 2026 syllabus come last.';
      try { order = await HazzardStats.cramOrder(ids); }
      catch { order = ids.map(id => ({id})); note = 'by share of past exam questions (2023–26 cited pages, 2020–22 chapter label), chapters off the 2026 syllabus last (your answers could not be read).'; }
      if (mine !== ticket) return;
      // Chapters off the 2026 syllabus come last, as in Weakest chapters.
      const offSyllabus = r => Number(!!window.HazzardElectiveChapters?.has(r.id));
      rows = [...order].sort((a, b) => offSyllabus(a) - offSyllabus(b)).map(r => ({...r, title: r.id === 'law' ? 'Israeli law' : titles.get(r.id) || 'Chapter ' + r.id, row: numbers.get(r.id), aids: aids[r.id + 's'] || []}));
      statusText = (rows.length - 1) + ' chapters and Israeli law, ' + note;
    }
    const missedHTML = missedRes.status === 'fulfilled'
      ? (missedRes.value.length ? '<p><a class="primary" data-standalone-link href="?chapter=bank&amp;statsFilter=official-misses#missed">Practice ' + missedRes.value.length + ' missed official questions</a></p>' : '<p class="meta">None missed so far.</p>')
      : '<p class="meta">The question record could not be read.</p>';
    const cards = rows ? rows.map(r => '<details class="cram-card" data-cram-chapter="' + esc(r.id) + '"><summary><span class="cram-head"><span>' + esc(r.id === 'law' ? r.title : r.id + ' · ' + r.title) + '</span><small class="cram-rank">' + esc(rankText(r)) + '</small></span></summary><div class="cram-chapter"></div></details>').join('') : '';
    body.innerHTML = section('Official questions you missed', missedHTML, 'missed') +
      section('Your error log', errorList, 'errors') +
      section('Key numbers by chapter', '<p class="meta" id="cramNumbersStatus">' + esc(statusText) + '</p><div id="cramNumbers">' + cards + '</div>', 'numbers');
    if (!rows) return;
    function renderLawCramSlot(slot, r) {
      slot.replaceChildren();
      let renderedAny = false;
      if (r.row) {
        const numbers = document.createElement('div');
        numbers.className = 'cram-numbers';
        numbers.innerHTML = parseNumbersMarkdown(r.row.md);
        for (const link of numbers.querySelectorAll('a[href*="#p"]')) {
          link.classList.add('pg-cite', 'cram-cite');
        }
        slot.append(numbers);
        window.HazzardStudyPage?.linkifyCitations?.(numbers, 'law', {allowCram: true});
        window.HazzardChapterContent?.wrapInlineCitations?.(numbers);
        renderedAny = true;
      }
      if (lawRes.status === 'fulfilled') {
        const cardsHost = document.createElement('div');
        cardsHost.className = 'cram-law-cards';
        renderLawCards(cardsHost, lawRes.value.cards, lawRes.value.layout);
        slot.append(cardsHost);
        renderedAny = true;
      }
      if (renderedAny) {
        window.HazzardStudyPage?.decorateAbbreviations?.(slot, 'law', {allowMetadata: true});
        slot.insertAdjacentHTML('beforeend', '<p><a data-standalone-link href="?chapter=laws">Open chapter summary</a></p>');
      } else {
        slot.innerHTML = '<p class="meta">Law cards could not load. Reconnect and open again.</p>';
      }
    }
    const byId = new Map(rows.map(r => [r.id, r]));
    body.querySelector('#cramNumbers').addEventListener('toggle', event => {
      const d = event.target;
      if (!d.open || !d.matches?.('details[data-cram-chapter]')) return;
      const slot = d.querySelector(':scope > .cram-chapter');
      if (!slot || slot.dataset.rendered) return;
      const r = byId.get(d.dataset.cramChapter);
      if (!r) return;
      slot.dataset.rendered = '1';
      if (r.id === 'law') {
        renderLawCramSlot(slot, r);
        return;
      }
      renderChapterBody(slot, r.id, r.row, r.aids, false);
      slot.insertAdjacentHTML('beforeend', '<p><a data-standalone-link href="?chapter=' + encodeURIComponent(r.id + 's') + '">Open chapter summary</a></p>');
    }, true);
    if (snap) {
      const openIds = new Set();
      if (Array.isArray(snap.openChapters)) for (const id of snap.openChapters) openIds.add(id);
      if (Array.isArray(snap.open)) {
        for (const key of snap.open) {
          if (key.startsWith('cram:')) openIds.add(key.slice(5).split(':')[0]);
        }
      }
      const openNested = Array.isArray(snap.open) ? new Set(snap.open) : null;
      for (const id of openIds) {
        const d = body.querySelector('details[data-cram-chapter="' + CSS.escape(id) + '"]');
        if (d) {
          d.open = true;
          const slot = d.querySelector(':scope > .cram-chapter');
          const r = byId.get(id);
          if (slot && !slot.dataset.rendered && r) {
            slot.dataset.rendered = '1';
            if (id === 'law') {
              renderLawCramSlot(slot, r);
            } else {
              renderChapterBody(slot, r.id, r.row, r.aids, false);
              slot.insertAdjacentHTML('beforeend', '<p><a data-standalone-link href="?chapter=' + encodeURIComponent(r.id + 's') + '">Open chapter summary</a></p>');
            }
          }
          if (openNested && slot) {
            if (openNested.has('cram:' + id + ':aids')) {
              const aidsBox = slot.querySelector('details.memory-aids');
              if (aidsBox) aidsBox.open = true;
            }
            for (const sub of slot.querySelectorAll('details.cram-card')) {
              const title = sub.querySelector(':scope > summary')?.textContent.trim().slice(0, 48) || '';
              if (title && openNested.has('cram:' + id + ':' + title)) sub.open = true;
            }
          }
        }
      }
      const applyScroll = () => {
        if (!pane.isConnected) return;
        if (Number.isFinite(snap.scrollTop)) pane.scrollTop = snap.scrollTop;
        else if (Number.isFinite(snap.ratio) && snap.ratio > 0) pane.scrollTop = snap.ratio * Math.max(0, pane.scrollHeight - pane.clientHeight);
      };
      applyScroll();
      requestAnimationFrame(applyScroll);
    }
  }
  return {render, studyPanel, showRevision};
})();
