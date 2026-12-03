const CACHE_VERSION = 'v398'; // On-demand reading and question data.
const freshLoader = !self.registration && new URL(self.location.href).searchParams.get('fresh') === '1';
if (!freshLoader) importScripts('./js/reader-health.js');
let activationMethod = 'last older tab closed';
async function workerError(stage,error){
  const details={version:CACHE_VERSION};
  if(error?.asset)details.path=HazzardHealth.pathOnly(error.asset);
  if(Number.isInteger(error?.status))details.status=error.status;
  if(error?.code)details.reason=error.code;
  await HazzardHealth.error(stage,error,details);
  if(self.clients){
    const clients=await self.clients.matchAll({includeUncontrolled:true});
    for(const c of clients)if(c.url.startsWith(self.registration.scope))c.postMessage({type:'HAZZARD_SW_ERROR',at:new Date().toISOString(),stage,...details});
  }
}
function downloadError(code,url,status){
  const error=new Error(code+': '+url);error.code=code;error.asset=url;error.status=status;return error;
}
// Release caches activate only after the reader's update tap.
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
const CORE_SHELL_RE = /^\.\/(?:index\.html|manifest\.json|app\.webmanifest|css\/|js\/|icons\/|data\/(?:changelog|abbreviations|home-question-summary|drug-lookup|flashcard-due-index|mcq\/(?:id-aliases|topics|collections))\.json$)/;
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
async function pruneOldCaches() {
  const keys = await caches.keys();
  await Promise.all(keys.filter(k => currentOrOlderShell(k) && k !== SHELL_CACHE && k !== OTHER_SHELL_CACHE).map(k => caches.delete(k)));
}
async function fingerprintBuffer(buffer) {
  const digest = await crypto.subtle.digest('SHA-256', buffer);
  return [...new Uint8Array(digest)].map(x => x.toString(16).padStart(2, '0')).join('');
}
async function fingerprint(response) {
  return fingerprintBuffer(await response.arrayBuffer());
}
async function download(url, hash, priority = 'auto', cacheMode = 'no-store') {
  let failure;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const response = await fetch(url, { cache: attempt ? 'no-store' : cacheMode, priority, headers: { 'x-hazzard-offline': '1' } });
      if (!response.ok) throw downloadError('Download failed',url,response.status);
      if (!hash) return response;
      const buf = await response.arrayBuffer();
      if (await fingerprintBuffer(buf) !== hash) throw downloadError('Hash mismatch',url,response.status);
      return new Response(buf, { status: response.status, statusText: response.statusText, headers: response.headers });
    } catch (error) { failure = error; }
  }
  throw failure;
}
// On first use a tab-owned worker stages the full book, so a slow connection
// cannot exhaust the service worker's install-event lifetime. An upgrade in an
// older reader uses the same hash checks and never replaces its active cache early.
async function prepareRelease(scope, notify, background = false, options = {}) {
  const { cacheMode = null, control = null, fresh = false } = options;
  const populate = async cacheName => {
    const listResponse = await download(LIST_URL, null, 'auto', cacheMode || 'no-store');
    const listBuf = await listResponse.arrayBuffer();
    const list = JSON.parse(new TextDecoder().decode(listBuf));
    if (list.version !== CACHE_VERSION || !list.files?.length) throw new Error('Wrong offline file list');
    const cache = await caches.open(cacheName);
    const savedList = await cache.match(LIST_URL);
    const assets = [LIST_URL, ...list.files.map(file => file.url)];
    if (!cacheMode && savedList?.ok && await fingerprint(savedList) === await fingerprintBuffer(listBuf)) {
      try {
        const saved=await cache.match(READY_URL), receipt=saved?.ok&&await saved.json();
        if(receipt.complete&&receipt.version===CACHE_VERSION&&receipt.assets?.length===assets.length&&assets.every((url,i)=>url===receipt.assets[i])){
          await verifyCachedAssets(cache,assets,scope);await verifyCoreHashes(cache);await notify(100);
          return;
        }
      } catch { /* A missing or unreadable entry will be checked and repaired below. */ }
    }
    await cache.delete(READY_URL);
    await cache.put(new URL(LIST_URL, scope).href,new Response(listBuf,{headers:{'Content-Type':'application/json'}}));
    const staged = new Set((await cache.keys()).map(request => request.url));
    const previous = [];
    for (const name of fresh ? [] : await caches.keys()) {
      if (name === SHELL_CACHE || name === OTHER_SHELL_CACHE || !name.startsWith('hazzard-shell-')) continue;
      const old = await caches.open(name);
      const [keys, manifest] = await Promise.all([old.keys(), old.match(LIST_URL)]);
      if (!keys.length) continue;
      let hashes = null;
      if (manifest?.ok) {
        try {
          const source = await manifest.json();
          if (Array.isArray(source?.files)) hashes = new Map(source.files.map(file => [file.url, file.sha256]));
        } catch {}
      }
      previous.push({cache: old, urls: new Set(keys.map(request => request.url)), hashes});
    }
    let next = 0, completed = 0, lastNotice = 0, verifiedBytes = 0;
    const started=performance.now(),totalBytes=list.files.reduce((n,file)=>n+file.bytes,0);
    let failure = null;
    const fetchMode = cacheMode || (background ? 'default' : 'no-store');
    async function stage(file) {
      const {url, sha256} = file;
      const absolute = new URL(url, scope);
      if (!absolute.href.startsWith(scope) || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Invalid offline file');
      if (staged.has(absolute.href)) {
        const stored = await cache.match(absolute.href);
        if (stored?.ok && await fingerprint(stored) === sha256) return;
        await cache.delete(absolute.href);
      }
      for (const old of previous) {
        if (!old.urls.has(absolute.href)) continue;
        if (old.hashes && old.hashes.has(url) && old.hashes.get(url) !== sha256) continue;
        const copy = await old.cache.match(absolute.href);
        if (!copy?.ok) continue;
        const buf = await copy.arrayBuffer();
        if (await fingerprintBuffer(buf) === sha256) {
          await cache.put(absolute.href, new Response(buf, { status: copy.status, statusText: copy.statusText, headers: copy.headers }));
          return;
        }
      }
      if (navBusyUntil && Date.now() < navBusyUntil) await waitWhileNavBusy();
      await cache.put(absolute.href, await download(absolute.href, sha256, background ? 'low' : 'auto', fetchMode));
    }
    async function fill() {
      try {
        while (!failure && !control?.aborted && next < list.files.length) {
          const file=list.files[next++];
          await stage(file);
          verifiedBytes+=file.bytes;
          completed++;
          if (Date.now() - lastNotice >= 500 || completed === list.files.length) {
            lastNotice = Date.now();
            const bytesPerSecond=Math.round(verifiedBytes*1000/Math.max(1,performance.now()-started));
            await notify(Math.floor(100 * completed / list.files.length),{verifiedFiles:completed,totalFiles:list.files.length,verifiedBytes,totalBytes,verifiedBytesPerSecond:bytesPerSecond,etaSeconds:bytesPerSecond?Math.ceil((totalBytes-verifiedBytes)/bytesPerSecond):null});
          }
        }
      } catch (error) { failure = error; }
    }
    await Promise.all(Array.from({length: 10}, fill));
    if (failure) throw failure;
    if (control?.aborted) throw new Error('Offline repair cancelled');
    await verifyCachedAssets(cache, assets, scope);
    await cache.put(new URL(READY_URL, scope).href, new Response(JSON.stringify({version: CACHE_VERSION, complete: true, assets}),
      {headers: {'Content-Type':'application/json'}}));
  };
  const prepare = async () => {
    const active = await activeShellName();
    if (fresh) {
      const staging = active === SHELL_CACHE ? OTHER_SHELL_CACHE : SHELL_CACHE;
      await caches.delete(staging); // Discard an abandoned, unpublished attempt.
      try {
        await populate(staging); // Hash every download, verify the entry set, then write the receipt.
        await navigator.locks.request(publishLock, async () => {
          if (staging === OTHER_SHELL_CACHE) {
            const verified = await caches.open(staging);
            await verified.put(SERVING_URL, new Response(CACHE_VERSION));
          }
          // When returning to the original slot, unlinking the alternate also
          // removes its marker. Readers see a complete generation on either side.
          await caches.delete(active);
        });
      } catch (error) {
        // Even a quota error while publishing must leave the serving copy intact.
        if (await activeShellName() !== staging) await caches.delete(staging);
        throw error;
      }
    } else {
      await populate(active);
    }
    if (!self.registration || self.registration.active === self.serviceWorker) await pruneOldCaches();
  };
  if (fresh && !navigator.locks?.request) throw new Error('This browser cannot safely replace the offline copy.');
  if (navigator.locks?.request) {
    const lockName = SHELL_CACHE + '@' + scope;
    if (fresh) return navigator.locks.request(lockName, {ifAvailable:true}, lock => {
      if (!lock) throw new Error('An offline download is already running in another tab.');
      return prepare();
    });
    return navigator.locks.request(lockName, prepare);
  }
  return prepare();
}
async function prepareCoreShell(scope) {
  const prepare = async () => {
    const listResponse = await download(LIST_URL, null, 'auto', 'default');
    const list = await listResponse.clone().json();
    if (list.version !== CACHE_VERSION || !list.files?.length) throw new Error('Wrong offline file list');
    const cache = await openShellCache();
    if ((await cache.match(READY_URL))?.ok) return;
    await cache.put(LIST_URL,listResponse);
    const coreFiles = list.files.filter(file => CORE_SHELL_RE.test(file.url));
    const staged = new Set((await cache.keys()).map(request => request.url));
    let next = 0, failure = null;
    async function fill() {
      try {
        while (!failure && next < coreFiles.length) {
          const {url, sha256} = coreFiles[next++];
          const absolute = new URL(url, scope);
          if (!absolute.href.startsWith(scope) || !/^[a-f0-9]{64}$/.test(sha256)) throw new Error('Invalid offline file');
          if (staged.has(absolute.href)) {
            const stored = await cache.match(absolute.href);
            if (stored?.ok && await fingerprint(stored) === sha256) continue;
          }
          await cache.put(absolute.href, await download(absolute.href, sha256, 'auto', 'default'));
        }
      } catch (error) { failure = error; }
    }
    await Promise.all(Array.from({length: 6}, fill));
    if (failure) throw failure;
  };
  if (navigator.locks?.request) return navigator.locks.request(SHELL_CACHE + '@' + scope, prepare);
  return prepare();
}
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const scope = self.registration.scope;
    if (self.registration.active) {
      await prepareRelease(scope, async (progress, metrics) => {
        const clients = await self.clients.matchAll({includeUncontrolled:true});
        for (const client of clients) if (client.url.startsWith(scope)) {
          client.postMessage({type:'HAZZARD_OFFLINE_STATUS', version:CACHE_VERSION, complete:false, progress, metrics});
        }
      });
      // Workers before v50 had no explicit update button.
      if ((await caches.keys()).includes('hazzard-shell-v49-r1')) await self.skipWaiting();
    } else {
      await prepareCoreShell(scope);
      activationMethod='initial installation';
      await self.skipWaiting();
    }
  })().catch(async e=>{await workerError('update install',e);throw e}));
});
async function verifyCoreHashes(cache) {
  const listRes = await cache.match(LIST_URL);
  if (!listRes?.ok) throw new Error('Missing offline file list');
  const list = await listRes.json();
  if (list?.version !== CACHE_VERSION || !Array.isArray(list.files)) throw new Error('Wrong offline file list');
  const scope = self.registration ? self.registration.scope : new URL('./', self.location.href).href;
  for (const file of list.files) {
    if (!CORE_SHELL_RE.test(file.url)) continue;
    const stored = await cache.match(new URL(file.url, scope));
    if (!stored?.ok) throw new Error('Missing offline file: ' + file.url);
    if (await fingerprint(stored) !== file.sha256) throw new Error('Hash mismatch: ' + file.url);
  }
}
async function offlineStatus() {
  const cache = await openShellCache();
  const ready = await cache.match(READY_URL);
  const status = ready && await ready.json();
  if (status?.version !== CACHE_VERSION || status.complete !== true || !status.assets?.length) throw new Error('Update incomplete');
  await verifyCachedAssets(cache, status.assets);
  await verifyCoreHashes(cache);
  return cache;
}
self.addEventListener('message', event => {
  if (!self.registration) {
    if (event.data?.type !== 'HAZZARD_PREPARE_COLD') return;
    const scope = new URL('./', self.location.href).href;
    if (event.data.version !== CACHE_VERSION) { self.postMessage({error:'Release changed. Reload the reader.'}); return; }
    const shared=typeof BroadcastChannel==='function'?new BroadcastChannel(SHELL_CACHE+'@'+scope):null;
    if(shared)shared.onmessage=e=>{if(Number.isFinite(e.data?.progress))self.postMessage(e.data);};
    const fresh=freshLoader;
    prepareRelease(scope, (progress,metrics) => {self.postMessage({progress,metrics});shared?.postMessage({progress,metrics});}, true, fresh?{fresh:true,cacheMode:'no-store'}:{}).then(
      () => self.postMessage({prepared:true}), async error => {if(!fresh)await workerError('offline download',error);self.postMessage({error:error.message})}).finally(()=>shared?.close());
    return;
  }
  if(event.data?.type==='HAZZARD_USER_NAV_BUSY'){noteNavBusy(!!event.data.busy);return;}
  if(event.data?.type==='HAZZARD_WARM_VISITED'&&Array.isArray(event.data.urls)){
    event.waitUntil((async()=>{
      const cache=await openShellCache(),scope=self.registration.scope;
      for(const raw of event.data.urls){
        try{
          const u=new URL(raw,scope);if(!u.href.startsWith(scope))continue;
          const clean=u.origin+u.pathname;
          if(!(await cache.match(clean))){
            const resp=await fetch(clean,{cache:'force-cache'});
            if(resp.ok&&resp.type==='basic')await cache.put(clean,resp);
          }
        }catch{}
      }
    })());
    return;
  }
  if(event.data?.type==='HAZZARD_VERSION'){event.ports[0]?.postMessage({version:CACHE_VERSION});return;}
  if (event.data?.type === 'HAZZARD_APPLY_UPDATE') {
    activationMethod='update tap';
    const port = event.ports?.[0] || null;
    const online = event.data?.online !== false && self.navigator?.onLine !== false;
    const report = payload => { try { port?.postMessage(payload); } catch {} };
    event.waitUntil((async () => {
      try {
        await offlineStatus();
        await self.skipWaiting();
        return;
      } catch (initialError) {
        const cache = await openShellCache();
        await cache.delete(READY_URL).catch(() => {});
        if (!online) {
          report({ phase: 'error', error: initialError?.message || 'Update incomplete while offline' });
          return;
        }
        report({ phase: 'downloading', error: initialError?.message || 'Update incomplete' });
        const control = { aborted: false };
        const repair = prepareRelease(self.registration.scope, async (progress, metrics) => {
          report({ phase: 'downloading', progress });
          const clients = await self.clients.matchAll({ includeUncontrolled: true });
          for (const client of clients) if (client.url.startsWith(self.registration.scope)) {
            client.postMessage({ type: 'HAZZARD_OFFLINE_STATUS', version: CACHE_VERSION, complete: false, progress, metrics });
          }
        }, false, { cacheMode: 'reload', control });
        const timeoutMs = port ? 20000 : 10000;
        let timer;
        try {
          await Promise.race([
            repair,
            new Promise((_, reject) => { timer = setTimeout(() => { control.aborted = true; reject(new Error('Offline repair timed out')); }, timeoutMs); }),
          ]);
          clearTimeout(timer);
          await self.skipWaiting();
        } catch (repairError) {
          await workerError('update repair',repairError);
          clearTimeout(timer);
          control.aborted = true;
          repair.catch(() => {});
          await cache.delete(READY_URL).catch(() => {});
          if (self.navigator?.onLine !== false) {
            report({ phase: 'fallback', error: repairError?.message || 'Offline repair failed' });
            await self.skipWaiting();
          } else {
            report({ phase: 'error', error: repairError?.message || 'Update incomplete while offline' });
          }
        }
      }
    })());
    return;
  }
  if (event.data?.type !== 'HAZZARD_OFFLINE_STATUS') return;
  event.waitUntil((async () => {
    let complete = false;
    try { await offlineStatus(); complete = true; } catch {}
    event.source?.postMessage({ type: 'HAZZARD_OFFLINE_STATUS', version: CACHE_VERSION, complete });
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
    await HazzardHealth.release(CACHE_VERSION,activationMethod);
    await self.clients.claim();
  })().catch(async e=>{await workerError('worker activate',e);throw e}));
});
self.addEventListener('fetch', event => {
  const req = event.request;
  if (req.headers.get('x-hazzard-offline') === '1') return;
  const lookup=new URL(req.url);
  // A failed manual loader must report back to Settings without writing a diagnostic record.
  if (lookup.pathname === new URL('sw.js',self.registration.scope).pathname && lookup.searchParams.has('prepare') && lookup.searchParams.get('fresh') === '1') return;
  if(lookup.pathname===new URL('manifest.json',self.registration.scope).pathname&&lookup.searchParams.get('check-newer')==='1')return;
  if (req.method !== 'GET' || !req.url.startsWith(self.registration.scope)) return;
  const appPath=new URL(self.registration.scope).pathname;
  if(req.mode==='navigate'&&lookup.pathname!==appPath&&lookup.pathname!==appPath+'index.html')return;
  event.respondWith((async () => {
    const cache = await openShellCache();
    // Serve one complete release, online as well as offline. Network-first
    // navigation could otherwise mix a new shell with an interrupted update.
    const cacheKey = req.mode === 'navigate' ? SHELL_URL : lookup.origin + lookup.pathname;
    const cached = await cache.match(cacheKey);
    if (cached) return cached;
    let resp;
    try{resp=await fetch(req)}catch(e){
      await workerError('worker fetch',downloadError('Network request failed',req.url,0));
      throw e;
    }
    if(!resp.ok)await workerError('worker fetch',downloadError('HTTP error',req.url,resp.status));
    if (resp.ok && resp.type === 'basic' && req.mode !== 'navigate' && (lookup.pathname.startsWith(appPath + 'chapters/') || lookup.pathname.startsWith(appPath + 'data/'))) {
      cache.put(cacheKey, resp.clone()).catch(() => {});
    }
    return resp;
  })());
});
