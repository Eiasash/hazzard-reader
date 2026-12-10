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

  let readingSource = null;
  function readingCounts(source=readingSource?.()) {
    if (!source) return null;
    const [chapters, keys] = source, finished = completedChapters(keys);
    const entries = chapters.filter(c => /^(?:\d+|law)$/.test(c.number)).map(c => String(c.number));
    return [['Hazzard and Israeli law chapters read', ''], ['Hazzard and Israeli law summaries read', 's']].map(([label, suffix]) => ({
      label, read: finished ? entries.filter(id => finished.has(id + suffix)).length : null, total: entries.length
    }));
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
      const review={catalog,toc:{chapters:data.toc},topics:data.topics,collections:{israeliLawEthics:{ids:ids(data.law)},suppliedArticles:{enabled:data.articleFilterEnabled,ids:ids(data.articles||[])},topicFallbacks:data.topicFallbacks||{}},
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
  function showReading(reading){
    const card=element('homeCoverage');
    const completed=(reading||[]).filter(row=>Number.isInteger(row.read)&&row.total>0)
      .map(row=>row.read+' of '+row.total+' '+row.label.toLowerCase());
    meter('homeRead',reading?.[0].read,reading?.[0].total);
    meter('homeStudied',reading?.[1].read,reading?.[1].total);
    if(card.hidden&&completed.length){
      // The reading meters are ready without downloading the question catalog.
      meter('homeAnswered',null,0);
      card.querySelector('#homeCoverageLine').previousElementSibling.hidden=true;
      card.querySelector('.home-ring').hidden=true;
      card.setAttribute('aria-label',['Reading progress',...completed].join(', '));
      card.hidden=false;
    }
    return completed;
  }
  // On a fresh install the HTML already shows Home. Its genuine reading counts
  // can paint with the manifest; returning notebooks wait for local recovery.
  if(document.documentElement.hasAttribute('data-initial-home')&&window.indexedDB?.databases){
    const key='hazzard-reading-progress-v1';
    Promise.all([indexedDB.databases(),window.HazzardManifest])
      .then(([databases,manifest])=>{
        if(!manifest||!document.documentElement.hasAttribute('data-initial-home')||
           databases.some(db=>db.name==='hazzard-reader-snapshots-v1')||localStorage.getItem(key)!==null)return;
        showReading(readingCounts([manifest.chapters,{reading:key}]));
      }).catch(()=>{ /* The regular Home refresh handles startup and recovery. */ });
  }
  async function refresh(chapters, keys) {
    const ticket = ++generation;
    const reading=readingCounts(),card=element('homeCoverage'),completed=showReading(reading);

    const [catalog, changes, aliases] = await Promise.allSettled([
      window.HazzardStudyHome.catalog(), window.HazzardHomeSummary?summary().then(x=>x.changes):HazzardChanged.load(),
      HazzardMCQ.loadAliases()
    ]);
    if (ticket !== generation || element('desk').hidden) return;
    const stores = HazzardStats.snapshot(), now = Date.now(), today = HazzardReview.day(now);
    const hasCatalog = catalog.status === 'fulfilled' && aliases.status === 'fulfilled';
    let answered = null, total = 0;
    const pace=element('homeExamPace');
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
      for(const button of element('desk').querySelectorAll('[data-home-experienced]'))button.hidden=tried===0;
      const measure=model.measure(coverage.current),accuracy=HazzardStats.firstTry(measure);
      if(total){
        card.hidden=false;
        card.querySelector('#homeCoverageLine').previousElementSibling.hidden=false;
        card.querySelector('.home-ring').hidden=false;
        meter('homeAnswered',answered,total);
        const accuracyLabel=element('homeFirstTry');
        accuracyLabel.textContent=accuracy.enough?accuracy.percent+'%':'–';
        const caption=card.querySelector('.home-ring>span');
        caption.textContent='Right first time';
        if(accuracy.enough){
          const count=document.createElement('small');
          count.textContent=measure.clean+' of '+measure.answered+' answered';
          caption.append(count);
        }
        element('homeArc').setAttribute('stroke-dasharray',(accuracy.enough?accuracy.percent:0)+' 100');
        card.setAttribute('aria-label',['Progress: '+answered+' of '+total.toLocaleString('en-GB')+' exam questions',
          ...(accuracy.enough?[accuracy.percent+'% right first time']:[]),...completed].join(', '));
      }
    }
    if(!total){
      meter('homeAnswered',null,0);
      card.querySelector('#homeCoverageLine').previousElementSibling.hidden=true;
      card.querySelector('.home-ring').hidden=true;
      card.hidden=!completed.length;
      card.setAttribute('aria-label',['Reading progress',...completed].join(', '));
    }
    element('homeRetry').hidden = stores.review.ok && stores.log.ok && answered != null && !!reading;
    watchDay(today, chapters, keys);
  }

  return {refresh, catalog, libraryStats, readingCounts, set readingSource(source){readingSource=source;},statsData:()=>summary().then(x=>({all:x.catalog,topics:x.review.topics,collections:x.review.collections,changes:x.changes})),reviewContext:()=>summary().then(x=>x.review)};
})();
