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

  // Only the card's question links and practice set share this filter. Keep
  // the teaching, source passages and the open Sources fold in place.
  function cardQuestions(footer, card) {
    const rows = card.questions || [];
    if (!rows.length) return;
    const links = footer.querySelector('.mistake-foot-questions');
    const action = document.createElement('a'), empty = document.createElement('p');
    action.className = 'mistake-redo-link primary';
    empty.className = 'meta';
    empty.setAttribute('role', 'status');
    empty.textContent = 'No unanswered questions on this card.';
    const state = {unansweredOnly: rows.length > 1 && history.state?.unansweredConcept === card.id};
    function draw() {
      const visible = HazzardMCQ.pick('menu', {rows, unansweredOnly:state.unansweredOnly});
      const ids = visible.map(q => normId(q.id));
      links.innerHTML = visible.map((q, i) =>
        '<a data-standalone-link href="?chapter=bank&amp;q=' + encodeURIComponent(ids[i]) + '">' + escape(q.label || q.id) + '</a>'
      ).join('');
      links.hidden = !ids.length;
      if (ids.length) {
        action.href = HazzardMCQ.sessionURL(ids)+'&retry=1&weakConcept='+encodeURIComponent(card.title);
        action.textContent = 'Practice ' + questionCountLabel(ids.length);
        empty.replaceWith(action);
      } else {
        action.replaceWith(empty);
      }
    }
    footer.prepend(action);
    if (rows.length > 1) footer.prepend(HazzardMCQ.unansweredToggle(state, () => {
      HazzardScreenResume.keep({unansweredConcept:state.unansweredOnly ? card.id : null});
      draw();
    }));
    draw();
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
    const drawn=HazzardMCQ.pick('set',{rows:ids.map(id=>({id})),redo:true}).ids;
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
  // A topic's practice set: the set still open from an earlier visit, else its open misses and saves. Its Weak spots row
  // and the Next weak spot of a finished set open it.
  function topicPractice(topic,{kind,track},sessions=savedPractice()){
    const key=topic.id+':'+kind+':'+track,open=sessions[key]?.ids.length&&!sessions[key].finished;
    const ids=open?sessions[key].ids:topic.missed;
    return ids.length?HazzardMCQ.sessionURL(ids)+'&retry=1&weakTopic='+encodeURIComponent(key)+'&weakTopics='+encodeURIComponent(topic.name):'';
  }
  // After a topic (or the weak-topic mix, no topic): the next one down Weak spots with questions left, and the topic's Summary.
  async function afterTopic(id=''){
    await HazzardLoadScript('js/stats.js');
    const {rows,topics,choice}=await HazzardStats.weakSpots(),at=rows.findIndex(row=>row.id===id),topic=topics.find(row=>row.id===id);
    const next=[...rows.slice(at+1),...rows.slice(0,Math.max(0,at))].find(row=>topicPractice(row,choice));
    return {next:next?{label:'Next weak spot: '+next.name,href:topicPractice(next,choice)}:null,
      summary:topic?{href:HazzardStats.summaryURL(topic)}:null};
  }

  // Weak spots: the rows Progress ranks under Weakest first (the shared pool, count and row); each opens the topic's
  // first-try misses still open, drawn as Redo these (weakSession).
  async function renderList(host){
    host.innerHTML='<p role="status">Loading…</p>';
    try{
      const [data,first]=await Promise.all([load(),HazzardStats.weakSpots()]);
      if(!host.isConnected)return;
      const sessions=savedPractice(),opened=new Set((HazzardScreenResume.get('weak-spots')||{}).opened||[]);
      const results=document.createElement('div');
      function remember(){HazzardScreenResume.set('weak-spots',{opened:[...opened]});}
      function concepts(ids){
        const missed=new Set(ids),groups=new Map();
        for(const card of data.cards){
          const linked=card.questions.map(q=>normId(q.id)).filter(id=>missed.has(id));
          if(!linked.length)continue;
          const title=card.lang+'|'+card.title.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
          if(!groups.has(title))groups.set(title,{card,ids:new Set()});
          for(const id of linked)groups.get(title).ids.add(id);
        }
        return [...groups.values()].filter(group=>group.ids.size>=2)
          .sort((a,b)=>a.card.lang.localeCompare(b.card.lang)||b.ids.size-a.ids.size||a.card.title.localeCompare(b.card.title));
      }
      function draw({rows,topics,choice}){
        const scope=topic=>topic.id+':'+choice.kind+':'+choice.track;
        const items=rows.map(topic=>{
          const href=topicPractice(topic,choice,sessions)||HazzardMCQ.setURL(topic.ids,topic.name);
          const cards=concepts(topic.misses);
          return '<div class="weak-topic">'+HazzardStats.topicRow(topic,href,{saves:true})+
            (cards.length?'<details class="weak-concepts" data-weak-topic="'+escape(topic.id)+'"'+(opened.has(topic.id)?' open':'')+'><summary>Concept cards · '+cards.length+'</summary><ul class="directory-list">'+
              cards.map(({card,ids})=>'<li class="question-list-entry"><a class="directory-question" href="?chapter=bank&amp;concept='+encodeURIComponent(card.id)+'"><bdi dir="auto" lang="'+escape(card.lang)+'">'+escape(card.title)+'</bdi><small>'+ids.size+' missed</small></a></li>').join('')+'</ul></details>':'')+'</div>';
        });
        const shown=new Set(rows.map(scope));
        const continuing=Object.entries(sessions).filter(([key,session])=>session.ids.length&&!session.finished&&!shown.has(key)).map(([key,session])=>{
          const [id,kind,track]=key.split(':'),topic=topics.find(topic=>topic.id===id);
          return topic?'<li class="question-list-entry"><a class="directory-question" href="'+escape(topicPractice(topic,{kind,track},sessions))+'"><bdi>'+escape(topic.name)+'</bdi><small>Resume</small></a></li>':'';
        }).filter(Boolean);
        results.innerHTML=(items.length?items.join(''):
          '<section class="practice-card weak-empty"><p>No topic has '+HazzardStats.MIN_FIRST_TRY+' answers in these questions yet.</p><a href="?chapter=bank&amp;browse=1">Browse questions</a></section>')+
          (continuing.length?'<h2>Practice in progress</h2><ul class="directory-list">'+continuing.join('')+'</ul>':'');
      }
      host.replaceChildren(HazzardStats.poolControl(first.all,async()=>{
        const next=await HazzardStats.weakSpots();if(host.isConnected)draw(next);
      }),results);
      results.addEventListener('toggle',event=>{
        const fold=event.target.closest?.('[data-weak-topic]');if(!fold)return;
        if(fold.open)opened.add(fold.dataset.weakTopic);else opened.delete(fold.dataset.weakTopic);
        remember();
      },true);
      draw(first);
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

    const questions = card.questions?.length ? '<p class="mistake-foot-questions" dir="ltr"></p>' : '';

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
        '<footer class="mistake-foot" dir="ltr">'+(passages||questions?'<details class="mistake-sources"><summary>Sources</summary>'+
          (passages?'<ul>'+passages+'</ul>':'')+questions+'</details>':'')+'</footer>'+
      '</article>' +
    '</div>';
    cardQuestions(host.querySelector('.mistake-foot'), card);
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

  return { load, forQuestion, cachedForQuestion, savedPractice, weakSession, updatePractice, afterTopic, renderList, renderCard };
})();
