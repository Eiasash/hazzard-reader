/* Key numbers of all chapters on one read-only page, opened from Home in the last days before the exam:
   each Study page's Key numbers (data/cram-key-numbers.json, generated from the Study pages by
   tools/generate_startup_data.py), its memory hooks and the Israeli law cards. The tables and the question
   chips are those of the Revision view. The Memory hooks panel of a Study page is built here too. */
window.HazzardCram = (() => {
  const esc = value => HazzardMCQ.escape(value);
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
    return manifestPromise ||= (window.HazzardManifest||json('manifest.json')).catch(error => { manifestPromise = null; throw error; });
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
      const heTitle = HazzardChapterContent.textDir(c.title) === 'rtl';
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
  const chapterLink = id => '?chapter=' + encodeURIComponent(id === 'law' ? 'laws' : id + 's');
  const abbreviate = (nodes, chapter) => {
    for (const node of nodes) HazzardStudyPage.decorateAbbreviations(node, chapter, {allowMetadata: true});
  };
  // A chapter's own questions are registered first, so a chip that also reaches other chapters is named
  // Related questions here as in the Revision view.
  function numbersBlock(slot, chapter, row, exams) {
    const numbers = document.createElement('div'); numbers.className = 'cram-numbers';
    numbers.innerHTML = window.marked.parse(HazzardChapterContent.prepareMarkdown(row.md));
    for (const link of numbers.querySelectorAll('a[href*="#p"]')) link.classList.add('pg-cite', 'cram-cite');
    slot.append(numbers);
    if (exams) HazzardEvidence.registerExams(slot, chapter, exams);
    HazzardStudyPage.linkifyCitations(numbers, chapter, {allowCram: true});
    HazzardChapterContent.wrapInlineCitations(numbers, {studySources: true});
    HazzardReading.limitBold(numbers); HazzardReading.sourceSections(numbers);
    // As on the Revision page: a year's questions of the whole chapter are not questions on this row.
    for (const badge of numbers.querySelectorAll('a.reading-row-asked,.reading-row-year')) badge.remove();
    for (const table of numbers.querySelectorAll('table')) HazzardTables.keyNumbers(table);
    return numbers;
  }
  // Fills an opened section once: Key numbers, the law cards or the memory hooks, and the way to the Summary.
  async function fill(details, r, law) {
    const slot = details.querySelector(':scope > .cram-chapter');
    if (slot.dataset.chapterId) return;
    slot.dataset.chapterId = r.id;
    const exams = r.row ? await HazzardEvidence.forChapter(r.id).catch(() => null) : null;
    if (!slot.isConnected) return;
    const parts = r.row ? [numbersBlock(slot, r.id, r.row, exams)] : [];
    if (r.id === 'law' && law) {
      const cards = document.createElement('div'); cards.className = 'cram-law-cards';
      renderLawCards(cards, law.cards, law.layout);
      slot.append(cards); parts.push(cards);
    }
    if (r.aids.length) {
      const box = document.createElement('details'), summary = document.createElement('summary'), body = document.createElement('div');
      box.className = 'memory-aids'; body.className = 'memory-aids-body'; summary.textContent = 'Memory hooks \u00b7 ' + r.aids.length;
      body.append(HazzardMemoryAids.render(r.study, r.aids, false));
      box.append(summary, body); slot.append(box); parts.push(...body.querySelectorAll('section.memory-aid'));
    }
    if (!parts.length) { slot.innerHTML = '<p class="meta">'+HazzardHealth.trouble.keyNumbers+'</p>'; return; }
    abbreviate(parts, r.id);
    slot.insertAdjacentHTML('beforeend', '<p><a data-standalone-link href="' + chapterLink(r.id) + '">Open chapter summary</a></p>');
  }
  // Study page: one Memory hooks panel under the title, outside the mark units (added after they exist).
  // Its Key numbers are already part of the page, so the all-chapters file is not fetched here.
  async function studyPanel(copy, study) {
    const panel = HazzardReading.disclosure('Memory hooks','study-cram');
    panel.id = 'chapter-cram'; panel.dataset.readerMetadata = 'cram-panel';
    const body = document.createElement('div'); body.className = 'study-cram-body';
    panel.append(body);
    async function load() {
      const aids = await HazzardMemoryAids.forChapter(study);
      if (!aids.length) return false;
      const hooks = document.createElement('div'), name = document.createElement('h2');
      hooks.className = 'memory-aids-body'; name.className = 'sr-only'; name.dataset.readerMetadata = 'cram-heading'; name.textContent = 'Memory hooks';
      hooks.append(name, HazzardMemoryAids.render(study, aids, true)); body.replaceChildren(hooks);
      const sections = () => abbreviate(body.querySelectorAll('section.memory-aid'), study.replace(/s$/, ''));
      if (panel.open) sections(); else panel.addEventListener('toggle', sections, {once: true});
      return true;
    }
    try {
      if (!(await load())) return null;
    } catch {
      const message = document.createElement('p'); message.setAttribute('role', 'alert');
      message.textContent = HazzardHealth.trouble.hooks;
      const retry = document.createElement('button'); retry.type = 'button'; retry.textContent = 'Retry';
      retry.onclick = () => load().then(found => { if (!found) panel.remove(); }).catch(() => {});
      body.replaceChildren(message, retry);
    }
    const title = copy.querySelector(':scope > h1') || copy.querySelector('h1');
    if(title)title.after(panel);else copy.prepend(panel);
    if (location.hash === '#chapter-cram') panel.open = true;
    return panel;
  }
  async function render(pane, snap = null) {
    const mine = ++ticket, body = pane.querySelector('#cramBody');
    body.innerHTML='<p class="meta" role="status">Loading Key numbers\u2026</p>';
    const [lawRes,numRes,aidRes,manifestRes]=await Promise.allSettled([lawCards(),keyNumbers(),HazzardMemoryAids.load(),manifest()]);
    if (mine !== ticket) return;
    if ([numRes, aidRes, manifestRes].some(result => result.status !== 'fulfilled')) {
      body.textContent=HazzardHealth.trouble.summaries;return;
    }
    const numbers = numRes.value, aids = aidRes.value.chapters || {}, law = lawRes.status === 'fulfilled' ? lawRes.value : null;
    const listed = new Set([...numbers.keys(), ...Object.keys(aids).filter(k => /^\d+s$/.test(k) && aids[k].length).map(k => k.slice(0, -1))]);
    const shareOrder = (manifestRes.value.examShareOrder || manifestRes.value.examYieldOrder || []).map(String);
    const allowed = new Set([...listed, 'law']);
    const ids = [...shareOrder.filter(id => allowed.has(id)), ...[...listed].filter(id => !shareOrder.includes(id)).sort((a, b) => a - b), ...(shareOrder.includes('law') ? [] : ['law'])];
    let order;
    try { order = await HazzardStats.cramOrder(ids); }
    catch { order = ids.map(id => ({id})); }
    if (mine !== ticket) return;
    // Chapters off the 2026 syllabus come last.
    const offSyllabus = r => Number(!!window.HazzardElectiveChapters?.has(r.id));
    const rows = new Map([...order].sort((a, b) => offSyllabus(a) - offSyllabus(b))
      .map(r => { const study = r.id === 'law' ? 'laws' : r.id + 's'; return [r.id, {...r, study, row: numbers.get(r.id), aids: aids[study] || []}]; }));
    function card(r){
      const score=HazzardStats.firstTry(r);
      const progress=score.enough?score.percent+'% right first time':(r.answered?r.answered+HazzardStats.poolNoun(r.answered)+' answered':'');
      return '<details class="cram-card" data-cram-chapter="'+esc(r.id)+'"><summary><span class="cram-head"><span dir="auto">'+esc(HazzardChapterLabel(r.id))+'</span>'+
        (progress?'<small class="cram-rank">'+esc(progress)+'</small>':'')+'</span></summary><div class="cram-chapter"></div></details>';
    }
    body.innerHTML='<p>Open a chapter to review the numbers and thresholds used in exam questions.</p>'+
      '<section id="cramNumbers" class="cram-primary-list" aria-label="Chapters">'+[...rows.values()].map(card).join('')+'</section>';
    body.querySelector('#cramNumbers').addEventListener('toggle', event => {
      const details = event.target;
      if (details.open && details.matches('details[data-cram-chapter]')) fill(details, rows.get(details.dataset.cramChapter), law);
    }, true);
    if (!snap) return;
    const saved = new Set(snap.open || []), openIds = new Set([...(snap.openChapters || []), ...[...saved].map(key => key.split(':')[1])]);
    await Promise.all([...openIds].map(async id => {
      const details = body.querySelector('details[data-cram-chapter="' + CSS.escape(id) + '"]');
      if (!details) return;
      details.open = true;
      await fill(details, rows.get(id), law);
      if (saved.has('cram:' + id + ':aids')) for (const box of details.querySelectorAll('details.memory-aids')) box.open = true;
      for (const sub of details.querySelectorAll('details.cram-card')) {
        const title = sub.querySelector(':scope > summary').textContent.trim().slice(0, 48);
        if (title && saved.has('cram:' + id + ':' + title)) sub.open = true;
      }
    }));
    if (mine !== ticket) return;
    const applyScroll = () => {
      if (!pane.isConnected) return;
      if (Number.isFinite(snap.scrollTop)) pane.scrollTop = snap.scrollTop;
      else if (Number.isFinite(snap.ratio) && snap.ratio > 0) pane.scrollTop = snap.ratio * Math.max(0, pane.scrollHeight - pane.clientHeight);
    };
    applyScroll();
    requestAnimationFrame(applyScroll);
  }
  return {render, studyPanel};
})();
