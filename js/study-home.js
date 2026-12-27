/* Shared catalog, chapter coverage and reading meters for Progress. */
window.HazzardStudyHome = (() => {
  const summaryPath='data/home-question-summary.json';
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

  let firstLoad,scoreLoad,studyLoad,studyReady=false;
  async function json(path){
    const early=window.HazzardEarlyFetch?.get(path);
    window.HazzardEarlyFetch?.delete(path);
    const response=await (early||fetch(path));
    if(!response.ok)throw Error(HazzardHealth.trouble.questionFile);
    return response.json();
  }
  // Decoding is local and lossless. Reject a short column before exposing a
  // partial catalogue or comparing a saved grade to the wrong question.
  function hexColumn(encoded){
    const bytes=atob(encoded),hex=Array.from({length:256},(_,v)=>v.toString(16).padStart(2,'0'));
    let at=0;
    return {
      read(length){
        if(at+length>bytes.length)throw Error(HazzardHealth.trouble.questionFile);
        let value='';
        for(let i=0;i<length;i++)value+=hex[bytes.charCodeAt(at++)];
        return value;
      },
      finish(){if(at!==bytes.length)throw Error(HazzardHealth.trouble.questionFile);}
    };
  }
  function scoreRow([id,past,accepted,flags],t,c,examNumber){
    return {id,kind:past?'past':'practice',accepted,retired:!!(flags&1),content_changed:!!(flags&2),t,c,examNumber};
  }
  function firstScore(){
    return firstLoad ||= Promise.all([json('data/home-first.json'),HazzardLoadScript('js/changed-questions.js')])
      .then(([data])=>{
        const basic=HazzardExamAttempts.basicSittings().sort().flatMap(HazzardExamAttempts.basicIds);
        const catalog=data.past.map(row=>{
          const q=scoreRow(...row);
          if(typeof q.id==='number')q.id=basic[q.id];
          return q;
        });
        return {pair:data.pair,catalog,changes:[]};
      })
      .catch(error=>{firstLoad=null;throw error;});
  }
  function score(){
    return scoreLoad ||= Promise.all([firstScore(),json(summaryPath)]).then(([first,data])=>{
      if(first.pair!==data.pair){firstLoad=null;throw Error(HazzardHealth.trouble.indexes);}
      const changes=[];
      const ids=hexColumn(data.ids);
      let past=0;
      const catalog=data.questions.map((entry,i)=>{
        if(entry){
          const length=entry[0];
          if(length!==8&&length!==12)throw Error(HazzardHealth.trouble.questionFile);
          entry[0]=(length===8?'pq-':'mcq-')+ids.read(length);
        }
        const row=entry?scoreRow(entry,data.t[i],data.c[i]):first.catalog[past++];
        const checked=data.sourceChecked[i];
        if(checked!=null)row.sourceChecked=typeof checked==='number'?{changedAt:data.checkedDates[checked]}:checked;
        if(data.changed[i]!=null)changes.push({id:row.id,changedAt:data.changeDates[data.changed[i]]});
        return row;
      });
      ids.finish();
      if(past!==first.catalog.length)throw Error(HazzardHealth.trouble.questionFile);
      for(const [id,date] of data.former)changes.push({id,changedAt:data.changeDates[date]});
      return {catalog,changes:[...changes,...HazzardChanged.legacy()],pair:data.pair};
    }).catch(error=>{scoreLoad=null;throw error;});
  }
  function placement(){
    return studyLoad ||= Promise.all([score(),json('data/reader-question-index.json')]).then(([home,data])=>{
      if(home.pair!==data.pair){firstLoad=scoreLoad=null;throw Error(HazzardHealth.trouble.indexes);}
      const {changes,catalog}=home,cols=data.columns;
      let sourceIndex=0;
      for(const [i,item] of catalog.entries()){
        sourceIndex+=data.sourceIndex[i];
        Object.assign(item,{topic:cols.topic[i],chapter:cols.chapter[i],sourceIndex,law:cols.law[i]});
        for(const key of ['topics','source','mockEligible','studyChapter'])if(cols[key][i]!=null)item[key]=cols[key][i];
        if(Object.hasOwn(data.legacy,i))item.wording=data.legacy[i];
      }
      // Preserve these memberships when a paper reference maps to a clinical chapter.
      for(const [i,stem] of Object.entries(data.hebrew||{}))catalog[i].heStem=stem;
      for(const [i,count] of Object.entries(data.stemImages||{}))catalog[i].stemImageCount=count;
      for(const i of data.law)catalog[i].israeliSystem=true;
      for(const i of data.articles||[])catalog[i].suppliedArticle=true;
      const ids=indexes=>indexes.map(i=>catalog[i].id);
      const currentChapters=Object.fromEntries(Object.entries(data.chapters).map(([key,indexes])=>[key,ids(indexes)]));
      const questions=Object.fromEntries(Object.entries(data.sittings).map(([i,sitting])=>[catalog[i].id,{sitting,number:catalog[i].examNumber}]));
      const studyPassages={};
      for(const [ch,row] of Object.entries(data.studyPassages||{})){
        studyPassages[ch]={q:new Set(ids(row.q||[])),p:new Set(row.p||[])};
      }
      const review={catalog,toc:{chapters:data.toc},topics:data.topics,collections:{israeliLawEthics:{ids:ids(data.law)},suppliedArticles:{enabled:data.articleFilterEnabled,ids:ids(data.articles||[])},topicFallbacks:data.topicFallbacks||{}},
        evidence:{questions:{},currentChapters,study:Object.fromEntries((data.studyIds||[]).map(ch=>[ch,true])),studyPassages}};
      return {pair:data.pair,catalog,review,changes,evidence:{currentChapters,study:{},questions},law:ids(data.law),articles:ids(data.articles||[]),examShares:data.examShares||{},examShareOrder:data.examShareOrder||[]};
    }).catch(error=>{studyLoad=null;throw error;});
  }
  // Only answer-aware callers need the full current wording. Never grade
  // from the placement rows, or compare a shortened token with a saved one.
  let grades;
  function summary(){
    return grades ||= Promise.all([placement(),json('data/reader-wordings.json')]).then(([home,data])=>{
      if(home.pair!==data.pair)throw Error(HazzardHealth.trouble.indexes);
      const words=hexColumn(data.wordings);
      const rows=home.catalog.filter(q=>q.kind==='practice'&&q.wording==null);
      const tokens=rows.map(()=>words.read(12));
      words.finish();
      rows.forEach((q,i)=>q.wording=tokens[i]);
      HazzardChanged.indexPractice(home.catalog);
      studyReady=true;
      return home;
    }).catch(error=>{grades=null;throw error;});
  }
  // The normal directory contains only active questions. Look up older
  // metadata only when a requested link or stored record is absent there.
  let archived;
  async function reviewContext(ids=[],withGrades=true){
    const home=await (withGrades?summary():placement());
    if(!ids.length)return home.review;
    const active=new Set(home.catalog.map(q=>q.id));
    if(ids.every(id=>active.has(HazzardMCQ.currentId(id))))return home.review;
    const rows=await (archived ||= json('data/reader-archive.json').then(data=>{
      if(data.pair!==home.pair)throw Error(HazzardHealth.trouble.indexes);
      HazzardMCQ.noteRetired(data.rows.map(q=>q.id));
      return data.rows;
    }).catch(error=>{archived=null;throw error;}));
    return {...home.review,catalog:home.catalog.concat(rows).sort((a,b)=>a.sourceIndex-b.sourceIndex)};
  }
  function catalog(){return summary().then(x=>x.catalog);}
  // A sitting fills its rows from that paper on demand. Keep the score
  // rows separate so a visit cannot overwrite chapter or progress data.
  async function paperCatalog(){
    return (await firstScore()).catalog.map(q=>({...q}));
  }
  async function libraryStats(){
    const {catalog,changes,review,evidence,law,articles,examShares,examShareOrder}=await summary();
    const {toc,topics,collections}=review;
    return {stats:{all:catalog,changes,topics,collections},toc,evidence,law,articles,examShares,examShareOrder};
  }
  // One card moves between the two routes. Never duplicate its IDs or compute a second score.
  let card,turn=0;
  function placeCard(host){
    card ||= element('progressCard');
    if(card.parentNode!==host){
      card.querySelectorAll('#homeAnsweredToday,.progress-track-detail').forEach(node=>node.remove());
      if(host.id==='homeScore')host.replaceChildren(card);
      else host.prepend(card);
    }
  }
  function showProgress(host,model,partial=false){
    placeCard(host);
    const {past,practice,today,coverage}=HazzardStats.progressCounts(model);
    const accuracy=HazzardStats.firstTry(past);
    meter('homeAnswered',past.answered,past.total);
    if(!partial)meter('homePractice',practice.answered,practice.total);
    const caption=card.querySelector('.home-ring>span');
    caption.textContent='Right first time';
    element('homeFirstTry').textContent=accuracy.enough?accuracy.percent+'%':'–';
    element('homeArc').setAttribute('stroke-dasharray',(accuracy.enough?accuracy.percent:0)+' 100');
    if(accuracy.enough){
      const count=document.createElement('small');
      count.append('Past exams ',document.createElement('br'),past.clean+' of '+past.answered);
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
  async function modelFor(load){
    const [data]=await Promise.all([load,HazzardMCQ.hasHistory()?HazzardMCQ.loadAliases():null,HazzardLoadScript('js/stats.js')]);
    const model=HazzardStats.model({all:data.catalog,changes:data.changes});
    if(!model.ready)throw Error(HazzardHealth.trouble.progress);
    return model;
  }
  // The score card's own figures, for a screen that shows no card.
  // Even the first Home visit needs wording identifiers before it can
  // count saved practice answers. An empty notebook needs only the totals.
  const scoredCatalog=()=>HazzardMCQ.hasHistory()?summary():score();
  const counts=()=>modelFor(scoredCatalog()).then(model=>HazzardStats.progressCounts(model));
  async function refresh(){
    const host=element('homeScore'),ticket=++turn;
    placeCard(host);
    try{
      const partial=!scoreLoad;
      const model=await modelFor(partial?firstScore():scoredCatalog());
      const current=()=>ticket===turn&&!element('desk').hidden&&card.parentNode===host;
      if(!current())return;
      showProgress(host,model,partial);
      host.hidden=false;
      if(partial){
        const full=await scoredCatalog();
        if(current())showProgress(host,HazzardStats.model({all:full.catalog,changes:full.changes},model.s));
      }
    }catch{
      if(ticket!==turn||element('desk').hidden||card.parentNode!==host)return;
      const status=document.createElement('span');
      status.setAttribute('role','status');
      status.textContent=HazzardHealth.trouble.progress;
      host.replaceChildren(status);host.hidden=false;
    }
  }

  return {refresh, counts, showProgress, catalog, paperCatalog, libraryStats, readingCounts, set readingSource(source){readingSource=source;},get ready(){return studyReady;},reviewContext};
})();
