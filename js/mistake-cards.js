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
    if (window.HazzardMCQ?.sessionURL) {
      return HazzardMCQ.sessionURL(ids) + '&retry=1';
    }
    return '?chapter=bank&session=' + ids.map(encodeURIComponent).join(',') + '&retry=1';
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

  async function weakSpots(){
      const [data,catalog]=await Promise.all([load(),HazzardStudyHome.catalog()]);
      const byId=new Map(catalog.map(q=>[normId(q.id),q])),answers=HazzardMCQ.readStore().answers;
      if(Object.values(answers).filter(a=>a.checked).length<20)return [];
      const concepts=new Map();
      for(const card of data.cards){
        const key=card.lang+'|'+card.title.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
        let group=concepts.get(key);
        if(!group){
          group={title:card.title,card,questions:new Set(),tried:0,count:0};
          concepts.set(key,group);
        }
        for(const item of card.questions){
          const id=normId(item.id),q=byId.get(id);
          if(group.questions.has(id)||!q||q.retired||HazzardMCQ.bad(id)||HazzardMCQ.excluded(id))continue;
          const answer=HazzardChanged.priorAnswer(q,answers[id]);
          const missed=answer?.checked&&!q.accepted.includes(answer.selected);
          if(answer?.checked)group.tried++;
          if(missed)group.count++;
          group.questions.add(id);
        }
      }
      return [...concepts.values()].filter(g=>g.count).sort((a,b)=>b.count/b.tried-a.count/a.tried||b.count-a.count||a.title.localeCompare(b.title));
  }

  async function renderList(host){
    const heading='<h2>Weak spots</h2>';
    host.innerHTML=heading+'<p role="status">Loading…</p>';
    try{
      const rows=await weakSpots();
      if(!host.isConnected)return;
      host.innerHTML=heading+(rows.length?'<ul class="weak-card-list">'+rows.map(({card,title,count})=>{
        const words=title.trim().split(/\s+/);
        const name=words.slice(0,6).join(' ')+(words.length>6?'…':'');
        return '<li><a href="?chapter=bank&amp;concept='+encodeURIComponent(card.id)+'"><bdi>'+escape(name)+'</bdi><small>'+count+' missed</small><span>Open</span></a></li>';
      }).join('')+'</ul>':'<p class="meta">No weak spots yet.</p>');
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
        links.push('<a data-card-passage href="'+escape(url.href)+'">'+escape(passage.label)+'</a>');
      }
    }
    return [...groups].map(([chapter,pages])=>'Hazzard Ch. '+chapter+' · '+(pages.size===1?'p. ':'pp. ')+
      [...pages].sort(([a],[b])=>a-b).map(([page,href])=>'<a data-card-passage href="'+escape(href)+'">'+page+'</a>').join(', ')
    ).concat(links).map(link=>'<li>'+link+'</li>').join('');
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
          '<a href="?chapter=bank&amp;q=' + encodeURIComponent(normId(q.id)) + '">' + escape(q.label || q.id) + '</a>'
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

  return { load, forQuestion, cachedForQuestion, weakSpots, renderList, renderCard };
})();
