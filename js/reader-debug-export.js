/* Loaded only for Settings > Diagnostics. The reader keeps bounded samples from launch. */
(() => {
  'use strict';
  // A study day with every step is about 30 KB, and the phone keeps 90 days.
  const limit=3*1024*1024,technicalLimit=64*1024;
  const H=HazzardHealth, encoder=new TextEncoder(), KEY='hazzard-debug-log-v1';
  const bytes=s=>encoder.encode(s).length;
  const round=n=>Number.isFinite(n)?Math.round(n):null;
  const safely=async action=>{try{return await action()}catch(e){return {unavailable:H.errorType(e)}}};
  const values=o=>Object.values(o||{});
  const numericTime=n=>Number.isFinite(n)&&n>0&&n<8640000000000000?new Date(n).toISOString():null;
  const validVersion=v=>/^v\d+$/.test(v)?v:null;
  const sw=navigator.serviceWorker;
  // Values are counted locally. Never serialize notebook records, arbitrary messages, URL queries or hash fragments.
  function readJSON(key){const raw=HazzardStorage.storedValue(key);return raw===null?null:JSON.parse(raw)}
  function workerInfo(worker){
    if(!worker)return null;
    return new Promise(resolve=>{
      const ch=new MessageChannel(),finish=v=>{clearTimeout(timer);ch.port1.close();resolve({state:worker.state,version:validVersion(v)})};
      const timer=setTimeout(()=>finish(null),1200);
      ch.port1.onmessage=e=>finish(e.data?.version);
      try{worker.postMessage({type:'HAZZARD_VERSION'},[ch.port2])}catch{finish(null)}
    });
  }
  async function snapshots(){
    if(!indexedDB.databases)return {unavailable:'Database enumeration unavailable'};
    const databases=[];
    for(const {name,version} of await indexedDB.databases()){
      if(name!=='hazzard-reader-snapshots-v1'&&name!=='hazzard-reader-snapshots-v1-large'&&name!=='hazzard-reader-diagnostics-v1')continue;
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onupgradeneeded=()=>r.transaction.abort()});
      try{
        const stores={};
        for(const store of db.objectStoreNames){
          if(!['snapshots','releases','last','errors'].includes(store))continue;
          stores[store]=await new Promise((resolve,reject)=>{
            const tx=db.transaction(store),s=tx.objectStore(store);
            const snapshot=name.startsWith('hazzard-reader-snapshots-v1')&&store==='snapshots';
            const r=snapshot?s.openCursor():s.count(),times=[];
            r.onerror=()=>reject(r.error);
            r.onsuccess=()=>{
              if(!snapshot){resolve({entries:r.result});return}
              const cursor=r.result;
              if(cursor){const t=numericTime(cursor.value?.at);if(t&&cursor.key!=='retired-notebook-values')times.push(t);cursor.continue()}
              else resolve({snapshots:times.length,times});
            };
          });
        }
        databases.push({name,version,stores});
      }finally{db.close()}
    }
    return databases;
  }
  async function cacheStats(){
    // Listing thousands of responses can outlast the share gesture on a phone.
    // Report what the worker verified at installation, without claiming a fresh scan.
    const names=(await caches.keys()).filter(name=>/^hazzard-shell-v\d+-sources(?:-alternate)?$/.test(name));
    return Promise.all(names.map(async name=>{
      const read=path=>caches.match(path,{cacheName:name}).then(r=>r?.json()).catch(()=>null);
      const [receipt,manifest]=await Promise.all([read('./.offline-ready'),read('./asset-list.json')]);
      const files=Array.isArray(manifest?.files)?manifest.files:null;
      const complete=files&&receipt?.complete===true&&receipt.version===manifest.version&&
        name.includes('-'+manifest.version+'-')&&receipt.assets?.length===files.length+1;
      return {name,receiptComplete:!!complete,verifiedAt:complete?numericTime(receipt.completedAt):null,
        listedFiles:files?.length??null,listedBytes:files?.reduce((n,f)=>n+(Number(f.bytes)||0),0)??null};
    }));
  }
  function device(){
    const net=navigator.connection||{},v=visualViewport;
    return {browserMajor:round(Number(/(?:Chrome|Chromium)\/(\d+)/.exec(navigator.userAgent)?.[1])),android:/Android/.test(navigator.userAgent),
      installed:matchMedia('(display-mode: standalone)').matches,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,visualZoom:v?.scale??null,desktopZoom:null,
      zoomNote:'Chrome exposes pinch scale and combined OS/browser DPR. Desktop zoom is not independently available.',
      textSize:document.querySelector('[data-size][aria-pressed=true]')?.dataset.size??null,theme:document.documentElement.dataset.theme,themeChoice:window.HazzardTheme?.choice??null,
      reducedMotion:matchMedia('(prefers-reduced-motion: reduce)').matches,pointer:matchMedia('(pointer: coarse)').matches?'coarse':matchMedia('(pointer: fine)').matches?'fine':'none',
      maxTouchPoints:navigator.maxTouchPoints,deviceMemory:navigator.deviceMemory??null,hardwareConcurrency:navigator.hardwareConcurrency,
      online:navigator.onLine,network:{type:net.type??null,effectiveType:net.effectiveType??null,downlink:net.downlink??null,rtt:net.rtt??null,saveData:net.saveData??null}};
  }
  function basic(){
    const {progress,performance:metrics}=HazzardDebug.report();
    const nav=performance.getEntriesByType('navigation')[0];
    const fields=['redirectEnd','domainLookupEnd','connectEnd','requestStart','responseStart','responseEnd','domInteractive','domContentLoadedEventEnd','loadEventEnd'];
    return {schema:3,maxBytes:limit,notebookVersion:1,progress,capturedAt:new Date().toISOString(),pageVersion:validVersion(window.HazzardRelease?.version),
      device:device(),
      performance:{navigationMs:Object.fromEntries(fields.map(k=>[k,round(nav?.[k])])),...metrics}};
  }
  async function capture(){
    const out={records:null,...basic()},reg=await safely(()=>sw?.getRegistration());
    const [controlling,waiting,installing]=await Promise.all([sw?.controller,reg?.waiting,reg?.installing].map(workerInfo));
    out.workers={controlling,waiting,installing};
    if(controlling?.version)await H.release(controlling.version,'observed controller');
    // Old localStorage log entries have no build association. Leave that
    // device data untouched and report only the retained diagnostics database.
    out.records=await safely(H.totals);
    const [events,history,cache,db,estimate,persisted]=await Promise.all([
      safely(()=>H.rows('errors')),safely(()=>H.rows('releases')),safely(cacheStats),safely(snapshots),
      safely(()=>navigator.storage.estimate()),safely(()=>navigator.storage.persisted()),]);
    out.errors=Array.isArray(events)?events.sort((a,b)=>String(a.at).localeCompare(String(b.at))).slice(-200):events;
    out.updateHistory=Array.isArray(history)?history.map(e=>({version:validVersion(e.version),at:numericTime(Date.parse(e.at))})).sort((a,b)=>String(a.at).localeCompare(String(b.at))).slice(-40):history;
    out.updateTimeline=await safely(H.timeline);
    out.lastUpdateError=await safely(H.lastUpdateError);
    const resolution=error=>{
      if(!error||!controlling?.version||!Number.isFinite(Date.parse(error.at)))return;
      const next=Array.isArray(out.updateHistory)&&out.updateHistory.find(r=>Date.parse(r.at)>Date.parse(error.at)&&
        Number(r.version?.slice(1))>Number(error.version?.slice(1)||0)&&Number(r.version.slice(1))<=Number(controlling.version.slice(1)));
      if(next)error.resolution='Solved by '+next.version;
    };
    resolution(out.lastUpdateError);
    if(Array.isArray(out.errors))for(const error of out.errors)
      if(/download|update|install|offline copy/i.test([error.source,error.operation,error.message].join(' ')))resolution(error);
    out.caches=cache;const progress=window.HazzardOfflineProgress?.();
    if(progress){
      out.offlineProgress={version:validVersion(progress.version),readyToRead:!!progress.readyToRead};
      if(['downloading','waiting','ready','offline','incomplete'].includes(progress.state))out.offlineProgress.state=progress.state;
      for(const k of ['percent','verifiedFiles','totalFiles','verifiedBytes','totalBytes','verifiedBytesPerSecond','etaSeconds'])
        if(Number.isFinite(progress[k]))out.offlineProgress[k]=progress[k];
    }
    out.indexedDB=db;out.storageEstimate=estimate;out.persisted=persisted;
    out.lastBackupFile=await safely(()=>numericTime(Number(localStorage.getItem('hazzard-last-backup-v1'))));
    out.lastBackupSent=await safely(()=>numericTime(readJSON('hazzard-backup-sent-v1')?.at));
    return out;
  }
  function technicalJSON(out){
    const truncated=out.omitted={},p=out.performance;
    let json=JSON.stringify(out);
    const trim=(name,items,leave)=>{
      if(!Array.isArray(items))return;
      while(items.length>leave&&bytes(json)>technicalLimit){
        const n=Math.ceil((items.length-leave)/3);
        items.splice(0,n);truncated[name]=(truncated[name]||0)+n;
        json=JSON.stringify(out);
      }
    };
    trim('errors',out.errors,12);
    trim('releases',out.updateHistory,8);
    trim('failed',p.failedFetches,8);
    trim('stalls',p.stalls,5);
    if(bytes(json)>technicalLimit)json=JSON.stringify({schema:out.schema,maxBytes:limit,capturedAt:out.capturedAt,
      pageVersion:out.pageVersion,omitted:{oversize:true},workers:out.workers,performance:HazzardDebug.recent(),
      errors:Array.isArray(out.errors)?out.errors.slice(-6):[],lastUpdateError:out.lastUpdateError});
    return json;
  }
  // Weight each recorded duration by its count across all sources and days.
  const entries=map=>Object.entries(map||{});
  const sum=map=>values(map).reduce((a,b)=>a+b,0);
  const tenth=n=>Math.round(n*10)/10;
  const add=(map,key,n)=>{if(n)map[key]=(map[key]||0)+n};
  const merge=(map,counts)=>{for(const [key,n] of entries(counts))add(map,key,n)};
  const ranked=(map,n)=>Object.fromEntries(entries(map).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0])).slice(0,n));
  function median(histogram){
    const n=sum(histogram);
    if(!n)return null;
    let first=null,seen=0;
    for(const [seconds,count] of entries(histogram).sort((a,b)=>Number(a[0])-Number(b[0]))){
      seen+=count;
      if(first===null&&seen>=n/2)first=Number(seconds);
      if(seen>n/2)return tenth((first+Number(seconds))/2);
    }
    return null;
  }
  // Use the same current wording, eligibility and last grade as Progress.
  // Read the protected log only on demand. Question and event identities stay
  // in the notebook. What leaves this function is a count by topic or time.
  function attempts(m,index,today){
    const hour=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',hour:'2-digit',hourCycle:'h23'});
    const start=Date.parse(today)-6*86400000,stop=Date.parse(today);
    index.exposures=new Map();
    for(const day of index.days)for(const [,type,id,token,sec,opened]of day.path||[]){
      if(type!=='reason'||!Number.isFinite(sec))continue;
      const key=id+'|'+token,early=index.exposures.get(key);
      if(!early||early.sec<=sec)index.exposures.set(key,{sec,opened:!!opened||!!early?.opened});
    }
    index.chapterOf=new Map();index.past=new Set();index.firsts=new Map();index.seen=new Map();
    const episodes=index.episodes=new Map(),read=index.read=new Map();
    const chapters=index.byChapter=Object.create(null);
    const topicFor=key=>chapters[key]||={first:{right:0,wrong:0},before:{right:0,wrong:0},after:{right:0,wrong:0},justRead:0,open:0};
    for(const day of index.days)for(const [at,event,key,token] of day.path||[]){
      if(event==='read'){
        const id=key.split('/')[0];
        if(!read.has(id))read.set(id,[]);
        read.get(id).push(at);
      }else if(event==='answer')episodes.set(key+'|'+token,at);
    }
    const recentFirst=new Map(),reasonTimes=index.reasonTimes={};
    for(const day of index.days){
      if(Date.parse(day.d)<start)continue;
      for(const [place,v] of entries(day.r)){
        if(!place.endsWith('/Questions')||!(v.beforeRight||v.beforeWrong||v.afterRight||v.afterWrong||v.justRead))continue;
        const chapter=topicFor(place.split('/')[0]);
        for(const group of ['before','after']){
          chapter[group].right+=v[group+'Right']||0;
          chapter[group].wrong+=v[group+'Wrong']||0;
        }
        chapter.justRead+=v.justRead||0;
      }
      for(const [topic,counts] of entries(day.justRead))for(const [slot,n] of entries(counts)){
        recentFirst.set(day.d+'|'+topic+'|'+slot,n);
      }
    }
    const answer={answers:0,firstRight:0,firstWrong:0,repeatedOpen:0,slowRight:0,unknownAnswerTime:0,
      firstByHour:{},byTopic:{},afterMiss:{},nextAfterSlowRight:{}};
    const by=(map,k)=>map[k]||={right:0,wrong:0};
    const outcome=(row,e)=>add(row,e[1]==='c'?'right':'wrong',1);
    const nextResult=(map,name,e)=>{
      const row=map[name]||={right:0,wrong:0,pending:0};
      if(e)outcome(row,e);else row.pending++;
    };
    for(const q of m.questions){
      const list=m.s.log.value[q.id];
      if(!list?.length||!m.answered(q))continue;
      const first=HazzardMCQ.firstAttempt(list,q,m.standing(q));
      const current=q.kind==='practice'&&first?list.slice(list.indexOf(first)):list;
      const valid=current.filter(e=>e[4]==='answer'&&!e[5]&&e[1]!=='u');
      if(!valid.length)continue;
      const key=q.topic??'unknown',ch=String(q.chapter||'').replace(/^ima-harrison-\d+e-ch/,'H');
      index.chapterOf.set(q.id,ch);if(q.kind==='past')index.past.add(q.id);
      const chapter=topicFor(ch);
      const seen=valid.at(-1)[0]*60000;index.seen.set(q.id,seen);
      chapter.lastSeen=Math.max(chapter.lastSeen||0,seen);
      if(stop-Date.parse(HazzardReview.day(seen))<30*86400000)index.opened.add(ch);
      const topic=answer.byTopic[key]||={firstRight:0,firstWrong:0,repeatedOpen:0,afterMiss:{},slowRight:0};
      if(valid.at(-1)[1]==='w'&&!HazzardReview.resolved(m.s.review.value[q.id],m.s.answers.value[q.id])){
        add(index.openMisses,key,1);chapter.open++;
        if(valid.filter(e=>e[1]==='w').length>=2){answer.repeatedOpen++;topic.repeatedOpen++;}
      }
      for(const [i,e] of valid.entries()){
        const ms=e[0]*60000,d=Date.parse(HazzardReview.day(ms));
        if(d<start||d>stop)continue;
        answer.answers++;
        const next=valid[i+1];
        const at=episodes.get(q.id+'|'+e[3])||ms;
        const last=read.get(ch)?.findLast(time=>time<=at);
        if(e.length===10&&e[6]!=null)answer.timedSince=Math.min(answer.timedSince??ms,ms);
        if(e[1]==='w'&&e[7]!=null)add(reasonTimes,e[7],1);
        if(e===first){
          const slot=HazzardReview.day(ms)+'|'+key+'|'+Number(hour.format(ms))+'-'+(e[1]==='c'?'right':'wrong');
          if(q.kind==='past'&&recentFirst.get(slot)>0){
            recentFirst.set(slot,recentFirst.get(slot)-1);add(answer,'justRead',1);
            continue;
          }
          if(q.kind==='past'&&last!=null&&at-last<3600000){
            chapter.justRead++;add(answer,'justRead',1);
            continue;
          }
          if(index.timelineSince&&at>=index.timelineSince)outcome(chapter[last?'after':'before'],e);
          const label=e[1]==='c'?'firstRight':'firstWrong';
          answer[label]++;topic[label]++;outcome(chapter.first,e);index.firsts.set(q.id,e[1]==='c');
          outcome(by(answer.firstByHour,hour.format(ms)),e);
        }
        if(e[6]==null)answer.unknownAnswerTime++;
        else if(e[1]==='c'&&e[6]>=30){
          answer.slowRight++;topic.slowRight++;
          nextResult(answer.nextAfterSlowRight,'all',next);
        }
        if(e[1]!=='w')continue;
        const current=index.exposures.get(q.id+'|'+e[3]);
        const seconds=current?Math.max(current.sec,e[7]??0):e[7];
        const exposure=seconds==null?'unknown':seconds>=5?'read':'skipped';
        const passage=current?.opened||e[9]?'opened':!current&&e[9]==null?'unknown':'notOpened';
        for(const map of [answer.afterMiss,topic.afterMiss]){
          const group=map[exposure]||={};
          nextResult(group,passage,next);
        }
      }
    }
    if(answer.timedSince)answer.timedSince=HazzardReview.day(answer.timedSince);
    if(answer.unknownAnswerTime>answer.answers/2){
      delete answer.afterMiss;delete answer.slowRight;delete answer.nextAfterSlowRight;
    }
    for(const [key,row]of entries(answer.byTopic)){
      if(!row.firstRight&&!row.firstWrong&&!row.repeatedOpen&&!index.openMisses[key])delete answer.byTopic[key];
      else if(!answer.afterMiss)delete row.afterMiss;
    }
    return answer;
  }
  async function studyIndex(days,full,today){
    const chapters={};
    const chapter=id=>{
      if(id&&!Object.hasOwn(chapters,id))chapters[id]=window.HazzardChapterLabel?.(id)||id;
    };
    for(const row of days){
      for(const key of Object.keys(row.r||{}))chapter(key.split('/')[0]);
      for(const entry of [...(row.marks||[]),...(row.opened||[])])chapter(entry.ch);
    }
    const index={chapters,topics:{},openMisses:null};

    try{
      const [{stats,examShares}]=await Promise.all([HazzardStudyHome.libraryStats(),HazzardMCQ.loadAliases(),HazzardLoadScript('js/stats.js'),full||HazzardLoadScript('js/mistake-cards.js')]);
      for(const [key,name] of entries(stats.topics))index.topics[key]=HazzardMCQ.topicName(name);
      const m=HazzardStats.model(stats);
      if(m.ready&&m.s.log.ok){
        const span=days.filter(row=>!row.d.startsWith('W')&&row.d<=today);
        const recent=span.filter(r=>Date.parse(today)-Date.parse(r.d)<30*86400000);
        const opened=new Set(recent.flatMap(row=>[...Object.keys(row.r||{}).map(place=>place.split('/')[0]),...(row.marks||[]).map(r=>r.ch)]));
        Object.assign(index,{opened,days:span,openMisses:{},log:m.s.log.value,timelineSince:span.find(d=>d.path?.length)?.path[0][0]});
        index.outcomes=attempts(m,index,today);
        // The same list, order and counts as Weak in Questions & progress.
        const scope=new Set(m.all.filter(q=>q.kind!=='past'||q.t?.endsWith('-Subspec')).map(q=>q.id));
        index.weak=(await HazzardStats.weakSpots(scope)).rows.map(row=>{
          const tries=row.list.filter(q=>index.firsts.has(q.id)),times=row.list.map(q=>index.seen.get(q.id)||0);
          const last=Math.max(0,...times,index.read.get(String(row.chapter||''))?.at(-1)||0);
          return {...(full?{}:{href:HazzardMistakeCards.topicPractice(row)}),topic:row.name,mistakes:row.misses.length,share:tenth(row.share),newRight:tries.filter(q=>index.firsts.get(q.id)).length,
            newTries:tries.length,last:last?HazzardReview.day(last):null};
        });
        const weights=examShares||{},papers=m.questions.filter(q=>q.kind==='past'&&q.t.endsWith('-Subspec')).length;
        for(const [key,times]of index.read){
          const c=index.byChapter[key];if(c)c.lastSeen=Math.max(c.lastSeen||0,times.at(-1));
        }
        for(const [key,val]of entries(index.byChapter)){
          chapter(key);val.lastSeen=HazzardReview.day(val.lastSeen);val.examShare=weights[key]||0;val.asked=Math.round(val.examShare*papers);
        }
        if(full&&recent.length===30){
          for(const key of HazzardStorage.storageKeys()){
            if(!key.startsWith('stage-a-highlights-v1:'))continue;
            const marks=readJSON(key);
            if([...values(marks?.marks),...values(marks?.ranges)].some(m=>m.at&&Date.parse(today)-Date.parse(HazzardReview.day(m.at))<30*86400000))
              opened.add(key.split(':')[1].replace(/s$/,''));
          }
          index.highYieldNotOpened30d=entries(weights).filter(([id,n])=>Math.round(n*papers)>=10&&!opened.has(id))
            .sort((a,b)=>b[1]-a[1]).map(([id])=>window.HazzardChapterLabel?.(id)||id);
        }
      }
    }catch{} // Offline or unreadable grades leave the current miss count unknown.
    return index;
  }
  function studySummary(rows,index){
    const {chapters,topics,openMisses}=index;
    const tabsSec={Revision:0,Summary:0,Book:0,Questions:0};
    const book={},practice={},headings=new Map();
    const chapter=id=>book[id]||={n:0,t:0,answers:0,marks:0,days:[]};
    const section=(place,title)=>{
      const key=place+'\n'+title;
      if(!headings.has(key))headings.set(key,{place,title,n:0,skip:0,t:0,marks:0});
      return headings.get(key);
    };
    const label=id=>chapters[id]||id;
    const topic=id=>topics[id]||'Unknown';
    for(const row of rows){
      for(const [place,r] of entries(row.r)){
        const [id,tab]=place.split('/'),c=chapter(id);
        c.n+=r.n||0;c.t+=r.t||0;c.answers+=r.answers||0;
        if(c.days.at(-1)!==row.d)c.days.push(row.d);
        add(tabsSec,tab,r.t);
        for(const [title,h] of entries(r.h)){
          const s=section(place,title);s.n+=h.n||0;s.skip+=h.skip||0;s.t+=h.t||0;
        }
      }
      for(const [id,q] of entries(row.topics)){
        const x=practice[id]||={t:0,n:0};
        x.n+=q.n||0;x.t+=(q.t||0)+(q.e||0);
      }
      for(const mark of row.marks||[]){
        if(!mark.ch)continue;
        // The marks he made. One that he took away again was made all the same.
        const change=mark.add||0;
        chapter(mark.ch).marks+=change;
        if(mark.h)section(mark.ch+'/'+mark.tab,mark.h).marks+=change;
      }
    }
    for(const key of Object.keys(tabsSec))tabsSec[key]=tenth(tabsSec[key]);
    const order=key=>(a,b)=>b[1][key]-a[1][key];
    const popular=entries(book).sort(order('t')),studied=entries(practice).sort(order('t'));
    const sections=(key,include=s=>s[key]>0)=>[...headings.values()].filter(include)
      .sort((a,b)=>b[key]-a[key]).slice(0,10).map(s=>[s.place,s.title,tenth(s[key])]);
    let persistent=null;
    if(openMisses){
      const times={};
      for(const [,q] of studied)if(q.t>0)add(times,tenth(q.t),1);
      const middle=median(times);
      persistent={medianTopicSec:middle,moreTime:[],lessTime:[],unseen:[]};
      for(const [id,count] of entries(ranked(openMisses))){
        if(count<HazzardStats.MIN_TOPIC_MISSES)continue;
        const seconds=practice[id]?tenth(practice[id].t):null;
        const group=seconds==null?'unseen':middle!=null&&seconds>=middle?'moreTime':'lessTime';
        persistent[group].push([topic(id),seconds,count]);
      }
    }
    return {tabsSec,
      topChapters:popular.slice(0,10).map(([id,c])=>[label(id),tenth(c.t),c.answers,c.marks,c.days.length]),
      topTopicsSec:studied.slice(0,10).map(([id,q])=>[topic(id),tenth(q.t)]),
      readSectionsSec:sections('t',s=>s.t>=5),
      markedChapters:entries(book).filter(([,c])=>c.marks).sort(order('marks')).slice(0,10).map(([id,c])=>[label(id),c.marks]),
      markedSections:sections('marks'),persistent};
  }
  function period({today,days},length,index){
    const minutesByDay={},stop=Date.parse(today);
    for(let offset=length-1;offset>=0;offset--)minutesByDay[new Date(stop-offset*86400000).toISOString().slice(0,10)]=null;
    const time={},controls={},wait={},left={},miss={},questions={},duration={};
    let answers=0,sittings=0,seconds=0;
    const observed=[];
    let checks=0,unknownSittings=0;
    for(const row of days){
      if(!Object.hasOwn(minutesByDay,row.d))continue;
      observed.push(row);
      for(const [name,s] of entries(row.s)){
        add(time,name,s.t);add(wait,name,s.w);
      }
      let studied=0;
      merge(controls,row.c);
      for(const [,elapsed,n,,screen,,end,reading,delay,taps] of row.i||[]){
        if(!n&&!reading){if(reading==null)unknownSittings++;else checks++;continue;}
        studied+=elapsed||0;
        sittings++;answers+=n;
        if(elapsed!=null)add(duration,elapsed,1);
        if(end==='set')add(left,screen,1);
      }
      seconds+=studied;
      if(studied)minutesByDay[row.d]=tenth(studied/60);
      for(const q of values(row.q))merge(questions,q.a);
      for(const [box,x] of entries(row.x))add(miss,box,x.miss);
    }
    if(!observed.length)return null;
    for(const name of Object.keys(time))time[name]=tenth(time[name]);
    return {study:studySummary(observed,index),checks,unknownSittings,
      minutesByDay:Object.fromEntries(entries(minutesByDay).filter(([,n])=>n!=null)),activeSec:tenth(seconds),sittings,medianSittingSec:median(duration),answers,
      answersPerSitting:sittings?tenth(answers/sittings):null,
      medianQuestionSec:median(questions),
      topScreensSec:ranked(time,10),topControls:ranked(controls,10),
      unfinishedSets:ranked(left),noResults:ranked(miss),waitsOver1s:ranked(wait)};
  }
  function timeline(days,index,today){
    const windowStart=Date.parse(today)-6*86400000;
    const recent=days.filter(d=>Date.parse(d.d)>=windowStart);
    const events=recent.flatMap(d=>d.path||[]).sort((a,b)=>a[0]-b[0]);
    const slowest=[],questions=[],searches=new Map(),landings=[],missed={},minutes={reading:0,questions:0,around:0,offline:0};
    const reasonTimes={},disclosures={},repeat={},newest=new Map(),numbered=new Map(),interruptions=[];
    let latestSearch,link,opened,page='';
    let searchesToCheck=0,uncleanExits=0,recoveredAnswers=0,crossedRight=0;
    const changedAnswers={wrongToRight:0,rightToWrong:0},graded=new Set(),medicines=new Map();
    const detailed=HazzardDebug.includeStudyDetails;
    // A dose is read in five seconds: a medicine whose card was opened has answered its search.
    const found=s=>s.box==='Medicines'&&!!s.opened;
    for(const r of recent){
      for(const [name,view]of entries(r.f))for(const [key,n]of entries(view))
        if(key==='back twice'||key.startsWith('repeat '))add(repeat,name,n);
      for(const [key,counts]of entries(r.disclosures))merge(disclosures[key]||={},counts);
      for(const set of values(r.q))crossedRight+=set.crossRight||0;
      if(!detailed){
        uncleanExits+=r.interruptions||0;recoveredAnswers+=r.recovered||0;
        for(const box of values(r.x))searchesToCheck+=box.check??box.miss??0;
        for(const [screen,v] of entries(r.s))if(v.slowestMs)slowest.push({screen,ms:v.slowestMs});
        for(const [page,reading] of entries(r.r))for(const [section,h] of entries(reading.h)){
          const key=page+'|'+section;
          if(h.numbered>(numbered.get(key)?.count||0))numbered.set(key,{page,section,count:h.numbered});
        }
      }
      const times=r.time||{};
      if(!r.time){
        for(const [name,view]of entries(r.s)){
          const category=/ (?:Summary|Book|Revision)$/.test(name)?'reading':
            /^(?:Today|Next|Quick 4|Full paper|Timed test|Linked questions|Reviews)$/.test(name)?'questions':'around';
          add(minutes,category,(view.t||0)/60);
        }
      }
      for(const key of ['reading','questions','around'])minutes[key]+=(times[key]||0)/60000;
      minutes.offline+=(r.offline||0)/60000;
    }
    for(const key in minutes)minutes[key]=tenth(minutes[key]);
    for(const [at,kind,a,b,c,first,grade]of events){
      if(kind==='open')slowest.push({at,screen:a,ms:b});
      if(kind==='list')numbered.set(a+'|'+b+'|'+first,{page:a,section:b,unit:first,count:c});
      if(kind==='restart')interruptions.push({at,endedWithoutClosing:true,recoveredAnswers:a});
      // A paused paper opens again at a question that may have its choice already.
      if((kind==='question'||kind==='chosen')&&b&&!newest.has(b)){
        const pending={at,id:b,outcome:'unanswered'};
        questions.push(pending);newest.set(b,pending);
      }
      if(kind==='answer'){
        const attempt=index.log?.[a]?.find(e=>e[3]===b&&!e[5]);
        const item=newest.get(a)||{at,id:a};
        if(item.outcome!=='unanswered'||!newest.has(a))questions.push(item);
        newest.delete(a);graded.add(a+'|'+b);
        // First choice against last choice in a paper or a test. Older lines do not say whether a choice was right.
        const rights=item.rights?.filter(Number.isInteger)||[];
        if(rights.length>1&&rights[0]!==rights.at(-1))changedAnswers[rights[0]?'rightToWrong':'wrongToRight']++;
        delete item.rights;
        const ch=String(index.chapterOf?.get(a)||'');
        const last=index.read?.get(ch)?.findLast(t=>t<=at);
        const justRead=index.past?.has(a)&&last!=null&&at-last<3600000;
        const duration=index.exposures?.get(a+'|'+b);
        Object.assign(item,{answeredAt:at,try:first?'first':'review',choice:c,outcome:grade==='c'?'right':grade==='w'?'wrong':'unknown',
          answerSec:attempt?.[6],reasonSec:duration?Math.max(duration.sec,attempt?.[7]||0):attempt?.[7],openedSummary:duration?.opened||!!attempt?.[9],...(justRead?{justRead:true}:{})});
        if(grade==='w'&&item.reasonSec!=null){
          add(reasonTimes,item.reasonSec,1);
          if(item.reasonSec<5)add(missed,a,1);
        }
      }
      if(kind==='search'){
        // A page that was opened and read answered its search.
        if(latestSearch&&latestSearch.key!==a&&at-latestSearch.at<60000&&!(a-latestSearch.hitAt>=10000)&&!found(latestSearch))latestSearch.failed||='searched again';
        latestSearch={key:a,at,box:b,words:c,...(first?{failed:'no exact match'}:{})};
        searches.set(a,latestSearch);
      }
      if(kind==='choose'&&newest.has(a)){
        const item=newest.get(a);
        (item.choices||=[]).push(b);(item.rights||=[]).push(c);
      }
      if(kind==='reveal'&&a==='Medicines/Book'&&b){
        const seen=medicines.get(b)||{times:0,at:-Infinity};
        // Opened, closed and opened again in one minute is one look.
        if(at-seen.at>60000)seen.times++;
        seen.at=at;medicines.set(b,seen);
      }
      if(kind==='cross'&&newest.has(a)){
        const item=newest.get(a),out=new Set(item.crossed);
        if(c)out.add(b);else out.delete(b);
        item.crossed=[...out];
      }
      if(kind==='result'&&searches.has(a)){
        opened=searches.get(a);opened.opened=b;opened.hitAt=at;
        // Find and Medicines open their hit on the page already shown.
        if(['Page','Medicines'].includes(opened.box))opened.page=page;
      }
      if(kind==='link'){link={at,id:a,chapter:b};landings.push(link);}
      if(kind==='destination'&&link)link.page=a;
      if(kind==='read'&&link&&a===link.page)link.section=b;
      if(['back','screen','question','explanation'].includes(kind)){
        if(opened&&at-opened.hitAt<10000&&kind==='back'&&!found(opened))opened.failed='back within 10 seconds';
        if(link&&at-link.at<10000&&(kind==='back'||kind==='question'||kind==='explanation')&&link.page)link.leftEarly=true;
        if(kind==='screen'&&c){
          if(opened&&opened.page&&opened.page.split('/')[0]!==c.split('/')[0]&&at-opened.hitAt<10000&&!found(opened))opened.failed='changed chapter';
          if(opened&&!opened.page)opened.page=c;
          page=c;
        }
      }
    }
    for(const item of newest.values()){
      delete item.rights;
      // The notebook brought an answer back after the app was ended hard. Its line is lost, its grade is not.
      const saved=item.outcome==='unanswered'&&index.log?.[item.id]?.find(e=>e[4]==='answer'&&!e[5]&&!graded.has(item.id+'|'+e[3])&&
        e[0]*60000>=item.at-60000&&e[0]*60000<item.at+30*60000);
      if(saved)Object.assign(item,{answeredAt:saved[0]*60000,outcome:saved[1]==='c'?'right':saved[1]==='w'?'wrong':'unknown',answerSec:saved[6],reasonSec:saved[7],broughtBack:true});
      // A selection in an unfinished paper is ungraded, but the slot is no longer blank.
      else if(item.choices?.length)item.outcome='pending';
    }
    if(!detailed){
      for(const [sec,n] of entries(index.reasonTimes)){
        add(reasonTimes,sec,n);
        if(Number(sec)<5)add(missed,'all',n);
      }
    }
    // Leave out empty counts, so that a row holds only what happened.
    const held=v=>v&&typeof v==='object'?v.right||v.wrong:v;
    const byTopic=entries(index.byChapter).filter(([,v])=>v.open||v.justRead||held(v.first)||held(v.before)||held(v.after))
      .sort((a,b)=>b[1].asked-a[1].asked).map(([id,v])=>({topic:index.chapters[id]||id,...Object.fromEntries(entries(v).filter(([,n])=>held(n)))}));
    const papers=values(readJSON('hazzard-exam-simulation-v1')?.history).filter(r=>Date.parse(HazzardReview.day(r.at))>=windowStart)
      .map(r=>({...(detailed?{at:r.at}:{}),paper:r.sitting,answered:r.answered,right:r.correct,minutes:tenth(r.timeMs/60000)}));
    if(!detailed)papers.sort((a,b)=>String(a.paper).localeCompare(String(b.paper)));
    const extra=detailed?{interruptions,questions,searches:[...searches.values()],landings,searchesToCheck:[...searches.values()].filter(v=>v.failed).length}:
      {uncleanExits,recoveredAnswers,searchesToCheck};
    // Pages of the week that were read for a minute or more and never to their end.
    const pages=new Map(),finished=new Set();
    for(const d of days)for(const [place,v] of entries(d.r))if(!place.endsWith('/Questions')&&(v.p===4||v.read))finished.add(place);
    for(const d of recent)for(const [place,v] of entries(d.r)){
      if(!/\/(?:Summary|Revision|Book)$/.test(place)||place.startsWith('Medicines/')||finished.has(place))continue;
      const page=pages.get(place)||{page:place,seconds:0,quarter:0};
      page.seconds+=(v.t||0)/1000;page.quarter=Math.max(page.quarter,v.p||0);page.last=d.d;pages.set(place,page);
    }
    const notFinished=[...pages.values()].filter(p=>p.seconds>=60&&p.quarter).map(p=>({...p,seconds:Math.round(p.seconds)}))
      .sort((a,b)=>b.last.localeCompare(a.last)||b.seconds-a.seconds);
    // The usual time on a question by subject, from five answers of the week on.
    const spent={};
    for(const [id,list] of entries(index.log))for(const e of list){
      const at=e[0]*60000,key=index.chapterOf?.get(id);
      if(key&&e[4]==='answer'&&!e[5]&&e[6]!=null&&Date.parse(HazzardReview.day(at))>=windowStart)add(spent[key]||={},e[6],1);
    }
    const slowSubjects=entries(spent).map(([id,times])=>({subject:id,answers:sum(times),seconds:median(times)})).filter(r=>r.answers>=5)
      .sort((a,b)=>b.seconds-a.seconds);
    const medicinesAgain=[...medicines].filter(([,m])=>m.times>1).map(([name,m])=>({name,times:m.times})).sort((a,b)=>b.times-a.times||a.name.localeCompare(b.name));
    return {lastSeven:{from:recent[0]?.d,minutes,byTopic,...extra,crossedRight,changedAnswers,notFinished,slowSubjects:slowSubjects.slice(0,10),medicinesAgain:medicinesAgain.slice(0,20),numberedParagraphs:[...numbered.values()].filter(v=>v.count>=3),wrongReasonsUnder5s:missed,medianWrongReasonSec:median(reasonTimes),repeatedTapsOrBack:ranked(repeat,10),
      slowest:slowest.sort((a,b)=>b.ms-a.ms).slice(0,5),disclosures,papers}};
  }
  async function usageReport(full=true){
    const source=await HazzardDebug.usage();
    if(!source)return {schema:1,unavailable:'Usage unknown'};
    const {today,days}=source;
    const index=await studyIndex(days,full,today);
    const summary={'7d':period(source,7,index)};
    const span=days.filter(row=>!row.d.startsWith('W')&&row.d<=today);
    const since=span[0]?.d,recorded=span.length;
    if(recorded>=30)summary['30d']=period(source,30,index);
    const details=timeline(span,index,today);
    if(summary['7d']){
      const week=summary['7d'];
      week.medianAfterWrongSec=details.lastSeven.medianWrongReasonSec;
    }
    let joined=0;
    for(const r of days){
      for(const item of r.marks||[]){delete item.words;if(item.c==='green')item.c='underline';}
      for(const a of values(r.r)){
        if(a.h)for(const [name,h] of entries(a.h))if(!(h.t>=5))delete a.h[name];
      }
      for(const item of r.i||[])item.length=Math.min(8,item.length);
      for(const a of values(r.q)){delete a.e;delete a.er;delete a.ew;delete a.p;}
      if(r.path){
        const final=new Map();
        for(const entry of r.path)if(entry[1]==='search')final.set(entry[2],entry);
        const all=r.path.length;
        r.path=r.path.filter(entry=>entry[1]!=='search'||final.get(entry[2])===entry);
        joined+=all-r.path.length;
      }
      for(const v of values(r.s)){delete v.m;delete v.h;}
      for(const q of values(r.q))delete q.p;
      for(const [control,n]of entries(r.c))if(!n)delete r.c[control];
    }
    const controls={},shortened=days.filter(d=>d.omittedSteps).map(d=>({day:d.d,earlierStepsLeftOut:d.omittedSteps,keptFrom:d.path?.[0]?.[0]}));
    for(const day of span)merge(controls,day.c);
    const {topics,log,firsts,seen,episodes,exposures,read,opened,days:observed,byChapter,chapterOf,past,reasonTimes,...results}=index;
    return {schema:2,today,recordedSince:since,recordedDays:recorded,summary,...results,...details,controls,searchesWithoutResult:source.lost,...(source.gone?.length?{logLost:source.gone}:{}),
      omitted:{localRows:source.omitted||0,days:0,weeks:0,joinedSearchSteps:joined,...(shortened.length?{shortenedDays:shortened}:{})},limitBytes:limit,days};
  }
  function serialize(out,usage){
    // Keep the original technical limits, then fill the remaining bytes
    // newest first. Count UTF-8 bytes including separators and omission counts.
    if(usage.lastSeven)out.performance={slowestOpenings:usage.lastSeven.slowest,failedFetches:out.performance.failedFetches,restores:out.performance.restores,stalls:out.performance.stalls};
    const report=JSON.parse(technicalJSON(out));
    report.usage=usage;
    if(!usage?.days)return JSON.stringify(report);
    const rows=usage.days;
    usage.days=[];
    // A busy week can exceed the file budget even without the day rows.
    // Keep the totals and newest activity, shortening the detailed copies first.
    const recent=usage.lastSeven;
    const streams=recent?[recent.questions,recent.searches,recent.landings,recent.interruptions].filter(Array.isArray):[];
    let room=limit-bytes(JSON.stringify(report))-128,first=rows.length;
    if(room<0){
      const older=streams.flat().sort((a,b)=>a.at-b.at);
      let removed=0;
      while(room<0&&removed<older.length)room+=bytes(JSON.stringify(older[removed++]));
      const drop=new Set(older.slice(0,removed));
      for(const list of streams)list.splice(0,list.length,...list.filter(item=>!drop.has(item)));
      usage.omitted.detailRows=removed;
      room=limit-bytes(JSON.stringify(report))-64;
    }
    while(first>0){
      room-=bytes(JSON.stringify(rows[first-1]))+1;
      if(room<0)break;
      first--;
    }
    for(let i=0;i<first;i++)usage.omitted[rows[i].d.startsWith('W')?'weeks':'days']++;
    usage.days=rows.slice(first);
    const json=JSON.stringify(report);
    if(bytes(json)<=limit)return json;
    report.usage={schema:1,unavailable:'Usage summary too large',omitted:usage.omitted};
    return JSON.stringify(report);
  }
  function showWeek([weak,table,chapterTable],usage){
    const week=usage?.summary?.['7d'];
    const duration=n=>n<60?Math.max(1,Math.round(n))+' sec':Math.round(n/60)+' min';
    let body=document.createElement('tbody');
    const show=host=>{host.hidden=!body.rows.length;host.tBodies[0]?.remove();host.append(body);body=document.createElement('tbody');};
    function row(label,...items){
      const tr=body.insertRow(),th=document.createElement('th');
      th.scope='row';th.dir='auto';th.append(label);tr.append(th);
      for(const item of items){
        const td=tr.insertCell();
        if(items.length===1)td.colSpan=3;
        if(Array.isArray(item)){
          for(const text of item){
            const line=document.createElement('div');line.textContent=text;td.append(line);
          }
        }else td.append(item);
      }
    }
    const chapters=week?.study?.topChapters||[],result=usage?.outcomes;
    const studied=week?.sittings?chapters.filter(([,seconds,answers,marks])=>seconds>=5||answers||marks):[];
    for(const item of usage?.weak?.slice(0,3)||[]){
      const link=document.createElement('a');link.href=item.href;link.textContent=item.topic;
      row(link,[item.mistakes+(item.mistakes===1?' mistake':' mistakes'),item.share+'% of the exam',
        ...(item.newTries?['New: '+item.newRight+' of '+item.newTries+' right']:[]),
        ...(item.last?['Last studied '+item.last.split('-').reverse().join('.')]:[])]);
    }
    show(weak);
    row('Answers',result?.answers??week?.answers??'Unknown');
    row('First tries',result?result.firstRight+' right · '+result.firstWrong+' wrong':'Unknown');
    if(!week||!week.sittings)row('Study time',usage?.days?'No study time recorded on this device yet':'Unknown');
    else{
      const days=values(week.minutesByDay).filter(n=>n!==null).length;
      const m=usage.lastSeven.minutes;
      row('Study time',[duration((m.reading+m.questions)*60)+' in '+days+(days===1?' day':' days'),
        ...(m.reading&&m.questions?['Reading '+duration(m.reading*60)+', questions '+duration(m.questions*60)]:[])]);
      const count=week.sittings,typical=week.medianSittingSec;
      row('Study pattern',count+(count===1?' sitting':' sittings')+
        (typical==null?'':(count===1?' of ':', usually ')+duration(typical)));
      if(week.medianQuestionSec!=null||week.medianAfterWrongSec!=null)
        row('Usual time',[[week.medianQuestionSec,'on a question'],[week.medianAfterWrongSec,'on the reason after a miss']]
          .filter(([n])=>n!=null).map(([n,what])=>n+' s '+what));
      if(week.medianAfterWrongSec!=null)row('Left a wrong answer in under 5\u00a0s',sum(usage.lastSeven.wrongReasonsUnder5s));
      if(usage.lastSeven.crossedRight>0)row('Crossed out the right answer',usage.lastSeven.crossedRight);
      const {changedAnswers:changed,slowSubjects:slow,notFinished:left,medicinesAgain:again}=usage.lastSeven,label=id=>usage.chapters?.[id]||id;
      if(changed.wrongToRight||changed.rightToWrong)
        row('Answers changed in papers and tests',['Wrong to right: '+changed.wrongToRight,'Right to wrong: '+changed.rightToWrong]);
      if(slow.length)row('Slowest subjects, usual time on a question',slow.slice(0,3).map(r=>label(r.subject)+' · '+r.seconds+'\u00a0s'));
      if(left.length)row('Pages not read to the end',left.slice(0,3).map(p=>{
        const [id,view]=p.page.split('/');
        return label(id)+' · '+view+', '+['a quarter','half','three quarters'][Math.min(p.quarter,3)-1];
      }));
      if(again.length)row('Medicines looked up again',again.slice(0,3).map(m=>m.name+' · '+m.times+' times'));
      const searches=usage.lastSeven.searches?.length;
      if(searches)row('Searches that led nowhere',usage.lastSeven.searchesToCheck+' of '+searches);
    }
    const cut=usage?.omitted?.shortenedDays?.at(-1);
    if(cut)row('Busy day shortened',['On '+cut.day.split('-').reverse().join('.')+' the first '+cut.earlierStepsLeftOut.toLocaleString('en-GB')+' steps left the log'+(cut.keptFrom?'; it begins at '+new Date(cut.keptFrom).toLocaleTimeString('en-GB',{timeZone:'Asia/Jerusalem',hour:'2-digit',minute:'2-digit'}):'')+'.','The answers and their grades are all kept.']);
    const gone=usage?.logLost?.at(-1);
    if(gone)row('Earlier log lost',['The log up to '+gone.d.split('-').reverse().join('.')+' is gone from this device: '+gone.days+(gone.days===1?' day, ':' days, ')+gone.steps.toLocaleString('en-GB')+' steps.','A file you saved before then still holds it. Restore brings it back.']);
    if(result?.firstByHour){
      const parts=['Night','Morning','Afternoon','Evening'].map(name=>({name,right:0,tries:0}));
      for(const [hour,x]of entries(result.firstByHour)){
        const part=parts[Math.floor(Number(hour)/6)];
        part.right+=x.right;part.tries+=x.right+x.wrong;
      }
      const used=parts.filter(p=>p.tries);
      if(used.length)row('First tries right, by time of day',used.map(p=>p.name+' · '+p.right+' of '+p.tries+(p.tries>=HazzardStats.MIN_FIRST_TRY?' · '+Math.round(100*p.right/p.tries)+'%':'')));
    }
    show(table);
    if(studied.length){
      const header=body.insertRow();
      for(const title of ['Chapter','Min','Questions','Marks']){
        const th=document.createElement('th');
        th.scope='col';th.textContent=title;header.append(th);
      }
      for(const [name,time,answers,marks] of studied.slice(0,3))row(name,time>0&&time<30?'<1':Math.round(time/60),answers,marks);
    }
    show(chapterTable);
  }
  HazzardDebug.exportReport=async()=>{
    const [report,usage]=await Promise.all([capture(),usageReport()]);
    if(!usage||usage.unavailable)throw Error(H.trouble.diagnostics);
    return JSON.parse(serialize(report,usage));
  };
  function start(){
    const section=document.getElementById('readerDebug');if(!section)return;
    section.insertAdjacentHTML('beforeend',`
      <dialog id="clearDebugLog" aria-labelledby="clearDebugQuestion"><p id="clearDebugQuestion">What do you want to clear? Your notebook is kept.</p>
        <form method="dialog"><button autofocus data-debug="cancel">Cancel</button><button data-debug="errors">Errors only</button><button data-debug="all">Errors and usage</button></form>
      </dialog>
      <table hidden><caption>Weak topics, most asked first</caption></table>
      <table><caption>Last 7 days</caption></table>
      <table hidden><caption>Chapters you studied most, last 7 days</caption></table>
      <p>Backup → Save file includes your notebook and a study log with your searches, question IDs, chosen answers and steps in order.</p>
      <p role="status"></p>
      <div class="debug-actions"><button type="button" data-debug="clear">Clear log</button></div>`);
    const tables=section.querySelectorAll('table'),dialog=section.querySelector('dialog');
    const status=section.querySelector('[role=status]');
    const summary=document.createElement('p');summary.className='meta';
    status.before(summary);
    // An error of an earlier version stays in the file, not on this screen.
    const current=async()=>({errors:(await H.rows('errors')).filter(e=>e.version===window.HazzardRelease?.version).length});
    function describe(records){
      // The file keeps the updates and releases. Here only errors count.
      summary.textContent=records&&!records.unavailable&&records.errors?
        records.errors+(records.errors===1?' error is':' errors are')+' in the log. Save file sends '+(records.errors===1?'it':'them')+' along.':'';
    }
    HazzardDebug.show=async()=>{
      await H.release(window.HazzardRelease?.version);
      const [records,usage]=await Promise.all([safely(current),safely(()=>usageReport(false))]);
      showWeek(tables,usage);describe(records);
    };
    let busy=false;
    section.addEventListener('click',async event=>{
      const action=event.target.closest('[data-debug]')?.dataset.debug;if(!action||busy)return;
      busy=true;
      try{
        if(action==='clear'){dialog.showModal();return}
        if(action==='cancel')return;
        if(action==='errors'||action==='all'){
          try{
            await H.clear();localStorage.removeItem(KEY);HazzardDebug.clearSamples();
            if(action==='all'&&await HazzardDebug.clearUsage()===false)throw Error();
            status.textContent=action==='all'?'Errors and usage cleared.':'Errors cleared.';
          }catch{status.textContent='The log could not be fully cleared. Try again.'}
          describe(await safely(current));showWeek(tables,await safely(()=>usageReport(false)));return;
        }
      }catch{status.textContent=HazzardHealth.trouble.diagnostics}finally{busy=false}
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
