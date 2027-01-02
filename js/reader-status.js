/* Release status is transient UI only; it never writes notebook data. */
(() => {
  const VERSION = 'v1162', RELEASED = '02.01.2027';
  function isSlowNet() {
    const conn = navigator.connection;
    if (conn?.saveData || conn?.type === 'cellular') return true;
    if (conn?.effectiveType === '4g') return false;
    return ['slow-2g', '2g', '3g'].includes(conn?.effectiveType) ||
      (!['127.0.0.1', 'localhost'].includes(location.hostname) && ((conn?.downlink > 0 && conn.downlink < 2.2) || conn?.rtt >= 140));
  }
  // Requests begun before the first controller claimed this document never ran
  // through its fetch handler. Resource Timing covers fetches and book images.
  function firstVisitHandoff(sw) {
    if (!sw || performance.getEntriesByType('navigation')[0]?.workerStart) return;
    const scope=new URL('./',location.href).href, seen=new Set();
    let worker=null, claimedAt=sw.controller?performance.now():Infinity;
    sw.addEventListener('controllerchange',()=>{
      if(sw.controller)claimedAt=Math.min(claimedAt,performance.now());
    });
    function collect(entries){
      const added=[];
      for(const entry of entries){
        if(entry.workerStart || entry.startTime>claimedAt || entry.responseStatus>=400)continue;
        const url=entry.name.split(/[?#]/,1)[0];
        if(seen.has(url)||!(url.startsWith(scope+'chapters/')||url.startsWith(scope+'data/')))continue;
        seen.add(url);added.push(url);
      }
      if(worker && added.length && worker.state!=='redundant'){
        worker.postMessage({type:'HAZZARD_WARM_VISITED',version:VERSION,urls:added});
      }
    }
    if(window.PerformanceObserver?.supportedEntryTypes?.includes('resource')){
      const observer=new PerformanceObserver(list=>collect(list.getEntries()));
      observer.observe({type:'resource',buffered:true});
    }
    return (active,wait)=>{
      if(!active||worker)return;
      collect(performance.getEntriesByType('resource'));
      worker=active;
      if(!seen.size)return;
      const message={type:'HAZZARD_WARM_VISITED',version:VERSION,urls:[...seen]};
      if(!wait){worker.postMessage(message);return;}
      return new Promise(resolve=>{
        const channel=new MessageChannel();
        const finish=()=>{clearTimeout(timer);channel.port1.close();resolve();};
        const timer=setTimeout(finish,15000); // An older worker may not acknowledge the handoff.
        channel.port1.onmessage=finish;
        try{worker.postMessage(message,[channel.port2]);}catch{finish();}
      });
    };
  }
  const handoffFirstVisit=firstVisitHandoff(navigator.serviceWorker);
  // A page that the phone threw away comes back as a reload too. Nobody asked for that one.
  const reloadWaiting=performance.getEntriesByType('navigation')[0]?.type==='reload' && !document.wasDiscarded &&
    navigator.serviceWorker?.getRegistration().then(reg=>reg?.waiting).catch(()=>null);
  const workerIsNewer = version => /^v\d+$/.test(version) && Number(version.slice(1))>Number(VERSION.slice(1));
  // Read before the router starts; the marker is removed at once so a later reload does not repeat it.
  const updateFellBack=!!history.state?.hazzardUpdateFallback;
  if(updateFellBack)try{const {hazzardUpdateFallback,...state}=history.state;history.replaceState(state,'');}catch{}
  // A pull that found nothing newer says so after its reload.
  const nothingNewer=history.state?.hazzardNewest===VERSION;
  if(history.state?.hazzardNewest)try{const {hazzardNewest,...state}=history.state;history.replaceState(state,'');}catch{}
  const FALLBACK_NOTICE='Updated. Offline copy still downloading; stay online until it says Available offline.';
  function start() {
    const updateButton = document.createElement('button');
    updateButton.id = 'readerUpdateButton'; updateButton.type = 'button'; updateButton.hidden = true;
    document.body.append(updateButton);
    const detail = document.getElementById('releaseStatus');
    detail.dataset.released=RELEASED;
    const sw = navigator.serviceWorker;
    // Also prune at startup after a previously installed worker updates offline.
    HazzardHealth.release(VERSION);
    let registration, complete = false, progress = null, progressVersion = VERSION, otherCopyReady = false, applying = false, applyPhase = '', updateError = '', saveFailed = false;
    // The version that a tap, a pull or a reload is putting in just now.
    let target = '';
    let starting = null, preparing = false, prepareError = '', offlineUnsupported = false;
    // True until the worker first answers whether the saved copy is whole. Not known yet is never shown as missing.
    let checking=!!sw?.controller;
    if(checking)setTimeout(()=>{checking=false;render();},8000);
    let metrics=null, rebuilding=false, retryRebuild=false, downloadSize=null, packSizeRequest;
    // Set when an update had to activate online before its offline copy was complete (kept across the reload in history.state).
    let fallbackNotice=updateFellBack;
    const pulled=nothingNewer&&document.getElementById('pullRefresh');
    if(pulled){
      pulled.textContent='Newest version · '+VERSION;pulled.dataset.said='';pulled.hidden=false;
      setTimeout(()=>{if('said' in pulled.dataset)pulled.hidden=true;},3000);
    }
    // Snapshot on navigation so the manual download itself never reads notebook storage.
    let recent=[];
    function rememberPriorities(){
      const id=new URL(location.href).searchParams.get('chapter')||'';
      const current=/^(?:\d+s?|laws?|articles)$/.test(id)?[id==='articles'?id:id.replace(/s$/,'')]:[];
      recent=[...new Set([...current,...(window.HazzardSections?.recentChapterIds()||[])])].slice(0,5);
    }
    rememberPriorities();
    document.addEventListener('reader-route-ready',rememberPriorities);
    addEventListener('storage',event=>{if(event.key==='hazzard-place-v1')rememberPriorities();});
    addEventListener('hazzard-notebook-restored',rememberPriorities);
    // Download metrics are transient. After Update or an offline reload the
    // controller can verify the complete copy without sending progress events.
    window.HazzardOfflineProgress=()=>({
      version:progressVersion,percent:progress,state:detail.dataset.status,...metrics,
      readyToRead:complete||otherCopyReady||(rebuilding&&metrics?.readyToRead===true)
    });
    const versions=new WeakMap();
    const switched=(worker=sw?.controller)=>versions.has(worker)&&versions.get(worker)!==VERSION;
    const trace=async(phase,details)=>{
      try{await HazzardHealth.trace?.(phase,{version:VERSION,...details});}catch{}
    };
    // Progress from an installing worker and a stale tab's controller are
    // never permission to activate. Check the actual waiting worker's reply.
    const checked = new WeakSet(), watched = new WeakSet();
    function waiting(){
      const worker=registration?.waiting;
      return worker?.state==='installed' && checked.has(worker) &&
        workerIsNewer(versions.get(worker)) ? worker : null;
    }
    const reloadOnly=()=>sw?.controller?.state==='activated' && workerIsNewer(versions.get(sw.controller));
    const installing=()=>registration?.active && (registration.installing ||
      (registration.waiting && !checked.has(registration.waiting)));
    let refreshWorker;
    // A repeated hidden attribute write can invalidate :has() across the entire reader
    // on every download progress message, even when the control stays hidden.
    function setFlag(control, name, value) {
      if (control[name] !== value) control[name] = value;
    }
    function render() {
      const slowNet = isSlowNet();
      const offline=document.getElementById('readerConnection');
      if(offline){
        setFlag(offline, 'hidden', navigator.onLine);
        const message=complete||otherCopyReady?'Offline · everything saved on this phone':checking?'Offline':HazzardHealth.trouble.partialOffline;
        if(!offline.hidden&&offline.textContent!==message)offline.textContent=message;
      }
      const next=waiting(), incoming=versions.get(next);
      const reload=!next && reloadOnly();
      const ready=(next||reload) && (incoming||versions.get(sw.controller));
      // Offline he stays on the version he has: nothing could be fetched again if something were missing.
      const offered=applying ? target : navigator.onLine && ready;
      const pending=installing() && !next && !reload && !applying;
      const progressText=progress===null?'Preparing offline copy':
        (complete||otherCopyReady||rebuilding&&metrics?.readyToRead?'Updating offline copy':'Stay online to finish downloading')+' ('+progress+'%)';
      let state, text;
      if (applying && target) {
        state='waiting';
        text=applyPhase==='saving'?'Saving before update…':applyPhase==='downloading'?progressText:'Opening the new version…';
      } else if (next || reload) {
        state='waiting';
        text=updateError||'Version '+ready+' is ready.'+(navigator.onLine?'':' Update when you are online.');
      } else if (pending) {
        state='downloading';
        text=progress!==null && workerIsNewer(progressVersion)?'Downloading '+progressVersion+' · '+progress+'%':'Preparing the new version…';
      }
      else if (!navigator.onLine) { state = complete ? 'offline' : 'incomplete'; text = complete ? 'Offline - ' + VERSION + ' ready' : checking ? 'Checking the offline copy…' : HazzardHealth.trouble.partialCopy; }
      else if (prepareError) { state=complete?'ready':'incomplete';text=complete?HazzardHealth.trouble.stillAvailable:offlineUnsupported?HazzardHealth.trouble.copyUnavailable:'Offline download interrupted'; }
      else if (preparing || registration?.installing) { state = 'downloading'; text = progressText; }
      else if (!complete && slowNet && !preparing && !starting) { state = 'incomplete'; text = 'Offline download paused'; }
      else { state = complete ? 'ready' : 'downloading'; text = (complete ? 'Available offline' : 'Preparing offline reading'); }
      if (complete) fallbackNotice = false;
      else if (fallbackNotice && !prepareError && !pending && !next && !reload && !applying && navigator.onLine) text = FALLBACK_NOTICE;
      const readiness = pending || next || reload || applying || preparing || registration?.installing ? 'pending' : complete ? 'ready' : 'incomplete';
      if (detail.dataset.readiness !== readiness) detail.dataset.readiness = readiness;
      if (detail.dataset.status !== state) detail.dataset.status = state;
      const offer=applying?text:saveFailed?HazzardHealth.trouble.updateSaveRetry:updateError?HazzardHealth.trouble.updateTap:'Update · '+offered;
      if (offered && updateButton.textContent !== offer) updateButton.textContent = offer;
      setFlag(updateButton, 'disabled', applying);
      setFlag(updateButton, 'hidden', !offered);
      const settingsUpdate=document.getElementById('settingsUpdate');
      if(settingsUpdate)setFlag(settingsUpdate, 'hidden', !offered||applying);
      const download=document.getElementById('downloadOffline'),status=document.getElementById('settingsOfflineStatus');
      const again=document.getElementById('redownloadOffline');
      if(download&&again&&status){
        let message=text,action='';
        if(!sw||offlineUnsupported)message=HazzardHealth.trouble.unsupportedShort;
        else if(next||reload||pending||applying||!navigator.onLine){/* Use the current reader status. */}
        else if(preparing||registration?.installing)message=progressText;
        else if(starting)message='Checking the offline copy…';
        else if(prepareError){message=(complete?'Existing copy available offline. ':'')+prepareError;action='Retry';}
         else if(complete){message='Offline copy complete';if(sw.controller)action='Download again';}
        else{
          message=fallbackNotice?FALLBACK_NOTICE:slowNet?'Offline download paused':HazzardHealth.trouble.partialCopy;
          action='Download';
        }
        if(status.textContent!==message)status.textContent=message;
        if(action==='Download again'&&!packSizeRequest){
          packSizeRequest=fetch('asset-list.json').then(response=>{
            if(!response.ok)throw Error('Offline list unavailable');
            return response.json();
          }).then(list=>{
            if(list.version!==VERSION)throw Error('Offline list changed');
            const bytes=list.packs.reduce((total,pack)=>total+pack.bytes,0);
            downloadSize=' (about '+Math.ceil(bytes/1000000)+'\u00a0MB)';
          }).catch(()=>{downloadSize='';}).finally(render);
        }
        const label=downloadSize===null?'Checking download size…':'Download again'+downloadSize;
        const name=again.querySelector('span');
        if(name.textContent!==label)name.textContent=label;
        setFlag(again, 'disabled', downloadSize===null);
        setFlag(again, 'hidden', action!=='Download again');
        setFlag(download, 'hidden', action!=='Download'&&action!=='Retry');
        if(!download.hidden&&download.dataset.label!==action){
          download.dataset.label=action;
          download.innerHTML=HazzardIcon(action==='Retry'?'redo':'download')+'<span>'+action+'</span>';
          download.setAttribute('aria-label',action==='Retry'?'Retry offline download':'Download for offline');
        }
      }
    }
    function requestStatus() {
      const message={type:'HAZZARD_OFFLINE_STATUS'};
      try{
        sw?.controller?.postMessage(message);
        const next=registration?.waiting;
        if(next?.state==='installed'&&!checked.has(next))next.postMessage(message);
      }catch{retryWhenVisible();}
      render();
    }
    function confirmedOffline(worker) {
      if (!worker) return Promise.resolve(false);
      return new Promise(resolve => {
        const finish = ready => {
          clearTimeout(timer);
          sw.removeEventListener('message', receive);
          resolve(ready);
        };
        const receive = event => {
          const data=event.data;
          if (event.source===worker && data?.type==='HAZZARD_OFFLINE_STATUS' && !Number.isFinite(data.progress)) {
            // An update in a different tab leaves this page on the previous release.
            // Its status is never permission to download that old version again.
            finish(data.version===VERSION?data.complete===true:null);
          }
        };
        // No reply in time means unknown (the worker may be busy), not "missing": null never starts a fresh download.
        const timer=setTimeout(()=>finish(null),3000);
        sw.addEventListener('message',receive);
        try {worker.postMessage({type:'HAZZARD_OFFLINE_STATUS'});} catch {finish(null);retryWhenVisible();}
      });
    }
    function prepareCold(fresh=false) {
      retryWhenVisible();
      return new Promise((resolve,reject) => {
        const loader=new Worker(new URL('sw.js?prepare='+encodeURIComponent(VERSION)+(fresh?'&fresh=1':''),location.href));
        const fail=error=>{loader.terminate();reject(error);};
        trace(fresh?'rebuild started':'download started');
        loader.onerror=event=>{
          event.preventDefault();
          const error=Error('Offline download interrupted');
          error.details={path:event.filename||'sw.js',line:event.lineno,column:event.colno,status:0};
          if(event.error?.stack)error.details.frames=HazzardHealth.frames(event.error.stack);
          fail(error);
        };
        loader.onmessage=event=>{
          const data=event.data;
          if(data.nextVersion){
            loader.terminate();
            trace('release changed',{nextVersion:data.nextVersion});
            checkReplacement(data.nextVersion);
            resolve();return;
          }
          if(data.error){
            const error=Error(data.error);
            if(typeof data.name==='string')error.name=data.name;
            error.details=data.details;
            fail(error);return;
          }
          if(data.prepared){loader.terminate();trace(fresh?'rebuild ready':'download ready');resolve();return;}
          if(Number.isFinite(data.progress)){metrics=data.metrics||null;progress=data.progress;progressVersion=VERSION;render();}
        };
        loader.postMessage({type:'HAZZARD_PREPARE_COLD',version:VERSION,recent});
      });
    }
    function downloadAgain(){
      if(starting||preparing||!navigator.onLine||!sw?.controller||reloadOnly()||registration?.waiting||registration?.installing)return;
      metrics={readyToRead:complete};
      retryRebuild=false;rebuilding=true;preparing=true;complete=false;progress=0;progressVersion=VERSION;prepareError='';
      render();
      starting=prepareCold(true).catch(error=>{
        HazzardHealth.error('offline download',error,error.details);
        retryRebuild=true;prepareError=HazzardHealth.offlineFailure(error);progress=null;
      }).finally(()=>{
        rebuilding=false;preparing=false;starting=null;requestStatus();
      });
    }
    async function yieldToReader(cold=false){
      if(document.readyState!=='complete')await new Promise(r=>addEventListener('load',r,{once:true}));
      // One painted frame first (a hidden tab paints nothing, so cap the wait), then an idle moment.
      await new Promise(r=>{const cap=setTimeout(r,1000);requestAnimationFrame(()=>setTimeout(()=>{clearTimeout(cap);r();},0));});
      if(cold){
        // Keep cold first-open network and CPU free for the first painted screen before starting the 132 MB pack worker.
        await new Promise(r=>{
          let timer;
          const finish=()=>{document.removeEventListener('reader-route-ready',bump);clearTimeout(timer);r();};
          const bump=()=>{clearTimeout(timer);timer=setTimeout(finish,1200);};
          document.addEventListener('reader-route-ready',bump);
          bump();
        });
      }
      await new Promise(r=>window.requestIdleCallback?requestIdleCallback(r,{timeout:3000}):setTimeout(r,200));
    }
    let registerWhenVisible=false;
    function registerReader(manual=false){
      if(starting||!sw)return starting;
      if(!navigator.onLine){requestStatus();return Promise.resolve();}
      // Android fires online and connection changes while the installed app is in the background, where a
      // registration call can fail and log; it waits until the reader is on screen again.
      if(document.hidden&&!manual){registerWhenVisible=true;return Promise.resolve();}
      registerWhenVisible=false;
      prepareError='';offlineUnsupported=false;
      let step='registration';
      starting=(async()=>{
        const prior=await sw.getRegistration();
        const slowNet=!manual&&isSlowNet();
        if(!prior&&!manual){
          await yieldToReader(true);
          if(!navigator.onLine)return;
        }
        step='registration';
        // An existing registration is used as it is. register() would fetch sw.js again, and a phone switching
        // networks (the online and connection-change calls) fails that fetch for nothing; the visibility check updates it.
        if(!prior)trace('register');
        // Use fresh worker dependencies on new installations. Already installed
        // copies are protected by the release-specific import in sw.js.
        const reg=prior||await sw.register('sw.js',{updateViaCache:'none'});
        if(prior&&!prior.installing)prior.update().catch(()=>{});
        if(!reg)throw Object.assign(Error(HazzardHealth.trouble.unsupportedShort),{offlineUnsupported:true});
        track(reg);
        requestStatus();
        const worker=sw.controller||reg.active;
        // A lost or superseded first install can leave sw.ready pending
        // forever. On first claim controllerchange resumes registration.
        if(!worker){retryWhenVisible();return;}
        await handoffFirstVisit?.(worker,slowNet);
        step='status';
        const alreadyReady=await confirmedOffline(worker);
        probeAgain=alreadyReady==null&&!switched(worker);
        if(probeAgain)retryWhenVisible();
        // sw.ready can precede clients.claim on first install. Only an actual different controller rules out this worker.
        const eligible=()=>navigator.onLine&&!complete&&!switched(worker)&&(!sw.controller||sw.controller===worker)&&!reg.waiting&&!(reg.installing&&prior?.active);
        if((alreadyReady===false||manual&&!alreadyReady)&&!slowNet&&eligible()){
          if(prior&&!manual){
            await yieldToReader();
            if(!eligible())return;
          }
          preparing=true;progress=0;render();
          step='download';
          await prepareCold();
          requestStatus();
        }
      })().catch(error=>{
        HazzardHealth.error('offline '+step,error,error.details);
        // An intact earlier copy stays complete; the worker's own status reply decides.
        offlineUnsupported=!!error?.offlineUnsupported;prepareError=HazzardHealth.offlineFailure(error);progress=null;
      }).finally(()=>{preparing=false;starting=null;requestStatus();});
      render();
      return starting;
    }
    // Losing the controlling worker can also invalidate the registration
    // held by this page. Always resolve the current registration by scope.
    let rollover='', recoveryTimer, retryDelay=3000, probeAgain=false;
    function track(reg){
      registration=reg;
      reg.onupdatefound=()=>watch(reg.installing);
      watch(reg.installing);
      watch(reg.waiting);
    }
    function retryWhenVisible(delay=retryDelay){
      clearTimeout(recoveryTimer);
      if(!sw||!navigator.onLine||document.hidden||applying||updateError)return;
      recoveryTimer=setTimeout(reconcile,delay);
    }
    function checkReplacement(target){
      rollover=workerIsNewer(target)?target:rollover||VERSION;
      retryWhenVisible(0);
    }
    // A note, a mark, typed words, a dialog, a file window or a timed test in hand: nothing is replaced under it.
    function inHand(){
      const field=document.activeElement?.closest?.('input:not([type=checkbox],[type=radio],[type=file]),textarea,[contenteditable=true]');
      return !!(window.HazzardBusyReading?.()||document.querySelector('#markBar:not([hidden])')||field&&(field.value??field.textContent));
    }
    // A new version goes in only by a tap on Update, a pull or a reload (Eias, 01.01.2027).
    // What cannot wait: the open copy is not whole and its release is gone from the site, or another window has already
    // changed the version. Then the page loads again as soon as no question and no note is in hand.
    const whole=()=>complete||rebuilding&&metrics?.readyToRead===true;
    async function reconcile(){
      if(!sw||!navigator.onLine||document.hidden||applying)return;
      if(!reloadOnly()&&waiting()&&whole())return;
      if(reloadOnly()||rollover&&waiting()){
        // Never replace an answer screen or an editor under the reader.
        if(inHand()||document.querySelector('#readerViewport:not([hidden]):not([inert]) #mcqViewport.question-run:not([hidden])')){
          retryWhenVisible(5000);
          return;
        }
        if(!updateError)await applyUpdate();
        return;
      }
      try{
        const current=await sw.getRegistration();
        if(!current||!(current.active||current.installing||current.waiting)){
          if(registration)rollover ||= VERSION;
          registration=null;
          complete=false;
          if(!starting)registerReader();
        }else{
          if(current!==registration)track(current);
          if(!current.installing&&!current.waiting&&!starting&&!switched()){
            if(probeAgain||!complete&&!prepareError&&!isSlowNet())registerReader();
            else if(rollover)await current.update();
          }
          requestStatus();
        }
      }catch(error){HazzardHealth.error('update check',error);}
      if(rollover||installing()||!sw.controller||preparing||probeAgain){
        retryDelay=Math.min(30000,retryDelay*2);
        retryWhenVisible();
      }
    }
    function watch(worker) {
      if (!worker || watched.has(worker)) return;
      watched.add(worker);
      if(worker.state==='installing'){
        progress=null;
        if(preparing)rollover ||= VERSION;
        retryWhenVisible();
      }
      worker.addEventListener('statechange', () => {
        if(worker.state==='redundant')progress=null;
        if(!sw.controller||rollover)retryWhenVisible();
        requestStatus();
      });
      render();
    }
    // Looks for a newer release and waits while it is downloaded and checked. True when this one is the newest.
    async function checkNow(signal){
      if(!sw||!navigator.onLine)return false;
      const reg=registration||await sw.getRegistration();
      if(!reg?.active)return false;
      if(reg!==registration)track(reg);
      let newest=false;
      if(!reg.installing){
        let timer;
        try{
          newest=await Promise.race([reg.update().then(()=>!reg.installing&&!reg.waiting&&!reloadOnly()),new Promise(resolve=>{timer=setTimeout(resolve,4000);})])===true;
        }finally{clearTimeout(timer);}
      }
      // Keep serving the present reader while the new one installs. Only a checked waiting worker can win.
      if(signal.aborted||(!reg.installing&&(!reg.waiting||waiting())))return newest;
      await new Promise(resolve=>{
        const worker=reg.installing||reg.waiting;
        function finish(){
          clearTimeout(timer);
          signal.removeEventListener('abort',finish);
          worker.removeEventListener('statechange',check);
          sw.removeEventListener('message',check);
          resolve();
        }
        function check(){
          if(waiting()===worker||worker.state==='redundant'||worker===sw.controller)finish();
        }
        const timer=setTimeout(finish,45000);
        signal.addEventListener('abort',finish,{once:true});
        worker.addEventListener('statechange',check);
        sw.addEventListener('message',check);
        requestStatus();
        check();
      });
      return false;
    }
    // A pull puts a waiting version in. Without one it looks for a newer release first, then loads the screen again.
    window.HazzardRefresh=async()=>{
      if(applying)return;
      let newest=false;
      if(!waiting()&&!reloadOnly()){
        const page=location.href,request=new AbortController(),{signal}=request,cancel=()=>request.abort();
        // The open page can be used during the check. A new touch takes the reload back, so that it never interrupts him.
        for(const type of ['pointerdown','keydown','pagehide','visibilitychange'])
          addEventListener(type,cancel,{signal,capture:true});
        try{newest=await checkNow(signal);}catch{retryWhenVisible();}
        const interrupted=signal.aborted||location.href!==page||document.hidden;
        request.abort();
        if(interrupted)return;
      }
      await applyUpdate('pull',newest);
    };
    // via: tap, pull or refresh (a reload of the page). Without it the page cannot go on without the new version.
    async function applyUpdate(via,newest=false) {
      const pull=via==='pull',worker=pull&&!navigator.onLine?null:waiting();
      if (applying || !pull&&!worker&&!reloadOnly()) return;
      target=worker||reloadOnly()?versions.get(worker||sw.controller):'';
      trace(target?'update '+(via||'at once'):'refresh',target?{nextVersion:target}:{});
      applying = true; applyPhase = 'saving'; updateError = ''; saveFailed = false; render();
      // Freeze interactions only during the save/activation, so a new
      // answer cannot race the snapshot we are about to await.
      const surfaces = [...document.querySelectorAll('main,#appTabs,#chapterHeader,#panel,#markBar')];
      const previous = surfaces.map(element => element.inert);
      surfaces.forEach(element => { element.inert = true; });
      function release(){
        applying = false; applyPhase = ''; target = '';
        surfaces.forEach((element, i) => { element.inert = previous[i]; });
        render();
      }
      try {
        await window.HazzardPrepareUpdate();
        trace('saved');
      } catch (error) {
        HazzardHealth.error('update save',error);
        console.error('Update save failed:', error);
        if(target){saveFailed = true; updateError = HazzardHealth.plain(error, HazzardHealth.trouble.beforeUpdate);}
        release();
        if(pull)throw error;
        return;
      }
      let fellBack = false;
      try {
        // Saving can outlive a worker. Never send the request to its replacement.
        let activated = worker ? sw.controller===worker : pull||reloadOnly();
        if (worker && !activated && (waiting()===worker || worker.state==='activating')) {
          applyPhase='opening';render();
          activated = await new Promise((resolve, reject) => {
            const channel = typeof MessageChannel === 'function' ? new MessageChannel() : null;
            if (via==='refresh' && !channel) { resolve(false); return; }
            let settled = false, timer;
            const restartTimer=()=>{
              clearTimeout(timer);
              timer=setTimeout(()=>done(reject,Error(HazzardHealth.trouble.stalledUpdate)),60000);
            };
            const done = (fn, arg) => {
              if (settled) return;
              settled = true;
              clearTimeout(timer);
              worker.removeEventListener('statechange', changed);
              sw.removeEventListener('controllerchange', changed);
              channel?.port1.close();
              fn(arg);
            };
            function changed() {
              if(sw.controller===worker)done(resolve,true);
              else if(worker.state==='redundant')done(resolve,false);
            }
            restartTimer();
            worker.addEventListener('statechange', changed);
            sw.addEventListener('controllerchange', changed);
            if(worker.state==='activating')return;
            const message = {type:'HAZZARD_APPLY_UPDATE', online:navigator.onLine};
            if (via) message.via=via;
            if (via==='refresh') message.reloadStartedAt=performance.timeOrigin;
            if (channel) {
              channel.port1.onmessage = msg => {
                const data = msg.data || {};
                if (data.phase === 'skipped') {
                  done(resolve, false);
                } else if (data.phase === 'downloading') {
                  restartTimer();
                  applyPhase = 'downloading';
                  if (Number.isFinite(data.progress)) progress = data.progress;
                  if (data.error) console.warn('Waiting update incomplete; re-downloading:', data.error);
                  render();
                } else if (data.phase === 'fallback') {
                  console.warn('Activating waiting update online after repair issue:', data.error || HazzardHealth.trouble.partialCopy);
                  trace('fallback');fellBack = true;
                } else if (data.phase === 'error') {
                  console.warn('Update incomplete:', data.error);
                  done(reject, Error(navigator.onLine ? HazzardHealth.trouble.updateIncomplete : HazzardHealth.trouble.updateRetry));
                }
              };
              try { worker.postMessage(message, [channel.port2]); } catch(e) { done(reject,e); }
            } else {
              try { worker.postMessage(message); } catch(e) { done(reject,e); }
            }
          });
        }
        if (!activated && !pull) { release(); return; }
        if (fellBack) try { HazzardScreenResume.keep({hazzardUpdateFallback: true}); } catch {}
        else if (newest && !target) try { HazzardScreenResume.keep({hazzardNewest: VERSION}); } catch {}
        if (target && activated) window.HazzardDebug?.step('update put in',VERSION,target);
        location.reload();
      } catch (error) {
        HazzardHealth.error('update activation',error);
        console.error('Update activation failed:', error);
        updateError = HazzardHealth.plain(error, HazzardHealth.trouble.updateInstall);
        release();
        if(pull)throw error;
      }
    }
    for(const button of [updateButton,document.getElementById('settingsUpdate')])button?.addEventListener('click',()=>{
      window.HazzardStorage?.requestPersistence();
      applyUpdate('tap');
    });
    addEventListener('online', () => { if(!saveFailed)updateError = ''; requestStatus(); if (!retryRebuild) registerReader(); });
    addEventListener('offline', requestStatus);
    addEventListener('hazzard-storage-status', render);
    document.addEventListener('reader-route-ready',()=>{if(rollover)retryWhenVisible(0);});
    document.addEventListener('visibilitychange', () => {
      if(document.hidden||applying)return;
      if(registerWhenVisible||!sw?.controller||!registration?.active)registerReader();
      else if(navigator.onLine)registration.update().catch(()=>retryWhenVisible());
      requestStatus();
      if(rollover)retryWhenVisible(0);
    });
    if (sw) {
      sw.addEventListener('message', async event => {
        const data = event.data;
        const source=event.source;
        if(!source?.scriptURL||new URL(source.scriptURL).origin!==location.origin||new URL(source.scriptURL).pathname!==new URL('sw.js',location.href).pathname)return;
        if(data?.type==='HAZZARD_ERROR_CONTEXT'){event.ports[0]?.postMessage(HazzardHealth.context());return;}
        if(data?.type==='HAZZARD_RELEASE_CHANGED'){checkReplacement(data.nextVersion);return;}
        if(data?.type!=='HAZZARD_OFFLINE_STATUS')return;
        if(/^v\d+$/.test(data.version))versions.set(source,data.version);
        if(!Number.isFinite(data.progress) && source.state==='installed'){
          if(source!==registration?.waiting){
            const reg=await sw.getRegistration();
            if(reg)track(reg);
          }
          if(source===registration?.waiting)checked.add(source);
        }
        if(Number.isFinite(data.progress)){
          const reg=registration||await sw.getRegistration();
          const current=data.version===VERSION;
          const update=workerIsNewer(data.version)&&(source===reg?.installing||source===reg?.waiting);
          if(!current&&!update)return;
          metrics=data.metrics||null;
          progress=Math.max(0,Math.min(100,Math.floor(data.progress)));progressVersion=data.version;
        }
        if (event.source === sw.controller) {
          checking=false;
          complete = !rebuilding && data.version === VERSION && data.complete === true;
          if(complete&&!registration?.installing)progress=null;
          otherCopyReady = data.version !== VERSION && data.complete === true;
          if(workerIsNewer(data.version))rollover=data.version;
          else if(complete&&!workerIsNewer(rollover)&&!registration?.installing&&!registration?.waiting){
            rollover='';retryDelay=3000;probeAgain=false;
          }
        }
        render();
        if(rollover&&(waiting()||reloadOnly()))retryWhenVisible(0);
        if(source===refreshWorker&&typeof data.refreshReady==='boolean'){
          refreshWorker=null;
          if(data.complete===true&&data.refreshReady&&workerIsNewer(data.version)&&source===waiting()&&navigator.onLine)applyUpdate('refresh');
        }
      });
      if(!navigator.onLine)sw.getRegistration().then(reg=>{
        if(!reg||registration)return;
        registration=reg;watch(reg.waiting);requestStatus();
      }).catch(()=>{});
      if(reloadWaiting)reloadWaiting.then(worker=>{
        if(worker?.state!=='installed')return;
        refreshWorker=worker;
        worker.postMessage({type:'HAZZARD_OFFLINE_STATUS',reloadStartedAt:performance.timeOrigin});
      }).catch(()=>{refreshWorker=null;});
      sw.addEventListener('controllerchange', () => {
        trace('controller changed');complete=false;otherCopyReady=false;
        if(!sw.controller)checkReplacement();
        else if(!applying){
          requestStatus();
          if(!starting)registerReader();
          else retryWhenVisible();
        }
      });
      document.getElementById('redownloadOffline')?.addEventListener('click',downloadAgain);
      document.getElementById('downloadOffline')?.addEventListener('click',()=>retryRebuild?downloadAgain():registerReader(true));
      navigator.connection?.addEventListener('change', () => { render(); if (!complete && !preparing && !starting && !isSlowNet()) registerReader(); });
      registerReader();
      sw.ready.then(requestStatus).catch(() => {});
    }
    render();
  }
  if (window.HazzardPrepareUpdate) start();
  else addEventListener('hazzard-reader-ready', start, { once: true });
})();
