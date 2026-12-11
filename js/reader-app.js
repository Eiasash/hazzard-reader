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
// The screen open when the page was last hidden (lock, app switch, kill): device-local, never in backups.
const LAST_SCREEN_KEY='hazzard-last-screen-v1';
let launchScreen=null;
if(!location.search&&!location.hash){
  const url=new URL(location.href);
  try{launchScreen=JSON.parse(localStorage.getItem(LAST_SCREEN_KEY)||'null');}catch{launchScreen=null;}
  if(!(launchScreen&&typeof launchScreen.url==='string'&&/^\?[^#]*[a-z]/i.test(launchScreen.url)&&!/[?&]panel=/.test(launchScreen.url)))launchScreen=null;
  if(launchScreen){const next=new URL(launchScreen.url,url);url.search=next.search;url.hash=next.hash;}
  else if(initialLast&&manifestData.chapters.some(c=>String(c.number)===initialLast)){
    url.searchParams.set('chapter',initialLast);
    if(/^(?:\d+s|laws|articles)$/.test(initialLast)&&!manualRead(initialLast))url.searchParams.set('resume','1');
  }
  else url.searchParams.set('home','1');
  history.replaceState(history.state,'',url);launchParams=url.searchParams;requestedChapter=url.searchParams.get('chapter');
}
function rememberScreen(){
  const host=document.querySelector('#mcqViewport:not([hidden])'),reading=document.querySelector('#reader:not([hidden]) #readerScroll');
  const scroller=host||reading||document.scrollingElement;
  // Written only when the screen or scroll changed, so an update or reload in place leaves it byte-identical.
  const url=location.search+location.hash,scroll=Math.round(scroller?.scrollTop||0);
  let prior=null;try{prior=JSON.parse(localStorage.getItem(LAST_SCREEN_KEY)||'null');}catch{}
  if(prior?.url===url&&prior?.scroll===scroll)return;
  try{localStorage.setItem(LAST_SCREEN_KEY,JSON.stringify({url,scroll}));}catch{}
}
addEventListener('pagehide',rememberScreen);
document.addEventListener('visibilitychange',()=>{if(document.hidden)rememberScreen();});
// A question screen gets its scroll back once it has rendered (chapters restore their own reading place).
if(launchScreen?.scroll>0)addEventListener('hazzard-reader-ready',()=>{
  Promise.resolve(window.HazzardRouter?.settled?.()).then(()=>setTimeout(()=>{
    const host=document.querySelector('#mcqViewport:not([hidden])');if(host)host.scrollTop=launchScreen.scroll;
  },400));
},{once:true});
let cachedNotebookSummary=null;
if(launchParams.get('tab')==='notebook'&&window.HazzardEarlyFetch?.has('data/home-question-summary.json')){
  HazzardStudyHome.reviewContext().then(r=>{cachedNotebookSummary=r;}).catch(()=>{});
}
try{
  if(launchParams.get('tab')==='notebook'){
    [,cachedNotebookSummary]=await Promise.all([HazzardMCQ.loadAliases(),HazzardStudyHome.reviewContext().catch(()=>null)]);
  }else if(launchParams.get('home')==='1'){
    HazzardMCQ.loadAliases().catch(()=>{});
  }else if(launchParams.has('tab')||launchParams.has('practice')){
    await HazzardMCQ.loadAliases();
  }else{
    await HazzardMCQ.loadAliases();
  }
}catch(error){HazzardStorage.setError('migration','Saved questions could not be brought up to date. Your answers are unchanged.',error);}
let examClock;
function loadPastExams(){
  return examClock ||= HazzardLoadScript('js/exam-simulation.js').then(()=>HazzardSimulation.startClock()).catch(error=>{examClock=null;throw error;});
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
async function refreshStorageProtection(){
  const status=HazzardStorage.status;
  $('#keepOnPhone').hidden=status.persisted===true||typeof navigator.storage?.persist!=='function';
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
  const blocked=HazzardStorage.blockedKeys(),keys=blocked.join('|'),html=HazzardStorage.recoveryHTML(true);
  const host=$('#readerRecovery'),warning=$('#notebookBackupWarning');
  warning.hidden=!blocked.length;
  const issue=blocked.length?HazzardStorage.storeLabel(blocked[0]):'';
  warning.querySelector('span').textContent=issue?issue+' needs recovery.':'';
  warning.querySelector('button').textContent=issue?'Recover '+issue:'Open backup settings';
  $('#backupOverview').textContent=issue?issue+' needs recovery.':HazzardStorage.status.error?'Check your saved notebook.':'Saved on this phone';
  $('#backupOverview').hidden=!issue&&!HazzardStorage.status.error;
  if(!keys)dismissedRecovery='';
  host.hidden=!html||keys===dismissedRecovery;
  if(!host.hidden&&host.dataset.content!==html){
    host.dataset.content=html;host.innerHTML='<button type="button" id="dismissRecovery">Dismiss</button>'+html;
    host.querySelector('button').onclick=()=>{dismissedRecovery=keys;host.hidden=true;};
  }
  const backup=document.getElementById('backupRecovery');if(backup){const controls=HazzardStorage.recoveryHTML(null);if(backup.dataset.content!==controls){backup.innerHTML=controls;backup.dataset.content=controls;}}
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
const {smoothPageMarkers,searchText,searchBlocks}=HazzardChapterContent;

let manifestChapters=manifestData.chapters,manifestLoaded=manifestData.loaded;HazzardStudyHome.readingSource=()=>[manifestChapters,homeReadingKeys];
window.HazzardDeckChapters=manifestLoaded?new Set(manifestChapters.filter(c=>c.kind==='study'&&(c.drillCount>0||String(c.number)==='3s')).map(c=>String(c.number).slice(0,-1))):null;

const MOCK_KEY='hazzard-mock-v1',DRILL_KEY='hazzard-drills-v1',MISSED_KEY='hazzard-missed-v1';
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
  const names={bank:'Questions',mock:'Past exams',drugs:'Medicines',home:'Home'};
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
const orderedChapters=[...chapterCatalog.values()].sort((a,b)=>{
  const ax=String(a.number),bx=String(b.number),an=/^\d+$/.test(ax),bn=/^\d+$/.test(bx);
  return an&&bn?Number(ax)-Number(bx):an?-1:bn?1:nonNumericRank(ax)-nonNumericRank(bx)||ax.localeCompare(bx);
});
// Common Hebrew topic names also used in these chapters’ study pages.
const excludedSyllabusChapters=window.HazzardElectiveChapters=new Set(['2','3','4','5','6','34','62']);
const chapterSearchNames={'42':'שבריריות','43':'נפילות TUG timed up and go','46':'פצעי לחץ','47':'אי נקיטת שתן urinary incontinence','51':'אוסטאופורוזיס','55':'FIM functional independence measure','76':'אי ספיקת לב','79':'יתר לחץ דם','58':'דליריום CAM confusion assessment method','59':'דמנציה DLB normal pressure hydrocephalus dementia with lewy bodies','61':'פרקינסון','99':'סוכרת','law':'חוק ישראל ברוקדייל','articles':'מאמרים P005 Beers AA IWG VASCOG'};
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
    context.append(number);context.setAttribute('aria-hidden','true');
    label.className='chapter-row-title';label.textContent=id==='law'?'Israeli law':entry.title;
    info.className='chapter-row-body';info.append(label);
    const status=document.createElement('small');status.className='library-status';info.append(status);
    name.setAttribute('aria-label','Read '+label.textContent);name.append(context,info);li.append(name);
    li.dataset.chapterRow=id;li.dataset.readingChapter=hasSummary?studyId:id;li.dataset.search=id+' '+entry.title+' '+name.textContent+' '+(chapterSearchNames[id]||'');frag.append(li);
  }
  $('#chapterRows').append(frag);
  const group=document.createElement('li'),fold=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');
  group.id='offSyllabusGroup';summary.textContent='Not on the 2026 syllabus';list.className='rows';list.id='offSyllabusRows';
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
  if(mode==='weak')return;
  try{
    if(mode==='yield'&&!examYieldRank.size)throw Error('Exam counts unavailable');
    const numeric=id=>/^\d+$/.test(id);
    rows.sort((a,b)=>{
      const x=a.dataset.chapterRow,y=b.dataset.chapterRow;
      // Chapters off the 2026 syllabus come last, as in Weakest chapters.
      if(mode==='yield'){
        const off=Number(excludedSyllabusChapters.has(x))-Number(excludedSyllabusChapters.has(y));
        if(off)return off;
        return (examYieldRank.get(x)??9999)-(examYieldRank.get(y)??9999)||x.localeCompare(y,'en',{numeric:true});
      }
      if(!numeric(x)||!numeric(y))return numeric(x)?-1:numeric(y)?1:nonNumericRank(x)-nonNumericRank(y)||x.localeCompare(y);
      return Number(x)-Number(y);
    });
    placeChapterRows(rows);
    const sortStatus=$('#chapterSortStatus');
    sortStatus.hidden=true;
  }catch{$('#chapterSortStatus').hidden=false;$('#chapterSortStatus').textContent='Exam counts unavailable. Reconnect and choose Exam yield again.';}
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
  if(/^(?:\d+s?|laws?|articles)$/.test(chapter)){
    return route.get('view')==='questions'&&questionScreenOpen()?'?chapter='+chapter:'?tab=chapters';
  }
  if(chapter==='drugs')return '?tab=chapters';
  if(chapter==='bank'&&route.has('weakTopic'))return '?stats=1#weak-spots';
  if(chapter==='bank'||chapter==='mock'||route.has('stats'))return '?practice=1';
  return '';
}
navBack.onclick=()=>{
  const sittingBack=$('#mcqViewport:not([hidden]) .exam-start-card [data-sim="setup"]');
  if(sittingBack){sittingBack.click();return;}
  const route=new URLSearchParams(location.search);
  const setPrev=!route.has('weakTopic')&&document.querySelector('#readerViewport:not([hidden]) #mcqViewport.question-run:not([hidden]) .mcq-actions [data-mcq=prev]:not(:disabled)');
  if(setPrev){setPrev.click();return;}
  if(route.has('weakTopic')&&Number(route.get('weakStep')||1)===1){
    if(new URL(router.trail().previousURL||location.href).hash==='#weak-spots')router.back();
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
chapterHeader.innerHTML='<div class="chapter-heading" role="heading" aria-level="1"><span id="chapterHeaderTitle" tabindex="-1"></span></div><nav class="chapter-switch" aria-label="Chapter views"></nav><button class="quiet chapter-back" id="findToggle" aria-label="Find on this page" title="Find on this page" aria-expanded="false">⌕</button>';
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
  for(const key of ['view','source','n','resume','via'])if(opts[key])url.searchParams.set(key,opts[key]);
  return router.go(url);
}
const readerScroll=$('#readerScroll');
const readerActions=document.createElement('div');
readerActions.id='readerActions';readerScroll.after(readerActions);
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
let retainedMarkIds=null,provenanceRegistry=emptyProvenance,highlightAliases=[];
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
const markIdQueues=new Map(Object.entries(retainedMarkIds?.entries||{}).map(([key,ids])=>[key,[...ids]]));let nextUnit=retainedMarkIds?.maxId||0,maxAllocatedId=nextUnit;
function newUnit(text,parts=[],scope=''){
  const retained=markIdQueues.get(scope+'|'+text.replace(/\s+/g,' ').trim())?.shift();
  // A corrected sentence may occupy several adjacent spans. Its published ID
  // still refers to the entire passage for highlights, bookmarks and reading place.
  const existing=retained&&unitMap.get(retained);
  if(existing){
    existing.text=existing.text.trimEnd()+' '+text.trimStart();
    existing.parts.push(...parts);
    return existing;
  }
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
  const num=parseInt(id.slice(1),10);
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
  chapterHeader.inert=modalSheet||chapterHeader.classList.contains('is-collapsed');
}
function hidePanel(){
  $('#readerDebug').open=false;panel.removeAttribute('aria-modal');setUnderlyingInert(false,false);
  document.body.classList.remove('nav-page-open');const cards=$('#flashcardView');if(cards)cards.hidden=true;document.body.classList.remove('flashcards-open');
  if(notebookRemovedErrorNotes.size)notebookCache=null;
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
const backupPart=$('[data-pane="backup"]'),settingsBackup=document.createElement('details'),backupSummary=document.createElement('summary');
settingsBackup.className='settings-group';settingsBackup.id='settingsBackup';backupSummary.textContent='Backup';
settingsBackup.append(backupSummary,backupPart);settingsPage.append(settingsBackup);
settingsBackup.addEventListener('toggle',()=>{backupPart.hidden=!settingsBackup.open;});
settingsParts.set('backup',settingsBackup);
 // Exam links stay on and printed-book highlighting stays off.
const examLinkLabel=document.createElement('label'),examLinksToggle=document.createElement('input');
examLinkLabel.className='exam-link-preference';examLinksToggle.type='checkbox';
function showExamLinks(){document.body.classList.toggle('reading-exam-links',examLinksToggle.checked);HazzardEvidence.syncCaseLabels(document);}
examLinksToggle.checked=true;
document.documentElement.classList.add('hide-printed-marks');

const offlineGroup=document.createElement('section');offlineGroup.className='settings-appearance';offlineGroup.setAttribute('aria-labelledby','offlineHeading');
offlineGroup.innerHTML='<h2 id="offlineHeading">'+HazzardIcon('download')+'<span>Offline</span><button type="button" class="tip" popovertarget="offlineNotebookNote" aria-label="About the offline copy">'+HazzardIcon('info')+'</button></h2><p id="settingsOfflineStatus" class="meta" role="status">Preparing offline storage</p><div class="card-actions"><button type="button" id="downloadOffline" hidden></button><button type="button" id="redownloadOffline" hidden aria-describedby="offlineNotebookNote" aria-label="Download again: the offline copy">'+HazzardIcon('redo')+'<span>Download again</span></button></div><p id="offlineNotebookNote" popover class="tip-text">The offline copy lets the reader open without a connection. Downloading it again replaces the reader\u2019s files only. Your notes and highlights are not affected.</p>';
const advanced=document.createElement('section');advanced.id='settingsAdvanced';advanced.className='settings-appearance';advanced.setAttribute('aria-labelledby','advancedHeading');
advanced.innerHTML='<h2 id="advancedHeading">Advanced</h2><a class="settings-row" href="?tab=settings&amp;panel=diagnostics">Diagnostics</a>';
advanced.append($('#keepOnPhone'),$('#storageProtectionHelp'));
settingsParts.set('diagnostics',$('#readerDebug'));
settingsPage.append(settingsPage.querySelector('.settings-exam-date'),offlineGroup,advanced,settingsBackup);
const appearanceGroup=document.createElement('section');appearanceGroup.className='settings-appearance';
for(const [selector,icon] of [['#themeLabel','sun'],['#fontLabel','page'],['.settings-controls .settings-label:first-child','text'],['.settings-exam-date label','calendar'],['#settingsBackup>summary','box']]){
  document.querySelector(selector)?.insertAdjacentHTML('afterbegin',HazzardIcon(icon)+' ');
}
 const displayHeading=document.createElement('h2');displayHeading.textContent='Text and theme';appearanceGroup.append(displayHeading,settingsPage.querySelector('.settings-controls'));settingsPage.prepend(appearanceGroup);
const sectionHeading=document.createElement('div');sectionHeading.className='nav-page-title';
const sectionTitle=document.createElement('h1');
sectionHeading.append(sectionTitle);libraryHeader.after(sectionHeading);
function showPracticeWeakSpots(){
   const spots=$('#practiceWeakSpots');
   HazzardLoadScript('js/mistake-cards.js').then(()=>HazzardMistakeCards.weakSpots()).then(rows=>{
      spots.querySelector('strong').innerHTML=HazzardIcon('target')+'Weak spots ('+rows.length+(rows.length===1?' topic)':' topics)');
     spots.hidden=false;
   }).catch(()=>{spots.hidden=true;});
}
function displayPane(name,snap=null){
  dismissMarkBar();setHeaderHidden(false);
  const section=settingsParts.get(name);
  if(section)name='tools';
  if(name==='flashcards'&&!$('#flashcardView'))return HazzardLoadScript('js/flashcards.js').then(()=>{
    HazzardFlashcards.install(copy,cid,button=>openPanel('flashcards',button),viewport,()=>setPanelExpanded(true));
    return displayPane(name,snap);
  });
  const pane=$('[data-pane="'+name+'"]');if(!pane)return;
   if(name==='flashcards'){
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
  if(name==='practice')showPracticeWeakSpots();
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
    const signature=notebookSignature();
    if(!notebookCache||signature.length!==notebookCache.length||signature.some((v,i)=>v!==notebookCache[i]))paneReady=renderNotebook(snap);
    else{applyNotebookSearch();if(snap)restoreNotebookSnapshot(snap);}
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
    if(!diagnostics.hidden)paneReady=HazzardLoadScript('js/reader-debug.js').then(()=>HazzardDebug.show());
    const backupGroup=settingsParts.get('backup');if(backupGroup){backupGroup.open=section===backupGroup||!sectionPage&&!!snap?.surface?.details?.settingsBackup;backupGroup.querySelector('[data-pane]').hidden=!backupGroup.open;}
    if(section||debug)sectionTitle.textContent=debug?'Diagnostics':section.id==='readerDebug'?'Diagnostics':section.querySelector(':scope>summary,:scope>label')?.textContent||'Settings';
    if(section){if(section.tagName==='DETAILS')section.open=true;const child=section.querySelector('[data-pane]');if(child)child.hidden=false;requestAnimationFrame(()=>{
      section.scrollIntoView({block:'start'});
      for(let host=section.parentElement;host;host=host.parentElement)scrollPositions.set(host,{y:host.scrollTop,from:host.scrollTop});
      scrollPositions.set(document.scrollingElement,{y:scrollY,from:scrollY});setHeaderHidden(false);
    });}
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
    if(mcq)mcq.active=statisticsTitle.mcqActive;
    statisticsTitle=null;
  }
  document.body.classList.remove('statistics-open');window.HazzardStats?.close();$('#statsViewport')?.remove();
}
async function renderStatistics(pane=null,snap=null){
  await HazzardLoadScript('js/stats.js');
   const screen=location.hash==='#weak-spots'?'Weak spots':'Progress';
   document.title=screen+' — Hazzard Reader';
  const title=$('#chapterHeaderTitle');
  statisticsTitle||={text:title.textContent,title:title.title,label:title.getAttribute('aria-label')||'',disabled:title.disabled,panel:title.dataset.panel,mcqActive:mcq?.active,controls:[...document.querySelectorAll('#findToggle')].map(n=>[n,n.hidden])};
   title.textContent=title.title=screen;title.setAttribute('aria-label',screen);title.disabled=true;title.removeAttribute('data-panel');title.removeAttribute('aria-expanded');
  for(const [node]of statisticsTitle.controls)node.hidden=true;
  document.body.classList.add('statistics-open');delete chapterHeader.dataset.library;libraryHeader.hidden=true;setHeaderHidden(false);
  if(mcq)mcq.active=false;currentView='reader';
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
  $('#resumeNotice')?.remove();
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
    if(id==='reader')scrollReadingTo(lastReaderY);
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
document.addEventListener('contextmenu',event=>{if(matchMedia('(pointer:coarse)').matches&&!browserSelectsReaderText()&&!isReaderControl(event.target)&&event.target.closest?.('#copy,.mcq-explanation'))event.preventDefault();},true);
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
document.addEventListener('dragstart',e=>{if(!browserSelectsReaderText()&&!isReaderControl(e.target)&&e.target.closest?.(readingText))e.preventDefault();},true);
document.addEventListener('selectstart',e=>{if(!browserSelectsReaderText()&&!isReaderControl(e.target)&&e.target.closest?.(readingText))e.preventDefault();},true);

document.addEventListener('pointerdown',e=>{
  const root=e.target.closest?.(readingText);if(!root)return;
  // Annotations and question links can be rendered again after the chapter opens.
  for(let el=e.target;el&&root.contains(el);el=el.parentElement){
    if(el===root||el.matches('span,a'))el.draggable=false;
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
   const sectionMode=(chapterView||harrisonLesson(cid)&&currentView==='reader'&&!copy.dataset.notLoaded)&&currentMode!=='questions'&&!mcq?.active&&!pane&&findBar.hidden&&examBar.hidden;
  document.body.classList.toggle('reader-section-mode',sectionMode);
  if(sectionMode)HazzardSections.refresh();
  for(const b of appTabs.querySelectorAll('[data-tab]')){if(b.dataset.tab===active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');if(b.dataset.panel)b.setAttribute('aria-expanded',String(b.dataset.tab===active&&!!pane))}
  fab.hidden=active==='notebook';
  for(const button of chapterHeader.querySelectorAll('[data-panel="contents"]'))button.setAttribute('aria-expanded',String(pane==='contents'));
}
// Keep tab destinations and full trail snapshots in sessionStorage (localStorage stays untouched).
const tabRoots={home:'?home=1',chapters:'?tab=chapters',drugs:'?chapter=drugs',notebook:'?tab=notebook',practice:'?practice=1',tools:'?tab=settings'};
const tabMemoryKey='hazzard-tab-visits:'+location.pathname;
let tabVisits={},lastChapterContext=initialLast?baseChapterId(initialLast):'';
try{tabVisits=JSON.parse(sessionStorage.getItem(tabMemoryKey)||'{}')||{};}catch{}
function syncLibraryCurrentChapter(){
  const target=readingPage&&cid?baseChapterId(cid):(lastChapterContext||baseChapterId(readJSON(PLACE_KEY,{}).last?.chapter||''));
  for(const row of $$('#chapterRows [data-chapter-row]')){
    const match=Boolean(target)&&row.dataset.chapterRow===target;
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
  if(currentView==='reader'&&/^H\d+s$/.test(cid)&&(!pane||pane==='contents'))return 'chapters';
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
 function restoreReadingReturn(saved){
   if(!saved||saved.chapter!==cid||!Number.isSafeInteger(saved.offset)||saved.offset<0||!Number.isFinite(saved.y)||readerScroll.inert||mcq?.active||panel.open)return false;
   const parts=unitMap.get(saved.unit)?.parts||[],part=parts[saved.part]||parts[0];
  if(!part?.isConnected||!part.getClientRects().length||part.textContent.slice(Math.max(0,saved.offset-16),saved.offset+16)!==saved.text)return false;
  const walk=document.createTreeWalker(part,NodeFilter.SHOW_TEXT);let offset=saved.offset,node;
  while((node=walk.nextNode())){
    if(offset>=node.length){offset-=node.length;continue;}
    if(!HazzardChapterContent.isProseNode(node))return false;
    const range=document.createRange();range.setStart(node,offset);range.setEnd(node,offset+1);
     const top=readingTopEdge()+saved.y;
     const delta=range.getBoundingClientRect().top-top;
     if(Math.abs(delta)>.5)readerScroll.scrollTop+=delta;
     lastReadingAnchor={range,top,offset:saved.y};
     readerHasScrolled=readerScroll.scrollTop>0;
     landedScrollTop=readerScroll.scrollTop;
     scrollPositions.set(readerScroll,{y:landedScrollTop,from:landedScrollTop});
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
   if(!panel.open&&cid==='bank'&&state.bonusBatch&&document.querySelector('#mcqViewport:not([hidden]) .mcq-stem'))tabVisits.bonus=tabVisits[key];
  try{sessionStorage.setItem(tabMemoryKey,JSON.stringify(tabVisits));}catch{}
}
function restoreTabViewport(visit){
  if(!visit)return;
  const pane=tabSurface();
  if(pane&&visit.openGroups?.length)for(const el of pane.querySelectorAll('details')){
    if(visit.openGroups.includes(el.id||el.querySelector('summary')?.textContent.trim()))el.open=true;
  }
  if(pane)pane.scrollTop=visit.inner||0;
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
  if(tab==='notebook'&&currentView==='reader'&&readingPage&&!panel.open&&copy.dataset.chapterId){
    router.go(tabRoots.notebook);
    return;
  }
  if(tab==='chapters'){
    router.go(tabRoots.chapters);return;
  }
  if(tab==='tools'){
    // A saved Settings visit can name a subsection, including What's new in older releases.
    const rootOpen=panel.open&&panel.dataset.currentPane==='tools'&&!settingsPage.hidden&&!settingsPage.classList.contains('settings-subpage');
    router.go(tabRoots.tools,{force:!rootOpen});return;
  }
  if(tab==='practice'||tab==='home'){router.go(tabRoots[tab]);return;}
  const visit=currentTab!==tab?tabVisits[tab]:null;
  if(openTabVisit(visit))return;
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
    const removed=['marks','ranges'].flatMap(kind=>Object.keys(before[kind]||{}).filter(id=>!out[kind]?.[id]).map(id=>HazzardFlashcards.highlightId(ch,kind,id))).filter(id=>!keptFlashIds?.has(id));
    HazzardFlashcards.askKeep(removed);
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
function notebookPlacements(root,units,items,aliases=[]){
  const index=bookTextIndex(root),anchored=new Map([...root.querySelectorAll('[data-mark-key]')].map(n=>[n.dataset.markKey,n]));
  const ranges=new Map();
  for(const span of root.querySelectorAll('[data-range]')){const key=span.dataset.range;if(!ranges.has(key))ranges.set(key,[]);ranges.get(key).push(span);}
  const markEntries=items.filter(item=>item.kind==='marks').map(item=>({id:item.id,mark:item}));
  const unitMatches=markEntries.length?matchUnitEntries(markEntries,units,index,null,aliases,root.dataset.chapterId).matched:new Map();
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
    if(start<0){const resolved=resolveRangeInIndex(item,index,root.dataset.chapterId,units,aliases);if(resolved){({start,end}=resolved);}}
    if(start<0){unplaced.push(item);continue;}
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
     const displaySource=target?.closest('[data-reading-quick-only],.study-numbers,#chapter-cram')?'Revision':'';
    placed.push({id:item.id,mark:{...item,displayText,displaySource,...(contextHint?{contextHint}:{})},start,end,group:notebookHeading(root,index,start)});
  }
  placed.sort((a,b)=>a.start-b.start||a.end-b.end||a.id.localeCompare(b.id));
  const groups=new Map();
  for(const pos of placed){
    if(!groups.has(pos.group))groups.set(pos.group,[]);
    groups.get(pos.group).push({...pos.mark,number:pos.mark.number||null});
  }
  const sections=[...groups].map(([h,marks])=>({heading:h?HazzardChapterContent.headingLabel(h.textContent.trim().replace(/\s+/g,' '),root.dataset.chapterId):'Chapter opening',marks}));
  if(unplaced.length)sections.push({heading:'Text was updated',marks:unplaced.map(item=>({...item,unplaced:true})),unplaced:true});
  return sections;
}
async function notebookSections(ch,items){
  if(ch===cid&&readingPage)return notebookPlacements(copy,unitMap,items,highlightAliases);
  const cached=articleCache.get(ch);
  if(cached&&cached.saved===localStorage.getItem('stage-a-highlights-v1:'+ch))return notebookPlacements(cached.copy,cached.unitMap,items,cached.highlightAliases);
  const [root,registry,rawAliases]=await Promise.all([
    chapterArticle(ch,true),
    chapterMarkUnits(ch),
    (/^\d+s?$/.test(ch) ? HazzardEvidence.forChapter(ch).then(ref=>ref.highlightAliases??readingJSON('data/highlight-aliases.json')) : readingJSON('data/highlight-aliases.json')).catch(()=>[])
  ]);
  if(root.dataset.notLoaded)throw Error('Chapter unavailable');
  const saved=JSON.parse(localStorage.getItem('stage-a-highlights-v1:'+ch)||'{}'),units=new Map();
  HazzardStudyPage.prepareWording(root,saved);HazzardFlashcards.foldRecall?.(root,ch,saved);
  if(ch==='laws'||ch==='articles'){await HazzardLoadScript('js/law-cards.js');await HazzardLawCards.decorate(root,'',saved);}
  smoothPageMarkers(root);await registerUnits(root,units,registry,[],true);
  const aliases=ch==='articles'&&window.HazzardLawCards?.bulletAliases?[...(rawAliases||[]),...HazzardLawCards.bulletAliases(root,'articles')]:(rawAliases||[]);
  await macroYield();
  HazzardChapterContent.formatReadEndMatter(root,ch);
  await HazzardMemoryAids.decorate(root,ch);
  HazzardStudyPage.mount(root,ch);
  return notebookPlacements(root,units,items,aliases);
}
 async function fillNotebookHighlights(host,view,onCountChange,ticket,changed){
  const {ch,marks,places,history:earlier}=view;
  if(marks.length)host.append(notebookElement('p','meta','Loading chapter sections…'));
  setNotebookBusy(true);
  let sections;
  try{sections=marks.length?await notebookSections(ch,marks):[];}
  catch{sections=[{heading:'Chapter unavailable · saved text',marks:marks.map(m=>({...m,number:null,unplaced:true})),unplaced:true}];}
  finally{setNotebookBusy(false);}
  if(ticket!==notebookRenderTicket||!host.isConnected)return;
  const groups=new Map();
  function add(source,heading,row){
    if(!groups.has(source))groups.set(source,new Map());
    const rows=groups.get(source);
    if(!rows.has(heading))rows.set(heading,[]);
    rows.get(heading).push(row);
  }
  for(const bm of places)add(notebookSource(ch,bm),'',notebookPlaceRow(bm,notebookBaseChapter(ch),onCountChange));
  for(const section of sections){
    for(const item of section.marks){
       const li=notebookHighlightRow(ch,item,section.heading);
       if(section.unplaced){changed.append(li);continue;}
       const heading=section.heading;
      add(notebookSource(ch,item),heading,li);
    }
  }
  for(const item of earlier)add(notebookSource(ch,item),'Earlier saved highlights',notebookEarlierRow(ch,item));
  host.replaceChildren();
  for(const [source,subgroups] of groups){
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
  history.replaceState({...history.state,notebookRow:{chapter:notebookBaseChapter(chapter),view,key,kind,offset:row.getBoundingClientRect().top-top,fromSearch:Boolean($('#notebookSearch')?.value.trim())}},'');
}
function restoreNotebookRow(){
  const place=history.state?.notebookRow;if(!place||!panel.open||panel.dataset.currentPane!=='notebook')return;
  const pane=$('[data-pane="notebook"]');
  const attr=({place:'data-bookmark-at',answer:'data-answer-highlight',question:'data-notebook-question'})[place.kind]||'data-notebook-mark';
  const align=row=>{
    const top=Math.max(pane.getBoundingClientRect().top,chapterHeader.getBoundingClientRect().bottom);
    pane.scrollTop+=row.getBoundingClientRect().top-top-place.offset;
    scrollPositions.set(pane,{y:pane.scrollTop,from:pane.scrollTop});
    if(notebookRendering||notebookBusyDepth)return;
    const {notebookRow,...rest}=history.state;history.replaceState(rest,'');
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
 function notebookQuoteActions(toggle,text,full,href,open){
   toggle.type='button';toggle.setAttribute('aria-expanded','false');
   let preview;
   toggle.onclick=()=>{
     const expanded=toggle.getAttribute('aria-expanded')==='true';
     if(!expanded)preview=text.textContent;
     toggle.setAttribute('aria-expanded',String(!expanded));
     text.textContent=expanded?preview:typeof full==='function'?full():full;
   };
   if(!href)return null;
   const link=notebookElement('a','nb-open','Open');
   link.href=href;
   link.onclick=event=>{
     if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
     event.preventDefault();open();
   };
   return link;
 }
 function notebookHighlightRow(ch,item,heading=''){
    const li=document.createElement('li'),go=document.createElement('button'),action=document.createElement('button');
   li.className='nb-item nb-highlight';li.dataset.notebookMark=item.id;if(markColours.includes(item.colour))li.style.setProperty('--quote-colour','var(--hl-'+item.colour+')');
  const shown=notebookQuoteText(item,heading),text=notebookElement('span','nb-quote-text');
   setNotebookPreview(text,shown||'…');
    go.append(text);
  const ctx=shortContextText(item,shown);
  if(ctx){const small=document.createElement('small');small.className='nb-short-context';small.dir='auto';small.textContent=ctx;go.append(small);}
  if(item.note){const note=document.createElement('small');note.textContent=item.note;go.append(note);}go.dir='auto';go.className='nb-quote';
    if(item.unplaced)go.title='Text changed since you highlighted';
    const open=notebookQuoteActions(go,text,item.text,
     item.unplaced?null:'?chapter='+encodeURIComponent(ch)+'#hl-'+encodeURIComponent(item.id),
     ()=>{rememberNotebookRow(li,ch,item.id);openChapter(ch,{hash:'hl-'+item.id});});
  const snippet=String(shown||'').replace(/\s+/g,' ').trim().slice(0,40);
  const labelDetail=snippet+(ctx&&snippet.length<6?' ('+ctx.slice(0,32)+')':'');
   action.className='nb-highlight-remove';action.type='button';action.textContent='×';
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
      if(ch===cid)resyncHighlights(false);
     notebookRefresh();
    }catch(error){notebookStatus(error.message||'This highlight change could not be saved. Try again.');}
   };
   action.onclick=()=>update();
   li.append(go);if(open)li.append(open);li.append(action);return li;
}
const snippetDirection=text=>HazzardChapterContent.textDir(text);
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
const notebookBaseChapter=id=>/^(?:\d+|law)s$/.test(id)?id.slice(0,-1):String(id);
 panel.addEventListener('close',()=>{notebookRemovedSavedQuestions.clear();notebookRemovedSavedTopics.clear();notebookRemovedErrorNotes.clear();});
addEventListener('keydown',e=>{if(['Tab','Enter',' ','ArrowDown','ArrowUp','ArrowLeft','ArrowRight','Escape','Home','End','PageUp','PageDown'].includes(e.key))document.documentElement.dataset.keyboardNavigation='';},true);
addEventListener('pointerdown',()=>{delete document.documentElement.dataset.keyboardNavigation;},true);
function notebookElement(tag,className,text){
  const result=document.createElement(tag);
  if(className)result.className=className;
  if(text!==undefined)result.textContent=text;
  return result;
}
function notebookSource(ch,item={}){
  if(item.displaySource)return item.displaySource;
   if(item.kind==='table')return 'Tables';
  if(ch==='drugs')return 'Medicines';
  if(item.readingLayout==='quick')return 'Revision';
  if(item.readingLayout==='full'||/^(?:\d+|law)s$/.test(ch)||ch==='articles')return 'Summary';
  if(/^(?:\d+|law)$/.test(ch))return 'Book';
  return 'Saved';
}
function notebookEarlierRow(ch,item){
  const row=notebookElement('li','nb-item nb-earlier'),go=notebookElement('button','nb-quote'),text=notebookElement('span','nb-quote-text');
  const full=[item.text,item.note].filter(Boolean).join(' — ');
  text.dir='auto';setNotebookPreview(text,notebookQuoteText(item));
   go.append(text);
  notebookQuoteActions(go,text,full);
  row.append(go);
  return row;
}
function notebookTitle(ch){
  if(ch==='law')return 'Israeli law';
  if(ch==='articles')return 'Required articles';
  if(ch==='unassigned')return 'Without a chapter';
  const chapter=orderedChapters.find(c=>String(c.number)===ch);
  return chapter?'Ch. '+ch+' · '+chapter.title:ch;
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
for(const ev of ['hazzard-saved-change','hazzard-review-change','hazzard-bad-change','hazzard-practice-settings-change','hazzard-standout-change'])addEventListener(ev,notebookRefresh);
addEventListener('storage',e=>{if(!e.key||e.key===HazzardAnswerHighlights.KEY){notebookPlacedAnswers=null;}if(!e.key||[HazzardAnswerHighlights.KEY,HazzardMCQ.SAVED_KEY,HazzardReview.KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.SETTINGS_KEY].includes(e.key)||e.key.startsWith('stage-a-highlights-v1:'))notebookRefresh();});
function notebookAnswerRow(item,chapter,q){
  const li=notebookElement('li','nb-item nb-highlight nb-answer-highlight'),go=notebookElement('button','nb-quote'),text=notebookElement('span','nb-answer-text nb-quote-text'),remove=notebookElement('button','nb-highlight-remove');
  li.dataset.answerHighlight=item.id;if(markColours.includes(item.colour))li.style.setProperty('--quote-colour','var(--hl-'+item.colour+')');go.type=remove.type='button';
  const shown=notebookQuoteText(item);
   setNotebookPreview(text,shown);text.dir=snippetDirection(shown);go.append(text);
  const ctx=shortContextText(item,shown);
  if(ctx){const small=notebookElement('small','nb-short-context',ctx);small.dir='auto';go.append(small);}
  if(item.note){const note=notebookElement('small','nb-typed-note',item.note);note.dir='auto';go.append(note);}
   const href=HazzardEvidence.questionURL(item.questionId)+'&answerHighlight='+encodeURIComponent(item.id);
   const open=notebookQuoteActions(go,text,item.text,href,
     ()=>{rememberNotebookRow(li,chapter,item.id,'answer');router.go(href);});
  const snippet=String(shown||'').replace(/\s+/g,' ').trim().slice(0,40);
  remove.textContent='×';remove.setAttribute('aria-label','Remove highlight'+(snippet?': '+snippet:''));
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
   li.append(go,open,remove);return li;
}
 function notebookPlaceRow(bm,ch,onCountChange){
  const li=notebookElement('li','nb-item nb-place-row'),go=notebookElement('button','nb-quote'),del=notebookElement('button','nb-remove','×');
  const isTable=bm.kind==='table',snippet=String((isTable?tableDisplayTitle(bm):bm.snippet)||'');
   let fullText=snippet||'Saved place';
    let preview=cleanNotebookSnippet(snippet).replace(/^(\S+(?: \S+){0,7}?) \1(?=\s|[.,;:!?]|$)/iu,'$1');
  // Saved reading places have historically stored only the first 100 characters.
  if(!isTable&&snippet.length===100&&!/\s$/u.test(snippet))preview=preview.replace(/\s+\S+$/u,'')+'…';
  const text=notebookElement('span','nb-quote-text');
  setNotebookPreview(text,preview||'Saved place');
   go.type=del.type='button';go.append(text);go.dir='auto';li.dataset.bookmarkAt=String(bm.at);
  if(!isTable&&bm.unit&&preview&&preview.length<50){
    const chapter=bm.targetChapter||bm.chapter;
    const article=chapter===cid&&readingPage?Promise.resolve(copy):chapterArticle(chapter,true);
    article.then(root=>{
      const headings=[...root.querySelectorAll('h1,h2,h3,h4,h5,h6')].filter(el=>cleanNotebookSnippet(el.textContent)===preview);
      const passage=headings.length===1&&headings[0].nextElementSibling;
      if(passage?.matches('p:not([data-reader-metadata])')){
        const context=cleanNotebookSnippet(passage.textContent);
         if(context){
           fullText=snippet+' — '+context;
           setNotebookPreview(text,preview+' — '+context);
           if(go.getAttribute('aria-expanded')==='true')text.textContent=fullText;
         }
      }
    }).catch(()=>{});
  }
  const label=isTable?'saved table':'saved place',placeSnippet=(snippet||label).replace(/\s+/g,' ').trim().slice(0,40);
  del.setAttribute('aria-label','Remove '+label+': '+placeSnippet);
  const signature=HazzardStorage.removals.bookmarkSignature(bm),same=x=>HazzardStorage.removals.bookmarkSignature(x)===signature;
   const destination=current=>isTable?'?'+current.route+'&savedTable='+current.tableId:
     '?chapter='+encodeURIComponent(bm.targetChapter||current.chapter)+(bm.readingLayout==='quick'?'&focus=revision':bm.readingLayout==='full'?'&focus=full':'')+'#bm-'+current.at;
   const open=notebookQuoteActions(go,text,()=>fullText,destination(bm),()=>{
    const current=readJSON(BOOKMARK_KEY,[]).find(same);
    if(!current){notebookStatus('This bookmark is no longer saved.');return;}
    rememberNotebookRow(li,ch,String(current.at),'place');
     if(isTable&&/^(?:\d+s?|laws?|articles|bank)$/.test(new URLSearchParams(current.route).get('chapter'))){
       const url=new URL('?'+current.route+'#table-at-'+current.tableId,location.href);
       router.go(url.href).then(()=>{
         if(location.href!==url.href)return;
         const table=tableById(mcq?.active?$('#mcqViewport'):copy,current.tableId);
         if(!table)return;
         if(table.matches('img'))openZoom(table);
         else showTable(table);
       });
     }else if(isTable)router.go(destination(current),{state:{fromTableNotebook:true}});
     else router.go(destination(current));
   });
  del.onclick=()=>{
    const prior=readJSON(BOOKMARK_KEY,[]),present=prior.some(same),again={...bm,at:Date.now()},next=present?prior.filter(x=>!same(x)):[again,...prior];
    if(!writeJSON(BOOKMARK_KEY,next)){notebookStatus('The '+label+' could not be changed.');return;}
     if(!present){li.dataset.bookmarkAt=String(again.at);open.href=destination(again);}
    li.classList.toggle('nb-removed',present);go.disabled=present;del.textContent=present?'Undo':'×';del.setAttribute('aria-label',(present?'Undo remove ':'Remove ')+label+': '+placeSnippet);syncBookmark();paintTableBookmarks();onCountChange(present?-1:1);li.dispatchEvent(new Event('notebook-count',{bubbles:true}));showSaved(present?'✓ Removed':'✓ Saved');
  };
   li.append(go,open,del);return li;
}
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
  if(ch)return [ch,q.chapterTitle||ch];
  return ['unassigned','Questions without a chapter'];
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
    const list=notebookElement('ul','rows nb-answer-rows');
    for(const mark of marks)list.append(notebookAnswerRow(mark,group,q));
    block.append(list);
  }
  return block;
}
function notebookCountText(n,singular){return n+' '+singular+(n===1?'':'s');}
async function loadNotebookChunks(ids){
  const keys=[...new Set(ids.filter(id=>/^mcq-[a-f0-9]{24}$/.test(id)).map(id=>id.slice(4,6)))];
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
            appendEntry(g,notebookSource(v.ch,m),notebookHighlightRow(v.ch,m));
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
}
function restoreNotebookSnapshot(snap){
  if(!snap)return;
  const pane=$('[data-pane="notebook"]');
  const surface=snap.surface||{scrollTop:snap.surfaceY,details:Object.fromEntries((snap.panelOpenDetails||[]).map(id=>[id,true]))};
  HazzardScreenResume.restoreSurface(pane,surface);
  if(snap.notebookRow&&!history.state?.notebookRow){
    history.replaceState({...history.state,notebookRow:snap.notebookRow},'');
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
     const changed=notebookElement('details','nb-text-changed'),changedTitle=notebookElement('summary'),
       changedRows=notebookElement('ul','rows nb-chapter-marks');
     changed.hidden=true;changed.append(changedTitle,changedRows);
     for(const v of g.views.sort((a,b)=>Number(a.ch!==g.id)-Number(b.ch!==g.id))){
      const view=notebookElement('div');view.dataset.notebookView=v.ch;box.append(view);
      let loaded=false;
      const fill=()=>{
        if(!box.open||loaded||!view.isConnected)return;
         loaded=true;fillNotebookHighlights(view,v,delta=>{placeCount+=delta||0;count();},ticket,changedRows).then(()=>{
           changed.hidden=!changedRows.childElementCount;
           changedTitle.textContent='Text changed since you highlighted ('+changedRows.childElementCount+')';
         });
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
     box.append(qWrap,changed);
    box.addEventListener('toggle',()=>{count();fillQuestions();});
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
  let summaryContext=cachedNotebookSummary;
  if(needsAsync&&!summaryContext){
    host.style.minBlockSize='0';
    try{summaryContext=cachedNotebookSummary=await HazzardStudyHome.reviewContext();}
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
const clinicalAliases = {
  'פצעי לחץ':'pressure injuries','אי ספיקת לב':'heart failure','יתר לחץ דם':'hypertension',
  'אי נקיטת שתן':'urinary incontinence','אוסטאופורוזיס':'osteoporosis',
  cam:'confusion assessment method',tug:'timed up and go',dlb:'dementia with lewy bodies',fim:'functional independence measure',
  aredia:'pamidronate'
};
let librarySearch,chapterListY=null;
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
  const literal=query.toLowerCase(),alias=clinicalAliases[literal],words=literal.split(' ');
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
    const titleHit=hits=>query&&hits[0].label.toLowerCase().includes(query)?1:0;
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
          const snippet=notebookElement('span','search-snippet');snippet.dir=snippetDirection(row.text);
          const {at,length}=row.hit,text=row.text;
          if(row.tableCaption){
            snippet.classList.add('search-table-caption');
            snippet.textContent=text;
          }else{
            const start=Math.max(0,at-14),end=Math.min(text.length,at+length+110);
            snippet.append((start?'…':'')+text.slice(start,at),notebookElement('mark','',text.slice(at,at+length)),
              text.slice(at+length,end)+(end<text.length?'…':''));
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
   const match=libraryMatcher(query,true),rows=[],seen=new Set(),problems=[];
   const bookOrder=(a,b)=>Number(!/^\d+$/.test(a))-Number(!/^\d+$/.test(b))||String(a).localeCompare(String(b),'en',{numeric:true});
   const relevance=row=>row.hit.exact?(row.heading?0:1):row.heading?2:row.number?3:4;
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
    return {chapter,label:/^H\d+s$/.test(entry.number)?entry.title:notebookTitle(chapter)};
  };
  const sources=[];
  const load=(name,fn)=>sources.push(Promise.resolve().then(fn).catch(()=>problems.push(name+' unavailable.')));
  if(wants('summary')||wants('book')){
    for(const entry of orderedChapters){
      const text=searchLabel(entry),base=String(entry.number),study=base==='law'?'laws':base==='articles'?base:base+'s';
      const queryHit=chapterOnly&&base===String(Number(chapterNumber))?libraryMatcher(base,false)(text,true):match(text,true);
      const exactNumber=chapterOnly&&base===String(Number(chapterNumber));
      if(!queryHit||chapterOnly&&!exactNumber)continue;
      const useSummary=wants('summary')&&manifestChapters.some(e=>String(e.number)===study);
      if(useSummary||wants('book')){
        add({...place(entry),text,hit:exactNumber?{...queryHit,exact:true}:queryHit,heading:true,source:useSummary?'Summary':'Book',href:'?chapter='+encodeURIComponent(useSummary?study:base)});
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
        add({...info,text,hit:match(text,heading)||hit,heading,number:table||kind==='number',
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
    for(const {item,fields} of await bankSearchIndex()){
      if(ticket!==searchTicket)return;
      let best=null;
      for(const text of fields){
        const hit=match(text);
        if(hit&&(!best||best.hit.partial&&!hit.partial||!hit.partial&&hit.exact&&!best.hit.exact))best={text,hit};
        if(best?.hit.exact)break;
      }
      if(!best)continue;
      const [chapter,groupLabel]=notebookQuestionGroup(item,new Set(),new Map());
      const harrison=/^ima-harrison-(\d+e)-ch(\d+)$/i.exec(chapter);
      const label=harrison&&!item.chapterTitle?'Harrison '+harrison[1]+' · Ch. '+harrison[2]:groupLabel;
      const exam=item.kind==='past';
      add({...best,chapter,label,source:'Question',exam,title:exam?HazzardMCQ.sourceLabel(item):'',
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
    for(const part of parts){
      const left=Math.max(lo,part.start),right=Math.min(hi,part.end);
      if(part.wrapped||left>=right||!HazzardChapterContent.isProseNode(part.node)||part.node.parentElement?.closest('[data-marked]')){after.push(part);continue;}
      let node=part.node;
      if(left>part.start){after.push({node,start:part.start,end:left});node=node.splitText(left-part.start);}
      after.push({node,start:left,end:right,wrapped:true});
      if(right<part.end)after.push({node:node.splitText(right-left),start:right,end:part.end});
      const span=document.createElement('span');span.className='hl-range';span.draggable=false;
      span.dataset.range=id;span.dataset.marked=colour;span.style.setProperty('--mark-colour','var(--hl-'+colour+')');
      node.replaceWith(span);span.append(node);spans.push(span);
    }
    pieces.set(original,after);k=next;
  }
  return spans;
}
window.HazzardHighlighter={disableTextDrag,textIndex,wrapIndexRange,sentences,paintFlashcardMarks};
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
  return p<0?null:{start:haystack.map[p],end:haystack.map[p+normalized.text.length-1]+1,relocated:true};
}
function placeRange(id,m,ix,pieces){
  let resolved=resolveRangeInIndex(m,ix,cid,unitMap,highlightAliases);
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
    const chosen=group.find(i=>i.kind==='ranges'&&!reusedIds.has(i.id)&&window.HazzardFlashcards?.hasHighlight(HazzardFlashcards.highlightId(cid,'ranges',i.id)))
      ||group.find(i=>i.kind==='ranges'&&!reusedIds.has(i.id));
    const fields={colour:strokeColour};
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
  const consumedFlashIds=new Set(plan.consumed.map(i=>HazzardFlashcards.highlightId(cid,i.kind,i.id)));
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
        if(!after[kind]?.[id])removedCards.push(HazzardFlashcards.highlightId(after.chapterId,kind,id));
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
  if(localStorage.getItem(HazzardFlashcardStore.KEY))HazzardFlashcards.askKeep(removedCards);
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
  return HazzardFlashcards.highlightId(ch,kind,id);
}
function paintFlashcardMarks(root){
  if(!root)return;
  root.querySelectorAll('[data-has-flashcard]').forEach(n=>delete n.dataset.hasFlashcard);
  if(!localStorage.getItem(HazzardFlashcardStore.KEY))return;
  const records=HazzardFlashcards.progress().cards;
  for(const n of root.querySelectorAll('[data-mark-key],[data-prior-excerpt] [data-answer-highlight]')){
    const kind=n.dataset.answerHighlight?'answer':n.dataset.recordKind||(n.dataset.range?'ranges':'marks');
    const id=n.dataset.markKey||n.dataset.answerHighlight;
    if(HazzardFlashcards.hasHighlight(linkedCardId(kind,id),records))n.dataset.hasFlashcard='';
  }
}
function syncCardButton(kind,id){
  const button=$('#markAddCard'),added=HazzardFlashcards.hasHighlight(linkedCardId(kind,id));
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
  await HazzardFlashcards.addHighlight(key,passage);
  if(activeMark===active){syncCardButton(kind,id);positionMarkBar();}
}
$('#markAddCard').onclick=()=>addMarkCard().catch(error=>flash(error.message,6000));
function refreshCardMarks(){
  if(!window.HazzardFlashcards)return;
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
  if(n?.nodeType!==3||!HazzardChapterContent.isProseNode(n)||n.parentElement.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),button,a.pg,a[data-standalone-link],summary')||!n.length)return null;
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
installSavedHighlightPaint(document.querySelector('main'));
function cancelPenGesture(){stopStroke();}
const readerInputState={stroke:null,get mark(){return activeMark;}};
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
    if(!root||panel.open||currentView!=='reader'||event.target.closest('button,input,textarea,select,summary,img,svg,a.pg,a[data-standalone-link],[data-reader-metadata]:not([data-reader-metadata="point-label"]):not([data-reader-metadata="cram-panel"])'))return;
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
let zs={scale:1,x:0,y:0,base:1},zEl=null,closingZoomPlace=null,zoomPlace=null,printedZoomId=null;const zPtr=new Map();let zLastTap={t:0,x:0,y:0},zPrev=null;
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
   printedZoomId=isTable?record.tableId:null;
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
     history.pushState({...history.state,hazzardZoom:1},'');
  }catch{}
}
window.HazzardOpenZoom=openZoom;
function closeZoom(fromPop){
  if(!zoom.open)return;
   const place=zoomPlace;zoomPlace=null;
   zoom.close();zPtr.clear();printedZoomId=null;
   restoreViewerPlace(place);
   if(place?.url===location.href)closingZoomPlace=place;
  if(!fromPop&&!closeSavedTableRoute()){
    if(history.state?.hazzardZoom)history.back();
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
addEventListener('popstate',()=>{if(zoom.open)closeZoom(true)});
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
  return table.previousElementSibling?.querySelector('.open-table')||
    table.parentElement.previousElementSibling?.querySelector('.open-table')||table;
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
function addTableControls(table,root,chapter,route,title,kind,counts){
  if(tableRecords.has(table))return;
  const scan=kind==='scan';
  const wrap=table.parentElement;
  const above=wrap.matches('.table-wrap,figure,.mcq-lab-scroll')?wrap.previousElementSibling:table.previousElementSibling;
  const boldCaption=above?.matches('p')&&tableText(above.firstElementChild)===tableText(above)&&above.firstElementChild?.matches('strong');
  const caption=tableText(scan?table.closest('figure')?.querySelector('figcaption'):table.caption)
    ||tableText(boldCaption||above?.matches('.book-caption,h2,h3,h4,h5,h6,caption,figcaption')||/^table\s+[\d.-]/i.test(tableText(above))?above:null)
    ||tableText(wrap.closest('.study-numbers')?.querySelector(':scope > summary'));
  const he=chapter==='law'||table.closest('[lang]')?.lang==='he';
  const fallback=scan?table.alt:(he?'טבלה':'Table')+' '+(counts.size+1);
  const privateTable=table.closest('.private-study-note,.private-note,.private-table-scroll')||route.q?.startsWith('pq-');
  const identity=scan?(table.dataset.src||table.getAttribute('src')):JSON.stringify([...table.rows].map(row=>[...row.cells].map(cell=>{
    const clone=cell.cloneNode(true);
    clone.querySelectorAll('[data-reader-metadata],button,.point-badge,.exam-count').forEach(el=>el.remove());
    return tableText(clone);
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
     if(node.matches('.book-caption,figcaption')||/^table\s+\d[\d.-]*/i.test(tableText(node))){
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
    const context=/^(?:\d+|law|articles)$/.test(chapter)?notebookTitle(chapter):'';
   const suppliedTitle=title&&tableDisplayTitle(record);
     tableHeadings.set(table,{chapter:context,caption:privateTable?fallback:scan?caption||fallback:
       (namedCaption&&captionText)||suppliedTitle||comparison||captionText||caption||fallback});
    if(!scan&&wrap.closest('.study-numbers')){
      table.classList.add('key-number-cards');
      const headings=[...table.tHead?.rows[0]?.cells||[]];
      const askedColumn=headings.find(cell=>/^(?:Asked\?|נשאל)$/u.test(tableText(cell)));
      if(askedColumn){
        askedColumn.classList.add('numbers-original-years');
        for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
          const cell=row.cells[askedColumn.cellIndex],value=row.cells[askedColumn.cellIndex-1],text=tableText(cell);
          if(!cell||!value)continue;
          cell.classList.add('numbers-original-years');
          const years=text.split(/[,،]/u).map(part=>part.match(/20\d{2}/g)?.sort().reverse().join('–')).filter(Boolean).sort().reverse();
          if(!years.length)continue;
          const label=document.createElement('small'),digits=document.createElement('bdi');
          label.className='reading-row-year';label.dataset.readerMetadata='table';label.dir=he?'rtl':'ltr';
          digits.dir='ltr';digits.textContent=years.join(', ');
          label.append(he?'נשאל: ':'Asked in ',digits);value.append(label);
        }
      }
      if(headings.filter(cell=>!cell.matches('.numbers-original-years,.reading-source-former')).length<=2){
         table.classList.add('card-single-field');
      }
    }
   if(!scan)phoneTableRows(table,Boolean(route.concept)||chapter==='16'&&table.tHead?.rows[0]?.cells[1]?.textContent.trim()==='Representative NH problems');
  if(wrap.matches('.table-wrap[aria-label="Table"]'))wrap.setAttribute('aria-label',record.title);
   const bar=document.createElement('div');
   bar.className='table-actions';bar.dataset.readerMetadata='table';
   const displayCaption=tableHeadings.get(table).caption;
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
     open.setAttribute('aria-label',openLabel);open.onclick=()=>showTable(table);
     bar.append(open);
   }
   bar.append(tableBookmarkButton(record,he));
  if(!scan&&!root.matches('#copy')&&!wrap.matches('.mcq-lab-scroll,.private-table-scroll')){
    const scroll=document.createElement('div');scroll.className='table-content-scroll';
    table.before(bar,scroll);scroll.append(table);
  }else table.before(bar);
}
function mountTables(root,chapter,route,title,kind='table',reopen=true){
  if(!root)return;
  const base=notebookBaseChapter(chapter),group=/^(?:\d+|law|articles)$/.test(base)?base:'unassigned';
  const counts=new Map();
  for(const table of root.querySelectorAll(kind==='scan'?'img[alt]':'table')){
    if(kind==='scan'&&!/^table\b/i.test(table.alt))continue;
    if(root===copy&&!HazzardChapterContent.isProseNode(table))continue;
    addTableControls(table,root,group,route,title,kind,counts);
  }
  if(reopen)reopenSavedTable(root,route);
}
window.HazzardTables={
  mount:mountTables,
  question(root,q){
    const chapter=q.law?'law':(q.chapter||q.sourceType==='Article'&&'articles');
    const route={chapter:'bank',q:q.id},stem=root?.querySelector('.mcq-stem');
    const lab=stem?.querySelector('.mcq-lab-scroll');
    mountTables(stem,chapter,route,lab?.getAttribute('aria-label'),'stem',false);
    mountTables(root?.querySelector('.mcq-explanation'),chapter,route,null,'table',false);
    if(root)reopenSavedTable(root,route);
  }
};
const tableWidths=new ResizeObserver(entries=>{
  const widths=new Map();
  for(const {target} of entries){
    const wrap=target.closest('.table-wrap');
    if(wrap&&!widths.has(wrap))widths.set(wrap,{view:wrap.clientWidth,content:wrap.scrollWidth});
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
   setTableLayout(visit?.layout||(phoneTables.matches?'cards':'grid'),visit?.scale);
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
      const button=document.createElement('button');button.type='button';button.className='printed-table-link';
      button.textContent='Open printed '+label;button.dataset.readerMetadata='table';button.onclick=()=>openZoom(scan);
      figure.classList.add('printed-table-source');figure.append(button);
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
   if(table.classList.contains('phone-records')&&phoneTables.matches)return;
  showTable(table);
});
const lawCitationSize=new ResizeObserver(entries=>{
  for(const {target} of entries){
    for(const link of target.querySelectorAll('.section-sources a[href],.reading-sources a[href],.law-sources a[href],a.cite-line,a.pg-cite')){
      if(!HazzardChapterContent.isProseNode(link)||link.dataset.fullCitation||!link.clientWidth||link.scrollWidth<=link.clientWidth+1)continue;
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
  for(const wrap of copy.querySelectorAll('.table-wrap'))nearbyTables.observe(wrap);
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
    const [,{stats,evidence,law,articles,examShares,examShareOrder}]=await Promise.all([HazzardLoadScript('js/stats.js'),HazzardStudyHome.libraryStats()]);
    if(currentView!=='library')return;
    const model=HazzardStats.model(stats),weak=chapterSort==='weak',weakItems=[];
    $('#library').toggleAttribute('data-weakest',weak);
    if(weak){
      $('#chapterSortStatus').hidden=model.ready;
      $('#chapterSortStatus').textContent=model.ready?'':'Question history unavailable.';
    }
    for(const row of rows){
      const key=row.dataset.chapterRow;
      const measured=HazzardStats.chapterMeasure(key,evidence,model,law,articles);
      const firstTry=HazzardStats.firstTry(measured);
      const status=row.querySelector('.library-status');
      const n=measured.ids.filter(id=>evidence.questions[id]).length;
      const accuracy=model.ready&&firstTry.enough?' · '+firstTry.label:'';
      status.textContent=weak
        ? 'Chapter past exams · '+measured.answered+' / '+measured.total+' answered'+accuracy
        : [n?n+' exam question'+(n===1?'':'s'):'',model.ready&&firstTry.enough?firstTry.label:''].filter(Boolean).join(' · ');
      const ring=row.querySelector('.chapter-row-context');
      ring.style.setProperty('--chapter-progress',String(measured.total?100*measured.answered/measured.total:0));
      ring.title=measured.answered+' of '+measured.total+' exam questions answered';
      const weakHere=model.ready&&firstTry.enough&&firstTry.percent<80;
      row.toggleAttribute('data-weak',weakHere);
      row.querySelector('.chapter-name').setAttribute('aria-label','Read '+row.querySelector('.chapter-row-title').textContent+(weakHere?', below 80% right first time':''));
      row.hidden=weak&&!rankedChapterId(key);
      if(weak&&!row.hidden)weakItems.push({row,id:key,answered:measured.answered,clean:measured.clean});
    }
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
function markDefaultDisclosures(root=copy){
  if(!root)return;
  for(const d of root.querySelectorAll('details')){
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
  for(const [fold,key] of keys)if(isStudyCheck(fold))fold.open=Boolean(choices[key]);
}
addEventListener('hazzard-review-day',()=>restoreStudyChecks(copy));

function restoreRevisionDisclosures(root,revision){
  const choices=revision?HazzardScreenResume.get('revision:'+root.dataset.chapterId):null;
  for(const [fold,key] of disclosureKeyMap(root)){
    if(isRevisionFold(fold)&&!isStudyCheck(fold))fold.open=choices?.[key]??
      (fold.dataset.defaultOpen==='1'||revision&&fold.hasAttribute('data-revision-default-open'));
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
      if(d.open!==open)d.open=open;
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
  const text=document.createElement('span');text.id='resumeNotice';text.setAttribute('role','status');text.textContent='Back where you left off.';
   document.getElementById('resumeNotice')?.remove();
   if(cid==='drugs'){
     text.className='drug-resume-notice';
     copy.querySelector('#drugResults')?.before(text);
     return;
   }
  // Only when the restore moved the page well away from where it opens; it sits in the reading bar, never over text.
  setTimeout(()=>{
    if(readerScroll.scrollTop<readerScroll.clientHeight)return;
    const edge=$('#readerActions #edgeSections');
    if(edge)edge.after(text);else readerActions.append(text);
    const drop=()=>{text.remove();readerScroll.removeEventListener('scroll',onScroll);};
    const from=readerScroll.scrollTop,onScroll=()=>{if(Math.abs(readerScroll.scrollTop-from)>readerScroll.clientHeight/2)drop();};
    text.addEventListener('click',drop);readerScroll.addEventListener('scroll',onScroll,{passive:true});
    setTimeout(drop,4000);
  },160);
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
function openNotebookBookmark(place){
  const matches=unit=>!place.snippet||highlightText(unit).startsWith(place.snippet);
  let unit=unitMap.get(place.unit);
  if(!unit||!matches(unit)){
    const found=place.snippet?[...unitMap.values()].filter(matches):[];unit=found.length===1?found[0]:null;
  }
  if(!unit||!showNotebookArrival(unit.parts,place.snippet))goToPlace(place);
}
// The saved sentence of a place: its unit when the unit still holds the saved snippet,
// otherwise the one unit whose text starts with that snippet (a rewrite moved it).
function placeUnit(p){
  if(!p?.snippet)return null;
  const holds=u=>u&&highlightText(u).slice(0,100)===p.snippet&&u.parts.some(x=>x.isConnected&&x.textContent.trim());
  const own=p.unit&&unitMap.get(p.unit);
  if(holds(own))return own;
  const found=[...unitMap.values()].filter(holds);
  return found.length===1?found[0]:null;
}
function goToPlace(p,exact=false){
  if(!p)return;
  landingUntil=performance.now()+500;setHeaderHidden(exact&&p.topBarHidden===true);
  // The ratio can change when fonts, media, a dock or a hidden header settle. Reuse the actual saved
  // text range (including its offset within the sentence), as Back already does.
  if(exact&&p.readingAnchor&&restoreReadingReturn(p.readingAnchor))return;
  if(exact&&Number.isFinite(p.readerY)&&p.readerY>=0){
    readerScroll.scrollTop=p.readerY;
    landedScrollTop=readerScroll.scrollTop;
    const here=anchorUnit();
    if(p.snippet&&here&&here.id===p.unit&&highlightText(here).slice(0,100)===p.snippet)return;
  }
  if(exact&&Number.isFinite(p.ratio)){
    readerScroll.scrollTo(0,p.ratio*(readerScroll.scrollHeight-readerScroll.clientHeight));
    landedScrollTop=readerScroll.scrollTop;
    // Same layout: the percentage lands on the saved sentence and is kept (it is the more precise).
    // Changed layout (a rewrite, another screen width): go to the saved sentence instead.
    if(!p.snippet)return;
    const here=anchorUnit();
    if(here&&highlightText(here).slice(0,100)===p.snippet)return;
    const target=placeUnit(p);
    if(!target||target===here)return;
    const el=target.parts.find(x=>x.isConnected&&x.textContent.trim());
    revealReading(el,{block:'start'});
    const delta=el.getBoundingClientRect().top-(readingTopEdge()+8);
    if(Math.abs(delta)>1)readerScroll.scrollBy(0,delta);
    landedScrollTop=readerScroll.scrollTop;
    return;
  }
  const u=p.snippet?placeUnit(p):(p.unit&&unitMap.get(p.unit)),el=u&&(u.parts.find(x=>x.isConnected&&x.textContent.trim()));
  if(el){
    revealReading(el,{block:'start'});
    const delta=el.getBoundingClientRect().top-(readingTopEdge()+8);
    if(Math.abs(delta)>1)readerScroll.scrollBy(0,delta);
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
  const h=Math.round(entryH);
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
  const modalSheet=panel.open&&panel.getAttribute('aria-modal')==='true';
  chapterHeader.classList.toggle('is-collapsed',topHidden);
  if(chapterHeader.inert!==(modalSheet||topHidden))chapterHeader.inert=modalSheet||topHidden;
  // Only these controls move. A body class restyles the open book on a swipe.
  for(const node of [$('#mcqViewport'),findBar,$('#fastScroll'),$('#chapterCompanion'),$('#readerSectionOutline')]){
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
  if(delta>0&&!root&&now>scrollIntentUntil&&!touchActive&&!nativeScrollTouch&&(scroller!==readerScroll||now<landingUntil))return;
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
    if(panel.open&&panel.dataset.primary!=='true'){
      const pane=panel.querySelector(':scope > [data-pane]:not([hidden])');
      return pane?{el:pane,root:false}:null;
    }
    const sc=currentPrimaryScroller();
    if(sc?.matches('#statsViewport,#mcqViewport.is-directory')||sc===readerScroll&&cid==='drugs')return null;
    if(sc?.id==='mcqViewport'&&(sc.hasAttribute('data-timed-exam')||sc.querySelector('[data-unavailable-question]')||sc.querySelectorAll('.mcq-question[data-bank-id]').length===1))return null;
    return sc?{el:sc,root:sc===document.scrollingElement}:null;
  }
  function fastScrollMetrics(target){
    if(!target)return null;
    const {el,root}=target;
    const extent=el===readerScroll?readerScrollExtent:null;
    const scrollH=extent?.height??(root?document.documentElement.scrollHeight:el.scrollHeight);
    const viewH=extent?.viewport??(root?(window.visualViewport?.height||window.innerHeight):el.clientHeight);
    const maxY=Math.max(0,scrollH-viewH);
    if(maxY<120||scrollH<=viewH*1.35)return null;
    const y=Math.max(0,Math.min(maxY,root?window.scrollY:el.scrollTop));
    return {el,root,maxY,y,ratio:y/maxY,viewH,scrollH};
  }
  function syncFastScroll(){
    const target=fastScrollTarget(),m=fastScrollMetrics(target);
    const reading=target?.el===readerScroll&&/^\d+s?$|^laws?$|^articles$/.test(cid);
    fastScroll.classList.toggle('reading-scroll-tools',reading);
    fastScroll.classList.toggle('notebook-scroll-tools',target?.el?.dataset.pane==='notebook');
    if(!m){fastScroll.hidden=true;fastScroll.classList.remove('is-visible');return;}
    fastScroll.hidden=false;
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
      const target=fastScrollTarget();
      if(!target)return;
      const src=event.target;
      if(target.root){if(src!==document&&src!==window&&src!==document.scrollingElement)return;}
      else if(src!==target.el)return;
      clearTimeout(fastScrollHideTimer);
      fastScroll.classList.remove('is-visible');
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
    if(fastScroll.hidden)return;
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
    if(m.root)window.scrollTo(0,nextY);else m.el.scrollTop=nextY;
    showFastScroll();
  }
  document.addEventListener('scroll',showFastScroll,{capture:true,passive:true});
  window.addEventListener('scroll',showFastScroll,{passive:true});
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
    expectUserScroll();if(m.root)window.scrollTo(0,0);else m.el.scrollTop=0;
    setHeaderHidden(false);showFastScroll();
  };
  $('#fastScrollBottom').onclick=()=>{
    const m=fastScrollMetrics(fastScrollTarget());if(!m)return;
    expectUserScroll();if(m.root)window.scrollTo(0,m.maxY);else m.el.scrollTop=m.maxY;
    showFastScroll();
  };
}
// Horizontal swipe left/right on a chapter page to switch between Read, Study and Questions.
{
  let tabSwipe=null;
  document.addEventListener('touchstart',e=>{
    tabSwipe=null;
    if(e.touches.length!==1||currentView!=='reader'||!readingPage||panel.open||$('#statsViewport')||document.querySelector('dialog[open],#mcqViewport[data-timed-exam]:not([hidden])')||!findBar.hidden||!examBar.hidden||!markBar.hidden)return;
    if(readerInputState.stroke?.selecting||document.body.classList.contains('marking')||browserSelectsReaderText())return;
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
function refreshSavedPlaces(){if(panel.open&&panel.dataset.currentPane==='notebook')renderNotebook();syncBookmark();refreshResume()}
addEventListener('storage',e=>{if(e.key===BOOKMARK_KEY||e.key===null){refreshSavedPlaces();paintTableBookmarks();}});
addEventListener('pageshow',e=>{if(e.persisted)refreshSavedPlaces()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refreshSavedPlaces()});
// Home follows the last chapter actually read, across chapters.
function resumeTodayBonus(){
  const visit=tabVisits.bonus,batch=visit?.state?.bonusBatch;
  return batch?.day===HazzardReview.day()&&batch.ids.some(id=>!batch.answers[id]?.checked)&&openTabVisit(visit);
}
function paintTodayProgress(daily){
   const left=daily?.left??null;
   const done=left===0;
   const label=left===null?'Questions could not load':done&&daily.total?'Done · '+daily.right+' / '+daily.total+' right':left+(left===1?' question left':' questions left');
  for(const link of $$('[data-review-link]')){
    const count=link.querySelector('[data-practice-due]');
    if(count.textContent!==label)count.textContent=label;
    link.classList.toggle('nothing-due',done);
  }
  const answered=$('#homeAnsweredToday');
  answered.hidden=!daily?.answered;
  const dayLabel=answered.hidden?'':'All practice today · '+daily.answered+' answered';
  if(answered.textContent!==dayLabel)answered.textContent=dayLabel;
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
    if($('#desk').hidden&&(!panel.open||panel.dataset.currentPane!=='practice'))return;
    todayProgressLoad??=Promise.all([HazzardStudyHome.catalog(),HazzardMCQ.loadAliases()])
      .then(([items])=>HazzardMCQ.publishTodayProgress(items))
      .catch(()=>paintTodayProgress(null)).finally(()=>{todayProgressLoad=null;});
  }catch{paintTodayProgress(null);}
}
for(const eventName of ['hazzard-reader-ready','focus','pageshow','hazzard-review-day','hazzard-practice-settings-change','hazzard-review-change','hazzard-bad-change','hazzard-plan-change'])addEventListener(eventName,scheduleReviewRefresh);
addEventListener('storage',event=>{if(!event.key||[HazzardReview.KEY,HazzardMCQ.KEY,HazzardMCQ.LOG_KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.SETTINGS_KEY,HazzardMCQ.CURSORS_KEY].includes(event.key))refreshReview();});

function refreshResume(){
  if($('#desk').hidden)return;
  const readingPlace=readJSON(PLACE_KEY,{}),last=readingPlace.last;
  const chapterExists=id=>/^(?:\d+s?|laws?|articles)$/.test(id)&&(!manifestLoaded||manifestChapters.some(c=>String(c.number)===id));
  const places=Object.values(readingPlace.chapters||{}).filter(p=>p?.chapter&&chapterExists(String(p.chapter))).sort((a,b)=>(b.at||0)-(a.at||0));
  const progress=Object.entries(readJSON(READING_KEY,{}).chapters||{}).find(([id,p])=>chapterExists(id)&&(p?.read||p?.ratio>0));
  const saved=last&&chapterExists(last.chapter)?last:places[0]||(progress?{chapter:progress[0]}:null);
  const base=saved?baseChapterId(saved.chapter):chapterExists(lastChapterContext)?baseChapterId(lastChapterContext):null;
  const book=manifestChapters.find(c=>String(c.number)===base);
  const resume=$('#resume'),card=$('.dashboard-resume');card.hidden=!saved;
  if(saved){
     const title=base==='law'?'Israeli law':book?.title||chapterLabel(base),mode=String(saved.chapter)===base?'Book':'Summary';
    const label=card.querySelector('.eyebrow');label.hidden=!/^\d+$/.test(base);
    label.textContent=label.hidden?'':'Chapter '+base+' · '+mode;
    $('#resumeTitle').textContent=title;$('#resumeTitle').hidden=false;
     resume.querySelector('.resume-actions').innerHTML=HazzardIcon('play')+'<span>Resume</span>';
    resume.setAttribute('aria-label','Continue '+title+' ('+mode+')');
    resume.href='?chapter='+encodeURIComponent(saved.chapter)+'&resume=1';
  }
  $('#homeGuide').textContent='How to use this site';
  const shelf=$('#homeRecent'),list=shelf.querySelector('ul'),seen=new Set(saved?[base]:[]),rows=[];
  shelf.querySelector('h2').textContent=saved?'Recently read':'Start with these chapters';
  const suggestions=saved?places:manifestData.order.map(id=>({chapter:String(id)+'s'}));
  for(const {chapter,title} of suggestions){
    if(!chapterExists(chapter))continue;
    const key=baseChapterId(String(chapter));if(seen.has(key))continue;seen.add(key);
    const li=document.createElement('li'),a=document.createElement('a');
    a.href='?chapter='+encodeURIComponent(chapter)+(saved?'&resume=1':'&focus=full');
    a.textContent=key==='law'?'Israeli law':manifestChapters.find(c=>String(c.number)===key)?.title||title||chapterLabel(key);
    li.append(a);rows.push(li);if(rows.length===3)break;
  }
  list.replaceChildren(...rows);shelf.hidden=!rows.length;
  HazzardStudyHome.refresh(manifestChapters,homeReadingKeys);
}
const homeStores=new Set([PLACE_KEY,BOOKMARK_KEY,READING_KEY,HazzardMCQ.KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.LOG_KEY,HazzardMCQ.SETTINGS_KEY,HazzardReview.KEY,HazzardPlan.KEY]);
addEventListener('storage',event=>{if(event.key===null||homeStores.has(event.key))refreshResume()});
for(const name of ['hazzard-review-day','hazzard-review-change','hazzard-bad-change','hazzard-practice-settings-change','hazzard-plan-change','focus'])addEventListener(name,refreshResume);
$('#homeRetry').onclick=refreshResume;
const LAST_BACKUP_KEY='hazzard-last-backup-v1';
const BACKUP_SENT_KEY='hazzard-backup-sent-v1';
const REMIND_KEY='hazzard-backup-reminder-v1', WEEK=7*86400000;
// The last backup, read once for Home's foot row and the Backup card: the more recent of the last sent backup
// and the last saved file, with its kind. Display only: the weekly reminder still counts from the sent date.
function lastBackup(){
  const exported=Number(localStorage.getItem(LAST_BACKUP_KEY))||0,receipt=JSON.parse(localStorage.getItem(BACKUP_SENT_KEY));
  const sent=Number(receipt?.at)||0,at=Math.max(sent,exported);
  return {sent,at,kind:!at?null:sent>=exported?'sent':'file',receipt};
}
function refreshBackupStatus(){
  const link=$('#homeBackup');
  try{
    const {at}=lastBackup(),began=Number($('#desk').dataset.firstActivity),now=Date.now();
    const deferred=Number(localStorage.getItem(REMIND_KEY))||0;
    link.hidden=Number($('#desk').dataset.answered||0)<20||!began||now-began<WEEK||now-Math.max(at,deferred)<WEEK;
    $('#homeBackupLabel').textContent='Back up your progress';
  }catch{link.hidden=false;$('#homeBackupLabel').textContent='Check backup';}
}
refreshBackupStatus();
addEventListener('pageshow',refreshBackupStatus);
addEventListener('hazzard-home-counted',refreshBackupStatus);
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
     const harrison=harrisonLesson(cid),citation=copy.hasAttribute('data-citation-lesson');
     const chapterTitle=harrison?'Harrison 22e · Ch '+harrison:citation?'Harrison citation':base==='law'?'Israeli law':chapter?.title;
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
  const sequence=isStudy?orderedChapters.filter(c=>c.number==='articles'||manifestChapters.some(s=>String(s.number)===(c.number==='law'?'laws':c.number+'s'))):orderedChapters;
  if(currentMode==='questions'||copy.dataset.notLoaded)return;
  const next=sequence[sequence.indexOf(chapter)+1];
   HazzardReading.finish(copy,{next,readButton:readingToggle(cid),
    nextId:next?(isStudy||next.studyOnly?(next.number==='articles'?'articles':next.number==='law'?'laws':next.number+'s'):String(next.number)):''});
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
function previousNotebookValue(key){return localStorage.getItem(key)??HazzardStorage.archivedValues()[key]??null;}
// File backups also preserve unreadable device records verbatim.
function recoveryFileKey(key){
  const match=/^(.+)-unreadable-[0-9-]+$/.exec(key);
  return !!match&&(isNotebookKey(match[1])||deviceFileKeys.has(match[1]));
}
function validDeviceFileValue(key,raw){
  if(typeof raw!=='string')return false;
  // Historical backup files include this opaque device value.
  if(recoveryFileKey(key)||key==='hazzard-cloud-state-v1')return true;
  if(key===LAST_BACKUP_KEY)return /^\d+$/.test(raw);
  if(key===HazzardMCQ.MIGRATION_KEY)return raw==='1';
  if(key==='hazzard-whats-new-seen-v1')return /^v\d+$/.test(raw);
  try{const value=JSON.parse(raw);
    if(key==='hazzard-debug-log-v1')return isRecord(value)&&value.schema===1&&Array.isArray(value.entries);
  }catch{}
  return false;
}
function downloadableNotebook(){
  const file=captureNotebook(true);
  for(const key of Object.keys(localStorage))if(isNotebookKey(key)||deviceFileKeys.has(key)||recoveryFileKey(key))file.storage[key]=localStorage.getItem(key);
  // A draft that cannot be applied goes beside storage, unchanged, so the file still downloads.
  // Restore merges these records along with the saved notebook.
  const pendingNotes=[];
  for(const job of noteDrafts.values()){
    try{
      if(HazzardStorage.blockedKeys().includes(job.storageKey))throw Error('Highlight storage needs recovery.');
      const store=JSON.parse(file.storage[job.storageKey]);
      applyNoteDraft(store,job);file.storage[job.storageKey]=JSON.stringify(store);
    }catch{
      if(job.storageKey===HazzardAnswerHighlights.KEY){
        const rawAns=String(file.storage[job.storageKey]||'');
        let isPack=typeof job.id==='string'&&job.id.startsWith('pq-')||typeof job.prior?.questionId==='string'&&job.prior.questionId.startsWith('pq-');
        if(!isPack){
          try{isPack=String(JSON.parse(rawAns)?.items?.[job.id]?.questionId||'').startsWith('pq-');}
          catch{isPack=true;}
        }
        if(isPack)continue;
      }
      pendingNotes.push({storageKey:job.storageKey,kind:job.kind,id:job.id,note:job.note,at:job.at,prior:job.prior});
    }
  }
  if(pendingNotes.length)file.pendingNotes=pendingNotes;
  const unsaved=mcq?.hasUnsaved?mcq.unsavedData?.():null;
  const errorNotes=HazzardMCQ.failedErrorDrafts;
  if(Object.keys(errorNotes).length)file.unsaved={...unsaved,errorNotes};
  else if(unsaved)file.unsaved=unsaved;
  return file;
}
function captureNotebook(allowUnsaved=false){
  if(mcq?.hasUnsaved&&!allowUnsaved)throw Error('Some changes are not saved yet. Keep this page open.');
  const storage=HazzardStorage.archivedValues();for(const key of Object.keys(localStorage).filter(isNotebookKey).sort()){const raw=localStorage.getItem(key);if(key===HazzardMCQ.SETTINGS_KEY&&!HazzardMCQ.settingsFromRaw(raw))continue;storage[key]=raw;}
  return {format:'hazzard-notebook-backup',version:1,exportedAt:new Date().toISOString(),storage};
}
const sortedNotebookValue=value=>Array.isArray(value)?value.map(sortedNotebookValue):isRecord(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sortedNotebookValue(value[key])])):value;
// Compare notebook values as JSON; serialization order is not a change.
function equalNotebookStorage(a,b){
  const sorted=value=>Array.isArray(value)?value.map(sorted):isRecord(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sorted(value[key])])):value;
  const value=(key,raw)=>{try{return key===CHAPTER_SORT_KEY?raw:JSON.parse(raw)}catch{return raw}};
  const normalized=storage=>Object.fromEntries(Object.keys(storage).sort().map(key=>[key,sorted(value(key,storage[key]))]));
  return JSON.stringify(normalized(a))===JSON.stringify(normalized(b));
}
// Keep raw unreadable preferences in the pre-restore copy, including absent incoming keys.
function restoreNotebookState(){
  const previous=captureNotebook().storage,blocked=new Set(HazzardStorage.blockedKeys()),invalid=[];
  const settingsRaw=localStorage.getItem(HazzardMCQ.SETTINGS_KEY);if(settingsRaw!==null)previous[HazzardMCQ.SETTINGS_KEY]=settingsRaw;
  for(const [key,raw] of Object.entries(previous)){
    if(blocked.has(key))continue;
    try{validateNotebookValue(key,key===CHAPTER_SORT_KEY?raw:JSON.parse(raw));}catch{invalid.push(key);}
  }
  return {previous,invalid};
}
function restoreSummary(invalid,incoming){return invalid.length?' Unreadable saved items (raw text kept in the local snapshot): '+invalid.map(key=>key+(Object.hasOwn(incoming,key)?' (restored)':' (kept; absent from backup)')).join(', ')+'.':'';}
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
// Keep a bounded receipt: one fingerprint per store or saved chapter section.
function backupGroupFingerprints(storage){
  const groups={};
  const put=(key,value)=>{groups[key]=HazzardChapterContent.textKey(JSON.stringify(sortedNotebookValue(value)))};
  const position=place=>{
    const {at,sheetAt,sheetTimes,sheetOpen,sheetClosed,...saved}=place;
    return saved;
  };
  for(const [key,raw] of Object.entries(storage)){
    if(!isNotebookKey(key)||[HazzardMCQ.PLACE_KEY,HazzardMCQ.VIEW_KEY,removals.key].includes(key))continue;
    let value;try{value=JSON.parse(raw)}catch{put(key,raw);continue}
    if(key===PLACE_KEY){
      if(isRecord(value?.last))put('last',position(value.last));
      for(const [chapter,place] of Object.entries(value?.chapters||{})){
        if(!isRecord(place))continue;
        put('place:'+chapter,position(place));
        const open=place.sheetOpen||[],closed=place.sheetClosed||[];
        if(open.length||closed.length)put('sections:'+chapter,[[...open].sort(),[...closed].sort()]);
      }
    }else if(key===READING_KEY&&isRecord(value?.chapters)){
      for(const [id,item] of Object.entries(value.chapters))if(item.read||item.readAt)put('read:'+id,[item.read,item.readAt]);
    }else if(key.startsWith('stage-a-highlights-v1:')&&isRecord(value)){
      const marks=value.marks||{},ranges=value.ranges||{},history=value.history||[];
      if(Object.keys(marks).length||Object.keys(ranges).length||history.length)put(key,{marks,ranges,history});
    }else put(key,value);
  }
  return groups;
}
function backupDate(at){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at);
  const {year,month,day,hour,minute}=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  return {label:day+'.'+month+'.'+year+' '+hour+':'+minute,filename:year+'-'+month+'-'+day+'-'+hour+minute};
}
 let restoredBackupFile=0,exportedBackupFile=0;
 function refreshSentStatus(){
  const node=$('#backupSentStatus');
  if(document.hidden||!settingsParts.get('backup').open||!node.getClientRects().length)return;
  let last='';
  try{
    const {at,kind,receipt}=lastBackup();
    // Changes are counted against the sent backup only, so the count shows only when that is the one on the line.
     if(kind!=='sent'){
       const records=[];
       if(restoredBackupFile)records.push('Backup restored from file dated '+backupDate(restoredBackupFile).label);
       if(exportedBackupFile)records.push('File saved on this device '+backupDate(exportedBackupFile).label);
       if(!records.length)records.push(kind?'Backup file dated '+backupDate(at).label:'No backup yet');
       node.textContent=records.join(' · ');return;
     }
    last='Sent '+backupDate(at).label;
    if(!isRecord(receipt.groups)){node.textContent=last+' · send again to count changes';return}
    const now=backupGroupFingerprints(downloadableNotebook().storage);
    const keys=new Set([...Object.keys(now),...Object.keys(receipt.groups)]);
    let changes=0;for(const key of keys)if(now[key]!==receipt.groups[key])changes++;
    node.textContent=last+' · '+changes+(changes===1?' change':' changes')+' since';
  }catch{node.textContent=last?last+' · change count unavailable':'Check backup status'}
}
settingsParts.get('backup').addEventListener('toggle',refreshSentStatus);
addEventListener('hazzard-storage-status',refreshSentStatus);
addEventListener('storage',refreshSentStatus);
document.addEventListener('reader-route-ready',refreshSentStatus);
document.addEventListener('visibilitychange',refreshSentStatus);
addEventListener('pageshow',refreshSentStatus);
function downloadBackup(file){
  const url=URL.createObjectURL(file),link=document.createElement('a');
  link.href=url;link.download=file.name;panel.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const confirmSent=$('#confirmBackupSent');
let pendingSend=null,exportBusy=false;
function showPendingSend(){
  confirmSent.hidden=!pendingSend;
  if(pendingSend)confirmSent.textContent='I sent '+pendingSend.name;
}
// The confirmed receipt is device-local. Only this tab owns its unconfirmed handoff.
try{
  const saved=JSON.parse(sessionStorage.getItem(BACKUP_SENT_KEY));
  if(saved&&typeof saved.name==='string'&&Number.isFinite(saved.fileAt)&&(isRecord(saved.groups)||isRecord(saved.records))){
    // Older pending files can still be confirmed without copying the large item-by-item receipt.
    pendingSend={name:saved.name,fileAt:saved.fileAt,groups:saved.groups};
  }
}catch{}
showPendingSend();
function recordSentBackup(receipt,message){
  try{
    localStorage.setItem(BACKUP_SENT_KEY,JSON.stringify({at:Date.now(),groups:receipt.groups}));
  }catch{notebookStatus('The sent date could not be saved. Free some space and confirm again.');return false}
  let dateNote='';try{HazzardStorage.setItem(LAST_BACKUP_KEY,String(receipt.fileAt))}catch(error){HazzardHealth.error('last backup save',error);dateNote=' The backup date could not be saved on this phone, so the reminder may still show.';}
  refreshBackupStatus();refreshSentStatus();notebookStatus(message+dateNote);return true;
}
confirmSent.onclick=()=>{
  if(!pendingSend||exportBusy||!recordSentBackup(pendingSend,'Backup marked as sent.'))return;
  pendingSend=null;try{sessionStorage.removeItem(BACKUP_SENT_KEY)}catch{}showPendingSend();
};
 function confirmFailedNotes(send,ids){
  const dialog=$('#backupNoteWarning'),warning=$('#backupNoteQuestion'),proceed=$('#backupNoteProceed');
  warning.replaceChildren(ids.length===1?"A question note didn't save (":"Question notes didn't save (");
  const links=new Map();
  for(const id of ids){
    const link=document.createElement('a');link.href=HazzardEvidence.questionURL(id);link.dir='auto';
    link.textContent='Q…'+id.slice(-8);link.onclick=()=>dialog.close();
    if(links.size)warning.append(', ');warning.append(link);links.set(id,link);
  }
  const action=send?'Send anyway':'Export anyway';
  warning.append('). '+action+'?');proceed.textContent=action;
   proceed.onclick=()=>{dialog.close();exportBackup(send,true)};
  dialog.showModal();
  // Links and confirmation work immediately, including when the catalogue is unavailable.
  HazzardQuestionData.catalog().then(rows=>{
    for(const q of rows){
      const link=links.get(q.id);if(!link)continue;
      if(q.examNumber)link.textContent='Q'+q.examNumber+' · '+HazzardEvidence.sittingLabel(q.t);
      else if(q.q){const stem=String(q.q).replace(/\s+/g,' ').trim();link.textContent=stem.length>60?stem.slice(0,60)+'…':stem;}
    }
  }).catch(()=>{});
}
 function canShareNotebook(){
   return !!navigator.share&&!!navigator.canShare?.({files:[new File(['{}'],'notebook.txt',{type:'text/plain'})]});
 }
 const sendNotebook=$('#sendNotebook');
 sendNotebook.hidden=!canShareNotebook();
 async function exportBackup(send,confirmed=false){
  if(exportBusy)return;
  exportBusy=true;
  const buttons=[$('#backupNotebook'),$('#sendNotebook'),confirmSent];
  for(const button of buttons)button.disabled=true;
  try{
    mcq?.flushErrorRule?.();
    const failed=HazzardMCQ.failedErrorNoteIds;
     if(failed.length&&!confirmed){confirmFailedNotes(send,failed);return}
    if(mcq?.hasUnsaved)try{mcq.save?.()}catch{}
    flushPendingNote();
    const notebook=downloadableNotebook(),at=Date.parse(notebook.exportedAt);
    const kept=(notebook.unsaved?' Some recent practice changes are not saved on this phone yet; the file keeps a separate copy of them.':'')+(notebook.pendingNotes?' '+(notebook.pendingNotes.length===1?'An unsaved note is':notebook.pendingNotes.length+' unsaved notes are')+' kept separately in the file.':'');
    notebook.storage[LAST_BACKUP_KEY]=String(at);
    const stem='hazzard-notebook-'+backupDate(at).filename+'-'+crypto.randomUUID().slice(0,6);
    const json=new Blob([JSON.stringify(notebook,null,2)]);
     if(send){
       // Android Chrome accepts plain text attachments; the notebook payload is still JSON.
       const payload={files:[new File([json],stem+'.txt',{type:'text/plain'})]};
       try{
         if(!navigator.canShare?.(payload))throw Error('File sharing is unavailable. Use Save file.');
         await navigator.share(payload);
       }catch(error){notebookStatus(error.name==='AbortError'?'Sharing canceled.':'Could not share the backup. Use Save file.');return;}
     }else{
       downloadBackup(new File([json],stem+'.json',{type:'application/json'}));exportedBackupFile=at;
       let dateNote='';try{HazzardStorage.setItem(LAST_BACKUP_KEY,String(at))}catch(error){HazzardHealth.error('last backup save',error);dateNote=' The backup date could not be saved on this phone, so the reminder may still show.';}
       refreshBackupStatus();refreshSentStatus();notebookStatus('Backup download requested. Keep the JSON file somewhere safe.'+kept+dateNote);return;
     }
     const operation='Share sheet opened.';
     try{pendingSend={name:stem+'.txt',fileAt:at,groups:backupGroupFingerprints(notebook.storage)}}
    catch{notebookStatus(operation+' The change count could not be recorded.');return}
    showPendingSend();
    try{sessionStorage.setItem(BACKUP_SENT_KEY,JSON.stringify(pendingSend))}
    catch{try{sessionStorage.removeItem(BACKUP_SENT_KEY)}catch{}notebookStatus(operation+' After sending, confirm in this tab before reloading.');return}
    notebookStatus(operation+' After sending the file, confirm below.'+kept);
  }catch(error){notebookStatus(error.message||'The notebook could not be backed up. Please try again.')}
  finally{exportBusy=false;for(const button of buttons)button.disabled=false}
}
$('#backupNotebook').onclick=()=>exportBackup(false);
 sendNotebook.onclick=()=>exportBackup(true);
// Unsaved practice records use the same timestamped merge as their regular stores.
function includeUnsavedPractice(backup,unreadableInFile){
  const drafts=backup.unsaved;
  if(drafts==null)return;
  if(!isRecord(drafts))throw Error('The unsaved practice data could not be read. Keep the backup file.');
  function include(key,value){
    validateNotebookValue(key,value);
    const raw=backup.storage[key];
    let current=null;
    if(raw!==undefined){
      try{const value=notebookValue(key,raw);validateNotebookValue(key,value);current=value;}
      catch{unreadableInFile.add(key);}
    }
    backup.storage[key]=JSON.stringify(mergeNotebookValue(key,current,value));
  }
  if(drafts.answers)include(HazzardMCQ.KEY,{version:1,answers:drafts.answers});
  if(drafts.paper){
    const {settings,paper}=drafts.paper;
    include(HazzardMCQ.PAPER_KEY,{version:1,settings,paper,at:Math.max(paper.at,...Object.values(paper.answers).map(a=>a.at))});
  }
  if(drafts.errorNotes)include(HazzardPlan.KEY,{...HazzardPlan.empty(),errors:drafts.errorNotes});
}
// Apply only to a surviving mark. Missing, changed or newer targets stay in the recovery view.
function restorePendingNotes(notes,storage){
  const kept=[];
  for(const draft of notes||[]){
    if(!draft||typeof draft.note!=='string')throw Error('A pending note could not be read. Keep the backup file.');
    const {storageKey:key,kind,id,prior}=draft;
    const answer=kind==='answer'&&key===HazzardAnswerHighlights.KEY;
    const book=['marks','ranges'].includes(kind)&&/^stage-a-highlights-v1:(?:\d+s?|laws?|articles)$/.test(key);
    let applied=false;
    if((answer||book)&&typeof id==='string'&&Number.isFinite(draft.at)&&draft.at>=0&&Object.hasOwn(storage,key)){
      try{
        const store=JSON.parse(storage[key]);validateNotebookValue(key,store);
        const entries=answer?store.items:store[kind];
        const entry=entries&&Object.hasOwn(entries,id)?entries[id]:null;
        const time=answer?'updatedAt':'at';
        if(entry&&!entry.removed&&(!prior||(entry.text===prior.text&&(kind!=='ranges'||removals.rangeSignature(entry)===removals.rangeSignature(prior))))){
          if((entry.note||'')===draft.note)applied=true;
          else if((entry[time]||0)<draft.at){
            entry.note=draft.note;entry[time]=draft.at;
            validateNotebookValue(key,store);storage[key]=JSON.stringify(store);applied=true;
          }
        }
      }catch{/* Keep the text available when the destination is unreadable. */}
    }
    if(!applied)kept.push(draft);
  }
  return kept;
}
$('#restoreNotebook').onclick=()=>$('#notebookBackupFile').click();
$('#notebookBackupFile').onchange=async event=>{
  const file=event.target.files?.[0];if(!file)return;
  const restoreButton=$('#restoreNotebook');setButtonUnavailable(restoreButton,'Restoring the selected file…');
  notebookStatus('Restoring the selected file…');
  try{
    let backup;try{backup=JSON.parse(await file.text())}catch{throw new Error('This file is not a readable JSON backup. Nothing was restored.')}
    if(backup?.format!=='hazzard-notebook-backup'||backup.version!==1||!isRecord(backup.storage))throw new Error('Choose a Hazzard notebook backup file. Nothing was restored.');
    if(mcq?.hasUnsaved)throw new Error('Some MCQ answers are not saved yet. Save them before restoring a backup.');
    await HazzardMCQ.loadAliases();
    const unreadableInFile=new Set();
    if(backup.pendingNotes!=null&&!Array.isArray(backup.pendingNotes))throw Error('The pending notes could not be read. Keep the backup file.');
    const noteKeys=new Set((backup.pendingNotes||[]).map(n=>n?.storageKey));
    includeUnsavedPractice(backup,unreadableInFile);
    const plan=()=>{
      const {previous:saved,invalid}=restoreNotebookState(),mergedStorage={...saved},changes=[];
      // A complete file can recover appearance after device storage is cleared.
      const hasActiveSaved=Object.entries(saved).some(([k,val])=>{
        if(k===PLACE_KEY)return false;
        if(k===READING_KEY){try{const p=JSON.parse(val);return Object.values(p?.chapters||{}).some(c=>c?.read===true);}catch{return false;}}
        return true;
      });
      const restoreAppearance=Object.hasOwn(backup.storage,LAST_BACKUP_KEY)&&
        !hasActiveSaved&&localStorage.getItem('stage-a-display-v4')===null;
      for(const [key,raw] of Object.entries(backup.storage)){
        if(deviceFileKeys.has(key)||recoveryFileKey(key)){
          if(!validDeviceFileValue(key,raw))throw Error('This backup contains unreadable device settings. Nothing was restored.');
          const existing=localStorage.getItem(key);
          // An import can fill a missing device setting, but never replace a newer local value.
          if(existing===null){saved[key]=null;mergedStorage[key]=raw;}
          else if(key===LAST_BACKUP_KEY&&Number(raw)>Number(existing))mergedStorage[key]=raw;
          else if(key==='hazzard-whats-new-seen-v1'&&Number(raw.slice(1))>Number(existing.slice(1)))mergedStorage[key]=raw;
          continue;
        }
        if(!isNotebookKey(key))throw new Error('This file contains data outside the Hazzard notebook. Nothing was restored.');
        let incoming;
        try{if(typeof raw!=='string')throw Error();incoming=notebookValue(key,raw);validateNotebookValue(key,incoming);}
        catch{
          // The unreadable source can be the very reason the exporter kept its note separately.
          if(noteKeys.has(key)&&(key===HazzardAnswerHighlights.KEY||/^stage-a-highlights-v1:(?:\d+s?|laws?|articles)$/.test(key))){unreadableInFile.add(key);continue;}
          throw Error('This backup contains unreadable notebook data. Nothing was restored.');
        }
        // A file restores study data. Keep this device's appearance, including its implicit defaults.
        if(key==='stage-a-display-v4'&&!restoreAppearance&&!invalid.includes(key)&&!HazzardStorage.blockedKeys().includes(key))continue;
        const previous=previousNotebookValue(key);let current=null;
        if(previous!==null){try{current=key===CHAPTER_SORT_KEY?previous:JSON.parse(previous);validateNotebookValue(key,current)}catch{if(invalid.includes(key)||HazzardStorage.blockedKeys().includes(key))current=null;else throw new Error('Existing notebook data could not be read safely. Nothing was restored.')}}
        const merged=mergeNotebookValue(key,current,incoming);
        const next=key===CHAPTER_SORT_KEY?merged:JSON.stringify(HazzardMCQ.migrateValue(key,merged));
        mergedStorage[key]=previous===null&&equalNotebookStorage({[key]:next},{[key]:raw})?raw:next;
      }
      const unreadable=new Set([...invalid,...HazzardStorage.blockedKeys()]);
      const pendingRemovals=HazzardStorage.blockedKeys().includes(removals.key)?removals.read():null;
      if(pendingRemovals&&!Object.hasOwn(backup.storage,removals.key))mergedStorage[removals.key]=JSON.stringify(pendingRemovals);
      if(mergedStorage[removals.key]!==undefined&&(!unreadable.has(removals.key)||Object.hasOwn(backup.storage,removals.key)||pendingRemovals)){
        const records=removals.merge(JSON.parse(mergedStorage[removals.key]),pendingRemovals);
        for(const [key,raw]of Object.entries(mergedStorage)){
          if(key!==removals.key&&key!==BOOKMARK_KEY&&key!==HazzardMCQ.GENERATED_FLAGS_KEY&&(!key.startsWith('stage-a-highlights-v1:')||recoveryFileKey(key)))continue;
          if(key!==removals.key&&unreadable.has(key)&&!Object.hasOwn(backup.storage,key))continue;
          const value=JSON.parse(raw);validateNotebookValue(key,value);
          const next=JSON.stringify(key===removals.key?records:removals.apply(key,value,records));
          if(!equalNotebookStorage({[key]:raw},{[key]:next}))mergedStorage[key]=next;
        }
      }
      const keptNotes=restorePendingNotes(backup.pendingNotes,mergedStorage);
      for(const [key,next]of Object.entries(mergedStorage)){const previous=previousNotebookValue(key);if(next!==previous)changes.push({key,previous,next});}
      return {changes,invalid,keptNotes};
    };
    let result=plan();
    if(result.changes.length||result.invalid.length){
      await HazzardStorage.snapshot({preserveInvalid:true});
      if(HazzardStorage.status.snapshotError&&HazzardStorage.snapshotsAvailable!==false)throw new Error(HazzardStorage.status.snapshotError);
      // Answers saved while the snapshot was pending belong in both merge and rollback.
      result=plan();
    }
    const {changes,invalid,keptNotes}=result;
    const written=[];
    try{for(const change of changes){localStorage.setItem(change.key,change.next);written.push(change)}}
    catch{
      let rolledBack=true;for(const change of written.reverse()){try{if(change.previous===null)localStorage.removeItem(change.key);else localStorage.setItem(change.key,change.previous)}catch{rolledBack=false}}
      throw new Error(rolledBack?'Restore could not be saved. Your previous data is unchanged. Free some storage and try again.':'Restore stopped because storage is unavailable. Some items were restored; keep this backup and try again.');
    }
    HazzardStorage.blockedKeys();await HazzardStorage.snapshot();
    if(changes.some(change=>change.key===HazzardAnswerHighlights.KEY))dispatchEvent(new Event('hazzard-answer-highlights-change'));
    if(changes.some(change=>change.key===HazzardFlashcardStore.KEY))dispatchEvent(new Event('hazzard-flashcards-change'));
    if(changes.some(change=>change.key===HazzardPlan.KEY))dispatchEvent(new Event('hazzard-plan-change'));
    readDisplay();applyDisplay();window.HazzardWhatsNewRefresh?.();
     restoredBackupFile=Date.parse(backup.exportedAt)||Number(backup.storage[LAST_BACKUP_KEY])||0;
     dispatchEvent(new Event('hazzard-notebook-restored'));
    HazzardMCQ.refreshSettings();mcq?.sync();refreshResume();refreshBackupStatus();refreshSentStatus();renderNotebook();refreshLibraryMarks();refreshMissedCount();
    const savedPaper=HazzardMCQ.readPaper();if(savedPaper?.paper){$('#mockResume').hidden=false;$('#mockResume').textContent='Resume current paper ('+savedPaper.paper.ids.length+' questions)'}
    notebookStatus((changes.length?'Backup merged. Existing highlights, grades and saved places were kept.':keptNotes.length||unreadableInFile.size?'Saved items checked.':'Everything in this backup is already saved.')+(keptNotes.length?' Some notes could not be attached. Their text is shown below.':'')+(unreadableInFile.size?' Some records could not be read. Keep the original backup file.':'')+restoreSummary(invalid,backup.storage)+(changes.some(change=>change.key==='stage-a-display-v4')?' Restored appearance: '+size+' text.':''));
    showKeptBackupItems(keptNotes);
  }catch(error){notebookStatus(error.message||'Restore failed. Keep the backup file and try again.')}
  finally{setButtonUnavailable(restoreButton);event.target.value=''}
};
function showKeptBackupItems(notes){
  document.getElementById('backupKeptItems')?.remove();
  if(!notes.length)return;
  const box=document.createElement('details');box.id='backupKeptItems';box.open=true;box.className='backup-kept';
  const sum=document.createElement('summary');sum.textContent=notes.length===1?'1 note could not be attached':notes.length+' notes could not be attached';
  box.append(sum);
  const intro=document.createElement('p');intro.textContent='Copy any note you want to keep. The backup file also keeps the original text.';box.append(intro);
  for(const n of notes){
    const ch=String(n.storageKey||'').replace(/^stage-a-highlights-v1:/,'');
    const p=document.createElement('p');const label=document.createElement('strong');label.textContent=(n.kind==='answer'?'Answer highlight':ch?(/s$/.test(ch)?'Chapter '+ch.slice(0,-1)+' Summary':ch==='law'||ch==='laws'?'Israeli law':ch==='articles'?'Articles':'Chapter '+ch+' Book text'):'Note')+': ';
    const text=document.createElement('bdi');text.textContent=n.note||'(empty note)';
    p.append(label,text);box.append(p);
  }
  const host=document.getElementById('backupOverview');(host?.parentElement||document.body).append(box);
}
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
  const picker=$('#notebookBackupFile');
  picker.files=files;
  picker.dispatchEvent(new Event('change',{bubbles:true}));
});

function foldFrontEditorialNotes(root=copy,id=cid){
  if(!/^\d+$/.test(id)||root.querySelector('.read-editorial-notes'))return;
  const firstPage=root.querySelector('a.pg[data-page]');
  const editorial=/^(?:status\b|source and method\b|checked against the book\b|fast build\b|\d{4} exam\b|terminology\.|clinical scope\.|reading guide\.|P005\b|(?:not cited|cited) in the \d{4}|excluded from the IMA\b|official questions linked to this chapter\b|(?:three|six) past[- ]exam questions\b|six past questions\b|September \d{4} Q\d+ cites\b)/i;
  const front=firstPage?[...root.querySelectorAll(':scope > .note')].filter(note=>
    (note.compareDocumentPosition(firstPage)&Node.DOCUMENT_POSITION_FOLLOWING)&&editorial.test(note.textContent.trim())):[];
  if(front.length){
    const group=document.createElement('details'),summary=document.createElement('summary');
    group.className='read-editorial-notes';group.id='chapter-notes';
    summary.dataset.readerMetadata='chapter-notes';summary.textContent='Notes on this chapter';
    front[0].before(group);group.append(summary,...front);
  }
}
async function decorateArticle(stale){
// Units are registered by now; show the topic order before the Cram, evidence and practice decorations.
if(/^\d+s$/.test(cid))HazzardStudyPage.applyTopicOrder(copy,cid);
HazzardChapterContent.formatReadEndMatter(copy,cid);
if(/^(?:\d+s?|laws|articles)$/.test(cid))HazzardChapterContent.foldPractice(copy,part=>{
  const unit=unitMap.get(part.dataset.unit);
  if(unit&&!unit.parts.includes(part))unit.parts.push(part);
});
await restoreChapterHighlights(stale);
if(stale())return;
foldFrontEditorialNotes(copy,cid);
// Insert evidence metadata only after highlight units and drill identities exist.
if(/^\d+s?$/.test(cid)&&unitMap.size>250)await macroYield();
if(/^(?:\d+s|laws)$/.test(cid)){
  await HazzardMemoryAids.decorate(copy,cid);
  // Memory aids arrive after the first restore. A highlight made inside them is placed there on a second pass.
  const cram=copy.querySelector('#chapter-cram');
  let savedRanges=[];
  if(cram)try{savedRanges=Object.values(readHighlights().ranges||{}).filter(r=>r?.bookText&&r.text);}catch{}
  if(savedRanges.length){
    const aidText=textIndex(cram).s;
    if(savedRanges.some(r=>{
      const before=String(r.prefix||''),after=String(r.suffix||'');
      for(let at=aidText.indexOf(r.text);at!==-1;at=aidText.indexOf(r.text,at+1)){
        const lead=aidText.slice(Math.max(0,at-16),at),tail=aidText.slice(at+r.text.length,at+r.text.length+16);
        if(before.endsWith(lead)&&after.startsWith(tail))return true;
      }
      return false;
    }))resyncHighlights(false);
  }
}
if(/^\d+s?$/.test(cid))try{await HazzardEvidence.decorate(copy,cid);}catch(error){flash(error.message,6000);}
if(/^\d+s?$/.test(cid)&&unitMap.size>250)await macroYield();
// Evidence has finished resolving the original printed-page boundaries.
for(const marker of copy.querySelectorAll('a.pg,.exam-page-badge')){
  if(!HazzardChapterContent.isProseNode(marker))continue;
  const block=marker.closest('p,li,td,th,figcaption,h1,h2,h3,h4,h5,h6');
  if(!block)continue;
   if(marker.matches('.exam-page-badge')){
     // Old ranges count the printed exam flag at its original character offset.
     marker.hidden=true;
     continue;
   }
   block.insertBefore(marker,block.querySelector(':scope > .exam-links'));
}
HazzardChapterContent.placeOpeningPage(copy,cid);
const figureId=node=>node?.textContent.trim().match(/^(?:Hazzard 8e,?\s*)?(fig(?:ure)?\.?|table)\s+(\d+)[–-](\d+[a-z]?)(?![\w-])/i)?.slice(1).map((part,i)=>i===0?(/^fig/i.test(part)?'figure':'table'):part.toLowerCase()).join('-');
function hidePrintedCaption(node,id,sourceLinks,insideFigure=false){
  if(!node||figureId(node)!==id)return false;
  const value=node.textContent.trim();
  // Notes and sources can explain the original image or add a nonprinted qualification.
  if(/\[sic|current practice|reader note|footnote\b|not present in the crop|as printed\s*\([^)]*\)\.\s+\S/i.test(value))return false;
  if(node.querySelector('button,input,select,textarea'))return false;
  const links=[...node.querySelectorAll('a[href]')];
  if(links.some(link=>!/^https?:$/.test(link.protocol)||link.origin===location.origin))return false;
  const styled=node.matches('em,strong,figcaption,h2,h3,h4,h5,h6');
  if(!insideFigure&&!styled&&!/^(?:fig(?:ure)?\.?|table)\s+\d+[-–]\d+[a-z]?(?:\s*[,.:—■]|\s*\(continued\)|\s+as printed\b|\s*$)/i.test(value))return false;
  for(const link of links){
    if(!sourceLinks.has(link.href))sourceLinks.set(link.href,link.textContent.trim()||link.hostname);
    link.tabIndex=-1;
  }
  node.classList.add('caption-in-image');return true;
}
function trimMediaNeighbor(element,id,sourceLinks){
  if(!element)return false;
  if(element.matches('[data-reader-metadata],:is(p,span):has(>a.pg:only-child)'))return true;
  if(element.matches('figure,table,.table-wrap'))return false;
  const body=element.matches('p,h2,h3,h4,h5,h6')?element:element.querySelector(':scope>p:first-child');
  if(!body||figureId(body)!==id)return false;
  const lead=body.querySelector(':scope>em,:scope>strong');
  if(lead&&figureId(lead)===id){
    const rest=body.cloneNode(true);rest.querySelector(':scope>em,:scope>strong')?.remove();
    // A bold “Table 55-5” can be the subject of a full teaching sentence.
    if(rest.textContent.trim()&&/^(?:fig(?:ure)?\.?|table)\s+\d+[-–]\d+[a-z]?$/i.test(lead.textContent.trim()))return false;
    if(!hidePrintedCaption(lead,id,sourceLinks))return false;
    if(rest.textContent.trim()||rest.querySelector('button,a[href],input,select'))return false;
    body.classList.add('caption-in-image');
  }else if(!hidePrintedCaption(body,id,sourceLinks))return false;
  if(element!==body&&element.children.length===1)element.classList.add('caption-in-image');
  return element===body||element.children.length===1;
}
for(const figure of copy.querySelectorAll('figure:has(img)')){
  if(!HazzardChapterContent.isProseNode(figure))continue;
  const caption=figure.querySelector('figcaption'),img=figure.querySelector('img');
  if(!img)continue;
  const printed=window.HazzardChapterImages[(img.dataset.src||img.getAttribute('src')||'').split('/').pop()]?.[2]===1;
  let next=figure.nextElementSibling;
  while(next?.matches('[data-reader-metadata],:is(p,span):has(>a.pg:only-child)'))next=next.nextElementSibling;
  const text=next?.matches('p')?next:next?.querySelector(':scope > p:first-child');
  if(printed){
    const id=figureId({textContent:img.alt})||figureId(caption),sourceLinks=new Map();
    if(!id)continue;
    if(caption){
      const inner=caption.querySelector(':scope>p,:scope>blockquote>p');
      if(inner){
        if(trimMediaNeighbor(inner,id,sourceLinks)&&!caption.querySelector('button,input'))caption.classList.add('caption-in-image');
      }else hidePrintedCaption(caption,id,sourceLinks,true);
    }
    // A first-page/continued pair can have separate adjacent headings. Respect
    // each image boundary and preserve narrative that merely mentions the table.
    for(const side of ['nextElementSibling','previousElementSibling']){
      let skippedComment=false;
      for(let line=figure[side];line;line=line[side]){
        if(trimMediaNeighbor(line,id,sourceLinks))continue;
        // A short note about this plate may precede its separately printed title.
        if(side==='nextElementSibling'&&!skippedComment&&!line.matches('figure,table,h1,h2,h3,h4')&&
           (line.matches('.reader-guidance')||/^\s*\[sic\b/i.test(line.textContent)||figureId(line)===id)){
          skippedComment=true;continue;
        }
        break;
      }
    }
    // Use the authored full title as the flowing caption of a printed plate.
    const title=[caption,text].find(node=>node?.matches('.caption-in-image')&&
      figureId(node)===id&&/^(?:figure|table)\s+\d+[-\u2013]\d+[a-z]?\s*[:\u2014\u2013-]\s*\S/i.test(node.textContent.trim()));
    if(title){
      title.classList.replace('caption-in-image','book-media-caption');
      for(const child of title.querySelectorAll('.caption-in-image'))child.classList.remove('caption-in-image');
    }
    if(sourceLinks.size){
      const sources=document.createElement('details'),summary=document.createElement('summary');
      sources.className='clinical-sources';sources.dataset.readerMetadata='figure-sources';
      summary.textContent='Sources';sources.append(summary);
      for(const [href,label] of sourceLinks){
        const link=document.createElement('a');link.href=href;link.textContent=label;
        sources.append(link);
      }
      figure.append(sources);
    }
    continue;
  }
  if(!caption||!text||!figureId(caption)||figureId(text)!==figureId(caption)||!text.matches('.note > p,p:has(> em:first-child),p:has(> span:first-child + em)'))continue;
  // This crop has no printed legend. Present its real caption once, alongside the image.
  const id=figureId(caption);
  const original=document.createElement('span');
  original.className='sr-only';original.append(...caption.childNodes);
  const lead=text.querySelector(':scope>em,:scope>strong');
  const separate=lead&&figureId(lead)===id&&lead.textContent.trim()!==text.textContent.trim();
  caption.append(original,separate?lead:text);
  if(next!==text&&!next.textContent.trim()&&!next.querySelector('img,[id]'))next.remove();
}
// A page break between a figure and a heading belongs to the following section.
for(const line of copy.querySelectorAll('p:has(>a.pg:only-child)')){
  const marker=line.firstElementChild,next=line.nextElementSibling;
  if(line.textContent.trim()||line.id||!next?.matches('h2,h3,h4,h5,h6')||!line.previousElementSibling?.matches('figure'))continue;
  next.append(marker);line.remove();
}
HazzardStudyPage.indexBookObjects(copy,cid);
for(const fig of copy.querySelectorAll('figure[id^="book-table-"]')){
  let foot=fig.nextElementSibling;
  while(foot?.matches('[hidden],.exam-count,.caption-in-image'))foot=foot.nextElementSibling;
  if(foot?.matches('p')&&/^(?:[*†‡]+|Note:|Footnote:|Source:)/i.test(foot.textContent.trim())){
    foot.classList.add('book-table-footnote');fig.append(foot);
  }
}

HazzardStudyPage.mount(copy,cid);
if(/^\d+s$/.test(cid))HazzardStudyPage.linkifyCitations(copy,cid);
if(/^(?:\d+s|laws|articles)$/.test(cid)){
  const targetCopy=copy,targetCid=cid;
  const needsSyncAbbr=/^#(?:abbr-def-|search-)/.test(location.hash)||Boolean(history.state?.hazzardReadingAnchor||history.state?.hazzardSnapshot?.readingAnchor||history.state?.hazzardTabReturn);
  if(needsSyncAbbr){
    targetCopy._abbrReady=HazzardStudyPage.decorateAbbreviations(targetCopy,targetCid);
    window.HazzardAbbrReady=targetCopy._abbrReady;
    await targetCopy._abbrReady;
  }
}
// A link occupying the whole paragraph or cell is a standalone action; external links open outside standalone windows.
for(const link of copy.querySelectorAll('a[href]:not(.study-abbr)')){
  if(!HazzardChapterContent.isProseNode(link))continue;
  try{const u=new URL(link.getAttribute('href'),location.href);if(/^https?:$/i.test(u.protocol)&&u.origin!==location.origin){link.target='_blank';link.rel='noopener noreferrer';}}catch{}
  const block=link.closest('p,li,td,th,dd,blockquote,figcaption');
  if(block&&link.textContent.trim()&&block.textContent.trim()===link.textContent.trim()){
    link.dataset.standaloneLink='';
    // A book page, table or figure reference on its own line under a paragraph is a citation, sized like the in-text ones.
    if(/^\d+s$/.test(cid)&&block.tagName==='P'&&!block.closest('.memory-aid-source,.clinical-sources,.study-question-row,nav,.rows,[data-reader-metadata]')&&/[?&]chapter=\d+[^#]*#(?:p\d+|book-(?:figure|table)-)/.test(link.getAttribute('href')||''))link.classList.add('cite-line');
  }
}
// A whole-line link that the renderer split around a Hebrew locator keeps the size of its neighbours.
for(const block of copy.querySelectorAll(':is(li,p,td,th,dd):has(a[href])')){
  if(!HazzardChapterContent.isProseNode(block))continue;
  const parts=[...block.querySelectorAll('a[href]:not(.study-abbr)')];
  if(parts.length<2||block.querySelector('p,li')||parts.some(a=>a.hasAttribute('data-standalone-link')))continue;
  const href=parts[0].getAttribute('href');
  if(parts.every(a=>a.getAttribute('href')===href)&&parts.map(a=>a.textContent).join('').replace(/\s+/g,'')===block.textContent.replace(/\s+/g,''))for(const a of parts){a.dataset.standaloneLink='';a.dataset.splitLink='';}
}
 HazzardChapterContent.wrapInlineCitations(copy,{studySources:/^(?:\d+s|laws|articles)$/.test(cid)});
 const registerLayoutPart=part=>{
   const unit=unitMap.get(part.dataset.unit);
   if(unit&&!unit.parts.includes(part))unit.parts.push(part);
 };
 if(/^laws?$/.test(cid))HazzardReading.prepareLawSources(copy,registerLayoutPart);
 HazzardReading.arrange(copy,cid,registerLayoutPart);
 if(/^\d+$/.test(cid))HazzardReading.prepareBook(copy,cid);
// Some saved text only has its final whitespace once page markers and source notes move.
// Paint a late match only if the full original quote is unique in this chapter.
if(unplacedRanges.length||highlightHistory.length){
  const ix=bookTextIndex(),pieces=new Map(),saved=readHighlights();
  function recover(item,kind){
    const record=saved[kind]?.[item.id],quote=record?.text.replace(/\s+/g,' ').trim();
    if(!quote||record.text!==item.text)return false;
    const start=ix.s.indexOf(quote);
    if(start<0||ix.s.indexOf(quote,start+1)>=0)return false;
    const spans=wrapIndexRange(ix,start,start+quote.length,item.id,record.colour,pieces);
    if(!spans.length)return false;
    rangeMarks.set(item.id,{...record,spans});
    for(const span of spans)span.dataset.recordKind=kind;
    const head=spans[0];head.dataset.markKey=item.id;head.tabIndex=0;head.setAttribute('role','button');
    if(record.number){head.dataset.point=record.number;head.dataset.pointInk=record.colour;}
    return true;
  }
  unplacedRanges=unplacedRanges.filter(item=>!recover(item,'ranges'));
  highlightHistory=highlightHistory.filter(item=>!recover(item,'marks'));
  updateStorageNotice();
}
installTableViewer();
if(copy.querySelector('[data-point]'))syncPointBadges(copy);
}
function revealKeptPassage(card){
  if(card?.readChapter!==cid||!card.back)return false;
  const index=bookTextIndex(),source=card.source||{},text=card.back.replace(/\s+/g,' ').trim();
  if(!text)return false;
  const quote={text,prefix:source.prefix||'',suffix:source.suffix||''};
  let start=source.start,end;
  const node=Number.isSafeInteger(start)&&start>=0&&index.nodes[start];
  if(node&&index.s.startsWith(text,start)&&node.parentElement.closest('[data-unit]')?.dataset.unit===source.unit&&
     bookContextScore(index.s,start,quote)===quote.prefix.length+quote.suffix.length){
    end=start+text.length;
  }else{
    // Older personal cards still have their full passage on the back.
    const match=resolveRangeInIndex(quote,index,cid,unitMap,highlightAliases);
    if(!match)return false;
    ({start,end}=match);
  }
  const range=document.createRange();
  range.setStart(index.nodes[start],index.offs[start]);
  range.setEnd(index.nodes[end-1],index.offs[end-1]+1);
  landOnMatch(range,range.startContainer.parentElement);
  return true;
}
 async function landAtRoute(url,state,back,snap=null,reload=false){
  const h=decodeURIComponent(url.hash.slice(1));let done=url.searchParams.get('chapterTop')==='1';
   if(cid==='drugs'&&(url.searchParams.get('drug')||url.searchParams.get('drugSearch')))done=true;
   if(copy.hasAttribute('data-citation-lesson'))done=true;
  if(closingZoomPlace?.url===url.href){restoreViewerPlace(closingZoomPlace);closingZoomPlace=null;return;}
  closingZoomPlace=null;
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
     scrollReadingTo(savedReaderY);landedScrollTop=readerScroll.scrollTop;return;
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
  else if(h.startsWith('hl-')){
    const id=h.slice(3),savedParts=unitParts(id),rawParts=savedParts,cardId=url.searchParams.get('cardSource');
    if(savedParts.length||(!cardId&&rawParts.length)){setTimeout(()=>{if(location.href===url.href)showNotebookArrival(rawParts);},60);done=true;}
    else if(cardId){
      done=true;
      HazzardFlashcards.card?.(cardId).then(card=>{
        if(location.href!==url.href)return;
        if(!rawParts.length&&cardId.startsWith('hl:')&&revealKeptPassage(card))return;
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
    const saved=readJSON(PLACE_KEY,{}).chapters?.[cid];
    const p=copy.dataset.summaryMode&&(saved?.readingLayout||'full')!==copy.dataset.summaryMode?null:saved;
    if(cid==='drugs'){
      await HazzardLoadScript('js/drug-index.js');
      if(p){
        await HazzardDrugs.restorePlace(copy,p.open||[]);
        if(p.ratio>0){goToPlace(p,true);showResumeNotice();}
        else{scrollReadingTo(0);landedScrollTop=0;}
      }else{scrollReadingTo(0);landedScrollTop=0;}
    }else if(p){
      restoreOpenDisclosures(copy,p.open||[],p.closed||[]);
      if(p.ratio>0){goToPlace(p,true);showResumeNotice();}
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
    resumeTodayBonus,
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
installPointRail(document.querySelector('main'),editMark);
HazzardEvidence.backControl($('#readerViewport'));
// The passage rides on the active scroll surface so neither rail nor gutter traps scrolling.
const companionSlot=document.createElement('div');
companionSlot.className='companion-slot';companionSlot.hidden=true;
const desktopCompanion=document.createElement('aside'),companionReopen=document.createElement('button');
desktopCompanion.id='chapterCompanion';desktopCompanion.setAttribute('aria-labelledby','companionTitle');desktopCompanion.hidden=true;
desktopCompanion.innerHTML='<div class="companion-head"><h2 id="companionTitle"></h2><button type="button" class="companion-collapse" data-companion-toggle aria-label="Hide side passage" title="Hide side passage">Hide</button></div><p dir="auto"></p><ul class="companion-points" hidden></ul><a class="companion-open" href="?home=1"></a>';
companionReopen.id='companionReopen';companionReopen.type='button';companionReopen.dataset.companionToggle='';companionReopen.hidden=true;companionReopen.textContent='Related passage';companionReopen.setAttribute('aria-label','Show side passage');
companionSlot.append(desktopCompanion,companionReopen);
let requestedStudyPassage='';
let companionCollapsed=false;try{companionCollapsed=sessionStorage.getItem('hazzard-companion-collapsed')==='1';}catch{}
function toggleCompanionCollapsed(){
  if(currentMode==='study'){
    requestedStudyPassage=requestedStudyPassage===cid?'':cid;
    relatedPassage();return;
  }
  companionCollapsed=!companionCollapsed;HazzardSections.setPanelPreference('companionHidden',companionCollapsed);
  try{if(companionCollapsed)sessionStorage.setItem('hazzard-companion-collapsed','1');else sessionStorage.removeItem('hazzard-companion-collapsed');}catch{}
  relatedPassage();
}
HazzardSections.addPanelHandle(desktopCompanion,'companion');
if(HazzardSections.panelPreference('companionHidden')!==null)companionCollapsed=!!HazzardSections.panelPreference('companionHidden');
desktopCompanion.querySelector('[data-companion-toggle]').onclick=toggleCompanionCollapsed;
companionReopen.onclick=toggleCompanionCollapsed;
function scrollFromReadingGutter(event){
  if(event.defaultPrevented||event.ctrlKey||event.shiftKey||readerScroll.hidden||readerScroll.inert||panel.open||zoom.open)return;
  const {deltaMode,deltaY,deltaX}=event;
  if(!deltaY||Math.abs(deltaX)>Math.abs(deltaY))return;
  const unit=deltaMode===1?(parseFloat(getComputedStyle(readerScroll).lineHeight)||16):deltaMode===2?readerScroll.clientHeight:1;
  event.preventDefault();
  clearLanding();
  readerScroll.scrollBy({top:deltaY*unit,behavior:'instant'});
}
const wideReader=matchMedia('(min-width:1200px)'),companionDocs=new Map(),companionPrepared=new Map();
let companionGeneration=0,companionRaf=0;
const COMPANION_CACHE_LIMIT=12;
const COMPANION_STRIP_SEL=HazzardChapterContent.nonProseSelector+', [data-reader-metadata]:not(.study-memory),.read-opening-page-label,a.pg,button,summary,.exam-links,.exam-count,.chapter-exam-membership,.clinical-sources,.memory-aid-source';
const STUDY_ITEM_SKIP_SEL='.chapter-nav,.section-practice,.exam-links,.exam-count,.chapter-exam-membership,.clinical-sources,.memory-aid-source,.printed-mark-legend,[data-study-flashcards],[data-reader-metadata]:not([data-reader-metadata="cram-panel"]):not(.study-memory)';
const STUDY_DOC_EXCLUDED_SEL='.study-current-practice,.note,.reader-guidance,.study-test,.study-numbers,[data-study-group="exams"],[data-study-group="israel"],[data-study-group="recall"],details[data-recall-key],details.study-self-check,[data-reader-metadata],.chapter-nav';
const STUDY_DOC_EXCLUDED_H2_RE=/^(?:israeli?\s+context|in\s+israel|test\s+yourself|key\s+numbers|recall|\u05ea\u05e8\u05d2\u05d5\u05dc|\u05e1\u05d9\u05db\u05d5\u05dd)\b/i;
const READ_DOC_EXCLUDED_SEL='.note,blockquote,.read-editorial-notes,.front-practice-note,.read-references,.read-inline-question,.read-exam-source,.read-exam-key-reveal,.read-exam-options,figure,figcaption,.book-caption,.table-wrap,table,[data-reader-metadata],[data-book-build-source]';
const READ_COPY_SKIP_SEL='.read-opening-page-source,.read-editorial-notes,.front-practice-note,.read-references,.read-inline-question,.chapter-nav,.exam-links,.exam-count,.chapter-exam-membership,.clinical-sources,.printed-mark-legend,.note,figure,figcaption,[data-reader-metadata]';
const ABBR_END_RE=/(?:^|[\s(\[/])(?:pp?|ch|figs?|vol|no|ed|vs|al|dr|mr|mrs|ms|st|eg|ie|e\.g|i\.e|approx|ca|inc|corp|u\.s|[A-Z])\.["”’)\]]*$/i;
const STUB_BODY_RE=/\b(?:paragraph\s+above|runs\s+on\s+here|carries?\s+only|carry\s+only|shown\s+as\s+an?\s+image|not\s+transcribed|reproduced\s+as\s+a\s+page\s+image|grid\s+did\s+not\s+extract|unarbitrated\s+join|line-break\s+joins|printed\s+location\s*:|transcribed\s+from\s+the\s+printed\s+page|small\s+print\s+in\s+the\s+image|editorial\s+image\s+description|question\s+wording\s+is\s+an\s+english\s+rendering)\b/i;
const STUB_PAREN_HINT_RE=/paragraph above|runs on here|carries? only|carry only|printed on|continued|items? \d/i;
const STUB_START_RE=/^(?:\[?sic\b|status\b|source\s+and\s+method\b|checked\s+against\s+the\s+book\b|fast\s+build\b|\d{4}\s+exam\b|current\s+(?:practice|guidance|clinical\s+distinction)\b|printed\s+wording\b|clinical\s+distinction\b)/i;
const CAPTION_ONLY_RE=/^(?:table|figure|fig\.|box)\s+\d+[-–.]\d+[a-z]?(?:\s+footnotes|\s*\(continued\)|\s+continued)?\s*(?:[—–■:.]|,\s*printed\b|\s*\((?:printed|pp?\.|transcribed))/i;
const ABBR_LEGEND_RE=/^(?:(?:[A-Za-z0-9α-ωβ₂₁/-]{1,12},\s+[^;]+;\s*){2,}[A-Za-z0-9α-ωβ₂₁/-]{1,12},\s+[^;]+\.?|(?:(?:[A-Z0-9α-ωβ₂₁γ/-]{1,10}s?|[a-z]{1,3}|[a-z][A-Z][A-Za-z0-9]{1,6}),\s+[^;.]{2,90};\s*)+(?:[A-Z0-9α-ωβ₂₁γ/-]{1,10}s?|[a-z]{1,3}|[a-z][A-Z][A-Za-z0-9]{1,6}),\s+[^;.]{2,90}\.?)$/;
const TABLE_FOOTNOTE_RE=/^(?:[a-f]\s+)?(?:Only medications FDA|Limited to the most prominent|Scaled as 1\s*\+\s*to 4\+|Prescribing information obtained from package inserts)|\bScaled as 1\s*\+\s*to 4\+|\bPrescribing information obtained from package inserts/i;
const COMP_STOP_WORDS=new Set([
  'the','and','for','with','that','this','from','are','was','were','have','has','had','not','but','can','may','will','been','being',
  'into','than','then','when','where','which','who','whom','whose','what','why','how','all','any','both','each','more','most','other',
  'some','such','only','same','also','very','over','under','between','after','before','during','without','within','about','above',
  'below','through','against','among','because','while','since','until','unless','though','although','however','therefore',
  'patient','patients','older','adult','adults','person','persons','people','individual','individuals','clinical','study','studies',
  'risk','disease','diseases','disorder','disorders','treatment','therapy','management','hazzard','chapter','page','pages'
]);
const compStem=w=>w.length<5?w:w.replace(/(?:ies|ied)$/,'y').replace(/(?:ing|ed|es|s|ly|tion|ment|ness)$/,'');
const isHazzardChapterNum=ch=>/^(?:[1-9]|[1-9]\d|10[0-8])$/.test(String(ch||''));

function isVisibleReaderNode(el,root=copy){
  if(!el||!root||!root.contains(el)||el.hidden||el.closest('[hidden]'))return false;
  for(let cur=el;cur&&cur!==root;cur=cur.parentElement){
    if(cur.tagName==='DETAILS'&&!cur.open){
      const sum=el.closest('summary');
      if(!sum||sum.parentElement!==cur)return false;
    }
  }
  if(typeof el.checkVisibility==='function'&&!el.checkVisibility({checkVisibilityCSS:true,contentVisibilityAuto:true}))return false;
  const rect=el.getBoundingClientRect();
  return rect.height>0&&rect.width>0;
}
function cleanCompanionText(el,extraStrip=''){
  if(!el)return '';
  const clone=el.cloneNode(true);
  const sel=extraStrip?COMPANION_STRIP_SEL+','+extraStrip:COMPANION_STRIP_SEL;
  for(const junk of clone.querySelectorAll(sel))junk.remove();
  return clone.textContent.replace(/\s+/g,' ').trim();
}
function splitCompanionSentences(text){
  if(!text)return [];
  const re=/[.!?]["”’)\]]*\s+(?=(?:\u0000PG:\d+\u0000\s*)*[A-Z\u05d0-\u05ea0-9"“‘(\[])/gu;
  const out=[];let start=0,m;
  while((m=re.exec(text))){
    const end=m.index+m[0].match(/^[.!?]["”’)\]]*/)[0].length;
    const cand=text.slice(start,end);
    if(ABBR_END_RE.test(cand))continue;
    out.push(cand.trim());
    start=m.index+m[0].length;
  }
  const tail=text.slice(start).trim();
  if(tail)out.push(tail);
  return out;
}
function extractCompanionTokens(text,stripCites=false){
  let clean=(text||'').replace(/(\d),(\d)/g,'$1$2');
  if(stripCites)clean=clean.replace(/\b(?:ch(?:apter)?\.?\s*\d+|pp?\.?\s*\d+(?:\s*[–-]\s*\d+)?|\bp\d+\b)/gi,' ');
  const nums=new Set(),rangeParts=new Set();
  for(const m of clean.matchAll(/\b\d+(?:\.\d+)?\s*[–-]\s*\d+(?:\.\d+)?%?|\b\d+(?:\.\d+)?%?/g)){
    const norm=m[0].replace(/\s*[–-]\s*/g,'-');
    nums.add(norm);
    if(norm.includes('-')){
      for(const part of norm.replace(/%$/,'').split('-')){
        if(part)rangeParts.add(part);
        if(norm.endsWith('%'))rangeParts.add(part+'%');
      }
    }
  }
  const words=new Set(),strongWords=new Set(),stems=new Set();
  for(const m of clean.matchAll(/[A-Za-z\u05d0-\u05ea]{3,}/gu)){
    const raw=m[0],w=raw.toLowerCase();
    if(COMP_STOP_WORDS.has(w))continue;
    words.add(w);
    if(w.length>=7||/^[A-Z]{2,}$/.test(raw))strongWords.add(w);
    const st=compStem(w);
    if(st.length>=4)stems.add(st);
  }
  return {nums,rangeParts,words,strongWords,stems};
}
function buildObjectLabelRegexes(labels){
  return (labels||[]).map(l=>{
    const m=String(l).match(/\b(table|fig(?:ure)?\.?)\s*(\d+)\s*[-–.]\s*(\d+[a-z]?)\b/i);
    if(!m)return null;
    const prefix=/^t/i.test(m[1])?'table':'fig(?:ure)?\\.?';
    return new RegExp('\\b'+prefix+'\\s*'+m[2]+'[-–.]'+m[3]+'\\b','i');
  }).filter(Boolean);
}
function scoreCompanionCandidate(candText,candTokens,queryTokens,objRegexes){
  let score=0;
  for(const n of queryTokens.nums){
    if(candTokens.nums.has(n)||candTokens.rangeParts.has(n))score+=6;
  }
  for(const rp of queryTokens.rangeParts){
    if(!queryTokens.nums.has(rp)&&(candTokens.nums.has(rp)||candTokens.rangeParts.has(rp)))score+=2.5;
  }
  for(const w of queryTokens.words){
    if(candTokens.words.has(w))score+=((queryTokens.strongWords.has(w)||candTokens.strongWords.has(w))?4:2);
    else if(candTokens.stems.has(compStem(w)))score+=1.5;
  }
  for(const re of objRegexes)if(re.test(candText))score+=4;
  return score;
}
function bestCompanionExcerpt(text,query='',maxChars=420,objLabels=[],trailingCite=''){
  if(!text)return '';
  if(text.length<=maxChars)return text;
  const parts=splitCompanionSentences(text);
  if(parts.length<=1)return text.slice(0,maxChars).trim();
  const qTokens=extractCompanionTokens(query,true),objRegexes=buildObjectLabelRegexes(objLabels);
  let bestIdx=0,bestScore=0;
  for(let i=0;i<parts.length;i++){
    const s=scoreCompanionCandidate(parts[i],extractCompanionTokens(parts[i]),qTokens,objRegexes)+(i===0?6:0);
    if(s>bestScore){bestScore=s;bestIdx=i;}
  }
  const limit=trailingCite?Math.max(180,maxChars-trailingCite.length-1):maxChars;
  let out='';
  for(let i=bestIdx;i<parts.length;i++){
    const part=parts[i];
    if(out&&out.length+1+part.length>limit)break;
    out+=(out?' ':'')+part;
  }
  if(!out)out=parts[bestIdx].slice(0,limit).trim();
  for(let i=bestIdx-1;i>=0&&out.length<220;i--){
    if(parts[i].length+1+out.length>limit)break;
    out=parts[i]+' '+out;
  }
  if(trailingCite&&!out.includes(trailingCite))out=out+' '+trailingCite;
  return out.length>maxChars?out.slice(0,maxChars).trim():out;
}
function isRealReadProse(el,txt){
  if(!txt||txt.length<40||!/[a-z\u05d0-\u05ea]/.test(txt))return false;
  if(/^[a-z][A-Z][a-z]{2,}/.test(txt))return false;
  if(/^\(?continued\)?[.:]?$/i.test(txt)||/^\[?pp?\.\s*\d+[\d\s,–-]*\]?$/i.test(txt))return false;
  if(/^\([\s\S]*\)$/.test(txt)&&STUB_PAREN_HINT_RE.test(txt))return false;
  if(STUB_BODY_RE.test(txt)||STUB_START_RE.test(txt))return false;
  if(CAPTION_ONLY_RE.test(txt)||ABBR_LEGEND_RE.test(txt)||TABLE_FOOTNOTE_RE.test(txt))return false;
  if(el){
    const sup=el.querySelector(':scope > sup:first-child');
    if(sup&&!sup.previousSibling?.textContent?.trim()&&/^[a-z*†‡§]$/i.test(sup.textContent.trim()))return false;
    const styledOnly=[...el.childNodes].every(n=>(n.nodeType===3&&!n.data.trim())||(n.nodeType===1&&n.matches('em,strong,a.pg,[data-reader-metadata]')));
    if(styledOnly&&el.querySelector(':scope > em,:scope > strong')&&/^(?:table|figure|fig\.|box)\b/i.test(txt))return false;
  }
  return true;
}
function cleanPreSmoothText(el){
  const clone=el.cloneNode(true);
  for(const n of clone.querySelectorAll(HazzardChapterContent.nonProseSelector+',a[id^="p"],[data-reader-metadata],button,summary'))n.remove();
  return clone.textContent.replace(/\[p\.\s*\d+\]\s*/g,'').replace(/\s+/g,' ').trim();
}
function prepareReadCompanionDoc(target,html){
  const doc=document.createElement('article');
  doc.innerHTML=html;doc.dataset.chapterId=target;
  const continuationPrefix=new WeakMap();
  let unfinished='';
  for(const node of doc.querySelectorAll('h1,h2,h3,h4,p')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    if(node.tagName!=='P'){unfinished='';continue;}
    if(node.closest(READ_DOC_EXCLUDED_SEL))continue;
    const txt=cleanPreSmoothText(node);
    if(!isRealReadProse(node,txt))continue;
    if(unfinished&&/^[a-z\u05d0-\u05ea(]/u.test(txt))continuationPrefix.set(node,unfinished);
    unfinished=/[.!?]["”’)\]]*$/.test(txt)?'':(splitCompanionSentences(txt).at(-1)||txt);
  }
  HazzardChapterContent.formatReadEndMatter(doc,target);
  HazzardChapterContent.smoothPageMarkers(doc);
  HazzardStudyPage.indexBookObjects(doc,target);
  const objectPageMap=new Map();
  let objPg=0;
  for(const node of doc.querySelectorAll('a.pg[data-page],[id^="book-table-"],[id^="book-figure-"]')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    if(node.matches('a.pg[data-page]'))objPg=Number(node.dataset.page)||objPg;
    else if(objPg>0)objectPageMap.set(node.id,objPg);
  }
  const pageProse=new Map(),pageTables=new Map(),allProse=[];
  const pushItem=(map,pg,item)=>{
    if(!map.has(pg))map.set(pg,[]);
    map.get(pg).push(item);
  };
  const firstPg=/^\d+$/.test(target)?doc.querySelector('a.pg[data-page]'):null;
  let curPg=0,curAnchor='';
  for(const node of doc.querySelectorAll('a.pg[data-page],h2,h3,span[id^="law-"],p,li,table')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    if(node.matches('a.pg[data-page]')){
      if(!node.closest('.read-references,.read-inline-question'))curPg=Number(node.dataset.page)||curPg;
      continue;
    }
    if(node.matches('h2,h3,span[id^="law-"]')){
      if(node.id&&!node.closest(READ_DOC_EXCLUDED_SEL))curAnchor=node.id;
      continue;
    }
    if(node.tagName==='TABLE'){
      if(node.closest('.note,blockquote,.read-editorial-notes,.front-practice-note,.read-references,.read-inline-question,[data-reader-metadata]'))continue;
      for(const tr of node.querySelectorAll('tbody tr,tr')){
        if(tr.closest('thead')||!tr.querySelector('td'))continue;
        const rowText=[...tr.children].map(c=>cleanCompanionText(c)).filter(Boolean).join(' — ');
        if(rowText.length>=20)pushItem(pageTables,curPg,{page:curPg,text:rowText,tokens:extractCompanionTokens(rowText),anchor:curPg?'p'+curPg:curAnchor});
      }
      continue;
    }
    if(node.closest(READ_DOC_EXCLUDED_SEL)||node.querySelector('p,li'))continue;
    if(firstPg&&!node.contains(firstPg)&&(node.compareDocumentPosition(firstPg)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
    const clone=node.cloneNode(true);
    for(const junk of clone.querySelectorAll(HazzardChapterContent.nonProseSelector+',[data-reader-metadata]:not(a.pg),.read-opening-page-label,button,summary,.exam-links,.exam-count,.chapter-exam-membership,.clinical-sources'))junk.remove();
    for(const pg of clone.querySelectorAll('a.pg[data-page]'))pg.replaceWith(document.createTextNode('\u0000PG:'+pg.dataset.page+'\u0000'));
    let raw=clone.textContent.replace(/\s+/g,' ').trim();
    raw=raw.replace(/^(?:Table|Figure|Fig\.|Box)\s+\d+[-–.]\d+[a-z]?(?:,\s*printed\s+pp?\.\s*\d+(?:\s*[–-]\s*\d+)?)\.\s+/i,'').trim();
    const prefix=continuationPrefix.get(node);
    const plainHead=raw.replace(/\u0000PG:\d+\u0000\s*/g,'');
    if(prefix&&/^[a-z\u05d0-\u05ea(]/u.test(plainHead))raw=prefix+' '+raw;
    const segments=[];
    if(!raw.includes('\u0000PG:')){
      segments.push({page:curPg,text:raw});
    }else{
      let segPg=curPg,buf=[];
      const flush=()=>{if(buf.length){segments.push({page:segPg,text:buf.join(' ')});buf=[];}};
      for(const sent of splitCompanionSentences(raw)){
        const m=sent.match(/\u0000PG:(\d+)\u0000/);
        if(!m){buf.push(sent);continue;}
        const newPg=Number(m[1])||segPg;
        const idx=m.index;
        const before=sent.slice(0,idx).trim();
        const after=sent.slice(idx+m[0].length).replace(/\u0000PG:\d+\u0000/g,'').trim();
        if(!after){
          const cleanSent=sent.replace(/\u0000PG:\d+\u0000/g,'').trim();
          if(cleanSent)buf.push(cleanSent);
          flush();segPg=newPg;
        }else{
          flush();segPg=newPg;
          const cleanSent=(before?before+' ':'')+after;
          if(cleanSent)buf.push(cleanSent);
        }
      }
      flush();
    }
    for(const seg of segments){
      if(!isRealReadProse(node,seg.text))continue;
      const item={el:node,page:seg.page,text:seg.text,tokens:extractCompanionTokens(seg.text),anchor:node.id||(seg.page?'p'+seg.page:curAnchor)};
      pushItem(pageProse,seg.page,item);
      allProse.push(item);
    }
  }
  return {kind:'read',target,doc,objectPageMap,pageProse,pageTables,allProse};
}
function extractStudyLinksAndPages(el,base){
  const clone=el.cloneNode(true);
  for(const junk of clone.querySelectorAll(COMPANION_STRIP_SEL+',.study-current-practice,.note,.reader-guidance'))junk.remove();
  const cites=[],pageLinks=[];
  for(const a of clone.querySelectorAll('a[href]:not(.study-abbr)')){
    let u;try{u=new URL(a.getAttribute('href'),location.href);}catch{continue;}
    if(u.origin!==location.origin)continue;
    const ch=u.searchParams.get('chapter')||base;
    const pm=u.hash.match(/^#(?:exam-)?p(\d+)$/i);
    if(pm&&isHazzardChapterNum(ch)){
      const page=Number(pm[1]);
      cites.push({type:'page',chapter:ch,page,link:a});
      pageLinks.push({chapter:ch,page,link:a});
      continue;
    }
    const om=u.hash.match(/^#(book-(?:table|figure)-\d+-[\da-z]+)$/i);
    if(om&&isHazzardChapterNum(ch)){
      cites.push({type:'object',chapter:ch,objectId:om[1].toLowerCase(),label:a.textContent.trim(),link:a});
      continue;
    }
    if(base==='law'&&ch==='law'&&u.hash)cites.push({type:'law',chapter:'law',anchor:u.hash.slice(1),link:a});
  }
  const examEl=clone.querySelector('[data-exam-page]')||el.querySelector(':scope > [data-exam-page]');
  const cleanText=clone.textContent.replace(/\s+/g,' ').trim();
  const selfHe=!cites.length&&/^\d+$/.test(base)?cleanText.match(/\u05d1\u05e4\u05e8\u05e7\s+\u05d6\u05d4\s+\u05d1\u05e2\u05de[\u05f3']\s*(\d+)(?:\s*[–-]\s*(\d+))?/) :null;
  let prevExamPage=0;
  if(!cites.length&&!examEl&&!selfHe){
    let prev=el.previousElementSibling||(el.tagName==='LI'?el.parentElement?.previousElementSibling:null);
    while(prev&&prev.matches('[data-reader-metadata]:not(.study-memory),.exam-links')&&!prev.matches('[data-exam-page]'))prev=prev.previousElementSibling;
    const pNode=prev?.matches('[data-exam-page]')?prev:prev?.querySelector('[data-exam-page]');
    if(pNode&&!cleanCompanionText(prev))prevExamPage=Number(pNode.dataset.examPage)||0;
  }
  return {cites,pageLinks,examPage:Number(examEl?.dataset.examPage||0)||prevExamPage,selfHePage:selfHe?Number(selfHe[1]):0,selfHeEnd:selfHe&&selfHe[2]?Number(selfHe[2]):0,cleanText,clone};
}
function collectOrderedPages(pageLinks,chapter){
  const direct=[],expanded=[],seenDirect=new Set(),seenExp=new Set();
  const chLinks=(pageLinks||[]).filter(x=>x.chapter===chapter);
  const addExp=p=>{if(p>0&&!seenExp.has(p)){seenExp.add(p);expanded.push(p);}};
  for(let i=0;i<chLinks.length;i++){
    const cur=chLinks[i];
    if(!seenDirect.has(cur.page)){seenDirect.add(cur.page);direct.push(cur.page);}
    addExp(cur.page);
    const rm=cur.link.textContent.match(/(\d{1,4})\s*[–-]\s*(\d{1,4})/);
    if(rm){const a=Number(rm[1]),b=Number(rm[2]);if(b>=a&&b-a<=35)for(let p=a;p<=b;p++)addExp(p);}
    const nxt=chLinks[i+1];
    if(nxt&&cur.link.parentElement===nxt.link.parentElement&&cur.link.nextSibling?.nodeType===3&&/^\s*[–-]\s*$/.test(cur.link.nextSibling.data)&&cur.link.nextSibling.nextSibling===nxt.link){
      if(nxt.page>cur.page&&nxt.page-cur.page<=35)for(let p=cur.page;p<=nxt.page;p++)addExp(p);
    }
  }
  return {direct,expanded};
}
function prepareStudyCompanionDoc(target,html){
  const doc=document.createElement('article');
  doc.innerHTML=html;doc.dataset.chapterId=target;
  HazzardChapterContent.foldPractice(doc);
  HazzardStudyPage.mount(doc,target);
  if(/^\d+s$/.test(target))HazzardStudyPage.linkifyCitations(doc,target);
  const base=target.replace(/s$/,''),items=[];
  let curH2=null,curH3=null,excluded=false;
  for(const node of doc.querySelectorAll('h2,h3,p,li')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    if(node.tagName==='H2'){
      if(node.closest(STUDY_DOC_EXCLUDED_SEL))continue;
      const title=cleanCompanionText(node);
      excluded=STUDY_DOC_EXCLUDED_H2_RE.test(title);
      curH2={title,id:node.id||''};curH3=null;
      continue;
    }
    if(node.tagName==='H3'){
      if(!node.closest(STUDY_DOC_EXCLUDED_SEL))curH3={title:cleanCompanionText(node),id:node.id||''};
      continue;
    }
    if(excluded||node.closest(STUDY_DOC_EXCLUDED_SEL))continue;
    if(node.tagName==='LI'&&node.querySelector(':scope > ul > li,:scope > ol > li,:scope > p:not(.note p)'))continue;
    const info=extractStudyLinksAndPages(node,base);
    if(info.cleanText.length<32)continue;
    const {direct,expanded}=collectOrderedPages(info.pageLinks,base);
    const directPages=new Set(direct),rangePages=new Set(expanded),citedObjects=new Set();
    for(const c of info.cites){
      if(c.chapter===base&&c.type==='object')citedObjects.add(c.objectId);
    }
    if(info.examPage){directPages.add(info.examPage);rangePages.add(info.examPage);}
    const citeClone=info.clone;
    while(citeClone.lastChild){
      const lc=citeClone.lastChild;
      if(lc.nodeType===3&&/^[\s·.;,]*$/.test(lc.data)){lc.remove();continue;}
      if(lc.nodeType===1&&lc.matches('a[href]')&&new URL(lc.getAttribute('href'),location.href).origin!==location.origin){lc.remove();continue;}
      break;
    }
    const citeTrimmed=citeClone.textContent.replace(/\s+/g,' ').trim();
    const trailMatch=citeTrimmed.match(/(\((?=[^)]*(?:\bp+\.?\s*\d|Table\s+\d|Figure\s+\d))[^)]{3,90}\))\.?$/i);
    const sec=curH3||curH2;
    items.push({
      text:info.cleanText,
      tokens:extractCompanionTokens(info.cleanText,true),
      directPages,rangePages,citedObjects,
      sectionTitle:sec?.title||'',
      h2Title:curH2?.title||'',
      anchor:sec?.id||'',
      trailingCite:trailMatch?trailMatch[1]:''
    });
  }
  return {kind:'study',target,doc,items};
}
function ensureCompanionDoc(target,kind){
  const key=kind+':'+target;
  if(companionPrepared.has(key))return Promise.resolve(companionPrepared.get(key));
  let p=companionDocs.get(key);
  if(!p){
    p=HazzardStudyPreview.html(target).then(html=>{
      const prep=kind==='study'?prepareStudyCompanionDoc(target,html):prepareReadCompanionDoc(target,html);
      companionPrepared.set(key,prep);
      if(companionPrepared.size>COMPANION_CACHE_LIMIT)companionPrepared.delete(companionPrepared.keys().next().value);
      return prep;
    });
    companionDocs.set(key,p);
    if(companionDocs.size>COMPANION_CACHE_LIMIT)companionDocs.delete(companionDocs.keys().next().value);
  }
  return p;
}
function studyCitationAtReadingLine(base,top){
  const bottom=readerScroll.getBoundingClientRect().bottom;
  for(const el of copy.querySelectorAll('p,li,tr')){
    const r=el.getBoundingClientRect();
    if(r.bottom<=top+4||r.top>=bottom||el.closest(STUDY_ITEM_SKIP_SEL)||!isVisibleReaderNode(el,copy))continue;
    if(el.matches('li')&&el.querySelector(':scope>ul>li,:scope>ol>li,:scope>p:not(.note p)'))continue;
    if(el.closest('.reading-sources,.section-sources'))return null;
    const info=extractStudyLinksAndPages(el,base),queryText=info.cleanText;
    const page=info.cites.find(c=>c.type==='page'),objects=info.cites.filter(c=>c.type==='object'),law=info.cites.find(c=>c.type==='law');
    const objectLabels=objects.map(c=>c.label);
    if(page)return {chapter:page.chapter,page:page.page,allPages:collectOrderedPages(info.pageLinks,page.chapter).expanded,objectLabels,queryText};
    if(objects.length)return {chapter:objects[0].chapter,objectId:objects[0].objectId,objectLabels,queryText};
    if(info.selfHePage){
      const allPages=[info.selfHePage];
      if(info.selfHeEnd-info.selfHePage<=35)for(let n=info.selfHePage+1;n<=info.selfHeEnd;n++)allPages.push(n);
      return {chapter:base,page:info.selfHePage,allPages,queryText};
    }
    if(info.examPage)return {chapter:base,page:info.examPage,queryText};
    if(law)return {chapter:'law',lawAnchor:law.anchor,queryText};
    return null;
  }
  return null;
}
function pickBestReadPassage(prep,page,queryText,objectLabels=[],anchorHint='',exactPage=false){
  const qTokens=extractCompanionTokens(queryText,true),objRegexes=buildObjectLabelRegexes(objectLabels);
  const pickBest=list=>{
    if(!list?.length)return null;
    let best=list[0],bestScore=-1;
    for(const item of list){
      const s=scoreCompanionCandidate(item.text,item.tokens,qTokens,objRegexes);
      if(s>bestScore){bestScore=s;best=item;}
    }
    return best;
  };
  if(page>0){
    const direct=prep.pageProse.get(page);
    if(direct?.length)return {item:pickBest(direct),page};
    const tbl=prep.pageTables.get(page);
    if(tbl?.length)return {item:pickBest(tbl),page};
    if(exactPage)return null;
    let bestAdj=null,bestScore=-Infinity;
    for(let d=1;d<=4;d++){
      for(const adjPg of [page-d,page+d]){
        for(const item of (prep.pageProse.get(adjPg)||[])){
          const s=scoreCompanionCandidate(item.text,item.tokens,qTokens,objRegexes)+(3/d);
          if(s>bestScore){bestScore=s;bestAdj=item;}
        }
      }
    }
    if(bestAdj)return {item:bestAdj,page};
  }
  if(anchorHint){
    const anchorEl=prep.doc.querySelector('#'+CSS.escape(anchorHint));
    if(anchorEl){
      const directBlock=anchorEl.closest('p,li');
      const directHit=directBlock&&prep.allProse.find(it=>it.el===directBlock);
      if(directHit)return {item:directHit,page:page||directHit.page};
      const following=prep.allProse.filter(it=>it.el&&(anchorEl.compareDocumentPosition(it.el)&Node.DOCUMENT_POSITION_FOLLOWING));
      if(following.length)return {item:following[0],page:page||following[0].page};
    }
    const byAnchor=prep.allProse.filter(it=>it.anchor===anchorHint);
    if(byAnchor.length)return {item:pickBest(byAnchor),page};
  }
  const any=pickBest(prep.allProse);
  return any?{item:any,page:page||any.page}:null;
}
function readPositionInfo(top){
  const pgMarkers=[...copy.querySelectorAll('a.pg[data-page]')].filter(pg=>{
    if(pg.closest('[hidden]'))return false;
    for(let cur=pg.parentElement;cur&&cur!==copy;cur=cur.parentElement){
      if(cur.tagName==='DETAILS'&&!cur.open)return false;
    }
    return true;
  });
  let readPage=Number(pgMarkers[0]?.dataset.page||0);
  for(let i=0;i<pgMarkers.length;i++){
    const pg=pgMarkers[i],N=Number(pg.dataset.page||0);
    if(!N)continue;
    const prev=i>0?(Number(pgMarkers[i-1].dataset.page||0)||N):N;
    const host=pg.closest('p,li,td,th,figcaption,h1,h2,h3,h4,h5,h6');
    if(host&&!host.classList.contains('read-opening-page-source')&&isVisibleReaderNode(host,copy)){
      const r=host.getBoundingClientRect();
      if(r.top<=top+24){
        readPage=(r.bottom>top+24&&(r.top+r.bottom)/2>top+24)?prev:N;
      }
    }else if(i===0||(pg.getClientRects().length&&pg.getBoundingClientRect().top<=top+24)){
      readPage=N;
    }
  }
  const headings=[...copy.querySelectorAll('h2,h3')].filter(h=>!h.closest(READ_COPY_SKIP_SEL)&&isVisibleReaderNode(h,copy));
  const activeHead=headings.filter(h=>h.getBoundingClientRect().top<=top+24).at(-1)||headings[0]||null;
  let parentH2=activeHead?.tagName==='H2'?activeHead:null;
  if(activeHead?.tagName==='H3'){
    const hIdx=headings.indexOf(activeHead);
    for(let i=hIdx-1;i>=0;i--)if(headings[i].tagName==='H2'){parentH2=headings[i];break;}
  }
  const blocks=[...copy.querySelectorAll('p,li')].filter(el=>{
    if(el.closest(READ_COPY_SKIP_SEL))return false;
    if(el.tagName==='LI'&&el.querySelector(':scope > ul > li,:scope > ol > li,:scope > p:not(.note p)'))return false;
    return isVisibleReaderNode(el,copy);
  });
  const activeBlock=blocks.find(b=>b.getBoundingClientRect().bottom>top+4)||blocks.at(-1)||null;
  const objNode=[...copy.querySelectorAll('[id^="book-table-"],[id^="book-figure-"]')].find(el=>{
    if(!isVisibleReaderNode(el,copy))return false;
    const r=el.getBoundingClientRect();
    return r.bottom>top+4&&r.top<top+280;
  });
  return {
    readPage,
    headingText:cleanCompanionText(activeHead),
    h2Text:cleanCompanionText(parentH2),
    blockText:cleanCompanionText(activeBlock),
    visibleObjectId:objNode?.id?.toLowerCase()||''
  };
}
function matchStudyForRead(prep,pos){
  const items=prep.items;
  if(!items.length)return null;
  let pool=items.filter(it=>(pos.readPage>0&&it.rangePages.has(pos.readPage))||(pos.visibleObjectId&&it.citedObjects.has(pos.visibleObjectId)));
  if(!pool.length){
    if(pos.readPage>0&&items.some(it=>it.rangePages.size>0)){
      let minDist=Infinity;
      const withDist=[];
      for(const it of items){
        if(!it.rangePages.size)continue;
        let d=Infinity;
        for(const p of it.rangePages)d=Math.min(d,Math.abs(p-pos.readPage));
        withDist.push({it,d});
        if(d<minDist)minDist=d;
      }
      pool=withDist.filter(x=>x.d===minDist).map(x=>x.it);
    }
    if(!pool.length)pool=items;
  }
  const headTokens=extractCompanionTokens(pos.headingText+' '+pos.h2Text);
  const queryTokens=extractCompanionTokens((pos.blockText||'')+' '+pos.headingText,true);
  let best=pool[0],bestScore=-Infinity;
  for(const it of pool){
    let score=0;
    if(pos.readPage>0){
      if(it.directPages.has(pos.readPage))score+=6;
      else if(it.rangePages.has(pos.readPage))score+=2;
    }
    if(pos.visibleObjectId&&it.citedObjects.has(pos.visibleObjectId))score+=6;
    const secTokens=extractCompanionTokens(it.sectionTitle+' '+it.h2Title);
    const matchedHead=new Set();
    for(const w of headTokens.words){
      const st=compStem(w);
      if(secTokens.words.has(w)||(st.length>=4&&secTokens.stems.has(st))){
        if(!matchedHead.has(st)){matchedHead.add(st);score+=6;}
      }
    }
    score+=scoreCompanionCandidate(it.text,it.tokens,queryTokens,[]);
    if(score>bestScore){bestScore=score;best=it;}
  }
  return best;
}
function renderCompanionState(state,scroller=readerScroll){
  const wantHidden=!!state.hidden;
  const wantReopen=!!state.reopenHidden;
  const slotHidden=wantHidden&&wantReopen;
  if(!slotHidden&&companionSlot.parentElement!==scroller)scroller.prepend(companionSlot);
  if(companionSlot.hidden!==slotHidden)companionSlot.hidden=slotHidden;
  if(desktopCompanion.hidden!==wantHidden)desktopCompanion.hidden=wantHidden;
  if(companionReopen.hidden!==wantReopen)companionReopen.hidden=wantReopen;
  if(wantHidden)return;
  const h2=desktopCompanion.querySelector('h2'),pEl=desktopCompanion.querySelector('p'),listEl=desktopCompanion.querySelector('.companion-points'),link=desktopCompanion.querySelector('a.companion-open');
  if(h2.dataset.rawTitle!==state.title){
    h2.dataset.rawTitle=state.title;
    h2.dir='ltr';
    const sep=' · ',idx=state.title.indexOf(sep);
    if(idx>0){
      const a=document.createElement('bdi'),b=document.createElement('bdi');
      a.dir='ltr';a.textContent=state.title.slice(0,idx);
      b.dir='auto';b.textContent=state.title.slice(idx+sep.length);
      h2.replaceChildren(a,sep,b);
    }else h2.textContent=state.title;
  }
  if(pEl.textContent!==state.preview)pEl.textContent=state.preview;
  if(pEl.hidden!==!state.preview)pEl.hidden=!state.preview;
  if(!listEl.hidden)listEl.hidden=true;
  if(listEl.childElementCount)listEl.replaceChildren();
  if(link.textContent!==state.linkText)link.textContent=state.linkText;
  if(link.getAttribute('href')!==state.linkHref)link.setAttribute('href',state.linkHref);
}
async function relatedPassage(){
  const generation=++companionGeneration;
  const mcqHost=(currentMode==='questions'||cid==='bank')?$('#mcqViewport:not([hidden])'):null;
  const questionActive=!!mcqHost&&(currentMode==='questions'||cid==='bank');
  const reading=(readingPage||questionActive)&&currentView==='reader'&&!panel.open&&!statisticsTitle;
  const hideAll=()=>renderCompanionState({hidden:true,reopenHidden:true});
  if(!wideReader.matches||!reading){hideAll();return;}
  if(!questionActive&&cid==='articles'){hideAll();return;}
  const selected=cid,base=cid.replace(/s$/,''),study=base==='law'?'laws':base+'s';
  let target=currentMode==='read'?study:base;
  const qHref=mcqHost?.dataset.currentReadHref||'';
  const qChapter=mcqHost?.dataset.currentChapter||'';
  const qPage=mcqHost?.dataset.currentPage||'';
  const qAnchor=mcqHost?.dataset.currentAnchor||'';
  if(questionActive){
    if(!qHref&&!qPage){hideAll();return;}
    target=qChapter||(qHref?new URL(qHref,location.href).searchParams.get('chapter'):'')||base;
  }
  if(!manifestChapters.some(c=>String(c.number)===target)){hideAll();return;}
  if(companionCollapsed&&(questionActive||currentMode==='read')){
    renderCompanionState({hidden:true,reopenHidden:false},mcqHost||readerScroll);return;
  }
  const top=readingTopEdge();
  let title='',preview='',linkText='',linkHref='',resolvedTarget=target;
  if(!questionActive&&currentMode==='read'){
    const pos=readPositionInfo(top);
    const key='study:'+target;
    let prep=companionPrepared.get(key);
    if(!prep){
      hideAll();
      try{prep=await ensureCompanionDoc(target,'study');}catch{companionDocs.delete(key);return;}
      if(generation!==companionGeneration||selected!==cid||currentMode!=='read')return;
    }
    const item=matchStudyForRead(prep,pos);
    if(!item||/^(?:sources?|references?|asked)\s*[:·]/i.test(item.text.trim())){hideAll();return;}
    title=item.sectionTitle?'Summary · '+item.sectionTitle:'Summary passage';
    preview=bestCompanionExcerpt(item.text,(pos.blockText||'')+' '+pos.headingText,420,[],item.trailingCite);
    linkText='Open summary passage';
    linkHref='?chapter='+encodeURIComponent(target)+(item.anchor?'#'+encodeURIComponent(item.anchor):'');
  }else if(questionActive){
    const key='read:'+target;
    let prep=companionPrepared.get(key);
    if(!prep){
      hideAll();
      try{prep=await ensureCompanionDoc(target,'read');}catch{companionDocs.delete(key);return;}
      if(generation!==companionGeneration||selected!==cid)return;
      if($('#mcqViewport:not([hidden])')?.dataset.currentReadHref!==qHref)return;
    }
    const pageNum=Number(qPage||0);
    let qQuery=mcqHost.dataset.passageQuery||'',chosen=null;
    if(qAnchor&&!/^p\d+$/.test(qAnchor)){
      const el=prep.doc.querySelector('#'+CSS.escape(qAnchor));
      const block=el?.closest('p,li');
      if(block&&!block.closest(READ_DOC_EXCLUDED_SEL)){
        const txt=cleanCompanionText(block);
        if(isRealReadProse(block,txt))qQuery=txt+' '+qQuery;
      }
    }
    chosen=pickBestReadPassage(prep,pageNum,qQuery,[],qAnchor,true);
    if(!chosen){hideAll();return;}
    const outPage=pageNum||chosen.page||0;
    const outAnchor=qAnchor||(outPage?'p'+outPage:chosen.item.anchor);
    title='Book passage';
    preview=bestCompanionExcerpt(chosen.item.text,qQuery,420);
    linkText=outPage?'Open page '+outPage:'Open book passage';
    linkHref='?chapter='+encodeURIComponent(target)+'&examBack=1'+(outAnchor?'#'+encodeURIComponent(outAnchor):'');
  }else{
    const cited=studyCitationAtReadingLine(base,top);
    if(!cited){hideAll();return;}
    resolvedTarget=cited.chapter||base;
    if(!manifestChapters.some(c=>String(c.number)===resolvedTarget))resolvedTarget=base;
    const key='read:'+resolvedTarget;
    let prep=companionPrepared.get(key);
    if(!prep){
      hideAll();
      try{prep=await ensureCompanionDoc(resolvedTarget,'read');}catch{companionDocs.delete(key);return;}
      if(generation!==companionGeneration||selected!==cid||currentMode!=='study')return;
    }
    let pageNum=cited?.page||0;
    if(!pageNum&&cited?.objectId){
      const oid=cited.objectId;
      pageNum=prep.objectPageMap.get(oid)||(/^[a-z]$/.test(oid.slice(-1))?prep.objectPageMap.get(oid.slice(0,-1)):0)||0;
    }
    const hasPageContent=p=>(prep.pageProse.get(p)?.length||0)>0||(prep.pageTables.get(p)?.length||0)>0;
    if(pageNum>0&&!hasPageContent(pageNum)&&cited?.allPages?.length){
      const alt=cited.allPages.find(hasPageContent);
      if(alt)pageNum=alt;
    }
    if(!pageNum&&!cited.lawAnchor){hideAll();return;}
    if(cited.lawAnchor&&!prep.doc.getElementById(cited.lawAnchor)){hideAll();return;}
    const chosen=pickBestReadPassage(prep,pageNum,cited.queryText||'',cited.objectLabels||[],cited.lawAnchor||'',true);
    if(!chosen||(!cited.lawAnchor&&!scoreCompanionCandidate(chosen.item.text,chosen.item.tokens,extractCompanionTokens(cited.queryText,true),buildObjectLabelRegexes(cited.objectLabels||[])))){
      hideAll();return;
    }
    const outPage=pageNum||chosen.page||0;
    const outAnchor=outPage?'p'+outPage:(cited?.lawAnchor||chosen.item.anchor||'');
    title='Book passage';
    preview=bestCompanionExcerpt(chosen.item.text,cited?.queryText||'',420,cited?.objectLabels||[]);
    linkText=outPage?'Open page '+outPage:'Open book passage';
    linkHref='?chapter='+encodeURIComponent(resolvedTarget)+(outAnchor?'#'+encodeURIComponent(outAnchor):'');
  }
  if(!preview||/^(?:sources?|references?|asked)\s*[:·]/i.test(preview.trim())){hideAll();return;}
  if(!questionActive&&currentMode==='study'&&requestedStudyPassage!==cid){
    renderCompanionState({hidden:true,reopenHidden:false});return;
  }
  renderCompanionState({hidden:false,reopenHidden:true,title,preview,linkText,linkHref},mcqHost||readerScroll);
}
function scheduleCompanion(){
  if(companionRaf)return;
  // Matching the passage reads text geometry; let the chapter paint first.
  companionRaf=requestAnimationFrame(()=>setTimeout(()=>{
    companionRaf=0;
    relatedPassage();
  },0));
}
wideReader.addEventListener('change',scheduleCompanion);
readerScroll.addEventListener('scroll',()=>{if(wideReader.matches)scheduleCompanion();},{passive:true});
readerScroll.addEventListener('toggle',e=>{if(wideReader.matches&&e.target?.closest?.('#copy'))scheduleCompanion();},true);
document.addEventListener('reader-route-ready',scheduleCompanion);
document.addEventListener('hazzard-question-change',scheduleCompanion);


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
  foldFrontEditorialNotes(copy,cid);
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
  articleCache.set(mountedId,{copy,unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory,retainedMarkIds,provenanceRegistry,highlightAliases,examPages,readingPeak,saved:localStorage.getItem(highlightStorageKey)});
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
async function loadArticle(id,force,isCurrent,superseded){
  const nextKey='stage-a-highlights-v1:'+id,raw=localStorage.getItem(nextKey);
  if(force)evictCachedArticle(id);
  const cached=force?null:articleCache.get(id);
  const reusable=cached&&cached.saved===raw;
  if(cached&&!reusable)evictCachedArticle(id);
  const readingRoute=/^(?:\d+s?|laws?|articles)$/.test(id)&&(!manifestLoaded||manifestChapters.some(c=>String(c.number)===id||String(c.number)===id.replace(/s$/,'')));
  let articleRequest=reusable?cached.copy:null;
   const harrisonPage=harrisonLesson(id)&&manifestChapters.some(ch=>String(ch.number)===id);
  if(!articleRequest&&harrisonPage){
    articleRequest=loadReadingModules().then(()=>chapterArticle(id,true));
  }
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
    articleRequest=loadReadingModules().then(()=>isCurrent()?chapterArticle(id,true):null);
  }
  const metadataRequest=!reusable&&readingRoute?Promise.all([
    chapterMarkUnits(id),emptyProvenance,
    (/^\d+s?$/.test(id) ? HazzardEvidence.forChapter(id).then(ref=>ref.highlightAliases??readingJSON('data/highlight-aliases.json')) : readingJSON('data/highlight-aliases.json')).catch(()=>null)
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
    highlightAliases,examPages,readingPeak,contentsTargets,syncedHighlightRaw};
  const wasInert=readerScroll.inert;
   let mounted=false;
  readerScroll.inert=true;
  try{
    copy=next;copy._mounting=true;cid=id;readingPage=reading;
    highlightStorageKey=nextKey;numberingKey='hazzard-number-points:'+id;numbering=localStorage.getItem(numberingKey)==='1';
    highlightLoadFailed=false;highlightSaveFailed=false;
    if(reusable){
      ({unitMap,placedUnits,rangeMarks,unplacedRanges,highlightHistory,retainedMarkIds,provenanceRegistry,highlightAliases,examPages,readingPeak}=cached);
    }else{
      unitMap=new Map();placedUnits=new Map();rangeMarks=new Map();unplacedRanges=[];highlightHistory=[];readingPeak={ratio:0};
      [retainedMarkIds,provenanceRegistry,highlightAliases]=metadata||[null,emptyProvenance,[]];
      if(id==='law'||id==='laws')copy.lang='he';
      if(reading){
        try{const saved=readHighlights();HazzardStudyPage.prepareWording(copy,saved);HazzardFlashcards.foldRecall?.(copy,id,saved);}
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
        if(id==='articles'&&window.HazzardLawCards?.bulletAliases){
          highlightAliases=[...(highlightAliases||[]),...HazzardLawCards.bulletAliases(copy,'articles')];
        }
        if(unitMap.size>250){await macroYield();if(stale())return;}
        const firstBookMark=copy.querySelector('mark:not([data-marked])');
        if(firstBookMark){const note=document.createElement('p');note.className='printed-mark-legend';note.dataset.readerMetadata='printed-mark';
          note.textContent='Marked in your printed book';(firstBookMark.closest('p,li,blockquote,figure')||firstBookMark).before(note);}
        renderBookObjects();renderVerification();
        if(unitMap.size>250){await macroYield();if(stale())return;}
        await decorateArticle(stale);
        if(stale())return;
        // Section citations such as (§15(א)) read left-to-right inside Hebrew law text; isolated inside their units.
        if(id==='law'){await HazzardLoadScript('js/law-cards.js');if(stale())return;HazzardLawCards.isolateLocators(copy);}
     const chEntry=orderedChapters.find(c=>String(c.number)===baseChapterId(cid));
         if(chEntry)HazzardChapterContent.presentChapter(copy,cid,chEntry.title,{hamsNotes:chEntry.hamsNotes===true});
         HazzardReading.finishSources(copy,cid,chEntry?.title);
        disableTextDrag(copy);
       }else if(harrisonPage&&!copy.dataset.notLoaded){
         HazzardReading.finishSources(copy,id);
       }else if(id==='drugs'){await HazzardLoadScript('js/drug-index.js');if(stale())return;await HazzardDrugs.mount(copy);if(stale())return;}
    }
    if(stale())return;
    closeStatistics();disposeQuestions();
    if(!reading){document.body.classList.remove('with-section-outline');renderCompanionState({hidden:true,reopenHidden:true});$('#readerSectionOutline')?.setAttribute('hidden','');}
    else if(id==='articles')renderCompanionState({hidden:true,reopenHidden:true});
    if(zoom.open)zoom.close();if(chapterInfo().open)chapterInfo().close();
    $('#reader .chapter-nav.endcap')?.remove();
    requestedChapter=id;chapterTitle=next.dataset.notLoaded?(next.querySelector('h1')?.textContent||'Chapter unavailable'):resolvedTitle;
    if(reading)lastChapterContext=baseChapterId(id);
    $('#penNumbers').setAttribute('aria-checked',String(numbering));
    examIndex=-1;userScrolled=false;lastReaderY=0;lastReadingAnchor=null;
    scrollPositions.delete(readerScroll);findMatches=[];findIndex=-1;clearLanding();
    notebookCache=null;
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
        highlightAliases,examPages,readingPeak,contentsTargets,syncedHighlightRaw}=previous);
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
  if(reading)HazzardFlashcards.install(copy,id,button=>openPanel('flashcards',button),viewport,()=>setPanelExpanded(true));
  measureTables();
  $('#examPagesToggle')?.closest('li')?.remove();
  return reading&&!reusable;
}
function loadReadingModules(){
  return Promise.all(['marked.min','reader-markdown','study-page','reading-layout','memory-aids','flashcards'].map(name=>HazzardLoadScript('js/'+name+'.js')));
}
const nearbyDiagrams=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(!isIntersecting)continue;
    nearbyDiagrams.unobserve(target);
    HazzardLoadScript('js/study-diagrams.js').then(()=>{
      if(copy.contains(target))HazzardDiagrams.mount(target);
    }).catch(()=>{/* The original text remains available if the diagram cannot be drawn. */});
  }
},{root:readerScroll,rootMargin:'800px 0px'});
function watchChapterDiagrams(){
  nearbyDiagrams.disconnect();
  for(const code of copy.querySelectorAll('pre>code:is(.language-flow,.language-chart)')){
    if(!code.closest('.study-diagram'))nearbyDiagrams.observe(code.parentElement);
  }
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
    if(url.hash?.startsWith('#search-'))return readJSON(PLACE_KEY,{}).chapters?.[chapter]?.summaryMode!=='full';
    if(url.hash&&!url.hash.startsWith('#bm-')||['studyQ','studyP','mark','find'].some(k=>url.searchParams.has(k)))return false;
    const forced=url.searchParams.get('focus');if(forced==='full')return false;if(forced==='revision')return true;
    const place=readJSON(PLACE_KEY,{}).chapters?.[chapter];
    // A deliberate view preference and the layout of the last saved sentence can differ.
    // Records from before Quick revision could be saved were captured in the full chapter.
    if(url.searchParams.has('resume')&&place?.ratio>0)return place.readingLayout==='quick';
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
   loadingRoute=true;scrollIntentUntil=0;cancelPlaceSave();
  try{
  const priorURL=activeURL;
  const activeSnap=snap||state?.hazzardSnapshot||null;
  if(tableDialog?.open&&url.href!==tableDialogURL)tableDialog.close();
  const requested=url.href;router.canonical(url);
  const params=url.searchParams;
  if(params.get('chapter')==='syllabus'){
    params.delete('chapter');params.set('practice','1');params.set('panel','syllabus');
  }
  if(params.get('chapter')==='bank'){
    params.delete('redo');
    if(['#unsure','#changed'].includes(url.hash))url.hash='#saved';
    if(!params.has('q')&&!params.has('session')){
      if(params.has('lists'))url.hash=url.hash==='#missed'?'#missed':'#saved';
      if(params.has('concepts')||url.hash==='#missed'){url.search='?stats=1';url.hash='weak-spots';}
      else if(url.hash==='#flags'){url.search='?practice=1';url.hash='';}
      else if(!url.hash&&!['review','saved','practiceResume','sitting','concept','weakDrill','startPractice'].some(key=>params.has(key))){
        params.set('browse','1');
      }
    }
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
  if(!opensOnHome&&!stats&&/^(?:\d+s?|laws?|articles)$/.test(routeChapter))lastChapterContext=baseChapterId(routeChapter);
  const screen=settings?tabDestinations.settings:tabDestinations[tab]||[opensOnHome?'desk':'reader',hub?'practice':null];
   currentMode=launchParams.get('view')==='questions'?'questions':/^(?:\d+s|laws|articles)$/.test(routeChapter)||harrisonLesson(routeChapter)?'study':'read';
  chapterHeader.classList.toggle('study-header',!opensOnHome&&!stats&&/^(?:\d+s?|laws?|articles)$/.test(routeChapter));
  if(wideReader.matches&&!opensOnHome&&!stats&&currentMode!=='questions'&&/^(?:\d+s?|laws?|articles)$/.test(routeChapter)){
    document.body.classList.toggle('with-section-outline',currentMode==='read'&&!HazzardSections.panelPreference('sectionsHidden'));
  }
  delete document.documentElement.dataset.initialChapter;
  if(stats||hub||tab==='notebook'||tab==='chapters'){
    await HazzardLoadScript('js/question-data.js');
    if(!isCurrent())return;
  }
  if(tab==='notebook'){
    await loadReadingModules();
    if(!isCurrent())return;
  }
  else if(tab==='chapters')loadReadingModules().catch(()=>{});
   let freshArticle=false;
   if(!opensOnHome&&!stats){
    const sourceChanged=(routeChapter==='laws'||routeChapter==='articles')&&(url.searchParams.get('lawCard')||'')!==(copy.dataset.lawSource||'');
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
  await renderScreen(restored,activeSnap);
  if(!isCurrent())return;
  const revisionFocus=!opensOnHome&&!stats&&!panelName&&currentMode==='study'&&showShort&&!copy.dataset.notLoaded;
  HazzardRevisionFocus.sync(revisionFocus);
  if(!opensOnHome&&!stats){
     chapterNavigation();syncLibraryHeader();syncTabs();
     const tail=freshArticle&&!back&&!activeSnap?.readerY&&!state?.hazzardTabReturn?openingBookTail(copy,routeChapter):null;
     delete readerScroll.dataset.pendingLayout;
     if(tail){
       await appendBookTail(copy,tail,isCurrent);
       if(!isCurrent())return;
     }
    const showQuestions=currentMode==='questions'||['bank','mock'].includes(routeChapter);
    if(showQuestions&&!copy.dataset.notLoaded){
      if(launchParams.get('simulation')==='1')await loadPastExams();
      else await HazzardLoadScript('js/mcq-view.js');
      await Promise.all(['question-data','marked.min','reader-markdown','study-page','reading-layout','flashcards'].map(name=>HazzardLoadScript('js/'+name+'.js')));
      await Promise.all([
        HazzardLoadScript('js/question-search.js'),HazzardLoadScript('js/practice-directory.js'),HazzardLoadScript('js/mistake-cards.js'),HazzardLoadScript('js/image-dimensions.js'),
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
       if(closingZoomPlace?.url===url.href){
         restoreViewerPlace(closingZoomPlace);closingZoomPlace=null;
         }else if(activeSnap?.mcq&&!activeSnap.mcq.browsing&&!activeSnap.mcq.simulationResult){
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
    if(currentMode!=='questions'&&/^(?:\d+s?|laws?|articles)$/.test(routeChapter))reopenSavedTable(copy,{chapter:routeChapter});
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
  activeURL=url.href;HazzardEvidence.backControl($('#readerViewport'));syncTabs();syncMarkingUI();viewport();
  if(!opensOnHome&&!stats&&currentMode!=='questions')watchChapterDiagrams();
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
  if(back&&panel.open&&panel.dataset.currentPane==='notebook')restoreNotebookRow();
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

await router.start(renderRoute,leaveRoute,captureRouteSnapshot);
window.HazzardPrepareUpdate=prepareReaderUpdate;
delete document.documentElement.dataset.resolvingRoot;
 dispatchEvent(new Event('hazzard-reader-ready'));
 };
 const parsed=new Promise(resolve=>{
   if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',resolve,{once:true});
   else resolve();
 });
 parsed.then(()=>{
   const modules=document.querySelector('#readerModules').content.querySelectorAll('script:not([data-on-demand])');
   return Promise.all(Array.from(modules,node=>HazzardLoadScript(node.getAttribute('src'))));
 }).then(bootReader).catch(error=>{
   console.error('Reader start failed:',error);HazzardBootFailure(error);
 });
}
