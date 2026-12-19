/* Review scheduling is independent of answer correctness and answer storage. */
window.HazzardReview = (() => {
  const KEY='hazzard-mcq-review-v1',STEPS=[1,3,7,16,35,60];
  const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const idOK=id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id),stamp=n=>Number.isFinite(n)&&n>=0;
  // The study day is the Israeli date (the exam and the ward run on Israel time), whatever zone the device is set to.
  const israel=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const israelParts=at=>Object.fromEntries(israel.formatToParts(new Date(at)).map(p=>[p.type,p.value]));
  const dayKey=p=>`${p.year}-${p.month}-${p.day}`;
  function day(at=Date.now()){return dayKey(israelParts(at));}
  // Compare wall-clock readings in one coordinate system, independent of the device zone.
  const wallTime=p=>Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
  let currentDay=day(),dayTimer;
  function checkDay(){
    clearTimeout(dayTimer);
    const now=new Date(),p=israelParts(now),today=dayKey(p);
    if(today!==currentDay){
      currentDay=today;
      dispatchEvent(new Event('hazzard-review-day'));
    }
    // A clock change during the day shifts the actual midnight by an hour.
    const midnight=Date.UTC(+p.year,+p.month-1,+p.day+1);
    const projected=now.getTime()+midnight-wallTime(p)-now.getMilliseconds();
    const correction=midnight-wallTime(israelParts(projected));
    dayTimer=setTimeout(checkDay,Math.max(1,projected+correction-Date.now()));
  }
  checkDay();
  for(const event of ['pageshow','focus'])addEventListener(event,checkDay);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});
  const dateOK=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const plus=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  const blank=()=>({active:false,unsure:false,step:0,due:null,at:0});
  const empty=()=>({version:1,items:{},seed:null,settings:{size:30,at:0},batch:null,batchAt:0});
  function valid(v){
    return record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,r])=>idOK(id)&&record(r)&&typeof r.active==='boolean'&&typeof r.unsure==='boolean'&&Number.isInteger(r.step)&&r.step>=0&&r.step<STEPS.length&&(r.active?dateOK(r.due):r.due===null)&&stamp(r.at)&&(r.gradedAt===undefined||stamp(r.gradedAt))&&(r.removed===undefined||stamp(r.removed)))&&
      (v.seed===null||record(v.seed)&&stamp(v.seed.at)&&Number.isInteger(v.seed.count)&&v.seed.count>=0)&&record(v.settings)&&[10,30,50].includes(v.settings.size)&&stamp(v.settings.at)&&stamp(v.batchAt)&&
      (v.batch===null||record(v.batch)&&dateOK(v.batch.day)&&Array.isArray(v.batch.ids)&&v.batch.ids.length<=50&&new Set(v.batch.ids).size===v.batch.ids.length&&v.batch.ids.every(idOK)&&Number.isInteger(v.batch.position)&&v.batch.position>=0&&v.batch.position<=v.batch.ids.length&&HazzardMCQ.validStore({version:1,answers:v.batch.answers})&&Object.keys(v.batch.answers).every(id=>v.batch.ids.includes(id)));
  }
  // Removed from reviews: the record keeps its schedule, grades and Unsure mark (first-try credit and
  // Saved read them) and gains `removed`, the time it left. Its newest change is the later of the two.
  const changed=r=>Math.max(r.at,r.removed??0);
  function canonical(v){
    const items={};
    for(const [id,r] of Object.entries(v.items).sort(([a],[b])=>Number(a===HazzardMCQ.currentId(a))-Number(b===HazzardMCQ.currentId(b)))){
      const target=HazzardMCQ.currentId(id);if(!items[target]||changed(r)>=changed(items[target]))items[target]=r;
    }
    let batch=v.batch;
    if(batch){const answers={};for(const [id,a]of Object.entries(batch.answers)){const target=HazzardMCQ.currentId(id);if(!answers[target]||a.at>=answers[target].at)answers[target]=a;}const ids=[...new Set(batch.ids.map(HazzardMCQ.currentId))];batch={...batch,ids,answers,position:Math.min(batch.position,ids.length)};}
    return {...v,items,batch};
  }
  function scheduled(record){
    // A removed question is out of the reviews: never due, never counted overdue.
    if(record.removed!==undefined)return {...record,active:false,due:null};
    // Step 3 with no due date is a graduated record written by the four-step scheduler.
    if(!record.active&&record.step===3&&record.due===null&&record.at>0)
      return {...record,active:true,step:4,due:plus(day(record.at),STEPS[4])};
    return record;
  }
  function advance(step,success,first=false){return success?Math.min(STEPS.length-1,first?1:step+1):Math.max(0,step-1);}
  function read(){return canonical(HazzardStorage.readStudy(KEY,empty,true));}
  function merge(a,b){a=canonical(a);b=canonical(b);const items={...b.items};for(const[id,r]of Object.entries(a.items))if(!items[id]||changed(r)>=changed(items[id]))items[id]=r;const newest=a.batchAt>=b.batchAt?a:b;return {version:1,items,seed:!a.seed?b.seed:!b.seed?a.seed:a.seed.at<=b.seed.at?a.seed:b.seed,settings:a.settings.at>=b.settings.at?a.settings:b.settings,batch:newest.batch,batchAt:newest.batchAt};}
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
    const at=Math.max(now,(previous?changed(previous):0)+1);
    // A removed question stays out after a right answer; a wrong one puts it back as a new miss.
    if(previous?.removed!==undefined){
      if(correct)return {...previous,unsure,gradedAt:now,at};
      const {removed,...kept}=previous;previous=kept;
    }
    const r={...scheduled(previous||blank()),unsure,gradedAt:now,at};
    if(!correct)return {...r,active:true,step:advance(r.step,false),due:window.HazzardPlan?.capDue(plus(day(now),1),day(now)) || plus(day(now),1)};
    // With an exam date set, a longer interval stops just before the exam.
    if(counts&&(r.active||!previous)){r.active=true;r.step=advance(r.step,true);r.due=window.HazzardPlan?HazzardPlan.capDue(plus(day(now),STEPS[r.step]),day(now)):plus(day(now),STEPS[r.step]);}
    return r;
  }
  function set(id,value,batchAnswer=null,overdueItems=null){
    const v=read();id=HazzardMCQ.currentId(id);
    // Clear them can be the first study action of the day. Save the normal
    // schedule with that grade, before the last overdue item leaves the queue.
    if(overdueItems&&batchAnswer&&v.batch?.day!==day()){
      const {day:date,ids}=HazzardMCQ.pick('todayBatch',{items:overdueItems,session:null});
      if(ids.length){
        v.batch={day:date,ids,position:0,answers:{}};
        v.batchAt=Math.max(Date.now(),v.batchAt+1);
      }
    }
    v.items[id]={...(value||blank()),at:Math.max(Date.now(),(v.items[id]?changed(v.items[id]):0)+1)};
    if(batchAnswer && v.batch?.day===day() && v.batch.ids.includes(id) && !v.batch.answers[id]?.checked){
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
  function seeded(v, all, now=Date.now()){
    if(v.seed)return v;
    const saved=HazzardMCQ.rawValue(HazzardMCQ.KEY,HazzardMCQ.validStore,()=>({version:1,answers:{}}));
    return initialQueue(v,all,HazzardMCQ.currentAnswers(saved.answers),now);
  }
  function catalogDue(all, now=Date.now(), overdue=false){
    const v=seeded(canonical(HazzardMCQ.rawValue(KEY,valid,empty)),all,now);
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
  function dailySize(all){
    try{
      const v=read(),today=day();
      // Keep old settings intact in backups. Only the review queue sets today's size.
      if(v.batch?.day===today&&!v.batch.extra&&v.batch.ids.length>DAY_REVIEWS)return BACKLOG_REVIEWS;
      // A review outside today's eligible pool cannot enlarge the fresh batch.
      const overdue=all?catalogDue(all,Date.now(),true):due(v,today,false,true);
      return overdue.length?BACKLOG_REVIEWS:DAY_REVIEWS;
    }catch{return DAY_REVIEWS;}
  }
  function cleanBatchAnswers(ids, rawAnswers){
    const idSet=new Set(ids),out={};
    for(const [rawId,a] of Object.entries(rawAnswers||{})){
      const id=HazzardMCQ.currentId(rawId);
      if(!idSet.has(id)||!record(a)||!Number.isFinite(a.at)||a.at<0)continue;
      const selected=a.selected===null?null:(Number.isInteger(a.selected)&&a.selected>=0&&a.selected<=(id.startsWith('pq-')?9:4)?a.selected:undefined);
      if(selected===undefined||typeof a.checked!=='boolean'||(a.checked&&selected===null))continue;
      if(!out[id]||a.at>=out[id].at)out[id]={selected,checked:a.checked,at:a.at,...(a.wording!=null?{wording:a.wording}:{})};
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
    all=all.filter(HazzardMCQ.inSyllabusMix);
    const today=day(),overdue=catalogDue(all,Date.now(),true);
    return overdue.length?[...new Set([...yesterdayMisses(all,catalogDue(all),today),...overdue])]:[];
  }
  // Served as a Bonus set (fresh, kept in its history entry); its answers count as Today review answers.
  function overdueBatch(all){
    const ids=overdueSet(all);
    return {scope:'today',day:day(),ids,totalDue:ids.length,position:0,answers:{},extra:true,overdue:true};
  }
  // The one place questions leave the reviews: Clear them (every overdue review) and Remove from reviews
  // (one question). Only this key changes; answers, the attempt log, Saved and Unsure marks stay as they are.
  // Returns the undo for restore(), or null when nothing was in the reviews.
  function remove(ids, all){
    const v=seeded(read(),all),before={};
    let at=Date.now();
    ids=[...new Set(ids.map(HazzardMCQ.currentId))].filter(id=>v.items[id]&&scheduled(v.items[id]).active);
    if(!ids.length)return null;
    for(const id of ids){before[id]=v.items[id];at=Math.max(at,changed(v.items[id])+1);}
    for(const id of ids)v.items[id]={...v.items[id],removed:at};
    write(v);
    return {ids,before,at};
  }
  function clearOverdue(all){return remove(overdueSet(all),all);}
  // Undo: each question still exactly as removed gets its record back.
  function restore(undo){
    if(!undo)return 0;
    const v=read();let n=0;
    for(const id of undo.ids)if(v.items[id]?.removed===undo.at){v.items[id]=undo.before[id];n++;}
    if(n)write(v);
    return n;
  }
  // In the reviews: scheduled now or later, not removed.
  function inReviews(id, all){
    const r=seeded(read(),all).items[HazzardMCQ.currentId(id)];
    return !!r&&scheduled(r).active;
  }
  function nextBatch(all, official=false){
    const today=day(),dueIds=official?officialDue(all):catalogDue(all),scope=official?'official':'today';
    const size=dailySize(all);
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
    const saved=validHist?.standalone?validHist:stored||validHist;
    if(!saved)return nextBatch(all,official);
    const ids=[...new Set(saved.ids.map(HazzardMCQ.currentId))],remaining=new Set(dueIds);
    let records={};try{records=HazzardMCQ.readStore().answers;}catch{}
    const answers=cleanBatchAnswers(ids,saved.answers);
    for(const id of ids){
      if(!answers[id]?.checked&&!remaining.has(id)&&records[id]?.checked){
        answers[id]={...records[id]};
      }
    }
    const allDone=ids.length>0&&ids.every(id=>answers[id]?.checked||!remaining.has(id));
    const rawPos=allDone?ids.length:(!saved.standalone&&validHist&&stored&&validHist.ids.length===stored.ids.length?Math.max(stored.position,validHist.position):saved.position);
    const position=Number.isInteger(rawPos)?Math.max(0,Math.min(rawPos,ids.length)):0;
    const completedNonDue=Object.keys(answers).filter(id=>answers[id]?.checked&&!remaining.has(id)).length;
    return {scope,day:today,ids,totalDue:dueIds.length+completedNonDue,position,answers,...(saved.extra===true?{extra:true}:{})};
  }
  function rememberToday(batch,standalone=false){
    const {day:batchDay,ids:rawIds,position:rawPos,scope,answers:rawAnswers}=batch;
    const ids=[...new Set((rawIds||[]).map(HazzardMCQ.currentId))].filter(idOK).slice(0,50);
    const position=Math.max(0,Math.min(Number.isInteger(rawPos)?rawPos:0,ids.length));
    const extra=batch.extra===true?{extra:true}:{};
    // The old Review queue and Review more keep their choices in this visit.
    // They can fill a matching slot via set(), but cannot replace the daily set.
    const queue={day:batchDay,ids,position,scope:scope||'today',...extra};
    if(standalone)Object.assign(queue,{standalone,answers:cleanBatchAnswers(ids,rawAnswers)});
    try{HazzardScreenResume.keep({hazzardDueQueue:queue});}catch{}
    if(standalone)return;
    if(!ids.length)return;
    try{
      const v=read();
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
  function nextDueDate(all, official=false, now=Date.now()){
    let v;
    try{v=seeded(canonical(HazzardMCQ.rawValue(KEY,valid,empty)),all,now);}catch{return null;}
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
  return {KEY,STEPS,advance,day,plus,blank,withGradeTime,valid,canonical,read,merge,write,due,isDue,effectiveDue,dailySize,catalogDue,officialDue,todayBatch,nextBatch,overdueSet,overdueBatch,remove,clearOverdue,restore,inReviews,rememberToday,nextDueDate,result,set};
})();
