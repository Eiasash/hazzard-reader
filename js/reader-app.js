{const bootReader=async()=>{const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const router=window.HazzardRouter;
let launchParams=new URLSearchParams(location.search),mcq=null;
function routeFetch(url,options){const early=window.HazzardEarlyFetch?.get(url);window.HazzardEarlyFetch?.delete(url);return early||fetch(url,options);}
const manifestRequest=(window.HazzardManifest||fetch('manifest.json',{cache:'no-store'}).then(r=>{
  if(!r.ok)throw Error('Chapter list unavailable');
  return r.json();
})).then(m=>({markUnitFiles:m.markUnitFiles===true,chapters:m.chapters,harrisonTitles:m.harrisonTitles,syllabusBytes:m.syllabusBytes,order:m.examYieldOrder||[],shareOrder:m.examShareOrder||m.examYieldOrder||[],examShares:m.examShares||{},loaded:true})).catch(()=>({chapters:[],order:[],shareOrder:[],examShares:{},loaded:false}));
await HazzardStorage.ready;
HazzardPlan.bindSettings();
const PLACE_KEY='hazzard-place-v1',BOOKMARK_KEY='hazzard-bookmarks-v1',READING_KEY='hazzard-reading-progress-v1';
const homeReadingKeys={reading:READING_KEY,place:PLACE_KEY,bookmarks:BOOKMARK_KEY};
const manifestData=await manifestRequest;
const examYieldRank=new Map(manifestData.shareOrder.map((chapter,index)=>[chapter,index]));
// A page of the app's own, without a chapter in the book: it stands right after the chapter that `beside` names and shows no number.
const pageBeside=new Map(manifestData.chapters.filter(entry=>entry.beside).map(entry=>[String(entry.number).replace(/s$/,''),String(entry.beside)]));
for(const [id,beside] of pageBeside)if(examYieldRank.has(beside))examYieldRank.set(id,examYieldRank.get(beside)+.5);
const tabDestinations={chapters:['library',null],notebook:['desk','notebook'],settings:['desk','tools'],flashcards:['desk','flashcards']};
let requestedChapter=launchParams.get('chapter'),currentMode='read',opensOnHome=false;
const initialLast=readJSON(PLACE_KEY,{}).last?.chapter;
// The screen open when the page was last hidden (lock, app switch, kill): device-local, never in backups. A question
// screen's place lives in its history entry (the set's order, question and answers given; the list behind a question
// opened from a link), which an app kill loses, so the record keeps those entries too and a plain reopen puts them back:
// the same set, question and answers.
const SCREEN_STATE=['practiceSet','linkedSet','directorySession','sessionView','savedQuestionIds','savedDrill','reviewView','todaySession','bonusBatch','questionSitting','hazzardFreshAttempt','hazzardDirectory'];
function savedScreenState(screen){
  const state=screen?.state;
  return state&&typeof state==='object'?Object.fromEntries(SCREEN_STATE.filter(k=>Object.hasOwn(state,k)).map(k=>[k,state[k]])):{};
}
let launchScreen=null;
if(!location.search&&!location.hash){
  const url=new URL(location.href);
  try{launchScreen=readerLaunchRecord(JSON.parse(HazzardScreenResume.lastScreen()||'null'));}catch{launchScreen=null;}
  if(launchScreen){const next=new URL(launchScreen.url,url);url.search=next.search;url.hash=next.hash;}
  else if(initialLast&&manifestData.chapters.some(c=>String(c.number)===initialLast)){
    url.searchParams.set('chapter',initialLast);
    if(/^(?:\d+s|laws|articles)$/.test(initialLast)&&!manualRead(initialLast))url.searchParams.set('resume','1');
  }
  else url.searchParams.set('home','1');
  HazzardScreenResume.keep(savedScreenState(launchScreen),url);launchParams=url.searchParams;requestedChapter=url.searchParams.get('chapter');
}
// The app icon's Next questions can open after the system closed the app inside that set: its place is in the last screen.
else if(launchParams.get('bonus')==='1'&&!launchParams.has('overdue')&&!history.state?.bonusBatch){
  try{
    const left=readerLaunchRecord(JSON.parse(HazzardScreenResume.lastScreen()||'null'));
    if(nextSetLeft(left?.state?.bonusBatch)){launchScreen=left;HazzardScreenResume.keep(savedScreenState(left));}
  }catch{/* A new set opens. */}
}
const questionScroller=()=>document.querySelector('#statsViewport:not([hidden])')||document.querySelector('#mcqViewport:not([hidden])');
let savedReadingScreen=launchScreen;
function rememberScreen(){
  const host=questionScroller(),reading=document.querySelector('#readerScroll:has(#reader:not([hidden]))');
  const scroller=host||reading||document.scrollingElement;
  // Written only when the screen, its place or its scroll changed, so an update or reload in place leaves it byte-identical.
  const url=location.search+location.hash,scroll=Math.round(scroller?.scrollTop||0);
  const kept=SCREEN_STATE.filter(k=>history.state?.[k]!=null);
  const record=kept.length?{url,scroll,state:Object.fromEntries(kept.map(k=>[k,history.state[k]]))}:{url,scroll};
  if(reading&&!host&&savedReadingScreen?.url===url&&savedReadingScreen.scroll===scroll&&Number.isFinite(savedReadingScreen.placeAt))
    record.placeAt=savedReadingScreen.placeAt;
  HazzardScreenResume.rememberScreen(record);
}
addEventListener('pagehide',rememberScreen);
document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberScreen();});
// Chrome saves localStorage to disk late (it rate-limits commits; seconds to minutes behind), and the system killing the
// app in that window loses what was written as it hid. So the record is also written when a screen has opened and
// settled, and on every question change (each question screen fires reader-question-navigation, then saves its place
// in its history entry, so the write waits a turn), well before he leaves it.
let screenTimer=0;
addEventListener('hazzard-trail-change',()=>{clearTimeout(screenTimer);screenTimer=setTimeout(()=>{if(!document.hidden)rememberScreen();},2000);});
// An answer can update the same question without replacing its controls. Capture
// that sitting and a return to Home even before the two-second route timer fires.
function rememberAfterRender(){setTimeout(()=>{if(!document.hidden)rememberScreen();});}
document.addEventListener('reader-question-navigation',rememberAfterRender);
document.addEventListener('reader-question-position',rememberAfterRender);
addEventListener('hazzard-answers-saved',rememberAfterRender);
// A question screen gets its scroll back once it has rendered (chapters restore their own reading place).
if(launchScreen?.scroll>0)addEventListener('hazzard-reader-ready',()=>{
  Promise.resolve(window.HazzardRouter?.settled?.()).then(()=>setTimeout(()=>{
    const host=questionScroller(),state=launchScreen.state;
    const id=state?.sessionView?.id||state?.savedDrill?.id||state?.reviewView?.id;
    if(host&&(!id||host.querySelector('[data-bank-id]')?.dataset.bankId===id))HazzardScreenResume.restoreScroll(host,launchScreen.scroll);
  },400));
},{once:true});
try{
  if(launchParams.get('home')!=='1'&&launchParams.get('tab')!=='settings')await HazzardMCQ.loadAliases();
}catch(error){HazzardStorage.setError('migration',HazzardHealth.trouble.aliases,error);}
let examClock;
function loadPastExams(){
  return examClock ||= Promise.all([HazzardMCQ.loadAliases(),HazzardLoadScript('js/exam-simulation.js')])
    .then(()=>HazzardSimulation.startClock()).catch(error=>{examClock=null;throw error;});
}
function resumeExamClock(){
  try{
    const status=HazzardExamAttempts.read().session?.status;
    if(status==='running'||status==='submitting')loadPastExams().catch(error=>HazzardHealth.error('exam clock',error));
  }catch{/* The existing recovery view reports unreadable attempts. */}
}
resumeExamClock();
addEventListener('storage',event=>{if(event.key===HazzardExamAttempts.KEY)resumeExamClock();});
// One best-effort request per document load; refusal must never block reading.
// Snapshot completion is frequent while reading. Rewriting even identical hidden
// labels makes Chrome reconsider the document's :has() rules during a swipe.
function setStatusText(node,value){if(node.textContent!==value)node.textContent=value;}
function setStatusHidden(node,value){if(node.hidden!==value)node.hidden=value;}
async function refreshStorageProtection(){
  const status=HazzardStorage.status;
  setStatusHidden($('#keepOnPhone'),status.persisted===true||typeof navigator.storage?.persist!=='function');
}
$('#keepOnPhone').onclick=async()=>{
  const ok=await HazzardStorage.requestPersistence();await refreshStorageProtection();
  const help=$('#storageProtectionHelp');help.hidden=false;
   help.textContent=ok?'Storage protection granted.':HazzardHealth.trouble.persistence;
};
HazzardStorage.persistence.then(refreshStorageProtection);
addEventListener('hazzard-storage-status',refreshStorageProtection);
let dismissedRecovery='';
function readerRecovery(){
  const blocked=HazzardStorage.blockedKeys(),notice=HazzardStorage.repairNotice||'',keys=blocked.join('|')+notice;
  const html=(notice?'<p class="meta" role="status">'+HazzardMCQ.escape(notice)+'</p>':'')+HazzardStorage.recoveryHTML(true,blocked);
  const host=$('#readerRecovery'),warning=$('#notebookBackupWarning');
  setStatusHidden(warning,!blocked.length);
  const issue=blocked.length?HazzardStorage.storeLabel(blocked[0]):'';
  setStatusText(warning.querySelector('span'),issue?HazzardHealth.recovery(issue):'');
  setStatusText(warning.querySelector('button'),issue?'Recover '+issue:'Open backup settings');
  setStatusText($('#backupOverview'),issue?HazzardHealth.recovery(issue):notice||(HazzardStorage.status.error?HazzardHealth.plain({message:HazzardStorage.status.error},HazzardHealth.trouble.recovery):'Saved on this phone'));
  setStatusHidden($('#backupOverview'),!issue&&!notice&&!HazzardStorage.status.error);
  if(!keys)dismissedRecovery='';
  setStatusHidden(host,!html||keys===dismissedRecovery);
  if(!host.hidden&&host.dataset.content!==html){
    host.dataset.content=html;host.innerHTML='<button type="button" id="dismissRecovery">Dismiss</button>'+html;
    host.querySelector('button').onclick=()=>{dismissedRecovery=keys;host.hidden=true;};
  }
  const backup=document.getElementById('backupRecovery');if(backup){const controls=HazzardStorage.recoveryHTML(null,blocked);if(backup.dataset.content!==controls){backup.innerHTML=controls;backup.dataset.content=controls;}}
}
readerRecovery();addEventListener('hazzard-storage-status',readerRecovery);
const searchText=(...args)=>HazzardChapterContent.searchText(...args);
const searchBlocks=(...args)=>HazzardChapterContent.searchBlocks(...args);

let manifestChapters=manifestData.chapters,manifestLoaded=manifestData.loaded;HazzardStudyHome.readingSource=()=>[manifestChapters,homeReadingKeys];
window.HazzardDeckChapters=manifestLoaded?new Set(manifestChapters.filter(c=>c.kind==='study'&&(c.drillCount>0||String(c.number)==='3s')).map(c=>String(c.number).slice(0,-1))):null;

const MOCK_KEY='hazzard-mock-v1',DRILL_KEY='hazzard-drills-v1',MISSED_KEY='hazzard-missed-v1';
// Text shown only on a Summary's Revision view (Key numbers, cram and memory hooks); the Notebook files it under Revision.
const REVISION_TEXT='[data-reading-quick-only],.study-numbers,#chapter-cram';
const chapterTextPromises=new Map();
function loadChapterText({file,textBytes},options){
  if(!chapterTextPromises.has(file)){
    const request=routeFetch('chapters/'+file,options).then(async response=>{
      if(!response.ok)throw Error('Chapter unavailable');
      const bytes=await response.arrayBuffer(),text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);
      // Direct checkouts can contain CRLF. The published text and its byte count use LF.
      if(textBytes!=null&&bytes.byteLength!==textBytes&&bytes.byteLength-(text.match(/\r\n/g)?.length||0)!==textBytes)throw Error('Incomplete chapter');
      return text;
    }).catch(error=>{
      chapterTextPromises.delete(file);
      throw Object.assign(Error('Chapter unavailable',{cause:error}),{network:true});
    });
    chapterTextPromises.set(file,request);
  }
  return chapterTextPromises.get(file);
}
function chapterSource(entry,options){
  return Promise.all([
    entry.preparedText?null:loadChapterText(entry,options),
    entry.textLayout?readingJSON(entry.textLayout,options):null,
    entry.preparedText?null:HazzardLoadScript('js/image-dimensions.js')
  ]);
}
// Start the chosen reading while the tap finishes and the router saves the outgoing screen.
document.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest?.('#chapterRows a.chapter-name,.chapter-switch a[href]');
  if(!link||link.hasAttribute('aria-current'))return;
  const id=new URL(link.href).searchParams.get('chapter');
  const entry=manifestChapters.find(row=>String(row.number)===id);
  if(!entry)return;
  chapterSource(entry).catch(()=>{});
}, {passive:true});
const macroYield=()=>window.scheduler?.yield?.()||new Promise(resolve=>setTimeout(resolve,0));
// One catalog row pairs the chapter with its study page.
const nonNumericRank=id=>id==='law'?0:id==='articles'?1:2;
 const isSpecialChapter=id=>id==='law'||id==='articles';
 const harrisonLesson=id=>/^H(\d+)s$/.exec(id)?.[1];
