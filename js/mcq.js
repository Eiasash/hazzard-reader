/* MCQs use only their own store. Existing notebook, drill and progress formats
   are unchanged. Content-derived IDs prevent answers moving to another item. */
window.HazzardMCQ = (() => {
  const {isProseNode,isProseRange,proseWalker}=HazzardChapterContent;
  // Pen marks live only in this page session, keyed by the original option index.
  function crossouts(scope){
    const key='hazzard-attempt-crossouts-v1';
    let active,options={};
    function read(){try{return JSON.parse(localStorage.getItem(key))||{};}catch{return {};}}
    function load(scopes=read()){
      active=scope();
      options=scopes[active]??{};
    }
    function write(scopes){
      delete scopes[active];
      scopes[active]=options;
      localStorage.setItem(key,JSON.stringify(Object.fromEntries(Object.entries(scopes).slice(-40))));
    }
    return {
      has(id,index){if(active!==scope())load();return !!options[id]?.[index];},
      toggle(id,index){
        const scopes=read();load(scopes);
        options={...options,[id]:{...options[id],[index]:!options[id]?.[index]}};
        write(scopes);
        return options[id][index];
      },
      clear(){const scopes=read();load(scopes);if(!Object.keys(options).length)return;options={};try{write(scopes);}catch{}}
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
    const previous=ids.map(id=>[id,!!value[kind][id]?.saved]);
    for(const id of ids)value[kind][id]={saved,at};
    HazzardStorage.setItem(SAVED_KEY,JSON.stringify(value));
    revisionUndo={kind,previous,at};
    if(feedback)revisionMessage(saved?'Saved for revision.':'Removed from saved.');
    else{revisionNotice='';revisionUndo=null;}
  }
  function revisionButtons(q){
    const id=currentId(q.id),marked=!!readSaved().questions[id]?.saved;
    return '<button type="button" data-revision="questions" data-review-later data-revision-ids="'+id+'" aria-pressed="'+marked+'">'+(marked?'<span aria-hidden="true">&#10003; </span>Saved':'Save')+'</button>';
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
  function sizeActionBar(bar){
    const host=bar.closest('#mcqViewport');if(!host?.isConnected||host.hidden)return;
    const zoom=parseFloat(getComputedStyle(document.documentElement).zoom)||1;
    const viewport=host.parentElement.getBoundingClientRect(),page=bar.parentElement;
    const rect=page.getBoundingClientRect(),style=getComputedStyle(page);
    const left=parseFloat(style.paddingLeft),right=parseFloat(style.paddingRight);
    host.style.setProperty('--actions-left',(rect.left/zoom+left)+'px');
    host.style.setProperty('--actions-width',Math.max(0,rect.width/zoom-left-right)+'px');
    host.style.setProperty('--actions-bottom',Math.max(0,(document.documentElement.clientHeight-viewport.bottom)/zoom)+'px');
    host.style.setProperty('--dock-height',Math.ceil(bar.getBoundingClientRect().height/zoom)+'px');
  }
  addEventListener('resize',()=>{const bar=document.querySelector('#mcqViewport:not([hidden]) .mcq-docked-actions');if(bar)sizeActionBar(bar);});
  const dockSizes=new ResizeObserver(entries=>{
    for(const {target} of entries){
      const bar=target.matches('.mcq-docked-actions')?target:target.querySelector('#mcqViewport:not([hidden]) .mcq-docked-actions');
      if(bar)sizeActionBar(bar);
    }
  });
  function positionActionBar(page,bar){
    const host=page.closest('#mcqViewport');
    bar.classList.add('mcq-docked-actions');
    page.append(bar);
    dockSizes.disconnect();dockSizes.observe(host.parentElement);dockSizes.observe(bar);
    sizeActionBar(bar);
  }
  function dockActions(host){
    const page=host.querySelector('.mcq-page'),bar=page?.querySelector('.mcq-actions,.sim-actions');
    host.classList.toggle('question-run',!!bar&&!!page?.querySelector('.mcq-stem'));
    document.dispatchEvent(new Event('reader-question-navigation'));
    if(!bar)return;
    const stem=page.querySelector('.mcq-stem');
    if(stem&&!page.querySelector('h1')){stem.setAttribute('role','heading');stem.setAttribute('aria-level','1');}
    mountQuestionTools(page);
     const heading=page.querySelector('.mcq-topic-label,.sim-tools');
    if(heading){
      heading.after(...page.querySelectorAll('.mcq-revision-status,.mcq-bad-status,.mcq-flag-toast'));
      const tools=heading.querySelector('.mcq-question-tools'),question=heading.closest('[data-bank-id]');
      if(tools&&question){
        const progress=page.querySelector('.review-session .review-progress');
        if(progress){
          progress.querySelector('.mcq-question-tools')?.remove();progress.append(tools);
        }else{
          const strip=document.createElement('div');strip.className='question-topline';
          const clock=page.querySelector('.paper-progress [data-mock-clock]');if(clock)strip.append(clock);
          const counter=question.querySelector(':scope > .question-counter');
           const meter=question.querySelector(':scope > .question-position');
           if(meter)strip.append(meter);
           if(counter)strip.append(counter);
          strip.append(tools);heading.before(strip);
        }
      }
    }
     positionActionBar(page,bar);
  }
  const CURSORS_KEY='hazzard-question-cursors-v1';
  function readCursors(){
    try{return JSON.parse(localStorage.getItem(CURSORS_KEY))||{};}catch{return {};}
  }
  function writeCursor(key,value){
    try{
      const cursors=readCursors();
      if(JSON.stringify(cursors[key])===JSON.stringify(value))return;
      HazzardStorage.setItem(CURSORS_KEY,JSON.stringify({...cursors,[key]:value}));
    }catch{}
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
        setSaved(kind,ids,button.hasAttribute('data-revision-remove')?false:!ids.every(id=>value[kind][id]?.saved),!(kind==='questions'&&button.closest('.mcq-page')?.querySelector('.mcq-options')));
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
    // An imported pack question may have up to ten options; the bank's own questions keep five letters.
    if(q.privatePack)return isHebrew?{dir:'rtl',lang:'he',letters:'אבגדהוזחטי'}:{dir:'ltr',lang:'en',letters:'ABCDEFGHIJ'};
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
    if(objects&&[...rows.keys()].some(k=>(' '+k+' ').includes(' '+citationKey(objects.textContent)+' ')))objects.remove();
    if(order)fold.append(order);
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
      link=document.createElement('a');link.className='answer-study-link';link.dataset.standaloneLink='1';
      link.dataset.readerMetadata='summary-passage';link.dir=section.dir;link.lang=section.lang;
      link.textContent=section.lang==='he'?'סיכום הפרק':'Chapter summary';fold.append(link);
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
  function answerOverview(section,q,order,accepted=q.accepted||[q.c]){
    if(!section||section.dataset.answerLayout)return;
    const body=section.querySelector(':scope > .mcq-mixed');
    if(!body)return;
    section.dataset.answerLayout='flow';
    const sources=explanationSources(body);
    const concept=[...body.children].find(p=>p.matches('p:not(.mcq-ref-bar,.answer-original-reference,.answer-key-note)'));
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
      option.dir=lang.dir;
      const letter=questionScript(q).letters[order.indexOf(index)];
      option.setAttribute('aria-label',he?'תשובה '+letter+(right?' נכונה':' שגויה'):'Option '+letter+(right?', correct':', incorrect'));
      for(const part of option.querySelectorAll('.mcq-option-reason,.mcq-option-reason>p')){part.dir=lang.dir;part.lang=lang.lang;}
      const icon=option.querySelector('.mcq-explanation-icon');
      if(icon)icon.textContent=right?'✓':'✗';
      const lead=option.querySelector('.mcq-option-lead');
      if(!lead)continue;
      lead.dir=lang.dir;
      const label=lead.querySelector(':scope > bdi');
      label.dir=lang.dir;
      if(lead.dataset.previousOptionLead){
        // The explanation can name an option differently from the paper. Retain the paper wording for old marks.
        const alias=document.createElement('span'),name=document.createElement('bdi');
        alias.className='answer-option-alias';alias.dataset.readerMetadata='option-alias';alias.dir=lang.dir;
        name.dir='auto';name.textContent=lead.dataset.previousOptionLead.slice(label.textContent.length).trim();
        alias.append(icon.cloneNode(true),' ',label.cloneNode(true),' ',name);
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
    const prose=text=>rich(text.replace(/(?<!\n)\n(?=["\u201c\u201e\u05f4']|Key note: )/gu,'\n\n'));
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
          label.dir=questionScript(q).dir;label.textContent=letter;
          name.dir=questionScript({q:actual}).dir;
          const richName=option.firstElementChild;
          if(richName?.matches('p:only-child'))name.append(...richName.childNodes);
          else name.textContent=actual||original.slice(letter.length).trim();
          lead.replaceChildren(label,' ',name);
          const direction=text=>/[\u0590-\u05ff]/u.test(text.match(/\p{L}/u)?.[0]||'')?'rtl':'ltr';
          const leadDir=direction(actual||lead.textContent);
          lead.className='mcq-option-lead';lead.dir=questionScript(q).dir;block.dir=leadDir;
          const reasoning=document.createElement('span');reasoning.className='mcq-option-rationale';
          while(lead.nextSibling)reasoning.append(lead.nextSibling);
          if(reasoning.textContent.trim()){
            reasoning.dir=direction(reasoning.textContent);
            lead.after(reasoning);
          }
          lead.prepend(icon);
          block.append(content);
        }else{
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
    return startupMetadata ||= Promise.all([loadIndex(),json('data/mcq/hazzard8e-toc.json'),json('data/mcq/topics.json').then(list=>window.HazzardPrivateBank?HazzardPrivateBank.topics(list):list),json('data/mcq/collections.json')]).catch(error=>{startupMetadata=null;throw error;});
  }
  function sourceLabel(q) {
    if (q.privatePack) return q.sourceLine || q.t;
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
  // Plain-text view of a stem or option: a private pack's envelope (marker, pack id, HTML) becomes its text only.
  function plainText(value) {
    return String((window.HazzardPrivateBank ? HazzardPrivateBank.plain(value) : value) ?? '');
  }
  function rich(value) {
    // A private pack's HTML (this device only) is rebuilt from an allow-list, never parsed as Markdown.
    if(typeof value==='string'&&window.HazzardPrivateBank&&value.startsWith(HazzardPrivateBank.MARK))return HazzardPrivateBank.html(value);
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
        // A terminal English parenthetical and its sentence punctuation read together in Hebrew.
        const following=start+matchText.length;
        if(/\([^()]*[A-Za-z][^()]*\)$/.test(matchText)){
          matchText+=text.slice(following).match(/^[ \t]*[?!.:;,…]+(?=\s*$)/u)?.[0]||'';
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
    if(q.privatePack)return rich(q.q);
    const table=q.labTable;
    const stem=text=>{
      if(!text.includes('•'))return rich(text);
      const [intro,...points]=text.split('•');
      return rich(intro)+'<ul class="mcq-stem-points" dir="'+questionScript(q).dir+'">'+points.filter(p=>p.trim()).map(p=>'<li>'+rich(p.trim())+'</li>').join('')+'</ul>';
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
  function shuffledBank(list,seed,law){
    let state=seed>>>0;
    const random=()=>{state=(state+0x6D2B79F5)>>>0;let n=state;n=Math.imul(n^(n>>>15),n|1);n^=n+Math.imul(n^(n>>>7),n|61);return ((n^(n>>>14))>>>0)/4294967296;};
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
  let initialReloadURL=performance.getEntriesByType('navigation')[0]?.type==='reload'?location.href:null;
  let mockTiming='untimed';
  function todayQuestions(items,batch,session=history.state?.todaySession){
    const byId=new Map(items.map(q=>[currentId(q.id),q]));
    const answers=currentAnswers(rawValue(KEY,validStore,()=>({version:1,answers:{}})).answers);
    const flagged=readBad().items;
    const available=q=>q&&!q.retired&&!retired(q.id)&&!flagged[currentId(q.id)]?.bad&&!excluded(q.id)&&!standoutHidden(q.id);
    const fullDue=HazzardReview.catalogDue(items),alreadyDue=new Set(fullDue.map(currentId));
    const attempted=new Set(),ownedNew=new Set(),ownedDue=new Set(),outside=new Set();
    // v559 used plain UUIDs. Match those attempts to answers saved in that day's Today session.
    const oldSession=session?.day===batch.day?session:null;
    const oldNew=new Set((oldSession?.newIds||[]).map(currentId));
    const matchesMinute=(answer,minute)=>answer?.checked&&Math.floor(answer.at/60000)===minute;
    const log=rawValue(LOG_KEY,validLog,emptyLog);
    for(const [rawId,entries] of Object.entries(log.items)){
      const id=currentId(rawId);
      for(const entry of entries){
        if(entry[5]||entry[4]!=='answer')continue;
        attempted.add(id);
        if(HazzardReview.day(entry[0]*60000)!==batch.day)continue;
        if(entry[3].startsWith('today:new:'))ownedNew.add(id);
         else if(entry[3].startsWith('today:review:')||batch.extra&&entry[3].startsWith('today:bonus:'))ownedDue.add(id);
        else if(oldSession&&!entry[3].includes(':')&&oldNew.has(id)&&matchesMinute(oldSession.answers?.[rawId]||oldSession.answers?.[id],entry[0]))ownedNew.add(id);
        else if(oldSession&&!entry[3].includes(':')&&matchesMinute(batch.answers[id],entry[0]))ownedDue.add(id);
        else outside.add(id);
      }
    }
    const answered=new Set([...outside,...ownedNew,...ownedDue]).size;
    // An extra batch has its own progress. Earlier Today answers still count on Home.
    const completedDue=batch.extra?new Set(batch.ids.map(currentId).filter(id=>ownedDue.has(id))):ownedDue;
    const dueOrder=[...new Set([...batch.ids,...completedDue,...fullDue].map(currentId))].filter(id=>available(byId.get(id)));
    const dueCount=batch.extra?batch.ids.length:HazzardReview.dailySize();
    const pendingDue=dueOrder.filter(id=>alreadyDue.has(id)&&!ownedDue.has(id)).slice(0,Math.max(0,dueCount-completedDue.size));
    const include=new Set([...completedDue,...pendingDue]);
    const dueIds=dueOrder.filter(id=>include.has(id));
    const candidates=items.filter(q=>{
      const id=currentId(q.id);
      return q.kind==='past'&&available(q)&&!alreadyDue.has(id)&&!include.has(id)&&!attempted.has(id)&&!HazzardChanged.priorAnswer(q,answers[id])?.checked;
    });
    return {byId,answers,available,candidates,quota:batch.extra?0:Math.max(0,10-ownedNew.size),ownedNew:batch.extra?new Set():ownedNew,ownedDue:completedDue,outside,answered,dueIds,pendingDue};
  }
  function todaySummary(items,session=history.state?.todaySession){
     const savedBatch=HazzardReview.todayBatch(items),batch=savedBatch.extra?{...savedBatch,ids:[],extra:false}:savedBatch;
     const daily=todayQuestions(items,batch,session);
    const left=daily.pendingDue.length+Math.min(daily.quota,daily.candidates.length);
    const mistakeIds=HazzardReview.todaysMistakes(items);
    const missedPast=mistakeIds.filter(id=>daily.byId.get(currentId(id))?.kind==='past').length;
    return {left,answered:daily.answered,outsideAnswered:daily.outside.size,mistakeIds,missedPast,missedBook:mistakeIds.length-missedPast};
  }
  function todayLeft(items,session){return todaySummary(items,session).left;}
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
  function mount({chapter,viewport,readerScroll,onShow,onNotes,onHeader,openImage,readOnlyChapter=false}){
    // The outgoing reader already saved its position. Layout and focus during a reload
    // may move the scroller before the restored question is ready.
    let keepReloadPosition=initialReloadURL===location.href&&!!readPracticePlace();
    initialReloadURL=null;
    const lifetime=new AbortController();
    const listen=(element,type,handler,options={})=>element.addEventListener(type,handler,{...options,signal:lifetime.signal});
    const bankMode=chapter==='bank',mockMode=chapter==='mock',redoMode=bankMode&&['1','optional'].includes(new URL(location.href).searchParams.get('redo')),reviewMode=!redoMode&&bankMode&&new URL(location.href).searchParams.get('review')==='1';
    const resumePlace=readPracticePlace();
     let redoIds=new Set(),changedIds=[],optionalChangedIds=[],recoveringPlace=false;
    const host=document.createElement('section');host.id='mcqViewport';host.hidden=true;host.setAttribute('aria-label',bankMode?'Questions':mockMode?'Practice exam':'Exam questions');viewport.append(host);
    if(bankMode&&!reviewMode&&!redoMode)host.classList.add('mcq-bank');
    const filtersObserver=new ResizeObserver(entries=>host.style.setProperty('--mcq-filter-height',(entries[0]?.target.getBoundingClientRect().height||0)+'px'));
    const initialSource=normalizeSource(new URL(location.href).searchParams.get('source')||'');
    let items=[],topics=[],filter=['past','practice','all','law','articles','drill'].includes(initialSource)?initialSource:'all',year=[],level=[],topic='all',sort=bankMode?'shuffled':'source',seed=bankMode?newSeed():undefined,position=0,loaded=false,busy=false,paper=null,paperPending=false,storageError='',missedOnly=bankMode&&location.hash==='#missed',building=mockMode,settings=defaultSettings();
    // Track is session-only: reload retains the existing Subspecialty default.
    let track=activeTrack;
     const params=new URL(location.href).searchParams;
     const attemptParams=new URLSearchParams(params);
     for(const name of ['q','practiceResume','askedTitle','findText'])attemptParams.delete(name);
     attemptParams.sort();
     const attemptRoute=attemptParams.toString();
     const crossed=mockMode?{
       has:(id,index)=>!!paper?.crossed?.[id]?.[index],
       toggle(id,index){
         const stored=readPaper()?.paper;
         if(!stored||stored.startedAt!==paper?.startedAt||stored.finished)throw Error('The active test changed');
         const options={...stored.crossed?.[id]};
         const marked=options[index]=!options[index];
         paper={...stored,answers:mergePaperAnswers(stored.answers,paper.answers),
           crossed:{...stored.crossed,[id]:options}};
         paperPending=true;save();
         if(paperPending)throw Error('Crossed-out option could not be saved');
         return marked;
       },
       clear(){if(paper)delete paper.crossed;}
     }:crossouts(()=>weakTopic?'weak:'+weakTopic+':'+(weakSession?.token||params.get('weakRun')||''):
       attemptRoute+(reviewMode?':'+HazzardReview.day():'')+(missedOnly?':missed':''));
     const directoryRun=bankMode&&params.has('startPractice')&&params.has('kind');
     let listTab=bankMode&&!params.has('statsFilter')&&!params.has('practiceResume')&&/^#(missed|saved|unsure|changed)$/.test(location.hash)?location.hash.slice(1):'';
    let preferredVariant=params.get('q');
     const officialReview=reviewMode&&params.get('queue')==='official';
     const todayMode=reviewMode&&params.get('today')==='1';
     const bonusMode=todayMode&&params.get('bonus')==='1';
     let todayActive=null;
    const conceptsMode=!mockMode&&!reviewMode&&!redoMode&&bankMode&&params.get('concepts')==='1';
    const conceptCardId=!mockMode&&!reviewMode&&!redoMode&&bankMode?(params.get('concept')||''):'';
    const changedList=redoMode&&!params.has('q')&&params.get('run')!=='1';
    let todayNewIds=[];
    const todayNewAnswers=new Map();
    // Shared grades determine what can still be answered. Only attempts made in this session recommend a card.
    const todayMisses=new Map();
    function reconcileTodayAnswers(getAnswer,daily=todayQuestions(items,reviewBatch)){
      const allowed=new Set(daily.candidates.map(q=>currentId(q.id)));
      const pending=todayNewIds.filter(id=>allowed.has(id)&&!daily.ownedNew.has(id)).slice(0,daily.quota);
      const seen=new Set([...daily.ownedNew,...pending]);
      if(pending.length<daily.quota){
        for(const q of daily.candidates){
          const id=currentId(q.id);if(seen.has(id))continue;
          pending.push(id);seen.add(id);if(pending.length===daily.quota)break;
        }
      }
      const ids=[...new Set([...todayNewIds,...daily.ownedNew,...pending])].filter(id=>seen.has(id)&&daily.available(daily.byId.get(id)));
      todayNewIds=ids;
      for(const id of ids){
        if(!daily.ownedNew.has(id)){todayNewAnswers.delete(id);continue;}
        const saved=getAnswer(id),local=todayNewAnswers.get(id);
        if(saved&&(!local||saved.at>=local.at))todayNewAnswers.set(id,saved);
      }
      reviewBatch.ids=daily.dueIds;
      reviewBatch.answers=Object.fromEntries(daily.dueIds.filter(id=>daily.ownedDue.has(id)).map(id=>[id,reviewBatch.answers[id]?.checked?reviewBatch.answers[id]:getAnswer(id)]).filter(([,answer])=>answer?.checked));
    }
     const inReviewBatch=q=>!!reviewBatch?.ids?.some(id=>currentId(id)===q.id);
     function rememberReviewBatch(){
       if(bonusMode){
         history.replaceState({...history.state,bonusBatch:reviewBatch},'');
       }else HazzardReview.rememberToday(reviewBatch);
     }
     function persistTodaySession(){
       if(!todayMode)return;
       const session={day:reviewBatch?.day||HazzardReview.day(),activeId:todayActive,newIds:todayNewIds,
         answers:Object.fromEntries(todayNewAnswers),misses:Object.fromEntries(todayMisses)};
       try{history.replaceState({...history.state,todaySession:session},'');}catch{}
       if(!bonusMode&&loaded)writeCursor('today',session);
    }
     let bankFiltersOpen=params.has('openFilters'),arrivalShown=false,sourceFocusRestored=false;
     listen(host,'click',event=>{
        const link=event.target.closest('.answer-sources a[href],.mcq-explanation a[href]');
       if(!link||link.origin!==location.origin||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
       const question=link.closest('[data-bank-id]');
        if(question)history.replaceState({...history.state,answerSource:{
          id:question.dataset.bankId,href:link.href,top:link.getBoundingClientRect().top-host.getBoundingClientRect().top
        }},'');
     },{capture:true});
    const freshCollection=bankMode&&(params.has('openFilters')||params.has('startPractice'))&&!params.has('practiceResume')&&!location.hash&&!history.state?.mcqView&&!history.state?.hazzardTabReturn;
    const arrivalId=bankMode&&params.get('answerHighlight');
    const directoryPick=!mockMode&&!reviewMode&&params.get('from')==='questions'&&params.has('q');
    const browsing=!mockMode&&!reviewMode&&!redoMode&&!conceptsMode&&!conceptCardId&&!params.has('q')&&!location.hash&&
      (params.has('browse')||!['session','sitting','practiceResume','openFilters','startPractice','focus','quick','statsFilter','saved','concepts','concept','today'].some(k=>params.has(k))&&
        (!bankMode||(!history.state?.mcqView?.id&&!history.state?.hazzardPracticeTab?.id&&!(history.state?.hazzardSnapshot?.mcq?.id&&!history.state?.hazzardSnapshot?.mcq?.browsing))));
    let directoryRows=null,directoryRemember;
    function directoryURL(){
      const url=new URL(location.href);
      for(const key of ['q','from','practiceResume','openFilters','startPractice','answerHighlight','focus','quick','session','sitting','statsFilter','saved','concepts','concept','today'])url.searchParams.delete(key);
      url.searchParams.set('browse','1');url.hash='';return url.search+url.hash;
    }
    let savedView=bankMode&&location.hash==='#saved',savedOnly=bankMode&&new URL(location.href).searchParams.get('saved')==='1';
     let sitting=params.get('sitting')||'',sessionIds=params.has('session')?[...new Set(params.get('session').split(',').filter(id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)))]:null;
     const askedSet=sessionIds!==null&&(params.get('asked')||(params.has('sectionPractice')?'section':null));
     const askedKey=askedSet?'asked:'+askedSet+':'+sessionIds.join(','):null;
     const askedTitle=params.get('askedTitle')?.slice(0,120);
     host.classList.toggle('asked-practice',!!askedSet);
    const retrySession=sessionIds!==null&&params.get('retry')==='1';
    const weakTopic=retrySession&&params.get('weakTopic');
    host.classList.toggle('weak-practice',!!weakTopic);
    let weakSession=null;
    function weakURL(step){
      const url=new URL(location.href);
      url.searchParams.delete('weakRestart');
      url.searchParams.set('session',weakSession.ids.join(','));
      url.searchParams.set('weakRun',weakSession.token);
      url.searchParams.set('weakStep',String(step+1));
      return url;
    }
    function updateWeakSession(update){
      try{
        weakSession=HazzardMistakeCards.updatePractice(weakTopic,weakSession.token,update);
        storageError='';
        return true;
      }catch(error){
        storageError=HazzardHealth.plain(error,'Weak spots practice could not be saved.');
        render();
        return false;
      }
    }
    let quick=params.get('focus')==='weak'?'weak':['unanswered','missed','unsure'].includes(params.get('quick'))?params.get('quick'):'all',quickIds=null;
    const scoped=()=>!!sitting||sessionIds!==null||params.has('statsFilter')||savedOnly;
     const specialScope=()=>directoryRun||scoped()||quick!=='all'||conceptsMode||!!conceptCardId;
    function rebuildQuick(){
      if(quick==='all'){quickIds=null;return;}
      const review=HazzardReview.read().items;
      quickIds=new Set(items.filter(q=>{
        const a=HazzardChanged.priorAnswer(q,answers.get(q.id)),unanswered=!a?.checked,missed=!unanswered&&!q.accepted.includes(a.selected),unsure=!!review[q.id]?.unsure;
        return quick==='weak'?unanswered||missed||unsure:quick==='unanswered'?unanswered:quick==='missed'?missed:unsure;
      }).map(q=>q.id));
    }
    function changeQuick(value){
      pinnedQuestionId=null;flushErrorRule();
      if(bankMode){missedOnly=false;missedIds=null;retryAnswers.clear();}
      quick=value;rebuildQuick();rebuildAnswered();position=0;
      const url=new URL(location.href);url.searchParams.delete('focus');url.searchParams.delete('quick');if(bankMode&&url.hash==='#missed')url.hash='';
      if(quick==='weak')url.searchParams.set('focus','weak');else if(quick!=='all')url.searchParams.set('quick',quick);
      url.searchParams.delete('q');history.replaceState(history.state,'',url);render();host.scrollTop=0;
    }
    const sourceHasPapers=()=>['all','past','law','articles'].includes(filter);
    const matchesTrack=q=>(bankMode&&!sourceHasPapers())||track==='both'||(track==='Basic'?q.kind==='past'&&q.t.endsWith('-Basic'):!q.t.endsWith('-Basic'));
    const trackChoices=[['Subspec','Subspecialty'],['Basic','Basic track'],['both','Both tracks']];
    const pendingLogs=new Map(),pendingUndos=new Map();
    const answers=new Map(),pending=new Map(),retryAnswers=new Map(),dismissed=new Set();
    let personal={version:1,flags:{},lawTopics:{ids:[],at:0}},flagsView=bankMode&&location.hash==='#flags',notice='';
    let systemPrefs={version:1,selected:false,at:0,flags:{}},collections={israeliSystem:{enabled:false,ids:[]},topicFallbacks:{}},lawIds=new Set(),articleIds=new Set(),articleSelected=true,drillSelected=readSettings().drillSelected,generatedSelected=readSettings().generatedSelected,lastAnswer=null;
    let maskSavedAnswers=!!(savedOnly&&history.state?.savedDrill?.maskSavedAnswers);const savedRetryAnswers=new Map();
    let reviewingPaper=mockMode&&!!history.state?.mcqReviewingPaper,pinnedQuestionId=null,paperConfirmTrigger=null;
    const notes=questionNotes(host,listen);
    const flushErrorRule=notes.flush;
    let displayedQuestionId=null;
    let missedIds=null,reviewBatch=null,hiddenTarget=null,skipAnswered=false,flagToast=null;
    const tick=setInterval(()=>{
      if(host.hidden||!loaded)return;
      const clock=host.querySelector('[data-mock-clock]');
      if(clock&&(timedRun()||expiredTimedPaper())){const left=timeLeft();if(left<=0)finishTimed();else{clock.textContent=HazzardPlan.clock(left)+' left';clock.classList.toggle('is-low',left<300);}}
    },1000);
    lifetime.signal.addEventListener('abort',()=>clearInterval(tick));
    function clearFlagToast(){flagToast=null;host.querySelector('.mcq-flag-toast')?.remove();}
    function showFlagToast(message,id=null){
      clearFlagToast();flagToast={message,id};HazzardTransient.arm('.mcq-flag-toast',clearFlagToast);
    }
    function nextPosition(list){
      if(bankMode&&!reviewMode&&!redoMode&&skipAnswered)return list.findIndex((q,i)=>i>position&&!stateFor(q).checked);
      return position+1<list.length?position+1:-1;
    }
    let answeredIds=new Set();
     const ordinaryShuffled=()=>bankMode&&!specialScope()&&sort==='shuffled'&&!missedOnly&&!savedOnly&&!savedView&&!flagsView&&!reviewMode&&!redoMode;
    function rebuildAnswered(){if(ordinaryShuffled())answeredIds=new Set(items.filter(q=>stateFor(q).checked).map(q=>currentId(q.id)));}
    function answeredHidden(){return ordinaryShuffled()?visible(false,true).filter(q=>answeredIds.has(currentId(q.id))).length:0;}
    let evidence={questions:{},study:{}},chapterTitles={},bookChapters=[],viewTimer,restoringView=false,restoredViewUnchanged=false;
    function viewState(){const q=visible()[position],remembered=bankMode?HazzardStorage.readProtected(VIEW_KEY,()=>null):null;return q?{version:1,id:currentId(q.id),filter,year,level:remembered?remembered.level:level,topic,sort,sortChosen:true,...(seed===undefined?{}:{seed}),missedOnly,flagsView,missedIds:missedIds?[...missedIds]:null,scroll:Math.max(0,host.scrollTop),at:Date.now()}:null;}
    function practiceScreen(){return mockMode?'mock':redoMode?'changed':reviewMode?'review':savedView?'saved':flagsView?'flags':savedOnly?'saved-practice':missedOnly?'missed':'bank';}
    function savePracticePlace(){
      if(listTab)return;
       if(browsing||changedList||keepReloadPosition||conceptsMode||conceptCardId||weakTopic)return;
      if(!loaded||!controller.active||viewport.hidden||restoringView||!(bankMode||mockMode))return;
      const screen=practiceScreen(),q=visible()[position];
       if(reviewMode||askedSet)return;
      rememberPractice(screen,{id:q?.id||null,...(redoMode?{optionalRedo:params.get('redo')==='optional'}:{}),scroll:host.scrollTop,...(screen==='bank'?{quick,skipAnswered,bankFiltersOpen,sessionTopics}:{}),...(mockMode?{building,articleSelected}:{}),...(['saved','saved-practice','flags','changed'].includes(screen)?{view:viewState()}:{}),...(missedOnly||redoMode?{missedIds:missedIds?[...missedIds]:null,redoIds:[...redoIds],retryAnswers:Object.fromEntries(retryAnswers)}:{})});
    }
    function saveView(){
       if(listTab||weakTopic)return;
      if(conceptsMode||conceptCardId)return;
      if(host.querySelector('[data-unavailable-question]'))return;
      if(browsing){directoryRemember?.();return;}
      savePracticePlace();
      if(!loaded||!controller.active||viewport.hidden||restoringView||redoMode||savedView)return;
       if(sessionIds!==null||directoryRun){
         const cur=visible()[position];
         const sessionKey=directoryRun?location.search:params.get('session');
          try{history.replaceState({...history.state,sessionView:{sessionKey,id:cur?.id||null,scroll:Math.max(0,host.scrollTop),lastAnswer,retryAnswers:retrySession?[...retryAnswers]:null}},'');}catch{}
          if(askedKey&&cur)writeCursor(askedKey,cur.id);
        return;
      }
      if(savedOnly){
        const cur=visible()[position];
        try{history.replaceState({...history.state,savedDrill:{id:cur?.id||null,scroll:Math.max(0,host.scrollTop),maskSavedAnswers}},'');}catch{}
        return;
      }
      if(specialScope())return;
       if(reviewMode){
         const id=visible()[position]?.id;
         if(todayMode){todayActive=id||null;persistTodaySession();}
         try{history.replaceState({...history.state,reviewView:{id,scroll:host.scrollTop,lastAnswer}},'');}catch{storageError='Review position could not be saved.';}
         return;
       }
      const view=viewState();if(!view)return;
      try{
        const url=new URL(location.href);if((bankMode||directoryPick)&&url.searchParams.has('q'))url.searchParams.set('q',view.id);
        history.replaceState({...history.state,mcqView:{...view,quick,skipAnswered,bankFiltersOpen,sessionTopics,missedIds:missedIds?[...missedIds]:null,retryAnswers:[...retryAnswers],lastAnswer}},'',url);
        // Restoring a legacy view must not migrate or overwrite its saved bytes.
        if(bankMode&&!flagsView&&!missedOnly&&!keepReloadPosition&&!restoredViewUnchanged&&savedContent(view)!==savedContent(HazzardStorage.readProtected(VIEW_KEY,()=>null)))HazzardStorage.setItem(VIEW_KEY,JSON.stringify(view));
      }catch{notice='Your progress could not be saved. Keep this page open.';}
    }
    function restoreView(view){
      if(reviewMode||redoMode||savedOnly)return false;
      if(!validView(view))return false;
      ({filter,topic,sort,seed,missedOnly,flagsView}=view);restoredViewUnchanged=true;if(bankMode&&view.sortChosen!==true&&sort==='source')sort='shuffled';if(sort==='shuffled'&&seed===undefined)seed=newSeed();year=choicesOf(view.year);level=choicesOf(view.level);
      if(['all','weak','unanswered','missed','unsure'].includes(view.quick))quick=view.quick;
      if(typeof view.skipAnswered==='boolean')skipAnswered=view.skipAnswered;
      if(typeof view.bankFiltersOpen==='boolean')bankFiltersOpen=view.bankFiltersOpen;
      if(Array.isArray(view.sessionTopics))sessionTopics=view.sessionTopics;
      lastAnswer=view.lastAnswer||null;
      if(Array.isArray(view.missedIds))missedIds=new Set(view.missedIds.map(currentId));
      if(Array.isArray(view.retryAnswers))for(const[id,a]of view.retryAnswers)retryAnswers.set(currentId(id),a);
      preferredVariant=currentId(view.id);
      rebuildQuick();rebuildAnswered();answeredIds.delete(preferredVariant);
      const found=visible().findIndex(q=>q.id===currentId(view.id));position=Math.max(0,found);
      return found>=0;
    }
    async function restoreScroll(view){
      // Image questions acquire their height after decode. Restoring earlier
      // clamps the saved scroll to the shorter, image-free layout.
      for(const img of host.querySelectorAll('img'))img.loading='eager';
      await Promise.all([...host.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));
      requestAnimationFrame(()=>{if(!restoringView)return;host.scrollTop=view.scroll;restoringView=false;saveView();});
    }
    function jump(id){
      preferredVariant=currentId(id);
      pinnedQuestionId=null;flushErrorRule();
       if(scoped()||directoryPick||directoryRun){
        id=currentId(id);const found=visible().findIndex(q=>q.id===id);
        if(found>=0||!savedOnly){position=found<0?0:found;render();host.scrollTop=0;saveView();return;}
      }
      const wasOrdinary=ordinaryShuffled();
      track=activeTrack=items.find(q=>q.id===currentId(id))?.t.endsWith('-Basic')?'Basic':'Subspec';
      restoredViewUnchanged=false;filter=topic='all';sessionTopics=null;year=[];level=[];sort=bankMode?'shuffled':'source';if(sort==='shuffled'&&seed===undefined)seed=newSeed();missedOnly=flagsView=savedView=savedOnly=false;missedIds=null;
      if(!wasOrdinary)rebuildAnswered();
      id=currentId(id);answeredIds.delete(id);hiddenTarget=null;if(bad(id))hiddenTarget=id;if(standoutHidden(id)){hiddenTarget=id;notice='This question is hidden from practice.';}dismissed.delete(id);position=Math.max(0,visible().findIndex(q=>q.id===id));
      const url=new URL(location.href);url.searchParams.set('q',id);url.hash='';history.replaceState({...history.state,mcqView:null},'',url);
      render();host.scrollTop=0;saveView();
      host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});
    }
    function practicePage(q){
      if(q.kind!=='practice')return null;
      const checked=q.sourceChecked||{},source=q.ref||'',locator=String(checked.locator||'');
      const parsed=window.HazzardEvidence?.parseHazzardReference?.(q.explanation||'',bookChapters);
      const named=/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(source),reviewed=/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(checked.source||'')||/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(locator)||!!parsed;
      const chapter=String(q.bookChapter||q.chapter),own=bookChapters.find(c=>c.chapter===chapter);
      const inOwn=p=>!!own&&own.start<=p&&p<=own.end;
      const citePages=parsed?.ranges?.flatMap(r=>r.start===r.end?[r.start]:[r.start,r.end])||[];
      const locPage=reviewed?Number(locator.match(/(?:(?:Hazzard\s*8e\s*[,·]?\s*)?(?:(?:Ch(?:apter)?\.?|\u05e4\u05e8\u05e7)\s*\d+\s*[,·–-]?\s*)?(?:\bpp?\.?|\u05e2\u05de[\u05f3']?)\s*|^)(\d+)\b/i)?.[1]):0;
      const refPage=named?Number(source.match(/(?:\bpp?\.?|\u05e2\u05de[\u05f3']?)\s*(\d+)\b/i)?.[1]):0;
      const printed=Number(q.bookPage)
        ||(locPage&&parsed?.pageSet?.has(locPage)&&(inOwn(locPage)||!citePages.some(inOwn))?locPage:0)
        ||citePages.find(inOwn)||citePages[0]
        ||(locPage&&(inOwn(locPage)||!refPage||!inOwn(refPage))?locPage:0)
        ||refPage;
      if(printed){
        const destination=bookChapters.find(c=>c.start<=printed&&printed<=c.end);
        if(destination)return {chapter:destination.chapter,page:printed,available:true};
      }
      return own&&(named||reviewed)?{chapter,page:own.start,available:true,chapterStart:true}:null;
    }
    function sourceHTML(source,he=false){
      if(source.startsWith('Source: '))return (he?'<bdi dir="rtl" lang="he">מקור:</bdi> ':'<bdi dir="ltr" lang="en">Source:</bdi> ')+sourceHTML(source.slice(8),he);
      const rtl=/^[^A-Za-z\u05d0-\u05ea]*[\u05d0-\u05ea]/.test(source);
      const locators=/((?:pp?\.?\s*|\u00a7{1,2}\s*)\d+[\u05d0-\u05ea]*(?:\([^()\s]{1,4}\))*(?:\s*[.,\u2013-]\s*(?=[\d(\u00a7])\u00a7{0,2}\d*[\u05d0-\u05ea]*(?:\([^()\s]{1,4}\))*)*|\b\d+(?:\.\d+)*(?:[\u2013-]\d+(?:\.\d+)*)+)/g;
      const render=(text,rtl=false)=>{
        const parts=String(text).split(locators);
        return parts.map((part,i)=>i%2?'<bdi dir="ltr" class="mcq-source-locator">'+escape(part).replace(/([\u05d0-\u05ea]+)/g,'<bdi>$1</bdi>')+'</bdi>':rtl?part.split(/(\d+(?:[.,:\/\u2013-]\d+)*(?:\+)?)/g).map((text,n)=>n%2?'<bdi dir="ltr">'+escape(text)+'</bdi>':escape(text)).join(''):'<bdi dir="auto">'+escape(part)+'</bdi>').join('');
      };
      let prefix='';
      if(!rtl){
        const tail=String(source).replace(locators,part=>' '.repeat(part.length)).search(/[\u05d0-\u05ea]/);
        if(tail<0)return render(source);
        prefix=render(source.slice(0,tail));source=source.slice(tail);
      }
      const runs=String(source).split(/([A-Za-z](?:[A-Za-z]|\d[\u05d0-\u05ea]*(?:\([^()\s]{1,4}\))*|[ \t.,:;()+\/\u00a7\u2013-])*)/g);
      return prefix+'<bdi dir="rtl"'+(he&&!prefix?'':' style="display:block;text-align:right"')+'>'+runs.map((part,i)=>i%2?'<bdi dir="ltr">'+render(part.trimEnd())+'</bdi>'+escape(part.slice(part.trimEnd().length)):render(part,true)).join('')+'</bdi>';
    }
    // The source row and its notes. sourceLine() turns the row, or the explanation's own Reference line, into the one line of links.
    function citationHTML(q){
      const ref=evidence.questions[q.id];
      const source=sourceTitle(ref?.reference||q.ref).replace(/\s*·\s*(§?)/g,(_,section)=>section?' · '+section:' ').replace(/\bp\. (?=\d+[-–,])/g,'pp. ');
      let html='<div class="mcq-citations"><p class="meta mcq-source-row" dir="'+(/^[^A-Za-zא-ת]*[א-ת]/.test(source)?'rtl':'ltr')+'"><span class="mcq-source-text" dir="auto">'+sourceHTML(source||sourceLabel(q),questionScript({q:q.explanation}).lang==='he')+'</span></p>';
      const note=ref?.referenceNote||q.referenceNote;

      const assigned=ref?.chapters.length?ref.chapters:[String(q.chapter)];
      if(q.requiredReadingNote&&!String(note||'').toLowerCase().includes(q.requiredReadingNote.toLowerCase()))html+='<p class="mcq-source-note" role="note">'+escape(q.requiredReadingNote)+'</p>';
      if(!q.privatePack&&!q.requiredCard&&!/not on the 2026 required list/i.test(q.requiredReadingNote||'')&&(assigned.some(c=>['2','3','4','5','6','34','62'].includes(c))))html+='<p class="mcq-source-note" role="note">chapter not on the 2026 required list</p>';
      if(ref){
        const chapterLinked=['title-8e','topic-8e','chapter-only'].includes(ref.status);
        if(q.sourceType==='Hazzard'&&ref.status!=='resolved'&&!chapterLinked)html+='<p class="meta">'+(ref.edition===7?'7e source: not mapped into this 8e reader':'8e page not mapped')+'</p>';
        for(const p of ref.pages)if(!p.available)html+='<p class="meta mcq-page-unavailable">Page '+p.page+' · chapter '+escape(p.chapter||'?')+' unavailable in reader</p>';
        const objects=[...ref.tables.map(t=>'Table '+t),...(ref.figures||[]).map(f=>'Figure '+f)];
        if(objects.length)html+='<p class="meta mcq-source-objects">'+escape(objects.join(', '))+'</p>';
      }

      return html+'</div>';
    }
    function withExamBack(href){
      if(!href)return '';
      const u=new URL(href,location.href);
      if(!u.searchParams.has('examBack'))u.searchParams.set('examBack','1');
      return u.pathname+u.search+u.hash;
    }
    function resolveReadingTargets(q){
      if(!q)return null;
      const ref=evidence.questions[q.id],practice=practicePage(q);
      const resolved=HazzardEvidence.resolveReferenceTarget(q,ref,bookChapters,practice);
      let {readHref,refLinkHref,readChapter,readPage,readAnchor,readLabel,isBookPage,isChapterOnly,hasRelatedTeaching,parsed,extraReadLinks}=resolved;
      const assigned=ref?.chapters?.length?ref.chapters.map(String):(q.chapter!=null?[String(q.chapter)]:[]);
      const isArticleItem=q.chapter==='articles'||/^ima-harrison-/.test(String(q.chapter||''))||(articleIds.has(q.id)&&!(ref?.chapters?.length)&&!(q.kind==='practice'&&/^\d+$/.test(String(q.chapter??''))));
      const parsedChapters=(parsed?.ranges||[]).map(r=>r.chapter).filter(Boolean);
      const rawCandidates=q.requiredCard?[]:[readChapter,q.chapter,...assigned,...parsedChapters].filter(c=>/^\d+$/.test(String(c))&&evidence.study[c]);
      const studyCandidates=[...new Set(rawCandidates)];
      let studyHref='',studyLabel='Chapter summary';
      const spMap=evidence.studyPassages||{};
      const citedPages=new Set([...(readPage?[readPage]:[]),...(parsed?.pageSet?[...parsed.pageSet]:[])]);
      const citedObjs=new Set((parsed?.objects||[]).map(o=>o.key));
      const matchesStudy=c=>{
        const sp=spMap[c];
        if(!sp)return false;
        if(sp.q?.has(q.id)||sp.q?.has(currentId(q.id)))return true;
        for(const p of citedPages)if(sp.p?.has(p))return true;
        for(const o of citedObjs)if(sp.o?.has(o))return true;
        return false;
      };
      const matchedCh=studyCandidates.find(matchesStudy);
      const chosenStudyCh=matchedCh||studyCandidates[0];
      if(chosenStudyCh){
        if(matchedCh){
          const sp=spMap[chosenStudyCh];
          const matchPage=(readPage&&sp?.p?.has(readPage)?readPage:[...citedPages].find(p=>sp?.p?.has(p)))||readPage||0;
          studyLabel='Summary passage';
          studyHref='?chapter='+encodeURIComponent(chosenStudyCh+'s')+'&examBack=1&studyQ='+encodeURIComponent(currentId(q.id))+(matchPage?'&studyP='+matchPage:'')+'#study-target';
        }else{
          studyLabel='Chapter summary';
          studyHref='?chapter='+encodeURIComponent(chosenStudyCh+'s')+'&examBack=1&studyQ='+encodeURIComponent(currentId(q.id))+(readPage?'&studyP='+readPage:'')+'#study-target';
        }
      }
      if(!readHref&&(q.chapter==='law'||lawIds.has(q.id))){
        readHref='?chapter=law&examBack=1';refLinkHref=readHref;readLabel='Open law text';
        if(!studyHref){studyHref='?chapter=laws&examBack=1';studyLabel='Chapter summary';}
      }
      if(!studyHref&&isArticleItem){studyHref='?chapter=articles&examBack=1';studyLabel='Chapter summary';}
      return {readHref,refLinkHref,readChapter,readPage,readAnchor,readLabel,isBookPage,isChapterOnly,hasRelatedTeaching,extraReadLinks,studyHref,studyLabel};
    }
    const PAGE_LIST=/(?:\bpp?\.?\s*|\bpages?\s+|עמ[׳']?\s*|עמוד(?:ים)?\s+)(\d{1,4}(?:\s*[–-]\s*\d{1,4})?(?:\s*,\s*\d{1,4}(?:\s*[–-]\s*\d{1,4})?)*)/giu;
    // One line of source and reading links: the explanation's own Reference paragraph, or the source row when it has none.
    // Each cited page is a link; whatever the text does not name follows as a labelled link, then Summary and the sitting.
    function sourceLine(content,targets){
      const section=content.querySelector('.mcq-explanation'),citations=content.querySelector('.mcq-citations'),row=citations?.querySelector('.mcq-source-row');
      const refPara=[...(section?.querySelectorAll('.mcq-mixed p')||[])].find(p=>/^(?:Reference|אסמכתא)\s*·\s*/u.test(p.textContent.trim()));
      const line=section?.querySelector('.answer-reference')||refPara||row;
      if(!line||!targets)return;
      line.classList.add('mcq-ref-bar');
      line.querySelector('[data-reader-metadata="ref-links"]')?.remove();
      if(refPara&&row){row.hidden=true;citations.querySelector('.mcq-source-objects')?.remove();}
      const same=href=>new URL(href,location.href).href;
      const shown=new Set([...(citations?.querySelectorAll('a[href]')||[])].filter(a=>!a.closest('[hidden]')).map(a=>a.href));
      const whole=line.querySelector('a.mcq-ref-link');
      if(whole&&targets.refLinkHref)whole.href=targets.refLinkHref;
      for(const a of line.querySelectorAll('a.mcq-ref-link,a.mcq-ref-page'))shown.add(a.href);
      const pages=[...(targets.readPage&&targets.readHref?[{page:targets.readPage,href:targets.readHref}]:[]),...(targets.extraReadLinks||[]).filter(l=>l.page)].filter(l=>!shown.has(same(l.href)));
      if(pages.length&&!whole){
        const text=line.querySelector('.mcq-source-text')||line,walker=proseWalker(text),nodes=[];
        while(walker.nextNode())if(!walker.currentNode.parentElement.closest('a'))nodes.push(walker.currentNode);
        for(const node of nodes){
          const spots=[];
          for(const list of node.data.matchAll(PAGE_LIST)){
            const from=list.index+list[0].length-list[1].length;
            for(const item of list[1].matchAll(/(\d{1,4})(?:\s*[–-]\s*(\d{1,4}))?/g)){
              let first=Number(item[1]),last=item[2]?Number(item[2]):first;
              if(last<first)last=Number(item[1].slice(0,item[1].length-item[2].length)+item[2]); // 1232-3 is 1232 to 1233
              const hit=pages.find(l=>!shown.has(same(l.href))&&first<=l.page&&l.page<=last);
              if(hit){shown.add(same(hit.href));spots.push([from+item.index,item[0].length,hit.href]);}
            }
          }
          for(const [at,length,href] of spots.reverse()){
            const range=document.createRange(),link=document.createElement('a');
            range.setStart(node,at);range.setEnd(node,at+length);
            link.className='mcq-ref-page';link.href=href;link.setAttribute('data-standalone-link','');
            range.surroundContents(link);
          }
        }
      }
      if(refPara&&targets.refLinkHref&&!/[?&]chapter=laws?(?:[&#]|$)/.test(targets.refLinkHref)&&!whole&&!line.querySelector('a.mcq-ref-page')){
        const link=HazzardEvidence.linkifyReferenceParagraph(line,targets.refLinkHref);
        if(link)shown.add(link.href);
      }
      const extra=document.createElement('span');
      const he=section?.lang==='he';
      extra.className='mcq-ref-links';extra.dataset.readerMetadata='ref-links';extra.dir=he?'rtl':'ltr';extra.lang=he?'he':'en';
      const add=(href,label,name)=>{
        if(!href||shown.has(same(href)))return;
        shown.add(same(href));
        const link=document.createElement('a');
        link.href=href;link.textContent=label;link.setAttribute('data-standalone-link','');if(name)link.className=name;
        extra.append(' · ',link);
      };
      const short=label=>sourceLinkLabel(label,he);
      add(targets.readHref,short(targets.readLabel));
      for(const l of targets.extraReadLinks||[])add(l.href,short(l.label));
      if(extra.childNodes.length)line.append(extra);
      keepObjectNumbers(line);
    }
    // A chapter-table or figure number in the source line ("Tables 60-2 and 60-4") never breaks at its hyphen; the text is unchanged.
    const OBJECT_LIST=/(?:\b(?:Tables?|Figures?|Fig\.|Box(?:es)?)|טבל(?:ה|אות)|איור(?:ים)?)\s+(\d{1,3}-\d{1,3}[a-z]?(?:(?:\s*,\s*|\s+(?:and|to)\s+|\s*[–—]\s*|\s*(?:ו|עד)[־-]?\s*)\d{1,3}-\d{1,3}[a-z]?)*)/giu;
    function keepObjectNumbers(line){
      const walker=proseWalker(line),nodes=[];
      while(walker.nextNode())nodes.push(walker.currentNode);
      for(const node of nodes){
        const spots=[];
        for(const list of node.data.matchAll(OBJECT_LIST)){
          const from=list.index+list[0].length-list[1].length;
          for(const n of list[1].matchAll(/\d{1,3}-\d{1,3}/g))spots.push([from+n.index,n[0].length]);
        }
        for(const [at,length] of spots.reverse()){
          const range=document.createRange(),span=document.createElement('span');
          range.setStart(node,at);range.setEnd(node,at+length);
          span.style.whiteSpace='nowrap';
          range.surroundContents(span);
        }
      }
    }
     function enhanceCardReadingLinks(content,q){
      if(!content.querySelector('.mcq-explanation'))return;
      const cardLink=content.querySelector('.mcq-citations .mcq-source-text a[data-law-source], .mcq-citations .law-question-links a');
      const harrisonLink=content.querySelector('.mcq-citations .mcq-harrison-study a');
      if(!cardLink&&!harrisonLink)return;
      const currentTargets=resolveReadingTargets(q)||{};
      const cardReadHref=cardLink?withExamBack(cardLink.getAttribute('href')):'';
      const cardStudyHref=harrisonLink?withExamBack(harrisonLink.getAttribute('href')):/[?&]chapter=(?:laws|articles)\b[^#]*#law-card-/.test(cardLink?.getAttribute('href')||'')?withExamBack(cardLink.getAttribute('href')):'';
      const upgraded={...currentTargets};
      if(cardReadHref&&!currentTargets.readHref){
        upgraded.readHref=cardReadHref;
        upgraded.readLabel=cardLink.dataset.lawSource?'Open cited source':(cardLink.textContent.trim()||'Open cited source');
      }
      if(cardStudyHref&&(!currentTargets.studyHref||q.law&&currentTargets.studyLabel!=='Summary passage'||currentTargets.studyHref==='?chapter=articles&examBack=1'||currentTargets.studyHref==='?chapter=laws&examBack=1')){
        upgraded.studyHref=cardStudyHref;
      }
      if(!upgraded.readHref&&cardStudyHref){
        upgraded.readHref=cardStudyHref;
        upgraded.readLabel='Chapter summary';
      }
      if((cardReadHref||cardStudyHref)&&(!currentTargets.refLinkHref||currentTargets.refLinkHref==='?chapter=law&examBack=1'||currentTargets.isChapterOnly)){
        upgraded.refLinkHref=cardReadHref||cardStudyHref;
      }
      sourceLine(content,upgraded);
       summaryPassage(content.querySelector('.mcq-explanation'),upgraded.studyHref);
     }
     function restoreSourceLink(content,q){
       const source=history.state?.answerSource;
       if(source?.id!==q.id)return;
       const link=[...content.querySelectorAll('.answer-sources a[href],.mcq-explanation a[href]')].find(a=>a.href===source.href);
       if(!link)return;
       for(let fold=link.closest('details');fold;fold=fold.parentElement?.closest('details'))fold.open=true;
       if(!sourceFocusRestored){
         sourceFocusRestored=true;
         requestAnimationFrame(()=>requestAnimationFrame(()=>{
           if(!link.isConnected||host.hidden||history.state?.answerSource?.href!==source.href)return;
           if(Number.isFinite(source.top))host.scrollTop+=link.getBoundingClientRect().top-host.getBoundingClientRect().top-source.top;
           link.focus({preventScroll:true});
         }));
       }
     }
    function syncCompanionMetadata(q){
      const targets=(q&&!timedRun())?resolveReadingTargets(q):null;
      const ref=q&&evidence.questions[q.id];
      const passage=targets&&[...(ref?.pages||[]),...(ref?.supportPages||[])].find(p=>p.page===targets.readPage&&(p.rangeText||p.passage||p.imageFile));
      // A scanned table or figure is reached through Sources. Nearby prose may describe a different object.
      const objectOnly=(!passage?.rangeText&&passage?.imageFile)||/^book-(?:table|figure)-/i.test(targets?.readAnchor||'');
      if(targets&&(targets.isBookPage||targets.hasRelatedTeaching)&&targets.readChapter&&!objectOnly){
        host.dataset.currentReadHref='?chapter='+encodeURIComponent(targets.readChapter)+'#'+encodeURIComponent(targets.readPage?'p'+targets.readPage:targets.readAnchor);
        host.dataset.currentChapter=targets.readChapter;
        host.dataset.passageQuery=passage?.rangeText||passage?.passage||[q.q,q.o?.[q.c],(q.explanation||'').split('\n\n')[0]].filter(Boolean).join(' ');
        if(targets.readPage)host.dataset.currentPage=String(targets.readPage);else delete host.dataset.currentPage;
        if(targets.readAnchor)host.dataset.currentAnchor=targets.readAnchor;else delete host.dataset.currentAnchor;
      }else{
        delete host.dataset.currentReadHref;
        delete host.dataset.currentChapter;
        delete host.dataset.passageQuery;
        delete host.dataset.currentPage;
        delete host.dataset.currentAnchor;
      }
      document.dispatchEvent(new CustomEvent('hazzard-question-change'));
    }
    function revealExplanationOnAnswer(){
      const questionId=host.querySelector('[data-bank-id]')?.dataset.bankId;
      requestAnimationFrame(()=>{
        if(lifetime.signal.aborted||host.hidden||!host.isConnected)return;
        if(host.querySelector('[data-bank-id]')?.dataset.bankId!==questionId)return;
        const explanation=host.querySelector('.mcq-explanation');
        if(!explanation)return;
        const zoom=parseFloat(getComputedStyle(document.documentElement).zoom)||1;
        const hostRect=host.getBoundingClientRect();
        let visibleTop=hostRect.top;
        const headerEl=document.getElementById('chapterHeader');
        if(headerEl){
          const hr=headerEl.getBoundingClientRect();
          if(hr.height>0&&hr.bottom>visibleTop&&hr.top<hostRect.bottom)visibleTop=Math.max(visibleTop,hr.bottom);
        }
        const stickyNav=host.querySelector('.mcq-page > nav.mcq-filters');
        if(stickyNav&&getComputedStyle(stickyNav).position==='sticky'){
          const sr=stickyNav.getBoundingClientRect();
          if(sr.height>0&&sr.bottom>visibleTop&&sr.top<=visibleTop+2)visibleTop=Math.max(visibleTop,sr.bottom);
        }
        let visibleBottom=hostRect.bottom;
        const vv=window.visualViewport;
        if(vv)visibleBottom=Math.min(visibleBottom,vv.offsetTop+vv.height);
        const tabs=document.getElementById('appTabs');
        if(tabs&&!tabs.hidden&&getComputedStyle(tabs).display!=='none'){
          const tr=tabs.getBoundingClientRect();
          if(tr.height>0&&tr.top<visibleBottom&&tr.bottom>visibleTop)visibleBottom=Math.min(visibleBottom,tr.top);
        }
        const dock=host.querySelector('.mcq-docked-actions');
        if(dock){
          const pos=getComputedStyle(dock).position;
          if(pos==='fixed'||pos==='sticky'){
            const dr=dock.getBoundingClientRect();
            if(dr.height>0&&dr.top<visibleBottom)visibleBottom=Math.min(visibleBottom,dr.top);
          }
        }
        const firstContent=explanation.querySelector('.mcq-mixed > p, .mcq-mixed > h1, .mcq-mixed > h2, .mcq-mixed > h3, .mcq-mixed > ul, .mcq-mixed > ol, .mcq-mixed > div')||explanation;
        const neededBottom=firstContent.getBoundingClientRect().top+44*zoom;
        if(neededBottom<=visibleBottom)return;
        const neededDelta=neededBottom-visibleBottom;
        const chosen=host.querySelector('.mcq-options .mcq-option.selected')||host.querySelector('.mcq-options .mcq-option');
        const maxDelta=chosen?Math.max(0,chosen.getBoundingClientRect().top-(visibleTop+8*zoom)):neededDelta;
        const delta=Math.min(neededDelta,maxDelta)/zoom;
        if(delta>1){host.scrollTop+=delta;saveView();}
      });
    }
    function sync(){
      if(lifetime.signal.aborted)return;
      if(recoveringPlace&&!HazzardStorage.blocked(PLACE_KEY)&&readPracticePlace()){controller.active=false;HazzardRouter.go(practiceURL(),{replace:true});return;}
      const singleQuestionMode=loaded&&!browsing&&!flagsView&&!savedView&&!(mockMode&&(building||(paper?.finished&&!reviewingPaper)));
      const activeId=singleQuestionMode?(host.querySelector('[data-bank-id]')?.dataset.bankId||pinnedQuestionId):null;
      const focusedInput=activeId?host.querySelector('[data-error-rule]:focus'):null;
      const focusedSnap=focusedInput?{value:focusedInput.value,start:focusedInput.selectionStart,end:focusedInput.selectionEnd}:null;
      const prevScroll=host.scrollTop;
      if(loaded)flushErrorRule();
      if(reviewMode&&items.length){try{reviewBatch=HazzardReview.todayBatch(items,officialReview);}catch{storageError='Review queue could not be read.';}}
      let flagsError='';try{personal=readFlags();systemPrefs=readSystem();}catch{flagsError='Personal topic flags or source choices could not be read. Existing data has not been overwritten.';}
      try{const saved=mockMode?readPaper():readStore();if(mockMode){if(saved&&!paperPending){const wasLoaded=loaded&&!!paper;paper=saved.paper;settings=saved.settings;if(paper&&!wasLoaded)position=paper.position;}else if(paper&&!loaded)position=paper.position;if(settings.timing||timedRun())mockTiming=settings.timing==='timed'||!settings.timing&&timedRun()?'timed':'untimed';}else{answers.clear();for(const [id,a]of Object.entries(saved.answers))answers.set(id,a)}storageError='';}
      catch{storageError='Saved answers could not be read. Existing data has not been overwritten.';}
      for(const [id,a]of pending)if(!answers.has(id)||a.at>=answers.get(id).at)answers.set(id,a);
       if(todayMode&&reviewBatch&&loaded){
         reconcileTodayAnswers(id=>answers.get(id));
       }
      if(reviewMode&&reviewBatch)position=reviewDisplayPosition();
      missedIds=null;
      if(loaded){
        rebuildQuick();
        rebuildAnswered();
        if(activeId&&!mockMode&&!reviewMode){
          answeredIds.delete(currentId(activeId));
          if(quickIds&&items.some(q=>q.id===currentId(activeId)))quickIds.add(currentId(activeId));
          const nextList=visible();
          const idx=nextList.findIndex(q=>q.id===currentId(activeId));
          if(idx>=0)position=idx;
        }
      }
      if(flagsError)storageError=flagsError;
      if(loaded){
        render();
        if(activeId&&host.querySelector('[data-bank-id]')?.dataset.bankId===activeId){
          host.scrollTop=prevScroll;
          if(focusedSnap){
            const nextInput=host.querySelector('[data-error-rule]');
            if(nextInput){
              if(nextInput.value!==focusedSnap.value){nextInput.value=focusedSnap.value;notes.dirty=nextInput;}
              nextInput.focus({preventScroll:true});
              try{if(focusedSnap.start!=null)nextInput.setSelectionRange(focusedSnap.start,focusedSnap.end);}catch{}
            }
          }
        }
      }
    }
    function save(){
      try{
        if(pending.size){const saved=mergeStore(readStore(false),{version:1,answers:Object.fromEntries(pending)});HazzardStorage.setItem(KEY,JSON.stringify(saved));for(const [id,a] of pending){if(!persistedAnswer(id,a))throw Error('Answer not persisted');answers.set(id,saved.answers[id]);const action=pendingLogs.get(id);if(action){appendLog(action);pendingLogs.delete(id);}const undo=pendingUndos.get(id);if(undo){removeLog(undo);pendingUndos.delete(id);}pending.delete(id);}}
        if(mockMode){
          if(paper&&!building)paper.position=position;
          const stored=HazzardStorage.readProtected(PAPER_KEY,()=>null);
          if(paper&&stored?.paper&&stored.paper.ids.length===paper.ids.length&&stored.paper.ids.every((id,i)=>id===paper.ids[i])&&!paperPending){
            paper=stored.paper.finished?stored.paper:{...paper,answers:mergePaperAnswers(stored.paper.answers,paper.answers)};
          }
          const value={version:1,settings,paper};
          if(savedContent(value)!==savedContent(stored)){
            if(paper&&!(stored?.paper?.finished&&paper.finished))paper.at=Date.now();
            HazzardStorage.setItem(PAPER_KEY,JSON.stringify({...value,at:Date.now()}));
          }
          paperPending=false;
        }
        storageError='';
      }catch(error){HazzardHealth.error('answer save',error);storageError=HazzardHealth.isQuota(error)?'Your answer was not saved: phone storage is full. Free space, keep this page open and choose Save again.':'Your answer was not saved. Keep this page open and choose Save again.';if(mockMode)paperPending=true;}
    }
    function tabView(){
      if(browsing){directoryRemember?.();return {browsing:true,directory:history.state?.hazzardDirectory||null};}
      return {id:visible()[position]?.id,position,track,quick,filter,year,level,topic,sessionTopics,sort,seed,
        skipAnswered,bankFiltersOpen,missedOnly,flagsView,savedView,savedOnly,maskSavedAnswers,building,reviewingPaper,articleSelected};
    }
    function restoreTabView(v){
      if(!v||v.browsing)return;
      track=activeTrack=v.track;quick=v.quick;filter=v.filter;year=v.year;level=v.level;
      topic=v.topic;sessionTopics=v.sessionTopics||null;sort=v.sort;seed=v.seed;skipAnswered=v.skipAnswered;
      if(typeof v.bankFiltersOpen==='boolean')bankFiltersOpen=v.bankFiltersOpen;
      missedOnly=v.missedOnly;flagsView=v.flagsView;savedView=v.savedView;savedOnly=v.savedOnly;
      maskSavedAnswers=!!v.maskSavedAnswers;building=v.building;reviewingPaper=!!v.reviewingPaper;articleSelected=v.articleSelected;
      rebuildQuick();rebuildAnswered();
      if(v.id)answeredIds.delete(currentId(v.id));
      const list=visible(),index=v.id?list.findIndex(row=>row.id===currentId(v.id)):-1;
      position=index>=0?index:Math.max(0,Math.min(v.position||0,list.length));
    }
    const controller={active:false,tabView,restoreTabView,dispose(){flushErrorRule();this.active=false;lifetime.abort();search.dispose();filtersObserver.disconnect();window.HazzardAnswerHighlights?.attach(null);host.remove();document.dispatchEvent(new CustomEvent('hazzard-question-change'));},search(){flushErrorRule();saveView();if(mockMode)history.replaceState({...history.state,mcqMockView:{building,articleSelected}},'');search.open();},get hasUnsaved(){return pending.size>0||paperPending},unsavedData(){const out={};if(pending.size)out.answers=Object.fromEntries([...pending].map(([id,a])=>[id,{...a}]));if(paperPending&&paper)out.paper=JSON.parse(JSON.stringify({settings,paper}));return Object.keys(out).length?out:null;},flushErrorRule:()=>!notes.dirty||flushErrorRule(),sync,save,remember:()=>{flushErrorRule();saveView();},
      show(source){const norm=normalizeSource(source||'');if(['past','practice','all','law','articles','drill'].includes(norm)){filter=norm;position=0;history.replaceState({...history.state,mcqView:null},'');}if(!bankMode&&!mockMode)history.replaceState({...history.state,hazzardStudyMode:"questions"},'');controller.active=true;host.hidden=false;readerScroll.style.visibility='hidden';readerScroll.inert=true;onShow();if(!loaded)return load();else{const place=savedView?readPracticePlace():null;if(place?.screen==='saved')restoringView=true;rebuildAnswered();render();if(restoringView&&place)restoreScroll(place);}},
      notes(){if(bankMode||mockMode)return;flushErrorRule();history.replaceState({...history.state,hazzardStudyMode:"notes"},'');saveView();lastAnswer=null;controller.active=false;displayedQuestionId=null;host.hidden=true;window.HazzardAnswerHighlights?.attach(null);readerScroll.style.visibility='';readerScroll.inert=false;onNotes();document.dispatchEvent(new CustomEvent('hazzard-question-change'));}
    };
    const search=HazzardQuestionSearch.mount({host,
      getItems:async (all,chapterQuery)=>{
        if(!loaded)throw Error('Questions are still loading. Try again.');
        let pool=items;
        if(!all){
          if(mockMode)pool=builderPool(true,true);
          else if(flagsView){
            const flagged=new Set([...activeFlags().map(([id])=>id),...generatedFlags().map(f=>f.id),...Object.entries(badItems()).filter(([,r])=>r.bad).map(([id])=>id)]);
            pool=items.filter(q=>flagged.has(q.id));
          }else if(savedView){const saved=readSaved().questions;pool=items.filter(q=>saved[q.id]?.saved);}
          else pool=visible(!reviewMode,true);
        }
        // Scoped searches use only the questions present in this queue.
        if(chapterQuery){const members=await HazzardPracticeDirectory.chapterIds(chapterQuery);pool=pool.filter(q=>String(q.chapter)===chapterQuery||members.has(q.id));}
        const activePool=pool.filter(q=>!q.retired);
        const textMap=activePool.some(q=>!HazzardQuestionData.ready(q))?await HazzardQuestionData.loadSearchText():null;
        const saved=readSaved().questions;
        return activePool.map(q=>{
          const entry=textMap?.get(q.id);
          const stem=(q.q&&plainText(q.q))||entry?.stem||'';
          const opts=HazzardQuestionData.ready(q)?q.o:(entry?.options||[]);
          const expl=HazzardQuestionData.ready(q)?(q.explanation||''):(entry?.extra||'');
          return {id:q.id,kind:q.kind,t:q.t,examNumber:q.examNumber,accepted:q.accepted,stem,
            answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved[q.id]?.saved,
            note:excluded(q.id)?EXCLUDED_NOTE:standoutHidden(q.id)?'Hidden from practice':'',text:[q.id,sourceLabel(q),q.t,q.chapter?'Chapter '+q.chapter:'',stem,...opts,expl].join(' ')};
        });
      },
      openQuestion:(id,leave,query)=>{flushErrorRule();saveView();HazzardRouter.go('?chapter=bank&q='+encodeURIComponent(id)+(query?'&findText='+encodeURIComponent(query):''));}
    });
    const empty=()=>({selected:null,checked:false});
    const flagged=(q,scope)=>(['source:law','source:system'].includes(scope)&&!!systemPrefs.flags[q.id]?.hidden)||!!(personal.flags[q.id]?.hidden&&personal.flags[q.id].scopes.includes(scope));
    const topicsHidden=q=>membership(q).every(t=>flagged(q,'topic:'+t));
    const lawSelected=()=>settings.sources.includes('law')||systemPrefs.selected;
    function activeFlags(){const entries=new Map(Object.entries(personal.flags).filter(([,f])=>f.hidden).map(([id,f])=>[id,{...f,scopes:[...f.scopes]}]));for(const[id,f]of Object.entries(systemPrefs.flags))if(f.hidden){const item=entries.get(id)||{hidden:true,at:f.at,scopes:[]};item.scopes.push('source:system');item.at=Math.max(item.at,f.at);entries.set(id,item)}return [...entries].filter(([id])=>!retired(id));}
    const flagCount=()=>{try{return activeFlags().length+generatedFlags().filter(f=>!retired(f.id)).length+Object.entries(readBad().items).filter(([id,r])=>r.bad&&!retired(id)).length;}catch{return '?';}};
     const sourceChoices=()=>[['past','Past exams'],['practice','Book questions'],['drill','Book exercises'],['law','Israeli law'],...(collections.suppliedArticles?.enabled?[['articles','Supplied articles']]:[])];
    const topicChoices=()=>topics.map((name,i)=>[String(i),name]).filter(([id])=>filter!=='law'||topicChoicesOf(topic).includes(id)||items.some(q=>lawIds.has(q.id)&&membership(q).includes(Number(id)))).sort((a,b)=>a[1].localeCompare(b[1],'en',{sensitivity:'base'}));
     const scopeLabel=scope=>scope.startsWith('topic:')?(topics[Number(scope.slice(6))]||scope):({'source:law':'Israeli law','source:articles':'Required articles','source:past':'Shlav A past exams','source:practice':'Practice','source:system':'Israeli law','chapter:law':'Israeli law','chapter:articles':'Required articles','mock':'Practice exams'}[scope]||scope.replace('chapter:','Chapter '));
    function writeFlag(q,undo=false){
      try{
        const saved=readFlags(),system=readSystem();let systemChanged=false;
        if(undo){if(saved.flags[q.id])saved.flags[q.id]={...saved.flags[q.id],hidden:false,at:Date.now()};if(system.flags[q.id]){system.flags[q.id]={hidden:false,at:Date.now()};systemChanged=true;}}
        else{
          const scopes=new Set(saved.flags[q.id]?.hidden?saved.flags[q.id].scopes:[]);const selectedTopic=mockMode?settings.topic:topicChoicesOf(topic).find(t=>membership(q).includes(Number(t)))||'all';
          scopes.add('topic:'+(selectedTopic!=='all'&&selectedTopic!=null&&membership(q).includes(Number(selectedTopic))?selectedTopic:membership(q)[0]));
          if(bankMode&&!topicChoicesOf(topic).length&&filter!=='all'&&filter!=='system'&&filter!=='articles')scopes.add('source:'+(filter==='drill'?'practice':filter));
          if(!bankMode&&!mockMode)scopes.add('chapter:'+chapter);
          if(chapter==='law'||lawIds.has(q.id)&&(filter==='law'||mockMode&&lawSelected()))scopes.add('source:law');
          if(mockMode){scopes.add('mock');if(settings.sources.includes(q.kind))scopes.add('source:'+q.kind);}
          saved.flags[q.id]={scopes:[...scopes],hidden:true,at:Date.now()};
        }
        HazzardStorage.setItem(FLAGS_KEY,JSON.stringify(saved));if(systemChanged)HazzardStorage.setItem(SYSTEM_KEY,JSON.stringify(system));personal=saved;systemPrefs=system;storageError='';
        if(undo){dismissed.delete(q.id);showFlagToast('Question restored to its filters.');}else{if(!bankMode||!topicChoicesOf(topic).length)dismissed.add(q.id);showFlagToast('Hidden from '+saved.flags[q.id].scopes.map(scopeLabel).join(' · ')+'. Undo in Questions I reported.',q.id);}
        return true;
      }catch{storageError='The topic flag could not be saved. This question has not been hidden.';return false;}
    }
    function changeAnswerFlag(id,at=null){
      try{
        const entries=generatedFlags();
        if(at===null)entries.push({id,at:Date.now()});
        else{const index=entries.findIndex(f=>f.id===id&&f.at===at);if(index<0)return;entries.splice(index,1);}
         HazzardStorage.setItem(GENERATED_FLAGS_KEY,JSON.stringify(entries));storageError='';
      }catch{storageError='Answer flag could not be saved; existing flags kept.';}
      render();
    }

    function answerFlagsList(byId){
      try{
        const entries=generatedFlags().filter(f=>!byId.get(f.id)?.retired).sort((a,b)=>b.at-a.at);
        const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
        if(!entries.length)return '';
        return '<h2>Answer looks wrong ('+entries.length+')</h2>'+(entries.length?entries.map(f=>{
          const q=byId.get(f.id),stem=Array.from(q?plainText(q.q):'Question no longer in the current bank');
          const chapter=q?membership(q).map(t=>topics[t]||'').join(' · ')+(q.chapter?' · Chapter '+q.chapter:''):'';
          return '<section class="mcq-flag-row mcq-answer-flag-row"><a href="?chapter=bank&q='+encodeURIComponent(f.id)+'"><span class="mcq-mixed" dir="auto">'+escape(stem.slice(0,90).join(''))+(stem.length>90?'…':'')+'</span><span class="meta" dir="auto">'+escape(chapter)+'</span><time class="meta">'+escape(date.format(f.at).replaceAll('/','.'))+'</time></a><button class="quiet" data-unflag-answer="'+escape(f.id)+'" data-flag-at="'+f.at+'">Unflag</button></section>';
        }).join(''):'');
      }catch{return '<h2>Answer looks wrong</h2><p role="alert">Answer flags could not be read; existing flags kept.</p>';}
    }
    function savedCount(){const saved=readSaved();return Object.entries(saved.questions).filter(([id,r])=>r.saved&&!retired(id)&&!excluded(id)&&!bad(id)&&!standoutHidden(id)).length;}
    function collectionRows(type){
      const review=HazzardReview.read().items,saved=readSaved().questions;
      const rows=items.filter(q=>{
        if(q.retired||excluded(q.id)||bad(q.id)||standoutHidden(q.id))return false;
        if(type==='saved')return saved[q.id]?.saved;
         if(type==='unsure')return review[q.id]?.unsure;
         if(type==='changed')return changedIds.includes(q.id);
        const answer=HazzardChanged.priorAnswer(q,answers.get(q.id));
        return answer?.checked&&!q.accepted.includes(answer.selected);
      });
      const stamp=q=>(type==='saved'?saved[q.id]:type==='unsure'?review[q.id]:answers.get(q.id))?.at||0;
      return rows.sort((a,b)=>stamp(b)-stamp(a));
    }
     function revisionList(rows){
       const tabs=[['saved','Saved questions'],['missed','Missed'],['unsure','Unsure'],['changed','Changed questions']].map(([id,label])=>
         '<a href="?chapter=bank&amp;lists=1#'+id+'"'+(listTab===id?' aria-current="page"':'')+'>'+label+'</a>').join('');
      const nav='<header class="collection-head"><h1 class="practice-sr-title">My lists</h1><nav aria-label="My lists">'+tabs+'</nav></header>';
       if(listTab==='saved')return nav+savedList(rows);
       if(listTab==='changed')return nav+(rows.length?'<a class="primary mcq-list-practice" href="?chapter=bank&amp;redo=1&amp;run=1">Practise '+rows.length+' changed questions</a><div data-collection-list="changed"></div>':'<p>No changed questions to redo.</p>')+
         (optionalChangedIds.length?'<p><a href="?chapter=bank&amp;redo=optional">Optional wording updates ('+optionalChangedIds.length+')</a></p>':'');
      if(!rows.length)return nav+'<div class="practice-empty"><h2>'+(listTab==='missed'?'No missed questions yet':'No questions marked unsure yet')+'</h2><div class="practice-result-actions"><a href="?chapter=bank&amp;review=1&amp;today=1">Start today’s questions</a></div></div>';
        return nav+'<a class="mcq-list-practice" href="'+escape(sessionURL(rows.map(q=>q.id))+'&retry=1&from='+listTab)+'">Practise '+rows.length+' questions</a>'+
         '<div data-collection-list="'+listTab+'"></div>';
    }
    function savedList(savedQs){
      const saved=readSaved();
      const savedTopics=Object.entries(saved.topics)
        .filter(([,r])=>r.saved)
        .sort((a,b)=>(b[1].at||0)-(a[1].at||0));
      let html=revisionStatus();
      if(savedQs.length){
        html+='<div class="mcq-saved-actions"><button type="button" class="primary" data-mcq="practice-saved">Practice saved questions ('+savedQs.length+')</button></div>';
         html+='<div data-collection-list="saved"></div>';
      }
      if(savedTopics.length){
        html+='<h2>Saved topics ('+savedTopics.length+')</h2>'+savedTopics.map(([id])=>'<section class="mcq-saved-row"><div class="mcq-saved-row-actions"><button type="button" class="quiet" data-saved-topic="'+escape(id)+'">'+escape(topics[Number(id)]||'Topic '+id)+'</button><button type="button" class="quiet" data-revision="topics" data-revision-ids="'+escape(id)+'" data-revision-remove="">Remove</button></div></section>').join('');
      }
      if(!savedQs.length&&!savedTopics.length){
        html+='<div class="practice-empty"><h2>No saved questions yet</h2><p class="meta">Save questions while practicing to review them here.</p><div class="practice-result-actions"><a href="?chapter=bank&amp;browse=1">Browse the question bank</a></div></div>';
      }
       return html;
     }
     const collectionKey='hazzard-question-lists:'+location.pathname;
     let collectionVisits={};
     if(listTab)try{collectionVisits=JSON.parse(sessionStorage.getItem(collectionKey)||'{}')||{};}catch{}
     function renderCollectionRows(content,rows){
       const list=content.querySelector('[data-collection-list]');
       if(!list)return;
       const type=list.dataset.collectionList,saved=readSaved().questions;
       const visit=history.state?.hazzardListVisit?.type===type?history.state.hazzardListVisit:collectionVisits[type]||{type,groups:{}};
       const remember=()=>{
         history.replaceState({...history.state,hazzardListVisit:visit},'');
         if(listTab){
           collectionVisits[type]=visit;
           try{sessionStorage.setItem(collectionKey,JSON.stringify(collectionVisits));}catch{}
         }
       };
       const changed=type==='changed';
       HazzardPracticeDirectory.renderGroups(list,rows,{state:visit.groups,remember,practiceCount:!changed,
         prepare:HazzardPracticeDirectory.fullStems,renderRow:q=>{
           let remove;
           if(type==='saved'){
             remove=document.createElement('button');remove.type='button';remove.className='quiet';
             remove.dataset.revision='questions';remove.dataset.revisionIds=currentId(q.id);remove.dataset.revisionRemove='';
             remove.textContent='Remove';remove.setAttribute('aria-label','Remove saved question');
           }
            const href='?chapter=bank&q='+encodeURIComponent(q.id)+(changed?'&redo='+encodeURIComponent(params.get('redo')||'1')+'&run=1':'');
            const row=HazzardPracticeDirectory.row(q,{href,remove,grouped:true,saved:saved[q.id]?.saved,
             answer:HazzardChanged.priorAnswer(q,answers.get(q.id))});
           const link=row.querySelector('a');
           if(visit.row===q.id){
             requestAnimationFrame(()=>{if(link.isConnected&&link.closest('details')?.open){link.scrollIntoView({block:'nearest'});link.focus({preventScroll:true});}});
           }
           link.addEventListener('click',()=>{visit.row=q.id;remember();});
           return row;
         }});
     }
    function flagsList(){
      const byId=new Map(items.map(q=>[q.id,q])),entries=activeFlags().sort((a,b)=>b[1].at-a[1].at);
      const intro='<h1 class="practice-sr-title">Questions I reported</h1>';
      const body=badList(byId)+(entries.length?'<h2>Topic flags</h2>'+entries.map(([id,f])=>{const q=byId.get(id);return '<section class="mcq-flag-row"><div class="mcq-mixed" dir="auto">'+rich(q?q.q:'Question no longer in the current bank')+'</div><p class="meta">'+escape(f.scopes.map(scopeLabel).join(' · '))+'</p><button class="quiet" data-undo-flag="'+id+'">Undo flag</button></section>';}).join(''):'')+answerFlagsList(byId);
      return intro+(body||'<div class="practice-empty"><h2>No reported questions yet</h2><p class="meta">Questions you report while practising appear here.</p><div class="practice-result-actions"><a href="?chapter=mock&amp;simulation=1">Browse past exams</a></div></div>');
    }
    function paperId(q){return paper.ids.filter(id=>currentId(id)===q.id).sort((a,b)=>(paper.answers[b]?.at??-1)-(paper.answers[a]?.at??-1))[0]||q.id;}
    function badList(byId){try{const entries=Object.entries(readBad().items).filter(([id,r])=>r.bad&&!retired(id)).sort((a,b)=>b[1].at-a[1].at);if(!entries.length)return badStatus();return '<h2>Bad question ('+entries.length+')</h2>'+entries.map(([id,r])=>{const q=byId.get(id);return '<section class="mcq-flag-row"><p dir="auto">'+escape(q?preview(plainText(q.q).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()):id)+'</p><p class="meta">'+escape(q?sourceLabel(q):'Unavailable question')+' \u00b7 '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',dateStyle:'short'}).format(r.at)+'</p><a href="?chapter=bank&amp;q='+id+'">Open</a> <button data-bad="'+id+'">Unflag</button></section>';}).join('')+badStatus();}catch{return '<h2>Bad question</h2><p>unavailable</p>';}}
    function stateFor(q){const saved=redoMode?(retryAnswers.get(q.id)||empty()):reviewMode?(inReviewBatch(q)?(reviewBatch?.answers[q.id]||empty()):todayMode?(todayNewAnswers.get(q.id)||empty()):empty()):mockMode?(paper.answers[paperId(q)]||empty()):(missedOnly||retrySession)?(retryAnswers.get(q.id)||empty()):(savedOnly&&maskSavedAnswers)?(savedRetryAnswers.get(q.id)||empty()):(answers.get(q.id)||empty());return HazzardChanged.priorAnswer(q,saved);}
    listen(host,'click',event=>{
      if(event.target.closest('[data-directory-back]')&&history.state?.hazzardDirectoryBack){event.preventDefault();history.back();return;}
      if(!event.target.closest('[data-review-back]'))return;
      if(history.state?.hazzardPracticeLaunch){event.preventDefault();history.back();return;}
      const previous=history.state?.hazzardPreviousURL||document.referrer;if(!previous)return;
      const from=new URL(previous,location.href);
      if(from.origin===location.origin&&from.pathname===location.pathname&&history.length>1){event.preventDefault();history.back();}
    });
    function reviewDisplayPosition(){
      const list=visible();
      if(todayMode){
         const rvId=todayActive;
        if(rvId){const idx=list.findIndex(q=>q.id===currentId(rvId));if(idx>=0)return idx;}
        const firstUnchecked=list.findIndex(q=>!stateFor(q).checked);
        return firstUnchecked<0?list.length:firstUnchecked;
      }
      const remaining=new Set(reviewBatch.ids.slice(reviewBatch.position).map(currentId).filter(id=>!reviewBatch.answers[id]?.checked));
      const index=list.findIndex(q=>remaining.has(q.id));
      return index<0?list.length:index;
    }
    function rememberReviewPosition(index){
       reviewBatch.position=Math.max(0,index);rememberReviewBatch();
    }
    listen(document,'keydown',e=>{
      if(e.key==='Escape'&&paperConfirm&&!host.hidden&&host.getClientRects().length&&!document.querySelector('dialog[open]')){
        e.preventDefault();e.stopPropagation();
        const restore=paperConfirmTrigger||(paperConfirm==='leave'?'leave-ask':'end-paper');
        paperConfirm=null;paperConfirmTrigger=null;render();
        host.querySelector('[data-mcq="'+restore+'"]')?.focus({preventScroll:true});
        return;
      }
      if(host.hidden||!host.getClientRects().length||paperConfirm||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||document.querySelector('dialog[open]'))return;
      const index='12345'.indexOf(e.key),letter='\u05d0\u05d1\u05d2\u05d3\u05d4'.indexOf(e.key),choiceIdx=Math.max(index,letter);
      const arrow=!e.target.closest('.mcq-lab-scroll,.table-scroll');
      const action=e.key.toLowerCase()==='u'?'review-later':e.key.toLowerCase()==='n'||(arrow&&e.key==='ArrowRight')||(e.key==='Enter'&&!e.target.closest('a,button:enabled,summary'))?'next':e.key.toLowerCase()==='p'||(arrow&&e.key==='ArrowLeft')?'prev':null;
      const button=choiceIdx>=0?host.querySelectorAll('.mcq-options [data-option]')[choiceIdx]:action==='review-later'?host.querySelector('[data-review-later]'):action?host.querySelector('[data-mcq="'+action+'"]'):null;
      if(button&&!button.disabled&&button.getClientRects().length){e.preventDefault();button.click();}
    });
    // One redraw asks for the visible list several times (the question, the answered count, the saved place).
    // It is filtered and shuffled once per redraw; nothing outside a redraw reuses a list.
    let redrawLists=null;
    const bankLists=new Map();
    function visible(includeHidden=false,includeAnswered=false){
      if(!redrawLists)return visibleNow(includeHidden,includeAnswered);
      const key=(includeHidden?1:0)+(includeAnswered?2:0);
      if(!redrawLists.has(key))redrawLists.set(key,visibleNow(includeHidden,includeAnswered));
      return redrawLists.get(key);
    }
    function visibleNow(includeHidden,includeAnswered){
      if(directoryRows)return directoryRows;
      const badFlags=badItems();
      const allowed=q=>(!badFlags[currentId(q.id)]?.bad||hiddenTarget===q.id&&!savedOnly&&!savedView&&!flagsView&&!missedOnly&&!reviewMode&&!redoMode&&!mockMode)&&(includeHidden||!standoutHidden(q.id));
      if(redoMode){const byId=new Map(items.map(q=>[q.id,q]));return [...redoIds].map(id=>byId.get(id)).filter(q=>q?.content_changed&&!q.retired&&!excluded(q.id)&&allowed(q));}
      if(reviewMode){
        const byId=new Map(items.map(q=>[q.id,q]));
        const dueQs=(reviewBatch?.ids||[]).map(id=>byId.get(currentId(id))).filter(q=>q&&!q.retired&&!excluded(q.id)&&allowed(q));
        if(!todayMode)return dueQs;
        const seen=new Set(dueQs.map(q=>q.id)),newQs=[];
        for(const id of todayNewIds){
          const q=byId.get(currentId(id));
          if(q&&!seen.has(q.id)&&!q.retired&&!excluded(q.id)&&allowed(q)){seen.add(q.id);newQs.push(q);}
        }
        return [...dueQs,...newQs];
      }
      if(mockMode){const byId=new Map(items.map(q=>[q.id,q]));return paper?paper.ids.map(id=>byId.get(currentId(id))).filter(q=>q&&!q.retired&&!excluded(q.id)&&allowed(q)&&testEligible(q,paper.track)&&!flagged(q,'mock')&&!dismissed.has(q.id)):[];}
      if(missedOnly&&missedIds===null)missedIds=new Set(items.filter(q=>{const s=HazzardChanged.priorAnswer(q,answers.get(q.id));return s?.checked&&!q.accepted.includes(s.selected);}).map(q=>q.id));
      if(sessionIds!==null){
        const byId=new Map(items.map(q=>[q.id,q]));
        return sessionIds.map(id=>byId.get(currentId(id))).filter(q=>q&&!q.retired&&!excluded(q.id)&&(!quickIds||quickIds.has(q.id)));
      }
      if(savedOnly){
        const saved=readSaved();
        const list=items.filter(q=>saved.questions[currentId(q.id)]?.saved&&!q.retired&&!retired(q.id)&&!excluded(q.id)&&!badFlags[currentId(q.id)]?.bad&&(includeHidden||!standoutHidden(q.id)));
        return sort==='shuffled'?shuffledBank(list,seed,false):list.sort((a,b)=>Number(generated(a))-Number(generated(b))||a.t.localeCompare(b.t)||a.topic-b.topic||a.sourceIndex-b.sourceIndex);
      }
      // Everything the bank's filter, order and shuffle depend on. A tap that changes none of it reuses the list
      // instead of filtering and shuffling the whole bank again (about half a second a tap on a mid-range phone).
      const stamp=JSON.stringify([includeHidden,includeAnswered,sitting,track,filter,year,level,topic,sessionTopics,sort,seed,preferredVariant,hiddenTarget,missedOnly,savedView,flagsView,quick,includeStandout,badFlags,personal.flags,systemPrefs.flags,[...dismissed]]);
      const parts=[items,items.length,quickIds,quickIds?.size,answeredIds,answeredIds.size,missedIds,missedIds?.size,lawIds,articleIds];
      const kept=bankLists.get(stamp),reuse=!!kept&&kept.parts.every((part,i)=>part===parts[i]);
      if(reuse&&!window.HazzardCheckLists)return kept.list;
      const list=bankList(includeAnswered,allowed);
      // Self-check used by the release proof: with window.HazzardCheckLists set, a reused list is compared with a fresh one.
      if(reuse&&(list.length!==kept.list.length||list.some((q,i)=>q!==kept.list[i])))console.error('Question list cache differs from a fresh list');
      if(bankLists.size>3)bankLists.clear();
      bankLists.set(stamp,{parts,list});
      return list;
    }
    function bankList(includeAnswered,allowed){
      let list=items.filter(q=>(!sitting||q.t===sitting)&&(!quickIds||quickIds.has(q.id))&&matchesTrack(q)&&!q.retired&&!excluded(q.id)&&allowed(q)&&!dismissed.has(q.id)&&(filter==='all'||filter==='law'&&lawIds.has(q.id)||filter==='articles'&&articleIds.has(q.id)||filter==='drill'&&drillTier(q)||q.kind===filter)&&(filter==='all'||!flagged(q,'source:'+(filter==='drill'?'practice':filter)))&&(!['law','articles'].includes(filter)||!topicsHidden(q))&&(chapter!=='law'||!flagged(q,'source:law')&&(!q.law||!topicsHidden(q)))&&(bankMode||!flagged(q,'chapter:'+chapter))&&matchesYear(q,year)&&(bankMode||matchesLevel(q,level))&&topicMatches(q)&&(!missedOnly||missedIds.has(q.id)));
      if(ordinaryShuffled()&&!includeAnswered)list=list.filter(q=>!answeredIds.has(currentId(q.id)));
      if(sitting)return list.sort((a,b)=>(a.examNumber-b.examNumber)||(a.sourceIndex-b.sourceIndex));
      if(bankMode&&sort==='shuffled'){
        const ordered=shuffledBank(list,seed,filter==='law');
        return ordinaryShuffled()&&!includeAnswered?onePerDecision(ordered,preferredVariant):ordered;
      }
      if(bankMode)list.sort((a,b)=>Number(generated(a))-Number(generated(b))||(filter==='law'?(a.kind!=='past')-(b.kind!=='past'):0)||(sort==='topic'?(topics[a.topic]||'').localeCompare(topics[b.topic]||'')||a.t.localeCompare(b.t)||a.sourceIndex-b.sourceIndex:a.t.localeCompare(b.t)||a.topic-b.topic||a.sourceIndex-b.sourceIndex));
      if(!bankMode)list.sort((a,b)=>Number(generated(a))-Number(generated(b)));
      return list;
    }
    function selection(name,value,choices,label){return '<label>'+label+'<select data-select="'+name+'">'+choices.map(([v,text])=>'<option value="'+escape(v)+'" '+(String(v)===value?'selected':'')+'>'+escape(text)+'</option>').join('')+'</select></label>';}
    let sessionTopics=null;
    // Imported pack topics sit outside the built-in categories: one group of their own, only on a device with a pack.
    function privateTopicGroup(option){
      const extra=window.HazzardPrivateBank?.extraTopicChoices?.()||[];
      return extra.length?'<details data-topic-category="private-packs"><summary>Private packs</summary>'+extra.map(([id,name])=>option(id,name)).join('')+'</details>':'';
    }
    function topicFilter(value,choices){
      const selected=sessionTopics||topicChoicesOf(value),byId=new Map(choices);
       byId.set('law','Israeli law');byId.set('articles','Required articles');
      const option=(v,text,category=false)=>'<label><input type="checkbox" data-select="'+(category?'topic-category':'topic')+'" value="'+escape(v)+'" '+((category?HazzardTopicCategories.find(c=>c.id===v).topics.every(t=>selected.includes(t)):v==='all'?!selected.length:selected.includes(v))?'checked':'')+'><span>'+escape(text)+'</span></label>';
      const labels=selected.map(t=>byId.get(t)||t),summary=labels.length>2?labels.length+' topics':labels.join(', ')||'All topics';
      return '<div class="mcq-multi"><span>Topic</span><details data-multi="topic"><summary aria-label="Topic: '+escape(summary)+'">'+escape(summary)+'</summary><div class="mcq-multi-options" role="group" aria-label="Topic">'+option('all','All topics')+HazzardTopicCategories.map(c=>'<details data-topic-category="'+c.id+'"><summary>'+escape(c.name)+'</summary>'+option(c.id,'All in '+c.name,true)+c.topics.map(t=>option(t,byId.get(t)||topics[t])).join('')+'</details>').join('')+privateTopicGroup(option)+'</div></details></div>';
    }
    function topicMatches(q){const chosen=sessionTopics||topicChoicesOf(topic);return !chosen.length||chosen.some(t=>t==='law'?lawIds.has(q.id):t==='articles'?articleIds.has(q.id):membership(q).includes(Number(t))&&!flagged(q,'topic:'+t));}
    function multiSelection(name,value,choices,label){
      if(name==='topic')return topicFilter(value,choices);
      const selected=name==='topic'?topicChoicesOf(value):choicesOf(value),labels=choices.filter(([v])=>selected.includes(v)).map(([,text])=>text);
      const summary=labels.length>2?labels.length+(name==='topic'?' topics':name.endsWith('year')?' years':' levels'):labels.join(', ')||choices[0][1];
      return '<div class="mcq-multi"><span>'+label+'</span><details data-multi="'+name+'"><summary aria-label="'+label+': '+escape(summary)+'">'+escape(summary)+'</summary><div class="mcq-multi-options" role="group" aria-label="'+label+'">'+choices.map(([v,text])=>'<label><input type="checkbox" data-select="'+name+'" value="'+escape(v)+'" '+((v==='all'?!selected.length:selected.includes(v))?'checked':'')+'><span>'+escape(text)+'</span></label>').join('')+'</div></details></div>';
    }
    function collectionName(){
      if(conceptsMode||conceptCardId)return 'Weak spots';
       if(todayMode)return bonusMode?'Bonus practice':'Today';
      if(listTab||savedView)return 'My lists';
      if(flagsView)return 'Questions I reported';
      if(missedOnly)return 'Missed questions';
       if(savedOnly)return 'Saved questions';
       if(weakTopic)return params.get('weakTopics')||'Weak spots practice';
       if(askedSet)return askedTitle?'Asked in exams · '+askedTitle:'Asked in exams';
      if(retrySession&&params.get('from')==='tutor')return 'Tutor test';
       if(retrySession&&params.get('from')==='past-exam')return 'Past exam practice';
       if(retrySession&&params.get('from')==='missed')return 'Missed questions';
       if(retrySession&&params.get('from')==='unsure')return 'Unsure questions';
       if(retrySession)return params.has('weakTopic')||params.has('weakConcept')?'Weak spots practice':params.has('chapterMisses')?'Practice missed':'Today\u2019s mistakes';
      if(params.has('weakDrill'))return 'Weak-topic drill';
      if(redoMode)return 'Changed questions';
      return reviewMode?'Review':'Questions';
    }
    const storageAlertHTML=()=>storageError?'<p role="alert">'+escape(storageError)+'</p>'+((pending.size||paperPending)?'<button type="button" data-mcq="save">Save again</button>':''):'';
    const statusBanners=(reviewLink=true)=>(flagToast?'<div class="mcq-flag-toast" role="status"><span>'+escape(flagToast.message)+'</span>'+(flagToast.id?'<button data-undo-flag="'+flagToast.id+'">Undo</button>':'')+'</div>':'')+(notice?'<p class="meta" role="status">'+escape(notice)+(reviewLink?' <a href="?chapter=bank#flags">Questions I reported</a>':'')+'</p>':'');
     function header(list){
       if(listTab||flagsView||conceptsMode||conceptCardId)return storageAlertHTML()+statusBanners(false);
       if(directoryRun)return storageAlertHTML()+'<div class="mcq-session-controls"><strong>'+escape({past:'Past exams',practice:'Book questions',all:'All questions'}[params.get('kind')]||'Selected questions')+' · '+list.length+' questions</strong><a href="?chapter=bank&amp;browse=1">Browse questions</a></div>';
      if(redoMode)return storageAlertHTML()+statusBanners();
      if(mockMode&&paper){
        if(paper.finished){
          if(!reviewingPaper)return storageAlertHTML()+statusBanners();
          const answered=list.filter(q=>stateFor(q).checked).length,missing=paper.ids.length-list.length;
          return storageAlertHTML()+'<h1 class="practice-sr-title">Test answers</h1><div class="paper-progress"><strong>'+(paper.retry?'Retry · ':'')+'Question '+(position+1)+' of '+list.length+'</strong><span>'+answered+' answered</span></div>'+
          (missing?'<p class="meta">'+missing+' saved questions are unavailable.</p>':'')+
          '<div class="mock-paper-tools" style="display:flex;flex-wrap:wrap;gap:8px;margin-block:4px"><button class="quiet" data-mcq="paper-score">Back to result</button><button class="quiet" data-mcq="builder">Create another test</button></div>'+statusBanners();
        }
        const answered=list.filter(q=>stateFor(q).checked).length,missing=paper.ids.length-list.length;
        const timed=timedRun();if(!timed&&paperConfirm==='leave')paperConfirm=null;
        return storageAlertHTML()+'<h1 class="practice-sr-title">Practice exam</h1><div class="paper-progress"><strong>'+(paper.retry?'Retry · ':'')+'Question '+(position+1)+' of '+list.length+'</strong><span>'+answered+' answered</span>'+(timed?'<span class="mock-clock" data-mock-clock role="timer" aria-label="Time remaining">'+HazzardPlan.clock(timeLeft())+' left</span>':'')+'</div>'+
           (missing?'<p class="meta">'+missing+' saved questions are unavailable.</p>':'')+(timed?'<div class="mock-paper-tools"><button class="quiet" data-mcq="leave-ask" data-sim="exit" aria-expanded="'+(paperConfirm==='leave')+'">Pause and leave</button></div>':'')+
           '<button class="quiet" data-mcq="end-paper" aria-expanded="'+(paperConfirm==='end')+'">Submit test</button>'+
            (paperConfirm?'<dialog class="sim-confirm sim-submit-sheet" aria-labelledby="test-confirm-title">'+(paperConfirm==='leave'?'<h2 id="test-confirm-title">Pause this test?</h2><p>Your answers and remaining time will be saved.</p><div class="sim-leave-actions"><button class="primary" data-mcq="leave-paper">Pause and leave</button>':'<h2 id="test-confirm-title">Submit test?</h2><p>'+ (list.length-answered)+' unanswered.</p><div class="sim-leave-actions"><button class="primary" data-mcq="finish-paper">Submit test</button>')+'<button data-mcq="keep-paper" autofocus>Continue test</button></div></dialog>':'')+statusBanners();
      }
      if(reviewMode){
        const done=list.filter(q=>stateFor(q).checked).length;
         return storageAlertHTML()+'<div class="review-session"><h1 class="practice-sr-title">'+collectionName()+'</h1>'+
           (todayMode&&reviewBatch?.extra?'<p class="meta">Today questions complete · Bonus practice</p>':'')+
           (list.length?'<div class="review-progress"><progress max="'+list.length+'" value="'+done+'" aria-label="Questions answered"></progress><button type="button" class="question-counter" data-mcq="navigate" aria-label="Question list, '+done+' answered of '+list.length+'">Question list · '+done+' of '+list.length+' done</button></div>':'')+'</div>'+
          statusBanners(false);
      }
      if((directoryPick||bankMode&&params.has('q'))&&!flagsView&&!savedView&&!missedOnly&&!specialScope()){
        return storageAlertHTML()+(chapter==='law'?'<p class="meta mcq-law-note">Israeli law: past-exam items and Israeli-law practice are the target; Hazzard practice items use US law.</p>':'')+statusBanners();
      }
      const collection=bankMode&&(flagsView||savedView||missedOnly);
      // Saved and weak-topic drills are a fixed set: progress instead of the bank's tabs and filters.
      const drill=bankMode&&!collection&&(savedOnly||retrySession||params.has('weakDrill'));
      const name=collectionName(),count=savedView?savedCount():flagsView?flagCount():list.length;
      const tab=(id,label,active)=>'<a href="?chapter=bank'+(id?'#'+id:'&amp;browse=1')+'"'+(active?' aria-current="page"':'')+'>'+label+'</a>';
      const collectionControls=collection?'<header class="collection-head"><h1 class="practice-sr-title">'+name+'</h1><p class="meta">'+count+(count===1?' item':' items')+'</p><nav aria-label="Revision collections">'+
        tab('missed','Missed',missedOnly&&!flagsView&&!savedView)+tab('saved','Saved questions',savedView)+tab('unsure','Unsure',false)+
        '</nav>'+(missedOnly&&!flagsView&&!savedView?'<div class="mcq-collection-filters"><button type="button" data-mcq="missed-filters" aria-expanded="'+bankFiltersOpen+'">Filters</button></div>':'')+'</header>':'';
      if(collection&&(flagsView||savedView||!bankFiltersOpen))return storageAlertHTML()+collectionControls+statusBanners();
      const title=bankMode?collectionName():mockMode?'Practice exam'+(paper.retry?' · Retry missed':''):'Exam questions';
      let html=storageAlertHTML()+(collectionControls||'<div class="mcq-heading"><div><p class="eyebrow">'+(bankMode?(drill?'PRACTICE':'ALL BANK TOPICS'):mockMode?'PRACTICE':chapter==='law'?'ISRAELI LAW · STUDY':chapter==='articles'?'REQUIRED ARTICLES · STUDY':'CHAPTER '+chapter+' · STUDY')+'</p><h1>'+title+'</h1></div></div>');
        if(weakTopic||askedSet)return storageAlertHTML()+statusBanners(false);
       if(drill){
          const topicsLine=params.get('weakTopics')||params.get('weakConcept');
        const toggleBtn=savedOnly&&list.length?' <button type="button" class="quiet" data-mcq="toggle-saved-answers" aria-pressed="'+maskSavedAnswers+'">'+(maskSavedAnswers?'Show my answers':'Hide my answers')+'</button>':'';
         if(topicsLine||toggleBtn)
           html+='<p class="meta mcq-drill-progress">'+(topicsLine?'<span>'+escape(topicsLine)+'</span>':'')+toggleBtn+'</p>';
      }
      if(bankMode&&!flagsView&&!savedView){
         if(scoped()&&!drill)html+='<div class="mcq-session-controls">'+(sitting?'<strong>'+escape(HazzardEvidence.sittingLabel(sitting))+' · paper order</strong>':sessionIds!==null?'<strong>Linked questions · '+sessionIds.length+' questions</strong>':'')+(sitting||sessionIds!==null?'<a href="?chapter=bank">All bank questions</a>':'')+'</div>';
        const sittings=[...new Set(items.filter(q=>q.kind==='past'&&matchesTrack(q)).map(q=>q.t))].sort().reverse();
        const summary=sourceHasPapers()?[trackChoices.find(([id])=>id===track)[1]]:[];
        if(filter!=='all')summary.push(sourceChoices().find(([id])=>id===filter)?.[1]||filter);
         for(const id of (sessionTopics||topicChoicesOf(topic)))summary.push(id==='law'?'Israeli law':id==='articles'?'Required articles':(topicChoices().find(([value])=>String(value)===String(id))?.[1]||id));
        summary.push(...choicesOf(year));
        if(savedOnly)summary.push('Saved');if(skipAnswered)summary.push('Unanswered');if(quick!=='all'&&!['unanswered',''].includes(quick))summary.push(quick);
        const filterSummary=(summary.join(' \u00b7 ')||'All questions')+' \u00b7 '+(sitting?'Paper order':{source:'Source order',topic:'Topic order',shuffled:'Shuffled'}[sort]);
        if(!collection&&!drill)html+='<button type="button" class="mcq-filter-toggle" data-mcq="toggle-filters" aria-expanded="'+bankFiltersOpen+'" aria-controls="mcq-filter-panel" ><span><strong>Filters</strong> · '+escape(filterSummary)+'</span><svg class="mcq-filter-chevron" aria-hidden="true" viewBox="0 0 16 16" focusable="false"><path d="m4 6 4 4 4-4"/></svg></button>';
        const activeStatus=missedOnly?'missed':quick;
         const chip=(id,label,active)=>'<button type="button" data-quick="'+id+'" aria-pressed="'+active+'" aria-label="'+(active?'Clear '+label+' filter':label+' questions')+'"><span>'+label+(active?' <span class="mcq-chip-clear" aria-hidden="true">×</span>':'')+'</span></button>';
         html+='<div id="mcq-filter-panel"'+(bankFiltersOpen&&!drill?'':' hidden')+'>';
         if(!collection)html+='<div class="mcq-quick-filters mcq-bank-chips" role="group" aria-label="Question status">'+[['unanswered','Unanswered'],['missed','Missed'],['unsure','Unsure']].map(([id,label])=>chip(id,label,activeStatus===id)).join('')+(quick==='weak'?chip('weak','Weak',true):'')+'</div>';
        html+='<div class="mcq-bank-filters">'+selection('source',filter,[['all','All sources'],...sourceChoices()],'Source')+multiSelection('topic',topic,[['all','All topics'],...topicChoices()],'Topic')+multiSelection('year',year,[['all','All years'],...[...new Set(items.filter(q=>q.kind==='past').map(q=>q.t.slice(0,4)))].sort().reverse().map(y=>[y,y])],'Year')+(sourceHasPapers()?selection('track',track,trackChoices,'Track'):'')+(sitting?'':'<div class="mcq-sort">'+selection('sort',sort,[['source','Source'],['topic','Topic'],['shuffled','Shuffled']],'Sort by')+(sort==='shuffled'?'<button type="button" data-mcq="reshuffle">'+HazzardIcon('redo')+'Reshuffle</button>':'')+'</div>')+'<div class="mcq-filter-shortcuts">'+('<details class="mcq-jump"><summary aria-label="Jump to exam question">'+HazzardIcon('jump')+'Jump to question</summary><form data-jump-form><label>Sitting<select name="sitting">'+sittings.map(s=>'<option value="'+escape(s)+'">'+escape(s.endsWith('-Basic')?HazzardEvidence.sittingLabel(s):s.replace('-Subspec','').replace('-', ' '))+'</option>').join('')+'</select></label><label>Q<input name="number" type="number" min="1" max="150" inputmode="numeric" aria-label="Question number"></label><button type="submit">Go</button><span role="status" data-jump-status></span></form></details>')+'<button class="mcq-missed-toggle" type="button" role="switch" data-mcq="skip-answered" aria-checked="'+skipAnswered+'"><span class="mcq-switch-track" aria-hidden="true"></span>Skip answered</button></div></div>';
         html+='<p class="meta">'+(savedOnly?'Saved questions only · ':'')+list.length+(list.length===1?' question':' questions')+(answeredHidden()?' · Shuffled order omits '+answeredHidden()+' answered':'')+'</p></div>';
      }else if(!mockMode&&!bankMode)html+='<nav class="mcq-filters" aria-label="Question type">'+[['all','All'],['past','Past exams'],['practice',chapter==='law'?'Book questions':PRACTICE_LABEL]].map(([id,label])=>'<button data-filter="'+id+'" aria-pressed="'+(filter===id)+'">'+label+'</button>').join('')+'</nav>'+selection('track',track,trackChoices,'Track');
      if(!bankMode&&!mockMode)html+='<div class="mcq-quick-filters" role="group" aria-label="Question progress">'+[['all','All'],['unanswered','Unanswered'],['missed','Missed']].map(([id,label])=>'<button data-quick="'+id+'" aria-pressed="'+(quick===id)+'">'+label+'</button>').join('')+'</div>';
      if(!bankMode&&!flagsView&&!savedView)html+='<p class="meta mcq-count">'+(list.length?(position+1)+' of '+list.length:'0 questions')+'</p>';

      if(filter==='law'||chapter==='law')html+='<p class="meta mcq-law-note">'+(chapter==='law'?'Israeli law: past-exam items and Israeli-law practice are the target; Hazzard practice items use US law.':LAW_NOTE)+'</p>';
      if(collections.topicFallbacks[chapter])html+='<p class="meta mcq-topic-fallback">Book questions by topic: '+escape(collections.topicFallbacks[chapter].name)+'. Official past questions link to their source pages when available.</p>';

      html+=statusBanners();
      return html;
    }
    function score(list){
      const scoredList=list.filter(isScoredMockQuestion),total=scoredList.length,unscored=list.length-total;
      const correct=scoredList.filter(q=>{const s=stateFor(q),acc=q.accepted||[q.c];return s.checked&&acc.includes(s.selected);}).length;
      const answered=scoredList.filter(q=>stateFor(q).checked).length;
      const pct=total?Math.round(100*correct/total):0,missedCount=total-correct;
      const groups=new Map();
      const questions=list.map((q,i)=>{
        const answer=stateFor(q),scored=isScoredMockQuestion(q),right=scored&&answer.checked&&(q.accepted||[q.c]).includes(answer.selected);
        const title=chapterLabel(q,chapterTitles)||'Other questions',id=String(q.chapter||'');
        if(scored){
          const g=groups.get(id)||{title,id,total:0,right:0};g.total++;if(right)g.right++;groups.set(id,g);
        }
        const status=!scored?'Unscored':!answer.checked?'Unanswered':right?'Correct':'Incorrect';
        return '<li><button data-mcq="review" data-review-position="'+i+'"><span>'+(!scored?'–':!answer.checked?'○':right?'✓':'✕')+' Q'+(i+1)+'</span> '+escape(title)+'<small>'+status+'</small></button></li>';
      }).join('');
      const chapters=[...groups.values()].sort((a,b)=>a.right/a.total-b.right/b.total||a.title.localeCompare(b.title)).map(g=>{
        const url=/^\d+$/.test(g.id)||g.id==='law'?'?chapter='+g.id+'s&amp;focus=revision':g.id==='articles'?'?chapter=articles':'';
        return '<li><span>'+escape(g.title)+' · '+g.right+'/'+g.total+'</span> '+(url?'<a href="'+url+'">Quick revision</a>':'')+'</li>';
      }).join('');
      const elapsed=paper.startedAt&&paper.finishedAt?'<p>Time taken · '+HazzardPlan.clock(Math.max(0,Math.round((paper.finishedAt-paper.startedAt)/1000)))+'</p>':'';
       return '<section class="mcq-score practice-result"><h1 class="practice-sr-title">Test result</h1><h2>Your score</h2><p class="mcq-score-value">'+correct+' / '+total+'</p><p>'+pct+'% correct · '+(answered-correct)+' incorrect · '+(total-answered)+' unanswered</p>'+elapsed+(unscored?'<p class="meta">'+unscored+' annulled official '+(unscored===1?'question was':'questions were')+' not scored and remain'+(unscored===1?'s':'')+' available in Review answers.</p>':'')+'<div class="practice-result-actions"><button class="primary" data-mcq="review">Review answers</button><button data-mcq="retry-missed" '+(missedCount===0?'disabled':'')+'>'+(answered===total?'Retry missed':'Retry missed or unanswered')+' ('+missedCount+')</button><button data-mcq="builder">Create another test</button></div></section><section class="result-details"><h2>By chapter</h2><ul>'+chapters+'</ul><h2>Questions</h2><ol>'+questions+'</ol></section>';
    }

    let bodyTurn=0,bankStemsLoaded=false,paperConfirm=null;
    // Timed papers keep answers hidden until the paper ends; the clock lives in the study-plan store.
    function timeLeft(){const t=HazzardPlan.timer();return t?t.limit-((t.pausedAt||Date.now())-t.start)/1000:0;}
    function expiredTimedPaper(){if(!mockMode||!paper||paper.finished)return false;const t=HazzardPlan.timer();return !!t&&t.paperId===HazzardPlan.paperId(paper.ids)&&!t.done&&timeLeft()<=0;}
    function timedRun(){if(!mockMode||!paper||paper.finished)return false;const t=HazzardPlan.timer();return !!t&&t.paperId===HazzardPlan.paperId(paper.ids)&&!t.done&&timeLeft()>0;}
    let finishError='';
    function currentTimedPaper(){
      const stored=readPaper()?.paper;
      if(!stored||stored.ids.length!==paper.ids.length||stored.ids.some((id,i)=>id!==paper.ids[i]))throw Error('The saved paper changed. Reopen Create a test.');
      return {...stored,answers:mergePaperAnswers(paper.answers,stored.answers)};
    }
    function saveTimedChoice(q,change){
      try{
        if(HazzardStorage.blockedKeys().includes(PAPER_KEY))throw Error('Restore the saved paper before editing it.');
        const draft=currentTimedPaper();
        if(draft.finished){paper=draft;return;}
        const id=paperId(q),previous=draft.answers[id]||empty(),at=Math.max(Date.now(),(previous.at||0)+1);
        draft.answers[id]={...previous,...change,at};
        draft.position=position;draft.at=at;
        HazzardStorage.setItem(PAPER_KEY,JSON.stringify({version:1,settings,paper:draft,at}));
        paper=draft;paperPending=false;storageError='';
        return true;
      }catch(error){
        HazzardHealth.error('answer save',error);
        storageError='This change could not be saved. '+HazzardHealth.plain(error,'Try again.');
        return false;
      }
    }
    function finishTimed(shouldRender=true){
      if(!paper||paper.finished)return;
      const written=[];
      try{
        const blocked=HazzardStorage.blockedKeys();
        if([KEY,HazzardReview.KEY,LOG_KEY,PAPER_KEY].some(key=>blocked.includes(key)))throw Error('Restore the unreadable study data before finishing.');
        const draft=currentTimedPaper();
        if(!draft.finished){
          const baseStore=readStore(false),previousAnswers=currentAnswers(baseStore.answers),review=HazzardReview.read();
          const history=rawValue(LOG_KEY,validLog,emptyLog),attempts=emptyLog(),grades={};
          const byId=new Map(items.map(q=>[q.id,q]));
          for(const [rawId,state] of Object.entries(draft.answers)){
            const id=currentId(rawId),q=byId.get(id);
            if(!q||!state.checked)continue;
            const prior=HazzardChanged.priorAnswer(q,state);
            if(!prior.checked)continue;
            const prevAns=previousAnswers[id],at=Math.max(Date.now(),(prevAns?.at||0)+1,state.at+1);
            const grade=prior.previouslyMissed?state:{selected:prior.selected,checked:true,at};
            grades[id]=grade;draft.answers[rawId]=grade;
            if(!isScoredMockQuestion(q))continue;
            const prevRev=HazzardReview.withGradeTime(review.items[id],prevAns),correct=(q.accepted||[q.c]).includes(prior.selected);
            const unsure=!!state.unsure||(!(correct&&HazzardReview.isDue(prevRev))&&!!prevRev?.unsure);
            review.items[id]=HazzardReview.result(prevRev,{correct,unsure},at);
            const log=logAction(q,'answer',crypto.randomUUID(),at);
            if(!log)throw Error('Attempt history unavailable.');
            log.entry[1]=unsure?'u':correct?'c':'w';
            (attempts.items[id]||=[]).push(log.entry);
          }
          // Publish the paper only after its grades, review dates and attempts all reach storage.
          function write(key,value){
            const prior=localStorage.getItem(key);
            HazzardStorage.setItem(key,JSON.stringify(value));
            written.push([key,prior]);
          }
          if(Object.keys(grades).length)write(KEY,mergeStore(baseStore,{version:1,answers:grades}));
          if(Object.keys(attempts.items).length){
            write(HazzardReview.KEY,review);
            write(LOG_KEY,mergeLog(history,attempts));
          }
          draft.finished=true;draft.position=position;draft.finishedAt=draft.at=Date.now();
          write(PAPER_KEY,{version:1,settings,paper:draft,at:draft.at});
          for(const [id,state] of Object.entries(grades))answers.set(id,state);
          dispatchEvent(new Event('hazzard-review-change'));
        }
        paper=draft;paperPending=false;finishError='';storageError='';
        try{HazzardPlan.stopTimer(HazzardPlan.paperId(paper.ids));}catch{}
        reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;lastAnswer=null;
        try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}
      }catch(error){
        if(written.length)rollbackAnswer(written.reverse(),error);else HazzardHealth.error('finish paper',error);
        finishError='The paper could not be finished. '+HazzardHealth.plain(error,'Try again.');
      }
      if(shouldRender){render();host.scrollTop=0;}
    }
     const draftKey='hazzard-test-builder:'+location.pathname;
     let draft={};
     if(mockMode)try{draft=JSON.parse(sessionStorage.getItem(draftKey)||'{}')||{};}catch{}
     let mockStatus=params.get('pool')||draft.pool||'all';
     let builderStep=params.has('pool')?2:draft.step||1, testTrack=draft.track||'Subspec',testOrder=draft.order||'shuffled',skipTestAnswered=!!draft.skip;
     let builderMoreOpen=!!draft.more;
     function rememberBuilder(){
       try{sessionStorage.setItem(draftKey,JSON.stringify({pool:mockStatus,step:builderStep,track:testTrack,order:testOrder,skip:skipTestAnswered,more:builderMoreOpen}));}catch{}
     }
      const poolNames={all:'All questions',review:'Saved questions',missed:'Missed',unanswered:'Unanswered',area:'Choose chapters or topics'};
    const isScoredMockQuestion=q=>testEligible(q,paper?.track)&&!isAnnulledOfficial(q);
    function builderStatus(forPaper,status=mockStatus){
      if(forPaper)return ()=>true;
       const saved=readSaved().questions,stored=currentAnswers(readStore().answers);
      return q=>{
        const id=currentId(q.id),answer=HazzardChanged.priorAnswer(q,stored[id]),done=!!answer?.checked;
         if((status==='review'||status==='area')&&skipTestAnswered&&done)return false;
         if(status==='review')return !!saved[id]?.saved;
        if(status==='missed')return done&&!q.accepted.includes(answer.selected);
        return status!=='unanswered'||!done;
      };
    }
    const atErrorNote=q=>!!failedNotes.get(q.id)||bankMode&&params.get('errorNote')==='1'&&params.get('q')===q.id&&!!HazzardPlan.errorFor(q.id);
    function attachUnavailableExplanation(q){
      if(!q?.explanation)return false;
      const hasMarks=Boolean(arrivalId)||!!window.HazzardAnswerHighlights?.items().some(m=>m.questionId===q.id);
      if(!hasMarks&&!params.get('savedTable')?.startsWith('table-'))return false;
      const wrap=host.querySelector('[data-unavailable-question] .mcq-question')||host.querySelector('[data-unavailable-question]');
      if(!wrap)return false;
      const script=questionScript(q),order=q.o.map((_,i)=>i),targets=resolveReadingTargets(q);
      const section=document.createElement('section');
      section.className='mcq-explanation';section.dir='auto';section.lang=questionScript({q:q.explanation}).lang;
      section.innerHTML='<div class="mcq-mixed" dir="auto">'+explanationHTML(q,order)+'</div>'+explanationReviewHTML(q);
      const backLink=wrap.querySelector(':scope > a[href]');
      if(backLink)backLink.before(section);else wrap.append(section);
      section.insertAdjacentHTML('afterend',citationHTML(q));
      sourceLine(wrap,targets);
      answerOverview(section,q,order);
      summaryPassage(section,targets?.studyHref);
      window.HazzardAnswerHighlights?.attach(section,q,order);
      window.HazzardTables?.question(wrap,q);
      const selector=arrivalId?'[data-answer-highlight="'+CSS.escape(arrivalId)+'"]':'[data-answer-highlight]';
      const mark=section.querySelector(selector);
      if(mark&&!arrivalShown){
        arrivalShown=true;
        requestAnimationFrame(()=>{
          if(!mark.isConnected)return;revealAnswerMark(mark);mark.scrollIntoView({block:'center'});mark.classList.add('notebook-arrival-fallback');
          setTimeout(()=>mark.classList.remove('notebook-arrival-fallback'),1400);
        });
      }
      return true;
    }
    function renderKeepingAboveDock(){const prevDock=host.querySelector('.mcq-docked-actions')?.offsetHeight||0,y=host.scrollTop,gap=host.scrollHeight-host.clientHeight-y;render();const nextDock=host.querySelector('.mcq-docked-actions')?.offsetHeight||0,grew=Math.max(0,nextDock-prevDock);host.scrollTop=grew>0&&gap<=grew+24?y+grew:y;}
    function render(bodyOnly=false){
      host.classList.remove('question-run');
      redrawLists=new Map();
      try{redraw(bodyOnly);}finally{redrawLists=null;}
    }
    function redraw(bodyOnly){
      if(lifetime.signal.aborted)return;
      const previousQuestionId=displayedQuestionId;
      displayedQuestionId=null; // Loading, lists and the builder are not question entries.
      let failedEditor=null;
      if(notes.dirty&&!flushErrorRule()){
        // Keep a quota-failed editor through a redraw of this question only.
        failedEditor=notes.dirty.closest('[data-error-log]');
        notes.dirty=null;
      }
      if(loaded&&expiredTimedPaper()&&!finishError)finishTimed(false);
      if(mockMode&&finishError){
        host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><h1>Practice exam</h1><p role="alert">'+escape(finishError)+'</p><button data-mcq="retry-finish">Retry finishing paper</button></div>';
        return;
      }
      if(hiddenTarget && standoutHidden(hiddenTarget)){
        const hidden=items.find(q=>q.id===hiddenTarget);
        if(hidden){
          if(!HazzardQuestionData.ready(hidden)){
            host.innerHTML='<div class="mcq-page"><p role="status">Loading question...</p></div>';
            const waitTurn=++bodyTurn;
            HazzardQuestionData.hydrate([hidden]).then(()=>{if(waitTurn===bodyTurn&&!lifetime.signal.aborted)render();}).catch(()=>{});
            return;
          }
          host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Hidden practice question</h1><p role="note">This question is excluded from practice.</p><p class="mcq-stem" dir="auto">'+stemHTML(hidden)+'</p><a href="?practice=1">Open Practice</a></div>';
          attachUnavailableExplanation(hidden);
          return;
        }
      }
      if(browsing)return;
      const turn=++bodyTurn;
      host.querySelector('.mcq-docked-actions')?.remove();
      window.HazzardAnswerHighlights?.attach(null);
      recoveringPlace ||= HazzardStorage.blocked(PLACE_KEY);
      requestAnimationFrame(savePracticePlace);
      // A running timed paper behaves like Exam simulation: exam chrome and the router's leave prompt.
      if(mockMode&&!building&&paper&&!paper.finished&&HazzardPlan.timer()?.pausedAt){
        HazzardPlan.pauseTimer(HazzardPlan.paperId(paper.ids),false);
      }
      if(mockMode)host.toggleAttribute('data-timed-paper',!building&&timedRun());
      if(mockMode&&building){syncCompanionMetadata(null);if(controller.active)onHeader?.('Create a test',false);renderBuilder();return;}
      const list=listTab||conceptsMode||conceptCardId?[]:visible();position=Math.min(position,reviewMode?list.length:Math.max(0,list.length-1));const q=list[position];
      const searchable=listTab||conceptsMode||conceptCardId?false:savedView?Object.values(readSaved().questions).some(record=>record.saved):flagsView?flagCount()>0:!!list.length;
        if(controller.active)onHeader?.(bankMode?collectionName():mockMode?(paper?.finished?(reviewingPaper?'Test answers':'Test result'):timedRun()?'Timed test':'Tutor test'):null,loaded&&!weakTopic&&!reviewMode&&!redoMode&&!conceptsMode&&!conceptCardId&&!paper?.finished&&!timedRun()&&searchable);
      if(bodyOnly!==true){
       host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page">'+header(list)+'<div class="mcq-question"></div></div>';
       const confirm=host.querySelector('dialog.sim-submit-sheet');
       if(confirm){
         confirm.addEventListener('cancel',event=>{event.preventDefault();confirm.querySelector('[data-mcq="keep-paper"]').click();});
         confirm.showModal();
       }
      filtersObserver.disconnect();const sticky=host.querySelector('nav.mcq-filters');if(sticky)filtersObserver.observe(sticky);
      }
      const content=host.querySelector('.mcq-question');
       if(conceptsMode){HazzardRouter.go('?stats=1#weak-spots',{replace:true});return;}
       if(conceptCardId){
        syncCompanionMetadata(null);
        content.innerHTML='<p role="status">Loading weak concepts…</p>';
         const renderTarget=()=>HazzardMistakeCards.renderCard(content,conceptCardId);
        Promise.resolve(window.HazzardMistakeCards?null:window.HazzardLoadScript?.('js/mistake-cards.js'))
          .then(()=>window.HazzardMistakeCards.load())
          .then(()=>{if(turn===bodyTurn&&!lifetime.signal.aborted)renderTarget();})
          .catch(error=>{if(turn===bodyTurn&&!lifetime.signal.aborted)content.innerHTML='<p role="alert">'+escape(HazzardHealth.plain(error,'Weak concepts could not be loaded. Reconnect and try again.'))+'</p><button type="button" data-mcq="retry-body">Try again</button>';});
        return;
      }
      if(bankMode&&!reviewMode&&(listTab||savedView||flagsView)&&!bankStemsLoaded){
        syncCompanionMetadata(null);
        content.innerHTML='<p role="status">Loading saved question text…</p>';
        HazzardQuestionData.catalog().then(catalog=>{
          if(turn!==bodyTurn||lifetime.signal.aborted)return;
          items=catalog;bankStemsLoaded=true;render(true);
        }).catch(error=>{
          if(turn===bodyTurn)content.innerHTML='<p role="alert">'+escape(HazzardHealth.plain(error,'This question could not be opened. Reload the reader and try again.'))+'</p><button data-mcq="retry-body">Try again</button>';
        });
        return;
      }
       if(listTab||!reviewMode&&bankMode&&savedView){
         syncCompanionMetadata(null);
         const rows=collectionRows(listTab||'saved');
         content.innerHTML=listTab?revisionList(rows):savedList(rows);
         renderCollectionRows(content,rows);return;
       }
      if(!reviewMode&&bankMode&&flagsView){syncCompanionMetadata(null);content.innerHTML=flagsList();return;}
      if(reviewMode&&(!q||position===list.length)){
        syncCompanionMetadata(null);
        const moreDue=list.length?(officialReview?HazzardReview.officialDue(items):HazzardReview.catalogDue(items)).length:0;
         const moreBtn=moreDue>0?'<button type="button"'+(todayMode?'':' class="primary"')+' data-mcq="review-more">'+(todayMode?'Bonus practice':'Review more')+' ('+Math.min(HazzardReview.dailySize(),moreDue)+')</button> ':'';
         let nextNote='',mistakesBtn='';
        if(moreDue===0){
          const nextDue=HazzardReview.nextDueDate(items,officialReview);
          if(nextDue){
            const tomorrow=HazzardReview.plus(HazzardReview.day(),1);
            const label=nextDue===tomorrow?'tomorrow':nextDue.slice(8,10)+'.'+nextDue.slice(5,7)+'.'+nextDue.slice(0,4);
            nextNote='<p class="meta">Next scheduled review: '+label+'.</p>';
          }
        }
        const mistakesPool=officialReview?items.filter(item=>item.kind==='past'):items;
        const missedSet=new Set(HazzardReview.todaysMistakes(mistakesPool).map(currentId));
        if(todayMode){
          for(const item of list){
            const st=stateFor(item);
            if(st.checked&&!(item.accepted||[item.c]).includes(st.selected))missedSet.add(currentId(item.id));
          }
        }
        const todaysMistakeIds=[...missedSet];
        if(todaysMistakeIds.length){
          mistakesBtn='<button type="button"'+(todayMode?'':' class="primary"')+' data-mcq="review-todays-mistakes">Review mistakes ('+todaysMistakeIds.length+')</button> ';
        }
         const emptyHeading=todayMode?(reviewBatch?.extra?'Bonus practice complete':'Today questions complete'):(!list.length?'Nothing due today':'Review complete');
         if(todayMode&&reviewBatch?.extra)nextNote='<p class="meta">Today questions complete.</p>'+nextNote;
          content.innerHTML='<div class="practice-empty'+(todayMode?' today-complete':'')+'"><h2>'+emptyHeading+'</h2>'+nextNote+'<div class="practice-result-actions">'+moreBtn+mistakesBtn+(todayMode?'':'<a href="?chapter=bank&amp;browse=1">Browse questions</a>')+'</div></div>';
        if(todayMode){
          const next=document.createElement('a');next.className='primary';next.href='?tab=flashcards&order=due&daily=1';next.textContent='Continue today';
          content.querySelector('.practice-result-actions').prepend(next);
          HazzardFlashcards.dailyCards().then(ids=>{
            if(!next.isConnected)return;
            if(ids.length)next.textContent='Continue to flashcards ('+ids.length+')';
            else if(HazzardFlashcards.hookDue())next.textContent='Review memory hook';
            else{next.nextElementSibling?.classList.add('primary');next.remove();}
          }).catch(()=>{});
        }
        return;
      }
       if(redoMode&&!q){syncCompanionMetadata(null);content.innerHTML='<div class="practice-empty"><h2>No changed questions left to practice</h2><a href="?practice=1">Return to Practice</a></div>';return;}
       if(changedList){
         syncCompanionMetadata(null);
         content.innerHTML='<div class="mcq-saved-actions"><a class="primary" href="?chapter=bank&amp;redo='+encodeURIComponent(params.get('redo'))+'&amp;run=1">Practise changed questions ('+list.length+')</a></div><div data-collection-list="changed"></div>';
         renderCollectionRows(content,list);return;
       }
      if(!q){syncCompanionMetadata(null);const canClear=bankMode&&(filter!=='all'||topic!=='all'||year.length||level.length||quick!=='all'||missedOnly||savedOnly||sessionTopics||skipAnswered);content.innerHTML='<p>'+(answeredHidden()?'All matching questions are answered. Choose Sort by Source or Topic to see them.':missedOnly&&!flagsView&&!savedView&&filter==='all'&&topic==='all'&&!year.length&&!level.length?'Nothing missed yet. Questions you answer wrong collect here.':savedOnly&&!savedCount()?'Nothing saved yet. Questions you save collect here.':'No questions match these filters.')+'</p>'+(canClear?'<button type="button" data-mcq="clear-filters">Clear filters</button>':'')+(savedOnly&&!savedCount()?'<a href="?chapter=bank&amp;browse=1">Browse the question bank</a>':'')+(!bankMode&&!mockMode?'<button data-mcq="notes">Open chapter summary</button>':'');return;}
      if(mockMode&&paper.finished&&!reviewingPaper){syncCompanionMetadata(null);content.innerHTML=score(list);return;}
      pinnedQuestionId=q.id;
      if(!HazzardQuestionData.ready(q)){
        // Hydrating the same question is still the same visit.
        if(previousQuestionId===q.id){displayedQuestionId=q.id;notes.dirty=failedEditor?.querySelector('[data-error-rule]')||null;}
        syncCompanionMetadata(null);
        content.innerHTML='<p role="status">Loading question...</p>';
        HazzardQuestionData.hydrate([q]).then(()=>{if(turn===bodyTurn){render(true);if(restoringView)restoreScroll(resumePlace||viewState());}}).catch(error=>{
          if(turn!==bodyTurn)return;
          content.innerHTML='<p role="alert">'+escape(HazzardHealth.plain(error,'This question could not be opened. Reload the reader and try again.'))+'</p><button data-mcq="retry-body">Try again</button>';
        });return;
      }
      if(q.officialReference)evidence.questions[q.id]=q.officialReference;
      const targets=resolveReadingTargets(q);
      const state=stateFor(q),accepted=q.accepted||[q.c],mockUnscored=mockMode&&!isScoredMockQuestion(q),correct=!mockUnscored&&state.checked&&accepted.includes(state.selected),script=questionScript(q),letters=script.letters,order=optionOrder(q,bankMode);content.dataset.bankId=q.id;
      const savedArrival=arrivalId&&window.HazzardAnswerHighlights.items().some(m=>m.id===arrivalId&&m.questionId===q.id);
       const tableArrival=bankMode&&(params.get('savedTable')?.startsWith('table-')||location.hash.startsWith('#table-at-table-'))&&currentId(params.get('q'))===q.id;
      const paperReview=mockMode&&!!paper?.finished&&reviewingPaper;
      const shown=paperReview||(state.checked&&!timedRun());
      syncCompanionMetadata(shown?q:null);
      const lockOptions=paperReview||(state.checked&&!timedRun());
      const resultClass=mockUnscored?'':!state.checked?'wrong':correct?'correct':'wrong';
      const acceptedLabels=accepted.map(i=>letters[order.indexOf(i)]||String(order.indexOf(i)+1)).join(', ');
      const chosen=letters[order.indexOf(state.selected)];
      const resultMessage=(mockUnscored?'Not scored':!state.checked?'Unanswered':'You chose '+(chosen||'—'))+' · '+(accepted.length===1?'Correct answer: ':'Accepted answers: ')+acceptedLabels;
       const fixedSession=mockMode||redoMode||directoryRun||sessionIds!==null||!!sitting||savedOnly||params.has('weakDrill');
       const numerator=(position+1).toLocaleString('en-GB'),denominator=list.length.toLocaleString('en-GB');
       const navigatorLabel=fixedSession?numerator+' / '+denominator:'Question list';
       const navigatorName=fixedSession?'Question navigator, '+numerator+' of '+denominator:'Question list';
       const meter=savedOnly||redoMode?'<progress class="question-position" max="'+list.length+'" value="'+(position+1)+'" aria-label="Question position"></progress>':'';
        const navigator=reviewMode?'':weakTopic?'<span class="question-counter" aria-label="'+navigatorName+'">'+navigatorLabel+'</span>':meter+'<button type="button" class="question-counter" data-mcq="navigate" aria-label="'+navigatorName+'">'+navigatorLabel+'</button>';
        const shortSource=weakTopic&&q.kind==='past'&&q.examNumber&&/^\d{4}/.test(q.t)?q.t.slice(0,4)+' · Q'+q.examNumber:sourceLabel(q).replace(/ Q(?=\d+$)/,' · Q');
        const displayedChapter=weakTopic&&/^\d+$/.test(q.chapter)?'Ch. '+q.chapter:chapterLabel(q,chapterTitles);
       content.innerHTML=navigator+'<p class="meta mcq-topic-label"><span class="mcq-topic-text"><span class="'+(q.kind==='past'?'exam-badge':'mcq-practice-tag')+'">'+(escape(shortSource))+'</span>'+(displayedChapter?' · '+escape(displayedChapter):'')+'</span>'+'</p>'+(q.label&&q.kind==='past'&&(!mockMode||shown)?'<p class="mcq-source-note" role="note" hidden>'+sourceHTML(sourceTitle(q.label),questionScript({q:q.explanation}).lang==='he')+'</p>':'')+'<div class="mcq-stem mcq-mixed" tabindex="-1" dir="'+script.dir+'" lang="'+script.lang+'">'+stemHTML(q)+'</div>'+
        (state.previouslyMissed?'<p class="mcq-source-note">Previously missed. The choices have since changed.</p>':state.olderVersion?'<p class="mcq-source-note" role="note">Answered on an older version. Saved answer retained; answer again to check this version.</p>':'')+'<div class="mcq-confidence">'+revisionButtons(q)+'</div>'+revisionStatus()+
        (q.images||[]).map((url,i)=>questionImageHTML(url,i)).join('')+
        '<div class="mcq-options" role="group" aria-label="Answer options" dir="'+script.dir+'" lang="'+script.lang+'">'+order.map((i,display)=>'<div class="mcq-option-row'+(crossed.has(q.id,i)?' is-crossed':'')+'"><button class="mcq-option '+(state.checked&&state.selected===i?'selected ':'')+(shown&&accepted.includes(i)?'correct ':'')+(shown&&state.checked&&state.selected===i&&!accepted.includes(i)?'wrong':'')+'" data-option="'+i+'" aria-pressed="'+(state.checked&&state.selected===i)+'" aria-describedby="mcq-option-note-'+q.id+'-'+i+'" '+(lockOptions?'disabled':'')+'><span class="mcq-choice-id"><span class="mcq-letter" aria-hidden="true">'+(letters[display]||String(display+1))+'</span>'+(shown&&(accepted.includes(i)||(state.checked&&state.selected===i))?'<span class="mcq-answer-mark" aria-hidden="true">'+(accepted.includes(i)?'✓':'✕')+'</span>':'')+'</span><span class="mcq-option-note" id="mcq-option-note-'+q.id+'-'+i+'" hidden>Option '+(letters[display]||String(display+1))+(crossed.has(q.id,i)?', crossed out':'')+(shown&&accepted.includes(i)?(state.checked&&state.selected===i?', your choice, the answer':', the answer'):shown&&state.checked&&state.selected===i?', your choice, wrong':'')+'</span><span class="mcq-mixed" dir="auto" lang="'+questionScript({q:q.o[i]}).lang+'">'+rich(q.o[i])+'</span></button><button type="button" class="mcq-cross" title="Cross out or restore this option" data-cross="'+i+'" aria-pressed="'+crossed.has(q.id,i)+'" aria-label="'+(crossed.has(q.id,i)?'Restore':'Cross out')+' option '+(letters[display]||String(display+1))+'" '+(lockOptions?'hidden':'')+' ><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8"/><path d="M6.4 17.6 17.6 6.4"/></svg></button></div>').join('')+'</div>'+
          (state.checked&&!host.classList.contains('mcq-bank')&&!mockMode&&!reviewMode?'<button class="mcq-pill" data-mcq="next-unanswered" '+(!list.some((other,i)=>i!==position&&!stateFor(other).checked)?'disabled':'')+'>Next unanswered</button>':'')+
          '<div class="mcq-actions"><button class="mcq-pill" data-mcq="prev" '+(position===0?'disabled':'')+'>Prev</button><button class="mcq-pill" data-mcq="next" '+((reviewMode&&!state.checked||!weakTopic&&!mockMode&&!reviewMode&&nextPosition(list)<0||weakTopic&&position===list.length-1&&!state.checked)?'disabled':'')+'>'+((mockMode||weakTopic)&&position===list.length-1?(paperReview?'Back to score':'Finish'):'Next')+'</button></div>'+
        (shown?'<p class="mcq-result'+(resultClass?' '+resultClass:'')+'" dir="ltr" lang="en" role="status">'+resultMessage+'</p>'+(q.kind==='past'&&order.some((n,i)=>n!==i)?'<p class="mcq-source-note mcq-official-order" dir="auto">'+(questionScript({q:q.explanation}).lang==='he'?'האפשרויות עורבבו. התשובה לפי הסדר המקורי: ':'Options shuffled. Official paper order: answer ')+accepted.map(i=>letters[i]).join(', ')+'</p>':'')+(q.label&&q.kind!=='past'?'<p class="mcq-source-note" data-answer-citation role="note">'+sourceHTML(sourceTitle(q.label),questionScript({q:q.explanation}).lang==='he')+'</p>':''):state.checked?'<p class="meta mcq-result-saved" role="status">Answer saved. You can change it until the paper ends.</p>':'')+((shown||savedArrival||tableArrival)?'<section class="mcq-explanation" dir="auto" lang="'+questionScript({q:q.explanation}).lang+'"><div class="mcq-mixed" dir="auto">'+explanationHTML(q,order)+'</div>'+explanationReviewHTML(q)+'</section>':'')+(shown||savedArrival||tableArrival?citationHTML(q):'')+(!timedRun()?notes.html(q,atErrorNote(q)):'');
      if(controller.active&&!host.hidden){
        displayedQuestionId=q.id;
        if(previousQuestionId===q.id&&failedEditor?.dataset.errorLog===q.id){
          content.querySelector('[data-error-log]')?.replaceWith(failedEditor);
          notes.dirty=failedEditor.querySelector('[data-error-rule]');
        }else if(failedNotes.get(q.id)){
          notes.dirty=content.querySelector('[data-error-rule]');
        }else if(previousQuestionId!==q.id)clearFailedErrorNote(q.id);
      }
      for(const image of content.querySelectorAll('img'))image.onerror=()=>{image.parentElement.replaceWith(Object.assign(document.createElement('p'),{textContent:'Question image unavailable. Reconnect to finish downloading the reader.'}));for(const b of content.querySelectorAll('[data-option]'))b.disabled=true;};
      sourceLine(content,targets);
      if(shown||savedArrival||tableArrival){const section=content.querySelector('.mcq-explanation');answerOverview(section,q,order,accepted);summaryPassage(section,targets?.studyHref);}
       if((state.checked||savedArrival)&&!mockMode)window.HazzardAnswerHighlights?.attach(content.querySelector('.mcq-explanation'),q,order);
       window.HazzardTables?.question(content,q);
        restoreSourceLink(content,q);
      const query=params.get('findText');
      if(!arrivalShown&&query&&currentId(params.get('q')||'')===q.id)arrivalShown=HazzardQuestionSearch.land(content,query);
      if(!arrivalShown&&atErrorNote(q)){
        const note=content.querySelector('[data-error-log]');
        if(note){arrivalShown=true;requestAnimationFrame(()=>note.scrollIntoView({block:'center'}));}
      }
      if(savedArrival&&!arrivalShown){
        const mark=content.querySelector('[data-answer-highlight="'+CSS.escape(arrivalId)+'"]');
        if(mark){arrivalShown=true;requestAnimationFrame(()=>{
          if(!mark.isConnected)return;revealAnswerMark(mark);mark.scrollIntoView({block:'center'});mark.classList.add('notebook-arrival-fallback');
           host.addEventListener('pointerdown',()=>mark.classList.remove('notebook-arrival-fallback'),{once:true,signal:lifetime.signal});
        });}
      }
      if(shown){
         const runLawLinks=()=>{
           if(lifetime.signal.aborted||content.dataset.bankId!==q.id||!window.HazzardLawCards?.questionLinks)return;
           Promise.resolve(HazzardLawCards.questionLinks(content,q.id,q,mockMode)).then(()=>{
             if(lifetime.signal.aborted||content.dataset.bankId!==q.id)return;
             enhanceCardReadingLinks(content,q);
             restoreSourceLink(content,q);
           });
         };
        if(window.HazzardLawCards?.questionLinks)runLawLinks();
        else window.HazzardLoadScript?.('js/law-cards.js').then(runLawLinks).catch(()=>{});

      }
      dockActions(host);
      saveView();
    }
    function builderPool(includeHidden=false,forPaper=false,status=mockStatus){
      const statusOK=builderStatus(forPaper,status),badFlags=badItems();
      // A tutor session can revisit saved questions that are not eligible for a scored paper.
      if(mockTiming!=='timed'&&['review','missed','unanswered'].includes(status)){
        return items.filter(q=>statusOK(q)&&!q.retired&&!badFlags[currentId(q.id)]?.bad&&!excluded(q.id)&&(includeHidden||!standoutHidden(q.id))&&
          (testTrack==='both'||(testTrack==='Basic'?q.kind==='past'&&q.t.endsWith('-Basic'):!q.t.endsWith('-Basic')))&&(q.kind!=='past'||matchesYear(q,settings.year)));
      }
      const chapters=new Set(settings.chapters||[]),topics=new Set(settings.topics||topicChoicesOf(settings.topic));
      const inGroup=q=>settings.groupBy==='chapter'?(!chapters.size||chapters.has(String(q.chapter))):(!topics.size||membership(q).some(id=>topics.has(String(id))&&!flagged(q,'topic:'+id)));
      return [...new Map(items.filter(q=>statusOK(q)&&!q.retired&&!badFlags[currentId(q.id)]?.bad&&!excluded(q.id)&&(includeHidden||!standoutHidden(q.id))&&testEligible(q,testTrack)&&!isAnnulledOfficial(q)&&(!generated(q)||generatedSelected)&&(!drillTier(q)||drillSelected)&&(status!=='area'||inGroup(q))&&(testTrack==='both'||(testTrack==='Basic'?q.kind==='past'&&q.t.endsWith('-Basic'):!q.t.endsWith('-Basic')))&&!flagged(q,'mock')&&(drillTier(q)?drillSelected&&!flagged(q,'source:practice')&&!topicsHidden(q):(articleSelected&&articleIds.has(q.id)&&!topicsHidden(q)||(generated(q)?generatedSelected:settings.sources.includes(q.kind))&&!flagged(q,'source:'+q.kind)||lawSelected()&&lawIds.has(q.id)&&!flagged(q,'source:law')&&!topicsHidden(q)))&&(q.kind!=='past'||matchesYear(q,settings.year))).map(q=>[q.id,q])).values()];
    }
    async function showNavigator(list){
      if(!list.length)return;
      const dialog=document.createElement('dialog');
      dialog.className='question-navigator';dialog.setAttribute('aria-label','Question navigator');
      host.append(dialog);
      const jumpTo=index=>{
        if(!Number.isInteger(index)||index<0||index>=list.length)return;
        dialog.close();flushErrorRule();position=index;
        if(reviewMode){
          const batchIndex=reviewBatch.ids.findIndex(id=>currentId(id)===list[index].id);
          rememberReviewPosition(batchIndex<0?reviewBatch.ids.length:batchIndex);
        }
        if(mockMode&&!paper.finished)save();
        if(bankMode&&!reviewMode)pinnedQuestionId=list[index].id;
        render();saveView();host.scrollTop=0;
        host.querySelector('.mcq-stem')?.focus({preventScroll:true});
      };
      dialog.innerHTML='<div class="navigator-title"><h2>Question list</h2><button type="button" data-close>Close</button></div><div class="session-question-list"></div>';
      const rows=dialog.lastElementChild;
      const append=async start=>{
        const batch=list.slice(start,start+24);
        try{await HazzardPracticeDirectory.fullStems(batch);}catch{}
        if(!dialog.isConnected)return;
        rows.querySelector('[data-more]')?.remove();
        batch.forEach((q,offset)=>{
          const n=start+offset,answer=stateFor(q),row=document.createElement('button');
          row.dataset.jumpIndex=n;row.type='button';
          if(n===position)row.setAttribute('aria-current','step');
           const stem=document.createElement('span');stem.dir=questionScript(q).dir;stem.textContent=preview(plainText(q.q||sourceLabel(q)),90);
           HazzardChapterContent.isolateMixedText(stem);
           const number=document.createElement('strong');number.textContent=(n+1)+'.';
          const status=document.createElement('small');
          status.textContent=!answer.checked?'Not yet':timedRun()?'Answered':q.accepted.includes(answer.selected)?'Correct':'Wrong';
           row.append(number,stem,status);rows.append(row);
        });
        if(start+batch.length<list.length){
          const more=document.createElement('button');more.type='button';more.dataset.more='';more.textContent='More questions';
          more.onclick=()=>{more.disabled=true;append(start+batch.length);};rows.append(more);
        }
      };
      append(0);
      dialog.onclick=e=>{const b=e.target.closest('button');if(b?.hasAttribute('data-close'))dialog.close();else if(b?.hasAttribute('data-jump-index'))jumpTo(Number(b.dataset.jumpIndex));};
      dialog.onclose=()=>dialog.remove();dialog.showModal();dialog.querySelector('[aria-current]')?.focus();
    }
    function renderBuilder(){
      rememberBuilder();
      const openGroup=host.querySelector('[data-test-areas][open]');
      const scope=settings.groupBy||'topic',chapter=scope==='chapter';
      const selected=chapter?(settings.chapters||[]):(settings.topics||topicChoicesOf(settings.topic));
      const choices=chapter?[...bookChapters.map(c=>[String(c.chapter),c.title]),['law','Israeli law'],['articles','Required articles']]:topicChoices().filter(([id])=>!(window.HazzardPrivateBank?.extraTopicChoices?.()||[]).some(([extra])=>extra===id));
      const pool=onePerDecision(builderPool()), years=[...new Set(items.filter(q=>q.kind==='past').map(q=>q.t.slice(0,4)))].sort().reverse();
      const number=n=>n.toLocaleString('en-US');
      const chips=(label,attr,rows,active)=>'<div class="test-chips" role="group" aria-label="'+label+'">'+rows.map(([key,name])=>'<button type="button" '+attr+'="'+key+'" aria-pressed="'+(key===active)+'">'+name+'</button>').join('')+'</div>';
      const group=chapter?'chapters':'topics';
       const areas='<details data-test-areas'+(openGroup||!selected.length?' open':'')+'><summary>'+(!selected.length?'Choose '+group:selected.length+' '+group+' selected')+'</summary><div class="test-areas">'+choices.map(([id,name])=>'<label><input type="checkbox" data-select="mock-area" value="'+escape(id)+'" '+(selected.includes(id)?'checked':'')+'><span dir="auto">'+escape(name)+'</span></label>').join('')+'</div></details>';
         const resume=paper?'<section class="previous-test"><h2>'+(paper.finished?'Previous test result':'Resume previous test')+'</h2><p>'+paper.ids.length+' questions · '+(HazzardPlan.timer?.(HazzardPlan.paperId(paper.ids))?'Timed':'Tutor')+' · '+testAnswerCount(paper)+' answered</p><button type="button" class="test-outline" data-mcq="resume">'+(paper.finished?'View result':'Resume test')+'</button></section>':'';
      if(builderStep===1){
        const eligible=builderPool(false,true,'all');
        const rows=Object.entries(poolNames).map(([key,label])=>{
           const count=key==='area'?'':number(onePerDecision(key==='all'?eligible:builderPool(false,false,key)).length);
           return '<button type="button" class="test-pool-row" data-mock-status="'+key+'">'+HazzardIcon(({review:'bookmark',missed:'missed',area:'book'})[key]||'question')+'<strong>'+label+'</strong>'+(count?'<small>'+count+'</small>':'')+'</button>';
        }).join('');
        host.innerHTML='<div class="mcq-page mock-builder"><h2>What to practise</h2><div class="test-pool-list">'+rows+'</div>'+resume+'</div>';return;
      }
        const sourceOptions=sourceChoices();
        const sources=sourceOptions.filter(([id])=>id==='law'?lawSelected():id==='articles'?articleSelected:id==='drill'?drillSelected:id==='practice'?generatedSelected:settings.sources.includes(id)).map(([,label])=>label);
        const showSkip=mockStatus==='review'||mockStatus==='area';
        const effective=[...(sources.length===sourceOptions.length?[]:[sources.join(', ')||'No sources selected']),settings.year.join(', ')].filter(Boolean).join(' · ');
       host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page mock-builder"><button type="button" class="test-outline" data-test-pools>'+HazzardIcon('list')+(mockStatus==='all'?'Question pool':poolNames[mockStatus])+' · Change</button>'+
        (mockStatus==='area'?chips('Choose material','data-test-group',[['topic','Topics'],['chapter','Chapters']],scope)+areas:'')+
         '<h2><label for="testQuestionCount">Number of questions</label></h2><input id="testQuestionCount" type="number" inputmode="numeric" min="1" max="100" required value="'+settings.length+'">'+
        '<h2>Mode</h2>'+chips('Test mode','data-mock-timing',[['untimed','Tutor'],['timed','Timed']],mockTiming)+
         '<h2>Track</h2>'+chips('Exam track','data-test-track',[['both','Both'],['Subspec','Subspecialty'],['Basic','Basic track']],testTrack)+
         '<details class="mock-extra"'+(builderMoreOpen?' open':'')+'><summary>More options</summary>'+
        chips('Question order','data-test-order',[['shuffled','Shuffle'],['source','Source order']],testOrder)+
         (showSkip?'<label class="test-skip"><input type="checkbox" data-test-skip '+(skipTestAnswered?'checked':'')+'><span>Skip answered</span></label>':'')+
        '<h3>Sources</h3><div class="test-chips" role="group" aria-label="Sources">'+sourceChoices().map(([id,label])=>'<button type="button" data-source="'+id+'" aria-pressed="'+(id==='law'?lawSelected():id==='articles'?articleSelected:id==='drill'?drillSelected:id==='practice'?generatedSelected:settings.sources.includes(id))+'">'+label+'</button>').join('')+'</div>'+
        multiSelection('mock-year',settings.year,[['all','All years'],...years.map(y=>[y,y])],'Past-exam year')+'</details>'+
          storageAlertHTML()+(effective?'<p class="test-selection" role="status">'+escape(effective)+'</p>':'')+'<div class="mock-builder-actions">'+
         (mockStatus==='area'&&!selected.length?'<p>Choose a topic or chapter to start.</p>':
           '<button data-mcq="start" class="primary" '+(!pool.length?'disabled':'')+'>'+(pool.length?'Start test ('+Math.min(settings.length,pool.length)+')':'No matching questions')+'</button>')+'</div>'+resume+'</div>';
    }
    function newPaper(){
      const chosen=onePerDecision(testOrder==='shuffled'?shuffle(builderPool()):builderPool()).slice(0,settings.length);if(!chosen.length)return;
      if(mockTiming!=='timed'&&['review','missed','unanswered'].includes(mockStatus)){
        HazzardRouter.go(sessionURL(chosen.map(q=>q.id))+'&retry=1&from=tutor');return;
      }
      reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;
       paper={startedAt:Date.now(),track:testTrack,size:settings.length,ids:chosen.map(q=>q.id),answers:{},finished:false,retry:false,position:0,at:Date.now()};position=0;paperPending=true;save();
       if(paperPending){render();return;}
      if(mockTiming==='timed')try{HazzardPlan.startTimer(HazzardPlan.paperId(paper.ids),paper.ids.length,testTrack==='Basic'?HazzardPlan.BASIC_PACE:HazzardPlan.SUBSPEC_PACE);}catch{storageError='The paper clock could not start. The paper is untimed.';}
       const url=new URL(location.href);url.searchParams.delete('n');url.searchParams.set('run','1');
       HazzardRouter.go(url,{state:{mcqReviewingPaper:false}});
    }
    async function load(){
      if(busy)return;busy=true;host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="status">Loading questions…</p></div>';
      try{
        if(conceptsMode||conceptCardId){
          await loadAliases();
          if(lifetime.signal.aborted)return;
          loaded=true;
          render();
          return;
        }
         if(weakTopic)await loadAliases();else await migrateSaved();
        if(lifetime.signal.aborted)return;
        let toc,fullRefs=null;
        const lawChapter=chapter==='law',articleChapter=chapter==='articles';
        const chapterData=/^\d+$/.test(chapter)&&window.HazzardHomeSummary?await HazzardEvidence.forChapter(chapter):null;
        const compactBank=(bankMode||lawChapter||articleChapter)&&window.HazzardHomeSummary;
        const chapterIds=chapterData?.currentChapters?.[chapter];
        if(chapterIds||compactBank){
          const [context,,refs]=await Promise.all([HazzardStudyHome.reviewContext(),(lawChapter||articleChapter)?loadAliases():null,todayMode?HazzardEvidence.references():null]);
          fullRefs=refs;
          ({toc,topics,collections}=context);
          if(lawChapter){
            const lawSet=new Set(collections.israeliLawEthics.ids);
            items=context.catalog.filter(q=>q.chapter==='law'||lawSet.has(q.id));
          }else if(articleChapter){
            const artSet=new Set(collections.suppliedArticles?.ids||[]);
            items=context.catalog.filter(q=>artSet.has(q.id));
          }else{
            const assigned=chapterIds&&new Set(chapterIds);
            items=assigned?context.catalog.filter(q=>assigned.has(q.id)||q.chapter===chapter):context.catalog;
          }
          // Each hydrated official item carries the same bibliography as the full reference map.
          evidence={study:context.evidence.study,studyPassages:context.evidence.studyPassages||{},questions:{...chapterData?.questions}};
        }else if(reviewMode){
          [toc,topics,collections,items,evidence]=await Promise.all([json('data/mcq/hazzard8e-toc.json'),json('data/mcq/topics.json'),json('data/mcq/collections.json'),HazzardStudyHome.catalog(),HazzardEvidence.preload(),loadAliases()]);
          if(todayMode)fullRefs=await HazzardEvidence.references();
          if(window.HazzardHomeSummary)try{const ctx=await HazzardStudyHome.reviewContext();if(ctx?.evidence?.studyPassages)evidence.studyPassages=ctx.evidence.studyPassages;}catch{}
        }else{
          [,toc,topics,collections]=await preload();
          evidence=await HazzardEvidence.load();
          if(window.HazzardHomeSummary)try{const ctx=await HazzardStudyHome.reviewContext();if(ctx?.evidence?.studyPassages)evidence.studyPassages=ctx.evidence.studyPassages;}catch{}
        }
        if(mockMode)topics=topics.map(topicName);
        bookChapters=toc.chapters;
        chapterTitles=Object.fromEntries(bookChapters.map(c=>[c.chapter,c.title]));
        const studyOnly=!!evidence.study[chapter]?.studyOnly;
        if(!chapterIds&&!compactBank&&!reviewMode)[items]=await Promise.all([studyOnly||readOnlyChapter?Promise.resolve([]):(bankMode||mockMode||lawChapter||/^\d+$/.test(chapter)?HazzardQuestionData.catalog():json('data/mcq/'+chapter+'.json')),loadAliases()]);
        if(!chapterIds&&!compactBank&&!bankMode&&!mockMode){const all=await HazzardQuestionData.catalog(),canonical=new Map(all.map(q=>[q.id,q])),lawSet=lawChapter?new Set(collections.israeliLawEthics.ids):null;items=lawChapter?all.filter(q=>String(q.chapter)==='law'||lawSet.has(q.id)):/^\d+$/.test(chapter)?all.filter(q=>String(q.chapter)===chapter):items.map(q=>canonical.get(q.id)||q);}
        if(!chapterIds&&!compactBank&&(evidence.study[chapter]||readOnlyChapter)){
          const ids=new Set(HazzardEvidence.studyIds(evidence,chapter)),all=await HazzardQuestionData.catalog();
          items=[...new Map([...all.filter(q=>ids.has(q.id)||drillTier(q)&&String(q.chapter)===chapter),...items.filter(q=>q.kind==='practice'&&(!q.sourceChecked||String(q.chapter)===chapter))].map(q=>[q.id,q])).values()];
        }
         if(redoMode||listTab){
           const entries=await HazzardChanged.load(),savedAnswers=HazzardChanged.answers();
           const eligible=new Set(items.filter(q=>q.content_changed&&!q.retired&&!excluded(q.id)&&!bad(q.id)&&!standoutHidden(q.id)).map(q=>q.id));
           const pending=optional=>HazzardChanged.pending(entries,savedAnswers,optional).map(q=>q.id);
           changedIds=pending(false).filter(id=>eligible.has(id));
           optionalChangedIds=pending(true).filter(id=>eligible.has(id));
           if(redoMode)redoIds=new Set(pending(params.get('redo')==='optional'));
         }
        if(reviewMode){
           reviewBatch=HazzardReview.todayBatch(items,officialReview);
           if(bonusMode){
             const saved=history.state?.bonusBatch;
             reviewBatch=saved?.day===HazzardReview.day()?saved:{...(reviewBatch.extra?reviewBatch:HazzardReview.nextBatch(items,officialReview)),extra:true};
           }else if(todayMode&&reviewBatch.extra)reviewBatch={...reviewBatch,ids:[],position:0,extra:false};
          if(!todayMode)HazzardReview.rememberToday(reviewBatch);
          if(todayMode){
            const today=HazzardReview.day();
             const entry=history.state?.todaySession;
             const savedToday=entry?.day===today?entry:bonusMode?null:readCursors().today;
             if(savedToday?.day===today&&Array.isArray(savedToday.newIds)){
               todayActive=savedToday.activeId===undefined?history.state?.reviewView?.id:savedToday.activeId;
              todayNewIds=savedToday.newIds.map(currentId);
              for(const [id,at] of Object.entries(savedToday.misses||{})){
                if(Number.isFinite(at))todayMisses.set(currentId(id),at);
              }
              for(const [id,ans] of Object.entries(savedToday.answers||{})){
                if(!ans||!Number.isFinite(ans.at))continue;
                todayNewAnswers.set(currentId(id),ans);
                // Before session ownership was recorded, these history entries were local attempts only.
                if(!savedToday.misses&&ans.checked)todayMisses.set(currentId(id),ans.at);
              }
              const shared=readStore().answers;
              reconcileTodayAnswers(id=>shared[id]);
              persistTodaySession();
            }else{
              const {byId,candidates:pool,quota}=todayQuestions(items,reviewBatch);
              const yieldCount=Object.create(null);
              for(const [qid,entry] of Object.entries(fullRefs?.questions||{})){
                if(Number(String(entry.sitting||'').slice(0,4))>=2023){
                  const qObj=byId.get(currentId(qid));
                  const chs=entry.chapters?.length?entry.chapters.map(String):entry.bankChapter?[String(entry.bankChapter)]:(qObj?.chapter!=null?[String(qObj.chapter)]:[]);
                  for(const ch of new Set(chs))yieldCount[ch]=(yieldCount[ch]||0)+1;
                }
              }
              const months=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
              const chNum=ch=>/^\d+$/.test(ch)?Number(ch):9999;
              const candidates=pool.map(q=>{
                const entry=fullRefs?.questions?.[q.id]||fullRefs?.questions?.[currentId(q.id)];
                const chs=entry?.chapters?.length?entry.chapters.map(String):entry.bankChapter?[String(entry.bankChapter)]:(q.chapter!=null?[String(q.chapter)]:['']);
                let bestCh=chs[0]??'',bestYield=yieldCount[bestCh]||0;
                for(const ch of chs){
                  const y=yieldCount[ch]||0;
                  if(y>bestYield||(y===bestYield&&(chNum(ch)<chNum(bestCh)||(chNum(ch)===chNum(bestCh)&&ch.localeCompare(bestCh)<0)))){bestCh=ch;bestYield=y;}
                }
                const sit=entry?.sitting||String(q.t||'').replace(/-Subspec$/,'');
                const [yr,mo]=sit.split('-');
                const sitScore=(Number(yr)||0)*100+(months.indexOf(mo)+1);
                const isBasic=Number(String(q.t||'').endsWith('-Basic'));
                return {q,bestCh,yield:bestYield,sitScore,isBasic,examNumber:q.examNumber||0};
              }).sort((a,b)=>(b.yield-a.yield)||(chNum(a.bestCh)-chNum(b.bestCh))||a.bestCh.localeCompare(b.bestCh)||(b.sitScore-a.sitScore)||(a.isBasic-b.isBasic)||(a.examNumber-b.examNumber));
              todayNewIds=candidates.slice(0,quota).map(x=>currentId(x.q.id));
              reconcileTodayAnswers(id=>readStore().answers[id]);
              persistTodaySession();
            }
          }
           if(todayMode)rememberReviewBatch();
          position=reviewDisplayPosition();
        }
         if(browsing||directoryPick||directoryRun){
          const badFlags=badItems();
          const candidates=HazzardPracticeDirectory.ordered(items.filter(q=>!q.retired&&!excluded(q.id)&&!standoutHidden(q.id)&&!badFlags[q.id]?.bad&&!flagged(q,'chapter:'+chapter)));
          HazzardPracticeDirectory.addStems(candidates,chapterData?.directoryStems);
          if(lifetime.signal.aborted)return;
          if(browsing){
            loaded=true;host.classList.add('is-directory');onHeader?.(bankMode?'Questions':null,false);
               let resumeTest=false;
               try{const attempt=readPaper()?.paper;resumeTest=!!attempt&&!attempt.finished&&hasTestAnswers(attempt);}catch{}
               directoryRemember=HazzardPracticeDirectory.mount(host,candidates,{chapter,answers,saved:readSaved(),topics,signal:lifetime.signal,resumeId:candidates.some(q=>q.id===resumePlace?.id)?resumePlace.id:null,resumeTest});
            search.restore();return;
          }
          if(params.get('term'))await HazzardPracticeDirectory.prepareSearch(candidates,params.get('term'));
           if(directoryRun){
             const prior=history.state?.directorySession;
             if(prior){
               const byId=new Map(candidates.map(q=>[q.id,q]));
               directoryRows=prior.map(id=>byId.get(id)).filter(Boolean);
             }else{
               const selection=Object.fromEntries(params);
               directoryRows=HazzardPracticeDirectory.selected(candidates,selection,answers,readSaved(),HazzardReview.read().items);
               history.replaceState({...history.state,directorySession:directoryRows.map(q=>q.id)},'');
             }
           }else directoryRows=HazzardPracticeDirectory.matches(candidates,params.get('kind')||'past',params.get('term')||'');
        }
        lawIds=new Set(collections.israeliLawEthics.ids);articleIds=new Set(collections.suppliedArticles?.ids||[]);
        const n=params.get('n');
        const explicitBuilder=mockMode&&(n==='builder'||validTestLength(Number(n)));
        if(mockMode){
          if(storageError)throw Error(storageError);
           if(builderStep===1&&n&&validTestLength(Number(n)))settings.length=Number(n);
          building=explicitBuilder||!paper||!(n==='resume'||params.get('run')==='1');
          const available=new Set(items.map(q=>q.id));if(paper&&!paper.ids.every(id=>available.has(currentId(id)))){building=true;storageError='Some saved paper questions are unavailable in this release. Start a new paper.';}
        }
         if(mockMode&&!explicitBuilder&&params.get('run')!=='1'&&history.state?.mcqMockView){building=history.state.mcqMockView.building;articleSelected=history.state.mcqMockView.articleSelected;}
        let view=history.state?.mcqView;
        const rawTarget=!mockMode&&!reviewMode?new URL(location.href).searchParams.get('q'):null;
        const snapMcq=history.state?.hazzardSnapshot?.mcq;
        const snapMatchesTarget=!rawTarget||(snapMcq?.id&&currentId(snapMcq.id)===currentId(rawTarget));
        const tabVisit=(history.state?.hazzardTabReturn?history.state.hazzardPracticeTab:null)||(snapMcq&&!snapMcq.browsing&&snapMatchesTarget?snapMcq:null);
        const target=!mockMode&&!reviewMode&&!tabVisit&&!(history.state?.hazzardTabReturn&&view?.id)?rawTarget:null;
        if(bankMode&&!reviewMode&&!redoMode&&!specialScope()&&!freshCollection&&!location.hash){
          // The browser may restore a question URL before its history entry.
          // Reuse its saved view only when it belongs to this exact question.
          const directQuestion=target&&[...params.keys()].every(key=>key==='chapter'||key==='q');
          if((!view&&!target)||directQuestion){
            try{
              const saved=HazzardStorage.readProtected(VIEW_KEY,()=>null);
              if(!target)view=saved;
              else if(validView(saved)&&currentId(saved.id)===currentId(target)){
                if(!validView(view)||currentId(view.id)!==currentId(target))view=saved;
                keepReloadPosition=true;
              }
            }catch{notice='Saved question position could not be read.';}
          }
        }
        const explicitMissed=bankMode&&location.hash==='#missed'&&new URL(location.href).searchParams.get('practiceResume')!=='1';
        const samePlace=!reviewMode&&!specialScope()&&!freshCollection&&!explicitMissed&&!explicitBuilder&&!new URL(location.href).searchParams.has('statsFilter')&&!target&&resumePlace&&resumePlace.screen===practiceScreen();
        if(history.state?.hazzardFreshAttempt&&!weakTopic){
          crossed.clear();
          history.replaceState({...history.state,hazzardFreshAttempt:false},'');
        }
        if(samePlace){
          if(resumePlace.screen==='missed'){try{view=JSON.parse(localStorage.getItem(VIEW_KEY));}catch{view=null;}}
          if(resumePlace.screen==='bank'){
            if(['all','weak','unanswered','missed','unsure'].includes(resumePlace.quick))quick=resumePlace.quick;
            if(typeof resumePlace.skipAnswered==='boolean')skipAnswered=resumePlace.skipAnswered;
            if(typeof resumePlace.bankFiltersOpen==='boolean')bankFiltersOpen=resumePlace.bankFiltersOpen;
            if(Array.isArray(resumePlace.sessionTopics))sessionTopics=resumePlace.sessionTopics;
          }
          if(resumePlace.view&&!reviewMode&&!redoMode)view=resumePlace.view;
          // The current adjudicated queue takes precedence over a saved release's queue.
          if(resumePlace.missedIds)missedIds=new Set(resumePlace.missedIds.map(currentId));
          for(const[id,a]of Object.entries(resumePlace.retryAnswers||{}))retryAnswers.set(currentId(id),a);
           if(mockMode){if(params.get('run')!=='1')building=!!resumePlace.building;articleSelected=!!resumePlace.articleSelected;}
        }
        const statsFilter=new URL(location.href).searchParams.get('statsFilter');
        const sameTarget=target&&validView(view)&&currentId(view.id)===currentId(target);
        const restored=!specialScope()&&!freshCollection&&!explicitMissed&&!statsFilter&&(!target||sameTarget)&&restoreView(view);
        if(freshCollection){filter=['past','practice','all','law','articles','drill'].includes(initialSource)?initialSource:'all';topic='all';sessionTopics=null;year=[];level=[];missedOnly=flagsView=savedView=savedOnly=false;missedIds=null;position=0;}
        if(explicitMissed){track=activeTrack='both';filter=topic='all';sessionTopics=null;year=[];level=[];missedOnly=true;flagsView=savedView=savedOnly=false;missedIds=null;position=0;}
        if(savedOnly){track=activeTrack='both';filter=topic='all';sessionTopics=null;year=[];level=[];quick='all';quickIds=null;sort='source';missedOnly=flagsView=savedView=false;position=0;}
        if(statsFilter){
          if(params.get('focus')==='weak'){
            track=activeTrack='Subspec';
            filter='past';
            sessionTopics=['law','articles'].includes(statsFilter)?[statsFilter]:null;
            topic=/^\d+$/.test(statsFilter)?statsFilter:'all';
          }else{
            track=activeTrack='both';
            filter=['past','law','articles'].includes(statsFilter)?statsFilter:'all';
            sessionTopics=null;
            topic=/^\d+$/.test(statsFilter)?statsFilter:'all';
          }
          year=[];level=[];missedOnly=explicitMissed;flagsView=location.hash==='#flags';savedView=savedOnly=false;position=0;
        }
        if(sitting){if(!items.some(q=>q.kind==='past'&&q.t===sitting))throw Error('That sitting is unavailable.');filter='past';track=activeTrack=sitting.endsWith('-Basic')?'Basic':'Subspec';year=[];level=[];topic='all';sessionTopics=null;sort='source';missedOnly=flagsView=savedView=savedOnly=false;}
         if(sessionIds!==null){track=activeTrack='both';filter=topic='all';sessionTopics=null;year=[];level=[];sort='source';missedOnly=flagsView=savedView=savedOnly=false;}
         if(weakTopic){
           weakSession=HazzardMistakeCards.weakSession(params,sessionIds);
           if(!weakSession||params.has('weakRun')&&params.get('weakRun')!==weakSession.token){
             HazzardRouter.go('?stats=1#weak-spots',{replace:true});return;
           }
           sessionIds=weakSession.ids;
           for(const [id,answer] of Object.entries(weakSession.answers))retryAnswers.set(currentId(id),answer);
           const requested=Number(params.get('weakStep'))-1;
           position=Math.max(0,Math.min(visible().length-1,Number.isInteger(requested)&&requested>=0?requested:weakSession.resume));
           if(!params.has('weakStep')){
             HazzardRouter.commitUI(weakURL(0),{},true);
             for(let i=1;i<=position;i++)HazzardRouter.commitUI(weakURL(i),{},false);
           }
         }
        if(explicitMissed&&(statsFilter==='official-misses'||statsFilter==='past')){
          track=activeTrack='both';
          filter='all';
          sessionTopics=null;
          missedIds=new Set(await HazzardStats.officialMissedIds());
        }
        rebuildQuick();
        if(!restored)rebuildAnswered();
        if(bankMode&&!location.hash&&new URL(location.href).searchParams.get('practiceResume')==='1'){flagsView=savedView=savedOnly=missedOnly=false;if(!resumePlace){rebuildAnswered();answeredIds.delete(currentId(view?.id));const n=visible().findIndex(q=>q.id===view?.id);position=Math.max(0,n);}}
        if(samePlace&&resumePlace.id&&redoMode){const n=visible().findIndex(q=>q.id===resumePlace.id);if(n>=0)position=n;}
        const savedDrillState=savedOnly?history.state?.savedDrill:null;
        if(savedOnly){
          const savedTargetId=savedDrillState?.id||((samePlace||params.get('practiceResume')==='1'||keepReloadPosition)&&resumePlace?.screen==='saved-practice'?resumePlace.id:null);
          if(savedTargetId){const n=visible().findIndex(q=>q.id===currentId(savedTargetId));if(n>=0)position=n;}
        }
         const sessionKey=directoryRun?location.search:params.get('session');
          const sessionViewState=!weakTopic&&(directoryRun||sessionIds!==null)&&history.state?.sessionView?.sessionKey===sessionKey?history.state.sessionView:null;
         if(sessionViewState?.id){
          const n=visible().findIndex(q=>q.id===currentId(sessionViewState.id));
          if(n>=0){position=n;lastAnswer=sessionViewState.lastAnswer||null;}
          if(retrySession&&Array.isArray(sessionViewState.retryAnswers))for(const [id,a] of sessionViewState.retryAnswers)retryAnswers.set(currentId(id),a);
         }
         if(askedKey&&!sessionViewState?.id){
           const id=readCursors()[askedKey];
           const n=id?visible().findIndex(q=>q.id===currentId(id)):-1;
           if(n>=0)position=n;
         }
          if(!weakTopic&&!todayMode&&!askedSet&&(!explicitBuilder||tabVisit?.building)&&!(mockMode&&params.get('run')==='1'&&tabVisit?.building))restoreTabView(tabVisit);
         if(mockMode&&!building&&paper&&params.get('run')==='1'&&!reviewingPaper)position=paper.position;
        if(directoryPick&&target&&!directoryRows.some(q=>q.id===currentId(target))){
          host.innerHTML='<div class="mcq-page"><p>This question no longer matches the list.</p><a data-directory-back href="'+escape(directoryURL())+'">Return to questions</a></div>';return;
        }
        const first=target?items.find(q=>q.id===currentId(target)):visible()[position];
        if(first&&!(mockMode&&building))await HazzardQuestionData.hydrate([first]);
        loaded=true;restoringView=restored;search.restore();
        if(target && first?.retired){
          host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Retired practice question</h1><p role="note">This question has been retired.'+((()=>{try{return !!currentAnswers(readStore(false).answers)[currentId(first.id)];}catch{return true;}})()?' Your saved answers are kept.':'')+'</p><div class="mcq-stem" dir="auto">'+stemHTML(first)+'</div><a href="?chapter=bank">Open question bank</a></div>';
          attachUnavailableExplanation(first);
        }else if(target&&excluded(target)){
          host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Question search</h1><div class="mcq-question"><p role="note">'+EXCLUDED_NOTE+'</p>'+(first?'<div class="mcq-stem" dir="auto">'+stemHTML(first)+'</div>':'')+'<a href="?chapter=bank">Open question bank</a></div></div>';
          if(first)attachUnavailableExplanation(first);
        }else if(target&&!restored){
          if(first)jump(target);
          else host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Question unavailable</h1><p role="note">This question could not be found.</p><a href="?chapter=bank">Open question bank</a></div>';
        }
        else{
          const rv=reviewMode?history.state?.reviewView:null;
          const hasSnapScroll=snapMcq&&!snapMcq.browsing&&snapMatchesTarget&&Number.isFinite(snapMcq.scrollTop);
          if(rv&&visible()[position]?.id===rv.id){lastAnswer=rv.lastAnswer||null;restoringView=true;}
          if(sessionViewState&&Number.isFinite(sessionViewState.scroll))restoringView=true;
          if(savedDrillState&&Number.isFinite(savedDrillState.scroll))restoringView=true;
          if(samePlace||hasSnapScroll)restoringView=true;
          render();
          if(hasSnapScroll)restoreScroll({scroll:snapMcq.scrollTop});
          else if(samePlace)restoreScroll(resumePlace);
          else if(restored)restoreScroll(view);
          else if(restoringView&&rv)restoreScroll(rv);
          else if(restoringView&&sessionViewState&&Number.isFinite(sessionViewState.scroll))restoreScroll(sessionViewState);
          else if(restoringView&&savedDrillState&&Number.isFinite(savedDrillState.scroll))restoreScroll(savedDrillState);
        }
      }catch(error){host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+escape(HazzardHealth.plain(error,'Questions could not be loaded. Reload the reader and try again.'))+'</p><button data-mcq="load">Reload questions</button>'+(!bankMode&&!mockMode?' <button data-mcq="notes">'+(readOnlyChapter?'Book text':'Summary')+'</button>':'')+'</div>';}
      finally{busy=false;}
    }
    function commit(q,state,log){if(log)pendingLogs.set(q.id,log);state.at=Math.max(Date.now(),(answers.get(q.id)?.at||0)+1,(state.at||0)+1);answers.set(q.id,state);pending.set(q.id,state);if(missedOnly||retrySession)retryAnswers.set(q.id,state);if(mockMode){paper.answers[paperId(q)]=state;paperPending=true;}save();}
    listen(host,'scroll',()=>{clearTimeout(viewTimer);viewTimer=setTimeout(saveView,200);},{passive:true});
    for(const event of ['pointerdown','touchstart','wheel','keydown','click'])listen(host,event,()=>{keepReloadPosition=false;restoringView=false;restoredViewUnchanged=false;},{passive:true});
    listen(host,'click',event=>{if(!event.target.closest('[data-cross]'))queueMicrotask(saveView);});
     listen(host,'change',()=>queueMicrotask(saveView));
     listen(host,'toggle',event=>{
       if(event.target.matches('.mock-extra')&&event.target.isConnected){
         builderMoreOpen=event.target.open;rememberBuilder();
       }
     },{capture:true});
     listen(host,'input',event=>{
       if(event.target.id!=='testQuestionCount')return;
       const start=host.querySelector('[data-mcq="start"]');
       if(!start)return;
       const pool=onePerDecision(builderPool()).length,count=event.target.valueAsNumber;
       start.disabled=!event.target.validity.valid||!pool;
       start.textContent=!pool?'No matching questions':start.disabled?'Start test':'Start test ('+Math.min(count,pool)+')';
     });
    listen(window,'pagehide',()=>{flushErrorRule();saveView();});
    listen(document,'visibilitychange',()=>{if(document.hidden){flushErrorRule();saveView();}});
    listen(host,'submit',event=>{
      if(!event.target.matches('[data-jump-form]'))return;event.preventDefault();
      flushErrorRule();pinnedQuestionId=null;
      const form=new FormData(event.target),q=items.find(q=>q.kind==='past'&&q.t===form.get('sitting')&&q.examNumber===Number(form.get('number')||1));
      if(q){saveView();const url=new URL('?chapter=bank',location.href);url.searchParams.set('sitting',q.t);url.searchParams.set('q',q.id);HazzardRouter.go(url.href);}else event.target.querySelector('[data-jump-status]').textContent='No question with that sitting and number.';
    });
    listen(host,'change',event=>{
      if(event.target.id==='testQuestionCount'){
        if(event.target.validity.valid){settings.length=event.target.valueAsNumber;save();}
        return;
      }
      if(event.target.hasAttribute('data-test-skip')){skipTestAnswered=event.target.checked;render();return;}
      if(event.target.dataset.select==='mock-area'){
        const name=settings.groupBy==='chapter'?'chapters':'topics',id=event.target.value;
        const ids=new Set(settings[name]||(name==='topics'?topicChoicesOf(settings.topic):[]));
        if(event.target.checked)ids.add(id);else ids.delete(id);
        settings[name]=[...ids];if(name==='topics')settings.topic='all';
        save();renderBuilder();host.querySelector('[data-select="mock-area"][value="'+CSS.escape(id)+'"]')?.focus({preventScroll:true});return;
      }
      hiddenTarget=null;const name=event.target.dataset.select;if(!name)return;pinnedQuestionId=null;flushErrorRule();restoredViewUnchanged=false;lastAnswer=null;const value=event.target.value;
      if(name==='topic-category'||name==='topic'){
        const selected=sessionTopics||topicChoicesOf(topic),ids=name==='topic-category'?HazzardTopicCategories.find(c=>c.id===value).topics:[value];
        const next=value==='all'?[]:event.target.checked?[...new Set([...selected,...ids])]:selected.filter(t=>!ids.includes(t));
        const open=[...host.querySelectorAll('[data-topic-category][open]')].map(n=>n.dataset.topicCategory),y=host.scrollTop;
        // Collections cannot be encoded as numeric topic ids in the existing store.
        if(next.some(t=>!/^\d+$/.test(t)))sessionTopics=next;else{sessionTopics=null;topic=next;}
        position=0;rebuildAnswered();render();if(!sessionTopics)saveView();
        host.querySelector('[data-multi="topic"]').open=true;
        for(const id of open)host.querySelector('[data-topic-category="'+id+'"]').open=true;
        host.scrollTop=y;host.querySelector('[data-select="'+name+'"][value="'+value+'"]').focus({preventScroll:true});return;
      }
      if(name==='mock-topic'){settings.topic=value;save();render();return;}
      if(['topic','year','level','mock-year','mock-level'].includes(name)){
        const isMock=name.startsWith('mock-'),key=name==='topic'?'topic':name.endsWith('year')?'year':'level',previous=isMock?settings[key]:key==='topic'?topic:key==='year'?year:level;
        const selected=key==='topic'?topicChoicesOf(previous):choicesOf(previous),next=value==='all'?[]:event.target.checked?[...new Set([...selected,value])]:selected.filter(v=>v!==value);
        const y=host.scrollTop;
        if(isMock){settings[key]=next;save();}else{if(key==='topic')topic=next;else if(key==='year')year=next;else level=next;position=0;rebuildAnswered();}
        render();if(!isMock)saveView();host.querySelector('[data-multi="'+name+'"]').open=true;host.scrollTop=y;
        host.querySelector('[data-select="'+name+'"][value="'+value+'"]').focus({preventScroll:true});return;
      }
      if(name==='track'){
        track=activeTrack=value;level=[];
        const validYears=new Set(items.filter(q=>q.kind==='past'&&matchesTrack(q)).map(q=>q.t.slice(0,4)));
        year=choicesOf(year).filter(y=>validYears.has(y));
        position=0;rebuildAnswered();render();saveView();host.scrollTop=0;return;
      }
      if(name==='source'){
        filter=normalizeSource(value);level=[];
        if(!sourceHasPapers())year=[];
      }else if(name==='sort'){sort=value;if(sort==='shuffled'&&seed===undefined)seed=newSeed();}
      if(name==='source'||name==='sort'&&sort==='shuffled')rebuildAnswered();
      position=0;render();saveView();host.scrollTop=0;
    });
    listen(host,'click',event=>{
      const cardOrMistakeLink=event.target.closest('a[data-card-passage]');
      if(cardOrMistakeLink&&host.contains(cardOrMistakeLink)&&!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
        const url=new URL(cardOrMistakeLink.href,location.href);
        if(url.origin===location.origin){event.preventDefault();flushErrorRule();saveView();save();HazzardRouter.go(url.href);return;}
      }
      const link=event.target.closest('.mcq-citations a[href]:not(.study-abbr):not([data-card-passage]), .mcq-explanation a[href]:not(.study-abbr):not([data-card-passage])');
      if(link&&host.contains(link)&&!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
        const url=new URL(link.href,location.href),ch=url.searchParams.get('chapter');
        if(url.origin===location.origin&&ch&&/^(?:\d+s?|laws?|articles)$/.test(ch)){event.preventDefault();flushErrorRule();saveView();save();openPreview(url.href,host,link);return;}
      }
      const button=event.target.closest('button');if(!button||!host.contains(button)||button.disabled)return;
      const action=button.dataset.mcq;
      if(action==='navigate'){showNavigator(visible());return;}
      if(button.dataset.cross!==undefined){

        const row=button.closest('.mcq-option-row'),question=button.closest('[data-bank-id]');
        if(!row||!question||button.hidden||row.querySelector('[data-option]')?.disabled)return;
        crossHint(host);
        let marked;
        try{marked=crossed.toggle(question.dataset.bankId,Number(button.dataset.cross));}
        catch{notice='Crossed-out option could not be saved.';render();return;}
        row.classList.toggle('is-crossed',marked);button.setAttribute('aria-pressed',String(marked));{const note=row.querySelector('.mcq-option-note');if(note)note.textContent='Option '+row.querySelector('.mcq-letter').textContent+(marked?', crossed out':'');}
        button.setAttribute('aria-label',(marked?'Restore':'Cross out')+' option '+row.querySelector('.mcq-letter').textContent);
        return;
      }
      if(button.dataset.quick){clearFlagToast();changeQuick((missedOnly?'missed':quick)===button.dataset.quick?'all':button.dataset.quick);return;}
      if(action==='skip-answered'){skipAnswered=!skipAnswered;const y=host.scrollTop;render();host.scrollTop=y;host.querySelector('[data-mcq="skip-answered"]')?.focus({preventScroll:true});return;}
      if(action==='toggle-filters'){
        bankFiltersOpen=!bankFiltersOpen;button.setAttribute('aria-expanded',String(bankFiltersOpen));
        host.querySelector('#mcq-filter-panel').hidden=!bankFiltersOpen;return;
      }
      if(action==='toggle-saved-answers'){
        flushErrorRule();maskSavedAnswers=!maskSavedAnswers;savedRetryAnswers.clear();crossed.clear();
        const y=host.scrollTop;render();host.scrollTop=y;
        host.querySelector('[data-mcq="toggle-saved-answers"]')?.focus({preventScroll:true});
        return;
      }
       if(action==='review-more'&&reviewMode){
         flushErrorRule();pinnedQuestionId=null;crossed.clear();
         if(todayMode&&!bonusMode){HazzardRouter.go('?chapter=bank&review=1&today=1&bonus=1');return;}
         reviewBatch=HazzardReview.nextBatch(items,officialReview);
         if(bonusMode)reviewBatch.extra=true;
         rememberReviewBatch();
        position=reviewDisplayPosition();
        render();host.scrollTop=0;
        return;
      }
      if(action==='review-todays-mistakes'&&reviewMode){
        flushErrorRule();
        if(reviewBatch){
          const curList=visible();
          const idx=position>=curList.length?-1:reviewBatch.ids.findIndex(id=>currentId(id)===curList[position].id);
          const batchPos=position>=curList.length||idx<0?reviewBatch.ids.length:Math.max(0,idx);
          rememberReviewPosition(batchPos);
        }
        saveView();
        window.HazzardRouter?.saveCurrentSnapshot?.(location.href);
        pinnedQuestionId=null;crossed.clear();
        const mistakesPool=officialReview?items.filter(item=>item.kind==='past'):items;
        const mistakeIds=HazzardReview.todaysMistakes(mistakesPool);
        if(mistakeIds.length)HazzardRouter.go(sessionURL(mistakeIds)+'&retry=1');
        return;
      }
      restoredViewUnchanged=false;
      if(['flags','questions','saved','practice-saved','missed','reshuffle','next','prev','next-unanswered','notes'].includes(action)||button.dataset.savedTopic!==undefined){pinnedQuestionId=null;flushErrorRule();hiddenTarget=null;clearFlagToast();}
      if(!button.hasAttribute('data-revision')&&button.dataset.option===undefined&&button.dataset.cross===undefined&&button.dataset.image===undefined&&!['undo','unsure','save'].includes(action))lastAnswer=null;
      if(action==='missed-filters'){bankFiltersOpen=!bankFiltersOpen;render();host.querySelector('[data-mcq="missed-filters"]')?.focus({preventScroll:true});return;}
      if(action==='clear-filters'){pinnedQuestionId=null;flushErrorRule();filter='all';topic='all';year=[];level=[];quick='all';quickIds=null;missedOnly=false;missedIds=null;savedOnly=false;sessionTopics=null;skipAnswered=false;position=0;params.delete('statsFilter');rebuildAnswered();const url=new URL(location.href);url.hash='';for(const k of ['source','focus','quick','saved','q','statsFilter'])url.searchParams.delete(k);history.replaceState(history.state,'',url);render();saveView();host.scrollTop=0;return;}
      if(action==='notes'){controller.notes();return;}if(action==='retry-body'){render();return;}
      if(action==='retry-finish'){finishTimed();return;}if(action==='load'){load();return;}if(action==='save'){save();render();return;}
      if(action==='saved'){HazzardRouter.go('?chapter=bank#saved');return;}
      if(['flags','questions'].includes(action)){flagsView=action==='flags';savedView=action==='saved';missedOnly=false;if(action==='questions'){savedOnly=false;rebuildAnswered();}const url=new URL(location.href);url.hash=savedView?'saved':flagsView?'flags':'';url.searchParams.delete('q');url.searchParams.delete('saved');history.replaceState(history.state,'',url);render();host.scrollTop=0;return;}
      if(action==='practice-saved'&&listTab){HazzardRouter.go('?chapter=bank&saved=1');return;}
      if(action==='practice-saved'){savedOnly=true;savedView=flagsView=missedOnly=false;track=activeTrack='both';filter=topic='all';sessionTopics=null;year=[];level=[];quick='all';quickIds=null;sort='source';position=0;const url=new URL(location.href);url.hash='';url.searchParams.delete('q');url.searchParams.set('saved','1');history.replaceState(history.state,'',url);render();host.scrollTop=0;return;}
      if(button.dataset.savedTopic!==undefined){listTab='';savedOnly=savedView=flagsView=missedOnly=false;filter='all';sessionTopics=null;topic=[button.dataset.savedTopic];year=[];level=[];position=0;rebuildAnswered();const url=new URL(location.href);url.hash='';url.searchParams.delete('saved');url.searchParams.delete('q');history.replaceState(history.state,'',url);render();host.scrollTop=0;return;}
      if(button.dataset.unflagAnswer){changeAnswerFlag(button.dataset.unflagAnswer,Number(button.dataset.flagAt));return;}
      if(button.dataset.undoFlag){writeFlag({id:button.dataset.undoFlag},true);render();return;}
      if(action==='reshuffle'){preferredVariant=null;seed=newSeed(seed);rebuildAnswered();position=0;render();host.scrollTop=0;host.querySelector('[data-mcq="reshuffle"]')?.focus({preventScroll:true});return;}
      if(action==='missed'){missedOnly=!missedOnly;if(missedOnly)crossed.clear();missedIds=null;retryAnswers.clear();if(!missedOnly)rebuildAnswered();position=0;render();host.querySelector('[data-mcq="missed"]')?.focus({preventScroll:true});return;}
      if(button.dataset.testGroup){settings.groupBy=button.dataset.testGroup;save();renderBuilder();return;}
      if(button.hasAttribute('data-test-pools')){builderStep=1;render();return;}
      if(button.hasAttribute('data-test-track')){testTrack=button.dataset.testTrack;render();return;}
      if(button.dataset.testOrder){testOrder=button.dataset.testOrder;render();return;}
      if(button.dataset.mockStatus){mockStatus=button.dataset.mockStatus;builderStep=2;render();return;}
      if(button.dataset.mockTiming){mockTiming=button.dataset.mockTiming;settings.timing=mockTiming;save();render();return;}
      if(button.dataset.source==='practice'&&mockMode){changeSetting('generatedSelected',!generatedSelected);return;}
      if(button.dataset.source==='drill'){changeSetting('drillSelected',!drillSelected);return;}
      if(button.dataset.source==='articles'){articleSelected=!articleSelected;render();return;}
      if(button.dataset.source==='law'){
        const selected=!lawSelected();
        try{if(systemPrefs.selected){const saved=readSystem();saved.selected=false;saved.at=Date.now();HazzardStorage.setItem(SYSTEM_KEY,JSON.stringify(saved));systemPrefs=saved;}}catch{storageError='Source choice could not be saved.';render();return;}
        settings.sources=settings.sources.filter(id=>id!=='law');if(selected)settings.sources.push('law');save();render();return;
      }
      if(button.dataset.source){const id=button.dataset.source;settings.sources=settings.sources.includes(id)?settings.sources.filter(s=>s!==id):[...settings.sources,id];save();render();return;}
       if(action==='start'){const count=host.querySelector('#testQuestionCount');if(count&&!count.reportValidity())return;if(count)settings.length=count.valueAsNumber;newPaper();return;}
       if(action==='builder'){flushErrorRule();building=true;reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;const url=new URL(location.href);url.searchParams.delete('run');url.searchParams.delete('n');history.replaceState({...history.state,mcqReviewingPaper:false},'',url);render();host.scrollTop=0;return;}
       if(action==='resume'&&building){
         const url=new URL(location.href);url.searchParams.delete('n');url.searchParams.set('run','1');
         HazzardRouter.go(url,{state:{mcqReviewingPaper:false}});return;
       }
       if(action==='resume'){
        if(expiredTimedPaper())finishTimed(false);
        building=false;reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;position=paper.position;
        const builderURL=new URL(location.href);builderURL.searchParams.delete('run');builderURL.searchParams.set('n','builder');
        const url=new URL(location.href);url.searchParams.delete('n');url.searchParams.set('run','1');
        if(!paper.finished){
          if(url.href===location.href){if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(builderURL,history.state,true);else history.replaceState(history.state,'',builderURL);}
          if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(url,{...history.state,hazzardPreviousURL:builderURL.href,mcqReviewingPaper:false},false);
          else history.pushState({...history.state,hazzardPreviousURL:builderURL.href,mcqReviewingPaper:false},'',url);
        }else{
          if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(url,{...history.state,mcqReviewingPaper:false},true);
          else history.replaceState({...history.state,mcqReviewingPaper:false},'',url);
        }
        render();host.scrollTop=0;return;
      }
      if(button.dataset.filter){pinnedQuestionId=null;flushErrorRule();filter=button.dataset.filter;position=0;render();host.scrollTop=0;return;}
      const list=visible();
      if(action==='review'){reviewingPaper=true;position=Number(button.dataset.reviewPosition)||0;try{history.replaceState({...history.state,mcqReviewingPaper:true},'');}catch{}render();host.scrollTop=0;return;}
      if(action==='paper-score'){reviewingPaper=false;try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}render();host.scrollTop=0;return;}
      if(action==='retry-missed'){const missed=list.filter(q=>{if(!isScoredMockQuestion(q))return false;const s=stateFor(q),acc=q.accepted||[q.c];return !s.checked||!acc.includes(s.selected);});if(!missed.length)return;crossed.clear();reviewingPaper=false;paper.ids=[...new Set(missed.map(q=>q.id))];paper.answers={};paper.finished=false;delete paper.finishedAt;paper.startedAt=Date.now();paper.retry=true;position=0;paperPending=true;try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}save();render();host.scrollTop=0;return;}
      const q=list[position];if(!q)return;
      if(button.dataset.image!==undefined){openImage(button.querySelector('img'));return;}
      if(action==='generated-flag'&&generated(q)){
        const status=host.querySelector('[data-generated-status]');
        try{const entry=generatedFlags().filter(f=>f.id===q.id).sort((a,b)=>b.at-a.at)[0];changeAnswerFlag(q.id,entry?entry.at:null);host.querySelector('[data-generated-status]').textContent=storageError?'':entry?' Flag removed':' Flag saved';if(!storageError)HazzardTransient.arm('[data-generated-status]',()=>{const note=host.querySelector('[data-generated-status]');if(note)note.textContent='';});}catch{status.textContent=' Flag could not be saved; existing flags kept.';}return;
      }
      if(action==='flag'){
        flushErrorRule();
        if(personal.flags[q.id]?.hidden||systemPrefs.flags[q.id]?.hidden){HazzardRouter.go('?chapter=bank#flags');return;}
        if(writeFlag(q)){render();if(mockMode)save();}else render();return;
      }
      const state={...stateFor(q)};
      if(action==='undo'){
        if(lastAnswer?.id!==q.id)return;
        try{if(HazzardReview.read().items[q.id]?.at!==lastAnswer.reviewAt){lastAnswer=null;notice='Review state changed in another tab. Undo is no longer available.';sync();return;}}catch{storageError='Review state could not be read safely.';render();return;}
        if(lastAnswer.kind==='unsure'){try{const undo=lastAnswer,saved=HazzardReview.set(q.id,undo.previousReview);if(rawValue(HazzardReview.KEY,HazzardReview.valid,()=>null).items[q.id]?.at===saved.items[q.id].at)removeLog(undo.log);lastAnswer=undo.previousAction;if(lastAnswer)lastAnswer.reviewAt=saved.items[q.id].at;}catch{storageError='Undo could not be saved.';}renderKeepingAboveDock();return;}
        if(lastAnswer.at!==state.at||!state.checked)return;
        try{if(pending.get(q.id)?.at!==lastAnswer.at&&readStore().answers[q.id]?.at!==lastAnswer.at){lastAnswer=null;sync();return;}}catch{storageError='The answer could not be read safely.';render();return;}
        const undo=lastAnswer,at=Math.max(Date.now(),state.at+1);
        const restored={...(undo.previousAnswer||empty()),at};
         try{HazzardReview.set(q.id,undo.previousReview);if(reviewMode){if(inReviewBatch(q)){reviewBatch.answers[q.id]={...(undo.previousBatchAnswer||empty()),at};rememberReviewBatch();}else if(todayMode){todayNewAnswers.set(q.id,restored);}}}catch{storageError='Review Undo could not be saved.';render();return;}
        if(todayMode){todayMisses.delete(q.id);persistTodaySession();}
        pendingLogs.delete(q.id);if(undo.log)pendingUndos.set(q.id,undo.log);answers.set(q.id,restored);pending.set(q.id,restored);
        if(missedOnly||retrySession){if(undo.previousRetry)retryAnswers.set(q.id,undo.previousRetry);else retryAnswers.delete(q.id);}
        if(mockMode){if(undo.previousPaperAnswer)paper.answers[undo.paperId]={...undo.previousPaperAnswer,at};else delete paper.answers[undo.paperId];position=undo.position;paper.finished=undo.finished;paperPending=true;}
        save();lastAnswer=null;render();host.querySelector('[data-option="0"]')?.focus({preventScroll:true});return;
      }
      if(action==='next-unanswered'){
        const remaining=list.map((q,i)=>({q,i})).filter(x=>x.i!==position&&!stateFor(x.q).checked),next=remaining.find(x=>x.i>position)||remaining[0];
        if(next){position=next.i;render();host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});}return;
      }
      if(action==='end-paper'){
        const next=paperConfirm==='end'?null:'end';
         paperConfirm=next;paperConfirmTrigger=next?'end-paper':null;render();
        return;
      }
      if(action==='keep-paper'){
        const restore=paperConfirmTrigger||'end-paper';
        paperConfirm=null;paperConfirmTrigger=null;render();
        host.querySelector('[data-mcq="'+restore+'"]')?.focus({preventScroll:true});
        return;
      }
      if(action==='finish-paper'){
        paperConfirm=null;paperConfirmTrigger=null;
        if(timedRun()||expiredTimedPaper()){finishTimed();return;}
        if(paper){paper.finished=true;paper.finishedAt=paper.at=Date.now();reviewingPaper=false;paperPending=true;try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}save();render();host.scrollTop=0;}
        return;
      }
      if(action==='leave-ask'){
        const next=paperConfirm==='leave'?null:'leave';
         paperConfirm=next;paperConfirmTrigger=next?'leave-ask':null;render();
        return;
      }
      if(action==='leave-paper'){
        save();
        HazzardPlan.pauseTimer(HazzardPlan.paperId(paper.ids),true);
        paperConfirm=null;paperConfirmTrigger=null;delete host.dataset.timedPaper;
        HazzardRouter.go(host.dataset.exitTo||'?practice=1');return;
      }
       if(action==='next'||action==='prev'){
         if(weakTopic){
           if(action==='prev'){
             if(position<=0)return;
             const target=weakURL(position-1);
             if(history.state?.hazzardPreviousURL===target.href)history.back();
             else HazzardRouter.go(target,{replace:true});
             return;
           }
           const next=position+1,finished=next>=list.length;
           if(updateWeakSession(saved=>{
             saved.resume=Math.max(saved.resume,Math.min(next,list.length-1));
             if(finished)saved.finished=true;
           }))HazzardRouter.go(finished?'?stats=1#weak-spots':weakURL(next),{replace:finished});
           return;
         }
        if(action==='next'&&position===list.length-1&&reviewMode){
          const remaining=list.findIndex(item=>!stateFor(item).checked);
          if(remaining>=0){position=remaining;rememberReviewPosition(remaining);render();saveView();host.scrollTop=0;return;}
           position=list.length;rememberReviewPosition(reviewBatch.ids.length);render();saveView();host.scrollTop=0;return;
        }
        if(action==='next'&&position===list.length-1&&mockMode){
          if(paper.finished&&reviewingPaper){reviewingPaper=false;try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}render();host.scrollTop=0;return;}
          if(list.some(x=>!stateFor(x).checked)){
             paperConfirm='end';paperConfirmTrigger='next';render();
            return;
          }
          if(timedRun()||expiredTimedPaper()){finishTimed();return;}
          paper.finished=true;paper.finishedAt=paper.at=Date.now();reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;paperPending=true;
          try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}
          save();render();host.scrollTop=0;return;
        }
        position=action==='next'?nextPosition(list):position-1;if(reviewMode){const batchIdx=reviewBatch.ids.findIndex(id=>currentId(id)===list[position].id);rememberReviewPosition(batchIdx>=0?batchIdx:reviewBatch.ids.length);}if(mockMode&&!paper?.finished)save();render();if(bankMode)host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});else host.scrollTop=0;return;
      }
      if(button.dataset.option===undefined)return;
      if(mockMode&&paper?.finished)return;
      const chosenIndex=Number(button.dataset.option);
      if(timedRun()){
        saveTimedChoice(q,{selected:chosenIndex,checked:true});
        const y=host.scrollTop;render();host.scrollTop=y;return;
      }
       if(state.checked)return;
       if(weakTopic){
         const answer={selected:chosenIndex,checked:true,at:Math.max(Date.now(),(answers.get(q.id)?.at||0)+1)};
         if(!updateWeakSession(saved=>{
           saved.answers[q.id]??=answer;
           if((q.accepted||[q.c]).includes(saved.answers[q.id].selected))saved.cleared[q.id]=saved.answers[q.id].at;
           saved.resume=Math.max(saved.resume,Math.min(position+1,list.length-1));
         }))return;
         retryAnswers.set(q.id,weakSession.answers[q.id]);
         const y=host.scrollTop;render();host.scrollTop=y;
         host.querySelector('[data-mcq="next"]')?.focus({preventScroll:true});
         revealExplanationOnAnswer();return;
       }
      if(savedOnly&&maskSavedAnswers&&answers.get(q.id)?.checked){
        const retryState={selected:chosenIndex,checked:true,at:Date.now()};
        savedRetryAnswers.set(q.id,retryState);
        const y=host.scrollTop;render();host.scrollTop=y;
        host.querySelector('[data-mcq="next"]')?.focus({preventScroll:true});
        revealExplanationOnAnswer();
        return;
      }
      const accepted=q.accepted||[q.c],annulledMock=mockMode&&!isScoredMockQuestion(q),isCorrect=!annulledMock&&accepted.includes(chosenIndex);
      if(redoMode && params.get('redo')==='optional'){
        retryAnswers.set(q.id,{selected:chosenIndex,checked:true,at:Date.now()});
        render();revealExplanationOnAnswer();return;
      }
      if(redoMode){
        let baseStore;try{baseStore=readStore(false);}catch{storageError='The previous answer could not be read safely.';render();return;}
        const at=Math.max(Date.now(),(answers.get(q.id)?.at||0)+1,(baseStore.answers[q.id]?.at||0)+1);
        const nextState={selected:chosenIndex,checked:true,at};
        const log=logAction(q,'answer',crypto.randomUUID(),at);
        if(log)log.entry[1]=HazzardReview.read().items[q.id]?.unsure?'u':isCorrect?'c':'w';
        const rawStore=localStorage.getItem(KEY);
        try{
          const merged=mergeStore(baseStore,{version:1,answers:{[q.id]:nextState}});
          HazzardStorage.setItem(KEY,JSON.stringify(merged));
          if(!persistedAnswer(q.id,nextState))throw Error('Answer not persisted');
          if(!log)throw Error('Attempt history unavailable');
          appendLog(log);
          storageError='';
        }catch(error){
          storageError=rollbackAnswer([[KEY,rawStore]],error);
          render();return;
        }
        answers.set(q.id,nextState);retryAnswers.set(q.id,nextState);
         const y=host.scrollTop;render();host.scrollTop=y;host.querySelector('[data-mcq="next"]')?.focus({preventScroll:true});
        revealExplanationOnAnswer();
        return;
      }
      function gradeChoice(){
        if(lifetime.signal.aborted)return;
        let baseStore,previousAnswer,previousReview;
        const rawStore=localStorage.getItem(KEY),rawReview=localStorage.getItem(HazzardReview.KEY),rawPaper=mockMode?localStorage.getItem(PAPER_KEY):null;
        try{
          baseStore=readStore(false);
          previousAnswer=readStore().answers[q.id];
          previousReview=HazzardReview.withGradeTime(HazzardReview.read().items[q.id],previousAnswer);
        }catch{storageError='The previous answer could not be read safely.';render();return;}
        // A storage event can still be queued when a second tab grades this same new question.
        const inBatch=reviewMode&&inReviewBatch(q);
        const localNew=todayMode&&!inBatch?todayNewAnswers.get(q.id):null;
        if(todayMode&&!inBatch&&HazzardChanged.priorAnswer(q,previousAnswer)?.checked&&previousAnswer.at>=(localNew?.at||0)){sync();return;}
        // Unsure tapped for this attempt stays; an older Unsure clears when a right answer counts as the review.
        const freshUnsure=!!previousReview?.unsure&&lastAnswer?.kind==='unsure'&&lastAnswer.id===q.id;
        const unsure=isCorrect&&(inBatch||HazzardReview.isDue(previousReview))?freshUnsure:!!previousReview?.unsure;
        const at=Math.max(Date.now(),(answers.get(q.id)?.at||0)+1,(previousAnswer?.at||0)+1,(localNew?.at||0)+1);
        const nextState={selected:chosenIndex,checked:true,at};
         const eventId=(todayMode?'today:'+(bonusMode?'bonus:':inBatch?'review:':'new:'):'')+crypto.randomUUID();
        const log=annulledMock?null:logAction(q,'answer',eventId,at);
        if(log)log.entry[1]=unsure?'u':isCorrect?'c':'w';
        const undo={id:q.id,previousReview,previousBatchAnswer:inBatch?reviewBatch?.answers[q.id]:todayMode?todayNewAnswers.get(q.id):reviewBatch?.answers[q.id],previousAnswer:previousAnswer?{...previousAnswer}:null,previousRetry:retryAnswers.get(q.id),paperId:mockMode?paperId(q):null,previousPaperAnswer:mockMode?paper.answers[paperId(q)]:null,position,finished:mockMode?paper.finished:false};
        try{
          const merged=mergeStore(baseStore,{version:1,answers:{[q.id]:nextState}});
          HazzardStorage.setItem(KEY,JSON.stringify(merged));
          if(!persistedAnswer(q.id,nextState))throw Error('Answer not persisted');
          if(!annulledMock){
            const savedRev=HazzardReview.set(q.id,HazzardReview.result(previousReview,{correct:isCorrect,unsure,review:inBatch}),inBatch?nextState:null);
            undo.reviewAt=savedRev.items[q.id].at;
          }else{
            undo.reviewAt=previousReview?.at;
          }
          if(mockMode&&paper){
            const pid=paperId(q),now=Date.now(),stored=HazzardStorage.readProtected(PAPER_KEY,()=>null);
            const baseAns=stored?.paper&&stored.paper.ids.length===paper.ids.length&&stored.paper.ids.every((x,i)=>x===paper.ids[i])?mergePaperAnswers(stored.paper.answers,paper.answers):paper.answers;
            const nextPaper={...paper,position,at:now,answers:{...baseAns,[pid]:nextState}};
            HazzardStorage.setItem(PAPER_KEY,JSON.stringify({version:1,settings,paper:nextPaper,at:now}));
            // Publish the in-memory paper only when all answer writes succeed.
          }
          if(!annulledMock && !log)throw Error('Attempt history unavailable');
          appendLog(log);
          if(mockMode && paper){paper=JSON.parse(localStorage.getItem(PAPER_KEY)).paper;paperPending=false;}
          storageError='';
        }catch(error){
          const previousValues=[[KEY,rawStore],[HazzardReview.KEY,rawReview]];
          if(mockMode)previousValues.push([PAPER_KEY,rawPaper]);
          storageError=rollbackAnswer(previousValues,error);
          render();return;
        }
        answers.set(q.id,nextState);
        if(missedOnly||retrySession)retryAnswers.set(q.id,nextState);
        if(savedOnly&&maskSavedAnswers)savedRetryAnswers.set(q.id,nextState);
        if(reviewMode){
           if(inBatch){reviewBatch.answers[q.id]=nextState;rememberReviewBatch();}
          else if(todayMode)todayNewAnswers.set(q.id,nextState);
          if(todayMode){
            if(isCorrect)todayMisses.delete(q.id);else todayMisses.set(q.id,at);
            persistTodaySession();
          }
        }
        lastAnswer={...undo,at:nextState.at,log};const y=host.scrollTop;render();host.scrollTop=y;
        host.querySelector('[data-mcq="next"]')?.focus({preventScroll:true});
        revealExplanationOnAnswer();
      }
      if(todayMode&&!inReviewBatch(q)&&navigator.locks){
        navigator.locks.request('hazzard-start-today:'+q.id,gradeChoice).catch(()=>{storageError='The answer could not be saved.';render();});
      }else gradeChoice();
    });
    listen(window,'hazzard-practice-settings-change',()=>{({generatedSelected,drillSelected}=readSettings());if(loaded){if(hiddenTarget&&!standoutHidden(hiddenTarget)){const id=hiddenTarget;hiddenTarget=null;notice='';jump(id);}else{const y=host.scrollTop;render();host.scrollTop=y;}}});
    listen(window,'hazzard-option-order-change',()=>{if(loaded&&controller.active){const y=host.scrollTop;render();host.scrollTop=y;}});
    listen(window,'hazzard-standout-change',()=>{if(hiddenTarget&&!standoutHidden(hiddenTarget)&&loaded){const id=hiddenTarget;hiddenTarget=null;notice='';jump(id);}else{position=0;sync();}});
    listen(window,'hazzard-bad-change',()=>{if(loaded){hiddenTarget=null;render();}});
    listen(window,'hazzard-saved-change',()=>{if(loaded)renderKeepingAboveDock();});
    sync();listen(window,'storage',event=>{if(event.key===KEY||event.key===LOG_KEY||event.key===PAPER_KEY||event.key===FLAGS_KEY||event.key===GENERATED_FLAGS_KEY||event.key===SAVED_KEY||event.key===SYSTEM_KEY||event.key===HazzardReview.KEY||event.key===null)sync()});listen(window,'pageshow',event=>{if(event.persisted)sync()});
    return controller;
  }
  return {topicName,questionNotes,sourceLinkLabel,summaryPassage,chapterLabel,crossHint,answerOverview,todayLeft,todaySummary,get failedErrorNoteIds(){return [...failedNotes.keys()]},get failedErrorDrafts(){return Object.fromEntries([...failedNotes].filter(([,draft])=>draft))},clearFailedErrorNote,questionScript,track,sessionURL,openPreview,LOG_KEY,BAD_KEY,emptyLog,emptyBad,validLog,validBad,mergeLog,mergeBad,readBad,bad,rawValue,currentAnswers,logAction,appendLog,persistedAnswer,retired,sourceTitle,SETTINGS_KEY,PLACE_KEY,validPracticePlace,validSettings,defaultPracticeSettings,settingsFromRaw,readSettings,mergeSettings,refreshSettings,readPracticePlace,rememberPractice,practiceURL,SAVED_KEY,emptySaved,validSaved,mergeSaved,readSaved,setSaved,revisionButtons,revisionStatus,dockActions,optionOrder,linkedOptions,explanationText,explanationHTML,explanationReviewHTML,excluded,standoutHidden,standoutCount,EXCLUDED_NOTE,rich,stemHTML,questionImageHTML,membership,readStore,sourceLabel,KEY,PAPER_KEY,FLAGS_KEY,GENERATED_FLAGS_KEY,validGeneratedFlags,SYSTEM_KEY,VIEW_KEY,validView,mergeView,MIGRATION_KEY,loadAliases,migrateSaved,migrateValue,currentId,validSystem,mergeSystem,validStore,validPaper,validFlags,mergeStore,mergePaper,mergeFlags,readPaper,loadIndex,preload,mount};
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
