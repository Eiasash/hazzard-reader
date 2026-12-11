/* Review scheduling is independent of answer correctness and answer storage. */
window.HazzardReview = (() => {
  const KEY='hazzard-mcq-review-v1',STEPS=[1,3,7,16,35,60];
  const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const idOK=id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id),stamp=n=>Number.isFinite(n)&&n>=0;
  // The study day is the Israeli date (the exam and the ward run on Israel time), whatever zone the device is set to.
  const israel=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const israelParts=at=>Object.fromEntries(israel.formatToParts(new Date(at)).map(p=>[p.type,p.value]));
  function day(at=Date.now()){
    const p=israelParts(at);
    return `${p.year}-${p.month}-${p.day}`;
  }
  let currentDay=day(),dayTimer;
  function checkDay(){
    clearTimeout(dayTimer);
    const now=new Date(),today=day(now);
    if(today!==currentDay){
      currentDay=today;
      dispatchEvent(new Event('hazzard-review-day'));
    }
    const p=israelParts(now),left=((24-Number(p.hour))*3600-Number(p.minute)*60-Number(p.second))*1000;
    dayTimer=setTimeout(checkDay,Math.max(1000,left-now.getMilliseconds()));
  }
  checkDay();
  for(const event of ['pageshow','focus'])addEventListener(event,checkDay);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});
  const dateOK=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const plus=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  const blank=()=>({active:false,unsure:false,step:0,due:null,at:0});
  const empty=()=>({version:1,items:{},seed:null,settings:{size:30,at:0},batch:null,batchAt:0});
  function valid(v){
    return record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,r])=>idOK(id)&&record(r)&&typeof r.active==='boolean'&&typeof r.unsure==='boolean'&&Number.isInteger(r.step)&&r.step>=0&&r.step<STEPS.length&&(r.active?dateOK(r.due):r.due===null)&&stamp(r.at)&&(r.gradedAt===undefined||stamp(r.gradedAt)))&&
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
  function read(){return canonical(HazzardStorage.readStudy(KEY,empty,true));}
  function merge(a,b){a=canonical(a);b=canonical(b);const items={...b.items};for(const[id,r]of Object.entries(a.items))if(!items[id]||r.at>=items[id].at)items[id]=r;const newest=a.batchAt>=b.batchAt?a:b;return {version:1,items,seed:!a.seed?b.seed:!b.seed?a.seed:a.seed.at<=b.seed.at?a.seed:b.seed,settings:a.settings.at>=b.settings.at?a.settings:b.settings,batch:newest.batch,batchAt:newest.batchAt};}
  function write(v){if(!valid(v))throw Error('Review queue could not be saved');HazzardStorage.setItem(KEY,JSON.stringify(v));dispatchEvent(new Event('hazzard-review-change'));return v;}
  // Older review rows have no grade timestamp. Their checked answer supplies it.
  function withGradeTime(r,answer){
    if(!r)return null;
    return r.gradedAt!==undefined?r:{...r,gradedAt:answer?.checked?answer.at:0};
  }
  function examDayAnswers(today,exam=window.HazzardPlan?.examDate()){
    return exam===today?HazzardMCQ.readStore().answers:{};
  }
  function effectiveDue(dueStr,atStamp,today=day(),gradedAt=atStamp){
    return capReviewDate(dueStr,atStamp,today,gradedAt,dueStr?window.HazzardPlan?.examDate():null);
  }
  function capReviewDate(dueStr,atStamp,today,gradedAt,exam){
    if(!dueStr||!exam||exam<today)return dueStr;
    // A grade on the exam day completes today's review; do not immediately offer it again.
    if(exam===today){
      if(gradedAt>0&&day(gradedAt)===today)return plus(today,1);
      if(atStamp>0&&day(atStamp)===today&&dueStr>today)return today;
    }
    const last=plus(exam,-2);
    if(dueStr<=last)return dueStr;
    const origin=atStamp>0?day(atStamp):null;
    if(origin&&origin<today){
      const minDay=plus(origin,1);
      return last>minDay?last:(minDay<=exam?minDay:exam);
    }
    if(origin===today){
      const tomorrow=plus(today,1);
      return last>tomorrow?last:(tomorrow<=exam?tomorrow:dueStr);
    }
    return last;
  }
  // overdue: only the questions due before today.
  function due(v=read(),today=day(),includeHidden=false,overdue=false){
    const exam=window.HazzardPlan?.examDate(),answers=examDayAnswers(today,exam),bad=HazzardMCQ.badItems();
    return Object.entries(v.items).map(([id,r])=>{
      const s=scheduled(r);
      return [id,s.active?{...s,due:capReviewDate(s.due,s.at,today,withGradeTime(s,answers[id]).gradedAt,exam)}:s];
    }).filter(([id,r])=>!HazzardMCQ.retired(id)&&!bad[HazzardMCQ.currentId(id)]?.bad&&!HazzardMCQ.excluded(id)&&(includeHidden||!HazzardMCQ.standoutHidden(id))&&r.active&&(overdue?r.due<today:r.due<=today))
      .sort((a,b)=>a[1].due.localeCompare(b[1].due)||a[1].at-b[1].at||a[0].localeCompare(b[0])).map(([id])=>id);
  }
  // A due question answered right outside Review counts as its review.
  function isDue(record,today=day()){if(!record)return false;const r=scheduled(record);return !!r.active&&typeof r.due==='string'&&effectiveDue(r.due,r.at,today,r.gradedAt??0)<=today;}
  function result(previous,{correct,unsure,review=false},now=Date.now()){
    const counts=review||isDue(previous,day(now));
    const r={...scheduled(previous||blank()),unsure,gradedAt:now,at:Math.max(now,(previous?.at||0)+1)};
    if(!correct)return {...r,active:true,step:advance(r.step,false),due:window.HazzardPlan?.capDue(plus(day(now),1),day(now)) || plus(day(now),1)};
    // With an exam date set, a longer interval stops just before the exam.
    if(counts&&(r.active||!previous)){r.active=true;r.step=advance(r.step,true);r.due=window.HazzardPlan?HazzardPlan.capDue(plus(day(now),STEPS[r.step]),day(now)):plus(day(now),STEPS[r.step]);}
    return r;
  }
  function set(id,value,batchAnswer=null){
    const v=read();id=HazzardMCQ.currentId(id);
    v.items[id]={...(value||blank()),at:Math.max(Date.now(),(v.items[id]?.at||0)+1)};
    if(batchAnswer && v.batch?.day===day() && v.batch.ids.includes(id)){
      v.batch.answers[id]=batchAnswer;v.batchAt=Math.max(Date.now(),v.batchAt+1);
    }
    return write(v);
  }
  // An older notebook can display its first review day before opening a review.
  function initialQueue(v, all, answers, now=Date.now()){
    if(v.seed)return v;
    const items={...v.items},today=day(now);
    let count=0;
    for(const q of all){
      const a=HazzardChanged.priorAnswer(q,answers[q.id]);
      if(a?.checked&&!q.accepted.includes(a.selected)&&!items[q.id]){
        items[q.id]={active:true,unsure:false,step:0,due:plus(day(a.at||now),1),at:now,gradedAt:a.at};
        count++;
      }
    }
    return {...v,items,seed:{count,at:now}};
  }
  // overdue: only the questions due before today (the count on Today's "Overdue reviews" line).
  function catalogDue(all, now=Date.now(), overdue=false){
    let v=canonical(HazzardMCQ.rawValue(KEY,valid,empty));
    if(!v.seed){
      const saved=HazzardMCQ.rawValue(HazzardMCQ.KEY,HazzardMCQ.validStore,()=>({version:1,answers:{}}));
      v=initialQueue(v,all,HazzardMCQ.currentAnswers(saved.answers),now);
    }
    const live=new Set(all.filter(q=>!q.retired).map(q=>HazzardMCQ.currentId(q.id)));
    return due(v,day(now),false,overdue).filter(id=>live.has(id));
  }
  function officialDue(all, now=Date.now()) {
    const past = new Set(all.filter(q=>q.kind==='past').map(q=>HazzardMCQ.currentId(q.id)));
    return catalogDue(all, now).filter(id=>past.has(id));
  }
  // Reviews a day: 15, or 30 while reviews are overdue (due before today), so a backlog clears 30 a day, oldest first.
  // A day keeps the size it started with: today's set, built at 30, keeps 30 after its overdue questions are answered.
  const DAY_REVIEWS=15,BACKLOG_REVIEWS=30;
  function dailySize(){
    try{
      const v=read(),today=day();
      if(v.settings.at>0)return v.settings.size;
      if(v.batch?.day===today&&!v.batch.extra&&v.batch.ids.length>DAY_REVIEWS)return BACKLOG_REVIEWS;
      return due(v,today,false,true).length?BACKLOG_REVIEWS:DAY_REVIEWS;
    }catch{return DAY_REVIEWS;}
  }
  function cleanBatchAnswers(ids, rawAnswers){
    const idSet=new Set(ids),out={};
    for(const [rawId,a] of Object.entries(rawAnswers||{})){
      const id=HazzardMCQ.currentId(rawId);
      if(!idSet.has(id)||!record(a)||!Number.isFinite(a.at)||a.at<0)continue;
      const selected=a.selected===null?null:(Number.isInteger(a.selected)&&a.selected>=0&&a.selected<=(id.startsWith('pq-')?9:4)?a.selected:undefined);
      if(selected===undefined||typeof a.checked!=='boolean'||(a.checked&&selected===null))continue;
      if(!out[id]||a.at>=out[id].at)out[id]={selected,checked:a.checked,at:a.at};
    }
    return out;
  }
  // Due questions answered wrong yesterday: every review set serves them first.
  function yesterdayMisses(all, dueIds, today=day()){
    const yesterday=plus(today,-1), review=read();
    const answers=HazzardMCQ.readStore().answers, byId=new Map(all.map(q=>[q.id,q]));
    return dueIds.filter(id=>{
      const r=review.items[id],q=byId.get(id);
      if(!r||!q||day(r.at)!==yesterday)return false;
      const a=HazzardChanged.priorAnswer(q,answers[id]);
      return a?.checked&&!q.accepted.includes(a.selected);
    });
  }
  // Clear overdue: while any review is overdue, every overdue review plus yesterday's misses (first), then oldest due
  // first, no daily cap. One list for the set and for N on Today's line, so each answer in the set takes N down by one.
  function overdueSet(all){
    const today=day(),overdue=catalogDue(all,Date.now(),true);
    return overdue.length?[...new Set([...yesterdayMisses(all,catalogDue(all),today),...overdue])]:[];
  }
  // Served as a Bonus set (fresh, kept in its history entry); its answers count as Today review answers.
  function overdueBatch(all){
    const ids=overdueSet(all);
    return {scope:'today',day:day(),ids,totalDue:ids.length,position:0,answers:{},extra:true,overdue:true};
  }
  function nextBatch(all, official=false){
    const today=day(),dueIds=official?officialDue(all):catalogDue(all),scope=official?'official':'today';
    const size=dailySize();
    const fresh=yesterdayMisses(all,dueIds,today);
    // Leave a place for an older due item even on a day with a full batch of new misses.
    const priority=fresh.slice(0, fresh.length<dueIds.length ? size-1 : size);
    const selected=new Set(priority);
    const ids=priority.concat(dueIds.filter(id=>!selected.has(id))).slice(0,size);
    return {scope,day:today,ids,totalDue:dueIds.length,position:0,answers:{}};
  }
  function todayBatch(all, official=false, includeHistory=true){
    const today=day(),dueIds=official?officialDue(all):catalogDue(all),scope=official?'official':'today';
    const pastSet=official?new Set(all.filter(q=>q.kind==='past').map(q=>HazzardMCQ.currentId(q.id))):null;
    let stored=null;
    try{
      const v=read();
      if(v.batch?.day===today&&Array.isArray(v.batch.ids)&&v.batch.ids.length>0&&v.batch.ids.every(idOK)){
        if(!official){
          stored=v.batch;
        }else{
          const officialIds=v.batch.ids.filter(id=>pastSet.has(id));
          const allDueSet=new Set(catalogDue(all));
          const allDoneInStored=v.batch.ids.filter(id=>v.batch.answers[id]?.checked||!allDueSet.has(id)).length;
          if(officialIds.length===v.batch.ids.length||allDoneInStored>=dailySize()){
            stored=officialIds.length?{...v.batch,ids:officialIds,answers:cleanBatchAnswers(officialIds,v.batch.answers),position:Math.min(v.batch.position,officialIds.length)}:null;
          }
        }
      }
    }catch{}
    const hist=includeHistory?history.state?.hazzardDueQueue:null;
    const validHist=hist?.scope===scope&&hist?.day===today&&Array.isArray(hist.ids)&&hist.ids.length>0&&hist.ids.every(idOK)?hist:null;
    const saved=stored||validHist;
    if(!saved)return nextBatch(all,official);
    const ids=[...new Set(saved.ids.map(HazzardMCQ.currentId))],remaining=new Set(dueIds);
    let records={};try{records=HazzardMCQ.readStore().answers;}catch{}
    const answers=cleanBatchAnswers(ids,stored?.answers);
    for(const id of ids){
      if(!answers[id]?.checked&&!remaining.has(id)&&records[id]?.checked){
        answers[id]={selected:records[id].selected,checked:true,at:records[id].at};
      }
    }
    const allDone=ids.length>0&&ids.every(id=>answers[id]?.checked||!remaining.has(id));
    const rawPos=allDone?ids.length:(validHist&&stored&&validHist.ids.length===stored.ids.length?Math.max(stored.position,validHist.position):saved.position);
    const position=Number.isInteger(rawPos)?Math.max(0,Math.min(rawPos,ids.length)):0;
    const completedNonDue=Object.keys(answers).filter(id=>answers[id]?.checked&&!remaining.has(id)).length;
    return {scope,day:today,ids,totalDue:dueIds.length+completedNonDue,position,answers,...(saved.extra===true?{extra:true}:{})};
  }
  function rememberToday(batch){
    const {day:batchDay,ids:rawIds,position:rawPos,scope,answers:rawAnswers}=batch;
    const ids=[...new Set((rawIds||[]).map(HazzardMCQ.currentId))].filter(idOK).slice(0,50);
    const position=Math.max(0,Math.min(Number.isInteger(rawPos)?rawPos:0,ids.length));
    const extra=batch.extra===true?{extra:true}:{};
    try{history.replaceState({...history.state,hazzardDueQueue:{day:batchDay,ids,position,scope:scope||'today',...extra}},'');}catch{}
    if(!ids.length)return;
    try{
      const v=read();
      if(scope==='official'){
        const idSet=new Set(ids);
        const hasUnfinishedOther=v.batch?.day===batchDay&&v.batch.ids.some(id=>!idSet.has(id)&&!v.batch.answers[id]?.checked);
        if(hasUnfinishedOther){
          const mergedIds=[...v.batch.ids];
          for(const id of ids){
            if(rawAnswers?.[id]?.checked&&!mergedIds.includes(id)&&mergedIds.length<50)mergedIds.push(id);
          }
          const mergedAns={...v.batch.answers,...cleanBatchAnswers(mergedIds,rawAnswers)};
          const updated={...v.batch,ids:mergedIds,answers:mergedAns,position:Math.min(v.batch.position,mergedIds.length)};
          if(JSON.stringify(updated)!==JSON.stringify(v.batch)){
            v.batch=updated;
            v.batchAt=Math.max(Date.now(),(v.batchAt||0)+1);
            write(v);
          }
          return;
        }
      }
      const incomingAns=cleanBatchAnswers(ids,rawAnswers),priorAns=v.batch?.day===batchDay?cleanBatchAnswers(ids,v.batch.answers):{};
      const mergedAns={...priorAns};
      for(const [qid,ans] of Object.entries(incomingAns)){
        if(!mergedAns[qid]||(ans?.at??0)>=(mergedAns[qid]?.at??0))mergedAns[qid]=ans;
      }
      const persisted={day:batchDay,ids,position,answers:mergedAns,...extra};
      if(!v.batch||JSON.stringify(v.batch)!==JSON.stringify(persisted)){
        v.batch=persisted;
        v.batchAt=Math.max(Date.now(),(v.batchAt||0)+1);
        write(v);
      }
    }catch(error){HazzardHealth.error('review batch save',error);}
  }
  function batchStatus(all, official=false, now=Date.now()){
    const today=day(now),cap=dailySize();
    const allDue=catalogDue(all,now),allDueSet=new Set(allDue);
    const dueIds=official?officialDue(all,now):allDue,dueSet=new Set(dueIds);
    const v=canonical(HazzardMCQ.rawValue(KEY,valid,empty));
    if(v.batch?.day===today&&Array.isArray(v.batch.ids)&&v.batch.ids.length>0){
      if(!official){
        const doneToday=v.batch.ids.filter(id=>v.batch.answers[id]?.checked||!dueSet.has(id)).length;
        const remainingInBatch=v.batch.ids.filter(id=>!v.batch.answers[id]?.checked&&dueSet.has(id)).length;
        const completedToday=remainingInBatch===0&&doneToday>0;
        return {cap,totalDue:dueIds.length,doneToday,remainingToday:completedToday?0:remainingInBatch,completedToday};
      }
      const pastSet=new Set(all.filter(q=>q.kind==='past').map(q=>HazzardMCQ.currentId(q.id)));
      const allDoneToday=v.batch.ids.filter(id=>v.batch.answers[id]?.checked||!allDueSet.has(id)).length;
      const officialDoneToday=v.batch.ids.filter(id=>pastSet.has(id)&&(v.batch.answers[id]?.checked||!dueSet.has(id))).length;
      const slotsLeft=Math.max(0,cap-allDoneToday);
      const remaining=Math.min(slotsLeft,dueIds.length);
      const completedToday=remaining===0&&(officialDoneToday>0||allDoneToday>=cap);
      return {cap,totalDue:dueIds.length,doneToday:officialDoneToday,remainingToday:remaining,completedToday};
    }
    return {cap,totalDue:dueIds.length,doneToday:0,remainingToday:Math.min(cap,dueIds.length),completedToday:false};
  }
  function remainingToday(all, official=false, now=Date.now()){
    return batchStatus(all,official,now).remainingToday;
  }
  function nextDueDate(all, official=false, now=Date.now()){
    let v;
    try{
      v=canonical(HazzardMCQ.rawValue(KEY,valid,empty));
      if(!v.seed){
        const saved=HazzardMCQ.rawValue(HazzardMCQ.KEY,HazzardMCQ.validStore,()=>({version:1,answers:{}}));
        v=initialQueue(v,all,HazzardMCQ.currentAnswers(saved.answers),now);
      }
    }catch{return null;}
    const today=day(now);
    const live=new Set(all.filter(q=>!q.retired&&(!official||q.kind==='past')).map(q=>HazzardMCQ.currentId(q.id)));
    const answers=examDayAnswers(today);
    let earliest=null;
    for(const [id,r] of Object.entries(v.items)){
      if(!live.has(id)||HazzardMCQ.retired(id)||HazzardMCQ.bad(id)||HazzardMCQ.excluded(id)||HazzardMCQ.standoutHidden(id))continue;
      const s=scheduled(r);
      if(!s.active||typeof s.due!=='string')continue;
      const eff=effectiveDue(s.due,s.at,today,withGradeTime(s,answers[id]).gradedAt);
      if(eff>today&&(!earliest||eff<earliest))earliest=eff;
    }
    return earliest;
  }
  function todaysMistakes(all, now=Date.now()){
    const today=day(now);
    const byId=new Map();
    for(const q of all){
      const id=HazzardMCQ.currentId(q.id);
      if(!q.retired&&!HazzardMCQ.retired(id)&&!HazzardMCQ.bad(id)&&!HazzardMCQ.excluded(id)&&!HazzardMCQ.standoutHidden(id))byId.set(id,q);
    }
    const wrong=new Map(),corrected=new Set();
    try{
      const saved=HazzardMCQ.rawValue(HazzardMCQ.KEY,HazzardMCQ.validStore,()=>({version:1,answers:{}}));
      for(const [id,stored] of Object.entries(HazzardMCQ.currentAnswers(saved.answers))){
        const q=byId.get(id);
        if(!q)continue;
        const a=HazzardChanged.priorAnswer(q,stored);
        if(!a?.checked)continue;
        if(!Number.isFinite(a.at)||day(a.at)!==today)continue;
        const accepted=q.accepted||[q.c];
        if(!accepted.includes(a.selected))wrong.set(id,a.at);
        else corrected.add(id);
      }
    }catch{}
    try{
      const log=HazzardMCQ.rawValue(HazzardMCQ.LOG_KEY,HazzardMCQ.validLog,HazzardMCQ.emptyLog);
      for(const [rawId,entries] of Object.entries(log.items)){
        const id=HazzardMCQ.currentId(rawId),q=byId.get(id);
        if(!q||!Array.isArray(entries))continue;
        const todayAnswers=entries.filter(e=>!e[5]&&e[4]==='answer'&&Number.isFinite(e[0])&&day(e[0]*60000)===today);
        if(!todayAnswers.length)continue;
        const latest=todayAnswers[todayAnswers.length-1];
        if(latest[1]==='w')wrong.set(id,Math.max(wrong.get(id)||0,latest[0]*60000));
        else if(latest[1]==='c'&&!wrong.has(id))corrected.add(id);
      }
    }catch{}
    return [...wrong.entries()].filter(([id])=>!corrected.has(id)||wrong.has(id)).sort((a,b)=>b[1]-a[1]).map(([id])=>id);
  }
  return {KEY,STEPS,advance,day,plus,blank,withGradeTime,valid,canonical,read,merge,write,due,isDue,effectiveDue,dailySize,catalogDue,officialDue,todayBatch,nextBatch,overdueSet,overdueBatch,rememberToday,batchStatus,remainingToday,nextDueDate,todaysMistakes,result,set};
})();