const readingChapterId=HazzardStorage.readingChapterId;
const baseChapterId=s=>/^(?:\d+|law)s$/.test(String(s||''))?String(s).slice(0,-1):String(s||'');
const rankedChapterId=id=>/^\d+$/.test(id)||isSpecialChapter(id);
const chapterCatalog=new Map();
for(const entry of manifestChapters){
  if(entry.kind==='chapter')chapterCatalog.set(String(entry.number),entry);
  else if(entry.studyOnly){
    const id=entry.number.replace(/s$/,'');
    if(!chapterCatalog.has(id))chapterCatalog.set(id,{...entry,number:id,title:entry.title.replace(/ — Study$/,'')});
  }
}
const excludedSyllabusChapters=window.HazzardElectiveChapters=new Set(manifestChapters.filter(c=>c.offSyllabus).map(c=>String(c.number)));
const syllabusLabel='Not in the 2026 syllabus';
// A page that belongs to a chapter (Function and daily activities, chapter 55) has its place right after it.
const chapterPlace=id=>pageBeside.has(id)?Number(pageBeside.get(id))+.5:Number(id);
const orderedChapters=[...chapterCatalog.values()].sort((a,b)=>chapterNumberOrder(String(a.number),String(b.number)));
// The chapters with a Summary and Questions, in the order Next chapter follows.
const summaryId=c=>c.number==='articles'?'articles':c.number==='law'?'laws':c.number+'s';
const summaryChapters=()=>orderedChapters.filter(c=>c.number==='articles'||manifestChapters.some(s=>String(s.number)===summaryId(c)));
function nextChapterQuestions(chapter){
  const list=summaryChapters().filter(c=>c.hasQuestions!==false&&rankedChapterId(String(c.number))),at=list.findIndex(c=>String(c.number)===baseChapterId(chapter)),next=at<0?null:list[at+1];
  return next?'?chapter='+summaryId(next)+'&view=questions':'';
}
const CHAPTER_SORT_KEY='hazzard-chapters-sort-v1';
let preferredChapterSort='number';
try{const saved=localStorage.getItem(CHAPTER_SORT_KEY);if(saved==='yield'||saved==='weak')preferredChapterSort='yield';}catch{}
function chapterNumberOrder(x,y){
  const syllabus=Number(excludedSyllabusChapters.has(x))-Number(excludedSyllabusChapters.has(y));
  if(syllabus)return syllabus;
  const numeric=id=>/^\d+$/.test(id);
  if(!numeric(x)||!numeric(y))return numeric(x)?-1:numeric(y)?1:nonNumericRank(x)-nonNumericRank(y)||x.localeCompare(y,'en',{numeric:true});
  return chapterPlace(x)-chapterPlace(y);
}
let copy=$('#copy'),chapterTitle='Home',cid='home';
const panel=$('#panel'),fab=$('#readerTools');
const appTabs=$('#appTabs');
appTabs.addEventListener('click',()=>{
  if(media?.zoom.open)media.closeZoom(true);
  if(media?.dialog?.open)media.dialog.close();
},true);
for(const link of appTabs.querySelectorAll('a')){
  const button=document.createElement('button');button.type='button';Object.assign(button.dataset,link.dataset);
  button.append(...link.childNodes);link.replaceWith(button);
}
fab.className='header-notebook';fab.id='headerNotebook';fab.removeAttribute('aria-haspopup');fab.removeAttribute('aria-expanded');fab.dataset.panel='notebook';fab.dataset.tab='notebook';fab.setAttribute('aria-label','Notebook');fab.title='Notebook';fab.innerHTML=HazzardIcon('notebook');
const chapterHeader=document.createElement('header');chapterHeader.id='chapterHeader';
let nameFrame=0;
function trailButton(label){
  const button=document.createElement('button');
  button.type='button';button.id='nav'+label;button.className='quiet nav-trail-btn';
  button.innerHTML=HazzardIcon(label.toLowerCase()); // back, forward
  button.setAttribute('aria-label',label);button.title=label;
  button.disabled=button.hidden=true;
  return button;
}
const navBack=trailButton('Back');
function questionScreenOpen(){
  return !!document.querySelector('#readerViewport:not([hidden]):not([inert]) #mcqViewport.question-run:not([hidden])');
}
function parentDestination(route){
  const chapter=route.get('chapter'),tab=route.get('tab');
  if(route.has('panel')||route.has('find')){
    const parent=new URL(location.href);
    for(const key of ['panel','find'])parent.searchParams.delete(key);
    return parent.search||'?home=1';
  }
  if(tab==='flashcards'){
    const scope=route.get('scope');
    return /^(?:\d+|law)$/.test(scope)?'?chapter='+scope+'s':'?practice=1';
  }
  if(tab==='notebook')return '?home=1';
  if(readingChapterId(chapter)){
    return route.get('view')==='questions'&&questionScreenOpen()?'?chapter='+chapter:'?tab=chapters';
  }
  if(chapter==='drugs')return '?tab=chapters';
  if(chapter==='bank'&&route.has('weakTopic'))return '?stats=1#weak-spots';
  if(chapter==='bank'||chapter==='mock'||route.has('stats'))return '?practice=1';
  return '';
}
navBack.onclick=()=>{
  const route=new URLSearchParams(location.search);
  if(router.finishedSet()){router.leaveSet(parentDestination(route)||'?practice=1');return;}
  if(router.stepBackInsideSet())return;
  if(route.has('weakTopic')&&Number(route.get('weakStep')||1)===1){
    if(new URL(router.trail().previousURL||location.href).searchParams.has('stats'))router.back();
    else router.go('?stats=1#weak-spots',{replace:true});
    return;
  }
  if(router.canBack()||document.querySelector('#mcqViewport:is([data-timed-exam],[data-timed-paper]):not([hidden])')){router.back();return;}
  const parent=parentDestination(new URLSearchParams(location.search));
  if(parent)router.go(parent,{replace:true});
};
function syncTrailButtons(){
  // Back needs the router to restore the previous screen.
  const route=new URLSearchParams(location.search);
  const tabRoot=!route.has('panel')&&(route.has('home')||route.has('practice')||['chapters','settings'].includes(route.get('tab')));
  chapterHeader.toggleAttribute('data-tab-root',tabRoot||(!route.size&&!document.getElementById('desk').hidden));
  navBack.disabled=!router||chapterHeader.hasAttribute('data-tab-root')||(!router.canBack()&&!parentDestination(route));
  navBack.hidden=navBack.disabled;
}
addEventListener('hazzard-trail-change',syncTrailButtons);
const libraryHeader=document.createElement('div');libraryHeader.className='library-header';libraryHeader.hidden=true;
let libraryTitle=document.createElement('strong');libraryHeader.append(libraryTitle);
const flashHeader=document.createElement('div');flashHeader.className='flash-header';
flashHeader.innerHTML='<strong>Flashcards</strong>';
chapterHeader.innerHTML='<div class="chapter-heading" role="heading" aria-level="1"><span id="chapterHeaderTitle" tabindex="-1"></span></div><nav class="chapter-switch" aria-label="Chapter views"></nav><button class="quiet chapter-back" id="findToggle" aria-label="Find on this page" title="Find on this page" aria-expanded="false">'+HazzardIcon('search')+'</button>';
const skipLink=document.createElement('a');skipLink.id='skipToContent';skipLink.className='skip-link';skipLink.href='#copy';skipLink.textContent='Skip to reading text';
skipLink.onclick=e=>{e.preventDefault();const target=currentPrimaryScroller()||copy;if(target){if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');target.focus({preventScroll:true});}};
chapterHeader.prepend(skipLink,navBack,libraryHeader,flashHeader);
const readerConnection=document.createElement('div');readerConnection.id='readerConnection';readerConnection.hidden=true;readerConnection.setAttribute('role','status');
 chapterHeader.append(fab,readerConnection);document.body.prepend(chapterHeader);
function nameSearch(label){const button=$('#findToggle');button.setAttribute('aria-label',label);button.title=label;}
function syncLibraryHeader(){
  const page=currentView==='desk'?'home':currentView==='library'?'chapters':currentView==='reader'&&copy.dataset.chapterId==='drugs'&&!statisticsTitle?'drugs':'';
  const titleTag=page==='chapters'||page==='drugs'?'h1':'strong';
  if(libraryTitle.localName!==titleTag){const title=document.createElement(titleTag);libraryTitle.replaceWith(title);libraryTitle=title;}
  chapterHeader.dataset.library=page;libraryTitle.textContent=page==='home'?'Home':page==='chapters'?'Chapters':'Medicines';
  if(page)delete chapterHeader.dataset.questionSearch;
  libraryHeader.hidden=!page;$('#chapterSearch').hidden=page!=='chapters';
  if(page==='chapters')nameSearch('Search the reader');
  else if(page==='drugs')nameSearch('Search medicines');
}
const findBar=document.createElement('div');findBar.id='findBar';findBar.hidden=true;findBar.setAttribute('role','search');
findBar.innerHTML='<input id="findText" type="search" aria-label="Find on this page" placeholder="Find on this page"><button id="findClose" aria-label="Close find">✕</button><div class="find-actions"><span id="findCount" role="status" hidden></span><button id="findPrevious" aria-label="Previous match" hidden>↑</button><button id="findNext" aria-label="Next match" hidden>↓</button></div>';
$('#readerViewport').append(findBar);
const markBar=document.createElement('div');markBar.id='markBar';markBar.hidden=true;
markBar.prepend($('#highlightEditor'));
let scrollIntentUntil=0;
const undoToast=document.createElement('div');undoToast.id='markUndoToast';undoToast.hidden=true;
undoToast.innerHTML='<span class="sr-only" role="status"></span><button class="quiet" type="button" aria-label="Undo" title="Undo">'+HazzardIcon('undo')+'</button>';
chapterHeader.append(undoToast);
let undoAction,undoStays=false;
function clearMarkUndo(){undoAction=null;undoStays=false;undoToast.hidden=true;}
// Beside Done it waits as long as the strip does.
function expireMarkUndo(){if(undoToast.closest('#numberHint:not([hidden])'))undoStays=true;else clearMarkUndo();}
// Undo stands where the thumb is: beside Done in the strip above the tabs, otherwise just above the tabs, the menu or
// the question's own row. Cards, the Notebook and the lists keep it in the header.
function placeUndo(){
  if(undoToast.hidden)return;
  const strip=document.getElementById('numberHint'),reading=currentView==='reader'&&!panel.open&&!document.body.matches('.flashcards-open,.nav-page-open');
  const place=!reading?chapterHeader:strip&&!strip.hidden&&markBar.hidden?strip:document.body;
  if(undoToast.parentElement===place)return;
  if(undoStays){clearMarkUndo();return;}
  if(place===strip)strip.lastElementChild.before(undoToast);else place.append(undoToast);
}
function offerMarkUndo(action,message,kind){
  if(!action)return;
  // Start the Undo window after the flashcard decision closes.
  const decision=$('#keepFlashcards');
  if(decision.open){
    decision.addEventListener('close',()=>offerMarkUndo(action,message,kind),{once:true});
    return;
  }
  undoToast.dataset.undoFor=['card','entry','flag'].includes(kind)?kind:'mark';
  undoAction=action;undoStays=false;undoToast.hidden=false;undoToast.style.translate='';placeUndo();
  undoToast.querySelector('[role=status]').textContent=message;
  if(chapterHeader.contains(undoToast))setHeaderHidden(false);
  HazzardTransient.arm('#markUndoToast',expireMarkUndo,chapterHeader.contains(undoToast)?7000:3000);
}
HazzardControls.offerUndo=offerMarkUndo;
// Over the text it is gone as soon as he reads on: a touch or a turn of the wheel on the page puts it away.
for(const type of ['pointerdown','wheel'])document.addEventListener(type,event=>{
  if(undoToast.parentElement===document.body&&!undoToast.hidden&&markBar.hidden&&event.target.closest?.('#readerScroll,#mcqViewport'))clearMarkUndo();
},{capture:true,passive:true});
undoToast.querySelector('button').onclick=()=>{
  const action=undoAction;
  clearMarkUndo();
  try{action?.();if(readingTools?.activeMark)readingTools.closeMark();}
  catch(error){flash(HazzardHealth.plain(error,HazzardHealth.trouble.undo));}
};
document.addEventListener('keydown',e=>{
  if(undoAction&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&HazzardControls.letterKey(e)==='z'&&!e.target.closest('input,textarea,[contenteditable]:not([contenteditable="false"])')){
    e.preventDefault();undoToast.querySelector('button').click();
  }
});
const bottomSlot=$('#bottomSlot');
bottomSlot.append(appTabs);document.body.append(bottomSlot,markBar);
// The bars docked over or under the page lie outside its scrolling box: a finger that starts on one moves the page from here.
// Sections keeps its own swipe up, and a field or a menu that scrolls by itself keeps its own.
document.addEventListener('touchstart',event=>{
  const bar=event.target.closest?.('#markBar,#numberHint,#readerActions,#bottomSlot'),touch=event.touches[0];
  if(!bar||event.touches.length!==1||event.target.closest('#edgeSections,textarea,input,select'))return;
  for(let el=event.target;el!==bar.parentElement;el=el.parentElement)if(el.scrollHeight>el.clientHeight+2&&/auto|scroll/.test(getComputedStyle(el).overflowY))return;
  const page=currentPrimaryScroller(),end=new AbortController(),options={signal:end.signal,passive:true};
  let y=touch.clientY,at=event.timeStamp,speed=0,moving=false;
  bar.addEventListener('touchmove',move=>{
    const next=move.touches[0].clientY,step=y-next;
    if(!moving&&Math.abs(next-touch.clientY)<8)return;
    if(moving){page.scrollTop+=step;speed=.6*step/Math.max(1,move.timeStamp-at)+.4*speed;}
    moving=true;y=next;at=move.timeStamp;
  },options);
  for(const type of ['touchend','touchcancel'])bar.addEventListener(type,done=>{
    end.abort();if(!moving)return;
    const stop=new AbortController();
    // The finger moved the page: its end is no tap on the button under it.
    addEventListener('click',click=>{click.preventDefault();click.stopImmediatePropagation();},{capture:true,signal:stop.signal});
    setTimeout(()=>stop.abort(),80);
    if(done.timeStamp-at>60)return;
    let last=performance.now(),halt=false;
    addEventListener('touchstart',()=>{halt=true;},{once:true,capture:true,passive:true});
    requestAnimationFrame(function glide(now){
      if(halt||Math.abs(speed)<.03||!page.isConnected)return;
      expectUserScroll();page.scrollTop+=speed*(now-last);speed*=Math.exp((last-now)/325);last=now;requestAnimationFrame(glide);
    });
  },options);
},{passive:true});
{let lastTabsH=0;new ResizeObserver(()=>{const zoomFactor=parseFloat(getComputedStyle(document.documentElement).zoom)||1;const height=Math.round(bottomSlot.getBoundingClientRect().height/zoomFactor);if(height&&height!==lastTabsH){lastTabsH=height;document.documentElement.style.setProperty('--tabs-height',height+'px');}}).observe(bottomSlot,{box:'border-box'});}
const savedTick=document.createElement('div');savedTick.id='savedTick';savedTick.setAttribute('role','status');savedTick.hidden=true;document.body.append(savedTick);
function showSaved(){savedTick.textContent='✓ Saved';savedTick.hidden=false;HazzardTransient.arm('#savedTick',()=>savedTick.hidden=true)}
let contentsTargets=[];
const readerScroll=$('#readerScroll');
const readerActions=document.createElement('div');
readerActions.id='readerActions';readerScroll.after(readerActions);
const sizes=['small','medium','large'];
const markColours=HazzardStorage.colours;

let colour='yellow',erasing=false,size='small',anchor=null;
let closingHistory=false,queuedOpen=null,outsideStarted=false,currentView='reader',afterReturn=null;
let unitMap=new Map();
// Load reading metadata only for a reading page, once per document.
let readingPage=false;
const metadataRequests=new Map();
function readingJSON(path,options){
  if(!metadataRequests.has(path)){
    const request=routeFetch(path,options).then(r=>{if(!r.ok)throw Object.assign(Error(HazzardHealth.trouble.chapter),{network:true});return r.json();}).catch(error=>{metadataRequests.delete(path);throw error;});
    metadataRequests.set(path,request);
  }
  return metadataRequests.get(path);
}
async function chapterMarkUnits(id){
  if(!id||['bank','mock','home','drugs'].includes(id))return null;
  const chapter=manifestChapters.find(c=>String(c.number)===id);
  if(manifestLoaded&&!chapter)return null;
  if(manifestLoaded&&chapter&&!chapter.markUnits&&manifestData.markUnitFiles)return null;
  if(chapter?.markUnits){
    try{return await readingJSON(chapter.markUnits);}catch{/* Older cached editions carry the complete registry. */}
  }
  try{return (await readingJSON('data/mark-unit-registry.json'))[id];}
  catch{throw Error(HazzardHealth.trouble.chapterMarks);}
}
let retainedMarkIds=null;
let highlightStorageKey='stage-a-highlights-v1:home';
let highlightHistory=[],highlightLoadFailed=false,highlightSaveFailed=false,displaySaveFailed=false;
const noteFailures=new Map(); // Note drafts that cannot be applied for a reason other than a full phone.
if('scrollRestoration' in history)history.scrollRestoration='manual';
let readingTools;
function routeAnchor(url){
  try{return decodeURIComponent(url.hash.slice(1));}catch{return '';}
}
function loadReadingTools(){
  return readingTools || HazzardLoadScript("js/reader-reading.js").then(()=>readingTools ||= HazzardCreateReadingTools({
    $, $$, router, PLACE_KEY, BOOKMARK_KEY, searchText,
    searchBlocks, manifestChapters, manifestLoaded, chapterSource, routeAnchor, macroYield, harrisonLesson, questionScreenName,
    readingChapterId, baseChapterId, orderedChapters, chapterPlace, panel, syncLibraryHeader, findBar,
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
    READING_KEY, manualRead, refreshReadState, writeJSON, summaryChapters, summaryId, chapterHeader, currentPrimaryScroller, expectUserScroll, desktopPersistentBars,
    get launchParams(){return launchParams;},
    get requestedChapter(){return requestedChapter;}, set requestedChapter(value){requestedChapter=value;},
    get currentMode(){return currentMode;},
    get copy(){return copy;}, set copy(value){copy=value;},
    get chapterTitle(){return chapterTitle;}, set chapterTitle(value){chapterTitle=value;},
    get cid(){return cid;}, set cid(value){cid=value;},
    get scrollIntentUntil(){return scrollIntentUntil;}, set scrollIntentUntil(value){scrollIntentUntil=value;},
    get undoAction(){return undoAction;},
    get contentsTargets(){return contentsTargets;}, set contentsTargets(value){contentsTargets=value;},
    get colour(){return colour;}, set colour(value){colour=value;},
    get erasing(){return erasing;}, set erasing(value){erasing=value;},
    get currentView(){return currentView;},
    get unitMap(){return unitMap;}, set unitMap(value){unitMap=value;},
    get readingPage(){return readingPage;}, set readingPage(value){readingPage=value;},
    get retainedMarkIds(){return retainedMarkIds;}, set retainedMarkIds(value){retainedMarkIds=value;},
    get highlightStorageKey(){return highlightStorageKey;}, set highlightStorageKey(value){highlightStorageKey=value;},
    get highlightHistory(){return highlightHistory;}, set highlightHistory(value){highlightHistory=value;},
    get highlightLoadFailed(){return highlightLoadFailed;}, set highlightLoadFailed(value){highlightLoadFailed=value;},
    get highlightSaveFailed(){return highlightSaveFailed;}, set highlightSaveFailed(value){highlightSaveFailed=value;},
    get passages(){return passages;},
    get requestedFlashcardScope(){return requestedFlashcardScope;}, set requestedFlashcardScope(value){requestedFlashcardScope=value;},
    get lastReaderY(){return lastReaderY;}, set lastReaderY(value){lastReaderY=value;},
    get lastReadingAnchor(){return lastReadingAnchor;}, set lastReadingAnchor(value){lastReadingAnchor=value;},
    get lastChapterContext(){return lastChapterContext;}, set lastChapterContext(value){lastChapterContext=value;},
    get syncedHighlightRaw(){return syncedHighlightRaw;}, set syncedHighlightRaw(value){syncedHighlightRaw=value;},
    get notebook(){return notebook;},
    get landingUntil(){return landingUntil;}, set landingUntil(value){landingUntil=value;},
    get findMatches(){return findMatches;}, set findMatches(value){findMatches=value;},
    get findIndex(){return findIndex;}, set findIndex(value){findIndex=value;},
    get findTimer(){return findTimer;},
    get noteDrafts(){return noteDrafts;},
    get pendingNoteTimer(){return pendingNoteTimer;}, set pendingNoteTimer(value){pendingNoteTimer=value;},
    get media(){return media;},
    get readingPeak(){return readingPeak;}, set readingPeak(value){readingPeak=value;},
    get loadingRoute(){return loadingRoute;},
    get restoringDisclosures(){return restoringDisclosures;}, set restoringDisclosures(value){restoringDisclosures=value;},
    get landedScrollTop(){return landedScrollTop;}, set landedScrollTop(value){landedScrollTop=value;},
    get topBarHidden(){return topBarHidden;},
    get readerScrollExtent(){return readerScrollExtent;}, set readerScrollExtent(value){readerScrollExtent=value;},
    get chapterReader(){return chapterReader;},
    get companion(){return companion;},
    get mountedId(){return mountedId;}, set mountedId(value){mountedId=value;}
  }));
}
let passages;
function loadPassages(){
  return passages||Promise.all([loadReadingTools(),HazzardLoadScript('js/reader-passages.js')]).then(()=>passages ||= HazzardCreatePassages({
    REVISION_TEXT,disableTextDrag,paintFlashcardMarks:readingTools.paintFlashcardMarks,macroYield,
    get cid(){return cid;},
    get copy(){return copy;},
    get rangeMarks(){return readingTools.rangeMarks;}
  }));
}
let viewportFrame=0;
function viewport(){if(!viewportFrame)viewportFrame=requestAnimationFrame(()=>{viewportFrame=0;measureViewport();});}
function measureViewport(){
  const root=document.documentElement,zoomFactor=parseFloat(root.style.zoom)||1;
  const v=window.visualViewport,top=(v?.offsetTop||0)/zoomFactor,left=(v?.offsetLeft||0)/zoomFactor,height=(v?.height||innerHeight)/zoomFactor,width=(v?.width||innerWidth)/zoomFactor;
  const editing=/^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName);
  const keyboard=editing&&Math.max(innerHeight,root.clientHeight)/zoomFactor-height>120;
  document.body.classList.toggle('keyboard-open',keyboard);
  const gap=(keyboard||(v?.scale||1)>1.01)?Math.max(0,innerHeight/zoomFactor-top-height):0;
  for(const [name,value] of Object.entries({top,left,height,width,'bottom-gap':gap})){
    const property='--vv-'+name,pixels=value+'px';
    if(root.style.getPropertyValue(property)!==pixels)root.style.setProperty(property,pixels);
  }
}
let focusAfterPanelClose=null;
function setUnderlyingInert(value,modalSheet=false){
  for(const id of ['readerViewport','library','desk','readerSectionOutline','chapterCompanion']){const el=document.getElementById(id);if(el)el.inert=value;}
  chapterHeader.inert=modalSheet;
}
function hidePanel(){
  $('#readerDebug').open=false;panel.removeAttribute('aria-modal');setUnderlyingInert(false,false);
  document.body.classList.remove('nav-page-open');const cards=$('#flashcardView');if(cards)cards.hidden=true;document.body.classList.remove('flashcards-open');
  notebook?.close();
  if(panel.open)panel.close();
  for(const pane of panel.querySelectorAll(':scope > [data-pane]:not([hidden])'))pane.hidden=true;
  delete panel.dataset.currentPane;
  anchor?.setAttribute('aria-expanded','false');syncTabs();
  if(focusAfterPanelClose){
    const target=focusAfterPanelClose;focusAfterPanelClose=null;
    requestAnimationFrame(()=>{if(target?.isConnected&&!target.closest('[hidden],[inert]'))target.focus({preventScroll:true});});
  }
}
function closePanel(){
  if(closingHistory)return;
  if(router.canBack?.()){router.back();return;}
  const url=new URL(location.href);
  if(url.searchParams.get('panel')==='whatsNew'){router.go('?home=1');return;}
  if(url.searchParams.get('debug')==='1'||url.searchParams.get('panel')==='diagnostics'){
    router.go('?tab=settings');return;
  }
  if(url.searchParams.has('panel')||url.searchParams.has('find')){
    for(const key of ['panel','find'])url.searchParams.delete(key);
    router.go(url);return;
  }
  if(panel.open||document.body.classList.contains('flashcards-open'))router.go('?home=1');
  else{hidePanel();syncTabs();syncMarkingUI();updateStorageNotice()}
}
const settingsPage=$('[data-pane="tools"]');
const settingsParts=new Map([['exam-date',$('.settings-exam-date')]]);
// Backup is always open on the Settings page; ?tab=settings&panel=backup shows it alone.
const backupPart=$('[data-pane="backup"]'),settingsBackup=document.createElement('section');
settingsBackup.className='settings-appearance';settingsBackup.id='settingsBackup';settingsBackup.setAttribute('aria-labelledby','backupHeading');
settingsBackup.innerHTML='<h2 id="backupHeading">Backup</h2>';
backupPart.hidden=false;settingsBackup.append(backupPart);settingsPage.append(settingsBackup);
settingsParts.set('backup',settingsBackup);
$('#backupSentStatus').insertAdjacentHTML('afterend',HazzardTip('tipBackup','About backups','Your notebook is saved on this phone only. Save a copy of your highlights, places and practice progress. Restore a .txt or .json backup to add its saved items and keep your existing ones.'));
 // Exam links stay on and printed-book highlighting stays off.
document.documentElement.classList.add('hide-printed-marks');

const offlineGroup=document.createElement('section');offlineGroup.className='settings-appearance';offlineGroup.setAttribute('aria-labelledby','offlineHeading');
offlineGroup.innerHTML='<h2 id="offlineHeading">Offline'+HazzardTip('offlineNotebookNote','About the offline copy','The offline copy lets the reader open without a connection. Downloading it again replaces the reader\u2019s files only. Your notes and highlights are not affected.')+'</h2><p id="settingsOfflineStatus" class="meta" role="status">Preparing offline storage</p><div class="card-actions"><button type="button" id="settingsUpdate" hidden>'+HazzardIcon('redo')+'<span>Update</span></button><button type="button" id="downloadOffline" hidden></button><button type="button" id="redownloadOffline" hidden aria-describedby="offlineNotebookNote">'+HazzardIcon('redo')+'<span>Download again</span></button></div>';
const advanced=document.createElement('section');advanced.id='settingsAdvanced';advanced.className='settings-appearance';advanced.setAttribute('aria-labelledby','advancedHeading');
advanced.innerHTML='<h2 id="advancedHeading">Advanced</h2><a class="settings-row" href="?tab=settings&amp;panel=diagnostics">Diagnostics</a>';
advanced.append($('#keepOnPhone'),$('#storageProtectionHelp'));
settingsParts.set('diagnostics',$('#readerDebug'));
settingsPage.append(settingsPage.querySelector('.settings-exam-date'),settingsBackup,offlineGroup,advanced);
const appearanceGroup=document.createElement('section');appearanceGroup.className='settings-appearance';
for(const [selector,icon] of [['#themeLabel','sun'],['#fontLabel','page'],['.settings-controls .settings-label:first-child','text'],['#examDatePick','calendar']]){
  document.querySelector(selector)?.insertAdjacentHTML('afterbegin',HazzardIcon(icon)+' ');
}
 const displayHeading=document.createElement('h2');displayHeading.textContent='Text and theme';appearanceGroup.append(displayHeading,settingsPage.querySelector('.settings-controls'));settingsPage.prepend(appearanceGroup);
const sectionHeading=document.createElement('div');sectionHeading.className='nav-page-title';
const sectionTitle=document.createElement('h1');
sectionHeading.append(sectionTitle);libraryHeader.after(sectionHeading);
let requestedFlashcardScope;
function displayPane(name,snap=null){
  readingTools?.dismissMarkBar();setHeaderHidden(false);
  const section=settingsParts.get(name);
  if(section)name='tools';
  if(name==='flashcards'&&!$('#flashcardView'))return HazzardLoadScript('js/flashcards.js').then(()=>{
    HazzardFlashcards.install(viewport);
    return displayPane(name,snap);
  });
  const pane=$('[data-pane="'+name+'"]');if(!pane)return;
   if(name==='flashcards'){
    if(requestedFlashcardScope){HazzardFlashcards.requestScope(requestedFlashcardScope);requestedFlashcardScope=null;}
     delete chapterHeader.dataset.library;libraryHeader.hidden=true;
     flashHeader.querySelector('strong').textContent=new URL(location.href).searchParams.get('daily')==='1'?'Today':'Flashcards';
    if(panel.open)panel.close();setUnderlyingInert(true,false);document.body.classList.add('flashcards-open');
    pane.hidden=false;setHeaderHidden(false);syncTabs();
    const ready=snap?.flashcards&&HazzardFlashcards.restoreState?HazzardFlashcards.restoreState(snap.flashcards):HazzardFlashcards.show();
    return ready;
  }
  setPanelExpanded(Boolean(snap?.panelExpanded));
  const enteringNotebook=!panel.open||panel.dataset.currentPane!=='notebook';
  panel.dataset.currentPane=name;
  if(name==='backup')setPanelExpanded(true);
  for(const p of panel.querySelectorAll(':scope > [data-pane]'))p.hidden=p!==pane;
  $('#panelTitle').textContent=pane.dataset.title;
  if(pane.querySelector(':scope > .route-heading'))sectionHeading.setAttribute('aria-hidden','true');else sectionHeading.removeAttribute('aria-hidden');
  let paneReady=null;
  if(name==='syllabus'){
    const content=$('#syllabusContent');
    if($('#practiceSyllabus').hidden)content.textContent=HazzardHealth.trouble.syllabus;
    else if(!content.dataset.loaded){
      const syllabus=loadChapterText({file:'required_syllabus.md',textBytes:manifestData.syllabusBytes});
      paneReady=Promise.all([HazzardLoadScript('js/marked.min.js'),syllabus]).then(([,source])=>{
        const template=document.createElement('template');template.innerHTML=marked.parse(source);
        template.content.querySelector('h1')?.remove();
        for(const link of template.content.querySelectorAll('a'))link.replaceWith(...link.childNodes);
        for(const block of template.content.querySelectorAll('div[dir=rtl]'))HazzardChapterContent.isolateMixedText(block);
        content.replaceChildren(template.content);content.dataset.loaded='1';
      }).catch(()=>{content.textContent=HazzardHealth.trouble.syllabus;});
    }
  }
  if(name==='notebook'){
    syncBookmark();
    if(!snap){
      const saved=HazzardScreenResume.get('notebook');
      // A search left half an hour ago is over: he sees all his highlights, the new ones too.
      if(saved?.notebookQuery&&Date.now()-saved.at<30*60000)snap=saved;
    }
    if(snap&&typeof snap.notebookQuery==='string')$('#notebookSearch').value=snap.notebookQuery;
    else if(enteringNotebook)$('#notebookSearch').value='';
    if(enteringNotebook)for(const box of $$('#notebookChapterList details[data-notebook-chapter]'))box.open=false;
    paneReady=notebook.show(snap);
   }if(name==='practice'){refreshReview();refreshPracticeRows();}
  if(name==='cram')paneReady=scripts(['cram','law-cards','stats','changed-questions']).then(()=>{
    if(panel.open&&panel.dataset.currentPane==='cram')return HazzardCram.render(pane,snap?.cram||savedCramPlace());
  });
  const primary=name!=='contents';panel.dataset.primary=String(primary);
  panel.classList.toggle('list-sheet',!primary);
  const modalContents=!primary&&matchMedia('(max-width:1179px)').matches;
  if(primary){delete chapterHeader.dataset.library;libraryHeader.hidden=true;}
  panel.removeAttribute('role');
  if(modalContents)panel.setAttribute('aria-modal','true');else panel.removeAttribute('aria-modal');
  document.body.classList.toggle('nav-page-open',primary);setUnderlyingInert(primary||modalContents,modalContents);sectionTitle.textContent=pane.dataset.title;
  if(!panel.open){
    panel.show();
    if(name==='notebook'&&!notebookEmpty.hidden&&notebookEmpty.contains(document.activeElement)){
      notebookEmpty.tabIndex=-1;notebookEmpty.focus({preventScroll:true});
    }
  }
  if(!snap||snap.pane!==name)pane.scrollTop=0;
  if(name==='tools')paneReady=loadBackup().then(backup=>backup.showSettings(pane,section));
  if(snap&&snap.pane===name&&name!=='cram'&&name!=='notebook'){
    const saved=snap.surface||{scrollTop:snap.surfaceY,details:Object.fromEntries((snap.panelOpenDetails||[]).map(id=>[id,true]))};
    const restore=()=>{if(panel.open&&panel.dataset.currentPane===name&&!pane.hidden)HazzardScreenResume.restoreSurface(pane,saved);};
    if(paneReady)paneReady=Promise.resolve(paneReady).then(restore);
    else restore();
  }
  if(name==='contents')pane.querySelector('.reader-section-link.is-active,.reader-section-link')?.focus({preventScroll:true});
  return paneReady;
}
panel.addEventListener('keydown',event=>{
  if(event.key!=='Tab'||!panel.open||panel.getAttribute('aria-modal')!=='true')return;
  const focusables=[...panel.querySelectorAll('a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),summary,[tabindex]:not([tabindex="-1"])')].filter(el=>el.offsetParent!==null&&!el.closest('[hidden]'));
  if(!focusables.length)return;
  const first=focusables[0],last=focusables[focusables.length-1];
  if(event.shiftKey&&document.activeElement===first){event.preventDefault();last.focus();}
  else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first.focus();}
});
// The browser tab and the phone's app list show the screen's own name.
function setPageTitle(name){document.title=name+' — Hazzard Reader';}
// A question screen's name until its own view gives the exact one.
function questionScreenName(){
  const route=new URL(location.href).searchParams;
  if(cid==='mock')return route.get('simulation')==='1'?'Full past papers':'Create a test';
  return route.get('quick4')==='1'?'Quick 4':route.get('today')==='1'?'Today':route.has('concepts')||route.has('concept')?'Weak spots':'Questions';
}
let statisticsTitle=null;
function closeStatistics(){
  if(statisticsTitle){
    const title=$('#chapterHeaderTitle');title.textContent=statisticsTitle.text;title.title=statisticsTitle.title;title.disabled=statisticsTitle.disabled;
    if(statisticsTitle.panel)title.dataset.panel=statisticsTitle.panel;else title.removeAttribute('data-panel');
    title.setAttribute('aria-label',statisticsTitle.label);
    for(const [node,hidden]of statisticsTitle.controls)node.hidden=hidden;
    statisticsTitle=null;
  }
  document.body.classList.remove('statistics-open');window.HazzardStats?.close();$('#statsViewport')?.remove();
}
async function renderStatistics(pane=null,snap=null){
  await HazzardLoadScript('js/stats.js');
   const screen='Questions & progress';
   setPageTitle(screen);readingTools?.dismissMarkBar();readingTools?.stopNumbering();
  const title=$('#chapterHeaderTitle');
  statisticsTitle||={text:title.textContent,title:title.title,label:title.getAttribute('aria-label')||'',disabled:title.disabled,panel:title.dataset.panel,controls:[...document.querySelectorAll('#findToggle')].map(n=>[n,n.hidden])};
   title.textContent=title.title=screen;title.setAttribute('aria-label',screen);title.disabled=true;title.removeAttribute('data-panel');title.removeAttribute('aria-expanded');
  for(const [node]of statisticsTitle.controls)node.hidden=false;
  nameSearch('Search questions');
  document.body.classList.add('statistics-open');delete chapterHeader.dataset.questionSearch;delete chapterHeader.dataset.library;libraryHeader.hidden=true;setHeaderHidden(false);
  if(mcq)disposeQuestions();
  currentView='reader';
  for(const id of ['reader','desk','library'])$('#'+id).hidden=true;
  $('#readerViewport').hidden=false;
  findBar.hidden=true;document.body.classList.remove('finding');
  const ready=HazzardStats.open($('#readerViewport'),snap?.stats||null);if(pane){displayPane(pane,snap);setPageTitle(pane==='flashcards'?'Flashcards':sectionTitle.textContent);}syncTabs();viewport();return ready;
}
// The spot on screen when the reader is covered; Notebook's reading place and bookmark use it.
let liveNotebookPlace=null;
function renderScreen(state,snap=null){
  delete document.documentElement.dataset.initialHome;
  if(state?.hazzardPane==='notebook'&&currentView==='reader'&&!$('#reader').hidden&&readingPage&&!copy.dataset.notLoaded&&!mcq?.active)liveNotebookPlace=readingTools.currentPlace();
  scrollIntentUntil=0;
  if(state?.hazzardStats){hidePanel();return renderStatistics(state.hazzardPane,snap);}
  closeStatistics();
  const id=state?.hazzardView||'reader',changed=id!==currentView;
  if(state?.hazzardPane||id!=='reader')readingTools?.clearEraseMode();
  hidePanel();currentView=id;if(id==='library')chapterSearch.routeChapterSort();syncLibraryHeader();
  for(const v of ['reader','desk','library'])$('#'+v).hidden=v!==id;
  $('#readerViewport').hidden=id!=='reader';
  setHeaderHidden(false);
  findBar.hidden=!state?.hazzardFind;document.body.classList.toggle('finding',!findBar.hidden);$('#findToggle').setAttribute('aria-expanded',String(!findBar.hidden));
  if(findBar.hidden){CSS.highlights?.delete('page-find');CSS.highlights?.delete('page-find-current')}
  else{
    const saved=snap?.find||HazzardScreenResume.get(findResumeKey());
    $('#findText').value=saved?.query||'';
    updateFind(saved?.index);
    setHeaderHidden(false);
    if(CSS.highlights){CSS.highlights.set('page-find',new Highlight(...findMatches.map(m=>m.range)));if(findMatches[findIndex])CSS.highlights.set('page-find-current',new Highlight(findMatches[findIndex].range))}
  }
  let paneReady=state?.hazzardPane?displayPane(state.hazzardPane,snap):null;
  const chViewTitle=currentMode==='questions'&&!['bank','mock'].includes(cid)?chapterTitle+' · Questions':chapterTitle;
   const viewTitle=state?.hazzardPane==='flashcards'?flashHeader.textContent:state?.hazzardPane?sectionTitle.textContent:id==='desk'?'Home':id==='library'?'Chapters':['bank','mock'].includes(cid)?questionScreenName():chViewTitle;
  setPageTitle(viewTitle);
  if(!state?.hazzardPane&&id==='desk')refreshResume();
  if(!state?.hazzardPane&&id==='library'){
    const sortPromise=chapterSearch.sortChapterRows();
    const marksPromise=refreshLibraryMarks();
    const saved=chapterSearch.savedLibrary(snap);
    if(saved){
      paneReady=Promise.all([sortPromise,restoreLibrarySnapshot(saved,marksPromise)]);
    }else{
      chapterSearch.setLibrarySearch({});
      if($('#chapterSearch').value||$('#library').hasAttribute('data-searching')){$('#chapterSearch').value='';chapterSearch.searchChapters();}
      sortPromise.then(()=>syncLibraryCurrentChapter());
    }
  }
  if(changed){
    if(id==='reader'&&!readerScroll.hasAttribute('data-pending-layout'))scrollReadingTo(lastReaderY);
    if(id!=='library')window.scrollTo(0,snap?.windowY??state?.hazzardWindowY??0);
  }
  syncTabs();
  if(changed&&id!=='reader')syncHeaderHeight();
  syncMarkingUI();updateStorageNotice();viewport();return paneReady;
}
function navigateUI(id,pane=null,find=false,replace=false,extraState={}){
  if(closingHistory)return;
  if(!replace&&panel.open&&panel.dataset.currentPane==='contents'&&pane!=='contents')replace=true;
  // Opening a Home URL does not mean the chapter underneath it was read.
  if(panel.open&&panel.dataset.currentPane==='cram')rememberCramPlace();
  if(currentView==='reader'&&!(replace&&id==='desk'&&new URL(location.href).searchParams.get('home')==='1')){mcq?.remember();rememberPlace();lastReaderY=readerScroll.scrollTop}
  const snapshot=captureRouteSnapshot();
  rememberTabVisit(snapshot);
  const previous={...history.state,hazzardSurfaceY:snapshot.surfaceY,hazzardReadingAnchor:snapshot.readingAnchor||history.state?.hazzardReadingAnchor,hazzardView:currentView,hazzardReaderY:lastReaderY,hazzardWindowY:snapshot.windowY};
  const next={...previous,...extraState,hazzardPreviousURL:replace?previous.hazzardPreviousURL:location.href,hazzardPreviousMock:previous.hazzardPreviousMock,hazzardView:id,hazzardPane:pane,hazzardFind:find,hazzardReaderY:lastReaderY,hazzardDepth:(previous.hazzardDepth||0)+(replace?0:1)};
  next.hazzardStats=!!previous.hazzardStats&&id==='reader'&&!!pane;
  const url=new URL(location.href);url.searchParams.delete('debug');if(next.hazzardStats)url.searchParams.set('stats','1');else url.searchParams.delete('stats');
  const tab=pane==='tools'?'settings':['notebook','flashcards'].includes(pane)?pane:id==='library'&&!pane?'chapters':null;
  if(tab){url.search='';url.hash='';url.searchParams.set('tab',tab);}
  else if(pane==='practice'){
    url.search='';url.hash='';url.searchParams.set('practice','1');
  }else{
    url.searchParams.delete('practice');url.searchParams.delete('tab');
    if(id==='desk')url.searchParams.set('home','1');else {url.searchParams.delete('home');if(readingPage){url.searchParams.set('chapter',cid);if(currentMode==='questions')url.searchParams.set('view','questions');else url.searchParams.delete('view');}}
  }
  url.searchParams.delete('panel');url.searchParams.delete('find');
  if(pane&&!['tools','practice','notebook','flashcards'].includes(pane))url.searchParams.set('panel',pane);
  if(find)url.searchParams.set('find','1');
  const committed=router.commitUI(url,next,replace,snapshot);
  if(id!=='reader'){readingTools?.dismissMarkBar();readingTools?.stopNumbering();}
  renderScreen(committed,committed?.hazzardSnapshot||null);
}
function openPanel(name,trigger){
  if(name==='backup')HazzardStorage.requestPersistence();
  if(name==='contents'&&(['bank','mock','drugs'].includes(cid)||$('#statsViewport')))return;
  if(closingHistory){queuedOpen={name,trigger};return}
  if(name==='contents'&&currentView!=='reader'){returnReading(()=>openPanel(name,trigger));return}
  if(panel.open&&panel.dataset.currentPane===name){if(panel.dataset.primary==='true')return;closePanel();return}
  if(name==='contents')HazzardSections.capture();
  anchor=trigger||document.activeElement;
  const child=panel.open&&name==='backup'&&panel.dataset.currentPane==='notebook';
  navigateUI(currentView,name,false,panel.open&&!child&&!['practice','tools','notebook','flashcards'].includes(name));
}
function returnReading(action){
  if(closingHistory){afterReturn=action||afterReturn;return;}
  if(panel.open&&panel.dataset.primary!=='true'&&history.state?.hazzardDepth){
    afterReturn=action||null;closingHistory=true;history.back();return;
  }
  navigateUI('reader',null,false,true);action?.();
}
function setPanelExpanded(expanded){
  panel.dataset.expanded=String(expanded);
  $('#panelExpand').setAttribute('aria-expanded',String(expanded));
  $('#panelExpand').setAttribute('aria-label',expanded?'Collapse panel':'Expand panel');
  $('#panelExpand').title=expanded?'Collapse panel':'Expand panel';
}
$('#panelExpand').onclick=()=>{setPanelExpanded(panel.dataset.expanded!=='true');viewport()};
new ResizeObserver(viewport).observe(panel);

