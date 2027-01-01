/* One read-only index for the chapter list, the four filters and search.
   Only explicit actions below write to the reader's protected stores. */
window.HazzardCreateNotebook=reader=>{
  const {$,BOOKMARK_KEY,REVISION_TEXT,articleCache,bookOffsets,bookTextIndex,chapterArticle,
    chapterHeader,chapterMarkUnits,colourLabel,loadNotebookChunks,macroYield,markColours,matchUnitEntries,
    notebookBaseChapter,notebookElement:el,notebookQuestionGroup,notebookStatus,notebookTitle,
    paintTableBookmarks,panel,readingJSON,registerUnits,removals,resolveRangeInIndex,
    resyncHighlights,router,scrollPositions,smoothPageMarkers,
    syncBookmark,tableDisplayTitle,viewport,writeHighlights,writeJSON}=reader;
  const pane=$('[data-pane="notebook"]'),host=$('#notebookChapterList'),search=$('#notebookSearch'),
    colours=$('#notebookColour'),modes=$('#notebookFilters'),status=$('#notebookSearchStatus'),
    empty=$('#notebookEmpty'),notice=$('#notebookLoadNotice'),undo=$('#notebookUndo');
  const orderControl=$('#notebookOrder');
  let order='recent';
  // A Hebrew line or title that begins with Latin letters still reads from the right.
  const sideOf=text=>(text.match(/[\u05d0-\u05ea]/gu)||[]).length>(text.match(/[A-Za-z]/g)||[]).length?'rtl':'auto';
  const modeLabels={highlights:'Highlights',notes:'Notes',places:'Places',tables:'Tables'};
  const compact=s=>String(s||'').replace(/\s+/gu,' ').trim();
  const clean=s=>compact(s).replace(/[\u2060\u200e\u200f]/g,'').replace(/\s+([.,;:])/gu,'$1');
  let model=null,mode='highlights',revision=0,drawId=0,undoTimer,typing,busy=0;
  const active=()=>panel.open&&panel.dataset.currentPane==='notebook';
  const channel=typeof BroadcastChannel==='function'?new BroadcastChannel('hazzard-nav-busy'):null;
  function working(start){
    busy=Math.max(0,busy+(start?1:-1));
    try{channel?.postMessage({type:'HAZZARD_USER_NAV_BUSY',busy:!!busy});}catch{}
    try{navigator.serviceWorker?.controller?.postMessage({type:'HAZZARD_USER_NAV_BUSY',busy:!!busy});}catch{}
    if(!busy&&history.state?.notebookRow)requestAnimationFrame(restoreNotebookRow);
  }

  // Keep the source offsets intact. Reconstruct only the block(s) touched by
  // the selection, including real breaks between table cells and <br> lines.
  const blockSelector='p,li,td,th,dt,dd,blockquote,h1,h2,h3,h4,h5,h6,summary,figcaption,caption,.mcq-option-reason';
  function boundaries(index){
    if(index.notebookRuns)return index.notebookRuns;
    const runs=[],lookup=new Map();
    let last=null;
    for(const [node,offset] of index.first){
      const block=node.parentElement.closest(blockSelector)||node.parentElement;
      const previous=runs.at(-1);
      let first=node;while(!first.previousSibling&&first.parentElement!==block)first=first.parentElement;
      const join=previous&&(last!==block||first.previousSibling?.nodeName==='BR');
      if(previous)previous.end=offset;
      lookup.set(node,runs.length);
      runs.push({block,offset,end:index.s.length,join,foot:node.parentElement.closest('sup')&&/^[a-z]$/i.test(node.data.trim())});
      last=block;
    }
    return index.notebookRuns={runs,lookup,sentences:new Map()};
  }
  function sentenceRange(text,a,b){
    const chunks=HazzardHighlighter.sentences(text);
    const left=chunks.find(c=>c.end>a),right=chunks.findLast(c=>c.start<b);
    return [left?.start??a,right?.end??b];
  }
  function passage(index,start,end){
    if(!index||start<0||end<=start||!index.nodes[start]||!index.nodes[end-1])return null;
    const {runs,lookup,sentences}=boundaries(index);
    let from=lookup.get(index.nodes[start]),to=lookup.get(index.nodes[end-1]);
    if(from==null||to==null)return null;
    while(from&&!runs[from].join)from--;
    while(to+1<runs.length&&!runs[to+1].join)to++;
    let text='',a,b;
    const footnotes=[];
    for(let i=from;i<=to;i++){
      const run=runs[i],{offset,end:stop}=run;
      if(run.join&&text.trimEnd())text+='\n';
      const markedFoot=run.foot&&start<=offset&&offset<end;
      if(markedFoot)footnotes.push(text.length);
      const part=run.foot&&!markedFoot?'':index.s.slice(offset,stop);
      if(offset<=start&&start<stop)a=text.length+Math.min(part.length,start-offset);
      if(offset<end&&end<=stop)b=text.length+Math.min(part.length,end-offset);
      text+=part;
    }
    if(!(b>a))return null;
    const [l,r]=sentenceRange(text,a,b);
    // Compare positions in the same source, never equal words in two
    // different paragraphs. The token holds no reference to the chapter DOM.
    const key=[from,to,l,r].join(':');
    if(!sentences.has(key))sentences.set(key,{});
    return {sentence:sentences.get(key),start,left:text.slice(l,a).replace(/^[•◦▪]\s*/,''),quote:text.slice(a,b),right:text.slice(b,r),
      footnotes:footnotes.map(i=>i-a)};
  }
  // A verified move can point to a sentence whose wording has changed. Keep
  // the reader's own words and never splice an old excerpt into new prose.
  function displayContext(m,hit,peers){
    const same=text=>String(text).replace(/[\s\u2060\u200e\u200f\u00ad]/gu,'').normalize('NFKC');
    return hit&&same(hit.quote)===same(m.text)?hit:savedContext(m,peers);
  }
  // Some older versions stored only a selection plus its immediate context.
  // Use exact overlaps from this view to complete a clipped sentence. Never
  // concatenate two unrelated passages or choose among competing matches.
  function savedContext(mark,peers){
    const wrap=m=>(m.prefix||'')+m.text+(m.suffix||'');
    let text=wrap(mark),a=mark.prefix?.length||0;
    if(text.length>=32){
      for(const before of [true,false]){
        const phrase=before?text.slice(0,32):text.slice(-32),options=new Set();
        for(const other of peers){
          if(other===mark||other.questionId!==mark.questionId||other.optionIndex!==mark.optionIndex)continue;
          const candidate=wrap(other),i=candidate.indexOf(phrase);
          if(i<0||i!==candidate.lastIndexOf(phrase))continue;
          const extra=before?candidate.slice(0,i):candidate.slice(i+phrase.length);
          if(extra)options.add(extra);
        }
        if(options.size!==1)continue;
        const [extra]=options;
        if(before){text=extra+text;a+=extra.length;}else text+=extra;
      }
    }
    const b=a+mark.text.length,[l,r]=sentenceRange(text,a,b);
    // A prefix/suffix ending at the capture boundary can itself be cut.
    const left=text.slice(l,a),right=text.slice(b,r);
    return {left:l||!a||/^[A-Z\u05d0-\u05ea]/.test(left)&&a<46?left:'',
      quote:mark.text,right:r<text.length||/[.!?:]\s*$/.test(right)?right:''};
  }
  function sectionTitle(root,index,start){
    const node=index.nodes[start]?.parentElement;
    if(!node)return '';
    if(node.closest('.memory-hook'))return 'Memory hooks';
    const table=node.closest('table');
    const caption=table?.querySelector('caption')||table?.closest('details')?.querySelector(':scope>summary');
    if(caption)return compact(caption.textContent);
    const inside=node.closest('h1,h2,h3,h4,h5,h6');
    const fold=node.closest('details');
    // A printed table may be followed by a text transcript headed by a
    // bold paragraph. It belongs to that table, not to the preceding topic.
    if(!index.notebookSections){
      const headings=[...index.sections];
      for(const heading of root.querySelectorAll('h5,h6,p:has(>strong:first-child)')){
        if(heading.matches('p')&&!/^Table\s+\d+[-–]\d+[a-z]?\s*[:—–]/i.test(compact(heading.textContent)))continue;
        const walker=HazzardChapterContent.proseWalker(heading);
        while(walker.nextNode()){
          const offset=index.first.get(walker.currentNode);
          if(offset!==undefined){headings.push({heading,offset});break;}
        }
      }
      index.notebookSections=headings.sort((a,b)=>a.offset-b.offset);
    }
    const preceding=index.notebookSections.findLast(s=>{
      if(s.offset>start||!root.contains(s.heading))return false;
      const owner=s.heading.closest('details');
      return !owner||owner===fold||owner.contains(node);
    });
    const heading=inside||preceding?.heading;
    if(!heading||heading.matches('h1'))return '';
    return HazzardChapterContent.headingLabel(compact(heading.textContent),root.dataset.chapterId);
  }
  // The names of the columns a mark runs over, when it holds more than one cell of a row.
  function rowFields(index,start,end){
    const first=index.nodes[start]?.parentElement?.closest('td'),last=index.nodes[end-1]?.parentElement?.closest('td'),row=first?.parentElement;
    if(!last||first===last||last.parentElement!==row)return '';
    const names=[],taken=[];
    for(const [line,cells] of [...row.closest('table').tHead?.rows||[]].map(head=>head.cells).entries()){
      let at=0;
      for(const cell of cells){
        while(taken[line]?.[at])at++;
        const text=compact(cell.textContent);
        for(const stop=at+cell.colSpan;at<stop;at++){
          if(text||!names[at])names[at]=text;
          for(let under=line;under<line+cell.rowSpan;under++)(taken[under]||=[])[at]=true;
        }
      }
    }
    // The layout lifts the name of a group out of its first row, so the cells are counted from the end of the row.
    let at=names.length;const columns=new Map();
    for(const cell of [...row.cells].reverse())columns.set(cell,at-=cell.colSpan);
    return [...row.cells].slice(first.cellIndex,last.cellIndex+1).map(cell=>names[columns.get(cell)]).filter(Boolean).join(' · ');
  }
  function notebookPlacements(root,units,items){
    const index=bookTextIndex(root),ranges=new Map(),unitsFor=new Map();
    for(const span of root.querySelectorAll('[data-range]')){
      const key=span.dataset.range;if(!ranges.has(key))ranges.set(key,[]);
      ranges.get(key).push(span);
    }
    const entries=items.filter(item=>item.kind==='marks').map(mark=>({id:mark.id,mark}));
    if(entries.length)for(const [entry,unit]of matchUnitEntries(entries,units,index).matched)unitsFor.set(entry.mark,unit);
    const result=new Map();
    for(const item of items){
      const spans=ranges.get(item.id)||unitsFor.get(item)?.parts||[];
      const parts=spans.filter(n=>root.contains(n)&&!n.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),.exam-page-badge'));
      let offsets;
      if(parts.length){
        const r=document.createRange();r.setStartBefore(parts[0]);r.setEndAfter(parts.at(-1));
        offsets=bookOffsets(index,r);
      }
      if(!offsets||offsets.end<=offsets.start)offsets=resolveRangeInIndex(item,index,root.dataset.chapterId);
      if(!offsets||offsets.start<0||offsets.end<=offsets.start){
        const hit=HazzardHighlighter.nearestSavedPassage(item,index);
        result.set(item.id,{unplaced:true,nearby:hit?.near!=null,context:savedContext(item,items)});
        continue;
      }
      const {start,end}=offsets,target=index.nodes[start]?.parentElement;
      result.set(item.id,{start,context:displayContext(item,passage(index,start,end),items),heading:sectionTitle(root,index,start),fields:rowFields(index,start,end),
        displaySource:target?.closest(REVISION_TEXT)?'Revision':''});
    }
    return result;
  }

  async function notebookSections(ch,items){
    await reader.loadReadingModules();
    if(ch===reader.cid&&reader.readingPage)return notebookPlacements(reader.copy,reader.unitMap,items);
    const cached=articleCache.get(ch);
    if(cached&&cached.saved===HazzardStorage.storedValue('stage-a-highlights-v1:'+ch))return notebookPlacements(cached.copy,cached.unitMap,items);
    const [root,registry]=await Promise.all([
      chapterArticle(ch,true),
      chapterMarkUnits(ch)
    ]);
    if(root.dataset.notLoaded)throw Error('Chapter unavailable');
    const saved=JSON.parse(HazzardStorage.storedValue('stage-a-highlights-v1:'+ch)||'{}'),units=new Map();
    HazzardStudyPage.prepareWording(root,saved);HazzardFlashcardReading.foldRecall?.(root,ch,saved);
    if(ch==='laws'||ch==='articles'){await HazzardLoadScript('js/law-cards.js');await HazzardLawCards.decorate(root,'',saved);}
    smoothPageMarkers(root);await registerUnits(root,units,registry,[],true);
    await macroYield();
    HazzardChapterContent.formatReadEndMatter(root,ch);
    await HazzardMemoryAids.decorate(root,ch);
    HazzardStudyPage.mount(root,ch);
    const placed=notebookPlacements(root,units,items);
    if(!/^\d+s$/.test(ch))return placed;
    const missing=items.filter(item=>placed.get(item.id)?.unplaced&&item.view!=='revision'&&item.readingLayout!=='quick');
    if(!missing.length)return placed;
    // The print table behind a Summary action is materialized only when the
    // reader mounts. Check those same printed words before filing an old mark.
    const paired=await HazzardTables.pairedSummaryText(root,ch);
    if(!paired)return placed;
    const index=bookTextIndex(paired);
    for(const item of missing){
      const hit=resolveRangeInIndex(item,index,ch);
      if(!hit||index.s.slice(hit.start,hit.end)!==compact(item.text))continue;
      placed.set(item.id,{start:hit.start,context:displayContext(item,passage(index,hit.start,hit.end),items),
        heading:sectionTitle(paired,index,hit.start)});
    }
    return placed;
  }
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
  async function readNotebookHighlights(view,problems){
    const prefix='stage-a-highlights-v1:',chapters=new Set(HazzardStorage.storageKeys().filter(k=>k.startsWith(prefix)&&!k.includes('-unreadable-')).map(k=>k.slice(prefix.length)));
    let deleted;
    try{deleted=HazzardStorage.removals.read();}
    catch{problems.push(HazzardHealth.trouble.deletionHistory);deleted=HazzardStorage.removals.empty();}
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
  const signatureKeys=[BOOKMARK_KEY,HazzardAnswerHighlights.KEY,HazzardPlan.KEY,HazzardMCQ.SETTINGS_KEY,'hazzard-removals-v1'];
  const isDataKey=k=>k.startsWith('stage-a-highlights-v1:')||signatureKeys.includes(k);
  const signature=()=>HazzardStorage.storageKeys().filter(isDataKey).sort().flatMap(k=>[k,HazzardStorage.storedValue(k)]);
  const problem=(data,text)=>{
    if(!data.problems.includes(text))data.problems.push(text);
    if(model===data){notice.textContent=data.problems.join(' ');notice.hidden=false;}
  };
  function typeOf(record){
    if(record.kind==='table')return 'Tables';
    if(record.kind==='place'||record.kind==='reading')return notebookSource(record.ch,{...record.item,displaySource:record.displaySource});
    return 'Questions';
  }
  function description(q){
    if(q){
      const text=HazzardMCQ.displayQuestion(q)?.q;
      if(text){
        const line=compact(text.replace(/\*\*/g,''));
        return line.length>110?line.slice(0,110).replace(/\s+\S*$/,'')+'…':line;
      }
    }
    return q?.kind==='past'&&q.t?HazzardEvidence.sittingLabel(q.t)+(q.examNumber?' · Q'+q.examNumber:''):'Practice question';
  }
  async function collect(stamp){
    const data={stamp,chapters:new Map(),views:new Map(),problems:[]};
    function add(ch,record,title){
      const id=notebookBaseChapter(ch);
      if(!data.chapters.has(id))data.chapters.set(id,{id,title:title||notebookTitle(id),rows:[]});
      const group=data.chapters.get(id);
      record.group=group;group.rows.push(record);
    }
    const view=ch=>{
      if(!data.views.has(ch))data.views.set(ch,{ch,marks:[],history:[]});
      return data.views.get(ch);
    };
    await readNotebookHighlights(view,data.problems);
    for(const v of data.views.values()){
      for(const item of v.marks)add(v.ch,{kind:'reading',ch:v.ch,id:item.id,item,v});
      for(const item of v.history)add(v.ch,{kind:'reading',ch:v.ch,id:item.id,item,unplaced:true,history:true});
    }
    try{
      const bookmarks=HazzardStorage.readProtected(BOOKMARK_KEY,()=>[]);
      if(bookmarks.some(b=>b.chapter==='laws'&&b.snippet))await HazzardLoadScript('js/law-cards.js');
      for(const item of [...bookmarks].sort((a,b)=>b.at-a.at)){
        let ch=item.chapter;
        if(ch==='laws'&&item.snippet&&await HazzardLawCards.matchesClinicalText(item.snippet))ch='articles';
        const table=item.kind==='table';
        // The saved words end at 100 letters, often inside a word: show them up to the last whole one.
        const words=item.snippet?.length>=100?item.snippet.replace(/\s+\S*$/,'')+'…':item.snippet;
        add(ch,{kind:table?'table':'place',ch,item,id:String(item.at),title:table?tableDisplayTitle(item):words||item.title||'Saved place'});
      }
    }catch{problem(data,HazzardHealth.trouble.readBookmarks);}
    const answers=HazzardAnswerHighlights.items(),notes=HazzardPlan.errors();
    const savedIds=[...answers.map(a=>a.questionId),...notes.map(e=>e.id)];
    const context=savedIds.length?await HazzardStudyHome.reviewContext(savedIds,false).catch(()=>null):null;
    const errors=notes.filter(e=>!HazzardMCQ.retired(e.id));
    const ids=[...new Set([...answers.map(a=>a.questionId),...errors.map(e=>e.id)].map(HazzardMCQ.currentId))];
    if(ids.length){
      let byId=new Map(),articles=new Set(),sources=new Map();
      try{
        if(!context)throw Error('Missing question index');
        byId=new Map(context.catalog.map(q=>[q.id,q]));
        articles=new Set(context.collections.suppliedArticles.ids);
        const missingStems=ids.filter(id=>{
          const q=byId.get(id);return q&&!HazzardMCQ.displayQuestion(q)?.q;
        });
        if(missingStems.length){
          const stems=await loadNotebookChunks(missingStems);
          for(const [id,entry] of stems)if(entry.q)byId.set(id,{...byId.get(id),q:entry.q});
        }
        const special=ids.filter(id=>articles.has(id));
        if(special.length){
          const refs=await readingJSON('data/law-cards.json');
          for(const card of refs.articles.cards)for(const q of card.questions||[]){
            if(special.includes(q.id))sources.set(q.id,sources.has(q.id)?null:card);
          }
        }
      }catch{problem(data,HazzardHealth.trouble.notebookQuestions);}
      function question(qid,item,kind){
        const id=HazzardMCQ.currentId(qid),q=byId.get(id);
        const [ch,title]=notebookQuestionGroup(q,articles,sources);
        const heading=description(q);
        add(ch,{kind,ch,item,id:item.id,qid:id,heading,topic:q?.topic,unplaced:!!q?.retired,
          title:kind==='note'?item.rule:''},title);
      }
      for(const item of answers)question(item.questionId,item,'answer');
      for(const item of errors)question(item.id,item,'note');
      data.answers=answers;
      data.questionIds=ids;
    }
    const rank=id=>/^\d+$/.test(id)?Number(id):id==='law'?1000:id==='articles'?1001:id==='unassigned'?3000:2000;
    data.list=[...data.chapters.values()].sort((a,b)=>rank(a.id)-rank(b.id)||a.title.localeCompare(b.title,undefined,{numeric:true}));
    return data;
  }
  // A folded chapter needs counts only. Resolve its saved passages once when
  // opened. The same records serve search, colour changes, notes and Back.
  async function prepare(data,records){
    const tasks=[];
    for(const v of new Set(records.map(r=>r.v).filter(Boolean))){
      if(!v.ready)v.ready=notebookSections(v.ch,v.marks).then(placed=>{
        for(const r of data.chapters.get(notebookBaseChapter(v.ch)).rows){
          if(r.v===v)Object.assign(r,{unplaced:false,nearby:false},placed.get(r.id)||{unplaced:true});
        }
      }).catch(()=>{
        for(const r of data.chapters.get(notebookBaseChapter(v.ch)).rows)if(r.v===v)r.unplaced=true;
        v.ready=null;problem(data,HazzardHealth.trouble.notebookReading);
      });
      tasks.push(v.ready);
    }
    if(records.some(r=>r.kind==='answer')){
      if(!data.placed)data.placed=reader.loadNotebookAnswers().then(()=>HazzardAnswerHighlights.notebookItems(passage)).then(marks=>{
        const byId=new Map(marks.map(m=>[m.id,m]));
        for(const g of data.list)for(const r of g.rows)if(r.kind==='answer'){
          const mark=byId.get(r.id);
          r.unplaced=!mark||mark.unplaced;
          r.context=displayContext(r.item,mark?.context,data.answers);
          if(mark?.sittingLabel)r.heading=mark.sittingLabel+(mark.questionNumber?' · Q'+mark.questionNumber:'');
        }
      }).catch(()=>{
        for(const g of data.list)for(const r of g.rows)if(r.kind==='answer')r.unplaced=true;
        data.placed=null;problem(data,HazzardHealth.trouble.notebookExplanation);
      });
      tasks.push(data.placed);
    }
    await Promise.all(tasks);
  }
  function filters(){
    return {mode,colour:colours.value,order};
  }
  function rememberNotebookRow(row,record){
    const top=Math.max(pane.getBoundingClientRect().top,chapterHeader.getBoundingClientRect().bottom);
    HazzardScreenResume.keep({notebookRow:{chapter:record.group.id,view:record.ch,key:record.id,
      kind:record.kind,offset:row.getBoundingClientRect().top-top,filters:filters()}});
  }
  function restoreNotebookRow(){
    const place=history.state?.notebookRow;
    if(!place||!active())return;
    const group=host.querySelector('[data-notebook-chapter="'+CSS.escape(notebookBaseChapter(place.chapter))+'"]');
    if(!group)return;
    group.open=true;
    const key=({place:'bookmarkAt',table:'bookmarkAt',answer:'answerHighlight',note:'notebookQuestion',question:'notebookQuestion'})[place.kind]||'notebookMark';
    const row=[...group.querySelectorAll('.nb-item')].find(n=>n.dataset[key]===String(place.key)&&(!place.view||n.closest('[data-notebook-view]')?.dataset.notebookView===place.view));
    if(!row)return;
    for(let f=row.closest('details');f&&host.contains(f);f=f.parentElement?.closest('details'))f.open=true;
    const top=Math.max(pane.getBoundingClientRect().top,chapterHeader.getBoundingClientRect().bottom);
    pane.scrollTop+=row.getBoundingClientRect().top-top-(place.offset||0);
    scrollPositions.set(pane,{y:pane.scrollTop,from:pane.scrollTop});
    if(!busy)HazzardScreenResume.drop('notebookRow');
  }
  function destination(r){
    const m=r.item,base='?chapter='+encodeURIComponent(r.ch);
    const source=typeOf(r),focus=source==='Summary'?'&focus=full':source==='Revision'?'&focus=revision':'';
    if(r.kind==='note')return HazzardEvidence.questionURL(r.qid)+'&errorNote=1';
    if(r.kind==='answer')return HazzardEvidence.questionURL(r.qid)+'&answerHighlight='+encodeURIComponent(r.id);
    if(r.kind==='table')return '?'+m.route+'&savedTable='+encodeURIComponent(m.tableId);
    if(r.kind==='place')return base+focus+'#bm-'+m.at;
    const hash=r.unplaced?r.nearby?'#saved-context-':'':'#hl-';
    return base+focus+(hash?hash+encodeURIComponent(r.id):'');
  }
  function openRow(event,row,r,href){
    if(event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    event.preventDefault();
    rememberNotebookRow(row,r);
    // A saved table already has a viewer route. Keep its one parent entry,
    // including the row and filter, for Back, Close and Forward.
    router.go(href,r.kind==='table'?{state:{fromTableNotebook:true}}:{});
  }

  function changed(){
    throw Error(HazzardHealth.trouble.changedEntry);
  }
  function removeReading(r){
    const chapter=r.item.originChapter||r.ch,key='stage-a-highlights-v1:'+chapter;
    const current=()=>{
      const stored=HazzardStorage.readProtected(key,()=>null);
      if(!stored||HazzardStorage.blockedKeys().includes(key))changed();
      return stored;
    };
    const save=data=>{
      writeHighlights(data,key);
      if(chapter===reader.cid)resyncHighlights();
    };
    const data=current(),m=r.item,kind=m.kind;
    const matches=x=>x&&x.text===m.text&&x.note===m.note&&x.prefix===m.prefix&&x.suffix===m.suffix&&x.at===m.at;
    if(r.history){
      const ix=data.history?.findIndex(x=>x.id===m.id&&matches(x))??-1;
      if(ix<0)changed();
      const [record]=data.history.splice(ix,1);save(data);
      return ()=>{
        const now=current();
        if(now.history?.some(x=>x.id===m.id&&matches(x)))changed();
        (now.history||=[]).splice(ix,0,{...record,at:Date.now()});save(now);
      };
    }
    const mark=data[kind]?.[m.id];
    if(!matches(mark))changed();
    const order=Object.keys(data[kind]);delete data[kind][m.id];save(data);
    return ()=>{
      const now=current();
      if(now[kind]?.[m.id])changed();
      const signature=kind==='marks'?'m:'+m.id:removals.rangeSignature(mark);
      const at=removals.read().highlights[chapter]?.[signature]||0;
      (now[kind]||={})[m.id]={...mark,at:Math.max(Date.now(),at+1)};
      now[kind]=Object.fromEntries([...new Set([...order,...Object.keys(now[kind])])].filter(id=>Object.hasOwn(now[kind],id)).map(id=>[id,now[kind][id]]));
      save(now);
    };
  }
  function removeEntry(r){
    if(r.kind==='reading')return removeReading(r);
    if(r.kind==='answer'){
      const mark=HazzardAnswerHighlights.items().find(m=>m.id===r.id);
      if(!mark||mark.updatedAt!==r.item.updatedAt)changed();
      HazzardAnswerHighlights.setRemoved(r.id,true);
      return ()=>HazzardAnswerHighlights.setRemoved(r.id,false);
    }
    if(r.kind==='note'){
      const prior=HazzardPlan.errorFor(r.qid);
      if(!prior||prior.at!==r.item.at)changed();
      HazzardPlan.setError(r.qid,'');HazzardMCQ.clearFailedErrorNote(r.qid);
      return ()=>{
        if(HazzardPlan.errorFor(r.qid))changed();
        HazzardPlan.setError(r.qid,prior.rule);
      };
    }
    const saved=()=>HazzardStorage.readProtected(BOOKMARK_KEY,()=>[]);
    const same=m=>removals.bookmarkSignature(m)===removals.bookmarkSignature(r.item);
    const write=items=>{
      if(!writeJSON(BOOKMARK_KEY,items))throw Error(HazzardHealth.trouble.bookmarkSave);
      syncBookmark();paintTableBookmarks();
    };
    const items=saved();
    if(!items.some(same))changed();
    write(items.filter(m=>!same(m)));
    return ()=>{
      if(saved().some(same))changed();
      write([{...r.item,at:Date.now()},...saved()]);
    };
  }
  function hideUndo(){
    clearTimeout(undoTimer);undo.hidden=true;undo.querySelector('button').onclick=null;
  }
  function allowUndo(name,restore){
    hideUndo();
    const start=()=>{
      if(!active())return;
      HazzardControls.offerUndo(async()=>{
        try{await HazzardStorage.withWriteLock(restore);refresh();}catch(error){notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.changedEntry));}
      },name+' removed','entry');
    };
    const decision=$('#keepFlashcards');
    if(decision.open)decision.addEventListener('close',start,{once:true});else start();
  }
  function rowActions(r){
    const label=({place:'Saved place',table:'Saved table',note:'Note'})[r.kind]||'Highlight';
    const button=el('button','nb-row-actions');
    button.type='button';button.innerHTML=HazzardIcon('trash');
    button.setAttribute('aria-label','Remove '+label.toLowerCase());
    button.onclick=async()=>{
      try{const restore=await HazzardStorage.withWriteLock(()=>removeEntry(r));window.HazzardDebug?.study?.removed(r);refresh();allowUndo(label,restore);}
      catch(error){notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.changedEntry));}
    };
    return button;
  }
  function markInk(m){
    return m.colour==='green'?'var(--wrong)':'var(--hl-'+m.colour+')';
  }
  // Use only the visible rows of this view, so changing a filter or
  // deleting the first selection gives the next one the full sentence.
  function sentenceGroups(records){
    const groups=new Map(),display=new Map();
    for(const record of records){
      const key=record.context?.sentence;
      if(!key||record.unplaced)continue;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(record);
    }
    for(const peers of groups.values()){
      if(peers.length<2)continue;
      const pieces=peers.slice().sort((a,b)=>a.context.left.length-b.context.left.length);
      const text=peers[0].context.left+peers[0].context.quote+peers[0].context.right;
      let end=0;
      const safe=pieces.every(({context:c})=>{
        if(c.left.length<end||c.left+c.quote+c.right!==text)return false;
        end=c.left.length+c.quote.length;return true;
      });
      if(!safe)continue;
      for(const r of peers)display.set(r,r===peers[0]?pieces:[]);
    }
    return display;
  }
  function quoted(record,context,primary,marked){
    const run=el('span',primary?'nb-quote-text':'');
    const original=context.quote;
    let offset=0;
    for(const at of context.footnotes||[]){
      run.append(original.slice(offset,at),el('sup','',original[at]));
      offset=at+1;
    }
    run.append(original.slice(offset));
    if(marked){
      run.classList.add('nb-selection');
      run.dataset.ink=record.item.colour;
      if(markColours.includes(record.item.colour))run.style.setProperty('--nb-ink',markInk(record.item));
    }
    return run;
  }
  function row(r,peers){
    const m=r.item,highlight=r.kind==='reading'||r.kind==='answer';
    const li=el('li'),body=el('div','nb-item'),link=el('a','nb-link');
    li.dataset.notebookView=r.ch;
    body.dataset[({reading:'notebookMark',answer:'answerHighlight',note:'notebookQuestion'})[r.kind]||'bookmarkAt']=r.id;
    if(r.kind==='answer')body.classList.add('nb-answer-highlight');
    if(highlight){
      body.classList.add('nb-highlight');
      body.dataset.colour=m.colour;
      if(markColours.includes(m.colour))body.style.setProperty('--nb-ink',markInk(m));
      if(markColours.includes(m.colour))body.title=colourLabel(m.colour);
    }
    const href=destination(r);
    link.href=href;
    link.onclick=e=>openRow(e,body,r,href);
    if(order==='recent'&&r.qid){
      const label=el('small','nb-source',r.heading);label.dir='auto';link.append(label);
    }
    if(r.unplaced){
      link.classList.add('nb-original-place');
      link.dataset.originalPlace=r.kind==='answer'?'answer':r.nearby?'section':'chapter';
      if(order==='chapter')link.append(el('small','nb-source',r.kind==='answer'?r.heading:typeOf(r)));
    }else link.classList.add('nb-quote');
    const line=el('span','nb-line');
    if(highlight){
      const short=!/\s/u.test(m.text.trim());
      // A plain span: in a Hebrew line the number stands at the right, its point and space after it.
      if(m.number)line.append(el('span','nb-number',m.number+'. '));
      if(peers?.length){
        line.classList.add('nb-fragment');
        const c=r.context,text=c.left+c.quote+c.right;
        let end=0;
        for(const peer of peers){
          const piece=peer.context;
          line.append(text.slice(end,piece.left.length),quoted(peer,piece,peer===r,true));
          end=piece.left.length+piece.quote.length;
        }
        line.append(text.slice(end));
      }else{
        const context=peers||r.unplaced?{quote:m.text}:order==='recent'&&!short?{quote:r.context?.quote||m.text,footnotes:r.context?.footnotes}:r.context||savedContext(m,[m]);
        if(short)line.classList.add('nb-fragment');
        line.append(context.left||'',quoted(r,context,true,compact(context.left)||compact(context.right)),context.right||'');
      }
    }else{
      line.append(el('span','nb-quote-text',clean(r.title)));
    }
    // A row of a table says what its values are.
    if(r.fields){const fields=el('small','nb-fields',r.fields);fields.dir=sideOf(r.fields);link.append(fields);}
    line.dir=sideOf(line.textContent);link.append(line);
    if(m.note){
      const note=el('small','nb-typed-note',m.note);note.dir='auto';link.append(note);
    }
    body.append(link,rowActions(r));li.append(body);
    return li;
  }
  function groupHeading(label,n){
    const summary=el('summary','nb-section-name');
    const name=el('span','nb-heading',label);name.dir=sideOf(label);
    summary.append(name,el('small','nb-counts',String(n)));
    return summary;
  }
  function appendRows(parent,records){
    const list=el('ul','nb-list');
    const display=sentenceGroups(records);
    for(const record of records)list.append(row(record,display.get(record)));
    parent.append(list);
  }
  // Both orders use the same chapter/view/section sequence. Stable ties and
  // undated marks therefore retain the order of the book, even across views.
  const sourcePosition=r=>r.start??r.context?.start??r.item.at??0;
  function chapterSections(records){
    const buckets=new Map(),older=[];
    for(const r of records){
      if(r.unplaced){older.push(r);continue;}
      const view=typeOf(r);
      if(!buckets.has(view))buckets.set(view,new Map());
      const heading=r.heading||(r.kind==='reading'?'Chapter opening':'');
      const sections=buckets.get(view),key=r.qid||heading;
      if(!sections.has(key))sections.set(key,{heading,items:[]});
      sections.get(key).items.push(r);
    }
    const groups=[];
    for(const view of ['Book','Summary','Revision','Questions','Medicines','Saved','Tables']){
      const parts=buckets.get(view);
      if(!parts)continue;
      const sections=[...parts.values()];
      const offset=s=>Math.min(...s.items.map(r=>r.start??Infinity));
      if(view!=='Questions')sections.sort((a,b)=>offset(a)-offset(b));
      for(const s of sections)s.items.sort((a,b)=>sourcePosition(a)-sourcePosition(b));
      groups.push({view,sections});
    }
    return {groups,older};
  }
  function fillChapter(box,records,openSections,searching){
    const {groups,older}=chapterSections(records),content=document.createDocumentFragment();
    for(const {view,sections} of groups){
      const count=sections.reduce((n,s)=>n+s.items.length,0);
      const wrap=el('section','nb-view');
      const title=el('h2','nb-view-title',view);
      title.append(el('small','nb-counts',String(count)));wrap.append(title);
      for(const s of sections){
        if(!s.heading){appendRows(wrap,s.items);continue;}
        const fold=el('details','nb-reading-section');
        fold.id=box.id+'-'+view+'-'+encodeURIComponent(s.items[0].qid||s.heading);
        const heading=view==='Book'&&/^summary$/i.test(s.heading.trim())?'Book summary':s.heading;
        fold.append(groupHeading(heading,s.items.length));
        appendRows(fold,s.items);wrap.append(fold);
        fold.open=openSections.has(fold.id)||searching||count<=8||sections.length===1;
      }
      content.append(wrap);
    }
    if(older.length){
      const archive=el('details','nb-originals');
      archive.id=box.id+'-originals';
      archive.append(groupHeading(HazzardAnswerHighlights.EARLIER_TEXT,older.length));
      appendRows(archive,older);archive.open=searching||openSections.has(archive.id);
      content.append(archive);
    }
    box.replaceChildren(box.firstElementChild,content);
  }

  // Keep each row inside its chapter for navigation and recovery. In Recent,
  // the chapter wrappers have no box and the rows share one reading order.
  function recentRows(box,records,ranks){
    const {groups,older}=chapterSections(records),list=el('ul','nb-list'),folds=new Map();
    function fold(records,position,chapterHeading,title){
      const li=el('li'),archive=el('details','nb-originals');
      li.style.order=position;folds.set(archive,records);
      if(chapterHeading){const heading=el('h3','nb-recent-source',title);heading.dir='auto';li.append(heading);}
      li.append(archive);list.append(li);
    }
    const display=sentenceGroups(records.slice().sort((a,b)=>ranks.get(a).position-ranks.get(b).position));
    const append=r=>{
      const li=row(r,display.get(r));
      const {position,chapterHeading}=ranks.get(r);
      li.style.order=position;
      if(chapterHeading){
        const heading=el('h3','nb-recent-source',r.group.title);
        heading.dir='auto';li.prepend(heading);
      }
      list.append(li);
    };
    for(const {sections} of groups)for(const s of sections)s.items.forEach(append);
    let run,end;
    for(const r of older.sort((a,b)=>ranks.get(a).position-ranks.get(b).position)){
      const {position,chapterHeading}=ranks.get(r);
      if(position!==end){run=[];fold(run,position,chapterHeading,r.group.title);}
      run.push(r);end=position+1;
    }
    for(const [archive,records] of folds){archive.append(groupHeading(HazzardAnswerHighlights.EARLIER_TEXT,records.length));appendRows(archive,records);archive.open=!!search.value.trim();}
    box.replaceChildren(box.firstElementChild,list);
  }
  function inView(record){
    const highlight=record.kind==='reading'||record.kind==='answer';
    if(mode==='tables')return record.kind==='table';
    if(mode==='places')return record.kind==='place';
    if(mode==='notes'&&record.kind==='note')return !colours.value;
    if(!highlight||mode==='notes'&&!compact(record.item.note))return false;
    return !colours.value||record.item.colour===colours.value;
  }
  function matches(record,test){
    const {group,title,heading,context,item,stem}=record;
    return [group.title,title,heading,typeOf(record),item.text,item.note,stem,
      context&&context.left+context.quote+context.right].some(t=>t&&test(t));
  }
  function buildBox(group,records,opened,searching,turn,ranks){
    const box=el('details','nb-chapter nb-group'),summary=groupHeading(group.title,records.length);
    box.id='nb-chapter-'+encodeURIComponent(group.id);
    summary.className='nb-chapter-summary';
    box.dataset.notebookChapter=group.id;
    box.dataset.highlightCount=String(records.filter(r=>r.kind==='reading'||r.kind==='answer').length);
    box.append(summary);
    if(ranks){
      summary.hidden=true;
      // The newest saved words and their source are already in the index.
      // Show a screenful while the reader resolves places and earlier text.
      if(!searching&&!model.placed){
        const first=records.filter(r=>ranks.get(r).position<12);
        if(first.length)recentRows(box,first,ranks);
      }
    }
    let ready;
    function fill(){
      if(!box.open||ready||!box.isConnected)return ready;
      working(true);
      if(!ranks)box.append(el('p','nb-loading','Opening…'));
      ready=prepare(model,records).then(()=>{
        if(turn!==drawId||!box.isConnected)return;
        if(!ranks){
          fillChapter(box,records,opened,searching);
          if(history.state?.notebookRow)restoreNotebookRow();
        }
      }).catch(error=>{
        ready=null;
        if(turn!==drawId||!box.isConnected)return;
        if(ranks)problem(model,HazzardHealth.trouble.notebookText);
        else box.lastElementChild.textContent=HazzardHealth.plain(error,HazzardHealth.trouble.reopenChapter);
      }).finally(()=>working(false));
      return ready;
    }
    box.ontoggle=fill;
    box.open=!!ranks||opened.has(box.id)||opened.has(String(group.id))||history.state?.notebookRow?.chapter===group.id;
    return {box,fill};
  }
  function inputState(){
    return {notebookQuery:search.value,notebookFilters:filters()};
  }
  function rememberSearch(){
    if(!active())return;
    const query=search.value.trim();
    if(query)HazzardScreenResume.set('notebook',{...inputState(),at:Date.now(),surface:HazzardScreenResume.captureSurface(pane)});
    else if(HazzardScreenResume.get('notebook')?.notebookQuery)HazzardScreenResume.set('notebook',null);
  }
  function paintControls(){
    for(const b of orderControl.children)b.setAttribute('aria-pressed',String(b.dataset.order===order));
    for(const b of modes.children)b.setAttribute('aria-pressed',String(b.dataset.notebookMode===mode));
    // The search covers the open view, so its box says which.
    search.placeholder='Search '+(mode==='places'?'saved places':mode);search.setAttribute('aria-label',search.placeholder);
    colours.hidden=mode==='places'||mode==='tables';
    pane.querySelector('.notebook-actions').hidden=mode!=='places';
    syncBookmark();
  }
  function recentOrder(views){
    // Find list boundaries in reading order before sorting by recency.
    // A restarted number begins a different list, even under the same heading.
    const entries=[],series=new Map();
    for(const view of views){
      const {groups,older}=chapterSections(view.records);
      for(const group of groups)for(const section of group.sections){
        let run=[];
        for(const r of section.items){
          entries.push(r);
          if(!r.item.number)continue;
          if(run.length&&Number(r.item.number)<=Number(run.at(-1).item.number))run=[];
          run.push(r);series.set(r,run);
        }
      }
      entries.push(...older);
    }
    const date=({item})=>Number.isFinite(item.at)&&item.at>0?item.at:0;
    entries.sort((a,b)=>date(b)-date(a));
    // A complete list takes the place of its newest mark.
    const records=[],placed=new Set();
    for(const r of entries){
      const run=series.get(r);
      if(!run)records.push(r);
      else if(!placed.has(run)){placed.add(run);records.push(...run);}
    }
    // The words of an earlier version stand at the end of their chapter's run, in one fold.
    const runs=[];
    for(const r of records)if(runs.at(-1)?.[0].group===r.group)runs.at(-1).push(r);else runs.push([r]);
    const ordered=runs.flatMap(run=>[...run.filter(r=>!r.unplaced),...run.filter(r=>r.unplaced)]);
    return new Map(ordered.map((record,position)=>[record,{
      position,chapterHeading:position===0||record.group!==ordered[position-1].group
    }]));
  }
  async function draw(snap=null){
    const data=model;if(!data)return;
    const turn=++drawId;
    paintControls();
    const query=compact(search.value);
    const surface=snap?.surface||{scrollTop:snap?.surfaceY??pane.scrollTop,details:Object.fromEntries((snap?.panelOpenDetails||[]).map(id=>[id,true]))};
    const opened=new Set(host.classList.contains('nb-recent')?[]:[...host.querySelectorAll('details[open]')].map(d=>d.id));
    for(const [key,value]of Object.entries(surface.details||{})){
      if(value)opened.add(key);else opened.delete(key);
    }
    let layout='';
    let views=data.list.map(group=>({group,records:group.rows.filter(inView)})).filter(v=>v.records.length);
    if(query){
      status.textContent='Searching…';status.hidden=false;
      await HazzardSearchTerms.ready();
      if(turn!==drawId)return;
      if(views.some(v=>v.records.some(r=>r.qid))&&!data.stems){
        data.stems=loadNotebookChunks(data.questionIds).then(found=>{
          for(const chapter of data.list)for(const r of chapter.rows)if(r.qid){
            const q=found.get(r.qid);
            r.stem=q?.he?[q.q,...q.o,q.he.q,...q.he.o].join(' '):q?.q;
          }
        }).catch(()=>{data.stems=null;problem(data,HazzardHealth.trouble.notebookSearch);});
      }
      if(data.stems)await data.stems;
      for(const view of views){
        if(turn!==drawId)return;
        await prepare(data,view.records);
      }
      if(turn!==drawId)return;
      const filter=word=>{
        const compiled=HazzardSearchTerms.compile(word),needle=word.toLowerCase();
        const test=t=>String(t).toLowerCase().includes(needle)||compiled.test(String(t));
        return views.map(({group,records})=>({group,records:records.filter(r=>matches(r,test))}));
      };
      const direct=filter(query);
      if(!direct.some(v=>v.records.length))layout=HazzardSearchTerms.otherLayout(query);
      views=layout?filter(layout):direct;
    }
    if(turn!==drawId)return;
    const visible=views.filter(v=>v.records.length);
    if(query&&visible.length===1&&!snap)opened.add(String(visible[0].group.id));
    const ranks=order==='recent'?recentOrder(visible):null;
    host.classList.toggle('nb-recent',!!ranks);
    const boxes=visible.map(v=>buildBox(v.group,v.records,opened,!!query,turn,ranks));
    const total=visible.reduce((n,v)=>n+v.records.length,0);
    host.replaceChildren(...boxes.map(b=>b.box));
    status.textContent=query?HazzardSearchTerms.resultLine(total?HazzardSearchTerms.countFor(total+(total===1?' match':' matches'),layout):''):'';
    if(mode==='places'&&!query){
      status.replaceChildren('For saved questions, open ');
      const link=el('a','','Questions · Only saved');
      link.href='?chapter=bank&browse=1&onlySaved=1';status.append(link);
    }
    status.hidden=!status.textContent;
    empty.hidden=!!total;
    if(query)window.HazzardDebug?.study?.matches(search,total);
    const tint=!colours.hidden&&colours.value?' in this colour':'';
    if(!total)empty.firstElementChild.textContent=query||tint?'No '+(mode==='places'?'saved places':mode)+(query?' match “'+search.value.trim()+'”':'')+tint+'.':
      ({highlights:'Highlight a passage while reading to find it here.',notes:'Notes on highlights and questions appear here.',
        places:'Bookmark a reading spot to find it here.',tables:'Tap the bookmark on a table to save it here.'})[mode];
    notice.hidden=!data.problems.length;notice.textContent=data.problems.join(' ');
    working(true);
    try{
      await Promise.all(boxes.map(b=>b.fill()));
      if(turn!==drawId)return;
      if(ranks){
        // Resolving marks supplied the actual paragraph and sentence offsets.
        const ready=recentOrder(visible);
        boxes.forEach(({box},i)=>recentRows(box,visible[i].records,ready));
      }
      HazzardScreenResume.restoreSurface(pane,ranks?{scrollTop:surface.scrollTop}:surface);
      restoreNotebookRow();
      viewport();
    }finally{working(false);}
  }
  function select(){
    clearTimeout(typing);typing=0;hideUndo();pane.scrollTop=0;
    HazzardScreenResume.drop('notebookRow');
    HazzardScreenResume.keep(inputState());
    draw().then(rememberSearch);
  }
  for(const [key,label]of Object.entries(modeLabels)){
    const b=el('button','',label);b.type='button';b.dataset.notebookMode=key;
    b.onclick=()=>{if(mode!==key){mode=key;select();}};
    modes.append(b);
  }
  for(const key of markColours){const option=new Option(colourLabel(key),key);option.dataset.colour=key;colours.add(option);}
  for(const b of orderControl.children)b.onclick=()=>{
    if(order===b.dataset.order)return;
    order=b.dataset.order;
    HazzardScreenResume.set('notebookOrder',order);
    select();
  };
  colours.onchange=select;
  HazzardControls.field(search,()=>{if(typing)select()});
  search.oninput=()=>{clearTimeout(typing);drawId++;typing=setTimeout(select,120);};
  search.onkeydown=e=>{if(e.key==='Escape'&&search.value){e.preventDefault();e.stopPropagation();search.value='';select();}};
  pane.addEventListener('scrollend',rememberSearch,{passive:true});
  addEventListener('pagehide',rememberSearch);
  function invalidate(){model=null;revision++;drawId++;}
  async function renderNotebook(snap=null){
    const stamp=signature();
    const previous=history.state?.notebookRow||snap?.notebookRow;
    if(previous&&!history.state?.notebookRow)HazzardScreenResume.keep({notebookRow:previous});
    const selected=previous?.filters||snap?.notebookFilters||history.state?.notebookFilters;
    order=(previous?.filters?.order||HazzardScreenResume.get('notebookOrder'))==='chapter'?'chapter':'recent';
    if(selected){
      mode=Object.hasOwn(modeLabels,selected.mode)?selected.mode:'highlights';
      colours.value=markColours.includes(selected.colour)?selected.colour:'';
    }
    paintControls();
    if(model&&stamp.length===model.stamp.length&&stamp.every((value,i)=>model.stamp[i]===value))return draw(snap);
    const ticket=++revision;
    working(true);
    try{
      const data=await collect(stamp);
      if(ticket!==revision)return;
      model=data;
      await draw(snap);
    }catch(error){
      if(ticket===revision){
        notice.hidden=false;
        notice.textContent=HazzardHealth.plain(error,HazzardHealth.trouble.notebook);
      }
    }finally{working(false);}
  }
  let queued=false;
  function refresh(){
    invalidate();
    if(!active()||queued)return;
    queued=true;
    queueMicrotask(()=>{queued=false;if(active())renderNotebook();});
  }
  for(const name of ['hazzard-answer-highlights-change','hazzard-plan-change'])addEventListener(name,refresh);
  addEventListener('storage',e=>{if(!e.key||isDataKey(e.key))refresh();});
  function close(){clearTimeout(typing);hideUndo();}
  panel.addEventListener('close',close);
  panel.append(undo);
  return {restoreNotebookRow,renderNotebook,show:renderNotebook,close,invalidate,filters};
};
