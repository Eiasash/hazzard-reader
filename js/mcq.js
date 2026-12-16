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
  const RETIRED_IDS=new Set(["mcq-003df542504723d03e5ab24c", "mcq-0043337e9c0bca7adc89fb03", "mcq-00a1be37688c4a0104ed9956", "mcq-00e8dfdf8adec2ded435f657", "mcq-011b81390bb3ca8c7a1bed3e", "mcq-011ced50ff0e95a7c2d36b7d", "mcq-016ba95243f25437f3561de9", "mcq-018b194a17841693760716bc", "mcq-019bf231802c4f0babcf3e65", "mcq-019c43c6ebe37568e7367e39", "mcq-01c17db4a14a6e209b399667", "mcq-020258394fbf005c90b207f0", "mcq-0205b1818b1d0b15aa65d501", "mcq-02092e35bdf82a72a2b6c074", "mcq-0241d86371066f2a7f28bccd", "mcq-024e07e2ff08e1de62ff6a0b", "mcq-0255d1badba8f77e3345832c", "mcq-027eec91f0682e861b012f93", "mcq-02827a86adff1a68480419d1", "mcq-02b149504ce27c8218f4a7db", "mcq-02e3654d2d0a63b1ea1c432f", "mcq-032c73e95591673197a5007b", "mcq-035772140143b94b98a3cfcc", "mcq-03581b2dba5cf0b2be22dcc9", "mcq-03a003d35ba1cb0888bd3d0f", "mcq-03a616b77bce4eefed0cfdba", "mcq-03b41c59eebc4b38bd83c8d4", "mcq-03cdb2c0087e37ebed0c89f4", "mcq-0423ebcb53694bba705308c1", "mcq-0437c345ef32ff27314bb684", "mcq-044911d4e0837ea15be57ab6", "mcq-044adce1ccbc0cd4f9528a17", "mcq-047872f11d6b27f692e785e8", "mcq-0483a63db9279ee11472c648", "mcq-049b9ddc025b8cdb42f9eb0c", "mcq-04c0b93c708b6a1b6016d089", "mcq-0574f29db59c704f0f36bbcd", "mcq-05c64e75919f686dfa64acb3", "mcq-05cff8fb74ea0d99a8f60776", "mcq-05f1b030e0f7fa39a384ad67", "mcq-0639559ae1891f3f17ee8276", "mcq-06656398df251c8ba9940e5c", "mcq-06686a5c7dc4ec3d4dc6d195", "mcq-067b782148f32091ea2a73c0", "mcq-067b803158962107e24ec816", "mcq-06a15a9053f355094b929a71", "mcq-06ca38fae66a4965da4e01c2", "mcq-06cb5b53833154f2aab66149", "mcq-06eb7c888b7fbd274ee0b511", "mcq-06f30c939a733cf53bdaa2b1", "mcq-0708b1db4e0f3018e13ced7f", "mcq-072b59baab204ab328efd569", "mcq-072e464ecf2e61d67f8d2df8", "mcq-07366590cb40ed0c2a9415ec", "mcq-073b9a7d0bcb3934f98309b1", "mcq-075934150905206a93ff7f1d", "mcq-076a54af383d795f6c9ef935", "mcq-078d163729e42db65d9faaea", "mcq-079f632fa35e9504ff8b3163", "mcq-07d656d350160581b0bc7267", "mcq-07da7728ab49ee4436db6558", "mcq-07e47cfa5ea92afee35500ce", "mcq-07f49430eef5b1b8db3963c9", "mcq-0800b04c02118b4748444946", "mcq-08180ce1951d787e895cecee", "mcq-08365612ee9cd565c6be52ce", "mcq-086c767be96c97342c49f60a", "mcq-0884007ae8356510bd19935b", "mcq-08c9622c0bf583383adcfc8f", "mcq-08f5833539b1c0810cbdd594", "mcq-0910e10fe1a100fe8f4d8c25", "mcq-092b01622f9cfa79a6df814e", "mcq-0936527a457777a6474e0b39", "mcq-09631bf3bd38998043114719", "mcq-09875ce7a5b2918984b251b9", "mcq-099021fc47a1b34486d645da", "mcq-09af6a3a8dc0f959c384de9e", "mcq-09b7aaaa8e7485ef4a35af04", "mcq-09cca39e41aefaed9c1a48ed", "mcq-09ecca0e1748ff46c7421680", "mcq-09ff26e2548551d17575e9ed", "mcq-0a525a13942e8f80b25d8a37", "mcq-0a63208e45116303a0b0cff2", "mcq-0a7aedd5886827aad9858504", "mcq-0a7fe4cc1d911f141cb4b9a1", "mcq-0a9a98cbbbd14900d4d96664", "mcq-0ac39e58767706e8c11aeecd", "mcq-0ae873b6b487cff2c570ddef", "mcq-0b42c26088729d1e1829b430", "mcq-0b4352830f41f6f12b4d704c", "mcq-0b6c7e93277203f52ba30f50", "mcq-0b731ec6d9542ae175664a94", "mcq-0baab030e7e3a28421bdef82", "mcq-0c3ac7abec26c56196d44d46", "mcq-0c439d579cf3c7509a125eb2", "mcq-0c5cda2a5fce0756ed45bda4", "mcq-0c729c0be03c0ef5873d498a", "mcq-0c7572bec4ab66d8216e7a24", "mcq-0c7f277cdeb1d3324e6adb52", "mcq-0c9eef2380a8c38cccd2068c", "mcq-0ccb63b2ae3d5fe7b83bb2d4", "mcq-0d156c081c78a3384fdfdbbc", "mcq-0d3ff64837468b8681ddccff", "mcq-0d6283b336c45ebe8a92dd4b", "mcq-0db66d726c69aed4c6b06f46", "mcq-0de6708ff9a20447ed9eb748", "mcq-0e015d5218bea2dce9d6f10e", "mcq-0e187820c91518e1eaa80a7c", "mcq-0ee1b103f817cb1b72fd6e9e", "mcq-0f5980839fdcf9136b86fb63", "mcq-0f5a41d1ea056cf046c126a8", "mcq-0f5bf3163ae7ca048878ab63", "mcq-0f75891e9431555b7ea18a0f", "mcq-0fa00a8f796ce4c97bf76804", "mcq-0fb9bd3ad0d3997b5d1cdce4", "mcq-0ffda5fbb58a859d45f59ae2", "mcq-100775ed9eb4405b96c26b09", "mcq-102cef1e35d3e44e59263267", "mcq-107db33e84e857a2be683abb", "mcq-108710a411c075b8f3b7c054", "mcq-1091a39a2636fe2919d1d33c", "mcq-109fa96a0d117204c9db7536", "mcq-10aee667f25186e559ba92e0", "mcq-10bc20a4b3e62d564265ed59", "mcq-10df7b76df38a9f088ca263b", "mcq-10e277586d2f7f61487d08fa", "mcq-10f85fde64ba6e17b04ea2a8", "mcq-1106311276143090e0b74e3d", "mcq-114d84d5185ca57f4f24a638", "mcq-1180d8664f752154e426285e", "mcq-11884e96f90bdaf5abe9d0b3", "mcq-11a2da2e1060f41a17b455c1", "mcq-11b89f9ee7baabeb63d636f5", "mcq-11cda3cf800da67d87b7ef1e", "mcq-11e41b3874eda173c1930b02", "mcq-11e4b9245efb818043821053", "mcq-11f7760f74a17a690a0d1e38", "mcq-121b54b84e5152a02d33094b", "mcq-122a35d89cbbec2b69ef832f", "mcq-124040914d2712ac47b96f03", "mcq-12437577054c33cb761fb035", "mcq-128dd7b51db5c96a286ad396", "mcq-128e49cd60a18dd603a134ce", "mcq-12b8aa5338b50073dca71578", "mcq-12b9901d01a57dedbb869a4d", "mcq-12bd8ee2ecd178423b7bd568", "mcq-12f8a64d8a827822b6bf251c", "mcq-130d97e08ddb84a7858b4c55", "mcq-132a584ddad9368452ee348c", "mcq-132cf18f1b0acaa5173922fa", "mcq-13514005c83572b10ee7cebf", "mcq-1369d752a8d6eb710ba7456a", "mcq-138f1df2e5be3c80cb55da87", "mcq-13a7d29971cb81a3796a0cfa", "mcq-13dc12aebec1ca1a2987f8f4", "mcq-13ec837d5d1d2185d165b744", "mcq-13f30c54ab63d49ea532db5b", "mcq-13ff254c43952e57fd220faf", "mcq-14260956468e56fb0815f246", "mcq-145e8d308d7937d4cf434395", "mcq-1487b5a055074c18b7ba2b22", "mcq-14e2e5ff163e497053d7130d", "mcq-15142225fb5ca6eeb04bb829", "mcq-151811777aa6d8fc1d73e022", "mcq-15662ea47a3077f0548b2025", "mcq-157319991f08ddcb9d1741df", "mcq-15e4b324e152d5041f2781f1", "mcq-15e9e6b1e24e4daeeb1348c5", "mcq-15ea94d16929e03b4b264647", "mcq-15f38bba608551a1f0bc68d7", "mcq-16253441c6ce561017d66b24", "mcq-1662fcc9226a1cc06b398ce0", "mcq-166be3b73db14d0ce72d24ad", "mcq-167c54147a59377a5c44e00a", "mcq-1713fbe09c6197c58a52889a", "mcq-171d55a1b9780c3feea91567", "mcq-172e010307a4df5e5c6e9d8c", "mcq-1746223bed498785265bad88", "mcq-1757f3810b8eab8a8da3bab7", "mcq-175ac56cfe5d87f88aa8450c", "mcq-175f3e5f8a2163155d81bea7", "mcq-179c5a3ea34d2972caf0d390", "mcq-17f09ffd3c364a6152215ab7", "mcq-17ffdb5005ad7839e6702175", "mcq-18092a3abbfdda5f808f7057", "mcq-18886f370d65f0a16761b09f", "mcq-18c8f8083b8ccb94cbfd397a", "mcq-18de930f3abfdec1027fa5a9", "mcq-18e6cc1491ac1b1ca673da7c", "mcq-1904407ac923c5e35093bc75", "mcq-19128471fccacb87ec9849ba", "mcq-192bd428f710a6512c6e3fe5", "mcq-193057b77e1f7e15b1cea8b9", "mcq-19448448e1ea7877cf2cd77b", "mcq-19759f76896b95f89f613959", "mcq-19ad34bdc28aa3fc70e9218f", "mcq-19cb2ed05f8aa844824c810d", "mcq-19dcc9eabed1b98856ee8e26", "mcq-1a2a9050f1fd186c671da7c8", "mcq-1a5043271168d2731eaef882", "mcq-1a6dcd99065d7368127df657", "mcq-1a7e15032e5248a513a9e2a4", "mcq-1aa1c72fb1e52f02bb95e515", "mcq-1ac57a39976ba790688f74dd", "mcq-1adb6772dae7443482a4a8f2", "mcq-1af78560668dcce3a6adcb18", "mcq-1b00c327761416530dfd0834", "mcq-1b1d9482fdca9627c5b97eb8", "mcq-1b52c8226ecfa5f2da415513", "mcq-1b56b84af008e47a3ce54004", "mcq-1b5aaea9870fa9484f30fc4c", "mcq-1b6958a79776ebfc0e884b1f", "mcq-1b82616ec9cfa4ffb0199f9b", "mcq-1b8747bd66b1e112f9580d7e", "mcq-1b9831890d95d3849fa8e62e", "mcq-1bb58ede597bcaa0792a5057", "mcq-1beb6d0b3c8c582ec4890d73", "mcq-1c41bd6a784295d55f4c2596", "mcq-1c4460dbe69d87593585bd76", "mcq-1c5c51979a3ce1b7c7e703b2", "mcq-1c69561009a2fcdb333a6516", "mcq-1c76049927365b2af4fa3ab4", "mcq-1cb99f3372af2cc90f4f9375", "mcq-1cb9b7f26f3efa8731170c76", "mcq-1cdbd275e00eb6187edba2c7", "mcq-1cefbbe1c52a1fadf2b84188", "mcq-1cf75eee32c2e9c0fc2bdf94", "mcq-1d4fc70101c88cd2cefb9e42", "mcq-1d532762783fa5e69c92fb9e", "mcq-1d9d2757aa767e1e3c5e13dd", "mcq-1dd24ddb96fdffc26b98b47f", "mcq-1dd68d81b4d7c7efcc436110", "mcq-1dda8a54c41ef7f5ca32faeb", "mcq-1ddc50bfa3b003af159c5b41", "mcq-1df325ff4c186be6e976cada", "mcq-1e0e68d8661ceead80e58999", "mcq-1e199ab7c7993fefc6b2c1bd", "mcq-1e20f142e772ce8c1d16bad8", "mcq-1e2f660a8f24dc47da64bfb1", "mcq-1e7a4a038ac93780bbb9f1c8", "mcq-1e92e8bd99f0a4ec2c2b1435", "mcq-1ebb77982c5c789ab11dac6d", "mcq-1ecd3e443c6301b229e7ffe1", "mcq-1ef9317d38505c47a9f03c80", "mcq-1f34f9ed1241e5a03fc48961", "mcq-1f4c6d00d1ad4b29ed9592a2", "mcq-1f671ed621d2dad16c2b9289", "mcq-1f748c91c80b85449c4e7221", "mcq-1f7a97c4c65a535d6b4ca620", "mcq-1f92ab765d4715b2aedfb521", "mcq-1f92adb433d6d5cfc18e09d5", "mcq-1fb84550cc1fe00a7872eae9", "mcq-1fbcb602f560b99a272348c4", "mcq-1fc84a4bdb8e710663e8bccf", "mcq-1fdb2c938fb390b33dde674c", "mcq-1fe592ff3546753d251deb09", "mcq-1fedbad3de1497edafbdec95", "mcq-1fee4daec71777346e589718", "mcq-200f8271168f1ad2caf96ecd", "mcq-2012c2ba106e6203cd6dccdb", "mcq-202c9d1be1d71e51fa740ff4", "mcq-20720facc0f100136614f57d", "mcq-2076d53fe2af0cc1e467bd65", "mcq-20839e2fa3d29a84ad165fe3", "mcq-20a89ae728bfd48aa37c408e", "mcq-20aa9e61c557a58476dd4f69", "mcq-20be0cad52ddc8e488192bbf", "mcq-2104f7bc0e98089cbf014728", "mcq-21255ba4f39019f88b3f3298", "mcq-212b643daa9c591d6cffc1f9", "mcq-214447d92b5fd3a1ce1f161c", "mcq-216650f81296a63ba9925623", "mcq-21f98b80221ab1624394b3af", "mcq-221d562c5778790dfd5d51c6", "mcq-22486e780d7f2a66a6643d66", "mcq-22606525c0561b696fa074df", "mcq-226cec57f8af00dfe499988d", "mcq-22add5c67f16d2a1ee22a932", "mcq-22cb88db6b8da06a14b32518", "mcq-22f8c245f3b416b238fa20f9", "mcq-231153cff5b5f6797587385c", "mcq-23225100d7af2663de6c634f", "mcq-232500acc79e4801824ae2c1", "mcq-2332670d03255247e87aab6f", "mcq-2344ac2b4c802ce290f8a8ee", "mcq-238976b0d84f94072a9bf892", "mcq-2393582b6c9f358e6953550a", "mcq-23973a673bff6e4a4c7e8ff3", "mcq-239deaf53621452949dbb2f8", "mcq-239f0c13003ce65b950cb76e", "mcq-23e16b74e399fe7c9529549d", "mcq-23f1628c6b13d75ed44b6a1c", "mcq-24035f6c3672c526016bfab8", "mcq-240525f04ec8fe2e72e6f4ae", "mcq-240bed57e5189df3d1b894a7", "mcq-241cac70dee6479d4651d0ce", "mcq-2423d6b9a2333827a32b768a", "mcq-24708eb889f8e79b0cf750b4", "mcq-24929347c42da5c18dc20d1b", "mcq-24d4d1429ff810b9501a6ae3", "mcq-252987fa80b3a45ea037b3f0", "mcq-254179300c957a87a5de164a", "mcq-25681be46ac5407bac11f90b", "mcq-25a3cfb480a95737d41273c0", "mcq-25aee1b1318022a61b08a2b1", "mcq-2636e73060fb248ae3e7e447", "mcq-26492f4aaff827305fe130b1", "mcq-26b316cf31246cfdd5bc251a", "mcq-26e303047c1894da49ab7cca", "mcq-26e987c8c112a6aed081ad07", "mcq-270d9e24eaa092fb4e8c6184", "mcq-277116b7402900be3437f4f3", "mcq-279699f705a7b77a9d432713", "mcq-27c9522f7399889d7b6d97f2", "mcq-27cadf3e39a9e3b7070f768a", "mcq-27d446a009f90d6b570f2385", "mcq-27d8627caf39680c0159582d", "mcq-27e316127dcfe899105c52d9", "mcq-27f42bd3893f5bfa6ac52a5e", "mcq-28be1a814555faa576b30703", "mcq-28e457d4f16219602ae4dfb1", "mcq-28e79ddab051fe22e8829584", "mcq-290c43cf994ada46465582fd", "mcq-290d5c9089628e6abf7b00fc", "mcq-291a7496d603552cc0659be7", "mcq-29286c7a60c8b5b4c3ba9a4e", "mcq-292b3f8dcfa78994f0f027c3", "mcq-29374aa399111adecb2de4f4", "mcq-294074d4db64acc1db8eca03", "mcq-2944643c19b03e364c11998a", "mcq-2961ab141bd6904c88604874", "mcq-297cd16d5eed4803566dd525", "mcq-297de37cd362f188128ff70f", "mcq-297fb7e6f60e37619a03938c", "mcq-299d95c688a68aa2fd13b7e3", "mcq-29b376657542560d39ffc253", "mcq-29d1610e0d1e89ee622a6512", "mcq-29e39f7543975951b910a29a", "mcq-29eee3580e370c3cc663301c", "mcq-2a07ceac01397e535007d327", "mcq-2a0e19fa9b6faf6858428b34", "mcq-2a4c68f31cedfe50694a3c34", "mcq-2a4c7ca09dd04d146cd757bf", "mcq-2a5da1aea3373871c9914e14", "mcq-2a927a2b28e1db554502dcbd", "mcq-2a937050d9430d7a30da21d6", "mcq-2adaf9f02ab22b76cfbad1a5", "mcq-2add56eb54fd861e25cbd62c", "mcq-2ae48a5cfa3e3bd8c750803a", "mcq-2af0fcece52979e03ebcf2eb", "mcq-2af37f8ea0870e86fe1d9bb2", "mcq-2b057944259328001d2b7de2", "mcq-2b4b6a24ee075c661b8800bf", "mcq-2b7d7493404db72046f6b326", "mcq-2b9faca41266fa8637eb4145", "mcq-2ba6ccd180e74453d0fc3a12", "mcq-2bc8f21f12f9228d04184c44", "mcq-2bed66a9f4bd0f30edcd5889", "mcq-2bf2b1712cd89c87cea24969", "mcq-2c0594cb1875dcc3a11e9cd1", "mcq-2c112419b704cf2ee7c61fc6", "mcq-2c2087b8c57fe33b61f9f600", "mcq-2c22c80a233016c4f24d036a", "mcq-2c32261ed5835ce2063a472a", "mcq-2c327c2b9f89ad81edc2adb4", "mcq-2c468ebb49f79d75b150a1e5", "mcq-2c471c5ace2ff4189d1189e9", "mcq-2c48b29093c759936bed1099", "mcq-2c49a4dffab46a1cb60625ab", "mcq-2c4fb1f7582ee0571a352d4d", "mcq-2c66437d2d774e0036d35b6e", "mcq-2c7ed7e923f67b667f415dfa", "mcq-2c97cfa8e17ba9d561302b60", "mcq-2cef2890bf4819f38e726a26", "mcq-2d03103be22d550a444387a1", "mcq-2d2136158de144580f0bb96e", "mcq-2d2a3e491eda7c4fad54221d", "mcq-2d2b4bb34cfae0efada67129", "mcq-2d619e53c8421324d0d3abdb", "mcq-2d65bf9ed7713373bf98c511", "mcq-2d8aa35ee196981ece680c59", "mcq-2d94e7e816faf3fad522cca6", "mcq-2daec6b183c150d047ebc1a0", "mcq-2db46543a4a6c16f79a087c4", "mcq-2dd76207e83e7e217c487c55", "mcq-2deb2b89be8bf4225f4a13d5", "mcq-2e096d46583b1e6af688e007", "mcq-2e36238dd4f16c28277ae84c", "mcq-2e8af180d92f33f1fe3d58cf", "mcq-2e8fc0eac1e23a8f562d32b3", "mcq-2eb4e898f5ab33b794be4b9d", "mcq-2ef31d2fbe6112c80bee5926", "mcq-2f01bc7a4adaf43dd22d7f4b", "mcq-2f3031e84498cec76f67ede4", "mcq-2f35114412a857cf7d40011a", "mcq-2f3521ffb3d82879cd5af8d1", "mcq-2f3f9785db3b19cfac68e4ef", "mcq-2f8da343ae2ab11feac7d2d0", "mcq-2fb468c34a135e8ff668c304", "mcq-2fd2e00cfbe34e92b1a69a72", "mcq-304ceca59a3527f9b1f4d802", "mcq-304d07b97dc69cf60e303e38", "mcq-307846f82150c210c121d51a", "mcq-307beeb19c1f1582a68bc404", "mcq-308fd50fb061d108ca145814", "mcq-30d222e604f14f9fad784550", "mcq-30ecb5c060a368fc90b7c34f", "mcq-311c94117f86c61caaf32188", "mcq-31865cb5766d4a185cce417f", "mcq-31a84fcb755720d45baa7609", "mcq-31abbe68c0111e3db701578e", "mcq-31d18de0c1bfdd53fc7c4ca3", "mcq-321439623b418bc450fb8b55", "mcq-32215785006098654c6df570", "mcq-3226129e4f9699fe6e5c0692", "mcq-323b7b202fe7ec1b76849314", "mcq-324aaddf5d174fe7d11ea783", "mcq-3254a71314d6ba2bdffc5d95", "mcq-32a85d652e7e14aed8c2b61b", "mcq-32ab39584072284434f99951", "mcq-32e48af2b1b5a85f6a938c78", "mcq-32ed31ac0c3e6e1a02ebb459", "mcq-332e179ef4869ea847dfde93", "mcq-3339f98935452011d91a2a0c", "mcq-334be4db216745567fa1d574", "mcq-33556e3a482db3d663e9bde5", "mcq-335b993e94e42f98c779df5a", "mcq-3398a54d81e08867dbc745b8", "mcq-33a78eaf885e79ca9ab5e86e", "mcq-33b2607c45a40679721f3712", "mcq-33ddccb3cf8b212727819548", "mcq-33e2e6751cf1220a00249cc4", "mcq-33fce0b8352c1e237b921cab", "mcq-341d89eb32fc5d9949e2c9cd", "mcq-3430cf83510631f5f2114bf0", "mcq-34337a8c30021c8cfb10d7f7", "mcq-34555027cbb77fa331778a7c", "mcq-34586eb54c92e78d40ca0e18", "mcq-34618eac504d1739b6edc0ef", "mcq-3462be8dccf6239d0781a619", "mcq-348f5fb8c70f82abee8cff60", "mcq-34d78b6dfc152c0380cb3d7b", "mcq-351051e31738fe675509fe2b", "mcq-3529bd37b042159da11d46e5", "mcq-358204ced562a87cc3b81820", "mcq-3582ecfafbe5296673bbc430", "mcq-359a58eb343d9ef838466c24", "mcq-36398f18627f0a9a8af1ea42", "mcq-367c9917f42ad2586ee40196", "mcq-36aba4286d58157915b3cd43", "mcq-36b35f783301b665a70857c4", "mcq-36c6ae75e01c7b34ab35e0b9", "mcq-36c8f8e1e87089d21c98df98", "mcq-36d1ab9f95bb5af2bb837f7a", "mcq-36dd0fe8fa53f056663ea22e", "mcq-370358ac4838e92e29455dc7", "mcq-371bf418e3f805a360d5f82f", "mcq-374521537c9b1f32761af379", "mcq-37766d153852fa3d12cb4d11", "mcq-377694c344f2e388d776ad70", "mcq-37929706ee744a72d261b8da", "mcq-37b319d5146d3ff138924418", "mcq-37d1f2edd35d2d25f28ba507", "mcq-37df62c461f1127ecd213677", "mcq-37e29b5360fa61e9a8319888", "mcq-382039eaefb2f64413fd88a1", "mcq-38291965ee27947e59371896", "mcq-382c66016bffc8f3dafa9f37", "mcq-386cff384983a5c144230345", "mcq-386edba9319be2be58bedf98", "mcq-387917d4060a5205b0e628ea", "mcq-389cf25ae7101b58b6b3710a", "mcq-38b0fb37bf8a68c1700f2d2d", "mcq-38bc0abf7bc576c5c5482c6c", "mcq-39091ccb6e82bf72c540f1d0", "mcq-396bf7d502bb917e6cdd6cc8", "mcq-396d8ddd14c8a2986874a6b8", "mcq-3986d2ed32cc52ce59192192", "mcq-399e93505b020503a5024580", "mcq-39a18732eafdd451f0c60cc2", "mcq-39cc1296c8564155a855e822", "mcq-39dfcd43e2048d61f5739915", "mcq-39ed22fff0edfe32241fb20b", "mcq-39f070cf34c2f6e0e9b2eff0", "mcq-39f1922a636abdbff1124e6e", "mcq-39fd4fc12f01763818549a05", "mcq-3a3c3bbd295dc7403fb83e30", "mcq-3a5fe1d3bc9cdf3e492d1d3b", "mcq-3a9307f8035b13b33778beee", "mcq-3aa4068599e84cb1fc02b213", "mcq-3aba93c29db34182c39cdd92", "mcq-3adc42b55ef9e3f0d29e014c", "mcq-3afbf0f9b72106238069c283", "mcq-3b15b5492eb80edf35e167b2", "mcq-3b20d76df450c9e9db11a8e2", "mcq-3b23778db7877589c10a51b2", "mcq-3b5b33f466553786f738f776", "mcq-3b707bc106b0c87645cc3409", "mcq-3b739e5674dffc8044abd0f4", "mcq-3b89292b0c725e41fb873a46", "mcq-3b97a125f61107a4640a8723", "mcq-3b9be98ef66dbae9220055ea", "mcq-3bb339d96a792c347a0e22a6", "mcq-3bb9709044e55b018d1b2ba0", "mcq-3c0c33108b39c507fcdbfd72", "mcq-3c6da8103860b1ef497a82b1", "mcq-3c86544c1ed49aa9fd400e79", "mcq-3cb90368c2ed36db8f6675e3", "mcq-3ce0907aae9ca1d614528b1c", "mcq-3cf6e8993b9b9e495628b007", "mcq-3cfce787a6e095f6e2d93066", "mcq-3d0c0747fbbcc2d1999b0280", "mcq-3d122d0177461a71f867ed63", "mcq-3d61a14b4b507a2f39b1f914", "mcq-3da5e065e49503ac52e8f4d8", "mcq-3df5cb7b6908f625553110c5", "mcq-3e17551c9e002f5e0f1e7837", "mcq-3e3afe020cec64ccd6185595", "mcq-3e4c8e7aabe63fcd93c6fd9f", "mcq-3e7c62d9b62210466487aeee", "mcq-3f0d56ec264d78fea490c3f6", "mcq-3f443ce1b1615ff04b99701a", "mcq-3f4f49d3d1e37d5e167f4d08", "mcq-3f5e94cfb742e5dbffbcb894", "mcq-3f72a8fb278ef7298db5ee05", "mcq-401b01ce02c31c9f05cba4ae", "mcq-401fbc2cfe7b6b0384e9cb1d", "mcq-403e694b6080f71c890858b4", "mcq-40559ed4acb62c9fbd2e6954", "mcq-4098cf08461f5604a264a7c6", "mcq-409999995780cb3cbf4f12aa", "mcq-40a278c2ca348a2462a46e2b", "mcq-40b47298ce126cf107bce372", "mcq-40b800772ec144cc22872979", "mcq-40d91b505827133efd42bc39", "mcq-4116f9ce3900b9d2de2af20d", "mcq-4130caecc91ecec539928996", "mcq-4144f7fef9e166f1aa853a6b", "mcq-414f1da9fcb637619f336184", "mcq-4162329a24c5d4d93d83a17d", "mcq-417c50d8e439e3719d4900eb", "mcq-41b6cfbb5f00d9723f82dc0a", "mcq-41c089161cde914a7ce2055f", "mcq-41fbbe7385e4a123c7bc4926", "mcq-421b735537b6934677c07f94", "mcq-425a06381c115aca13c7457b", "mcq-4293bc4cf7ea2b3fc5d2e92f", "mcq-429636517dfbf24b6fcc5962", "mcq-431cba0aed5b64580ab9bb57", "mcq-4329469d273f6fae840602f5", "mcq-435e17124a7e6a1e7ea7bb0d", "mcq-436c899e3720649337c99663", "mcq-437446d00c520969f2909fc0", "mcq-4383c4d92923a12de298515f", "mcq-4394b21f800c800b96ce6ab1", "mcq-439d51efbe2a3e1bc488ba94", "mcq-43a1ec1081865e82416395c5", "mcq-43b2e36dff5fcd64421969cf", "mcq-43b588efee960c25bf9923bb", "mcq-43cb5bf2bd92d208aafa06e4", "mcq-43cdf6bfe14c4149035f2e7f", "mcq-43dbf3918db7a3c77c56215b", "mcq-440cd2e3cbcf2a39799bd7f2", "mcq-44107c26dcdf331dfecf57de", "mcq-441d85d95d4bc133bc780392", "mcq-444202d94c587743ff35b85f", "mcq-44424fd3fa3d99d619cf2cc8", "mcq-44460bf756cebb943172c145", "mcq-444c15e90f9f516f44875745", "mcq-445940e74ca4e81988f72948", "mcq-446853f7fb95a67ef209c02f", "mcq-447146e3fc06d4e1827a574d", "mcq-448cf2b25c0adb298bf26ef6", "mcq-449c9723e6df2dbb2903b1df", "mcq-44c394a12508a38bc52abbe3", "mcq-44cfc0ff9afcd8493db95c8a", "mcq-44dc17d1140d56c67beb1fed", "mcq-450e96358cf19520498e3e31", "mcq-453679806d37805bba8efac6", "mcq-4536b386e694ec5e7445cb80", "mcq-453c3346831ec3598d026dce", "mcq-453f4446cf8810d40ba4d8dc", "mcq-454342f7a604a563273fa8fb", "mcq-457cc41a43e7f6668b933c42", "mcq-45faa3f3aed45862274c9663", "mcq-45fb2d23f4ada7929592ed6a", "mcq-460e60d9dc77b2d5eab3ec24", "mcq-460f7fbe47402da945338ba3", "mcq-4622c89ed67ad52082279134", "mcq-465a1afd6cb544dfc2a096cf", "mcq-46735a85cf925e26bbfb4e42", "mcq-46b10ce537ab16f13fffd0bd", "mcq-46bb414460c9431d45edb263", "mcq-46e08d5861d37eee70f8426c", "mcq-472eb2e49d3e76b61a07f4f2", "mcq-473b9b1e1e9390c25646d296", "mcq-475269ffe6e67d4223caa928", "mcq-475d55489a3edf657215b9a7", "mcq-479f02e240b1414537859b1f", "mcq-47cb073e7ec63afa3fecf5b9", "mcq-47cdedc63539ff9d8d2a3bc2", "mcq-47d7e6a20d24afe3ad835297", "mcq-47df7316230f41fb11829ab6", "mcq-4827231590cc62707e82179d", "mcq-482ed7152689655c9f5342fb", "mcq-4836517560af31775ad04d18", "mcq-484a920a9e33e7d1c27de3f3", "mcq-4857b85b76b5273792d9ff6b", "mcq-488332877112c75a8b857221", "mcq-4889bf7b9c2c5fa51f8866b3", "mcq-48b235c250ea4fdd4d7d357e", "mcq-491e8548e27bbf805f604686", "mcq-4984f7f1c3a21e7dcc93c8e2", "mcq-49ade5a487be7b8d9bb51b93", "mcq-49b603014f15895d0d5ff667", "mcq-49cc0543456718a3076c6045", "mcq-49f05f201b4a7a99d96f7451", "mcq-49f9bc8b8ba1e521b4dae661", "mcq-4a11b929d46bfd173edb176d", "mcq-4a2246800c0492bb636e98eb", "mcq-4a3a9bd5001c822cc0c585fa", "mcq-4a56c336f5d25fca7fd189bb", "mcq-4a5f2e2fe73a428e58bbc3e5", "mcq-4a88c16b412c76ff13adfe0b", "mcq-4ab14df0d6eff3e415673014", "mcq-4ab74ae195b78587347b46ba", "mcq-4acca828c6c0c0e4ee310c67", "mcq-4adf25ce6341971ebdd52dc8", "mcq-4b12b2b09f6a219dc0a66d76", "mcq-4b20db3139e84fcad438c0cf", "mcq-4b355a2a4e2a3664bc72e956", "mcq-4b405ad0b8b9e6d303396828", "mcq-4b42c4c63da8f2b01ef453f6", "mcq-4b596b9b45143301d1dbc87c", "mcq-4b779c7432ed1777f8789ad3", "mcq-4b9f0d652390101828236bdb", "mcq-4bc455efd05c6f1c86df64a8", "mcq-4c2ee2825cbcf68bad92c734", "mcq-4d406022d0534bc6e37cf63b", "mcq-4d5ff3bcf9013e5abdd0f284", "mcq-4da6fb9bc45aae6036dde3f5", "mcq-4ddb6f1e084bf59c888d1663", "mcq-4ddef7f4885e8b323bc60b17", "mcq-4dffaadc94909e1fad5d4e2c", "mcq-4e03d91f3d20389c18cf0016", "mcq-4e15c45412ebda1c18f9926e", "mcq-4e2417775585d9f2c69c5ea2", "mcq-4e25c3eff12e941516a70d35", "mcq-4e66af0e9444d0e72c85ff52", "mcq-4e6ac123c2f829c3e574dbd1", "mcq-4e9658c8ec0e2963d5d70826", "mcq-4ea3356ba358de869a4a9a3c", "mcq-4eb066a5e08570b7e9712286", "mcq-4eb7d8c6ec78250e52740308", "mcq-4ec2588aabe3af775206f353", "mcq-4f4625a874aa961cce3eafe8", "mcq-4f48723ad7a984297c927952", "mcq-4f598f91d8b03b18446ff9d5", "mcq-4f5d5e1faeb9ad4a1e952c6c", "mcq-4f637c373163b6d84be12391", "mcq-4f855501d207eed9edb1615a", "mcq-4f87042272f12527c78cbfeb", "mcq-4fa7e0b40b9d31b0d449a8e6", "mcq-4fa8b634c15989a3d5ae7872", "mcq-4fc2d6535b2d2d3a9034aa7b", "mcq-4ff5e408908e7409ed5ee905", "mcq-4ffaaaf7e18c4ea72232aa40", "mcq-501886f7ccc4ffb7b874a38f", "mcq-502221edae2596a969c86e65", "mcq-50246b71cddff9305d3ab535", "mcq-50266cbf40beafbf9ed6f412", "mcq-5038f5d00c6f713bc6547f79", "mcq-506721f729c67997bb5b959b", "mcq-506d5c46e5c936bdbc1536d4", "mcq-507c54fb85aeb729c39d7f8e", "mcq-507d1c9b35a247f0adda4e55", "mcq-509934b13e8cb01148ae54c1", "mcq-50b04abe7f08ba9feaf88404", "mcq-50eca0edbdce850bb2db3648", "mcq-5104705194c82a7b58b24f49", "mcq-514731a41fb023c273884238", "mcq-51504a14f442b436bb2ec3fa", "mcq-515c776247dda0c4c6b4bae2", "mcq-51ae2d7703d2b3dd3c17dcfb", "mcq-51b128385ac3f69b01bb3229", "mcq-51e26d4a49a3f4d4f076246f", "mcq-51f2e7d9aade11b1086767a5", "mcq-52038bdfdbe3fef469155a24", "mcq-52227da9b572ad05e4841086", "mcq-5224992937a1142dd3efc457", "mcq-52b5b64f0fdb2a8b735c0dd8", "mcq-52bf851ce3b7623b16e2cae1", "mcq-52e35324a187e61948f0cdd2", "mcq-5325db78de9e1a87bab36580", "mcq-538d9ecf8a93eba8c26e4dbf", "mcq-53d8f08da3906e365c714b11", "mcq-53d9297e0bb9b1b9ac69cfb1", "mcq-53e39be871f93eea8552ef06", "mcq-53f3f3dfba6cba7bd697a2fb", "mcq-54168cc408cf0015226b2fea", "mcq-542c479eb36a4c92e50fbdb4", "mcq-542eb20ceaf650cfd003d162", "mcq-543cacdae860d8aebe216fe6", "mcq-5493182e5108d5c7d6b8ad34", "mcq-54bfa118035ac5a2f101fb88", "mcq-54c1293e7e5217bf4a7ca1b3", "mcq-54c5288e90331e34de673c84", "mcq-54f06c54f90c2be98c6f2f52", "mcq-5507c165c4e52230feb53668", "mcq-5508470dff13ec7409c790ee", "mcq-550b00c645f3d14a0a919ef0", "mcq-55238815472bf6e6d5cbe826", "mcq-55281d9a845c3589d652473b", "mcq-5532092db0b792ed3225a956", "mcq-553835c10fe012e56c0d69d2", "mcq-557672233ae9eb0d7b4fffe7", "mcq-55865337b496f04c652ddeb9", "mcq-5590fc958a0c9be33349042f", "mcq-559fadf053e3ec5f1cff73d2", "mcq-55b51d34068bc5f82fc783c9", "mcq-55cef9db8ee6fcfe7cec4e9f", "mcq-55d98e1abb077dfd339eaee2", "mcq-55e59206f04f60efdbbeeb39", "mcq-5629f6fa1ac7912ea247dd64", "mcq-56572b961451ac36e34d3dba", "mcq-56596e479edb60b5c95b3f9b", "mcq-56614f391c04935bca4dd3b1", "mcq-5665f19ec2278784b305111f", "mcq-5678193af337a421cd1bfe3f", "mcq-568a570a893c8db62fea050b", "mcq-56e863b7db74859b149e6b11", "mcq-572354876b00f8cddc2fdaba", "mcq-572d3f44128b205b38a74418", "mcq-573c9d7f4fe4e2dc42084c00", "mcq-5745d0b2997faaeeffccb6fc", "mcq-57578f5c2331e3aeadd8f3df", "mcq-57592c864d05715239d4583d", "mcq-579b44ab6f771438b307c1cf", "mcq-57cdb2efe7340e88c6c80a52", "mcq-57e54c2869e44b318d269568", "mcq-583eccc3380a618fd123f632", "mcq-585dce5f558f15f19ec19ad6", "mcq-587a66507712957a38af1bdc", "mcq-588dc1355fe53dff4ce31e8a", "mcq-58981230a0a826b7c631be25", "mcq-58bf3aa2160aacc4c9828773", "mcq-5909d72ba09fd82ecc293248", "mcq-592065279118ed6571a88b01", "mcq-59272afa45014d2306ac16e0", "mcq-5948ea8ebdb6e81d467831e9", "mcq-59618771f3998af274de02d0", "mcq-59d0e70be4f74886dc33c5aa", "mcq-59e2a89ea5d5f448dc76f609", "mcq-59f7f6afbb89778d1f176255", "mcq-5a6098ed0a16f5d707e95c4a", "mcq-5a78d2ec3fc53b6997831f25", "mcq-5aeaddbf5094f41e25dc455f", "mcq-5b13e8a36f37d7675386033a", "mcq-5b3d02f7a411a9e6864e2e44", "mcq-5b5ca20b80645b3aec1414aa", "mcq-5b9ad15be7ab5cb56af55aa7", "mcq-5bc6d96c0ff1d1553adfc67d", "mcq-5bf76969c173cbdb63873621", "mcq-5bf9ff59c93699ce45078935", "mcq-5c335f2132c6af1f4c4e5521", "mcq-5c3fcf2fde7eda030e5a43a4", "mcq-5c5dea75221d04019a566401", "mcq-5c660939cd8c8d553744b87d", "mcq-5c71a3b717db85172f9a5613", "mcq-5c9e3f8ed04041f05cc363a6", "mcq-5ca0fc3396c3cd00ab34b99b", "mcq-5cb01e224ec622894d6d5bae", "mcq-5ce88935d68b9e6531f1c354", "mcq-5d00397b907cd81e511c9466", "mcq-5d25492e4bad818e73945cf6", "mcq-5d2cf4fa8dabff9111ae065d", "mcq-5d718d8a324398a506c7e600", "mcq-5d7cf030dac06201c2936090", "mcq-5d7d63932952dab96628cb99", "mcq-5da0235cba48886d7405cb6c", "mcq-5de065a68dbd33dd13d9bdab", "mcq-5e2162816f7ae2889cac5289", "mcq-5e33c7b5c13de2899a3e7d37", "mcq-5e4d7a03b9fecb19946ba0df", "mcq-5e5db67d04124ac89a71bbbd", "mcq-5e5f55bf19cc80f1c05a891f", "mcq-5e73261724b533b67de6d3c5", "mcq-5e73c67331c7ed6f086df2c6", "mcq-5e86bb4c24a220acc42d4408", "mcq-5edf09276d366849ee179944", "mcq-5f2781ab59d96166467022de", "mcq-5f6308573ed8ad74d6cfc21d", "mcq-5f69235214dd9e55d8948c0c", "mcq-5f6e9931b003fdb524b16043", "mcq-5f7d0f91fb93252ece4cd37e", "mcq-5fbe657c1ab41df53d2106b7", "mcq-6026177b662e97325466bd52", "mcq-6083e6623c849d4d4d93f491", "mcq-608a713784a1f5c128695761", "mcq-60946f1d43cfd45feb61a16f", "mcq-60c6b485a923b913644749f5", "mcq-60e52c35d1bcd2882f47e4c3", "mcq-6112dd6b32f410e6f4b6fedc", "mcq-611b72cdec841a207793da47", "mcq-61805219d02938029927a162", "mcq-61ac22bb202cfed351ce806f", "mcq-61e571b2c2e79787cb8c9a96", "mcq-61f6d14821e221e06cfe200d", "mcq-62185f4e4e3506551c73d2aa", "mcq-62198f444612476ab8ba7333", "mcq-6223746d91d20f2dfd086700", "mcq-62274d99849c753fb23e26ba", "mcq-624840d7c5e8c6979151de93", "mcq-62582f4cfcbb70a0a0c01001", "mcq-628a5b6e18582c043dda575d", "mcq-62bc82b2199c906f18a389a5", "mcq-62ca800059668ecc4185efea", "mcq-62dc4da08b7f484d9dc9f087", "mcq-62f9aef30b1d0e735705013e", "mcq-633cd3eee98ead565d0d0f25", "mcq-6357ca8f5db90dedf357c7ce", "mcq-6359c4dd0ed9339f7fc697bf", "mcq-63610112dac85c7f5e7addc7", "mcq-636384eceb515812121e168c", "mcq-639049ea12e45e22f5ae1938", "mcq-6397e304176572de212cb7a4", "mcq-63aa56ef4bb61c7e0d097da8", "mcq-63b30df3a4d8c5a2eff5cde9", "mcq-63cabae188fc92a9e479ee33", "mcq-63ebb23696fba0e2f17b3ab3", "mcq-63fa0e4f936ea2be92ed7963", "mcq-640b5cb487a7a894289c375f", "mcq-641418d8933e3ef9c97194ab", "mcq-64697dbbe0116e769b7ec7db", "mcq-648ada21bc97e104e35b9bc1", "mcq-64db346929919698e69ae1c1", "mcq-6504b21603b1f2def5187f4e", "mcq-65173f8bbd967b7c74a9f44f", "mcq-652379db9f9efb1ec8394da7", "mcq-65787d0b3cf396198fbda2f4", "mcq-658be1839003f4c09b57fb15", "mcq-65b2a279e8fc26bae5efe5a1", "mcq-65ce2a487361007a781aed93", "mcq-65f79a767ef3c04695da2829", "mcq-65fd75dea31857c1f1e96098", "mcq-660fc34f37f3fe1432f26a67", "mcq-662c849de069a170d9c1afcf", "mcq-667f0175b23376efb315e0f9", "mcq-66840041ca1251fd06ed0353", "mcq-66c7b713ba79de02b490ed75", "mcq-66cee301d820fbd34bbaf003", "mcq-66cfb59089803f7958244223", "mcq-66da304773c7eb8e49c5af43", "mcq-66dde61fb4af3761c6915aeb", "mcq-66df9fb2064c7277ae4c8acf", "mcq-66fa4ca8eacc3debcc59eb70", "mcq-671857a7ebdd0d03980da6ff", "mcq-678806c4c281c1ce1b8af42f", "mcq-67c458af53bc98c9fc6c684e", "mcq-67d35838b1050ad362ce94fa", "mcq-689864a7022e7275995b1be0", "mcq-68c7370f41d2701114888f14", "mcq-690bf91bd18f610099d74392", "mcq-692d3438cc569925b0037456", "mcq-696d0992adfba82092b0fe89", "mcq-6970e969741e7900cb69f81b", "mcq-697f53771064687e448aa41a", "mcq-6991295e06c55a5cae505317", "mcq-699b4273355c31992364f1f1", "mcq-69bbe942b963bd94c2d37ac0", "mcq-6a182a72cf438d06a14a002b", "mcq-6a381ae13101fa19dd227f7e", "mcq-6a4a46a44e1f7379426bae03", "mcq-6a61b97e223dc47df457ee2d", "mcq-6a6a4e7a9d925f14f7964fdb", "mcq-6a7862c8cdfd283071499e7e", "mcq-6aec9f00166e07cc8581a9b1", "mcq-6b184485216b623f4fda65d2", "mcq-6b2752984a45fd5b6744c52e", "mcq-6b3ebbeba3c2e74f5b081581", "mcq-6b9e4ede159317599df8678f", "mcq-6bb2534cb1de8902fb1de5ff", "mcq-6be0a8f68c679f087329fc61", "mcq-6bef22d3f54a4ab9a474346a", "mcq-6c1c6cc334fb14a3e8dd85c5", "mcq-6c7845ea73ff2d69476b28cb", "mcq-6c849f696e8a01b757528312", "mcq-6cd57e0bcbc1648f50114300", "mcq-6ce030c1e8e4610eb789c910", "mcq-6ce2e65265343bb36510369e", "mcq-6d06d4769bd40b5cf33c539e", "mcq-6d076c5498ea91bdb7e379e2", "mcq-6d0c3476f213a8d66e51537c", "mcq-6d53273815468ec2af3497d2", "mcq-6d7afc95e11c5c345c1d4395", "mcq-6d7c2dda73e45af20c4bd7df", "mcq-6d8030f7d5c537505229861d", "mcq-6d946dc50b7a8031a5e1f7dd", "mcq-6db0d52a13a6bf76a215b2dd", "mcq-6dbb1d35d8daf508ea401851", "mcq-6df905e116f7e036280958f5", "mcq-6e01f03eded3d2e73e472d19", "mcq-6e045b3811e7bcd5b936e90c", "mcq-6e064ae202c17d739a5e116b", "mcq-6e1e1d47ac6a085842c8d600", "mcq-6e2f45da87be7cb81e1d5332", "mcq-6e39609830c55795461c7278", "mcq-6e416f49b0bc632f7678c3ea", "mcq-6e71cc845e6f544e27735f4c", "mcq-6e8c44962a3d728c76ccf859", "mcq-6ea563a01258c3c2c29b5946", "mcq-6eac524c6139d556577d67f8", "mcq-6ed94b8078a1402716ae1316", "mcq-6ee2eef5c88ab3ac513515a8", "mcq-6ee9713a83b15ebc8ea941a3", "mcq-6ef717a88d47ab2f6479551e", "mcq-6efa24d560c4df1b871e045b", "mcq-6f0ef15169c3f50675990dcc", "mcq-6f26d4d5add36217683324a6", "mcq-6f4044ec8f6a928addd1072b", "mcq-6f8b4823d7eda84189604783", "mcq-6f8e633f3cc924b9f1262b39", "mcq-6fc444838c5c456c352fdaac", "mcq-6fd5e1c5704db03766daa5d7", "mcq-700a54841a0c7944134254e9", "mcq-702a96954156e63b1f816bf6", "mcq-705371c5b3b7aaa840e37a50", "mcq-70a4c4b4a4e7d1b66bce9d54", "mcq-70b366b6090d5c1e6c3f2011", "mcq-70b62e8d0808abcd3f04fb34", "mcq-70c625a74bd2a12b14225150", "mcq-70f7bb3ceffe1b2984ad2644", "mcq-713d08f49e0fb640aea37b28", "mcq-715434ad78cb9ea84664947f", "mcq-715c12e0247b92f04fc606e0", "mcq-7169d508fbc7c3516da73bc7", "mcq-716c7aca0db89794cd4c4322", "mcq-717f7c02f5ae5ffcf92f0b9e", "mcq-7186c3eb065e4705a8c34eb7", "mcq-71bb164a189aee9e082ff72d", "mcq-71fc7746ea319783cc9fe74d", "mcq-72095c898a683d869eca5473", "mcq-721819d0264740374be69c37", "mcq-721c99d34555030c0063dd8d", "mcq-721fe608d539e6039db69853", "mcq-7222717b99015958214d03ba", "mcq-72541940bedda98dab309c51", "mcq-728f5c6f61cfaecf6bb6fc38", "mcq-72a7b9df0d32babbf8fe01ba", "mcq-731265dee7488e9635b86fb3", "mcq-73167dd266bb2f6edca49727", "mcq-7332a8989ce2a0b737f3a7c3", "mcq-7378d95bc424f7b5533c52cd", "mcq-7384cdeaba6d658feed5ec1e", "mcq-73ab0fbbb460bbe9088d9788", "mcq-73c350818135793ffcdc2a48", "mcq-73c818a8f51f6833c741e77b", "mcq-73ea151d6280190926bd0fc8", "mcq-73fffd3e2eaa26797ed71a65", "mcq-74390ebe46364eff047cd0da", "mcq-74a0305090fcc330100088db", "mcq-74b185472004547706f2ca4d", "mcq-74fc6bf2aecc3e4dca39e59b", "mcq-7504e4a11164d6e489fa1db7", "mcq-750dc14340fd38b5dbc81481", "mcq-7528b85991b6035040c4a9b4", "mcq-752af340e72335b49b6cc213", "mcq-7552c02517105e401cb55fca", "mcq-75a210c0bb3af94cbc0b1761", "mcq-75c8be16d00f3004903179ec", "mcq-760761e4d09a369e81af56d9", "mcq-765f65cb4b11e77fae1161de", "mcq-766c7899d0bf16c1129a9a3e", "mcq-7674096b2cdddec3b3ef7909", "mcq-7678d0f0cb11329add5661f2", "mcq-767b6cb8ed985f14991976d5", "mcq-76902160413fc3c378347092", "mcq-76e5452e989261d17bc67011", "mcq-76ef27c0b80f3e395cea4759", "mcq-770045052f12dae4345fcca7", "mcq-771c3d6283dd55b569c9130b", "mcq-77222a07d69e09bc3f2a5ea9", "mcq-7760fbbccfd8af6e44c74953", "mcq-77bcd87b785d748aac8f7aac", "mcq-77c4a82edbf85f5c796aa57f", "mcq-781aaa771c70df96b31d2ee9", "mcq-784b3f264de92e09e28c9748", "mcq-7852d33083e0520e7ba69bc8", "mcq-786ac9a75006abf8f9b7827e", "mcq-78b26021e830fa359de80e66", "mcq-7919554f728bb3d43c7118a9", "mcq-7931cb0e269a09d91df9c8ba", "mcq-7990457bdd5558b7430bddd2", "mcq-79c4f647ea3389912d89996d", "mcq-79fd7ff18516ae2b03e595f8", "mcq-7a24464034a41e7cb1c2af36", "mcq-7a421c319a4935b3a99c6611", "mcq-7a43b53f7420d79c79da89af", "mcq-7a44c72acaab6187645c98ac", "mcq-7a9f3769d1614b4c8504df9c", "mcq-7ab2b927b0771df59d27a303", "mcq-7ac998c065cbac7f1d4c6877", "mcq-7aec9718360e589f97e6c458", "mcq-7b34025aaf881ff35e4bd372", "mcq-7b4fd99d5224eee4641f4af6", "mcq-7b58f76782234650b2b31fd8", "mcq-7b63cd48f803dd1072c611d6", "mcq-7b70f07311595f68ed7aa9ea", "mcq-7ba9b32786529323d0076f53", "mcq-7bc64cabbc6021884c23286e", "mcq-7bd72047163aac5d9879301c", "mcq-7bf411a96e3acdf70aaa07bd", "mcq-7c25c0757476e6acc8be7d57", "mcq-7c28e3de102ea5ac778f9c9a", "mcq-7c9da3c934376afa5e54f0b3", "mcq-7cd9083b1a41a1ee7712ea06", "mcq-7d309c3a25c7a401a0757cfc", "mcq-7d49ade42676d681f447d1c1", "mcq-7d51b68442cb67468a8f5a03", "mcq-7d65ccd729c0f8ac8a37e020", "mcq-7d6ba9d8796ba1f38fad8afe", "mcq-7d91225651d24bc4b52c4e92", "mcq-7db87995a797f5e507720fae", "mcq-7dd9867c9bb8c886e5e93bbc", "mcq-7df5e60ef29f2d2f8e77c991", "mcq-7e3a49a791f16036bd15de88", "mcq-7e47b4709d83417f24ca48c8", "mcq-7e4f6a10d55bb6470b52ab88", "mcq-7e509aa6c7021c87d9859fd6", "mcq-7e9c8c91fe0d9495c3538d2a", "mcq-7eda65d5c5c91a584db965d2", "mcq-7ef6d27a239827a6c387e04b", "mcq-7f0e3394c8114ffa0e829255", "mcq-7f43c3a4534f9c7a3a4dde05", "mcq-7f78a0078b0df8fd599d2b8c", "mcq-7f8621126e4a6083e90ac5fc", "mcq-7fce70ccc07b4357d6933b08", "mcq-7ff91cbaabdeca004df817ed", "mcq-8004bbfb620053133517fcc1", "mcq-8013034d57a4593069009153", "mcq-8023b573c83954b2aeddb570", "mcq-80336caa7072f6b06f3f05d4", "mcq-8044e5976524be641141c648", "mcq-80a2c96e90ddae880ce92af4", "mcq-80ebf76499cac92efe4e4ffc", "mcq-80ef1fd3c6fbf84af6254951", "mcq-80f164b47a6cb8c4a9f846ca", "mcq-810b537bd47675b83dbe1776", "mcq-81265cda2f8c398c594ff012", "mcq-816c3f695db455cc07f90814", "mcq-818d09d80455265cecac677b", "mcq-81af95e1ceb6a8e0affeffde", "mcq-81d11a617d1c72c26bfc4ac9", "mcq-81f6b10f34574870d54e9243", "mcq-81f9e0b17aa417a3f66ef89b", "mcq-822790b15fdfaab1131b7be4", "mcq-822988049d732cac64701d7f", "mcq-8231ae3d275507248f14682f", "mcq-82667c40c368e653d8d7bde2", "mcq-82a8b9629027ac2af839ee0d", "mcq-82bee2b3b7973bbeaf9c5c84", "mcq-82db3c8991b498bc15300d59", "mcq-82dfe27b41ae7c756d6e0cec", "mcq-840fa471ba44c3c4c8a1d0a5", "mcq-841c6b989a670f1f58a1b781", "mcq-84400a2f0127124768d2d946", "mcq-844b9017611e4ff8f769dd76", "mcq-84cd34ad1c807d0253b7c6b8", "mcq-8522129fa92613c5c12b561c", "mcq-857530ac543b30fb633b500f", "mcq-85fc106feb538a0c7bf7475a", "mcq-86088ba3cbfe94e4866c35db", "mcq-8632b57e622908538b588c2d", "mcq-86536adf41f53131c34bd88c", "mcq-8667d8917cb5bf2eaeea696b", "mcq-867e336cb9361861244de66a", "mcq-86a94c9168328a53c8066e7a", "mcq-86c1510d1129896f985e1da2", "mcq-86c6fb4c451d935ff6efb087", "mcq-86fd856f9ca837bc17f1a9c8", "mcq-8736631ae8431aab9f44b987", "mcq-874629371914c0548034fe89", "mcq-8784128907bcbe92af269f57", "mcq-8789f92501af10e8280afc49", "mcq-879965dd24547eb51579bebf", "mcq-87b97b76ddf672b1c00f86d4", "mcq-87c92f665125014806395854", "mcq-87cb40a668e54a5b381be3d5", "mcq-87ded8958c78f614611129e7", "mcq-87eb0aeda40fecf288aad831", "mcq-87f57599f7920ba9e683651a", "mcq-8820a019cfbbc7e7b2f1f53a", "mcq-8843892d0697b9c7426633fb", "mcq-8851e9f87c2f799a7f9cdeb7", "mcq-88c4378e0c63d9e3a8f15e19", "mcq-88db767a3d22600681cc3403", "mcq-88dd8f97983812065e789834", "mcq-88e4516a9e2f64e1b52015f6", "mcq-88eb537dd8348685160bba99", "mcq-893393c59d4ef39c41f7e118", "mcq-8935bc64881038952dbb8e30", "mcq-8940c3c4fa0b96a0958bc7df", "mcq-898befeca3d6842bac71fb5c", "mcq-899e2918beb1a16e3c52ab33", "mcq-89b9366a46b2b018e395e184", "mcq-89d42f28ff252ae54a2b1594", "mcq-89d4577489a2ff9b3b35dc07", "mcq-8a2e0e6afcc4d6dfc3547d1b", "mcq-8a34fe394596831581c11c9e", "mcq-8a50015ab683e2a21bbddcff", "mcq-8a5c84ea858a449d8ec7bf6c", "mcq-8a6f048f2bce5286f39989e2", "mcq-8a7ecc48d7fc64d23fb99543", "mcq-8a8da145eb1b7323c151d81f", "mcq-8aa0149db9c0b9a2422a5940", "mcq-8aaf6fa6c6b21f08a1583c47", "mcq-8b2e95d188a5ddb36e006c25", "mcq-8b39966c4413ab1835ef0373", "mcq-8b528f833f879e8d6bc21fe9", "mcq-8b52ce59675a85ee8879d616", "mcq-8b7d4902072a6e1943805582", "mcq-8b8611ca170b429cfb4945f5", "mcq-8b86598f34859ca69eea3c23", "mcq-8b97cd3ca714ed49166121b5", "mcq-8ba98206be744a9ddeed0c83", "mcq-8bbb8e7af6f08db988ce1e38", "mcq-8bc711a9ec3b500c8d67229e", "mcq-8bea8ae54a779d9c3020bb7f", "mcq-8c0e42a8041e973c89123e3e", "mcq-8c0ef9e41d0df2e9565c9aab", "mcq-8c8078a68b054f62ac6634c1", "mcq-8cb584efa048fffc9c3cb9d1", "mcq-8ce3f745f0cb27afc04066a0", "mcq-8cee10b8506b4b71e789a92f", "mcq-8d1ecd42f10e87fffb66206e", "mcq-8d25fea5556f4c89b2cf5562", "mcq-8d614ab4fa13b1d541dd33b8", "mcq-8d6b7354a22999565f339f68", "mcq-8d9e81938b00004038e5148f", "mcq-8dc6ad6e3dad26549ca6e5d3", "mcq-8dd0646eccf7a21e5c1d5ad6", "mcq-8dd7daeecd60ac34d5fbcede", "mcq-8de67b970bb8294ae6d6bd8c", "mcq-8dec122d4e3f724b0ac93e06", "mcq-8dfa707de2e97b3e6d54233d", "mcq-8e607b36e41b0f10a3b439f2", "mcq-8e6c51556db4518aad3af8ab", "mcq-8e971c538dcb5e4568a3d16a", "mcq-8e99070c98d7ce62c865f623", "mcq-8ea44267778b19b23b0a177c", "mcq-8eb8b877b7ec8d9eedcebfe2", "mcq-8f25fd8fa77ad9a6c5799dd6", "mcq-8f325f60dbd2a6792080aaa0", "mcq-8f3d01f4ba2bf67b814c2d3b", "mcq-8f5f9d0b3418647e413518f9", "mcq-8f757def571f676cf8a2b8cf", "mcq-8fa16be00d53e46011440ae8", "mcq-8fb2b1e6b28950aa111c4fbe", "mcq-8fcd23af176e7bcdb7c86095", "mcq-8fd8a599e579acbd411273b9", "mcq-8fe4362fa229e996c0ea7164", "mcq-900364e704c4221bb6d68973", "mcq-90189a593ed667705eac0a1d", "mcq-9029f6dd695ab5471f2a80a7", "mcq-9045174da3177fda13606848", "mcq-9060bbec0619867e96a863b5", "mcq-9062cc4e6c3356bfa40ed73c", "mcq-906dd2b6568804b1e8cc6b83", "mcq-90710a884e37cee42d84cd43", "mcq-907c10f93ee7a50e89d9071c", "mcq-90affc0029710751b06319f5", "mcq-90eb211969895f203daf145e", "mcq-90eda1202ecfd4470c08a2f3", "mcq-90f12c9da219a8f407f8e65a", "mcq-91457454e2e7efc121998655", "mcq-914b9824d5bc55319d1431a0", "mcq-915e246fbcac9a6b7d47d12c", "mcq-91682d6fccfcd7ac80fb06f6", "mcq-917cb670b6d0ac659bd96143", "mcq-91de2309a478f854812e5404", "mcq-923d2ebf3ddbd5998c170229", "mcq-924cfa6b629dc0318ec1dbb0", "mcq-925ea2479f06aa84aff8245f", "mcq-928c5e509d0e7d8a524dc034", "mcq-92f16c89e1580d869ecb67c6", "mcq-9304694d5f66a0ee77caa3e5", "mcq-930fd8feda972c6b392004de", "mcq-93241d52126bf2988b36565a", "mcq-932bba73465f214a3238ea0f", "mcq-93354becb4215261814175fc", "mcq-9345f465e67567b17b3cfd29", "mcq-9351a51f0fca2adcc94d0c54", "mcq-9362dd733db7c14016870170", "mcq-9384de053269ccc62aad9fd9", "mcq-93c05af150003f9fa72f29f6", "mcq-93e2ca3df07d11c569a8fa74", "mcq-93e64635664c322c2373bc71", "mcq-9429aa2262c51cff40966775", "mcq-94410de3b4439193da686348", "mcq-944abd8108b2538f4fb6df40", "mcq-945d43cb41f6e652de056a32", "mcq-94629f7e6cf97aa92786b881", "mcq-94c20d134cf01e6021ba2c2c", "mcq-94e84a40e8ac550ca60e108f", "mcq-9546678e9343e409ac44eb3d", "mcq-95530000686c8cf8a5f66cab", "mcq-959ef926c69993fddf35e106", "mcq-960a24f11246cdb35d74b295", "mcq-960e9ca0e0f5c8860de8d081", "mcq-963812e713694ce3d74a4909", "mcq-96584f0150febb6a90c13a05", "mcq-9688671233a178e51dff13a2", "mcq-968f1ac2abc73121be730e9f", "mcq-96c7c38c60ef4e9360dbd78d", "mcq-96eb6727b86c119ebda68c71", "mcq-96fe5f176c7b5f13c964a023", "mcq-9708ad4e7976a81b3ea4b324", "mcq-9724ab48ce97d30511553d4f", "mcq-972e076c866a224901bfd4bd", "mcq-9747ff1cfe3ca7b95087190c", "mcq-97493251f3a6046e514ca6fa", "mcq-976dd68f5854cf77d6214516", "mcq-97713193f33861de8e07c13f", "mcq-978889445ccf722b32023c22", "mcq-97a974f43e5ad78c18eb2cba", "mcq-97b9ebf3db4ec4406a36972f", "mcq-97c5fa0b3ec221087360f1c5", "mcq-97cff23d9212e0a645c0ce24", "mcq-97d132effaf8a0f1b71a0776", "mcq-98018d519949d1ec5b3fc824", "mcq-981017253e3fc7007bec84a7", "mcq-9841ff8ed5ed9289a06a7baf", "mcq-9853121ad146bcdb877b2b19", "mcq-9866333ab457d2a4d94f022e", "mcq-98876a3b055cc47652ba5bfb", "mcq-98df5d0ab5206ceb23dbbfd6", "mcq-991fb116c6038fc9c339869f", "mcq-9944f904d5e257541b087bfc", "mcq-9955dc1ef5bea3bc1ba87a79", "mcq-995b608c3801b9d4ef2baa04", "mcq-9961c3615f995c5aa7fb6adf", "mcq-99ba2327a9a408faae13d777", "mcq-9a05fdfbcc4cb4c6be5f9801", "mcq-9a12db771d029bd14ccbaea1", "mcq-9a19500080bb2aac7677ab78", "mcq-9a2fa2ba637c9c957af57b07", "mcq-9a820c0600e51ba762e9cf92", "mcq-9a894db750dccd7f16351d08", "mcq-9ab79683350cf144f74a08e4", "mcq-9ab7a193bf2d0761bf9a5daf", "mcq-9ab87c4570a97da9928617ed", "mcq-9ab96b9c21961d8e36b9973e", "mcq-9b866757b03f6a8dcf2af0dc", "mcq-9bb040518292d3c649a02b43", "mcq-9be201906630b05a6d53eb9b", "mcq-9bece3a01754406090529f16", "mcq-9bfe80e67f293bb875043c76", "mcq-9c34d596f0cc6ac08b138fbf", "mcq-9c8327c96b4d48b75660794c", "mcq-9ccce5d3c50c709719031840", "mcq-9cd54afbacf0449e5722fbae", "mcq-9cf0fed8ba8006ad62b2ae9f", "mcq-9cf893d7697e83365cb95931", "mcq-9cfc9f6fbc5c41c58b2ffa5a", "mcq-9d67cdf76b53fd3cdab0fa74", "mcq-9d844d9c341eccfb2fc429f9", "mcq-9d87ea43ac9ecc5d38f89c9f", "mcq-9db5505a98b0c7907a908379", "mcq-9deab29c9835ee48038f23db", "mcq-9ded68436f02b2fd191b418e", "mcq-9e0253f40f04d8c3b156dcc8", "mcq-9e0e3ccff1eef7dc1644adde", "mcq-9e56334adc2d0b4017c9c791", "mcq-9e857283e14cec1c77d25a43", "mcq-9ed22b7ade1cc183850a9d59", "mcq-9ed65ef8b65c612305b3cdd7", "mcq-9f3576cbe0819766129ac2e3", "mcq-9f40af42f5d1fd7397d915b5", "mcq-9f63cc6cc65463643f15d415", "mcq-9f87cc4ea2e61b2ec9f17b92", "mcq-9f8d7037088960a8ef814358", "mcq-9f9086d67f3e7be5f9c08261", "mcq-9ff49b510e620060c05d2d73", "mcq-a004bb53ecc5fa41abc8dffb", "mcq-a02648331e069b6697be74e6", "mcq-a04e74088a7697d69aefc28a", "mcq-a053ef70e1dba6ca7dd830b2", "mcq-a070b3da0b69e66b2db89e22", "mcq-a0ae9bb312d9b88777147aa5", "mcq-a0c6f1d5d340c2ee4137fc2b", "mcq-a123634fe43e01ca9d3ed602", "mcq-a132ea2ef16a4189accca19e", "mcq-a137f6d97b3ee01aa90f21b4", "mcq-a149a2f7332586282ef5e0d8", "mcq-a17e1b5f2b30d989aac28f8d", "mcq-a1b73a75922c47041adb0711", "mcq-a1b7a09188b7c6647dac7e23", "mcq-a1d9848c4b75328485f810e5", "mcq-a210412f8b9a326610f1d759", "mcq-a21b888f15afb742472d5004", "mcq-a23a3c6491d89e038533ec82", "mcq-a23ecc4312e9c53d82e52dff", "mcq-a2593f23db946ba47c2a82d3", "mcq-a299dfa1a095d02fd7fee969", "mcq-a2b65349bee8e4ff3d6dce58", "mcq-a319097e2793cc5213edb7ad", "mcq-a32b7a0537e12a6509369427", "mcq-a33b7846f99d7b682c17aa6d", "mcq-a342df1179f8d9e7d9d2bac1", "mcq-a380308d781b2062cec6dbec", "mcq-a381a4456c8a7c441cb1be8c", "mcq-a3ae86ca78bbde23da4b622d", "mcq-a3b99f2c60aa93890711b772", "mcq-a3c9935c6e8734bbc5ea347d", "mcq-a3cf84964cfc7f4f08f0426f", "mcq-a402980fe96f4dee8783c3e7", "mcq-a41137559e41d3ccae4315c6", "mcq-a41a713864db9ab3ceeebb62", "mcq-a42ac982e83380e4b9345aeb", "mcq-a4358aef1ccc7c2c7a984fb8", "mcq-a44d4e342eb67c330edb9b2f", "mcq-a46b7198aaa53d0c7f0db0c5", "mcq-a477e30992a8ebf79aab96e2", "mcq-a4cc116ceb8123bbd04a49a4", "mcq-a4cd359ebdc75203c9ddd5a3", "mcq-a4e2b13e90c8decf3ea85990", "mcq-a507aad92ccdf6036f58238e", "mcq-a550bce1db2fc4eb4d82c201", "mcq-a55ebd876862d6b57fea4cab", "mcq-a56686e39215eda3af462696", "mcq-a5a2450feef427a3c541785b", "mcq-a5a45309a598db66bb4ace42", "mcq-a5e6caf253e655dda8018c77", "mcq-a5f53d14f45b96336a8550cf", "mcq-a606db411cc9ebe31989a1ba", "mcq-a64c0e3f89d10e437b79fca0", "mcq-a68de385a542f021e5f4093e", "mcq-a6cb5dc8a8c23ae90075b9fe", "mcq-a6cde1a8daf57ef900597884", "mcq-a6e42955f20d321f07e130dd", "mcq-a6e532a4d75444d537d8df39", "mcq-a70b0f47b2d732cef02426c9", "mcq-a710c85ecf993cb3508e11df", "mcq-a7166eeee0950320121fee29", "mcq-a755b0e0fd88aa644f9201fa", "mcq-a76dce59dafa27c4b990fd50", "mcq-a77f2ce6d61e523b411e1a86", "mcq-a7b7fe396adc5d08d483c3b4", "mcq-a7c71b4b566ac1e8a148bc5e", "mcq-a8020e4012972e4e629e59f5", "mcq-a821435ce27474956736954a", "mcq-a84208f06a045b3c0e3f2043", "mcq-a84829f66438b59552692c53", "mcq-a8b4dccfd6b03571d018bba8", "mcq-a8bc673167d9ccbfb6e52d8d", "mcq-a902ab985f8c4195c7dd35c9", "mcq-a90e9ff8c65a59812523266e", "mcq-a914460692189469abae8fce", "mcq-a93d9b13bbae2880c6d5dfc4", "mcq-a98f39cfbdf127f861ce6451", "mcq-a9b1a33f97201bc13b79f91e", "mcq-a9b5a2e89f069fcb6e72a8ee", "mcq-a9c3e847f44cb32aa1d412a6", "mcq-a9cda898d16a368816b2aa02", "mcq-a9d27e290365a0eff11a0111", "mcq-a9d55c3ebcac7bc63887daf4", "mcq-a9ee28406aba3bbef8715ceb", "mcq-aa2ce60463157245ceefb6fd", "mcq-aa51ba345500233c2f275f11", "mcq-aa76722ef29e68d90a45b2aa", "mcq-aa85d76537bfaae105978c98", "mcq-ab5f0f776d127e5df47edf56", "mcq-ab85e9f80243ed93ba23123b", "mcq-ab8dc490dc815657a2d58a92", "mcq-ab96baf450b712421bf07a2e", "mcq-ab9aefc361d477749238c07c", "mcq-abaaa7c49767178ac5886cf6", "mcq-abde25eef5f0f4c31580890d", "mcq-abf27eb343ecbd6a83c7d6e1", "mcq-ac0abe0cf4c9f1f949a61754", "mcq-ac637cbe5f26dc8819470129", "mcq-ac73d9abee3cf7cd64d43860", "mcq-ac819a35f49e99f9009c6fbe", "mcq-ac8e5de5cb0fd4c6ba85f75e", "mcq-ac9c74c4c75542239924fc2d", "mcq-aca1e2c9c8f8532281712101", "mcq-acf584307ca5081b7f2ac561", "mcq-acfe85489bc3eecbcf57735b", "mcq-ad16a3799a05e3bbe47db7ca", "mcq-ad66c0b4ca4ba80a8158d150", "mcq-ad91fc8f51e598787b6d06c6", "mcq-adc0d0e71bdfbdca15adffe9", "mcq-ade04e3a636f5dd1c98731ed", "mcq-ae8157ca1f5779538de2d87a", "mcq-ae942c3a480e41efdbf25272", "mcq-aeef1f41598bb8f5f7cd9e5c", "mcq-af169ed5aa333e9821bb8daf", "mcq-af2450a26aa2622ff6b15272", "mcq-af2fdd9ff0535b0616d65ba1", "mcq-af3f64fefd2acdcfbe6967c6", "mcq-af54498ed8cec1ca8ab4d1db", "mcq-af65114b1a5bad5efb987a9d", "mcq-af78d03a7bdc1d48ba38f25e", "mcq-afa8ae8e3104738090e1ec8d", "mcq-afcc41cf6b6429208b3f902a", "mcq-afeeed499bc9af4f1dbe4b6f", "mcq-b0168a7cb8699f91008f983e", "mcq-b02034474131921b67085132", "mcq-b03d60d7a1398c68dbe6d75e", "mcq-b06993555c572e93d780b57b", "mcq-b06df8d06b254d4a88344a1c", "mcq-b071358798ef4f1891b3016b", "mcq-b0d94cb18b71551a1333fa84", "mcq-b1165d1cc2f7176dcde22187", "mcq-b1ab2313e3e2afe1687ea87c", "mcq-b20c0d1afd5559f8f18fad34", "mcq-b237d85f9b1d41f400869315", "mcq-b24b3fb3e7b842b73a6becc4", "mcq-b26344f229381990700e0919", "mcq-b270acb89ad159b7e92dcf32", "mcq-b27616507048c7e73ac32658", "mcq-b2a427159d4a9bbd9ad09731", "mcq-b2b02a22bd38319250ff3f73", "mcq-b2c8bbe2c49a7ecb853a5fb3", "mcq-b2e9e74b65fefdde728136b1", "mcq-b33942c39cfd201e4a9ecf3d", "mcq-b384b9f2f6ad13f85a08537d", "mcq-b3ba89790b296567866f662d", "mcq-b3e55e85457988c54a88cd7a", "mcq-b3f31baa7d166055212b8d25", "mcq-b3f79b5c49979f15875c9a71", "mcq-b3f8469270186ece3d815403", "mcq-b4108d3acf7a39ab50132c1c", "mcq-b4162fe068fdbf70334af071", "mcq-b420f541fcf8df03d6e05293", "mcq-b45d810a74fe397ad422ce81", "mcq-b483ced0e13e178f995d0855", "mcq-b4b2958ac63571aaaffbaa9d", "mcq-b4b851368cfd1976c5e26f8c", "mcq-b4f4cd298cb9dc69bfec895a", "mcq-b533cab709d5b240b183328b", "mcq-b53842b08a9e2d1e73f88f28", "mcq-b56c5272ef1d1ca224d3f186", "mcq-b56f19ef88408264db8b55ee", "mcq-b5b4c869758c63dd0712bd5a", "mcq-b5f9362f1820be530ed2522f", "mcq-b651ac606491225a1e075181", "mcq-b668f49c6ec5cb9a40ae1f3a", "mcq-b6793f7682749877ee14b7c8", "mcq-b6931bbcf22032132037ce77", "mcq-b695ec0358bd4b7d6e3ff301", "mcq-b6a8f648b84ed3af302d7710", "mcq-b6dba79002ef943bf98178b8", "mcq-b6e323a2671c0eac63588c07", "mcq-b6f41cad8235bede4cb3d302", "mcq-b70dfa909d9ece4884bc5e90", "mcq-b73262804959fc6937caaaf4", "mcq-b737699ea742e2ac8d609885", "mcq-b74e0fd2063c95cdcd288671", "mcq-b76bc61b4b25bacd8156a4cf", "mcq-b76c93838a260bf35155ca1f", "mcq-b770bd49be0a78af3fb136d8", "mcq-b785da2cffaa6a443fb5eaf3", "mcq-b7904f506e57c13cabf50342", "mcq-b7970bf364786fcb184aace4", "mcq-b7a73ff4f31c7ff8382dc4f8", "mcq-b7c3c720cd165e10e29dc5aa", "mcq-b8019b64ea9eaac9f81df55b", "mcq-b8332cff1974cd8dc3a6c141", "mcq-b83c554d92e49df6d52e90e7", "mcq-b877b108904a8f858b22a076", "mcq-b8bd57d8cb139c01fe578d58", "mcq-b8f160135d3f9aa0abf5667b", "mcq-b9045b6d20067c67555dbe39", "mcq-b91aaadbdee273b6a31402fc", "mcq-b9238f5e82e19b34227ea5a3", "mcq-b929b3d7a73967a0c1a1d05c", "mcq-b95b36fc494d36bd0f570bda", "mcq-b975360f46b8bec87f69614e", "mcq-b9958855fd9b78d4dab401c2", "mcq-b9983e94a22844d943f2d0f4", "mcq-b9bf601bf469680742ee46cb", "mcq-b9c95db0546d3c758bd5af5b", "mcq-b9cfe975945e567aec1a9319", "mcq-b9f28fdc801ab59fa7f7e5dc", "mcq-ba37b7eac60dee7b318740cb", "mcq-ba3a2df93a9016ee461f1166", "mcq-ba5fb949a34bf322e4fee662", "mcq-ba70c98d653e558c348639cd", "mcq-ba951c6c22718c4a4e9c547d", "mcq-baa689278d944175f77ff81b", "mcq-bab3f8613fd50257cd211d2c", "mcq-bb6e805087c5876543ba01e2", "mcq-bb96e22c6717da5b57f2f462", "mcq-bc0d371199bfb320dbc9d7d5", "mcq-bc3e27a0c54ceae4aa84e83f", "mcq-bc43c181b21f99407a87787c", "mcq-bc4dd5767ebac193a5851ce3", "mcq-bc609805d94d50e04896fa7b", "mcq-bc856cbb1d7e88c01309fc85", "mcq-bcad2ae9ed5d8f6005ec7700", "mcq-bcbf4a8f530b0030835c92fc", "mcq-bcc01088e07f9d6ce23d7fa5", "mcq-bce087569d68f1d5a050d953", "mcq-bcf0caf27b996b2a7c29148b", "mcq-bcf47bd71ffca2735e5852de", "mcq-bcfe0cc9b13568ab59e1724d", "mcq-bd175f8f5331733c4720b315", "mcq-bd1dad6df4ce03a675507437", "mcq-bd220ca7ca24b1b0156ceadf", "mcq-bd278cf3dbfc5bd9e04ba74f", "mcq-bd49b19d4774e71a74783922", "mcq-bd6d4a927bcfe22230c648ce", "mcq-bd77d85e7d26bca9e99af4e8", "mcq-bd8a8ac085f92909e5cce8f9", "mcq-bd9a5d23d9acf71f81ebb3c7", "mcq-bdac807ba0803499904ccf9a", "mcq-be03ba703e3a60cec057cf6b", "mcq-be04d5b59eb559879338920a", "mcq-be5c4a3f5dd7a38ef810e625", "mcq-be6093638e033fc82bb1afc0", "mcq-be64e4bc498f69d88e22b586", "mcq-bea07b299c5ab8f2a5d32397", "mcq-bea1dd5e03fa9ebd7500548a", "mcq-bedd0dd0b4be5b1ae8b176b3", "mcq-bee9ce43729c66ea79be0a0b", "mcq-beec1cf26ca3dcf1c523d6a0", "mcq-bf21e07acd5b7256b808b263", "mcq-bf3055970cdc61edd5ce3994", "mcq-bfac50d2cb35fd308df41bc7", "mcq-bfb7f1c0236f077a9065015d", "mcq-bfcde876757289eb2b428339", "mcq-c023cce698b39c14e66237ce", "mcq-c0535f250c97add535f2b7d7", "mcq-c061c8e8014e798d0f36733c", "mcq-c078e9b2e153591a5999cdd7", "mcq-c097a4ee0e4ce1d2692e5bb9", "mcq-c09945af9c96bebb1f738a78", "mcq-c0a3483449bee7a06f4c65dd", "mcq-c0c402df2d2da7438f59f115", "mcq-c101e21709bfcd156a3906d1", "mcq-c1177cc032062edbcaba35ad", "mcq-c122d50bfe48d51bc6097a89", "mcq-c1454028afa47679d1b90d96", "mcq-c204d57269eb58c03fc2a81d", "mcq-c227125340acb0a63b6771d1", "mcq-c24a61c457cab7227b2f02dd", "mcq-c26e8b54a7e95e8eee3e43f6", "mcq-c27e7a31e944deedbcd0750e", "mcq-c2991dffb027c267ea32bec2", "mcq-c2a2353c0c428a539d8a4999", "mcq-c2c10297074ce6b5bd1f9992", "mcq-c2c8a32c3fc69de1efe77d40", "mcq-c2f23765cb1304aaa9ce338c", "mcq-c3220ce88c225633c123201e", "mcq-c32fa5319e2adea561c2cfe1", "mcq-c331e42d6df57eb73915dde6", "mcq-c33570ae47a79b00e62a4588", "mcq-c34569120a71dde31a3d8c16", "mcq-c384b5aa03b244ebab8b9c0a", "mcq-c3b956f6f3a70dd997486623", "mcq-c3bcead66d4a97bd1d0bb4a5", "mcq-c3fb3ac9716b5b9d3038d5a7", "mcq-c3fc16cf4082598e4d39a1a6", "mcq-c408c16cdd9f3aadc6a0ad05", "mcq-c41a8666f55df9fe459d3a71", "mcq-c41e554f100b61b777d09a6b", "mcq-c41eb259799167a6221bb890", "mcq-c466bc6055937daf6da1a150", "mcq-c468d3ea8f9e110240f6aaf2", "mcq-c47c02c05a8b76293cab7a37", "mcq-c47c6ee543f236b710f58ce8", "mcq-c4a823ebd7de2745986be543", "mcq-c51ca824dc562703670a0b4d", "mcq-c585156f3902ef8bdc5bb363", "mcq-c5bd5f7899d9c0e6990030b8", "mcq-c63ca22222dd103d94280246", "mcq-c66d7f13095cf0c170bd32dd", "mcq-c677eb8db8473304e099a4d8", "mcq-c6b6b33185b6ebc90183608f", "mcq-c6ed4f5c724efa47c326b9fe", "mcq-c6f67c258931f981b38f21d0", "mcq-c7013f855357a7a5236ccd7f", "mcq-c726a11761cf151c7d6514dd", "mcq-c754381222bdc39bc104bb3f", "mcq-c76027b5ae5ece0d1d022ce6", "mcq-c783fc21af0589c9f2673711", "mcq-c795fa6f5aaec8d8d61522d9", "mcq-c7c56b80c29ac163e314d2ad", "mcq-c7fca02c3dbd9f3195959ca0", "mcq-c801e96fdb3be6698e446df7", "mcq-c80f7589498b7f3ccd4569e9", "mcq-c82c633578f91045f2419e9d", "mcq-c84c782733c40f4ab6be1c3b", "mcq-c8680b7cc4c4e0368cb1f418", "mcq-c896abd73d775364b49421ad", "mcq-c8b8bd78ba431224f319d57f", "mcq-c90912c13aec4aa0e70bf2b9", "mcq-c958701b2b861c1d800d03b3", "mcq-c9592e50929dba1beb796110", "mcq-c95a84b53751ac04cdf60301", "mcq-c95b1f2b199c1b2f8f5569b8", "mcq-c9a55a0eaac127062779916a", "mcq-c9a9d1df3f121ce45b0c8b27", "mcq-c9be0054fbc68b730b224631", "mcq-c9c29e4281a96eb74229f113", "mcq-c9d739e83acf9ba260ecbaa8", "mcq-c9e0f89ee746f1a565db0e31", "mcq-c9e970696c102d427530bd07", "mcq-ca08a3220f2e79399b482d19", "mcq-ca177a327ff792680989d99a", "mcq-ca427d31f12efd5c058070ea", "mcq-ca5588554f0b988125fad20c", "mcq-ca7871b01105256774cba859", "mcq-caa040d3600925f84b7f73e7", "mcq-cac62ce10f741134936725a9", "mcq-cadd86237e46568a35ecf796", "mcq-cae493d25a1e77e33b5001c3", "mcq-cafc04a7f27715c56200ef28", "mcq-cb121eacb1385fa68b41bf8e", "mcq-cb17c35c722f778617411a6e", "mcq-cb6654e5a0acd74f57b0b70e", "mcq-cbb92b4c983130f916a8b7f9", "mcq-cbc874db22dddc3931f0dc11", "mcq-cbd1c8cbffbb23b13cf5ab63", "mcq-cbe5a4a09d9470ced453b3c3", "mcq-cbf341cb88dd608b2a7414ed", "mcq-cc14c2be6b87f973b9d9d8ca", "mcq-cc40466e11a5d545d349792e", "mcq-cc4f5de50824a66716d69249", "mcq-cc52a11c58a7d33f59d78fd1", "mcq-cc576faab350be7b2e5d07cb", "mcq-cc5d78705a20872aa14a6bd8", "mcq-cc60194c383b30f3b2a91823", "mcq-cc9eb8794b914be5dafbb5ba", "mcq-ccc949a00db4026b27c7fc99", "mcq-ccd8c271c2683eb4622f40a5", "mcq-cced8de75504ff464b30e5f6", "mcq-cd082a2f87cf79989c3bb991", "mcq-cd36680dee400bac42e68a8c", "mcq-cd54b5e2f06987a6bd09e596", "mcq-cd6be951aac49e6e00a15063", "mcq-cdb91bcabd5930ffd3496d4e", "mcq-cdbc8175fad9b101c52089e4", "mcq-ce043786bc59c6dd626e32b5", "mcq-ce0694edda1c5897b93a7850", "mcq-ce329094e0912a01fff7fc08", "mcq-ce3b84bc0d298b4c4c05a8e9", "mcq-ceb8b3e359edc561601ffe05", "mcq-cecbbd93588a6256c38193db", "mcq-ceee1da037996ff638cd8881", "mcq-cef19db13433fea025f16b80", "mcq-cefc0cec6088873e0431e817", "mcq-cf090a034453f097379132df", "mcq-cf2296433b6043956dd542b9", "mcq-cf33ef540c389efb2677b710", "mcq-cf519bd49a8376d00ec956be", "mcq-cf86d74fbe8d78a3c1edc512", "mcq-cfcae694f947b5bd05fd90e2", "mcq-cfcb08dc21c429cd1042b522", "mcq-cffe10956485d34b0b9134a4", "mcq-d00b5d5423bc4af54ce92bdf", "mcq-d03f4f9a09bf98c280eabd51", "mcq-d0639b0029cee3a8df7b67dc", "mcq-d0af281f60dded984df5c678", "mcq-d0b5fed4136c157b7dc9d846", "mcq-d0c5d42627ea2f42a7ec99e4", "mcq-d143706f54594c174347793f", "mcq-d15800d9ccf0fc093aa8af18", "mcq-d158e076b089da06ddaab3dd", "mcq-d170be7af1e6b1dd9841fc6e", "mcq-d1830362e9bdad5c32cb478e", "mcq-d1a01583c1667ea744e5b32f", "mcq-d1c29a7cf1e31ff42231018e", "mcq-d1cec195d03328bf15f54677", "mcq-d1e785ccbc79adf72719b4d3", "mcq-d2137cb3869e71e13496e662", "mcq-d218910a0ae112bf6fe5c6d2", "mcq-d231028640e60e85e399886e", "mcq-d264e67c83242b2c9d9c3c88", "mcq-d2ab4d3f393cbd0dd2781acc", "mcq-d2b9b86173fdc4d523a214cb", "mcq-d2c4133cef12fdb043ab2fad", "mcq-d2e1ad0ced0b10495d8fcb55", "mcq-d2f7cd7d933478d402ba758b", "mcq-d309c52a91731eafe64b8b66", "mcq-d36a24c3b9e02d84571b3ca0", "mcq-d3b0cdb450de242399ac74be", "mcq-d40cdd8a84f8905ba878ede8", "mcq-d40e69350d3137035f026c24", "mcq-d41841d60546558640fc8853", "mcq-d41f93795051f8d1fc730304", "mcq-d42641a47e039513bd5ae1b9", "mcq-d4e9d290fa4b5a771020595c", "mcq-d4f9a0dcdc4fcb88e86475eb", "mcq-d4f9fb4ac2bb3bf0034cc1e4", "mcq-d4fd47aa770b9e610bf17b41", "mcq-d5142a000a9fb66c452625c0", "mcq-d525c1464fb922b2c5f83ae9", "mcq-d52af2e64129eed9fda67855", "mcq-d545b51c475b1d54ee9006f6", "mcq-d54fb61dd6b49a1686b2e123", "mcq-d55333cad133258b1c0062e9", "mcq-d57ad6b90f7c4c088385983b", "mcq-d57eb83bf016a04d4352491c", "mcq-d58384cc64a8ced5ef57dacc", "mcq-d59a9955e7025542643b2159", "mcq-d59b01a4acacabb7c673414b", "mcq-d5b75af017acdfc07fa6a4a2", "mcq-d600c9a0d4fecd98b6747ab0", "mcq-d6028ebbd88ff40f89a76314", "mcq-d606d4971ee0e51892e25d64", "mcq-d610cab663179720b481290d", "mcq-d628c71a259ec1bf9d081300", "mcq-d6bb383b1aa45112cfa50963", "mcq-d6e00f1f32926461c71a1eb8", "mcq-d6e4989704d2ecdd8b9bcf09", "mcq-d6fbd41f63e521838a114bc7", "mcq-d7515d83f63918dcf066a658", "mcq-d75f25c26289c7223208a578", "mcq-d7854e1f1c675c355ac2cd01", "mcq-d78e1fb15d5d7118efa92db9", "mcq-d7947f0b3a41155a5df4df97", "mcq-d7bb1df00a06d845ca207b13", "mcq-d7d36bd3a390083f34a47649", "mcq-d7ed304997c595fe2a3b0825", "mcq-d7fe8a37f0511f9b9050daf3", "mcq-d7fe8e06fdf78a07366e903e", "mcq-d82e28869794045b5f18c177", "mcq-d831e7aa0f22430eb3a8b17c", "mcq-d83b57579731130f5223d128", "mcq-d84cd4376db8e5c8a272dc0d", "mcq-d860e55137650c8b19c5dcc5", "mcq-d865fdc7f549950c6ed3297b", "mcq-d868c8eb293a3566de7be635", "mcq-d89bc066c119c6f7e9d0eee0", "mcq-d89fa2383bca9da57c29ff7b", "mcq-d8d7698c62f89495d9a60fb6", "mcq-d8de7b7c18ffae65534274bf", "mcq-d945a556f4297d7ed1019a93", "mcq-d947452d184273702d9073a0", "mcq-d979aae832677997cb1ec3a5", "mcq-d989e8f41faf9358b2743e5f", "mcq-d994161a8127c72d7cf31c94", "mcq-d9dbd8f3fd188601890ea296", "mcq-d9e9b335f768d1e86d09bef0", "mcq-d9faad7972d51279b155b755", "mcq-da0e88d39eb186aa37c50253", "mcq-da2f67091323f5850f403af4", "mcq-da4dfe2f450f264127e265a2", "mcq-da7dd7ff30fbea799d5d4429", "mcq-da9ccf02a29f851a8fea60c8", "mcq-dacd641e2a783e116bab0679", "mcq-dad8db9b16ac617b37d7f2e8", "mcq-db0c9a824f90f89b3788d4ac", "mcq-db45546407640bceabe83264", "mcq-db4fd2e45240df144122bdc4", "mcq-db76ee0a4a0d9490d3348f76", "mcq-db8921d674bb0822cdbd8899", "mcq-db9b1331baf343ee2354792c", "mcq-dbaf565e429cd01099b6d333", "mcq-dbca0ec187cc977ffcb45a5e", "mcq-dbd356b7a682d10a468ad8b3", "mcq-dbd90022e93c4047eca6d61e", "mcq-dbdd11fd5961536392a92cb1", "mcq-dbe0047cdd11e2befe8bc587", "mcq-dc034cba2bb5ba38b87ef87c", "mcq-dc159d6b533cb3b7f545a983", "mcq-dc21fd0361b3bfb04bc331ba", "mcq-dc51c43934ea045a98434f71", "mcq-dc5e56c7d334b19a12b59481", "mcq-dcafecf9543c164b7500d2c3", "mcq-dcd898332eb22c9592c689e1", "mcq-dce0759d3dc5ee57e7d42873", "mcq-dd1332efa9d3953d5ae7851a", "mcq-dd3161132f04586c684ae231", "mcq-dd5191fb5e0d6188c245a9c2", "mcq-dd710d2ae117325043a3b9d8", "mcq-ddc41cdea6a68b740f1b447a", "mcq-ddd64aa1ef33a9a0ecab66a2", "mcq-de34c0dd55678ccf1f166e61", "mcq-de625b9e324bfea06a586c39", "mcq-de9236913574dd00a0387f9f", "mcq-dec78682e7000b9d0b50bb85", "mcq-dede90e54c1a02114e8bb1a8", "mcq-def61e8caade30d13b59cd2e", "mcq-df48fe04a1ef99cf9c29ad6c", "mcq-df5b7b8f0514651c670b3fdc", "mcq-df5f0e0b3a44f67c5a031888", "mcq-df864c4d41ddbefcf7948016", "mcq-df8cad7b04fb2c606cfc60df", "mcq-df8d82c1297db051571bb46f", "mcq-df952fcab79a2dcbf2140ddb", "mcq-dfb5c7ca0b0753f287cbd369", "mcq-dff3932d57cdd2c37856a2fe", "mcq-e015d220187c01e2ae21cf23", "mcq-e0371fb89eb1523da1dbadad", "mcq-e05199800eaaf7d940fdfe23", "mcq-e055ab0b39fb1a52a832304e", "mcq-e06f568b0239f1e5daa693e5", "mcq-e080e3ccc24df041d622a648", "mcq-e0bf606631d39d978d9c5c9e", "mcq-e126f65af435fd07d1561677", "mcq-e178afc89a241666af2a9a09", "mcq-e18676d21b0ab30b7a7e2180", "mcq-e1aa391650e3e203dafe00c8", "mcq-e1fe50f3b66f8a0d41d1a999", "mcq-e2100ebcbca4dd2867150799", "mcq-e24d400d602cdbfd19fd7089", "mcq-e25e4aabace92dfb737c4053", "mcq-e286fc4113925af373df4712", "mcq-e28704da0559b5fd4ed7a042", "mcq-e287134451d352d667a7ec85", "mcq-e28e1422caebee408f6de4f0", "mcq-e293d112f35979c17664478d", "mcq-e3004debd67d670728d3713d", "mcq-e320e2336fe1ba08a8874ccf", "mcq-e3460129cd0ecb53aedeb74f", "mcq-e34dbf0a8936df4b81001064", "mcq-e36416334a1fb52485d3b8a9", "mcq-e3b59e4130a16a93bbb98048", "mcq-e3d10a857e07527d2c01f50a", "mcq-e3e50422b2b80726d2954e05", "mcq-e3f19e69e262a88b0d55fb6b", "mcq-e43264f96080c41306305f4a", "mcq-e454647e0b1eb59b6a7ca68f", "mcq-e45cb6c6ee4d3af42c798a9e", "mcq-e466b225c41e8fdcf5307fe5", "mcq-e48d382eeccbb00f20db6b06", "mcq-e4aa55656625577ab9c40267", "mcq-e4be88bdcd40802bd26db445", "mcq-e4d60dd4edbfc1b7a048a41c", "mcq-e4e165206749fd01a6b6f019", "mcq-e4fc9a27c99fc92d7fe46ffe", "mcq-e51257b673dba22bf1696e12", "mcq-e528693fe9e1aa39f642c884", "mcq-e5b9ffb2406faf2e6f3ce650", "mcq-e5bc9c13963cb6aa77faae2f", "mcq-e5c5254e7779bf98b5272109", "mcq-e5fc2601027857606d1b2629", "mcq-e6092683f0d48bf927f6f879", "mcq-e61cedf5679356db72709f29", "mcq-e652baa04f4a650b57761ef1", "mcq-e6aca47d3e98130efa2e2834", "mcq-e6d203726e35c79503309607", "mcq-e6deffe4211f7bcc6c702fd2", "mcq-e71dad15c77ed3c114e51064", "mcq-e73a66699bb3b382a36f4793", "mcq-e74765c6da8535f2c44c9733", "mcq-e76cce955733e7d119886e6c", "mcq-e76fc351700b1c285fc9c809", "mcq-e7987ed01fd936174a22e8f7", "mcq-e7ac8258c9ea03300adec483", "mcq-e7af1feb5db30015563d7dd4", "mcq-e7b19e4e91bcb638b7e68eac", "mcq-e7fdd928011c4c37fd43d628", "mcq-e83617026b0c3f51c914e2d6", "mcq-e8482e204c5ed512bec605e9", "mcq-e86c4148c805cb086285eed5", "mcq-e8829015d515c43ed7936ab8", "mcq-e90d509a57689336480c3b2f", "mcq-e91c7135332059d06279a052", "mcq-e94f62895d7affb192655c28", "mcq-e94f8a689091f0e2f8439e27", "mcq-e99608483295f8c27035046e", "mcq-e99c70e470ddb1d38dea9c3e", "mcq-e99c86220a4824ffde49858e", "mcq-e9b1919d0d9fc9d10ed29abb", "mcq-e9d568ecc9ed6a625e61c6d7", "mcq-e9d8a7a8abf6bc9939d7553e", "mcq-e9da5f70fa5cc83eb35a5aa6", "mcq-ea3d2af67e4232079cd66c85", "mcq-ea62ec83c87d68d988f4c8ad", "mcq-ea9ade2bca7270bf429f110d", "mcq-eab434c2b9b9875a4505ce21", "mcq-eac0f02677e2874611baa511", "mcq-eacf72c95e7688e0a083e94f", "mcq-ead412dfc392d2e5a3382df6", "mcq-eb01001e6c2833dff7aa4824", "mcq-eb03c06be10dac145fe4e70c", "mcq-eb17c7f5d63e7c4c5d0792c6", "mcq-eb262b0222becf0d8a469e15", "mcq-eb37d809845cd0eca69dc309", "mcq-eb783e907cd893a4c286d317", "mcq-eb930fa58023870834e4de2a", "mcq-ebc121a677a9b0662abbb08f", "mcq-ebcfb05d028165d39579edf7", "mcq-ebf24c2ef4b31a658cc5c2ef", "mcq-ec192fada41f3259be29772f", "mcq-ec34ac7a3e56cf417d7d53f4", "mcq-ec3fb40e69e30185271499ad", "mcq-ec401b1215b6a962eef99c47", "mcq-ec5c0a8705222336fc9d4d57", "mcq-ec5db96ee3d5dce1edde81ad", "mcq-ec8eea2639d6069c39c80b1e", "mcq-ecca9426b723e22c342da97e", "mcq-eccfa1dabca20ade91efcb73", "mcq-ece7ef5ed3e7fd552372ff30", "mcq-ed093188788b9cde66b841a0", "mcq-ed0985fcb8cad6513cd0a189", "mcq-ed1780e7e9c21bbbae2bc8ef", "mcq-ed3da41820b68acbe0dd7950", "mcq-ed3ffe647911f3b39bccca29", "mcq-ed71e22138431121e6efcc32", "mcq-ed967846fe968c3c7afb2e1b", "mcq-eda4a8e020f49643300f7945", "mcq-edc407042d3982429eec2f82", "mcq-edd8a68dfbe51469e43da126", "mcq-eddf0e6ac4c00b9c86c06d04", "mcq-ede243a9ac371de617feac44", "mcq-ee3f8b4e85169010669cb0ec", "mcq-eed14a6767675daed0e068b8", "mcq-ef4e683f2133096fc7260d0c", "mcq-ef4fba8f2902602352e0d03a", "mcq-ef5c16a8e7402b30cbe2749f", "mcq-ef5fe83bde9b004c083b5b3e", "mcq-ef673aede6d1ee27b510bb22", "mcq-ef724ad5ad32f81aae8c1410", "mcq-ef85d0464735b7a8d81f6c21", "mcq-ef9d040a6676e98eec55adda", "mcq-efbcae8d8042c4f2d5d4cf57", "mcq-efd34e20581ebe483aa30e76", "mcq-eff7bff7f17f477d47ce212f", "mcq-f01a049245e3b8b2ef9c1448", "mcq-f01fba6a00b575d64a0a9d3b", "mcq-f05e5b201b766b57ecb841e2", "mcq-f05fc2bc946aeb3d5b29ad18", "mcq-f0667686cfb0ca76d89a2b4b", "mcq-f0a79e1322b74e2dd2825e3d", "mcq-f0aa7f82242f6b6b94393715", "mcq-f0c69a890ab8404b71db0f31", "mcq-f0d8e0f9f99056cb069b4be3", "mcq-f0e487f2b65842ecf04ed41d", "mcq-f0e83b27fb7e2e8f846b8726", "mcq-f1059f1832385fcb7a77ad09", "mcq-f10a2bec4877e1920aecd0b6", "mcq-f112528238099ce7ce5e3a44", "mcq-f125685f5421d96340db5a8a", "mcq-f141dc7be3af3a5ca5127fcb", "mcq-f1479e80b1cd341e053326eb", "mcq-f184486b7b5d4764737ee44c", "mcq-f1920f1225c0ee998741b2b4", "mcq-f1931fa1acbe4ffa8a3899eb", "mcq-f1b1fd6d4f3bb4bb9e82dde2", "mcq-f1cc13450fbfa60b3cef2c3c", "mcq-f1ef3c7038a467d19ca93914", "mcq-f251a6ee3048289660fa7a8e", "mcq-f26954a7524c4367abb0bb1f", "mcq-f2ba0ed033d333e9d83ece7d", "mcq-f2dca2721395c791023099bd", "mcq-f2e7b17610f906e2bfcc60d2", "mcq-f2ef0faf15b866f4af4989df", "mcq-f30028539307c40ad42d8153", "mcq-f351cd53924afcb2c36be833", "mcq-f38c7ddac35cf3704155870e", "mcq-f3ad0f8db2f5eb1989bd21cc", "mcq-f3b482fd71e3f06a9c3e7b2c", "mcq-f3c558308e36bb347ceecfab", "mcq-f3c80a4b6b9a9c733935f6c4", "mcq-f439df01393cd37b54a8f8d7", "mcq-f456fa9711d13e958676e8c1", "mcq-f47a54166e06ee54b78791ba", "mcq-f4e59b4bbad8011092b0bde5", "mcq-f4f12ee003cab6e54ec1571c", "mcq-f4fb63f9570e3c340599fc59", "mcq-f537d562de8ef96f379ecd7e", "mcq-f5a76c8f94ac2cbab52ca145", "mcq-f5b1ceda59b12245f1ad5425", "mcq-f5c01784c8a6a219168f1236", "mcq-f5dfb67814c0c2d4a1a83971", "mcq-f5f51f6861c4af15ae983c0e", "mcq-f60f01d0ad546958eb197920", "mcq-f61526d6f3a2b880b1a2a6eb", "mcq-f63ee6f470a294e257ad3c07", "mcq-f64678686f8db7af0ce8e2b2", "mcq-f6656b0329d3e2ac84597569", "mcq-f66aaf2eca8cf506cc5f0163", "mcq-f67a632ed287993894520bf5", "mcq-f694c48f21f8f2a221eb1736", "mcq-f6af8f01445c5964e0d63c90", "mcq-f7735918f08e6078d520ac33", "mcq-f779540fe0e0a119768488df", "mcq-f7d0ce44633c1eb003b8e277", "mcq-f7d35dd38a1848bdd00d204a", "mcq-f8083e85ca5f33b0106da4bc", "mcq-f834266bdafd4971a15c4aa2", "mcq-f841cf856a7aeaf4bfa51422", "mcq-f852c3e43a8f8237c531b2cc", "mcq-f856d60d69318d56b9d040e2", "mcq-f87a62b862bec5e9fecec234", "mcq-f889959e6d6d33ef99407c9e", "mcq-f8a109b26a7876499628988a", "mcq-f8a2e497cc179c1f260067b2", "mcq-f8d363e966272961d68e299c", "mcq-f8e0859aaeffa8d21512a809", "mcq-f8f97fba3bb65c5823b4e2d9", "mcq-f91a5486a36aaa33c2f50fb3", "mcq-f954429720bdcb467d94a119", "mcq-f989d471359fb9bcf33889d3", "mcq-f9f713a941f2f2e330c614bc", "mcq-fa12d74c7ad0a688dc6e7762", "mcq-fa1b58b12edfc7b28c073a16", "mcq-fa4e88bfd8f829f6acb3ede1", "mcq-fa5101711f10f297a625ec0b", "mcq-fb203b324e8a2bd294d852d4", "mcq-fb2e6ab4bc516c4e52c1001d", "mcq-fb34425c12df7c5402abe4fa", "mcq-fb370040175d351ae9851763", "mcq-fb5c75da7fe144119f7eff71", "mcq-fb7876f48837c2cd5f94c43d", "mcq-fb9e69a10f09944c3ad8cd7c", "mcq-fbab74483058dea0c6e43f2c", "mcq-fbaf9e3019b3dc8782080787", "mcq-fbb65e87d527581315d89dd7", "mcq-fc0025120aef5554430c287d", "mcq-fc511bfe562f1d8c86b43e3a", "mcq-fc962fbcc47c09b068628950", "mcq-fcb5e1ac7984d3d4b2e47a59", "mcq-fcc42f7c6c5a2250fd4324d9", "mcq-fcceaa876c9a7e7df4d7b244", "mcq-fcfddf18465ff8cb541b1aa7", "mcq-fd51bc3bce1466aa24bed4d2", "mcq-fd861714369e2520fc9da115", "mcq-fdd2ddb703dcf9a50090f154", "mcq-fe300cf3f5d609cb2b0df2d6", "mcq-fe6cb39cec83def8fa43e4f0", "mcq-fec5d20d48759b45264c4f9f", "mcq-fed6f1d217902c34dafe6e04", "mcq-ff08ca9a2b5011aab00e9759", "mcq-ff1bb9a8fb50801f49be7e43", "mcq-ff2140c67b189b2ccab39f72", "mcq-ff25275340a5e8a1d0040699", "mcq-ff3279cabf535a4a79141201", "mcq-ff580d2ff2cd289c6a718412", "pq-0036ad8d97be135a", "pq-005f6c6ef89d060b", "pq-0075713216ee38ad", "pq-00a149d264f62ff9", "pq-00aea479ff83d7db", "pq-00b4d18afb99d687", "pq-00b985af2651f709", "pq-01202ba7a23020aa", "pq-01226a3e21b281d0", "pq-015aff4c2dc44fc2", "pq-01608d068820d439", "pq-01658ca80712fffd", "pq-016f979062c8befd", "pq-01bdbb00c9778ce3", "pq-01d746e9c51b08bd", "pq-01dd3d34c9a00cef", "pq-020fe42d58f4e552", "pq-023274ce477bb37c", "pq-025e92ec7c86e8fd", "pq-0260d183d181270b", "pq-026df2b7de78b41d", "pq-027f01a0ea7e8cfb", "pq-029756d5d28c4a3d", "pq-0313a916dd2ac062", "pq-0367ce65bb5e977d", "pq-03ffc00bb04c0cc4", "pq-0434b68b611d8bed", "pq-04470c314c45b31c", "pq-04dd30fdb0959626", "pq-0516500536da5a49", "pq-05206fea3b77638c", "pq-052f3c7d276963f3", "pq-0561690866f9e58a", "pq-056526a9079de273", "pq-05a13507c91e65d6", "pq-069f14add41e7fdc", "pq-0720ec6c0aa1f21c", "pq-073b8038b6e489d4", "pq-07bc0d425df19d76", "pq-0884885428eec0c6", "pq-08dc2489c6a0178a", "pq-095f30bddfcf4747", "pq-0985abc0a1a5e856", "pq-099b20eeb36ac198", "pq-0a2eb8fe0431df28", "pq-0a78f3b885bb9abb", "pq-0a8183fff5176014", "pq-0aa92656dcde5299", "pq-0b5cdd85e7b74222", "pq-0b62db5b1032f160", "pq-0b8482434f9e8ee8", "pq-0ba4aabb55d02325", "pq-0bca96b19eb1d5cf", "pq-0bd0d8ae4332edfc", "pq-0bde1e693837bdf4", "pq-0bf47548a9d61359", "pq-0cb388903be296d8", "pq-0ce36306fac12c03", "pq-0cf58716bcf83355", "pq-0d055d58ed3e0ff0", "pq-0d11175747ce0633", "pq-0d1429eb57746caa", "pq-0d37d74a40bca4b2", "pq-0d53adc79f64b649", "pq-0d83901f7caa12d8", "pq-0db737e32fbdbf5e", "pq-0ddfe65e2139d6d9", "pq-0df239d7527f725b", "pq-0e2101db38315314", "pq-0e234072002ff2c0", "pq-0e2dcdce1dd264cd", "pq-0e300c65822fb618", "pq-0e363d9d637d0d73", "pq-0e396a43639c01e9", "pq-0e5aa3a724ae7ef7", "pq-0e71ea9ea9fc6a43", "pq-0e85057bd64a3e4a", "pq-0e8b20ca552b5cd8", "pq-0e9f682ffd7b4345", "pq-0ea1ddf6262fc240", "pq-0eaaf171091f062e", "pq-0f02562faa9df0be", "pq-0f11ee7a5a7ac7b9", "pq-0f542af76d96ad86", "pq-0f6c5e7761f3187b", "pq-0fbe0e9566817590", "pq-0fc3d53b7b5ac4e8", "pq-0fc909bc3ed86802", "pq-0fcb4853e98304f4", "pq-102a62dfc59d2123", "pq-10783caecc499e29", "pq-10b0b169b9b9e136", "pq-10cd2697079498c4", "pq-10f4b273c1aef3ba", "pq-10fb8872a2354430", "pq-11928e4943f7c593", "pq-11c40df39da45b9d", "pq-1263294a3d03c5b0", "pq-1276013d77760aaf", "pq-129c703786bedebc", "pq-12a422d9fc75c2eb", "pq-12ac8238f841bc0e", "pq-1302de57f0cffe36", "pq-13a381155807de68", "pq-13be5ebd0035640d", "pq-13d323dd78a914fb", "pq-1440f208159d7b21", "pq-1478c5fe9256cc3f", "pq-153ac2636bad6aba", "pq-15b983129bede0b9", "pq-15fd850c63d9b21d", "pq-160fd885b2bf55f7", "pq-1670cde551234f06", "pq-168fdedfabf9f005", "pq-16a3df49046ba58f", "pq-16abb55cbfc1b78c", "pq-16c296c837b81981", "pq-16da486cb1061f8d", "pq-16e7eff287c10e32", "pq-17103393cc183cb5", "pq-1711ef2da5d8857e", "pq-172df9966041cfea", "pq-1795202ecca59735", "pq-17c2e237cbf8d0ea", "pq-17d5a4bc6d450d33", "pq-18302f5677b3a456", "pq-18ba01a6c6374e40", "pq-18d1b05d535fd4d8", "pq-1921265f81b348d8", "pq-192bbe25e93561d2", "pq-19d3251581019721", "pq-1a95b7cee25f5c68", "pq-1a9e5ce9e0ae7d1f", "pq-1afc4f8387448087", "pq-1c114d66c0ab0a09", "pq-1c17200921cc8b7b", "pq-1c3bbee427802292", "pq-1c3ed0ce5fe629e7", "pq-1c814c7bc7c55000", "pq-1c8745d2d064b560", "pq-1c9cb444cb49912d", "pq-1cb6c9861f283a5c", "pq-1cb7c95b4c713456", "pq-1d69323649cd4a1c", "pq-1da5cf6a6c576aba", "pq-1dbe0cd80d7777b1", "pq-1e0c1c0b319a6516", "pq-1e82239e110c7573", "pq-1e89878f8db182c6", "pq-1e971feea2e3cc37", "pq-1ea8690fd8e75873", "pq-1eb5e37da57504b4", "pq-1ec66101a70f8f22", "pq-1ee47615e76b6108", "pq-1f5c69696c3b39c9", "pq-1fa9ae7229e5186b", "pq-1fc6a6ca8b0bd642", "pq-204d0e51e8a5b170", "pq-20731c3ae52b93c1", "pq-209a6432399f7dca", "pq-20b7db5e363aa5b6", "pq-20c5da5c21097a83", "pq-20f3cb8fd1374d35", "pq-20f70a3a23b9ef77", "pq-20f948d141d83151", "pq-214c871610820c54", "pq-216db5b070891829", "pq-2198272e8839886f", "pq-21a731b8ee26b0b5", "pq-21bbd48d408b03d4", "pq-21f8fcf2ffc63245", "pq-21fb52feea1cc1ea", "pq-21fe4f436bb13cc1", "pq-22196812e0c35eec", "pq-22aa54779fe86f85", "pq-22cd8f5d122c11f1", "pq-232ff5d06f4884cf", "pq-23759d81c9f297a2", "pq-23abe77085e0962a", "pq-23bafddff629e656", "pq-23d9ecc763e9c690", "pq-23fc13d29b3d382b", "pq-24374e4e493fc74a", "pq-24674f8f5efffe13", "pq-24b914b5d9fb7446", "pq-24f193443ccfc458", "pq-25232d03a99d807d", "pq-254ecbf969bfb12d", "pq-255ebba3d704ba26", "pq-256dba30fdc9ecc0", "pq-259fa0d8ebd78354", "pq-25e10309613e2853", "pq-25f4c349d37b65da", "pq-26d2ae2e3eca306f", "pq-26f0c342e4970a4c", "pq-2729bb5c24268d3b", "pq-277cc7e0963cf3fd", "pq-278ae9a8912a5d0f", "pq-27a53ddcc04c9a05", "pq-27b8c594682faa1f", "pq-27ba24fa4c58f2a5", "pq-2810a8f75cea6013", "pq-281bb01b00f1eddf", "pq-2865174479640e43", "pq-28f71cc2cc422f07", "pq-29eac0278c015e7c", "pq-2ae3fd9bd316f3fb", "pq-2ae8e0fb6330f35f", "pq-2b066ea867a44ebb", "pq-2b0869091bd29d4e", "pq-2b08ad3f3201f206", "pq-2b6103ac6eb022eb", "pq-2b9ce97e46f08580", "pq-2c0e160b8dde839f", "pq-2cb5a3f4a6f8bec1", "pq-2ce85cba95577182", "pq-2ce93d9c2f2325d0", "pq-2cf30b4bccb10d75", "pq-2cfba03ca5a3a9db", "pq-2d61bd633a9f7b67", "pq-2db7279688f339bf", "pq-2dd7f60e639715c2", "pq-2df768d76cc5d3c5", "pq-2dfbe6059af9a5b0", "pq-2e0d3bc0ec2579af", "pq-2e0f2b2560ee1e46", "pq-2e80754f37cb49c0", "pq-2e82b3e678dc097b", "pq-2ebb630a957f99fe", "pq-2ed7398740eedfa4", "pq-2ee34fcbf6eb0c5f", "pq-2eead04bd9fb8835", "pq-2eed0ee2c46e0839", "pq-2f700a514ad0951b", "pq-2fdb6e6c12e5b34a", "pq-2fdc7662ad19995b", "pq-2ffbfe70da9dd576", "pq-301609479487c344", "pq-301847def3d31b32", "pq-304d5b2c3589196d", "pq-30f9c16c58d37fe7", "pq-3105a8865b405ab2", "pq-310cf147da0209f0", "pq-316b8822e4e70d00", "pq-317a92ac45e6d030", "pq-317c577b1f27f50f", "pq-31d932fb17fbb5e1", "pq-320e9ea519d460fe", "pq-3219e84f628f66ac", "pq-3326b5d56b46e5b6", "pq-332e4b6e7705d6f6", "pq-336db39058ae7039", "pq-336dc9dff498d156", "pq-33a78f5700684058", "pq-34bd6d47b30f441d", "pq-34deb8634269deb4", "pq-34f88f05f8b6af33", "pq-3501d76bbb507bb8", "pq-352584ca80ab806b", "pq-355eac2c1c471c7c", "pq-356938625a5577c4", "pq-357011f78c62db00", "pq-35725c8b7efdafe5", "pq-360aa2c895cb3cd1", "pq-360cf788051647c5", "pq-364edbf2685e29d7", "pq-36cc6ee7dccebaa7", "pq-36cee7f0e47e8bbe", "pq-36e7d9912f0fa8c8", "pq-3713bef624c02316", "pq-373d5c449a5d7fb1", "pq-3765093192f34854", "pq-376593be0ca64265", "pq-379d7e97afbf0f23", "pq-381771e175979da7", "pq-381a930d5c3397f2", "pq-381c2473e6c6cba4", "pq-3851e4f2d50d0e30", "pq-385c724e9b0f3556", "pq-385e71f3df5e3aaf", "pq-385f84e253b99b79", "pq-393bd916dcbda0d1", "pq-39507beb55e91038", "pq-396541a3e8a3ca6a", "pq-399d6d73cbf5a5c3", "pq-39b979113bdc4089", "pq-39d78e25bd5a1dd9", "pq-39ddf733e1a035c1", "pq-3a086a7db3f60f33", "pq-3a399c125d2abb44", "pq-3a5d33fb02707e99", "pq-3a7f1d996f52b4ad", "pq-3a9c4250f8eba769", "pq-3acebfdaa37fd702", "pq-3b0ae00be4dc021b", "pq-3b0f5d3942a0412c", "pq-3b23fc82e40db103", "pq-3b30969d46dcf89f", "pq-3b674076a3a6206e", "pq-3b74a4941f8ac731", "pq-3b7a8af52431e5bb", "pq-3c1a1dbd3f9a67ce", "pq-3c1e9aeb312ff103", "pq-3c20c9e010d196c2", "pq-3c345198b333d571", "pq-3c5afa0495200e5d", "pq-3c5b0249b90d594f", "pq-3ca20be97578d30c", "pq-3cc1f70df7e3a883", "pq-3cd056d61afdfea6", "pq-3cf41e6f51ea2836", "pq-3d6653c18143babb", "pq-3db610befe62a36e", "pq-3dcac87e8780f977", "pq-3ddbc0b4df5175b4", "pq-3e173548703b5b63", "pq-3e1e8e6ff9da3e51", "pq-3e5af95f067994c5", "pq-3e5d4406f7a1db40", "pq-3e6fc4860ab516c0", "pq-3ec258fbed90e79e", "pq-3ed134eb3755fbf7", "pq-3fe88fe8001755e5", "pq-40295cbd2cb77ecd", "pq-4062fbb9566c6677", "pq-407ce874b5bfa45d", "pq-40a685a4d6896030", "pq-40a7c240aff7f9da", "pq-40aec199b4fbcbbd", "pq-40b5902e59f43333", "pq-411871a6359efdcf", "pq-416e1d74f909d756", "pq-417d77300893b958", "pq-418e33949e164437", "pq-41bdf8d67403a0e3", "pq-41d9d9541a63d119", "pq-420a407718b105fd", "pq-423ce79bba194860", "pq-42729c3581f59110", "pq-42ad980993f935dd", "pq-42b354bd7b8db1d3", "pq-42cae3063c11d7f1", "pq-4326188734595cf6", "pq-4328611ce004e88a", "pq-436bca3c525174c4", "pq-43ad8d9f2381850a", "pq-4463ff7e08e52a1e", "pq-44a0cf3c9a537349", "pq-44e34ec128cd702e", "pq-458d36537be0b036", "pq-45bf1116dbceacb2", "pq-45e04a7a364d1311", "pq-46122ddcb02eaf15", "pq-46264c6acfa31620", "pq-467063ea174c9667", "pq-467404704f5217c4", "pq-469c4847deae72e2", "pq-47185554ccf947d9", "pq-472030703c2a853e", "pq-4782a892f22e2829", "pq-478725c0b6b806cd", "pq-4791b31ce09fe1a7", "pq-479fc214cd27fb80", "pq-47b9dfbb1e51047e", "pq-47f66e574b13552e", "pq-4820bad1d237d5d9", "pq-485394ad827f62d9", "pq-487325ca3f939343", "pq-48a1bdaf3a05cf88", "pq-48a45d64594324a6", "pq-48b34b5f356d7079", "pq-48c15466195b8e11", "pq-48c8ade10fb6587c", "pq-48de08097445316f", "pq-4930190fd93fb6aa", "pq-496b0a9f0400e575", "pq-4984ea4f85832ea3", "pq-498e98a828215d02", "pq-49c0b2a242feb62f", "pq-4a3ff0e4881e8769", "pq-4a7fdf6df143dcb0", "pq-4b4cbe6a200fc9f3", "pq-4bcd2fc8a236b0c1", "pq-4bdecadc0955dc99", "pq-4be10973b99ff8dc", "pq-4bf421c25f175abd", "pq-4bf66059dd379382", "pq-4c056ae36696f2aa", "pq-4c2fed9ae606bfcf", "pq-4c61d73e58a79687", "pq-4ca2088ad0fb7349", "pq-4ca9d5ef23e506f9", "pq-4caf628340c665fc", "pq-4cba178646f6ae64", "pq-4cc922102a51620b", "pq-4d095876313c4e9a", "pq-4d1a9d5d485102ed", "pq-4d3f8d79e349c098", "pq-4d594209683bfdbc", "pq-4dd2020f435baa18", "pq-4e322f57d7b2e475", "pq-4ea0d20d685bd717", "pq-4ecb3016211c0080", "pq-4ecfaf95f7c1e150", "pq-4ed42cc3adcb5302", "pq-4eda3aa0fe7b6bfc", "pq-4ee2d885c17515d5", "pq-4f29ca5039ae596e", "pq-4f2ab297b40ef688", "pq-4f43aa3974d44b44", "pq-4fed43c831cc2a4c", "pq-4ff8a53c529bd9ba", "pq-502386bbc93a5128", "pq-50da039a10f35855", "pq-518c9aeac7b17631", "pq-5193c27fcc04939a", "pq-51ac1c65759e3ebb", "pq-51f0fca071a8b11f", "pq-52569badf512ec7b", "pq-526d6d6fd6757e86", "pq-52cd74f9db9d4d82", "pq-530eb839659200c2", "pq-53124c125a8e0fef", "pq-531dc2c3062cf1b4", "pq-534c7f882799b480", "pq-5376577ee7441b2a", "pq-5380e4dac68c71f5", "pq-538562088b1046aa", "pq-5388cf2f37d111fc", "pq-5399982d5728e2a0", "pq-53a053f28744df75", "pq-53aae14e2760e421", "pq-53b46e91a00cc4c8", "pq-53be781241667be3", "pq-54a88c585fc9be12", "pq-5526b5f3f093f0df", "pq-55507f9ef428c3c1", "pq-5555f6c0036b7f4d", "pq-55bbd9bbf6f68a7a", "pq-55bc8a0c6b480e04", "pq-560cd7d67ad3731c", "pq-561f002fa14dcebd", "pq-5625cec438e85d94", "pq-566997d2c02709ba", "pq-56cfc5ecbc011817", "pq-56f3431600b722f1", "pq-5707e5eb6ae814d9", "pq-5716f075fe33dfc3", "pq-5733d158e67b0298", "pq-576504708fccee6b", "pq-57ae45d59a72331c", "pq-581803fcf8b01a84", "pq-583d7cddce9875ce", "pq-58a6540dcbac2196", "pq-58bc6901610688d0", "pq-58c4692116ce35c3", "pq-58f1a8f11614fa16", "pq-591658d7df4266ff", "pq-5940a071f04d4dad", "pq-5950f8c9c6ee9ed6", "pq-595815df69812ada", "pq-5960de42210a7267", "pq-5984a7e3b2d59236", "pq-59988b371a1816aa", "pq-59f24a563d251b74", "pq-5a472e278a2d53aa", "pq-5aa2db34b782a1c5", "pq-5aa64c69c0ba85e6", "pq-5acb76b1010d95cb", "pq-5b16d5d8cf743167", "pq-5b2c1bcb21389ee8", "pq-5b42e22eade2e040", "pq-5bae6aba82ad33a9", "pq-5bdc0d8b81441457", "pq-5bf48c1378dabcbc", "pq-5c8b1bf1c8d56513", "pq-5c9850fe728948d0", "pq-5d646443d0f5f318", "pq-5db0ac77310cf6c1", "pq-5e03364a951cdad3", "pq-5e201ea87ae78357", "pq-5e2da7ad1108bd73", "pq-5e664b858d4329ed", "pq-5f135448f850acdb", "pq-5f238b88b6f6fdaa", "pq-5f3d6b389a80d972", "pq-5f55e0ba38b443b4", "pq-5f624b5cde93e025", "pq-60064c1c05880775", "pq-605fdcc273b8c00e", "pq-611033b70f332786", "pq-61622bf80bb6824a", "pq-616752c5954c9cbd", "pq-61cabc20418e5290", "pq-625584221195a549", "pq-627138154ba438e9", "pq-629795221929e336", "pq-62b7a2227f005420", "pq-62c3c463d02c5bb4", "pq-62f1720429bc84ed", "pq-6363ce22abe8c10b", "pq-641682e5d75f1889", "pq-6489ffe956760bd6", "pq-649a5251d090558a", "pq-64bbb64fddb70eea", "pq-64cdad91baf1a903", "pq-65159c51d452f98f", "pq-6567aceb12c8962b", "pq-65723a47346a7b67", "pq-65838368bc19171f", "pq-6585c1ff4dd6dff1", "pq-65b8260e27dcf141", "pq-662269d7dddd80af", "pq-662a44f3a7ac4048", "pq-663fdba0ae5a32c6", "pq-66adb06e71cc72f3", "pq-66dbcf29c66b8b24", "pq-66dfd48e1407b107", "pq-672a915daa5a2ea3", "pq-673a5a0155c0c62e", "pq-680ab59529b1da6f", "pq-6830f3ac47eb4401", "pq-68381cfd31929b41", "pq-6896d22841377c00", "pq-68a46a87f4486dea", "pq-68b62f1a5c31c181", "pq-68d993b80375f476", "pq-692b529de063733c", "pq-6951990e50b5c772", "pq-69531efac5e60d99", "pq-696d4aa2c30af918", "pq-6a242adfa51cc383", "pq-6a2f29526e115eaa", "pq-6a467b6689088297", "pq-6a61e13b1286df1b", "pq-6a7a5ff225dc25a6", "pq-6aa18570f9f6ff2f", "pq-6b8941670bc6bac9", "pq-6be0ee61fa14cc3d", "pq-6be11d8bd7d5745c", "pq-6bf0281542fc5b40", "pq-6c0adc2efbd05f74", "pq-6c2f08cc4e525e84", "pq-6c6381ac9b2f85bb", "pq-6cf1b1ae04b0f459", "pq-6d00bc38f7cde9a7", "pq-6d68f06aa932f966", "pq-6d87309e315427a1", "pq-6d896f35b8107dbc", "pq-6e09bbe608174564", "pq-6e18d13a28202257", "pq-6ed59a06dced98c4", "pq-6ee23438f1939620", "pq-6ef3f36b335f1a0f", "pq-708e829c52eff2c7", "pq-708e87b9b0c765fe", "pq-70976cc620462879", "pq-70a67750cdafc11e", "pq-70c87d5f08d94937", "pq-70cd1254ddcc5734", "pq-7113fd5b4f07a060", "pq-7153e43d699381f5", "pq-7184d76ad4ce6a6d", "pq-71e8e8c6cddfc0ed", "pq-726c58736e1cfb67", "pq-7299ae8323dfda3b", "pq-72d7654be920106a", "pq-741d8f0ac683d2e4", "pq-743ba41e21bb6740", "pq-74e6dba929bf526c", "pq-74ecae3130a90405", "pq-7516423eace0a817", "pq-75c6f230d060f083", "pq-75e0a03291e7b36e", "pq-762af026d6b2ae53", "pq-762d1b3c948a21e9", "pq-76478fcd21aa9ad3", "pq-769b849b466dc1e7", "pq-76adacf497bf97ec", "pq-76c6c561d52eb07a", "pq-77170f60028851eb", "pq-776e9ee90faf90fc", "pq-77da255f0ed16629", "pq-783de901a716c43a", "pq-78b1217674b78fa7", "pq-78caa2cafe9cbbd0", "pq-78cade9c3c1987db", "pq-78f3ade8bac56e71", "pq-793cfe7cc33edb19", "pq-7959dc1a8f7f9976", "pq-7a0ccf7e5206bc65", "pq-7a19ad510399aa1b", "pq-7a27a5e74a14c969", "pq-7a57ddb7095bc9b7", "pq-7a5fcad9f8d3cf99", "pq-7af9a133cd7046c4", "pq-7afb7d2694df0184", "pq-7b0881150473f01c", "pq-7b5c1dd727e2beae", "pq-7b78d2bb94f6739c", "pq-7c0a8943b842151c", "pq-7c2eb521d093e3d3", "pq-7c620c960666a05f", "pq-7c9dcca46226c581", "pq-7cf941b5ebfd6e12", "pq-7d18836c6cce2b5d", "pq-7d1b9bd70ff64522", "pq-7d2aa66113ff9622", "pq-7d3f435fe3718fe4", "pq-7d6a4a966a95980a", "pq-7d8a98a0b19c4e65", "pq-7d8e1ba177cf6f5a", "pq-7dd847e928e2a59a", "pq-7decd9f9b1c62ea5", "pq-7e17585c46b8da52", "pq-7e79b4a6dd4d6f3a", "pq-7e7b160b4523f099", "pq-7eaa9bbdc79fb293", "pq-7ebd32ac19d610fe", "pq-7ec5cdbd619152ce", "pq-7ed9557562a299ab", "pq-7f362cf2ca40c24b", "pq-7f5fa0f7f2e55dcd", "pq-7fb6b9fc4b6d27c4", "pq-7fe93c816d836269", "pq-805fae876f7432ca", "pq-809f697bb6a78c77", "pq-80a22384da19805b", "pq-80b260ace1e76e0c", "pq-80fbbe94c43eeb4b", "pq-81195db5950f781b", "pq-8145d3e39414516d", "pq-81a2a3990aada93f", "pq-81dc35e8cd730e55", "pq-820bbf580ba01a63", "pq-822cf9c496d07e7d", "pq-8254cf109932bf7f", "pq-82d495d26cf7c60b", "pq-82fa4caa4ccbcc56", "pq-833c05e1c9f4ad55", "pq-838b05a6ecc71b39", "pq-842f6fddd99e4172", "pq-845370471b025689", "pq-84fc8e6795723677", "pq-8519581c7f049e2d", "pq-85317bab93a8d1d9", "pq-854b9bc791803050", "pq-8570f38a18e4acae", "pq-86095bedf4a3787d", "pq-8671011aebd0d954", "pq-86d9194c6fcdeffd", "pq-8707acef2d54e310", "pq-87dc9709a94788f5", "pq-881784c4a2f7bb48", "pq-8864384d84cfbd98", "pq-886a9d30dcb46f03", "pq-887ac4788b57528e", "pq-88a6ad4a32fe0fd4", "pq-891d137ef278df4c", "pq-89509f64c1a95b00", "pq-89626256c797d954", "pq-89915d12d870ae42", "pq-89a41ba012b2a345", "pq-89fe35fec04be7a1", "pq-8a1d68eb5ce20521", "pq-8a2a34de7e46413a", "pq-8a372f3362458c30", "pq-8a8cebae67f84075", "pq-8a9e2c3c10840fe5", "pq-8b6975463653eb13", "pq-8bc0d2d5d439db8f", "pq-8c6f330225102105", "pq-8cbd4c6c43c5e71e", "pq-8cd30f052b0be72e", "pq-8cdd9c619d044468", "pq-8d0e557c2e673f0c", "pq-8d5dadfc188f2d9f", "pq-8d7d0aee213d9853", "pq-8e481601801fbe5f", "pq-8e898fb3dfab9201", "pq-8e90677865b1f6d7", "pq-8e9e8c03e275dcaf", "pq-8ea7353e77664c49", "pq-8ec7d0de4ccd2d14", "pq-8ee11f3ca8ca7c8e", "pq-8f46419cb14b3ffb", "pq-8f8752af9e4dda71", "pq-8f8f27edb334ad2c", "pq-8f9c98db10bf974f", "pq-8fca5ae40d0b0392", "pq-8fd0d527dc2e2c8a", "pq-904ca7454205d396", "pq-907ac646f872b09f", "pq-9082008ad777fbbc", "pq-90dee3cbdaeea721", "pq-91138cd9af3706f9", "pq-91605f2ac1cc1b06", "pq-91682b7b57bb188e", "pq-916dfbe67b7c8267", "pq-91be8aec281f853a", "pq-91ce160508bbf1e2", "pq-92ad435e349472b7", "pq-92e9f1a923bdf895", "pq-92f17de0db2c56bb", "pq-9309fe6a1703827a", "pq-930c3d01aadb9a2f", "pq-930e7b981dc39e0d", "pq-934a6d674e1f2ed3", "pq-93c55c9b2c56082b", "pq-94b5fe63ba7f415d", "pq-951dee7a8f25d767", "pq-95c3212ae77ee0ba", "pq-95c346eeeaddebe9", "pq-966bc52e69e60613", "pq-966db9e9b1a0f81a", "pq-968e19794de6c297", "pq-96ef8f71b243e31f", "pq-96f9027fe7a2703e", "pq-9746c7fcecf3e69c", "pq-974d09f97f09834b", "pq-9786a7f47ee97619", "pq-979b60d08677d216", "pq-979f9cb56104978a", "pq-981760f046990ab9", "pq-989d39ed77f7310f", "pq-98c3d1391d5409f1", "pq-98ed5cdb15470440", "pq-98ef48bb0aa375b1", "pq-98f604800333a96f", "pq-9900dbb83f1ece94", "pq-991b50fda722b936", "pq-998b0b9eac049bb5", "pq-9a00936f0834d888", "pq-9a15257f24c8de0c", "pq-9a60010a20386af1", "pq-9a7e413e2cbb3726", "pq-9aa8b3914702de24", "pq-9aae863479a208dd", "pq-9aceab970f8a6f35", "pq-9afa2bf46a8ac7a0", "pq-9b14165f06638619", "pq-9b4ad1aed42af0c8", "pq-9b7d8063fc06a92d", "pq-9c1d6f10036b37c7", "pq-9c7607f735300629", "pq-9cae057ff387179a", "pq-9cec3ffe1c087969", "pq-9cfae6f4a37631e2", "pq-9cff6422264c010e", "pq-9d0a5512608dc178", "pq-9dc9abbb383e2ff6", "pq-9ddbafc39dabb2c5", "pq-9e1458a39e05b3d3", "pq-9e4c392022c8b7de", "pq-9e85d3c119f75c7b", "pq-9ea1c08d514bb442", "pq-9eeb6ffc1f997f5c", "pq-9ef419379c20e25f", "pq-9f272a9b0ce88f80", "pq-9fb84e4b7fce81ab", "pq-9fd0a83159cba5c2", "pq-9fdf65491b061ab1", "pq-a015886c6644b967", "pq-a02fc2bd015342ad", "pq-a08c232803933be5", "pq-a0edb1b9425eeaf6", "pq-a0ef84f5d2c7864e", "pq-a1452f0371318654", "pq-a1a1eb0a3b303225", "pq-a1af82d38189de8d", "pq-a1baa77df41062fb", "pq-a1cdeaff86f778ea", "pq-a20d8b638f37e6db", "pq-a250198e9262907c", "pq-a29c6ce8d0fd9954", "pq-a2a2a436fa4dd0cd", "pq-a2d19619fe3efb91", "pq-a2fd2efdd72d7758", "pq-a335b7835f630a71", "pq-a358e742b82275f5", "pq-a4926a34c50baa48", "pq-a4e3ea567bf8e720", "pq-a5035d1fd6ee2cb9", "pq-a55a2b86ec63fe7d", "pq-a5793c80e4aa68d4", "pq-a5d3d969bb2b655c", "pq-a5f1bb325cdf9bca", "pq-a68be82ddd3c9919", "pq-a690655bcf466b87", "pq-a6c959b075e9bb7b", "pq-a6cbb447d375f4a9", "pq-a6d2dc57eb63485a", "pq-a6deb8fbc4ef8f52", "pq-a6e7c753c998963d", "pq-a6f05ff4d91ec9c7", "pq-a6f89051a3c03165", "pq-a737d6a2036ae189", "pq-a75d6abc2b45d82b", "pq-a75fa95387a0d6b4", "pq-a76a36afb561920f", "pq-a7bcd811b7421c3b", "pq-a810b601d035106e", "pq-a8243db961b3a216", "pq-a8444ab94f203c08", "pq-a85b536805b89b64", "pq-a908caa4a028f7f9", "pq-a911f42d168b5d44", "pq-a9420db5202e2e4b", "pq-a9477a327a7a7240", "pq-a9693c5c1b21fe80", "pq-a99fee6f37589e9f", "pq-a9e58d75328428af", "pq-aa03a2894ea3b0b5", "pq-aa0fd692a5fb584e", "pq-aac0da1fca1081a9", "pq-aae39a4dd6d9020c", "pq-ab26b99175393428", "pq-ac0fb3f40bad836f", "pq-ac1a187e26fca0c0", "pq-ac3fcd1056edf2a1", "pq-ac96f3fa3ccfeafd", "pq-acb29bddde72ce0d", "pq-acbe67fb04dba67d", "pq-acc1a667735c7eed", "pq-accba1b950036fff", "pq-acd7268642dd52f7", "pq-acea4163b856d397", "pq-ad6b813f630a3af5", "pq-ad6d09457c77a4b3", "pq-ad8ee5da9dfcadf7", "pq-add4edf74d818a87", "pq-ae18ef01bc251cac", "pq-ae821b7a55192bb9", "pq-ae8451635030752a", "pq-aec05fdcedfcef7c", "pq-aeed13a77147e670", "pq-af009b5f206fc553", "pq-af61c947718ca28e", "pq-af664675806f4bfc", "pq-afa2425d40c05184", "pq-afbea367f04c17da", "pq-aff6e008a8db19d4", "pq-b00de2b6dd79dcd6", "pq-b05fdd2ec4f46493", "pq-b068bc038db5a011", "pq-b06ca921576bfe4d", "pq-b0babdacbee96f74", "pq-b0e6375c93d02e3b", "pq-b156642201e80fb1", "pq-b170ced02b559298", "pq-b194a1f3ca083d03", "pq-b1d23adf9ee82380", "pq-b1e94b831b09eb06", "pq-b1efff23d13a52ab", "pq-b24becc655e66b8b", "pq-b2d8a74c3d31b049", "pq-b3537a90293e0b50", "pq-b36c882aa5d006c7", "pq-b461eec3fc6b03e6", "pq-b486996cb6323d5b", "pq-b488d803ee03c9e2", "pq-b4e87c3f9e93032e", "pq-b4f786c9d594b588", "pq-b56898af8b09c861", "pq-b56dcc6e25759d67", "pq-b5758fd56eaa0dea", "pq-b5a47e812c0dd8ff", "pq-b5ab2521deaca9d8", "pq-b5f10b53b87a11dc", "pq-b6a3b45c36ce0199", "pq-b6b5eb28fc317dcd", "pq-b72c8d5c374baeec", "pq-b7f39b1aba6f1d0c", "pq-b80336d2525441e3", "pq-b855ad0a2eb1480b", "pq-b86278fda0d926b5", "pq-b866f62b6f40f110", "pq-b868916bb9b6ebf6", "pq-b879d3c5ff88d881", "pq-b8891c4673a5e60a", "pq-b8a96e53072f3e7c", "pq-b8aa066cc4c7f607", "pq-b8f92ccab12f7e59", "pq-b91fc48f2eabf427", "pq-b96e855c98dd901d", "pq-b98a4a7c787613b6", "pq-b9b38f575ac30a9c", "pq-b9c8ccd862b687c6", "pq-b9cdca492c69f950", "pq-ba3756890263824e", "pq-ba6436ccfa92ecee", "pq-ba69cd44b5747d55", "pq-ba6b7505898e9204", "pq-ba880d78f8322a56", "pq-baf268745d5fbf8d", "pq-bb04e8f4466f7a56", "pq-bb10584ed47f9c0a", "pq-bba6c68a3e828bba", "pq-bbad6d2aa592db5e", "pq-bbd438496e23b39a", "pq-bbd6938ae3855e64", "pq-bc07291ee1ba33f9", "pq-bc3558e4cdc62d50", "pq-bc4233e337281463", "pq-bc5079b260f24c13", "pq-bc542c12f326ec59", "pq-bc6c502f02e68a2c", "pq-bd84f62953297951", "pq-bdc59479254ef055", "pq-bde804708c6845ad", "pq-be0391147dd08f2a", "pq-be20f924b0f82242", "pq-be7347a2cee7a5f6", "pq-be96f5011bc1994b", "pq-bf73237168efab88", "pq-bf7b496486f765f7", "pq-c00f1c533d30dbc0", "pq-c0345ed60211c388", "pq-c04efa12d94139a8", "pq-c0537740dfe78670", "pq-c05e049c0d5bfbea", "pq-c0bf540afcdd0838", "pq-c1127aa720c7152c", "pq-c1873b0cb7ef9e1e", "pq-c19673c0b0654fd5", "pq-c1e58af70254caca", "pq-c22af5f619448db3", "pq-c2a8446e500144d1", "pq-c2b1f7f6573e538c", "pq-c2c72381dcf838bf", "pq-c30f88b89ef052b3", "pq-c3476b24d5d1d8d2", "pq-c39985ef7aa936f4", "pq-c39bc48634c56624", "pq-c3a18b2c5b217d19", "pq-c3e58c363a7a4692", "pq-c430e84efdfd5f95", "pq-c48b2fcac941088a", "pq-c4ae967e722914ce", "pq-c501662d5cbfbd7b", "pq-c50d4d47e1468adc", "pq-c516f083b520772d", "pq-c51b80094bb96335", "pq-c548e129a0f429cf", "pq-c54b1fc0e67837e6", "pq-c614c11d869e599e", "pq-c63bebdcaaea00ac", "pq-c63e2a73d4b2a6fb", "pq-c641343bf44a735d", "pq-c6567a674151d4f4", "pq-c67ef6dc2b5e3287", "pq-c696193400af18b0", "pq-c69f514e5656b6eb", "pq-c6c3476330b5174d", "pq-c6d26e97da5ca074", "pq-c71d9c02fa0fe965", "pq-c723cd3aaa044beb", "pq-c79b76f8592b1daa", "pq-c7d4ecb8d921e4c0", "pq-c7d72b4f1811e03b", "pq-c8538fe8ddc54c4b", "pq-c85818cdc2eefb96", "pq-c85a57641bf6f630", "pq-c8684eff2c8f493d", "pq-c8694c7879dcaa99", "pq-c887a17b41724695", "pq-c8aa8c7784f2222d", "pq-c8c3d51612d7ced1", "pq-c916f888c719c41a", "pq-c93b409388cb384b", "pq-c94e38d3dfe5474b", "pq-c95cc995ea9eab78", "pq-c96146c352fb83e6", "pq-c9c468da439f8572", "pq-ca6711075144b105", "pq-caa61f5c649b3f46", "pq-cac9c28a95a72343", "pq-caf9182c9d5583cb", "pq-cb14bd17ee05e7b4", "pq-cb53f835c74d23bb", "pq-cb85ba801fe86860", "pq-cba76a3417918614", "pq-cc3e2ea454cf4e8f", "pq-cc5f0ce5d1a2506f", "pq-cc9fbd135e122510", "pq-ccda07212de15df7", "pq-cd7187a14a4d8903", "pq-cdd6916ae251a927", "pq-cdf7282a14339af4", "pq-ce46f20642d8a8b5", "pq-ce6f63c772c4d470", "pq-ce86e88aed643b3f", "pq-cebf2da357db8daf", "pq-cec6012fb3b1fcca", "pq-ceddf09f2a0b2d79", "pq-cf94cb56b4bea833", "pq-cf9aa48ddbc968f4", "pq-cfa6526edcef3a6c", "pq-cfbd57b8dbdcd93a", "pq-cfc7d2bc1738447e", "pq-cff69ac9a020ec5c", "pq-d02d4a9743291c43", "pq-d055db17f116471e", "pq-d064e5a1edaea45c", "pq-d071a584ac4bb326", "pq-d0c46915390474f5", "pq-d0ec55ab19753ede", "pq-d0f6e30757b9aa67", "pq-d10656ab2db812ff", "pq-d1224eb2599c329d", "pq-d15d4ff582df06ae", "pq-d1ac11bd805ebd7d", "pq-d1b68cc17be8075b", "pq-d1c1f4e1db87c27e", "pq-d1db14e4cbbb8b19", "pq-d20ec88d91d6d013", "pq-d2407bee749e5352", "pq-d24b758091f534cb", "pq-d2584173e0bcf4a7", "pq-d26a9d54a50c7dce", "pq-d308883678889241", "pq-d344dd992a486fb2", "pq-d36e9c3cf22477d0", "pq-d3a05ae4b29b7be4", "pq-d3b08473210171fa", "pq-d43b2242da337bb8", "pq-d4e7981ea14b64c9", "pq-d546bbc26fd39e54", "pq-d550c7d9202b7b56", "pq-d556468ae82b1270", "pq-d56f19002f484264", "pq-d58a43e1738090ea", "pq-d5b09537240fabd0", "pq-d5c6af8b216d9376", "pq-d61acb622ec06cc9", "pq-d62854671e055011", "pq-d6399d88b50ff8bf", "pq-d64e8ad5931b5b56", "pq-d64f8cc47ddcb050", "pq-d66399d14d00144c", "pq-d679644e13149306", "pq-d6a870d77f3de2bc", "pq-d6fda83efec65bd3", "pq-d732bb8ca2d85101", "pq-d772a5ee61ad5788", "pq-d7ab3dbe2856c830", "pq-d7b11785d8401bfb", "pq-d7b51e16a01dce9d", "pq-d800d8895c4db69c", "pq-d831d45dc17cda3c", "pq-d84b35160f41af63", "pq-d8b0cf3c1414682d", "pq-d8b30dd307c42b16", "pq-d936dc95a9e3a0c5", "pq-d96c6717130b1099", "pq-d990aa56e7240966", "pq-d9b9e9e48a6cb506", "pq-d9f74a1a9c3a81a1", "pq-da1224d0b6cfba7f", "pq-da254c468a940ff9", "pq-da494381a270b2b1", "pq-dac1b2d52402e9fc", "pq-db1bfff70c567532", "pq-db381e3e6ff2b866", "pq-db49675f63d33eb4", "pq-db7f63e33399ef3c", "pq-db8f386c52a4dbc8", "pq-db959c549e064955", "pq-dba4a6de54db5377", "pq-dbb93dfc7e589f88", "pq-dbfd6972126f852f", "pq-dc112f9fd20c35d1", "pq-dc13c51df95e9a1d", "pq-dc917896405d1dc2", "pq-dc9a4d1cc5cdfa0d", "pq-dcaddf9e4369e293", "pq-dd53130855906370", "pq-dd5f401ffab47391", "pq-dd63908c54777c60", "pq-dd729b16145a4804", "pq-dd9d7c9580d31e8f", "pq-ddd9531233c306a2", "pq-ddddd04026083312", "pq-de4cb0b3686d1043", "pq-dec1856a765d35df", "pq-dec60298ec01095a", "pq-deccd6240ab26a47", "pq-df053902ff7359ad", "pq-df1f944626be367c", "pq-dfa6cd28e01f236e", "pq-dfbe78fc61eb5958", "pq-dfcd8386e0e29436", "pq-dfdb94cfb95af462", "pq-e074de661cd629f2", "pq-e0d6bd00a19aa326", "pq-e10f7aee98f9ca14", "pq-e111d65a785cb4c8", "pq-e112502243376546", "pq-e118c3e04e6739ef", "pq-e11b69704f5be91c", "pq-e14a0731f07309d7", "pq-e1e7666fcbea182d", "pq-e20bf98031cf2692", "pq-e2318cbc4e805867", "pq-e24e2c0f3a36ac30", "pq-e24ef596ae472db4", "pq-e294bf12b096ed15", "pq-e29e89e0321ea383", "pq-e2a158fea8125ec7", "pq-e2abe65a0eea779c", "pq-e2b063882c9b6a88", "pq-e2b70a6ab2fd3083", "pq-e2f89ca846d10fea", "pq-e2f9273551450b3d", "pq-e2fadb3fc749b773", "pq-e31014b1ddf49014", "pq-e3189545cd978d14", "pq-e35b2db405793c3c", "pq-e369b4637fe65535", "pq-e3c4255bc7542991", "pq-e3cfc869ac435070", "pq-e3e9a82ceffcd42b", "pq-e4034a512644edb4", "pq-e409be0f851cb590", "pq-e41790f43737ac03", "pq-e42046c181dd28c5", "pq-e457cd42e05b6aa5", "pq-e4630a630687a496", "pq-e4713168980691bb", "pq-e493c3c5a393befa", "pq-e49f1d8da834bcb1", "pq-e4bf23c6b93fdc0e", "pq-e4f1dbaf61f7d0dc", "pq-e51d5f2116b106f0", "pq-e52a7a46edcf244c", "pq-e55475f0e9149297", "pq-e5c1e9ea18e5138d", "pq-e67e009c0920a388", "pq-e6b51909131e32b5", "pq-e6dce0f2a8b8577f", "pq-e7165cfa883b45eb", "pq-e7279f54b37706ff", "pq-e72e578e90cc9751", "pq-e7486cd064e1fa84", "pq-e775b34f51362617", "pq-e7b5211dce1af29d", "pq-e7bb8f77ff9d0586", "pq-e7d048532e5d9dcc", "pq-e7faf799748c3d73", "pq-e8147971eaf49309", "pq-e8272fd04ddf7790", "pq-e869635a8aad1e66", "pq-e86de08845b530b3", "pq-e89edd2e413c7267", "pq-e8a2f3d678417598", "pq-e8c54280f471262a", "pq-e94e90f700300234", "pq-e9ebdbba611144fa", "pq-ea143b93741e0ebe", "pq-ea29e2a42ff8aee6", "pq-eab2fd68ca6eb643", "pq-eac16bcf27d327fc", "pq-eac3070fdf5bac83", "pq-eaef997fe3ee4a48", "pq-eafea40993a3eca0", "pq-eb3b2d58faf97bcd", "pq-eb5240cb56673455", "pq-eb5e940cade8f04e", "pq-eb614b5593e8c7ae", "pq-eb69216861e3aa54", "pq-eb737b04377aeec7", "pq-eb7fa83379cec861", "pq-eb932febb3d23929", "pq-ebba3476cece5766", "pq-ebf9ebf176efdabb", "pq-ec25e92b566b9492", "pq-ec3210e36139f8e8", "pq-ec59bdd0d53416e2", "pq-ec5c5708fe6e42dc", "pq-ec70a0dd89d6caaf", "pq-ec73747066153a9c", "pq-ece7edd2f504ada9", "pq-ecec15bf31385f43", "pq-ecee54562a670994", "pq-ecfb758af80b47a4", "pq-ed00e5c6d0f9e82e", "pq-ed2546835c2c3cb1", "pq-ed6d0031ddc31fa8", "pq-edbeeedc0c117326", "pq-ede19ae6ecf0ac9f", "pq-eded23240d5e06fc", "pq-edf8a59f6f6d49eb", "pq-edfbfe84e4b3ce4f", "pq-ee4b40f9157c83db", "pq-ee4bc86031ed88e1", "pq-ee804389816bec7c", "pq-eea0db5bf8b27562", "pq-ef346120cc790c80", "pq-ef5d1ddebc0ee98d", "pq-efada8e18b542fc9", "pq-f0228d72f55c5610", "pq-f0828546cc7e52ad", "pq-f0a1285d0187337e", "pq-f11dc137310858fd", "pq-f1a6d723c4964908", "pq-f1a85e6715d71bd6", "pq-f20ecae9a181a2dc", "pq-f21109802c03430a", "pq-f21e1e34695f106f", "pq-f26b9af086892ab8", "pq-f26c0a974d0bf265", "pq-f28052172030286e", "pq-f2e5b8adbdfd5dac", "pq-f2ff7a28f2fc209d", "pq-f3279b79725853a3", "pq-f36713584a0ce26a", "pq-f37804ca1115b478", "pq-f3b22c5b527cc9ee", "pq-f462400e041c0a64", "pq-f47080b41968f711", "pq-f4a995e5914c0361", "pq-f4c1162dd8da850f", "pq-f4e3a6b6770b5fa2", "pq-f4f09f851305bd7a", "pq-f536b2653c9dafea", "pq-f5388d680c693876", "pq-f538e7c03117b5b6", "pq-f6a54877129745cf", "pq-f6b28335fe4aa8d6", "pq-f6b9af67b02c2d05", "pq-f6c7d51855a4c733", "pq-f78309e965106853", "pq-f8477d3bda3f2a03", "pq-f850554c658892bf", "pq-f85c0f4b60fb2de9", "pq-f8ae195fa33956d4", "pq-f8d6a4d115b96516", "pq-f8e370c4b8817391", "pq-f91de0782fff94e7", "pq-f987800641439cef", "pq-f9968a900aa87f46", "pq-fa24d500f09abd7f", "pq-fa27e409c59190a6", "pq-fa31a0f36dfcaa0e", "pq-fa4e19db7119bcc3", "pq-fa8233b352ba63b9", "pq-fa92192c88971ca2", "pq-fabec941343384e3", "pq-fad5fac6b43fec34", "pq-faf42fdd04b9871a", "pq-fafd734969b3aefb", "pq-fb01c5575274a9f8", "pq-fb6b1e8ef82d90f2", "pq-fb89c1c3db455064", "pq-fc5e542ef7516845", "pq-fcd83c832cefe583", "pq-fd201976258e4ab8", "pq-fd25227a55ada4fb", "pq-fd2bce0daca54f99", "pq-fd3102553e683835", "pq-fd357f83a8cbf83e", "pq-fd8b138a7cb54ed9", "pq-fd9a1e143af923dd", "pq-fda36706f20c472b", "pq-fda9289e5ae09e3e", "pq-fdc10c91d1678c25", "pq-fdcc457600703747", "pq-fdfe89f6f6068015", "pq-fe0f1bc48539c4e5", "pq-fe3ababa8f0b9818", "pq-fe53d283cab4cdc2", "pq-fe5c4e09443771ef", "pq-fe914489e652e1d9", "pq-fe9594f6e0e9224f", "pq-fed018ae679657cd", "pq-ff42c8a610cac200", "pq-ff58bd8f95416c39"]);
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
