/* Append only after existing highlight units and drill identities are allocated.
   Memory aids show in the Study page's Cram panel and in Last-week cram, from data/memory-aids.json. */
window.HazzardMemoryAids = (() => {
  let pending;
  const byChapter = new Map();
  function load() {
    return pending ||= fetch('data/memory-aids.json').then(response => {
      if (!response.ok) throw Error('Memory aids unavailable. Reconnect and retry.');
      return response.json();
    }).catch(error => { pending = null; throw error; });
  }
  function forChapter(chapter) {
    if (pending) return pending.then(data => data.chapters[chapter] || []);
    if (!byChapter.has(chapter)) {
      const path = 'data/memory-aids/' + chapter + '.json';
      const early = window.HazzardEarlyFetch?.get(path);
      window.HazzardEarlyFetch?.delete(path);
      const req = (early || fetch(path)).then(response => {
        if (response.status === 404) return [];
        if (!response.ok) throw Error('Memory aids unavailable. Reconnect and retry.');
        return response.json();
      }).catch(error => { byChapter.delete(chapter); throw error; });
      byChapter.set(chapter, req);
    }
    return byChapter.get(chapter);
  }
  function appendRichText(parent, value) {
    const str = String(value || '');
    const re = /\[([^\]]+)\]\(((?:\?chapter=|https?:\/\/)[^)]+)\)/g;
    let last = 0, m;
    while ((m = re.exec(str))) {
      if (m.index > last) parent.append(str.slice(last, m.index));
      const link = document.createElement('a');
      link.className = 'cram-cite';
      link.href = m[2];
      if (/^https?:\/\//.test(m[2])) { link.target = '_blank'; link.rel = 'noopener noreferrer'; }
      link.textContent = m[1];
      parent.append(link);
      last = m.index + m[0].length;
    }
    if (last < str.length) parent.append(str.slice(last));
  }
  function appendPages(node,chapter,value){
    const text=String(value),rangeList=/\d+(?:\s*[–—-]\s*\d+)?(?:\s*,\s*\d+(?:\s*[–—-]\s*\d+)?)*/.source;
    const refs=new RegExp('(?:\\bCh(?:apter)?\\.?\\s+(\\d+)\\s+pp?\\.?\\s*|^)('+rangeList+')','gi');
    if(!/^\d|^Ch(?:apter)?\.?\s+\d/i.test(text)){node.append(text);return;}
    let cursor=0;
    for(const ref of text.matchAll(refs)){
      node.append(text.slice(cursor,ref.index));
      const target=ref[1]||chapter.replace(/s$/,''),part=ref[2],prefix=ref[1]?ref[0].slice(0,-part.length):'p';
      let offset=0;
      for(const m of part.matchAll(/\d+(?:\s*[–—-]\s*\d+)?/g)){
        node.append(part.slice(offset,m.index));
        const token=document.createElement('span');token.className='cite-token';token.dir='ltr';
        if(!offset)token.append(prefix);
        for(const segment of m[0].split(/(\d+)/)){
          if(!segment)continue;
          if(!/^\d+$/.test(segment)){token.append(segment);continue;}
          const a=document.createElement('a');a.className='pg-cite cram-cite';a.textContent=segment;
          a.href='?chapter='+target+'#p'+segment;a.setAttribute('aria-label','Hazzard chapter '+target+', page '+segment);token.append(a);
        }
        node.append(token);offset=m.index+m[0].length;
      }
      cursor=ref.index+ref[0].length;
    }
    node.append(text.slice(cursor));
  }
  const HE_NUM_RE = /(?<![A-Za-z\u05d0-\u05ea\d])[+−]?\d+(?:,\d{3})*(?:[./]\d+(?:,\d{3})*)*[%‰]?(?:[ \t]*[–—−-][ \t]*\d+(?:,\d{3})*(?:[./]\d+(?:,\d{3})*)*[%‰]?)*\+?/gu;
  function formatHebrewAidNode(el) {
    const text = el.textContent || '';
    const he = (text.match(/[\u05d0-\u05ea]/g) || []).length;
    if (!he) return;
    const en = (text.match(/[A-Za-z]/g) || []).length;
    const isRtl = he > en || /^[^A-Za-z\u05d0-\u05ea]*[\u05d0-\u05ea]/.test(text);
    if (isRtl) { el.dir = 'rtl'; el.lang = 'he'; }
    if (window.HazzardLawCards?.isolateLocators) window.HazzardLawCards.isolateLocators(el);
    else window.HazzardLoadScript?.('js/law-cards.js').then(() => { if (el.isConnected) window.HazzardLawCards?.isolateLocators?.(el); }).catch(() => {});
    window.HazzardChapterContent?.formatHebrewReferences?.(el);
    if (!isRtl) return;
    const walker = HazzardChapterContent.proseWalker(el);
    const nodes = [];
    while (walker.nextNode()) {
      const n = walker.currentNode;
      if (!n.parentElement?.closest('bdi,a,script,style') && /\d/.test(n.data)) nodes.push(n);
    }
    for (const node of nodes) {
      const frag = document.createDocumentFragment();
      let last = 0;
      HE_NUM_RE.lastIndex = 0;
      let m;
      while ((m = HE_NUM_RE.exec(node.data))) {
        if (m.index > last) frag.append(node.data.slice(last, m.index));
        const bdi = document.createElement('bdi');
        bdi.dir = 'ltr';
        bdi.textContent = m[0];
        frag.append(bdi);
        last = m.index + m[0].length;
      }
      if (last) {
        if (last < node.data.length) frag.append(node.data.slice(last));
        node.replaceWith(frag);
      }
    }
  }
  // The short hook is the control. Three supporting points are one tap away; longer source notes remain available.
  function compactHook(section,chapter,aid){
    const he=chapter==='laws'||chapter==='law',points=[...section.querySelectorAll(':scope>ul>li')];
    const box=document.createElement('details');box.className='memory-hook';box.lang=he?'he':'en';
    const summary=document.createElement('summary'),label=document.createElement('span'),cue=document.createElement('strong');
    label.className='memory-aid-label';label.textContent=(he?'עזר זיכרון':'Memory hook')+(aid.mnemonic?' · '+aid.title:'');
    cue.textContent=aid.mnemonic||aid.title;cue.dir='auto';label.dir='auto';summary.dir=he?'rtl':'auto';
    summary.append(label,cue);box.append(summary);
    const content=document.createElement('div');content.className='memory-hook-body';content.dir=he?'rtl':'auto';
    const first=document.createElement('ul');first.append(...points.slice(0,3));if(first.childElementCount)content.append(first);
    const more=HazzardReading.disclosure(he?'פרטים נוספים':'More detail','memory-hook-more');
    for(const p of section.querySelectorAll(':scope>ul,:scope>.memory-aid-group,:scope>.memory-aid-note')){
      if(p.matches('ul')&&!p.children.length)continue;
      if(p.matches('.memory-aid-group')&&!p.nextElementSibling?.querySelector('li'))continue;
      more.append(p);
    }
    if(more.children.length>1)content.append(more);
    const exam=new Map();
    for(const line of section.querySelectorAll(':scope>.memory-aid-source')){
      const qs=HazzardReading.questionIds(line);
      if(qs.size)for(const entry of qs)exam.set(...entry);
      else{line.classList.add('reading-sources');line.prepend(he?'מקורות: ':'Sources: ');content.append(line);}
    }
    if(exam.size)content.append(HazzardReading.asked(exam,he));
    box.append(content);section.replaceChildren(box);section.dir=he?'rtl':'auto';
  }
  // One renderer for the Study page and Last-week cram.
  function render(chapter, aids, onStudyPage) {
    const fragment = document.createDocumentFragment();
    for (const aid of aids) {
      const section = document.createElement('section'); section.className = 'memory-aid';
      // Quick revision shows each card under the list group it belongs to (index.html, HazzardRevisionFocus).
      if (onStudyPage && aid.revisionGroup) section.dataset.revisionGroup = aid.revisionGroup;
      const repeats = onStudyPage && Array.isArray(aid.revisionRepeats) ? new Set(aid.revisionRepeats) : null;
      let groupNumber = 0;
      const heading = document.createElement('h3'); heading.textContent = aid.title;
      formatHebrewAidNode(heading);
      section.append(heading);
      if (aid.mnemonic) {
        const cue = document.createElement('p'); cue.className = 'memory-aid-cue';
        const label = document.createElement('strong'); label.textContent = 'Memory aid (not from the book)';
        const bodySpan = document.createElement('span'); bodySpan.textContent = aid.mnemonic;
        formatHebrewAidNode(bodySpan);
        cue.append(label, document.createElement('br'), bodySpan);
        section.append(cue);
      }
      for (const group of aid.groups) {
        if (group.title) {
          const name = document.createElement('p'); name.className = 'memory-aid-group';
          name.textContent = group.title; formatHebrewAidNode(name); section.append(name);
        }
        const list = document.createElement('ul');
        groupNumber++;
        let itemNumber = 0, rtlItems = 0;
        for (const text of group.items) {
          const item = document.createElement('li'); appendRichText(item, text); formatHebrewAidNode(item);
          if (item.dir === 'rtl') rtlItems++;
          list.append(item);
          itemNumber++;
          // An item that only repeats a line of the Quick revision list is left out there (and kept on the Summary).
          if (repeats?.has(groupNumber + '.' + itemNumber)) item.dataset.revisionRepeat = '1';
        }
        if (list.childElementCount > 0 && rtlItems === list.childElementCount) list.dir = 'rtl';
        section.append(list);
      }
      if (aid.page) {
        section.dataset.studyPages=String(aid.page);
        const citation=document.createElement('p');citation.className='memory-aid-source';
        appendPages(citation,chapter,aid.page);section.append(citation);
      } else if (aid.source) {
        section.dataset.nonHazzard = '1';
        const citation = document.createElement('p'); citation.className = 'memory-aid-source';
        const prefix=String(aid.source).match(/^not in Hazzard\s+(?:chapter|ch\.?)\s*\d+\s*:\s*/i);
        if(prefix){
          const scope=document.createElement('span');scope.hidden=true;scope.textContent=prefix[0];
          citation.append(scope,String(aid.source).slice(prefix[0].length));
        }else citation.textContent=aid.source;
        formatHebrewAidNode(citation);
        section.append(citation);
      }
      const testedItems = Array.isArray(aid.tested) ? aid.tested.filter(t => t?.questionId) : (aid.tested?.questionId ? [aid.tested] : []);
      if (testedItems.length) {
        const tested = document.createElement('p'); tested.className = 'memory-aid-source';
        tested.append('Tested: ');
        // One sitting label per sitting: "June 2025: Q30, Q54 · 2020: Q42".
        const bySitting = new Map();
        for (const item of testedItems) {
          const full = HazzardEvidence.label(item), sitting = full.replace(/\s*Q\d+$/, '');
          if (!bySitting.has(sitting)) bySitting.set(sitting, []);
          bySitting.get(sitting).push(item);
        }
        [...bySitting].forEach(([sitting, items], g) => {
          if (g) tested.append(' · ');
          tested.append(sitting + ': ');
          items.forEach((item, i) => {
            if (i) tested.append(', ');
            const question = document.createElement('a');
            question.className = 'cram-cite';
            question.href = '?chapter=bank&q=' + encodeURIComponent(HazzardMCQ.currentId(item.questionId));
            question.textContent = 'Q' + item.number;
            question.setAttribute('aria-label', HazzardEvidence.label(item));
            if (onStudyPage) question.addEventListener('click', () => history.replaceState({...history.state, hazzardStudyMode: 'notes', hazzardAidReturn: {scroll: document.querySelector('#readerScroll').scrollTop, question: item.questionId}}, ''));
            tested.append(question);
          });
        });
        section.append(tested);
      }
      if (aid.note) {
        const note = document.createElement('p'); note.className = 'memory-aid-note';
        appendRichText(note, aid.note); formatHebrewAidNode(note); section.append(note);
      }
      window.HazzardChapterContent?.wrapInlineCitations?.(section,{studySources:true});
      compactHook(section,chapter,aid);
      fragment.append(section);
    }
    return fragment;
  }
  async function decorate(copy, chapter) {
    if (!/^(?:\d+s|laws)$/.test(chapter) || copy.querySelector('.study-cram')) return;
    if(window.HazzardStudyPage.structured(copy)){
      const slots=[...copy.querySelectorAll('[data-study-aid]')];
      const aids=slots.length?(await forChapter(chapter)):[];
      for(const slot of slots){
        const aid=aids.find(a=>a.title===slot.dataset.studyAid);if(!aid)continue;
        const line=document.createElement('p');line.className='study-memory';line.dataset.readerMetadata='memory-aid';
        const cue=document.createElement('strong');cue.textContent=aid.mnemonic;
        const label=aid.title.replace(/\s*\(Table [^)]+\)/i,'');
        line.append(label+' · ',cue);
        if(aid.page){
          line.append(' (');appendPages(line,chapter,aid.page);line.append(')');
        }else if(aid.source){
          line.append(' ('+aid.source+')');
        }
        formatHebrewAidNode(line);
        window.HazzardChapterContent?.wrapInlineCitations?.(line,{studySources:true});
        slot.replaceWith(line);
        window.HazzardStudyPage?.decorateAbbreviations?.(line,chapter,{allowMetadata:true});
      }
    }
    const panel = await HazzardCram.studyPanel(copy, chapter);
    if (!panel) return;
    const aidsBox = panel.querySelector('#memory-aids');
    if (history.state?.hazzardAidReturn || location.hash === '#chapter-cram') {
      panel.open = true;
      if (aidsBox) aidsBox.open = true;
    }
  }
  return {load, forChapter, render, decorate};
})();
