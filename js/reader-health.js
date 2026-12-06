/* Content-free diagnostics shared by the page and service worker. */
self.HazzardHealth = (() => {
  let connection;
  const now = () => new Date().toISOString();
  function database() {
    if (!connection) connection = new Promise((resolve,reject) => {
      const req=indexedDB.open('hazzard-reader-diagnostics-v1',1);
      req.onupgradeneeded=()=>{
        req.result.createObjectStore('releases',{keyPath:'version'});
        req.result.createObjectStore('errors',{autoIncrement:true});
        req.result.createObjectStore('last');
      };
      req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();connection=null};resolve(db)};
      req.onerror=()=>reject(req.error);
    }).catch(e=>{connection=null;throw e});
    return connection;
  }
  function errorType(e) {
    const name=e?.name;
    return ['TypeError','ReferenceError','SyntaxError','RangeError','AbortError','QuotaExceededError','NotFoundError','InvalidStateError','NetworkError','SecurityError','DataError','TimeoutError'].includes(name)?name:'Error';
  }
  function pathOnly(raw){
    try {
      const url=new URL(raw,self.location.href);
      if(url.origin!==self.location.origin)return '[external]';
      const base=new URL('./',self.location.href).pathname;
      if(!url.pathname.startsWith(base))return '[other app]';
      const part=url.pathname.slice(base.length);
      return /^(?:(?:js|css|icons|chapters|data)\/[\w./-]+\.(?:js|css|json|md|png|webp|jpe?g|svg)|index\.html|sw\.js|(?:asset-list|manifest)\.json|app\.webmanifest|)$/.test(part)?url.pathname:'[other path]';
    } catch{return null}
  }
  async function write(store,operation) {
    try{
      const db=await database();
      await new Promise((resolve,reject)=>{
        const tx=db.transaction(store,'readwrite');tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
        operation(tx.objectStore(store));
      });
    }catch{} // Diagnostics storage is optional.
  }
  function error(source,e,extra={}){
    const message=typeof e?.message==='string'?e.message:'';
    const reason=['Wrong offline file list','Missing offline file','Invalid offline file','Hash mismatch','Update incomplete','Offline repair timed out','Offline repair cancelled','Update did not activate','Update download timed out','Offline download interrupted','Failed to fetch','Failed to register a ServiceWorker'].find(code=>message.startsWith(code));
    const row={at:now(),source,type:errorType(e),...(reason?{reason}:{}),...extra};
    const log=write('errors',s=>{
      s.add(row);
      const count=s.count();
      count.onsuccess=()=>{if(count.result>200){const keys=s.getAllKeys(null,count.result-200);keys.onsuccess=()=>keys.result.forEach(k=>s.delete(k))}};
    });
    if(['update save','update activation','update install','worker activate','offline download','update repair'].includes(source))
      return Promise.all([log,write('last',s=>s.put(row,'updateError'))]);
    return log;
  }
  function release(version,via){
    if(!/^v\d+$/.test(version))return;
    return write('releases',s=>{
      const get=s.get(version);
      get.onsuccess=()=>{if(!get.result)s.put({version,at:now(),via})};
    });
  }
  async function rows(name){
    const db=await database();
    return new Promise((resolve,reject)=>{const r=db.transaction(name).objectStore(name).getAll();r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  }
  // Plain sentences for the screen. Raw browser text stays out of view; callers log the cause with error().
  const STORAGE_FULL='Phone storage is full. This change was not saved. Download a backup, then free space.';
  function isQuota(e){
    const name=e?.name||e?.cause?.name;
    return name==='QuotaExceededError'||name==='NS_ERROR_DOM_QUOTA_REACHED'||e?.code===22||e?.cause?.code===22;
  }
  function isNetwork(e){
    const message=typeof e?.message==='string'?e.message:'';
    return e?.network===true||(e?.name==='TypeError'&&/fetch|network|load failed/i.test(message))||e?.name==='NetworkError';
  }
  function plain(e,fallback='Something went wrong. Reload the reader and try again.'){
    if(isQuota(e))return STORAGE_FULL;
    if(isNetwork(e))return 'Not saved offline yet. Reconnect and try again.';
    const message=typeof e?.message==='string'?e.message.trim():'';
    // Our own Error() messages are written for the reader; script and browser errors are not.
    if(!message||(e?.name&&e.name!=='Error')||/\b(?:undefined|null|is not a function|is not defined|Unexpected token|JSON\.parse|not valid JSON|properties of)\b/.test(message))return fallback;
    return message;
  }
  return {errorType,pathOnly,error,release,rows,isQuota,isNetwork,plain,STORAGE_FULL,clear:()=>Promise.all(['errors','last'].map(k=>write(k,s=>s.clear())))};
})();