document.addEventListener('contextmenu',event=>{if(event.target.closest?.('#copy,.mcq-explanation')&&window.isReaderControl&&matchMedia('(pointer:coarse)').matches&&!isReaderControl(event.target))event.preventDefault();},true);
// A dismissing tap is consumed: it must never also mark the text underneath.
document.addEventListener('pointerdown',e=>{outsideStarted=panel.open&&!panel.contains(e.target)},true);
document.addEventListener('click',e=>{if(panel.open&&panel.dataset.primary!=='true'&&!panel.contains(e.target)&&!e.target.closest('#appTabs,#chapterHeader,#findBar,#markBar')&&(outsideStarted||e.detail===0)){outsideStarted=false;e.preventDefault();e.stopImmediatePropagation();closePanel()}},true);
let lastReaderY=0;
function colourLabel(value){return value==='green'?'Red underline':value[0].toUpperCase()+value.slice(1)}
// Record a character in the first visible text line, including its screen offset.
let lastReadingAnchor=null,anchorFrame=0,anchorWidth=innerWidth,resizeGuardUntil=0,readerHasScrolled=false;
function readingTopEdge(){
  const v=readerScroll.getBoundingClientRect();
  const hdrBottom=!chapterHeader.classList.contains('is-collapsed')?Math.max(chapterHeader.getBoundingClientRect().bottom,(window.visualViewport?.offsetTop||0)+chapterHeader.offsetHeight):0;
  // The offline line sits below the header and travels with it.
  const edge=hdrBottom&&!readerConnection.hidden?hdrBottom+readerConnection.offsetHeight:hdrBottom;
  return Math.max(0,v.top,edge,!findBar.hidden?findBar.getBoundingClientRect().bottom:0);
}
function visibleReadingAnchor(){
  if($('#reader').hidden||readerScroll.inert||!readerHasScrolled||readerScroll.scrollTop<1||document.querySelector('dialog:modal'))return null;
  const area=copy.getBoundingClientRect(),scrollBox=readerScroll.getBoundingClientRect();
  const edge=readingTopEdge(),top=edge+2,limit=Math.min(scrollBox.bottom,top+120);
  for(let y=top;y<limit;y+=8){
    for(const x of [area.left+4,area.left+24,area.left+area.width/2]){
      const el=document.elementFromPoint(x,y);
      if(!el?.closest('#copy [data-unit]')||el.closest('[data-reader-metadata]'))continue;
      const caret=document.caretPositionFromPoint?.(x,y),fallback=!caret&&document.caretRangeFromPoint?.(x,y);
      const node=caret?.offsetNode||fallback?.startContainer;
      if(node?.nodeType!==Node.TEXT_NODE||!node.length||!el.contains(node)||!HazzardChapterContent.isProseNode(node))continue;
      const at=Math.min(caret?.offset??fallback.startOffset,node.length-1),range=document.createRange();
      range.setStart(node,at);range.setEnd(node,at+1);
      const rTop=range.getBoundingClientRect().top;
      return {range,top:rTop,offset:rTop-edge};
    }
  }
  const hit=document.elementFromPoint(area.left+area.width/2,Math.min(scrollBox.bottom-4,top+16))?.closest('#copy figure,#copy .table-wrap,#copy [data-unit],#copy > *');
  if(hit&&!hit.closest('[data-reader-metadata]')){
    const box=hit.getBoundingClientRect();
    if(box.height>0)return {block:hit,top:box.top,ratio:(edge-box.top)/box.height};
  }
  return null;
}
function holdReadingAnchor(anchor){
  if(!anchor)return;
  resizeGuardUntil=performance.now()+260;
  function restore(){
    if(readerScroll.inert)return;
    let delta=0;
    if(anchor.block){
      if(!anchor.block.isConnected)return;
      const box=anchor.block.getBoundingClientRect();
      delta=box.top-(readingTopEdge()-anchor.ratio*box.height);
    }else{
      if(!anchor.range?.startContainer.isConnected)return;
      const targetTop=anchor.offset!==undefined?readingTopEdge()+anchor.offset:anchor.top;
      delta=anchor.range.getBoundingClientRect().top-targetTop;
    }
    if(Math.abs(delta)>.5)readerScroll.scrollTop+=delta;
    lastReadingAnchor=anchor;
  }
  restore();cancelAnimationFrame(anchorFrame);
  anchorFrame=requestAnimationFrame(()=>{syncHeaderHeight();restore();anchorFrame=requestAnimationFrame(()=>{restore();anchorFrame=0;});});
}
function rememberAnchor(){
  if(loadingRoute||!userScrolled)return;
  if(!anchorFrame&&anchorWidth===innerWidth&&performance.now()>=resizeGuardUntil&&!document.querySelector('dialog:modal')){
    if(readerScroll.scrollTop<1)lastReadingAnchor=null;
    else lastReadingAnchor=visibleReadingAnchor()||lastReadingAnchor;
  }
}
addEventListener('resize',()=>{
  if(anchorWidth!==innerWidth){anchorWidth=innerWidth;resizeGuardUntil=performance.now()+260;viewport();syncHeaderHeight();holdReadingAnchor(lastReadingAnchor||(readerScroll.scrollTop>=1?visibleReadingAnchor():null));}
});
function preserveLayout(change){
  const anchor=visibleReadingAnchor()||lastReadingAnchor;
  change();holdReadingAnchor(anchor);
}
function applyDisplay(){
  preserveLayout(updateDisplay);
}
function updateDisplay(){
  document.documentElement.dataset.textSize=size;
  document.documentElement.dataset.font=fontChoice;
  for(const b of $$('#fontChoices [data-font]'))b.setAttribute('aria-pressed',String(b.dataset.font===fontChoice));
  for(const b of $$('[data-size]'))b.setAttribute('aria-pressed',String(b.dataset.size===size));
  for(const b of $$('[data-theme-choice]'))b.setAttribute('aria-pressed',String(b.dataset.themeChoice===HazzardTheme.choice));
  syncMarkingUI();
  viewport();
}
let fontChoice='noto',guideOpened=false;
 function saveDisplay(){try{const raw=localStorage.getItem('stage-a-display-v4');if(raw!==null){try{HazzardStorage.validate('stage-a-display-v4',JSON.parse(raw))}catch{HazzardStorage.preserveUnreadable('stage-a-display-v4',raw)}}let old=null;try{old=JSON.parse(raw||'null');}catch{old=null;}const keep=k=>old&&typeof old==='object'&&Object.hasOwn(old,k)?{[k]:old[k]}:{};HazzardStorage.setItem('stage-a-display-v4',JSON.stringify({size,colour,theme:HazzardTheme.choice,...(fontChoice==='inter'||old?.font?{font:fontChoice}:{}),...keep('showPrintedMarks'),...keep('showExamLinks'),...(guideOpened?{guideOpened:true}:keep('guideOpened')),...keep('highlightHintSeen')}));displaySaveFailed=false}catch{displaySaveFailed=true}updateStorageNotice()}
 function readDisplay(){try{const p=JSON.parse(localStorage.getItem('stage-a-display-v4')||'null');if(p){if(sizes.includes(p.size))size=p.size;if(markColours.includes(p.colour))colour=p.colour;}fontChoice=p?.font==='inter'?'inter':'noto';HazzardTheme.select(p?.theme)}catch{}}
readDisplay();
addEventListener('storage',event=>{if(event.key===null||event.key==='stage-a-display-v4'){readDisplay();applyDisplay();}});
document.addEventListener('focusin',viewport);document.addEventListener('focusout',()=>setTimeout(viewport,0));
applyDisplay();window.visualViewport?.addEventListener('resize',viewport);window.visualViewport?.addEventListener('scroll',viewport);window.addEventListener('resize',viewport);
// The address behind a button that goes somewhere: Ctrl+click and the middle button open it in a new tab.
function buttonHref(btn){
  if(btn.dataset.tab)return tabRoots[btn.dataset.tab]||'';
  if(btn.dataset.jump&&readingPage&&cid&&btn.dataset.jump!=='copy')return '?chapter='+encodeURIComponent(cid)+'#'+encodeURIComponent(btn.dataset.jump);
  return '';
}
document.addEventListener('click',e=>{
  const plainClick=!e.defaultPrevented&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey;
  const simulationLink=e.target.closest('a[href*="simulation=1"]:not([href*="&result="])');
  if(plainClick&&simulationLink&&cid==='mock'&&new URL(location.href).searchParams.get('simulation')==='1'&&new URL(simulationLink.href).search===location.search){e.preventDefault();returnReading(()=>mcq?.show());return;}
  const b=e.target.closest('button');if(!b)return;
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey){
    const dest=buttonHref(b);
    if(dest){e.preventDefault();e.stopImmediatePropagation();window.open(new URL(dest,location.href).href,'_blank','noopener');return;}
  }
  if(b.dataset.tab){handleTab(b);return}
  if(b.dataset.panel)openPanel(b.dataset.panel,b);
  else if(b.dataset.jump){
    const jumpId=b.dataset.jump;
    if(readingPage&&cid&&jumpId!=='copy'){
      const nextHref=new URL('?chapter='+encodeURIComponent(cid)+'#'+encodeURIComponent(jumpId),location.href).href;
      if(nextHref===location.href){if(!HazzardSections.jump(jumpId))revealReading(document.getElementById(jumpId));}
      else router.go(nextHref);
    }else{
      returnReading(()=>{if(!HazzardSections.jump(jumpId))revealReading(document.getElementById(jumpId))});
    }
  }
  else if(b.dataset.size&&b.dataset.size!==size){size=b.dataset.size;applyDisplay();saveDisplay()}
  else if(b.dataset.font){fontChoice=b.dataset.font;applyDisplay();saveDisplay()}
  else if(b.dataset.themeChoice){HazzardTheme.select(b.dataset.themeChoice);applyDisplay();saveDisplay()}
  else if(b.dataset.colour){colour=b.dataset.colour;applyDisplay();saveDisplay()}
});
// A file picker closed without a file sends its own cancel up through the panel.
panel.addEventListener('cancel',e=>{if(e.target!==panel)return;e.preventDefault();closePanel();});
panel.addEventListener('click',e=>{if(e.target!==panel)return;const box=panel.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)closePanel();});
$('#closePanel').onclick=()=>{
  if(panel.open&&panel.dataset.primary!=='true')focusAfterPanelClose=(panel.dataset.currentPane==='contents'?$('#chapterHeaderTitle'):anchor)||$('#chapterHeaderTitle');
  closePanel();
};
// Chrome would start its own middle-button scrolling here and never report the click.
document.addEventListener('mousedown',e=>{
  const b=e.button===1&&e.target.closest?.('button');
  if(b&&buttonHref(b))e.preventDefault();
});
document.addEventListener('auxclick',e=>{
  if(e.button!==1||e.defaultPrevented)return;
  const b=e.target.closest('button');if(!b)return;
  const dest=buttonHref(b);
  if(dest){e.preventDefault();window.open(new URL(dest,location.href).href,'_blank','noopener');}
});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&HazzardControls.letterKey(e)==='f'){
    if(!document.querySelector('dialog[open]:not(#panel)')&&!panel.open&&!document.querySelector('#mcqViewport[data-timed-exam]')){
      if(currentView==='library'||currentView==='reader'&&cid==='drugs'){e.preventDefault();openFind();return;}
      if(currentView==='reader'){
        if(mcq?.active){e.preventDefault();setHeaderHidden(false);mcq.search();return;}
        if(readingPage){
          e.preventDefault();
          if(findBar.hidden)openFind();
          else{$('#findText').focus({preventScroll:true});$('#findText').select();}
          return;
        }
      }
    }
  }
  if(e.key==='Escape'){
    if(document.querySelector('dialog[open]:not(#panel),#abbrTip:not([hidden])'))return;
    if(panel.open){
      const pUrl=new URL(location.href),subPane=['whatsNew','diagnostics','backup','cram'].includes(pUrl.searchParams.get('panel')||'')||pUrl.searchParams.get('debug')==='1';
      if(panel.dataset.primary!=='true'||subPane){
        e.preventDefault();
        if(panel.dataset.primary!=='true')focusAfterPanelClose=(panel.dataset.currentPane==='contents'?$('#chapterHeaderTitle'):anchor)||$('#chapterHeaderTitle');
        closePanel();
      }
    }else if(!findBar.hidden){e.preventDefault();closeFind();}
    else if(!markBar.hidden){e.preventDefault();readingTools?.dismissMarkBar(true);}
    else if(erasing){e.preventDefault();readingTools?.clearEraseMode();}
    return;
  }
  if(!e.defaultPrevented&&!e.altKey&&!e.ctrlKey&&!e.metaKey&&!document.querySelector('dialog[open]:not(#panel)')&&['PageDown','PageUp','ArrowDown','ArrowUp','Home','End',' '].includes(e.key)){
    const t=e.target;
    if(t&&t!==document.body&&t!==document.documentElement&&t.closest?.('input,textarea,select,button,a[href],summary,[contenteditable]:not([contenteditable="false"]),[role="button"],[tabindex]:not([tabindex="-1"])'))return;
    const scroller=currentPrimaryScroller();
    if(!scroller||scroller===document.scrollingElement||scroller.scrollHeight<=scroller.clientHeight+1)return;
    if(e.key===' '&&document.body.classList.contains('flashcards-open'))return;
    const step=Math.max(120,Math.round(scroller.clientHeight*0.86)),line=48;
    const dy=e.key==='PageDown'||(e.key===' '&&!e.shiftKey)?step:e.key==='PageUp'||(e.key===' '&&e.shiftKey)?-step:e.key==='ArrowDown'?line:e.key==='ArrowUp'?-line:e.key==='Home'?-scroller.scrollHeight:scroller.scrollHeight;
    e.preventDefault();
    scroller.scrollBy({top:dy,behavior:'instant'});
  }
});
// The selected long-press gesture owns the entire interaction, from press to release.
const readingText='#copy,.mcq-explanation,[data-mark-prompt] :is(.mcq-stem,.mcq-option .mcq-mixed)';
document.addEventListener('dragstart',e=>{if(e.target.closest?.(readingText)&&window.isReaderControl&&!isReaderControl(e.target))e.preventDefault();},true);
document.addEventListener('selectstart',e=>{if(e.target.closest?.(readingText)&&window.isReaderControl&&!isReaderControl(e.target))e.preventDefault();},true);

