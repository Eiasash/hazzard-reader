/* Reading, passage marks and saved place. One instance follows the mounted article. */
window.HazzardCreateReadingTools=host=>{
  const {
    $, $$, router, PLACE_KEY, BOOKMARK_KEY, searchText,
    searchBlocks, manifestChapters, manifestLoaded, chapterSource, routeAnchor, macroYield, harrisonLesson, questionScreenName,
    readingChapterId, baseChapterId, orderedChapters, panel, syncLibraryHeader, findBar,
    markBar, clearMarkUndo, offerMarkUndo, placeUndo, readerScroll,
    markColours, chapterMarkUnits,
    closeStatistics, openPanel, returnReading, colourLabel, readingTopEdge, visibleReadingAnchor,
    holdReadingAnchor, saveDisplay, readingText, disableTextDrag, syncMarkingUI, readingReturnAnchor,
    markReadingLanding, restoreReadingReturn, readHighlights, updateStorageNotice,
    writeHighlights, searchWord, blockTextMap, mappedRange, clearLanding, updateFind,
    scrollReadingTo, revealReading, readJSON, flash, flushPendingNote, studyPlaceMove,
    landingKey, landingEdition, coordinateOnly, savedChapterPlace, savedPlaceMode, cancelPlaceSave,
    scrollPositions, setHeaderHidden, readerScrollSize, resumeReadingPlace, scrollFromReadingGutter, articleCache,
    maxCachedArticles, evictCachedArticle,
    disposeQuestions, loadReadingModules, HazzardRevisionFocus,
    READING_KEY, manualRead, refreshReadState, writeJSON, summaryChapters, summaryId, chapterHeader, currentPrimaryScroller, expectUserScroll, desktopPersistentBars
  }=host;
// Chrome starts native middle-button scrolling on the page surface, but not
// on links or inside the independently navigable Sections list.
document.addEventListener('mousedown',event=>{
  if(event.button!==1||!desktopPersistentBars.matches)return;
  const target=event.target;
  if(!target.closest('a[href],button,#readerSectionOutline')||target.closest('dialog,#chapterHeader,#bottomSlot'))return;
  const scroll=currentPrimaryScroller();
  if(!scroll?.matches('#readerScroll,#mcqViewport')||!scroll.contains(target))return;
  event.preventDefault();
  const origin=event.clientY;
  let y=origin,frame=0,dragged=false;
  function advance(){
    expectUserScroll();
    const distance=y-origin;
    scroll.scrollTop+=Math.sign(distance)*Math.max(0,Math.abs(distance)-12)/5;
    frame=requestAnimationFrame(advance);
  }
  function move(event){
    y=event.clientY;
    if(!dragged&&Math.abs(y-origin)>12){dragged=true;advance();}
  }
  function stop(){
    cancelAnimationFrame(frame);
    window.removeEventListener('mousemove',move);
    window.removeEventListener('mouseup',stop);
    window.removeEventListener('blur',stop);
    if(dragged){
      const prevent=event=>{if(event.button===1)event.preventDefault();};
      document.addEventListener('auxclick',prevent,{capture:true,once:true});
      setTimeout(()=>document.removeEventListener('auxclick',prevent,true),0);
    }
  }
  window.addEventListener('mousemove',move);
  window.addEventListener('mouseup',stop);
  window.addEventListener('blur',stop);
});
function readingToggle(chapter){
   const label=document.createElement('label'),checkbox=document.createElement('input');
   label.className='reading-toggle';checkbox.type='checkbox';checkbox.dataset.readToggle=chapter;checkbox.checked=manualRead(chapter);
   for(const words of ['Mark as read','Read']){const span=document.createElement('span');span.textContent=words;label.append(span);}
   label.prepend(checkbox);
   checkbox.onchange=()=>{
    const data=HazzardStorage.readProtected(READING_KEY,()=>({chapters:{}}));
    const old=data.chapters[chapter]||{ratio:0,read:false};
    const next={...old,read:!old.read,readAt:Math.max(Date.now(),(old.readAt||0)+1)};
     if(!writeJSON(READING_KEY,{...data,chapters:{...data.chapters,[chapter]:next}})){checkbox.checked=old.read;flash(HazzardHealth.trouble.readingSave);return;}
    refreshReadState(chapter);
    offerMarkUndo(()=>{
      const latest=HazzardStorage.readProtected(READING_KEY,()=>({chapters:{}}));
      const record=latest.chapters[chapter];
      if(record?.readAt!==next.readAt||record.read!==next.read)throw Error(HazzardHealth.trouble.changedProgress);
      const previous={...record,read:old.read,readAt:Math.max(Date.now(),next.readAt+1)};
      if(!writeJSON(READING_KEY,{...latest,chapters:{...latest.chapters,[chapter]:previous}}))throw Error(HazzardHealth.trouble.readingSave);
      refreshReadState(chapter);
    },next.read?'Marked as read':'Marked as unread');
    // Undo stands above this row, never on Next chapter.
    const undo=$('#markUndoToast'),over=undo.getBoundingClientRect().bottom+8-label.getBoundingClientRect().top;
    if(over>0)undo.style.translate='0 '+-over+'px';
  };
   return label;
}
const shortChapterHeaders={
  6:'Social Determinants of Health',
  7:'Decision Making and Advance Care Planning',
  17:'Community-Based Services and Home Care',
  25:'Management of Chronic Diseases',
  27:'Perioperative Care',
  30:'Nutrition Disorders and Obesity',
  39:'Disorders of Homeostasis',
  41:'Multiple Chronic Conditions',
  57:'Cognitive Changes in Aging',
  60:'Behavioral Symptoms of Dementia',
  64:'Traumatic Brain Injury',
  71:'Communication in Serious Illness',
  80:'Respiratory System and Pulmonary Disorders',
  84:'Lower GI Disorders',
  95:'Hematologic Malignancies',
  97:'Aging of the Endocrine System',
  100:'Myopathies, PMR, and Giant Cell Arteritis',
  101:'Rheumatoid Arthritis and Autoimmune Diseases',
  107:'HIV and Herpes Zoster',
  H459:'Myasthenia Gravis',
  H458:'Guillain-Barré Syndrome',
  H285:'NSTEMI and Unstable Angina',
  H102:'Iron Deficiency and Other Anemias',
  H317:'Cardiac Arrest and Sudden Cardiac Death',
  H319:'Renal and Urinary Tract Disease',
  H332:'Gastrointestinal Disease',
  H347:'Liver Disease',
  H295:'Respiratory Disease',
  H243:'Cardiovascular Disease'
};
function chapterNavigation(mcq){
  const {cid,copy,currentMode}=host;
  $('#reader .chapter-nav.endcap')?.remove();
  for(const fold of copy.querySelectorAll('details[open]:is('+examFolds+')'))setReadingFold(fold,false);
  for(const button of copy.querySelectorAll('.study-self-check > button[aria-expanded=true]'))button.click();
  const base=cid==='laws'?'law':cid==='articles'?'articles':cid.replace(/s$/,''),chapter=orderedChapters.find(c=>String(c.number)===base);
   const title=$('#chapterHeaderTitle');
   const syllabus=HazzardChapterLabel.syllabus(base);
   copy.querySelector('[data-reader-metadata="syllabus-status"]')?.remove();
   if(syllabus&&currentMode!=='questions'){
     const notice=document.createElement('p');notice.className='chapter-syllabus-status';
     notice.dataset.readerMetadata='syllabus-status';notice.textContent=syllabus;copy.prepend(notice);
   }
     const harrison=harrisonLesson(cid),citation=copy.hasAttribute('data-citation-lesson');
     const harrisonInfo=harrison?HazzardChapterLabel.harrison(cid,chapter?.title):null;
     copy.querySelector('[data-reader-metadata="harrison-chapter-number"]')?.remove();
     if(harrisonInfo){
       const line=document.createElement('p');line.className='harrison-chapter-number';
       line.dataset.readerMetadata='harrison-chapter-number';
       line.textContent='Harrison ch. '+harrisonInfo.number;copy.prepend(line);
     }
     const chapterTitle=harrison?(harrisonInfo?.name||HazzardChapterLabel(cid,chapter?.title)):citation?copy.querySelector('.law-lesson:not([hidden]) h2')?.textContent||'Harrison citation':base==='law'?'Israeli law':chapter?.title;
     title.textContent=copy.dataset.notLoaded?(copy.querySelector('h1')?.textContent||HazzardHealth.trouble.chapterUnavailable):shortChapterHeaders[base]||chapterTitle||(cid==='home'?'Home':cid==='drugs'?'Medicines':questionScreenName());
     title.title=harrison?(copy.querySelector('h1')?.textContent||title.textContent):citation?(copy.querySelector('.law-lesson:not([hidden]) h2')?.textContent||chapterTitle):base==='law'?chapterTitle:chapter?.title||title.textContent;
  const modes=chapterHeader.querySelector('.chapter-switch');modes.replaceChildren();
  const findLabel=mcq?.active?'Find questions':'Find on this page';
  $('#findToggle').setAttribute('aria-label',findLabel);$('#findToggle').title=findLabel;
  delete title.dataset.panel;title.disabled=true;title.setAttribute('aria-label',title.title);
  if(!chapter||citation||harrison&&!chapter.hasQuestions)return;
  const study=base==='law'?'laws':base==='articles'?'articles':base+'s',isStudy=cid==='articles'||cid!==base;
  const viaPractice=base==='articles'&&new URLSearchParams(location.search).get('via')==='practice';
  const views=harrison||base==='articles'?[[study,'Summary','']]:[[study,'Revision','revision'],[study,'Summary','full'],[base,'Book','']];
  for(const [id,label,focus] of views){
    if(!manifestChapters.some(c=>String(c.number)===id))continue;
    const tab=document.createElement('a');
    tab.href='?chapter='+encodeURIComponent(id)+(focus?'&focus='+focus:'')+(viaPractice?'&via=practice':'');
    if(focus)tab.dataset.summaryMode=focus==='revision'?'quick':'full';
    tab.innerHTML=HazzardIcon(label.toLowerCase());
    tab.append(label);
    if(currentMode!=='questions'&&cid===id&&(!focus||HazzardRevisionFocus.on()===(focus==='revision')))tab.setAttribute('aria-current','page');
    modes.append(tab);
  }
  if(chapter.hasQuestions!==false&&manifestChapters.some(c=>String(c.number)===study)){
    const questions=document.createElement('a');
    questions.innerHTML=HazzardIcon('question')+'Questions';
    questions.href='?chapter='+encodeURIComponent(study)+'&view=questions'+(viaPractice?'&via=practice':'');
    if(currentMode==='questions')questions.setAttribute('aria-current','page');
    modes.append(questions);
  }
  if(harrison)return;
  // The electives stand last in the list of chapters. In the chain they keep the place of their number.
  const sequence=[...isStudy?summaryChapters():orderedChapters].sort((a,b)=>(Number(a.number)||Infinity)-(Number(b.number)||Infinity)||0);
  if(currentMode==='questions'||copy.dataset.notLoaded)return;
  const next=sequence[sequence.indexOf(chapter)+1];
   HazzardReading.finish(copy,{next,readButton:readingToggle(cid),
    nextId:next?(isStudy||next.studyOnly?summaryId(next):String(next.number)):''});
}
function identifySections(root=host.copy){
  const targets=[];
  for(const heading of root.querySelectorAll('h2,h3,h4')){
  if(!HazzardChapterContent.isProseNode(heading))continue;
    if(heading.textContent.trim().toLowerCase()!=='key clinical points')continue;
    for(let block=heading.nextElementSibling;block&&!block.matches('h1,h2,h3,h4');block=block.nextElementSibling){
      if(block.matches('ol'))block.classList.add('clinical-point-list');
    }
  }
  for(const heading of root.querySelectorAll('h1,h2:not(.callout-heading),h3')){
  if(!HazzardChapterContent.isProseNode(heading))continue;
    targets.push({heading,target:heading.id||'reader-section-'+targets.length});
  }
  if(root===host.copy)host.contentsTargets=targets;
  return targets;
}
function paintUnit(u){for(const p of u.parts){if(p.closest('.exam-page-badge'))continue;if(u.marked){p.dataset.marked=u.colour;p.style.setProperty('--mark-colour','var(--hl-'+u.colour+')')}else{p.removeAttribute('data-marked');p.style.removeProperty('--mark-colour')}}}
function highlightText(u){return u.text.replace(/\s+/g,' ').trim()}
function prepareImages(root){
  for(const image of root.querySelectorAll('img')){
    const dimensions=HazzardChapterContent.pictureInfo(image);
    image.loading='lazy';image.decoding='async';
    if(dimensions){image.width=dimensions[0];image.height=dimensions[1]}
    if(image.dataset.src&&!image.hasAttribute('data-deferred-plate'))loadReadingImage(image);
  }
}
function loadReadingImage(image){
  if(!image.dataset.src)return;
  image.src=image.dataset.src;
  delete image.dataset.src;
}
const visiblePlates=new IntersectionObserver(entries=>{
  for(const entry of entries){
    if(!entry.isIntersecting||host.loadingRoute||!host.copy.contains(entry.target))continue;
    visiblePlates.unobserve(entry.target);
    entry.target.fetchPriority='low';
    loadReadingImage(entry.target);
  }
});

// --- manifest-driven chapter loader (future .md files; no code change per chapter) ---
const smoothPageMarkers=(...args)=>HazzardChapterContent.smoothPageMarkers(...args);

// A question retired since the page was written keeps its row in the text and never shows it.
function hideRetiredRows(article){
  for(const link of article.querySelectorAll('.study-question-row a[href*="chapter=bank"]')){
    if(HazzardMCQ.retired(new URLSearchParams(link.search).get('q')))link.closest('.study-question-row').hidden=true;
  }
  return article;
}
function deferTablePhotos(html){
  return html.replace(/<img\b[^>]*>/gi,tag=>{
    if(!/(?:\balt="Table\s+\d|_table-?\d)/i.test(tag)||!tag.match(/\ssrc="/))return tag;
    return tag.replace(/\ssrc="([^"]+)"/,' data-deferred-plate data-src="$1"');
  });
}
async function buildChapterElement(chapter,yieldSteps=false,readerPage=false){
  const id=String(chapter),entry=manifestChapters.find(e=>String(e.number)===id);
  if(!entry)throw Error(HazzardHealth.trouble.chapterUnavailable);
  const [text,layout]=await chapterSource(entry);
  if(layout?.retired)HazzardMCQ.noteRetired(layout.retired);
  if(entry.preparedText){
    if(!layout?.html)throw Error('Chapter layout does not match this release');
    const article=document.createElement('article');
    article.innerHTML=deferTablePhotos(layout.html);
    return hideRetiredRows(article);
  }
  let html=deferTablePhotos(HazzardChapterContent.renderMarkdown(text,id,window.HazzardChapterImages));
  // The browser's lazy-load lookahead can fetch an entire Ham's gallery before
  // the reader sees it. Only start its plates when they enter the actual viewport.
  if(readerPage)html=html.replace(/(<img\b[^>]*?)\bsrc="(chapters\/hams8e_[^"]+)"/g,
    '$1data-deferred-plate data-src="$2"');
  if(yieldSteps&&text.length>8000)await macroYield();
  const article=document.createElement('article');article.innerHTML=html;
  if(yieldSteps&&text.length>8000)await macroYield();
  if(layout){
    HazzardChapterContent.prepareChapterText(article,id,layout);
    if(yieldSteps&&text.length>8000)await macroYield();
  }
  return hideRetiredRows(article);
}
window.HazzardStudyPreview={async html(chapter){
  return (await buildChapterElement(chapter,false)).innerHTML;
}};
async function chapterArticle(id,yieldSteps=false,questionsOnly=false){
  const article=document.createElement('article');article.className='reading-copy';article.id='copy';article.dataset.chapterId=id;
  const names={bank:'Questions',mock:'Full past papers',drugs:'Medicines',home:'Home'};
  if(questionsOnly)article.dataset.questionShell='1';
  if(names[id]||questionsOnly){
    const heading=document.createElement('h1');
    heading.textContent=names[id]||'Questions';article.append(heading);return article;
  }
  const entry=manifestChapters.find(c=>String(c.number)===id);
  let fetchFailed=true;
  if(entry){
    try{
       const built=await buildChapterElement(id,yieldSteps,true);
      built.className='reading-copy';built.id='copy';built.dataset.chapterId=id;
      // This original label reserves its published sentence ID in older chapters.
      const edition=document.createElement('p');edition.className='eyebrow';edition.hidden=true;
      edition.textContent=/^laws?$/.test(id)?'PRIMARY LAW':id==='articles'?'REQUIRED ARTICLES':'CHAPTER '+id.replace(/s$/,'')+' / HAZZARD';built.prepend(edition);
       if(!built.querySelector('h1'))throw Error('Missing chapter title');
       return built;
    }catch(error){
      fetchFailed=!navigator.onLine||HazzardHealth.isNetwork(error);
      if(!fetchFailed)HazzardHealth.error('chapter build',error,{chapter:id});
    }
  }
  article.dataset.notLoaded='true';
  const unknown=manifestLoaded&&!entry;
  const title=document.createElement('h1'),message=document.createElement('p'),home=document.createElement('a');
  title.className='sr-only';
  title.textContent=unknown?HazzardHealth.trouble.notFound:HazzardHealth.trouble.chapterUnavailable;
  message.textContent=unknown?HazzardHealth.trouble.missingChapter:fetchFailed?HazzardHealth.trouble.chapter:HazzardHealth.trouble.chapterRender;
  home.href='?home=1';home.textContent='Home';
  if(!unknown){
    const actions=document.createElement('div');actions.className='home-actions';
    const retry=document.createElement('button');retry.type='button';retry.textContent='Retry chapter';
    retry.onclick=()=>manifestLoaded?router.go(location.href,{force:true}):location.reload();
    actions.append(retry,home);article.append(title,message,actions);
  }else article.append(title,message,home);
  if(unknown&&navigator.onLine)fetch('manifest.json?check-newer=1',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(latest=>{
    if(!latest?.chapters?.some(c=>String(c.number)===id))return;
    title.textContent='This chapter needs the reader update';message.textContent='An update includes this page.';
    navigator.serviceWorker?.getRegistration().then(reg=>reg?.update()).catch(()=>{});
  }).catch(()=>{});
  return article;
}

let placedUnits=new Map();
function unitParts(id){
  const u=placedUnits.get(id);if(u?.parts?.length)return u.parts;
  const r=rangeMarks.get(id);if(!r)return [];
  return r.spans?.length?r.spans:(r.fallbackNodes||[]);
}
function matchUnitEntries(entries,unitsMap,index){
  const matched=new Map(),occupied=new Set(),unmatched=[];
  for(const entry of entries){
    const anchored=unitsMap.get(entry.id);
    if(anchored&&!occupied.has(anchored)&&highlightText(anchored)===entry.mark.text.replace(/\s+/g,' ').trim()){
      matched.set(entry,anchored);occupied.add(anchored);continue;
    }
    const range=index&&host.passages.resolveRangeInIndex(entry.mark,index,index.root.dataset.chapterId);
    const node=range&&index.nodes[range.start];
    const unit=node&&unitsMap.get(node.parentElement.closest('[data-unit]')?.dataset.unit);
    const endNode=range&&index.nodes[range.end-1];
    if(unit&&!occupied.has(unit)&&unit.parts.some(p=>p.contains(endNode))
        &&host.passages.annotationText(highlightText(unit)).text===host.passages.annotationText(entry.mark.text).text){
      matched.set(entry,unit);occupied.add(unit);
    }else unmatched.push(entry);
  }
  return {matched,unmatched};
}
function resolveUnitQuotes(saved,index,pieces){
  placedUnits=new Map();
  const entries=Object.entries(saved.marks).map(([id,mark])=>({id,mark}));
  const {matched,unmatched}=matchUnitEntries(entries,host.unitMap,index);
  host.highlightHistory=[...(saved.history||[])];
  for(const [entry,unit] of matched){
    // DOM position may move. Keep the saved identity, note, quote and timestamp intact.
    placedUnits.set(entry.id,unit);unit.marked=true;unit.record=entry.mark;unit.colour=entry.mark.colour;paintUnit(unit);
    for(const part of unit.parts)part.dataset.savedUnit=entry.id;
  }
  for(const entry of unmatched){
    if(index&&host.passages.placeRange(entry.id,entry.mark,index,pieces).placed){
      for(const span of rangeMarks.get(entry.id).spans)span.dataset.recordKind='marks';
    }else host.highlightHistory.push({id:entry.id,...entry.mark});
  }
}

function* restoreHighlightSteps(){
  try{
    let saved=readHighlights();
    unplacedRanges=[];
    clearPointBadges(host.copy);
    const ranges=Object.entries(saved.ranges||{}),pieces=new Map();
    const needsBookIndex=ranges.some(([,m])=>m.bookText)||Object.entries(saved.marks).some(([id,mark])=>
      !host.unitMap.has(id)||highlightText(host.unitMap.get(id))!==mark.text.replace(/\s+/g,' ').trim());
    const bookIndex=needsBookIndex?yield* host.passages.textIndexSteps(host.copy,n=>!n.parentElement.closest('.exam-page-badge')):null;
    const legacyIndex=ranges.some(([,m])=>!m.bookText)?yield* host.passages.textIndexSteps(host.copy):null;
    resolveUnitQuotes(saved,bookIndex,pieces);
    for(const [id,m] of ranges){
      const res=host.passages.placeRange(id,m,m.bookText?bookIndex:legacyIndex,pieces);
      if(!res.placed)unplacedRanges.push({id,...m});
      yield;
    }
    for(const end of host.copy.querySelectorAll('[data-noted]'))end.removeAttribute('data-noted');
    for(const node of host.copy.querySelectorAll('[data-mark-key]')){
      node.removeAttribute('data-mark-key');node.removeAttribute('data-point');node.removeAttribute('data-point-ink');node.removeAttribute('tabindex');node.removeAttribute('role');
    }
    for(const {kind,id,mark} of bookItems(saved)){
      const parts=unitParts(id).filter(n=>n.textContent.trim()&&!n.closest('[data-reader-metadata],.exam-page-badge'));
      const node=parts[0];
      if(mark.note?.trim()&&node)parts.at(-1).dataset.noted=id;
      if(node){node.dataset.markKey=id;node.tabIndex=0;node.setAttribute('role','button');if(mark.number){node.dataset.point=mark.number;node.dataset.pointInk=mark.colour;}}
      yield;
    }
    paintFlashcardMarks(host.copy);
    syncPointBadges(host.copy);
    host.syncedHighlightRaw=HazzardStorage.storedValue(host.highlightStorageKey);
  }catch{host.highlightLoadFailed=true}
  updateStorageNotice();
}
// Marks whose words this page no longer has, folded at its end. They stay unattached and unchanged (Notebook keeps them too).
function showEarlierText(){
  host.copy.querySelector(':scope > .earlier-text')?.remove();
  const lost=[...unplacedRanges,...host.highlightHistory];
  if(!lost.length)return;
  const fold=document.createElement('details'),heading=document.createElement('summary');
  fold.className='earlier-text';fold.dataset.readerMetadata='earlier-text';
  heading.textContent=HazzardAnswerHighlights.EARLIER_TEXT+' · '+lost.length;fold.append(heading);
  for(const {text,colour} of lost){
    const line=document.createElement('p');
    line.dir='auto';line.textContent=text;line.style.setProperty('--mark-colour','var(--hl-'+colour+')');
    fold.append(line);
  }
  host.copy.append(fold);
}
function restoreHighlights(){
  for(const _ of restoreHighlightSteps()){ /* Keep an edit synchronous with the gesture that saved it. */ }
}
async function restoreChapterHighlights(stale){
  let until=performance.now()+16;
  for(const _ of restoreHighlightSteps()){
    if(performance.now()<until)continue;
    await macroYield();
    if(stale())return;
    until=performance.now()+16;
  }
}

// A teaching cue selects a line within one reading mode. It never searches
// another chapter, an exam list, or text belonging to a different tab.
function teachingMatch(record,id,medicine=false){
  if(!record||record[0]!==host.copy.dataset.chapterId)return null;
  const [,mode,cue,rowName]=record;
  const root=mode.startsWith('ima-harrison-')?host.copy.querySelector('#law-card-'+CSS.escape(mode)):host.copy;
  if(!root)return null;
  const needle=cue.split(' ');
  const tokens=/[\p{L}\p{N}]+/gu;
  for(const block of root.querySelectorAll('p,li,td,th,.cell-line,h2,h3,h4,figcaption,figure>.reading-table-title,.memory-aid-cue,.hook-heading strong,dt,dd')){
    if(HazzardRevisionFocus.hides(block)||block.closest('.study-test,.exam-links,.exam-count,.chapter-exam-membership,.chapter-sources,.reading-source-former,.study-question-row,.article-question,.read-inline-question,.memory-aid-source')||
        block.querySelector('p,li,td,th')&&!block.matches('li'))continue;
    const map=blockTextMap(block,block.matches("figure>.reading-table-title"));
    if(rowName){
      // A table that groups its rows moves the first column into a heading: a medicine then names its row from the next cell.
      const cells=[...block.closest('tr')?.cells||[]].slice(0,medicine?2:1);
      if(!cells.some(cell=>(blockTextMap(cell).text.toLowerCase().match(tokens)||[]).join(' ').startsWith(rowName)))continue;
    }
    const parts=Array.from(map.text.matchAll(tokens));
    for(let i=0;i+needle.length<=parts.length;i++){
      if(!needle.every((word,j)=>parts[i+j][0].toLowerCase()===word))continue;
      const at=parts[i].index,last=parts[i+needle.length-1];
      const hit=mappedRange(map,at,last.index+last[0].length-at);
      // The lead of a list may carry its own teaching before its subpoints.
      // A cue belongs to one item, never to words from a parent and a child.
      if(!hit||block.matches('li')&&[hit.startContainer,hit.endContainer].some(node=>node.parentElement.closest('li')!==block))continue;
      const hidden=block.closest('[hidden]');
      if(hidden?._noteButton){
        if(!hidden.matches('details.content-note.reading-guide'))continue;
        // Open this source in place so the quoted line can be marked.
        // Restore the normal note button once the reader closes it.
        hidden.hidden=false;
        const trigger=hidden._noteButton;
        const separate=trigger.matches('.reading-guidance-link');
        if(separate)trigger.hidden=true;
        const close=()=>{
          if(hidden.open)return;
          hidden.hidden=true;
          if(separate)trigger.hidden=false;
          hidden.removeEventListener('toggle',close);
        };
        hidden.addEventListener('toggle',close);
      }
      for(let d=block.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;
      HazzardStudyPage.reveal(block);
      if(block.getClientRects().length)return {hit,block};
    }
  }
  // A revised paper can replace the wording while retaining the question
  // link directly above its answer. Never land on the question count.
  if(record[0]==='articles'){
    for(const line of root.querySelectorAll('.article-question [data-question]')){
      if(line.dataset.question!==id)continue;
      const block=line.closest('.article-question').nextElementSibling;
      if(!block?.matches('p:not(.article-question,.section-sources)'))continue;
      const map=blockTextMap(block);
      const first=map.text.match(/^.+?[.!?](?:\s|$)/)?.[0]||map.text;
      const hit=mappedRange(map,0,first.trimEnd().length);
      if(hit&&block.getClientRects().length)return {hit,block};
    }
  }
  return null;
}

async function landEvidence(node,url){
  const cue=url.searchParams.get('evidenceCue')||'',key=url.searchParams.get('evidenceKey')||'';
  if(!cue&&!key)return false;
  const first=url.searchParams.get('evidencePages')?.match(/^(\d+)-(\d+)$/)||
    url.hash.match(/^#(?:exam-)?p(\d+)(?:$|-)/);
  if(!first)return false;
  const page=host.copy.querySelector('a.pg#p'+first[1]);
  if(!page)return false;
  const table=url.searchParams.get('evidenceTable');
  const frame=/^\d+-\d+[a-z]?$/.test(table||'')&&host.copy.querySelector('.reading-table-frame[data-printed-object="table '+table+'"]');
  // Some intervening page marks belong to a table placed after its first
  // mention. A lower numbered page cannot end this citation.
  const follows=(start,end)=>start.compareDocumentPosition(end)&Node.DOCUMENT_POSITION_FOLLOWING;
  const end=[...host.copy.querySelectorAll('a.pg[data-page]')].find(el=>
    Number(el.dataset.page)>Number(first[2]||first[1])&&follows(page,el));
  const {extractCompanionTokens:tokens,scoreCompanionCandidate:compare}=HazzardChapterContent;
  const [choice,lead]=key.split('**');
  const query=tokens(key,true),answer=tokens(choice,true),point=tokens(lead||choice,true);
  const needle=cue.replace(/\s+/g,' ').trim().toLowerCase();
  const marked=host.copy.querySelector('#'+CSS.escape(url.hash.slice(1)))?.closest('p,li,tr');
  let best=null;
  for(const block of (frame||host.copy).querySelectorAll('tr,p,li')){
    if(!frame&&(!follows(page,block)&&!block.contains(page)||end&&!follows(block,end)))continue;
    if(block.closest('[data-reader-metadata],.reading-table-title,.chapter-sources,.reading-source-former,.study-test,.read-inline-question,.study-question-row,.article-question,.chapter-exam-membership,.exam-links,.exam-count')||
        !block.matches('tr')&&(block.closest('tr')||block.querySelector('p,li,td,th')))continue;
    const row=block.matches('tr'),map=row?null:blockTextMap(block);
    const text=row?[...block.cells].map(cell=>cell.textContent).join(' '):map.text;
    if(!text.trim())continue;
    const at=needle?text.toLowerCase().indexOf(needle):-1;
    if(at>=0&&!/^(?:table|figure)\s+\d+[-–]\d+[a-z]?$/i.test(needle)){
      if(row)await landOnPassage(block);
      else await landOnMatch(mappedRange(map,at,needle.length)||block,block);
      return true;
    }
    // A row keeps its patient and its comparison together. In running prose
    // use the reader's sentence offsets, even across inline terms and marks.
    const units=row?[{text}]:HazzardHighlighter.sentences(text);
    for(const unit of units){
      const words=tokens(unit.text);
      const focus=compare(unit.text,words,answer,[]);
      const overlap=compare(unit.text,words,query,[]);
      const main=compare(unit.text,words,point,[]);
      const hits=[...words.words].filter(w=>query.words.has(w));
      const score=(overlap+focus+main+(block===marked?6:0))/(1+words.words.size/50);
      // A number, a common word or a single stem cannot justify a highlight.
      if(!(frame&&hits.length)&&!(marked===block&&hits.length>=2)&&
          !(hits.length>=2&&main>0&&(focus>=4||overlap>=10)))continue;
      if(!best||score>best.score)best={block,score,range:!row&&mappedRange(map,unit.start,unit.text.trimEnd().length)};
    }
  }
  if(best?.range)await landOnMatch(best.range,best.block);
  else if(best)await landOnPassage(best.block);
  else await landOnMatch(frame||marked||node);
  return true;
}
async function landOnPassage(node){
  if(HazzardRevisionFocus.hides(node))HazzardRevisionFocus.sync(!!node.closest('[data-reading-quick-only]'));
  // A link to a specific row has priority over the table's title.
  const row=node.closest('tr');
  const figure=node.closest('.reading-table-frame')||node.closest('figure');
  const source=row||(node.matches('img,svg')&&figure?.querySelector('.reading-table-title'))||
    (node.matches('img,svg')&&figure?figure:node);
  const range=document.createRange();
  range.selectNodeContents(source);
  if(range.toString().trim()&&!source.matches('figure,details,section,article,table,svg')){
    await landOnMatch(range,source);
  }else{
    await landOnMatch(source);
    if(source.isConnected&&host.copy.contains(source)){
      source.classList.add('notebook-arrival-fallback');
      setTimeout(()=>source.classList.remove('notebook-arrival-fallback'),1800);
    }
  }
}
function landOnMatch(target,block){
  const revealed=HazzardStudyPage.reveal(target);
  if(revealed!==target){target=revealed;block=null;}
  const element=block||target,href=location.href;host.landingUntil=performance.now()+500;
  revealReading(element,{block:'nearest',inline:'nearest'});
  setHeaderHidden(false);
  const align=()=>{
    if(location.href!==href||!(element instanceof Range?element.startContainer:element).isConnected)return;
    const v=readerScroll.getBoundingClientRect();
    const top=readingTopEdge()+12;
    const bottom=Math.min(v.bottom,window.visualViewport?.height+(window.visualViewport?.offsetTop||0)||innerHeight);
    const r=target.getClientRects()[0]||target.getBoundingClientRect();
    const table=element.closest('.table-wrap');if(table){const box=table.getBoundingClientRect();if(r.left<box.left+8||r.right>box.right-8)table.scrollLeft+=r.left-box.left-12}
    // A dose or limit without its row label can belong to the next drug
    // on screen. Bring the row into view if the match will fit beside it.
    const row=element.closest('tr')?.getBoundingClientRect();
    const lead=row&&row.top<=r.top&&r.bottom-row.top<(bottom-top)*.72?row.top:r.top;
    readerScroll.scrollBy(0,lead-(top+Math.min(32,Math.max(0,bottom-top)*.12)));
  };
  align();
  if(target instanceof Range&&CSS.highlights)CSS.highlights.set('page-find-current',new Highlight(target));
  return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{align();setTimeout(()=>{align();resolve();},180);})));
}

