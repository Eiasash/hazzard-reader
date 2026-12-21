/* Reading, passage marks and saved place. One instance follows the mounted article. */
window.HazzardCreateReadingTools=host=>{
  const {
    $, $$, router, PLACE_KEY, BOOKMARK_KEY, searchText,
    searchBlocks, manifestChapters, manifestLoaded, chapterSource, macroYield, harrisonLesson,
    readingChapterId, baseChapterId, orderedChapters, panel, syncLibraryHeader, findBar,
    markBar, examBar, clearMarkUndo, offerMarkUndo, readerScroll,
    readerActions, readingResume, markColours, readingJSON, emptyProvenance, chapterMarkUnits,
    closeStatistics, openPanel, returnReading, colourLabel, readingTopEdge, visibleReadingAnchor,
    holdReadingAnchor, saveDisplay, readingText, disableTextDrag, syncMarkingUI, readingReturnAnchor,
    markReadingLanding, restoreReadingReturn, readHighlights, updateStorageNotice,
    writeHighlights, searchWord, blockTextMap, mappedRange, clearLanding, updateFind,
    scrollReadingTo, revealReading, readJSON, flash, flushPendingNote, studyPlaceMove,
    landingKey, landingEdition, coordinateOnly, savedChapterPlace, savedPlaceMode, cancelPlaceSave,
    scrollPositions, setHeaderHidden, readerScrollSize, resumeReadingPlace, scrollFromReadingGutter, articleCache,
    articleInfo, bookBuildInfo, maxCachedArticles, evictCachedArticle,
    disposeQuestions, loadReadingModules, HazzardRevisionFocus,
    READING_KEY, manualRead, refreshReadState, writeJSON, summaryChapters, summaryId, chapterHeader, openChapter, currentPrimaryScroller, expectUserScroll, desktopPersistentBars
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
   label.append(checkbox,'Mark as read');
   checkbox.onchange=()=>{
    const data=HazzardStorage.readProtected(READING_KEY,()=>({chapters:{}}));
    const old=data.chapters[chapter]||{ratio:0,read:false};
    const next={...old,read:!old.read,readAt:Math.max(Date.now(),(old.readAt||0)+1)};
     if(!writeJSON(READING_KEY,{...data,chapters:{...data.chapters,[chapter]:next}})){checkbox.checked=old.read;flash('Reading status could not be saved.',4000);return;}
    refreshReadState(chapter);
    offerMarkUndo(()=>{
      const latest=HazzardStorage.readProtected(READING_KEY,()=>({chapters:{}}));
      const record=latest.chapters[chapter];
      if(record?.readAt!==next.readAt||record.read!==next.read)throw Error('Reading status changed since this action.');
      const previous={...record,read:old.read,readAt:Math.max(Date.now(),next.readAt+1)};
      if(!writeJSON(READING_KEY,{...latest,chapters:{...latest.chapters,[chapter]:previous}}))throw Error('Reading status could not be saved.');
      refreshReadState(chapter);
    },next.read?'Marked as read':'Marked as unread');
  };
   return label;
}
function chapterNavigation(mcq){
  const {cid,copy,currentMode}=host;
  $('#reader .chapter-nav.endcap')?.remove();
  const base=cid==='laws'?'law':cid==='articles'?'articles':cid.replace(/s$/,''),chapter=orderedChapters.find(c=>String(c.number)===base);
   const title=$('#chapterHeaderTitle');
   $('#chapterSyllabus').textContent=HazzardChapterLabel.syllabus(base);
     const harrison=harrisonLesson(cid),citation=copy.hasAttribute('data-citation-lesson');
     const chapterTitle=harrison?'Harrison ch. '+harrison:citation?'Harrison citation':base==='law'?'Israeli law':chapter?.title;
     title.textContent=copy.dataset.notLoaded?(copy.querySelector('h1')?.textContent||'Chapter unavailable'):chapterTitle||(cid==='home'?'Home':cid==='drugs'?'Medicines':cid==='bank'?(new URL(location.href).searchParams.get('review')==='1'?'Review':'Question bank'):new URL(location.href).searchParams.get('simulation')==='1'?'Exam simulation':'Mock builder');
     title.title=harrison?(copy.querySelector('h1')?.textContent||title.textContent):citation?(copy.querySelector('.law-lesson:not([hidden]) h2')?.textContent||chapterTitle):base==='law'?chapterTitle:chapter?.title||title.textContent;
  const modes=chapterHeader.querySelector('.chapter-switch');modes.replaceChildren();
  const findLabel=mcq?.active?'Find questions':'Find on this page';
  $('#findToggle').setAttribute('aria-label',findLabel);$('#findToggle').title=findLabel;
  title.disabled=!chapter||!!copy.dataset.notLoaded;
    if(!chapter||harrison||citation){delete title.dataset.panel;title.disabled=true;title.setAttribute('aria-label',title.title);return;}
   delete title.dataset.panel;title.disabled=true;title.setAttribute('aria-label',title.title);
  const study=base==='law'?'laws':base==='articles'?'articles':base+'s',isStudy=cid==='articles'||cid!==base;
  const viaPractice=base==='articles'&&new URLSearchParams(location.search).get('via')==='practice';
  const views=base==='articles'?[[study,'Summary','']]:[[study,'Revision','revision'],[study,'Summary','full'],[base,'Book','']];
  for(const [id,label,focus] of views){
    if(!manifestChapters.some(c=>String(c.number)===id))continue;
    const tab=document.createElement('a');
    tab.href='?chapter='+encodeURIComponent(id)+(focus?'&focus='+focus:'')+(viaPractice?'&via=practice':'');
    if(focus)tab.dataset.summaryMode=focus==='revision'?'quick':'full';
    tab.innerHTML=HazzardIcon(label==='Book'?'book':label==='Revision'?'cards':'page');
    tab.append(label);
    if(currentMode!=='questions'&&cid===id&&(!focus||HazzardRevisionFocus.on()===(focus==='revision')))tab.setAttribute('aria-current','page');
    modes.append(tab);
  }
  if(manifestChapters.some(c=>String(c.number)===study)){
    const questions=document.createElement('button');
    questions.innerHTML=HazzardIcon('question')+'Questions';
    questions.dataset.chapterQuestions='';
    questions.onclick=()=>openChapter(study,{view:'questions',...(viaPractice?{via:'practice'}:{})});if(currentMode==='questions')questions.setAttribute('aria-current','page');
    modes.append(questions);
  }
  const sequence=isStudy?summaryChapters():orderedChapters;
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
function chapterInfo(){
  let dialog=document.getElementById('chapterInfo');
  if(!dialog){
    dialog=document.createElement('dialog');dialog.id='chapterInfo';dialog.setAttribute('aria-labelledby','chapterInfoHeading');
    dialog.innerHTML='<header><h2 id="chapterInfoHeading">Printed table notes</h2><button type="button" aria-label="Close printed table notes">Close</button></header><div class="chapter-info-body"></div><div class="provenance-content" hidden></div>';
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.addEventListener('click',e=>{if(e.target!==dialog)return;const box=dialog.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close();});
    dialog.addEventListener('close',()=>{if(new URL(location.href).searchParams.get('info')==='1'){if(router.canBack?.())router.back();else history.back();}});
    document.body.append(dialog);
  }
  return dialog;
}
function showChapterInfo(){
  const info=chapterInfo(),body=info.querySelector('.chapter-info-body');
  info.querySelector('#chapterInfoHeading').textContent='Printed table notes';info.querySelector('header button')?.setAttribute('aria-label','Close printed table notes');info.querySelector('.provenance-content').hidden=true;
  body.hidden=false;body.replaceChildren(...(articleInfo.get(host.copy)||[]));
  if(!body.childElementCount||info.open)return;
  const url=new URL(location.href);
  if(url.searchParams.get('info')!=='1'){
    if(host.currentView==='reader'&&host.readingPage)HazzardScreenResume.keep({hazzardReaderY:readerScroll.scrollTop,hazzardReadingAnchor:readingReturnAnchor()});
    url.searchParams.set('info','1');
    if(router.commitUI)router.commitUI(url,{...history.state},false);
    else HazzardScreenResume.push({},url);
  }
  info.showModal();
}

function prepareImages(root){
  for(const image of root.querySelectorAll('img')){
    const source=image.dataset.src||image.getAttribute('src')||'',dimensions=window.HazzardChapterImages[source.split('/').pop()];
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

async function buildChapterElement(chapter,yieldSteps=false,readerPage=false){
  const id=String(chapter),entry=manifestChapters.find(e=>String(e.number)===id);
  if(!entry)throw Error('Chapter unavailable');
  const [text,layout]=await chapterSource(entry);
  if(layout?.retired)HazzardMCQ.noteRetired(layout.retired);
  if(entry.preparedText){
    if(!layout?.html)throw Error('Chapter layout does not match this release');
    const article=document.createElement('article');
    article.innerHTML=layout.html;
    return article;
  }
  let html=HazzardChapterContent.renderMarkdown(text,id,window.HazzardChapterImages);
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
  return article;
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
  title.textContent=unknown?'Page not found':'Chapter could not be loaded';
  message.textContent=unknown?'This address is not in the reader.':fetchFailed?'The chapter file is unavailable. Reconnect and try again.':'This chapter failed to open (logged in Diagnostics). Reload the reader and try again.';
  home.href='?home=1';home.textContent='Home';
  if(!unknown){
    const actions=document.createElement('div');actions.className='home-actions';
    const retry=document.createElement('button');retry.type='button';retry.textContent='Retry chapter';
    retry.onclick=()=>router.go(location.href,{force:true});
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
    for(const node of host.copy.querySelectorAll('[data-mark-key]')){
      node.removeAttribute('data-mark-key');node.removeAttribute('data-point');node.removeAttribute('data-point-ink');node.removeAttribute('tabindex');node.removeAttribute('role');
    }
    for(const {kind,id,mark} of bookItems(saved)){
      const node=unitParts(id).find(n=>n.textContent.trim()&&!n.closest('[data-reader-metadata],.exam-page-badge'));
      if(node){node.dataset.markKey=id;node.tabIndex=0;node.setAttribute('role','button');if(mark.number){node.dataset.point=mark.number;node.dataset.pointInk=mark.colour;}}
      yield;
    }
    paintFlashcardMarks(host.copy);
    refreshBookNumbers(saved,false);
    syncPointBadges(host.copy);
    host.syncedHighlightRaw=localStorage.getItem(host.highlightStorageKey);
  }catch{host.highlightLoadFailed=true}
  updateStorageNotice();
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

function landOnMatch(target,block){
  HazzardStudyPage.reveal(target);
  const element=block||target,href=location.href;host.landingUntil=performance.now()+500;
  revealReading(element,{block:'nearest',inline:'nearest'});
  setHeaderHidden(false);
  const align=()=>{
    if(location.href!==href||!(element instanceof Range?element.startContainer:element).isConnected)return;
    const v=readerScroll.getBoundingClientRect();
    const top=Math.max(readingTopEdge(),!examBar.hidden?examBar.getBoundingClientRect().bottom:0)+12;
    const bottom=Math.min(v.bottom,window.visualViewport?.height+(window.visualViewport?.offsetTop||0)||innerHeight);
    const r=target.getClientRects()[0]||target.getBoundingClientRect();
    const table=element.closest('.table-wrap');if(table){const box=table.getBoundingClientRect();if(r.left<box.left+8||r.right>box.right-8)table.scrollLeft+=r.left-box.left-12}
    readerScroll.scrollBy(0,r.top-(top+Math.min(32,Math.max(0,bottom-top)*.12)));
  };
  align();
  if(target instanceof Range&&CSS.highlights)CSS.highlights.set('page-find-current',new Highlight(target));
  return new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>{align();resolve();})));
}

async function revealSearch(payload,url){
  let target;try{target=JSON.parse(payload);}catch{return false;}
  if(!target?.q||!target.excerpt)return false;
  const root=host.copy;
  const expected=target.excerpt.toLowerCase(),query=target.q.toLowerCase();
  const offset=Number.isInteger(target.offset)?target.offset:expected.indexOf(query);
  if(offset<0)return false;
  let best=null;
  for(const block of searchBlocks(root,true)){
    if(!block.textContent.toLowerCase().includes(query))continue;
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
  if(HazzardRevisionFocus.hides(block))HazzardRevisionFocus.sync(!!block.closest('[data-reading-quick-only]'));
  HazzardStudyPage.reveal(block);
  await root._abbrReady;
  if(host.copy!==root||!block.isConnected||location.href!==url.href)return true;
  const map=blockTextMap(block),range=mappedRange(map,at,query.length);
  await landOnMatch(range||block,block);
  if(range)setTimeout(()=>{if(CSS.highlights?.get('page-find-current')?.has(range))CSS.highlights.delete('page-find-current');},3500);
  return true;
}

let rangeMarks=new Map(),unplacedRanges=[];
const editor=$('#highlightEditor'),noteField=$('#markNote');
const selectionHint=document.createElement('div');
selectionHint.className='reader-selection-hint';selectionHint.hidden=true;
selectionHint.innerHTML='<span role="status">Select text to copy or translate</span><button type="button">Resume highlighting</button>';
document.body.append(selectionHint);
function finishNativeSelection(){
  if(selectionHint.hidden)return;
  selectionHint.hidden=true;document.documentElement.classList.remove('browser-text-selection');
  window.getSelection()?.removeAllRanges();
}
function selectReaderText(){
  dismissMarkBar();clearMarkUndo();setHeaderHidden(false);window.getSelection()?.removeAllRanges();
  selectionHint.hidden=false;document.documentElement.classList.add('browser-text-selection');
}
selectionHint.querySelector('button').onclick=finishNativeSelection;
document.addEventListener('click',event=>{
  if(!event.target.closest('[data-select-reader-text]'))return;
  if(panel.open)returnReading(selectReaderText);else selectReaderText();
});
window.addEventListener('pagehide',finishNativeSelection);

let activeMark=null,stopStroke=()=>{};
let numberingKey='hazzard-number-points:'+host.cid;
let numbering=false;
try{numbering=localStorage.getItem(numberingKey)==='1';}catch{}
function bookItems(saved){
  return ['marks','ranges'].flatMap(kind=>Object.entries(saved[kind]||{}).map(([id,mark])=>({kind,id,mark})));
}
function bookGroup(ix,start){
  let low=0,high=ix.sections.length;
  while(low<high){const mid=(low+high)>>>1;if(ix.sections[mid].offset<=start)low=mid+1;else high=mid;}
  return low?ix.sections[low-1].heading:null;
}
function refreshBookNumbers(saved){
  if(!host.copy.querySelector('[data-mark-key][data-point]'))return false;
  const byId=new Map(bookItems(saved).map(item=>[item.id,item]));
  for(const marker of host.copy.querySelectorAll('[data-mark-key][data-point]')){
    const item=byId.get(marker.dataset.markKey);
    if(!item?.mark.number)continue;
    marker.dataset.point=String(item.mark.number);
  }
  return false;
}
function placedBookItems(saved,ix=host.passages.bookTextIndex(),onlyNumbered=false){
  const items=[];
  for(const item of bookItems(saved)){
    if(onlyNumbered&&!item.mark.number)continue;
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
function changeBookRange(saved,ix,start,end){
  const items=placedBookItems(saved,ix);
  const sameBlock=sameBlockForIndex(ix);
  const strokeColour=numbering?resolvePointStrokeColour(ix.s,start,end,items,{colour:host.colour,sameBlock}):host.colour;
  const plan=planHighlightStroke(ix.s,start,end,items,{colour:strokeColour,numbered:numbering,sameBlock});
  if(plan.noChange){
    if(plan.openItem){
      const choices=(plan.choices||[plan.openItem]).map(i=>[i.kind,i.id]);
      return {changed:false,openItem:{kind:plan.openItem.kind,id:plan.openItem.id,choices}};
    }
    return {changed:false};
  }
  const remaining=items.filter(item=>!plan.consumed.includes(item));
  const deletedAt=HazzardStorage.removals.read().highlights[host.cid]||{};
  for(const item of plan.consumed)delete saved[item.kind][item.id];
  function put(left,right,fields,id='r'+crypto.randomUUID()){
    const quote=host.passages.rangeQuote(ix,left,right);
    if(!quote)return null;
    const record={...fields,...quote};
    const signature=HazzardStorage.removals.rangeSignature(record);
    record.at=Math.max(Date.now(),(record.at||0)+1,(deletedAt[signature]||0)+1);
    (saved.ranges||={})[id]=record;remaining.push({kind:'ranges',id,mark:record,start:left,end:right,group:bookGroup(ix,left)});
    return id;
  }
  const reusedIds=new Set();
  const createdIds=[];
  for(const piece of plan.create){
    const group=piece.group||[];
    const chosen=group.find(i=>i.kind==='ranges'&&!reusedIds.has(i.id)&&window.HazzardFlashcardReading?.hasHighlight(HazzardFlashcardReading.highlightId(host.cid,'ranges',i.id)))
      ||group.find(i=>i.kind==='ranges'&&!reusedIds.has(i.id));
    const fields={colour:strokeColour};
    // The view it was made in, for the Notebook's grouping (notebookSource): Summary or Revision on a Summary page.
    if(host.copy.dataset.summaryMode)fields.view=host.copy.dataset.summaryMode==='quick'?'revision':'summary';
    if(chosen){fields.at=chosen.mark.at;reusedIds.add(chosen.id);}
    if(piece.notes.length)fields.note=piece.notes.join('\n');
    if(numbering){
      if(piece.restart)fields.restart=true;
      fields.number=nextPointNumber(remaining,piece.start,piece.end);
    }
    const id=put(piece.start,piece.end,fields,chosen?.id);
    if(id)createdIds.push(id);
  }
  if(numbering&&createdIds.length){
    for(const id of createdIds)renumberPointRun(remaining,id,'at');
  }
  const consumedFlashIds=new Set(plan.consumed.map(i=>HazzardFlashcardReading.highlightId(host.cid,i.kind,i.id)));
  return {changed:true,consumedFlashIds};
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
  if(keys.some(key=>HazzardStorage.blockedKeys().includes(key)))throw Error('Restore your chapter highlights before editing.');
  const raw=new Map([...keys,HazzardStorage.removals.key].map(key=>[key,localStorage.getItem(key)]));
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
      if(localStorage.getItem(key)===value)continue;
      if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);
    }
    throw error;
  }
  resyncHighlights(false);
  if(localStorage.getItem(HazzardFlashcardStore.KEY))HazzardFlashcardReading.askKeep(removedCards);
}
function undoBookChanges(changes){
  return ()=>{
    const writes=[];
    for(const {key,before,after} of changes){
      const current=readHighlights(key);
      if(JSON.stringify(current)!==JSON.stringify(after))throw Error('Highlights changed. Undo is no longer available.');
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

let lastMarkTap=null;
function activeMarkRects(){
  if(!activeMark)return [];
  const {kind,id}=activeMark;
  const nodes=kind==='answer'?[...document.querySelectorAll('[data-answer-highlight="'+CSS.escape(id)+'"]')]:unitParts(id);
  return nodes.flatMap(n=>[...n.getClientRects()]).filter(r=>r.width>0&&r.height>0);
}
function positionMarkBar(){
  // CSS docks the editor against the same measured bottom inset as the main navigation.
  if(!markBar.hidden)markBar.style.setProperty('--editor-height',markBar.offsetHeight+'px');
}
window.visualViewport?.addEventListener('resize',()=>{if(!markBar.hidden)requestAnimationFrame(positionMarkBar);});
addEventListener('resize',()=>{if(!markBar.hidden)requestAnimationFrame(positionMarkBar);});
function closeMark(){flushPendingNote();previewPen(null);activeMark=null;lastMarkTap=null;editor.hidden=true;noteField.hidden=true;showMarkMore(false);syncMarkingUI();}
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
  const root=kind==='answer'?document.querySelector('.mcq-explanation'):host.copy;
  const placed=root?.querySelector('[data-mark-key="'+CSS.escape(id)+'"][data-point]')?.dataset.point;
  const pointLabel=mark.number?'Remove number '+(placed||mark.number):'Add number';
  $('#pointChip').setAttribute('aria-label',pointLabel);$('#pointChip').title=pointLabel;
  $('#pointChip span').textContent=mark.number?'Unnumber':'Number';
  $('#pointChip').setAttribute('aria-pressed',String(!!mark.number));
  $('#pointRestart').hidden=!mark.number;
  selectInk(host.erasing?'erase':mark.colour);
  const draft=host.noteDrafts.get([readEditableStore(kind,id).storageKey,kind,id].join('|'));
  const note=draft?.note ?? mark.note ?? '';
  if(noteField.value!==note)noteField.value=note;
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
function editMark(kind,id,choices=[],tap=null){
  try{
    if(tap){lastMarkTap=tap;host.lastStrokeClientY=tap.y;}
    const {store}=readEditableStore(kind,id);
    const records=kind==='answer'?store.items:store[kind];
    if(records?.[id]){noteField.hidden=true;pickOverlappingMark(kind,id,choices);showMark(kind,id,records[id]);}
  }catch(e){flash(e.message,6000);}
}
function clearEraseMode(){
  if(!host.erasing)return;
  host.erasing=false;selectInk(activeMark?.mark?.colour||host.colour);syncMarkingUI();
}
function createBook(range,tap=null){
  let openItem=null;
  const wasErasing=host.erasing;
  try{
    if(HazzardStorage.blockedKeys().includes(host.highlightStorageKey))throw Error('Restore your chapter highlights before editing.');
    const saved=readHighlights(),ix=host.passages.bookTextIndex(),{start,end}=host.passages.bookOffsets(ix,range);
    if(end<=start)return;
    if(wasErasing){eraseBookRange(saved,ix,start,end);return;}
    const before=structuredClone(saved),result=changeBookRange(saved,ix,start,end);
    if(result?.changed){
      persistBook(saved,result.consumedFlashIds||null);
      offerMarkUndo(undoBookChange(before,saved),'Highlight changed');
    }else if(result?.openItem){
      openItem=result.openItem;
    }
  }catch(e){flash(e.message,6000);}finally{if(wasErasing)clearEraseMode();closeMark();}
  if(openItem)editMark(openItem.kind,openItem.id,openItem.choices||[],tap);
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
      clearTimeout(host.pendingNoteTimer);host.pendingNoteTimer=setTimeout(flushPendingNote,200);
      return;
    }
    if(kind==='answer'){
      const undo=HazzardAnswerHighlights.edit(id,fields,mark);
      if(fields){showMark(kind,id,HazzardAnswerHighlights.read().items[id]);if(undo&&!Object.hasOwn(fields,'colour'))offerMarkUndo(undo,'Numbering changed',true);}
      else{closeMark();offerMarkUndo(undo,'Highlight deleted');}
      return;
    }
    const {store:saved,storageKey:targetKey}=readEditableStore(kind,id);
    if(HazzardStorage.blockedKeys().includes(targetKey)||JSON.stringify(saved[kind]?.[id])!==JSON.stringify(mark))throw Error('This highlight changed. Reopen it to edit.');
    const pointItems=()=>placedBookItems(saved);
    if(!fields){
      const before=structuredClone(saved);
      const prevItems=mark.number?pointItems():null;
      delete saved[kind][id];
      if(prevItems)renumberAfterPointRemoval(prevItems,id,'at');
      writeHighlights(saved,targetKey);resyncHighlights(false);closeMark();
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
        const items=pointItems(),self=items.find(i=>i.id===id);
        if(self){
          const otherItems=items.filter(i=>i.id!==id);
          const runColour=pointRunColour(otherItems,self.start,self.end);
          if(runColour)nextRecord.colour=runColour;
          nextRecord.number=nextPointNumber(otherItems,self.start,self.end);
          renumberPointRun(items,id,'at');
        }else{
          nextRecord.number=1;
        }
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
  }catch(e){flash(e.message,6000);closeMark();}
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
for(const [id,icon,label] of [['markMore','sliders','More'],['markNoteToggle','note','Note'],['markDelete','trash','Remove']]){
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
    host.erasing=true;syncMarkingUI();closeMark();
    return;
  }
  const wasErasing=host.erasing;
  host.erasing=false;
  host.colour=next;syncMarkingUI();saveDisplay();
  if(!wasErasing)modifyMark({colour:host.colour});
  else if(activeMark)selectInk(activeMark.mark.colour);
}
selectInk(host.colour);$('#penNumbers').setAttribute('aria-checked',String(numbering));
$('#markNoteToggle').onclick=()=>{
  noteField.hidden=!noteField.hidden;
  if(!noteField.hidden)showMarkMore(false);
  positionMarkBar();if(!noteField.hidden)noteField.focus();
};
$('#pointChip').onclick=()=>{if(activeMark)modifyMark({number:activeMark.mark.number?null:1});};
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
    if(HazzardStorage.blockedKeys().includes(targetKey)||JSON.stringify(saved[kind]?.[id])!==JSON.stringify(mark))throw Error('This highlight changed. Reopen it to edit.');
    const before=structuredClone(saved);
    restartPointsFrom(placedBookItems(saved),id,'at');
    writeHighlights(saved,targetKey);resyncHighlights();showMark(kind,id,saved[kind][id]);
    if(before)offerMarkUndo(undoBookChange(before,saved),'Numbering restarted',true);
  }catch(e){flash(e.message,6000);closeMark();}
};
noteField.oninput=()=>{modifyMark({note:noteField.value});};
noteField.onblur=flushPendingNote;
noteField.onkeydown=e=>{if(e.key==='Escape'){e.stopPropagation();noteField.hidden=true;positionMarkBar();$('#markNoteToggle').focus();}};
$('#penNumbers').onclick=()=>{
  try{
    localStorage.setItem(numberingKey,numbering?'0':'1');
    numbering=!numbering;
    $('#penNumbers').setAttribute('aria-checked',String(numbering));
    if(numbering&&activeMark&&!activeMark.mark.number)modifyMark({number:1});
  }catch{flash('Numbering could not be saved.',3000);}
};
$('#markDelete').onclick=()=>modifyMark(null);
function caretWord(x,y){
  const c=document.caretPositionFromPoint?.(x,y),f=!c&&document.caretRangeFromPoint?.(x,y),n=c?.offsetNode||f?.startContainer;
  if(n?.nodeType!==3||!HazzardChapterContent.isProseNode(n)||n.parentElement.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),button,a.pg,a[data-standalone-link],'+FOLD_HEADER)||!n.length)return null;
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
  commit(stroke){
    if(!stroke.range||!HazzardChapterContent.isProseRange(stroke.range))return;
    const rect=stroke.range?.getBoundingClientRect?.();
    host.lastStrokeClientY=rect?.bottom||stroke.y||null;
    const tap=rect?{x:rect.left,y:rect.bottom}:{x:stroke.x,y:stroke.y};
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
        const result=quote?HazzardAnswerHighlights.saveSelection(host.colour,numbering?{...quote,number:1}:quote):null;
        if(typeof result==='function')offerMarkUndo(result,'Highlight changed');
        else if(result?.open)openAnswer=result;
      }
    }catch(error){flash(error.message,6000);}finally{if(wasErasing)clearEraseMode();closeMark();}
    if(openAnswer)editMark('answer',openAnswer.open,openAnswer.choices||[],tap);
  },
  begin(event){
    const root=event.target.closest(readingText);
    if(!root||panel.open||host.currentView!=='reader'||event.target.closest('button,input,textarea,select,'+FOLD_HEADER+',img,svg,a.pg,a[data-standalone-link],[data-reader-metadata]:not([data-reader-metadata="point-label"]):not([data-reader-metadata="cram-panel"])'))return;
    const word=caretWord(event.clientX,event.clientY),book=root===host.copy;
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
function resyncHighlights(persistOrder=true){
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
  host.highlightLoadFailed=false;restoreHighlights(persistOrder);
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
  const wantNumbering=localStorage.getItem(numberingKey)==='1';
  if(numbering!==wantNumbering){numbering=wantNumbering;$('#penNumbers').setAttribute('aria-checked',String(numbering));}
  if(!host.readingPage||host.copy.dataset.notLoaded)return;
  const changed=localStorage.getItem(host.highlightStorageKey)!==host.syncedHighlightRaw;
  if(forceResync||changed)resyncHighlights(false);
}
addEventListener('pageshow',e=>{syncVisibleReaderState(e.persisted);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncVisibleReaderState(false);});
addEventListener('resume',()=>syncVisibleReaderState(false));
addEventListener('focus',()=>syncVisibleReaderState(false));
addEventListener('storage',e=>{
  if(e.key===numberingKey){numbering=localStorage.getItem(numberingKey)==='1';$('#penNumbers').setAttribute('aria-checked',String(numbering));}
  if(e.key===host.highlightStorageKey||(host.cid==='articles'&&e.key==='stage-a-highlights-v1:laws'))resyncHighlights(false);
});
addEventListener('hazzard-highlight-recovered',e=>{if(e.detail===host.highlightStorageKey)resyncHighlights(false)});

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
  const cls=[...d.classList].filter(c=>!c.startsWith('is-')).sort().join('.');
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
function markDefaultDisclosures(root=host.copy){
  if(!root)return;
  for(const d of root.querySelectorAll('details')){
    if(root===host.copy&&host.readingPage)setReadingFold(d,!d.classList.contains('reading-table'));
    if(d.open)d.dataset.defaultOpen='1';
    else delete d.dataset.defaultOpen;
  }
}
const isRevisionFold=fold=>Boolean(fold.closest('[data-reading-quick-only]'));
const isStudyCheck=fold=>Boolean(fold.closest('details:is(.study-test,[data-study-group=recall],.study-self-check,[data-recall-key])'));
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
       if(d._combinedPracticeFold||isRevisionFold(d)||isStudyCheck(d))continue;
       const k=keys.get(d);
       const open=d.dataset.defaultOpen==='1'?!(k&&wantedClosed.has(k)):combinedOpen.has(d)||Boolean(k&&wantedOpen.has(k));
       setReadingFold(d,open);
    }
  }finally{host.restoringDisclosures=false;}
}