document.addEventListener('pointerdown',e=>{
  const root=e.target.closest?.(readingText);if(!root)return;
  // Annotations and question links can be rendered again after the chapter opens.
  for(let el=e.target;el&&root.contains(el);el=el.parentElement){
    if((el===root||el.matches('span,a'))&&el.draggable)el.draggable=false;
  }
},true);
function disableTextDrag(root){root.draggable=false;for(const link of root.querySelectorAll('a'))if(HazzardChapterContent.isProseNode(link))link.draggable=false;}
addEventListener('hazzard-answer-highlights-ready',()=>{syncMarkingUI();});
addEventListener('hazzard-answer-highlight-tap',()=>syncMarkingUI());
addEventListener('hazzard-answer-highlight-error',e=>flash(e.detail));
function syncMarkingUI(){
  const underline=!erasing&&colour==='green';document.documentElement.dataset.markStyle=erasing?'erase':underline?'underline':'fill';
  document.documentElement.style.setProperty('--current-mark',erasing||underline?'transparent':'var(--hl-'+colour+')');
  markBar.hidden=panel.open||currentView!=='reader'||$('#highlightEditor').hidden;
  if(markBar.hidden&&markBar._watcher){markBar._watcher.destroy();markBar._watcher=null;}
  document.body.classList.toggle('mark-bar-open',!markBar.hidden);placeUndo();
}
// Opening Questions directly mounts a chapter shell without the reading text.
function chapterScreen(){
  return currentView==='reader'&&(readingPage||!!copy.dataset.questionShell)&&!$('#statsViewport');
}
function syncTabs(){
  followChapterName();
  const pane=document.body.classList.contains('flashcards-open')?'flashcards':panel.open?panel.dataset.currentPane:null;
  const active=activeTab();
  syncTrailButtons();
  const modes=chapterHeader.querySelector('.chapter-switch');
  const chapterView=chapterScreen()&&modes.childElementCount>0;
  modes.hidden=!chapterView||!!pane&&pane!=='contents';
  const questionSearch=$('#mcqViewport.is-directory [data-chapter-question-search]');
  if(questionSearch)$('#findToggle').setAttribute('aria-expanded',String(!questionSearch.hidden));
  chapterHeader.classList.toggle('study-header',chapterView);
  const utility=!pane&&!chapterView&&currentView==='reader'&&(cid==='bank'||cid==='mock'||!!$('#statsViewport'));
  chapterHeader.toggleAttribute('data-utility-header',utility);
   const sectionMode=readingPage&&currentView==='reader'&&!$('#statsViewport')&&currentMode!=='questions'&&!mcq?.active&&!pane&&findBar.hidden;
  document.body.classList.toggle('reader-section-mode',sectionMode);
  if(sectionMode)HazzardSections.refresh();
  for(const b of appTabs.querySelectorAll('[data-tab]')){if(b.dataset.tab===active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');if(b.dataset.panel)b.setAttribute('aria-expanded',String(b.dataset.tab===active&&!!pane))}
  fab.hidden=active==='notebook';
  for(const button of chapterHeader.querySelectorAll('[data-panel="contents"]'))button.setAttribute('aria-expanded',String(pane==='contents'));
}
// Each tab resumes its own destination. A second tap goes to its root.
const tabRoots={home:'?home=1',chapters:'?tab=chapters',drugs:'?chapter=drugs',notebook:'?tab=notebook',practice:'?practice=1',tools:'?tab=settings'};
let lastChapterContext=initialLast?baseChapterId(initialLast):'';
function syncLibraryCurrentChapter(){
  const target=readingPage&&cid?baseChapterId(cid):(lastChapterContext||baseChapterId(readJSON(PLACE_KEY,{}).last?.chapter||''));
  for(const row of $$('#chapterRows [data-chapter-row]')){
    const match=Boolean(target)&&(row.dataset.chapterRow===target||row.dataset.readingChapter===target);
    row.toggleAttribute('data-current-chapter',match);
    if(match){
      row.setAttribute('aria-current','location');
      const group=row.closest('#offSyllabusGroup > details');
      if(group&&!row.hidden)group.open=true;
    }else row.removeAttribute('aria-current');
  }
}
async function restoreLibrarySnapshot(libSnap,marksPromise){
  syncLibraryCurrentChapter();
  const href=location.href;
  chapterSearch.setLibrarySearch(libSnap);
  $('#chapterSearch').value=libSnap.query||'';
  const search=chapterSearch.searchChapters(libSnap.groups);
  if(Number.isFinite(libSnap.listY))chapterSearch.listY=libSnap.listY;
  await search;
  if(libSnap.askedOpen?.length||chapterSearch.sort!=='number')await marksPromise;
  if(currentView!=='library'||location.href!==href)return;
  for(const chId of libSnap.askedOpen||[]){
    $('#chapterRows [data-chapter-row="'+CSS.escape(chId)+'"] .exam-count-toggle[aria-expanded="false"]')?.click();
  }
  if(Number.isFinite(libSnap.windowY)){
    setHeaderHidden(Boolean(libSnap.topBarHidden));
    window.scrollTo(0,libSnap.windowY);
    scrollPositions.set(document.scrollingElement,{y:window.scrollY,from:window.scrollY});
  }
}
function activeTab(){
  const pane=document.body.classList.contains('flashcards-open')?'flashcards':panel.open?panel.dataset.currentPane:null;
  if((!pane||pane==='contents')&&currentView==='reader'&&['articles','drugs'].includes(cid)){
    const via=new URLSearchParams(location.search).get('via');
    if(['home','practice','chapters','tools'].includes(via))return via;
  }
  return pane&&pane!=='contents'?(['practice','syllabus','flashcards'].includes(pane)?'practice':['notebook','backup'].includes(pane)?'notebook':['whatsNew','cram'].includes(pane)?'home':pane==='tools'?'tools':'reading'):$('#statsViewport')?'practice':cid==='drugs'&&currentView==='reader'?'practice':currentView==='library'?'chapters':currentView==='desk'?'home':['mock','bank'].includes(cid)?'practice':chapterScreen()?'chapters':'home';
}
function tabVisitKey(){
  if(!panel.open&&!document.body.classList.contains('flashcards-open')&&currentView==='reader'&&cid==='drugs'&&activeTab()!=='practice')return 'drugs';
  return activeTab();
}
function tabSurface(){
  if($('#statsViewport'))return $('#statsViewport');
  const results=$('.question-search:not([hidden]) .question-search-results');if(results)return results;
  if(document.body.classList.contains('flashcards-open'))return $('#flashcardView');
  if(panel.open)return panel.querySelector('[data-pane="'+panel.dataset.currentPane+'"]');
  if(currentView==='reader')return mcq?.active?$('#mcqViewport'):readerScroll;
  return null;
}
function readingReturnAnchor(){
  if(!readingPage||currentView!=='reader'||mcq?.active||panel.open||findBar.hidden===false||$('#statsViewport'))return null;
  const anchor=visibleReadingAnchor();if(!anchor?.range)return null;
  const node=anchor.range.startContainer,part=node.parentElement.closest('[data-unit]');if(!part)return null;
  const probe=document.createRange();probe.selectNodeContents(part);probe.setEnd(node,anchor.range.startOffset);
  const offset=probe.toString().length,unit=part.dataset.unit,parts=unitMap.get(unit)?.parts||[part];
  return {chapter:cid,unit,part:parts.indexOf(part),offset,text:part.textContent.slice(Math.max(0,offset-16),offset+16),
    y:anchor.top-readingTopEdge()};
}
// A restored scroll position is the starting point for the next gesture.
// It must not hide the header or save a new place by itself.
function markReadingLanding(){
  landingUntil=performance.now()+500;
  landedScrollTop=readerScroll.scrollTop;
  readerHasScrolled=landedScrollTop>0;
  scrollPositions.set(readerScroll,{y:landedScrollTop,from:landedScrollTop});
}
 function restoreReadingReturn(saved){
   if(!saved||saved.chapter!==cid||!Number.isSafeInteger(saved.offset)||saved.offset<0||!Number.isFinite(saved.y)||readerScroll.inert||mcq?.active||panel.open)return false;
   const parts=unitMap.get(saved.unit)?.parts||[],part=parts[saved.part]||parts[0];
  if(!part?.isConnected||part.textContent.slice(Math.max(0,saved.offset-16),saved.offset+16)!==saved.text)return false;
   window.HazzardTables?.revealRow(part);
   const fold=part.closest('details.reading-guide');
   if(fold&&!HazzardRevisionFocus.hides(fold))readingTools.setReadingFold(fold,true);
   if(!part.getClientRects().length)return false;
  const walk=document.createTreeWalker(part,NodeFilter.SHOW_TEXT);let offset=saved.offset,node;
  while((node=walk.nextNode())){
    if(offset>=node.length){offset-=node.length;continue;}
    if(!HazzardChapterContent.isProseNode(node))return false;
    const range=document.createRange();range.setStart(node,offset);range.setEnd(node,offset+1);
     const top=readingTopEdge()+saved.y;
     const delta=range.getBoundingClientRect().top-top;
     const wanted=readerScroll.scrollTop+delta;
     if(Math.abs(delta)>.5)readerScroll.scrollTop=wanted;
     window.HazzardDebug?.expectScroll(readerScroll,wanted,'reading line');
     lastReadingAnchor={range,top,offset:saved.y};
     markReadingLanding();
    return true;
  }
  return false;
}
function captureRouteSnapshot(explicitUrl){
  const paneName=document.body.classList.contains('flashcards-open')?'flashcards':panel.open?panel.dataset.currentPane:null;
  const surface=tabSurface();
  const pane=panel.open?panel.querySelector(':scope > [data-pane]:not([hidden])'):null;
  return {
    url:explicitUrl||location.href,
    view:currentView,
    cid,
    mode:currentMode,
    windowY:window.scrollY,
    capturedAt:Date.now(),readerY:$('#reader').hidden?0:readerScroll.scrollTop,
    width:readerScroll.clientWidth,
    summaryMode:readingPage?copy.dataset.summaryMode:null,
    topBarHidden,
    readingAnchor:readingReturnAnchor(),
    ...(placeCapablePage()?readingTools.captureReadingDisclosures(copy):{openDetails:[],closedDetails:[]}),
    surfaceY:surface?.scrollTop||0,
    pane:paneName,
    panelExpanded:panel.open&&panel.dataset.expanded==='true',
    surface:HazzardScreenResume.captureSurface(pane),
    notebookQuery:$('#notebookSearch')?.value||'',
    notebookFilters:notebook?.filters(),
    notebookRow:history.state?.notebookRow||null,
    library:currentView==='library'&&!paneName?{
      query:$('#chapterSearch').value,...chapterSearch.options,topBarHidden,listY:chapterSearch.listY,
      groups:chapterSearch.libraryGroups(),
      askedOpen:$$('#chapterRows [data-chapter-row]').filter(r=>r.querySelector('.exam-count-toggle[aria-expanded="true"]')).map(r=>r.dataset.chapterRow),
      windowY:window.scrollY
    }:null,
    stats:$('#statsViewport')?window.HazzardStats?.captureState?.():null,
    cram:paneName==='cram'?{
      scrollTop:$('[data-pane="cram"]')?.scrollTop||0,
      openChapters:[...document.querySelectorAll('#cramBody details[data-cram-chapter][open]')].map(d=>d.dataset.cramChapter),
      open:captureCramOpenDisclosures()
    }:null,
    flashcards:paneName==='flashcards'?HazzardFlashcards.getState?.():null,
    mcq:mcq?.active?{...mcq.tabView?.(),...HazzardScreenResume.captureSurface($('#mcqViewport')),
      question:$('#mcqViewport .mcq-question')?.dataset.bankId}:null,
    drugs:currentView==='reader'&&cid==='drugs'&&!paneName?window.HazzardDrugs?.getState?.():null,
    find:!findBar.hidden?{query:$('#findText').value,index:findIndex}:null
  };
}
function rememberTabVisit(snapshot){
  const key=tabVisitKey();
  if(!Object.hasOwn(tabRoots,key))return;
  if(panel.open&&panel.dataset.currentPane==='contents')return;
  const batch=history.state?.bonusBatch;
  // A Quick 4 result can leave the rest of its Next batch unanswered.
  const rememberNext=!panel.open&&cid==='bank'&&batch&&!batch.overdue&&
    (batch.next&&history.state?.todaySession?.quick4||document.querySelector('#mcqViewport:not([hidden]) .mcq-stem'));
  HazzardScreenResume.rememberTab(key,snapshot,rememberNext);
}
function restoreTabViewport(visit,snapshot){
  if(!visit)return;
  const pane=tabSurface();
  if(pane&&visit.openGroups?.length)for(const el of pane.querySelectorAll('details')){
    if(visit.openGroups.includes(el.id||el.querySelector('summary')?.textContent.trim()))el.open=true;
  }
  if(pane){
    HazzardScreenResume.restoreScroll(pane,visit.inner||0);
    window.HazzardDebug?.expectScroll(pane,visit.inner,'tab',snapshot?.capturedAt);
  }
  window.scrollTo(0,visit.y||0);
  // Resuming a saved position is navigation, not a downward swipe.
  if(pane)scrollPositions.set(pane,{y:pane.scrollTop,from:pane.scrollTop});
  scrollPositions.set(document.scrollingElement,{y:scrollY,from:scrollY});
  setHeaderHidden(pane===readerScroll&&pane.scrollTop>0&&snapshot?.topBarHidden===true);
}
function openTabVisit(visit){
  if(typeof visit?.href!=='string')return false;
  const target=new URL(visit.href,location.href);
  target.searchParams.delete('examBack');
  if(!router.owns(target))return false;
  router.go(target.href,{state:{...visit.state,hazzardSnapshot:visit.snapshot,hazzardTabReturn:{inner:visit.inner,y:visit.y,openGroups:visit.openGroups}}});
  return true;
}
// A mark, a note or a place saved after this moment.
function notebookAddedSince(at){
  // The plan also keeps the clock of a test. Only its notes count here.
  return HazzardPlan.errors().some(note=>note.at>at)||HazzardStorage.storageKeys().some(key=>(key.startsWith('stage-a-highlights-v1:')||[BOOKMARK_KEY,'hazzard-answer-highlights-v1'].includes(key))&&
    [...String(HazzardStorage.storedValue(key)).matchAll(/"at":(\d{13})/g)].some(m=>Number(m[1])>at));
}
function handleTab(button){
  const tab=button.dataset.tab;
  if(!Object.hasOwn(tabRoots,tab))return;
  const currentTab=activeTab();
  // syncTabs paints the destination only once the route really changes.
  // Every tab returns to the last screen open in it (same chapter, view and scroll; same question set, question
  // and answer state; same Settings panel). The tab already open goes to its top level.
  if(tab==='practice'&&currentTab===tab&&router.finishedSet()){router.returnTo(tabRoots[tab]);return;}
  // A panel opened from Settings or Practice: back to that screen, never one more step on top of the panel.
  if(currentTab===tab&&new URLSearchParams(location.search).has('panel')){router.returnTo(tabRoots[tab],{replace:true});return;}
  if(currentTab===tab){
    // Already at the top level: start it afresh, from the top and without the search still open in it.
    const atRoot=location.search===tabRoots[tab];
    if(atRoot&&tab==='chapters'){
      HazzardScreenResume.set('chapters',null);
      if($('#library').hasAttribute('data-searching'))chapterSearch.listY=0;
    }
    router.go(tabRoots[tab],{force:true,state:atRoot?{hazzardSnapshot:null}:{}}).then(()=>{if(atRoot)window.scrollTo(0,0);});
    return;
  }
  const visit=HazzardScreenResume.tabVisit(tab),left=visit?.snapshot;
  // The tab does not bring back a Notebook search left half an hour ago; Back still returns to it.
  if(left?.notebookQuery&&Date.now()-left.capturedAt>=30*60000)visit.snapshot={...left,notebookQuery:''};
  if(tab==='notebook'&&left&&notebookAddedSince(left.capturedAt))
    Object.assign(visit,{inner:0,state:{...visit.state,notebookRow:null},snapshot:{...left,notebookQuery:'',notebookRow:null,surface:null,surfaceY:0}});
  if(openTabVisit(visit))return;
  // A tab not visited yet on this device: Chapters starts from the saved reading place, as Resume does.
  const last=readJSON(PLACE_KEY,{}).last?.chapter;
  if(tab==='chapters'&&last&&manifestChapters.some(c=>String(c.number)===String(last))){
    router.go('?chapter='+encodeURIComponent(last)+(/^(?:\d+s|laws|articles)$/.test(last)&&!manualRead(last)?'&resume=1':''));return;
  }
  router.go(tabRoots[tab]);
}

function validHighlight(mark){return mark&&markColours.includes(mark.colour)&&typeof mark.text==='string'}
function readHighlights(key=highlightStorageKey){
  const raw=HazzardStorage.storedValue(key);
  const saved=HazzardStorage.readProtected(key,()=>({version:1,chapterId:key.slice(key.indexOf(':')+1),marks:{},history:[]}));
  if(!saved||saved.version!==1||(key===highlightStorageKey&&copy.dataset.chapterId&&!copy._mounting&&saved.chapterId!==copy.dataset.chapterId)||!saved.marks||typeof saved.marks!=='object'||Array.isArray(saved.marks))throw new Error('Invalid highlight store');
  for(const [id,mark] of Object.entries(saved.marks))if(!/^u\d+$/.test(id)||!validHighlight(mark))throw new Error('Invalid highlight');
  if(saved.history===undefined)saved.history=[];
  if(!Array.isArray(saved.history)||saved.history.some(mark=>!/^u\d+$/.test(mark.id)||!validHighlight(mark)))throw new Error('Invalid highlight history');
  Object.defineProperty(saved,'_baseRaw',{value:raw,configurable:true});
  return saved;
}
// A failed route can leave Home, a panel or a chapter visible. Keep the same notice and retry action
// above that screen, outside its hidden or inert viewport, until this load succeeds or the reader moves on.
let routeFailure=null;
function setRouteFailure(issue){
  if(!issue&&!routeFailure)return;
  routeFailure=issue;
  const notice=$('#readerNotice');
  const page=issue&&!panel.open&&!document.body.classList.contains('flashcards-open')&&$('#desk:not([hidden]),#library:not([hidden])');
  notice.style.position=page?'sticky':'';
  if(page)page.prepend(notice);
  else if(issue)document.body.append(notice);
  else $('#readerRecovery').before(notice);
  updateStorageNotice();
}
function updateStorageNotice(){
  const storageMessages=[];
  if(highlightLoadFailed)storageMessages.push(HazzardHealth.trouble.highlights);
  if(noteFailures.size)storageMessages.push('A highlight note was not saved: '+[...new Set(noteFailures.values())].join(' ')+' Back up the notebook to keep it, or discard it.');
  else if(highlightSaveFailed)storageMessages.push(HazzardHealth.trouble.highlightSave);
  if(displaySaveFailed)storageMessages.push(HazzardHealth.trouble.displaySave);
  const storageText=storageMessages.join(' ');
  $('#highlightStorageStatus').textContent=storageText;$('#highlightStorageStatus').hidden=!storageText||!panel.open;
  const discardButton=()=>{const b=document.createElement('button');b.type='button';b.className='notice-link';b.dataset.discardNote='';b.textContent='Discard note';b.onclick=discardFailedNotes;return b;};
  if(noteFailures.size)$('#highlightStorageStatus').append(' ',discardButton());
  const notice=$('#readerNotice');
  const readerParts=[];
  if(routeFailure)readerParts.push(routeFailure.message);
  else if(transientNotice)readerParts.push(transientNotice);
  if(storageText)readerParts.push(storageText);
  const hasReaderNotice=!!routeFailure||readerParts.length>0&&!panel.open&&!$('#reader').hidden;
  notice.replaceChildren();
  if(hasReaderNotice){
    const span=document.createElement('span');span.className='notice-text';span.textContent=readerParts.join(' ');
    notice.append(span);
    if(routeFailure&&!routeFailure.missing){
      const issue=routeFailure,retry=document.createElement('button');
      retry.type='button';retry.className='notice-link';retry.textContent='Retry';
      retry.onclick=async()=>{
        if(!issue.styles)return router.go(location.href,{force:true});
        retry.disabled=true;
        const loaded=await HazzardLoadScreenStyles(issue.styles);
        if(routeFailure===issue)setRouteFailure(loaded.every(Boolean)?null:issue);
      };
      notice.append(retry);
    }
    if(noteFailures.size){const actions=document.createElement('span');actions.className='notice-actions';actions.append(discardButton());notice.append(actions);}
  }
  notice.hidden=!hasReaderNotice;
  const notebookNotice=$('#notebookLoadNotice');
  if(transientNotice&&panel.open&&panel.dataset.currentPane==='notebook'){notebookNotice.textContent=transientNotice;notebookNotice.dataset.transient=transientNotice;notebookNotice.hidden=false;}
  else if(notebookNotice.dataset.transient){if(notebookNotice.textContent===notebookNotice.dataset.transient)notebookNotice.hidden=true;delete notebookNotice.dataset.transient;}
  if(panel.open)viewport();
}
function writeHighlights(saved,key=highlightStorageKey,baseRaw=saved?._baseRaw,opts=null,keptFlashIds=null){
  const liveRaw=HazzardStorage.storedValue(key);
  let out=saved;
  if(baseRaw!==undefined&&liveRaw!==baseRaw&&liveRaw!==null){
    try{
      const live=JSON.parse(liveRaw);
      const base=baseRaw?JSON.parse(baseRaw):{marks:{},ranges:{},history:[]};
      const delMarks=new Set(Object.keys(base.marks||{}).filter(id=>!Object.hasOwn(saved.marks||{},id)));
      const keepSigs=new Set(Object.values(saved.ranges||{}).map(HazzardStorage.removals.rangeSignature));
      const delSigs=new Set(Object.values(base.ranges||{}).map(HazzardStorage.removals.rangeSignature).filter(sig=>!keepSigs.has(sig)));
      const merged=HazzardStorage.mergeHighlightStore(saved,live);
      for(const id of delMarks){
        if((live.marks?.[id]?.at||0)<=(base.marks?.[id]?.at||0))delete merged.marks[id];
      }
      for(const [id,m] of Object.entries(merged.ranges||{})){
        const sig=HazzardStorage.removals.rangeSignature(m);
        if(delSigs.has(sig)){
          const liveMatch=Object.values(live.ranges||{}).find(x=>HazzardStorage.removals.rangeSignature(x)===sig);
          const baseMatch=Object.values(base.ranges||{}).find(x=>HazzardStorage.removals.rangeSignature(x)===sig);
          if(!liveMatch||(liveMatch.at||0)<=(baseMatch?.at||0))delete merged.ranges[id];
        }
      }
      out=merged;
    }catch(error){
      // An unreadable store takes this tab's copy in memory only (HazzardStorage leaves its bytes alone).
      if(!HazzardStorage.blockedKeys().includes(key)){
        HazzardHealth.error('highlight merge',error);
        throw Error(HazzardHealth.trouble.chapterChanged);
      }
    }
  }
  HazzardStorage.setItem(key,JSON.stringify(out),opts);
  Object.defineProperty(saved,'_baseRaw',{value:HazzardStorage.storedValue(key),configurable:true});
  if(!opts&&liveRaw&&localStorage.getItem(HazzardFlashcardStore.KEY)&&!HazzardStorage.blockedKeys().includes(key)){
    const before=JSON.parse(liveRaw),ch=key.slice('stage-a-highlights-v1:'.length);
    const removed=['marks','ranges'].flatMap(kind=>Object.keys(before[kind]||{}).filter(id=>!out[kind]?.[id]).map(id=>HazzardFlashcardStore.highlightId(ch,kind,id))).filter(id=>!keptFlashIds?.has(id));
    if(removed.length)window.HazzardFlashcardReading?.askKeep(removed);
  }
}
let syncedHighlightRaw=null;
let notebook;
function loadNotebook(){
  return notebook || Promise.all([loadPassages(),HazzardLoadScript('js/reader-notebook.js')]).then(()=>notebook ||= HazzardCreateNotebook({
    $, BOOKMARK_KEY, REVISION_TEXT, articleCache, bookOffsets:passages.bookOffsets, bookTextIndex:passages.bookTextIndex, chapterArticle:readingTools.chapterArticle, chapterHeader, chapterMarkUnits, colourLabel, loadNotebookChunks, macroYield, markColours, matchUnitEntries:readingTools.matchUnitEntries, notebookBaseChapter, notebookElement, notebookQuestionGroup, notebookStatus, notebookTitle, paintTableBookmarks:(...args)=>media.paintTableBookmarks(...args), panel, readingJSON, registerUnits:passages.registerUnits, removals, resolveRangeInIndex:passages.resolveRangeInIndex, resyncHighlights:readingTools.resyncHighlights, router, scrollPositions, smoothPageMarkers:readingTools.smoothPageMarkers, syncBookmark, tableDisplayTitle:(...args)=>media.tableDisplayTitle(...args), viewport, writeHighlights, writeJSON,
    loadReadingModules,
    loadNotebookAnswers:()=>scripts([...readerAnswerNames,'chapter-content','question-data','question-explanation','answer-highlight-view','flashcard-reading']),
    get cid(){return cid;},
    get copy(){return copy;},
    get readingPage(){return readingPage;},
    get unitMap(){return unitMap;}
  }));
}

const searchWord=/[\p{L}\p{N}\p{M}_]/u;
let chapterSearch;
function loadChapterSearch(){
  return chapterSearch||HazzardLoadScript('js/chapter-search.js').then(()=>chapterSearch ||= HazzardCreateChapterSearch({
    $,$$,examYieldRank,manifestChapters,macroYield,baseChapterId,orderedChapters,harrisonLesson,syllabusLabel,excludedSyllabusChapters,chapterNumberOrder,CHAPTER_SORT_KEY,syncLibraryHeader,readingJSON,cleanSearchSnippet,scrollPositions,snippetDirection,notebookElement,notebookTitle,notebookQuestionGroup,scripts,
    get preferredChapterSort(){return preferredChapterSort;},set preferredChapterSort(v){preferredChapterSort=v;},
    chapterMeasure:(...args)=>HazzardStats.chapterMeasure(...args),
    get currentView(){return currentView;},
    get topBarHidden(){return topBarHidden;}
  }));
}
function refreshQuestionMenus(){
  if(currentView==='reader'&&cid==='drugs')copy._drugsRefreshQuestions?.();
  else if(currentView==='library')chapterSearch?.refreshQuestionMenus();
}
// The index joins the lines of a table cell: put the space back after a full stop.
function cleanSearchSnippet(text){
  return text.replace(/([\p{Ll}\u05d0-\u05ea%)\]][.;:])(?=\d)/gu,'$1 ').replace(/([\p{Ll}\d\u05d0-\u05ea%)\]][.;:])(?=\p{Lu}\p{Ll}|[\u05d0-\u05ea]{2})/gu,'$1 ').replace(/\(\s*(?:printed\s+|pp?\.?\s*)\d+(?:(?:\s*[-–—,]\s*)(?:pp?\.?\s*)?\d+)*\s*\)/gi,'').replace(/\s+([,.;:])/g,'$1').replace(/\s+/g,' ').trim();
}
function wordStart(lower,q,from=0){
  if(!q)return -1;let at=from;
  while((at=lower.indexOf(q,at))!==-1){if(at===0||!/[\p{L}\p{N}\p{M}_]/u.test(lower[at-1]))return at;at+=1}return -1;
}
function blockTextMap(block,figureTitle=false){
  // An explicit study link can point to the displayed caption. Keep it
  // out of ordinary searches, which already index the underlying figure.
  const skip=figureTitle?'button':HazzardChapterContent.searchMetadata+',button';
  const walker=HazzardChapterContent.proseWalker(block,{acceptNode:n=>n.parentElement.closest(skip)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  let text='',points=[],node,space=false,line;
  while(node=walker.nextNode()){
   // Two lines of one table cell have no space between them in the page.
   const own=node.parentElement.closest('.cell-line'),first=node.previousSibling?node:node.parentElement;
   if((own!==line||first!==block&&first.previousSibling?.nodeName==='BR')&&text&&!space){text+=' ';points.push({node,offset:0});space=true;}
   line=own;
   for(let i=0;i<node.length;i++){const c=node.data[i],blank=/\s/.test(c);if(blank&&space)continue;text+=blank?' ':c;points.push({node,offset:i});space=blank}
  }
  return {text,points};
}
function mappedRange(map,at,length){const a=map.points[at],z=map.points[at+length-1];if(!a||!z)return null;const range=document.createRange();range.setStart(a.node,a.offset);range.setEnd(z.node,z.offset+1);return HazzardChapterContent.isProseRange(range)?range:null}
let landingUntil=0;
function clearLanding(){CSS.highlights?.delete('page-find-current');if(findBar.hidden)CSS.highlights?.delete('page-find');}
readerScroll.addEventListener('scroll',()=>{if(performance.now()>landingUntil)clearLanding()},{passive:true});
readerScroll.addEventListener('wheel',clearLanding,{passive:true});readerScroll.addEventListener('touchmove',clearLanding,{passive:true});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#findBar,#findToggle,#chapterResults'))clearLanding()},{passive:true});
let findMatches=[],findIndex=-1,findTimer,findLayout='';
const findResumeKey=()=>'find:'+cid+':'+(copy.dataset.summaryMode||'book');
function rememberFind(){
  const query=$('#findText').value;
  HazzardScreenResume.set(findResumeKey(),query.trim()?{query,index:findIndex}:null);
}
function closeFind(){clearTimeout(findTimer);if(!findBar.hidden){$('#findText').blur();focusAfterPanelClose=$('#findToggle');closePanel()}}
function openFind(){
  if(document.querySelector('#mcqViewport[data-timed-exam]'))return;
  const medicines=currentView==='reader'&&cid==='drugs'&&!statisticsTitle;
  if(currentView==='library'||medicines){
    setHeaderHidden(false);
    const input=$(medicines?'#drugSearch':'#chapterSearch');
    const scroll=medicines?readerScroll:document.scrollingElement;
    if(!medicines&&!$('#library').hasAttribute('data-searching'))chapterSearch.listY??=window.scrollY;
    scroll.scrollTo({top:0,behavior:'instant'});
    scrollPositions.set(scroll,{y:0,from:0});
    if(input){input.focus({preventScroll:true});if(input.value)input.select();}
    return;
  }
  const directoryField=$('#mcqViewport.is-directory input[data-chapter-question-search],#statsViewport input[data-chapter-question-search]');
  if(directoryField){
    if(!directoryField.hidden&&!directoryField.value){
      directoryField.hidden=true;
      $('#findToggle').setAttribute('aria-expanded','false');
    }else{
      directoryField.hidden=false;
      $('#findToggle').setAttribute('aria-expanded','true');
      setHeaderHidden(false);directoryField.focus();directoryField.select();
    }
    return;
  }
  if(mcq?.active){setHeaderHidden(false);mcq.search();return;}
  mcq?.notes();
  if(currentView!=='reader'){returnReading(openFind);return}
  if(!findBar.hidden){closeFind();return}
  navigateUI('reader',null,true,panel.open);$('#findText').focus({preventScroll:true});
}
function updateFind(index=0){
  clearTimeout(findTimer);findTimer=0;
  findMatches=[];findIndex=-1;
  const typed=$('#findText').value.trim().replace(/\s+/g,' ');
  if(typed&&!window.HazzardSearchTerms){
    return HazzardLoadScript('js/search-terms.js').then(()=>{if(!findBar.hidden)updateFind(index);})
      .catch(()=>{const counter=$('#findCount');counter.hidden=false;counter.textContent=HazzardHealth.trouble.find;});
  }
  findLayout='';
  const blocks=typed?searchBlocks(copy):[];
  // The copy behind a study table, the notes behind How to read and the column names of a table shown as cards are not on the page.
  // Their words count only when the page itself has none.
  const behind=block=>{
    const box=block.closest('[hidden]');
    return box?!box.matches('.study-answer'):!!block.closest('thead')&&!block.getClientRects().length;
  };
  function collect(word,hidden=false){
    const q=HazzardSearchTerms.fold(word);
    if(q)for(const block of blocks){
      if(behind(block)!==hidden)continue;
      const map=blockTextMap(block),lower=HazzardSearchTerms.fold(map.text);let at=0;
      while((at=wordStart(lower,q,at))!==-1){
        const original=HazzardSearchTerms.originalRange(map.text,lower,at,q.length);
        const range=mappedRange(map,original.at,original.length);
        if(range)findMatches.push({range,block});
        at+=q.length;
      }
    }
  }
  if(typed){
    collect(typed);
    if(!findMatches.length)collect(typed,true);
    if(!findMatches.length){
      findLayout=HazzardSearchTerms.otherLayout(typed);
      if(findLayout)collect(findLayout);
    }
  }
  if(CSS.highlights)CSS.highlights.set('page-find',new Highlight(...findMatches.map(m=>m.range)));
  stepFind(Math.max(0,Math.min(index,findMatches.length-1))+1,false);
}
function stepFind(delta,remember=true){
  const count=findMatches.length;findIndex=count?(findIndex+delta+count)%count:-1;
  const counter=$('#findCount');
  counter.hidden=!$('#findText').value.trim();
  counter.toggleAttribute('data-layout',!!(count&&findLayout));
  counter.textContent=count?HazzardSearchTerms.countFor((findIndex+1)+' of '+count,findLayout):'No matches';
  $('#findPrevious').hidden=$('#findNext').hidden=count<2;
  if(remember)rememberFind();
  CSS.highlights?.delete('page-find-current');if(!count)return;
  const {range,block}=findMatches[findIndex];readingTools.landOnMatch(range,block);
}
$('#findToggle').onclick=openFind;$('#findClose').onclick=closeFind;
$('#findText').oninput=()=>{clearTimeout(findTimer);findIndex=-1;rememberFind();findTimer=setTimeout(()=>{updateFind();rememberFind();},120)};
HazzardControls.field($('#findText'),e=>{if(findTimer)updateFind();else stepFind(e.shiftKey?-1:1)});
$('#findPrevious').onclick=()=>stepFind(-1);$('#findNext').onclick=()=>stepFind(1);
readerScroll.addEventListener('scroll',()=>{if(readerScroll.scrollTop>0)readerHasScrolled=true;},{passive:true});
function scrollReadingTo(y){if(y===0&&!readerHasScrolled)return;readerScroll.scrollTo(0,y);readerHasScrolled=y>0;}
function revealReading(el,options){
  if(!el)return;
  const label=el.closest?.('[data-table-heading-copy]');
  if(label)delete label.dataset.tableHeadingCopy;
  el=HazzardStudyPage.reveal(el);landingUntil=performance.now()+500;setHeaderHidden(false);mcq?.notes?.();
  el.scrollIntoView(options);
}
// ---------- storage helpers ----------
function readJSON(k,d){try{return HazzardStorage.readProtected(k,()=>d)??d}catch{return d}}
function writeJSON(k,v){try{HazzardStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
// ---------- transient notice ----------
let transientNotice='';
function clearTransientNotice(){transientNotice='';updateStorageNotice();}
function flash(msg){if(/quota|setItem|storage.*(full|exceeded)/i.test(String(msg||'')))msg=HazzardHealth.NOTEBOOK_FULL;transientNotice=msg;HazzardTransient.arm('#readerNotice,#notebookLoadNotice',clearTransientNotice);updateStorageNotice()}
// ---------- free-range highlights (select exact words) ----------
// Unwritten edits belong to this tab. Keep them across navigation while local storage is full.
const draftSessionKey=HazzardAnswerHighlights.KEY;
const pendingNoteNotice=HazzardHealth.trouble.pendingNote;
let noteDrafts=new Map(),pendingNoteTimer=0;
function discardFailedNotes(){
  if(!noteFailures.size||!confirm(noteFailures.size===1?'Discard the unsaved note? Its text will be lost.':'Discard '+noteFailures.size+' unsaved notes? Their text will be lost.'))return;
  for(const key of noteFailures.keys())noteDrafts.delete(key);
  noteFailures.clear();stashNoteDrafts();
  if(!noteDrafts.size)highlightSaveFailed=false;
  updateStorageNotice();
}
try{noteDrafts=new Map(JSON.parse(sessionStorage.getItem(draftSessionKey)||'[]'));}catch{}
function stashNoteDrafts(){
  try{
    if(noteDrafts.size)sessionStorage.setItem(draftSessionKey,JSON.stringify([...noteDrafts]));
    else sessionStorage.removeItem(draftSessionKey);
  }catch{/* The open tab still holds the drafts for backup. */}
}
function applyNoteDraft(store,job){
  const entry=job.kind==='answer'?store.items?.[job.id]:store[job.kind]?.[job.id];
  if(!entry||entry.removed)throw Error(HazzardHealth.trouble.originalHighlight);
  const timestamp=job.kind==='answer'?'updatedAt':'at';
  entry.note=job.note;entry[timestamp]=Math.max(job.at,(entry[timestamp]||0)+1);
  return entry;
}
function flushPendingNote(){
  if(!noteDrafts.size)return;
  clearTimeout(pendingNoteTimer);pendingNoteTimer=0;
  for(const [key,job] of noteDrafts){
    try{
      if(HazzardStorage.blockedKeys().includes(job.storageKey))throw Error(HazzardHealth.trouble.recoverHighlight);
      let mark;
      if(job.kind==='answer'){
        HazzardAnswerHighlights.edit(job.id,{note:job.note},job.prior);
        mark=HazzardAnswerHighlights.read().items[job.id];
      }else{
        const saved=readHighlights(job.storageKey);
        mark=applyNoteDraft(saved,job);
        writeHighlights(saved,job.storageKey);
      }
      if(!job.prior?.note&&job.note)window.HazzardDebug?.study?.note(mark,job.id);
      if(readingTools?.activeMark?.kind===job.kind&&readingTools?.activeMark.id===job.id&&readingTools.readEditableStore(job.kind,job.id).storageKey===job.storageKey)readingTools.activeMark.mark=mark;
      noteDrafts.delete(key);
      noteFailures.delete(key);
    }catch(e){
      highlightSaveFailed=true;
      if(HazzardHealth.isQuota(e)){noteFailures.delete(key);updateStorageNotice();flash(pendingNoteNotice);}
      else{
        // Not a full phone: retrying cannot help. Say why, and offer Discard note (backups keep it meanwhile).
        if(!noteFailures.has(key))HazzardHealth.error('note save',e);
        noteFailures.set(key,HazzardHealth.plain(e,HazzardHealth.trouble.highlightNote));updateStorageNotice();
      }
    }
  }
  stashNoteDrafts();
  if(!noteDrafts.size&&highlightSaveFailed){
    highlightSaveFailed=false;
    if(transientNotice===pendingNoteNotice){transientNotice='';}
    updateStorageNotice();
  }
}
addEventListener('pagehide',flushPendingNote);
addEventListener('freeze',flushPendingNote);
document.addEventListener('visibilitychange',()=>{if(document.hidden)flushPendingNote();});
let media;
function loadMedia(){
  return media||Promise.all([loadReadingTools(),scripts(['reader-text-key','reader-media'])]).then(()=>media ||= HazzardCreateMedia({
    router,BOOKMARK_KEY,loadReadingImage:readingTools.loadReadingImage,readingChapterId,markBar,readerScroll,visibleReadingAnchor,holdReadingAnchor,readingTopEdge,readJSON,writeJSON,flash,scrollPositions,setHeaderHidden,currentPrimaryScroller,refreshSavedPlaces,removals,notebookBaseChapter,notebookTitle,
    get copy(){return copy;},
    get cid(){return cid;},
    get readingPage(){return readingPage;},
    get topBarHidden(){return topBarHidden;},
    set lastReaderY(value){lastReaderY=landedScrollTop=value;}
  }));
}
// ---------- top / end ----------
// ---------- reading place: saved automatically, plus explicit saved places ----------

let readingPeak={ratio:0};
function manualRead(chapter){return !!readJSON(READING_KEY,{chapters:{}}).chapters?.[chapter]?.read;}
 function refreshReadState(chapter){
   for(const checkbox of document.querySelectorAll('[data-read-toggle]')){
     if(checkbox.dataset.readToggle===chapter)checkbox.checked=manualRead(chapter);
  }
  refreshLibraryMarks();refreshResume();syncBookmark();
}
function rememberFurthest(place){
  if(copy.dataset.notLoaded||place.chapter==='mock')return;
  const data=readJSON(READING_KEY,{chapters:{}}),old=data.chapters?.[place.chapter]||{ratio:0,read:false};
  const ratio=Math.min(1,Math.max(old.ratio,place.ratio,readingPeak.ratio)),read=old.read;
  if(ratio===old.ratio&&read===old.read)return true;
  data.chapters={...data.chapters,[place.chapter]:{...old,ratio,read}};
  const saved=writeJSON(READING_KEY,data);if(!saved)flash(HazzardHealth.trouble.readingSave);return saved;
}
function refreshLibraryMarks(){return chapterSearch?.refreshLibraryMarks();}

let loadingRoute=false,restoringDisclosures=false,landedScrollTop=0,placeDirty=false;
 const placeCapablePage=()=>Boolean((readingPage||cid==='drugs')&&!copy.dataset.notLoaded&&!copy.hasAttribute('data-citation-lesson'));
function sameStringList(a,b){
  const aa=Array.isArray(a)?a:[],bb=Array.isArray(b)?b:[];
  return aa.length===bb.length&&aa.every((v,i)=>v===bb[i]);
}
function captureCramOpenDisclosures(){
  const body=$('#cramBody');if(!body)return [];
  const out=[];
  for(const d of body.querySelectorAll('details[data-cram-chapter][open]')){
    const id=d.dataset.cramChapter;if(!id)continue;
    out.push('cram:'+id);
    const slot=d.querySelector(':scope > .cram-chapter');
    if(!slot)continue;
    if(slot.querySelector('details.memory-aids[open]'))out.push('cram:'+id+':aids');
    for(const sub of slot.querySelectorAll('details.cram-card[open]')){
      const title=(sub.querySelector(':scope > summary')?.textContent||'').trim().slice(0,48);
      if(title)out.push('cram:'+id+':'+title);
    }
  }
  return out;
}
function savedCramPlace(){
  const p=readJSON(PLACE_KEY,{}).chapters?.cram;
  // The order follows what he misses, so a place older than a week opens the list at its start.
  if(!p||Date.now()-(p.at||0)>7*864e5)return null;
  const open=Array.isArray(p.open)?p.open:[];
  const openChapters=open.filter(k=>k.startsWith('cram:')&&k.indexOf(':',5)<0).map(k=>k.slice(5));
  return {ratio:p.ratio||0,open,openChapters};
}
let cramPlaceTimer=null;
function rememberCramPlace(){
  const pane=$('[data-pane="cram"]');
  if(!pane||pane.hidden||!panel.open||panel.dataset.currentPane!=='cram')return true;
  if(!pane.querySelector('#cramNumbers'))return true;
  const span=Math.max(1,pane.scrollHeight-pane.clientHeight);
  const ratio=Math.max(0,Math.min(1,pane.scrollTop/span));
  const open=captureCramOpenDisclosures();
  const place={chapter:'cram',title:'Cram',unit:null,snippet:'',ratio,at:Date.now(),...(open.length?{open}:{})};
  const all=readJSON(PLACE_KEY,{});all.chapters||={};
  const prev=all.chapters.cram;
  if(prev&&Math.abs((prev.ratio||0)-place.ratio)<0.0001&&sameStringList(prev.open,place.open))return true;
  all.chapters.cram=place;
  return writeJSON(PLACE_KEY,all);
}
// Revision cues and collected citations are added after the highlight units.
// Use only unique text from the visible reading view. Never allocate mark IDs.
// Some public Study sections were rewritten or split. Match distinctive terms
// in both editions, and accept only a unique target in the named chapter.
const studyPlaceMoves={
  '8s':{from:/days backward.*months backward.*Ultra-Brief/i,to:/days backward.*months backward.*Ultra-Brief/i},
  '10s':{from:/immediate memory.*language.*frontal.*executive.*decision making/i,to:/^Immediate memory holds new facts/i},
  '11s':{from:/immunization.*near-term.*balance.*screening/i,to:/^Immunization.*near-term.*balance.*screening/i},
  '15s':{from:/^EQUiPPED.*education.*feedback.*decision support/i,to:/\(EQUiPPED\).*education.*feedback.*decision support/i},
  '27s':{from:/Table 27-2.*Edmonton Frail Scale.*17 deficits/i,to:/surgical table.*Edmonton Frail Scale.*17 deficits/i},
  '55s':{from:/ACA.*MCA.*face.*arm more than.*leg/i,to:/^Weakness pattern.*face and arm more than leg.*middle cerebral artery/i},
  '61s':{from:/DaT SPECT.*separates essential tremor.*from PD/i,to:/^DaT SPECT trap.*normal uptake.*presynaptic/i},
  '62s':{from:/past-exam.*delayed hydrocephalus.*subarachnoid hemorrhage/i,to:/^June 2023 Q17.*delayed hydrocephalus.*SAH/i},
  '65s':{from:/הסקר החברתי.*למ.ס.*2022–2024.*2025.*ברוקדייל.*לוח/,to:/^בשנים 2022–2024 26\.6% .*65 ומעלה.*בדידות/,selector:'p',chapter:'66s',citation:/ברוקדייל, 2025, לוח 3\.39/},
  '77s':{from:/DOACs.*warfarin.*apixaban.*edoxaban.*major bleeding/i,to:/apixaban and edoxaban.*lowered major bleeding/i},
  '82s':{from:/^Functional reserve.*GFR.*normal creatinine/i,to:/^Physiologic changes.*glomerular filtration rate$/i,selector:'h2'}
};
function studyPlaceMove(p){
  const rule=studyPlaceMoves[p?.chapter];
  return rule?.from?.test(p.snippet)?rule:null;
}
// When a published passage moved chapters, only a plain Resume follows it.
// Require the same survey, figures and source in the active chapter text.
async function followMovedPlace(params){
  const place=readJSON(PLACE_KEY,{}).chapters?.[params.get('chapter')];
  const move=studyPlaceMove(place);
  if(!move?.chapter)return;
  const next=manifestChapters.find(c=>String(c.number)===move.chapter);
  if(!next)return;
  let text;
  try{text=await loadChapterText(next);}catch{return;}
  const lines=text.replaceAll('**','').split('\n').filter(line=>move.to.test(line));
  if(lines.length!==1||!move.citation.test(lines[0]))return;
  params.set('chapter',move.chapter);
  params.set('resume',place.chapter);
  params.set('focus','full');
}
// A legacy percentage carries no original words. Pin its first real landing
// for this device only, without recording a read or editing the notebook.
const landingKey=()=>'reading-place:'+cid;
// The boot URL carries the release even while the status script is loading.
const landingEdition=$('#readerBoot').content.firstElementChild.getAttribute('src');
function coordinateOnly(p){
  return readingPage&&p?.chapter===cid&&p.ratio>0&&!p.unit&&!p.snippet&&!p.readingAnchor;
}
function savedChapterPlace(url){
  const places=readJSON(PLACE_KEY,{}).chapters;
  const from=places?.[url.searchParams.get('resume')];
  // Use the moved passage alone. A scroll coordinate or folded table in the
  // old chapter cannot describe the new chapter.
  if(studyPlaceMove(from)?.chapter===cid&&readingTools.placeUnit(from))return {chapter:from.chapter,snippet:from.snippet};
  const own=places?.[cid];
  const entry=readingPage&&HazzardScreenResume.get(landingKey());
  if(entry){
    if(coordinateOnly(own)&&entry.at===own.at&&entry.ratio===own.ratio&&entry.edition===landingEdition&&
       entry.view===copy.dataset.summaryMode&&readingTools.placeUnit(entry)){
      return {...own,unit:entry.unit,snippet:entry.snippet,readingAnchor:entry.readingAnchor};
    }
    HazzardScreenResume.set(landingKey(),null);
  }
  return studyPlaceMove(own)?.chapter?null:own;
}
// A requested tab always wins. Only a plain resume can follow a verified
// relocation between the two views of the same article.
function savedPlaceMode(p){
  if(p?.readingLayout!=='quick')return 'full';
  if(!studyPlaceMove(p))return 'quick';
  if(!readingTools||cid!==p.chapter)return 'full'; // Home label before loading the article.
  const moved=readingTools.placeUnit(p,false,true);
  return moved?.parts.some(el=>el.closest('[data-reading-full-only]'))?'full':'quick';
}
function rememberPlace(force=false){
  if((!userScrolled&&!placeDirty&&force!==true)||loadingRoute||copy._mounting||!placeCapablePage()||currentMode==='questions'||$('#statsViewport')||mcq?.active||$('#reader').hidden||panel.open||media?.zoom.open||media?.dialog?.open)return true;
  const all=readJSON(PLACE_KEY,{});all.chapters||={};
  const previous=all.chapters[cid];
  const place=readingTools.currentPlace(previous);
  if(readingPeak.y&&place.readingLayout!=='quick'){
    readingPeak.ratio=Math.max(readingPeak.ratio,Math.min(1,readingPeak.y/Math.max(1,readerScroll.scrollHeight-readerScroll.clientHeight)));
    readingPeak.y=0;
  }
  const sameLast=!readingPage||all.last?.chapter===cid;
  if(previous?.unit===place.unit&&previous.snippet===place.snippet&&previous.ratio===place.ratio&&previous.readerY===place.readerY&&previous.readingLayout===place.readingLayout&&previous.topBarHidden===place.topBarHidden&&sameStringList(previous.open,place.open)&&sameStringList(previous.closed,place.closed)&&sameLast){placeDirty=false;return true;}
  all.chapters[cid]={...place,...readingTools.storedSheetFields(previous)};
  if(readingPage)all.last=place;
  const saved=writeJSON(PLACE_KEY,all);
  if(!saved)flash(HazzardHealth.trouble.position);
  else placeDirty=false;
  if(saved&&readingPage&&userScrolled){
    // Keep the existing device-only launch row in step with this actual
    // scroll, including a kill before visibilitychange or pagehide.
    savedReadingScreen={url:location.search+location.hash,scroll:Math.round(place.readerY),placeAt:place.at};
    rememberScreen();
  }
  let progressSaved=true;
  if(saved&&coordinateOnly(previous)&&HazzardScreenResume.get(landingKey()))HazzardScreenResume.set(landingKey(),null);
  if(readingPage){if(place.readingLayout!=='quick')progressSaved=rememberFurthest(place);refreshResume();}
  return saved&&progressSaved!==false;
}
 let placeTimer=null,placeIdle=null,userScrolled=false;
 function cancelPlaceSave(){
   clearTimeout(placeTimer);
   if(placeIdle!==null){cancelIdleCallback(placeIdle);placeIdle=null;}
 }
 function queuePlaceSave(delay){
   cancelPlaceSave();
   placeTimer=setTimeout(()=>{
     const save=()=>{
       placeIdle=null;
       if(touchActive||nativeScrollTouch){queuePlaceSave(delay);return;}
       rememberPlace();rememberAnchor();
     };
     if(!window.requestIdleCallback){save();return;}
     placeIdle=requestIdleCallback(save,{timeout:600});
   },delay);
 }
const scrollPositions=new WeakMap();
function expectUserScroll(){scrollIntentUntil=performance.now()+900;}
document.addEventListener('wheel',event=>{if(event.deltaY)expectUserScroll();},{capture:true,passive:true});
document.addEventListener('touchmove',expectUserScroll,{capture:true,passive:true});
document.addEventListener('pointermove',event=>{if(event.buttons&&event.pointerType!=='touch')expectUserScroll();},{capture:true,passive:true});
document.addEventListener('keydown',event=>{
  if(['ArrowUp','ArrowDown','PageUp','PageDown','Home','End',' '].includes(event.key))expectUserScroll();
},true);
let lastHeaderHeight=0,lastFindBarHeight=0;
function syncHeaderHeight(){
  // Measure the fitted title, not a ResizeObserver entry from its previous layout.
  const h=Math.round(chapterHeader.offsetHeight);
  if(h>0&&h!==lastHeaderHeight){lastHeaderHeight=h;document.documentElement.style.setProperty('--active-header-height','calc('+h+'px + var(--reader-offline-band,0px))');}
}
// Observe the box that is recorded: a change of padding alone leaves the content box, and a stale height, unchanged.
new ResizeObserver(()=>syncHeaderHeight()).observe(chapterHeader,{box:'border-box'});
const headerTitle=$('#chapterHeaderTitle');
let fitHeaderFrame;
function fitHeaderTitle(){
  cancelAnimationFrame(fitHeaderFrame);
  fitHeaderFrame=requestAnimationFrame(()=>{
    headerTitle.classList.remove('long-header-title');
    headerTitle.style.removeProperty('font-size');
    headerTitle.style.removeProperty('line-height');
    const lineHeight=()=>parseFloat(getComputedStyle(headerTitle).lineHeight);
    if(headerTitle.offsetHeight>lineHeight()+1){
      headerTitle.classList.add('long-header-title');
      for(let size=16.5;headerTitle.offsetHeight>2*lineHeight()+1&&size>=10;size-=.5){
        headerTitle.style.fontSize=size+'px';
        headerTitle.style.lineHeight=Math.ceil(size*1.3)+'px';
      }
    }
    syncHeaderHeight();
  });
}
new MutationObserver(fitHeaderTitle).observe(headerTitle,{childList:true,characterData:true,subtree:true});
new ResizeObserver(fitHeaderTitle).observe(chapterHeader,{box:'content-box'});
document.fonts.ready.then(fitHeaderTitle);
new ResizeObserver(entries=>{const entryH=entries[0]?.borderBoxSize?.[0]?.blockSize;const h=Math.round(Number.isFinite(entryH)?entryH:findBar.offsetHeight);if(h>0&&h!==lastFindBarHeight){lastFindBarHeight=h;document.documentElement.style.setProperty('--find-bar-height',h+'px');}}).observe(findBar,{box:'border-box'});
let topBarHidden=false;
let touchActive=false,nativeScrollTouch=false,nativeScrollTimer=0,touchStartY=0,touchStartX=0,touchStartTime=0,touchLastY=0,touchLastTime=0,touchVelY=0,touchMaxMove=0;
let lastTouchEndTime=0,flingUpUntil=0,postTouchUpTravel=0,lastEdgeTapAt=0,pointerDownInfo=null;
const desktopPersistentBars=matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)');
function setHeaderHidden(topHidden){
  if(desktopPersistentBars.matches||questionScreenOpen()&&!$('#mcqViewport')?.matches('.is-directory,:has(.sim-result-breakdown)'))topHidden=false;
  if(currentView==='library'||currentView==='desk'||panel.open||(currentView==='reader'&&cid==='drugs'))topHidden=false;
  if(topHidden&&(document.querySelector('dialog:modal,#panel[open][data-primary="false"],#panel[open][data-current-pane="tools"],#highlightEditor:not([hidden])')||!undoToast.hidden&&chapterHeader.contains(undoToast)||!markBar.hidden||!findBar.hidden)){
    topHidden=false;
  }
  const active=document.activeElement;
  const keyboardNav=document.documentElement.hasAttribute('data-keyboard-navigation');
  const editingActive=Boolean(active&&active.matches?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])'));
  if(topHidden&&active&&chapterHeader.contains(active)){
    if(keyboardNav||editingActive)topHidden=false;
    else active.blur?.();
  }
  topBarHidden=topHidden;
  // Visibility already removes these controls from focus and hit testing. Changing inert here
  // would invalidate body:has() rules and restyle the whole chapter during a swipe.
  chapterHeader.classList.toggle('is-collapsed',topHidden);
  // Only these controls move. A body class restyles the open book on a swipe.
  for(const node of [$('#mcqViewport'),$('#statsViewport'),findBar,$('#fastScroll'),$('#chapterCompanion'),$('#readerSectionOutline')]){
    node?.classList.toggle('bars-hidden',topHidden);
  }
}
function currentPrimaryScroller(){
  if(document.body.classList.contains('flashcards-open'))return document.getElementById('flashcardView');
  if(panel.open&&panel.dataset.primary==='true')return panel.querySelector(':scope > [data-pane]:not([hidden])');
  if(document.body.classList.contains('statistics-open'))return document.getElementById('statsViewport');
  if(currentView==='reader'){
    const mq=document.getElementById('mcqViewport');
    if(mq&&!mq.hidden)return mq;
    return readerScroll;
  }
  return document.scrollingElement;
}
let readerScrollExtent=null;
const readerScrollSize=new ResizeObserver(()=>{
  readerScrollExtent=null;
});
readerScrollSize.observe(readerScroll);
readerScrollSize.observe(copy);
function followScroll(scroller,root=false){
  if(!scroller||scroller.closest?.('#highlightEditor,input,textarea,select'))return;
  const extent=scroller===readerScroll?(readerScrollExtent||={height:readerScroll.scrollHeight,viewport:readerScroll.clientHeight}):null;
  const scrollerH=extent?.height??(root?document.documentElement.scrollHeight:scroller.scrollHeight);
  const viewH=extent?.viewport??(root?window.innerHeight:scroller.clientHeight);
  if(scrollerH<=viewH+2)return;
  const maxY=Math.max(0,scrollerH-viewH);
  const y=Math.max(0,root?window.scrollY:scroller.scrollTop);
  const now=performance.now();
  const prior=scrollPositions.get(scroller)||{y:0,from:0,upTravel:0,lastTime:now};
  const delta=y-prior.y,dt=Math.max(1,now-(prior.lastTime||now));
  if(!delta)return;
  const clamped=scroller.id==='mcqViewport'&&delta<0&&prior.y>maxY&&Math.abs(y-maxY)<2;
  prior.y=y;prior.lastTime=now;
  if(delta<0){prior.from=y;prior.upTravel=(prior.upTravel||0)-delta;}
  else{prior.upTravel=0;if(prior.from==null||prior.from>y)prior.from=y;}
  scrollPositions.set(scroller,prior);
  // Hiding the bars increases the question viewport and clamps scrollTop at
  // the end. That layout change is not an upward gesture.
  if(clamped)return;
  if(nativeScrollTouch){
    clearTimeout(nativeScrollTimer);
    nativeScrollTimer=setTimeout(()=>{nativeScrollTouch=false;},450);
  }
  // A route can take several frames to align a saved passage. Its first
  // scroll must not collapse the bars and signal a gesture to the next one.
  if(!root&&now>scrollIntentUntil&&!touchActive&&!nativeScrollTouch){
    if(scroller===readerScroll&&loadingRoute)return;
    if(delta>0&&(scroller!==readerScroll||now<landingUntil))return;
  }
  if(readingTools?.activeMark&&now<=scrollIntentUntil)readingTools?.dismissMarkBar();
  if(scroller.id==='mcqViewport'&&questionScreenOpen()&&!scroller.matches('.is-directory,:has(.sim-result-breakdown)'))return;
  // The space above the text belongs to the bar. Never leave it empty near the top.
  if(y<=2||delta<0&&y<(lastHeaderHeight||0)){setHeaderHidden(false);postTouchUpTravel=0;return;}
  if(maxY>40&&y>=maxY-2)return;
  if(delta>0){
    postTouchUpTravel=0;
    if(!topBarHidden&&y>16&&y-(prior.from??0)>=16){
      setHeaderHidden(true);expectUserScroll();
    }
    return;
  }
  // Upward scroll (delta < 0): never unhide while a finger is still holding the screen
  // or while Chrome's native touch-pan is active (after touchcancel).
  if(touchActive||nativeScrollTouch)return;
  const recentTouch=now-lastTouchEndTime<700;
  if(recentTouch){
    postTouchUpTravel+=-delta;
    const scrollVel=-delta/dt;
    if(now<=flingUpUntil||(scrollVel>=0.85&&postTouchUpTravel>=90)||postTouchUpTravel>=200){
      setHeaderHidden(false);postTouchUpTravel=0;flingUpUntil=0;
    }
    return;
  }
  // Non-touch (mouse wheel / trackpad / keyboard): ignore small upward nudges;
  // reveal on a deliberate upward return.
  const wheelVel=-delta/dt;
  if((prior.upTravel>=120)||(wheelVel>=0.85&&prior.upTravel>=60)){
    setHeaderHidden(false);prior.upTravel=0;
  }
}
document.addEventListener('touchstart',event=>{
  if(!event.target?.closest?.('#chapterHeader,#appTabs,#bottomSlot,button,a[href],#highlightEditor,input,textarea,select'))expectUserScroll();
  if(event.touches.length===1){
    const t=event.touches[0],now=performance.now();
    clearTimeout(nativeScrollTimer);nativeScrollTouch=false;
    touchActive=true;touchStartY=touchLastY=t.clientY;touchStartX=t.clientX;
    touchStartTime=touchLastTime=now;touchVelY=0;touchMaxMove=0;flingUpUntil=0;postTouchUpTravel=0;
  }
},{capture:true,passive:true});
document.addEventListener('touchmove',event=>{
  if(!event.touches.length)return;
  if(!event.target?.closest?.('#highlightEditor,input,textarea,select'))expectUserScroll();
  const t=event.touches[0],now=performance.now();
  const dy=t.clientY-touchLastY,dt=Math.max(1,now-touchLastTime);
  const instVel=dy/dt;
  touchVelY=dt>120?instVel:(touchVelY*0.45+instVel*0.55);
  touchMaxMove=Math.max(touchMaxMove,Math.hypot(t.clientX-touchStartX,t.clientY-touchStartY));
  touchLastY=t.clientY;touchLastTime=now;
},{capture:true,passive:true});
function handleEdgeTap(clientY,target){
  if(!topBarHidden)return;
  if(target?.closest?.('button,a[href],summary,label,input,textarea,select,[role=button],[role=link],.mcq-actions,.sim-actions,#highlightEditor,#markBar,#fastScroll'))return;
  const now=performance.now();
  if(now-lastEdgeTapAt<40)return;
  const safeTop=(visualViewport?.offsetTop||0)+chapterHeader.clientTop;
  if(clientY<=safeTop+36){lastEdgeTapAt=now;setHeaderHidden(false);}
}
function finishTouch(event){
  if(event.touches.length>0)return;
  if(event.type==='touchcancel'){
    // Chrome cancels DOM touch events when the compositor takes over native pan/scroll.
    // Keep upward wobble suppressed until scrolling settles so hold-and-scroll never unhides bars.
    touchActive=false;nativeScrollTouch=true;flingUpUntil=0;postTouchUpTravel=0;
    clearTimeout(nativeScrollTimer);
    nativeScrollTimer=setTimeout(()=>{nativeScrollTouch=false;},450);
    return;
  }
  const now=performance.now(),t=event.changedTouches?.[0];
  const totalDragDown=t?(t.clientY-touchStartY):(touchLastY-touchStartY);
  const stalePause=now-touchLastTime>120;
  const endVel=stalePause?0:touchVelY;
  const isTap=event.type==='touchend'&&touchMaxMove<10&&(now-touchStartTime)<350;
  touchActive=false;nativeScrollTouch=false;lastTouchEndTime=now;postTouchUpTravel=0;
  if(isTap&&t){handleEdgeTap(t.clientY,event.target);return;}
  const totalDragX=t?Math.abs(t.clientX-touchStartX):0;
  if(event.type==='touchend'&&!isTap&&totalDragDown>totalDragX&&((endVel>=0.55&&totalDragDown>=48)||(endVel>=0.35&&totalDragDown>=160))){
    flingUpUntil=now+700;
    const sc=currentPrimaryScroller();
    const y=sc?(sc===document.scrollingElement?window.scrollY:sc.scrollTop):0;
    if(y>0&&topBarHidden)setHeaderHidden(false);
  }
}
document.addEventListener('touchend',finishTouch,{capture:true,passive:true});
document.addEventListener('touchcancel',finishTouch,{capture:true,passive:true});
document.addEventListener('scroll',event=>{
  const scroller=currentPrimaryScroller();
  if(event.target===document&&scroller===document.scrollingElement)followScroll(scroller,true);
  else if(event.target===scroller)followScroll(scroller);
},true);
window.visualViewport?.addEventListener('scroll',()=>followScroll(document.scrollingElement,true),{passive:true});
document.addEventListener('reader-scroll-bars',event=>setHeaderHidden(event.detail===true));
document.addEventListener('reader-question-navigation',()=>{syncTrailButtons();if(questionScreenOpen())setHeaderHidden(false);});
// Pull-down and a reload that cannot wait both wait for these gestures, editors, open dialogs and file windows.
window.HazzardBusyReading=()=>backupTools?.busy() || readingTools?.readerInputState.stroke?.selecting ||
  !window.getSelection()?.isCollapsed || !!document.querySelector(
    'dialog[open]:not(#panel),.list-sheet[open],[popover]:popover-open,#highlightEditor:not([hidden]),.note-sheet-open,'+
    '#mcqViewport:is([data-timed-exam],[data-timed-paper]):not([hidden]),body.marking');
// Pull down at the top of any screen to reload, in the installed reader and in a browser tab alike.
// Chrome's own pull-to-refresh stays off (html,body overscroll-behavior-y:none), so one pull reloads once.
if(matchMedia('(pointer: coarse)').matches){
  const indicator=document.createElement('div');
  indicator.id='pullRefresh';
  indicator.setAttribute('role','status');
  indicator.hidden=true;
  document.body.append(indicator);
  const threshold=70;
  let pull=null,blockedAtContact=false,refreshing=false,swallowClick=false;
  // A sheet over the page moves by itself.
  const blocked=()=>refreshing||HazzardBusyReading()||!!document.querySelector('#panel[open]:not([data-primary=true])');
  // The screen's own scroller: the nearest ancestor that scrolls vertically, then the page itself. A bar docked over a page
  // (its title, Back to question, the marking tools) belongs to that page: it stands at the top only when the page does.
  function atTop(target){
    const page=currentPrimaryScroller();
    if(page?.scrollTop>0&&!page.contains(target))return false;
    for(let element=target;element&&element!==document.body;element=element.parentElement){
      const style=getComputedStyle(element);
      if(element.scrollWidth>element.clientWidth+1&&/auto|scroll/.test(style.overflowX))return false;
      if(element.scrollHeight>element.clientHeight+1&&/auto|scroll/.test(style.overflowY)&&element.scrollTop>0)return false;
    }
    return (document.scrollingElement?.scrollTop||0)===0;
  }
  function reset(){
    pull=null;
    if(!refreshing&&!indicator.hidden)indicator.hidden=true;
  }
  async function refresh(){
    refreshing=true;window.HazzardDebug?.step('pulled to refresh');
    indicator.textContent='Refreshing…';delete indicator.dataset.said;
    indicator.hidden=false;
    try{
      if(window.HazzardRefresh){
        await window.HazzardRefresh();
        refreshing=false;reset();
        return;
      }
      // The status module may still be loading on a first visit.
      await prepareReaderUpdate();
    }catch(error){
      refreshing=false;
      indicator.dataset.said='';indicator.textContent='Not refreshed · '+HazzardHealth.plain(error,HazzardHealth.trouble.updateSave);
      setTimeout(()=>{if(!refreshing&&!indicator.hidden)indicator.hidden=true;},4000);
      return;
    }
    location.reload();
  }
  // The reader can close a mark editor on pointerdown, before touchstart.
  addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch'&&event.isPrimary)blockedAtContact=blocked();
  },true);
  function tableScrollsSideways(target){
    return ['.table-wrap','.mcq-lab-scroll'].some(selector=>{
      const container=target.closest(selector);
      return container&&container.scrollWidth>container.clientWidth+1;
    });
  }
  addEventListener('touchstart',event=>{
    reset();swallowClick=false;
    const target=event.target;
    if(event.touches.length!==1||blockedAtContact||blocked()||!target.closest?.('main,#panel,#chapterHeader')||
       target.closest('input,textarea,select,[contenteditable=true],#appTabs')||tableScrollsSideways(target)||!atTop(target))return;
    const finger=event.touches[0];
    pull={target,id:finger.identifier,x:finger.clientX,y:finger.clientY,dragging:false,ready:false};
  },{capture:true,passive:true});
  addEventListener('touchmove',event=>{
    if(!pull)return;
    const finger=event.touches[0];
    if(event.touches.length!==1||finger.identifier!==pull.id||blocked()||!atTop(pull.target)){
      reset();return;
    }
    const dx=Math.abs(finger.clientX-pull.x),dy=finger.clientY-pull.y;
    if(!pull.dragging&&Math.max(dx,Math.abs(dy))<6)return;
    if(!event.cancelable||dy<=dx){
      reset();return;
    }
    event.preventDefault();
    // A drag past 6 px is a pull, not a tap on the card, row or link it started on.
    pull.dragging=true;swallowClick=true;
    pull.ready=dy>=threshold;
    if(pull.ready&&indicator.hidden){
      indicator.textContent='Release to refresh';
      delete indicator.dataset.said;
      indicator.hidden=false;
    }else if(!pull.ready&&!indicator.hidden)indicator.hidden=true;
  },{capture:true,passive:false});
  addEventListener('touchend',event=>{
    const finger=event.changedTouches[0];
    const ready=pull?.ready&&finger.identifier===pull.id&&finger.clientY-pull.y>=threshold&&atTop(pull.target)&&!blocked();
    reset();
    if(ready){event.preventDefault();refresh();}
  },{capture:true,passive:false});
  addEventListener('click',event=>{
    if(!swallowClick)return;
    swallowClick=false;event.preventDefault();event.stopImmediatePropagation();
  },true);
  addEventListener('touchcancel',reset,{capture:true,passive:true});
}
// The chapter's name stands over its first paragraph. While it is on the screen the bar above does not repeat it.
function syncChapterName(){
  nameFrame=0;
  const name=currentView==='reader'&&readerScroll.scrollTop<900?copy.querySelector('h1.chapter-canonical-title'):null,box=name?.getBoundingClientRect();
  chapterHeader.classList.toggle('name-on-page',!!box?.height&&box.bottom>chapterHeader.getBoundingClientRect().bottom);
}
function followChapterName(){nameFrame||=requestAnimationFrame(syncChapterName);}
readerScroll.addEventListener('scroll',followChapterName,{passive:true});
new MutationObserver(followChapterName).observe(copy,{childList:true});
readerScroll.addEventListener('scroll',()=>{
  if(mcq?.active||loadingRoute||copy._mounting||currentMode==='questions'||!placeCapablePage())return;
  const now=performance.now();
  if(now<scrollIntentUntil||(now>=landingUntil&&Math.abs(readerScroll.scrollTop-landedScrollTop)>2))userScrolled=true;
  const y=Math.max(0,readerScroll.scrollTop);
  if(!copy.dataset.notLoaded&&currentView==='reader'&&!panel.open&&!media?.zoom.open&&!HazzardRevisionFocus.on())readingPeak.y=Math.max(readingPeak.y||0,y);
   queuePlaceSave(350);
},{passive:true});
readerScroll.addEventListener('toggle',event=>{
  if(event.target?.tagName!=='DETAILS'||!copy.contains(event.target))return;
  if(readingTools.restoredFolds.has(event.target)){
    const value=readingTools.restoredFolds.get(event.target);readingTools.restoredFolds.delete(event.target);
    if(value===event.target.open)return;
  }
  if(readingTools.isRevisionFold(event.target)||readingTools.isStudyCheck(event.target))return;
  if(loadingRoute||restoringDisclosures||copy._mounting||mcq?.active||currentMode==='questions'||!placeCapablePage()||panel.open||media?.zoom.open)return;
  placeDirty=true;userScrolled=true;
   queuePlaceSave(150);
},true);
{
  const cramPane=$('[data-pane="cram"]');
  if(cramPane){
    cramPane.addEventListener('scroll',()=>{
      if(!panel.open||panel.dataset.currentPane!=='cram')return;
      clearTimeout(cramPlaceTimer);cramPlaceTimer=setTimeout(rememberCramPlace,300);
    },{passive:true});
    cramPane.addEventListener('toggle',event=>{
      if(event.target?.tagName!=='DETAILS'||!panel.open||panel.dataset.currentPane!=='cram')return;
      clearTimeout(cramPlaceTimer);cramPlaceTimer=setTimeout(rememberCramPlace,150);
    },true);
  }
}
document.addEventListener('pointerdown',event=>{
  if(event.pointerType==='touch'||!event.isPrimary||event.button!==0)return;
  pointerDownInfo={x:event.clientX,y:event.clientY,t:performance.now(),target:event.target};
},{passive:true});
document.addEventListener('pointerup',event=>{
  if(event.pointerType==='touch'||!pointerDownInfo)return;
  const d=pointerDownInfo;pointerDownInfo=null;
  if(Math.hypot(event.clientX-d.x,event.clientY-d.y)<10&&performance.now()-d.t<350){
    handleEdgeTap(event.clientY,event.target);
  }
},{passive:true});

