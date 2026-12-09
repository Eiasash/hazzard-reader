/* Bank and chapter browsing share the canonical question directory. */
window.HazzardPracticeDirectory = (() => {
  const PAGE = 20;
  const kinds = [['past','Past exams'],['practice','Book questions'],['all','All']];
  const clean = value => String((window.HazzardPrivateBank ? HazzardPrivateBank.plain(value) : value) || '').replace(/<[^>]*>/g, ' ').replace(/\(\.([א-ת])/gu, '($1').replace(/(^|[^א-ת])([בהוכלמש]{1,2})(\d+%|[A-Za-z]{3,})/gu, '$1$2 $3').replace(/\s+/g, ' ').trim();
  const yieldSlice = () => new Promise(resolve => setTimeout(resolve, 0));
  const heading = (q) => q.kind === 'past' ? HazzardMCQ.sourceLabel(q) : 'Book question';
  let optionsRequest,optionText,prepSerial=0;
  const prepared=new Map(),memberships=new Map();
  function chapterIds(chapter){
    if(!memberships.has(chapter)){
      const request=HazzardStudyHome.libraryStats().then(data=>new Set([...(data.evidence.currentChapters[chapter]||[]),...(chapter==='law'?data.law||[]:chapter==='articles'?data.articles||[]:[])]))
        .catch(error=>{memberships.delete(chapter);throw error;});
      memberships.set(chapter,request);
    }
    return memberships.get(chapter);
  }
  const settledChapterIds=new Map();
  async function prepareSearch(rows,term){
    const query=HazzardSearchTerms.compile(term);
    if(query.chapter){settledChapterIds.set(query.chapter,await chapterIds(query.chapter));return;}
    if(!query.text)return;
    const myPrep=++prepSerial;
    optionsRequest ||= fetch('data/mcq/search-options.json').then(r=>{if(!r.ok)throw Error('Question options unavailable');return r.json();})
      .then(data=>{optionText=data;}).catch(error=>{optionsRequest=null;throw error;});
    await Promise.all([fullStems(rows),optionsRequest]);
    if(myPrep!==prepSerial)return;
    await yieldSlice();
    if(myPrep!==prepSerial)return;
    let sliceStart=performance.now();
    for(const q of rows){
      if(!prepared.has(q.id)){
        const text=HazzardSearchTerms.prepare([q.q,...(q.privatePack?q.o||[]:(optionText?.[q.id]||[])),q.t,heading(q),q.id,q.chapter&&'Chapter '+q.chapter].filter(Boolean).map(clean).join(' '));
        prepared.set(q.id,text);
      }
      if(performance.now()-sliceStart>=8){
        await yieldSlice();
        if(myPrep!==prepSerial)return;
        sliceStart=performance.now();
      }
    }
  }
  function matches(rows,kind,term){
    const query=HazzardSearchTerms.compile(term),pool=rows.filter(q=>kind==='all'||q.kind===kind);
    if(query.chapter){const members=settledChapterIds.get(query.chapter);return pool.filter(q=>String(q.chapter)===query.chapter||members?.has(q.id));}
    if(!query.text)return pool;
    const ranked=[];
    for(const q of pool){
      let text=prepared.get(q.id);
      if(!text){
        text=HazzardSearchTerms.prepare([q.q,...(q.privatePack?q.o||[]:(optionText?.[q.id]||[])),q.t,heading(q),q.id,q.chapter&&'Chapter '+q.chapter].filter(Boolean).map(clean).join(' '));
        prepared.set(q.id,text);
      }
      const rank=query.rank(text);if(Number.isFinite(rank))ranked.push({q,rank});
    }
    const literal=ranked.some(row=>row.rank<3);
    return ranked.filter(row=>!literal||row.rank<3).sort((a,b)=>a.rank-b.rank).map(row=>row.q);
  }
  let firstStems;
  function addStems(rows, stems){
    if(stems)for(const row of rows){if(stems[row.id]!=null)row.q=stems[row.id];}
  }
  async function fullStems(rows){
    const missing=rows.filter(q=>q.q==null);if(!missing.length)return;
    const catalog=await HazzardQuestionData.catalog(),byId=new Map(catalog.map(q=>[q.id,q.q]));
    for(const row of missing)row.q=byId.get(row.id);
  }
  function startStems(){
    if(firstStems)return firstStems;
    const path='data/mcq/directory-start.json',early=window.HazzardEarlyFetch?.get(path);
    window.HazzardEarlyFetch?.delete(path);
    return firstStems=(early||fetch(path)).then(r=>r.ok?r.json():null).catch(()=>null);
  }
  function ordered(rows) {
    return [...rows].sort((a,b) => Number(b.kind==='past')-Number(a.kind==='past') ||
      (a.kind==='past' && b.kind==='past' ? b.t.localeCompare(a.t) || a.examNumber-b.examNumber : a.sourceIndex-b.sourceIndex));
  }
  function element(tag, name, text) {
    const node = document.createElement(tag);
    if(name)node.className=name;
    if(text)node.textContent=text;
    return node;
  }
  function sittingName(sitting){
    const label=HazzardEvidence.sittingLabel(sitting);
    return sitting.endsWith('-Subspec')?label+' · Subspecialty':label;
  }
  function row(q,{href,open,answer,saved,changed,note,remove,grouped=false}={}){
    const li=element('li','question-list-entry'),control=element(href?'a':'button','directory-question');
    const stem=clean(q.q),script=HazzardMCQ.questionScript({q:stem});
    control.dir=script.dir;control.lang=script.lang;control.dataset.questionId=q.id;
    if(href)control.href=href;else control.type='button';
    if(open)control.onclick=open;
    const text=element('strong','directory-stem',stem||'Open question');
    text.dir=script.dir;text.lang=script.lang;
    HazzardChapterContent.isolateMixedText(text);
    const meta=element('span','directory-meta');
    meta.dir='ltr';meta.lang='en';
    const label=q.kind==='past'&&grouped&&q.examNumber?'Q'+q.examNumber:
      q.kind==='past'?sittingName(q.t)+(q.examNumber?' · Q'+q.examNumber:''):HazzardMCQ.sourceLabel(q);
    const source=element('span','directory-source',label);source.title=label;meta.append(source);
    const status=changed?['page','Changed']:answer?.checked?q.accepted.includes(answer.selected)?['done','Correct']:['missed','Missed']:saved?['bookmark','Saved']:['question','Unanswered'];
    const mark=element('span','directory-mark directory-'+(status[0]==='question'?'unanswered':status[0]));
    mark.title=status[1];mark.innerHTML=HazzardIcon(status[0]);
    mark.append(element('span','sr-only',status[1]));meta.append(mark);
    if(note)meta.append(element('span','directory-source',note));
    control.append(text,meta);
    li.append(control);if(remove)li.append(remove);
    return li;
  }
  function renderGroups(host,questions,{renderRow,prepare,state={},remember=()=>{},practiceCount=true}){
    const map=new Map();
    for(const q of questions){
      const key=q.kind==='past'?q.t:'practice';
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(q);
    }
    const date=key=>key==='practice'?0:HazzardEvidence.sittingDate(key);
    const groups=[...map].sort(([a],[b])=>date(b)-date(a)||b.localeCompare(a));
    host.classList.add('question-sittings');
    host.replaceChildren(...groups.map(([key,items],index)=>{
      const details=element('details','question-sitting'),label=key==='practice'?'Practice':sittingName(key);
      const count=items.length+' '+(items.length===1?'question':'questions');
      const list=element('ul','directory-list'),more=element('button','directory-more');
      more.type='button';more.hidden=true;
      const saved=state[key]||{open:index===0,limit:PAGE};
      let rendered=0,busy=false;
      details.open=saved.open;
       details.append(element('summary','',key==='practice'&&!practiceCount?label:label+' · '+count),list,more);
      async function show(limit){
        if(busy||rendered>=Math.min(limit,items.length))return;
        busy=true;more.disabled=true;
        try{
          const batch=items.slice(rendered,limit);
          if(prepare)await prepare(batch);
          if(!details.isConnected)return;
          const rows=batch.map(renderRow);
          list.append(...rows);rendered+=rows.length;
          more.hidden=rendered>=items.length;
          more.textContent='Show 20 more';
          return rows[0];
        }catch{
          more.hidden=false;more.textContent='Try again';
        }finally{busy=false;more.disabled=false;}
      }
      details.addEventListener('toggle',()=>{
        if(!details.isConnected)return;
        saved.open=details.open;state[key]=saved;remember();
        if(details.open)show(saved.limit);
      });
      more.onclick=async()=>{
        const first=await show(rendered+PAGE);
        if(!first)return;
        saved.limit=rendered;state[key]=saved;remember();
        first.querySelector('.directory-question')?.focus({preventScroll:true});
      };
      return details;
    }));
  }
  function selected(rows,{kind,term,track,year,topic,status},answers,saved,review){
    return matches(rows,kind,term).filter(q=>{
      if(kind!=='practice'&&(track&&!q.t.endsWith('-'+track)||year&&!q.t.startsWith(year+'-')))return false;
      if(topic&&!HazzardMCQ.membership(q).map(String).includes(topic))return false;
      const answer=HazzardChanged.priorAnswer(q,answers.get(q.id));
      if(status==='unanswered')return !answer?.checked;
      if(status==='missed')return answer?.checked&&!q.accepted.includes(answer.selected);
      if(status==='unsure')return review[q.id]?.unsure;
      if(status==='saved')return saved.questions[q.id]?.saved;
      return true;
    });
  }
  function mount(host, rows, {chapter, answers, saved, topics, signal, resumeId, resumeTest}) {
    const visitKey='hazzard-question-directory:'+location.pathname;
    let previous={};
    if(chapter==='bank')try{previous=HazzardScreenResume.get('bank')||JSON.parse(sessionStorage.getItem(visitKey)||'{}')||{};}catch{}
    const prior=history.state?.hazzardDirectory || history.state?.hazzardSnapshot?.mcq?.directory || previous;
    const params=new URL(location.href).searchParams;
    const chosen=params.get('kind') || (params.get('source')==='practice'?'practice':'') || prior.kind;
    const sources=chapter==='bank'?kinds:kinds.filter(([key])=>rows.some(q=>q.kind===key));
    if(chapter!=='bank'&&sources.length===2)sources.push(kinds[2]);
    let kind=sources.some(([key])=>key===chosen)?chosen:sources[0]?.[0]||'past';
    let term=prior.term??params.get('term')??'',groups=structuredClone(prior.groups||{});
    let track=prior.track||'',year=prior.year||'',topic=prior.topic||'',status=(prior.status||params.get('status'))==='unanswered'?'unanswered':'';
    let review={};
    if(chapter==='bank')try{review=HazzardReview.read().items;}catch{/* The directory still works if review history is unavailable. */}
    const page=element('div','mcq-page practice-directory'),list=element('div');
    const title=element('h1','practice-sr-title',chapter==='bank'?'Browse questions':'Chapter questions');
    const search=element('input','directory-search');search.type='search';search.autocomplete='off';search.placeholder='Search questions';search.setAttribute('aria-label','Search questions, drugs or chapters');search.value=term;
    const types=element('div','directory-types'),count=element('p','directory-count');
    types.setAttribute('role','group');types.setAttribute('aria-label','Question source');count.setAttribute('role','status');
    const controls=element('div','directory-controls');controls.id='directory-filters';controls.append(types);
    const links=element('div','directory-tools');
    const startLink=element('a','primary directory-start','Start');links.append(startLink);
    function questionURL(q){
      const url=new URL(location.href);
      url.searchParams.delete('browse');url.searchParams.set('q',q.id);url.searchParams.set('from','questions');url.searchParams.set('kind',kind);
      if(term)url.searchParams.set('term',term);else url.searchParams.delete('term');url.hash='';
      return url.href;
    }
    const filters=element('button','','Filters');filters.type='button';
    filters.setAttribute('aria-controls',controls.id);
    controls.hidden=!(prior.filtersOpen??(params.has('filters')||chapter!=='bank'));
    filters.setAttribute('aria-expanded',String(!controls.hidden));
    filters.onclick=()=>{interacted=true;controls.hidden=!controls.hidden;sourceStatus.hidden=!sourceStatus.textContent||!controls.hidden;filters.setAttribute('aria-expanded',String(!controls.hidden));remember();};
    if(chapter==='bank'||sources.length>1)links.append(filters);
    if(chapter==='bank'){
      const myLists=element('a','','My lists');myLists.href='?chapter=bank&lists=1#saved';links.append(myLists);
      if(resumeTest){
        const resume=element('a','','Resume previous test');resume.href='?chapter=mock&run=1';links.append(resume);
      }else if(resumeId){
        const resume=element('a','','Resume question');resume.href='?chapter=bank&q='+encodeURIComponent(resumeId);links.append(resume);
      }
      const fields=element('div','directory-filter-fields');
      function selectFilter(label,choices,value,update){
        const field=element('label','',label),select=element('select');
        for(const [key,text] of choices){const option=element('option','',text);option.value=key;select.append(option);}
        select.value=value;
        select.onchange=()=>{interacted=true;update(select.value);groups={};draw();remember();};
        field.append(select);fields.append(field);return field;
      }
      selectFilter('Exam track',[['','All tracks'],['Subspec','Subspecialty'],['Basic','Basic track']],track,value=>{track=value;}).className='directory-exam-filter';
      const years=[...new Set(rows.filter(q=>q.kind==='past').map(q=>q.t.slice(0,4)))].sort().reverse();
      selectFilter('Exam year',[['','All years'],...years.map(y=>[y,y])],year,value=>{year=value;}).className='directory-exam-filter';
      const available=new Set(rows.flatMap(q=>HazzardMCQ.membership(q).map(String)));
      const topicOptions=Object.entries(topics||{}).filter(([id,name])=>available.has(id)&&name)
        .map(([id,name])=>[id,HazzardMCQ.topicName(name)]).sort((a,b)=>a[1].localeCompare(b[1]));
      selectFilter('Topic',[['','All topics'],...topicOptions],topic,value=>{topic=value;});
      selectFilter('Answer status',[['','Any status'],['unanswered','Unanswered']],status,value=>{status=value;});
      controls.append(fields);
    }
    const sourceStatus=element('p','directory-source-status');
    page.append(title);
    if(chapter==='bank'||rows.length){
      page.append(links,search);
      if(chapter==='bank'||sources.length>1)page.append(controls);
      if(chapter==='bank')page.append(sourceStatus);
    }
    page.append(count,list);host.replaceChildren(page);
    let interacted=false;
    for(const type of ['pointerdown','keydown','input','change'])
      page.addEventListener(type,event=>{if(event.isTrusted)interacted=true;},true);
    const remember=()=>{
      if(signal.aborted)return;
      const scroll=host.scrollTop;
      const state={kind,term,groups,scroll,track,year,topic,status,filtersOpen:!controls.hidden};
      history.replaceState({...history.state,hazzardDirectory:state},'');
      if(chapter==='bank'&&interacted)HazzardScreenResume.set('bank',state);
    };
    let drawTurn=0;
    const draw=async()=>{
      const ticket=++drawTurn;
      list.replaceChildren();
      for(const b of types.children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
      try{
        if(term.trim()){count.textContent='Searching…';await prepareSearch(rows,term);}
        if(ticket!==drawTurn||signal.aborted)return;
       }catch{if(ticket===drawTurn&&!signal.aborted)count.textContent='Question text could not load. Try your search again.';return;}
      if(ticket!==drawTurn||signal.aborted)return;
      const examFilters=kind!=='practice',activeTrack=examFilters?track:'',activeYear=examFilters?year:'';
      for(const field of controls.querySelectorAll('.directory-exam-filter'))field.hidden=!examFilters;
      const selection={kind,term:term.trim(),track:activeTrack,year:activeYear,topic,status};
      const filtered=selected(rows,selection,answers,saved,review);
      sourceStatus.textContent=[activeTrack==='Subspec'?'Subspecialty':activeTrack?'Basic track':'',activeYear,
        topic&&HazzardMCQ.topicName(topics[topic]),status==='saved'?'Saved questions':status&&status[0].toUpperCase()+status.slice(1)].filter(Boolean).join(' · ');
      sourceStatus.hidden=!sourceStatus.textContent||!controls.hidden;
      if(chapter==='bank'){
        startLink.textContent='Start practice';
        if(!filtered.length)startLink.removeAttribute('href');
        else startLink.href='?'+new URLSearchParams({chapter:'bank',startPractice:'1',...selection});
        startLink.setAttribute('aria-disabled',String(!filtered.length));
      }
      if(chapter!=='bank'){
        const previous=filtered.find(q=>q.id===resumeId),start=previous||filtered[0];
        startLink.hidden=!previous||previous===filtered[0];
        startLink.textContent='Resume';
        if(start)startLink.href=questionURL(start);else startLink.removeAttribute('href');
        startLink.setAttribute('aria-disabled',String(!start));
      }
      for(const b of types.children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
      count.textContent=filtered.length.toLocaleString('en-GB')+' '+(filtered.length===1?'question':'questions');
       renderGroups(list,filtered,{state:groups,remember,practiceCount:filtered.some(q=>q.kind==='past'),prepare:async batch=>{
        if(batch.some(q=>q.q==null)){addStems(rows,await startStems());await fullStems(batch);}
      },renderRow:q=>row(q,{href:questionURL(q),grouped:true,answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved.questions[q.id]?.saved})});
      if(!filtered.length)count.textContent=chapter!=='bank'&&!rows.length?'No questions for this chapter yet.':term.trim()?'No matches. Try clearing the search.':activeTrack||activeYear||topic||status?'No matches. Clear a filter or change the source.':'No questions in this source. Choose another source.';
    };
    let searchTimer=null;
    signal.addEventListener('abort',()=>clearTimeout(searchTimer));
    for(const [key,label] of sources){const b=element('button','',label);b.type='button';b.dataset.kind=key;b.onclick=()=>{interacted=true;clearTimeout(searchTimer);kind=key;groups={};draw();remember();};types.append(b);}
    search.oninput=()=>{
      interacted=true;term=search.value;groups={};clearTimeout(searchTimer);remember();
      if(!term.trim()){draw();remember();return;}
      count.textContent='Searching…';
      searchTimer=setTimeout(()=>{draw();remember();},120);
    };
    list.onclick=event=>{const a=event.target.closest('a');if(!a||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;event.preventDefault();remember();HazzardRouter.go(a.href,{state:{hazzardDirectoryBack:true}});};
    draw().then(()=>{if(Number.isFinite(prior.scroll))requestAnimationFrame(()=>{if(!signal.aborted)host.scrollTop=prior.scroll;});});
    return remember;
  }
  return {ordered,matches,selected,mount,row,renderGroups,addStems,fullStems,prepareSearch,chapterIds};
})();
