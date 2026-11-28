/* Review scheduling is independent of answer correctness and answer storage. */
window.HazzardReview = (() => {
  const KEY='hazzard-mcq-review-v1',STEPS=[1,3,7,16,35,60];
  const P005_CHAPTERS=new Set(['2','3','4','5','6','34','62']);
  const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const idOK=id=>/^mcq-[a-f0-9]{24}$/.test(id),stamp=n=>Number.isFinite(n)&&n>=0;
  const jerusalemDate=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'});
  const day=(at=Date.now())=>jerusalemDate.format(at);
  const dateOK=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const plus=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  const diffDays=(a,b)=>Math.round((Date.parse(a+'T12:00:00Z')-Date.parse(b+'T12:00:00Z'))/86400000);
  const blank=()=>({active:false,unsure:false,step:0,due:null,at:0});
  const empty=()=>({version:1,items:{},seed:null,settings:{size:30,at:0},batch:null,batchAt:0});
  function valid(v){
    return record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,r])=>idOK(id)&&record(r)&&typeof r.active==='boolean'&&typeof r.unsure==='boolean'&&Number.isInteger(r.step)&&r.step>=0&&r.step<STEPS.length&&(r.active?dateOK(r.due):r.due===null)&&stamp(r.at))&&
      (v.seed===null||record(v.seed)&&stamp(v.seed.at)&&Number.isInteger(v.seed.count)&&v.seed.count>=0)&&record(v.settings)&&[10,30,50].includes(v.settings.size)&&stamp(v.settings.at)&&stamp(v.batchAt)&&
      (v.batch===null||record(v.batch)&&dateOK(v.batch.day)&&Array.isArray(v.batch.ids)&&v.batch.ids.length<=50&&new Set(v.batch.ids).size===v.batch.ids.length&&v.batch.ids.every(idOK)&&Number.isInteger(v.batch.position)&&v.batch.position>=0&&v.batch.position<=v.batch.ids.length&&HazzardMCQ.validStore({version:1,answers:v.batch.answers})&&Object.keys(v.batch.answers).every(id=>v.batch.ids.includes(id)));
  }
  function canonical(v){
    const items={};
    for(const [id,r] of Object.entries(v.items).sort(([a],[b])=>Number(a===HazzardMCQ.currentId(a))-Number(b===HazzardMCQ.currentId(b)))){
      const target=HazzardMCQ.currentId(id);if(!items[target]||r.at>=items[target].at)items[target]=r;
    }
    let batch=v.batch;
    if(batch){const answers={};for(const [id,a]of Object.entries(batch.answers)){const target=HazzardMCQ.currentId(id);if(!answers[target]||a.at>=answers[target].at)answers[target]=a;}const ids=[...new Set(batch.ids.map(HazzardMCQ.currentId))];batch={...batch,ids,answers,position:Math.min(batch.position,ids.length)};}
    return {...v,items,batch};
  }
  function scheduled(record){
    // Step 3 with no due date is a graduated record written by the four-step scheduler.
    if(!record.active&&record.step===3&&record.due===null&&record.at>0)
      return {...record,active:true,step:4,due:plus(day(record.at),STEPS[4])};
    return record;
  }
  function advance(step,success,first=false){return success?Math.min(STEPS.length-1,first?1:step+1):Math.max(0,step-1);}
  function read(){const v=HazzardStorage.readProtected(KEY,empty);if(!valid(v))throw Error('Unreadable review queue');return canonical(v);}
  function merge(a,b){a=canonical(a);b=canonical(b);const items={...b.items};for(const[id,r]of Object.entries(a.items))if(!items[id]||r.at>=items[id].at)items[id]=r;const newest=a.batchAt>=b.batchAt?a:b;return {version:1,items,seed:!a.seed?b.seed:!b.seed?a.seed:a.seed.at<=b.seed.at?a.seed:b.seed,settings:a.settings.at>=b.settings.at?a.settings:b.settings,batch:newest.batch,batchAt:newest.batchAt};}
  function write(v){if(!valid(v))throw Error('Review queue could not be saved');HazzardStorage.setItem(KEY,JSON.stringify(v));dispatchEvent(new Event('hazzard-review-change'));return v;}
  function due(v=read(),today=day(),includeHidden=false){return Object.entries(v.items).map(([id,r])=>[id,scheduled(r)]).filter(([id,r])=>!HazzardMCQ.retired(id)&&!HazzardMCQ.bad(id)&&!HazzardMCQ.excluded(id)&&(includeHidden||!HazzardMCQ.standoutHidden(id))&&r.active&&r.due<=today).sort((a,b)=>a[1].step-b[1].step||a[1].due.localeCompare(b[1].due)||a[1].at-b[1].at||a[0].localeCompare(b[0])).map(([id])=>id);}
  function result(previous,{correct,unsure,review=false,explicitUnsure=false},now=Date.now()){
    const today=day(now);
    const wasActive=!!previous?.active;
    const clearUnsure=correct&&!explicitUnsure&&(review||(wasActive&&previous?.unsure&&previous?.due<=today));
    const nextUnsure=clearUnsure?false:!!unsure;
    const r={...scheduled(previous||blank()),unsure:nextUnsure,at:Math.max(now,(previous?.at||0)+1)};
    if(!correct||nextUnsure)return {...r,active:true,step:advance(r.step,false),due:plus(today,1)};
    if((review&&(r.active||!previous))||(!review&&wasActive)){
      r.active=true;r.step=advance(r.step,true);r.due=plus(today,STEPS[r.step]);
    }
    return r;
  }
  function set(id,value){const v=read();id=HazzardMCQ.currentId(id);v.items[id]={...(value||blank()),at:Math.max(Date.now(),(v.items[id]?.at||0)+1)};return write(v);}
  // An older notebook can display its first review day before opening a review.
  function initialQueue(v, all, answers, now=Date.now()){
    if(v.seed)return v;
    const items={...v.items};
    let count=0;
    for(const q of all){
      const a=answers[q.id];
      if(a?.checked&&!q.accepted.includes(a.selected)&&!items[q.id]){
        items[q.id]={active:true,unsure:false,step:0,due:plus(day(a.at||now),1),at:now};
        count++;
      }
    }
    return {...v,items,seed:{count,at:now}};
  }
  function catalogDue(all, now=Date.now(), includeP005=false){
    let v=canonical(HazzardMCQ.rawValue(KEY,valid,empty));
    if(!v.seed){
      const saved=HazzardMCQ.rawValue(HazzardMCQ.KEY,HazzardMCQ.validStore,()=>({version:1,answers:{}}));
      v=initialQueue(v,all,HazzardMCQ.currentAnswers(saved.answers),now);
    }
    const byId=new Map(all.filter(q=>!q.retired).map(q=>[HazzardMCQ.currentId(q.id),q]));
    const dueIds=due(v,day(now)).filter(id=>{
      const q=byId.get(id);if(!q)return false;
      if(!includeP005&&q.chapter!=null&&P005_CHAPTERS.has(String(q.chapter)))return false;
      return true;
    });
    // Order Official first, then lowest step, then oldest due date.
    return dueIds.sort((a,b)=>{
      const qa=byId.get(a),qb=byId.get(b);
      const kindDiff=Number(qb.kind==='past')-Number(qa.kind==='past');
      if(kindDiff)return kindDiff;
      const ra=scheduled(v.items[a]||blank()),rb=scheduled(v.items[b]||blank());
      return ra.step-rb.step||String(ra.due||'').localeCompare(String(rb.due||''))||ra.at-rb.at||a.localeCompare(b);
    });
  }
  function officialDue(all) {
    const past = new Set(all.filter(q=>q.kind==='past').map(q=>HazzardMCQ.currentId(q.id)));
    return catalogDue(all).filter(id=>past.has(id));
  }
  // Home and Practice open the same due list, capped at settings.size (default 30) with 'Do 20 more'.
  function todayBatch(all, official=false){
    const today=day(),dueIds=official?officialDue(all):catalogDue(all),saved=history.state?.hazzardDueQueue;
    const cap=Math.max(10,read().settings?.size||30);
    if(saved?.scope!==(official?"official":"today")||saved?.day!==today||!Array.isArray(saved.ids)||!saved.ids.every(idOK)){
      const capped=dueIds.slice(0,cap);
      return {scope:official?"official":"today",day:today,ids:capped,totalDue:dueIds.length,position:0,answers:{}};
    }
    const ids=[...new Set(saved.ids.map(HazzardMCQ.currentId))],remaining=new Set(dueIds);
    const records=HazzardMCQ.readStore().answers,answers={};
    for(const id of ids)if(!remaining.has(id)&&records[id]?.checked)answers[id]=records[id];
    const position=Number.isInteger(saved.position)?Math.max(0,Math.min(saved.position,ids.length)):0;
    return {scope:official?"official":"today",day:today,ids,totalDue:dueIds.length,position,answers};
  }
  function extendBatch(batch,all,official=false,extra=20){
    const dueIds=official?officialDue(all):catalogDue(all);
    const existing=new Set(batch.ids.map(HazzardMCQ.currentId));
    const more=dueIds.filter(id=>!existing.has(id)).slice(0,extra);
    if(!more.length)return 0;
    batch.ids=[...batch.ids,...more];
    batch.totalDue=dueIds.length;
    rememberToday(batch);
    return more.length;
  }
  function rememberToday(batch){
    const {day,ids,position,scope}=batch;
    history.replaceState({...history.state,hazzardDueQueue:{day,ids,position,scope}},'');
  }
  return {KEY,P005_CHAPTERS,STEPS,advance,day,plus,diffDays,blank,valid,canonical,read,merge,write,due,catalogDue,officialDue,todayBatch,extendBatch,rememberToday,result,set};
})();
