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
  const timing={};
  for(const kind of ['longtask','long-animation-frame']){
    const stat={count:0,totalMs:0,worstMs:0};
    stat.supported=observe(kind,e=>{stat.count++;stat.totalMs+=round(e.duration);stat.worstMs=Math.max(stat.worstMs,round(e.duration))});
    timing[kind]=stat;
  }
  const failed=[];
  function failedFetch(url,status){
    failed.push({at:new Date().toISOString(),path:H.pathOnly(url),status});if(failed.length>200)failed.shift();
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
    H.error(e.target===window?'page':'resource',e.error,{path:raw?H.pathOnly(raw):null,line:e.lineno||null,column:e.colno||null});
  },true);
  addEventListener('unhandledrejection',e=>H.error('unhandled rejection',e.reason));
  // Values are counted locally. Never serialize notebook records, arbitrary messages, URL queries or hash fragments.
  function storageInventory(store){
    const result=[];
    for(let i=0;i<store.length;i++){
      const key=store.key(i);
      if(key&&/^(?:hazzard-|stage-a-(?:display-|highlights-))/.test(key))result.push({key,bytes:bytes(store.getItem(key)||'')});
    }
    return result.sort((a,b)=>a.key.localeCompare(b.key));
  }
  function readJSON(key){const raw=localStorage.getItem(key);return raw===null?null:JSON.parse(raw)}
  async function counts(){
    const rows={},invalid=[];
    const read=key=>{try{return readJSON(key)}catch{invalid.push(key);return null}};
    function chapter(id){
      const safe=/^(?:\d{1,3}s?|laws?|articles|bank|mock|ima-[\w-]{1,60})$/.test(id)?id:'unassigned';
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
      const match=/^stage-a-highlights-v1:(\d+s?|laws?|articles|bank|mock)$/.exec(key);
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
    for(const key of ['hazzard-mcq-flags-v1','hazzard-mcq-israeli-system-v1']){
      for(const [id,f] of Object.entries(read(key)?.flags||{}))if(f.hidden)flags.add(id);
    }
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
      // Private question packs stay out of the report entirely (not even their counts).
      if(!name?.startsWith('hazzard-')||name==='hazzard-private-packs-v1')continue;
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open(name);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onupgradeneeded=()=>r.transaction.abort()});
      try{
        const stores={};
        for(const store of db.objectStoreNames){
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
      const cache=await caches.open(name),keys=await cache.keys(),reader=name.startsWith('hazzard-shell-');
      const receipt=reader?await cache.match('./.offline-ready').then(r=>r?.json()).catch(()=>null):null;
      const manifest=reader?await cache.match('./asset-list.json').then(r=>r?.json()).catch(()=>null):null;
      const wanted=new Map((manifest?.files||[]).map(f=>[new URL(f.url,location.href).href,f]));
      const check=reader&&(!receipt?.complete||name.includes('-'+inspect+'-'));
      let total=0,stale=0,disappeared=0,next=0;
      const present=new Set(keys.map(k=>k.url));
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
    return {userAgent:navigator.userAgent,viewport:[innerWidth,innerHeight],dpr:devicePixelRatio,visualZoom:v?.scale??null,desktopZoom:null,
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
    return {schema:2,capturedAt:new Date().toISOString(),pageVersion:validVersion(window.HazzardRelease?.version),
      localStorage:inventory('localStorage'),sessionStorage:inventory('sessionStorage'),device:device(),
      performance:{navigationMs:Object.fromEntries(fields.map(k=>[k,round(nav?.[k])])),...timing,failedFetches:failed.slice()}};
  }
  async function capture(){
    const out=basic(),reg=await safely(()=>sw?.getRegistration());
    const [controlling,waiting,installing]=await Promise.all([sw?.controller,reg?.waiting,reg?.installing].map(workerInfo));
    out.workers={controlling,waiting,installing};
    if(controlling?.version)await H.release(controlling.version,'observed controller');
    const previous=await safely(()=>readJSON(KEY));
    const legacy=(previous?.entries||[]).map(e=>({at:numericTime(Date.parse(e.at)),source:['warn','error','rejection'].includes(e.level)?e.level:'legacy',type:'Legacy event'}));
    const [events,history,cache,db,estimate,persisted,chapterCounts]=await Promise.all([
      safely(()=>H.rows('errors')),safely(()=>H.rows('releases')),safely(()=>cacheStats(waiting?.version)),safely(snapshots),
      safely(()=>navigator.storage.estimate()),safely(()=>navigator.storage.persisted()),safely(counts)]);
    out.errors=Array.isArray(events)?legacy.concat(events).sort((a,b)=>String(a.at).localeCompare(String(b.at))).slice(-200):events;
    out.updateHistory=history;
    out.lastUpdateError=await safely(async()=>(await H.rows('last'))[0]||null);
    out.caches=cache;out.offlineProgress=window.HazzardOfflineProgress?.()??null;
    out.indexedDB=db;out.storageEstimate=estimate;out.persisted=persisted;out.counts=chapterCounts;
    out.lastBackupFile=await safely(()=>numericTime(Number(localStorage.getItem('hazzard-last-backup-v1'))));
    out.lastBackupSent=await safely(()=>numericTime(readJSON('hazzard-backup-sent-v1')?.at));
    return out;
  }
  function start(){
    const section=document.getElementById('readerDebug');if(!section)return;
    section.insertAdjacentHTML('beforeend','<div class="debug-actions"><button type="button" data-debug="copy">Copy</button><button type="button" data-debug="save">Save as file</button><button type="button" data-debug="clear">Clear log</button></div><p role="status">Diagnostics stay on this device.</p><textarea aria-label="Select diagnostics to copy" readonly hidden></textarea><pre></pre>');
    const status=section.querySelector('[role=status]'),pre=section.querySelector('pre'),area=section.querySelector('textarea');
    section.addEventListener('toggle',()=>{
      if(section.open)pre.textContent=JSON.stringify(basic(),null,2);
      if(document.querySelector('#panel[open]')?.dataset.currentPane==='tools'){
        const url=new URL(location.href);
        if(section.open)url.searchParams.set('debug','1');else url.searchParams.delete('debug');
        history.replaceState(history.state,'',url);
      }
    });
    let busy=false;
    section.addEventListener('click',async event=>{
      const action=event.target.closest('[data-debug]')?.dataset.debug;if(!action||busy)return;
      busy=true;
      try{
        if(action==='clear'){await H.clear();localStorage.removeItem(KEY);failed.length=0;status.textContent='Log cleared.';return}
        status.textContent='Measuring cached files…';
        const json=JSON.stringify(await capture());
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
