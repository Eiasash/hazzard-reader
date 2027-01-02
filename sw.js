const CACHE_VERSION = 'v1159';
const freshLoader = !self.registration && new URL(self.location.href).searchParams.get('fresh') === '1';
// Older registrations revalidate sw.js but can reuse HTTP-cached imports.
// The versioned URL also works on the first upgrade from those registrations.
if (!freshLoader) importScripts('./js/reader-health.js?release=' + CACHE_VERSION);
let activationMethod = 'last older tab closed';
async function trace(phase,details){
  // Optional diagnostics must never veto an install or activation.
  try{await self.HazzardHealth?.trace?.(phase,{version:CACHE_VERSION,...details});}catch{}
}
function failureDetails(error){
  const details={version:CACHE_VERSION};
  if(error?.asset)details.path=HazzardHealth.pathOnly(error.asset);
  if(Number.isInteger(error?.status))details.status=error.status;
  if(typeof error?.code==='string')details.reason=error.code;
  return details;
}
async function notifyPages(message){
  const clients=await self.clients.matchAll({includeUncontrolled:true});
  const pages=clients.filter(c=>c.url.startsWith(self.registration.scope));
  for(const page of pages)page.postMessage(message);
  return pages.find(c=>c.focused)||pages.find(c=>c.visibilityState==='visible');
}
async function workerError(stage,error){
  const details=failureDetails(error);
  if(stage==='update install'&&!HazzardHealth.frames?.(error?.stack)?.length){
    // Native exceptions can omit their origin. Identify the catch site honestly.
    details.frames=HazzardHealth.frames?.(new Error().stack);
    details.frameSource='handler';
  }
  const page=await notifyPages({type:'HAZZARD_SW_ERROR',at:new Date().toISOString(),stage,...details}).catch(()=>null);
  // Only a foreground reader can attribute a worker error to a user action.
  if(page){
    const context=await new Promise(resolve=>{
      const channel=new MessageChannel();
      const done=data=>{clearTimeout(timer);channel.port1.close();resolve(data);};
      const timer=setTimeout(()=>done({}),180);
      channel.port1.onmessage=e=>done(e.data);
      try{page.postMessage({type:'HAZZARD_ERROR_CONTEXT'},[channel.port2]);}catch{done({});}
    });
    for(const key of ['route','tab','action'])details[key]=context?.[key];
  }
  await HazzardHealth.error(stage,error,details);
}
function downloadError(code,url,status){
  const error=new Error(code+': '+url);error.code=code;error.asset=url;error.status=status;return error;
}
// A waiting release is put in by a tap on Update, a pull or a reload.
const SHELL_CACHE = 'hazzard-shell-' + CACHE_VERSION + '-sources';
// The second slot carries its own serving marker. A missing marker selects the
// original name, including copies installed before the first manual rebuild.
const OTHER_SHELL_CACHE = SHELL_CACHE + '-alternate';
const SERVING_URL = './.offline-serving';
const publishLock = SHELL_CACHE + '@publish@' + new URL('./', self.location.href).href;
async function activeShellName() {
  return await caches.match(SERVING_URL, {cacheName: OTHER_SHELL_CACHE}) ? OTHER_SHELL_CACHE : SHELL_CACHE;
}
function openShellCache() {
  const open = async () => caches.open(await activeShellName());
  // Pin the Cache handle before a concurrent promotion can unlink its name.
  return navigator.locks ? navigator.locks.request(publishLock, {mode:'shared'}, open) : open();
}
const SHELL_URL = './index.html';
const LIST_URL = './asset-list.json';
const READY_URL = './.offline-ready';
let navBusyUntil = 0;
function noteNavBusy(busy) {
  navBusyUntil = busy ? Date.now() + 4000 : 0;
}
if (typeof BroadcastChannel === 'function') {
  try {
    const ch = new BroadcastChannel('hazzard-nav-busy');
    ch.onmessage = event => { if (event.data?.type === 'HAZZARD_USER_NAV_BUSY') noteNavBusy(!!event.data.busy); };
  } catch {}
}
async function waitWhileNavBusy() {
  while (Date.now() < navBusyUntil) {
    await new Promise(resolve => setTimeout(resolve, Math.min(200, Math.max(40, navBusyUntil - Date.now()))));
  }
}

