/* Shared display groups; stored topic identifiers are unchanged. */
window.HazzardTopicCategories = Object.freeze([{"id":"cognition","name":"Cognition and neurology","topics":["5","6","7","13","20","31","37","40","49","56","70"]},{"id":"cardiorespiratory","name":"Cardiovascular and respiratory","topics":["17","18","19","21","41","46","52"]},{"id":"metabolic","name":"Endocrine and metabolic","topics":["9","22","23","24","43","50","69"]},{"id":"mobility","name":"Musculoskeletal, falls and rehabilitation","topics":["4","15","16","36","47","48","54","55"]},{"id":"infection","name":"Infection","topics":["27","51"]},{"id":"law","name":"Israeli law, ethics and health system","topics":["1","29","30","32","33","34","law"]},{"id":"geriatric","name":"Geriatric syndromes and care settings","topics":["0","2","3","8","10","11","12","14","28","35","38","39","42","44","45"]},{"id":"hemonc","name":"Hematology and oncology","topics":["25","26","53"]},{"id":"sources","name":"Sources","topics":["articles"]}]);
/* Progress reads validated raw values only. It never recovers or seeds stores. */
window.HazzardStats=(()=>{
  const M=()=>HazzardMCQ;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let active=false,openTicket=0,filesPromise,visit;
  function close(){active=false;openTicket++;visit?.abort();}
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
    return q=>ids.has(q.id)||(chKey!=='law'&&chKey!=='articles'&&String(M().studyChapter(q))===chKey);
  }
  function chapterQuestions(pool,chKey,evidence,m,lawIds,articleIds){
    const member=inChapter(chKey,evidence,lawIds,articleIds);
    return pool.filter(member);
  }
  // Every official question that can be practised: the past-exam pool of the exam-track lines in Progress.
  const officialAvailable=m=>m.all.filter(q=>q.kind==='past'&&!M().excluded(q.id)&&m.eligible(q));
  // The one pool every topic and chapter count and ranking uses (Chapters, a chapter's exam line, Weak spots,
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
    // Wording gates which choice may be shown, not the outcome logged on the first try.
    // A revision timestamp matters only for a legacy record without a first grade.
    const changedAt=q=>{
      const at=changes.get(q.id),a=s.answers.value?.[q.id];
      return q.content_changed&&!HazzardChanged.wordingOnly(q.id,at)&&!(a?.checked===true&&a.at<at)?at:undefined;
    };
    const standing=q=>M().standing(q,s.answers.value?.[q.id],s.log.ok?s.log.value?.[q.id]||[]:[]);
    const rightNow=(q,a)=>a?.right??q.accepted.includes(a?.selected);
    const questions=all.filter(eligible);
    const answered=q=>M().answered(q,s.answers.value?.[q.id]);
    const clean=q=>{
      const a=standing(q),r=s.review.value[q.id],changed=changedAt(q);
      if(!a?.checked)return false;
      const rawEvents=s.log.ok?s.log.value?.[q.id]||[]:[];
      const first=M().firstAttempt(rawEvents);
      if(first){
        const index=rawEvents.indexOf(first);
        const next=rawEvents.findIndex((e,i)=>i>index&&e[4]==='answer'&&!e[5]);
        const unsure=rawEvents.some((e,i)=>!e[5]&&e[4]==='unsure'&&(next<0||i<next));
        return first[1]==='c'&&!unsure;
      }
      if(!rightNow(q,a))return false;
      if(!r?.unsure&&!r?.active&&!(r?.step>0)||changed&&!(r?.at>=changed))return true;
      const events=rawEvents.filter(e=>!e[5]&&(!changed||(e[0]+1)*60000>changed));
      return !!(!r?.unsure&&Number.isFinite(a.at)&&r?.at>a.at+60000&&events.length&&
        events.every(e=>e[2]===0&&e[0]*60000>=a.at));
    };
    const live=new Set(questions.map(q=>q.id));
    // The shared count for Chapters, Progress, Weak spots and exam tracks: total is every question in
    // the list; answered and right first time count every recorded answer (HazzardMCQ.answered), one from before a rewording included.
    const measure=list=>{
      const {total,done,right,misses}=M().measure(list,q=>live.has(q.id)?s.answers.value?.[q.id]:null,
        {firstRight:ready?clean:()=>null});
      return {total,answered:done,clean:right,rate:done?right/done:null,missedIds:misses.map(q=>q.id)};
    };
    const missedFirst=q=>{
      if(!answered(q))return false;
      const first=M().firstAttempt(s.log.value?.[q.id]);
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
  // Count past-exam and practice questions answered at least once,
  // and today's answers split into new and reviews.
  function progressCounts(m){
    const coverage=officialCoverage(m),pool=m.all.filter(q=>q.kind==='practice'&&!M().excluded(q.id)&&m.eligible(q));
    let today=null;try{today=M().answeredToday();}catch{}
    return {coverage,past:m.measure(coverage.available),practice:m.measure(pool),today};
  }
  function overview(host,m){
    if(!m.ready){host.textContent='Saved progress is unavailable.';return;}
    host.append(document.getElementById('progressDetails').content.cloneNode(true));
    const {subspecialty,basic}=HazzardStudyHome.showProgress(host,m);
    const detail=document.createElement('small');
    detail.className='meta';
    detail.textContent='Subspecialty '+ratio(subspecialty.answered,subspecialty.total)+' · Basic track '+ratio(basic.answered,basic.total);
    host.querySelector('#progressCard').after(detail);
    groupFigures(host);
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
    // All rows are subsequences of the same pool in the same order. Equal
    // totals alone say nothing about membership. Keep both names for a shared set.
    const distinct=new Map();
    for(const row of rows){
      if(!row.total)continue;
      const key=row.ids.join(','),same=distinct.get(key);
      if(same)same.name+=' / '+row.name;
      else distinct.set(key,row);
    }
    return [...distinct.values()].sort(weakestFirst);
  }
  const MIN_TOPIC_MISSES=3;
  // Today's automatic draw requires ten answers and three open first-try misses.
  const isWeak=row=>row.answered>=MIN_FIRST_TRY&&row.misses.length>=MIN_TOPIC_MISSES;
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
    return topicRows(data,m).map(row=>({...row,misses:row.list.filter(stillMissed).map(q=>q.id)}));
  }
  // A topic's Summary: the chapter Summary its row counts (none for a topic with no chapter of that name).
  const summaryURL=row=>/^\d+$/.test(row.chapter||'')||row.chapter==='law'?'?chapter='+row.chapter+'s&focus=full':row.chapter==='articles'?'?chapter=articles':'';
  // The expanded list alone can change sort. Automatic draws always use risk.
  const weakestFirst=(a,b)=>b.risk-a.risk||a.name.localeCompare(b.name);
  const TOPIC_SORTS=[['weakest','Weakest first'],['most','Most asked'],['fewest','Fewest asked']];
  const frequencyTie=(a,b)=>{
    const qualifiesA=a.answered>=MIN_FIRST_TRY,qualifiesB=b.answered>=MIN_FIRST_TRY;
    return Number(qualifiesB)-Number(qualifiesA)||Number(Boolean(b.answered))-Number(Boolean(a.answered))||
      (qualifiesA&&qualifiesB?a.rate-b.rate:0)||a.name.localeCompare(b.name);
  };
  const rankTopics=(rows,sort='weakest')=>rows.sort(sort==='most'?(a,b)=>b.total-a.total||frequencyTie(a,b):sort==='fewest'?(a,b)=>a.total-b.total||frequencyTie(a,b):weakestFirst);
  async function weakSpots(){
    const data=await files(),m=model(data),topics=missedTopicRows(data,m);
    return {rows:topics.filter(row=>row.misses.length).slice(0,5),topics,all:m.all,choice:poolChoice()};
  }
  // Today's draw: every weak topic, weakest first (weakRank: a question's place is its weakest topic's), and each
  // chapter's share of past exam questions (the yield weight).
  function todayDrawTopics(data){
    const m=model(data);
    const weak=rankedWeak(data,m),weakRank=new Map();
    weak.forEach((row,rank)=>{for(const q of row.list)if(!weakRank.has(q.id))weakRank.set(q.id,rank);});
    return {weakIds:new Set(weakRank.keys()),weakRank,weakTopics:weak.map(row=>row.id),shares:data.examShares||{}};
  }
  const rankedWeak=(data,m)=>m.ready?missedTopicRows(data,m).filter(isWeak)
    .map(row=>({...row,list:row.list.filter(M().inSyllabusMix)})).filter(row=>row.list.length):[];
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
  function topicRow(r,href){
    const rate=firstTry(r),note=[ratio(r.answered,r.total),rate.enough?rate.label:'',r.misses.length+' to redo'].filter(Boolean).join(' · ');
    return '<a class="topic-performance-row" href="'+esc(href)+'"><span dir="auto">'+esc(r.name)+'</span><small>'+esc(note)+'</small></a>';
  }
  function topicOrder(draw){
    const host=document.createElement('div');
    host.className='choice-chips stats-topic-sort';host.setAttribute('role','group');host.setAttribute('aria-label','Topic order');
    const paint=()=>{for(const b of host.children)b.setAttribute('aria-pressed',String(b.dataset.topicSort===topicSort()));};
    for(const [key,label] of TOPIC_SORTS){
      const button=document.createElement('button');button.type='button';button.dataset.topicSort=key;button.textContent=label;
      button.onclick=()=>{HazzardScreenResume.set('progress-topics',{sort:key});paint();draw();};
      host.append(button);
    }
    paint();return host;
  }
  const allTopics=topics=>rankTopics([...topics],topicSort());
  const mixRows=rows=>{
    const ids=new Set(rows.flatMap(row=>row.misses));
    return [...new Map(rows.flatMap(row=>row.list).filter(q=>ids.has(q.id)&&M().inSyllabusMix(q)).map(q=>[q.id,q])).values()];
  };
  async function weakDrillURL(){
    const {rows}=await weakSpots();
    const {ids}=M().pick('set',{rows:mixRows(rows),retry:true,weakDrill:true,size:20});
    if(!ids.length)throw Error('No misses left in these topics.');
    return M().sessionURL(ids)+'&retry=1&weakDrill=1';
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
  async function open(viewport,snap=null){
    visit?.abort();
    visit=new AbortController();
    const {signal}=visit,ticket=++openTicket;
    active=true;
    let host=document.getElementById('statsViewport');
    if(!host){
      host=document.createElement('div');host.id='statsViewport';viewport.append(host);
    }
    host.hidden=false;
    // An in-place change between lists must not anchor the incoming list to
    // the outgoing progress card. Back restores its own snapshot below.
    if(!snap)host.scrollTop=0;
    const recovery=()=>window.HazzardStorage?HazzardStorage.recoveryHTML(null):'';
    host.innerHTML='<div class="mcq-page">'+recovery()+'<p>Loading…</p></div>';
    try{
      const [data]=await Promise.all([files(),HazzardLoadScript('js/practice-directory.js'),HazzardLoadScript('js/mistake-cards.js')]);
      if(signal.aborted||!host.isConnected)return;
      const m=model(data);
      host.replaceChildren();
      const page=M().createViewport(host,'Questions & progress');
      page.className='mcq-page stats-page';
      page.innerHTML=recovery()+
        '<details name="question-section" class="practice-card" id="weak-spots"><summary>Weak spots</summary><div data-topic-list></div></details>'+
        '<details name="question-section" class="practice-card" id="saved"><summary>Saved questions</summary><div data-collection></div></details>'+
        '<details name="question-section" class="practice-card" id="questions"><summary>All questions</summary><div data-bank></div></details>'+
        '<div class="question-tests"><a class="test-config-link" data-timed-test href="?chapter=mock&amp;n=20">'+HazzardIcon('clock')+'Create a test</a>'+
        '<a class="test-config-link" href="?chapter=mock&amp;simulation=1">'+HazzardIcon('calendar')+'Full past papers</a></div>'+
        '<section id="stats-overview"></section>';
      overview(host.querySelector('#stats-overview'),m);
      await HazzardPracticeDirectory.studySections(host,m,signal,snap);
      if(ticket!==openTicket||!host.isConnected)return;
      if(snap)restoreState(snap);
    }catch{
      if(!signal.aborted&&host.isConnected)host.innerHTML='<div class="mcq-page">'+recovery()+'<p role="alert">Questions and progress could not be loaded.</p></div>';
    }
  }
  async function chapter(chapter,evidence){try{const lib=window.HazzardHomeSummary?await HazzardStudyHome.libraryStats():await files().then(stats=>({stats,law:stats.collections?.israeliLawEthics?.ids||null,articles:stats.collections?.suppliedArticles?.ids||null})),m=model(lib.stats);if(!m.ready)return 'record unavailable';const r=chapterMeasure(chapter,evidence,m,lib.law,lib.articles);return count(r,r.total);}catch{return 'record unavailable';}}
  // The pool, full-list order and folds share a storage key. Folds alone do not change the ranking.
  function topicChange(event){
    if(!event.key||[M().KEY,M().LOG_KEY,M().SAVED_KEY,M().BAD_KEY,M().SETTINGS_KEY,HazzardReview.KEY,'hazzard-weak-practice-v1'].includes(event.key))return true;
    return HazzardScreenResume.changed(event,POOL_KEY)||HazzardScreenResume.changed(event,'progress-topics');
  }
  // An answer saved in another window (the installed app and a browser tab share storage): count again, as the sets do.
  addEventListener('storage',event=>{
    const host=document.getElementById('statsViewport');
    if(!active||!host?.isConnected||host.hidden||!topicChange(event))return;
    open(host.parentElement,captureState());
  });
  return {get active(){return active;},open,close,captureState,restoreState,chapter,firstTry,MIN_FIRST_TRY,MIN_TOPIC_MISSES,isWeak,chapterMeasure,files,snapshot,model,officialCoverage,progressCounts,weakDrillURL,weakSpots,topicChange,topicRow,topicOrder,allTopics,mixRows,summaryURL,poolChoice,poolControl,poolNoun,todayDrawTopics,rankChapters,cramOrder};
})();
