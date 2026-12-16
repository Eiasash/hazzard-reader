/* MCQs use only their own store. Existing notebook, drill and progress formats
   are unchanged. Content-derived IDs prevent answers moving to another item. */
window.HazzardMCQ = (() => {
  const isProseNode=(...args)=>HazzardChapterContent.isProseNode(...args);
  const isProseRange=(...args)=>HazzardChapterContent.isProseRange(...args);
  const proseWalker=(...args)=>HazzardChapterContent.proseWalker(...args);
  // The attempt keeps its existing device-local cross-out records.
  function crossouts(scope){
    const key='hazzard-attempt-crossouts-v1';
    let active,options={};
    function load(){
      active=scope();
      options=HazzardScreenResume.get(active,key)||{};
    }
    return {
      has(id,index){if(active!==scope())load();return !!options[id]?.[index];},
      toggle(id,index){
        active=scope();
        options=HazzardScreenResume.update(key,active,40,state=>({...state,[id]:{...state[id],[index]:!state[id]?.[index]}}));
        return options[id][index];
      },
      clear(){load();if(!Object.keys(options).length)return;try{options=HazzardScreenResume.update(key,active,40,()=>({}));}catch{}}
    };
  }
  const topicNames = new Map([
    ["Biology of Aging", "Biology of Aging and Longevity"],
    ["Demography", "Demography and Epidemiology"],
    ["CGA", "Comprehensive Geriatric Assessment"],
    ["Dementia", "Dementia Including Alzheimer Disease"],
    ["Depression", "Major Depression"],
    ["Sleep", "Sleep Disorders"],
    ["Pain", "Pain Management"],
    ["OA", "Osteoarthritis"],
    ["HTN", "Hypertension"],
    ["COPD", "Chronic Obstructive Pulmonary Disease"],
    ["Diabetes", "Diabetes Mellitus"],
    ["Thyroid", "Thyroid Diseases"],
    ["CKD", "Chronic Kidney Disease"],
    ["Palliative", "Palliative Care Across Care Settings"],
    ["Ethics", "Ethical Issues"],
    ["Elder Abuse", "Elder Mistreatment"],
    ["Community/LTC", "Community and Long-Term Care"],
    ["Rehab", "Rehabilitation"],
    ["Vision/Hearing", "Vision and Hearing"],
    ["Periop", "Perioperative Care: Evaluation and Management"],
    ["Parkinson's", "Parkinson Disease and Related Disorders"],
    ["Arrhythmia", "Cardiac Arrhythmias"],
    ["Prevention", "Prevention and Screening"],
    ["Syncope/Dizziness", "Syncope and Dizziness"],
    ["Sarcopenia", "Muscle Aging and Sarcopenia"],
    ["Behavioral Symptoms of Dementia", "Behavioral Symptoms of Dementia and Psychoactive Drug Therapy"],
    ["Immunology/Inflammation", "Immunology and Inflammation"],
    ["Hematologic Malignancies/Plasma Cell Disorders", "Hematologic Malignancies (Leukemia/Lymphoma) and Plasma Cell Disorders"],
    ["Rheumatoid/Autoimmune Disease", "Rheumatoid Arthritis and Other Autoimmune Diseases"],
    ["Back Pain/Spinal Stenosis", "Back Pain and Spinal Stenosis"],
    ["Hepatobiliary/Gastrointestinal", "Hepatobiliary and Gastrointestinal Disorders"]
  ]);
  const topicName = name => topicNames.get(name) || name;
  const KEY = 'hazzard-mcq-v1';
  let activeTrack='Subspec';
  function sessionURL(ids){
    const url=new URL(location.href);url.search='';url.hash='';
    url.searchParams.set('chapter','bank');url.searchParams.set('session',ids.map(currentId).join(','));
    return url.pathname+url.search;
  }
  // A practice set over these questions: the picker (pick 'set') draws it (unanswered, fresh order) when it opens.
  function setURL(ids,title=''){return sessionURL(ids)+'&set=1'+(title?'&setTitle='+encodeURIComponent(title):'');}
  // A question opened by tapping a row in a list (a chapter's Questions list, the Questions screen, Notebook, Saved
  // questions, search results) is not a set he started: header and phone Back return to that list. A started set
  // (Start questions, Today, Review, Weak spots, a topic row, a past paper, a timed test) carries one of these markers.
  const STARTED_SET=['startPractice','set','session','review','today','weakTopic','weakDrill','sitting','retry','saved','concept','concepts','quick','focus'];
  function openedFromList(href=location.href){
    const params=new URL(href,location.href).searchParams;
    return params.has('q')&&params.get('chapter')!=='mock'&&!STARTED_SET.some(key=>params.has(key));
  }
  function openPreview(url,host,trigger){
    const target=new URL(url,location.href);
    if(target.origin!==location.origin||!target.searchParams.get('chapter'))return false;
    HazzardRouter.go(target.href);return true;
  }
  const GENERATED_FLAGS_KEY='hazzard-generated-flags-v1';
  const drillTier=q=>q.source==='drill'||!!q.sourceChecked;
  const generated=q=>q.kind==='practice'&&!drillTier(q);
  const validGeneratedFlags=value=>Array.isArray(value)&&value.every(flag=>flag!==null&&typeof flag==='object'&&!Array.isArray(flag)&&typeof flag.id==='string'&&flag.id.length>0&&Number.isFinite(flag.at)&&flag.at>=0);
  function generatedFlags(){const entries=HazzardStorage.readProtected(GENERATED_FLAGS_KEY,()=>[]);if(!validGeneratedFlags(entries))throw Error('Generated-practice flags could not be read.');return entries;}
  const MIGRATION_KEY='hazzard-mcq-id-aliases-v53-r1';
  let aliases={},aliasesPromise;
  const currentId=id=>aliases[id]||id;
  function loadAliases(){return aliasesPromise ||= json('data/mcq/id-aliases.json').then(value=>{aliases=value;}).catch(error=>{aliasesPromise=null;throw error;});}
  function currentAnswers(source){
    const answers={};
    // Prefer the canonical record on a timestamp tie, including Undo tombstones.
    for(const [id,a] of Object.entries(source).sort(([a],[b])=>Number(!!aliases[b])-Number(!!aliases[a]))){
      const target=currentId(id);if(!answers[target]||a.at>=answers[target].at)answers[target]=a;
    }
    return answers;
  }
  function migrateValue(key,value){
    // Keep every historical record. Canonical copies allow old and new clients
    // to coexist; read-time resolution also covers papers without changing IDs.
    if(key===HazzardReview.KEY)return HazzardReview.canonical(value);
    return key===KEY?{...value,answers:{...value.answers,...currentAnswers(value.answers)}}:value;
  }
  async function migrateSaved(){
    await loadAliases();
    if(localStorage.getItem(MIGRATION_KEY)==='1'||HazzardStorage.blockedKeys().length)return;
    for(;;){
      const raw=localStorage.getItem(KEY);
      const next=raw===null?null:JSON.stringify(migrateValue(KEY,readStore(false)));
      await HazzardStorage.snapshot();
      if(HazzardStorage.snapshotsAvailable!==false&&HazzardStorage.status.snapshotError&&!/snapshots are unavailable|slow to start/i.test(HazzardStorage.status.snapshotError))throw Error(HazzardStorage.status.snapshotError);
      // Another open tab may save while the snapshot transaction is pending.
      if(localStorage.getItem(KEY)!==raw)continue;
      if(next!==raw)HazzardStorage.setItem(KEY,next);
      break;
    }
    HazzardStorage.setItem(MIGRATION_KEY,'1');
    await HazzardStorage.flush();
  }
  const FLAGS_KEY='hazzard-mcq-flags-v1',LAW_TOPICS=[30,31,32,33,34];
  const SAVED_KEY='hazzard-mcq-saved-v1';
  const emptySaved=()=>({version:1,questions:{},topics:{}});
  function validSaved(v){return record(v)&&v.version===1&&['questions','topics'].every(kind=>record(v[kind])&&Object.entries(v[kind]).every(([id,r])=>(kind==='questions'?/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/:/^\d{1,3}$/).test(id)&&record(r)&&typeof r.saved==='boolean'&&Number.isFinite(r.at)&&r.at>=0));}
  function mergeSaved(a,b){
    const out=emptySaved();
    for(const kind of ['questions','topics'])for(const source of [b,a])for(const[id,r]of Object.entries(source[kind])){
      const key=kind==='questions'?currentId(id):id,old=out[kind][key];
      // Deletion wins a tie, including aliases of the same question.
      if(!old||r.at>old.at||r.at===old.at&&!r.saved)out[kind][key]={...r};
    }
    return out;
  }
  function readSaved(){return mergeSaved(emptySaved(),HazzardStorage.readProtected(SAVED_KEY,emptySaved));}
  let revisionUndo=null,revisionNotice='';
  function setSaved(kind,ids,saved,feedback=true){
    const value=readSaved(),at=Math.max(Date.now(),...ids.map(id=>(value[kind][id]?.at||0)+1));
    const previous=ids.map(id=>[id,kind==='questions'?isSaved(id,value.questions,HazzardReview.read().items):!!value[kind][id]?.saved]);
    for(const id of ids)value[kind][id]={saved,at};
    HazzardStorage.setItem(SAVED_KEY,JSON.stringify(value));
    revisionUndo={kind,previous,at};
    if(feedback)revisionMessage(saved?'Saved for revision.':'Removed from saved.');
    else{revisionNotice='';revisionUndo=null;}
  }
  function isSaved(id,saved,review){
    const flag=saved[id];
    return flag ? flag.saved : !!review[id]?.unsure;
  }
  // The collection and its practice action share saved or legacy Unsure questions that can still be served.
  function savedQuestions(items,includeHidden=false){
    const review=HazzardReview.read().items,saved=readSaved().questions,serve=servable(includeHidden);
    return items.filter(q=>isSaved(currentId(q.id),saved,review)&&serve(q));
  }
  // Questions saved on the study day (Israeli date), newest first: [{id,at}]. Saved and then unsaved drops out.
  function savedOn(day=HazzardReview.day()){
    return Object.entries(readSaved().questions).filter(([,r])=>r.saved&&HazzardReview.day(r.at)===day)
      .map(([id,r])=>({id,at:r.at})).sort((a,b)=>b.at-a.at);
  }
  function revisionButtons(q){
    const id=currentId(q.id),marked=isSaved(id,readSaved().questions,HazzardReview.read().items);
    return '<button type="button" data-revision="questions" data-review-later data-revision-ids="'+id+'" aria-pressed="'+marked+'">'+(marked?'Saved':'Save')+'</button>';
  }
  function mountQuestionTools(page){
    const mark=page.querySelector('[data-review-later]'),note=page.querySelector('[data-question-note-toggle]');
    const header=page.querySelector('.mcq-topic-label,.sim-tools');
    if(!header||(!mark&&!note))return;
    const group=document.createElement('span');group.className='mcq-question-tools action-bar';
    if(mark){mark.insertAdjacentHTML('afterbegin',HazzardIcon('bookmark'));group.append(mark);}
    if(note)group.append(note);
    header.append(group);
    const emptied=page.querySelector('.mcq-confidence');
    if(emptied&&!emptied.childElementCount)emptied.remove();
  }
  function mountQuestionControls(host){
    const page=host.querySelector('.mcq-page'),bar=page?.querySelector('.mcq-actions,.sim-actions');
    host.classList.toggle('question-run',!!bar&&!!page?.querySelector('.mcq-stem,.practice-result'));
    document.dispatchEvent(new Event('reader-question-navigation'));
    if(!bar)return;
    const stem=page.querySelector('.mcq-stem');
    if(stem&&!page.querySelector('h1')){stem.setAttribute('role','heading');stem.setAttribute('aria-level','1');}
    mountQuestionTools(page);
     const heading=page.querySelector('.mcq-topic-label,.sim-tools');
    if(heading){
      heading.after(...page.querySelectorAll('.mcq-revision-status'));
      const question=heading.closest('[data-bank-id]');
      if(question&&!page.querySelector('.review-session .review-progress')){
        const clock=page.querySelector('.paper-progress [data-mock-clock]');
        const counter=question.querySelector(':scope > .question-counter');
        const meter=question.querySelector(':scope > .question-position');
        const controls=[clock,meter,counter].filter(Boolean);
        // The list control alone shares the source line; a clock or meter keeps the row above.
        if(controls.length===1&&counter)heading.prepend(counter);
        else if(controls.length){
          const strip=document.createElement('div');strip.className='question-topline';
          strip.append(...controls);heading.before(strip);
          // A timed test keeps Pause and Submit on the time row: one row, and Submit far from Next.
          const paperTools=clock&&page.querySelector('.mock-paper-tools');
          if(paperTools){strip.append(...paperTools.children);paperTools.remove();}
          const submit=clock&&page.querySelector('button[data-mcq=end-paper]');if(submit)strip.append(submit);
        }
      }
    }
     if(bar.matches('.sim-actions'))page.querySelector('.mcq-options')?.after(bar);
  }
  const CURSORS_KEY='hazzard-question-cursors-v1';
  function readCursors(){
    try{return JSON.parse(localStorage.getItem(CURSORS_KEY))||{};}catch{return {};}
  }
  function writeCursor(key,value){
    try{
      const cursors=readCursors();
      if(JSON.stringify(cursors[key])!==JSON.stringify(value))HazzardStorage.setItem(CURSORS_KEY,JSON.stringify({...cursors,[key]:value}));
      return true;
    }catch{return false;}
  }
  function todaySession(entry=history.state?.todaySession,day=HazzardReview.day()){
    const saved=readCursors().today;
    return saved?.day===day?saved:entry?.day===day?entry:null;
  }
  function resetReviewBatch(session){
    return {scope:'today',day:session.day,ids:session.reviewIds??session.dueIds,position:0,answers:{}};
  }
  // A review can teach a Harrison chapter while belonging to a numbered Hazzard study set.
  const studyChapter=q=>q?.studyChapter??q?.chapter;
  // Only automatic study draws use this rule. An official slot stays eligible
  // even when the reader assigns it to an off-syllabus chapter.
  const inSyllabusMix=q=>q.kind!=='practice'||!window.HazzardElectiveChapters?.has(String(studyChapter(q)));
  function dailyReviewBatch(items,session=todaySession(null)){
    const pool=items.filter(inSyllabusMix);
    const batch=session?.run?resetReviewBatch(session):HazzardReview.todayBatch(pool,false,false);
    if(batch.extra)return {...batch,ids:[],position:0,extra:false};
    // A saved batch can predate a syllabus change. Keep its storage untouched.
    const live=new Set(pool.map(q=>q.id));
    return {...batch,ids:batch.ids.filter(id=>live.has(currentId(id)))};
  }
  function revisionMessage(message){
    revisionNotice=message;
    HazzardTransient.arm('.mcq-revision-status',()=>{
      revisionUndo=null;revisionNotice='';
      document.querySelectorAll('.mcq-revision-status').forEach(node=>node.remove());
    });
  }
  function revisionStatus(){return (revisionNotice?'<p class="meta mcq-revision-status" role="status">'+escape(revisionNotice)+(revisionUndo?' <button data-revision="undo">Undo</button>':'')+'</p>':'');}
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-revision]');if(!button||button.disabled)return;
    try{
      const kind=button.dataset.revision;
      if(kind==='undo'){
        if(!revisionUndo)return;
        const value=readSaved(),{kind,previous,at}=revisionUndo;
        if(previous.some(([id])=>value[kind][id]?.at!==at))throw Error('Saved items changed in another tab.');
        const now=Math.max(Date.now(),at+1);for(const[id,saved]of previous)value[kind][id]={saved,at:now};
        HazzardStorage.setItem(SAVED_KEY,JSON.stringify(value));revisionUndo=null;revisionMessage('Change undone.');
      }else{
        const ids=button.dataset.revisionIds.split(','),value=readSaved();
        setSaved(kind,ids,button.hasAttribute('data-revision-remove')?false:!ids.every(id=>kind==='questions'?isSaved(id,value.questions,HazzardReview.read().items):value[kind][id]?.saved),!(kind==='questions'&&button.closest('.mcq-page')?.querySelector('.mcq-options')));
      }
    }catch(error){revisionUndo=null;revisionMessage('Could not save revision changes. '+error.message);}
    const host=button.closest('.mcq-page')?.parentElement,kind=button.dataset.revision;
    dispatchEvent(new Event('hazzard-saved-change'));
    host?.querySelector('[data-revision="'+kind+'"]')?.focus({preventScroll:true});
  });

  const LOG_KEY='hazzard-mcq-log-v1',BAD_KEY='hazzard-mcq-bad-v1';
  const emptyLog=()=>({version:1,items:{}}),emptyBad=()=>({version:1,items:{}});
  const questionId=id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id);
  function validLog(v){return record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,entries])=>questionId(id)&&Array.isArray(entries)&&entries.every(e=>Array.isArray(e)&&e.length===6&&Number.isInteger(e[0])&&e[0]>=0&&['c','w','u'].includes(e[1])&&[0,1].includes(e[2])&&typeof e[3]==='string'&&e[3].length>0&&e[3].length<200&&['answer','unsure'].includes(e[4])&&typeof e[5]==='boolean'&&(e[4]!=='unsure'||e[1]==='u'&&e[2]===0)));}
  function mergeLog(a,b){
    const maps=new Map();
    for(const source of [b,a])for(const[id,entries]of Object.entries(source.items)){
      const key=currentId(id);if(!maps.has(key))maps.set(key,new Map());const events=maps.get(key);
      for(const e of entries){const old=events.get(e[3]);if(!old)events.set(e[3],[...e]);else{const winner=JSON.stringify(e.slice(0,5))<JSON.stringify(old.slice(0,5))?e:old;events.set(e[3],[...winner.slice(0,5),old[5]||e[5]]);}}
    }
    return {version:1,items:Object.fromEntries([...maps].sort(([a],[b])=>a.localeCompare(b)).map(([id,m])=>[id,[...m.values()].sort((a,b)=>a[0]-b[0]||a[3].localeCompare(b[3]))]))};
  }
  function validBad(v){return record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,r])=>questionId(id)&&record(r)&&typeof r.bad==='boolean'&&Number.isFinite(r.at)&&r.at>=0);}
  function mergeBad(a,b){const out=emptyBad();for(const source of [b,a])for(const[id,r]of Object.entries(source.items)){const key=currentId(id),old=out.items[key];if(!old||r.at>old.at||r.at===old.at&&!r.bad)out.items[key]={...r};}return out;}
  // Strict reads are deliberately separate from recovery-backed UI reads.
  function rawValue(key,valid,empty){
    if(key===KEY||key===LOG_KEY||key===HazzardReview.KEY)return HazzardStorage.readStudy(key,empty);
    const raw=localStorage.getItem(key);
    if(raw===null)return empty();
    const value=JSON.parse(raw);
    if(!valid(value))throw Error('Unavailable store: '+key);
    return value;
  }
  function readBad(){const value=HazzardStorage.readProtected(BAD_KEY,emptyBad);if(!validBad(value))throw Error('Unavailable store: '+BAD_KEY);return mergeBad(emptyBad(),value);}
  function badItems(){try{return readBad().items;}catch{return {};}}
  function bad(id){return !!badItems()[currentId(id)]?.bad;}
  function logAction(q,kind='answer',eventId=crypto.randomUUID(),at=Date.now()){
    if(kind==='answer'&&!eventId.includes(':'))eventId='outside:'+eventId;
    try{const before=currentAnswers(rawValue(KEY,validStore,()=>({version:1,answers:{}})).answers)[currentId(q.id)];return {id:currentId(q.id),entry:[Math.floor(at/60000),'u',kind==='answer'&&!(before?.checked===true&&Number.isInteger(before.selected))?1:0,eventId,kind,false]};}catch{return null;}
  }
  function appendLog(action){
    if(!action)return;
    if(HazzardStorage.blocked(LOG_KEY))throw Error('Attempt history is unreadable.');
    const value=rawValue(LOG_KEY,validLog,emptyLog),incoming=emptyLog();
    incoming.items[action.id]=[action.entry];
    HazzardStorage.setItem(LOG_KEY,JSON.stringify(mergeLog(value,incoming)));
  }
  function rollbackAnswer(previousValues,error){
    let restored=true;
    for(const [key,raw] of previousValues){
      try{
        if(raw===null)localStorage.removeItem(key);
        else localStorage.setItem(key,raw);
      }catch{restored=false;}
    }
    // Capture the finished rollback once, even if the next practice-place write also fails.
    HazzardStorage.snapshot();
    if(error!==undefined)HazzardHealth.error('answer save',error);
    const full=error===undefined||HazzardHealth.isQuota(error);
    if(!full)return restored?'Your answer was not saved. '+HazzardHealth.plain(error,'Something went wrong while saving.')+' Select your answer again.'
      :'The answer could not be fully restored. Check the saved question before retrying.';
    return restored?'Your answer was not saved. Free storage, then select your answer again.'
      :'The answer could not be fully restored. Free storage and check the saved question before retrying.';
  }
  function persistedAnswer(id,a){try{const actual=currentAnswers(readStore(false).answers)[currentId(id)];return actual?.at===a.at&&actual?.checked===a.checked&&actual?.selected===a.selected;}catch{return false;}}

  const SYSTEM_KEY='hazzard-mcq-israeli-system-v1';
  const VIEW_KEY='hazzard-mcq-view-v1';
  const membership=q=>[...new Set([q.topic,...(q.topics||[])])];
  const choicesOf=value=>Array.isArray(value)?value:value==='all'?[]:[value];
  const validChoices=(value,allowed)=>typeof value==='string'?(value==='all'||allowed(value)):Array.isArray(value)&&new Set(value).size===value.length&&value.every(v=>typeof v==='string'&&allowed(v));
  const validYears=value=>validChoices(value,v=>/^\d{4}$/.test(v));
  const validLevels=value=>validChoices(value,v=>['Basic','Subspec','unspecified'].includes(v));
  const matchesYear=(q,value)=>!choicesOf(value).length||choicesOf(value).includes(q.t.slice(0,4));
  const matchesLevel=(q,value)=>!choicesOf(value).length||choicesOf(value).some(v=>v==='unspecified'?!/-(Basic|Subspec)$/.test(q.t):q.t.endsWith('-'+v));
  const validTopics=value=>/^(all|\d{1,3})$/.test(value)&&!Array.isArray(value)||Array.isArray(value)&&new Set(value.map(String)).size===value.length&&value.every(v=>/^[0-9]{1,3}$/.test(v));
  const topicChoicesOf=value=>choicesOf(value).map(String);
  const newSeed=previous=>{let seed;do{seed=crypto.getRandomValues(new Uint32Array(1))[0];}while(seed===previous);return seed;};
  function validView(v){return record(v)&&v.version===1&&/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(v.id)&&['all','past','practice','drill','law','articles'].includes(v.filter)&&validYears(v.year)&&validLevels(v.level)&&validTopics(v.topic)&&['source','topic','shuffled'].includes(v.sort)&&(v.seed===undefined||Number.isInteger(v.seed)&&v.seed>=0&&v.seed<=0xffffffff)&&(v.sortChosen===undefined||typeof v.sortChosen==='boolean')&&typeof v.missedOnly==='boolean'&&typeof v.flagsView==='boolean'&&Number.isFinite(v.scroll)&&v.scroll>=0&&Number.isFinite(v.at)&&v.at>=0&&(v.missedIds==null||Array.isArray(v.missedIds)&&v.missedIds.every(id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)));}
  const mergeView=(a,b)=>a.at>=b.at?a:b;
  // Compare saved content, not freshness; key order is not a change either.
  function savedContent(value){
    return JSON.stringify(value,(key,item)=>key==='at'?undefined:
      record(item)?Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])):item);
  }
  // Presentation only: every answer and accepted index stays in source coordinates.
  // Items whose tested decision has no separate P005 source. Lin (2024), pp. 1505–1509,
  // covers presbycusis, hearing aids and conductive loss from complete cerumen impaction.
  const P005_IDS=new Set([
    'mcq-1bb58ede597bcaa0792a5057',
    'mcq-fb203b324e8a2bd294d852d4',
    'mcq-128e49cd60a18dd603a134ce',
    'mcq-25aee1b1318022a61b08a2b1',
    'mcq-93e64635664c322c2373bc71',
    'mcq-5f7d0f91fb93252ece4cd37e',
    'mcq-2104f7bc0e98089cbf014728',
    'mcq-1c41bd6a784295d55f4c2596',
    'mcq-f30028539307c40ad42d8153',
    'mcq-22f162fd1a7df7479fe1bdb8',
    'mcq-b4f4cd298cb9dc69bfec895a',
    'mcq-4326a9fd491a4053b9910ae4',
    'mcq-b06df8d06b254d4a88344a1c',
    'mcq-5c169d916a8bf5757e5e1b31',
    'mcq-1d7c2af18bedc9ae42315752',
    'mcq-401fbc2cfe7b6b0384e9cb1d',
    'mcq-bd3cafe99c31f9fec3a91125',
    'mcq-a2cc06f4ec7abef33d3db8ff',
    'mcq-5e86bb4c24a220acc42d4408',
    'mcq-7678d0f0cb11329add5661f2',
    'mcq-c6f67c258931f981b38f21d0',
    'mcq-8a7ecc48d7fc64d23fb99543',
    'mcq-6aec9f00166e07cc8581a9b1',
    'mcq-0f26d680a9e547202e974f06',
    'mcq-cffe10956485d34b0b9134a4',
  ]);
  const excluded=id=>P005_IDS.has(currentId(id));
  // Retired IDs also stay out of due and hidden-setting counts.
  const RETIRED_IDS=new Set(["mcq-011ced50ff0e95a7c2d36b7d", "mcq-018b194a17841693760716bc", "mcq-019bf231802c4f0babcf3e65", "mcq-02092e35bdf82a72a2b6c074", "mcq-032c73e95591673197a5007b", "mcq-035772140143b94b98a3cfcc", "mcq-0437c345ef32ff27314bb684", "mcq-044911d4e0837ea15be57ab6", "mcq-06686a5c7dc4ec3d4dc6d195", "mcq-06ca38fae66a4965da4e01c2", "mcq-06cb5b53833154f2aab66149", "mcq-073b9a7d0bcb3934f98309b1", "mcq-07d656d350160581b0bc7267", "mcq-07da7728ab49ee4436db6558", "mcq-07f49430eef5b1b8db3963c9", "mcq-08365612ee9cd565c6be52ce", "mcq-09875ce7a5b2918984b251b9", "mcq-099021fc47a1b34486d645da", "mcq-09ff26e2548551d17575e9ed", "mcq-0a7fe4cc1d911f141cb4b9a1", "mcq-0b6c7e93277203f52ba30f50", "mcq-0e187820c91518e1eaa80a7c", "mcq-0f5a41d1ea056cf046c126a8", "mcq-0ffda5fbb58a859d45f59ae2", "mcq-1091a39a2636fe2919d1d33c", "mcq-10aee667f25186e559ba92e0", "mcq-10bc20a4b3e62d564265ed59", "mcq-10e277586d2f7f61487d08fa", "mcq-114d84d5185ca57f4f24a638", "mcq-11cda3cf800da67d87b7ef1e", "mcq-11e41b3874eda173c1930b02", "mcq-122a35d89cbbec2b69ef832f", "mcq-12437577054c33cb761fb035", "mcq-12b9901d01a57dedbb869a4d", "mcq-130d97e08ddb84a7858b4c55", "mcq-132a584ddad9368452ee348c", "mcq-13514005c83572b10ee7cebf", "mcq-14e2e5ff163e497053d7130d", "mcq-151811777aa6d8fc1d73e022", "mcq-15e4b324e152d5041f2781f1", "mcq-167c54147a59377a5c44e00a", "mcq-175f3e5f8a2163155d81bea7", "mcq-18092a3abbfdda5f808f7057", "mcq-18e6cc1491ac1b1ca673da7c", "mcq-193057b77e1f7e15b1cea8b9", "mcq-19ad34bdc28aa3fc70e9218f", "mcq-1dd24ddb96fdffc26b98b47f", "mcq-1ecd3e443c6301b229e7ffe1", "mcq-1fdb2c938fb390b33dde674c", "mcq-20be0cad52ddc8e488192bbf", "mcq-2104f7bc0e98089cbf014728", "mcq-2393582b6c9f358e6953550a", "mcq-239f0c13003ce65b950cb76e", "mcq-240bed57e5189df3d1b894a7", "mcq-25681be46ac5407bac11f90b", "mcq-27c9522f7399889d7b6d97f2", "mcq-297fb7e6f60e37619a03938c", "mcq-2a0e19fa9b6faf6858428b34", "mcq-2a5da1aea3373871c9914e14", "mcq-2a927a2b28e1db554502dcbd", "mcq-2adaf9f02ab22b76cfbad1a5", "mcq-2af0fcece52979e03ebcf2eb", "mcq-2b057944259328001d2b7de2", "mcq-2c112419b704cf2ee7c61fc6", "mcq-2c2087b8c57fe33b61f9f600", "mcq-2c22c80a233016c4f24d036a", "mcq-2c327c2b9f89ad81edc2adb4", "mcq-2d2a3e491eda7c4fad54221d", "mcq-2deb2b89be8bf4225f4a13d5", "mcq-2ef31d2fbe6112c80bee5926", "mcq-2f35114412a857cf7d40011a", "mcq-308fd50fb061d108ca145814", "mcq-31865cb5766d4a185cce417f", "mcq-321439623b418bc450fb8b55", "mcq-32a85d652e7e14aed8c2b61b", "mcq-32ed31ac0c3e6e1a02ebb459", "mcq-335b993e94e42f98c779df5a", "mcq-33ddccb3cf8b212727819548", "mcq-34337a8c30021c8cfb10d7f7", "mcq-348f5fb8c70f82abee8cff60", "mcq-36dd0fe8fa53f056663ea22e", "mcq-37df62c461f1127ecd213677", "mcq-38291965ee27947e59371896", "mcq-386cff384983a5c144230345", "mcq-38bc0abf7bc576c5c5482c6c", "mcq-3986d2ed32cc52ce59192192", "mcq-39dfcd43e2048d61f5739915", "mcq-3a9307f8035b13b33778beee", "mcq-3aa4068599e84cb1fc02b213", "mcq-3afbf0f9b72106238069c283", "mcq-3b15b5492eb80edf35e167b2", "mcq-3b739e5674dffc8044abd0f4", "mcq-3c86544c1ed49aa9fd400e79", "mcq-3cb90368c2ed36db8f6675e3", "mcq-401b01ce02c31c9f05cba4ae", "mcq-401fbc2cfe7b6b0384e9cb1d", "mcq-414f1da9fcb637619f336184", "mcq-41b6cfbb5f00d9723f82dc0a", "mcq-4383c4d92923a12de298515f", "mcq-43b2e36dff5fcd64421969cf", "mcq-43cb5bf2bd92d208aafa06e4", "mcq-445940e74ca4e81988f72948", "mcq-475269ffe6e67d4223caa928", "mcq-479f02e240b1414537859b1f", "mcq-482ed7152689655c9f5342fb", "mcq-491e8548e27bbf805f604686", "mcq-49b603014f15895d0d5ff667", "mcq-49cc0543456718a3076c6045", "mcq-4a11b929d46bfd173edb176d", "mcq-4a2246800c0492bb636e98eb", "mcq-4a88c16b412c76ff13adfe0b", "mcq-4b12b2b09f6a219dc0a66d76", "mcq-4b355a2a4e2a3664bc72e956", "mcq-4e66af0e9444d0e72c85ff52", "mcq-4ea3356ba358de869a4a9a3c", "mcq-4eb7d8c6ec78250e52740308", "mcq-4ec2588aabe3af775206f353", "mcq-4f4625a874aa961cce3eafe8", "mcq-4f855501d207eed9edb1615a", "mcq-5038f5d00c6f713bc6547f79", "mcq-506d5c46e5c936bdbc1536d4", "mcq-50eca0edbdce850bb2db3648", "mcq-51ae2d7703d2b3dd3c17dcfb", "mcq-51f2e7d9aade11b1086767a5", "mcq-52b5b64f0fdb2a8b735c0dd8", "mcq-53d9297e0bb9b1b9ac69cfb1", "mcq-5493182e5108d5c7d6b8ad34", "mcq-54c1293e7e5217bf4a7ca1b3", "mcq-54c5288e90331e34de673c84", "mcq-54f06c54f90c2be98c6f2f52", "mcq-5507c165c4e52230feb53668", "mcq-5532092db0b792ed3225a956", "mcq-557672233ae9eb0d7b4fffe7", "mcq-5590fc958a0c9be33349042f", "mcq-559fadf053e3ec5f1cff73d2", "mcq-56e863b7db74859b149e6b11", "mcq-58981230a0a826b7c631be25", "mcq-59e2a89ea5d5f448dc76f609", "mcq-59f7f6afbb89778d1f176255", "mcq-5bf76969c173cbdb63873621", "mcq-5c660939cd8c8d553744b87d", "mcq-60946f1d43cfd45feb61a16f", "mcq-60e52c35d1bcd2882f47e4c3", "mcq-61f6d14821e221e06cfe200d", "mcq-62185f4e4e3506551c73d2aa", "mcq-6223746d91d20f2dfd086700", "mcq-62582f4cfcbb70a0a0c01001", "mcq-62ca800059668ecc4185efea", "mcq-6357ca8f5db90dedf357c7ce", "mcq-641418d8933e3ef9c97194ab", "mcq-652379db9f9efb1ec8394da7", "mcq-660fc34f37f3fe1432f26a67", "mcq-66c7b713ba79de02b490ed75", "mcq-66cfb59089803f7958244223", "mcq-66df9fb2064c7277ae4c8acf", "mcq-689864a7022e7275995b1be0", "mcq-6991295e06c55a5cae505317", "mcq-699b4273355c31992364f1f1", "mcq-6a381ae13101fa19dd227f7e", "mcq-6a6a4e7a9d925f14f7964fdb", "mcq-6b184485216b623f4fda65d2", "mcq-6b2752984a45fd5b6744c52e", "mcq-6d7c2dda73e45af20c4bd7df", "mcq-6e71cc845e6f544e27735f4c", "mcq-6ea563a01258c3c2c29b5946", "mcq-6ee2eef5c88ab3ac513515a8", "mcq-6f0ef15169c3f50675990dcc", "mcq-6f8b4823d7eda84189604783", "mcq-70b366b6090d5c1e6c3f2011", "mcq-7186c3eb065e4705a8c34eb7", "mcq-71bb164a189aee9e082ff72d", "mcq-721819d0264740374be69c37", "mcq-73167dd266bb2f6edca49727", "mcq-7332a8989ce2a0b737f3a7c3", "mcq-73c818a8f51f6833c741e77b", "mcq-73ea151d6280190926bd0fc8", "mcq-73fffd3e2eaa26797ed71a65", "mcq-74a0305090fcc330100088db", "mcq-7504e4a11164d6e489fa1db7", "mcq-7760fbbccfd8af6e44c74953", "mcq-784b3f264de92e09e28c9748", "mcq-78b26021e830fa359de80e66", "mcq-7a43b53f7420d79c79da89af", "mcq-7c25c0757476e6acc8be7d57", "mcq-7db87995a797f5e507720fae", "mcq-7e3a49a791f16036bd15de88", "mcq-7ef6d27a239827a6c387e04b", "mcq-7f43c3a4534f9c7a3a4dde05", "mcq-80336caa7072f6b06f3f05d4", "mcq-8044e5976524be641141c648", "mcq-816c3f695db455cc07f90814", "mcq-818d09d80455265cecac677b", "mcq-82667c40c368e653d8d7bde2", "mcq-82db3c8991b498bc15300d59", "mcq-84cd34ad1c807d0253b7c6b8", "mcq-85fc106feb538a0c7bf7475a", "mcq-87ded8958c78f614611129e7", "mcq-8935bc64881038952dbb8e30", "mcq-898befeca3d6842bac71fb5c", "mcq-8a2e0e6afcc4d6dfc3547d1b", "mcq-8b52ce59675a85ee8879d616", "mcq-8ba98206be744a9ddeed0c83", "mcq-8bea8ae54a779d9c3020bb7f", "mcq-8d25fea5556f4c89b2cf5562", "mcq-8f25fd8fa77ad9a6c5799dd6", "mcq-8f3d01f4ba2bf67b814c2d3b", "mcq-8fd8a599e579acbd411273b9", "mcq-90f12c9da219a8f407f8e65a", "mcq-91de2309a478f854812e5404", "mcq-93c05af150003f9fa72f29f6", "mcq-944abd8108b2538f4fb6df40", "mcq-963812e713694ce3d74a4909", "mcq-9747ff1cfe3ca7b95087190c", "mcq-97a974f43e5ad78c18eb2cba", "mcq-98876a3b055cc47652ba5bfb", "mcq-98df5d0ab5206ceb23dbbfd6", "mcq-995b608c3801b9d4ef2baa04", "mcq-9a2fa2ba637c9c957af57b07", "mcq-9ab7a193bf2d0761bf9a5daf", "mcq-9d67cdf76b53fd3cdab0fa74", "mcq-9ed22b7ade1cc183850a9d59", "mcq-9f3576cbe0819766129ac2e3", "mcq-9f8d7037088960a8ef814358", "mcq-a02648331e069b6697be74e6", "mcq-a0ae9bb312d9b88777147aa5", "mcq-a123634fe43e01ca9d3ed602", "mcq-a477e30992a8ebf79aab96e2", "mcq-a5e6caf253e655dda8018c77", "mcq-a5f53d14f45b96336a8550cf", "mcq-a6e532a4d75444d537d8df39", "mcq-a70b0f47b2d732cef02426c9", "mcq-a7166eeee0950320121fee29", "mcq-a7c71b4b566ac1e8a148bc5e", "mcq-a8bc673167d9ccbfb6e52d8d", "mcq-a93d9b13bbae2880c6d5dfc4", "mcq-a9ee28406aba3bbef8715ceb", "mcq-aa76722ef29e68d90a45b2aa", "mcq-aa85d76537bfaae105978c98", "mcq-ab85e9f80243ed93ba23123b", "mcq-ab9aefc361d477749238c07c", "mcq-abde25eef5f0f4c31580890d", "mcq-ac0abe0cf4c9f1f949a61754", "mcq-acfe85489bc3eecbcf57735b", "mcq-af2450a26aa2622ff6b15272", "mcq-b06df8d06b254d4a88344a1c", "mcq-b071358798ef4f1891b3016b", "mcq-b1165d1cc2f7176dcde22187", "mcq-b27616507048c7e73ac32658", "mcq-b4162fe068fdbf70334af071", "mcq-b420f541fcf8df03d6e05293", "mcq-b483ced0e13e178f995d0855", "mcq-b4f4cd298cb9dc69bfec895a", "mcq-b533cab709d5b240b183328b", "mcq-b6a8f648b84ed3af302d7710", "mcq-b76bc61b4b25bacd8156a4cf", "mcq-b76c93838a260bf35155ca1f", "mcq-b8019b64ea9eaac9f81df55b", "mcq-b83c554d92e49df6d52e90e7", "mcq-b877b108904a8f858b22a076", "mcq-b8bd57d8cb139c01fe578d58", "mcq-b9958855fd9b78d4dab401c2", "mcq-b9c95db0546d3c758bd5af5b", "mcq-b9cfe975945e567aec1a9319", "mcq-ba951c6c22718c4a4e9c547d", "mcq-baa689278d944175f77ff81b", "mcq-bc3e27a0c54ceae4aa84e83f", "mcq-bcf0caf27b996b2a7c29148b", "mcq-be04d5b59eb559879338920a", "mcq-bedd0dd0b4be5b1ae8b176b3", "mcq-c023cce698b39c14e66237ce", "mcq-c061c8e8014e798d0f36733c", "mcq-c204d57269eb58c03fc2a81d", "mcq-c227125340acb0a63b6771d1", "mcq-c2c8a32c3fc69de1efe77d40", "mcq-c331e42d6df57eb73915dde6", "mcq-c34569120a71dde31a3d8c16", "mcq-c3fc16cf4082598e4d39a1a6", "mcq-c41e554f100b61b777d09a6b", "mcq-c47c02c05a8b76293cab7a37", "mcq-c726a11761cf151c7d6514dd", "mcq-c896abd73d775364b49421ad", "mcq-c9a55a0eaac127062779916a", "mcq-c9c29e4281a96eb74229f113", "mcq-ca427d31f12efd5c058070ea", "mcq-cac62ce10f741134936725a9", "mcq-cb6654e5a0acd74f57b0b70e", "mcq-cc60194c383b30f3b2a91823", "mcq-ccc949a00db4026b27c7fc99", "mcq-cd6be951aac49e6e00a15063", "mcq-cdb91bcabd5930ffd3496d4e", "mcq-ceb8b3e359edc561601ffe05", "mcq-cfcb08dc21c429cd1042b522", "mcq-d143706f54594c174347793f", "mcq-d1e785ccbc79adf72719b4d3", "mcq-d2ab4d3f393cbd0dd2781acc", "mcq-d2b9b86173fdc4d523a214cb", "mcq-d2c4133cef12fdb043ab2fad", "mcq-d4f9a0dcdc4fcb88e86475eb", "mcq-d58384cc64a8ced5ef57dacc", "mcq-d6e00f1f32926461c71a1eb8", "mcq-d6e4989704d2ecdd8b9bcf09", "mcq-d7fe8e06fdf78a07366e903e", "mcq-d83b57579731130f5223d128", "mcq-d89bc066c119c6f7e9d0eee0", "mcq-d979aae832677997cb1ec3a5", "mcq-d9e9b335f768d1e86d09bef0", "mcq-da4dfe2f450f264127e265a2", "mcq-da7dd7ff30fbea799d5d4429", "mcq-db0c9a824f90f89b3788d4ac", "mcq-db45546407640bceabe83264", "mcq-db8921d674bb0822cdbd8899", "mcq-dbca0ec187cc977ffcb45a5e", "mcq-dbdd11fd5961536392a92cb1", "mcq-dc159d6b533cb3b7f545a983", "mcq-dc51c43934ea045a98434f71", "mcq-de9236913574dd00a0387f9f", "mcq-dff3932d57cdd2c37856a2fe", "mcq-e080e3ccc24df041d622a648", "mcq-e2100ebcbca4dd2867150799", "mcq-e28704da0559b5fd4ed7a042", "mcq-e320e2336fe1ba08a8874ccf", "mcq-e3f19e69e262a88b0d55fb6b", "mcq-e45cb6c6ee4d3af42c798a9e", "mcq-e4aa55656625577ab9c40267", "mcq-e74765c6da8535f2c44c9733", "mcq-e7ac8258c9ea03300adec483", "mcq-eab434c2b9b9875a4505ce21", "mcq-eb930fa58023870834e4de2a", "mcq-ec34ac7a3e56cf417d7d53f4", "mcq-ec3fb40e69e30185271499ad", "mcq-ec5c0a8705222336fc9d4d57", "mcq-eccfa1dabca20ade91efcb73", "mcq-ef4fba8f2902602352e0d03a", "mcq-ef5c16a8e7402b30cbe2749f", "mcq-ef85d0464735b7a8d81f6c21", "mcq-f0c69a890ab8404b71db0f31", "mcq-f0e487f2b65842ecf04ed41d", "mcq-f141dc7be3af3a5ca5127fcb", "mcq-f1b1fd6d4f3bb4bb9e82dde2", "mcq-f2ef0faf15b866f4af4989df", "mcq-f30028539307c40ad42d8153", "mcq-f456fa9711d13e958676e8c1", "mcq-f5c01784c8a6a219168f1236", "mcq-f64678686f8db7af0ce8e2b2", "mcq-f8083e85ca5f33b0106da4bc", "mcq-f9f713a941f2f2e330c614bc", "mcq-fa4e88bfd8f829f6acb3ede1", "mcq-fbaf9e3019b3dc8782080787", "mcq-fcb5e1ac7984d3d4b2e47a59", "mcq-fcceaa876c9a7e7df4d7b244", "pq-00aea479ff83d7db", "pq-015aff4c2dc44fc2", "pq-01658ca80712fffd", "pq-01d746e9c51b08bd", "pq-020fe42d58f4e552", "pq-023274ce477bb37c", "pq-025e92ec7c86e8fd", "pq-0260d183d181270b", "pq-029756d5d28c4a3d", "pq-0367ce65bb5e977d", "pq-0434b68b611d8bed", "pq-04dd30fdb0959626", "pq-073b8038b6e489d4", "pq-095f30bddfcf4747", "pq-0a2eb8fe0431df28", "pq-0a78f3b885bb9abb", "pq-0a8183fff5176014", "pq-0b8482434f9e8ee8", "pq-0bf47548a9d61359", "pq-0ddfe65e2139d6d9", "pq-0e363d9d637d0d73", "pq-0e85057bd64a3e4a", "pq-0ea1ddf6262fc240", "pq-0eaaf171091f062e", "pq-0f6c5e7761f3187b", "pq-0fbe0e9566817590", "pq-0fc3d53b7b5ac4e8", "pq-10783caecc499e29", "pq-10f4b273c1aef3ba", "pq-10fb8872a2354430", "pq-1263294a3d03c5b0", "pq-1276013d77760aaf", "pq-12a422d9fc75c2eb", "pq-12ac8238f841bc0e", "pq-13be5ebd0035640d", "pq-13d323dd78a914fb", "pq-15fd850c63d9b21d", "pq-160fd885b2bf55f7", "pq-16abb55cbfc1b78c", "pq-16c296c837b81981", "pq-16da486cb1061f8d", "pq-17103393cc183cb5", "pq-1795202ecca59735", "pq-17c2e237cbf8d0ea", "pq-18302f5677b3a456", "pq-1921265f81b348d8", "pq-1a9e5ce9e0ae7d1f", "pq-1afc4f8387448087", "pq-1c3bbee427802292", "pq-1c3ed0ce5fe629e7", "pq-1c9cb444cb49912d", "pq-1cb6c9861f283a5c", "pq-1e0c1c0b319a6516", "pq-20c5da5c21097a83", "pq-20f70a3a23b9ef77", "pq-20f948d141d83151", "pq-214c871610820c54", "pq-22cd8f5d122c11f1", "pq-232ff5d06f4884cf", "pq-23759d81c9f297a2", "pq-23abe77085e0962a", "pq-24374e4e493fc74a", "pq-24b914b5d9fb7446", "pq-25232d03a99d807d", "pq-256dba30fdc9ecc0", "pq-259fa0d8ebd78354", "pq-26d2ae2e3eca306f", "pq-26f0c342e4970a4c", "pq-277cc7e0963cf3fd", "pq-278ae9a8912a5d0f", "pq-2810a8f75cea6013", "pq-29eac0278c015e7c", "pq-2ae3fd9bd316f3fb", "pq-2c0e160b8dde839f", "pq-2cf30b4bccb10d75", "pq-2e80754f37cb49c0", "pq-2e82b3e678dc097b", "pq-2ebb630a957f99fe", "pq-2ed7398740eedfa4", "pq-3105a8865b405ab2", "pq-317c577b1f27f50f", "pq-320e9ea519d460fe", "pq-34bd6d47b30f441d", "pq-34f88f05f8b6af33", "pq-3501d76bbb507bb8", "pq-352584ca80ab806b", "pq-355eac2c1c471c7c", "pq-356938625a5577c4", "pq-357011f78c62db00", "pq-360aa2c895cb3cd1", "pq-36cee7f0e47e8bbe", "pq-379d7e97afbf0f23", "pq-393bd916dcbda0d1", "pq-39ddf733e1a035c1", "pq-3a5d33fb02707e99", "pq-3acebfdaa37fd702", "pq-3c20c9e010d196c2", "pq-3c345198b333d571", "pq-3c5afa0495200e5d", "pq-3cc1f70df7e3a883", "pq-3cd056d61afdfea6", "pq-3cf41e6f51ea2836", "pq-3db610befe62a36e", "pq-3e1e8e6ff9da3e51", "pq-3e6fc4860ab516c0", "pq-3ec258fbed90e79e", "pq-40295cbd2cb77ecd", "pq-4062fbb9566c6677", "pq-40a685a4d6896030", "pq-40b5902e59f43333", "pq-420a407718b105fd", "pq-423ce79bba194860", "pq-42b354bd7b8db1d3", "pq-4326188734595cf6", "pq-43ad8d9f2381850a", "pq-4463ff7e08e52a1e", "pq-46122ddcb02eaf15", "pq-472030703c2a853e", "pq-4782a892f22e2829", "pq-478725c0b6b806cd", "pq-4791b31ce09fe1a7", "pq-47b9dfbb1e51047e", "pq-47f66e574b13552e", "pq-48a1bdaf3a05cf88", "pq-496b0a9f0400e575", "pq-4a7fdf6df143dcb0", "pq-4c2fed9ae606bfcf", "pq-4d095876313c4e9a", "pq-4e322f57d7b2e475", "pq-4ee2d885c17515d5", "pq-5193c27fcc04939a", "pq-530eb839659200c2", "pq-53124c125a8e0fef", "pq-531dc2c3062cf1b4", "pq-5399982d5728e2a0", "pq-53a053f28744df75", "pq-54a88c585fc9be12", "pq-5555f6c0036b7f4d", "pq-560cd7d67ad3731c", "pq-5625cec438e85d94", "pq-5707e5eb6ae814d9", "pq-5716f075fe33dfc3", "pq-576504708fccee6b", "pq-58a6540dcbac2196", "pq-58c4692116ce35c3", "pq-5984a7e3b2d59236", "pq-5a472e278a2d53aa", "pq-5aa2db34b782a1c5", "pq-5aa64c69c0ba85e6", "pq-5b16d5d8cf743167", "pq-5b42e22eade2e040", "pq-5c9850fe728948d0", "pq-5e2da7ad1108bd73", "pq-5f135448f850acdb", "pq-605fdcc273b8c00e", "pq-611033b70f332786", "pq-616752c5954c9cbd", "pq-62b7a2227f005420", "pq-62f1720429bc84ed", "pq-6363ce22abe8c10b", "pq-641682e5d75f1889", "pq-64bbb64fddb70eea", "pq-64cdad91baf1a903", "pq-662a44f3a7ac4048", "pq-672a915daa5a2ea3", "pq-680ab59529b1da6f", "pq-68d993b80375f476", "pq-69531efac5e60d99", "pq-6a7a5ff225dc25a6", "pq-6b8941670bc6bac9", "pq-6be0ee61fa14cc3d", "pq-6d87309e315427a1", "pq-6d896f35b8107dbc", "pq-6e09bbe608174564", "pq-6e18d13a28202257", "pq-6ee23438f1939620", "pq-708e829c52eff2c7", "pq-70c87d5f08d94937", "pq-726c58736e1cfb67", "pq-741d8f0ac683d2e4", "pq-743ba41e21bb6740", "pq-74e6dba929bf526c", "pq-75c6f230d060f083", "pq-762af026d6b2ae53", "pq-762d1b3c948a21e9", "pq-776e9ee90faf90fc", "pq-783de901a716c43a", "pq-78b1217674b78fa7", "pq-78f3ade8bac56e71", "pq-7a0ccf7e5206bc65", "pq-7a19ad510399aa1b", "pq-7a57ddb7095bc9b7", "pq-7af9a133cd7046c4", "pq-7afb7d2694df0184", "pq-7b0881150473f01c", "pq-7b5c1dd727e2beae", "pq-7c2eb521d093e3d3", "pq-7c9dcca46226c581", "pq-7cf941b5ebfd6e12", "pq-7dd847e928e2a59a", "pq-7decd9f9b1c62ea5", "pq-7e17585c46b8da52", "pq-7ec5cdbd619152ce", "pq-7f362cf2ca40c24b", "pq-7f5fa0f7f2e55dcd", "pq-80a22384da19805b", "pq-80b260ace1e76e0c", "pq-80fbbe94c43eeb4b", "pq-8254cf109932bf7f", "pq-842f6fddd99e4172", "pq-854b9bc791803050", "pq-8570f38a18e4acae", "pq-87dc9709a94788f5", "pq-881784c4a2f7bb48", "pq-8864384d84cfbd98", "pq-88a6ad4a32fe0fd4", "pq-89626256c797d954", "pq-89fe35fec04be7a1", "pq-8a1d68eb5ce20521", "pq-8a2a34de7e46413a", "pq-8a372f3362458c30", "pq-8c6f330225102105", "pq-8cbd4c6c43c5e71e", "pq-8e481601801fbe5f", "pq-8ea7353e77664c49", "pq-8ec7d0de4ccd2d14", "pq-8ee11f3ca8ca7c8e", "pq-8f46419cb14b3ffb", "pq-8f9c98db10bf974f", "pq-8fca5ae40d0b0392", "pq-9082008ad777fbbc", "pq-90dee3cbdaeea721", "pq-91138cd9af3706f9", "pq-91605f2ac1cc1b06", "pq-92f17de0db2c56bb", "pq-94b5fe63ba7f415d", "pq-96ef8f71b243e31f", "pq-974d09f97f09834b", "pq-981760f046990ab9", "pq-98ef48bb0aa375b1", "pq-98f604800333a96f", "pq-9900dbb83f1ece94", "pq-9a00936f0834d888", "pq-9a15257f24c8de0c", "pq-9aa8b3914702de24", "pq-9b4ad1aed42af0c8", "pq-9c7607f735300629", "pq-9eeb6ffc1f997f5c", "pq-9ef419379c20e25f", "pq-9f272a9b0ce88f80", "pq-9fb84e4b7fce81ab", "pq-a015886c6644b967", "pq-a02fc2bd015342ad", "pq-a0edb1b9425eeaf6", "pq-a0ef84f5d2c7864e", "pq-a1452f0371318654", "pq-a2a2a436fa4dd0cd", "pq-a2fd2efdd72d7758", "pq-a4926a34c50baa48", "pq-a5793c80e4aa68d4", "pq-a6c959b075e9bb7b", "pq-a6d2dc57eb63485a", "pq-a6deb8fbc4ef8f52", "pq-a6f05ff4d91ec9c7", "pq-a7bcd811b7421c3b", "pq-a8444ab94f203c08", "pq-a908caa4a028f7f9", "pq-a911f42d168b5d44", "pq-a9420db5202e2e4b", "pq-a9477a327a7a7240", "pq-aae39a4dd6d9020c", "pq-ac1a187e26fca0c0", "pq-ac3fcd1056edf2a1", "pq-ac96f3fa3ccfeafd", "pq-acbe67fb04dba67d", "pq-accba1b950036fff", "pq-acea4163b856d397", "pq-ae821b7a55192bb9", "pq-af009b5f206fc553", "pq-b0babdacbee96f74", "pq-b156642201e80fb1", "pq-b3537a90293e0b50", "pq-b5f10b53b87a11dc", "pq-b6b5eb28fc317dcd", "pq-b7f39b1aba6f1d0c", "pq-b855ad0a2eb1480b", "pq-b86278fda0d926b5", "pq-b866f62b6f40f110", "pq-b868916bb9b6ebf6", "pq-b8aa066cc4c7f607", "pq-b96e855c98dd901d", "pq-b98a4a7c787613b6", "pq-b9c8ccd862b687c6", "pq-ba3756890263824e", "pq-ba6b7505898e9204", "pq-ba880d78f8322a56", "pq-bb04e8f4466f7a56", "pq-bc07291ee1ba33f9", "pq-bc3558e4cdc62d50", "pq-bc4233e337281463", "pq-bde804708c6845ad", "pq-bf7b496486f765f7", "pq-c00f1c533d30dbc0", "pq-c0bf540afcdd0838", "pq-c19673c0b0654fd5", "pq-c22af5f619448db3", "pq-c2c72381dcf838bf", "pq-c30f88b89ef052b3", "pq-c3a18b2c5b217d19", "pq-c3e58c363a7a4692", "pq-c430e84efdfd5f95", "pq-c4ae967e722914ce", "pq-c50d4d47e1468adc", "pq-c516f083b520772d", "pq-c641343bf44a735d", "pq-c69f514e5656b6eb", "pq-c7d4ecb8d921e4c0", "pq-c7d72b4f1811e03b", "pq-c8694c7879dcaa99", "pq-c887a17b41724695", "pq-c95cc995ea9eab78", "pq-c96146c352fb83e6", "pq-c9c468da439f8572", "pq-ca6711075144b105", "pq-cb14bd17ee05e7b4", "pq-cc3e2ea454cf4e8f", "pq-cc5f0ce5d1a2506f", "pq-cc9fbd135e122510", "pq-cdd6916ae251a927", "pq-cdf7282a14339af4", "pq-ce46f20642d8a8b5", "pq-cfbd57b8dbdcd93a", "pq-cff69ac9a020ec5c", "pq-d02d4a9743291c43", "pq-d10656ab2db812ff", "pq-d1ac11bd805ebd7d", "pq-d1c1f4e1db87c27e", "pq-d1db14e4cbbb8b19", "pq-d2584173e0bcf4a7", "pq-d26a9d54a50c7dce", "pq-d308883678889241", "pq-d43b2242da337bb8", "pq-d4e7981ea14b64c9", "pq-d5b09537240fabd0", "pq-d62854671e055011", "pq-d6399d88b50ff8bf", "pq-d64e8ad5931b5b56", "pq-d66399d14d00144c", "pq-d679644e13149306", "pq-d772a5ee61ad5788", "pq-d800d8895c4db69c", "pq-d831d45dc17cda3c", "pq-d8b0cf3c1414682d", "pq-d96c6717130b1099", "pq-d990aa56e7240966", "pq-da1224d0b6cfba7f", "pq-da494381a270b2b1", "pq-db959c549e064955", "pq-dbfd6972126f852f", "pq-dc112f9fd20c35d1", "pq-dc13c51df95e9a1d", "pq-dc9a4d1cc5cdfa0d", "pq-dcaddf9e4369e293", "pq-dd9d7c9580d31e8f", "pq-ddddd04026083312", "pq-dfdb94cfb95af462", "pq-e0d6bd00a19aa326", "pq-e10f7aee98f9ca14", "pq-e111d65a785cb4c8", "pq-e14a0731f07309d7", "pq-e1e7666fcbea182d", "pq-e20bf98031cf2692", "pq-e2318cbc4e805867", "pq-e24e2c0f3a36ac30", "pq-e24ef596ae472db4", "pq-e29e89e0321ea383", "pq-e3189545cd978d14", "pq-e3e9a82ceffcd42b", "pq-e41790f43737ac03", "pq-e42046c181dd28c5", "pq-e457cd42e05b6aa5", "pq-e4630a630687a496", "pq-e4bf23c6b93fdc0e", "pq-e6dce0f2a8b8577f", "pq-e7165cfa883b45eb", "pq-e7faf799748c3d73", "pq-e8147971eaf49309", "pq-e89edd2e413c7267", "pq-e8a2f3d678417598", "pq-e94e90f700300234", "pq-ea143b93741e0ebe", "pq-eac16bcf27d327fc", "pq-eaef997fe3ee4a48", "pq-eafea40993a3eca0", "pq-eb3b2d58faf97bcd", "pq-eb5e940cade8f04e", "pq-eb69216861e3aa54", "pq-eb7fa83379cec861", "pq-eb932febb3d23929", "pq-ebba3476cece5766", "pq-ec5c5708fe6e42dc", "pq-ecec15bf31385f43", "pq-ecee54562a670994", "pq-ed00e5c6d0f9e82e", "pq-edbeeedc0c117326", "pq-f0228d72f55c5610", "pq-f0a1285d0187337e", "pq-f1a85e6715d71bd6", "pq-f21e1e34695f106f", "pq-f36713584a0ce26a", "pq-f4a995e5914c0361", "pq-f4f09f851305bd7a", "pq-f6b9af67b02c2d05", "pq-f6c7d51855a4c733", "pq-f8477d3bda3f2a03", "pq-f8ae195fa33956d4", "pq-fa24d500f09abd7f", "pq-fa27e409c59190a6", "pq-fa31a0f36dfcaa0e", "pq-fabec941343384e3", "pq-faf42fdd04b9871a", "pq-fd201976258e4ab8", "pq-fd25227a55ada4fb", "pq-fdc10c91d1678c25", "pq-fdcc457600703747", "pq-fdfe89f6f6068015", "pq-fe0f1bc48539c4e5", "pq-fe3ababa8f0b9818", "pq-fe5c4e09443771ef", "pq-fed018ae679657cd", "pq-ff58bd8f95416c39"]);
  const retired=id=>RETIRED_IDS.has(currentId(id));
  const STANDOUT_IDS=new Set(["mcq-06a15a9053f355094b929a71","mcq-200f8271168f1ad2caf96ecd","mcq-7b70f07311595f68ed7aa9ea","mcq-8e03aa83677e26959c3ac715","mcq-d3b0cdb450de242399ac74be"]);
  for(const id of RETIRED_IDS)STANDOUT_IDS.delete(id);
  const SETTINGS_KEY='hazzard-practice-settings-v1',PLACE_KEY='hazzard-practice-place-v1';
  const settingNames=['includeStandout','shufflePastOptions','generatedSelected','drillSelected'];
  const defaultPracticeSettings=()=>({version:1,includeStandout:false,shufflePastOptions:true,generatedSelected:true,drillSelected:true,at:0});
  function validSettings(v){return v!==null&&typeof v==='object'&&v.version===1&&settingNames.every(k=>typeof v[k]==='boolean')&&Number.isFinite(v.at)&&v.at>=0;}
  function settingsFromRaw(raw){try{const v=JSON.parse(raw);return validSettings(v)?v:null;}catch{return null;}}
  function readSettings(){return settingsFromRaw(localStorage.getItem(SETTINGS_KEY))||defaultPracticeSettings();}
  const mergeSettings=(a,b)=>!validSettings(a)?b:!validSettings(b)||a.at>=b.at?a:b;
  let {includeStandout,shufflePastOptions}=readSettings();
  const standoutHidden=id=>!includeStandout&&STANDOUT_IDS.has(currentId(id));
  function refreshSettings(){
    ({includeStandout,shufflePastOptions}=readSettings());
    dispatchEvent(new Event('hazzard-practice-settings-change'));
    dispatchEvent(new Event('hazzard-review-change'));
  }
  addEventListener('storage',e=>{if(e.key===SETTINGS_KEY||e.key===null)refreshSettings();});
  const practiceScreens=['bank','review','saved','saved-practice','flags','missed','changed','mock','simulation'];
  function validPracticePlace(p){
    if(!record(p)||p.version!==1||!practiceScreens.includes(p.screen)||!Number.isFinite(p.scroll)||p.scroll<0)return false;
    if(p.id!=null&&!/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(p.id))return false;
    if(p.view!=null&&!validView(p.view))return false;
    for(const key of ['redoIds','missedIds'])if(p[key]!=null&&(!Array.isArray(p[key])||!p[key].every(id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id))))return false;
    if(p.retryAnswers!=null&&!validStore({version:1,answers:p.retryAnswers}))return false;
    return true;
  }
  function readPracticePlace(){
    try{const p=JSON.parse(localStorage.getItem(PLACE_KEY));return validPracticePlace(p)?p:null;}catch{return null;}
  }
  // Several redraws of one tap report the same place; only a changed place is written (each write costs a notebook capture).
  function rememberPractice(screen,detail){try{const raw=JSON.stringify({version:1,screen,...detail,scroll:Math.max(0,detail.scroll)});if(localStorage.getItem(PLACE_KEY)!==raw)HazzardStorage.setItem(PLACE_KEY,raw);}catch{}}
  function practiceURL(){const p=readPracticePlace(),screen=p?.screen||'bank';if(screen==='saved')return '?stats=1#saved';return '?chapter='+(['mock','simulation'].includes(screen)?'mock':'bank')+'&practiceResume=1'+({review:p?.queue==='official'?'&review=1&queue=official':'&review=1',changed:(p?.optionalRedo?'&redo=optional':'&redo=1')+'&run=1','saved-practice':'&saved=1',simulation:'&simulation=1',mock:p?.building?'&n=builder':'&run=1',flags:'#flags',missed:'#missed'}[screen]||'');}
  const EXCLUDED_NOTE='Excluded by P005 (IMA required reading)';
  function linkedOptions(q){
    return q.o.some(o=>/(?:\b(?:all|none) of (?:the )?(?:above|these)|\bboth\s+[A-D]\s+(?:and|&)\s+[A-D]\b|כל (?:התשובות|האפשרויות|האמור לעיל|הנ["״']ל)|אף (?:אחת|אחד) (?:מהתשובות|מהאפשרויות|מהנ["״']ל)|(?:תשובות|אפשרויות)\s+[א-דA-D]['׳״"]?\s*(?:ו[- ]?|and|&)\s*[א-דA-D](?![\p{L}\p{N}]))/iu.test(o));
  }
  function answerLabels(q,order=q.o.map((_,i)=>i),accepted=q.accepted||[q.c]){
    const letters=questionScript(q).letters;
    return order.flatMap((n,i)=>accepted.includes(n)?[letters[i]||String(i+1)]:[]).join(', ');
  }
  // One answer-option row piece for every question screen (question bank, Today, sets, timed tests, full past papers
  // and their reviews). pick: the option chosen (undefined when none); shown: right and wrong are revealed; locked:
  // the choice can no longer change; attr: the choice's data attribute (option on question screens, choice in past papers).
  function optionRowsHTML({q,order=q.o.map((_,i)=>i),accepted=q.accepted||[q.c],pick,shown=false,locked=false,crossed=()=>false,attr='option'}){
    const script=questionScript(q),letters=script.letters;
    const table=q.optionTable;
    const cells=row=>row.map(value=>'<bdi dir="auto">'+escape(value)+'</bdi>').join(' ');
    const heading=table?'<div class="mcq-column-heads"><span>'+cells(table.header)+'</span></div>':'';
    return '<div class="mcq-options'+(table?' mcq-tabular':'')+'" role="group" aria-label="Answer options" dir="'+script.dir+'" lang="'+script.lang+'">'+heading+order.map((i,display)=>{
      const letter=letters[display]||String(display+1),picked=pick===i,right=shown&&accepted.includes(i),wrong=shown&&picked&&!right,out=!!crossed(i),note='mcq-option-note-'+q.id+'-'+i;
      return '<div class="mcq-option-row'+(out?' is-crossed':'')+'"><button type="button" class="mcq-option'+(picked?' selected':'')+(right?' correct':'')+(wrong?' wrong':'')+'" data-'+attr+'="'+i+'" aria-pressed="'+picked+'" aria-describedby="'+note+'"'+(locked?' disabled':'')+'>'+
        '<span class="mcq-letter" aria-hidden="true">'+letter+'</span>'+(shown?'<span class="mcq-answer-mark" aria-hidden="true">'+(right?'✓':wrong?'✕':'')+'</span>':'')+
        '<span class="mcq-option-note" id="'+note+'" hidden>Option '+letter+(out?', crossed out':'')+(right?(picked?', your choice, the answer':', the answer'):wrong?', your choice, wrong':'')+'</span>'+
        (table?'<span class="mcq-mixed" dir="'+script.dir+'">'+cells(table.rows[i])+'</span>':
          '<span class="mcq-mixed" dir="auto" lang="'+questionScript({q:q.o[i]}).lang+'">'+optionHTML(q,i)+'</span>')+'</button>'+
        '<button type="button" class="mcq-cross" title="Cross out or restore this option" data-cross="'+i+'" aria-pressed="'+out+'" aria-label="'+(out?'Restore':'Cross out')+' option '+letter+'"'+(locked?' hidden':'')+'><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8"/><path d="M6.4 17.6 17.6 6.4"/></svg></button></div>';
    }).join('')+'</div>';
  }
  // In a Hebrew paper the drug nearest the answer letter is read first.
  // Isolate each Latin group, keeping both the DOM and copied text in paper order.
  function optionHTML(q,i){
    const text=q.o[i]||'';
    const pair=/^([A-Z][A-Z-]+(?: (?:IM|IV|PO))?) (\([A-Z][A-Z-]+\))$/.exec(text);
    if(!pair||q.kind!=='past'||questionScript(q).dir!=='rtl')return rich(text);
    return '<p dir="rtl"><bdi dir="ltr">'+escape(pair[1])+'</bdi> <bdi dir="ltr" class="mcq-short-bracket">'+escape(pair[2])+'</bdi></p>';
  }
  function showCrossed(row,button,out){
    const letter=row.querySelector('.mcq-letter').textContent,note=row.querySelector('.mcq-option-note');
    row.classList.toggle('is-crossed',out);button.setAttribute('aria-pressed',String(out));
    if(note)note.textContent='Option '+letter+(out?', crossed out':'');
    button.setAttribute('aria-label',(out?'Restore':'Cross out')+' option '+letter);
  }
  function crossHint(host){
    try{
      const key='hazzard-cross-hint:'+location.pathname;
      if(sessionStorage.getItem(key))return;
      sessionStorage.setItem(key,'1');
      const hint=document.createElement('p');hint.className='cross-out-hint meta';hint.setAttribute('role','status');
      hint.textContent='Tap the circle again to restore this option.';host.querySelector('.mcq-options')?.after(hint);
    }catch{}
  }
  function questionScript(q){
    const text=plainText(q.q).replace(/<[^>]+>/g,'');
    const hebrew=(text.match(/[א-ת]/g)||[]).length;
    const latin=(text.match(/[A-Za-z]/g)||[]).length;
    const isHebrew=hebrew>0&&(hebrew>=latin/3||/^\s*[^A-Za-zא-ת]*[א-ת]/u.test(text));
    // Longer questions use letters for every option.
    if(q.o?.length>5)return isHebrew?{dir:'rtl',lang:'he',letters:'אבגדהוזחטי'}:{dir:'ltr',lang:'en',letters:'ABCDEFGHIJ'};
    return isHebrew?{dir:'rtl',lang:'he',letters:'אבגדה'}:{dir:'ltr',lang:'en',letters:'ABCDE'};
  }
  function optionOrder(q,allowPast=true){
    const order=q.o.map((_,i)=>i);
    if((q.kind==='past'?(!allowPast||!shufflePastOptions):q.sourceType!=='Hazzard practice')||q.sourceOptionOrder||linkedOptions(q))return order;
    let seed=2166136261;
    for(const c of q.id)seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;
    for(let i=order.length-1;i>0;i--){
      seed=(seed+0x6D2B79F5)>>>0;
      let n=Math.imul(seed^(seed>>>15),1|seed);n^=n+Math.imul(n^(n>>>7),61|n);
      const j=Math.floor(((n^(n>>>14))>>>0)/4294967296*(i+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
    return order;
  }
  let questionExplanation;
  function questionExplanationAPI(){
    return questionExplanation ||= HazzardCreateQuestionExplanation({answerLabels, isProseRange, proseWalker, questionScript, optionOrder, escape, rich, optionHTML, questionImagesHTML});
  }
  const explanationText=(...args)=>questionExplanationAPI().explanationText(...args);
  const summaryPassage=(...args)=>questionExplanationAPI().summaryPassage(...args);
  const sourceLine=(...args)=>questionExplanationAPI().sourceLine(...args);
  const revealAnswerMark=(...args)=>questionExplanationAPI().revealAnswerMark(...args);
  const answerOverview=(...args)=>questionExplanationAPI().answerOverview(...args);
  const explanationReviewHTML=(...args)=>questionExplanationAPI().explanationReviewHTML(...args);
  const explanationHTML=(...args)=>questionExplanationAPI().explanationHTML(...args);
  const explanationSection=(...args)=>questionExplanationAPI().explanationSection(...args);
  const finishExplanation=(...args)=>questionExplanationAPI().finishExplanation(...args);
  const normalizeSource=value=>['system','Law & ethics','Israeli law & system','Israeli law & ethics'].includes(value)?'law':value;
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  function validStore(value) {
    return record(value) && value.version === 1 && record(value.answers) && Object.entries(value.answers).every(([id,a]) =>
      /^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id) && record(a) && (a.selected === null || Number.isInteger(a.selected) && a.selected >= 0 && a.selected <= (id.startsWith('pq-') ? 9 : 4)) &&
      typeof a.checked === 'boolean' && (!a.checked || a.selected !== null) && Number.isFinite(a.at) && a.at >= 0);
  }
  function readStore(resolve=true) {
    const value = HazzardStorage.readStudy(KEY,()=>({version:1,answers:{}}),true);
    return resolve?{...value,answers:currentAnswers(value.answers)}:value;
  }
  function mergeStore(current, incoming) {
    const answers = {...incoming.answers};
    for (const [id,a] of Object.entries(current.answers)) if (!answers[id] || a.at >= answers[id].at) answers[id] = a;
    return {version:1,answers};
  }
  function validFlags(value){
    return record(value)&&value.version===1&&record(value.flags)&&record(value.lawTopics)&&Array.isArray(value.lawTopics.ids)&&new Set(value.lawTopics.ids).size===value.lawTopics.ids.length&&value.lawTopics.ids.every(t=>LAW_TOPICS.includes(t))&&Number.isFinite(value.lawTopics.at)&&Object.entries(value.flags).every(([id,f])=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)&&record(f)&&typeof f.hidden==='boolean'&&Number.isFinite(f.at)&&Array.isArray(f.scopes)&&f.scopes.length>0&&new Set(f.scopes).size===f.scopes.length&&f.scopes.every(s=>/^(?:topic:\d{1,3}|source:(?:past|practice|law|articles)|chapter:(?:\d+|law|articles)|mock)$/.test(s)));
  }
  function mergeFlags(current,incoming){const flags={...incoming.flags};for(const[id,f]of Object.entries(current.flags))if(!flags[id]||f.at>=flags[id].at)flags[id]=f;return{version:1,flags,lawTopics:current.lawTopics.at>=incoming.lawTopics.at?current.lawTopics:incoming.lawTopics};}
  function validSystem(value){return record(value)&&value.version===1&&typeof value.selected==='boolean'&&Number.isFinite(value.at)&&record(value.flags)&&Object.entries(value.flags).every(([id,f])=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)&&record(f)&&typeof f.hidden==='boolean'&&Number.isFinite(f.at));}
  function mergeSystem(current,incoming){const flags={...incoming.flags};for(const[id,f]of Object.entries(current.flags))if(!flags[id]||f.at>=flags[id].at)flags[id]=f;const newest=current.at>=incoming.at?current:incoming;return{version:1,selected:newest.selected,at:newest.at,flags};}
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function json(url) {
    const early=window.HazzardEarlyFetch?.get(url);window.HazzardEarlyFetch?.delete(url);
    let response;
    try { response = await (early||fetch(url)); } catch (error) { throw Object.assign(new Error('Not saved offline yet. Reconnect and try again.', {cause:error}), {network:true}); }
    if (!response.ok) throw Object.assign(new Error('Question file unavailable. Reconnect and try again.'), {network:true});
    try { return await response.json(); } catch (error) { throw new Error('A question file could not be read. Reload the reader and try again.', {cause:error}); }
  }
  let startupMetadata;
  function preload() {
    return startupMetadata ||= Promise.all([
      json('data/mcq/hazzard8e-toc.json'),json('data/mcq/topics.json'),json('data/mcq/collections.json')
    ]).catch(error=>{startupMetadata=null;throw error;});
  }
  function sourceLabel(q) {
    if (q.sourceLine) return q.sourceLine;
    if (q.source === 'harrison-rq' && q.t) return q.t;
    // The catalogue, direct links and hydrated questions use the same checked bibliography.
    // Keep source names and years here. Full citations stay in Sources.
    if (q.sourceChecked?.source) return q.sourceChecked.source
      .replaceAll("Hazzard's Geriatric Medicine and Gerontology, 8th ed.",'Hazzard 8e')
      .replaceAll("Harrison's Principles of Internal Medicine, 22nd ed.",'Harrison 22e')
      .replace(/American Geriatrics Society 2023 Updated AGS Beers Criteria(?:, J Am Geriatr Soc 2023;71\(7\):2052[-–]2081)?/g,'AGS Beers Criteria 2023')
      .replace(/\b4AT [^;]*?Clinical User Guide[^;]*/g,'4AT Clinical User Guide and test')
      .replace(/(\d{4});\d+(?:\(\d+\))?:[e\d]+(?:[-–]\d+)?/g,'$1')
      .replaceAll('Prescribing Information','drug label');
    if (q.kind === 'practice' && (q.t === 'Israeli law' || q.t === 'Israeli law / MoH')) return 'Israeli law question';
    if (q.kind === 'practice') return 'Practice question';
    const match = /^(\d{4})(?:-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?(?:-(Subspec|Basic))?$/.exec(q.t);
    if (!match) return 'Shlav A';
    return q.examNumber ? HazzardEvidence.label({sitting:q.t,number:q.examNumber}) : HazzardEvidence.sittingLabel(q.t);
  }
  function chapterLabel(q,titles={},{withSource=false}={}){
    if(withSource&&q.chapter&&window.HazzardChapterLabel){
      const label=HazzardChapterLabel(q.chapter,q.chapterTitle||titles[q.chapter]);
      return label.startsWith('Ch. ')?'Hazzard ch. '+label.slice(4):label;
    }
    const title=(titles[q.chapter]||q.chapterTitle||'').replace(/^Harrison \d+e ch\.?\s*\d+\s*[-–—:]\s*/i,'').trim();
    if(/^ST[- ]Segment Elevation Myocardial Infarction$/i.test(title))return 'STEMI';
    return title||({law:'Israeli law',articles:'Required articles'}[q.chapter])||'';
  }
  const SOURCE_TITLES={"חוק החולה הנוטה למות, תשס_ו-2005.pdf":"חוק החולה הנוטה למות, תשס״ו-2005","חוק הכשרות המשפטית והאפוטרופסות, תשכ_ב-1962.pdf":"חוק הכשרות המשפטית והאפוטרופסות, תשכ״ב-1962","חוק זכויות החולה, תשנ_ו-1996.pdf":"חוק זכויות החולה, תשנ״ו-1996","10Redefiningtheobligation.pdf":"הגדרה מחדש של חובת ההודעה על נהגים עם מצבי בריאות העלולים לסכן את עצמם וזולתם","1GeriatricsDivisionBroad.pdf":"הגדרת מושגים - נספח","4Recommendations.pdf":"המלצות מותב הוועדה הארצית לחוק החולה הנוטה למות: PEG לחולה עם קיהיון [דמנציה, שיטיון] שהוא נוטה למות","5MedicalGuardianHospitalization.pdf":"מינוי אפוטרופוס על גופו של אדם ו/או רכושו במסגרת אשפוז ממושך","6Activating.pdf":"הפעלת ייפוי כוח מתמשך בביה״ח במקרים דחופים ללא אישור כניסה לתוקף מטעם האפוטרופוס הכללי","7Temporarydecision.pdf":"מקבל החלטות זמני לעניינים רפואיים","8LicensingandOperating.pdf":"אמות מידה לרישוי ותפעול מחלקה גריאטרית ״סיעוד מורכב״","9Procedurefortreatingelderly.pdf":"נוהל טיפול בזקנים נפגעי התעמרות","1_AGS-Beers-2023.pdf":"American Geriatrics Society 2023 updated AGS Beers Criteria® for potentially inappropriate medication use in older adults","B2_enduring-POA_guide_justice-ministry.pdf":"מדריך לממנה - ייפוי כוח מתמשך","Hazzard 8e (marked)":"Hazzard 8e"};
  function sourceTitle(value){let text=String(value||'').replace(/\bhazzard\b[^,;\n]*\.pdf/gi,'Hazzard 8e');for(const [file,title] of Object.entries(SOURCE_TITLES))text=text.split(file).join(title);return text;}
  function preview(text,limit=180){if(text.length<=limit)return text;const part=text.slice(0,limit+1),end=part.search(/\s+\S*$/u);return (end>0?part.slice(0,end):text.split(/\s/u)[0])+'…';}
  // In right-to-left text, a number closing a Hebrew clause (section 21 in "... 15 and-21. Hazzard 8e")
  // belongs to that clause, not to the Latin run that follows its punctuation.
  function hebrewClauseNumber(before,run){
    if(!/[\u05d0-\u05ea][\u05be"'\u05f4\u05f3-]?[ \t]?$/u.test(before))return 0;
    return /^\d+(?:[.,\u2013-]\u2060?\d+)*[.,;:][ \t]+(?=\p{Script=Latin})/u.exec(run)?.[0].length||0;
  }
  // In right-to-left text a list of numbers ("... 3, 5-6, 8" or "80-84, 43%") reads right to left item by item:
  // isolate each number on its own instead of the whole list as one left-to-right run.
  function numberListParts(run){
    if(/\p{L}/u.test(run)||!/[,;][ \t]/.test(run))return null;
    const parts=[];let at=0;
    for(const m of run.matchAll(/[,;][ \t]+/g)){parts.push([at,m.index,true],[m.index,m.index+m[0].length,false]);at=m.index+m[0].length;}
    parts.push([at,run.length,true]);
    return parts;
  }
  function latinRuns(terminal=false){
    const base = String.raw`\p{Script=Latin}\p{Script=Greek}µ0-9\u2080-\u2089\u00b2\u00b3\u00b9\u2070-\u2079`;
    const word = `[${base}][${base}\\p{M}]*`;
    // An English closing bracket can also connect to the next Latin atom.
    const connector = String.raw`(?<=[\p{Script=Latin}0-9)+-])[ \t]*[&–—-][ \t]*(?=[\p{Script=Latin}0-9])`;
    const plus = String.raw`(?<=[\p{Script=Latin}0-9])\++[ \t]+(?=[\p{Script=Latin}0-9]|[<>\u2264\u2265][ \t]?[0-9])`;
    // A comparison belongs to its value even beside Hebrew or a right-to-left mark.
    // Leave the mark in the surrounding prose so the signed value reads left to right.
    const sign = String.raw`(?:(?<![^ \t(=:])[-−](?=\d)|(?:[<>]=?|[≤≥])[ \t\u00a0]*(?=\d)|[~≈±](?=\d))?`;
    const join = `(?:[.,'’°^/\\\\:+%−–<>=≤≥±×→←-]+\\u2060?|(?<=\\d);(?=\\d)|${connector})`;
    const token = `${sign}${word}(?:${join}${word})*`;
    // Only this token, not an earlier word in the run, may qualify its suffix.
    const tail = `(?=${sign}(?:${word}${join})*[${base}\\p{M}]*\\p{Script=Latin})${token}(?!${join}${word})%?\\++(?![${base}\\p{M}+])%?`;
    // A minus suffix belongs to this Latin token; spaced Hebrew after an
    // uppercase ending remains a separator (for example MIXED- prose).
    const latinToken = `(?=${sign}(?:${word}${join})*[${base}\\p{M}]*\\p{Script=Latin})${token}(?!${join}${word})%?`;
    const minus = `(?:${tail}|${latinToken})(?:(?<=[0-9]|(?=\\p{Script=Latin})\\p{Ll})|(?!-+[ \\t]+(?=\\p{Script=Hebrew})\\p{L}))-+(?![-\\p{L}\\p{N}\\p{M}\\p{Pc}\\u200c\\u200d])(?=$|[\\s\\p{P}])`;
    const quotes = `'"„“”‘’`;
    const body = `[${base}][${base}\\p{M} \\t.,;${quotes}°^:/\\\\+%−–—→←<>=≤≥±×&-]*`;
    const quoted = `(?<![${base}])[${quotes}]${body}[${quotes}](?![${base}])`;
    const bracketed = `\\([ \\t]*[${quotes}]?${body}[ \\t]*\\)`;
    const atom = `(?:${bracketed}|${quoted}|${minus}|${tail}|${token}%?)`;
    return new RegExp(`${atom}(?:(?:[.,;:]?[ \\t]+(?:[<>=≤≥±×→←]+[ \\t]*)?|${connector}|${plus}|(?<=[\\p{Script=Latin}0-9+-])(?=\\()|(?<=\\))[;:]?(?=[\\p{Script=Latin}0-9]))${atom})*${terminal?'[.,;:!?]?':''}`, 'gu');
  }
  const plainText=value=>String(value??'');
  function rich(value, {stem = false, explanation = false} = {}) {
    const box = document.createElement('div');
    const decoder = document.createElement('textarea');
    let text = String(value).replace(/\\n/g, '\n').replace(/\\t/g, ' ');
    for(let i=0;i<6;i++){
      const next=text.replace(/\\+(["'“”״])/g,'$1').replace(/\\+(?=&(?:#\d+|#x[a-f0-9]+|[a-z]+);)/gi,'').replace(/&(?:#\d+|#x[a-f0-9]+|[a-z]+);/gi,entity=>{decoder.innerHTML=entity;return decoder.value;});
      if(next===text)break;text=next;
    }
    // Escape source HTML before interpreting the bank's Markdown. Links and
    // Markdown images are text only; exam images come from the copied manifest.
    text=HazzardChapterContent.tidyBrackets(text).replace(/\(\.([א-ת])/gu,'($1').replace(/(^|[^א-ת])([בהוכלמש])\s*([-־])\s*(?=[A-Za-z0-9~≈±])/gu,'$1$2$3').replace(/([-־])\s+(?=[~≈±]?\d)/gu,'$1');
    text=text.replace(/\n(?=\s*(?:\*\*)?[A-Dא-ד][.)׳]\s)/gu,'\n\n');
    box.innerHTML = marked.parse(escape(text));
    for (const node of box.querySelectorAll('a,img')) node.replaceWith(document.createTextNode(node.textContent || node.getAttribute('alt') || ''));
    // Markdown creates independent paragraphs, list items and table cells.
    // Hebrew prose sets RTL, including drug-first options. A Hebrew answer
    // label alone must not turn an otherwise English explanation into RTL.
    for (const block of box.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th')) {
      const text = block.textContent;
      // A lone answer letter is a label; a prefix letter joined by a hyphen (ב-AORTIC) is Hebrew prose.
      const prose = (/[A-Za-z]/.test(text)?text.replace(/(?<![\p{L}])[אבגדה](?![\p{L}\u2060\u05be-])/gu,''):text).replace(/\b(?:options?|answers?|choices?)(?:\s+(?:is|are|correct|incorrect))*\s*[:\-]?\s*\(?[אבגדה]['׳]?/giu, '');
      block.dir = explanation ? HazzardChapterContent.textDir(prose) : /[\u05d0-\u05ea]/.test(prose) ? 'rtl' : 'ltr';
      // A complete English quotation keeps its trailing Hebrew page cite outside.
      if (/^["\u201c][^\u05d0-\u05ea\n]+["\u201d]\s*\(\u05e2\u05de['\u05f3]\s*\d+(?:[-\u2013, ]\d+)*\)\.?$/.test(text.trim())) {
        block.dir='ltr';
        const quote=text.match(/^[\s\S]*["\u201d](?=\s*\()/)[0];
        const cite=document.createElement('bdi');cite.dir='rtl';cite.className='mcq-quote-cite';
        cite.textContent=text.slice(quote.length).trim();block.replaceChildren(document.createTextNode(quote+' '),cite);
      } else if (block.dir === 'rtl' && /\bms\d+<[A-Za-z]{2,}\b/.test(text)) {
        const tw = proseWalker(block);
        while (tw.nextNode()) tw.currentNode.data = tw.currentNode.data.replace(/\bms(\d+)<([A-Za-z]{2,})\b/g, '$2 > $1 ms');
      }

    }
    const citationWalker=proseWalker(box),citationNodes=[];
    while(citationWalker.nextNode())citationNodes.push(citationWalker.currentNode);
    for(const node of citationNodes){
      const fragment=document.createDocumentFragment();let end=0;
      if(node.parentElement.closest('[dir]')?.dir==='ltr')continue;
      for(const m of node.data.matchAll(/\([^()\n]*\)|[A-Z][A-Za-z'’ \t]+,\s*מהדורה\s+\d+[.;]?/gu)){
        const body=m[0].replace(/^\(/,''),he=(body.match(/[א-ת]/g)||[]).length,latin=(body.match(/[A-Za-z0-9]/g)||[]).length;
        // Keep an English citation separate from a Hebrew-prefixed term.
        if(!he && /^(?:Hazzard|Harrison)\b/.test(body) && /[\u05d0-\u05ea]+[-\u05be]\s*[^\u05d0-\u05ea()]*[A-Za-z0-9]\s*$/.test(node.data.slice(0,m.index))){
          fragment.append(document.createTextNode(node.data.slice(end,m.index)));
          const cite=document.createElement('bdi');cite.dir='ltr';cite.className='mcq-citation-run';cite.textContent=m[0];fragment.append(cite);end=m.index+m[0].length;continue;
        }
        if(!he||!/^[^\p{L}\p{N}]*[A-Za-z0-9]/u.test(body)||latin<=he||!/^\(?\s*(?:Hazzard|Harrison|NEJM|JAMA|Lancet|BMJ|Official|MOH|MoH|Brookdale|Beers|AGS|IWG|ADA|ESC|ACC|AHA|KDIGO|GOLD|NICE|WHO|USPSTF|Cochrane|CDC|ACIP|DSM|EWGSOP|PROMISE)|עמ['׳]\s?\d|\bPDF\s?p?\.?\s?\d|\bpp?\.\s?\d|et al\.?|מהדורה\s+\d/u.test(m[0]))continue;
        fragment.append(document.createTextNode(node.data.slice(end,m.index)));
        const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.className='mcq-citation-run';
        let partEnd=0;
        for(const part of m[0].matchAll(/[א-ת](?:[^,;()]|[,;](?=\d))*/gu)){
          bdi.append(document.createTextNode(m[0].slice(partEnd,part.index)));
          const rtl=document.createElement('bdi');rtl.dir='rtl';rtl.className='mcq-citation-hebrew';rtl.textContent=part[0].trimEnd();bdi.append(rtl,document.createTextNode(part[0].slice(part[0].trimEnd().length)));partEnd=part.index+part[0].length;
        }
        bdi.append(document.createTextNode(m[0].slice(partEnd)));fragment.append(bdi);end=m.index+m[0].length;
      }
      if(end){fragment.append(document.createTextNode(node.data.slice(end)));node.replaceWith(fragment);}
    }
    const walker = proseWalker(box), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const block = node.parentElement.closest('[dir]');
      // English prose uses native word wrapping. Isolate only Hebrew labels.
      if(block?.dir==='ltr'){
        node.data=node.data.replace(/←/g,'→');
        const fragment=document.createDocumentFragment();let end=0;
        for(const m of node.data.matchAll(/(?<![\p{L}])[א-ד][.)׳]/gu)){
          fragment.append(document.createTextNode(node.data.slice(end,m.index)));
          const label=document.createElement('bdi');label.dir='ltr';label.className='mcq-option-label';label.textContent=m[0];fragment.append(label);end=m.index+m[0].length;
        }
        if(end){fragment.append(document.createTextNode(node.data.slice(end)));node.replaceWith(fragment);}continue;
      }
      const fragment = document.createDocumentFragment();
      const prose=s=>block?.dir==='rtl'?s.replace(/→|[-–—]\s*>/g,'←'):s;
      // Keep terms, doses and numeric ranges in logical LTR order. Leave source
      // characters intact; CSS separates terms glued to Hebrew in the import.
      // A run starts with a letter/number, never a Hebrew prefix's hyphen.
      // Combining accents and Greek/micro units belong to the same LTR token.
      const runs = latinRuns();
      let end = 0;
      for (const match of node.data.matchAll(runs)) {
        let start = match.index, textMatch = match[0];
        if (block?.dir === 'rtl') {
          const clause = hebrewClauseNumber(node.data.slice(0, start), textMatch);
          // The clause's own number stays one left-to-right run (a range 2–3 must not read 3–2).
          if (clause) { const number = /^\d+(?:[.,\u2013-]\u2060?\d+)*/u.exec(textMatch)[0].length, run = document.createElement('bdi'); run.dir = 'ltr'; run.textContent = textMatch.slice(0, number); fragment.append(document.createTextNode(prose(node.data.slice(end, start))), run); end = start + number; }
          start += clause; textMatch = textMatch.slice(clause);
        }
        fragment.append(document.createTextNode(prose(node.data.slice(end, start))));
        end = match.index + match[0].length;
        const parts = block?.dir === 'rtl' ? numberListParts(textMatch) : null;
        for (const [from, to, isRun] of parts || [[0, textMatch.length, true]]) {
          if (!isRun) { fragment.append(document.createTextNode(textMatch.slice(from, to))); continue; }
          const bdi = document.createElement('bdi'); bdi.dir = 'ltr'; bdi.textContent = textMatch.slice(from, to);
          const runStart = start + from, runEnd = start + to;
          // Reserve room for an RTL sentence-ending mark beside a wrapped Latin run.
          if (block?.dir === 'rtl' && runEnd === end && /^\?\s*$/.test(node.data.slice(end)) && node === block.lastChild) bdi.classList.add('mcq-terminal-latin');
          if (/[\u05d0-\u05ea]/.test(node.data[runStart - 1] || '')) bdi.classList.add('mcq-gap-before');
          if (/[\u05d0-\u05ea]/.test(node.data[runEnd] || '')) bdi.classList.add('mcq-gap-after');
          fragment.append(bdi);
        }
      }
      fragment.append(document.createTextNode(prose(node.data.slice(end))));
      node.replaceWith(fragment);
    }
    // Rebuild continuous Latin runs across inline emphasis, preserving the
    // formatting of each original character and explicit Markdown line breaks.
    const blocks='p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th';
    for(const block of box.querySelectorAll(blocks)){
      if(block.dir!=='rtl'||block.querySelector(blocks))continue;
      for(const bdi of [...block.querySelectorAll('bdi')])if(isProseNode(bdi)&&!bdi.closest('.mcq-citation-run'))bdi.replaceWith(...bdi.childNodes);
      const segments=new Map();let text='';
      function collect(node){
        const start=text.length,whole=node.nodeName==='BR'||node.classList?.contains('mcq-citation-run')||node.nodeType===1&&!isProseNode(node);
        if(node.nodeType===3)text+=node.data;
        else if(whole)text+='\n';
        else for(const child of node.childNodes)collect(child);
        segments.set(node,{start,end:text.length,whole});
      }
      for(const child of block.childNodes)collect(child);
      const runs = latinRuns();
      function slice(start,end){
        const fragment=document.createDocumentFragment();
        function copy(node){
          const seg=segments.get(node);
          if(seg.end<=start||seg.start>=end)return null;
          if(seg.whole)return node.cloneNode(true);
          if(node.nodeType===3)return document.createTextNode(node.data.slice(Math.max(0,start-seg.start),Math.min(node.length,end-seg.start)));
          const clone=node.cloneNode(false);for(const child of node.childNodes){const part=copy(child);if(part)clone.append(part);}return clone.childNodes.length?clone:null;
        }
        for(const child of block.childNodes){const part=copy(child);if(part)fragment.append(part);}return fragment;
      }
      const output=document.createDocumentFragment();let end=0;
      for(const m of text.matchAll(runs)){
        let start=m.index,matchText=m[0];
        {const clause=hebrewClauseNumber(text.slice(0,start),matchText);
          // The clause's own number stays one left-to-right run (a range 2–3 must not read 3–2).
          if(clause){const number=/^\d+(?:[.,\u2013-]\u2060?\d+)*/u.exec(matchText)[0].length,bdi=document.createElement('bdi');bdi.dir='ltr';bdi.className='mcq-latin-run';if(/[\u05d0-\u05ea]/.test(text[start-1]||''))bdi.classList.add('mcq-gap-before');output.append(slice(end,start));bdi.append(slice(start,start+number));output.append(bdi);end=start+number;}
          start+=clause;matchText=matchText.slice(clause);}
        output.append(slice(end,start));
        const following=start+matchText.length;
        // Keep a Hebrew stem's final question mark with the last Latin word.
        // The isolate can still wrap between words, and the Hebrew block stays RTL.
        const tail=text.slice(following);
        const terminalQuestion=stem&&/\p{Script=Latin}[\p{Script=Latin}\p{M}\d)]*$/u.test(matchText)
          ? tail.match(/^[ \t]*\?(?=\s*$)/u)?.[0] : null;
        if(terminalQuestion){
          matchText+=terminalQuestion;
        }else if(/\([^()]*[A-Za-z][^()]*\)$/.test(matchText)){
          matchText+=tail.match(/^[ \t]*[?!.:;,…]+(?=\s*$)/u)?.[0]||'';
        }
        for(const [from,to,isRun] of numberListParts(matchText)||[[0,matchText.length,true]]){
          const runStart=start+from,runEnd=start+to;
          if(!isRun){output.append(slice(runStart,runEnd));continue;}
          const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.className='mcq-latin-run';bdi.append(slice(runStart,runEnd));bdi.normalize();
          if(/[\u05d0-\u05ea]/.test(text[runStart-1]||''))bdi.classList.add('mcq-gap-before');
          if(/[\u05d0-\u05ea]/.test(text[runEnd]||''))bdi.classList.add('mcq-gap-after');
          // Join internal hyphens without absorbing RTL trailing clause punctuation.
          const tw=proseWalker(bdi),nodes=[];while(tw.nextNode())nodes.push(tw.currentNode);
          for(const node of nodes)node.data=node.data.replace(/[←→]/g,'→').replace(/([\p{Script=Latin}0-9])-(?=[\p{Script=Latin}0-9])/gu,'$1\u2060-\u2060');
          output.append(bdi);
        }
        end=start+matchText.length;
      }
      output.append(slice(end,text.length));block.replaceChildren(output);
    }
    // Keep short English brackets whole; long titles keep their normal wrapping.
    const bracketWalker=proseWalker(box),bracketNodes=[];
    while(bracketWalker.nextNode())bracketNodes.push(bracketWalker.currentNode);
    for(const node of bracketNodes){
      const fragment=document.createDocumentFragment();let end=0;
      for(const m of node.data.matchAll(/(\([ \t]*['"„“”‘’]?[\p{Script=Latin}\p{Script=Greek}µ0-9][^()\nא-ת]*\))([ \t]*[?!.:;,…]+(?=\s*$))?/gu)){
        const inner=m[1].slice(1,-1).replace(/\u2060/g,'');
        const short=inner.length<=30&&inner.trim().split(/\s+/u).length<=4;
        fragment.append(document.createTextNode(node.data.slice(end,m.index)));
        if(short){const span=document.createElement('span');span.className='mcq-short-bracket';span.textContent=m[0];fragment.append(span);}
        else {
          const first=m[0].match(/^\([ \t]*\S+/u)[0],last=m[1].match(/\S+[ \t]*\)$/u)[0]+(m[2]||'');
          const edge=text=>{const span=document.createElement('span');span.className='mcq-bracket-edge';span.textContent=text;return span;};
          if(first.length+last.length>=m[0].length)fragment.append(document.createTextNode(m[0]));
          else fragment.append(edge(first),document.createTextNode(m[0].slice(first.length,m[0].length-last.length)),edge(last));
        }
        end=m.index+m[0].length;
      }
      if(end){fragment.append(document.createTextNode(node.data.slice(end)));node.replaceWith(fragment);}
    }
    for(const list of box.querySelectorAll('ul,ol'))list.dir=list.querySelector('li')?.dir||'auto';
    for(const block of box.querySelectorAll(blocks)){
      if(block.querySelector(blocks))continue;
      // A word joiner crosses the isolate boundary without splitting the Latin
      // phrase into independently reordered boxes. Its later words still wrap.
      const tw=proseWalker(block),chars=[];let n;
      while(n=tw.nextNode())for(let i=0;i<n.length;i++)chars.push({node:n,offset:i,char:n.data[i]});
      for(const m of [...chars.map(c=>c.char).join('').matchAll(/[א-ת]+[-־](?=[~≈±<>≤≥]?[\p{Script=Latin}0-9])/gu)].reverse()){
        const last=chars[m.index+m[0].length-1],first=chars[m.index+m[0].length];
        last.node.insertData(last.offset+1,'\u2060');
        const bdi=first.node.parentElement.closest('bdi');
        if(bdi&&/^[A-Z]{2,12} [A-Z]{2,12}$/.test(bdi.textContent)&&bdi.textContent.length<=21)bdi.classList.add('mcq-prefix-run');
      }
      if(block.dir==='rtl')for(const bdi of block.querySelectorAll('bdi')){
        if(!isProseNode(bdi))continue;
        const next=bdi.nextSibling;
        if(next?.nodeType===3&&/^\s*[?!]\s*$/.test(next.data)&&bdi.classList.contains('mcq-latin-run')){
          const terminal=document.createElement('span');terminal.className='mcq-terminal-phrase';terminal.dir='rtl';
          bdi.before(terminal);terminal.append(bdi);terminal.append(next.data.trim());next.remove();continue;
        }
        if(next?.nodeType===3&&/^[.,;:!?](?=\s*[א-ת]|\s*$)/u.test(next.data)){
          // Keep trailing RTL punctuation outside the LTR isolate so it sits to the left of the number/Latin term.
          if(!next.data.startsWith('\u2060')){
            if(/^[.,;:!?][א-ת]/u.test(next.data)){
              const ch=next.data[0];next.deleteData(0,1);
              const p=document.createElement('span');p.className='mcq-gap-after';p.textContent='\u2060'+ch;
              bdi.after(p);
            }else next.insertData(0,'\u2060');
          }
        }
      }
      for(const bdi of block.querySelectorAll('bdi'))if(isProseNode(bdi)&&!bdi.textContent)bdi.remove();
    }
    // Keep a comparison sign with its value and a journal's page range together, without changing the text.
    const rangeWalker=proseWalker(box),rangeNodes=[];
    while(rangeWalker.nextNode())rangeNodes.push(rangeWalker.currentNode);
    for(const node of rangeNodes){
      const matches=[...node.data.matchAll(/\b\d{4};\d+(?:\(\d+\))?:(\d+[-\u2013]\d+)|(?:[<>]=?|[≤≥])[ \t\u00a0]+\d+(?:[.,]\d+)*%?/gu)];
      if(!matches.length)continue;
      const fragment=document.createDocumentFragment();let end=0;
      for(const m of matches){
        const value=m[1]||m[0],start=m.index+m[0].length-value.length;
        fragment.append(document.createTextNode(node.data.slice(end,start)));
        const span=document.createElement('span');
        span.className=m[1]?'mcq-page-range':'mcq-lab-number';
        span.textContent=value;fragment.append(span);end=start+value.length;
      }
      fragment.append(document.createTextNode(node.data.slice(end)));node.replaceWith(fragment);
    }
    // A Hebrew source label must not reorder two independent English titles.
    for(const block of box.querySelectorAll('p')){
      const match=/^(\u05de\u05e7\u05d5\u05e8:\s*)([^\u05d0-\u05ea]+) \u00b7 ([^\u05d0-\u05ea]+)$/.exec(block.textContent);
      if(!match||!/[A-Za-z]/.test(match[2])||!/[A-Za-z]/.test(match[3]))continue;
      const source=text=>{const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.className='mcq-source-title';bdi.textContent=text;return bdi;};
      block.replaceChildren(document.createTextNode(match[1]),source(match[2]),document.createTextNode(' \u00b7 '),source(match[3]));
    }
    return box.innerHTML;
  }
  function boldLabResults(text){
    const normal = /\([ \t]*(?:(?:נורמה|נורמלי|תקין|ערך תחתון תקין|normal(?: range)?)[ \t:–-]*(?:עד[ \t]+)?[<>≤≥]?[ \t]*\d[^()\n]*|\d+(?:\.\d+)?[ \t]*[-–][ \t]*\d+(?:\.\d+)?[ \t]*)\)/giu;
    const result = /(?<![\p{L}\p{N}./])(?:\d+(?:[.,]\d+)*)(?:[ \t]*(?:[munpfµμ]?g|[munpµμ]?mol|mEq|[munpµμ]?[iIlL]?U|mOsm)\/(?:dL|mL|L|l|kg)|[ \t]*נמול\/ל|%)?[ \t]*$/u;
    let output='',end=0;
    for(const m of text.matchAll(normal)){
      const before=text.slice(end,m.index),value=result.exec(before);
      if(!value)continue;
      const prefix=before.slice(0,value.index);
      // Unitless results require an explicit lab name; skip scores and strength.
      if(!/[/%]/.test(value[0])&&!/(?:TSH|T4|FT4|CRP|CK|PTH|B12|HbA1c)\s*(?:היא|הוא|=)?\s*$/iu.test(prefix))continue;
      // Include a directly attached test name and equals sign, as printed.
      const label=/(?:[A-Za-z][A-Za-z0-9]*[ \t]*=[ \t]*)$/u.exec(prefix);
      const start=end+value.index-(label?.[0].length||0),finish=m.index-before.match(/[ \t]*$/u)[0].length;
      if(text[start-1]==='*'||text[finish]==='*')continue;
      output+=text.slice(end,start)+'**'+text.slice(start,finish)+'**';end=finish;
    }
    return output+text.slice(end);
  }
  function stemHTML(q){
    const table=q.labTable;
    const stem=text=>{
      if(!text.includes('•'))return rich(text,{stem:true});
      const [intro,...points]=text.split('•');
      return rich(intro,{stem:true})+'<ul class="mcq-stem-points" dir="'+questionScript(q).dir+'">'+points.filter(p=>p.trim()).map(p=>'<li>'+rich(p.trim(),{stem:true})+'</li>').join('')+'</ul>';
    };
    if(!table||!table.span||!q.q.includes(table.span))return stem(table?q.q:boldLabResults(q.q));
    const at=q.q.indexOf(table.span);
    const cell=value=>table.direction==='rtl'?rich(value):String(value).split(/(\d+(?:[.,]\d+)*(?:\s*[-\u2013\u2212]\s*\d+(?:[.,]\d+)*)?)/g).map((part,i)=>i%2?'<span class="mcq-lab-number">'+escape(part)+'</span>':escape(part)).join('');
    let start=0;
    const body=(table.groups||[table.rows.length]).map(size=>{
      const rows=table.rows.slice(start,start+size);start+=size;
      return '<tbody>'+rows.map((row,r)=>'<tr>'+row.map((v,i)=>{
        if(!i&&table.groups)return r?'':'<th scope="rowgroup" rowspan="'+size+'">'+cell(v)+'</th>';
        if(i===(table.groups?1:0))return '<th scope="row">'+cell(v)+'</th>';
        return '<td>'+(table.header[i]?.startsWith('Value')?'<strong>'+cell(v)+'</strong>':cell(v))+'</td>';
      }).join('')+'</tr>').join('')+'</tbody>';
    }).join('');
    return stem(q.q.slice(0,at))+'<div class="mcq-lab-scroll" tabindex="0" role="region" aria-label="'+escape(table.caption||'Laboratory results')+'"><table class="mcq-lab-table" dir="'+(table.direction==='rtl'?'rtl':'ltr')+'"><thead><tr>'+table.header.map(h=>'<th scope="col">'+cell(h)+'</th>').join('')+'</tr></thead>'+body+'</table></div>'+stem(q.q.slice(at+table.span.length));
  }
  // Retain the full, ordered image list for offline and saved sessions. Only
  // the diagnostic images belong above the choices. Teaching figures follow
  // the graded explanation on every route that can show it.
  function questionImagesHTML(q,feedback=false){
    const images=q.images||[],cut=q.stemImageCount??images.length;
    return images.flatMap((url,i)=>(i>=cut)===feedback?[questionImageHTML(url,i,feedback)]:[]).join('');
  }
  function questionImageHTML(url,i,feedback){
    const label=(feedback?'Explanation image ':'Question image ')+(i+1);
    const d=window.HazzardQuestionImages?.[String(url||'').split('/').pop()];
    const w=d?.[0],h=d?.[1];
    const btnStyle=w&&h?' style="width:min(100%,'+w+'px)"':'';
    const imgAttrs=w&&h?' width="'+w+'" height="'+h+'" loading="lazy" decoding="async" style="width:100%;height:auto;aspect-ratio:'+w+'/'+h+'"':' loading="lazy" decoding="async"';
    return '<button class="mcq-image" data-image="'+i+'" aria-label="Enlarge '+label.toLowerCase()+'"'+btnStyle+'><img src="'+escape(url)+'" alt="'+label+'"'+imgAttrs+'></button>';
  }
  const FAILED_NOTES_KEY='hazzard-failed-error-notes-v1';
  const failedNotes=new Map();
  try{
    const saved=JSON.parse(sessionStorage.getItem(FAILED_NOTES_KEY)||'[]');
    for(const entry of saved){
      // Older tabs kept only a question ID, without the draft text.
      const [id,draft]=Array.isArray(entry)?entry:[entry,null];
      if(/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)&&(!draft||typeof draft.rule==='string'&&typeof draft.tag==='string'&&Number.isFinite(draft.at)))failedNotes.set(id,draft);
    }
  }catch{}
  function rememberFailedNote(id,draft){
    const previous=failedNotes.get(id);
    if(draft===undefined){if(!failedNotes.delete(id))return;}
    else{
      if(previous?.rule===draft.rule&&previous?.tag===draft.tag)return;
      failedNotes.set(id,{...draft,at:Date.now()});
    }
    try{if(failedNotes.size)sessionStorage.setItem(FAILED_NOTES_KEY,JSON.stringify([...failedNotes]));else sessionStorage.removeItem(FAILED_NOTES_KEY)}catch{}
  }
  const clearFailedErrorNote=id=>rememberFailedNote(id);
  const PAPER_KEY='hazzard-mcq-papers-v1';
  function isAnnulledOfficial(q){
    if(!q||q.kind!=='past')return false;
    const accepted=Array.isArray(q.accepted)?q.accepted:[];
    const optionCount=Array.isArray(q.o)&&q.o.length?q.o.length:4;
    return accepted.length>=optionCount&&Array.from({length:optionCount},(_,i)=>i).every(i=>accepted.includes(i));
  }
  // The generic mock excludes basic-track material. A reader can explicitly build a
  // basic-track test from those official questions; annulled questions remain unscored.
  function testEligible(q,track){
    const chosenBasic=(track==='Basic'||track==='both')&&q?.kind==='past'&&q.t.endsWith('-Basic');
    return !!q&&(q.mockEligible!==false||chosenBasic);
  }
  const defaultSettings=()=>({length:20,topic:'all',sources:['past','practice','law'],year:[],level:[]});
  const validTestLength=n=>Number.isInteger(n)&&n>=1&&n<=100;
  const validGroupIds=(value,pattern)=>value===undefined||Array.isArray(value)&&value.length<=128&&value.every(id=>typeof id==='string'&&pattern.test(id));
  function validPaper(value){
    const p=value?.paper,s=value?.settings;
    if(!record(value)||value.version!==1||!Number.isFinite(value.at)||!record(s)||!validTestLength(s.length)||!validGroupIds(s.chapters,/^(?:[1-9]\d{0,2}|law|articles)$/)||!validGroupIds(s.topics,/^\d{1,3}$/)||(s.groupBy!==undefined&&!['chapter','topic'].includes(s.groupBy))||!Array.isArray(s.sources)||new Set(s.sources).size!==s.sources.length||!s.sources.every(x=>['past','practice','law'].includes(normalizeSource(x)))||!validYears(s.year)||!validLevels(s.level)||(s.topic!=null&&!/^(all|\d{1,3})$/.test(s.topic)))return false;
    return p===null||record(p)&&validTestLength(p.size)&&Array.isArray(p.ids)&&p.ids.length>0&&p.ids.length<=100&&new Set(p.ids).size===p.ids.length&&p.ids.every(id=>/^mcq-[a-f0-9]{24}$/.test(id))&&validStore({version:1,answers:p.answers})&&Object.entries(p.answers).every(([id,a])=>p.ids.includes(id)&&(a.unsure===undefined||typeof a.unsure==='boolean'))&&typeof p.finished==='boolean'&&typeof p.retry==='boolean'&&Number.isInteger(p.position)&&p.position>=0&&p.position<p.ids.length&&Number.isFinite(p.at);
  }
  function readPaper(){const value=HazzardStorage.readProtected(PAPER_KEY,()=>null);if(value===null)return null;if(!validPaper(value))throw Error('Unreadable saved MCQ paper');return {...value,settings:{...value.settings,topic:value.settings.topic||'all',year:choicesOf(value.settings.year),level:[...new Set(choicesOf(value.settings.level).filter(v=>v!=='unspecified').map(v=>v==='Basic'?'Subspec':v))],sources:[...new Set(value.settings.sources.map(normalizeSource))]}};}
  const testAnswerCount=paper=>Object.values(paper.answers).filter(a=>a.selected!=null).length;
  function mergePaperAnswers(a={},b={}){
    const out={...a};
    for(const [id,ans] of Object.entries(b)){
      if(!out[id]||(ans?.at??0)>=(out[id]?.at??0))out[id]=ans;
    }
    return out;
  }
  function mergePaper(current,incoming){
    if(!current)return incoming;if(!incoming)return current;
    const newer=current.at>=incoming.at?current:incoming,older=newer===current?incoming:current;
    if(newer.paper&&older.paper&&newer.paper.ids.length===older.paper.ids.length&&newer.paper.ids.every((id,i)=>id===older.paper.ids[i])){
      return {...newer,paper:{...newer.paper,answers:mergePaperAnswers(older.paper.answers,newer.paper.answers)}};
    }
    return newer;
  }
  // The one answered rule: a recorded answer, also one given before the question was reworded (it still counts; the
  // question itself opens blank, HazzardChanged.priorAnswer). Counts, ticks and practice sets use it.
  function answered(q,answer,currentWording=false){
    const a=HazzardChanged.priorAnswer(q,answer);
    return a?.checked===true||(a?.olderVersion===true&&(!currentWording||q.wording==null));
  }
  // Stamp only a newly committed practice grade or a timed choice.
  function grade(q,selected,at,previous,review,entries){
    const value={selected,checked:true,at};
    if(q.wording!=null)value.wording=q.wording;
    // Some saved grades predate the attempt log. Preserve exactly the
    // existing coverage result before the new grade replaces the old one.
    if(previous?.legacyFirst)value.legacyFirst=previous.legacyFirst;
    else if(HazzardChanged.rewritten(q,previous)){
      entries??=rawValue(LOG_KEY,validLog,emptyLog).items[q.id]||[];
      if(!firstAttempt(entries))value.legacyFirst=legacyCredit(q,standing(q,previous,entries),review,entries);
    }
    return value;
  }
  function legacyCredit(q,a,r,entries,changed){
    if(a.legacyFirst)return a.legacyFirst;
    if(!(a.right??q.accepted.includes(a.selected)))return 'w';
    if(!r?.unsure&&!r?.active&&!(r?.step>0)||changed&&!(r?.at>=changed))return 'c';
    const events=entries.filter(e=>!e[5]&&(!changed||(e[0]+1)*60000>changed));
    return !r?.unsure&&Number.isFinite(a.at)&&r?.at>a.at+60000&&events.length&&
      events.every(e=>e[2]===0&&e[0]*60000>=a.at)?'c':'u';
  }
  // For counts and scores only. Never put the selected option of an earlier wording on today's question.
  function standing(q,raw,entries){
    const a=HazzardChanged.priorAnswer(q,raw);
    if(!a?.olderVersion)return a;
    const log=entries??rawValue(LOG_KEY,validLog,emptyLog).items[currentId(q.id)]??[];
    const minute=Math.floor(a.at/60000);
    const grade=log.findLast(e=>e[4]==='answer'&&!e[5]&&e[0]<=minute);
    return {...a,checked:true,right:grade?grade[1]==='c':q.accepted.includes(a.selected)};
  }
  function shuffle(items){const result=[...items];for(let i=result.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[result[i],result[j]]=[result[j],result[i]]}return result;}
  const decisionGroups = [
    ['mcq-13a6c8cd041ebb025c0829f4', 'mcq-2a0e19fa9b6faf6858428b34'],
    ['mcq-2cf18541fcb297397971b37a', 'mcq-8bea8ae54a779d9c3020bb7f'],
    ['mcq-53f3b8af86b51c2dc33c850a', 'mcq-b76c93838a260bf35155ca1f'],
    ['mcq-e080e3ccc24df041d622a648', 'mcq-c896abd73d775364b49421ad'],
    ['mcq-763d706646a57e21583ac6eb', 'mcq-627ff19f2b46bf76ced241ee'],
    ['mcq-77ab4a1b1336f63d7d5d7285', 'mcq-b533cab709d5b240b183328b', 'mcq-d07111d2a0a1a26bceefc98a'],
  ];
  const decisionFor = new Map(decisionGroups.flatMap((ids, group) => ids.map(id => [id, group])));
  function onePerDecision(list, preferredId) {
    const chosen = new Map();
    if (decisionFor.has(preferredId) && list.some(q => q.id === preferredId))
      chosen.set(decisionFor.get(preferredId), preferredId);
    return list.filter(q => {
      const group = decisionFor.get(q.id);
      if (group === undefined) return true;
      if (!chosen.has(group)) chosen.set(group, q.id);
      return chosen.get(group) === q.id;
    });
  }
  function seededRandom(seed){
    let state=seed>>>0;
    return ()=>{state=(state+0x6D2B79F5)>>>0;let n=state;n=Math.imul(n^(n>>>15),n|1);n^=n+Math.imul(n^(n>>>7),n|61);return ((n^(n>>>14))>>>0)/4294967296;};
  }
  function todaySeed(day,run){
    let seed=2166136261;
    for(const c of day+':'+(run||'daily'))seed=Math.imul(seed^c.charCodeAt(0),16777619);
    return seed;
  }
  function drawTodayReviews(questions,day,run,previous=[]){
    const random=seededRandom(todaySeed(day,run)),pool=[...questions];
    for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
    const groups=new Map();
    for(const q of pool){
      const group=groups.get(q.topic)||[];
      group.push(q);groups.set(q.topic,group);
    }
    const ids=[];
    let lastTopic;
    while(groups.size){
      const ranked=[...groups].sort((a,b)=>b[1].length-a[1].length);
      const [topic,group]=ranked.find(([topic])=>topic!==lastTopic)||ranked[0];
      ids.push(currentId(group.pop().id));
      if(!group.length)groups.delete(topic);
      lastTopic=topic;
    }
    return ids.length>1&&ids.every((id,i)=>id===previous[i])?ids.reverse():ids;
  }
  function shuffledBank(list,seed,law){
    const random=seededRandom(seed);
    const tier=q=>Number(generated(q))*2+(law&&q.kind!=='past'?1:0),result=[];
    for(const group of [0,1,2,3]){
      const pool=list.filter(q=>tier(q)===group);
      for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
      // Prefer a different topic and sitting where this tier permits it.
      const mixedTopics=new Set(pool.map(q=>q.topic)).size>1,mixedSittings=new Set(pool.map(q=>q.t)).size>1;
      for(let i=1;i<pool.length;i++){
        const previous=pool[i-1],differentTopic=q=>!mixedTopics||q.topic!==previous.topic,differentSitting=q=>!mixedSittings||q.t!==previous.t;
        if(differentTopic(pool[i])&&differentSitting(pool[i]))continue;
        let next=-1,fallback=-1;
        for(let j=i+1;j<pool.length;j++)if(differentTopic(pool[j])){if(fallback<0)fallback=j;if(differentSitting(pool[j])){next=j;break;}}
        if(next<0)next=fallback;
        if(next>=0)[pool[i],pool[next]]=[pool[next],pool[i]];
      }
      result.push(...pool);
    }
    return result;
  }
  // Today's new questions and Next (including rewrites): subspecialty before Basic. The weak half (one question
  // from each weak topic in turn, weakest first) keeps its share; the rest is drawn by chapter, weighted by the chapter's
  // share of past exam questions (manifest.json examShares, so high-yield chapters come up most) and spread across
  // chapters (a required article's question takes the articles block's share); basic-track papers only once the subspecialty
  // pool runs low (fewer left than the set needs).
  function drawTodayNew(candidates,count,day,run,{weakIds,weakRank,shares={}},weakSlots=Math.round(count/2)){
    const seed=todaySeed(day,run);
    const random=seededRandom(seed),selected=[],picked=new Map();
    const known=Object.values(shares).filter(n=>n>0),floor=known.length?Math.min(...known)/2:1;
    const share=chapter=>shares[chapter]>0?shares[chapter]:/^ima-/.test(chapter)&&shares.articles>0?shares.articles:floor;
    const take=(pool,n)=>{
      const groups=new Map();
      for(const q of pool){
        const key=String(studyChapter(q)??''),group=groups.get(key)||[];
        group.push(q);groups.set(key,group);
      }
      while(n>0&&groups.size){
        const weights=[...groups.keys()].map(chapter=>({chapter,weight:share(chapter)/(1+2*(picked.get(chapter)||0))}));
        let ticket=random()*weights.reduce((sum,row)=>sum+row.weight,0);
        const {chapter}=weights.find(row=>(ticket-=row.weight)<0)||weights.at(-1);
        const group=groups.get(chapter);
        selected.push(group.splice(Math.floor(random()*group.length),1)[0]);
        picked.set(chapter,(picked.get(chapter)||0)+1);
        if(!group.length)groups.delete(chapter);
        n--;
      }
    };
    const draw=(pool,n)=>{
      const weak=pool.filter(q=>weakIds.has(currentId(q.id)));
      // The weak half: one question from each weak topic in turn, weakest topic first, a seeded pick inside each.
      const byRank=new Map();
      for(const q of weak){const rank=weakRank?.get(currentId(q.id))??0,group=byRank.get(rank)||[];group.push(q);byRank.set(rank,group);}
      const ranks=[...byRank.keys()].sort((a,b)=>a-b),start=selected.length;
      for(let left=Math.min(weakSlots,n);left>0&&ranks.some(rank=>byRank.get(rank).length);){
        for(const rank of ranks){
          const group=byRank.get(rank);if(left<=0||!group.length)continue;
          const q=group.splice(Math.floor(random()*group.length),1)[0];
          const key=String(studyChapter(q)??'');
          selected.push(q);picked.set(key,(picked.get(key)||0)+1);left--;
        }
      }
      weakSlots=Math.max(0,weakSlots-(selected.length-start));
      take(pool.filter(q=>!weakIds.has(currentId(q.id))),n-(selected.length-start));
      const chosen=new Set(selected);
      take(weak.filter(q=>!chosen.has(q)),n-(selected.length-start));
    };
    const basic=q=>q.kind==='past'&&/-Basic$/.test(q.t||'');
    draw(candidates.filter(q=>!basic(q)),count);
    if(selected.length<count)draw(candidates.filter(basic),count-selected.length);
    return shuffledBank(selected,seed,false).map(q=>currentId(q.id));
  }
  let initialReloadURL=performance.getEntriesByType('navigation')[0]?.type==='reload'?location.href:null;
  function todayQuestions(items,batch,session=history.state?.todaySession){
    items=items.filter(inSyllabusMix);
    const byId=new Map(items.map(q=>[currentId(q.id),q]));
    const answers=currentAnswers(rawValue(KEY,validStore,()=>({version:1,answers:{}})).answers);
    const available=servable();
    const fullDue=HazzardReview.catalogDue(items),alreadyDue=new Set(fullDue.map(currentId));
    const ownedNew=new Set(),ownedDue=new Set();
    const oldSession=session?.day===batch.day?session:null;
    const run=oldSession?.run;
    const newAttempt='today:new:'+(run?run+':':'');
    const reviewAttempt='today:review:'+(run?run+':':'');
    const oldNew=new Set((oldSession?.newIds||[]).map(currentId));
    const earlier=new Set((oldSession?.earlierNewIds||[]).map(currentId));
    const fixedReviews=!batch.extra&&Array.isArray(oldSession?.reviewIds)?oldSession.reviewIds:null;
    const scheduled=new Set((fixedReviews??batch.ids).map(currentId));
    // The device set fixes the slots. A matching grade from any screen fills its slot once.
    // After Start today again, earlier grades from today must not prefill the new run.
    const {attempted,undone,today,counts}=dayAttempts(batch.day);
    for(const [id,entries] of today){
      if((!run&&scheduled.has(id))||entries.some(e=>e[3].startsWith(reviewAttempt)))ownedDue.add(id);
      else if(oldNew.has(id)||entries.some(e=>e[3].startsWith(newAttempt)))ownedNew.add(id);
    }
    // Another window can receive the grade before the log entry. Keep the assigned slot
    // throughout the save instead of replacing it with a new draw between storage events.
    for(const id of oldNew){
      const q=byId.get(id),a=answers[id];
      if(q&&answered(q,a)&&HazzardReview.day(a.at)===batch.day)ownedNew.add(id);
    }
    if(run)for(const id of scheduled)if(oldSession.answers?.[id]?.checked)ownedDue.add(id);
    const dueCount=batch.extra?batch.ids.length:oldSession?.dueLimit??HazzardReview.dailySize(items);
    // Reviews cleared in the Overdue set count as Today's, up to the day's review slots.
    // A restored notebook has the scheduled batch but no device cursor. Never let
    // an additional review displace a graded slot merely because its log key is older.
    const assigned=[...scheduled].filter(id=>ownedDue.has(id)&&byId.has(id));
    const completedDue=new Set(assigned);
    if(!batch.extra&&!fixedReviews)for(const id of ownedDue){
      if(completedDue.size>=dueCount)break;
      if(available(byId.get(id)))completedDue.add(id);
    }
    const dueOrder=[...new Set((fixedReviews??[...batch.ids,...completedDue,...fullDue]).map(currentId))].filter(id=>available(byId.get(id)));
    const pendingDue=fixedReviews?dueOrder.filter(id=>!ownedDue.has(id)):
      dueOrder.filter(id=>alreadyDue.has(id)&&!ownedDue.has(id)).slice(0,Math.max(0,dueCount-completedDue.size));
    const include=new Set([...completedDue,...pendingDue]);
    const dueIds=dueOrder.filter(id=>include.has(id));
    const {elsewhere,pending}=attemptedElsewhere();
    // Next also admits an earlier practice grade once for its current
    // wording. Unsubmitted choices and Today's assigned slots keep priority.
    const candidates=items.filter(q=>{
      const id=currentId(q.id);
      if(!available(q))return false;
      if(batch.next&&HazzardChanged.rewritten(q,answers[id]))return !pending.has(id);
      return q.kind==='past'&&!alreadyDue.has(id)&&!include.has(id)&&!earlier.has(id)&&!attempted.has(id)&&
        (oldNew.has(id)||!undone.has(id)&&!elsewhere.has(id))&&!answered(q,answers[id])&&answers[id]?.selected==null;
    });
    // Another practice attempt can replace the bank answer. Keep this run's own
    // choices for both its question screens and its score on every Today card.
    function answerFor(id){
      if(batch.answers[id]?.checked)return batch.answers[id];
      if(oldSession?.answers?.[id]?.checked)return oldSession.answers[id];
      const answer=answers[id],events=today.get(id);
      // A backup can retain the outcome of Today's new question but only the
      // latest choice. Never present a later retry as the original choice.
      if(answer?.checked&&ownedNew.has(id)&&events?.length>1){
        const original=events.find(e=>e[3].startsWith(newAttempt));
        if(original&&(original!==events.at(-1)||(original[1]==='c')!==byId.get(id)?.accepted.includes(answer.selected)))return {checked:true,selected:null,right:original[1]==='c',at:original[0]*60000};
      }
      return answer;
    }
    const newCount=run?oldSession.size-dueIds.length:10;
    return {byId,answerFor,available,candidates,quota:batch.extra?0:Math.max(0,newCount-ownedNew.size),ownedNew:batch.extra?new Set():ownedNew,ownedDue:completedDue,dueIds,counts};
  }
  // Attempts kept outside the answer record and its log: a graded review record (an undone first answer leaves an
  // ungraded one), and the choices of a timed test or a past-paper sitting not yet submitted.
  function attemptedElsewhere(){
    const elsewhere=new Set(),pending=new Set();
    try{for(const [id,r] of Object.entries(rawValue(HazzardReview.KEY,HazzardReview.valid,()=>({items:{}})).items||{}))if(r?.active||r?.gradedAt>0)elsewhere.add(currentId(id));}catch{}
    try{
      const paper=JSON.parse(localStorage.getItem(PAPER_KEY))?.paper;
      for(const [id,a] of Object.entries(paper?.answers||{}))if(a?.checked||a?.selected!=null){
        elsewhere.add(currentId(id));
        if(!paper.finished)pending.add(currentId(id));
      }
    }catch{}
    try{for(const [id,a] of Object.entries(JSON.parse(localStorage.getItem('hazzard-exam-simulation-v1'))?.session?.answers||{}))if(a!=null)elsewhere.add(currentId(id));}catch{}
    return {elsewhere,pending};
  }
  // Next keeps its open sitting and skips assignments still in use.
  const NEXT_SIZE=30;
  function nextPool(items){
    const day=HazzardReview.day(),session=todaySession(null,day);
    const daily=todayQuestions(items,{scope:'today',day,ids:[],position:0,answers:{},extra:true,next:true},session);
    const skip=new Set([...(readCursors().next?.ids||[]),...(session?.drawnIds||session?.newIds||[]),...(session?.reviewIds||session?.dueIds||[])].map(currentId));
    return daily.candidates.filter(q=>!skip.has(currentId(q.id)));
  }
  function drawNext(items,topicData){
    const pool=nextPool(items),day=HazzardReview.day();
    const ids=drawTodayNew(pool,Math.min(NEXT_SIZE,pool.length),day,crypto.randomUUID(),HazzardStats.todayDrawTopics(topicData));
    if(ids.length&&!writeCursor('next',{day,ids}))throw Error('The new set could not be saved. Try again.');
    return {scope:'today',day,ids,position:0,answers:{},extra:true,next:true,at:Date.now()};
  }
  // A question a set may serve: not retired, not flagged bad, not excluded (P005), not held out of practice. One read of
  // the bad flags per call.
  function servable(includeHidden=false){
    const flags=badItems();
    return q=>!!q&&!q.retired&&!retired(q.id)&&!flags[currentId(q.id)]?.bad&&!excluded(q.id)&&(includeHidden||!standoutHidden(q.id));
  }
  // Only the explicit Not answered filter includes practice rewrites.
  // Ordinary starts, coverage, Saved and Weak spots keep lifetime credit.
  function unanswered(rows,answers,questionOf=row=>row,currentWording=false){
    const grades=answers??readStore().answers;
    return rows.filter(row=>{
      const item=questionOf(row),q=typeof item==='string'?{id:item}:item;
      const id=currentId(q.id);
      const a=grades instanceof Map?grades.get(id):grades[id];
      return !answered(q,a,currentWording);
    });
  }
  const noMatches='No questions match these filters.';
  // Standalone yes/no filter for question menus without a directory.
  function unansweredToggle(state,onChange){
    const button=document.createElement('button');
    button.type='button';button.dataset.filterUnanswered='';
    button.textContent='Not answered';
    const paint=()=>button.setAttribute('aria-pressed',String(!!state.unansweredOnly));
    button.onclick=()=>{
      state.unansweredOnly=!state.unansweredOnly;
      paint();onChange();
    };
    paint();
    return button;
  }
  // Link menus and jump lists keep the original row and its destination.
  // Filtering them never changes the question order or the score in a sitting.
  const menuRefresh=new WeakMap();
  function refreshQuestionMenus(){
    for(const bar of document.querySelectorAll('.question-menu-filters')){
      if(bar.querySelector('[data-filter-unanswered][aria-pressed=true]'))menuRefresh.get(bar)?.();
    }
  }
  document.addEventListener('reader-route-ready',refreshQuestionMenus);
  addEventListener('hazzard-answers-saved',refreshQuestionMenus);
  addEventListener('storage',event=>{if(!event.key||event.key===KEY)refreshQuestionMenus();});
  function questionMenu(rows,questionOf,paint,state={}){
    const bar=document.createElement('span'),count=document.createElement('span');
    bar.className='question-menu-filters';
    bar.dataset.readerMetadata='question-filter';
    count.className='meta';count.setAttribute('role','status');
    function update(){
      const shown=pick('menu',{rows,questionOf,unansweredOnly:state.unansweredOnly});
      count.textContent=!state.unansweredOnly?'':shown.length?shown.length+(shown.length===1?' question':' questions'):noMatches;
      paint(shown);
    }
    bar.append(unansweredToggle(state,update),count);
    menuRefresh.set(bar,update);
    update();
    return bar;
  }
  // A set's questions not answered right: stateOf gives this sitting's answer; with the attempt log, a question's first try
  // decides (a later right answer does not hide a first-try miss).
  // First-try credit is attached to the stable ID, even when the current
  // wording must be opened without showing the old choice.
  const firstAttempt=entries=>entries?.find(e=>e[4]==='answer'&&e[2]===1&&!e[5]);
  // One pass over the selected questions for both coverage and sitting scores.
  // The caller supplies this sitting's grade, or the first-try rule for coverage.
  // Unanswered slots affect a test score but are never first-try misses.
  function measure(list,stateOf,{log,accepted=q=>q.accepted||[q.c],firstRight}={}){
    let done=0,right=0;
    const misses=[],pending=[];
    for(const q of list){
      const answer=stateOf(q);
      if(!answered(q,answer)){pending.push(q);continue;}
      done++;
      const first=firstAttempt(log?.[q.id]);
      const correct=firstRight?firstRight(q):first?first[1]==='c':
        (standing(q,answer)?.right??accepted(q).includes(answer.selected));
      if(correct)right++;
      else if(correct!==null)misses.push(q);
    }
    return {total:list.length,done,right,misses,pending};
  }
  // A save or a stale list is not permission to repeat a correct answer.
  // A closed mistake stays closed. The explicit wording filter is a separate choice.
  function readyForPractice({rows,answers,allowDue=true,redo=false,unansweredOnly=false}){
    if(redo)return rows;
    if(unansweredOnly)return unanswered(rows,answers,undefined,true);
    const grades=answers??readStore().answers;
    const review=allowDue?HazzardReview.read().items:null,today=HazzardReview.day();
    const log=mergeLog(emptyLog(),rawValue(LOG_KEY,validLog,emptyLog)).items;
    return rows.filter(q=>{
      const id=currentId(q.id),raw=grades instanceof Map?grades.get(id):grades[id];
      const entries=log[id]||[],a=standing(q,raw,entries);
      const last=entries.findLast(e=>e[4]==='answer'&&!e[5]&&e[1]!=='u');
      // A logged grade survives changed choices and old backups with no answer row.
      const right=last&&(!a?.checked||last[0]>Math.floor(a.at/60000))?last[1]==='c':
        a?.checked&&(a.right??q.accepted?.includes(a.selected));
      return !right||allowDue&&HazzardReview.isDue(HazzardReview.withGradeTime(review[id],raw),today);
    });
  }
  // The one question-set picker: every set is a kind with its options, and every kind uses the same rules (servable,
  // answered, the seeded draw, shuffle). Returns ids, or a review batch for the review kinds.
  const pickers={
    ready:readyForPractice,
    // Keep the menu order and row identities, even for grouped and linked questions.
    menu:({rows,unansweredOnly,answers,questionOf})=>unansweredOnly?unanswered(rows,answers,questionOf,true):rows,
    // Today draws never-attempted past questions.
    todayNew:({candidates,count,day,run,topics,weakSlots})=>drawTodayNew(candidates.filter(inSyllabusMix),count,day,run,topics,weakSlots),
    // Today's reviews: the due questions, topics interleaved, in the day's seeded order.
    todayReviews:({questions,day,run,previous})=>drawTodayReviews(questions.filter(inSyllabusMix),day,run,previous),
    // Today's review batch for the day (the run's own list after Start today again).
    todayBatch:({items,session})=>dailyReviewBatch(items,session),
    // Next draws up to 30, including practice wordings that have yet to be answered.
    next:({items,topics})=>drawNext(items,topics),
    // Clear overdue: every overdue review, yesterday's misses first, then oldest due.
    overdue:({items})=>HazzardReview.overdueBatch(items),
    // A review queue kept from an older release (Review, Review more).
    review:({items,official=false,more=false})=>more?HazzardReview.nextBatch(items,official):HazzardReview.todayBatch(items,official),
    // Normal starts draw unanswered questions. A retry draws open work only (misses, and with allowDue
    // a saved question due again). Only an explicit Redo may draw every question again.
    set:({rows,answers,redo=false,retry=false,allowDue=false,unansweredOnly=false,size=0,weakDrill=false})=>{
      if(weakDrill)rows=rows.filter(inSyllabusMix);
      const open=redo?rows:retry?readyForPractice({rows,answers,allowDue}):unanswered(rows,answers,undefined,unansweredOnly);
      const ids=shuffle(open).map(q=>q.id);
      return {ids:size>0?ids.slice(0,size):ids,open:redo?null:open.length};
    },
    // Review mistakes and a test's Retry missed: the set's misses, in the set's order.
    mistakes:({list,stateOf,log,accepted})=>{
      const {misses,pending}=measure(list,stateOf,{log,accepted});
      const retry=new Set([...misses,...pending]);
      return list.filter(q=>retry.has(q)).map(q=>q.id);
    },
    // Saved questions: saved (or a legacy Unsure flag) and servable; source order, or a seeded shuffle.
    saved:({items,order='source',seed,includeHidden=false})=>{
      const list=savedQuestions(items,includeHidden);
      return order==='shuffled'?shuffledBank(list,seed,false):list.sort((a,b)=>Number(generated(a))-Number(generated(b))||a.t.localeCompare(b.t)||a.topic-b.topic||a.sourceIndex-b.sourceIndex);
    },
    // Create a test: size questions from the builder's pool, one per decision group, in a fresh order.
    testCount:({rows})=>onePerDecision(rows).length,
    test:({pool,size,redo=false,unansweredOnly=false})=>onePerDecision(shuffle(readyForPractice({rows:pool,redo,unansweredOnly}))).slice(0,size).map(q=>q.id)
  };
  function pick(kind,options){return pickers[kind](options);}
  // Count a committed attempt once by event ID. Repeating a question adds a review, never another first answer.
  // All practice today, Progress and the day's set read the same Israeli-day entries.
  let attemptsCache;
  function dayAttempts(day){
    const log=rawValue(LOG_KEY,validLog,emptyLog);
    if(attemptsCache?.log===log&&attemptsCache.day===day&&attemptsCache.aliases===aliases)return attemptsCache;
    const today=new Map(),attempted=new Set(),undone=new Set();
    let n=0,fresh=0,firstRight=0;
    for(const [id,entries] of Object.entries(mergeLog(emptyLog(),log).items)){
      // A fixed Today set contains reviews. The daily first-try score instead
      // follows the first committed answer per ID, across all sets and retries.
      const first=firstAttempt(entries);
      for(const e of entries){
        if(e[4]!=='answer')continue;
        if(e[5]){undone.add(id);continue;}
        attempted.add(id);
        if(HazzardReview.day(e[0]*60000)!==day)continue;
        if(!today.has(id))today.set(id,[]);
        today.get(id).push(e);
        if(e===first){fresh++;if(e[1]==='c')firstRight++;}
        n++;
      }
    }
    return attemptsCache={log,day,aliases,today,attempted,undone,counts:{answered:n,new:fresh,firstRight,reviews:n-fresh}};
  }
  const answeredToday=(day=HazzardReview.day())=>dayAttempts(day).counts;
  function dailyScore(counts){
    // A damaged history should not prevent the completed set itself from opening.
    if(counts===undefined)try{counts=answeredToday();}catch{return '';}
    return counts?.new?counts.firstRight+' / '+counts.new+' right first try':'';
  }
  function attemptsLabel({answered:n,new:fresh,reviews}){
    return 'All practice today · '+n+(n===1?' attempt':' attempts')+' · '+fresh+' new, '+reviews+(reviews===1?' review':' reviews');
  }
  // Publish only after the answer, attempt and schedule have all committed. A restarted set
  // keeps its own answers, including a matching grade from another screen after the restart.
  function gradesSaved(grades){
    const session=todaySession(null);
    if(session){
      let changed=false;
      for(const [raw,a] of Object.entries(grades)){
        const id=currentId(raw);
        if(!a?.checked||session.answers?.[id]?.checked||
          !(session.newIds?.includes(id)||session.run&&session.reviewIds?.includes(id)))continue;
        (session.answers??={})[id]=a;changed=true;
      }
      if(changed)writeCursor('today',session);
    }
    dispatchEvent(new Event('hazzard-answers-saved'));
  }
  let todayCatalog,todayProgressStamp,todayProgressValue;
  function publishTodayProgress(items=todayCatalog){
    if(!items)return null;
    const keys=[CURSORS_KEY,KEY,LOG_KEY,BAD_KEY,SETTINGS_KEY,HazzardReview.KEY];
    const stamp=[HazzardReview.day(),...keys.map(key=>localStorage.getItem(key))];
    if(items!==todayCatalog||!todayProgressStamp||stamp.some((value,i)=>value!==todayProgressStamp[i])){
      // Every surface uses the device's run and the current grades, independent of its history entry.
      const session=todaySession(null,stamp[0]),batch=dailyReviewBatch(items,session);
      const daily=todayQuestions(items,batch,session);
      const due=new Set(daily.dueIds);
      const ownedNew=[...daily.ownedNew].filter(id=>!due.has(id)&&daily.available(daily.byId.get(id)));
      const {answerFor}=daily;
      const assigned=[...ownedNew,...daily.dueIds.filter(id=>daily.ownedDue.has(id))].map(id=>daily.byId.get(id));
      const {done,right}=measure(assigned,q=>answerFor(q.id));
      const total=due.size+ownedNew.length+Math.min(daily.quota,daily.candidates.length);
      todayProgressValue={day:stamp[0],done,right,total,left:total-done,...daily.counts,overdue:HazzardReview.overdueSet(items).length};
      todayCatalog=items;todayProgressStamp=stamp;
    }
    dispatchEvent(new CustomEvent('hazzard-today-progress',{detail:todayProgressValue}));
    return todayProgressValue;
  }
  // Today's "Overdue reviews · N" line with its Clear them action; nothing when none is overdue.
  function overdueLine(n){
    return n>0?'<p class="meta today-overdue" data-today-overdue="'+n+'">Overdue reviews · '+n+' <a href="?chapter=bank&amp;review=1&amp;today=1&amp;bonus=1&amp;overdue=1">Clear them</a></p>':'';
  }
  function questionNotes(host,listen){
    let dirty=null,timer,editing=null;
    function html(q,requested=false){
      const draft=failedNotes.get(q.id),note=draft||HazzardPlan.errorFor(q.id);
      const {dir,lang}=questionScript({q:q.explanation||q.q}),he=lang==='he';
      const label='Note',value=note?.rule||'',tag=HazzardPlan.noteTag(note);
       if(requested&&!handledArrival.has(q.id)||draft&&editing===null)editing=q.id;
      const open=editing===q.id,id='question-note-'+q.id;
      return '<button type="button" data-question-note-toggle="'+q.id+'" aria-expanded="'+open+'" aria-controls="'+id+'" lang="'+lang+'"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-5 11-11 4 4L9 19zM14 6l4 4"/></svg>'+label+'</button>'+
         '<div class="question-note'+(open?' note-sheet-open':'')+'" id="'+id+'" data-error-log="'+q.id+'" dir="'+dir+'" lang="'+lang+'"'+(!open&&!value?' hidden':'')+'>'+
        '<p data-note-preview'+(open||!value?' hidden':'')+'><small>'+'My note'+'</small> <span dir="auto" data-note-text>'+escape(value)+'</span></p>'+
         '<div data-note-editor role="group" aria-label="Question note"'+(!open?' hidden':'')+'><div class="note-sheet-title" dir="ltr"><strong>Question note'+(tag?' · '+escape(tag):'')+'</strong><small class="mcq-error-saved" role="status">'+(draft?(he?'לא נשמר':'Not saved'):'')+'</small><button type="button" data-note-done>Done</button></div><textarea rows="2" maxlength="300" dir="auto" enterkeyhint="done" data-error-rule aria-label="'+label+'" placeholder="'+'Add a note'+'">'+escape(value)+'</textarea></div></div>';
    }
    function flush(){
      clearTimeout(timer);
      if(!dirty)return true;
      const input=dirty,box=input.closest('[data-error-log]');if(!box)return false;
      const id=box.dataset.errorLog,he=box.lang==='he',status=box.querySelector('.mcq-error-saved');
      try{
        HazzardPlan.setError(id,{tag:failedNotes.get(id)?.tag,rule:input.value});
        clearFailedErrorNote(id);dirty=null;
        box.querySelector('[data-note-text]').textContent=input.value.trim();
        status.setAttribute('role','status');status.textContent=he?'נשמר':'Saved';return true;
      }catch(error){
        const retained=failedNotes.get(id)||HazzardPlan.errorFor(id);
        rememberFailedNote(id,{tag:retained?.tag||'',rule:input.value});
        if(!HazzardHealth.isQuota(error))HazzardHealth.error('question note save',error);
        status.setAttribute('role','alert');status.textContent=HazzardHealth.isQuota(error)?(he?'לא נשמר — האחסון מלא':'Not saved — storage full'):(he?'לא נשמר':'Not saved');
        return false;
      }
    }
     const handledArrival=new Set();
     let notePlace;
     function toggle(button,open){
      const box=host.querySelector('#'+CSS.escape(button.getAttribute('aria-controls')));if(!box)return;
      const input=box.querySelector('[data-error-rule]');
       if(!open&&!flush()){
         box.classList.add('note-save-failed');
         return false;
       }
        if(open)notePlace=window.HazzardViewerPlace?.capture();
        else{
          handledArrival.add(box.dataset.errorLog);
          notePlace ||= window.HazzardViewerPlace?.capture();
        }
       editing=open?box.dataset.errorLog:null;button.setAttribute('aria-expanded',String(open));
       box.classList.remove('note-save-failed');
      box.hidden=!open&&!input.value.trim();
      box.querySelector('[data-note-preview]').hidden=open||!input.value.trim();
      box.querySelector('[data-note-editor]').hidden=!open;
       box.classList.toggle('note-sheet-open',open);
         if(open)input.focus({preventScroll:true});
         else{
           const place=notePlace;notePlace=null;input.blur();
           window.HazzardViewerPlace?.restore(place);
         }
        return true;
     }
     listen(host,'pointerdown',event=>{if(event.target.closest('[data-note-done]'))event.preventDefault();});
     listen(host,'click',event=>{
        const done=event.target.closest('[data-note-done]');
        const b=done?host.querySelector('[data-question-note-toggle]'):event.target.closest('[data-question-note-toggle]');if(!b)return;
        event.stopPropagation();
        if(toggle(b,!done&&b.getAttribute('aria-expanded')!=='true')&&done)b.focus({preventScroll:true});
    },{capture:true});
    listen(host,'input',event=>{
      const input=event.target.closest('[data-error-rule]');if(!input)return;
      if(/[\r\n]/.test(input.value))input.value=input.value.replace(/[\r\n]+/g,' ');dirty=input;clearTimeout(timer);timer=setTimeout(flush,300);
    });
    listen(host,'change',event=>{if(event.target.matches('[data-error-rule]'))flush();});
    listen(host,'keydown',event=>{
       if(!['Enter','Escape'].includes(event.key)||!event.target.matches('[data-error-rule]'))return;
      event.preventDefault();const b=host.querySelector('[data-question-note-toggle]');
       if(b&&toggle(b,false))b.focus({preventScroll:true});
    });
    return {html,flush,get dirty(){return dirty;},set dirty(input){dirty=input;}};
  }
  // A reference can be mounted again after the law or exam links arrive.
  // Each screen remembers the painted link in its own history entry.
  function bindSourceReturn(host,listen){
    const selector='.answer-sources a[href],.mcq-explanation a[href]';
    listen(host,'click',event=>{
      const link=event.target.closest(selector);
      if(!link||link.origin!==location.origin||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
      const question=link.closest('[data-bank-id]');
      if(question)HazzardScreenResume.keep({answerSource:{
        id:question.dataset.bankId,href:link.href,top:link.getBoundingClientRect().top-host.getBoundingClientRect().top
      }});
    },{capture:true});
    let restored;
    return (content,q)=>{
      const source=history.state?.answerSource;
      if(source?.id!==q.id)return;
      // The hidden original stays in the text index for saved highlights.
      const link=[...content.querySelectorAll(selector)]
        .find(a=>a.href===source.href&&!a.closest('.answer-source-original,.reading-source-former,[hidden]'));
      if(!link)return;
      for(let fold=link.closest('details');fold;fold=fold.parentElement?.closest('details'))fold.open=true;
      if(link===restored)return;
      restored=link;
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(!link.isConnected||host.hidden||!link.getClientRects().length||history.state?.answerSource?.href!==source.href)return;
        if(Number.isFinite(source.top))host.scrollTop+=link.getBoundingClientRect().top-host.getBoundingClientRect().top-source.top;
        link.focus({preventScroll:true});
      }));
    };
  }
  // Chapter lists, the Practice directory and sittings each have one question
  // surface. The router releases the previous controller before mounting it.
  function createViewport(parent,label){
    const host=document.createElement('section');
    host.id='mcqViewport';host.setAttribute('aria-label',label);
    parent.append(host);
    return host;
  }
  function mount(options){return HazzardMCQView(options,viewDependencies);}
  const viewDependencies={
    EXCLUDED_NOTE,KEY,LOG_KEY,PAPER_KEY,PLACE_KEY,SAVED_KEY,VIEW_KEY,appendLog,bad,badItems,chapterLabel,choicesOf,
    clearFailedErrorNote,crossHint,showCrossed,optionRowsHTML,crossouts,currentAnswers,currentId,defaultSettings,
    mountQuestionControls,drillTier,emptyLog,escape,excluded,failedNotes,generated,includeStandout,isAnnulledOfficial,
    grade,json,loadAliases,logAction,matchesLevel,matchesYear,membership,studyChapter,mergeLog,mergePaperAnswers,mergeStore,migrateSaved,
    newSeed,normalizeSource,onePerDecision,openPreview,optionOrder,persistedAnswer,plainText,practiceURL,preload,
    preview,bindSourceReturn,questionImagesHTML,questionNotes,questionScript,rawValue,readPaper,readPracticePlace,readSaved,
    savedQuestions,savedOn,readSettings,readStore,rememberPractice,retired,revealAnswerMark,revisionButtons,
    revisionStatus,rollbackAnswer,savedContent,sessionURL,shuffle,shuffledBank,sourceLabel,sourceLine,sourceTitle,
    standoutHidden,stemHTML,testAnswerCount,testEligible,CURSORS_KEY,todaySession,resetReviewBatch,
    todayQuestions,nextPool,NEXT_SIZE,publishTodayProgress,topicChoicesOf,topicName,validLog,validTestLength,validView,
    writeCursor,pick,servable,explanationSection,finishExplanation,
    get activeTrack(){return activeTrack;},set activeTrack(value){activeTrack=value;},
    get initialReloadURL(){return initialReloadURL;},set initialReloadURL(value){initialReloadURL=value;}
  };
  return {answerLabels,answered,measure,standing,firstAttempt,legacyCredit,answeredToday,dailyScore,attemptsLabel,gradesSaved,pick,inSyllabusMix,servable,unanswered,noMatches,unansweredToggle,questionMenu,shuffle,topicName,questionNotes,overdueLine,sourceLine,bindSourceReturn,summaryPassage,chapterLabel,crossHint,showCrossed,optionRowsHTML,answerOverview,publishTodayProgress,CURSORS_KEY,get failedErrorNoteIds(){return [...failedNotes.keys()]},get failedErrorDrafts(){return Object.fromEntries([...failedNotes].filter(([,draft])=>draft))},clearFailedErrorNote,questionScript,sessionURL,setURL,openedFromList,openPreview,LOG_KEY,BAD_KEY,emptyLog,emptyBad,validLog,validBad,mergeLog,mergeBad,readBad,bad,badItems,rawValue,currentAnswers,logAction,appendLog,persistedAnswer,retired,sourceTitle,SETTINGS_KEY,PLACE_KEY,validPracticePlace,validSettings,defaultPracticeSettings,settingsFromRaw,readSettings,mergeSettings,refreshSettings,readPracticePlace,rememberPractice,practiceURL,SAVED_KEY,emptySaved,validSaved,mergeSaved,readSaved,setSaved,savedQuestions,savedOn,revisionButtons,revisionStatus,mountQuestionControls,optionOrder,linkedOptions,explanationText,explanationHTML,explanationReviewHTML,explanationSection,finishExplanation,excluded,standoutHidden,EXCLUDED_NOTE,rich,stemHTML,questionImagesHTML,membership,studyChapter,readStore,sourceLabel,KEY,PAPER_KEY,FLAGS_KEY,GENERATED_FLAGS_KEY,validGeneratedFlags,SYSTEM_KEY,VIEW_KEY,validView,mergeView,MIGRATION_KEY,loadAliases,migrateSaved,migrateValue,currentId,validSystem,mergeSystem,validStore,validPaper,validFlags,mergeStore,mergePaper,mergeFlags,readPaper,preload,createViewport,mount};
})();

/* Answer-key anchors share the reader's range renderer and toolbar. Chapter
   marks, option order, explanation HTML and answer stores are never changed. */
window.HazzardAnswerHighlights = (() => {
  const KEY='hazzard-answer-highlights-v1';
  const highlightColours=['yellow','green','blue','pink','purple'];
  const empty=()=>({version:1,items:{}}),record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const valid=v=>record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,m])=>/^a[\w-]+$/.test(id)&&record(m)&&typeof m.questionId==='string'&&m.questionId.length>0&&['main','option'].includes(m.region)&&(m.region==='main'?m.optionIndex===undefined:Number.isInteger(m.optionIndex)&&m.optionIndex>=0)&&typeof m.text==='string'&&m.text.length>0&&typeof m.prefix==='string'&&typeof m.suffix==='string'&&highlightColours.includes(m.colour)&&Number.isFinite(m.at)&&m.at>=0&&Number.isFinite(m.updatedAt)&&m.updatedAt>=m.at&&typeof m.removed==='boolean');
  function merge(a,b){const out=empty();for(const value of [a,b]){if(value==null)continue;if(!valid(value))throw Error('Answer highlights could not be read. Saved data kept.');for(const [id,m] of Object.entries(value.items)){const old=out.items[id];if(!old||m.updatedAt>old.updatedAt||m.updatedAt===old.updatedAt&&m.removed)out.items[id]={...m};}}return out;}
  function read(){const raw=localStorage.getItem(KEY),value=HazzardStorage.readProtected(KEY,empty);if(!valid(value))throw Error('Answer highlights could not be read. Saved data kept.');Object.defineProperty(value,'_baseRaw',{value:raw,configurable:true});return value;}
  const items=()=>Object.entries(read().items).filter(([,m])=>!m.removed).map(([id,m])=>({id,...m}));
  function write(value,keptIds=null){
    if(HazzardStorage.blockedKeys().includes(KEY))throw Error('Answer highlights could not be read. Restore them before saving.');
    let out=value;
    const liveRaw=localStorage.getItem(KEY);
    if(value._baseRaw!==undefined&&liveRaw!==value._baseRaw&&liveRaw!==null){
      try{out=merge(JSON.parse(liveRaw),value);}
      catch(error){HazzardHealth.error('highlight merge',error);throw Error('Answer highlights changed in another tab. Reopen the question.');}
    }
    HazzardStorage.setItem(KEY,JSON.stringify(out));
    if(liveRaw&&localStorage.getItem(HazzardFlashcardReading.KEY)){
      const before=JSON.parse(liveRaw).items;
      HazzardFlashcardReading.askKeep(Object.keys(before).filter(id=>!before[id].removed&&out.items[id]?.removed&&!keptIds?.has(id))
        .map(id=>HazzardFlashcardReading.highlightId('bank','answer',id)));
    }
    dispatchEvent(new Event('hazzard-answer-highlights-change'));
  }
  function setRemoved(id,removed){const value=read(),m=value.items[id];if(!m||m.removed===removed)return;value.items[id]={...m,removed,updatedAt:Math.max(Date.now(),m.updatedAt+1)};write(value);}
  let answerHighlightView;
  function answerHighlightViewAPI(){
    return answerHighlightView ||= HazzardCreateAnswerHighlightView({KEY, read, items, write});
  }
  const available=(...args)=>answerHighlightViewAPI().available(...args);
  const regions=(...args)=>answerHighlightViewAPI().regions(...args);
  const selection=(...args)=>answerHighlightViewAPI().selection(...args);
  const saveSelection=(...args)=>answerHighlightViewAPI().saveSelection(...args);
  const eraseRange=(...args)=>answerHighlightViewAPI().eraseRange(...args);
  const attach=(...args)=>answerHighlightViewAPI().attach(...args);
  const notebookItems=(...args)=>answerHighlightViewAPI().notebookItems(...args);
  const edit=(...args)=>answerHighlightViewAPI().edit(...args);
  const restartAtOne=(...args)=>answerHighlightViewAPI().restartAtOne(...args);
  return {KEY,highlightColours,empty,valid,merge,read,items,edit,restartAtOne,setRemoved,notebookItems,attach,available,regions,selection,saveSelection,eraseRange};
})();