async function verifyCachedAssets(cache, urls, scope = self.registration ? self.registration.scope : new URL('./', self.location.href).href) {
  const present = new Set((await cache.keys()).map(request => request.url));
  for (const url of urls) {
    if (!present.has(new URL(url, scope).href)) throw new Error('Missing offline file: ' + url);
  }
}
function currentOrOlderShell(name) {
  const match = /^hazzard-shell-v(\d+)(?:-|$)/.exec(name);
  return match && Number(match[1]) <= Number(CACHE_VERSION.slice(1));
}
async function pruneOldCaches(emptyOnly=false) {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => currentOrOlderShell(k) && k !== SHELL_CACHE && k !== OTHER_SHELL_CACHE).map(async key=>{
    if(emptyOnly){
      const older=/^hazzard-shell-v(\d+)-sources(?:-alternate)?$/.exec(key);
      if(!older||Number(older[1])>=Number(CACHE_VERSION.slice(1)))return;
      if((await (await caches.open(key)).keys()).length)return;
    }
    await caches.delete(key);
  }));
}
async function fingerprintBuffer(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
}
async function fingerprint(response) {
  return fingerprintBuffer(await response.arrayBuffer());
}
const REBUILD_URL = './.offline-rebuild';
const packMark = pack => './.offline-packs/' + pack.sha256;
const mediaTypes = {
  html:'text/html; charset=utf-8', js:'text/javascript; charset=utf-8', css:'text/css; charset=utf-8',
  json:'application/json', webmanifest:'application/manifest+json', md:'text/markdown; charset=utf-8',
  png:'image/png', webp:'image/webp', jpg:'image/jpeg', jpeg:'image/jpeg', svg:'image/svg+xml', gif:'image/gif', woff2:'font/woff2'
};

async function downloadBytes(url, hash, priority, cacheMode, headers={'x-hazzard-offline':'1'}) {
  let failure;
  for (let attempt=0; attempt<2; attempt++) {
    try {
      const response=await fetch(url,{cache:attempt?'no-store':cacheMode,priority,headers});
      if(!response.ok)throw downloadError('Download failed',url,response.status);
      const bytes=await response.arrayBuffer();
      if(hash && await fingerprintBuffer(bytes)!==hash)throw downloadError('Hash mismatch',url,response.status);
      return bytes;
    } catch(error){
      failure=error;
      if(!error.asset&&error.name==='TypeError'){
        error.asset=url;error.status=0;error.code='Network request failed';
      }
    }
  }
  throw failure;
}

async function readRelease(scope, cacheMode) {
  const bytes=await downloadBytes(LIST_URL,null,'auto',cacheMode);
  const list=JSON.parse(new TextDecoder().decode(bytes));
  if(list.version!==CACHE_VERSION || !list.files?.length || !list.packs?.length)
    throw downloadError('Wrong offline file list',LIST_URL,200);
  const byId=new Map(), urls=new Set();
  for(const descriptor of list.packs){
    const {id,url,sha256,bytes:size,encoding,chapters}=descriptor;
    if(!/^[a-z0-9-]+$/.test(id)||byId.has(id)||!/^[a-f0-9]{64}$/.test(sha256)||
       url!=='./offline-packs/'+id+'.'+sha256+'.bin'||!Number.isSafeInteger(size)||size<=0||
       !['gzip','identity'].includes(encoding)||!Array.isArray(chapters))throw Error('Invalid offline pack');
    byId.set(id,{...descriptor,files:[],unpackedBytes:0});
  }
  let totalBytes=0;
  for(const file of list.files){
    const pack=byId.get(file.pack), absolute=new URL(file.url,scope);
    if(!pack||!file.url.startsWith('./')||!absolute.href.startsWith(scope)||absolute.search||absolute.hash||
       urls.has(absolute.href)||!/^[a-f0-9]{64}$/.test(file.sha256)||!Number.isSafeInteger(file.bytes)||file.bytes<0)
      throw Error('Invalid offline file');
    urls.add(absolute.href);
    pack.files.push({...file,absolute:absolute.href,offset:pack.unpackedBytes,indexInPack:pack.files.length});
    pack.unpackedBytes+=file.bytes;
    totalBytes+=file.bytes;
  }
  if(!byId.has('shell')||[...byId.values()].some(p=>!p.files.length))throw Error('Incomplete offline pack index');
  return {bytes,byId,firstChapter:list.firstChapter,totalBytes,totalFiles:list.files.length,assets:[LIST_URL,...list.files.map(f=>f.url)]};
}

