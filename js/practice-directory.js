/* Bank and chapter browsing share the canonical question directory. */
window.HazzardPracticeDirectory = (() => {
  const PAGE = 20;
  const kinds = [['past','Past exams'],['practice','Book questions']];
  const clean = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\(\.([א-ת])/gu, '($1').replace(/(^|[^א-ת])([בהוכלמש]{1,2})(\d+%|[A-Za-z]{3,})/gu, '$1$2 $3').replace(/\s+/g, ' ').trim();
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
        const text=HazzardSearchTerms.prepare([q.q,...(optionText?.[q.id]||[]),q.t,heading(q),q.id,q.chapter&&'Chapter '+q.chapter].filter(Boolean).map(clean).join(' '));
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
        text=HazzardSearchTerms.prepare([q.q,...(optionText?.[q.id]||[]),q.t,heading(q),q.id,q.chapter&&'Chapter '+q.chapter].filter(Boolean).map(clean).join(' '));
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
    return HazzardEvidence.sittingLabel(sitting.replace(/-Basic$/, '-Subspec')).replace(/ · Subspecialty$/, '');
  }
  function row(q,{href,open,answer,saved,note,grouped=false,chapter=false}={}){
    const li=element('li','question-list-entry'),control=element(href?'a':'button','directory-question');
    const stem=clean(q.q),script=HazzardMCQ.questionScript({q:stem});
    control.dir='ltr';control.lang=script.lang;control.dataset.questionId=q.id;
    if(href)control.href=href;else control.type='button';
    if(open)control.onclick=open;
    const text=element('strong','directory-stem',stem||'Open question');
    text.dir=script.dir;text.lang=script.lang;
    HazzardChapterContent.isolateMixedText(text);
    const meta=element('span','directory-meta');
    meta.dir='ltr';meta.lang='en';
    const label=q.kind==='past'&&grouped&&q.examNumber?'Q'+q.examNumber:
      q.kind==='past'?sittingName(q.t)+(q.examNumber?' · Q'+q.examNumber:''):HazzardMCQ.sourceLabel(q);
    const source=element('span','directory-source',label);source.title=label;if(!chapter||q.kind==='past')meta.append(source);
    const status=answer?.checked?q.accepted.includes(answer.selected)?['done','Correct']:['missed','Missed']:saved?['bookmark','Saved']:['question','Unanswered'];
    const mark=element('span','directory-mark directory-'+(status[0]==='question'?'unanswered':status[0]));
    mark.title=status[1];mark.innerHTML=HazzardIcon(status[0]);
    mark.append(element('span','sr-only',status[1]));meta.append(mark);
    if(note)meta.append(element('span','directory-source',note));
    control.append(text,meta);
    li.append(control);
    return li;
  }
  function renderGroups(host,questions,{renderRow,prepare,state={},remember=()=>{},plainPractice=false}){
    const map=new Map();
    for(const q of questions){
      const key=q.kind==='past'?q.t.replace(/-Basic$/, '-Subspec'):'practice';
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(q);
    }
    const date=key=>key==='practice'?0:HazzardEvidence.sittingDate(key);
    const groups=[...map].sort(([a],[b])=>date(b)-date(a)||b.localeCompare(a));
    host.classList.add('question-sittings');
    host.replaceChildren(...groups.map(([key,items],index)=>{
      const details=element('details','question-sitting'),label=key==='practice'?'Practice':sittingName(key);
      const standalone=plainPractice&&key==='practice';
      const list=element('ul','directory-list'),more=element('button','directory-more');
      more.type='button';more.hidden=true;
      const saved=state[key]||{open:index===0,limit:PAGE};
      let rendered=0,busy=false;
      details.open=saved.open;
      const group=standalone?element('div','question-sitting'):details;
      if(!standalone)group.append(element('summary','',label+' · '+items.length));
      group.append(list,more);
      async function show(limit){
        if(busy||rendered>=Math.min(limit,items.length))return;
        busy=true;more.disabled=true;
        try{
          const batch=items.slice(rendered,limit);
          if(prepare)await prepare(batch);
          if(!group.isConnected)return;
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
        if(!group.isConnected)return;
        saved.open=details.open;state[key]=saved;remember();
        if(details.open)show(saved.limit);
      });
      more.onclick=async()=>{
        const first=await show(rendered+PAGE);
        if(!first)return;
        saved.limit=rendered;state[key]=saved;remember();
        first.querySelector('.directory-question')?.focus({preventScroll:true});
      };
      if(standalone)queueMicrotask(()=>show(saved.limit));
      return group;
    }));
  }
  function selected(rows,{kind,term,year,topic}){
    return matches(rows,kind,term).filter(q=>
      (!year||q.kind!=='past'||q.t.startsWith(year+'-'))&&
      (!topic||HazzardMCQ.membership(q).map(String).includes(topic)));
  }
  function topicControl(rows,names,value,change){
    const present=new Set(rows.flatMap(HazzardMCQ.membership).map(String));
    const options=names.filter(([id])=>present.has(id));
    const label=element('label','directory-topic-field','Topic'),select=element('select');
    select.add(new Option('All topics',''));
    for(const [id,name] of options)select.add(new Option(name,id));
    select.value=options.some(([id])=>id===value)?value:'';
    select.onchange=()=>change(select.value);
    label.append(select);
    return {label,select};
  }
  function mount(host, rows, {chapter, title:chapterTitle, topics, answers, saved, signal}) {
    const routeKey='questions:'+chapter,params=new URL(location.href).searchParams;
    const prior=HazzardScreenResume.get(routeKey)||history.state?.hazzardDirectory||history.state?.hazzardSnapshot?.mcq?.directory||{};
    const sources=kinds.filter(([key])=>rows.some(q=>q.kind===key));
    const chosen=params.get('kind')||(params.get('source')==='practice'?'practice':'')||prior.kind;
    let kind=sources.some(([key])=>key===chosen)?chosen:sources[0]?.[0]||'past';
    let term=params.get('term')??prior.term??'',groups=structuredClone(prior.groups||{}),interacted=false;
    const page=element('div','mcq-page practice-directory'),list=element('div');
    const title=element('h1','chapter-content-title',chapterTitle||'Chapter questions');
    title.dir='auto';
    const search=element('input','directory-search');
    search.dataset.chapterQuestionSearch='';
    search.hidden=!term;
    search.type='search';search.autocomplete='off';search.placeholder='Search questions';
    search.setAttribute('aria-label','Search questions');search.dir='auto';search.value=term;
    const types=element('div','directory-types'),status=element('p','directory-count');
    types.setAttribute('role','group');types.setAttribute('aria-label','Question source');status.setAttribute('role','status');
    const tools=element('div','directory-tools'),start=element('a','directory-start','Start questions');
    const topic=topicControl(rows,topics,params.get('topic')??prior.topic??'',()=>{
      interacted=true;groups={};draw();remember();
    });
    tools.append(start);
    page.append(title);
    if(rows.length)page.append(types,topic.label,tools,search);
    page.append(status,list);host.replaceChildren(page);
    function remember(){
      if(signal.aborted||!interacted)return;
      const state={kind,term,topic:topic.select.value,groups,scroll:host.scrollTop};
      HazzardScreenResume.set(routeKey,state);
    }
    function questionURL(q){
      const url=new URL(location.href);
      url.searchParams.delete('browse');url.searchParams.set('q',q.id);url.searchParams.set('from','questions');url.searchParams.set('kind',kind);
      if(term)url.searchParams.set('term',term);else url.searchParams.delete('term');
      if(topic.select.value)url.searchParams.set('topic',topic.select.value);else url.searchParams.delete('topic');
      url.hash='';return url.href;
    }
    let drawTurn=0,searchTimer;
    async function draw(){
      const ticket=++drawTurn;
      list.replaceChildren();
      start.hidden=true;
      for(const button of types.children)button.setAttribute('aria-pressed',String(button.dataset.kind===kind));
      status.hidden=false;status.textContent='Searching…';
      try{if(term.trim())await prepareSearch(rows,term);}
      catch{if(ticket===drawTurn&&!signal.aborted)status.textContent='Question text could not load. Try your search again.';return;}
      if(ticket!==drawTurn||signal.aborted)return;
      const filtered=selected(rows,{kind,term,topic:topic.select.value});
      if(filtered.length){
        start.href=questionURL(filtered.find(q=>!HazzardChanged.priorAnswer(q,answers.get(q.id))?.checked)||filtered[0]);
        start.hidden=false;
      }
      status.hidden=filtered.length>0;
      if(!filtered.length)status.textContent=rows.length?'No matches. Try another topic or source.':'No questions for this chapter yet.';
      renderGroups(list,filtered,{state:groups,remember,plainPractice:true,prepare:async batch=>{
        if(batch.some(q=>q.q==null)){addStems(rows,await startStems());await fullStems(batch);}
      },renderRow:q=>row(q,{chapter:true,href:questionURL(q),grouped:true,answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved.questions[q.id]?.saved})});
    }
    for(const [key,label] of sources){
      const button=element('button','',label);button.type='button';button.dataset.kind=key;
      button.onclick=()=>{interacted=true;clearTimeout(searchTimer);kind=key;groups={};draw();remember();};
      types.append(button);
    }
    for(const type of ['pointerdown','keydown'])page.addEventListener(type,()=>{interacted=true;},true);
    host.addEventListener('scrollend',remember,{signal,passive:true});
    signal.addEventListener('abort',()=>clearTimeout(searchTimer));
    search.oninput=()=>{
      interacted=true;term=search.value;groups={};clearTimeout(searchTimer);remember();
      searchTimer=setTimeout(draw,term.trim()?120:0);
    };
    page.onclick=event=>{
      const link=event.target.closest('a');
      if(!link?.matches('.directory-start,.directory-question')||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();remember();HazzardRouter.go(link.href,{state:{hazzardDirectoryBack:true}});
    };
    draw().then(()=>{
      if(Number.isFinite(prior.scroll))requestAnimationFrame(()=>{if(!signal.aborted)host.scrollTop=prior.scroll;});
    });
    return remember;
  }
  return {ordered,matches,selected,mount,row,renderGroups,addStems,fullStems,prepareSearch,chapterIds,topicControl};
})();
