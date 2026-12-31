/* Review scheduling is independent of answer correctness and answer storage. */
window.HazzardReview = (() => {
  // STEPS spaces the flashcards. A missed question waits by MISS: 3 days, and longer after each further miss. One right
  // answer on a later day drops the rest and leaves one last check after 60 days (Eias, 26.12.2026).
  const KEY='hazzard-mcq-review-v1',STEPS=[1,3,7,16,35,60],MISS=[3,7,16,35,60],LAST=60,PLAN=2;
  const {record,questionId:idOK}=HazzardMCQ,stamp=n=>Number.isFinite(n)&&n>=0;
  // The study day runs on Israel time (the exam and the ward do), whatever zone the device is set to. It starts at 04:00:
  // an evening that goes on past midnight is one day, and a question missed at 23:55 comes back after a night's sleep.
  const DAY_START=4;
  const israel=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
  const israelParts=at=>Object.fromEntries(israel.formatToParts(new Date(at)).map(p=>[p.type,p.value]));
  const dayKey=p=>`${p.year}-${p.month}-${p.day}`;
  const plus=(date,n)=>new Date(Date.parse(date+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
  // The calendar date, for files and saved copies.
  function date(at=Date.now()){return dayKey(israelParts(at));}
  const studyDay=p=>+p.hour<DAY_START?plus(dayKey(p),-1):dayKey(p);
  // Attempts have minute precision. Avoid converting every past minute
  // to Jerusalem time again on every tap in a large notebook.
  const minuteDays=new Map();
  function day(at=Date.now()){
    const minute=Math.floor(at/60000);
    if(minuteDays.has(minute))return minuteDays.get(minute);
    if(minuteDays.size>=65536)minuteDays.clear();
    const value=studyDay(israelParts(at));minuteDays.set(minute,value);return value;
  }
  // Compare wall-clock readings in one coordinate system, independent of the device zone.
  const wallTime=p=>Date.UTC(+p.year,+p.month-1,+p.day,+p.hour,+p.minute,+p.second);
  let currentDay=day(),dayTimer;
  function checkDay(){
    clearTimeout(dayTimer);
    const now=new Date(),p=israelParts(now),today=studyDay(p);
    if(today!==currentDay){
      currentDay=today;
      dispatchEvent(new Event('hazzard-review-day'));
    }
    // A clock change during the day shifts the actual start of the next day by an hour.
    const next=Date.UTC(+p.year,+p.month-1,+p.day+(+p.hour<DAY_START?0:1),DAY_START);
    const projected=now.getTime()+next-wallTime(p)-now.getMilliseconds();
    const correction=next-wallTime(israelParts(projected));
    dayTimer=setTimeout(checkDay,Math.max(1,projected+correction-Date.now()));
  }
  checkDay();
  for(const event of ['pageshow','focus'])addEventListener(event,checkDay);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkDay();});
  const dateOK=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
  const blank=()=>({active:false,unsure:false,step:0,due:null,at:0});
  const empty=()=>({version:1,items:{},seed:null,settings:{size:30,at:0},batch:null,batchAt:0});
  function validReturns(batch){
    return batch.returned===undefined||record(batch.returned)&&
      Object.entries(batch.returned).every(([id,source])=>batch.ids.includes(id)&&idOK(source));
  }
  function valid(v){
    return record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,r])=>idOK(id)&&record(r)&&typeof r.active==='boolean'&&typeof r.unsure==='boolean'&&Number.isInteger(r.step)&&r.step>=0&&r.step<STEPS.length&&(r.active?dateOK(r.due):r.due===null)&&stamp(r.at)&&(r.gradedAt===undefined||stamp(r.gradedAt))&&(r.removed===undefined||stamp(r.removed))&&
      (r.resolvedAt===undefined||stamp(r.resolvedAt))&&(r.spread===undefined||r.spread===true)&&(r.sixty===undefined||r.sixty===true))&&
      (v.seed===null||record(v.seed)&&stamp(v.seed.at)&&Number.isInteger(v.seed.count)&&v.seed.count>=0)&&record(v.settings)&&[10,30,50].includes(v.settings.size)&&stamp(v.settings.at)&&stamp(v.batchAt)&&
      (v.batch===null||record(v.batch)&&dateOK(v.batch.day)&&Array.isArray(v.batch.ids)&&v.batch.ids.length<=50&&new Set(v.batch.ids).size===v.batch.ids.length&&v.batch.ids.every(idOK)&&validReturns(v.batch)&&Number.isInteger(v.batch.position)&&v.batch.position>=0&&v.batch.position<=v.batch.ids.length&&HazzardMCQ.validStore({version:1,answers:v.batch.answers})&&Object.keys(v.batch.answers).every(id=>v.batch.ids.includes(id)));
  }
  // Removed from reviews: the record keeps its schedule, grades and Unsure mark (first-try credit and
  // Saved read them) and gains `removed`, the time it left. Its newest change is the later of the two.
  const changed=r=>Math.max(r.at,r.removed??0);
  // Older readers gave both the first and every later 60-day interval
  // the same step. Replay actual graded attempts, never infer graduation
  // just from the last correct answer or an elapsed 60 days.
  function finishedBefore(entries,row){
    let step=null,due,last;
    for(const e of entries||[]){
      if(e[4]!=='answer'||e[5])continue;
      const at=e[0]*60000,today=day(at);
      if(e[2]||e[1]==='u'){step=null;last=null;}
      if(e[1]==='w'){
        step=Math.max(0,(step??0)-1);due=plus(today,1);last=null;
      }else if(step!==null&&e[1]==='c'&&(today>=due||e[3].startsWith('today:review:'))){
        if(step===STEPS.length-1)last=at;
        step=advance(step,true);
        due=plus(today,STEPS[step]);
      }
    }
    return last!=null&&Math.floor((row.gradedAt??row.at)/60000)===last/60000&&row.due===due;
  }
  function finishOld(items,log){
    for(const [id,row] of Object.entries(items)){
      if(!row.active||row.plan||row.step!==STEPS.length-1||row.removed!==undefined||row.spread||row.sixty)continue;
      log??=HazzardMCQ.historyItems();
      if(finishedBefore(log[id],row))items[id]={...row,active:false,due:null};
    }
  }
  const lastCheck=(r,from)=>{const {spread,...rest}=r;return {...rest,active:true,step:MISS.length-1,sixty:true,due:plus(from,LAST),plan:PLAN};};
  // A row of the earlier schedule takes its place in this one, from the graded attempts. Without any it keeps its date.
  function replan(row,entries){
    let misses=0,missed=null,right=null;
    for(const e of entries||[]){
      if(e[4]!=='answer'||e[5])continue;
      const date=day(e[0]*60000);
      if(e[1]==='c'){if(missed===null||date>missed){right=date;misses=0;}}
      else{if(date!==missed||right!==null)misses++;missed=date;right=null;}
    }
    if(right!==null)return lastCheck(row,right);
    const {sixty,...rest}=row,step=missed===null?Math.min(row.step,MISS.length-1):(misses-1)%MISS.length;
    return {...rest,step,due:row.spread||missed===null?row.due:plus(missed,MISS[step]),plan:PLAN};
  }
  function replanOld(items,log){
    for(const [id,row] of Object.entries(items)){
      if(!row.active||row.plan||row.removed!==undefined)continue;
      log??=HazzardMCQ.historyItems();
      items[id]=replan(row,log[id]);
    }
  }
  function canonical(v,history){
    const items={};
    for(const [id,r] of Object.entries(v.items).sort(([a],[b])=>Number(a===HazzardMCQ.currentId(a))-Number(b===HazzardMCQ.currentId(b)))){
      const target=HazzardMCQ.currentId(id);if(!items[target]||changed(r)>=changed(items[target]))items[target]=r;
    }
    finishOld(items,history);replanOld(items,history);
    let batch=v.batch;
    if(batch){const answers={};for(const [id,a]of Object.entries(batch.answers)){const target=HazzardMCQ.currentId(id);if(!answers[target]||a.at>=answers[target].at)answers[target]=a;}const ids=[...new Set(batch.ids.map(HazzardMCQ.currentId))];batch={...batch,ids,answers,position:Math.min(batch.position,ids.length)};}
    if(batch?.returned)batch.returned=Object.fromEntries(Object.entries(batch.returned)
      .map(([id,source])=>[HazzardMCQ.currentId(id),HazzardMCQ.currentId(source)]));
    return {...v,items,batch};
  }
  function scheduled(record){
    // A removed question is out of the reviews: never due, never counted overdue.
    if(record.removed!==undefined)return {...record,active:false,due:null};
    // Step 3 with no due date is a graduated record written by the four-step scheduler.
    if(!record.active&&!record.plan&&record.step===3&&record.due===null&&record.at>0)return lastCheck(record,day(record.at));
    return record;
  }
  const scheduledNow=r=>!!r&&scheduled(r).active;
  const resolved=(r,a)=>!!r?.resolvedAt&&r.resolvedAt>=(a?.at||0);
  function advance(step,success,first=false){return success?Math.min(STEPS.length-1,first?1:step+1):Math.max(0,step-1);}
  function read(){return canonical(HazzardStorage.readStudy(KEY,empty,true));}
  function merge(a,b,history){a=canonical(a,history);b=canonical(b,history);const items={...b.items};for(const[id,r]of Object.entries(a.items))if(!items[id]||changed(r)>=changed(items[id]))items[id]=r;const newest=a.batchAt>=b.batchAt?a:b;return {version:1,items,seed:!a.seed?b.seed:!b.seed?a.seed:a.seed.at<=b.seed.at?a.seed:b.seed,settings:a.settings.at>=b.settings.at?a.settings:b.settings,batch:newest.batch,batchAt:newest.batchAt};}
  function write(v){if(!valid(v))throw Error(HazzardHealth.trouble.saveReviews);HazzardStorage.setItem(KEY,JSON.stringify(v));dispatchEvent(new Event('hazzard-review-change'));return v;}
  // Older review rows have no grade timestamp. Their checked answer supplies it.
  function withGradeTime(r,answer,q){
    if(!r||q&&HazzardChanged.rewritten(q,answer))return null;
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
  function due(v=read(),today=day(),overdue=false,misses=null){
    const exam=window.HazzardPlan?.examDate(),answers=HazzardMCQ.readStore().answers,serve=HazzardMCQ.servable();
    return Object.entries(v.items).filter(([id])=>!window.HazzardChanged?.rewritten({id},answers[id])).map(([id,r])=>{
      const s=scheduled(r);
      return [id,s.active?{...s,due:s.spread?s.due:capReviewDate(s.due,s.at,today,withGradeTime(s,answers[id]).gradedAt,exam)}:s];
    }).filter(([id,r])=>serve({id})&&r.active&&(overdue?r.due<today:r.due<=today))
      .sort((a,b)=>a[1].due.localeCompare(b[1].due)||
        (misses&&Number(misses.has(b[0]))-Number(misses.has(a[0])))||a[1].at-b[1].at||a[0].localeCompare(b[0])).map(([id])=>id);
  }
  // A due question answered right outside Review counts as its review.
  function isDue(record,today=day()){if(!record)return false;const r=scheduled(record);return !!r.active&&typeof r.due==='string'&&(r.spread?r.due:effectiveDue(r.due,r.at,today,r.gradedAt??0))<=today;}
  function result(previous,{correct,unsure,review=false},now=Date.now()){
    // A right answer counts on a review, or on any later day than the miss: not minutes after reading the explanation.
    const today=day(now),open=!!previous&&scheduled(previous).active,last=open&&!!scheduled(previous).sixty;
    const sameDay=!!previous&&day(previous.gradedAt||previous.at)===today,dueNow=isDue(previous,today);
    const counts=review||dueNow||open&&!last&&!sameDay;
    const at=Math.max(now,(previous?changed(previous):0)+1);
    // Today's returned misses start at the first step. An ordinary
    // correct answer to a manually removed item still leaves it out.
    if(previous?.removed!==undefined&&correct&&!review)return {...previous,unsure,gradedAt:now,at};
    const r={...scheduled(previous||blank()),unsure,gradedAt:now,at,plan:PLAN};
    if(correct&&!counts)return r;
    delete r.spread;delete r.removed;delete r.resolvedAt;
    if(!correct){
      delete r.sixty;
      const step=!open||last?0:sameDay?r.step:(r.step+1)%MISS.length;
      return {...r,active:true,step,due:plus(today,MISS[step])};
    }
    if(last&&dueNow){delete r.sixty;return {...r,active:false,due:null};}
    return open||review?lastCheck(r,today):r;
  }
  // The first action can be grading an overdue question or clearing the
  // backlog. Keep the day's allowance with that same write, before it shrinks.
  function keepDailyBatch(v,items){
    if(v.batch?.day===day())return;
    const {day:date,ids,returned}=HazzardMCQ.pick('todayBatch',{items,session:null});
    if(!ids.length)return;
    v.batch={day:date,ids,position:0,answers:{},returned};
    v.batchAt=Math.max(Date.now(),v.batchAt+1);
  }
  // A grade from any screen can fill a returned review slot. The caller
  // commits this review together with the answer and its single log entry.
  function applyGrade(v,q,answer,correct,answers,catalog,{inBatch=false,review=false,overdueItems,submitted}={}){
    if(inBatch&&overdueItems)keepDailyBatch(v,overdueItems);
    const id=HazzardMCQ.currentId(q.id),batch=v.batch,today=day();
    const previous=withGradeTime(v.items[id],answers[id],q);
    const filled=batch?.returned?.[id]&&batch.answers[id]?.checked;
    if(filled&&batch.answers[id].at>=answer.at)return;
    const open=batch?.day===today&&day(answer.at)===today&&batch.ids.includes(id)&&!batch.answers[id]?.checked;
    const source=open&&batch.returned?.[id];
    const alternate=!!source&&source!==id&&!answers[id]?.checked&&HazzardMCQ.alternateFor(source,id);
    v.items[id]=result(previous,{correct,unsure:!!previous?.unsure,review:alternate||review&&!filled},answer.at);
    if(!open||!(inBatch||alternate))return;
    batch.answers[id]=answer;v.batchAt=Math.max(answer.at,v.batchAt+1);
    // Keep the original's own grade, including one in this same submission.
    if(!alternate||submitted?.[source])return;
    const original=v.items[source]||blank(),prior=answers[source],row=catalog.find(item=>item.id===source);
    if(!prior?.checked||day(prior.at)>=today||day(changed(original))>=today||
       !HazzardMCQ.servable()(row)||!HazzardMCQ.pick('menu',{rows:[row],lastWrong:true,answers}).length)return;
    const at=Math.max(answer.at,changed(original)+1);
    const saved={...blank(),at,unsure:original.unsure,gradedAt:original.gradedAt??prior.at};
    v.items[source]=correct?{...saved,resolvedAt:at,plan:PLAN}:{...saved,active:true,due:plus(today,MISS[0]),plan:PLAN};
  }
  // An older notebook can display its first review day before opening a review.
  function initialQueue(v, all, answers, now=Date.now()){
    if(v.seed)return v;
    const items={...v.items},today=day(now);
    let count=0;
    for(const q of all){
      const a=HazzardChanged.priorAnswer(q,answers[q.id]);
      if(a?.checked&&!q.accepted.includes(a.selected)&&!items[q.id]){
        items[q.id]={active:true,unsure:false,step:0,due:plus(day(a.at||now),MISS[0]),at:now,gradedAt:a.at,plan:PLAN};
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
  // Retain old schedules in the notebook, but never count or serve an
  // earlier wording as a review of a question that has not been answered.
  function currentPool(all){
    const answers=HazzardMCQ.readStore().answers;
    return all.filter(q=>!HazzardChanged.rewritten(q,answers[HazzardMCQ.currentId(q.id)]));
  }
  function catalogDue(all, now=Date.now(), overdue=false, misses=null){
    const v=seeded(canonical(HazzardMCQ.rawValue(KEY,valid,empty)),all,now);
    const live=new Set(currentPool(all).filter(q=>!q.retired).map(q=>HazzardMCQ.currentId(q.id)));
    return due(v,day(now),overdue,misses).filter(id=>live.has(id));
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
      const {waits}=HazzardMCQ.readingOrder();
      const overdue=all?catalogDue(all.filter(q=>!waits(q)),Date.now(),true):due(v,today,true);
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
  // Yesterday's due misses keep their priority in the ordinary Today mix.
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
  // Keep the same uncapped membership, including yesterday's due misses
  // while a backlog exists. Only this set breaks due-date ties by grade.
  function overdueSet(all){
    const {waits}=HazzardMCQ.readingOrder();
    all=all.filter(HazzardMCQ.dailyEligible).filter(q=>!waits(q));
    const now=Date.now(),today=day(now),overdue=catalogDue(all,now,true);
    // Oldest first can leave yesterday's misses until after the last older
    // item. Keep counting them on return, only for a set opened this day.
    if(!overdue.length&&HazzardScreenResume.get('overdue-day')!==today)return [];
    const misses=new Set(HazzardMCQ.pick('menu',{rows:all,lastWrong:true}).map(q=>q.id));
    const ordered=catalogDue(all,now,false,misses);
    const included=new Set([...overdue,...yesterdayMisses(all,ordered,today)]);
    return HazzardMCQ.separateReviews(ordered.filter(id=>included.has(id)));
  }
  // Served as a Bonus set (fresh, kept in its history entry); its answers count as Today review answers.
  function overdueBatch(all){
    const ids=overdueSet(all),today=day();
    if(ids.length)HazzardScreenResume.set('overdue-day',today);
    return {day:today,ids,totalDue:ids.length,position:0,answers:{},extra:true,overdue:true};
  }
  // Remove from reviews applies to the question the reader chose.
  // (one question). Only this key changes; answers, the attempt log, Saved and Unsure marks stay as they are.
  // Returns the undo for restore(), or null when nothing was in the reviews.
  function remove(ids, all){
    const v=seeded(read(),all),before={};
    let at=Date.now();
    ids=[...new Set(ids.map(HazzardMCQ.currentId))].filter(id=>v.items[id]&&scheduled(v.items[id]).active);
    if(!ids.length)return null;
    if(ids.some(id=>isDue(v.items[id])))keepDailyBatch(v,all);
    for(const id of ids){before[id]=v.items[id];at=Math.max(at,changed(v.items[id])+1);}
    for(const id of ids)v.items[id]={...v.items[id],removed:at};
    write(v);
    return {ids,before,at};
  }
  // Give overdue work real dates. Count reviews already on each day,
  // including the ones pulled forward by an approaching exam.
  function spreadOverdue(all){
    const original=HazzardStorage.storedValue(KEY);
    const ids=overdueSet(all);
    if(!ids.length)return null;
    const today=day(),v=seeded(read(),all),moving=new Set(ids);
    const available=HazzardMCQ.servable(),loads=new Map(),before={};
    const answers=HazzardMCQ.readStore().answers;
    for(const q of all){
      if(moving.has(q.id)||!available(q)||!HazzardMCQ.dailyEligible(q))continue;
      const r=withGradeTime(v.items[q.id],answers[q.id],q);
      if(!r)continue;
      const row=scheduled(r);
      if(!row.active)continue;
      const date=row.spread?row.due:effectiveDue(row.due,row.at,today,row.gradedAt);
      loads.set(date,(loads.get(date)||0)+1);
    }
    const wrong=new Set(HazzardMCQ.pick('menu',{rows:all.filter(q=>moving.has(q.id)),lastWrong:true}).map(q=>q.id));
    ids.sort((a,b)=>Number(wrong.has(b))-Number(wrong.has(a)));
    const at=Math.max(Date.now(),...ids.map(id=>changed(v.items[id])+1));
    let when=today,added=0;
    for(const id of ids){
      if(when===today||added>=5||(loads.get(when)||0)>=10){
        do{when=plus(when,1);}while((loads.get(when)||0)>=10);
        added=0;
      }
      before[id]=v.items[id];
      const r=withGradeTime(before[id],answers[id]);
      v.items[id]={...scheduled(r),due:when,at,spread:true};
      loads.set(when,(loads.get(when)||0)+1);added++;
    }
    const until=when.slice(8)+'/'+when.slice(5,7);
    if(!confirm('Spread out '+ids.length+' overdue '+(ids.length===1?'review':'reviews')+'? They will come back a few a day through '+until+'.'))return null;
    if(day()!==today||HazzardStorage.storedValue(KEY)!==original)throw Error(HazzardHealth.trouble.changedReviews);
    write(v);
    return {ids,at,before,spread:true,until};
  }
  // Undo only untouched rows. A later grade or edit in another tab wins.
  function restore(undo){
    if(!undo)return 0;
    const v=read();let n=0;
    for(const id of undo.ids){
      const row=v.items[id];
      if(undo.spread?row?.spread&&row.at===undo.at:row?.removed===undo.at){
        v.items[id]=undo.before[id];n++;
      }
    }
    if(n)write(v);
    return n;
  }
  // In the reviews: scheduled now or later, not removed.
  function inReviews(id, all){
    if(HazzardChanged.rewritten({id},HazzardMCQ.readStore().answers[id]))return false;
    const r=seeded(read(),all).items[HazzardMCQ.currentId(id)];
    return !!r&&scheduled(r).active;
  }
  function nextBatch(all){
    const today=day(),dueIds=catalogDue(all),size=dailySize(all);
    // First the due questions missed twice or more that Today begins with, then yesterday's misses.
    const waiting=new Set(dueIds),twice=new Set(HazzardMCQ.missedTwice(all.filter(q=>waiting.has(q.id))).map(q=>q.id));
    const leads=dueIds.filter(id=>twice.has(id)).slice(0,HazzardMCQ.LEADS);
    const fresh=[...new Set([...leads,...yesterdayMisses(all,dueIds,today)])];
    // Leave a place for an older due item even on a day with a full batch of new misses.
    const priority=fresh.slice(0, fresh.length<dueIds.length ? size-1 : size);
    const selected=new Set(priority);
    const ids=HazzardMCQ.separateReviews(priority.concat(dueIds.filter(id=>!selected.has(id)))).slice(0,size);
    return {day:today,ids,totalDue:dueIds.length,position:0,answers:{}};
  }
  function todayBatch(all){
    const today=day(),dueIds=catalogDue(all);
    let saved=null;
    try{
      const {batch}=read();
      if(batch?.day===today&&Array.isArray(batch.ids)&&batch.ids.length>0&&batch.ids.every(idOK))saved=batch;
    }catch{}
    if(!saved)return nextBatch(all);
    const ids=[...new Set(saved.ids.map(HazzardMCQ.currentId))],remaining=new Set(dueIds);
    let records={};try{records=HazzardMCQ.readStore().answers;}catch{}
    const answers=cleanBatchAnswers(ids,saved.answers);
    for(const id of ids){
      if(!answers[id]?.checked&&!remaining.has(id)&&records[id]?.checked){
        answers[id]={...records[id]};
      }
    }
    const allDone=ids.length>0&&ids.every(id=>answers[id]?.checked||!remaining.has(id));
    const rawPos=allDone?ids.length:saved.position;
    const position=Number.isInteger(rawPos)?Math.max(0,Math.min(rawPos,ids.length)):0;
    const completedNonDue=Object.keys(answers).filter(id=>answers[id]?.checked&&!remaining.has(id)).length;
    return {day:today,ids,totalDue:dueIds.length+completedNonDue,position,answers,returned:saved.returned,...(saved.extra===true?{extra:true}:{})};
  }
  function rememberToday(batch){
    const {day:batchDay,ids:rawIds,position:rawPos,answers:rawAnswers}=batch;
    const ids=[...new Set((rawIds||[]).map(HazzardMCQ.currentId))].filter(idOK).slice(0,50);
    const position=Math.max(0,Math.min(Number.isInteger(rawPos)?rawPos:0,ids.length));
    const extra=batch.extra===true?{extra:true}:{};
    if(!ids.length)return;
    try{
      const v=read();
      const incomingAns=cleanBatchAnswers(ids,rawAnswers),priorAns=v.batch?.day===batchDay?cleanBatchAnswers(ids,v.batch.answers):{};
      const mergedAns={...priorAns};
      for(const [qid,ans] of Object.entries(incomingAns)){
        if(v.batch?.returned?.[qid]&&priorAns[qid]?.checked)continue;
        if(!mergedAns[qid]||(ans?.at??0)>=(mergedAns[qid]?.at??0))mergedAns[qid]=ans;
      }
      const returned=Object.fromEntries(Object.entries(batch.returned||{}).filter(([id])=>ids.includes(id)));
      const persisted={day:batchDay,ids,position,answers:mergedAns,returned,...extra};
      if(!v.batch||JSON.stringify(v.batch)!==JSON.stringify(persisted)){
        v.batch=persisted;
        v.batchAt=Math.max(Date.now(),(v.batchAt||0)+1);
        write(v);
      }
    }catch(error){HazzardHealth.error('review batch save',error);}
  }
  function nextDueDate(all, now=Date.now()){
    let v;
    try{v=seeded(canonical(HazzardMCQ.rawValue(KEY,valid,empty)),all,now);}catch{return null;}
    const today=day(now);
    const serve=HazzardMCQ.servable();
    const live=new Set(currentPool(all).filter(serve).map(q=>HazzardMCQ.currentId(q.id)));
    const answers=examDayAnswers(today);
    let earliest=null;
    for(const [id,r] of Object.entries(v.items)){
      if(!live.has(id))continue;
      const s=scheduled(r);
      if(!s.active||typeof s.due!=='string')continue;
      const eff=s.spread?s.due:effectiveDue(s.due,s.at,today,withGradeTime(s,answers[id]).gradedAt);
      if(eff>today&&(!earliest||eff<earliest))earliest=eff;
    }
    return earliest;
  }
  return {KEY,STEPS,scheduledNow,resolved,dateOK,advance,day,date,plus,blank,withGradeTime,valid,canonical,read,merge,write,due,isDue,effectiveDue,dailySize,currentPool,catalogDue,todayBatch,overdueSet,overdueBatch,remove,spreadOverdue,restore,inReviews,rememberToday,nextDueDate,result,applyGrade};
})();
