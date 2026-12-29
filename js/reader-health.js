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
  // Chrome keeps a large record in a file of its own. When a phone dies while one is written, that file can be gone for
  // good. Every read that touches the record then fails and ends its whole transaction, the rows beside it too. Find such
  // records by reading one at a time and take them out, so that the others can be read and written again. A record has to
  // fail for the whole of patience: one good read in that time and it stays. replace() gives the row that has to stand first
  // when the good keys left over are not enough. It goes in together with the deletion, never after it.
  async function takeOut(store, range, {patience = 500, replace} = {}) {
    const read = work => run(store, 'readonly', tx => work(tx.objectStore(store)));
    async function unreadable(key) {
      try { await read(rows => rows.get(key)); return false; }
      catch (error) {
        if (!HazzardUnreadable(error)) throw error;
        // A lost connection fails here as well, and nothing is taken out for that.
        await read(rows => rows.count());
        return true;
      }
    }
    const keys = await read(rows => rows.getAllKeys(range)), lost = [];
    for (const key of keys) if (await unreadable(key)) lost.push(key);
    for (const until = Date.now() + patience; lost.length;) {
      await new Promise(done => setTimeout(done, Math.min(5000, patience)));
      for (const key of [...lost]) if (!await unreadable(key)) lost.splice(lost.indexOf(key), 1);
      if (Date.now() >= until) break;
    }
    if (lost.length > 1 && lost.length === keys.length) throw new DOMException('Nothing could be read', 'NotReadableError');
    const fresh = lost.length && await replace?.(keys.filter(key => !lost.includes(key)));
    if (lost.length) await run(store, 'readwrite', tx => {
      const rows = tx.objectStore(store);
      if (fresh) rows.add(fresh);
      for (const key of lost) rows.delete(key);
    }, {durability:'strict'});
    return lost.length;
  }
  // One window at a time: the record another window has just written anew is not the one that failed here.
  const mend = (...args) => navigator.locks?.request ? navigator.locks.request(name + ':mend', () => takeOut(...args)) : takeOut(...args);
  return {open, run, mend};
};
// The names under which browsers report a stored value that they can no longer read.
self.HazzardUnreadable = error => ['UnknownError', 'DataError', 'NotReadableError'].includes(error?.name);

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
    return ['TypeError','ReferenceError','SyntaxError','RangeError','AbortError','QuotaExceededError','NotFoundError','InvalidStateError','NetworkError','SecurityError','DataError','TimeoutError','UnknownError','NotReadableError'].includes(name)?name:'Error';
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
  // Report only recognised reader messages and known browser/installer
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
    const message=installMessage(data.message)||Object.values(trouble).find(text=>typeof text==='string'&&text===data.message);
    if(message)out.message=message;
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
    const item={at:date(row?.at),source:label(row?.source)?row.source:'unknown',type:errorType({name:row?.type}),...details(row||{})};
    item.count=Number.isSafeInteger(row?.count)&&row.count>0?row.count:1;
    item.firstAt=date(row?.firstAt)||item.at;
    // Never forward a browser exception's free text. A known failure is
    // identified by its operation and the nearest local code location.
    item.message ||= item.reason||item.source+' · '+item.type;
    return item;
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
  const failureKey=r=>JSON.stringify([r.version,r.route,r.tab,r.action,r.source,r.type,r.message,r.path,r.line,r.column,r.frames?.[0]]);
  const keepError=(row,since)=>!!(date(row?.at)&&row.at>=since&&(!version(row.version)||Number(row.version.slice(1))>=700));
  function recordFailure(store,row){
    const since=new Date(Date.now()-30*86400000).toISOString();
    const incoming=failureKey(row),seen=store.openCursor();
    let oldest,entries=0;
    seen.onsuccess=()=>{
      const cursor=seen.result;
      if(!cursor){
        if(entries>=200&&oldest)store.delete(oldest.key);
        store.add(row);return;
      }
      const older=cleanError(cursor.value);
      if(!keepError(older,since))cursor.delete();
      else if(failureKey(older)===incoming){
        row.count+=older.count;
        row.firstAt=older.firstAt<row.firstAt?older.firstAt:row.firstAt;
        cursor.delete();
      }else{
        if(!oldest||older.at<oldest.at)oldest={at:older.at,key:cursor.key};
        entries++;
      }
      cursor.continue();
    };
  }
  // A handled error is sometimes also sent to the console. It is still
  // one failure. A later operation with the same cause is a new occurrence.
  const reported=new WeakSet();
  async function error(source,e,extra={}){
    if(e&&typeof e==='object'){
      if(source.startsWith('console ')&&reported.has(e))return;
      reported.add(e);queueMicrotask(()=>reported.delete(e));
    }
    const message=typeof e?.message==='string'?e.message:'';
    const reason=reasons.find(code=>message.startsWith(code));
    const row=cleanError({at:now(),source,message,type:errorType(e),version:self.HazzardRelease?.version,online:navigator.onLine,
      hidden:self.document?.hidden,...current(),reason,frames:frames(e?.stack),...extra});
    if(!row.frames?.length&&!row.line){
      const local=frames(new Error().stack).filter(f=>!f.path.endsWith('/reader-health.js'));
      if(local.length){row.frames=local;row.frameSource='handler';}
    }
    self.HazzardDebug?.failure?.(row.type,row);
    await storage(row);
    const log=write('errors',store=>recordFailure(store,row));
    if(['update save','update activation','update install','worker activate','offline download','update repair'].includes(source))
      return Promise.all([log,trace(source+' failed',row,row)]);
    return log;
  }
  // Keep the two latest installation receipts. Error details have their own 30-day window across releases. Avoid the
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
          const since=new Date(Date.now()-30*86400000).toISOString();
          const recent=row=>keepError(row,since);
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
    if(name!=='errors')return list;
    const failures=new Map(),since=new Date(Date.now()-30*86400000).toISOString();
    for(const entry of list){
      if(!keepError(entry,since))continue;
      const row=cleanError(entry),key=failureKey(row),prior=failures.get(key);
      if(prior){row.count+=prior.count;row.firstAt=prior.firstAt<row.firstAt?prior.firstAt:row.firstAt;}
      failures.set(key,row);
    }
    return [...failures.values()];
  }
  // Plain sentences for the screen. Raw browser text stays out of view; callers log the cause with error().
  // A refused localStorage write means the browser's own limit for the notebook, whatever space the phone has.
  function isQuota(e){
    const name=e?.name||e?.cause?.name;
    return name==='QuotaExceededError'||name==='NS_ERROR_DOM_QUOTA_REACHED'||e?.code===22||e?.cause?.code===22;
  }
  function isNetwork(e){
    const message=typeof e?.message==='string'?e.message:'';
    return e?.network===true||(e?.name==='TypeError'&&/fetch|network|load failed/i.test(message))||e?.name==='NetworkError';
  }
  // Only published notices are suitable for a reader. A failed fetch can
  // mean a missing local file, an invalid response or a connection problem.
  const trouble=Object.freeze({
    aliases:"Your saved questions could not be updated. Reopen Practice.",
    anotherTab:"Another window is downloading the offline copy. Wait for it to finish.",
    answerMarks:"Explanation highlights could not be read. Check Backup in Settings.",
    answers:"Your answers could not be read. Check Backup in Settings.",
    backup:"The backup file could not be created. Try again.",
    backupCount:"Changes could not be counted. Save a backup file.",
    backupDate:"The backup date did not save. Home may remind you again.",
    backupDrafts:"Unsaved practice changes could not be read. Keep the backup file.",
    backupNotes:"Pending notes could not be read. Keep the backup file.",
    readingIndex:"Some Book and Summary results are missing. Try the search again.",
    questionIndex:"Some question results are missing. Try the search again.",
    paperClock:"The timer did not start. You can finish the test without it.",
    heldWork:"Until you restore or start fresh, changes to this history stay in this window.",
    unrecorded:"The automatic copies are slow to open. Keep the reader open.",
    laterDate:"Choose today or a future date for the countdown.",
    undo:"Undo did not finish. Check the current entry.",
    backupTools:"Backup did not open. Try again.",
    badCopy:"That copy could not be read. Choose another day.",
    beforeGoBack:"Recover unreadable entries in Backup before going back.",
    beforeUpdate:"Changes did not save. Keep this page open.",
    blocked:"Another window blocked automatic copies. Close the other window.",
    blockedStore:"Saved data could not be read. Check Backup in Settings.",
    bookmarkSave:"The bookmark did not save. Try again.",
    busyRestore:"A restore is in progress. Wait for it to finish.",
    cancelled:"Restore cancelled. Nothing was changed.",
    cardChanged:"This card changed in another window. Reopen the deck.",
    cardHistory:"Flashcard progress could not be read. Check Backup in Settings.",
    cardMissing:"This card is no longer in the deck. Open Flashcards again.",
    cardOpen:"This deck is open in another window. Continue there.",
    cardSave:"The flashcard grade did not save. Try again.",
    cardUndo:"The grade could not be undone. Check the card in Flashcards.",
    changedAnswerMarks:"Highlights changed in another window. Reopen the question.",
    changedEntry:"This entry changed. Reopen Notebook before removing it.",
    changedHighlight:"This highlight changed. Open it again.",
    changedNotebook:"The notebook changed. Reopen it.",
    changedProgress:"Reading progress changed. Reopen the chapter.",
    changedReviews:"Reviews changed in another window. Reopen Practice.",
    changedSaved:"Saved questions changed in another window. Reopen Saved.",
    chapter:"The chapter did not open. Try again.",
    chapterChanged:"Highlights changed in another window. Reopen the chapter.",
    chapterMarks:"The chapter’s highlight data did not load. Tap Retry chapter.",
    chapterRender:"Tap Retry chapter to open this page.",
    find:"Search did not load. Try again.",
    chapterUnavailable:"Chapter unavailable",
    chapters:"The chapter list did not load. Tap Retry.",
    copyLost:"That local copy is unavailable. Choose another backup.",
    copyUnavailable:"Offline storage is unavailable in this browser",
    cross:"The cross-out did not save. Try again.",
    currentNotebook:"The current notebook could not be read. Check Backup in Settings.",
    date:"Enter a valid date as DD/MM/YYYY.",
    deck:"Flashcards did not load. Reopen the deck.",
    deletionHistory:"Deletion history could not be read. Check Backup in Settings.",
    diagnostics:"Diagnostics did not open. Try again.",
    displaySave:"Display changes did not save. Try again.",
    duration:"Enter a whole number of minutes from 1 to 1440.",
    emptyBank:"No new past-exam or practice questions available.",
    emptyHistory:"Answer history unavailable",
    emptyToday:"There are no questions for a new set today. Check Practice for reviews.",
    examHistory:"Exam results could not be read. Check Backup in Settings.",
    examHistorySave:"The exam is waiting for your answer history. Check Backup in Settings.",
    examIncomplete:"This paper is incomplete. Check for an update.",
    examMissing:"This exam result is not on this device. Open Full past papers.",
    examOpen:"This paper did not open. Try again.",
    examPending:"The exam has not been submitted yet. Leave it open while it tries again.",
    examReferences:"Exam references did not load. Reopen the question.",
    examRestore:"Check Backup in Settings before submitting.",
    examRunning:"Submit the current paper before starting another.",
    examSave:"The exam result did not save. Keep the paper open.",
    examSearch:"Start or resume a paper before searching it.",
    examStart:"The paper did not start. Try again.",
    flagSave:"The flag did not save. Check Backup in Settings.",
    flagUndo:"Could not restore the flag. Check its latest change.",
    fresh:"The notebook could not be reset. Check Backup in Settings.",
    goBack:"Going back did not finish. Check the current notebook.",
    gradeRecovery:"Your last answers could not be checked. Save a backup file.",
    harrisonSearch:"Harrison search did not finish. Try the search again.",
    highlightNote:"The note could not be attached. Keep this page open.",
    highlightSave:"Highlights did not save. Keep this page open.",
    highlights:"Saved highlights could not be read. Check Backup in Settings.",
    history:"Question history did not load. Check Backup in Settings.",
    hooks:"Memory hooks did not load. Reopen the chapter.",
    indexes:"The question lists do not match. Reload the reader.",
    invalidStore:"A saved entry could not be read. Check Backup in Settings.",
    keyNumbers:"This section did not load. Reopen Key numbers.",
    language:"The question language did not save. Try again.",
    loading:"Questions are still loading. Try again in a moment.",
    logSave:"The weekly log could not be read. Check Backup in Settings.",
    mark:"The highlight did not save. Try again.",
    markRecovery:"Highlights could not be recovered. Use Restore in Settings > Backup.",
    medicineMissing:"This medicine is no longer listed. Search Medicines again.",
    medicineNames:"Medicine names did not load. Try the search again.",
    medicines:"Medicines did not load. Try again.",
    missed:"Missed questions did not load. Try again.",
    missingChapter:"This page is not in the reader. Choose a chapter.",
    missingConcept:"The concept card could not be found. Reopen Weak spots.",
    missingQuestion:"Question unavailable",
    missingTest:"Some questions in this test are no longer available. Start a new test.",
    movedFlag:"The flag changed in another window. Reopen the question.",
    network:"This part of the reader did not load. Reopen the page.",
    newer:"A newer reader is available. Reload the page.",
    noSnapshot:"Automatic copies are unavailable. Save a backup file.",
    notFound:"Page not found",
    noteFailure:"Not saved",
    noteFull:"Not saved — notebook limit reached",
    notebook:"Notebook did not open. Reopen it to try again.",
    notebookExplanation:"Some explanations did not load. Open their saved text here.",
    notebookQuestions:"Some question details did not load. Reopen Notebook.",
    notebookReading:"A chapter did not load. Open its saved text here.",
    notebookSearch:"Some question text is missing from this search. Try the search again.",
    notebookText:"Some saved text did not load. Reopen Notebook.",
    offlineLimit:"This browser could not store the offline copy. Make room for offline files, then tap Retry.",
    offlinePaused:"The download stopped. Tap Retry when online.",
    offlineRetry:"The offline copy could not be saved. Tap Retry.",
    openQuestions:"Questions did not load. Try again.",
    original:"The original notebook could not be kept. Nothing was replaced.",
    originalHighlight:"This highlight is unavailable. Keep this tab open to save the note.",
    partialCopy:"Offline copy incomplete",
    partialOffline:"Offline · Some pages may be unavailable",
    passage:"The saved passage did not load. Reopen the chapter.",
    passageMissing:"The linked passage was not found. Try Sections.",
    pendingGrade:"Save your answers before restoring a backup.",
    pendingNote:"The notebook reached the browser’s limit. Save a backup file to keep the pending note.",
    persistence:"This browser did not grant storage protection. Save a backup file.",
    plan:"Your study plan could not be read. Check Backup in Settings.",
    planSave:"Your study plan did not save. Try again.",
    position:"Your place did not save. Keep this page open.",
    practicePlace:"Your last question could not be found. Open Practice again.",
    progress:"Progress did not load. Reopen Home.",
    progressList:"Questions & progress did not load. Reopen Practice.",
    question:"This question did not open. Try again.",
    questionFile:"The question list did not load. Try again.",
    questionImage:"The picture did not load. Reopen the question.",
    quota:"Your notebook reached the browser's 5 MB limit. Save a backup file before removing old highlights.",
    readBookmarks:"Some bookmarks could not be read. Check Backup in Settings.",
    readRecovery:"Your reading place could not be recovered. Use Restore in Settings > Backup.",
    readingLaw:"Law references did not load. Reopen the chapter.",
    readingSave:"Reading progress did not save. Try again.",
    recoverFlag:"Check Backup in Settings before changing flags.",
    recoverHighlight:"Check Backup in Settings before editing your highlights.",
    recovery:"Automatic recovery did not finish. Save a backup file now.",
    references:"Medicine references did not load. Reopen Medicines.",
    releases:"What’s new did not load.",
    removeCards:"The cards could not be removed. Try again.",
    reopenChapter:"Close and reopen the chapter to try again.",
    restore:"Restore did not finish. Keep the backup file.",
    restoreLimit:"Restore did not fit in the browser’s notebook space. Your previous data is unchanged. Keep the backup file.",
    restorePartial:"Restore stopped after some changes. Keep the backup file.",
    retry:"That did not work. Try again.",
    reviews:"Your reviews could not be read. Check Backup in Settings.",
    rollback:"Your answer could not be fully restored. Check the question before trying again.",
    route:"The page did not open. Tap Retry.",
    save:"The change did not save. Try again.",
    saveAgain:"Your answer did not save. Tap Save again.",
    saveAnswer:"Your answer did not save. Choose it again.",
    saveQuestion:"The change did not save. Try Save again.",
    saveReviews:"The review change did not save. Try again.",
    savedTopics:"Saved reading did not load. Open Saved in Questions & progress.",
    searchExplanation:"Some explanations did not load. Try the search again.",
    searchQuestions:"Question text did not load. Try the search again.",
    searchSections:"Section names did not load. Try the search again.",
    sentDate:"The sent date did not save. Confirm again.",
    setRestart:"This set was restarted in another window. Continue there.",
    setSave:"This set did not save. Try again.",
    share:"File sharing did not open. Use Save file.",
    sitting:"This sitting is unavailable. Choose another paper.",
    snapshot:"The automatic copy did not save. Save a backup file now.",
    snapshotSpace:"The browser could not store another automatic copy. Save a backup file now.",
    spelling:"Spelling suggestions did not load. Try the search again.",
    stalledUpdate:"The update stopped responding. Tap Update again.",
    stillAvailable:"Available offline · download interrupted",
    styles:"The page layout did not load. Tap Retry.",
    submitTest:"The test was not submitted. Tap Submit again.",
    summaries:"Chapter summaries did not load. Reopen Key numbers.",
    summaryMode:"Your chapter tab did not save. Try again.",
    syllabus:"The syllabus did not open. Reopen Required syllabus.",
    testChanged:"The saved test changed. Reopen Create a test.",
    testHistory:"Your test could not be read. Check Backup in Settings.",
    timerCopy:"An older timer could not be copied. Save a backup file.",
    topics:"Topic results did not load. Reopen Questions & progress.",
    undoHighlight:"The highlights changed. Reopen the passage before editing.",
    unexpected:"This did not work. Reopen the page.",
    unknownLink:"This link was not found. Home is open.",
    unreadableFile:"This backup contains unreadable notebook data. Choose another backup.",
    unsaved:"Some changes have not saved. Keep this page open.",
    unsavedUpdate:"Some changes have not saved. Keep this page open before updating.",
    unsupported:"This browser cannot keep an offline copy. Use the reader online.",
    unsupportedShort:"This browser cannot keep an offline copy.",
    updateIncomplete:"The update is not fully downloaded. Tap Update again in a moment.",
    updateInstall:"The update did not finish. Tap Update again.",
    updateNote:"Save a backup file in Settings to keep your unsaved note before updating.",
    updateRetry:"The update has not finished downloading. Tap Update again when online.",
    updateSave:"Your changes did not save. Keep this page open.",
    updateSaveRetry:"Save failed · tap to retry",
    updateTap:"Update interrupted · tap to retry",
    weakLoad:"Weak spots did not load. Try again.",
    weakRead:"Your Weak spots set could not be read. Reopen Weak spots.",
    weakSave:"This Weak spots set did not save. Try again.",
    wrongFile:"Choose a readable Hazzard notebook backup. Nothing was restored.",
  });
  const notices=new Set(Object.values(trouble));
  function recovery(label){
    return 'Could not read '+label+'.';
  }
  function repaired(label,damaged,restored){
    const damage=damaged===1?'one damaged entry':damaged+' damaged entries';
    const result=restored===damaged?'Recovered '+damage+' from a local copy.':
      'Kept '+damage+' aside.'+(restored?' Recovered '+restored+' from a local copy.':'')+' Check your backup for missing work.';
    return label+'. '+result;
  }
  function offlineFailure(error){
    const message=String(error?.message||'');
    if(isQuota(error)||/quota/i.test(message))return trouble.offlineLimit;
    if(error?.offlineUnsupported)return trouble.unsupported;
    if(/another tab/i.test(message))return trouble.anotherTab;
    if(/^Release changed/.test(message))return trouble.newer;
    return navigator.onLine?trouble.offlineRetry:trouble.offlinePaused;
  }
  function plain(e,fallback=trouble.unexpected){
    if(isQuota(e))return fallback===trouble.updateInstall?trouble.offlineLimit:trouble.quota;
    const message=typeof e?.message==='string'?e.message.trim():'';
    if((message===trouble.question||message===trouble.questionFile)&&
       (fallback===trouble.examOpen||fallback===trouble.examStart))return fallback;
    if(notices.has(message))return message;
    return isNetwork(e)&&fallback===trouble.unexpected?trouble.network:fallback;
  }
  // At pagehide Chrome can discard the document before even one read callback.
  // Enqueue the complete delta synchronously on the warm connection and commit it.
  // Fold pending deltas under one transaction on reopen, including both windows.
  // The joined log is one large record, written anew at every merge: only a strict commit leaves the old or the new one
  // whole when the phone dies.
  function usage(mode,work){
    const range=IDBKeyRange.bound('usage','usage~');
    if(mode==='mend')return database.mend('last',range);
    return database.run('last',mode==='read'?'readonly':'readwrite',tx=>{
      const store=tx.objectStore('last');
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
    },mode==='merge'?{durability:'strict'}:undefined);
  }
  return {usage,errorType,pathOnly,frames,error,release,totals,rows,trace,timeline,lastUpdateError,context:current,setContext:get=>{context=get;},
    isQuota,isNetwork,plain,recovery,repaired,offlineFailure,trouble,NOTEBOOK_FULL:trouble.quota,clear:()=>Promise.all([write('errors',s=>s.clear()),write('last',s=>s.delete('updateError'))])};
})();
