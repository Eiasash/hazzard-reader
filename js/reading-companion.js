/* One URL describes the visible surface. Unified session trail powers Back, Forward and browser history. */
window.HazzardRouter=(()=>{
  let activate,leave,capture,tail=Promise.resolve(),generation=0,traversing=false,failedURL='';
  let rendering=false,supersedeLoad;
  const summaryOnly=new Set();
  const TRAIL_KEY='hazzard-nav-trail:'+location.pathname;
  const MAX_ENTRIES=100;
  function makeId(){return 't'+Date.now().toString(36)+Math.random().toString(36).slice(2,7);}
  let trail={sessionId:makeId(),cursor:0,entries:[]};
  function readTrail(){
    try{
      const saved=JSON.parse(sessionStorage.getItem(TRAIL_KEY)||'null');
      if(saved&&typeof saved.sessionId==='string'&&Array.isArray(saved.entries)&&saved.entries.length&&Number.isInteger(saved.cursor)){
        trail=saved;
        trail.cursor=Math.max(0,Math.min(trail.entries.length-1,trail.cursor));
      }
    }catch{}
  }
  readTrail();
  function persistTrail(){
    try{sessionStorage.setItem(TRAIL_KEY,JSON.stringify(trail));}catch{}
    dispatchEvent(new CustomEvent('hazzard-trail-change',{detail:{canBack:canBack(),canForward:canForward(),cursor:trail.cursor,length:trail.entries.length}}));
  }
  function owns(url){
    const path=s=>s.replace(/\/index\.html$/,'/');
    return url.origin===location.origin&&path(url.pathname)===path(location.pathname);
  }
  function canonical(url){
    // Addresses of screens that were folded into others.
    if(url.searchParams.get('panel')==='revision'){url.searchParams.delete('panel');url.searchParams.set('focus','revision');}
    if(url.searchParams.get('panel')==='mock')url.search='?chapter=mock';
    if(url.searchParams.get('review')==='1'){url.searchParams.set('today','1');url.searchParams.delete('queue');}
    const lawCard=url.searchParams.get('lawCard')||'';
    if(url.searchParams.get('chapter')==='laws'&&/^(?:ima-article-|cited-(?!moh-)|valve-|ima-harrison-)/.test(lawCard)){
      url.searchParams.set('chapter','articles');
      if(!lawCard.startsWith('ima-harrison-'))url.searchParams.delete('lawCard');
      if(!url.hash)url.hash='#law-card-'+encodeURIComponent(lawCard);
    }
    if(url.searchParams.get('review')==='1'&&(!url.searchParams.has('chapter')||url.searchParams.get('chapter')==='bank')){
      if(!url.searchParams.has('chapter')){const prior=new URLSearchParams(url.search);url.search='';url.searchParams.set('chapter','bank');for(const [key,value] of prior)url.searchParams.append(key,value);}
      if(url.searchParams.get('queue')==='today')url.searchParams.delete('queue');
    }
    const params=url.searchParams;
    params.delete('chapterSort');
    const chapter=params.get('chapter');
    if(summaryOnly.has(chapter))params.set('chapter',chapter+'s');
    // Old bookmarks used an intermediate chapter stop before the viewer.
    const legacyTable=chapter&&/^#table-at-([\w-]+)$/.exec(url.hash);
    if(legacyTable&&!params.has('table')&&!params.has('printedTable')){
      params.set('savedTable',legacyTable[1]);
      url.hash='';
    }
    if(!params.size&&['#flags','#missed','#changed'].includes(url.hash))params.set('chapter','bank');
    if(params.get('chapter')==='bank'){
      params.delete('redo');
      if(!params.has('q')&&!params.has('session')){
        // Old question menus keep their source and search filters. Actual sittings
        // and individual questions must never be rewritten as menus.
        const saved=['#saved','#unsure','#changed'].includes(url.hash)||params.has('lists');
        const weak=params.has('concepts')||url.hash==='#missed';
        if(url.hash==='#flags'){url.search='?practice=1';url.hash='';}
        else if(weak||saved||(!url.hash&&!['review','saved','practiceResume','sitting','concept','weakDrill','startPractice'].some(key=>params.has(key)))){
          for(const key of ['chapter','browse','lists','concepts','practiceResume'])params.delete(key);
          params.set('stats','1');
          url.hash=weak?'weak-spots':saved?'saved':'questions';
        }
      }
    }
    return url;
  }
  function ensureInitialEntry(){
    const currentUrl=location.href;
    const stateRef=history.state?.hazzardTrail;
    if(stateRef&&stateRef.sessionId===trail.sessionId&&trail.entries[stateRef.index]?.id===stateRef.id){
      trail.cursor=stateRef.index;
      trail.entries[trail.cursor].url=currentUrl;
    }else if(trail.entries.length&&trail.entries[trail.cursor]?.url===currentUrl){
      const entry=trail.entries[trail.cursor];
      history.replaceState({...history.state,hazzardTrail:{sessionId:trail.sessionId,index:trail.cursor,id:entry.id}},'',currentUrl);
    }else if(trail.entries.length){
      trail.entries=trail.entries.slice(0,trail.cursor+1);
      const id=makeId();
      trail.entries.push({id,url:currentUrl,snapshot:null});
      if(trail.entries.length>MAX_ENTRIES)trail.entries.splice(0,trail.entries.length-MAX_ENTRIES);
      trail.cursor=trail.entries.length-1;
      history.replaceState({...history.state,hazzardTrail:{sessionId:trail.sessionId,index:trail.cursor,id}},'',currentUrl);
    }else{
      const id=makeId();
      trail={sessionId:trail.sessionId||makeId(),cursor:0,entries:[{id,url:currentUrl,snapshot:null}]};
      history.replaceState({...history.state,hazzardTrail:{sessionId:trail.sessionId,index:0,id}},'',currentUrl);
    }
    persistTrail();
  }
  function saveCurrentSnapshot(explicitUrl,prepared){
    if(!trail.entries.length)return null;
    const entry=trail.entries[trail.cursor];
    if(!entry)return null;
    try{
      const snap=prepared??capture?.(explicitUrl||entry.url||location.href);
      if(snap){
        entry.snapshot=snap;
        persistTrail();
      }
      return snap||null;
    }catch{return null;}
  }
  function recordTransition(targetUrl,state={},replace=false,snapshot=null){
    const href=typeof targetUrl==='string'?new URL(targetUrl,location.href).href:targetUrl.href;
    if(!trail.entries.length)ensureInitialEntry();
    if(replace){
      const entry=trail.entries[trail.cursor];
      entry.url=href;
      if(state?.hazzardSnapshot)entry.snapshot=state.hazzardSnapshot;
      const nextState={...state,hazzardTrail:{sessionId:trail.sessionId,index:trail.cursor,id:entry.id}};
      history.replaceState(nextState,'',href);
      persistTrail();
      return nextState;
    }
    const outgoing=trail.entries[trail.cursor];
    const snap=saveCurrentSnapshot(outgoing?.url||location.href,snapshot);
    if(outgoing){
      try{
        history.replaceState({...history.state,hazzardSnapshot:snap||history.state?.hazzardSnapshot||null,hazzardTrail:{sessionId:trail.sessionId,index:trail.cursor,id:outgoing.id}},'');
      }catch{}
    }
    trail.entries=trail.entries.slice(0,trail.cursor+1);
    const id=makeId();
    const entry={id,url:href,snapshot:state?.hazzardSnapshot||null};
    // The same retry can be resumed from another tab. Keep its original result in this trail.
    if(state?.mistakesParent&&new URL(href).searchParams.get('retry')==='1')entry.mistakesParent=state.mistakesParent;
    trail.entries.push(entry);
    if(trail.entries.length>MAX_ENTRIES){
      const drop=trail.entries.length-MAX_ENTRIES;
      trail.entries.splice(0,drop);
    }
    trail.cursor=trail.entries.length-1;
    const nextState={...state,hazzardPreviousURL:outgoing?.url||location.href,hazzardTrail:{sessionId:trail.sessionId,index:trail.cursor,id}};
    history.pushState(nextState,'',href);
    persistTrail();
    return nextState;
  }
  function commitUI(targetUrl,state={},replace=false,snapshot=null){
    return recordTransition(targetUrl,state,replace,snapshot);
  }
  const navChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('hazzard-nav-busy'):null;
  function signalBusy(busy){
    try{navChannel?.postMessage({type:'HAZZARD_USER_NAV_BUSY',busy});}catch{}
    try{navigator.serviceWorker?.controller?.postMessage({type:'HAZZARD_USER_NAV_BUSY',busy});}catch{}
  }
  function render(url,state,back=false,force=false,snapshot=null){
    const request=++generation;
    supersedeLoad?.();
    const superseded=new Promise(resolve=>{supersedeLoad=resolve;});
    const run=async()=>{
      if(request===generation)await activate(url,state,back,()=>request===generation,force,snapshot,superseded);
    };
    failedURL='';signalBusy(true);
    // Paint an idle history traversal in this turn. Shared chapter mounts still run in order.
    const previous=rendering?tail:null;
    rendering=true;
    const work=previous?previous.then(run):run();
    const finished=work.catch(error=>{
      if(request!==generation)return;
      failedURL=url.href;
      document.dispatchEvent(new CustomEvent('reader-route-error',{detail:error}));
    }).finally(()=>{
      if(request===generation){rendering=false;supersedeLoad=null;signalBusy(false);}
    });
    if(request===generation)tail=finished;
    return tail;
  }
  // popstate has already selected the parent. Return to the sitting's actual
  // history entry before acting so its URL, choices and Back trail stay together.
  let heldSet=null;
  function trailIndex(ref){
    return ref?.sessionId===trail.sessionId?trail.entries.findIndex(e=>e.id===ref.id):-1;
  }
  function keepSetEntry(parent,action){
    const entry=trail.entries[trail.cursor],target=trailIndex(history.state?.hazzardTrail);
    if(target>=0&&target!==trail.cursor){
      heldSet={id:entry.id,action};
      history.go(trail.cursor-target);
      return;
    }
    // An older entry may predate this tab's recorded trail.
    history.pushState({...history.state,hazzardPreviousURL:parent.href,
      hazzardTrail:{sessionId:trail.sessionId,id:entry.id,index:trail.cursor}},'',entry.url);
    action();
  }
  function askToLeaveExam(url,back=false){
    const host=document.querySelector('#mcqViewport:is([data-timed-paper],[data-timed-exam]):not([hidden])');
    const exit=host?.querySelector('[data-sim="exit"]');
    // The sitting and its start card can share an address but are different entries.
    if(!exit||(!back&&url.href===host.dataset.timedExam))return false;
    const ask=()=>{
      if(!exit.isConnected)return;
      if(url.href===location.href)delete host.dataset.exitTo;
      else host.dataset.exitTo=url.href;
      if(exit.getAttribute('aria-expanded')!=='true')exit.click();
    };
    if(back)keepSetEntry(url,ask);else ask();
    return true;
  }
  // A finished set (HazzardSetComplete): Back leaves it for the screen it was started from, never for one of its questions.
  // A Weak spots set keeps one entry per question (weakRun); every other set is one entry.
  const finishedSet=()=>document.querySelector('#readerViewport:not([hidden]) #mcqViewport:not([hidden]) .set-complete');
  const weakRun=href=>new URL(href,location.href).searchParams.get('weakRun');
  function entryBefore(index,accepts=()=>true){
    const entry=trail.entries[trail.cursor],run=weakRun(entry?.url||location.href);
    // The browser keeps fewer entries than the trail (Chrome 50). A step to one that it dropped does nothing at all.
    const first=Math.max(0,trail.entries.length-history.length);
    const parent=trailIndex(entry?.mistakesParent);
    if(parent>=first&&parent<index&&accepts(new URL(trail.entries[parent].url,location.href)))return parent;
    for(let i=index-1;i>=first;i--){
      const url=new URL(trail.entries[i].url,location.href);
      if((!run||weakRun(url)!==run)&&accepts(url))return i;
    }
    return -1;
  }
  const startedFrom=accepts=>trail.entries[entryBefore(trail.cursor,accepts)]?.url||'';
  function stepTo(index){
    saveCurrentSnapshot(trail.entries[trail.cursor]?.url,leave?.());
    traversing=true;history.go(index-trail.cursor);
  }
  // A deep link has no parent entry. Put the list behind it once, preserving the
  // original result entry so Android Back, the header and the return button agree.
  function ensureParent(href){
    const target=canonical(new URL(href,location.href)).href;
    if(trail.entries[trail.cursor-1]?.url===target)return;
    const here=location.href,state=history.state;
    recordTransition(target,{},true);
    recordTransition(here,state,false);
  }
  function leaveSet(fallback){
    const index=entryBefore(trail.cursor);
    if(index<0)go(fallback,{replace:true});else stepTo(index);
  }
  // A Back to button: the nearest earlier visit to that screen, where it was left; opened anew when there is none.
  function returnTo(href,options){
    const target=canonical(new URL(href,location.href)).href,index=entryBefore(trail.cursor,url=>url.href===target);
    if(index<0)go(target,options);else stepTo(index);
  }
  // Native Back can first land on an intermediate visit or a Weak spots question.
  function passFinishedSet(){
    const run=weakRun(trail.entries[trail.cursor]?.url||location.href),ref=history.state?.hazzardTrail;
    if(ref?.sessionId!==trail.sessionId||!finishedSet())return false;
    const at=trailIndex(ref),parent=trailIndex(trail.entries[trail.cursor]?.mistakesParent);
    if(at<0||at>=trail.cursor)return false;
    if(parent>=0&&parent<at){history.go(parent-at);return true;}
    if(!run||weakRun(location.href)!==run)return false;
    const index=entryBefore(at);
    if(index>=0)history.go(index-at);
    else{trail.cursor=at;go('?stats=1#weak-spots',{replace:true});}
    return true;
  }
  // Header and browser Back step to the previous question and keep the set's own entry;
  // from a question opened from a list row it returns to the list (HazzardMCQ.openedFromList), and from the answers of a
  // finished test or a question of the Missed list to its result.
  function stepBackInsideSet(url){
    // Android Back can traverse history before a non-modal sheet gets a close request.
    const topics=document.querySelector('.directory-topic-sheet[open]');
    if(topics){
      if(url)keepSetEntry(url,()=>topics.close());else topics.close();
      return true;
    }
    const outgoing=trail.entries[trail.cursor],host=document.querySelector('#readerViewport:not([hidden]) #mcqViewport.question-run:not([hidden],[data-paper-answers])');
    if(!host||finishedSet()||!outgoing?.url||new URL(outgoing.url,location.href).searchParams.has('weakTopic')||window.HazzardMCQ?.openedFromList(outgoing.url))return false;
    const prev=host.querySelector('.mcq-actions [data-mcq=prev]:not(:disabled)');
    const step=host.toResult?.()||prev&&(()=>{if(prev.isConnected)prev.click();});
    if(!step)return false;
    if(url)keepSetEntry(url,step);else step();
    return true;
  }
  function isTransientSheetUrl(href){
    try{
      const u=new URL(href,location.href);
      return u.searchParams.get('panel')==='contents';
    }catch{return false;}
  }
  function go(href,{replace=false,state={},force=false,pushSameUrl=false}={}){
    const url=new URL(href,location.href);
    if(!owns(url)){location.assign(url.href);return;}
    canonical(url);
    if(!activate||askToLeaveExam(url))return tail;
    if(!replace&&isTransientSheetUrl(location.href)&&!isTransientSheetUrl(url.href))replace=true;
    if(url.href===failedURL)force=true;
    if(!force&&!pushSameUrl&&url.href===location.href)return tail;
    let activeState=history.state;
    if(url.href!==location.href||pushSameUrl){
      activeState=recordTransition(url,state,replace,leave?.());
    }else if(state&&Object.keys(state).length){
      activeState=recordTransition(url,{...history.state,...state},true);
    }
    return render(url,activeState,false,force,activeState?.hazzardSnapshot||null);
  }
  // A tab visit may have intervening screens. Keep the actual Revision
  // entry, whose snapshot owns its folds, line and header position.
  function revisionReturn(chapter){
    const saved=history.state?.revisionOrigin;
    const index=saved?trailIndex(saved):trail.cursor-1;
    const entry=trail.entries[index],prior=entry?.snapshot;
    if(index<0||index>=trail.cursor||prior?.view!=='reader'||prior.mode!=='study'||
      prior.cid!==chapter||prior.pane||prior.summaryMode!=='quick')return null;
    if(!saved)HazzardScreenResume.keep({revisionOrigin:{sessionId:trail.sessionId,id:entry.id}});
    return ()=>stepTo(index);
  }
  function canBack(){
    if(document.querySelector('#mcqViewport[data-timed-exam]:not([hidden])'))return false;
    return trail.cursor>0;
  }
  function canForward(){
    if(document.querySelector('#mcqViewport:is([data-timed-paper],[data-timed-exam]):not([hidden])'))return false;
    return trail.cursor<trail.entries.length-1;
  }
  function back(){
    const host=document.querySelector('#mcqViewport:is([data-timed-paper],[data-timed-exam]):not([hidden])');
    if(host){host.querySelector('[data-sim="exit"]')?.click();return;}
    if(trail.cursor<=0)return;
    saveCurrentSnapshot(trail.entries[trail.cursor]?.url,leave?.());
    traversing=true;
    history.back();
  }
  function forward(){
    if(!canForward())return;
    saveCurrentSnapshot(trail.entries[trail.cursor]?.url,leave?.());
    traversing=true;
    history.forward();
  }
  function start(onRoute,onLeave,onCapture,resumeParent,chapters=[]){
    const ids=new Set(chapters.map(c=>String(c.number)));
    for(const id of ids)if(/^H\d+s$/.test(id)&&!ids.has(id.slice(0,-1)))summaryOnly.add(id.slice(0,-1));
    activate=onRoute;leave=onLeave;capture=onCapture;
    ensureInitialEntry();
    // A new browser process can restore a deep screen without its Back trail.
    // Only the plain reopen supplies a parent. Tab roots remain exit points.
    if(resumeParent&&!trail.cursor)ensureParent(resumeParent);
    function restoreEntry(fromCache){
      const url=new URL(location.href);
      if(heldSet){
        const pending=heldSet;heldSet=null;
        if(!fromCache&&history.state?.hazzardTrail?.id===pending.id){pending.action();return;}
      }
      if(fromCache)readTrail();
      const ref=history.state?.hazzardTrail,idx=trailIndex(ref);
      // Forward from a question revisits the next screen, never the previous question.
      if(!fromCache&&((idx<trail.cursor&&stepBackInsideSet(url))||askToLeaveExam(url,true)||passFinishedSet())){traversing=false;return;}
      const outgoing=trail.entries[trail.cursor];
      if(!fromCache&&!traversing&&outgoing&&outgoing.id!==ref?.id)saveCurrentSnapshot(outgoing.url);
      traversing=false;
      let snap=history.state?.hazzardSnapshot||null;
      if(ref&&ref.sessionId===trail.sessionId){
        if(idx>=0){
          trail.cursor=idx;
          snap=trail.entries[idx].snapshot||snap;
        }else if(trail.entries[ref.index]?.url===url.href){
          trail.cursor=ref.index;
          snap=trail.entries[ref.index].snapshot||snap;
        }
      }else{
        const matchIdx=trail.entries.findIndex((e,i)=>i!==trail.cursor&&e.url===url.href);
        if(matchIdx>=0){
          trail.cursor=matchIdx;
          snap=trail.entries[matchIdx].snapshot||snap;
        }
      }
      persistTrail();
      render(url,history.state,true,false,snap);
    }
    addEventListener('pagehide',event=>{
      if(!rendering)saveCurrentSnapshot(location.href);
    });
    addEventListener('popstate',event=>{
      if(window.HazzardViewerPlace?.leave())event.stopImmediatePropagation();
      else restoreEntry(false);
    });
    addEventListener('pageshow',event=>{if(event.persisted)restoreEntry(true);});
    document.addEventListener('click',event=>{
      const link=event.target.closest?.('a[href]');
      if(!link||link.classList.contains('study-abbr')||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||
         link.hasAttribute('download')||link.target&&link.target!=='_self')return;
      const url=new URL(link.href);
      if(!owns(url)||!url.search&&!url.hash)return;
      if(link.hasAttribute('data-set-back')){event.preventDefault();returnTo(url.href);return;}
      const startsAttempt=url.searchParams.has('startPractice')||url.searchParams.get('retry')==='1';
      event.preventDefault();go(url,{state:startsAttempt?{hazzardFreshAttempt:true}:{}});
    });
    const initialSnap=trail.entries[trail.cursor]?.snapshot||history.state?.hazzardSnapshot||null;
    return render(new URL(location.href),history.state,false,false,initialSnap);
  }
  return {go,start,settled:()=>tail,owns,canonical,commitUI,canBack,canForward,revisionReturn,back,forward,stepBackInsideSet,finishedSet,ensureParent,leaveSet,returnTo,startedFrom,saveCurrentSnapshot,trail:()=>({cursor:trail.cursor,length:trail.entries.length,previousURL:trail.entries[trail.cursor-1]?.url})};
})();
// Device-local reading UI; kept out of notebook exports and snapshots.
window.HazzardScreenResume = (() => {
  const key='hazzard-screen-resume-v1',last='hazzard-last-screen-v1';
  const tabKey='hazzard-tab-visits:'+location.pathname;
  let visits={};
  try{visits=JSON.parse(localStorage.getItem(tabKey)??sessionStorage.getItem(tabKey)??'{}')||{};}catch{}
  function rememberTab(name,snapshot,rememberNext){
    const state={...history.state};
    if(snapshot.mcq)state.hazzardPracticeTab=snapshot.mcq;
    delete state.hazzardPreviousURL;delete state.hazzardDepth;delete state.hazzardTabReturn;delete state.hazzardTrail;
    if(snapshot.readingAnchor)state.hazzardReadingAnchor=snapshot.readingAnchor;
    const visit={href:location.pathname+location.search+location.hash,state,snapshot,y:snapshot.windowY,inner:snapshot.surfaceY};
    if(name==='practice'&&HazzardRouter.finishedSet())visit.finishedOn=HazzardReview.day();
    visits[name]=visit;
    if(rememberNext)visits.bonus=visit;
    // An older window leaving Settings must never overwrite another window's Next set.
    try{
      const stored=read(tabKey);
      stored[name]=visit;
      if(rememberNext)stored.bonus=visit;
      localStorage.setItem(tabKey,JSON.stringify(stored));
    }catch{}
  }
  function read(store=key){try{return JSON.parse(localStorage.getItem(store))||{};}catch{return {};}}
  function write(store,name,value,limit){
    const state=read(store);
    if(JSON.stringify(state[name])===JSON.stringify(value))return;
    delete state[name];
    if(value!==null)state[name]=value;
    localStorage.setItem(store,JSON.stringify(Object.fromEntries(Object.entries(state).slice(-limit))));
  }
  const detailKey=detail=>detail.id||detail.dataset.notebookChapter||detail.dataset.cramChapter||detail.dataset.chapter||
    detail.querySelector(':scope > summary')?.textContent.trim().slice(0,48);
  function detailEntries(host){
    const seen=new Map(),entries=[];
    for(const detail of host.querySelectorAll('details')){
      const label=detailKey(detail);
      if(!label)continue;
      const occurrence=(seen.get(label)||0)+1;
      seen.set(label,occurrence);
      entries.push([occurrence===1?label:label+'\u0000'+occurrence,detail,label]);
    }
    return entries;
  }
  // A late row (the pace line, a daily copy, a loaded list) can leave the saved
  // position below today's scroll range. Follow growth only until it fits or the
  // reader moves on. Programmatic scroll events do not count as input.
  const pendingScroll=new WeakMap();
  function restoreScroll(host,wanted){
    if(!host||!Number.isFinite(wanted))return;
    pendingScroll.get(host)?.();
    host.scrollTop=wanted;
    if(wanted<=host.scrollTop+1)return;
    const stop=new AbortController(),url=location.href;
    function cancel(){
      stop.abort();clearTimeout(timer);
      resize.disconnect();changes.disconnect();
      pendingScroll.delete(host);
    }
    function retry(){
      if(stop.signal.aborted)return;
      if(!host.isConnected||location.href!==url){cancel();return;}
      host.scrollTop=wanted;
      if(wanted<=host.scrollTop+1)cancel();
    }
    const timer=setTimeout(cancel,5000),resize=new ResizeObserver(retry),changes=new MutationObserver(retry);
    pendingScroll.set(host,cancel);
    for(const event of ['pointerdown','touchstart','wheel','keydown','pagehide','popstate','hazzard-trail-change'])
      addEventListener(event,cancel,{capture:true,passive:true,signal:stop.signal});
    resize.observe(host);
    for(const child of host.children)resize.observe(child);
    changes.observe(host,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['hidden','open']});
  }
  return {
    // The one writer of a screen's place in its history entry (Back, reload and a tab return read it): keep merges fields
    // into the current entry (url: also replace the address), drop removes fields, push adds an entry over this one.
    keep(fields={},url){history.replaceState({...history.state,...fields},'',url);},
    drop(...names){const state={...history.state};for(const name of names)delete state[name];history.replaceState(state,'');},
    push(fields={},url){history.pushState({...history.state,...fields},'',url);},
    rememberTab,restoreScroll,
    tabVisit(name){
      const visit=visits[name];
      if(name==='practice'&&visit&&!visit.state?.hazzardExamReview){
        if(visit.finishedOn&&visit.finishedOn!==HazzardReview.day())return null;
        if(!visit.finishedOn&&(visit.snapshot?.mcq?.simulationResult||visit.state?.hazzardExamResults))return null;
      }
      return visit;
    },
    lastScreen(){return HazzardStorage.launchValue||localStorage.getItem(last);},
    rememberScreen(record){
      let raw=JSON.stringify(record);
      try{
        const prior=localStorage.getItem(last);
        if(prior!==raw){
          // A renamed route still describes the same place. Keep its saved
          // bytes until the reader moves, filters the list or changes screen.
          const old=read(last);
          if(typeof old?.url==='string'&&old.url!==record.url&&old.url.startsWith('?')&&
            JSON.stringify({...old,url:record.url})===raw&&
            HazzardRouter.canonical(new URL(old.url,location.href)).href===new URL(record.url,location.href).href)raw=prior;
          else localStorage.setItem(last,raw);
        }
      }catch{}
      HazzardStorage.saveLaunch(raw);
    },
    get(name,store){return read(store)[name];},
    changed(event,name){
      if(event.key!==key)return false;
      try{return JSON.stringify(JSON.parse(event.oldValue)?.[name])!==JSON.stringify(JSON.parse(event.newValue)?.[name]);}
      catch{return true;}
    },
    set(name,value){try{write(key,name,value,80);}catch{}},
    update(store,name,limit,update){
      const value=update(read(store)[name]||{});
      write(store,name,value,limit);
      return value;
    },
    captureSurface(host,{scrollOnly=false}={}){
      if(!host)return null;
      const scrollTop=host.scrollTop;
      if(scrollOnly)return {scrollTop};
      return {scrollTop,details:Object.fromEntries(detailEntries(host).map(([id,detail])=>[id,detail.open]))};
    },
    restoreSurface(host,snapshot){
      if(!host||!snapshot)return;
      if(snapshot.details)for(const [id,detail,label] of detailEntries(host)){
        const saved=Object.hasOwn(snapshot.details,id)?id:label;
        if(Object.hasOwn(snapshot.details,saved)&&detail.open!==snapshot.details[saved])detail.open=snapshot.details[saved];
      }
      restoreScroll(host,snapshot.scrollTop);
    }
  };
})();
