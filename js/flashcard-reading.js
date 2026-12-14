/* Flashcard entry points used by the reader, with the deck loaded on entry. */
window.HazzardFlashcardReading=(()=>{
  const {KEY,progress,highlightId,isPersonal}=HazzardFlashcardStore;
  let dueIndex;
  function index(){
    return dueIndex ||= fetch('data/flashcard-due-index.json').then(async r=>{
      if(!r.ok)throw Error('Flashcard index unavailable');
      const data=await r.json();
      return {chapters:new Set(data.chapters),cards:data.ids.map((id,i)=>({id,chapter:data.scope[i],part:data.part[i],recallKeys:data.legacy[id]}))};
    }).catch(e=>{dueIndex=null;throw e;});
  }
  function personalCards(records=progress().cards){
    return Object.entries(records).filter(([id,r])=>isPersonal(id)&&!r.removed)
      .map(([id,r])=>({...r.passage,id,questionIds:r.passage.questionId?[r.passage.questionId]:[]}));
  }
  function hasHighlight(id,records=progress().cards){return Boolean(records[id]?.passage&&!records[id].removed);}
  function writable(){
    const saved=progress();
    if(HazzardStorage.blockedKeys().includes(KEY))throw Error('Restore your flashcards before editing them.');
    return saved;
  }
  const withCardLock=write=>navigator.locks?.request?navigator.locks.request(KEY,write):Promise.resolve().then(write);
  function addHighlight(id,passage){return withCardLock(()=>{
    const saved=writable();
    if(hasHighlight(id,saved.cards))return;
    saved.cards[id]={passage,grade:'new',at:Math.max(Date.now(),(saved.cards[id]?.at||0)+1)};
    HazzardStorage.setItem(KEY,JSON.stringify(saved));
    dispatchEvent(new Event('hazzard-flashcards-change'));
  });}
  function removeHighlights(ids){return withCardLock(()=>{
    const saved=writable();
    for(const id of ids)if(hasHighlight(id,saved.cards)){
      saved.cards[id]={removed:true,at:Math.max(Date.now(),saved.cards[id].at+1)};
    }
    HazzardStorage.setItem(KEY,JSON.stringify(saved));
    dispatchEvent(new Event('hazzard-flashcards-change'));
  });}

  function askKeep(ids){
    if(!ids.length)return;
    const records=progress().cards,linked=ids.filter(id=>hasHighlight(id,records));
    if(!linked.length)return;
    const dialog=document.getElementById('keepFlashcards');
    const pending=new Set([...(dialog.pending||[]),...linked]);
    dialog.pending=pending;
    dialog.querySelector('p').textContent=pending.size===1?'Keep the flashcard from this highlight?':'Keep the '+pending.size+' flashcards from these highlights?';
    dialog.onclose=()=>{
      dialog.pending=null;
      if(dialog.returnValue==='remove')removeHighlights([...pending]).catch(error=>window.alert(HazzardHealth.plain(error,'The flashcards could not be removed. Try again.')));
    };
    if(!dialog.open){dialog.returnValue='keep';dialog.showModal();}
  }
  function recallBlocks(root,chapter){
    const blocks=[];
    for(const answer of root.querySelectorAll('details')){
      const summary=answer.querySelector(':scope > summary');if(!summary)continue;
      const previous=answer.previousElementSibling;
      const label=previous?.textContent.trim().match(/^(\d+)[.)]\s+/);
      if(!answer.dataset.checkKey&&!(previous?.tagName==='P'&&label&&/^(answer|show answer|תשובה)$/iu.test(summary.textContent.trim())))continue;
      let heading=previous?.previousElementSibling;
      while(heading&&!/^H[1-6]$/.test(heading.tagName))heading=heading.previousElementSibling;
      const key=answer.dataset.checkKey||answer.dataset.recallKey||chapter+':'+(heading?.textContent.trim()==='Recall'?'recall-':'')+label[1];
      const prompt=answer.dataset.checkKey?summary:previous;
      blocks.push({answer,prompt,key,summary});
    }
    return blocks;
  }
  function foldRecall(copy,chapter,saved){
    if(!/^(?:\d+s|laws)$/.test(chapter))return;
    const normalize=s=>String(s||'').replace(/\s+/g,' ').trim();
    const quotes=[...Object.values(saved?.marks||{}),...Object.values(saved?.ranges||{})].map(m=>normalize(m.text)).filter(Boolean);
    for(const block of recallBlocks(copy,chapter)){
      const {answer,prompt,summary}=block;
      const retained=quotes.some(q=>normalize(prompt.textContent).includes(q)||normalize(answer.textContent).includes(q));
      if(retained){
        // A saved quotation from an earlier self-check stays under its original heading.
        const excerpt=document.createElement('div');excerpt.className='study-saved-recall';
        if(prompt!==summary)excerpt.append(prompt.cloneNode(true));
        for(const node of answer.childNodes)if(node!==summary)excerpt.append(node.cloneNode(true));
        if(prompt===summary&&quotes.some(q=>normalize(prompt.textContent).includes(q))){
          const title=document.createElement('p');title.textContent=prompt.textContent;excerpt.prepend(title);
        }
        answer.before(excerpt);
      }
      if(prompt!==summary)prompt.remove();answer.remove();
    }
    for(const h of copy.querySelectorAll('h2,h3,h4')){
      if(!/^(?:test yourself|recall(?:\s+drill)?|self[- ]test|quick recall|תרגול(?:\s*[—–-]\s*\d+\s*שאלות)?)$/iu.test(h.textContent.trim()))continue;
      let next=h.nextElementSibling;
      while(next?.matches('[hidden],.section-sources,[data-reader-metadata]'))next=next.nextElementSibling;
      if(!next||next.matches('h1,h2,h3,h4,.chapter-nav')){
        if(/^Test yourself$/i.test(h.textContent.trim()))h.hidden=true;
        else h.remove();
      }
    }
  }

  function buttonFor(scope,open){
    const button=document.createElement('button');button.type='button';button.textContent='Flashcards';
    button.setAttribute('aria-controls','flashcardView');button.onclick=()=>open(button,scope);
    return button;
  }
  function prepare(copy,chapter,open){
    if(/^(?:\d+|law)s$/.test(chapter)&&!copy.querySelector('.study-flashcards')){
      const entry=buttonFor(chapter.slice(0,-1),open);entry.className='study-flashcards';
      entry.dataset.readerMetadata='flashcards';entry.textContent=chapter==='laws'?'Practice law flashcards':'Practice chapter flashcards';
      const slot=copy.querySelector('[data-study-flashcards]');
      const studyTest=copy.querySelector(':scope > details.study-test');
      if(slot){const group=slot.closest('details');if(group){group.before(entry);slot.remove();}else if(studyTest&&!(slot.compareDocumentPosition(studyTest)&Node.DOCUMENT_POSITION_FOLLOWING)){studyTest.before(entry);slot.remove();}else slot.replaceWith(entry);}
      else if(chapter==='laws'){const end=studyTest||copy.querySelector('.chapter-nav');if(end)end.before(entry);else copy.append(entry);}
      else copy.querySelector('h1')?.after(entry);
      const baseCh=chapter.slice(0,-1);
      if(window.HazzardDeckChapters){
        entry.hidden=!window.HazzardDeckChapters.has(baseCh)&&!personalCards().some(c=>c.chapter===baseCh);
      }else{
        index().then(data=>{entry.hidden=!data.chapters.has(baseCh)&&!personalCards().some(c=>c.chapter===baseCh);}).catch(()=>{entry.hidden=false;});
      }
    }
  }
  return {KEY,progress,highlightId,index,personalCards,hasHighlight,addHighlight,askKeep,recallBlocks,foldRecall,buttonFor,prepare};
})();
