/* Loaded only for Settings > Diagnostics. The reader keeps bounded samples from launch. */
(() => {
  'use strict';
  const limit=512*1024,technicalLimit=64*1024;
  const H=HazzardHealth, encoder=new TextEncoder(), KEY='hazzard-debug-log-v1';
  const bytes=s=>encoder.encode(s).length;
  const round=n=>Number.isFinite(n)?Math.round(n):null;
  const safely=async action=>{try{return await action()}catch(e){return {unavailable:H.errorType(e)}}};
  const values=o=>Object.values(o||{});
  const numericTime=n=>Number.isFinite(n)&&n>0&&n<8640000000000000?new Date(n).toISOString():null;
  const validVersion=v=>/^v\d+$/.test(v)?v:null;
  const sw=navigator.serviceWorker;
  // Values are counted locally. Never serialize notebook records, arbitrary messages, URL queries or hash fragments.
  function storageInventory(store){
    const result=[];
    for(let i=0;i<store.length;i++){
      const key=store.key(i);
      if(!/^(?:(?:stage-a-highlights-v1|hazzard-number-points):(?:H?\d{1,3}s?|laws?|articles|bank|mock)|stage-a-display-v4|hazzard-(?:answer-highlights|explanation-flags|attempt-crossouts|backup-reminder|backup-sent|bookmarks|chapters-sort|cloud-state|debug-log|drills|exam-simulation|failed-error-notes|flashcard-decks|flashcards|generated-flags|last-backup|last-screen|mcq(?:-bad|-flags|-id-aliases|-israeli-system|-log|-papers|-review|-saved|-view)?|missed|mock|place|practice-place|practice-settings|question-cursors|reading-progress|recent-chapters|removals|screen-resume|study-plan|timer|today-line|unplaced-seen|weak-practice|whats-new-seen)-v\d{1,3}(?:-r\d+)?)(?:-unreadable-[0-9-]+)?$/.test(key))continue;
      const raw=store.getItem(key)||'',record={key,bytes:bytes(raw)};
      const schema=/-v(\d+)/.exec(key);
      if(schema)record.keyVersion=Number(schema[1]);
      if(raw.startsWith('{'))try{
        const value=JSON.parse(raw);
        for(const field of ['schema','version'])if(Number.isSafeInteger(value[field]))record[field]=value[field];
      }catch{record.unreadable=true}
      result.push(record);
    }
    return result.sort((a,b)=>a.key.localeCompare(b.key));
  }
  function readJSON(key){const raw=localStorage.getItem(key);return raw===null?null:JSON.parse(raw)}
  async function counts(){
    const rows={},invalid=[];
    const read=key=>{try{return readJSON(key)}catch{invalid.push(key);return null}};
    function chapter(id){
      const safe=/^(?:H?\d{1,3}s?|laws?|articles|bank|mock)$/.test(id)?id:'unassigned';
      return rows[safe]||={plain:0,numbered:0,colours:{},notes:0,bookmarks:0,flags:0,answered:0,due:0};
    }
    function mark(row,m){
      if(!m||m.removed)return;
      row[m.number?'numbered':'plain']++;
      if(m.note)row.notes++;
      const c=['yellow','blue','pink','green','purple'].includes(m.colour)?m.colour:'other';
      row.colours[c]=(row.colours[c]||0)+1;
    }
    for(const {key} of storageInventory(localStorage)){
      const match=/^stage-a-highlights-v1:(H?\d+s?|laws?|articles|bank|mock)$/.exec(key);
      if(!match)continue;
      const data=read(key), row=chapter(match[1]);
      [...values(data?.marks),...values(data?.ranges)].forEach(m=>mark(row,m));
    }
    for(const b of read('hazzard-bookmarks-v1')||[])chapter(b.chapter).bookmarks++;
    const lookup=new Map();
    const qrows=id=>[...(lookup.get(HazzardMCQ.currentId(id))||['unassigned'])].map(chapter);
    const mapping=await safely(async()=>{
      const [{catalog,evidence}]=await Promise.all([HazzardStudyHome.reviewContext(),HazzardMCQ.loadAliases()]);
      for(const [id,questions] of Object.entries(evidence.currentChapters)){
        for(const question of questions){
          if(!lookup.has(question))lookup.set(question,new Set());
          lookup.get(question).add(id);
        }
      }
      const {answers}=HazzardMCQ.readStore();
      for(const q of catalog)if(HazzardMCQ.answered(q,answers[q.id]))qrows(q.id).forEach(r=>r.answered++);
      return 'available';
    });
    for(const m of values(read('hazzard-answer-highlights-v1')?.items))qrows(m.questionId).forEach(r=>mark(r,m));
    for(const [id,entry] of Object.entries(read('hazzard-study-plan-v1')?.errors||{}))if(entry?.rule?.trim())qrows(id).forEach(r=>r.notes++);
    const explanationFlags=values(read(HazzardStorage.explanationFlags.key)?.items).filter(item=>item?.removed===false).length;
    const flags=new Set();
    for(const [id,f] of Object.entries(read(HazzardMCQ.BAD_KEY)?.items||{}))if(f.bad)flags.add(id);
    for(const f of read('hazzard-generated-flags-v1')||[])flags.add(f.id);
    flags.forEach(id=>qrows(id).forEach(r=>r.flags++));
    const dueState=await safely(()=>{
      for(const id of HazzardReview.due())qrows(id).forEach(r=>r.due++);
      return 'available';
    });
    return {chapters:rows,explanationFlags,questionMapping:mapping,dueState,unreadableKeys:invalid};
  }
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
      if(name!=='hazzard-reader-snapshots-v1'&&name!=='hazzard-reader-diagnostics-v1')continue;
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onupgradeneeded=()=>r.transaction.abort()});
      try{
        const stores={};
        for(const store of db.objectStoreNames){
          if(!['snapshots','releases','last','errors'].includes(store))continue;
          stores[store]=await new Promise((resolve,reject)=>{
            const tx=db.transaction(store),s=tx.objectStore(store);
            const snapshot=name==='hazzard-reader-snapshots-v1'&&store==='snapshots';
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
  async function cacheStats(inspect){
    const list=[];
    for(const name of await caches.keys()){
      if(!/^hazzard-shell-v\d+-sources(?:-alternate)?$/.test(name))continue;
      const cache=await caches.open(name),keys=await cache.keys(),reader=name.startsWith('hazzard-shell-');
      const receipt=reader?await cache.match('./.offline-ready').then(r=>r?.json()).catch(()=>null):null;
      const manifest=reader?await cache.match('./asset-list.json').then(r=>r?.json()).catch(()=>null):null;
      const wanted=new Map((manifest?.files||[]).map(f=>[new URL(f.url,location.href).href,f]));
      const check=reader&&(!receipt?.complete||name.includes('-'+inspect+'-'));
      let total=0,stale=0,disappeared=0,next=0;
      const present=new Set(keys.map(k=>k.url));
      // The installer already checked complete packs. Do not read hundreds of MB on the ward.
      if(!check&&manifest){
        const files=[...wanted].filter(([url])=>present.has(url));
        list.push({name,entries:keys.length,receiptComplete:true,missing:wanted.size-files.length,
          listedBytes:files.reduce((n,[,f])=>n+(Number(f.bytes)||0),0)});
        continue;
      }
      async function measure(){
        while(next<keys.length){
          const k=keys[next++],res=await cache.match(k);
          if(!res){disappeared++;continue}
          const expected=wanted.get(k.url);
          if(check&&expected){
            const buffer=await res.arrayBuffer();total+=buffer.byteLength;
            const hash=await crypto.subtle.digest('SHA-256',buffer);
            if(Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,'0')).join('')!==expected.sha256)stale++;
          }else{
            const body=await res.blob();
            total+=body.size;
          }
        }
      }
      await Promise.all(Array.from({length:4},measure));
      list.push({name,entries:keys.length,bodyBytes:total,receiptComplete:reader?!!receipt?.complete:null,changedDuringScan:disappeared,
        ...(check?{missing:manifest?Array.from(wanted.keys()).filter(k=>!present.has(k)).length:null,stale:manifest?stale:null}: {})});
    }
    return list;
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
    const inventory=store=>{try{return storageInventory(window[store])}catch(e){return {unavailable:H.errorType(e)}}};
    return {schema:3,maxBytes:limit,notebookVersion:1,progress,capturedAt:new Date().toISOString(),pageVersion:validVersion(window.HazzardRelease?.version),
      localStorage:inventory('localStorage'),sessionStorage:inventory('sessionStorage'),device:device(),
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
    const [events,history,cache,db,estimate,persisted,chapterCounts]=await Promise.all([
      safely(()=>H.rows('errors')),safely(()=>H.rows('releases')),safely(()=>cacheStats(waiting?.version)),safely(snapshots),
      safely(()=>navigator.storage.estimate()),safely(()=>navigator.storage.persisted()),safely(counts)]);
    out.errors=Array.isArray(events)?events.sort((a,b)=>String(a.at).localeCompare(String(b.at))).slice(-200):events;
    out.updateHistory=Array.isArray(history)?history.map(e=>({version:validVersion(e.version),at:numericTime(Date.parse(e.at))})).sort((a,b)=>String(a.at).localeCompare(String(b.at))).slice(-40):history;
    out.updateTimeline=await safely(H.timeline);
    out.lastUpdateError=await safely(H.lastUpdateError);
    out.caches=cache;const progress=window.HazzardOfflineProgress?.();
    if(progress){
      out.offlineProgress={version:validVersion(progress.version),readyToRead:!!progress.readyToRead};
      if(['downloading','waiting','ready','offline','incomplete'].includes(progress.state))out.offlineProgress.state=progress.state;
      for(const k of ['percent','verifiedFiles','totalFiles','verifiedBytes','totalBytes','verifiedBytesPerSecond','etaSeconds'])
        if(Number.isFinite(progress[k]))out.offlineProgress[k]=progress[k];
    }
    out.indexedDB=db;out.storageEstimate=estimate;out.persisted=persisted;out.counts=chapterCounts;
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
    if(bytes(json)>technicalLimit&&out.counts?.chapters){
      truncated.chapterBreakdown=Object.keys(out.counts.chapters).length;
      delete out.counts.chapters;json=JSON.stringify(out);
    }
    trim('storage',out.localStorage,20);
    trim('session',out.sessionStorage,10);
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
    const answer={answers:0,firstRight:0,firstWrong:0,repeatedOpen:0,slowRight:0,unknownAnswerTime:0,
      firstByHour:{},firstBySittingMinute:{},byTopic:{},afterMiss:{},nextAfterSlowRight:{}};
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
      const key=q.topic??'unknown';
      const topic=answer.byTopic[key]||={firstRight:0,firstWrong:0,repeatedOpen:0,afterMiss:{},slowRight:0};
      if(valid.at(-1)[1]==='w'){
        add(index.openMisses,key,1);
        if(valid.filter(e=>e[1]==='w').length>=2){answer.repeatedOpen++;topic.repeatedOpen++;}
      }
      for(const [i,e] of valid.entries()){
        const ms=e[0]*60000,d=Date.parse(HazzardReview.day(ms));
        if(d<start||d>stop)continue;
        answer.answers++;
        const next=valid[i+1];
        if(e===first){
          const label=e[1]==='c'?'firstRight':'firstWrong';
          answer[label]++;topic[label]++;
          outcome(by(answer.firstByHour,hour.format(ms)),e);
          outcome(by(answer.firstBySittingMinute,e[8]??'unknown'),e);
        }
        if(e[6]==null)answer.unknownAnswerTime++;
        else if(e[1]==='c'&&e[6]>=30){
          answer.slowRight++;topic.slowRight++;
          nextResult(answer.nextAfterSlowRight,'all',next);
        }
        if(e[1]!=='w')continue;
        const exposure=e[7]==null?'unknown':e[7]>=5?'read':'skipped';
        const passage=e[9]==null?'unknown':e[9]?'opened':'notOpened';
        for(const map of [answer.afterMiss,topic.afterMiss]){
          const group=map[exposure]||={};
          nextResult(group,passage,next);
        }
      }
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
      const [{stats}]=await Promise.all([HazzardStudyHome.libraryStats(),HazzardMCQ.loadAliases(),HazzardLoadScript('js/stats.js')]);
      for(const [key,name] of entries(stats.topics))index.topics[key]=HazzardMCQ.topicName(name);
      const m=HazzardStats.model(stats);
      if(m.ready&&m.s.log.ok){
        index.openMisses={};
        index.outcomes=attempts(m,index,today);
        if(full){
          const opened=new Set(days.filter(row=>!row.d.startsWith('W')&&Date.parse(today)-Date.parse(row.d)<30*86400000)
            .flatMap(row=>Object.keys(row.r||{}).map(place=>place.split('/')[0])));
          const yieldByChapter={};
          for(const q of m.questions)if(q.kind==='past')add(yieldByChapter,q.chapter,1);
          index.highYieldNotOpened30d=entries(yieldByChapter).filter(([id,n])=>n>=10&&!opened.has(id))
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
        if(!mark.add||!mark.ch)continue;
        chapter(mark.ch).marks+=mark.add;
        if(mark.h)section(mark.ch+'/'+mark.tab,mark.h).marks+=mark.add;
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
      onceChapters:popular.filter(([,c])=>c.n===1).map(([id])=>label(id)),
      onceTopics:studied.filter(([,q])=>q.n===1).map(([id])=>topic(id)),
      returnDays:Object.fromEntries(popular.filter(([,c])=>c.days.length>1).map(([id,c])=>[id,c.days.slice(1)])),
      readSectionsSec:sections('t'),passedSections:sections('skip',s=>s.skip>0&&!s.n&&!s.t),
      markedChapters:entries(book).filter(([,c])=>c.marks).sort(order('marks')).slice(0,10).map(([id,c])=>[label(id),c.marks]),
      markedSections:sections('marks'),persistent};
  }
  function period({today,days},length,index){
    const minutesByDay={},stop=Date.parse(today);
    for(let offset=length-1;offset>=0;offset--)minutesByDay[new Date(stop-offset*86400000).toISOString().slice(0,10)]=null;
    const time={},controls={},wait={},left={},miss={},questions={},explanations={},duration={};
    let answers=0,sittings=0,seconds=0;
    const observed=[],opened=new Set(),read=new Set();
    let checks=0,unknownSittings=0;const untilReadingSec={},tapsToStudy={};
    for(const row of days){
      if(!Object.hasOwn(minutesByDay,row.d))continue;
      observed.push(row);
      for(const [name,s] of entries(row.s)){
        if(!['Home','Backup','Settings','Diagnostics','What’s new','Chapters','Practice','Guide'].includes(name)){add(time,name,s.t);add(wait,name,s.w);}
      }
      let studied=0;
      for(const [place,r] of entries(row.r)){
        const [chapter,tab]=place.split('/');
        if(tab==='Questions'||chapter==='Medicines')continue;
        if(r.n)opened.add(chapter);
        if(r.studied||r.read||!r.observed&&r.t>=5)read.add(chapter);
      }
      merge(controls,row.c);
      for(const [,elapsed,n,,screen,,end,reading,delay,taps] of row.i||[]){
        if(!n&&!reading){if(reading==null)unknownSittings++;else checks++;continue;}
        studied+=elapsed||0;
        if(delay!=null)add(untilReadingSec,Math.round(delay),1);
        if(taps!=null)add(tapsToStudy,taps,1);
        sittings++;answers+=n;
        if(elapsed!=null)add(duration,elapsed,1);
        if(end==='set')add(left,screen,1);
      }
      seconds+=studied;
      if(studied)minutesByDay[row.d]=tenth(studied/60);
      for(const q of values(row.q)){merge(questions,q.a);merge(explanations,q.e)}
      for(const [box,x] of entries(row.x))add(miss,box,x.miss);
    }
    if(!observed.length)return null;
    for(const name of Object.keys(time))time[name]=tenth(time[name]);
    return {study:studySummary(observed,index),checks,unknownSittings,
      openedWithoutReading:[...opened].filter(id=>!read.has(id)).map(id=>index.chapters[id]||id),
      firstStudy:{seconds:untilReadingSec,taps:tapsToStudy},minutesByDay,activeSec:tenth(seconds),sittings,medianSittingSec:median(duration),answers,
      answersPerSitting:sittings?tenth(answers/sittings):null,
      medianQuestionSec:median(questions),medianExplanationSec:median(explanations),
      topScreensSec:ranked(time,10),topControls:ranked(controls,10),
      unfinishedSets:ranked(left),noResults:ranked(miss),waitsOver1s:ranked(wait)};
  }
  const legend={
    outcomes:'Last seven study days. Repeated open misses use the full current-wording log, including removed reviews. Reading means at least 5 visible seconds. Slow means at least 30 seconds before a correct answer. Unknown means no observation. Next grade may still be pending.',
    landings:'Counts by source, stayed for five active seconds or returned sooner. Resumes compare the last observed section or live question after the break. lookedUp means search or Sections within 20 active seconds of returning.',
    time:'Jerusalem study days from 04:00, including today. Seconds in view stop after 60 s idle. Null means unknown, absent counts in recorded rows mean zero.',
    summary:'7d and 30d before file trimming. Ranked lists give names and counts unless marked Sec. Quick exits within 3 s. Controls include zeros across all retained rows.',
    days:'d date or W + week start. c control counts. f trouble counts by screen and kind. end next steps by result screen.',
    s:'Screens. n opens, t seconds, m median and h longest visit in seconds, b quick exits, f five most frequent origins, w waits over 1 s, z total wait seconds.',
    i:'Sittings by start date, 10 min gap. [hour, active seconds, answers, screens visited, last screen, questions left, ending, reading seconds, seconds and taps before study]. Only sittings with reading or answers enter the study median. set means unfinished, open is still in progress.',
    q:'Set/source. n grades, a seconds to answer, e seconds on explanation, p furthest quarter, each as value to count. right/wrong first tries. Other keys count actions.',
    study:'Top chapters [title, seconds, answers, new marks, days]. once counts one tab or question open. returnDays excludes the first day. Other lists show names and counts or seconds.',
    sections:'[chapter/tab, printed heading, seconds or count]. Passed means skipped without a view. Times split by share of visible text.',
    persistent:'[topic, seconds, open misses]. At least three misses, split at the median time among timed topics. Unseen means no recorded visit.',
    r:'Chapter/tab. n opens, t seconds, p furthest quarter (1–4), read marked as read. h headings by t seconds, n views, skip times scrolled past.',
    topics:'Primary topic number. n question opens, t question seconds, e explanation seconds, right and wrong first tries. openMisses at export across all live questions, null if unavailable.',
    marks:'By ch chapter, tab, h heading, topic and c colour. add or remove highlights, words approximate, note and bookmark additions.',
    opened:'By ch chapter, type and printed title. n opens.',
    tables:'By printed title and chapter, tab and active layout. Opens, layout choices, sideways gestures and closes before 5 seconds.',
    sizes:'New text size by screen. A visit to a reading tab lasting 5 active seconds counts as reading.',
    waits:'Waits longer than one second by the slowest observed resource kind or display phase.',
    x:'Search by box. n searches, miss no result, unknown outcome unavailable, hit result opened, t total seconds to open, l letters typed.',
    u:'Updates. offer offered, take accepted, back seconds to resume by count.',
    omitted:'localRows dropped for local storage limits. days and weeks left out to fit this file.'
  };
  async function usageReport(full=true){
    const source=await HazzardDebug.usage();
    if(!source)return {schema:1,unavailable:'Usage unknown'};
    const {today,days,known}=source;
    const index=await studyIndex(days,full,today);
    const summary={'7d':period(source,7,index)};
    if(!full)return {summary,days,outcomes:index.outcomes};
    summary['30d']=period(source,30,index);
    const controls=Object.fromEntries(known.map(name=>[name,0]));
    for(const day of days)merge(controls,day.c);
    return {schema:1,today,summary,legend,...index,controls,
      omitted:{localRows:source.omitted||0,days:0,weeks:0},days};
  }
  function serialize(out,usage){
    // Keep the original technical limits, then fill the remaining bytes
    // newest first. Count UTF-8 bytes including separators and omission counts.
    const report=JSON.parse(technicalJSON(out));
    report.usage=usage;
    if(!usage?.days)return JSON.stringify(report);
    const rows=usage.days;
    usage.days=[];
    let room=limit-bytes(JSON.stringify(report))-24,first=rows.length;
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
  function showWeek(table,usage){
    const week=usage?.summary?.['7d'];
    const seconds=n=>n==null?'unknown':n+' s';
    const leader=map=>entries(map)[0]?.[0]||'None';
    const duration=n=>n<60?Math.max(1,Math.round(n))+' sec':Math.round(n/60)+' min';
    const body=document.createElement('tbody');
    function row(label,...items){
      const tr=body.insertRow(),th=document.createElement('th');
      th.scope='row';th.dir='auto';th.textContent=label;tr.append(th);
      for(const item of items){
        const td=tr.insertCell();
        if(items.length===1)td.colSpan=3;
        td.textContent=item;
      }
    }
    const chapters=week?.study?.topChapters||[],result=usage?.outcomes;
    const studied=week?.sittings?chapters.filter(([,seconds,answers,marks])=>seconds>=5||answers||marks):[];
    row('Answers',result?.answers??week?.answers??'Unknown');
    row('First tries',result?result.firstRight+' right · '+result.firstWrong+' wrong':'Unknown');
    row('Wrong twice or more, still open (all time)',result?.repeatedOpen??'Unknown');
    if(!week||!week.sittings)row('Study time',usage?.days?'No study sittings recorded yet':'Unknown');
    else{
      const days=values(week.minutesByDay).filter(n=>n!==null).length;
      row('Study time',duration(week.activeSec)+' in '+days+(days===1?' day':' days'));
      const count=week.sittings,typical=week.medianSittingSec;
      row('Study pattern',count+(count===1?' sitting':' sittings')+
        (typical==null?'':(count===1?' of ':', usually ')+duration(typical)));
      if(week.medianQuestionSec!=null||week.medianExplanationSec!=null)
        row('Median time','Question '+seconds(week.medianQuestionSec)+' · Explanation '+seconds(week.medianExplanationSec));
      row('Most time',leader(week.topScreensSec));
      row('Searches',sum(week.noResults)+' with no result');
      row('Waits over 1 s',sum(week.waitsOver1s));
    }
    row('Opened without reading',week?.openedWithoutReading.join(', ')||(usage?.days?'None':'Unknown'));
    if(studied.length){
      const header=body.insertRow();
      for(const title of ['Chapter','Min','Questions','Marks']){
        const th=document.createElement('th');
        th.scope='col';th.textContent=title;header.append(th);
      }
      for(const [name,time,answers,marks] of studied.slice(0,3))row(name,time>0&&time<3?'<0.1':tenth(time/60),answers,marks);
    }
    table.tBodies[0]?.remove();table.append(body);
  }
  HazzardDebug.exportReport=async()=>{
    const [report,usage]=await Promise.all([capture(),usageReport()]);
    if(!usage||usage.unavailable)throw Error(H.trouble.diagnostics);
    return JSON.parse(serialize(report,usage));
  };
  function start(){
    const section=document.getElementById('readerDebug');if(!section)return;
    section.insertAdjacentHTML('beforeend',`
      <div class="debug-actions"><button type="button" data-debug="copy">Copy</button><button type="button" data-debug="save">Save file</button><button type="button" data-debug="clear">Clear log</button></div>
      <dialog id="clearDebugLog" aria-labelledby="clearDebugQuestion"><p id="clearDebugQuestion">What do you want to clear? Your notebook is kept.</p>
        <form method="dialog"><button autofocus data-debug="cancel">Cancel</button><button data-debug="errors">Errors only</button><button data-debug="all">Errors and usage</button></form>
      </dialog>
      <table><caption>Last 7 days</caption></table>
      <p>Save file includes your notes, answers and diagnostics. Copy shares only errors and timings.</p>
      <p role="status"></p>
      <textarea aria-label="Select diagnostics to copy" readonly hidden></textarea><pre></pre>`);
    const table=section.querySelector('table'),dialog=section.querySelector('dialog');
    const status=section.querySelector('[role=status]'),pre=section.querySelector('pre'),area=section.querySelector('textarea');
    const summary=document.createElement('p');summary.className='meta';
    status.before(summary);
    function describe(records){
      summary.textContent=records&&!records.unavailable?
        records.errors+(records.errors===1?' error':' errors')+' · '+records.releases+(records.releases===1?' release':' releases')+
          ' · '+records.updateEvents+(records.updateEvents===1?' update event':' update events'):'';
    }
    HazzardDebug.show=async()=>{
      await H.release(window.HazzardRelease?.version);
      const [records,usage]=await Promise.all([safely(H.totals),safely(()=>usageReport(false))]);
      showWeek(table,usage);describe(records);pre.textContent=JSON.stringify({records,...basic()},null,2);
    };
    let busy=false;
    section.addEventListener('click',async event=>{
      const action=event.target.closest('[data-debug]')?.dataset.debug;if(!action||busy)return;
      busy=true;
      try{
        if(action==='clear'){dialog.showModal();return}
        if(action==='cancel')return;
        area.hidden=true;area.value='';
        if(action==='errors'||action==='all'){
          pre.textContent='';
          try{
            await H.clear();localStorage.removeItem(KEY);HazzardDebug.clearSamples();
            if(action==='all'&&await HazzardDebug.clearUsage()===false)throw Error();
            status.textContent=action==='all'?'Errors and usage cleared.':'Errors cleared.';
          }catch{status.textContent='The log could not be fully cleared. Try again.'}
          describe(await safely(H.totals));showWeek(table,await safely(()=>usageReport(false)));return;
        }
        if(action==='save'){
          status.textContent='Preparing backup…';
          await HazzardDebug.saveNotebook();
          status.textContent=document.querySelector('#backupStatus')?.textContent||'';
          return;
        }
        status.textContent='Preparing errors and timings…';
        const report=await capture();
        // The clipboard is for a support conversation. Omit usage, the backup,
        // storage keys and the sequence of controls and screens.
        const {schema,capturedAt,pageVersion,performance}=report;
        const errors=Array.isArray(report.errors)?report.errors.map(({before,...entry})=>entry):[];
        const {actions,events,...timings}=performance||{};
        const json=technicalJSON({schema,capturedAt,pageVersion,performance:timings,errors});
        pre.textContent=JSON.stringify(JSON.parse(json),null,2);
        try{await navigator.clipboard.writeText(json);status.textContent='Errors and timings copied.'}
        catch{area.hidden=false;area.value=json;area.select();status.textContent='Select and copy the errors and timings below.'}
      }catch{status.textContent=HazzardHealth.trouble.diagnostics}finally{busy=false}
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
