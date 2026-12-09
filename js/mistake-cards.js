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

  function chapterGroupLabel(chapter, chapterTitle) {
    return /^\d+$/.test(String(chapter || ''))
      ? 'Chapter ' + chapter + ' · ' + chapterTitle
      : String(chapterTitle || chapter || '');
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

  async function renderList(host){
    if(!host)return;
    host.innerHTML='<p role="status">Loading weak concepts…</p>';
    try{
      const [data,catalog]=await Promise.all([load(),HazzardStudyHome.catalog()]);
      if(!host.isConnected)return;
      const byId=new Map(catalog.map(q=>[normId(q.id),q])),answers=HazzardMCQ.readStore().answers;
      const concepts=new Map();
      for(const card of data.cards){
        const key=card.lang+'|'+card.title.normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase();
        let group=concepts.get(key);
        if(!group){
          group={title:card.title,cards:new Map(),questions:new Map(),tried:0,count:0};
          concepts.set(key,group);
        }
        group.cards.set(card.id,card);
        for(const item of card.questions){
          const id=normId(item.id),q=byId.get(id);
          if(group.questions.has(id)||!q||q.retired||HazzardMCQ.bad(id)||HazzardMCQ.excluded(id))continue;
          const answer=HazzardChanged.priorAnswer(q,answers[id]);
          const missed=answer?.checked&&!q.accepted.includes(answer.selected);
          if(answer?.checked)group.tried++;
          if(missed)group.count++;
          group.questions.set(id,{label:item.label||HazzardMCQ.sourceLabel(q),missed});
        }
      }
      const rows=[...concepts.values()].filter(g=>g.count).sort((a,b)=>b.count/b.tried-a.count/a.tried||b.count-a.count||a.title.localeCompare(b.title));
      const content=list=>list.map(group=>{
        const questions=[...group.questions].map(([id,item])=>'<li><a href="?chapter=bank&amp;q='+encodeURIComponent(id)+'" dir="auto">'+escape(item.label)+'</a>'+(item.missed?' <small>· Missed</small>':'')+'</li>').join('');
        const cards=[...group.cards.values()].map((card,i)=>'<a class="weak-concept-detail" href="?chapter=bank&amp;concept='+encodeURIComponent(card.id)+'">Review concept'+(group.cards.size>1?' ('+(i+1)+')':'')+'</a>').join(' ');
        return '<li><details class="weak-concept-group"><summary><span dir="auto">'+escape(group.title)+'</span> <small>'+group.count+' missed</small></summary><ul>'+questions+'</ul>'+cards+'</details></li>';
      }).join('');
      host.innerHTML='<div class="weak-concepts-page"><h1 class="practice-sr-title">Weak concepts</h1>'+(rows.length?'<ul class="weak-card-list">'+content(rows.slice(0,10))+'</ul>'+(rows.length>10?'<details><summary>Show all ('+rows.length+')</summary><ul class="weak-card-list">'+content(rows.slice(10))+'</ul></details>':''):'<div class="practice-empty"><h2>No weak concepts yet</h2><p class="meta">Answer a few questions to see what to practise here.</p><div class="practice-result-actions"><a href="?chapter=bank&amp;review=1&amp;today=1">Start today’s questions</a></div></div>')+'</div>';
    }catch{if(host.isConnected)host.innerHTML='<p role="alert">Weak concepts unavailable.</p>';}
  }

  function renderCardInto(host, data, cardId) {
    const card = data.byId.get(cardId);
    if (!card) {
      host.innerHTML = '<div class="weak-concepts-page">' +
        '<nav class="mistake-card-nav" dir="ltr"><a href="?chapter=bank&amp;concepts=1">← Weak concepts</a></nav>' +
        '<p class="meta">This weak-concept card could not be found.</p>' +
      '</div>';
      return;
    }
    const isHe = card.lang === 'he';
    const dir = isHe ? 'rtl' : 'ltr';
    const lang = isHe ? 'he' : 'en';
    const ruleLabel = isHe ? 'הכלל המכריע' : 'Deciding rule';
    const trapLabel = isHe ? 'המלכודת' : 'The trap';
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

    const passages = Array.isArray(card.passages) && card.passages.length
      ? '<p class="mistake-foot-passages">' + card.passages.map(p =>
          '<a class="mistake-passage-link" data-card-passage href="' + escape(ensureExamBack(p.href)) + '">' + escape(p.label) + '</a>'
        ).join(' · ') + '</p>'
      : '';

    const questions = Array.isArray(card.questions) && card.questions.length
      ? '<p class="mistake-foot-questions" dir="ltr">' + card.questions.map(q =>
          '<a href="?chapter=bank&amp;q=' + encodeURIComponent(normId(q.id)) + '">' + escape(q.label || q.id) + '</a>'
        ).join(' · ') + '</p>'
      : '';

    const redoRow = redoHref
      ? '<p class="mistake-redo-row" dir="ltr"><a class="mistake-redo-link" href="' + escape(redoHref) + '">Redo these questions</a></p>'
      : '';

    host.innerHTML = '<div class="weak-concepts-page">' +
      '<nav class="mistake-card-nav" dir="ltr"><a href="?chapter=bank&amp;concepts=1">← Weak concepts</a></nav>' +
      '<article class="mistake-card" dir="' + dir + '" lang="' + lang + '">' +
        '<h1 class="mistake-title">' + escape(card.title) + '</h1>' +
        '<p class="mistake-concept">' + escape(card.concept) + '</p>' +
        '<section class="mistake-rule">' +
          '<h2 class="mistake-label">' + escape(ruleLabel) + '</h2>' +
          ruleBody +
        '</section>' +
        '<section class="mistake-trap">' +
          '<h2 class="mistake-label">' + escape(trapLabel) + '</h2>' +
          '<p>' + escape(card.trap) + '</p>' +
        '</section>' +
        (passages || questions || redoRow
          ? '<footer class="mistake-foot">' + passages + questions + redoRow + '</footer>'
          : '') +
      '</article>' +
    '</div>';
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

  async function topForMisses(missedIds, catalogItems) {
    const missedSet = new Set();
    for (const id of (missedIds || [])) {
      if (id) missedSet.add(normId(id));
    }
    if (!missedSet.size) return null;
    const data = await load();
    const cards = data.cards || [];
    if (!cards.length) return null;

    let bestCard = null;
    let bestHits = 0;
    for (const card of cards) {
      const qs = card.questions || [];
      let hits = 0;
      for (const q of qs) {
        if (q?.id && missedSet.has(normId(q.id))) hits++;
      }
      if (hits > 0 && (
        hits > bestHits ||
        (hits === bestHits && qs.length > (bestCard?.questions?.length || 0))
      )) {
        bestCard = card;
        bestHits = hits;
      }
    }
    if (bestCard) return { card: bestCard, hits: bestHits };

    const byId = new Map();
    for (const item of (catalogItems || [])) {
      if (item?.id) byId.set(normId(item.id), item);
    }
    const chapterMisses = new Map();
    for (const id of missedSet) {
      const q = byId.get(id);
      if (q?.chapter == null || q.chapter === '') continue;
      const ch = String(q.chapter);
      chapterMisses.set(ch, (chapterMisses.get(ch) || 0) + 1);
    }
    if (!chapterMisses.size) return null;

    const rankedChapters = [...chapterMisses.entries()].sort((a, b) => b[1] - a[1]);
    for (const [ch] of rankedChapters) {
      const matching = cards
        .filter(c => String(c.chapter) === ch)
        .sort((a, b) => (b.questions?.length || 0) - (a.questions?.length || 0));
      if (matching.length) return { card: matching[0], hits: 0 };
    }
    return null;
  }

  return { load, forQuestion, cachedForQuestion, renderList, renderCard, topForMisses };
})();