async function revealSearch(payload,url){
  let target;try{target=JSON.parse(payload);}catch{return false;}
  if(typeof target?.q!=='string'||!target.q||typeof target.excerpt!=='string'||!target.excerpt)return false;
  const syllabus=panel.open&&panel.dataset.currentPane==='syllabus';
  const root=syllabus?$('#syllabusContent'):host.copy;
  const expected=target.excerpt.toLowerCase(),query=target.q.toLowerCase();
  const offset=Number.isInteger(target.offset)?target.offset:expected.indexOf(query);
  if(offset<0)return false;
  let best=null;
  // A new Chapters link carries its own view. Old links still search
  // both modes so the original passage can reveal the appropriate tab.
  const fixedView=url.searchParams.has('focus');
  for(const block of searchBlocks(root,!fixedView)){
    // Generated inline labels can split an otherwise exact phrase.
    if(!query.includes(' ')&&!block.textContent.toLowerCase().includes(query))continue;
    const map=blockTextMap(block),text=map.text.toLowerCase();
    for(let at=text.indexOf(query);at>=0;at=text.indexOf(query,at+query.length)){
      if(target.partial===false&&(searchWord.test(text[at-1]||'')||searchWord.test(text[at+query.length]||'')))continue;
      let before=0,after=0;
      while(before<offset&&before<at&&expected[offset-before-1]===text[at-before-1])before++;
      while(offset+query.length+after<expected.length&&expected[offset+query.length+after]===text[at+query.length+after])after++;
      const score=before+after;
      if(!best||score>best.score)best={block,at,score};
    }
  }
  if(!best)return false;
  const {block,at}=best;
  if(!syllabus){
    if(HazzardRevisionFocus.hides(block))HazzardRevisionFocus.sync(!!block.closest('[data-reading-quick-only]'));
    HazzardStudyPage.reveal(block);
    await root._abbrReady;
    if(host.copy!==root)return true;
  }
  if(!block.isConnected||location.href!==url.href)return true;
  const map=blockTextMap(block),range=mappedRange(map,at,query.length);
  if(syllabus){
    block.scrollIntoView({block:'center',behavior:'instant'});
    if(range&&CSS.highlights)CSS.highlights.set('page-find-current',new Highlight(range));
  }else await landOnMatch(range||block,block);
  if(range)setTimeout(()=>{if(CSS.highlights?.get('page-find-current')?.has(range))CSS.highlights.delete('page-find-current');},3500);
  return true;
}

