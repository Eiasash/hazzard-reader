window.HazzardHomeSummary ||= 'data/home-question-summary.json';
/* Home measures the same official questions and first-try results as Statistics. */
window.HazzardStudyHome = (() => {
  const element = id => document.getElementById(id);
  let generation = 0, dayTimer;

  function meter(id,count,total){
    const bar=element(id),known=Number.isInteger(count)&&total>0;
    bar.closest('.home-bar').hidden=!known;
    if(!known)return;
    element(id+'Count').textContent=count.toLocaleString('en-GB')+' / '+total.toLocaleString('en-GB');
    bar.setAttribute('aria-valuemax',total);bar.setAttribute('aria-valuenow',count);
    bar.style.setProperty('--home-fill',(100*count/total)+'%');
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

  // Book chapters and summaries marked read, over the same 109: the 108 chapters and Israeli law.
  // Required articles is a reading page with no summary, so it is in neither count.
  let readingSource = null;
  function readingCounts() {
    if (!readingSource) return null;
    const [chapters, keys] = readingSource(), finished = completedChapters(keys);
    return [['Book chapters read', 'chapter', /^(?:\d+|law)$/], ['Summaries read', 'study', /^(?:\d+s|laws)$/]].map(([label, kind, pattern]) => {
      const entries = chapters.filter(c => c.kind === kind && pattern.test(c.number));
      return {label, read: finished ? entries.filter(c => finished.has(String(c.number))).length : null, total: entries.length};
    });
  }

  function watchDay(today, chapters, keys) {
    clearTimeout(dayTimer);
    // Jerusalem changes day on a UTC hour boundary, including across DST.
    dayTimer = setTimeout(() => {
      if (element('desk').hidden || document.hidden) return;
      if (HazzardReview.day() !== today) window.dispatchEvent(new Event('hazzard-review-change'));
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
      // A private pack imported on this device adds its questions (and any topics the bank lacks); none otherwise.
      const extra=window.HazzardPrivateBank?await HazzardPrivateBank.questions().catch(()=>[]):[];
      if(extra.length){const known=new Set(catalog.map(q=>q.id));for(const q of extra)if(!known.has(q.id))catalog.push(q);}
      const topicList=extra.length?await HazzardPrivateBank.topics(data.topics):data.topics;
      const review={catalog,toc:{chapters:data.toc},topics:topicList,collections:{israeliLawEthics:{ids:ids(data.law)},suppliedArticles:{enabled:data.articleFilterEnabled,ids:ids(data.articles||[])},topicFallbacks:data.topicFallbacks||{}},
        evidence:{questions:{},study:Object.fromEntries((data.studyIds||[]).map(ch=>[ch,true])),studyPassages}};
      return {catalog,review,changes:[...changes,...HazzardChanged.legacy()],evidence:{currentChapters,study:{},questions},law:ids(data.law),articles:ids(data.articles||[]),examShares:data.examShares||{},examShareOrder:data.examShareOrder||[]};
    }).catch(error=>{window.HazzardEarlyFetch?.delete(window.HazzardHomeSummary);homeSummary=null;throw error;});
  }
  function catalog(){return window.HazzardHomeSummary?summary().then(x=>x.catalog):HazzardQuestionData.catalog();}
  async function libraryStats(){
    if(window.HazzardHomeSummary){
      const home=await summary();
      return {stats:{all:home.catalog,changes:home.changes},evidence:home.evidence,law:home.law,articles:home.articles,examShares:home.examShares,examShareOrder:home.examShareOrder};
    }
    const [stats,evidence,meta]=await Promise.all([HazzardStats.files(),HazzardEvidence.load(),HazzardMCQ.preload()]);
    return {stats,evidence,law:meta[3].israeliLawEthics.ids,articles:meta[3].suppliedArticles?.ids||[]};
  }
  async function refresh(chapters, keys) {
    const ticket = ++generation;
    const reading = readingCounts();

    HazzardFlashcards.refreshDue();
    const [catalog, changes, aliases] = await Promise.allSettled([
      window.HazzardStudyHome.catalog(), window.HazzardHomeSummary?summary().then(x=>x.changes):HazzardChanged.load(),
      HazzardMCQ.loadAliases()
    ]);
    if (ticket !== generation || element('desk').hidden) return;
    const stores = HazzardStats.snapshot(), now = Date.now(), today = HazzardReview.day(now);
    const hasCatalog = catalog.status === 'fulfilled' && aliases.status === 'fulfilled';
    let answered = null, total = 0;
    const pace=element('homeExamPace'),left=window.HazzardPlan?.daysLeft(now);
    pace.hidden=true;
    if (hasCatalog && changes.status === 'fulfilled' && stores.answers.ok && stores.bad.ok) {
      const model = HazzardStats.model({all:catalog.value, changes:changes.value}, stores);
      const coverage=HazzardStats.officialCoverage(model);
      answered=coverage.answered;total=coverage.total;
      const tried=model.questions.filter(q=>model.answered(q)).length;
      const firstActivity=Object.values(stores.log.value||{}).flat().reduce((first,event)=>Number.isFinite(event[0])?Math.min(first,event[0]*60000):first,Infinity);
      const earliest=Object.values(stores.answers.value||{}).reduce((first,a)=>a?.at>0?Math.min(first,a.at):first,firstActivity);
      element('desk').dataset.firstActivity=String(Number.isFinite(earliest)?earliest:0);
      element('desk').dataset.answered=String(tried);
      window.dispatchEvent(new Event('hazzard-home-counted'));
      const card=element('homeCoverage');
      for(const button of element('desk').querySelectorAll('[data-home-experienced]'))button.hidden=tried===0;
      const measure=model.measure(coverage.current),accuracy=HazzardStats.firstTry(measure);
      card.hidden=!total;
      card.querySelector('.home-ring').hidden=!accuracy.enough;
      if(!card.hidden){
        meter('homeRead',reading?.[0].read,reading?.[0].total);
        meter('homeStudied',reading?.[1].read,reading?.[1].total);
        meter('homeAnswered',answered,total);
        element('homeFirstTry').textContent=accuracy.percent+'%';
        element('homeArc').setAttribute('stroke-dasharray',accuracy.percent+' 100');
        const completed=(reading||[]).filter(row=>Number.isInteger(row.read)&&row.total>0)
          .map(row=>row.read+' of '+row.total+' '+row.label.toLowerCase());
        card.setAttribute('aria-label',['Progress: '+answered+' of '+total.toLocaleString('en-GB')+' exam questions',
          ...(accuracy.enough?[accuracy.percent+'% right first time']:[]),...completed].join(', '));
      }
      // Shown only when Eias has entered an exam date.
      if(left!==null&&left!==undefined){
        const untouched=coverage.subspecialty.total-coverage.subspecialty.answered;
        const full=left===0?'Exam is today'+(untouched>0?' · '+untouched+' subspecialty '+(untouched===1?'question':'questions')+' untouched':' · every subspecialty question answered'):'Exam in '+left+(left===1?' day':' days')+(untouched>0?' · '+Math.ceil(untouched/left)+' new subspecialty questions a day covers the rest':' · every subspecialty question answered');
        pace.innerHTML=HazzardIcon('calendar')+'<span></span>';pace.title=full;pace.setAttribute('aria-label',full);
        pace.lastChild.textContent=(left===0?'Exam today':'Exam in '+left+(left===1?' day':' days'))+(untouched>0?' · '+(left===0?untouched+' untouched':Math.ceil(untouched/left)+' new a day'):' · all answered');
        pace.hidden=false;
      }
    }
    if(answered===null)element('homeCoverage').hidden=true;
    element('homeRetry').hidden = stores.review.ok && stores.log.ok && answered != null && !!reading;
    watchDay(today, chapters, keys);
  }

  return {refresh, catalog, libraryStats, readingCounts, set readingSource(source){readingSource=source;},statsData:()=>summary().then(x=>({all:x.catalog,topics:x.review.topics,collections:x.review.collections,changes:x.changes})),reviewContext:()=>summary().then(x=>x.review)};
})();
