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
    if(run||!params.has('weakRestart')&&saved?.ids.length&&!saved.finished)return saved;
    const session={token:crypto.randomUUID(),ids,answers:{},cleared:saved?.cleared||{},resume:0,finished:false};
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
  const available=(topic,sessions)=>topic.missed.length>=10||!!(sessions[topic.id]?.ids.length&&!sessions[topic.id].finished);
  async function weakSpots(){
    const sessions=savedPractice();
    return (await HazzardStats.missedTopics()).filter(topic=>available(topic,sessions));
  }

  async function renderList(host,{heading='<h2>Weak spots</h2>'}={}){
    host.innerHTML=heading+'<p role="status">Loading…</p>';
    try{
      const [data,topics]=await Promise.all([load(),HazzardStats.missedTopics()]);
      if(!host.isConnected)return;
      const sessions=savedPractice(),rows=topics.filter(topic=>available(topic,sessions));
      const label=topic=>'<bdi>'+escape(topic.name)+'</bdi><small>'+topic.missed.length+' missed</small>';
      if(!rows.length){
        host.innerHTML=heading+'<p>No topic has 10 misses yet</p><ul class="weak-card-list weak-nearest">'+
          topics.slice(0,3).map(topic=>'<li>'+label(topic)+'</li>').join('')+'</ul>';
        return;
      }
      host.innerHTML=heading+'<ul class="weak-card-list">'+rows.map(topic=>{
        const missed=new Set(topic.missed),groups=new Map();
        for(const card of data.cards){
          const ids=card.questions.map(q=>normId(q.id)).filter(id=>missed.has(id));
          if(!ids.length)continue;
          const key=card.lang+'|'+card.title.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
          if(!groups.has(key))groups.set(key,{card,ids:new Set()});
          for(const id of ids)groups.get(key).ids.add(id);
        }
        const cards=[...groups.values()].sort((a,b)=>b.ids.size-a.ids.size||a.card.title.localeCompare(b.card.title));
        const unfinished=sessions[topic.id]?.ids.length&&!sessions[topic.id].finished;
        const practice=HazzardMCQ.sessionURL(topic.missed)+'&retry=1&weakTopic='+encodeURIComponent(topic.id)+'&weakTopics='+encodeURIComponent(topic.name);
        return '<li><div class="weak-topic-row">'+
          '<button type="button" data-weak-topic="'+escape(topic.id)+'" aria-expanded="false" aria-controls="weak-concepts-'+escape(topic.id)+'"><bdi>'+escape(topic.name)+'</bdi><span aria-hidden="true">›</span>'+
          (unfinished?'<small>'+topic.missed.length+' missed</small>':'')+'</button>'+
          '<div class="weak-topic-actions"><a class="weak-topic-practice" href="'+escape(practice)+'">'+(unfinished?'Resume practice':'Practise '+topic.missed.length+' missed')+'</a>'+
          (unfinished&&topic.missed.length?'<a class="weak-restart" href="'+escape(practice+'&weakRestart=1')+'">Start over</a>':'')+'</div></div>'+
          '<div id="weak-concepts-'+escape(topic.id)+'" class="weak-topic-concepts" hidden>'+
          (cards.length?cards.map(({card,ids})=>'<a href="?chapter=bank&amp;concept='+encodeURIComponent(card.id)+'"><bdi>'+escape(card.title)+'</bdi><small>'+ids.size+' missed</small></a>').join(''):'<p class="meta">No linked concepts for these misses.</p>')+'</div></li>';
      }).join('')+'</ul>';
      host.onclick=event=>{
        const button=event.target.closest('[data-weak-topic]');
        if(!button)return;
        const list=document.getElementById(button.getAttribute('aria-controls'));
        list.hidden=!list.hidden;
        button.setAttribute('aria-expanded',String(!list.hidden));
      };
    }catch{if(host.isConnected)host.innerHTML=heading+'<p role="alert">Weak spots unavailable.</p>';}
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
      ? '<a class="mistake-redo-link primary" href="' + escape(redoHref) + '">Practise '+questionCountLabel(card.questions.length)+'</a>'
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
