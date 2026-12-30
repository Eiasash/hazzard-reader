/* Progress reads validated raw values only. It never recovers or seeds stores. */
window.HazzardStats=(()=>{
  const M=()=>HazzardMCQ;
  const esc=HazzardMCQ.escape;
  let active=false,openTicket=0,filesPromise,visit;
  function close(){active=false;openTicket++;visit?.abort();}
  function files(){
    // Chapter membership, coverage and the directory all use the same loaded summary.
    return filesPromise ||= Promise.all([HazzardStudyHome.libraryStats(),M().loadAliases(),HazzardLoadScript('js/exam-evidence.js')])
      .then(([{stats,evidence,toc,law,articles,examShares}])=>({...stats,evidence,toc,lawIds:law,articleIds:articles,examShares}))
      .catch(error=>{filesPromise=null;throw error;});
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
  // Chapters, topic ranking and Cram share a single membership map per model.
  const chapterMaps=new WeakMap();
  function chapterQuestions(pool,chKey,evidence,m,lawIds,articleIds){
    let saved=chapterMaps.get(m);
    if(!saved||saved.evidence!==evidence||saved.lawIds!==lawIds||saved.articleIds!==articleIds){
      saved={evidence,lawIds,articleIds,map:M().chapterMembership(m.all,evidence,lawIds,articleIds)};
      chapterMaps.set(m,saved);
    }
    const members=saved.map.get(chKey);
    return members?pool.filter(q=>members.has(q.id)):[];
  }
  // THE count of what the exam asked (Eias, 26.12.2026): an exam question counts once, in the chapter it is filed under, and
  // again only for Required articles. Every exam order and share uses it. A chapter's own list also holds the questions it shares.
  function homeQuestions(pool,key,articleIds){
    if(key!=='articles')return pool.filter(q=>String(M().studyChapter(q))===key);
    const ids=new Set((articleIds||[]).map(id=>M().currentId(id)));
    return pool.filter(q=>ids.has(q.id));
  }
  // Every official question that can be practised: the past-exam pool of the exam-track lines in Progress.
  const officialAvailable=m=>m.all.filter(q=>q.kind==='past'&&m.eligible(q));
  // The one pool every topic and chapter count and ranking uses (Chapters, a chapter's exam line, Weak spots,
  // Today's weak draw): subspecialty past papers unless the source pills add Practice questions or Basic track is chosen,
  // which counts the basic-track papers instead of the subspecialty ones (never mixed).
  const POOL_KEY='topic-pool',TRACKS=[['Subspec','Subspecialty'],['Basic','Basic']];
  function poolChoice(){
    const saved=HazzardScreenResume.get(POOL_KEY)||{};
    return {kind:['past','practice','all'].includes(saved.kind)?saved.kind:'past',track:saved.track==='Basic'?'Basic':'Subspec'};
  }
  const pools=new WeakMap();
  function rankingPool(m,choice=poolChoice()){
    const key=choice.kind+':'+choice.track,kept=pools.get(m);
    if(kept?.key===key)return kept.list;
    const list=m.all.filter(q=>m.eligible(q)&&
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
    paint();host.append(HazzardControls.sourceToggle(all,choice,save),chips);
    return host;
  }
  // "exam questions" while the pool is past papers only.
  const poolNoun=(n,choice=poolChoice())=>(choice.kind==='past'?' exam question':' question')+(n===1?'':'s');
  function chapterMeasure(ch,evidence,m,lawIds=null,articleIds=null,choice=poolChoice()){
    const chKey=/^(?:\d+|law)s$/.test(String(ch))?String(ch).slice(0,-1):String(ch);
    // Count the chosen track even when only practice progress is displayed.
    const rows=choice.kind==='past'?homeQuestions(rankingPool(m,choice),chKey,articleIds):
      chapterQuestions(rankingPool(m,{...choice,kind:'all'}),chKey,evidence,m,lawIds,articleIds);
    const past=rows.filter(q=>q.kind==='past').length;
    const available=choice.kind==='practice'?rows.filter(q=>q.kind!=='past'):rows;
    return {...m.measure(available),past,ids:available.map(q=>q.id)};
  }
  function model(data,s=snapshot()){
    const changes=new Map();for(const c of data.changes){const id=M().currentId(c.id),at=Date.parse(c.changedAt);changes.set(id,Math.max(changes.get(id)||0,at));}
    const ready=s.answers.ok&&s.review.ok&&s.bad.ok&&s.settings.ok;
    const eligible=M().servable({flags:s.bad.value||{}});
    const all=[...new Map(data.all.map(q=>[M().currentId(q.id),{...q,id:M().currentId(q.id)}])).values()];
    // Credit and first tries follow the current practice wording.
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
      const first=M().firstAttempt(rawEvents,q,a);
      if(first){
        const index=rawEvents.indexOf(first);
        const next=rawEvents.findIndex((e,i)=>i>index&&e[4]==='answer'&&!e[5]);
        const unsure=rawEvents.some((e,i)=>!e[5]&&e[4]==='unsure'&&(next<0||i<next)&&(!a.wording||i>=index));
        return first[1]==='c'&&!unsure;
      }
      return M().legacyCredit(q,a,r,rawEvents,changed)==='c';
    };
    const live=new Set(questions.map(q=>q.id));
    // The shared count for Chapters, Progress, Weak spots and exam tracks: total is every question in
    // the list. Only a grade on the current wording counts as answered.
    const measure=list=>{
      const {total,done,right,misses}=M().measure(list,q=>live.has(q.id)?s.answers.value?.[q.id]:null,
        {firstRight:ready?clean:()=>null});
      return {total,answered:done,clean:right,rate:done?right/done:null,missedIds:misses.map(q=>q.id)};
    };
    const missedFirst=q=>{
      if(!answered(q))return false;
      const first=M().firstAttempt(s.log.value?.[q.id],q,s.answers.value?.[q.id]);
      if(first)return first[1]==='w';
      const a=standing(q);
      return a.legacyFirst?a.legacyFirst==='w':!rightNow(q,a);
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
    const coverage=officialCoverage(m),pool=m.all.filter(q=>q.kind==='practice'&&m.eligible(q));
    let today=null;try{today=M().answeredToday();}catch{}
    return {coverage,past:m.measure(coverage.available),practice:m.measure(pool),today};
  }
  // The score card heads the screen; the reading card closes it, below the questions.
  function overview(host,reading,m){
    if(!m.ready){host.textContent=HazzardHealth.trouble.progress;return;}
    reading.append(document.getElementById('progressDetails').content.cloneNode(true));
    const {subspecialty,basic}=HazzardStudyHome.showProgress(host,m);
    const detail=document.createElement('small');
    detail.className='meta progress-track-detail';
    detail.textContent='Subspecialty '+ratio(subspecialty.answered,subspecialty.total)+' · Basic track '+ratio(basic.answered,basic.total);
    host.querySelector('#progressCard').append(reading.querySelector('#homeAnsweredToday'),detail);
    groupFigures(host);groupFigures(reading);
  }
  // Expected exam questions lost: exam weight times the chance of missing, starting
  // from a 65% prior so untried high-yield topics rank beside missed ones.
  // The topic total counts every eligible official question, so answering one never changes it.
  function rowMeasure(m,fixed,r,asked=fixed.length){const row={...r,list:fixed.filter(q=>m.live.has(q.id)),...m.measure(fixed),ids:fixed.map(q=>q.id)};row.frequency=asked/8;row.risk=row.frequency*(1-(row.clean+1.95)/(row.answered+3));return row;}
  // The book chapter a topic is named after (Delirium, Dementia, Falls, …), from the chapter titles.
  function topicChapters(data){
    if(!data.topicChapters){
      const norm=value=>String(value).toLowerCase().replace(/[^a-z]/g,''),byTitle=new Map((data.toc?.chapters||[]).map(c=>[norm(c.title),String(c.chapter)]));
      data.topicChapters=new Map(Object.entries(data.topics).map(([id,name])=>[id,byTitle.get(norm(M().topicName(name)))]).filter(([,chapter])=>chapter));
    }
    return data.topicChapters;
  }
  // Topic rows: a topic named after a book chapter, Israeli law and Required articles list what the chapter cites and
  // weigh exactly as their Chapters row; a topic with no chapter of that name counts its topic tag.
  const topicQuestions=(data,m,pool,{id,chapter})=>chapter?chapterQuestions(pool,chapter,data.evidence,m,data.lawIds,data.articleIds):
    pool.filter(q=>M().membership(q).map(String).includes(id));
  // exam: the past questions that weigh a topic. Its share is its own, whatever part of its questions the filters leave.
  function topicRows(data,m,pool=rankingPool(m),exam=rankingPool(m,{kind:'past',track:'Subspec'})){
    const rows=[],chapters=topicChapters(data);
    const add=row=>{
      const questions=row.chapter?homeQuestions(exam,row.chapter,data.articleIds):topicQuestions(data,m,exam,row),asked=questions.map(q=>q.id);
      rows.push({...rowMeasure(m,topicQuestions(data,m,pool,row),row,asked.length),asked:asked.join(','),share:100*asked.length/(exam.length||1),exam:m.measure(questions)});
    };
    for(const[id,name]of Object.entries(data.topics))add({id,name:M().topicName(name),chapter:chapters.get(id)||null});
    for(const[id,name]of [['law','Israeli law'],['articles','Required articles']])add({id,name,collection:true,chapter:id});
    // All rows are subsequences of the same pool in the same order. Equal
    // totals alone say nothing about membership. Keep both names for a shared set.
    const distinct=new Map();
    for(const row of rows){
      if(!row.total)continue;
      const key=row.ids.join(',')+'|'+row.asked,same=distinct.get(key);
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
  function missedTopicRows(data,m,pool){
    if(!m.ready)throw Error(HazzardHealth.trouble.topics);
    const cleared=new Map();
    for(const session of Object.values(window.HazzardMistakeCards?.savedPractice()||{})){
      for(const [id,at] of Object.entries(session.cleared||{})){
        const key=M().currentId(id);
        cleared.set(key,Math.max(cleared.get(key)||0,at));
      }
    }
    const answeredRight=q=>{const a=m.standing(q);return !!a?.checked&&m.rightNow(q,a);};
    const stillMissed=q=>m.missedFirst(q)&&!answeredRight(q)&&!HazzardReview.resolved(m.s.review.value[q.id],m.s.answers.value[q.id])&&!(cleared.get(q.id)>=Math.max(m.changes.get(q.id)||0,m.s.answers.value[q.id]?.at||0));
    return topicRows(data,m,pool).map(row=>({...row,misses:row.list.filter(stillMissed).map(q=>q.id)}));
  }
  // A topic's Summary: the chapter Summary its row counts (none for a topic with no chapter of that name).
  const summaryURL=row=>/^\d+$/.test(row.chapter||'')||row.chapter==='law'?'?chapter='+row.chapter+'s&focus=full':row.chapter==='articles'?'?chapter=articles':'';
  // The order of the weak draw.
  const weakestFirst=(a,b)=>b.risk-a.risk||a.name.localeCompare(b.name);
  // Weak (Eias, 26.12.2026): every question last answered wrong, by the share of the past subspecialty questions its topic
  // holds, highest first. A question stands once, under its heaviest topic (ids: its place); rows are the
  // topics in the same order. scope: the questions the filters leave.
  async function weakSpots(scope){
    const data=await files(),m=model(data);
    if(!m.ready)throw Error(HazzardHealth.trouble.topics);
    const pool=m.all.filter(q=>m.eligible(q)&&(!scope||scope.has(q.id))),exam=rankingPool(m,{kind:'past',track:'Subspec'});
    const wrong=M().pick('menu',{rows:pool,lastWrong:true}),open=new Set(wrong.map(q=>q.id)),ids=new Map();
    const topics=topicRows(data,m,pool,exam).map(row=>({...row,misses:row.list.filter(q=>open.has(q.id)).map(q=>q.id)}))
      .sort((a,b)=>b.share-a.share||b.misses.length-a.misses.length||a.name.localeCompare(b.name));
    for(const row of topics)for(const id of row.misses)if(!ids.has(id))ids.set(id,ids.size);
    for(const {id} of wrong)if(!ids.has(id))ids.set(id,ids.size);
    return {rows:topics.filter(row=>row.misses.length),topics,ids};
  }
  // Today's draw: every weak topic, weakest first (weakRank: a question's place is its weakest topic's), and each
  // chapter's share of past exam questions (the yield weight).
  // Compare recorded first grades on past papers. The current exam mix is the
  // share of the last three complete subspecialty papers, not the bank's size.
  function practiceShare(m){
    const papers=new Map(),first=[{n:0,right:0},{n:0,right:0}];
    for(const q of m.questions){
      if(q.kind!=='past')continue;
      const group=M().lawOrArticle(q),part=first[Number(group)];
      const grade=M().firstAttempt(m.s.log.value?.[q.id],q,m.s.answers.value?.[q.id]);
      if(grade&&grade[1]!=='u'){
        part.n++;if(grade[1]==='c')part.right++;
      }
      if(!q.t?.endsWith('-Subspec'))continue;
      const paper=papers.get(q.t)||{n:0,group:0};
      paper.n++;if(group)paper.group++;
      papers.set(q.t,paper);
    }
    const [other,special]=first;
    if(Math.min(other.n,special.n)>=MIN_FIRST_TRY&&special.right*other.n<other.right*special.n)return 2/8;
    const months='Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split(' ');
    const date=t=>Number(t.slice(0,4))*12+months.indexOf(t.split('-')[1]);
    const last=[...papers].sort(([a],[b])=>date(b)-date(a)).slice(0,3);
    return last.reduce((n,[,p])=>n+p.group/p.n,0)/(last.length||1);
  }
  // Rehabilitation, hip fractures, falls, mobility and stroke come up more often among the new questions
  // until this day. After it the exam's shares stand alone again.
  const MORE={until:'2027-02-28',times:7,chapters:['55','53','43','50','62']};
  function todayDrawTopics(data){
    const m=model(data);
    const weak=rankedWeak(data,m),weakRank=new Map();
    weak.forEach((row,rank)=>{for(const q of row.list)if(!weakRank.has(q.id))weakRank.set(q.id,rank);});
    // The manifest weighs every chapter, Harrison's too, by the one count. A chapter no subspecialty paper asked still comes up, rarely.
    const shares={...data.examShares};
    if(HazzardReview.day()<=MORE.until)for(const chapter of MORE.chapters)if(shares[chapter])shares[chapter]*=MORE.times;
    return {lawShare:practiceShare(m),weakIds:new Set(weakRank.keys()),weakRank,weakTopics:weak.map(row=>row.id),shares};
  }
  const rankedWeak=(data,m)=>m.ready?missedTopicRows(data,m).filter(isWeak)
    .map(row=>({...row,list:row.list.filter(M().inSyllabusMix)})).filter(row=>row.list.length):[];
  // Cram order: off-syllabus chapters last; chapters with enough answers
  // first by expected exam share lost (65% Bayesian prior); the others follow strictly
  // by their share of past exam questions (the one count), highest first.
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
  // Key numbers page: the same rank per chapter and for the Israeli law block (its Weakest topics collection).
  // Read fresh each call.
  async function cramOrder(ids){
    const [{stats,evidence,law,articles,examShares,examShareOrder}]=await Promise.all([HazzardStudyHome.libraryStats(),M().loadAliases()]),m=model(stats);
    if(!m.ready)throw Error(HazzardHealth.trouble.history);
    const official=rankingPool(m);
    const rows=ids.map((id,order)=>rowMeasure(m,chapterQuestions(official,id,evidence,m,law,articles),{id,order}));
    return rankChapters(rows,examShares,examShareOrder?.length?examShareOrder:ids);
  }
  function topicRow(r,href){
    // The share and the percentage are the exam's own, the same as in Chapters, whatever the filters leave of the mistakes.
    const rate=firstTry(r.exam),n=r.misses.length,share=r.share>=.05?Number(r.share.toFixed(1))+'% of the exam':'Not on a past exam';
    // The dot goes down to the next line with the words behind it.
    const note=[share,rate.enough?rate.label:'',n+(n===1?'\u00a0mistake':'\u00a0mistakes')].filter(Boolean)
      .map((part,i)=>i?'<span>· '+esc(part)+'</span>':esc(part)).join(' ');
    const body='<span dir="auto">'+esc(r.name)+'</span><small>'+note+'</small>';
    return href?'<a class="topic-performance-row" href="'+esc(href)+'">'+body+'</a>':
      '<div class="topic-performance-row">'+body+'</div>';
  }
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
        '<section id="stats-overview"></section>'+
        '<section class="practice-card" id="questions" aria-label="All questions">'+
        '<div class="question-tests"><a class="test-config-link" href="?chapter=mock&amp;simulation=1">'+HazzardIcon('calendar')+'Past papers</a>'+
        '<a class="test-config-link" data-timed-test href="?chapter=mock&amp;n=20">'+HazzardIcon('clock')+'Create a test</a></div>'+
        '<div data-bank></div></section><section id="stats-reading" hidden></section>';
      overview(host.querySelector('#stats-overview'),host.querySelector('#stats-reading'),m);
      await HazzardPracticeDirectory.studySections(host,m,signal);
      if(ticket!==openTicket||!host.isConnected)return;
      // Keep the reading card out of the empty result slot while the
      // initial page of titles is loading. Its position is final now.
      page.querySelector('#stats-reading').hidden=false;
      if(snap)restoreState(snap);
    }catch{
      if(!signal.aborted&&host.isConnected)host.innerHTML='<div class="mcq-page">'+recovery()+'<p role="alert">'+HazzardHealth.trouble.progressList+'</p></div>';
    }
  }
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
  return {get active(){return active;},open,close,captureState,restoreState,firstTry,MIN_FIRST_TRY,MIN_TOPIC_MISSES,isWeak,chapterMeasure,files,snapshot,model,officialCoverage,progressCounts,weakSpots,topicChange,topicRow,summaryURL,poolChoice,poolControl,poolNoun,todayDrawTopics,rankChapters,cramOrder};
})();
