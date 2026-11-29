/* Last-week cram: one read-only page built from data the reader already has —
   missed official questions, the error log, Israeli law cards and each study page's Key numbers. */
window.HazzardCram = (() => {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  let numbersPromise = null, lawPromise = null, ticket = 0;
  const text = path => fetch(path).then(r => { if (!r.ok) throw Error('unavailable'); return r.text(); });
  const json = path => fetch(path).then(r => { if (!r.ok) throw Error('unavailable'); return r.json(); });
  function normalizeNumbers(raw) {
    const arr = Array.isArray(raw) ? raw : Array.isArray(raw?.chapters) ? raw.chapters : Array.isArray(raw?.items) ? raw.items : null;
    if (!arr) throw Error('invalid');
    return arr.map(c => ({
      id: String(c.id ?? c.chapter ?? c.number ?? '').replace(/s$/, ''),
      title: c.title || ('Chapter ' + String(c.id ?? c.chapter ?? '')),
      md: c.md ?? c.markdown ?? c.body ?? '',
      html: c.html ?? ''
    })).filter(c => c.id && (c.md || c.html));
  }
  function keyNumbers() {
    return numbersPromise ||= json('data/cram-key-numbers.json').then(normalizeNumbers).catch(() =>
      json('manifest.json').then(async manifest => {
        const titles = new Map(manifest.chapters.filter(c => c.kind === 'chapter').map(c => [String(c.number), c.title]));
        const studies = new Map(manifest.chapters.filter(c => c.kind === 'study').map(c => [String(c.number), c.file]));
        const order = (manifest.examYieldOrder || []).map(String).filter(id => studies.has(id + 's'));
        const out = [];
        for (let i = 0; i < order.length; i += 8) {
          const batch = await Promise.all(order.slice(i, i + 8).map(id => text('chapters/' + studies.get(id + 's')).then(md => {
            const m = md.replace(/\r\n/g, '\n').match(/^## Key numbers[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
            return m && m[1].trim() ? {id, title: titles.get(id) || 'Chapter ' + id, md: m[1].trim(), html: ''} : null;
          }).catch(() => null)));
          out.push(...batch.filter(Boolean));
        }
        return out;
      })
    ).catch(error => { numbersPromise = null; throw error; });
  }
  function lawCards() {
    return lawPromise ||= Promise.all([
      json('data/law-cards.json'),
      json('data/law-card-layout.json').catch(() => ({}))
    ]).then(([data, layout]) => ({
      cards: data.cards.filter(c => !/^ima-/.test(c.id)),
      layout: layout || {}
    })).catch(error => { lawPromise = null; throw error; });
  }
  function formatLawInline(node, value, layout) {
    const runs = layout?.[value];
    const heCount = (value.match(/[\u05d0-\u05ea]/g) || []).length;
    const enCount = (value.match(/[A-Za-z]/g) || []).length;
    const baseEn = runs?.[2] === 'en' || enCount > heCount;
    if (baseEn) {
      node.dir = 'ltr';
      node.lang = 'en';
      node.append(document.createTextNode(value));
      for (const child of [...node.childNodes]) {
        if (child.nodeType !== Node.TEXT_NODE) continue;
        const pieces = child.data.split(/([\u0590-\u05ff]+(?:[ \t־’'"״׳-]+[\u0590-\u05ff]+)*)/gu);
        if (pieces.length === 1) continue;
        const frag = document.createDocumentFragment();
        pieces.forEach((part, i) => {
          if (i % 2) { const bdi = document.createElement('bdi'); bdi.dir = 'rtl'; bdi.lang = 'he'; bdi.textContent = part; frag.append(bdi); }
          else frag.append(part);
        });
        child.replaceWith(frag);
      }
      window.HazzardChapterContent?.formatHebrewReferences?.(node);
      window.HazzardLawCards?.isolateLocators?.(node);
      return;
    }
    if (heCount > 0) { node.dir = 'rtl'; node.lang = 'he'; }
    if (runs?.[1]) {
      runs[1].forEach((part, i) => {
        if (!part) return;
        if (!(i % 2)) { node.append(document.createTextNode(part)); return; }
        const bdi = document.createElement('bdi'); bdi.dir = 'ltr';
        if (/[A-Za-z]/.test(part)) bdi.lang = 'en';
        bdi.textContent = part; node.append(bdi);
      });
    } else {
      node.append(document.createTextNode(value));
    }
    if (heCount > 0) window.HazzardChapterContent?.formatHebrewReferences?.(node);
    window.HazzardLawCards?.isolateLocators?.(node);
  }
  function renderLawCards(host, cards, layout) {
    const frag = document.createDocumentFragment();
    for (const c of cards) {
      const details = document.createElement('details'); details.className = 'cram-card';
      const summary = document.createElement('summary');
      const titleBdi = document.createElement('bdi'); titleBdi.dir = 'auto';
      titleBdi.textContent = c.title;
      window.HazzardChapterContent?.formatHebrewReferences?.(titleBdi);
      window.HazzardLawCards?.isolateLocators?.(titleBdi);
      summary.append(titleBdi);
      const ul = document.createElement('ul');
      let rtlCount = 0;
      for (const raw of c.bullets) {
        if (!String(raw || '').trim()) continue;
        const li = document.createElement('li');
        const parts = String(raw).split(/(<cite class="study-locator">[^<]+<\/cite>)/g);
        for (const part of parts) {
          if (!part) continue;
          if (part.startsWith('<cite class="study-locator">')) {
            const cite = document.createElement('cite'); cite.className = 'study-locator';
            formatLawInline(cite, part.slice('<cite class="study-locator">'.length, -'</cite>'.length), layout);
            li.append(cite);
          } else {
            formatLawInline(li, part, layout);
          }
        }
        if (li.dir === 'rtl') rtlCount++;
        ul.append(li);
      }
      if (ul.childElementCount > 0 && rtlCount === ul.childElementCount) ul.dir = 'rtl';
      else ul.dir = 'ltr';
      details.append(summary, ul);
      frag.append(details);
    }
    host.replaceChildren(frag);
  }
  function parseNumbersMarkdown(md) {
    const prepared = String(md || '').replace(/(?<![\\*])\*\*(?![\s*])([^*\n]*?\S)(?<![\\*])\*\*(?!\*)/g, (_, t) => '<strong>' + t.replace(/~/g, '&#126;') + '</strong>');
    return window.marked.parse(prepared);
  }
  function section(title, body, id) { return '<section class="cram-section" id="cram-' + id + '"><h2>' + title + '</h2>' + body + '</section>'; }
  async function render(pane) {
    const mine = ++ticket, body = pane.querySelector('#cramBody'), countdown = pane.querySelector('#cramCountdown');
    const left = HazzardPlan.daysLeft();
    countdown.hidden = left === null;
    if (left !== null) countdown.textContent = left === 0 ? 'Exam is today.' : 'Exam in ' + left + (left === 1 ? ' day' : ' days') + '.';
    const tags = new Map(HazzardPlan.TAGS), errors = HazzardPlan.errors();
    const errorList = errors.length ? '<ul class="rows cram-errors">' + errors.map(e => '<li><a href="?chapter=bank&amp;q=' + encodeURIComponent(e.id) + '"><span dir="auto">' + esc(e.rule || 'No rule written') + '</span><small>' + esc(tags.get(e.tag) || 'Not tagged') + '</small></a></li>').join('') + '</ul>' : '<p class="meta">Empty. After a wrong or unsure answer, tap why you missed it and write the rule.</p>';
    body.innerHTML = section('Official questions you missed', '<p class="meta" id="cramMissed">Counting…</p>', 'missed') +
      section('Your error log', errorList, 'errors') +
      section('Israeli law', '<p class="meta" id="cramLawStatus">Loading…</p><div id="cramLaw"></div>', 'law') +
      section('Key numbers by chapter', '<p class="meta" id="cramNumbersStatus">Loading…</p><div id="cramNumbers"></div>', 'numbers');
    HazzardStats.officialMissedIds().then(ids => {
      if (mine !== ticket) return;
      const el = body.querySelector('#cramMissed');
      el.outerHTML = ids.length ? '<p><a class="primary" href="?chapter=bank&amp;statsFilter=official-misses#missed">Practice ' + ids.length + ' missed official questions</a></p>' : '<p class="meta">None missed so far.</p>';
    }).catch(() => { if (mine === ticket) body.querySelector('#cramMissed').textContent = 'The question record could not be read.'; });
    lawCards().then(({cards, layout}) => {
      if (mine !== ticket) return;
      body.querySelector('#cramLawStatus').remove();
      renderLawCards(body.querySelector('#cramLaw'), cards, layout);
    }).catch(() => { if (mine === ticket) body.querySelector('#cramLawStatus').textContent = 'Law cards could not load. Reconnect and open again.'; });
    keyNumbers().then(list => {
      if (mine !== ticket) return;
      body.querySelector('#cramNumbersStatus').textContent = list.length + ' chapters, in exam-yield order.';
      const numbersHost = body.querySelector('#cramNumbers');
      const byId = new Map(list.map(c => [String(c.id), c]));
      numbersHost.innerHTML = list.map(c => '<details class="cram-card" data-cram-chapter="' + esc(c.id) + '"><summary>' + esc(c.id + ' · ' + c.title) + '</summary><div class="cram-numbers"></div></details>').join('');
      numbersHost.addEventListener('toggle', event => {
        const d = event.target;
        if (!d.open || !d.matches?.('details[data-cram-chapter]')) return;
        const slot = d.querySelector('.cram-numbers');
        if (!slot || slot.dataset.rendered) return;
        const c = byId.get(d.dataset.cramChapter);
        if (!c) return;
        slot.dataset.rendered = '1';
        slot.innerHTML = (c.html || parseNumbersMarkdown(c.md)) + '<p><a data-standalone-link href="?chapter=' + encodeURIComponent(c.id + 's') + '">Open the study page</a></p>';
      }, true);
    }).catch(() => { if (mine === ticket) body.querySelector('#cramNumbersStatus').textContent = 'Study pages could not load. Reconnect and open again.'; });
  }
  return {render};
})();
