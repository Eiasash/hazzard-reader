// A tab can survive the browser closing its IndexedDB connections.
// Share opens, not transactions or data, between callers of each database.
self.HazzardDatabase = (name, create, blocked, disconnected) => {
  let current, opening;
  function forget(db) {
    if (current !== db) return;
    current = null;
    db.close();
    disconnected?.();
  }
  function open() {
    if (current) return Promise.resolve(current);
    return opening ||= new Promise((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      let cancelled = false;
      req.onupgradeneeded = () => create(req.result);
      req.onerror = () => reject(req.error);
      if (blocked) req.onblocked = () => { cancelled = true; reject(Error(blocked)); };
      req.onsuccess = () => {
        const db = req.result;
        if (cancelled) { db.close(); return; }
        db.onclose = db.onversionchange = () => forget(db);
        current = db;
        resolve(db);
      };
    }).finally(() => { opening = null; });
  }
  async function run(stores, mode, work, options) {
    for (let attempt = 0; ; attempt++) {
      const db = current || await open();
      try {
        let tx;
        try { tx = db.transaction(stores, mode, options); }
        catch (error) {
          if (!options || error.name !== 'TypeError') throw error;
          tx = db.transaction(stores, mode);
        }
        return await new Promise((resolve, reject) => {
          let result;
          tx.oncomplete = () => resolve(result?.result);
          tx.onabort = () => reject(tx.error || new DOMException('Transaction aborted', 'AbortError'));
          try { result = work(tx); }
          catch (error) { tx.abort(); reject(error); }
        });
      } catch (error) {
        // A failed/aborted transaction has not committed. Retry once on
        // a new connection. Never turn a quota or data failure into success.
        if (attempt || !['InvalidStateError', 'AbortError'].includes(error.name)) throw error;
        forget(db);
      }
    }
  }
  return {open, run};
};

