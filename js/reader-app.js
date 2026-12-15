{const bootReader=async()=>{const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
const router=window.HazzardRouter;
let launchParams=new URLSearchParams(location.search),mcq=null;
function routeFetch(url,options){const early=window.HazzardEarlyFetch?.get(url);window.HazzardEarlyFetch?.delete(url);return early||fetch(url,options);}
const manifestRequest=(window.HazzardManifest||fetch('manifest.json',{cache:'no-store'}).then(r=>{
  if(!r.ok)throw Error('Chapter list unavailable');
  return r.json();
})).then(m=>({markUnitFiles:m.markUnitFiles===true,chapters:m.chapters,order:m.examYieldOrder||[],shareOrder:m.examShareOrder||m.examYieldOrder||[],examShares:m.examShares||{},loaded:true})).catch(()=>({chapters:[],order:[],shareOrder:[],examShares:{},loaded:false}));
await HazzardStorage.ready;
HazzardPlan.bindSettings();
const PLACE_KEY='hazzard-place-v1',BOOKMARK_KEY='hazzard-bookmarks-v1',READING_KEY='hazzard-reading-progress-v1';
const homeReadingKeys={reading:READING_KEY,place:PLACE_KEY,bookmarks:BOOKMARK_KEY};
const manifestData=await manifestRequest;
const examYieldRank=new Map(manifestData.shareOrder.map((chapter,index)=>[chapter,index]));
const tabDestinations={chapters:['library',null],notebook:['desk','notebook'],settings:['desk','tools'],flashcards:['desk','flashcards']};
let requestedChapter=launchParams.get('chapter'),currentMode='read',opensOnHome=false;
const initialLast=readJSON(PLACE_KEY,{}).last?.chapter;
// The screen open when the page was last hidden (lock, app switch, kill): device-local, never in backups. A question
// screen's place lives in its history entry (the set's order, question and answers given), which an app kill loses,
// so the record keeps those entries too and a plain reopen puts them back: the same set, question and answers.
const SCREEN_STATE=['practiceSet','sessionView','savedDrill','reviewView','todaySession','bonusBatch','hazzardDueQueue','questionSitting','hazzardFreshAttempt','hazzardDirectory'];
let launchScreen=null;
if(!location.search&&!location.hash){
  const url=new URL(location.href);
  try{launchScreen=JSON.parse(HazzardScreenResume.lastScreen()||'null');}catch{launchScreen=null;}
  if(!(launchScreen&&typeof launchScreen.url==='string'&&/^\?[^#]*[a-z]/i.test(launchScreen.url)&&!/[?&]panel=/.test(launchScreen.url)))launchScreen=null;
  if(launchScreen){const next=new URL(launchScreen.url,url);url.search=next.search;url.hash=next.hash;}
  else if(initialLast&&manifestData.chapters.some(c=>String(c.number)===initialLast)){
    url.searchParams.set('chapter',initialLast);
    if(/^(?:\d+s|laws|articles)$/.test(initialLast)&&!manualRead(initialLast))url.searchParams.set('resume','1');
  }
  else url.searchParams.set('home','1');
  const saved=launchScreen?.state&&typeof launchScreen.state==='object'?Object.fromEntries(SCREEN_STATE.filter(k=>Object.hasOwn(launchScreen.state,k)).map(k=>[k,launchScreen.state[k]])):{};
  history.replaceState({...history.state,...saved},'',url);launchParams=url.searchParams;requestedChapter=url.searchParams.get('chapter');
}
const questionScroller=()=>document.querySelector('#statsViewport:not([hidden])')||document.querySelector('#mcqViewport:not([hidden])');
function rememberScreen(){
  const host=questionScroller(),reading=document.querySelector('#readerScroll:has(#reader:not([hidden]))');
  const scroller=host||reading||document.scrollingElement;
  // Written only when the screen, its place or its scroll changed, so an update or reload in place leaves it byte-identical.
  const url=location.search+location.hash,scroll=Math.round(scroller?.scrollTop||0);
  const kept=SCREEN_STATE.filter(k=>history.state?.[k]!=null);
  const record=kept.length?{url,scroll,state:Object.fromEntries(kept.map(k=>[k,history.state[k]]))}:{url,scroll};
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
    const host=questionScroller();if(host)host.scrollTop=launchScreen.scroll;
  },400));
},{once:true});
let cachedNotebookSummary=null;
if(launchParams.get('tab')==='notebook'&&window.HazzardEarlyFetch?.has('data/home-question-summary.json')){
  HazzardStudyHome.reviewContext().then(r=>{cachedNotebookSummary=r;}).catch(()=>{});
}
try{
  if(launchParams.get('tab')==='notebook'){
    [,cachedNotebookSummary]=await Promise.all([HazzardMCQ.loadAliases(),HazzardStudyHome.reviewContext().catch(()=>null)]);
  }else if(launchParams.get('home')!=='1'){
    await HazzardMCQ.loadAliases();
  }
}catch(error){HazzardStorage.setError('migration','Saved questions could not be brought up to date. Your answers are unchanged.',error);}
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
   help.textContent=ok?'Storage protection granted.':'Storage protection was not granted by this browser.';
};
HazzardStorage.persistence.then(refreshStorageProtection);
addEventListener('hazzard-storage-status',refreshStorageProtection);
let dismissedRecovery='';
function readerRecovery(){
  const blocked=HazzardStorage.blockedKeys(),keys=blocked.join('|'),html=HazzardStorage.recoveryHTML(true,blocked);
  const host=$('#readerRecovery'),warning=$('#notebookBackupWarning');
  setStatusHidden(warning,!blocked.length);
  const issue=blocked.length?HazzardStorage.storeLabel(blocked[0]):'';
  setStatusText(warning.querySelector('span'),issue?issue+' needs recovery.':'');
  setStatusText(warning.querySelector('button'),issue?'Recover '+issue:'Open backup settings');
  setStatusText($('#backupOverview'),issue?issue+' needs recovery.':HazzardStorage.status.error?'Check your saved notebook.':'Saved on this phone');
  setStatusHidden($('#backupOverview'),!issue&&!HazzardStorage.status.error);
  if(!keys)dismissedRecovery='';
  setStatusHidden(host,!html||keys===dismissedRecovery);
  if(!host.hidden&&host.dataset.content!==html){
    host.dataset.content=html;host.innerHTML='<button type="button" id="dismissRecovery">Dismiss</button>'+html;
    host.querySelector('button').onclick=()=>{dismissedRecovery=keys;host.hidden=true;};
  }
  const backup=document.getElementById('backupRecovery');if(backup){const controls=HazzardStorage.recoveryHTML(null,blocked);if(backup.dataset.content!==controls){backup.innerHTML=controls;backup.dataset.content=controls;}}
}
readerRecovery();addEventListener('hazzard-storage-status',readerRecovery);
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
    if(!entry.isIntersecting||loadingRoute||!copy.contains(entry.target))continue;
    visiblePlates.unobserve(entry.target);
    entry.target.fetchPriority='low';
    loadReadingImage(entry.target);
  }
});

// --- manifest-driven chapter loader (future .md files; no code change per chapter) ---
const smoothPageMarkers=(...args)=>HazzardChapterContent.smoothPageMarkers(...args);
const searchText=(...args)=>HazzardChapterContent.searchText(...args);
const searchBlocks=(...args)=>HazzardChapterContent.searchBlocks(...args);

let manifestChapters=manifestData.chapters,manifestLoaded=manifestData.loaded;HazzardStudyHome.readingSource=()=>[manifestChapters,homeReadingKeys];
window.HazzardDeckChapters=manifestLoaded?new Set(manifestChapters.filter(c=>c.kind==='study'&&(c.drillCount>0||String(c.number)==='3s')).map(c=>String(c.number).slice(0,-1))):null;