let rangeMarks=new Map(),unplacedRanges=[];
const editor=$('#highlightEditor'),noteField=$('#markNote');
// After one tap on Number, each new highlight in the same section or question takes the next number, until Done.
let numbering=null;
const numberHint=document.createElement('div');
numberHint.className='reader-selection-hint';numberHint.id='numberHint';numberHint.hidden=true;
numberHint.innerHTML='<span role="status"></span><button type="button">Done</button>';
const [numberHintText,numberHintButton]=numberHint.children;
document.body.append(numberHint);
// The next question ends it, however it was opened.
const questionWatch=new MutationObserver(()=>syncNumbering());
function stopNumbering(){numbering=null;questionWatch.disconnect();syncNumbering();}
numberHintButton.onclick=()=>{if(host.erasing)clearEraseMode();else stopNumbering();};
function showNumberHint(message,action){
  numberHintText.textContent=message;numberHintButton.textContent=action;
  numberHint.hidden=false;placeUndo();
}
function syncNumbering(){
  if(host.erasing){showNumberHint('Hold, then drag over highlights to erase them','Cancel');return;}
  if(!numbering){numberHint.hidden=true;placeUndo();return;}
  const root=numbering.kind==='answer'?document.querySelector('.mcq-question[data-mark-prompt],.mcq-explanation'):host.copy;
  const shown=numbering.ids.map(id=>root?.querySelector('[data-mark-key="'+CSS.escape(id)+'"][data-point]')).filter(node=>node?.getClientRects().length);
  if(!shown.length){stopNumbering();return;}
  // The run can hold numbers from an earlier visit: count on to its last one.
  const points=[...root.querySelectorAll('[data-mark-key][data-point]')];
  let last=Math.max(...shown.map(node=>points.indexOf(node)));
  while(Number(points[last+1]?.dataset.point)===Number(points[last].dataset.point)+1)last++;
  const next=Number(points[last].dataset.point)+1;
  showNumberHint((numbering.kind==='answer'?'The next highlight gets number ':'Next in this section: number ')+next,'Done');
}
function startNumbering(kind,id){
  let place=null;
  if(kind!=='answer'){
    const item=placedBookItems(readHighlights()).find(i=>i.id===id);
    if(!item)return;
    place=item.group;
  }
  numbering={kind,key:host.highlightStorageKey,place,ids:[id]};
  if(kind==='answer')questionWatch.observe(document.querySelector('#mcqViewport'),{childList:true,subtree:true});
  closeMark();syncNumbering();
}
addEventListener('hazzard-summary-mode',stopNumbering);
addEventListener('hazzard-answer-highlights-ready',()=>{if(numbering?.kind==='answer')syncNumbering();});

let activeMark=null,stopStroke=()=>{};
function bookItems(saved){
  return ['marks','ranges'].flatMap(kind=>Object.entries(saved[kind]||{}).map(([id,mark])=>({kind,id,mark})));
}
function bookGroup(ix,start){
  let low=0,high=ix.sections.length;
  while(low<high){const mid=(low+high)>>>1;if(ix.sections[mid].offset<=start)low=mid+1;else high=mid;}
  return low?ix.sections[low-1].heading:null;
}
function placedBookItems(saved,ix=host.passages.bookTextIndex()){
  // Only trust misses from this page's last paint of this exact store.
  // A legacy range used a different index and still needs a lookup here.
  const items=[],missing=saved._baseRaw===host.syncedHighlightRaw&&!host.highlightLoadFailed
    ?new Set([...unplacedRanges,...host.highlightHistory.slice(saved.history?.length||0)]
      .filter(mark=>mark.bookText===true).map(mark=>mark.id)):null;
  for(const item of bookItems(saved)){
    if(missing?.has(item.id))continue;
    const parts=item.kind==='marks'?unitParts(item.id):rangeMarks.get(item.id)?.spans;
    const nodes=parts?.filter(node=>host.copy.contains(node)&&!node.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),.exam-page-badge'));
    if(nodes?.length){
      const range=document.createRange();range.setStartBefore(nodes[0]);range.setEndAfter(nodes.at(-1));
      const offsets=host.passages.bookOffsets(ix,range);
      items.push({...item,...offsets,group:bookGroup(ix,offsets.start)});
    }else if(item.mark.bookText!==false){
      const match=host.passages.resolveRangeInIndex(item.mark,ix,host.cid);
      if(match)items.push({...item,...match,group:bookGroup(ix,match.start)});
    }
  }
  return items;
}
// A list keeps to its paragraph, bullets or table. A number started elsewhere begins again at 1,
// unless it is put between two numbers of one run.
function sameNumberList(ix,a,b){
  const list=item=>{const node=ix.nodes[item.start]?.parentElement;return node?.closest('table,ul,ol')||node?.closest('p,li,blockquote,h2,h3,h4');};
  const first=list(a);
  return Boolean(first&&first===list(b));
}
function numberBookMark(saved,kind,id,fresh,ix=host.passages.bookTextIndex()){
  const record=saved[kind][id];record.number=1;
  const items=placedBookItems(saved,ix),self=items.find(i=>i.id===id);
  if(!self)return;
  const others=items.filter(i=>i.id!==id),numbered=orderedNumberedItems(others);
  const at=numbered.findIndex(i=>i.start>self.start||i.start===self.start&&i.end>self.end);
  const next=at<0?null:numbered[at],prev=at<0?numbered.at(-1):numbered[at-1];
  const same=item=>Boolean(item&&sameNumberList(ix,item,self));
  // Numbers follow the page: a highlight above the first of a list becomes its 1, and the others move up.
  if(next?.mark.restart&&(!fresh&&numbering?.ids.includes(next.id)||same(next)&&!same(prev))){
    record.colour=next.mark.colour;delete next.mark.restart;restartPointsFrom(items,id,'at');return;
  }
  if(fresh&&(!prev||!next||next.mark.restart)&&!same(prev)&&!same(next)){
    if(prev)record.restart=true;
    if(next&&!next.mark.restart){next.mark.restart=true;next.mark.at=Math.max(Date.now(),(next.mark.at||0)+1);}
    return;
  }
  record.colour=pointRunColour(others,self.start,self.end)||record.colour;
  record.number=nextPointNumber(others,self.start,self.end);
  renumberPointRun(items,id,'at');
}
function continueNumbering(saved,created,ix){
  if(!numbering||numbering.kind==='answer')return;
  const items=placedBookItems(saved,ix),here=numbering.key===host.highlightStorageKey&&created.length
    &&created.every(id=>items.find(i=>i.id===id)?.group===numbering.place);
  if(!here){if(created.length)stopNumbering();return;}
  for(const id of created){numberBookMark(saved,'ranges',id,false,ix);numbering.ids.push(id);}
}
function changeBookRange(saved,ix,start,end){
  const items=placedBookItems(saved,ix);
  const sameBlock=sameBlockForIndex(ix);
  const plan=planHighlightStroke(ix.s,start,end,items,{colour:host.colour,sameBlock});
  if(plan.noChange){
    if(plan.openItem){
      const choices=(plan.choices||[plan.openItem]).map(i=>[i.kind,i.id]);
      return {changed:false,openItem:{kind:plan.openItem.kind,id:plan.openItem.id,choices}};
    }
    return {changed:false};
  }
  const deletedAt=HazzardStorage.removals.read().highlights[host.cid]||{};
  for(const item of plan.consumed)delete saved[item.kind][item.id];
  function put(left,right,fields,id='r'+crypto.randomUUID()){
    const quote=host.passages.rangeQuote(ix,left,right);
    if(!quote)return;
    const record={...fields,...quote};
    const signature=HazzardStorage.removals.rangeSignature(record);
    record.at=Math.max(Date.now(),(record.at||0)+1,(deletedAt[signature]||0)+1);
    (saved.ranges||={})[id]=record;created.push(id);
  }
  const reusedIds=new Set(),created=[];
  for(const piece of plan.create){
    const group=piece.group||[];
    const chosen=group.find(i=>i.kind==='ranges'&&!reusedIds.has(i.id)&&window.HazzardFlashcardReading?.hasHighlight(HazzardFlashcardReading.highlightId(host.cid,'ranges',i.id)))
      ||group.find(i=>i.kind==='ranges'&&!reusedIds.has(i.id));
    const fields={colour:host.colour};
    // The view it was made in, for the Notebook's grouping (notebookSource): Summary or Revision on a Summary page.
    if(host.copy.dataset.summaryMode)fields.view=host.copy.dataset.summaryMode==='quick'?'revision':'summary';
    if(chosen){fields.at=chosen.mark.at;reusedIds.add(chosen.id);}
    if(piece.notes.length)fields.note=piece.notes.join('\n');
    put(piece.start,piece.end,fields,chosen?.id);
  }
  const consumedFlashIds=new Set(plan.consumed.map(i=>HazzardFlashcardReading.highlightId(host.cid,i.kind,i.id)));
  return {changed:true,consumedFlashIds,created};
}
function eraseBookRange(saved,ix,start,end){
  const items=placedBookItems(saved,ix),hit=planEraseStroke(ix.s,start,end,items);
  if(!hit.length)return;
  const changes=[{key:host.highlightStorageKey,before:structuredClone(saved),after:saved}];
  for(const item of hit)delete saved[item.kind][item.id];
  if(hit.some(item=>item.mark.number))renumberAfterPointRemoval(items,hit.map(item=>item.id),'at');
  const writes=changes.filter(({before,after})=>JSON.stringify(before)!==JSON.stringify(after));
  writeBookChanges(writes);
  offerMarkUndo(undoBookChanges(writes),hit.length===1?'1 highlight removed':hit.length+' highlights removed');
}
function writeBookChanges(changes){
  // Offer the flashcard prompt after the mark and its removal record have been saved.
  const keys=changes.map(change=>change.key);
  if(keys.some(key=>HazzardStorage.blockedKeys().includes(key)))throw Error(HazzardHealth.trouble.recoverHighlight);
  const raw=new Map([...keys,HazzardStorage.removals.key].map(key=>[key,HazzardStorage.storedValue(key)]));
  const removedCards=[];
  try{
    for(const {key,before,after} of changes){
      writeHighlights(after,key,after._baseRaw,{});
      for(const {kind,id} of bookItems(before)){
        if(!after[kind]?.[id])removedCards.push(HazzardFlashcardReading.highlightId(after.chapterId,kind,id));
      }
    }
  }catch(error){
    for(const [key,value] of raw){
      if(HazzardStorage.storedValue(key)===value)continue;
      if(value===null)HazzardStorage.putRaw(key,null);else HazzardStorage.putRaw(key,value);
    }
    throw error;
  }
  resyncHighlights();
  if(localStorage.getItem(HazzardFlashcardStore.KEY))HazzardFlashcardReading.askKeep(removedCards);
}
function undoBookChanges(changes){
  window.HazzardDebug?.study?.bookChanges(changes);
  return ()=>{
    const writes=[];
    for(const {key,before,after} of changes){
      const current=readHighlights(key);
      if(JSON.stringify(current)!==JSON.stringify(after))throw Error(HazzardHealth.trouble.undoHighlight);
      const removals=HazzardStorage.removals.read().highlights[before.chapterId]||{};
      for(const {kind,id,mark} of bookItems(before)){
        if(JSON.stringify(mark)===JSON.stringify(current[kind]?.[id]))continue;
        const signature=kind==='marks'?'m:'+id:HazzardStorage.removals.rangeSignature(mark);
        mark.at=Math.max(Date.now(),(removals[signature]||0)+1,(current[kind]?.[id]?.at||0)+1,mark.at+1||0);
      }
      Object.defineProperty(before,'_baseRaw',{value:current._baseRaw,configurable:true});
      writes.push({key,before:current,after:before});
    }
    writeBookChanges(writes);
    window.HazzardDebug?.study?.bookChanges(writes);
  };
}
function undoBookChange(before,after){
  return undoBookChanges([{key:host.highlightStorageKey,before,after}]);
}
let markFocusReturn=null;
function dismissMarkBar(restoreFocus=false){
  const ret=restoreFocus&&markFocusReturn?.isConnected?markFocusReturn:null;
  markFocusReturn=null;
  if(editor.contains(document.activeElement))document.activeElement.blur();
  cancelPenGesture();closeMark();
  if(ret)requestAnimationFrame(()=>{if(ret.isConnected)ret.focus({preventScroll:true});});
}
function persistBook(saved,keptFlashIds=null){
  writeHighlights(saved,host.highlightStorageKey,saved?._baseRaw,null,keptFlashIds);resyncHighlights();
}

