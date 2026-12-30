/* Primary writes remain synchronous. The portable v1 formats are unchanged.
   IndexedDB holds five checksummed, complete reader-only snapshots and the
   last one of each of the past seven days. */
window.HazzardStorage = (() => {
  const DB_NAME='hazzard-reader-snapshots-v1',STORE='snapshots',KEEP=5,KEEP_DAYS=7;
  const PLACE_KEY='hazzard-place-v1',BOOKMARK_KEY='hazzard-bookmarks-v1',MOCK_KEY='hazzard-mock-v1',DRILL_KEY='hazzard-drills-v1',READING_KEY='hazzard-reading-progress-v1',MISSED_KEY='hazzard-missed-v1';
  const keys=new Set([PLACE_KEY,BOOKMARK_KEY,MOCK_KEY,DRILL_KEY,READING_KEY,MISSED_KEY,'hazzard-timer-v2','hazzard-timer-v1','stage-a-display-v4','hazzard-chapters-sort-v1',HazzardMCQ.KEY,HazzardMCQ.PAPER_KEY,HazzardMCQ.FLAGS_KEY,HazzardMCQ.GENERATED_FLAGS_KEY,HazzardMCQ.SAVED_KEY,HazzardMCQ.LOG_KEY,HazzardMCQ.BAD_KEY,HazzardMCQ.SYSTEM_KEY,'hazzard-last-backup-v1']);
  keys.add('hazzard-removals-v1');
  keys.add(HazzardAnswerHighlights.KEY);
  const explanationFlagsKey='hazzard-explanation-flags-v1';
  keys.add(explanationFlagsKey);
  keys.add(HazzardMCQ.MIGRATION_KEY);
  keys.add(HazzardMCQ.VIEW_KEY);
  keys.add(HazzardMCQ.SETTINGS_KEY);
  keys.add(HazzardMCQ.PLACE_KEY);
  keys.add(HazzardReview.KEY);
  keys.add(HazzardExamAttempts.KEY);
  keys.add(HazzardFlashcardStore.KEY);
  keys.add(HazzardPlan.KEY);
  // The reader, saved places, table routes and removals accept the same chapter IDs.
  const readingChapterId=id=>/^(?:\d+s?|H\d+s|laws?|articles)$/.test(id);
  const highlightKey=key=>typeof key==='string'&&key.startsWith('stage-a-highlights-v1:')&&!key.includes('-unreadable-');
  const owns=key=>typeof key==='string'&&(keys.has(key)||highlightKey(key));
  const isRecord=HazzardMCQ.record;
  const stringList=value=>Array.isArray(value)&&value.every(x=>typeof x==='string');
  const colours=HazzardAnswerHighlights.highlightColours;
  const validNote=mark=>mark.note==null||typeof mark.note==='string';
  const validHighlight=mark=>mark&&colours.includes(mark.colour)&&typeof mark.text==='string'&&validNote(mark);
  const sizes={small:12,medium:13.5,large:15};

  const REMOVALS_KEY='hazzard-removals-v1',REMOVALS_MAX=5000,REMOVALS_AGE=365*86400000;
  const emptyRemovals=()=>({version:1,bookmarks:{},generatedFlags:{},highlights:{}});
  const removalTimes=v=>isRecord(v)&&Object.values(v).every(at=>Number.isFinite(at)&&at>=0);
  function validRemovals(v){return isRecord(v)&&v.version===1&&Object.keys(v).every(k=>['version','bookmarks','generatedFlags','highlights'].includes(k))&&removalTimes(v.bookmarks)&&removalTimes(v.generatedFlags)&&isRecord(v.highlights)&&Object.entries(v.highlights).every(([chapter,entries])=>(readingChapterId(chapter)||chapter==='mock'||chapter==='bank')&&removalTimes(entries)&&Object.keys(entries).every(k=>/^m:u\d+$/.test(k)||k.startsWith('r:')));}
  const bookmarkSignature=b=>JSON.stringify(b.kind==='table'?['table',b.route,b.tableId]:[b.chapter,b.unit??null,b.snippet??null,b.ratio]);
  const rangeSignature=m=>'r:'+JSON.stringify([m.text,m.prefix||'',m.suffix||'']);
  const addTime=m=>Number.isFinite(m?.at)?m.at:0;
  function mergeRemovals(a,b,now=Date.now()){
    const out=emptyRemovals(),entries=[];
    for(const v of [a,b]){
      if(v==null)continue;if(!validRemovals(v))throw Error(HazzardHealth.trouble.deletionHistory);
      for(const section of ['bookmarks','generatedFlags'])for(const [id,at]of Object.entries(v[section]))out[section][id]=Math.max(out[section][id]??-1,at);
      for(const [chapter,marks]of Object.entries(v.highlights)){const target=out.highlights[chapter]||={};for(const [id,at]of Object.entries(marks))target[id]=Math.max(target[id]??-1,at);}
    }
    for(const section of ['bookmarks','generatedFlags'])for(const [id,at]of Object.entries(out[section]))entries.push({map:out[section],id,at,order:section+id});
    for(const [chapter,marks]of Object.entries(out.highlights))for(const [id,at]of Object.entries(marks))entries.push({map:marks,id,at,order:'highlights'+chapter+id});
    entries.sort((a,b)=>a.at-b.at||(a.order<b.order?-1:a.order>b.order?1:0));
    const expired=entries.filter(e=>e.at<now-REMOVALS_AGE).length,remove=Math.max(expired,entries.length-REMOVALS_MAX);
    for(const e of entries.slice(0,remove))delete e.map[e.id];
    for(const [chapter,marks]of Object.entries(out.highlights))if(!Object.keys(marks).length)delete out.highlights[chapter];
    return out;
  }
  function readRemovals(){if(protect(REMOVALS_KEY))return structuredClone(unreadable.get(REMOVALS_KEY).value);const raw=rawValue(REMOVALS_KEY);if(raw===null)return emptyRemovals();const v=JSON.parse(raw);if(!validRemovals(v))throw Error(HazzardHealth.trouble.deletionHistory);return v;}
  function applyRemovals(key,value,removals){
    const survives=(item,at)=>at===undefined||addTime(item)>at;
    if(key===BOOKMARK_KEY)return value.filter(b=>survives(b,removals.bookmarks[bookmarkSignature(b)]));
    if(key===HazzardMCQ.GENERATED_FLAGS_KEY)return value.filter(f=>survives(f,removals.generatedFlags[f.id+'@'+f.at]));
    if(key.startsWith('stage-a-highlights-v1:')){const records=removals.highlights[value.chapterId]||{};return {...value,marks:Object.fromEntries(Object.entries(value.marks).filter(([id,m])=>survives(m,records['m:'+id]))),...(value.ranges===undefined?{}:{ranges:Object.fromEntries(Object.entries(value.ranges).filter(([id,m])=>survives(m,records[rangeSignature(m)])))}),...(value.history===undefined?{}:{history:value.history.filter(m=>survives(m,records['m:'+m.id]))})};}
    return value;
  }
  function removalChange(key,raw){
    if(key!==BOOKMARK_KEY&&key!==HazzardMCQ.GENERATED_FLAGS_KEY&&!key.startsWith('stage-a-highlights-v1:'))return null;
    const previous=rawValue(key),next=JSON.parse(raw);validateNotebookValue(key,next);
    if(previous===null)return null;const before=JSON.parse(previous);validateNotebookValue(key,before);
    const out=readRemovals(),at=Date.now();let changed=false;
    const put=(map,id)=>{map[id]=Math.max(map[id]??-1,at);changed=true;};
    if(key===BOOKMARK_KEY){const kept=new Set(next.map(bookmarkSignature));for(const b of before)if(!kept.has(bookmarkSignature(b)))put(out.bookmarks,bookmarkSignature(b));}
    else if(key===HazzardMCQ.GENERATED_FLAGS_KEY){const kept=new Set(next.map(f=>f.id+'@'+f.at));for(const f of before)if(!kept.has(f.id+'@'+f.at))put(out.generatedFlags,f.id+'@'+f.at);}
    else{
      const records=out.highlights[before.chapterId]||={},kept=new Set([...Object.keys(next.marks),...(next.history||[]).map(m=>m.id)]);
      for(const id of [...Object.keys(before.marks),...(before.history||[]).map(m=>m.id)])if(!kept.has(id)){
        // Reattaching the same saved sentence is a move, not a removal.
        const old=before.marks[id]||(before.history||[]).find(m=>m.id===id);
        if(!Object.entries(next.marks).some(([nextId,m])=>!Object.hasOwn(before.marks,nextId)&&m.text===old.text&&addTime(m)===addTime(old)))put(records,'m:'+id);
      }
      const ranges=new Set(Object.values(next.ranges||{}).map(rangeSignature));
      for(const [id,m] of Object.entries(before.ranges||{})){
        const nextSame=next.ranges?.[id];
        if(nextSame&&addTime(nextSame)===addTime(m))continue;
        if(!ranges.has(rangeSignature(m)))put(records,rangeSignature(m));
      }
    }
    return changed?JSON.stringify(mergeRemovals(out,null)):null;
  }
  const removals={key:REMOVALS_KEY,empty:emptyRemovals,valid:validRemovals,read:readRemovals,merge:mergeRemovals,apply:applyRemovals,bookmarkSignature,rangeSignature,addTime};
  // The question ID is the map key. A removal keeps its timestamp so an older
  // backup cannot restore the flag or its note.
  const emptyFlags=()=>({version:1,items:{}});
  const flagNoteLimit=240;
  function validExplanationFlags(value){
    return isRecord(value)&&value.version===1&&isRecord(value.items)&&Object.entries(value.items).every(([id,item])=>
      HazzardMCQ.questionId(id)&&isRecord(item)&&Number.isSafeInteger(item.flaggedAt)&&item.flaggedAt>0&&
      Number.isSafeInteger(item.updatedAt)&&item.updatedAt>=item.flaggedAt&&typeof item.removed==='boolean'&&
      typeof item.release==='string'&&/^v\d+$/.test(item.release)&&typeof item.note==='string'&&
      item.note.length<=flagNoteLimit&&!/[\r\n]/.test(item.note)&&(!item.removed||!item.note));
  }
  const explanationFlags={
    key:explanationFlagsKey,noteLimit:flagNoteLimit,
    get(id){return readProtected(explanationFlagsKey,emptyFlags).items[id];},
    change(id,enabled,note){
      return withWriteLock(()=>{
        const store=readProtected(explanationFlagsKey,emptyFlags),old=store.items[id];
        if(unreadable.has(explanationFlagsKey))throw Error(HazzardHealth.trouble.recoverFlag);
        const now=Math.max(Date.now(),(old?.updatedAt||0)+1);
        if(note!==undefined){
          if(!old||old.removed||old.note===note)return;
          store.items[id]={...old,note,updatedAt:now};
        }else if(enabled){
          if(old&&!old.removed)return;
          store.items[id]={flaggedAt:now,release:HazzardRelease.version,note:'',updatedAt:now,removed:false};
        }else{
          if(!old||old.removed)return;
          store.items[id]={...old,note:'',updatedAt:now,removed:true};
        }
        setItem(explanationFlagsKey,JSON.stringify(store));
        const removed=store.items[id];
        if(removed.removed)return ()=>withWriteLock(()=>{
          const current=readProtected(explanationFlagsKey,emptyFlags);
          if(unreadable.has(explanationFlagsKey)||JSON.stringify(current.items[id])!==JSON.stringify(removed))
            throw Error(HazzardHealth.trouble.movedFlag);
          current.items[id]={...old,updatedAt:Math.max(Date.now(),removed.updatedAt+1)};
          setItem(explanationFlagsKey,JSON.stringify(current));
        });
      });
    }
  };
  function validateNotebookValue(key,value){
  const place=p=>isRecord(p)&&typeof p.chapter==='string'&&Number.isFinite(p.at)&&Number.isFinite(p.ratio)&&p.ratio>=0&&p.ratio<=1&&(p.snippet===undefined||typeof p.snippet==='string')&&(p.unit==null||typeof p.unit==='string')&&(p.open===undefined||stringList(p.open))&&(p.closed===undefined||stringList(p.closed))&&(p.sheetOpen===undefined||stringList(p.sheetOpen))&&(p.sheetClosed===undefined||stringList(p.sheetClosed))&&(p.sheetAt===undefined||Number.isFinite(p.sheetAt))&&(p.sheetTimes===undefined||isRecord(p.sheetTimes)&&Object.values(p.sheetTimes).every(Number.isFinite));
  const progress=p=>isRecord(p)&&(p.grades===undefined||isRecord(p.grades)&&Object.values(p.grades).every(g=>g===0||g===1))&&(p.revealed===undefined||stringList(p.revealed))&&(p.retryIds==null||stringList(p.retryIds));
  if(key===REMOVALS_KEY){if(!validRemovals(value))throw Error(HazzardHealth.trouble.deletionHistory);return;}
  let valid=false;
  if(key.startsWith('stage-a-highlights-v1:')){
    valid=isRecord(value)&&value.version===1&&value.chapterId===key.slice('stage-a-highlights-v1:'.length)&&isRecord(value.marks)&&Object.entries(value.marks).every(([id,m])=>/^u\d+$/.test(id)&&validHighlight(m))
      &&(value.history===undefined||Array.isArray(value.history)&&value.history.every(m=>/^u\d+$/.test(m.id)&&validHighlight(m)))
      &&(value.ranges===undefined||isRecord(value.ranges)&&Object.entries(value.ranges).every(([id,m])=>/^r[\w-]*$/.test(id)&&validHighlight(m)&&(m.prefix===undefined||typeof m.prefix==='string')&&(m.suffix===undefined||typeof m.suffix==='string')));
  }else if(key===PLACE_KEY)valid=isRecord(value)&&(value.chapters===undefined||isRecord(value.chapters)&&Object.entries(value.chapters).every(([id,p])=>(readingChapterId(id)||/^(?:drugs|cram|mock|bank)$/.test(id))&&place(p)))&&(value.last==null||place(value.last));
  else if(key===BOOKMARK_KEY)valid=Array.isArray(value)&&value.every(b=>b?.kind==='table'
    ? isRecord(b)&&typeof b.chapter==='string'&&/^(?:\d+|H\d+s|law|articles|unassigned)$/.test(b.chapter)&&
      typeof b.title==='string'&&b.title.trim().length>0&&Number.isFinite(b.at)&&
      typeof b.route==='string'&&/^(?:chapter=(?:\d+s?|laws?|articles)(?:&lawCard=[\w-]+)?|chapter=H\d+s|chapter=bank&(?:q|concept)=[\w-]+)$/.test(b.route)&&
      typeof b.tableId==='string'&&/^(?:table|scan|stem|private)-[a-z0-9]+-\d+$/.test(b.tableId)
    : place(b));
  else if(key===MOCK_KEY)valid=progress(value)&&stringList(value.ids);
  else if(key===DRILL_KEY)valid=isRecord(value)&&(value.chapters===undefined||isRecord(value.chapters)&&Object.entries(value.chapters).every(([id,p])=>/^(?:\d+s|laws|articles)$/.test(id)&&progress(p)));
  else if(key===READING_KEY)valid=isRecord(value)&&isRecord(value.chapters)&&Object.values(value.chapters).every(p=>isRecord(p)&&Number.isFinite(p.ratio)&&p.ratio>=0&&p.ratio<=1&&typeof p.read==='boolean'&&(p.readAt===undefined||Number.isSafeInteger(p.readAt)&&p.readAt>=0));
  else if(key===MISSED_KEY)valid=isRecord(value)&&isRecord(value.questions)&&Object.entries(value.questions).every(([id,p])=>/^(?:\d+s|laws|articles):(?:recall-)?\d+$/.test(id)&&isRecord(p)&&(p.grade===0||p.grade===1)&&Number.isFinite(p.at));
  else if(key===explanationFlagsKey)valid=validExplanationFlags(value);
  else if(key===HazzardAnswerHighlights.KEY)valid=HazzardAnswerHighlights.valid(value)&&Object.values(value.items).every(validNote);
  else if(key===HazzardFlashcardStore.KEY)valid=HazzardFlashcardStore.valid(value);
  else if(key===HazzardPlan.KEY)valid=HazzardPlan.valid(value);
  else if(key===HazzardMCQ.KEY)valid=HazzardMCQ.validStore(value);
  else if(key===HazzardMCQ.PAPER_KEY)valid=HazzardMCQ.validPaper(value);
  else if(key===HazzardMCQ.SETTINGS_KEY)valid=HazzardMCQ.validSettings(value);
  else if(key===HazzardMCQ.PLACE_KEY)valid=HazzardMCQ.validPracticePlace(value);
  else if(key===HazzardMCQ.LOG_KEY)valid=HazzardMCQ.validLog(value);
  else if(key===HazzardMCQ.BAD_KEY)valid=HazzardMCQ.validBad(value);
  else if(key===HazzardMCQ.SAVED_KEY)valid=HazzardMCQ.validSaved(value);
  else if(key===HazzardMCQ.FLAGS_KEY)valid=HazzardMCQ.validFlags(value);
  else if(key===HazzardMCQ.GENERATED_FLAGS_KEY)valid=HazzardMCQ.validGeneratedFlags(value);
  else if(key===HazzardMCQ.SYSTEM_KEY)valid=HazzardMCQ.validSystem(value);
  else if(key===HazzardReview.KEY)valid=HazzardReview.valid(value);
  else if(key===HazzardExamAttempts.KEY)valid=HazzardExamAttempts.valid(value);
  else if(key===HazzardMCQ.VIEW_KEY)valid=HazzardMCQ.validView(value);
  else if(key==='hazzard-timer-v2'||key==='hazzard-timer-v1')valid=isRecord(value);
  else if(key==='hazzard-chapters-sort-v1')valid=['number','title','yield','recent','weak'].includes(value);
  else if(key==='stage-a-display-v4')valid=isRecord(value)&&Object.hasOwn(sizes,value.size)&&colours.includes(value.colour)&&['light','dark','system'].includes(value.theme)&&(value.showPrintedMarks===undefined||typeof value.showPrintedMarks==='boolean')&&(value.showExamLinks===undefined||typeof value.showExamLinks==='boolean');
  if(!valid)throw new Error(HazzardHealth.trouble.unreadableFile);
}
  const validatedRaw=new Map();
  const studyKeys=new Set([HazzardMCQ.KEY,HazzardReview.KEY,HazzardMCQ.LOG_KEY,HazzardPlan.KEY]);
  const studyValues=new Map();
  function invalidateStudyValues(key){
    if(key!=null){
      if(studyKeys.has(key)){studyValues.delete(key);validatedRaw.delete(key);}
      return;
    }
    studyValues.clear();
    for(const studyKey of studyKeys)validatedRaw.delete(studyKey);
  }
  function validRaw(key,raw){
    try{
      if(typeof raw!=='string'||!owns(key))return false;
      if(validatedRaw.get(key)===raw)return true;
      if(key==='hazzard-last-backup-v1')return Number.isFinite(Number(raw))&&Number(raw)>=0;
      if(key===HazzardMCQ.MIGRATION_KEY)return raw==='1';
      const value=key==='hazzard-chapters-sort-v1'?raw:JSON.parse(raw);
      validateNotebookValue(key,value);validatedRaw.set(key,raw);
      if(studyKeys.has(key))studyValues.set(key,{raw,value});
      return true;
    }catch{return false;}
  }
  // Retain damaged originals byte for byte, including when some records are recoverable.
  const sharedRecoveryStore=key=>key===DRILL_KEY||key===MOCK_KEY||key===MISSED_KEY||key===REMOVALS_KEY||key===HazzardFlashcardStore.KEY||key===HazzardPlan.KEY;
  const readerStore=key=>key===PLACE_KEY||key===BOOKMARK_KEY||key===READING_KEY||sharedRecoveryStore(key)||key===HazzardAnswerHighlights.KEY||highlightKey(key);
  const protectedStores=new Map([
    [explanationFlagsKey,{label:'Explanation flags',fresh:'explanation flags',empty:emptyFlags}],
    [HazzardFlashcardStore.KEY,{label:'Flashcard progress',fresh:'flashcard progress',empty:HazzardFlashcardStore.empty}],
    [HazzardAnswerHighlights.KEY,{label:'Answer-key highlights',fresh:'answer-key highlights',empty:HazzardAnswerHighlights.empty}],
    [PLACE_KEY,{label:'Reading place',fresh:'reading place',empty:()=>({chapters:{}})}],
    [BOOKMARK_KEY,{label:'Bookmarks',fresh:'bookmarks',empty:()=>[]}],
    [READING_KEY,{label:'Reading progress',fresh:'reading progress',empty:()=>({chapters:{}})}],
    [DRILL_KEY,{label:'Drill grades',fresh:'drill grades',empty:()=>({})}],
    [MOCK_KEY,{label:'Legacy mock progress',fresh:'legacy mock progress',empty:()=>({ids:[],grades:{},revealed:[]})}],
    [MISSED_KEY,{label:'Missed questions',fresh:'missed questions',empty:()=>({questions:{}})}],
    [REMOVALS_KEY,{label:'Deletion records',fresh:'deletion records',empty:emptyRemovals}],
    [HazzardMCQ.SETTINGS_KEY,{label:'Practice settings',fresh:'practice settings',empty:()=>({version:1,includeStandout:false,shufflePastOptions:true,generatedSelected:true,drillSelected:true,at:0})}],
    [HazzardMCQ.PLACE_KEY,{label:'Practice place',fresh:'practice place',empty:()=>({version:1,screen:'bank',id:null,scroll:0})}],
    [HazzardMCQ.LOG_KEY,{label:'Weekly answer log',fresh:'weekly log',empty:HazzardMCQ.emptyLog}],
    [HazzardMCQ.BAD_KEY,{label:'Bad question flags',fresh:'bad flags',empty:HazzardMCQ.emptyBad}],
    [HazzardReview.KEY,{label:'Review history',fresh:'review',empty:()=>({version:1,items:{},seed:{count:0,at:Date.now()},settings:{size:30,at:0},batch:null,batchAt:0})}],
    [HazzardMCQ.KEY,{label:'Answers',fresh:'answers',empty:()=>({version:1,answers:{}})}],
    [HazzardMCQ.SAVED_KEY,{label:'Saved revision',fresh:'saved revision',empty:HazzardMCQ.emptySaved}],
    [HazzardMCQ.FLAGS_KEY,{label:'Topic flags',fresh:'topic flags',empty:()=>({version:1,flags:{},lawTopics:{ids:[],at:0}})}],
    [HazzardMCQ.GENERATED_FLAGS_KEY,{label:'Generated-practice flags',fresh:'generated-practice flags',empty:()=>[]}],
    [HazzardMCQ.SYSTEM_KEY,{label:'Source choices',fresh:'source choices',empty:()=>({version:1,selected:false,at:0,flags:{}})}],
    [HazzardMCQ.PAPER_KEY,{label:'Saved paper',fresh:'paper',empty:()=>({version:1,settings:{length:25,sources:['past','practice'],year:'all',level:'all',topic:'all'},paper:null,at:0})}],
    [HazzardExamAttempts.KEY,{label:'Full past papers',fresh:'past papers',empty:()=>({version:1,at:0,session:null,history:{}})}],
    [HazzardPlan.KEY,{label:'Exam date and error log',fresh:'exam date and error log',empty:HazzardPlan.empty}]
  ]);
  function protectedStore(key){
    if(!protectedStores.has(key)&&highlightKey(key)){
      const chapterId=key.slice('stage-a-highlights-v1:'.length);
      protectedStores.set(key,{label:'Highlights ('+chapterId+')',fresh:'highlights',empty:()=>({version:1,chapterId,marks:{},history:[]})});
    }
    return protectedStores.get(key);
  }
  const unreadable=new Map(),recoverySnapshots=new Map();
  const practiceKeys=[HazzardMCQ.PLACE_KEY,HazzardMCQ.SETTINGS_KEY];
  let practiceCopies=new Map();
  let practiceRecoveryReady=false;
  function recoverPractice(key,raw){
    if(!practiceRecoveryReady||!practiceKeys.includes(key))return false;
    const copy=practiceCopies.get(key);
    if(raw===null&&!copy&&!rawValue(HazzardMCQ.VIEW_KEY))return false;
    let local=null;try{local=JSON.parse(raw);}catch{}
    let replacement=copy;
    if(key===HazzardMCQ.SETTINGS_KEY){
      const prefs=copy?JSON.parse(copy):HazzardMCQ.defaultPracticeSettings();
      if(isRecord(local)){
        for(const name of Object.keys(prefs))if(typeof prefs[name]==='boolean'&&typeof local[name]==='boolean')prefs[name]=local[name];
        if(Number.isFinite(local.at)&&local.at>=0)prefs.at=local.at;
      }
      if(!copy||isRecord(local))replacement=JSON.stringify(prefs);
    }else{
      if(isRecord(local)){
        for(const view of [local,local.view])if(view&&Number.isFinite(view.scroll))view.scroll=Math.max(0,view.scroll);
        if(HazzardMCQ.validPracticePlace(local))replacement=JSON.stringify(local);
      }
      if(!replacement){
        let view;try{view=JSON.parse(rawValue(HazzardMCQ.VIEW_KEY));}catch{}
        const known=HazzardMCQ.validView(view);
        replacement=JSON.stringify({version:1,screen:'bank',id:known?view.id:null,scroll:known?view.scroll:0});
      }
    }
    if(!validRaw(key,replacement))return false;
    // Preserve the exact damaged bytes first. Nothing else in the notebook is replaced.
    if(raw!==null){
      const saved=preserveUnreadable(key,raw);
      if(!saved||rawValue(saved)!==raw)return false;
    }
    if(rawValue(key)!==raw)return false;
    putRaw(key,replacement);unreadable.delete(key);
    return true;
  }
  function unreadableKey(key,raw,pending={}){
  const date=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format().replaceAll('-','');
  const base=key+'-unreadable-'+date;let side=base;
    if(raw===null)return;
    const taken=name=>Object.hasOwn(pending,name)?pending[name]:rawValue(name);
    for(let i=2;taken(side)!==null&&taken(side)!==raw;i++)side=base+'-'+i;
    return side;
  }
  function preserveUnreadable(key,raw){
    if(typeof raw!=='string')return;
    const side=unreadableKey(key,raw);
    if(rawValue(side)===null)putRaw(side,raw);
    if(rawValue(side)!==raw)throw Error(HazzardHealth.trouble.original);
    return side;
  }
  // scrollTop is fractional (and may overscroll on phones); the layout heights are rounded.
  function normalizePlaces(value){
    if(!isRecord(value))return value;
    for(const p of [...Object.values(value.chapters||{}),value.last]){
      if(isRecord(p)&&Number.isFinite(p.ratio))p.ratio=Math.max(0,Math.min(1,p.ratio));
    }
    return value;
  }
  function mergePlaces(local={},incoming={}){
    const newer=(a,b)=>(!a||(b&&b.at>a.at))?b:a;
    const chapters={...incoming.chapters,...local.chapters};
    for(const id of Object.keys(incoming.chapters||{}))chapters[id]=newer(local.chapters?.[id],incoming.chapters[id]);
    // Sections sheet choices merge group by group, each by its own time (sheetTimes; an older
    // record without it uses sheetAt), apart from the reading position. An equal time keeps this device's.
    const SHEET=['sheetOpen','sheetClosed','sheetTimes','sheetAt'];
    const hasSheet=p=>SHEET.some(k=>p[k]!==undefined);
    const choices=p=>{
      const out=new Map(),base=Number.isFinite(p.sheetAt)?p.sheetAt:0,times=isRecord(p.sheetTimes)?p.sheetTimes:{};
      for(const [list,open] of [[p.sheetClosed,false],[p.sheetOpen,true]])
        for(const k of Array.isArray(list)?list:[])out.set(k,{open,at:Number.isFinite(times[k])?times[k]:base});
      return out;
    };
    for(const id of Object.keys(incoming.chapters||{})){
      const a=local.chapters?.[id],b=incoming.chapters[id];if(!a||!b||!(hasSheet(a)||hasSheet(b)))continue;
      const mine=choices(a),theirs=choices(b),merged=new Map(mine);
      for(const [k,c] of theirs)if(!merged.has(k)||c.at>merged.get(k).at)merged.set(k,c);
      const opened=[],closed=[],times={};
      for(const [k,c] of merged){(c.open?opened:closed).push(k);times[k]=c.at;}
      const next={...chapters[id]};for(const k of SHEET)delete next[k];
      if(opened.length)next.sheetOpen=opened;
      if(closed.length)next.sheetClosed=closed;
      if(merged.size)next.sheetTimes=times;
      const at=Math.max(Number.isFinite(a.sheetAt)?a.sheetAt:-Infinity,Number.isFinite(b.sheetAt)?b.sheetAt:-Infinity);
      if(Number.isFinite(at))next.sheetAt=at;
      chapters[id]=next;
    }
    for(const [id,b] of Object.entries(incoming.chapters||{})){
      const a=local.chapters?.[id];
      const chosen=(b.summaryModeAt||0)>(a?.summaryModeAt||0)?b:a;
      if(chosen?.summaryModeAt&&['quick','full'].includes(chosen.summaryMode))
        chapters[id]={...chapters[id],summaryMode:chosen.summaryMode,summaryModeAt:chosen.summaryModeAt};
    }
    return {...incoming,...local,chapters,last:newer(local.last,incoming.last)};
  }
  function repairPlace(raw){
    if(!raw)return null;
    try{
      const value=normalizePlaces(JSON.parse(raw));
      validateNotebookValue(PLACE_KEY,value);
      return value;
    }catch{return null;}
  }
  function mergeHighlightStore(current,incoming){
    const merged={...incoming,...current,version:1,chapterId:current.chapterId||incoming.chapterId,marks:{...(current.marks||{})}};
    if(current.ranges||incoming.ranges)merged.ranges={...(current.ranges||{})};
    if(current.history||incoming.history)merged.history=[...(current.history||[])];
    const keepHistory=m=>{
      if(merged.marks[m.id]?.text===m.text)return;
      const history=merged.history??=[],i=history.findIndex(x=>x.id===m.id&&x.text===m.text);
      if(i<0)history.push(m);else if(addTime(m)>addTime(history[i]))history[i]=m;
    };
    for(const [id,mark] of Object.entries(incoming.marks||{})){
      if(!Object.hasOwn(merged.marks,id))merged.marks[id]=mark;
      else{const old=merged.marks[id];if(addTime(mark)>addTime(old)){merged.marks[id]=mark;if(old.text!==mark.text)keepHistory({id,...old});}else if(old.text!==mark.text)keepHistory({id,...mark});}
    }
    for(const mark of incoming.history||[])keepHistory(mark);
    if(!incoming.ranges)return merged;
    // A backup can contain thousands of marks. Index each saved passage
    // once, keeping the first match just as the ordered lookup did.
    const rangesByText=new Map();
    for(const [id,mark] of Object.entries(merged.ranges)){
      const signature=rangeSignature(mark);
      if(!rangesByText.has(signature))rangesByText.set(signature,id);
    }
    for(const [id,mark] of Object.entries(incoming.ranges)){
      const signature=rangeSignature(mark),same=rangesByText.get(signature);
      if(same!==undefined){if(addTime(mark)>addTime(merged.ranges[same]))merged.ranges[same]=mark;continue;}
      let target=id,n=1;while(Object.hasOwn(merged.ranges,target))target=id+'-restored-'+n++;
      merged.ranges[target]=mark;rangesByText.set(signature,target);
    }
    return merged;
  }
  // Recovery runs only on malformed stores. Check each record with its usual
  // owner. A safety copy may supply the same damaged record, never unrelated
  // rows that have since been edited or deliberately removed.
  function salvage(key,raw,copyRaw){
    const spec=protectedStore(key);
    if(!spec||typeof raw!=='string')return null;
    try{
      const empty=spec.empty(),value=JSON.parse(raw),copy=copyRaw&&validRaw(key,copyRaw)?JSON.parse(copyRaw):null;
      if(Array.isArray(empty)?!Array.isArray(value):!isRecord(value))return null;
      if(empty.version&&value.version!==empty.version)return null;
      if(highlightKey(key)&&value.chapterId!==empty.chapterId)return null;
      let damaged=0,restored=0;
      const valid=v=>{try{validateNotebookValue(key,v);return true}catch{return false}};
      function replacement(old,accept){
        damaged++;
        if(old!==undefined&&accept(old)){restored++;return old;}
      }
      function rows(items,older,accept){
        if(!isRecord(items))return;
        for(const [id,item] of Object.entries(items)){
          if(accept(id,item))continue;
          const old=older&&Object.hasOwn(older,id)?older[id]:undefined;
          const match=replacement(old,v=>accept(id,v));
          if(match===undefined)delete items[id];else items[id]=match;
        }
      }
      // Logs have multiple attempts for one question. Use the attempt's
      // own identity to replace just that attempt, not the entire list.
      function list(items,older,accept,identity){
        const out=[];
        for(const item of items){
          if(accept(item)){out.push(item);continue;}
          const id=identity(item);
          const match=replacement(id!=null?older?.find(x=>identity(x)===id):undefined,accept);
          if(match!==undefined)out.push(match);
        }
        return out;
      }
      const field=name=>rows(value[name],copy?.[name],(id,item)=>valid({...empty,[name]:{[id]:item}}));
      let result=value;
      if(Array.isArray(value)){
        result=list(value,copy,x=>valid([x]),x=>key===BOOKMARK_KEY?x?.at:x?.id&&x.id+'@'+x.at);
      }else if(highlightKey(key)){
        field('marks');field('ranges');
        if(Array.isArray(value.history))value.history=list(value.history,copy?.history,x=>valid({...empty,history:[x]}),x=>x?.id&&x.id+'@'+x.at);
      }else if(key===HazzardMCQ.LOG_KEY){
        for(const [id,items] of Object.entries(value.items||{})){
          if(!Array.isArray(items)||!HazzardMCQ.questionId(id))continue;
          value.items[id]=list(items,copy?.items[id],x=>valid({...empty,items:{[id]:[x]}}),x=>x?.[3]);
        }
        field('items');
      }else if(key===REMOVALS_KEY){
        field('bookmarks');field('generatedFlags');
        for(const [id,entries] of Object.entries(value.highlights||{})){
          rows(entries,copy?.highlights[id],(name,at)=>valid({...empty,highlights:{[id]:{[name]:at}}}));
        }
        field('highlights');
      }else if(key===DRILL_KEY||key===MOCK_KEY){
        const progress=(record,old)=>{
          if(!isRecord(record))return;
          rows(record.grades,old?.grades,(_,g)=>g===0||g===1);
          for(const name of ['ids','revealed','retryIds'])if(Array.isArray(record[name])){
            record[name]=list(record[name],null,x=>typeof x==='string',()=>null);
          }
        };
        if(key===DRILL_KEY){
          for(const [id,record] of Object.entries(value.chapters||{}))progress(record,copy?.chapters?.[id]);
          field('chapters');
        }else progress(value,copy);
      }else if(key===HazzardExamAttempts.KEY){
        field('history');
        const session=value.session,old=copy?.session?.id===session?.id?copy?.session:null;
        if(isRecord(session)&&Array.isArray(session.ids)){
          rows(session.answers,old?.answers,(id,n)=>session.ids.includes(id)&&Number.isInteger(n)&&n>=0&&n<=4);
          if(!valid(value)&&valid({...value,session:{...session,position:0}})){
            session.position=replacement(old?.position,position=>valid({...value,session:{...session,position}}))??0;
          }
        }
        // A submitted paper and its commit are one transaction. Never
        // assemble a submission from the answers of another attempt.
        if(!valid(value)&&valid({...value,session:null})){
          const prior=replacement(old||undefined,x=>valid({...value,session:x}));
          value.session=prior??null;
        }
      }else if(key===HazzardMCQ.PAPER_KEY){
        const paper=value.paper;
        if(isRecord(paper)&&Array.isArray(paper.ids)){
          const old=copy?.paper&&paper.startedAt===copy.paper.startedAt&&JSON.stringify(paper.ids)===JSON.stringify(copy.paper.ids)?copy.paper:null;
          rows(paper.answers,old?.answers,(id,a)=>paper.ids.includes(id)&&HazzardMCQ.validStore({version:1,answers:{[id]:a}})&&
            (a.unsure===undefined||typeof a.unsure==='boolean'));
          if(!valid(value)&&valid({...value,paper:{...paper,position:0}})){
            paper.position=replacement(old?.position,position=>valid({...value,paper:{...paper,position}}))??0;
          }
        }
      }else if(key===HazzardReview.KEY){
        field('items');
        const batch=value.batch;
        if(isRecord(batch)&&Array.isArray(batch.ids)){
          const old=copy?.batch?.day===batch.day?copy?.batch:null;
          rows(batch.answers,old?.answers,(id,a)=>batch.ids.includes(id)&&HazzardMCQ.validStore({version:1,answers:{[id]:a}}));
        }
      }else if(key===HazzardMCQ.PLACE_KEY){
        rows(value.retryAnswers,copy?.id===value.id?copy?.retryAnswers:null,(id,a)=>HazzardMCQ.validStore({version:1,answers:{[id]:a}}));
      }else{
        for(const name of ['answers','items','questions','topics','flags','chapters','cards','errors','grades']){
          if(Object.hasOwn(empty,name))field(name);
        }
      }
      // A single bad setting, timer, last place or batch is independent
      // of a good record collection. Keep the other fields verbatim.
      if(!valid(result)&&!Array.isArray(result)){
        for(const name of Object.keys(empty)){
          if(name==='version'||name==='chapterId'||isRecord(empty[name])&&!Object.keys(empty[name]).length)continue;
          const fresh={...result,[name]:empty[name]};
          if(!valid(fresh))continue;
          const old=replacement(copy?.[name],x=>valid({...result,[name]:x}));
          result=old===undefined?fresh:{...result,[name]:old};
          break;
        }
      }
      if(!damaged||!valid(result))return null;
      return {value:result,damaged,restored};
    }catch{return null;}
  }
  // The newest safety copy still holds this record and no window removed it: the phone dropped it while the page was
  // open. Put it back, with everything dropped alongside it, before a read or a new answer builds on an empty record.
  let latestCopy={};
  const removedKeys=new Set();
  function putBack(key){
    const dropped=name=>Object.hasOwn(latestCopy,name)&&!removedKeys.has(name)&&!retiredKeys.has(name)&&name!==HazzardMCQ.SETTINGS_KEY&&
      rawValue(name)===null&&validRaw(name,latestCopy[name]);
    if(!dropped(key))return null;
    for(const name of Object.keys(latestCopy).filter(dropped)){
      try{putRaw(name,latestCopy[name]);}catch{continue;}
      invalidateStudyValues(name);status.restored++;
    }
    return rawValue(key);
  }
  const repairs=new Map();
  function repairNotice(){
    return [...repairs.values()].join(' ');
  }
  function recoverRecords(key,raw,spec){
    const latest=latestCopy[key];
    const copy=latest&&latest!==raw&&validRaw(key,latest)?latest:recoverySnapshots.get(key)?.raw;
    const fixed=salvage(key,raw,copy);
    if(!fixed)return false;
    const {value,damaged,restored}=fixed;
    try{
      preserveUnreadable(key,raw);
      if(rawValue(key)!==raw)return false;
      putRaw(key,JSON.stringify(value));
    }catch{
      // A full phone cannot safely hold both copies. Read the good rows
      // without throwing away the original or claiming the change was saved.
      unreadable.set(key,{raw,value,partial:true});
      return true;
    }
    unreadable.delete(key);invalidateStudyValues(key);
    repairs.set(key,HazzardHealth.repaired(spec.label,damaged,restored));
    queueMicrotask(notify);
    return true;
  }
  // A single, synchronous grade under the notebook lock can read the log
  // through validation, scoring, the refreshed counts and the rollback guard.
  // Never reuse that value after yielding, or after a repair or restore.
  let gradeLog;
  function withGradeLog(work){
    if(gradeLog)return work();
    gradeLog={};
    try{return work();}finally{gradeLog=null;}
  }
  function storedValue(key){
    if(!gradeLog||key!==HazzardMCQ.LOG_KEY)return rawValue(key);
    if(gradeLog.raw!==undefined)return gradeLog.raw;
    const raw=rawValue(key);
    if(raw!==null&&validRaw(key,raw))gradeLog.raw=raw;
    return raw;
  }
  function protect(key){
    const spec=protectedStore(key);if(!spec)return false;
    const raw=storedValue(key);
    if(validRaw(key,raw)){unreadable.delete(key);return false;}
    if(raw!==null&&practiceRecoveryReady&&recoverRecords(key,raw,spec))return unreadable.has(key);
    if(key===explanationFlagsKey&&raw!==null){
      const copy=latestCopy[key]??recoverySnapshots.get(key)?.raw;
      if(validRaw(key,copy))try{
        preserveUnreadable(key,raw);
        putRaw(key,copy);unreadable.delete(key);return false;
      }catch{/* Leave the primary untouched if its side copy does not fit. */}
    }
    if(practiceKeys.includes(key)){
      try{if(recoverPractice(key,raw))return false;}catch{/* Keep an unreadable primary when storage is full. */}
    }
    if(raw===null){putBack(key);unreadable.delete(key);return false;}
    const fixed=key===PLACE_KEY?repairPlace(raw):null;
    if(fixed){
      try{
        preserveUnreadable(key,raw);
        putRaw(key,JSON.stringify(fixed));unreadable.delete(key);return false;
      }catch{/* Leave the damaged original intact when its side copy does not fit. */}
    }
    if(unreadable.get(key)?.raw!==raw){
      try{preserveUnreadable(key,raw);}catch{/* The original remains intact even if storage is full. */}
      unreadable.set(key,{raw,value:spec.empty()});
    }
    return true;
  }
  function blockedKeys(){
    for(const key of storageKeys()){
      if(highlightKey(key))protectedStore(key);
    }
    for(const key of protectedStores.keys())protect(key);
    return [...unreadable.keys()];
  }
  function readProtected(key,fallback){
    if(protect(key))return structuredClone(unreadable.get(key).value);
    const raw=rawValue(key);return raw===null?fallback():JSON.parse(raw);
  }
  // Callers borrow these records for reading and copy any containers they edit.
  // The raw comparison also catches same-tab restores and writes before a queued
  // cross-tab storage event has run.
  function readStudy(key,fallback,protectedRead=false){
    if(protect(key)&&(protectedRead||unreadable.get(key)?.partial))return structuredClone(unreadable.get(key).value);
    const raw=storedValue(key)??putBack(key);
    if(raw===null)return fallback();
    if(!validRaw(key,raw))throw Error(HazzardHealth.trouble.blockedStore);
    return studyValues.get(key).value;
  }
  function applySavedRemovals(records){
    for(const key of storageKeys()){
      if(key!==BOOKMARK_KEY&&key!==HazzardMCQ.GENERATED_FLAGS_KEY&&!highlightKey(key))continue;
      const inMemory=protect(key),value=inMemory?unreadable.get(key).value:JSON.parse(rawValue(key));
      const next=applyRemovals(key,value,records),raw=JSON.stringify(next);
      if(raw===JSON.stringify(value))continue;
      if(inMemory)unreadable.get(key).value=next;else putRaw(key,raw);
    }
  }
  function startFresh(key){
    invalidateStudyValues(key);
    if(!protect(key))return;
    const spec=protectedStores.get(key);
    if(!confirm('Start '+spec.fresh+' fresh? Temporary changes will be lost. The unreadable original will be kept.'))return;
    const prior=unreadable.get(key).raw;
    preserveUnreadable(key,prior);
    if(rawValue(key)!==prior)throw Error(HazzardHealth.trouble.changedNotebook);
    const base=spec.empty();
    const next=key===REMOVALS_KEY?mergeRemovals(base,unreadable.get(key).value):base;
    try{putRaw(key,JSON.stringify(next));}catch(error){throw storageFull(error);}
    unreadable.delete(key);
    if(key===REMOVALS_KEY)applySavedRemovals(next);
    if(key===HazzardPlan.KEY&&installed&&snapshotsAvailable)
      transaction('readwrite',store=>store.delete(noteId)).catch(error=>setError('snapshot',snapshotFailure(error),error));
    snapshot();
  }
  function snapshotTime(at){
    const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at);
    const part=name=>parts.find(p=>p.type===name).value;
    return part('day')+'.'+part('month')+'.'+part('year')+' '+part('hour')+':'+part('minute');
  }
  async function snapshotFor(key){
    const selected=recoverySnapshots.get(key);
    const row=selected&&snapshotsAvailable&&(await rows()).find(r=>r.id===selected.id);
    return row&&row.hash===selected.hash&&Object.hasOwn(row.storage,key)&&await usable(row)?row:null;
  }
  async function recoverLocalPlace(){
    if(!protect(PLACE_KEY))return false;
    const row=await snapshotFor(PLACE_KEY);
    return row&&recoverPlace(row.storage[PLACE_KEY]);
  }
  async function recoverLocalHighlight(key){
    if(!highlightKey(key)||!protect(key))return false;
    const row=await snapshotFor(key);
    if(!row||!validRaw(key,row.storage[key]))return false;
    const blocked=unreadable.get(key);
    if(!blocked||rawValue(key)!==blocked.raw)return false;
    try{preserveUnreadable(key,blocked.raw);}catch{return false;}
    const merged=mergeHighlightStore(blocked.value,JSON.parse(row.storage[key]));
    validateNotebookValue(key,merged);
    putRaw(key,JSON.stringify(merged));
    unreadable.delete(key);
    status.restored++;
    return true;
  }
  async function restoreSnapshot(key){
    invalidateStudyValues(key);
    if(!protect(key))return;
    const prior=unreadable.get(key).raw,row=await snapshotFor(key);
    if(!row)throw Error(HazzardHealth.trouble.copyLost);
    if(!confirm('Restore '+protectedStore(key).fresh+' from '+snapshotTime(row.at)+'? Temporary changes will be lost. The unreadable original will be kept.'))return;
    preserveUnreadable(key,prior);
    if(rawValue(key)!==prior)throw Error(HazzardHealth.trouble.changedNotebook);
    // Explicit recovery keeps the raw side copy; recovered removals also prune deleted marks.
    if(!protect(key))return;
    const records=key===REMOVALS_KEY?mergeRemovals(JSON.parse(row.storage[key]),unreadable.get(key).value):null;
    try{putRaw(key,records?JSON.stringify(records):row.storage[key]);}catch(error){throw storageFull(error);}
    unreadable.delete(key);
    if(records)applySavedRemovals(records);
    snapshot();
  }
  function recoverPlace(raw){
    if(!protect(PLACE_KEY))return false;
    const copy=repairPlace(raw);
    if(!copy)return false;
    const blocked=unreadable.get(PLACE_KEY);
    let old;
    try{old=JSON.parse(blocked.raw);}catch{}
    const salvage={chapters:{}};
    for(const [id,p] of Object.entries(old?.chapters||{})){
      const part=normalizePlaces({chapters:{[id]:p}});
      if(validRaw(PLACE_KEY,JSON.stringify(part)))Object.assign(salvage.chapters,part.chapters);
    }
    if(old?.last&&validRaw(PLACE_KEY,JSON.stringify(normalizePlaces({last:old.last}))))salvage.last=old.last;
    preserveUnreadable(PLACE_KEY,blocked.raw);
    const merged=mergePlaces(mergePlaces(salvage,copy),blocked.value);
    validateNotebookValue(PLACE_KEY,merged);
    putRaw(PLACE_KEY,JSON.stringify(merged));unreadable.delete(PLACE_KEY);
    status.restored++;return true;
  }
  function recoveryHTML(reader=false,blocked=blockedKeys()){
    const {escape}=HazzardMCQ;
    return blocked.filter(key=>reader===null||readerStore(key)===reader||sharedRecoveryStore(key)).map(rawKey=>{const spec=protectedStores.get(rawKey),saved=recoverySnapshots.get(rawKey),key=escape(rawKey);
      const local=saved?'<button data-storage-snapshot="'+key+'">Restore latest local snapshot ('+snapshotTime(saved.at)+')</button> ':'';
      return '<section class="mcq-recovery" role="alert"><p>'+escape(HazzardHealth.recovery(spec.label))+'</p>'+local+'<button data-storage-file>Restore from file</button> <button data-storage-fresh="'+key+'">Start '+spec.fresh+' fresh</button><p class="meta">'+HazzardHealth.trouble.heldWork+'</p></section>';
    }).join('');
  }
  // Each source keeps its own message and clears it only on its own success. Update and
  // restore wait only for the snapshot source; the others are shown, never blocking.
  const errors={snapshot:'',archive:'',recovery:'',migration:''};
  const status={persisted:null,restored:0,snapshotAt:null,skipped:[],errors,
    get error(){return errors.snapshot||errors.archive||errors.recovery||errors.migration||'';},
    get snapshotError(){return errors.snapshot;}};
  const notify=()=>dispatchEvent(new CustomEvent('hazzard-storage-status',{detail:{...status}}));
  function setError(source,message,cause){
    if(cause!==undefined)try{HazzardHealth.error('storage '+source,cause);}catch{}
    errors[source]=message||'';notify();
  }
  const snapshotFailure=error=>HazzardHealth.isQuota(error)?HazzardHealth.trouble.snapshotSpace:
    HazzardHealth.trouble.snapshot;
  // Storage-full reaches the reader as one plain sentence; name and cause are kept for checks and logs.
  function storageFull(error){
    if(!HazzardHealth.isQuota(error))return error;
    const plain=new Error(HazzardHealth.NOTEBOOK_FULL,{cause:error});plain.name='QuotaExceededError';return plain;
  }
  const persistence=(async()=>{try{status.persisted=typeof navigator.storage?.persist==='function'?await navigator.storage.persist():null;}catch{status.persisted=null;}notify();return status.persisted;})();
  async function requestPersistence(){
    try{await navigator.storage?.persist?.();status.persisted=await navigator.storage?.persisted?.()??false;}catch{status.persisted=false;}notify();return status.persisted;
  }
  let snapshotsAvailable=false,tail=Promise.resolve(),queuedPayload=null;
  let notebook=HazzardDatabase(DB_NAME,connection=>{
    connection.createObjectStore(STORE,{keyPath:'id',autoIncrement:true});
  },HazzardHealth.trouble.blocked,()=>{queuedPayload=null;});
  // Different questions still write the same answer, schedule and attempt
  // stores. Hold one origin-wide lock across the read and every related write.
  // Snapshot commits use their own lock, so a restore can await them here.
  async function withWriteLock(work){
    const locked=async()=>{await synchronize();return work();};
    return navigator.locks?.request?navigator.locks.request('hazzard-notebook-write',locked):locked();
  }
  async function transaction(mode,work){
    const go=()=>notebook.run(STORE,mode,tx=>work(tx.objectStore(STORE)),{durability:'strict'});
    try{return await go();}
    catch(error){
      if(!HazzardUnreadable(error))throw error;
      // A copy that a dying phone left unreadable must not hide the others, nor stop every later copy and with it the update.
      try{HazzardHealth.error('storage copy',error);}catch{}
      // It gets a minute to become readable, as the study log does. The only copy goes only when a new one takes its place.
      await notebook.mend(STORE,undefined,{patience:60000,replace:async left=>{
        if(left.some(id=>typeof id==='number'||String(id).startsWith(dayId(''))))return null;
        const storage=capture(false,new Set(blockedKeys()));
        return {version:1,at:Date.now(),storage,hash:await hash(storage)};
      }});
      return go();
    }
  }
  // Local storage is small, and a single log or a year's chapter marks can
  // exhaust it. Leave older readers their original values. Once the growing
  // records reach this limit, keep their complete v1 strings in IndexedDB.
  // Only edits since the last checkpoint need synchronous local space.
  const ROOM=1450000, FOLD=160000, tailKey='hazzard-notebook-edits-v1';
  const largeKey=key=>highlightKey(key)||[HazzardMCQ.KEY,HazzardMCQ.LOG_KEY,HazzardReview.KEY,HazzardAnswerHighlights.KEY,explanationFlagsKey,HazzardPlan.KEY,REMOVALS_KEY].includes(key);
  const physical=()=>Object.fromEntries(Object.keys(localStorage).filter(largeKey).map(k=>[k,localStorage.getItem(k)]));
  const units=data=>Object.values(data).reduce((n,v)=>n+(v?.length||0),0);
  const changed=()=>Error(HazzardHealth.trouble.changedNotebook);
  let volume=null,edits={},tailRaw=null,live={},moving=false,sequence=0;
  const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

  // Changed rows are sufficient even when a fresh answer moves to the
  // front of the object. Preserve its place, the complete attempt list
  // (including times), batch data and all unchanged rows.
  function difference(key,before,raw){
    const field=key===HazzardMCQ.KEY?'answers':key===HazzardPlan.KEY?'errors':'items';
    if(!before||!raw||highlightKey(key)||key===REMOVALS_KEY||!validRaw(key,before))return raw;
    const source=JSON.parse(before)[field],next=JSON.parse(raw),rows=next[field];
    const put={},drop=[];
    for(const id of Object.keys(rows))if(!same(rows[id],source[id]))put[id]=rows[id];
    for(const id of Object.keys(source))if(!Object.hasOwn(rows,id))drop.push(id);
    // Preserve JSON object order on restart. An ordinary grade only
    // moves a few changed rows, so store their positions, not 7,000 IDs.
    const names=Object.keys(rows),positions=[];
    for(const [index,id] of names.entries())if(Object.hasOwn(put,id))positions.push([index,id]);
    const rest=Object.keys(source).filter(id=>!Object.hasOwn(put,id)&&Object.hasOwn(rows,id));
    const order=names.filter(id=>!Object.hasOwn(put,id));
    next[field]=null;
    return {field,put,drop,next,positions,...(!same(rest,order)?{order}:null)};
  }
  function applyEdit(before,edit){
    if(!isRecord(edit))return edit;
    const {field,put,drop,next}=edit,rows=JSON.parse(before)[field];
    for(const id of drop)delete rows[id];
    const order=edit.order||Object.keys(rows).filter(id=>!Object.hasOwn(put,id));
    for(const [index,id] of edit.positions)order.splice(index,0,id);
    const updated=Object.fromEntries(order.map(id=>[id,Object.hasOwn(put,id)?put[id]:rows[id]]));
    return JSON.stringify({...next,[field]:updated});
  }
  function loadEdits(raw){
    const saved=JSON.parse(raw);
    if(saved.id!==volume.id||saved.pending)throw changed();
    const data={...volume.data};
    for(const [key,edit] of Object.entries(saved.edits)){
      if(!largeKey(key))throw changed();
      const value=applyEdit(data[key],edit);
      if(value===null)delete data[key];
      else if(validRaw(key,value))data[key]=value;
      else throw changed();
    }
    edits=saved.edits;live=data;tailRaw=raw;sequence=saved.sequence||0;invalidateStudyValues();
  }
  function refreshEdits(writing=false){
    const raw=localStorage.getItem(tailKey);
    if(raw===tailRaw)return;
    // The storage event can arrive while the other tab is publishing
    // its verified generation. Keep reading this complete copy until
    // synchronize() has loaded the new one. Never write on the old base.
    const marker=JSON.parse(raw);
    if(!volume||!marker||marker.pending||marker.id!==volume.id){
      if(writing)throw changed();
      return;
    }
    loadEdits(raw);
  }
  function rawValue(key){
    if(!largeKey(key))return localStorage.getItem(key);
    if(!moving&&!batching)refreshEdits();
    return volume?live[key]??null:localStorage.getItem(key);
  }
  function storageKeys(){
    if(!moving&&!batching)refreshEdits();
    const list=Object.keys(localStorage);
    return volume?list.filter(k=>!largeKey(k)).concat(Object.keys(live)):list;
  }
  function putRaw(key,raw){
    if(!largeKey(key))return raw===null?localStorage.removeItem(key):localStorage.setItem(key,raw);
    if(moving)throw changed();
    if(!batching)refreshEdits(true);
    if(!volume)return raw===null?localStorage.removeItem(key):localStorage.setItem(key,raw);
    if((live[key]??null)===raw)return;
    const patch={...edits};
    if((volume.data[key]??null)===raw)delete patch[key];
    else patch[key]=difference(key,volume.data[key],raw);
    if(!batching)saveEdits(patch);
    edits=patch;
    if(raw===null)delete live[key];else live[key]=raw;
  }

  // The old reader must never try to restore an oversized snapshot to
  // localStorage. Its database remains intact. Copy its history once into
  // an independent database, without upgrading a schema under an open tab.
  const LARGE_DB=DB_NAME+'-large',PRIMARY='notebook';
  const largeDB=HazzardDatabase(LARGE_DB,db=>{
    db.createObjectStore(STORE,{keyPath:'id',autoIncrement:true}).createIndex('byDate',['at','hash']);
    db.createObjectStore(PRIMARY);
  },HazzardHealth.trouble.blocked,()=>{queuedPayload=null;});
  const primary=(mode,work)=>largeDB.run(PRIMARY,mode,tx=>work(tx.objectStore(PRIMARY)),{durability:'strict'});
  const journal=id=>JSON.stringify({id,edits:{}});
  const physicalPut=(key,value)=>value===null?localStorage.removeItem(key):localStorage.setItem(key,value);
  const volumeData=()=>volume?{...live}:physical();
  const identical=(a,b)=>Object.keys(a).length===Object.keys(b).length&&Object.keys(a).every(k=>a[k]===b[k]);
  function examSoon(changes=[]){
    const today=HazzardReview.date(),last=HazzardReview.plus(today,60);
    const proposed=changes.find(c=>c.key===HazzardPlan.KEY);
    const dates=[HazzardPlan.examDate(),proposed?.next&&JSON.parse(proposed.next).examDate];
    return dates.some(at=>at>=today&&at<=last);
  }
  function chooseVolume(row,raw){
    volume=row;notebook=largeDB;
    loadEdits(raw);
    queuedPayload=null;
  }
  async function openVolume(startup=false){
    let raw=localStorage.getItem(tailKey);
    if(!startup&&raw===tailRaw)return;
    if(!volume&&!raw&&indexedDB.databases&&!(await indexedDB.databases()).some(db=>db.name===LARGE_DB))return;
    let state=JSON.parse(raw);
    if(volume&&state?.id===volume.id&&!state.pending){refreshEdits();return;}
    const row=await primary('readonly',store=>store.get('active'));
    if(localStorage.getItem(tailKey)!==raw)throw changed();
    if(!row&&!raw)return;
    if(row&&!state?.pending){
      const copy=await primary('readonly',store=>store.get('edits'));
      const held=copy&&JSON.parse(copy);
      if(held?.id===row.id&&(state?.id!==row.id||held.sequence>(state.sequence||0))){
        if(localStorage.getItem(tailKey)!==raw)throw changed();
        localStorage.setItem(tailKey,copy);
        raw=copy;state=held;
      }
    }
    if(row&&row.digest!==await hash([row.id,row.data,row.legacy,row.side]))throw changed();
    if(state?.pending||row&&row.id!==state?.id){
      // If the app closed in the middle of a restore, the strict
      // transaction decides which half of the small writes to replay.
      const committed=!!row&&row.id===state?.pending?.id;
      const changes=state?.pending?.side||row?.side||[];
      const forward=committed||!state?.pending;
      for(const {key,next,previous} of changes){
        if(localStorage.getItem(key)===(forward?previous:next))physicalPut(key,forward?next:previous);
      }
      const marker=row?(state?.id===row.id?JSON.stringify({id:row.id,edits:state.edits,sequence:state.sequence}):journal(row.id)):null;
      physicalPut(tailKey,marker);
      if(row)chooseVolume(row,marker);
    }else if(row)chooseVolume(row,raw);
    else throw changed();
  }

  // Limit an older client's contribution to entries it actually edited.
  // In particular an unchanged local copy must not undo a later Go back.
  function legacyChanges(data,baseline,legacy){
    const changedRows=(rows,old)=>Object.fromEntries(Object.entries(rows||{}).filter(([id,v])=>!same(old?.[id],v)));
    let updated=false;
    const last=key=>Number(key===HazzardReview.KEY);
    for(const [key,raw] of Object.entries(legacy).sort(([a],[b])=>last(a)-last(b))){
      if(raw===baseline[key])continue;
      if(!validRaw(key,raw))throw changed();
      const old=JSON.parse(baseline[key]||'null'),other=JSON.parse(raw),saved=JSON.parse(data[key]||'null');
      let next;
      if(key===REMOVALS_KEY)next=mergeRemovals(saved,other);
      else if(highlightKey(key)){
        const incoming={...other,marks:changedRows(other.marks,old?.marks)};
        if(other.ranges)incoming.ranges=changedRows(other.ranges,old?.ranges);
        if(other.history)incoming.history=other.history.filter(m=>!old?.history?.some(p=>same(p,m)));
        next=saved?mergeHighlightStore(saved,incoming):incoming;
      }else if(key===HazzardPlan.KEY){
        other.errors=changedRows(other.errors,old?.errors);
        if(saved&&old)for(const field of ['timer','examDate','examAt'])if(same(other[field],old[field]))other[field]=saved[field];
        next=saved?HazzardPlan.merge(saved,other):other;
      }else if(key===HazzardMCQ.KEY){
        other.answers=changedRows(other.answers,old?.answers);
        next=saved?HazzardMCQ.mergeStore(saved,other):other;
      }else{
        other.items=changedRows(other.items,old?.items);
        if(key===HazzardMCQ.LOG_KEY){
          for(const [id,list] of Object.entries(other.items)){
            const was=new Map(old?.items?.[id]?.map(e=>[e[3],e]));
            other.items[id]=list.filter(e=>!same(was.get(e[3]),e));
          }
          next=HazzardMCQ.mergeLog(saved||HazzardMCQ.emptyLog(),other);
        }else if(key===HazzardReview.KEY){
          if(saved&&old)for(const field of ['seed','settings','batch','batchAt'])if(same(other[field],old[field]))other[field]=saved[field];
          const history=data[HazzardMCQ.LOG_KEY]&&JSON.parse(data[HazzardMCQ.LOG_KEY]).items;
          next=saved?HazzardReview.merge(saved,other,history):other;
        }else if(key===explanationFlagsKey){
          next=saved||emptyFlags();
          for(const [id,flag]of Object.entries(other.items)){
            const prior=next.items[id];
            if(!prior||flag.updatedAt>prior.updatedAt||flag.updatedAt===prior.updatedAt&&flag.removed)next.items[id]=flag;
          }
        }else next=HazzardAnswerHighlights.merge(saved,other);
      }
      data[key]=JSON.stringify(next);updated=true;
    }
    if(updated&&data[REMOVALS_KEY]){
      const removals=JSON.parse(data[REMOVALS_KEY]);
      for(const key of Object.keys(data).filter(highlightKey)){
        data[key]=JSON.stringify(applyRemovals(key,JSON.parse(data[key]),removals));
      }
    }
    return data;
  }

  // Caller holds the same origin lock as grades, restore and Go back.
  // A verified copy is durable before a single compatibility key changes.
  async function checkpoint(changes=[]){
    const previous=tailRaw,legacy=physical(),data=volumeData();
    if(!volume&&examSoon(changes))throw changed();
    if(volume&&!identical(volume.legacy,legacy))legacyChanges(data,volume.legacy,legacy);
    for(const {key,next} of changes){
      if(!largeKey(key))continue;
      if(next===null)delete data[key];else data[key]=next;
    }
    for(const [key,value] of Object.entries(data))if(!validRaw(key,value))throw changed();
    const side=changes.filter(c=>!largeKey(c.key));
    const id=crypto.randomUUID(),row={id,data,legacy,side,digest:await hash([id,data,legacy,side])};
    if(!volume){
      // Do not rely on an in-memory snapshot. Check the bytes just read
      // back, then carry over all five recent and seven daily copies.
      const current=capture(),held=await transaction('readonly',store=>store.getAll());
      const last=held.filter(r=>typeof r.id==='number').sort((a,b)=>b.at-a.at||b.id-a.id)[0];
      if(!last||!await usable(last)||!identical(last.storage,current))throw changed();
      await largeDB.run(STORE,'readwrite',tx=>{
        const store=tx.objectStore(STORE);
        store.clear();
        for(const item of held)store.put(item);
      },{durability:'strict'});
    }
    await primary('readwrite',store=>store.put(row,'staged'));
    const saved=await primary('readonly',store=>store.get('staged'));
    if(!saved||saved.id!==id||!identical(saved.data,data)||!identical(saved.legacy,legacy)||
       !same(saved.side,side)||saved.digest!==row.digest||localStorage.getItem(tailKey)!==previous||
       !identical(physical(),legacy)||side.some(c=>localStorage.getItem(c.key)!==c.previous)||
       !volume&&examSoon(changes))throw changed();
    const pending=JSON.stringify({...JSON.parse(previous),pending:{id,side}});
    const written=[];
    moving=true;
    try{
      localStorage.setItem(tailKey,pending);
      for(const c of side){physicalPut(c.key,c.next);written.push(c);}
      await primary('readwrite',store=>{store.put(saved,'active');store.delete('edits');store.delete('staged');});
    }catch(error){
      for(const c of written.reverse())if(localStorage.getItem(c.key)===c.next)physicalPut(c.key,c.previous);
      if(localStorage.getItem(tailKey)===pending)physicalPut(tailKey,previous);
      throw error;
    }finally{moving=false;}
    const marker=journal(id);
    localStorage.setItem(tailKey,marker);
    chooseVolume(saved,marker);
  }

  function projected(changes){
    const growing=volumeData();
    for(const {key,next}of changes)if(largeKey(key))growing[key]=next;
    return units(growing);
  }
  async function replaceStores(changes){
    if(!changes.length)return;
    if(volume||projected(changes)>=ROOM&&!examSoon(changes)){
      await checkpoint(changes);
      return;
    }
    // A full phone can fit either notebook but not a mixture of the
    // largest keys in both. Shrink first. The reverse order also frees
    // space before restoring larger originals if a later write fails.
    const size=(key,value)=>value===null?0:key.length+value.length;
    const growth=c=>size(c.key,c.next)-size(c.key,c.previous);
    const written=[];
    try{
      for(const c of [...changes].sort((a,b)=>growth(a)-growth(b))){
        physicalPut(c.key,c.next);
        written.push(c);
      }
    }catch(error){
      for(const {key,previous} of written.reverse())physicalPut(key,previous);
      throw error;
    }
  }

  async function synchronize(initial=false){
    await openVolume(initial);
    if(volume&&!identical(volume.legacy,physical()))await checkpoint();
  }
  // Ordinary writes stay synchronous, including rollback, by retaining a
  // small journal until the next strict checkpoint. Never retire a journal
  // on error. A later edit or manual save can retry.
  let scheduled=false;
  function scheduleMove(storage){
    if(scheduled||!snapshotsAvailable||unreadable.size)return;
    if(volume?tailRaw.length<FOLD:units(storage)<ROOM||examSoon())return;
    scheduled=true;
    setTimeout(async()=>{
      try{
        await withWriteLock(async()=>{
          if(volume&&tailRaw.length<FOLD||!volume&&examSoon())return;
          if(!volume){
            await snapshot({preserveInvalid:true});
            if(errors.snapshot||blockedKeys().length)return;
          }
          await checkpoint();
        });
      }catch(error){
        if(volume)setError('snapshot',snapshotFailure(error),error);
      }finally{scheduled=false;}
    },0);
  }
  function beforeExport(){
    if(localStorage.getItem(tailKey)!==tailRaw||volume&&!identical(volume.legacy,physical()))return withWriteLock(()=>{});
  }
  function notifyChanges(before){
    for(const key of new Set([...Object.keys(before),...Object.keys(live)])){
      if(live[key]!==before[key])dispatchEvent(new StorageEvent('storage',
        {key,storageArea:localStorage,oldValue:before[key]??null,newValue:live[key]??null}));
    }
  }
  addEventListener('storage',event=>{
    if(event.storageArea!==localStorage||event.key!==tailKey&&!(volume&&largeKey(event.key)))return;
    if(event.key===tailKey&&event.newValue===tailRaw)return;
    const before=volumeData();
    withWriteLock(()=>{}).then(()=>notifyChanges(before))
      .catch(error=>setError('recovery',HazzardHealth.trouble.recovery,error));
  });

  // Group one answer with its attempt and schedule, or a highlight with
  // its deletion stamps. No tab can see only the first of these writes.
  let batching=false;
  // Chrome may delay flushing localStorage on an installed phone.
  // Mirror only the bounded journal, with its base and sequence, before
  // the more expensive full snapshot. Never replay it across a restore.
  let mirrorWrite=Promise.resolve();
  function saveEdits(patch){
    const saved=JSON.stringify({id:volume.id,sequence:sequence+1,edits:patch});
    if(localStorage.getItem(tailKey)!==tailRaw)throw changed();
    localStorage.setItem(tailKey,saved);
    tailRaw=saved;sequence++;
    mirrorWrite=primary('readwrite',store=>store.put(saved,'edits'))
      .catch(error=>setError('snapshot',snapshotFailure(error),error));
  }
  function together(work){
    if(!volume||batching)return work();
    refreshEdits(true);
    const original=live,prior=edits;
    live={...original};batching=true;
    try{
      const result=work();
      if(edits!==prior)saveEdits(edits);
      return result;
    }catch(error){
      live=original;edits=prior;invalidateStudyValues();
      if(gradeLog)delete gradeLog.raw;
      throw storageFull(error);
    }finally{batching=false;}
  }

  // Retired records remain in the existing checksummed snapshots and exports.
  // Remove the active key only when its committed copy has the same raw bytes.
  const retiredKeys=new Set(['hazzard-timer-v1','hazzard-timer-v2']),archived={};
  const archivedValues=()=>({...archived});
  const archiveId='retired-notebook-values',screenId='installed-launch',gradeId='installed-grade',noteId='installed-question-note',beforeId='before-going-back';
  // Android can discard a recent localStorage write on a process kill. Keep a
  // separate device-only launch record using the existing durable transaction.
  // It never occupies one of the five snapshots or enters a notebook export.
  const installed=window.matchMedia?.('(display-mode: standalone)').matches;
  // The newest snapshots have number keys. Everything else, a day's last copy included, has a name.
  const newestRows=()=>IDBKeyRange.upperBound(Infinity),dayId=day=>'day:'+day;
  const firstDay=()=>HazzardReview.plus(HazzardReview.date(),-KEEP_DAYS);
  const undoPrefix=beforeId+':';
  function pruneUndo(store){
    const first=firstDay();
    store.delete(IDBKeyRange.bound(undoPrefix,undoPrefix+first,false,true));
    // Older versions had a single fixed slot.
    const legacy=store.get(beforeId);
    legacy.onsuccess=()=>{if(legacy.result&&HazzardReview.date(legacy.result.at)<first)store.delete(beforeId);};
  }
  let launchValue=null;
  function saveLaunch(value){
    // The browser tab shares its position with an installed app on this
    // origin. Update an existing mirror, creating one only in the app.
    if(!snapshotsAvailable||(!installed&&launchValue===null)||value===launchValue)return;
    const previous=launchValue;
    launchValue=value;
    transaction('readwrite',store=>{
      if(launchValue===value)store.put({id:screenId,value});
    }).catch(()=>{
      if(launchValue!==value)return;
      launchValue=null;
      // If the mirror cannot grow, let the newer primary position win.
      // Never discard a position another window saved in the meantime.
      if(previous!==null)transaction('readwrite',store=>{
        const old=store.get(screenId);
        old.onsuccess=()=>{if(old.result?.value===previous)store.delete(screenId);};
      }).catch(()=>{});
    });
  }
  // Chrome can lose an entire grade turn on process death while retaining
  // three well-formed older stores. Only a published grade may authorize
  // recovery. Checkpoint the three stores together without waiting behind
  // a whole-notebook snapshot. Only the latest checkpoint is retained.
  // Keep enough prior fingerprints for a rapid sitting while Chrome delays
  // its disk flush. Only one full checkpoint is stored, as before.
  const GRADE_HISTORY=100;
  const gradeKeys=[HazzardMCQ.KEY,HazzardMCQ.LOG_KEY,HazzardReview.KEY];
  const gradeBytes=()=>gradeKeys.map(storedValue);
  const matchesGrades=(values,other)=>values?.every((raw,i)=>raw===other[i]);
  // Opening Today materializes a dated batch before the first grade. A
  // rollback may retain yesterday's batch or regenerate today's with a
  // different timestamp. Match the actual schedule, not that derived view.
  // The seconds on an explanation reach the log only after its grade. They
  // are not a grade. With them, every answer would begin a new chain, and a
  // rollback of two answers would find no fingerprint that matches.
  const grades=log=>Object.entries(JSON.parse(log).items).map(([id,list])=>[id,list.map(e=>e.length===10?[...e.slice(0,7),e[8]]:e)]);
  const sameGrades=(a,b)=>a===b||JSON.stringify(grades(a))===JSON.stringify(grades(b));
  function gradeBase([answers,log,review]){
    const {batch,batchAt,...schedule}=JSON.parse(review);
    return hash([answers,grades(log),schedule]);
  }
  // Chrome may acknowledge edits before flushing its local storage. Remember
  // only the question edits, never the timer or exam date sharing their key.
  // A replay must start at the exact previous note, including its timestamp.
  function rememberNote(id,before,after,initial){
    if(!installed||volume||!snapshotsAvailable)return;
    transaction('readwrite',store=>{
      const read=store.get(noteId);
      read.onsuccess=()=>{
        const changes=initial?[]:read.result?.changes||[];
        store.put({id:noteId,changes:[...changes.slice(1-GRADE_HISTORY),{id,before,after,initial}]});
      };
    }).catch(error=>setError('snapshot',snapshotFailure(error),error));
  }
  async function recoverNotes(){
    if(!installed||volume)return;
    const row=await transaction('readonly',store=>store.get(noteId));
    if(!Array.isArray(row?.changes))return;
    const key=HazzardPlan.KEY,raw=rawValue(key);
    if(raw===null?!row.changes[0]?.initial:!validRaw(key,raw))return;
    const plan=raw===null?HazzardPlan.empty():JSON.parse(raw);
    let changed=false;
    for(const {id,before,after} of row.changes){
      if(!HazzardMCQ.questionId(id)||!after||after.at<=(before?.at||0))continue;
      const previous=plan.errors[id]||null;
      if(JSON.stringify(previous)!==JSON.stringify(before))continue;
      plan.errors[id]=after;changed=true;
    }
    if(changed&&HazzardPlan.valid(plan)&&raw===rawValue(key)){
      putRaw(key,JSON.stringify(plan));invalidateStudyValues();status.restored++;
    }
  }
  let beforeGrade=null,graded=null,gradeBases=[];
  function rememberGradeBase(){
    if(beforeGrade)return;
    const before=gradeBytes();
    // Validate while the pre-grade values are still in the read cache.
    if(!before.every((raw,i)=>validRaw(gradeKeys[i],raw)))return;
    beforeGrade=before;
    queueMicrotask(()=>{beforeGrade=null;});
  }
  if(installed)addEventListener('hazzard-answers-saved',()=>{
    if(!beforeGrade)return;
    const after=gradeBytes();
    if(after[0]===beforeGrade[0]||after[1]===beforeGrade[1])return;
    const prior=graded&&graded[0]===beforeGrade[0]&&sameGrades(graded[1],beforeGrade[1])?gradeBases:[];
    gradeBases=[...prior,gradeBase(beforeGrade).catch(()=>null)].slice(-GRADE_HISTORY);
    graded=after;
    checkpointGrade(after,gradeBases).catch(error=>setError('snapshot',snapshotFailure(error),error));
  });
  async function checkpointGrade(after,bases){
    const previous=(await Promise.all(bases)).filter(Boolean);
    const digest=await hash([after,previous]);
    if(graded!==after||after[0]!==rawValue(gradeKeys[0])||!sameGrades(after[1],rawValue(gradeKeys[1])))return;
    await transaction('readwrite',store=>store.put({id:gradeId,after,previous,digest}));
  }
  async function recoverInterruptedGrades(){
    if(!installed)return;
    const row=await transaction('readonly',store=>store.get(gradeId));
    if(!row||!Array.isArray(row.previous)||!Array.isArray(row.after)||row.after.length!==gradeKeys.length)return;
    const {after,previous}=row,local=gradeBytes();
    if(!local.every((raw,i)=>validRaw(gradeKeys[i],raw)&&validRaw(gradeKeys[i],after[i])))return;
    // A reload or an update keeps the browser, which may not have written the
    // answers before it to disk yet. Their chain goes on with the next answer.
    if(after[0]===local[0]&&after[2]===local[2]&&sameGrades(after[1],local[1])){
      if(row.digest===await hash([after,previous])&&!graded){graded=local;gradeBases=previous.slice(-GRADE_HISTORY);}
      return;
    }
    // A clear, restore or newer grade must win. Recheck after the async hash
    // so a concurrent tab cannot be overwritten during startup.
    if(local[1]===after[1]||JSON.parse(local[2]).batchAt>JSON.parse(after[2]).batchAt||
       !Object.keys(JSON.parse(local[0]).answers).length||!previous.includes(await gradeBase(local))||
       row.digest!==await hash([after,previous])||!matchesGrades(local,gradeBytes()))return;
    const written=[];
    try{
      for(const [i,key] of gradeKeys.entries()){
        if(after[i]===local[i])continue;
        putRaw(key,after[i]);written.push(i);
      }
    }catch(error){
      for(const i of written.reverse())putRaw(gradeKeys[i],local[i]);
      throw error;
    }
    // A second kill can precede Chrome's flush of this recovery itself.
    // Carry the verified chain until the browser starts with the same bytes.
    graded=after;
    gradeBases=previous.slice(-GRADE_HISTORY);
    invalidateStudyValues();
    status.restored+=written.length;
    const count=raw=>Object.values(JSON.parse(raw).items).reduce((n,list)=>n+list.filter(e=>e[4]==='answer'&&!e[5]).length,0);
    status.answersRecovered=Math.max(0,count(after[1])-count(local[1]));
  }
  // A choice in a past paper or a timed test is no grade until it is handed in, so no grade row holds it.
  // The safety copy does: it is taken at every save. A paper, a test and its clock each carry the time of
  // their last save, so what the copy holds of them wins only when it is later than what the phone kept.
  function recoverInterruptedTests(storage){
    if(!installed||!storage)return;
    function later(key,at){
      const raw=rawValue(key),copy=storage[key];
      if(raw===null||typeof copy!=='string'||copy===raw||!validRaw(key,raw)||!validRaw(key,copy))return null;
      const local=JSON.parse(raw),saved=JSON.parse(copy);
      return at(saved)>at(local)?{local,saved,copy}:null;
    }
    const restore=(key,raw)=>{putRaw(key,raw);invalidateStudyValues(key);status.restored++;};
    // One that was handed in comes back only when everything the copy holds of its answers, of the study record
    // and of the review dates stands on the phone too: else it would be closed and ungraded. Without them it
    // stays open, as the phone kept it, and can be handed in again.
    const holds=(key,field,reached)=>{
      const items=raw=>JSON.parse(raw||'{}')[field]||{},kept=items(rawValue(key));
      return Object.entries(items(storage[key])).every(([id,value])=>kept[id]&&reached(kept[id],value));
    };
    const graded=holds(HazzardMCQ.KEY,'answers',(a,b)=>!(a.at<b.at))&&holds(HazzardMCQ.LOG_KEY,'items',(a,b)=>a.length>=b.length)&&
      holds(HazzardReview.KEY,'items',(a,b)=>!(a.at<b.at));
    for(const key of [HazzardExamAttempts.KEY,HazzardMCQ.PAPER_KEY]){
      const found=later(key,value=>value.at);
      if(!found)continue;
      const {saved,local}=found,running=saved.paper?!saved.paper.finished:
        saved.session?.status==='running'&&Object.keys(saved.history).every(id=>Object.hasOwn(local.history,id));
      if(graded||running)restore(key,found.copy);
    }
    // The clock shares its record with the notes and the exam date: only the clock is taken. A clock already
    // stopped does not go to a test that stayed open: it would be handed in as an untimed one, without grades.
    const plan=later(HazzardPlan.KEY,value=>value.timer?.at||0),test=JSON.parse(rawValue(HazzardMCQ.PAPER_KEY)||'{}').paper;
    if(plan&&!(plan.saved.timer.done&&test&&!test.finished))restore(HazzardPlan.KEY,JSON.stringify({...plan.local,timer:plan.saved.timer}));
  }
  // Android may roll back a valid localStorage write on force-stop. Only
  // recover a later reading save confirmed by BOTH the durable launch row
  // and the latest verified snapshot. Never replace a cleared notebook.
  function recoverInterruptedReading(storage){
    if(!installed||!launchValue||!storage?.[PLACE_KEY])return;
    let screen;
    try{screen=JSON.parse(launchValue);}catch{return;}
    if(!Number.isFinite(screen?.placeAt)||typeof screen.url!=='string')return;
    const chapter=new URLSearchParams(screen.url.split('#')[0]).get('chapter');
    if(!readingChapterId(chapter))return;
    const copy=JSON.parse(storage[PLACE_KEY]),place=copy.chapters?.[chapter];
    if(place?.chapter!==chapter||place.at!==screen.placeAt||copy.last?.at!==place.at||
       copy.last.chapter!==chapter||Math.round(place.readerY)!==screen.scroll)return;
    const raw=rawValue(PLACE_KEY);
    if(!validRaw(PLACE_KEY,raw))return;
    const local=JSON.parse(raw),previous=local.chapters?.[chapter];
    if(!previous||previous.at>=place.at||!local.last||local.last.at>=place.at)return;
    const merged=mergePlaces(local,{chapters:{[chapter]:place},last:copy.last});
    local.chapters[chapter]=merged.chapters[chapter];
    local.last=merged.last;
    validateNotebookValue(PLACE_KEY,local);
    putRaw(PLACE_KEY,JSON.stringify(local));
  }
  async function archiveRetired(previous={}){
    const active={};
    for(const key of retiredKeys){
      const raw=rawValue(key);
      if(raw!==null)active[key]=raw;
    }
    await transaction('readwrite',store=>{
      pruneUndo(store);
      const get=store.get(archiveId);
      get.onsuccess=()=>{
        const values={...get.result?.values};
        for(const key of retiredKeys)if(values[key]===undefined&&typeof previous[key]==='string')values[key]=previous[key];
        Object.assign(values,active);
        if(Object.keys(values).length)store.put({id:archiveId,values});
      };
    });
    const verified=(await transaction('readonly',store=>store.get(archiveId)))?.values||{};
    Object.assign(archived,verified);
    for(const [key,raw] of Object.entries(active)){
      if(verified[key]!==raw)throw Error('A historical backup value could not be verified.');
      if(rawValue(key)===raw)localStorage.removeItem(key);
    }
    if(errors.archive)setError('archive','');
  }
  function capture(preserveInvalid=false,skip=new Set()){
    const storage=archivedValues();for(const key of storageKeys().filter(owns).sort()){if(skip.has(key))continue;const raw=storedValue(key);if(!preserveInvalid&&!protectedStores.has(key)&&!validRaw(key,raw))continue;if(!(preserveInvalid&&!protectedStores.has(key))&&!validRaw(key,raw))throw Error(HazzardHealth.trouble.invalidStore);storage[key]=raw;}
    return storage;
  }
  async function hash(storage){const bytes=new TextEncoder().encode(JSON.stringify(storage));const digest=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(n=>n.toString(16).padStart(2,'0')).join('');}
  async function rows(){
    return transaction('readonly',store=>{
      if(!readySettled){
        const screen=store.get(screenId);
        screen.onsuccess=()=>{if(typeof screen.result?.value==='string')launchValue=screen.result.value;};
      }
      return store.getAll(newestRows());
    });
  }
  async function usable(row){
    if(!(row?.version===1&&Number.isFinite(row.at)&&isRecord(row.storage)&&typeof row.hash==='string'))return false;
    let n=0;
    for(const [k,v] of Object.entries(row.storage)){
      if(!validRaw(k,v))return false;
      if(++n%6===0)await new Promise(r=>setTimeout(r,0));
    }
    return row.hash===await hash(row.storage);
  }
  async function indexSnapshots(){
    const saved=(await rows()).sort((a,b)=>b.at-a.at||b.id-a.id);let latest=null;
    recoverySnapshots.clear();const checkedPractice=new Map();
    for(const row of saved){
      if(latest&&Object.keys(row.storage||{}).every(key=>Object.hasOwn(latest.storage,key)||recoverySnapshots.has(key)))continue;
      if(await usable(row)){
      latest??=row;
      for(const key of practiceKeys)if(!checkedPractice.has(key)&&validRaw(key,row.storage[key]))checkedPractice.set(key,row.storage[key]);
      for(const key of Object.keys(row.storage))protectedStore(key);
      for(const key of protectedStores.keys())if(!recoverySnapshots.has(key)&&Object.hasOwn(row.storage,key))recoverySnapshots.set(key,{id:row.id,at:row.at,hash:row.hash,raw:row.storage[key]});
    }}
    practiceCopies=checkedPractice;return latest;
  }
  // An answer writes its stores one after another in the same turn. They share one capture, taken as that
  // turn ends: every capture reads and checks the whole notebook, so one per write made each tap slow.
  let turnCapture=null,pendingSnapshots=[];
  function snapshot(options){
    if(options?.preserveInvalid)return snapshotNow(options);
    return turnCapture ||= Promise.resolve().then(()=>{turnCapture=null;return withGradeLog(()=>snapshotNow());});
  }
  function snapshotNow({preserveInvalid=false}={}){
    // Capture the whole reader state at the change, not at pagehide. Primary
    // localStorage has already acknowledged this write before we get here.
    if(snapshotsAvailable&&[...retiredKeys].some(key=>rawValue(key)!==null)){
      tail=tail.then(()=>archiveRetired()).catch(error=>setError('archive',HazzardHealth.trouble.timerCopy,error));
    }
    // An unreadable store keeps its last good snapshot copy; every other store is still captured.
    const blocked=blockedKeys(),carried={};
    for(const key of blocked){const saved=recoverySnapshots.get(key);if(typeof saved?.raw==='string')carried[key]=saved.raw;}
    const skipped=blocked.map(key=>protectedStore(key)?.label||key);
    if(skipped.join('|')!==status.skipped.join('|')){status.skipped=skipped;notify();}
    let storage;try{storage=Object.assign(capture(preserveInvalid,new Set(blocked)),carried);}catch(error){setError('snapshot',error.message,error);return tail;}
    if(readySettled&&!preserveInvalid)scheduleMove(storage);
    const payload=JSON.stringify(storage),at=Date.now();
    if(payload===queuedPayload&&!preserveInvalid)return tail;
    queuedPayload=payload;
    // A safety copy before an import is a barrier. Neither it nor an earlier pending
    // capture may be replaced by a change made after the import.
    if(preserveInvalid){
      pendingSnapshots=[];
      return scheduleSnapshot([{storage,at}]);
    }
    // The database retains the newest KEEP copies. Bound the unwritten backlog the
    // same way. Existing promises consume the newer rows in order, so a caller
    // awaiting a superseded capture still waits for its replacement to commit.
    pendingSnapshots.push({storage,at});
    if(pendingSnapshots.length>KEEP){pendingSnapshots.shift();return tail;}
    return scheduleSnapshot(pendingSnapshots);
  }
  function scheduleSnapshot(batch){
    return tail=tail.then(()=>commitSnapshot(batch.shift()));
  }
  // On a marked book the seven daily copies can exceed 100 MB. Read
  // their keys and dates, fetching the actual copy only when needed.
  function snapshotHeaders(store,accept){
    if(!store.indexNames.contains('byDate')){
      const all=store.getAll(newestRows());
      all.onsuccess=()=>accept(all.result);
      return all;
    }
    const list=[],query=store.index('byDate').openKeyCursor();
    query.onsuccess=()=>{
      const cursor=query.result;
      if(!cursor){accept(list);return;}
      const [at,digest]=cursor.key;
      list.push({id:cursor.primaryKey,at,hash:digest});
      cursor.continue();
    };
    return query;
  }
  async function copyList(){
    if(!volume)return transaction('readonly',store=>store.getAll());
    let result;
    await transaction('readonly',store=>snapshotHeaders(store,list=>{result=list;}));
    return result;
  }
  async function commitSnapshot({storage,at}){
    const writeRow=async()=>{
      if(!snapshotsAvailable)throw Error(HazzardHealth.trouble.noSnapshot);
      const digest=await hash(storage);
      let newest;
      await transaction('readwrite',store=>{
        store.add({version:1,at,storage,hash:digest});
        snapshotHeaders(store,all=>{
          const ordered=all.filter(r=>typeof r.id==='number').sort((a,b)=>b.at-a.at||b.id-a.id),first=firstDay();
          newest=ordered[0];
          for(const [i,row] of ordered.entries()){
            if(i<KEEP)continue;
            // The copy after it is from a later day: this was the last one of its own day.
            const day=HazzardReview.date(row.at);
            if(day>=first&&day!==HazzardReview.date(ordered[i-1].at)){
              if(row.storage)store.put({...row,id:dayId(day)});
              else{
                const read=store.get(row.id);
                read.onsuccess=()=>store.put({...read.result,id:dayId(day)});
              }
            }
            store.delete(row.id);
          }
          store.delete(IDBKeyRange.bound(dayId(''),dayId(first),false,true));
          store.delete(IDBKeyRange.bound(undoPrefix,undoPrefix+first,false,true));
        });
      });
      if(volume&&newest?.hash===digest&&Object.keys(latestCopy).every(k=>Object.hasOwn(storage,k))&&
         Object.entries(storage).every(([key,raw])=>validRaw(key,raw))){
        latestCopy={...storage};
        for(const [key,raw] of Object.entries(storage)){
          if(practiceKeys.includes(key))practiceCopies.set(key,raw);
          if(protectedStore(key))recoverySnapshots.set(key,{id:newest.id,at,hash:digest,raw});
        }
      }else latestCopy=(await indexSnapshots())?.storage||{};
      status.snapshotAt=at;errors.snapshot='';notify();
    };
    try{
      if(navigator.locks?.request)await navigator.locks.request(DB_NAME,writeRow);
      else await writeRow();
    }catch(error){
      if(queuedPayload===JSON.stringify(storage))queuedPayload=null;
      if(!snapshotsAvailable)setError('snapshot',error.message);else setError('snapshot',snapshotFailure(error),error);
    }
  }
  // Keep the immediate undo first and the seven day choices in their usual
  // positions. Older undo copies follow, so trying another day is reversible.
  async function heldCopies(){
    const all=await copyList(),today=HazzardReview.date(),first=firstDay(),days=new Map(),undo=[];
    for(const {id,at,hash} of all){
      if(!Number.isFinite(at))continue;
      const day=HazzardReview.date(at);
      if(day<first)continue;
      if(id===beforeId||String(id).startsWith(undoPrefix)){undo.push({id,at,before:true});continue;}
      if(typeof id!=='number'&&!String(id).startsWith(dayId('')))continue;
      const prior=days.get(day);
      if(day<today&&(!prior||at>prior.at||at===prior.at&&typeof id==='number'))days.set(day,{at,hash});
    }
    undo.sort((a,b)=>b.at-a.at);
    return [...undo.slice(0,1),...[...days.values()].sort((a,b)=>b.at-a.at),...undo.slice(1)];
  }
  // Replace the notebook with one held copy. The present state is kept first, so going back can itself be undone.
  // This device's appearance and the date of its last backup file are not part of the notebook. Returns the changed keys.
  async function goBack({id,at,hash:selectedHash,before=false}){
    await flush();
    if(errors.snapshot)throw Error(errors.snapshot);
    // Two writes can share a timestamp. Match the copy actually offered even
    // if an intervening save has moved it from the newest five to a day row.
    const held=await copyList();
    const selected=before?held.find(r=>r.id===(id||beforeId)):
      held.findLast(r=>r.at===at&&(!selectedHash||r.hash===selectedHash)&&(typeof r.id==='number'||String(r.id).startsWith(dayId(''))));
    const row=selected&&(!volume?selected:await transaction('readonly',store=>store.get(selected.id)));
    if(!row||row.hash!==selected.hash||row.at!==at||HazzardReview.date(at)<firstDay()||!await usable(row))throw Error(HazzardHealth.trouble.badCopy);
    if(blockedKeys().length)throw Error(HazzardHealth.trouble.beforeGoBack);
    const now=Date.now(),day=HazzardReview.date(now);
    const prior=held.filter(r=>String(r.id).startsWith(undoPrefix+day+':')).map(r=>r.at);
    const storage=capture(),kept={version:1,at:Math.max(now,...prior.map(t=>t+1)),storage,hash:await hash(storage)};
    // The last grade must not be replayed over the older notebook after a restart.
    await transaction('readwrite',store=>{
      store.add({id:undoPrefix+HazzardReview.date(kept.at)+':'+kept.at,...kept});store.delete(gradeId);store.delete(noteId);
    });
    graded=null;gradeBases=[];
    const stays=key=>key==='stage-a-display-v4'||key==='hazzard-last-backup-v1'||retiredKeys.has(key);
    const wanted=key=>Object.hasOwn(row.storage,key)?row.storage[key]:null;
    const changes=[...new Set([...storageKeys().filter(owns),...Object.keys(row.storage)])]
      .filter(key=>!stays(key)&&rawValue(key)!==wanted(key)).map(key=>({key,previous:rawValue(key),next:wanted(key)}));
    try{await replaceStores(changes);}catch(error){throw storageFull(error);}
    for(const {key,next} of changes){
      unreadable.delete(key);
      if(next===null)removedKeys.add(key);else removedKeys.delete(key);
    }
    invalidateStudyValues();
    await snapshot();
    return changes.map(change=>change.key);
  }
  async function flush(){
    await mirrorWrite;
    await (turnCapture||tail);
    // If the handle was lost or a previous write failed, capture current
    // validated values again before any handoff. A genuine failure still
    // sets snapshotError and prevents activation.
    if(snapshotsAvailable&&(queuedPayload===null||errors.snapshot))await snapshot();
    await tail;
  }
  const SLOW_START=HazzardHealth.trouble.unrecorded;
  let readySettled=false;
  const ready=(async()=>{
    try{
      await notebook.open();
      if(navigator.locks?.request)await navigator.locks.request('hazzard-notebook-write',()=>synchronize(true));
      else await synchronize(true);
      snapshotsAvailable=true;
      const latest=await indexSnapshots();
      practiceRecoveryReady=true;blockedKeys();
      await archiveRetired(latest?.storage);
      await recoverLocalPlace();
      recoverInterruptedReading(latest?.storage);
      try{await recoverInterruptedGrades();await recoverNotes();recoverInterruptedTests(latest?.storage);}
      catch(error){setError('recovery',HazzardHealth.trouble.gradeRecovery,error);}
      const restoredKeys=new Set();
      for(const key of [...unreadable.keys()]){
        if(highlightKey(key)&&await recoverLocalHighlight(key))restoredKeys.add(key);
      }
      if(latest){
        status.snapshotAt=latest.at;if(queuedPayload===null)queuedPayload=JSON.stringify(latest.storage);
        // Restore only absent or invalid values. Valid empty marks/grades are
        // intentional changes and must not be resurrected from older copies.
        let count=0;
        for(const [key,raw] of Object.entries(latest.storage)){
          if(retiredKeys.has(key))continue;
          if(key!==HazzardMCQ.SETTINGS_KEY&&!protect(key)&&!validRaw(key,rawValue(key))){putRaw(key,raw);status.restored++;restoredKeys.add(key);}
          if(++count%8===0)await new Promise(r=>setTimeout(r,0));
        }
        latestCopy=latest.storage;
      }
      await new Promise(r=>setTimeout(r,0));
      snapshot(); // Recovery is complete. The queued safety copy is still awaited by flush().
      if(restoredKeys.has(HazzardPlan.KEY))dispatchEvent(new Event('hazzard-plan-change'));
      if(restoredKeys.size)dispatchEvent(new Event('hazzard-review-change'));
    }catch(error){
      setError('recovery',snapshotsAvailable?HazzardHealth.trouble.recovery:HazzardHealth.trouble.noSnapshot,error);
      practiceRecoveryReady=true;blockedKeys();
    }
    readySettled=true;if(errors.snapshot===SLOW_START)errors.snapshot='';
    notify();
  })();
  // Startup waits at most 5 s for IndexedDB; recovery still finishes in the background.
  setTimeout(()=>{if(!readySettled)setError('snapshot',SLOW_START);},5000);
  function setItem(key,raw,opts){
    return volume&&largeKey(key)?together(()=>writeItem(key,raw,opts)):writeItem(key,raw,opts);
  }
  function writeItem(key,raw,opts){
    if(owns(key)&&!validRaw(key,raw))throw Error(HazzardHealth.trouble.save);
    const study=studyValues.get(key);
    if(protect(key)){unreadable.get(key).value=JSON.parse(raw);return;}
    if(installed&&key===HazzardMCQ.KEY)rememberGradeBase();
    let change=null;
    if(opts?.relocationRemovals){
      const {chapterId,keys:rKeys,at:rAt}=opts.relocationRemovals;
      if(chapterId&&Array.isArray(rKeys)&&rKeys.length&&Number.isFinite(rAt)){
        const out=readRemovals(),records=out.highlights[chapterId]||={};
        for(const rk of rKeys)records[rk]=Math.max(records[rk]??-1,rAt);
        change=JSON.stringify(mergeRemovals(out,null));
      }
    }else if(!opts?.skipRemovals){
      change=removalChange(key,raw);
    }
    const protectedRemovals=change!==null&&protect(REMOVALS_KEY),previous=rawValue(REMOVALS_KEY),previousValue=protectedRemovals?structuredClone(unreadable.get(REMOVALS_KEY).value):null;
    if(change!==null){if(protectedRemovals)unreadable.get(REMOVALS_KEY).value=JSON.parse(change);else try{putRaw(REMOVALS_KEY,change);}catch(error){throw storageFull(error);}}
    try{putRaw(key,raw);}catch(error){if(change!==null){if(protectedRemovals)unreadable.get(REMOVALS_KEY).value=previousValue;else if(previous===null)putRaw(REMOVALS_KEY,null);else putRaw(REMOVALS_KEY,previous);}throw storageFull(error);}
    if(gradeLog&&key===HazzardMCQ.LOG_KEY)gradeLog.raw=raw;
    removedKeys.delete(key);
    if(study){studyValues.set(key,study);validatedRaw.set(key,raw);}
    if(owns(key))snapshot();
  }
  let peerSnapshot;
  addEventListener('storage',async event=>{
    if(event.storageArea===localStorage){
      invalidateStudyValues(event.key);
      // Another window removed it on purpose; a null key is a clear.
      if(event.newValue===null)for(const key of event.key===null?Object.keys(latestCopy):[event.key])removedKeys.add(key);
      else{
        removedKeys.delete(event.key);
        // A hidden window will not take its own snapshot. Keep the last
        // value it saw, even there, for putBack to validate if it vanishes.
        if(owns(event.key))latestCopy[event.key]=event.newValue;
      }
    }
    if(event.storageArea!==localStorage||!owns(event.key))return;
    if(event.key===PLACE_KEY&&protect(PLACE_KEY)){
      try{if(await recoverLocalPlace()){if(errors.recovery)setError('recovery','');dispatchEvent(new Event('hazzard-place-recovered'));}}
      catch(error){setError('recovery',HazzardHealth.trouble.readRecovery,error);}
    }
    if(highlightKey(event.key)&&protect(event.key)){
      try{if(await recoverLocalHighlight(event.key)){if(errors.recovery)setError('recovery','');dispatchEvent(new CustomEvent('hazzard-highlight-recovered',{detail:event.key}));}}
      catch(error){setError('recovery',HazzardHealth.trouble.markRecovery,error);}
    }
    // One answer arrives in separate storage events for answers, reviews
    // and attempts. Keep a fallback after the burst, never a copy per field.
    clearTimeout(peerSnapshot);
    if(!document.hidden)peerSnapshot=setTimeout(()=>{if(!document.hidden)snapshot();},300);
  });
  // One store's state without re-checking every other store (a question redraw only needs its own place).
  const blocked=key=>protect(key);
  return {beforeExport,rememberNote,together,storageKeys,putRaw,replaceStores,withGradeLog,storedValue,salvage,unreadableKey,get repairNotice(){return repairNotice()},explanationFlags,get launchValue(){return installed?launchValue:null;},saveLaunch,readingChapterId,archivedValues,colours,normalizePlaces,mergePlaces,mergeHighlightStore,removals,preserveUnreadable,readProtected,readStudy,invalidateStudyValues,blockedKeys,blocked,storeLabel:key=>protectedStore(key)?.label||key,recoveryHTML,startFresh,restoreSnapshot,requestPersistence,ready,persistence,status,setError,get snapshotsAvailable(){return snapshotsAvailable;},setItem,withWriteLock,snapshot,flush,heldCopies,goBack:copy=>withWriteLock(()=>goBack(copy)),validate:validateNotebookValue,owns};
})();