addEventListener('pagehide',()=>{copy._drugsRemember?.();rememberPlace();rememberCramPlace();});
readerScroll.addEventListener('scrollend',()=>copy._drugsRemember?.());
document.addEventListener('visibilitychange',()=>{if(document.hidden){rememberPlace();rememberCramPlace();}else readingTools?.resyncHighlights()});
function bookmarkAtPlace(p){return readJSON(BOOKMARK_KEY,[]).find(b=>b.kind!=='table'&&b.chapter===p.chapter&&(p.unit?b.unit===p.unit&&(!b.snippet||b.snippet===p.snippet):Math.abs(b.ratio-p.ratio)<0.001))}
function bookmarkContext(){
  if(!$('#reader').hidden&&readingPage&&!copy.dataset.notLoaded)return readingTools.currentPlace();
  if(liveNotebookPlace&&liveNotebookPlace.chapter===cid&&readingPage)return liveNotebookPlace;
  return readJSON(PLACE_KEY,{}).last||null;
}
function syncBookmark(){
  const place=bookmarkContext();
  $('#bookmark').hidden=!place||!!bookmarkAtPlace(place);
}
$('#bookmark').onclick=()=>{
  const place=bookmarkContext();
  if(!place||bookmarkAtPlace(place)){syncBookmark();return;}
  if(writeJSON(BOOKMARK_KEY,[place,...readJSON(BOOKMARK_KEY,[])])){window.HazzardDebug?.study?.bookmark(place);showSaved();refreshSavedPlaces();}
  else flash(HazzardHealth.trouble.bookmarkSave);
};
// Refresh open saved places after another tab or a restored page changes storage.
function refreshSavedPlaces(){if(panel.open&&panel.dataset.currentPane==='notebook')notebook?.renderNotebook();syncBookmark();refreshResume()}
addEventListener('storage',e=>{if(e.key===BOOKMARK_KEY||e.key===null){refreshSavedPlaces();media?.paintTableBookmarks();}});
addEventListener('pageshow',e=>{if(e.persisted)refreshSavedPlaces()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSavedPlaces()});
// Home follows the last chapter actually read, across chapters.
// The questions left in a Next questions set (or a Bonus set from before it): it stays open across day changes until
// each is answered, here or on another screen since it was drawn.
function nextSetLeft(batch){
  if(!batch||batch.overdue||!(batch.next||batch.day===HazzardReview.day()))return 0;
  const saved=batch.next?HazzardMCQ.readStore().answers:{};
  return batch.ids.filter(id=>{
    const given=saved[HazzardMCQ.currentId(id)];
    return !batch.answers[id]?.checked&&!(given?.checked&&given.at>=(batch.at||0));
  }).length;
}
// The set still open, as the screen state to go on from.
function openNextSet(){
  const state=HazzardScreenResume.tabVisit('bonus')?.state,left=nextSetLeft(state?.bonusBatch);
  return left?{state,left}:null;
}
const TODAY_LINE_KEY='hazzard-today-line-v1';
let cacheTodayLine=false;
// A restored backup changes the count: the old line is not shown again.
addEventListener('hazzard-notebook-restored',()=>{cacheTodayLine=true;try{localStorage.removeItem(TODAY_LINE_KEY);}catch{}});
// Home does not count the day. It reads the line the last study action of the day left.
function paintHomeToday(){
  const line=readJSON(TODAY_LINE_KEY,null);
  $('#homeTodayDone').hidden=!(line?.day===HazzardReview.day()&&/^Done/.test(line.label));
}
function paintTodayProgress(daily){
   const left=daily?.left??null;
   const done=left===0;
   // The finished card gives the score that its result gives.
   const label=left===null?HazzardHealth.trouble.openQuestions:done&&daily.total?'Done · '+daily.right+' / '+daily.total+' right':left+' of '+daily.total+' left';
  const overdue=window.HazzardMCQ?.overdueLine?.(daily?.overdue||0)||'';
  // Update and offline reload are reads. Only a study action changes the cold-start hint.
  if(daily&&cacheTodayLine){
    cacheTodayLine=false;
    const line=JSON.stringify({day:HazzardReview.day(),label,done});
    if(localStorage.getItem(TODAY_LINE_KEY)!==line)try{localStorage.setItem(TODAY_LINE_KEY,line);}catch{}
  }
  paintHomeToday();
  const link=$('.practice-today [data-review-link]');
  if(link){
    const count=link.querySelector('[data-practice-due]');
    const text=left>0?label+' · Stop anytime':label;
    if(count.textContent!==text)count.textContent=text;
    link.classList.toggle('nothing-due',done);
    // Under the Practice Today card: "Overdue reviews · N" with Spread them out, gone when nothing is overdue.
    const line=link.nextElementSibling?.matches('[data-today-overdue]')?link.nextElementSibling:null;
    if(line&&line.dataset.todayOverdue!==String(daily?.overdue||0))line.remove();
    if(overdue&&!link.nextElementSibling?.matches('[data-today-overdue]'))link.insertAdjacentHTML('afterend',overdue);
  }

}
addEventListener('hazzard-today-progress',event=>paintTodayProgress(event.detail));
// The test or past paper stopped last opens where it was left, and its clock goes on from there.
const timeLeftLabel=seconds=>{
  const minutes=Math.floor(seconds/60),hours=Math.floor(minutes/60);
  // One piece: a phone line never leaves "left" alone below it.
  return ((hours?hours+' h'+(minutes%60?' '+minutes%60+' min':''):minutes?minutes+' min':'Under 1 min')+' left').replaceAll(' ','\u00a0');
};
async function refreshPracticeRows(){
  // Once a day: gone when today's ten are done.
  $('#practiceNewCards').hidden=HazzardScreenResume.get('new-cards')===HazzardReview.day();
  const row=$('#practicePaused');let paused=null;
  try{
    const test=HazzardMCQ.stoppedTest(),paper=HazzardExamAttempts.paused();
    if(paper&&!(test?.at>paper.at)){
      const [year,month]=paper.sitting.split('-');
      paused={...paper,name:month+' '+year,href:'?chapter=mock&simulation=1'};
    }else if(test)paused={...test,name:'Timed test',href:'?chapter=mock&run=1'};
  }catch{/* An unreadable attempt explains itself on its own page. */}
  row.hidden=!paused;
  if(paused){row.href=paused.href;row.dataset.pausedAt=paused.at;row.querySelector('strong>span').textContent=HazzardMCQ.dotted('Paused: '+paused.name+' · '+timeLeftLabel(paused.left));}
}
$('#practicePaused').onclick=event=>{
  if(event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  event.preventDefault();router.go(event.currentTarget.href,{state:{resumePaused:Number(event.currentTarget.dataset.pausedAt)}});
};
for(const name of ['focus','pageshow','storage','hazzard-review-day','hazzard-notebook-restored'])addEventListener(name,refreshPracticeRows);
let todayProgressLoad;
let reviewRefreshTimer=0;
function scheduleReviewRefresh(){
  clearTimeout(reviewRefreshTimer);
  reviewRefreshTimer=setTimeout(()=>window.requestIdleCallback?requestIdleCallback(refreshReview,{timeout:400}):refreshReview(),0);
}
function refreshReview(){
  try{
    if(HazzardMCQ.publishTodayProgress())return;
    // A settings visit alone has no visible count. Practice requests the
    // current set on entry. A restore or study action still refreshes the hint.
    if(!cacheTodayLine&&(!panel.open||panel.dataset.currentPane!=='practice'))return;
    todayProgressLoad??=Promise.all([HazzardStudyHome.catalog(),HazzardMCQ.loadAliases()])
      .then(([items])=>HazzardMCQ.publishTodayProgress(items))
      .catch(()=>paintTodayProgress(null)).finally(()=>{todayProgressLoad=null;});
  }catch{paintTodayProgress(null);}
}
for(const eventName of ['hazzard-reader-ready','focus','pageshow','hazzard-review-day','hazzard-practice-settings-change','hazzard-review-change','hazzard-plan-change'])addEventListener(eventName,scheduleReviewRefresh);
addEventListener('hazzard-answers-saved',refreshQuestionMenus);
for(const name of ['hazzard-answers-saved','hazzard-today-reset','hazzard-review-day'])addEventListener(name,()=>{
  cacheTodayLine=true;
  refreshReview();
});
addEventListener('storage',event=>{
  if(!event.key||event.key===HazzardMCQ.KEY)refreshQuestionMenus();
  if(!event.key||[HazzardReview.KEY,HazzardMCQ.KEY,HazzardMCQ.LOG_KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.SETTINGS_KEY,HazzardMCQ.CURSORS_KEY].includes(event.key))refreshReview();
});

function refreshResume(){
  if($('#desk').hidden||panel.open||document.body.classList.contains('flashcards-open'))return;
  paintHomeToday();
  const readingPlace=readJSON(PLACE_KEY,{}),last=readingPlace.last;
  const chapterExists=id=>readingChapterId(id)&&(!manifestLoaded||manifestChapters.some(c=>String(c.number)===id));
  const places=Object.values(readingPlace.chapters||{}).filter(p=>p?.chapter&&chapterExists(String(p.chapter))).sort((a,b)=>(b.at||0)-(a.at||0));
  const progress=Object.entries(readJSON(READING_KEY,{}).chapters||{}).find(([id,p])=>chapterExists(id)&&(p?.read||p?.ratio>0));
  const saved=last&&chapterExists(last.chapter)?last:places[0]||(progress?{chapter:progress[0]}:null);
  const base=saved?baseChapterId(saved.chapter):chapterExists(lastChapterContext)?baseChapterId(lastChapterContext):null;
  const homeChapterTitle=(chapter,key,fallback,numbered=true)=>harrisonLesson(chapter)?notebookTitle(chapter,'',numbered):
    key==='law'?'Israeli law':manifestChapters.find(c=>String(c.number)===key)?.title||fallback||notebookTitle(key);
  const resume=$('#resume'),card=$('.dashboard-resume');card.hidden=!saved;
  if(saved){
    resume.href='?chapter='+encodeURIComponent(saved.chapter)+'&resume=1';
    const title=homeChapterTitle(saved.chapter,base,saved.title);
    const mode=base==='articles'||harrisonLesson(saved.chapter)?'Summary':String(saved.chapter)===base?'Book':
      HazzardRevisionFocus.requested(new URL(resume.href),saved.chapter)?'Revision':'Summary';
    const label=card.querySelector('.eyebrow');label.hidden=!/^\d+$/.test(base)||pageBeside.has(base);
    label.textContent=label.hidden?'':'Ch. '+base+' · '+mode;
    $('#resumeTitle').textContent=title;$('#resumeTitle').hidden=false;
     resume.querySelector('.resume-actions').innerHTML=HazzardIcon('play')+'<span>Resume</span>';
    resume.ariaDescription=label.hidden?mode:null;
  }
  // The last days before the exam only: 3 days left through the exam day.
  const days=HazzardPlan.daysLeft(),numbers=$('#homeKeyNumbers');
  numbers.hidden=days===null||days>3;
  if(!numbers.hidden)numbers.querySelector('[data-exam-days]').textContent=days?'Exam in '+days+(days===1?' day':' days'):'Exam is today';
  const shelf=$('#homeRecent'),list=shelf.querySelector('ul'),seen=new Set(saved?[base]:[]),rows=[];
  shelf.querySelector('h2').textContent=saved?'Recently read':'Start with these chapters';
  const suggestions=saved?places:manifestData.order.map(id=>({chapter:String(id)+'s'}));
  for(const {chapter,title} of suggestions){
    if(!chapterExists(chapter))continue;
    const key=baseChapterId(String(chapter));if(seen.has(key))continue;seen.add(key);
    const li=document.createElement('li'),a=document.createElement('a');
    a.href='?chapter='+encodeURIComponent(chapter)+(saved?'&resume=1':'&focus=full');
    const label=document.createElement('small');label.textContent=pageBeside.has(key)?'':/^\d+$/.test(key)?'Ch. '+key:key==='law'?'Law':key==='articles'?'Art.':harrisonLesson(chapter)?'Harrison '+harrisonLesson(chapter):'';
    a.append(label,document.createTextNode(' '+homeChapterTitle(chapter,key,title,false)));
    li.append(a);rows.push(li);if(rows.length===3)break;
  }
  list.replaceChildren(...rows);shelf.hidden=!rows.length;
  refreshBackupStatus();
  HazzardStudyHome.refresh().then(rememberAfterRender);
}
const LAST_BACKUP_KEY='hazzard-last-backup-v1',BACKUP_SENT_KEY='hazzard-backup-sent-v1',WEEK=7*86400000;
const homeStores=new Set([LAST_BACKUP_KEY,BACKUP_SENT_KEY,PLACE_KEY,BOOKMARK_KEY,READING_KEY,HazzardMCQ.KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.LOG_KEY,HazzardMCQ.SETTINGS_KEY,HazzardReview.KEY,HazzardPlan.KEY]);
addEventListener('storage',event=>{if(event.key===null||homeStores.has(event.key))refreshResume()});
for(const name of ['hazzard-review-day','hazzard-review-change','hazzard-practice-settings-change','hazzard-plan-change','focus'])addEventListener(name,refreshResume);
// The last backup, read once for the Backup card: the more recent of the last sent backup
// and the last saved file, with its kind. The line on Home counts from it.
function lastBackup(){
  const exported=Number(localStorage.getItem(LAST_BACKUP_KEY))||0,receipt=readJSON(BACKUP_SENT_KEY,null);
  const sent=Number(receipt?.at)||0,at=Math.max(sent,exported);
  return {sent,at,kind:!at?null:sent>=exported?'sent':'file',receipt};
}
function refreshBackupStatus(){
  const line=$('#homeBackup');
  try{
    const {at}=lastBackup(),now=Date.now();
    // With no backup at all, wait until a week of real work would be lost.
    const grades=at?[]:Object.values(readJSON(HazzardMCQ.KEY,{}).answers||{});
    line.hidden=at?now-at<=WEEK:!(grades.length>=20&&grades.some(a=>a.at>0&&now-a.at>=WEEK));
    line.firstElementChild.textContent=at?'Last backup file: '+HazzardReview.date(at).split('-').reverse().join('.'):'No backup file yet';
  }catch{line.hidden=true;}
}
$('#homeBackup button').onclick=()=>loadBackup().then(backup=>backup.saveFile())
  .catch(error=>notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.backupTools)));
