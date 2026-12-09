/* Bundled cards and personal highlights share one review record and scheduler. */
window.HazzardFlashcards = (() => {
  const KEY = 'hazzard-flashcards-v1';
  const empty = () => ({version: 1, cards: {}});
  const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const highlightId = (ch,kind,id) => ['hl',ch,kind,id].join(':');
  const isPersonal = id => /^hl:[\w-]+:(marks|ranges|answer):[\w-]+$/.test(id);
  function validCard(id,item){
    if(!isObject(item)||!Number.isSafeInteger(item.at)||item.at<0)return false;
    if(isPersonal(id)){
      if(item.removed===true)return true;
      const p=item.passage;
      return ['new','again','know'].includes(item.grade)&&isObject(p)&&
        ['front','back','chapter','readChapter','sourceLabel','anchor'].every(k=>typeof p[k]==='string')&&
        (!p.questionId||/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(p.questionId));
    }
    return /^ch\d+-[a-z0-9-]+$/.test(id)&&['know','again'].includes(item.grade);
  }
  const valid = v => isObject(v) && v.version === 1 && isObject(v.cards) &&
    Object.entries(v.cards).every(([id,item])=>validCard(id,item));

  function dueDay(record, today = HazzardReview.day()){
    if(record.grade==='new')return HazzardReview.day(record.at);
    const raw = record.due || HazzardReview.plus(HazzardReview.day(record.at), HazzardReview.STEPS[0]);
    return HazzardReview.effectiveDue ? HazzardReview.effectiveDue(raw, record.at, today) : raw;
  }
  let dueIndex;
  function index(){
    return dueIndex ||= fetch('data/flashcard-due-index.json').then(async r=>{
      if(!r.ok)throw Error('Flashcard index unavailable');
      const data=await r.json();
      return {chapters:new Set(data.chapters),cards:data.ids.map(id=>({id,recallKeys:data.legacy[id]}))};
    }).catch(e=>{dueIndex=null;throw e;});
  }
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
  async function dailyCards(){
    const plan=dailyState(),{cards}=await index(),records=gradesFor(cards),now=HazzardReview.day();
    const due=[...cards,...personalCards(records)].filter(card=>records[card.id]&&!records[card.id].removed&&dueDay(records[card.id])<=now);
    const ids=new Set(due.map(card=>card.id));
    const gradedToday=Object.values(records).filter(r=>!r.removed&&r.grade!=='new'&&r.at>0&&HazzardReview.day(r.at)===now).length;
    const selection=plan.ids||due.slice().sort((a,b)=>dueDay(records[a.id]).localeCompare(dueDay(records[b.id]))).slice(0,Math.max(0,10-gradedToday)).map(c=>c.id);
    return selection.filter(id=>ids.has(id));
  }
  async function dailyHook(){
    const plan=dailyState();
    await HazzardLoadScript('js/memory-aids.js');
    const [library,items]=await Promise.all([HazzardMemoryAids.load(),HazzardStudyHome.catalog()]);
    const aids=library.chapters,chapters=Object.keys(aids).filter(ch=>aids[ch]?.length);
    let key=plan.hook;
    if(!key||!aids[key]?.length){
      const byId=new Map(items.map(q=>[HazzardMCQ.currentId(q.id),q]));
      const log=HazzardMCQ.rawValue(HazzardMCQ.LOG_KEY,HazzardMCQ.validLog,HazzardMCQ.emptyLog),rates=new Map();
      for(const [id,entries] of Object.entries(log.items)){
        const q=byId.get(HazzardMCQ.currentId(id)),ch=String(q?.chapter||'').replace(/s$/,'')+'s';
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
    if(!host.isConnected||host.hidden||!dailyRoute())return;
    if(hook)host.append(HazzardMemoryAids.render(hook.chapter,[hook.aid],false));
    const finish=document.createElement('button');finish.type='button';finish.className='primary';finish.textContent='Finish today';
    finish.onclick=()=>{plan.done=true;saveDaily();element('flashcardDone').textContent='Today complete';element('todayBackPractice').hidden=false;host.replaceChildren();host.hidden=true;};
    host.append(finish);
  }
  function merge(local, incoming) {
    const cards = {...local?.cards};
    for (const [id, next] of Object.entries(incoming?.cards || {})) {
      const before = cards[id];
      // At the same instant, both devices keep the card marked for another look.
      if (!before || next.at > before.at || (next.at === before.at && (next.removed || (!before.removed && next.grade === 'again')))) cards[id] = next;
    }
    return {version: 1, cards};
  }

  function progress() {
    return HazzardStorage.readProtected(KEY, empty);
  }

  function personalCards(records=progress().cards){
    return Object.entries(records).filter(([id,r])=>isPersonal(id)&&!r.removed)
      .map(([id,r])=>({...r.passage,id,questionIds:r.passage.questionId?[r.passage.questionId]:[]}));
  }
  function hasHighlight(id,records=progress().cards){return Boolean(records[id]?.passage&&!records[id].removed);}
  function writable(){
    const saved=progress();
    if(HazzardStorage.blockedKeys().includes(KEY))throw Error('Restore your flashcards before editing them.');
    return saved;
  }
  const withCardLock=write=>navigator.locks?.request?navigator.locks.request(KEY,write):Promise.resolve().then(write);
  function addHighlight(id,passage){return withCardLock(()=>{
    const saved=writable();
    if(hasHighlight(id,saved.cards))return;
    saved.cards[id]={passage,grade:'new',at:Math.max(Date.now(),(saved.cards[id]?.at||0)+1)};
    HazzardStorage.setItem(KEY,JSON.stringify(saved));
    dispatchEvent(new Event('hazzard-flashcards-change'));
  });}
  function removeHighlights(ids){return withCardLock(()=>{
    const saved=writable();
    for(const id of ids)if(hasHighlight(id,saved.cards)){
      saved.cards[id]={removed:true,at:Math.max(Date.now(),saved.cards[id].at+1)};
    }
    HazzardStorage.setItem(KEY,JSON.stringify(saved));
    dispatchEvent(new Event('hazzard-flashcards-change'));
  });}

  function askKeep(ids){
    if(!ids.length)return;
    const records=progress().cards,linked=ids.filter(id=>hasHighlight(id,records));
    if(!linked.length)return;
    const dialog=document.getElementById('keepFlashcards');
    const pending=new Set([...(dialog.pending||[]),...linked]);
    dialog.pending=pending;
    dialog.querySelector('p').textContent=pending.size===1?'Keep the flashcard from this highlight?':'Keep the '+pending.size+' flashcards from these highlights?';
    dialog.onclose=()=>{
      dialog.pending=null;
      if(dialog.returnValue==='remove')removeHighlights([...pending]).catch(error=>window.alert(HazzardHealth.plain(error,'The flashcards could not be removed. Try again.')));
    };
    if(!dialog.open){dialog.returnValue='keep';dialog.showModal();}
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
  let dataset, bank, pane, session, requested, catalog, lookup, onResize, manifestPromise, lastUndo = null;
  let currentRequest = 0, saving = false, pendingGrade = Promise.resolve();
  let chapterTitles = new Map();
  function chapterName(chapter) {
    if (chapter === 'all') return 'All chapters';
    if (chapter === 'law' || chapter === 'laws') return 'Israeli law';
    if (chapter === 'articles') return 'Required articles';
    const title = chapterTitles.get(String(chapter));
    return title ? 'Ch ' + chapter + ' · ' + title : 'Chapter ' + chapter;
  }
  function loadYieldOrder() {
    return manifestPromise ||= (window.HazzardEarlyFetch?.get('manifest.json') || fetch('manifest.json'))
      .then(async response => {
        if (!response.ok) throw Error('Manifest unavailable');
        const data = await response.json();
        chapterTitles = new Map(data.chapters.map(entry => [String(entry.number), entry.title]));
        return Array.isArray(data.examShareOrder) && data.examShareOrder.length ? data.examShareOrder.map(String) : Array.isArray(data.examYieldOrder) ? data.examYieldOrder.map(String) : [];
      })
      .catch(() => { manifestPromise = null; return []; });
  }
  function loadCards() {
    return dataset ||= fetch('data/flashcards.json').then(async response => {
      if (!response.ok) throw Error('Flashcards could not load. Reconnect or update the offline copy.');
      return response.json();
    }).catch(error => {dataset = null; throw error;});
  }

  function loadBank() {
    return bank ||= Promise.all([HazzardQuestionData.catalog(), HazzardMCQ.loadAliases()])
      .then(([rows]) => new Map(rows.filter(q =>
        !q.retired && !HazzardMCQ.retired(q.id) && !HazzardMCQ.excluded(q.id)
      ).map(q => [q.id, q])))
      .catch(error => {bank = null; throw error;});
  }

  function missedRanks(cards, questions) {
    const missed = new Set(), topics = new Set(), chaptersWithMisses = new Set();
    const answers = HazzardMCQ.readStore().answers;
    for (const [id, stored] of Object.entries(answers)) {
      const q = questions.get(id);
      if (!q) continue;
      const answer = HazzardChanged.priorAnswer(q, stored);
      if (!answer?.checked || q.accepted.includes(answer.selected)) continue;
      missed.add(id);
      HazzardMCQ.membership(q).forEach(topic => {if (Number.isInteger(topic)) topics.add(topic);});
      if (q.chapter != null) chaptersWithMisses.add(String(q.chapter));
    }
    const ranks = new Map();
    for (const card of cards) {
      const linked = card.questionIds.map(id => questions.get(id)).filter(Boolean);
      const rank = linked.some(q => missed.has(q.id)) ? 0 :
        linked.some(q => HazzardMCQ.membership(q).some(topic => topics.has(topic))) ? 1 :
        chaptersWithMisses.has(card.chapter) ? 2 : 3;
      ranks.set(card.id, rank);
    }
    return ranks;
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
      request.onblocked=()=>reject(Error('The flashcard deck is open in another window.'));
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
    const snapshot = {...session, cardId, scrollTop: pane?.scrollTop || 0};
    if(!dailyRoute())rememberDeck(snapshot);
    const url = new URL(location.href);
    if (url.searchParams.get('tab') === 'flashcards') {
      if (session.scope && session.scope !== 'all') url.searchParams.set('scope', session.scope);
      else url.searchParams.delete('scope');
      url.searchParams.set('order', session.order);
      if (cardId) url.searchParams.set('card', cardId);
      else url.searchParams.delete('card');
      history.replaceState({...history.state, hazzardFlashcards: snapshot}, '', url);
    } else {
      history.replaceState({...history.state, hazzardFlashcards: snapshot}, '');
    }
  }
  function getState() {
    const cur = session || history.state?.hazzardFlashcards;
    if (!cur) return null;
    const cardId = cur.cardId || cur.ids?.[cur.position] || null;
    return {
      scope: cur.scope || 'all',
      order: cur.order || 'all',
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
  function render(focus = false) {
    if (!session || !catalog) return;
    const card = lookup.get(session.ids[session.position]), records = gradesFor(catalog);
    const question = element('flashcardFront');
    const article = element('flashcardArticle'), completion = element('flashcardCompletion');
     const daily=dailyRoute(),hookHost=element('dailyMemoryHook');
     pane.querySelector('.flash-screen-title').textContent=daily?'Today':'Flashcards';
     pane.setAttribute('aria-label',daily?'Today':'Flashcards');
     element('todayBackPractice').hidden=!daily||!!card||!dailyState().done;
    element('flashcardOrder').parentElement.hidden=daily;hookHost.hidden=!daily||!!card;
    if(daily&&!card)showDailyHook(hookHost).catch(error=>showError(error.message||'Memory hook unavailable.'));
    article.hidden = !card;
    completion.hidden = !!card;
    for(const button of element('flashcardOrder').children)button.setAttribute('aria-pressed',String(button.dataset.order===session.order));
     pane.querySelector('.flash-mode>summary').textContent='Mode · '+({all:'All cards',due:'Due cards',missed:'Missed first',mistakes:'Missed only',new:'Learning new'}[session.order]);
     const missedLine=element('missedFlashcards');
     missedLine.hidden=daily||!['missed','mistakes'].includes(session.order);
     if(!missedLine.hidden){
       const count=session.ids.filter(id=>session.missed?.[id]<3).length;
       missedLine.textContent=count?(session.order==='mistakes'?count+' cards linked to misses':count+' cards linked to misses · rest of deck starts at '+(count+1)):'No cards linked to misses.';
       if(count===session.ids.length&&count)missedLine.textContent=count+' cards linked to misses';
     }
    element('flashcardError').hidden = true;
    const modeLabel = session.order === 'new' ? 'Learning new · ' : '';
    if (card) {
      article.dataset.cardId = card.id;
      const previous=records[card.id];
      const knownStep=HazzardReview.advance(previous?.step??0,true,!previous);
      const todayStr=HazzardReview.day();
      const rawKnowDue=HazzardReview.plus(todayStr,HazzardReview.STEPS[knownStep]);
      const cappedKnowDue=window.HazzardPlan?HazzardPlan.capDue(rawKnowDue,todayStr):rawKnowDue;
      const knowDays=window.HazzardPlan?Math.max(0,HazzardPlan.daysBetween(todayStr,cappedKnowDue)):HazzardReview.STEPS[knownStep];
      pane.querySelector('[data-flash-grade="know"]').textContent='Got it · '+(knowDays===0?'done today':knowDays===1?'tomorrow':knowDays+' days');
      pane.querySelector('[data-flash-grade="again"]').textContent='Again · '+(knowDays===0?'done today':'tomorrow');
      const rank = session.missed?.[card.id];
       const priority = (session.order==='missed'||session.order==='mistakes') && rank != null ? [' · Missed question', ' · Missed topic', ' · Missed chapter'][rank] || ' · Rest of deck' : '';
      const elective = window.HazzardElectiveChapters?.has(String(card.chapter)) ? ' · Elective (outside P005)' : '';
       element('flashcardCount').textContent = modeLabel + chapterName(card.chapter) + elective + ' · ' + (session.position + 1) + '\u00a0of\u00a0' + session.ids.length + priority;
      question.textContent = card.front;
      const [printed,...practice]=isPersonal(card.id)?[card.back]:card.back.split(/(?:^|\s+)(?:>\s*)?Current practice(?:\s*\(not the book\))?:\s*/i);
      const back=element('flashcardBack');back.replaceChildren();
      appendAnswerText(back, printed, card.answerSource);
      for (const text of practice) {
        const note = document.createElement('details'), label = document.createElement('summary');
        label.textContent = 'Current practice';
        note.className = 'study-current-practice';
        note.open = false;
        note.append(label);
        appendAnswerText(note, text, card.answerSource);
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
      const sourceURL = new URL(location.href);
      sourceURL.search = new URLSearchParams({chapter: sourceChapter, cardSource: card.id});sourceURL.hash='';
      if(card.questionId)sourceURL.search = new URLSearchParams({chapter:'bank',q:card.questionId,answerHighlight:card.anchor});
      else{
        sourceURL.hash=card.anchor;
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
      const emptyDue = !daily && !session.ids.length && session.order === 'due';
      const learn = element('flashcardLearnNew');
      const unseen = emptyDue ? catalog.filter(item => (session.scope === 'all' || item.chapter === session.scope) && !records[item.id]).slice(0, 10) : [];
      learn.hidden = !unseen.length;
      learn.textContent = 'Learn ' + unseen.length + (unseen.length === 1 ? ' new card' : ' new cards');
      learn.onclick = () => restart('new', unseen.map(item => item.id));
      const browse=element('flashcardBrowseAll');
      const chapterCount=catalog.filter(item=>item.chapter===session.scope).length;
      browse.hidden=!emptyDue||(session.scope!=='all'&&!chapterCount);
      browse.textContent=session.scope==='all'?'All cards':'Study this chapter’s cards anyway ('+chapterCount+')';
      const again = session.ids.filter(id => records[id]?.grade === 'again').length;
      const know = session.ids.filter(id => records[id]?.grade === 'know').length;
      element('flashcardCount').textContent = modeLabel + chapterName(session.scope);
      element('flashcardTotals').hidden=!session.ids.length;
      element('flashcardTotals').textContent = know + ' known · ' + again + ' to practice again';
      element('flashcardReviewAgain').hidden = again === 0;
      element('flashcardDone').textContent=session.ids.length?'Deck complete':session.order==='due'?'No flashcards due today':'No flashcards in this selection';
      element('flashcardRestart').hidden=!session.ids.length;
      if(daily){
        element('flashcardDone').textContent=dailyState().done?'Today complete':'Memory hook';
        element('flashcardTotals').hidden=true;
        element('flashcardReviewAgain').hidden=true;
      }
      element('flashcardRestart').hidden=daily||!session.ids.length;
      if (focus) element('flashcardDone').focus();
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
       order: ['all','due','missed','mistakes','new'].includes(order)?order:legacyCardLink?'all':'due',
      cardId
    };
    const target = requested || history.state?.hazzardFlashcards || urlDefault;
    requested = null;
    if (isRequested) lastUndo = null;
    session = null;
    element('flashcardCount').textContent = 'Opening flashcards…';
    element('flashcardArticle').hidden = element('flashcardCompletion').hidden = true;
    const undoBar = element('flashcardUndo');
    if (undoBar) undoBar.hidden = true;
    element('flashcardError').hidden = true;
    try {
      const stored = !dailyRoute()&&!target.ids ? await savedDeck(target) : null;
      if(request!==currentRequest||!isShowing())return;
      const next = stored&&(!target.cardId||stored.cardId===target.cardId)?stored:target;
      const [bundled, questions, yieldOrder] = await Promise.all([
        loadCards(),
         ['missed','mistakes'].includes(next.order) ? loadBank() : null,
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
      // Chapters off the 2026 syllabus come last, as in Weakest chapters.
      const elective = chapter => Number(!!window.HazzardElectiveChapters?.has(String(chapter || '')));
      const grades=gradesFor(cards),today=HazzardReview.day();
      const deck=cards.filter(card=>(next.scope==='all'||card.chapter===next.scope)&&(next.order!=='due'||(grades[card.id]&&dueDay(grades[card.id])<=today)||next.ids?.includes(card.id)));
      const inDeck = new Set(deck.map(card => card.id));
      const ranks = questions ? missedRanks(deck, questions) : new Map();
      const gradeRank = id => grades[id]?.grade === 'again' ? 0 : grades[id]?.grade === 'know' ? 2 : 1;
       let ids = next.ids ? next.ids.filter(id => inDeck.has(id)) : deck
         .sort((a, b) => (ranks.get(a.id) || 0) - (ranks.get(b.id) || 0) || elective(a.chapter) - elective(b.chapter) || gradeRank(a.id) - gradeRank(b.id) || yieldRank(a.chapter) - yieldRank(b.chapter) || (cardOrder.get(a.id) ?? 0) - (cardOrder.get(b.id) ?? 0)).map(card => card.id);
       if(next.order==='mistakes'&&!next.ids)ids=ids.filter(id=>ranks.get(id)<3);
      if(next.order==='new'&&!next.ids){
        ids=ids.filter(id=>!grades[id]||id===next.cardId);
        if(next.cardId&&inDeck.has(next.cardId))ids=[next.cardId,...ids.filter(id=>id!==next.cardId)];
        ids=ids.slice(0,10);
      }
      if(next.order==='due'&&!dailyRoute())ids=ids.slice(0,10);
      if(dailyRoute()){
        const plan=dailyState(),remaining=await dailyCards();
        if(request!==currentRequest||!isShowing())return;
        if(!plan.ids){plan.ids=remaining;saveDaily();}
        ids=next.ids?ids.filter(id=>plan.ids.includes(id)):remaining.filter(id=>lookup.has(id));
      }
      let position = Math.min(next.position || 0, ids.length);
      if (next.cardId && ids[position] !== next.cardId) {
        const found = ids.indexOf(next.cardId);
        if (found >= 0) position = found;
      }
      session = {scope: next.scope, order: next.order, ids, missed: Object.fromEntries(ranks),
        position, revealed: !!next.revealed};
      saveSession();
      render(true);
      if (Number.isFinite(next.scrollTop)) requestAnimationFrame(() => { if (pane && isShowing()) pane.scrollTop = next.scrollTop; });
    } catch (error) {
      if (request !== currentRequest || !isShowing()) return;
      element('flashcardCount').textContent = '';
      showError(error.message || 'Flashcards could not load. Reopen the deck to retry.');
    }
  }

  function restart(order, ids) {
    lastUndo = null;
    requested = {scope: session?.scope || history.state?.hazzardFlashcards?.scope || 'all', order, ids};
    show();
  }

  async function grade(value) {
    const active = session, id = active?.ids[active.position];
    if (!id || saving || !session.revealed) return;
    saving = true;
    const gradeLabel = pane.querySelector('[data-flash-grade="' + value + '"]')?.textContent?.trim() || (value === 'know' ? 'Know' : 'Again');
    const buttons = [...pane.querySelectorAll('[data-flash-grade]')];
    buttons.forEach(button => {button.disabled = true;});
    try {
      // The lock serializes two grading tabs. Read the latest complete record inside it.
      const write = () => {
        if (HazzardStorage.blockedKeys().includes(KEY)) throw Error('Flashcard progress is unreadable. Restore it in the notebook before grading.');
        const saved = progress();
        if(isPersonal(id)&&!hasHighlight(id,saved.cards))throw Error('This flashcard was removed.');
        const prior = saved.cards[id] ? {...saved.cards[id]} : null;
        const at = Math.max(Date.now(), (saved.cards[id]?.at || 0) + 1);
        const old=saved.cards[id],step=HazzardReview.advance(old?.step??0,value==='know',!old);
        const dayStr=HazzardReview.day(at);
        const rawDue=HazzardReview.plus(dayStr,value==='again'?1:HazzardReview.STEPS[step]);
        const due=window.HazzardPlan?HazzardPlan.capDue(rawDue,dayStr):rawDue;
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
      showError(HazzardHealth.isQuota(error) ? 'The grade could not be saved. Free some storage and try again.' : HazzardHealth.plain(error, 'The grade could not be saved. Try again.'));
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
        if (HazzardStorage.blockedKeys().includes(KEY)) throw Error('Flashcard progress is unreadable. Restore it in the notebook before undoing.');
        const saved = progress();
        const current = saved.cards[undo.id];
        if (current && current.at !== undo.writtenAt) throw Error('This card was updated in another tab.');
        const cards = {...saved.cards};
        if (undo.prior) cards[undo.id] = {...undo.prior};
        else delete cards[undo.id];
        const next = {version: 1, cards};
        if (!valid(next)) throw Error('The grade could not be undone.');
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
      showError(error.message || 'The grade could not be undone.');
    } finally {
      saving = false;
      if (undoBtn) undoBtn.disabled = false;
      buttons.forEach(button => {button.disabled = !session?.revealed;});
    }
  }

  function recallBlocks(root,chapter){
    const blocks=[];
    for(const answer of root.querySelectorAll('details')){
      const summary=answer.querySelector(':scope > summary');if(!summary)continue;
      const previous=answer.previousElementSibling;
      const label=previous?.textContent.trim().match(/^(\d+)[.)]\s+/);
      if(!answer.dataset.checkKey&&!(previous?.tagName==='P'&&label&&/^(answer|show answer|תשובה)$/iu.test(summary.textContent.trim())))continue;
      let heading=previous?.previousElementSibling;
      while(heading&&!/^H[1-6]$/.test(heading.tagName))heading=heading.previousElementSibling;
      const key=answer.dataset.checkKey||answer.dataset.recallKey||chapter+':'+(heading?.textContent.trim()==='Recall'?'recall-':'')+label[1];
      const prompt=answer.dataset.checkKey?summary:previous;
      blocks.push({answer,prompt,key,summary});
    }
    return blocks;
  }
  function foldRecall(copy,chapter,saved){
    if(!/^(?:\d+s|laws)$/.test(chapter))return;
    const normalize=s=>String(s||'').replace(/\s+/g,' ').trim();
    const quotes=[...Object.values(saved?.marks||{}),...Object.values(saved?.ranges||{})].map(m=>normalize(m.text)).filter(Boolean);
    for(const block of recallBlocks(copy,chapter)){
      const {answer,prompt,summary}=block;
      const retained=quotes.some(q=>normalize(prompt.textContent).includes(q)||normalize(answer.textContent).includes(q));
      if(retained){
        // A saved quotation from an earlier self-check stays under its original heading.
        const excerpt=document.createElement('div');excerpt.className='study-saved-recall';
        if(prompt!==summary)excerpt.append(prompt.cloneNode(true));
        for(const node of answer.childNodes)if(node!==summary)excerpt.append(node.cloneNode(true));
        if(prompt===summary&&quotes.some(q=>normalize(prompt.textContent).includes(q))){
          const title=document.createElement('p');title.textContent=prompt.textContent;excerpt.prepend(title);
        }
        answer.before(excerpt);
      }
      if(prompt!==summary)prompt.remove();answer.remove();
    }
    for(const h of copy.querySelectorAll('h2,h3,h4')){
      if(!/^(?:recall(?:\s+drill)?|self[- ]test|quick recall|תרגול(?:\s*[—–-]\s*\d+\s*שאלות)?)$/iu.test(h.textContent.trim()))continue;
      const next=h.nextElementSibling;if(!next||/^H[1-4]$/.test(next.tagName))h.remove();
    }
  }

  let openView;
  function buttonFor(scope){
    const button=document.createElement('button');button.type='button';button.textContent='Flashcards';
    button.setAttribute('aria-controls','flashcardView');button.onclick=()=>{requested={scope,order:'due'};openView(button);};
    return button;
  }
  function install(copy,chapter,open,resize,expand){
    openView=open;onResize=resize;
    if(/^(?:\d+|law)s$/.test(chapter)&&!copy.querySelector('.study-flashcards')){
      const entry=buttonFor(chapter.slice(0,-1));entry.className='study-flashcards';
      entry.dataset.readerMetadata='flashcards';entry.textContent=chapter==='laws'?'Practice law flashcards':'Practice chapter flashcards';
      const slot=copy.querySelector('[data-study-flashcards]');
      const studyTest=copy.querySelector(':scope > details.study-test');
      if(slot){const group=slot.closest('details');if(group){group.before(entry);slot.remove();}else if(studyTest&&!(slot.compareDocumentPosition(studyTest)&Node.DOCUMENT_POSITION_FOLLOWING)){studyTest.before(entry);slot.remove();}else slot.replaceWith(entry);}
      else if(chapter==='laws'){const end=studyTest||copy.querySelector('.chapter-nav');if(end)end.before(entry);else copy.append(entry);}
      else copy.querySelector('h1')?.after(entry);
      const baseCh=chapter.slice(0,-1);
      if(window.HazzardDeckChapters){
        entry.hidden=!window.HazzardDeckChapters.has(baseCh)&&!personalCards().some(c=>c.chapter===baseCh);
      }else{
        index().then(data=>{entry.hidden=!data.chapters.has(baseCh)&&!personalCards().some(c=>c.chapter===baseCh);}).catch(()=>{entry.hidden=false;});
      }
    }
    if(pane)return;
    pane = document.createElement('section');
    pane.hidden = true;
    pane.dataset.pane = 'flashcards';
    pane.dataset.title = 'Flashcards';
    pane.dataset.readerMetadata = 'flashcards';
    pane.id='flashcardView';pane.setAttribute('aria-label','Flashcards');
     pane.innerHTML = '<h1 class="flash-screen-title">Flashcards</h1><details class="flash-mode"><summary>Mode</summary><div id="flashcardOrder" class="choice-chips" role="group" aria-label="Card order"><button type="button" data-order="all">All cards</button><button type="button" data-order="due">Due</button><button type="button" data-order="missed">Missed first</button><button type="button" data-order="mistakes">Missed only</button></div></details><p id="missedFlashcards" class="meta" hidden></p>' +
      '<p id="flashcardCount" class="meta" role="status"></p>' +
      '<div id="flashcardUndo" class="flashcard-undo" role="status" aria-live="polite" hidden><span id="flashcardUndoText"></span><button type="button" id="flashcardUndoBtn">Undo</button></div>' +
      '<article id="flashcardArticle" hidden><h2 id="flashcardFront" dir="auto" tabindex="-1"></h2><button type="button" id="flashcardReveal" aria-controls="flashcardAnswer" aria-expanded="false">Show answer</button><div id="flashcardAnswer" hidden>' +
       '<div id="flashcardBack" dir="auto"></div><details class="flashcard-sources"><summary>Sources</summary><div><a id="flashcardSource" href="?home=1"></a><a id="flashcardContext" href="?home=1" hidden></a><span class="flashcard-inline-sources"></span></div></details></div><div class="flashcard-actions"><button type="button" data-flash-grade="again" disabled>Again</button>' +
       '<button type="button" class="primary" data-flash-grade="know" disabled>Know</button></div><p class="meta flash-schedule-cue">Grading sets the next review date.</p></article>' +
      '<div id="flashcardCompletion" hidden><h2 id="flashcardDone" tabindex="-1">Deck complete</h2><p id="flashcardTotals"></p>' +
      '<div class="flashcard-actions"><button type="button" class="primary" id="flashcardLearnNew" hidden></button><button type="button" id="flashcardBrowseAll" hidden>Browse all</button><button type="button" id="flashcardReviewAgain">Repeat cards marked Again</button><button type="button" id="flashcardRestart">Repeat this deck</button></div></div>' +
       '<section id="dailyMemoryHook" hidden></section><a id="todayBackPractice" href="?practice=1" hidden>Back to Practice</a><p role="alert" id="flashcardError" hidden></p>';
    document.querySelector('main').append(pane);
    document.addEventListener('keydown',e=>{
      if(!isShowing()||document.querySelector('dialog[open]')||e.repeat||e.altKey||e.target.closest?.('input,select,textarea,[contenteditable]:not([contenteditable="false"])'))return;
      if((e.ctrlKey||e.metaKey)&&!e.shiftKey&&e.key.toLowerCase()==='z'&&lastUndo){e.preventDefault();e.stopPropagation();element('flashcardUndoBtn')?.click();return;}
      if(e.metaKey||e.ctrlKey)return;
      if(e.key===' '&&!e.target.closest?.('button,summary,a')){e.preventDefault();toggleAnswer();}
      if(session?.revealed&&['1','2'].includes(e.key)){e.preventDefault();pane.querySelector('[data-flash-grade="'+(e.key==='1'?'again':'know')+'"]').click();}
    },true);
    element('flashcardUndoBtn').addEventListener('click',()=>{if(!saving&&lastUndo)pendingGrade=undoGrade();});
    element('flashcardBrowseAll').onclick = () => restart('all');
    element('flashcardOrder').onclick=event=>{const choice=event.target.closest('[data-order]');if(choice){choice.closest('details').open=false;if(choice.dataset.order!==session?.order)restart(choice.dataset.order);}};
    element('flashcardRestart').addEventListener('click', () => restart(session.order,session.ids));
    element('flashcardReviewAgain').addEventListener('click', () => {
      const grades = gradesFor(catalog);
      restart(session.order, session.ids.filter(id => grades[id]?.grade === 'again'));
    });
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
    addEventListener('hazzard-flashcards-change', () => {if (isShowing()) render();});
    addEventListener('hazzard-plan-change', () => {if (isShowing()) render();});
  }

  return {KEY,dailyCards,hookDue:()=>!dailyState().done,buttonFor,highlightId, hasHighlight, addHighlight, askKeep, progress, recallBlocks, foldRecall, empty, valid, merge, install, show, getState, restoreState, card: id => isPersonal(id)?Promise.resolve(progress().cards[id]?.passage):loadCards().then(cards => cards.find(c => c.id === id)), flush: () => pendingGrade};
})();
