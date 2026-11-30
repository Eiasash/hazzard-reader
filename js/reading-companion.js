/* One URL describes the visible surface. Browser history supplies Back and Forward. */
window.HazzardRouter=(()=>{
  let activate,leave,tail=Promise.resolve(),generation=0;
  function owns(url){
    const path=s=>s.replace(/\/index\.html$/,'/');
    return url.origin===location.origin&&path(url.pathname)===path(location.pathname);
  }
  function canonical(url){
    const lawCard=url.searchParams.get('lawCard')||'';
    if(url.searchParams.get('chapter')==='laws'&&/^(?:ima-article-|cited-(?!moh-)|valve-|ima-harrison-)/.test(lawCard)){
      url.searchParams.set('chapter','articles');
      if(!lawCard.startsWith('ima-harrison-'))url.searchParams.delete('lawCard');
      if(!url.hash)url.hash='#law-card-'+encodeURIComponent(lawCard);
    }
    if(url.searchParams.get('chapter')==='bank'&&url.hash==='#saved'){
      url.search='?tab=notebook';url.hash='';
    }
    if(url.searchParams.get('review')==='1'&&(!url.searchParams.has('chapter')||url.searchParams.get('chapter')==='bank')){
      if(!url.searchParams.has('chapter')){const prior=new URLSearchParams(url.search);url.search='';url.searchParams.set('chapter','bank');for(const [key,value] of prior)url.searchParams.append(key,value);}
      if(url.searchParams.get('queue')==='today')url.searchParams.delete('queue');
    }
    return url;
  }
  const navChannel=typeof BroadcastChannel==='function'?new BroadcastChannel('hazzard-nav-busy'):null;
  function signalBusy(busy){
    try{navChannel?.postMessage({type:'HAZZARD_USER_NAV_BUSY',busy});}catch{}
    try{navigator.serviceWorker?.controller?.postMessage({type:'HAZZARD_USER_NAV_BUSY',busy});}catch{}
  }
  function render(url,state,back=false,force=false){
    const request=++generation;
    signalBusy(true);
    tail=tail.catch(()=>{}).then(()=>{
      if(request===generation)return activate(url,state,back,()=>request===generation,force);
    }).catch(error=>{
      if(request!==generation)return;
      document.dispatchEvent(new CustomEvent('reader-route-error',{detail:error}));
    }).finally(()=>{if(request===generation)signalBusy(false);});
    return tail;
  }
  function askToLeaveExam(url,back=false){
    const host=document.querySelector('#mcqViewport[data-timed-exam]:not([hidden])');
    const exit=host?.querySelector('[data-sim="exit"]');
    if(!exit||url.href===host.dataset.timedExam)return false;
    if(back)history.pushState({hazzardPreviousURL:url.href},'',host.dataset.timedExam);
    if(exit.getAttribute('aria-expanded')!=='true')exit.click();
    return true;
  }
  function go(href,{replace=false,state={},force=false}={}){
    const url=new URL(href,location.href);
    if(!owns(url)){location.assign(url.href);return;}
    canonical(url);
    if(!activate||askToLeaveExam(url))return tail;
    if(!force&&url.href===location.href)return tail;
    if(url.href!==location.href){
      leave?.();
      history[replace?'replaceState':'pushState']({...state,hazzardPreviousURL:replace?history.state?.hazzardPreviousURL:location.href},'',url);
    }
    return render(url,history.state,false,force);
  }
  function start(onRoute,onLeave){
    activate=onRoute;leave=onLeave;
    addEventListener('popstate',()=>{const url=new URL(location.href);if(!askToLeaveExam(url,true))render(url,history.state,true);});
    document.addEventListener('click',event=>{
      const link=event.target.closest?.('a[href]');
      if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey||
         link.hasAttribute('download')||link.target&&link.target!=='_self')return;
      const url=new URL(link.href);
      if(!owns(url)||!url.search&&!url.hash)return;
      event.preventDefault();go(url);
    });
    return render(new URL(location.href),history.state);
  }
  return {go,start,settled:()=>tail,owns,canonical};
})();
