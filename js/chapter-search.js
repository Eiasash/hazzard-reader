window.HazzardCreateChapterSearch=reader=>{
  const {$,$$,examYieldRank,manifestChapters,macroYield,baseChapterId,orderedChapters,harrisonLesson,syllabusLabel,rankedChapterId,excludedSyllabusChapters,chapterNumberOrder,CHAPTER_SORT_KEY,syncLibraryHeader,readingJSON,cleanSearchSnippet,scrollPositions,snippetDirection,notebookElement,notebookTitle,notebookQuestionGroup,scripts,searchWord}=reader;
let chapterSort=reader.preferredChapterSort;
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
    label.className='chapter-row-title';label.textContent=id==='law'?'Israeli law':harrisonLesson(studyId)?notebookTitle(id,entry.title,false):entry.title;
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
function routeChapterSort(){
  chapterSort=new URL(location.href).searchParams.get('chapterSort')==='weak'?'weak':reader.preferredChapterSort;
  paintChapterSort();
}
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
$('#chapterSortChoices').onclick=async event=>{
  const order=event.target.closest('button')?.dataset.order;
  if(!order||order===chapterSort)return;
  chapterSort=reader.preferredChapterSort=order;const url=new URL(location.href);
  paintChapterSort();
  if(chapterSort==='weak')url.searchParams.set('chapterSort','weak');else url.searchParams.delete('chapterSort');
  try{const raw=localStorage.getItem(CHAPTER_SORT_KEY);if(raw!==null&&!['number','title','yield','recent','weak'].includes(raw))HazzardStorage.preserveUnreadable(CHAPTER_SORT_KEY,raw);HazzardStorage.setItem(CHAPTER_SORT_KEY,chapterSort);}catch{}
  HazzardScreenResume.keep({},url);await sortChapterRows();refreshLibraryMarks();syncLibraryHeader();searchChapters();
};
async function refreshLibraryMarks(){
  if(reader.currentView!=='library')return;
  ensureChapterRows();
  const rows=$$('#chapterRows [data-chapter-row]');
  try{
    const [,{stats,evidence,law,articles,examShares,examShareOrder}]=await Promise.all([
      HazzardLoadScript('js/stats.js'),HazzardStudyHome.libraryStats()
    ]);
    if(reader.currentView!=='library')return;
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
      const measured=reader.chapterMeasure(key,evidence,model,law,articles,choice);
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
let searchTicket=0,searchTimer;
const chapters=new Map(manifestChapters.map(entry=>[String(entry.number),entry]));
// Use the longest necessary run in the query and its clinical alias. A
// candidate group still has to pass the ordinary matcher. If no complete
// matches exist, look up substrings in the same directory for partial hits.
const anchor=text=>(text.match(/[0-9a-z_\u05d0-\u05ea]+/g)||[]).sort((a,b)=>b.length-a.length)[0];
async function searchParts(read,query,partial){
  const {count,buckets}=await read('parts');
  const key=anchor(query);
  if(!key)return Array.from({length:count},(_,i)=>i);
  const found=new Set();
  if(partial){
    const parts=await Promise.all(Array.from({length:buckets},(_,i)=>read('terms-'+i)));
    for(const part of parts)for(const word in part){
      if(word.includes(key))for(const i of part[word])found.add(i);
    }
  }else{
    const alias=aliasFor(query)?.term;
    for(const word of [key,alias&&anchor(alias)]){
      if(!word)continue;
      const group=(word.charCodeAt(0)+word.charCodeAt(word.length-1)+word.length)%buckets;
      const terms=await read('terms-'+group);
      if(Object.hasOwn(terms,word))for(const i of terms[word])found.add(i);
    }
  }
  return [...found];
}
// Chapter names a reader types: Hebrew names and spellings, abbreviations. One row per chapter term, names split by |;
// the term is what the same subject is called in the text.
const clinicalAliases = new Map([
  ['שבריריות|שברירי|שבירות','42','frailty'],['נפילות|נפילה','43','falls'],['tug','43','timed up and go'],['הפרעות שינה|הפרעת שינה|נדודי שינה|אינסומניה','44','insomnia'],
  ['שינה','44','sleep'],['דום נשימה בשינה|osa','44','sleep apnea'],['סינקופה|עילפון|התעלפות','45','syncope'],['סחרחורת|סחרחורות','45','dizziness'],
  ['פצעי לחץ|פצע לחץ|כיבי לחץ|כיב לחץ|bedsore|bedsores','46','pressure injuries'],
  ['אי נקיטת שתן|אי שליטה|אי שליטה על שתן|אי שליטה במתן שתן|דליפת שתן|בריחת שתן','47','urinary incontinence'],
  ['התעללות|התעללות בקשישים|התעללות בזקנים|elder abuse','48','elder mistreatment'],['סרקופניה','49','sarcopenia'],['ניידות|הליכה','50','mobility'],
  ['אוסטאופורוזיס|אוסטיאופורוזיס|בריחת סידן','51','osteoporosis'],['אוסטאוארטריטיס|אוסטיאוארטריטיס|שחיקת סחוס|שחיקת מפרקים|oa','52','osteoarthritis'],
  ['שבר ירך|שבר בירך|שברי ירך|שבר צוואר הירך|שבר בצוואר הירך','53','hip fracture'],['פעילות גופנית|התעמלות','54','exercise'],['שיקום','55','rehabilitation'],
  ['fim','55','functional independence measure'],['mci|ירידה קוגניטיבית|ירידה קוגניטיבית קלה','57','mild cognitive impairment'],
  ['דליריום|בלבול|בלבול חריף|מצב בלבולי חריף','58','delirium'],['cam','58','confusion assessment method'],['דמנציה|שיטיון|קיהיון','59','dementia'],
  ['אלצהיימר|מחלת אלצהיימר','59','alzheimer'],['dlb','59','dementia with lewy bodies'],['normal pressure hydrocephalus','59'],
  ['bpsd|הפרעות התנהגות|תסמינים התנהגותיים','60','behavioral and psychological symptoms of dementia'],['פרקינסון|מחלת פרקינסון','61','parkinson'],
  ['שבץ|שבץ מוחי|אירוע מוחי|cva','62','stroke'],['tia','62','transient ischemic attack'],['tbi|חבלת ראש','64','traumatic brain injury'],['דיכאון|דכאון|mdd','65','depression'],
  ['חרדה|חרדות','66','anxiety'],['אובדנות','66','suicide'],['טיפול פליאטיבי|פליאטיבי|סוף החיים','67','palliative'],['הוספיס','70','hospice'],
  ['כאב|כאבים|טיפול בכאב|שיכוך כאב','68','pain'],['אתיקה','72','ethics'],['מחלת לב כלילית|מחלה כלילית|cad|ihd','74','coronary'],
  ['מסתמים|מחלות מסתמים|מחלת מסתמים','75','valvular'],['היצרות אאורטלית|היצרות מסתם אאורטלי|tavi|tavr','75','aortic stenosis'],
  ['אי ספיקת לב|chf|hfpef|hfref','76','heart failure'],['פרפור פרוזדורים|פרפור עליות|פרפור פרוזדורי|af|afib|a fib','77','atrial fibrillation'],
  ['הפרעות קצב|הפרעת קצב','77','arrhythmia'],['מחלת כלי דם היקפית|pad|pvd','78','peripheral arter'],['יתר לחץ דם|לחץ דם גבוה|htn','79','hypertension'],
  ['copd|קופד|מחלת ריאות חסימתית','81','chronic obstructive pulmonary disease'],['אי ספיקת כליות|אי ספיקת כליה|מחלת כליות','83','kidney disease'],
  ['aki','83','acute kidney injury'],['ckd','83','chronic kidney disease'],['דיברטיקוליטיס','84','diverticulitis'],['gerd|צרבת|רפלוקס','85','gastroesophageal reflux'],
  ['כיב פפטי|כיב קיבה','85','peptic ulcer'],['עצירות','87','constipation'],['סרטן','88','cancer'],['סרטן שד|סרטן השד','89','breast cancer'],
  ['סרטן ערמונית|סרטן הערמונית','90','prostate cancer'],['סרטן ריאה|סרטן הריאה|סרטן ריאות','91','lung cancer'],['סרטן מעי|סרטן המעי הגס|סרטן מעי גס','92','colorectal'],
  ['סרטן עור|סרטן העור','93','skin cancer'],['מלנומה','93','melanoma'],['אנמיה','94','anemia'],['מיאלומה|מיאלומה נפוצה','95','myeloma'],
  ['dvt|vte|פקקת|תסחיף ריאתי','96','venous thromboembolism'],['בלוטת התריס|בלוטת המגן|תירואיד','98','thyroid'],
  ['underactive thyroid|תת פעילות בלוטת התריס|תת תריסיות','98','hypothyroidism'],['סוכרת|סכרת|dm|t2dm','99','diabetes'],['pmr','100','polymyalgia rheumatica'],
  ['gca','100','giant cell arteritis'],['דלקת מפרקים שגרונית|ra','101','rheumatoid arthritis'],['כאב גב|כאבי גב','102','back pain'],
  ['היצרות תעלת השדרה','102','spinal stenosis'],['פיברומיאלגיה','103','fibromyalgia'],['זיהומים|זיהום','104','infection'],['אנטיביוטיקה','104','antibiotic'],
  ['דלקת ריאות','105','pneumonia'],['שחפת|tb','105','tuberculosis'],['uti|דלקת בדרכי השתן|זיהום בדרכי השתן|דלקת שתן|זיהום בשתן','106','urinary tract infection'],
  ['shingles|הרפס זוסטר|שלבקת חוגרת','107','herpes zoster'],['שפעת','108','influenza'],['קורונה','108','covid'],['הערכה גריאטרית|cga','8','geriatric assessment'],
  ['כשירות','10','capacity'],['בדיקות סקר','11','screening'],['חיסונים|חיסון','11','vaccin'],['מיון','15','emergency department'],
  ['בית אבות|בתי אבות|מוסד סיעודי','16','nursing home'],['polypharmacy|ריבוי תרופות|פוליפרמציה','22','polypharmacy'],['אלכוהול|alcohol','23','alcohol'],
  ['לפני ניתוח|טרום ניתוח','27','preoperative'],['הרדמה','28','anesthesia'],['תזונה','30','nutrition'],['תת תזונה','30','malnutrition'],['השמנה','30','obesity'],
  ['peg|גסטרוסטומיה','30','gastrostomy'],['בליעה|הפרעות בליעה|הפרעת בליעה|דיספגיה','31','dysphagia'],['בריאות הפה','32','oral health'],['ראייה|לקות ראייה','33','low vision'],
  ['קטרקט','33','cataract'],['שמיעה|ירידה בשמיעה|לקות שמיעה|ליקוי שמיעה','34','hearing'],['bph|ערמונית מוגדלת|הגדלת ערמונית','38','benign prostatic'],
  ['היפונתרמיה','39','hyponatremia'],['aredia',null,'pamidronate'],['חוק|ישראל|ברוקדייל|אפוטרופוס|אפוטרופסות|ייפוי כוח|ייפוי כוח מתמשך|הנחיות מקדימות','law'],
  ['מאמרים|p005|beers|aa iwg|vascog','articles']
].flatMap(([names,chapter,term])=>names.split('|').map(name=>[name,{chapter,term}])));
// Hyphens and quotation marks vary in Hebrew typing: אי-ספיקת לב, מלר"ד.
const aliasFor=query=>clinicalAliases.get(query.toLowerCase().replace(/[-\u05be\u2013]/g,' ').replace(/["'\u05f3\u05f4]/g,'').trim());
let librarySearch,chapterListY=null,libraryQuestions;
// A search left for this long is over: the chapter list opens instead.
const SEARCH_KEPT=4*3600000,searchOver=at=>!(Date.now()-at<SEARCH_KEPT);
// The library screen to restore: from this visit's snapshot, else the last search on this device.
function savedLibrary(snapshot){
  const saved=snapshot?.library||HazzardScreenResume.get('chapters');
  if(!saved?.query?.trim()||!searchOver(snapshot?.library?snapshot.capturedAt:saved.at))return saved;
  HazzardScreenResume.set('chapters',null);
  return null;
}
let hiddenAt=0;
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){hiddenAt=Date.now();return;}
  const input=$('#chapterSearch');
  if(hiddenAt&&searchOver(hiddenAt)&&reader.currentView==='library'&&input.value.trim()){input.value='';input.oninput();}
});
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
  if(reader.currentView==='library'&&libraryQuestions?.state.unansweredOnly&&libraryQuestions.button.isConnected){
    const groups=Object.fromEntries($$('#chapterResults details[data-search-group]').map(d=>[d.dataset.searchGroup,d.open]));
    searchChapters(groups);
  }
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
  const state=query.trim()?{query,scopes:librarySearch.scopes,at:Date.now()}:null;
  if(state&&includePosition){
    state.groups=Object.fromEntries($$('#chapterResults details[data-search-group]').map(d=>[d.dataset.searchGroup,d.open]));
    state.windowY=scrollY;state.listY=chapterListY;state.topBarHidden=reader.topBarHidden;
  }
  HazzardScreenResume.set('chapters',state);
}
function rememberLibrarySearchPosition(){
  if(reader.currentView==='library'&&$('#chapterResults').childElementCount)rememberLibrarySearch(true);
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
function libraryMatcher(query,includePartial){
  const literal=query.toLowerCase(),alias=aliasFor(literal)?.term,words=literal.split(' ');
  function match(text,title=false){
    if(!text)return null;
    const lower=text.toLowerCase();
    if(!lower.includes(words[0])&&(!alias||!lower.includes(alias)))return null;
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
      summary.append(notebookElement('span','',hits[0].label),notebookElement('small','',hits.length.toLocaleString('en-GB')));
      summary.lastElementChild.setAttribute('aria-label',hits.length+' matches');
      fold.append(summary,list);
      fold.open=groups?!!groups[key]:host.childElementCount<3;
      const fill=()=>{
        if(!fold.open||list.childElementCount)return;
        const batch=document.createDocumentFragment();
        for(const row of hits){
          const item=notebookElement('li'),link=notebookElement('a');
          link.href=row.href;
          // A table's own caption names it, so its tag says which view the row opens.
          const tag=notebookElement('span','search-source',row.tableCaption&&/^Table\s+\d/i.test(row.text)?row.view:row.source);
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
          link.append(tag,snippet);item.append(link);batch.append(item);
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
    if(reader.currentView==='library'&&!library.hasAttribute('data-searching'))restore();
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
  const sections=chapterOnly?null:readingJSON('data/search-sections.json').catch(()=>({}));
  await scripts(['chapter-content','search-terms']);
  if(ticket!==searchTicket)return;
   const match=libraryMatcher(query,true),rows=[],seen=new Set(),problems=[];
   const bookOrder=(a,b)=>Number(!/^\d+$/.test(a))-Number(!/^\d+$/.test(b))||String(a).localeCompare(String(b),'en',{numeric:true});
   const relevance=row=>row.titleMatch?-1:row.hit.exact?(row.heading?0:1):row.heading?2:row.number?3:4;
   const examRank=id=>examYieldRank.get(String(id))??9999;
   const compare=(a,b)=>relevance(a)-relevance(b)||Number(!!b.exam)-Number(!!a.exam)||examRank(a.chapter)-examRank(b.chapter)||
       bookOrder(a.chapter,b.chapter)||a.href.localeCompare(b.href);
   let earlyMatchCount=0;
   function showFirstMatches(){
     if(earlyMatchCount||ticket!==searchTicket||reader.currentView!=='library')return;
     const exact=rows.filter(row=>!row.hit.partial);
     if(!exact.length)return;
     earlyMatchCount=exact.length;
     renderLibraryHits(exact.sort(compare),host,groups);
     status.textContent=earlyMatchCount.toLocaleString('en-GB')+(earlyMatchCount===1?' match':' matches')+' so far';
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
  if(wants('summary')||wants('book')){
    const term=HazzardSearchTerms.compile(query),preferred=aliasFor(query)?.chapter;
    for(const entry of orderedChapters){
      const base=String(entry.number),text=notebookTitle(base),study=base==='law'?'laws':base==='articles'?base:base+'s';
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
   // The printed page itself comes before the places that mention it.
   const printed=!chapterOnly&&wants('book')&&/^(?:(?:pp?|page|\u05e2\u05de\u05d5\u05d3|\u05e2\u05de['\u05f3]?)\.?\s*(\d{1,4})|(\d{3,4}))$/iu.exec(query);
   if(printed){
     await scripts(['study-page']);
     if(ticket!==searchTicket)return;
     const number=Number(printed[1]||printed[2]),chapter=HazzardStudyPage.chapterForPage(number),text='Page '+number;
     const entry=orderedChapters.find(row=>String(row.number)===chapter);
     if(entry)add({...place(entry),text,titleMatch:true,hit:{at:0,length:text.length,exact:true},heading:true,source:'Book',href:'?chapter='+chapter+'#p'+number});
   }
   // A medicine by its name or an Israeli brand, matched by the Medicines index, unless a chapter title answers the word.
   const addMedicine=async slip=>{
     const medicine=await scripts(['drug-index']).then(()=>HazzardDrugs.named(query,slip)).catch(()=>null);
     if(medicine&&ticket===searchTicket)add({chapter:'drugs',label:'Medicines',text:medicine.label,titleMatch:true,hit:{at:0,length:medicine.label.length,exact:true},heading:true,source:'Medicine',href:'?chapter=drugs&drug='+encodeURIComponent(medicine.id)});
   };
   if(!chapterOnly&&!printed&&!scopes.length&&!rows.length){await addMedicine(false);if(ticket!==searchTicket)return;}
   if(!chapterOnly)showFirstMatches();
   if(!chapterOnly){
     // Let a title or clinical alias open immediately, even on a slow connection.
     if(earlyMatchCount)await macroYield();
     if(ticket!==searchTicket)return;
     const literal=query.toLowerCase(),tasks=[];
     const testSections=await sections;
     if(ticket!==searchTicket)return;
     function source(name,read,scan){
       const visited=new Set();
       const run=async partial=>{
         const ids=await searchParts(read,literal,partial);
         const consume=async()=>{
           let slice=performance.now();
           while(ticket===searchTicket&&ids.length){
             const id=ids.shift();
             if(visited.has(id))continue;
             visited.add(id);
             const rows=await read(id);
             if(ticket!==searchTicket)return;
             scan(rows);
             showFirstMatches();
             if(performance.now()-slice>12){await macroYield();slice=performance.now();}
           }
         };
         await Promise.all(Array.from({length:Math.min(4,ids.length)},consume));
       };
       tasks.push(partial=>run(partial).catch(()=>problems.push(name+' unavailable.')));
     }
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
          heading:true,number:true,source:'Table',href:'?chapter='+encodeURIComponent(id)+'#search-'+encodeURIComponent(JSON.stringify(dest)),tableCaption:true,view:/s$/.test(id)?'Summary':'Book'});
      }
     }
     source('Book and summary search',key=>readingJSON('data/search/'+key+'.json'),pages=>{
       for(const [id,blocks,kinds,tables] of pages){
         const entry=chapters.get(id);
         if(entry)scanChapter({entry,blocks,kinds,tables});
       }
     });
     if(wants('question')){
       const unansweredOnly=libraryQuestions?.state.unansweredOnly;
       const ready=scripts(['exam-evidence','question-data',...(unansweredOnly?['changed-questions']:[])]);
       const articles=new Set(),sources=new Map();
       source('Question search',async key=>{await ready;return HazzardQuestionData.searchPart(key);},rows=>{
         for(const [item,choices] of HazzardMCQ.pick('menu',{rows,unansweredOnly,questionOf:row=>row[0]})){
           if(item.retired||!choices)continue;
           let best=null;
           for(const value of [item.q,...choices,item.id]){
             const text=cleanSearchSnippet(value),hit=match(text);
             if(hit&&(!best||best.hit.partial&&!hit.partial||!hit.partial&&hit.exact&&!best.hit.exact))best={text,hit};
             if(best?.hit.exact)break;
           }
           if(!best)continue;
           const [chapter,groupLabel]=notebookQuestionGroup(item,articles,sources),exam=item.kind==='past';
           add({...best,chapter,label:groupLabel,source:'Question',exam,title:exam?HazzardMCQ.sourceLabel(item):'',
             href:HazzardEvidence.questionURL(item.id)+'&findText='+encodeURIComponent(best.hit.term)});
         }
       });
     }
     const search=partial=>Promise.all(tasks.map(task=>task(partial)));
     const harrison=async()=>{
       if(!wants('book'))return;
       try{
         await HazzardLoadScript('js/law-cards.js');
         for(const row of await HazzardLawCards.searchHarrison(match)){
           add({...row,chapter:'harrison',label:'Harrison lessons',source:'Book'});
         }
         showFirstMatches();
       }catch{problems.push('Harrison search unavailable.');}
     };
     // Give the top matching book or question group the connection
     // first when the title did not already answer the query.
     if(earlyMatchCount)await Promise.all([search(false),harrison()]);
     else{
       await search(false);
       if(ticket!==searchTicket)return;
       await harrison();
     }
     if(ticket!==searchTicket)return;
     if(!rows.some(row=>!row.hit.partial)){if(!scopes.length)await addMedicine(true);await search(true);}
   }
  if(ticket!==searchTicket)return;
   rows.sort(compare);
   const whole=rows.filter(row=>!row.hit.partial);
   const opened=earlyMatchCount?Object.fromEntries([...host.querySelectorAll('details[data-search-group]')].map(fold=>[fold.dataset.searchGroup,fold.open])):null;
   renderLibraryHits(whole.length?whole:rows,host,opened?{...groups,...opened}:groups);
  const count=whole.length===1?'1 match':whole.length.toLocaleString('en-GB')+' matches';
  status.textContent=[whole.length?count:rows.length?'No exact matches - showing partial matches':'No matches.',...new Set(problems)].join(' ');
}
$('#chapterSearch').oninput=()=>{
  ++searchTicket;clearTimeout(searchTimer);
  $('#chapterResults').replaceChildren();
  $('#chapterSearchStatus').hidden=true;
  showLibrarySearch(!!$('#chapterSearch').value.trim());
  rememberLibrarySearch();
  searchTimer=setTimeout(searchChapters,65);
};
  return {savedLibrary,routeChapterSort,sortChapterRows,refreshLibraryMarks,get sort(){return chapterSort;},setLibrarySearch,searchChapters,refreshQuestionMenus,
    get options(){return librarySearch;},get listY(){return chapterListY;},set listY(y){chapterListY=y;}};
};
