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
      section.append(heading);
      if (aid.mnemonic) {
        const cue = document.createElement('p'); cue.className = 'memory-aid-cue';
        const label = document.createElement('strong'); label.textContent = 'Memory aid (not from the book)';
        cue.append(label, document.createElement('br'), document.createTextNode(aid.mnemonic));
        section.append(cue);
      }
      for (const group of aid.groups) {
        if (group.title) {
          const name = document.createElement('p'); name.className = 'memory-aid-group';
          name.textContent = group.title; section.append(name);
        }
        const list = document.createElement('ul');
        groupNumber++;
        let itemNumber = 0;
        for (const text of group.items) {
          const item = document.createElement('li'); appendRichText(item, text); list.append(item);
          itemNumber++;
          // An item that only repeats a line of the Quick revision list is left out there (and kept on the Summary).
          if (repeats?.has(groupNumber + '.' + itemNumber)) item.dataset.revisionRepeat = '1';
        }
        section.append(list);
      }
      const pageMatch = aid.page ? String(aid.page).match(/\d+/) : null;
      if (pageMatch) {
        section.dataset.studyPages = String(aid.page);
        const citation = document.createElement('p'); citation.className = 'memory-aid-source';
        const page = document.createElement('a');
        page.className = 'pg-cite cram-cite';
        page.href = '?chapter=' + chapter.replace(/s$/, '') + '#p' + pageMatch[0];
        page.setAttribute('aria-label', 'Hazzard 8e printed p' + aid.page);
        // A long page list ("p1278, 1289–1294, 1296–1297") may wrap only between its parts.
        ('p' + aid.page).split(/(?<=,) /).forEach((part, i) => {
          if (i) page.append(' ');
          const token = document.createElement('span'); token.className = 'cite-token'; token.textContent = part; page.append(token);
        });
        citation.append(page);
        section.append(citation);
      } else if (aid.source) {
        section.dataset.nonHazzard = '1';
        const citation = document.createElement('p'); citation.className = 'memory-aid-source';
        citation.textContent = aid.source;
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
        appendRichText(note, aid.note); section.append(note);
      }
      window.HazzardChapterContent?.wrapInlineCitations?.(section);
      fragment.append(section);
    }
    return fragment;
  }
  async function decorate(copy, chapter) {
    if (!/^\d+s$/.test(chapter) || copy.querySelector('.study-cram')) return;
    if(window.HazzardStudyPage.structured(copy)){
      const slots=[...copy.querySelectorAll('[data-study-aid]')];
      const aids=slots.length?(await forChapter(chapter)):[];
      for(const slot of slots){
        const aid=aids.find(a=>a.title===slot.dataset.studyAid);if(!aid)continue;
        const line=document.createElement('p');line.className='study-memory';line.dataset.readerMetadata='memory-aid';
        const cue=document.createElement('strong');cue.textContent=aid.mnemonic;
        const label=aid.title.replace(/\s*\(Table [^)]+\)/i,'');
        line.append(label+' · ',cue,' (');
        const pages=String(aid.page).match(/\d+/g)||[];
        pages.forEach((page,i)=>{if(i)line.append('–');const link=document.createElement('a');link.className='pg-cite cram-cite';link.href='?chapter='+chapter.slice(0,-1)+'#p'+page;link.textContent=(i?'':'p')+page;line.append(link);});
        line.append(')');window.HazzardChapterContent?.wrapInlineCitations?.(line);slot.replaceWith(line);
      }
    }
    const panel = await HazzardCram.studyPanel(copy, chapter);
    if (!panel) return;
    const aidsBox = panel.querySelector('#memory-aids');
    if (history.state?.hazzardAidReturn || location.hash === '#chapter-cram' || document.body.classList.contains('revision-focus')) {
      panel.open = true;
      if (aidsBox) aidsBox.open = true;
    }
  }
  return {load, forChapter, render, decorate};
})();
