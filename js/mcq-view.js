/* Question directories, daily practice and test interaction. */
window.HazzardMCQView = function({chapter,viewport,readerScroll,onShow,onNotes,onHeader,openImage,resumeTodayBonus,readOnlyChapter=false},dependencies){
  const {
    EXCLUDED_NOTE,FLAGS_KEY,GENERATED_FLAGS_KEY,KEY,LOG_KEY,PAPER_KEY,PLACE_KEY,SAVED_KEY,
    SYSTEM_KEY,VIEW_KEY,answerOverview,appendLog,bad,badItems,badStatus,changeSetting,
    chapterLabel,choicesOf,clearFailedErrorNote,crossHint,crossouts,currentAnswers,currentId,defaultSettings,
    mountQuestionControls,drillTier,emptyLog,escape,excluded,explanationHTML,explanationReviewHTML,failedNotes,
    generated,generatedFlags,includeStandout,isAnnulledOfficial,isSaved,json,loadAliases,logAction,
    matchesLevel,matchesYear,membership,mergeLog,mergePaperAnswers,mergeStore,migrateSaved,newSeed,
    normalizeSource,onePerDecision,openPreview,optionOrder,persistedAnswer,plainText,practiceURL,preload,
    preview,proseWalker,questionImageHTML,questionNotes,questionScript,rawValue,readBad,readCursors,
    readFlags,readPaper,readPracticePlace,readSaved,readSettings,readStore,readSystem,rememberPractice,
    removeLog,retired,revealAnswerMark,revisionButtons,revisionStatus,rich,rollbackAnswer,savedContent,
    sessionURL,shuffle,shuffledBank,sourceLabel,sourceLinkLabel,sourceTitle,standoutHidden,stemHTML,
    summaryPassage,testAnswerCount,testEligible,CURSORS_KEY,todaySession,resetReviewBatch,dailyReviewBatch,todayQuestions,drawTodayNew,drawTodayReviews,publishTodayProgress,topicChoicesOf,topicName,validLog,validTestLength,
    validView,writeCursor
  }=dependencies;
    // The outgoing reader already saved its position. Layout and focus during a reload
    // may move the scroller before the restored question is ready.
    let keepReloadPosition=dependencies.initialReloadURL===location.href&&!!readPracticePlace();
    dependencies.initialReloadURL=null;
    const lifetime=new AbortController();
    const listen=(element,type,handler,options={})=>element.addEventListener(type,handler,{...options,signal:lifetime.signal});
    const bankMode=chapter==='bank',mockMode=chapter==='mock',reviewMode=bankMode&&new URL(location.href).searchParams.get('review')==='1';
    const resumePlace=readPracticePlace();
     let recoveringPlace=false;
    const host=document.createElement('section');host.id='mcqViewport';host.hidden=true;host.setAttribute('aria-label',bankMode?'Questions':mockMode?'Practice exam':'Exam questions');viewport.append(host);
    if(bankMode&&!reviewMode)host.classList.add('mcq-bank');
    const filtersObserver=new ResizeObserver(entries=>host.style.setProperty('--mcq-filter-height',(entries[0]?.target.getBoundingClientRect().height||0)+'px'));
    const initialSource=normalizeSource(new URL(location.href).searchParams.get('source')||'');
    let items=[],topics=[],filter=['past','practice','all','law','articles','drill'].includes(initialSource)?initialSource:'all',year=[],level=[],topic='all',sort=bankMode?'shuffled':'source',seed=bankMode?newSeed():undefined,position=0,loaded=false,busy=false,paper=null,paperPending=false,storageError='',missedOnly=bankMode&&location.hash==='#missed',building=mockMode,settings=defaultSettings();
    // Track is session-only: reload retains the existing Subspecialty default.
    let track=dependencies.activeTrack;
     const params=new URL(location.href).searchParams;
     const attemptParams=new URLSearchParams(params);
     for(const name of ['q','practiceResume','askedTitle','findText'])attemptParams.delete(name);
     attemptParams.sort();
     const attemptRoute=attemptParams.toString();
     const crossed=mockMode?{
       has:(id,index)=>!!paper?.crossed?.[id]?.[index],
       toggle(id,index){
         const stored=readPaper()?.paper;
         if(!stored||stored.startedAt!==paper?.startedAt||stored.finished)throw Error('The active test changed');
         const options={...stored.crossed?.[id]};
         const marked=options[index]=!options[index];
         paper={...stored,answers:mergePaperAnswers(stored.answers,paper.answers),
           crossed:{...stored.crossed,[id]:options}};
         paperPending=true;save();
         if(paperPending)throw Error('Crossed-out option could not be saved');
         return marked;
       },
       clear(){if(paper)delete paper.crossed;}
     }:crossouts(()=>weakTopic?'weak:'+weakTopic+':'+(weakSession?.token||params.get('weakRun')||''):
       attemptRoute+(reviewMode?':'+HazzardReview.day():'')+(missedOnly?':missed':''));
     const directoryRun=!mockMode&&!reviewMode&&params.has('startPractice');
     let listTab=bankMode&&!params.has('practiceResume')&&location.hash==='#saved'?'saved':'';
    let preferredVariant=params.get('q');
     const officialReview=reviewMode&&params.get('queue')==='official';
     const todayMode=reviewMode&&params.get('today')==='1';
     const bonusMode=todayMode&&params.get('bonus')==='1';
     // Clear overdue: a Bonus set of every overdue review (HazzardReview.overdueBatch), answers counted as Today's.
     const overdueMode=bonusMode&&params.get('overdue')==='1';
     let todayActive=null;
    let todayRun=null,todayResetConfirm=false;
    const conceptsMode=!mockMode&&!reviewMode&&bankMode&&params.get('concepts')==='1';
    const conceptCardId=!mockMode&&!reviewMode&&bankMode?(params.get('concept')||''):'';
    let todayNewIds=[];
    let todayTopicData;
    const todayDrawn=new Set();
    const todayNewAnswers=new Map();
    // Shared grades determine what can still be answered. Only attempts made in this session recommend a card.
    const todayMisses=new Map();
    function reconcileTodayAnswers(getAnswer,daily=todayQuestions(items,reviewBatch,bonusMode?null:todaySession())){
      const allowed=new Set(daily.candidates.map(q=>currentId(q.id)));
      const pending=todayNewIds.filter(id=>allowed.has(id)&&!daily.ownedNew.has(id)).slice(0,daily.quota);
      const seen=new Set([...daily.ownedNew,...pending]);
      if(pending.length<daily.quota){
        const topics=HazzardStats.todayDrawTopics(todayTopicData);
        const weakAlready=[...seen].filter(id=>topics.weakIds.has(id)).length;
        const weakSlots=Math.max(0,Math.round((daily.quota+daily.ownedNew.size)/2)-weakAlready);
        const candidates=daily.candidates.filter(q=>!seen.has(currentId(q.id)));
        for(const id of drawTodayNew(candidates,daily.quota-pending.length,reviewBatch.day,todayRun?.run,topics,weakSlots)){
          pending.push(id);seen.add(id);
        }
      }
      const ids=[...new Set([...todayNewIds,...daily.ownedNew,...pending])].filter(id=>seen.has(id)&&daily.available(daily.byId.get(id)));
      todayNewIds=ids;
      for(const id of ids)todayDrawn.add(id);
      for(const id of ids){
        if(!daily.ownedNew.has(id)){todayNewAnswers.delete(id);continue;}
        const saved=getAnswer(id),local=todayNewAnswers.get(id);
        if(saved&&(!local||saved.at>=local.at))todayNewAnswers.set(id,saved);
      }
      reviewBatch.ids=bonusMode||Array.isArray(todaySession()?.reviewIds)?daily.dueIds:
        drawTodayReviews(daily.dueIds.map(id=>daily.byId.get(id)),reviewBatch.day,todayRun?.run);
      reviewBatch.answers=Object.fromEntries(daily.dueIds.filter(id=>daily.ownedDue.has(id)).map(id=>[id,reviewBatch.answers[id]?.checked?reviewBatch.answers[id]:getAnswer(id)]).filter(([,answer])=>answer?.checked));
    }
     const inReviewBatch=q=>!!reviewBatch?.ids?.some(id=>currentId(id)===q.id);
     function rememberReviewBatch(){
       if(todayRun)return;
       if(bonusMode){
         history.replaceState({...history.state,bonusBatch:reviewBatch},'');
       }else if(todayMode){
         // The shuffled order belongs to the device cursor. Keep the scheduled order in the review record.
         const scheduled=dailyReviewBatch(items,null),included=new Set(reviewBatch.ids);
         const ids=[...new Set([...scheduled.ids,...reviewBatch.ids])].filter(id=>included.has(id));
         HazzardReview.rememberToday({...reviewBatch,ids,position:scheduled.position});
       }else HazzardReview.rememberToday(reviewBatch);
     }
     function persistTodaySession(){
       if(!todayMode)return;
       const session={day:reviewBatch?.day||HazzardReview.day(),activeId:todayActive,newIds:todayNewIds,
         answers:Object.fromEntries(todayNewAnswers),misses:Object.fromEntries(todayMisses),
         ...(!bonusMode?{drawnIds:[...todayDrawn],reviewIds:reviewBatch.ids}:null),
         ...todayRun};
       try{history.replaceState({...history.state,todaySession:session},'');}catch{}
       if(!bonusMode&&loaded&&todaySession()?.run===todayRun?.run)writeCursor('today',session);
    }
    function restoreTodayRun(session){
      const {run,size,dueLimit,earlierNewIds=[]}=session;
      todayRun={run,size,dueLimit,earlierNewIds};
      reviewBatch=resetReviewBatch(session);
      todayActive=session.activeId;
      todayNewIds=session.newIds.map(currentId);
      todayDrawn.clear();
      for(const id of session.drawnIds||session.newIds)todayDrawn.add(currentId(id));
      todayNewAnswers.clear();todayMisses.clear();
      for(const [id,at] of Object.entries(session.misses||{}))todayMisses.set(currentId(id),at);
      lastAnswer=null;
    }
    const todayResetLink='<span class="today-reset"><button type="button" data-mcq="today-reset">Start today again</button></span>';
    const showTodayReset=()=>todayMode&&!bonusMode&&loaded;
    const questionListLabel=(done,total)=>'List · '+done+' of '+total+' done';
    const questionListName=(done,total)=>'List, '+done+' answered of '+total;
    if(todayMode&&!bonusMode)listen(window,'hazzard-today-progress',({detail:{done,total}})=>{
      // Midnight and another tab can publish before the visible question finishes updating.
      const meter=host.querySelector('.review-progress progress'),button=host.querySelector('.review-progress .question-counter');
      if(!meter||!button)return;
      button.hidden=meter.hidden=total===0;
      if(!total)return;
      meter.max=total;meter.value=done;
      const text=button.querySelector('span'),label=questionListLabel(done,total);
      if(text.textContent!==label){text.textContent=label;button.setAttribute('aria-label',questionListName(done,total));}
    });
    function resetToday(){
      const former=visible(),saved=todaySession();
      const run=crypto.randomUUID(),day=HazzardReview.day();
      const earlierNewIds=[...new Set([...(saved?.earlierNewIds||[]),...(saved?.drawnIds||saved?.newIds||[]),...todayDrawn].map(currentId))];
      const previous=reviewBatch.ids;
      const draw=todayQuestions(items,resetReviewBatch({day,reviewIds:previous}),{day,run,size:former.length,earlierNewIds,reviewIds:previous});
      const reviewIds=drawTodayReviews(draw.dueIds.map(id=>draw.byId.get(id)),day,run,previous);
      const newIds=drawTodayNew(draw.candidates,Math.max(10,former.length-reviewIds.length),day,run,HazzardStats.todayDrawTopics(todayTopicData));
      const activeId=reviewIds[0]||newIds[0];
      if(!activeId)throw Error('There are no questions available for a fresh set today.');
      const session={day,activeId,newIds,answers:{},misses:{},drawnIds:newIds,reviewIds,run,size:reviewIds.length+newIds.length,dueLimit:reviewIds.length,earlierNewIds};
      if(!writeCursor('today',session))throw Error('The new set could not be saved. Try again.');
      restoreTodayRun(session);
      position=0;
      persistTodaySession();
    }
     let bankFiltersOpen=params.has('openFilters'),arrivalShown=false,sourceFocusRestored=false;
     listen(host,'click',event=>{
        const link=event.target.closest('.answer-sources a[href],.mcq-explanation a[href]');
       if(!link||link.origin!==location.origin||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
       const question=link.closest('[data-bank-id]');
        if(question)history.replaceState({...history.state,answerSource:{
          id:question.dataset.bankId,href:link.href,top:link.getBoundingClientRect().top-host.getBoundingClientRect().top
        }},'');
     },{capture:true});
    const freshCollection=bankMode&&(params.has('openFilters')||params.has('startPractice'))&&!params.has('practiceResume')&&!location.hash&&!history.state?.mcqView&&!history.state?.hazzardTabReturn;
    const arrivalId=bankMode&&params.get('answerHighlight');
    const directoryPick=!mockMode&&!reviewMode&&params.get('from')==='questions'&&params.has('q');
    // A practice set (Start questions, a chapter's Asked link, a Progress row, the weak-topic mix): built once per start
    // by HazzardPracticeDirectory.startSet (unanswered only, or Redo these; fresh order) and kept for this sitting in history.
    const practiceSetRun=!mockMode&&!reviewMode&&params.get('set')==='1';
    let setPool=null,setAllAnswered=false;
    const browsing=!mockMode&&!reviewMode&&!conceptsMode&&!conceptCardId&&!params.has('q')&&!location.hash&&
      (params.has('browse')||!['session','sitting','practiceResume','openFilters','startPractice','focus','quick','saved','concepts','concept','today'].some(k=>params.has(k))&&
        (!bankMode||(!history.state?.mcqView?.id&&!history.state?.hazzardPracticeTab?.id&&!(history.state?.hazzardSnapshot?.mcq?.id&&!history.state?.hazzardSnapshot?.mcq?.browsing))));
     let directoryRows=null,directoryRemember,directoryMembers;
    function directoryURL(){
      const url=new URL(location.href);
      for(const key of ['q','from','set','redoSet','practiceResume','openFilters','startPractice','answerHighlight','focus','quick','session','sitting','saved','concepts','concept','today'])url.searchParams.delete(key);
      url.searchParams.set('browse','1');url.hash='';return url.search+url.hash;
    }
    let savedView=bankMode&&location.hash==='#saved',savedOnly=bankMode&&new URL(location.href).searchParams.get('saved')==='1';
     let sitting=params.get('sitting')||'',sessionIds=params.has('session')?[...new Set(params.get('session').split(',').filter(id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)))]:null;
     const askedSet=sessionIds!==null&&(params.get('asked')||(params.has('sectionPractice')?'section':null));
     const askedTitle=params.get('askedTitle')?.slice(0,120);
     host.classList.toggle('asked-practice',!!askedSet);
    const retrySession=sessionIds!==null&&params.get('retry')==='1';
    const weakTopic=retrySession&&params.get('weakTopic');
    const fixedPractice=!mockMode&&(reviewMode||directoryRun||directoryPick||sessionIds!==null||savedOnly||!!sitting);
    host.classList.toggle('weak-practice',!!weakTopic);
    let weakSession=null;
    function weakURL(step){
      const url=new URL(location.href);
      url.searchParams.set('session',weakSession.ids.join(','));
      url.searchParams.set('weakRun',weakSession.token);
      url.searchParams.set('weakStep',String(step+1));
      return url;
    }
    function updateWeakSession(update){
      try{
        weakSession=HazzardMistakeCards.updatePractice(weakTopic,weakSession.token,update);
        storageError='';
        return true;
      }catch(error){
        storageError=HazzardHealth.plain(error,'Weak spots practice could not be saved.');
        render();
        return false;
      }
    }
    let quick=params.get('focus')==='weak'?'weak':['unanswered','missed'].includes(params.get('quick'))?params.get('quick'):'all',quickIds=null;
    const scoped=()=>!!sitting||sessionIds!==null||savedOnly;
     const specialScope=()=>directoryRun||directoryPick||scoped()||quick!=='all'||conceptsMode||!!conceptCardId;
    function rebuildQuick(){
      if(quick==='all'){quickIds=null;return;}
      const review=HazzardReview.read().items;
      quickIds=new Set(items.filter(q=>{
        const a=HazzardChanged.priorAnswer(q,answers.get(q.id)),unanswered=!a?.checked,missed=!unanswered&&!q.accepted.includes(a.selected);
        return quick==='weak'?unanswered||missed:quick==='unanswered'?unanswered:missed;
      }).map(q=>q.id));
    }
    function changeQuick(value){
      pinnedQuestionId=null;flushErrorRule();
      if(bankMode){missedOnly=false;missedIds=null;retryAnswers.clear();}
      quick=value;rebuildQuick();rebuildAnswered();position=0;
      const url=new URL(location.href);url.searchParams.delete('focus');url.searchParams.delete('quick');if(bankMode&&url.hash==='#missed')url.hash='';
      if(quick==='weak')url.searchParams.set('focus','weak');else if(quick!=='all')url.searchParams.set('quick',quick);
      url.searchParams.delete('q');history.replaceState(history.state,'',url);render();host.scrollTop=0;
    }
    const sourceHasPapers=()=>['all','past','law','articles'].includes(filter);
    const matchesTrack=q=>(bankMode&&!sourceHasPapers())||track==='both'||(track==='Basic'?q.kind==='past'&&q.t.endsWith('-Basic'):!q.t.endsWith('-Basic'));
    const trackChoices=[['Subspec','Subspecialty'],['Basic','Basic track'],['both','Both tracks']];
    const pendingLogs=new Map(),pendingUndos=new Map();
    const answers=new Map(),pending=new Map(),retryAnswers=new Map(),dismissed=new Set();
    let personal={version:1,flags:{},lawTopics:{ids:[],at:0}},flagsView=bankMode&&location.hash==='#flags',notice='';
    let systemPrefs={version:1,selected:false,at:0,flags:{}},collections={israeliSystem:{enabled:false,ids:[]},topicFallbacks:{}},lawIds=new Set(),articleIds=new Set(),articleSelected=true,drillSelected=readSettings().drillSelected,generatedSelected=readSettings().generatedSelected,lastAnswer=null;
    // Fresh display: a set that serves questions again to be practised (practice sets, Missed, Saved, retries and
    // Weak spots) shows only this sitting's answers (retryAnswers); Try again clears one question on a list view.
    // lastTimes holds the answer each new attempt replaced, for the Last time line.
    const freshSitting=()=>practiceSetRun||missedOnly||retrySession||savedOnly;
    const retakes=new Set(history.state?.questionSitting?.retakes||[]),lastTimes=new Map(history.state?.questionSitting?.last||[]);
    function rememberSitting(){try{history.replaceState({...history.state,questionSitting:{retakes:[...retakes],last:[...lastTimes]}},'');}catch{}}
    let reviewingPaper=mockMode&&!!history.state?.mcqReviewingPaper,pinnedQuestionId=null,paperConfirmTrigger=null;
    const notes=questionNotes(host,listen);
    const flushErrorRule=notes.flush;
    let displayedQuestionId=null;
    let missedIds=null,reviewBatch=null,hiddenTarget=null,skipAnswered=false,flagToast=null;
    const tick=setInterval(()=>{
      if(host.hidden||!loaded)return;
      const clock=host.querySelector('[data-mock-clock]');
      if(clock&&(timedRun()||expiredTimedPaper())){const left=timeLeft();if(left<=0)finishTimed();else{clock.textContent=HazzardPlan.clock(left)+' left';clock.classList.toggle('is-low',left<300);}}
    },1000);
    lifetime.signal.addEventListener('abort',()=>clearInterval(tick));
    function clearFlagToast(){flagToast=null;host.querySelector('.mcq-flag-toast')?.remove();}
    function showFlagToast(message,id=null){
      clearFlagToast();flagToast={message,id};HazzardTransient.arm('.mcq-flag-toast',clearFlagToast);
    }
    function nextPosition(list){
      if(bankMode&&!reviewMode&&skipAnswered)return list.findIndex((q,i)=>i>position&&!stateFor(q).checked);
      return position+1<list.length?position+1:-1;
    }
    let answeredIds=new Set();
     const ordinaryShuffled=()=>bankMode&&!specialScope()&&sort==='shuffled'&&!missedOnly&&!savedOnly&&!savedView&&!flagsView&&!reviewMode;
    function rebuildAnswered(){if(ordinaryShuffled())answeredIds=new Set(items.filter(q=>stateFor(q).checked).map(q=>currentId(q.id)));}
    function answeredHidden(){return ordinaryShuffled()?visible(false,true).filter(q=>answeredIds.has(currentId(q.id))).length:0;}
    let evidence={questions:{},study:{}},chapterTitles={},bookChapters=[],harrisonSummaries=new Set(),viewTimer,restoringView=false,restoredViewUnchanged=false;
    function viewState(){const q=visible()[position],remembered=bankMode?HazzardStorage.readProtected(VIEW_KEY,()=>null):null;return q?{version:1,id:currentId(q.id),filter,year,level:remembered?remembered.level:level,topic,sort,sortChosen:true,...(seed===undefined?{}:{seed}),missedOnly,flagsView,missedIds:missedIds?[...missedIds]:null,scroll:Math.max(0,host.scrollTop),at:Date.now()}:null;}
    function practiceScreen(){return mockMode?'mock':reviewMode?'review':savedView?'saved':flagsView?'flags':savedOnly?'saved-practice':missedOnly?'missed':'bank';}
    function savePracticePlace(){
      if(listTab)return;
       if(browsing||building||keepReloadPosition||conceptsMode||conceptCardId||weakTopic||directoryRun||directoryPick||practiceSetRun)return;
      if(!loaded||!controller.active||viewport.hidden||restoringView||!(bankMode||mockMode))return;
      const screen=practiceScreen(),q=visible()[position];
       if(reviewMode||askedSet)return;
      rememberPractice(screen,{id:q?.id||null,scroll:host.scrollTop,...(screen==='bank'?{quick,skipAnswered,bankFiltersOpen,sessionTopics}:{}),...(mockMode?{building,articleSelected}:{}),...(['saved','saved-practice','flags','changed'].includes(screen)?{view:viewState()}:{}),...(missedOnly?{missedIds:missedIds?[...missedIds]:null,retryAnswers:Object.fromEntries(retryAnswers)}:{})});
    }
    function saveView(){
       if(listTab||weakTopic)return;
      if(conceptsMode||conceptCardId)return;
      if(host.querySelector('[data-unavailable-question]'))return;
      if(browsing){directoryRemember?.();return;}
      savePracticePlace();
      if(!loaded||!controller.active||viewport.hidden||restoringView||savedView)return;
        if(sessionIds!==null||directoryRun||directoryPick){
         const cur=visible()[position];
         const sessionKey=directoryRun||directoryPick?location.search:params.get('session');
          try{history.replaceState({...history.state,sessionView:{sessionKey,id:cur?.id||null,finished:fixedPractice&&position>=visible().length,scroll:Math.max(0,host.scrollTop),lastAnswer,retryAnswers:freshSitting()||retakes.size?[...retryAnswers]:null}},'');}catch{}
        return;
      }
      if(savedOnly){
        const cur=visible()[position];
        try{history.replaceState({...history.state,savedDrill:{id:cur?.id||null,finished:position>=visible().length,scroll:Math.max(0,host.scrollTop),retryAnswers:[...retryAnswers]}},'');}catch{}
        return;
      }
      if(specialScope())return;
       if(reviewMode){
         const id=visible()[position]?.id;
         if(todayMode){todayActive=id||null;persistTodaySession();}
         try{history.replaceState({...history.state,reviewView:{id,finished:position>=visible().length,scroll:host.scrollTop,lastAnswer,run:todayRun?.run}},'');}catch{storageError='Review position could not be saved.';}
         return;
       }
      const view=viewState();if(!view)return;
      try{
        const url=new URL(location.href);if((bankMode||directoryPick)&&url.searchParams.has('q'))url.searchParams.set('q',view.id);
        history.replaceState({...history.state,mcqView:{...view,quick,skipAnswered,bankFiltersOpen,sessionTopics,missedIds:missedIds?[...missedIds]:null,retryAnswers:[...retryAnswers],lastAnswer}},'',url);
        // Restoring a legacy view must not migrate or overwrite its saved bytes.
        if(bankMode&&!flagsView&&!missedOnly&&!keepReloadPosition&&!restoredViewUnchanged&&savedContent(view)!==savedContent(HazzardStorage.readProtected(VIEW_KEY,()=>null)))HazzardStorage.setItem(VIEW_KEY,JSON.stringify(view));
      }catch{notice='Your progress could not be saved. Keep this page open.';}
    }
    function restoreView(view){
      if(reviewMode||savedOnly)return false;
      if(!validView(view))return false;
      ({filter,topic,sort,seed,missedOnly,flagsView}=view);restoredViewUnchanged=true;if(bankMode&&view.sortChosen!==true&&sort==='source')sort='shuffled';if(sort==='shuffled'&&seed===undefined)seed=newSeed();year=choicesOf(view.year);level=choicesOf(view.level);
      if(['all','weak','unanswered','missed'].includes(view.quick))quick=view.quick;
      if(typeof view.skipAnswered==='boolean')skipAnswered=view.skipAnswered;
      if(typeof view.bankFiltersOpen==='boolean')bankFiltersOpen=view.bankFiltersOpen;
      if(Array.isArray(view.sessionTopics))sessionTopics=view.sessionTopics;
      lastAnswer=view.lastAnswer||null;
      if(Array.isArray(view.missedIds))missedIds=new Set(view.missedIds.map(currentId));
      if(Array.isArray(view.retryAnswers))for(const[id,a]of view.retryAnswers)retryAnswers.set(currentId(id),a);
      preferredVariant=currentId(view.id);
      rebuildQuick();rebuildAnswered();answeredIds.delete(preferredVariant);
      const found=visible().findIndex(q=>q.id===currentId(view.id));position=Math.max(0,found);
      return found>=0;
    }
    async function restoreScroll(view){
      // Image questions acquire their height after decode. Restoring earlier
      // clamps the saved scroll to the shorter, image-free layout.
      for(const img of host.querySelectorAll('img'))img.loading='eager';
      await Promise.all([...host.querySelectorAll('img')].map(img=>img.decode().catch(()=>{})));
      requestAnimationFrame(()=>{if(!restoringView)return;host.scrollTop=view.scroll;restoringView=false;saveView();});
    }
    function jump(id){
      preferredVariant=currentId(id);
      pinnedQuestionId=null;flushErrorRule();
       if(scoped()||directoryPick||directoryRun){
        id=currentId(id);const found=visible().findIndex(q=>q.id===id);
        if(found>=0||!savedOnly){position=found<0?0:found;render();host.scrollTop=0;saveView();return;}
      }
      const wasOrdinary=ordinaryShuffled();
      track=dependencies.activeTrack=items.find(q=>q.id===currentId(id))?.t.endsWith('-Basic')?'Basic':'Subspec';
      restoredViewUnchanged=false;filter=topic='all';sessionTopics=null;year=[];level=[];sort=bankMode?'shuffled':'source';if(sort==='shuffled'&&seed===undefined)seed=newSeed();missedOnly=flagsView=savedView=savedOnly=false;missedIds=null;
      if(!wasOrdinary)rebuildAnswered();
      id=currentId(id);answeredIds.delete(id);hiddenTarget=null;if(bad(id))hiddenTarget=id;if(standoutHidden(id)){hiddenTarget=id;notice='This question is hidden from practice.';}dismissed.delete(id);position=Math.max(0,visible().findIndex(q=>q.id===id));
      const url=new URL(location.href);url.searchParams.set('q',id);url.hash='';history.replaceState({...history.state,mcqView:null},'',url);
      render();host.scrollTop=0;saveView();
      host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});
    }
    function practicePage(q){
      if(q.kind!=='practice')return null;
      const checked=q.sourceChecked||{},source=q.ref||'',locator=String(checked.locator||'');
      const parsed=window.HazzardEvidence?.parseHazzardReference?.(q.explanation||'',bookChapters);
      const named=/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(source),reviewed=/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(checked.source||'')||/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(locator)||!!parsed;
      const chapter=String(q.bookChapter||q.chapter),own=bookChapters.find(c=>c.chapter===chapter);
      const inOwn=p=>!!own&&own.start<=p&&p<=own.end;
      const citePages=parsed?.ranges?.flatMap(r=>r.start===r.end?[r.start]:[r.start,r.end])||[];
      const locPage=reviewed?Number(locator.match(/(?:(?:Hazzard\s*8e\s*[,·]?\s*)?(?:(?:Ch(?:apter)?\.?|\u05e4\u05e8\u05e7)\s*\d+\s*[,·–-]?\s*)?(?:\bpp?\.?|\u05e2\u05de[\u05f3']?)\s*|^)(\d+)\b/i)?.[1]):0;
      const refPage=named?Number(source.match(/(?:\bpp?\.?|\u05e2\u05de[\u05f3']?)\s*(\d+)\b/i)?.[1]):0;
      const printed=Number(q.bookPage)
        ||(locPage&&parsed?.pageSet?.has(locPage)&&(inOwn(locPage)||!citePages.some(inOwn))?locPage:0)
        ||citePages.find(inOwn)||citePages[0]
        ||(locPage&&(inOwn(locPage)||!refPage||!inOwn(refPage))?locPage:0)
        ||refPage;
      if(printed){
        const destination=bookChapters.find(c=>c.start<=printed&&printed<=c.end);
        if(destination)return {chapter:destination.chapter,page:printed,available:true};
      }
      return own&&(named||reviewed)?{chapter,page:own.start,available:true,chapterStart:true}:null;
    }
    function sourceHTML(source,he=false){
      if(source.startsWith('Source: '))return (he?'<bdi dir="rtl" lang="he">מקור:</bdi> ':'<bdi dir="ltr" lang="en">Source:</bdi> ')+sourceHTML(source.slice(8),he);
      const rtl=/^[^A-Za-z\u05d0-\u05ea]*[\u05d0-\u05ea]/.test(source);
      const locators=/((?:pp?\.?\s*|\u00a7{1,2}\s*)\d+[\u05d0-\u05ea]*(?:\([^()\s]{1,4}\))*(?:\s*[.,\u2013-]\s*(?=[\d(\u00a7])\u00a7{0,2}\d*[\u05d0-\u05ea]*(?:\([^()\s]{1,4}\))*)*|\b\d+(?:\.\d+)*(?:[\u2013-]\d+(?:\.\d+)*)+)/g;
      const render=(text,rtl=false)=>{
        const parts=String(text).split(locators);
        return parts.map((part,i)=>i%2?'<bdi dir="ltr" class="mcq-source-locator">'+escape(part).replace(/([\u05d0-\u05ea]+)/g,'<bdi>$1</bdi>')+'</bdi>':rtl?part.split(/(\d+(?:[.,:\/\u2013-]\d+)*(?:\+)?)/g).map((text,n)=>n%2?'<bdi dir="ltr">'+escape(text)+'</bdi>':escape(text)).join(''):'<bdi dir="auto">'+escape(part)+'</bdi>').join('');
      };
      let prefix='';
      if(!rtl){
        const tail=String(source).replace(locators,part=>' '.repeat(part.length)).search(/[\u05d0-\u05ea]/);
        if(tail<0)return render(source);
        prefix=render(source.slice(0,tail));source=source.slice(tail);
      }
      const runs=String(source).split(/([A-Za-z](?:[A-Za-z]|\d[\u05d0-\u05ea]*(?:\([^()\s]{1,4}\))*|[ \t.,:;()+\/\u00a7\u2013-])*)/g);
      return prefix+'<bdi dir="rtl"'+(he&&!prefix?'':' style="display:block;text-align:right"')+'>'+runs.map((part,i)=>i%2?'<bdi dir="ltr">'+render(part.trimEnd())+'</bdi>'+escape(part.slice(part.trimEnd().length)):render(part,true)).join('')+'</bdi>';
    }
    // The source row and its notes. sourceLine() turns the row, or the explanation's own Reference line, into the one line of links.
    function citationHTML(q){
      const ref=evidence.questions[q.id];
      const source=sourceTitle(ref?.reference||q.ref).replace(/\s*·\s*(§?)/g,(_,section)=>section?' · '+section:' ').replace(/\bp\. (?=\d+[-–,])/g,'pp. ');
      let html='<div class="mcq-citations"><p class="meta mcq-source-row" dir="'+(/^[^A-Za-zא-ת]*[א-ת]/.test(source)?'rtl':'ltr')+'"><span class="mcq-source-text" dir="auto">'+sourceHTML(source||sourceLabel(q),questionScript({q:q.explanation}).lang==='he')+'</span></p>';
      const note=ref?.referenceNote||q.referenceNote;

      const assigned=ref?.chapters.length?ref.chapters:[String(q.chapter)];
      if(q.requiredReadingNote&&!String(note||'').toLowerCase().includes(q.requiredReadingNote.toLowerCase()))html+='<p class="mcq-source-note" role="note">'+escape(q.requiredReadingNote)+'</p>';
      if(!q.requiredCard&&!/not on the 2026 required list/i.test(q.requiredReadingNote||'')&&(assigned.some(c=>['2','3','4','5','6','34','62'].includes(c))))html+='<p class="mcq-source-note" role="note">chapter not on the 2026 required list</p>';
      if(ref){
        const chapterLinked=['title-8e','topic-8e','chapter-only'].includes(ref.status);
        if(q.sourceType==='Hazzard'&&ref.status!=='resolved'&&!chapterLinked)html+='<p class="meta">'+(ref.edition===7?'7e source: not mapped into this 8e reader':'8e page not mapped')+'</p>';
        for(const p of ref.pages)if(!p.available)html+='<p class="meta mcq-page-unavailable">Page '+p.page+' · chapter '+escape(p.chapter||'?')+' unavailable in reader</p>';
        const objects=[...ref.tables.map(t=>'Table '+t),...(ref.figures||[]).map(f=>'Figure '+f)];
        if(objects.length)html+='<p class="meta mcq-source-objects">'+escape(objects.join(', '))+'</p>';
      }

      return html+'</div>';
    }
    function withExamBack(href){
      if(!href)return '';
      const u=new URL(href,location.href);
      if(!u.searchParams.has('examBack'))u.searchParams.set('examBack','1');
      return u.pathname+u.search+u.hash;
    }
    function resolveReadingTargets(q){
      if(!q)return null;
      const ref=evidence.questions[q.id],practice=practicePage(q);
      const resolved=HazzardEvidence.resolveReferenceTarget(q,ref,bookChapters,practice);
      let {readHref,refLinkHref,readChapter,readPage,readAnchor,readLabel,isBookPage,isChapterOnly,hasRelatedTeaching,parsed,extraReadLinks}=resolved;
      const assigned=ref?.chapters?.length?ref.chapters.map(String):(q.chapter!=null?[String(q.chapter)]:[]);
      const isArticleItem=q.chapter==='articles'||/^ima-harrison-/.test(String(q.chapter||''))||(articleIds.has(q.id)&&!(ref?.chapters?.length)&&!(q.kind==='practice'&&/^\d+$/.test(String(q.chapter??''))));
      const parsedChapters=(parsed?.ranges||[]).map(r=>r.chapter).filter(Boolean);
      const studyCandidates=q.requiredCard?[]:[readChapter,q.chapter,...assigned,...parsedChapters].filter(c=>/^\d+$/.test(String(c))&&evidence.study[c]);
      let studyHref=HazzardEvidence.summaryTarget(q,{chapters:studyCandidates,readPage,pages:[...new Set([...(readPage?[readPage]:[]),...(parsed?.pageSet||[])])],
        objects:(parsed?.objects||[]).map(o=>o.key),passages:evidence.studyPassages||{},harrison:harrisonSummaries});
      let studyLabel=studyHref.includes('#study-target')?'Summary passage':'Chapter summary';
      if(!readHref&&(q.chapter==='law'||lawIds.has(q.id))){
        readHref='?chapter=law&examBack=1';refLinkHref=readHref;readLabel='Open law text';
        if(!studyHref){studyHref='?chapter=laws&examBack=1';studyLabel='Chapter summary';}
      }
      if(!studyHref&&isArticleItem){studyHref='?chapter=articles&examBack=1';studyLabel='Chapter summary';}
      return {readHref,refLinkHref,readChapter,readPage,readAnchor,readLabel,isBookPage,isChapterOnly,hasRelatedTeaching,extraReadLinks,studyHref,studyLabel};
    }
    const PAGE_LIST=/(?:\bpp?\.?\s*|\bpages?\s+|עמ[׳']?\s*|עמוד(?:ים)?\s+)(\d{1,4}(?:\s*[–-]\s*\d{1,4})?(?:\s*,\s*\d{1,4}(?:\s*[–-]\s*\d{1,4})?)*)/giu;
    // One line of source and reading links: the explanation's own Reference paragraph, or the source row when it has none.
    // Each cited page is a link; whatever the text does not name follows as a labelled link, then Summary and the sitting.
    function sourceLine(content,targets){
      const section=content.querySelector('.mcq-explanation'),citations=content.querySelector('.mcq-citations'),row=citations?.querySelector('.mcq-source-row');
      const refPara=[...(section?.querySelectorAll('.mcq-mixed p')||[])].find(p=>/^(?:Reference|אסמכתא)\s*·\s*/u.test(p.textContent.trim()));
      const line=section?.querySelector('.answer-reference')||refPara||row;
      if(!line||!targets)return;
      line.classList.add('mcq-ref-bar');
      line.querySelector('[data-reader-metadata="ref-links"]')?.remove();
      if(refPara&&row)row.hidden=true;
      const same=href=>new URL(href,location.href).href;
      const shown=new Set([...(citations?.querySelectorAll('a[href]')||[])].filter(a=>!a.closest('[hidden]')).map(a=>a.href));
      const whole=line.querySelector('a.mcq-ref-link');
      if(whole&&targets.refLinkHref)whole.href=targets.refLinkHref;
      for(const a of line.querySelectorAll('a.mcq-ref-link,a.mcq-ref-page'))shown.add(a.href);
      const pages=[...(targets.readPage&&targets.readHref?[{page:targets.readPage,href:targets.readHref}]:[]),...(targets.extraReadLinks||[]).filter(l=>l.page)].filter(l=>!shown.has(same(l.href)));
      if(pages.length&&!whole){
        const text=line.querySelector('.mcq-source-text')||line,walker=proseWalker(text),nodes=[];
        while(walker.nextNode())if(!walker.currentNode.parentElement.closest('a'))nodes.push(walker.currentNode);
        for(const node of nodes){
          const spots=[];
          for(const list of node.data.matchAll(PAGE_LIST)){
            const from=list.index+list[0].length-list[1].length;
            for(const item of list[1].matchAll(/(\d{1,4})(?:\s*[–-]\s*(\d{1,4}))?/g)){
              let first=Number(item[1]),last=item[2]?Number(item[2]):first;
              if(last<first)last=Number(item[1].slice(0,item[1].length-item[2].length)+item[2]); // 1232-3 is 1232 to 1233
              const hit=pages.find(l=>!shown.has(same(l.href))&&first<=l.page&&l.page<=last);
              if(hit){shown.add(same(hit.href));spots.push([from+item.index,item[0].length,hit.href]);}
            }
          }
          for(const [at,length,href] of spots.reverse()){
            const range=document.createRange(),link=document.createElement('a');
            range.setStart(node,at);range.setEnd(node,at+length);
            link.className='mcq-ref-page';link.href=href;link.setAttribute('data-standalone-link','');
            range.surroundContents(link);
          }
        }
      }
      if(refPara&&targets.refLinkHref&&!/[?&]chapter=laws?(?:[&#]|$)/.test(targets.refLinkHref)&&!whole&&!line.querySelector('a.mcq-ref-page')){
        const link=HazzardEvidence.linkifyReferenceParagraph(line,targets.refLinkHref);
        if(link)shown.add(link.href);
      }
      const extra=document.createElement('span');
      const he=section?.lang==='he';
      extra.className='mcq-ref-links';extra.dataset.readerMetadata='ref-links';extra.dir=he?'rtl':'ltr';extra.lang=he?'he':'en';
      const add=(href,label,page)=>{
        if(!href||shown.has(same(href)))return;
        shown.add(same(href));
        const link=document.createElement('a');
        const pageLabel=page&&!/^(?:#book-(?:table|figure)|#table-|#figure-)/i.test(new URL(href,location.href).hash);
        link.href=href;link.textContent=pageLabel?'p. '+page:sourceLinkLabel(label.replace(/^Teaching passage\s*·\s*/i,''),he);
        if(pageLabel){link.dir='ltr';link.lang='en';}
        link.setAttribute('data-standalone-link','');
        extra.append(extra.childNodes.length?' · ':' ',link);
      };
      add(targets.readHref,targets.readLabel,targets.readPage);
      for(const l of targets.extraReadLinks||[])add(l.href,l.label,l.page);
      if(extra.childNodes.length)line.append(extra);
      keepObjectNumbers(line);
    }
    // A chapter-table or figure number in the source line ("Tables 60-2 and 60-4") never breaks at its hyphen; the text is unchanged.
    const OBJECT_LIST=/(?:\b(?:Tables?|Figures?|Fig\.|Box(?:es)?)|טבל(?:ה|אות)|איור(?:ים)?)\s+(\d{1,3}-\d{1,3}[a-z]?(?:(?:\s*,\s*|\s+(?:and|to)\s+|\s*[–—]\s*|\s*(?:ו|עד)[־-]?\s*)\d{1,3}-\d{1,3}[a-z]?)*)/giu;
    function keepObjectNumbers(line){
      const walker=proseWalker(line),nodes=[];
      while(walker.nextNode())nodes.push(walker.currentNode);
      for(const node of nodes){
        const spots=[];
        for(const list of node.data.matchAll(OBJECT_LIST)){
          const from=list.index+list[0].length-list[1].length;
          for(const n of list[1].matchAll(/\d{1,3}-\d{1,3}/g))spots.push([from+n.index,n[0].length]);
        }
        for(const [at,length] of spots.reverse()){
          const range=document.createRange(),span=document.createElement('span');
          range.setStart(node,at);range.setEnd(node,at+length);
          span.style.whiteSpace='nowrap';
          range.surroundContents(span);
        }
      }
    }
     function enhanceCardReadingLinks(content,q){
      if(!content.querySelector('.mcq-explanation'))return;
      const cardLink=content.querySelector('.mcq-citations .mcq-source-text a[data-law-source], .mcq-citations .law-question-links a');
      const harrisonLink=content.querySelector('.mcq-citations .mcq-harrison-study a');
      if(!cardLink&&!harrisonLink)return;
      const currentTargets=resolveReadingTargets(q)||{};
      const cardReadHref=cardLink?withExamBack(cardLink.getAttribute('href')):'';
      const cardStudyHref=harrisonLink?withExamBack(harrisonLink.getAttribute('href')):/[?&]chapter=(?:laws|articles)\b[^#]*#law-card-/.test(cardLink?.getAttribute('href')||'')?withExamBack(cardLink.getAttribute('href')):'';
      const upgraded={...currentTargets};
      if(cardReadHref&&!currentTargets.readHref){
        upgraded.readHref=cardReadHref;
        upgraded.readLabel=cardLink.dataset.lawSource?'Open cited source':(cardLink.textContent.trim()||'Open cited source');
      }
      if(cardStudyHref&&(!currentTargets.studyHref||q.law&&currentTargets.studyLabel!=='Summary passage'||currentTargets.studyHref==='?chapter=articles&examBack=1'||currentTargets.studyHref==='?chapter=laws&examBack=1')){
        upgraded.studyHref=cardStudyHref;
      }
      if(!upgraded.readHref&&cardStudyHref){
        upgraded.readHref=cardStudyHref;
        upgraded.readLabel='Chapter summary';
      }
      if((cardReadHref||cardStudyHref)&&(!currentTargets.refLinkHref||currentTargets.refLinkHref==='?chapter=law&examBack=1'||currentTargets.isChapterOnly)){
        upgraded.refLinkHref=cardReadHref||cardStudyHref;
      }
      sourceLine(content,upgraded);
       summaryPassage(content.querySelector('.mcq-explanation'),upgraded.studyHref);
     }
     function restoreSourceLink(content,q){
       const source=history.state?.answerSource;
       if(source?.id!==q.id)return;
       const link=[...content.querySelectorAll('.answer-sources a[href],.mcq-explanation a[href]')].find(a=>a.href===source.href);
       if(!link)return;
       for(let fold=link.closest('details');fold;fold=fold.parentElement?.closest('details'))fold.open=true;
       if(!sourceFocusRestored){
         sourceFocusRestored=true;
         requestAnimationFrame(()=>requestAnimationFrame(()=>{
           if(!link.isConnected||host.hidden||history.state?.answerSource?.href!==source.href)return;
           if(Number.isFinite(source.top))host.scrollTop+=link.getBoundingClientRect().top-host.getBoundingClientRect().top-source.top;
           link.focus({preventScroll:true});
         }));
       }
     }
    function syncCompanionMetadata(q){
      const targets=(q&&!timedRun())?resolveReadingTargets(q):null;
      const ref=q&&evidence.questions[q.id];
      const passage=targets&&[...(ref?.pages||[]),...(ref?.supportPages||[])].find(p=>p.page===targets.readPage&&(p.rangeText||p.passage||p.imageFile));
      // A scanned table or figure is reached through Sources. Nearby prose may describe a different object.
      const objectOnly=(!passage?.rangeText&&passage?.imageFile)||/^book-(?:table|figure)-/i.test(targets?.readAnchor||'');
      if(targets&&(targets.isBookPage||targets.hasRelatedTeaching)&&targets.readChapter&&!objectOnly){
        host.dataset.currentReadHref='?chapter='+encodeURIComponent(targets.readChapter)+'#'+encodeURIComponent(targets.readPage?'p'+targets.readPage:targets.readAnchor);
        host.dataset.currentChapter=targets.readChapter;
        host.dataset.passageQuery=passage?.rangeText||passage?.passage||[q.q,q.o?.[q.c],(q.explanation||'').split('\n\n')[0]].filter(Boolean).join(' ');
        if(targets.readPage)host.dataset.currentPage=String(targets.readPage);else delete host.dataset.currentPage;
        if(targets.readAnchor)host.dataset.currentAnchor=targets.readAnchor;else delete host.dataset.currentAnchor;
      }else{
        delete host.dataset.currentReadHref;
        delete host.dataset.currentChapter;
        delete host.dataset.passageQuery;
        delete host.dataset.currentPage;
        delete host.dataset.currentAnchor;
      }
      document.dispatchEvent(new CustomEvent('hazzard-question-change'));
    }
    function revealExplanationOnAnswer(){
      const questionId=host.querySelector('[data-bank-id]')?.dataset.bankId;
      requestAnimationFrame(()=>{
        if(lifetime.signal.aborted||host.hidden||!host.isConnected)return;
        if(host.querySelector('[data-bank-id]')?.dataset.bankId!==questionId)return;
        const explanation=host.querySelector('.mcq-explanation');
        if(!explanation)return;
        const zoom=parseFloat(getComputedStyle(document.documentElement).zoom)||1;
        const hostRect=host.getBoundingClientRect();
        let visibleTop=hostRect.top;
        const headerEl=document.getElementById('chapterHeader');
        if(headerEl){
          const hr=headerEl.getBoundingClientRect();
          if(hr.height>0&&hr.bottom>visibleTop&&hr.top<hostRect.bottom)visibleTop=Math.max(visibleTop,hr.bottom);
        }
        const stickyNav=host.querySelector('.mcq-page > nav.mcq-filters');
        if(stickyNav&&getComputedStyle(stickyNav).position==='sticky'){
          const sr=stickyNav.getBoundingClientRect();
          if(sr.height>0&&sr.bottom>visibleTop&&sr.top<=visibleTop+2)visibleTop=Math.max(visibleTop,sr.bottom);
        }
        let visibleBottom=hostRect.bottom;
        const vv=window.visualViewport;
        if(vv)visibleBottom=Math.min(visibleBottom,vv.offsetTop+vv.height);
        const tabs=document.getElementById('appTabs');
        if(tabs&&!tabs.hidden&&getComputedStyle(tabs).display!=='none'){
          const tr=tabs.getBoundingClientRect();
          if(tr.height>0&&tr.top<visibleBottom&&tr.bottom>visibleTop)visibleBottom=Math.min(visibleBottom,tr.top);
        }
        const firstContent=explanation.querySelector('.mcq-mixed > p, .mcq-mixed > h1, .mcq-mixed > h2, .mcq-mixed > h3, .mcq-mixed > ul, .mcq-mixed > ol, .mcq-mixed > div')||explanation;
        const neededBottom=firstContent.getBoundingClientRect().top+44*zoom;
        if(neededBottom<=visibleBottom)return;
        const neededDelta=neededBottom-visibleBottom;
        const chosen=host.querySelector('.mcq-options .mcq-option.selected')||host.querySelector('.mcq-options .mcq-option');
        const maxDelta=chosen?Math.max(0,chosen.getBoundingClientRect().top-(visibleTop+8*zoom)):neededDelta;
        const delta=Math.min(neededDelta,maxDelta)/zoom;
        if(delta>1){host.scrollTop+=delta;saveView();}
      });
    }
    function sync(){
      if(lifetime.signal.aborted)return;
      if(recoveringPlace&&!HazzardStorage.blocked(PLACE_KEY)&&readPracticePlace()){controller.active=false;HazzardRouter.go(practiceURL(),{replace:true});return;}
      const singleQuestionMode=loaded&&!browsing&&!flagsView&&!savedView&&!(mockMode&&(building||(paper?.finished&&!reviewingPaper)));
      const activeId=singleQuestionMode?(host.querySelector('[data-bank-id]')?.dataset.bankId||pinnedQuestionId):null;
      const focusedInput=activeId?host.querySelector('[data-error-rule]:focus'):null;
      const focusedSnap=focusedInput?{value:focusedInput.value,start:focusedInput.selectionStart,end:focusedInput.selectionEnd}:null;
      const prevScroll=host.scrollTop;
      if(loaded)flushErrorRule();
      const savedRun=todayMode&&!bonusMode?todaySession():null;
      const restarted=savedRun?.run&&savedRun.run!==todayRun?.run;
      if(restarted)restoreTodayRun(savedRun);
      if(reviewMode&&items.length&&!todayRun){try{reviewBatch=todayMode&&!bonusMode?dailyReviewBatch(items):HazzardReview.todayBatch(items,officialReview);}catch{storageError='Review queue could not be read.';}}
      let flagsError='';try{personal=readFlags();systemPrefs=readSystem();}catch{flagsError='Personal topic flags or source choices could not be read. Existing data has not been overwritten.';}
      try{const saved=mockMode?readPaper():readStore();if(mockMode){if(saved&&!paperPending){const wasLoaded=loaded&&!!paper;paper=saved.paper;settings=saved.settings;if(paper&&!wasLoaded)position=paper.position;}else if(paper&&!loaded)position=paper.position;if(settings.timing||timedRun())mockTiming=settings.timing==='timed'||!settings.timing&&timedRun()?'timed':'untimed';}else{answers.clear();for(const [id,a]of Object.entries(saved.answers))answers.set(id,a)}storageError='';}
      catch{storageError='Saved answers could not be read. Existing data has not been overwritten.';}
      for(const [id,a]of pending)if(!answers.has(id)||a.at>=answers.get(id).at)answers.set(id,a);
       if(todayMode&&reviewBatch&&loaded){
         reconcileTodayAnswers(id=>answers.get(id));
       }
      if(reviewMode&&reviewBatch)position=reviewDisplayPosition();
      missedIds=null;
      if(loaded){
        rebuildQuick();
        rebuildAnswered();
        if(activeId&&!mockMode&&!reviewMode){
          answeredIds.delete(currentId(activeId));
          if(quickIds&&items.some(q=>q.id===currentId(activeId)))quickIds.add(currentId(activeId));
          const nextList=visible();
          const idx=nextList.findIndex(q=>q.id===currentId(activeId));
          if(idx>=0)position=idx;
        }
      }
      if(flagsError)storageError=flagsError;
      if(loaded){
        render();
        if(!restarted&&activeId&&host.querySelector('[data-bank-id]')?.dataset.bankId===activeId){
          host.scrollTop=prevScroll;
          if(focusedSnap){
            const nextInput=host.querySelector('[data-error-rule]');
            if(nextInput){
              if(nextInput.value!==focusedSnap.value){nextInput.value=focusedSnap.value;notes.dirty=nextInput;}
              nextInput.focus({preventScroll:true});
              try{if(focusedSnap.start!=null)nextInput.setSelectionRange(focusedSnap.start,focusedSnap.end);}catch{}
            }
          }
        }
      }
    }
    function save(){
      try{
        if(pending.size){const saved=mergeStore(readStore(false),{version:1,answers:Object.fromEntries(pending)});HazzardStorage.setItem(KEY,JSON.stringify(saved));for(const [id,a] of pending){if(!persistedAnswer(id,a))throw Error('Answer not persisted');answers.set(id,saved.answers[id]);const action=pendingLogs.get(id);if(action){appendLog(action);pendingLogs.delete(id);}const undo=pendingUndos.get(id);if(undo){removeLog(undo);pendingUndos.delete(id);}pending.delete(id);}}
        if(mockMode){
          if(paper&&!building)paper.position=position;
          const stored=HazzardStorage.readProtected(PAPER_KEY,()=>null);
          if(paper&&stored?.paper&&stored.paper.ids.length===paper.ids.length&&stored.paper.ids.every((id,i)=>id===paper.ids[i])&&!paperPending){
            paper=stored.paper.finished?stored.paper:{...paper,answers:mergePaperAnswers(stored.paper.answers,paper.answers)};
          }
          const value={version:1,settings,paper};
          if(savedContent(value)!==savedContent(stored)){
            if(paper&&!(stored?.paper?.finished&&paper.finished))paper.at=Date.now();
            HazzardStorage.setItem(PAPER_KEY,JSON.stringify({...value,at:Date.now()}));
          }
          paperPending=false;
        }
        storageError='';
      }catch(error){HazzardHealth.error('answer save',error);storageError=HazzardHealth.isQuota(error)?'Your answer was not saved: phone storage is full. Free space, keep this page open and choose Save again.':'Your answer was not saved. Keep this page open and choose Save again.';if(mockMode)paperPending=true;}
    }
    function tabView(){
      if(browsing){directoryRemember?.();return {browsing:true,directory:history.state?.hazzardDirectory||null};}
      return {id:visible()[position]?.id,position,track,quick,filter,year,level,topic,sessionTopics,sort,seed,
        skipAnswered,bankFiltersOpen,missedOnly,flagsView,savedView,savedOnly,building,reviewingPaper,articleSelected};
    }
    function restoreTabView(v){
      if(!v||v.browsing)return;
      track=dependencies.activeTrack=v.track;quick=v.quick;filter=v.filter;year=v.year;level=v.level;
      topic=v.topic;sessionTopics=v.sessionTopics||null;sort=v.sort;seed=v.seed;skipAnswered=v.skipAnswered;
      if(typeof v.bankFiltersOpen==='boolean')bankFiltersOpen=v.bankFiltersOpen;
      missedOnly=v.missedOnly;flagsView=v.flagsView;savedView=v.savedView;savedOnly=v.savedOnly;
      building=v.building;reviewingPaper=!!v.reviewingPaper;articleSelected=v.articleSelected;
      rebuildQuick();rebuildAnswered();
      if(v.id)answeredIds.delete(currentId(v.id));
      const list=visible(),index=v.id?list.findIndex(row=>row.id===currentId(v.id)):-1;
      position=index>=0?index:Math.max(0,Math.min(v.position||0,list.length));
    }
    const controller={active:false,tabView,restoreTabView,dispose(){flushErrorRule();this.active=false;lifetime.abort();search.dispose();filtersObserver.disconnect();window.HazzardAnswerHighlights?.attach(null);host.remove();document.dispatchEvent(new CustomEvent('hazzard-question-change'));},search(){flushErrorRule();saveView();if(mockMode)history.replaceState({...history.state,mcqMockView:{building,articleSelected}},'');search.open();},get hasUnsaved(){return pending.size>0||paperPending},unsavedData(){const out={};if(pending.size)out.answers=Object.fromEntries([...pending].map(([id,a])=>[id,{...a}]));if(paperPending&&paper)out.paper=JSON.parse(JSON.stringify({settings,paper}));return Object.keys(out).length?out:null;},flushErrorRule:()=>!notes.dirty||flushErrorRule(),sync,save,remember:()=>{flushErrorRule();saveView();},
      show(source){const norm=normalizeSource(source||'');if(['past','practice','all','law','articles','drill'].includes(norm)){filter=norm;position=0;history.replaceState({...history.state,mcqView:null},'');}if(!bankMode&&!mockMode)history.replaceState({...history.state,hazzardStudyMode:"questions"},'');controller.active=true;host.hidden=false;readerScroll.style.visibility='hidden';readerScroll.inert=true;onShow();if(!loaded)return load();else{const place=savedView?readPracticePlace():null;if(place?.screen==='saved')restoringView=true;rebuildAnswered();render();if(restoringView&&place)restoreScroll(place);}},
      notes(){if(bankMode||mockMode)return;flushErrorRule();history.replaceState({...history.state,hazzardStudyMode:"notes"},'');saveView();lastAnswer=null;controller.active=false;displayedQuestionId=null;host.hidden=true;window.HazzardAnswerHighlights?.attach(null);readerScroll.style.visibility='';readerScroll.inert=false;onNotes();document.dispatchEvent(new CustomEvent('hazzard-question-change'));}
    };
    const search=HazzardQuestionSearch.mount({host,
      getItems:async (all,chapterQuery)=>{
        if(!loaded)throw Error('Questions are still loading. Try again.');
        let pool=items;
        if(!all){
          if(mockMode)pool=builderPool();
          else if(flagsView){
            const flagged=new Set([...activeFlags().map(([id])=>id),...generatedFlags().map(f=>f.id),...Object.entries(badItems()).filter(([,r])=>r.bad).map(([id])=>id)]);
            pool=items.filter(q=>flagged.has(q.id));
          }else if(savedView){const saved=readSaved().questions;pool=items.filter(q=>saved[q.id]?.saved);}
          else pool=visible(!reviewMode,true);
        }
        // Scoped searches use only the questions present in this queue.
        if(chapterQuery){const members=await HazzardPracticeDirectory.chapterIds(chapterQuery);pool=pool.filter(q=>String(q.chapter)===chapterQuery||members.has(q.id));}
        const activePool=pool.filter(q=>!q.retired);
        const textMap=activePool.some(q=>!HazzardQuestionData.ready(q))?await HazzardQuestionData.loadSearchText():null;
        const saved=readSaved().questions;
        return activePool.map(q=>{
          const entry=textMap?.get(q.id);
          const stem=(q.q&&plainText(q.q))||entry?.stem||'';
          const opts=HazzardQuestionData.ready(q)?q.o:(entry?.options||[]);
          const expl=HazzardQuestionData.ready(q)?(q.explanation||''):(entry?.extra||'');
          return {id:q.id,kind:q.kind,t:q.t,examNumber:q.examNumber,accepted:q.accepted,stem,
            answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved[q.id]?.saved,
            note:excluded(q.id)?EXCLUDED_NOTE:standoutHidden(q.id)?'Hidden from practice':'',text:[q.id,sourceLabel(q),q.t,q.chapter?'Chapter '+q.chapter:'',stem,...opts,expl].join(' ')};
        });
      },
      openQuestion:(id,leave,query)=>{flushErrorRule();saveView();HazzardRouter.go('?chapter=bank&q='+encodeURIComponent(id)+(query?'&findText='+encodeURIComponent(query):''));}
    });
    const empty=()=>({selected:null,checked:false});
    const lastDay=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric'});
    // The practice set's questions in their drawn order: a directory set lists them, any other set names them.
    function showSet(ids){
      const byId=new Map(items.map(q=>[q.id,q])),rows=ids.map(id=>byId.get(id)).filter(Boolean);
      if(directoryRun)directoryRows=rows;else sessionIds=rows.map(q=>q.id);
    }
    const flagged=(q,scope)=>(['source:law','source:system'].includes(scope)&&!!systemPrefs.flags[q.id]?.hidden)||!!(personal.flags[q.id]?.hidden&&personal.flags[q.id].scopes.includes(scope));
    const topicsHidden=q=>membership(q).every(t=>flagged(q,'topic:'+t));
    const lawSelected=()=>settings.sources.includes('law')||systemPrefs.selected;
    function activeFlags(){const entries=new Map(Object.entries(personal.flags).filter(([,f])=>f.hidden).map(([id,f])=>[id,{...f,scopes:[...f.scopes]}]));for(const[id,f]of Object.entries(systemPrefs.flags))if(f.hidden){const item=entries.get(id)||{hidden:true,at:f.at,scopes:[]};item.scopes.push('source:system');item.at=Math.max(item.at,f.at);entries.set(id,item)}return [...entries].filter(([id])=>!retired(id));}
    const flagCount=()=>{try{return activeFlags().length+generatedFlags().filter(f=>!retired(f.id)).length+Object.entries(readBad().items).filter(([id,r])=>r.bad&&!retired(id)).length;}catch{return '?';}};
     const sourceChoices=()=>[['past','Past exams'],['practice','Book questions'],['drill','Book exercises'],['law','Israeli law'],...(collections.suppliedArticles?.enabled?[['articles','Supplied articles']]:[])];
    const topicChoices=()=>topics.map((name,i)=>[String(i),name]).filter(([id])=>filter!=='law'||topicChoicesOf(topic).includes(id)||items.some(q=>lawIds.has(q.id)&&membership(q).includes(Number(id)))).sort((a,b)=>a[1].localeCompare(b[1],'en',{sensitivity:'base'}));
     const scopeLabel=scope=>scope.startsWith('topic:')?(topics[Number(scope.slice(6))]||scope):({'source:law':'Israeli law','source:articles':'Required articles','source:past':'Shlav A past exams','source:practice':'Practice','source:system':'Israeli law','chapter:law':'Israeli law','chapter:articles':'Required articles','mock':'Practice exams'}[scope]||scope.replace('chapter:','Chapter '));
    function writeFlag(q,undo=false){
      try{
        const saved=readFlags(),system=readSystem();let systemChanged=false;
        if(undo){if(saved.flags[q.id])saved.flags[q.id]={...saved.flags[q.id],hidden:false,at:Date.now()};if(system.flags[q.id]){system.flags[q.id]={hidden:false,at:Date.now()};systemChanged=true;}}
        else{
          const scopes=new Set(saved.flags[q.id]?.hidden?saved.flags[q.id].scopes:[]);const selectedTopic=mockMode?settings.topic:topicChoicesOf(topic).find(t=>membership(q).includes(Number(t)))||'all';
          scopes.add('topic:'+(selectedTopic!=='all'&&selectedTopic!=null&&membership(q).includes(Number(selectedTopic))?selectedTopic:membership(q)[0]));
          if(bankMode&&!topicChoicesOf(topic).length&&filter!=='all'&&filter!=='system'&&filter!=='articles')scopes.add('source:'+(filter==='drill'?'practice':filter));
          if(!bankMode&&!mockMode)scopes.add('chapter:'+chapter);
          if(chapter==='law'||lawIds.has(q.id)&&(filter==='law'||mockMode&&lawSelected()))scopes.add('source:law');
          if(mockMode){scopes.add('mock');if(settings.sources.includes(q.kind))scopes.add('source:'+q.kind);}
          saved.flags[q.id]={scopes:[...scopes],hidden:true,at:Date.now()};
        }
        HazzardStorage.setItem(FLAGS_KEY,JSON.stringify(saved));if(systemChanged)HazzardStorage.setItem(SYSTEM_KEY,JSON.stringify(system));personal=saved;systemPrefs=system;storageError='';
        if(undo){dismissed.delete(q.id);showFlagToast('Question restored to its filters.');}else{if(!bankMode||!topicChoicesOf(topic).length)dismissed.add(q.id);showFlagToast('Hidden from '+saved.flags[q.id].scopes.map(scopeLabel).join(' · ')+'. Undo in Questions I reported.',q.id);}
        return true;
      }catch{storageError='The topic flag could not be saved. This question has not been hidden.';return false;}
    }
    function changeAnswerFlag(id,at=null){
      try{
        const entries=generatedFlags();
        if(at===null)entries.push({id,at:Date.now()});
        else{const index=entries.findIndex(f=>f.id===id&&f.at===at);if(index<0)return;entries.splice(index,1);}
         HazzardStorage.setItem(GENERATED_FLAGS_KEY,JSON.stringify(entries));storageError='';
      }catch{storageError='Answer flag could not be saved; existing flags kept.';}
      render();
    }

    function answerFlagsList(byId){
      try{
        const entries=generatedFlags().filter(f=>!byId.get(f.id)?.retired).sort((a,b)=>b.at-a.at);
        const date=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
        if(!entries.length)return '';
        return '<h2>Answer looks wrong ('+entries.length+')</h2>'+(entries.length?entries.map(f=>{
          const q=byId.get(f.id),stem=Array.from(q?plainText(q.q):'Question no longer in the current bank');
          const chapter=q?membership(q).map(t=>topics[t]||'').join(' · ')+(q.chapter?' · Chapter '+q.chapter:''):'';
          return '<section class="mcq-flag-row mcq-answer-flag-row"><a href="?chapter=bank&q='+encodeURIComponent(f.id)+'"><span class="mcq-mixed" dir="auto">'+escape(stem.slice(0,90).join(''))+(stem.length>90?'…':'')+'</span><span class="meta" dir="auto">'+escape(chapter)+'</span><time class="meta">'+escape(date.format(f.at).replaceAll('/','.'))+'</time></a><button class="quiet" data-unflag-answer="'+escape(f.id)+'" data-flag-at="'+f.at+'">Unflag</button></section>';
        }).join(''):'');
      }catch{return '<h2>Answer looks wrong</h2><p role="alert">Answer flags could not be read; existing flags kept.</p>';}
    }
    function collectionRows(){
      const review=HazzardReview.read().items,saved=readSaved().questions;
      return items.filter(q=>isSaved(q.id,saved,review)&&!q.retired&&!excluded(q.id)&&!bad(q.id)&&!standoutHidden(q.id));
    }
    function savedCount(){return collectionRows().length;}
    function savedList(rows){
      const title='<h1 class="practice-sr-title">Saved questions</h1>';
      return title+revisionStatus()+(rows.length
        ? '<div class="mcq-saved-actions"><button type="button" class="primary" data-mcq="practice-saved">Practice saved questions ('+rows.length+')</button></div><div data-collection-list></div>'
        : '<div class="practice-empty"><h2>No saved questions yet</h2><p class="meta">Save a question while practicing to find it here.</p></div>');
    }
    function renderCollectionRows(content,rows){
      const list=content.querySelector('[data-collection-list]');
      if(!list)return;
      const visit=HazzardScreenResume.get('saved-questions')||{groups:{}};
      const remember=()=>HazzardScreenResume.set('saved-questions',visit);
      HazzardPracticeDirectory.renderGroups(list,rows,{state:visit.groups,remember,
        prepare:HazzardPracticeDirectory.fullStems,renderRow:q=>{
          const row=HazzardPracticeDirectory.row(q,{href:'?chapter=bank&q='+encodeURIComponent(q.id),grouped:true,saved:true,
            answer:HazzardChanged.priorAnswer(q,answers.get(q.id))});
          const link=row.querySelector('a');
          if(visit.row===q.id)requestAnimationFrame(()=>{
            if(link.isConnected&&link.closest('details')?.open)link.scrollIntoView({block:'nearest'});
          });
          link.addEventListener('click',()=>{visit.row=q.id;remember();});
          return row;
        }});
    }
    function flagsList(){
      const byId=new Map(items.map(q=>[q.id,q])),entries=activeFlags().sort((a,b)=>b[1].at-a[1].at);
      const intro='<h1 class="practice-sr-title">Questions I reported</h1>';
      const body=badList(byId)+(entries.length?'<h2>Topic flags</h2>'+entries.map(([id,f])=>{const q=byId.get(id);return '<section class="mcq-flag-row"><div class="mcq-mixed" dir="auto">'+rich(q?q.q:'Question no longer in the current bank')+'</div><p class="meta">'+escape(f.scopes.map(scopeLabel).join(' · '))+'</p><button class="quiet" data-undo-flag="'+id+'">Undo flag</button></section>';}).join(''):'')+answerFlagsList(byId);
      return intro+(body||'<div class="practice-empty"><h2>No reported questions yet</h2><p class="meta">Questions you report while practicing appear here.</p></div>');
    }
    function paperId(q){return paper.ids.filter(id=>currentId(id)===q.id).sort((a,b)=>(paper.answers[b]?.at??-1)-(paper.answers[a]?.at??-1))[0]||q.id;}
    function badList(byId){try{const entries=Object.entries(readBad().items).filter(([id,r])=>r.bad&&!retired(id)).sort((a,b)=>b[1].at-a[1].at);if(!entries.length)return badStatus();return '<h2>Bad question ('+entries.length+')</h2>'+entries.map(([id,r])=>{const q=byId.get(id);return '<section class="mcq-flag-row"><p dir="auto">'+escape(q?preview(plainText(q.q).replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim()):id)+'</p><p class="meta">'+escape(q?sourceLabel(q):'Unavailable question')+' \u00b7 '+new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',dateStyle:'short'}).format(r.at)+'</p><a href="?chapter=bank&amp;q='+id+'">Open</a> <button data-bad="'+id+'">Unflag</button></section>';}).join('')+badStatus();}catch{return '<h2>Bad question</h2><p>unavailable</p>';}}
    function stateFor(q){const saved=reviewMode?(inReviewBatch(q)?(reviewBatch?.answers[q.id]||empty()):todayMode?(todayNewAnswers.get(q.id)||empty()):empty()):mockMode?(paper.answers[paperId(q)]||empty()):freshSitting()||retakes.has(q.id)?(retryAnswers.get(q.id)||empty()):(answers.get(q.id)||empty());return HazzardChanged.priorAnswer(q,saved);}
    function practiceMisses(list){
      let attempts;
      if(!reviewMode&&!freshSitting()){try{attempts=mergeLog(emptyLog(),rawValue(LOG_KEY,validLog,emptyLog)).items;}catch{}}
      return list.filter(q=>{
        const answer=stateFor(q);
        const first=attempts?.[q.id]?.find(entry=>entry[4]==='answer'&&entry[2]===1&&!entry[5]);
        return !answer.checked||(first?first[1]!=='c':!(q.accepted||[q.c]).includes(answer.selected));
      });
    }
    listen(host,'click',event=>{
      if(event.target.closest('[data-directory-back]')&&history.state?.hazzardDirectoryBack){event.preventDefault();history.back();return;}
      if(!event.target.closest('[data-review-back]'))return;
      if(history.state?.hazzardPracticeLaunch){event.preventDefault();history.back();return;}
      const previous=history.state?.hazzardPreviousURL||document.referrer;if(!previous)return;
      const from=new URL(previous,location.href);
      if(from.origin===location.origin&&from.pathname===location.pathname&&history.length>1){event.preventDefault();history.back();}
    });
    function reviewDisplayPosition(){
      const list=visible();
      if(todayMode){
         const rvId=todayActive;
        if(rvId){const idx=list.findIndex(q=>q.id===currentId(rvId));if(idx>=0)return idx;}
        const firstUnchecked=list.findIndex(q=>!stateFor(q).checked);
        return firstUnchecked<0?list.length:firstUnchecked;
      }
      const remaining=new Set(reviewBatch.ids.slice(reviewBatch.position).map(currentId).filter(id=>!reviewBatch.answers[id]?.checked));
      const index=list.findIndex(q=>remaining.has(q.id));
      return index<0?list.length:index;
    }
    function rememberReviewPosition(index){
       if(todayMode&&!bonusMode)return;
       reviewBatch.position=Math.max(0,index);rememberReviewBatch();
    }
    listen(document,'keydown',e=>{
      if(e.key==='Escape'&&paperConfirm&&!host.hidden&&host.getClientRects().length&&!document.querySelector('dialog[open]')){
        e.preventDefault();e.stopPropagation();
        const restore=paperConfirmTrigger||(paperConfirm==='leave'?'leave-ask':'end-paper');
        paperConfirm=null;paperConfirmTrigger=null;render();
        host.querySelector('[data-mcq="'+restore+'"]')?.focus({preventScroll:true});
        return;
      }
      if(host.hidden||!host.getClientRects().length||paperConfirm||e.repeat||e.altKey||e.ctrlKey||e.metaKey||e.target.closest('input,textarea,select,[contenteditable]:not([contenteditable="false"])')||document.querySelector('dialog[open]'))return;
      const index='12345'.indexOf(e.key),letter='\u05d0\u05d1\u05d2\u05d3\u05d4'.indexOf(e.key),choiceIdx=Math.max(index,letter);
      const arrow=!e.target.closest('.mcq-lab-scroll,.table-scroll');
      const action=e.key.toLowerCase()==='u'?'review-later':e.key.toLowerCase()==='n'||(arrow&&e.key==='ArrowRight')||(e.key==='Enter'&&!e.target.closest('a,button:enabled,summary'))?'next':e.key.toLowerCase()==='p'||(arrow&&e.key==='ArrowLeft')?'prev':null;
      const button=choiceIdx>=0?host.querySelectorAll('.mcq-options [data-option]')[choiceIdx]:action==='review-later'?host.querySelector('[data-review-later]'):action?host.querySelector('[data-mcq="'+action+'"]'):null;
      if(button&&!button.disabled&&button.getClientRects().length){e.preventDefault();button.click();}
    });
    // One redraw asks for the visible list several times (the question, the answered count, the saved place).
    // It is filtered and shuffled once per redraw; nothing outside a redraw reuses a list.
    let redrawLists=null;
    const bankLists=new Map();
    function visible(includeHidden=false,includeAnswered=false){
      if(!redrawLists)return visibleNow(includeHidden,includeAnswered);
      const key=(includeHidden?1:0)+(includeAnswered?2:0);
      if(!redrawLists.has(key))redrawLists.set(key,visibleNow(includeHidden,includeAnswered));
      return redrawLists.get(key);
    }
    function visibleNow(includeHidden,includeAnswered){
      if(directoryRows)return directoryRows;
      const badFlags=badItems();
      const allowed=q=>(!badFlags[currentId(q.id)]?.bad||hiddenTarget===q.id&&!savedOnly&&!savedView&&!flagsView&&!missedOnly&&!reviewMode&&!mockMode)&&(includeHidden||!standoutHidden(q.id));
      if(reviewMode){
        const byId=new Map(items.map(q=>[q.id,q]));
        const dueQs=(reviewBatch?.ids||[]).map(id=>byId.get(currentId(id))).filter(q=>q&&!q.retired&&!excluded(q.id)&&allowed(q));
        if(!todayMode)return dueQs;
        const seen=new Set(dueQs.map(q=>q.id)),newQs=[];
        for(const id of todayNewIds){
          const q=byId.get(currentId(id));
          if(q&&!seen.has(q.id)&&!q.retired&&!excluded(q.id)&&allowed(q)){seen.add(q.id);newQs.push(q);}
        }
        return [...dueQs,...newQs];
      }
      if(mockMode){const byId=new Map(items.map(q=>[q.id,q]));return paper?paper.ids.map(id=>byId.get(currentId(id))).filter(q=>q&&!q.retired&&!excluded(q.id)&&allowed(q)&&testEligible(q,paper.track)&&!flagged(q,'mock')&&!dismissed.has(q.id)):[];}
      if(missedOnly&&missedIds===null)missedIds=new Set(items.filter(q=>{const s=HazzardChanged.priorAnswer(q,answers.get(q.id));return s?.checked&&!q.accepted.includes(s.selected);}).map(q=>q.id));
      if(sessionIds!==null){
        const byId=new Map(items.map(q=>[q.id,q]));
        return sessionIds.map(id=>byId.get(currentId(id))).filter(q=>q&&!q.retired&&!excluded(q.id)&&(!quickIds||quickIds.has(q.id)));
      }
      if(savedOnly){
        const saved=readSaved();
        const review=HazzardReview.read().items;
        const list=items.filter(q=>isSaved(currentId(q.id),saved.questions,review)&&!q.retired&&!retired(q.id)&&!excluded(q.id)&&!badFlags[currentId(q.id)]?.bad&&(includeHidden||!standoutHidden(q.id)));
        return sort==='shuffled'?shuffledBank(list,seed,false):list.sort((a,b)=>Number(generated(a))-Number(generated(b))||a.t.localeCompare(b.t)||a.topic-b.topic||a.sourceIndex-b.sourceIndex);
      }
      // Everything the bank's filter, order and shuffle depend on. A tap that changes none of it reuses the list
      // instead of filtering and shuffling the whole bank again (about half a second a tap on a mid-range phone).
      const stamp=JSON.stringify([includeHidden,includeAnswered,sitting,track,filter,year,level,topic,sessionTopics,sort,seed,preferredVariant,hiddenTarget,missedOnly,savedView,flagsView,quick,includeStandout,badFlags,personal.flags,systemPrefs.flags,[...dismissed]]);
      const parts=[items,items.length,quickIds,quickIds?.size,answeredIds,answeredIds.size,missedIds,missedIds?.size,lawIds,articleIds];
      const kept=bankLists.get(stamp),reuse=!!kept&&kept.parts.every((part,i)=>part===parts[i]);
      if(reuse&&!window.HazzardCheckLists)return kept.list;
      const list=bankList(includeAnswered,allowed);
      // Self-check used by the release proof: with window.HazzardCheckLists set, a reused list is compared with a fresh one.
      if(reuse&&(list.length!==kept.list.length||list.some((q,i)=>q!==kept.list[i])))console.error('Cached questions differ from a fresh list');
      if(bankLists.size>3)bankLists.clear();
      bankLists.set(stamp,{parts,list});
      return list;
    }
    function bankList(includeAnswered,allowed){
      let list=items.filter(q=>(!sitting||q.t===sitting)&&(!quickIds||quickIds.has(q.id))&&matchesTrack(q)&&!q.retired&&!excluded(q.id)&&allowed(q)&&!dismissed.has(q.id)&&(filter==='all'||filter==='law'&&lawIds.has(q.id)||filter==='articles'&&articleIds.has(q.id)||filter==='drill'&&drillTier(q)||q.kind===filter)&&(filter==='all'||!flagged(q,'source:'+(filter==='drill'?'practice':filter)))&&(!['law','articles'].includes(filter)||!topicsHidden(q))&&(chapter!=='law'||!flagged(q,'source:law')&&(!q.law||!topicsHidden(q)))&&(bankMode||!flagged(q,'chapter:'+chapter))&&matchesYear(q,year)&&(bankMode||matchesLevel(q,level))&&topicMatches(q)&&(!missedOnly||missedIds.has(q.id)));
      if(ordinaryShuffled()&&!includeAnswered)list=list.filter(q=>!answeredIds.has(currentId(q.id)));
      if(sitting)return list.sort((a,b)=>(a.examNumber-b.examNumber)||(a.sourceIndex-b.sourceIndex));
      if(bankMode&&sort==='shuffled'){
        const ordered=shuffledBank(list,seed,filter==='law');
        return ordinaryShuffled()&&!includeAnswered?onePerDecision(ordered,preferredVariant):ordered;
      }
      if(bankMode)list.sort((a,b)=>Number(generated(a))-Number(generated(b))||(filter==='law'?(a.kind!=='past')-(b.kind!=='past'):0)||(sort==='topic'?(topics[a.topic]||'').localeCompare(topics[b.topic]||'')||a.t.localeCompare(b.t)||a.sourceIndex-b.sourceIndex:a.t.localeCompare(b.t)||a.topic-b.topic||a.sourceIndex-b.sourceIndex));
      if(!bankMode)list.sort((a,b)=>Number(generated(a))-Number(generated(b)));
      return list;
    }
    function selection(name,value,choices,label){return '<label>'+label+'<select data-select="'+name+'">'+choices.map(([v,text])=>'<option value="'+escape(v)+'" '+(String(v)===value?'selected':'')+'>'+escape(text)+'</option>').join('')+'</select></label>';}
    let sessionTopics=null;
    // Imported pack topics sit outside the built-in categories: one group of their own, only on a device with a pack.
    function topicMatches(q){
      const selected=sessionTopics||topicChoicesOf(topic);
      return !selected.length||selected.some(id=>id==='law'?lawIds.has(q.id):
        id==='articles'?articleIds.has(q.id):membership(q).includes(Number(id))&&!flagged(q,'topic:'+id));
    }
    function collectionName(){
      if(conceptsMode||conceptCardId)return 'Weak spots';
       if(todayMode)return overdueMode?'Overdue reviews':bonusMode?'Bonus practice':'Today';
      if(listTab||savedView)return 'Saved questions';
      if(flagsView)return 'Questions I reported';
      if(missedOnly)return 'Missed questions';
       if(savedOnly)return 'Saved questions';
       if(weakTopic)return params.get('weakTopics')||'Weak spots practice';
       if(askedSet)return askedTitle?'Asked in exams · '+askedTitle:'Asked in exams';
      if(practiceSetRun&&params.get('setTitle'))return params.get('setTitle').slice(0,120);
      if(retrySession&&params.get('from')==='tutor')return 'Tutor test';
       if(retrySession&&params.get('from')==='past-exam')return 'Past exam practice';
       if(retrySession&&params.get('from')==='missed')return 'Missed questions';
       if(retrySession)return params.has('weakTopic')||params.has('weakConcept')?'Weak spots practice':params.has('chapterMisses')?'Practice missed':'Today\u2019s mistakes';
      if(params.has('weakDrill'))return 'Weak-topic drill';
      return reviewMode?'Review':'Questions';
    }
    const storageAlertHTML=()=>storageError?'<p role="alert">'+escape(storageError)+'</p>'+((pending.size||paperPending)?'<button type="button" data-mcq="save">Save again</button>':''):'';
    const statusBanners=(reviewLink=true)=>(flagToast?'<div class="mcq-flag-toast" role="status"><span>'+escape(flagToast.message)+'</span>'+(flagToast.id?'<button data-undo-flag="'+flagToast.id+'">Undo</button>':'')+'</div>':'')+(notice?'<p class="meta" role="status">'+escape(notice)+(reviewLink?' <a href="?chapter=bank#flags">Questions I reported</a>':'')+'</p>':'');
     function header(list){
       if(listTab||flagsView||conceptsMode||conceptCardId)return storageAlertHTML()+statusBanners(false);
        if(directoryRun)return storageAlertHTML();
      if(mockMode&&paper){
        if(paper.finished){
          if(!reviewingPaper)return storageAlertHTML()+statusBanners();
          const answered=list.filter(q=>stateFor(q).checked).length,missing=paper.ids.length-list.length;
          return storageAlertHTML()+'<h1 class="practice-sr-title">Test answers</h1><div class="paper-progress"><strong>'+(paper.retry?'Retry · ':'')+'Question '+(position+1)+' of '+list.length+'</strong><span>'+answered+' answered</span></div>'+
          (missing?'<p class="meta">'+missing+' saved questions are unavailable.</p>':'')+
          '<div class="mock-paper-tools" style="display:flex;flex-wrap:wrap;gap:8px;margin-block:4px"><button class="quiet" data-mcq="paper-score">Back to result</button><button class="quiet" data-mcq="builder">Create another test</button></div>'+statusBanners();
        }
        const answered=list.filter(q=>stateFor(q).checked).length,missing=paper.ids.length-list.length;
        const timed=timedRun();if(!timed&&paperConfirm==='leave')paperConfirm=null;
        return storageAlertHTML()+'<h1 class="practice-sr-title">Practice exam</h1><div class="paper-progress"><strong>'+(paper.retry?'Retry · ':'')+'Question '+(position+1)+' of '+list.length+'</strong><span>'+answered+' answered</span>'+(timed?'<span class="mock-clock" data-mock-clock role="timer" aria-label="Time remaining">'+HazzardPlan.clock(timeLeft())+' left</span>':'')+'</div>'+
           (missing?'<p class="meta">'+missing+' saved questions are unavailable.</p>':'')+(timed?'<div class="mock-paper-tools"><button class="quiet" data-mcq="leave-ask" data-sim="exit" aria-label="Pause and leave" aria-expanded="'+(paperConfirm==='leave')+'">Pause</button></div>':'')+
           '<button class="quiet" data-mcq="end-paper" aria-label="Submit test" aria-expanded="'+(paperConfirm==='end')+'">Submit</button>'+
            (paperConfirm?'<dialog class="sim-confirm sim-submit-sheet" aria-labelledby="test-confirm-title">'+(paperConfirm==='leave'?'<h2 id="test-confirm-title">Pause this test?</h2><p>Your answers and remaining time will be saved.</p><div class="sim-leave-actions"><button class="primary" data-mcq="leave-paper">Pause and leave</button>':'<h2 id="test-confirm-title">Submit test?</h2><p>'+ (list.length-answered)+' unanswered.</p><div class="sim-leave-actions"><button class="primary" data-mcq="finish-paper">Submit test</button>')+'<button data-mcq="keep-paper" autofocus>Continue test</button></div></dialog>':'')+statusBanners();
      }
      if(reviewMode){
        const progress=todayMode&&!bonusMode&&loaded?publishTodayProgress(items):{done:list.filter(q=>stateFor(q).checked).length,total:list.length};
        const {done,total}=progress;
        const reset=showTodayReset()&&!todayResetConfirm?todayResetLink:'';
        const confirm=showTodayReset()&&todayResetConfirm
          ? '<div class="today-reset"><span id="today-reset-note">Draw a new set? Answers stay saved.</span> <button type="button" data-mcq="today-reset-confirm" aria-describedby="today-reset-note">Start again</button> <button type="button" data-mcq="today-reset-cancel">Cancel</button></div>' : '';
         return storageAlertHTML()+'<div class="review-session"><h1 class="practice-sr-title">'+collectionName()+'</h1>'+
           (total?'<div class="review-progress"><progress max="'+total+'" value="'+done+'" aria-label="Questions answered"></progress><button type="button" class="question-counter" data-mcq="navigate" aria-label="'+questionListName(done,total)+'">'+HazzardIcon('list')+'<span>'+questionListLabel(done,total)+'</span></button>'+reset+'</div>':reset)+confirm+
           (todayMode&&!bonusMode?HazzardMCQ.overdueLine(progress.overdue):'')+'</div>'+
          statusBanners(false);
      }
      if((directoryPick||bankMode&&params.has('q'))&&!flagsView&&!savedView&&!missedOnly&&!specialScope()){
        return storageAlertHTML()+(chapter==='law'?'<p class="meta mcq-law-note">Israeli law: past-exam items and Israeli-law practice are the target; Hazzard practice items use US law.</p>':'')+statusBanners();
      }
      if(bankMode||!mockMode)return storageAlertHTML()+statusBanners();
      let html=storageAlertHTML();
      html+=statusBanners();
      return html;
    }
    function score(list){
      const scoredList=list.filter(isScoredMockQuestion),total=scoredList.length,unscored=list.length-total;
      const correct=scoredList.filter(q=>{const s=stateFor(q),acc=q.accepted||[q.c];return s.checked&&acc.includes(s.selected);}).length;
      const answered=scoredList.filter(q=>stateFor(q).checked).length;
      const pct=total?Math.round(100*correct/total):0,missedCount=total-correct;
      const groups=new Map();
      const questions=list.map((q,i)=>{
        const answer=stateFor(q),scored=isScoredMockQuestion(q),right=scored&&answer.checked&&(q.accepted||[q.c]).includes(answer.selected);
        const title=chapterLabel(q,chapterTitles)||'Other questions',id=String(q.chapter||'');
        if(scored){
          const g=groups.get(id)||{title,id,total:0,right:0};g.total++;if(right)g.right++;groups.set(id,g);
        }
        const status=!scored?'Unscored':!answer.checked?'Unanswered':right?'Correct':'Incorrect';
        return '<li><button data-mcq="review" data-review-position="'+i+'"><span>'+(!scored?'–':!answer.checked?'○':right?'✓':'✕')+' Q'+(i+1)+'</span> '+escape(title)+'<small>'+status+'</small></button></li>';
      }).join('');
      const chapters=[...groups.values()].sort((a,b)=>a.right/a.total-b.right/b.total||a.title.localeCompare(b.title)).map(g=>{
        const url=/^\d+$/.test(g.id)||g.id==='law'?'?chapter='+g.id+'s&amp;focus=revision':g.id==='articles'?'?chapter=articles':'';
        return '<li><span>'+escape(g.title)+' · '+g.right+'/'+g.total+'</span>'+(url?'<a href="'+url+'">Quick revision</a>':'')+'</li>';
      }).join('');
      // A timed test's time taken is the time its clock ran (pauses excluded, never more than its limit), the same clock as
      // its time left; an untimed test's is the time from start to finish.
      const clock=HazzardPlan.timer(),timed=clock&&clock.paperId===HazzardPlan.paperId(paper.ids)&&clock.start>=paper.startedAt-60000;
      const taken=timed?Math.min(clock.limit,((clock.pausedAt||paper.finishedAt)-clock.start)/1000):(paper.finishedAt-paper.startedAt)/1000;
      const elapsed=paper.startedAt&&paper.finishedAt?'<p>Time taken · '+HazzardPlan.clock(Math.max(0,Math.round(taken)))+'</p>':'';
       return '<section class="mcq-score practice-result"><h1 class="practice-sr-title">Test result</h1><h2>Your score</h2><p class="mcq-score-value">'+correct+' / '+total+'</p><p>'+pct+'% correct · '+(answered-correct)+' incorrect · '+(total-answered)+' unanswered</p>'+elapsed+(unscored?'<p class="meta">'+unscored+' annulled official '+(unscored===1?'question was':'questions were')+' not scored and remain'+(unscored===1?'s':'')+' available in Review answers.</p>':'')+'<div class="practice-result-actions"><button class="primary" data-mcq="review">Review answers</button><button data-mcq="retry-missed" '+(missedCount===0?'disabled':'')+'>'+(answered===total?'Retry missed':'Retry missed or unanswered')+' ('+missedCount+')</button><button data-mcq="builder">Create another test</button></div></section><section class="result-details"><h2>By chapter</h2><ul>'+chapters+'</ul><h2>Questions</h2><ol>'+questions+'</ol></section>';
    }

    let bodyTurn=0,bankStemsLoaded=false,paperConfirm=null;
    // Timed papers keep answers hidden until the paper ends; the clock lives in the study-plan store.
    function timeLeft(){const t=HazzardPlan.timer();return t?t.limit-((t.pausedAt||Date.now())-t.start)/1000:0;}
    function expiredTimedPaper(){if(!mockMode||!paper||paper.finished)return false;const t=HazzardPlan.timer();return !!t&&t.paperId===HazzardPlan.paperId(paper.ids)&&!t.done&&timeLeft()<=0;}
    function timedRun(){if(!mockMode||!paper||paper.finished)return false;const t=HazzardPlan.timer();return !!t&&t.paperId===HazzardPlan.paperId(paper.ids)&&!t.done&&timeLeft()>0;}
    let finishError='';
    function currentTimedPaper(){
      const stored=readPaper()?.paper;
      if(!stored||stored.ids.length!==paper.ids.length||stored.ids.some((id,i)=>id!==paper.ids[i]))throw Error('The saved paper changed. Reopen Create a test.');
      return {...stored,answers:mergePaperAnswers(paper.answers,stored.answers)};
    }
    function saveTimedChoice(q,change){
      try{
        if(HazzardStorage.blockedKeys().includes(PAPER_KEY))throw Error('Restore the saved paper before editing it.');
        const draft=currentTimedPaper();
        if(draft.finished){paper=draft;return;}
        const id=paperId(q),previous=draft.answers[id]||empty(),at=Math.max(Date.now(),(previous.at||0)+1);
        draft.answers[id]={...previous,...change,at};
        draft.position=position;draft.at=at;
        HazzardStorage.setItem(PAPER_KEY,JSON.stringify({version:1,settings,paper:draft,at}));
        paper=draft;paperPending=false;storageError='';
        return true;
      }catch(error){
        HazzardHealth.error('answer save',error);
        storageError='This change could not be saved. '+HazzardHealth.plain(error,'Try again.');
        return false;
      }
    }
    function finishTimed(shouldRender=true){
      if(!paper||paper.finished)return;
      const written=[];
      try{
        const blocked=HazzardStorage.blockedKeys();
        if([KEY,HazzardReview.KEY,LOG_KEY,PAPER_KEY].some(key=>blocked.includes(key)))throw Error('Restore the unreadable study data before finishing.');
        const draft=currentTimedPaper();
        if(!draft.finished){
          const baseStore=readStore(false),previousAnswers=currentAnswers(baseStore.answers),review=HazzardReview.read();
          const history=rawValue(LOG_KEY,validLog,emptyLog),attempts=emptyLog(),grades={};
          const byId=new Map(items.map(q=>[q.id,q]));
          for(const [rawId,state] of Object.entries(draft.answers)){
            const id=currentId(rawId),q=byId.get(id);
            if(!q||!state.checked)continue;
            const prior=HazzardChanged.priorAnswer(q,state);
            if(!prior.checked)continue;
            const prevAns=previousAnswers[id],at=Math.max(Date.now(),(prevAns?.at||0)+1,state.at+1);
            const grade=prior.previouslyMissed?state:{selected:prior.selected,checked:true,at};
            grades[id]=grade;draft.answers[rawId]=grade;
            if(!isScoredMockQuestion(q))continue;
            const prevRev=HazzardReview.withGradeTime(review.items[id],prevAns),correct=(q.accepted||[q.c]).includes(prior.selected);
            const unsure=!!prevRev?.unsure;
            review.items[id]=HazzardReview.result(prevRev,{correct,unsure},at);
            const log=logAction(q,'answer',crypto.randomUUID(),at);
            if(!log)throw Error('Attempt history unavailable.');
            log.entry[1]=correct?'c':'w';
            (attempts.items[id]||=[]).push(log.entry);
          }
          // Publish the paper only after its grades, review dates and attempts all reach storage.
          function write(key,value){
            const prior=localStorage.getItem(key);
            HazzardStorage.setItem(key,JSON.stringify(value));
            written.push([key,prior]);
          }
          if(Object.keys(grades).length)write(KEY,mergeStore(baseStore,{version:1,answers:grades}));
          if(Object.keys(attempts.items).length){
            write(HazzardReview.KEY,review);
            write(LOG_KEY,mergeLog(history,attempts));
          }
          draft.finished=true;draft.position=position;draft.finishedAt=draft.at=Date.now();
          write(PAPER_KEY,{version:1,settings,paper:draft,at:draft.at});
          for(const [id,state] of Object.entries(grades))answers.set(id,state);
          dispatchEvent(new Event('hazzard-review-change'));
        }
        paper=draft;paperPending=false;finishError='';storageError='';
        try{HazzardPlan.stopTimer(HazzardPlan.paperId(paper.ids));}catch{}
        reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;lastAnswer=null;
        try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}
      }catch(error){
        if(written.length)rollbackAnswer(written.reverse(),error);else HazzardHealth.error('finish paper',error);
        finishError='The paper could not be finished. '+HazzardHealth.plain(error,'Try again.');
      }
      if(shouldRender){render();host.scrollTop=0;}
    }
    const previousDraft=mockMode?HazzardScreenResume.get('test-builder')||{}:{};
    const chosenFilters=mockMode?HazzardScreenResume.get('questions:bank')||previousDraft:null;
    const draft={
       ...(mockMode?HazzardPracticeDirectory.filterState(params,chosenFilters):{}),
      length:previousDraft.length||20,
      scroll:previousDraft.scroll||0
    };
    const testTrack='both';
     let poolTerm='',searchTurn=0;
    function rememberBuilder(){
      draft.scroll=host.scrollTop;HazzardScreenResume.set('test-builder',draft);
    }
    const isScoredMockQuestion=q=>testEligible(q,paper?.track)&&!isAnnulledOfficial(q);
    const atErrorNote=q=>!!failedNotes.get(q.id)||bankMode&&params.get('errorNote')==='1'&&params.get('q')===q.id&&!!HazzardPlan.errorFor(q.id);
    function attachUnavailableExplanation(q){
      if(!q?.explanation)return false;
      const hasMarks=Boolean(arrivalId)||!!window.HazzardAnswerHighlights?.items().some(m=>m.questionId===q.id);
      if(!hasMarks&&!params.get('savedTable')?.startsWith('table-'))return false;
      const wrap=host.querySelector('[data-unavailable-question] .mcq-question')||host.querySelector('[data-unavailable-question]');
      if(!wrap)return false;
      const script=questionScript(q),order=q.o.map((_,i)=>i),targets=resolveReadingTargets(q);
      const section=document.createElement('section');
      section.className='mcq-explanation';section.dir='auto';section.lang=questionScript({q:q.explanation}).lang;
      section.innerHTML='<div class="mcq-mixed" dir="auto">'+explanationHTML(q,order)+'</div>'+explanationReviewHTML(q);
      const backLink=wrap.querySelector(':scope > a[href]');
      if(backLink)backLink.before(section);else wrap.append(section);
      section.insertAdjacentHTML('afterend',citationHTML(q));
      sourceLine(wrap,targets);
      answerOverview(section,q,order);
      summaryPassage(section,targets?.studyHref);
      window.HazzardAnswerHighlights?.attach(section,q,order);
      window.HazzardTables?.question(wrap,q);
      const selector=arrivalId?'[data-answer-highlight="'+CSS.escape(arrivalId)+'"]':'[data-answer-highlight]';
      const mark=section.querySelector(selector);
      if(mark&&!arrivalShown){
        arrivalShown=true;
        requestAnimationFrame(()=>{
          if(!mark.isConnected)return;revealAnswerMark(mark);mark.scrollIntoView({block:'center'});mark.classList.add('notebook-arrival-fallback');
          setTimeout(()=>mark.classList.remove('notebook-arrival-fallback'),1400);
        });
      }
      return true;
    }
    function render(bodyOnly=false){
      if(bodyOnly!=='answer')host.classList.remove('question-run');
      redrawLists=new Map();
      try{redraw(bodyOnly);}finally{redrawLists=null;}
    }
    function redraw(bodyOnly){
      if(lifetime.signal.aborted)return;
      const previousQuestionId=displayedQuestionId;
      const answerOnly=bodyOnly==='answer'&&host.classList.contains('question-run')&&
        !paperConfirm&&!storageError&&!host.querySelector('.mcq-page > p[role="alert"]');
      displayedQuestionId=null; // Loading, lists and the builder are not question entries.
      let failedEditor=null;
      if(notes.dirty&&!flushErrorRule()){
        // Keep a quota-failed editor through a redraw of this question only.
        failedEditor=notes.dirty.closest('[data-error-log]');
        notes.dirty=null;
      }
      // A timed test this page did not start or resume, still running, was left without its pause reaching storage (the
      // system closed the app before Chrome saved the hide-time write): it pauses at its last saved moment, so the time
      // away is not counted and the time left matches the answers kept.
      if(loaded&&mockMode&&paper&&!paper.finished&&HazzardMCQView.liveTimer!==HazzardPlan.paperId(paper.ids)){
        const t=HazzardPlan.timer(),at=Math.min(Math.max(Number(paper.at)||0,Number(t?.at)||0)||Date.now(),Date.now());
        if(t&&t.paperId===HazzardPlan.paperId(paper.ids)&&!t.done&&!t.pausedAt&&t.limit-(at-t.start)/1000>0)HazzardPlan.pauseTimer(t.paperId,true,at);
      }
      if(loaded&&expiredTimedPaper()&&!finishError)finishTimed(false);
      if(mockMode&&finishError){
        host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><h1>Practice exam</h1><p role="alert">'+escape(finishError)+'</p><button data-mcq="retry-finish">Retry finishing paper</button></div>';
        return;
      }
      if(hiddenTarget && standoutHidden(hiddenTarget)){
        const hidden=items.find(q=>q.id===hiddenTarget);
        if(hidden){
          if(!HazzardQuestionData.ready(hidden)){
            host.innerHTML='<div class="mcq-page"><p role="status">Loading question...</p></div>';
            const waitTurn=++bodyTurn;
            HazzardQuestionData.hydrate([hidden]).then(()=>{if(waitTurn===bodyTurn&&!lifetime.signal.aborted)render();}).catch(()=>{});
            return;
          }
          host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Hidden practice question</h1><p role="note">This question is excluded from practice.</p><p class="mcq-stem" dir="auto">'+stemHTML(hidden)+'</p><a href="?practice=1">Open Practice</a></div>';
          attachUnavailableExplanation(hidden);
          return;
        }
      }
      if(browsing){directoryRemember?.refresh();return;}
      const turn=++bodyTurn;
      window.HazzardAnswerHighlights?.attach(null);
      recoveringPlace ||= HazzardStorage.blocked(PLACE_KEY);
      requestAnimationFrame(savePracticePlace);
      // A running timed paper behaves like Exam simulation: exam chrome and the router's leave prompt.
      // A paused timed test (Pause and leave, or the app left while it ran) shows its paused state until Resume.
      const pausedTest=mockMode&&!building&&!!paper&&!paper.finished&&timedRun()&&!!HazzardPlan.timer()?.pausedAt;
      if(mockMode)host.toggleAttribute('data-timed-paper',!building&&timedRun());
      if(mockMode&&building){syncCompanionMetadata(null);if(controller.active)onHeader?.('Create a test',false);renderBuilder();
         if(draft.scroll)host.scrollTop=draft.scroll;
         return;
       }
      const list=listTab||conceptsMode||conceptCardId?[]:visible();position=Math.min(position,fixedPractice?list.length:Math.max(0,list.length-1));const q=list[position];
      const searchable=listTab||conceptsMode||conceptCardId?false:savedView?Object.values(readSaved().questions).some(record=>record.saved):flagsView?flagCount()>0:!!list.length;
        if(controller.active)onHeader?.(bankMode?collectionName():mockMode?(paper?.finished?(reviewingPaper?'Test answers':'Test result'):timedRun()?'Timed test':'Tutor test'):null,loaded&&!weakTopic&&!reviewMode&&!conceptsMode&&!conceptCardId&&!paper?.finished&&!timedRun()&&searchable);
      if(pausedTest){
        host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><div class="timed-paused" role="status"><h1>Test paused</h1>'+
          '<p>'+(paper.retry?'Retry · ':'')+'Question '+(position+1)+' of '+list.length+' · '+list.filter(item=>stateFor(item).checked).length+' answered · <span data-mock-clock>'+HazzardPlan.clock(timeLeft())+' left</span></p>'+
          '<p class="meta">The clock stopped when you left. Your answers are saved.</p><button class="primary" type="button" data-mcq="resume-timed">Resume</button></div></div>';
        return;
      }
      const keepQuestion=answerOnly&&q?.id===previousQuestionId;
      if(bodyOnly!==true&&!keepQuestion){
       host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page">'+header(list)+'<div class="mcq-question"></div></div>';
       const confirm=host.querySelector('dialog.sim-submit-sheet');
       if(confirm){
         confirm.addEventListener('cancel',event=>{event.preventDefault();confirm.querySelector('[data-mcq="keep-paper"]').click();});
         confirm.showModal();
       }
      filtersObserver.disconnect();const sticky=host.querySelector('nav.mcq-filters');if(sticky)filtersObserver.observe(sticky);
      }
      const content=host.querySelector('.mcq-question');
       if(conceptsMode){HazzardRouter.go('?stats=1#weak-spots',{replace:true});return;}
       if(conceptCardId){
        syncCompanionMetadata(null);
        content.innerHTML='<p role="status">Loading weak concepts…</p>';
         const renderTarget=()=>HazzardMistakeCards.renderCard(content,conceptCardId);
        Promise.resolve(window.HazzardMistakeCards?null:window.HazzardLoadScript?.('js/mistake-cards.js'))
          .then(()=>window.HazzardMistakeCards.load())
          .then(()=>{if(turn===bodyTurn&&!lifetime.signal.aborted)renderTarget();})
          .catch(error=>{if(turn===bodyTurn&&!lifetime.signal.aborted)content.innerHTML='<p role="alert">'+escape(HazzardHealth.plain(error,'Weak concepts could not be loaded. Reconnect and try again.'))+'</p><button type="button" data-mcq="retry-body">Try again</button>';});
        return;
      }
      if(bankMode&&!reviewMode&&(listTab||savedView||flagsView)&&!bankStemsLoaded){
        syncCompanionMetadata(null);
        content.innerHTML='<p role="status">Loading saved question text…</p>';
        HazzardQuestionData.catalog().then(catalog=>{
          if(turn!==bodyTurn||lifetime.signal.aborted)return;
          items=catalog;bankStemsLoaded=true;render(true);
        }).catch(error=>{
          if(turn===bodyTurn)content.innerHTML='<p role="alert">'+escape(HazzardHealth.plain(error,'This question could not be opened. Reload the reader and try again.'))+'</p><button data-mcq="retry-body">Try again</button>';
        });
        return;
      }
       if(listTab||!reviewMode&&bankMode&&savedView){
         syncCompanionMetadata(null);
         const rows=collectionRows();
         content.innerHTML=savedList(rows);
         renderCollectionRows(content,rows);return;
       }
      if(!reviewMode&&bankMode&&flagsView){syncCompanionMetadata(null);content.innerHTML=flagsList();return;}
      if(setAllAnswered){
        syncCompanionMetadata(null);
        const n=setPool.length.toLocaleString('en-GB');
        content.innerHTML='<div class="practice-result"><h2>All answered</h2><p class="meta">'+n+(setPool.length===1?' question':' questions')+' · all answered</p><div class="practice-result-actions"><button type="button" class="primary" data-mcq="redo-set">All answered · Redo these</button></div></div>';
        mountQuestionControls(host);
        return;
      }
      if(fixedPractice&&!listTab&&!conceptsMode&&!conceptCardId&&(!q&&(reviewMode||list.length))){
        syncCompanionMetadata(null);
        const moreDue=reviewMode&&list.length?(officialReview?HazzardReview.officialDue(items):HazzardReview.catalogDue(items)).length:0;
         const moreBtn=moreDue>0?'<button type="button"'+(todayMode?'':' class="primary"')+' data-mcq="review-more">'+(todayMode?'Bonus practice':'Review more')+' ('+Math.min(HazzardReview.dailySize(),moreDue)+')</button> ':'';
         let nextNote='',mistakesBtn='';
        if(reviewMode&&moreDue===0){
          const nextDue=HazzardReview.nextDueDate(items,officialReview);
          if(nextDue){
            const tomorrow=HazzardReview.plus(HazzardReview.day(),1);
            const label=nextDue===tomorrow?'tomorrow':nextDue.slice(8,10)+'.'+nextDue.slice(5,7)+'.'+nextDue.slice(0,4);
            nextNote='<p class="meta">Next scheduled review: '+label+'.</p>';
          }
        }
        // A directory list can be long and partly answered: its result counts the questions answered.
        const scored=directoryPick?list.filter(q=>stateFor(q).checked):list;
        const missed=practiceMisses(scored);
        if(missed.length){
          mistakesBtn='<button type="button"'+(todayMode?'':' class="primary"')+' data-mcq="review-todays-mistakes">Review mistakes ('+missed.length+')</button> ';
        }
         const emptyHeading=todayMode?(overdueMode?'Overdue reviews cleared':bonusMode?'Bonus practice complete':'Today questions complete'):weakTopic?'Weak spots practice complete':!list.length?'Nothing due today':reviewMode?'Review complete':'Questions complete';
         const score=scored.length?'<p class="mcq-score-value">'+(scored.length-missed.length)+' / '+scored.length+' right first time</p>':'';
         const misses=missed.length?'<h3 class="practice-missed-heading">Missed</h3><ul class="practice-missed-list" aria-label="Questions missed"></ul>':'';
         // Prev stays where it always is: the Prev/Next bar.
         const bar=list.length?'<div class="mcq-actions"><button class="mcq-pill" data-mcq="prev">Prev</button><button class="mcq-pill" data-mcq="next" disabled>Next</button></div>':'';
         content.innerHTML='<div class="practice-result'+(todayMode?' today-complete':'')+'"><h2>'+emptyHeading+'</h2>'+score+nextNote+'<div class="practice-result-actions">'+moreBtn+mistakesBtn+'</div>'+misses+'</div>'+bar;
         const missList=content.querySelector('.practice-missed-list');
         if(missList){
           const showMisses=()=>{
             if(turn!==bodyTurn||!missList.isConnected||lifetime.signal.aborted)return;
             missList.innerHTML=missed.map(q=>{
               const script=questionScript(q),topic=topicName(topics[q.topic])||chapterLabel(q,chapterTitles)||sourceLabel(q);
               const stem=document.createElement('template');stem.innerHTML=q.q?stemHTML(q):'';
               return '<li><button type="button" data-mcq="practice-result-question" data-id="'+q.id+'"><span>'+escape(topic)+'</span><bdi dir="'+script.dir+'" lang="'+script.lang+'">'+escape(preview(stem.content.textContent.trim()||sourceLabel(q),150))+'</bdi></button></li>';
             }).join('');
           };
           if(missed.some(q=>!HazzardQuestionData.ready(q))){
             missList.innerHTML='<li role="status">Loading missed questions…</li>';
             HazzardQuestionData.hydrate(missed).then(showMisses).catch(error=>{
               if(turn!==bodyTurn||!missList.isConnected||lifetime.signal.aborted)return;
               missList.innerHTML='<li><p role="alert">'+escape(HazzardHealth.plain(error,'Missed questions could not be loaded.'))+'</p><button type="button" data-mcq="retry-body">Try again</button></li>';
             });
           }else showMisses();
         }
        if(todayMode){
          const next=document.createElement('a');next.className='primary';next.href='?tab=flashcards&order=due&daily=1';next.textContent='Continue today';
          content.querySelector('.practice-result-actions').prepend(next);
          Promise.all([HazzardLoadScript('js/flashcards.js'),HazzardLoadScript('js/memory-aids.js')]).then(()=>HazzardFlashcards.dailyCards()).then(ids=>{
            if(!next.isConnected)return;
            if(ids.length)next.textContent='Continue to flashcards ('+ids.length+')';
            else if(HazzardFlashcards.hookDue())next.textContent='Review memory hook';
            else{next.nextElementSibling?.classList.add('primary');next.remove();}
          }).catch(()=>{});
        }
        mountQuestionControls(host);
        return;
      }
       if(!q){syncCompanionMetadata(null);const canClear=bankMode&&(filter!=='all'||topic!=='all'||year.length||level.length||quick!=='all'||missedOnly||savedOnly||sessionTopics||skipAnswered);content.innerHTML='<p>'+(answeredHidden()?'All matching questions are answered. Choose Sort by Source or Topic to see them.':missedOnly&&!flagsView&&!savedView&&filter==='all'&&topic==='all'&&!year.length&&!level.length?'Nothing missed yet. Questions you answer wrong collect here.':savedOnly&&!savedCount()?'Nothing saved yet. Questions you save collect here.':'No questions match these filters.')+'</p>'+(canClear?'<button type="button" data-mcq="clear-filters">Clear filters</button>':'');return;}
      if(mockMode&&paper.finished&&!reviewingPaper){syncCompanionMetadata(null);content.innerHTML=score(list);return;}
      pinnedQuestionId=q.id;
      if(!HazzardQuestionData.ready(q)){
        // Hydrating the same question is still the same visit.
        if(previousQuestionId===q.id){displayedQuestionId=q.id;notes.dirty=failedEditor?.querySelector('[data-error-rule]')||null;}
        syncCompanionMetadata(null);
        content.innerHTML='<p role="status">Loading question...</p>';
        delete content.dataset.bankId;
        HazzardQuestionData.hydrate([q]).then(()=>{if(turn===bodyTurn&&content.isConnected){render(true);if(restoringView)restoreScroll(resumePlace||viewState());}}).catch(error=>{
          if(turn!==bodyTurn)return;
          content.innerHTML='<p role="alert">'+escape(HazzardHealth.plain(error,'This question could not be opened. Reload the reader and try again.'))+'</p><button data-mcq="retry-body">Try again</button>';
        });return;
      }
      if(q.officialReference)evidence.questions[q.id]=q.officialReference;
      const targets=resolveReadingTargets(q);
      const state=stateFor(q),accepted=q.accepted||[q.c],mockUnscored=mockMode&&!isScoredMockQuestion(q),correct=!mockUnscored&&state.checked&&accepted.includes(state.selected),script=questionScript(q),letters=script.letters,order=optionOrder(q,bankMode);
      const savedArrival=state.checked&&arrivalId&&window.HazzardAnswerHighlights.items().some(m=>m.id===arrivalId&&m.questionId===q.id);
      const paperReview=mockMode&&!!paper?.finished&&reviewingPaper;
      const shown=state.checked&&(paperReview||!timedRun());
      syncCompanionMetadata(shown?q:null);
      const lockOptions=paperReview||(state.checked&&!timedRun());
      const resultClass=mockUnscored?'':!state.checked?'wrong':correct?'correct':'wrong';
      const acceptedLabels=accepted.map(i=>letters[order.indexOf(i)]||String(order.indexOf(i)+1)).join(', ');
      const chosen=letters[order.indexOf(state.selected)];
      const resultMessage=(mockUnscored?'Not scored':!state.checked?'Unanswered':'You chose '+(chosen||'—'))+' · '+(accepted.length===1?'Correct answer: ':'Accepted answers: ')+acceptedLabels;
       const fixedSession=mockMode||directoryRun||sessionIds!==null||!!sitting||savedOnly||params.has('weakDrill');
       const numerator=(position+1).toLocaleString('en-GB'),denominator=list.length.toLocaleString('en-GB');
       const navigatorLabel=HazzardIcon('list')+'List'+(fixedSession?' · '+numerator+' / '+denominator:'');
       const navigatorName=fixedSession?'List, question '+numerator+' of '+denominator:'List';
       const meter=savedOnly?'<progress class="question-position" max="'+list.length+'" value="'+(position+1)+'" aria-label="Question position"></progress>':'';
        const navigator=reviewMode?'':weakTopic?'<span class="question-counter" aria-label="'+navigatorName+'">'+navigatorLabel+'</span>':meter+'<button type="button" class="question-counter" data-mcq="navigate" aria-label="'+navigatorName+'">'+navigatorLabel+'</button>';
        const shortSource=weakTopic&&q.kind==='past'&&q.examNumber&&/^\d{4}/.test(q.t)?q.t.slice(0,4)+' · Q'+q.examNumber:sourceLabel(q).replace(/ Q(?=\d+$)/,' · Q');
        const displayedChapter=weakTopic&&/^\d+$/.test(q.chapter)?'Ch. '+q.chapter:chapterLabel(q,chapterTitles);
        const nextDisabled=(!state.checked&&(reviewMode&&(!todayMode||bonusMode)||weakTopic&&position===list.length-1))||
          (!fixedPractice&&!mockMode&&nextPosition(list)<0);
      const answerOptions=()=>'<div class="mcq-options" role="group" aria-label="Answer options" dir="'+script.dir+'" lang="'+script.lang+'">'+order.map((i,display)=>'<div class="mcq-option-row'+(crossed.has(q.id,i)?' is-crossed':'')+'"><button class="mcq-option '+(state.checked&&state.selected===i?'selected ':'')+(shown&&accepted.includes(i)?'correct ':'')+(shown&&state.checked&&state.selected===i&&!accepted.includes(i)?'wrong':'')+'" data-option="'+i+'" aria-pressed="'+(state.checked&&state.selected===i)+'" aria-describedby="mcq-option-note-'+q.id+'-'+i+'" '+(lockOptions?'disabled':'')+'><span class="mcq-choice-id"><span class="mcq-letter" aria-hidden="true">'+(letters[display]||String(display+1))+'</span>'+(shown&&(accepted.includes(i)||(state.checked&&state.selected===i))?'<span class="mcq-answer-mark" aria-hidden="true">'+(accepted.includes(i)?'✓':'✕')+'</span>':'')+'</span><span class="mcq-option-note" id="mcq-option-note-'+q.id+'-'+i+'" hidden>Option '+(letters[display]||String(display+1))+(crossed.has(q.id,i)?', crossed out':'')+(shown&&accepted.includes(i)?(state.checked&&state.selected===i?', your choice, the answer':', the answer'):shown&&state.checked&&state.selected===i?', your choice, wrong':'')+'</span><span class="mcq-mixed" dir="auto" lang="'+questionScript({q:q.o[i]}).lang+'">'+rich(q.o[i])+'</span></button><button type="button" class="mcq-cross" title="Cross out or restore this option" data-cross="'+i+'" aria-pressed="'+crossed.has(q.id,i)+'" aria-label="'+(crossed.has(q.id,i)?'Restore':'Cross out')+' option '+(letters[display]||String(display+1))+'" '+(lockOptions?'hidden':'')+' ><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8"/><path d="M6.4 17.6 17.6 6.4"/></svg></button></div>').join('')+'</div>';
      const answerActions=()=>'<div class="mcq-actions"><button class="mcq-pill" data-mcq="prev" '+(position===0?'disabled':'')+'>Prev</button><button class="mcq-pill" data-mcq="next" '+(nextDisabled?'disabled':'')+'>'+((mockMode||weakTopic)&&position===list.length-1?(paperReview?'Back to score':'Finish'):'Next')+'</button></div>';
      const last=shown&&state.checked?lastTimes.get(q.id):null;
      const lastLine=last?'<p class="meta mcq-last-time" dir="ltr" lang="en">Last time: <bdi>'+(letters[order.indexOf(last.selected)]||'\u2014')+'</bdi> '+(accepted.includes(last.selected)?'\u2713':'\u2717')+' \u00b7 '+lastDay.format(last.at).replaceAll('/','.')+'</p>':'';
      // A list view shows the saved answer; Try again clears it for a new attempt.
      const tryAgain=shown&&state.checked&&!mockMode&&!reviewMode&&!freshSitting()&&!weakTopic?'<button type="button" class="mcq-pill" data-mcq="try-again">Try again</button>':'';
      const answerFeedback=(state.checked&&!host.classList.contains('mcq-bank')&&!mockMode&&!reviewMode?'<button class="mcq-pill" data-mcq="next-unanswered" '+(!list.some((other,i)=>i!==position&&!stateFor(other).checked)?'disabled':'')+'>Next unanswered</button>':'')+
        (shown?'<p class="mcq-result'+(resultClass?' '+resultClass:'')+'" dir="ltr" lang="en" role="status">'+resultMessage+'</p>'+lastLine+tryAgain+(q.kind==='past'&&order.some((n,i)=>n!==i)?'<p class="mcq-source-note mcq-official-order" dir="auto">'+(questionScript({q:q.explanation}).lang==='he'?'האפשרויות עורבבו. התשובה לפי הסדר המקורי: ':'Options shuffled. Official paper order: answer ')+accepted.map(i=>letters[i]).join(', ')+'</p>':'')+(q.label&&q.kind!=='past'?'<p class="mcq-source-note" data-answer-citation role="note">'+sourceHTML(sourceTitle(q.label),questionScript({q:q.explanation}).lang==='he')+'</p>':''):state.checked?'<p class="meta mcq-result-saved" role="status">Answer saved. You can change it until the paper ends.</p>':'')+((shown)?'<section class="mcq-explanation" dir="auto" lang="'+questionScript({q:q.explanation}).lang+'"><div class="mcq-mixed" dir="auto">'+explanationHTML(q,order)+'</div>'+explanationReviewHTML(q)+'</section>':'')+(shown?citationHTML(q):'');
      const pastNote=(q.label&&q.kind==='past'&&(!mockMode||shown)?'<p class="mcq-source-note" role="note" hidden>'+sourceHTML(sourceTitle(q.label),questionScript({q:q.explanation}).lang==='he')+'</p>':'');
      if(keepQuestion){
        if(reviewMode){
          const update=document.createElement('template');
          update.innerHTML=header(list);
          const next=update.content.querySelector('.review-session');
          const previous=host.querySelector('.review-session');
          if(previous&&next)previous.replaceWith(next);
        }
        if(mockMode){
          const count=host.querySelector('.paper-progress > span:not([data-mock-clock])');
          if(count)count.textContent=list.filter(item=>stateFor(item).checked).length+' answered';
        }
        if(pastNote&&!content.querySelector('.mcq-source-note[hidden]')){
          content.querySelector('.mcq-stem').insertAdjacentHTML('beforebegin',pastNote);
        }
        content.querySelector('.mcq-options').outerHTML=answerOptions();
        const actions=content.querySelector('.mcq-actions');
        actions.querySelector('[data-mcq="next"]').disabled=nextDisabled;
        // Leave the stem, images, notes and navigation in place when the
        // selected option and its feedback are the only changed content.
        for(const node of content.querySelectorAll(':scope > .mcq-result,:scope > .mcq-result-saved,:scope > .mcq-explanation,:scope > .mcq-citations,:scope > .mcq-official-order,:scope > [data-answer-citation],:scope > [data-mcq="next-unanswered"],:scope > .mcq-last-time,:scope > [data-mcq="try-again"]'))node.remove();
        actions.insertAdjacentHTML('afterend',answerFeedback);
      }else{
       content.innerHTML=navigator+'<p class="meta mcq-topic-label"><span class="mcq-topic-text"><span class="'+(q.kind==='past'?'exam-badge':'mcq-practice-tag')+'">'+(escape(shortSource))+'</span>'+(displayedChapter?' · '+escape(displayedChapter):'')+'</span>'+'</p>'+pastNote+'<div class="mcq-stem mcq-mixed" tabindex="-1" dir="'+script.dir+'" lang="'+script.lang+'">'+stemHTML(q)+'</div>'+
        '<div class="mcq-confidence">'+revisionButtons(q)+'</div>'+revisionStatus()+
        (q.images||[]).map((url,i)=>questionImageHTML(url,i)).join('')+
          answerOptions()+answerActions()+answerFeedback+(!timedRun()?notes.html(q,atErrorNote(q)):'');
      }
      content.dataset.bankId=q.id;
      if(controller.active&&!host.hidden){
        displayedQuestionId=q.id;
        if(previousQuestionId===q.id&&failedEditor?.dataset.errorLog===q.id){
          content.querySelector('[data-error-log]')?.replaceWith(failedEditor);
          notes.dirty=failedEditor.querySelector('[data-error-rule]');
        }else if(failedNotes.get(q.id)){
          notes.dirty=content.querySelector('[data-error-rule]');
        }else if(previousQuestionId!==q.id)clearFailedErrorNote(q.id);
      }
      for(const image of content.querySelectorAll(keepQuestion?'.mcq-explanation img':'img'))image.onerror=()=>{image.parentElement.replaceWith(Object.assign(document.createElement('p'),{textContent:'Question image unavailable. Reconnect to finish downloading the reader.'}));for(const b of content.querySelectorAll('[data-option]'))b.disabled=true;};
      sourceLine(content,targets);
      if(shown){const section=content.querySelector('.mcq-explanation');answerOverview(section,q,order,accepted);summaryPassage(section,targets?.studyHref);}
       if((state.checked||savedArrival)&&!mockMode)window.HazzardAnswerHighlights?.attach(content.querySelector('.mcq-explanation'),q,order);
       window.HazzardTables?.question(content,q);
        restoreSourceLink(content,q);
      const query=params.get('findText');
      if(!arrivalShown&&query&&currentId(params.get('q')||'')===q.id)arrivalShown=HazzardQuestionSearch.land(content,query);
      if(!arrivalShown&&atErrorNote(q)){
        const note=content.querySelector('[data-error-log]');
        if(note){arrivalShown=true;requestAnimationFrame(()=>note.scrollIntoView({block:'center'}));}
      }
      if(savedArrival&&!arrivalShown){
        const mark=content.querySelector('[data-answer-highlight="'+CSS.escape(arrivalId)+'"]');
        if(mark){arrivalShown=true;requestAnimationFrame(()=>{
          if(!mark.isConnected)return;revealAnswerMark(mark);mark.scrollIntoView({block:'center'});mark.classList.add('notebook-arrival-fallback');
           host.addEventListener('pointerdown',()=>mark.classList.remove('notebook-arrival-fallback'),{once:true,signal:lifetime.signal});
        });}
      }
      if(shown){
         const runLawLinks=()=>{
           if(turn!==bodyTurn||lifetime.signal.aborted||!content.isConnected||content.dataset.bankId!==q.id||!window.HazzardLawCards?.questionLinks)return;
           Promise.resolve(HazzardLawCards.questionLinks(content,q.id,q,mockMode)).then(()=>{
             if(turn!==bodyTurn||lifetime.signal.aborted||!content.isConnected||content.dataset.bankId!==q.id)return;
             enhanceCardReadingLinks(content,q);
             restoreSourceLink(content,q);
           });
         };
        if(window.HazzardLawCards?.questionLinks)runLawLinks();
        else window.HazzardLoadScript?.('js/law-cards.js').then(runLawLinks).catch(()=>{});

      }
      if(!keepQuestion)mountQuestionControls(host);
      saveView();
    }
    function canTime(q){
      return !q.retired&&!badItems()[currentId(q.id)]?.bad&&!excluded(q.id)&&!standoutHidden(q.id)&&
        q.id.startsWith('mcq-')&&testEligible(q,testTrack)&&!isAnnulledOfficial(q)&&!flagged(q,'mock')&&!flagged(q,'source:'+q.kind)&&
        (!generated(q)||generatedSelected)&&(!drillTier(q)||drillSelected);
    }
    function builderPool(){
      const candidates=items.filter(canTime);
       return HazzardPracticeDirectory.selected(candidates,{...draft,term:poolTerm},directoryMembers);
    }
     async function showNavigator(list){
       if(!list.length)return;
       const directory=HazzardPracticeDirectory,dialog=document.createElement('dialog');
      dialog.className='question-navigator';dialog.setAttribute('aria-label','Question navigator');
      host.append(dialog);
      const jumpTo=index=>{
        if(!Number.isInteger(index)||index<0||index>=list.length)return;
        dialog.close();flushErrorRule();position=index;
        if(reviewMode){
          const batchIndex=reviewBatch.ids.findIndex(id=>currentId(id)===list[index].id);
          rememberReviewPosition(batchIndex<0?reviewBatch.ids.length:batchIndex);
        }
        if(mockMode&&!paper.finished)save();
        if(bankMode&&!reviewMode)pinnedQuestionId=list[index].id;
        render();saveView();host.scrollTop=0;
        host.querySelector('.mcq-stem')?.focus({preventScroll:true});
      };
        dialog.innerHTML='<div class="navigator-title"><h2>Questions</h2><button type="button" data-close>Close</button></div><div></div>';
        const indices=new Map(list.map((q,i)=>[q.id,i]));
        directory.list(dialog.lastElementChild,list,{prepare:directory.fullStems,renderRow:q=>directory.row(q,{
          open:()=>jumpTo(indices.get(q.id)),answer:stateFor(q),timed:timedRun(),current:indices.get(q.id)===position
        })});
       dialog.querySelector('[data-close]').onclick=()=>dialog.close();
       dialog.onclose=()=>dialog.remove();dialog.showModal();
    }
    function updateBuilderCount(){
      const button=host.querySelector('[data-mcq="start"]'),input=host.querySelector('#testQuestionCount');
      if(!button||!input)return;
      if(poolTerm!==draft.term.trim()){button.disabled=true;return;}
      const available=onePerDecision(builderPool()).length,count=input.valueAsNumber;
      button.disabled=!input.validity.valid||!available;
       button.textContent=!available?'No matching questions':button.disabled?'Start timed test':'Start timed test ('+Math.min(count,available)+')';
    }
    async function updatePoolSearch(){
      const turn=++searchTurn,status=host.querySelector('[data-pool-status]'),term=draft.term.trim();
      if(!status)return;
      host.querySelector('[data-mcq="start"]').disabled=true;
      status.textContent=term?'Searching…':'';
      try{
        if(term)await HazzardPracticeDirectory.prepareSearch(items,term);
        if(turn!==searchTurn||!status.isConnected||lifetime.signal.aborted)return;
        poolTerm=term;status.textContent='';updateBuilderCount();
      }catch{
        if(turn===searchTurn&&status.isConnected)status.textContent='Question text could not load. Try the search again.';
      }
    }
     function renderBuilder(){
       const edit=HazzardPracticeDirectory.writeFilters(new URL('?chapter=bank&browse=1',location.href),draft);
      // An untouched test is not offered again: resume needs at least one answer.
      const resume=paper&&(paper.finished||testAnswerCount(paper)>0)?'<section class="previous-test"><h2>'+(paper.finished?'Previous test result':'Previous test')+'</h2><p>'+paper.ids.length+' questions · '+testAnswerCount(paper)+' answered</p><button type="button" class="test-outline" data-mcq="resume">'+(paper.finished?'View result':'Resume test')+'</button></section>':'';
       host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page mock-builder">'+
          '<section class="practice-card test-config"><a class="test-config-link" href="'+escape(edit.href)+'">'+HazzardIcon('filter')+'<span>Choose questions</span><span aria-hidden="true">›</span></a>'+
          '<p role="status" data-pool-status></p>'+
          '<label class="test-length">Number of questions <input id="testQuestionCount" type="number" inputmode="numeric" min="1" max="100" required value="'+draft.length+'"></label>'+
          storageAlertHTML()+'<div class="mock-builder-actions"><button data-mcq="start" class="primary" disabled>Start timed test</button></div></section>'+resume+
          '<a class="practice-card test-config-link" href="?chapter=mock&amp;simulation=1">'+HazzardIcon('calendar')+'<span>Full past papers</span><span aria-hidden="true">›</span></a></div>';
      if(poolTerm!==draft.term.trim())updatePoolSearch();else updateBuilderCount();
    }
    function newPaper(){
      if(poolTerm!==draft.term.trim())return;
      const chosen=onePerDecision(shuffle(builderPool())).slice(0,draft.length);
      if(!chosen.length)return;
      settings.length=draft.length;
      settings.timing='timed';
      reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;
       paper={startedAt:Date.now(),track:testTrack,size:settings.length,ids:chosen.map(q=>q.id),answers:{},finished:false,retry:false,position:0,at:Date.now()};position=0;paperPending=true;save();
       if(paperPending){render();return;}
       try{HazzardPlan.startTimer(HazzardPlan.paperId(paper.ids),paper.ids.length,HazzardPlan.SUBSPEC_PACE);HazzardMCQView.liveTimer=HazzardPlan.paperId(paper.ids);}catch{storageError='The paper clock could not start. The paper is untimed.';}
       const url=new URL(location.href);url.searchParams.delete('n');url.searchParams.set('run','1');
       HazzardRouter.go(url,{state:{mcqReviewingPaper:false}});
    }
    async function load(){
      if(busy)return;busy=true;host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="status">Loading questions…</p></div>';
      try{
        if(conceptsMode||conceptCardId){
          await loadAliases();
          if(lifetime.signal.aborted)return;
          loaded=true;
          render();
          return;
        }
         if(weakTopic)await loadAliases();else await migrateSaved();
        if(lifetime.signal.aborted)return;
         let toc,context;
         const lawChapter=chapter==='law',articleChapter=chapter==='articles';
         const crossChapter=bankMode&&(browsing||directoryPick&&params.has('topics'));
        const chapterData=/^\d+$/.test(chapter)&&window.HazzardHomeSummary?await HazzardEvidence.forChapter(chapter):null;
        const compactBank=(bankMode||lawChapter||articleChapter)&&window.HazzardHomeSummary;
        const chapterIds=chapterData?.currentChapters?.[chapter];
        if(chapterIds||compactBank){
           [context]=await Promise.all([HazzardStudyHome.reviewContext(),(lawChapter||articleChapter)?loadAliases():null]);
           ({toc,topics,collections}=context);
           if(crossChapter)items=context.catalog;
           else if(lawChapter){
            const lawSet=new Set(collections.israeliLawEthics.ids);
            items=context.catalog.filter(q=>q.chapter==='law'||lawSet.has(q.id));
          }else if(articleChapter){
            const artSet=new Set(collections.suppliedArticles?.ids||[]);
            items=context.catalog.filter(q=>artSet.has(q.id));
          }else{
            const assigned=chapterIds&&new Set(chapterIds);
            items=assigned?context.catalog.filter(q=>assigned.has(q.id)||q.chapter===chapter):context.catalog;
          }
          // Each hydrated official item carries the same bibliography as the full reference map.
          evidence={study:context.evidence.study,studyPassages:context.evidence.studyPassages||{},questions:{...chapterData?.questions}};
        }else if(reviewMode){
          [toc,topics,collections,items,evidence]=await Promise.all([json('data/mcq/hazzard8e-toc.json'),json('data/mcq/topics.json'),json('data/mcq/collections.json'),HazzardStudyHome.catalog(),HazzardEvidence.preload(),loadAliases()]);
           if(window.HazzardHomeSummary)try{context=await HazzardStudyHome.reviewContext();if(context?.evidence?.studyPassages)evidence.studyPassages=context.evidence.studyPassages;}catch{}
        }else{
          [,toc,topics,collections]=await preload();
          evidence=await HazzardEvidence.load();
           if(window.HazzardHomeSummary)try{context=await HazzardStudyHome.reviewContext();if(context?.evidence?.studyPassages)evidence.studyPassages=context.evidence.studyPassages;}catch{}
         }
         if(context)directoryMembers=HazzardPracticeDirectory.chapterMembership(context);
        bookChapters=toc.chapters;harrisonSummaries=await HazzardEvidence.summaryPages();
        chapterTitles=Object.fromEntries(bookChapters.map(c=>[c.chapter,c.title]));
        const studyOnly=!!evidence.study[chapter]?.studyOnly;
        if(!chapterIds&&!compactBank&&!reviewMode)[items]=await Promise.all([studyOnly||readOnlyChapter?Promise.resolve([]):(bankMode||mockMode||lawChapter||/^\d+$/.test(chapter)?HazzardQuestionData.catalog():json('data/mcq/'+chapter+'.json')),loadAliases()]);
        if(!chapterIds&&!compactBank&&!bankMode&&!mockMode){const all=await HazzardQuestionData.catalog(),canonical=new Map(all.map(q=>[q.id,q])),lawSet=lawChapter?new Set(collections.israeliLawEthics.ids):null;items=lawChapter?all.filter(q=>String(q.chapter)==='law'||lawSet.has(q.id)):/^\d+$/.test(chapter)?all.filter(q=>String(q.chapter)===chapter):items.map(q=>canonical.get(q.id)||q);}
        if(!chapterIds&&!compactBank&&(evidence.study[chapter]||readOnlyChapter)){
          const ids=new Set(HazzardEvidence.studyIds(evidence,chapter)),all=await HazzardQuestionData.catalog();
          items=[...new Map([...all.filter(q=>ids.has(q.id)||drillTier(q)&&String(q.chapter)===chapter),...items.filter(q=>q.kind==='practice'&&(!q.sourceChecked||String(q.chapter)===chapter))].map(q=>[q.id,q])).values()];
        }
        if(reviewMode){
           reviewBatch=todayMode&&!bonusMode?dailyReviewBatch(items):HazzardReview.todayBatch(items,officialReview);
           if(bonusMode){
             const saved=history.state?.bonusBatch;
             reviewBatch=overdueMode?(saved?.day===HazzardReview.day()&&saved.overdue?saved:HazzardReview.overdueBatch(items)):
               saved?.day===HazzardReview.day()&&!saved.overdue?saved:{...(reviewBatch.extra?reviewBatch:HazzardReview.nextBatch(items,officialReview)),extra:true};
           }
          if(!todayMode)HazzardReview.rememberToday(reviewBatch);
          if(todayMode){
            if(!bonusMode){await HazzardLoadScript('js/stats.js');todayTopicData=await HazzardStats.files();}
            const today=HazzardReview.day();
             const entry=history.state?.todaySession;
             const savedToday=bonusMode?(entry?.day===today?entry:null):todaySession(entry,today);
             if(savedToday?.run){
               restoreTodayRun(savedToday);
               const shared=readStore().answers;
               reconcileTodayAnswers(id=>shared[id],todayQuestions(items,reviewBatch,savedToday));
               persistTodaySession();
             }else if(savedToday?.day===today&&Array.isArray(savedToday.newIds)){
               todayActive=savedToday.activeId===undefined?history.state?.reviewView?.id:savedToday.activeId;
              todayNewIds=savedToday.newIds.map(currentId);
              for(const id of savedToday.drawnIds||savedToday.newIds)todayDrawn.add(currentId(id));
              for(const [id,at] of Object.entries(savedToday.misses||{})){
                if(Number.isFinite(at))todayMisses.set(currentId(id),at);
              }
              for(const [id,ans] of Object.entries(savedToday.answers||{})){
                if(!ans||!Number.isFinite(ans.at))continue;
                todayNewAnswers.set(currentId(id),ans);
                // Before session ownership was recorded, these history entries were local attempts only.
                if(!savedToday.misses&&ans.checked)todayMisses.set(currentId(id),ans.at);
              }
              const shared=readStore().answers;
              reconcileTodayAnswers(id=>shared[id]);
              persistTodaySession();
            }else{
              const shared=readStore().answers;
              reconcileTodayAnswers(id=>shared[id]);
              persistTodaySession();
            }
          }
           if(todayMode)rememberReviewBatch();
          const list=visible(),open=history.state?.reviewView;
          position=todayMode&&!bonusMode&&!open&&list.every(q=>stateFor(q).checked)
            ?list.length:reviewDisplayPosition();
          // A reload (pull to refresh, Update) returns to the question that was open, answered or not.
          const reopened=open?.id&&!open.finished&&open.run===todayRun?.run?list.findIndex(q=>q.id===currentId(open.id)):-1;
          if(reopened>=0)position=reopened;
        }
         if(browsing||directoryPick||directoryRun){
          const badFlags=badItems();
           const directory=HazzardPracticeDirectory;
           const candidates=directory.ordered(items.filter(q=>!q.retired&&!excluded(q.id)&&!standoutHidden(q.id)&&!badFlags[q.id]?.bad&&!flagged(q,'chapter:'+chapter)&&!flagged(q,'source:'+q.kind)));
           directory.addStems(candidates,chapterData?.directoryStems);
          if(lifetime.signal.aborted)return;
          if(browsing){
            loaded=true;host.classList.add('is-directory');onHeader?.(bankMode?'Questions':null,!bankMode&&candidates.length>0);
             directoryRemember=directory.mount(host,candidates,{chapter,topics:bankMode?directory.topicOptions(candidates,bookChapters,directoryMembers):[],members:directoryMembers,answers,saved:readSaved(),canTime,signal:lifetime.signal});
             search.restore();return;
           }
           const prior=directoryPick?history.state?.directorySession:null;
           if(prior){
             const byId=new Map(candidates.map(q=>[q.id,q]));
             directoryRows=prior.map(id=>byId.get(id)).filter(Boolean);
           }else{
             const selection=directory.restoreFilters(chapter,params,directoryRun?HazzardScreenResume.get('questions:bank'):null);
             if(selection.term)await directory.prepareSearch(candidates,selection.term);
             if(lifetime.signal.aborted)return;
             const rows=directory.selected(candidates,selection,directoryMembers);
             if(directoryRun)setPool=rows;
             else{directoryRows=rows;history.replaceState({...history.state,directorySession:rows.map(q=>q.id)},'');}
           }
        }
        if(practiceSetRun){
          // One build per start; Back, reload and a tab return reuse the same order and answers.
          const badFlags=badItems(),byId=new Map(items.map(q=>[q.id,q]));
          setPool ||= [...new Set(sessionIds||[])].map(id=>byId.get(currentId(id))).filter(q=>q&&!q.retired&&!excluded(q.id)&&!standoutHidden(q.id)&&!badFlags[q.id]?.bad);
          let built=history.state?.practiceSet;
          if(!built){
            const set=HazzardPracticeDirectory.startSet(setPool,answers,params.get('redoSet')==='1',Number(params.get('setSize'))||0);
            built={ids:set.ids};
            history.replaceState({...history.state,practiceSet:built},'');
          }
          setAllAnswered=!built.ids.length&&setPool.length>0;
          showSet(built.ids);
        }
        lawIds=new Set(collections.israeliLawEthics.ids);articleIds=new Set(collections.suppliedArticles?.ids||[]);
        const n=params.get('n');
        const explicitBuilder=mockMode&&(n==='builder'||validTestLength(Number(n)));
        if(mockMode){
          if(storageError)throw Error(storageError);
           if(!previousDraft.length&&validTestLength(Number(n)))draft.length=Number(n);
          building=explicitBuilder||!paper||!(n==='resume'||params.get('run')==='1');
          const available=new Set(items.map(q=>q.id));if(paper&&!paper.ids.every(id=>available.has(currentId(id)))){building=true;storageError='Some saved paper questions are unavailable in this release. Start a new paper.';}
        }
         if(mockMode&&!explicitBuilder&&params.get('run')!=='1'&&history.state?.mcqMockView){building=history.state.mcqMockView.building;articleSelected=history.state.mcqMockView.articleSelected;}
        let view=history.state?.mcqView;
        const rawTarget=!mockMode&&!reviewMode?new URL(location.href).searchParams.get('q'):null;
        const snapMcq=history.state?.hazzardSnapshot?.mcq;
        const snapMatchesTarget=!rawTarget||(snapMcq?.id&&currentId(snapMcq.id)===currentId(rawTarget));
        const tabVisit=(history.state?.hazzardTabReturn?history.state.hazzardPracticeTab:null)||(snapMcq&&!snapMcq.browsing&&snapMatchesTarget?snapMcq:null);
        const target=!mockMode&&!reviewMode&&!tabVisit&&!(history.state?.hazzardTabReturn&&view?.id)?rawTarget:null;
        if(bankMode&&!reviewMode&&!specialScope()&&!freshCollection&&!location.hash){
          // The browser may restore a question URL before its history entry.
          // Reuse its saved view only when it belongs to this exact question.
          const directQuestion=target&&[...params.keys()].every(key=>key==='chapter'||key==='q');
          if((!view&&!target)||directQuestion){
            try{
              const saved=HazzardStorage.readProtected(VIEW_KEY,()=>null);
              if(!target)view=saved;
              else if(validView(saved)&&currentId(saved.id)===currentId(target)){
                if(!validView(view)||currentId(view.id)!==currentId(target))view=saved;
                keepReloadPosition=true;
              }
            }catch{notice='Saved question position could not be read.';}
          }
        }
        const explicitMissed=bankMode&&location.hash==='#missed'&&new URL(location.href).searchParams.get('practiceResume')!=='1';
        const samePlace=!reviewMode&&!specialScope()&&!freshCollection&&!explicitMissed&&!explicitBuilder&&!target&&resumePlace&&resumePlace.screen===practiceScreen();
        if(history.state?.hazzardFreshAttempt&&!weakTopic){
          crossed.clear();
          history.replaceState({...history.state,hazzardFreshAttempt:false},'');
        }
        if(samePlace){
          if(resumePlace.screen==='missed'){try{view=JSON.parse(localStorage.getItem(VIEW_KEY));}catch{view=null;}}
          if(resumePlace.screen==='bank'){
            if(['all','weak','unanswered','missed'].includes(resumePlace.quick))quick=resumePlace.quick;
            if(typeof resumePlace.skipAnswered==='boolean')skipAnswered=resumePlace.skipAnswered;
            if(typeof resumePlace.bankFiltersOpen==='boolean')bankFiltersOpen=resumePlace.bankFiltersOpen;
            if(Array.isArray(resumePlace.sessionTopics))sessionTopics=resumePlace.sessionTopics;
          }
          if(resumePlace.view&&!reviewMode)view=resumePlace.view;
          // The current adjudicated queue takes precedence over a saved release's queue.
          if(resumePlace.missedIds)missedIds=new Set(resumePlace.missedIds.map(currentId));
          for(const[id,a]of Object.entries(resumePlace.retryAnswers||{}))retryAnswers.set(currentId(id),a);
           if(mockMode){if(params.get('run')!=='1')building=!!resumePlace.building;articleSelected=!!resumePlace.articleSelected;}
        }
        const sameTarget=target&&validView(view)&&currentId(view.id)===currentId(target);
        const restored=!specialScope()&&!freshCollection&&!explicitMissed&&(!target||sameTarget)&&restoreView(view);
        if(freshCollection){filter=['past','practice','all','law','articles','drill'].includes(initialSource)?initialSource:'all';topic='all';sessionTopics=null;year=[];level=[];missedOnly=flagsView=savedView=savedOnly=false;missedIds=null;position=0;}
        if(explicitMissed){track=dependencies.activeTrack='both';filter=topic='all';sessionTopics=null;year=[];level=[];missedOnly=true;flagsView=savedView=savedOnly=false;missedIds=null;position=0;}
        if(savedOnly){track=dependencies.activeTrack='both';filter=topic='all';sessionTopics=null;year=[];level=[];quick='all';quickIds=null;sort='source';missedOnly=flagsView=savedView=false;position=0;}
        if(sitting){if(!items.some(q=>q.kind==='past'&&q.t===sitting))throw Error('That sitting is unavailable.');filter='past';track=dependencies.activeTrack=sitting.endsWith('-Basic')?'Basic':'Subspec';year=[];level=[];topic='all';sessionTopics=null;sort='source';missedOnly=flagsView=savedView=savedOnly=false;}
         if(sessionIds!==null){track=dependencies.activeTrack='both';filter=topic='all';sessionTopics=null;year=[];level=[];sort='source';missedOnly=flagsView=savedView=savedOnly=false;}
         if(weakTopic){
           weakSession=HazzardMistakeCards.weakSession(params,sessionIds);
           if(!weakSession||params.has('weakRun')&&params.get('weakRun')!==weakSession.token){
             HazzardRouter.go('?stats=1#weak-spots',{replace:true});return;
           }
           sessionIds=weakSession.ids;
           for(const [id,answer] of Object.entries(weakSession.answers))retryAnswers.set(currentId(id),answer);
           const requested=Number(params.get('weakStep'))-1;
           position=Math.max(0,Math.min(weakSession.finished?visible().length:visible().length-1,Number.isInteger(requested)&&requested>=0?requested:weakSession.resume));
           if(!params.has('weakStep')){
             HazzardRouter.commitUI(weakURL(0),{},true);
             for(let i=1;i<=position;i++)HazzardRouter.commitUI(weakURL(i),{},false);
           }
         }
        rebuildQuick();
        if(!restored)rebuildAnswered();
        if(bankMode&&!location.hash&&new URL(location.href).searchParams.get('practiceResume')==='1'){flagsView=savedView=savedOnly=missedOnly=false;if(!resumePlace){rebuildAnswered();answeredIds.delete(currentId(view?.id));const n=visible().findIndex(q=>q.id===view?.id);position=Math.max(0,n);}}
        const savedDrillState=savedOnly?history.state?.savedDrill:null;
        if(savedOnly){
          for(const [id,a] of savedDrillState?.retryAnswers||[])retryAnswers.set(currentId(id),a);
          const savedTargetId=savedDrillState?.id||((samePlace||params.get('practiceResume')==='1'||keepReloadPosition)&&resumePlace?.screen==='saved-practice'?resumePlace.id:null);
          if(savedTargetId){const n=visible().findIndex(q=>q.id===currentId(savedTargetId));if(n>=0)position=n;}
        }
          const sessionKey=directoryRun||directoryPick?location.search:params.get('session');
           const sessionViewState=!weakTopic&&(directoryRun||directoryPick||sessionIds!==null)&&history.state?.sessionView?.sessionKey===sessionKey?history.state.sessionView:null;
         if(sessionViewState?.id){
          const n=visible().findIndex(q=>q.id===currentId(sessionViewState.id));
          if(n>=0){position=n;lastAnswer=sessionViewState.lastAnswer||null;}
          if(Array.isArray(sessionViewState.retryAnswers))for(const [id,a] of sessionViewState.retryAnswers)retryAnswers.set(currentId(id),a);
         }
          if(sessionViewState?.finished||savedDrillState?.finished)position=visible().length;
           if(!weakTopic&&!todayMode&&!askedSet&&!directoryRun&&!directoryPick&&(!explicitBuilder||tabVisit?.building)&&!(mockMode&&params.get('run')==='1'&&tabVisit?.building))restoreTabView(tabVisit);
         if(mockMode&&!building&&paper&&params.get('run')==='1'&&!reviewingPaper)position=paper.position;
        if(directoryPick&&target&&!directoryRows.some(q=>q.id===currentId(target))){
          host.innerHTML='<div class="mcq-page"><p>This question no longer matches the list.</p><a data-directory-back href="'+escape(directoryURL())+'">Return to questions</a></div>';return;
        }
        const first=target?items.find(q=>q.id===currentId(target)):visible()[position];
        if(first&&!(mockMode&&building))await HazzardQuestionData.hydrate([first]);
        loaded=true;restoringView=restored;search.restore();
        if(target && first?.retired){
          host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Retired practice question</h1><p role="note">This question has been retired.'+((()=>{try{return !!currentAnswers(readStore(false).answers)[currentId(first.id)];}catch{return true;}})()?' Your saved answers are kept.':'')+'</p><div class="mcq-stem" dir="auto">'+stemHTML(first)+'</div><a href="?chapter=bank">Open question bank</a></div>';
          attachUnavailableExplanation(first);
        }else if(target&&excluded(target)){
          host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Question search</h1><div class="mcq-question"><p role="note">'+EXCLUDED_NOTE+'</p>'+(first?'<div class="mcq-stem" dir="auto">'+stemHTML(first)+'</div>':'')+'<a href="?chapter=bank">Open question bank</a></div></div>';
          if(first)attachUnavailableExplanation(first);
        }else if(target&&!restored){
          if(first)jump(target);
          else host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Question unavailable</h1><p role="note">This question could not be found.</p><a href="?chapter=bank">Open question bank</a></div>';
        }
        else{
          const rv=reviewMode?history.state?.reviewView:null;
          const hasSnapScroll=snapMcq&&!snapMcq.browsing&&snapMatchesTarget&&Number.isFinite(snapMcq.scrollTop);
          if(rv?.finished&&rv.run===todayRun?.run&&visible().every(item=>stateFor(item).checked))position=visible().length;
          if(rv&&rv.run===todayRun?.run&&visible()[position]?.id===rv.id){lastAnswer=rv.lastAnswer||null;restoringView=true;}
          if(sessionViewState&&Number.isFinite(sessionViewState.scroll))restoringView=true;
          if(savedDrillState&&Number.isFinite(savedDrillState.scroll))restoringView=true;
          if(samePlace||hasSnapScroll)restoringView=true;
          render();
          if(hasSnapScroll)restoreScroll({scroll:snapMcq.scrollTop});
          else if(samePlace)restoreScroll(resumePlace);
          else if(restored)restoreScroll(view);
          else if(restoringView&&rv)restoreScroll(rv);
          else if(restoringView&&sessionViewState&&Number.isFinite(sessionViewState.scroll))restoreScroll(sessionViewState);
          else if(restoringView&&savedDrillState&&Number.isFinite(savedDrillState.scroll))restoreScroll(savedDrillState);
        }
       }catch(error){HazzardHealth.error('questions',error);host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+escape(HazzardHealth.plain(error,'Questions could not be loaded. Reload the reader and try again.'))+'</p><button data-mcq="load">Reload questions</button></div>';}
      finally{busy=false;}
    }
    function commit(q,state,log){if(log)pendingLogs.set(q.id,log);state.at=Math.max(Date.now(),(answers.get(q.id)?.at||0)+1,(state.at||0)+1);answers.set(q.id,state);pending.set(q.id,state);if(freshSitting()||retakes.has(q.id))retryAnswers.set(q.id,state);if(mockMode){paper.answers[paperId(q)]=state;paperPending=true;}save();}
    listen(host,'scroll',()=>{clearTimeout(viewTimer);viewTimer=setTimeout(saveView,200);},{passive:true});
    for(const event of ['pointerdown','touchstart','wheel','keydown','click'])listen(host,event,()=>{keepReloadPosition=false;restoringView=false;restoredViewUnchanged=false;},{passive:true});
    listen(host,'click',event=>{if(!event.target.closest('[data-cross]'))queueMicrotask(saveView);});
     listen(host,'change',()=>queueMicrotask(saveView));
      listen(host,'input',event=>{
        if(event.target.id==='testQuestionCount'){
         if(event.target.validity.valid){draft.length=event.target.valueAsNumber;rememberBuilder();}
         updateBuilderCount();
       }
     });
    listen(host,'scrollend',()=>{
       if(mockMode&&building&&host.querySelector('.mock-builder')&&host.scrollTop!==draft.scroll)rememberBuilder();
    },{passive:true});
    // Pause (the button, or the app leaving the screen: lock, app switch, discard, kill) saves the answers and the time
    // left. Full past papers keep their exam clock running.
    function pauseTimed(){
      if(!mockMode||building||!paper||paper.finished||!timedRun())return false;
      save();
      HazzardPlan.pauseTimer(HazzardPlan.paperId(paper.ids),true);
      return true;
    }
    let pausedOnHide=false;
    listen(window,'pagehide',()=>{flushErrorRule();saveView();if(pauseTimed())pausedOnHide=true;});
    listen(document,'visibilitychange',()=>{
      if(document.hidden){flushErrorRule();saveView();if(pauseTimed())pausedOnHide=true;}
      else if(pausedOnHide){pausedOnHide=false;if(!host.hidden)render();}
    });
    listen(window,'pageshow',event=>{if(event.persisted&&pausedOnHide){pausedOnHide=false;if(!host.hidden)render();}});
    listen(host,'submit',event=>{
      if(!event.target.matches('[data-jump-form]'))return;event.preventDefault();
      flushErrorRule();pinnedQuestionId=null;
      const form=new FormData(event.target),q=items.find(q=>q.kind==='past'&&q.t===form.get('sitting')&&q.examNumber===Number(form.get('number')||1));
      if(q){saveView();const url=new URL('?chapter=bank',location.href);url.searchParams.set('sitting',q.t);url.searchParams.set('q',q.id);HazzardRouter.go(url.href);}else event.target.querySelector('[data-jump-status]').textContent='No question with that sitting and number.';
    });
    listen(host,'change',event=>{
      hiddenTarget=null;const name=event.target.dataset.select;if(!name)return;pinnedQuestionId=null;flushErrorRule();restoredViewUnchanged=false;lastAnswer=null;const value=event.target.value;
      if(name==='topic-category'||name==='topic'){
        const selected=sessionTopics||topicChoicesOf(topic),ids=name==='topic-category'?HazzardTopicCategories.find(c=>c.id===value).topics:[value];
        const next=value==='all'?[]:event.target.checked?[...new Set([...selected,...ids])]:selected.filter(t=>!ids.includes(t));
        const open=[...host.querySelectorAll('[data-topic-category][open]')].map(n=>n.dataset.topicCategory),y=host.scrollTop;
        // Collections cannot be encoded as numeric topic ids in the existing store.
        if(next.some(t=>!/^\d+$/.test(t)))sessionTopics=next;else{sessionTopics=null;topic=next;}
        position=0;rebuildAnswered();render();if(!sessionTopics)saveView();
        host.querySelector('[data-multi="topic"]').open=true;
        for(const id of open)host.querySelector('[data-topic-category="'+id+'"]').open=true;
        host.scrollTop=y;host.querySelector('[data-select="'+name+'"][value="'+value+'"]').focus({preventScroll:true});return;
      }
      if(name==='mock-topic'){settings.topic=value;save();render();return;}
      if(['topic','year','level','mock-year','mock-level'].includes(name)){
        const isMock=name.startsWith('mock-'),key=name==='topic'?'topic':name.endsWith('year')?'year':'level',previous=isMock?settings[key]:key==='topic'?topic:key==='year'?year:level;
        const selected=key==='topic'?topicChoicesOf(previous):choicesOf(previous),next=value==='all'?[]:event.target.checked?[...new Set([...selected,value])]:selected.filter(v=>v!==value);
        const y=host.scrollTop;
        if(isMock){settings[key]=next;save();}else{if(key==='topic')topic=next;else if(key==='year')year=next;else level=next;position=0;rebuildAnswered();}
        render();if(!isMock)saveView();host.querySelector('[data-multi="'+name+'"]').open=true;host.scrollTop=y;
        host.querySelector('[data-select="'+name+'"][value="'+value+'"]').focus({preventScroll:true});return;
      }
      if(name==='track'){
        track=dependencies.activeTrack=value;level=[];
        const validYears=new Set(items.filter(q=>q.kind==='past'&&matchesTrack(q)).map(q=>q.t.slice(0,4)));
        year=choicesOf(year).filter(y=>validYears.has(y));
        position=0;rebuildAnswered();render();saveView();host.scrollTop=0;return;
      }
      if(name==='source'){
        filter=normalizeSource(value);level=[];
        if(!sourceHasPapers())year=[];
      }else if(name==='sort'){sort=value;if(sort==='shuffled'&&seed===undefined)seed=newSeed();}
      if(name==='source'||name==='sort'&&sort==='shuffled')rebuildAnswered();
      position=0;render();saveView();host.scrollTop=0;
    });
    listen(host,'click',event=>{
      const cardOrMistakeLink=event.target.closest('a[data-card-passage]');
      if(cardOrMistakeLink&&host.contains(cardOrMistakeLink)&&!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
        const url=new URL(cardOrMistakeLink.href,location.href);
        if(url.origin===location.origin){event.preventDefault();flushErrorRule();saveView();save();HazzardRouter.go(url.href);return;}
      }
      const link=event.target.closest('.mcq-citations a[href]:not(.study-abbr):not([data-card-passage]), .mcq-explanation a[href]:not(.study-abbr):not([data-card-passage])');
      if(link&&host.contains(link)&&!event.defaultPrevented&&event.button===0&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&!event.altKey){
        const url=new URL(link.href,location.href),ch=url.searchParams.get('chapter');
        if(url.origin===location.origin&&ch&&/^(?:\d+s?|laws?|articles)$/.test(ch)){event.preventDefault();flushErrorRule();saveView();save();openPreview(url.href,host,link);return;}
      }
      const button=event.target.closest('button');if(!button||!host.contains(button)||button.disabled)return;
      const action=button.dataset.mcq;
      if(action==='practice-result-question'||action==='prev'&&host.querySelector('.practice-result .mcq-score-value')){
        const list=visible(),target=action==='prev'?list.length-1:list.findIndex(q=>q.id===button.dataset.id);
        if(target<0)return;
        if(weakTopic){HazzardRouter.go(weakURL(target));return;}
        position=target;render();host.scrollTop=0;host.querySelector('.mcq-stem')?.focus({preventScroll:true});return;
      }
      if(action==='today-reset'||action==='today-reset-cancel'||action==='today-reset-confirm'){
        todayResetConfirm=action==='today-reset';notice='';
        if(action==='today-reset-confirm'){
          try{resetToday();host.scrollTop=0;}
          catch(error){notice=error.message;}
        }
        render();saveView();
        host.querySelector(todayResetConfirm?'[data-mcq="today-reset-confirm"]':action==='today-reset-confirm'&&!notice?'.mcq-stem':'[data-mcq="today-reset"]')?.focus({preventScroll:true});
        return;
      }
      if(action==='navigate'){showNavigator(visible());return;}
      if(action==='redo-set'&&practiceSetRun){
        const built={ids:HazzardPracticeDirectory.startSet(setPool,answers,true,Number(params.get('setSize'))||0).ids};
        const url=new URL(location.href);url.searchParams.set('redoSet','1');
        history.replaceState({...history.state,practiceSet:built,sessionView:null},'',url);
        retryAnswers.clear();setAllAnswered=false;showSet(built.ids);position=0;render();host.scrollTop=0;
        host.querySelector('.mcq-stem')?.focus({preventScroll:true});return;
      }
      if(button.dataset.cross!==undefined){

        const row=button.closest('.mcq-option-row'),question=button.closest('[data-bank-id]');
        if(!row||!question||button.hidden||row.querySelector('[data-option]')?.disabled)return;
        crossHint(host);
        let marked;
        try{marked=crossed.toggle(question.dataset.bankId,Number(button.dataset.cross));}
        catch{notice='Crossed-out option could not be saved.';render();return;}
        row.classList.toggle('is-crossed',marked);button.setAttribute('aria-pressed',String(marked));{const note=row.querySelector('.mcq-option-note');if(note)note.textContent='Option '+row.querySelector('.mcq-letter').textContent+(marked?', crossed out':'');}
        button.setAttribute('aria-label',(marked?'Restore':'Cross out')+' option '+row.querySelector('.mcq-letter').textContent);
        return;
      }
      if(button.dataset.quick){clearFlagToast();changeQuick((missedOnly?'missed':quick)===button.dataset.quick?'all':button.dataset.quick);return;}
      if(action==='skip-answered'){skipAnswered=!skipAnswered;const y=host.scrollTop;render();host.scrollTop=y;host.querySelector('[data-mcq="skip-answered"]')?.focus({preventScroll:true});return;}
      if(action==='toggle-filters'){
        bankFiltersOpen=!bankFiltersOpen;button.setAttribute('aria-expanded',String(bankFiltersOpen));
        host.querySelector('#mcq-filter-panel').hidden=!bankFiltersOpen;return;
      }
       if(action==='review-more'&&reviewMode){
         flushErrorRule();pinnedQuestionId=null;crossed.clear();
         if(todayMode&&!bonusMode){if(!resumeTodayBonus?.())HazzardRouter.go('?chapter=bank&review=1&today=1&bonus=1');return;}
         reviewBatch=HazzardReview.nextBatch(items,officialReview);
         if(bonusMode)reviewBatch.extra=true;
         rememberReviewBatch();
        position=reviewDisplayPosition();
        render();host.scrollTop=0;
        return;
      }
      if(action==='review-todays-mistakes'&&fixedPractice){
        flushErrorRule();
        if(reviewBatch){
          const curList=visible();
          const idx=position>=curList.length?-1:reviewBatch.ids.findIndex(id=>currentId(id)===curList[position].id);
          const batchPos=position>=curList.length||idx<0?reviewBatch.ids.length:Math.max(0,idx);
          rememberReviewPosition(batchPos);
        }
        saveView();
        window.HazzardRouter?.saveCurrentSnapshot?.(location.href);
        pinnedQuestionId=null;crossed.clear();
        const mistakeIds=practiceMisses(visible()).map(q=>q.id);
        if(mistakeIds.length)HazzardRouter.go(sessionURL(mistakeIds)+'&retry=1');
        return;
      }
      restoredViewUnchanged=false;
      if(['flags','questions','saved','practice-saved','missed','reshuffle','next','prev','next-unanswered','notes'].includes(action)||button.dataset.savedTopic!==undefined){pinnedQuestionId=null;flushErrorRule();hiddenTarget=null;clearFlagToast();}
      if(!button.hasAttribute('data-revision')&&button.dataset.option===undefined&&button.dataset.cross===undefined&&button.dataset.image===undefined&&!['undo','save'].includes(action))lastAnswer=null;
      if(action==='missed-filters'){bankFiltersOpen=!bankFiltersOpen;render();host.querySelector('[data-mcq="missed-filters"]')?.focus({preventScroll:true});return;}
      if(action==='clear-filters'){pinnedQuestionId=null;flushErrorRule();filter='all';topic='all';year=[];level=[];quick='all';quickIds=null;missedOnly=false;missedIds=null;savedOnly=false;sessionTopics=null;skipAnswered=false;position=0;rebuildAnswered();const url=new URL(location.href);url.hash='';for(const k of ['source','focus','quick','saved','q'])url.searchParams.delete(k);history.replaceState(history.state,'',url);render();saveView();host.scrollTop=0;return;}
      if(action==='notes'){controller.notes();return;}if(action==='retry-body'){render();return;}
      if(action==='retry-finish'){finishTimed();return;}if(action==='load'){load();return;}if(action==='save'){save();render();return;}
      if(action==='saved'){HazzardRouter.go('?chapter=bank#saved');return;}
      if(['flags','questions'].includes(action)){flagsView=action==='flags';savedView=action==='saved';missedOnly=false;if(action==='questions'){savedOnly=false;rebuildAnswered();}const url=new URL(location.href);url.hash=savedView?'saved':flagsView?'flags':'';url.searchParams.delete('q');url.searchParams.delete('saved');history.replaceState(history.state,'',url);render();host.scrollTop=0;return;}
      if(action==='practice-saved'&&listTab){HazzardRouter.go('?chapter=bank&saved=1');return;}
      if(action==='practice-saved'){savedOnly=true;savedView=flagsView=missedOnly=false;track=dependencies.activeTrack='both';filter=topic='all';sessionTopics=null;year=[];level=[];quick='all';quickIds=null;sort='source';position=0;const url=new URL(location.href);url.hash='';url.searchParams.delete('q');url.searchParams.set('saved','1');history.replaceState(history.state,'',url);render();host.scrollTop=0;return;}
      if(button.dataset.savedTopic!==undefined){listTab='';savedOnly=savedView=flagsView=missedOnly=false;filter='all';sessionTopics=null;topic=[button.dataset.savedTopic];year=[];level=[];position=0;rebuildAnswered();const url=new URL(location.href);url.hash='';url.searchParams.delete('saved');url.searchParams.delete('q');history.replaceState(history.state,'',url);render();host.scrollTop=0;return;}
      if(button.dataset.unflagAnswer){changeAnswerFlag(button.dataset.unflagAnswer,Number(button.dataset.flagAt));return;}
      if(button.dataset.undoFlag){writeFlag({id:button.dataset.undoFlag},true);render();return;}
      if(action==='reshuffle'){preferredVariant=null;seed=newSeed(seed);rebuildAnswered();position=0;render();host.scrollTop=0;host.querySelector('[data-mcq="reshuffle"]')?.focus({preventScroll:true});return;}
      if(action==='missed'){missedOnly=!missedOnly;if(missedOnly)crossed.clear();missedIds=null;retryAnswers.clear();if(!missedOnly)rebuildAnswered();position=0;render();host.querySelector('[data-mcq="missed"]')?.focus({preventScroll:true});return;}
      if(button.dataset.source==='practice'&&mockMode){changeSetting('generatedSelected',!generatedSelected);return;}
      if(button.dataset.source==='drill'){changeSetting('drillSelected',!drillSelected);return;}
      if(button.dataset.source==='articles'){articleSelected=!articleSelected;render();return;}
      if(button.dataset.source==='law'){
        const selected=!lawSelected();
        try{if(systemPrefs.selected){const saved=readSystem();saved.selected=false;saved.at=Date.now();HazzardStorage.setItem(SYSTEM_KEY,JSON.stringify(saved));systemPrefs=saved;}}catch{storageError='Source choice could not be saved.';render();return;}
        settings.sources=settings.sources.filter(id=>id!=='law');if(selected)settings.sources.push('law');save();render();return;
      }
      if(button.dataset.source){const id=button.dataset.source;settings.sources=settings.sources.includes(id)?settings.sources.filter(s=>s!==id):[...settings.sources,id];save();render();return;}
       if(action==='start'){const count=host.querySelector('#testQuestionCount');if(count&&!count.reportValidity())return;if(count)settings.length=count.valueAsNumber;newPaper();return;}
       if(action==='builder'){flushErrorRule();building=true;reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;const url=new URL(location.href);url.searchParams.delete('run');url.searchParams.delete('n');history.replaceState({...history.state,mcqReviewingPaper:false},'',url);render();host.scrollTop=0;return;}
       // Resume on the Create a test screen is the reader's own resume: the clock restarts.
       if(action==='resume'&&paper&&!paper.finished){HazzardPlan.pauseTimer(HazzardPlan.paperId(paper.ids),false);HazzardMCQView.liveTimer=HazzardPlan.paperId(paper.ids);}
       if(action==='resume'&&building){
         const url=new URL(location.href);url.searchParams.delete('n');url.searchParams.set('run','1');
         HazzardRouter.go(url,{state:{mcqReviewingPaper:false}});return;
       }
       if(action==='resume'){
        if(expiredTimedPaper())finishTimed(false);
        building=false;reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;position=paper.position;
        const builderURL=new URL(location.href);builderURL.searchParams.delete('run');builderURL.searchParams.set('n','builder');
        const url=new URL(location.href);url.searchParams.delete('n');url.searchParams.set('run','1');
        if(!paper.finished){
          if(url.href===location.href){if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(builderURL,history.state,true);else history.replaceState(history.state,'',builderURL);}
          if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(url,{...history.state,hazzardPreviousURL:builderURL.href,mcqReviewingPaper:false},false);
          else history.pushState({...history.state,hazzardPreviousURL:builderURL.href,mcqReviewingPaper:false},'',url);
        }else{
          if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(url,{...history.state,mcqReviewingPaper:false},true);
          else history.replaceState({...history.state,mcqReviewingPaper:false},'',url);
        }
        render();host.scrollTop=0;return;
      }
      if(button.dataset.filter){pinnedQuestionId=null;flushErrorRule();filter=button.dataset.filter;position=0;render();host.scrollTop=0;return;}
      const list=visible();
      if(action==='review'){reviewingPaper=true;position=Number(button.dataset.reviewPosition)||0;try{history.replaceState({...history.state,mcqReviewingPaper:true},'');}catch{}render();host.scrollTop=0;return;}
      if(action==='paper-score'){reviewingPaper=false;try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}render();host.scrollTop=0;return;}
      if(action==='retry-missed'){const missed=list.filter(q=>{if(!isScoredMockQuestion(q))return false;const s=stateFor(q),acc=q.accepted||[q.c];return !s.checked||!acc.includes(s.selected);});if(!missed.length)return;crossed.clear();reviewingPaper=false;paper.ids=[...new Set(missed.map(q=>q.id))];paper.answers={};paper.finished=false;delete paper.finishedAt;paper.startedAt=Date.now();paper.retry=true;position=0;paperPending=true;try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}save();render();host.scrollTop=0;return;}
      const q=list[position];if(!q)return;
      if(button.dataset.image!==undefined){openImage(button.querySelector('img'));return;}
      if(action==='try-again'){
        retakes.add(q.id);retryAnswers.delete(q.id);lastAnswer=null;rememberSitting();render();
        host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});host.querySelector('[data-option]')?.focus({preventScroll:true});return;
      }
      if(action==='generated-flag'&&generated(q)){
        const status=host.querySelector('[data-generated-status]');
        try{const entry=generatedFlags().filter(f=>f.id===q.id).sort((a,b)=>b.at-a.at)[0];changeAnswerFlag(q.id,entry?entry.at:null);host.querySelector('[data-generated-status]').textContent=storageError?'':entry?' Flag removed':' Flag saved';if(!storageError)HazzardTransient.arm('[data-generated-status]',()=>{const note=host.querySelector('[data-generated-status]');if(note)note.textContent='';});}catch{status.textContent=' Flag could not be saved; existing flags kept.';}return;
      }
      if(action==='flag'){
        flushErrorRule();
        if(personal.flags[q.id]?.hidden||systemPrefs.flags[q.id]?.hidden){HazzardRouter.go('?chapter=bank#flags');return;}
        if(writeFlag(q)){render();if(mockMode)save();}else render();return;
      }
      const state={...stateFor(q)};
      if(action==='undo'){
        if(lastAnswer?.id!==q.id)return;
        try{if(HazzardReview.read().items[q.id]?.at!==lastAnswer.reviewAt){lastAnswer=null;notice='Review state changed in another tab. Undo is no longer available.';sync();return;}}catch{storageError='Review state could not be read safely.';render();return;}
        if(lastAnswer.at!==state.at||!state.checked)return;
        try{if(pending.get(q.id)?.at!==lastAnswer.at&&readStore().answers[q.id]?.at!==lastAnswer.at){lastAnswer=null;sync();return;}}catch{storageError='The answer could not be read safely.';render();return;}
        const undo=lastAnswer,at=Math.max(Date.now(),state.at+1);
        const restored={...(undo.previousAnswer||empty()),at};
         try{HazzardReview.set(q.id,undo.previousReview);if(reviewMode){if(inReviewBatch(q)){reviewBatch.answers[q.id]={...(undo.previousBatchAnswer||empty()),at};rememberReviewBatch();}else if(todayMode){todayNewAnswers.set(q.id,restored);}}}catch{storageError='Review Undo could not be saved.';render();return;}
        if(todayMode){todayMisses.delete(q.id);persistTodaySession();}
        pendingLogs.delete(q.id);if(undo.log)pendingUndos.set(q.id,undo.log);answers.set(q.id,restored);pending.set(q.id,restored);
        if(freshSitting()||retakes.has(q.id)){if(undo.previousRetry)retryAnswers.set(q.id,undo.previousRetry);else retryAnswers.delete(q.id);}
        if(mockMode){if(undo.previousPaperAnswer)paper.answers[undo.paperId]={...undo.previousPaperAnswer,at};else delete paper.answers[undo.paperId];position=undo.position;paper.finished=undo.finished;paperPending=true;}
        save();lastAnswer=null;render();host.querySelector('[data-option="0"]')?.focus({preventScroll:true});return;
      }
      if(action==='next-unanswered'){
        const remaining=list.map((q,i)=>({q,i})).filter(x=>x.i!==position&&!stateFor(x.q).checked),next=remaining.find(x=>x.i>position)||remaining[0];
        if(next){position=next.i;render();host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});}return;
      }
      if(action==='end-paper'){
        const next=paperConfirm==='end'?null:'end';
         paperConfirm=next;paperConfirmTrigger=next?'end-paper':null;render();
        return;
      }
      if(action==='keep-paper'){
        const restore=paperConfirmTrigger||'end-paper';
        paperConfirm=null;paperConfirmTrigger=null;render();
        host.querySelector('[data-mcq="'+restore+'"]')?.focus({preventScroll:true});
        return;
      }
      if(action==='finish-paper'){
        paperConfirm=null;paperConfirmTrigger=null;
        if(timedRun()||expiredTimedPaper()){finishTimed();return;}
        if(paper){paper.finished=true;paper.finishedAt=paper.at=Date.now();reviewingPaper=false;paperPending=true;try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}save();render();host.scrollTop=0;}
        return;
      }
      if(action==='leave-ask'){
        const next=paperConfirm==='leave'?null:'leave';
         paperConfirm=next;paperConfirmTrigger=next?'leave-ask':null;render();
        return;
      }
      if(action==='resume-timed'){
        HazzardPlan.pauseTimer(HazzardPlan.paperId(paper.ids),false);HazzardMCQView.liveTimer=HazzardPlan.paperId(paper.ids);render();return;
      }
      if(action==='leave-paper'){
        pauseTimed();
        paperConfirm=null;paperConfirmTrigger=null;delete host.dataset.timedPaper;
        HazzardRouter.go(host.dataset.exitTo||'?practice=1');return;
      }
       if(action==='next'||action==='prev'){
         if(weakTopic){
           if(action==='prev'){
             if(position<=0)return;
             const target=weakURL(position-1);
             if(history.state?.hazzardPreviousURL===target.href)history.back();
             else HazzardRouter.go(target,{replace:true});
             return;
           }
           const pendingIndex=list.findIndex(item=>!stateFor(item).checked);
           const finished=pendingIndex<0;
           const next=finished?list.length:position+1<list.length?position+1:pendingIndex;
           if(updateWeakSession(saved=>{
             saved.resume=Math.max(saved.resume,Math.min(next,list.length-1));
             if(finished)saved.finished=true;
           }))HazzardRouter.go(weakURL(next));
           return;
         }
        if(action==='next'&&fixedPractice){
          const remaining=list.findIndex(item=>!stateFor(item).checked);
          if(remaining<0||position===list.length-1){
            position=remaining<0||directoryPick||todayMode&&!bonusMode?list.length:remaining;
            if(reviewMode){
              const batchIndex=position===list.length?-1:reviewBatch.ids.findIndex(id=>currentId(id)===list[position].id);
              rememberReviewPosition(batchIndex<0?reviewBatch.ids.length:batchIndex);
            }
            render();host.scrollTop=0;return;
          }
        }
        if(action==='next'&&position===list.length-1&&mockMode){
          if(paper.finished&&reviewingPaper){reviewingPaper=false;try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}render();host.scrollTop=0;return;}
          if(list.some(x=>!stateFor(x).checked)){
             paperConfirm='end';paperConfirmTrigger='next';render();
            return;
          }
          if(timedRun()||expiredTimedPaper()){finishTimed();return;}
          paper.finished=true;paper.finishedAt=paper.at=Date.now();reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;paperPending=true;
          try{history.replaceState({...history.state,mcqReviewingPaper:false},'');}catch{}
          save();render();host.scrollTop=0;return;
        }
        position=action==='next'?nextPosition(list):position-1;if(reviewMode){const batchIdx=reviewBatch.ids.findIndex(id=>currentId(id)===list[position].id);rememberReviewPosition(batchIdx>=0?batchIdx:reviewBatch.ids.length);}if(mockMode&&!paper?.finished)save();render();if(bankMode)host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});else host.scrollTop=0;return;
      }
      if(button.dataset.option===undefined)return;
      if(mockMode&&paper?.finished)return;
      const chosenIndex=Number(button.dataset.option);
      if(timedRun()){
        const saved=saveTimedChoice(q,{selected:chosenIndex,checked:true});
        const y=host.scrollTop;render(saved?'answer':false);host.scrollTop=y;return;
      }
       if(state.checked)return;
      const accepted=q.accepted||[q.c],annulledMock=mockMode&&!isScoredMockQuestion(q),isCorrect=!annulledMock&&accepted.includes(chosenIndex);
      function gradeChoice(){
        if(lifetime.signal.aborted||displayedQuestionId!==q.id)return;
        if(todayMode&&!bonusMode&&todaySession()?.run!==todayRun?.run){sync();return;}
        let baseStore,previousAnswer,previousReview;
        const rawStore=localStorage.getItem(KEY),rawReview=localStorage.getItem(HazzardReview.KEY),rawPaper=mockMode?localStorage.getItem(PAPER_KEY):null;
        try{
          baseStore=readStore(false);
          previousAnswer=currentAnswers(baseStore.answers)[q.id];
          previousReview=HazzardReview.withGradeTime(HazzardReview.read().items[q.id],previousAnswer);
        }catch{storageError='The previous answer could not be read safely.';render();return;}
        // A storage event can still be queued when a second tab grades this same new question.
        const inBatch=reviewMode&&inReviewBatch(q);
        const localNew=todayMode&&!inBatch?todayNewAnswers.get(q.id):null;
        if(todayMode&&!inBatch&&HazzardChanged.priorAnswer(q,previousAnswer)?.checked&&previousAnswer.at>=(localNew?.at||0)){sync();return;}
        const unsure=!!previousReview?.unsure;
        const at=Math.max(Date.now(),(answers.get(q.id)?.at||0)+1,(previousAnswer?.at||0)+1,(localNew?.at||0)+1);
        const nextState={selected:chosenIndex,checked:true,at};
         const todayTag=overdueMode?'review:'+(todaySession()?.run?todaySession().run+':':''):(bonusMode?'bonus:':inBatch?'review:':'new:')+(todayRun?todayRun.run+':':'');
         const eventId=(todayMode?'today:'+todayTag:'')+crypto.randomUUID();
        const log=annulledMock?null:logAction(q,'answer',eventId,at);
        if(log)log.entry[1]=isCorrect?'c':'w';
        const undo={id:q.id,previousReview,previousBatchAnswer:inBatch?reviewBatch?.answers[q.id]:todayMode?todayNewAnswers.get(q.id):reviewBatch?.answers[q.id],previousAnswer:previousAnswer?{...previousAnswer}:null,previousRetry:retryAnswers.get(q.id),paperId:mockMode?paperId(q):null,previousPaperAnswer:mockMode?paper.answers[paperId(q)]:null,position,finished:mockMode?paper.finished:false};
        try{
          const merged=mergeStore(baseStore,{version:1,answers:{[q.id]:nextState}});
          HazzardStorage.setItem(KEY,JSON.stringify(merged));
          if(!persistedAnswer(q.id,nextState))throw Error('Answer not persisted');
          if(!annulledMock){
            const savedRev=HazzardReview.set(q.id,HazzardReview.result(previousReview,{correct:isCorrect,unsure,review:inBatch}),inBatch?nextState:null);
            undo.reviewAt=savedRev.items[q.id].at;
          }else{
            undo.reviewAt=previousReview?.at;
          }
          if(mockMode&&paper){
            const pid=paperId(q),now=Date.now(),stored=HazzardStorage.readProtected(PAPER_KEY,()=>null);
            const baseAns=stored?.paper&&stored.paper.ids.length===paper.ids.length&&stored.paper.ids.every((x,i)=>x===paper.ids[i])?mergePaperAnswers(stored.paper.answers,paper.answers):paper.answers;
            const nextPaper={...paper,position,at:now,answers:{...baseAns,[pid]:nextState}};
            HazzardStorage.setItem(PAPER_KEY,JSON.stringify({version:1,settings,paper:nextPaper,at:now}));
            // Publish the in-memory paper only when all answer writes succeed.
          }
          if(!annulledMock && !log)throw Error('Attempt history unavailable');
          appendLog(log);
          if(mockMode && paper){paper=JSON.parse(localStorage.getItem(PAPER_KEY)).paper;paperPending=false;}
          storageError='';
        }catch(error){
          const previousValues=[[KEY,rawStore],[HazzardReview.KEY,rawReview]];
          if(mockMode)previousValues.push([PAPER_KEY,rawPaper]);
          storageError=rollbackAnswer(previousValues,error);
          render();return;
        }
        answers.set(q.id,nextState);
        if(freshSitting()||retakes.has(q.id))retryAnswers.set(q.id,nextState);
        const prior=HazzardChanged.priorAnswer(q,previousAnswer);
        if(prior?.checked&&Number.isInteger(prior.selected))lastTimes.set(q.id,{selected:prior.selected,at:prior.at});else lastTimes.delete(q.id);
        rememberSitting();
        // A Weak spots answer is a new attempt like any other (a right one closes the miss through the answer record);
        // the set keeps it.
        if(weakTopic&&!updateWeakSession(saved=>{
          saved.answers[q.id]??=nextState;
          saved.resume=Math.max(saved.resume,Math.min(position+1,list.length-1));
        }))return;
        if(reviewMode){
           if(inBatch){reviewBatch.answers[q.id]=nextState;rememberReviewBatch();}
          else if(todayMode)todayNewAnswers.set(q.id,nextState);
          if(todayMode){
            if(isCorrect)todayMisses.delete(q.id);else todayMisses.set(q.id,at);
            persistTodaySession();
          }
        }
        lastAnswer={...undo,at:nextState.at,log};const y=host.scrollTop;render('answer');host.scrollTop=y;
        host.querySelector('[data-mcq="next"]')?.focus({preventScroll:true});
        revealExplanationOnAnswer();
      }
      if(todayMode&&!inReviewBatch(q)&&navigator.locks){
        navigator.locks.request('hazzard-start-today:'+q.id,gradeChoice).catch(()=>{storageError='The answer could not be saved.';render();});
      }else gradeChoice();
    });
    listen(window,'hazzard-practice-settings-change',()=>{({generatedSelected,drillSelected}=readSettings());if(loaded){if(hiddenTarget&&!standoutHidden(hiddenTarget)){const id=hiddenTarget;hiddenTarget=null;notice='';jump(id);}else{const y=host.scrollTop;render();host.scrollTop=y;}}});
    listen(window,'hazzard-option-order-change',()=>{if(loaded&&controller.active){const y=host.scrollTop;render();host.scrollTop=y;}});
    listen(window,'hazzard-standout-change',()=>{if(hiddenTarget&&!standoutHidden(hiddenTarget)&&loaded){const id=hiddenTarget;hiddenTarget=null;notice='';jump(id);}else{position=0;sync();}});
    listen(window,'hazzard-bad-change',()=>{if(loaded){hiddenTarget=null;render();}});
    listen(window,'hazzard-saved-change',()=>{if(loaded){const y=host.scrollTop;render();host.scrollTop=y;}});
    listen(window,'hazzard-review-day',()=>{
      if(!reviewMode||!controller.active||!loaded||reviewBatch?.day===HazzardReview.day())return;
      // A new day starts a new Today set; an open Bonus set stays where it is.
      if(todayMode&&!bonusMode)HazzardRouter.go('?chapter=bank&review=1&today=1',{replace:true,force:true});
      else if(!bonusMode)sync();
    });
    sync();listen(window,'storage',event=>{
      const resetElsewhere=event.key===CURSORS_KEY&&todayMode&&!bonusMode&&todaySession()?.run!==todayRun?.run;
      if(resetElsewhere||
        event.key===KEY||event.key===LOG_KEY||event.key===PAPER_KEY||event.key===FLAGS_KEY||event.key===GENERATED_FLAGS_KEY||event.key===SAVED_KEY||event.key===SYSTEM_KEY||event.key===HazzardReview.KEY||event.key===null)sync();
    });listen(window,'pageshow',event=>{if(event.persisted)sync()});
    return controller;
  };
