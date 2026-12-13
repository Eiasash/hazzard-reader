/* Shared display groups; stored topic identifiers are unchanged. */
window.HazzardTopicCategories = Object.freeze([{"id":"cognition","name":"Cognition and neurology","topics":["5","6","7","13","20","31","37","40","49","56","70"]},{"id":"cardiorespiratory","name":"Cardiovascular and respiratory","topics":["17","18","19","21","41","46","52"]},{"id":"metabolic","name":"Endocrine and metabolic","topics":["9","22","23","24","43","50","69"]},{"id":"mobility","name":"Musculoskeletal, falls and rehabilitation","topics":["4","15","16","36","47","48","54","55"]},{"id":"infection","name":"Infection","topics":["27","51"]},{"id":"law","name":"Israeli law, ethics and health system","topics":["1","29","30","32","33","34","law"]},{"id":"geriatric","name":"Geriatric syndromes and care settings","topics":["0","2","3","8","10","11","12","14","28","35","38","39","42","44","45"]},{"id":"hemonc","name":"Hematology and oncology","topics":["25","26","53"]},{"id":"sources","name":"Sources","topics":["articles"]}]);
/* Progress reads validated raw values only. It never recovers or seeds stores. */
window.HazzardStats=(()=>{
  const M=()=>HazzardMCQ;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let active=false,openTicket=0,filesPromise;
  function close(){active=false;openTicket++;}
  async function json(path){const r=await fetch(path);if(!r.ok)throw Error('Question data unavailable');return r.json();}
  function files(){
    if(!filesPromise){
      const summary=window.HazzardHomeSummary&&window.HazzardStudyHome;
      const fetchData=summary
        ? Promise.all([HazzardStudyHome.statsData(),M().loadAliases()]).then(([data])=>data)
        : Promise.all([HazzardQuestionData.catalog(),json('data/mcq/topics.json'),json('data/mcq/collections.json'),HazzardChanged.load(),M().loadAliases()]).then(([all,topics,collections,changes])=>({all,topics,collections,changes}));
      // Chapter membership and titles, so a topic named after a book chapter counts as the Chapters list does.
      const chapters=HazzardLoadScript('js/exam-evidence.js').then(()=>Promise.all([
        summary?HazzardStudyHome.libraryStats():HazzardEvidence.load().then(evidence=>({evidence})),json('data/mcq/hazzard8e-toc.json')]));
      filesPromise=Promise.all([fetchData,chapters]).then(async([data,[lib,toc]])=>({...data,evidence:lib.evidence,toc,
        lawIds:lib.law||data.collections?.israeliLawEthics?.ids||[],articleIds:lib.articles||data.collections?.suppliedArticles?.ids||[],
        examShares:lib.examShares||(await window.HazzardManifest)?.examShares||{}}))
        .catch(error=>{filesPromise=null;throw error;});
    }
    return filesPromise;
  }
  function raw(key,valid,empty){try{return {ok:true,value:M().rawValue(key,valid,empty)};}catch{return {ok:false,value:null};}}
  function snapshot(){
    const m=M(),answers=raw(m.KEY,m.validStore,()=>({version:1,answers:{}})),review=raw(HazzardReview.KEY,HazzardReview.valid,()=>({version:1,items:{},seed:null,settings:{size:30,at:0},batch:null,batchAt:0})),bad=raw(m.BAD_KEY,m.validBad,m.emptyBad),log=raw(m.LOG_KEY,m.validLog,m.emptyLog),settings=raw(m.SETTINGS_KEY,m.validSettings,()=>({version:1,includeStandout:false,shufflePastOptions:true,generatedSelected:true,drillSelected:true,at:0})),simulation=raw(HazzardExamAttempts.KEY,HazzardExamAttempts.valid,()=>({version:1,at:0,session:null,history:{}})),paper=raw(m.PAPER_KEY,v=>v===null||m.validPaper(v),()=>null);
    if(answers.ok)answers.value=m.currentAnswers(answers.value.answers);
    if(review.ok)review.value=HazzardReview.canonical(review.value).items;
    if(bad.ok)bad.value=m.mergeBad(m.emptyBad(),bad.value).items;
    if(log.ok)log.value=m.mergeLog(m.emptyLog(),log.value).items;
    return {answers,review,bad,log,settings,simulation,paper};
  }
  // A chapter's questions: the ones it cites (or its Israeli law / Required articles collection).
  function inChapter(chKey,evidence,lawIds,articleIds){
    const ids=new Set((chKey==='law'&&lawIds?lawIds:chKey==='articles'&&articleIds?articleIds:HazzardEvidence.studyIds(evidence,chKey)).map(M().currentId));
    return q=>ids.has(q.id)||(chKey!=='law'&&chKey!=='articles'&&String(q.chapter)===chKey);
  }
  function chapterQuestions(pool,chKey,evidence,m,lawIds,articleIds){
    const member=inChapter(chKey,evidence,lawIds,articleIds);
    return pool.filter(member);
  }
  // Every official question that can be practised: the past-exam pool of Home's exam-track lines.
  const officialAvailable=m=>m.all.filter(q=>q.kind==='past'&&!M().excluded(q.id)&&m.eligible(q));
  // The one pool every topic and chapter count and ranking uses (Chapters, a chapter's exam line, Progress topics, Weak spots,
  // Today's weak draw): subspecialty past papers unless the source pills add Practice questions or Basic track is chosen,
  // which counts the basic-track papers instead of the subspecialty ones (never mixed).
  const POOL_KEY='topic-pool',TRACKS=[['Subspec','Subspecialty'],['Basic','Basic track']];
  function poolChoice(){
    const saved=HazzardScreenResume.get(POOL_KEY)||{};
    return {kind:['past','practice','all'].includes(saved.kind)?saved.kind:'past',track:saved.track==='Basic'?'Basic':'Subspec'};
  }
  const pools=new WeakMap();
  function rankingPool(m,choice=poolChoice()){
    const key=choice.kind+':'+choice.track,kept=pools.get(m);
    if(kept?.key===key)return kept.list;
    const list=m.all.filter(q=>m.eligible(q)&&!M().excluded(q.id)&&
      (q.kind==='past'?choice.kind!=='practice'&&q.t.endsWith('-Basic')===(choice.track==='Basic'):choice.kind!=='past'));
    pools.set(m,{key,list});
    return list;
  }
  // The pool's control wherever a count or ranking by topic or chapter shows: the source pills and the track choice.
  function poolControl(all,onChange){
    const choice=poolChoice(),host=document.createElement('div'),chips=document.createElement('div');
    host.className='topic-pool';host.dataset.topicPool='';chips.className='choice-chips topic-pool-track';
    chips.setAttribute('role','group');chips.setAttribute('aria-label','Exam track');
    chips.innerHTML=TRACKS.map(([key,label])=>'<button type="button" data-track="'+key+'">'+label+'</button>').join('');
    const paint=()=>{for(const button of chips.children){button.setAttribute('aria-pressed',String(button.dataset.track===choice.track));button.disabled=choice.kind==='practice';}};
    const save=()=>{HazzardScreenResume.set(POOL_KEY,{...choice});paint();onChange(choice);};
    chips.onclick=event=>{const button=event.target.closest('[data-track]');if(!button||button.disabled||button.dataset.track===choice.track)return;choice.track=button.dataset.track;save();};
    paint();host.append(HazzardPracticeDirectory.sourceToggle(all,choice,save),chips);
    return host;
  }
  // "exam questions" while the pool is past papers only.
  const poolNoun=(n,choice=poolChoice())=>(choice.kind==='past'?' exam question':' question')+(n===1?'':'s');
  function chapterMeasure(ch,evidence,m,lawIds=null,articleIds=null,choice=poolChoice()){
    const chKey=/^(?:\d+|law)s$/.test(String(ch))?String(ch).slice(0,-1):String(ch);
    const available=chapterQuestions(rankingPool(m,choice),chKey,evidence,m,lawIds,articleIds);
    return {...m.measure(available),ids:available.map(q=>q.id)};
  }
  function model(data,s=snapshot()){
    const changes=new Map();for(const c of data.changes){const id=M().currentId(c.id),at=Date.parse(c.changedAt);changes.set(id,Math.max(changes.get(id)||0,at));}
    const ready=s.answers.ok&&s.review.ok&&s.bad.ok&&s.settings.ok;
    const eligible=q=>!q.retired&&!M().retired(q.id)&&!s.bad.value?.[q.id]?.bad&&!(q.kind!=='past'&&!s.settings.value?.includeStandout&&M().standoutHidden(q.id));
    const all=[...new Map(data.all.map(q=>[M().currentId(q.id),{...q,id:M().currentId(q.id)}])).values()];
    // A rewording restarts a question's first try only for answers given after it: an answer from before it still
    // counts (HazzardMCQ.answered) with the right or wrong recorded at the time (the attempt log; the reworded options
    // may be in another order).
    const changedAt=q=>{
      const at=changes.get(q.id),a=s.answers.value?.[q.id];
      return q.content_changed&&!HazzardChanged.wordingOnly(q.id,at)&&!(a?.checked===true&&a.at<at)?at:undefined;
    };
    const standing=q=>{
      const raw=s.answers.value?.[q.id],a=HazzardChanged.priorAnswer(q,raw);
      if(!a?.olderVersion)return a;
      const last=(s.log.ok?s.log.value?.[q.id]||[]:[]).filter(e=>e[4]==='answer'&&!e[5]).at(-1);
      return {...raw,checked:true,right:last?last[1]==='c':q.accepted.includes(raw.selected)};
    };
    const rightNow=(q,a)=>a?.right??q.accepted.includes(a?.selected);
    const questions=all.filter(eligible);
    const answered=q=>M().answered(q,s.answers.value?.[q.id]);
    const clean=q=>{
      const a=standing(q),r=s.review.value[q.id],changed=changedAt(q);
      if(!a?.checked)return false;
      const rawEvents=s.log.ok?(s.log.value?.[q.id]||[]):[];
      if(!changed){
        const events=rawEvents.filter(e=>!e[5]);
        const firstIdx=events.findIndex(e=>e[4]==='answer'&&e[2]===1);
        if(firstIdx>=0){
          const nextIdx=events.findIndex((e,i)=>i>firstIdx&&e[4]==='answer');
          const unsureOnFirst=events.slice(0,nextIdx<0?events.length:nextIdx).some(e=>e[4]==='unsure');
          return events[firstIdx][1]==='c'&&!unsureOnFirst;
        }
        if(!rightNow(q,a))return false;
        if(!r?.unsure&&!r?.active&&!(r?.step>0))return true;
        if(!r?.unsure&&Number.isFinite(a.at)&&r?.at>a.at+60000&&events.length>0&&events.every(e=>e[2]===0&&e[0]*60000>=a.at))return true;
        return false;
      }
      const events=rawEvents.filter(e=>!e[5]&&(e[0]+1)*60000>changed);
      const firstIdx=events.findIndex(e=>e[4]==='answer'&&e[2]===1);
      if(firstIdx>=0){
        const nextIdx=events.findIndex((e,i)=>i>firstIdx&&e[4]==='answer');
        const unsureOnFirst=events.slice(0,nextIdx<0?events.length:nextIdx).some(e=>e[4]==='unsure');
        return events[firstIdx][1]==='c'&&!unsureOnFirst;
      }
      if(!q.accepted.includes(a.selected))return false;
      if(r?.at>=changed&&(r.unsure||r.active||r.step>0)){
        if(!r?.unsure&&Number.isFinite(a.at)&&r?.at>a.at+60000&&events.length>0&&events.every(e=>e[2]===0&&e[0]*60000>=a.at))return true;
        return false;
      }
      return true;
    };
    const live=new Set(questions.map(q=>q.id));
    // The one count every screen shows (Home, Chapters, Progress, Weak spots, exam tracks): total is every question in
    // the list; answered and right first time count every recorded answer (HazzardMCQ.answered), one from before a rewording included.
    const measure=list=>{
      const done=list.filter(q=>live.has(q.id)&&answered(q)),missed=ready?done.filter(q=>!clean(q)):[],n=done.length,c=ready?n-missed.length:0;
      return {total:list.length,answered:n,clean:c,rate:n?c/n:null,missedIds:missed.map(q=>q.id)};
    };
    const missedFirst=q=>{
      if(!answered(q))return false;
      const cutoff=changedAt(q)||0;
      const first=s.log.value?.[q.id]?.find(event=>event[4]==='answer'&&event[2]===1&&!event[5]&&(event[0]+1)*60000>cutoff);
      if(first)return first[1]==='w';
      return !rightNow(q,standing(q));
    };
    return {s,all,questions,live,changes,ready,eligible,answered,standing,rightNow,clean,measure,missedFirst};
  }
  // First-try accuracy is shown from ten answers on every screen.
  const MIN_FIRST_TRY=10;
  function firstTry(r){
    const answered=r?.answered||0;
    if(!answered)return {enough:false,percent:null,label:'No answers'};
    if(answered<MIN_FIRST_TRY)return {enough:false,percent:null,label:answered+(answered===1?' answer':' answers')};
    const percent=Math.round(100*r.clean/answered);
    return {enough:true,percent,label:percent+'% right first time'};
  }
  const number=value=>value.toLocaleString('en-GB');
  const ratio=(value,total)=>number(value)+' / '+number(total);
  const count=(r,total=r.total)=>{const f=firstTry(r);return 'answered '+ratio(r.answered,total)+(f.enough?', first-try accuracy '+f.percent+'%':r.answered?', too few answers':'');};
  const section=(id,title,html)=>'<section class="stats-section" id="stats-'+id+'"><h2>'+title+'</h2>'+html+'</section>';
  const date=at=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',dateStyle:'short',timeStyle:'short',hour12:false}).format(at).replaceAll('/','.');
  const disclosure=(id,title,html)=>'<details class="stats-section stats-disclosure" id="stats-'+id+'"><summary>'+title+'</summary>'+html+'</details>';
  const BANDS={amber:60,green:80};
  const pill=(r,answers=false)=>{const f=firstTry(r),n=f.percent;if(!f.enough)return '<span class="stats-pill stats-too-few">'+f.label+'</span>';return '<span class="stats-pill '+(n<BANDS.amber?'stats-red':n<BANDS.green?'stats-amber':'stats-green')+'">'+f.label+(answers?' \u00b7 '+number(r.answered)+' answers':'')+'</span>';};
  function donut(value,total,label,legend,small=false,legendHTML=null){
    const percent=total?Math.round(100*value/total):0;
    return '<figure class="stats-donut'+(small?' stats-donut-small':'')+'"><svg viewBox="0 0 100 100" role="img" aria-label="'+esc(label+': '+number(value)+' of '+number(total)+'; '+(legend||number(total-value)+' not yet answered'))+'"><circle class="stats-ring" cx="50" cy="50" r="40"/><circle class="stats-arc" cx="50" cy="50" r="40" pathLength="100" stroke-dasharray="'+percent+' 100" transform="rotate(-90 50 50)"/><text x="50" y="51" text-anchor="middle" dominant-baseline="middle">'+(total?(value>0&&percent===0?'&lt;1%':percent+'%'):'\u2014')+'</text></svg>'+(small?'':'<figcaption><strong>'+esc(label)+'</strong><span>'+(legendHTML||esc(legend))+'</span></figcaption>')+'</figure>';
  }
  function officialCoverage(m){
    const available=officialAvailable(m),current=available.filter(q=>m.live.has(q.id));
    // A correction invalidates the old attempt, not the question's place in the exam.
    const subspecialty=m.measure(available.filter(q=>!q.t.endsWith('-Basic'))),basic=m.measure(available.filter(q=>q.t.endsWith('-Basic')));
    return {available,current,subspecialty,basic,answered:subspecialty.answered+basic.answered,total:available.length};
  }
  function groupFigures(host){
    const walker=HazzardChapterContent.proseWalker(host),nodes=[];
    for(let node;node=walker.nextNode();)if(/\d+\s*\/\s*\d+/.test(node.data)&&!node.parentElement.closest('.stats-figure'))nodes.push(node);
    for(const node of nodes){
      const parts=node.data.split(/(\d+\s*\/\s*\d+)/g),fragment=document.createDocumentFragment();
      for(const [i,part] of parts.entries()){
        if(i%2){const span=document.createElement('span');span.className='stats-figure';span.textContent=part;fragment.append(span);}
        else fragment.append(part);
      }
      node.replaceWith(fragment);
    }
  }
  // The progress lines of Home and Progress, one count (measure): past-exam and practice questions answered at least once,
  // and today's answers split into new and reviews.
  function progressCounts(m){
    const coverage=officialCoverage(m),practice=m.measure(m.all.filter(q=>q.kind==='practice'&&!M().excluded(q.id)&&m.eligible(q)));
    let today=null;try{today=M().answeredToday();}catch{}
    return {coverage,past:m.measure(coverage.available),practice,today};
  }
  function overview(m){
    if(!m.ready)return '<p>Saved progress is unavailable.</p>';
    const {coverage,past,practice,today}=progressCounts(m);
    return '<p>Past-exam questions · '+ratio(past.answered,past.total)+' answered</p><p class="meta">Subspecialty '+
      ratio(coverage.subspecialty.answered,coverage.subspecialty.total)+' · Basic track '+ratio(coverage.basic.answered,coverage.basic.total)+
      '</p><p>Practice questions · '+ratio(practice.answered,practice.total)+' answered</p>'+
      (today?'<p>Today · '+number(today.answered)+' answered: '+number(today.new)+' new, '+number(today.reviews)+(today.reviews===1?' review':' reviews')+'</p>':'');
  }
  // Expected exam questions lost: exam weight times the chance of missing, starting
  // from a 65% prior so untried high-yield topics rank beside missed ones.
  // The topic total counts every eligible official question, so answering one never changes it.
  function rowMeasure(m,fixed,r){const row={...r,list:fixed.filter(q=>m.live.has(q.id)),...m.measure(fixed),ids:fixed.map(q=>q.id)};row.frequency=row.total/8;row.risk=row.frequency*(1-(row.clean+1.95)/(row.answered+3));return row;}
  // The book chapter a topic is named after (Delirium, Dementia, Falls, …), from the chapter titles.
  function topicChapters(data){
    if(!data.topicChapters){
      const norm=value=>String(value).toLowerCase().replace(/[^a-z]/g,''),byTitle=new Map((data.toc?.chapters||[]).map(c=>[norm(c.title),String(c.chapter)]));
      data.topicChapters=new Map(Object.entries(data.topics).map(([id,name])=>[id,byTitle.get(norm(M().topicName(name)))]).filter(([,chapter])=>chapter));
    }
    return data.topicChapters;
  }
  // Topic rows: a topic named after a book chapter, Israeli law and Required articles count exactly as their Chapters
  // row (the questions the chapter cites); a topic with no chapter of that name counts its topic tag.
  function topicRows(data,m,pool=rankingPool(m)){
    const rows=[],chapters=topicChapters(data);
    const inBook=chapter=>chapterQuestions(pool,chapter,data.evidence,m,data.lawIds,data.articleIds);
    for(const[id,name]of Object.entries(data.topics)){
      const chapter=chapters.get(id);
      rows.push(rowMeasure(m,chapter?inBook(chapter):pool.filter(q=>M().membership(q).map(String).includes(id)),{id,name:M().topicName(name),chapter:chapter||null}));
    }
    for(const[id,name]of [['law','Israeli law'],['articles','Required articles']])rows.push(rowMeasure(m,inBook(id),{id,name,collection:true,chapter:id}));
    return rows.sort((a,b)=>b.risk-a.risk||a.name.localeCompare(b.name));
  }
  const MIN_TOPIC_MISSES=3;
  // Today's weak draw and the weak-topic mix (Eias): a Weak spots topic (ten answers) with at least 3 first-try misses still open.
  const isWeak=row=>row.answered>=MIN_FIRST_TRY&&row.missed.length>=MIN_TOPIC_MISSES;
  // Topic rows with their first-try misses still open: a miss closes when a later attempt is answered right, read from
  // the answer record (which backups carry). Clears an older Weak spots set kept only on this device still count.
  function missedTopicRows(data,m){
    if(!m.ready)throw Error('Topic results unavailable.');
    const cleared=new Map();
    for(const session of Object.values(window.HazzardMistakeCards?.savedPractice()||{})){
      for(const [id,at] of Object.entries(session.cleared||{})){
        const key=M().currentId(id);
        cleared.set(key,Math.max(cleared.get(key)||0,at));
      }
    }
    const answeredRight=q=>{const a=m.standing(q);return !!a?.checked&&m.rightNow(q,a);};
    const stillMissed=q=>m.missedFirst(q)&&!answeredRight(q)&&!(cleared.get(q.id)>=Math.max(m.changes.get(q.id)||0,m.s.answers.value[q.id]?.at||0));
    // A saved question is a weak signal for its topic with the weight of an open miss, whatever screen saved it and
    // whichever pool it is in: missed = open misses + saved questions (counted once); misses and saved keep the parts.
    const saved=M().savedQuestions(m.all);
    return topicRows(data,m).map(row=>{
      const misses=row.list.filter(stillMissed).map(q=>q.id),open=new Set(misses);
      const member=row.chapter?inChapter(row.chapter,data.evidence,data.lawIds,data.articleIds):q=>M().membership(q).map(String).includes(row.id);
      const savedIds=saved.filter(q=>!open.has(q.id)&&member(q)).map(q=>q.id);
      return {...row,misses,saved:savedIds,missed:[...misses,...savedIds]};
    });
  }
  // A topic's Summary: the chapter Summary its row counts (none for a topic with no chapter of that name).
  const summaryURL=row=>/^\d+$/.test(row.chapter||'')||row.chapter==='law'?'?chapter='+row.chapter+'s':row.chapter==='articles'?'?chapter=articles':'';
  // The one topic ranking (Progress and Weak spots). Weakest first: topics with a first-try percentage (ten answers), lowest
  // percentage first, then topics with fewer answers, then unanswered ones; Most asked and Fewest asked order by the total.
  const TOPIC_SORTS=[['weakest','Weakest first'],['most','Most asked'],['fewest','Fewest asked']];
  const weakestFirst=(a,b)=>{
    const qualifiesA=a.answered>=MIN_FIRST_TRY,qualifiesB=b.answered>=MIN_FIRST_TRY;
    return Number(qualifiesB)-Number(qualifiesA)||Number(Boolean(b.answered))-Number(Boolean(a.answered))||
      (qualifiesA&&qualifiesB?a.rate-b.rate:0)||a.name.localeCompare(b.name);
  };
  const rankTopics=(rows,sort='weakest')=>rows.sort(sort==='most'?(a,b)=>b.total-a.total||weakestFirst(a,b):sort==='fewest'?(a,b)=>a.total-b.total||weakestFirst(a,b):weakestFirst);
  // Weak spots: the topics Weakest first ranks by a first-try percentage, in that order.
  const weakSpotRows=(data,m)=>rankTopics(missedTopicRows(data,m).filter(row=>row.answered>=MIN_FIRST_TRY));
  async function weakSpots(){const data=await files(),m=model(data);return {rows:weakSpotRows(data,m),topics:missedTopicRows(data,m),all:m.all,choice:poolChoice()};}
  // Today's draw: every weak topic, weakest first (weakRank: a question's place is its weakest topic's), and each
  // chapter's share of past exam questions (the yield weight).
  function todayDrawTopics(data){
    const m=model(data);
    const weak=rankedWeak(data,m),weakRank=new Map();
    weak.forEach((row,rank)=>{for(const q of row.list)if(!weakRank.has(q.id))weakRank.set(q.id,rank);});
    return {weakIds:new Set(weakRank.keys()),weakRank,weakTopics:weak.map(row=>row.id),shares:data.examShares||{}};
  }
  const rankedWeak=(data,m)=>m.ready?weakSpotRows(data,m).filter(isWeak):[];
  // One rule across Chapters' Most marks lost and Cram: off-syllabus chapters last; chapters with enough answers
  // first by expected exam share lost (65% Bayesian prior); the others follow strictly
  // by their share of past exam questions (2023-26 cited pages, 2020-22 chapter label), highest first.
  function rankChapters(rows,examShares,examShareOrder){
    const shares=examShares&&typeof examShares==='object'?examShares:{};
    const orderMap=new Map(Array.isArray(examShareOrder)?examShareOrder.map((id,i)=>[String(id),i]):[]);
    const offSyllabus=id=>Number(!!window.HazzardElectiveChapters?.has(String(id)));
    return rows.map((r,idx)=>{
      const key=String(r.id);
      const share=Number.isFinite(shares[key])?shares[key]:0;
      const shareIdx=orderMap.has(key)?orderMap.get(key):9999+idx;
      const answered=Number(r.answered)||0,clean=Number(r.clean)||0;
      const scored=answered>=MIN_FIRST_TRY;
      const missRate=answered?(answered-clean)/answered:0;
      const risk=scored?share*(1-(clean+1.95)/(answered+3)):share;
      return {...r,share,shareIdx,scored,missRate,risk};
    }).sort((a,b)=>
      offSyllabus(a.id)-offSyllabus(b.id)
      ||Number(b.scored)-Number(a.scored)
      ||(a.scored?(b.risk-a.risk||b.missRate-a.missRate):0)
      ||b.share-a.share
      ||a.shareIdx-b.shareIdx
      ||String(a.id).localeCompare(String(b.id),'en',{numeric:true})
    );
  }
  // Last-week cram: the same rank per chapter and for the Israeli law block (its Weakest topics collection).
  // Read fresh each call.
  async function cramOrder(ids){
    const [{stats,evidence,law,articles,examShares,examShareOrder}]=await Promise.all([HazzardStudyHome.libraryStats(),M().loadAliases()]),m=model(stats);
    if(!m.ready)throw Error('The answer record is unavailable.');
    const official=rankingPool(m);
    const rows=ids.map((id,order)=>{const members=new Set((id==='law'?law||[]:id==='articles'?articles||[]:HazzardEvidence.studyIds(evidence,id)).map(M().currentId));return rowMeasure(m,official.filter(q=>members.has(q.id)),{id,order});});
    return rankChapters(rows,examShares,examShareOrder?.length?examShareOrder:ids);
  }
  const topicSort=()=>{const saved=HazzardScreenResume.get('progress-topics')?.sort;return TOPIC_SORTS.some(([key])=>key===saved)?saved:'weakest';};
  // The one topic row (Progress and Weak spots): answered / total and its bar; the first-try percentage from ten answers
  // (MIN_FIRST_TRY), a plain note until then; note adds a secondary label.
  function topicRow(r,href,note=''){
    const rate=firstTry(r);
    return '<a class="topic-performance-row'+(r.answered?'':' topic-unanswered')+'" href="'+esc(href)+'"><span dir="auto">'+esc(r.name)+'</span><small>'+ratio(r.answered,r.total)+' answered · '+(rate.enough?rate.label:'right-first-time shown from '+MIN_FIRST_TRY+' answers')+(note?' · '+esc(note):'')+'</small>'+
      '<progress value="'+r.answered+'" max="'+r.total+'" aria-label="Answered"></progress></a>';
  }
  const poolTitle=choice=>choice.kind==='practice'?'Practice questions by topic':choice.kind==='all'?'Questions by topic':choice.track==='Basic'?'Basic track exams by topic':'Past exams by topic';
  function weakTopics(data,m){
    if(!m.ready)return '<p>Topic results unavailable.</p>';
    // A topic with no question in the pool has nothing to count here.
    const sort=topicSort(),performance=rankTopics(topicRows(data,m).filter(r=>r.total>0),sort);
    const row=r=>topicRow(r,M().setURL(r.ids,r.name));
    // The mix link shows when the mix has topics to draw (the same weak rule as the mix and Today's weak draw).
    const hasWeakTopics=rankedWeak(data,m).length>0;
    const first=(sort==='weakest'?performance.filter(r=>r.answered>0):performance).slice(0,10);
    const remaining=performance.filter(r=>!first.includes(r));
    const order='<div class="choice-chips stats-topic-sort" role="group" aria-label="Topic order">'+TOPIC_SORTS.map(([key,label])=>'<button type="button" data-topic-sort="'+key+'" aria-pressed="'+(key===sort)+'">'+label+'</button>').join('')+'</div>';
    return '<details class="stats-more practice-card" id="stats-weak"'+(first.length?' open':'')+'><summary>'+poolTitle(poolChoice())+'</summary><div data-topic-pool></div>'+order+
      first.map(row).join('')+'<details class="stats-more"><summary>Show all topics</summary>'+
      (hasWeakTopics?'<a class="quiet" href="#" data-weak-drill>Practice a mix of weak topics</a>':'')+remaining.map(row).join('')+'</details></details>';
  }
  // Home and Progress use the same past-exam pool.
  async function headline(){
    const data=await files(),m=model(data);if(!m.ready)return null;
    const r=m.measure(officialAvailable(m)),top=weakSpotRows(data,m)[0]||null;
    // tone: the colour band the Progress pills use (red below 60%, amber below 80%, else green).
    const tone=f=>f.enough?(f.percent<BANDS.amber?'red':f.percent<BANDS.green?'amber':'green'):'';
    const acc=firstTry(r),weak=top?firstTry(top):null;
    return {accuracy:{...acc,tone:tone(acc),answered:r.answered,clean:r.clean,missed:r.answered-r.clean},
      weakest:top?{id:top.id,name:top.name,answered:top.answered,...weak,tone:tone(weak)}:null};
  }
  // A practice set of 20 official subspecialty questions from the three top-ranked weak topics (the picker draws them, HazzardMCQ.pick 'set').
  async function weakDrillURL(){
    const data=await files(),m=model(data);if(!m.ready)throw Error('The question record is unavailable.');
    const top=rankedWeak(data,m).slice(0,3);
    const ids=[...new Set(top.flatMap(r=>r.list.filter(q=>q.kind==='past'&&q.t.endsWith('-Subspec')&&!M().excluded(q.id)).map(q=>q.id)))];
    if(!ids.length)throw Error('No official questions are left in your weakest topics.');
    return M().setURL(ids)+'&setSize=20&weakDrill=1&weakTopics='+encodeURIComponent(top.map(r=>r.name).join(' · '));
  }
  // Capture phase: the router must not first follow the Practice link's own href.
  addEventListener('click',event=>{
    const link=event.target.closest?.('[data-weak-drill]');if(!link)return;
    event.preventDefault();if(link.getAttribute('aria-busy')==='true')return;link.setAttribute('aria-busy','true');
    weakDrillURL().then(url=>{link.removeAttribute('aria-busy');HazzardRouter.go(url);}).catch(error=>{
      link.removeAttribute('aria-busy');let note=link.parentElement.querySelector('.stats-drill-status');
      if(!note){note=document.createElement('span');note.className='meta stats-drill-status';note.setAttribute('role','status');link.after(note);}
      note.textContent=' '+error.message;
    });
  },true);
  function sittingRows(m){return [...new Set(m.all.filter(q=>q.kind==='past').map(q=>q.t))].sort().reverse().map(t=>{const list=m.questions.filter(q=>q.kind==='past'&&q.t===t),r=m.measure(list),ordered=list.slice().sort((a,b)=>a.examNumber-b.examNumber),first=ordered.find(q=>!m.answered(q))||ordered[0];return {t,...r,size:m.all.filter(q=>q.kind==='past'&&q.t===t).length,first};});}
  const sittingLink=r=>'?chapter=bank&amp;sitting='+encodeURIComponent(r.t)+'&amp;q='+encodeURIComponent(r.first.id);
  function sittings(m){
    if(!m.ready)return '<p>unavailable</p>';
    return sittingRows(m).filter(r=>r.answered>0).map(r=>{
      const content=donut(r.answered,r.size,HazzardEvidence.sittingLabel(r.t)+' answered','',true)+'<div><h3>'+esc(HazzardEvidence.sittingLabel(r.t))+'</h3><p class="meta">'+r.answered+' / '+r.size+'</p>'+pill(r)+'</div>';
      const line=r.first?'<a class="stats-sitting" href="'+sittingLink(r)+'">'+content+'</a>':'<div class="stats-sitting">'+content+'</div>';
      return '<article data-stats-sitting="'+r.t+'">'+line+'</article>';
    }).join('');
  }
  function simulations(m){const rows=[],s=m.s;let warning='';if(s.simulation.ok)for(const r of Object.values(s.simulation.value.history))rows.push({at:r.at,label:'Past exam · '+HazzardEvidence.sittingLabel(r.sitting),correct:r.correct,total:r.total});else warning+='<p>Simulations unavailable</p>';
    if(!s.paper.ok)warning+='<p>Practice exam unavailable</p>';else if(s.paper.value?.paper?.finished){const p=s.paper.value.paper,byId=new Map(m.all.map(q=>[q.id,q])),list=p.ids.map(id=>({q:byId.get(M().currentId(id)),a:p.answers[id]}));rows.push({at:p.at||s.paper.value.at,label:'Practice exam \u00b7 last saved',correct:list.filter(({q,a})=>{if(!q)return false;const prior=HazzardChanged.priorAnswer(q,a);return prior?.checked&&q.accepted.includes(prior.selected);}).length,total:p.ids.length});}
    return warning+(rows.length?rows.sort((a,b)=>b.at-a.at).map(r=>'<p>'+esc(r.label)+' \u00b7 '+date(r.at)+'<br><strong>'+r.correct+' / '+r.total+'</strong> \u00b7 includes questions seen before</p>').join(''):'');
  }
  const day=at=>new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit'}).format(at);
  function week(at){const d=day(at),n=Date.parse(d+'T12:00:00Z');return new Date(n-new Date(n).getUTCDay()*86400000).toISOString().slice(0,10);}
  function captureState(){
    const host=document.getElementById('statsViewport');
    if(!host||host.hidden)return null;
    return HazzardScreenResume.captureSurface(host);
  }
  function restoreState(snap){
    const host=document.getElementById('statsViewport');
    if(!host||!snap)return;
    HazzardScreenResume.restoreSurface(host,snap);
    requestAnimationFrame(()=>{if(host.isConnected)HazzardScreenResume.restoreSurface(host,snap);});
  }
  async function open(viewport,snap=null){const ticket=++openTicket;active=true;let host=document.getElementById('statsViewport');if(!host){host=document.createElement('section');host.id='statsViewport';host.setAttribute('aria-label','Progress');viewport.append(host);}host.hidden=false;const recovery=()=>window.HazzardStorage?HazzardStorage.recoveryHTML(null):'';host.innerHTML='<div class="mcq-page"><h1 class="stats-screen-title">Progress</h1>'+recovery()+'<p>Loading\u2026</p></div>';
     try{const [data]=await Promise.all([files(),HazzardLoadScript('js/practice-directory.js')]);if(ticket!==openTicket||!host.isConnected)return;const m=model(data);
       if(location.hash==='#weak-spots'){
         host.innerHTML='<div class="mcq-page stats-page"><section id="weak-spots"></section></div>';
          await HazzardLoadScript('js/mistake-cards.js');
          if(ticket===openTicket&&host.isConnected)await HazzardMistakeCards.renderList(host.querySelector('#weak-spots'));
         if(snap)restoreState(snap);
         return;
       }
        host.innerHTML='<div class="mcq-page stats-page"><h1 class="stats-screen-title">Progress</h1>'+recovery()+section('overview','Questions answered',overview(m))+weakTopics(data,m)+'</div>';
      // The topic section redraws in place when its order or its question pool changes.
      const topics=focus=>{
        const old=host.querySelector('#stats-weak'),all=old.querySelector('.stats-more')?.open,next=document.createElement('template');
        if(focus){next.innerHTML=weakTopics(data,m);const section=next.content.firstElementChild;section.open=true;
          if(all)section.querySelector('.stats-more').open=true;old.replaceWith(section);}
        const section=host.querySelector('#stats-weak');
        section.querySelector('[data-topic-pool]').replaceWith(poolControl(m.all,()=>topics('[data-topic-pool] button[aria-pressed=true]')));
        groupFigures(section);
        if(focus)section.querySelector(focus)?.focus({preventScroll:true});
      };
      topics(null);groupFigures(host.querySelector('#stats-overview'));
      host.onclick=event=>{
        const choice=event.target.closest('[data-topic-sort]');if(!choice)return;
        HazzardScreenResume.set('progress-topics',{sort:choice.dataset.topicSort});
        topics('[data-topic-sort="'+choice.dataset.topicSort+'"]');
      };
      if(snap)restoreState(snap);dispatchEvent(new Event('hazzard-saved-change'));}catch{if(ticket===openTicket&&host.isConnected)host.innerHTML='<div class="mcq-page"><h1 class="stats-screen-title">Progress</h1>'+recovery()+'<p>Progress could not be loaded.</p></div>';}
  }
  async function chapter(chapter,evidence){try{const lib=window.HazzardHomeSummary?await HazzardStudyHome.libraryStats():await files().then(stats=>({stats,law:stats.collections?.israeliLawEthics?.ids||null,articles:stats.collections?.suppliedArticles?.ids||null})),m=model(lib.stats);if(!m.ready)return 'record unavailable';const r=chapterMeasure(chapter,evidence,m,lib.law,lib.articles);return count(r,r.total);}catch{return 'record unavailable';}}
  // An answer saved in another window (the installed app and a browser tab share storage): count again, as the sets do.
  addEventListener('storage',event=>{
    const host=document.getElementById('statsViewport');
    if(!active||!host?.isConnected||host.hidden||![M().KEY,M().LOG_KEY,HazzardReview.KEY,null].includes(event.key))return;
    open(host.parentElement,captureState());
  });
  addEventListener('hazzard-saved-change',()=>{const host=document.getElementById('statsViewport');if(!active||!host)return;try{const saved=M().readSaved();for(const b of host.querySelectorAll('[data-revision="topics"]')){const on=!!saved.topics[b.dataset.revisionIds]?.saved;b.textContent=on?'\u2605':'\u2606';b.setAttribute('aria-label',on?'Topic saved':'Save topic');b.title=on?'Topic saved':'Save topic';b.setAttribute('aria-pressed',String(on));}}catch{}});
  return {get active(){return active;},open,close,captureState,restoreState,chapter,firstTry,MIN_FIRST_TRY,MIN_TOPIC_MISSES,isWeak,chapterMeasure,files,snapshot,model,officialCoverage,progressCounts,week,weakDrillURL,weakSpots,topicRow,summaryURL,poolChoice,poolControl,poolNoun,todayDrawTopics,rankChapters,cramOrder,headline};
})();