/* Content-free diagnostics shared by the page and service worker. */
self.HazzardHealth = (() => {
  const now = () => new Date().toISOString();
  const database = HazzardDatabase('hazzard-reader-diagnostics-v1',db=>{
    db.createObjectStore('releases',{keyPath:'version'});
    db.createObjectStore('errors',{autoIncrement:true});
    db.createObjectStore('last');
  });
  function errorType(e) {
    const name=e?.name;
    return ['TypeError','ReferenceError','SyntaxError','RangeError','AbortError','QuotaExceededError','NotFoundError','InvalidStateError','NetworkError','SecurityError','DataError','TimeoutError'].includes(name)?name:'Error';
  }
  function pathOnly(raw){
    try {
      if(typeof raw!=='string'||!raw)return null;
      if(['[external]','[other app]','[other path]'].includes(raw))return raw;
      const url=new URL(raw,self.location.href);
      if(url.origin!==self.location.origin)return '[external]';
      const base=new URL('./',self.location.href).pathname;
      if(!url.pathname.startsWith(base))return '[other app]';
      const part=url.pathname.slice(base.length);
      return part.length<=180&&/^(?:(?:js|css|icons|chapters|data|guide|fonts)\/[\w./-]+\.(?:js|css|json|md|png|webp|jpe?g|svg|gif|woff2)|offline-packs\/[a-z0-9-]+\.[a-f0-9]{64}\.bin|(?:index|guide)\.html|sw\.js|(?:asset-list|manifest)\.json|app\.webmanifest|)$/.test(part)?url.pathname:'[other path]';
    } catch{return null}
  }
  async function write(store,operation) {
    try{
      await database.run(store,'readwrite',tx=>operation(tx.objectStore(store)));
    }catch{} // Diagnostics storage is optional.
  }
  // Keep code locations only. Never persist the exception text, function names or a URL's query or hash.
  function frames(stack){
    const result=[];
    if(typeof stack!=='string')return result;
    for(const line of stack.slice(0,12000).split('\n').slice(1)){
      const match=/^\s*at (?:.*?\()?(https?:\/\/\S+):(\d{1,8}):(\d{1,8})\)?$/.exec(line);
      if(!match)continue;
      const path=pathOnly(match[1]);
      if(!path?.startsWith('/'))continue;
      result.push({path,line:Number(match[2]),column:Number(match[3])});
      if(result.length===5)break;
    }
    return result;
  }
  let context;
  const label=value=>typeof value==='string'&&/^[a-zA-Z0-9 -]{1,60}$/.test(value);
  const version=value=>typeof value==='string'&&/^v\d{1,8}$/.test(value);
  function current(){
    try{return context?.()||{};}catch{return {};}
  }
  const reasons=['Wrong offline file list','Missing offline file','Invalid offline file','Hash mismatch','Update incomplete','Offline download interrupted','Failed to fetch','Failed to register a ServiceWorker','Release changed','Download failed','Network request failed','HTTP error','ResizeObserver loop','Script error','An offline download is already running in another tab'];
  // Only worker install errors carry messages. Keep known browser/installer
  // diagnostics, never arbitrary exception strings or request parameters.
  const installMessages=[...reasons,'Invalid offline pack','Incomplete offline pack index',
    'Invalid packed length','Invalid unpacked length','Incomplete offline pack','Offline pack index mismatch',
    'Missing offline file list','Unexpected end of JSON input','Failed to execute',
    'NetworkError when attempting to fetch resource.','Load failed','The operation was aborted.'];
  function installMessage(text){
    if(typeof text!=='string')return;
    const message=text.trim();
    if(/^(?:self\.)?HazzardHealth(?:\.(?:trace|frames|pathOnly|release|error))? is (?:not a function|not defined)$/u.test(message))return message;
    const known=installMessages.find(m=>message===m||message.startsWith(m+':')||message.startsWith(m+' '));
    if(known==='Failed to execute'){
      return /^Failed to execute '[a-zA-Z]+' on '(?:Cache|CacheStorage|Response|Request|ServiceWorkerGlobalScope|IDBDatabase)'/u.exec(message)?.[0];
    }
    return known;
  }
  function details(data){
    const out={};
    for(const key of ['route','tab','action','via'])if(label(data[key]))out[key]=data[key];
    for(const key of ['version','nextVersion'])if(version(data[key]))out[key]=data[key];
    for(const key of ['line','column','status','quota','usage','cacheBytes','percent'])if(Number.isSafeInteger(data[key])&&data[key]>=0)out[key]=data[key];
    for(const key of ['online','ready','hidden'])if(typeof data[key]==='boolean')out[key]=data[key];
    if(typeof data.cache==='string'&&/^hazzard-shell-v\d+-sources(?:-alternate)?$/.test(data.cache))out.cache=data.cache;
    if(data.path)out.path=pathOnly(data.path);
    if(data.frameSource==='handler')out.frameSource='handler';
    if(data.source==='update install'){
      const message=installMessage(data.message);
      if(message)out.message=message;
    }
    if(reasons.includes(data.reason))out.reason=data.reason;
    if(Array.isArray(data.before)){
      out.before=data.before.slice(-6).filter(e=>e&&label(e.route)&&label(e.tab)&&label(e.action)&&label(e.type))
        .map(e=>({at:date(e.at),route:e.route,tab:e.tab,action:e.action,type:e.type}));
    }
    if(Array.isArray(data.frames)){
      const safe=[];
      for(const frame of data.frames.slice(0,5)){
        const path=pathOnly(frame?.path);
        if(path?.startsWith('/')&&Number.isInteger(frame.line)&&Number.isInteger(frame.column))safe.push({path,line:frame.line,column:frame.column});
      }
      if(safe.length)out.frames=safe;
    }
    return out;
  }
  function cleanError(row){
    return {at:date(row?.at),source:label(row?.source)?row.source:'unknown',type:errorType({name:row?.type}),...details(row||{})};
  }
  const date=value=>typeof value==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(value)?value:null;
  // Update the last failure and recent phases atomically in the existing diagnostic record.
  // The old format was the error row itself. Reading it does not migrate or rewrite it.
  function state(value){
    return {failure:value?.failure??(value?.source?value:null),timeline:Array.isArray(value?.timeline)?value.timeline.slice(-30):[]};
  }
  function trace(phase,data={},failure){
    const event={at:now(),phase, ...details({version:self.HazzardRelease?.version,online:navigator.onLine,...data})};
    return write('last',store=>{
      const get=store.get('updateError');
      get.onsuccess=()=>{
        const saved=state(get.result);
        if(failure)saved.failure=failure;
        saved.timeline.push(event);
        store.put({failure:saved.failure,timeline:saved.timeline.slice(-30)},'updateError');
      };
    });
  }
  async function timeline(){
    const saved=state(await database.run('last','readonly',tx=>tx.objectStore('last').get('updateError')));
    return saved.timeline.filter(e=>label(e?.phase)).map(e=>({at:date(e.at),phase:e.phase,...details(e)}));
  }
  async function lastUpdateError(){
    const saved=state(await database.run('last','readonly',tx=>tx.objectStore('last').get('updateError')));
    return saved.failure?cleanError(saved.failure):null;
  }
  async function storage(row){
    try{
      const {quota,usage,usageDetails}=await navigator.storage.estimate();
      Object.assign(row,details({quota,usage,cacheBytes:usageDetails?.caches}));
    }catch{}
    try{
      if(!row.version)return;
      const cache='hazzard-shell-'+row.version+'-sources';
      const alternate=cache+'-alternate';
      const active=await caches.match('./.offline-serving',{cacheName:alternate})?alternate:cache;
      if((await caches.keys()).includes(active)){
        row.cache=active;
        row.ready=!!await caches.match('./.offline-ready',{cacheName:active});
      }
    }catch{}
  }
  async function error(source,e,extra={}){
    const message=typeof e?.message==='string'?e.message:'';
    const reason=reasons.find(code=>message.startsWith(code));
    const row=cleanError({at:now(),source,message,type:errorType(e),version:self.HazzardRelease?.version,online:navigator.onLine,
      hidden:self.document?.hidden,...current(),reason,frames:frames(e?.stack),...extra});
    self.HazzardDebug?.failure?.(row.type);
    await storage(row);
    const log=write('errors',s=>{
      s.add(row);
      const count=s.count();
      count.onsuccess=()=>{if(count.result>200){const keys=s.getAllKeys(null,count.result-200);keys.onsuccess=()=>keys.result.forEach(k=>s.delete(k))}};
    });
    if(['update save','update activation','update install','worker activate','offline download','update repair'].includes(source))
      return Promise.all([log,trace(source+' failed',row,row)]);
    return log;
  }
  // A device can skip releases. Retain its two most recent builds, never the
  // untraceable history before v700. Only the diagnostics database is opened.
  // Serialize this with worker writes so a failed update cannot lose its record.
  async function release(current,via){
    if(!version(current))return;
    try{
      await database.run(['releases','errors','last'],'readwrite',tx=>{
        const history=tx.objectStore('releases'),errors=tx.objectStore('errors'),last=tx.objectStore('last');
        const list=history.getAll();
        list.onsuccess=()=>{
          const known=list.result.filter(r=>version(r.version)).sort((a,b)=>Number(b.version.slice(1))-Number(a.version.slice(1)));
          const number=Number(current.slice(1));
          // A suspended tab waking after an update must not discard the newly active release.
          if(known.some(r=>Number(r.version.slice(1))>number))return;
          const prior=known.find(r=>r.version!==current&&Number(r.version.slice(1))>=700);
          const keep=new Set([current]);if(prior)keep.add(prior.version);
          const start=known.find(r=>r.version===current)?.at||now();
          if(via&&!known.some(r=>r.version===current))history.put({version:current,at:start,via});
          for(const entry of list.result)if(!keep.has(entry.version))history.delete(entry.version);
          // Older pages omitted the build. Their timestamp must fall in the
          // retained interval. Never infer a release from the export date.
          const since=prior?.at||start;
          const recent=row=>version(row?.version)?keep.has(row.version):!!(date(row?.at)&&date(since)&&row.at>=since);
          const cursor=errors.openCursor();
          cursor.onsuccess=()=>{
            const c=cursor.result;if(!c)return;
            if(!recent(c.value))c.delete();
            c.continue();
          };
          const old=last.get('updateError');
          old.onsuccess=()=>{
            if(!old.result)return;
            const data=state(old.result),failure=recent(data.failure)?data.failure:null,timeline=data.timeline.filter(recent);
            if(!failure&&!timeline.length)last.delete('updateError');
            else if(failure!==data.failure||timeline.length!==data.timeline.length)last.put({failure,timeline},'updateError');
          };
        };
      });
    }catch{} // Optional diagnostics must never block the reader or its update.
  }
  async function totals(){
    const [errors,releases,updates,failure]=await Promise.all([rows('errors'),rows('releases'),timeline(),lastUpdateError()]);
    return {errors:errors.length,releases:releases.length,updateEvents:updates.length,lastUpdateError:!!failure};
  }
  async function rows(name){
    const list=await database.run(name,'readonly',tx=>tx.objectStore(name).getAll());
    return name==='errors'?list.map(cleanError):list;
  }
  // Plain sentences for the screen. Raw browser text stays out of view; callers log the cause with error().
  // A refused localStorage write means the browser's own limit for the notebook, whatever space the phone has.
  const NOTEBOOK_FULL="Not saved: your notebook reached the browser's 5 MB limit. Save a backup file, then remove old highlights to make room.";
  function isQuota(e){
    const name=e?.name||e?.cause?.name;
    return name==='QuotaExceededError'||name==='NS_ERROR_DOM_QUOTA_REACHED'||e?.code===22||e?.cause?.code===22;
  }
  function isNetwork(e){
    const message=typeof e?.message==='string'?e.message:'';
    return e?.network===true||(e?.name==='TypeError'&&/fetch|network|load failed/i.test(message))||e?.name==='NetworkError';
  }
  function plain(e,fallback='Something went wrong. Reload the reader and try again.'){
    if(isQuota(e))return NOTEBOOK_FULL;
    if(isNetwork(e))return 'Not saved offline yet. Reconnect and try again.';
    const message=typeof e?.message==='string'?e.message.trim():'';
    // Our own Error() messages are written for the reader; script and browser errors are not.
    if(!message||(e?.name&&e.name!=='Error')||/\b(?:undefined|null|is not a function|is not defined|Unexpected token|JSON\.parse|not valid JSON|properties of)\b/.test(message))return fallback;
    return message;
  }
  // At pagehide Chrome can discard the document before even one read callback.
  // Enqueue the complete delta synchronously on the warm connection and commit it.
  // Fold pending deltas under one transaction on reopen, including both windows.
  function usage(mode,work){
    return database.run('last',mode==='read'?'readonly':'readwrite',tx=>{
      const store=tx.objectStore('last'),range=IDBKeyRange.bound('usage','usage~');
      if(mode==='clear')return store.delete(range);
      if(mode==='append'){
        store.put(work,'usage-'+Date.now()+'-'+crypto.randomUUID());
        tx.commit?.();return;
      }
      const get=store.getAll(range);
      if(mode!=='read')get.onsuccess=()=>{
        if(mode==='fold'&&!get.result.some(r=>r.sits))return;
        try{
          const merged=work(get.result);
          store.delete(range);store.put(merged,'usage');
        }catch{tx.abort()}
      };
      return get;
    });
  }
  return {usage,errorType,pathOnly,frames,error,release,totals,rows,trace,timeline,lastUpdateError,context:current,setContext:get=>{context=get;},
    isQuota,isNetwork,plain,NOTEBOOK_FULL,clear:()=>Promise.all([write('errors',s=>s.clear()),write('last',s=>s.delete('updateError'))])};
})();
