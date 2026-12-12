/* A sitting is a frozen, ordered attempt. Normal answers change only on submit. */
window.HazzardSimulation = (() => {
  const {KEY,valid,read,merge,basicIds,scoreAccepted,appealNote,sittingSize,sittingOK,scored,basicSittings,appealIds}=HazzardExamAttempts;
  const label=s=>s.replace(/-(Subspec|Basic)$/,'').replace('-', ' ')+' · '+(basicIds(s)?'Basic track':'Subspecialty');
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const elapsed=ms=>{const n=Math.ceil(ms/1000);return Math.floor(n/3600)+':'+String(Math.floor(n/60)%60).padStart(2,'0')+':'+String(n%60).padStart(2,'0');};
  const date=at=>new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false}).format(at).replaceAll('/','.');
  const orderedResults=history=>Object.entries(history).sort((a,b)=>b[1].at-a[1].at);
  // Older history keeps the score alone. A zero score does not prove that
  // the paper was blank unless its original answers are still available.
  const blankSubmission=session=>session&&Object.keys(session.answers).length===0;
  const blankResult=(r,session)=>r.answered===0||r.answered===undefined&&blankSubmission(session);
  const resultLabel=(r,session)=>blankResult(r,session)?'Submitted blank · 0 answered':'Score '+r.correct+' of '+r.total;
  const currentSession=v=>v.session?.status==='submitted'&&!Object.hasOwn(v.history,v.session.id)?null:v.session;
  function write(v){if(!valid(v))throw Error('Past exams could not be saved.');HazzardStorage.setItem(KEY,JSON.stringify(v));dispatchEvent(new Event('hazzard-simulation-change'));return v;}
  let bankPromise,checking=false,backgroundError='';
  function bank(){return bankPromise ||= HazzardStudyHome.catalog().then(rows=>rows.filter(q=>q.kind==='past')).catch(e=>{bankPromise=null;throw e;});}
  const sittingLoads=new Map(),readySittings=new Set();
  function loadSitting(sitting,all){
    if(!sittingLoads.has(sitting)){
      const load=async()=>{
        const ids=basicIds(sitting);
        const wanted=ids?questions({sitting,ids},all):all.filter(q=>q.t===sitting);
        if(window.HazzardHomeSummary){
          const group=sitting.slice(0,sitting.lastIndexOf('-'));
          let response;
          try{response=await fetch('data/mcq/sittings/'+encodeURIComponent(group)+'.json');}catch(error){throw Object.assign(Error('Not saved offline yet. Reconnect and try again.',{cause:error}),{network:true});}
          if(!response.ok)throw Object.assign(Error('Sitting unavailable. Reconnect and try again.'),{network:true});
          let list;try{list=await response.json();}catch(error){throw Error('This sitting could not be read. Reload the reader and try again.',{cause:error});}
          await HazzardLoadScript('js/question-data.js');
          const rows=new Map((await HazzardQuestionData.place(list)).map(q=>[q.id,q]));
          for(const q of wanted){if(!rows.has(q.id))throw Error('Incomplete paper. Your attempt is saved.');Object.assign(q,rows.get(q.id));}
        }else await HazzardQuestionData.hydrate(wanted);
        readySittings.add(sitting);
      };
      sittingLoads.set(sitting,load().catch(e=>{sittingLoads.delete(sitting);throw e;}));
    }
    return sittingLoads.get(sitting);
  }
  function questions(s,all){const byId=new Map(all.map(q=>[q.id,q])),expected=basicIds(s.sitting);const list=s.ids.map(id=>byId.get(HazzardMCQ.currentId(id)));if(expected&&s.ids.length!==expected.length||list.some((q,i)=>!q||q.examNumber!==i+1||(expected?expected[i]!==s.ids[i]||q.kind!=='past':q.t!==s.sitting)))throw Error('This sitting is incomplete. The saved attempt has been kept.');return list;}
  function finish(v){
    const s=v.session;if(s?.status!=='submitting')return v;
    // The journal is durable before either legacy store changes. Timestamp merges
    // make replay safe after a failed write, reload, restore or another tab.
    const blocked=new Set(HazzardStorage.blockedKeys());
    if(blocked.has(HazzardMCQ.KEY)||blocked.has(HazzardMCQ.LOG_KEY)||blocked.has(HazzardReview.KEY))throw Error('Saved answers, weekly log or review history could not be read. Your completed simulation is safe and will finish saving once storage is restored.');
    // Old journals contain 100 or 150 slots, including unchecked placeholders.
    // Only the choices actually made belong in the shared bank and review log.
    const attempted=new Set(Object.keys(s.answers).map(HazzardMCQ.currentId));
    const normal=HazzardMCQ.readStore(false),existing=HazzardMCQ.currentAnswers(normal.answers),answers={};
    for(const [id,a] of Object.entries(s.commit.answers)){
      const canonical=HazzardMCQ.currentId(id),prior=existing[canonical];
      if(attempted.has(canonical)&&a.checked&&!prior?.checked&&prior?.selected==null)answers[id]=a;
    }
    if(Object.keys(answers).length){
      const incoming=HazzardMCQ.migrateValue(HazzardMCQ.KEY,{version:1,answers});
      HazzardStorage.setItem(HazzardMCQ.KEY,JSON.stringify(HazzardMCQ.mergeStore(normal,incoming)));
    }
    for(const action of s.commit.logs||[])if(attempted.has(HazzardMCQ.currentId(action.id)))HazzardMCQ.appendLog(action);
    const reviewItems=Object.fromEntries(Object.entries(s.commit.review.items).filter(([id])=>attempted.has(HazzardMCQ.currentId(id))));
    if(Object.keys(reviewItems).length)HazzardReview.write(HazzardReview.merge(HazzardReview.read(),{...s.commit.review,items:reviewItems}));
    s.status='submitted';s.at=Math.max(Date.now(),s.at+1);v.at=s.at;return write(v);
  }
  async function submit(automatic=false,expectedAttempt=null){
    let v=read(),s=v.session;
    if(expectedAttempt&&s?.id!==expectedAttempt)return v;
    if(!s||s.status!=='running')return finish(v);
    const attempt=s.id,all=await bank();await loadSitting(s.sitting,all);
    v=read();s=v.session;
    if(!s||s.id!==attempt)return v;
    if(s.status!=='running')return finish(v);
    const list=questions(s,all),now=Date.now(),ended=Math.min(now,s.deadline),normal=HazzardMCQ.readStore(),review=HazzardReview.read(),answerUpdates={};
    // Store only changed review records; preserve the user's daily batch/settings.
    const reviewUpdates={...review,items:{}};const logs=[];
    let correct=0,total=0;
    list.forEach((q,i)=>{
      const id=s.ids[i],selected=s.answers[id]??null,at=Math.max(ended,(normal.answers[q.id]?.at||0)+1,(review.items[q.id]?.at||0)+1);
      answerUpdates[id]={selected,checked:selected!==null,at};
      if(selected!==null){const action=HazzardMCQ.logAction(q,'answer',s.id+':'+HazzardMCQ.currentId(id),ended);if(action){action.entry[1]=review.items[q.id]?.unsure?'u':q.accepted.includes(selected)?'c':'w';logs.push(action);}}
      if(!scored(q,s.sitting))return;
      total++;const right=selected!==null&&q.accepted.includes(selected);if(selected!==null&&scoreAccepted(q,s.sitting).includes(selected))correct++;
      const previous=HazzardReview.withGradeTime(review.items[q.id],normal.answers[q.id]);
      if(selected!==null&&(!right||previous))reviewUpdates.items[q.id]=HazzardReview.result(previous,{correct:right,unsure:previous?.unsure||false},at);
    });
    const result={sitting:s.sitting,at:ended,correct,total,answered:Object.keys(s.answers).length,timeMs:Math.max(0,ended-s.startedAt),automatic:automatic||now>=s.deadline};
    s.status='submitting';s.commit={answers:answerUpdates,review:reviewUpdates,logs};s.at=Math.max(now,s.at+1);v.at=s.at;v.history[s.id]=result;
    write(v);return finish(v);
  }
  let checkTimer=0;
  function syncClock(){
    let active=false;
    try{const st=read().session?.status;active=st==='running'||st==='submitting';}catch{}
    if(active&&!checkTimer)checkTimer=setInterval(check,1000);
    else if(!active&&checkTimer){clearInterval(checkTimer);checkTimer=0;}
  }
  async function check(){
    if(checking)return;checking=true;
    try{const s=read().session;if(s?.status==='submitting'||s?.status==='running'&&!s.pausedAt&&Date.now()>=s.deadline)await submit(true);backgroundError='';}
    catch(e){const text=HazzardHealth.plain(e,'The exam could not be submitted yet. It will retry; keep this page open.');if(text!==backgroundError)HazzardHealth.error('simulation submit',e);backgroundError=text;dispatchEvent(new Event('hazzard-simulation-error'));}
    finally{checking=false;syncClock();}
  }
  function startClock(){check();syncClock();addEventListener('hazzard-simulation-change',syncClock);addEventListener('pageshow',()=>{check();syncClock();});document.addEventListener('visibilitychange',()=>{if(!document.hidden){check();syncClock();}});addEventListener('storage',e=>{if(e.key===KEY||e.key===null){check();syncClock();}});}
  function mount({viewport,readerScroll,onShow,onHeader,openImage,resumeView}){
    let displayedCrossouts={},renderedResult=null;
    const lifetime=new AbortController();
    const listen=(el,type,handler,options={})=>el.addEventListener(type,handler,{...options,signal:lifetime.signal});

    const host=document.createElement('section');host.id='mcqViewport';host.hidden=true;host.setAttribute('aria-label','Past exams');viewport.append(host);
    const notes=HazzardMCQ.questionNotes(host,listen);
     let all=[],loaded=false,busy=false,error='',setup=!history.state?.hazzardSimulationSearch,reviewing=!!history.state?.hazzardSimulationSearch,gridOpen=false,gridFilter='all',confirmAttempt=null,exitAttempt=null,selectedSitting=history.state?.hazzardSittingSetup||'',examRefs=null,studyPassages={},harrisonSummaries=new Set(),loadingRefs=false,tocChapters=[];
    function setupDuration(){
      const minutes=HazzardScreenResume.get('past-exam-setup:'+selectedSitting);
      return Number.isInteger(minutes)&&minutes>=1&&minutes<=1440?minutes:240;
    }
    const place=HazzardMCQ.readPracticePlace();let restoringPlace=true;
    let linkedResult=new URLSearchParams(location.search).get('result');
    let resultPlace=history.state?.hazzardExamResults||null;
    function enterReview(position){
      rememberResults();
      HazzardRouter.commitUI(location.href,{...history.state,hazzardExamResults:resultPlace,hazzardExamReview:null},true);
      HazzardRouter.commitUI(location.href,{...history.state,hazzardExamReview:resultPlace.session},false);
      reviewing=true;gridOpen=false;gridFilter='all';
      edit(s=>{s.position=position;},true);
    }
     listen(window,'popstate',()=>{
       const state=history.state,s=currentSession(read());
       if(loaded&&controller.active&&setup&&selectedSitting!==(state?.hazzardSittingSetup||'')){
         selectedSitting=state?.hazzardSittingSetup||'';
         render();
       }
      // Back from a submitted paper's score to an entry from before the exam: the screen that entry held (the paper's
      // start card or the list of papers).
      if(loaded&&controller.active&&!setup&&s?.status==='submitted'&&state?.hazzardExamResults?.session!==s.id){
        setup=true;reviewing=false;gridOpen=false;selectedSitting=state?.hazzardSittingSetup||'';
        render();host.scrollTop=0;return;
      }
      if(!loaded||!controller.active||!s||s.status!=='submitted'||state?.hazzardExamResults?.session!==s.id)return;
      resultPlace=state.hazzardExamResults;
      reviewing=state.hazzardExamReview===s.id;
      gridOpen=false;gridFilter='all';
      render();
      if(reviewing)host.scrollTop=0;else restoreResults();
    });
    function rememberResults(){
      resultPlace={session:read().session?.id,entry:history.state?.hazzardTrail,surface:HazzardScreenResume.captureSurface(host)};
    }
    function restoreResults(){
      if(!resultPlace||resultPlace.session!==read().session?.id)return;
      if(resultPlace.surface){HazzardScreenResume.restoreSurface(host,resultPlace.surface);return;}
      const allChapters=host.querySelector('.sim-all-chapters');
      if(allChapters)allChapters.open=!!resultPlace.showAll;
      for(const group of host.querySelectorAll('.sim-result-chapter'))group.open=resultPlace.chapters.includes(group.dataset.chapter);
      host.scrollTop=resultPlace.scroll;
    }
    function remember(){if(!loaded||!controller.active||viewport.hidden||restoringPlace)return;const session=currentSession(read());if(linkedResult&&session?.id!==linkedResult)return;HazzardMCQ.rememberPractice('simulation',{id:session?.ids[session.position]||null,scroll:host.scrollTop,sessionId:session?.id||null,setup,reviewing,gridOpen});}
    listen(host,'scroll',remember,{passive:true});
    listen(host,'toggle',event=>{
      if(!restoringPlace&&renderedResult&&!reviewing&&event.target.isConnected){
        rememberResults();
        history.replaceState({...history.state,hazzardExamResults:resultPlace,hazzardExamReview:null},'');
      }
    },{capture:true});
    listen(host,'click',e=>{if(e.target.closest('a[href]'))remember();else if(!e.target.closest('[data-cross]'))queueMicrotask(remember);});
    listen(window,'pagehide',()=>{notes.flush();remember();});listen(document,'visibilitychange',()=>{if(document.hidden){notes.flush();remember();}});
    const controller={active:false,tabView(){return renderedResult;},dispose(){notes.flush();this.active=false;lifetime.abort();search.dispose();clearInterval(clock);host.remove();},flushErrorRule:notes.flush,search(){notes.flush();search.open();},get hasUnsaved(){try{return read().session?.status==='submitting';}catch{return true;}},save(){check();},remember,sync(){if(loaded)render();},show(){controller.active=true;host.hidden=false;readerScroll.style.visibility='hidden';readerScroll.inert=true;onShow();if(!loaded)return load();else render();}};
    function ensureRefs(){
      if(examRefs||loadingRefs||!window.HazzardEvidence?.references)return;
      loadingRefs=true;
      const tocReq=window.HazzardHomeSummary&&window.HazzardStudyHome?.reviewContext?HazzardStudyHome.reviewContext().then(ctx=>ctx?.toc?.chapters||[]).catch(()=>[]):fetch('data/mcq/hazzard8e-toc.json').then(r=>r.ok?r.json():{chapters:[]}).then(t=>t.chapters||[]).catch(()=>[]);
      const passagesReq=window.HazzardStudyHome?.reviewContext?HazzardStudyHome.reviewContext().then(ctx=>ctx?.evidence?.studyPassages||{}).catch(()=>({})):Promise.resolve({});
      Promise.all([HazzardEvidence.references(),tocReq,passagesReq,HazzardEvidence.summaryPages()]).then(([data,chapters,passages,harrison])=>{examRefs=data;tocChapters=chapters;studyPassages=passages;harrisonSummaries=harrison;if(loaded&&!lifetime.signal.aborted&&read().session?.status==='submitted'){const y=host.scrollTop;render();host.scrollTop=y;}}).catch(()=>{}).finally(()=>{loadingRefs=false;});
    }
    function nextFlaggedIndex(s){
      if(!s?.flags?.length)return -1;
      const n=s.ids.length;
      for(let offset=1;offset<=n;offset++){const idx=(s.position+offset)%n;if(s.flags.includes(s.ids[idx]))return idx;}
      return -1;
    }
    function scrollGridToCurrent(){
      requestAnimationFrame(()=>{
        const current=host.querySelector('.sim-grid [aria-current="step"], .sim-grid [aria-current="true"]');
        if(!current)return;
        const grid=current.parentElement,tile=current.getBoundingClientRect(),bounds=grid.getBoundingClientRect();
        if(tile.top<bounds.top||tile.bottom>bounds.bottom)grid.scrollTop+=tile.top-bounds.top;
      });
    }
    function closeGrid(){
      const y=host.scrollTop;
      gridOpen=false;
      render();
      host.scrollTop=y;
      host.querySelector('[data-sim="grid"]')?.focus();
    }
    function reviewTargetFor(q){
      const refEntry=examRefs?.questions?.[HazzardMCQ.currentId(q.id)]||examRefs?.questions?.[q.id];
      const resolved=window.HazzardEvidence?.resolveReferenceTarget?.(q,refEntry,tocChapters,null);
      if(resolved?.readHref){
        return {href:resolved.readHref,refLinkHref:resolved.refLinkHref||'',label:resolved.readLabel,page:resolved.readPage,chapter:resolved.readChapter,extraReadLinks:resolved.extraReadLinks||[],refEntry,parsed:resolved.parsed};
      }
      return {href:null,refLinkHref:'',label:'',extraReadLinks:[],refEntry,parsed:resolved?.parsed};
    }
    function linkifyReviewReferences(q){
      const exp=host.querySelector('.mcq-explanation');
      if(!exp)return;
      const target=reviewTargetFor(q);
      if(target.refLinkHref){
        for(const p of exp.querySelectorAll('p')){
          const text=p.textContent.trim();
          if(!/^(?:Reference|\u05d0\u05e1\u05de\u05db\u05ea\u05d0) \u00b7 /u.test(text)||p.querySelector('a[href]'))continue;
          p.classList.add('mcq-ref-bar');
          if(window.HazzardEvidence?.linkifyReferenceParagraph){
            HazzardEvidence.linkifyReferenceParagraph(p,target.refLinkHref);
          }else{
            const a=document.createElement('a');
            a.href=target.refLinkHref;a.className='mcq-ref-link';a.dataset.standaloneLink='1';
            const span=document.createElement('span');span.className='mcq-ref-link-text';span.textContent=text;
            a.append(span);p.replaceChildren(a);
          }
        }
      }
      const sourceEl=host.querySelector('.mcq-source');
      if(sourceEl&&target.href){
        if(!exp.querySelector('.mcq-ref-bar')&&target.refLinkHref&&target.refEntry?.pages?.some(p=>p.page===target.page&&p.available&&!p.citationOnly)){
          HazzardEvidence.linkifyReferenceParagraph(sourceEl,target.refLinkHref);
        }
        const wrap=document.createElement('span');wrap.className='mcq-ref-links';wrap.dataset.readerMetadata='ref-links';wrap.dir=exp.dir;
        const linked=new Set([...sourceEl.querySelectorAll('a[href]'),...exp.querySelectorAll('.mcq-ref-bar a[href]')].map(a=>a.href));
        for(const dest of [target,...(target.extraReadLinks||[])]){
          const url=new URL(dest.href,location.href).href;
          if(linked.has(url))continue;
          linked.add(url);
          const link=document.createElement('a');link.href=dest.href;link.className='mcq-page-link';link.dataset.standaloneLink='1';
          link.textContent=HazzardMCQ.sourceLinkLabel(dest.label,exp.lang==='he');wrap.append(' · ',link);
        }
        if(wrap.childElementCount)sourceEl.append(wrap);
      }
      const qEl=host.querySelector('.mcq-question');
      if(qEl){
        if(window.HazzardLawCards?.questionLinks)HazzardLawCards.questionLinks(qEl,q.id,q,false);
        else window.HazzardLoadScript?.('js/law-cards.js').then(()=>{if(qEl.isConnected)window.HazzardLawCards?.questionLinks?.(qEl,q.id,q,false);}).catch(()=>{});
      }
    }
    async function load(){
      host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page">Loading exam simulation…</div>';
      try{
        await HazzardMCQ.loadAliases();all=await bank();loaded=true;await check();
        const v=read(),session=currentSession(v);
        if(!linkedResult||!Object.hasOwn(v.history,linkedResult))linkedResult=null;
         const resume=place?.screen==='simulation'&&place.sessionId===(session?.id||null);
          if(linkedResult){setup=false;reviewing=false;}
          else if(session?.status==='running'&&!session.pausedAt){setup=false;reviewing=false;gridOpen=false;}
          else if(session?.status==='submitted'&&resumeView?.simulationResult===session.id){setup=false;reviewing=resumeView.reviewing===true;}
          else if(resume&&new URL(location.href).searchParams.has('practiceResume')){setup=!!place.setup;reviewing=!!place.reviewing;gridOpen=!!place.gridOpen;}
        if(resultPlace&&resultPlace.session===session?.id){reviewing=history.state?.hazzardExamReview===resultPlace.session;setup=false;}
        render();search.restore();
        await Promise.all([...host.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));
        requestAnimationFrame(()=>{
          if(lifetime.signal.aborted)return;
          if(renderedResult&&!reviewing&&resultPlace?.session===renderedResult.simulationResult)restoreResults();
          else if(resume&&!linkedResult)host.scrollTop=place.scroll;
          restoringPlace=false;remember();
        });
      }catch(e){error=HazzardHealth.plain(e,'The exam simulation could not be opened. Reload the reader and try again.');host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+esc(error)+'</p><button data-sim="load">Try again</button></div>';}
    }
    const search=HazzardQuestionSearch.mount({host,allowAll:false,
      getItems:async(_all,chapterQuery)=>{const s=currentSession(read());if(!loaded||!s)throw Error('Start or resume a simulation to search its paper.');const byId=new Map(all.map(q=>[q.id,q])),members=chapterQuery?await HazzardPracticeDirectory.chapterIds(chapterQuery):null;return s.ids.map(id=>byId.get(id)).filter(q=>q&&(!members||String(q.chapter)===chapterQuery||members.has(q.id))).map(q=>({id:q.id,kind:'past',t:s.sitting,examNumber:q.examNumber,stem:q.q,text:[label(s.sitting),'Q'+q.examNumber,s.sitting,q.q,...q.o].join(' ')}));},
      openQuestion:(id,leave)=>{const s=currentSession(read()),index=s?.ids.indexOf(id);if(index===undefined||index<0)return;edit(v=>{v.position=index;},true);setup=false;reviewing=s.status==='submitted';gridOpen=false;leave();history.replaceState({...history.state,hazzardSimulationSearch:s.status==='submitted'},'');render();host.scrollTop=0;}
    });
    function sittings(){
      const answered=new Set(),add=id=>answered.add(HazzardMCQ.currentId(id));
      for(const answers of [HazzardMCQ.readStore().answers,HazzardMCQ.readPaper()?.paper?.answers||{}]){
        for(const [id,a] of Object.entries(answers))if(a.checked)add(id);
      }
      const log=HazzardMCQ.rawValue(HazzardMCQ.LOG_KEY,HazzardMCQ.validLog,HazzardMCQ.emptyLog);
      for(const [id,events] of Object.entries(log.items))if(events.some(e=>e[4]==='answer'&&!e[5]))add(id);
      return [...new Set(all.filter(q=>q.kind==='past'&&sittingOK(q.t)).map(q=>q.t))].map(sitting=>{const ids=basicIds(sitting);return {sitting,count:all.filter(q=>(ids?ids.includes(q.id):q.t===sitting)&&answered.has(q.id)).length};}).sort((a,b)=>a.count-b.count||b.sitting.localeCompare(a.sitting));}
    const removeButton=(id,r)=>'<button type="button" class="sim-remove" data-sim="remove-result" data-result-id="'+id+'" aria-label="Remove blank result for '+esc(label(r.sitting))+'">Remove</button>';
    function historyHTML(v, entries=orderedResults(v.history), removable=false){
      if(!entries.length)return '';
      const title='Result history ('+entries.length+')';
      const open=renderedResult&&!reviewing&&resultPlace?.session===renderedResult.simulationResult&&
        resultPlace.surface?.details?.[title]===true;
      return '<details class="sim-history"'+(open?' open':'')+'><summary>'+title+'</summary><ul>'+
        entries.map(([id,r])=>'<li><strong>'+esc(label(r.sitting))+'</strong><br>'+esc(date(r.at))+' · '+
          resultLabel(r,v.session?.id===id?v.session:null)+' · '+elapsed(r.timeMs)+
          (removable?removeButton(id,r):'')+'</li>').join('')+'</ul></details>';
    }
    function setupHTML(v){
      if(selectedSitting){
        return '<form class="exam-start-card" data-sim-start><h2>'+esc(label(selectedSitting))+'</h2>'+
          '<p>'+sittingSize(selectedSitting)+' questions</p><p class="meta">The clock keeps running if you leave the app, as in the real exam.</p><label>Time limit (minutes) <input name="duration" type="number" min="1" max="1440" required value="'+setupDuration()+'"></label>'+
           '<div class="practice-result-actions"><button class="primary" type="submit" name="sitting" value="'+selectedSitting+'">Start exam</button></div></form>';
      }
      const session=currentSession(v),latest=new Map(),olderBlanks=[];
      for(const [id,record] of orderedResults(v.history)){
        const attempt=session?.id===id?session:null;
        const blank=blankResult(record,attempt);
        if(!latest.has(record.sitting))latest.set(record.sitting,{...record,id,blank,status:resultLabel(record,attempt)});
        else if(blank)olderBlanks.push([id,record]);
      }
      const rows=sittings().sort((a,b)=>b.sitting.localeCompare(a.sitting)).map(({sitting})=>{
        const active=session?.sitting===sitting,score=latest.get(sitting);
        const state=active&&session.status!=='submitted'?'In progress':score?.status;
        const name=esc(label(sitting));
        const button=active?'type="button" data-sim="resume"':score?'type="button" data-past-score="'+sitting+'"':'type="button" data-exam-sitting="'+sitting+'"';
        const row='<button class="sitting-row" '+button+' '+(!active&&!score&&session&&session.status!=='submitted'?'disabled':'')+'>'+HazzardIcon('calendar')+'<strong>'+name+'</strong>'+(state?'<small>'+state+'</small>':'')+'</button>';
        return (score?.blank?'<div class="sim-blank-row">'+row+removeButton(score.id,score)+'</div>':row)+
          (score&&!active?'<div data-score-for="'+sitting+'" hidden><p>'+esc(date(score.at))+'</p><button type="button" data-exam-sitting="'+sitting+'" '+(session&&session.status!=='submitted'?'disabled':'')+'>Sit again</button></div>':'');
      }).join('');
      return '<section aria-label="Exam sittings">'+rows+'</section>'+historyHTML(v,olderBlanks,true);
    }
    function appealHTML(s){const byId=new Map(all.map(q=>[q.id,q]));return appealIds(s.sitting).map(id=>{const q=byId.get(id),note=appealNote(q,s.sitting);return note?'<p>Q'+q.examNumber+' · '+esc(note)+'</p>':'';}).join('');}
    function practiceIds(s){const list=questions(s,all);return s.ids.filter((id,i)=>s.flags.includes(id)||(scored(list[i],s.sitting)&&!scoreAccepted(list[i],s.sitting).includes(s.answers[id])));}
    function summaryURL(q,target){
      const chapter=String(q.chapter||target.chapter||'');
      if(/^\d+$/.test(chapter))return HazzardEvidence.summaryTarget(q,{chapters:[chapter,...(target.parsed?.ranges||[]).map(r=>r.chapter).filter(Boolean)],readPage:target.page||0,
        pages:[...new Set([...(target.page?[target.page]:[]),...(target.parsed?.pageSet||[])])],passages:studyPassages,harrison:harrisonSummaries});
      if(/^ima-harrison-/.test(chapter))return '?chapter=articles&examBack=1&lawCard='+encodeURIComponent(chapter)+'#law-card-'+encodeURIComponent(chapter);
      if(target.href&&/[?&]chapter=(laws?|articles)\b/.test(target.href))return target.href;
      if(chapter==='law')return '?chapter=laws&examBack=1';
      if(chapter==='articles'||q.suppliedArticle)return '?chapter=articles&examBack=1';
      return '';
    }
    function chapterResults(s){
       const groups=new Map(),titles=Object.fromEntries(tocChapters.map(c=>[c.chapter,c.title])),blank=blankSubmission(s);
      for(const [i,q] of questions(s,all).entries()){
        const counts=scored(q,s.sitting);
        const target=reviewTargetFor(q),key=String(q.chapter||target.chapter||'other');
        if(!groups.has(key))groups.set(key,{key,title:HazzardMCQ.chapterLabel(q,titles)||'Other questions',correct:0,skipped:0,unanswered:0,total:0,rows:[]});
        const group=groups.get(key),answer=s.answers[s.ids[i]],right=counts&&scoreAccepted(q,s.sitting).includes(answer),skipped=answer===undefined;
        if(skipped)group.unanswered++;
        if(counts){group.total++;if(right)group.correct++;else if(skipped)group.skipped++;}
        group.rows.push({q,i,outcome:!counts?'Unscored':skipped?'Unanswered':right?'Correct':'Missed',href:summaryURL(q,target)});
      }
      const wrong=g=>g.total-g.correct-g.skipped;
      const scoreRate=g=>g.total?g.correct/g.total:Infinity;
      // Lowest score first, then most missed, then most unanswered (every unanswered row the group lists, scored or not), then title.
      const rows=[...groups.values()].sort((a,b)=>scoreRate(a)-scoreRate(b)||wrong(b)-wrong(a)||b.unanswered-a.unanswered||a.title.localeCompare(b.title));
      const render=g=>{
        const entries=g.rows.map(({q,i,outcome,href})=>'<li data-result-id="'+q.id+'"><button type="button" data-result-slot="'+i+'">'+(outcome==='Correct'?'✓':outcome==='Missed'?'✕':'○')+' Q'+(i+1)+' · '+outcome+'</button>'+(href&&(outcome==='Missed'||outcome==='Unanswered')?'<a href="'+esc(href)+'">Read summary</a>':'')+'</li>').join('');
        const quick=/^\d+$/.test(g.key)||g.key==='law'?'?chapter='+g.key+'s&amp;focus=revision':g.key==='articles'?'?chapter=articles':'';
         return '<details class="sim-result-chapter" data-chapter="'+esc(g.key)+'" data-correct="'+g.correct+'" data-total="'+g.total+'" data-missed="'+wrong(g)+'" data-skipped="'+g.skipped+'"><summary><span>'+esc(g.title)+'</span><span>'+(blank?g.unanswered+' unanswered':g.total?g.correct+' / '+g.total:'Not scored')+'</span>'+(!blank&&g.total?'<progress max="'+g.total+'" value="'+g.correct+'" aria-label="Correct answers"></progress>':'')+'</summary>'+(quick?'<a href="'+quick+'">Quick revision</a>':'')+'<ul>'+entries+'</ul></details>';
      };
      const first=rows.filter(group=>group.total).slice(0,5),rest=rows.slice(first.length);
       return '<section class="sim-result-breakdown"><h2>'+(blank?'Questions by chapter':'Score by chapter')+'</h2>'+first.map(render).join('')+
        (rest.length?'<details class="sim-all-chapters"><summary>Show all ('+rows.length+')</summary>'+rest.map(render).join('')+'</details>':'')+'</section>';
    }
    function scoreHeading(r,session){
      const status=resultLabel(r,session);
      return '<h1 class="practice-sr-title">Past exam result</h1><h2>'+esc(label(r.sitting))+'</h2><p class="mcq-score-value">'+status+'</p>'+
        (blankSubmission(session)?'':'<p>'+Math.round(r.correct/r.total*100)+'% of scored questions correct</p>');
    }
    function resultHTML(v){
      ensureRefs();
      const r=v.history[v.session.id],practice=practiceIds(v.session),unscored=v.session.ids.length-r.total;
      const allAccepted=unscored&&questions(v.session,all).filter(q=>!scored(q,r.sitting)).every(q=>q.o.every((_,i)=>scoreAccepted(q,r.sitting).includes(i)));
      return '<section class="practice-result">'+scoreHeading(r,v.session)+(unscored?'<p>'+unscored+' '+(unscored===1?'question':'questions')+' not scored'+(allAccepted?' (all answers accepted after appeal)':'')+'.</p>':'')+'<p class="meta">Time used: '+elapsed(r.timeMs)+(r.automatic?' · Time expired; automatically submitted':'')+'</p>'+
        (appealHTML(v.session)?'<p class="meta">The exam score follows the Basic-track appeal key. Review scheduling follows the question bank key.</p>':'')+
        '<div class="practice-result-actions"><button class="primary" data-sim="review">'+(blankSubmission(v.session)?'Review questions':'Review answers')+' ('+v.session.ids.length+')</button><button data-sim="practice-missed" '+(!practice.length?'disabled':'')+'>Practice missed, unanswered or flagged ('+practice.length+')</button><button data-sim="setup">Choose another exam</button></div></section>'+chapterResults(v.session)+appealHTML(v.session)+historyHTML(v);
    }
    let listBehind=null;
    function render(){
      notes.flush();
      const previousResult=renderedResult;
      renderedResult=null;
      host.classList.remove('question-run');
      if(lifetime.signal.aborted)return;
      if(!loaded)return;
      window.HazzardAnswerHighlights?.attach(null);
      try{
        const v=read(),archived=linkedResult&&linkedResult!==v.session?.id?v.history[linkedResult]:null;
        const s=archived?null:currentSession(v);let html='';
        if(s?.status!=='running'||s.id!==confirmAttempt)confirmAttempt=null;
        if(s?.status==='running'&&!setup)listBehind=s.id;
        // A paper this screen showed running is now scored (Finish exam or the deadline), or a scored paper's row was
        // tapped in the list (the last paper sat opens its result in place): Back from its score goes to the list of
        // papers on every path. A paper started from its start card already has the list entry behind it; one resumed
        // from the list, reopened after a kill, opened from elsewhere or opened from its list row gets it now.
        if(s?.status==='submitted'&&listBehind===s.id){
          listBehind=null;
          if(history.state?.hazzardExamEntry!==s.id){
            HazzardRouter.commitUI(location.href,{...history.state,hazzardSittingSetup:null,hazzardExamResults:null,hazzardExamReview:null},true);
            HazzardRouter.commitUI(location.href,{...history.state,hazzardExamEntry:s.id},false);
          }
        }
        if(s?.status==='submitted'&&!setup)renderedResult={simulationResult:s.id,reviewing};
        let resultSurface=null;
        if(renderedResult&&!reviewing){
          if(previousResult?.simulationResult===s.id&&!previousResult.reviewing&&host.querySelector('.practice-result')){
            resultSurface=HazzardScreenResume.captureSurface(host);
          }else if(restoringPlace){
            resultSurface=resultPlace?.session===s.id?resultPlace.surface:
              resumeView?.simulationResult===s.id?resumeView:null;
          }
        }
        const wasTimed=host.hasAttribute('data-timed-exam');
        if(s?.status==='running'&&s.pausedAt&&!setup){
          const elapsed=Math.max(0,Date.now()-s.pausedAt);
          s.startedAt+=elapsed;s.deadline+=elapsed;delete s.pausedAt;s.at=v.at=Math.max(Date.now(),v.at+1);write(v);
        }
        displayedCrossouts=s?.crossed||{};
        if(s?.status==='running'&&!setup)host.dataset.timedExam=location.href;
        else delete host.dataset.timedExam;
        const isTimed=host.hasAttribute('data-timed-exam');
        if(controller.active)onHeader?.(archived||s?.status==='submitted'&&!setup&&!reviewing?'Exam result':s&&!setup?label(s.sitting):'Past exams',!!s&&!setup&&(s.status!=='submitted'||reviewing));
        if(s&&!setup&&!readySittings.has(s.sitting)){
          host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page" role="status"><h1 class="practice-sr-title">Past exams</h1>'+(error||backgroundError?'<p role="alert">'+esc(error||backgroundError)+'</p>':'')+'Opening sitting…</div>';
          loadSitting(s.sitting,all).then(render).catch(e=>{if(!lifetime.signal.aborted)host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+esc(HazzardHealth.plain(e,'This sitting could not be opened. Reload the reader and try again.'))+'</p><button data-sim="load">Try again</button></div>';});
          return;
        }
        if(archived)html='<section class="practice-result">'+scoreHeading(archived)+'<p class="meta">'+esc(date(archived.at))+'</p></section>';
        else if(!s||setup)html=setupHTML(v);
        else if(s.status==='submitting')html='<h1>Saving submission…</h1><p>Your submitted answers are locked. Retrying the answer and review saves.</p><button data-sim="retry">Retry save</button>';
        else if(s.status==='submitted'&&!reviewing)html=resultHTML(v);
        else{
          if(s.status==='submitted'&&reviewing)ensureRefs();
          const list=questions(s,all),q=list[s.position],id=s.ids[s.position],choice=s.answers[id],done=s.status==='submitted',feedback=done,isScored=scored(q,s.sitting),accepted=scoreAccepted(q,s.sitting),note=appealNote(q,s.sitting),count=Object.keys(s.answers).length;
          const flaggedSet=new Set(s.flags),flaggedCount=s.ids.filter(qid=>flaggedSet.has(qid)).length,unansweredCount=s.ids.filter(qid=>s.answers[qid]===undefined).length;
          const slots=s.ids.map((qid,i)=>{
            const answer=s.answers[qid],marked=flaggedSet.has(qid);
            const status=done&&!scored(list[i],s.sitting)?'unscored':answer===undefined?'unanswered':!done?'answered':scoreAccepted(list[i],s.sitting).includes(answer)?'correct':'wrong';
            return {i,status,marked,answered:answer!==undefined};
          });
          const wrongCount=done?slots.filter(slot=>slot.status==='wrong').length:0;
          const filters=[['all','All',s.ids.length],['flagged','Flagged',flaggedCount],['unanswered','Unanswered',unansweredCount]];
          if(done)filters.push(['wrong','Wrong',wrongCount]);
          const visibleSlots=slots.filter(slot=>gridFilter==='flagged'?slot.marked:gridFilter==='unanswered'?!slot.answered:gridFilter==='wrong'?slot.status==='wrong':true);
          const slotHTML=({i,status,marked})=>'<button type="button" data-slot="'+i+'" aria-current="'+(i===s.position?'step':'false')+'" aria-label="Question '+(i+1)+', '+(status==='unscored'?'not scored':status)+(marked?', flagged for review':'')+'" class="sim-'+status+'">'+(i+1)+(marked?HazzardIcon('flag'):'')+'</button>';
          const legend=(done?[['correct','Correct'],['wrong','Wrong'],['unanswered','Unanswered'],['unscored','Not scored']]:[['answered','Answered'],['unanswered','Unanswered']])
            .map(([state,text])=>'<span><i class="sim-'+state+'" aria-hidden="true"></i>'+text+'</span>').join('')+'<span>'+HazzardIcon('flag')+'Flagged</span>';
          const nextWrong=wrongCount?'<button type="button" data-sim="next-wrong">Next wrong</button>':'';
          html='<h1 class="practice-sr-title">'+(done?'Exam answers':'Past exams')+'</h1><div class="sim-exam-header"><div class="sim-bar"><span>Question '+(s.position+1)+' of '+s.ids.length+' · '+count+' answered</span>'+
            (done?'':'<span class="exam-countdown">Time left <strong data-sim-clock role="timer" aria-label="Time remaining"></strong></span>')+'</div><div class="sim-tools">'+
             (done?'<button type="button" data-sim="result">Back to results</button>':'')+(flaggedCount?'<button type="button" data-sim="next-flagged">Next flagged</button>':'')+nextWrong+'<button type="button" class="question-counter" data-sim="grid" aria-expanded="'+gridOpen+'"'+(gridOpen?' aria-controls="sim-question-list"':'')+'>'+HazzardIcon('list')+'List</button>'+
             (done?'':'<button type="button" data-sim="submit">Finish exam</button><button type="button" data-sim="flag" aria-label="'+(flaggedSet.has(id)?'Unmark question':'Mark question')+'" aria-pressed="'+flaggedSet.has(id)+'">⚑</button><button type="button" data-sim="exit" aria-expanded="'+(exitAttempt===s.id)+'" hidden>Exit exam</button>')+'</div></div><p data-sim-warning role="alert" hidden></p>'+
            (gridOpen?'<section id="sim-question-list" class="sim-navigator" aria-labelledby="sim-nav-heading"><div class="sim-nav-header"><h2 id="sim-nav-heading" class="sim-nav-heading">Questions</h2><button type="button" data-sim="grid-close">Close</button></div><div class="sim-nav-filters choice-chips" role="group" aria-label="Filter questions">'+filters.map(([key,name,n])=>'<button type="button" data-sim-grid-filter="'+key+'" aria-pressed="'+(gridFilter===key)+'">'+name+' ('+n+')</button>').join('')+'</div><p class="sim-nav-legend">'+legend+'</p>'+(visibleSlots.length?'<div class="sim-grid">'+visibleSlots.map(slotHTML).join('')+'</div>':'<p class="meta">No questions match this filter.</p>')+'</section>':'')+
            '<div class="mcq-question" data-bank-id="'+q.id+'">'+(feedback?'<p class="meta">'+(isScored?'Scored question':'Not scored')+(q.label?' · '+esc(HazzardMCQ.sourceTitle(q.label)):'')+'</p>':'')+
            '<div class="mcq-stem mcq-mixed" dir="'+HazzardMCQ.questionScript(q).dir+'" lang="'+HazzardMCQ.questionScript(q).lang+'">'+HazzardMCQ.stemHTML(q)+'</div>'+(q.images||[]).map((url,i)=>HazzardMCQ.questionImageHTML(url,i)).join('')+
            '<div class="mcq-options" dir="'+HazzardMCQ.questionScript(q).dir+'" lang="'+HazzardMCQ.questionScript(q).lang+'" role="group" aria-label="Answer options">'+q.o.map((option,i)=>{const crossed=!!displayedCrossouts[q.id]?.[i],letter=HazzardMCQ.questionScript(q).letters[i];return '<div class="mcq-option-row'+(crossed?' is-crossed':'')+'">'+'<button type="button" data-choice="'+i+'" class="mcq-option '+(choice===i?'selected ':'')+(feedback&&accepted.includes(i)?'correct ':feedback&&choice===i?'wrong':'')+'" aria-pressed="'+(choice===i)+'" aria-describedby="sim-option-note-'+q.id+'-'+i+'" '+(done?'disabled':'')+'><span class="mcq-letter" aria-hidden="true">'+HazzardMCQ.questionScript(q).letters[i]+'</span><span class="mcq-option-note" id="sim-option-note-'+q.id+'-'+i+'" hidden>Option '+letter+(crossed?', crossed out':'')+(feedback&&accepted.includes(i)?(choice===i?', your choice, the answer':', the answer'):feedback&&choice===i?', your choice, wrong':'')+'</span><span class="mcq-mixed" dir="auto" lang="'+HazzardMCQ.questionScript({q:option}).lang+'">'+HazzardMCQ.rich(option)+'</span></button>'+'<button type="button" class="mcq-cross" title="Cross out or restore this option" data-cross="'+i+'" aria-pressed="'+crossed+'" aria-label="'+(crossed?'Restore option ':'Cross out option ')+letter+'" '+(done?'hidden':'')+'><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8"/><path d="M6.4 17.6 17.6 6.4"/></svg></button></div>';}).join('')+'</div>'+
            (done?'<div class="mcq-confidence">'+HazzardMCQ.revisionButtons(q)+'</div>'+HazzardMCQ.revisionStatus():'')+(feedback?'<p class="mcq-result">'+(!isScored?'Not scored':choice===undefined?'Unanswered':'You chose '+HazzardMCQ.questionScript(q).letters[choice])+' · Correct answer: '+accepted.map(i=>HazzardMCQ.questionScript(q).letters[i]).join(', ')+'</p>'+(note?'<p class="mcq-source-note" role="note">'+esc(note)+'</p>':'')+'<section class="mcq-explanation" dir="auto" lang="'+HazzardMCQ.questionScript({q:q.explanation}).lang+'"><div class="mcq-mixed" dir="auto">'+HazzardMCQ.explanationHTML(q,q.o.map((_,i)=>i))+'</div>'+HazzardMCQ.explanationReviewHTML(q)+'</section><p class="mcq-source" dir="auto">'+esc(HazzardMCQ.sourceTitle(q.ref||''))+'</p>':'')+(done?notes.html(q):'')+
             '<div class="sim-actions"><button type="button" data-sim="prev" '+(s.position===0?'disabled':'')+'>Prev</button><button type="button" data-sim="next" '+(s.position===s.ids.length-1?'disabled':'')+'>Next</button></div>'+
            (exitAttempt===s.id&&!done?'<section class="sim-confirm sim-leave-confirm" aria-label="Exit simulation"><h2>Leave this exam?</h2><p>Save your answers, flags and remaining time.</p><div class="sim-leave-actions"><button type="button" class="primary" data-sim="cancel">Continue exam</button><button type="button" data-sim="keep-exit">Pause and leave</button><button type="button" data-sim="discard-exit">Discard this attempt</button></div></section>':'')+
            (confirmAttempt?'<dialog class="sim-confirm sim-submit-sheet" aria-labelledby="sim-submit-title"><h2 id="sim-submit-title">Finish exam?</h2><p>'+unansweredCount+' of '+s.ids.length+' questions unanswered.'+(flaggedCount?' '+flaggedCount+' flagged.':'')+'</p><div class="sim-leave-actions"><button type="button" class="primary" data-sim="confirm">Finish exam</button>'+(!count?'<button type="button" data-sim="leave-blank">Leave without a result</button>':'')+'<button type="button" data-sim="cancel" autofocus>Continue exam</button></div></dialog>':'')+'</div>';
        }
        host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page sim-page">'+(error||backgroundError?'<p role="alert">'+esc(error||backgroundError)+'</p>':'')+html+'</div>';
        if(resultSurface)HazzardScreenResume.restoreSurface(host,resultSurface);
        if(wasTimed!==isTimed)requestAnimationFrame(()=>dispatchEvent(new Event('resize')));
        for(const img of host.querySelectorAll('img'))img.onerror=()=>{img.replaceWith(Object.assign(document.createElement('p'),{textContent:'Question image unavailable. Reconnect to download it.'}));};
        if(s?.status==='submitted'&&host.querySelector('.mcq-explanation')){const q=questions(s,all)[s.position];linkifyReviewReferences(q);HazzardMCQ.answerOverview(host.querySelector('.mcq-explanation'),q,q.o.map((_,i)=>i),scoreAccepted(q,s.sitting));HazzardMCQ.summaryPassage(host.querySelector('.mcq-explanation'),summaryURL(q,reviewTargetFor(q)));window.HazzardAnswerHighlights?.attach(host.querySelector('.mcq-explanation'),q,q.o.map((_,i)=>i));}
        if(host.querySelector('.mcq-question'))window.HazzardTables?.question(host,questions(s,all)[s.position]);
        HazzardMCQ.mountQuestionControls(host);
        const confirm=host.querySelector('.sim-submit-sheet');
        if(confirm){
          confirm.addEventListener('cancel',event=>{event.preventDefault();confirm.querySelector('[data-sim=cancel]').click();});
          confirm.showModal();
        }
        tick();requestAnimationFrame(remember);
      }catch(e){HazzardHealth.error('simulation render',e);host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+esc(HazzardHealth.plain(e,'The exam simulation could not be shown. Reload the reader and try again.'))+'</p></div>';}
    }
    function tick(){
      if(!controller.active)return;
      try{const s=read().session;if(s?.status!=='running')return;const left=Math.max(0,s.deadline-Date.now()),clock=host.querySelector('[data-sim-clock]'),warning=host.querySelector('[data-sim-warning]');if(clock)clock.textContent=elapsed(left);if(warning){warning.hidden=left>300000;warning.textContent=left?'5 minutes or less remaining. The exam will submit automatically.':'Time expired. Submitting…';}}catch{}
    }
    // Re-read before each edit so a stale tab cannot unlock a submitted attempt.
    function edit(change,allowSubmitted=false){const v=read(),s=currentSession(v);if(!s)return;if(s.status==='running'&&Date.now()>=s.deadline){check();return;}if(s.status!=='running'&&!(allowSubmitted&&s.status==='submitted'))return;change(s);s.at=Math.max(Date.now(),s.at+1);v.at=s.at;write(v);}
    listen(window,'hazzard-bad-change',()=>{if(loaded)render();});
    listen(window,'hazzard-saved-change',()=>{if(loaded){const y=host.scrollTop;render();host.scrollTop=y;}});
    listen(host,'change',e=>{
      if(e.target.name==='duration'&&e.target.validity.valid)
        HazzardScreenResume.set('past-exam-setup:'+selectedSitting,e.target.valueAsNumber);
    });
    listen(host,'submit',async e=>{
       if(!e.target.matches('[data-sim-start]'))return;e.preventDefault();if(busy)return;busy=true;
       exitAttempt=confirmAttempt=null;delete host.dataset.exitTo;
       try{const data=new FormData(e.target),minutes=Number(data.get('duration')),sitting=e.submitter?.value||data.get('sitting');if(!Number.isInteger(minutes)||minutes<1||minutes>1440)throw Error('Choose 1–1440 whole minutes.');await loadSitting(sitting,all);const ids=basicIds(sitting),list=ids?questions({sitting,ids},all):all.filter(q=>q.kind==='past'&&q.t===sitting).sort((a,b)=>a.examNumber-b.examNumber);if(list.length!==sittingSize(sitting)||list.some((q,i)=>q.examNumber!==i+1))throw Error('This sitting does not have all '+sittingSize(sitting)+' official slots.');const v=read();if(v.session&&v.session.status!=='submitted')throw Error('Resume and submit your current simulation first.');
         // v594 and earlier kept the only answered count in the active attempt.
         if(v.session&&Object.hasOwn(v.history,v.session.id))v.history[v.session.id].answered??=Object.keys(v.session.answers).length;
          const now=Date.now();v.session={id:crypto.randomUUID(),sitting,status:'running',startedAt:now,deadline:now+minutes*60000,ids:list.map(q=>q.id),answers:{},flags:[],position:0,at:now,commit:null};v.at=now;write(v);
          history.replaceState({...history.state,hazzardSittingSetup:null,hazzardExamEntry:v.session.id},'');selectedSitting='';
          setup=reviewing=gridOpen=false;gridFilter='all';resultPlace=null;error='';host.scrollTop=0;}catch(e){error=HazzardHealth.plain(e,'The exam could not start. Try again.');}finally{busy=false;render();}
    });
    listen(host,'click',async e=>{
      const b=e.target.closest('button');if(!b||b.disabled||busy)return;const action=b.dataset.sim,y=host.scrollTop;
       if(b.dataset.examSitting){
         selectedSitting=b.dataset.examSitting;error='';
         HazzardRouter.commitUI(location.href,{...history.state,hazzardSittingSetup:selectedSitting},false);
         render();host.scrollTop=0;host.querySelector('.exam-start-card [type=submit]')?.focus({preventScroll:true});return;
       }
      if(b.dataset.pastScore){const result=host.querySelector('[data-score-for="'+b.dataset.pastScore+'"]');result.hidden=!result.hidden;return;}
      if(b.dataset.simTrack){const sitting=sittings().find(s=>s.sitting.endsWith('-'+b.dataset.simTrack));if(sitting){selectedSitting=sitting.sitting;render();}return;}
      if(b.dataset.cross!==undefined){
        const row=b.closest('.mcq-option-row'),question=b.closest('.mcq-question');if(!row||!question||b.hidden||row.querySelector('[data-choice]')?.disabled)return;
        HazzardMCQ.crossHint(host);
        try{
          const value=read(),attempt=value.session,id=question.dataset.bankId,index=Number(b.dataset.cross);
          if(attempt?.status!=='running'||attempt.ids[attempt.position]!==id)return;
          attempt.crossed||={};
          const options=attempt.crossed[id]||={};
          const crossed=options[index]=!options[index];
          attempt.at=value.at=Math.max(Date.now(),value.at+1);write(value);
          row.classList.toggle('is-crossed',crossed);b.setAttribute('aria-pressed',String(crossed));
          const letter=row.querySelector('.mcq-letter').textContent;
          row.querySelector('.mcq-option-note').textContent='Option '+letter+(crossed?', crossed out':'');
          b.setAttribute('aria-label',(crossed?'Restore option ':'Cross out option ')+letter);
        }catch(e){error=HazzardHealth.plain(e,'Crossed-out option could not be saved.');render();}
        return;
      }
       if(b.dataset.simGridFilter){gridFilter=b.dataset.simGridFilter;render();host.scrollTop=y;host.querySelector('[data-sim-grid-filter="'+gridFilter+'"]')?.focus({preventScroll:true});scrollGridToCurrent();return;}
      if(b.hasAttribute('data-result-slot')){
        enterReview(Number(b.dataset.resultSlot));render();host.scrollTop=0;return;
      }
      if(!action&&b.dataset.choice===undefined&&b.dataset.slot===undefined&&b.dataset.image===undefined)return;
      try{
        error='';if(['result','review','setup','resume'].includes(action))history.replaceState({...history.state,hazzardSimulationSearch:false},'');if(action==='load'){await load();return;}
        if(b.dataset.image!==undefined){openImage(b.querySelector('img'));return;}
        if(action==='confirm'||action==='retry'){
          if(action==='confirm'&&!confirmAttempt)return;
          busy=true;await submit(false,confirmAttempt);confirmAttempt=null;reviewing=gridOpen=false;gridFilter='all';
        }
        else if(action==='leave-blank'){
          const value=read(),attempt=value.session;
          if(attempt?.status==='running'&&attempt.id===confirmAttempt&&blankSubmission(attempt)){
            busy=true;
            value.at=Math.max(Date.now(),value.at+1,attempt.at+1);
            value.session=null;
            write(value);setup=true;selectedSitting='';reviewing=gridOpen=false;
          }
          confirmAttempt=null;
        }
        else if(action==='remove-result'){
          const id=b.dataset.resultId;
          const isBlank=value=>Object.hasOwn(value.history,id)&&blankResult(value.history[id],value.session?.id===id?value.session:null)&&
            !(value.session?.id===id&&value.session.status!=='submitted');
          const value=read();
          if(!isBlank(value)||!window.confirm('Remove this blank exam result from history?'))return;
          const latest=read();
          if(!isBlank(latest))return;
          const historyOpen=host.querySelector('.sim-history')?.open;
          delete latest.history[id];
          busy=true;write(latest);render();
          if(historyOpen&&host.querySelector('.sim-history'))host.querySelector('.sim-history').open=true;
          host.scrollTop=y;return;
        }
        else if(action==='setup'){if(linkedResult){HazzardRouter.go('?chapter=mock&simulation=1');return;}setup=true;selectedSitting='';}
        else if(action==='resume'){setup=false;reviewing=false;const s=read().session;if(s?.status==='submitted')listBehind=s.id;await check();}
        else if(action==='practice-missed'){const ids=practiceIds(read().session);if(ids.length)HazzardRouter.go(HazzardMCQ.sessionURL(ids)+'&retry=1&from=past-exam');return;}
        else if(action==='review'){enterReview(0);}
        else if(action==='result'){
          const current=history.state?.hazzardTrail,origin=resultPlace?.entry;
          if(history.state?.hazzardExamReview===read().session?.id&&origin&&current?.sessionId===origin.sessionId&&current.index>origin.index){
            history.go(origin.index-current.index);return;
          }
          HazzardRouter.commitUI(location.href,{...history.state,hazzardExamReview:null},true);
          reviewing=false;
        }
        else if(action==='next-wrong'){
          const s=read().session,list=questions(s,all);
          for(let step=1;step<=list.length;step++){
            const i=(s.position+step)%list.length,answer=s.answers[s.ids[i]];
            if(answer!==undefined&&scored(list[i],s.sitting)&&!scoreAccepted(list[i],s.sitting).includes(answer)){
              edit(v=>{v.position=i;},true);gridOpen=false;break;
            }
          }
        }
         else if(action==='grid-close'||(action==='grid'&&gridOpen)){closeGrid();return;}
         else if(action==='grid')gridOpen=true;
        else if(action==='next-flagged'){const idx=nextFlaggedIndex(read().session);if(idx>=0){edit(s=>{s.position=idx;},true);gridOpen=false;}}
        else if(action==='submit'){confirmAttempt=read().session?.id;exitAttempt=null;}
        else if(action==='exit'){const id=read().session?.id;exitAttempt=exitAttempt===id?null:id;confirmAttempt=null;}
        else if(action==='keep-exit'||action==='discard-exit'){
          const value=read(),attempt=value.session;
          if(!attempt||attempt.id!==exitAttempt||attempt.status!=='running'){exitAttempt=null;render();return;}
          busy=true;
          if(action==='discard-exit'){
            value.at=Math.max(Date.now(),value.at+1,attempt.at+1);
            value.session=null;
            write(value);
          }
          if(action==='keep-exit'){
            if(Date.now()>=attempt.deadline){await check();busy=false;render();return;}
            attempt.pausedAt=Date.now();attempt.at=value.at=Math.max(attempt.pausedAt,value.at+1);write(value);
          }
          remember();
          delete host.dataset.timedExam;
          HazzardRouter.go(host.dataset.exitTo||'?practice=1');return;
        }
        else if(action==='cancel'){confirmAttempt=exitAttempt=null;}
        else if(action==='flag')edit(s=>{const id=s.ids[s.position];s.flags=s.flags.includes(id)?s.flags.filter(x=>x!==id):[...s.flags,id];});
        else if(b.dataset.choice!==undefined)edit(s=>{s.answers[s.ids[s.position]]=Number(b.dataset.choice);});
        else if(b.dataset.slot!==undefined){edit(s=>{s.position=Number(b.dataset.slot);},true);gridOpen=false;}
        else if(action==='next'||action==='prev'){edit(s=>{s.position=Math.max(0,Math.min(s.ids.length-1,s.position+(action==='next'?1:-1)));},true);gridOpen=false;}
         render();host.scrollTop=b.dataset.choice!==undefined||['flag','grid','submit','cancel'].includes(action)?y:0;
         if(action==='result')restoreResults();
         if(action==='grid'&&gridOpen){host.querySelector('[data-sim="grid-close"]')?.focus();scrollGridToCurrent();}
         if(b.dataset.slot!==undefined){
           const stem=host.querySelector('.mcq-stem');
           if(stem){stem.tabIndex=-1;stem.focus({preventScroll:true});}
         }
         if(action==='exit'){
          host.querySelector('.sim-confirm')?.scrollIntoView({block:'center'});
          host.querySelector('.sim-confirm button')?.focus({preventScroll:true});
         }
         if(action==='cancel')host.querySelector('[data-sim=submit]')?.focus({preventScroll:true});
      }catch(e){error=HazzardHealth.plain(e,'That did not work. Try again.');render();}finally{busy=false;}
    });
    listen(document,'keydown',e=>{
       if(!controller.active||e.defaultPrevented||host.hidden||!host.getClientRects().length||busy||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target.closest?.('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||document.querySelector('dialog[open]'))return;
       if(e.key==='Escape'&&(confirmAttempt||exitAttempt||gridOpen)){
         e.preventDefault();
         if(gridOpen){closeGrid();return;}
         confirmAttempt=exitAttempt=null;render();return;
      }
      if(confirmAttempt||exitAttempt||gridOpen||!host.querySelector('.mcq-options'))return;
      const index='12345'.indexOf(e.key),letter='\u05d0\u05d1\u05d2\u05d3\u05d4'.indexOf(e.key),choiceIdx=Math.max(index,letter);
      const arrow=!e.target.closest?.('.mcq-lab-scroll,.table-scroll');
      const action=e.key.toLowerCase()==='f'?'flag':e.key.toLowerCase()==='n'||(arrow&&e.key==='ArrowRight')||(e.key==='Enter'&&!e.target.closest?.('a,button:enabled,summary'))?'next':e.key.toLowerCase()==='p'||(arrow&&e.key==='ArrowLeft')?'prev':null;
      const button=choiceIdx>=0?host.querySelectorAll('.mcq-options [data-choice]')[choiceIdx]:action?host.querySelector('[data-sim="'+action+'"]'):null;
      if(button&&!button.disabled&&button.getClientRects().length){e.preventDefault();button.click();}
    });
    const clock=setInterval(tick,1000);
    listen(window,'hazzard-simulation-change',()=>{if(loaded&&!busy){const y=host.scrollTop;render();host.scrollTop=y;}});
    listen(window,'hazzard-simulation-error',()=>{if(loaded)render();});
    listen(window,'storage',e=>{if(loaded&&(e.key===KEY||e.key===HazzardMCQ.KEY||e.key===null))render();});
    return controller;
  }
   return {KEY,valid,read,merge,scored,submit,startClock,mount,basicSittings,sittingIds:s=>basicIds(s)?.slice()||null};
})();
