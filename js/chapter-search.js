window.HazzardCreateChapterSearch=reader=>{
  const {$,$$,examYieldRank,manifestChapters,macroYield,baseChapterId,orderedChapters,ensureChapterRows,readingJSON,cleanSearchSnippet,searchLabel,scrollPositions,snippetDirection,notebookElement,notebookTitle,notebookQuestionGroup,scripts,searchWord}=reader;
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
    const alias=clinicalAliases.get(query)?.term;
    for(const word of [key,alias&&anchor(alias)]){
      if(!word)continue;
      const group=(word.charCodeAt(0)+word.charCodeAt(word.length-1)+word.length)%buckets;
      const terms=await read('terms-'+group);
      if(Object.hasOwn(terms,word))for(const i of terms[word])found.add(i);
    }
  }
  return [...found];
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
  const state=query.trim()?{query,scopes:librarySearch.scopes}:null;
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
  const literal=query.toLowerCase(),alias=clinicalAliases.get(literal)?.term,words=literal.split(' ');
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
          heading:true,number:true,source:'Table',href:'?chapter='+encodeURIComponent(id)+'#search-'+encodeURIComponent(JSON.stringify(dest)),tableCaption:true});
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
     if(!rows.some(row=>!row.hit.partial))await search(true);
   }
  if(ticket!==searchTicket)return;
   rows.sort(compare);
   const whole=rows.filter(row=>!row.hit.partial);
   const opened=earlyMatchCount?Object.fromEntries([...host.querySelectorAll('details[data-search-group]')].map(fold=>[fold.dataset.searchGroup,fold.open])):null;
   renderLibraryHits(whole.length?whole:rows,host,opened?{...groups,...opened}:groups);
  const count=whole.length===1?'1 match':whole.length+' matches';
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
  return {setLibrarySearch,searchChapters,refreshQuestionMenus,
    get options(){return librarySearch;},get listY(){return chapterListY;},set listY(y){chapterListY=y;}};
};
