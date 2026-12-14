window.HazzardCreateNotebook=reader=>{
const {$, $$, BOOKMARK_KEY, REVISION_TEXT, articleCache, bookOffsets, bookTextIndex, chapterArticle, chapterHeader, chapterMarkUnits, cleanSearchSnippet, loadNotebookChunks, macroYield, markColours, matchUnitEntries, notebookBaseChapter, notebookElement, notebookQuestionGroup, notebookStatus, notebookTitle, openChapter, openZoom, paintTableBookmarks, panel, readJSON, readingJSON, registerUnits, removals, resolveRangeInIndex, resyncHighlights, router, scrollPositions, showSaved, showTable, smoothPageMarkers, snippetDirection, syncBookmark, tableById, tableDisplayTitle, viewport, writeHighlights, writeJSON}=reader;
let notebookUndoTimer;
panel.append($('#notebookUndo'));
function hideNotebookUndo(){
  clearTimeout(notebookUndoTimer);
  const toast=$('#notebookUndo');toast.hidden=true;toast.querySelector('button').onclick=null;
}
 function showNotebookUndo(undo,focus){
   hideNotebookUndo();
   const toast=$('#notebookUndo'),button=toast.querySelector('button');
   notebookPane.after(toast);
  button.onclick=()=>{hideNotebookUndo();undo();};
  toast.hidden=false;
  if(focus)button.focus({preventScroll:true});
  notebookUndoTimer=setTimeout(hideNotebookUndo,6000);
}
panel.addEventListener('close',hideNotebookUndo);
// Read-only placement. Use the actual attached marker or registered unit first.
// Table-cell lines joined by <br> read as one run of words; show them with a separator.
function notebookLineBreaks(parts,text){
  if(!parts.length)return null;
  const clean=s=>String(s||'').replace(/\s+/gu,' ').trim();
  const range=document.createRange();range.setStartBefore(parts[0]);range.setEndAfter(parts.at(-1));
  const fragment=range.cloneContents();if(!fragment.querySelector('br'))return null;
  for(const node of fragment.querySelectorAll('[data-reader-metadata],.exam-page-badge'))node.remove();
  if(clean(fragment.textContent)!==clean(text))return null;
  for(const br of fragment.querySelectorAll('br'))br.replaceWith('\0');
  const lines=fragment.textContent.split('\0');
  while(lines.length&&!lines[0].trim())lines.shift();
  while(lines.length&&!lines.at(-1).trim())lines.pop();
  const collapsed=[];
  for(const seg of lines){
    if(!seg.trim()){if(collapsed.length)collapsed[collapsed.length-1]+=seg;}
    else collapsed.push(seg);
  }
  return collapsed.length>1?collapsed:null;
}
function shortMarkContext(parts,index,start,end,text){
  const clean=s=>String(s||'').replace(/\s+/g,' ').trim();
  const word=clean(text);
  if(!word||word.length>=12)return '';
  const tr=parts[0]?.closest('tr');
  if(tr){
    const cells=[...tr.querySelectorAll(':scope>th,:scope>td')];
    const other=cells.find(c=>!c.contains(parts[0])&&clean(c.textContent));
    if(other){
      const clone=other.cloneNode(true);
      clone.querySelectorAll('[data-reader-metadata],.exam-page-badge').forEach(n=>n.remove());
      const label=notebookPreview(cleanNotebookSnippet(clone.textContent),72);
      if(label&&label!==word)return label;
    }
  }
  let left=Math.max(0,start-28),right=Math.min(index.s.length,end+28);
  while(left>0&&left<start&&/\S/u.test(index.s[left-1])&&/\S/u.test(index.s[left]))left++;
  while(right<index.s.length&&right>end&&/\S/u.test(index.s[right-1])&&/\S/u.test(index.s[right]))right--;
  const pre=clean(index.s.slice(left,start));
  let suf=clean(index.s.slice(end,right));
  // A page marker can join two passages in the text index; only show context from this one.
  suf=suf.replace(/\s*\(\s*p\.?\s*\d+\s*\).*/i,'');
  if(!pre&&!suf)return '';
  return cleanNotebookSnippet((pre?'…'+pre+' ':'')+word+(suf?' '+suf+'…':''));
}
function notebookHeading(root,index,start){
  const element=index.nodes[start]?.parentElement;
  if(!element)return null;
  const inside=element.closest('h1,h2,h3,h4');
  if(inside)return inside.matches('h1')?null:inside;
  // An opening paragraph before a first-level section can follow a moved
  // disclosure. Its internal headings belong only to the disclosure.
  const fold=element.closest('details');
  for(let i=index.sections.length-1;i>=0;i--){
    const {offset,heading}=index.sections[i];
    if(offset>start||!root.contains(heading))continue;
    const owner=heading.closest('details');
    if(owner&&!owner.contains(element)&&owner!==fold)continue;
    return heading;
  }
  return null;
}
const changedQuoteLabel='Saved text from an earlier version';
function notebookPlacements(root,units,items){
  const index=bookTextIndex(root),anchored=new Map([...root.querySelectorAll('[data-mark-key]')].map(n=>[n.dataset.markKey,n]));
  const ranges=new Map();
  for(const span of root.querySelectorAll('[data-range]')){const key=span.dataset.range;if(!ranges.has(key))ranges.set(key,[]);ranges.get(key).push(span);}
  const markEntries=items.filter(item=>item.kind==='marks').map(item=>({id:item.id,mark:item}));
  const unitMatches=markEntries.length?matchUnitEntries(markEntries,units,index).matched:new Map();
  const unitByItem=new Map();
  for(const [entry,unit] of unitMatches)unitByItem.set(entry.mark,unit);
  const placed=[],unplaced=[];
  for(const item of items){
    const unit=item.kind==='marks'?unitByItem.get(item):null;
    const live=anchored.get(item.id);
    const fragments=ranges.get(item.id)||unit?.parts||(live?[live]:[]);
    const parts=fragments.filter(n=>root.contains(n)&&!n.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),.exam-page-badge'));
    let start=-1,end=-1;
    if(parts.length){const range=document.createRange();range.setStartBefore(parts[0]);range.setEndAfter(parts.at(-1));({start,end}=bookOffsets(index,range));}
    if(start<0){const resolved=resolveRangeInIndex(item,index,root.dataset.chapterId);if(resolved){({start,end}=resolved);}}
    if(start<0){
      const hit=HazzardHighlighter.nearestSavedPassage(item,index);
      unplaced.push({...item,nearby:hit?.near!=null});
      continue;
    }
    const contextHint=!item.prefix&&!item.suffix?shortMarkContext(parts,index,start,end,item.text):'';
    const displayLines=notebookLineBreaks(parts,item.text);
    // Stored quotes have no separator at block boundaries. Keep their offsets and
    // add the space only to the Notebook preview.
    let displayText=displayLines?displayLines.map(s=>s.replace(/\s+/g,' ').trim()).join(' · '):'';
    if(!displayLines&&index.s.slice(start,end)===item.text){
      const pieces=[];let segment=start;
      for(let i=start+1;i<end;i++){
        if(index.nodes[i]===index.nodes[i-1]||/\s/.test(index.s[i-1]+index.s[i]))continue;
        const a=index.nodes[i-1].parentElement.closest('h1,h2,h3,h4,h5,h6,p,li,td,th');
        const b=index.nodes[i].parentElement.closest('h1,h2,h3,h4,h5,h6,p,li,td,th');
        if(a!==b){pieces.push(index.s.slice(segment,i));segment=i;}
      }
      if(pieces.length)displayText=[...pieces,index.s.slice(segment,end)].join(' ');
    }
    const target=index.nodes[start]?.parentElement;
     const displaySource=target?.closest(REVISION_TEXT)?'Revision':'';
    placed.push({id:item.id,mark:{...item,displayText,displaySource,...(contextHint?{contextHint}:{})},start,end,group:notebookHeading(root,index,start)});
  }
  placed.sort((a,b)=>a.start-b.start||a.end-b.end||a.id.localeCompare(b.id));
  const groups=new Map();
  for(const pos of placed){
    if(!groups.has(pos.group))groups.set(pos.group,[]);
    groups.get(pos.group).push({...pos.mark,number:pos.mark.number||null});
  }
  const sections=[...groups].map(([h,marks])=>({heading:h?HazzardChapterContent.headingLabel(h.textContent.trim().replace(/\s+/g,' '),root.dataset.chapterId):'Chapter opening',marks}));
  if(unplaced.length)sections.push({heading:changedQuoteLabel,marks:unplaced.map(item=>({...item,unplaced:true})),unplaced:true});
  return sections;
}
async function notebookSections(ch,items){
  if(ch===reader.cid&&reader.readingPage)return notebookPlacements(reader.copy,reader.unitMap,items);
  const cached=articleCache.get(ch);
  if(cached&&cached.saved===localStorage.getItem('stage-a-highlights-v1:'+ch))return notebookPlacements(cached.copy,cached.unitMap,items);
  const [root,registry]=await Promise.all([
    chapterArticle(ch,true),
    chapterMarkUnits(ch)
  ]);
  if(root.dataset.notLoaded)throw Error('Chapter unavailable');
  const saved=JSON.parse(localStorage.getItem('stage-a-highlights-v1:'+ch)||'{}'),units=new Map();
  HazzardStudyPage.prepareWording(root,saved);HazzardFlashcardReading.foldRecall?.(root,ch,saved);
  if(ch==='laws'||ch==='articles'){await HazzardLoadScript('js/law-cards.js');await HazzardLawCards.decorate(root,'',saved);}
  smoothPageMarkers(root);await registerUnits(root,units,registry,[],true);
  await macroYield();
  HazzardChapterContent.formatReadEndMatter(root,ch);
  await HazzardMemoryAids.decorate(root,ch);
  HazzardStudyPage.mount(root,ch);
  return notebookPlacements(root,units,items);
}
// The chapter list and search must agree before either offers a link.
// Resolve only views actually opened or matched. A new notebook render builds
// fresh views, so no cached placement can survive a restore, edit or removal.
function placedSections(view){
  if(!view.marks.length)return Promise.resolve([]);
  if(!view.sections){
    setNotebookBusy(true);
    view.sections=notebookSections(view.ch,view.marks)
      .catch(()=>[{heading:'Chapter unavailable · saved text',marks:view.marks.map(m=>({...m,number:null,unplaced:true})),unplaced:true}])
      .then(sections=>{
        view.placed=new Map();
        for(const section of sections)for(const item of section.marks)view.placed.set(item.id,{item,heading:section.heading});
        return sections;
      }).finally(()=>setNotebookBusy(false));
  }
  return view.sections;
}
async function fillNotebookHighlights(host,view,onCountChange,ticket){
  const {ch,marks,places,history:earlier}=view;
  if(marks.length)host.append(notebookElement('p','meta','Loading chapter sections…'));
  const sections=await placedSections(view);
  if(ticket!==notebookRenderTicket||!host.isConnected)return;
  const groups=new Map();
  function add(source,heading,row){
    if(!groups.has(source))groups.set(source,new Map());
    const rows=groups.get(source);
    if(!rows.has(heading))rows.set(heading,[]);
    rows.get(heading).push(row);
  }
  for(const bm of places)add(notebookSource(ch,bm),'',notebookPlaceRow(bm,notebookBaseChapter(ch),onCountChange));
  // Every highlight sits under the view it was made in; one whose text changed is listed there with its saved words.
  for(const section of sections){
    for(const item of section.marks)add(notebookSource(ch,item),section.heading,notebookHighlightRow(ch,item,section.heading));
  }
  for(const item of earlier)add(notebookSource(ch,item),'Earlier saved highlights',notebookEarlierRow(ch,item));
  host.replaceChildren();
  const viewRank=source=>{const i=['Book','Summary','Revision'].indexOf(source);return i<0?9:i;};
  for(const [source,subgroups] of [...groups].sort(([a],[b])=>viewRank(a)-viewRank(b))){
    const section=notebookElement('section','nb-view');
    const heading=notebookElement('h2','nb-section-title');
    const update=()=>{heading.textContent=source+' ('+section.querySelectorAll('.nb-item:not(.nb-removed)').length+')';};
    section.append(heading);
    for(const [label,rows] of subgroups){
      const block=notebookElement('div','nb-reading-section'),list=notebookElement('ul','rows nb-chapter-marks');
       if(label){const title=notebookElement('h3','nb-section-name',label==='Summary'?'Section: Summary':label);title.dir='auto';block.append(title);}
      list.append(...rows);block.append(list);section.append(block);
    }
    update();section.addEventListener('notebook-count',update);
    host.append(section);
  }
  onCountChange();restoreNotebookRow();
}
function rememberNotebookRow(row,chapter,key,kind='highlight'){
  const pane=$('[data-pane="notebook"]'),top=Math.max(pane.getBoundingClientRect().top,chapterHeader.getBoundingClientRect().bottom);
  const view=row.closest('[data-notebook-view]')?.dataset.notebookView;
  HazzardScreenResume.keep({notebookRow:{chapter:notebookBaseChapter(chapter),view,key,kind,offset:row.getBoundingClientRect().top-top,fromSearch:Boolean($('#notebookSearch')?.value.trim())}});
}
// Restoring expanded chapters queues separate toggle events. An empty busy counter
// between those events does not mean that all rows above the saved item exist.
const openedNotebookGroups=new WeakSet();
function restoreNotebookRow(){
  const place=history.state?.notebookRow;if(!place||!panel.open||panel.dataset.currentPane!=='notebook')return;
  const pane=$('[data-pane="notebook"]');
  const attr=({place:'data-bookmark-at',answer:'data-answer-highlight',question:'data-notebook-question'})[place.kind]||'data-notebook-mark';
  const align=row=>{
    const top=Math.max(pane.getBoundingClientRect().top,chapterHeader.getBoundingClientRect().bottom);
    pane.scrollTop+=row.getBoundingClientRect().top-top-place.offset;
    scrollPositions.set(pane,{y:pane.scrollTop,from:pane.scrollTop});
    if(notebookRendering||notebookBusyDepth||
       [...pane.querySelectorAll('details.nb-chapter[open]')].some(box=>!openedNotebookGroups.has(box)))return;
    HazzardScreenResume.drop('notebookRow');
  };
  if($('#notebookSearch')?.value.trim()&&!$('#notebookSearchResults').hidden){
    const searchRow=$('#notebookSearchResults').querySelector('['+attr+'="'+CSS.escape(place.key)+'"]');
    if(searchRow){
      for(let fold=searchRow.closest('details');fold&&pane.contains(fold);fold=fold.parentElement?.closest('details'))fold.open=true;
      align(searchRow);
      return;
    }
  }
  const group=pane.querySelector('[data-notebook-chapter="'+CSS.escape(notebookBaseChapter(place.chapter))+'"]');
  if(!group)return;group.open=true;
  const container=place.view?group.querySelector('[data-notebook-view="'+CSS.escape(place.view)+'"]'):group;
  const row=container?.querySelector('['+attr+'="'+CSS.escape(place.key)+'"]');if(!row)return;
  align(row);
}
function cleanNotebookSnippet(text){
  return cleanSearchSnippet(String(text||'').replace(/[[\]]/g,''));
}
 function notebookQuoteText(item,heading=''){
   let text=cleanNotebookSnippet(item.displayText||item.text);
   const start=cleanNotebookSnippet(heading);
   const next=text.slice(start.length),first=start.split(/\s+/u)[0];
   if(start&&text.toLowerCase().startsWith(start.toLowerCase())&&
      next.trimStart().toLowerCase().split(/[^\p{L}\p{N}\p{M}]+/u)[0]===first.toLowerCase())text=next.trimStart();
  // A drag can end inside a word or a parenthetical. Use the saved continuation
  // to recognise that cut without changing the quoted range.
  const suffix=item.suffix||'';
  if(/\([^()]*$/u.test(text)&&/^[^\s()]+\)/u.test(suffix)){
    text=text.replace(/\s*\([^()]*$/u,'')+'…';
  }else if(/[\p{L}\p{N}\p{M}]$/u.test(item.text)&&/^[\p{L}\p{N}\p{M}]/u.test(suffix)){
    const complete=text.replace(/\s+\S+$/u,'');
    text=(complete===text?text+(suffix.match(/^[\p{L}\p{N}\p{M}]+/u)?.[0]||''):complete)+'…';
  }
  return text;
}
const notebookPane=$('[data-pane="notebook"]');
function setNotebookPreview(element,text){
  element.textContent=text;
  element.dataset.notebookPreview='';
}
function notebookPreview(text,limit,fromEnd=false){
  if(text.length<=limit)return text;
  if(fromEnd)return text.slice(-limit).replace(/^\S+\s*/u,'');
  return text.slice(0,limit).replace(/\s*\S+$/u,'');
}
 function shortContextText(item,shown){
  if(!shown||shown.trim().length>=12)return '';
  if(item.contextHint)return cleanNotebookSnippet(item.contextHint);
  const pre=notebookPreview(cleanNotebookSnippet(item.prefix),28,true);
  const suffix=cleanNotebookSnippet((item.suffix||'').replace(/\s*\(\s*p\.?\s*\d+\s*\).*/i,''));
  // Stored context can end at a fixed character offset.
  const suf=notebookPreview(suffix.replace(/(?<=\s)\p{L}+$/u,''),28);
  if(!pre&&!suf)return '';
  return (pre?'…'+pre+' ':'')+shown.trim()+(suf?' '+suf+'…':'');
 }
 function toggleNotebookQuote(toggle,text,full){
   toggle.type='button';toggle.setAttribute('aria-expanded','false');
   let preview;
   toggle.onclick=()=>{
     const expanded=toggle.getAttribute('aria-expanded')==='true';
     if(!expanded)preview=text.textContent;
     toggle.setAttribute('aria-expanded',String(!expanded));
     text.textContent=expanded?preview:full;
   };
 }
 function notebookQuoteLink(href,open){
   const link=notebookElement('a','nb-quote');
   link.href=href;
   link.onclick=event=>{
     if(!link.hasAttribute('href')||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
     event.preventDefault();open();
   };
   return link;
 }
 function originalPlace(li,group,item,href,label,place){
   const link=notebookQuoteLink(href,()=>{
     rememberNotebookRow(li,group,item.id,place==='answer'?'answer':undefined);
     router.go(href);
   });
   link.className='nb-original-place';
   link.dataset.originalPlace=place;
   link.textContent=label;
   li.append(link);
 }
 function notebookHighlightRow(ch,item,heading=''){
   const li=document.createElement('li');
   li.className='nb-item nb-highlight';li.dataset.notebookMark=item.id;if(markColours.includes(item.colour))li.style.setProperty('--quote-colour','var(--hl-'+item.colour+')');
   // Opens the view the highlight was made in, at the highlight.
   const focus=notebookSource(ch,item)==='Revision'?'revision':undefined;
   const go=item.unplaced?notebookElement('button','nb-quote'):notebookQuoteLink(
     '?chapter='+encodeURIComponent(ch)+(focus?'&focus='+focus:'')+'#hl-'+encodeURIComponent(item.id),
     ()=>{rememberNotebookRow(li,ch,item.id);openChapter(ch,{hash:'hl-'+item.id,focus});});
  const shown=notebookQuoteText(item,heading),text=notebookElement('span','nb-quote-text');
   setNotebookPreview(text,shown||'…');
    go.append(text);
  const ctx=shortContextText(item,shown);
  if(ctx){const small=document.createElement('small');small.className='nb-short-context';small.dir='auto';small.textContent=ctx;go.append(small);}
  if(item.note){const note=document.createElement('small');note.textContent=item.note;go.append(note);}go.dir='auto';
   li.append(go);
   if(!item.unplaced)return li;
   toggleNotebookQuote(go,text,item.text);
   const source=notebookSource(ch,item);
   const mode=focus?'&focus=revision':source==='Summary'?'&focus=full':'';
   const place='?chapter='+encodeURIComponent(ch)+mode+(item.nearby?'#saved-context-'+encodeURIComponent(item.id):'');
   originalPlace(li,ch,item,place,item.nearby?'Open related passage':'Open '+source.toLowerCase(),item.nearby?'section':'chapter');
  const snippet=String(shown||'').replace(/\s+/g,' ').trim().slice(0,40);
  const labelDetail=snippet+(ctx&&snippet.length<6?' ('+ctx.slice(0,32)+')':'');
   const action=notebookElement('button','nb-quiet-remove','Remove highlight');action.type='button';
   action.setAttribute('aria-label','Remove highlight'+(labelDetail?': '+labelDetail:''));
   const update=(undo=null)=>{
    try{
      const actualCh=item.originChapter||ch,storageKey='stage-a-highlights-v1:'+actualCh,raw=localStorage.getItem(storageKey);
      if(HazzardStorage.blockedKeys().includes(storageKey))throw Error('Saved highlights could not be read. Your stored data has not been changed.');
      const saved=raw===null?{version:1,chapterId:actualCh,marks:{},history:[]}:JSON.parse(raw);
      HazzardStorage.validate(storageKey,saved);
     let removed;
     if(undo){
       if(saved[item.kind]?.[item.id])throw Error('This highlight has already been restored.');
       const signature=item.kind==='marks'?'m:'+item.id:HazzardStorage.removals.rangeSignature(undo.mark);
       const removalAt=HazzardStorage.removals.read().highlights[actualCh]?.[signature]||0;
       (saved[item.kind]||={})[item.id]={...undo.mark,at:Math.max(Date.now(),removalAt+1)};
       saved[item.kind]=Object.fromEntries([...new Set([...undo.order,...Object.keys(saved[item.kind])])].filter(id=>Object.hasOwn(saved[item.kind],id)).map(id=>[id,saved[item.kind][id]]));
      }else{
        const mark=saved[item.kind]?.[item.id];
        if(!mark||mark.text!==item.text||mark.prefix!==item.prefix||mark.suffix!==item.suffix)throw Error('This highlight has changed. Close and reopen your notebook.');
       removed={mark:{...mark},order:Object.keys(saved[item.kind])};delete saved[item.kind][item.id];
      }
      writeHighlights(saved,storageKey);
     if(removed){
       const focus=action===document.activeElement&&document.documentElement.hasAttribute('data-keyboard-navigation');
       li.hidden=true;showNotebookUndo(()=>update(removed),focus);
     }
      if(ch===reader.cid)resyncHighlights(false);
     notebookRefresh();
    }catch(error){notebookStatus(error.message||'This highlight change could not be saved. Try again.');}
   };
   action.onclick=()=>update();
   li.append(action);return li;
}
let notebookCache, notebookRenderTicket=0, notebookPlacedAnswers=null, notebookRendering=false, suppressNotebookRefresh=false, notebookBusyDepth=0;
let notebookOrder='latest';
$('#notebookOrder').onclick=event=>{
  const order=event.target.closest('[data-notebook-order]')?.dataset.notebookOrder;
  if(!order||order===notebookOrder)return;
  notebookOrder=order;
  currentNotebookSearchData?.sortChapters();
};
const notebookBusyChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('hazzard-nav-busy'):null;
function setNotebookBusy(busy){
  notebookBusyDepth=Math.max(0,notebookBusyDepth+(busy?1:-1));
  const active=notebookBusyDepth>0;
  if(!active&&history.state?.notebookRow)requestAnimationFrame(restoreNotebookRow);
  try{notebookBusyChannel?.postMessage({type:'HAZZARD_USER_NAV_BUSY',busy:active});}catch{}
  try{navigator.serviceWorker?.controller?.postMessage({type:'HAZZARD_USER_NAV_BUSY',busy:active});}catch{}
}
const notebookRemovedSavedQuestions=new Set(), notebookRemovedSavedTopics=new Set(), notebookRemovedErrorNotes=new Map();
 panel.addEventListener('close',()=>{notebookRemovedSavedQuestions.clear();notebookRemovedSavedTopics.clear();notebookRemovedErrorNotes.clear();});
// The one grouping of a chapter's Notebook entries by the view they were made in: Book, Summary, Revision (a highlight
// records its view; a place, its reading layout; an older highlight without one goes by where its text sits), Tables;
// questions and their explanation highlights have their own Questions section.
function notebookSource(ch,item={}){
  if(item.view==='revision'||item.readingLayout==='quick')return 'Revision';
  if(item.view==='summary')return 'Summary';
  if(item.displaySource)return item.displaySource;
   if(item.kind==='table')return 'Tables';
  if(ch==='drugs')return 'Medicines';
  if(item.readingLayout==='full'||/^(?:\d+|law|H\d+)s$/.test(ch)||ch==='articles')return 'Summary';
  if(/^(?:\d+|law)$/.test(ch))return 'Book';
  return 'Saved';
}
function notebookEarlierRow(ch,item){
  const row=notebookElement('li','nb-item nb-earlier'),go=notebookElement('button','nb-quote'),text=notebookElement('span','nb-quote-text');
  const full=[item.text,item.note].filter(Boolean).join(' — ');
  text.dir='auto';setNotebookPreview(text,notebookQuoteText(item));
   go.append(text);
  toggleNotebookQuote(go,text,full);
  row.append(go);
  return row;
}
function notebookSignature(){
  return Object.keys(localStorage).filter(k=>k.startsWith('stage-a-highlights-v1:')||[BOOKMARK_KEY,HazzardAnswerHighlights.KEY,HazzardMCQ.SAVED_KEY,HazzardReview.KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.SETTINGS_KEY,HazzardPlan.KEY,'hazzard-removals-v1'].includes(k)).sort().flatMap(k=>[k,localStorage.getItem(k)]);
}
function notebookRefresh(){
  if(suppressNotebookRefresh)return;
  if(panel.open&&panel.dataset.currentPane==='notebook')renderNotebook();
  else notebookCache=null;
}
addEventListener('hazzard-answer-highlights-change',()=>{notebookPlacedAnswers=null;notebookRefresh();});
for(const ev of ['hazzard-saved-change','hazzard-review-change','hazzard-practice-settings-change'])addEventListener(ev,notebookRefresh);
addEventListener('storage',e=>{if(!e.key||e.key===HazzardAnswerHighlights.KEY){notebookPlacedAnswers=null;}if(!e.key||[HazzardAnswerHighlights.KEY,HazzardMCQ.SAVED_KEY,HazzardReview.KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.SETTINGS_KEY].includes(e.key)||e.key.startsWith('stage-a-highlights-v1:'))notebookRefresh();});
function notebookAnswerRow(item,chapter){
  const li=notebookElement('li','nb-item nb-highlight nb-answer-highlight'),text=notebookElement('span','nb-answer-text nb-quote-text');
  const href=HazzardEvidence.questionURL(item.questionId)+'&answerHighlight='+encodeURIComponent(item.id);
  const unplaced=item.unplaced;
  const go=unplaced?notebookElement('button','nb-quote'):notebookQuoteLink(href,
    ()=>{rememberNotebookRow(li,chapter,item.id,'answer');router.go(href);});
  li.dataset.answerHighlight=item.id;if(markColours.includes(item.colour))li.style.setProperty('--quote-colour','var(--hl-'+item.colour+')');
  const shown=notebookQuoteText(item);
   setNotebookPreview(text,shown);text.dir=snippetDirection(shown);go.append(text);
  const ctx=shortContextText(item,shown);
  if(ctx){const small=notebookElement('small','nb-short-context',ctx);small.dir='auto';go.append(small);}
  if(item.note){const note=notebookElement('small','nb-typed-note',item.note);note.dir='auto';go.append(note);}
  li.append(go);
  if(!unplaced)return li;
  toggleNotebookQuote(go,text,item.text);
  originalPlace(li,chapter,item,href,'Open answer','answer');
  const snippet=String(shown||'').replace(/\s+/g,' ').trim().slice(0,40);
  const remove=notebookElement('button','nb-quiet-remove','Remove highlight');remove.type='button';
  remove.setAttribute('aria-label','Remove highlight'+(snippet?': '+snippet:''));
  remove.onclick=()=>{
    try{
      HazzardAnswerHighlights.setRemoved(item.id,true);
      const focus=remove===document.activeElement&&document.documentElement.hasAttribute('data-keyboard-navigation');
      li.hidden=true;showNotebookUndo(()=>{
        try{HazzardAnswerHighlights.setRemoved(item.id,false);}
        catch(error){notebookStatus(error.message||'The highlight could not be restored.');}
      },focus);
    }catch(error){notebookStatus(error.message||'The highlight could not be removed.');}
  };
  li.append(remove);return li;
}
 function notebookPlaceRow(bm,ch,onCountChange){
  const li=notebookElement('li','nb-item nb-place-row');
  const isTable=bm.kind==='table',snippet=String((isTable?tableDisplayTitle(bm):bm.snippet)||'');
    let preview=cleanNotebookSnippet(snippet).replace(/^(\S+(?: \S+){0,7}?) \1(?=\s|[.,;:!?]|$)/iu,'$1');
  // Saved reading places have historically stored only the first 100 characters.
  if(!isTable&&snippet.length===100&&!/\s$/u.test(snippet))preview=preview.replace(/\s+\S+$/u,'')+'…';
  const text=notebookElement('span','nb-quote-text');
  setNotebookPreview(text,preview||'Saved place');
  li.dataset.bookmarkAt=String(bm.at);
  if(!isTable&&bm.unit&&preview&&preview.length<50){
    const chapter=bm.targetChapter||bm.chapter;
    const article=chapter===reader.cid&&reader.readingPage?Promise.resolve(reader.copy):chapterArticle(chapter,true);
    article.then(root=>{
      const headings=[...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(el=>cleanNotebookSnippet(el.textContent)===preview);
      const passage=headings.length===1&&headings[0].nextElementSibling;
      if(passage?.matches('p:not([data-reader-metadata])')){
        const context=cleanNotebookSnippet(passage.textContent);
         if(context)setNotebookPreview(text,preview+' — '+context);
      }
    }).catch(()=>{});
  }
  const label=isTable?'saved table':'saved place',placeSnippet=(snippet||label).replace(/\s+/g,' ').trim().slice(0,40);
  const del=notebookElement('button','nb-quiet-remove','Remove '+label);del.type='button';
  del.setAttribute('aria-label','Remove '+label+': '+placeSnippet);
  const signature=HazzardStorage.removals.bookmarkSignature(bm),same=x=>HazzardStorage.removals.bookmarkSignature(x)===signature;
   const destination=current=>isTable?'?'+current.route+'&savedTable='+current.tableId:
     '?chapter='+encodeURIComponent(bm.targetChapter||current.chapter)+(bm.readingLayout==='quick'?'&focus=revision':bm.readingLayout==='full'?'&focus=full':'')+'#bm-'+current.at;
   const go=notebookQuoteLink(destination(bm),()=>{
    const current=readJSON(BOOKMARK_KEY,[]).find(same);
    if(!current){notebookStatus('This bookmark is no longer saved.');return;}
    rememberNotebookRow(li,ch,String(current.at),'place');
     const tableChapter=isTable&&new URLSearchParams(current.route).get('chapter');
     if(tableChapter==='bank'||HazzardStorage.readingChapterId(tableChapter)){
       const url=new URL('?'+current.route+'#table-at-'+current.tableId,location.href);
       router.go(url.href).then(()=>{
         if(location.href!==url.href)return;
         const table=tableById(reader.mcq?.active?$('#mcqViewport'):reader.copy,current.tableId);
         if(!table)return;
         if(table.matches('img'))openZoom(table);
         else showTable(table);
       });
     }else if(isTable)router.go(destination(current),{state:{fromTableNotebook:true}});
     else router.go(destination(current));
   });
  go.append(text);go.dir='auto';
  del.onclick=()=>{
    const prior=readJSON(BOOKMARK_KEY,[]),present=prior.some(same),again={...bm,at:Date.now()},next=present?prior.filter(x=>!same(x)):[again,...prior];
    if(!writeJSON(BOOKMARK_KEY,next)){notebookStatus('The '+label+' could not be changed.');return;}
    if(present)go.removeAttribute('href');
    else{li.dataset.bookmarkAt=String(again.at);go.href=destination(again);}
    li.classList.toggle('nb-removed',present);del.textContent=present?'Undo':'Remove '+label;del.setAttribute('aria-label',(present?'Undo remove ':'Remove ')+label+': '+placeSnippet);syncBookmark();paintTableBookmarks();onCountChange(present?-1:1);li.dispatchEvent(new Event('notebook-count',{bubbles:true}));showSaved(present?'✓ Removed':'✓ Saved');
  };
   li.append(go,del);return li;
}
function notebookQuestionBlock(record,group,onCountChange=()=>{}){
  const {q,id,marks}=record;
  const block=notebookElement('li','nb-question'),row=notebookElement('div','nb-question-row'),link=notebookElement('a','nb-question-open');
  block.dataset.notebookQuestion=id;block.dataset.notebookSaved=String(record.saved);link.href=HazzardEvidence.questionURL(id);
  const label=q?.kind==='past'&&q.t?HazzardEvidence.sittingLabel(q.t)+(q.examNumber?' · Q'+q.examNumber:''):'Practice';
  const stemText=String(q?.q||'');
  const stemSnippet=stemText.replace(/\s+/g,' ').trim().slice(0,36);
  const questionContext=label==='Practice'&&stemSnippet?'Practice — '+stemSnippet:label;
  link.append(notebookElement('small','nb-source',label));
  const stem=notebookElement('span','nb-stem',stemText||'Open question');stem.dir='auto';link.append(stem);
  link.onclick=()=>rememberNotebookRow(block,group,id,'question');
  row.append(link);
  if(record.saved||notebookRemovedSavedQuestions.has(id)){
    const del=notebookElement('button','nb-highlight-remove');del.type='button';
    const paint=()=>{
      const removed=notebookRemovedSavedQuestions.has(id);
      row.classList.toggle('nb-removed',removed&&!record.unsure);
      del.textContent=removed?'Undo':'×';
      del.setAttribute('aria-label',(removed?'Undo remove saved question ':'Remove saved question ')+questionContext);
    };
    del.onclick=()=>{
      const undo=notebookRemovedSavedQuestions.has(id);
      try{
        suppressNotebookRefresh=true;
        HazzardMCQ.setSaved('questions',[id],undo);
        if(undo)notebookRemovedSavedQuestions.delete(id);else notebookRemovedSavedQuestions.add(id);
        record.saved=undo;block.dataset.notebookSaved=String(undo);
        paint();onCountChange();notebookCache=notebookSignature();
        showSaved(undo?'✓ Saved':'✓ Removed');
      }catch(error){notebookStatus(error.message||'Saved question could not be changed.');}
      finally{suppressNotebookRefresh=false;}
    };
    paint();row.append(del);
  }
  block.append(row);
  const liveError=HazzardPlan.errorFor(id),removedError=notebookRemovedErrorNotes.get(id);
  if(liveError||removedError){
    const errorRow=notebookElement('div','nb-error-row'),note=notebookElement('small','nb-error-note'),clearBtn=notebookElement('button','nb-highlight-remove');
    clearBtn.type='button';note.dir='auto';
    const paintError=()=>{
      const cleared=notebookRemovedErrorNotes.get(id),shownErr=cleared||HazzardPlan.errorFor(id);
      note.textContent=[shownErr?.rule,new Map(HazzardPlan.TAGS).get(shownErr?.tag)].filter(Boolean).join(' · ');
      errorRow.classList.toggle('nb-removed',!!cleared);
      if(!record.saved&&!marks.length)row.classList.toggle('nb-removed',!!cleared);
      clearBtn.textContent=cleared?'Undo':'×';
      clearBtn.setAttribute('aria-label',(cleared?'Undo clear error note for ':'Clear error note for ')+questionContext);
    };
    clearBtn.onclick=()=>{
      const cleared=notebookRemovedErrorNotes.get(id);
      try{
        suppressNotebookRefresh=true;
        if(cleared){
          HazzardPlan.setError(id,{tag:cleared.tag,rule:cleared.rule});
          notebookRemovedErrorNotes.delete(id);
        }else{
          const current=HazzardPlan.errorFor(id);
          if(current)notebookRemovedErrorNotes.set(id,{tag:current.tag||'',rule:current.rule||''});
          HazzardPlan.setError(id,{tag:'',rule:''});
        }
        HazzardMCQ.clearFailedErrorNote(id);
        paintError();onCountChange();notebookCache=notebookSignature();
        showSaved(cleared?'✓ Saved':'✓ Removed');
      }catch(error){notebookStatus(error.message||'Error note could not be changed.');}
      finally{suppressNotebookRefresh=false;}
    };
    paintError();errorRow.append(note,clearBtn);block.append(errorRow);
  }
  if(marks.length){
    // Keep original quotes and notes under the question, but distinguish the
    // ones that no longer have a passage to open, including in search results.
    const placed=[],changed=[];
    for(const mark of marks){
      const unplaced=!!(mark.unplaced||!q||q.retired);
      (unplaced?changed:placed).push(notebookAnswerRow({...mark,unplaced},group));
    }
    for(const rows of [placed,changed]){
      if(!rows.length)continue;
      if(rows===changed)block.append(notebookElement('h3','nb-section-name',changedQuoteLabel));
      const list=notebookElement('ul','rows nb-answer-rows');
      list.append(...rows);block.append(list);
    }
  }
  return block;
}
function notebookCountText(n,singular){return n+' '+singular+(n===1?'':'s');}
let currentNotebookSearchData=null,notebookQuestionHydration=null;
function applyNotebookSearch(){
  const input=$('#notebookSearch'),resultsHost=$('#notebookSearchResults'),status=$('#notebookSearchStatus');
  if(!input||!resultsHost||!status)return;
  const q=input.value.trim();
  const listHost=$('#notebookChapters');
  if(!q||!currentNotebookSearchData){
    resultsHost.hidden=true;resultsHost.replaceChildren();status.hidden=true;
    listHost.hidden=false;syncBookmark();
    return;
  }
  if(!currentNotebookSearchData.questionsHydrated&&currentNotebookSearchData.allQuestionIds.length&&!notebookQuestionHydration){
    const targetData=currentNotebookSearchData;
    notebookQuestionHydration=Promise.all([
      loadNotebookChunks(targetData.allQuestionIds),
      notebookPlacedAnswers ||= HazzardAnswerHighlights.notebookItems().then(arr=>new Map(arr.map(m=>[m.id,m]))).catch(()=>{notebookPlacedAnswers=null;return null;})
    ]).then(([chunkMap,placedMap])=>{
      for(const g of targetData.groups.values())for(const r of g.questions.values()){
        if(chunkMap.has(r.id))r.q={...r.q,...chunkMap.get(r.id)};
        if(placedMap&&r.marks.length)r.marks=r.marks.map(m=>placedMap.get(m.id)||m);
      }
      targetData.questionsHydrated=true;
      if(currentNotebookSearchData===targetData&&$('#notebookSearch')?.value.trim())applyNotebookSearch();
    }).catch(()=>{}).finally(()=>{notebookQuestionHydration=null;});
  }
  const compiled=HazzardSearchTerms.compile(q),needle=q.toLowerCase();
  const matchesText=str=>{
    if(!str)return false;
    const text=String(str);
    return text.toLowerCase().includes(needle)||compiled.test(text);
  };
   listHost.hidden=true;
    const results=notebookElement('div','nb-search-list'),chapters=new Map();
    const openGroups=new Set([...resultsHost.querySelectorAll('.nb-search-entry[open]')].map(el=>el.id));
  const pending=new Set(),data=currentNotebookSearchData;
  let hits=0;
  const tagMap=new Map(HazzardPlan.TAGS);
  const savedTables=new Set(readJSON(BOOKMARK_KEY,[]).filter(b=>b.kind==='table').map(removals.bookmarkSignature));
   const appendEntry=(chapter,source,rowEl)=>{
     if(!chapters.has(chapter.id)){
        const section=notebookElement('details','nb-search-entry'),title=notebookElement('summary','nb-section-title',chapter.title);
        section.id='nb-matches-'+chapter.id;section.open=openGroups.has(section.id);
       title.dir='auto';section.append(title);results.append(section);
        chapters.set(chapter.id,{section,title,sources:new Map(),count:0});
     }
     const {section,sources}=chapters.get(chapter.id);
     if(!sources.has(source)){
       const list=notebookElement('ul','rows');
       section.append(notebookElement('h3','nb-section-name',source),list);
       sources.set(source,list);
     }
     for(const text of rowEl.querySelectorAll('.nb-quote-text')){
       if(text.textContent.toLowerCase().includes(needle)){
         const index=text.textContent.toLowerCase().indexOf(needle),start=Math.max(0,index-38);
         if(start)text.textContent='…'+text.textContent.slice(start);
       }
     }
      sources.get(source).append(rowEl);
      chapters.get(chapter.id).count++;
    hits++;
  };
  for(const g of currentNotebookSearchData.orderedGroups){
    for(const bm of g.tables){
      if(savedTables.has(removals.bookmarkSignature(bm))&&matchesText(bm.title+' '+g.title)){
          appendEntry(g,'Tables',notebookPlaceRow(bm,g.id,()=>{}));
      }
    }
    for(const v of g.views){
      for(const bm of v.places){
        if(matchesText([bm.snippet,g.title].filter(Boolean).join(' '))){
           appendEntry(g,notebookSource(v.ch,bm),notebookPlaceRow(bm,g.id,()=>{}));
        }
      }
       for(const m of v.marks){
         if(matchesText([m.displayText||m.text,m.note,g.title].filter(Boolean).join(' '))){
            if(!v.placed){pending.add(placedSections(v));continue;}
            const {item,heading}=v.placed.get(m.id);
            const source=notebookSource(v.ch,item)+(item.unplaced?' · '+heading:'');
            appendEntry(g,source,notebookHighlightRow(v.ch,item,heading));
        }
      }
      for(const m of v.history){
        if(matchesText([m.text,m.note,g.title].filter(Boolean).join(' '))){
            appendEntry(g,notebookSource(v.ch,m),notebookEarlierRow(v.ch,m));
        }
      }
    }
    for(const r of [...g.questions.values()].sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id))){
      const err=HazzardPlan.errorFor(r.id);
      const errText=err?[err.rule,tagMap.get(err.tag)].filter(Boolean).join(' '):'';
       const marksText=r.marks.map(m=>[m.displayText||m.text,m.note].filter(Boolean).join(' ')).join(' ');
      const qLabel=r.q?.kind==='past'&&r.q.t?HazzardEvidence.sittingLabel(r.q.t)+(r.q.examNumber?' Q'+r.q.examNumber:''):'Practice';
      const stemText=r.q?.q||'';
      if(matchesText([stemText,errText,marksText,qLabel,g.title].filter(Boolean).join(' '))){
          appendEntry(g,'Questions',notebookQuestionBlock(r,g.id,()=>{}));
      }
    }
  }
    const jump=document.createElement('select');
    jump.setAttribute('aria-label','Jump to chapter in notebook results');
    jump.add(new Option('Jump to chapter',''));
    for(const {section,title,count} of chapters.values()){
      title.append(' · '+count+(count===1?' match':' matches'));
      jump.add(new Option(title.textContent,section.id));
    }
    jump.onchange=()=>{
      const target=document.getElementById(jump.value);if(!target)return;
      target.open=true;target.scrollIntoView({block:'start'});target.firstElementChild.focus({preventScroll:true});
      jump.value='';
    };
    resultsHost.replaceChildren(...(chapters.size>1?[jump]:[]),results);
  resultsHost.hidden=!hits;
  status.hidden=false;
  status.textContent=hits?hits+' matching '+(hits===1?'item':'items'):'No matching notes or highlights.';
  if(pending.size){
    status.textContent='Finding saved passages…';
    Promise.all(pending).then(()=>{
      if(data===currentNotebookSearchData&&input.value.trim()===q)applyNotebookSearch();
    });
  }
}
function restoreNotebookSnapshot(snap){
  if(!snap)return;
  const pane=$('[data-pane="notebook"]');
  const surface=snap.surface||{scrollTop:snap.surfaceY,details:Object.fromEntries((snap.panelOpenDetails||[]).map(id=>[id,true]))};
  HazzardScreenResume.restoreSurface(pane,surface);
  if(snap.notebookRow&&!history.state?.notebookRow){
    HazzardScreenResume.keep({notebookRow:snap.notebookRow});
  }
  if(history.state?.notebookRow)restoreNotebookRow();
}
function changeNotebookSearch(){
  const notebookQuery=$('#notebookSearch').value;
  HazzardScreenResume.set('notebook',notebookQuery.trim()?{notebookQuery}:null);
  applyNotebookSearch();
}
function rememberNotebookSearch(){
  if(!panel.open||panel.dataset.currentPane!=='notebook')return;
  const notebookQuery=$('#notebookSearch').value;
  if(!notebookQuery.trim())return;
  const pane=$('[data-pane="notebook"]');
  const panelOpenDetails=[...pane.querySelectorAll('#notebookSearchResults details[open][id]')].map(box=>box.id);
  HazzardScreenResume.set('notebook',{notebookQuery,panelOpenDetails,surfaceY:pane.scrollTop});
}
$('[data-pane="notebook"]').addEventListener('scrollend',rememberNotebookSearch,{passive:true});
$('#notebookSearchResults').addEventListener('click',event=>{
  if(event.target.closest('summary'))requestAnimationFrame(rememberNotebookSearch);
});
addEventListener('pagehide',rememberNotebookSearch);
$('#notebookSearch').addEventListener('input',changeNotebookSearch);
$('#notebookSearch').addEventListener('keydown',e=>{
  if(e.key==='Escape'&&$('#notebookSearch').value){
    e.stopPropagation();e.preventDefault();
    $('#notebookSearch').value='';changeNotebookSearch();
  }
});
addEventListener('hazzard-plan-change',notebookRefresh);
async function readNotebookHighlights(view,problems){
  const prefix='stage-a-highlights-v1:',chapters=new Set(Object.keys(localStorage).filter(k=>k.startsWith(prefix)&&!k.includes('-unreadable-')).map(k=>k.slice(prefix.length)));
  let deleted;
  try{deleted=HazzardStorage.removals.read();}
  catch{problems.push('Highlight removal records could not be read.');deleted=HazzardStorage.removals.empty();}
  for(const ch of chapters){
    try{
      const stored=HazzardStorage.readProtected(prefix+ch,()=>null);
      if(!stored)continue;
      const raw=HazzardStorage.removals.apply(prefix+ch,stored,deleted),marks=[],history=[];
      for(const kind of ['marks','ranges'])for(const [id,m]of Object.entries(raw[kind]||{}))marks.push({...m,id,kind});
      const signature=m=>JSON.stringify([m.id,m.text,m.prefix,m.suffix,m.note]);
      const placed=new Set(marks.map(signature));
      for(const record of raw.history||[]){
        const key=signature(record),at=deleted.highlights[ch]?.[HazzardStorage.removals.rangeSignature(record)];
        if(!placed.has(key)&&(at===undefined||HazzardStorage.removals.addTime(record)>at)){history.push(record);placed.add(key);}
      }
      if(marks.length||history.length){const v=view(ch);v.marks.push(...marks);v.history.push(...history);}
    }catch{problems.push('Highlights in '+notebookTitle(notebookBaseChapter(ch))+' could not be read.');}
  }
}
function show(snap){
  const signature=notebookSignature();
  if(!notebookCache||signature.length!==notebookCache.length||signature.some((v,i)=>v!==notebookCache[i]))return renderNotebook(snap);
  applyNotebookSearch();
  if(snap)restoreNotebookSnapshot(snap);
}
function close(){if(notebookRemovedErrorNotes.size)invalidate();}
function invalidate(){notebookCache=null;}
async function renderNotebook(snap=null){
  const ticket=++notebookRenderTicket,host=$('#notebookChapterList');
  notebookRendering=true;
  setNotebookBusy(true);
  try{
  const openGroups=new Set([...host.querySelectorAll('details[data-notebook-chapter][open]')].map(node=>node.dataset.notebookChapter));
  $('#notebookLoadNotice').hidden=true;
  const problems=[];notebookCache=notebookSignature();syncBookmark();
  const groups=new Map(),views=new Map();
  function group(id,title=notebookTitle(id)){
    if(!groups.has(id))groups.set(id,{id,title,views:[],tables:[],questions:new Map(),hydrated:false});
    return groups.get(id);
  }
  function view(ch){
    const id=notebookBaseChapter(ch);
    if(!views.has(ch)){const data={ch,marks:[],places:[],history:[]};views.set(ch,data);group(id).views.push(data);}
    return views.get(ch);
  }
  await readNotebookHighlights(view,problems);
  try{
    const bookmarks=HazzardStorage.readProtected(BOOKMARK_KEY,()=>[]);
    if(bookmarks.some(bm=>bm?.chapter==='laws'&&bm.snippet))await HazzardLoadScript('js/law-cards.js');
    for(const bm of [...bookmarks].sort((a,b)=>b.at-a.at)){
      if(bm.kind==='table'){group(bm.chapter).tables.push(bm);continue;}
      let targetCh=bm.chapter;
      if(targetCh==='laws'&&bm.snippet&&window.HazzardLawCards?.matchesClinicalText&&await HazzardLawCards.matchesClinicalText(bm.snippet)){
        targetCh='articles';
      }
      view(targetCh).places.push(targetCh===bm.chapter?bm:{...bm,targetChapter:targetCh});
    }
  }catch{problems.push('Saved places could not be read.');}

  let rawAnswerMarks=[],planErrors=[];
  try{
    rawAnswerMarks=HazzardAnswerHighlights.items();
    planErrors=HazzardPlan.errors().filter(e=>!HazzardMCQ.retired(e.id)).map(e=>e.id);
  }catch{problems.push('Saved questions, topics or answer highlights could not be loaded.');}
  function rank(id){return /^\d+$/.test(id)?Number(id):id==='law'?1000:id==='articles'?1001:id==='unassigned'?3000:2000;}
  const renderedNodes=new Map();
  function buildGroupBox(g){
    const box=notebookElement('details','nb-group nb-chapter'),summary=notebookElement('summary','nb-chapter-summary'),title=notebookElement('strong','',g.title),counts=notebookElement('small','nb-counts');
    title.dir='auto';counts.dir='ltr';box.dataset.notebookChapter=g.id;summary.append(title,counts);box.append(summary);
    const qWrap=notebookElement('div','nb-questions-slot');qWrap.hidden=true;
    let placeCount=g.views.reduce((n,v)=>n+v.places.length,0),tableCount=g.tables.length,hydratingQuestions=false;
    function count(){
      const reading=g.views.reduce((n,v)=>n+v.history.length+v.marks.length,0);
      const answers=[...g.questions.values()].reduce((n,q)=>n+q.marks.length,0);
      const total=[...g.questions.values()].filter(q=>Boolean(HazzardPlan.errorFor(q.id))).length;
      // An icon and its count; the word is kept for screen readers and as the hover title.
      counts.innerHTML=[[reading+answers,'highlight','marker'],[total,'note','page'],[placeCount,'place','bookmark'],[tableCount,'table','bookmark']].filter(([n])=>n).map(([n,s,icon])=>'<span title="'+notebookCountText(n,s)+'">'+HazzardIcon(icon)+n+'<span class="sr-only"> '+s+(n===1?'':'s')+'</span></span>').join('')||'Empty';
      box.dataset.highlightCount=String(reading+answers);box.dataset.questionCount=String(total);box.dataset.placeCount=String(placeCount);
    }
    function renderQuestionsSlot(){
      qWrap.replaceChildren();qWrap.style.minBlockSize='';
      if(!g.questions.size){qWrap.hidden=true;return;}
      qWrap.hidden=false;
      const head=notebookElement('div','nb-section-head');
      const heading=notebookElement('h2','nb-section-title');
      const update=()=>{
         const n=[...g.questions.values()].reduce((sum,r)=>sum+r.marks.length+Number(Boolean(r.saved||r.unsure))+Number(!!HazzardPlan.errorFor(r.id)),0);
        heading.textContent='Questions ('+n+')';count();
      };
      head.append(heading);
      qWrap.append(head);
      const list=notebookElement('ul','rows nb-question-list');
      for(const q of [...g.questions.values()].sort((a,b)=>b.at-a.at||a.id.localeCompare(b.id)))list.append(notebookQuestionBlock(q,g.id,update));
      qWrap.append(list);update();
    }
    async function fillQuestions(){
      if(!box.open||!g.questions.size||hydratingQuestions||!qWrap.isConnected)return;
      if(g.hydrated){renderQuestionsSlot();return;}
      hydratingQuestions=true;
      qWrap.hidden=false;qWrap.style.minBlockSize=(g.questions.size*68)+'px';
      const loading=notebookElement('p','meta','Loading saved questions…');qWrap.replaceChildren(loading);
      setNotebookBusy(true);
      try{
        const ids=[...g.questions.keys()];
        const needAnswers=[...g.questions.values()].some(r=>r.marks.length>0);
        const [chunkMap,placedMap]=await Promise.all([
          loadNotebookChunks(ids),
          needAnswers?(notebookPlacedAnswers ||= HazzardAnswerHighlights.notebookItems().then(arr=>new Map(arr.map(m=>[m.id,m]))).catch(err=>{notebookPlacedAnswers=null;throw err;})):null
        ]);
        if(ticket!==notebookRenderTicket||!qWrap.isConnected)return;
        for(const r of g.questions.values()){
          if(chunkMap.has(r.id))r.q={...r.q,...chunkMap.get(r.id)};
          if(placedMap&&r.marks.length)r.marks=r.marks.map(m=>placedMap.get(m.id)||m).sort((a,b)=>(a.number??Infinity)-(b.number??Infinity)||a.at-b.at);
        }
        g.hydrated=true;renderQuestionsSlot();count();restoreNotebookRow();
      }catch{
        if(ticket===notebookRenderTicket&&qWrap.isConnected){qWrap.style.minBlockSize='';renderQuestionsSlot();}
      }finally{hydratingQuestions=false;setNotebookBusy(false);}
    }
    count();
     for(const v of g.views.sort((a,b)=>Number(a.ch!==g.id)-Number(b.ch!==g.id))){
      const view=notebookElement('div');view.dataset.notebookView=v.ch;box.append(view);
      let loaded=false;
      const fill=()=>{
        if(!box.open||loaded||!view.isConnected)return;
         loaded=true;fillNotebookHighlights(view,v,delta=>{placeCount+=delta||0;count();},ticket);
      };
      box.addEventListener('toggle',fill);queueMicrotask(fill);
    }
    if(g.tables.length){
      const sec=notebookElement('section','nb-view'),list=notebookElement('ul','rows nb-place-list');
       const title=notebookElement('h2','nb-section-title','Tables ('+tableCount+')');
      sec.append(title,list);
       for(const bm of g.tables)list.append(notebookPlaceRow(bm,g.id,delta=>{tableCount+=delta;title.textContent='Tables ('+tableCount+')';count();}));
      box.append(sec);
    }
     box.append(qWrap);
    box.addEventListener('toggle',()=>{
      count();fillQuestions();
      if(box.open){openedNotebookGroups.add(box);restoreNotebookRow();}
    });
    box.open=openGroups.has(g.id);
    if(box.open&&g.questions.size)queueMicrotask(fillQuestions);
    renderedNodes.set(g.id,{box,count,renderQuestionsSlot,fillQuestions});
    return box;
  }

  const allAnswerMarks=new Map(rawAnswerMarks.map(m=>[m.id,m]));
  const needsAsync=planErrors.length||notebookRemovedErrorNotes.size||allAnswerMarks.size;
  const wanted=new Set([...planErrors,...notebookRemovedErrorNotes.keys(),...[...allAnswerMarks.values()].map(m=>HazzardMCQ.currentId(m.questionId))]);
  const marksByQuestion=new Map();
  for(const m of [...allAnswerMarks.values()].sort((a,b)=>(a.number??Infinity)-(b.number??Infinity)||a.at-b.at)){
    const qid=HazzardMCQ.currentId(m.questionId);
    if(!marksByQuestion.has(qid))marksByQuestion.set(qid,[]);
    marksByQuestion.get(qid).push(m);
  }
  function addQuestionRecord(key,title,id,q){
    const at=Math.max(HazzardPlan.errorFor(id)?.at||0,notebookRemovedErrorNotes.get(id)?.at||0);
    group(key,title).questions.set(id,{id,q,at,marks:marksByQuestion.get(id)||[]});
  }

  let specialIds=[];
  let summaryContext=reader.cachedNotebookSummary;
  if(needsAsync&&!summaryContext){
    host.style.minBlockSize='0';
    try{summaryContext=reader.cachedNotebookSummary=await HazzardStudyHome.reviewContext();}
    catch{problems.push('Saved questions, topics or answer highlights could not be loaded.');}
    host.style.minBlockSize='';
    if(ticket!==notebookRenderTicket)return;
  }
  if(needsAsync&&summaryContext){
    const byId=new Map(summaryContext.catalog.map(q=>[q.id,q]));
    const articles=new Set(summaryContext.collections.suppliedArticles.ids);
    for(const id of wanted){
      const q=byId.get(id);
      if(!q){addQuestionRecord('unassigned','Questions without a chapter',id,null);continue;}
      if(q.retired&&!marksByQuestion.has(id))continue;
      if(!q.law&&q.chapter!=='law'&&!/^\d+$/.test(String(q.chapter||''))){
        specialIds.push(id);continue;
      }
      const [key,title]=notebookQuestionGroup(q,articles,new Map());
      addQuestionRecord(key,title,id,q);
    }

  }

  async function resolveSpecialGroups(){
    if(!specialIds.length||!summaryContext)return [];
    const articles=new Set(summaryContext.collections.suppliedArticles.ids);
    const hasArticles=specialIds.some(id=>articles.has(id));
    const [chunkMap,law]=await Promise.all([
      loadNotebookChunks(specialIds),
      hasArticles?readingJSON('data/law-cards.json'):null
    ]);
    const sources=new Map();
    for(const card of law?.articles?.cards||[])for(const q of card.questions||[]){
      if(wanted.has(q.id))sources.set(q.id,sources.has(q.id)?null:card);
    }
    const created=[];
    for(const id of specialIds){
      const q=chunkMap.get(id)||summaryContext.catalog.find(x=>x.id===id);
      const [key,title]=notebookQuestionGroup(q,articles,sources);
      addQuestionRecord(key,title,id,q);
      if(chunkMap.has(id)&&![...(groups.get(key).questions.values())].some(r=>r.marks.length))groups.get(key).hydrated=true;
      created.push(key);
    }
    return [...new Set(created)];
  }

  // If few chapters exist above the fold, resolve special groups before first paint so CLS stays 0.
  if(specialIds.length&&groups.size<18){
    try{await resolveSpecialGroups();specialIds=[];}
    catch{problems.push('Some article or textbook question groups could not be loaded.');specialIds=[];}
    if(ticket!==notebookRenderTicket)return;
  }

  function latestSaved(g){
    let at=0;
    const consider=item=>{if(Number.isFinite(item?.at))at=Math.max(at,item.at);};
    for(const v of g.views){v.marks.forEach(consider);v.history.forEach(consider);v.places.forEach(consider);}
    g.tables.forEach(consider);
    for(const q of g.questions.values()){q.marks.forEach(consider);consider(HazzardPlan.errorFor(q.id));}
    return at;
  }
  const compareGroups=(a,b)=>(notebookOrder==='latest'?latestSaved(b)-latestSaved(a):0)||rank(a.id)-rank(b.id)||a.title.localeCompare(b.title);
  const initialFrag=document.createDocumentFragment();
  const orderedGroups=[...groups.values()].sort(compareGroups);
  for(const g of orderedGroups){
    initialFrag.append(buildGroupBox(g));
  }
  host.replaceChildren(initialFrag);
  $('#notebookByChapterHeading').hidden=!groups.size;
  $('#notebookEmpty').hidden=!!groups.size||!!specialIds.length||!!problems.length;

  if(specialIds.length){
    try{
      const specialKeys=await resolveSpecialGroups();
      if(ticket!==notebookRenderTicket)return;
      for(const key of specialKeys.sort((a,b)=>rank(a)-rank(b)||(groups.get(a).title).localeCompare(groups.get(b).title))){
        const g=groups.get(key);
        if(renderedNodes.has(g.id)){
          const entry=renderedNodes.get(g.id);entry.count();if(entry.box.open)entry.fillQuestions();
        }else{
          const box=buildGroupBox(g);
          const before=[...host.querySelectorAll(':scope > details[data-notebook-chapter]')].find(n=>compareGroups(groups.get(n.dataset.notebookChapter),g)>0)||host.querySelector(':scope > details[data-saved-topics]');
          if(before)before.before(box);else host.append(box);
        }
      }
    }catch{problems.push('Some article or textbook question groups could not be loaded.');}
    if(ticket!==notebookRenderTicket)return;
  }
  const hasAnyItems=!!groups.size;
  $('#notebookOrder').hidden=!hasAnyItems;
  $('#notebookByChapterHeading').hidden=!groups.size;
  $('#notebookEmpty').hidden=hasAnyItems||!!problems.length;
  $('#notebookSearchWrap').hidden=!hasAnyItems;
  const allQuestionIds=[...groups.values()].flatMap(g=>[...g.questions.keys()]);
  currentNotebookSearchData={
    groups,
    orderedGroups:[...groups.values()].sort(compareGroups),
    sortChapters(){
      if(ticket!==notebookRenderTicket)return;
      this.orderedGroups.sort(compareGroups);
      host.append(...this.orderedGroups.map(g=>renderedNodes.get(g.id).box));
      $('#notebookByChapterHeading').textContent=notebookOrder==='latest'?'Newest saved item first':'Chapters in book order';
      for(const button of $$('#notebookOrder button'))button.setAttribute('aria-pressed',String(button.dataset.notebookOrder===notebookOrder));
      if($('#notebookSearch').value.trim())applyNotebookSearch();
    },
    allQuestionIds,
    questionsHydrated:allQuestionIds.every(id=>{for(const g of groups.values())if(g.questions.has(id))return Boolean(g.questions.get(id).q?.q);return true;}),
  };
  currentNotebookSearchData.sortChapters();
  if(problems.length){const note=$('#notebookLoadNotice');note.textContent=problems.join(' ');note.hidden=false;}
  if(snap)restoreNotebookSnapshot(snap);
  else restoreNotebookRow();
  const earlier=new URL(location.href).searchParams.get('earlier');
  if(earlier){
    const excerpt=host.querySelector('[data-earlier="'+CSS.escape(earlier)+'"]');
    if(excerpt){excerpt.closest('details').open=true;requestAnimationFrame(()=>excerpt.scrollIntoView({block:'center'}));}
  }
  viewport();
  }finally{notebookRendering=false;setNotebookBusy(false);}
}
return {restoreNotebookRow, renderNotebook, show, close, invalidate};
};
