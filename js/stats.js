/* Shared display groups; stored topic identifiers are unchanged. */
window.HazzardTopicCategories = Object.freeze([{"id":"cognition","name":"Cognition and neurology","topics":["5","6","7","13","20","31","37","40","49","56"]},{"id":"cardiorespiratory","name":"Cardiovascular and respiratory","topics":["17","18","19","21","41","46","52"]},{"id":"metabolic","name":"Endocrine and metabolic","topics":["9","22","23","24","43","50"]},{"id":"mobility","name":"Musculoskeletal, falls and rehabilitation","topics":["4","15","16","36","47","48","54","55"]},{"id":"infection","name":"Infection","topics":["27","51"]},{"id":"law","name":"Israeli law, ethics and health system","topics":["1","29","30","32","33","34","law"]},{"id":"geriatric","name":"Geriatric syndromes and care settings","topics":["0","2","3","8","10","11","12","14","28","35","38","39","42","44","45"]},{"id":"hemonc","name":"Hematology and oncology","topics":["25","26","53"]},{"id":"sources","name":"Sources","topics":["articles"]}]);
/* Progress reads validated raw values only. It never recovers or seeds stores. */
window.HazzardStats=(()=>{
  const M=()=>HazzardMCQ;
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let active=false,openTicket=0,filesPromise;
  function close(){active=false;openTicket++;}
  async function json(path){const r=await fetch(path);if(!r.ok)throw Error('Question data unavailable');return r.json();}
  function files(){
    if(!filesPromise){
      const fetchData=window.HazzardHomeSummary&&window.HazzardStudyHome
        ? Promise.all([HazzardStudyHome.statsData(),M().loadAliases()]).then(([data])=>data)
        : Promise.all([HazzardQuestionData.catalog(),json('data/mcq/topics.json'),json('data/mcq/collections.json'),HazzardChanged.load(),M().loadAliases()]).then(([all,topics,collections,changes])=>({all,topics,collections,changes}));
      filesPromise=fetchData.catch(error=>{filesPromise=null;throw error;});
    }
    return filesPromise;
  }
  function raw(key,valid,empty){try{return {ok:true,value:M().rawValue(key,valid,empty)};}catch{return {ok:false,value:null};}}
  function snapshot(){
    const m=M(),answers=raw(m.KEY,m.validStore,()=>({version:1,answers:{}})),review=raw(HazzardReview.KEY,HazzardReview.valid,()=>({version:1,items:{},seed:null,settings:{size:30,at:0},batch:null,batchAt:0})),bad=raw(m.BAD_KEY,m.validBad,m.emptyBad),log=raw(m.LOG_KEY,m.validLog,m.emptyLog),settings=raw(m.SETTINGS_KEY,m.validSettings,()=>({version:1,includeStandout:false,shufflePastOptions:true,generatedSelected:true,drillSelected:true,at:0})),simulation=raw(HazzardSimulation.KEY,HazzardSimulation.valid,()=>({version:1,at:0,session:null,history:{}})),paper=raw(m.PAPER_KEY,v=>v===null||m.validPaper(v),()=>null),flags=raw(m.FLAGS_KEY,m.validFlags,()=>({version:1,flags:{},lawTopics:{ids:[],at:0}}));
    if(answers.ok)answers.value=m.currentAnswers(answers.value.answers);
    if(review.ok)review.value=HazzardReview.canonical(review.value).items;
    if(bad.ok)bad.value=m.mergeBad(m.emptyBad(),bad.value).items;
    if(log.ok)log.value=m.mergeLog(m.emptyLog(),log.value).items;
    return {answers,review,bad,log,settings,simulation,paper,flags};
  }
  function flaggedInChapter(s,q,chapter){
    const f=s.flags?.ok?s.flags.value.flags[q.id]:null;
    return !!(f?.hidden&&f.scopes.includes('chapter:'+chapter));
  }
  function chapterMeasure(ch,evidence,m,lawIds=null,articleIds=null){
    const chKey=/^(?:\d+|law)s$/.test(String(ch))?String(ch).slice(0,-1):String(ch);
    const ids=new Set((chKey==='law'&&lawIds?lawIds:chKey==='articles'&&articleIds?articleIds:HazzardEvidence.studyIds(evidence,chKey)).map(M().currentId));
    const available=m.all.filter(q=>q.kind==='past'&&!M().excluded(q.id)&&m.eligible(q)&&(ids.has(q.id)||(chKey!=='law'&&chKey!=='articles'&&String(q.chapter)===chKey))&&!flaggedInChapter(m.s,q,chKey));
    const liveIds=new Set(m.questions.map(q=>q.id));
    const done=available.filter(q=>liveIds.has(q.id)&&m.answered(q));
    const missedIds=m.ready?done.filter(q=>!m.clean(q)).map(q=>q.id):[];
    const clean=m.ready?done.length-missedIds.length:0;
    return {missedIds,total:available.length,answered:done.length,clean,rate:done.length?clean/done.length:null,ids:available.map(q=>q.id)};
  }
  function model(data,s=snapshot()){
    const changes=new Map();for(const c of data.changes){const id=M().currentId(c.id),at=Date.parse(c.changedAt);changes.set(id,Math.max(changes.get(id)||0,at));}
    const ready=s.answers.ok&&s.review.ok&&s.bad.ok&&s.settings.ok;
    const eligible=q=>!q.retired&&!M().retired(q.id)&&!s.bad.value?.[q.id]?.bad&&!(q.kind!=='past'&&!s.settings.value?.includeStandout&&M().standoutHidden(q.id));
    const all=[...new Map(data.all.map(q=>[M().currentId(q.id),{...q,id:M().currentId(q.id)}])).values()];
    const changedAt=q=>{
      const at=changes.get(q.id);
      return q.content_changed&&!HazzardChanged.wordingOnly(q.id,at)?at:undefined;
    };
    const questions=all.filter(eligible).filter(q=>{const a=s.answers.value?.[q.id],c=changedAt(q);return !c||a?.checked!==true||!Number.isInteger(a.selected)||a.at>=c;});
    const answered=q=>{const a=s.answers.value?.[q.id];return a?.checked===true&&Number.isInteger(a.selected);};
    const clean=q=>{
      const a=HazzardChanged.priorAnswer(q,s.answers.value[q.id]),r=s.review.value[q.id],changed=changedAt(q);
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
        if(!q.accepted.includes(a.selected))return false;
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
    const measure=list=>{const done=list.filter(answered),n=done.length,c=ready?done.filter(clean).length:0;return {total:list.length,answered:n,clean:c,rate:n?c/n:null};};
    const missedFirst=q=>{
      if(!answered(q))return false;
      const cutoff=changedAt(q)||0;
      const first=s.log.value?.[q.id]?.find(event=>event[4]==='answer'&&event[2]===1&&!event[5]&&(event[0]+1)*60000>cutoff);
      if(first)return first[1]==='w';
      const answer=HazzardChanged.priorAnswer(q,s.answers.value[q.id]);
      return !q.accepted.includes(answer.selected);
    };
    return {s,all,questions,changes,ready,eligible,answered,clean,measure,missedFirst};
  }
  // One rule for every first-try percentage: shown only when it rests on at least 10 answers (Eias, 06.12).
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
    const official=q=>q.kind==='past'&&!M().excluded(q.id);
    const available=m.all.filter(q=>official(q)&&m.eligible(q));
    const current=m.questions.filter(official);
    const liveIds=new Set(current.map(q=>q.id));
    const subspecialty={answered:0,total:0},basic={answered:0,total:0};
    for(const q of available){
      const track=q.t.endsWith('-Basic')?basic:subspecialty;
      track.total++;
      // A correction invalidates the old attempt, not the question's place in the exam.
      if(liveIds.has(q.id)&&m.answered(q))track.answered++;
    }
    return {available,current,subspecialty,basic,answered:subspecialty.answered+basic.answered,total:available.length};
  }
  async function officialMissedIds(){
    const m=model(await files());
    if(!m.ready)throw Error('The official accuracy record is unavailable.');
    return officialCoverage(m).current.filter(q=>m.answered(q)&&!m.clean(q)).map(q=>q.id);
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
  function overview(m){
    if(!m.ready)return '<p>Saved progress is unavailable.</p>';
    const coverage=officialCoverage(m),score=m.measure(coverage.current),rate=firstTry(score);
    return (rate.enough?donut(score.clean,score.answered,'Right first time',number(score.clean)+' of '+number(score.answered)+' answered past-exam questions'):'')+'<p class="exam-coverage"><strong>'+ratio(coverage.answered,coverage.total)+'</strong> past-exam questions answered</p>'+
      '<progress aria-label="Past-exam questions answered" max="'+(coverage.total||1)+'" value="'+coverage.answered+'"></progress>'+
      '<details class="stats-more"><summary>By exam track</summary><p>Subspecialty exam · '+ratio(coverage.subspecialty.answered,coverage.subspecialty.total)+
      ' answered</p><p>Basic track exam · '+ratio(coverage.basic.answered,coverage.basic.total)+' answered</p></details>';
  }
  // Expected exam questions lost: exam weight times the chance of missing, starting
  // from a 65% prior so untried high-yield topics rank beside missed ones.
  // The topic total counts every eligible official question, so answering one never changes it.
  const officialPool=m=>m.all.filter(q=>q.kind==='past'&&q.t.endsWith('-Subspec')&&!M().excluded(q.id)&&m.eligible(q));
  function weakMeasure(m,live,fixed,r){const list=fixed.filter(q=>live.has(q.id)),row={...r,list,...m.measure(list),total:fixed.length};row.frequency=row.total/8;row.risk=row.frequency*(1-(row.clean+1.95)/(row.answered+3));return row;}
  // A topic is ranked as a weak spot only from 20 answers (Eias, 06.12); from 10 it shows its percentage without being ranked.
  const MIN_WEAK=20;
  function topicRows(data,m,pool=officialCoverage(m).available){const live=new Set(m.questions.map(q=>q.id)),rows=[];
    const row=(fixed,r)=>rows.push(weakMeasure(m,live,fixed,r));
    for(const[id,name]of Object.entries(data.topics))row(pool.filter(q=>M().membership(q).map(String).includes(id)),{id,name:M().topicName(name)});
    for(const[id,name,key]of [['law','Israeli law','israeliLawEthics'],['articles','Required articles','suppliedArticles']]){const ids=new Set((data.collections[key]?.ids||[]).map(M().currentId));row(pool.filter(q=>ids.has(q.id)),{id,name,collection:true});}
    return rows.sort((a,b)=>b.risk-a.risk||a.name.localeCompare(b.name));
  }
  async function missedTopics(){
    const data=await files(),m=model(data);
    if(!m.ready)throw Error('Topic results unavailable.');
    const cleared=new Map();
    for(const session of Object.values(window.HazzardMistakeCards?.savedPractice()||{})){
      for(const [id,at] of Object.entries(session.cleared||{})){
        const key=M().currentId(id);
        cleared.set(key,Math.max(cleared.get(key)||0,at));
      }
    }
    const stillMissed=q=>m.missedFirst(q)&&!(cleared.get(q.id)>=Math.max(m.changes.get(q.id)||0,m.s.answers.value[q.id]?.at||0));
    return topicRows(data,m,m.questions.filter(q=>!M().excluded(q.id))).map(row=>({...row,missed:row.list.filter(stillMissed).map(q=>q.id)}))
      .sort((a,b)=>b.missed.length-a.missed.length||a.name.localeCompare(b.name));
  }
  const rankedWeak=(data,m)=>topicRows(data,m).filter(r=>r.answered>=MIN_WEAK&&r.rate<.8);
  const untriedTopics=(data,m)=>topicRows(data,m).filter(r=>r.answered<MIN_WEAK);
  // One rule across Weakest chapters and Cram: off-syllabus chapters last; chapters with 5+ answers
  // first by expected exam share lost (65% Bayesian prior); untried and under-5 chapters follow strictly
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
      const scored=answered>=5;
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
    const official=officialPool(m),live=new Set(m.questions.map(q=>q.id));
    const rows=ids.map((id,order)=>{const members=new Set((id==='law'?law||[]:id==='articles'?articles||[]:HazzardEvidence.studyIds(evidence,id)).map(M().currentId));return weakMeasure(m,live,official.filter(q=>members.has(q.id)),{id,order});});
    return rankChapters(rows,examShares,examShareOrder?.length?examShareOrder:ids);
  }
  function weakTopics(data,m){
    if(!m.ready)return '<p>Topic results unavailable.</p>';
    const rows=topicRows(data,m);
    const row=r=>{
      const rate=r.answered>=5?{enough:true,label:Math.round(r.rate*100)+'% right first time'}:firstTry(r);
      return '<a class="topic-performance-row'+(r.answered?'':' topic-unanswered')+'" href="?chapter=bank&amp;statsFilter='+encodeURIComponent(r.id)+'"><span dir="auto">'+esc(r.name)+'</span><small>'+ratio(r.answered,r.total)+' answered'+(rate.enough?' · '+rate.label:'')+'</small>'+
        (rate.enough?'<progress value="'+r.clean+'" max="'+r.answered+'" aria-label="Right first time"></progress>':'')+'</a>';
    };
    const performance=rows.sort((a,b)=>{
      const qualifiesA=a.answered>=5,qualifiesB=b.answered>=5;
      return Number(qualifiesB)-Number(qualifiesA)||Number(Boolean(b.answered))-Number(Boolean(a.answered))||
        (qualifiesA&&qualifiesB?a.rate-b.rate:0)||a.name.localeCompare(b.name);
    });
    const hasWeakTopics=performance.some(r=>r.answered>=MIN_WEAK&&r.rate<.8);
    const first=performance.filter(r=>r.answered>=5).slice(0,10);
    const remaining=performance.filter(r=>!first.includes(r));
    return '<details class="stats-more" id="stats-weak"><summary>By topic</summary>'+
      first.map(row).join('')+'<details class="stats-more"><summary>Show all topics</summary>'+
      (hasWeakTopics?'<a class="quiet" href="#" data-weak-drill>Practise a mix of weak topics</a>':'')+remaining.map(row).join('')+'</details></details>';
  }
  // Home and Progress use the same past-exam pool.
  async function headline(){
    const data=await files(),m=model(data);if(!m.ready)return null;
    const r=m.measure(officialCoverage(m).current),top=rankedWeak(data,m)[0]||null;
    // tone: the colour band the Progress pills use (red below 60%, amber below 80%, else green).
    const tone=f=>f.enough?(f.percent<BANDS.amber?'red':f.percent<BANDS.green?'amber':'green'):'';
    const acc=firstTry(r),weak=top?firstTry(top):null;
    return {accuracy:{...acc,tone:tone(acc),answered:r.answered,clean:r.clean,missed:r.answered-r.clean},
      weakest:top?{id:top.id,name:top.name,answered:top.answered,...weak,tone:tone(weak)}:null};
  }
  // 20 official subspecialty questions, unanswered or missed, from the three top-ranked topics.
  async function weakDrillURL(){
    const data=await files(),m=model(data);if(!m.ready)throw Error('The question record is unavailable.');
    const top=rankedWeak(data,m).slice(0,3),seen=new Set(),pools=[];
    for(const r of top){const pool=r.list.filter(q=>q.t.endsWith('-Subspec')&&!M().excluded(q.id)&&(!m.answered(q)||!m.clean(q))&&!seen.has(q.id));for(const q of pool)seen.add(q.id);pools.push(pool.sort(()=>Math.random()-.5));}
    const ids=[];for(let i=0;ids.length<20&&pools.some(p=>i<p.length);i++)for(const p of pools)if(i<p.length&&ids.length<20)ids.push(p[i].id);
    if(!ids.length)throw Error('No unanswered or missed official questions are left in your weakest topics.');
    return '?chapter=bank&session='+ids.join(',')+'&weakDrill=1&weakTopics='+encodeURIComponent(top.map(r=>r.name).join(' · '));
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
  function detailKey(d){return d.id||(d.className||'details')+':'+(d.querySelector('summary')?.textContent.trim().slice(0,48)||'');}
  function captureState(){
    const host=document.getElementById('statsViewport');
    if(!host||host.hidden)return null;
    return {scrollTop:host.scrollTop,openDetails:[...host.querySelectorAll('details[open]')].map(detailKey)};
  }
  function restoreState(snap){
    const host=document.getElementById('statsViewport');
    if(!host||!snap)return;
    if(Array.isArray(snap.openDetails)&&snap.openDetails.length){
      const openSet=new Set(snap.openDetails);
      for(const d of host.querySelectorAll('details'))if(openSet.has(detailKey(d)))d.open=true;
    }
    if(Number.isFinite(snap.scrollTop)){
      host.scrollTop=snap.scrollTop;
      requestAnimationFrame(()=>{if(host.isConnected)host.scrollTop=snap.scrollTop;});
    }
  }
  async function open(viewport,snap=null){const ticket=++openTicket;active=true;let host=document.getElementById('statsViewport');if(!host){host=document.createElement('section');host.id='statsViewport';host.setAttribute('aria-label','Progress');viewport.append(host);}host.hidden=false;const recovery=()=>window.HazzardStorage?HazzardStorage.recoveryHTML(null):'';host.innerHTML='<div class="mcq-page"><h1 class="stats-screen-title">Progress</h1>'+recovery()+'<p>Loading\u2026</p></div>';
     try{const data=await files();if(ticket!==openTicket||!host.isConnected)return;const m=model(data),weak=weakTopics(data,m);
       if(location.hash==='#weak-spots'){
         host.innerHTML='<div class="mcq-page stats-page"><section id="weak-spots"></section></div>';
         await HazzardLoadScript('js/mistake-cards.js');
         if(ticket===openTicket&&host.isConnected)await HazzardMistakeCards.renderList(host.querySelector('#weak-spots'),{heading:''});
         if(snap)restoreState(snap);
         return;
       }
       host.innerHTML='<div class="mcq-page stats-page"><h1 class="stats-screen-title">Progress</h1>'+recovery()+section('overview','Exam progress'+HazzardTip('tipStatsCount','About these counts','Chapters count once marked read. Changed questions count again after you redo them.'),overview(m))+weak+'<section class="stats-weak-spots" id="weak-spots" tabindex="-1"></section></div>';
      const spots=host.querySelector('.stats-weak-spots');
        HazzardLoadScript('js/mistake-cards.js').then(()=>HazzardMistakeCards.weakSpots()).then(rows=>{
          spots.innerHTML='<h2>Weak spots</h2><p>'+rows.length+' '+(rows.length===1?'topic':'topics')+' with 10 or more missed questions</p><a href="?stats=1#weak-spots">Open Weak spots</a>';
        }).catch(()=>{spots.hidden=true;});
      groupFigures(host);host.onclick=null;if(snap)restoreState(snap);dispatchEvent(new Event('hazzard-saved-change'));}catch{if(ticket===openTicket&&host.isConnected)host.innerHTML='<div class="mcq-page"><h1 class="stats-screen-title">Progress</h1>'+recovery()+'<p>Progress could not be loaded.</p></div>';}
  }
  async function chapter(chapter,evidence){try{const lib=window.HazzardHomeSummary?await HazzardStudyHome.libraryStats():await files().then(stats=>({stats,law:stats.collections?.israeliLawEthics?.ids||null,articles:stats.collections?.suppliedArticles?.ids||null})),m=model(lib.stats);if(!m.ready)return 'record unavailable';const r=chapterMeasure(chapter,evidence,m,lib.law,lib.articles);return count(r,r.total);}catch{return 'record unavailable';}}
  addEventListener('hazzard-saved-change',()=>{const host=document.getElementById('statsViewport');if(!active||!host)return;try{const saved=M().readSaved();for(const b of host.querySelectorAll('[data-revision="topics"]')){const on=!!saved.topics[b.dataset.revisionIds]?.saved;b.textContent=on?'\u2605':'\u2606';b.setAttribute('aria-label',on?'Topic saved':'Save topic');b.title=on?'Topic saved':'Save topic';b.setAttribute('aria-pressed',String(on));}}catch{}});
  return {get active(){return active;},open,close,captureState,restoreState,chapter,firstTry,chapterMeasure,flaggedInChapter,files,snapshot,model,officialCoverage,officialMissedIds,week,weakDrillURL,missedTopics,rankChapters,cramOrder,headline};
})();
