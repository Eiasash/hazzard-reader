window.HazzardHomeSummary ||= 'data/home-question-summary.json';
/* Shared catalog, chapter coverage and reading meters for Progress. */
window.HazzardStudyHome = (() => {
  const element = id => document.getElementById(id);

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

  let homeSummary;
  function summary(){
    return homeSummary ||= (window.HazzardEarlyFetch?.get(window.HazzardHomeSummary)||fetch(window.HazzardHomeSummary)).then(async response=>{
      await HazzardLoadScript('js/changed-questions.js');
      if(!response.ok)throw Error('Home data unavailable');
      const data=await response.json();
      const catalog=data.questions.map(([id,past,accepted,flags])=>({id,kind:past?'past':'practice',accepted,retired:!!(flags&1),content_changed:!!(flags&2)}));
      if(data.statsRows)for(const [i,[topic,topics,t,chapter,sourceIndex,c,law,source,mockEligible,sourceChecked,studyChapter]] of data.statsRows.entries()){
        const item=catalog[i];
        Object.assign(item,{topic,t,chapter,sourceIndex,c,law});
        if(topics)item.topics=topics;
        if(source)item.source=source;
        if(studyChapter!=null)item.studyChapter=studyChapter;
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
        studyPassages[ch]={q:new Set(ids(row.q||[])),p:new Set(row.p||[])};
      }
      const review={catalog,toc:{chapters:data.toc},topics:data.topics,collections:{israeliLawEthics:{ids:ids(data.law)},suppliedArticles:{enabled:data.articleFilterEnabled,ids:ids(data.articles||[])},topicFallbacks:data.topicFallbacks||{}},
        evidence:{questions:{},currentChapters,study:Object.fromEntries((data.studyIds||[]).map(ch=>[ch,true])),studyPassages}};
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
  // One card moves between the two routes. Never duplicate its IDs or compute a second score.
  let card,turn=0;
  function placeCard(host){
    card ||= element('progressCard');
    if(card.parentNode!==host)host.prepend(card);
  }
  function showProgress(host,model){
    placeCard(host);
    const {past,practice,today,coverage}=HazzardStats.progressCounts(model);
    const accuracy=HazzardStats.firstTry(past);
    meter('homeAnswered',past.answered,past.total);
    meter('homePractice',practice.answered,practice.total);
    const caption=card.querySelector('.home-ring>span');
    caption.textContent='Right first time';
    element('homeFirstTry').textContent=accuracy.enough?accuracy.percent+'%':'–';
    element('homeArc').setAttribute('stroke-dasharray',(accuracy.enough?accuracy.percent:0)+' 100');
    if(accuracy.enough){
      const count=document.createElement('small');
      count.append('Past exams',document.createElement('br'),past.clean+' of '+past.answered);
      caption.append(count);
    }
    if(host.id==='stats-overview'){
      const reading=readingCounts();
      meter('homeRead',reading?.[0].read,reading?.[0].total);
      meter('homeStudied',reading?.[1].read,reading?.[1].total);
      const attempts=element('homeAnsweredToday');
      attempts.hidden=!today?.answered;
      if(!attempts.hidden)attempts.textContent=HazzardMCQ.attemptsLabel(today);
    }
    return coverage;
  }
  async function refresh(){
    const host=element('homeScore'),ticket=++turn;
    placeCard(host);
    try{
      const [data]=await Promise.all([summary(),HazzardMCQ.loadAliases(),HazzardLoadScript('js/stats.js')]);
      if(ticket!==turn||element('desk').hidden)return;
      const model=HazzardStats.model({all:data.catalog,changes:data.changes});
      if(!model.ready)throw Error('Progress unavailable');
      showProgress(host,model);
      host.hidden=false;
    }catch{
      if(ticket===turn)host.hidden=true;
    }
  }

  return {refresh, showProgress, catalog, libraryStats, readingCounts, set readingSource(source){readingSource=source;},statsData:()=>summary().then(x=>({all:x.catalog,topics:x.review.topics,collections:x.review.collections,changes:x.changes})),reviewContext:()=>summary().then(x=>x.review)};
})();
