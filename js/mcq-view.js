/* Question directories, daily practice and test interaction. */
window.HazzardMCQView = function({chapter,viewport,readerScroll,onShow,onNotes,onHeader,openImage,openNextSet,nextChapterQuestions,readOnlyChapter=false,restoringScreen=false},dependencies){
  const {
    KEY,LOG_KEY,PAPER_KEY,PLACE_KEY,SAVED_KEY,VIEW_KEY,appendLog,bad,badItems,chapterLabel,choicesOf,
    clearFailedErrorNote,crossHint,showCrossed,optionRowsHTML,crossouts,currentAnswers,currentId,defaultSettings,
    mountQuestionControls,drillTier,emptyLog,escape,failedNotes,generated,isAnnulledOfficial,
    grade,json,loadAliases,logAction,matchesLevel,matchesYear,membership,studyChapter,mergeLog,samePaper,mergePaperAnswers,mergeStore,migrateSaved,
    newSeed,normalizeSource,openPreview,optionOrder,persistedAnswer,plainText,practiceURL,preload,
    preview,bindSourceReturn,questionImagesHTML,questionNotes,questionScript,rawValue,readPaper,readPracticePlace,readSaved,
    savedQuestions,savedOn,readSettings,readStore,rememberPractice,retired,revealAnswerMark,revisionButtons,
    revisionStatus,rollbackAnswer,savedContent,sessionURL,shuffle,shuffledBank,sourceLabel,sourceLine,sourceTitle,
    stemHTML,testAnswerCount,testEligible,CURSORS_KEY,todaySession,resetReviewBatch,
    todayQuestions,nextPool,NEXT_SIZE,NEW_A_DAY,publishTodayProgress,topicChoicesOf,topicName,validLog,validTestLength,validView,
    writeCursor,pick,servable,explanationSection,finishExplanation
  }=dependencies;
    // The outgoing reader already saved its position. Layout and focus during a reload
    // may move the scroller before the restored question is ready.
    let keepReloadPosition=restoringScreen&&!!readPracticePlace();
    const lifetime=new AbortController();
    const listen=(element,type,handler,options={})=>element.addEventListener(type,handler,{...options,signal:lifetime.signal});
    const bankMode=chapter==='bank',mockMode=chapter==='mock',todayMode=bankMode&&new URL(location.href).searchParams.get('review')==='1';
    const resumePlace=readPracticePlace();
     let recoveringPlace=false;
    const host=HazzardMCQ.createViewport(viewport,bankMode?'Questions':mockMode?'Timed test':'Exam questions');host.hidden=true;
    if(bankMode&&!todayMode)host.classList.add('mcq-bank');
    const initialSource=normalizeSource(new URL(location.href).searchParams.get('source')||'');
    let items=[],topics=[],filter=['past','practice','all','law','articles','drill'].includes(initialSource)?initialSource:'all',year=[],level=[],topic='all',sort=bankMode?'shuffled':'source',seed=bankMode?newSeed():undefined,position=0,loaded=false,busy=false,paper=null,paperPending=false,storageError='',building=mockMode,settings=defaultSettings();
    // Track is session-only: reload retains the existing Subspecialty default.
    let track=dependencies.activeTrack;
     const params=new URL(location.href).searchParams;
     const attemptParams=new URLSearchParams(params);
     for(const name of ['q','practiceResume','askedTitle','findText','quick4'])attemptParams.delete(name);
     attemptParams.sort();
     // A Notebook note or highlight identifies the landing, not another attempt. Keep old routes readable.
     const notebookLink=bankMode&&!todayMode&&(params.has('errorNote')||params.has('answerHighlight'));
     const previousRoute=notebookLink?attemptParams.toString():null;
     if(notebookLink){attemptParams.delete('errorNote');attemptParams.delete('answerHighlight');}
     const attemptRoute=attemptParams.toString();
     const crossed=mockMode?{
       has:(id,index)=>!!paper?.crossed?.[id]?.[index],
       toggle(id,index){
         const stored=readPaper()?.paper;
         if(!samePaper(stored,paper)||stored.finished)throw Error(HazzardHealth.trouble.testChanged);
         const options={...stored.crossed?.[id]};
         const marked=options[index]=!options[index];
         paper={...stored,answers:mergePaperAnswers(stored.answers,paper.answers),
           crossed:{...stored.crossed,[id]:options}};
         paperPending=true;save();
         if(paperPending)throw Error(HazzardHealth.trouble.cross);
         return marked;
       },
       clear(){if(paper)delete paper.crossed;}
     }:crossouts(()=>weakTopic?'weak:'+weakTopic+':'+(weakSession?.token||params.get('weakRun')||''):
       attemptRoute+(todayMode?':'+(reviewBatch?.day||HazzardReview.day()):''),previousRoute);
     const directoryRun=!mockMode&&!todayMode&&params.has('startPractice');
    let preferredVariant=params.get('q');
     let bonusMode=todayMode&&params.get('bonus')==='1';
     const quickMode=todayMode&&!bonusMode&&params.get('quick4')==='1';
     let quickIds=null;
     // Clear overdue: a Bonus set of every overdue review (HazzardReview.overdueBatch), answers counted as Today's.
     const overdueMode=bonusMode&&params.get('overdue')==='1';
     // The day can advance while the doctor is still looking at an answer. Keep this
     // sitting on screen, but never let yesterday overwrite today's cursor or count.
     const priorDay=()=>todayMode&&!bonusMode&&reviewBatch?.day&&reviewBatch.day!==HazzardReview.day();
     let todayActive=null;
    let todayRun=null,gradeCatalog;
    const conceptsMode=!mockMode&&!todayMode&&bankMode&&params.get('concepts')==='1';
    const conceptCardId=!mockMode&&!todayMode&&bankMode?(params.get('concept')||''):'';
    let todayNewIds=[];
    let todayTopicData;
    const todayDrawn=new Set(),shownToday=new Set();
    let dayOrder=[];
    const todayNewAnswers=new Map();
    // Shared grades determine what can still be answered. Only attempts made in this session recommend a card.
    const todayMisses=new Map();
    function reconcileTodayAnswers(getAnswer,daily){
      // A Next questions set keeps the questions it was drawn with, each opening unanswered: only an answer given
      // after the set was drawn shows.
      if(reviewBatch.next){
        const since=answer=>answer?.checked&&answer.at>=(reviewBatch.at||0)?answer:null;
        reviewBatch.answers=Object.fromEntries(reviewBatch.ids.map(id=>[id,since(reviewBatch.answers[id])||since(getAnswer(id))]).filter(([,answer])=>answer));
        return;
      }
      daily??=todayQuestions(items,reviewBatch,bonusMode?null:todaySession());
      const allowed=new Set(daily.candidates.map(q=>currentId(q.id)));
      const pending=todayNewIds.filter(id=>allowed.has(id)&&!daily.ownedNew.has(id)).slice(0,daily.quota);
      const seen=new Set([...daily.ownedNew,...pending]);
      if(pending.length<daily.quota){
        const topics=HazzardStats.todayDrawTopics(todayTopicData);
        const weakAlready=[...seen].filter(id=>topics.weakIds.has(id)).length;
        const weakSlots=Math.max(0,Math.round((daily.quota+daily.ownedNew.size)/2)-weakAlready);
        const candidates=daily.candidates.filter(q=>!seen.has(currentId(q.id)));
        for(const id of pick('todayNew',{candidates,count:daily.quota-pending.length,day:reviewBatch.day,run:todayRun?.run,topics,weakSlots,prior:[...seen].map(id=>daily.byId.get(id)).filter(Boolean)})){
          pending.push(id);seen.add(id);
        }
      }
      const ids=[...new Set([...todayNewIds,...daily.ownedNew,...pending])].filter(id=>seen.has(id)&&daily.available(daily.byId.get(id)));
      todayNewIds=ids;
      for(const id of ids)todayDrawn.add(id);
      for(const id of ids){
        if(!daily.ownedNew.has(id)){todayNewAnswers.delete(id);continue;}
        const saved=daily.answerFor(id);
        if(saved)todayNewAnswers.set(id,saved);
      }
      reviewBatch.ids=bonusMode||Array.isArray(todaySession()?.reviewIds)?daily.dueIds:
        pick('todayReviews',{questions:daily.dueIds.map(id=>daily.byId.get(id)),day:reviewBatch.day,run:todayRun?.run});
      reviewBatch.answers=Object.fromEntries(daily.dueIds.filter(id=>daily.ownedDue.has(id)).map(id=>[id,daily.answerFor(id)]).filter(([,answer])=>answer?.checked));
    }
     const inReviewBatch=q=>!!reviewBatch?.ids?.some(id=>currentId(id)===q.id);
     function rememberReviewBatch(){
       if(todayRun||priorDay())return;
       if(bonusMode){
         HazzardScreenResume.keep({bonusBatch:reviewBatch});
       }else{
         // The shuffled order belongs to the device cursor. Keep the scheduled order in the review record.
         const scheduled=pick('todayBatch',{items,session:null}),included=new Set(reviewBatch.ids);
         const ids=[...new Set([...scheduled.ids,...reviewBatch.ids])].filter(id=>included.has(id));
         HazzardReview.rememberToday({...reviewBatch,ids,position:scheduled.position});
       }
     }
     function persistTodaySession(){
       if(!todayMode)return;
       const stored=!bonusMode&&todaySession(),same=stored?.run===todayRun?.run?stored:null;
       const quick4=quickIds?{ids:quickIds,activeId:todayActive}:bonusMode?history.state?.todaySession?.quick4:same?.quick4;
       const session={shownIds:[...new Set([...(same?.shownIds||[]),...shownToday])],order:dayOrder,day:reviewBatch?.day||HazzardReview.day(),activeId:quickMode?same?.activeId||null:todayActive,newIds:todayNewIds,
         ...(quick4?{quick4}:null),
         answers:{...(todayRun?reviewBatch.answers:null),...Object.fromEntries(todayNewAnswers)},misses:Object.fromEntries(todayMisses),
         ...(!bonusMode?{drawnIds:[...todayDrawn],reviewIds:reviewBatch.ids}:null),
         ...todayRun};
       try{HazzardScreenResume.keep({todaySession:session});}catch{}
       if(!bonusMode&&loaded&&!priorDay()&&todaySession()?.run===todayRun?.run)writeCursor('today',session);
    }
    function restoreTodayRun(session){
      const {run,size,dueLimit,earlierNewIds=[]}=session;
      todayRun={run,size,dueLimit,earlierNewIds};
      reviewBatch=resetReviewBatch(session);
      todayActive=session.activeId;
      todayNewIds=session.newIds.map(currentId);
      shownToday.clear();dayOrder=[];
      todayDrawn.clear();
      for(const id of session.drawnIds||session.newIds)todayDrawn.add(currentId(id));
      todayNewAnswers.clear();todayMisses.clear();
      for(const [id,at] of Object.entries(session.misses||{}))todayMisses.set(currentId(id),at);
    }
    const todayResetButtons=confirm=>confirm
      ? '<span id="today-reset-note">Draw a new set? Answers stay saved.</span> <button type="button" data-mcq="today-reset-confirm" aria-describedby="today-reset-note">Start again</button> <button type="button" data-mcq="today-reset-cancel">Cancel</button>'
      : '<button type="button" data-mcq="today-reset">Start today again</button>';
    const showTodayReset=()=>todayMode&&!bonusMode&&!quickMode&&loaded;
    const questionListLabel=(done,total)=>'List · '+done+' of '+total+' done';
    if(todayMode&&!bonusMode&&!quickMode)listen(window,'hazzard-today-progress',({detail:{done,total}})=>{
      // Midnight and another tab can publish before the visible question finishes updating.
      if(priorDay())return;
      const meter=host.querySelector('.review-progress progress'),button=host.querySelector('.review-progress .question-counter');
      if(!meter||!button)return;
      button.hidden=meter.hidden=total===0;
      if(!total)return;
      meter.max=total;meter.value=done;
      const text=button.querySelector('span'),label=questionListLabel(done,total);
      if(text.textContent!==label)text.textContent=label;
    });
    function resetToday(){
      const former=visible(),saved=todaySession();
      const run=crypto.randomUUID(),day=HazzardReview.day();
      const earlierNewIds=[...new Set([...(saved?.earlierNewIds||[]),...(saved?.drawnIds||saved?.newIds||[]),...todayDrawn].map(currentId))];
      const previous=reviewBatch.ids;
      const draw=todayQuestions(items,resetReviewBatch({day,reviewIds:previous}),{day,run,size:former.length,earlierNewIds,reviewIds:previous});
      const reviewIds=pick('todayReviews',{questions:draw.dueIds.map(id=>draw.byId.get(id)),day,run,previous});
      const newIds=pick('todayNew',{candidates:draw.candidates,count:Math.max(NEW_A_DAY,former.length-reviewIds.length),day,run,topics:HazzardStats.todayDrawTopics(todayTopicData)});
      const activeId=reviewIds[0]||newIds[0];
      if(!activeId)throw Error(HazzardHealth.trouble.emptyToday);
      const session={day,activeId,newIds,answers:{},misses:{},drawnIds:newIds,reviewIds,run,size:reviewIds.length+newIds.length,dueLimit:reviewIds.length,earlierNewIds};
      if(!writeCursor('today',session))throw Error(HazzardHealth.trouble.setSave);
      restoreTodayRun(session);
      position=0;
      persistTodaySession();
      dispatchEvent(new Event('hazzard-today-reset'));
    }
    let arrivalShown=false;
    const restoreSourceLink=bindSourceReturn(host,listen);
    const freshCollection=bankMode&&(params.has('openFilters')||params.has('startPractice'))&&!params.has('practiceResume')&&!location.hash&&!history.state?.mcqView&&!history.state?.hazzardTabReturn;
    const arrivalId=bankMode&&params.get('answerHighlight');
    const arrivalMark=arrivalId&&window.HazzardAnswerHighlights?.items().find(m=>m.id===arrivalId&&m.questionId===params.get('q'));
    HazzardMCQ.showMarkLanguage(arrivalMark?.questionId,arrivalMark?.language);
    const directoryPick=!mockMode&&!todayMode&&params.get('from')==='questions'&&params.has('q');
    // A practice set (Start questions, a chapter's Asked link, a Weak spots topic row): built once per start
    // by the picker (HazzardMCQ.pick 'set') and kept for this sitting in history.
    const practiceSetRun=!mockMode&&!todayMode&&params.get('set')==='1';
    // A directory start keeps the exact filtered rows. The separate Harrison review sheet offers open work.
    let setPool=null,emptySet=null;const setOpenWork={allowDue:false,unansweredOnly:params.get('unanswered')==='1'};
    const browsing=!mockMode&&!todayMode&&!conceptsMode&&!conceptCardId&&readerListRequest(params)&&
      (params.has('browse')||!bankMode||(!history.state?.mcqView?.id&&!history.state?.hazzardPracticeTab?.id&&
       !(history.state?.hazzardSnapshot?.mcq?.id&&!history.state?.hazzardSnapshot?.mcq?.browsing)));
     let directoryRows=null,directoryRemember,directoryMembers;
    function directoryURL(){
      const url=new URL(location.href);
      for(const key of ['q','from','set','redoSet','waitingPast','practiceResume','openFilters','startPractice','answerHighlight','errorNote','focus','quick','session','sitting','saved','concepts','concept','today'])url.searchParams.delete(key);
      url.searchParams.set('browse','1');url.hash='';
      if(bankMode)HazzardRouter.canonical(url);
      return url.search+url.hash;
    }
    let savedOnly=bankMode&&params.get('saved')==='1';
     let sitting=params.get('sitting')||'',sessionIds=params.has('session')?[...new Set(params.get('session').split(',').filter(id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id)))]:null;
     const askedSet=sessionIds!==null&&(params.get('asked')||(params.has('sectionPractice')?'section':null));
     const completeList=!!askedSet||directoryRun&&!params.has('setTitle')||params.has('weakConcept')||params.get('counted')==='1';
     const askedTitle=params.get('askedTitle')?.slice(0,120);
     host.classList.toggle('asked-practice',!!askedSet);
    const retrySession=sessionIds!==null&&params.get('retry')==='1';
    const weakTopic=retrySession&&params.get('weakTopic');
    const fixedPractice=!mockMode&&(todayMode||directoryRun||directoryPick||sessionIds!==null||savedOnly||!!sitting);
    host.classList.toggle('weak-practice',!!weakTopic);
    let weakSession=null;
    const clearedSlots=new Set();
    // A Back entry or shared link can outlive its set. Retain this attempt's
    // grades, but never reopen a slot cleared in another set as a blank retry.
    function reconcilePractice(){
      if(!freshSitting()||completeList||params.get('redoSet')==='1'||emptySet)return;
      const list=visible(),pending=list.filter(q=>!retryAnswers.has(q.id));
      if(!pending.length)return;
      const ready=new Set(pick('ready',{rows:pending,answers,...setOpenWork,allowDue:savedOnly||setOpenWork.allowDue}).map(q=>q.id));
      if(ready.size===pending.length)return;
      const at=list[position]?.id;
      for(const q of pending)if(!ready.has(q.id))clearedSlots.add(q.id);
      const after=visible(),index=after.findIndex(q=>q.id===at);
      position=index>=0?index:after.findIndex(q=>!doneInSet(q));
      if(position<0)position=after.length;
    }
    function weakURL(step){
      const url=new URL(location.href);
      url.searchParams.set('session',weakSession.ids.join(','));
      url.searchParams.set('weakRun',weakSession.token);
      url.searchParams.set('weakStep',String(step+1));
      return url;
    }
    const weakSwap=()=>({replace:true,state:{hazzardPreviousURL:history.state?.hazzardPreviousURL}});
    function updateWeakSession(update){
      try{
        weakSession=HazzardMistakeCards.updatePractice(weakTopic,weakSession.token,update);
        storageError='';
        return true;
      }catch(error){
        storageError=HazzardHealth.plain(error,HazzardHealth.trouble.weakSave);
        render();
        return false;
      }
    }
    const scoped=()=>!!sitting||sessionIds!==null||savedOnly;
     const specialScope=()=>directoryRun||directoryPick||scoped()||conceptsMode||!!conceptCardId;
    const sourceHasPapers=()=>['all','past','law','articles'].includes(filter);
    const matchesTrack=q=>(bankMode&&!sourceHasPapers())||track==='both'||(track==='Basic'?q.kind==='past'&&q.t.endsWith('-Basic'):!q.t.endsWith('-Basic'));
    const answers=new Map(),retryAnswers=new Map();
    let notice='';
    let collections={israeliSystem:{enabled:false,ids:[]},topicFallbacks:{}},lawIds=new Set(),articleIds=new Set(),drillSelected=readSettings().drillSelected,generatedSelected=readSettings().generatedSelected;
    // Fresh display: a set that serves questions again to be practised (practice sets, Missed, Saved, retries and
    // Weak spots) shows only this sitting's answers (retryAnswers); Try again clears one question on a list view.
    // lastTimes holds the answer each new attempt replaced, for the Last time line.
    const freshSitting=()=>practiceSetRun||retrySession||savedOnly;
    const retakes=new Set(history.state?.questionSitting?.retakes||[]),lastTimes=new Map(history.state?.questionSitting?.last||[]);
    for(const [id,answer] of history.state?.questionSitting?.retryAnswers||[]){
      if(retakes.has(id))retryAnswers.set(id,answer);
    }
    function rememberSitting(){
      const sitting={retakes:[...retakes],last:[...lastTimes]};
      if(retakes.size)sitting.retryAnswers=[...retryAnswers].filter(([id])=>retakes.has(id));
      try{HazzardScreenResume.keep({questionSitting:sitting});}catch{}
    }
    let reviewingPaper=mockMode&&!!history.state?.mcqReviewingPaper,pinnedQuestionId=null,paperConfirmTrigger=null;
    const notes=questionNotes(host,listen);
    const flushErrorRule=notes.flush;
    let displayedQuestionId=null,grading=false;
    let reviewBatch=null,hiddenTarget=null;
    const tick=setInterval(()=>{
      if(host.hidden||!loaded)return;
      const clock=host.querySelector('[data-mock-clock]');
      const timer=clock&&paperTimer();
      if(timer){const left=timeLeft(timer);if(left<=0)finishTimed();else{clock.textContent=HazzardPlan.clock(left);clock.classList.toggle('is-low',left<300);}}
    },1000);
    lifetime.signal.addEventListener('abort',()=>clearInterval(tick));
    // Looking back, by Previous or a row of List, Next goes one by one until an open question shows.
    let lookingBack=false;
    // A question opened from the Missed list of the result: Back returns there, to the same row and the same list.
    let missedPlace=null,missedAll=false;
    function toResult(){
      if(!missedPlace||position>=visible().length)return null;
      return ()=>{
        flushErrorRule();pinnedQuestionId=null;position=visible().length;
        if(todayMode)rememberReviewPosition(reviewBatch.ids.length);
        render();
      };
    }
    host.toResult=toResult;
    lifetime.signal.addEventListener('abort',()=>{if(host.toResult===toResult)host.toResult=null;});
    // Rows above the list can still be loading. Hold the row where it was until he moves on.
    function holdMissed(list,{id,top}){
      const row=list.querySelector('[data-id="'+id+'"]');if(!row)return;
      const hold=()=>{host.scrollTop+=row.getBoundingClientRect().top-host.getBoundingClientRect().top-top;};
      const watch=new ResizeObserver(hold),stop=()=>watch.disconnect();
      watch.observe(row.closest('.set-complete'));row.focus({preventScroll:true});
      for(const type of ['pointerdown','wheel','keydown'])host.addEventListener(type,stop,{once:true,passive:true,signal:lifetime.signal});
      setTimeout(stop,3000);
    }
    // Otherwise Next passes over the questions already answered in this set.
    function nextPosition(list){
      if(fixedPractice&&!directoryPick&&!savedOnly&&!lookingBack)return list.findIndex((q,i)=>i>position&&!doneInSet(q));
      return position+1<list.length?position+1:-1;
    }
    let answeredIds=new Set();
    // The list behind a question opened from a link (the bank without the questions answered by then, shuffled) is built
    // once per opening by the picker ('linked') and kept in this history entry, as a started set is (practiceSet). List,
    // Next and Prev give the same questions after a reload, an update, Back, a tab return and a reopen by the system.
    let linkedSet=bankMode&&Array.isArray(history.state?.linkedSet?.ids)?history.state.linkedSet:null;
     const ordinaryShuffled=()=>bankMode&&!specialScope()&&sort==='shuffled'&&!savedOnly&&!todayMode;
    function rebuildAnswered(){if(ordinaryShuffled())answeredIds=new Set(items.filter(doneInSet).map(q=>currentId(q.id)));}
    function answeredHidden(){return ordinaryShuffled()?visible(true).filter(q=>answeredIds.has(currentId(q.id))).length:0;}
    let evidence={questions:{},study:{}},chapterTitles={},bookChapters=[],harrisonSummaries=new Set(),viewTimer,restoringView=false,restoredViewUnchanged=false;
    function viewState(){const q=visible()[position],remembered=bankMode?HazzardStorage.readProtected(VIEW_KEY,()=>null):null;return q?{version:1,id:currentId(q.id),filter,year,level:remembered?remembered.level:level,topic,sort,sortChosen:true,...(seed===undefined?{}:{seed}),missedOnly:false,flagsView:false,missedIds:null,scroll:Math.max(0,host.scrollTop),at:Date.now()}:null;}
    function practiceScreen(){return mockMode?'mock':savedOnly?'saved-practice':'bank';}
    function savePracticePlace(){
       if(browsing||building||keepReloadPosition||conceptsMode||conceptCardId||weakTopic||directoryRun||directoryPick||practiceSetRun)return;
      if(!loaded||!controller.active||viewport.hidden||restoringView||!(bankMode||mockMode))return;
      const screen=practiceScreen(),q=visible()[position];
       if(todayMode||askedSet)return;
      rememberPractice(screen,{id:q?.id||null,scroll:host.scrollTop,...(mockMode?{building}:{}),...(['saved','saved-practice'].includes(screen)?{view:viewState()}:{})});
    }
    function saveView(){
       if(weakTopic)return;
      if(conceptsMode||conceptCardId)return;
      if(host.querySelector('[data-unavailable-question]'))return;
      if(browsing){directoryRemember?.();return;}
      savePracticePlace();
      if(!loaded||!controller.active||viewport.hidden||restoringView)return;
        if(sessionIds!==null||directoryRun||directoryPick||sitting){
         const cur=visible()[position];
         // A directory row is one history entry. Keep the address, trail and sitting on the same question.
         const url=new URL(location.href);
         if(directoryPick&&cur&&url.searchParams.get('q')!==cur.id)url.searchParams.set('q',cur.id);
         const sessionKey=directoryRun||directoryPick||sitting?url.search:params.get('session');
         const sessionView={sessionKey,id:cur?.id||null,finished:fixedPractice&&position>=visible().length,scroll:Math.max(0,host.scrollTop),back:lookingBack,missed:missedPlace,retryAnswers:freshSitting()||retakes.size?[...retryAnswers]:null};
         try{
           if(url.href!==location.href)HazzardRouter.commitUI(url,{...history.state,sessionView},true);
           else HazzardScreenResume.keep({sessionView});
         }catch{notice=HazzardHealth.trouble.position;}
        return;
      }
      if(savedOnly){
        const cur=visible()[position];
        try{HazzardScreenResume.keep({savedDrill:{id:cur?.id||null,finished:position>=visible().length,scroll:Math.max(0,host.scrollTop),missed:missedPlace,retryAnswers:[...retryAnswers]}});}catch{}
        return;
      }
      if(specialScope())return;
       if(todayMode){
         const id=visible()[position]?.id;
         todayActive=id||null;persistTodaySession();
         try{HazzardScreenResume.keep({reviewView:{id,finished:position>=visible().length,scroll:host.scrollTop,back:lookingBack,missed:missedPlace,run:todayRun?.run}});}catch{storageError=HazzardHealth.trouble.position;}
         return;
       }
      const view=viewState();if(!view)return;
      try{
        const url=new URL(location.href);if(bankMode&&url.searchParams.has('q'))url.searchParams.set('q',view.id);
        HazzardScreenResume.keep({mcqView:{...view,retryAnswers:[...retryAnswers]},...(linkedSet?{linkedSet}:null)},url);
        // Restoring a legacy view must not migrate or overwrite its saved bytes.
        if(bankMode&&!keepReloadPosition&&!restoredViewUnchanged&&savedContent(view)!==savedContent(HazzardStorage.readProtected(VIEW_KEY,()=>null)))HazzardStorage.setItem(VIEW_KEY,JSON.stringify(view));
      }catch{notice=HazzardHealth.trouble.position;}
    }
    function restoreView(view){
      if(todayMode||savedOnly)return false;
      if(!validView(view))return false;
      ({filter,topic,sort,seed}=view);restoredViewUnchanged=true;if(bankMode&&view.sortChosen!==true&&sort==='source')sort='shuffled';if(sort==='shuffled'&&seed===undefined)seed=newSeed();year=choicesOf(view.year);level=choicesOf(view.level);
      if(Array.isArray(view.retryAnswers))for(const[id,a]of view.retryAnswers)retryAnswers.set(currentId(id),a);
      preferredVariant=currentId(view.id);
      rebuildAnswered();answeredIds.delete(preferredVariant);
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
      restoredViewUnchanged=false;filter=topic='all';year=[];level=[];sort=bankMode?'shuffled':'source';if(sort==='shuffled'&&seed===undefined)seed=newSeed();savedOnly=false;
      if(!wasOrdinary)rebuildAnswered();
      id=currentId(id);
      // An entry that already holds this question's list goes on with it; any other opening builds one.
      if(!linkedSet?.ids.some(kept=>currentId(kept)===id))linkedSet=null;
      answeredIds.delete(id);hiddenTarget=null;if(bad(id))hiddenTarget=id;position=Math.max(0,visible().findIndex(q=>q.id===id));
      const url=new URL(location.href);url.searchParams.set('q',id);url.hash='';HazzardScreenResume.keep({mcqView:null},url);
      render();host.scrollTop=0;saveView();
      host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});
    }
    function practicePage(q){
      if(q.kind!=='practice')return null;
      const checked=q.sourceChecked||{},source=q.ref||'',locator=String(checked.locator||'');
      const parsed=window.HazzardEvidence?.parseHazzardReference?.(q.explanation||'',bookChapters);
      const named=/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(source),reviewed=/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(checked.source||'')||/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(locator)||!!parsed;
      const chapter=String(q.bookChapter||studyChapter(q)),own=bookChapters.find(c=>c.chapter===chapter);
      const inOwn=p=>!!own&&own.start<=p&&p<=own.end;
      const citePages=parsed?.ranges?.flatMap(r=>r.start===r.end?[r.start]:[r.start,r.end])||[];
      // A review locator may begin with another work's page numbers. Only its Hazzard clause
      // supplies printed pages, even if an earlier number also exists in this reader.
      const namedLocator=/Hazzard|\u05d4\u05d6\u05d0\u05e8\u05d3/i.test(locator);
      const local=namedLocator?HazzardEvidence.parseHazzardReference(locator,bookChapters):null;
      const locPage=namedLocator?local?.firstPage:reviewed?Number(locator.match(/(?:\bpp?\.?\s*|\u05e2\u05de[\u05f3']?\s*|^)(\d+)\b/i)?.[1]):0;
      const refPage=named?HazzardEvidence.parseHazzardReference(source,bookChapters)?.firstPage:0;
      const printed=Number(q.bookPage)
        ||(locPage&&parsed?.pageSet?.has(locPage)&&(inOwn(locPage)||!citePages.some(inOwn))?locPage:0)
        ||citePages.find(inOwn)||citePages[0]
        ||(locPage&&(inOwn(locPage)||!refPage||!inOwn(refPage))?locPage:0)
        ||refPage;
      if(printed){
        const destination=bookChapters.find(c=>c.start<=printed&&printed<=c.end);
        if(destination)return {chapter:destination.chapter,page:printed,available:true,
          support:!parsed&&!named&&printed===local?.firstPage?local:null};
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
      if(q.kind==='past')html+='<p class="mcq-source-note mcq-source-sitting" dir="auto">'+escape(sourceLabel(q))+'</p>';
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
    function resolveReadingTargets(q){
      if(!q)return null;
      const ref=q.officialReference||evidence.questions[q.id],practice=practicePage(q);
      const resolved=HazzardEvidence.resolveReferenceTarget(q,ref,bookChapters,practice);
      const reading=HazzardEvidence.questionReading(q,resolved,evidence.studyPassages,harrisonSummaries,ref);
      const proof=HazzardEvidence.companionPassages(q,ref,resolved,bookChapters);
      const withEvidence=href=>HazzardEvidence.evidenceLink(href,resolved,proof,q.o?.[q.c]);
      return {...resolved,...reading,readHref:withEvidence(resolved.readHref),refLinkHref:withEvidence(resolved.refLinkHref),
        extraReadLinks:resolved.extraReadLinks.map(link=>({...link,href:withEvidence(link.href)})),
        studyHref:withEvidence(reading.studyHref),sourceChapter:q.chapter,supportOnly:!!practice?.support};
    }
    // A finish-card list (saved topics, Missed) shows its first three entries and a Show all control for the rest.
    const firstRows=3;
    function showFirst(list,total=list.children.length,expand){
      if(list.nextElementSibling?.matches('.show-all'))list.nextElementSibling.remove();
      if(total<=firstRows)return;
      const rest=[...list.children].slice(firstRows);
      for(const entry of rest)entry.hidden=true;
      const all=document.createElement('button');all.type='button';all.className='show-all';
      all.textContent=list.matches('.practice-missed-list')?'Show all mistakes':'Show all saved reading';
      all.onclick=()=>{
        all.remove();
        if(expand)expand();
        else for(const entry of rest)entry.hidden=false;
      };
      list.after(all);
    }
    // Keep the newest usable link in each chapter. A saved question without
    // a relevant passage remains in Saved even when it has no reading row.
    async function showSavedReading(host,saved){
      const byId=new Map(items.map(q=>[currentId(q.id),q])),found=saved.map(r=>({...r,q:byId.get(r.id)})).filter(r=>r.q);
      try{
        const need=found.map(r=>r.q).filter(q=>!HazzardQuestionData.ready(q));
        if(need.length)await HazzardQuestionData.hydrate(need);
        const groups=new Map();
        for(const {q} of found){
          if(!host.isConnected)return;
          let href=resolveReadingTargets(q).readingHref;
          if(!href&&(q.chapter==='law'||q.chapter==='articles'||q.requiredCard||lawIds.has(q.id)||articleIds.has(q.id))){
            if(!window.HazzardLawCards)await HazzardLoadScript('js/law-cards.js');
            href=await HazzardLawCards.questionLesson(q.id);
          }
          if(!href)continue;
          const url=new URL(href,location.href),key=(url.searchParams.get('chapter')||'').replace(/^(\d+|law)s$/,'$1');
          if(!key)continue;
          url.searchParams.delete('examBack');
          if(!groups.has(key))groups.set(key,{href:url.search+url.hash,count:0});
          groups.get(key).count++;
        }
        if(!groups.size){
          host.previousElementSibling?.remove();host.remove();
          return;
        }
        host.innerHTML=[...groups].map(([key,g])=>'<a href="'+escape(g.href)+'"><span><bdi>'+escape(window.HazzardChapterLabel?.(key)||key)+'</bdi><small> · '+g.count+' saved</small></span></a>').join('');
        showFirst(host);
      }catch{if(host.isConnected)host.innerHTML='<p class="meta" role="alert">'+HazzardHealth.trouble.savedTopics+'</p>';}
    }
    function syncCompanionMetadata(q){
      const targets=(q&&!timedRun())?resolveReadingTargets(q):null;
      host.bookPassage=targets?HazzardEvidence.companionPassages(q,evidence.questions[q.id],targets,bookChapters):null;
      document.dispatchEvent(new CustomEvent('hazzard-question-change'));
    }
    function sync(){
      if(lifetime.signal.aborted||loaded&&priorDay())return;
      if(recoveringPlace&&!HazzardStorage.blocked(PLACE_KEY)&&readPracticePlace()){controller.active=false;HazzardRouter.go(practiceURL(),{replace:true});return;}
      const singleQuestionMode=loaded&&!browsing&&!(mockMode&&(building||(paper?.finished&&!reviewingPaper)));
      const activeId=singleQuestionMode?(host.querySelector('[data-bank-id]')?.dataset.bankId||pinnedQuestionId):null;
      const focusedInput=activeId?host.querySelector('[data-error-rule]:focus'):null;
      const focusedSnap=focusedInput?{value:focusedInput.value,start:focusedInput.selectionStart,end:focusedInput.selectionEnd}:null;
      const prevScroll=host.scrollTop;
      if(loaded)flushErrorRule();
      const savedRun=todayMode&&!bonusMode?todaySession():null;
      const restarted=savedRun?.run&&savedRun.run!==todayRun?.run;
      if(restarted)restoreTodayRun(savedRun);
      // A Bonus-route set (Next questions, Overdue reviews) lives in its history entry: a sync keeps it.
      if(todayMode&&items.length&&!todayRun&&!bonusMode){try{reviewBatch=pick('todayBatch',{items});}catch{storageError=HazzardHealth.trouble.reviews;}}
      try{const saved=mockMode?readPaper():readStore();if(mockMode){if(saved&&!paperPending){const wasLoaded=loaded&&!!paper;paper=saved.paper;settings=saved.settings;if(paper&&!wasLoaded)position=paper.position;}else if(paper&&!loaded)position=paper.position;}else{answers.clear();for(const [id,a]of Object.entries(saved.answers))answers.set(id,a)}storageError='';}
      catch{storageError=HazzardHealth.trouble.answers;}
       if(todayMode&&reviewBatch&&loaded){
         reconcileTodayAnswers(id=>answers.get(id));
         if(quickMode&&restarted)chooseQuick();
       }
      if(todayMode&&reviewBatch)position=reviewDisplayPosition();
      if(loaded){
        rebuildAnswered();
        reconcilePractice();
        if(activeId&&!mockMode&&!todayMode){
          answeredIds.delete(currentId(activeId));
          const nextList=visible();
          const idx=nextList.findIndex(q=>q.id===currentId(activeId));
          if(idx>=0)position=idx;
        }
      }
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
        if(mockMode){
          if(paper&&!building)paper.position=position;
          const stored=HazzardStorage.readProtected(PAPER_KEY,()=>null);
          if(!paperPending&&samePaper(stored?.paper,paper)){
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
      }catch(error){HazzardHealth.error('answer save',error);storageError=HazzardHealth.isQuota(error)?HazzardHealth.NOTEBOOK_FULL+' Keep this page open and choose Save again.':HazzardHealth.trouble.saveAgain;if(mockMode)paperPending=true;}
    }
    function tabView(){
      if(browsing){directoryRemember?.();return {browsing:true,directory:history.state?.hazzardDirectory||null};}
      return {id:visible()[position]?.id,position,track,filter,year,level,topic,sort,seed,savedOnly,building,reviewingPaper};
    }
    function restoreTabView(v){
      // A tab snapshot can predate finishing this sitting, for example after opening a chapter mid-set.
      if(!v||v.browsing||fixedPractice&&host.querySelector('.set-complete'))return;
      track=dependencies.activeTrack=v.track;filter=v.filter;year=v.year;level=v.level;
      topic=v.topic;sort=v.sort;seed=v.seed;savedOnly=v.savedOnly;
      building=v.building;reviewingPaper=!!v.reviewingPaper;
      rebuildAnswered();
      if(v.id)answeredIds.delete(currentId(v.id));
      const list=visible(),index=v.id?list.findIndex(row=>row.id===currentId(v.id)):-1;
      position=index>=0?index:Math.max(0,Math.min(v.position||0,list.length));
    }
    const controller={active:false,tabView,restoreTabView,dispose(){flushErrorRule();this.active=false;lifetime.abort();search.dispose();window.HazzardAnswerHighlights?.attach(null);host.remove();document.dispatchEvent(new CustomEvent('hazzard-question-change'));},search(){flushErrorRule();saveView();if(mockMode)HazzardScreenResume.keep({mcqMockView:{building}});search.open();},get hasUnsaved(){return paperPending},unsavedData(){const out={};if(paperPending&&paper)out.paper=JSON.parse(JSON.stringify({settings,paper}));return Object.keys(out).length?out:null;},flushErrorRule:()=>!notes.dirty||flushErrorRule(),sync,save,remember:()=>{flushErrorRule();saveView();},
      show(source){const norm=normalizeSource(source||'');if(['past','practice','all','law','articles','drill'].includes(norm)){filter=norm;position=0;HazzardScreenResume.keep({mcqView:null});}if(!bankMode&&!mockMode)HazzardScreenResume.keep({hazzardStudyMode:"questions"});controller.active=true;host.hidden=false;readerScroll.style.visibility='hidden';readerScroll.inert=true;onShow();if(!loaded)return load();else{rebuildAnswered();render();}},
      notes(){if(bankMode||mockMode)return;flushErrorRule();HazzardScreenResume.keep({hazzardStudyMode:"notes"});saveView();controller.active=false;displayedQuestionId=null;host.hidden=true;window.HazzardAnswerHighlights?.attach(null);readerScroll.style.visibility='';readerScroll.inert=false;onNotes();document.dispatchEvent(new CustomEvent('hazzard-question-change'));}
    };
    const search=HazzardQuestionSearch.mount({host,
      getItems:async (all,chapterQuery,report)=>{
        if(!loaded)throw Error(HazzardHealth.trouble.loading);
        let pool=items;
        if(!all){
          if(mockMode)pool=builderPool();
          else pool=visible(true);
        }
        // Scoped searches use only the questions present in this queue.
        if(chapterQuery){const members=await HazzardPracticeDirectory.chapterIds(chapterQuery);pool=pool.filter(q=>members.has(q.id));}
        const activePool=pool.filter(servable());
        const textMap=activePool.some(q=>!HazzardQuestionData.ready(q))?await HazzardQuestionData.loadSearchText(report):null;
        const saved=readSaved().questions;
        return activePool.map(q=>{
          const entry=textMap?.get(q.id);
          const stem=(q.q&&plainText(q.q))||entry?.stem||'';
          const opts=HazzardQuestionData.ready(q)?q.o:(entry?.options||[]);
          const he=q.he||entry?.he;
          const expl=HazzardQuestionData.ready(q)?(q.explanation||''):(entry?.extra||'');
          return {id:q.id,kind:q.kind,wording:q.wording,t:q.t,examNumber:q.examNumber,accepted:q.accepted,stem,he,
            answer:HazzardChanged.priorAnswer(q,answers.get(q.id)),saved:saved[q.id]?.saved,
            text:[q.id,sourceLabel(q),q.t,studyChapter(q)?'Chapter '+studyChapter(q):'',stem,...opts,he?.q,...(he?.o||[]),expl].join(' ')};
        });
      },
      openQuestion:(id,leave,query)=>{flushErrorRule();saveView();HazzardRouter.go('?chapter=bank&q='+encodeURIComponent(id)+(query?'&findText='+encodeURIComponent(query):''));}
    });
    const empty=()=>({selected:null,checked:false});
    const lastDay=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',day:'2-digit',month:'2-digit',year:'numeric'});
    // The practice set's questions in their drawn order: a directory set lists them, any other set names them.
    function showSet(ids){
      const byId=new Map(items.map(q=>[q.id,q])),rows=ids.map(id=>byId.get(currentId(id))).filter(q=>q&&(!params.has('weakDrill')||HazzardMCQ.inSyllabusMix(q)));
      if(directoryRun)directoryRows=rows;else sessionIds=rows.map(q=>q.id);
    }

    const questionTopic=q=>topicName(topics[q.topic])||chapterLabel(q,chapterTitles)||'';
    let savedSelection;
    function paperId(q){return paper.ids.filter(id=>currentId(id)===q.id).sort((a,b)=>(paper.answers[b]?.at??-1)-(paper.answers[a]?.at??-1))[0]||q.id;}
    function stateFor(q){const saved=todayMode?((inReviewBatch(q)?reviewBatch.answers[q.id]:todayNewAnswers.get(q.id))||empty()):mockMode?(paper.answers[paperId(q)]||empty()):freshSitting()||retakes.has(q.id)?(retryAnswers.get(q.id)||empty()):(answers.get(q.id)||empty());return HazzardChanged.priorAnswer(q,saved);}
    function doneInSet(q){return HazzardMCQ.answered(q,stateFor(q));}
    // The set's misses (the picker's mistakes rule); outside a fresh sitting the first try decides.
    function setScore(list){
      let log=null;
      if(!todayMode&&!freshSitting()){try{log=mergeLog(emptyLog(),rawValue(LOG_KEY,validLog,emptyLog)).items;}catch{}}
      return HazzardMCQ.measure(list,stateFor,{log});
    }
    // Keep the original score. A later correct attempt clears only the work still to review.
    function remainingMisses(misses){
      const pending=new Set(pick('mistakes',{list:misses,stateOf:q=>{
        const attempt=stateFor(q),latest=answers.get(q.id);
        return attempt?.checked&&latest?.checked&&latest.at>=attempt.at?latest:attempt;
      }}));
      return misses.filter(q=>pending.has(q.id));
    }
    listen(host,'click',event=>{
      if(event.target.closest('[data-directory-back]')&&history.state?.hazzardDirectoryBack){event.preventDefault();history.back();return;}
    });
    function reviewDisplayPosition(){
      const list=visible(),active=todayActive?list.findIndex(q=>q.id===currentId(todayActive)):-1;
      if(active>=0)return active;
      const firstUnchecked=list.findIndex(q=>!doneInSet(q));
      return firstUnchecked<0?list.length:firstUnchecked;
    }
    // Next questions on a finish card: the set still open (it continues), else the size of a new draw.
    function nextSetSize(){
      const left=!bonusMode||overdueMode?openNextSet?.()?.left:0;
      return left?{count:left,open:true}:{count:Math.min(NEXT_SIZE,nextPool(items).length),open:false};
    }
    function rememberReviewPosition(index){
       if(!bonusMode)return;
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
      if(host.hidden||!host.getClientRects().length||paperConfirm)return;
      const control=HazzardMCQ.pressedControl(e,host);
      if(control){e.preventDefault();control.click();}
    });
    // One redraw asks for the visible list several times (the question, the answered count, the saved place).
    // It is filtered and shuffled once per redraw; nothing outside a redraw reuses a list.
    let redrawLists=null;
    const bankLists=new Map();
    function visible(includeAnswered=false){
      if(!redrawLists)return visibleNow(includeAnswered);
      const key=includeAnswered;
      if(!redrawLists.has(key))redrawLists.set(key,visibleNow(includeAnswered));
      return redrawLists.get(key);
    }
    function visibleNow(includeAnswered){
      const rows=selectedRows(includeAnswered);
      return clearedSlots.size?rows.filter(q=>!clearedSlots.has(q.id)):rows;
    }
    function todayRows(){
      const byId=new Map(items.map(q=>[q.id,q])),allowed=servable();
      const dueQs=(reviewBatch?.ids||[]).map(id=>byId.get(currentId(id))).filter(q=>allowed(q)&&HazzardMCQ.inSyllabusMix(q));
      const seen=new Set(dueQs.map(q=>q.id)),newQs=[];
      for(const id of todayNewIds){
        const q=byId.get(currentId(id));
        if(q&&!seen.has(q.id)&&allowed(q)){seen.add(q.id);newQs.push(q);}
      }
      // An alternate case stands for the question it returns.
      const twice=bonusMode||dayOrder.length?null:new Set(HazzardMCQ.missedTwice(items));
      const leads=twice?dueQs.filter(q=>!doneInSet(q)&&twice.has(byId.get(reviewBatch.returned?.[q.id]||q.id))):[];
      const rows=HazzardMCQ.todayOrder(dueQs,newQs,bonusMode?null:dayOrder,leads);
      if(!bonusMode)dayOrder=rows.map(q=>q.id);
      return rows;
    }
    function quickDraw(rows,prior=[]){
      return pick('quickFour',{rows,review:inReviewBatch,done:doneInSet,next:reviewBatch.next,prior});
    }
    function chooseQuick(saved,restore=false){
      const rows=todayRows(),byId=new Map(rows.map(q=>[q.id,q]));
      const kept=Array.isArray(saved?.ids)?saved.ids.map(currentId).filter(id=>byId.has(id)).slice(0,4):[];
      if(kept.length&&(restore||kept.some(id=>!doneInSet(byId.get(id))))){
        const fill=kept.length<saved.ids.length?quickDraw(rows.filter(q=>!kept.includes(q.id)),kept.map(id=>byId.get(id))):[];
        quickIds=kept.concat(fill).slice(0,4);todayActive=saved.activeId;
      }else{
        quickIds=quickDraw(rows);
        todayActive=quickIds[0]||null;
      }
    }
    function selectedRows(includeAnswered){
      if(directoryRows)return directoryRows;
      if(todayMode){
        const rows=todayRows();
        if(!quickIds)return rows;
        const byId=new Map(rows.map(q=>[q.id,q]));
        return quickIds.map(id=>byId.get(id)).filter(Boolean);
      }
      const badFlags=badItems();
      const allowed=servable({flags:badFlags,inspect:savedOnly||mockMode?null:hiddenTarget});
      if(mockMode){const byId=new Map(items.map(q=>[q.id,q]));return paper?paper.ids.map(id=>byId.get(currentId(id))).filter(q=>allowed(q)&&testEligible(q,paper.track)):[];}
      if(sessionIds!==null){
        const byId=new Map(items.map(q=>[q.id,q]));
        return sessionIds.map(id=>byId.get(currentId(id))).filter(allowed);
      }
      if(savedOnly){
        const rows=pick('saved',{items,order:sort,seed});
        return savedSelection?rows.filter(q=>savedSelection.has(q.id)):rows;
      }
      // Everything the bank's filter, order and shuffle depend on. A tap that changes none of it reuses the list
      // instead of filtering and shuffling the whole bank again (about half a second a tap on a mid-range phone).
      const stamp=JSON.stringify([includeAnswered,sitting,track,filter,year,level,topic,sort,seed,preferredVariant,hiddenTarget,badFlags]);
      const parts=[items,items.length,answeredIds,answeredIds.size,lawIds,articleIds,linkedSet];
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
      const linked=ordinaryShuffled()&&!includeAnswered;
      if(linked&&linkedSet)return linkedRows(allowed);
      let list=items.filter(q=>(!sitting||q.t===sitting)&&matchesTrack(q)&&allowed(q)&&(filter==='all'||filter==='law'&&lawIds.has(q.id)||filter==='articles'&&articleIds.has(q.id)||filter==='drill'&&drillTier(q)||q.kind===filter)&&matchesYear(q,year)&&(bankMode||matchesLevel(q,level))&&topicMatches(q));
      if(sitting)return list.sort((a,b)=>(a.examNumber-b.examNumber)||(a.sourceIndex-b.sourceIndex));
      if(linked){
        linkedSet={ids:pick('linked',{rows:list,answered:answeredIds,seed,law:filter==='law',preferred:preferredVariant})};
        return linkedRows(allowed);
      }
      if(bankMode&&sort==='shuffled')return shuffledBank(list,seed,filter==='law');
      if(bankMode)list.sort((a,b)=>Number(generated(a))-Number(generated(b))||(filter==='law'?(a.kind!=='past')-(b.kind!=='past'):0)||(sort==='topic'?(topics[a.topic]||'').localeCompare(topics[b.topic]||'')||a.t.localeCompare(b.t)||a.sourceIndex-b.sourceIndex:a.t.localeCompare(b.t)||a.topic-b.topic||a.sourceIndex-b.sourceIndex));
      if(!bankMode)list.sort((a,b)=>Number(generated(a))-Number(generated(b)));
      return list;
    }
    // The kept list's questions as this release serves them: a question since retired drops out, the others keep their order.
    function linkedRows(allowed){
      const byId=new Map(items.map(q=>[q.id,q]));
      return [...new Set(linkedSet.ids.map(id=>byId.get(currentId(id))))].filter(q=>q&&allowed(q));
    }
    function topicMatches(q){
      const selected=topicChoicesOf(topic);
      return !selected.length||selected.some(id=>id==='law'?lawIds.has(q.id):
        id==='articles'?articleIds.has(q.id):membership(q).includes(Number(id)));
    }
    function collectionName(){
      if(conceptsMode||conceptCardId)return 'Weak spots';
       if(quickMode)return 'Quick 4';
       if(todayMode)return overdueMode?'Overdue reviews':bonusMode?'Next questions':'Today';
       if(savedOnly)return 'Saved questions';
       if(weakTopic)return params.get('weakTopics')||'Weak spots practice';
       // Only a set of printed exam questions was asked in exams.
       if(askedSet){
         const asked=new Set(sessionIds.map(currentId));
         return (items.some(q=>q.kind==='practice'&&asked.has(q.id))?'Questions':'Asked in exams')+(askedTitle?' · '+askedTitle:'');
       }
      if(practiceSetRun&&params.get('setTitle'))return params.get('setTitle').slice(0,120);
      if(retrySession&&params.get('from')==='tutor')return 'Untimed test';
       if(retrySession&&params.get('from')==='past-exam')return 'Past exam practice';
       if(retrySession&&params.get('from')==='missed')return 'Missed questions';
       if(params.has('weakDrill'))return 'Weak-topic drill';
       if(retrySession)return params.has('weakConcept')?'Weak spots practice':params.has('chapterMisses')?'Practice missed':params.get('from')==='set'?'Review mistakes':'Today\u2019s mistakes';
      return 'Questions';
    }
    // The refusal is named at the top of the page. The tapped choice can be a screen below it.
    const refuse=message=>{storageError=message;render();host.scrollTop=0;};
    const storageAlertHTML=()=>storageError?'<p role="alert">'+escape(storageError)+'</p>'+(paperPending?'<button type="button" data-mcq="save">Save again</button>':''):'';
    const statusBanners=()=>(notice?'<p class="meta" role="status">'+escape(notice)+'</p>':'');
     function header(list){
       if(conceptsMode||conceptCardId)return storageAlertHTML()+statusBanners();
        if(directoryRun)return storageAlertHTML();
      if(mockMode&&paper){
        const selectedCount=HazzardMCQ.measure(list,stateFor).done,missing=paper.ids.length-list.length;
        if(paper.finished){
          if(!reviewingPaper)return storageAlertHTML()+statusBanners();
          return storageAlertHTML()+'<h1 class="practice-sr-title">Test answers</h1><div class="paper-progress"><strong>'+(paper.retry?'Retry · ':'')+'Question '+(position+1)+' of '+list.length+'</strong><span>'+selectedCount+' answered</span></div>'+
          (missing?'<p class="meta">'+missing+' saved questions are unavailable.</p>':'')+
          '<div class="mock-paper-tools" style="display:flex;flex-wrap:wrap;gap:8px;margin-block:4px"><button class="quiet" data-mcq="paper-score">Back to result</button><button class="quiet" data-mcq="builder">Create a test</button></div>'+statusBanners();
        }
        const timed=timedRun();
        const marked=history.state?.timedTestMarks?.includes(list[position]?.id)||false;
        return storageAlertHTML()+'<h1 class="practice-sr-title">Timed test</h1><div class="sim-exam-header"><div class="sim-bar"><span>Question '+(position+1)+' of '+list.length+'</span>'+
          (timed?'<span class="exam-countdown">Time left <strong data-mock-clock role="timer" aria-label="Time remaining">'+HazzardPlan.clock(timeLeft())+'</strong></span>':'')+'</div><div class="sim-tools">'+
          (timed?listButton(HazzardIcon('list')+'List'):'')+'<button type="button" data-mcq="end-paper" aria-label="Finish test" aria-expanded="'+(paperConfirm==='end')+'">Finish</button>'+
          (timed?'<button type="button" data-mcq="leave-ask" data-sim="exit" aria-label="Pause test">Pause</button><button type="button" data-mcq="mark-test" aria-pressed="'+marked+'">'+HazzardIcon('flag')+'Mark</button>':'')+'</div></div>'+
          (missing?'<p class="meta">'+missing+' saved questions are unavailable.</p>':'')+
            (paperConfirm?'<dialog class="sim-confirm sim-submit-sheet" aria-labelledby="test-confirm-title"><h2 id="test-confirm-title">Finish test?</h2><p>'+(list.length-selectedCount?(list.length-selectedCount)+' of '+list.length+' questions not answered.':'All '+list.length+' questions answered.')+'</p><div class="sim-leave-actions"><button class="primary" data-mcq="finish-paper">Finish test</button><button data-mcq="keep-paper" autofocus>Continue test</button></div></dialog>':'')+statusBanners();
      }
      if(todayMode){
        const progress=!bonusMode&&loaded&&!priorDay()?publishTodayProgress(items):HazzardMCQ.measure(list,stateFor);
        const {done,total}=quickMode?HazzardMCQ.measure(list,stateFor):progress;
        const yesterday=priorDay()?'<span class="today-reset">Yesterday</span>':'';
        const listControl=total||showTodayReset()?'<button type="button" class="question-counter" data-mcq="navigate">'+HazzardIcon('list')+'<span>'+(total?questionListLabel(done,total):'List')+'</span></button>':'';
        const meter=total?'<progress max="'+total+'" value="'+done+'" aria-label="Questions answered"></progress>':'';
        return storageAlertHTML()+'<div class="review-session"><h1 class="practice-sr-title">'+collectionName()+'</h1>'+
           (listControl?'<div class="review-progress">'+meter+listControl+'</div>':'')+yesterday+'</div>'+
          statusBanners();
      }
      if((directoryPick||bankMode&&params.has('q'))&&!specialScope()){
        return storageAlertHTML()+(chapter==='law'?'<p class="meta mcq-law-note">Israeli law: past-exam items and Israeli-law practice are the target; Hazzard practice items use US law.</p>':'')+statusBanners();
      }
      if(bankMode||!mockMode)return storageAlertHTML()+statusBanners();
      let html=storageAlertHTML();
      html+=statusBanners();
      return html;
    }
    const resultMenu={};
    function score(list){
      const {total,right:correct,misses,pending}=HazzardMCQ.measure(list.filter(isScoredMockQuestion),stateFor);
      const missed=new Set([...misses,...pending].map(q=>q.id)),missedCount=missed.size,unscored=list.length-total;
      const blank=pending.length;
      const pct=total?Math.round(100*correct/total):0;
      const groups=new Map();
      for(const q of list){
        if(!isScoredMockQuestion(q))continue;
        const title=chapterLabel(q,chapterTitles)||'Other questions',id=String(q.chapter||'');
        const g=groups.get(id)||{title,id,total:0,right:0};g.total++;if(!missed.has(q.id))g.right++;groups.set(id,g);
      }
      const chapters=[...groups.values()].sort((a,b)=>a.right/a.total-b.right/b.total||a.title.localeCompare(b.title)).map(g=>{
        const url=/^\d+$/.test(g.id)||g.id==='law'?'?chapter='+g.id+'s&amp;focus=revision':g.id==='articles'?'?chapter=articles':'';
        return '<li><span>'+escape(g.title)+' · '+g.right+'/'+g.total+'</span>'+(url?'<a href="'+url+'">Revision</a>':'')+'</li>';
      }).join('');
      // A timed test's time taken is the time its clock ran (pauses excluded, never more than its limit), the same clock as
      // its time left; an untimed test's is the time from start to finish.
      const clock=HazzardPlan.timer(),timed=clock&&clock.paperId===HazzardPlan.paperId(paper.ids)&&clock.start>=paper.startedAt-60000;
      const taken=timed?Math.min(clock.limit,((clock.pausedAt||paper.finishedAt)-clock.start)/1000):(paper.finishedAt-paper.startedAt)/1000;
      const elapsed=paper.startedAt&&paper.finishedAt?'<p class="meta">Time taken: '+HazzardPlan.clock(Math.max(0,Math.round(taken)))+'</p>':'';
       return HazzardSetComplete.html({screen:'Test result',title:'Your score',score:correct+' / '+total,notes:'<p>'+pct+'% correct'+(missedCount>blank?' · '+(missedCount-blank)+' missed':'')+(blank?' · '+blank+' not answered':'')+'</p>'+elapsed+(unscored?'<p class="meta">'+unscored+' annulled official '+(unscored===1?'question was':'questions were')+' not scored and remain'+(unscored===1?'s':'')+' available in Review answers.</p>':''),steps:[{label:'Review answers',attrs:'data-mcq="review"'},
         missedCount?{label:(blank?'Retry missed or unanswered':'Retry missed')+' ('+missedCount+')',attrs:'data-mcq="retry-missed"'}:null,
         {label:'Create a test',attrs:'data-mcq="builder"'},HazzardSetComplete.practice()]})+'<section class="result-details"><h2>Score by chapter</h2><ul>'+chapters+'</ul><h2>Questions</h2><ol class="directory-list"></ol></section>';
    }

    // What a finished set offers next (after Review mistakes), most useful first. Today's cards and the review queue list their own.
    function nextSteps(){
      const {WEAK,TODAY,EXAMS,back,practice,origin}=HazzardSetComplete,from=origin();
      if(weakTopic||params.has('weakDrill')){
        const after=HazzardMistakeCards.afterTopic(weakTopic?weakTopic.split(':')[0]:'');
        return [{label:'Next weak spot',ready:after.then(({next})=>next)},
          weakTopic?{label:'Read the summary',ready:after.then(({summary})=>summary)}:null,back('Weak spots',WEAK)];
      }
      if(params.has('weakConcept'))return [back('Weak spots',WEAK),from];
      if(savedOnly)return [practice(),back('Saved questions','?stats=1#saved')];
      if(sitting&&!directoryRun&&!directoryPick)return [back('Full past papers',EXAMS),practice()];
      if(retrySession)return [from||(params.get('from')==='past-exam'?back('Full past papers',EXAMS):params.get('from')==='today'?back('Today',TODAY):null),practice()];
      if(!bankMode){
        const next=nextChapterQuestions?.(chapter);
        return [next?{label:'Next chapter\u2019s questions',href:next}:null,
          {label:'Read the summary',href:chapter==='articles'?'?chapter=articles':'?chapter='+chapter+'s&focus=full'},from||back('Questions',directoryURL())];
      }
      return [from||(directoryRun||directoryPick?back('Questions',directoryURL()):null),practice()];
    }

    let bodyTurn=0,paperConfirm=null,openingFailure;
    // Timed papers keep answers hidden until the paper ends; the clock lives in the study-plan store.
    function paperTimer(){
      if(!mockMode||!paper||paper.finished)return null;
      const timer=HazzardPlan.timer();
      return timer&&!timer.done&&timer.paperId===HazzardPlan.paperId(paper.ids)?timer:null;
    }
    function timeLeft(t=paperTimer()){return t?t.limit-((t.pausedAt||Date.now())-t.start)/1000:0;}
    function expiredTimedPaper(){const t=paperTimer();return !!t&&timeLeft(t)<=0;}
    function timedRun(){return timeLeft()>0;}
    let finishError='';
    function currentTimedPaper(){
      const stored=readPaper()?.paper;
      if(!samePaper(stored,paper))throw Error(HazzardHealth.trouble.testChanged);
      return {...stored,answers:mergePaperAnswers(paper.answers,stored.answers)};
    }
    function saveTimedChoice(q,change){
      try{
        if(HazzardStorage.blockedKeys().includes(PAPER_KEY))throw Error(HazzardHealth.trouble.testHistory);
        const draft=currentTimedPaper();
        if(draft.finished){paper=draft;return;}
        const id=paperId(q),previous=draft.answers[id]||empty(),at=Math.max(Date.now(),(previous.at||0)+1);
        const timing=window.HazzardDebug?.study?.answerClock(q);
        draft.answers[id]={...previous,...change,at,...(timing?{timing}:{})};
        draft.position=position;draft.at=at;
        HazzardStorage.setItem(PAPER_KEY,JSON.stringify({version:1,settings,paper:draft,at}));
        paper=draft;paperPending=false;storageError='';
        return true;
      }catch(error){
        HazzardHealth.error('answer save',error);
        storageError=HazzardHealth.plain(error,HazzardHealth.trouble.save);
        return false;
      }
    }
    function finishTimed(shouldRender=true){
      if(!paper||paper.finished)return;
      const written=[];
      try{
        const blocked=HazzardStorage.blockedKeys();
        if([KEY,HazzardReview.KEY,LOG_KEY,PAPER_KEY].some(key=>blocked.includes(key)))throw Error(HazzardHealth.trouble.examRestore);
        const draft=currentTimedPaper();
        if(!draft.finished){
          const baseStore=readStore(false),previousAnswers=currentAnswers(baseStore.answers),review=HazzardReview.read();
          const history=rawValue(LOG_KEY,validLog,emptyLog),attempts=emptyLog(),grades={};
          const byId=new Map(items.map(q=>[q.id,q]));
          // The phone can end after the grades are written and before the test is closed. Such a test is only
          // closed now: the study record already holds every one of its answers, and they count once. The test carries the
          // moment its hand-in began, so an answer given to the same question outside the test is never taken for its own.
          const begun=draft.submitting;
          const chosen=Object.entries(draft.answers).filter(([rawId,state])=>state.checked&&byId.has(currentId(rawId)))
            .map(([rawId,state])=>({rawId,state,saved:previousAnswers[currentId(rawId)],event:history.items[currentId(rawId)]?.at(-1),
              scored:isScoredMockQuestion(byId.get(currentId(rawId)))}));
          const counted=chosen.length>0&&begun&&chosen.every(({state,saved,event,scored})=>saved?.checked&&saved.at>=begun&&saved.selected===state.selected&&
            (!scored||event?.[4]==='answer'&&event[0]*60000>=begun-60000));
          if(counted)for(const {rawId,saved,event,scored} of chosen)draft.answers[rawId]={...saved,...(scored?{timedEvent:event[3]}:{})};
          if(!counted){
            draft.submitting=Date.now();
            HazzardStorage.setItem(PAPER_KEY,JSON.stringify({version:1,settings,paper:draft,at:draft.submitting}));
          }
          for(const [rawId,state] of counted?[]:Object.entries(draft.answers)){
            const id=currentId(rawId),q=byId.get(id);
            if(!q||!state.checked)continue;
            const prior=HazzardChanged.priorAnswer(q,state);
            if(!prior.checked)continue;
            const prevAns=previousAnswers[id],at=Math.max(Date.now(),(prevAns?.at||0)+1,state.at+1);
            const committed=prior.previouslyMissed?state:grade(q,prior.selected,at,prevAns);
            grades[id]=committed;draft.answers[rawId]=committed;
            if(!isScoredMockQuestion(q))continue;
            const correct=(q.accepted||[q.c]).includes(prior.selected);
            const log=logAction(q,'answer',null,at,previousAnswers);
            if(!log)throw Error(HazzardHealth.trouble.logSave);
            log.entry[1]=correct?'c':'w';
            if(HazzardMCQ.validTiming(prior.timing)){
              log.entry.push(...prior.timing);
              draft.answers[rawId]={...committed,timedEvent:log.entry[3]};
            }
            (attempts.items[id]||=[]).push(log.entry);
          }
          for(const [id,[entry]] of Object.entries(attempts.items)){
            HazzardReview.applyGrade(review,byId.get(id),grades[id],entry[1]==='c',previousAnswers,gradeCatalog,{submitted:grades});
          }
          // Publish the paper only after its grades, review dates and attempts all reach storage.
          function write(key,value){
            const prior=HazzardStorage.storedValue(key);
            HazzardStorage.setItem(key,JSON.stringify(value));
            written.push([key,prior]);
          }
          HazzardStorage.together(()=>{
            if(Object.keys(grades).length)write(KEY,mergeStore(baseStore,{version:1,answers:grades}));
            if(Object.keys(attempts.items).length){
              write(HazzardReview.KEY,review);
              write(LOG_KEY,mergeLog(history,attempts));
            }
            draft.finished=true;draft.position=position;draft.finishedAt=draft.at=Date.now();
            write(PAPER_KEY,{version:1,settings,paper:draft,at:draft.at});
          });
          for(const [id,state] of Object.entries(grades))answers.set(id,state);
          const graded=Object.keys(grades).length,detail=()=>({kind:'test',about:['',paper.ids.length,paper.ids.length-graded,expiredTimedPaper()?'time ran out':'handed in'],
            grades:Object.entries(attempts.items).map(([id,[entry]])=>[byId.get(id),entry,grades[id]?.selected])});
          if(graded)HazzardMCQ.gradesSaved(grades,detail);else window.HazzardDebug?.study?.batch(detail);
          dispatchEvent(new Event('hazzard-review-change'));
        }
        paper=draft;paperPending=false;finishError='';storageError='';
        try{HazzardPlan.stopTimer(HazzardPlan.paperId(paper.ids));}catch{}
        reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;
        try{HazzardScreenResume.keep({mcqReviewingPaper:false});}catch{}
      }catch(error){
        if(written.length)rollbackAnswer(written.reverse(),error);else HazzardHealth.error('finish paper',error);
        finishError=HazzardHealth.plain(error,HazzardHealth.trouble.submitTest);
      }
      if(shouldRender){render();host.scrollTop=0;}
    }
    const previousDraft=mockMode?HazzardScreenResume.get('test-builder')||{}:{};
    const chosenFilters=mockMode?HazzardScreenResume.get('questions:bank')||previousDraft:null;
    const draft={
      ...(mockMode?HazzardPracticeDirectory.filterState(params,chosenFilters):{}),
      term:params.get('term')||'',
      length:previousDraft.length||20,
      scroll:previousDraft.scroll||0
    };
    if(mockMode&&history.state?.builderUnanswered===true)draft.mode='unanswered';
    const testTrack='both';
     let poolTerm='',searchTurn=0,weakPool=null;
    function rememberBuilder(){
      draft.scroll=host.scrollTop;
      const {mode,term,...defaults}=draft;
      HazzardScreenResume.set('test-builder',defaults);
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
      const box=document.createElement('template');box.innerHTML=explanationSection(q,order);
      const section=box.content.firstElementChild;
      const backLink=wrap.querySelector(':scope > a[href]');
      if(backLink)backLink.before(section);else wrap.append(section);
      section.insertAdjacentHTML('afterend',citationHTML(q));
      sourceLine(wrap,targets);
      finishExplanation(section,q,order,{summary:targets?.studyHref,highlights:true});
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
    function refreshTodayHeader(list){
      const previous=host.querySelector('.review-session');
      if(!previous)return;
      const update=document.createElement('template');
      update.innerHTML=header(list);
      const next=update.content.querySelector('.review-session');
      if(!next)return;
      // Answer-only and midnight updates change the count without discarding the question tools.
      const tools=next.querySelector('.review-progress')||host.querySelector('.mcq-question-toolbar');
      if(tools)tools.append(...previous.querySelectorAll('.mcq-question-tools'));
      previous.replaceWith(next);
    }
    const answerActions=(nextDisabled,paperReview,last,first=position===0)=>'<div class="mcq-actions"><button class="mcq-pill" data-mcq="prev" '+(first?'disabled':'')+'>'+HazzardIcon('back')+'Previous</button><button class="mcq-pill" data-mcq="next" '+(last&&!paperReview?'data-finish ':'')+(nextDisabled?'disabled':'')+'><span>'+(last?(paperReview?'Back to score':'Finish'):priorDay()?'Start today':'Next question')+'</span>'+HazzardIcon('arrow-right')+'</button></div>';
    const listButton=label=>'<button type="button" class="question-counter" data-mcq="navigate">'+label+'</button>';
    // The direct link exposes the same buttons, notes and stem before the index arrives.
    function questionBody(q,script,navigator,topicLabel,options,actions,feedback='',topicWaits=false){
      const flip=q.he?'<button type="button" class="mcq-pill" data-mcq="language" dir="auto">'+
        (HazzardMCQ.displayQuestion(q).inHebrew?'English':'עברית')+'</button>':'';
      const languageByTopic=todayMode&&topicLabel;
      return '<div class="mcq-question-toolbar">'+navigator+(languageByTopic?'':flip)+'</div>'+
        (topicLabel?'<p class="mcq-topic-label"><span dir="auto"'+(topicWaits?' data-waits':'')+'>'+escape(topicLabel)+'</span>'+(languageByTopic?flip:'')+'</p>':'')+
        '<div class="mcq-stem mcq-mixed" tabindex="-1" dir="'+script.dir+'" lang="'+script.lang+'">'+stemHTML(q)+'</div>'+
        (timedRun()?'':'<div class="mcq-confidence">'+revisionButtons(q)+'</div>'+revisionStatus())+
        questionImagesHTML(q)+
          options+(!timedRun()?notes.html(q,atErrorNote(q)):'')+actions+feedback+(todayMode?HazzardMCQ.reviewRemoveLine(q,items):'');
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
      // A timed test this page did not start or resume stays paused where it stopped (HazzardMCQ.stoppedTest).
      if(loaded&&mockMode&&paper){
        const id=HazzardPlan.paperId(paper.ids),stopped=HazzardMCQ.stoppedTest(paper);
        if(stopped&&HazzardMCQView.liveTimer!==id)HazzardPlan.pauseTimer(id,true,stopped.at);
        // The Paused row on Practice is the reader's own resume of that one pause: the question opens with the clock going on.
        if(stopped&&history.state?.resumePaused===stopped.at)resumeTimed();
      }
      if(loaded&&expiredTimedPaper()&&!finishError)finishTimed(false);
      if(mockMode&&finishError){
        host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><h1>Timed test</h1><p role="alert">'+escape(finishError)+'</p><button data-mcq="retry-finish">Submit again</button></div>';
        return;
      }
      if(browsing){directoryRemember?.refresh();return;}
      const turn=++bodyTurn;
      window.HazzardAnswerHighlights?.attach(null);
      recoveringPlace ||= HazzardStorage.blocked(PLACE_KEY);
      requestAnimationFrame(savePracticePlace);
      // A running timed paper behaves like Exam simulation: exam chrome and the router's leave prompt.
      // A paused timed test (Pause, or the app left while it ran) shows its paused state until Resume, and Back or a tab leaves it freely.
      const pausedTest=mockMode&&!building&&!!paper&&!paper.finished&&timedRun()&&!!HazzardPlan.timer()?.pausedAt;
      if(mockMode){
        host.toggleAttribute('data-timed-paper',!building&&timedRun()&&!pausedTest);
        host.toggleAttribute('data-paper-answers',!building&&reviewingPaper&&!!paper?.finished);
      }
      if(mockMode&&building){syncCompanionMetadata(null);if(controller.active)onHeader?.('Create a test',false);renderBuilder();
         if(draft.scroll)host.scrollTop=draft.scroll;
         return;
       }
      const list=conceptsMode||conceptCardId?[]:visible();position=Math.min(position,fixedPractice?list.length:Math.max(0,list.length-1));const q=list[position];
      // Keep the last question visible until its successor is ready to paint.
      if(q&&!HazzardQuestionData.ready(q)&&host.querySelector('.mcq-question[data-bank-id]')&&!openingFailure){
        const old=host.querySelector('.mcq-page');
        old.inert=true;
        HazzardQuestionData.hydrate([q]).then(()=>{
          if(turn===bodyTurn&&!lifetime.signal.aborted){old.inert=false;render();}
        }).catch(error=>{
          if(turn===bodyTurn&&!lifetime.signal.aborted){old.inert=false;openingFailure={id:q.id,error};render();}
        });
        return;
      }
      const searchable=conceptsMode||conceptCardId?false:!!list.length;
        if(controller.active)onHeader?.(bankMode?collectionName():mockMode?(paper?.finished?(reviewingPaper?'Test answers':'Test result'):timedRun()?'Timed test':'Untimed test'):null,loaded&&!weakTopic&&!todayMode&&!conceptsMode&&!conceptCardId&&!paper?.finished&&!timedRun()&&searchable);
      if(pausedTest){
        host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><div class="timed-paused" role="status"><h1>Test paused</h1>'+
          '<p>'+(paper.retry?'Retry · ':'')+'Question '+(position+1)+' of '+list.length+' · '+HazzardMCQ.measure(list,stateFor).done+' answered · <span data-mock-clock>'+HazzardPlan.clock(timeLeft())+'</span> left</p>'+
          '<p class="meta">The clock has stopped. Your answers are saved.</p><div class="practice-result-actions"><button class="primary" type="button" data-mcq="resume-timed">Resume</button><button type="button" data-mcq="leave-paper">Leave the test</button></div></div></div>';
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
      }
      const content=host.querySelector('.mcq-question');
       if(conceptsMode){HazzardRouter.go('?stats=1#weak-spots',{replace:true});return;}
       if(conceptCardId){
        syncCompanionMetadata(null);
        content.innerHTML='<p role="status">Loading weak concepts…</p>';
        Promise.resolve(window.HazzardMistakeCards?null:window.HazzardLoadScript?.('js/mistake-cards.js'))
          .then(()=>{if(turn===bodyTurn&&!lifetime.signal.aborted)return HazzardMistakeCards.renderCard(content,conceptCardId);})
          .catch(error=>{if(turn===bodyTurn&&!lifetime.signal.aborted)content.innerHTML='<p role="alert">'+escape(HazzardHealth.plain(error,HazzardHealth.trouble.weakLoad))+'</p><button type="button" data-mcq="retry-body">Try again</button>';});
        return;
      }
      if(!list.length&&clearedSlots.size){
        syncCompanionMetadata(null);
        HazzardSetComplete.mount(content,{title:retrySession?'No mistakes left':'Questions complete',steps:nextSteps()});
        return;
      }
      if(emptySet){
        syncCompanionMetadata(null);
        const n=setPool.length.toLocaleString('en-GB');
        const redo=emptySet.redoCount;
        HazzardSetComplete.mount(content,emptySet.held?{
          title:'Available tomorrow',notes:'<p class="meta">You answered a related question today.</p>',steps:nextSteps()
        }:{title:'All answered',notes:'<p class="meta">'+n+(setPool.length===1?' question':' questions')+' · all answered</p>',
          steps:[{label:redo&&redo<setPool.length?'Redo '+redo.toLocaleString('en-GB')+' now':'All answered · Redo these',attrs:'data-mcq="redo-set"'},...nextSteps()]});
        mountQuestionControls(host);
        return;
      }
      if(fixedPractice&&!conceptsMode&&!conceptCardId&&(!q&&(todayMode||list.length))){
        syncCompanionMetadata(null);
         if(quickMode){
           const result=setScore(list),more=quickDraw(todayRows()).length,misses=remainingMisses(result.misses);
           HazzardSetComplete.mount(content,{title:list.length?'Quick 4 complete':bonusMode?HazzardHealth.trouble.emptyBank:'Today questions complete',
             score:list.length?result.right+' / '+list.length+' right':'',
             steps:[misses.length?{label:'Practice what you missed ('+misses.length+')',attrs:'data-mcq="review-todays-mistakes"'}:null,more?{label:more===4?'Four more':more+' more',attrs:'data-mcq="quick-more"'}:null,
               {label:'Done',href:'?home=1',back:true}],bar:!!list.length});
           mountQuestionControls(host);saveView();return;
         }
         // HazzardSetComplete lays the next steps in one row under the score. Today's cards lead with Next questions, then
         // Review mistakes, Read saved topics and Flashcards. Every other set with misses leads with Review mistakes, then
         // nextSteps; the saved-topic rows and the Missed list follow.
         const savedToday=todayMode?savedOn():[];
         const next=todayMode?nextSetSize():null;
         const leftNote=next&&!next.open&&next.count<NEXT_SIZE?'<p class="meta">'+(next.count?'Only '+next.count+' new '+(next.count===1?'question':'questions')+' left.':HazzardHealth.trouble.emptyBank)+'</p>':'';
         let nextNote='';
        if(todayMode&&!(list.length&&HazzardReview.catalogDue(items).length)){
          const nextDue=HazzardReview.nextDueDate(items);
          if(nextDue){
            const tomorrow=HazzardReview.plus(HazzardReview.day(),1);
            const label=nextDue===tomorrow?'tomorrow':nextDue.slice(8,10)+'.'+nextDue.slice(5,7)+'.'+nextDue.slice(0,4);
            nextNote='<p class="meta">Next scheduled review: '+label+'.</p>';
          }
        }
        // The card of the day gives this score. The day's first tries, from every set, stand here once.
        const firstTries=todayMode&&!bonusMode?HazzardMCQ.dailyScore():'';
        if(firstTries)nextNote='<p class="meta">'+firstTries+'</p>'+nextNote;
        // A directory list can be long and partly answered: its result counts the questions answered.
        const scored=directoryPick?list.filter(doneInSet):list;
        const result=setScore(scored);
        const missed=remainingMisses(result.misses);
         const moreStep=next?.count?{label:'Next questions ('+next.count+')',attrs:'data-mcq="next-questions"'}:null,
           mistakesStep=missed.length?{label:'Practice what you missed ('+missed.length+')',attrs:'data-mcq="review-todays-mistakes"'}:null;
         const steps=todayMode?[moreStep,mistakesStep,
             {label:'Flashcards',className:'today-flashcards',href:'?tab=flashcards&order=due&daily=1',hidden:true},moreStep||mistakesStep?null:HazzardSetComplete.practice()]:
           [mistakesStep,...nextSteps()];
         const title=todayMode?(overdueMode?'Overdue reviews cleared':bonusMode?'Next questions complete':'Today questions complete'):weakTopic?'Weak spots practice complete':'Questions complete';
         const reading=savedToday.length?'<h3 class="saved-reading-heading">Saved reading today</h3><div class="practice-result-actions saved-reading" aria-label="Saved reading today"><p class="meta" role="status">Loading…</p></div>':'';
         const misses=missed.length?'<h3 class="practice-missed-heading">Missed</h3><ul class="practice-missed-list" aria-label="Questions missed"></ul>':'';
         // Prev inspects the last answer. Each next step has its own named action.
         HazzardSetComplete.mount(content,{title,
           score:scored.length?(todayMode?'Today, new and review · ':'')+result.right+' / '+result.total+' right':'',
           notes:nextNote,steps,below:leftNote+reading+misses,bar:!!list.length,kind:todayMode?'today-complete':''});
         const missList=content.querySelector('.practice-missed-list');
         if(missList){
           // The first three previews should not start a download for every
           // hidden row. Review mistakes still uses the full set above.
           const stale=()=>turn!==bodyTurn||!missList.isConnected||lifetime.signal.aborted;
           const place=missedPlace||weakTopic&&history.state?.missedPlace;
           missedPlace=null;if(place)missedAll=place.all;
           async function showMisses(expanded=false){
             missedAll=expanded;
             const rows=expanded||missed.every(HazzardQuestionData.ready)?missed:missed.slice(0,firstRows);
             if(rows.some(q=>!HazzardQuestionData.ready(q))){
               const status=document.createElement('li');status.setAttribute('role','status');
               status.textContent='Loading missed questions…';missList.append(status);
               try{await HazzardQuestionData.hydrate(rows);}
               catch(error){
                 if(stale())return;
                 status.innerHTML='<p role="alert">'+escape(HazzardHealth.plain(error,HazzardHealth.trouble.missed))+'</p><button type="button">Try again</button>';
                 status.querySelector('button').onclick=()=>{status.remove();showMisses(expanded);};
                 return;
               }
             }
             if(stale())return;
             missList.innerHTML=rows.map(q=>{
               const script=questionScript(q),topic=questionTopic(q);
               const stem=document.createElement('template');stem.innerHTML=q.q?stemHTML(q):'';
               return '<li><button type="button" data-mcq="practice-result-question" data-id="'+q.id+'"><span>'+escape(topic)+'</span><bdi dir="'+script.dir+'" lang="'+script.lang+'">'+escape(preview(stem.content.textContent.trim()||sourceLabel(q),150))+'</bdi></button></li>';
             }).join('');
             if(!expanded)showFirst(missList,missed.length,()=>showMisses(true));
           }
           showMisses(missedAll).then(()=>{if(place&&!stale()){holdMissed(missList,place);if(weakTopic)HazzardScreenResume.drop('missedPlace');}});
         }
        if(todayMode){
          // Flashcards: the last action, shown once there is something due.
          const link=content.querySelector('.today-flashcards');
          Promise.all([HazzardLoadScript('js/flashcards.js'),HazzardLoadScript('js/memory-aids.js')]).then(()=>HazzardFlashcards.dailyCards()).then(ids=>{
            if(!link.isConnected)return;
            if(ids.length)link.textContent='Flashcards ('+ids.length+')';
            else if(HazzardFlashcards.hookDue())link.textContent='Review memory hook';
            else return;
            link.hidden=false;HazzardSetComplete.promote(content.querySelector('.set-complete'));
          }).catch(()=>{});
          const readingRows=content.querySelector('.saved-reading');
          if(readingRows)showSavedReading(readingRows,savedToday);
        }
        mountQuestionControls(host);
        // A completed set must survive an immediate Back or reload, before scroll and click callbacks run.
        saveView();
        return;
      }
       if(!q){syncCompanionMetadata(null);const canClear=bankMode&&(filter!=='all'||topic!=='all'||year.length||level.length||savedOnly);content.innerHTML='<p>'+(answeredHidden()?'All matching questions are answered.':savedOnly?'No saved questions are ready.':HazzardMCQ.noMatches)+'</p>'+(canClear?'<button type="button" data-mcq="clear-filters">Clear filters</button>':'');return;}
      if(mockMode&&paper.finished&&!reviewingPaper){
        syncCompanionMetadata(null);content.innerHTML=score(list);
        // The same rows as every other list of questions, so that a missed one is known by its first words.
        const results=content.querySelector('.result-details ol'),directory=HazzardPracticeDirectory;
        if(resultMenu.paper!==paper.startedAt){resultMenu.paper=paper.startedAt;resultMenu.unansweredOnly=false;}
        directory.fullStems(list).catch(()=>{}).then(()=>{
          if(!results.isConnected)return;
          const rows=list.map((q,i)=>{
            const row=directory.row(q,{answer:stateFor(q),note:isScoredMockQuestion(q)?'':'Not scored'});
            Object.assign(row.firstElementChild.dataset,{mcq:'review',reviewPosition:i});
            return row;
          });
          results.before(HazzardMCQ.questionMenu(rows,row=>list[Number(row.firstElementChild.dataset.reviewPosition)],
            shown=>results.replaceChildren(...shown),resultMenu,HazzardMCQ.NEVER_ANSWERED));
        });
        return;
      }
      pinnedQuestionId=q.id;
      const opening=openingFailure;openingFailure=null;
      if(!HazzardQuestionData.ready(q)){
        // Hydrating the same question is still the same visit.
        if(previousQuestionId===q.id){displayedQuestionId=q.id;notes.dirty=failedEditor?.querySelector('[data-error-rule]')||null;}
        syncCompanionMetadata(null);
        content.innerHTML='<p role="status">Loading question...</p>';
        delete content.dataset.bankId;
        const showFailure=error=>{
          if(turn!==bodyTurn||!content.isConnected)return;
          const inSet=list.length>1;
          content.innerHTML=(inSet?'<h1 class="mcq-stem">Question '+(position+1)+' of '+list.length+'</h1>':'')+
            '<p role="alert">'+escape(HazzardHealth.plain(error,HazzardHealth.trouble.question))+'</p><button data-mcq="retry-body">Try again</button>'+
            (inSet?answerActions(position===list.length-1,false,position===list.length-1):'');
          if(inSet)mountQuestionControls(host);
        };
        if(opening?.id===q.id)showFailure(opening.error);
        else HazzardQuestionData.hydrate([q]).then(()=>{if(turn===bodyTurn&&content.isConnected){render(true);if(restoringView)restoreScroll(resumePlace||viewState());}}).catch(showFailure);
        return;
      }
      if(q.officialReference)evidence.questions[q.id]=q.officialReference;
      const targets=resolveReadingTargets(q);
      const state=stateFor(q),accepted=q.accepted||[q.c],mockUnscored=mockMode&&!isScoredMockQuestion(q),correct=!mockUnscored&&state.checked&&(state.right??accepted.includes(state.selected)),script=questionScript(q),letters=script.letters,order=optionOrder(q);
      const savedArrival=arrivalMark&&!todayMode&&!timedRun()&&arrivalMark.questionId===q.id;
      const paperReview=mockMode&&!!paper?.finished&&reviewingPaper;
      // A submitted paper reveals every key and explanation. Only an actual
      // selection counts as a checked answer or displays the reader's choice.
      const shown=paperReview||(state.checked&&!timedRun());
      // A saved quotation can outlive a graded version. Open its explanation
      // from Notebook without selecting or crediting a new answer.
      const showExplanation=shown||savedArrival&&!arrivalMark.prompt;
      syncCompanionMetadata(shown?q:null);
      const resultClass=mockUnscored||!state.checked?'':correct?'correct':'wrong';
      // Read the accepted letters in the order of the visible rows after shuffling.
      function resultText(){
        if(mockUnscored)return 'Not scored';
        if(!state.checked)return 'Unanswered';
        const he=questionScript({q:q.explanation}).lang==='he';
        if(correct)return he?'נכון':'Right';
        const choice=letters[order.indexOf(state.selected)]||'';
        const right=order.flatMap((index,i)=>accepted.includes(index)?[letters[i]]:[]);
        const label=he?(right.length>1?'התשובות הן':'התשובה היא'):(right.length>1?'the answers are':'the answer is');
        return (he?'שגוי. בחרת':'Wrong. You chose')+'\u00a0'+choice+', '+label+'\u00a0'+right.join(', ');
      }
      const resultMessage=shown?resultText():'';
       const fixedSession=mockMode||directoryRun||sessionIds!==null||!!sitting||savedOnly||params.has('weakDrill');
       const numerator=(position+1).toLocaleString('en-GB'),denominator=list.length.toLocaleString('en-GB');
       // A set answered from blank counts what is done, as Today does. Elsewhere the place in the list is what matters.
       const countsDone=freshSitting()&&!savedOnly;
       const listText=()=>countsDone?questionListLabel(list.filter(doneInSet).length,list.length):'List'+(fixedSession?' · '+numerator+' / '+denominator:'');
       const navigatorLabel=HazzardIcon('list')+'<span>'+listText()+'</span>';
       const meter=savedOnly?'<progress class="question-position" max="'+list.length+'" value="'+(position+1)+'" aria-label="Question position"></progress>':'';
        const navigator=todayMode||timedRun()?'':meter+listButton(navigatorLabel);
        const topicLabel=timedRun()?'':questionTopic(q)||chapterLabel(q,chapterTitles);
        // In a set of several topics the name can give the answer away: it keeps its line and shows with the explanation.
        const topicWaits=!shown&&list.some(other=>other.topic!==q.topic);
        if(!state.checked)lookingBack=false;
        const soleBlank=fixedPractice&&!directoryPick&&!state.checked&&list.every((item,i)=>i===position||doneInSet(item));
        const nextDisabled=soleBlank||(!state.checked&&(bonusMode||weakTopic&&position===list.length-1))||
          (!fixedPractice&&!mockMode&&nextPosition(list)<0);
      const answerOptions=()=>optionRowsHTML({q,order,accepted,pick:state.checked?state.selected:undefined,shown,locked:shown,crossed:i=>crossed.has(q.id,i)});
      const last=shown&&state.checked?lastTimes.get(q.id):null;
      const lastLine=last?'<p class="meta mcq-last-time" dir="ltr" lang="en">Last time: <bdi>'+(letters[order.indexOf(last.selected)]||'\u2014')+'</bdi> '+(accepted.includes(last.selected)?'\u2713':'\u2717')+' \u00b7 '+lastDay.format(last.at).replaceAll('/','.')+'</p>':'';
      // A list view shows the saved answer; Try again clears it for a new attempt.
      const tryAgain=shown&&state.checked&&!mockMode&&!todayMode&&!freshSitting()&&!weakTopic?'<button type="button" class="mcq-pill" data-mcq="try-again">'+HazzardIcon('retry')+'Try again</button>':'';
      const answerFeedback=(state.checked&&!fixedPractice&&!host.classList.contains('mcq-bank')&&!mockMode&&!todayMode?'<button class="mcq-pill" data-mcq="next-unanswered" '+(!list.some((other,i)=>i!==position&&!doneInSet(other))?'disabled':'')+'>Next unanswered</button>':'')+
        (shown?'<p class="mcq-result'+(resultClass?' '+resultClass:'')+'" dir="ltr" lang="en" role="status">'+resultMessage+'</p>'+lastLine+(q.kind==='past'&&order.some((n,i)=>n!==i)?'<p class="mcq-source-note mcq-official-order" dir="auto">'+(questionScript({q:q.explanation}).lang==='he'?'האפשרויות עורבבו. התשובה לפי הסדר המקורי: ':'Options shuffled. Official paper order: answer ')+accepted.map(i=>letters[i]).join(', ')+'</p>':'')+(q.label&&q.kind!=='past'?'<p class="mcq-source-note" data-answer-citation role="note">'+sourceHTML(sourceTitle(q.label),questionScript({q:q.explanation}).lang==='he')+'</p>':''):state.checked?'<p class="meta mcq-result-saved" role="status">Answer saved. You can change it until the '+(mockMode?'test':'paper')+' ends.</p>':'')+(showExplanation?explanationSection(q,order)+citationHTML(q):'');
      if(keepQuestion){
        if(todayMode)refreshTodayHeader(list);
        else if(countsDone)content.querySelector('.question-counter span').textContent=listText();
        if(mockMode){
          const count=host.querySelector('.paper-progress > span:not([data-mock-clock])');
          if(count)count.textContent=HazzardMCQ.measure(list,stateFor).done+' answered';
        }
        content.querySelector('.mcq-options').outerHTML=answerOptions();
        const actions=host.querySelector(':scope > .mcq-actions');
        actions.querySelector('[data-mcq="next"]').disabled=nextDisabled;
        // Leave the stem, images, notes and navigation in place when the
        // selected option and its feedback are the only changed content.
        for(const node of content.querySelectorAll(':scope > .mcq-result,:scope > .mcq-result-saved,:scope > .mcq-explanation,:scope > .answer-strip,:scope > .mcq-citations,:scope > .mcq-official-order,:scope > [data-answer-citation],:scope > [data-mcq="next-unanswered"],:scope > .mcq-last-time,:scope > .mcq-review-remove'+(shown?',:scope > .cross-out-hint':'')))node.remove();
        content.querySelector('.mcq-options').insertAdjacentHTML('afterend',answerFeedback);
        if(todayMode)content.insertAdjacentHTML('beforeend',HazzardMCQ.reviewRemoveLine(q,items));
        if(!topicWaits)content.querySelector('.mcq-topic-label [data-waits]')?.removeAttribute('data-waits');
      }else{
        content.innerHTML=questionBody(q,script,navigator,topicLabel,answerOptions(),
          answerActions(nextDisabled,paperReview,position===list.length-1),answerFeedback,topicWaits);
      }
      content.dataset.bankId=q.id;
      if(controller.active&&!host.hidden){
        displayedQuestionId=q.id;
        if(todayMode&&!bonusMode)shownToday.add(q.id);
        if(previousQuestionId===q.id&&failedEditor?.dataset.errorLog===q.id){
          content.querySelector('[data-error-log]')?.replaceWith(failedEditor);
          notes.dirty=failedEditor.querySelector('[data-error-rule]');
        }else if(failedNotes.get(q.id)){
          notes.dirty=content.querySelector('[data-error-rule]');
        }else if(previousQuestionId!==q.id)clearFailedErrorNote(q.id);
      }
      for(const image of content.querySelectorAll(keepQuestion?'.mcq-explanation img':'img'))image.onerror=()=>{image.parentElement.replaceWith(Object.assign(document.createElement('p'),{textContent:HazzardHealth.trouble.questionImage}));for(const b of content.querySelectorAll('[data-option]'))b.disabled=true;};
      sourceLine(content,targets);
      content.toggleAttribute('data-mark-prompt',!!q.he);
      if(showExplanation)finishExplanation(content.querySelector('.mcq-explanation'),q,order,{accepted,summary:targets?.studyHref,highlights:true,actions:tryAgain,verdict:shown&&state.checked&&!mockUnscored?{text:resultMessage,correct,chosen:state.selected}:null});
      else if(q.he)window.HazzardAnswerHighlights?.attach(content,q,order);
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
             restoreSourceLink(content,q);
           });
         };
        if(window.HazzardLawCards?.questionLinks)runLawLinks();
        else window.HazzardLoadScript?.('js/law-cards.js').then(runLawLinks).catch(()=>{});

      }
      // The displayed question has no source or remaining count in its markup.
      window.HazzardDebug?.study?.shown(host,q,position,list.length,state.checked,todayMode&&!reviewBatch?.next&&inReviewBatch(q),
        ()=>todayMode?null:mockMode?paper.ids.length-testAnswerCount(paper):
          fixedPractice?list.reduce((n,row)=>n+Number(freshSitting()&&!retryAnswers.has(row.id)||!doneInSet(row)),0):null,
        mockMode&&paper?.finished?state.timedEvent:null);
      if(!keepQuestion)mountQuestionControls(host);
      const ahead=[...new Set([list[position+1],list[nextPosition(list)],list[position-1]])].filter(item=>item&&!HazzardQuestionData.ready(item));
      if(ahead.length)HazzardQuestionData.hydrate(ahead).catch(()=>{});
      saveView();
    }
    // A question a timed test can hold: servable, an official-format id, scored, and a source the test options keep.
    const timeable=serve=>q=>serve(q)&&q.id.startsWith('mcq-')&&testEligible(q,testTrack)&&!isAnnulledOfficial(q)&&
        (!generated(q)||generatedSelected)&&(!drillTier(q)||drillSelected);
    function builderPool(){
      const candidates=items.filter(timeable(servable()));
      // A draft has only the paper's choices. Let the directory read the
      // committed grades, as it did for the list that opened this test.
      return HazzardPracticeDirectory.selected(candidates,{...draft,term:poolTerm},directoryMembers,(pool,layout)=>{
        const info=host.querySelector('[data-pool-status]');
        if(info&&poolTerm)info.textContent=HazzardSearchTerms.resultLine(layout?HazzardSearchTerms.countFor(pool.length+' questions',layout):'');
      },undefined,weakPool);
    }
     async function showNavigator(list){
       if(!list.length&&!showTodayReset())return;
      const directory=HazzardPracticeDirectory;
      const dialog=HazzardControls.sheet('List','question-navigator');
      host.append(dialog);
      const jumpTo=index=>{
        if(!Number.isInteger(index)||index<0||index>=list.length)return;
        dialog.close();flushErrorRule();
        if(weakTopic){HazzardRouter.go(weakURL(index));return;}
        position=index;lookingBack=true;
        if(todayMode){
          const batchIndex=reviewBatch.ids.findIndex(id=>currentId(id)===list[index].id);
          rememberReviewPosition(batchIndex<0?reviewBatch.ids.length:batchIndex);
        }
        if(mockMode&&!paper.finished)save();
        if(bankMode&&!todayMode)pinnedQuestionId=list[index].id;
        render();saveView();host.scrollTop=0;
        host.querySelector('.mcq-stem')?.focus({preventScroll:true});
      };
       const menu=document.createElement('div'),filters={};
       menu.className='sheet-list';dialog.append(menu);
       const indices=new Map(list.map((q,i)=>[q.id,i]));
       let serial=0;
       // Not answered means in this set or test, not over the reader's whole history.
       const openHere=q=>mockMode?stateFor(q)?.selected==null:!doneInSet(q);
       function showRows(){
         const turn=++serial;
         const rows=filters.unansweredOnly?list.filter(openHere):list;
         dialog.querySelector('.sheet-head strong').textContent=filters.unansweredOnly?'Questions ('+rows.length.toLocaleString('en-GB')+')':'List';
         if(!rows.length){menu.textContent=HazzardMCQ.noMatches;return;}
         const at=rows.findIndex(q=>indices.get(q.id)===position);
         directory.list(menu,rows,{around:at,scroller:menu,prepare:directory.fullStems,current:()=>turn===serial&&dialog.isConnected,
           renderRow:q=>directory.row(q,{
             open:()=>jumpTo(indices.get(q.id)),
             answer:completeList&&params.get("counted")!== "1"&&!retryAnswers.has(q.id)?HazzardChanged.priorAnswer(q,answers.get(q.id)):stateFor(q),
             timed:timedRun(),current:indices.get(q.id)===position,marked:timedRun()&&!!history.state?.timedTestMarks?.includes(q.id)
           })}).then(()=>{if(turn===serial)HazzardControls.reveal(dialog);});
       }
       if(!reviewBatch?.next&&!completeList)menu.before(HazzardMCQ.unansweredToggle(filters,showRows));
       if(showTodayReset()&&!priorDay()){
         const footer=document.createElement('div');
         footer.className='today-reset';footer.innerHTML=todayResetButtons(false);
         dialog.append(footer);
       }
       showRows();
       dialog.onclose=()=>dialog.remove();
       HazzardControls.show(dialog);
    }
    function updateBuilderCount(){
      const button=host.querySelector('[data-mcq="start"]'),input=host.querySelector('#testQuestionCount');
      if(!button||!input)return;
      if(poolTerm!==draft.term.trim()||draft.mode==='weak'&&!weakPool){button.disabled=true;return;}
      const pool=builderPool(),ready=pick('ready',{rows:pool,unansweredOnly:draft.mode==='unanswered'});
      const redo=pool.length>0&&!ready.length;
      button.toggleAttribute('data-redo',redo);
      const available=pick('testCount',{rows:redo?pool:ready}),count=input.valueAsNumber;
      button.disabled=!input.validity.valid||!available;
       button.textContent=!available?HazzardMCQ.noMatches:button.disabled?'Start timed test':(redo?'Redo timed test':'Start timed test')+(available<count?' ('+available+')':'');
    }
    async function updatePoolSearch(){
      const turn=++searchTurn,status=host.querySelector('[data-pool-status]'),term=draft.term.trim();
      if(!status)return;
      host.querySelector('[data-mcq="start"]').disabled=true;
      status.textContent=term?'Searching…':'';
      try{
        if(term)await HazzardPracticeDirectory.prepareSearch(items,term);
        const weak=draft.mode==='weak'?await HazzardPracticeDirectory.weakSpots(items.filter(servable()),draft,directoryMembers):null;
        if(turn!==searchTurn||!status.isConnected||lifetime.signal.aborted)return;
        weakPool=weak?.ids;poolTerm=term;status.textContent=term?HazzardSearchTerms.resultLine(''):'';updateBuilderCount();
      }catch{
        if(turn===searchTurn&&status.isConnected)status.textContent=HazzardHealth.trouble.searchQuestions;
      }
    }
     function renderBuilder(){
      const edit=HazzardPracticeDirectory.writeFilters(new URL('?stats=1#questions',location.href),draft);
      const clear=new URL(location.href);
      clear.searchParams.delete('term');
      // An untouched test is not offered again: resume needs at least one answer.
      const resume=paper&&(paper.finished||testAnswerCount(paper)>0)?'<section class="previous-test"><h2>'+(paper.finished?'Previous test result':'Previous test')+'</h2><p>'+paper.ids.length+' questions · '+testAnswerCount(paper)+' answered</p><button type="button" class="test-outline" data-mcq="resume">'+(paper.finished?'View result':'Resume test')+'</button></section>':'';
       host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page mock-builder">'+
          '<section class="practice-card test-config"><a class="test-config-link" href="'+escape(edit.href)+'">'+HazzardIcon('filter')+'<span>Choose questions</span><span aria-hidden="true">›</span></a>'+
          (draft.term.trim()?'<p>Search · <bdi>'+escape(draft.term)+'</bdi> <a class="test-config-link" href="'+escape(clear.href)+'">Clear search</a></p>':'')+
          '<p role="status" data-pool-status></p>'+
          '<label class="test-length">Number of questions <input id="testQuestionCount" type="number" inputmode="numeric" min="1" max="100" required value="'+draft.length+'"></label>'+
          storageAlertHTML()+'<div class="mock-builder-actions"><button data-mcq="start" class="primary" disabled>Start timed test</button></div></section>'+resume+
          '</div>';
      const config=host.querySelector('.test-config');
      const filter=HazzardPracticeDirectory.controls(items.filter(servable()),draft,{
        topics:HazzardPracticeDirectory.topicOptions(bookChapters,directoryMembers),
        members:directoryMembers,sittings:true,lists:true,onChange:()=>{rememberBuilder();updatePoolSearch();}
      });
      config.querySelector('.test-config-link').replaceWith(filter.form);
      HazzardControls.field(host.querySelector('#testQuestionCount'));
      if(poolTerm!==draft.term.trim()||draft.mode==='weak')updatePoolSearch();else updateBuilderCount();
    }
    function newPaper(){
      if(poolTerm!==draft.term.trim())return;
      const chosen=pick('test',{pool:builderPool(),size:draft.length,unansweredOnly:draft.mode==='unanswered',redo:host.querySelector('[data-mcq=start]').hasAttribute('data-redo')});
      startPaper(chosen,testTrack,false);
    }
    function startPaper(chosen,track,retry){
      if(!chosen.length)return;
      // The device keeps one timed paper. Starting another removes access to the old one.
      const previous=readPaper()?.paper;
      if(previous&&!window.confirm(previous.finished?
        'Replace the last test result? Your graded answers will stay in Progress.':
        'Discard the unfinished test and start a new one? Its answers and remaining time will be lost.'))return;
      settings.length=chosen.length;
      settings.timing='timed';
      reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;
       paper={startedAt:Date.now(),track,size:settings.length,ids:chosen,answers:{},finished:false,retry,position:0,at:Date.now()};position=0;paperPending=true;save();
       if(paperPending){render();return;}
       try{HazzardPlan.startTimer(HazzardPlan.paperId(paper.ids),paper.ids.length,HazzardPlan.SUBSPEC_PACE);HazzardMCQView.liveTimer=HazzardPlan.paperId(paper.ids);}catch{storageError=HazzardHealth.trouble.paperClock;}
       const url=new URL(location.href);url.searchParams.delete('n');url.searchParams.set('run','1');
       if(url.href===location.href){
         HazzardScreenResume.keep({mcqReviewingPaper:false});
         render();host.scrollTop=0;
       }else HazzardRouter.go(url,{state:{mcqReviewingPaper:false}});
    }
    // A question opened by its own link is readable once its own text arrives. Counts, Next and grading need the
    // question summary, which follows. A choice tapped before then is made on the finished screen.
    let early=null;
    async function showEarly(){
      const url=new URL(location.href),id=currentId(url.searchParams.get('q')||'');
      if(!bankMode||!readerOwnQuestion(url)||HazzardStudyHome.ready||answers.has(id)||history.state?.mcqView||history.state?.hazzardTabReturn)return;
      const q=await HazzardQuestionData.body(id).catch(()=>null);
      if(!q||!servable()(q)||HazzardStudyHome.ready||lifetime.signal.aborted)return;
      const page=host.querySelector('.mcq-page');
      if(!page)return;
      page.setAttribute('aria-busy','true');
      const options=optionRowsHTML({q,order:optionOrder(q),crossed:i=>crossed.has(q.id,i)});
      page.innerHTML='<div class="mcq-question" data-bank-id="'+escape(id)+'">'+
        questionBody(q,questionScript(q),listButton(HazzardIcon('list')+'List'),'\u00a0',options,answerActions(true,false,false,true))+'</div>';
      window.HazzardTables?.question(page.firstElementChild,q);
      early={id,q,choice:null,scroll:0};
      mountQuestionControls(host);
      // Only grading and the list depend on the index. Let Save, Note, pictures
      // and crossing out go to their usual handlers even on a slow connection.
      page.addEventListener('click',event=>{
        const option=HazzardMCQ.questionButton(event.target),list=event.target.closest('[data-mcq="navigate"]');
        if(!option?.hasAttribute('data-option')&&!list)return;
        event.stopPropagation();event.preventDefault();
        if(list){
          early.list=true;
          list.disabled=true;list.textContent='Loading list…';
        }else if(early.choice==null){
          early.choice=option.dataset.option;
          option.classList.add('selected');option.setAttribute('aria-pressed','true');
          for(const row of page.querySelectorAll('[data-option],[data-cross]'))row.disabled=true;
        }
      },true);
      await new Promise(resolve=>requestAnimationFrame(()=>setTimeout(resolve,0)));
    }
    function finishEarly(){
      const done=early;early=null;
      if(!done||lifetime.signal.aborted||host.querySelector('[aria-busy]')||host.querySelector('.mcq-question')?.dataset.bankId!==done.id)return;
      if(done.scroll)host.scrollTop=done.scroll;
      if(done.choice!=null)host.querySelector('[data-option="'+done.choice+'"]:not(:disabled)')?.click();
      if(done.list)host.querySelector('[data-mcq="navigate"]')?.click();
      else if(done.caret){
        const input=host.querySelector('.note-sheet-open [data-error-rule]');
        input?.focus({preventScroll:true});input?.setSelectionRange(...done.caret);
      }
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
        await showEarly();
        if(lifetime.signal.aborted)return;
         let toc,context;
         const lawChapter=chapter==='law',articleChapter=chapter==='articles';
         const crossChapter=bankMode&&(browsing||directoryPick&&params.has('topics'));
        const [chapterData,previews]=(/^\d+$/.test(chapter)||(lawChapter||articleChapter)&&(browsing||directoryPick||directoryRun))?await Promise.all([
          HazzardEvidence.forChapter(chapter),browsing||directoryPick||directoryRun?HazzardQuestionData.chapterStems(chapter):null
        ]):[];
        const harrison=/^H([0-9]+)$/.exec(chapter);
        const compactBank=bankMode||mockMode||lawChapter||articleChapter||!!harrison;
        const chapterIds=chapterData?.currentChapters?.[chapter];
        if(chapterIds||compactBank){
           const requested=params.get('q');
           const linked=requested?[requested]:[];
           if(mockMode&&paper?.ids)linked.push(...paper.ids);
           [context]=await Promise.all([HazzardStudyHome.reviewContext(linked),(lawChapter||articleChapter)?loadAliases():null]);
           ({toc,topics,collections}=context);
           directoryMembers=HazzardPracticeDirectory.chapterMembership(context);
           // The reference supplement also contains links to related reading.
           // Use the same assignment as the chapter filter and Progress.
           if(harrison)directoryMembers.set(chapter,directoryMembers.get('ima-harrison-22e-ch'+harrison[1])||new Set());
           const assigned=directoryMembers.get(chapter)||new Set();
           // A sitting opened before an update keeps its cases, even when
           // a case is now taught elsewhere. A fresh list uses only assigned.
           const held=practiceSetRun?history.state?.practiceSet?.ids:directoryPick?history.state?.directorySession:null;
           const resumed=Array.isArray(held)?new Set(held.map(currentId)):null;
           items=crossChapter||!directoryMembers.has(chapter)?context.catalog:
             context.catalog.filter(q=>assigned.has(q.id)||resumed?.has(q.id));
          // Each hydrated official item carries the same bibliography as the full reference map.
          evidence={study:context.evidence.study,studyPassages:context.evidence.studyPassages||{},questions:{...chapterData?.questions}};
        }else{
          [toc,topics,collections]=await preload();
          evidence=await HazzardEvidence.load();
           try{context=await HazzardStudyHome.reviewContext();if(context?.evidence?.studyPassages)evidence.studyPassages=context.evidence.studyPassages;}catch{}
         }
        gradeCatalog=context?.catalog||[];
        bookChapters=toc.chapters;harrisonSummaries=await HazzardEvidence.summaryPages();
        chapterTitles=Object.fromEntries(bookChapters.map(c=>[c.chapter,c.title]));
        const studyOnly=!!evidence.study[chapter]?.studyOnly;
        if(!chapterIds&&!compactBank)[items]=await Promise.all([studyOnly||readOnlyChapter?Promise.resolve([]):(/^\d+$/.test(chapter)?HazzardQuestionData.catalog():json('data/mcq/'+chapter+'.json')),loadAliases()]);
        if(!chapterIds&&!compactBank){const all=await HazzardQuestionData.catalog(),canonical=new Map(all.map(q=>[q.id,q]));items=/^\d+$/.test(chapter)?all.filter(q=>String(studyChapter(q))===chapter):items.map(q=>canonical.get(q.id)||q);}
        if(!chapterIds&&!compactBank&&(evidence.study[chapter]||readOnlyChapter)){
          const ids=new Set(HazzardEvidence.studyIds(evidence,chapter)),all=await HazzardQuestionData.catalog();
          items=[...new Map([...all.filter(q=>ids.has(q.id)||drillTier(q)&&String(studyChapter(q))===chapter),...items.filter(q=>q.kind==='practice'&&(!q.sourceChecked||String(studyChapter(q))===chapter))].map(q=>[q.id,q])).values()];
        }
        if(lifetime.signal.aborted)return;
        if(todayMode){
           // Today and Next questions draw new questions by topic (the weak half, then fewest answered topics).
           if(!overdueMode){await HazzardLoadScript('js/stats.js');todayTopicData=await HazzardStats.files();}
           if(lifetime.signal.aborted)return;
           // A new Home tap after Today continues Next. Back and reload keep the
           // round and result that belong to their own history entry.
           if(quickMode)bonusMode=!!history.state?.bonusBatch?.next||
             (!history.state?.reviewView&&publishTodayProgress(items).left===0);
           if(bonusMode){
             // The set open in this entry continues (a Bonus set from before Next questions included); otherwise
             // Overdue reviews takes every overdue review and Next questions draws a new set.
             // A link of its own (the app icon's Next questions) carries no set: the one still open goes on.
             const open=!overdueMode&&!history.state?.bonusBatch&&openNextSet?.();
             if(open)HazzardScreenResume.keep({bonusBatch:open.state.bonusBatch,todaySession:open.state.todaySession,
               reviewView:quickMode||open.state.todaySession?.quick4?null:open.state.reviewView});
             const saved=history.state?.bonusBatch;
             try{
               reviewBatch=overdueMode?(saved?.day===HazzardReview.day()&&saved.overdue?saved:pick('overdue',{items})):
                 saved&&!saved.overdue&&(saved.next||saved.day===HazzardReview.day())?saved:pick('next',{items,topics:todayTopicData,quick:quickMode});
             }catch(error){storageError=HazzardHealth.plain(error,HazzardHealth.trouble.reviews);reviewBatch={day:HazzardReview.day(),ids:[],position:0,answers:{},extra:true,next:true};}
           }else reviewBatch=pick('todayBatch',{items});
            const today=HazzardReview.day();
             const entry=history.state?.todaySession;
             const savedToday=bonusMode?(entry?.day===reviewBatch.day?entry:null):todaySession(entry,today);
             dayOrder=savedToday?.order||[];
             for(const id of [...(savedToday?.shownIds||[]),savedToday?.activeId,savedToday?.quick4?.activeId])if(id)shownToday.add(id);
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
           rememberReviewBatch();
           if(quickMode)chooseQuick(savedToday?.quick4,restoringScreen||!!history.state?.reviewView);
          const list=visible(),open=history.state?.reviewView;
          position=!bonusMode&&!open&&list.every(doneInSet)
            ?list.length:reviewDisplayPosition();
          // A reload (pull to refresh, Update) returns to the question that was open, answered or not.
          const reopened=open?.id&&!open.finished&&open.run===todayRun?.run?list.findIndex(q=>q.id===currentId(open.id)):-1;
          if(reopened>=0)position=reopened;
        }
         if(browsing||directoryPick||directoryRun){
           const directory=HazzardPracticeDirectory;
           const candidates=directory.ordered(items.filter(servable()));
           directory.addStems(candidates,previews);
          if(lifetime.signal.aborted)return;
          if(browsing){
            loaded=true;host.classList.add('is-directory');onHeader?.(bankMode?'Questions':null,!bankMode&&candidates.length>0);
             directoryRemember=directory.mount(host,candidates,{chapter,topics:bankMode?directory.topicOptions(bookChapters,directoryMembers):[],members:directoryMembers,answers,saved:readSaved(),signal:lifetime.signal});
             search.restore();return;
           }
           const prior=directoryPick?history.state?.directorySession:null;
           if(prior){
             const byId=new Map(candidates.map(q=>[q.id,q]));
             directoryRows=prior.map(id=>byId.get(currentId(id))).filter(Boolean);
           }else{
             const selection=directory.restoreFilters(chapter,params,directoryRun?HazzardScreenResume.get('questions:bank'):null);
             if(selection.term)await directory.prepareSearch(candidates,selection.term);
             const weak=selection.mode==='weak'?await directory.weakSpots(candidates,selection,directoryMembers,answers):null;
             if(lifetime.signal.aborted)return;
             const rows=directory.selected(candidates,selection,directoryMembers,null,answers,weak?.ids);
             if(directoryRun){
               const partition=HazzardMCQ.readingOrder().chapterSet(rows,chapter,selection,answers);
               setPool=params.has('waitingPast')&&partition.waiting.length?partition.waiting:partition.now;
             }
             else{directoryRows=rows;HazzardScreenResume.keep({directorySession:rows.map(q=>q.id)});}
           }
        }
        if(practiceSetRun){
          // One build per start; Back, reload and a tab return reuse the same order and answers.
          const serve=servable(),byId=new Map(items.map(q=>[q.id,q]));
          setPool ||= [...new Set(sessionIds||[])].map(id=>byId.get(currentId(id))).filter(serve);
          let built=history.state?.practiceSet;
          emptySet=null;
          // An empty result has no sitting to resume. Recheck availability
          // after a day change or a grade made in another window.
          if(!built?.ids.length){
            const set=pick('set',{rows:setPool,answers,completeList,keepOrder:params.get('onlyWeak')==='1',...setOpenWork,weakDrill:params.has('weakDrill'),redo:params.get('redoSet')==='1',size:Number(params.get('setSize'))||0});
            if(!set.ids.length&&setPool.length)emptySet=set;
            built={ids:set.ids};
            HazzardScreenResume.keep({practiceSet:built});
          }
          showSet(built.ids);
        }
        lawIds=new Set(collections.israeliLawEthics.ids);articleIds=new Set(collections.suppliedArticles?.ids||[]);
        const n=params.get('n');
        const explicitBuilder=mockMode&&(n==='builder'||validTestLength(Number(n)));
        if(mockMode){
          if(storageError)throw Error(storageError);
           if(!previousDraft.length&&validTestLength(Number(n)))draft.length=Number(n);
          building=explicitBuilder||!paper||!(n==='resume'||params.get('run')==='1');
          const available=new Set(items.map(q=>q.id));if(paper&&!paper.ids.every(id=>available.has(currentId(id)))){building=true;storageError=HazzardHealth.trouble.missingTest;}
        }
         if(mockMode&&!explicitBuilder&&params.get('run')!=='1'&&history.state?.mcqMockView)building=history.state.mcqMockView.building;
        let view=history.state?.mcqView;
        const rawTarget=!mockMode&&!todayMode?new URL(location.href).searchParams.get('q'):null;
        const snapMcq=history.state?.hazzardSnapshot?.mcq;
        const snapMatchesTarget=!rawTarget||(snapMcq?.id&&currentId(snapMcq.id)===currentId(rawTarget));
        const tabVisit=(history.state?.hazzardTabReturn?history.state.hazzardPracticeTab:null)||(snapMcq&&!snapMcq.browsing&&snapMatchesTarget?snapMcq:null);
        const target=!mockMode&&!todayMode&&!tabVisit&&!(history.state?.hazzardTabReturn&&view?.id)?rawTarget:null;
        if(bankMode&&!todayMode&&!specialScope()&&!freshCollection&&!location.hash){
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
            }catch{notice=HazzardHealth.trouble.practicePlace;}
          }
        }
        const samePlace=!todayMode&&!specialScope()&&!freshCollection&&!explicitBuilder&&!target&&resumePlace&&resumePlace.screen===practiceScreen();
        if(history.state?.hazzardFreshAttempt&&!weakTopic){
          crossed.clear(visible().map(q=>q.id));
          HazzardScreenResume.keep({hazzardFreshAttempt:false});
        }
        if(samePlace){
          if(resumePlace.view&&!todayMode)view=resumePlace.view;
           if(mockMode&&params.get('run')!=='1')building=!!resumePlace.building;
        }
        const sameTarget=target&&validView(view)&&currentId(view.id)===currentId(target);
        const restored=!specialScope()&&!freshCollection&&(!target||sameTarget)&&restoreView(view);
        if(freshCollection){filter=['past','practice','all','law','articles','drill'].includes(initialSource)?initialSource:'all';topic='all';year=[];level=[];savedOnly=false;position=0;}
        if(savedOnly){
          // Freeze the ready subset on entry, so grading a question does not remove it.
          const rows=pick('menu',{rows:savedQuestions(items),answers,unansweredOnly:params.has('unanswered')});
          const ids=history.state?.savedQuestionIds||pick('ready',{rows,answers,redo:params.get('redoSet')==='1'}).map(q=>q.id);
          savedSelection=new Set(ids);
          if(!history.state?.savedQuestionIds)HazzardScreenResume.keep({savedQuestionIds:ids});
        }
        if(savedOnly){track=dependencies.activeTrack='both';filter=topic='all';year=[];level=[];sort='source';position=0;}
        if(sitting){if(!items.some(q=>q.kind==='past'&&q.t===sitting))throw Error(HazzardHealth.trouble.sitting);filter='past';track=dependencies.activeTrack=sitting.endsWith('-Basic')?'Basic':'Subspec';year=[];level=[];topic='all';sort='source';savedOnly=false;}
         if(sessionIds!==null){track=dependencies.activeTrack='both';filter=topic='all';year=[];level=[];sort='source';savedOnly=false;}
         if(weakTopic){
           const byId=new Map(items.map(q=>[q.id,q]));
           weakSession=HazzardMistakeCards.weakSession(params,sessionIds.map(id=>byId.get(currentId(id))).filter(servable()),answers);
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
        if(!restored)rebuildAnswered();
        if(bankMode&&!location.hash&&new URL(location.href).searchParams.get('practiceResume')==='1'){savedOnly=false;if(!resumePlace){rebuildAnswered();answeredIds.delete(currentId(view?.id));const n=visible().findIndex(q=>q.id===view?.id);position=Math.max(0,n);}}
        const savedDrillState=savedOnly?history.state?.savedDrill:null;
        if(savedOnly){
          for(const [id,a] of savedDrillState?.retryAnswers||[])retryAnswers.set(currentId(id),a);
          const savedTargetId=savedDrillState?.id||((samePlace||params.get('practiceResume')==='1'||keepReloadPosition)&&resumePlace?.screen==='saved-practice'?resumePlace.id:null);
          if(savedTargetId){const n=visible().findIndex(q=>q.id===currentId(savedTargetId));if(n>=0)position=n;}
        }
          const sessionKey=directoryRun||directoryPick||sitting?location.search:params.get('session');
           const sessionViewState=!weakTopic&&(directoryRun||directoryPick||sitting||sessionIds!==null)&&history.state?.sessionView?.sessionKey===sessionKey?history.state.sessionView:null;
         if(sessionViewState?.id){
          const n=visible().findIndex(q=>q.id===currentId(sessionViewState.id));
          if(n>=0)position=n;
         }
          // The end screen has no open question, but its score still needs this sitting's answers.
          for(const [id,a] of sessionViewState?.retryAnswers||[])retryAnswers.set(currentId(id),a);
          if(sessionViewState?.finished||savedDrillState?.finished)position=visible().length;
          else if(!weakTopic&&!todayMode&&!askedSet&&!directoryRun&&!directoryPick&&(!explicitBuilder||tabVisit?.building)&&!(mockMode&&params.get('run')==='1'&&tabVisit?.building))restoreTabView(tabVisit);
         // A completed mistakes run keeps its result on history and tab restores.
         reconcilePractice();
         // A fresh start goes to the first unanswered slot. Back and a tab return
         // keep the open explanation if this sitting still has that question.
         const resumeBatch=!restoringScreen&&((todayMode&&!bonusMode&&!quickMode)||savedOnly||(directoryRun&&params.get('onlySaved')==='1'));
         const resumedFrom=position;
         if(resumeBatch){
           const list=visible();
           if(position<list.length&&(!tabVisit?.id||list[position].id!==currentId(tabVisit.id))){
             const next=list.findIndex(q=>!doneInSet(q));
             position=next<0?list.length:next;
           }
         }
         const changedSlot=position!==resumedFrom;
         if(retrySession&&!weakTopic&&visible().every(doneInSet)&&!sessionViewState?.id)position=visible().length;
         if(mockMode&&!building&&paper&&params.get('run')==='1'&&!reviewingPaper)position=paper.position;
        if(directoryPick&&target&&!directoryRows.some(q=>q.id===currentId(target))){
          // A case that has left the list since the link was made opens by itself, never as a dead end.
          if(context?.catalog.some(q=>q.id===currentId(target)&&!q.retired)){
            HazzardRouter.go('?chapter=bank&q='+encodeURIComponent(currentId(target)),{replace:true});
            return;
          }
          window.HazzardDebug?.failure?.('question not opened',{source:currentId(target)});
          host.innerHTML='<div class="mcq-page"><p>This question no longer matches the list.</p><a data-directory-back href="'+escape(directoryURL())+'">Return to questions</a></div>';return;
        }
        const first=target?items.find(q=>q.id===currentId(target)):visible()[position];
        if(first&&!(mockMode&&building)){
          try{await HazzardQuestionData.hydrate([first]);}
          catch(error){
            if(first.retired||hiddenTarget||visible().length<2)throw error;
            // Keep the session open at this slot. Other questions can still be read.
            openingFailure={id:first.id,error};
          }
        }
        if(lifetime.signal.aborted)return;
        loaded=true;restoringView=restored;search.restore();
        if(early){
          early.scroll=host.scrollTop;
          const input=host.querySelector('.note-sheet-open [data-error-rule]:focus');
          if(input)early.caret=[input.selectionStart,input.selectionEnd];
        }
        if(target && first?.retired){
          host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>Retired practice question</h1><p role="note">This question has been retired.'+((()=>{try{return !!currentAnswers(readStore(false).answers)[currentId(first.id)];}catch{return true;}})()?' Your saved answers are kept.':'')+'</p><div class="mcq-stem" dir="auto">'+stemHTML(first)+'</div><a href="?chapter=bank">Open question bank</a></div>';
          attachUnavailableExplanation(first);
        }else if(target&&!restored&&!sessionViewState?.finished){
          if(first)jump(target);
          else host.innerHTML='<div class="mcq-page" data-unavailable-question><h1>'+HazzardHealth.trouble.missingQuestion+'</h1><a href="?stats=1">Questions &amp; progress</a></div>';
        }
        else{
          const rv=todayMode?history.state?.reviewView:null;
          const hasSnapScroll=snapMcq&&!snapMcq.browsing&&snapMatchesTarget&&Number.isFinite(snapMcq.scrollTop);
          if(rv?.finished&&rv.run===todayRun?.run&&visible().every(doneInSet))position=visible().length;
          // Looking back goes on after a reload or a return from another tab.
          lookingBack=!changedSlot&&!!(rv?.run===todayRun?.run&&rv?.back||sessionViewState?.back);
          missedPlace=!changedSlot&&(rv?.run===todayRun?.run&&rv?.missed||sessionViewState?.missed||savedDrillState?.missed)||null;
          if(changedSlot){
            render();host.scrollTop=0;return;
          }
          if(rv&&rv.run===todayRun?.run&&visible()[position]?.id===rv.id)restoringView=true;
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
       }catch(error){if(lifetime.signal.aborted)return;HazzardHealth.error('questions',error);host.innerHTML=HazzardStorage.recoveryHTML()+'<div class="mcq-page"><p role="alert">'+escape(HazzardHealth.plain(error,HazzardHealth.trouble.openQuestions))+'</p><button data-mcq="load">Reload questions</button></div>';}
      finally{busy=false;finishEarly();}
    }
    listen(host,'scroll',()=>{
      clearTimeout(viewTimer);
      viewTimer=setTimeout(()=>{
        saveView();
        if(controller.active&&!host.hidden)document.dispatchEvent(new Event('reader-question-position'));
      },200);
    },{passive:true});
    for(const event of ['pointerdown','touchstart','wheel','keydown','click'])listen(host,event,()=>{keepReloadPosition=false;restoringView=false;restoredViewUnchanged=false;},{passive:true});
    // A tap that opened another screen must not write this one's place into that screen's history entry.
    listen(host,'click',event=>{
      const here=location.href;
      if(!event.target.closest('[data-cross]'))queueMicrotask(()=>{if(location.href===here)saveView();});
    });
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
    function backToScore(){
      const from=history.state?.mcqReviewFrom,at=history.state?.hazzardTrail;
      if(from&&at?.sessionId===from.sessionId&&at.index>from.index){history.go(from.index-at.index);return;}
      reviewingPaper=false;try{HazzardScreenResume.keep({mcqReviewingPaper:false});}catch{}
      render();host.scrollTop=0;
    }
    listen(window,'popstate',()=>{
      if(!mockMode||!loaded||!controller.active||building||!paper?.finished||new URLSearchParams(location.search).get('run')!=='1')return;
      reviewingPaper=!!history.state?.mcqReviewingPaper;render();if(reviewingPaper)host.scrollTop=0;
    });
    // Pause (the button, or the app leaving the screen: lock, app switch, discard, kill) saves the answers and the time
    // left. Full past papers keep their exam clock running.
    function pauseTimed(){
      const timer=!building&&paperTimer();
      if(!timer)return false;
      if(timeLeft(timer)<=0){finishTimed(false);return true;}
      save();
      HazzardPlan.pauseTimer(HazzardPlan.paperId(paper.ids),true);
      return true;
    }
    function resumeTimed(){
      HazzardMCQView.liveTimer=HazzardPlan.paperId(paper.ids);
      HazzardPlan.pauseTimer(HazzardMCQView.liveTimer,false);
    }
    let pausedOnHide=false;
    listen(window,'pagehide',()=>{flushErrorRule();saveView();if(pauseTimed())pausedOnHide=true;});
    listen(document,'visibilitychange',()=>{
      if(document.hidden){flushErrorRule();saveView();if(pauseTimed())pausedOnHide=true;}
      else if(pausedOnHide){pausedOnHide=false;if(!host.hidden)render();}
    });
    listen(window,'pageshow',event=>{if(event.persisted&&pausedOnHide){pausedOnHide=false;if(!host.hidden)render();}});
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
      const button=HazzardMCQ.questionButton(event.target);if(!button||!host.contains(button)||button.disabled)return;
      const action=button.dataset.mcq;
      if(action==='language'){
        if(!flushErrorRule())return;
        try{
          HazzardMCQ.switchLanguage();
          host.querySelector('[data-mcq="language"]')?.focus({preventScroll:true});
        }catch(error){refuse(HazzardHealth.plain(error,HazzardHealth.trouble.language))}
        return;
      }
      if(priorDay()&&(action==='next'||action==='quick-more'||action?.startsWith('today-reset'))){
        flushErrorRule();
        HazzardRouter.go(quickMode?location.href:HazzardSetComplete.TODAY,{replace:true,force:true});return;
      }
      if(quickMode&&action==='quick-more'){
        flushErrorRule();chooseQuick();position=0;
        render();saveView();host.scrollTop=0;return;
      }
      if(action==='practice-result-question'||action==='prev'&&HazzardRouter.finishedSet()){
        const list=visible(),target=action==='prev'?list.length-1:list.findIndex(q=>q.id===button.dataset.id);
        if(target<0)return;
        if(action!=='prev'){
          missedPlace={id:button.dataset.id,top:Math.round(button.getBoundingClientRect().top-host.getBoundingClientRect().top),all:missedAll};
          if(weakTopic)HazzardScreenResume.keep({missedPlace});
        }
        // Prev takes the end screen's place, as finishing took the last question's; a Missed row opens over the end screen.
        if(weakTopic){HazzardRouter.go(weakURL(target),action==='prev'?weakSwap():{});return;}
        position=target;lookingBack=true;render();host.scrollTop=0;host.querySelector('.mcq-stem')?.focus({preventScroll:true});return;
      }
      if(action==='today-reset'||action==='today-reset-cancel'){
        const footer=button.closest('.today-reset');
        const confirm=action==='today-reset';
        footer.innerHTML=todayResetButtons(confirm);
        footer.querySelector(confirm?'[data-mcq="today-reset-confirm"]':'[data-mcq="today-reset"]').focus();
        return;
      }
      if(action==='today-reset-confirm'){
        button.closest('dialog')?.close();notice='';
        try{resetToday();host.scrollTop=0;}
        catch(error){notice=HazzardHealth.plain(error,HazzardHealth.trouble.setSave);}
        render();saveView();
        host.querySelector(notice?'[data-mcq="navigate"]':'.mcq-stem')?.focus({preventScroll:true});
        return;
      }
      if(action==='navigate'){showNavigator(visible());return;}
      if(action==='mark-test'&&timedRun()){const id=visible()[position]?.id;if(!id)return;const marks=new Set(history.state?.timedTestMarks||[]);if(marks.has(id))marks.delete(id);else marks.add(id);HazzardScreenResume.keep({timedTestMarks:[...marks]});button.setAttribute('aria-pressed',String(marks.has(id)));return;}
      if(action==='redo-set'&&practiceSetRun){
        if(!window.confirm('Start this set again? Your grades stay saved, but this attempt will be replaced.'))return;
        const built={ids:pick('set',{rows:setPool,answers,weakDrill:params.has('weakDrill'),redo:true,size:Number(params.get('setSize'))||0}).ids};
        const url=new URL(location.href);url.searchParams.set('redoSet','1');
        HazzardScreenResume.keep({practiceSet:built,sessionView:null},url);
        retryAnswers.clear();clearedSlots.clear();emptySet=null;showSet(built.ids);position=0;render();host.scrollTop=0;
        host.querySelector('.mcq-stem')?.focus({preventScroll:true});return;
      }
      if(button.dataset.cross!==undefined){

        const row=button.closest('.mcq-option-row'),question=button.closest('[data-bank-id]');
        if(!row||!question||button.hidden||row.querySelector('[data-option]')?.disabled)return;
        crossHint(host);
        let marked;
        try{marked=crossed.toggle(question.dataset.bankId,Number(button.dataset.cross));}
        catch{notice=HazzardHealth.trouble.cross;render();return;}
        showCrossed(row,button,marked);
        return;
      }
       if(action==='next-questions'&&todayMode){
         flushErrorRule();pinnedQuestionId=null;
         // Next questions from Today or Overdue reviews: the set still open continues, else a new one opens.
         if(!bonusMode||overdueMode){HazzardRouter.go('?chapter=bank&review=1&today=1&bonus=1');return;}
         try{reviewBatch=pick('next',{items,topics:todayTopicData});}
         catch(error){refuse(HazzardHealth.plain(error,HazzardHealth.trouble.setSave));return;}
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
        pinnedQuestionId=null;
        const mistakeIds=remainingMisses(setScore(visible()).misses).map(q=>q.id);
        // again: missing every question a second time gives the same set, which needs an address of its own to open.
        const again=retrySession&&!weakTopic?(Number(params.get('again'))||1)+1:0;
        crossed.clear(mistakeIds);
        if(mistakeIds.length)HazzardRouter.go(sessionURL(mistakeIds)+'&retry=1&counted=1&from='+(todayMode||again&&params.get('from')==='today'?'today':'set')+(again?'&again='+again:''),
          {state:{mistakesParent:history.state?.mistakesParent||history.state?.hazzardTrail}});
        return;
      }
      restoredViewUnchanged=false;
      if(['next','prev','next-unanswered'].includes(action)){pinnedQuestionId=null;flushErrorRule();hiddenTarget=null;}
      if(action==='clear-filters'){pinnedQuestionId=null;flushErrorRule();filter='all';topic='all';year=[];level=[];savedOnly=false;position=0;rebuildAnswered();linkedSet=null;const url=new URL(location.href);url.hash='';for(const k of ['source','focus','quick','saved','q'])url.searchParams.delete(k);HazzardScreenResume.keep({},url);render();saveView();host.scrollTop=0;return;}
      if(action==='retry-body'){render();return;}
      if(action==='retry-finish'){finishTimed();return;}if(action==='load'){load();return;}if(action==='save'){save();render();return;}
       if(action==='start'){const count=host.querySelector('#testQuestionCount');if(count&&!count.reportValidity())return;if(count)settings.length=count.valueAsNumber;newPaper();return;}
       if(action==='builder'){flushErrorRule();building=true;reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;const url=new URL(location.href);url.searchParams.delete('run');url.searchParams.delete('n');HazzardScreenResume.keep({mcqReviewingPaper:false},url);render();host.scrollTop=0;return;}
       // Resume on the Create a test screen is the reader's own resume: the clock restarts.
       if(action==='resume'&&paper&&!paper.finished)resumeTimed();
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
          if(url.href===location.href){if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(builderURL,history.state,true);else HazzardScreenResume.keep({},builderURL);}
          if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(url,{...history.state,hazzardPreviousURL:builderURL.href,mcqReviewingPaper:false},false);
          else HazzardScreenResume.push({hazzardPreviousURL:builderURL.href,mcqReviewingPaper:false},url);
        }else{
          if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(url,{...history.state,mcqReviewingPaper:false},true);
          else HazzardScreenResume.keep({mcqReviewingPaper:false},url);
        }
        render();host.scrollTop=0;return;
      }
      const list=visible();
      if(action==='review'){
        // Its own history entry, as in a past paper: Back from the answers returns to the result, where it was left.
        HazzardRouter.commitUI(location.href,{...history.state,hazzardSnapshot:null,mcqReviewingPaper:true,mcqReviewFrom:history.state?.hazzardTrail||null},false);
        reviewingPaper=true;position=Number(button.dataset.reviewPosition)||0;render();host.scrollTop=0;return;
      }
      if(action==='paper-score'){backToScore();return;}
      if(action==='retry-missed'){
        const missed=pick('mistakes',{list:list.filter(isScoredMockQuestion),stateOf:stateFor});
        startPaper(missed,paper.track,true);return;
      }
      const q=list[position];if(!q)return;
      if(button.dataset.image!==undefined){openImage(button.querySelector('img'));return;}
      if(action==='try-again'){
        retakes.add(q.id);retryAnswers.delete(q.id);rememberSitting();render();
        host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});host.querySelector('[data-option]')?.focus({preventScroll:true});return;
      }
      const state={...stateFor(q)};
      if(action==='next-unanswered'){
        const remaining=list.map((q,i)=>({q,i})).filter(x=>x.i!==position&&!doneInSet(x.q)),next=remaining.find(x=>x.i>position)||remaining[0];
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
        if(paperTimer()){finishTimed();return;}
        if(paper){paper.finished=true;paper.finishedAt=paper.at=Date.now();reviewingPaper=false;paperPending=true;try{HazzardScreenResume.keep({mcqReviewingPaper:false});}catch{}save();render();host.scrollTop=0;}
        return;
      }
      if(action==='leave-ask'){
        paperConfirm=null;paperConfirmTrigger=null;pauseTimed();render();host.scrollTop=0;return;
      }
      if(action==='resume-timed'){
        delete host.dataset.exitTo;resumeTimed();render();return;
      }
      if(action==='leave-paper'){HazzardRouter.go(host.dataset.exitTo||'?practice=1');return;}
       if(action==='next'||action==='prev'){
         if(weakTopic){
           if(action==='prev'){
             if(position<=0)return;
             const target=weakURL(position-1);
             if(history.state?.hazzardPreviousURL===target.href)history.back();
             else HazzardRouter.go(target,{replace:true});
             return;
           }
           const pendingIndex=list.findIndex(item=>!doneInSet(item));
           const finished=pendingIndex<0;
           const next=finished?list.length:position+1<list.length?position+1:pendingIndex;
           if(updateWeakSession(saved=>{
             saved.resume=Math.max(saved.resume,Math.min(next,list.length-1));
             if(finished)saved.finished=true;
           }))HazzardRouter.go(weakURL(next),finished?weakSwap():{});
           return;
         }
        if(action==='prev')lookingBack=true;
        if(action==='next'&&fixedPractice){
          const remaining=list.findIndex(item=>!doneInSet(item));
          if((remaining<0&&!directoryPick)||nextPosition(list)<0){
            // Reaching the end does not complete the set. Return to the first gap.
            position=remaining<0||directoryPick?list.length:remaining;
            if(todayMode){
              const batchIndex=position===list.length?-1:reviewBatch.ids.findIndex(id=>currentId(id)===list[position].id);
              rememberReviewPosition(batchIndex<0?reviewBatch.ids.length:batchIndex);
            }
            render();host.scrollTop=0;return;
          }
        }
        if(action==='next'&&position===list.length-1&&mockMode){
          if(paper.finished&&reviewingPaper){backToScore();return;}
          if(list.some(x=>!stateFor(x).checked)){
             paperConfirm='end';paperConfirmTrigger='next';render();
            return;
          }
          if(paperTimer()){finishTimed();return;}
          paper.finished=true;paper.finishedAt=paper.at=Date.now();reviewingPaper=false;paperConfirm=null;paperConfirmTrigger=null;paperPending=true;
          try{HazzardScreenResume.keep({mcqReviewingPaper:false});}catch{}
          save();render();host.scrollTop=0;return;
        }
        position=action==='next'?nextPosition(list):position-1;if(todayMode){const batchIdx=reviewBatch.ids.findIndex(id=>currentId(id)===list[position].id);rememberReviewPosition(batchIdx>=0?batchIdx:reviewBatch.ids.length);}if(mockMode&&!paper?.finished)save();render();if(bankMode)host.querySelector('.mcq-question')?.scrollIntoView({block:'start'});else host.scrollTop=0;return;
      }
      if(button.dataset.option===undefined)return;
      if(mockMode&&paper?.finished)return;
      const chosenIndex=Number(button.dataset.option);
      // An expired paper is still timed until submission. A tap between
      // the deadline and the next clock tick must never grade a late choice.
      const timer=paperTimer();
      if(timer){
        if(timeLeft(timer)<=0){finishTimed();return;}
        const saved=saveTimedChoice(q,grade(q,chosenIndex));
        const y=host.scrollTop;render(saved?'answer':false);host.scrollTop=y;return;
      }
      if(state.checked||grading)return;
      const accepted=q.accepted||[q.c],annulledMock=mockMode&&!isScoredMockQuestion(q),isCorrect=!annulledMock&&accepted.includes(chosenIndex);
      function gradeChoice(){
        if(lifetime.signal.aborted||displayedQuestionId!==q.id)return;
        if(todayMode&&!bonusMode&&!priorDay()&&todaySession()?.run!==todayRun?.run){sync();return;}
        let baseStore,previousAnswer,previousAnswers,review;
        const rawStore=HazzardStorage.storedValue(KEY),rawReview=HazzardStorage.storedValue(HazzardReview.KEY),rawPaper=mockMode?localStorage.getItem(PAPER_KEY):null;
        try{
          baseStore=readStore(false);
          previousAnswers=currentAnswers(baseStore.answers);
          previousAnswer=previousAnswers[q.id];
          review=HazzardReview.read();
        }catch{refuse(HazzardHealth.trouble.answers);return;}
        // A storage event can still be queued when a second tab grades this same new question.
        const inBatch=inReviewBatch(q);
        const localNew=todayMode&&!inBatch?todayNewAnswers.get(q.id):null;
        if(todayMode&&!inBatch&&HazzardChanged.priorAnswer(q,previousAnswer)?.checked&&previousAnswer.at>=(localNew?.at||0)){sync();return;}
        const at=Math.max(Date.now(),(answers.get(q.id)?.at||0)+1,(previousAnswer?.at||0)+1,(localNew?.at||0)+1);
        const nextState=grade(q,chosenIndex,at,previousAnswer);
         const todayTag=overdueMode?'review:'+(todaySession()?.run?todaySession().run+':':''):(bonusMode?'bonus:':inBatch?'review:':'new:')+(todayRun?todayRun.run+':':'');
         const eventId=(todayMode&&!priorDay()?'today:'+todayTag:'')+HazzardMCQ.attemptCode(at);
        const log=annulledMock?null:logAction(q,'answer',eventId,at,{[q.id]:previousAnswer});
        if(log){
          log.entry[1]=isCorrect?'c':'w';
          const timing=window.HazzardDebug?.study?.answerClock(q);
          if(timing)log.entry.push(...timing);
        }
        try{
          HazzardStorage.together(()=>{
            const merged=mergeStore(baseStore,{version:1,answers:{[q.id]:nextState}});
            HazzardStorage.setItem(KEY,JSON.stringify(merged));
            if(!persistedAnswer(q.id,nextState))throw Error(HazzardHealth.trouble.saveAnswer);
            if(!annulledMock){
              // A first grade on new wording starts with no earlier review interval.
              HazzardReview.applyGrade(review,q,nextState,isCorrect,previousAnswers,gradeCatalog,
                {inBatch,review:inBatch&&!reviewBatch.next&&!todayRun,overdueItems:overdueMode?items:null});
              HazzardReview.write(review);
            }
            if(mockMode&&paper){
              const pid=paperId(q),now=Date.now(),stored=HazzardStorage.readProtected(PAPER_KEY,()=>null);
              const baseAns=samePaper(stored?.paper,paper)?mergePaperAnswers(stored.paper.answers,paper.answers):paper.answers;
              const nextPaper={...paper,position,at:now,answers:{...baseAns,[pid]:nextState}};
              HazzardStorage.setItem(PAPER_KEY,JSON.stringify({version:1,settings,paper:nextPaper,at:now}));
              // Publish the in-memory paper only when all answer writes succeed.
            }
            if(!annulledMock && !log)throw Error(HazzardHealth.trouble.logSave);
            appendLog(log);
          });
          if(mockMode && paper){paper=JSON.parse(localStorage.getItem(PAPER_KEY)).paper;paperPending=false;}
          storageError='';
        }catch(error){
          const previousValues=[[KEY,rawStore],[HazzardReview.KEY,rawReview]];
          if(mockMode)previousValues.push([PAPER_KEY,rawPaper]);
          refuse(rollbackAnswer(previousValues,error));return;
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
        if(todayMode){
          if(inBatch){reviewBatch.answers[q.id]=nextState;rememberReviewBatch();}
          else todayNewAnswers.set(q.id,nextState);
          if(isCorrect)todayMisses.delete(q.id);else todayMisses.set(q.id,at);
          persistTodaySession();
        }
        if(log)window.HazzardDebug?.study?.trackAttempt(q.id,eventId,nextState.selected);
        HazzardMCQ.gradesSaved({[q.id]:nextState},{first:log?.entry[2]?(isCorrect?'right':'wrong'):null,outcome:isCorrect?'right':'wrong'});
        const y=host.scrollTop;render('answer');host.scrollTop=y;
        host.querySelector('[data-mcq="next"]')?.focus({preventScroll:true});
      }
      grading=true;
      HazzardStorage.withWriteLock(()=>HazzardStorage.withGradeLog(gradeChoice))
        .catch(()=>refuse(HazzardHealth.trouble.saveAnswer))
        .finally(()=>{grading=false;});
    });
    listen(window,'hazzard-practice-settings-change',()=>{({generatedSelected,drillSelected}=readSettings());if(loaded){const y=host.scrollTop;render();host.scrollTop=y;}});
    listen(window,'hazzard-saved-change',()=>{
      if(loaded){const y=host.scrollTop;render();host.scrollTop=y;}
      else if(early){
        const button=host.querySelector('[data-review-later]');
        if(button)button.outerHTML=revisionButtons(early.q);
      }
    });
    listen(window,'hazzard-review-day',()=>{
      if(emptySet&&controller.active&&loaded){sync();return;}
      if(!todayMode||!controller.active||!loaded||reviewBatch?.day===HazzardReview.day())return;
      if(priorDay()){
        const next=host.querySelector('.mcq-actions [data-mcq=next]');
        refreshTodayHeader(visible());
        if(next)next.querySelector('span').textContent='Start today';
      }else if(!bonusMode)sync();
    });
    sync();listen(window,'storage',event=>{
      const cursorChanged=event.key===CURSORS_KEY&&todayMode&&!bonusMode;
      const cursor=cursorChanged?todaySession():null;
      const resetElsewhere=cursorChanged&&cursor?.run!==todayRun?.run;
      // A background Quick 4 page must not overwrite the next round or
      // the new position when it saves its view on return.
      const next=quickMode&&loaded&&!priorDay()&&!resetElsewhere&&cursor?.quick4;
      const moved=next&&Array.isArray(next.ids)&&(next.activeId!==todayActive||
        next.ids.length!==quickIds?.length||next.ids.some((id,i)=>id!==quickIds[i]));
      if(moved)chooseQuick(next,true);
      if(resetElsewhere||moved||
        event.key===KEY||event.key===LOG_KEY||event.key===PAPER_KEY||event.key===SAVED_KEY||event.key===HazzardReview.KEY||event.key===null)sync();
    });listen(window,'pageshow',event=>{if(event.persisted)sync()});
    return controller;
  };
