/* MCQs use only their own store. Existing notebook, drill and progress formats
   are unchanged. Content-derived IDs prevent answers moving to another item. */
window.HazzardMCQ = (() => {
  const {isProseNode,isProseRange,proseWalker}=HazzardChapterContent;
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
  const track=()=>activeTrack;
  function sessionURL(ids){
    const url=new URL(location.href);url.search='';url.hash='';
    url.searchParams.set('chapter','bank');url.searchParams.set('session',ids.map(currentId).join(','));
    return url.pathname+url.search;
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
  function revisionButtons(q){
    const id=currentId(q.id),marked=isSaved(id,readSaved().questions,HazzardReview.read().items);
    return '<button type="button" data-revision="questions" data-review-later data-revision-ids="'+id+'" aria-pressed="'+marked+'">'+(marked?'Saved':'Save')+'</button>';
  }
  function mountQuestionTools(page){
    const mark=page.querySelector('[data-review-later]'),note=page.querySelector('[data-question-note-toggle]');
    const header=page.querySelector('.mcq-topic-label,.sim-tools');
    if(!header||(!mark&&!note))return;
    const group=document.createElement('span');group.className='mcq-question-tools';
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
      heading.after(...page.querySelectorAll('.mcq-revision-status,.mcq-bad-status,.mcq-flag-toast'));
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
  function dailyReviewBatch(items,session=todaySession(null)){
    const batch=session?.run?resetReviewBatch(session):HazzardReview.todayBatch(items,false,false);
    return batch.extra?{...batch,ids:[],position:0,extra:false}:batch;
  }
  function revisionMessage(message){
    revisionNotice=message;
    HazzardTransient.arm('.mcq-revision-status',()=>{
      revisionUndo=null;revisionNotice='';
      document.querySelectorAll('.mcq-revision-status').forEach(node=>node.remove());
    });
  }
  function revisionStatus(){return badStatus()+(revisionNotice?'<p class="meta mcq-revision-status" role="status">'+escape(revisionNotice)+(revisionUndo?' <button data-revision="undo">Undo</button>':'')+'</p>':'');}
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
  function rawValue(key,valid,empty){const raw=localStorage.getItem(key);if(raw===null)return empty();const value=JSON.parse(raw);if(!valid(value))throw Error('Unavailable store: '+key);return value;}
  function readBad(){const value=HazzardStorage.readProtected(BAD_KEY,emptyBad);if(!validBad(value))throw Error('Unavailable store: '+BAD_KEY);return mergeBad(emptyBad(),value);}
  function badItems(){try{return readBad().items;}catch{return {};}}
  function bad(id){return !!badItems()[currentId(id)]?.bad;}
  let badUndo=null,badNotice='';

  function badStatus(){return badNotice?'<p class="meta mcq-bad-status" role="status">'+escape(badNotice)+(badUndo?' <button data-bad-undo>Undo</button>':'')+'</p>':'';}
  document.addEventListener('click',event=>{
    const button=event.target.closest('[data-bad],[data-bad-undo]');if(!button)return;
    try{const value=readBad();let id,next;
      if(button.hasAttribute('data-bad-undo')){if(!badUndo)return;id=badUndo.id;if(value.items[id]?.at!==badUndo.at)throw Error('Flag changed in another tab.');next=true;}
      else{id=currentId(button.dataset.bad);next=!value.items[id]?.bad;}
      const at=Math.max(Date.now(),(value.items[id]?.at||0)+1);value.items[id]={bad:next,at};HazzardStorage.setItem(BAD_KEY,JSON.stringify(value));
      if(readBad().items[id]?.at!==at)throw Error('Flag not saved.');badUndo=next?null:{id,at};badNotice=next?'Flagged bad.':'Question unflagged.';
    }catch(error){badNotice='Bad flag could not be saved. '+error.message;}
    HazzardTransient.arm('.mcq-bad-status',()=>{
      badNotice='';badUndo=null;
      document.querySelectorAll('.mcq-bad-status').forEach(node=>node.remove());
    });
    dispatchEvent(new Event('hazzard-bad-change'));
  });
  function logAction(q,kind='answer',eventId=crypto.randomUUID(),at=Date.now()){
    if(kind==='answer'&&!eventId.includes(':'))eventId='outside:'+eventId;
    try{const before=currentAnswers(rawValue(KEY,validStore,()=>({version:1,answers:{}})).answers)[currentId(q.id)];return {id:currentId(q.id),entry:[Math.floor(at/60000),'u',kind==='answer'&&!(before?.checked===true&&Number.isInteger(before.selected))?1:0,eventId,kind,false]};}catch{return null;}
  }
  function appendLog(action){
    if(!action)return;
    if(HazzardStorage.blockedKeys().includes(LOG_KEY))throw Error('Attempt history is unreadable.');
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
  function persistedAnswer(id,a){try{const store=HazzardStorage.blockedKeys().includes(KEY)?readStore(false):rawValue(KEY,validStore,()=>({version:1,answers:{}}));const actual=currentAnswers(store.answers)[currentId(id)];return actual?.at===a.at&&actual?.checked===a.checked&&actual?.selected===a.selected;}catch{return false;}}
  function removeLog(action){if(!action)return;appendLog({...action,entry:[...action.entry.slice(0,5),true]});}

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
  const RETIRED_IDS=new Set(["mcq-699b4273355c31992364f1f1", "mcq-660fc34f37f3fe1432f26a67", "mcq-d9e9b335f768d1e86d09bef0", "mcq-d979aae832677997cb1ec3a5", "mcq-f9f713a941f2f2e330c614bc", "mcq-7db87995a797f5e507720fae", "mcq-9f8d7037088960a8ef814358", "mcq-66c7b713ba79de02b490ed75", "mcq-b1165d1cc2f7176dcde22187", "mcq-a123634fe43e01ca9d3ed602", "mcq-90f12c9da219a8f407f8e65a", "mcq-073b9a7d0bcb3934f98309b1", "mcq-38bc0abf7bc576c5c5482c6c", "mcq-e3f19e69e262a88b0d55fb6b", "mcq-78b26021e830fa359de80e66", "mcq-239f0c13003ce65b950cb76e", "mcq-39dfcd43e2048d61f5739915", "mcq-130d97e08ddb84a7858b4c55", "mcq-a70b0f47b2d732cef02426c9", "mcq-2c112419b704cf2ee7c61fc6", "mcq-34337a8c30021c8cfb10d7f7", "mcq-af2450a26aa2622ff6b15272", "mcq-321439623b418bc450fb8b55", "mcq-11cda3cf800da67d87b7ef1e", "mcq-85fc106feb538a0c7bf7475a", "mcq-3b739e5674dffc8044abd0f4", "mcq-8a2e0e6afcc4d6dfc3547d1b", "mcq-3a9307f8035b13b33778beee", "mcq-60e52c35d1bcd2882f47e4c3", "mcq-49cc0543456718a3076c6045", "mcq-8044e5976524be641141c648", "mcq-3cb90368c2ed36db8f6675e3", "mcq-20be0cad52ddc8e488192bbf", "mcq-66cfb59089803f7958244223", "mcq-2adaf9f02ab22b76cfbad1a5", "mcq-09ff26e2548551d17575e9ed", "mcq-c2c8a32c3fc69de1efe77d40", "mcq-66df9fb2064c7277ae4c8acf", "mcq-308fd50fb061d108ca145814", "mcq-4383c4d92923a12de298515f", "mcq-cb6654e5a0acd74f57b0b70e", "mcq-62ca800059668ecc4185efea", "mcq-475269ffe6e67d4223caa928", "mcq-54c5288e90331e34de673c84", "mcq-011ced50ff0e95a7c2d36b7d", "mcq-19ad34bdc28aa3fc70e9218f", "mcq-4ec2588aabe3af775206f353", "mcq-e2100ebcbca4dd2867150799", "mcq-fbaf9e3019b3dc8782080787", "mcq-07d656d350160581b0bc7267"]);
  for(const id of ["mcq-3afbf0f9b72106238069c283", "mcq-eb930fa58023870834e4de2a", "mcq-87ded8958c78f614611129e7", "mcq-d83b57579731130f5223d128", "mcq-5590fc958a0c9be33349042f", "mcq-a7166eeee0950320121fee29", "mcq-019bf231802c4f0babcf3e65", "mcq-10e277586d2f7f61487d08fa", "mcq-5507c165c4e52230feb53668", "mcq-dbca0ec187cc977ffcb45a5e", "mcq-a9ee28406aba3bbef8715ceb", "mcq-06686a5c7dc4ec3d4dc6d195", "mcq-c34569120a71dde31a3d8c16"])RETIRED_IDS.add(id);
  for(const id of ["mcq-4eb7d8c6ec78250e52740308", "mcq-297fb7e6f60e37619a03938c", "mcq-8d25fea5556f4c89b2cf5562", "mcq-0ffda5fbb58a859d45f59ae2", "mcq-14e2e5ff163e497053d7130d", "mcq-3aa4068599e84cb1fc02b213", "mcq-6f8b4823d7eda84189604783", "mcq-db0c9a824f90f89b3788d4ac"])RETIRED_IDS.add(id);
  for(const id of ["mcq-33ddccb3cf8b212727819548"])RETIRED_IDS.add(id);
  for(const id of ["mcq-445940e74ca4e81988f72948", "mcq-cfcb08dc21c429cd1042b522", "mcq-9ed22b7ade1cc183850a9d59", "mcq-9f3576cbe0819766129ac2e3", "mcq-d6e4989704d2ecdd8b9bcf09", "mcq-27c9522f7399889d7b6d97f2", "mcq-0f5a41d1ea056cf046c126a8", "mcq-2b057944259328001d2b7de2", "mcq-ab85e9f80243ed93ba23123b", "mcq-035772140143b94b98a3cfcc", "mcq-62185f4e4e3506551c73d2aa", "mcq-e74765c6da8535f2c44c9733"])RETIRED_IDS.add(id);
  for(const id of ["mcq-cd6be951aac49e6e00a15063", "mcq-2c327c2b9f89ad81edc2adb4"])RETIRED_IDS.add(id);
  for(const id of ["mcq-2a0e19fa9b6faf6858428b34", "mcq-8bea8ae54a779d9c3020bb7f", "mcq-b76c93838a260bf35155ca1f", "mcq-c896abd73d775364b49421ad"])RETIRED_IDS.add(id);
const retired=id=>RETIRED_IDS.has(currentId(id));
  const STANDOUT_IDS=new Set(["mcq-06a15a9053f355094b929a71","mcq-200f8271168f1ad2caf96ecd","mcq-7b70f07311595f68ed7aa9ea","mcq-8e03aa83677e26959c3ac715","mcq-d3b0cdb450de242399ac74be"]);
  const STANDOUT_CHAPTER_COUNTS={"27":1,"31":1,"67":1,"88":1,"law":1};
  for(const id of RETIRED_IDS)STANDOUT_IDS.delete(id);
  const SETTINGS_KEY='hazzard-practice-settings-v1',PLACE_KEY='hazzard-practice-place-v1';
  const settingNames=['includeStandout','shufflePastOptions','generatedSelected','drillSelected'];
  const defaultPracticeSettings=()=>({version:1,includeStandout:false,shufflePastOptions:true,generatedSelected:true,drillSelected:true,at:0});
  function validSettings(v){return v!==null&&typeof v==='object'&&v.version===1&&settingNames.every(k=>typeof v[k]==='boolean')&&Number.isFinite(v.at)&&v.at>=0;}
  function settingsFromRaw(raw){try{const v=JSON.parse(raw);return validSettings(v)?v:null;}catch{return null;}}
  function readSettings(){return settingsFromRaw(localStorage.getItem(SETTINGS_KEY))||defaultPracticeSettings();}
  const mergeSettings=(a,b)=>!validSettings(a)?b:!validSettings(b)||a.at>=b.at?a:b;
  let {includeStandout,shufflePastOptions}=readSettings();
  const standoutCount=chapter=>includeStandout?0:(STANDOUT_CHAPTER_COUNTS[chapter]||0);
  const standoutHidden=id=>!includeStandout&&STANDOUT_IDS.has(currentId(id));
  function refreshSettings(){
    ({includeStandout,shufflePastOptions}=readSettings());
    dispatchEvent(new Event('hazzard-practice-settings-change'));
    dispatchEvent(new Event('hazzard-review-change'));
  }
  function changeSetting(key,value){
    const settings=readSettings();settings[key]=value;settings.at=Math.max(Date.now(),settings.at+1);
    try{HazzardStorage.setItem(SETTINGS_KEY,JSON.stringify(settings));refreshSettings();}
    catch{HazzardHealth.error('test options',Error('Test options could not be saved.'));}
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
  function practiceURL(){const p=readPracticePlace(),screen=p?.screen||'bank';return '?chapter='+(['mock','simulation'].includes(screen)?'mock':'bank')+'&practiceResume=1'+({review:p?.queue==='official'?'&review=1&queue=official':'&review=1',changed:(p?.optionalRedo?'&redo=optional':'&redo=1')+'&run=1','saved-practice':'&saved=1',simulation:'&simulation=1',mock:p?.building?'&n=builder':'&run=1',saved:'#saved',flags:'#flags',missed:'#missed'}[screen]||'');}
  const EXCLUDED_NOTE='Excluded by P005 (IMA required reading)';
  function linkedOptions(q){
    return q.o.some(o=>/(?:\b(?:all|none) of (?:the )?(?:above|these)|\bboth\s+[A-D]\s+(?:and|&)\s+[A-D]\b|כל (?:התשובות|האפשרויות|האמור לעיל|הנ["״']ל)|אף (?:אחת|אחד) (?:מהתשובות|מהאפשרויות|מהנ["״']ל)|(?:תשובות|אפשרויות)\s+[א-דA-D]['׳״"]?\s*(?:ו[- ]?|and|&)\s*[א-דA-D](?![\p{L}\p{N}]))/iu.test(o));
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
  function explanationLines(q,order){
    if(!q.explanationParts||!q.optionRationales)return [{line:q.explanation||'',label:-1}];
    const letters=questionScript(q).letters,display=new Map(order.map((original,i)=>[original,i]));
    const lines=[];
    for(const part of q.explanationParts){
      if(Object.hasOwn(part,'text')){lines.push({line:part.text,label:-1});continue;}
      for(const [i,j] of [...part.options].sort((a,b)=>display.get(a[0])-display.get(b[0]))){
        const r=q.optionRationales[i][j],label=display.get(i);
        lines.push({line:r.prefix+letters[label]+r.body,label});
      }
    }
    // Official key notes may be appended without touching the published rationale fields.
    if(q.kind==='past'&&q.explanation?.includes('\nKey note:')){
      const original=q.explanationParts.flatMap(part=>Object.hasOwn(part,'text')
        ? [part.text]
        : part.options.map(([i,j])=>{const r=q.optionRationales[i][j];return r.prefix+r.sourceLabel+r.body;})).join('\n');
      if(q.explanation.startsWith(original)){
        const addition=q.explanation.slice(original.length).trim();
        if(addition.startsWith('Key note:'))lines.push({line:addition,label:-1});
      }
    }
    return lines;
  }
  function explanationText(q,order=optionOrder(q)){
    return explanationLines(q,order).map(item=>item.line).join('\n');
  }
  // Collect source information while retaining the authored text nodes for saved marks.
  function explanationSources(body){
    const sources=[],seen=new Set(),clean=s=>s.replace(/[\u200e\u200f]/g,'').replace(/^[\s([·]+|[\s)\].;·]+$/g,'').replace(/\s+/g,' ').trim();
    function add(label,href){
      label=clean(label);if(!label)return;
      const key=citationKey(label)+'\n'+(href||'');
      if(seen.has(key))return;
      seen.add(key);sources.push({label,href});
    }
    function hide(node){
      node.classList.add('answer-source-original','reading-source-former');
    }
    // These expressions consume locators only. For example, "Table 95-1 prints..." is clinical prose.
    const point=String.raw`(?:pp?\.?|pages?|עמ[׳']?|עמודים)\s*\d+(?:[–−—-]\s*\d+)?(?:\s*,\s*\d+(?:[–−—-]\s*\d+)?)*`;
    const obj=String.raw`(?:tables?|fig(?:ure)?s?\.?|boxes|box|טבלה|לוח|איור)\s*\d+(?:[.‑–−—-]\d+)+(?:[A-Za-z])?`;
    const book=String.raw`(?:(?:Hazzard|Harrison|Ham[’']s)(?:\s*\d{1,2}(?:e|th(?: ed\\.)?))?[,:\s]*)?`;
    const locator=book+'(?:'+point+'|'+obj+')';
    const sequence=new RegExp('^(?:(?:current practice:|(?:ch(?:apter)?\\.?\\s*\\d+|footnote|Bhandari and Swiontkowski)[,;])\\s*)?'+locator+'(?:[;,· ]+(?:(?:and|or)\\s+)?'+locator+')*$','iu');
    const links='a[href^="https://"],a[href^="http://"],a.mcq-ref-page,a.pg-cite,a.cite-line';
    for(const p of body.querySelectorAll('p,li')){
      if(p.closest('.mcq-ref-bar')||p.querySelector('p,li'))continue;
      const raw=p.textContent;
      if(/^(?:Reference|Sources?|אסמכתא|מקורות?)\s*[:·]/iu.test(raw.trim())){p.classList.add('answer-original-reference');continue;}
      if(/^(?:Key note|הערת מפתח|הערה למפתח)\s*[:·]/iu.test(raw.trim())){p.classList.add('answer-key-note');}
      // Match a parenthesis across emphasis, bidirectional spans and links without changing its text offsets.
      const spans=[...raw.matchAll(/[([]((?:[^()[\]\n]|\([^()\n]*\)){1,180})[)\]]/gu)]
        .filter(m=>sequence.test(m[1].trim())||HazzardChapterContent.isCitationAside(m[0]));
      for(const m of spans.reverse()){
        const end=m.index+m[0].length,following=raw[end]||'';
        const start=m.index-(m.index>0&&/\s/.test(raw[m.index-1])&&(!following||/[\s.,;:!?)]/.test(following))?1:0);
        const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
        let startNode,endNode,startOffset=0,endOffset=0,offset=0;
        while(walker.nextNode()){
          const n=walker.currentNode,next=offset+n.length;
          if(!startNode&&start>=offset&&start<next){startNode=n;startOffset=start-offset;}
          if(end>offset&&end<=next){endNode=n;endOffset=end-offset;break;}
          offset=next;
        }
        if(!startNode||!endNode)continue;
        const range=document.createRange();range.setStart(startNode,startOffset);range.setEnd(endNode,endOffset);
        if(!isProseRange(range))continue;
        const hidden=document.createElement('span');hidden.append(range.extractContents());range.insertNode(hidden);hide(hidden);
        const anchor=hidden.querySelector('a[href]');add(m[1],anchor?.getAttribute('href'));
      }
      // Also remove a page number from a clinical aside without dropping its diagnosis, threshold or qualifier.
      const plainPage=/(?<![\p{L}\d])(?:pp?\.|p(?=\d)|pages?\s+)\s*\d{1,4}(?:[–−—-]\s*\d{1,4})?(?:\s*,\s*\d{1,4}(?:[–−—-]\s*\d{1,4})?)*/giu;
      const walk=proseWalker(p),texts=[];
      while(walk.nextNode())if(!walk.currentNode.parentElement.closest('a,.answer-source-original,.study-abbr,[data-reader-metadata]'))texts.push(walk.currentNode);
      for(const node of texts)for(const hit of [...node.data.matchAll(plainPage)].reverse()){
        const value=hit[0],before=node.data.slice(0,hit.index),after=node.data.slice(hit.index+value.length);
        // "p. 1645 prints ..." needs a subject after moving its locator into Sources.
        const subject=/^\s+(?:prints?|states?|lists?|reports?|gives?|names?|describes?)/i.test(after)&&!/(?:Hazzard|Harrison)(?:\s+\d+e)?\s*$/i.test(before);
        const left=subject?hit.index:hit.index-(before.match(/(?:,\s*|\s+)$/)?.[0].length||0);
        const range=document.createRange();range.setStart(node,left);range.setEnd(node,hit.index+value.length);
        const hidden=document.createElement('span');hidden.append(range.extractContents());range.insertNode(hidden);hide(hidden);add(value,null);
        if(subject){const at=document.createElement('span');at.dataset.readerMetadata='source-attribution';at.textContent='the cited page';hidden.after(at);}
      }
      for(const a of p.querySelectorAll(links)){
        if(a.closest('.answer-source-original,[data-reader-metadata],.study-abbr'))continue;
        if(a.matches('[href^="http"]')&&!/source|label|guid|guideline|study|trial|recommend|Harrison|Hazzard|et al|20\d{2}|MoH|Brookdale|ברוקדייל|משרד הבריאות|למ״ס|מקור/i.test(a.textContent))continue;
        add(a.textContent,a.getAttribute('href'));hide(a);
      }
      if(p.querySelector('.reading-source-former'))HazzardReading.cleanSourceGaps(p);
    }
    return sources;
  }
  // Bibliographic identity only: keep editions, page spans and object numbers distinct.
  function citationKey(label){
    return String(label||'').normalize('NFKC').toLowerCase().replace(/[\u200e\u200f]/g,'')
      .replace(/\b(hazzard|harrison|ham)[’']s\s+(?:geriatric medicine and gerontology|principles of internal medicine|primary care geriatrics),?\s+(\d+)(?:e\b|(?:st|nd|rd|th)\s+ed(?:ition)?\.?)/g,'$1 $2e')
      .replace(/^(?:sources?|מקור)\s*:\s*/u,'').replace(/[‐‑–—−]/g,'-').replace(/\s*-\s*/g,'-')
      .replace(/(?:טבלה|לוח|איור)(?=\s*\d)/gu,word=>word==='איור'?'figure':'table')
      .replace(/\b((?:hazzard|harrison|ham[’']s)\s+\d+e)\s*·\s*(?=\d)/g,'$1 p. ')
      .replace(/[\s,·:]*\b(?:pp?\.?|pages?)\s*(?=\d)/g,' p. ').replace(/(\d)\.(?=\s|$)/g,'$1')
      .replace(/[·,;]+/g,' ').replace(/\s+/g,' ').replace(/[\s.]+$/,'').trim();
  }
  function answerSourceLine(section,body,sources,he){
    const reference=body.querySelector('p.answer-original-reference,p.mcq-ref-bar');
    const citations=section.querySelector('.mcq-citations'),fallback=section.querySelector('.mcq-source');
    const order=section.querySelector('.mcq-official-order'),sourceLabels=section.querySelectorAll('[data-answer-citation]');
    if(!reference&&!citations&&!fallback&&!sources.length&&!sourceLabels.length&&!order)return;
    const fold=document.createElement('details'),label=document.createElement('summary');
    fold.className='answer-sources';fold.dataset.readerMetadata='answer-sources';fold.dir=he?'rtl':'ltr';
    fold.append(label);
    const rows=new Map(),works=new Set(),books=new Map();
    const bookOf=key=>key.match(/^(?:hazzard|harrison|ham(?:[’']s)?)\s+\d+e\b/u)?.[0];
    function covers(citation,detail){
      if((' '+citation+' ').includes(' '+detail+' '))return true;
      const locators=detail.match(/(?:p\.|table|figure|ch\.)\s+\d+(?:-\d+)?/g);
      if(!locators||locators.join(' ')!==detail)return false;
      return locators.every(part=>{
        if((' '+citation+' ').includes(' '+part+' '))return true;
        const page=part.match(/^p\. (\d+)$/);if(!page)return false;
        return [...citation.matchAll(/\bp\. (\d+(?:-\d+)?(?: \d+(?:-\d+)?)*)/g)].some(list=>
          list[1].split(' ').some(span=>{const [a,b=a]=span.split('-').map(Number);return a<=Number(page[1])&&Number(page[1])<=b;}));
      });
    }
    function register(row,examList=false){
      const copy=row.cloneNode(true);
      copy.querySelectorAll('[data-reader-metadata="ref-links"]').forEach(el=>el.remove());
      const words=copy.textContent.trim(),key=citationKey(words);
      if(!key)return;
      const book=bookOf(key),existing=books.get(book);
      const line=rows.get(key)||(existing&&covers(citationKey(existing.textContent),key.slice(book.length).trim())?existing:null);
      if(line){
        for(const a of row.querySelectorAll('a[href]')){
          if(![...line.querySelectorAll('a[href]')].some(link=>link.href===a.href))line.append(' · ',a.cloneNode(true));
        }
        row.remove();return;
      }
      rows.set(key,row);
      if(examList&&!book){
        // The sitting's topic description accompanies the authored citations in exam review.
        row.prepend(he?'ברשימת הבחינה · ':'Exam list · ');return;
      }
      for(const aside of HazzardEvidence.priorEditionAsides(words)){
        const locator=aside[0].slice(1,-1).match(/\b(?:pp?\.|tables?|figures?)\s*\d.*$/i);
        if(locator)rows.set(citationKey('Hazzard 7e '+locator[0]),row);
      }
      const titles=words.replace(/\bet al\./gi,'et al').split(/\.\s+(?=[A-Z][a-z]|[A-Z]{2,}\b)|;\s+(?=[A-Z\u05d0-\u05ea])(?!(?:Ch(?:\.|apters?)?|Tables?|Fig(?:\.|ures?)?|Box(?:es)?)\s*\d)/u);
      for(const title of titles){
        const key=citationKey(title),book=bookOf(key);
        if(!key)continue;
        // A grouped Ministry citation may name multiple numbered circulars.
        const circulars=/^חוזרי (?:מינהל|מנהל) רפואה/u.test(key)?key.match(/\b\d+\/\d{4}\b/g):null;
        if(circulars)for(const id of circulars)works.add('חוזר מינהל רפואה '+id);
        else works.add(book||key);
        if(book&&!books.has(book))books.set(book,row);
        if(!rows.has(key))rows.set(key,row);
      }
    }
    if(reference){
      // The original stays at its published position so saved answer highlights keep their offsets.
      const copy=reference.cloneNode(true);
      const first=document.createTreeWalker(copy,NodeFilter.SHOW_TEXT).nextNode();
      if(first)first.data=first.data.replace(/^\s*(?:Reference|Sources?|אסמכתא|מקורות?)\s*[:·]\s*/iu,'');
      copy.classList.remove('answer-original-reference','answer-source-original');copy.classList.add('answer-reference');
      fold.append(copy);register(copy);
      reference.classList.add('answer-source-original');
    }
    if(citations){
      fold.append(citations);
      const row=citations.querySelector('.mcq-source-row:not([hidden])');if(row)register(row);
    }
    if(fallback){fold.append(fallback);register(fallback,!!reference);}
    for(const row of sourceLabels){fold.append(row);register(row);}
    for(const entry of sources){
      const key=citationKey(entry.label);
      const book=bookOf(key),line=rows.get(key)||[...rows].find(([candidate])=>covers(candidate,key))?.[1];
      const href=entry.href?new URL(entry.href,location.href).href:'';
      const linked=href&&[...fold.querySelectorAll('a[href]')].some(a=>a.href===href);
      if(line){
        if(href&&!linked){
          const a=document.createElement('a');a.href=href;a.textContent=entry.label;line.append(' · ',a);
        }
        continue;
      }
      // A bare label already printed inside another source line is not a source of its own.
      const words=text=>' '+citationKey(text).replace(/[^\p{L}\p{N}.]+/gu,' ').trim()+' ';
      if(!href&&words(fold.textContent).includes(words(entry.label)))continue;
      const row=document.createElement('p');row.dir='auto';
      const existing=book&&books.get(book);
      if(existing){
        const details=entry.label.replace(/^[^,;]+e\b[,; ]*/i,'').split(/\s*[,;]\s*/);
        const fresh=details.filter(part=>!covers(citationKey(existing.textContent),citationKey(part)));
        if(!fresh.length&&(!href||linked))continue;
        const text=(fresh.length?fresh:details).join(', ');
        if(href&&!linked){const a=document.createElement('a');a.href=href;a.textContent=text;existing.append(' · ',a);}
        else existing.append(' · '+text);
        rows.set(key,existing);continue;
      }
      if(href){
        const a=document.createElement('a');a.href=href;a.textContent=entry.label;row.append(a);
      }else row.textContent=entry.label;
      fold.append(row);register(row);
    }
    const objects=citations?.querySelector('.mcq-source-objects');
    if(objects){
      const unique=objects.textContent.split(', ').filter(text=>![...rows.keys()].some(k=>covers(k,citationKey(text))));
      if(unique.length)objects.textContent=unique.join(', ');else objects.remove();
    }
    if(order)fold.append(order);
    // Every builder above can add a line another line already says (the question's own citation, a source note).
    // Hide a line whose words, page ranges included, all appear in a longer line, unless it carries a link of its own.
    const words=el=>new Set(citationKey(el.textContent).replace(/(\d+)-(\d+)/g,(m,a,b)=>b-a>0&&b-a<=40?Array.from({length:b-a+1},(_,i)=>+a+i).join(' '):m)
      .replace(/[^\p{L}\p{N}.]+/gu,' ').trim().split(' ').filter(Boolean));
    const lines=[...fold.children].filter(el=>!el.matches('summary')&&!el.hidden&&el.textContent.trim()).map(el=>[el,words(el)]);
    for(const [el,mine] of lines){
      if(!mine.size||el.querySelector('.answer-study-link'))continue;
      const longer=lines.find(([other,theirs])=>other!==el&&!other.hidden&&theirs.size>mine.size&&[...mine].every(w=>theirs.has(w)));
      const ownLink=[...el.querySelectorAll('a[href]')].some(a=>![...fold.querySelectorAll('a[href]')].some(b=>!el.contains(b)&&b.href===a.href));
      if(longer&&!ownLink)el.hidden=true;
    }
    label.textContent='Sources'+(works.size?' ('+works.size+')':'');
    section.append(fold);
  }

  function summaryPassage(section,href){
    if(!section||!href)return;
    let fold=section.querySelector(':scope > .answer-sources');
    if(!fold){
      fold=document.createElement('details');fold.className='answer-sources';
      fold.dataset.readerMetadata='answer-sources';const label=document.createElement('summary');
       label.textContent='Sources';fold.append(label);section.append(fold);
    }
    let link=fold.querySelector('.answer-study-link');
    if(!link){
      // One more line of the Sources list, not a separate link under it.
      const row=document.createElement('p');row.dir=section.dir||'auto';
      link=document.createElement('a');link.className='answer-study-link';link.dataset.standaloneLink='1';
      link.dataset.readerMetadata='summary-passage';link.dir=section.dir;link.lang=section.lang;
      link.textContent=section.lang==='he'?'סיכום הפרק':'Chapter summary';row.append(link);fold.append(row);
    }
    link.href=href;
  }

  function sourceLinkLabel(label,he){
    const text=String(label||'Book passage');
    if(!he)return text.replace(/^Open (?:book passage · )?/,'').replace(/^[a-z]/,c=>c.toUpperCase());
    return text.replace(/^Open law text$/,'טקסט המקור').replace(/^Open cited source$/,'המקור המצוטט')
      .replace(/^Chapter summary$/,'סיכום הפרק').replace(/^Read chapter (\d+)$/,'לקריאה בפרק $1')
      .replace(/^(?:Open (?:book passage · )?|Teaching passage · )?p\. /,'עמ׳ ').replace(/^Teaching passage · /,'קטע מהספר · ')
      .replace(/^Open Table /,'טבלה ').replace(/^Open Figure /,'איור ')
      .replace(/^Book passage$/,'הקטע בספר');
  }

  function revealAnswerMark(mark){
    mark.closest('.answer-source-original,.answer-option-original,.reading-source-former')?.classList.add('show-saved-reference','reading-revealed-target');
  }
  const answerDirection=text=>HazzardChapterContent.textDir(text);
  function answerOverview(section,q,order,accepted=q.accepted||[q.c]){
    if(!section||section.dataset.answerLayout)return;
    const body=section.querySelector(':scope > .mcq-mixed');
    if(!body)return;
    section.dataset.answerLayout='flow';
    const sources=explanationSources(body);
    const concept=[...body.children].find(p=>p.matches('p:not(.mcq-ref-bar,.answer-original-reference,.answer-key-note,.mistake-trap)'));
    const lang=questionScript({q:concept?.textContent||q.explanation}),he=lang.lang==='he';
    section.dir=lang.dir;section.lang=lang.lang;body.dir=lang.dir;
    // Split presentation at sentence boundaries; the canonical explanation used for marks is unchanged.
    if(concept){
      concept.classList.add('answer-brief');
      const sentences=[...new Intl.Segmenter(lang.lang,{granularity:'sentence'}).segment(concept.textContent)];
      for(const {index} of sentences.filter((_,i)=>i>0&&i%3===0).reverse()){
        const walker=document.createTreeWalker(concept,NodeFilter.SHOW_TEXT);
        let node,offset=index;
        while((node=walker.nextNode())&&offset>node.length)offset-=node.length;
        if(!node)continue;
        const range=document.createRange();
        range.setStart(node,offset);range.setEnd(concept,concept.childNodes.length);
        const paragraph=concept.cloneNode(false);
        paragraph.append(range.extractContents());concept.after(paragraph);
      }
    }
    const heading=document.createElement('h2');
    heading.className='mcq-explanation-title';heading.dataset.readerMetadata='answer-heading';
    heading.textContent=he?'\u05d4\u05e1\u05d1\u05e8':'Explanation';
    section.prepend(heading);
    for(const option of body.querySelectorAll('.mcq-option-explanation')){
      const index=Number(option.dataset.optionIndex),right=accepted.includes(index);
      option.classList.toggle('correct',right);option.classList.toggle('wrong',!right);
      const letter=questionScript(q).letters[order.indexOf(index)];
      option.setAttribute('aria-label',he?'תשובה '+letter+(right?' נכונה':' שגויה'):'Option '+letter+(right?', correct':', incorrect'));
      const icon=option.querySelector('.mcq-explanation-icon');
      if(icon)icon.textContent=right?'✓':'✗';
      const lead=option.querySelector('.mcq-option-lead');
      if(!lead)continue;
      const label=lead.querySelector(':scope > bdi');
      if(lead.dataset.previousOptionLead){
        // The explanation can name an option differently from the paper. Retain the paper wording for old marks.
        const alias=document.createElement('span'),name=document.createElement('bdi');
        alias.className='answer-option-alias';alias.dataset.readerMetadata='option-alias';
        name.textContent=lead.dataset.previousOptionLead.slice(label.textContent.length).trim();
        alias.dir=name.dir=option.dir=answerDirection(name.textContent);
        const shownLabel=label.cloneNode(true);shownLabel.dir=alias.dir;
        alias.append(icon.cloneNode(true),' ',shownLabel,' ',name);
        lead.before(alias);lead.classList.add('answer-option-original');
      }
    }
    const owner=section.closest('.mcq-question,.mcq-page');
    for(const source of owner?.querySelectorAll(':scope > .mcq-citations,:scope > .mcq-source-note,:scope > .mcq-source')||[]){
      source.dataset.readerMetadata='answer-sources';source.hidden=false;section.append(source);
    }
    answerSourceLine(section,body,sources,he);
  }

  function explanationReviewHTML(q){
    const text=q.explanationIncomplete?'Explanation incomplete in source.':'';
    // The revised format carries its own citation and any clinical qualification.
    if(!text||/^(?:Reference|אסמכתא) · /mu.test(q.explanation||''))return '';
    return '<p class="mcq-source-note" role="note" dir="ltr" lang="en">'+escape(text)+'</p>';
  }
  function explanationHTML(q,order=optionOrder(q)){
    const box=document.createElement('div');
    const lines=explanationLines(q,order),acceptedOptions=q.accepted||[q.c];
    // Each labelled line (Trap, Current practice) starts its own paragraph so the shared block renderer can set it apart.
    const guidanceBreak=new RegExp('(?<!\\n)\\n(?=[ \\t]*(?:> *)?(?:\\*\\*)?(?:'+HazzardChapterContent.BLOCK_LABEL+')\\s*[:：])','giu');
    const prose=text=>rich(text.replace(/(?<!\n)\n(?=["\u201c\u201e\u05f4']|Key note: )/gu,'\n\n').replace(guidanceBreak,'\n\n'));
    let pending=[];
    const flush=()=>{if(pending.length){box.insertAdjacentHTML('beforeend',prose(pending.join('\n')));pending=[];}};
    for(const {line,label} of lines){
      if(label<0){pending.push(line);continue;}
      flush();
      const block=document.createElement('div'),correct=acceptedOptions.includes(order[label]);
      block.className='mcq-option-explanation '+(correct?'correct':'wrong');
      block.dataset.optionIndex=order[label];block.setAttribute('role','group');
      block.setAttribute('aria-label','Option '+questionScript(q).letters[label]+', '+(correct?'correct option':'wrong option'));
      block.innerHTML=rich(line.replace(/^([ \t]*(?:- )?(?:\*\*)?)[\u2713\u2714\u2705\u2717\u2718\u274c\u2715\u274e][\ufe0e\ufe0f]?\s*/u,'$1'));
      block.dir=block.querySelector('[dir]')?.dir||'auto';
      box.append(block);
    }
    flush();
    const finish=()=>{
      HazzardChapterContent.decorateBlocks(box);
      for(const block of box.querySelectorAll('.mcq-option-explanation')){
        const icon=document.createElement('span');icon.className='mcq-explanation-icon';icon.setAttribute('aria-hidden','true');
        icon.textContent=block.classList.contains('correct')?'\u2713':'\u2717';
        const content=document.createElement('div');content.className='mcq-option-reason';
        content.append(...block.childNodes);
        const lead=content.querySelector('p:first-child > strong:first-child, :scope > strong:first-child');
        if(lead&&/^[A-Eא-ה][.)](?:\s|$)/u.test(lead.textContent.trim())){
          // A Latin run inside a Hebrew bold label splits it into sibling bold parts; take them back into the label.
          while(lead.nextSibling&&(lead.nextSibling.nodeName==='STRONG'||lead.nextSibling.nodeName==='BDI'&&[...lead.nextSibling.childNodes].every(n=>n.nodeName==='STRONG'))){
            const part=lead.nextSibling;lead.append(part);
            for(const bold of part.nodeName==='STRONG'?[part]:[...part.querySelectorAll('strong')])bold.replaceWith(...bold.childNodes);
          }
          const sourceIndex=Number(block.dataset.optionIndex),original=lead.textContent.trim();
          const letter=original.match(/^[A-Eא-ה][.)]/u)[0];
          const option=document.createElement('div');option.innerHTML=rich(q.o[sourceIndex]||'');
          const actual=option.textContent.trim().replace(/\s+/g,' ');
          if(actual&&original!==letter+' '+actual)lead.dataset.previousOptionLead=original;
          const label=document.createElement('bdi'),name=document.createElement('bdi');
          label.textContent=letter;
          name.dir=answerDirection(actual||original.slice(letter.length));
          label.dir=name.dir;
          const richName=option.firstElementChild;
          if(richName?.matches('p:only-child'))name.append(...richName.childNodes);
          else name.textContent=actual||original.slice(letter.length).trim();
          lead.replaceChildren(label,' ',name);
          const leadDir=name.dir;
          lead.className='mcq-option-lead';lead.dir=leadDir;block.dir=leadDir;
          const reasoning=document.createElement('span');reasoning.className='mcq-option-rationale';
          while(lead.nextSibling)reasoning.append(lead.nextSibling);
          if(reasoning.textContent.trim()){
            reasoning.dir=answerDirection(reasoning.textContent);
            lead.after(reasoning);
          }
          lead.prepend(icon);
          block.append(content);
        }else{
          block.dir=answerDirection(content.textContent.replace(/^\s*[A-Eא-ה][.)]\s*/u,''));
          block.append(icon,content);
        }
      }
      window.HazzardChapterContent?.wrapInlineCitations?.(box);
      return box.innerHTML;
    };
    // A generic heading is not an answer, but may precede an explicit key.
    let opening=box.firstElementChild;
    const generic=/^(?:הסבר(?: קליני| מפורט)?|ניתוח (?:השאלה|התשובות)|explanation|clinical explanation|rationale)\s*:?\s*$/iu;
    while(opening&&generic.test(opening.textContent.trim()))opening=opening.nextElementSibling;
    const plain=(opening?.textContent.trim()||'').replace(/^✅\s*/u,'');
    const explicit=/^(?:(?:✅\s*)?(?:(?:מדוע|למה)\s+)?(?:ה?תשוב(?:ה|ות)(?:\s+(?:ה?נכונ(?:ה|ות)|הרשמי(?:ת|ות)))?|(?:the\s+)?(?:(?:correct|official|accepted)\s+)?answers?|official IMA key)\s*(?:[:—–-]|היא|הן|is|are|[א-דA-D]['׳]?\s+(?:נכונ|התקבל))|[א-ד]['׳]?(?:\s*[,ו&-]\s*[א-ד]['׳]?)*\s+התקבלו|all answers accepted|המפתח הרשמי(?: והבנק| לאחר ערעורים)? (?:מסמנ|הוא|מקבל))/iu.test(plain)
      ||/^(?:(?:למה|מדוע)\s+[א-ד]['׳]?\s+נכונ?[ה]?|תשובה\s+[א-ד]['׳]?\s*(?:[—–-]|נכונ)|[א-ד]['׳]?\s+(?:נכון|נכונה|היא התשובה)|ה?תשובה\s+[„“"])/u.test(plain)
      ||/^(?:מדוע|למה).*התשובה הנכונה/u.test(plain)
      ||(/^H[1-6]$/.test(opening?.tagName||'')&&/התשובה הנכונה|correct answer/iu.test(plain));
    // Look only in the opening declaration, not later rationale/distractors.
    const declaration=plain.split(/\n|(?<=[.!?])\s+|\s+(?:מכיוון|משום|שכן)\s+/u)[0];
    const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    const content=normalize(declaration);
    const optionTexts=explicit?q.o.map(option=>{const node=document.createElement('div');node.innerHTML=rich(option);return normalize(node.textContent);}):[];
    // Content-only keys can paraphrase the option. Require an identifying phrase
    // unique to that option, rather than treating an answer-heading prefix as proof.
    const words=declaration.match(/[\p{L}\p{N}]+/gu)||[];
    const phrases=words.flatMap((word,i)=>[word.length>=5||/^[A-Z]{2,}$/.test(word)?normalize(word):'',normalize(words.slice(i,i+2).join(' '))]).filter(s=>s.length>=3);
    const matches=optionTexts.map(option=>phrases.filter(phrase=>option.includes(phrase)));
    const namedContent=i=>matches[i].length>0&&optionTexts.every((_,j)=>j===i||matches[i].some(phrase=>!matches[j].includes(phrase)));
    // Bilingual/abbreviated content-only declarations already present in the bank.
    const aliases=[
      ['נינטדניב','NINTEDANIB'],['וורפרין','WARFARIN'],['לורזפאם','LORAZEPAM'],['ליסינופריל','LISINOPRIL'],
      ['comprehensive geriatric assessment','הערכה גריאטרית מקיפה'],
      ['הפסקת nitrofurantoin ומעקב צופה','הפסק nitrofurantoin וצפה'],
      ['הפסקה מיידית של donepezil','הפסקת donepezil לאלתר'],
      ['healthcare proxy / surrogate decision-maker','מי יקבל החלטות אם היא לא תוכל'],
      ['לחקור את הבנתו של הבן ואת הערכים שלו','בוא נבין מה אתה מבין לגבי הפרוגנוזה של אביך ומה הכי חשוב לו'],
      ['ניקוז Foley לטווח קצר','השאר Foley עם monitoring יומי למשך 48-72 שעות']
    ];
    const aliasContent=i=>aliases.some(([he,en])=>content.includes(normalize(he))&&optionTexts[i].includes(normalize(en)));
    const labels=new Set([...declaration.matchAll(/(?<![\p{L}\p{N}])(?:ו-?)?([א-דA-D])(?=['׳]?(?:[^\p{L}\p{N}]|$))/gu)].map(m=>'אבגד'.includes(m[1])?'אבגד'.indexOf(m[1]):'ABCD'.indexOf(m[1])));
    const accepted=q.accepted||[q.c];
    const allAccepted=/^all answers accepted/iu.test(plain)&&accepted.length===q.o.length;
    const covers=explicit&&accepted.every(i=>{
      if(labels.has(order.indexOf(i)))return true;
      const optionText=optionTexts[i];
      return optionText.length>0&&(content.includes(optionText)||namedContent(i)||aliasContent(i));
    });
    if(explicit&&(allAccepted||covers)){
      // Bold only the declaration, keeping the surrounding rich DOM and prose.
      opening.classList.add('mcq-answer-declaration');
      const walker=document.createTreeWalker(opening,NodeFilter.SHOW_TEXT),range=document.createRange();
      let remaining=opening.textContent.indexOf(declaration)+declaration.length,node;
      range.setStart(opening,0);
      while((node=walker.nextNode())){
        if(remaining<=node.length){range.setEnd(node,remaining);break;}
        remaining-=node.length;
      }
      if(node&&isProseRange(range)){const strong=document.createElement('strong');strong.style.fontWeight='700';strong.append(range.extractContents());range.insertNode(strong);}
      return finish();
    }
    // Complete marked option reasons already identify every accepted answer.
    const markedOptions=new Set(lines.filter(({label})=>label>=0).map(({label})=>order[label]));
    if(order.length&&order.every(i=>markedOptions.has(i)))return finish();
    const english=/^\p{Script=Latin}$/u.test((box.querySelector('p')?.textContent||box.textContent).match(/\p{L}/u)?.[0]||'');
    const answer=document.createElement('div');answer.className='mcq-answer-declaration';answer.style.fontWeight='700';answer.dir=english?'ltr':'rtl';
    const title=document.createElement('span');
    title.textContent=english?(accepted.length>1?'Correct answers: ':'Correct answer: '):(accepted.length>1?'התשובות הנכונות: ':'התשובה הנכונה: ');
    answer.append(title);
    accepted.forEach((i,n)=>{
      if(n)answer.append(document.createTextNode(' · '));
      const label=document.createElement('bdi');label.dir=answer.dir;label.textContent=(questionScript(q).letters[order.indexOf(i)]||String(order.indexOf(i)+1))+'. ';
      const option=document.createElement('div');option.className='mcq-mixed';option.dir='auto';option.lang=questionScript({q:q.o[i]}).lang;option.style.display='inline-block';option.innerHTML=rich(q.o[i]);
      answer.append(label,option);
    });
    box.prepend(answer);return finish();
  }
  const PRACTICE_LABEL='Book questions';
  const LAW_NOTE='Questions on Israeli law, health systems and ethics.';
  const normalizeSource=value=>['system','Law & ethics','Israeli law & system','Israeli law & ethics'].includes(value)?'law':value;
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  function validStore(value) {
    return record(value) && value.version === 1 && record(value.answers) && Object.entries(value.answers).every(([id,a]) =>
      /^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id) && record(a) && (a.selected === null || Number.isInteger(a.selected) && a.selected >= 0 && a.selected <= (id.startsWith('pq-') ? 9 : 4)) &&
      typeof a.checked === 'boolean' && (!a.checked || a.selected !== null) && Number.isFinite(a.at) && a.at >= 0);
  }
  function readStore(resolve=true) {
    const value = HazzardStorage.readProtected(KEY,()=>({version:1,answers:{}}));
    if (!validStore(value)) throw new Error('Unreadable MCQ answers');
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
  function readFlags(){const value=HazzardStorage.readProtected(FLAGS_KEY,()=>({version:1,flags:{},lawTopics:{ids:[],at:0}}));if(!validFlags(value))throw Error('Unreadable personal topic flags');return value;}
  function mergeFlags(current,incoming){const flags={...incoming.flags};for(const[id,f]of Object.entries(current.flags))if(!flags[id]||f.at>=flags[id].at)flags[id]=f;return{version:1,flags,lawTopics:current.lawTopics.at>=incoming.lawTopics.at?current.lawTopics:incoming.lawTopics};}
  function validSystem(value){return record(value)&&value.version===1&&typeof value.selected==='boolean'&&Number.isFinite(value.at)&&record(value.flags)&&Object.entries(value.flags).every(([id,f])=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)&&record(f)&&typeof f.hidden==='boolean'&&Number.isFinite(f.at));}
  function readSystem(){const value=HazzardStorage.readProtected(SYSTEM_KEY,()=>({version:1,selected:false,at:0,flags:{}}));if(!validSystem(value))throw Error('Unreadable Israeli law & system choices');return value;}
  function mergeSystem(current,incoming){const flags={...incoming.flags};for(const[id,f]of Object.entries(current.flags))if(!flags[id]||f.at>=flags[id].at)flags[id]=f;const newest=current.at>=incoming.at?current:incoming;return{version:1,selected:newest.selected,at:newest.at,flags};}
  let catalogPromise;
  const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function json(url) {
    const early=window.HazzardEarlyFetch?.get(url);window.HazzardEarlyFetch?.delete(url);
    let response;
    try { response = await (early||fetch(url)); } catch (error) { throw Object.assign(new Error('Not saved offline yet. Reconnect and try again.', {cause:error}), {network:true}); }
    if (!response.ok) throw Object.assign(new Error('Question file unavailable. Reconnect and try again.'), {network:true});
    try { return await response.json(); } catch (error) { throw new Error('A question file could not be read. Reload the reader and try again.', {cause:error}); }
  }
  function loadIndex() {
    return catalogPromise ||= Promise.all([json('data/mcq/index.json'),HazzardEvidence.load()]).then(([index,evidence])=>Object.fromEntries([...new Set([...Object.keys(index),...Object.keys(evidence.study)])].map(ch=>[ch,{...index[ch],...(evidence.study[ch]?{past:evidence.study[ch].past,practice:evidence.study[ch].practice}: {})}]))).catch(error => { catalogPromise = null; throw error; });
  }
  let startupMetadata;
  function preload() {
    return startupMetadata ||= Promise.all([
      loadIndex(),json('data/mcq/hazzard8e-toc.json'),json('data/mcq/topics.json'),json('data/mcq/collections.json')
    ]).catch(error=>{startupMetadata=null;throw error;});
  }
  function sourceLabel(q) {
    if (q.sourceLine) return q.sourceLine;
    if (q.sourceChecked) return 'Book question';
    if (q.kind === 'practice' && (q.t === 'Israeli law' || q.t === 'Israeli law / MoH')) return 'Israeli law question';
    if (q.source === 'drill') return 'Book question';
    if (q.kind === 'practice') return PRACTICE_LABEL;
    const match = /^(\d{4})(?:-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?(?:-(Subspec|Basic))?$/.exec(q.t);
    if (!match) return 'Shlav A';
    return q.examNumber ? HazzardEvidence.label({sitting:q.t,number:q.examNumber}) : HazzardEvidence.sittingLabel(q.t);
  }
  function chapterLabel(q,titles={}){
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
    const sign = String.raw`(?:(?<![^ \t(=:])[-−](?=\d)|(?:(?<![^ \t(=:])|(?<=[\u05d0-\u05ea]-))[<>≤≥][ \t]?(?=\d)|[~≈±](?=\d))?`;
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
  function rich(value, {stem = false} = {}) {
    const box = document.createElement('div');
    const decoder = document.createElement('textarea');
    let text = String(value).replace(/\\n/g, '\n').replace(/\\t/g, ' ');
    for(let i=0;i<6;i++){
      const next=text.replace(/\\+(["'“”״])/g,'$1').replace(/\\+(?=&(?:#\d+|#x[a-f0-9]+|[a-z]+);)/gi,'').replace(/&(?:#\d+|#x[a-f0-9]+|[a-z]+);/gi,entity=>{decoder.innerHTML=entity;return decoder.value;});
      if(next===text)break;text=next;
    }
    // Escape source HTML before interpreting the bank's Markdown. Links and
    // Markdown images are text only; exam images come from the copied manifest.
    text=text.replace(/\(\.([א-ת])/gu,'($1').replace(/(^|[^א-ת])([בהוכלמש])\s*([-־])\s*(?=[A-Za-z0-9~≈±])/gu,'$1$2$3').replace(/([-־])\s+(?=[~≈±]?\d)/gu,'$1');
    text=text.replace(/\n(?=\s*(?:\*\*)?[A-Dא-ד][.)׳]\s)/gu,'\n\n');
    box.innerHTML = marked.parse(escape(text));
    for (const node of box.querySelectorAll('a,img')) node.replaceWith(document.createTextNode(node.textContent || node.getAttribute('alt') || ''));
    // Markdown creates independent paragraphs, list items and table cells.
    // Hebrew prose sets RTL, including drug-first options. A Hebrew answer
    // label alone must not turn an otherwise English explanation into RTL.
    for (const block of box.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th')) {
      const text = block.textContent;
      const prose = (/[A-Za-z]/.test(text)?text.replace(/(?<![\p{L}])[אבגדה](?![\p{L}])/gu,''):text).replace(/\b(?:options?|answers?|choices?)(?:\s+(?:is|are|correct|incorrect))*\s*[:\-]?\s*\(?[אבגדה]['׳]?/giu, '');
      block.dir = /[\u05d0-\u05ea]/.test(prose) ? 'rtl' : 'ltr';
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
          const leadOp = /^[<>≤≥][ \t]?(?=\d)/u.exec(textMatch);
          if (leadOp && /[\u05d0-\u05ea]["'״׳]?\s*$/u.test(node.data.slice(0, start))) {
            start += leadOp[0].length;
            textMatch = textMatch.slice(leadOp[0].length);
          }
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
        const leadOp=/^[<>≤≥][ \t]?(?=\d)/u.exec(matchText);
        if(leadOp&&/[\u05d0-\u05ea]["'״׳]?\s*$/u.test(text.slice(0,start))){
          start+=leadOp[0].length;
          matchText=matchText.slice(leadOp[0].length);
        }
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
        const bdi=first.node.parentElement.closest('bdi');if(bdi)bdi.classList.add('mcq-prefix-run');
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
    // Keep a journal citation's page range together without altering its text.
    const rangeWalker=proseWalker(box),rangeNodes=[];
    while(rangeWalker.nextNode())rangeNodes.push(rangeWalker.currentNode);
    for(const node of rangeNodes){
      const matches=[...node.data.matchAll(/\b\d{4};\d+(?:\(\d+\))?:(\d+[-\u2013]\d+)/g)];
      if(!matches.length)continue;
      const fragment=document.createDocumentFragment();let end=0;
      for(const m of matches){
        const start=m.index+m[0].length-m[1].length;
        fragment.append(document.createTextNode(node.data.slice(end,start)));
        const span=document.createElement('span');span.className='mcq-page-range';span.textContent=m[1];fragment.append(span);end=start+m[1].length;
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
    return stem(q.q.slice(0,at))+'<div class="mcq-lab-scroll" tabindex="0" role="region" aria-label="'+escape(table.caption||'Laboratory results')+'"><table class="mcq-lab-table" dir="'+(table.direction==='rtl'?'rtl':'ltr')+'"><thead><tr>'+table.header.map(h=>'<th scope="col">'+cell(h)+'</th>').join('')+'</tr></thead><tbody>'+table.rows.map(row=>'<tr>'+row.map((v,i)=>i===0?'<th scope="row">'+cell(v)+'</th>':'<td>'+(table.header[i]?.startsWith('Value')?'<strong>'+cell(v)+'</strong>':cell(v))+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>'+stem(q.q.slice(at+table.span.length));
  }
  function questionImageHTML(url,i){
    const d=window.HazzardQuestionImages?.[String(url||'').split('/').pop()];
    const w=d?.[0],h=d?.[1];
    const btnStyle=w&&h?' style="width:min(100%,'+w+'px)"':'';
    const imgAttrs=w&&h?' width="'+w+'" height="'+h+'" loading="lazy" decoding="async" style="width:100%;height:auto;aspect-ratio:'+w+'/'+h+'"':' loading="lazy" decoding="async"';
    return '<button class="mcq-image" data-image="'+i+'" aria-label="Enlarge question image '+(i+1)+'"'+btnStyle+'><img src="'+escape(url)+'" alt="Question image '+(i+1)+'"'+imgAttrs+'></button>';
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
  const hasTestAnswers=paper=>testAnswerCount(paper)>0;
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
  function drawTodayNew(candidates,count,day,run,{answered,weakIds},weakSlots=Math.round(count/2)){
    const seed=todaySeed(day,run);
    const random=seededRandom(seed),selected=[],picked=new Map();
    const take=(pool,n)=>{
      const groups=new Map();
      for(const q of pool){
        const group=groups.get(q.topic)||[];
        group.push(q);groups.set(q.topic,group);
      }
      while(n>0&&groups.size){
        const weights=[...groups.keys()].map(topic=>({topic,weight:1/(1+(answered[topic]||0)+2*(picked.get(topic)||0))}));
        let ticket=random()*weights.reduce((sum,row)=>sum+row.weight,0);
        const {topic}=weights.find(row=>(ticket-=row.weight)<0)||weights.at(-1);
        const group=groups.get(topic);
        selected.push(group.splice(Math.floor(random()*group.length),1)[0]);
        picked.set(topic,(picked.get(topic)||0)+1);
        if(!group.length)groups.delete(topic);
        n--;
      }
    };
    const weak=candidates.filter(q=>weakIds.has(currentId(q.id)));
    take(weak,Math.min(weakSlots,count));
    take(candidates.filter(q=>!weakIds.has(currentId(q.id))),count-selected.length);
    const chosen=new Set(selected);
    take(weak.filter(q=>!chosen.has(q)),count-selected.length);
    return shuffledBank(selected,seed,false).map(q=>currentId(q.id));
  }
  let initialReloadURL=performance.getEntriesByType('navigation')[0]?.type==='reload'?location.href:null;
    function todayQuestions(items,batch,session=history.state?.todaySession){
    const byId=new Map(items.map(q=>[currentId(q.id),q]));
    const answers=currentAnswers(rawValue(KEY,validStore,()=>({version:1,answers:{}})).answers);
    const flagged=readBad().items;
    const available=q=>q&&!q.retired&&!retired(q.id)&&!flagged[currentId(q.id)]?.bad&&!excluded(q.id)&&!standoutHidden(q.id);
    const fullDue=HazzardReview.catalogDue(items),alreadyDue=new Set(fullDue.map(currentId));
    const attempted=new Set(),ownedNew=new Set(),ownedDue=new Set(),outside=new Set();
    // v559 used plain UUIDs. Match those attempts to answers saved in that day's Today session.
    const oldSession=session?.day===batch.day?session:null;
    const run=oldSession?.run;
    const newAttempt='today:new:'+(run?run+':':'');
    const reviewAttempt='today:review:'+(run?run+':':'');
    const oldNew=new Set((oldSession?.newIds||[]).map(currentId));
    const earlier=new Set((oldSession?.earlierNewIds||[]).map(currentId));
    const matchesMinute=(answer,minute)=>answer?.checked&&Math.floor(answer.at/60000)===minute;
    const log=rawValue(LOG_KEY,validLog,emptyLog);
    for(const [rawId,entries] of Object.entries(log.items)){
      const id=currentId(rawId);
      for(const entry of entries){
        if(entry[4]!=='answer')continue;
        if(entry[5]&&oldNew.has(id))continue; // An undone answer can stay in its current set.
        attempted.add(id);
        if(entry[5])continue;
        if(HazzardReview.day(entry[0]*60000)!==batch.day)continue;
        if(entry[3].startsWith(newAttempt))ownedNew.add(id);
        else if(entry[3].startsWith(reviewAttempt)||batch.extra&&entry[3].startsWith('today:bonus:'))ownedDue.add(id);
        else if(oldSession&&!run&&!entry[3].includes(':')&&oldNew.has(id)&&matchesMinute(oldSession.answers?.[rawId]||oldSession.answers?.[id],entry[0]))ownedNew.add(id);
        else if(oldSession&&!run&&!entry[3].includes(':')&&matchesMinute(batch.answers[id],entry[0]))ownedDue.add(id);
        else outside.add(id);
      }
    }
    const answered=new Set([...outside,...ownedNew,...ownedDue]).size;
    // An extra batch has its own progress. Earlier Today answers still count on Home.
    const fixedReviews=!batch.extra&&Array.isArray(oldSession?.reviewIds)?oldSession.reviewIds:null;
    const completedDue=batch.extra?new Set(batch.ids.map(currentId).filter(id=>ownedDue.has(id))):ownedDue;
    const dueOrder=[...new Set((fixedReviews??[...batch.ids,...completedDue,...fullDue]).map(currentId))].filter(id=>available(byId.get(id)));
    const dueCount=batch.extra?batch.ids.length:oldSession?.dueLimit??HazzardReview.dailySize();
    const pendingDue=fixedReviews?dueOrder.filter(id=>!ownedDue.has(id)):
      dueOrder.filter(id=>alreadyDue.has(id)&&!ownedDue.has(id)).slice(0,Math.max(0,dueCount-completedDue.size));
    const include=new Set([...completedDue,...pendingDue]);
    const dueIds=dueOrder.filter(id=>include.has(id));
    const candidates=items.filter(q=>{
      const id=currentId(q.id);
      return q.kind==='past'&&available(q)&&!alreadyDue.has(id)&&!include.has(id)&&!earlier.has(id)&&!attempted.has(id)&&!answers[id]?.checked;
    });
    const newCount=run?oldSession.size-dueIds.length:10;
    return {byId,answers,available,candidates,quota:batch.extra?0:Math.max(0,newCount-ownedNew.size),ownedNew:batch.extra?new Set():ownedNew,ownedDue:completedDue,outside,answered,dueIds,pendingDue};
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
      const checked=(id,answer)=>HazzardChanged.priorAnswer(daily.byId.get(id),answer)?.checked===true;
      const answerFor=id=>due.has(id)&&batch.answers[id]?.checked?batch.answers[id]:daily.answers[id];
      const doneIds=[...ownedNew.filter(id=>checked(id,daily.answers[id])),
        ...daily.dueIds.filter(id=>daily.ownedDue.has(id)&&checked(id,answerFor(id)))];
      const done=doneIds.length;
      // Right first time in today's run, the same rule as the finish screen.
      const right=doneIds.filter(id=>{const q=daily.byId.get(id),a=HazzardChanged.priorAnswer(q,answerFor(id));return !!a&&(q.accepted||[q.c]).includes(a.selected);}).length;
      const total=due.size+ownedNew.length+Math.min(daily.quota,daily.candidates.length);
      todayProgressValue={day:stamp[0],done,right,total,left:total-done,answered:daily.answered};
      todayCatalog=items;todayProgressStamp=stamp;
    }
    dispatchEvent(new CustomEvent('hazzard-today-progress',{detail:todayProgressValue}));
    return todayProgressValue;
  }
  function questionNotes(host,listen){
    let dirty=null,timer,editing=null;
    function html(q,requested=false){
      const draft=failedNotes.get(q.id),note=draft||HazzardPlan.errorFor(q.id);
      const {dir,lang}=questionScript({q:q.explanation||q.q}),he=lang==='he';
      const label='Note',value=note?.rule||'';
       if(requested&&!handledArrival.has(q.id)||draft&&editing===null)editing=q.id;
      const open=editing===q.id,id='question-note-'+q.id;
      return '<button type="button" data-question-note-toggle="'+q.id+'" aria-expanded="'+open+'" aria-controls="'+id+'" lang="'+lang+'"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-5 11-11 4 4L9 19zM14 6l4 4"/></svg>'+label+'</button>'+
         '<div class="question-note'+(open?' note-sheet-open':'')+'" id="'+id+'" data-error-log="'+q.id+'" dir="'+dir+'" lang="'+lang+'"'+(!open&&!value?' hidden':'')+'>'+
        '<p data-note-preview'+(open||!value?' hidden':'')+'><small>'+'My note'+'</small> <span dir="auto" data-note-text>'+escape(value)+'</span></p>'+
         '<div data-note-editor role="group" aria-label="Question note"'+(!open?' hidden':'')+'><div class="note-sheet-title" dir="ltr"><strong>Question note</strong><small class="mcq-error-saved" role="status">'+(draft?(he?'לא נשמר':'Not saved'):'')+'</small><button type="button" data-note-done>Done</button></div><textarea rows="2" maxlength="300" dir="auto" enterkeyhint="done" data-error-rule aria-label="'+label+'" placeholder="'+'Add a note'+'">'+escape(value)+'</textarea></div></div>';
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
  function mount(options){return HazzardMCQView(options,viewDependencies);}
  const viewDependencies={
    EXCLUDED_NOTE,FLAGS_KEY,GENERATED_FLAGS_KEY,KEY,LOG_KEY,PAPER_KEY,PLACE_KEY,SAVED_KEY,
    SYSTEM_KEY,VIEW_KEY,answerOverview,appendLog,bad,badItems,badStatus,changeSetting,
    chapterLabel,choicesOf,clearFailedErrorNote,crossHint,crossouts,currentAnswers,currentId,defaultSettings,
    mountQuestionControls,drillTier,emptyLog,escape,excluded,explanationHTML,explanationReviewHTML,failedNotes,
    generated,generatedFlags,includeStandout,isAnnulledOfficial,isSaved,json,loadAliases,logAction,
    matchesLevel,matchesYear,membership,mergeLog,mergePaperAnswers,mergeStore,migrateSaved,newSeed,
    normalizeSource,onePerDecision,openPreview,optionOrder,persistedAnswer,plainText,practiceURL,preload,
    preview,proseWalker,questionImageHTML,questionNotes,questionScript,rawValue,readBad,readCursors,
    readFlags,readPaper,readPracticePlace,readSaved,readSettings,readStore,readSystem,rememberPractice,
    removeLog,retired,revealAnswerMark,revisionButtons,revisionStatus,rich,rollbackAnswer,savedContent,
    sessionURL,shuffle,shuffledBank,sourceLabel,sourceLinkLabel,sourceTitle,standoutHidden,stemHTML,
    summaryPassage,testAnswerCount,testEligible,CURSORS_KEY,todaySession,resetReviewBatch,dailyReviewBatch,todayQuestions,drawTodayNew,drawTodayReviews,publishTodayProgress,topicChoicesOf,topicName,validLog,validTestLength,
    validView,writeCursor,
    get activeTrack(){return activeTrack;},set activeTrack(value){activeTrack=value;},
    get initialReloadURL(){return initialReloadURL;},set initialReloadURL(value){initialReloadURL=value;}
  };
  return {topicName,questionNotes,sourceLinkLabel,summaryPassage,chapterLabel,crossHint,answerOverview,publishTodayProgress,CURSORS_KEY,get failedErrorNoteIds(){return [...failedNotes.keys()]},get failedErrorDrafts(){return Object.fromEntries([...failedNotes].filter(([,draft])=>draft))},clearFailedErrorNote,questionScript,track,sessionURL,openPreview,LOG_KEY,BAD_KEY,emptyLog,emptyBad,validLog,validBad,mergeLog,mergeBad,readBad,bad,rawValue,currentAnswers,logAction,appendLog,persistedAnswer,retired,sourceTitle,SETTINGS_KEY,PLACE_KEY,validPracticePlace,validSettings,defaultPracticeSettings,settingsFromRaw,readSettings,mergeSettings,refreshSettings,readPracticePlace,rememberPractice,practiceURL,SAVED_KEY,emptySaved,validSaved,mergeSaved,readSaved,setSaved,revisionButtons,revisionStatus,mountQuestionControls,optionOrder,linkedOptions,explanationText,explanationHTML,explanationReviewHTML,excluded,standoutHidden,standoutCount,EXCLUDED_NOTE,rich,stemHTML,questionImageHTML,membership,readStore,sourceLabel,KEY,PAPER_KEY,FLAGS_KEY,GENERATED_FLAGS_KEY,validGeneratedFlags,SYSTEM_KEY,VIEW_KEY,validView,mergeView,MIGRATION_KEY,loadAliases,migrateSaved,migrateValue,currentId,validSystem,mergeSystem,validStore,validPaper,validFlags,mergeStore,mergePaper,mergeFlags,readPaper,loadIndex,preload,mount};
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
    if(liveRaw&&localStorage.getItem(HazzardFlashcards.KEY)){
      const before=JSON.parse(liveRaw).items;
      HazzardFlashcards.askKeep(Object.keys(before).filter(id=>!before[id].removed&&out.items[id]?.removed&&!keptIds?.has(id))
        .map(id=>HazzardFlashcards.highlightId('bank','answer',id)));
    }
    dispatchEvent(new Event('hazzard-answer-highlights-change'));
  }
  function setRemoved(id,removed){const value=read(),m=value.items[id];if(!m||m.removed===removed)return;value.items[id]={...m,removed,updatedAt:Math.max(Date.now(),m.updatedAt+1)};write(value);}
  let current=null;
  const bridge=()=>window.HazzardHighlighter;
  function available(){return !!(current?.root.isConnected&&!current.root.closest('[hidden]')&&!current.root.closest('[inert]'));}
  function regionIndex(root,region,optionIndex){
    if(region==='option'&&!root.querySelector('.mcq-option-explanation[data-option-index="'+optionIndex+'"] .mcq-option-reason'))return null;
    const ix=bridge().textIndex(root,n=>{
      if(n.parentElement.closest('.mcq-source-note,.mcq-explanation-icon,[data-answer-heading],[data-prior-excerpt],[data-reader-metadata]'))return false;
      const block=n.parentElement.closest('.mcq-option-explanation');
      return region==='option'?!!block&&Number(block.dataset.optionIndex)===optionIndex&&!!n.parentElement.closest('.mcq-option-reason'):!block;
    });
    if(region==='option'){
      const lead=root.querySelector('.mcq-option-explanation[data-option-index="'+optionIndex+'"] [data-previous-option-lead]');
      const start=lead?ix.nodes.findIndex(n=>lead.contains(n)):-1;
      if(start>=0){let end=start+1;while(end<ix.nodes.length&&lead.contains(ix.nodes[end]))end++;
        ix.previousLead={start,end,old:lead.dataset.previousOptionLead};
      }
    }
    return ix;
  }
  function canonicalRoot(q){const root=document.createElement('div');root.innerHTML=HazzardMCQ.explanationHTML(q,q.o.map((_,i)=>i));return root;}
  function findAnchor(text,m){
    let best=-1,score=-1,from=0,at;
    while((at=text.indexOf(m.text,from))!==-1){let n=0;const pre=text.slice(Math.max(0,at-m.prefix.length),at),suf=text.slice(at+m.text.length,at+m.text.length+m.suffix.length);for(let i=1;i<=pre.length&&pre[pre.length-i]===m.prefix[m.prefix.length-i];i++)n++;for(let i=0;i<suf.length&&suf[i]===m.suffix[i];i++)n++;if(n>score){best=at;score=n;}from=at+1;}
    return best;
  }
  function clearPaint(root){clearPointBadges(root);root.querySelectorAll('[data-prior-excerpt]').forEach(e=>e.remove());for(const span of root.querySelectorAll('[data-answer-highlight]')){const parent=span.parentNode;span.replaceWith(...span.childNodes);parent.normalize();}}
  function quoteOnPage(ix,m){
    if(!ix)return null;
    const exact=findAnchor(ix.s,m);
    if(exact>=0)return {start:exact,end:exact+m.text.length};
    // Earlier exports include invisible word joiners and direction marks.
    // Only accept a unique match after removing those layout characters.
    const layout=/[\u2060\u200e\u200f]/g,needle=m.text.replace(layout,'');
    if(!needle)return null;
    const plain=ix.s.replace(layout,''),at=plain.indexOf(needle);
    if(at<0||plain.indexOf(needle,at+1)>=0)return null;
    const offsets=[];
    for(let i=0;i<ix.s.length;i++)if(!'\u2060\u200e\u200f'.includes(ix.s[i]))offsets.push(i);
    return {start:offsets[at],end:offsets[at+needle.length-1]+1};
  }
  function previousLeadMatch(ix,mark){
    const lead=ix?.previousLead;if(!lead)return null;
    const old=ix.s.slice(0,lead.start)+lead.old+ix.s.slice(lead.end);
    const at=findAnchor(old,mark),end=at+mark.text.length;
    if(at<0||at>=lead.start+lead.old.length||end<=lead.start)return null;
    // A former option paraphrase corresponds to this one option in the published paper.
    return {start:Math.min(at,lead.start),end:Math.max(lead.end,end+lead.end-lead.start-lead.old.length)};
  }
  function indexedRegions(root,q){
    return [null,...q.o.keys()].map(option=>({option,ix:regionIndex(root,option===null?'main':'option',option)})).filter(r=>r.ix);
  }
  function locatePassage(q,regions,mark){
    const option=mark.region==='option'?mark.optionIndex:null;
    const original=regions.find(r=>r.option===option);
    const match=quoteOnPage(original?.ix,mark)||previousLeadMatch(original?.ix,mark);
    if(match)return {option,...match};
    const rules=window.HazzardAnswerPassageAliases?.[q.id]?.[option??'main']||[];
    const clean=text=>text.replace(/[\u2060\u200e\u200f]/g,'');
    const alias=rules.find(rule=>rule.from===clean(mark.text));
    if(alias){
      const targetOption=alias.region===undefined?option:alias.region==='main'?null:Number(alias.region);
      const target=regions.find(r=>r.option===targetOption);
      if(target){
        const wanted={text:alias.to,prefix:'',suffix:''};
        const found=clean(target.ix.s).split(alias.to).length===2?quoteOnPage(target.ix,wanted):previousLeadMatch(target.ix,wanted);
        if(found)return {option:targetOption,...found};
      }
    }
    const elsewhere=regions.filter(r=>r!==original).flatMap(r=>{
      const found=quoteOnPage(r.ix,mark);return found?[{option:r.option,...found}]:[];
    });
    return elsewhere.length===1?elsewhere[0]:null;
  }
  function repaint(){
    if(!current||!bridge())return;clearPaint(current.root);
    const records=items().filter(m=>m.questionId===current.q.id);
    if(!records.length)return;
    const canonical=indexedRegions(canonicalRoot(current.q),current.q);
    const displayed=indexedRegions(current.root,current.q);
    const pieces=new Map();
    for(const m of records){
      const match=locatePassage(current.q,canonical,m);
      const ix=match&&displayed.find(r=>r.option===match.option)?.ix;
      if(!ix){
        // Keep the original saved words visible when a release revises their sentence.
         const host=current.root.querySelector('.mcq-mixed')||current.root;
         let archive=host.querySelector(':scope > [data-prior-excerpt]');
         if(!archive){
           archive=document.createElement('div');archive.dataset.priorExcerpt='';archive.dataset.readerMetadata='highlight';
           const caption=document.createElement('small');caption.dir='ltr';caption.lang='en';caption.textContent='Saved from an earlier explanation';
           archive.append(caption);host.append(archive);
         }
         const excerpt=document.createElement('p');
        const span=document.createElement('span');span.className='hl-range';span.dataset.marked=m.colour;span.dataset.answerHighlight=m.id;
        span.style.setProperty('--mark-colour','var(--hl-'+m.colour+')');span.dir='auto';span.textContent=m.text;
        if(/\(pp?\.\s*$/i.test(m.text)){
          const tail=/^\s*\d+(?:\s*[–,-]\s*\d+)*\)/.exec(m.suffix);
          span.textContent=tail?m.text+tail[0]:m.text.replace(/\s*\(pp?\.\s*$/i,'').trimEnd();
        }
         excerpt.append(span);archive.append(excerpt);
        continue;
      }
      const spans=bridge().wrapIndexRange(ix,match.start,match.end,m.id,m.colour,pieces);
      for(const span of spans)span.dataset.answerHighlight=m.id;
      if(spans.length){spans[0].dataset.markKey=m.id;spans[0].tabIndex=0;spans[0].setAttribute('role','button');if(m.number){spans[0].dataset.point=m.number;spans[0].dataset.pointInk=m.colour;}}
    }
    bridge()?.paintFlashcardMarks(current.root);
    syncPointBadges(current.root);
  }
  function regions(){if(!current||!bridge())return [];const source=canonicalRoot(current.q),out=[{region:'main'}];for(const optionIndex of new Set([...source.querySelectorAll('.mcq-option-explanation')].map(block=>Number(block.dataset.optionIndex))))out.push({region:'option',optionIndex});return out.map(r=>({...r,text:regionIndex(source,r.region,r.optionIndex)?.s||''}));}
  function selection(range){
    if(!available()||!bridge())return null;
    if(!range){const sel=getSelection();if(!sel||sel.isCollapsed||sel.rangeCount!==1)return null;range=sel.getRangeAt(0);}
    if(!current.root.contains(range.startContainer)||!current.root.contains(range.endContainer))return null;
    const parent=n=>n.nodeType===Node.ELEMENT_NODE?n:n.parentElement;
    const a=parent(range.startContainer).closest('.mcq-option-explanation'),b=parent(range.endContainer).closest('.mcq-option-explanation');
    if(a!==b)return null;
    const region=a?'option':'main',optionIndex=a?Number(a.dataset.optionIndex):undefined,shown=regionIndex(current.root,region,optionIndex),canonical=regionIndex(canonicalRoot(current.q),region,optionIndex);
    if(!shown||!canonical||shown.s.length!==canonical.s.length)return null;
    const selected=[];for(let i=0;i<shown.nodes.length;i++){const n=shown.nodes[i],o=shown.offs[i];if(range.comparePoint(n,o)>=0&&range.comparePoint(n,o+1)<=0)selected.push(i);}
    if(!selected.length)return null;let start=selected[0],end=selected[selected.length-1]+1;
    while(start<end&&/\s/.test(canonical.s[start]))start++;while(end>start&&/\s/.test(canonical.s[end-1]))end--;if(start===end)return null;
    return {questionId:current.q.id,region,...(a?{optionIndex}:{}),text:canonical.s.slice(start,end),prefix:canonical.s.slice(Math.max(0,start-48),start),suffix:canonical.s.slice(end,end+48)};
  }
  function questionPoints(value){
    if(!current)return [];
    const source=indexedRegions(canonicalRoot(current.q),current.q),points=[];
    let base=0;const bases=new Map();
    for(const option of [null,...current.order]){
      const ix=source.find(r=>r.option===option)?.ix;if(!ix)continue;
      bases.set(option,base);base+=ix.s.length+1;
    }
    for(const [id,mark] of Object.entries(value.items)){
      if(mark.removed||!mark.number||mark.questionId!==current.q.id)continue;
      const hit=locatePassage(current.q,source,mark);if(!hit)continue;
      const offset=bases.get(hit.option);points.push({id,mark,start:offset+hit.start,end:offset+hit.end});
    }
    return points;
  }
  function changeRegion(value,mark,colour){
    const source=indexedRegions(canonicalRoot(current.q),current.q),hit=locatePassage(current.q,source,mark);
    if(!hit)return {changed:false};
    const {start,end,option}=hit,regionIx=source.find(r=>r.option===option).ix,text=regionIx.s,items=[];
    for(const [id,item] of Object.entries(value.items)){
      if(item.removed||item.questionId!==mark.questionId)continue;
      const found=locatePassage(current.q,source,item);
      if(found&&found.option===option)items.push({id,mark:item,start:found.start,end:found.end});
    }
    const sameBlock=sameBlockForIndex(regionIx);
    let pts=null,regionOffset=0;
    if(mark.number){
      pts=questionPoints(value);
      for(const opt of [null,...current.order]){if(opt===option)break;const r=source.find(x=>x.option===opt)?.ix;if(r)regionOffset+=r.s.length+1;}
    }
    const strokeColour=mark.number?resolvePointStrokeColour(text,start,end,items,{colour,sameBlock,allPoints:pts,offset:regionOffset}):colour;
    const plan=planHighlightStroke(text,start,end,items,{colour:strokeColour,numbered:Boolean(mark.number),sameBlock}),now=Date.now();
    if(plan.noChange){
      if(plan.openItem){
        const choices=(plan.choices||[plan.openItem]).map(i=>['answer',i.id]);
        return {changed:false,open:plan.openItem.id,choices};
      }
      return {changed:false};
    }
    const reusedIds=new Set();
    for(const piece of plan.create){
      const group=piece.group||[];
      const chosen=group.find(i=>!reusedIds.has(i.id)&&window.HazzardFlashcards?.hasHighlight(HazzardFlashcards.highlightId('bank','answer',i.id)))
        ||group.find(i=>!reusedIds.has(i.id));
      if(chosen){piece.reuseId=chosen.id;piece.reuseAt=chosen.mark.at;reusedIds.add(chosen.id);}
    }
    for(const item of plan.consumed){
      if(!reusedIds.has(item.id))value.items[item.id]={...item.mark,removed:true,updatedAt:Math.max(now,item.mark.updatedAt+1)};
    }
    function put(left,right,fields,id='a'+crypto.randomUUID()){
      const {optionIndex:previousOption,...rest}=fields;
      value.items[id]={...rest,questionId:mark.questionId,region:option===null?'main':'option',...(option===null?{}:{optionIndex:option}),
        text:text.slice(left,right),prefix:text.slice(Math.max(0,left-48),left),suffix:text.slice(right,right+48),
        at:fields.at??now,updatedAt:Math.max(now,(value.items[id]?.updatedAt||0)+1),removed:false};
      return id;
    }
    if(mark.number){
      const consumedIds=new Set(plan.consumed.map(i=>i.id));
      pts=pts.filter(p=>!consumedIds.has(p.id));
    }
    const createdIds=[];
    for(const piece of plan.create){
      const fields={colour:strokeColour};
      if(piece.reuseAt!==undefined)fields.at=piece.reuseAt;
      if(piece.notes.length)fields.note=piece.notes.join('\n');
      if(mark.number){
        if(piece.restart)fields.restart=true;
        fields.number=nextPointNumber(pts,regionOffset+piece.start,regionOffset+piece.end);
      }
      const id=put(piece.start,piece.end,fields,piece.reuseId);
      if(mark.number){
        pts.push({id,mark:value.items[id],start:regionOffset+piece.start,end:regionOffset+piece.end});
        createdIds.push(id);
      }
    }
    if(mark.number&&createdIds.length){
      for(const id of createdIds)renumberPointRun(pts,id,'updatedAt');
    }
    return {changed:true,consumedIds:new Set(plan.consumed.map(i=>i.id))};
  }
  function saveSelection(colour,mark){
    if(!mark||!available()||mark.questionId!==current.q.id)return false;
    const value=read(),before=structuredClone(value.items),res=changeRegion(value,mark,colour);
    if(!res?.changed)return res?.open?{open:res.open,choices:res.choices}:false;
    write(value,res.consumedIds);return undoAnswerChange(before,value);
  }
  function eraseRange(range){
    if(!range||!available()||!bridge())return null;
    if(!current.root.contains(range.startContainer)||!current.root.contains(range.endContainer))return null;
    const source=indexedRegions(canonicalRoot(current.q),current.q),displayed=indexedRegions(current.root,current.q);
    const spansByOption=new Map();
    for(const {option,ix:shown} of displayed){
      const canonical=source.find(r=>r.option===option)?.ix;
      if(!canonical||shown.s.length!==canonical.s.length)continue;
      let first=-1,last=-1;
      for(let i=0;i<shown.nodes.length;i++){
        const n=shown.nodes[i],o=shown.offs[i];
        if(range.comparePoint(n,o)>=0&&range.comparePoint(n,o+1)<=0){
          if(first<0)first=i;
          last=i;
        }
      }
      if(first<0)continue;
      const span=trimHighlightSpan(canonical.s,first,last+1);
      if(span)spansByOption.set(option,span);
    }
    if(!spansByOption.size)return null;
    const value=read(),before=structuredClone(value.items),hitIds=[];
    for(const [id,item] of Object.entries(value.items)){
      if(item.removed||item.questionId!==current.q.id)continue;
      const found=locatePassage(current.q,source,item);
      if(!found)continue;
      const span=spansByOption.get(found.option);
      if(span&&found.start<span[1]&&found.end>span[0])hitIds.push(id);
    }
    if(!hitIds.length)return {count:0,undo:null};
    const prevPts=questionPoints(value),now=Date.now();
    for(const id of hitIds){
      value.items[id]={...value.items[id],removed:true,updatedAt:Math.max(now,value.items[id].updatedAt+1)};
    }
    if(hitIds.some(id=>before[id]?.number))renumberAfterPointRemoval(prevPts,hitIds,'updatedAt');
    write(value);
    return {count:hitIds.length,undo:undoAnswerChange(before,value)};
  }
  function attach(root,q,order){
    current=root&&q?{root,q,order}:null;
    if(root&&q){
      repaint();
      bridge()?.disableTextDrag(root);
      if(!window.HazzardAnswerPassageAliases&&window.HazzardLoadScript&&items().some(m=>m.questionId===q.id)){
        window.HazzardLoadScript('js/answer-passage-aliases.js').then(()=>{
          if(current?.root===root&&current?.q?.id===q.id){repaint();dispatchEvent(new Event('hazzard-answer-highlights-ready'));}
        }).catch(()=>{});
      }
    }
    dispatchEvent(new Event('hazzard-answer-highlights-ready'));
  }
  async function notebookItems(){
    const marks=items();if(!marks.length)return [];
    if(!window.HazzardAnswerPassageAliases&&window.HazzardLoadScript)await window.HazzardLoadScript('js/answer-passage-aliases.js');
    const [catalog,evidence]=await Promise.all([HazzardQuestionData.catalog(),HazzardEvidence.load()]),map=new Map(catalog.map(q=>[q.id,q]));
    await HazzardQuestionData.hydrate([...new Set(marks.map(m=>map.get(m.questionId)).filter(Boolean))]);
    const indexed=new Map();
    const bareOption=/^[א-תA-Da-d][.)]?$/u;
    const cleanDisplay=text=>String(text||'').replace(/[\u2060\u200e\u200f]/g,'').replace(/\s+/g,' ').trim();
    return marks.map(m=>{
      const q=map.get(m.questionId),ref=evidence.questions[m.questionId];let chapter=null,sitting=null,sittingLabel='',questionNumber=null,label=m.questionId,unplaced=true,displayText=m.text;
      if(q){const hazzard=/^Hazzard(?: practice)?$/i.test(q.sourceType||'')||!q.sourceType&&(/Hazzard/i.test(q.ref||'')||/^\d+$/.test(q.chapter||'')&&!q.law&&!q.suppliedArticle);if(hazzard)chapter=(ref?.chapters?.length?ref.chapters:[q.bookChapter||q.chapter]).map(String).find(c=>/^\d+$/.test(c))||null;
        label=HazzardMCQ.sourceLabel(q);if(q.kind==='past'){sitting=ref?.sitting||q.t||null;sittingLabel=HazzardEvidence.sittingLabel(sitting);questionNumber=q.examNumber??ref?.number??null;}
        if(!indexed.has(q.id))indexed.set(q.id,indexedRegions(canonicalRoot(q),q));
        const regions=indexed.get(q.id),hit=locatePassage(q,regions,m);
        unplaced=!hit;
        if(hit){
          const regionIx=regions.find(r=>r.option===hit.option)?.ix;
          const live=regionIx?cleanDisplay(regionIx.s.slice(hit.start,hit.end)):'';
          if(live&&live.length>cleanDisplay(displayText).length)displayText=live;
        }
        if(/\(pp?\.\s*$/i.test(displayText)){
          const tail=/^\s*\d+(?:\s*[–,-]\s*\d+)*\)/.exec(m.suffix||'');
          displayText=tail?displayText+tail[0]:displayText.replace(/\s*\(pp?\.\s*$/i,'').trimEnd();
        }
        if(bareOption.test(cleanDisplay(displayText))){
          const optionText=m.region==='option'&&Number.isInteger(m.optionIndex)&&q.o?.[m.optionIndex]?cleanDisplay(q.o[m.optionIndex]):'';
          const suffixClause=cleanDisplay((m.suffix||'').split(/[.!?\n]/)[0]).slice(0,80);
          if(optionText)displayText=cleanDisplay(displayText)+' '+optionText;
          else if(suffixClause)displayText=cleanDisplay(displayText)+' '+suffixClause;
        }
      }else if(/\(pp?\.\s*$/i.test(displayText)){
        const tail=/^\s*\d+(?:\s*[–,-]\s*\d+)*\)/.exec(m.suffix||'');
        displayText=tail?displayText+tail[0]:displayText.replace(/\s*\(pp?\.\s*$/i,'').trimEnd();
      }
      return {...m,displayText,chapter,sitting,sittingLabel,questionNumber,label,unplaced};
    });
  }
  let lastAnswerRaw=null;
  const syncAnswerPaint=()=>{lastAnswerRaw=localStorage.getItem(KEY);repaint();};
  addEventListener('hazzard-answer-highlights-change',()=>{syncAnswerPaint();dispatchEvent(new Event('hazzard-answer-highlights-ready'));});
  addEventListener('storage',e=>{if(e.key===KEY){syncAnswerPaint();dispatchEvent(new Event('hazzard-answer-highlights-change'));}});
  addEventListener('pageshow',e=>{if(e.persisted)syncAnswerPaint();});
  const resumeAnswerPaint=()=>{if(!document.hidden&&current&&localStorage.getItem(KEY)!==lastAnswerRaw)syncAnswerPaint();};
  document.addEventListener('visibilitychange',resumeAnswerPaint);
  addEventListener('resume',resumeAnswerPaint);
  function edit(id,fields,original){
    const value=read(),mark=value.items[id];
    if(!mark||mark.removed||mark.updatedAt!==original.updatedAt)throw Error('This highlight changed. Open it again.');
    const before=(!fields||Object.hasOwn(fields,'colour')||Object.hasOwn(fields,'number'))?structuredClone(value.items):null;
    if(fields){
      const prevPts=Object.hasOwn(fields,'number')&&!fields.number&&mark.number?questionPoints(value):null;
      const next={...mark,...fields,updatedAt:Math.max(Date.now(),mark.updatedAt+1)};
      if(Object.hasOwn(fields,'number')){
        if(!fields.number){
          delete next.number;delete next.restart;
          value.items[id]=next;
          if(prevPts)renumberAfterPointRemoval(prevPts,id,'updatedAt');
        }else if(!mark.number){
          value.items[id]=next;
          const pts=questionPoints(value),self=pts.find(p=>p.id===id);
          if(self){
            const otherPts=pts.filter(p=>p.id!==id);
            const runColour=pointRunColour(otherPts,self.start,self.end);
            if(runColour)next.colour=runColour;
            next.number=nextPointNumber(otherPts,self.start,self.end);
            renumberPointRun(pts,id,'updatedAt');
          }else{
            next.number=1;
          }
        }else{
          value.items[id]=next;
        }
      }else{
        value.items[id]=next;
      }
      if(Object.hasOwn(fields,'colour')&&next.number){
        recolourPointRun(questionPoints(value),id,next.colour,'updatedAt');
      }
      write(value);return before?undoAnswerChange(before,value):null;
    }
    const prevPts=mark.number?questionPoints(value):null;
    value.items[id]={...mark,removed:true,updatedAt:Math.max(Date.now(),mark.updatedAt+1)};
    if(prevPts)renumberAfterPointRemoval(prevPts,id,'updatedAt');
    write(value);return undoAnswerChange(before,value);
  }
  function restartAtOne(id,original){
    const value=read(),mark=value.items[id];
    if(!mark||mark.removed||mark.updatedAt!==original.updatedAt)throw Error('This highlight changed. Open it again.');
    const before=structuredClone(value.items);
    restartPointsFrom(questionPoints(value),id,'updatedAt');
    write(value);return undoAnswerChange(before,value);
  }
  function undoAnswerChange(before,value){
    const keys=Object.keys(value.items).filter(key=>JSON.stringify(before[key])!==JSON.stringify(value.items[key]));

    return ()=>{
      const latest=read();
      if(keys.some(key=>JSON.stringify(latest.items[key])!==JSON.stringify(value.items[key])))throw Error('Highlights changed. Undo is no longer available.');
      for(const key of keys){
        latest.items[key]={...(before[key]||{...latest.items[key],removed:true}),updatedAt:Math.max(Date.now(),latest.items[key].updatedAt+1)};
      }
      write(latest);
    };
  }
  return {KEY,highlightColours,empty,valid,merge,read,items,edit,restartAtOne,setRemoved,notebookItems,attach,available,regions,selection,saveSelection,eraseRange};
})();
