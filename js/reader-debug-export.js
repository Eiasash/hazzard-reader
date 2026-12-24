/* Loaded only for Settings > Diagnostics. The reader keeps bounded samples from launch. */
(() => {
  'use strict';
  const limit=64*1024;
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
      pageVersion:out.pageVersion,omitted:{oversize:true},workers:out.workers,performance:HazzardDebug.recent(),
      errors:Array.isArray(out.errors)?out.errors.slice(-6):[],lastUpdateError:out.lastUpdateError});
    return json;
  }
  function start(){
    const section=document.getElementById('readerDebug');if(!section)return;
    section.insertAdjacentHTML('beforeend','<div class="debug-actions"><button type="button" data-debug="copy">Copy</button><button type="button" data-debug="save">Save file</button><button type="button" data-debug="clear">Clear log</button></div><p role="status">Up to 64 KiB. Includes recent screens, actions and timings. No answers, notes or typed text.</p><textarea aria-label="Select diagnostics to copy" readonly hidden></textarea><pre></pre>');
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
      const records=await safely(H.totals);
      describe(records);pre.textContent=JSON.stringify({records,...basic()},null,2);
    };
    let busy=false;
    section.addEventListener('click',async event=>{
      const action=event.target.closest('[data-debug]')?.dataset.debug;if(!action||busy)return;
      busy=true;
      try{
        if(action==='clear'){await H.clear();localStorage.removeItem(KEY);HazzardDebug.clearSamples();
          area.hidden=true;area.value='';pre.textContent='';
          describe(await safely(H.totals));status.textContent='Log cleared.';return}
        area.hidden=true;area.value='';status.textContent='Measuring cached files…';
        const report=await capture();describe(report.records);
        const json=serialize(report);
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