$('#homeGuide').addEventListener('click',()=>{guideOpened=true;saveDisplay();});
// ---------- practice ----------

refreshLibraryMarks();
addEventListener('pageshow',event=>{if(event.persisted)refreshLibraryMarks();});
addEventListener('storage',event=>{if(event.key===READING_KEY||event.key===null)refreshReadState(cid);if([READING_KEY,DRILL_KEY,MOCK_KEY,MISSED_KEY].includes(event.key))refreshLibraryMarks();});
syncTabs();
// Notebook backups still round-trip legacy opaque values. No timer runs or creates a store.
const removals=HazzardStorage.removals;
const backupPopovers=typeof HTMLElement.prototype.showPopover==='function'&&typeof HTMLElement.prototype.hidePopover==='function';
const dropHint=$('#backupDropHint'),backupNotice=$('#backupNotice');
if(backupPopovers){for(const el of [dropHint,backupNotice]){el.setAttribute('popover','manual');el.hidden=false}}
function hideBackupNotice(){if(backupPopovers)backupNotice.hidePopover();else backupNotice.hidden=true}
let backupNoticeTimer;
function notebookStatus(message){
  const node=$('#backupStatus'),notice=$('#backupNotice');
  node.textContent=message;node.hidden=!message;
  // The study log keeps how a save, a restore or a step back ended, not only the tap.
  if(!message.endsWith('…'))window.HazzardDebug?.step?.('backup result',(message||'Saved.').split(/(?<=[.!?])\s/)[0].slice(0,90));
  clearTimeout(backupNoticeTimer);hideBackupNotice();
  if(!message)return;
  const rect=node.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  if(!node.contains(document.elementFromPoint(x,y))){
    notice.textContent=message;
    if(backupPopovers)notice.showPopover();
    else{(document.querySelector('dialog:modal')||document.body).append(notice);notice.hidden=false}
    backupNoticeTimer=setTimeout(hideBackupNotice,8000);
  }
  viewport();
}

