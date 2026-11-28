/* Last-week cram: one read-only page built from data the reader already has —
   missed official questions, the error log, Israeli law cards and each study page's Key numbers. */
window.HazzardCram = (() => {
  const esc = s => String(s).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
  let numbersPromise = null, lawPromise = null, ticket = 0;
  const text = path => fetch(path).then(r => { if (!r.ok) throw Error('unavailable'); return r.text(); });
  const json = path => fetch(path).then(r => { if (!r.ok) throw Error('unavailable'); return r.json(); });
  function keyNumbers() {
    return numbersPromise ||= json('manifest.json').then(async manifest => {
      const titles = new Map(manifest.chapters.filter(c => c.kind === 'chapter').map(c => [String(c.number), c.title]));
      const studies = new Map(manifest.chapters.filter(c => c.kind === 'study').map(c => [String(c.number), c.file]));
      const order = (manifest.examYieldOrder || []).map(String).filter(id => studies.has(id + 's'));
      const out = [];
      for (let i = 0; i < order.length; i += 8) {
        const batch = await Promise.all(order.slice(i, i + 8).map(id => text('chapters/' + studies.get(id + 's')).then(md => {
          const m = md.replace(/\r\n/g, '\n').match(/^## Key numbers[ \t]*\n([\s\S]*?)(?=^## |(?![\s\S]))/m);
          return m && m[1].trim() ? {id, title: titles.get(id) || 'Chapter ' + id, md: m[1].trim()} : null;
        }).catch(() => null)));
        out.push(...batch.filter(Boolean));
      }
      return out;
    }).catch(error => { numbersPromise = null; throw error; });
  }
  function lawCards() {
    return lawPromise ||= json('data/law-cards.json').then(data => data.cards.filter(c => !/^ima-/.test(c.id))).catch(error => { lawPromise = null; throw error; });
  }
  function section(title, body, id) { return '<section class="cram-section" id="cram-' + id + '"><h2>' + title + '</h2>' + body + '</section>'; }
  async function render(pane) {
    const mine = ++ticket, body = pane.querySelector('#cramBody'), countdown = pane.querySelector('#cramCountdown');
    const left = HazzardPlan.daysLeft();
    countdown.hidden = !left;
    if (left) countdown.textContent = 'Exam in ' + left + (left === 1 ? ' day' : ' days') + '.';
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
    lawCards().then(cards => {
      if (mine !== ticket) return;
      body.querySelector('#cramLawStatus').remove();
      body.querySelector('#cramLaw').innerHTML = cards.map(c => '<details class="cram-card"><summary dir="auto">' + esc(c.title) + '</summary><ul>' + c.bullets.map(b => '<li dir="auto">' + esc(b) + '</li>').join('') + '</ul></details>').join('');
    }).catch(() => { if (mine === ticket) body.querySelector('#cramLawStatus').textContent = 'Law cards could not load. Reconnect and open again.'; });
    keyNumbers().then(list => {
      if (mine !== ticket) return;
      body.querySelector('#cramNumbersStatus').textContent = list.length + ' chapters, in exam-yield order.';
      body.querySelector('#cramNumbers').innerHTML = list.map(c => '<details class="cram-card" data-cram-chapter="' + c.id + '"><summary>' + esc(c.id + ' · ' + c.title) + '</summary><div class="cram-numbers">' + window.marked.parse(c.md) + '<p><a data-standalone-link href="?chapter=' + c.id + 's">Open the study page</a></p></div></details>').join('');
    }).catch(() => { if (mine === ticket) body.querySelector('#cramNumbersStatus').textContent = 'Study pages could not load. Reconnect and open again.'; });
  }
  return {render};
})();
