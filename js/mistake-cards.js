/* Mistake cards: lazily fetched clinical/law distinction cards linked to weak questions. */
window.HazzardMistakeCards = (() => {
  let promise = null, loaded = null;

  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));

  const normId = id => (window.HazzardMCQ?.currentId ? HazzardMCQ.currentId(id) : id);

  function ensureExamBack(href) {
    try {
      const url = new URL(href, location.href);
      if (url.origin === location.origin && !url.searchParams.has('examBack')) {
        url.searchParams.set('examBack', '1');
      }
      return url.pathname + url.search + url.hash;
    } catch {
      return String(href || '');
    }
  }

  function questionCountLabel(n) {
    return n === 1 ? '1 question' : n + ' questions';
  }

  function redoHrefFor(card) {
    const ids = (card.questions || []).map(q => normId(q.id)).filter(Boolean);
    if (!ids.length) return '';
    return HazzardMCQ.sessionURL(ids)+'&retry=1&weakConcept='+encodeURIComponent(card.title);
  }

  function load() {
    if (promise) return promise;
    const aliasesReady = window.HazzardMCQ?.loadAliases
      ? window.HazzardMCQ.loadAliases().catch(() => {})
      : Promise.resolve();
    promise = Promise.all([
      fetch('data/mistake-cards.json').then(response => {
        if (!response.ok) throw Error('Mistake cards unavailable. Reconnect and try again.');
        return response.json();
      }),
      aliasesReady
    ]).then(([data]) => {
      const cards = Array.isArray(data?.cards) ? data.cards : [];
      const byId = new Map();
      const byQuestionId = new Map();
      for (const card of cards) {
        if (!card || !card.id) continue;
        byId.set(card.id, card);
        for (const q of (card.questions || [])) {
          if (!q?.id) continue;
          byQuestionId.set(q.id, card);
          byQuestionId.set(normId(q.id), card);
        }
      }
      loaded = { version: data?.version || 1, cards, byId, byQuestionId };
      return loaded;
    }).catch(error => {
      promise = null;
      throw error;
    });
    return promise;
  }

  function cachedForQuestion(qid) {
    if (!loaded || !qid) return null;
    return loaded.byQuestionId.get(normId(qid)) || loaded.byQuestionId.get(qid) || null;
  }

  async function forQuestion(qid) {
    if (!qid) return null;
    const data = await load();
    return data.byQuestionId.get(normId(qid)) || data.byQuestionId.get(qid) || null;
  }

  const PRACTICE_KEY='hazzard-weak-practice-v1';
  function readPractice(){
    const value=JSON.parse(localStorage.getItem(PRACTICE_KEY)||'{}');
    if(!value||typeof value!=='object'||Array.isArray(value))throw Error('Weak spots practice could not be read.');
    return value;
  }
  function writePractice(topic,session){
    const all=readPractice();
    all[topic]=session;
    localStorage.setItem(PRACTICE_KEY,JSON.stringify(all));
  }
  function savedPractice(){
    try{return readPractice();}catch{return {};}
  }
  function weakSession(params,ids){
    const topic=params.get('weakTopic');
    const saved=readPractice()[topic];
    const run=params.get('weakRun');
    if(run||saved?.ids.length&&!saved.finished)return saved;
    // A weak spot's questions are its misses, all answered: the set is drawn as Redo these, in a fresh order each start.
    const drawn=HazzardPracticeDirectory.startSet(ids.map(id=>({id})),null,true).ids;
    const session={token:crypto.randomUUID(),ids:drawn,answers:{},cleared:saved?.cleared||{},resume:0,finished:false};
    writePractice(topic,session);
    return session;
  }
  function updatePractice(topic,token,update){
    const saved=readPractice()[topic];
    if(saved?.token!==token)throw Error('This set was restarted in another tab.');
    update(saved);
    writePractice(topic,saved);
    return saved;
  }
  async function weakSpots(){
    return (await HazzardStats.missedTopics()).filter(HazzardStats.isWeak);
  }

  async function renderList(host){
    host.innerHTML='<p role="status">Loading…</p>';
    try{
      const [data,topics,{all}]=await Promise.all([load(),HazzardStats.missedTopics(),HazzardStats.files()]);
      if(!host.isConnected)return;
      const directory=HazzardPracticeDirectory,sessions=savedPractice();
      const weak=topics.filter(HazzardStats.isWeak);
      const missedQuestions=topic=>{
        const missed=new Set(topic.missed);
        return topic.list.filter(q=>missed.has(q.id));
      };
      const opened=new Set(),prior=HazzardScreenResume.get('weak-spots')||{};
      for(const id of prior.opened||[])opened.add(id);
      const selection=directory.filterState(new URLSearchParams(),prior);
      const results=document.createElement('div');
      const toggle=directory.sourceToggle(all,selection,draw);
      const practice=(topic,key,ids)=>HazzardMCQ.sessionURL(ids)+'&retry=1&weakTopic='+encodeURIComponent(key)+'&weakTopics='+encodeURIComponent(topic.name);
      function remember(){HazzardScreenResume.set('weak-spots',{...selection,opened:[...opened]});}
      function draw(){
        remember();
        const rows=weak.map(topic=>{
          const ids=missedQuestions(topic).filter(q=>selection.kind==='all'||q.kind===selection.kind).map(q=>q.id);
          const key=selection.kind==='all'?topic.id:topic.id+':'+selection.kind;
          const pending=sessions[key]?.ids.length&&!sessions[key].finished;
          if(!ids.length&&!pending)return '';
          const missed=new Set(ids),groups=new Map();
          for(const card of data.cards){
            const linked=card.questions.map(q=>normId(q.id)).filter(id=>missed.has(id));
            if(!linked.length)continue;
            const title=card.lang+'|'+card.title.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
            if(!groups.has(title))groups.set(title,{card,ids:new Set()});
            for(const id of linked)groups.get(title).ids.add(id);
          }
          const concepts=[...groups.values()].filter(group=>group.ids.size>=2)
            .sort((a,b)=>a.card.lang.localeCompare(b.card.lang)||b.ids.size-a.ids.size||a.card.title.localeCompare(b.card.title));
          const id=escape(topic.id),open=opened.has(topic.id),target='weak-concepts-'+id;
          const name='<bdi dir="auto">'+escape(topic.name)+'</bdi><small>'+topic.missed.length+' missed</small>';
          const start='<a class="directory-question weak-topic-start" href="'+escape(practice(topic,key,pending?sessions[key].ids:ids))+'">'+name+'</a>';
          const toggle=concepts.length?'<button type="button" class="weak-topic-toggle" data-weak-topic="'+id+'" aria-expanded="'+open+'" aria-controls="'+target+'" aria-label="Concepts in '+escape(topic.name)+'"></button>':'';
          return '<li class="weak-topic"><div class="question-list-entry">'+start+toggle+'</div>'+
            (concepts.length?'<ul class="directory-list weak-concepts" id="'+target+'"'+(open?'':' hidden')+'>'+
              concepts.map(({card,ids})=>'<li class="question-list-entry"><a class="directory-question" href="?chapter=bank&amp;concept='+encodeURIComponent(card.id)+'"><bdi dir="auto" lang="'+escape(card.lang)+'">'+escape(card.title)+'</bdi><small>'+ids.size+' missed</small></a></li>').join('')+'</ul>':'')+'</li>';
        }).filter(Boolean);
        const continuing=Object.entries(sessions).filter(([key,session])=>{
          const [id,scope='all']=key.split(':');
          return session.ids.length&&!session.finished&&(!weak.some(topic=>topic.id===id)||scope!==selection.kind);
        }).map(([key,session])=>{
          const topic=topics.find(topic=>topic.id===key.split(':')[0]);
          return topic?'<li class="question-list-entry"><a class="directory-question" href="'+escape(practice(topic,key,session.ids))+'"><bdi>'+escape(topic.name)+'</bdi><small>Resume</small></a></li>':'';
        }).filter(Boolean);
        results.innerHTML=(rows.length?'<ul class="directory-list weak-topics">'+rows.join('')+'</ul>':
          '<section class="practice-card weak-empty"><p>'+(weak.length?'No weak topics for this question source.':'No topic has 20 answers and '+HazzardStats.MIN_TOPIC_MISSES+' misses yet.')+'</p><a href="?chapter=bank&amp;browse=1">Browse questions</a></section>')+
          (continuing.length?'<h2>Practice in progress</h2><ul class="directory-list">'+continuing.join('')+'</ul>':'');
      }
      host.replaceChildren(toggle,results);
      results.onclick=event=>{
        const button=event.target.closest('[data-weak-topic]');
        if(!button)return;
        const list=document.getElementById(button.getAttribute('aria-controls'));
        list.hidden=!list.hidden;
        button.setAttribute('aria-expanded',String(!list.hidden));
        if(list.hidden)opened.delete(button.dataset.weakTopic);else opened.add(button.dataset.weakTopic);
        remember();
      };
      draw();
    }catch{if(host.isConnected)host.innerHTML='<p role="alert">Weak spots unavailable.</p>';}
  }

  function sourceLinks(passages){
    const groups=new Map(),links=[];
    for(const passage of passages){
      const url=new URL(ensureExamBack(passage.href),location.href);
      const chapter=url.searchParams.get('chapter'),page=/^#p(\d+)$/.exec(url.hash);
      if(page&&/^\d+$/.test(chapter)){
        if(!groups.has(chapter))groups.set(chapter,new Map());
        groups.get(chapter).set(Number(page[1]),url.href);
      }else{
        links.push('<a data-card-passage data-standalone-link href="'+escape(url.href)+'">'+escape(passage.label)+'</a>');
      }
    }
    return [...groups].flatMap(([chapter,pages])=>[...pages].sort(([a],[b])=>a-b).map(([page,href])=>
      '<a data-card-passage data-standalone-link href="'+escape(href)+'">Hazzard Ch. '+chapter+' · p. '+page+'</a>'
    )).concat(links).map(link=>'<li>'+link+'</li>').join('');
  }

  function renderCardInto(host, data, cardId) {
    const card = data.byId.get(cardId);
    if (!card) {
      host.innerHTML = '<div class="weak-concepts-page">' +
        '<p class="meta">This weak-concept card could not be found.</p>' +
      '</div>';
      return;
    }
    const isHe = card.lang === 'he';
    const dir = isHe ? 'rtl' : 'ltr';
    const lang = isHe ? 'he' : 'en';
    const redoHref = redoHrefFor(card);

    let ruleBody = '';
    if (card.ruleType === 'table' && Array.isArray(card.ruleRows)) {
      const headers = Array.isArray(card.ruleHeaders) && card.ruleHeaders.length
        ? '<thead><tr>' + card.ruleHeaders.map(h => '<th scope="col">' + escape(h) + '</th>').join('') + '</tr></thead>'
        : '';
      const rows = card.ruleRows.map(row =>
        '<tr>' + (Array.isArray(row) ? row : []).map(cell => '<td>' + escape(cell) + '</td>').join('') + '</tr>'
      ).join('');
      ruleBody = '<table>' + headers + '<tbody>' + rows + '</tbody></table>';
    } else {
      const items = Array.isArray(card.ruleItems) ? card.ruleItems : [];
      ruleBody = '<ul>' + items.map(item => '<li>' + escape(item) + '</li>').join('') + '</ul>';
    }

    const passages = sourceLinks(card.passages || []);

    const questions = Array.isArray(card.questions) && card.questions.length
      ? '<p class="mistake-foot-questions" dir="ltr">' + card.questions.map(q =>
          '<a data-standalone-link href="?chapter=bank&amp;q=' + encodeURIComponent(normId(q.id)) + '">' + escape(q.label || q.id) + '</a>'
        ).join(' · ') + '</p>'
      : '';

    const redoRow = redoHref
      ? '<a class="mistake-redo-link primary" href="' + escape(redoHref) + '">Practice '+questionCountLabel(card.questions.length)+'</a>'
      : '';

    host.innerHTML = '<div class="weak-concepts-page">' +
      '<article class="mistake-card" dir="' + dir + '" lang="' + lang + '">' +
        '<header class="mistake-heading"><h1 class="mistake-title">' + escape(card.title) + '</h1></header>' +
        '<p class="mistake-concept">' + escape(card.concept) + '</p>' +
        '<section class="mistake-rule">' +
          ruleBody +
        '</section>' +
        '<section class="mistake-trap">' +
          '<p><bdi lang="en">Trap:</bdi> ' + escape(card.trap) + '</p>' +
        '</section>' +
        '<footer class="mistake-foot" dir="ltr">'+redoRow+(passages||questions?'<details class="mistake-sources"><summary>Sources</summary>'+
          (passages?'<ul>'+passages+'</ul>':'')+questions+'</details>':'')+'</footer>'+
      '</article>' +
    '</div>';
    const rule = host.querySelector('.mistake-rule');
    // Keep the existing table ID, title and saved destinations. Use a separate
    // invisible hit target so the table remains readable as a table.
    const savedTitle=card.title+' · '+(isHe?'הכלל המכריע':'Deciding rule');
    window.HazzardTables?.mount(rule,card.chapter,{chapter:'bank',concept:card.id},savedTitle);
    const bookmark=rule.querySelector('.table-bookmark'),open=rule.querySelector('.open-table');
    if(bookmark)host.querySelector('.mistake-heading').append(bookmark);
    if(open){
      open.textContent='';
      open.setAttribute('aria-label','Open '+card.title+' table');
      rule.append(open);
      rule.querySelector('.table-actions')?.remove();
    }
  }

  function renderCard(host, cardId) {
    if (!host) return Promise.resolve();
    if (loaded) {
      renderCardInto(host, loaded, cardId);
      return Promise.resolve();
    }
    host.innerHTML = '<p role="status">Loading concept card…</p>';
    return load().then(data => {
      if (host.isConnected) renderCardInto(host, data, cardId);
    });
  }

  return { load, forQuestion, cachedForQuestion, savedPractice, weakSession, updatePractice, weakSpots, renderList, renderCard };
})();