let backupLoaded,backupTools;
function loadBackup(){
  return backupLoaded ||= scripts(['reader-backup','reader-text-key']).then(()=>backupTools=HazzardCreateBackup({
    $, PLACE_KEY, BOOKMARK_KEY, READING_KEY, CHAPTER_SORT_KEY, panel, settingsParts, applyDisplay, readDisplay, applyNoteDraft, flushPendingNote, refreshLibraryMarks, refreshResume, LAST_BACKUP_KEY, BACKUP_SENT_KEY, lastBackup, refreshBackupStatus, removals, DRILL_KEY, MISSED_KEY, MOCK_KEY, notebookStatus, settingsPage, sectionTitle, scrollPositions, setHeaderHidden,
    get mcq(){return mcq;},
    get size(){return size;},
    get notebook(){return notebook;},
    get noteDrafts(){return noteDrafts;}
  })).catch(error=>{backupLoaded=null;throw error;});
}
$('#notebookBackupFile').onchange=event=>loadBackup().then(backup=>backup.restoreFile(event))
  .catch(error=>notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.backupTools)));

const draggingFiles=event=>event.dataTransfer?.types.includes('Files');
function hideDropHint(){if(backupPopovers)dropHint.hidePopover()}
for(const type of ['dragenter','dragover'])addEventListener(type,event=>{
  if(!draggingFiles(event))return;
  event.preventDefault();event.dataTransfer.dropEffect='copy';if(backupPopovers)dropHint.showPopover();
});
addEventListener('dragleave',event=>{if(!event.relatedTarget)hideDropHint()});
addEventListener('dragend',hideDropHint);addEventListener('blur',hideDropHint);
addEventListener('drop',event=>{
  if(!draggingFiles(event))return;
  event.preventDefault();hideDropHint();
  const files=event.dataTransfer.files;
  const file=files[0];
  if(files.length!==1||!(/\.(?:json|txt)$/i.test(file.name)||file.type==='application/json'||file.type==='text/plain')){
    notebookStatus('Drop one Hazzard notebook backup (.json or .txt).');return;
  }
  if($('#restoreNotebook').disabled){notebookStatus(HazzardHealth.trouble.busyRestore);return}
  const transfer=new DataTransfer();transfer.items.add(file);
  loadBackup().then(()=>{
    if($('#restoreNotebook').disabled){notebookStatus(HazzardHealth.trouble.busyRestore);return;}
    const picker=$('#notebookBackupFile');picker.files=transfer.files;
    picker.dispatchEvent(new Event('change',{bubbles:true}));
  }).catch(error=>notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.backupTools)));
});

let chapterReader;
function loadChapter(){
  return chapterReader || Promise.all([loadPassages(),HazzardLoadScript('js/reader-chapter.js')]).then(()=>chapterReader ||= HazzardCreateChapter({
    $, readerScroll, chapterHeader, markBar, findBar, panel, currentPrimaryScroller, readingChapterId, expectUserScroll, setHeaderHidden, readingTools,
    get scrollingByTouch(){return touchActive||nativeScrollTouch;},
    get currentView(){return currentView;},
    get readingPage(){return readingPage;},
    get readerScrollExtent(){return readerScrollExtent;},
    bookContextScore:passages.bookContextScore, bookTextIndex:passages.bookTextIndex, flash, installTableViewer:(...args)=>media.installTableViewer(...args), landOnMatch:readingTools.landOnMatch, macroYield, readHighlights, resolveRangeInIndex:passages.resolveRangeInIndex, restoreChapterHighlights:readingTools.restoreChapterHighlights, resyncHighlights:readingTools.resyncHighlights, textIndex:passages.textIndex, updateStorageNotice, wrapIndexRange:passages.wrapIndexRange,
    get cid(){return cid;},
    get copy(){return copy;},
    get highlightHistory(){return highlightHistory;},
    get rangeMarks(){return readingTools.rangeMarks;},
    get unitMap(){return unitMap;},
    get unplacedRanges(){return readingTools.unplacedRanges;}
  }));
}

function hasReadingPlace(place){
  return !!(place?.unit||place?.snippet||place?.readingAnchor||place?.readerY>0||place?.ratio>0);
}
async function resumeReadingPlace(place,reload=false){
  readingTools.restoreOpenDisclosures(copy,place.open||[],place.closed||[]);
  if(hasReadingPlace(place)){
    // On cold open the first font swap can move the saved line after
    // it was measured. Wait only for an actual position restoration.
    const article=copy,href=location.href;
    // Lay out the actual saved passage and fonts without first painting the
    // chapter opening. The old article must never unmask a later navigation.
    article.dataset.restoringPlace='';
    try{
      await new Promise(requestAnimationFrame);
      await document.fonts.ready;
      if(article!==copy||location.href!==href)return;
      await readingTools.goToPlace(place,true);
      // A page opened again shows its title and tabs over the line where he stopped. They go when he reads on.
      if(!reload&&topBarHidden&&readerScroll.scrollTop>0){
        setHeaderHidden(false);
        readerScroll.scrollTop-=readingTopEdge()-readerScroll.getBoundingClientRect().top;
        markReadingLanding();
        window.HazzardDebug?.expectScroll(readerScroll,landedScrollTop,'saved place');
      }
    }finally{delete article.dataset.restoringPlace;}
  }else{scrollReadingTo(0);landedScrollTop=0;}
}

function setQuestionHeader(name,searchable){
  if(statisticsTitle||currentView!=='reader'||panel.open)return;
  chapterHeader.dataset.questionSearch=searchable?'available':'hidden';
  if(searchable)nameSearch('Find questions');
  if(!name)return;
  const title=$('#chapterHeaderTitle');
  title.textContent=title.title=name;title.setAttribute('aria-label',name);
  setPageTitle(name);
}
function questionImages(){
  return Promise.all([
    HazzardLoadScript('js/question-images.js'),
    HazzardAnswerHighlights.items().length?HazzardLoadScript('js/answer-passage-aliases.js').catch(()=>{}):null
  ]);
}
function mountQuestionView(chapter,readOnlyChapter,resumeView,restoringScreen){
  const mcqCss=document.querySelector('link[href="css/mcq.css"]');if(mcqCss&&mcqCss.media!=='all')mcqCss.media='all';
  const owner=chapter==='mock'&&new URL(location.href).searchParams.get('simulation')==='1'?HazzardSimulation:HazzardMCQ;
  return owner.mount({chapter,readOnlyChapter,resumeView,restoringScreen,
    preparePaper:()=>Promise.all([scripts([...readerQuestionBody,'practice-directory']),questionImages()]),viewport:$('#readerViewport'),readerScroll,onHeader:setQuestionHeader,
    openNextSet,nextChapterQuestions,
    onShow:()=>{scrollIntentUntil=0;closeStatistics();readingTools?.dismissMarkBar();setHeaderHidden(false)},
    onNotes:()=>{delete chapterHeader.dataset.questionSearch;scrollIntentUntil=0;syncMarkingUI();closeStatistics();setHeaderHidden(false);},openImage:media.openZoom});
}
// Updates use the existing synchronous saves and wait for their snapshot queue.
async function prepareReaderUpdate(){
  flushPendingNote();
  if(mcq?.flushErrorRule?.()===false)throw Error(HazzardHealth.trouble.updateNote);
  await window.HazzardFlashcards?.flush();
  mcq?.remember();
  mcq?.save();
  if(noteFailures.size)throw Error(HazzardHealth.trouble.updateNote);
  if(mcq?.hasUnsaved||highlightSaveFailed||displaySaveFailed)throw Error(HazzardHealth.trouble.unsavedUpdate);
  if(!copy.dataset.notLoaded&&rememberPlace()===false)throw Error(HazzardHealth.trouble.updateSave);
  await HazzardStorage.flush();
  HazzardStorage.invalidateStudyValues();
  if(HazzardStorage.status.snapshotError&&HazzardStorage.snapshotsAvailable!==false)throw Error(HazzardStorage.status.snapshotError);
};
addEventListener('hazzard-place-recovered',()=>refreshRecoveredReader(PLACE_KEY));
function refreshRecoveredReader(key){
  if(homeStores.has(key))refreshResume();
  if(key===HazzardPlan.KEY)dispatchEvent(new Event('hazzard-plan-change'));
  if(key===HazzardFlashcardStore.KEY)dispatchEvent(new Event('hazzard-flashcards-change'));
  if(key===HazzardAnswerHighlights.KEY){dispatchEvent(new Event('hazzard-answer-highlights-change'));refreshSavedPlaces();readerRecovery();return;}
  if(key===HazzardMCQ.SETTINGS_KEY)HazzardMCQ.refreshSettings();
  if([DRILL_KEY,MOCK_KEY,MISSED_KEY,removals.key].includes(key)){
    refreshLibraryMarks();
  }
  if([PLACE_KEY,BOOKMARK_KEY,READING_KEY,removals.key].includes(key)||key.startsWith('stage-a-highlights-v1:')){
    readingTools?.resyncHighlights();refreshSavedPlaces();refreshLibraryMarks();
    if(key===PLACE_KEY){
      const p=readJSON(PLACE_KEY,{}).chapters?.[cid];
      if(readingTools&&p){if(cid==='drugs')HazzardLoadScript('js/drug-index.js').then(()=>HazzardDrugs.restorePlace(copy,p.open||[])).then(()=>readingTools.goToPlace(p,true));else{readingTools.restoreOpenDisclosures(copy,p.open||[],p.closed||[]);readingTools.goToPlace(p,true);}}
    }
  }
  readerRecovery();
  if(window.HazzardStats?.active&&$('#statsViewport')&&!$('#statsViewport').hidden)HazzardStats.open($('#readerViewport'));
}
document.addEventListener('click',async event=>{
  const button=event.target.closest('[data-storage-snapshot],[data-storage-file],[data-storage-fresh]');if(!button)return;
  if(button.hasAttribute('data-storage-snapshot')){
    setButtonUnavailable(button,'Restoring the local snapshot…');
    try{await HazzardStorage.restoreSnapshot(button.dataset.storageSnapshot);refreshRecoveredReader(button.dataset.storageSnapshot);mcq?.sync();}
    catch(error){flash(HazzardHealth.plain(error,HazzardHealth.trouble.copyLost));}
    finally{setButtonUnavailable(button);}
  }
  else if(button.hasAttribute('data-storage-file'))$('#notebookBackupFile').click();
  else{try{HazzardStorage.startFresh(button.dataset.storageFresh);refreshRecoveredReader(button.dataset.storageFresh);mcq?.sync();}catch{flash(HazzardHealth.trouble.fresh);}}
});
const wideReader=matchMedia('(min-width:1200px)');
function syncQuestionReturn(){
  const strip=!wideReader.matches&&readerActions.querySelector('#edgeSections');
  window.HazzardEvidence?.backControl(strip?readerActions:appTabs);
}
wideReader.addEventListener('change',syncQuestionReturn);
const snippetDirection=text=>HazzardChapterContent.textDir(text);
const notebookBaseChapter=id=>/^(?:\d+|law)s$/.test(id)?id.slice(0,-1):String(id);
addEventListener('keydown',e=>{if(['Tab','Enter',' ','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Escape','Home','End','PageUp','PageDown'].includes(e.key))document.documentElement.dataset.keyboardNavigation='';},true);
addEventListener('pointerdown',()=>{delete document.documentElement.dataset.keyboardNavigation;},true);
function notebookElement(tag,className,text){
  const result=document.createElement(tag);
  if(className)result.className=className;
  if(text!==undefined)result.textContent=text;
  return result;
}
// Summary IDs, question assignments, lessons and citations share one
// edition-aware lookup. A topic tag is not a chapter number.
function harrisonChapter(ch,title=''){
  const id=/^(?:H(\d+)s?|ima-harrison-(\d+)e-ch(\d+)(?:-cited-pages)?)$/i.exec(ch);
  const named=/^Harrison\s+(?:(\d+)e\s*(?:·\s*)?)?ch\.?\s*(\d+)(?:\s*[-–—:·,]\s*(.+))?$/i.exec(title.trim());
  if(!id&&!named)return null;
  const edition=id?.[2]||named?.[1]||'22',number=id?.[1]||id?.[3]||named[2];
  const name=manifestData.harrisonTitles?.[edition]?.[number]||named?.[3];
  return {edition,number,name};
}
function notebookTitle(ch,title='',includeNumber=true){
  ch=String(ch);
  if(ch==='law')return 'Israeli law';
  if(ch==='articles')return 'Required articles';
  if(ch==='unassigned')return 'Without a chapter';
  const h=harrisonChapter(ch,title||'');
  if(h){
    if(!includeNumber&&h.name)return h.name;
    return (h.edition==='22'?'Harrison':'Harrison '+h.edition+'e')+' ch. '+h.number+(h.name?' · '+h.name:'');
  }
  const chapter=orderedChapters.find(c=>String(c.number)===ch);
  return chapter?(pageBeside.has(ch)?'':'Ch. '+ch+' · ')+chapter.title:title||ch;
}
// Add names only to the displayed source, after citation deduplication.
// Positions in the stored reference, the mark index and links stay intact.
function nameHarrisonReferences(row,sitting=''){
  const text=row.textContent;
  if(!/Harrison/i.test(text)||row.querySelector('[data-reader-metadata="chapter-name"]'))return;
  const additions=[];
  let edition;
  for(const m of text.matchAll(/\b(Harrison|Hazzard|Ham[’']s)(?:[’']s Principles of Internal Medicine,?)?(?:\s+(2\d)(?:e|nd ed\.?|st ed\.?|th ed\.?))?|\bCh(?:ap(?:ter)?)?s?\.?\s*(\d{1,3}(?:(?:,\s*|\s+(?:and|\+|&)\s+)\d{1,3}(?!\d))*)(?!\d)/gi)){
    if(m[1]){
      // The unversioned 2024 and 2025 paper locators use the earlier numbering.
      edition=m[1].toLowerCase()==='harrison'?m[2]||(/^202[45]-/.test(sitting)?'21':'22'):null;
      continue;
    }
    if(!edition)continue;
    for(const n of m[3].matchAll(/\d+/g)){
      const name=manifestData.harrisonTitles?.[edition]?.[n[0]];
      const end=m.index+m[0].length-m[3].length+n.index+n[0].length;
      if(!name||text.slice(end).replace(/^[\s·,–—:(-]+/,'').startsWith(name))continue;
      additions.push({end,name});
    }
  }
  if(!additions.length)return;
  const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);
  let offset=0;
  while(walker.nextNode()){
    const node=walker.currentNode;
    for(const entry of additions)if(entry.end>offset&&entry.end<=offset+node.length){
      entry.node=node;entry.index=entry.end-offset;
    }
    offset+=node.length;
  }
  for(const {node,index,name} of additions.reverse()){
    const label=notebookElement('bdi','',' ('+name+')');
    label.dataset.readerMetadata='chapter-name';label.dir='ltr';
    node.splitText(index).before(label);
  }
}
window.HazzardChapterLabel=Object.assign(notebookTitle,{
  harrison:harrisonChapter,references:nameHarrisonReferences,
  // The Harrison chapters of the syllabus for everyone; the others belong to the basic track only.
  requiredHarrison:new Set([26,382,387,433,436,437,438,439,458,459].map(String)),
  syllabus:chapter=>excludedSyllabusChapters.has(baseChapterId(chapter))?syllabusLabel:''
});
function notebookQuestionGroup(q,articles,sources){
  if(!q)return ['unassigned','Questions without a chapter'];
  const ch=String(q.chapter||'');
  if(/^\d+$/.test(ch))return [ch,notebookTitle(ch)];
  if(q.law||q.sourceType==='Law'||ch==='law')return ['law',notebookTitle('law')];
  if(articles.has(q.id)||q.suppliedArticle||q.sourceType==='Article'){
    const card=sources.get(q.id);
    if(card)return ['article:'+card.id,'Article · '+card.title];
    const citation=String(q.ref||q.source||'Required reading');
    const title=/\bStroke Rehabilitation Clinician Handbook 2020\b/i.test(citation)?'Stroke Rehabilitation Clinician Handbook 2020':citation.split(/\s+·\s+|\s+(?:pp?\.|pages?)\s*\d/i)[0].replace(/[.,:\s]+$/,'');
    return ['article:'+title,'Article · '+title];
  }
  if(ch)return [ch,notebookTitle(ch,q.chapterTitle)];
  return ['unassigned','Questions without a chapter'];
}
async function loadNotebookChunks(ids){
  const rows=ids.filter(id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)).map(id=>({id}));
  if(!rows.length)return new Map();
  await scripts(['question-data']);
  await HazzardQuestionData.loadStems(rows);
  return new Map(rows.map(q=>[q.id,q]));
}
function scrollFromReadingGutter(event){
  if(event.defaultPrevented||event.ctrlKey||event.shiftKey||readerScroll.hidden||readerScroll.inert||panel.open||media?.zoom.open)return;
  const {deltaMode,deltaY,deltaX}=event;
  if(!deltaY||Math.abs(deltaX)>Math.abs(deltaY))return;
  const unit=deltaMode===1?(parseFloat(getComputedStyle(readerScroll).lineHeight)||16):deltaMode===2?readerScroll.clientHeight:1;
  event.preventDefault();
  clearLanding();
  readerScroll.scrollBy({top:deltaY*unit,behavior:'instant'});
}

let companion;
function loadCompanion(){
  return companion || HazzardLoadScript('js/reader-companion.js').then(()=>companion ||= HazzardCreateCompanion({
    $, panel, readerScroll, readingTopEdge, wideReader,
    get cid(){return cid;},
    get copy(){return copy;},
    get currentMode(){return currentMode;},
    get currentView(){return currentView;},
    get manifestChapters(){return manifestChapters;},
    get readingPage(){return readingPage;},
    get statisticsTitle(){return statisticsTitle;}
  }));
}