function positionMarkBar(){
  if(markBar.hidden)return;
  // CSS docks the editor against the same measured bottom inset as the main navigation.
  document.body.style.setProperty('--editor-height',markBar.offsetHeight+'px');
  // The menu opens and grows over the lower lines: the marked words stay in sight above it.
  const part=activeMark&&[...document.querySelectorAll('[data-mark-key="'+CSS.escape(activeMark.id)+'"]')].filter(n=>n.getClientRects().length).at(-1),
    pane=part?.closest('#readerScroll,#mcqViewport');
  if(!pane)return;
  const words=part.getBoundingClientRect(),under=Math.min(words.bottom+12-markBar.getBoundingClientRect().top,words.top-readingTopEdge()-12);
  if(under>0)pane.scrollTop+=under;
}
window.visualViewport?.addEventListener('resize',()=>{if(!markBar.hidden)requestAnimationFrame(positionMarkBar);});
addEventListener('resize',()=>{if(!markBar.hidden)requestAnimationFrame(positionMarkBar);});
function closeMark(){flushPendingNote();previewPen(null);activeMark=null;editor.hidden=true;noteField.hidden=true;showMarkMore(false);syncMarkingUI();}
function linkedCardId(kind,id){
  const ch=kind==='answer'?'bank':host.cid;
  return HazzardFlashcardReading.highlightId(ch,kind,id);
}
function paintFlashcardMarks(root){
  if(!root)return;
  root.querySelectorAll('[data-has-flashcard]').forEach(n=>delete n.dataset.hasFlashcard);
  if(!localStorage.getItem(HazzardFlashcardStore.KEY))return;
  const records=HazzardFlashcardReading.progress().cards;
  for(const n of root.querySelectorAll('[data-mark-key],[data-prior-excerpt] [data-answer-highlight]')){
    const kind=n.dataset.answerHighlight?'answer':n.dataset.recordKind||(n.dataset.range?'ranges':'marks');
    const id=n.dataset.markKey||n.dataset.answerHighlight;
    if(HazzardFlashcardReading.hasHighlight(linkedCardId(kind,id),records))n.dataset.hasFlashcard='';
  }
}
function refreshCardMarks(){
  if(!window.HazzardFlashcardReading)return;
  paintFlashcardMarks(host.copy);paintFlashcardMarks(document.querySelector('.mcq-explanation'));
}
addEventListener('hazzard-flashcards-change',refreshCardMarks);
addEventListener('storage',e=>{if(e.key===HazzardFlashcardStore.KEY)refreshCardMarks();});
function showMark(kind,id,mark){
  activeMark={kind,id,mark};editor.hidden=false;host.scrollIntentUntil=0;syncMarkingUI();
  // Phone Back closes the highlight menu first (Chrome's CloseWatcher; without it Back leaves the page as before).
  if(window.CloseWatcher&&!markBar._watcher&&!markBar.hidden){markBar._watcher=new CloseWatcher();markBar._watcher.onclose=()=>{markBar._watcher=null;dismissMarkBar(true);};}
  const root=kind==='answer'?document.querySelector('.mcq-question[data-mark-prompt],.mcq-explanation'):host.copy;
  const placed=root?.querySelector('[data-mark-key="'+CSS.escape(id)+'"][data-point]')?.dataset.point;
  const pointLabel=mark.number?'Remove number '+(placed||mark.number):'Add number';
  $('#pointChip').setAttribute('aria-label',pointLabel);$('#pointChip').title=pointLabel;
  $('#pointChip').setAttribute('aria-pressed',String(!!mark.number));
  $('#pointRestart').hidden=!mark.number||mark.number===1&&!mark.restart;
  $('#pointRestart span').textContent=mark.restart?'Continue':'Restart at 1';
  selectInk(host.erasing?'erase':mark.colour);
  const draft=host.noteDrafts.get([readEditableStore(kind,id).storageKey,kind,id].join('|'));
  const note=draft?.note ?? mark.note ?? '';
  if(noteField.value!==note)noteField.value=note;
  noteField.hidden=!note;
  $("#markNoteToggle").setAttribute("aria-expanded",String(!!note));
  positionMarkBar();requestAnimationFrame(positionMarkBar);
}
const overlappingMarks=document.createElement('select');overlappingMarks.hidden=true;overlappingMarks.setAttribute('aria-label','Choose a highlight here');
editor.prepend(overlappingMarks);
function pickOverlappingMark(kind,id,choices=[]){
  const candidates=[...new Map([[kind,id],...choices].map(item=>[item[0]+'|'+item[1],item])).values()];
  overlappingMarks.replaceChildren();
  for(const [type,key] of candidates){
    const {store}=readEditableStore(type,key);
    const mark=(type==='answer'?store.items:store[type])?.[key];
    if(!mark||mark.removed)continue;
    const option=document.createElement('option');option.value=key;option.dataset.kind=type;option.textContent=mark.text;option.dir='auto';overlappingMarks.append(option);
  }
  overlappingMarks.hidden=overlappingMarks.options.length<2;
  overlappingMarks.value=id;
  overlappingMarks.onchange=()=>{const option=overlappingMarks.selectedOptions[0];if(option)editMark(option.dataset.kind,option.value,candidates);};
}
function readEditableStore(kind,id){
  if(kind==='answer')return {store:HazzardAnswerHighlights.read(),storageKey:HazzardAnswerHighlights.KEY};
  return {store:readHighlights(),storageKey:host.highlightStorageKey};
}
function editMark(kind,id,choices=[]){
  try{
    const {store}=readEditableStore(kind,id);
    const records=kind==='answer'?store.items:store[kind];
    if(records?.[id]){noteField.hidden=true;pickOverlappingMark(kind,id,choices);showMark(kind,id,records[id]);}
  }catch(e){flash(HazzardHealth.plain(e,HazzardHealth.trouble.mark));}
}
function clearEraseMode(){
  if(!host.erasing)return;
  host.erasing=false;selectInk(activeMark?.mark?.colour||host.colour);syncMarkingUI();syncNumbering();
}
function createBook(range,tap=null){
  let openItem=null;
  const wasErasing=host.erasing;
  try{
    if(HazzardStorage.blockedKeys().includes(host.highlightStorageKey))throw Error(HazzardHealth.trouble.recoverHighlight);
    const saved=readHighlights(),ix=host.passages.bookTextIndex(),{start,end}=host.passages.bookOffsets(ix,range);
    if(end<=start)return;
    if(wasErasing){eraseBookRange(saved,ix,start,end);return;}
    const before=structuredClone(saved),result=changeBookRange(saved,ix,start,end);
    if(result?.changed){
      continueNumbering(saved,result.created,ix);
      persistBook(saved,result.consumedFlashIds||null);
      offerMarkUndo(undoBookChange(before,saved),'Highlight changed',false,tap);
    }else if(result?.openItem){
      openItem=result.openItem;
    }
  }catch(e){flash(HazzardHealth.plain(e,HazzardHealth.trouble.mark));}finally{if(wasErasing)clearEraseMode();closeMark();}
  if(openItem)editMark(openItem.kind,openItem.id,openItem.choices||[]);
}
function modifyMark(fields){
  if(!activeMark)return;
  const noteOnly=fields&&Object.keys(fields).length===1&&Object.hasOwn(fields,'note');
  if(!noteOnly)flushPendingNote();
  try{
    const {kind,id,mark}=activeMark;
    if(host.undoAction&&fields&&!Object.hasOwn(fields,'colour')&&!Object.hasOwn(fields,'number'))clearMarkUndo();
    if(noteOnly){
      const {storageKey}=readEditableStore(kind,id),key=[storageKey,kind,id].join('|');
      const prior=host.noteDrafts.get(key)?.prior || structuredClone(mark);
      host.noteDrafts.set(key,{kind,id,storageKey,note:fields.note,prior,at:Date.now()});
      activeMark.mark={...mark,note:fields.note};
      if(kind!=='answer'){
        const end=unitParts(id).findLast(n=>n.textContent.trim()&&!n.closest('[data-reader-metadata],.exam-page-badge'));
        if(end){if(fields.note.trim())end.dataset.noted=id;else delete end.dataset.noted;}
      }
      clearTimeout(host.pendingNoteTimer);host.pendingNoteTimer=setTimeout(saveHighlightNote,200);
      return;
    }
    if(kind==='answer'){
      const undo=HazzardAnswerHighlights.edit(id,fields,mark);
      if(fields){showMark(kind,id,HazzardAnswerHighlights.read().items[id]);if(undo&&!Object.hasOwn(fields,'colour'))offerMarkUndo(undo,'Numbering changed',true);}
      else{closeMark();offerMarkUndo(undo,'Highlight deleted');}
      return;
    }
    const {store:saved,storageKey:targetKey}=readEditableStore(kind,id);
    if(HazzardStorage.blockedKeys().includes(targetKey)||JSON.stringify(saved[kind]?.[id])!==JSON.stringify(mark))throw Error(HazzardHealth.trouble.changedHighlight);
    const pointItems=()=>placedBookItems(saved);
    if(!fields){
      const before=structuredClone(saved);
      const prevItems=mark.number?pointItems():null;
      delete saved[kind][id];
      if(prevItems)renumberAfterPointRemoval(prevItems,id,'at');
      writeHighlights(saved,targetKey);resyncHighlights();closeMark();
      offerMarkUndo(undoBookChange(before,saved),'Highlight removed');return;
    }
    const before=(Object.hasOwn(fields,'colour')||Object.hasOwn(fields,'number'))?structuredClone(saved):null;
    const prevItems=Object.hasOwn(fields,'number')&&!fields.number&&mark.number?pointItems():null;
    const nextRecord={...saved[kind][id],...fields,at:Math.max(Date.now(),(mark.at||0)+1)};
    if(Object.hasOwn(fields,'number')){
      if(!fields.number){
        delete nextRecord.number;delete nextRecord.restart;
        saved[kind][id]=nextRecord;
        if(prevItems)renumberAfterPointRemoval(prevItems,id,'at');
      }else if(!mark.number){
        saved[kind][id]=nextRecord;
        numberBookMark(saved,kind,id,true);
      }else{
        saved[kind][id]=nextRecord;
      }
    }else{
      saved[kind][id]=nextRecord;
    }
    if(Object.hasOwn(fields,'colour')&&nextRecord.number){
      recolourPointRun(pointItems(),id,nextRecord.colour,'at');
    }
    writeHighlights(saved,targetKey);resyncHighlights();showMark(kind,id,saved[kind][id]);
    if(before&&!Object.hasOwn(fields,'colour'))offerMarkUndo(undoBookChange(before,saved),'Numbering changed',true);
  }catch(e){flash(HazzardHealth.plain(e,HazzardHealth.trouble.mark));closeMark();}
}
function selectInk(value){for(const b of $$('#highlightEditor [data-ink]'))b.setAttribute('aria-pressed',String(b.dataset.ink===value));}
for(const value of [...markColours.filter(c=>c!=='green'),...markColours.filter(c=>c==='green')]){
  const b=document.createElement('button'),text=value==='green'?colourLabel(value):colourLabel(value)+' highlight';
  b.type='button';b.dataset.ink=value;b.title=text;b.setAttribute('aria-label',text);b.setAttribute('aria-pressed','false');
  if(value==='green')b.innerHTML=HazzardIcon('underline')+'<span>Underline</span>';
  else b.style.setProperty('--swatch','var(--hl-'+value+')');
  $('#inkStyle').append(b);
}
function showMarkMore(open){$('#markMoreList').hidden=!open;$('#markMore').setAttribute('aria-expanded',String(open));}
for(const [id,icon,label] of [['markMore','sliders','More'],['markNoteToggle','note','Note']]){
  document.getElementById(id).innerHTML=HazzardIcon(icon)+'<span>'+label+'</span>';
}
$('#markMore').onclick=()=>{
  noteField.hidden=true;
  showMarkMore($('#markMoreList').hidden);positionMarkBar();
};
$('#markErase').onclick=()=>chooseInk('erase');
$('#inkStyle').onclick=event=>{
  const b=event.target.closest('[data-ink]');
  if(b&&(host.erasing||b.getAttribute('aria-pressed')!=='true'))chooseInk(b.dataset.ink);
};
function chooseInk(next){
  if(next==='erase'){
    host.erasing=true;syncMarkingUI();closeMark();syncNumbering();
    return;
  }
  const wasErasing=host.erasing;
  host.erasing=false;
  host.colour=next;syncMarkingUI();saveDisplay();
  if(!wasErasing)modifyMark({colour:host.colour});
  else if(activeMark)selectInk(activeMark.mark.colour);
}
selectInk(host.colour);
$('#markNoteToggle').onclick=()=>{
  noteField.hidden=!noteField.hidden;
  if(!noteField.hidden)showMarkMore(false);
  positionMarkBar();if(!noteField.hidden)noteField.focus();
};
$('#pointChip').onclick=()=>{
  if(!activeMark)return;
  const {kind,id,mark}=activeMark;
  modifyMark({number:mark.number?null:1});
  if(!mark.number&&activeMark?.mark.number)startNumbering(kind,id);else stopNumbering();
};
$('#pointRestart').onclick=()=>{
  if(!activeMark||!activeMark.mark.number)return;
  flushPendingNote();
  try{
    const {kind,id,mark}=activeMark;
    if(kind==='answer'){
      const undo=HazzardAnswerHighlights.restartAtOne(id,mark);
      showMark(kind,id,HazzardAnswerHighlights.read().items[id]);
      if(undo)offerMarkUndo(undo,'Numbering restarted',true);
      return;
    }
    const {store:saved,storageKey:targetKey}=readEditableStore(kind,id);
    if(HazzardStorage.blockedKeys().includes(targetKey)||JSON.stringify(saved[kind]?.[id])!==JSON.stringify(mark))throw Error(HazzardHealth.trouble.changedHighlight);
    const before=structuredClone(saved);
    const items=placedBookItems(saved);
    if(mark.restart){
      const record=saved[kind][id];delete record.restart;record.at=Math.max(Date.now(),(record.at||0)+1);
      renumberPointRun(items,id,'at');
    }else restartPointsFrom(items,id,'at');
    writeHighlights(saved,targetKey);resyncHighlights();showMark(kind,id,saved[kind][id]);
    if(before)offerMarkUndo(undoBookChange(before,saved),'Numbering restarted',true);
  }catch(e){flash(HazzardHealth.plain(e,HazzardHealth.trouble.mark));closeMark();}
};
noteField.oninput=()=>{modifyMark({note:noteField.value});};
function saveHighlightNote(){
  if(host.noteDrafts.size)HazzardStorage.withWriteLock(flushPendingNote).catch(()=>flushPendingNote());
}
noteField.onblur=saveHighlightNote;
noteField.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();noteField.hidden=true;positionMarkBar();$('#markNoteToggle').focus();}};
$('#markDelete').onclick=()=>modifyMark(null);
function caretWord(x,y){
  const c=document.caretPositionFromPoint?.(x,y),f=!c&&document.caretRangeFromPoint?.(x,y),n=c?.offsetNode||f?.startContainer;
  if(n?.nodeType!==3||!HazzardChapterContent.isProseNode(n)||!markableChoice(n.parentElement)&&n.parentElement.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),button,a.pg,a[data-standalone-link],'+FOLD_HEADER)||!n.length)return null;
  let at=Math.min(c?.offset??f.startOffset,n.length-1),end=at;
  const word=ch=>ch&&/[\p{L}\p{M}\p{N}’'-]/u.test(ch);
  while(at>0&&word(n.data[at-1]))at--;while(end<n.length&&word(n.data[end]))end++;
  if(end===at)return null;const range=document.createRange();range.setStart(n,at);range.setEnd(n,end);return range;
}
document.addEventListener('keydown',e=>{
  const node=e.target.closest?.('[data-mark-key]');if(!node||!['Enter',' '].includes(e.key))return;
  e.preventDefault();markFocusReturn=node;
  editMark(node.dataset.answerHighlight?'answer':node.dataset.recordKind||(node.dataset.range?'ranges':'marks'),node.dataset.markKey);
  requestAnimationFrame(()=>$('#markMore').focus({preventScroll:true}));
});
function previewPen(range){
  if(!CSS.highlights)return;
  if(range&&HazzardChapterContent.isProseRange(range))CSS.highlights.set('pen-preview',new Highlight(range));else CSS.highlights.delete('pen-preview');
}
function cancelPenGesture(){stopStroke();}
const readerInputState={stroke:null,get mark(){return activeMark;}};
function bindInput(){
if(inputBound)return;
inputBound=true;
installSavedHighlightPaint(document.querySelector('main'));
installPointRail(document.querySelector('main'),editMark);
stopStroke=bindReaderInput({
  state:readerInputState,
  main:document.querySelector('main'),wordAt:caretWord,paint:previewPen,edit:editMark,close:dismissMarkBar,
  async commit(stroke){
    if(!stroke.range||!HazzardChapterContent.isProseRange(stroke.range))return;
    const chapter=host.highlightStorageKey;
    try{await HazzardStorage.withWriteLock(()=>{
      if(!stroke.range.startContainer.isConnected||chapter!==host.highlightStorageKey)return;
      const rect=stroke.range?.getBoundingClientRect?.();
      const tap=rect||{top:stroke.y,bottom:stroke.y};
      if(stroke.book){createBook(stroke.range,tap);return;}
      let openAnswer=null;
      const wasErasing=host.erasing;
      try{
        if(wasErasing){
          const result=HazzardAnswerHighlights.eraseRange(stroke.range);
          if(result?.count&&typeof result.undo==='function'){
            offerMarkUndo(result.undo,result.count===1?'1 highlight removed':result.count+' highlights removed');
          }
        }else{
          const quote=HazzardAnswerHighlights.selection(stroke.range);
          const result=quote?HazzardAnswerHighlights.saveSelection(host.colour,quote,numbering?.kind==='answer'):null;
          if(typeof result==='function'){offerMarkUndo(result,'Highlight changed',false,tap);if(numbering?.kind==='answer'){numbering.ids.push(...result.created);syncNumbering();}}
          else if(result?.open)openAnswer=result;
        }
      }catch(error){flash(HazzardHealth.plain(error,HazzardHealth.trouble.mark));}finally{if(wasErasing)clearEraseMode();closeMark();}
      if(openAnswer)editMark('answer',openAnswer.open,openAnswer.choices||[]);
    });}catch(error){flash(HazzardHealth.plain(error,HazzardHealth.trouble.mark));}
  },
  begin(event){
    const root=event.target.closest(readingText);
    if(!root||panel.open||host.currentView!=='reader'||!markableChoice(event.target)&&event.target.closest('button,input,textarea,select,'+FOLD_HEADER+',img,svg,a.pg,a[data-standalone-link],[data-reader-metadata]:not([data-reader-metadata="point-label"]):not([data-reader-metadata="cram-panel"])'))return;
    // A thumb resting on the blank margin holds no word: the nearest one must lie within a finger's width.
    const near=caretWord(event.clientX,event.clientY),spot=near?.getBoundingClientRect(),reach=48;
    const word=spot&&Math.max(spot.left-event.clientX,event.clientX-spot.right,spot.top-event.clientY,event.clientY-spot.bottom)<=reach?near:null;
    const book=root===host.copy;
    const marked='[data-range],[data-answer-highlight],[data-marked]';
    let hit=event.target.closest(marked)||word?.startContainer.parentElement.closest(marked);
    const choices=[];
    while(hit){
      const id=hit.dataset.answerHighlight||hit.dataset.savedUnit||hit.dataset.range||hit.dataset.unit;
      if(id)choices.push([book?(hit.dataset.recordKind||(hit.dataset.range?'ranges':'marks')):'answer',id]);
      hit=hit.parentElement?.closest(marked);
    }
    const scroller=book?readerScroll:root.closest('#mcqViewport');if(!scroller)return;
    const table=event.target.closest('.table-wrap');
    return {id:event.pointerId,root,word,range:word,book,hit:choices.length?[...choices[0],choices]:null,
      x:event.clientX,y:event.clientY,scroll:scroller.scrollTop,scroller,table,left:table?.scrollLeft||0,selecting:false,moved:false};
  }
});
}
let inputBound=false;
function resyncHighlights(){
  if(!host.readingPage||host.copy.dataset.notLoaded)return;
  if(host.copy._mounting){host.copy._pendingResync=true;return;}
  if(host.copy.querySelector('[data-study-phrase]')){
    try{if(HazzardStudyPage.needsPriorWording(host.copy,readHighlights())){evictCachedArticle(host.cid);router.go(location.href,{force:true});return;}}
    catch{host.highlightLoadFailed=true;updateStorageNotice();return;}
  }
  const prevY=readerScroll.scrollTop;
  clearPointBadges(host.copy);
  for(const u of host.unitMap.values())if(u.marked){u.marked=false;u.colour=null;for(const p of u.parts)delete p.dataset.savedUnit;paintUnit(u)}
  for(const id of [...rangeMarks.keys()])host.passages.unwrapRange(id);
  host.highlightLoadFailed=false;restoreHighlights();showEarlierText();
  if(numbering&&numbering.kind!=='answer')syncNumbering();
  if(Math.abs(readerScroll.scrollTop-prevY)>0.5)readerScroll.scrollTop=prevY;
  if(activeMark&&activeMark.kind!=='answer'){
    try{
      const {store}=readEditableStore(activeMark.kind,activeMark.id);
      const updated=store[activeMark.kind]?.[activeMark.id];
      if(updated)showMark(activeMark.kind,activeMark.id,updated);else closeMark();
    }catch{closeMark();}
  }
}
function syncVisibleReaderState(forceResync=false){
  if(document.hidden)return;
  if(!host.readingPage||host.copy.dataset.notLoaded)return;
  const changed=HazzardStorage.storedValue(host.highlightStorageKey)!==host.syncedHighlightRaw;
  if(forceResync||changed)resyncHighlights();
}
addEventListener('pageshow',e=>{syncVisibleReaderState(e.persisted);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncVisibleReaderState(false);});
addEventListener('resume',()=>syncVisibleReaderState(false));
addEventListener('focus',()=>syncVisibleReaderState(false));
addEventListener('storage',e=>{
  if(e.key===host.highlightStorageKey||(host.cid==='articles'&&e.key==='stage-a-highlights-v1:laws'))resyncHighlights();
});
addEventListener('hazzard-highlight-recovered',e=>{if(e.detail===host.highlightStorageKey)resyncHighlights()});

function disclosureBaseKey(d){
  if(!d||d.tagName!=='DETAILS')return null;
  if(d.dataset.longKey)return 'long:'+d.dataset.longKey;
  if(d.id)return '#'+d.id;
  if(d.dataset.studyGroup)return 'sg:'+d.dataset.studyGroup;
  if(d.dataset.cramChapter)return 'cram:'+d.dataset.cramChapter;
  const drugRow=d.closest?.('details.drug-entry');
  if(drugRow&&drugRow!==d&&drugRow.dataset.drugId){
    if(d.dataset.drugSection)return 'ds:'+drugRow.dataset.drugId+':'+d.dataset.drugSection;
    const sum=(d.querySelector(':scope > summary')?.textContent||'').replace(/\s*·\s*\d+$/,'').trim();
    return sum?'dsub:'+drugRow.dataset.drugId+':'+sum:null;
  }
  if(d.classList.contains('law-sources')){
    const sec=d.closest('section[id],article[id]');
    if(sec?.id)return 'ls:'+sec.id;
  }
  const printGuide=d.matches('.edition-note,.read-editorial-notes,.book-section-notes,[data-reading-extra=quirks],[data-reading-extra=hams],.reading-sources');
  const cls=[...d.classList].filter(c=>!c.startsWith('is-')&&!(printGuide&&c==='reading-guide')).sort().join('.');
  const sum=(d.querySelector(':scope > summary')?.textContent||'').replace(/\s+/g,' ').trim().slice(0,48);
  return sum?('dt:'+cls+':'+sum):null;
}
function disclosureKeyMap(root=host.copy){
  const map=new Map(),counts=new Map(),all=root?[...root.querySelectorAll('details')]:[];
  const raw=all.map(d=>[d,disclosureBaseKey(d)]);
  const totals=new Map();
  for(const [,k] of raw)if(k)totals.set(k,(totals.get(k)||0)+1);
  for(const [d,k] of raw){
    if(!k)continue;
    const n=counts.get(k)||0;counts.set(k,n+1);
    map.set(d,totals.get(k)>1?(k+'@'+n):k);
  }
  return map;
}
const restoredFolds=new WeakMap();
function setReadingFold(fold,open){
  // A newly inserted open fold can still have its initial toggle queued.
  // Its arrival, like a restored open state, is not a reading action.
  restoredFolds.set(fold,open);
  if(fold.open!==open)fold.open=open;
}
// The copies retained for older Book marks are destinations, not reading preferences.
const examFolds='.read-inline-question,.read-exam-key-reveal,.read-exam-source';
function markDefaultDisclosures(root=host.copy){
  if(!root)return;
  for(const d of root.querySelectorAll('details')){
    if(root===host.copy&&host.readingPage)setReadingFold(d,!d.matches('.chapter-sources,.chapter-misprints,[data-reading-extra=hams],.reading-guide,.study-self-check,'+examFolds));
    if(d.open)d.dataset.defaultOpen='1';
    else delete d.dataset.defaultOpen;
  }
}
const isRevisionFold=fold=>Boolean(fold.closest('[data-reading-quick-only]'));
const isStudyCheck=fold=>Boolean(fold.closest('details:is(.study-test,[data-study-group=recall],.study-self-check)'));
const studyCheckScreen=root=>'study-checks:'+root.dataset.chapterId;
function restoreStudyChecks(root,keys=disclosureKeyMap(root)){
  const state=HazzardScreenResume.get(studyCheckScreen(root));
  const choices=state?.day===HazzardReview.day()?state.choices:{};
  for(const [fold,key] of keys)if(isStudyCheck(fold))fold.open=choices[key]??(fold.dataset.defaultOpen==='1');
}
addEventListener('hazzard-review-day',()=>restoreStudyChecks(host.copy));

function restoreRevisionDisclosures(root,revision){
  const choices=revision?HazzardScreenResume.get('revision:'+root.dataset.chapterId):null;
  for(const [fold,key] of disclosureKeyMap(root)){
    if(isRevisionFold(fold)&&!isStudyCheck(fold))fold.open=choices?.[key]??(fold.dataset.defaultOpen==='1');
  }
}
 function captureDisclosures(root,open,legacy=[],keys=disclosureKeyMap(root)){
  // Carry old saved fold values forward without recording new Revision choices.
  const prior=new Set(Array.isArray(legacy)?legacy:[]);
   return [...keys].filter(([fold,key])=>{
     if(fold.matches(examFolds))return false;
     if(isStudyCheck(fold))return prior.has(key);
     if(fold._combinedPracticeFold)return open&&fold._combinedPracticeFold.open&&prior.has(key);
     if(isRevisionFold(fold))return prior.has(key);
     return fold.open===open&&(fold.dataset.defaultOpen==='1')!==open;
   }).map(([,key])=>key);
}
function captureReadingDisclosures(root,previous){
  const keys=disclosureKeyMap(root);
  return {
    openDetails:captureDisclosures(root,true,previous?.open,keys),
    closedDetails:captureDisclosures(root,false,previous?.closed,keys)
  };
}
function restoreOpenDisclosures(root=host.copy,openList=null,closedList=null){
  if(!root)return;
  const wantedOpen=new Set(Array.isArray(openList)?openList:[]);
   const wantedClosed=new Set(Array.isArray(closedList)?closedList:[]);
   const keys=disclosureKeyMap(root);
   const combinedOpen=new Set();
   for(const [fold,key] of keys){
     if(fold._combinedPracticeFold&&wantedOpen.has(key))combinedOpen.add(fold._combinedPracticeFold);
   }
   host.restoringDisclosures=true;
   try{
     for(const d of root.querySelectorAll('details')){
       if(d.matches(examFolds)){setReadingFold(d,false);continue;}
       if(d._combinedPracticeFold||isRevisionFold(d)||isStudyCheck(d))continue;
       const k=keys.get(d);
       const open=d.dataset.defaultOpen==='1'?!(k&&wantedClosed.has(k)):combinedOpen.has(d)||Boolean(k&&wantedOpen.has(k));
       setReadingFold(d,open);
    }
  }finally{host.restoringDisclosures=false;}
}

const placeRows='.memory-hook>.hook-heading,.memory-hook-body li,.memory-hook-body p,.chapter-sources>div,.reading-table-title';
const placeSnippet=u=>highlightText(u).slice(0,100);
function renderedPlace(snippet){
  let match=null;
  for(const row of host.copy.querySelectorAll(placeRows)){
    if(row.closest('[hidden]')||HazzardRevisionFocus.hides(row))continue;
    const u={id:null,text:row.textContent,parts:[row]};
    if(placeSnippet(u)!==snippet){
      // Earlier table bars placed the three text nodes directly together.
      if(!row.matches('.reading-table-title'))continue;
      const previous=[...row.querySelectorAll('.reading-table-kind,.reading-table-count,.reading-table-subject')].map(el=>el.textContent).join('');
      if(placeSnippet({text:previous})!==snippet)continue;
    }
    if(match)return null;
    match=u;
  }
  return match;
}
function anchorUnit(){
  if(!host.readingPage)return null;
  const r=readerScroll.getBoundingClientRect(),c=host.copy.getBoundingClientRect();
  const xs=[Math.max(c.left+24,r.left+24),c.left+c.width/2,Math.min(c.right-24,r.right-24)];
  const edge=readingTopEdge(),end=readerScroll.scrollHeight-readerScroll.scrollTop-readerScroll.clientHeight<1;
  const skipped=new Set();
  for(let d=16;d<Math.min(260,r.bottom-edge);d+=14){
    for(const x of xs){
      const el=document.elementFromPoint(x,end?r.bottom-d:edge+d)?.closest('[data-unit],'+placeRows);
      if(!el||!host.copy.contains(el)||skipped.has(el))continue;
      const caption=el.matches('img')?el.closest('figure')?.querySelector('figcaption[data-unit]'):null;
      const u=host.unitMap.get(caption?.dataset.unit||el.dataset.unit)||renderedPlace(placeSnippet({text:el.textContent}));
      if(u&&placeSnippet(u))return u;
      skipped.add(el);
    }
  }
  return null;
}
function currentPlace(previous){
  const u=anchorUnit(),span=Math.max(1,readerScroll.scrollHeight-readerScroll.clientHeight);
   const {openDetails:open,closedDetails:closed}=captureReadingDisclosures(host.copy,previous);
  const readingAnchor=u?.id===null?null:readingReturnAnchor(),readingLayout=host.copy.dataset.summaryMode;
  return {chapter:host.cid,title:host.chapterTitle,unit:u?.id||null,snippet:u?placeSnippet(u):'',
    ratio:Math.max(0,Math.min(1,readerScroll.scrollTop/span)),at:Date.now(),
    readerY:readerScroll.scrollTop,topBarHidden:host.topBarHidden,...(readingAnchor?{readingAnchor}:{}),
    ...(readingLayout?{readingLayout}:{}),...(open.length?{open}:{}),...(closed.length?{closed}:{})};
}
// Sections sheet choices are written only by a tap on a group (reader-sections.js); a position
// save carries over whatever is stored at that moment, so another tab's newer choice survives.
function storedSheetFields(p){
  const out={};
  if(p&&typeof p==='object')for(const k of ['sheetOpen','sheetClosed','sheetTimes','sheetAt','summaryMode','summaryModeAt'])if(p[k]!==undefined)out[k]=p[k];
  return out;
}
let notebookArrivalTimer,arrivalParts=[];
function showNotebookArrival(parts,snippet=''){
  const alias=parts.find(node=>node?.isConnected&&node.hasAttribute('data-table-image-alias'));
  const typed=window.HazzardTables?.replacementFor(alias);
  if(typed){
    landOnMatch(typed.closest('.reading-table-frame')?.querySelector('.reading-table-title')||typed);
    return true;
  }
  const source=parts.filter(n=>n?.isConnected&&!n.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"])'));
  const nodes=source.filter(n=>!n.closest('.exam-page-badge'));if(!nodes.length)return false;
  const lesson=nodes[0].closest('.law-lesson[hidden]');
  if(lesson&&host.cid==='articles'&&lesson.id.startsWith('law-card-')){
    const url=new URL(location.href);url.searchParams.set('lawCard',lesson.id.slice('law-card-'.length));
    router.go(url.href,{replace:true});return true;
  }
  const ranges=[];
  if(snippet){
    const index=host.passages.bookTextIndex(host.copy),whole=document.createRange();whole.setStartBefore(nodes[0]);whole.setEndAfter(nodes.at(-1));
    const {start,end}=host.passages.bookOffsets(index,whole),text=snippet.replace(/\s+/g,' ').trim(),within=index.s.slice(start,end).indexOf(text);
    if(!text||within<0)return false;
    const a=start+within,z=a+text.length-1,range=document.createRange();range.setStart(index.nodes[a],index.offs[a]);range.setEnd(index.nodes[z],index.offs[z]+1);ranges.push(range);
  }else for(const node of source){const r=document.createRange();r.selectNodeContents(node);if(r.toString().trim())ranges.push(r);}
  if(!ranges.length){
    const media=nodes.find(n=>n.matches?.('img,svg'));
    if(!media)return false;
    let target=media.closest('figure')||media;
    if(getComputedStyle(media).display==='none'||getComputedStyle(target).display==='none'){
      let vis=target.nextElementSibling;
      while(vis&&(vis.hidden||getComputedStyle(vis).display==='none'||vis.matches('.exam-links,[data-reader-metadata]')))vis=vis.nextElementSibling;
      if(vis)target=vis;
    }
    landOnMatch(target);return true;
  }
  revealReading(nodes[0],{block:'center',inline:'nearest'});
  const landing=nodes.find(node=>node.matches('[data-mark-key]'))||nodes[0].closest('[data-mark-key]')||nodes[0];
  if(!landing.hasAttribute('tabindex'))landing.tabIndex=-1;
  landing.focus({preventScroll:true});
  const align=()=>{
    const first=ranges.flatMap(r=>[...r.getClientRects()]).find(rect=>rect.height>0);
    const viewport=readerScroll.getBoundingClientRect(),topEdge=readingTopEdge();
    if(first&&(first.top<topEdge||first.bottom>viewport.bottom)){
      readerScroll.scrollTop+=first.top-topEdge-Math.max(24,(viewport.bottom-topEdge)*.25);
    }
  };
  align();
  const copy=host.copy,href=location.href,until=host.landingUntil,top=readerScroll.scrollTop;
  // A just-mounted table may change height on the next frame. Keep this
  // arrival on its saved words unless the reader has already moved on.
  requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(host.copy!==copy||location.href!==href||host.landingUntil!==until||Math.abs(readerScroll.scrollTop-top)>1)return;
    align();
  }));
  clearTimeout(notebookArrivalTimer);for(const node of arrivalParts)node.classList.remove('notebook-arrival-fallback');arrivalParts=[];
  if(window.Highlight&&CSS.highlights)CSS.highlights.set('notebook-arrival',new Highlight(...ranges));
  else{arrivalParts=nodes;for(const node of nodes)node.classList.add('notebook-arrival-fallback');}
  notebookArrivalTimer=setTimeout(()=>{CSS.highlights?.delete('notebook-arrival');for(const node of arrivalParts)node.classList.remove('notebook-arrival-fallback');arrivalParts=[];},1400);
  return true;
}

