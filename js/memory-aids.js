/* Append only after existing highlight units and drill identities are allocated. */
window.HazzardMemoryAids = (() => {
  let pending;
  function load() {
    return pending ||= fetch('data/memory-aids.json').then(response => {
      if (!response.ok) throw Error('Memory aids unavailable. Reconnect and retry.');
      return response.json();
    }).catch(error => { pending = null; throw error; });
  }
  async function decorate(copy, chapter) {
    if (!/^\d+s$/.test(chapter) || copy.querySelector('.memory-aids')) return;
    if(window.HazzardStudyPage.structured(copy)){
      const slots=[...copy.querySelectorAll('[data-study-aid]')];
      const aids=(await load()).chapters[chapter]||[];
      let inlineMatched=0;
      for(const slot of slots){
        const aid=aids.find(a=>a.title===slot.dataset.studyAid);if(!aid)continue;
        inlineMatched++;
        const line=document.createElement('p');line.className='study-memory';line.dataset.readerMetadata='memory-aid';
        const cue=document.createElement('strong');cue.textContent=aid.mnemonic;
        const label=aid.title.replace(/\s*\(Table [^)]+\)/i,'');
        line.append(label+' · ',cue,' (');
        const pages=String(aid.page).match(/\d+/g)||[];
        pages.forEach((page,i)=>{if(i)line.append('–');const link=document.createElement('a');link.href='?chapter='+chapter.slice(0,-1)+'#p'+page;link.textContent=(i?'':'p')+page;line.append(link);});
        line.append(')');slot.replaceWith(line);
      }
      if(!aids.length||(!aids.some(a=>a.panel)&&inlineMatched>=aids.length))return;
    }
    const panel = document.createElement('details');
    panel.className = 'memory-aids'; panel.id = 'memory-aids'; panel.dataset.readerMetadata = 'memory-aids';
    const summary = document.createElement('summary'); summary.textContent = 'Memory aids';
    const body = document.createElement('div'); body.className = 'memory-aids-body';
    panel.append(summary, body); copy.append(panel);
    const contents = document.querySelector('[data-pane="contents"] .rows');
    let contentsRow;
    if (contents) {
      const row = document.createElement('li'), jump = document.createElement('button');
      jump.dataset.jump = panel.id; jump.textContent = 'Memory aids';
      // Open before the reader's existing delegated Contents navigation runs.
      jump.addEventListener('click', () => { panel.open = true; });
      row.append(jump); contents.insertBefore(row, contents.lastElementChild);
      contentsRow = row;
    }
    async function render() {
      body.textContent = 'Loading memory aids…';
      try {
        const data = await load(), aids = data.chapters[chapter];
        if (!Array.isArray(aids) || !aids.length) {
          panel.remove(); contentsRow?.remove(); return;
        }
        const fragment = document.createDocumentFragment();
        for (const aid of aids) {
          const section = document.createElement('section'); section.className = 'memory-aid';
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
            for (const text of group.items) {
              const item = document.createElement('li'); item.textContent = text; list.append(item);
            }
            section.append(list);
          }
          const citation = document.createElement('p'); citation.className = 'memory-aid-source';
          const page=document.createElement('a');
          page.href='?chapter='+chapter.replace(/s$/,'')+'#p'+String(aid.page).match(/\d+/)[0];
          page.textContent='Hazzard 8e · printed p'+aid.page;citation.append(page);
          section.append(citation);
          if (aid.tested?.questionId) {
            const tested = document.createElement('p'); tested.className = 'memory-aid-source';
            const question = document.createElement('a');
            question.href = '?chapter=bank&q=' + encodeURIComponent(HazzardMCQ.currentId(aid.tested.questionId));
            question.textContent = HazzardEvidence.label(aid.tested);
            question.addEventListener('click',()=>history.replaceState({...history.state,hazzardStudyMode:'notes',hazzardAidReturn:{scroll:document.querySelector('#readerScroll').scrollTop,question:aid.tested.questionId}},''));
            tested.append('Tested: ', question); section.append(tested);
          }
          if (aid.note) {
            const note = document.createElement('p'); note.className = 'memory-aid-note';
            note.textContent = aid.note; section.append(note);
          }
          fragment.append(section);
        }
        summary.textContent = 'Memory aids · ' + aids.length;
        body.replaceChildren(fragment);
      } catch (error) {
        const message = document.createElement('p'); message.setAttribute('role', 'alert');
        message.textContent = error.message || 'Memory aids could not be loaded.';
        const retry = document.createElement('button'); retry.textContent = 'Retry memory aids';
        retry.onclick = render; body.replaceChildren(message, retry);
      }
    }
    await render();
    if(history.state?.hazzardAidReturn)panel.open=true;
  }
  return {decorate};
})();
