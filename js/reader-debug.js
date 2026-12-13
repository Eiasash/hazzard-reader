/* Registered before reader startup so an interrupted load can still be diagnosed. */
(() => {
  'use strict';
  const H=HazzardHealth,sw=navigator.serviceWorker;
  const round=n=>Number.isFinite(n)?Math.round(n):null;
  function observe(kind,callback) {
    if (!window.PerformanceObserver?.supportedEntryTypes?.includes(kind))return false;
    const observer=new PerformanceObserver(list=>list.getEntries().forEach(callback));
    observer.observe({type:kind,buffered:true});return true;
  }
  // Never collect DOM text, values, raw URLs, arguments, answer indices or error messages.
  const events=[], opens=[], stalls=[], restores=[], timing={};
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
    ['[data-option]','answer'],['[data-mcq=next]','next question'],['[data-mcq=prev]','previous question'],
    ['[data-mcq=navigate]','question list'],['[data-mcq]','question control'],['[data-review-link]','today'],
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
  const pending=new WeakMap();
  function expectScroll(el,wanted,place){
    if(!el||!Number.isFinite(wanted))return;
    const row=current,before=input;
    clearTimeout(pending.get(el));
    pending.set(el,setTimeout(()=>{
      if(row!==current||before!==input||!el.isConnected)return;
      const landed=round(el.scrollTop);
      if(Math.abs(landed-wanted)>3)keep(restores,{at:stamp(),...where,place,wanted:round(wanted),landed},12);
    },400));
  }
  for(const kind of ['longtask','long-animation-frame']){
    const stat={count:0,totalMs:0,worstMs:0};
    stat.supported=observe(kind,e=>{
      const ms=round(e.duration),r=during(e.startTime)||where;
      stat.count++;stat.totalMs+=ms;stat.worstMs=Math.max(stat.worstMs,ms);
      const s=e.scripts?.reduce((a,b)=>!a||a.duration<b.duration?b:a,null);
      const entry={at:new Date(performance.timeOrigin+e.startTime).toISOString(),route:r.route,tab:r.tab,kind,ms,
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
  // Preparing an export needs the storage and cache readers only when Settings opens it.
  window.HazzardDebug={
    begin,expectScroll,recent,
    report:()=>({progress,performance:{...timing,...recent(),failedFetches:failed.slice()}}),
    clearSamples(){
      for(const a of [failed,events,opens,stalls,restores])a.length=0;
      for(const stat of Object.values(timing)){stat.count=stat.totalMs=stat.worstMs=0;delete stat.worst}
      current=null;action='clear';
    }
  };
})();