function openPairedNotebookMark(parts,markId){
  const table=parts.map(node=>node.closest('table.visual-grid'))
    .find(grid=>grid?.closest('.reading-table-frame[hidden]')?._pairedControl);
  const control=table?.closest('.reading-table-frame[hidden]')?._pairedControl;
  if(!control||!host.media)return false;
  revealReading(control,{block:'center',inline:'nearest'});
  const href=location.href;
  // The route finishes its own viewer handling before opening this saved mark.
  router.settled().then(()=>{
    if(location.href!==href||!table.isConnected)return;
    const parent=new URL(href);
    parent.hash='';
    // Back returns to the Summary action without replaying the mark arrival.
    router.commitUI(parent,history.state||{},true);
    host.media.showTable(table,markId);
  });
  return true;
}

function openNotebookBookmark(place){
  const unit=place.snippet?placeUnit(place,true):host.unitMap.get(place.unit);
  // Older chapter bookmarks can refer to the original edition label. Reveal
  // that actual line when chosen, rather than pulsing an invisible range.
  const edition=unit?.parts[0]?.closest('.eyebrow[hidden]');
  if(edition)edition.hidden=false;
  const original=unit&&highlightText(unit).startsWith(place.snippet);
  if(!unit||!showNotebookArrival(unit.parts,original?place.snippet:''))return goToPlace(place);
}
function placePart(unit){
  const typed=unit?.parts.map(part=>window.HazzardTables?.replacementFor(part)).find(Boolean);
  if(typed)return typed;
  const el=unit?.parts.find(x=>x.isConnected&&!HazzardRevisionFocus.hides(x)&&x.textContent.trim());
  // For printed plates the caption is now part of the image.
  return el?.closest('figcaption.caption-in-image')?.closest('figure')||el;
}
function placeUnit(p,bookmark=false,acrossViews=false){
  if(!p?.snippet)return null;
  const move=studyPlaceMove(p);
  if(p.chapter!==host.cid&&move?.chapter!==host.cid)return null;
  const own=p.chapter===host.cid&&host.unitMap.get(p.unit);
  const usable=u=>u&&(acrossViews?u.parts.some(el=>host.copy.contains(el)&&el.textContent.trim()):placePart(u));
  const unique=matches=>{
    let hit=null;
    for(const u of host.unitMap.values())if(matches(u)&&usable(u)){
      if(hit)return null;
      hit=u;
    }
    return hit;
  };
  const snippet=p.snippet;
  if(!p.unit&&!bookmark&&p.chapter===host.cid){
    const rendered=renderedPlace(snippet);
    if(rendered)return rendered;
  }
  const label=/^CHAPTER (\d+)s? \/ HAZZARD$/i.exec(snippet);
  const heading=/^(?:Study summary of Chapter|Chapter) (\d+)(?: Study:| —) ([^;]+)/i.exec(snippet);
  if((!bookmark&&label)||heading){
    if((label||heading)[1]!==baseChapterId(host.cid))return null;
    return unique(u=>u.parts.some(el=>el.closest('h1'))&&(!heading||highlightText(u)===heading[2]));
  }
  const exact=u=>placeSnippet(u)===snippet;
  if(own&&exact(own)&&usable(own))return own;
  const hit=unique(exact);
  if(hit)return hit;
  if(bookmark){
    const prefix=u=>highlightText(u).startsWith(snippet);
    if(own&&prefix(own)&&usable(own))return own;
    const match=unique(prefix);
    if(match)return match;
  }
  const caption=/^(Table \d+[-–]\d+[A-Z]?), printed p\.$/i.exec(snippet);
  if(caption)return unique(u=>highlightText(u)===caption[1]&&u.parts.some(el=>el.closest('figcaption')));
  if(!move||move.chapter&&move.chapter!==host.cid)return null;
  return unique(u=>move.to.test(highlightText(u))&&(!move.selector||u.parts.some(el=>el.closest(move.selector))));
}
function goToPlace(p,exact=false){
  if(!p)return;
  const target=p.snippet?placeUnit(p):host.unitMap.get(p.unit),el=placePart(target);
  // A moved passage has a new layout. Its old character offset and scroll
  // coordinates belong to the previous text, including on a different tab.
  if(el&&p.snippet&&(placeSnippet(target)!==p.snippet||
     p.chapter!==host.cid||savedPlaceMode(p)!==(p.readingLayout||'full')))exact=false;
  host.landingUntil=performance.now()+500;setHeaderHidden(exact&&p.topBarHidden===true);
  if(el?.closest('h1')){scrollReadingTo(0);host.landedScrollTop=0;return;}
  // A saved table heading is outside the folded content. Keep its own fold.
  window.HazzardTables?.revealRow(el);
  if(el?.closest('.read-inline-question,.study-answer')){
    const shown=HazzardStudyPage.reveal(el);
    if(shown!==el){revealReading(shown,{block:'center'});return;}
  }
  const parent=el?.matches('summary')?el.parentElement.parentElement:el;
  for(let fold=parent?.closest('details');fold;fold=fold.parentElement?.closest('details'))setReadingFold(fold,true);
  if(exact&&Number.isFinite(p.readerY)&&p.readerY>=0){
    readerScroll.scrollTop=p.readerY;
    window.HazzardDebug?.expectScroll(readerScroll,p.readerY,'saved place',p.at);
    host.landedScrollTop=readerScroll.scrollTop;
    const here=anchorUnit();
    // On the original layout use the exact saved pixels if the same
    // passage still occupies them. A caret may fall on the preceding line.
    const sameHeight=Math.abs(p.ratio*(readerScroll.scrollHeight-readerScroll.clientHeight)-p.readerY)<1;
    const samePassage=here&&(here===target||p.snippet&&here.id===p.unit&&placeSnippet(here)===p.snippet);
    if(samePassage&&(sameHeight||!p.readingAnchor))return;
  }
  if(exact&&p.readingAnchor&&restoreReadingReturn(p.readingAnchor)){
    holdReadingAnchor(host.lastReadingAnchor);
    return;
  }
  // With a unit but no quote, a ratio cannot confirm the same passage.
  if(exact&&Number.isFinite(p.ratio)&&(!el||p.snippet)){
    const targetY=p.ratio*(readerScroll.scrollHeight-readerScroll.clientHeight);
    readerScroll.scrollTo(0,targetY);
    window.HazzardDebug?.expectScroll(readerScroll,targetY,'saved ratio');
    host.landedScrollTop=readerScroll.scrollTop;
    // Same layout: the percentage lands on the saved sentence and is kept (it is the more precise).
    // Changed layout (a rewrite, another screen width): go to the saved sentence instead.
    if(!p.snippet){
      if(coordinateOnly(p)){
        markReadingLanding();
        const unit=anchorUnit(),anchor=readingReturnAnchor();
        if(unit)HazzardScreenResume.set(landingKey(),{chapter:host.cid,at:p.at,ratio:p.ratio,edition:landingEdition,
          view:host.copy.dataset.summaryMode,unit:unit.id,snippet:placeSnippet(unit),readingAnchor:anchor?.unit===unit.id?anchor:null});
      }
      return;
    }
    const here=anchorUnit();
    if(here&&placeSnippet(here)===p.snippet)return;
    if(!el||target===here)return;
  }
  if(el){
    // Realign once the header and the first frame of the new view settle.
    const href=location.href;
    return landOnMatch(el).then(()=>{
      if(location.href!==href||!el.isConnected)return;
      markReadingLanding();
      window.HazzardDebug?.expectScroll(readerScroll,host.landedScrollTop,'saved unit');
    });
  }else readerScroll.scrollTo(0,(p.ratio||0)*(readerScroll.scrollHeight-readerScroll.clientHeight));
  host.landedScrollTop=readerScroll.scrollTop;
}

