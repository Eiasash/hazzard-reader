window.HazzardCreateChapterSearch=reader=>{
  const {$,$$,examYieldRank,manifestChapters,macroYield,baseChapterId,orderedChapters,harrisonLesson,syllabusLabel,excludedSyllabusChapters,chapterNumberOrder,CHAPTER_SORT_KEY,syncLibraryHeader,readingJSON,cleanSearchSnippet,scrollPositions,snippetDirection,notebookElement,notebookTitle,notebookQuestionGroup,scripts}=reader;
let chapterSort=reader.preferredChapterSort;
let chapterRowsBuilt=false;
function ensureChapterRows(){
  if(chapterRowsBuilt)return;
  chapterRowsBuilt=true;
  if(!manifestChapters.length){
    // The chapter list and its derived indexes are built together at startup.
    const row=notebookElement('li','',HazzardHealth.trouble.chapters+' ');
    const retry=notebookElement('button','','Retry');
    retry.type='button';retry.dataset.retry='';retry.onclick=()=>location.reload();
    row.append(retry);$('#chapterRows').append(row);
    return;
  }
  const frag=document.createDocumentFragment();
  for(const entry of orderedChapters){
    const id=String(entry.number),li=document.createElement('li');li.className='library-row';
    const studyId=id==='law'?'laws':id==='articles'?'articles':id+'s';
    const hasSummary=manifestChapters.some(c=>String(c.number)===studyId);
    li.dataset.hasSummary=String(hasSummary);li.dataset.hasBook=String(!entry.studyOnly&&id!=='articles');
    const name=document.createElement('a'),context=document.createElement('span'),label=document.createElement('strong'),info=document.createElement('span');
    name.className='chapter-name';name.dataset.chapter=hasSummary?studyId:id;name.href='?chapter='+encodeURIComponent(name.dataset.chapter);
    context.className='chapter-row-context';context.innerHTML='<svg class="chapter-ring" viewBox="0 0 40 40" aria-hidden="true"><circle class="mini-track" cx="20" cy="20" r="17.5"/><circle class="mini-value" cx="20" cy="20" r="17.5" pathLength="100"/></svg>';
    const number=document.createElement('span');if(id==='law'||id==='articles'||entry.beside)number.innerHTML=HazzardIcon(id==='law'?'book':'page');else number.textContent=id;
    context.append(number);
    label.className='chapter-row-title';label.textContent=id==='law'?'Israeli law':harrisonLesson(studyId)?notebookTitle(id,entry.title,false):entry.title;
    info.className='chapter-row-body';info.append(label);
    const status=document.createElement('small');status.className='library-status';info.append(status);
    name.append(context,info);li.append(name);
    if(entry.beside)li.dataset.beside=entry.beside;
    li.dataset.chapterRow=id;li.dataset.readingChapter=hasSummary?studyId:id;frag.append(li);
  }
  $('#chapterRows').append(frag);
  const harrison=notebookElement('li','library-group-label','Harrison');harrison.id='harrisonGroupLabel';$('#chapterRows').append(harrison);
  const basic=notebookElement('li','library-group-label','Harrison, basic track only');basic.id='harrisonBasicLabel';$('#chapterRows').append(basic);
  const group=document.createElement('li'),fold=document.createElement('details'),summary=document.createElement('summary'),list=document.createElement('ul');
  group.id='offSyllabusGroup';summary.textContent=syllabusLabel;list.className='rows';list.id='offSyllabusRows';
  fold.append(summary,list);group.append(fold);$('#chapterRows').append(group);
  placeChapterRows($$('#chapterRows [data-chapter-row]'));
}
const chosenTrack=()=>HazzardScreenResume.get('questions:bank')?.track||'Subspec';
function placeChapterRows(rows){
   const normal=$('#chapterRows'),off=$('#offSyllabusRows'),group=$('#offSyllabusGroup'),harrison=$('#harrisonGroupLabel'),basic=$('#harrisonBasicLabel');
   // On the subspecialty track the Harrison chapters of the syllabus come first.
   basic.hidden=chosenTrack()!=='Subspec';
   for(const row of rows){
     if(excludedSyllabusChapters.has(row.dataset.chapterRow))off.append(row);
     else{
       const number=/^H(\d+)$/.exec(row.dataset.chapterRow)?.[1];
       normal.insertBefore(row,!number?harrison:basic.hidden||HazzardChapterLabel.requiredHarrison.has(number)?basic:group);
     }
   }
}
function routeChapterSort(){
  chapterSort=reader.preferredChapterSort;
  paintChapterSort();
}
function paintChapterSort(){for(const button of $$('#chapterSortChoices button'))button.setAttribute('aria-pressed',String(button.dataset.order===chapterSort));}
async function sortChapterRows(){
  ensureChapterRows();
  if(chapterSort!=='number')return;
  const rows=$$('#chapterRows [data-chapter-row]');
  rows.sort((a,b)=>chapterNumberOrder(a.dataset.chapterRow,b.dataset.chapterRow));
  placeChapterRows(rows);
}
$('#chapterSortChoices').onclick=async event=>{
  const order=event.target.closest('button')?.dataset.order;
  if(!order||order===chapterSort)return;
  chapterSort=reader.preferredChapterSort=order;
  paintChapterSort();
  try{const raw=localStorage.getItem(CHAPTER_SORT_KEY);if(raw!==null&&!['number','title','yield','recent','weak'].includes(raw))HazzardStorage.preserveUnreadable(CHAPTER_SORT_KEY,raw);HazzardStorage.setItem(CHAPTER_SORT_KEY,chapterSort);}catch{}
  await sortChapterRows();refreshLibraryMarks();syncLibraryHeader();searchChapters();
};
async function refreshLibraryMarks(){
  if(reader.currentView!=='library')return;
  ensureChapterRows();
  const rows=$$('#chapterRows [data-chapter-row]');
  try{
    const [,{stats,evidence,law,articles}]=await Promise.all([
      HazzardLoadScript('js/stats.js'),HazzardStudyHome.libraryStats()
    ]);
    if(reader.currentView!=='library')return;
    const model=HazzardStats.model(stats),choice={...HazzardStats.poolChoice(),kind:'past',track:chosenTrack()};
    if($('#harrisonBasicLabel').hidden!==(choice.track!=='Subspec'))await sortChapterRows();
    $('#chapterPool')?.remove();

    const counted=[];
    for(const row of rows){
      const key=row.dataset.chapterRow;
      const measured=reader.chapterMeasure(key,evidence,model,law,articles,choice);
      const firstTry=HazzardStats.firstTry(measured);
      const status=row.querySelector('.library-status');
      const n=measured.total;
      const counts=choice.kind==='all'?[measured.past+' past',(n-measured.past)+' practice']:[n?n+HazzardStats.poolNoun(n,choice):''];
      status.textContent=[...counts,model.ready&&firstTry.enough?firstTry.label:''].filter(Boolean).join(' · ');
      counted.push({row,id:key,past:measured.past});
      const ring=row.querySelector('.chapter-row-context');
      ring.style.setProperty('--chapter-progress',String(measured.total?100*measured.answered/measured.total:0));
      ring.title=measured.answered+' of '+measured.total+HazzardStats.poolNoun(2,choice)+' answered';
      const weakHere=model.ready&&firstTry.enough&&firstTry.percent<80;
      row.toggleAttribute('data-weak',weakHere);
      row.querySelector('.chapter-name').ariaDescription=weakHere?'Below 80% right first time':null;
    }
    // A page without questions keeps its place after the chapter it belongs to.
    for(const item of counted)if(item.row.dataset.beside)item.past=counted.find(other=>other.id===item.row.dataset.beside)?.past||0;
    const examPlace=id=>choice.track==='Subspec'?examYieldRank.get(id.replace(/^(\d+|law)s$/,'$1'))??9999:0;
    if(chapterSort==='yield')placeChapterRows(counted.sort((a,b)=>b.past-a.past||examPlace(a.id)-examPlace(b.id)||chapterNumberOrder(a.id,b.id)).map(x=>x.row));
  }catch{for(const row of rows)row.querySelector('.library-status').textContent=HazzardHealth.trouble.history;}
}
let searchTicket=0,searchTimer,previewGroups;
const chapters=new Map(manifestChapters.map(entry=>[String(entry.number),entry]));
// One index per searched collection (the reading pages, the questions): its parts, and the parts that hold each printed
// word. The shared search terms say which words to look up; a candidate part still has to pass their matcher.
function searchIndex(read){
  let printed;
  const every=async()=>Array.from({length:(await read('parts')).count},(_,i)=>i);
  async function holding(word){
    const {buckets}=await read('parts');
    const terms=await read('terms-'+(word.charCodeAt(0)+word.charCodeAt(word.length-1)+word.length)%buckets);
    return Object.hasOwn(terms,word)?terms[word]:[];
  }
  // Every printed word with its parts. The runs of letters inside a word with digits (CHA2DS2) count with their word.
  const words=()=>printed ||= read('parts').then(({buckets})=>Promise.all(Array.from({length:buckets},(_,i)=>read('terms-'+i)))).then(groups=>{
    const map=new Map();
    for(const group of groups)for(const word in group)map.set(word,group[word]);
    // Added runs contain no digits, so visiting them cannot yield another run.
    map.forEach((parts,word)=>{
      if(!/\d/.test(word))return;
      for(const run of word.match(/[a-z\u05d0-\u05ea]{2,}/g)||[])map.set(run,[...new Set([...(map.get(run)||[]),...parts])]);
    });
    return map;
  }).catch(error=>{printed=null;throw error;});
  // The parts to read for the looked-up words. A plain word needs its own group of words only; a Hebrew word with its
  // attached letters, the beginning of words and a name known by its letters need every printed word. When those cannot
  // all be read, the word itself is still looked up.
  async function parts(keys){
    if(!keys.length)return every();
    const found=new Set(),add=list=>{for(const i of list||[])found.add(i);};
    const map=keys.some(key=>key.also||key.stem||key.splits)?await words().catch(()=>null):null;
    for(const key of keys){
      if(key.splits){
        if(!map)continue;
        // A name known by its letters: for each way they split into printed runs, the parts that print every run of it.
        for(const pieces of key.splits){
          const lists=pieces.filter(piece=>piece.length>1).map(piece=>map.get(piece));
          if(!lists.length||lists.includes(undefined))continue;
          for(const i of lists[0])if(lists.every(list=>list.includes(i)))found.add(i);
        }
      }else if(key.stem&&map){
        map.forEach((list,word)=>{if(word.startsWith(key.word))add(list);});
      }else if(map)for(const word of [key.word,...(key.also||[])])add(map.get(word));
      else add(await holding(key.word));
    }
    return [...found];
  }
  // When nothing matched whole: every part that prints the typed run inside a word.
  async function inside(key){
    if(!key)return every();
    const found=new Set();
    (await words()).forEach((list,word)=>{if(word.includes(key))for(const i of list)found.add(i);});
    return [...found];
  }
  return {read,holding,words,parts,inside};
}
const readingIndex=searchIndex(key=>readingJSON('data/search/'+key+'.json'));
const questionIndex=searchIndex(async key=>{await scripts(['question-data']);return HazzardQuestionData.searchPart(key);});
// The printed words of the searched collections, each with the number of parts that hold it.
const spread=new Map();
function printedWords(indexes){
  const id=indexes.length;
  if(!spread.has(id))spread.set(id,Promise.all(indexes.map(index=>index.words())).then(maps=>{
    const count=new Map();
    for(const map of maps)map.forEach((parts,word)=>count.set(word,(count.get(word)||0)+parts.length));
    return count;
  }).catch(error=>{spread.delete(id);throw error;}));
  return spread.get(id);
}
// The typed words as the texts print them: a word that at most two parts print, or one typed with digits, also stands for
// its neighbours and for the name made of the same letters (the shared rule). A word typed with a hyphen between words that
// many parts print (beta-blockers) is found as typed, without reading every printed word.
async function spelt(term,indexes){
  const spread=async word=>(await Promise.all(indexes.map(index=>index.holding(word)))).reduce((n,parts)=>n+parts.length,0);
  const rare=await Promise.all(term.doubts.map(async doubt=>{
    if(doubt.marked&&/\d/.test(doubt.word))return true;
    for(const word of doubt.marked?doubt.runs:[doubt.word])if(await spread(word)<=2)return true;
    return false;
  }));
  if(rare.some(Boolean))return term.respelt(await printedWords(indexes));
  // A short word in a listed phrase can be misspelt even when the other
  // words are common. This lookup needs no scan of the printed vocabulary.
  return term.phrases.length>1&&!term.named?term.respelt():term;
}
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
  if(librarySearch.scopes.length!==1||librarySearch.scopes[0]!=='question'){button.remove();libraryQuestions.state.unansweredOnly=false;}
  else if(!button.isConnected)$('#librarySearchScope').after(button);
}
function refreshQuestionMenus(){
  if(reader.currentView==='library'&&libraryQuestions?.state.unansweredOnly&&libraryQuestions.button.isConnected){
    searchChapters(libraryGroups());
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
function libraryGroups(){
  const folds=$$('#chapterResults details[data-search-group]');
  if(previewGroups&&!folds.some((fold,i)=>fold.open!==groupOpen(previewGroups.saved,fold.dataset.searchGroup,i)))return previewGroups.saved;
  return {...previewGroups?.saved,...Object.fromEntries(folds.map(d=>[d.dataset.searchGroup,d.open]))};
}
function rememberLibrarySearch(includePosition=false){
  const query=$('#chapterSearch').value;
  const state=query.trim()?{query,scopes:librarySearch.scopes,at:Date.now()}:null;
  if(state&&includePosition){
    state.groups=libraryGroups();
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
const groupOpen=(groups,key,index)=>groups?!!groups[key]:index===0;
function renderLibraryHits(rows,host,groups,preferredChapter,word){
    // Each render shows the whole current result: the early matches are replaced, never listed twice.
    host.replaceChildren();
    const partial=!!rows[0]?.hit.partial;
    const chapters=new Map();
    for(const row of rows){
      const base=baseChapterId(String(row.chapter));
      if(!chapters.has(base))chapters.set(base,[]);
      chapters.get(base).push(row);
    }
    const query=HazzardSearchTerms.fold(word);
    const titleHit=hits=>hits.some(hit=>hit.titleMatch)?2:HazzardSearchTerms.fold(hits[0].label).includes(query)?1:0;
    // Rank useful destinations first. A long set of questions should not
    // displace the passage that teaches the answer.
    const studyView=row=>['Summary','Revision'].includes(row.view||row.source);
    function priority(chapter,hits){
      if(chapter==='drugs')return 4;
      if(hits.every(row=>row.source==='Question'))return 0;
      // The exact name of a dosing row beats the number of times a
      // different indication happens to mention the same drug.
      if(hits.some(row=>row.focused&&studyView(row)&&row.rowName&&HazzardSearchTerms.fold(row.rowName).includes(query)))return 3.75;
      if(hits.some(row=>row.focused&&studyView(row)))return 3.5;
      if(chapter===preferredChapter)return 3;
      return hits.some(studyView)?2:1;
    }
    const ordered=[...chapters].map(([chapter,hits])=>{
      const typed=hits.filter(row=>!row.hit.guess),counted=typed.length?typed:hits;
      return [chapter,hits,priority(chapter,hits),typed.length?1:0,titleHit(counted),counted.length];
    }).sort((a,b)=>b[2]-a[2]||b[3]-a[3]||b[4]-a[4]||b[5]-a[5]);
    for(const [chapter,hits] of ordered){
      const fold=notebookElement('details','library-result-group search-chapter');
      const key=(partial?'partial:':'')+chapter;
      fold.dataset.searchGroup=key;
      const summary=notebookElement('summary');
      const list=notebookElement('ul','rows search-hits');
      summary.append(notebookElement('span','',hits[0].label),notebookElement('small','',hits.length.toLocaleString('en-GB')));
      summary.lastElementChild.setAttribute('aria-label',hits.length+' matches');
      fold.append(summary,list);
      fold.open=groupOpen(groups,key,host.childElementCount);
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
          if(row.source==='Question')snippet.classList.add('search-question-hit');
          if(row.rowName)snippet.append(notebookElement('span','search-table-row-name',row.rowName));
          snippet.dir=snippetDirection(text);
          if(row.tableCaption)snippet.classList.add('search-table-caption');
          if(!length)snippet.append(document.createTextNode(text));
          else{
            let start=row.tableCaption||row.titleMatch?0:Math.max(0,at-35),end=row.tableCaption||row.titleMatch?text.length:Math.min(text.length,at+length+110);
            while(start>0&&!/\s/u.test(text[start-1]))start--;
            while(end<text.length&&!/\s/u.test(text[end]))end++;
            const sentence=[...text.slice(0,at).matchAll(/[.!?]\s+/gu)].at(-1);
            if(!row.titleMatch&&!row.tableCaption&&sentence&&at-(sentence.index+sentence[0].length)<70)start=sentence.index+sentence[0].length;
            snippet.append((start?'…':'')+text.slice(start,at),notebookElement('mark','',text.slice(at,at+length)),text.slice(at+length,end)+(end<text.length?'…':''));
          }
          snippet.dir=HazzardChapterContent.textDir(snippet.textContent);
          HazzardChapterContent.isolateMixedText(snippet);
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
async function searchChapters(groups,trial){
  if(groups&&!Object.keys(groups).length)groups=null;
  previewGroups=null;
  clearTimeout(searchTimer);searchTimer=0;
  ensureChapterRows();
  const ticket=trial?.ticket??++searchTicket,input=$('#chapterSearch');
  const query=trial?.text||input.value.trim().replace(/\s+/g,' ');
  const status=$('#chapterSearchStatus'),host=$('#chapterResults');
  const {scopes}=librarySearch,wants=scope=>!scopes.length||scopes.includes(scope);
  const chapterNumber=/^(?:ch(?:apter)?\.?\s*)?(\d{1,3})$/i.exec(query)?.[1];
  const chapterOnly=chapterNumber&&!scopes.length&&orderedChapters.some(entry=>String(entry.number)===String(Number(chapterNumber)));
  host.replaceChildren();
  status.hidden=!query;status.textContent=query?'Searching…':'';
  showLibrarySearch(!!query);
  if(!query)return;
  const sections=chapterOnly?null:readingJSON('data/search-sections.json').catch(()=>null);
  await scripts(['chapter-content','search-terms']);
  if(ticket!==searchTicket)return;
   // What the reader typed with its other names, from the shared search terms: a listed name is known at once, a medicine
   // when the medicines' lookup is in, another spelling when the printed words have been looked up.
   const layout=trial?.layout?query:'',only=trial&&!trial.layout?query:'';
   let term=HazzardSearchTerms.compile(query),preferredChapter=term.named?.chapter;
   // A chapter named in the query supplies context for the other words.
   const context=term.phrases.map((phrase,i)=>({i,chapter:HazzardSearchTerms.named(phrase)?.chapter})).filter(x=>x.chapter);
   const selected=context.length===1&&term.phrases.length>1?context[0]:null;
   if(selected)preferredChapter=selected.chapter;
   const within=selected?HazzardSearchTerms.compile(term.phrases.filter((_,i)=>i!==selected.i).join(' ')):null;
   // A dose, a laboratory interval and an instruction can occupy separate
   // blocks. Require a subject in the heading, row or preceding line. Open
   // and mark the words in the answer itself, never a fabricated excerpt.
   const askDose=/(?:^|\s)(?:dose|dosage|dosing|מינון|מנת)(?:\s|$)/i.test(query);
   const subject=term.phrases.filter((_,i)=>i!==selected?.i).filter(x=>!/^(?:dose|dosing|dosage|מינון|מנת)$/i.test(x)).join(' ');
   const drug=askDose&&subject?HazzardSearchTerms.compile(subject):null;
   const correction=/\bcorrect(?:ion|ing)?\b/i.test(query)&&selected;
   const value=/\binr\s+(\d+(?:\.\d+)?)(?![\d.])/i.exec(query);
   const topic=selected?HazzardSearchTerms.compile(term.phrases[selected.i]):null;
   const decision=(text,nearby,title,local)=>{
     let found;
     if(value){
       const interval=/\bINR\s+(\d+(?:\.\d+)?)\s*(?:to|[-–])\s*(\d+(?:\.\d+)?)/i.exec(text);
       if(interval&&+interval[1]<=+value[1]&&+value[1]<=+interval[2])found=interval;
     }
     if(drug&&(!selected||local)&&drug.match(title+' '+text,false,false))
       found=/\b\d+(?:\.\d+)?(?:[-–]\d+(?:\.\d+)?)?\s*(?:mg|mcg|µg|micrograms?|units?)\b/i.exec(text);
     if(correction&&local&&topic.match(nearby,false,false)&&/sodium|correction/i.test(text))
       found=/(?:rise|raise|correct(?:ion)?)[^.]{1,60}\b24 hours/i.exec(text);
     if(found)return {at:found.index,term:found[0],length:found[0].length,focused:true,guess:'name'};
     return null;
   };
   const match=(text,title)=>term.match(text,title),rows=[],seen=new Set(),problems=[];
   const bookOrder=(a,b)=>Number(!/^\d+$/.test(a))-Number(!/^\d+$/.test(b))||String(a).localeCompare(String(b),'en',{numeric:true});
   const isLead=row=>!row.heading&&(row.hit.at===0&&row.hit.length===row.text.length||
     row.hit.at<48&&/^[^.:]{1,70}:/.test(row.text)&&row.hit.at<row.text.indexOf(':'));
   const sourceOrder=row=>row.source==='Medicine'?-1:row.citation?5:row.source==='Question'?4:row.focused&&row.source!=='Book'?(row.view==='Revision'?-0.9:row.source==='Table'?-0.5:-0.7):row.titleMatch?0:
      ['Summary','Revision'].includes(row.view||row.source)?(isLead(row)?0.5:1):2;
   const relevance=row=>row.titleMatch?-1:row.hit.exact?(row.heading?0:1):row.heading?2:row.number?3:4;
   const examRank=id=>examYieldRank.get(String(id))??9999;
   // Within a reading view, exact wording precedes spelling suggestions.
   const compare=(a,b)=>Number(!!a.extra)-Number(!!b.extra)||sourceOrder(a)-sourceOrder(b)||
       (a.focused&&b.focused?Number(a.source==='Book')-Number(b.source==='Book')||Number(b.view==='Revision')-Number(a.view==='Revision'):0)||Number(!!a.hit.guess)-Number(!!b.hit.guess)||relevance(a)-relevance(b)||Number(!!b.exam)-Number(!!a.exam)||examRank(a.chapter)-examRank(b.chapter)||
       bookOrder(a.chapter,b.chapter)||a.href.localeCompare(b.href);
   // The first matches are listed at once. Until every part is read the line says Searching with the count so far, so a
   // count without that word is always the final one.
   let earlyMatchCount=0,countShown=0,countAt=0;
   function showFirstMatches(){
     if(ticket!==searchTicket||reader.currentView!=='library')return;
     const found=rows.reduce((n,row)=>n+!row.hit.partial,0);
     if(!found)return;
     if(!earlyMatchCount){
       earlyMatchCount=found;
       previewGroups={saved:groups};
       renderLibraryHits(rows.filter(row=>!row.hit.partial).sort(compare),host,groups,preferredChapter,query);
     }else if(found===countShown||performance.now()-countAt<150)return;
     countShown=found;countAt=performance.now();
     status.textContent='Searching… '+found.toLocaleString('en-GB')+(found===1?' match':' matches')+' so far';
   }
  const add=row=>{
    const key=[row.chapter,row.href,row.source].join('\0');
    if(seen.has(key))return;
    row.citation=/^(?:sources?|references?|adapted from|reproduced (?:from|with)|מקורות)\s*[:·]|\bet al\.\s|\bdoi:\s*/i.test(row.text);
    seen.add(key);rows.push(row);
  };
  const place=entry=>{
    const chapter=baseChapterId(entry.number);
    return {chapter,label:notebookTitle(chapter)};
  };
  // The index keeps lines together for passage URLs. Display text can
  // acquire spaces or lose a citation. Locate the same words again there,
  // including a match inferred from a table heading or a nearby dose.
  function snippetMatch(original,hit){
    const text=cleanSearchSnippet(original);
    if(text===original||!hit.length)return {text,hit};
    const phrase=cleanSearchSnippet(original.slice(hit.at,hit.at+hit.length));
    if(!phrase)return {text:original,hit};
    const prefix=cleanSearchSnippet(original.slice(0,hit.at)).length;
    let at=-1;
    for(let pos=text.indexOf(phrase);pos!==-1;pos=text.indexOf(phrase,pos+1)){
      if(at<0||Math.abs(pos-prefix)<Math.abs(at-prefix))at=pos;
    }
    return at<0?{text:original,hit}:{text,hit:{...hit,at,length:phrase.length}};
  }
  // A result opens the view it names, even if the last reading place
  // was in another tab. A missing anchor goes to the chapter start.
  function passage(id,view,original,hit){
    const focus=view==='Summary'?'&focus=full':view==='Revision'?'&focus=revision':'';
    const href='?chapter='+encodeURIComponent(id)+focus+'&chapterTop=1';
    if(!hit?.length)return href;
    const lo=Math.max(0,hit.at-65),end=hit.at+hit.length;
    const target={q:original.slice(hit.at,end),excerpt:original.slice(lo,end+100),offset:hit.at-lo,partial:hit.partial};
    return href+'#search-'+encodeURIComponent(JSON.stringify(target));
  }
  // The chapters whose title answers the typed words. A listed name opens its chapter, and one wrong letter in a single
  // typed word still finds the title that holds the word. A chapter reached by a loosely read name or another spelling is
  // such a place too: it follows the places that match as typed.
  function titles(){
    if(!wants('summary')&&!wants('book'))return;
    const preferred=term.named?.chapter;
    for(const entry of orderedChapters){
      const base=String(entry.number),text=notebookTitle(base).replace(/^Ch\.\s*\d+\s*·\s*/i,''),study=base==='law'?'laws':base==='articles'?base:base+'s';
      const exactNumber=chapterOnly&&base===String(Number(chapterNumber));
      let queryHit=exactNumber?{at:0,length:0,exact:true}:match(text,true);
      if(!queryHit&&term.words.length===1&&term.text.length>=5){
        const word=[...text.matchAll(/\p{L}+/gu)].find(m=>term.rank(m[0])===3);
        if(word)queryHit={at:word.index,length:word[0].length,guess:'spelling'};
      }
      if(!queryHit||!queryHit.length&&!exactNumber||chapterOnly&&!exactNumber)continue;
      const useSummary=wants('summary')&&manifestChapters.some(e=>String(e.number)===study);
      if(useSummary||wants('book')){
        const view=useSummary?'Summary':'Book';
        add({...place(entry),text,titleMatch:preferred===base||!queryHit.partial&&queryHit.at===text.indexOf(entry.title),hit:exactNumber?{...queryHit,exact:true}:queryHit,heading:true,source:view,href:passage(useSummary?study:base,view,text,chapterOnly?null:queryHit)});
      }
    }
  }
  titles();
   // The printed page itself comes before the places that mention it.
   const printed=!chapterOnly&&wants('book')&&/^(?:(?:pp?|page|\u05e2\u05de\u05d5\u05d3|\u05e2\u05de['\u05f3]?)\.?\s*(\d{1,4})|(\d{3,4}))$/iu.exec(query);
   if(printed){
     await scripts(['study-page']);
     if(ticket!==searchTicket)return;
     const number=Number(printed[1]||printed[2]),chapter=HazzardStudyPage.chapterForPage(number),text='Page '+number;
     const entry=orderedChapters.find(row=>String(row.number)===chapter);
     if(entry)add({...place(entry),text,titleMatch:true,hit:{at:0,length:text.length,exact:true},heading:true,source:'Book',href:'?chapter='+chapter+'#p'+number});
   }
   // A medicine by its name or an Israeli brand opens in Medicines, unless a chapter title answers the word.
   const addMedicine=async slip=>{
     if(askDose&&subject&&/\bdose\b/i.test(query))return;
     const medicine=await HazzardSearchTerms.medicine(query,slip).catch(()=>null);
     if(medicine&&ticket===searchTicket)add({chapter:'drugs',label:'Medicines',text:medicine.label,titleMatch:true,hit:{at:0,length:medicine.label.length,exact:true,guess:medicine.guessed?'spelling':undefined},heading:true,source:'Medicine',href:'?chapter=drugs&drug='+encodeURIComponent(medicine.id)});
   };
   if(!chapterOnly){
     let waiting=true;
     const names=HazzardSearchTerms.ready().then(ready=>{waiting=false;return ready;});
     showFirstMatches();
     if(earlyMatchCount)await macroYield();
     const tasks=[],indexes=[readingIndex,...(wants('question')?[questionIndex]:[])];
     const testSections=await sections;
     if(!testSections)problems.push(HazzardHealth.trouble.searchSections);
     if(ticket!==searchTicket)return;
     function source(failure,index,read,scan){
       const visited=new Set();
       const run=async partial=>{
         if(!partial)visited.clear();
         const extra=index===readingIndex?(value?HazzardSearchTerms.compile('INR'):drug||topic):null;
         const ids=await (partial?index.inside(term.keys[0]?.word):index.parts(extra?[...term.keys,...extra.keys,...(within?.keys||[])]:term.keys));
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
       tasks.push(partial=>run(partial).catch(()=>problems.push(failure)));
     }
     function scanChapter({entry,blocks,kinds,tables}){
       const id=String(entry.number),info=place(entry),summary=entry.kind==='study'||id==='articles';
       const hasText=wants(summary?'summary':'book'),tests=testSections?.[id]||[];
       if(!hasText&&!wants('table')&&!tests.length)return;
      const found=new Set(),tableByBlock=new Map(),tableHits=new Map();
      // Key numbers is a Revision section, including its indexed table.
      const first=summary&&id!=='articles'?blocks.indexOf('Key numbers'):-1;
      const next=first<0?-1:blocks.findIndex((_,i)=>i>first&&kinds[i]==='heading');
      const viewFor=i=>!summary?'Book':first>=0&&i>=first&&(next<0||i<next)?'Revision':'Summary';
      // What the page adds from Ham's stands after its own text: the score itself before the two books compared.
      const hams=summary?blocks.findIndex((text,i)=>kinds[i]==='heading'&&/^From Ham['’]s /.test(text)):-1;
      const extra=(i,hit)=>hams>=0&&i>hams&&!hit.focused;
      for(const table of tables)for(const i of table.blocks)tableByBlock.set(i,table);
      for(let i=0;i<blocks.length;i++){
        const original=blocks[i];
        const kind=kinds[i],table=kind?.startsWith('table'),heading=kind==='heading'||kind==='table-title';
        if(!HazzardChapterContent.searchableHit(original,kind)||heading&&/Medicine and Gerontology\s*,?\s*8e\s*[—–-]\s*Chapter/i.test(original))continue;
        const question=tests.length&&tests.some(([from,to])=>i>=from&&i<=to);
        if(question?!wants('question'):!hasText&&!(table&&wants('table')))continue;
        const tableInfo=tableByBlock.get(i);
        const direct=match(original,heading);
        const inChapter=within&&info.chapter===selected.chapter&&!question;
        const contextMatch=summary&&!question&&(value||drug||correction)?
          decision(original,blocks[i-1]||'',tableInfo?.rowNames?.[i]||blocks[i-1]||'',inChapter):null;
        const topicHit=summary&&inChapter&&heading&&topic.match(original,true,false);
        if(topicHit&&topicHit.term?.includes(' ')&&direct)direct.focused=true;
        const hit=contextMatch||direct&&!direct.partial&&direct||inChapter&&within.match(original,heading,false)||
          (topicHit&&topicHit.term?.includes(' ')&&{...topicHit,focused:true,guess:'name'})||direct;
        if(!hit)continue;
        if(tableInfo){
          const previous=tableHits.get(tableInfo);
          if(!previous||!previous.focused&&(hit.focused||previous.partial&&!hit.partial||!previous.exact&&hit.exact||previous.guess&&!hit.guess&&!hit.partial))tableHits.set(tableInfo,{...hit,index:i});
          continue;
        }
        const {text,hit:shownHit}=snippetMatch(original,hit);
        if(found.has(text)||heading&&text===entry.title.replace(/ — Study$/i,''))continue;
        found.add(text);
        const view=viewFor(i);
        add({...info,focused:hit.focused,extra:extra(i,hit),text,hit:shownHit,heading,number:table||kind==='number',
          source:table?'Table':question?'Question':view,href:passage(id,view,original,hit)});
      }
      for(const [table,hit] of tableHits){
        // A printed table can occur in both Summary and Revision under
        // different captions. Follow the matched copy, not the first one.
        const view=viewFor(hit.index);
        const caption=kinds[hit.index]==='table-title';
        const {text,hit:shownHit}=snippetMatch(blocks[hit.index],hit);
        add({...info,text,focused:hit.focused,extra:extra(hit.index,hit),hit:shownHit,rowName:!caption?table.rowNames?.[hit.index]||'':'',
          heading:caption,number:true,source:view==='Revision'?view:'Table',
          href:passage(id,view,blocks[hit.index],hit),tableCaption:caption,view});
      }
     }
     source(HazzardHealth.trouble.readingIndex,readingIndex,readingIndex.read,pages=>{
       for(const [id,blocks,kinds,tables] of pages){
         const entry=chapters.get(id);
         if(entry)scanChapter({entry,blocks,kinds,tables});
       }
     });
     if(wants('question')){
       const unansweredOnly=libraryQuestions?.state.unansweredOnly;
       const ready=scripts(['exam-evidence','question-data',...(unansweredOnly?['changed-questions']:[])]);
       const articles=new Set(),sources=new Map();
       source(HazzardHealth.trouble.questionIndex,questionIndex,async key=>{await ready;return questionIndex.read(key);},rows=>{
         for(const [item,choices] of HazzardMCQ.pick('menu',{rows,unansweredOnly,questionOf:row=>row[0]})){
           if(item.retired||!choices)continue;
           let best=null;
           const alternate=item.he?[item.he.q,...item.he.o]:[];
           for(let i=-1;i<=choices.length+alternate.length;i++){
             const value=i<0?item.q:i<choices.length?choices[i]:i===choices.length?item.id:alternate[i-choices.length-1];
             // A removed page label can join two parts of a word. Otherwise an absent probe stays absent.
             if(!term.possible(value)&&!value.includes('('))continue;
             const text=cleanSearchSnippet(value),hit=match(text);
             // The text that prints the typed name itself comes before one that prints it with a letter attached in front.
             if(hit&&(!best||best.hit.partial&&!hit.partial||!hit.partial&&(hit.exact&&!best.hit.exact||!hit.guess&&(best.hit.guess||best.hit.attached&&!hit.attached))))best={text,hit};
             if(best?.hit.exact)break;
           }
           if(!best)continue;
           const [chapter,groupLabel]=notebookQuestionGroup(item,articles,sources),exam=item.kind==='past';
           if(item.he){
             const display=HazzardMCQ.displayQuestion(item);
             const preferred=[display.q,...(display.inHebrew?display.o:choices)].map(cleanSearchSnippet);
             if(!preferred.includes(best.text)){
               const other=preferred.find(value=>match(value));
               best.text=other||preferred[0];
               best.hit={...best.hit,...(other?match(other):{at:0,length:0})};
             }
           }
           add({...best,chapter,label:groupLabel,source:'Question',exam,title:exam?HazzardMCQ.sourceLabel(item):'',
             href:HazzardEvidence.questionURL(item.id)+'&findText='+encodeURIComponent(best.hit.term)});
         }
       });
     }
     const search=partial=>Promise.all(tasks.map(task=>task(partial)));
     // Read the typed words while the medicine list is in flight. Reuse that pass unless a brand or another
     // spelling actually changed the matcher. In that case the file owners already hold the downloaded parts.
     const initial=waiting?rows.slice():null;
     const direct=initial&&search(false);
     const ready=await names;
     if(ticket!==searchTicket)return;
     const typed=HazzardSearchTerms.compile(query);
     const complete=await spelt(typed,indexes).catch(()=>{
       problems.push(HazzardHealth.trouble.spelling);
       return typed;
     });
     if(direct)await direct;
     if(ticket!==searchTicket)return;
     const reuse=direct&&!typed.branded&&complete===typed;
     if(direct&&!reuse){
       rows.length=0;seen.clear();initial.forEach(add);
     }
     if(ready&&!printed&&!scopes.length){
       await addMedicine(false);
       if(ticket!==searchTicket)return;
       showFirstMatches();
     }
     term=complete;
     preferredChapter=term.named?.chapter||preferredChapter;
     titles();
     const harrison=async()=>{
       if(!wants('book'))return;
       try{
         await HazzardLoadScript('js/law-cards.js');
         for(const row of await HazzardLawCards.searchHarrison(match)){
           add({...row,chapter:'harrison',label:'Harrison lessons',source:'Harrison'});
         }
         showFirstMatches();
       }catch{problems.push(HazzardHealth.trouble.harrisonSearch);}
     };
     // Give the top matching book or question group the connection
     // first when the title did not already answer the query.
     if(reuse)await harrison();
     else if(earlyMatchCount)await Promise.all([search(false),harrison()]);
     else{
       await search(false);
       if(ticket!==searchTicket)return;
       await harrison();
     }
     if(ticket!==searchTicket)return;
     // Nothing matches as typed: a medicine one letter away opens in Medicines. Nothing matches whole: parts of words count.
     if(ready&&!scopes.length&&!rows.some(row=>!row.hit.partial&&!row.hit.guess))await addMedicine(true);
     if(ticket!==searchTicket)return;
     if(!rows.some(row=>!row.hit.partial))await search(true);
     if(ticket!==searchTicket)return;
     if(!rows.length&&!trial&&!problems.length){
       // Keep the same input ticket. A later keystroke cancels every trial.
       const retry=(text,layout=false)=>searchChapters(groups,{ticket,text,layout});
       const alternate=HazzardSearchTerms.otherLayout(query);
       if(alternate&&await retry(alternate,true))return;
       if(ticket!==searchTicket)return;
       if(term.phrases.length>1){
         const words=HazzardSearchTerms.keyPhrases(term.phrases);
         if(words.length<term.phrases.length&&await retry(words.join(' ')))return;
         if(ticket!==searchTicket)return;
         if(words.length>1){
           const options=await Promise.all(words.map(async text=>{
             const part=HazzardSearchTerms.compile(text);
             const places=await Promise.all(indexes.map(i=>i.parts(part.keys)));
             return {text,listed:!!part.named,n:places.reduce((n,v)=>n+v.length,0)};
           }));
           for(const option of options.filter(o=>o.n).sort((a,b)=>Number(b.listed)-Number(a.listed)||(a.listed?0:a.n-b.n))){
             if(ticket!==searchTicket)return;
             if(await retry(option.text))return;
           }
         }
       }
     }
   }
   if(ticket!==searchTicket)return;
   if(trial&&!rows.length)return false;
   rows.sort(compare);
   const whole=rows.filter(row=>!row.hit.partial),guessed=whole.filter(row=>row.hit.guess);
   // Keep an explicit fold choice or a restored visit. A provisional first hit may rank much lower once all parts arrive.
   if(earlyMatchCount)groups=libraryGroups();
   previewGroups=null;
   renderLibraryHits(whole.length?whole:rows,host,groups,preferredChapter,query);
  // The count says how many of the places were not found as typed: by another name, or with another spelling.
  const number=n=>n.toLocaleString('en-GB'),kinds=new Set(guessed.map(row=>row.hit.guess));
  const how=kinds.size>1?'by another name or spelling':kinds.has('name')?'by another name':'with another spelling';
  const count=whole.length?((whole.length===1?'1 match':number(whole.length)+' matches')+
    (!guessed.length?'':guessed.length===whole.length?' '+how:' · '+number(guessed.length)+' '+how)):
    rows.length?number(rows.length)+' partial matches':'No matches.';
  const result=only?'Only: '+HazzardSearchTerms.isolate(only)+' · '+count:
    layout?HazzardSearchTerms.countFor(count,layout):!whole.length&&rows.length?'No exact matches - showing partial matches':count;
  status.textContent=chapterOnly?result:HazzardSearchTerms.resultLine(result,problems);
  window.HazzardDebug?.study?.matches(input,rows.length|| (problems.length?null:0),!whole.length||!!only);
  return true;
}
// The reader is about to type: the shared search terms and the medicines' names are read beside the first letters.
$('#chapterSearch').addEventListener('focus',()=>{
  scripts(['chapter-content','search-terms']).then(()=>HazzardSearchTerms.ready()).catch(()=>{});
},{once:true});
let lastInput=0;
HazzardControls.field($('#chapterSearch'),()=>{if(searchTimer)searchChapters()});
$('#chapterSearch').oninput=()=>{
  ++searchTicket;clearTimeout(searchTimer);searchTimer=0;previewGroups=null;
  $('#chapterResults').replaceChildren();
  $('#chapterSearchStatus').hidden=true;
  const query=$('#chapterSearch').value.trim();
  showLibrarySearch(!!query);
  rememberLibrarySearch();
  if(!query){lastInput=0;return;}
  // A single letter can ask for nearly the whole book. Give the next keystroke a chance to cancel that
  // request, then follow the reader's typing pace. A paste or quick typing keeps the short delay.
  const now=performance.now(),gap=now-lastInput;
  const delay=query.length===1?200:lastInput&&gap>=60&&gap<250?Math.min(250,gap+45):65;
  lastInput=now;
  searchTimer=setTimeout(searchChapters,delay);
};
  return {savedLibrary,libraryGroups,routeChapterSort,sortChapterRows,refreshLibraryMarks,get sort(){return chapterSort;},setLibrarySearch,searchChapters,refreshQuestionMenus,
    get options(){return librarySearch;},get listY(){return chapterListY;},set listY(y){chapterListY=y;}};
};
