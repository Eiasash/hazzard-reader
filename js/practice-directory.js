/* Bank and chapter browsing share the canonical question directory. */
window.HazzardPracticeDirectory = (() => {
  const PAGE = 20;
  const questionCount=n=>n.toLocaleString('en-GB')+(n===1?' question':' questions');
  const NO_TOPICS = 'none';
  const tracks = [['Subspec','Subspecialty'],['Basic','Basic']];
  const trackOf = q => q.t.endsWith('-Basic') ? 'Basic' : 'Subspec';
  // Rows and their search text are plain text. Keep lab comparisons such as "<100 ... >40".
  const clean = value => String(value || '').replace(/<\/?[a-z][\w-]*(?:\s[^<>]*)?\/?>/gi, ' ')
    .replace(/(\*{1,3})([^*\n]+?)\1/g, '$2').replace(/\(\.([א-ת])/gu, '($1').replace(/(^|[^א-ת])([בהוכלמש]{1,2})(\d+%|[A-Za-z]{3,})/gu, '$1$2 $3').replace(/\s+/g, ' ').trim();
  const yieldSlice = () => new Promise(resolve => setTimeout(resolve, 0));
  const heading = q => HazzardMCQ.sourceLabel(q);
  let optionsRequest,optionText,prepSerial=0;
  const prepared=new Map();
  let memberships;
  async function chapterIds(chapter){
    memberships ||= HazzardStudyHome.libraryStats().then(({stats,evidence,law,articles})=>
      HazzardMCQ.chapterMembership(stats.all,evidence,law,articles)
    ).catch(error=>{memberships=null;throw error;});
    return (await memberships).get(chapter)||new Set();
  }
  function searchText(q){
    if(!prepared.has(q.id)){
      const chapter=HazzardMCQ.studyChapter(q);
      const fields=[q.q,q.he?.q||q.heStem,...(optionText?.[q.id]||[]),q.t,heading(q),q.id,chapter&&'Chapter '+chapter];
      prepared.set(q.id,HazzardSearchTerms.prepare(fields.filter(Boolean).map(clean).join(' ')));
    }
    return prepared.get(q.id);
  }
  const settledChapterIds=new Map();
  async function prepareSearch(rows,term){
    const query=HazzardSearchTerms.compile(term);
    if(query.chapter){settledChapterIds.set(query.chapter,await chapterIds(query.chapter));return;}
    if(!query.text)return;
    const myPrep=++prepSerial;
    // A mistyped chapter command needs the same membership as the direct
    // command, even on the first search in a directory or test builder.
    const alternate=HazzardSearchTerms.otherLayout(term);
    const chapter=alternate&&HazzardSearchTerms.compile(alternate).chapter;
    if(chapter&&!settledChapterIds.has(chapter))settledChapterIds.set(chapter,await chapterIds(chapter));
    optionsRequest ||= HazzardQuestionData.searchOptions()
      .then(data=>{optionText=data;}).catch(error=>{optionsRequest=null;throw error;});
    await Promise.all([fullStems(rows),optionsRequest,HazzardSearchTerms.ready()]);
    if(myPrep!==prepSerial)return;
    await yieldSlice();
    if(myPrep!==prepSerial)return;
    let sliceStart=performance.now();
    for(const q of rows){
      searchText(q);
      if(performance.now()-sliceStart>=8){
        await yieldSlice();
        if(myPrep!==prepSerial)return;
        sliceStart=performance.now();
      }
    }
  }
  function matches(rows,kind,term){
    const query=HazzardSearchTerms.compile(term),pool=rows.filter(q=>kind==='all'||q.kind===kind);
    if(query.chapter){const members=settledChapterIds.get(query.chapter);return pool.filter(q=>members?.has(q.id));}
    if(!query.text)return pool;
    const ranked=[];
    for(const q of pool){
      const rank=query.rank(searchText(q));if(Number.isFinite(rank))ranked.push({q,rank});
    }
    return HazzardSearchTerms.pick(ranked).map(row=>row.q);
  }
  let firstStems;
  function addStems(rows, stems){
    if(stems)for(const row of rows){if(stems[row.id]!=null)row.q=stems[row.id];}
  }
  async function fullStems(rows){
    let missing=rows.filter(q=>q.q==null);if(!missing.length)return;
    const data=HazzardQuestionData;
    // A short list can span several papers. Use the paper previews and
    // existing chapter previews, then fetch just the missing bodies.
    if(missing.length<=PAGE){
      const papers=new Set(missing.filter(q=>q.kind==='past').map(q=>data.sittingKey(q.t)));
      if(papers.size){
        const previews=await Promise.all([...papers].map(data.sittingStems));
        for(const stems of previews)addStems(missing,stems);
        missing=missing.filter(q=>q.q==null);
        if(!missing.length)return;
      }
      const chapters=new Set(missing.map(q=>String(HazzardMCQ.studyChapter(q))));
      const previews=await Promise.all([...chapters].filter(ch=>/^(?:\d+|law|articles)$/.test(ch))
        .map(data.chapterStems));
      for(const stems of previews)addStems(missing,stems);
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
    // A grade from an earlier wording counts in Progress. The present choices are blank.
    const status=timed&&answer?.selected!=null?['done','Answered']:!HazzardMCQ.answered(q,answer)?saved?['bookmark','Saved']:['','Unanswered']:
      answer.checked?(answer.right??q.accepted.includes(answer.selected))?['done','Correct']:['missed','Missed']:['done','Answered'];
    const mark=element('span','directory-mark directory-'+(status[0]||'unanswered'));
    mark.title=status[1];
    if(status[0])mark.innerHTML=HazzardIcon(status[0]);
    mark.append(element('span','sr-only',status[1]));
    return mark;
  }
  function row(q,{href,open,answer,saved,note,grouped=false,timed=false,current=false,marked=false}={}){
    const li=element('li','question-list-entry'),control=element(href?'a':'button','directory-question');
    const stem=clean(HazzardMCQ.displayQuestion(q).q).replace(/\s*\|\s*/g,' ').replace(/[.,:;]*\.{2,}$/,'…'),script=HazzardMCQ.questionScript({q:stem});
    control.dir='ltr';control.lang=script.lang;control.dataset.questionId=q.id;
    if(href)control.href=href;else control.type='button';
    if(current)control.setAttribute('aria-current','step');
    if(open)control.onclick=open;
    const text=element('strong','directory-stem',stem||'Open question');
    text.dir=script.dir;text.lang=script.lang;
    HazzardChapterContent.isolateMixedText(text,{stem:true});
    // The dots at the end of the second line would take its first letter: COPD read "…OPD".
    if(text.dir==='rtl')for(const term of text.querySelectorAll('bdi[dir=ltr]')){
      if(!/[A-Za-z]/.test(term.textContent)||term.textContent.length>24)continue;
      const before=term.previousSibling,after=term.nextSibling,whole=element('span','whole-term');
      term.before(whole);whole.append(term);
      if(before?.nodeType===Node.TEXT_NODE&&before.data.endsWith('('))whole.prepend(before.splitText(before.length-1));
      if(after?.nodeType===Node.TEXT_NODE&&/^[),.?:;]/.test(after.data)){after.splitText(1);whole.append(after);}
    }
    const meta=element('span','directory-meta');
    // The source and status line stays in English even under a Hebrew stem.
    meta.dir='ltr';meta.lang='en';
    const label=q.kind==='past'&&grouped&&q.examNumber?'Q'+q.examNumber:
      q.kind==='past'?sittingName(q.t)+(q.examNumber?' · Q'+q.examNumber:''):
      // The checked reference can name the answer. It belongs to the explanation.
      HazzardMCQ.sourceLabel({...q,sourceChecked:null});
    const source=element('span','directory-source',label);source.dir='ltr';source.title=label;meta.append(source);
    const marks=element('span','directory-marks');
    if(marked){
      const flag=element('span','directory-flag');flag.title='Marked';flag.innerHTML=HazzardIcon('flag');
      flag.append(element('span','sr-only','Marked'));marks.append(flag);
    }
    marks.append(statusMark(q,{answer,saved,timed}));meta.append(marks);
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
    const pending=document.createDocumentFragment();
    pending.append(...groups.map(([key,items],index)=>{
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
          if(!group.isConnected&&group.parentNode!==pending)return;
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
    const turn=host._groupTurn=Symbol();
    return Promise.all(initial.map(load=>load())).then(()=>{
      if(host._groupTurn===turn&&host.isConnected)host.replaceChildren(pending);
    });
  }
  // Exactly one view. Old history entries may still carry several booleans.
  const modes=[['all','All'],['unanswered','Not answered'],['weak','Weak']];
  function viewMode(value){
    if(value.mode==='wrong'||value.wrong||value.weak)return 'weak';
    if(modes.some(([key])=>key===value.mode))return value.mode;
    return value.unansweredOnly?'unanswered':'all';
  }
  function modeControl(state,onChange,full){
    const group=element('div','choice-chips question-modes');
    group.setAttribute('role','group');group.setAttribute('aria-label','Show questions');
    for(const [key,label] of modes){
      const b=element('button','',label);b.type='button';b.dataset.mode=key;
      if(key==='unanswered')b.dataset.filterUnanswered='';
      if(key==='weak')b.dataset.filterList=key;
      b.onclick=()=>{
        if(state.mode===key)return;
        state.mode=key;paint();onChange();
      };
      group.append(b);
    }

    function paint(){for(const b of group.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.mode===state.mode));}
    paint();return group;
  }
  function filterState(params,prior={},defaults={}){
    const input=params.get('kind')||params.get('source')||prior.kind||defaults.kind||'all';
    const legacyTopic=params.get('topic')??prior.topic;
    const track=params.get('track')||prior.track||'Subspec';
    return {
      track:tracks.some(([key])=>key===track)?track:'all',
      kind:HazzardControls.kinds.some(([key])=>key===input)?input:'all',
      // A full filter address is self-contained, including one made before the picture switch.
      picture:params.has('picture')?params.get('picture')==='1':!params.has('topics')&&!legacyTopic&&!!prior.picture,
      topics:params.has('topics')?params.get('topics').split(',').filter(Boolean):
        legacyTopic&&legacyTopic!=='all'?[legacyTopic]:prior.topics||defaults.topics||[],
      sitting:params.get('examSitting')??params.get('year')??prior.sitting??prior.year??'',
      term:params.get('term')??prior.term??'',
      saved:params.get('onlySaved')==='1'||!!prior.saved||prior.mode==='saved',
      mode:viewMode({wrong:params.get('lastWrong')==='1',unansweredOnly:params.get('unanswered')==='1',weak:params.get('onlyWeak')==='1'})
    };
  }
  // Weak: every question last answered wrong, by its topic's share of the subspecialty exam (HazzardStats.weakSpots).
  async function weakSpots(rows,state,members,answers,topicPool){
    await HazzardLoadScript('js/stats.js');
    // Apply chapter membership once. A review section may include cases
    // that are deliberately absent from the general chapter list.
    const selectedRows=selected(rows,{...state,mode:'all'},members,topicPool,answers);
    return HazzardStats.weakSpots(new Set(selectedRows.map(q=>HazzardMCQ.currentId(q.id))));
  }
  function topicRows(pool,topics,members,includeSaved=false){
    if(!topics?.length)return includeSaved?pool:pool.filter(q=>!HazzardMCQ.reviewOnly(q));
    if(topics.includes(NO_TOPICS))return [];
    const scopes=topics.map(id=>id.startsWith('ch:')?members?.get(id.slice(3)):Number(id));
    return pool.filter(q=>scopes.some(scope=>typeof scope==='number'?!HazzardMCQ.reviewOnly(q)&&HazzardMCQ.membership(q).includes(scope):scope?.has(q.id)));
  }
  function selected(rows,{kind='all',term='',track='all',sitting='',topics=[],mode,picture,saved},chapterMembers,showPool,answers,weak){
    function select(word){
      let pool=matches(rows,kind,word);
      if(picture)pool=pool.filter(q=>q.stemImageCount>0);
      if(saved)pool=HazzardMCQ.savedQuestions(pool);
      if(mode==='weak')pool=pool.filter(q=>weak?.has(HazzardMCQ.currentId(q.id))).sort((a,b)=>weak.get(HazzardMCQ.currentId(a.id))-weak.get(HazzardMCQ.currentId(b.id)));
      if(track!=='all')pool=pool.filter(q=>q.kind!=='past'||trackOf(q)===track);
      if(sitting)pool=pool.filter(q=>q.kind!=='past'||(/^\d{4}$/.test(sitting)?q.t.startsWith(sitting+'-'):q.t.replace(/-Basic$/,'-Subspec')===sitting));
      pool=HazzardMCQ.pick('menu',{rows:pool,unansweredOnly:mode==='unanswered',answers});
      return pool;
    }
    const direct=select(term);
    const result=topicRows(direct,topics,chapterMembers,saved);
    if(!result.length&&term){
      const layout=HazzardSearchTerms.otherLayout(term);
      if(layout){
        const pool=select(layout),retry=topicRows(pool,topics,chapterMembers,saved);
        if(retry.length){showPool?.(pool,layout);return retry;}
      }
    }
    showPool?.(direct,'');
    return result;
  }
  // The one topic membership for the directory, chapter Questions and timed tests. Questions filed to a
  // Harrison chapter also sit under their topic tags, the names Weak spots ranks (data/mcq/topics.json),
  // so every question in the pool belongs to at least one topic. A tag whose questions are all retired is no topic.
  const harrisonFiled=q=>/^ima-harrison-/.test(String(q.chapter));
  function chapterMembership(context){
    const map=HazzardMCQ.chapterMembership(context.catalog,context.evidence,
      context.collections.israeliLawEthics?.ids,context.collections.suppliedArticles?.ids);
    for(const q of context.catalog){
      if(!harrisonFiled(q)||q.retired||HazzardMCQ.retired(q.id))continue;
      if(q.source!=='harrison-rq'&&requiredHarrison.has(q.chapter)){
        if(!map.has(q.chapter))map.set(q.chapter,new Set());
        map.get(q.chapter).add(q.id);
      }
      // A section of the review book is an exact set. A text search for
      // Cardiovascular also finds cases from the other six sections.
      if(q.source==='harrison-rq'){
        // One review belongs to its primary Harrison chapter. Its study
        // collection and any further citations must not multiply the count.
        const chapterKey='rq-'+q.chapter;
        if(!map.has(chapterKey))map.set(chapterKey,Object.assign(new Set(),{reviewChapter:q.chapter,title:HazzardChapterLabel(q.chapter)}));
        map.get(chapterKey).add(q.id);
        const section=q.t.split(' · ')[1];
        for(const name of ['All questions',section].filter(Boolean)){
          const key='review-'+name.toLowerCase().replace(/[^a-z]+/g,'-');
          if(!map.has(key))map.set(key,Object.assign(new Set(),{title:'Harrison review · '+name,section:name}));
          map.get(key).add(q.id);
        }
        // Only the reviewed assignment from the shared chapter map
        // belongs in a lesson. Source sections still contain every case.
        continue;
      }
      for(const tag of HazzardMCQ.membership(q)){
        const name=context.topics?.[tag];
        if(name==null)continue;
        const key='h'+tag;
        if(!map.has(key))map.set(key,Object.assign(new Set(),{title:'Harrison · '+HazzardMCQ.topicName(name).replace(/^Harrison · /,'')}));
        map.get(key).add(q.id);
      }
    }
    return map;
  }
  function reviewSections(members){
    return [...members||[]].filter(([key])=>key.startsWith('review-'))
      .sort(([,a],[,b])=>a.section.localeCompare(b.section));
  }
  // Use the directory's section membership and the same Start questions route.
  // Do not inherit a search, sitting or saved/weak filter from a previous visit.
  // First chapters of the five printed parts (8e, pp. 1, 107, 573, 1043, 1113).
  const parts=[
    [1,'I · Principles of Gerontology'],[7,'II · Principles of Geriatrics'],
    [39,'III · Geriatric Conditions'],[67,'IV · Principles of Palliative Medicine and Ethics'],
    [73,'V · Organ Systems and Diseases']
  ];
  // The assignment is a chapter, independent of the broader Harrison topic tags.
  const requiredHarrison=new Set([...HazzardChapterLabel.requiredHarrison].map(n=>'ima-harrison-22e-ch'+n));
  function topicOptions(toc,members){
    const row=(key,name,number='')=>({id:'ch:'+key,name,number});
    const book=parts.map(([,name])=>({name:'Hazzard '+name,rows:[]}));
    const outside=[],titles=new Map();
    for(const {chapter,title} of toc){
      const item=row(chapter,title,chapter);
      titles.set(HazzardSearchTerms.normalize(title),members.get(chapter));
      if(HazzardElectiveChapters.has(chapter))outside.push(item);
      else book[parts.findLastIndex(([start])=>Number(chapter)>=start)].rows.push(item);
    }
    const required=[...requiredHarrison].map(key=>{
      const {name,number}=HazzardChapterLabel.harrison(key);
      return row(key,name,number);
    });
    const other=[];
    for(const [key,ids] of members){
      if(!/^h\d+$/.test(key))continue;
      const name=ids.title.replace(/^Harrison · /,''),chapter=titles.get(HazzardSearchTerms.normalize(name));
      // Keep the old membership for a saved filter even when its row is redundant.
      if(chapter&&[...ids].every(id=>chapter.has(id)))continue;
      other.push(row(key,name));
    }
    const reviews=reviewSections(members).filter(([,ids])=>ids.section!=='All questions');
    return [
      {name:'Law and articles',rows:[row('law','Israeli law'),row('articles','Required articles')]},
      ...book,
      {name:'Harrison · Required for everyone',rows:required},
      {name:'Harrison · Basic track',rows:other.sort((a,b)=>a.name.localeCompare(b.name))},
      {name:'Harrison review',all:'ch:review-all-questions',rows:reviews.map(([key,ids])=>row(key,ids.section))},
      {name:'Not in the 2026 syllabus',rows:outside}
    ];
  }
  function topicPicker(topics,state,onChange,members){
    const button=(name,cls='')=>{
      const b=element('button',cls,name);b.type='button';return b;
    };
    const picker=element('div','directory-topics'),trigger=button('Topics','directory-topic-line');
    trigger.setAttribute('aria-haspopup','dialog');
    const selection=element('span','directory-topic-selection');
    trigger.append(selection);
    const sheet=HazzardControls.sheet('Topics','directory-topic-sheet');
    sheet.dataset.expanded=true;
    const header=element('div','directory-topic-header'),find=element('input','directory-search');
    find.type='search';find.placeholder='Chapter or topic';HazzardControls.field(find);
    find.setAttribute('aria-label','Find a chapter or topic');
    const actions=element('div','directory-topic-actions'),count=element('span');
    count.setAttribute('role','status');
    const all=button('All'),none=button('None'),done=button('Done');
    all.dataset.all='';actions.append(count,all,none,done);
    const list=element('div','directory-topic-list sheet-list'),chosen=element('div','topic-chosen');
    const empty=element('p','directory-topic-empty','No matching topics.');
    const close=sheet.querySelector('.sheet-close');
    close.autofocus=true;close.before(find);
    header.append(actions);list.append(chosen);
    const byId=new Map();
    function check(parent,name){
      const input=element('input');input.type='checkbox';input.setAttribute('aria-label',name);
      const mark=element('span','sheet-check');mark.innerHTML=HazzardIcon('check');
      parent.append(input,mark);return input;
    }
    const groups=topics.map(({name,rows,all})=>{
      const section=element('div','topic-group'),head=element('div','topic-head'),tick=element('label');
      const box=check(tick,name),fold=button(name,'topic-fold'),total=element('small'),body=element('div');
      fold.append(total);head.append(tick,fold);section.append(head,body);list.append(section);
      const ids=rows.map(row=>row.id),union=new Set();
      const choices=rows.map(({id,name,number})=>{
        const label=element('label','topic-row'),total=element('small');
        const title=number?(id.startsWith('ch:ima-')?'Harrison ch. ':'Ch. ')+number+' · '+name:name;
        const input=check(label,title);input.value=id;
        if(number)label.append(element('span','topic-number',number));
        label.append(element('bdi','',name),total);body.append(label);
        const scope=members.get(id.slice(3))||new Set();
        for(const key of scope)union.add(key);
        input.onchange=()=>toggle([id],input.checked);
        const search=HazzardSearchTerms.normalize(title);
        const choice={id,title,number,search,label,input,total,scope};
        byId.set(id,choice);return choice;
      });
      const group={name,section,box,fold,body,total,choices,ids,union,all,open:false};
      box.onchange=()=>toggle(ids,box.checked);
      fold.onclick=()=>{
        group.open=body.hidden;
        expand(group,group.open);
        if(group.open)list.scrollTop+=head.getBoundingClientRect().top-list.getBoundingClientRect().top;
      };
      return group;
    });
    function expand(group,open){
      group.body.hidden=!open;group.fold.setAttribute('aria-expanded',String(open));
    }
    // Stored whole-book review links stay compact. Expand only when editing a section.
    function selectedIds(){
      const ids=new Set(state.topics);ids.delete(NO_TOPICS);
      for(const group of groups)if(group.all&&ids.delete(group.all))for(const id of group.ids)ids.add(id);
      return ids;
    }
    function toggle(keys,add){
      const ids=selectedIds();
      for(const key of keys){
        if(add||!state.topics.length)ids.add(key);
        else ids.delete(key);
      }
      for(const group of groups)if(group.all&&group.ids.length&&group.ids.every(id=>ids.has(id))){
        for(const id of group.ids)ids.delete(id);
        ids.add(group.all);
      }
      state.topics=ids.size?[...ids]:[NO_TOPICS];
      refresh();onChange();
    }
    let pool,weakScope;
    function showPool(rows,preview){
      pool=rows;weakScope=preview;
      if(sheet.open)showCounts();
    }
    function showCounts(){
      if(!pool)return;
      const available=new Set(pool.map(q=>q.id));
      const size=scope=>weakScope?weakScope(scope).length:[...scope].filter(id=>available.has(id)).length;
      for(const group of groups){
        group.total.textContent=size(group.union);
        for(const row of group.choices){
          row.count=size(row.scope);row.total.textContent=row.count;
        }
      }
      const n=topicRows(pool,state.topics,members,state.saved).length;
      count.dataset.selection=questionCount(n)+' chosen';
      findTopics();
    }
    function refresh(opening=false){
      const implicit=!state.topics.length,ids=selectedIds(),remaining=new Set(ids);
      const only=state.topics.length===1&&state.topics[0];
      const title=id=>byId.get(id)?.title||members.get(id.slice(3))?.title||'Topic '+id;
      selection.textContent=implicit?'All topics':!ids.size?'No topics':
        only?(/^ch:\d+$/.test(only)?'Ch. '+only.slice(3):title(only)):ids.size+' topics';
      chosen.replaceChildren();
      function remove(name,keys){
        const b=button(name+' ×');b.setAttribute('aria-label','Remove '+name);
        b.onclick=()=>toggle(keys,false);chosen.append(b);
      }
      for(const group of groups){
        const n=group.ids.filter(id=>ids.has(id)).length;
        const implicitMember=implicit&&(!group.all||state.saved);
        group.box.checked=implicitMember||n===group.ids.length;
        group.box.indeterminate=n>0&&n<group.ids.length;
        for(const row of group.choices)row.input.checked=implicitMember||ids.has(row.id);
        if(opening)group.open=n>0;
        if(n&&n===group.ids.length){
          remove(group.name,group.ids);
          for(const id of group.ids)remaining.delete(id);
        }
      }
      for(const id of remaining)remove(title(id),[id]);
    }
    function findTopics(){
      let hits=filterTopics(find.value);
      const layout=hits?'':HazzardSearchTerms.otherLayout(find.value);
      if(layout)hits=filterTopics(layout);
      count.textContent=layout&&hits?HazzardSearchTerms.countFor(hits+(hits===1?' topic':' topics'),layout):count.dataset.selection;
      empty.hidden=hits>0;
    }
    function filterTopics(word){
      const words=HazzardSearchTerms.prepare(word).words;
      let hits=0;
      for(const group of groups){
        const heading=HazzardSearchTerms.normalize(group.name);
        let visible=0;
        for(const row of group.choices){
          row.label.hidden=!row.count||!words.every(word=>/^\d+$/.test(word)?row.number===word:
            row.search.includes(word)||heading.includes(word));
          if(!row.label.hidden)visible++;
        }
        group.section.hidden=!visible;
        expand(group,words.length?!!visible:group.open);
        hits+=visible;
      }
      return hits;
    }
    find.oninput=()=>{findTopics();list.scrollTop=0;};
    all.onclick=()=>{state.topics=[];refresh();onChange();};
    none.onclick=()=>{state.topics=[NO_TOPICS];refresh();onChange();};
    done.onclick=()=>sheet.close();
    trigger.onclick=()=>{
      find.value='';refresh(true);showCounts();HazzardControls.show(sheet);list.scrollTop=0;
    };
    list.append(empty);sheet.append(header,list);picker.append(trigger,sheet);
    refresh();
    // The closed filter names the one chapter chosen, or how many.
    const label=()=>state.topics.length===1&&byId.get(state.topics[0])?.title.replace(/^Ch\. \S+ · /,'')||selection.textContent;
    return {picker,refresh,showPool,label};
  }
  function controls(rows,state,{topics=[],members,onChange,search=false,sittings=false,lists=false}){
    const form=element('div','question-filters');
    const topicList=topics.length?topicPicker(topics,state,onChange,members):null;
    const past=sittings&&rows.some(q=>q.kind==='past');
    const examTitle=past?element('h3','','Exam'):null;
    const narrowTitle=topicList||past?element('h3','','Narrow it down'):null;
    const narrow=narrowTitle?element('div','directory-narrow'):null;
    const exam=past?element('button','directory-topic-line directory-year-line','Exam year'):null;
    if(exam){exam.type='button';exam.setAttribute('aria-haspopup','dialog');}
    const track=past?HazzardControls.filterPair(tracks,'track','Exam track',state,onChange,
      key=>rows.some(q=>q.kind==='past'&&trackOf(q)===key)):null;
    const sources=HazzardControls.sourceToggle(rows,state,()=>{
      describe();
      topicList?.refresh();
      onChange();
    });
    const row=element('div','question-filter-row');
    row.setAttribute('role','group');row.setAttribute('aria-label','Question filters');
    row.append(sources);
    // All questions, or only the ones with a picture or the ones saved.
    function only(key,label){
      const host=element('div','choice-chips'),every=element('button','','All questions'),one=element('button','',label);
      every.type=one.type='button';
      const paint=()=>{one.setAttribute('aria-pressed',String(!!state[key]));every.setAttribute('aria-pressed',String(!state[key]));};
      const set=value=>{state[key]=value;paint();onChange();};
      every.onclick=()=>set(false);one.onclick=()=>set(!state[key]);
      paint();host.append(every,one);
      return {host,one};
    }
    const pictures=only('picture','Only with a picture'),kept=only('saved','Only saved');
    pictures.one.dataset.picture='';kept.one.dataset.filterList='saved';
    const sheet=HazzardControls.sheet('Filter','directory-filter-sheet');
    sheet.dataset.expanded=true;
    const filters=element('div','sheet-list directory-filter-body');
    const trigger=element('button','directory-filter-trigger');trigger.type='button';
    const detail=element('small');
    trigger.append(element('span','','Filter'),detail);
    const done=element('button','primary directory-filter-done','Show questions');done.type='button';done.onclick=()=>sheet.close();
    function describe(){
      const showPast=past&&state.kind!=='practice';
      if(exam)examTitle.hidden=track.hidden=exam.hidden=!showPast;
      if(narrow)narrowTitle.hidden=narrow.hidden=!topicList&&!showPast;
      const parts=[state.kind==='all'&&past?'Past exams and practice':state.kind==='past'?'Past exams':'Practice'];
      if(showPast)parts.push(state.track==='Basic'?'Basic':state.track==='Subspec'?'Subspecialty':'All exams');
      if(state.picture)parts.push('Pictures');
      if(state.saved)parts.push('Saved');
      if(state.topics.length&&topicList)parts.push(topicList.label());
      if(showPast&&state.sitting)parts.push(/^\d{4}$/.test(state.sitting)?state.sitting:sittingName(state.sitting));
      detail.textContent=parts.join(' · ');
      trigger.toggleAttribute('data-saved',!!state.saved);
    }
    trigger.onclick=()=>{describe();HazzardControls.show(sheet);};
    form.append(modeControl(state,onChange,true),trigger,sheet);
    filters.append(element('h3','','Questions from'),row);
    sheet.append(filters,done);describe();sheet.addEventListener('close',describe);
    if(past){
      const exams=[...new Set(rows.filter(q=>q.kind==='past').map(q=>q.t.replace(/-Basic$/,'-Subspec')))];
      exams.sort((a,b)=>HazzardEvidence.sittingDate(b)-HazzardEvidence.sittingDate(a));
      const years=[['','All years'],...[...new Set(exams.map(key=>key.slice(0,4)))].map(year=>[year,year]),...exams.map(sitting=>[sitting,sittingName(sitting)])];
      const selectedYear=element('span','directory-topic-selection');
      const paintYear=()=>selectedYear.textContent=years.find(([key])=>key===state.sitting)?.[1]||'All years';
      exam.append(selectedYear);paintYear();
      const yearSheet=HazzardControls.sheet('Exam year','directory-year-sheet');
      const yearRows=element('div','sheet-list');
      for(const [key,label] of years){
        const button=element('button','sheet-row',label);button.type='button';
        button.dataset.year=key;
        button.onclick=()=>{state.sitting=key;paintYear();yearSheet.close();onChange();};
        yearRows.append(button);
      }
      yearSheet.append(yearRows);form.append(yearSheet);
      exam.onclick=()=>{
        for(const button of yearRows.children)button.toggleAttribute('data-selected',button.dataset.year===state.sitting);
        HazzardControls.show(yearSheet);
      };
      filters.append(examTitle,track);
    }
    filters.append(element('h3','','Pictures'),pictures.host,element('h3','','Saved questions'),kept.host);
    if(narrow){
      if(topicList)narrow.append(topicList.picker);
      if(exam)narrow.append(exam);
      filters.append(narrowTitle,narrow);
    }
    const input=element('input','directory-search');
    if(search){
      input.type='search';input.placeholder='Search questions';
      input.setAttribute('aria-label','Search questions');input.value=state.term;
      input.oninput=()=>{state.term=input.value;onChange();};
      form.append(input);
    }
    return {form,input,showPool:(pool,preview)=>{topicList?.showPool(pool,preview);describe();},count:n=>{done.textContent='Show '+questionCount(n);}};
  }
  // One list of question rows, twenty at a time. The directory opens at the top and grows by its button.
  // A sheet passes the row it is on (around) and its scrolling box (scroller): the list opens on the rows
  // around that one and brings twenty more whenever the reader scrolls near either end.
  function list(host,questions,{renderRow,prepare,limit=PAGE,current=()=>true,around=-1,scroller}){
    const entries=element('ul','directory-list'),more=element('button','directory-more','Show more questions');
    const earlier=element('button','directory-more','Show earlier questions');
    more.type=earlier.type='button';more.hidden=earlier.hidden=true;
    host.replaceChildren(entries,more);
    let first=around<0?0:Math.max(0,Math.min(around-(limit>>1)+1,questions.length-limit)),count=first,busy=false;
    if(first)entries.before(earlier);
    const failed=new Set();
    async function add(size,before){
      if(busy)return false;
      const from=before?Math.max(0,first-size):count,batch=questions.slice(from,before?first:count+size);
      const button=before?earlier:more;
      busy=true;button.disabled=true;
      try{
        if(prepare)await prepare(batch);
        if(!entries.isConnected||!current())return false;
        const rows=batch.map(renderRow);
        if(before){
          // The row he was looking at stays where it is while earlier rows arrive above it.
          const held=entries.firstElementChild,top=held?.getBoundingClientRect().top;
          entries.prepend(...rows);first=from;
          const moved=held&&scroller?held.getBoundingClientRect().top-top:0;
          if(Math.abs(moved)>.5)scroller.scrollTop+=moved;
        }else{entries.append(...rows);count+=batch.length;}
        earlier.hidden=first<=0;more.hidden=count>=questions.length;
        button.textContent=before?'Show earlier questions':'Show more questions';
        failed.delete(button);
        return true;
      }catch{
        button.hidden=false;button.textContent='Try again';failed.add(button);
        return false;
      }finally{busy=false;button.disabled=false;}
    }
    function near(){
      if(busy||!entries.isConnected||!entries.childElementCount)return;
      const reach=3*entries.scrollHeight/entries.childElementCount;
      const side=first>0&&!failed.has(earlier)&&scroller.scrollTop<reach?earlier:
        count<questions.length&&!failed.has(more)&&scroller.scrollHeight-scroller.scrollTop-scroller.clientHeight<reach?more:null;
      if(side)add(PAGE,side===earlier).then(done=>{if(done)near();});
    }
    more.onclick=()=>add(PAGE);
    earlier.onclick=()=>add(PAGE,true);
    if(scroller)scroller.onscroll=near;
    return add(limit);
  }
  function restoreFilters(chapter,params,prior){
    const state=filterState(params,prior||{});
    if(chapter!=='bank'){state.topics=['ch:'+chapter];}
    return state;
  }
  function writeFilters(url,{kind,topics,sitting,term,track,mode,picture,saved}){
    for(const key of ['kind','topics','examSitting','term','topic','year','source','onlySaved','onlyWeak','lastWrong','picture'])url.searchParams.delete(key);
    if(picture)url.searchParams.set('picture','1');
    if(saved)url.searchParams.set('onlySaved','1');
    if(mode==='weak')url.searchParams.set('onlyWeak','1');
    url.searchParams.set('kind',kind);
    url.searchParams.set('track',track||'all');
    url.searchParams.set('topics',topics.join(','));
    url.searchParams.set('examSitting',sitting);
    url.searchParams.set('term',term);
    if(mode==='unanswered')url.searchParams.set('unanswered','1');else url.searchParams.delete('unanswered');
    return url;
  }
  function setURL(chapter,selection){
    const url=new URL(chapter==='bank'?'?chapter=bank':location.href,location.href);
    for(const key of ['browse','q','from','redoSet'])url.searchParams.delete(key);
    url.searchParams.set('startPractice','1');url.searchParams.set('set','1');
    writeFilters(url,selection);
    url.hash='';return url.href;
  }
  function mount(host, rows, {chapter, topics, members, answers, saved, signal, scroller=host, timed, lists=false}) {
    const routeKey='questions:'+chapter,url=new URL(location.href),params=url.searchParams;
    // The link sets the initial filters. Back and reload restore this visit, including
    // a source changed after opening the link and rows revealed by Show more.
    const entry=history.state?.hazzardTrail?.id;
    const visit=history.state?.hazzardDirectory||history.state?.hazzardSnapshot?.mcq?.directory;
    // A link to Saved questions or Weak spots opens the whole list with that one filter on.
    const listLink=lists&&!visit&&{'#saved':'onlySaved','#weak-spots':'onlyWeak'}[url.hash];
    const prior=listLink?{}:visit||{...HazzardScreenResume.get(routeKey),term:''};
    const selection=restoreFilters(chapter,visit?new URLSearchParams():listLink?new URLSearchParams(listLink+'=1'):params,prior);
    if(visit)selection.mode=viewMode(visit);

    let interacted=false;
    const page=element('div',scroller===host?'mcq-page practice-directory':'practice-directory'),results=element('div','directory-results');
    const status=element('p','directory-count');status.setAttribute('role','status');
    const wait=element('a','directory-wait');wait.hidden=true;
    const weakTopics=element('div','directory-weak');weakTopics.hidden=true;
    const tools=element('div','directory-tools'),start=element('a','directory-start','Start questions');
    tools.append(start);
    const filters=controls(rows,selection,{topics,members,search:true,sittings:true,lists,onChange:()=>{
      interacted=true;clearTimeout(searchTimer);remember();drawTurn++;
      start.hidden=wait.hidden=true;results.replaceChildren();
      searchTimer=setTimeout(draw,selection.term.trim()?120:0);
    }});
    HazzardControls.field(filters.input,()=>{if(searchTimer)draw()});
    filters.input.dataset.chapterQuestionSearch='';
    filters.input.hidden=!selection.term;
    page.append(filters.form);
    if(timed)page.append(timed.parentElement);
    page.append(weakTopics,status,wait,results,tools);
    status.classList.add('sr-only');
    host.replaceChildren(page);
    // Saved questions keep their sittings folded as before.
    const groups=HazzardScreenResume.get('saved-questions')?.groups||{};
    const rememberGroups=()=>HazzardScreenResume.set('saved-questions',{groups});
    function remember(){
      if(signal.aborted)return;
      // A directory can scroll without a tap, including mouse wheels and accessible scrolling.
      if(scroller===host&&scroller.scrollTop!==(prior.scroll||0))interacted=true;
      if(!interacted)return;
      const place={scroll:scroller.scrollTop,limit:results.querySelector('.directory-list')?.childElementCount||PAGE};
      // Restore the mode only on Back, never as the default for a new visit.
      // Search belongs to this visit (Back and reload), never to a new test or directory.
      const {mode,term,saved:onlySaved,...defaults}=selection;
      HazzardScreenResume.set(routeKey,mode==='all'&&!onlySaved?{...defaults,...place}:defaults);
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
    let drawTurn=0,searchTimer;
    async function draw(refreshPlace){
      clearTimeout(searchTimer);searchTimer=0;
      const ticket=++drawTurn;
      delete results._groupTurn;
      start.hidden=wait.hidden=true;
      status.textContent='Searching…';
      status.classList.remove('sr-only');status.hidden=false;
      let weak=null,topicPool;
      try{if(selection.term.trim())await prepareSearch(rows,selection.term);}
      catch{if(ticket===drawTurn&&!signal.aborted){status.textContent=HazzardHealth.trouble.searchQuestions;status.classList.remove('sr-only');}return;}
      try{
        // A miss in the separate review collection must still make its
        // section selectable when Weak is chosen before the chapter.
        if(selection.mode==='weak')weak=await weakSpots(rows,selection,members,answers,topics.length?
          pool=>{topicPool=HazzardMCQ.pick('menu',{rows:pool,lastWrong:true,answers});}:null);
      }
      catch{if(ticket===drawTurn&&!signal.aborted){status.hidden=false;status.textContent=HazzardHealth.trouble.weakLoad;}return;}
      if(ticket!==drawTurn||signal.aborted)return;
      // The topic rows lead Weak, ready before the questions so nothing below them jumps.
      const matches=selected(rows,selection,members,(pool,layout)=>{
        searchLayout=layout;
        filters.showPool?.(topicPool||pool);
      },answers,weak?.ids);
      const prepare=async batch=>{
        if(batch.some(q=>q.q==null)){
          addStems(batch,await startStems());
          await fullStems(batch);
        }
      };
      // Load the first visible stems alongside the concept cards. Only the
      // current render may show them, and list() owns the retry action.
      const topicList=chapter==='bank'&&weak?.rows.length>0;
      if(topicList){
        prepare(matches.slice(0,PAGE)).catch(()=>{});
        await HazzardMistakeCards.renderList(weakTopics,weak);
      }else weakTopics.replaceChildren();
      if(ticket!==drawTurn||signal.aborted)return;
      weakTopics.hidden=!topicList;
      status.hidden=false;
      status.classList.toggle('weak-empty',selection.mode==='weak'&&!matches.length);
      const {now,waiting}=HazzardMCQ.readingOrder().chapterSet(matches,chapter,selection,answers);
      shown=now;
      wait.hidden=!waiting.length;
      if(waiting.length){
        const link=new URL(setURL(chapter,selection));
        link.searchParams.set('waitingPast','1');
        wait.href=link.href;
        wait.replaceChildren(element('span','meta','Read today · '+waiting.length+(waiting.length===1?' past question':' past questions')+' tomorrow'),element('span','','Do now'));
      }
      window.HazzardDebug?.study?.matches(filters.input,matches.length);
      if(timed)timed.href=writeFilters(new URL('?chapter=mock&n=20',location.href),selection).href;
      count();
      results.classList.remove('question-sittings');
      if(!shown.length){
        start.removeAttribute('href');
        results.replaceChildren();return;
      }
      const limit=refreshPlace?.limit||(ticket===1&&Number.isInteger(prior.limit)?Math.max(PAGE,prior.limit):PAGE);
      const bySitting=selection.saved&&selection.mode==='all';
      const renderRow=q=>row(q,{href:questionURL(q),grouped:bySitting,
        answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved.questions[q.id]?.saved||selection.saved});
      if(bySitting)await renderGroups(results,shown,{state:groups,remember:rememberGroups,prepare,renderRow});
      else await list(results,shown,{limit,current:()=>ticket===drawTurn&&!signal.aborted,prepare,renderRow});
      if(refreshPlace&&ticket===drawTurn&&!signal.aborted)scroller.scrollTop=refreshPlace.scroll;
    }
    // The count line, Start questions and the row marks read the answers the set is built from (HazzardMCQ.pick); the view
    // calls refresh whenever it re-reads them (an answer saved in another window, a return to the page).
    let shown=null,searchLayout;
    function count(){
      const line=text=>selection.term.trim()?HazzardSearchTerms.resultLine(text):text;
      filters.count(shown.length);
      if(!shown.length&&!wait.hidden){status.hidden=true;return;}
      if(!shown.length){
        status.classList.remove('sr-only');
        status.textContent=line(selection.saved&&selection.mode==='all'&&!selection.term?'No saved questions. Tap Save on a question to keep it here.':
          selection.mode==='weak'&&!selection.term?'No open mistakes here.':HazzardMCQ.noMatches+' Change the filters or search again.');
        return;
      }
      status.classList.toggle('sr-only',!searchLayout);
      const number=n=>n.toLocaleString('en-GB');
      const countLabel=HazzardSearchTerms.countFor(questionCount(shown.length),searchLayout);
      start.href=setURL(chapter,selection);
      start.hidden=false;start.textContent=shown.length>200?'Start questions':'Start '+questionCount(shown.length);
      const fresh=selection.mode==='all'?HazzardMCQ.unanswered(shown,answers).length:0;
      status.textContent=line(selection.mode==='all'?countLabel+' · '+number(fresh)+' not answered yet':countLabel);
    }
    function refresh(){
      if(!shown||signal.aborted||status.textContent==='Searching…')return;
      if(chapter!=='bank'||selection.mode!=='all'||selection.saved){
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
      if(!link?.matches('.directory-start,.directory-question,.directory-wait')||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      event.preventDefault();remember();HazzardRouter.go(link.href,{state:{hazzardDirectoryBack:true}});
    };
    remember.ready=draw().then(()=>{
      if((visit||scroller===host)&&Number.isFinite(prior.scroll))requestAnimationFrame(()=>{if(!signal.aborted)scroller.scrollTop=prior.scroll;});
    });
    remember.refresh=refresh;
    window.addEventListener('hazzard-review-day',refresh,{signal});
    return remember;
  }
  // Questions & progress: one open panel, the full question list with its Weak view and its filters.
  async function studySections(host,model,signal){
    const m=HazzardMCQ,answers=new Map(Object.entries(model.s.answers.value||{})),bank=host.querySelector('#questions');
    const context=await HazzardStudyHome.reviewContext();
    if(signal.aborted)return;
    const candidates=ordered(context.catalog.filter(m.servable()));
    const members=chapterMembership(context);
    return mount(bank.querySelector('[data-bank]'),candidates,{
      chapter:'bank',topics:topicOptions(context.toc.chapters,members),
      members,answers,saved:m.readSaved(),signal,scroller:host,timed:bank.querySelector('[data-timed-test]'),lists:true
    }).ready;
  }
  return {ordered,matches,selected,weakSpots,mount,studySections,row,list,restoreFilters,filterState,writeFilters,chapterMembership,topicOptions,controls,renderGroups,addStems,fullStems,startStems,prepareSearch,chapterIds};
})();