// Wait for every in-flight writer even when another one has failed.
async function parallel(items, width, process) {
  let next=0, failure=null;
  async function work(){
    try{while(!failure && next<items.length)await process(items[next++]);}
    catch(error){failure ||= error;}
  }
  await Promise.all(Array.from({length:Math.min(width,items.length)},work));
  if(failure)throw failure;
}

function putOriginal(cache,file,bytes){
  const type=mediaTypes[file.url.split('.').pop()]||'application/octet-stream';
  return cache.put(file.absolute,new Response(bytes,{headers:{'Content-Type':type,'Content-Length':String(file.bytes)}}));
}

async function unpack(cache,pack,priority,cacheMode,checkRunning){
  const wire=await downloadBytes(pack.url,pack.sha256,priority,cacheMode);
  if(wire.byteLength!==pack.bytes)throw Error('Invalid packed length: '+pack.id);
  const raw=pack.encoding==='identity'?wire:
    await new Response(new Blob([wire]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  const headerBytes=new DataView(raw).getUint32(0,true), start=4+headerBytes;
  if(raw.byteLength!==start+pack.unpackedBytes)throw Error('Invalid unpacked length: '+pack.id);
  const index=JSON.parse(new TextDecoder().decode(new Uint8Array(raw,4,headerBytes)));
  if(!Array.isArray(index)||index.length!==pack.files.length)throw Error('Incomplete offline pack: '+pack.id);
  await parallel(pack.files,10,async (file)=>{
    await checkRunning();
    const entry=index[file.indexInPack];
    if(!entry||entry[0]!==file.url||entry[1]!==file.offset||entry[2]!==file.bytes||entry[3]!==file.sha256)
      throw Error('Offline pack index mismatch: '+file.url);
    const data=new Uint8Array(raw,start+file.offset,file.bytes);
    if(await fingerprintBuffer(data)!==file.sha256)throw Error('Hash mismatch: '+file.url);
    await putOriginal(cache,file,data);
  });
}

async function cachedPackIntact(cache,pack,checkRunning){
  let intact=true;
  await parallel(pack.files,10,async file=>{
    await checkRunning();
    const stored=await cache.match(file.absolute);
    if(!stored?.ok || await fingerprint(stored)!==file.sha256)intact=false;
  });
  return intact;
}

async function previousReleases(){
  const previous=[];
  for(const name of await caches.keys()){
    if(name===SHELL_CACHE || name===OTHER_SHELL_CACHE || !currentOrOlderShell(name))continue;
    const cache=await caches.open(name);
    const response=await cache.match(LIST_URL);
    if(!response?.ok)continue;
    try{
      const list=await response.json();
      const hashes=new Map(list.files.map(f=>[f.url,f.sha256]));
      previous.push({cache,hashes,urls:new Set((await cache.keys()).map(r=>r.url))});
    }catch{ /* An unreadable prior manifest cannot supply verified entries. */ }
  }
  return previous;
}

async function copyUnchanged(cache,pack,previous,checkRunning){
  const source=previous.find(old=>pack.files.every(f=>old.hashes.get(f.url)===f.sha256 && old.urls.has(f.absolute)));
  if(!source)return false;
  let intact=true;
  await parallel(pack.files,10,async file=>{
    await checkRunning();
    const old=await source.cache.match(file.absolute);
    if(!old?.ok){intact=false;return;}
    const data=await old.arrayBuffer();
    if(data.byteLength!==file.bytes||await fingerprintBuffer(data)!==file.sha256){intact=false;return;}
    await putOriginal(cache,file,data);
  });
  return intact;
}

async function populate(scope,cache,release,notify,{fresh=false,coreOnly=false,repair=false,recent=[],servingReady=false}={}){
  const {byId,totalFiles,totalBytes,assets}=release;
  const present=new Set((await cache.keys()).map(r=>r.url));
  const saved=await cache.match(LIST_URL);
  const sameIndex=saved?.ok && await fingerprint(saved)===await fingerprintBuffer(release.bytes);
  const previous=fresh||coreOnly?[]:await previousReleases();
  const packs=[...byId.values()],shell=byId.get('shell'),questions=byId.get('questions-index'),references=byId.get('references');
  const recentPacks=new Set();
  for(const id of recent.length?recent:[release.firstChapter]){
    for(const pack of packs)if(pack.chapters.includes(id))recentPacks.add(pack);
  }
  await cache.put(LIST_URL,new Response(release.bytes,{headers:{'Content-Type':'application/json'}}));
  let verifiedFiles=0,verifiedBytes=0,resumedBytes=0;
  const started=performance.now();
  async function checkRunning(){
    if(navBusyUntil>Date.now())await waitWhileNavBusy();
  }
  async function report(){
    const bytesPerSecond=Math.round((verifiedBytes-resumedBytes)*1000/Math.max(1,performance.now()-started));
    const percent=Math.min(99,Math.floor(100*verifiedBytes/totalBytes));
    await notify(percent,{verifiedFiles,totalFiles,verifiedBytes,totalBytes,verifiedBytesPerSecond:bytesPerSecond,
      etaSeconds:bytesPerSecond?Math.ceil((totalBytes-verifiedBytes)/bytesPerSecond):null,
      // A partial download can start the app but cannot open an arbitrary
      // chapter. Only a verified serving copy is ready during a rebuild.
      readyToRead:servingReady});
  }
  async function stage(pack){
    await checkRunning();
    const mark=new URL(packMark(pack),scope).href;
    if(sameIndex && present.has(mark) && pack.files.every(f=>present.has(f.absolute)) && (!repair||await cachedPackIntact(cache,pack,checkRunning))){
      resumedBytes+=pack.unpackedBytes;
    }else{
      if(present.has(mark))await cache.delete(mark);
      if(!await copyUnchanged(cache,pack,previous,checkRunning)){
        const priority=coreOnly?'auto':'low';
        await unpack(cache,pack,priority,fresh?'no-store':repair?'reload':'default',checkRunning);
      }
      await checkRunning();
      // Written last. A killed worker repeats only its unfinished pack(s).
      await cache.put(mark,new Response(null));
    }
    verifiedBytes+=pack.unpackedBytes;verifiedFiles+=pack.files.length;
    await report();
  }
  await stage(shell);
  if(coreOnly)return;
  const priority=new Set([questions,...recentPacks,references,...packs.filter(p=>p.id.startsWith('questions-'))].filter(Boolean));
  await parallel([...priority],2,stage);
  await parallel(packs.filter(p=>p!==shell&&!priority.has(p)),2,stage);
  await checkRunning();
  await verifyCachedAssets(cache,assets,scope);
  await cache.put(READY_URL,new Response(JSON.stringify({version:CACHE_VERSION,complete:true,assets,completedAt:Date.now()}),{headers:{'Content-Type':'application/json'}}));
}

// A tab-owned worker performs cold downloads. The serving slot never doubles as manual staging.
async function prepareRelease(scope, notify, options={}){
  verifiedCopy = null;
  const {fresh=false,cacheMode='no-store',recent=[]}=options;
  const prepare=async()=>{
    const release=await readRelease(scope,cacheMode);
    const active=await activeShellName();
    if(fresh){
      const staging=active===SHELL_CACHE?OTHER_SHELL_CACHE:SHELL_CACHE;
      const expected=await fingerprintBuffer(release.bytes);
      const marker=await caches.match(REBUILD_URL,{cacheName:staging});
      if(!marker || await marker.text()!==expected)await caches.delete(staging);
      const cache=await caches.open(staging);
      await cache.put(REBUILD_URL,new Response(expected));
      await cache.delete(READY_URL);
      const servingReady=!!(await caches.match(READY_URL,{cacheName:active}))?.ok;
      await populate(scope,cache,release,notify,{fresh,recent,servingReady});
      await navigator.locks.request(publishLock,async()=>{
        if(staging===OTHER_SHELL_CACHE)await cache.put(SERVING_URL,new Response(CACHE_VERSION));
        await caches.delete(active);
      });
      await cache.delete(REBUILD_URL);
    }else{
      const cache=await caches.open(active);
      const repair=cacheMode==='reload';
      if(!repair && (await cache.match(READY_URL))?.ok){
        try{
          const saved=await cache.match(LIST_URL);
          if(saved && await fingerprint(saved)===await fingerprintBuffer(release.bytes)){
            await verifyCachedAssets(cache,release.assets,scope);await verifyCoreHashes(cache);await notify(100);return;
          }
        }catch{ /* Recheck packs if the ready copy has lost an entry. */ }
      }
      const recheck=repair||!!await cache.match(READY_URL);
      await cache.delete(READY_URL);
      await populate(scope,cache,release,notify,{recent,repair:recheck});
    }
    if(!self.registration || self.registration.active===self.serviceWorker)await pruneOldCaches();
  };
  const lockName=SHELL_CACHE+'@'+scope;
  if(fresh){
    if(!navigator.locks?.request)throw Error('This browser cannot safely replace the offline copy.');
    return navigator.locks.request(lockName,{ifAvailable:true},lock=>{
      if(!lock)throw Error('An offline download is already running in another tab.');
      return prepare();
    });
  }
  return navigator.locks?.request?navigator.locks.request(lockName,prepare):prepare();
}

async function prepareCoreShell(scope){
  const prepare=async()=>{
    const release=await readRelease(scope,'no-store');
    const cache=await openShellCache();
    if((await cache.match(READY_URL))?.ok)return;
    await populate(scope,cache,release,()=>{}, {coreOnly:true});
  };
  return navigator.locks?.request?navigator.locks.request(SHELL_CACHE+'@'+scope,prepare):prepare();
}
// A deployment can replace the content-addressed pack between the list and pack requests.
// Only a confirmed different release is superseded. A missing file on this release is a real failure.
async function replacementVersion(error){
  if(error&&error.code!=='Wrong offline file list'&&!(error.status===404&&error.asset?.startsWith('./offline-packs/')))return;
  try{
    const bytes=await downloadBytes(LIST_URL,null,'auto','no-store');
    const {version,packs,files}=JSON.parse(new TextDecoder().decode(bytes));
    if(/^v\d+$/.test(version)&&version!==CACHE_VERSION&&packs?.length&&files?.length)return version;
  }catch{}
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    await trace('install started');
    if (self.registration.active) {
      await prepareRelease(scope, async (progress, metrics) => {
        const clients = await self.clients.matchAll({includeUncontrolled:true});
        for (const client of clients) if (client.url.startsWith(scope)) {
          client.postMessage({type:'HAZZARD_OFFLINE_STATUS', version:CACHE_VERSION, complete:false, progress, metrics});
        }
      });
      await trace('update ready',{ready:true});
    } else {
      await prepareCoreShell(scope);
      activationMethod='initial installation';
      await self.skipWaiting();
    }
  })().catch(async e=>{
    // A new release can displace the first install too, before there is an active worker.
    const nextVersion=await replacementVersion(e);
    if(nextVersion){
      await trace('install superseded',{...failureDetails(e),nextVersion});
      await notifyPages({type:'HAZZARD_RELEASE_CHANGED',nextVersion});
    }else await workerError('update install',e);
    throw e;
  }));
});
async function verifyCoreHashes(cache) {
  const listRes = await cache.match(LIST_URL);
  if (!listRes?.ok) throw new Error('Missing offline file list');
  const list = await listRes.json();
  if (list?.version !== CACHE_VERSION || !Array.isArray(list.files)) throw new Error('Wrong offline file list');
  const scope = self.registration ? self.registration.scope : new URL('./', self.location.href).href;
  for (const file of list.files) {
    if (file.pack !== 'shell') continue;
    const stored = await cache.match(new URL(file.url, scope));
    if (!stored?.ok) throw new Error('Missing offline file: ' + file.url);
    if (await fingerprint(stored) !== file.sha256) throw new Error('Hash mismatch: ' + file.url);
  }
}
// The startup burst of status requests shares one check (4.7 MB of hashing) for two minutes; a download clears it.
let verifiedCopy = null, verifiedAt = 0;
async function offlineStatus() {
  // Chrome can evict the origin's cache without stopping the worker. Reuse
  // the expensive verification only while its serving receipt still exists.
  if(verifiedCopy&&!(await caches.match(READY_URL,{cacheName:await activeShellName()}))?.ok)verifiedCopy=null;
  if (!verifiedCopy || Date.now() - verifiedAt > 120000) {
    verifiedAt = Date.now();
    verifiedCopy = checkOfflineCopy().then(async receipt=>{
      // A late caches.open from an older client can recreate a deleted name.
      // Only the verified, activated worker may tidy those empty shells.
      if(self.serviceWorker?.state==='activated'&&self.registration?.active===self.serviceWorker){
        await pruneOldCaches(true).catch(()=>{});
      }
      return receipt;
    }).catch(error => { verifiedCopy = null; throw error; });
  }
  return verifiedCopy;
}
async function checkOfflineCopy() {
  const cache = await openShellCache();
  const ready = await cache.match(READY_URL);
  const status = ready && await ready.json();
  if (status?.version !== CACHE_VERSION || status.complete !== true || !status.assets?.length) throw new Error('Update incomplete');
  await verifyCachedAssets(cache, status.assets);
  await verifyCoreHashes(cache);
  return status;
}
async function canRefresh(source, receipt, reloadStartedAt) {
  if (!(receipt.completedAt <= reloadStartedAt)) return false;
  const windows = (await self.clients.matchAll({type:'window',includeUncontrolled:true}))
    .filter(client => client.url.startsWith(self.registration.scope));
  return windows.length === 1 && windows[0].id === source.id;
}
// The readers from v1137 until Update came back put a release in while they are away, never while one of their windows is being read.
async function inSight() {
  return (await self.clients.matchAll({type:'window',includeUncontrolled:true}))
    .some(client => client.url.startsWith(self.registration.scope) && client.visibilityState === 'visible');
}
self.addEventListener('message', event => {
  if (!self.registration) {
    if (event.data?.type !== 'HAZZARD_PREPARE_COLD') return;
    const scope = new URL('./', self.location.href).href;
    if (event.data.version !== CACHE_VERSION) {
      // Tabs opened before this release still request a cold download after another tab
      // updates. They understand "prepared" only. Confirm the actual new copy first.
      const changed=()=>self.postMessage({nextVersion:CACHE_VERSION,error:'Release changed. Reload the reader.'});
      if(freshLoader)changed();
      else checkOfflineCopy().then(()=>self.postMessage({nextVersion:CACHE_VERSION,prepared:true}),changed);
      return;
    }
    const shared=typeof BroadcastChannel==='function'?new BroadcastChannel(SHELL_CACHE+'@'+scope):null;
    if(shared)shared.onmessage=e=>{if(Number.isFinite(e.data?.progress))self.postMessage(e.data);};
    const fresh=freshLoader;
    prepareRelease(scope, (progress,metrics) => {self.postMessage({progress,metrics});shared?.postMessage({progress,metrics});}, {fresh,recent:Array.isArray(event.data.recent)?event.data.recent:[]}).then(
      () => self.postMessage({prepared:true}), async error => {
        const nextVersion=await replacementVersion(error);
        // The page owns this failure. Send its location so a single record includes the failed download and the action.
        const details=fresh?{status:error?.status,path:error?.asset}:{...failureDetails(error),frames:HazzardHealth.frames?.(error?.stack)};
        self.postMessage({nextVersion,error:error.message,name:error?.name,details});
      }).finally(()=>shared?.close());
    return;
  }
  if(event.data?.type==='HAZZARD_WARM_VISITED' && Array.isArray(event.data.urls)){
    const reply=done=>event.ports[0]?.postMessage({done});
    if(event.source?.url?.startsWith(self.registration.scope) && (!event.data.version||event.data.version===CACHE_VERSION)){
      event.waitUntil(warmVisited(event.data.urls).then(()=>reply(true),()=>reply(false)));
    }else reply(false);
    return;
  }
  // Only pages inside this worker's scope may steer it (the eiasash.github.io origin is shared with other apps).
  if(!event.source?.url?.startsWith(self.registration.scope))return;
  if(event.data?.type==='HAZZARD_USER_NAV_BUSY'){noteNavBusy(!!event.data.busy);return;}
  if(event.data?.type==='HAZZARD_VERSION'){event.ports[0]?.postMessage({version:CACHE_VERSION});return;}
  if (event.data?.type === 'HAZZARD_APPLY_UPDATE') {
    // A tap and a pull are his own wish: they go through in the window that asks, also in sight. So does a page that cannot go
    // on without the release (no via; readers up to v1136 send none with a tap either). A reload and away have to qualify.
    const {via} = event.data, refresh = via === 'refresh', away = via === 'away';
    const port = event.ports?.[0] || null;
    const online = event.data?.online !== false && self.navigator?.onLine !== false;
    const report = payload => { try { port?.postMessage(payload); } catch {} };
    const activate = () => {
      activationMethod = {refresh:'refresh',away:'while away',tap:'update tap',pull:'update pull'}[via] || 'at once';
      return self.skipWaiting();
    };
    event.waitUntil((async () => {
      try {
        const receipt = await (refresh || away ? checkOfflineCopy() : offlineStatus());
        if (refresh && !await canRefresh(event.source, receipt, event.data.reloadStartedAt) || away && await inSight()) {
          report({phase:'skipped'});
          return;
        }
      } catch (initialError) {
        if (refresh || away) report({phase:'skipped'});
        if (refresh || away && !online) return;
        const cache = await openShellCache();
        await cache.delete(READY_URL).catch(() => {});
        if (!online) {
          report({ phase: 'error', error: initialError?.message || 'Update incomplete while offline' });
          return;
        }
        report({ phase: 'downloading', error: initialError?.message || 'Update incomplete' });
        try {
          await prepareRelease(self.registration.scope, async (progress, metrics) => {
            report({ phase: 'downloading', progress });
            await notifyPages({ type: 'HAZZARD_OFFLINE_STATUS', version: CACHE_VERSION, complete: false, progress, metrics });
          }, { cacheMode: 'reload' });
        } catch (repairError) {
          await workerError('update repair',repairError);
          await cache.delete(READY_URL).catch(() => {});
          if (away) return;
          if (self.navigator?.onLine !== false) {
            report({ phase: 'fallback', error: repairError?.message || 'Offline repair failed' });
          } else {
            report({ phase: 'error', error: repairError?.message || 'Update incomplete while offline' });
            return;
          }
        }
        // The copy is whole again. It is put in the next time the reader is away.
        if (away) return;
      }
      await activate();
    })().catch(async error=>{
      report({phase:'error',error:'Update failed'});
      await workerError('worker activate',error);
    }));
    return;
  }
  if (event.data?.type !== 'HAZZARD_OFFLINE_STATUS') return;
  event.waitUntil((async () => {
    const status = {type:'HAZZARD_OFFLINE_STATUS', version:CACHE_VERSION, complete:false};
    const {reloadStartedAt} = event.data;
    try {
      const receipt = await offlineStatus();
      status.complete = true;
      if (Number.isFinite(reloadStartedAt)) status.refreshReady = await canRefresh(event.source, receipt, reloadStartedAt);
    } catch {}
    event.source?.postMessage(status);
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const cache = await openShellCache();
    let ready = false;
    try {
      if ((await cache.match(READY_URL))?.ok) { await offlineStatus(); ready = true; }
    } catch {
      await cache.delete(READY_URL).catch(() => {});
    }
    if (ready) await pruneOldCaches();
    await trace('activated',{via:activationMethod,ready});
    try{await self.HazzardHealth?.release?.(CACHE_VERSION,activationMethod);}catch{}
    await self.clients.claim();
  })().catch(async e=>{await workerError('worker activate',e);throw e}));
});
let runtimeFiles;
async function runtimeIndex(cache){
  if(!runtimeFiles){
    const index=await cache.match(LIST_URL);
    if(!index?.ok)return;
    const list=await index.json();
    if(list.version!==CACHE_VERSION)return;
    runtimeFiles=new Map(list.files.map(f=>[new URL(f.url,self.registration.scope).href,f]));
  }
  return runtimeFiles;
}
let replacementNotice;
async function checkedVisit(event,cache,url,response){
  const file=(await runtimeIndex(cache))?.get(url);
  if(!file)return response;
  const bytes=await response.clone().arrayBuffer();
  if(bytes.byteLength!==file.bytes||await fingerprintBuffer(bytes)!==file.sha256){
    // Never grade a new question under an old wording or combine a new
    // chapter with an older layout. A hash mismatch alone proves no update.
    replacementNotice??=replacementVersion().then(nextVersion=>{
      if(nextVersion&&Number(nextVersion.slice(1))>Number(CACHE_VERSION.slice(1)))
        return notifyPages({type:'HAZZARD_RELEASE_CHANGED',nextVersion});
    }).catch(()=>{});
    event.waitUntil(replacementNotice);
    return new Response(null,{status:409,statusText:'Reader file changed'});
  }
  event.waitUntil(putOriginal(cache,{...file,absolute:url},bytes).catch(()=>{}));
  return response;
}
// After an update activated online before its copy was complete, a missing file may still sit,
// byte-identical, in an older hazzard- release cache. Only a hash match from the current list is served.
async function olderCopy(cache,url){
  try{
    const file=(await runtimeIndex(cache))?.get(url);
    if(!file)return null;
    for(const name of await caches.keys()){
      if(name===SHELL_CACHE||name===OTHER_SHELL_CACHE||!currentOrOlderShell(name))continue;
      const old=await (await caches.open(name)).match(url);
      if(!old?.ok)continue;
      const bytes=await old.arrayBuffer();
      if(bytes.byteLength!==file.bytes||await fingerprintBuffer(bytes)!==file.sha256)continue;
      await putOriginal(cache,{...file,absolute:url},bytes).catch(()=>{});
      return new Response(bytes,{headers:{'Content-Type':mediaTypes[file.url.split('.').pop()]||'application/octet-stream','Content-Length':String(file.bytes)}});
    }
  }catch{ /* The network remains the fallback. */ }
  return null;
}
async function warmVisited(urls){
  const cache=await openShellCache(),files=await runtimeIndex(cache);
  if(!files)return;
  await parallel([...new Set(urls)],4,async url=>{
    const file=files.get(url);
    if(!file || !(file.url.startsWith('./chapters/')||file.url.startsWith('./data/')))return;
    try{
      if(await cache.match(url))return;
      // Reuse the original HTTP response when available, and verify it before writing.
      const bytes=await downloadBytes(url,file.sha256,'low','force-cache',{});
      if(bytes.byteLength===file.bytes)await putOriginal(cache,{...file,absolute:url},bytes);
    }catch{ /* Other visited assets can still be saved after a failed request. */ }
  });
}
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.headers.get('x-hazzard-offline') === '1') return;
  const lookup=new URL(req.url);
  // Dedicated download workers have a page-owned error handler. Avoid a second fetch error for one interruption.
  if (lookup.pathname === new URL('sw.js',self.registration.scope).pathname && lookup.searchParams.has('prepare')) return;
  if(lookup.pathname===new URL('manifest.json',self.registration.scope).pathname&&lookup.searchParams.get('check-newer')==='1')return;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  const appPath=new URL(self.registration.scope).pathname;
  const bootRelease=lookup.pathname===appPath+'js/reader-app.js'&&lookup.searchParams.get('release');
  if(bootRelease&&bootRelease!==CACHE_VERSION)return;
  // The picture guide is a page of its own, served from the offline copy like any listed file.
  const guidePage=lookup.pathname===appPath+'guide.html';
  if(req.mode==='navigate'&&!guidePage&&lookup.pathname!==appPath&&lookup.pathname!==appPath+'index.html')return;
  event.respondWith((async () => {
    const cache = await openShellCache();
    // Serve one complete release, online as well as offline. Network-first
    // navigation could otherwise mix a new shell with an interrupted update.
    const cacheKey = req.mode === 'navigate' && !guidePage ? SHELL_URL : lookup.origin + lookup.pathname;
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    if (req.mode !== 'navigate'&&!bootRelease) { const older = await olderCopy(cache, cacheKey); if (older) return older; }
    let resp;
    try{resp=await fetch(req)}catch(e){
      await workerError('worker fetch',downloadError('Network request failed',req.url,0));
      throw e;
    }
    if(!resp.ok)await workerError('worker fetch',downloadError('HTTP error',req.url,resp.status));
    if(resp.ok && resp.type==='basic' && req.mode!=='navigate' &&
       (lookup.pathname.startsWith(appPath+'chapters/')||lookup.pathname.startsWith(appPath+'data/'))){
      return checkedVisit(event,cache,cacheKey,resp);
    }
    return resp;
  })());
});
