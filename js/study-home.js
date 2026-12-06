window.HazzardHomeSummary ||= 'data/home-question-summary.json';
/* Home measures the same official questions and first-try results as Statistics. */
window.HazzardStudyHome = (() => {
  const element = id => document.getElementById(id);
  let generation = 0, dayTimer;

  function meter(id, count, total) {
    const bar = element(id);
    const known = Number.isInteger(count) && total > 0;
    bar.hidden = !known;
    element(id + 'Count').textContent = known ? count + ' / ' + total : 'Unavailable';
    if (known) {
      bar.max = total;
      bar.value = count;
      bar.setAttribute('aria-valuetext', count + ' of ' + total);
    }
  }

  function notebook(key, fallback) {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    const value = JSON.parse(raw);
    HazzardStorage.validate(key, value);
    return value;
  }

  function completedChapters(keys) {
    let finished;
    try {
      const progress = notebook(keys.reading, null);
      const done = new Set(Object.entries(progress?.chapters || {}).filter(([, p]) => p.read).map(([id]) => id));
      finished = done;
    } catch { /* An unreadable notebook is different from an empty one. */ }
    return finished;
  }

  function readingCoverage(chapters, keys) {
    const finished = completedChapters(keys);
    for (const [id, kind, pattern] of [
      ['homeRead', 'chapter', /^(?:\d+|law|articles)$/], ['homeStudied', 'study', /^(?:\d+s|laws)$/]
    ]) {
      const entries = chapters.filter(c => c.kind === kind && pattern.test(c.number));
      meter(id, finished && entries.filter(c => finished.has(String(c.number))).length, entries.length);
    }
  }

  function watchDay(today, chapters, keys) {
    clearTimeout(dayTimer);
    // Jerusalem changes day on a UTC hour boundary, including across DST.
    dayTimer = setTimeout(() => {
      if (element('desk').hidden || document.hidden) return;
      if (HazzardReview.day() !== today) refresh(chapters, keys);
      else watchDay(today, chapters, keys);
    }, 3600000 - Date.now() % 3600000 + 100);
  }

  let homeSummary;
  function summary(){
    return homeSummary ||= (window.HazzardEarlyFetch?.get(window.HazzardHomeSummary)||fetch(window.HazzardHomeSummary)).then(async response=>{
      if(!response.ok)throw Error('Home data unavailable');
      const data=await response.json();
      const catalog=data.questions.map(([id,past,accepted,flags])=>({id,kind:past?'past':'practice',accepted,retired:!!(flags&1),content_changed:!!(flags&2)}));
      if(data.statsRows)for(const [i,[topic,topics,t,chapter,sourceIndex,c,law,source,mockEligible,sourceChecked]] of data.statsRows.entries()){
        const item=catalog[i];
        Object.assign(item,{topic,t,chapter,sourceIndex,c,law});
        if(topics)item.topics=topics;
        if(source)item.source=source;
        if(mockEligible!=null)item.mockEligible=mockEligible;
        if(sourceChecked)item.sourceChecked=sourceChecked;
      }
      for(const [i,t,examNumber] of data.officialSlots||[])Object.assign(catalog[i],{t,examNumber});
      const ids=indexes=>indexes.map(i=>catalog[i].id);
      const currentChapters=Object.fromEntries(Object.entries(data.chapters).map(([key,indexes])=>[key,ids(indexes)]));
      const questions=Object.fromEntries(Object.entries(data.sittings).map(([i,sitting])=>[catalog[i].id,{sitting,number:catalog[i].examNumber}]));
      const changes=data.changes.map(([id,date])=>({id:typeof id==='number'?catalog[id].id:id,changedAt:data.changeDates[date]}));
      const studyPassages={};
      for(const [ch,row] of Object.entries(data.studyPassages||{})){
        studyPassages[ch]={q:new Set(ids(row.q||[])),p:new Set(row.p||[]),o:new Set(row.o||[])};
      }
      const review={catalog,toc:{chapters:data.toc},topics:data.topics,collections:{israeliLawEthics:{ids:ids(data.law)},suppliedArticles:{enabled:data.articleFilterEnabled,ids:ids(data.articles||[])},topicFallbacks:data.topicFallbacks||{}},
        evidence:{questions:{},study:Object.fromEntries((data.studyIds||[]).map(ch=>[ch,true])),studyPassages}};
      return {catalog,review,changes:[...changes,...HazzardChanged.legacy()],evidence:{currentChapters,study:{},questions},law:ids(data.law),articles:ids(data.articles||[])};
    }).catch(error=>{window.HazzardEarlyFetch?.delete(window.HazzardHomeSummary);homeSummary=null;throw error;});
  }
  function catalog(){return window.HazzardHomeSummary?summary().then(x=>x.catalog):HazzardQuestionData.catalog();}
  async function libraryStats(){
    if(window.HazzardHomeSummary){
      const home=await summary();
      return {stats:{all:home.catalog,changes:home.changes},evidence:home.evidence,law:home.law,articles:home.articles};
    }
    const [stats,evidence,meta]=await Promise.all([HazzardStats.files(),HazzardEvidence.load(),HazzardMCQ.preload()]);
    return {stats,evidence,law:meta[3].israeliLawEthics.ids,articles:meta[3].suppliedArticles?.ids||[]};
  }
  async function refresh(chapters, keys) {
    const ticket = ++generation;
    readingCoverage(chapters, keys);
    HazzardFlashcards.refreshDue();
    const [catalog, changes, aliases] = await Promise.allSettled([
      window.HazzardStudyHome.catalog(), window.HazzardHomeSummary?summary().then(x=>x.changes):HazzardChanged.load(),
      HazzardMCQ.loadAliases()
    ]);
    if (ticket !== generation || element('desk').hidden) return;
    const stores = HazzardStats.snapshot(), now = Date.now(), today = HazzardReview.day(now);
    const hasCatalog = catalog.status === 'fulfilled' && aliases.status === 'fulfilled';
    let official,due,status=null,officialLeft=null, cap=30, answered = null, total = 0;
    if (hasCatalog && stores.review.ok && stores.bad.ok && stores.settings.ok) {
      try {
        cap = HazzardReview.dailySize();
        status = HazzardReview.batchStatus(catalog.value, false, now);
        due = status.totalDue;
        official = HazzardReview.officialDue(catalog.value, now).length;
        officialLeft = HazzardReview.remainingToday(catalog.value, true, now);
      } catch { /* Legacy answers may be unreadable. */ }
    }
    const shortcut=element('officialDue');
    shortcut.hidden=!(official>0);
    element('officialCount').textContent=official==null?'Queue unavailable':officialLeft===0&&official>0?' Done for today ('+official+' due)':official>officialLeft?' '+officialLeft+' today ('+official+' due)':official?' '+official+' due':'None due today';
    if(official>0)shortcut.href='?chapter=bank&review=1&queue=official';else shortcut.removeAttribute('href');
    element('homeReview').hidden=false;
    element('homeReviewCount').textContent = due == null ? 'Queue unavailable' :
      status?.completedToday ? (due > 0 ? 'Done for today · ' + due + ' due later' : 'Done for today') :
      status?.doneToday > 0 ? status.remainingToday + ' left today (' + due + ' due)' :
      due > cap ? cap + ' today (' + due + ' due)' :
      due + (due === 1 ? ' question due' : ' questions due');
    element('homeTrackCoverage').textContent='';
    const pace=element('homeExamPace'),left=window.HazzardPlan?.daysLeft(now);
    pace.hidden=true;
    if (hasCatalog && changes.status === 'fulfilled' && stores.answers.ok && stores.bad.ok) {
      const model = HazzardStats.model({all:catalog.value, changes:changes.value}, stores);
      const coverage=HazzardStats.officialCoverage(model);
      answered=coverage.answered;total=coverage.total;
      element('homeTrackCoverage').textContent='Subspecialty: '+coverage.subspecialty.answered+' / '+coverage.subspecialty.total+' · Basic exam, questions 101–150 · '+coverage.basic.answered+' / '+coverage.basic.total;
      // Shown only when Eias has entered an exam date.
      if(left!==null&&left!==undefined){
        const untouched=coverage.subspecialty.total-coverage.subspecialty.answered;
        pace.textContent=left===0?'Exam is today'+(untouched>0?' · '+untouched+' subspecialty '+(untouched===1?'question':'questions')+' untouched':' · every subspecialty question answered'):'Exam in '+left+(left===1?' day':' days')+(untouched>0?' · '+Math.ceil(untouched/left)+' new subspecialty questions a day covers the rest':' · every subspecialty question answered');
        pace.hidden=false;
      }
    }
    meter('homeAnswered', answered, total);
    headline(ticket);
    element('homeRetry').hidden = due != null && answered != null && !element('homeRead').hidden;
    watchDay(today, chapters, keys);
  }

  // Two headline figures under Exam coverage, from the Statistics page's own numbers (10 answers for a percentage, 20 for a weak spot).
  async function headline(ticket){
    const host=element('homeHeadline');
    let h=null;try{h=await HazzardStats.headline();}catch{h=null;}
    if(ticket!==generation||!host)return;
    host.replaceChildren();host.hidden=!h;if(!h)return;
    const line=()=>{const span=document.createElement('span');span.className='home-headline-line';host.append(span);return span;};
    const link=(href,text)=>{const a=document.createElement('a');a.href=href;a.textContent=text;return a;};
    const a=h.accuracy;
    if(a.answered){
      const l=line();
      if(a.enough){l.append('Subspecialty · '+a.percent+'% right first try · ');l.append(a.missed?link('?chapter=bank&statsFilter=official-misses#missed',a.missed+' missed or unsure'):'0 missed or unsure');}
      else l.append('Subspecialty first try · '+a.label);
    }
    const w=h.weakest;
    if(w){const l=line();l.append('Weakest topic: ');const t=link('?chapter=bank&statsFilter='+encodeURIComponent(w.id)+'&focus=weak',w.name+' · '+(w.enough?w.percent+'%':w.answered?w.label:'not tried yet'));t.dir='auto';l.append(t);}
    host.hidden=!host.childNodes.length;
  }

  return {refresh, catalog, libraryStats,statsData:()=>summary().then(x=>({all:x.catalog,topics:x.review.topics,collections:x.review.collections,changes:x.changes})),reviewContext:()=>summary().then(x=>x.review)};
})();
