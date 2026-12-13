/* Registered before reader startup so an interrupted load can still be diagnosed. */
(() => {
  'use strict';
  const H=HazzardHealth, encoder=new TextEncoder(), KEY='hazzard-debug-log-v1';
  const bytes=s=>encoder.encode(s).length;
  const round=n=>Number.isFinite(n)?Math.round(n):null;
  const safely=async action=>{try{return await action()}catch(e){return {unavailable:H.errorType(e)}}};
  const values=o=>Object.values(o||{});
  const numericTime=n=>Number.isFinite(n)&&n>0&&n<8640000000000000?new Date(n).toISOString():null;
  const validVersion=v=>/^v\d+$/.test(v)?v:null;
  const sw=navigator.serviceWorker;
  function observe(kind,callback) {
    if (!window.PerformanceObserver?.supportedEntryTypes?.includes(kind))return false;
    const observer=new PerformanceObserver(list=>list.getEntries().forEach(callback));
    observer.observe({type:kind,buffered:true});return true;
  }
  // Never collect DOM text, values, raw URLs, arguments, answer indices or error messages.
  const limit=64*1024, events=[], opens=[], stalls=[], restores=[], timing={};
  const keep=(list,item,max=30)=>{list.push(item);if(list.length>max)list.shift();return item};
  const stamp=()=>new Date().toISOString();
  function destination(url){
    const p=url.searchParams,id=p.get('chapter'),panel=p.get('panel'),tab=p.get('tab');
    const modal=['backup','diagnostics','notebook','tools','practice','guide','whatsNew','syllabus','cram'].includes(panel)?panel:null;
    const page=['home','settings','chapters','flashcards','notebook'].includes(tab)?tab:null;
    if(modal||page)return {route:modal||page,tab:page||modal};
    if(p.has('stats'))return {route:url.hash==='#weak-spots'?'weak-spots':'progress',tab:'progress'};
    if(p.has('practice'))return {route:'practice',tab:'practice'};
    if(id==='bank'||id==='mock'){
      const route=p.has('overdue')?'overdue':p.has('bonus')?'next':p.has('today')?'today':p.has('simulation')?'exam':p.has('weakDrill')?'weak-spots':
        p.has('review')?'reviews':p.has('saved')||url.hash==='#saved'?'saved':p.has('browse')?'directory':id;
      return {route,tab:'questions'};
    }
    if(id==='drugs')return {route:'medicines',tab:'medicines'};
    if(/^(?:H?\d{1,3}s?|laws?|articles)$/.test(id))return {route:id,tab:p.get('view')==='questions'||p.has('q')?'questions':
      p.get('focus')==='revision'?'revision':id.endsWith('s')?'summary':'book'};
    return {route:'home',tab:'home'};
  }
  let where=destination(new URL(location.href)),action='launch',current,first=true,input=0;
  const context=()=>({...where,action});
  H.setContext(()=>({...context(),before:events.slice(-6)}));
  let progress=null;
  addEventListener('hazzard-today-progress',e=>{
    if(!e.detail)return;
    const fields=['done','left','total','answered','new','reviews','overdue'];
    progress=Object.fromEntries(fields.filter(k=>Number.isSafeInteger(e.detail[k])).map(k=>[k,e.detail[k]]));
  });
  const controls=[
    ['[data-debug]','diagnostics'],['#readerUpdateButton,#chapterUpdate','update'],['#downloadOffline','download'],['#redownloadOffline','download again'],
    ['.open-table,.open-printed-table','table viewer'],['.reading-table-title','toggle table'],['.table-bookmark','bookmark'],
    ['[data-option]','answer'],['[data-mcq]','question control'],['[data-review-link]','today'],
    ['.chapter-switch a','chapter tab'],['[data-tab]','tab'],['[data-panel]','panel'],['[data-size]','font size'],
    ['[data-theme-choice]','theme'],['#restoreNotebook','restore backup'],['[data-mark-key]','highlight'],
    ['summary','section'],['a[href]','link'],['button','button']
  ];
  const remember=type=>keep(events,{at:stamp(),type,...context()});
  document.addEventListener('click',e=>{
    const el=e.target.closest?.('a,button,summary,[data-mark-key]');if(!el)return;
    action=controls.find(([selector])=>el.matches(selector))?.[1]||'control';
    remember('tap');
  },true);
  for(const type of ['pointerdown','wheel','keydown'])addEventListener(type,()=>{input++},{capture:true,passive:true});
  addEventListener('popstate',()=>{action='back or forward';remember('history')},true);
  function begin(url){
    where=destination(url);
    current=keep(opens,{at:stamp(),...where,cold:first,start:first?0:performance.now(),firstRenderMs:null,settledMs:null,
      shifts:0,shiftScore:0,largestShift:0},20);
    first=false;remember('open');
  }
  function ready(){
    const row=current;if(!row)return;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(current!==row)return;
      row.firstRenderMs=round(performance.now()-row.start);
      // Wait for a quiet interval. Count the last changed frame, excluding the wait itself.
      row.settledMs=row.firstRenderMs;
      row.lastPaint=performance.now();
      row.input=input;
    }));
  }
  document.addEventListener('reader-route-ready',ready);
  const during=t=>opens.findLast(r=>r.start<=t);
  const shiftsSupported=observe('layout-shift',e=>{
    const r=during(e.startTime);if(!r)return;
    r.shifts++;r.largestShift=Math.max(r.largestShift,round(e.value*10000)/10000);
    if(!e.hadRecentInput)r.shiftScore=round((r.shiftScore+e.value)*10000)/10000;
    if(r.input===input&&e.startTime>r.lastPaint&&e.startTime-r.lastPaint<=1000){
      r.lastPaint=e.startTime;r.settledMs=round(e.startTime-r.start);
    }
  });
  function expectScroll(el,wanted,place){
    if(!el||!Number.isFinite(wanted))return;
    const row=current,before=input;
    setTimeout(()=>{
      if(row!==current||before!==input||!el.isConnected)return;
      const landed=round(el.scrollTop);
      if(Math.abs(landed-wanted)>3)keep(restores,{at:stamp(),...where,place,wanted:round(wanted),landed},12);
    },400);
  }
  for(const kind of ['longtask','long-animation-frame']){
    const stat={count:0,totalMs:0,worstMs:0};
    stat.supported=observe(kind,e=>{
      const ms=round(e.duration),r=during(e.startTime)||where;
      stat.count++;stat.totalMs+=ms;stat.worstMs=Math.max(stat.worstMs,ms);
      const s=e.scripts?.reduce((a,b)=>!a||a.duration<b.duration?b:a,null);
      const entry={at:numericTime(performance.timeOrigin+e.startTime),route:r.route,tab:r.tab,kind,ms,
        script:H.pathOnly(s?.sourceURL),position:round(s?.sourceCharPosition),scriptMs:round(s?.duration),layoutMs:round(s?.forcedStyleAndLayoutDuration)};
      keep(stalls,entry);
      if(!stat.worst||ms>stat.worst.ms)stat.worst=entry;
    });
    timing[kind]=stat;
  }
  function recent(){
    return {events:events.slice(),opens:opens.map(({start,input,lastPaint,...row})=>row),stalls:stalls.slice(),restores:restores.slice(),shiftsSupported};
  }
  const failed=[];
  function failedFetch(url,status){
    keep(failed,{at:stamp(),...where,path:H.pathOnly(url),status});
  }

  observe('resource',e=>{if(e.initiatorType!=='fetch'&&e.responseStatus>=400)failedFetch(e.name,e.responseStatus)});
  sw?.addEventListener('message',e=>{
    const d=e.data;
    if(d?.type==='HAZZARD_SW_ERROR'&&e.source?.scriptURL===new URL('sw.js',location.href).href&&d.path&&Number.isInteger(d.status))failedFetch(d.path,d.status);
  });
  const originalFetch=window.fetch;
  window.fetch=async function(input,...args){
    const url=input instanceof Request?input.url:input;
    try{const response=await originalFetch.call(this,input,...args);if(!response.ok)failedFetch(url,response.status);return response}
    catch(e){if(e?.name!=='AbortError')failedFetch(url,0);throw e}
  };
  for(const level of ['warn','error']){
    const original=console[level];
    console[level]=function(...args){H.error('console '+level,args.find(v=>v instanceof Error));return original.apply(this,args)};
  }
  addEventListener('error',e=>{
    const raw=e.filename||e.target?.currentSrc||e.target?.src||e.target?.href;
    H.error(e.target===window?'page':'resource',e.error||e,{path:raw?H.pathOnly(raw):null,line:e.lineno||null,column:e.colno||null});
  },true);
  addEventListener('unhandledrejection',e=>H.error('unhandled rejection',e.reason));
  // Values are counted locally. Never serialize notebook records, arbitrary messages, URL queries or hash fragments.
  function storageInventory(store){
    const result=[];
    for(let i=0;i<store.length;i++){
      const key=store.key(i);
      if(!/^(?:(?:stage-a-highlights-v1|hazzard-number-points):(?:H?\d{1,3}s?|laws?|articles|bank|mock)|stage-a-display-v4|hazzard-(?:answer-highlights|attempt-crossouts|backup-reminder|backup-sent|bookmarks|chapters-sort|cloud-state|debug-log|drills|exam-simulation|failed-error-notes|flashcard-decks|flashcards|generated-flags|last-backup|last-screen|mcq(?:-bad|-flags|-id-aliases|-israeli-system|-log|-papers|-review|-saved|-view)?|missed|mock|place|practice-place|practice-settings|question-cursors|reading-progress|recent-chapters|removals|screen-resume|study-plan|timer|today-line|unplaced-seen|weak-practice|whats-new-seen)-v\d{1,3}(?:-r\d+)?)(?:-unreadable-[0-9-]+)?$/.test(key))continue;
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
    const mapping=await safely(async()=>{
      const res=await fetch('data/home-question-summary.json');
      if(!res.ok)throw Error();
      const {questions,chapters}=await res.json();
      for(const [id,indices] of Object.entries(chapters)){
        for(const i of indices){
          const q=questions[i]?.[0];if(!q)continue;
          if(!lookup.has(q))lookup.set(q,new Set());lookup.get(q).add(id);
        }
      }
      return 'available';
    });
    const qrows=id=>[...(lookup.get(window.HazzardMCQ?.currentId(id)||id)||['unassigned'])].map(chapter);
    const answers=read('hazzard-mcq-v1')?.answers||{};
    const checked=window.HazzardMCQ?.currentAnswers(answers)||answers;
    for(const [id,a] of Object.entries(checked))if(a.checked)qrows(id).forEach(r=>r.answered++);
    for(const m of values(read('hazzard-answer-highlights-v1')?.items))qrows(m.questionId).forEach(r=>mark(r,m));
    for(const [id,entry] of Object.entries(read('hazzard-study-plan-v1')?.errors||{}))if(entry?.rule?.trim())qrows(id).forEach(r=>r.notes++);
    const flags=new Set();
    for(const [id,f] of Object.entries(read('hazzard-mcq-bad-v1')?.items||{}))if(f.bad)flags.add(id);
    for(const f of read('hazzard-generated-flags-v1')||[])flags.add(f.id);
    flags.forEach(id=>qrows(id).forEach(r=>r.flags++));
    const reviews=read('hazzard-mcq-review-v1');
    const dueState=await safely(()=>{
      if(!reviews)return 'available';
      if(!window.HazzardReview)throw Error();
      for(const id of HazzardReview.due(reviews))qrows(id).forEach(r=>r.due++);
      return 'available';
    });
    return {chapters:rows,questionMapping:mapping,dueState,unreadableKeys:invalid};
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
    const nav=performance.getEntriesByType('navigation')[0];
    const fields=['redirectEnd','domainLookupEnd','connectEnd','requestStart','responseStart','responseEnd','domInteractive','domContentLoadedEventEnd','loadEventEnd'];
    const inventory=store=>{try{return storageInventory(window[store])}catch(e){return {unavailable:H.errorType(e)}}};
    return {schema:3,maxBytes:limit,notebookVersion:1,progress,capturedAt:new Date().toISOString(),pageVersion:validVersion(window.HazzardRelease?.version),
      localStorage:inventory('localStorage'),sessionStorage:inventory('sessionStorage'),device:device(),
      performance:{navigationMs:Object.fromEntries(fields.map(k=>[k,round(nav?.[k])])),...timing,...recent(),failedFetches:failed.slice()}};
  }
  async function capture(){
    const out=basic(),reg=await safely(()=>sw?.getRegistration());
    const [controlling,waiting,installing]=await Promise.all([sw?.controller,reg?.waiting,reg?.installing].map(workerInfo));
    out.workers={controlling,waiting,installing};
    if(controlling?.version)await H.release(controlling.version,'observed controller');
    const previous=await safely(()=>readJSON(KEY));
    const legacy=(Array.isArray(previous?.entries)?previous.entries:[]).filter(Boolean).map(e=>({at:numericTime(Date.parse(e.at)),source:['warn','error','rejection'].includes(e.level)?e.level:'legacy',type:'Legacy event'}));
    const [events,history,cache,db,estimate,persisted,chapterCounts]=await Promise.all([
      safely(()=>H.rows('errors')),safely(()=>H.rows('releases')),safely(()=>cacheStats(waiting?.version)),safely(snapshots),
      safely(()=>navigator.storage.estimate()),safely(()=>navigator.storage.persisted()),safely(counts)]);
    out.errors=Array.isArray(events)?legacy.concat(events).sort((a,b)=>String(a.at).localeCompare(String(b.at))).slice(-200):events;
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
  function serialize(out){
    const truncated=out.omitted={},p=out.performance;
    let json=JSON.stringify(out);
    const trim=(name,items,leave)=>{
      if(!Array.isArray(items))return;
      while(items.length>leave&&bytes(json)>limit){
        const n=Math.ceil((items.length-leave)/3);
        items.splice(0,n);truncated[name]=(truncated[name]||0)+n;
        json=JSON.stringify(out);
      }
    };
    trim('errors',out.errors,12);
    trim('releases',out.updateHistory,8);
    trim('failed',p.failedFetches,8);
    trim('stalls',p.stalls,5);
    if(bytes(json)>limit&&out.counts?.chapters){
      truncated.chapterBreakdown=Object.keys(out.counts.chapters).length;
      delete out.counts.chapters;json=JSON.stringify(out);
    }
    trim('storage',out.localStorage,20);
    trim('session',out.sessionStorage,10);
    if(bytes(json)>limit)json=JSON.stringify({schema:out.schema,maxBytes:limit,capturedAt:out.capturedAt,
      pageVersion:out.pageVersion,omitted:{oversize:true},workers:out.workers,performance:recent(),
      errors:Array.isArray(out.errors)?out.errors.slice(-6):[],lastUpdateError:out.lastUpdateError});
    return json;
  }
  function start(){
    const section=document.getElementById('readerDebug');if(!section)return;
    section.insertAdjacentHTML('beforeend','<div class="debug-actions"><button type="button" data-debug="copy">Copy</button><button type="button" data-debug="save">Save as file</button><button type="button" data-debug="clear">Clear log</button></div><p role="status">Up to 64 KiB. Includes recent screens, actions and timings. No answers, notes or typed text.</p><textarea aria-label="Select diagnostics to copy" readonly hidden></textarea><pre></pre>');
    const status=section.querySelector('[role=status]'),pre=section.querySelector('pre'),area=section.querySelector('textarea');
    window.HazzardDebug={begin,expectScroll,show:()=>{pre.textContent=JSON.stringify(basic(),null,2);}};
    let busy=false;
    section.addEventListener('click',async event=>{
      const action=event.target.closest('[data-debug]')?.dataset.debug;if(!action||busy)return;
      busy=true;
      try{
        if(action==='clear'){await H.clear();localStorage.removeItem(KEY);for(const a of [failed,events,opens,stalls,restores])a.length=0;
          for(const stat of values(timing)){stat.count=stat.totalMs=stat.worstMs=0;delete stat.worst}
          status.textContent='Log cleared.';return}
        area.hidden=true;area.value='';status.textContent='Measuring cached files…';
        const json=serialize(await capture());
        pre.textContent=JSON.stringify(JSON.parse(json),null,2);
        if(action==='copy'){
          try{await navigator.clipboard.writeText(json);status.textContent='Copied.'}
          catch{area.hidden=false;area.value=json;area.select();status.textContent='Select and copy the diagnostics below.'}
        }else{
          const url=URL.createObjectURL(new Blob([json],{type:'application/json'})),a=document.createElement('a');
          a.href=url;a.download='hazzard-debug-'+new Date().toISOString().replace(/[:.]/g,'-')+'.json';a.click();
          setTimeout(()=>URL.revokeObjectURL(url),60000);status.textContent='Diagnostics downloaded.';
        }
      }catch{status.textContent='Diagnostics could not be prepared. Try again.'}finally{busy=false}
    });
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
})();