const articleCache=new Map(),maxCachedArticles=5;
let mountedId=null,questionRoute='',activeURL='';
function evictCachedArticle(key){
  const old=articleCache.get(key);if(!old)return;
  articleCache.delete(key);
  if(old.copy&&old.copy!==copy){old.copy._cachedInReader=false;old.copy._disposeEvidence?.();}
}
function disposeQuestions(){
  delete chapterHeader.dataset.questionSearch;
  if(mcq){mcq.dispose?.();mcq=null;}$('#mcqViewport')?.remove();
  readerScroll.hidden=false;readerScroll.style.visibility='';readerScroll.inert=false;questionRoute='';
}
function leaveRoute(){
  flushPendingNote();readingTools?.clearEraseMode();
  readingTools?.visiblePlates.disconnect();
  if(!activeURL)return;
  copy._drugsRemember?.();
  if(panel.open&&panel.dataset.currentPane==='cram')rememberCramPlace();
  if(mcq?.active){mcq.remember?.();mcq.save?.();}
  else if(currentView==='reader'&&!panel.open&&placeCapablePage()&&currentMode!=='questions'){rememberPlace();lastReaderY=readerScroll.scrollTop;}
  const snapshot=captureRouteSnapshot(activeURL);
  rememberTabVisit(snapshot);
  return snapshot;
}
// A focused Harrison lesson and the full list share the articles route.
function scripts(names){
  return Promise.all(names.map(name=>HazzardLoadScript('js/'+name+'.js')));
}
function loadReadingModules(study=true){
  return scripts([...readerContentNames,...readerBookNames,'flashcard-reading','changed-questions',...(study?['memory-aids','cram']:[])]);
}
// A diagram and its text fallback have different heights. Finish the diagrams on
// this reading surface before measuring folds or landing on a saved sentence.
async function prepareChapterDiagrams(article){
  if(!article.querySelector('pre:not([hidden])>code:is(.language-flow,.language-chart)'))return;
  try{
    await HazzardLoadScript('js/study-diagrams.js');
    if(article===copy&&article.isConnected)HazzardDiagrams.mount(article);
  }catch{/* Keep the original text if drawing is unavailable. */}
}
// Display the chapter's own summary units in either view. Only a reader tap saves a preference.
const HazzardRevisionFocus=window.HazzardRevisionFocus=(()=>{
  function on(){return copy?.dataset.summaryMode==='quick';}
  function hides(node){return !!node?.closest?.(on()?'[data-reading-full-only]':'[data-reading-quick-only]');}
   function sync(want){
     const previous=copy?.dataset.summaryMode;
     if(want||previous==='quick')readingTools.restoreRevisionDisclosures(copy,want);
     window.HazzardReading?.mode(copy,want);
     if(copy?.isConnected&&copy.dataset.summaryMode!==previous)readingTools?.bindChapterSections();
   }
   function requested(url,chapter){
     if(!/^(?:\d+s|laws)$/.test(chapter)||url.searchParams.get('view')==='questions')return false;
     if(String(copy?.dataset.chapterId)===chapter){
       const hash=routeAnchor(url),mark=hash.startsWith('hl-')?readingTools.unitParts(hash.slice(3))[0]:null;
       const target=mark||(hash?copy.querySelector('#'+CSS.escape(hash)):null);
       if(target?.closest('[data-reading-quick-only]'))return true;
       if(mark?.closest('[data-reading-full-only]'))return false;
     }
    // An explicit view wins (a Notebook link to a Revision highlight carries focus=revision).
    const forced=url.searchParams.get('focus');if(forced==='full')return false;if(forced==='revision')return true;
    const place=readJSON(PLACE_KEY,{}).chapters?.[chapter];
    // A direct Summary link has no tab click. Keep the last saved view
    // unless the reader explicitly selected another one more recently.
    const latest=hasReadingPlace(place)&&place.readingLayout&&place.at>(place.summaryModeAt||0);
    const preferred=latest?savedPlaceMode(place):place?.summaryMode;
    if(url.hash?.startsWith('#search-'))return preferred!=='full';
    if(url.hash&&!url.hash.startsWith('#bm-')||['studyQ','studyP','mark','find'].some(k=>url.searchParams.has(k)))return false;
    // A deliberate view preference and the layout of the last saved sentence can differ.
    // Records from before Quick revision could be saved were captured in the full chapter.
    if(url.hash.startsWith('#bm-')){
      const entry=readJSON(BOOKMARK_KEY,[]).find(b=>b.chapter===chapter&&String(b.at)===url.hash.slice(4));
      if(entry)return savedPlaceMode(entry)==='quick';
    }
    if(url.searchParams.has('resume')&&hasReadingPlace(place))return savedPlaceMode(place)==='quick';
    return preferred!=='full';
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest?.('a[data-summary-mode]');if(!link||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const mode=link.dataset.summaryMode;
    try{
      const all=HazzardStorage.readProtected(PLACE_KEY,()=>({chapters:{}}));all.chapters||={};
      const chapter=new URL(link.href).searchParams.get('chapter');
      const p=all.chapters[chapter]||{chapter,title:notebookTitle(baseChapterId(chapter)),unit:null,snippet:'',ratio:0,at:0};
      all.chapters[chapter]={...p,summaryMode:mode,summaryModeAt:Math.max(Date.now(),(p.summaryModeAt||0)+1)};
      if(!writeJSON(PLACE_KEY,all))flash(HazzardHealth.trouble.summaryMode);
    }catch{flash(HazzardHealth.trouble.summaryMode);}
  },true);
  return {on,hides,sync,requested};
})();
async function renderRoute(url,state,back,isCurrent,force,snap,superseded){
   window.HazzardDebug?.begin(url);
   loadingRoute=true;scrollIntentUntil=0;cancelPlaceSave();userScrolled=false;placeDirty=false;
  try{
  // Back or another tab can win while a list or question is still loading. Stop waiting for that view
  // and abort its listeners. Shared requests remain available to the next visit.
  async function waitForView(work,discard){
    await Promise.race([work,superseded]);
    if(isCurrent())return true;
    discard?.();
    return false;
  }
  const priorURL=activeURL;
  // An app the phone ended in the background comes back as back_forward: he left nothing, so it opens like a refresh.
  const reload=!priorURL&&['reload','back_forward'].includes(performance.getEntriesByType('navigation')[0]?.type);
  const activeSnap=snap||state?.hazzardSnapshot||null;
  if(media?.dialog?.open&&url.href!==media.dialogURL)media.dialog.close();
  const requested=url.href;router.canonical(url);
  const params=url.searchParams;
  if(params.get('chapter')==='drugs'&&!params.has('via')&&priorURL&&cid!=='drugs'){
    const tab=activeTab();
    if(['home','practice','chapters','tools'].includes(tab)){params.set('via',tab);HazzardScreenResume.keep({},url);}
  }
  if(!url.hash&&params.get('resume')==='1'&&params.size===2&&studyPlaceMoves[params.get('chapter')]?.chapter){
    await followMovedPlace(params);
    if(!isCurrent())return;
  }
  if(params.get('chapter')==='bank'&&params.has('setTitle')&&/^Harrison/i.test(params.get('setTitle'))){
    for(const key of ['chapter','startPractice','set','setTitle','q'])params.delete(key);
    params.set('stats','1');
    HazzardScreenResume.keep({},url);
  }
  if(params.get('chapter')==='syllabus'){
    params.delete('chapter');params.set('practice','1');params.set('panel','syllabus');
  }
  if(params.get('tab')==='flashcards'&&['missed','mistakes'].includes(params.get('order'))){
    params.set('order','due');params.delete('card');
  }
  let missingPage=false;
  const useHome=()=>{missingPage=true;url.search='?home=1';url.hash='';};
  const requestedTab=url.searchParams.get('tab'),requestedPanel=url.searchParams.get('panel');
  if(requestedTab==='home'||requestedTab==='practice'){url.searchParams.delete('tab');url.searchParams.set(requestedTab,'1');}
  else if(requestedTab&&!Object.hasOwn(tabDestinations,requestedTab))useHome();
  if(requestedPanel&&requestedPanel!=='flashcards'&&!settingsParts.has(requestedPanel)&&!document.querySelector('[data-pane="'+CSS.escape(requestedPanel)+'"]'))useHome();
  if(url.href!==requested)HazzardScreenResume.keep({},url);
  launchParams=url.searchParams;
  const tab=launchParams.get('tab'),settings=launchParams.get('debug')==='1',hub=launchParams.get('practice')==='1';
  const stats=launchParams.get('stats')==='1';opensOnHome=settings||!!tab||hub||launchParams.get('home')==='1';
  if(launchParams.has('panel')&&!launchParams.has('chapter')&&!stats)opensOnHome=true;
  let routeChapter=launchParams.get('chapter')||(!opensOnHome&&!stats&&launchParams.has('q')?'bank':'home');
  if(!stats&&!settings&&!hub&&!Object.hasOwn(tabDestinations,tab)&&!launchParams.has('panel')&&(routeChapter==='home'||!['bank','mock','drugs'].includes(routeChapter)&&!manifestChapters.some(c=>String(c.number)===routeChapter)&&(manifestLoaded||!/^\d+s?$/.test(routeChapter))&&!['laws','law','articles'].includes(routeChapter))){
    if(routeChapter!=='home'){useHome();HazzardScreenResume.keep({},url);}
    else if(!launchParams.has('home')){url.search='?home=1';HazzardScreenResume.keep({},url);}
    routeChapter='home';opensOnHome=true;
  }
  if(!launchParams.has('chapter')&&routeChapter==='bank'){url.searchParams.set('chapter','bank');HazzardScreenResume.keep({},url);launchParams=url.searchParams;}
  // A direct Chapters visit can follow an unscrolled chapter with no saved place.
  const from=tab==='chapters'&&!priorURL&&router.trail().previousURL;
  const context=from?new URL(from,url).searchParams.get('chapter'):!opensOnHome&&!stats?routeChapter:null;
  if(readingChapterId(context))lastChapterContext=baseChapterId(context);
  const screen=settings?tabDestinations.settings:tabDestinations[tab]||[opensOnHome?'desk':'reader',hub?'practice':null];
   currentMode=launchParams.get('view')==='questions'?'questions':/^(?:\d+s|laws|articles)$/.test(routeChapter)||harrisonLesson(routeChapter)?'study':'read';
  const pane=launchParams.get('panel')||screen[1];
  const questions=!opensOnHome&&!stats&&(currentMode==='questions'||['bank','mock'].includes(routeChapter));
  const books=!opensOnHome&&!stats&&readingChapterId(routeChapter);
  const medicines=!opensOnHome&&!stats&&routeChapter==='drugs';
  const modules=[];
  // Fetch the selected chapter alongside its controls. The article owns any error.
  if(books&&!questions){
    if(/^(?:laws?|articles)$/.test(routeChapter))HazzardStartRequiredReading(routeChapter,launchParams);
    const entry=manifestChapters.find(row=>String(row.number)===routeChapter);
    if(entry){
      chapterSource(entry).catch(()=>{});
      chapterMarkUnits(routeChapter).catch(()=>{});
    }
    if(/^\d+s?$/.test(routeChapter))HazzardLoadScript('js/exam-evidence.js')
      .then(()=>HazzardEvidence.forChapter(routeChapter)).catch(()=>{});
    if(/^(?:\d+s|laws)$/.test(routeChapter)){
      HazzardLoadScript('js/memory-aids.js').then(()=>HazzardMemoryAids.forChapter(routeChapter)).catch(()=>{});
    }
  }
  if(questions||books||medicines||stats||hub||tab==='chapters'||pane==='notebook'||pane==='flashcards')modules.push(HazzardMCQ.loadAliases());
  const styles=[];
  if(questions||stats||hub)styles.push('mcq');
  if(books&&!questions||pane==='contents')styles.push('reader-sections');
  if(books&&/^(?:laws?|articles)$/.test(routeChapter)||questions)styles.push('law-cards');
  if(books&&currentMode==='study'||pane==='cram'||pane==='flashcards'&&launchParams.has('daily'))styles.push('memory-aids');
  if(pane==='flashcards')styles.push('flashcards');
  if(pane==='notebook')styles.push('notebook');
  if(medicines)styles.push('drug-index');
  let styleFailure=null;
  if(styles.length)modules.push(HazzardLoadScreenStyles(styles).then(loaded=>{
    if(loaded.includes(false))styleFailure={styles,message:HazzardHealth.trouble.styles};
  }));
  if(questions||books||medicines)modules.push(scripts(readerContentNames));
  if(questions||books||medicines||pane==='notebook'||pane==='cram')modules.push(loadMedia(),loadPassages());
  if(!opensOnHome&&!stats)modules.push(loadReadingTools());
  if(pane==='whatsNew'||screen[0]==='desk'&&!pane&&!stats)modules.push(HazzardLoadScript('js/reader-whats-new.js'));
  // A question's own link shows the question first and asks for the summary itself.
  if(stats||questions&&!readerFullPaper(launchParams)&&!readerOwnQuestion(url))HazzardStudyHome.reviewContext().catch(()=>{});
  if(stats){
    modules.push(scripts(['search-terms','mistake-cards']),
      HazzardLoadScript('js/practice-directory.js').then(()=>{HazzardPracticeDirectory.startStems();}));
    if(url.hash==='#weak-spots'||launchParams.get('onlyWeak')==='1'){
      HazzardLoadScript('js/mistake-cards.js').then(()=>HazzardMistakeCards.load()).catch(()=>{});
    }
  }
  if(books&&!questions||pane==='cram')modules.push(loadReadingModules(currentMode==='study'||pane==='cram'),loadChapter());
  if(questions){
    const questionModules=scripts(readerQuestionNames(url));
    modules.push(questionModules);
    if(priorURL&&!readerFullPaper(launchParams))modules.push(questionModules.then(()=>{
      const id=url.searchParams.get('q');
      return Promise.all([
        HazzardStudyHome.reviewContext(id?[id]:[]),
        id?HazzardQuestionData.body(HazzardMCQ.currentId(id)):null
      ]);
    }).catch(()=>{}));
  }
  if(medicines){
    const path='data/drug-lookup.json',early=window.HazzardEarlyFetch;
    // The shared search terms read the lookup themselves once they are loaded (a search may already hold it).
    if(!window.HazzardDrugs&&!window.HazzardSearchTerms&&early&&!early.has(path)){
      const request=fetch(path,{priority:'high'});request.catch(()=>{});early.set(path,request);
    }
    modules.push(scripts(['search-terms','drug-index','changed-questions']));
  }
  if(pane==='notebook')modules.push(scripts(['exam-evidence','search-terms']),loadNotebook());
  if(tab==='chapters')modules.push(loadChapterSearch());
  if(tab==='chapters'&&preferredChapterSort==='yield'){
    // A ranked list needs its order up front. Number order can show the
    // chapter names immediately, with room reserved for the counts.
    modules.push(HazzardLoadScript('js/stats.js'),HazzardStudyHome.libraryStats().catch(()=>{}));
  }
  if(stats)modules.push(scripts(['question-data','chapter-content','exam-evidence','stats','changed-questions']));
  if(books&&launchParams.has('cardSource'))modules.push(scripts(['flashcard-reading','flashcards']));
  if(pane==='flashcards')modules.push(scripts(['chapter-content','flashcard-reading','set-complete','flashcards']));
  if(pane==='backup'||pane==='tools'||settingsParts.has(pane))modules.push(loadBackup());
  if(pane==='syllabus')modules.push(scripts(['chapter-content']),loadReadingTools());
  if((books||questions)&&wideReader.matches)modules.push(loadCompanion());
  if(modules.length&&!await waitForView(Promise.all(modules)))return;
  if(!isCurrent())return;
  if(questions||books||medicines)readingTools.bindInput();
  // A mounted chapter already sizes its outline, including when a table closes.
  if(books&&wideReader.matches&&currentMode!=='questions'&&mountedId!==routeChapter){
    document.body.classList.toggle('with-section-outline',currentMode==='read'&&!HazzardSections.panelPreference('sectionsHidden'));
  }
  delete document.documentElement.dataset.initialChapter;
   let freshArticle=false;
   if(!opensOnHome&&!stats){
    const sourceChanged=mountedId===routeChapter&&readingTools.differentLesson(routeChapter,copy,url.searchParams);
    const drugChanged=routeChapter==='drugs'&&mountedId==='drugs'&&copy.dataset.drugRoute!==HazzardDrugs.routeKey(url.searchParams);
     if(mountedId!==routeChapter||force||sourceChanged||drugChanged||copy.dataset.questionShell&&!questions)freshArticle=await readingTools.loadArticle(routeChapter,force||sourceChanged||drugChanged,isCurrent,superseded);
  }
  if(!isCurrent())return;
  const panelName=launchParams.get('panel')||(stats?null:screen[1]);
  if(!stats&&currentMode!=='questions'&&!['bank','mock'].includes(routeChapter)||opensOnHome)disposeQuestions();
  const restored={...state,hazzardView:screen[0],hazzardPane:panelName,hazzardStats:stats,hazzardFind:launchParams.get('find')==='1'};
  closingHistory=false;
  const showShort=(back||state?.hazzardTabReturn)&&activeSnap?.cid===routeChapter&&activeSnap.summaryMode?
    activeSnap.summaryMode==='quick':HazzardRevisionFocus.requested(url,routeChapter);

  // Home leaves the current article mounted. On return, settle the bars
  // before laying out that same article, just as on a fresh chapter open.
  const revealReadingPage=books&&!panelName&&currentView!=='reader'&&readingPage&&currentMode!=='questions';
  if(revealReadingPage||books&&questions)readerScroll.dataset.pendingLayout='';
  const surfaceReady=renderScreen(restored,activeSnap);
  if(stats){
    if(!await waitForView(surfaceReady,closeStatistics))return;
  }else await surfaceReady;
  if(!isCurrent())return;
  if(panelName==='syllabus'&&url.hash.startsWith('#search-')&&!back){
    await readingTools.revealSearch(routeAnchor(url).slice(7),url);
    if(!isCurrent())return;
  }
  const revisionFocus=!opensOnHome&&!stats&&!panelName&&currentMode==='study'&&showShort&&!copy.dataset.notLoaded;
  // A table viewer pushes its own URL without replacing the mounted article.
  // On Back that article already has the right folds, including a plate
  // opened by a saved passage. Replaying just the manual choices shifts it.
  const sameRevision=back&&!freshArticle&&priorURL===url.href&&revisionFocus&&HazzardRevisionFocus.on();
  if(!sameRevision)HazzardRevisionFocus.sync(revisionFocus);
  if(!opensOnHome&&!stats){
     readingTools.chapterNavigation(mcq);syncLibraryHeader();syncTabs();
     // Home has no chapter tabs. Set the new header inset before measuring the saved sentence.
     if(readingPage&&currentMode!=='questions'){
       companion?.reserveReadingColumn();
       syncHeaderHeight();
       if(currentMode==='study'){
         await Promise.all([prepareChapterDiagrams(copy),!revisionFocus&&copy._abbrReady]);
         if(!isCurrent())return;
       }
     }
     const tail=freshArticle&&!revisionFocus&&!back&&!activeSnap?.readerY&&!state?.hazzardTabReturn?
       readingTools.openingBookTail(copy,routeChapter):null;
     if(!questions){
       delete readerScroll.dataset.pendingLayout;
     }
     if(tail){
       await readingTools.appendBookTail(tail,isCurrent);
       if(!isCurrent())return;
     }
    const showQuestions=currentMode==='questions'||['bank','mock'].includes(routeChapter);
    if(revealReadingPage&&lastReaderY)scrollReadingTo(lastReaderY);
    if(showQuestions&&!copy.dataset.notLoaded){
      if(launchParams.get('simulation')==='1')await loadPastExams();
      if(!readerFullPaper(launchParams)&&!readerChapterList(launchParams))await questionImages();
      if(!isCurrent())return;
      const routeKey=url.search+'|'+url.hash;
      if(!mcq||questionRoute!==routeKey){
        disposeQuestions();
        const base=routeChapter==='articles'?'articles':routeChapter.replace(/s$/,'');
        const readOnlyChapter=/^\d+$/.test(base)&&!manifestChapters.some(c=>String(c.number)===base+'s');
        // Reopening the installed app after process loss is a new navigation.
        // Its saved sitting needs the same position handling as a reload.
        const restoringScreen=reload||(!priorURL&&!!launchScreen?.state);
        mcq=mountQuestionView(base,readOnlyChapter,activeSnap?.mcq,restoringScreen);
        questionRoute=routeKey;
      }
      if(!mcq.active){
        const ready=mcq.show?.(state?.hazzardTabReturn?undefined:launchParams.get('source')||undefined);
        if(!await waitForView(ready,disposeQuestions))return;
      }else if((back||state?.hazzardTabReturn)&&activeSnap?.mcq){
        mcq.restoreTabView?.(activeSnap.mcq);
      }
       if(activeSnap?.mcq&&!activeSnap.mcq.browsing&&!activeSnap.mcq.simulationResult){
          const host=$('#mcqViewport');
          const saved=activeSnap.mcq;
          if(host&&(!saved.question||saved.question===host.querySelector('.mcq-question')?.dataset.bankId)){
            HazzardScreenResume.restoreSurface(host,saved);
          }
      }
      nameSearch('Find questions');
    }else{
      if(!medicines)nameSearch('Find on this page');
      if(!state?.hazzardTabReturn){
          await readingTools.landAtRoute(url,state,back||(revisionFocus&&activeSnap?.summaryMode==='quick'),activeSnap,reload);
      }
      else if(placeCapablePage()){
        const savedPlace=readJSON(PLACE_KEY,{}).chapters?.[cid];
        const tabOpen=Array.isArray(activeSnap?.openDetails)?activeSnap.openDetails:(savedPlace?.open||null);
        const tabClosed=Array.isArray(activeSnap?.closedDetails)?activeSnap.closedDetails:(savedPlace?.closed||null);
        if(cid==='drugs'){await HazzardLoadScript('js/drug-index.js');await HazzardDrugs.restorePlace(copy,tabOpen||[]);}
        else if(tabOpen||tabClosed)readingTools.restoreOpenDisclosures(copy,tabOpen,tabClosed);
        else readingTools.restoreStudyChecks(copy);
      }
      if(!isCurrent())return;
      if(!panelName&&currentMode==='study')HazzardSections.revisionReturn(copy,routeAnchor(url));
      if(routeChapter==='drugs'){
         if(Number.isFinite(activeSnap?.drugs?.scrollTop)){
          await HazzardLoadScript('js/drug-index.js');
          HazzardDrugs.flush(copy);
          scrollReadingTo(activeSnap.drugs.scrollTop);
          requestAnimationFrame(()=>scrollReadingTo(activeSnap.drugs.scrollTop));
        }
      }
    }
  }else if(hub&&!launchParams.has('panel')){refreshReview();}
  if(launchParams.has('savedTable')){
    if(currentMode!=='questions'&&readingPage)media.reopenSavedTable(copy,{chapter:routeChapter});
   }else if(launchParams.has('printedTable')){
     const table=media?.tableById(copy,launchParams.get('printedTable'));
     if(table?.matches('table')&&!media?.dialog?.open)media.showTable(table);
   }else if(launchParams.has('table')){const table=media.readingTables(copy)[Number(launchParams.get('table'))];if(table&&!media?.dialog?.open)media.showTable(table);}
  else if(media?.dialog?.open)media.dialog.close();
  if(afterReturn){const run=afterReturn;afterReturn=null;run();}
  if(queuedOpen){const next=queuedOpen;queuedOpen=null;openPanel(next.name,next.trigger);}
  if(!isCurrent())return;
  activeURL=url.href;syncQuestionReturn();syncTabs();syncMarkingUI();viewport();
  if(state?.hazzardTabReturn){
    const question=activeSnap?.mcq?.question;
    if(!question||question===$('#mcqViewport [data-bank-id]')?.dataset.bankId)restoreTabViewport(state.hazzardTabReturn,activeSnap);
    HazzardScreenResume.drop('hazzardTabReturn');
  }
  delete readerScroll.dataset.pendingLayout;
  const restoreSurfaceY=Number.isFinite(activeSnap?.surfaceY)?activeSnap.surfaceY:state?.hazzardSurfaceY;
   if(back&&panelName!=='notebook'&&Number.isFinite(restoreSurfaceY)){
    const surface=tabSurface();if(surface&&surface!==readerScroll){
      HazzardScreenResume.restoreScroll(surface,restoreSurfaceY);
      scrollPositions.set(surface,{y:surface.scrollTop,from:surface.scrollTop});
    }
  }
  if(back&&panel.open&&panel.dataset.currentPane==='notebook')notebook?.restoreNotebookRow();
   if(state?.hazzardTabReturn&&currentView==='reader'&&activeSnap?.width!==readerScroll.clientWidth){
    restoreReadingReturn(activeSnap?.readingAnchor||state?.hazzardReadingAnchor);
  }
  if(!history.state?.hazzardView)HazzardScreenResume.keep({...restored,...history.state,hazzardReaderY:readerHasScrolled&&!$('#reader').hidden?readerScroll.scrollTop:0});
  if(!back && !url.hash && !launchParams.has('find') && !launchParams.has('q')){
    const heading=panelName?panel.querySelector('[data-pane="'+CSS.escape(panelName)+'"] > .route-heading'):
      screen[0]==='desk'?$('#desk h1'):screen[0]==='library'?$('#library > .route-heading'):
      readingPage&&!stats?((!mcq?.active&&copy.querySelector('h1'))||$('#chapterHeaderTitle')):null;
    if(heading){
      if(heading.matches('h1'))heading.tabIndex=-1;
      if(!panelName&&currentMode==='read'&&readingPage&&/^\d+$/.test(routeChapter)){
        const active=document.activeElement;
        requestAnimationFrame(()=>setTimeout(()=>{
          if(isCurrent()&&heading.isConnected&&document.activeElement===active)heading.focus({preventScroll:true});
        },0));
      }else heading.focus({preventScroll:true});
    }
  }
  if(!opensOnHome&&!stats&&!panelName&&currentMode!=='questions'&&copy.querySelector('img[data-deferred-plate][data-src]')){
    // Give the saved position and screen layout time to settle before
    // downloading supplemental plates. Tapping a plate still opens it directly.
    setTimeout(()=>{
      if(!isCurrent()||loadingRoute)return;
      for(const image of copy.querySelectorAll('img[data-deferred-plate][data-src]'))readingTools?.visiblePlates.observe(image);
    },1000);
  }
  if(!panelName&&!opensOnHome&&!stats&&currentMode==='study'&&/^\d+s$/.test(routeChapter)){
    const book=manifestChapters.find(ch=>String(ch.number)===baseChapterId(routeChapter));
    // A speculative Book request must not compete with the current passage or table.
    if(book)setTimeout(()=>{
       if(!isCurrent()||loadingRoute)return;
       const low={priority:'low'};
       chapterSource(book,low).catch(()=>{});
       if(book.markUnits)readingJSON(book.markUnits,low).catch(()=>{});
    },600);
  }
  setRouteFailure(styleFailure||(missingPage?{missing:true,message:HazzardHealth.trouble.unknownLink}:null));
  document.dispatchEvent(new CustomEvent('reader-route-ready',{detail:{chapter:mountedId,mode:currentMode,url:url.href}}));
  }finally{
     if(isCurrent()){
       delete readerScroll.dataset.pendingLayout;
       loadingRoute=false;landedScrollTop=readerHasScrolled&&!$('#reader').hidden?readerScroll.scrollTop:0;
     }
  }
}
document.addEventListener('reader-route-error',event=>{
  delete document.documentElement.dataset.resolvingRoot;
  setRouteFailure({message:HazzardHealth.trouble.route});
  console.error('Reader navigation:',event.detail);
});

wideReader.addEventListener('change',()=>{if(wideReader.matches&&(readingPage||mcq?.active))Promise.resolve(loadCompanion()).then(value=>value.scheduleCompanion()).catch(()=>{});});
// The icon's own menu opens Today or Next questions with nothing behind them: Back has to find Practice there, or it would
// close the app instead of going to the question before.
const fromIcon=launchParams.get('chapter')==='bank'&&launchParams.get('today')==='1'&&[...launchParams.keys()].every(key=>['chapter','review','today','bonus'].includes(key));
await router.start(renderRoute,leaveRoute,captureRouteSnapshot,(launchScreen||fromIcon)&&parentDestination(launchParams),manifestChapters);
window.HazzardPrepareUpdate=prepareReaderUpdate;
delete document.documentElement.dataset.resolvingRoot;
 dispatchEvent(new Event('hazzard-reader-ready'));
 };
 const parsed=new Promise(resolve=>{
   if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',resolve,{once:true});
   else resolve();
 });
 parsed.then(()=>{
   return Promise.all(readerModuleNames.map(name=>HazzardLoadScript('js/'+name+'.js')));
 }).then(bootReader).catch(error=>{
   console.error('Reader start failed:',error);HazzardBootFailure(error);
 });
}