const MOCK_KEY='hazzard-mock-v1',DRILL_KEY='hazzard-drills-v1',MISSED_KEY='hazzard-missed-v1';
// Text shown only on a Summary's Revision view (Key numbers, cram and memory hooks); the Notebook files it under Revision.
const REVISION_TEXT='[data-reading-quick-only],.study-numbers,#chapter-cram';
const chapterTextPromises=new Map();
function loadChapterText(entry,options){if(!chapterTextPromises.has(entry.file))chapterTextPromises.set(entry.file,routeFetch('chapters/'+entry.file,options).then(r=>{if(!r.ok)throw Object.assign(new Error('Chapter unavailable'),{network:true});return r.text()}).catch(e=>{chapterTextPromises.delete(entry.file);throw e}));return chapterTextPromises.get(entry.file)}
// Start the chosen reading while the tap finishes and the router saves the outgoing screen.
document.addEventListener('pointerdown',event=>{
  if(!event.isPrimary||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  const link=event.target.closest?.('#chapterRows a.chapter-name,.chapter-switch a[href]');
  if(!link||link.hasAttribute('aria-current'))return;
  const id=new URL(link.href).searchParams.get('chapter');
  const entry=manifestChapters.find(row=>String(row.number)===id);
  if(!entry)return;
  loadChapterText(entry).catch(()=>{});
}, {passive:true});
function escHtml(t){return String(t).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
const macroYield=()=>window.scheduler?.yield?.()||new Promise(resolve=>setTimeout(resolve,0));
async function buildChapterElement(chapter,yieldSteps=false,readerPage=false){
  const id=String(chapter),entry=manifestChapters.find(e=>String(e.number)===id);
  if(!entry)throw Error('Chapter unavailable');
  const [text,layout]=await Promise.all([loadChapterText(entry),entry.textLayout?readingJSON(entry.textLayout):null,
    HazzardLoadScript('js/image-dimensions.js')]);
  let html=HazzardChapterContent.renderMarkdown(text,id,window.HazzardChapterImages);
  // The browser's lazy-load lookahead can fetch an entire Ham's gallery before
  // the reader sees it. Only start its plates when they enter the actual viewport.
  if(readerPage)html=html.replace(/(<img\b[^>]*?)\bsrc="(chapters\/hams8e_[^"]+)"/g,
    '$1data-deferred-plate data-src="$2"');
  if(yieldSteps&&text.length>8000)await macroYield();
  const article=document.createElement('article');article.innerHTML=html;
  if(yieldSteps&&text.length>8000)await macroYield();
  if(layout){
    HazzardChapterContent.applyLayout(article,layout);
    if(yieldSteps&&text.length>8000)await macroYield();
    if(/s$/.test(id)||id==='law')for(const block of article.querySelectorAll('p[dir=rtl],li[dir=rtl]'))HazzardChapterContent.formatHebrewReferences(block);
    if(article.querySelector('[dir=rtl]'))HazzardChapterContent.isolateMixedText(article);
  }
  return article;
}
window.HazzardStudyPreview={async html(chapter){
  return (await buildChapterElement(chapter,false)).innerHTML;
}};
async function chapterArticle(id,yieldSteps=false){
  const article=document.createElement('article');article.className='reading-copy';article.id='copy';article.dataset.chapterId=id;
  const names={bank:'Questions',mock:'Full past papers',drugs:'Medicines',home:'Home'};
  if(names[id]){const title=document.createElement('h1');title.textContent=names[id];article.append(title);return article;}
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
const orderedChapters=[...chapterCatalog.values()].sort((a,b)=>chapterNumberOrder(String(a.number),String(b.number)));
// The chapters with a Summary and Questions, in the order Next chapter follows.
const summaryId=c=>c.number==='articles'?'articles':c.number==='law'?'laws':c.number+'s';
const summaryChapters=()=>orderedChapters.filter(c=>c.number==='articles'||manifestChapters.some(s=>String(s.number)===summaryId(c)));
function nextChapterQuestions(chapter){
  const list=summaryChapters().filter(c=>rankedChapterId(String(c.number))),at=list.findIndex(c=>String(c.number)===baseChapterId(chapter)),next=at<0?null:list[at+1];
  return next?'?chapter='+summaryId(next)+'&view=questions':'';
}
let chapterRowsBuilt=false;
function ensureChapterRows(){
  if(chapterRowsBuilt)return;
  chapterRowsBuilt=true;
  const frag=document.createDocumentFragment();
  for(const entry of orderedChapters){
    const id=String(entry.number),li=document.createElement('li');li.className='library-row';
    const studyId=id==='law'?'laws':id==='articles'?'articles':id+'s';
    const hasSummary=manifestChapters.some(c=>String(c.number)===studyId);
    li.dataset.hasSummary=String(hasSummary);li.dataset.hasBook=String(!entry.studyOnly&&id!=='articles');
    const name=document.createElement('a'),context=document.createElement('span'),label=document.createElement('strong'),info=document.createElement('span');
    name.className='chapter-name';name.dataset.chapter=hasSummary?studyId:id;name.href='?chapter='+encodeURIComponent(name.dataset.chapter);
    context.className='chapter-row-context';context.innerHTML='<svg class="chapter-ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="mini-track" cx="20" cy="20" r="17.5"/><circle class="mini-value" cx="20" cy="20" r="17.5" pathLength="100"/></svg>';
    const number=document.createElement('span');if(id==='law'||id==='articles')number.innerHTML=HazzardIcon(id==='law'?'book':'page');else number.textContent=id;
    context.append(number);
    label.className='chapter-row-title';label.textContent=id==='law'?'Israeli law':harrisonLesson(studyId)?notebookTitle(id):entry.title;
    info.className='chapter-row-body';info.append(label);
    const status=document.createElement('small');status.className='library-status';info.append(status);
    name.append(context,info);li.append(name);
    li.dataset.chapterRow=id;li.dataset.readingChapter=hasSummary?studyId:id;frag.append(li);
  }
  $('#chapterRows').append(frag);
  const group=document.createElement('li'),fold=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');
  group.id='offSyllabusGroup';summary.textContent=syllabusLabel;list.className='rows';list.id='offSyllabusRows';
  fold.append(summary,list);group.append(fold);$('#chapterRows').append(group);
  placeChapterRows($$('#chapterRows [data-chapter-row]'));
}
function placeChapterRows(rows){
   const normal=$('#chapterRows'),off=$('#offSyllabusRows'),group=$('#offSyllabusGroup');
   const unrated=$('#unratedChapterRows');
   for(const row of rows){
     row.hidden=chapterSort==='weak'&&!rankedChapterId(row.dataset.chapterRow);
     if(excludedSyllabusChapters.has(row.dataset.chapterRow))off.append(row);
     else normal.insertBefore(row,group);
   }
   unrated?.remove();
}
const CHAPTER_SORT_KEY='hazzard-chapters-sort-v1';
let chapterSort='number';
try{const saved=localStorage.getItem(CHAPTER_SORT_KEY);if(['yield','weak'].includes(saved))chapterSort=saved;}catch{}
let preferredChapterSort=chapterSort;
function routeChapterSort(){
  chapterSort=new URL(location.href).searchParams.get('chapterSort')==='weak'?'weak':preferredChapterSort;
  paintChapterSort();
}
routeChapterSort();
function paintChapterSort(){for(const button of $$('#chapterSortChoices button'))button.setAttribute('aria-pressed',String(button.dataset.order===chapterSort));}
async function sortChapterRows(){
  ensureChapterRows();
  const mode=chapterSort,rows=$$('#chapterRows [data-chapter-row]');
  // Exam yield and Most marks lost are ordered in refreshLibraryMarks.
  if(mode!=='number')return;
  rows.sort((a,b)=>chapterNumberOrder(a.dataset.chapterRow,b.dataset.chapterRow));
  placeChapterRows(rows);
  $('#chapterSortStatus').hidden=true;
}
function chapterNumberOrder(x,y){
  const syllabus=Number(excludedSyllabusChapters.has(x))-Number(excludedSyllabusChapters.has(y));
  if(syllabus)return syllabus;
  const numeric=id=>/^\d+$/.test(id);
  if(!numeric(x)||!numeric(y))return numeric(x)?-1:numeric(y)?1:nonNumericRank(x)-nonNumericRank(y)||x.localeCompare(y,'en',{numeric:true});
  return Number(x)-Number(y);
}
$('#chapterSortChoices').onclick=async event=>{
  const order=event.target.closest('button')?.dataset.order;
  if(!order||order===chapterSort)return;
  chapterSort=preferredChapterSort=order;const url=new URL(location.href);
  paintChapterSort();
  if(chapterSort==='weak')url.searchParams.set('chapterSort','weak');else url.searchParams.delete('chapterSort');
  try{const raw=localStorage.getItem(CHAPTER_SORT_KEY);if(raw!==null&&!['number','title','yield','recent','weak'].includes(raw))HazzardStorage.preserveUnreadable(CHAPTER_SORT_KEY,raw);HazzardStorage.setItem(CHAPTER_SORT_KEY,chapterSort);}catch{}
  history.replaceState(history.state,'',url);await sortChapterRows();refreshLibraryMarks();syncLibraryHeader();searchChapters();
};
let copy=$('#copy'),chapterTitle='Home',cid='home';
const panel=$('#panel'),fab=$('#readerTools');
const appTabs=$('#appTabs');
const tabIcon=path=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+path+'</svg>';
for(const link of appTabs.querySelectorAll('a')){
  const button=document.createElement('button');button.type='button';Object.assign(button.dataset,link.dataset);
  button.append(...link.childNodes);link.replaceWith(button);
}
fab.className='header-notebook';fab.id='headerNotebook';fab.removeAttribute('aria-haspopup');fab.removeAttribute('aria-expanded');fab.dataset.panel='notebook';fab.dataset.tab='notebook';fab.setAttribute('aria-label','Notebook');fab.title='Notebook';fab.innerHTML=tabIcon('<rect x="5" y="3" width="15" height="18" rx="2"/><path d="M3 7h4M3 12h4M3 17h4M10 8h6M10 12h6"/>')+'';
const chapterHeader=document.createElement('header');chapterHeader.id='chapterHeader';
 const navBack=document.createElement('button');
 navBack.type='button';navBack.id='navBack';
 navBack.className='quiet nav-trail-btn';
navBack.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m15 4-8 8 8 8"/></svg>';navBack.setAttribute('aria-label','Back');navBack.title='Back';navBack.hidden=navBack.disabled=true;
function questionScreenOpen(){
  return !!document.querySelector('#readerViewport:not([hidden]):not([inert]) #mcqViewport.question-run:not([hidden])');
}
function parentDestination(route){
  const chapter=route.get('chapter'),tab=route.get('tab');
  if(route.has('panel')||route.has('find')||route.has('examPages')){
    const parent=new URL(location.href);
    for(const key of ['panel','find','examPages'])parent.searchParams.delete(key);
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
chapterHeader.innerHTML='<div class="chapter-heading" role="heading" aria-level="1"><span id="chapterHeaderTitle" tabindex="-1"></span><small id="chapterSyllabus"></small></div><nav class="chapter-switch" aria-label="Chapter views"></nav><button class="quiet chapter-back" id="findToggle" aria-label="Find on this page" title="Find on this page" aria-expanded="false">⌕</button>';
const skipLink=document.createElement('a');skipLink.id='skipToContent';skipLink.className='skip-link';skipLink.href='#copy';skipLink.textContent='Skip to reading text';
skipLink.onclick=e=>{e.preventDefault();const target=currentPrimaryScroller()||copy;if(target){if(!target.hasAttribute('tabindex'))target.setAttribute('tabindex','-1');target.focus({preventScroll:true});}};
chapterHeader.prepend(skipLink,navBack,libraryHeader,flashHeader);
const readerConnection=document.createElement('div');readerConnection.id='readerConnection';readerConnection.hidden=true;readerConnection.setAttribute('role','status');
 chapterHeader.append(fab,readerConnection);document.body.prepend(chapterHeader);
const infoButton=document.createElement('button');infoButton.id='chapterInfoButton';infoButton.type='button';infoButton.textContent='Printed table notes';infoButton.hidden=true;$('[data-pane="contents"]').append(infoButton);
function syncLibraryHeader(){
  const page=currentView==='desk'?'home':currentView==='library'?'chapters':currentView==='reader'&&copy.dataset.chapterId==='drugs'&&!statisticsTitle?'drugs':'';
  const titleTag=page==='chapters'||page==='drugs'?'h1':'strong';
  if(libraryTitle.localName!==titleTag){const title=document.createElement(titleTag);libraryTitle.replaceWith(title);libraryTitle=title;}
  chapterHeader.dataset.library=page;libraryTitle.textContent=page==='home'?'Home':page==='chapters'?'Chapters':'Medicines';
  if(page)delete chapterHeader.dataset.questionSearch;
  libraryHeader.hidden=!page;$('#chapterSearch').hidden=page!=='chapters';
  const findBtn=$('#findToggle');
  if(page==='chapters'){findBtn.setAttribute('aria-label','Search the reader');findBtn.title='Search the reader';}
  else if(page==='drugs'){findBtn.setAttribute('aria-label','Search drugs');findBtn.title='Search drugs';}

}
const findBar=document.createElement('div');findBar.id='findBar';findBar.hidden=true;findBar.setAttribute('role','search');
findBar.innerHTML='<input id="findText" type="search" aria-label="Find on this page" placeholder="Find on this page" autocomplete="off"><button id="findClose" aria-label="Close find">✕</button><div class="find-actions"><span id="findCount" role="status" hidden></span><button id="findPrevious" aria-label="Previous match" hidden>↑</button><button id="findNext" aria-label="Next match" hidden>↓</button></div>';
$('#readerViewport').append(findBar);
const markBar=document.createElement('div');markBar.id='markBar';markBar.hidden=true;
markBar.prepend($('#highlightEditor'));
const examBar=document.createElement('div');examBar.id='examBar';examBar.hidden=true;
examBar.innerHTML='<span id="examCount" role="status"></span><button id="examPrevious" aria-label="Previous exam page">↑</button><button id="examNext" aria-label="Next exam page">↓</button><button id="examClose" aria-label="Close exam pages">✕</button>';
let scrollIntentUntil=0;
const undoToast=document.createElement('div');undoToast.id='markUndoToast';undoToast.hidden=true;
undoToast.innerHTML='<span role="status">Highlight deleted</span><button type="button">Undo</button>';
let undoAction,lastStrokeClientY=null;
function clearMarkUndo(){undoAction=null;undoToast.hidden=true;delete undoToast.dataset.place;syncMarkingUI();}
function offerMarkUndo(action,message,insideEditor=false){
  if(!action)return;
  // The flashcard decision is part of this removal. Start the Undo window after
  // the dialog closes, so its own button press cannot dismiss the new action.
  const decision=$('#keepFlashcards');
  if(decision.open){
    decision.addEventListener('close',()=>offerMarkUndo(action,message,insideEditor),{once:true});
    return;
  }
   if(insideEditor){delete undoToast.dataset.place;editor.append(undoToast);}
    else{
    const vh=window.visualViewport?.height||innerHeight;
    undoToast.dataset.place=lastStrokeClientY!==null&&lastStrokeClientY>vh-145?'top':'bottom';
    document.body.append(undoToast);
  }
  undoToast.querySelector('[role=status]').textContent=message;
  undoAction=action;undoToast.hidden=false;
  syncMarkingUI();if(insideEditor&&!markBar.hidden)positionMarkBar();
  HazzardTransient.arm('#markUndoToast',clearMarkUndo);
}
undoToast.querySelector('button').onclick=()=>{const action=undoAction;clearMarkUndo();try{action?.();if(activeMark)closeMark();}catch(error){flash(error.message,4000);}};
document.addEventListener('pointerdown',event=>{if(undoAction&&!undoToast.contains(event.target)&&!event.target.closest('#highlightEditor'))clearMarkUndo();},true);
document.addEventListener('keydown',e=>{
  if(undoAction&&(e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&!e.target.closest('input,textarea,[contenteditable]:not([contenteditable="false"])')){
    e.preventDefault();undoToast.querySelector('button').click();
  }
});
const bottomSlot=$('#bottomSlot');
bottomSlot.append(examBar,appTabs);document.body.append(bottomSlot,markBar,undoToast);
{let lastTabsH=0;new ResizeObserver(()=>{const zoomFactor=parseFloat(getComputedStyle(document.documentElement).zoom)||1;const height=Math.round(bottomSlot.getBoundingClientRect().height/zoomFactor);if(height&&height!==lastTabsH){lastTabsH=height;document.documentElement.style.setProperty('--tabs-height',height+'px');}}).observe(bottomSlot);}
let examIndex=-1;
const savedTick=document.createElement('div');savedTick.id='savedTick';savedTick.setAttribute('role','status');savedTick.hidden=true;document.body.append(savedTick);
function showSaved(message='✓ Saved'){if(panel?.open&&panel.dataset.currentPane==='notebook'&&/Removed/.test(message))return;savedTick.textContent=message;savedTick.hidden=false;HazzardTransient.arm('#savedTick',()=>savedTick.hidden=true)}
let contentsTargets=[],examPages=[];
function identifySections(root=copy){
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
  if(root===copy)contentsTargets=targets;
  return targets;
}
// Display-only: book page markers become a small inline tag, and a paragraph the
// page break cut mid-sentence is joined back into one paragraph.
function openExam(){navigateUI('reader',null,false,false,true);stepExam(examIndex<0?1:0)}
function stepExam(delta){if(!examPages.length)return;examIndex=(examIndex+delta+examPages.length)%examPages.length;for(const p of examPages)p.classList.remove('exam-current');const marker=examPages[examIndex];marker.classList.add('exam-current');$('#examCount').textContent='2026 exam · '+(examIndex+1)+'/'+examPages.length+' · p'+marker.dataset.page;landOnMatch(marker)}
$('#examPrevious').onclick=()=>stepExam(-1);$('#examNext').onclick=()=>stepExam(1);$('#examClose').onclick=closePanel;
function openChapter(chapter,opts={}){
  const url=new URL(location.href);url.search='';url.hash=opts.hash||'';url.searchParams.set('chapter',chapter);
  for(const key of ['view','source','n','resume','via','focus'])if(opts[key])url.searchParams.set(key,opts[key]);
  return router.go(url);
}
const readerScroll=$('#readerScroll');
const readerActions=document.createElement('div');
readerActions.id='readerActions';readerScroll.after(readerActions);
// Keep the node mounted. Inserting it during a swipe invalidates styles on
// the whole chapter through document-level :has() rules.
const readingResume=document.createElement('span');
readingResume.id='resumeNotice';readingResume.setAttribute('role','status');
readingResume.textContent='Back where you left off.';readerActions.append(readingResume);
let clearResumeNotice=()=>{};
const sizes=['small','medium','large'];
const markColours=HazzardStorage.colours;

let colour='yellow',erasing=false,size='small',anchor=null;
let closingHistory=false,queuedOpen=null,queuedChapter=null,outsideStarted=false,currentView='reader',afterReturn=null;
let unitMap=new Map();
// Load reading metadata only for a reading page, once per document.
let readingPage=false;
const metadataRequests=new Map();
function readingJSON(path,options){
  if(!metadataRequests.has(path)){
    const request=routeFetch(path,options).then(r=>{if(!r.ok)throw Object.assign(Error('Reading metadata unavailable. Reconnect and reload.'),{network:true});return r.json();}).catch(error=>{metadataRequests.delete(path);throw error;});
    metadataRequests.set(path,request);
  }
  return metadataRequests.get(path);
}
const emptyProvenance={bookObjects:{placements:[],objects:{}},claims:{},evidence:{},reviewStatus:{auditResults:{},pendingSources:{}}};
async function chapterMarkUnits(id){
  if(!id||['bank','mock','home','drugs'].includes(id))return null;
  const chapter=manifestChapters.find(c=>String(c.number)===id);
  if(manifestLoaded&&!chapter)return null;
  if(manifestLoaded&&chapter&&!chapter.markUnits&&manifestData.markUnitFiles)return null;
  if(chapter?.markUnits){
    try{return await readingJSON(chapter.markUnits);}catch{/* Older cached editions carry the complete registry. */}
  }
  try{return (await readingJSON('data/mark-unit-registry.json'))[id];}
  catch{throw Error('Chapter highlight anchors could not load. Reconnect and reload. Your saved marks are kept.');}
}
let retainedMarkIds=null,provenanceRegistry=emptyProvenance;
let highlightStorageKey='stage-a-highlights-v1:home';
let highlightHistory=[],highlightLoadFailed=false,highlightSaveFailed=false,displaySaveFailed=false;
const noteFailures=new Map(); // Note drafts that cannot be applied for a reason other than a full phone.
if('scrollRestoration' in history)history.scrollRestoration='manual';
function unitScope(node){const base=node.closest('[data-claim]')?.dataset.claim||node.closest('[id]')?.id||node.tagName.toLowerCase();const cell=node.closest('td,th');return base+(cell?'|row:'+cell.closest('tr').querySelector('th')?.textContent.replace(/\s+/g,' ').trim()+'|'+cell.tagName:'')}
let sentenceSegmenter;
function sentences(text){
  // Source line wrapping is whitespace, not a sentence break. Map normalized offsets back.
  const runs=[];
  let removed=0;
  const normalized=text.replace(/\s+/g,(spaces,start)=>{
    if(spaces.length>1){
      const index=start-removed;
      removed+=spaces.length-1;
      runs.push({index,removed});
    }
    return ' ';
  });
  let cuts=[];
  if(Intl.Segmenter){
    sentenceSegmenter||=new Intl.Segmenter('en',{granularity:'sentence'});
    cuts=[...sentenceSegmenter.segment(normalized)].map(s=>({start:s.index,end:s.index+s.segment.length}));
  }
  else{let start=0;for(let i=0;i<normalized.length;i++){if(!/[.!?]/.test(normalized[i])||!/\s|$/.test(normalized[i+1]||''))continue;if(/\b(?:Dr|Mr|Mrs|Ms|Prof|vs|etc|e\.g|i\.e)\.$/i.test(normalized.slice(start,i+1)))continue;let end=i+1;while(/\s/.test(normalized[end]||'x'))end++;cuts.push({start,end});start=end;i=end-1}if(start<normalized.length)cuts.push({start,end:normalized.length})}
  let run=0;
  const original=offset=>{
    while(run<runs.length&&runs[run].index<offset)run++;
    return offset+(runs[run-1]?.removed||0);
  };
  return cuts.map(cut=>{
    const start=original(cut.start),end=original(cut.end);
    return {start,end,text:text.slice(start,end)};
  });
}
function wrapRanges(block,ranges,reserved){
  const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT),nodes=[];let n,offset=0;
  while(n=walker.nextNode()){
    // Published offsets count the original text, even where HTML cannot be inserted.
    if(HazzardChapterContent.isProseNode(n))nodes.push({n,start:offset,end:offset+n.length});
    else reserved.add(n);
    offset+=n.length;
  }
  let first=0;
  for(const {n,start,end} of nodes){
    if(!n.data.trim()&&n.parentElement.matches('ul,ol,table,thead,tbody,tfoot,tr'))continue;
    while(first<ranges.length&&ranges[first].end<=start)first++;
    if(first===ranges.length||ranges[first].start>=end)continue;
    const fragment=document.createDocumentFragment();
    let cursor=0;
    for(let i=first;i<ranges.length&&ranges[i].start<end;i++){
      const range=ranges[i],from=Math.max(start,range.start)-start,to=Math.min(end,range.end)-start;
      if(to<=from)continue;
      if(from>cursor)fragment.append(document.createTextNode(n.data.slice(cursor,from)));
      const span=document.createElement('span');
      span.dataset.unit=range.unit.id;span.textContent=n.data.slice(from,to);
      range.unit.parts.push(span);fragment.append(span);cursor=to;
    }
    if(cursor<n.length)fragment.append(document.createTextNode(n.data.slice(cursor)));
    n.replaceWith(fragment);
  }
}
async function registerUnits(copy,unitMap,retainedMarkIds,sectionTargets=contentsTargets,shouldYield=false){
copy._passageAliases=retainedMarkIds?.passageAliases;
const markIdQueues=new Map(Object.entries(retainedMarkIds?.entries||{}).map(([key,ids])=>[key,[...ids]]));let nextUnit=retainedMarkIds?.maxId||0,maxAllocatedId=nextUnit;
const sequential=new Set();
function newUnit(text,parts=[],scope=''){
  const retained=markIdQueues.get(scope+'|'+text.replace(/\s+/g,' ').trim())?.shift();
  // Moving a printed column reorders runs of sequential IDs. Registered IDs keep precedence.
  let id=retained;
  if(!id){
    nextUnit++;
    const run=retainedMarkIds?.sequenceOffsets?.findLast(([first])=>first<=nextUnit);
    id='u'+(nextUnit+(run?.[1]||0));
    if(unitMap.has(id)){
      do{maxAllocatedId++;id='u'+maxAllocatedId;}while(unitMap.has(id));
    }
  }
  if(!retained)sequential.add(id);
  else if(unitMap.has(id)){
    // An ID can occur in two registry queues, or in both an offset run and a
    // later registered passage. Never join independent blocks. Keep the first
    // registered owner, moving only the collision into a separate ID range.
    let n=Number(id.slice(1));
    do{n+=1000000;}while(unitMap.has('u'+n));
    const split='u'+n;
    if(sequential.delete(id)){
      const prior=unitMap.get(id);
      prior.id=split;unitMap.delete(id);unitMap.set(split,prior);
      for(const part of copy.querySelectorAll('[data-unit="'+id+'"]'))part.dataset.unit=split;
    }else id=split;
  }
  // Split IDs must never shift the sequential fallback for unrelated lines.
  const num=Number((retained||id).slice(1));
  if(num>maxAllocatedId)maxAllocatedId=num;
  const unit={id,text,parts,marked:false,colour:null};
  unitMap.set(unit.id,unit);
  return unit;
}
// The printed sentence is continuous after a figure is moved. Preserve the earlier
// highlight boundaries inside it, even when the source HTML wraps whitespace differently.
function passageRanges(range){
  const breaks=retainedMarkIds?.preservedBreaks;
  if(!breaks)return [range];
  const ends=breaks[range.text.trim().replace(/\s+/gu,' ')];
  if(!Array.isArray(ends))return [range];
  const ranges=[];
  let start=0, normalized=0, next=0;
  for(const word of range.text.matchAll(/\S+/gu)){
    if(normalized)normalized++;
    const after=normalized+word[0].length;
    while(next<ends.length&&ends[next]<=after){
      const end=word.index+ends[next++]-normalized;
      ranges.push({start:range.start+start,end:range.start+end,text:range.text.slice(start,end)});
      start=end;
    }
    normalized=after;
  }
  ranges.push({start:range.start+start,end:range.end,text:range.text.slice(start)});
  // A later print correction may rejoin an already preserved sub-passage.
  return ranges.flatMap(part=>part.text.trim().length<range.text.trim().length?passageRanges(part):[part]);
}
 // Paragraphs split into sentences across inline emphasis. Other text blocks are whole units.
 let until=performance.now()+24;const reserved=new WeakSet();
const blocks=[...copy.querySelectorAll('h1,h2,h3,h4,h5,h6,li,td,th,caption,figcaption,dt,dd')];
for(const block of blocks){
  if(block.closest('[data-unit],[data-grouped-units]'))continue;
  const text=block.textContent;
  if(!text.trim())continue;
  const ranges=passageRanges({start:0,end:text.length,text}).map(r=>({...r,unit:newUnit(r.text,[],unitScope(block))}));
  if(ranges.length===1)block.dataset.unit=ranges[0].unit.id;
  else block.dataset.groupedUnits='';
  wrapRanges(block,ranges,reserved);
   if(shouldYield&&performance.now()>=until){await macroYield();until=performance.now()+24;}
}
const paragraphs=[...copy.querySelectorAll('p')];
for(const p of paragraphs){
  if(p.closest('[data-unit],[data-grouped-units]'))continue;const ranges=sentences(p.textContent).filter(s=>s.text.trim()).flatMap(passageRanges).map(s=>({...s,unit:newUnit(s.text,[],unitScope(p))}));wrapRanges(p,ranges,reserved);
   if(shouldYield&&performance.now()>=until){await macroYield();until=performance.now()+24;}
}
for(const figure of copy.querySelectorAll('svg,img')){if(figure.closest('[data-unit]'))continue;const u=newUnit(figure.getAttribute('aria-label')||figure.getAttribute('alt')||'Figure',[figure],unitScope(figure));figure.dataset.unit=u.id}
// Include loose labels such as the text introducing an exam pearl.
const loose=[],walker=document.createTreeWalker(copy,NodeFilter.SHOW_TEXT);let textNode;
 while(textNode=walker.nextNode()){
   if(!reserved.has(textNode)&&textNode.textContent.trim()&&!textNode.parentElement.closest('[data-unit],[data-reader-metadata]'))loose.push(textNode);
   if(shouldYield&&performance.now()>=until){await macroYield();until=performance.now()+24;}
 }
for(const n of loose){
  const u=newUnit(n.textContent,[],unitScope(n.parentElement));
  // Keep the original unit allocation for raw fences, without decorating their source.
  if(!HazzardChapterContent.isProseNode(n))continue;
  const s=document.createElement('span');s.dataset.unit=u.id;s.textContent=n.textContent;u.parts.push(s);n.replaceWith(s);
}
// Directional markup must not split the original text into different saved highlight units.


if(/^\d+s$/.test(String(copy.dataset.chapterId))){
  for(const intro of copy.querySelectorAll(':scope > p')){
    if(/^Study summary of Chapter\b/i.test(intro.textContent.trim())&&/\breference\.\s*$/i.test(intro.textContent)){
      intro.classList.add('study-source-intro');
    }
  }
}
for(const note of copy.querySelectorAll('.note')){
  if(!HazzardChapterContent.isProseNode(note))continue;
  const text=note.textContent.trim(),label=/^Note\s*[—–-]\s*table against text\b/i.test(text)?'Table against text':
    /^(?:Printed wording|Exam spelling|As printed|Left as printed)\b/i.test(text)||/\bLeft as printed\.\s*$/i.test(text)?'Printed wording':'';
  if(!label)continue;
  const details=document.createElement('details'),summary=document.createElement('summary');
  details.className='edition-note';summary.dataset.readerMetadata='edition-note';summary.textContent=label;
  note.before(details);details.append(summary,note);
}
// New navigation targets are assigned after mark identities, preserving saved highlights.
for(const {heading,target} of sectionTargets)if(!heading.id)heading.id=target;
// Keep callout appearance, Contents entries and saved unit identities unchanged.
for(const old of copy.querySelectorAll('h4')){
  if(!HazzardChapterContent.isProseNode(old))continue;
  if(!/^(Learning Objectives|Key Clinical Points)$/i.test(old.textContent.trim()))continue;
  const heading=document.createElement('h2');
  for(const attr of old.attributes)heading.setAttribute(attr.name,attr.value);
  heading.classList.add('callout-heading');heading.append(...old.childNodes);old.replaceWith(heading);
}
}
// Add book captions after mark identities are allocated, preserving saved highlights.
// Object identity comes only from the full TABLE/FIGURE identifier in the registry.
function evidencePageLabel(source){
  if(source.locatorUnconfirmed)return source.sectionLocator+'; exact printed page not supplied';
  if(source.pageRegion)return 'printed p. '+source.printedPage+' region; publisher PDF p. '+source.pdfPage+' region (1,824-page copy)';
  if(source.pdfCopy==='publisher-1824')return 'printed p. '+source.printedPage+'; publisher PDF p. '+source.pdfPage+' (1,824-page copy)';
  return source.pdfPageEnd?'PDF pp. '+source.pdfPage+'–'+source.pdfPageEnd:'PDF p. '+source.pdfPage;
}
function renderBookObjects(){
  const registry=provenanceRegistry,data=registry.bookObjects;
  for(const placement of data.placements){
    const target=copy.querySelector('[data-claim="'+placement.claim+'"]');if(!target||!HazzardChapterContent.isProseNode(target))continue;
    const object=data.objects[placement.label],caption=document.createElement('div');
    caption.className='book-caption';caption.dataset.bookObject=object.label;caption.dataset.objectMode=placement.mode;
    const title=document.createElement('strong');title.textContent=object.label+' — '+object.title;
    // Ordinary source citations remain in the embedded records, not the reading flow.
    caption.append(title);if(placement.mode==='reference'){const scope=document.createElement('span');scope.textContent='Reference only. '+placement.note;caption.append(scope)}const captionTarget=target.tagName==='TR'?target.closest('.table-wrap'):target;captionTarget[placement.position](caption);
  }
  // Reader-created comparisons are labelled as summaries, never as book objects.
  const woundTitles=['','Device-related and mucosal pressure injuries','Dressing choices by wound characteristics','Pressure injury mimics','Key clinical points'];
  for(const [i,table] of [...copy.querySelectorAll('.table-wrap')].entries()){
    if(!HazzardChapterContent.isProseNode(table))continue;
    const claim=table.dataset.claim;
    if(table.dataset.md)continue;
    if(data.placements.some(p=>p.mode==='excerpt'&&(p.claim===claim||table.querySelector('[data-claim="'+p.claim+'"]'))))continue;
    const title=table.getAttribute('aria-label');
    const caption=document.createElement('div');caption.className='book-caption reader-summary-caption';
    caption.textContent='Reader summary — '+(claim==='c47-catheter-fragments'?'Chronic catheter indications (continuation of TABLE 47-13)':title||'Clinical comparison');
    table.before(caption);
  }
}

// Provenance records remain untouched. Only exception citations enter the reading flow.
function claimReview(registry,id){
  const record=registry.claims[id],refs=record?.evidenceIds||[],sources=refs.map(key=>registry.evidence[key]);
  const negative=registry.reviewStatus.auditResults[id],pending=registry.reviewStatus.pendingSources[id];
  const valid=refs.length&&sources.every(source=>source&&(source.kind==='primary-source-audit'?source.url&&source.publishedAt:source.locatorUnconfirmed?source.kind==='chapter-text-audit'&&source.sectionLocator&&source.locatorQualification&&!('pdfPage' in source)&&!('printedPage' in source):Number.isInteger(source.pdfPage)&&source.pdfPage>0));
  const state=negative?.result==='unsupported'?'unsupportable':valid?(sources.some(source=>source.kind==='ocr-figure-audit')?'verified-ocr':sources.some(source=>source.kind==='rendered-page-audit'||(source.kind==='fact-index'&&source.indexType!=='NUMBER'))?'verified-page':'verified-source'):pending?'pending-source':'untouched';
  return {record,refs,sources,negative,pending,state};
}
function provenanceSourceKey(source){
  if(source.url)return 'url:'+source.url+'|'+(source.publishedAt||'');
  return JSON.stringify(['book',source.pdfCopy||'',source.chapter||'',source.printedPage||'',source.pdfPage||'',source.pdfPageEnd||'',source.locatorUnconfirmed?source.sectionLocator:(!source.pdfPage?(source.shortSource||source.shortCitation||source.citation||''):'')]);
}
function renderVerification(){
  const registry=provenanceRegistry,evidence=registry.evidence,entries=new Map();
  const foot=document.createElement('section'),heading=document.createElement('h2'),list=document.createElement('ol');
  foot.className='provenance-references';foot.dataset.readerMetadata='references';foot.id='provenance-references-'+copy.dataset.chapterId;heading.textContent='References and source notes';foot.append(heading,list);
  // Existing explicitly documented opposing book statements; this is presentation scope, not a new audit.
  const opposingClaims=new Set(['c63-dlb-timing','c63-dlb-timing-chapter61','c63-dlb-timing-conflict','c61-compare-dlb']);
  const opposingEvidence=['publisher-20260920-c61-p941','publisher-20260920-c63-p984'];
  function reference(source,key,note,evidenceId){
    let entry=entries.get(key);
    if(!entry){
      const li=document.createElement('li'),citation=document.createElement('span'),details=document.createElement('div'),backlinks=document.createElement('span');
      const number=entries.size+1;li.id='source-note-'+copy.dataset.chapterId+'-'+number;li.dataset.sourceKey=key;li.tabIndex=-1;
      citation.className='reference-source';citation.textContent=source.url?(source.shortSource||source.source||source.citation)+', '+(source.publishedAt||''):(source.shortSource||source.shortCitation||source.citation||'Source not yet established')+(source.pdfPage||source.locatorUnconfirmed?', '+evidencePageLabel(source):source.locator?'; '+source.locator:'');
      if(source.url){const a=document.createElement('a');a.href=source.url;a.textContent=' Source';a.target='_blank';a.rel='noopener noreferrer';citation.append(a)}
      details.className='reference-details';backlinks.className='reference-backlinks';li.append(citation,details,backlinks);list.append(li);
      entry={number,li,details,backlinks,notes:new Set(),evidenceIds:new Set(),uses:0};entries.set(key,entry);
    }
    if(evidenceId){entry.evidenceIds.add(evidenceId);entry.li.dataset.evidenceIds=JSON.stringify([...entry.evidenceIds]);}
    if(note&&!entry.notes.has(note)){const p=document.createElement('p');p.textContent=note;entry.details.append(p);entry.notes.add(note)}
    return entry;
  }
  for(const node of copy.querySelectorAll('[data-claim]')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    const id=node.dataset.claim,review=claimReview(registry,id),{record,refs,sources,negative,pending,state}=review;
    node.dataset.reviewStatus=state;
    if(registry.contextPolicy?.roles?.[id])node.classList.add('book-context');
    const unverified=!state.startsWith('verified-'),primary=sources.some(s=>s?.kind==='primary-source-audit'),opposing=opposingClaims.has(id),superseded=sources.some(s=>s?.supersededBy)||!!pending?.supersededBy;
    if(!unverified&&!primary&&!opposing&&!superseded)continue; // No element, text, superscript or hidden stamp for routine verified claims.
    const selected=new Map();
    function add(source,note,evidenceId){if(!source)return;const key=provenanceSourceKey(source),entry=reference(source,key,note,evidenceId);selected.set(key,entry)}
    if(unverified){
      const note=state==='unsupportable'?'UNVERIFIED — checked and unsupported. Do not learn this claim. '+negative.reason:state==='pending-source'?'UNVERIFIED — pending source. '+pending.reason:'UNVERIFIED — no claim-specific review. '+(record?.reviewBasis||'No claim-specific source search or review has been recorded.');
      if(state==='unsupportable'&&negative.checkedSources?.length){for(const source of negative.checkedSources)add(source,note+' Audit: '+negative.reviewer+'; '+negative.checkedAt+'.')}
      else if(pending?.source)add({...pending.source,chapter:record?.chapter},note);
      else add({shortSource:'Source not yet established',chapter:record?.chapter},note);
    }
    if(primary||opposing||superseded){
      for(const [i,source]of sources.entries()){
        const note=source?.supersessionType==='source-discrepancy'?(source.discrepancyLabel||'Opposing source accounts.')+(source.supersessionReason?' '+source.supersessionReason:''):source?.supersededBy?'Historical source; a replacement source is cited alongside it.':opposing?'Opposing book statements are retained without reconciliation.':source?.kind==='primary-source-audit'?'Primary source.':'';
        add(source,note,refs[i]);
        if(source?.supersededBy)add(evidence[source.supersededBy],source.comparisonLinkLabel||'Replacement or opposing source.',source.supersededBy);
      }
      if(pending?.supersededBy)add(evidence[pending.supersededBy],'Correction to the historical claim; its original attribution remains pending.',pending.supersededBy);
      if(opposing)for(const eid of opposingEvidence)add(evidence[eid],'Opposing book statements are retained without reconciliation.',eid);
    }
    const sup=document.createElement('sup');sup.className='provenance-ref';sup.dataset.readerMetadata='citation';sup.dataset.referenceFor=id;
    for(const entry of selected.values()){
      if(sup.childNodes.length)sup.append(document.createTextNode(','));
      const a=document.createElement('a'),use=++entry.uses;a.id='source-cite-'+copy.dataset.chapterId+'-'+entry.number+'-'+use;a.href='#'+entry.li.id;a.textContent=String(entry.number);a.setAttribute('role','doc-noteref');a.setAttribute('aria-label','Source note '+entry.number);
      a.onclick=event=>{event.preventDefault();showChapterInfo();entry.li.scrollIntoView({block:'nearest'});entry.li.focus({preventScroll:true});};
      sup.append(a);
      const back=document.createElement('a');back.href='#'+a.id;back.textContent='↩';back.setAttribute('aria-label','Return to citation '+entry.number+', occurrence '+use);
      back.onclick=event=>{event.preventDefault();if(chapterInfo().open)chapterInfo().close();revealReading(a,{block:'center'});a.focus({preventScroll:true});};
      entry.backlinks.append(document.createTextNode(' '),back);
      const inspect=document.createElement('button');inspect.type='button';inspect.className='quiet';inspect.dataset.sourceReview=id;
      inspect.textContent='Source details';inspect.setAttribute('aria-label','Source details for citation '+entry.number+'.'+use);
      inspect.onclick=()=>showClaimProvenance(node);entry.backlinks.append(inspect);
    }
    let target=node;
    if(node.tagName==='TR')target=node.lastElementChild;
    else if(node.matches('table,.table-wrap'))target=[...node.querySelectorAll('td,th')].at(-1)||node;
    else if(node.matches('ul,ol'))target=node.lastElementChild||node;
    else if(node.tagName==='FIGURE')target=node.querySelector('figcaption')||node;
    target.append(sup);
  }
  if(entries.size)copy.append(foot);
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
  if(panel.open&&panel.dataset.primary!=='true'){const r=panel.getBoundingClientRect(),panelW=r.width/zoomFactor,panelH=r.height/zoomFactor,tabs=appTabs.getBoundingClientRect().height/zoomFactor;panel.style.setProperty('--sheet-left',(left+(width-panelW)/2)+'px');panel.style.setProperty('--sheet-top',Math.max(top,top+height-tabs-panelH)+'px')}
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
$('#revisionBack').onclick=()=>{
  const previous=router.trail().previousURL;
  const params=previous?new URL(previous,location.href).searchParams:null;
  if(params?.get('chapter')===cid && !params.has('panel') && params.get('view')!=='questions' && router.canBack())router.back();
  else router.go('?chapter='+encodeURIComponent(cid)+'&resume=1',{replace:true});
};
function closePanel(){
  if(closingHistory)return;
  if(router.canBack?.()){router.back();return;}
  const url=new URL(location.href);
  if(url.searchParams.get('panel')==='whatsNew'){router.go('?home=1');return;}
  if(url.searchParams.get('debug')==='1'||url.searchParams.get('panel')==='diagnostics'){
    router.go('?tab=settings');return;
  }
  if(url.searchParams.has('panel')||url.searchParams.has('find')||url.searchParams.has('examPages')){
    for(const key of ['panel','find','examPages'])url.searchParams.delete(key);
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
settingsBackup.innerHTML='<h2 id="backupHeading">'+HazzardIcon('box')+'<span>Backup</span></h2>';
backupPart.hidden=false;settingsBackup.append(backupPart);settingsPage.append(settingsBackup);
settingsParts.set('backup',settingsBackup);
 // Exam links stay on and printed-book highlighting stays off.
const examLinkLabel=document.createElement('label'),examLinksToggle=document.createElement('input');
examLinkLabel.className='exam-link-preference';examLinksToggle.type='checkbox';
function showExamLinks(){document.body.classList.toggle('reading-exam-links',examLinksToggle.checked);window.HazzardEvidence?.syncCaseLabels(document);}
examLinksToggle.checked=true;
document.documentElement.classList.add('hide-printed-marks');

const offlineGroup=document.createElement('section');offlineGroup.className='settings-appearance';offlineGroup.setAttribute('aria-labelledby','offlineHeading');
offlineGroup.innerHTML='<h2 id="offlineHeading">'+HazzardIcon('download')+'<span>Offline</span><button type="button" class="tip" popovertarget="offlineNotebookNote" aria-label="About the offline copy">'+HazzardIcon('info')+'</button></h2><p id="settingsOfflineStatus" class="meta" role="status">Preparing offline storage</p><div class="card-actions"><button type="button" id="downloadOffline" hidden></button><button type="button" id="redownloadOffline" hidden aria-describedby="offlineNotebookNote">'+HazzardIcon('redo')+'<span>Download again</span></button></div><p id="offlineNotebookNote" popover class="tip-text">The offline copy lets the reader open without a connection. Downloading it again replaces the reader\u2019s files only. Your notes and highlights are not affected.</p>';
const advanced=document.createElement('section');advanced.id='settingsAdvanced';advanced.className='settings-appearance';advanced.setAttribute('aria-labelledby','advancedHeading');
advanced.innerHTML='<h2 id="advancedHeading">Advanced</h2><a class="settings-row" href="?tab=settings&amp;panel=diagnostics">Diagnostics</a>';
advanced.append($('#keepOnPhone'),$('#storageProtectionHelp'));
settingsParts.set('diagnostics',$('#readerDebug'));
settingsPage.append(settingsPage.querySelector('.settings-exam-date'),offlineGroup,advanced,settingsBackup);
const appearanceGroup=document.createElement('section');appearanceGroup.className='settings-appearance';
for(const [selector,icon] of [['#themeLabel','sun'],['#fontLabel','page'],['.settings-controls .settings-label:first-child','text'],['.settings-exam-date label','calendar']]){
  document.querySelector(selector)?.insertAdjacentHTML('afterbegin',HazzardIcon(icon)+' ');
}
 const displayHeading=document.createElement('h2');displayHeading.textContent='Text and theme';appearanceGroup.append(displayHeading,settingsPage.querySelector('.settings-controls'));settingsPage.prepend(appearanceGroup);
const sectionHeading=document.createElement('div');sectionHeading.className='nav-page-title';
const sectionTitle=document.createElement('h1');
sectionHeading.append(sectionTitle);libraryHeader.after(sectionHeading);
let requestedFlashcardScope;
function displayPane(name,snap=null){
  dismissMarkBar();setHeaderHidden(false);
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
    if($('#practiceSyllabus').hidden)content.textContent='Required syllabus is not available in this release.';
    else if(!content.dataset.loaded){
      paneReady=Promise.all([HazzardLoadScript('js/marked.min.js'),fetch('chapters/required_syllabus.md')]).then(async ([,response])=>{
        if(!response.ok)throw Error('Syllabus unavailable');
        const source=await response.text();
        const template=document.createElement('template');template.innerHTML=marked.parse(source);
        template.content.querySelector('h1')?.remove();
        for(const link of template.content.querySelectorAll('a'))link.replaceWith(...link.childNodes);
        for(const block of template.content.querySelectorAll('div[dir=rtl]'))HazzardChapterContent.isolateMixedText(block);
        content.replaceChildren(template.content);content.dataset.loaded='1';
      }).catch(()=>{content.textContent='Required syllabus is not available in this release.';});
    }
  }
  if(name==='notebook'){
    syncBookmark();
    if(!snap){
      const saved=HazzardScreenResume.get('notebook');
      if(saved?.notebookQuery)snap=saved;
    }
    if(snap&&typeof snap.notebookQuery==='string')$('#notebookSearch').value=snap.notebookQuery;
    else if(enteringNotebook)$('#notebookSearch').value='';
    if(enteringNotebook)for(const box of $$('#notebookChapterList details[data-notebook-chapter]'))box.open=false;
    paneReady=notebook.show(snap);
   }if(name==='practice'){refreshMissedCount();refreshReview();}
  if(name==='revision'){
    const base=baseChapterId(cid),chapter=orderedChapters.find(c=>String(c.number)===base);
    $('#revisionChapter').textContent=chapter?(isSpecialChapter(base)?'':'Chapter '+base+' · ')+chapter.title:'Chapter '+base;
    const chapterId=cid;
    paneReady=HazzardLoadScript('js/cram.js').then(()=>{
      if(panel.open&&panel.dataset.currentPane==='revision'&&cid===chapterId)return HazzardCram.showRevision($('#revisionCards'),chapterId);
    });
  }
  if(name==='cram')paneReady=Promise.all([HazzardLoadScript('js/cram.js'),HazzardLoadScript('js/law-cards.js')]).then(()=>{
    if(panel.open&&panel.dataset.currentPane==='cram')return HazzardCram.render(pane,snap?.cram||(new URL(location.href).searchParams.has('resume')?savedCramPlace():null));
  });
  const primary=name!=='contents';panel.dataset.primary=String(primary);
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
  if(name==='tools'){
    const debug=new URL(location.href).searchParams.get('debug')==='1';
    const sectionPage=debug?$('#readerDebug'):section;
    settingsPage.classList.toggle('settings-subpage',!!sectionPage);
    for(const node of settingsPage.querySelectorAll('.settings-active-section,.settings-section-path'))node.classList.remove('settings-active-section','settings-section-path');
    if(sectionPage){
      sectionPage.classList.add('settings-active-section');
      for(let parent=sectionPage.parentElement;parent&&parent!==settingsPage;parent=parent.parentElement){
        parent.classList.add('settings-section-path');
        if(parent.tagName==='DETAILS')parent.open=true;
      }
    }
    $('#examDateSave').hidden=section!==settingsParts.get('exam-date');
    HazzardPlan.syncSettings(true);
    const diagnostics=$('#readerDebug');diagnostics.hidden=sectionPage!==diagnostics;
    if(!diagnostics.hidden)paneReady=HazzardLoadScript('js/reader-debug-export.js').then(()=>HazzardDebug.show());
    if(section||debug)sectionTitle.textContent=debug?'Diagnostics':section.id==='readerDebug'?'Diagnostics':section.querySelector(':scope>summary,:scope>label,:scope>h2')?.textContent||'Settings';
    // A settings subpage is the only visible section. Scrolling that section
    // to y=0 would hide its first row under the fixed header.
    if(sectionPage){
      if(sectionPage.tagName==='DETAILS')sectionPage.open=true;
      const child=sectionPage.querySelector('[data-pane]');if(child)child.hidden=false;
      scrollPositions.set(pane,{y:pane.scrollTop,from:pane.scrollTop});setHeaderHidden(false);
    }
  }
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
   document.title=screen+' — Hazzard Reader';
  const title=$('#chapterHeaderTitle');
  statisticsTitle||={text:title.textContent,title:title.title,label:title.getAttribute('aria-label')||'',disabled:title.disabled,panel:title.dataset.panel,controls:[...document.querySelectorAll('#findToggle')].map(n=>[n,n.hidden])};
   title.textContent=title.title=screen;title.setAttribute('aria-label',screen);title.disabled=true;title.removeAttribute('data-panel');title.removeAttribute('aria-expanded');
  for(const [node]of statisticsTitle.controls)node.hidden=true;
  document.body.classList.add('statistics-open');delete chapterHeader.dataset.library;libraryHeader.hidden=true;setHeaderHidden(false);
  if(mcq)disposeQuestions();
  currentView='reader';
  for(const id of ['reader','desk','library'])$('#'+id).hidden=true;
  $('#readerViewport').hidden=false;
  findBar.hidden=true;document.body.classList.remove('finding');
  const ready=HazzardStats.open($('#readerViewport'),snap?.stats||null);if(pane){displayPane(pane,snap);document.title=(pane==='flashcards'?'Flashcards':sectionTitle.textContent)+' — Hazzard Reader';}syncTabs();viewport();return ready;
}
function openStatistics(){
  return router.go('?stats=1');
}
// The spot on screen when the reader is covered; Notebook's reading place and bookmark use it.
let liveNotebookPlace=null;
function renderScreen(state,snap=null){
  delete document.documentElement.dataset.initialHome;
  if(state?.hazzardPane==='notebook'&&currentView==='reader'&&!$('#reader').hidden&&readingPage&&!copy.dataset.notLoaded&&!mcq?.active)liveNotebookPlace=currentPlace();
  clearResumeNotice();
  scrollIntentUntil=0;
  if(state?.hazzardStats){hidePanel();return renderStatistics(state.hazzardPane,snap);}
  closeStatistics();
  const id=state?.hazzardView||'reader',changed=id!==currentView;
  if(state?.hazzardPane||id!=='reader'){finishNativeSelection();clearEraseMode();}
  hidePanel();currentView=id;if(id==='library')routeChapterSort();syncLibraryHeader();
  for(const v of ['reader','desk','library'])$('#'+v).hidden=v!==id;
  $('#readerViewport').hidden=id!=='reader';
  examBar.hidden=!(state?.hazzardExam&&examPages.length);document.body.classList.toggle('examining',!examBar.hidden);if(examBar.hidden)for(const p of examPages)p.classList.remove('exam-current');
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
  const chViewTitle=currentMode==='questions'&&!['bank','mock'].includes(cid)?chapterTitle.replace(/ \(Study\)$/,'')+' (Questions)':chapterTitle;
   const viewTitle=state?.hazzardPane==='flashcards'?flashHeader.textContent:state?.hazzardPane?sectionTitle.textContent:id==='desk'?'Home':id==='library'?'Chapters':cid==='bank'?(launchParams.get('review')==='1'?(launchParams.get('today')==='1'?'Start today':'Review'):(launchParams.get('concepts')==='1'||launchParams.has('concept'))?'Weak concepts':'Question bank'):cid==='mock'?(launchParams.get('simulation')==='1'?'Exam simulation':'Mock builder'):chViewTitle;
  document.title=viewTitle+' — Hazzard Reader';
  if(!state?.hazzardPane&&id==='desk')refreshResume();
  if(!state?.hazzardPane&&id==='library'){
    const sortPromise=sortChapterRows();
    const marksPromise=refreshLibraryMarks();
    const saved=snap?.library||HazzardScreenResume.get('chapters');
    if(saved){
      paneReady=Promise.all([sortPromise,restoreLibrarySnapshot(saved,marksPromise)]);
    }else{
      setLibrarySearch({});
      if($('#chapterSearch').value||$('#library').hasAttribute('data-searching')){$('#chapterSearch').value='';searchChapters();}
      sortPromise.then(()=>syncLibraryCurrentChapter());
    }
  }
  if(changed){
    if(id==='reader'&&!readerScroll.hasAttribute('data-pending-layout'))scrollReadingTo(lastReaderY);
    if(id!=='library')window.scrollTo(0,snap?.windowY??state?.hazzardWindowY??0);
  }
  syncTabs();syncMarkingUI();updateStorageNotice();viewport();return paneReady;
}
function navigateUI(id,pane=null,find=false,replace=false,exam=false,extraState={}){
  if(closingHistory)return;
  finishNativeSelection();
  if(!replace&&panel.open&&panel.dataset.currentPane==='contents'&&pane!=='contents')replace=true;
  // Opening a Home URL does not mean the chapter underneath it was read.
  if(panel.open&&panel.dataset.currentPane==='cram')rememberCramPlace();
  if(currentView==='reader'&&!(replace&&id==='desk'&&new URL(location.href).searchParams.get('home')==='1')){mcq?.remember();rememberPlace();lastReaderY=readerScroll.scrollTop}
  const snapshot=captureRouteSnapshot();
  rememberTabVisit(snapshot);
  const previous={...history.state,hazzardSurfaceY:snapshot.surfaceY,hazzardReadingAnchor:snapshot.readingAnchor||history.state?.hazzardReadingAnchor,hazzardView:currentView,hazzardReaderY:lastReaderY,hazzardWindowY:snapshot.windowY};
  const next={...previous,...extraState,hazzardPreviousURL:replace?previous.hazzardPreviousURL:location.href,hazzardPreviousMock:previous.hazzardPreviousMock,hazzardView:id,hazzardPane:pane,hazzardFind:find,hazzardExam:exam,hazzardReaderY:lastReaderY,hazzardDepth:(previous.hazzardDepth||0)+(replace?0:1)};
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
  url.searchParams.delete('panel');url.searchParams.delete('find');url.searchParams.delete('examPages');
  if(pane&&!['tools','practice','notebook','flashcards'].includes(pane))url.searchParams.set('panel',pane);
  if(find)url.searchParams.set('find','1');if(exam)url.searchParams.set('examPages','1');
  const committed=router.commitUI(url,next,replace,snapshot);
  if(id!=='reader')dismissMarkBar();
  renderScreen(committed,committed?.hazzardSnapshot||null);
}
function openPanel(name,trigger){
  if(name==='backup')HazzardStorage.requestPersistence();
  if(name==='contents'&&(['bank','mock','drugs'].includes(cid)||$('#statsViewport')))return;
  if(closingHistory){queuedOpen={name,trigger};return}
  if(name==='contents'&&currentView!=='reader'){returnReading(()=>openPanel(name,trigger));return}
  if(panel.open&&panel.dataset.currentPane===name){if(panel.dataset.primary==='true')return;closePanel();return}
  anchor=trigger||document.activeElement;
  const child=panel.open&&((['qbank','mock','missed','session','cram','flashcards'].includes(name)&&panel.dataset.currentPane==='practice')||(name==='whatsNew'&&panel.dataset.currentPane==='tools')||(name==='backup'&&panel.dataset.currentPane==='notebook'));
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

function showClaimProvenance(node){
  const id=node.dataset.claim,{record,sources,state,pending,negative}=claimReview(provenanceRegistry,id);
  const info=chapterInfo(),body=info.querySelector('.provenance-content');body.replaceChildren();body.hidden=false;
  info.querySelector('.chapter-info-body').hidden=true;
  info.querySelector('#chapterInfoHeading').textContent='Source details';
  info.querySelector('header button')?.setAttribute('aria-label','Close source details');
  function line(text){const p=document.createElement('p');p.textContent=text;body.append(p)}
  line('reviewStatus: '+state);
  const entries=sources.filter(Boolean);
  if(!entries.length)line('Evidence class: none recorded');
  const list=document.createElement('ol');body.append(list);
  function sourceEntry(source,kind){
    const li=document.createElement('li'),label=document.createElement('div'),citation=document.createElement('div');
    label.textContent=kind==='pending source (not verified)'?'Source awaiting verification':'Evidence class: '+(source.kind||kind);
    const work=source.shortSource||source.shortCitation||source.citation||source.source||'Source not yet established';
    const chapter=source.chapter||record?.chapter;
    const location=source.url?(source.publishedAt||''):[source.pdfPage||source.locatorUnconfirmed?evidencePageLabel(source):source.locator||'',!source.printedPage&&!source.locatorUnconfirmed&&!/printed\s+p/i.test(work+' '+(source.locator||''))?'Printed page not recorded':''].filter(Boolean).join('; ');
    citation.textContent=work+(chapter&&!source.url&&!/ch(?:apter)?\.?\s*\d/i.test(work)?', chapter '+chapter:'')+(location?'; '+location:'');
    li.append(label,citation);
    if(source.url){const a=document.createElement('a');a.href=source.url;a.textContent='Read source';a.target='_blank';a.rel='noopener noreferrer';li.append(a)}
    list.append(li);
  }
  for(const source of entries)sourceEntry(source,'none recorded');
  if(!entries.length&&pending?.source)sourceEntry(pending.source,'pending source (not verified)');
  if(negative?.reason)line(negative.reason);
  else if(pending?.reason)line(pending.reason);
  else if(!entries.length)line(record?.reviewBasis||'No claim-specific source review recorded.');
  if(!info.open)info.showModal();
}
document.addEventListener('contextmenu',event=>{if(event.target.closest?.('#copy,.mcq-explanation')&&window.isReaderControl&&matchMedia('(pointer:coarse)').matches&&!browserSelectsReaderText()&&!isReaderControl(event.target))event.preventDefault();},true);
// A dismissing tap is consumed: it must never also mark the text underneath.
document.addEventListener('pointerdown',e=>{outsideStarted=panel.open&&!panel.contains(e.target)},true);
document.addEventListener('click',e=>{if(panel.open&&panel.dataset.primary!=='true'&&!panel.contains(e.target)&&!e.target.closest('#appTabs,#chapterHeader,#findBar,#markBar,#examBar,#readerUpdateButton')&&(outsideStarted||e.detail===0)){outsideStarted=false;e.preventDefault();e.stopImmediatePropagation();closePanel()}},true);
let lastReaderY=0;
function view(id,opts={}){
  if(!['reader','desk','library'].includes(id))return;
  if(opts.fromHistory){renderScreen(history.state);return}
  if(id==='reader'){returnReading();return}
  if(id===currentView&&!panel.open)return;
  if(chapterInfo().open)chapterInfo().close();navigateUI(id,null,false,!!opts.replace);
}
function colourLabel(value){return value==='green'?'Red underline':value[0].toUpperCase()+value.slice(1)}
// Record a character in the first visible text line, including its screen offset.
let lastReadingAnchor=null,anchorFrame=0,anchorWidth=innerWidth,resizeGuardUntil=0,readerHasScrolled=false;
function readingTopEdge(){
  const v=readerScroll.getBoundingClientRect();
  const hdrBottom=!chapterHeader.classList.contains('is-collapsed')?Math.max(chapterHeader.getBoundingClientRect().bottom,(window.visualViewport?.offsetTop||0)+chapterHeader.offsetHeight):0;
  return Math.max(0,v.top,hdrBottom,!findBar.hidden?findBar.getBoundingClientRect().bottom:0);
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
  if(anchorWidth!==innerWidth){anchorWidth=innerWidth;resizeGuardUntil=performance.now()+260;viewport();syncHeaderHeight();if(!document.querySelector('dialog:modal'))holdReadingAnchor(lastReadingAnchor||(readerScroll.scrollTop>=1?visibleReadingAnchor():null));}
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
 function readDisplay(){try{const p=JSON.parse(localStorage.getItem('stage-a-display-v4')||'null');examLinksToggle.checked=true;showExamLinks();if(p){if(sizes.includes(p.size))size=p.size;if(markColours.includes(p.colour))colour=p.colour;}fontChoice=p?.font==='inter'?'inter':'noto';HazzardTheme.select(p?.theme)}catch{}}
readDisplay();
addEventListener('storage',event=>{if(event.key===null||event.key==='stage-a-display-v4'){readDisplay();applyDisplay();}});
document.addEventListener('focusin',viewport);document.addEventListener('focusout',()=>setTimeout(viewport,0));
applyDisplay();window.visualViewport?.addEventListener('resize',viewport);window.visualViewport?.addEventListener('scroll',viewport);window.addEventListener('resize',viewport);
document.addEventListener('click',e=>{
  const findShortcut=e.target.closest('a[data-focus-search]');
  if(findShortcut&&!e.defaultPrevented&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){
    e.preventDefault();navigateUI('library',null,false,false,false,{hazzardFocusSearch:true});$('#chapterSearch').focus({preventScroll:true});return;
  }
  const plainClick=!e.defaultPrevented&&e.button===0&&!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey;
  const simulationLink=e.target.closest('a[href*="simulation=1"]:not([href*="&result="])');
  if(plainClick&&simulationLink&&cid==='mock'&&new URL(location.href).searchParams.get('simulation')==='1'&&new URL(simulationLink.href).search===location.search){e.preventDefault();returnReading(()=>mcq?.show());return;}
  const b=e.target.closest('button');if(!b)return;
  const buttonHref=btn=>{
    if(btn.dataset.tab)return tabRoots[btn.dataset.tab]||'';
    if(btn.dataset.mock)return '?chapter=mock&n='+encodeURIComponent(btn.dataset.mock);
    if(btn.dataset.chapter)return '?chapter='+encodeURIComponent(btn.dataset.chapter)+(btn.dataset.hash?'#'+encodeURIComponent(btn.dataset.hash):'');
    if(btn.hasAttribute('data-chapter-questions')&&cid){const base=baseChapterId(cid),st=base==='law'?'laws':base==='articles'?'articles':base+'s';return '?chapter='+encodeURIComponent(st)+'&view=questions';}
    if(btn.dataset.panel==='missed')return '?chapter=bank#missed';
    if(btn.dataset.panel==='cram')return '?panel=cram';
    if(btn.id==='openStatistics')return '?stats=1';
    if(btn.dataset.jump&&readingPage&&cid&&btn.dataset.jump!=='copy')return '?chapter='+encodeURIComponent(cid)+'#'+encodeURIComponent(btn.dataset.jump);
    return '';
  };
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey){
    const dest=buttonHref(b);
    if(dest){e.preventDefault();e.stopImmediatePropagation();window.open(new URL(dest,location.href).href,'_blank','noopener');return;}
  }
  if(b.dataset.tab){handleTab(b);return}
  if(b.dataset.mock)openChapter('mock',{n:b.dataset.mock});
  else if(b.dataset.chapter){
    openChapter(b.dataset.chapter,{hash:b.dataset.hash});
  }
  else if(b.dataset.panel==='missed')openChapter('bank',{hash:'missed'});
  else if(b.dataset.panel)openPanel(b.dataset.panel,b);
  else if(b.dataset.view)view(b.dataset.view);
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
panel.addEventListener('cancel',e=>{e.preventDefault();closePanel();});
panel.addEventListener('click',e=>{if(e.target!==panel)return;const box=panel.getBoundingClientRect();if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)closePanel();});
$('#closePanel').onclick=()=>{
  if(panel.open&&panel.dataset.primary!=='true')focusAfterPanelClose=(panel.dataset.currentPane==='contents'?$('#chapterHeaderTitle'):anchor)||$('#chapterHeaderTitle');
  closePanel();
};
document.addEventListener('auxclick',e=>{
  if(e.button!==1||e.defaultPrevented)return;
  const b=e.target.closest('button');if(!b)return;
  const dest=b.dataset.tab?tabRoots[b.dataset.tab]:b.dataset.mock?'?chapter=mock&n='+encodeURIComponent(b.dataset.mock):b.dataset.chapter?'?chapter='+encodeURIComponent(b.dataset.chapter)+(b.dataset.hash?'#'+encodeURIComponent(b.dataset.hash):''):b.hasAttribute('data-chapter-questions')&&cid?'?chapter='+encodeURIComponent(baseChapterId(cid)==='law'?'laws':baseChapterId(cid)==='articles'?'articles':baseChapterId(cid)+'s')+'&view=questions':b.dataset.panel==='missed'?'?chapter=bank#missed':b.dataset.panel==='cram'?'?panel=cram':b.id==='openStatistics'?'?stats=1':b.dataset.jump&&readingPage&&cid&&b.dataset.jump!=='copy'?'?chapter='+encodeURIComponent(cid)+'#'+encodeURIComponent(b.dataset.jump):'';
  if(dest){e.preventDefault();window.open(new URL(dest,location.href).href,'_blank','noopener');}
});
document.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&!e.altKey&&e.key.toLowerCase()==='f'){
    if(!document.querySelector('dialog[open]:not(#panel)')&&!panel.open&&!document.querySelector('#mcqViewport[data-timed-exam]')){
      if(currentView==='library'){e.preventDefault();openFind();return;}
      if(currentView==='reader'&&cid==='drugs'){
        const drugSearch=$('#drugSearch');
        if(drugSearch&&!drugSearch.hidden){e.preventDefault();setHeaderHidden(false);drugSearch.focus({preventScroll:true});if(drugSearch.value)drugSearch.select();return;}
      }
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
      const pUrl=new URL(location.href),subPane=['whatsNew','diagnostics','backup','cram','mock','missed','revision'].includes(pUrl.searchParams.get('panel')||'')||pUrl.searchParams.get('debug')==='1';
      if(panel.dataset.primary!=='true'||subPane){
        e.preventDefault();
        if(panel.dataset.primary!=='true')focusAfterPanelClose=(panel.dataset.currentPane==='contents'?$('#chapterHeaderTitle'):anchor)||$('#chapterHeaderTitle');
        closePanel();
      }
    }else if(!findBar.hidden){e.preventDefault();closeFind();}
    else if(!markBar.hidden){e.preventDefault();dismissMarkBar(true);}
    else if(erasing){e.preventDefault();clearEraseMode();}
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
const readingText='#copy,.mcq-explanation';
document.addEventListener('dragstart',e=>{if(e.target.closest?.(readingText)&&window.isReaderControl&&!browserSelectsReaderText()&&!isReaderControl(e.target))e.preventDefault();},true);
document.addEventListener('selectstart',e=>{if(e.target.closest?.(readingText)&&window.isReaderControl&&!browserSelectsReaderText()&&!isReaderControl(e.target))e.preventDefault();},true);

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
addEventListener('hazzard-answer-highlight-error',e=>flash(e.detail,6000));
function syncMarkingUI(){
  const underline=!erasing&&colour==='green';document.documentElement.dataset.markStyle=erasing?'erase':underline?'underline':'fill';
  document.documentElement.style.setProperty('--current-mark',erasing||underline?'transparent':'var(--hl-'+colour+')');
  markBar.hidden=panel.open||currentView!=='reader'||$('#highlightEditor').hidden;
  if(markBar.hidden&&markBar._watcher){markBar._watcher.destroy();markBar._watcher=null;}
  document.body.classList.toggle('mark-bar-open',!markBar.hidden);
}
function syncTabs(){
  const pane=document.body.classList.contains('flashcards-open')?'flashcards':panel.open?panel.dataset.currentPane:null;
  const active=activeTab();
  syncTrailButtons();
  const modes=chapterHeader.querySelector('.chapter-switch');
  const chapterView=readingPage&&currentView==='reader'&&!$('#statsViewport')&&modes.childElementCount>0;
  modes.hidden=!chapterView||!!pane||!examBar.hidden;
  const questionSearch=$('#mcqViewport.is-directory [data-chapter-question-search]');
  if(questionSearch)$('#findToggle').setAttribute('aria-expanded',String(!questionSearch.hidden));
  chapterHeader.classList.toggle('study-header',chapterView);
  const utility=!pane&&!chapterView&&currentView==='reader'&&(cid==='bank'||cid==='mock'||!!$('#statsViewport'));
  chapterHeader.toggleAttribute('data-utility-header',utility);
   const sectionMode=readingPage&&currentView==='reader'&&!$('#statsViewport')&&currentMode!=='questions'&&!mcq?.active&&!pane&&findBar.hidden&&examBar.hidden;
  document.body.classList.toggle('reader-section-mode',sectionMode);
  if(sectionMode)HazzardSections.refresh();
  for(const b of appTabs.querySelectorAll('[data-tab]')){if(b.dataset.tab===active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');if(b.dataset.panel)b.setAttribute('aria-expanded',String(b.dataset.tab===active&&!!pane))}
  fab.hidden=active==='notebook';
  for(const button of chapterHeader.querySelectorAll('[data-panel="contents"]'))button.setAttribute('aria-expanded',String(pane==='contents'));
}
// Keep tab destinations and full trail snapshots in sessionStorage (localStorage stays untouched).
const tabRoots={home:'?home=1',chapters:'?tab=chapters',drugs:'?chapter=drugs',notebook:'?tab=notebook',practice:'?practice=1',tools:'?tab=settings'};
// The last screen of each bottom tab: device-local, so it survives the app being killed; never in backups.
const tabMemoryKey='hazzard-tab-visits:'+location.pathname;
let tabVisits={},lastChapterContext=initialLast?baseChapterId(initialLast):'';
try{tabVisits=JSON.parse(localStorage.getItem(tabMemoryKey)??sessionStorage.getItem(tabMemoryKey)??'{}')||{};}catch{}
function syncLibraryCurrentChapter(){
  const target=readingPage&&cid?baseChapterId(cid):(lastChapterContext||baseChapterId(readJSON(PLACE_KEY,{}).last?.chapter||''));
  for(const row of $$('#chapterRows [data-chapter-row]')){
    const match=Boolean(target)&&(row.dataset.chapterRow===target||row.dataset.readingChapter===target);
    row.toggleAttribute('data-current-chapter',match);
    if(match)row.setAttribute('aria-current','location');else row.removeAttribute('aria-current');
  }
}
async function restoreLibrarySnapshot(libSnap,marksPromise){
  syncLibraryCurrentChapter();
  const href=location.href;
  setLibrarySearch(libSnap);
  $('#chapterSearch').value=libSnap.query||'';
  const search=searchChapters(libSnap.groups);
  if(Number.isFinite(libSnap.listY))chapterListY=libSnap.listY;
  await search;
  if(libSnap.askedOpen?.length)await marksPromise;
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
  if((!pane||pane==='contents')&&currentView==='reader'&&['articles','drugs'].includes(cid)&&new URLSearchParams(location.search).get('via')==='practice')return 'practice';
  return pane==='revision'?'chapters':pane&&pane!=='contents'?(['practice','syllabus','qbank','mock','missed','session','cram','flashcards'].includes(pane)?'practice':['notebook','backup'].includes(pane)?'notebook':pane==='whatsNew'?'home':pane==='tools'?'tools':'reading'):$('#statsViewport')?'practice':currentView==='library'||cid==='drugs'&&currentView==='reader'?'chapters':currentView==='desk'?'home':['mock','bank'].includes(cid)?'practice':readingPage?'chapters':'home';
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
   const table=part.closest('details.reading-table');
   if(table&&!HazzardRevisionFocus.hides(table))setReadingFold(table,true);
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
    readerY:$('#reader').hidden?0:readerScroll.scrollTop,
    width:readerScroll.clientWidth,
    summaryMode:readingPage?copy.dataset.summaryMode:null,
    topBarHidden,
    readingAnchor:readingReturnAnchor(),
    ...(placeCapablePage()?captureReadingDisclosures(copy):{openDetails:[],closedDetails:[]}),
    surfaceY:surface?.scrollTop||0,
    pane:paneName,
    panelExpanded:panel.open&&panel.dataset.expanded==='true',
    surface:HazzardScreenResume.captureSurface(pane),
    notebookQuery:$('#notebookSearch')?.value||'',
    notebookRow:history.state?.notebookRow||null,
    library:currentView==='library'&&!paneName?{
      query:$('#chapterSearch').value,...librarySearch,topBarHidden,listY:chapterListY,
      groups:Object.fromEntries($$('#chapterResults details[data-search-group]').map(d=>[d.dataset.searchGroup,d.open])),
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
  const state={...history.state};
  if(snapshot.mcq)state.hazzardPracticeTab=snapshot.mcq;
  delete state.hazzardPreviousURL;delete state.hazzardDepth;delete state.hazzardTabReturn;delete state.hazzardTrail;
  if(snapshot.readingAnchor)state.hazzardReadingAnchor=snapshot.readingAnchor;
  tabVisits[key]={href:location.pathname+location.search+location.hash,state,snapshot,y:snapshot.windowY,inner:snapshot.surfaceY};
   if(!panel.open&&cid==='bank'&&state.bonusBatch&&!state.bonusBatch.overdue&&document.querySelector('#mcqViewport:not([hidden]) .mcq-stem'))tabVisits.bonus=tabVisits[key];
  // Only this tab's entry is written: another window (the installed app beside a browser tab) keeps its own visits.
  try{
    let stored={};try{stored=JSON.parse(localStorage.getItem(tabMemoryKey)||'{}')||{};}catch{}
    stored[key]=tabVisits[key];if(tabVisits.bonus)stored.bonus=tabVisits.bonus;
    localStorage.setItem(tabMemoryKey,JSON.stringify(stored));
  }catch{}
}
function restoreTabViewport(visit){
  if(!visit)return;
  const pane=tabSurface();
  if(pane&&visit.openGroups?.length)for(const el of pane.querySelectorAll('details')){
    if(visit.openGroups.includes(el.id||el.querySelector('summary')?.textContent.trim()))el.open=true;
  }
  if(pane){
    pane.scrollTop=visit.inner||0;
    window.HazzardDebug?.expectScroll(pane,visit.inner,'tab');
  }
  window.scrollTo(0,visit.y||0);
  // Resuming a saved position is navigation, not a downward swipe.
  if(pane)scrollPositions.set(pane,{y:pane.scrollTop,from:pane.scrollTop});
  scrollPositions.set(document.scrollingElement,{y:scrollY,from:scrollY});
  setHeaderHidden(false);
}
function openTabVisit(visit){
  if(typeof visit?.href!=='string')return false;
  const target=new URL(visit.href,location.href);
  if(!router.owns(target))return false;
  router.go(target.href,{state:{...visit.state,hazzardSnapshot:visit.snapshot,hazzardTabReturn:{inner:visit.inner,y:visit.y,openGroups:visit.openGroups}}});
  return true;
}
function handleTab(button){
  const tab=button.dataset.tab;
  if(!Object.hasOwn(tabRoots,tab))return;
  const currentTab=activeTab();
  // Every tab returns to the last screen open in it (same chapter, view and scroll; same question set, question
  // and answer state; same Settings panel). The tab already open goes to its top level.
  if(tab==='practice'&&currentTab===tab&&router.finishedSet()){router.returnTo(tabRoots[tab]);return;}
  if(currentTab===tab){router.go(tabRoots[tab],{force:true});return;}
  if(openTabVisit(tabVisits[tab]))return;
  // A tab not visited yet on this device: Chapters starts from the saved reading place, as Resume does.
  const last=readJSON(PLACE_KEY,{}).last?.chapter;
  if(tab==='chapters'&&last&&manifestChapters.some(c=>String(c.number)===String(last))){
    router.go('?chapter='+encodeURIComponent(last)+(/^(?:\d+s|laws|articles)$/.test(last)&&!manualRead(last)?'&resume=1':''));return;
  }
  router.go(tabRoots[tab]);
}

function paintUnit(u){for(const p of u.parts){if(p.closest('.exam-page-badge'))continue;if(u.marked){p.dataset.marked=u.colour;p.style.setProperty('--mark-colour','var(--hl-'+u.colour+')')}else{p.removeAttribute('data-marked');p.style.removeProperty('--mark-colour')}}}
function highlightText(u){return u.text.replace(/\s+/g,' ').trim()}
function validHighlight(mark){return mark&&markColours.includes(mark.colour)&&typeof mark.text==='string'}
function readHighlights(key=highlightStorageKey){
  const raw=localStorage.getItem(key);
  const saved=HazzardStorage.readProtected(key,()=>({version:1,chapterId:key.slice(key.indexOf(':')+1),marks:{},history:[]}));
  if(!saved||saved.version!==1||(key===highlightStorageKey&&copy.dataset.chapterId&&!copy._mounting&&saved.chapterId!==copy.dataset.chapterId)||!saved.marks||typeof saved.marks!=='object'||Array.isArray(saved.marks))throw new Error('Invalid highlight store');
  for(const [id,mark] of Object.entries(saved.marks))if(!/^u\d+$/.test(id)||!validHighlight(mark))throw new Error('Invalid highlight');
  if(saved.history===undefined)saved.history=[];
  if(!Array.isArray(saved.history)||saved.history.some(mark=>!/^u\d+$/.test(mark.id)||!validHighlight(mark)))throw new Error('Invalid highlight history');
  Object.defineProperty(saved,'_baseRaw',{value:raw,configurable:true});
  return saved;
}
// Resolve saved records for this rendering without changing their storage keys.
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
    const range=index&&resolveRangeInIndex(entry.mark,index,index.root.dataset.chapterId);
    const node=range&&index.nodes[range.start];
    const unit=node&&unitsMap.get(node.parentElement.closest('[data-unit]')?.dataset.unit);
    const endNode=range&&index.nodes[range.end-1];
    if(unit&&!occupied.has(unit)&&unit.parts.some(p=>p.contains(endNode))
        &&annotationText(highlightText(unit)).text===annotationText(entry.mark.text).text){
      matched.set(entry,unit);occupied.add(unit);
    }else unmatched.push(entry);
  }
  return {matched,unmatched};
}
function resolveUnitQuotes(saved,index,pieces){
  placedUnits=new Map();
  const entries=Object.entries(saved.marks).map(([id,mark])=>({id,mark}));
  const {matched,unmatched}=matchUnitEntries(entries,unitMap,index);
  highlightHistory=[...(saved.history||[])];
  for(const [entry,unit] of matched){
    // DOM position may move. Keep the saved identity, note, quote and timestamp intact.
    placedUnits.set(entry.id,unit);unit.marked=true;unit.record=entry.mark;unit.colour=entry.mark.colour;paintUnit(unit);
    for(const part of unit.parts)part.dataset.savedUnit=entry.id;
  }
  for(const entry of unmatched){
    if(index&&placeRange(entry.id,entry.mark,index,pieces).placed){
      for(const span of rangeMarks.get(entry.id).spans)span.dataset.recordKind='marks';
    }else highlightHistory.push({id:entry.id,...entry.mark});
  }
}
function updateStorageNotice(){
  const storageMessages=[];
  if(highlightLoadFailed)storageMessages.push('Saved highlights could not be read. The saved data has not been replaced.');
  if(noteFailures.size)storageMessages.push('A highlight note was not saved: '+[...new Set(noteFailures.values())].join(' ')+' Back up the notebook to keep it, or discard it.');
  else if(highlightSaveFailed)storageMessages.push('Highlight history could not be saved. Keep this page open.');
  if(displaySaveFailed)storageMessages.push('Display changes are not saved.');
  const storageText=storageMessages.join(' ');
  $('#highlightStorageStatus').textContent=storageText;$('#highlightStorageStatus').hidden=!storageText||!panel.open;
  const discardButton=()=>{const b=document.createElement('button');b.type='button';b.className='notice-link';b.dataset.discardNote='';b.textContent='Discard note';b.onclick=discardFailedNotes;return b;};
  if(noteFailures.size)$('#highlightStorageStatus').append(' ',discardButton());
  const notice=$('#readerNotice');
  const readerParts=[];
  if(transientNotice)readerParts.push(transientNotice);
  if(storageText)readerParts.push(storageText);
  const hasReaderNotice=readerParts.length>0&&!panel.open&&!$('#reader').hidden;
  notice.replaceChildren();
  if(hasReaderNotice){
    const span=document.createElement('span');span.className='notice-text';span.textContent=readerParts.join(' ');
    notice.append(span);
    if(noteFailures.size){const actions=document.createElement('span');actions.className='notice-actions';actions.append(discardButton());notice.append(actions);}
  }
  notice.hidden=!hasReaderNotice;
  const notebookNotice=$('#notebookLoadNotice');
  if(transientNotice&&panel.open&&panel.dataset.currentPane==='notebook'){notebookNotice.textContent=transientNotice;notebookNotice.dataset.transient=transientNotice;notebookNotice.hidden=false;}
  else if(notebookNotice.dataset.transient){if(notebookNotice.textContent===notebookNotice.dataset.transient)notebookNotice.hidden=true;delete notebookNotice.dataset.transient;}
  if(panel.open)viewport();
}
function writeHighlights(saved,key=highlightStorageKey,baseRaw=saved?._baseRaw,opts=null,keptFlashIds=null){
  const liveRaw=localStorage.getItem(key);
  let out=saved;
  if(baseRaw!==undefined&&liveRaw!==baseRaw&&liveRaw!==null){
    try{
      const live=JSON.parse(liveRaw);
      const base=baseRaw?JSON.parse(baseRaw):{marks:{},ranges:{},history:[]};
      const delMarks=new Set(Object.keys(base.marks||{}).filter(id=>!Object.hasOwn(saved.marks||{},id)));
      const keepSigs=new Set(Object.values(saved.ranges||{}).map(HazzardStorage.removals.rangeSignature));
      const delSigs=new Set(Object.values(base.ranges||{}).map(HazzardStorage.removals.rangeSignature).filter(sig=>!keepSigs.has(sig)));
      const merged=mergeNotebookValue(key,saved,live);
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
        throw Error('Highlights changed in another tab. Reopen the chapter.');
      }
    }
  }
  HazzardStorage.setItem(key,JSON.stringify(out),opts);
  Object.defineProperty(saved,'_baseRaw',{value:localStorage.getItem(key),configurable:true});
  if(!opts&&liveRaw&&localStorage.getItem(HazzardFlashcardStore.KEY)&&!HazzardStorage.blockedKeys().includes(key)){
    const before=JSON.parse(liveRaw),ch=key.slice('stage-a-highlights-v1:'.length);
    const removed=['marks','ranges'].flatMap(kind=>Object.keys(before[kind]||{}).filter(id=>!out[kind]?.[id]).map(id=>HazzardFlashcardReading.highlightId(ch,kind,id))).filter(id=>!keptFlashIds?.has(id));
    HazzardFlashcardReading.askKeep(removed);
  }
}
let syncedHighlightRaw=null;
function* restoreHighlightSteps(){
  try{
    let saved=readHighlights();
    unplacedRanges=[];
    clearPointBadges(copy);
    const ranges=Object.entries(saved.ranges||{}),pieces=new Map();
    const needsBookIndex=ranges.some(([,m])=>m.bookText)||Object.entries(saved.marks).some(([id,mark])=>
      !unitMap.has(id)||highlightText(unitMap.get(id))!==mark.text.replace(/\s+/g,' ').trim());
    const bookIndex=needsBookIndex?yield* textIndexSteps(copy,n=>!n.parentElement.closest('.exam-page-badge')):null;
    const legacyIndex=ranges.some(([,m])=>!m.bookText)?yield* textIndexSteps(copy):null;
    resolveUnitQuotes(saved,bookIndex,pieces);
    for(const [id,m] of ranges){
      const res=placeRange(id,m,m.bookText?bookIndex:legacyIndex,pieces);
      if(!res.placed)unplacedRanges.push({id,...m});
      yield;
    }
    for(const node of copy.querySelectorAll('[data-mark-key]')){
      node.removeAttribute('data-mark-key');node.removeAttribute('data-point');node.removeAttribute('data-point-ink');node.removeAttribute('tabindex');node.removeAttribute('role');
    }
    for(const {kind,id,mark} of bookItems(saved)){
      const node=unitParts(id).find(n=>n.textContent.trim()&&!n.closest('[data-reader-metadata],.exam-page-badge'));
      if(node){node.dataset.markKey=id;node.tabIndex=0;node.setAttribute('role','button');if(mark.number){node.dataset.point=mark.number;node.dataset.pointInk=mark.colour;}}
      yield;
    }
    paintFlashcardMarks(copy);
    refreshBookNumbers(saved,false);
    syncPointBadges(copy);
    syncedHighlightRaw=localStorage.getItem(highlightStorageKey);
  }catch{highlightLoadFailed=true}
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
let notebook;
function loadNotebook(){
  return notebook || HazzardLoadScript('js/reader-notebook.js').then(()=>notebook ||= HazzardCreateNotebook({
    $, $$, BOOKMARK_KEY, REVISION_TEXT, articleCache, bookOffsets, bookTextIndex, chapterArticle, chapterHeader, chapterMarkUnits, cleanSearchSnippet, loadNotebookChunks, macroYield, markColours, matchUnitEntries, notebookBaseChapter, notebookElement, notebookQuestionGroup, notebookStatus, notebookTitle, openChapter, openZoom, paintTableBookmarks, panel, readJSON, readingJSON, registerUnits, removals, resolveRangeInIndex, resyncHighlights, router, scrollPositions, showSaved, showTable, smoothPageMarkers, snippetDirection, syncBookmark, tableById, tableDisplayTitle, viewport, writeHighlights, writeJSON,
    get cachedNotebookSummary(){return cachedNotebookSummary;},
    get cid(){return cid;},
    get copy(){return copy;},
    get mcq(){return mcq;},
    get readingPage(){return readingPage;},
    get unitMap(){return unitMap;}
  }));
}

 let fullTextIndex=null,bankTextIndex=null,searchTicket=0,searchTimer;
 const indexedChapters=new Map();
 const indexListeners=new Set();
 async function chapterIndex(){
   function accept([id,blocks,kinds={},tables=[]]){
     const entry=manifestChapters.find(e=>String(e.number)===String(id));
     if(!entry)return;
     const chapter={entry,blocks,kinds,tables};
     indexedChapters.set(id,chapter);
     for(const notify of indexListeners)notify(chapter);
  }
  return fullTextIndex ||= fetch('data/search-index.json').then(async response=>{
    if(!response.ok)throw Error('Search index unavailable');
    if(!response.body||!window.TextDecoderStream){
      (await response.json()).forEach(accept);
    }else{
      // Each complete child array is a chapter. Ignore brackets inside JSON strings.
      const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
      let depth=0,quoted=false,escaped=false,partial='';
      for(;;){
        const {value,done}=await reader.read();if(done)break;
        let start=0;
        for(let i=0;i<value.length;i++){
          const c=value[i];
          if(quoted){if(escaped)escaped=false;else if(c==='\\')escaped=true;else if(c==='"')quoted=false;continue;}
          if(c==='"')quoted=true;
          else if(c==='['){if(++depth===2)start=i;}
          else if(c===']'&&--depth===1){accept(JSON.parse(partial+value.slice(start,i+1)));partial='';}
        }
        if(depth>=2)partial+=value.slice(start);
      }
      if(depth||quoted||!indexedChapters.size)throw Error('Incomplete search index');
    }
    return {failed:[]};
  }).catch(()=>{fullTextIndex=null;return {failed:manifestChapters.filter(e=>!indexedChapters.has(String(e.number)))};});
}
const yieldToReader=macroYield;
function bankSearchIndex(){
  return bankTextIndex ||= Promise.all([
    HazzardQuestionData.catalog(),readingJSON('data/mcq/search-options.json'),
    readingJSON('data/mcq/reader-chapters.json').catch(()=>({}))
  ]).then(async ([catalog,options,chapters])=>{
    const rows=[];let slice=performance.now();
    for(const item of catalog){
      if(item.retired)continue;
      const choices=options[item.id];
      if(!choices)continue;
      const stem=item.q;
      const chapter=chapters[item.id];
      rows.push({item:chapter?{...item,chapter:chapter[0],chapterTitle:chapter[1]}:item,
        fields:[stem,...choices,item.id].map(cleanSearchSnippet)});
      if(performance.now()-slice>12){await yieldToReader();slice=performance.now();}
    }
    return rows;
  }).catch(error=>{bankTextIndex=null;throw error;});
}
// The heading and the term to search in the text for each clinical alias.
const clinicalAliases = new Map([
  ['שבריריות','42','frailty'],
  ['נפילות','43','falls'],
  ['פצעי לחץ','46','pressure injuries'],
  ['אי נקיטת שתן','47','urinary incontinence'],
  ['אוסטאופורוזיס','51','osteoporosis'],
  ['דליריום','58','delirium'],
  ['דמנציה','59','dementia'],
  ['פרקינסון','61','parkinson'],
  ['אי ספיקת לב','76','heart failure'],
  ['יתר לחץ דם','79','hypertension'],
  ['סוכרת','99','diabetes'],
  ['tug','43','timed up and go'],
  ['fim','55','functional independence measure'],
  ['cam','58','confusion assessment method'],
  ['dlb','59','dementia with lewy bodies'],
  ['bpsd','60','behavioral and psychological symptoms of dementia'],
  ['chf','76','heart failure'],
  ['af','77','atrial fibrillation'],
  ['aredia',null,'pamidronate'],
  ['חוק','law'],
  ['ישראל','law'],
  ['ברוקדייל','law'],
  ['מאמרים','articles'],
  ['p005','articles'],
  ['beers','articles'],
  ['aa iwg','articles'],
  ['vascog','articles'],
  ['normal pressure hydrocephalus','59']
].map(([name,chapter,term])=>[name,{chapter,term}]));
let librarySearch,chapterListY=null,libraryQuestions;
// Keep the filter only for this search visit, including Back from a result.
// The search query and its scopes have their own persisted snapshot.
function libraryQuestionFilter(active){
  const visit=history.state?.hazzardTrail?.id;
  if(!active||libraryQuestions?.visit!==visit){
    libraryQuestions?.button.remove();
    libraryQuestions=null;
  }
  if(!active)return;
  if(!libraryQuestions){
    const state={unansweredOnly:false};
    const button=HazzardMCQ.unansweredToggle(state,()=>searchChapters());
    libraryQuestions={visit,state,button};
  }
  const {button}=libraryQuestions;
  if(librarySearch.scopes.length&&!librarySearch.scopes.includes('question'))button.remove();
  else if(!button.isConnected)$('#librarySearchScope').after(button);
}
function refreshQuestionMenus(){
  if(currentView==='library'&&libraryQuestions?.state.unansweredOnly&&libraryQuestions.button.isConnected){
    const groups=Object.fromEntries($$('#chapterResults details[data-search-group]').map(d=>[d.dataset.searchGroup,d.open]));
    searchChapters(groups);
  }
  if(currentView==='reader'&&cid==='drugs')copy._drugsRefreshQuestions?.();
}
function setLibrarySearch({scopes=[]}){
  scopes=scopes.filter(scope=>['summary','book','question','table'].includes(scope));
  librarySearch={scopes};
  for(const button of $$('#librarySearchScope button')){
    const scope=button.dataset.searchIn;
     button.setAttribute('aria-pressed',String(scopes.includes(scope)));
  }
}
setLibrarySearch({});
function rememberLibrarySearch(includePosition=false){
  const query=$('#chapterSearch').value;
  const state=query.trim()?{query,scopes:librarySearch.scopes}:null;
  if(state&&includePosition){
    state.groups=Object.fromEntries($$('#chapterResults details[data-search-group]').map(d=>[d.dataset.searchGroup,d.open]));
    state.windowY=scrollY;state.listY=chapterListY;state.topBarHidden=topBarHidden;
  }
  HazzardScreenResume.set('chapters',state);
}
function rememberLibrarySearchPosition(){
  if(currentView==='library'&&$('#chapterResults').childElementCount)rememberLibrarySearch(true);
}
document.addEventListener('scrollend',rememberLibrarySearchPosition,{passive:true});
addEventListener('pagehide',rememberLibrarySearchPosition);
$('#chapterResults').addEventListener('click',event=>{
  if(event.target.closest('summary'))requestAnimationFrame(rememberLibrarySearchPosition);
});
$('#librarySearchScope').onclick=e=>{
  const scope=e.target.closest('button')?.dataset.searchIn;
  if(!scope)return;
  const scopes=new Set(librarySearch.scopes);
   if(scopes.has(scope))scopes.delete(scope);
  else scopes.add(scope);
  setLibrarySearch({scopes:[...scopes]});
  rememberLibrarySearch();
  searchChapters();
};
const searchWord=/[\p{L}\p{N}\p{M}_]/u;
function libraryMatcher(query,includePartial){
  const literal=query.toLowerCase(),alias=clinicalAliases.get(literal)?.term,words=literal.split(' ');
  function match(text,title=false){
    if(!text)return null;
    const lower=text.toLowerCase();
    function find(term,partial){
      let first=null;
      for(let at=lower.indexOf(term);at>=0;at=lower.indexOf(term,at+term.length)){
        const whole=!searchWord.test(lower[at-1]||'')&&!searchWord.test(lower[at+term.length]||'');
        if(whole===partial)continue;
        const spelling=text.slice(at,at+term.length);
        const acronym=whole&&term===literal&&/^[A-Z][A-Z0-9]{1,}$/.test(spelling);
        const exact=acronym||whole&&title&&lower.trim()===literal;
        const hit={at,length:spelling.length,term:spelling,partial,exact};
        if(exact)return hit;
        first ||= hit;
      }
      return first;
    }
    const phrase=find(literal,false)||(alias&&find(alias,false));
    if(phrase)return phrase;
    if(words.length>1){
      const hits=words.map(word=>find(word,false));
      if(hits.every(Boolean))return hits.reduce((a,b)=>a.at<=b.at?a:b);
    }
    if(!includePartial)return null;
    if(words.length===1)return find(literal,true);
    const hits=words.map(word=>find(word,false)||find(word,true));
    return hits.every(Boolean)?hits.find(hit=>hit.partial)||null:null;
  }
  return match;
}
function renderLibraryHits(rows,host,groups){
    // Each render shows the whole current result: the early matches are replaced, never listed twice.
    host.replaceChildren();
    const partial=!!rows[0]?.hit.partial;
    const chapters=new Map();
    for(const row of rows){
      const base=baseChapterId(String(row.chapter));
      if(!chapters.has(base))chapters.set(base,[]);
      chapters.get(base).push(row);
    }
    const query=($('#chapterSearch')?.value||'').trim().toLowerCase();
    const titleHit=hits=>hits.some(hit=>hit.titleMatch)?2:hits[0].label.toLowerCase().includes(query)?1:0;
    const ordered=[...chapters].sort((a,b)=>titleHit(b[1])-titleHit(a[1])||b[1].length-a[1].length);
    for(const [chapter,hits] of ordered){
      const fold=notebookElement('details','library-result-group search-chapter');
      const key=(partial?'partial:':'')+chapter;
      fold.dataset.searchGroup=key;
      const summary=notebookElement('summary');
      const list=notebookElement('ul','rows search-hits');
      summary.append(notebookElement('span','',hits[0].label),notebookElement('small','',String(hits.length)));
      summary.lastElementChild.setAttribute('aria-label',hits.length+' matches');
      fold.append(summary,list);
      fold.open=groups?!!groups[key]:host.childElementCount<3;
      const fill=()=>{
        if(!fold.open||list.childElementCount)return;
        const batch=document.createDocumentFragment();
        for(const row of hits){
          const item=notebookElement('li'),link=notebookElement('a');
          link.href=row.href;
          const tag=notebookElement('span','search-source',row.source);
          if(row.title){link.title=row.title;tag.setAttribute('aria-label',row.source+' · '+row.title);}
          const snippet=notebookElement('span','search-snippet');
          const {at,length}=row.hit,text=row.text;
          if(row.tableCaption){
            snippet.dir=snippetDirection(text);
            snippet.classList.add('search-table-caption');
            snippet.textContent=text;
          }else{
            const start=Math.max(0,at-14),end=Math.min(text.length,at+length+110);
            snippet.dir=snippetDirection(text.slice(start,at+length));
            // Isolate context so bidi reordering cannot move the match behind the ellipsis.
            const before=notebookElement('bdi','',(start?'…':'')+text.slice(start,at));
            const after=notebookElement('bdi','',text.slice(at+length,end)+(end<text.length?'…':''));
            const mark=notebookElement('mark','',text.slice(at,at+length));
            mark.dir='auto';
            snippet.append(before,mark,after);
          }
          if(!row.tableCaption||!/^Table\s+\d/i.test(text))link.append(tag);
          link.append(snippet);item.append(link);batch.append(item);
        }
        list.append(batch);
      };
      fold.ontoggle=fill;fill();
      host.append(fold);
    }
}
function showLibrarySearch(active){
  libraryQuestionFilter(active);
  const library=$('#library');
  if(library.hasAttribute('data-searching')===active)return;
  if(active)chapterListY??=window.scrollY;
  library.toggleAttribute('data-searching',active);
  const top=active?0:chapterListY??0;
  if(!active){
    chapterListY=null;
    if(top)$('#chapterSearch').blur();
  }
  const restore=()=>{
    window.scrollTo({top,behavior:'instant'});
    scrollPositions.set(document.scrollingElement,{y:scrollY,from:scrollY});
  };
  restore();
  if(!active&&top)requestAnimationFrame(()=>{
    if(currentView==='library'&&!library.hasAttribute('data-searching'))restore();
  });
}
 async function searchChapters(groups){
  clearTimeout(searchTimer);
  ensureChapterRows();
  const ticket=++searchTicket,input=$('#chapterSearch'),query=input.value.trim().replace(/\s+/g,' ');
  const status=$('#chapterSearchStatus'),host=$('#chapterResults');
  const {scopes}=librarySearch,wants=scope=>!scopes.length||scopes.includes(scope);
  const chapterNumber=/^(?:ch(?:apter)?\.?\s*)?(\d{1,3})$/i.exec(query)?.[1];
  const chapterOnly=chapterNumber&&!scopes.length&&orderedChapters.some(entry=>String(entry.number)===String(Number(chapterNumber)));
  host.replaceChildren();
  status.hidden=!query;status.textContent=query?'Searching…':'';
  showLibrarySearch(!!query);
  if(!query)return;
  await scripts(['chapter-content','exam-evidence','search-terms']);
  if(ticket!==searchTicket)return;
   const match=libraryMatcher(query,true),rows=[],seen=new Set(),problems=[];
   const bookOrder=(a,b)=>Number(!/^\d+$/.test(a))-Number(!/^\d+$/.test(b))||String(a).localeCompare(String(b),'en',{numeric:true});
   const relevance=row=>row.titleMatch?-1:row.hit.exact?(row.heading?0:1):row.heading?2:row.number?3:4;
   const examRank=id=>examYieldRank.get(String(id))??9999;
   const compare=(a,b)=>relevance(a)-relevance(b)||Number(!!b.exam)-Number(!!a.exam)||examRank(a.chapter)-examRank(b.chapter)||
       bookOrder(a.chapter,b.chapter)||a.href.localeCompare(b.href);
   let earlyMatchCount=0;
   function showFirstMatches(){
     if(earlyMatchCount||ticket!==searchTicket||currentView!=='library')return;
     const exact=rows.filter(row=>!row.hit.partial);
     if(!exact.length)return;
     earlyMatchCount=exact.length;
     renderLibraryHits(exact.sort(compare),host,groups);
     status.textContent=earlyMatchCount+(earlyMatchCount===1?' match':' matches')+' so far';
   }
  const add=row=>{
    const key=[row.chapter,row.href,row.source].join('\0');
    if(seen.has(key))return;
    seen.add(key);rows.push(row);
  };
  const place=entry=>{
    const chapter=baseChapterId(entry.number);
    return {chapter,label:notebookTitle(chapter)};
  };
  const sources=[];
  const load=(name,fn)=>sources.push(Promise.resolve().then(fn).catch(()=>problems.push(name+' unavailable.')));
  if(wants('summary')||wants('book')){
    const term=HazzardSearchTerms.compile(query),preferred=clinicalAliases.get(term.text)?.chapter;
    for(const entry of orderedChapters){
      const text=searchLabel(entry),base=String(entry.number),study=base==='law'?'laws':base==='articles'?base:base+'s';
      const exactNumber=chapterOnly&&base===String(Number(chapterNumber));
      let queryHit=exactNumber?libraryMatcher(base,false)(text,true):match(text,true);
      // Fuzzy matches apply to title words only. Never send a misspelling to a passage anchor.
      if(preferred===base&&(!queryHit||queryHit.partial))queryHit={at:0,length:text.length,exact:true};
      if(!queryHit&&term.words.length===1&&term.text.length>=5){
        const word=[...text.matchAll(/\p{L}+/gu)].find(m=>term.rank(m[0])===3);
        if(word)queryHit={at:word.index,length:word[0].length};
      }
      if(!queryHit||chapterOnly&&!exactNumber)continue;
      const useSummary=wants('summary')&&manifestChapters.some(e=>String(e.number)===study);
      if(useSummary||wants('book')){
        add({...place(entry),text,titleMatch:preferred===base||!queryHit.partial&&queryHit.at===text.indexOf(entry.title),hit:exactNumber?{...queryHit,exact:true}:queryHit,heading:true,source:useSummary?'Summary':'Book',href:'?chapter='+encodeURIComponent(useSummary?study:base)});
      }
    }
   }
   if(!chapterOnly)showFirstMatches();
   if(!chapterOnly&&(wants('summary')||wants('book')||wants('table')||wants('question')))load('Book and summary search',async ()=>{
     const loadingIndex=chapterIndex();
     const testSections=await readingJSON('data/search-sections.json').catch(()=>({}));
     if(ticket!==searchTicket)return;
     function scanChapter({entry,blocks,kinds,tables}){
       const id=String(entry.number),info=place(entry),summary=entry.kind==='study'||id==='articles';
       const hasText=wants(summary?'summary':'book'),tests=testSections[id]||[];
       if(!hasText&&!wants('table')&&!tests.length)return;
      const found=new Set(),tableByBlock=new Map(tables.filter(t=>t.caption).flatMap(t=>t.blocks.map(i=>[i,t]))),tableHits=new Map();
      for(const [i,original] of blocks.entries()){
        const kind=kinds[i],table=kind?.startsWith('table'),heading=kind==='heading'||kind==='table-title';
        if(kind==='link')continue;
        const question=tests.some(([from,to])=>i>=from&&i<=to);
        if(question?!wants('question'):!hasText&&!(table&&wants('table')))continue;
        const tableInfo=tableByBlock.get(i);
        const hit=match(original,heading);
        if(!hit)continue;
        if(tableInfo){
          const previous=tableHits.get(tableInfo);
          if(!previous||previous.partial&&!hit.partial||!previous.exact&&hit.exact)tableHits.set(tableInfo,hit);
          continue;
        }
        const text=cleanSearchSnippet(original);
        if(found.has(text)||heading&&text===entry.title.replace(/ — Study$/i,''))continue;
        found.add(text);
        const lo=Math.max(0,hit.at-65),hi=Math.min(original.length,hit.at+hit.length+100);
        const dest={q:hit.term,excerpt:original.slice(lo,hi),offset:hit.at-lo,partial:hit.partial};
        const cleanedHit=match(text,heading);
        add({...info,text:cleanedHit?text:original,hit:cleanedHit||hit,heading,number:table||kind==='number',
          source:table?'Table':question?'Question':summary?'Summary':'Book',
          href:'?chapter='+encodeURIComponent(id)+'#search-'+encodeURIComponent(JSON.stringify(dest))});
      }
      for(const [table,hit] of tableHits){
        const text=cleanSearchSnippet(table.caption),captionHit=match(text,true);
        const original=blocks[table.anchor],term=original.slice(0,70);
        const dest={q:term,excerpt:original.slice(0,160),offset:0,partial:true};
        add({...info,text,hit:captionHit&&captionHit.partial===hit.partial?captionHit:{...hit,at:0,length:0},
          heading:true,number:true,source:'Table',href:'?chapter='+encodeURIComponent(id)+'#search-'+encodeURIComponent(JSON.stringify(dest)),tableCaption:true});
      }
     }
     const pending=new Set(indexedChapters.values());
     let wake;
     const notify=chapter=>{pending.add(chapter);wake?.();};
     indexListeners.add(notify);
     let done=false;
     loadingIndex.then(loaded=>{
       done=true;
       if(loaded.failed.length)problems.push('Some book or summary passages are unavailable.');
       wake?.();
     });
     try{
       let slice=performance.now();
       while(ticket===searchTicket){
         const chapter=pending.values().next().value;
         if(!chapter){
           if(done)break;
           await new Promise(resolve=>{wake=resolve;});wake=null;
           continue;
         }
         pending.delete(chapter);
         scanChapter(chapter);
         if(performance.now()-slice>12){
           showFirstMatches();
           await yieldToReader();slice=performance.now();
         }
       }
       showFirstMatches();
     }finally{
       indexListeners.delete(notify);
     }
  });
  if(!chapterOnly&&wants('question'))load('Question search',async ()=>{
    const unansweredOnly=libraryQuestions?.state.unansweredOnly;
    const [rows]=await Promise.all([bankSearchIndex(),unansweredOnly&&HazzardLoadScript('js/changed-questions.js')]);
    if(ticket!==searchTicket)return;
    for(const {item,fields} of HazzardMCQ.pick('menu',{rows,unansweredOnly,questionOf:row=>row.item})){
      if(ticket!==searchTicket)return;
      let best=null;
      for(const text of fields){
        const hit=match(text);
        if(hit&&(!best||best.hit.partial&&!hit.partial||!hit.partial&&hit.exact&&!best.hit.exact))best={text,hit};
        if(best?.hit.exact)break;
      }
      if(!best)continue;
      const [chapter,groupLabel]=notebookQuestionGroup(item,new Set(),new Map());
      const exam=item.kind==='past';
      add({...best,chapter,label:groupLabel,source:'Question',exam,title:exam?HazzardMCQ.sourceLabel(item):'',
        href:HazzardEvidence.questionURL(item.id)+'&findText='+encodeURIComponent(best.hit.term)});
    }
  });
  if(!chapterOnly&&wants('book'))load('Harrison search',async ()=>{
    await HazzardLoadScript('js/law-cards.js');
    for(const row of await HazzardLawCards.searchHarrison(match)){
      add({...row,chapter:'harrison',label:'Harrison lessons',source:'Book'});
    }
  });
  await Promise.all(sources);
  if(ticket!==searchTicket)return;
   rows.sort(compare);
   const whole=rows.filter(row=>!row.hit.partial);
   const opened=earlyMatchCount?Object.fromEntries([...host.querySelectorAll('details[data-search-group]')].map(fold=>[fold.dataset.searchGroup,fold.open])):null;
   renderLibraryHits(whole.length?whole:rows,host,opened?{...groups,...opened}:groups);
  const count=whole.length===1?'1 match':whole.length+' matches';
  status.textContent=[whole.length?count:rows.length?'No exact matches - showing partial matches':'No matches.',...new Set(problems)].join(' ');
}
$('#chapterSearch').addEventListener('focus',()=>chapterIndex(),{once:true});
$('#chapterSearch').oninput=()=>{
  ++searchTicket;clearTimeout(searchTimer);
  $('#chapterResults').replaceChildren();
  $('#chapterSearchStatus').hidden=true;
  showLibrarySearch(!!$('#chapterSearch').value.trim());
  rememberLibrarySearch();
  searchTimer=setTimeout(searchChapters,65);
};
function cleanSearchSnippet(text){
  return text.replace(/\(\s*(?:printed\s+|pp?\.?\s*)\d+(?:(?:\s*[-–—,]\s*)(?:pp?\.?\s*)?\d+)*\s*\)/gi,'').replace(/\s+([,.;:])/g,'$1').replace(/\s+/g,' ').trim();
}
function wordStart(text,q,from=0){
  if(!q)return -1;const lower=text.toLowerCase();q=q.toLowerCase();let at=from;
  while((at=lower.indexOf(q,at))!==-1){if(at===0||!/[\p{L}\p{N}\p{M}_]/u.test(lower[at-1]))return at;at+=1}return -1;
}
function blockTextMap(block){
  const walker=HazzardChapterContent.proseWalker(block,{acceptNode:n=>n.parentElement.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),button')?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  let text='',points=[],node,space=false;
  while(node=walker.nextNode())for(let i=0;i<node.length;i++){const c=node.data[i],blank=/\s/.test(c);if(blank&&space)continue;text+=blank?' ':c;points.push({node,offset:i});space=blank}
  return {text,points};
}
function mappedRange(map,at,length){const a=map.points[at],z=map.points[at+length-1];if(!a||!z)return null;const range=document.createRange();range.setStart(a.node,a.offset);range.setEnd(z.node,z.offset+1);return HazzardChapterContent.isProseRange(range)?range:null}
let landingUntil=0;
function clearLanding(){CSS.highlights?.delete('page-find-current');if(findBar.hidden)CSS.highlights?.delete('page-find');}
function landOnMatch(target,block){
  HazzardStudyPage.reveal(target);
  const element=block||target,href=location.href;landingUntil=performance.now()+500;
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
readerScroll.addEventListener('scroll',()=>{if(performance.now()>landingUntil)clearLanding()},{passive:true});
readerScroll.addEventListener('wheel',clearLanding,{passive:true});readerScroll.addEventListener('touchmove',clearLanding,{passive:true});
document.addEventListener('pointerdown',e=>{if(!e.target.closest('#findBar,#findToggle,#chapterResults,#examBar'))clearLanding()},{passive:true});
async function revealSearch(payload,url){
  let target;try{target=JSON.parse(payload);}catch{return false;}
  if(!target?.q||!target.excerpt)return false;
  const root=copy;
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
  if(copy!==root||!block.isConnected||location.href!==url.href)return true;
  const map=blockTextMap(block),range=mappedRange(map,at,query.length);
  await landOnMatch(range||block,block);
  if(range)setTimeout(()=>{if(CSS.highlights?.get('page-find-current')?.has(range))CSS.highlights.delete('page-find-current');},3500);
  return true;
}
let findMatches=[],findIndex=-1,findTimer;
const findResumeKey=()=>'find:'+cid+':'+(copy.dataset.summaryMode||'book');
function rememberFind(){
  const query=$('#findText').value;
  HazzardScreenResume.set(findResumeKey(),query.trim()?{query,index:findIndex}:null);
}
function closeFind(){clearTimeout(findTimer);if(!findBar.hidden){$('#findText').blur();focusAfterPanelClose=$('#findToggle');closePanel()}}
function openFind(){
  if(document.querySelector('#mcqViewport[data-timed-exam]'))return;
  if(currentView==='library'){
    setHeaderHidden(false);
    if(!$('#library').hasAttribute('data-searching'))chapterListY??=window.scrollY;
    window.scrollTo(0,0);
    scrollPositions.set(document.scrollingElement,{y:0,from:0});
    const input=$('#chapterSearch');
    if(input){input.focus({preventScroll:true});if(input.value)input.select();}
    return;
  }
  const directoryField=$('#mcqViewport.is-directory input[data-chapter-question-search]');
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
  findMatches=[];findIndex=-1;const q=$('#findText').value.trim().replace(/\s+/g,' ').toLowerCase();
  if(q)for(const block of searchBlocks(copy)){
    const map=blockTextMap(block);let at=0;
    while((at=wordStart(map.text,q,at))!==-1){const range=mappedRange(map,at,q.length);if(range)findMatches.push({range,block});at+=q.length}
  }
  if(CSS.highlights)CSS.highlights.set('page-find',new Highlight(...findMatches.map(m=>m.range)));
  stepFind(Math.max(0,Math.min(index,findMatches.length-1))+1,false);
}
function stepFind(delta,remember=true){
  const count=findMatches.length;findIndex=count?(findIndex+delta+count)%count:-1;
  const counter=$('#findCount');
  counter.hidden=!$('#findText').value.trim();
  counter.textContent=count?(findIndex+1)+' of '+count:'No matches';
  $('#findPrevious').hidden=$('#findNext').hidden=count<2;
  if(remember)rememberFind();
  CSS.highlights?.delete('page-find-current');if(!count)return;
  const {range,block}=findMatches[findIndex];landOnMatch(range,block);
}
$('#findToggle').onclick=openFind;$('#findClose').onclick=closeFind;
$('#findText').oninput=()=>{clearTimeout(findTimer);findIndex=-1;rememberFind();findTimer=setTimeout(()=>{updateFind();rememberFind();},120)};
$('#findText').onkeydown=e=>{if(e.key==='Enter'){e.preventDefault();stepFind(e.shiftKey?-1:1)}};
$('#findPrevious').onclick=()=>stepFind(-1);$('#findNext').onclick=()=>stepFind(1);
readerScroll.addEventListener('scroll',()=>{if(readerScroll.scrollTop>0)readerHasScrolled=true;},{passive:true});
function scrollReadingTo(y){if(y===0&&!readerHasScrolled)return;readerScroll.scrollTo(0,y);readerHasScrolled=y>0;}
function revealReading(el,options){
  if(!el)return;
  const label=el.closest?.('[data-table-heading-copy]');
  if(label)delete label.dataset.tableHeadingCopy;
  const technical=el.closest('[data-book-build-source]'),sourceInfo=technical&&bookBuildInfo.get(technical);
  if(sourceInfo&&(technical.hidden||el.closest('.book-build-wording[hidden]')||el.querySelector('.book-build-wording[hidden]'))){
    const clone=technical.cloneNode(true);
    clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
    clone.querySelectorAll('.book-build-wording').forEach(n=>{n.hidden=false;});
    sourceInfo.replaceChildren(...clone.childNodes);showChapterInfo();sourceInfo.scrollIntoView(options);return;
  }
  if(document.getElementById('chapterInfo')?.contains(el))showChapterInfo();
  HazzardStudyPage.reveal(el);landingUntil=performance.now()+500;setHeaderHidden(false);mcq?.notes?.();
  for(let d=el.closest('details');d;d=d.parentElement?.closest('details'))d.open=true;
  el.scrollIntoView(options);
}
// ---------- storage helpers ----------
function readJSON(k,d){try{return HazzardStorage.readProtected(k,()=>d)??d}catch{return d}}
function writeJSON(k,v){try{HazzardStorage.setItem(k,JSON.stringify(v));return true}catch{return false}}
function searchLabel(entry){const id=String(entry.number);if(id==='law')return 'Israeli law';if(id==='laws')return 'Israeli law';if(id==='articles')return 'Required articles';return 'Chapter '+id.replace(/s$/,'')+' — '+entry.title.replace(/ — Study$/i,'')}
function chapterLabel(ch){ch=String(ch);if(ch==='mock')return 'Mock paper';if(ch==='articles')return 'Required articles';if(/^laws?$/.test(ch))return 'Israeli law';const base=ch.replace(/s$/,''),entry=orderedChapters.find(c=>String(c.number)===base);
  if(!entry)return ch==='bank'?'Question bank':ch;
  return (base==='law'?'Israeli law':'Chapter '+base)+' · '+(ch===base?'Book':'Summary')+' — '+entry.title;
}
// ---------- transient notice ----------
let transientNotice='';
function clearTransientNotice(){transientNotice='';updateStorageNotice();}
function flash(msg){if(/quota|setItem|storage.*(full|exceeded)/i.test(String(msg||'')))msg='Not saved: phone storage is full. Free storage, then try again.';transientNotice=msg;HazzardTransient.arm('#readerNotice,#notebookLoadNotice',clearTransientNotice);updateStorageNotice()}
// ---------- free-range highlights (select exact words) ----------
let rangeMarks=new Map(),unplacedRanges=[];
// Keep the historical coordinate stream: quote offsets may span non-prose nodes.
function textIndex(root=copy,accept=()=>true){
  const steps=textIndexSteps(root,accept);
  let step;
  do{step=steps.next();}while(!step.done);
  return step.value;
}
function* textIndexSteps(root,accept=()=>true){
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),script,style')||!accept(n)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  const text=[],nodes=[],offs=[],first=new Map();
  let n,prevSpace=true,processed=0;
  while(n=w.nextNode()){
    for(const run of n.data.matchAll(/\s+|\S+/g)){
      if(/\s/.test(run[0][0])){
        if(prevSpace)continue;
        if(!first.has(n))first.set(n,nodes.length);
        text.push(' ');nodes.push(n);offs.push(run.index);prevSpace=true;
      }else{
        if(!first.has(n))first.set(n,nodes.length);
        text.push(run[0]);
        for(let i=0;i<run[0].length;i++){nodes.push(n);offs.push(run.index+i);}
        prevSpace=false;
      }
    }
    if(++processed%64===0)yield;
  }
  return {s:text.join(''),nodes,offs,first,root};
}
function wrapIndexRange(ix,start,end,id,colour,pieces=new Map()){
  const spans=[];
  for(let k=start;k<end;){
    const original=ix.nodes[k];let next=k+1;
    while(next<end&&ix.nodes[next]===original)next++;
    const lo=ix.offs[k],hi=ix.offs[next-1]+1;
    const parts=pieces.get(original)||[{node:original,start:0,end:original.length}],after=[];
    // Text inside another highlight still takes this record's own span (nested), so each placed record paints
    // and keeps its own tap target where its words are.
    for(const part of parts){
      const left=Math.max(lo,part.start),right=Math.min(hi,part.end);
      if(left>=right||!HazzardChapterContent.isProseNode(part.node)){after.push(part);continue;}
      let node=part.node;
      if(left>part.start){after.push({node,start:part.start,end:left});node=node.splitText(left-part.start);}
      after.push({node,start:left,end:right});
      if(right<part.end)after.push({node:node.splitText(right-left),start:right,end:part.end});
      const span=document.createElement('span');span.className='hl-range';span.draggable=false;
      span.dataset.range=id;span.dataset.marked=colour;span.style.setProperty('--mark-colour','var(--hl-'+colour+')');
      node.replaceWith(span);span.append(node);spans.push(span);
    }
    pieces.set(original,after);k=next;
  }
  return spans;
}
window.HazzardHighlighter={disableTextDrag,textIndex,wrapIndexRange,sentences,paintFlashcardMarks,nearestSavedPassage};
function bookContextScore(text,at,m){
  const prefix=m.prefix||'',suffix=m.suffix||'';
  let score=0;
  for(let i=1;i<=prefix.length&&i<=at&&text[at-i]===prefix[prefix.length-i];i++)score++;
  const end=at+m.text.length;
  for(let i=0;i<suffix.length&&text[end+i]===suffix[i];i++)score++;
  return score;
}
// Ignore presentation punctuation, but preserve clinical quantities, signs, percentages and ratios.
function annotationText(value,withMap=false){
  let text='';const map=withMap?[]:null;
  for(let i=0;i<value.length;i++){
    let c=value[i];
    if(/\s|\p{P}|\p{Cf}/u.test(c)&&c!=='%'&&c!=='/'){
      if(!/[.,:–−-]/.test(c)||!/\d/.test(value[i+1]||'')||
         (c!=='−'&&c!=='-'&&!/\d/.test(value[i-1]||'')))continue;
    }
    if((c==='–'||c==='−')&&/\d/.test(value[i+1]||''))c='-';
    text+=c;if(map)map.push(i);
  }
  return {text,map};
}
function uniqueAnnotationOffset(text,mark,valid){
  let best=-1,score=-1,tied=false,hits=0;
  if(!mark.text)return -1;
  for(let p=text.indexOf(mark.text);p>=0;p=text.indexOf(mark.text,p+1)){
    if(valid&&!valid(p))continue;
    hits++;
    const n=bookContextScore(text,p,mark);
    if(n>score){best=p;score=n;tied=false;}else if(n===score)tied=true;
  }
  // A unit number or nearest position is never evidence for choosing between repeated words.
  return !tied&&(hits===1||score>=8)?best:-1;
}
// Some Study paragraphs became tables. Accept only a complete former term
// with matching neighbours and one exact replacement in its own named row.
function tableQuoteRange(mark,index){
  const aliases=index.root._passageAliases;
  if(!aliases||mark.view==='revision'||mark.readingLayout==='quick')return null;
  const text=mark.text.trim().replace(/[.,;:]+$/u,'');
  const candidates=aliases.filter(rule=>rule.fromText===text&&
    bookContextScore(rule.before+text+rule.after,rule.before.length,{...mark,text})>=8);
  if(candidates.length!==1)return null;
  const {anchor,toText}=candidates[0],at=index.s.indexOf(anchor);
  if(at<0||index.s.indexOf(anchor,at+1)!==-1)return null;
  const row=index.nodes[at]?.parentElement.closest('tr');
  if(!row||row.closest(REVISION_TEXT))return null;
  const start=index.s.indexOf(toText,at),end=start+toText.length;
  if(start<0||!row.contains(index.nodes[start])||!row.contains(index.nodes[end-1]))return null;
  const other=index.s.indexOf(toText,end);
  if(other>=0&&row.contains(index.nodes[other]))return null;
  return {start,end,relocated:true};
}
function annotationFigures(text){
  return text.replace(/\bone[ -]third\b/gi,'1/3').match(/[<>≤≥±+%−]|\d+(?:[.:,/-]\d+)*/gu)?.join(' ')||'';
}
function resolveRangeInIndex(mark,index,chapterId){
  if(!index||!mark?.text||index.root.dataset.chapterId!==chapterId)return null;
  const boundary=(start,end)=>{
    if(!HazzardChapterContent.isProseNode(index.nodes[start])||!HazzardChapterContent.isProseNode(index.nodes[end-1]))return false;
    const word=c=>c&&/[\p{L}\p{N}]/u.test(c);
    if(mark.prefix&&word(mark.text[0])&&!word(mark.prefix.at(-1))&&word(index.s[start-1]))return false;
    if(mark.suffix&&word(mark.text.at(-1))&&!word(mark.suffix[0])&&word(index.s[end]))return false;
    return true;
  };
  const quote=mark.text.replace(/\s+/g,' ').trim();
  const pos=quote?index.s.indexOf(quote):-1;
  if(pos>=0&&index.s.indexOf(quote,pos+1)<0&&HazzardChapterContent.isProseNode(index.nodes[pos])&&HazzardChapterContent.isProseNode(index.nodes[pos+quote.length-1]))
    return {start:pos,end:pos+quote.length,relocated:false};
  const literal=uniqueAnnotationOffset(index.s,mark,p=>boundary(p,p+mark.text.length));
  if(literal>=0)return {start:literal,end:literal+mark.text.length,relocated:false};
  const haystack=index.annotationIndex||=(annotationText(index.s,true));
  const normalized={text:annotationText(mark.text).text,prefix:annotationText(mark.prefix||'').text,suffix:annotationText(mark.suffix||'').text};
  const p=uniqueAnnotationOffset(haystack.text,normalized,at=>boundary(haystack.map[at],haystack.map[at+normalized.text.length-1]+1));
  if(p>=0)return {start:haystack.map[p],end:haystack.map[p+normalized.text.length-1]+1,relocated:true};
  const legacy=tableQuoteRange(mark,index)||rewordedQuoteRange(mark,index);
  if(legacy)return legacy;
  const hit=nearestSavedPassage(mark,index);
  return hit?.end&&boundary(hit.start,hit.end)?hit:null;
}
// Reworded text: at least 4 in 5 of the saved words (5 or more), in order, within one short stretch of the record's
// chapter view (Revision, or the full Summary for a Summary record without one), and in no other stretch there;
// otherwise the highlight stays listed as text changed.
const wordRuns=s=>[...s.matchAll(/[\p{L}\p{N}%]+/gu)];
function rewordedQuoteRange(mark,index){
  const quote=wordRuns(mark.text).map(m=>m[0].toLowerCase()),n=quote.length;
  if(n<5)return null;
  const words=index.words||=wordRuns(index.s).map(m=>({w:m[0].toLowerCase(),start:m.index,end:m.index+m[0].length}));
  const need=Math.ceil(n*0.8),width=Math.ceil(n*1.25)+2,want=new Map(),have=new Map(),found=[];
  for(const w of quote)want.set(w,(want.get(w)||0)+1);
  let shared=0;
  for(let i=0;i<words.length;i++){
    const w=words[i].w,c=have.get(w)||0;
    if(c<(want.get(w)||0))shared++;
    have.set(w,c+1);
    if(i>=width){const old=words[i-width].w,left=have.get(old)-1;have.set(old,left);if(left<(want.get(old)||0))shared--;}
    if(shared<need)continue;
    // Longest run of the saved words in order inside this stretch, with its first and last word.
    const from=Math.max(0,i-width+1),m=i-from+1,dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
    for(let a=1;a<=n;a++)for(let b=1;b<=m;b++)dp[a][b]=quote[a-1]===words[from+b-1].w?dp[a-1][b-1]+1:Math.max(dp[a-1][b],dp[a][b-1]);
    if(dp[n][m]<need)continue;
    let a=n,b=m,first=-1,last=-1;
    while(a&&b){
      if(quote[a-1]===words[from+b-1].w&&dp[a][b]===dp[a-1][b-1]+1){if(last<0)last=from+b-1;first=from+b-1;a--;b--;}
      else if(dp[a-1][b]>=dp[a][b-1])a--;else b--;
    }
    const prior=found.at(-1);
    if(prior&&first<=prior.last){if(dp[n][m]>prior.count||dp[n][m]===prior.count&&last-first<prior.last-prior.first)Object.assign(prior,{first,last,count:dp[n][m]});}
    else found.push({first,last,count:dp[n][m]});
  }
  const revision=mark.view==='revision'||mark.readingLayout==='quick';
  const inView=hit=>{const el=index.nodes[words[hit.first].start]?.parentElement;return revision?!el?.closest('[data-reading-full-only]'):!el?.closest(REVISION_TEXT);};
  const here=found.length>1?found.filter(inView):found;
  if(here.length!==1)return null;
  const start=words[here[0].first].start,end=words[here[0].last].end;
  if(annotationFigures(mark.text)!==annotationFigures(index.s.slice(start,end)))return null;
  if(!HazzardChapterContent.isProseNode(index.nodes[start])||!HazzardChapterContent.isProseNode(index.nodes[end-1]))return null;
  return {start,end,relocated:true};
}
// Never replace stored words. A surviving passage must have one clear destination
// in this reading view or this question's own answer region. Weaker context can
// point to a section but cannot paint a selection.
function nearestSavedPassage(mark,index,answer=false){
  if(!index?.s||!mark.text)return null;
  const tokens=value=>wordRuns(value).map(m=>({word:m[0].toLowerCase(),at:m.index,end:m.index+m[0].length}));
  const quote=tokens(mark.text),near=tokens((mark.prefix||'')+' '+(mark.suffix||''));
  // A leading option letter followed by a full stop can be segmented as its own
  // sentence. Match the complete words across that break in the same option.
  if(answer&&quote.length>=3){
    const words=tokens(index.s),hits=[];
    for(let i=0;i<=words.length-quote.length;i++){
      if(!quote.every((t,j)=>t.word===words[i+j].word))continue;
      const start=words[i].at,end=words[i+quote.length-1].end;
      if(annotationFigures(index.s.slice(start,end))===annotationFigures(mark.text))hits.push({start,end,relocated:true});
    }
    if(hits.length===1)return hits[0];
  }
  const content=w=>w.length>2&&!/^(the|and|but|not|has|have|are|were|for|with|from|that|this|their|which|what|also|than|when|those|such|patients?|older|adults?)$/i.test(w);
  const terms=new Set(quote.map(t=>t.word).filter(content));
  const context=new Set(near.map(t=>t.word).filter(content));
  const revision=mark.view==='revision'||mark.readingLayout==='quick';
  const signature=s=>[annotationFigures(s),s.toLowerCase().match(/\b(?:no|not|never|without|except|avoid|increase\w*|decrease\w*|low\w*|high\w*|more|less|before|after|first|last|only|always|must)\b|[↑↓]/gu)?.join(' ')||''].join('|');
  if(!index.savedSentences){
    const groups=[];
    let block;
    for(let i=0;i<index.s.length;i++){
      if(i&&index.nodes[i]===index.nodes[i-1])continue;
      const el=index.nodes[i].parentElement;
      const next=el?.closest('p,li,td,th,summary,h1,h2,h3,h4,h5,figcaption')||el;
      if(block!==next){block=next;groups.push({block,at:i});}
    }
    index.savedSentences=groups.flatMap(({block,at},i)=>{
      const text=index.s.slice(at,groups[i+1]?.at??index.s.length);
      return sentences(text).map(s=>({block,at:at+s.start,words:tokens(s.text)})).filter(s=>s.words.length);
    });
  }
  const best={paint:null,place:null};
  const consider=(kind,hit)=>{
    const prior=best[kind];
    if(!prior||prior.score<hit.score)best[kind]=hit;
    else if(prior.score===hit.score&&prior.start!==hit.start&&(kind==='paint'||prior.block!==hit.block))prior.tied=true;
  };
  for(const {block,at,words} of index.savedSentences){
    if(!answer&&(!block||block.closest(revision?'[data-reading-full-only]':REVISION_TEXT)))continue;
    if(!answer&&block.closest('.section-sources,.reading-source-former,.study-source-cite'))continue;
    const shared=new Set(),neighbours=new Set();
    for(const t of words){
      if(terms.has(t.word))shared.add(t.word);
      if(context.has(t.word))neighbours.add(t.word);
    }
    if(shared.size<1||shared.size+neighbours.size<2)continue;
    let longest=0,first=-1,start=-1,end=-1,count=0;
    for(let a=0;a<quote.length;a++){
      for(let b=0;b<words.length;b++){
        if(words[b].word!==quote[a].word)continue;
        let n=1;
        while(a+n<quote.length&&b+n<words.length&&words[b+n].word===quote[a+n].word)n++;
        if(n>longest){longest=n;first=a;start=b;end=b+n;}
      }
    }
    if(start<0)continue;
    const score=4*shared.size+neighbours.size+longest;
    if(!answer&&shared.size>=2&&longest>=2&&(neighbours.size||longest>=3)&&
       [...new Set([...shared,...neighbours])].join('').length>=11){
      consider('place',{score,start:at+words[start].at,block});
    }
    if(quote.length<3||shared.size<2)continue;
    // Extend the best run inside this sentence. A match must preserve numbers
    // and qualifiers, with at most two intervening words per step.
    count=longest;
    for(let i=first-1;i>=0;i--){
      const k=words.slice(Math.max(0,start-3),start).findLastIndex(w=>w.word===quote[i].word);
      if(k>=0){start=Math.max(0,start-3)+k;count++;}
    }
    for(let i=first+longest;i<quote.length;i++){
      const k=words.slice(end,end+3).findIndex(w=>w.word===quote[i].word);
      if(k>=0){end+=k+1;count++;}
    }
    const exact=longest===quote.length;
    if(!exact&&(quote.length<5||shared.size<3||shared.size!==terms.size||
       count<Math.ceil(.7*quote.length)||!neighbours.size||end-start>Math.ceil(1.25*quote.length)))continue;
    const lo=at+words[start].at,hi=at+words[end-1].end;
    const current=index.s.slice(lo,hi);
    if(signature(mark.text)!==signature(current))continue;
    if(!exact&&words.slice(start,end).some(t=>content(t.word)&&!terms.has(t.word)))continue;
    consider('paint',{score:score+(exact?1000:0),start:lo,end:hi,block});
  }
  const hit=best.paint;
  if(hit&&!hit.tied)return {start:hit.start,end:hit.end,relocated:true};
  return best.place&&!best.place.tied?{near:best.place.start}:null;
}
function placeRange(id,m,ix,pieces){
  let resolved=resolveRangeInIndex(m,ix,cid);
  if(!resolved)return {placed:false,relocated:false};
  let spans=wrapIndexRange(ix,resolved.start,resolved.end,id,m.colour,pieces);
  let fallbackNodes=null;
  if(!spans.length){
    const seen=new Set();
    for(let k=resolved.start;k<resolved.end;k++){
      if(!HazzardChapterContent.isProseNode(ix.nodes[k]))continue;
      const el=ix.nodes[k]?.parentElement?.closest?.('[data-marked],[data-unit]')||ix.nodes[k]?.parentElement;
      if(el&&!seen.has(el))seen.add(el);
    }
    if(!seen.size)return {placed:false,relocated:false};
    fallbackNodes=[...seen];
  }
  rangeMarks.set(id,{...m,spans,...(fallbackNodes?{fallbackNodes}:{})});
  return {placed:true,relocated:!!resolved.relocated,start:resolved.start,end:resolved.end};
}
function unwrapRange(id){const r=rangeMarks.get(id);if(!r)return;for(const sp of r.spans){const p=sp.parentNode;if(!p)continue;sp.replaceWith(...sp.childNodes);p.normalize()}rangeMarks.delete(id)}
// Use the same normalized characters for creating and restoring a range.
function bookTextIndex(root=copy){
  const ix=textIndex(root,n=>!n.parentElement.closest('.exam-page-badge'));
  const headings=[...root.querySelectorAll('h2,h3,h4')].filter(h=>!h.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"])'));
  ix.sections=[];
  for(const heading of headings){
    const walker=HazzardChapterContent.proseWalker(heading);
    while(walker.nextNode()){
      const offset=ix.first.get(walker.currentNode);
      if(offset!==undefined){ix.sections.push({offset,heading});break;}
    }
  }
  return ix;
}
function bookOffsets(ix,range){
  function offset(start){
    const edge=range.cloneRange();edge.collapse(start);
    let lo=0,hi=ix.nodes.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(edge.comparePoint(ix.nodes[mid],ix.offs[mid])<0)lo=mid+1;else hi=mid;}
    return lo;
  }
  let start=offset(true),end=offset(false);
  while(start<end&&ix.s[start]===' ')start++;
  while(end>start&&ix.s[end-1]===' ')end--;
  return {start,end};
}
function rangeQuote(ix,start,end){
  if(end<=start||!HazzardChapterContent.isProseNode(ix.nodes[start])||!HazzardChapterContent.isProseNode(ix.nodes[end-1]))return null;
  return {bookText:true,text:ix.s.slice(start,end),prefix:ix.s.slice(Math.max(0,start-48),start),suffix:ix.s.slice(end,end+48)};
}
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
let numberingKey='hazzard-number-points:'+cid;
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
  if(!copy.querySelector('[data-mark-key][data-point]'))return false;
  const byId=new Map(bookItems(saved).map(item=>[item.id,item]));
  for(const marker of copy.querySelectorAll('[data-mark-key][data-point]')){
    const item=byId.get(marker.dataset.markKey);
    if(!item?.mark.number)continue;
    marker.dataset.point=String(item.mark.number);
  }
  return false;
}
function placedBookItems(saved,ix=bookTextIndex(),onlyNumbered=false){
  const items=[];
  for(const item of bookItems(saved)){
    if(onlyNumbered&&!item.mark.number)continue;
    const parts=item.kind==='marks'?unitParts(item.id):rangeMarks.get(item.id)?.spans;
    const nodes=parts?.filter(node=>copy.contains(node)&&!node.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),.exam-page-badge'));
    if(nodes?.length){
      const range=document.createRange();range.setStartBefore(nodes[0]);range.setEndAfter(nodes.at(-1));
      const offsets=bookOffsets(ix,range);
      items.push({...item,...offsets,group:bookGroup(ix,offsets.start)});
    }else if(item.mark.bookText!==false){
      const match=resolveRangeInIndex(item.mark,ix,cid);
      if(match)items.push({...item,...match,group:bookGroup(ix,match.start)});
    }
  }
  return items;
}
function changeBookRange(saved,ix,start,end){
  const items=placedBookItems(saved,ix);
  const sameBlock=sameBlockForIndex(ix);
  const strokeColour=numbering?resolvePointStrokeColour(ix.s,start,end,items,{colour,sameBlock}):colour;
  const plan=planHighlightStroke(ix.s,start,end,items,{colour:strokeColour,numbered:numbering,sameBlock});
  if(plan.noChange){
    if(plan.openItem){
      const choices=(plan.choices||[plan.openItem]).map(i=>[i.kind,i.id]);
      return {changed:false,openItem:{kind:plan.openItem.kind,id:plan.openItem.id,choices}};
    }
    return {changed:false};
  }
  const remaining=items.filter(item=>!plan.consumed.includes(item));
  const deletedAt=HazzardStorage.removals.read().highlights[cid]||{};
  for(const item of plan.consumed)delete saved[item.kind][item.id];
  function put(left,right,fields,id='r'+crypto.randomUUID()){
    const quote=rangeQuote(ix,left,right);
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
    const chosen=group.find(i=>i.kind==='ranges'&&!reusedIds.has(i.id)&&window.HazzardFlashcardReading?.hasHighlight(HazzardFlashcardReading.highlightId(cid,'ranges',i.id)))
      ||group.find(i=>i.kind==='ranges'&&!reusedIds.has(i.id));
    const fields={colour:strokeColour};
    // The view it was made in, for the Notebook's grouping (notebookSource): Summary or Revision on a Summary page.
    if(copy.dataset.summaryMode)fields.view=copy.dataset.summaryMode==='quick'?'revision':'summary';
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
  const consumedFlashIds=new Set(plan.consumed.map(i=>HazzardFlashcardReading.highlightId(cid,i.kind,i.id)));
  return {changed:true,consumedFlashIds};
}
function eraseBookRange(saved,ix,start,end){
  const items=placedBookItems(saved,ix),hit=planEraseStroke(ix.s,start,end,items);
  if(!hit.length)return;
  const changes=[{key:highlightStorageKey,before:structuredClone(saved),after:saved}];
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
  return undoBookChanges([{key:highlightStorageKey,before,after}]);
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
  writeHighlights(saved,highlightStorageKey,saved?._baseRaw,null,keptFlashIds);resyncHighlights();
}
// Unwritten edits belong to this tab. Keep them across navigation while local storage is full.
const draftSessionKey=HazzardAnswerHighlights.KEY;
const pendingNoteNotice='Note pending. Free space, then leave the note to retry, or back up the notebook.';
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
  if(!entry||entry.removed)throw Error('The original highlight is unavailable. Your note is still in this tab.');
  const timestamp=job.kind==='answer'?'updatedAt':'at';
  entry.note=job.note;entry[timestamp]=Math.max(job.at,(entry[timestamp]||0)+1);
  return entry;
}
function flushPendingNote(){
  if(!noteDrafts.size)return;
  clearTimeout(pendingNoteTimer);pendingNoteTimer=0;
  for(const [key,job] of noteDrafts){
    try{
      if(HazzardStorage.blockedKeys().includes(job.storageKey))throw Error('Highlight storage needs recovery.');
      let mark;
      if(job.kind==='answer'){
        HazzardAnswerHighlights.edit(job.id,{note:job.note},job.prior);
        mark=HazzardAnswerHighlights.read().items[job.id];
      }else{
        const saved=readHighlights(job.storageKey);
        mark=applyNoteDraft(saved,job);
        writeHighlights(saved,job.storageKey);
      }
      if(activeMark?.kind===job.kind&&activeMark.id===job.id&&readEditableStore(job.kind,job.id).storageKey===job.storageKey)activeMark.mark=mark;
      noteDrafts.delete(key);
      noteFailures.delete(key);
    }catch(e){
      highlightSaveFailed=true;
      if(HazzardHealth.isQuota(e)){noteFailures.delete(key);updateStorageNotice();flash(pendingNoteNotice,6000);}
      else{
        // Not a full phone: retrying cannot help. Say why, and offer Discard note (backups keep it meanwhile).
        if(!noteFailures.has(key))HazzardHealth.error('note save',e);
        noteFailures.set(key,HazzardHealth.plain(e,'The note could not be attached to its highlight.'));updateStorageNotice();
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
  const ch=kind==='answer'?'bank':cid;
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
function syncCardButton(kind,id){
  const button=$('#markAddCard'),added=HazzardFlashcardReading.hasHighlight(linkedCardId(kind,id));
  button.disabled=added;button.lastElementChild.textContent=added?'Added':'Flashcard';button.setAttribute('aria-label',added?'Added to flashcards':'Add to flashcards');
}
function flashcardPassageSource(parts,mark){
  const source={prefix:mark.prefix||'',suffix:mark.suffix||''};
  if(!parts.length)return source;
  const index=bookTextIndex(),span=document.createRange();
  span.setStartBefore(parts[0]);span.setEndAfter(parts.at(-1));
  const {start,end}=bookOffsets(index,span);
  const quote=rangeQuote(index,start,end);
  if(quote){
    source.unit=index.nodes[start].parentElement.closest('[data-unit]')?.dataset.unit;
    source.start=start;
    if(quote.text===mark.text.trim()){
      source.prefix=quote.prefix;source.suffix=quote.suffix;
    }
  }
  if(cid==='articles'&&copy.dataset.lawSource)source.lawCard=copy.dataset.lawSource;
  return source;
}
async function addMarkCard(){
  const active=activeMark;if(!active)return;
  const {kind,id,mark}=active,key=linkedCardId(kind,id);
  const parts=kind==='answer'?[...document.querySelectorAll('.mcq-explanation [data-answer-highlight="'+CSS.escape(id)+'"]')]:unitParts(id);
  const node=parts[0],block=node?.closest('p,li,td,th,blockquote'),text=mark.text.trim();
  if(!text)return;
  let chapter=baseChapterId(cid),readChapter=cid,page='',questionId=null;
  let source=notebookTitle(chapter),anchor='hl-'+id;
  if(kind==='answer'){
    questionId=mark.questionId;anchor=id;readChapter='bank';
    const q=(await loadNotebookChunks([questionId])).get(questionId);
    chapter=String(q?.chapter||'bank');
    source=[q?.chapter?notebookTitle(chapter):'Question bank',q?HazzardMCQ.sourceLabel(q):'Question'].join(' · ');
    page=String(q?.officialReference?.pages?.[0]?.page||HazzardEvidence.parseHazzardReference(q?.explanation)?.firstPage||'')||String(q?.sourceChecked?.locator||q?.ref||'').match(/\bpp?\.\s*(\d+(?:\s*[–-]\s*\d+)?)/i)?.[1]||'';
  }else if(/^\d+$/.test(cid)){
    page=[...copy.querySelectorAll('.pg[data-page]')].filter(p=>p===node||(node&&p.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)).at(-1)?.dataset.page||'';
  }else{
    const cite=node?.closest('a[href*="#p"]')||block?.querySelector('a[href*="#p"]');
    page=cite?.hash.match(/^#p(\d+)$/)?.[1]||'';
  }
  if(activeMark!==active)return;
  const bold=parts.flatMap(p=>[p.closest('strong,b'),...p.querySelectorAll('strong,b')]).filter(Boolean)
    .map(n=>n.textContent.trim()).find(t=>t&&text.includes(t)&&t.length<text.length);
  const number=text.match(/(?<![\p{L}\p{N}])\d+(?:[.,]\d+)*(?:[–-]\d+(?:\.\d+)?)?%?(?![\p{L}\p{N}])/u);
  const term=bold||number?.[0],front=term?text.replace(term,'_____'):'Recall this passage: '+text;
  const sourceLabel=source+' · '+(page?'p. '+page:'No printed page cited');
  const passage={front,back:text,chapter,readChapter,sourceLabel,page,anchor,questionId};
  if(kind!=='answer')passage.source=flashcardPassageSource(parts,mark);
  await HazzardFlashcardReading.addHighlight(key,passage);
  if(activeMark===active){syncCardButton(kind,id);positionMarkBar();}
}
$('#markAddCard').onclick=()=>addMarkCard().catch(error=>flash(error.message,6000));
function refreshCardMarks(){
  if(!window.HazzardFlashcardReading)return;
  paintFlashcardMarks(copy);paintFlashcardMarks(document.querySelector('.mcq-explanation'));
  if(activeMark)syncCardButton(activeMark.kind,activeMark.id);
}
addEventListener('hazzard-flashcards-change',refreshCardMarks);
addEventListener('storage',e=>{if(e.key===HazzardFlashcardStore.KEY)refreshCardMarks();});
function showMark(kind,id,mark){
  activeMark={kind,id,mark};editor.hidden=false;scrollIntentUntil=0;syncMarkingUI();
  // Phone Back closes the highlight menu first (Chrome's CloseWatcher; without it Back leaves the page as before).
  if(window.CloseWatcher&&!markBar._watcher&&!markBar.hidden){markBar._watcher=new CloseWatcher();markBar._watcher.onclose=()=>{markBar._watcher=null;dismissMarkBar(true);};}
  const root=kind==='answer'?document.querySelector('.mcq-explanation'):copy;
  const placed=root?.querySelector('[data-mark-key="'+CSS.escape(id)+'"][data-point]')?.dataset.point;
  const pointLabel=mark.number?'Remove number '+(placed||mark.number):'Add number';
  $('#pointChip').setAttribute('aria-label',pointLabel);$('#pointChip').title=pointLabel;
  $('#pointChip span').textContent=mark.number?'Unnumber':'Number';
  $('#pointChip').setAttribute('aria-pressed',String(!!mark.number));
  $('#pointRestart').hidden=!mark.number;
  syncCardButton(kind,id);
  selectInk(erasing?'erase':mark.colour);
  const draft=noteDrafts.get([readEditableStore(kind,id).storageKey,kind,id].join('|'));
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
  return {store:readHighlights(),storageKey:highlightStorageKey};
}
function editMark(kind,id,choices=[],tap=null){
  try{
    if(tap){lastMarkTap=tap;lastStrokeClientY=tap.y;}
    const {store}=readEditableStore(kind,id);
    const records=kind==='answer'?store.items:store[kind];
    if(records?.[id]){noteField.hidden=true;pickOverlappingMark(kind,id,choices);showMark(kind,id,records[id]);}
  }catch(e){flash(e.message,6000);}
}
function clearEraseMode(){
  if(!erasing)return;
  erasing=false;selectInk(activeMark?.mark?.colour||colour);syncMarkingUI();
}
function createBook(range,tap=null){
  let openItem=null;
  const wasErasing=erasing;
  try{
    if(HazzardStorage.blockedKeys().includes(highlightStorageKey))throw Error('Restore your chapter highlights before editing.');
    const saved=readHighlights(),ix=bookTextIndex(),{start,end}=bookOffsets(ix,range);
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
    if(undoAction&&fields&&!Object.hasOwn(fields,'colour')&&!Object.hasOwn(fields,'number'))clearMarkUndo();
    if(noteOnly){
      const {storageKey}=readEditableStore(kind,id),key=[storageKey,kind,id].join('|');
      const prior=noteDrafts.get(key)?.prior || structuredClone(mark);
      noteDrafts.set(key,{kind,id,storageKey,note:fields.note,prior,at:Date.now()});
      activeMark.mark={...mark,note:fields.note};
      clearTimeout(pendingNoteTimer);pendingNoteTimer=setTimeout(flushPendingNote,200);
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
// One row: a swatch per highlight colour, then the red underline; Erase and the other rare options open from the dots.
function selectInk(value){for(const b of $$('#highlightEditor [data-ink]'))b.setAttribute('aria-pressed',String(b.dataset.ink===value));}
for(const value of [...markColours.filter(c=>c!=='green'),...markColours.filter(c=>c==='green')]){
  const b=document.createElement('button'),text=value==='green'?colourLabel(value):colourLabel(value)+' highlight';
  b.type='button';b.dataset.ink=value;b.title=text;b.setAttribute('aria-label',text);b.setAttribute('aria-pressed','false');
  if(value==='green')b.innerHTML=HazzardIcon('underline');else b.style.setProperty('--swatch','var(--hl-'+value+')');
  if(value==='green'){
    b.append(document.createTextNode('Underline'));
    $('#markMoreList').append(b);
    b.onclick=()=>chooseInk(value);
  }else $('#inkStyle').append(b);
}
function showMarkMore(open){$('#markMoreList').hidden=!open;$('#markMore').setAttribute('aria-expanded',String(open));}
const paletteToggle=$('#markMore');
 paletteToggle.innerHTML=HazzardIcon('marker')+'<span>More</span>';
 paletteToggle.title='More highlight actions';paletteToggle.setAttribute('aria-label',paletteToggle.title);
$('#markDelete').before(paletteToggle,$('#markNoteToggle'));
$('#markDelete').append('Remove');
$('#markMoreList').prepend($('#inkStyle'));
$('#markMore').onclick=()=>{showMarkMore($('#markMoreList').hidden);positionMarkBar();};
$('#markErase').onclick=()=>chooseInk('erase');
$('#inkStyle').onclick=event=>{
  const b=event.target.closest('[data-ink]');
  if(b&&(erasing||b.getAttribute('aria-pressed')!=='true'))chooseInk(b.dataset.ink);
};
function chooseInk(next){
  if(next==='erase'){
    erasing=true;syncMarkingUI();closeMark();
    return;
  }
  const wasErasing=erasing;
  erasing=false;
  colour=next;syncMarkingUI();saveDisplay();
  if(!wasErasing)modifyMark({colour});
  else if(activeMark)selectInk(activeMark.mark.colour);
}
selectInk(colour);$('#penNumbers').setAttribute('aria-checked',String(numbering));
$('#markNoteToggle').onclick=()=>{noteField.hidden=!noteField.hidden;positionMarkBar();if(!noteField.hidden)noteField.focus();};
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
    lastStrokeClientY=rect?.bottom||stroke.y||null;
    const tap=rect?{x:rect.left,y:rect.bottom}:{x:stroke.x,y:stroke.y};
    if(stroke.book){createBook(stroke.range,tap);return;}
    let openAnswer=null;
    const wasErasing=erasing;
    try{
      if(wasErasing){
        const result=HazzardAnswerHighlights.eraseRange(stroke.range);
        if(result?.count&&typeof result.undo==='function'){
          offerMarkUndo(result.undo,result.count===1?'1 highlight removed':result.count+' highlights removed');
        }
      }else{
        const quote=HazzardAnswerHighlights.selection(stroke.range);
        const result=quote?HazzardAnswerHighlights.saveSelection(colour,numbering?{...quote,number:1}:quote):null;
        if(typeof result==='function')offerMarkUndo(result,'Highlight changed');
        else if(result?.open)openAnswer=result;
      }
    }catch(error){flash(error.message,6000);}finally{if(wasErasing)clearEraseMode();closeMark();}
    if(openAnswer)editMark('answer',openAnswer.open,openAnswer.choices||[],tap);
  },
  begin(event){
    const root=event.target.closest(readingText);
    if(!root||panel.open||currentView!=='reader'||event.target.closest('button,input,textarea,select,'+FOLD_HEADER+',img,svg,a.pg,a[data-standalone-link],[data-reader-metadata]:not([data-reader-metadata="point-label"]):not([data-reader-metadata="cram-panel"])'))return;
    const word=caretWord(event.clientX,event.clientY),book=root===copy;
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
  if(!readingPage||copy.dataset.notLoaded)return;
  if(copy._mounting){copy._pendingResync=true;return;}
  if(copy.querySelector('[data-study-phrase]')){
    try{if(HazzardStudyPage.needsPriorWording(copy,readHighlights())){evictCachedArticle(cid);router.go(location.href,{force:true});return;}}
    catch{highlightLoadFailed=true;updateStorageNotice();return;}
  }
  const prevY=readerScroll.scrollTop;
  clearPointBadges(copy);
  for(const u of unitMap.values())if(u.marked){u.marked=false;u.colour=null;for(const p of u.parts)delete p.dataset.savedUnit;paintUnit(u)}
  for(const id of [...rangeMarks.keys()])unwrapRange(id);
  highlightLoadFailed=false;restoreHighlights(persistOrder);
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
  if(!readingPage||copy.dataset.notLoaded)return;
  const changed=localStorage.getItem(highlightStorageKey)!==syncedHighlightRaw;
  if(forceResync||changed)resyncHighlights(false);
}
addEventListener('pageshow',e=>{syncVisibleReaderState(e.persisted);});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncVisibleReaderState(false);});
addEventListener('resume',()=>syncVisibleReaderState(false));
addEventListener('focus',()=>syncVisibleReaderState(false));
addEventListener('storage',e=>{
  if(e.key===numberingKey){numbering=localStorage.getItem(numberingKey)==='1';$('#penNumbers').setAttribute('aria-checked',String(numbering));}
  if(e.key===highlightStorageKey||(cid==='articles'&&e.key==='stage-a-highlights-v1:laws'))resyncHighlights(false);
});
addEventListener('hazzard-highlight-recovered',e=>{if(e.detail===highlightStorageKey)resyncHighlights(false)});
// ---------- images: tap or double-tap to open a zoomable view ----------
 const zoom=document.createElement('dialog');zoom.id='imageZoom';zoom.setAttribute('aria-label','Zoomed figure');zoom.dataset.readerMetadata='zoom';zoom.innerHTML='<div class="zoom-stage"></div><div class="zoom-bar"><strong class="zoom-title" dir="auto" hidden></strong><span class="table-zoom-controls"><button type="button" class="zoom-fit">Fit</button><button type="button" class="zoom-actual">Actual size</button><button type="button" class="zoom-out" aria-label="Zoom out">−</button><button type="button" class="zoom-in" aria-label="Zoom in">+</button></span><button type="button" class="zoom-close">Close</button></div><p class="zoom-caption" dir="auto"></p>';document.body.append(zoom);
// zoomEntry: the URL of the same-URL history entry the viewer pushed (Back closes it); zoomEntryClosing: Close took it off.
let zs={scale:1,x:0,y:0,base:1},zEl=null,zoomPlace=null,printedZoomId=null,zoomEntry=null,zoomEntryClosing=false;const zPtr=new Map();let zLastTap={t:0,x:0,y:0},zPrev=null;
function zApply(){
  if(!zEl)return;
  const stage=zoom.querySelector('.zoom-stage'),caption=zoom.querySelector('.zoom-caption'),space=stage.clientHeight-caption.offsetHeight;
  const w=zEl._w*zs.scale,h=zEl._h*zs.scale;
  zs.x=w<=stage.clientWidth?(stage.clientWidth-w)/2:Math.min(0,Math.max(stage.clientWidth-w,zs.x));
   zs.y=h<=space?(zoom.classList.contains('printed-table-viewer')?0:(space-h)/2):Math.min(0,Math.max(space-h,zs.y));
  zEl.style.transform='translate('+zs.x+'px,'+zs.y+'px) scale('+zs.scale+')';
  caption.style.top=(stage.offsetTop+Math.min(space,Math.max(0,zs.y+h)))+'px';
}
function zFit(){
  if(!zEl)return;
  const stage=zoom.querySelector('.zoom-stage'),available=Math.max(1,stage.clientHeight-zoom.querySelector('.zoom-caption').offsetHeight);
  const base=Math.min(stage.clientWidth/Math.max(1,zEl._w),available/Math.max(1,zEl._h));
  zs={scale:base,base,x:0,y:0};zApply();
}
function rememberPrintedZoom(){
  if(!printedZoomId||!zoom.open)return;
  history.replaceState({...history.state,printedZoom:{id:printedZoomId,scale:zs.scale,x:zs.x,y:zs.y}},'');
}
function zAbout(px,py,factor){
  const rect=zoom.querySelector('.zoom-stage').getBoundingClientRect();
  px-=rect.x;py-=rect.y;
  const next=Math.min(Math.max(1,zs.base*10),Math.max(Math.min(1,zs.base),zs.scale*factor));
  factor=next/zs.scale;zs.x=px-(px-zs.x)*factor;zs.y=py-(py-zs.y)*factor;zs.scale=next;zApply();
}
function captureViewerPlace(){
  const surface=currentPrimaryScroller();
  return surface&&{surface,y:surface.scrollTop,width:surface.clientWidth,headerHidden:topBarHidden,
    anchor:surface===readerScroll?visibleReadingAnchor():null,url:location.href};
}
function restoreViewerPlace(place){
  if(!place?.surface.isConnected||location.href!==place.url)return;
  const {surface,y,width,headerHidden,anchor}=place;
  setHeaderHidden(headerHidden);
  if(surface.clientWidth!==width&&anchor)holdReadingAnchor(anchor);
  else surface.scrollTop=y;
  if(surface===readerScroll){lastReaderY=surface.scrollTop;landedScrollTop=lastReaderY;}
  scrollPositions.set(surface,{y:surface.scrollTop,from:surface.scrollTop});
}
window.HazzardViewerPlace={capture:captureViewerPlace,restore:restoreViewerPlace};
function openZoom(src){
   const record=tableRecords.get(src),isTable=!!record;
   const url=new URL(location.href);
   if(isTable&&copy.contains(src)&&!url.searchParams.has('savedTable')&&url.searchParams.get('printedTable')!==record.tableId){
     url.searchParams.set('printedTable',record.tableId);
     const {hazzardSnapshot,...state}=history.state||{};
     router.commitUI(url,{...state,hazzardZoom:1,printedZoom:null},false);
   }
   printedZoomId=isTable?record.tableId:null;zoomEntry=null;
   if(zoom.open)zoom.close();
   zoomPlace=captureViewerPlace();
  const stage=zoom.querySelector('.zoom-stage');stage.replaceChildren();
  const label=src.getAttribute('alt')||src.querySelector(':scope>title')?.textContent||src.getAttribute('aria-label')||'Zoomed figure';
   const title=zoom.querySelector('.zoom-title');
   zoom.classList.toggle('printed-table-viewer',isTable);
   title.hidden=!isTable;
   title.textContent=isTable?viewerTableTitle(src):'';
   zoom.setAttribute('aria-label',isTable?viewerTableTitle(src,true):label);
    const caption=zoom.querySelector('.zoom-caption');
    const figureCaption=src.closest('figure')?.querySelector('figcaption')?.innerText?.trim()||label;
    caption.textContent=isTable||/^figure\s+\d+(?:[-–‑]\w+)+\.?$/i.test(figureCaption)?'':figureCaption;
    caption.hidden=!caption.textContent;
  const bar=zoom.querySelector('.zoom-bar');
  bar.querySelector('.table-bookmark')?.remove();
  if(tableRecords.has(src))bar.insertBefore(tableBookmarkButton(tableRecords.get(src)),bar.querySelector('.zoom-close'));
  if(src.tagName.toLowerCase()==='img'){loadReadingImage(src);zEl=new Image();zEl.src=src.currentSrc||src.src;zEl.alt=src.alt||'';zEl._w=src.naturalWidth||Number(src.getAttribute('width'))||src.width;zEl._h=src.naturalHeight||Number(src.getAttribute('height'))||src.height}
  else{const r=src.getBoundingClientRect();zEl=src.cloneNode(true);zEl.setAttribute('aria-label',label);zEl.removeAttribute('aria-haspopup');zEl.setAttribute('width',r.width);zEl.setAttribute('height',r.height);zEl._w=r.width;zEl._h=r.height}
  zLastTap.t=0;zEl.setAttribute('class','zoom-img');zEl.removeAttribute('tabindex');zEl.removeAttribute('role');zEl.removeAttribute('data-unit');zEl.removeAttribute('data-marked');zEl.style.width=zEl._w+'px';zEl.style.height=zEl._h+'px';stage.append(zEl);
   zoom.showModal();
   zFit();
   if(isTable){
     const saved=history.state?.printedZoom;
     if(saved?.id===printedZoomId&&[saved.scale,saved.x,saved.y].every(Number.isFinite)){
       Object.assign(zs,{scale:Math.max(zs.base,saved.scale),x:saved.x,y:saved.y});
     }else zs.scale=Math.max(zs.base,Math.min(1,Math.max(zs.base*1.6,.55)));
     zApply();
     if(url.searchParams.get('printedTable')===printedZoomId||url.searchParams.get('savedTable')===printedZoomId)return;
   }
   if(new URL(location.href).searchParams.get('savedTable')===tableRecords.get(src)?.tableId)return;
   try{
     history.pushState({...history.state,hazzardZoom:1},'');zoomEntry=location.href;
  }catch{}
}
window.HazzardOpenZoom=openZoom;
function closeZoom(fromPop){
  if(!zoom.open)return;
   const place=zoomPlace;zoomPlace=null;
   zoom.close();zPtr.clear();printedZoomId=null;
   restoreViewerPlace(place);
  if(!fromPop&&!closeSavedTableRoute()){
    if(history.state?.hazzardZoom){zoomEntryClosing=zoomEntry===location.href;history.back();}
    else if(new URL(location.href).searchParams.has('printedTable')){
      const url=new URL(location.href);url.searchParams.delete('printedTable');
      router.go(url,{replace:true});
    }
  }
}
zoom.querySelector('.zoom-fit').onclick=()=>{zLastTap.t=0;zFit();rememberPrintedZoom();};
zoom.querySelector('.zoom-actual').onclick=()=>{
  const stage=zoom.querySelector('.zoom-stage'),space=stage.clientHeight-zoom.querySelector('.zoom-caption').offsetHeight;
  zs.scale=1;zs.x=(stage.clientWidth-zEl._w)/2;zs.y=(space-zEl._h)/2;zApply();rememberPrintedZoom();
};
zoom.addEventListener('keydown',event=>{
  const direction={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
  if(!direction||event.altKey||event.ctrlKey||event.metaKey||!zEl)return;
  const stage=zoom.querySelector('.zoom-stage');
  zs.x+=direction[0]*stage.clientWidth/5;
  zs.y+=direction[1]*stage.clientHeight/5;
  event.preventDefault();zApply();rememberPrintedZoom();
});
 zoom.querySelector('.zoom-close').onclick=()=>closeZoom(false);
 for(const [selector,factor] of [['.zoom-out',1/1.25],['.zoom-in',1.25]]){
   zoom.querySelector(selector).onclick=()=>{
     const stage=zoom.querySelector('.zoom-stage').getBoundingClientRect();
     zAbout(stage.x+stage.width/2,stage.y+stage.height/2,factor);rememberPrintedZoom();
   };
 }
// After a pinch Chrome may omit the compatibility click for the next touch.
const zoomBar=zoom.querySelector('.zoom-bar');let zoomBarTap=null;
zoomBar.addEventListener('touchstart',e=>{
  const t=e.touches[0],button=e.target.closest('button');zoomBarTap=e.touches.length===1&&button?{id:t.identifier,x:t.clientX,y:t.clientY,button}:null;
},{passive:true});
zoomBar.addEventListener('touchcancel',()=>{zoomBarTap=null;});
zoomBar.addEventListener('touchend',e=>{
  const tap=zoomBarTap;zoomBarTap=null;
  if(!tap||e.touches.length)return;
  const t=[...e.changedTouches].find(t=>t.identifier===tap.id);
  if(!t||Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>8||document.elementFromPoint(t.clientX,t.clientY)?.closest('button')!==tap.button)return;
  e.preventDefault();tap.button.click();
},{passive:false});
zoom.addEventListener('cancel',e=>{e.preventDefault();closeZoom(false)});
// Leaving the viewer's own entry (Close, the phone's Back or the back gesture) only closes the picture: no listener
// added after this one (the router's Back-inside-a-set step, a re-render) sees it, so the same question stays at its scroll.
addEventListener('popstate',e=>{
  const own=zoomEntry!==null&&location.href===zoomEntry&&(zoomEntryClosing||zoom.open);
  zoomEntryClosing=false;zoomEntry=null;
  if(zoom.open)closeZoom(true);
  if(own)e.stopImmediatePropagation();
});
addEventListener('resize',()=>{if(zoom.open){if(printedZoomId)zApply();else zFit();}});
zoom.addEventListener('lostpointercapture',rememberPrintedZoom);
addEventListener('pagehide',rememberPrintedZoom);
const zStage=zoom.querySelector('.zoom-stage');let zMulti=false;
zStage.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'&&e.button!==0)return;if(!zPtr.size)zMulti=false;else{zMulti=true;zLastTap.t=0;}zStage.setPointerCapture(e.pointerId);zPtr.set(e.pointerId,{x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY});zPrev=null;
  if(e.pointerType==='touch'&&zPtr.size===1){const now=performance.now();if(now-zLastTap.t<320&&Math.hypot(e.clientX-zLastTap.x,e.clientY-zLastTap.y)<30){if(zs.scale>zs.base*1.05)zFit();else zAbout(e.clientX,e.clientY,2.5);zLastTap={t:0,x:0,y:0}}else zLastTap={t:now,x:e.clientX,y:e.clientY}}});
zStage.addEventListener('pointermove',e=>{if(!zPtr.has(e.pointerId))return;const old=zPtr.get(e.pointerId);zPtr.set(e.pointerId,{...old,x:e.clientX,y:e.clientY});
  const canPan=zs.scale>zs.base*1.01;
  if(zPtr.size>=2){const [p1,p2]=[...zPtr.values()],d=Math.hypot(p1.x-p2.x,p1.y-p2.y),mx=(p1.x+p2.x)/2,my=(p1.y+p2.y)/2;if(zPrev){zs.x+=mx-zPrev.mx;zs.y+=my-zPrev.my;zAbout(mx,my,d/zPrev.d)}zPrev={d,mx,my}}
  else if(canPan){zs.x+=e.clientX-old.x;zs.y+=e.clientY-old.y;zApply()}});
zStage.addEventListener('pointerup',e=>{const info=zPtr.get(e.pointerId);zPtr.delete(e.pointerId);zPrev=null;if(!info||zMulti)return;
  const dy=e.clientY-info.sy,dx=e.clientX-info.sx;
  if(e.pointerType==='touch'&&zs.scale<=zs.base*1.01&&dy>72&&dy>1.5*Math.abs(dx))closeZoom(false);});
zStage.addEventListener('pointercancel',e=>{zPtr.delete(e.pointerId);zPrev=null});
zStage.addEventListener('dblclick',e=>{if(e.target===zStage||e.sourceCapabilities?.firesTouchEvents)return;if(zs.scale>zs.base*1.05)zFit();else zAbout(e.clientX,e.clientY,2.5);});
zStage.addEventListener('wheel',e=>{e.preventDefault();zAbout(e.clientX,e.clientY,e.deltaY<0?1.2:1/1.2)},{passive:false});
readerScroll.addEventListener('click',e=>{const im=e.target.closest('img,svg');if(!im||!copy.contains(im)||im.closest('button,a,summary,.provenance-ref'))return;const fig=im.closest('svg')||im;e.preventDefault();e.stopPropagation();openZoom(fig)},true);
 let tableDialog,tableDialogURL,tablePlace,tableScale=1,tableFit=1;
 const tableRecords=new WeakMap(),tableBookmarkRecords=new WeakMap();
 const tableHeadings=new WeakMap(),phoneTables=matchMedia('(width < 700px)');
const tableText=node=>node?.textContent.replace(/\s+/g,' ').trim()||'';
 function tableDisplayTitle(record){
  const title=record?.title||'Table';
  if(!record||!new URLSearchParams(record.route).has('concept'))return title;
  return title.replace(/ · (?:Deciding rule|הכלל המכריע)$/u,'');
 }
 function viewerTableTitle(table,withChapter=false){
   const record=tableRecords.get(table),parts=tableHeadings.get(table);
   return [...new Set([withChapter&&parts?.chapter,parts?.caption||tableDisplayTitle(record)].filter(Boolean))].join(' · ');
 }
 function phoneTableRows(table,force=false){
   if(table.classList.contains('phone-records'))return;
   const rows=[...table.rows];
   const columns=Math.max(0,...rows.map(row=>[...row.cells].reduce((total,cell)=>total+cell.colSpan,0)));
   if(!force&&columns<3)return;
   const heading=table.tHead?.rows[table.tHead.rows.length-1]||
     rows.find(row=>row.cells.length>1&&[...row.cells].every(cell=>cell.tagName==='TH'&&cell.scope!=='row'));
   const fields=heading?[...heading.cells].flatMap(cell=>Array(cell.colSpan).fill(tableText(cell))):[];
   const spans=[];
   let group=null;
    table.classList.add('phone-records');
    if(columns===2)table.classList.add('card-single-field');
   for(const row of rows){
     if(row===heading||row.parentElement===table.tHead){row.classList.add('phone-record-head');group=null;continue;}
     let column=0,first=null;
     for(const cell of row.cells){
       while(spans[column]>0){spans[column]--;column++;}
       if(column===0&&cell.colSpan===1&&cell.rowSpan===1&&row.cells.length>1)first=cell;
       if(column)cell.dataset.field=fields[column]||(table.closest('[dir]')?.dir==='rtl'?'\u05e2\u05de\u05d5\u05d3\u05d4 ':'Column ')+(column+1);
       if(!tableText(cell)&&!cell.querySelector('img,svg,math'))cell.classList.add('phone-record-empty');
       for(let i=0;i<cell.colSpan;i++)spans[column+i]=cell.rowSpan>1?cell.rowSpan-1:0;
       column+=cell.colSpan;
     }
     while(column<spans.length){if(spans[column]>0)spans[column]--;column++;}
     const label=first&&!first.querySelector('a,button,input,select,textarea,summary,img,svg,math,[tabindex]')?tableText(first):'';
     if(label&&group?.label===label&&group.section===row.parentElement){
       group.first.classList.add('phone-record-group-title');
       first.classList.add('phone-record-group-repeat');
     }else group=label?{label,first,section:row.parentElement}:null;
   }
 }
function paintTableBookmarks(root=document){
  const saved=new Set(readJSON(BOOKMARK_KEY,[]).map(removals.bookmarkSignature));
  for(const button of root.querySelectorAll('.table-bookmark')){
    const record=tableBookmarkRecords.get(button);
    if(record)button.setAttribute('aria-pressed',String(saved.has(removals.bookmarkSignature(record))));
  }
}
function tableBookmarkButton(record,he=false){
  const button=document.createElement('button');
  button.type='button';button.className='table-bookmark';
  button.innerHTML=HazzardIcon('bookmark');
  button.setAttribute('aria-label',he?'שמירת טבלה במחברת':'Bookmark table');
  button.title=button.getAttribute('aria-label');
  const key=removals.bookmarkSignature(record);
  tableBookmarkRecords.set(button,record);
  button.setAttribute('aria-pressed',String(readJSON(BOOKMARK_KEY,[]).some(b=>removals.bookmarkSignature(b)===key)));
  button.onclick=()=>{
    const list=readJSON(BOOKMARK_KEY,[]),next=list.filter(b=>removals.bookmarkSignature(b)!==key);
    const adding=next.length===list.length;
    if(adding){
      try{next.unshift({...record,at:Math.max(Date.now(),(removals.read().bookmarks[key]??0)+1)});}
      catch{flash('The table bookmark could not be changed.',4000);return;}
    }
    if(!writeJSON(BOOKMARK_KEY,next)){flash('The table bookmark could not be changed.',4000);return;}
    paintTableBookmarks();refreshSavedPlaces();
  };
  return button;
}
function closeSavedTableRoute(){
  if(!new URL(location.href).searchParams.has('savedTable'))return false;
  if(history.state?.fromTableNotebook)history.back();
  else router.go('?tab=notebook',{replace:true});
  return true;
}
function tableById(root,id){
  return [...root.querySelectorAll('table,img')].find(node=>tableRecords.get(node)?.tableId===id);
}
function tableOpener(table){
  const block=table.parentElement?.matches('details.reader-long,details.reading-table')?table.parentElement:table;
  return block.previousElementSibling?.querySelector('.open-table')||
    block.parentElement.previousElementSibling?.querySelector('.open-table')||table;
}
function reopenSavedTable(root,route){
  const params=new URL(location.href).searchParams,id=params.get('savedTable');
  if(!id||!Object.entries(route).every(([key,value])=>(key==='q'?HazzardMCQ.currentId(params.get(key)):params.get(key))===value)||tableDialog?.open||zoom.open)return;
  const item=tableById(root,id);
  if(item){
    if(item.matches('img'))openZoom(item);
    else showTable(item);
  }else if(!id.startsWith('private-')||root.matches('.private-notes'))flash('This saved table is no longer available here.',4000);
}
// Clinical lists such as successive drug names have no spaces at the slashes.
 // A word-break opportunity keeps each name and the saved text intact in both
 // the reading table and the viewer's clone.
function allowTableListBreaks(table){
  if(!table.textContent.includes('/'))return;
  const walker=document.createTreeWalker(table,NodeFilter.SHOW_TEXT);
  for(let node;node=walker.nextNode();){
    if(node.parentElement.closest('code,pre')||!node.data.includes('/'))continue;
    const points=[...node.data.matchAll(/\/(?=\p{L}{2})/gu)];
    for(const point of points.reverse()){
      const tail=node.splitText(point.index+1);
      tail.before(document.createElement('wbr'));
    }
  }
}
// Keep the table itself and its cell nodes intact. The title and controls are
// reader metadata, outside the saved text index and the full-screen copy.
function readingTableFrame(table,wrap,bar,caption,above,record,scan,he,boldCaption){
  if(!scan)allowTableListBreaks(table);
  const fold=HazzardChapterContent.disclosure('','reading-table');
  fold.dataset.longKey=record.tableId;
  const summary=fold.firstElementChild;
  summary.className='reading-table-title';
  summary.dir=bar.dir=he?'rtl':'ltr';
  summary.lang=bar.lang=he?'he':'en';
  const label=document.createElement('span'),kind=document.createElement('span'),subject=document.createElement('bdi');
  label.className='reading-table-meta';kind.className='reading-table-kind';subject.className='reading-table-subject';
  kind.textContent=he?(scan?'טבלה מודפסת':'טבלה'):(scan?'Printed table':'Table');
  label.append(kind);
  if(!scan){
    const count=[...table.tBodies].reduce((n,b)=>n+b.rows.length,0);
    const value=document.createElement('span');value.className='reading-table-count';
    value.textContent=he?(count===1?'שורה אחת':count+' שורות'):count+(count===1?' row':' rows');
    label.append(value);
  }
  const titleOf=node=>{
    if(!node)return '';
    const clone=node.cloneNode(true);
    clone.querySelectorAll('[data-reader-metadata],.exam-count,.pg,button,.sr-only').forEach(n=>n.remove());
    return tableText(clone);
  };
  const bare=/^(?:Table|טבלה)\s*\d+(?:[.–-]\d+[A-Za-z]?)?(?:[\s,().–-]|continued|cont|p{1,2}\.?\s*\d+)*$/iu;
  if(scan&&caption===table.alt+table.alt)caption=table.alt;
  const prev=titleOf(above);
  if(scan&&bare.test(caption)&&prev.toLowerCase().startsWith(caption.toLowerCase())&&isTableHeading(prev))caption=prev;
  if(!caption||bare.test(caption)){
    const field=scan?'':[...table.tHead?.rows[0]?.cells||[]].map(titleOf).filter(Boolean).slice(0,2).join(' · ');
    const section=titleOf([...copy.querySelectorAll('h2,h3,h4,h5,h6')].findLast(h=>h.compareDocumentPosition(table)&Node.DOCUMENT_POSITION_FOLLOWING));
    caption=[caption,field||section||notebookTitle(record.chapter)].filter(Boolean).join(' · ');
  }
  subject.textContent=caption;subject.dir='auto';
  summary.append(label,subject);
  wrap.classList.add('reading-table-frame');
  wrap.dir=summary.dir;
  if(above?.matches('p,.book-caption')&&(boldCaption||isTableHeading(prev))&&prev===caption&&!above.querySelector('a[href],button,img,svg,[data-mark-key]')){
    // The original caption keeps its units and anchor for search and Notebook.
    above.dataset.tableHeadingCopy='';
  }
  if(scan){
    const note=wrap.querySelector('figcaption');
    if(note&&!note.querySelector('button,[data-mark-key]')){
      // A printed caption can repeat the link just above it. Preserve its
      // anchor and any unique destinations, including links in the notes.
      const links=[...note.querySelectorAll('a[href]:not(.pg)')];
      const previous=new Set([...above?.querySelectorAll('a[href]')||[]].map(a=>a.href));
      const title=titleOf(note);
      if((title===caption||title===table.alt||title===caption.replace(/\s*\(p\.\s*\d+\)$/i,''))&&
         links.every(link=>previous.has(link.href)))note.dataset.tableHeadingCopy='';
    }
  }
  const full=bar.querySelector('.open-table')||document.createElement('button');
  if(scan){
    full.type='button';full.className='open-printed-table';full.onclick=()=>openZoom(table);bar.prepend(full);
  }
  full.dir=summary.dir;full.lang=summary.lang;
  full.textContent=he?'מסך מלא':'Full screen';
  full.setAttribute('aria-label',full.textContent+' · '+caption);
  tableHeadings.get(table).caption=caption;
  table.before(bar,fold);fold.append(table);
  if(scan)for(const foot of wrap.querySelectorAll(':scope > .book-table-footnote'))fold.append(foot);
}
// A paragraph describing a table stays in the text, even if it begins with the table number.
function isTableHeading(text){
  return /^(?:table|טבלה)\s+\d+(?:[.\u2013-]\d+)?[a-z]?\s*(?:[:\u2014]\s*\S|[.\u2013-]\s+\S|$)/iu.test(text);
}
function addTableControls(table,root,chapter,route,title,kind,counts,ordinal){
  if(tableRecords.has(table))return;
  const scan=kind==='scan';
  const wrap=table.parentElement;
  const above=wrap.matches('.table-wrap,figure,.mcq-lab-scroll')?wrap.previousElementSibling:table.previousElementSibling;
  const boldCaption=above?.matches('p')&&tableText(above.firstElementChild)===tableText(above)&&above.firstElementChild?.matches('strong');
  const caption=tableText(scan?table.closest('figure')?.querySelector('figcaption'):table.caption)
    ||tableText(boldCaption||above?.matches('.book-caption,h2,h3,h4,h5,h6,caption,figcaption')||isTableHeading(tableText(above))?above:null)
    ||tableText(wrap.closest('.study-numbers')?.querySelector(':scope > summary'));
  const he=chapter==='law'||table.closest('[lang]')?.lang==='he';
  const fallback=scan?table.alt:(he?'טבלה':'Table')+' '+(counts.size+1);
  const privateTable=table.closest('.private-study-note,.private-note,.private-table-scroll')||route.q?.startsWith('pq-');
  const identity=scan?(table.dataset.src||table.getAttribute('src')):JSON.stringify([...table.rows].map(row=>[...row.cells].map(cell=>{
    const clone=cell.cloneNode(true);
    clone.querySelectorAll('[data-reader-metadata],button,.point-badge,.exam-count').forEach(el=>el.remove());
    const text=tableText(clone);
    // These LTR lab tables originally indexed the reference range before
    // its Hebrew label. Keep the bookmark identity when the label leads.
    if(kind==='stem'&&table.classList.contains('mcq-lab-table')&&cell.cellIndex===3)
      return text.replace(/^(אשה|גבר) (\d+(?:\.\d+)?-\d+(?:\.\d+)?)$/u,'$2 $1');
    return text;
  })));
  const hash=kind+'-'+HazzardChapterContent.textKey(identity);
  const key=hash+'-'+(counts.get(hash)||0);
  counts.set(hash,(counts.get(hash)||0)+1);
   const record={kind:'table',chapter,route:new URLSearchParams(route).toString(),tableId:key,title:privateTable?fallback:(title||caption||fallback)};
   tableRecords.set(table,record);
   const nearest=()=>{
     const headings=[...root.querySelectorAll('h2,h3,h4,h5,h6')];
     return headings.findLast(h=>h.compareDocumentPosition(table)&Node.DOCUMENT_POSITION_FOLLOWING);
   };
   let nearbyCaption;
   for(let node=above,steps=0;node&&steps<4&&!node.matches('h1,h2,h3,h4,h5,h6,table,.table-wrap');node=node.previousElementSibling,steps++){
     if(node.matches('.book-caption,figcaption')||isTableHeading(tableText(node))){
       nearbyCaption=node;break;
     }
   }
     const namedCaption=table.caption||nearbyCaption||(boldCaption?above:null);
     const captionSource=namedCaption||
      wrap.closest('.study-numbers')?.querySelector(':scope > summary')||
      (above?.matches('h2,h3,h4,h5,h6,caption')?above:nearest());
   const plainCaption=captionSource?.cloneNode(true);
   plainCaption?.querySelectorAll('[data-reader-metadata],.exam-count,.reading-abbr-first').forEach(node=>node.remove());
    const captionText=captionSource?.querySelector('.reading-fold-label')?.textContent||tableText(plainCaption);
    const firstColumn=tableText(table.tHead?.rows[0]?.cells[0]);
    const comparison=chapter==='59'&&firstColumn==='Subtype'?'Dementia subtype comparison':chapter==='59'&&firstColumn==='Biomarker framework'?'Alzheimer disease biomarker frameworks':'';
    const context=readingChapterId(chapter)?notebookTitle(chapter):'';
   const suppliedTitle=title&&tableDisplayTitle(record);
     tableHeadings.set(table,{chapter:context,caption:privateTable?fallback:scan?caption||fallback:
       (namedCaption&&captionText)||suppliedTitle||comparison||captionText||caption||fallback});
    if(!scan&&wrap.closest('.study-numbers')){
      table.classList.add('key-number-cards');
      const headings=[...table.tHead?.rows[0]?.cells||[]];
      if(headings.filter(cell=>!cell.matches('.reading-source-former')).length<=2){
         table.classList.add('card-single-field');
      }
    }
   // Scores in a grouped comparison need shared column headings and row spans.
   if(!scan&&!table.querySelector('th[scope=rowgroup]'))phoneTableRows(table,Boolean(route.concept)||chapter==='16'&&table.tHead?.rows[0]?.cells[1]?.textContent.trim()==='Representative NH problems');
   const bar=document.createElement('div');
   bar.className='table-actions';bar.dataset.readerMetadata='table';
   const displayCaption=tableHeadings.get(table).caption;
   if(wrap.matches('.table-wrap[role="region"]')){
     const position=(he?'\u05d8\u05d1\u05dc\u05d4 ':'Table ')+ordinal;
     wrap.setAttribute('aria-label',displayCaption===position?position:position+' \u00b7 '+displayCaption);
   }
   const openLabel=he?'פתיחת '+displayCaption+' במסך מלא':'Open '+displayCaption+' in full screen';
   if(scan){
     table.tabIndex=0;table.setAttribute('role','button');table.setAttribute('aria-label',openLabel);
     table.onkeydown=event=>{
       if(event.key!=='Enter'&&event.key!==' ')return;
       event.preventDefault();openZoom(table);
     };
   }else{
     const open=document.createElement('button');
     open.type='button';open.className='open-table';open.textContent='Open table';open.dir='ltr';open.lang='en';
     open.setAttribute('aria-label',open.textContent+' \u00b7 '+displayCaption);open.onclick=()=>showTable(table);
     bar.append(open);
   }
   bar.append(tableBookmarkButton(record,he));
  if(root===copy&&readingPage){
    readingTableFrame(table,wrap,bar,displayCaption,above,record,scan,he,boldCaption);
  }else if(!scan&&!root.matches('#copy')&&!wrap.matches('.mcq-lab-scroll,.private-table-scroll')){
    const scroll=document.createElement('div');scroll.className='table-content-scroll';
    table.before(bar,scroll);scroll.append(table);
  }else table.before(bar);
}
// Question screens keep large supporting material out of the way of the choices.
function foldQuestionMaterial(root){
  if(!root?.isConnected)return;
  const limit=2*Math.min(innerHeight,800);
  const blocks=[...root.querySelectorAll('table,ul,ol,dl,.study-cards,.memory-hooks,.cram-cards')].filter(node=>
    !node.closest('details.reader-long,details:not([open]),nav,.mcq-options,.sim-options,.directory-list,[hidden]')&&
    node.offsetHeight>limit);
  const targets=new Set(blocks);
  for(const node of blocks){
    let parent=node.parentElement;
    while(parent!==root&&!targets.has(parent))parent=parent.parentElement;
    if(targets.has(parent))continue;
    const table=node.tagName==='TABLE';
    const count=table?[...node.tBodies].reduce((n,body)=>n+body.rows.length,0):
      node.tagName==='DL'?node.querySelectorAll(':scope > dt').length:node.childElementCount;
    const label=count+' '+(table?(count===1?'row':'rows'):(count===1?'item':'items'));
    const fold=HazzardChapterContent.disclosure(label,'reader-long');
    const summary=fold.firstElementChild;
    summary.dir='ltr';
    if(table){
      summary.setAttribute('aria-label',label+' · '+viewerTableTitle(node));
    }else{
      const preview=document.createElement('bdi');
      preview.textContent=tableText(node.firstElementChild).slice(0,100);
      summary.append(preview);
    }
    for(const key of ['readingFullOnly','readingQuickOnly']){
      if(node.dataset[key]!==undefined)fold.dataset[key]=node.dataset[key];
    }
    fold.dataset.longKey=tableRecords.get(node)?.tableId||HazzardChapterContent.textKey(node.textContent);
    node.before(fold);fold.append(node);
  }
}
function mountTables(root,chapter,route,title,kind='table',reopen=true){
  if(!root)return;
  const base=notebookBaseChapter(chapter),group=readingChapterId(base)?base:'unassigned';
  const counts=new Map();let ordinal=0;
  for(const table of root.querySelectorAll(kind==='scan'?'img[alt]':'table')){
    if(kind==='scan'&&!/^table\b/i.test(table.alt))continue;
    if(root===copy&&!HazzardChapterContent.isProseNode(table))continue;
    addTableControls(table,root,group,route,title,kind,counts,++ordinal);
  }
  if(reopen){if(root!==copy)foldQuestionMaterial(root);reopenSavedTable(root,route);}
}
window.HazzardTables={
  mount:mountTables,
  question(root,q){
    const chapter=q.law?'law':(HazzardMCQ.studyChapter(q)||q.sourceType==='Article'&&'articles');
    const route={chapter:'bank',q:q.id},stem=root?.querySelector('.mcq-stem');
    const lab=stem?.querySelector('.mcq-lab-scroll');
    mountTables(stem,chapter,route,lab?.getAttribute('aria-label'),'stem',false);
    mountTables(root?.querySelector('.mcq-explanation'),chapter,route,null,'table',false);
    foldQuestionMaterial(stem);
    foldQuestionMaterial(root?.querySelector('.mcq-explanation'));
    if(root)reopenSavedTable(root,route);
  }
};
// Keep a grid wherever its words fit. When they cannot fit side by side,
 // reuse the viewer's card layout without moving a cell or its highlights.
 // Reconsider a folded grid only when space or type changes.
const tableCardSizes=new WeakMap();
function fitReadingTable(wrap){
  const fold=wrap.querySelector(':scope > details.reading-table[open]');
  const table=fold?.querySelector(':scope > table');
  if(!table||!fold.clientWidth)return;
  const key=[fold.clientWidth,document.documentElement.dataset.textSize,document.documentElement.dataset.font,phoneTables.matches].join('/');
  if(tableCardSizes.get(table)===key)return;
  if(tableCardSizes.delete(table)){
    fold.classList.remove('fit-cards');
    if(table.dataset.fitLabels!==undefined)table.classList.remove('phone-records');
  }
  if(table.offsetWidth<=fold.clientWidth+1)return;
  if(!table.classList.contains('phone-records')){
    phoneTableRows(table,true);
    table.dataset.fitLabels='';
  }
  tableCardSizes.set(table,key);
  fold.classList.add('fit-cards');
}
const tableWidths=new ResizeObserver(entries=>{
  const widths=new Map();
  for(const {target} of entries){
    const wrap=target.closest('.table-wrap');
    if(!target.clientWidth)continue;
    if(wrap&&!widths.has(wrap)){
      fitReadingTable(wrap);
      widths.set(wrap,{view:wrap.clientWidth,content:wrap.scrollWidth});
    }
  }
  for(const [wrap,{view,content}] of widths){
    wrap.classList.toggle('table-wide',view>0&&content>view+1);
    if(content>view+1)wrap.setAttribute('aria-description','Scroll sideways for more columns.');
    else wrap.removeAttribute('aria-description');
  }
});
 function resizeTable(value){
    tableScale=Math.min(3,Math.max(tableFit,value));
   const enlarged=tableDialog.querySelector('.table-scroll').firstElementChild;
   enlarged.style.zoom=tableDialog.dataset.layout==='cards'?'':tableScale;
   enlarged.style.setProperty('--control-hit-height',Math.max(44,44/tableScale)+'px');
   syncTableScrollCue();
 }
function syncTableScrollCue(){
  const stage=tableDialog.lastElementChild;
  tableDialog.querySelector('.table-scroll-cue').hidden=tableDialog.dataset.layout!=='grid'||stage.scrollWidth<=stage.clientWidth+1;
  const header=tableDialog.dataset.layout==='grid'?stage.querySelector('thead'):null;
  stage.style.scrollPaddingBlockStart=(header?.getBoundingClientRect().height||0)+'px';
}
const tableResumeKey=url=>'table:'+url.searchParams.get('chapter')+':'+(copy.dataset.summaryMode||'book')+
  ':'+(url.searchParams.get('savedTable')||url.searchParams.get('table'));
function rememberTable(){
  if(!tableDialog?.open||location.href!==tableDialogURL)return;
  const url=new URL(tableDialogURL);
  if(!url.searchParams.has('table')&&!url.searchParams.has('savedTable'))return;
  const stage=tableDialog.lastElementChild;
  const visit={url:url.href,layout:tableDialog.dataset.layout,scale:tableScale,top:stage.scrollTop,left:stage.scrollLeft,
    expanded:[...stage.querySelectorAll('.exam-count-toggle')].map(b=>b.getAttribute('aria-expanded')==='true')};
  history.replaceState({...history.state,tableVisit:visit},'');
  HazzardScreenResume.set(tableResumeKey(url),visit);
}
function showTable(table){
   const url=new URL(location.href),position=[...copy.querySelectorAll('table')].indexOf(table);
   if(position>=0&&!url.searchParams.has('savedTable')&&url.searchParams.get('table')!==String(position)){
     url.searchParams.set('table',position);
     const {hazzardSnapshot,...state}=history.state||{};
     router.commitUI(url,{...state,readerTable:true,tableVisit:null},false);
   }
   tablePlace=captureViewerPlace();
  if(!tableDialog){
     tableDialog=document.createElement('dialog');tableDialog.id='tableViewer';
     tableDialog.innerHTML='<header><strong dir="auto" id="tableViewerTitle">Table</strong><div class="table-toolbar" dir="ltr"><div class="table-views" role="group" aria-label="Table layout"><button type="button" data-layout="cards">Cards</button><button type="button" data-layout="grid">Grid</button></div><span class="table-zoom-controls"><button type="button" class="table-fit">Fit</button><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="in" aria-label="Zoom in">+</button></span><button type="button" class="table-close">Close</button></div><small id="tableScrollCue" class="table-scroll-cue" hidden>Scroll sideways for more columns</small></header><div class="table-scroll" tabindex="0" aria-describedby="tableScrollCue"></div>';
     tableDialog.querySelector('.table-close').onclick=()=>tableDialog.close();
     tableDialog.querySelector('.table-fit').onclick=()=>{resizeTable(tableFit);rememberTable();};
     for(const button of tableDialog.querySelectorAll('.table-views button'))button.onclick=()=>{setTableLayout(button.dataset.layout);rememberTable();};
     tableDialog.querySelector('[data-zoom=out]').onclick=()=>{resizeTable(tableScale/1.2);rememberTable();};
     tableDialog.querySelector('[data-zoom=in]').onclick=()=>{resizeTable(tableScale*1.2);rememberTable();};
     const stage=tableDialog.lastElementChild;
     new ResizeObserver(syncTableScrollCue).observe(stage);
    let pinch;
    const distance=ts=>Math.hypot(ts[0].clientX-ts[1].clientX,ts[0].clientY-ts[1].clientY);
    stage.addEventListener('touchstart',e=>{pinch=e.touches.length===2?{distance:distance(e.touches),scale:tableScale}:null;},{passive:true});
    stage.addEventListener('touchmove',e=>{
        if(tableDialog.dataset.layout!=='grid'||!pinch||e.touches.length!==2)return;
      e.preventDefault();resizeTable(pinch.scale*distance(e.touches)/Math.max(1,pinch.distance));
    },{passive:false});
    stage.addEventListener('touchend',rememberTable,{passive:true});
    stage.addEventListener('scrollend',rememberTable,{passive:true});
    addEventListener('pagehide',rememberTable);
    tableDialog.addEventListener('click',event=>{
      if(!event.target.closest('a[href]'))return;
      rememberTable();
    },true);
     tableDialog.addEventListener('close',()=>{
       tableDialog.lastElementChild.replaceChildren();
       restoreViewerPlace(tablePlace);tablePlace=null;
       if(location.href===tableDialogURL&&!closeSavedTableRoute()&&new URL(location.href).searchParams.has('table'))history.back();
    });
    document.body.append(tableDialog);
  }
   const enlarged=table.cloneNode(true);
   phoneTableRows(enlarged,true);
  HazzardEvidence.cloneTableControls(table,enlarged);
  for(const node of enlarged.querySelectorAll('[id],[tabindex],[data-unit]')){
    node.removeAttribute('id');node.removeAttribute('data-unit');
    if(!node.matches('.study-abbr')){
      node.removeAttribute('tabindex');
      if(node.getAttribute('role')==='button')node.removeAttribute('role');
    }
  }
  const stage=tableDialog.lastElementChild;
  tableDialog.dir=getComputedStyle(table).direction;tableDialog.lang=table.closest('[lang]')?.lang||document.documentElement.lang;
  const record=tableRecords.get(table),head=tableDialog.firstElementChild;
  head.querySelector('.table-bookmark')?.remove();
   head.querySelector('strong').textContent=viewerTableTitle(table);
   tableDialog.setAttribute('aria-label',viewerTableTitle(table,true));
   if(record)head.querySelector('.table-close').before(tableBookmarkButton(record,tableDialog.lang==='he'));
  stage.replaceChildren(enlarged);if(!tableDialog.open)tableDialog.showModal();
   const activeTableURL=new URL(location.href);
   const visit=history.state?.tableVisit?.url===activeTableURL.href?history.state.tableVisit:
     activeTableURL.searchParams.has('table')||activeTableURL.searchParams.has('savedTable')?HazzardScreenResume.get(tableResumeKey(activeTableURL)):null;
   setTableLayout(visit?.layout||(phoneTables.matches&&!table.querySelector('th[scope=rowgroup]')?'cards':'grid'),visit?.scale);
  if(visit)[...enlarged.querySelectorAll('.exam-count-toggle')].forEach((b,i)=>{if(Boolean(visit.expanded?.[i])!==(b.getAttribute('aria-expanded')==='true'))b.click();});
   stage.scrollTo(visit?.left||0,visit?.top||0);
  if(!tableDialog.contains(document.activeElement)||document.activeElement?.disabled)tableDialog.querySelector('.table-close').focus({preventScroll:true});
   tableDialogURL=location.href;
}
 function setTableLayout(layout,scale=1){
   tableDialog.dataset.layout=layout;
   tableDialog.querySelector('.table-zoom-controls').hidden=layout==='cards';
  for(const button of tableDialog.querySelectorAll('.table-views button'))button.setAttribute('aria-pressed',String(button.dataset.layout===layout));
   const stage=tableDialog.lastElementChild,table=stage.firstElementChild;
   table.classList.toggle('phone-records',layout==='cards');
   table.style.zoom='';
   table.style.minInlineSize='';
   const width=Math.ceil(table.getBoundingClientRect().width);
   const padding=getComputedStyle(stage);
   const available=stage.clientWidth-parseFloat(padding.paddingLeft)-parseFloat(padding.paddingRight);
   tableFit=layout==='cards'?1:Math.min(1,available/Math.max(1,width));
   if(layout==='grid')table.style.minInlineSize=width+'px';
  resizeTable(scale);stage.scrollTo(0,0);
}
// Explanations mount independently of the chapter reader and can be in an exam.
document.addEventListener('click',ev=>{
  const table=ev.target.closest?.('.mcq-explanation table');
  if(table&&!ev.target.closest('a,button,input,summary')&&getSelection().isCollapsed)showTable(table);
});
document.addEventListener('keydown',ev=>{
  if((ev.key==='Enter'||ev.key===' ')&&ev.target.matches?.('.mcq-explanation table')){ev.preventDefault();showTable(ev.target);}
});
function installTableViewer(){
  const tables=copy.querySelectorAll('table');
  tables.forEach(table=>{
    if(!HazzardChapterContent.isProseNode(table))return;
    let wrap=table.parentElement;
    if(!wrap.matches('.table-wrap')){
      wrap=document.createElement('div');wrap.className='table-wrap';
      for(const key of ['readingFullOnly','readingQuickOnly']){
        if(table.dataset[key]!==undefined)wrap.dataset[key]=table.dataset[key];
      }
      table.before(wrap);wrap.append(table);
    }
     phoneTableRows(table,cid==='16s'&&table.tHead?.rows[0]?.cells[1]?.textContent.trim()==='Representative NH problems');
    const note=wrap.previousElementSibling;
    let figure=note?.previousElementSibling;
    if(figure?.classList.contains('exam-count'))figure=figure.previousElementSibling;
    const scan=figure?.querySelector('img[alt="Table 55-4"],img[alt="Table 55-5"]');
    if(cid==='55'&&scan){
      const label=scan.alt;
      wrap.classList.add('rehab-table');wrap.setAttribute('aria-label',label);
      if(label==='Table 55-5'){
        const fields=['Device','Support','Benefits','Drawbacks','When useful'];
        for(const row of table.tBodies[0].rows)for(const cell of row.cells)cell.dataset.field=fields[cell.cellIndex];
      }
      // The printed companion receives the same frame and viewer as every plate.
    }
    for(const th of table.querySelectorAll('th'))if(!th.textContent.trim()&&!th.children.length)th.setAttribute('role','presentation');
  });
  const route={chapter:cid,...(copy.dataset.lawSource?{lawCard:copy.dataset.lawSource}:{})};
  mountTables(copy,cid,route,null,'table',false);
  mountTables(copy,cid,route,null,'scan',false);
}
readerScroll.addEventListener('click',event=>{
  if(event.defaultPrevented)return;
  if(matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  const table=event.target.closest('table');
  if(!table||!copy.contains(table)||!markBar.hidden||!getSelection().isCollapsed||event.target.closest('a,button,summary,input,img,svg,abbr.study-abbr,[data-marked]'))return;
   if(getComputedStyle(table).display==='block')return;
  showTable(table);
});
const lawCitationSize=new ResizeObserver(entries=>{
  for(const {target} of entries){
    for(const link of target.querySelectorAll('.section-sources a[href],.reading-sources a[href],.law-sources a[href],a.cite-line,a.pg-cite')){
      if(!HazzardChapterContent.isProseNode(link)||link.dataset.fullCitation||link.closest('details:not([open])')||!link.clientWidth||link.scrollWidth<=link.clientWidth+1)continue;
      // On a narrow screen keep the entire long title in readable prose and provide one compact source link.
      const title=link.textContent.trim(),label=document.createElement('span');
      label.className='law-source-title';label.dir='auto';label.append(...link.childNodes);
      link.before(label,' ');link.dataset.fullCitation='1';link.dataset.readerMetadata='citation-action';link.textContent='פתיחת המקור';
      link.setAttribute('aria-label','פתיחת המקור: '+title);link.title=title;
    }
  }
});
// Hidden folds and distant tables only need width measurements as they approach the reader.
const nearbyTables=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(!copy.contains(target))continue;
    const table=target.querySelector('table');
    for(const node of [target,table].filter(Boolean)){
      if(isIntersecting)tableWidths.observe(node);else tableWidths.unobserve(node);
    }
  }
},{root:readerScroll,rootMargin:'400px 0px'});
function measureTables(){
  lawCitationSize.disconnect();if(cid==='law'||cid==='laws')lawCitationSize.observe(copy);
  tableWidths.disconnect();nearbyTables.disconnect();
  for(const wrap of copy.querySelectorAll('.table-wrap')){
    if(wrap.classList.contains('reading-table-frame')){
      const table=wrap.querySelector('table');
      if(table)tableWidths.observe(table);
    }else nearbyTables.observe(wrap);
  }
}

// ---------- top / end ----------
// ---------- reading place: saved automatically, plus explicit saved places ----------

let readingPeak={ratio:0};
function manualRead(chapter){return !!readJSON(READING_KEY,{chapters:{}}).chapters?.[chapter]?.read;}
 function refreshReadState(chapter){
   for(const checkbox of document.querySelectorAll('[data-read-toggle]')){
     if(checkbox.dataset.readToggle===chapter)checkbox.checked=manualRead(chapter);
  }
  if(currentView==='library'&&chapterSort==='recent')sortChapterRows();
  refreshLibraryMarks();refreshResume();syncBookmark();
}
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
function rememberFurthest(place){
  if(copy.dataset.notLoaded||place.chapter==='mock')return;
  const data=readJSON(READING_KEY,{chapters:{}}),old=data.chapters?.[place.chapter]||{ratio:0,read:false};
  const ratio=Math.min(1,Math.max(old.ratio,place.ratio,readingPeak.ratio)),read=old.read;
  if(ratio===old.ratio&&read===old.read)return true;
  data.chapters={...data.chapters,[place.chapter]:{...old,ratio,read}};
  const saved=writeJSON(READING_KEY,data);if(!saved)flash('Reading progress could not be saved.',6000);return saved;
}
const drillTotals=Object.fromEntries(manifestChapters.filter(chapter=>chapter.drillCount).map(chapter=>[chapter.number,chapter.drillCount]));
async function refreshLibraryMarks(){
  if(currentView!=='library')return;
  ensureChapterRows();
  const rows=$$('#chapterRows [data-chapter-row]');
  try{
    const [,{stats,evidence,law,articles,examShares,examShareOrder}]=await Promise.all([HazzardLoadScript('js/stats.js'),HazzardStudyHome.libraryStats(),HazzardLoadScript('js/practice-directory.js')]);
    if(currentView!=='library')return;
    const model=HazzardStats.model(stats),weak=chapterSort==='weak',ranked=chapterSort!=='number',weakItems=[],choice=HazzardStats.poolChoice();
    $('#library').toggleAttribute('data-weakest',weak);
    // The shared question pool's control shows with the rankings (Exam yield, Most marks lost); every count follows it.
    $('#chapterPool')?.remove();
    if(ranked){const pool=HazzardStats.poolControl(stats.all,()=>refreshLibraryMarks());pool.id='chapterPool';$('#chapterSortStatus').before(pool);}
    // Most marks lost says what it ranks, so it is not read as Progress's or Weak spots' lowest % first.
    $('#chapterSortStatus').hidden=!weak;
    $('#chapterSortStatus').textContent=!weak?'':model.ready?'Expected exam questions lost: exam share × your chance of a miss.':'Question history unavailable.';
    const counted=[];
    for(const row of rows){
      const key=row.dataset.chapterRow;
      const measured=HazzardStats.chapterMeasure(key,evidence,model,law,articles,choice);
      const firstTry=HazzardStats.firstTry(measured);
      const status=row.querySelector('.library-status');
      const n=measured.total;
      const accuracy=model.ready&&firstTry.enough?' · '+firstTry.label:'';
      status.textContent=weak
        ? measured.answered+' / '+measured.total+' answered'+accuracy
        : [n?n+HazzardStats.poolNoun(n,choice):'',model.ready&&firstTry.enough?firstTry.label:''].filter(Boolean).join(' · ');
      counted.push({row,id:key,total:n});
      const ring=row.querySelector('.chapter-row-context');
      ring.style.setProperty('--chapter-progress',String(measured.total?100*measured.answered/measured.total:0));
      ring.title=measured.answered+' of '+measured.total+HazzardStats.poolNoun(2,choice)+' answered';
      const weakHere=model.ready&&firstTry.enough&&firstTry.percent<80;
      row.toggleAttribute('data-weak',weakHere);
      row.querySelector('.chapter-name').ariaDescription=weakHere?'Below 80% right first time':null;
      row.hidden=weak&&!rankedChapterId(key);
      if(weak&&!row.hidden)weakItems.push({row,id:key,answered:measured.answered,clean:measured.clean});
    }
    // Exam yield: the count on each row, highest first; ties by chapter number.
    if(chapterSort==='yield')placeChapterRows(counted.sort((a,b)=>b.total-a.total||chapterNumberOrder(a.id,b.id)).map(x=>x.row));
    if(weak&&model.ready){
      const shares=examShares&&Object.keys(examShares).length?examShares:manifestData.examShares;
      const shareOrder=examShareOrder?.length?examShareOrder:manifestData.shareOrder;
       const ordered=HazzardStats.rankChapters(weakItems,shares,shareOrder);
       placeChapterRows(ordered.map(x=>x.row));
       const pending=ordered.filter(x=>!x.scored&&!excludedSyllabusChapters.has(x.id));
       if(pending.length){
         const group=document.createElement('li'),list=document.createElement('ul'),title=document.createElement('h2');
         group.id='unratedChapterRows';list.className='rows';
         group.append(title,list);list.append(...pending.map(x=>x.row));
         const count=list.childElementCount;
         title.textContent='Fewer than '+HazzardStats.MIN_FIRST_TRY+' answers · '+count+(count===1?' chapter':' chapters');
         $('#offSyllabusGroup').before(group);
       }
    }
  }catch{for(const row of rows)row.querySelector('.library-status').textContent='Question history unavailable';}
}

let loadingRoute=false,restoringDisclosures=false,landedScrollTop=0,placeDirty=false;
 const placeCapablePage=()=>Boolean((readingPage||cid==='drugs')&&!copy.dataset.notLoaded&&!copy.hasAttribute('data-citation-lesson'));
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
function disclosureKeyMap(root=copy){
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
function markDefaultDisclosures(root=copy){
  if(!root)return;
  for(const d of root.querySelectorAll('details')){
    if(root===copy&&readingPage)setReadingFold(d,!d.classList.contains('reading-table'));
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
addEventListener('hazzard-review-day',()=>restoreStudyChecks(copy));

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
function restoreOpenDisclosures(root=copy,openList=null,closedList=null){
  if(!root)return;
  const wantedOpen=new Set(Array.isArray(openList)?openList:[]);
   const wantedClosed=new Set(Array.isArray(closedList)?closedList:[]);
   const keys=disclosureKeyMap(root);
   const combinedOpen=new Set();
   for(const [fold,key] of keys){
     if(fold._combinedPracticeFold&&wantedOpen.has(key))combinedOpen.add(fold._combinedPracticeFold);
   }
   restoringDisclosures=true;
   try{
     for(const d of root.querySelectorAll('details')){
       if(d._combinedPracticeFold||isRevisionFold(d)||isStudyCheck(d))continue;
       const k=keys.get(d);
       const open=d.dataset.defaultOpen==='1'?!(k&&wantedClosed.has(k)):combinedOpen.has(d)||Boolean(k&&wantedOpen.has(k));
       setReadingFold(d,open);
    }
  }finally{restoringDisclosures=false;}
}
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
  if(!p)return null;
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
function anchorUnit(){
  if(!readingPage)return null;
  const r=readerScroll.getBoundingClientRect(),c=copy.getBoundingClientRect();
  const xs=[Math.max(c.left+24,r.left+24),c.left+c.width/2,Math.min(c.right-24,r.right-24)];
  for(let y=r.top+16;y<r.top+Math.min(260,r.height);y+=14){
    for(const x of xs){
      const el=document.elementFromPoint(x,y)?.closest?.('[data-unit]');
      if(el&&copy.contains(el))return unitMap.get(el.dataset.unit);
    }
  }
  return null;
}
function currentPlace(previous){
  const u=anchorUnit(),span=Math.max(1,readerScroll.scrollHeight-readerScroll.clientHeight);
   const {openDetails:open,closedDetails:closed}=captureReadingDisclosures(copy,previous);
  const readingAnchor=readingReturnAnchor(),readingLayout=copy.dataset.summaryMode;
  return {chapter:cid,title:chapterTitle,unit:u?.id||null,snippet:u?highlightText(u).slice(0,100):'',
    ratio:Math.max(0,Math.min(1,readerScroll.scrollTop/span)),at:Date.now(),
    readerY:readerScroll.scrollTop,topBarHidden,...(readingAnchor?{readingAnchor}:{}),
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
   if(history.state?.readerResumeNotice===cid)return;
  history.replaceState({...history.state,readerResumeNotice:cid},'');
  clearResumeNotice();
   if(cid==='drugs'){
     const text=readingResume.cloneNode(true);text.removeAttribute('id');
     clearResumeNotice=()=>text.remove();
     text.className='drug-resume-notice';
     copy.querySelector('#drugResults')?.before(text);
     return;
   }
  // Only when the restore moved the page well away from where it opens; it sits in the reading bar, never over text.
  let timer=setTimeout(()=>{
    if(history.state?.readerResumeNotice!==cid||currentView!=='reader'||readerScroll.scrollTop<readerScroll.clientHeight)return;
    const from=readerScroll.scrollTop;
    const onScroll=()=>{if(Math.abs(readerScroll.scrollTop-from)>readerScroll.clientHeight/2)drop();};
    const drop=()=>{
      clearTimeout(timer);
      readerActions.classList.remove('show-resume');readingResume.onclick=null;
      readerScroll.removeEventListener('scroll',onScroll);
    };
    readerActions.classList.add('show-resume');readingResume.onclick=clearResumeNotice=drop;
    readerScroll.addEventListener('scroll',onScroll,{passive:true});
    timer=setTimeout(drop,4000);
  },160);
  clearResumeNotice=()=>clearTimeout(timer);
}
let notebookArrivalTimer,arrivalParts=[];
function showNotebookArrival(parts,snippet=''){
  const source=parts.filter(n=>n?.isConnected&&!n.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"])'));
  const nodes=source.filter(n=>!n.closest('.exam-page-badge'));if(!nodes.length)return false;
  const lesson=nodes[0].closest('.law-lesson[hidden]');
  if(lesson&&cid==='articles'&&lesson.id.startsWith('law-card-')){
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
    const index=bookTextIndex(copy),whole=document.createRange();whole.setStartBefore(nodes[0]);whole.setEndAfter(nodes.at(-1));
    const {start,end}=bookOffsets(index,whole),text=snippet.replace(/\s+/g,' ').trim(),within=index.s.slice(start,end).indexOf(text);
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
function savedChapterPlace(url){
  const places=readJSON(PLACE_KEY,{}).chapters;
  const from=places?.[url.searchParams.get('resume')];
  // Use the moved passage alone. A scroll coordinate or folded table in the
  // old chapter cannot describe the new chapter.
  if(studyPlaceMove(from)?.chapter===cid&&placeUnit(from))return {chapter:from.chapter,snippet:from.snippet};
  const own=places?.[cid];
  return studyPlaceMove(own)?.chapter?null:own;
}
// A requested tab always wins. Only a plain resume can follow a verified
// relocation between the two views of the same article.
function savedPlaceMode(p){
  if(p?.readingLayout!=='quick')return 'full';
  if(!studyPlaceMove(p))return 'quick';
  if(cid!==p.chapter)return 'full'; // Home label before loading the article.
  const moved=placeUnit(p,false,true);
  return moved?.parts.some(el=>el.closest('[data-reading-full-only]'))?'full':'quick';
}
function openNotebookBookmark(place){
  const unit=place.snippet?placeUnit(place,true):unitMap.get(place.unit);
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
  if(p.chapter!==cid&&move?.chapter!==cid)return null;
  const own=p.chapter===cid&&unitMap.get(p.unit);
  const usable=u=>u&&(acrossViews?u.parts.some(el=>copy.contains(el)&&el.textContent.trim()):placePart(u));
  const unique=matches=>{
    let hit=null;
    for(const u of unitMap.values())if(matches(u)&&usable(u)){
      if(hit)return null;
      hit=u;
    }
    return hit;
  };
  const snippet=p.snippet;
  const label=/^CHAPTER (\d+)s? \/ HAZZARD$/i.exec(snippet);
  const heading=/^(?:Study summary of Chapter|Chapter) (\d+)(?: Study:| —) ([^;]+)/i.exec(snippet);
  if((!bookmark&&label)||heading){
    if((label||heading)[1]!==baseChapterId(cid))return null;
    return unique(u=>u.parts.some(el=>el.closest('h1'))&&(!heading||highlightText(u)===heading[2]));
  }
  const exact=u=>highlightText(u).slice(0,100)===snippet;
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
  if(!move||move.chapter&&move.chapter!==cid)return null;
  return unique(u=>move.to.test(highlightText(u))&&(!move.selector||u.parts.some(el=>el.closest(move.selector))));
}
function goToPlace(p,exact=false){
  if(!p)return;
  const target=p.snippet?placeUnit(p):unitMap.get(p.unit),el=placePart(target);
  // A moved passage has a new layout. Its old character offset and scroll
  // coordinates belong to the previous text, including on a different tab.
  if(el&&p.snippet&&(highlightText(target).slice(0,100)!==p.snippet||
     p.chapter!==cid||savedPlaceMode(p)!==(p.readingLayout||'full')))exact=false;
  landingUntil=performance.now()+500;setHeaderHidden(exact&&p.topBarHidden===true);
  if(exact&&p.readingAnchor&&restoreReadingReturn(p.readingAnchor))return;
  if(el?.closest('h1')){scrollReadingTo(0);landedScrollTop=0;return;}
  for(let fold=el?.closest('details');fold;fold=fold.parentElement?.closest('details'))setReadingFold(fold,true);
  if(exact&&Number.isFinite(p.readerY)&&p.readerY>=0){
    readerScroll.scrollTop=p.readerY;
    window.HazzardDebug?.expectScroll(readerScroll,p.readerY,'saved place');
    landedScrollTop=readerScroll.scrollTop;
    const here=anchorUnit();
    if(p.snippet&&here&&here.id===p.unit&&highlightText(here).slice(0,100)===p.snippet)return;
  }
  if(exact&&Number.isFinite(p.ratio)){
    const targetY=p.ratio*(readerScroll.scrollHeight-readerScroll.clientHeight);
    readerScroll.scrollTo(0,targetY);
    window.HazzardDebug?.expectScroll(readerScroll,targetY,'saved ratio');
    landedScrollTop=readerScroll.scrollTop;
    // Same layout: the percentage lands on the saved sentence and is kept (it is the more precise).
    // Changed layout (a rewrite, another screen width): go to the saved sentence instead.
    if(!p.snippet)return;
    const here=anchorUnit();
    if(here&&highlightText(here).slice(0,100)===p.snippet)return;
    if(!el||target===here)return;
  }
  if(el){
    // Realign once the header and the first frame of the new view settle.
    const href=location.href;
    return landOnMatch(el).then(()=>{
      if(location.href!==href||!el.isConnected)return;
      markReadingLanding();
      window.HazzardDebug?.expectScroll(readerScroll,landedScrollTop,'saved unit');
    });
  }else readerScroll.scrollTo(0,(p.ratio||0)*(readerScroll.scrollHeight-readerScroll.clientHeight));
  landedScrollTop=readerScroll.scrollTop;
}
function rememberPlace(force=false){
  if((!userScrolled&&!placeDirty&&force!==true)||loadingRoute||copy._mounting||!placeCapablePage()||currentMode==='questions'||$('#statsViewport')||mcq?.active||$('#reader').hidden||panel.open||zoom.open)return true;
  const all=readJSON(PLACE_KEY,{});all.chapters||={};
  const previous=all.chapters[cid];
  const place=currentPlace(previous);
  if(readingPeak.y&&place.readingLayout!=='quick'){
    readingPeak.ratio=Math.max(readingPeak.ratio,Math.min(1,readingPeak.y/Math.max(1,readerScroll.scrollHeight-readerScroll.clientHeight)));
    readingPeak.y=0;
  }
  const sameLast=!readingPage||all.last?.chapter===cid;
  if(previous?.unit===place.unit&&previous.snippet===place.snippet&&previous.ratio===place.ratio&&previous.readerY===place.readerY&&previous.readingLayout===place.readingLayout&&previous.topBarHidden===place.topBarHidden&&sameStringList(previous.open,place.open)&&sameStringList(previous.closed,place.closed)&&sameLast){placeDirty=false;return true;}
  all.chapters[cid]={...place,...storedSheetFields(previous)};
  if(readingPage)all.last=place;
  const saved=writeJSON(PLACE_KEY,all);
  if(!saved)flash('Reading position could not be saved. Keep this page open.',6000);
  else placeDirty=false;
  let progressSaved=true;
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
function syncHeaderHeight(entries){
  const entryH=Array.isArray(entries)&&entries[0]?.borderBoxSize?.[0]?.blockSize;
  const h=Math.round(Number.isFinite(entryH)?entryH:chapterHeader.offsetHeight);
  if(h>0&&h!==lastHeaderHeight){lastHeaderHeight=h;document.documentElement.style.setProperty('--active-header-height','calc('+h+'px + var(--reader-offline-band,0px))');}
}
new ResizeObserver(entries=>syncHeaderHeight(entries)).observe(chapterHeader);
new ResizeObserver(entries=>{const entryH=entries[0]?.borderBoxSize?.[0]?.blockSize;const h=Math.round(Number.isFinite(entryH)?entryH:findBar.offsetHeight);if(h>0&&h!==lastFindBarHeight){lastFindBarHeight=h;document.documentElement.style.setProperty('--find-bar-height',h+'px');}}).observe(findBar);
let topBarHidden=false;
let touchActive=false,nativeScrollTouch=false,nativeScrollTimer=0,touchStartY=0,touchStartX=0,touchStartTime=0,touchLastY=0,touchLastTime=0,touchVelY=0,touchMaxMove=0;
let lastTouchEndTime=0,flingUpUntil=0,postTouchUpTravel=0,lastEdgeTapAt=0,pointerDownInfo=null;
const desktopPersistentBars=matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)');
function setHeaderHidden(topHidden){
  if(desktopPersistentBars.matches||questionScreenOpen())topHidden=false;
  if(currentView==='library'||currentView==='desk'||panel.open||(currentView==='reader'&&cid==='drugs'))topHidden=false;
  if(topHidden&&(document.querySelector('dialog:modal,#panel[open][data-primary="false"],#panel[open][data-current-pane="tools"],#highlightEditor:not([hidden])')||!undoToast.hidden||!markBar.hidden||!findBar.hidden)){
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
  for(const node of [$('#mcqViewport'),findBar,bottomSlot,$('#fastScroll'),$('#chapterCompanion'),$('#readerSectionOutline')]){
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
  if(activeMark&&now<=scrollIntentUntil)dismissMarkBar();
  if(scroller.id==='mcqViewport'&&questionScreenOpen())return;
  if(y<=2){setHeaderHidden(false);postTouchUpTravel=0;return;}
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
  const vvTop=visualViewport?.offsetTop||0;
  if(clientY<=vvTop+36){lastEdgeTapAt=now;setHeaderHidden(false);}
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
// Fast-scroll handle on the physical right edge: hidden when still, shown while scrolling, draggable with Top/Bottom jumps.
{
  const fastScroll=$('#fastScroll'),fastScrollTrack=$('#fastScrollTrack'),fastScrollThumb=$('#fastScrollThumb');
  let fastScrollHideTimer=0,fastScrollDragging=false;
  function fastScrollTarget(){
    if(document.querySelector('dialog[open]:not(#panel),#imageZoom[open],#tableViewer[open],#chapterInfo[open]'))return null;
    if(panel.open){
      return panel.dataset.primary==='true'?panel.querySelector(':scope > [data-pane=notebook]:not([hidden])'):null;
    }
    const chapter=readingChapterId(cid);
    return chapter&&document.body.classList.contains('reader-section-mode')&&currentPrimaryScroller()===readerScroll?readerScroll:null;
  }
  function fastScrollMetrics(el){
    if(!el)return null;
    const extent=el===readerScroll?readerScrollExtent:null;
    const scrollH=extent?.height??el.scrollHeight;
    const viewH=extent?.viewport??el.clientHeight;
    const maxY=Math.max(0,scrollH-viewH);
    if(maxY<120||scrollH<=viewH*1.35)return null;
    const y=Math.max(0,Math.min(maxY,el.scrollTop));
    return {el,maxY,y,ratio:y/maxY,viewH,scrollH};
  }
  function syncFastScroll(){
    const target=fastScrollTarget(),m=fastScrollMetrics(target);
    const reading=target===readerScroll;
    fastScroll.classList.toggle('reading-scroll-tools',reading);
    fastScroll.classList.toggle('notebook-scroll-tools',target?.dataset.pane==='notebook');
    fastScroll.classList.toggle('scroll-inactive',!m);
    if(!m){fastScroll.classList.remove('is-visible');return;}
    const trackH=reading?0:fastScrollTrack.clientHeight;
    if(trackH>0){
      const thumbH=Math.max(44,Math.min(trackH*0.5,Math.round(trackH*(m.viewH/m.scrollH))));
      const top=Math.round(m.ratio*Math.max(0,trackH-thumbH));
      fastScrollThumb.style.height=thumbH+'px';
      fastScrollThumb.style.transform='translateY('+top+'px)';
    }
    $('#fastScrollTop').disabled=m.y<=2;
    $('#fastScrollBottom').disabled=m.y>=m.maxY-2;
  }
  function showFastScroll(event){
    if(event?.type==='scroll'&&!fastScrollDragging){
      if(event.target!==readerScroll&&event.target?.dataset?.pane!=='notebook')return;
      clearTimeout(fastScrollHideTimer);
      if(fastScroll.classList.contains('is-visible'))fastScroll.classList.remove('is-visible');
      // The handle is hidden during movement; measure its thumb only when it returns.
      fastScrollHideTimer=setTimeout(()=>showFastScroll(),160);
      return;
    }
    clearTimeout(fastScrollHideTimer);
    if(!fastScrollDragging&&(touchActive||nativeScrollTouch)){
      fastScrollHideTimer=setTimeout(()=>showFastScroll(),160);
      return;
    }
    syncFastScroll();
    if(fastScroll.classList.contains('scroll-inactive'))return;
    fastScroll.classList.add('is-visible');
    if(!fastScrollDragging){
      fastScrollHideTimer=setTimeout(()=>{if(!fastScrollDragging)fastScroll.classList.remove('is-visible');},1200);
    }
  }
  function scrubFastScroll(clientY){
    const m=fastScrollMetrics(fastScrollTarget());
    if(!m)return;
    const rect=fastScrollTrack.getBoundingClientRect();
    const thumbH=fastScrollThumb.offsetHeight||44;
    const span=Math.max(1,rect.height-thumbH);
    const ratio=Math.max(0,Math.min(1,(clientY-rect.top-thumbH/2)/span));
    expectUserScroll();
    const nextY=Math.round(ratio*m.maxY);
    m.el.scrollTop=nextY;
    showFastScroll();
  }
  document.addEventListener('scroll',showFastScroll,{capture:true,passive:true});
  document.addEventListener('reader-route-ready',()=>{clearTimeout(fastScrollHideTimer);fastScroll.classList.remove('is-visible');requestAnimationFrame(syncFastScroll);});
  fastScrollTrack.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.pointerType!=='touch')return;
    fastScrollDragging=true;clearTimeout(fastScrollHideTimer);
    fastScrollTrack.setPointerCapture?.(e.pointerId);
    e.preventDefault();scrubFastScroll(e.clientY);
  });
  fastScrollTrack.addEventListener('pointermove',e=>{
    if(!fastScrollDragging)return;
    e.preventDefault();scrubFastScroll(e.clientY);
  });
  const endFastScrollDrag=()=>{
    if(!fastScrollDragging)return;
    fastScrollDragging=false;
    fastScrollHideTimer=setTimeout(()=>fastScroll.classList.remove('is-visible'),1200);
  };
  fastScrollTrack.addEventListener('pointerup',endFastScrollDrag);
  fastScrollTrack.addEventListener('pointercancel',endFastScrollDrag);
  fastScrollTrack.addEventListener('touchstart',e=>{
    if(e.touches.length!==1)return;
    fastScrollDragging=true;clearTimeout(fastScrollHideTimer);
    if(e.cancelable)e.preventDefault();
    scrubFastScroll(e.touches[0].clientY);
  },{passive:false});
  fastScrollTrack.addEventListener('touchmove',e=>{
    if(!fastScrollDragging||!e.touches.length)return;
    if(e.cancelable)e.preventDefault();
    scrubFastScroll(e.touches[0].clientY);
  },{passive:false});
  fastScrollTrack.addEventListener('touchend',endFastScrollDrag,{passive:true});
  fastScrollTrack.addEventListener('touchcancel',endFastScrollDrag,{passive:true});
  $('#fastScrollTop').onclick=()=>{
    const m=fastScrollMetrics(fastScrollTarget());if(!m)return;
    expectUserScroll();m.el.scrollTop=0;
    setHeaderHidden(false);showFastScroll();
  };
  $('#fastScrollBottom').onclick=()=>{
    const m=fastScrollMetrics(fastScrollTarget());if(!m)return;
    expectUserScroll();m.el.scrollTop=m.maxY;
    showFastScroll();
  };
}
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
  function blocked(){
    return refreshing || readerInputState.stroke?.selecting || window.browserSelectsReaderText?.() ||
      !window.getSelection()?.isCollapsed || !!document.querySelector(
        'dialog[open]:not(#panel),[popover]:popover-open,#highlightEditor:not([hidden]),.note-sheet-open,'+
        '#mcqViewport:is([data-timed-exam],[data-timed-paper]):not([hidden]),body.marking');
  }
  // The screen's own scroller: the nearest ancestor that scrolls vertically, then the page itself.
  function atTop(target){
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
    refreshing=true;
    indicator.textContent='Refreshing…';
    indicator.hidden=false;
    try{
      // The Update button's save path: notes, the open question and its answer state, the place and snapshots.
      await window.HazzardPrepareUpdate?.();
    }catch(error){
      refreshing=false;
      indicator.textContent='Not refreshed · '+HazzardHealth.plain(error,'Your changes could not be saved.');
      setTimeout(()=>{if(!refreshing&&!indicator.hidden)indicator.hidden=true;},4000);
      return;
    }
    location.reload();
  }
  // The reader can close a mark editor on pointerdown, before touchstart.
  addEventListener('pointerdown',event=>{
    if(event.pointerType==='touch'&&event.isPrimary)blockedAtContact=blocked();
  },true);
  addEventListener('touchstart',event=>{
    reset();swallowClick=false;
    const target=event.target;
    if(event.touches.length!==1||blockedAtContact||blocked()||!target.closest?.('main,#panel')||
       target.closest('input,textarea,select,table,.table-wrap,.rehab-table,.mcq-lab-scroll,#appTabs')||!atTop(target))return;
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
// Horizontal swipe left/right on a chapter page to switch between Read, Study and Questions.
{
  let tabSwipe=null;
  document.addEventListener('touchstart',e=>{
    tabSwipe=null;
    if(e.touches.length!==1||currentView!=='reader'||!readingPage||panel.open||$('#statsViewport')||document.querySelector('dialog[open],#mcqViewport[data-timed-exam]:not([hidden])')||!findBar.hidden||!examBar.hidden||!markBar.hidden)return;
    if(readerInputState.stroke?.selecting||document.body.classList.contains('marking')||window.browserSelectsReaderText?.())return;
    const sel=window.getSelection();
    if(sel&&!sel.isCollapsed&&sel.toString().trim())return;
    const t=e.touches[0],vw=window.visualViewport?.width||window.innerWidth;
    if(t.clientX<28||t.clientX>vw-28)return;
    const target=e.target;
    if(!target?.closest?.('#readerViewport')||target.closest('.table-wrap,table,.rehab-table,.mcq-lab-scroll,#imageZoom,input,select,textarea,dialog,#chapterHeader,#bottomSlot,#markBar,#highlightEditor,#fastScroll'))return;
    for(let n=target;n&&n!==readerScroll&&n!==document.body;n=n.parentElement){
      if(n.scrollWidth>n.clientWidth+4&&getComputedStyle(n).overflowX!=='visible')return;
    }
    tabSwipe={x:t.clientX,y:t.clientY,at:performance.now(),aborted:false};
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!tabSwipe)return;
    if(e.touches.length!==1||readerInputState.stroke?.selecting){tabSwipe=null;return;}
    const t=e.touches[0],dx=t.clientX-tabSwipe.x,dy=t.clientY-tabSwipe.y;
    if(Math.abs(dy)>24&&Math.abs(dy)>Math.abs(dx))tabSwipe.aborted=true;
  },{passive:true});
  document.addEventListener('touchend',e=>{
    const s=tabSwipe;tabSwipe=null;
    if(!s||s.aborted||readerInputState.stroke?.selecting)return;
    const sel=window.getSelection();
    if(sel&&!sel.isCollapsed&&sel.toString().trim())return;
    const t=e.changedTouches?.[0];if(!t)return;
    const dx=t.clientX-s.x,dy=t.clientY-s.y,dt=performance.now()-s.at;
    if(dt>650||Math.abs(dx)<60||Math.abs(dx)<=Math.abs(dy)*1.7||Math.abs(dy)>=52)return;
    const tabs=[...chapterHeader.querySelectorAll('.chapter-switch :is(a,button)')];
    const idx=tabs.findIndex(b=>b.hasAttribute('aria-current'));
    if(idx<0)return;
    const next=tabs[dx<0?idx+1:idx-1];
    if(next)next.click();
  },{passive:true});
  document.addEventListener('touchcancel',()=>{tabSwipe=null;},{passive:true});
}
readerScroll.addEventListener('scroll',()=>{
  if(mcq?.active||loadingRoute||copy._mounting||currentMode==='questions'||!placeCapablePage())return;
  const now=performance.now();
  if(now<scrollIntentUntil||(now>=landingUntil&&Math.abs(readerScroll.scrollTop-landedScrollTop)>2))userScrolled=true;
  const y=Math.max(0,readerScroll.scrollTop);
  if(!copy.dataset.notLoaded&&currentView==='reader'&&!panel.open&&!zoom.open&&!HazzardRevisionFocus.on())readingPeak.y=Math.max(readingPeak.y||0,y);
   queuePlaceSave(350);
},{passive:true});
readerScroll.addEventListener('click',event=>{
  if(event.defaultPrevented||!event.isTrusted)return;
  const summary=event.target.closest?.('summary'),fold=summary?.parentElement;
  if(!fold?.matches('details')||!copy.contains(fold))return;
  if(event.target.closest('a,button,input,select,textarea,label'))return;
  const check=isStudyCheck(fold);
  if(!check&&(copy.dataset.summaryMode!=='quick'||!isRevisionFold(fold)))return;
  const key=disclosureKeyMap(copy).get(fold);
  if(!key)return;
  if(check){
    const screen=studyCheckScreen(copy),day=HazzardReview.day(),state=HazzardScreenResume.get(screen);
    HazzardScreenResume.set(screen,{day,choices:{...(state?.day===day?state.choices:{}),[key]:!fold.open}});
  }else{
    const screen='revision:'+copy.dataset.chapterId;
    HazzardScreenResume.set(screen,{...HazzardScreenResume.get(screen),[key]:!fold.open});
  }
});
readerScroll.addEventListener('toggle',event=>{
  if(event.target?.tagName!=='DETAILS'||!copy.contains(event.target))return;
  if(restoredFolds.has(event.target)){
    const value=restoredFolds.get(event.target);restoredFolds.delete(event.target);
    if(value===event.target.open)return;
  }
  if(isRevisionFold(event.target)||isStudyCheck(event.target))return;
  if(loadingRoute||restoringDisclosures||copy._mounting||mcq?.active||currentMode==='questions'||!placeCapablePage()||panel.open||zoom.open)return;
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
document.addEventListener('visibilitychange',()=>{if(document.hidden){rememberPlace();rememberCramPlace();}else resyncHighlights()});
function bookmarkAtPlace(p){return readJSON(BOOKMARK_KEY,[]).find(b=>b.kind!=='table'&&b.chapter===p.chapter&&(p.unit?b.unit===p.unit:Math.abs(b.ratio-p.ratio)<0.001))}
function bookmarkContext(){
  if(!$('#reader').hidden&&readingPage&&!copy.dataset.notLoaded)return currentPlace();
  if(liveNotebookPlace&&liveNotebookPlace.chapter===cid&&readingPage)return liveNotebookPlace;
  return readJSON(PLACE_KEY,{}).last||null;
}
function syncBookmark(){
  const p=bookmarkContext(),button=$('#bookmark');button.hidden=!p;if(!p)return;
  const saved=!!bookmarkAtPlace(p);button.textContent=saved?'Remove bookmark':'Bookmark last reading spot';button.setAttribute('aria-pressed',String(saved));
}
function savePlaceNow(){
  const p=bookmarkContext();if(!p)return;
  const existing=bookmarkAtPlace(p),list=readJSON(BOOKMARK_KEY,[]);
  const next=existing?list.filter(b=>HazzardStorage.removals.bookmarkSignature(b)!==HazzardStorage.removals.bookmarkSignature(existing)):[p,...list];
  if(writeJSON(BOOKMARK_KEY,next)){showSaved(existing?'✓ Removed':'✓ Saved');refreshSavedPlaces()}
  else flash('This bookmark change could not be saved. Storage may be full or unavailable.',6000);
}
$('#bookmark').onclick=()=>{savePlaceNow();};
// Refresh open saved places after another tab or a restored page changes storage.
function refreshSavedPlaces(){if(panel.open&&panel.dataset.currentPane==='notebook')notebook?.renderNotebook();syncBookmark();refreshResume()}
addEventListener('storage',e=>{if(e.key===BOOKMARK_KEY||e.key===null){refreshSavedPlaces();paintTableBookmarks();}});
addEventListener('pageshow',e=>{if(e.persisted)refreshSavedPlaces()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSavedPlaces()});
// Home follows the last chapter actually read, across chapters.
// The Next questions set (or a Bonus set from before it) still open across day changes; peek returns it without opening it.
function resumeTodayBonus(peek=false){
  const visit=tabVisits.bonus,batch=visit?.state?.bonusBatch;
  const open=batch&&!batch.overdue&&(batch.next||batch.day===HazzardReview.day())&&batch.ids.some(id=>!batch.answers[id]?.checked);
  return peek?(open?batch:null):open&&openTabVisit(visit);
}
const TODAY_LINE_KEY='hazzard-today-line-v1';
let cacheTodayLine=false;
// A restored backup changes the count: the old line is not shown again.
addEventListener('hazzard-notebook-restored',()=>{cacheTodayLine=true;try{localStorage.removeItem(TODAY_LINE_KEY);}catch{}});
function paintTodayProgress(daily){
   const left=daily?.left??null;
   const done=left===0;
   const firstTries=HazzardMCQ.dailyScore(daily);
   const label=left===null?'Questions could not load':done&&daily.total?'Done'+(firstTries?' · '+firstTries:''):left+' of '+daily.total+' left';
  const overdue=window.HazzardMCQ?.overdueLine?.(daily?.overdue||0)||'';
  // Update and offline reload are reads. Only a study action changes the cold-start hint.
  if(daily&&cacheTodayLine){
    cacheTodayLine=false;
    const line=JSON.stringify({day:HazzardReview.day(),label,done});
    if(localStorage.getItem(TODAY_LINE_KEY)!==line)try{localStorage.setItem(TODAY_LINE_KEY,line);}catch{}
  }
  const link=$('.practice-today [data-review-link]');
  if(link){
    const count=link.querySelector('[data-practice-due]');
    const text=left>0?label+' · Stop anytime':label;
    if(count.textContent!==text)count.textContent=text;
    link.classList.toggle('nothing-due',done);
    // Under the Practice Today card: "Overdue reviews · N" with Clear them, gone when nothing is overdue.
    const line=link.nextElementSibling?.matches('[data-today-overdue]')?link.nextElementSibling:null;
    if(line&&line.dataset.todayOverdue!==String(daily?.overdue||0))line.remove();
    if(overdue&&!link.nextElementSibling?.matches('[data-today-overdue]'))link.insertAdjacentHTML('afterend',overdue);
  }

}
addEventListener('hazzard-today-progress',event=>paintTodayProgress(event.detail));
let todayProgressLoad;
let reviewRefreshTimer=0;
function scheduleReviewRefresh(){
  clearTimeout(reviewRefreshTimer);
  reviewRefreshTimer=setTimeout(()=>window.requestIdleCallback?requestIdleCallback(refreshReview,{timeout:400}):refreshReview(),0);
}
function refreshReview(){
  try{
    if(HazzardMCQ.publishTodayProgress())return;
    if(!cacheTodayLine&&$('#desk').hidden&&(!panel.open||panel.dataset.currentPane!=='practice'))return;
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
  if($('#desk').hidden)return;
  const readingPlace=readJSON(PLACE_KEY,{}),last=readingPlace.last;
  const chapterExists=id=>readingChapterId(id)&&(!manifestLoaded||manifestChapters.some(c=>String(c.number)===id));
  const places=Object.values(readingPlace.chapters||{}).filter(p=>p?.chapter&&chapterExists(String(p.chapter))).sort((a,b)=>(b.at||0)-(a.at||0));
  const progress=Object.entries(readJSON(READING_KEY,{}).chapters||{}).find(([id,p])=>chapterExists(id)&&(p?.read||p?.ratio>0));
  const saved=last&&chapterExists(last.chapter)?last:places[0]||(progress?{chapter:progress[0]}:null);
  const base=saved?baseChapterId(saved.chapter):chapterExists(lastChapterContext)?baseChapterId(lastChapterContext):null;
  const homeChapterTitle=(chapter,key,fallback)=>harrisonLesson(chapter)?notebookTitle(chapter):
    key==='law'?'Israeli law':manifestChapters.find(c=>String(c.number)===key)?.title||fallback||chapterLabel(key);
  const resume=$('#resume'),card=$('.dashboard-resume');card.hidden=!saved;
  if(saved){
    resume.href='?chapter='+encodeURIComponent(saved.chapter)+'&resume=1';
    const title=homeChapterTitle(saved.chapter,base,saved.title);
    const mode=base==='articles'||harrisonLesson(saved.chapter)?'Summary':String(saved.chapter)===base?'Book':
      HazzardRevisionFocus.requested(new URL(resume.href),saved.chapter)?'Revision':'Summary';
    const label=card.querySelector('.eyebrow');label.hidden=!/^\d+$/.test(base);
    label.textContent=label.hidden?'':'Chapter '+base+' · '+mode;
    $('#resumeTitle').textContent=title;$('#resumeTitle').hidden=false;
     resume.querySelector('.resume-actions').innerHTML=HazzardIcon('play')+'<span>Resume</span>';
    resume.ariaDescription=label.hidden?mode:null;
  }
  const shelf=$('#homeRecent'),list=shelf.querySelector('ul'),seen=new Set(saved?[base]:[]),rows=[];
  shelf.querySelector('h2').textContent=saved?'Recently read':'Start with these chapters';
  const suggestions=saved?places:manifestData.order.map(id=>({chapter:String(id)+'s'}));
  for(const {chapter,title} of suggestions){
    if(!chapterExists(chapter))continue;
    const key=baseChapterId(String(chapter));if(seen.has(key))continue;seen.add(key);
    const li=document.createElement('li'),a=document.createElement('a');
    a.href='?chapter='+encodeURIComponent(chapter)+(saved?'&resume=1':'&focus=full');
    a.textContent=homeChapterTitle(chapter,key,title);
    li.append(a);rows.push(li);if(rows.length===3)break;
  }
  list.replaceChildren(...rows);shelf.hidden=!rows.length;
  HazzardStudyHome.refresh().then(rememberAfterRender);
}
const homeStores=new Set([PLACE_KEY,BOOKMARK_KEY,READING_KEY,HazzardMCQ.KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.LOG_KEY,HazzardMCQ.SETTINGS_KEY,HazzardReview.KEY,HazzardPlan.KEY]);
addEventListener('storage',event=>{if(event.key===null||homeStores.has(event.key))refreshResume()});
for(const name of ['hazzard-review-day','hazzard-review-change','hazzard-practice-settings-change','hazzard-plan-change','focus'])addEventListener(name,refreshResume);
const LAST_BACKUP_KEY='hazzard-last-backup-v1';
const BACKUP_SENT_KEY='hazzard-backup-sent-v1';
const REMIND_KEY='hazzard-backup-reminder-v1', WEEK=7*86400000;
// The last backup, read once for the Backup card: the more recent of the last sent backup
// and the last saved file, with its kind. Display only: the weekly reminder still counts from the sent date.
function lastBackup(){
  const exported=Number(localStorage.getItem(LAST_BACKUP_KEY))||0,receipt=JSON.parse(localStorage.getItem(BACKUP_SENT_KEY));
  const sent=Number(receipt?.at)||0,at=Math.max(sent,exported);
  return {sent,at,kind:!at?null:sent>=exported?'sent':'file',receipt};
}
function refreshBackupStatus(){
  const label=$('#backupHeading span');
  try{
    const {at}=lastBackup(),now=Date.now(),deferred=Number(localStorage.getItem(REMIND_KEY))||0;
    const grades=Object.values(readJSON(HazzardMCQ.KEY,{}).answers||{});
    const due=grades.length>=20&&grades.some(a=>a.at>0&&now-a.at>=WEEK)&&now-Math.max(at,deferred)>=WEEK;
    label.textContent=due?'Back up your progress':'Backup';
  }catch{label.textContent='Check backup';}
}
refreshBackupStatus();
addEventListener('pageshow',refreshBackupStatus);
$('#homeGuide').addEventListener('click',()=>{guideOpened=true;saveDisplay();});
addEventListener('storage',refreshBackupStatus);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshBackupStatus()});
function refreshMissedCount(){const n=$('#missedCount');if(n)n.textContent='';}
// ---------- practice ----------

{try{const st=HazzardMCQ.readPaper();if(st?.paper){$('#mockResume').hidden=false;$('#mockResume').textContent='Resume current paper ('+st.paper.ids.length+' questions)'}}catch{}}
refreshLibraryMarks();refreshMissedCount();
addEventListener('pageshow',event=>{if(event.persisted){refreshLibraryMarks();refreshMissedCount()}});
addEventListener('storage',event=>{if(event.key===READING_KEY||event.key===null)refreshReadState(cid);if([READING_KEY,DRILL_KEY,MOCK_KEY,MISSED_KEY].includes(event.key)){refreshLibraryMarks();refreshMissedCount()}});
function chapterNavigation(){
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
syncTabs();
// Notebook backups still round-trip legacy opaque values. No timer runs or creates a store.
const removals=HazzardStorage.removals;
const deviceFileKeys=new Set(['hazzard-cloud-state-v1','hazzard-debug-log-v1','hazzard-whats-new-seen-v1',LAST_BACKUP_KEY,HazzardMCQ.MIGRATION_KEY]);
const isNotebookKey=key=>HazzardStorage.owns(key)&&!deviceFileKeys.has(key);
const isRecord=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const stringList=value=>Array.isArray(value)&&value.every(x=>typeof x==='string');
const validateNotebookValue=HazzardStorage.validate;
function notebookValue(key,raw){
  if(key===CHAPTER_SORT_KEY)return raw;
  const value=JSON.parse(raw);
  return key===PLACE_KEY?HazzardStorage.normalizePlaces(value):value;
}
function mergeProgress(current,incoming){
  return {...incoming,...current,grades:{...incoming.grades,...current.grades},revealed:[...new Set([...(current.revealed||[]),...(incoming.revealed||[])])]};
}
function mergeNotebookValue(key,current,incoming){
  if(key===HazzardFlashcardStore.KEY)return HazzardFlashcardStore.merge(current,incoming);
  if(key===HazzardPlan.KEY)return current===null?incoming:HazzardPlan.merge(current,incoming);
  if(key===HazzardAnswerHighlights.KEY)return HazzardAnswerHighlights.merge(current,incoming);
  if(key===removals.key)return removals.merge(current,incoming);
  if(key===HazzardExamAttempts.KEY)return HazzardExamAttempts.merge(current,incoming);
  if(key===HazzardMCQ.SETTINGS_KEY)return HazzardMCQ.mergeSettings(current,incoming);
  if(current===null)return incoming;
  if(key===HazzardMCQ.KEY)return HazzardMCQ.mergeStore(current,incoming);
  if(key===HazzardMCQ.PAPER_KEY)return HazzardMCQ.mergePaper(current,incoming);
  if(key===HazzardMCQ.LOG_KEY)return HazzardMCQ.mergeLog(current,incoming);
  if(key===HazzardMCQ.BAD_KEY)return HazzardMCQ.mergeBad(current,incoming);
  if(key===HazzardMCQ.SAVED_KEY)return HazzardMCQ.mergeSaved(current,incoming);
  if(key===HazzardMCQ.FLAGS_KEY)return HazzardMCQ.mergeFlags(current,incoming);
  if(key===HazzardMCQ.GENERATED_FLAGS_KEY){
    const merged=[...current];for(const flag of incoming)if(!merged.some(saved=>saved.id===flag.id&&saved.at===flag.at))merged.push(flag);return merged;
  }
  if(key===HazzardMCQ.SYSTEM_KEY)return HazzardMCQ.mergeSystem(current,incoming);
  if(key===HazzardReview.KEY)return HazzardReview.merge(current,incoming);
  if(key===HazzardMCQ.VIEW_KEY)return HazzardMCQ.mergeView(current,incoming);
  if(key.startsWith('stage-a-highlights-v1:')){
    const merged={...incoming,...current,marks:{...current.marks}};
    // Keep optional fields absent in notebooks that have never used them.
    if(current.ranges||incoming.ranges)merged.ranges={...current.ranges};
    if(current.history||incoming.history)merged.history=[...(current.history||[])];
    const keepHistory=m=>{
      if(merged.marks[m.id]?.text===m.text)return;
      const history=merged.history??=[],i=history.findIndex(x=>x.id===m.id&&x.text===m.text);
      if(i<0)history.push(m);else if(removals.addTime(m)>removals.addTime(history[i]))history[i]=m;
    };
    for(const [id,mark] of Object.entries(incoming.marks)){
      if(!Object.hasOwn(merged.marks,id))merged.marks[id]=mark;
      else{const old=merged.marks[id];if(removals.addTime(mark)>removals.addTime(old)){merged.marks[id]=mark;if(old.text!==mark.text)keepHistory({id,...old});}else if(old.text!==mark.text)keepHistory({id,...mark});}
    }
    for(const mark of incoming.history||[])keepHistory(mark);
    for(const [id,mark] of Object.entries(incoming.ranges||{})){
      const same=Object.keys(merged.ranges).find(key=>removals.rangeSignature(merged.ranges[key])===removals.rangeSignature(mark));if(same!==undefined){if(removals.addTime(mark)>removals.addTime(merged.ranges[same]))merged.ranges[same]=mark;continue;}
      let target=id,n=1;while(Object.hasOwn(merged.ranges,target))target=id+'-restored-'+n++;
      merged.ranges[target]=mark;
    }
    // Numbers belong to their records, including when offline devices used the same number.
    return merged;
  }
  if(key===PLACE_KEY)return HazzardStorage.mergePlaces(current,incoming);
  if(key===BOOKMARK_KEY){
    const merged=[...current],same=(a,b)=>a.kind==='table'||b.kind==='table'
      ? removals.bookmarkSignature(a)===removals.bookmarkSignature(b)
      : a.chapter===b.chapter&&a.unit===b.unit&&a.snippet===b.snippet&&a.ratio===b.ratio;
    for(const bookmark of incoming){const index=merged.findIndex(b=>same(b,bookmark));if(index<0)merged.push(bookmark);else if(bookmark.at>merged[index].at)merged[index]=bookmark;}
    return merged;
  }
  if(key===DRILL_KEY){
    const chapters={...current.chapters};for(const [id,progress] of Object.entries(incoming.chapters||{}))chapters[id]=Object.hasOwn(chapters,id)?mergeProgress(chapters[id],progress):progress;
    return {...incoming,...current,chapters};
  }
  if(key===READING_KEY){
    const chapters={...current.chapters};
    for(const [id,p] of Object.entries(incoming.chapters)){
      const old=chapters[id];if(!old){chapters[id]=p;continue;}
      const at=Math.max(p.readAt||0,old.readAt||0);
      let read=old.read||p.read;
      if(at)read=p.readAt===old.readAt?old.read&&p.read:(p.readAt||0)>(old.readAt||0)?p.read:old.read;
      chapters[id]={...old,ratio:Math.max(p.ratio,old.ratio),read,...(at?{readAt:at}:{})};
    }
    return {chapters};
  }
  if(key===MISSED_KEY){const questions={...incoming.questions};for(const [id,p] of Object.entries(current.questions))if(!questions[id]||p.at>=questions[id].at)questions[id]=p;return {questions}}
  if(key===MOCK_KEY)return {...mergeProgress(current,incoming),ids:[...new Set([...current.ids,...incoming.ids])]};
  return current; // Preserve a historical backup value when both copies exist.
}
const backupPopovers=typeof HTMLElement.prototype.showPopover==='function'&&typeof HTMLElement.prototype.hidePopover==='function';
const dropHint=$('#backupDropHint'),backupNotice=$('#backupNotice');
if(backupPopovers){for(const el of [dropHint,backupNotice]){el.setAttribute('popover','manual');el.hidden=false}}
function hideBackupNotice(){if(backupPopovers)backupNotice.hidePopover();else backupNotice.hidden=true}
let backupNoticeTimer;
function notebookStatus(message){
  const node=$('#backupStatus'),notice=$('#backupNotice');
  node.textContent=message;node.hidden=false;
  clearTimeout(backupNoticeTimer);hideBackupNotice();
  const rect=node.getBoundingClientRect(),x=rect.left+rect.width/2,y=rect.top+rect.height/2;
  if(!node.contains(document.elementFromPoint(x,y))){
    notice.textContent=message;
    if(backupPopovers)notice.showPopover();
    else{(document.querySelector('dialog:modal')||document.body).append(notice);notice.hidden=false}
    backupNoticeTimer=setTimeout(hideBackupNotice,8000);
  }
  viewport();
}

let backupLoaded;
function loadBackup(){
  return backupLoaded ||= scripts(['reader-backup','chapter-content','exam-evidence','question-data','flashcard-reading']).then(()=>HazzardCreateBackup({
    $, PLACE_KEY, BOOKMARK_KEY, READING_KEY, CHAPTER_SORT_KEY, panel, settingsParts, applyDisplay, readDisplay, applyNoteDraft, flushPendingNote, refreshLibraryMarks, refreshResume, LAST_BACKUP_KEY, BACKUP_SENT_KEY, lastBackup, refreshBackupStatus, refreshMissedCount, removals, deviceFileKeys, isNotebookKey, isRecord, validateNotebookValue, notebookValue, mergeNotebookValue, notebookStatus,
    get mcq(){return mcq;},
    get size(){return size;},
    get notebook(){return notebook;},
    get noteDrafts(){return noteDrafts;}
  })).catch(error=>{backupLoaded=null;throw error;});
}
$('#notebookBackupFile').onchange=event=>loadBackup().then(backup=>backup.restoreFile(event))
  .catch(error=>notebookStatus(HazzardHealth.plain(error,'Backup tools could not load. Try again.')));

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
  if($('#restoreNotebook').disabled){notebookStatus('A restore is already in progress. Drop the file again when it finishes.');return}
  const transfer=new DataTransfer();transfer.items.add(file);
  loadBackup().then(()=>{
    if($('#restoreNotebook').disabled){notebookStatus('A restore is already in progress. Drop the file again when it finishes.');return;}
    const picker=$('#notebookBackupFile');picker.files=transfer.files;
    picker.dispatchEvent(new Event('change',{bubbles:true}));
  }).catch(error=>notebookStatus(HazzardHealth.plain(error,'Backup tools could not load. Try again.')));
});

let chapterReader;
function loadChapter(){
  return chapterReader || HazzardLoadScript('js/reader-chapter.js').then(()=>chapterReader ||= HazzardCreateChapter({
    bookContextScore, bookTextIndex, flash, installTableViewer, landOnMatch, macroYield, readHighlights, resolveRangeInIndex, restoreChapterHighlights, resyncHighlights, textIndex, updateStorageNotice, wrapIndexRange,
    get cid(){return cid;},
    get copy(){return copy;},
    get highlightHistory(){return highlightHistory;},
    get rangeMarks(){return rangeMarks;},
    get unitMap(){return unitMap;},
    get unplacedRanges(){return unplacedRanges;}
  }));
}

 async function landAtRoute(url,state,back,snap=null,reload=false){
  const h=decodeURIComponent(url.hash.slice(1));let done=url.searchParams.get('chapterTop')==='1';
   if(cid==='drugs'&&(url.searchParams.get('drug')||url.searchParams.get('drugSearch')))done=true;
   if(copy.hasAttribute('data-citation-lesson'))done=true;
  const savedReaderY=Number.isFinite(snap?.readerY)&&snap?.cid===cid?snap.readerY:(Number.isFinite(state?.hazzardReaderY)?state.hazzardReaderY:null);
   const reloadReading=reload&&readingPage&&snap?.cid===cid&&snap.url===url.href&&snap.view==='reader'&&!snap.pane&&!snap.mcq;
   if(savedReaderY!==null&&(reloadReading||back&&(snap?.cid===cid||!state?.examReturn&&(!h||savedReaderY>0)))){
    const savedPlace=readJSON(PLACE_KEY,{}).chapters?.[cid];
    const backOpen=Array.isArray(snap?.openDetails)?snap.openDetails:(savedPlace?.open||null);
    const backClosed=Array.isArray(snap?.closedDetails)?snap.closedDetails:(savedPlace?.closed||null);
    if(cid==='drugs'){await HazzardLoadScript('js/drug-index.js');await HazzardDrugs.restorePlace(copy,backOpen||[]);}
    else if(backOpen||backClosed)restoreOpenDisclosures(copy,backOpen,backClosed);
    else restoreStudyChecks(copy);
    if(savedReaderY>0&&typeof snap?.topBarHidden==='boolean')setHeaderHidden(snap.topBarHidden);
     if(readingPage&&snap?.width!==readerScroll.clientWidth&&restoreReadingReturn(snap?.readingAnchor||state?.hazzardReadingAnchor))return;
     scrollReadingTo(savedReaderY);window.HazzardDebug?.expectScroll(readerScroll,savedReaderY,'back');markReadingLanding();return;
  }
  copy.querySelectorAll('[data-exam-destination]').forEach(n=>delete n.dataset.examDestination);
  if(done&&cid!=='drugs'){scrollReadingTo(0);landedScrollTop=0;}
  if(h.startsWith('search-')){done=await revealSearch(h.slice(7),url)}
  else if(h.startsWith('table-at-')){
    const table=tableById(copy,h.slice(9));
    if(table){
      if(HazzardRevisionFocus.hides(table))HazzardRevisionFocus.sync(!!table.closest('[data-reading-quick-only]'));
      await landOnMatch(tableOpener(table));done=true;
    }else flash('This saved table is no longer available here.');
  }
  else if(h.startsWith('saved-context-')){
    // A link to nearby words never pretends they are the original highlight.
    const id=h.slice('saved-context-'.length),saved=readHighlights();
    const mark=saved.ranges?.[id]||saved.marks?.[id];
    const index=bookTextIndex(),hit=mark&&nearestSavedPassage(mark,index);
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
        if(!rawParts.length&&cardId.startsWith('hl:')&&chapterReader.revealKeptPassage(card))return;
        const pg=!cid.endsWith('s')&&card?.page?document.getElementById('p'+card.page):null;
        if(rawParts.length&&pg){
          const unitBlock=rawParts[0].closest('p,li,td,th');
          const sameBlockAsPage=!!(unitBlock&&unitBlock===pg.closest('p,li,td,th'));
          const markers=[...copy.querySelectorAll('.pg[data-page]')].filter(m=>m.compareDocumentPosition(rawParts[0])&Node.DOCUMENT_POSITION_FOLLOWING);
          const unitPage=Number(markers.at(-1)?.dataset.page||0);
          if(sameBlockAsPage||unitPage===Number(card.page)){setTimeout(()=>{if(location.href===url.href)showNotebookArrival(rawParts);},60);return;}
        }else if(rawParts.length&&!pg){
          setTimeout(()=>{if(location.href===url.href)showNotebookArrival(rawParts);},60);return;
        }
        if(pg){setTimeout(()=>{if(location.href===url.href)landOnMatch(pg);},60);return;}
        const label=cid.endsWith('s')&&card?.studyReference?.label;
        if(label){
          const block=searchBlocks(copy).find(n=>searchText(n).toLowerCase().includes(label.toLowerCase()));
          if(block){setTimeout(()=>{if(location.href===url.href)landOnMatch(block);},60);return;}
        }
        if(rawParts.length)setTimeout(()=>{if(location.href===url.href)showNotebookArrival(rawParts);},60);
      }).catch(()=>{if(rawParts.length&&location.href===url.href)setTimeout(()=>showNotebookArrival(rawParts),60);});
    }
  }
  else if(h.startsWith('bm-')){const bm=readJSON(BOOKMARK_KEY,[]).find(b=>b.kind!=='table'&&String(b.at)===h.slice(3));if(bm){setTimeout(()=>{if(location.href===url.href)openNotebookBookmark(bm);},60);done=true}}
  else if(h==='study-target'||url.searchParams.has('studyQ')||url.searchParams.has('studyP')){
    const studyQ=url.searchParams.get('studyQ')||'',studyP=Number(url.searchParams.get('studyP')||0);
    const target=HazzardStudyPage.findStudyTarget?.(copy,studyQ,studyP);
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
          landedScrollTop=readerScroll.scrollTop;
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
    const p=copy.dataset.summaryMode&&savedPlaceMode(saved)!==copy.dataset.summaryMode?null:saved;
    if(cid==='drugs'){
      await HazzardLoadScript('js/drug-index.js');
      if(p){
        await HazzardDrugs.restorePlace(copy,p.open||[]);
        if(p.ratio>0){goToPlace(p,true);showResumeNotice();}
        else{scrollReadingTo(0);landedScrollTop=0;}
      }else{scrollReadingTo(0);landedScrollTop=0;}
    }else if(p){
      restoreOpenDisclosures(copy,p.open||[],p.closed||[]);
      if(p.ratio>0||p.snippet){await goToPlace(p,true);if(readerScroll.scrollTop>0)showResumeNotice();}
      else{scrollReadingTo(0);landedScrollTop=0;}
    }else{
      scrollReadingTo(0);landedScrollTop=0;
    }
  }
}

function setQuestionHeader(name,searchable){
  if(statisticsTitle||currentView!=='reader'||panel.open)return;
  chapterHeader.dataset.questionSearch=searchable?'available':'hidden';
  if(searchable)$('#findToggle').title='Find questions';
  if(!name)return;
  const title=$('#chapterHeaderTitle');
  title.textContent=title.title=name;title.setAttribute('aria-label',name);
  document.title=name+' — Hazzard Reader';
}
function mountQuestionView(chapter,readOnlyChapter=false,resumeView=null){
  const mcqCss=document.querySelector('link[href="css/mcq.css"]');if(mcqCss&&mcqCss.media!=='all')mcqCss.media='all';
  const owner=chapter==='mock'&&new URL(location.href).searchParams.get('simulation')==='1'?HazzardSimulation:HazzardMCQ;
  return owner.mount({chapter,readOnlyChapter,resumeView,viewport:$('#readerViewport'),readerScroll,onHeader:setQuestionHeader,
    resumeTodayBonus,nextChapterQuestions,
    onShow:()=>{scrollIntentUntil=0;closeStatistics();dismissMarkBar();setHeaderHidden(false)},
    onNotes:()=>{delete chapterHeader.dataset.questionSearch;scrollIntentUntil=0;syncMarkingUI();closeStatistics();setHeaderHidden(false);},openImage:openZoom});
}
document.getElementById('openStatistics').onclick=()=>openStatistics();
// Updates use the existing synchronous saves and wait for their snapshot queue.
async function prepareReaderUpdate(){
  flushPendingNote();
  if(mcq?.flushErrorRule?.()===false)throw Error('The question note could not be saved. Back it up in Settings before updating.');
  await window.HazzardFlashcards?.flush();
  mcq?.remember();
  mcq?.save();
  if(noteFailures.size)throw Error('A highlight note could not be saved. Back up the notebook (the file keeps the note), then tap Discard note in Settings and update.');
  if(mcq?.hasUnsaved||highlightSaveFailed||displaySaveFailed)throw Error('Some changes are not saved. Keep this page open and save them before updating.');
  if(!copy.dataset.notLoaded&&rememberPlace()===false)throw Error('Progress could not be saved. Keep this page open and try again.');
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
    refreshMissedCount();refreshLibraryMarks();
  }
  if([PLACE_KEY,BOOKMARK_KEY,READING_KEY,removals.key].includes(key)||key.startsWith('stage-a-highlights-v1:')){
    resyncHighlights();refreshSavedPlaces();refreshLibraryMarks();
    if(key===PLACE_KEY){
      const p=readJSON(PLACE_KEY,{}).chapters?.[cid];
      if(p){if(cid==='drugs')HazzardLoadScript('js/drug-index.js').then(()=>HazzardDrugs.restorePlace(copy,p.open||[])).then(()=>goToPlace(p,true));else{restoreOpenDisclosures(copy,p.open||[],p.closed||[]);goToPlace(p,true);}}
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
    catch(error){flash(error.message||'Could not restore local snapshot. Existing history kept.',6000);}
    finally{setButtonUnavailable(button);}
  }
  else if(button.hasAttribute('data-storage-file'))$('#notebookBackupFile').click();
  else{try{HazzardStorage.startFresh(button.dataset.storageFresh);refreshRecoveredReader(button.dataset.storageFresh);mcq?.sync();}catch{flash('Could not start fresh. Existing history kept.',6000);}}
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
// The one chapter label: "Ch. 53 · Hip Fractures" for Hazzard and "Harrison ch. 23 · Syncope" for Harrison, from the
// chapter id (53, H23s, ima-harrison-22e-ch23) or a stored Harrison title ("Harrison 22e ch. 23 – Syncope").
function notebookTitle(ch,title=''){
  ch=String(ch);
  if(ch==='law')return 'Israeli law';
  if(ch==='articles')return 'Required articles';
  if(ch==='unassigned')return 'Without a chapter';
  const harrison=/^(?:H|ima-harrison-\d+e-ch)(\d+)s?$/i.exec(ch)?.[1];
  const named=/^Harrison\s+(?:\d+e|edition unconfirmed)\s*(?:·\s*)?ch\.?\s*(\d+)\s*(?:[-–—:]\s*(.*))?$/i.exec(String(title||(harrison?orderedChapters.find(c=>String(c.number)==='H'+harrison)?.title:'')||'').trim());
  if(harrison||named)return 'Harrison ch. '+(harrison||named[1])+(named?.[2]?' · '+named[2].trim():'');
  const chapter=orderedChapters.find(c=>String(c.number)===ch);
  return chapter?'Ch. '+ch+' · '+chapter.title:title||ch;
}
window.HazzardChapterLabel=Object.assign(notebookTitle,{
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
  const keys=[...new Set(ids.filter(id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)).map(id=>id.slice(4,6)))];
  if(!keys.length)return new Map();
  const [assignments,...chunks]=await Promise.all([
    readingJSON('data/mcq/reader-chapters.json'),
    ...keys.map(key=>readingJSON('data/mcq/chunks/'+key+'.json'))
  ]);
  const map=new Map();
  for(const rows of chunks)for(const q of rows){
    const assignment=assignments[q.id];
    map.set(q.id,assignment?{...q,chapter:assignment[0],chapterTitle:assignment[1]}:q);
  }
  return map;
}
function scrollFromReadingGutter(event){
  if(event.defaultPrevented||event.ctrlKey||event.shiftKey||readerScroll.hidden||readerScroll.inert||panel.open||zoom.open)return;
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

const articleCache=new Map(),articleInfo=new WeakMap(),bookBuildInfo=new WeakMap(),maxCachedArticles=5;
let mountedId=null,questionRoute='',activeURL='';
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
function collectChapterInfo(){
  const details=chapterInfo().querySelector('.chapter-info-body'),nodes=[];
  chapterReader.foldFrontEditorialNotes(copy,cid);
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
  for(const passage of copy.querySelectorAll('.note > p,.study-inline-body,details.study-current-practice')){
    if(passage.matches('details')&&passage.querySelector('.note > p,.study-inline-body'))continue;
    const run=textRun(passage),text=run.map(n=>n.data).join('');
    const initial=/^\s*Current (?:practice|guidance|clinical distinction)\s*(?:\([^)]*\)\s*[:.]\s+|:\s*[^.]*?\.\s+)([A-Za-z0-9][A-Za-z0-9-]*)\b/.exec(text);
    if(initial&&!passage.querySelector('.practice-sentence-initial')){
      const at=initial[0].length-initial[1].length;styleRange(run,at,at+1,'practice-sentence-initial');
    }
  }
  for(const note of copy.querySelectorAll('.note')){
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
  const provenance=copy.querySelector('.provenance-references');if(provenance)nodes.push(provenance);
  articleInfo.set(copy,nodes);details.replaceChildren(...nodes);
}
function showChapterInfo(){
  const info=chapterInfo(),body=info.querySelector('.chapter-info-body');
  info.querySelector('#chapterInfoHeading').textContent='Printed table notes';info.querySelector('header button')?.setAttribute('aria-label','Close printed table notes');info.querySelector('.provenance-content').hidden=true;
  body.hidden=false;body.replaceChildren(...(articleInfo.get(copy)||[]));
  if(!body.childElementCount||info.open)return;
  const url=new URL(location.href);
  if(url.searchParams.get('info')!=='1'){
    if(currentView==='reader'&&readingPage)history.replaceState({...history.state,hazzardReaderY:readerScroll.scrollTop,hazzardReadingAnchor:readingReturnAnchor()},'');
    url.searchParams.set('info','1');
    if(router.commitUI)router.commitUI(url,{...history.state},false);
    else history.pushState({...history.state},'',url);
  }
  info.showModal();
}
 function bindChapterTools(){
  HazzardEvidence.syncCaseLabels(copy);
  const chapter=orderedChapters.find(c=>String(c.number)===baseChapterId(cid));
  if(readingPage&&chapter)HazzardChapterContent.presentChapter(copy,cid,chapter.title);
   const info=document.getElementById('chapterInfoButton'),nodes=articleInfo.get(copy)||[];
   info.hidden=!nodes.length;info.onclick=showChapterInfo;
   bindChapterSections();
 }
 function bindChapterSections(){
  const list=$('[data-pane="contents"] .rows');list.replaceChildren();
  HazzardSections.mount({copy,scroll:readerScroll,scrollFromReadingGutter,title:()=>chapterTitle,questions:()=>currentMode==='questions',landOnHeading:heading=>{
    revealReading(heading,{block:'nearest',inline:'nearest'});
    const align=()=>{if(heading.isConnected&&!readerScroll.inert)readerScroll.scrollTop+=heading.getBoundingClientRect().top-(readingTopEdge()+8);};
    align();requestAnimationFrame(()=>requestAnimationFrame(align));
  }});
}
function evictCachedArticle(key){
  const old=articleCache.get(key);if(!old)return;
  articleCache.delete(key);
  if(old.copy&&old.copy!==copy){old.copy._cachedInReader=false;old.copy._disposeEvidence?.();}
}
function cacheActiveArticle(){
  if(!readingPage||!mountedId||copy.dataset.notLoaded){
    if(copy){copy._cachedInReader=false;copy._disposeEvidence?.();}
    return;
  }
  copy._cachedInReader=true;
  const prev=articleCache.get(mountedId);
  if(prev&&prev.copy!==copy){prev.copy._cachedInReader=false;prev.copy._disposeEvidence?.();}
  articleCache.delete(mountedId);
  articleCache.set(mountedId,{copy,unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory,retainedMarkIds,provenanceRegistry,examPages,readingPeak,saved:localStorage.getItem(highlightStorageKey)});
  while(articleCache.size>maxCachedArticles)evictCachedArticle(articleCache.keys().next().value);
}
function openingBookTail(article,id){
  if(!/^\d+$/.test(id)||currentMode!=='read'||location.hash||
     [...launchParams.keys()].some(key=>key!=='chapter'&&key!=='chapterTop'))return null;
  const place=readJSON(PLACE_KEY,{}).chapters?.[id];
  if((place?.ratio||place?.open?.length||place?.closed?.length)&&!launchParams.has('chapterTop'))return null;
  const blocks=[...article.children];
  let visible=0;
  const edge=blocks.findIndex(block=>!block.hidden&&++visible===12);
  if(edge<0||blocks.length-edge<20)return null;
  const tail=document.createDocumentFragment();
  while(blocks[edge].nextSibling)tail.append(blocks[edge].nextSibling);
  return tail;
}
async function appendBookTail(article,tail,isCurrent){
  // Paint the opening before connecting the remainder. Keep these same nodes
  // (including their mark IDs and listeners) for Back, Find and deep links.
  await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
  while(tail.firstChild&&isCurrent()){
    const batch=document.createDocumentFragment();
    for(let count=0;tail.firstChild&&count<24;count++){
      batch.append(tail.firstChild);
    }
    article.append(batch);
    if(tail.firstChild)await macroYield();
  }
  if(tail.firstChild)article.append(tail);
}
function disposeQuestions(){
  delete chapterHeader.dataset.questionSearch;
  if(mcq){mcq.dispose?.();mcq=null;}$('#mcqViewport')?.remove();
  $('#readerViewport').classList.remove('has-study-views');readerScroll.hidden=false;readerScroll.style.visibility='';readerScroll.inert=false;questionRoute='';
}
function leaveRoute(){
  flushPendingNote();finishNativeSelection();clearEraseMode();
  visiblePlates.disconnect();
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
function differentLesson(id,article,params){
  return (id==='laws'||id==='articles')&&(params.get('lawCard')||'')!==(article.dataset.lawSource||'');
}
async function loadArticle(id,force,isCurrent,superseded){
  const nextKey='stage-a-highlights-v1:'+id,raw=localStorage.getItem(nextKey);
  if(force)evictCachedArticle(id);
  const cached=force?null:articleCache.get(id);
  const reusable=cached&&cached.saved===raw&&!differentLesson(id,cached.copy,launchParams);
  if(cached&&!reusable)evictCachedArticle(id);
  const readingRoute=readingChapterId(id)&&(!manifestLoaded||manifestChapters.some(c=>String(c.number)===id||String(c.number)===id.replace(/s$/,'')));
  let articleRequest=reusable?cached.copy:null;
  if(!articleRequest&&readingRoute){
    const entry=manifestChapters.find(chapter=>String(chapter.number)===id);
    if(entry){
      loadChapterText(entry).catch(()=>{});
      if(entry.textLayout)readingJSON(entry.textLayout).catch(()=>{});
    }
    HazzardLoadScript('js/image-dimensions.js').catch(()=>{});
    if(/^(?:\d+s|laws)$/.test(id)){
      HazzardLoadScript('js/memory-aids.js').then(()=>HazzardMemoryAids.forChapter(id)).catch(()=>{});
      HazzardLoadScript('js/cram.js').catch(()=>{});
    }
    articleRequest=loadReadingModules(/^(?:\d+s|laws|articles)$/.test(id)).then(()=>isCurrent()?chapterArticle(id,true):null);
  }
  const metadataRequest=!reusable&&readingRoute?Promise.all([
    chapterMarkUnits(id),emptyProvenance
  ]).catch(()=>null):null;
  const loading=Promise.all([
    articleRequest||chapterArticle(id,true),metadataRequest
  ]);
  // Abandon the wait, not the shared fetch, when Back or another tab wins before mounting.
  const prepared=await Promise.race([loading,superseded]);
     if(!isCurrent())return;
  const [next,metadata]=prepared;
  let reading=readingRoute&&!next.dataset.notLoaded;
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
   cancelPlaceSave();clearTimeout(findTimer);cancelPenGesture();dismissMarkBar();
  cacheActiveArticle();
  const stale=()=>Boolean(isCurrent&&!isCurrent());
  const pane=/^(?:\d+s|laws|articles)$/.test(id)?$('#studyPane'):$('#readPane'),prevCopy=copy;
  const baseForTitle=baseChapterId(id),entryForTitle=orderedChapters.find(c=>String(c.number)===baseForTitle);
  const resolvedTitle=id==='law'?'Israel Law & Brookdale':id==='laws'?'Israel Law & Brookdale (Study)':id==='articles'?'Required articles':entryForTitle&&/^\d+$/.test(baseForTitle)?'Ch. '+baseForTitle+' · '+entryForTitle.title+(id!==baseForTitle?' (Study)':''):(entryForTitle?.title||next.querySelector('h1')?.textContent||'Reader');
  // The decorators use this shared context. Restore the visible chapter on an error or superseding navigation.
  const previous={copy,cid,readingPage,highlightStorageKey,numberingKey,numbering,highlightLoadFailed,highlightSaveFailed,
    unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory,retainedMarkIds,provenanceRegistry,
    examPages,readingPeak,contentsTargets,syncedHighlightRaw};
  const wasInert=readerScroll.inert;
   let mounted=false;
  readerScroll.inert=true;
  try{
    copy=next;copy._mounting=true;cid=id;readingPage=reading;
    highlightStorageKey=nextKey;numberingKey='hazzard-number-points:'+id;numbering=localStorage.getItem(numberingKey)==='1';
    highlightLoadFailed=false;highlightSaveFailed=false;
    if(reusable){
      ({unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory,retainedMarkIds,provenanceRegistry,examPages,readingPeak}=cached);
    }else{
      unitMap=new Map();placedUnits=new Map();rangeMarks=new Map();unplacedRanges=[];highlightHistory=[];readingPeak={ratio:0};
      [retainedMarkIds,provenanceRegistry]=metadata||[null,emptyProvenance];
      if(id==='law'||id==='laws')copy.lang='he';
      if(reading){
        try{const saved=readHighlights();HazzardStudyPage.prepareWording(copy,saved);HazzardFlashcardReading.foldRecall?.(copy,id,saved);}
        catch{highlightLoadFailed=true;}
      }
      if(id==='laws'||id==='articles'){
        await HazzardLoadScript('js/law-cards.js');
        if(stale())return;
        let savedForCards={};
        try{
          savedForCards=readHighlights();
        }catch{}
         await HazzardLawCards.decorate(copy,new URL(location.href).searchParams.get('lawCard')||'',savedForCards,
           manifestChapters.filter(ch=>harrisonLesson(String(ch.number))));
        if(stale())return;
      }
      prepareImages(copy);identifySections();smoothPageMarkers(copy);examPages=[...copy.querySelectorAll('a.pg[data-exam]')];
      if(reading){
        await registerUnits(copy,unitMap,retainedMarkIds,contentsTargets,true);
        if(stale())return;
        if(unitMap.size>250){await macroYield();if(stale())return;}
        const firstBookMark=copy.querySelector('mark:not([data-marked])');
        if(firstBookMark){const note=document.createElement('p');note.className='printed-mark-legend';note.dataset.readerMetadata='printed-mark';
          note.textContent='Marked in your printed book';(firstBookMark.closest('p,li,blockquote,figure')||firstBookMark).before(note);}
        renderBookObjects();renderVerification();
        if(unitMap.size>250){await macroYield();if(stale())return;}
        await chapterReader.decorateArticle(stale);
        if(stale())return;
        // Section citations such as (§15(א)) read left-to-right inside Hebrew law text; isolated inside their units.
        if(id==='law'){await HazzardLoadScript('js/law-cards.js');if(stale())return;HazzardLawCards.isolateLocators(copy);}
     const chEntry=orderedChapters.find(c=>String(c.number)===baseChapterId(cid));
         if(chEntry)HazzardChapterContent.presentChapter(copy,cid,chEntry.title,{hamsNotes:chEntry.hamsNotes===true});
         HazzardReading.finishSources(copy,cid,chEntry?.title);
        disableTextDrag(copy);
       }else if(id==='drugs'){await HazzardLoadScript('js/drug-index.js');if(stale())return;await HazzardDrugs.mount(copy);if(stale())return;}
    }
    if(stale())return;
    closeStatistics();disposeQuestions();
    if(!reading){document.body.classList.remove('with-section-outline');companion?.renderCompanionState({hidden:true,reopenHidden:true});$('#readerSectionOutline')?.setAttribute('hidden','');}
    else if(id==='articles')companion?.renderCompanionState({hidden:true,reopenHidden:true});
    if(zoom.open)zoom.close();if(chapterInfo().open)chapterInfo().close();
    $('#reader .chapter-nav.endcap')?.remove();
    requestedChapter=id;chapterTitle=next.dataset.notLoaded?(next.querySelector('h1')?.textContent||'Chapter unavailable'):resolvedTitle;
    if(reading)lastChapterContext=baseChapterId(id);
    $('#penNumbers').setAttribute('aria-checked',String(numbering));
    examIndex=-1;userScrolled=false;lastReaderY=0;lastReadingAnchor=null;
    scrollPositions.delete(readerScroll);findMatches=[];findIndex=-1;clearLanding();
    notebook?.invalidate();
     if(reusable)chapterInfo().querySelector('.chapter-info-body').replaceChildren(...(articleInfo.get(copy)||[]));
     else if(reading)collectChapterInfo();
    else if(id==='drugs')syncLibraryHeader();
     if(copy.dataset.readingArranged)HazzardReading.mode(copy,HazzardRevisionFocus.requested(new URL(location.href),id));
      bindChapterTools();
     // Let the header, tabs and destination layout settle before laying out the
     // new prose. Header sizing must not synchronously lay out the entire book.
     if(reading&&!launchParams.has('panel'))readerScroll.dataset.pendingLayout='';
     if(prevCopy!==copy){readerScrollSize.unobserve(prevCopy);prevCopy.remove();readerScrollSize.observe(copy);}
     pane.replaceChildren(copy);
    readerScrollExtent=null;mountedId=id;
    mounted=true;
  }finally{
    if(!mounted){
      readerScroll.inert=wasInert;
      next._mounting=false;
      next._disposeEvidence?.();
      ({copy,cid,readingPage,highlightStorageKey,numberingKey,numbering,highlightLoadFailed,highlightSaveFailed,
        unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory,retainedMarkIds,provenanceRegistry,
        examPages,readingPeak,contentsTargets,syncedHighlightRaw}=previous);
    }
  }
  $('#studyPane').hidden=pane!==$('#studyPane');$('#readPane').hidden=pane!==$('#readPane');scrollReadingTo(0);
  if(!reusable)markDefaultDisclosures(copy);
  copy._mounting=false;
  if(/^(?:\d+s|laws|articles)$/.test(id)&&reading){
    const target=copy;
    target._abbrReady||=new Promise(resolve=>requestAnimationFrame(resolve))
      .then(()=>HazzardStudyPage.decorateAbbreviations(target,id))
      .then(()=>{
        if(copy!==target||!target.isConnected)return;
        if(!findBar.hidden)updateFind(findIndex);
        if(lastReadingAnchor?.range&&!lastReadingAnchor.range.startContainer.isConnected)lastReadingAnchor=visibleReadingAnchor();
      });
    window.HazzardAbbrReady=target._abbrReady;
  }
  if(copy._pendingResync){copy._pendingResync=false;resyncHighlights(false);}
  if(reading)HazzardFlashcardReading.prepare(copy,id,(button,scope)=>{requestedFlashcardScope=scope;openPanel('flashcards',button);});
  measureTables();
  $('#examPagesToggle')?.closest('li')?.remove();
  return reading&&!reusable;
}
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
     if(want||previous==='quick')restoreRevisionDisclosures(copy,want);
     window.HazzardReading?.mode(copy,want);
     if(copy?.isConnected&&copy.dataset.summaryMode!==previous)bindChapterSections();
   }
   function requested(url,chapter){
     if(!/^(?:\d+s|laws)$/.test(chapter)||url.searchParams.get('view')==='questions')return false;
     if(String(copy?.dataset.chapterId)===chapter){
       const hash=decodeURIComponent(url.hash.slice(1)),mark=hash.startsWith('hl-')?unitParts(hash.slice(3))[0]:null;
       const target=mark||(hash?copy.querySelector('#'+CSS.escape(hash)):null);
       if(target?.closest('[data-reading-quick-only]'))return true;
       if(mark?.closest('[data-reading-full-only]'))return false;
     }
    // An explicit view wins (a Notebook link to a Revision highlight carries focus=revision).
    const forced=url.searchParams.get('focus');if(forced==='full')return false;if(forced==='revision')return true;
    if(url.hash?.startsWith('#search-'))return readJSON(PLACE_KEY,{}).chapters?.[chapter]?.summaryMode!=='full';
    if(url.hash&&!url.hash.startsWith('#bm-')||['studyQ','studyP','mark','find'].some(k=>url.searchParams.has(k)))return false;
    const place=readJSON(PLACE_KEY,{}).chapters?.[chapter];
    // A deliberate view preference and the layout of the last saved sentence can differ.
    // Records from before Quick revision could be saved were captured in the full chapter.
    if(url.hash.startsWith('#bm-')){
      const entry=readJSON(BOOKMARK_KEY,[]).find(b=>b.chapter===chapter&&String(b.at)===url.hash.slice(4));
      if(entry)return savedPlaceMode(entry)==='quick';
    }
    if(url.searchParams.has('resume')&&(place?.ratio>0||place?.snippet))return savedPlaceMode(place)==='quick';
    return place?.summaryMode!=='full';
  }
  document.addEventListener('click',event=>{
    const link=event.target.closest?.('a[data-summary-mode]');if(!link||event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
    const mode=link.dataset.summaryMode;
    try{
      const all=HazzardStorage.readProtected(PLACE_KEY,()=>({chapters:{}}));all.chapters||={};
      const chapter=new URL(link.href).searchParams.get('chapter');
      const p=all.chapters[chapter]||{chapter,title:chapterLabel(chapter),unit:null,snippet:'',ratio:0,at:0};
      all.chapters[chapter]={...p,summaryMode:mode,summaryModeAt:Math.max(Date.now(),(p.summaryModeAt||0)+1)};
      if(!writeJSON(PLACE_KEY,all))flash('Summary preference could not be saved.',4000);
    }catch{flash('Summary preference could not be saved.',4000);}
  },true);
  return {on,hides,sync,requested};
})();
async function renderRoute(url,state,back,isCurrent,force,snap,superseded){
   window.HazzardDebug?.begin(url);
   loadingRoute=true;scrollIntentUntil=0;cancelPlaceSave();
  try{
  const priorURL=activeURL;
  const activeSnap=snap||state?.hazzardSnapshot||null;
  if(tableDialog?.open&&url.href!==tableDialogURL)tableDialog.close();
  const requested=url.href;router.canonical(url);
  const params=url.searchParams;
  if(!url.hash&&params.get('resume')==='1'&&params.size===2&&studyPlaceMoves[params.get('chapter')]?.chapter){
    await followMovedPlace(params);
    if(!isCurrent())return;
  }
  if(params.get('chapter')==='syllabus'){
    params.delete('chapter');params.set('practice','1');params.set('panel','syllabus');
  }
  if(params.get('tab')==='flashcards'&&['missed','mistakes'].includes(params.get('order'))){
    params.set('order','due');params.delete('card');
  }
  if(url.searchParams.get('panel')==='cram'){url.search='?tab=chapters';url.hash='';}
  const requestedTab=url.searchParams.get('tab'),requestedPanel=url.searchParams.get('panel');
  if(requestedTab==='home'||requestedTab==='practice'){url.searchParams.delete('tab');url.searchParams.set(requestedTab,'1');}
  else if(requestedTab&&!Object.hasOwn(tabDestinations,requestedTab))url.search='?home=1';
  if(requestedPanel&&requestedPanel!=='flashcards'&&!settingsParts.has(requestedPanel)&&!document.querySelector('[data-pane="'+CSS.escape(requestedPanel)+'"]'))url.search='?home=1';
  if(url.href!==requested)history.replaceState(history.state,'',url);
  launchParams=url.searchParams;
  const tab=launchParams.get('tab'),settings=launchParams.get('debug')==='1',hub=launchParams.get('practice')==='1';
  const stats=launchParams.get('stats')==='1';opensOnHome=settings||!!tab||hub||launchParams.get('home')==='1';
  let routeChapter=launchParams.get('chapter')||(!opensOnHome&&!stats&&launchParams.has('q')?'bank':'home');
  if(!stats&&!settings&&!hub&&!Object.hasOwn(tabDestinations,tab)&&!launchParams.has('panel')&&(routeChapter==='home'||!['bank','mock','drugs'].includes(routeChapter)&&!manifestChapters.some(c=>String(c.number)===routeChapter)&&(manifestLoaded||!/^\d+s?$/.test(routeChapter))&&!['laws','law','articles'].includes(routeChapter))){
    routeChapter='home';opensOnHome=true;
    if(!launchParams.has('home')){url.search='?home=1';launchParams=url.searchParams;history.replaceState(history.state,'',url);}
  }
  if(!launchParams.has('chapter')&&routeChapter==='bank'){url.searchParams.set('chapter','bank');history.replaceState(history.state,'',url);launchParams=url.searchParams;}
  if(!opensOnHome&&!stats&&readingChapterId(routeChapter))lastChapterContext=baseChapterId(routeChapter);
  const screen=settings?tabDestinations.settings:tabDestinations[tab]||[opensOnHome?'desk':'reader',hub?'practice':null];
   currentMode=launchParams.get('view')==='questions'?'questions':/^(?:\d+s|laws|articles)$/.test(routeChapter)||harrisonLesson(routeChapter)?'study':'read';
  chapterHeader.classList.toggle('study-header',!opensOnHome&&!stats&&/^(?:\d+s?|laws?|articles)$/.test(routeChapter));
  const pane=launchParams.get('panel')||screen[1];
  const questions=!opensOnHome&&!stats&&(currentMode==='questions'||['bank','mock'].includes(routeChapter));
  const books=!opensOnHome&&!stats&&readingChapterId(routeChapter);
  const medicines=!opensOnHome&&!stats&&routeChapter==='drugs';
  const modules=[];
  if(questions||books||medicines||stats||hub||tab==='chapters'||pane==='notebook'||pane==='flashcards')modules.push(HazzardMCQ.loadAliases());
  const styles=[];
  if(questions||stats||hub||pane==='tools'||pane==='backup'||settingsParts.has(pane))styles.push('mcq');
  if(books||pane==='contents')styles.push('reader-sections');
  if(books&&/^(?:laws?|articles)$/.test(routeChapter)||questions)styles.push('law-cards');
  if(books&&currentMode==='study'||pane==='revision'||pane==='cram'||pane==='flashcards')styles.push('memory-aids');
  if(pane==='flashcards')styles.push('flashcards');
  if(medicines)styles.push('drug-index');
  if(questions||hub||pane==='tools'||pane==='backup'||pane==='notebook'||settingsParts.has(pane))styles.push('study-plan');
  if(styles.length)modules.push(HazzardLoadScreenStyles(styles));
  if(questions||books||medicines)modules.push(scripts(readerContentNames));
  if(stats)modules.push(scripts(['search-terms','practice-directory','mistake-cards']));
  if(books||pane==='notebook'||pane==='revision'||pane==='cram'){
    modules.push(loadReadingModules(currentMode==='study'||pane==='notebook'||pane==='revision'||pane==='cram'),loadChapter());
  }
  if(questions)modules.push(scripts([...readerQuestionNames,...readerBookNames.filter(name=>name!=='reader-chapter'),'flashcard-reading','changed-questions',launchParams.get('simulation')==='1'?'exam-simulation':'mcq-view']));
  if(medicines){
    const path='data/drug-lookup.json',early=window.HazzardEarlyFetch;
    if(!window.HazzardDrugs&&early&&!early.has(path)){
      const request=fetch(path,{priority:'high'});request.catch(()=>{});early.set(path,request);
    }
    modules.push(scripts(['search-terms','drug-index','changed-questions']));
  }
  if(pane==='notebook')modules.push(scripts(['question-data','search-terms','question-explanation','answer-highlight-view']),loadNotebook());
  if(stats||tab==='chapters'||pane==='flashcards')modules.push(scripts(['question-data','chapter-content','exam-evidence','stats','changed-questions']));
  if(books&&launchParams.has('cardSource'))modules.push(scripts(['flashcard-reading','flashcards']));
  if(pane==='flashcards')modules.push(scripts(['flashcard-reading','set-complete','flashcards','memory-aids','marked.min','reader-markdown','question-explanation','reading-layout']));
  if(pane==='backup'||pane==='tools'||settingsParts.has(pane))modules.push(loadBackup());
  if(pane==='syllabus')modules.push(scripts(['chapter-content']));
  if((books||questions)&&wideReader.matches)modules.push(loadCompanion());
  if(modules.length)await Promise.all(modules);
  if(!isCurrent())return;
  if(questions||books||medicines){
    bindInput();HazzardEvidence.syncCaseLabels(document);
  }
  // A mounted chapter already sizes its outline, including when a table closes.
  if(books&&wideReader.matches&&currentMode!=='questions'&&mountedId!==routeChapter){
    document.body.classList.toggle('with-section-outline',currentMode==='read'&&!HazzardSections.panelPreference('sectionsHidden'));
  }
  delete document.documentElement.dataset.initialChapter;
   let freshArticle=false;
   if(!opensOnHome&&!stats){
    const sourceChanged=mountedId===routeChapter&&differentLesson(routeChapter,copy,url.searchParams);
    const drugChanged=routeChapter==='drugs'&&mountedId==='drugs'&&copy.dataset.drugRoute!==HazzardDrugs.routeKey(url.searchParams);
     if(mountedId!==routeChapter||force||sourceChanged||drugChanged)freshArticle=await loadArticle(routeChapter,force||sourceChanged||drugChanged,isCurrent,superseded);
  }
  if(!isCurrent())return;
  const panelName=launchParams.get('panel')||(stats?null:screen[1]);
  if(!panelName&&!opensOnHome&&!stats&&currentMode==='study'&&/^\d+s$/.test(routeChapter)){
    const book=manifestChapters.find(ch=>String(ch.number)===baseChapterId(routeChapter));
    if(book){
       const low={priority:'low'};
       loadChapterText(book,low).catch(()=>{});
       if(book.textLayout)readingJSON(book.textLayout,low).catch(()=>{});
       if(book.markUnits)readingJSON(book.markUnits,low).catch(()=>{});
    }
  }
  if(!stats&&currentMode!=='questions'&&!['bank','mock'].includes(routeChapter)||opensOnHome)disposeQuestions();
  const restored={...state,hazzardView:screen[0],hazzardPane:panelName,hazzardStats:stats,hazzardFind:launchParams.get('find')==='1',hazzardExam:launchParams.get('examPages')==='1'};
  closingHistory=false;
  const showShort=(back||state?.hazzardTabReturn)&&activeSnap?.cid===routeChapter&&activeSnap.summaryMode?
    activeSnap.summaryMode==='quick':HazzardRevisionFocus.requested(url,routeChapter);

  // Home leaves the current article mounted. On return, settle the bars
  // before laying out that same article, just as on a fresh chapter open.
  const revealReadingPage=books&&!panelName&&currentView!=='reader'&&readingPage&&currentMode!=='questions';
  if(revealReadingPage||books&&questions)readerScroll.dataset.pendingLayout='';
  await renderScreen(restored,activeSnap);
  if(!isCurrent())return;
  const revisionFocus=!opensOnHome&&!stats&&!panelName&&currentMode==='study'&&showShort&&!copy.dataset.notLoaded;
  HazzardRevisionFocus.sync(revisionFocus);
  if(!opensOnHome&&!stats){
     chapterNavigation();syncLibraryHeader();syncTabs();
     const tail=freshArticle&&!back&&!activeSnap?.readerY&&!state?.hazzardTabReturn?openingBookTail(copy,routeChapter):null;
     // Home has no chapter tabs. Set the new header inset before measuring the saved sentence.
     if(readingPage&&currentMode!=='questions'){
       companion?.reserveReadingColumn();
       syncHeaderHeight();
       if(!revisionFocus&&currentMode==='study'){
         await Promise.all([prepareChapterDiagrams(copy),copy._abbrReady]);
         if(!isCurrent())return;
       }
     }
     if(!questions)delete readerScroll.dataset.pendingLayout;
     if(tail){
       await appendBookTail(copy,tail,isCurrent);
       if(!isCurrent())return;
     }
    const showQuestions=currentMode==='questions'||['bank','mock'].includes(routeChapter);
    if(revealReadingPage&&lastReaderY)scrollReadingTo(lastReaderY);
    if(showQuestions&&!copy.dataset.notLoaded){
      if(launchParams.get('simulation')==='1')await loadPastExams();
      await Promise.all([
        HazzardLoadScript('js/image-dimensions.js'),
        HazzardAnswerHighlights.items().length?HazzardLoadScript('js/answer-passage-aliases.js').catch(()=>{}):null
      ]);
      if(!HazzardAnswerHighlights.items().length)HazzardLoadScript('js/answer-passage-aliases.js').catch(()=>{});
      HazzardLoadScript('js/law-cards.js').catch(()=>{});
      if(!isCurrent())return;
      const routeKey=url.search+'|'+url.hash;
      if(!mcq||questionRoute!==routeKey){
        disposeQuestions();
        const base=routeChapter==='articles'?'articles':routeChapter.replace(/s$/,'');
        const readOnlyChapter=/^\d+$/.test(base)&&!manifestChapters.some(c=>String(c.number)===base+'s');
         mcq=mountQuestionView(base,readOnlyChapter,activeSnap?.mcq);
        questionRoute=routeKey;
      }
      if(!mcq.active)await mcq.show?.(state?.hazzardTabReturn?undefined:launchParams.get('source')||undefined);
      else if((back||state?.hazzardTabReturn)&&activeSnap?.mcq){
        mcq.restoreTabView?.(activeSnap.mcq);
      }
       if(!back&&url.hash.startsWith('#table-at-')){
         const table=tableById($('#mcqViewport'),url.hash.slice(10));
         if(table){
           for(let fold=table.closest('details');fold;fold=fold.parentElement?.closest('details'))fold.open=true;
           tableOpener(table).scrollIntoView({block:'center',behavior:'instant'});
         }else flash('This saved table is no longer available here.');
       }
       if(activeSnap?.mcq&&!activeSnap.mcq.browsing&&!activeSnap.mcq.simulationResult){
          const host=$('#mcqViewport');
          const saved=activeSnap.mcq;
          if(host&&(!saved.question||saved.question===host.querySelector('.mcq-question')?.dataset.bankId)){
            HazzardScreenResume.restoreSurface(host,saved);
          }
      }
      $('#findToggle').setAttribute('aria-label','Find questions');
    }else{
      $('#findToggle').setAttribute('aria-label','Find on this page');
      if(restored.hazzardExam&&examPages.length)stepExam(examIndex<0?1:0);
      else if(!state?.hazzardTabReturn){
          const reload=!priorURL&&performance.getEntriesByType('navigation')[0]?.type==='reload';
          await landAtRoute(url,state,back||(revisionFocus&&activeSnap?.summaryMode==='quick'),activeSnap,reload);
      }
      else if(placeCapablePage()){
        const savedPlace=readJSON(PLACE_KEY,{}).chapters?.[cid];
        const tabOpen=Array.isArray(activeSnap?.openDetails)?activeSnap.openDetails:(savedPlace?.open||null);
        const tabClosed=Array.isArray(activeSnap?.closedDetails)?activeSnap.closedDetails:(savedPlace?.closed||null);
        if(cid==='drugs'){await HazzardLoadScript('js/drug-index.js');await HazzardDrugs.restorePlace(copy,tabOpen||[]);}
        else if(tabOpen||tabClosed)restoreOpenDisclosures(copy,tabOpen,tabClosed);
        else restoreStudyChecks(copy);
      }
      if(!isCurrent())return;
      if(routeChapter==='drugs'){
         if(Number.isFinite(activeSnap?.drugs?.scrollTop)){
          await HazzardLoadScript('js/drug-index.js');
          HazzardDrugs.flush(copy);
          scrollReadingTo(activeSnap.drugs.scrollTop);
          requestAnimationFrame(()=>scrollReadingTo(activeSnap.drugs.scrollTop));
        }
      }
    }
  }else if(hub||screen[0]==='desk'){refreshReview();}
  if(launchParams.has('savedTable')){
    if(currentMode!=='questions'&&readingPage)reopenSavedTable(copy,{chapter:routeChapter});
   }else if(launchParams.has('printedTable')){
     const table=tableById(copy,launchParams.get('printedTable'));
     if(table?.matches('img')&&!zoom.open)openZoom(table);
   }else if(launchParams.has('table')){const table=copy.querySelectorAll('table')[Number(launchParams.get('table'))];if(table&&!tableDialog?.open)showTable(table);}
  else if(tableDialog?.open)tableDialog.close();
  if(launchParams.get('info')==='1')showChapterInfo();else if(chapterInfo().open)chapterInfo().close();
  if(afterReturn){const run=afterReturn;afterReturn=null;run();}
  if(queuedChapter){const next=queuedChapter;queuedChapter=null;openChapter(next.chapter,next.opts);}
  if(queuedOpen){const next=queuedOpen;queuedOpen=null;openPanel(next.name,next.trigger);}
  if(!isCurrent())return;
  activeURL=url.href;syncQuestionReturn();syncTabs();syncMarkingUI();viewport();
  if(state?.hazzardTabReturn){
    restoreTabViewport(state.hazzardTabReturn);
    const current={...history.state};delete current.hazzardTabReturn;history.replaceState(current,'');
  }
  delete readerScroll.dataset.pendingLayout;
  const restoreSurfaceY=Number.isFinite(activeSnap?.surfaceY)?activeSnap.surfaceY:state?.hazzardSurfaceY;
   if(back&&panelName!=='notebook'&&Number.isFinite(restoreSurfaceY)){
    const surface=tabSurface();if(surface&&surface!==readerScroll){
      surface.scrollTop=restoreSurfaceY;
      scrollPositions.set(surface,{y:surface.scrollTop,from:surface.scrollTop});
    }
  }
  if(back&&panel.open&&panel.dataset.currentPane==='notebook')notebook?.restoreNotebookRow();
  const returningToSummary=back&&priorURL&&new URL(priorURL).searchParams.get('panel')==='revision'&&!panelName&&currentMode==='study';
   if(!returningToSummary&&state?.hazzardTabReturn&&currentView==='reader'&&activeSnap?.width!==readerScroll.clientWidth){
    restoreReadingReturn(activeSnap?.readingAnchor||state?.hazzardReadingAnchor);
  }
  if(!history.state?.hazzardView)history.replaceState({...restored,...history.state,hazzardReaderY:readerHasScrolled&&!$('#reader').hidden?readerScroll.scrollTop:0},'');
  if(returningToSummary){
    const link=copy.querySelector('.chapter-revision-link');
    const rect=link?.getBoundingClientRect();
    (rect&&rect.top>=readingTopEdge()&&rect.bottom<=readerScroll.getBoundingClientRect().bottom?link:$('#chapterHeaderTitle')).focus({preventScroll:true});
  }else if(!back && !url.hash && !launchParams.has('find') && !launchParams.has('q')){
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
      for(const image of copy.querySelectorAll('img[data-deferred-plate][data-src]'))visiblePlates.observe(image);
    },1000);
  }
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
  const message=event.detail?.message||'Reader view could not load';flash(message);
  const notice=$('#readerNotice');notice.hidden=false;notice.textContent=message;
  const retry=document.createElement('button');retry.type='button';retry.textContent='Retry chapter';
  retry.onclick=()=>router.go(location.href,{force:true});notice.append(' ',retry);
  console.error('Reader navigation:',event.detail);
});

wideReader.addEventListener('change',()=>{if(wideReader.matches&&(readingPage||mcq?.active))Promise.resolve(loadCompanion()).then(value=>value.scheduleCompanion()).catch(()=>{});});
await router.start(renderRoute,leaveRoute,captureRouteSnapshot,launchScreen&&parentDestination(launchParams));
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
