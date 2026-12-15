/* Bank and chapter browsing share the canonical question directory. */
window.HazzardPracticeDirectory = (() => {
  const PAGE = 20;
  const NO_TOPICS = 'none';
  const kinds = [['past','Past exams'],['practice','Practice']];
  const tracks = [['Subspec','Subspecialty'],['Basic','Basic']];
  const trackOf = q => q.t.endsWith('-Basic') ? 'Basic' : 'Subspec';
  // Rows and their search text are plain text. Keep lab comparisons such as "<100 ... >40".
  const clean = value => String(value || '').replace(/<\/?[a-z][\w-]*(?:\s[^<>]*)?\/?>/gi, ' ')
    .replace(/(\*{1,3})([^*\n]+?)\1/g, '$2').replace(/\(\.([א-ת])/gu, '($1').replace(/(^|[^א-ת])([בהוכלמש]{1,2})(\d+%|[A-Za-z]{3,})/gu, '$1$2 $3').replace(/\s+/g, ' ').trim();
  const yieldSlice = () => new Promise(resolve => setTimeout(resolve, 0));
  const heading = q => HazzardMCQ.sourceLabel(q);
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
        const text=HazzardSearchTerms.prepare([q.q,...(optionText?.[q.id]||[]),q.t,heading(q),q.id,HazzardMCQ.studyChapter(q)&&'Chapter '+HazzardMCQ.studyChapter(q)].filter(Boolean).map(clean).join(' '));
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
    if(query.chapter){const members=settledChapterIds.get(query.chapter);return pool.filter(q=>String(HazzardMCQ.studyChapter(q))===query.chapter||members?.has(q.id));}
    if(!query.text)return pool;
    const ranked=[];
    for(const q of pool){
      let text=prepared.get(q.id);
      if(!text){
        text=HazzardSearchTerms.prepare([q.q,...(optionText?.[q.id]||[]),q.t,heading(q),q.id,HazzardMCQ.studyChapter(q)&&'Chapter '+HazzardMCQ.studyChapter(q)].filter(Boolean).map(clean).join(' '));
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
    const data=HazzardQuestionData;
    if(missing.length<=PAGE&&missing.every(q=>q.kind==='past'&&data.sittingKey(q.t)===data.sittingKey(missing[0].t))){
      const group=await data.sittingRows(missing[0].t);
      if(missing.every(q=>group.has(q.id))){
        for(const q of missing)q.q=group.get(q.id).q;
        return;
      }
    }
    // Mixed lists can cross sittings. Use the existing chapter previews for
    // one page of rows, then fetch just the missing bodies for unfiled items.
    if(missing.length<=PAGE&&window.HazzardHomeSummary){
      const chapters=new Set(missing.map(q=>String(HazzardMCQ.studyChapter(q))));
      const refs=await Promise.all([...chapters].filter(ch=>/^(?:\d+|law|articles)$/.test(ch))
        .map(ch=>HazzardEvidence.forChapter(ch)));
      for(const ref of refs)addStems(missing,ref.directoryStems);
      const rest=missing.filter(q=>q.q==null);
      if(rest.length)await data.loadStems(rest);
      return;
    }
    const catalog=await data.catalog(),byId=new Map(catalog.map(q=>[q.id,q.q]));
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
  // A row's tick, cross, saved mark or empty circle.
  function statusMark(q,{answer,saved,timed=false}){
    // Answered by the one rule (HazzardMCQ.answered); one from before a rewording shows done without its right or wrong.
    const status=timed&&answer?.selected!=null?['done','Answered']:!HazzardMCQ.answered(q,answer)?saved?['bookmark','Saved']:['','Unanswered']:
      answer.checked?q.accepted.includes(answer.selected)?['done','Correct']:['missed','Missed']:['done','Answered'];
    const mark=element('span','directory-mark directory-'+(status[0]||'unanswered'));
    mark.title=status[1];
    if(status[0])mark.innerHTML=HazzardIcon(status[0]);
    mark.append(element('span','sr-only',status[1]));
    return mark;
  }
  function row(q,{href,open,answer,saved,note,grouped=false,timed=false,current=false}={}){
    const li=element('li','question-list-entry'),control=element(href?'a':'button','directory-question');
    const stem=clean(q.q),script=HazzardMCQ.questionScript({q:stem});
    control.dir='ltr';control.lang=script.lang;control.dataset.questionId=q.id;
    if(href)control.href=href;else control.type='button';
    if(current)control.setAttribute('aria-current','step');
    if(open)control.onclick=open;
    const text=element('strong','directory-stem',stem||'Open question');
    text.dir=script.dir;text.lang=script.lang;
    HazzardChapterContent.isolateMixedText(text,{stem:true});
    const meta=element('span','directory-meta');
    meta.dir='ltr';meta.lang='en';
    const label=q.kind==='past'&&grouped&&q.examNumber?'Q'+q.examNumber:
      q.kind==='past'?sittingName(q.t)+(q.examNumber?' · Q'+q.examNumber:''):HazzardMCQ.sourceLabel(q);
    const source=element('span','directory-source',label);source.title=label;meta.append(source);
    meta.append(statusMark(q,{answer,saved,timed}));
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
    const initial=[];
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
        if(!group.isConnected||saved.open===details.open)return;
        saved.open=details.open;state[key]=saved;remember();
        if(details.open)show(saved.limit);
      });
      more.onclick=async()=>{
        const first=await show(rendered+PAGE);
        if(!first)return;
        saved.limit=rendered;state[key]=saved;remember();
        first.querySelector('.directory-question')?.focus({preventScroll:true});
      };
      if(standalone||saved.open)initial.push(()=>show(saved.limit));
      return group;
    }));
    // Saved and Search restore scroll only after all previously open groups have rows.
    return Promise.all(initial.map(load=>load()));
  }
  // Exactly one view. Old history entries may still carry several booleans.
  const modes=[['all','All'],['unanswered','Not answered'],['saved','Saved'],['weak','Weak spots']];
  function viewMode(value){
    if(modes.some(([key])=>key===value.mode))return value.mode;
    return value.weak?'weak':value.saved?'saved':value.unansweredOnly?'unanswered':'all';
  }
  function modeControl(state,onChange,full){
    const group=element('div','choice-chips question-modes');
    group.setAttribute('role','group');group.setAttribute('aria-label','Show questions');
    for(const [key,label] of full?modes:modes.slice(0,2)){
      const b=element('button','',label);b.type='button';b.dataset.mode=key;
      if(key==='unanswered')b.dataset.filterUnanswered='';
      if(key==='saved'||key==='weak')b.dataset.filterList=key;
      b.onclick=()=>{
        if(state.mode===key)return;
        state.mode=key;paint();onChange();
      };
      group.append(b);
    }
    function paint(){for(const b of group.children)b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode));}
    paint();return group;
  }
  function filterState(params,prior={},defaults={}){
    const input=params.get('kind')||params.get('source')||prior.kind||defaults.kind||'all';
    const legacyTopic=params.get('topic')??prior.topic;
    const track=params.get('track')||prior.track||'all';
    return {
      track:tracks.some(([key])=>key===track)?track:'all',
      kind:kinds.some(([key])=>key===input)?input:'all',
      topics:params.has('topics')?params.get('topics').split(',').filter(Boolean):
        legacyTopic&&legacyTopic!=='all'?[legacyTopic]:prior.topics||defaults.topics||[],
      sitting:params.get('examSitting')??params.get('year')??prior.sitting??prior.year??'',
      term:params.get('term')??prior.term??'',
      mode:viewMode({unansweredOnly:params.get('unanswered')==='1',saved:params.get('onlySaved')==='1',weak:params.get('onlyWeak')==='1'})
    };
  }
  // The Weak spots filter: the questions its topic rows offer to redo (HazzardStats.weakSpots).
  async function weakSpots(rows,state,members,answers){
    await HazzardLoadScript('js/stats.js');
    const scope=selected(rows,{...state,mode:'all'},members,null,answers);
    return HazzardStats.weakSpots(new Set(scope.map(q=>q.id)),state);
  }
  function selected(rows,{kind='all',term='',track='all',sitting='',topics=[],mode},chapterMembers,showPool,answers,weakIds){
    let pool=matches(rows,kind,term);
    if(mode==='saved')pool=HazzardMCQ.savedQuestions(pool);
    if(mode==='weak')pool=pool.filter(q=>weakIds?.has(HazzardMCQ.currentId(q.id)));
    if(track!=='all')pool=pool.filter(q=>q.kind!=='past'||trackOf(q)===track);
    if(sitting)pool=pool.filter(q=>q.kind!=='past'||(/^\d{4}$/.test(sitting)?q.t.startsWith(sitting+'-'):q.t.replace(/-Basic$/,'-Subspec')===sitting));
    pool=HazzardMCQ.pick('menu',{rows:pool,unansweredOnly:mode==='unanswered',answers});
    showPool?.(pool);
    if(topics.includes(NO_TOPICS))return [];
    if(!topics.length)return pool;
    const scopes=topics.map(id=>id.startsWith('ch:')?chapterMembers?.get(id.slice(3)):Number(id));
    return pool.filter(q=>scopes.some(scope=>typeof scope==='number'?HazzardMCQ.membership(q).includes(scope):scope?.has(q.id)));
  }
  function chapterMembership(context){
    const map=new Map(Object.entries(context.evidence.currentChapters||{}).map(([id,ids])=>[id,new Set(ids)]));
    for(const [id,collection] of [['law','israeliLawEthics'],['articles','suppliedArticles']])
      map.set(id,new Set([...(map.get(id)||[]),...(context.collections[collection]?.ids||[])]));
    for(const q of context.catalog){
      const chapter=HazzardMCQ.studyChapter(q);
      if(chapter!=null)map.get(String(chapter))?.add(q.id);
    }
    return map;
  }
  function topicOptions(rows,toc,members){
    const ids=new Set(rows.map(q=>q.id));
    return [
      ...toc.map(c=>[String(c.chapter),'Chapter '+c.chapter+' · '+c.title]),
      ['law','Israeli law'],['articles','Required articles']
    ].map(([id,name])=>['ch:'+id,name,[...(members?.get(id)||[])].filter(q=>ids.has(q)).length]);
  }
  // The one question-source control: each source is a toggle, one always stays on and both on is 'all'.
  function sourceToggle(rows,state,onChange){
    return filterPair(kinds,'kind','Question source',state,onChange,key=>rows.some(q=>q.kind===key));
  }
  function filterPair(choices,field,label,state,onChange,available){
    const group=element('div','directory-types '+(field==='kind'?'source-toggles':'track-toggles'));
    group.setAttribute('role','group');group.setAttribute('aria-label',label);
    for(const [key,name] of choices){
      const button=element('button','');button.type='button';
      button.textContent=name;
      button.disabled=!available(key);button.dataset[field]=key;
      button.onclick=()=>{
        if(state[field]===key)return;
        state[field]=state[field]==='all'?choices.find(([other])=>other!==key)[0]:'all';
        paint();onChange();
      };
      group.append(button);
    }
    function paint(){
      for(const b of group.children)b.setAttribute('aria-pressed',
        String(!b.disabled&&(state[field]==='all'||state[field]===b.dataset[field])));
    }
    paint();return group;
  }
  function topicPicker(topics,state,onChange,members){
    const picker=element('div','directory-topics');
    const trigger=element('button','directory-topic-line','Topics');trigger.type='button';
    trigger.setAttribute('aria-haspopup','dialog');
    const selection=element('span','directory-topic-selection');
    trigger.append(selection);
    const sheet=HazzardControls.sheet('Topics','directory-topic-sheet');
    const header=element('div','directory-topic-header');
    const find=element('input','directory-search');
    find.type='search';find.placeholder='Find a chapter';find.autocomplete='off';
    find.setAttribute('aria-label',find.placeholder);
    const actions=element('div','directory-topic-actions choice-chips');
    const all=element('button','','All'),none=element('button','','None'),done=element('button','','Done');
    for(const button of [all,none,done])button.type='button';
    actions.append(all,none,done);header.append(find,actions);
    const list=element('div','directory-topic-list sheet-list');
    const empty=element('p','directory-topic-empty','No matching topics.');empty.hidden=true;
    const choices=topics.map(([id,name,count])=>{
      const label=element('label'),checkbox=element('input'),text=element('bdi','',name),total=element('small','',String(count));
      checkbox.type='checkbox';checkbox.value=id;text.dir='auto';
      label.append(checkbox,text,total);
      list.append(label);
      checkbox.onchange=()=>{
        const selected=state.topics.length?state.topics:topics.map(([key])=>key);
        const next=checkbox.checked?[...selected.filter(key=>key!==NO_TOPICS),id]:selected.filter(key=>key!==id);
        change(next);
      };
      return {label,checkbox,id,name,total};
    });
    // Count the same search, sitting and sources as the results, before the topic restriction.
    let pool=null;
    function showCounts(){
      if(!pool)return;
      const ids=new Set(pool.map(q=>q.id));
      for(const {id,total} of choices){
        let n=0;
        for(const q of members.get(id.slice(3))||[])if(ids.has(q))n++;
        total.textContent=String(n);
      }
    }
    function showPool(rows){pool=rows;if(sheet.open)showCounts();}
    function refresh(){
      const allSelected=!state.topics.length;
      const count=state.topics.length;
      const only=topics.find(([id])=>count===1&&id===state.topics[0]);
      const chapters=state.topics.every(id=>/^ch:\d+$/.test(id));
      selection.textContent=allSelected?'All topics':state.topics.includes(NO_TOPICS)?'No topics':
        only&&chapters?'Chapter '+only[0].slice(3):only?only[1]:
        count+(chapters?' chapters':count===1?' topic':' topics');
      for(const {checkbox,id} of choices)checkbox.checked=allSelected||state.topics.includes(id);
    }
    function change(next){
      state.topics=next.length===topics.length&&topics.every(([id])=>next.includes(id))?[]:next.length?next:[NO_TOPICS];
      refresh();onChange();
    }
    function findTopics(){
      const term=find.value.trim().toLocaleLowerCase();
      let matches=0;
      for(const {label,name} of choices){
        label.hidden=Boolean(term)&&!name.toLocaleLowerCase().includes(term);
        if(!label.hidden)matches++;
      }
      empty.hidden=matches>0;list.scrollTop=0;
    }
    find.oninput=findTopics;
    all.onclick=()=>{state.topics=[];refresh();onChange();};
    none.onclick=()=>change([]);
    done.onclick=()=>sheet.close();
    trigger.onclick=()=>{
      find.value='';findTopics();showCounts();
      const first=choices.find(c=>c.checkbox.checked);
      HazzardControls.show(sheet,first?.label);
    };
    list.append(empty);sheet.append(header,list);picker.append(trigger,sheet);
    refresh();
    return {picker,refresh,showPool};
  }
  function controls(rows,state,{topics=[],members,onChange,search=false,sittings=false,lists=false}){
    const form=element('div','question-filters');
    const topicList=topics.length?topicPicker(topics,state,onChange,members):null;
    const exam=sittings?element('label','directory-sitting','Exam sitting'):null;
    const track=sittings?filterPair(tracks,'track','Exam track',state,onChange,
      key=>rows.some(q=>q.kind==='past'&&trackOf(q)===key)):null;
    const sources=sourceToggle(rows,state,()=>{
      if(exam)track.hidden=exam.hidden=state.kind==='practice';
      topicList?.refresh();
      onChange();
    });
    const row=element('div','question-filter-row');
    row.setAttribute('role','group');row.setAttribute('aria-label','Question filters');
    row.append(sources);
    form.append(row,modeControl(state,onChange,lists));
    if(topicList)form.append(topicList.picker);
    const select=element('select','directory-control');
    select.setAttribute('aria-label','Exam sitting');
    if(sittings){
      const exams=[...new Set(rows.filter(q=>q.kind==='past').map(q=>q.t.replace(/-Basic$/,'-Subspec')))];
      exams.sort((a,b)=>HazzardEvidence.sittingDate(b)-HazzardEvidence.sittingDate(a));
      select.add(new Option('All sittings',''));
      for(const year of new Set(exams.map(key=>key.slice(0,4))))select.add(new Option(year,year));
      for(const sitting of exams)select.add(new Option(sittingName(sitting),sitting));
      select.value=state.sitting;track.hidden=exam.hidden=state.kind==='practice';
      select.onchange=()=>{state.sitting=select.value;onChange();};
      if(exams.length){row.append(track);exam.append(select);form.append(exam);}
    }
    const input=element('input','directory-search');
    if(search){
      input.type='search';input.autocomplete='off';input.placeholder='Search questions';
      input.setAttribute('aria-label','Search questions');input.dir='auto';input.value=state.term;
      input.oninput=()=>{state.term=input.value;onChange();};
      form.append(input);
    }
    return {form,input,showPool:topicList?.showPool};
  }
  function list(host,questions,{renderRow,prepare,limit=PAGE,current=()=>true}){
    const entries=element('ul','directory-list'),more=element('button','directory-more','Show more questions');
    more.type='button';more.hidden=true;
    host.replaceChildren(entries,more);
    let count=0;
    async function append(size){
      const batch=questions.slice(count,count+size);
      more.disabled=true;
      try{
        if(prepare)await prepare(batch);
        if(!entries.isConnected||!current())return;
        entries.append(...batch.map(renderRow));
        count+=batch.length;
        more.hidden=count>=questions.length;more.textContent='Show more questions';
      }catch{
        more.hidden=false;more.textContent='Try again';
      }finally{more.disabled=false;}
    }
    more.onclick=()=>append(PAGE);
    return append(limit);
  }
  function restoreFilters(chapter,params,prior){
    const state=filterState(params,prior||{});
    if(chapter!=='bank'){state.topics=['ch:'+chapter];state.track='all';}
    return state;
  }
  function writeFilters(url,{kind,topics,sitting,term,track,mode}){
    for(const key of ['kind','topics','examSitting','term','topic','year','source','onlySaved','onlyWeak'])url.searchParams.delete(key);
    if(mode==='saved')url.searchParams.set('onlySaved','1');
    if(mode==='weak')url.searchParams.set('onlyWeak','1');
    url.searchParams.set('kind',kind);
    if(track&&track!=='all')url.searchParams.set('track',track);else url.searchParams.delete('track');
    url.searchParams.set('topics',topics.join(','));
    url.searchParams.set('examSitting',sitting);
    url.searchParams.set('term',term);
    if(mode==='unanswered')url.searchParams.set('unanswered','1');else url.searchParams.delete('unanswered');
    return url;
  }
  function mount(host, rows, {chapter, topics, members, answers, saved, signal, scroller=host, timed, lists=false}) {
    const routeKey='questions:'+chapter,url=new URL(location.href),params=url.searchParams;
    // The link sets the initial filters. Back and reload restore this visit, including
    // a source changed after opening the link and rows revealed by Show more.
    const entry=history.state?.hazzardTrail?.id;
    const visit=history.state?.hazzardDirectory||history.state?.hazzardSnapshot?.mcq?.directory;
    // A link to Saved questions or Weak spots opens the whole list with that one filter on.
    const listLink=lists&&!visit&&{'#saved':'onlySaved','#weak-spots':'onlyWeak'}[url.hash];
    const prior=listLink?{}:visit||HazzardScreenResume.get(routeKey)||{};
    const selection=restoreFilters(chapter,visit?new URLSearchParams():listLink?new URLSearchParams(listLink+'=1'):params,prior);
    if(visit)selection.mode=viewMode(visit);
    if(!lists&&['saved','weak'].includes(selection.mode))selection.mode='all';
    let interacted=false;
    const page=element('div',scroller===host?'mcq-page practice-directory':'practice-directory'),results=element('div','directory-results');
    const status=element('p','directory-count');status.setAttribute('role','status');
    const weakTopics=element('div','directory-weak');weakTopics.hidden=true;
    const tools=element('div','directory-tools'),start=element('a','directory-start','Start questions');
    tools.append(start);
    const filters=controls(rows,selection,{topics,members,search:true,sittings:chapter==='bank',lists,onChange:()=>{
      interacted=true;clearTimeout(searchTimer);remember();drawTurn++;
      start.hidden=true;results.replaceChildren();
      searchTimer=setTimeout(draw,selection.term.trim()?120:0);
    }});
    filters.input.dataset.chapterQuestionSearch='';
    filters.input.hidden=chapter!=='bank'&&!selection.term;
    page.append(filters.form);
    if(timed)page.append(timed.parentElement);
    page.append(weakTopics,status,results,tools);host.replaceChildren(page);
    // Saved questions keep their sittings folded as before.
    const groups=HazzardScreenResume.get('saved-questions')?.groups||{};
    const rememberGroups=()=>HazzardScreenResume.set('saved-questions',{groups});
    function remember(){
      if(signal.aborted||!interacted)return;
      const place={scroll:scroller.scrollTop,limit:results.querySelector('.directory-list')?.childElementCount||PAGE};
      // Restore the mode only on Back, never as the default for a new visit.
      const {mode,...defaults}=selection;
      HazzardScreenResume.set(routeKey,mode==='all'?{...defaults,...place}:defaults);
      if(history.state?.hazzardTrail?.id===entry)HazzardScreenResume.keep({hazzardDirectory:{...selection,...place}});
    }
    // A row opens its question in list order; Start questions starts the filter's practice set (HazzardMCQ.pick 'set').
    function questionURL(q){
      const url=new URL(chapter==='bank'?'?chapter=bank':location.href,location.href);
      for(const key of ['browse','startPractice','set','redoSet'])url.searchParams.delete(key);
      url.searchParams.set('q',q.id);url.searchParams.set('from','questions');
      writeFilters(url,selection);
      url.hash='';return url.href;
    }
    function setURL(redo){
      const url=new URL(chapter==='bank'?'?chapter=bank':location.href,location.href);
      for(const key of ['browse','q','from','redoSet'])url.searchParams.delete(key);
      url.searchParams.set('startPractice','1');url.searchParams.set('set','1');
      if(redo)url.searchParams.set('redoSet','1');
      writeFilters(url,selection);
      url.hash='';return url.href;
    }
    let drawTurn=0,searchTimer;
    async function draw(refreshPlace){
      const ticket=++drawTurn;
      start.hidden=true;
      status.hidden=false;status.textContent='Searching…';
      let weak=null;
      try{if(selection.term.trim())await prepareSearch(rows,selection.term);}
      catch{if(ticket===drawTurn&&!signal.aborted)status.textContent='Question text could not load. Try your search again.';return;}
      try{if(selection.mode==='weak')weak=await weakSpots(rows,selection,members,answers);}
      catch{if(ticket===drawTurn&&!signal.aborted)status.textContent='Weak spots could not load. Try again.';return;}
      if(ticket!==drawTurn||signal.aborted)return;
      // The topic rows lead the Weak spots list, ready before the questions so nothing below them jumps.
      const matches=selected(rows,selection,members,filters.showPool,answers,weak?.ids);
      const prepare=async batch=>{
        if(batch.some(q=>q.q==null)){
          addStems(batch,await startStems());
          await fullStems(batch);
        }
      };
      // Load the first visible stems alongside the concept cards. Only the
      // current render may show them, and list() owns the retry action.
      if(weak?.rows.length){
        prepare(matches.slice(0,PAGE)).catch(()=>{});
        await HazzardMistakeCards.renderList(weakTopics,weak);
      }else weakTopics.replaceChildren();
      if(ticket!==drawTurn||signal.aborted)return;
      weakTopics.hidden=!weak?.rows.length;
      status.classList.toggle('weak-empty',selection.mode==='weak'&&!matches.length);
      shown=matches;
      if(timed)timed.href=writeFilters(new URL('?chapter=mock&n=20',location.href),selection).href;
      count();
      results.classList.remove('question-sittings');
      if(!shown.length){
        start.removeAttribute('href');
        results.replaceChildren();return;
      }
      const limit=refreshPlace?.limit||(ticket===1&&Number.isInteger(prior.limit)?Math.max(PAGE,prior.limit):PAGE);
      const renderRow=q=>row(q,{href:questionURL(q),grouped:selection.mode==='saved',answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved.questions[q.id]?.saved||selection.mode==='saved'});
      if(selection.mode==='saved')await renderGroups(results,shown,{state:groups,remember:rememberGroups,prepare,renderRow});
      else await list(results,shown,{limit,current:()=>ticket===drawTurn&&!signal.aborted,prepare,renderRow});
      if(refreshPlace&&ticket===drawTurn&&!signal.aborted)scroller.scrollTop=refreshPlace.scroll;
    }
    // The count line, Start questions and the row marks read the answers the set is built from (HazzardMCQ.pick); the view
    // calls refresh whenever it re-reads them (an answer saved in another window, a return to the page).
    let shown=null;
    function count(){
      if(!shown.length){
        status.textContent=HazzardMCQ.noMatches;
        return;
      }
      // Saved and Weak spots start what is open to practise (HazzardMCQ.pick 'ready'): a miss, or a saved question due again.
      const savedOnly=selection.mode==='saved',retry=savedOnly||selection.mode==='weak',number=n=>n.toLocaleString('en-US');
      const open=selection.mode==='unanswered'?shown:retry?HazzardMCQ.pick('ready',{rows:shown,answers,allowDue:savedOnly}):HazzardMCQ.unanswered(shown,answers);
      start.href=setURL(!open.length);
      start.textContent=open.length?'Start questions':'All answered · Redo these';
      start.hidden=false;
      const countLabel=number(shown.length)+(shown.length===1?' question':' questions');
      status.textContent=selection.mode==='unanswered'||!open.length?countLabel:retry?countLabel+' · '+number(open.length)+(savedOnly?' to practise now':' to redo'):
        countLabel+' · '+(open.length===shown.length?'none answered yet':number(open.length)+' not answered yet');
    }
    function refresh(){
      if(!shown||signal.aborted||status.textContent==='Searching…')return;
      if(selection.mode!=='all'){
        draw({limit:Math.max(PAGE,results.querySelector('.directory-list')?.childElementCount||0),scroll:scroller.scrollTop});
        return;
      }
      count();
      const byId=new Map(shown.map(q=>[q.id,q]));
      for(const link of results.querySelectorAll('.directory-question[data-question-id]')){
        const q=byId.get(link.dataset.questionId);
        if(q)link.querySelector('.directory-mark')?.replaceWith(statusMark(q,{answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved.questions[q.id]?.saved}));
      }
    }
    for(const type of ['pointerdown','keydown'])page.addEventListener(type,()=>{interacted=true;},true);
    scroller.addEventListener('scrollend',remember,{signal,passive:true});
    signal.addEventListener('abort',()=>clearTimeout(searchTimer));
    page.onclick=event=>{
      const link=event.target.closest('a');
      if(!link?.matches('.directory-start,.directory-question')||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();remember();HazzardRouter.go(link.href,{state:{hazzardDirectoryBack:true}});
    };
    remember.ready=draw().then(()=>{
      if((visit||scroller===host)&&Number.isFinite(prior.scroll))requestAnimationFrame(()=>{if(!signal.aborted)scroller.scrollTop=prior.scroll;});
    });
    remember.refresh=refresh;
    return remember;
  }
  // Questions & progress: one open panel, the full question list with its Saved and Weak spots filters.
  async function studySections(host,model,signal){
    const m=HazzardMCQ,answers=new Map(Object.entries(model.s.answers.value||{})),bank=host.querySelector('#questions');
    const context=await HazzardStudyHome.reviewContext();
    if(signal.aborted)return;
    const candidates=ordered(context.catalog.filter(m.servable()));
    const members=chapterMembership(context);
    return mount(bank.querySelector('[data-bank]'),candidates,{
      chapter:'bank',topics:topicOptions(candidates,context.toc.chapters,members),
      members,answers,saved:m.readSaved(),signal,scroller:host,timed:bank.querySelector('[data-timed-test]'),lists:true
    }).ready;
  }
  return {ordered,matches,selected,weakSpots,mount,studySections,row,list,sourceToggle,restoreFilters,filterState,writeFilters,chapterMembership,topicOptions,renderGroups,addStems,fullStems,prepareSearch,chapterIds};
})();