// Resolve an explicit destination before the first visible frame. A timer
// after navigation can both save the wrong scroll position and undo a swipe.
async function landAtRoute(url,state,back,snap=null,reload=false){
  const article=host.copy;
  if(!url.hash||back||reload)await landAtSource(url,state,back,snap,reload);
  else{
    article.dataset.restoringPlace='';
    try{
      await document.fonts.ready;
      if(article===host.copy&&location.href===url.href)await landAtSource(url,state,back,snap,reload);
    }finally{delete article.dataset.restoringPlace;}
  }
}
async function landAtSource(url,state,back,snap,reload){
  const h=routeAnchor(url);let done=url.searchParams.get('chapterTop')==='1';
   if(host.cid==='drugs'&&(url.searchParams.get('drug')||url.searchParams.get('drugSearch')))done=true;
   if(host.copy.hasAttribute('data-citation-lesson'))done=true;
  const savedReaderY=Number.isFinite(snap?.readerY)&&snap?.cid===host.cid?snap.readerY:(Number.isFinite(state?.hazzardReaderY)?state.hazzardReaderY:null);
   const reloadReading=reload&&host.readingPage&&snap?.cid===host.cid&&snap.url===url.href&&snap.view==='reader'&&!snap.pane&&!snap.mcq;
   // A renderer that was killed may have left the tab visit from an
   // earlier scroll. A normal traversal still returns to its own entry.
   if(reloadReading){
     const latest=savedChapterPlace(url);
     if(latest?.at>(snap.capturedAt||0)&&(!host.copy.dataset.summaryMode||savedPlaceMode(latest)===host.copy.dataset.summaryMode))
       return resumeReadingPlace(latest,true);
   }
   if(savedReaderY!==null&&(reloadReading||back&&(snap?.cid===host.cid||!state?.examReturn&&(!h||savedReaderY>0)))){
    const savedPlace=readJSON(PLACE_KEY,{}).chapters?.[host.cid];
    const backOpen=Array.isArray(snap?.openDetails)?snap.openDetails:(savedPlace?.open||null);
    const backClosed=Array.isArray(snap?.closedDetails)?snap.closedDetails:(savedPlace?.closed||null);
    if(host.cid==='drugs'){await HazzardLoadScript('js/drug-index.js');await HazzardDrugs.restorePlace(host.copy,backOpen||[]);}
    else if(backOpen||backClosed)restoreOpenDisclosures(host.copy,backOpen,backClosed);
    else restoreStudyChecks(host.copy);
    if(savedReaderY>0&&typeof snap?.topBarHidden==='boolean')setHeaderHidden(snap.topBarHidden);
     if(host.readingPage&&snap?.width!==readerScroll.clientWidth&&restoreReadingReturn(snap?.readingAnchor||state?.hazzardReadingAnchor))return;
     scrollReadingTo(savedReaderY);window.HazzardDebug?.expectScroll(readerScroll,savedReaderY,'back',snap?.capturedAt);markReadingLanding();return;
  }
  host.copy.querySelectorAll('[data-exam-destination]').forEach(n=>delete n.dataset.examDestination);
  if(done&&host.cid!=='drugs'){scrollReadingTo(0);host.landedScrollTop=0;}
  if(h.startsWith('search-')){done=await revealSearch(h.slice(7),url)||done}
  else if(h.startsWith('saved-context-')){
    // A link to nearby words never pretends they are the original highlight.
    const id=h.slice('saved-context-'.length),saved=readHighlights();
    const mark=saved.ranges?.[id]||saved.marks?.[id];
    const index=host.passages.bookTextIndex(),hit=mark&&host.passages.nearestSavedPassage(mark,index);
    const target=index.nodes[hit?.near??hit?.start]?.parentElement;
    if(target)await landOnMatch(target);
    else scrollReadingTo(0);
    done=true;
  }
  else if(h.startsWith('hl-')&&(!url.searchParams.has('cardSource')||url.searchParams.get('cardSource').startsWith('hl:'))){
    const markId=h.slice(3),savedParts=unitParts(markId),cardId=url.searchParams.get('cardSource');
    if(savedParts.length){
      done=(!url.searchParams.has('table')&&openPairedNotebookMark(savedParts,markId))||showNotebookArrival(savedParts);
    }
    if(!done&&cardId){
      done=true;
      try{
        const card=await HazzardFlashcards.card(cardId);
        if(location.href!==url.href)return;
        if(!host.chapterReader.revealKeptPassage(card))flash('This saved passage is no longer available. The chapter is open.');
      }catch{if(location.href===url.href)flash(HazzardHealth.trouble.passage);}
    }
  }
  else if(h.startsWith('bm-')){
    const bm=readJSON(BOOKMARK_KEY,[]).find(b=>b.kind!=='table'&&String(b.at)===h.slice(3));
    if(bm){await openNotebookBookmark(bm);done=true;}
  }
  else if(h||url.searchParams.has('studyQ')||url.searchParams.has('studyP')){
    const studyQ=url.searchParams.get('studyQ')||'',studyP=Number(url.searchParams.get('studyP')||0);
    const cardId=url.searchParams.get('cardSource');
    let card=null;
    if(cardId){
      try{card=await HazzardFlashcards.card(cardId);}
      catch{if(location.href===url.href)flash(HazzardHealth.trouble.passage);return;}
      if(location.href!==url.href)return;
    }
    const linkId=studyQ||url.searchParams.get('citationQ');
    const record=h.startsWith('medicine-')?[host.cid,url.searchParams.get('focus')||'full',...h.slice(9).split('~')]:
      linkId?(await HazzardEvidence.teachingTargets())[linkId]?.[h]:null;
    if(location.href!==url.href)return;
    const exact=teachingMatch(record,linkId,h.startsWith('medicine-'));
    const t=exact?.block||(h==='study-target'||studyQ||studyP?HazzardStudyPage.findStudyTarget(host.copy,studyQ,studyP)
      :HazzardChapterContent.passageTarget(host.copy,h,card));
    if(t){
      const examBack=history.state?.examReturn;
      const exam=t.closest('.exam-links,.exam-count,.chapter-exam-membership');if(exam)exam.dataset.examDestination='';
      if(examBack?.anchor===h&&examBack.expanded){
        for(let d=t.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;
        exam?.querySelector('.exam-count-toggle[aria-expanded="false"]')?.click();
      }
      if(examBack?.anchor===h&&Number.isFinite(examBack.offset)){
        const offset=t.getBoundingClientRect().top-readerScroll.getBoundingClientRect().top;
        readerScroll.scrollBy({top:offset-examBack.offset,behavior:'instant'});
      }else if(/^abbr-def-/.test(h)){
        for(let d=t.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;
        HazzardStudyPage.reveal(t);
        t.scrollIntoView({block:'center',behavior:'instant'});
        host.landedScrollTop=readerScroll.scrollTop;
      }else if(card||url.searchParams.has('examBack')||!HazzardSections.jump(h)){
        if(exact)await landOnMatch(exact.hit,exact.block);
        else if(record||!await landEvidence(t,url))await landOnPassage(t);
      }else if(t.matches('h1,h2,h3,h4,h5,h6,summary')&&CSS.highlights){
        const range=document.createRange();range.selectNodeContents(t);
        CSS.highlights.set('page-find-current',new Highlight(range));
      }
      if(location.href!==url.href)return;
      if(!back&&document.documentElement.hasAttribute('data-keyboard-navigation')){
        if(!t.matches('a[href],button,input,select,textarea,summary,[tabindex]'))t.tabIndex=-1;
        t.focus({preventScroll:true});
      }
      done=true;
    }
  }
  if(!done){
    const lesson=url.searchParams.get('lawCard');
    const missing=lesson&&!document.getElementById('law-card-'+lesson);
    if((url.hash||missing||url.searchParams.has('studyQ')||url.searchParams.has('studyP'))&&
      !host.copy.dataset.notLoaded&&location.href===url.href)flash(HazzardHealth.trouble.passageMissing);
    const saved=savedChapterPlace(url);
    const p=host.copy.dataset.summaryMode&&savedPlaceMode(saved)!==host.copy.dataset.summaryMode?null:saved;
    if(host.cid==='drugs'){
      await HazzardLoadScript('js/drug-index.js');
      if(p){
        await HazzardDrugs.restorePlace(host.copy,p.open||[]);
        if(p.ratio>0)goToPlace(p,true);
        else{scrollReadingTo(0);host.landedScrollTop=0;}
      }else{scrollReadingTo(0);host.landedScrollTop=0;}
    }else if(p)await resumeReadingPlace(p);
    else{
      scrollReadingTo(0);host.landedScrollTop=0;
    }
  }
}


// A "Current practice" note reads as a sentence once its label is folded away: its first letter is a capital.
function capitalizePracticeNotes(){
  for(const passage of host.copy.querySelectorAll('.note > p,details.study-current-practice')){
    if(passage.matches('details')&&passage.querySelector('.note > p')||passage.querySelector('.practice-sentence-initial'))continue;
    const run=[],walk=HazzardChapterContent.proseWalker(passage);
    while(walk.nextNode())if(!walk.currentNode.parentElement.closest('[data-reader-metadata],.exam-links'))run.push(walk.currentNode);
    const initial=/^\s*Current (?:practice|guidance|clinical distinction)\s*(?:\([^)]*\)\s*[:.]\s+|:\s*[^.]*?\.\s+)([A-Za-z0-9][A-Za-z0-9-]*)\b/.exec(run.map(n=>n.data).join(''));
    if(!initial)continue;
    let at=initial[0].length-initial[1].length;
    const node=run.find(n=>at<n.length||(at-=n.length,false));
    if(node.length>at+1)node.splitText(at+1);
    const letter=at?node.splitText(at):node,span=document.createElement('span');
    span.className='practice-sentence-initial';letter.before(span);span.append(letter);
  }
}

 function bindChapterTools(){
  const chapter=orderedChapters.find(c=>String(c.number)===baseChapterId(host.cid));
  if(host.readingPage&&chapter)HazzardChapterContent.presentChapter(host.copy,host.cid,chapter.title);
   bindChapterSections();
 }
 function bindChapterSections(){
  const list=$('[data-pane="contents"] .rows');list.replaceChildren();
  HazzardSections.mount({copy:host.copy,scroll:readerScroll,scrollFromReadingGutter,readingTopEdge,title:()=>host.chapterTitle,questions:()=>host.currentMode==='questions',landOnHeading:heading=>{
    revealReading(heading,{block:'nearest',inline:'nearest'});
    const align=()=>{if(heading.isConnected&&!readerScroll.inert)readerScroll.scrollTop+=heading.getBoundingClientRect().top-(readingTopEdge()+8);};
    align();requestAnimationFrame(()=>requestAnimationFrame(align));
  }});
}

function cacheActiveArticle(){
  if(!host.readingPage||!host.mountedId||host.copy.dataset.notLoaded){
    if(host.copy){host.copy._cachedInReader=false;host.copy._disposeEvidence?.();}
    return;
  }
  host.copy._cachedInReader=true;
  const prev=articleCache.get(host.mountedId);
  if(prev&&prev.copy!==host.copy){prev.copy._cachedInReader=false;prev.copy._disposeEvidence?.();}
  articleCache.delete(host.mountedId);
  articleCache.set(host.mountedId,{copy:host.copy,unitMap:host.unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory:host.highlightHistory,retainedMarkIds:host.retainedMarkIds,readingPeak:host.readingPeak,saved:HazzardStorage.storedValue(host.highlightStorageKey)});
  while(articleCache.size>maxCachedArticles)evictCachedArticle(articleCache.keys().next().value);
}
function openingBookTail(article,id){
  const special=/^(?:laws?|articles)$/.test(id);
  if(location.hash||(!special&&!/^\d+$/.test(id))||
     [...host.launchParams.keys()].some(k=>k!=='chapter'&&k!=='chapterTop'&&!(special&&(k==='focus'||k==='via'))))return;
  const place=readJSON(PLACE_KEY,{}).chapters?.[id];
  if((place?.ratio||place?.open?.length||place?.closed?.length)&&!host.launchParams.has('chapterTop'))return;
  // The law book has one RTL wrapper. An article contains its own blocks.
  // Detach only after decoration and ID assignment, working inside out.
  const root=id==='law'?article.querySelector('h1')?.parentElement:
    id==='articles'?article.querySelector('.law-lessons > .law-lesson:not([hidden])'):article;
  if(!root)return;
  const blocks=[...root.children];
  let visible=0;
  const edge=blocks.find(block=>!block.hidden&&++visible===(special&&id!=='law'?6:12));
  if(!edge||!special&&blocks.length-blocks.indexOf(edge)<20)return;
  const tails=[];
  for(let node=edge;node&&node!==article;node=node.parentElement){
    if(!node.nextSibling)continue;
    const tail=document.createDocumentFragment();
    while(node.nextSibling)tail.append(node.nextSibling);
    tails.push({host:node.parentElement,tail});
  }
  return tails.length?tails:null;
}
async function appendBookTail(tails,isCurrent){
  // Paint the opening with a usable first viewport, then attach the rest in
  // order. Interrupted navigation must leave a complete cached chapter.
  await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  for(const {host,tail} of tails){
    while(tail.firstChild&&isCurrent()){
      const batch=document.createDocumentFragment();
      for(let count=0;tail.firstChild&&count<24;count++)batch.append(tail.firstChild);
      host.append(batch);
      if(tail.firstChild)await macroYield();
    }
    if(tail.firstChild)host.append(tail);
  }
}

function differentLesson(id,article,params){
  return (id==='laws'||id==='articles')&&(params.get('lawCard')||'')!==(article.dataset.lawSource||'');
}
async function loadArticle(id,force,isCurrent,superseded){
  const nextKey='stage-a-highlights-v1:'+id,raw=HazzardStorage.storedValue(nextKey);
  if(force)evictCachedArticle(id);
  const cached=force?null:articleCache.get(id);
  const reusable=cached&&cached.saved===raw&&!differentLesson(id,cached.copy,host.launchParams);
  if(cached&&!reusable)evictCachedArticle(id);
  const readingRoute=readingChapterId(id)&&(!manifestLoaded||manifestChapters.some(c=>String(c.number)===id||String(c.number)===id.replace(/s$/,'')));
  // A direct chapter Questions link needs the tab strip and its question
  // index only. Keep the chapter mount path for a real reading visit.
  const questionsOnly=readingRoute&&!reusable&&host.currentMode==='questions';
  let articleRequest=reusable?cached.copy:null;
  if(!articleRequest&&readingRoute&&!questionsOnly){
    // Fetch the text and lesson data while the renderer loads, just as on a direct launch.
    const entry=manifestChapters.find(c=>String(c.number)===id);
    if(entry)chapterSource(entry).catch(()=>{});
    if(id==='laws'||id==='articles')HazzardLoadScript('js/law-cards.js')
      .then(()=>HazzardLawCards.readingCards(id)).catch(()=>{});
    articleRequest=loadReadingModules(/^(?:\d+s|laws|articles)$/.test(id)).then(()=>isCurrent()?chapterArticle(id,true):null);
  }
  const metadataRequest=!reusable&&readingRoute&&!questionsOnly?chapterMarkUnits(id).then(units=>({units})).catch(()=>null):null;
  const loading=Promise.all([
    articleRequest||chapterArticle(id,true,questionsOnly),metadataRequest
  ]);
  // Abandon the wait, not the shared fetch, when Back or another tab wins before mounting.
  const prepared=await Promise.race([loading,superseded]);
     if(!isCurrent())return;
  const [next,metadata]=prepared;
  let reading=readingRoute&&!questionsOnly&&!next.dataset.notLoaded;
  if(reading&&!reusable&&!metadata){
    const title=next.querySelector('h1'),message=document.createElement('p'),retry=document.createElement('button');
    message.textContent=HazzardHealth.trouble.chapterMarks;
    retry.type='button';retry.textContent='Retry chapter';retry.onclick=()=>router.go(location.href,{force:true});
    next.replaceChildren(title,message,retry);next.dataset.notLoaded='true';reading=false;
  }
   cancelPlaceSave();clearTimeout(host.findTimer);cancelPenGesture();dismissMarkBar();stopNumbering();
  cacheActiveArticle();
  const stale=()=>Boolean(isCurrent&&!isCurrent());
  const pane=/^(?:\d+s|laws|articles)$/.test(id)?$('#studyPane'):$('#readPane'),prevCopy=host.copy;
  const baseForTitle=baseChapterId(id),entryForTitle=orderedChapters.find(c=>String(c.number)===baseForTitle);
  const resolvedTitle=/^(?:law|articles|\d+|H\d+s)$/.test(baseForTitle)?HazzardChapterLabel(baseForTitle):entryForTitle?.title||next.querySelector('h1')?.textContent||'Reader';
  // The decorators use this shared context. Restore the visible chapter on an error or superseding navigation.
  const previous={copy:host.copy,cid:host.cid,readingPage:host.readingPage,highlightStorageKey:host.highlightStorageKey,highlightLoadFailed:host.highlightLoadFailed,highlightSaveFailed:host.highlightSaveFailed,
    unitMap:host.unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory:host.highlightHistory,retainedMarkIds:host.retainedMarkIds,
    readingPeak:host.readingPeak,contentsTargets:host.contentsTargets,syncedHighlightRaw:host.syncedHighlightRaw};
  const wasInert=readerScroll.inert;
   let mounted=false;
  readerScroll.inert=true;
  try{
    host.copy=next;host.copy._mounting=true;host.cid=id;host.readingPage=reading;
    host.highlightStorageKey=nextKey;
    host.highlightLoadFailed=false;host.highlightSaveFailed=false;
    if(reusable){
      ({unitMap:host.unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory:host.highlightHistory,retainedMarkIds:host.retainedMarkIds,readingPeak:host.readingPeak}=cached);
    }else{
      host.unitMap=new Map();placedUnits=new Map();rangeMarks=new Map();unplacedRanges=[];host.highlightHistory=[];host.readingPeak={ratio:0};
      host.retainedMarkIds=metadata?.units||null;
      if(id==='law'||id==='laws')host.copy.lang='he';
      if(reading){
        try{const saved=readHighlights();HazzardStudyPage.prepareWording(host.copy,saved);HazzardFlashcardReading.foldRecall?.(host.copy,id,saved);}
        catch{host.highlightLoadFailed=true;}
      }
      if(reading&&(id==='laws'||id==='articles')){
        await HazzardLoadScript('js/law-cards.js');
        if(stale())return;
        let savedForCards={};
        try{
          savedForCards=readHighlights();
        }catch{}
         await HazzardLawCards.decorate(host.copy,new URL(location.href).searchParams.get('lawCard')||'',savedForCards,
           manifestChapters.filter(ch=>harrisonLesson(String(ch.number))));
        if(stale())return;
      }
      prepareImages(host.copy);identifySections();smoothPageMarkers(host.copy);
      if(reading){
        await host.passages.registerUnits(host.copy,host.unitMap,host.retainedMarkIds,host.contentsTargets,true);
        if(stale())return;
        if(host.unitMap.size>250){await macroYield();if(stale())return;}
        const firstBookMark=host.copy.querySelector('mark:not([data-marked])');
        if(firstBookMark){const note=document.createElement('p');note.className='printed-mark-legend';note.dataset.readerMetadata='printed-mark';
          note.textContent='Marked in your printed book';(firstBookMark.closest('p,li,blockquote,figure')||firstBookMark).before(note);}
        if(host.unitMap.size>250){await macroYield();if(stale())return;}
        await host.chapterReader.decorateArticle(stale);
        if(stale())return;
        // The typed frame replaces the image after its legacy unit is registered.
        for(const alias of host.copy.querySelectorAll('[data-table-image-alias][data-unit]')){
          const unit=host.unitMap.get(alias.dataset.unit);
          if(!unit)continue;
          const index=unit.parts.findIndex(part=>part.matches('img')&&part.dataset.unit===unit.id);
          if(index>=0)unit.parts[index]=alias;
        }
        // Section citations such as (§15(א)) read left-to-right inside Hebrew law text; isolated inside their units.
        if(id==='law'){await HazzardLoadScript('js/law-cards.js');if(stale())return;HazzardLawCards.isolateLocators(host.copy);}
     const chEntry=orderedChapters.find(c=>String(c.number)===baseChapterId(host.cid));
         if(chEntry)HazzardChapterContent.presentChapter(host.copy,host.cid,chEntry.title,{hamsNotes:chEntry.hamsNotes===true});
         if(harrisonLesson(id))host.copy.querySelector(':scope > h1')?.classList.add('chapter-canonical-title');
         HazzardReading.finishSources(host.copy,host.cid,chEntry?.title);
         await HazzardReading.compose(host.copy,host.cid);
         if(stale())return;
         if(/^\d+$/.test(host.cid)){host.chapterReader.mergeBookContinuations(host.copy);HazzardReading.settleNotes(host.copy);}
         host.chapterReader.layOutParagraphs(host.copy);
        disableTextDrag(host.copy);
       }else if(id==='drugs'){await HazzardLoadScript('js/drug-index.js');if(stale())return;await HazzardDrugs.mount(host.copy);if(stale())return;}
    }
    if(stale())return;
    closeStatistics();disposeQuestions();
    if(!reading){document.body.classList.remove('with-section-outline');host.companion?.renderCompanionState({hidden:true,reopenHidden:true});$('#readerSectionOutline')?.setAttribute('hidden','');}
    else if(id==='articles')host.companion?.renderCompanionState({hidden:true,reopenHidden:true});
    if(host.media?.zoom.open)host.media.zoom.close();
    $('#reader .chapter-nav.endcap')?.remove();
    host.requestedChapter=id;host.chapterTitle=next.dataset.notLoaded?(next.querySelector('h1')?.textContent||HazzardHealth.trouble.chapterUnavailable):resolvedTitle;
    if(reading)host.lastChapterContext=baseChapterId(id);
    host.lastReaderY=0;host.lastReadingAnchor=null;
    scrollPositions.delete(readerScroll);host.findMatches=[];host.findIndex=-1;clearLanding();
    host.notebook?.invalidate();
    if(reading&&!reusable)capitalizePracticeNotes();
    if(id==='drugs')syncLibraryHeader();
     if(host.copy.dataset.readingArranged)HazzardReading.mode(host.copy,HazzardRevisionFocus.requested(new URL(location.href),id));
      bindChapterTools();
     // Let the header, tabs and destination layout settle before laying out the
     // new prose. Header sizing must not synchronously lay out the entire book.
     if(reading&&!host.launchParams.has('panel'))readerScroll.dataset.pendingLayout='';
     if(prevCopy!==host.copy){readerScrollSize.unobserve(prevCopy);prevCopy.remove();readerScrollSize.observe(host.copy);}
     pane.replaceChildren(host.copy);
    host.readerScrollExtent=null;host.mountedId=id;
    mounted=true;
  }finally{
    if(!mounted){
      readerScroll.inert=wasInert;
      next._mounting=false;
      next._disposeEvidence?.();
      ({copy:host.copy,cid:host.cid,readingPage:host.readingPage,highlightStorageKey:host.highlightStorageKey,highlightLoadFailed:host.highlightLoadFailed,highlightSaveFailed:host.highlightSaveFailed,
        unitMap:host.unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory:host.highlightHistory,retainedMarkIds:host.retainedMarkIds,
        readingPeak:host.readingPeak,contentsTargets:host.contentsTargets,syncedHighlightRaw:host.syncedHighlightRaw}=previous);
    }
  }
  $('#studyPane').hidden=pane!==$('#studyPane');$('#readPane').hidden=pane!==$('#readPane');scrollReadingTo(0);
  if(!reusable){
    markDefaultDisclosures(host.copy);
    if(reading)showEarlierText();
  }
  host.copy._mounting=false;
  if(/^(?:\d+s|laws|articles)$/.test(id)&&reading){
    const target=host.copy;
    target._abbrReady||=new Promise(resolve=>requestAnimationFrame(resolve))
      .then(()=>HazzardStudyPage.decorateAbbreviations(target,id))
      .then(()=>{
        if(host.copy!==target||!target.isConnected)return;
        if(!findBar.hidden)updateFind(host.findIndex);
        if(host.lastReadingAnchor?.range&&!host.lastReadingAnchor.range.startContainer.isConnected)host.lastReadingAnchor=visibleReadingAnchor();
      });
    window.HazzardAbbrReady=target._abbrReady;
  }
  if(host.copy._pendingResync){host.copy._pendingResync=false;resyncHighlights();}
  if(reading)HazzardFlashcardReading.prepare(host.copy,id,(button,scope)=>{host.requestedFlashcardScope=scope;openPanel('flashcards',button);});
  host.media?.measureTables();
  return reading&&!reusable;
}

  return {
    chapterNavigation, loadReadingImage, visiblePlates, smoothPageMarkers, chapterArticle, unitParts, matchUnitEntries,
    restoreChapterHighlights, landOnMatch, editor, dismissMarkBar, stopNumbering, positionMarkBar,
    closeMark, paintFlashcardMarks, readEditableStore, clearEraseMode, readerInputState, bindInput,
    resyncHighlights, disclosureKeyMap, restoredFolds, setReadingFold, isRevisionFold, isStudyCheck,
    studyCheckScreen, restoreStudyChecks, restoreRevisionDisclosures, captureReadingDisclosures, restoreOpenDisclosures, currentPlace,
    storedSheetFields, placeUnit, goToPlace, landAtRoute, revealSearch, bindChapterSections,
    openingBookTail, appendBookTail, differentLesson, loadArticle, get rangeMarks(){return rangeMarks;}, get unplacedRanges(){return unplacedRanges;},
    get activeMark(){return activeMark;}
  };
};
