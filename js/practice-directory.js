/* Bank and chapter browsing share the canonical question directory. */
window.HazzardPracticeDirectory = (() => {
  const PAGE = 20;
  const NO_TOPICS = 'none';
  const kinds = [['past','Past exams'],['practice','Practice questions']];
  const clean = value => String(value || '').replace(/<[^>]*>/g, ' ').replace(/\(\.([א-ת])/gu, '($1').replace(/(^|[^א-ת])([בהוכלמש]{1,2})(\d+%|[A-Za-z]{3,})/gu, '$1$2 $3').replace(/\s+/g, ' ').trim();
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
  // A row's tick, cross, saved mark or empty circle.
  function statusMark(q,{answer,saved,timed=false}){
    // An answer from before the question was reworded counts as answered (its right or wrong is not shown again).
    const status=timed&&answer?.selected!=null||answer?.olderVersion?['done','Answered']:answer?.checked?q.accepted.includes(answer.selected)?['done','Correct']:['missed','Missed']:saved?['bookmark','Saved']:['','Unanswered'];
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
  function filterState(params,prior={},defaults={}){
    const input=params.get('kind')||params.get('source')||prior.kind||defaults.kind||'all';
    const legacyTopic=params.get('topic')??prior.topic;
    return {
      kind:kinds.some(([key])=>key===input)?input:'all',
      topics:params.has('topics')?params.get('topics').split(',').filter(Boolean):
        legacyTopic&&legacyTopic!=='all'?[legacyTopic]:prior.topics||defaults.topics||[],
      sitting:params.get('examSitting')??params.get('year')??prior.sitting??prior.year??'',
      term:params.get('term')??prior.term??''
    };
  }
  // The questions with no recorded answer (HazzardMCQ.answered, the rule every count uses), in list order.
  function unansweredOf(rows,answers){
    return rows.filter(q=>!HazzardMCQ.answered(q,answers.get(q.id)));
  }
  // The one practice set every start builds (Start questions, a chapter's Questions tab, Asked links, Progress rows,
  // the weak-topic mix, Weak spots): only the unanswered questions, or all of them for Redo these, in a fresh random
  // order each start; size caps a drawn set. ids is empty when nothing is left unanswered.
  function startSet(rows,answers,redo=false,size=0){
    const open=redo?rows:unansweredOf(rows,answers),ids=HazzardMCQ.shuffle(open).map(q=>q.id);
    return {ids:size>0?ids.slice(0,size):ids,open:redo?null:open.length};
  }
  function selected(rows,{kind='all',term='',sitting='',topics=[]},chapterMembers){
    if(topics.includes(NO_TOPICS))return [];
    const scopes=topics.map(id=>id.startsWith('ch:')?chapterMembers?.get(id.slice(3)):Number(id));
    return matches(rows,kind,term).filter(q=>
      (!sitting||q.kind!=='past'||(/^\d{4}$/.test(sitting)?q.t.startsWith(sitting+'-'):q.t.replace(/-Basic$/,'-Subspec')===sitting))&&
      (!scopes.length||scopes.some(scope=>typeof scope==='number'?HazzardMCQ.membership(q).includes(scope):scope?.has(q.id))));
  }
  function chapterMembership(context){
    const map=new Map(Object.entries(context.evidence.currentChapters||{}).map(([id,ids])=>[id,new Set(ids)]));
    for(const [id,collection] of [['law','israeliLawEthics'],['articles','suppliedArticles']])
      map.set(id,new Set([...(map.get(id)||[]),...(context.collections[collection]?.ids||[])]));
    for(const q of context.catalog){
      if(q.chapter!=null)map.get(String(q.chapter))?.add(q.id);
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
    const types=element('div','directory-types source-toggles');
    types.setAttribute('role','group');types.setAttribute('aria-label','Question source');
    for(const [key,label] of kinds){
      const button=element('button','');button.type='button';
      button.innerHTML=HazzardIcon('check');
      button.append(document.createTextNode(label));
      button.disabled=!rows.some(q=>q.kind===key);
      button.dataset.kind=key;
      button.onclick=()=>{
        if(state.kind===key)return;
        state.kind=state.kind==='all'?kinds.find(([other])=>other!==key)[0]:'all';
        refresh();onChange();
      };
      types.append(button);
    }
    function refresh(){
      for(const button of types.children){
        button.setAttribute('aria-pressed',String(!button.disabled&&(state.kind==='all'||state.kind===button.dataset.kind)));
      }
    }
    refresh();
    return types;
  }
  function topicPicker(topics,state,onChange,counts){
    const picker=element('div','directory-topics');
    const trigger=element('button','directory-topic-line','Topics');trigger.type='button';
    trigger.setAttribute('aria-haspopup','dialog');
    const selection=element('span','directory-topic-selection');
    trigger.append(selection);
    const sheet=element('dialog','directory-topic-sheet');
    sheet.setAttribute('aria-label','Topics');
    const header=element('div','directory-topic-header');
    const find=element('input','directory-search');
    find.type='search';find.placeholder='Find a chapter';find.autocomplete='off';
    find.setAttribute('aria-label',find.placeholder);
    const actions=element('div','directory-topic-actions');
    const all=element('button','','All'),none=element('button','','None'),done=element('button','','Done');
    for(const button of [all,none,done])button.type='button';
    actions.append(all,none,done);header.append(find,actions);
    const list=element('div','directory-topic-list');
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
    function refresh(){
      const shown=counts?.(state.kind);
      if(shown)for(const {id,total} of choices)total.textContent=String(shown.get(id)??0);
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
      find.value='';findTopics();sheet.showModal();done.focus({preventScroll:true});
    };
    sheet.addEventListener('click',event=>{if(event.target===sheet)sheet.close();});
    list.append(empty);sheet.append(header,list);picker.append(trigger,sheet);
    refresh();
    return {picker,refresh};
  }
  function controls(rows,state,{topics=[],members,onChange,search=false,sittings=false}){
    const form=element('div','question-filters');
    // The bank's Topics counts follow the chosen sources.
    const byKind=new Map(),counts=sittings&&(kind=>{
      if(!byKind.has(kind)){
        const ids=new Set(rows.filter(q=>kind==='all'||q.kind===kind).map(q=>q.id));
        byKind.set(kind,new Map(topics.map(([id])=>[id,[...(members?.get(id.slice(3))||[])].filter(q=>ids.has(q)).length])));
      }
      return byKind.get(kind);
    });
    const topicList=topics.length?topicPicker(topics,state,onChange,counts||null):null;
    form.append(sourceToggle(rows,state,()=>{
      if(sittings)select.disabled=state.kind==='practice';
      topicList?.refresh();
      onChange();
    }));
    if(topicList)form.append(topicList.picker);
    const select=element('select','directory-control');
    if(sittings){
      const exam=element('label','directory-sitting','Exam sitting');
      const exams=[...new Set(rows.filter(q=>q.kind==='past').map(q=>q.t.replace(/-Basic$/,'-Subspec')))];
      exams.sort((a,b)=>HazzardEvidence.sittingDate(b)-HazzardEvidence.sittingDate(a));
      select.add(new Option('All sittings',''));
      for(const year of new Set(exams.map(key=>key.slice(0,4))))select.add(new Option(year,year));
      for(const sitting of exams)select.add(new Option(sittingName(sitting),sitting));
      select.value=state.sitting;select.disabled=state.kind==='practice';
      select.onchange=()=>{state.sitting=select.value;onChange();};
      if(exams.length){exam.append(select);form.append(exam);}
    }
    const input=element('input','directory-search');
    if(search){
      input.type='search';input.autocomplete='off';input.placeholder='Search questions';
      input.setAttribute('aria-label','Search questions');input.dir='auto';input.value=state.term;
      input.oninput=()=>{state.term=input.value;onChange();};
      form.append(input);
    }
    return {form,input};
  }
  function list(host,questions,{renderRow,prepare,limit=PAGE,current=()=>true}){
    const entries=element('ul','directory-list'),more=element('button','directory-more','Show more questions');
    more.type='button';more.hidden=true;
    host.replaceChildren(entries,more);
    let count=0;
    async function append(){
      const batch=questions.slice(count,count+limit);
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
    more.onclick=append;
    append();
  }
  function restoreFilters(chapter,params,prior){
    const state=filterState(params,prior||{});
    if(chapter!=='bank')state.topics=['ch:'+chapter];
    return state;
  }
  function writeFilters(url,{kind,topics,sitting,term}){
    for(const key of ['kind','topics','examSitting','term','topic','year','source'])url.searchParams.delete(key);
    url.searchParams.set('kind',kind);
    url.searchParams.set('topics',topics.join(','));
    url.searchParams.set('examSitting',sitting);
    url.searchParams.set('term',term);
    return url;
  }
  function mount(host, rows, {chapter, topics, members, answers, saved, canTime, signal}) {
    const routeKey='questions:'+chapter,params=new URL(location.href).searchParams;
    const prior=HazzardScreenResume.get(routeKey)||history.state?.hazzardDirectory||history.state?.hazzardSnapshot?.mcq?.directory||{};
    const selection=restoreFilters(chapter,params,prior);
    let interacted=false;
    const page=element('div','mcq-page practice-directory'),results=element('div','directory-results');
    const status=element('p','directory-count');status.setAttribute('role','status');
    const tools=element('div','directory-tools'),start=element('a','directory-start','Start questions');
    const time=element('a','directory-time','Time this set');
    tools.append(start);
    if(chapter==='bank')tools.append(time);
    const filters=controls(rows,selection,{topics,members,search:true,sittings:chapter==='bank',onChange:()=>{
      interacted=true;clearTimeout(searchTimer);remember();drawTurn++;
      start.hidden=time.hidden=true;results.replaceChildren();
      searchTimer=setTimeout(draw,selection.term.trim()?120:0);
    }});
    filters.input.dataset.chapterQuestionSearch='';
    filters.input.hidden=chapter!=='bank'&&!selection.term;
    page.append(filters.form,status,results,tools);host.replaceChildren(page);
    function remember(){
      if(signal.aborted||!interacted)return;
      const state={...selection,scroll:host.scrollTop};
      HazzardScreenResume.set(routeKey,state);
    }
    // A row opens its question in list order; Start questions starts the filter's practice set (startSet).
    function questionURL(q){
      const url=new URL(location.href);
      for(const key of ['browse','startPractice','set','redoSet'])url.searchParams.delete(key);
      url.searchParams.set('q',q.id);url.searchParams.set('from','questions');
      writeFilters(url,selection);
      url.hash='';return url.href;
    }
    function setURL(redo){
      const url=new URL(location.href);
      for(const key of ['browse','q','from','redoSet'])url.searchParams.delete(key);
      url.searchParams.set('startPractice','1');url.searchParams.set('set','1');
      if(redo)url.searchParams.set('redoSet','1');
      writeFilters(url,selection);
      url.hash='';return url.href;
    }
    let drawTurn=0,searchTimer;
    async function draw(){
      const ticket=++drawTurn;
      start.hidden=time.hidden=true;
      status.hidden=false;status.textContent='Searching…';
      try{if(selection.term.trim())await prepareSearch(rows,selection.term);}
      catch{if(ticket===drawTurn&&!signal.aborted)status.textContent='Question text could not load. Try your search again.';return;}
      if(ticket!==drawTurn||signal.aborted)return;
      shown=selected(rows,selection,members);
      count();
      if(shown.length){
        time.href=writeFilters(new URL('?chapter=mock&n=20',location.href),selection).href;
        time.hidden=chapter!=='bank'||!shown.some(canTime);
      }
      list(results,shown,{current:()=>ticket===drawTurn&&!signal.aborted,prepare:async batch=>{
        if(batch.some(q=>q.q==null)){addStems(batch,await startStems());await fullStems(batch);}
      },renderRow:q=>row(q,{href:questionURL(q),answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved.questions[q.id]?.saved})});
    }
    // The count line, Start questions and the row marks read the answers the set is built from (startSet); the view
    // calls refresh whenever it re-reads them (an answer saved in another window, a return to the page).
    let shown=null;
    function count(){
      const open=unansweredOf(shown,answers),number=n=>n.toLocaleString('en-US');
      if(shown.length){
        start.href=setURL(!open.length);
        start.textContent=open.length?'Start questions':'All answered · Redo these';
        start.hidden=false;
      }
      status.textContent=!shown.length?rows.length?'No questions match these filters.':'No questions available.':
        number(shown.length)+(shown.length===1?' question · ':' questions · ')+(open.length?number(open.length)+' not answered yet':'all answered');
    }
    function refresh(){
      if(!shown||signal.aborted||status.textContent==='Searching…')return;
      count();
      const byId=new Map(shown.map(q=>[q.id,q]));
      for(const link of results.querySelectorAll('.directory-question[data-question-id]')){
        const q=byId.get(link.dataset.questionId);
        if(q)link.querySelector('.directory-mark')?.replaceWith(statusMark(q,{answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved.questions[q.id]?.saved}));
      }
    }
    for(const type of ['pointerdown','keydown'])page.addEventListener(type,()=>{interacted=true;},true);
    host.addEventListener('scrollend',remember,{signal,passive:true});
    signal.addEventListener('abort',()=>clearTimeout(searchTimer));
    page.onclick=event=>{
      const link=event.target.closest('a');
      if(!link?.matches('.directory-start,.directory-question')||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();remember();HazzardRouter.go(link.href,{state:{hazzardDirectoryBack:true}});
    };
    draw().then(()=>{
      if(Number.isFinite(prior.scroll))requestAnimationFrame(()=>{if(!signal.aborted)host.scrollTop=prior.scroll;});
    });
    remember.refresh=refresh;
    return remember;
  }
  return {ordered,matches,selected,unansweredOf,startSet,mount,row,list,sourceToggle,restoreFilters,filterState,writeFilters,chapterMembership,topicOptions,renderGroups,addStems,fullStems,prepareSearch,chapterIds};
})();