const placeRows='.memory-hook>summary,.memory-hook-body li,.memory-hook-body p,.chapter-sources>div,.reading-table>summary';
const placeSnippet=u=>highlightText(u).slice(0,100);
function renderedPlace(snippet){
  let match=null;
  for(const row of host.copy.querySelectorAll(placeRows)){
    if(row.closest('[hidden]')||HazzardRevisionFocus.hides(row))continue;
    const u={id:null,text:row.textContent,parts:[row]};
    if(placeSnippet(u)!==snippet){
      // Earlier table bars placed the three text nodes directly together.
      if(!row.matches('.reading-table>summary'))continue;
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
function showResumeNotice(){
   if(history.state?.readerResumeNotice===host.cid)return;
  HazzardScreenResume.keep({readerResumeNotice:host.cid});
  host.clearResumeNotice();
   if(host.cid==='drugs'){
     const text=readingResume.cloneNode(true);text.removeAttribute('id');
     host.clearResumeNotice=()=>text.remove();
     text.className='drug-resume-notice';
     host.copy.querySelector('#drugResults')?.before(text);
     return;
   }
  // Only when the restore moved the page well away from where it opens; it sits in the reading bar, never over text.
  let timer=setTimeout(()=>{
    if(history.state?.readerResumeNotice!==host.cid||host.currentView!=='reader'||readerScroll.scrollTop<readerScroll.clientHeight)return;
    const from=readerScroll.scrollTop;
    const onScroll=()=>{if(Math.abs(readerScroll.scrollTop-from)>readerScroll.clientHeight/2)drop();};
    const drop=()=>{
      clearTimeout(timer);
      readerActions.classList.remove('show-resume');readingResume.onclick=null;
      readerScroll.removeEventListener('scroll',onScroll);
    };
    readerActions.classList.add('show-resume');readingResume.onclick=host.clearResumeNotice=drop;
    readerScroll.addEventListener('scroll',onScroll,{passive:true});
    timer=setTimeout(drop,4000);
  },160);
  host.clearResumeNotice=()=>clearTimeout(timer);
}
let notebookArrivalTimer,arrivalParts=[];
function showNotebookArrival(parts,snippet=''){
  const source=parts.filter(n=>n?.isConnected&&!n.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"])'));
  const nodes=source.filter(n=>!n.closest('.exam-page-badge'));if(!nodes.length)return false;
  const lesson=nodes[0].closest('.law-lesson[hidden]');
  if(lesson&&host.cid==='articles'&&lesson.id.startsWith('law-card-')){
    const url=new URL(location.href);url.searchParams.set('lawCard',lesson.id.slice('law-card-'.length));
    router.go(url.href,{replace:true});return true;
  }
  const technical=nodes[0].closest('[data-book-build-source][hidden]');
  if(technical){
    let vis=technical.nextElementSibling;
    while(vis&&(vis.hidden||vis.matches('.exam-links,[data-reader-metadata]')))vis=vis.nextElementSibling;
    if(vis){landOnMatch(vis);return true;}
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
  const first=ranges.flatMap(r=>[...r.getClientRects()]).find(rect=>rect.height>0),viewport=readerScroll.getBoundingClientRect(),topEdge=readingTopEdge();
  if(first&&(first.top<topEdge||first.bottom>viewport.bottom))readerScroll.scrollTop+=first.top-topEdge-Math.max(24,(viewport.bottom-topEdge)*.25);
  clearTimeout(notebookArrivalTimer);for(const node of arrivalParts)node.classList.remove('notebook-arrival-fallback');arrivalParts=[];
  if(window.Highlight&&CSS.highlights)CSS.highlights.set('notebook-arrival',new Highlight(...ranges));
  else{arrivalParts=nodes;for(const node of nodes)node.classList.add('notebook-arrival-fallback');}
  notebookArrivalTimer=setTimeout(()=>{CSS.highlights?.delete('notebook-arrival');for(const node of arrivalParts)node.classList.remove('notebook-arrival-fallback');arrivalParts=[];},1400);
  return true;
}

function openNotebookBookmark(place){
  const unit=place.snippet?placeUnit(place,true):host.unitMap.get(place.unit);
  // Older chapter bookmarks can refer to the original edition label. Reveal
  // that actual line when chosen, rather than pulsing an invisible range.
  const edition=unit?.parts[0]?.closest('.eyebrow[hidden]');
  if(edition)edition.hidden=false;
  const original=unit&&highlightText(unit).startsWith(place.snippet);
  if(!unit||!showNotebookArrival(unit.parts,original?place.snippet:''))goToPlace(place);
}
function placePart(unit){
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
  const parent=el?.matches('summary')?el.parentElement.parentElement:el;
  for(let fold=parent?.closest('details');fold;fold=fold.parentElement?.closest('details'))setReadingFold(fold,true);
  if(exact&&Number.isFinite(p.readerY)&&p.readerY>=0){
    readerScroll.scrollTop=p.readerY;
    window.HazzardDebug?.expectScroll(readerScroll,p.readerY,'saved place');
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

async function landAtRoute(url,state,back,snap=null,reload=false){
  const h=decodeURIComponent(url.hash.slice(1));let done=url.searchParams.get('chapterTop')==='1';
   if(host.cid==='drugs'&&(url.searchParams.get('drug')||url.searchParams.get('drugSearch')))done=true;
   if(host.copy.hasAttribute('data-citation-lesson'))done=true;
  const savedReaderY=Number.isFinite(snap?.readerY)&&snap?.cid===host.cid?snap.readerY:(Number.isFinite(state?.hazzardReaderY)?state.hazzardReaderY:null);
   const reloadReading=reload&&host.readingPage&&snap?.cid===host.cid&&snap.url===url.href&&snap.view==='reader'&&!snap.pane&&!snap.mcq;
   // A renderer that was killed may have left the tab visit from an
   // earlier scroll. A normal traversal still returns to its own entry.
   if(reloadReading){
     const latest=savedChapterPlace(url);
     if(latest?.at>(snap.capturedAt||0)&&(!host.copy.dataset.summaryMode||savedPlaceMode(latest)===host.copy.dataset.summaryMode))
       return resumeReadingPlace(latest);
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
     scrollReadingTo(savedReaderY);window.HazzardDebug?.expectScroll(readerScroll,savedReaderY,'back');markReadingLanding();return;
  }
  host.copy.querySelectorAll('[data-exam-destination]').forEach(n=>delete n.dataset.examDestination);
  if(done&&host.cid!=='drugs'){scrollReadingTo(0);host.landedScrollTop=0;}
  if(h.startsWith('search-')){done=await revealSearch(h.slice(7),url)}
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
  else if(h.startsWith('hl-')){
    const id=h.slice(3),savedParts=unitParts(id),rawParts=savedParts,cardId=url.searchParams.get('cardSource');
    if(savedParts.length||(!cardId&&rawParts.length)){setTimeout(()=>{if(location.href===url.href)showNotebookArrival(rawParts);},60);done=true;}
    else if(cardId){
      done=true;
      HazzardFlashcards.card?.(cardId).then(card=>{
        if(location.href!==url.href)return;
        if(!rawParts.length&&cardId.startsWith('hl:')&&host.chapterReader.revealKeptPassage(card))return;
        const pg=!host.cid.endsWith('s')&&card?.page?document.getElementById('p'+card.page):null;
        if(rawParts.length&&pg){
          const unitBlock=rawParts[0].closest('p,li,td,th');
          const sameBlockAsPage=!!(unitBlock&&unitBlock===pg.closest('p,li,td,th'));
          const markers=[...host.copy.querySelectorAll('.pg[data-page]')].filter(m=>m.compareDocumentPosition(rawParts[0])&Node.DOCUMENT_POSITION_FOLLOWING);
          const unitPage=Number(markers.at(-1)?.dataset.page||0);
          if(sameBlockAsPage||unitPage===Number(card.page)){setTimeout(()=>{if(location.href===url.href)showNotebookArrival(rawParts);},60);return;}
        }else if(rawParts.length&&!pg){
          setTimeout(()=>{if(location.href===url.href)showNotebookArrival(rawParts);},60);return;
        }
        if(pg){setTimeout(()=>{if(location.href===url.href)landOnMatch(pg);},60);return;}
        const label=host.cid.endsWith('s')&&card?.studyReference?.label;
        if(label){
          const block=searchBlocks(host.copy).find(n=>searchText(n).toLowerCase().includes(label.toLowerCase()));
          if(block){setTimeout(()=>{if(location.href===url.href)landOnMatch(block);},60);return;}
        }
        if(rawParts.length)setTimeout(()=>{if(location.href===url.href)showNotebookArrival(rawParts);},60);
      }).catch(()=>{if(rawParts.length&&location.href===url.href)setTimeout(()=>showNotebookArrival(rawParts),60);});
    }
  }
  else if(h.startsWith('bm-')){const bm=readJSON(BOOKMARK_KEY,[]).find(b=>b.kind!=='table'&&String(b.at)===h.slice(3));if(bm){setTimeout(()=>{if(location.href===url.href)openNotebookBookmark(bm);},60);done=true}}
  else if(h==='study-target'||url.searchParams.has('studyQ')||url.searchParams.has('studyP')){
    const studyQ=url.searchParams.get('studyQ')||'',studyP=Number(url.searchParams.get('studyP')||0);
    const target=HazzardStudyPage.findStudyTarget?.(host.copy,studyQ,studyP);
    if(target){
      HazzardStudyPage.reveal(target);
      for(let d=target.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;
      setTimeout(()=>{if(location.href===url.href)landOnMatch(target);},60);
      done=true;
    }
  }
  else if(h){
    let t=document.getElementById(h),fallbackLanding=false;
    if(!t&&/^book-(?:table|figure)-\d+-\d+[a-z]$/i.test(h))t=document.getElementById(h.slice(0,-1));
    if(!t&&/^book-(?:table|figure)-\d+-\d+$/i.test(h))t=document.getElementById(h+'a');
    if(!t&&h.startsWith('exam-')){
      const pm=h.match(/(?:^|-)p(\d+)(?:-|$)/);
      if(pm){t=document.getElementById('p'+pm[1]);if(t)fallbackLanding=true;}
    }
    const examBack=history.state?.examReturn;
    if(t){
      if(chapterInfo().contains(t))showChapterInfo();
      const exam=t.closest('.exam-links,.exam-count,.chapter-exam-membership');if(exam)exam.dataset.examDestination='';
      if(examBack?.anchor===h&&examBack.expanded){
        for(let d=t.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;
        exam?.querySelector('.exam-count-toggle[aria-expanded="false"]')?.click();
      }
      setTimeout(()=>{
        if(location.href!==url.href||!t.isConnected)return;
        if(examBack?.anchor===h && Number.isFinite(examBack.offset)){
          const offset=t.getBoundingClientRect().top-readerScroll.getBoundingClientRect().top;
          readerScroll.scrollBy({top:offset-examBack.offset,behavior:'instant'});
        }else if(fallbackLanding||/^p\d+$/.test(h))landOnMatch(t);
        else if(/^abbr-def-/.test(h)){
          for(let d=t.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;
          HazzardStudyPage.reveal(t);
          t.scrollIntoView({block:'center',behavior:'instant'});
          host.landedScrollTop=readerScroll.scrollTop;
        }
         else if(!HazzardSections.jump(h))landOnMatch(t);
        if(!back&&document.documentElement.hasAttribute('data-keyboard-navigation')){
          const target=t.matches('a.pg')?(t.closest('p,li,figure,h1,h2,h3')||t):t;
          if(!target.matches('a[href],button,input,select,textarea,summary,[tabindex]'))target.tabIndex=-1;
          target.focus({preventScroll:true});
        }
      },60);
      done=true;
    }
  }
  if(!done){
    const saved=savedChapterPlace(url);
    const p=host.copy.dataset.summaryMode&&savedPlaceMode(saved)!==host.copy.dataset.summaryMode?null:saved;
    if(host.cid==='drugs'){
      await HazzardLoadScript('js/drug-index.js');
      if(p){
        await HazzardDrugs.restorePlace(host.copy,p.open||[]);
        if(p.ratio>0){goToPlace(p,true);showResumeNotice();}
        else{scrollReadingTo(0);host.landedScrollTop=0;}
      }else{scrollReadingTo(0);host.landedScrollTop=0;}
    }else if(p)await resumeReadingPlace(p);
    else{
      scrollReadingTo(0);host.landedScrollTop=0;
    }
  }
}

function collectChapterInfo(){
  const details=chapterInfo().querySelector('.chapter-info-body'),nodes=[];
  host.chapterReader.foldFrontEditorialNotes(host.copy,host.cid);
  function textRun(p){
    const result=[],walk=HazzardChapterContent.proseWalker(p);
    while(walk.nextNode())if(!walk.currentNode.parentElement.closest('[data-reader-metadata],.exam-links'))result.push(walk.currentNode);
    return result;
  }
  function styleRange(run,start,end,className,hidden=false){
    let at=0;
    for(const node of run){
      const next=at+node.length;
      if(start<next&&end>at){
        const first=Math.max(0,start-at),last=Math.min(node.length,end-at);
        if(last<node.length)node.splitText(last);
        const part=first?node.splitText(first):node,span=document.createElement('span');
        span.className=className;span.hidden=hidden;part.before(span);span.append(part);
      }
      at=next;
    }
  }
  for(const passage of host.copy.querySelectorAll('.note > p,.study-inline-body,details.study-current-practice')){
    if(passage.matches('details')&&passage.querySelector('.note > p,.study-inline-body'))continue;
    const run=textRun(passage),text=run.map(n=>n.data).join('');
    const initial=/^\s*Current (?:practice|guidance|clinical distinction)\s*(?:\([^)]*\)\s*[:.]\s+|:\s*[^.]*?\.\s+)([A-Za-z0-9][A-Za-z0-9-]*)\b/.exec(text);
    if(initial&&!passage.querySelector('.practice-sentence-initial')){
      const at=initial[0].length-initial[1].length;styleRange(run,at,at+1,'practice-sentence-initial');
    }
  }
  for(const note of host.copy.querySelectorAll('.note')){
    if(!HazzardChapterContent.isProseNode(note)||note.closest('.read-editorial-notes'))continue;
    const label=note.querySelector('p > strong')?.textContent.trim()||'';
    if(/^(?:Status(?:\b|\s*\()|Source and method|As printed, not corrected|Checked against the book|Fast build|Currency\s*[—–-]\s*declared gap|Build provenance)/i.test(label)){nodes.push(note);continue;}
    for(const p of note.querySelectorAll(':scope > p')){
      const run=textRun(p),text=run.map(n=>n.data).join('');
      if(!/^\s*(?:Table|Figure)\s+\d+[-–]\d+/i.test(text))continue;
      const technical=/(?:,?\s+reproduced as a page image\s*\(printed pp?\.[^)]*\)(?:\s*[—–-]\s*the grid did not extract reliably as text for this fast build)?\.?|;\s*shown as an image, not transcribed\.|\s+transcribed from the printed page\s*\(p\.\s*\d+\)(?=;))/i.exec(text);
      if(!technical)continue;
      const retained=(text.slice(0,technical.index)+text.slice(technical.index+technical[0].length)).trim();
      const info=document.createElement('div');info.textContent=text;nodes.push(info);
      if(/^Table\s+\d+[-–]\d+[a-z]?(?:\s*\(continued\))?[.,]?$/i.test(retained)){
        const original=note.childElementCount===1?note:p;
        original.querySelectorAll('.exam-links,[data-exam-ids],[data-practice-ids],a.pg').forEach(n=>original.before(n));
        // Keep the exact text in the same place for quote-and-context matching.
        // The full wording is available from Chapter info.
        original.hidden=true;original.dataset.bookBuildSource='';bookBuildInfo.set(original,info);
      }else{
        p.dataset.bookBuildSource='';bookBuildInfo.set(p,info);
        styleRange(run,technical.index,technical.index+technical[0].length,'book-build-wording',true);
        note.classList.add('book-media-caption');
      }
    }
  }
  const provenance=host.copy.querySelector('.provenance-references');if(provenance)nodes.push(provenance);
  articleInfo.set(host.copy,nodes);details.replaceChildren(...nodes);
}

 function bindChapterTools(){
  HazzardEvidence.syncCaseLabels(host.copy);
  const chapter=orderedChapters.find(c=>String(c.number)===baseChapterId(host.cid));
  if(host.readingPage&&chapter)HazzardChapterContent.presentChapter(host.copy,host.cid,chapter.title);
   const info=document.getElementById('chapterInfoButton'),nodes=articleInfo.get(host.copy)||[];
   info.hidden=!nodes.length;info.onclick=showChapterInfo;
   bindChapterSections();
 }
 function bindChapterSections(){
  const list=$('[data-pane="contents"] .rows');list.replaceChildren();
  HazzardSections.mount({copy:host.copy,scroll:readerScroll,scrollFromReadingGutter,title:()=>host.chapterTitle,questions:()=>host.currentMode==='questions',landOnHeading:heading=>{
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
  articleCache.set(host.mountedId,{copy:host.copy,unitMap:host.unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory:host.highlightHistory,retainedMarkIds:host.retainedMarkIds,provenanceRegistry:host.provenanceRegistry,examPages:host.examPages,readingPeak:host.readingPeak,saved:localStorage.getItem(host.highlightStorageKey)});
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
  const nextKey='stage-a-highlights-v1:'+id,raw=localStorage.getItem(nextKey);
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
  const metadataRequest=!reusable&&readingRoute&&!questionsOnly?Promise.all([
    chapterMarkUnits(id),emptyProvenance
  ]).catch(()=>null):null;
  const loading=Promise.all([
    articleRequest||chapterArticle(id,true,questionsOnly),metadataRequest
  ]);
  // Abandon the wait, not the shared fetch, when Back or another tab wins before mounting.
  const prepared=await Promise.race([loading,superseded]);
     if(!isCurrent())return;
  const [next,metadata]=prepared;
  let reading=readingRoute&&!questionsOnly&&!next.dataset.notLoaded;
  if(reading&&metadata&&next.querySelector('[data-claim]')){
    metadata[1]=await Promise.race([readingJSON('data/verification-registry.json').catch(()=>emptyProvenance),superseded]);
    if(isCurrent&&!isCurrent())return;
  }
  if(reading&&!reusable&&!metadata){
    const title=next.querySelector('h1'),message=document.createElement('p'),retry=document.createElement('button');
    message.textContent='This chapter’s highlight data could not be loaded. Reconnect and try again.';
    retry.type='button';retry.textContent='Retry chapter';retry.onclick=()=>router.go(location.href,{force:true});
    next.replaceChildren(title,message,retry);next.dataset.notLoaded='true';reading=false;
  }
   cancelPlaceSave();clearTimeout(host.findTimer);cancelPenGesture();dismissMarkBar();
  cacheActiveArticle();
  const stale=()=>Boolean(isCurrent&&!isCurrent());
  const pane=/^(?:\d+s|laws|articles)$/.test(id)?$('#studyPane'):$('#readPane'),prevCopy=host.copy;
  const baseForTitle=baseChapterId(id),entryForTitle=orderedChapters.find(c=>String(c.number)===baseForTitle);
  const resolvedTitle=id==='law'?'Israel Law & Brookdale':id==='laws'?'Israel Law & Brookdale (Study)':id==='articles'?'Required articles':entryForTitle&&/^\d+$/.test(baseForTitle)?'Ch. '+baseForTitle+' · '+entryForTitle.title+(id!==baseForTitle?' (Study)':''):(entryForTitle?.title||next.querySelector('h1')?.textContent||'Reader');
  // The decorators use this shared context. Restore the visible chapter on an error or superseding navigation.
  const previous={copy:host.copy,cid:host.cid,readingPage:host.readingPage,highlightStorageKey:host.highlightStorageKey,numberingKey,numbering,highlightLoadFailed:host.highlightLoadFailed,highlightSaveFailed:host.highlightSaveFailed,
    unitMap:host.unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory:host.highlightHistory,retainedMarkIds:host.retainedMarkIds,provenanceRegistry:host.provenanceRegistry,
    examPages:host.examPages,readingPeak:host.readingPeak,contentsTargets:host.contentsTargets,syncedHighlightRaw:host.syncedHighlightRaw};
  const wasInert=readerScroll.inert;
   let mounted=false;
  readerScroll.inert=true;
  try{
    host.copy=next;host.copy._mounting=true;host.cid=id;host.readingPage=reading;
    host.highlightStorageKey=nextKey;numberingKey='hazzard-number-points:'+id;numbering=localStorage.getItem(numberingKey)==='1';
    host.highlightLoadFailed=false;host.highlightSaveFailed=false;
    if(reusable){
      ({unitMap:host.unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory:host.highlightHistory,retainedMarkIds:host.retainedMarkIds,provenanceRegistry:host.provenanceRegistry,examPages:host.examPages,readingPeak:host.readingPeak}=cached);
    }else{
      host.unitMap=new Map();placedUnits=new Map();rangeMarks=new Map();unplacedRanges=[];host.highlightHistory=[];host.readingPeak={ratio:0};
      [host.retainedMarkIds,host.provenanceRegistry]=metadata||[null,emptyProvenance];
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
      prepareImages(host.copy);identifySections();smoothPageMarkers(host.copy);host.examPages=[...host.copy.querySelectorAll('a.pg[data-exam]')];
      if(reading){
        await host.passages.registerUnits(host.copy,host.unitMap,host.retainedMarkIds,host.contentsTargets,true);
        if(stale())return;
        if(host.unitMap.size>250){await macroYield();if(stale())return;}
        const firstBookMark=host.copy.querySelector('mark:not([data-marked])');
        if(firstBookMark){const note=document.createElement('p');note.className='printed-mark-legend';note.dataset.readerMetadata='printed-mark';
          note.textContent='Marked in your printed book';(firstBookMark.closest('p,li,blockquote,figure')||firstBookMark).before(note);}
        host.passages.renderBookObjects(host.copy,host.provenanceRegistry);host.passages.renderVerification(host.copy,host.provenanceRegistry);
        if(host.unitMap.size>250){await macroYield();if(stale())return;}
        await host.chapterReader.decorateArticle(stale);
        if(stale())return;
        // Section citations such as (§15(א)) read left-to-right inside Hebrew law text; isolated inside their units.
        if(id==='law'){await HazzardLoadScript('js/law-cards.js');if(stale())return;HazzardLawCards.isolateLocators(host.copy);}
     const chEntry=orderedChapters.find(c=>String(c.number)===baseChapterId(host.cid));
         if(chEntry)HazzardChapterContent.presentChapter(host.copy,host.cid,chEntry.title,{hamsNotes:chEntry.hamsNotes===true});
         HazzardReading.finishSources(host.copy,host.cid,chEntry?.title);
        disableTextDrag(host.copy);
       }else if(id==='drugs'){await HazzardLoadScript('js/drug-index.js');if(stale())return;await HazzardDrugs.mount(host.copy);if(stale())return;}
    }
    if(stale())return;
    closeStatistics();disposeQuestions();
    if(!reading){document.body.classList.remove('with-section-outline');host.companion?.renderCompanionState({hidden:true,reopenHidden:true});$('#readerSectionOutline')?.setAttribute('hidden','');}
    else if(id==='articles')host.companion?.renderCompanionState({hidden:true,reopenHidden:true});
    if(host.media?.zoom.open)host.media.zoom.close();if(chapterInfo().open)chapterInfo().close();
    $('#reader .chapter-nav.endcap')?.remove();
    host.requestedChapter=id;host.chapterTitle=next.dataset.notLoaded?(next.querySelector('h1')?.textContent||'Chapter unavailable'):resolvedTitle;
    if(reading)host.lastChapterContext=baseChapterId(id);
    $('#penNumbers').setAttribute('aria-checked',String(numbering));
    host.examIndex=-1;host.lastReaderY=0;host.lastReadingAnchor=null;
    scrollPositions.delete(readerScroll);host.findMatches=[];host.findIndex=-1;clearLanding();
    host.notebook?.invalidate();
     if(reusable)chapterInfo().querySelector('.chapter-info-body').replaceChildren(...(articleInfo.get(host.copy)||[]));
     else if(reading)collectChapterInfo();
    else if(id==='drugs')syncLibraryHeader();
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
      ({copy:host.copy,cid:host.cid,readingPage:host.readingPage,highlightStorageKey:host.highlightStorageKey,numberingKey,numbering,highlightLoadFailed:host.highlightLoadFailed,highlightSaveFailed:host.highlightSaveFailed,
        unitMap:host.unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory:host.highlightHistory,retainedMarkIds:host.retainedMarkIds,provenanceRegistry:host.provenanceRegistry,
        examPages:host.examPages,readingPeak:host.readingPeak,contentsTargets:host.contentsTargets,syncedHighlightRaw:host.syncedHighlightRaw}=previous);
    }
  }
  $('#studyPane').hidden=pane!==$('#studyPane');$('#readPane').hidden=pane!==$('#readPane');scrollReadingTo(0);
  if(!reusable)markDefaultDisclosures(host.copy);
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
  if(host.copy._pendingResync){host.copy._pendingResync=false;resyncHighlights(false);}
  if(reading)HazzardFlashcardReading.prepare(host.copy,id,(button,scope)=>{host.requestedFlashcardScope=scope;openPanel('flashcards',button);});
  host.media?.measureTables();
  $('#examPagesToggle')?.closest('li')?.remove();
  return reading&&!reusable;
}

  return {
    chapterNavigation, chapterInfo, showChapterInfo, loadReadingImage, visiblePlates, smoothPageMarkers, chapterArticle, unitParts, matchUnitEntries,
    restoreChapterHighlights, landOnMatch, editor, finishNativeSelection, dismissMarkBar, positionMarkBar,
    closeMark, paintFlashcardMarks, readEditableStore, clearEraseMode, readerInputState, bindInput,
    resyncHighlights, disclosureKeyMap, restoredFolds, setReadingFold, isRevisionFold, isStudyCheck,
    studyCheckScreen, restoreStudyChecks, restoreRevisionDisclosures, captureReadingDisclosures, restoreOpenDisclosures, currentPlace,
    storedSheetFields, showResumeNotice, placeUnit, goToPlace, landAtRoute, bindChapterSections,
    openingBookTail, appendBookTail, differentLesson, loadArticle, get rangeMarks(){return rangeMarks;}, get unplacedRanges(){return unplacedRanges;},
    get activeMark(){return activeMark;}
  };
};
