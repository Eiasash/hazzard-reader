/* Bundled cards and personal highlights share one review record and scheduler. */
window.HazzardFlashcards = (() => {
  const {KEY,empty,valid,merge,progress,highlightId,isPersonal}=HazzardFlashcardStore;
  const {index,personalCards,hasHighlight,askKeep,recallBlocks,foldRecall,buttonFor}=HazzardFlashcardReading;
  function dueDay(record, today = HazzardReview.day()){
    if(record.grade==='new')return HazzardReview.day(record.at);
    const raw = record.due || HazzardReview.plus(HazzardReview.day(record.at), HazzardReview.STEPS[0]);
    return HazzardReview.effectiveDue ? HazzardReview.effectiveDue(raw, record.at, today) : raw;
  }
  const DUE_LIMIT=10;
  const dailyVisitKey='hazzard-today-cards:'+location.pathname;
  let dailyVisit=null;
  function dailyState(){
    const day=HazzardReview.day();
    if(dailyVisit?.day===day)return dailyVisit;
    try{dailyVisit=JSON.parse(sessionStorage.getItem(dailyVisitKey));}catch{dailyVisit=null;}
    if(dailyVisit?.day!==day)dailyVisit={day};
    return dailyVisit;
  }
  function saveDaily(){
    try{sessionStorage.setItem(dailyVisitKey,JSON.stringify(dailyVisit));}catch{}
  }
  const dailyRoute=()=>new URL(location.href).searchParams.get('daily')==='1';
  // The Flashcards line and the invitation after Today use the same dates.
  // Today keeps its original ten-card allowance and its own saved selection.
  function dailyProgress(cards,records,today){
    const due=cards.filter(({id})=>records[id]&&!records[id].removed&&dueDay(records[id],today)<=today)
      .sort((a,b)=>dueDay(records[a.id],today).localeCompare(dueDay(records[b.id],today))).map(c=>c.id);
    const done=Object.values(records).filter(r=>!r.removed&&r.grade!=='new'&&r.at>0&&HazzardReview.day(r.at)===today).length;
    return {due,done};
  }
  async function dailyCards(){
    const {cards}=await index(),records=gradesFor(cards),plan=dailyState();
    const {due,done}=dailyProgress([...cards,...personalCards(records)],records,plan.day);
    return plan.ids?plan.ids.filter(id=>due.includes(id)):due.slice(0,Math.max(0,DUE_LIMIT-done));
  }
  async function dailyHook(){
    const plan=dailyState();
    await Promise.all([HazzardLoadScript('js/reading-layout.js'),HazzardLoadScript('js/memory-aids.js'),HazzardLoadScript('js/exam-evidence.js')]);
    const [library,items]=await Promise.all([HazzardMemoryAids.load(),HazzardStudyHome.reviewContext([],false).then(ctx=>ctx.catalog)]);
    const aids=library.chapters,chapters=Object.keys(aids).filter(ch=>aids[ch]?.length);
    let key=plan.hook;
    if(!key||!aids[key]?.length){
      const byId=new Map(items.map(q=>[HazzardMCQ.currentId(q.id),q]));
      const log=HazzardMCQ.rawValue(HazzardMCQ.LOG_KEY,HazzardMCQ.validLog,HazzardMCQ.emptyLog),rates=new Map();
      for(const [id,entries] of Object.entries(log.items)){
        const q=byId.get(HazzardMCQ.currentId(id)),ch=String(HazzardMCQ.studyChapter(q)||'').replace(/s$/,'')+'s';
        if(!aids[ch]?.length)continue;
        const scores=entries.filter(e=>!e[5]&&e[4]==='answer'&&HazzardReview.day(e[0]*60000)===plan.day);
        if(!scores.length)continue;
        const row=rates.get(ch)||{ch,wrong:0,total:0};row.total+=scores.length;row.wrong+=scores.filter(e=>e[1]==='w').length;rates.set(ch,row);
      }
      key=[...rates.values()].filter(r=>r.wrong).sort((a,b)=>b.wrong/b.total-a.wrong/a.total||b.wrong-a.wrong||a.ch.localeCompare(b.ch))[0]?.ch;
      if(!key){
        await HazzardLoadScript('js/stats.js');
        const ranked=await HazzardStats.cramOrder(chapters.map(ch=>ch.replace(/s$/,'')));
        key=ranked.map(row=>String(row.id).replace(/s$/,'')+'s').find(ch=>aids[ch]?.length)||chapters[0];
      }
      if(!key)return null;
      plan.hook=key;saveDaily();
    }
    return {chapter:key,aid:aids[key][0]};
  }
  async function showDailyHook(host){
    host.hidden=false;host.replaceChildren();const plan=dailyState();
    if(plan.done){host.replaceChildren();host.hidden=true;return;}
    const hook=await dailyHook();
    if(!host.isConnected||host.hidden||!dailyRoute()||dailyState()!==plan)return;
    if(hook){host.dataset.aidChapter=hook.chapter;host.append(HazzardMemoryAids.render(hook.chapter,[hook.aid],false));}
    const finish=document.createElement('button');finish.type='button';finish.className='primary';finish.textContent='Finish today';
    // The day ends on the one Today finish screen: score, missed questions and the next step.
    finish.onclick=()=>{plan.done=true;saveDaily();HazzardRouter.go('?chapter=bank&review=1&today=1');};
    host.append(finish);
  }
  function gradesFor(cards){
    const records={...progress().cards};
    let chapters;
    try{chapters=HazzardStorage.readProtected('hazzard-drills-v1',()=>({chapters:{}})).chapters||{};}catch{return records;}
    for(const card of cards){
      if(records[card.id])continue;
      const prior=(card.recallKeys||[]).map(key=>chapters[key.split(':')[0]]?.grades?.[key]).filter(n=>n===0||n===1);
      if(prior.length)records[card.id]={grade:prior.includes(0)?'again':'know',at:0,step:0,due:'1970-01-01'};
    }
    return records;
  }
  let pane, session, requested, catalog, lookup, onResize, manifestPromise, lastUndo = null;
  let currentRequest = 0, saving = false, pendingGrade = Promise.resolve();
  function chapterName(chapter) {
    if (chapter === 'all') return 'All chapters';
    return HazzardChapterLabel(String(chapter).replace(/^laws$/, 'law'));
  }
  function loadYieldOrder() {
    return manifestPromise ||= (window.HazzardManifest||fetch('manifest.json').then(response=>response.json()))
      .then(data => {
        return Array.isArray(data.examShareOrder) && data.examShareOrder.length ? data.examShareOrder.map(String) : Array.isArray(data.examYieldOrder) ? data.examYieldOrder.map(String) : [];
      })
      .catch(() => { manifestPromise = null; return []; });
  }
  const parts=new Map();
  async function cardText(card){
    if(!card||card.front!=null)return card;
    const part=card.part;
    if(!parts.has(part))parts.set(part,fetch('data/flashcard-text/'+part+'.json').then(response=>{
      if(!response.ok)throw Error(HazzardHealth.trouble.deck);
      return response.json();
    }).catch(error=>{parts.delete(part);throw error;}));
    const entry=(await parts.get(part))[card.id];
    if(!entry)throw Error(HazzardHealth.trouble.deck);
    return Object.assign(card,entry);
  }
  async function readCard(id){
    if(isPersonal(id))return progress().cards[id]?.passage;
    return cardText((await index()).cards.find(c=>c.id===id));
  }

  const isShowing = () => pane && !pane.hidden && document.body.classList.contains('flashcards-open');
  const element = id => pane.querySelector('#' + id);
  const deckKey = ({scope, order}) => [location.pathname, scope, order].join('|');
  let deckDatabase;
  function deckStore(){
    return deckDatabase ||= new Promise((resolve,reject)=>{
      const request=indexedDB.open('hazzard-flashcard-decks-v1',1);
      request.onupgradeneeded=()=>request.result.createObjectStore('decks');
      request.onsuccess=()=>resolve(request.result);
      request.onerror=()=>reject(request.error);
      request.onblocked=()=>reject(Error(HazzardHealth.trouble.cardOpen));
    });
  }
  async function savedDeck(view){
    try{
      const db=await deckStore();
      return await new Promise((resolve,reject)=>{
        const request=db.transaction('decks').objectStore('decks').get(deckKey(view));
        request.onsuccess=()=>resolve(request.result);
        request.onerror=()=>reject(request.error);
      });
    }catch{return null;}
  }
  async function rememberDeck(snapshot){
    try{
      const db=await deckStore();
      db.transaction('decks','readwrite').objectStore('decks').put(snapshot,deckKey(snapshot));
    }catch{/* History still retains the deck for this tab. */}
  }
  function saveSession() {
    if (!session) return;
    const cardId = session.ids[session.position] || null;
    const snapshot = {...session, cardId, ...HazzardScreenResume.captureSurface(pane,{scrollOnly:true})};
    if(!dailyRoute())rememberDeck(snapshot);
    const url = new URL(location.href);
    if (url.searchParams.get('tab') === 'flashcards') {
      if (session.scope && session.scope !== 'all') url.searchParams.set('scope', session.scope);
      else url.searchParams.delete('scope');
      url.searchParams.set('order', session.order);
      if (cardId) url.searchParams.set('card', cardId);
      else url.searchParams.delete('card');
      HazzardScreenResume.keep({hazzardFlashcards: snapshot},url);
    } else {
      HazzardScreenResume.keep({hazzardFlashcards: snapshot});
    }
  }
  function getState() {
    const cur = session || history.state?.hazzardFlashcards;
    if (!cur) return null;
    const cardId = cur.cardId || cur.ids?.[cur.position] || null;
    return {
      scope: cur.scope || 'all',
      order: cur.order || 'all',
      day: cur.day,
      ids: Array.isArray(cur.ids) ? cur.ids.slice() : undefined,
      position: cur.position || 0,
      cardId,
      revealed: !!cur.revealed,
      scrollTop: pane?.scrollTop || cur.scrollTop || 0
    };
  }
  function restoreState(state) {
    if (!state || typeof state !== 'object') return;
    requested = {
      scope: state.scope || 'all',
      order: state.order || 'all',
      day: state.day,
      ids: Array.isArray(state.ids) ? state.ids.slice() : undefined,
      position: Number.isInteger(state.position) ? state.position : 0,
      cardId: state.cardId || null,
      revealed: !!state.revealed,
      scrollTop: Number.isFinite(state.scrollTop) ? state.scrollTop : null
    };
    if (isShowing()) return show();
  }

  function showError(message) {
    const alert = element('flashcardError');
    alert.textContent = message;
    alert.hidden = false;
    onResize();
  }

  function appendAnswerText(parent, text, source) {
    const index = source?.label && /^https:\/\//.test(source.href) ? text.lastIndexOf(source.label) : -1;
    if (index < 0) {
      parent.append(text);
      return;
    }
    const link = document.createElement('a');
    link.href = source.href;
    link.textContent = source.label;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    parent.append(text.slice(0, index), link, text.slice(index + source.label.length));
  }

  function setRevealed(revealed){
    session.revealed=revealed;
    const toggle=element('flashcardReveal');toggle.setAttribute('aria-expanded',String(revealed));
    toggle.textContent=revealed?'Hide answer':'Show answer';
    element('flashcardAnswer').hidden=!revealed;
    for(const button of pane.querySelectorAll('[data-flash-grade]'))button.disabled=!revealed;
  }
  function toggleAnswer(){
    if(!session||!isShowing())return;
    setRevealed(!session.revealed);saveSession();onResize();
  }
  function showCount(label,position){
    const count=element('flashcardCount'),article=element('flashcardArticle');
    count.textContent=label;
    if(!position){article.before(count);return;}
    const index=document.createElement('span');
    index.className='flashcard-position';index.textContent=position;
    count.append(' ',index);article.prepend(count);
  }
  function render(focus = false, missingCard = false) {
    if (!session || !catalog) return;
    const card = lookup.get(session.ids[session.position]), records = gradesFor(catalog);
    if(card&&card.front==null){
      const active=session,position=session.position;
      const current=()=>active===session&&position===active.position&&isShowing();
      element('flashcardArticle').hidden=true;
      showCount('Opening card…');
      cardText(card).then(()=>{if(current())render(focus,missingCard);})
        .catch(error=>{
          if(!current())return;
          showCount('');
          showError(HazzardHealth.plain(error,HazzardHealth.trouble.deck));
        });
      return;
    }
    if(card)cardText(lookup.get(session.ids[session.position+1])).catch(()=>{});
    const question = element('flashcardFront');
    const article = element('flashcardArticle'), completion = element('flashcardCompletion');
     const daily=dailyRoute(),hookHost=element('dailyMemoryHook');
     pane.querySelector('.flash-screen-title').textContent=daily?'Today':'Flashcards';
     pane.setAttribute('aria-label',daily?'Today':'Flashcards');
    element('flashcardOrder').hidden=daily;hookHost.hidden=!daily||!!card;
    const line=element('flashcardToday');
    line.hidden=daily;
    if(!daily){
      const {due,done}=dailyProgress(catalog,records,HazzardReview.day());
      line.hidden=!due.length&&!done;
      line.disabled=!due.length;
      line.textContent=(due.length+done)+' due today · '+done+' done · '+due.length+' left';
      line.onclick=()=>restart('due',due.slice(0,DUE_LIMIT),'all');
    }
    if(daily&&!card)showDailyHook(hookHost).catch(error=>showError(HazzardHealth.plain(error,HazzardHealth.trouble.hooks)));
    article.hidden = !card;
    completion.hidden = !!card;
    for(const button of element('flashcardOrder').children)button.setAttribute('aria-pressed',String(button.dataset.order===session.order));
    element('flashcardError').hidden = true;
    if(missingCard)showError(HazzardHealth.trouble.cardMissing);
    const modeLabel = session.order === 'new' ? 'Learning new · ' : '';
    if (card) {
      if(article.dataset.cardId!==card.id)window.HazzardDebug?.study?.card(card.chapter,card.page,isPersonal(card.id));
      article.dataset.cardId = card.id;
      const previous=records[card.id];
      const knownStep=HazzardReview.advance(previous?.step??0,true,!previous);
      const todayStr=HazzardReview.day();
      const rawKnowDue=HazzardReview.plus(todayStr,HazzardReview.STEPS[knownStep]);
      const cappedKnowDue=window.HazzardPlan?HazzardPlan.capDue(rawKnowDue,todayStr):rawKnowDue;
      const knowDays=window.HazzardPlan?Math.max(0,HazzardPlan.daysBetween(todayStr,cappedKnowDue)):HazzardReview.STEPS[knownStep];
      pane.querySelector('[data-flash-grade="know"]').textContent='Got it · '+(knowDays===0?'done today':knowDays===1?'tomorrow':knowDays+' days');
      pane.querySelector('[data-flash-grade="again"]').textContent='Again · '+(knowDays===0?'done today':'tomorrow');
      const elective = window.HazzardElectiveChapters?.has(String(card.chapter)) ? ' · Elective (outside P005)' : '';
      const position=(session.position+1).toLocaleString('en-GB')+'\u00a0of\u00a0'+session.ids.length.toLocaleString('en-GB');
      showCount(modeLabel+chapterName(card.chapter)+elective,position);
      question.textContent = card.front;
      const practiceSplit=new RegExp('(?:^|\\s+)(?:>\\s*)?(?:'+HazzardChapterContent.PRACTICE_LABEL+')\\s*:\\s*','iu');
      const [printed,...practice]=isPersonal(card.id)?[card.back]:card.back.split(practiceSplit);
      const back=element('flashcardBack');back.replaceChildren();
      appendAnswerText(back, printed, card.answerSource);
      for (const text of practice) {
        const note = HazzardChapterContent.practiceFold(HazzardChapterContent.textDir(text) === 'rtl'), body = document.createElement('div');
        body.className = 'reader-guidance';
        appendAnswerText(body, text, card.answerSource);
        note.append(body);
        back.append(note);
      }
      for(const face of [question,back]){
        const {dir,lang}=HazzardMCQ.questionScript({q:face.textContent});
        face.dir=dir;face.lang=lang;
        if(dir==='rtl'){HazzardChapterContent.formatHebrewReferences(face);HazzardChapterContent.isolateMixedText(face);}
      }
      HazzardChapterContent.wrapInlineCitations(back,{studySources:true});
      const source = element('flashcardSource'), sourceChapter = card.readChapter || card.chapter;
      const sourceFold=source.closest('details'),inline=sourceFold.querySelector('.flashcard-inline-sources');
      sourceFold.open=false;inline.replaceChildren();
      for(const cite of back.querySelectorAll('.inline-cite-group,.study-source-cite')){
        if(cite.parentElement.closest('.inline-cite-group,.study-source-cite'))continue;
        inline.append(cite.cloneNode(true));cite.classList.add('reading-source-former');
      }
      // A supporting paper can be cited separately from the Book passage.
      if(card.answerSource?.label&&!card.back.includes(card.answerSource.label)){
        appendAnswerText(inline,card.answerSource.label,card.answerSource);
      }
      const sourceURL = new URL(location.href);
      sourceURL.search = new URLSearchParams({chapter: sourceChapter, cardSource: card.id});sourceURL.hash='';
      if(card.questionId)sourceURL.search = new URLSearchParams({chapter:'bank',q:card.questionId,answerHighlight:card.anchor});
      else{
        sourceURL.hash=card.anchor||(card.page?'p'+card.page:'');
        if(card.source?.lawCard)sourceURL.searchParams.set('lawCard',card.source.lawCard);
      }
      source.href = sourceURL.href;
      source.textContent = card.sourceLabel || 'Read the passage · Ch. ' + sourceChapter + ', p. ' + card.page;
      const context = element('flashcardContext');
      context.hidden = !card.studyReference;
      if (card.studyReference) {
        const studyURL = new URL(sourceURL);
        studyURL.searchParams.set('chapter', card.chapter + 's');
        studyURL.hash = card.studyReference.anchor;
        context.href = studyURL.href;
        context.textContent = 'Summary reference · ' + card.studyReference.label;
      } else context.removeAttribute('href');
      setRevealed(!!session.revealed);
      window.HazzardStudyPage?.decorateAbbreviations?.(article, card.chapter, {allowMetadata: true, wrapFirst: true});
      for(const button of pane.querySelectorAll('[data-flash-grade]'))button.disabled=!session.revealed;
      if (focus) question.focus();
    } else {
      if(daily&&dailyState().done){HazzardRouter.go('?chapter=bank&review=1&today=1',{replace:true});return;}
      // Practice offers ten new cards once a day.
      if(session.order==='new')HazzardScreenResume.set('new-cards',session.day);
      const inScope=catalog.filter(item=>session.scope==='all'||item.chapter===session.scope);
      // A due deck with nothing left due today, whether it opened empty or was just finished.
      const today=HazzardReview.day(),graded=inScope.map(item=>records[item.id]).filter(r=>r&&!r.removed);
      const noneDue=!daily&&session.order==='due'&&!graded.some(r=>dueDay(r,today)<=today);
      const unseen=noneDue?inScope.filter(item=>!records[item.id]).slice(0,10).map(item=>item.id):[];
      const nextDue=noneDue?graded.map(r=>dueDay(r,today)).filter(day=>day>today).sort()[0]||'':'';
      const again=session.ids.filter(id=>records[id]?.grade==='again'),know=session.ids.filter(id=>records[id]?.grade==='know').length;
      showCount(modeLabel + chapterName(session.scope));
      const choose=(label,order,ids)=>({label,attrs:'data-flash-next="'+order+'"',order,ids});
      const {back,practice,origin}=HazzardSetComplete,base=String(session.scope).replace(/s$/,'');
      // Today's own step (the memory hook with Finish today) follows below, and leads to the Today end screen.
      const steps=daily?[]:[
        unseen.length?choose('Learn '+unseen.length+(unseen.length===1?' new card':' new cards'),'new',unseen):null,
        again.length?choose('Repeat cards marked Again ('+again.length+')',session.order,again):null,
        origin()||(/^(?:\d+|law)$/.test(base)?back('the chapter','?chapter='+base+'s'):practice()),
        session.ids.length?choose('Repeat this deck',session.order,session.ids):null];
      const dueLabel=nextDue===HazzardReview.plus(today,1)?'tomorrow':nextDue.slice(8,10)+'.'+nextDue.slice(5,7)+'.'+nextDue.slice(0,4);
      const root=HazzardSetComplete.mount(completion,{title:daily?'Memory hook':session.ids.length?'Deck complete':session.order==='due'?'No flashcards due today':'No flashcards in this selection',
        score:!daily&&session.ids.length?know+' known · '+again.length+' to practice again':'',
        notes:nextDue?'<p class="meta">Next cards due: '+dueLabel+'.</p>':'',steps});
      for(const button of root.querySelectorAll('[data-flash-next]'))button.onclick=()=>{
        const step=steps.find(step=>step?.label===button.textContent);restart(step.order,step.ids);
      };
      if (focus) root.querySelector('h2').focus();
    }
    const undoBar = element('flashcardUndo');
    if (undoBar) {
      const showUndo = !!lastUndo && session.ids[lastUndo.position] === lastUndo.id;
      undoBar.hidden = !showUndo;
      if (showUndo) element('flashcardUndoText').textContent = 'Graded: ' + lastUndo.label;
    }
    onResize();
  }

  async function show() {
    const request = ++currentRequest;
    const isRequested = !!requested;
    const params = new URL(location.href).searchParams;
    const cardId=params.get('card')||null,order=params.get('order');
    // Older share links omitted the Browse order. A bare Flashcards entry still opens Due.
    const legacyCardLink=cardId&&!order&&!dailyRoute();
    const urlDefault = {
      scope: params.get('scope') || 'all',
       order: ['all','due','new'].includes(order)?order:legacyCardLink?'all':'due',
      cardId
    };
    const saved = requested || history.state?.hazzardFlashcards;
    const today = HazzardReview.day(), daily = dailyRoute();
    const keepDeck = view => view && (!daily&&view.order==='all'||view.day===today);
    let target = saved || urlDefault;
    if(['missed','mistakes'].includes(target.order))target=urlDefault;
    if(saved&&!keepDeck(target))target={scope:target.scope,order:target.order};
    requested = null;
    if (isRequested || saved&&!keepDeck(saved)) lastUndo = null;
    session = null;
    element('flashcardToday').hidden=true;
    showCount('Opening flashcards…');
    element('flashcardArticle').hidden = element('flashcardCompletion').hidden = element('dailyMemoryHook').hidden = true;
    const undoBar = element('flashcardUndo');
    if (undoBar) undoBar.hidden = true;
    element('flashcardError').hidden = true;
    try {
      const stored = !daily&&!target.ids&&!isRequested ? await savedDeck(target) : null;
      if(request!==currentRequest||!isShowing())return;
      const matching = stored&&(!target.cardId||stored.cardId===target.cardId);
      const next = matching&&keepDeck(stored)?stored:matching?{scope:target.scope,order:target.order}:target;
      const [{cards:bundled}, yieldOrder] = await Promise.all([
        index(),
        loadYieldOrder(),
        HazzardStorage.ready
      ]);
      if (request !== currentRequest || !isShowing()) return;
      const cards=[...personalCards(),...bundled];
      catalog = cards;
      lookup = new Map(cards.map(card => [card.id, card]));
      const yieldMap = new Map(yieldOrder.map((ch, i) => [String(ch), i]));
      const yieldRank = chapter => {
        const key = String(chapter || '') === 'laws' ? 'law' : String(chapter || '');
        if (yieldMap.has(key)) return yieldMap.get(key);
        if (key === 'law') return yieldMap.size;
        if (key === 'articles') return yieldMap.size + 1;
        return yieldMap.size + 2;
      };
      const cardOrder = new Map(cards.map((card, i) => [card.id, i]));
      // Chapters off the 2026 syllabus come last.
      const elective = chapter => Number(!!window.HazzardElectiveChapters?.has(String(chapter || '')));
      const grades=gradesFor(cards);
      const deck=cards.filter(card=>(next.scope==='all'||card.chapter===next.scope)&&
        (next.order!=='due'||(grades[card.id]&&dueDay(grades[card.id])<=today)||next.ids?.includes(card.id)));
      const inDeck = new Set(deck.map(card => card.id));
      const gradeRank = id => grades[id]?.grade === 'again' ? 0 : grades[id]?.grade === 'know' ? 2 : 1;
       let ids = next.ids ? next.ids.filter(id => inDeck.has(id)) : deck
         .sort((a, b) => elective(a.chapter) - elective(b.chapter) || gradeRank(a.id) - gradeRank(b.id) || yieldRank(a.chapter) - yieldRank(b.chapter) || (cardOrder.get(a.id) ?? 0) - (cardOrder.get(b.id) ?? 0)).map(card => card.id);
      if(next.order==='new'&&!next.ids){
        ids=ids.filter(id=>!grades[id]||id===next.cardId);
        if(next.cardId&&inDeck.has(next.cardId))ids=[next.cardId,...ids.filter(id=>id!==next.cardId)];
        ids=ids.slice(0,10);
      }
      if(next.order==='due'&&!dailyRoute())ids=ids.slice(0,DUE_LIMIT);
      if(daily){
        const remaining=await dailyCards(),plan=dailyState();
        if(request!==currentRequest||!isShowing())return;
        if(!plan.ids){plan.ids=remaining;saveDaily();}
        ids=next.ids?ids.filter(id=>plan.ids.includes(id)):remaining.filter(id=>lookup.has(id));
      }
      if((daily||next.order==='due')&&today!==HazzardReview.day())return show();
      let position = Math.min(next.position || 0, ids.length);
      if (next.cardId && ids[position] !== next.cardId) {
        const found = ids.indexOf(next.cardId);
        if (found >= 0) position = found;
      }
      session = {scope: next.scope, order: next.order, day:today, ids,
        position, revealed: !!next.revealed};
      saveSession();
      render(true,!!cardId&&!lookup.has(cardId));
      if (Number.isFinite(next.scrollTop)) requestAnimationFrame(() => {
        if (isShowing()) HazzardScreenResume.restoreSurface(pane,next);
      });
    } catch (error) {
      if (request !== currentRequest || !isShowing()) return;
      showCount('');
      showError(HazzardHealth.plain(error,HazzardHealth.trouble.deck));
    }
  }

  function restart(order, ids, scope=session?.scope || history.state?.hazzardFlashcards?.scope || 'all') {
    lastUndo = null;
    requested = {scope, order, ids, day:HazzardReview.day()};
    show();
  }

  async function grade(value) {
    const active = session, id = active?.ids[active.position];
    if (!id || saving || !session.revealed) return;
    saving = true;
    const gradeLabel = pane.querySelector('[data-flash-grade="' + value + '"]')?.textContent?.trim() || (value === 'know' ? 'Got it' : 'Again');
    const buttons = [...pane.querySelectorAll('[data-flash-grade]')];
    buttons.forEach(button => {button.disabled = true;});
    try {
      // The lock serializes two grading tabs. Read the latest complete record inside it.
      const write = () => {
        if (HazzardStorage.blockedKeys().includes(KEY)) throw Error(HazzardHealth.trouble.cardHistory);
        const saved = progress();
        if(isPersonal(id)&&!hasHighlight(id,saved.cards))throw Error(HazzardHealth.trouble.cardMissing);
        const prior = saved.cards[id] ? {...saved.cards[id]} : null;
        const at = Math.max(Date.now(), (saved.cards[id]?.at || 0) + 1);
        const old=saved.cards[id],step=HazzardReview.advance(old?.step??0,value==='know',!old);
        const dayStr=HazzardReview.day(at);
        const due=HazzardReview.plus(dayStr,value==='again'?1:HazzardReview.STEPS[step]);
        HazzardStorage.setItem(KEY,JSON.stringify(merge(saved,{cards:{[id]:{...prior,grade:value,at,step,due}}})));
        return {id, position: active.position, label: gradeLabel, prior, writtenAt: at};
      };
      const undoRecord = navigator.locks?.request ? await navigator.locks.request(KEY, write) : write();
      if (active !== session || !isShowing()) return;
      lastUndo = undoRecord;
      HazzardTransient.arm('#flashcardUndo', () => {
        if (lastUndo !== undoRecord) return;
        lastUndo = null;
        const bar = element('flashcardUndo');
        if (bar) bar.hidden = true;
      });
      active.position++;
      active.revealed = false;
      saveSession();
      render(true);
    } catch (error) {
      showError(HazzardHealth.plain(error, HazzardHealth.trouble.cardSave));
    } finally {
      saving = false;
      buttons.forEach(button => {button.disabled = !session?.revealed;});
    }
  }

  async function undoGrade() {
    const active = session, undo = lastUndo;
    if (!active || !undo || saving) return;
    saving = true;
    const undoBtn = element('flashcardUndoBtn');
    const buttons = [...pane.querySelectorAll('[data-flash-grade]')];
    if (undoBtn) undoBtn.disabled = true;
    buttons.forEach(button => {button.disabled = true;});
    try {
      const write = () => {
        if (HazzardStorage.blockedKeys().includes(KEY)) throw Error(HazzardHealth.trouble.cardHistory);
        const saved = progress();
        const current = saved.cards[undo.id];
        if (current && current.at !== undo.writtenAt) throw Error(HazzardHealth.trouble.cardChanged);
        const cards = {...saved.cards};
        if (undo.prior) cards[undo.id] = {...undo.prior};
        else delete cards[undo.id];
        const next = {version: 1, cards};
        if (!valid(next)) throw Error(HazzardHealth.trouble.cardUndo);
        HazzardStorage.setItem(KEY, JSON.stringify(next));
      };
      if (navigator.locks?.request) await navigator.locks.request(KEY, write);
      else write();
      if (active !== session || !isShowing()) return;
      lastUndo = null;
      active.position = Math.max(0, Math.min(undo.position, active.ids.length - 1));
      active.revealed = true;
      saveSession();
      render(true);
    } catch (error) {
      showError(HazzardHealth.plain(error,HazzardHealth.trouble.cardUndo));
    } finally {
      saving = false;
      if (undoBtn) undoBtn.disabled = false;
      buttons.forEach(button => {button.disabled = !session?.revealed;});
    }
  }

  function requestScope(scope){requested={scope,order:'due'};}
  function install(resize){
    onResize=resize;
    if(pane)return;
    pane = document.createElement('section');
    pane.hidden = true;
    pane.dataset.pane = 'flashcards';
    pane.dataset.title = 'Flashcards';
    pane.dataset.readerMetadata = 'flashcards';
    pane.id='flashcardView';pane.setAttribute('aria-label','Flashcards');
      pane.innerHTML = '<h1 class="flash-screen-title">Flashcards</h1>' +
      '<button type="button" id="flashcardToday" hidden></button><div id="flashcardOrder" class="choice-chips" role="group" aria-label="Card order"><button type="button" data-order="all">All cards</button><button type="button" data-order="due">Due</button></div>' +
      '<p id="flashcardCount" class="meta" role="status"></p>' +
      '<div id="flashcardUndo" class="flashcard-undo" role="status" aria-live="polite" hidden><span id="flashcardUndoText"></span><button type="button" id="flashcardUndoBtn">Undo</button></div>' +
      '<article id="flashcardArticle" hidden><h2 id="flashcardFront" dir="auto" tabindex="-1"></h2><div id="flashcardAnswer" hidden>' +
       '<div id="flashcardBack" dir="auto"></div><details class="flashcard-sources"><summary>Sources</summary><div><a id="flashcardSource" href="?home=1"></a><a id="flashcardContext" href="?home=1" hidden></a><span class="flashcard-inline-sources"></span></div></details></div><p class="meta flash-schedule-cue">Grading sets the next review date.</p><div class="flashcard-footer"><button type="button" id="flashcardReveal" aria-controls="flashcardAnswer" aria-expanded="false">Show answer</button><div class="flashcard-actions"><button type="button" data-flash-grade="again" disabled>Again</button>' +
       '<button type="button" class="primary" data-flash-grade="know" disabled>Got it</button></div></div></article>' +
      '<div id="flashcardCompletion" hidden></div>' +
       '<section id="dailyMemoryHook" hidden></section><p role="alert" id="flashcardError" hidden></p>';
    document.querySelector('main').append(pane);
    document.addEventListener('keydown',e=>{
      if(!isShowing()||document.querySelector('dialog[open]')||e.repeat||e.altKey||e.target.closest?.('input,select,textarea,[contenteditable]:not([contenteditable="false"])'))return;
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&HazzardControls.letterKey(e)==='z'&&lastUndo){e.preventDefault();e.stopPropagation();element('flashcardUndoBtn')?.click();return;}
      if(e.metaKey||e.ctrlKey)return;
      if(e.key===' '&&!e.target.closest?.('button,summary,a')){e.preventDefault();toggleAnswer();}
      if(session?.revealed&&['1','2'].includes(e.key)){e.preventDefault();pane.querySelector('[data-flash-grade="'+(e.key==='1'?'again':'know')+'"]').click();}
    },true);
    element('flashcardUndoBtn').addEventListener('click',()=>{if(!saving&&lastUndo)pendingGrade=undoGrade();});
    element('flashcardOrder').onclick=event=>{const choice=event.target.closest('[data-order]');if(choice&&choice.dataset.order!==session?.order)restart(choice.dataset.order);};
    element('flashcardReveal').addEventListener('click',toggleAnswer);
    for (const button of pane.querySelectorAll('[data-flash-grade]')) button.addEventListener('click', () => {
      if (!saving) pendingGrade = grade(button.dataset.flashGrade);
    });
    pane.querySelector('.flashcard-sources').addEventListener('click', event => {
      const link = event.target.closest('a[href]');
      if (!link || event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      saveSession();
      if(link.origin!==location.origin)return;
      event.preventDefault();HazzardRouter.go(link.href);
    });
    addEventListener('storage', event => {if ((event.key === KEY || event.key === null) && isShowing()) render();});
    addEventListener('pageshow', event => {if (event.persisted && isShowing()) render();});
    addEventListener('hazzard-review-day', () => {
      if (!isShowing()) return;
      if (dailyRoute() || (session?.order || new URLSearchParams(location.search).get('order') || 'due') === 'due') show();
      else render();
    });
    addEventListener('hazzard-flashcards-change', () => {if (isShowing()) render();});
    addEventListener('hazzard-plan-change', () => {if (isShowing()) render();});
  }

  return {KEY,dailyCards,hookDue:()=>!dailyState().done,requestScope,buttonFor,highlightId, hasHighlight,  askKeep, progress, recallBlocks, foldRecall, empty, valid, merge, install, show, getState, restoreState, card:readCard, flush: () => pendingGrade};
})();
