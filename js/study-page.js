/* Study disclosures preserve the printed order of headings and text. */
window.HazzardStudyPage = (() => {
  const repeats = new WeakMap();
  const normalize = text => text.replace(/\s+/g, ' ').trim();
  const generated = '[data-reader-metadata]';
  function sourceText(node) {
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT, {
      acceptNode(text) {
        return text.parentElement.closest(generated) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
      }
    });
    let text = '', part;
    while ((part = walker.nextNode())) text += part.data;
    return normalize(text);
  }

  function family(text) {
    if (/^(?:what (?:the )?exams? asked|(?:\d{4} )?exam questions?|past[- ](?:paper|exam) questions?)\b/i.test(text)) return 'exams';
    if (/^exam traps?\b/i.test(text)) return 'traps';
    if (/^(?:recall|(?:chapter |self[- ])?drill|\u05ea\u05e8\u05d2\u05d5\u05dc)(?:\s|$|[:—–-])/i.test(text)) return 'recall';
    if (/^(?:israeli? context|in israel)\b/i.test(text)) return 'israel';
    if (/^(?:summary|\u05e1\u05d9\u05db\u05d5\u05dd)$/i.test(text)) return 'summary';
    return null;
  }

  // Some older notes place the printed rule and the labelled update in one
  // list item, occasionally split by the user's highlight markup. Keep every
  // fragment in its original mark unit, including the first piece of text.
  function practiceDisclosure(){
    const details=document.createElement('details'), summary=document.createElement('summary');
    details.className='study-current-practice';details.open=true;
    summary.dataset.readerMetadata='study-heading';
    summary.textContent='Current practice';
    details.append(summary);
    return details;
  }
  function foldInline(paragraph,label,register){
    const walker=document.createTreeWalker(paragraph,NodeFilter.SHOW_TEXT);
    const start=paragraph.textContent.search(label);
    let offset=0,node;
    while(node=walker.nextNode()){
      if(offset+node.length<=start){offset+=node.length;continue;}
      const range=document.createRange();
      range.setStart(node,start-offset);range.setEnd(paragraph,paragraph.childNodes.length);
      const suffix=range.extractContents(),details=practiceDisclosure();
      details.append(suffix);paragraph.append(details);
      // extractContents clones an inline ancestor only when the cut divides it.
      // Both halves continue to belong to the same saved sentence.
      for(const part of details.querySelectorAll('span[data-unit]'))register(part);
      return;
    }
  }

  function hideLeadingLabel(container,pattern){
    const walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT);
    const nodes=[];let total='';
    while(walker.nextNode()){
      const n=walker.currentNode;
      if(n.parentElement.closest(generated+',summary'))continue;
      nodes.push({n,start:total.length,end:total.length+n.data.length});
      total+=n.data;
    }
    const match=pattern.exec(total);
    if(!match)return null;
    const end=match.index+match[0].length;
    for(const {n,start,end:nodeEnd} of nodes){
      if(end<=start||match.index>=nodeEnd)continue;
      const from=Math.max(0,match.index-start),to=Math.min(n.length,end-start);
      if(to<n.length)n.splitText(to);
      const target=from?n.splitText(from):n;
      const span=document.createElement('span');span.className='sr-only';span.dataset.practicePrefix='';
      target.before(span);span.append(target);
    }
    return match[0].replace(/[:.\s]+$/,'').trim();
  }

  function foldPractice(copy,register) {
    const prefixRe=/^\s*(?:current practice(?:\s*\(not the book\)|\s*[—–-]\s*[^:\n]+)?|current guidance(?:\s*\(separate from the book\))?|current clinical distinction)\s*[:.]\s*/i;
    if(structured(copy)){
      for(const note of copy.querySelectorAll('.note')){
        if(note.closest('.study-current-practice'))continue;
        const firstP=note.querySelector(':scope > p');
        const title=firstP&&[...firstP.querySelectorAll(':scope > strong, :scope > span > strong')].find(s=>!s.closest(generated));
        if(title&&/^Current (?:practice|guidance|clinical distinction)(?:\s*\([^)]+\)|\s*[—–-]\s*[^:\n]+)?\s*[:.]/i.test(title.textContent.trim())){
          const details=practiceDisclosure();
          details.firstElementChild.textContent=title.textContent.trim().replace(/[:.\s]+$/,'');
          title.hidden=true;note.before(details);details.append(note);
          continue;
        }
        if(firstP&&prefixRe.test(sourceText(firstP))){
          const details=practiceDisclosure();
          hideLeadingLabel(firstP,prefixRe);
          note.before(details);details.append(note);
        }
      }
      return;
    }
    const labelled = /(?:current practice\s*\(not the book\)|current guidance\s*\(separate from the book\)|current clinical distinction)\s*[:.]/i;
    for (const paragraph of copy.querySelectorAll('p,li')) {
      if (paragraph.closest(generated + ',summary,.study-current-practice,.study-inline-body') || paragraph.querySelector('p,li')) continue;
      const text = sourceText(paragraph), inCallout = paragraph.parentElement.matches('.note,blockquote');
      const at = inCallout && prefixRe.test(text) ? 0 : text.search(labelled);
      if (at < 0) continue;
      if (at > 0) { foldInline(paragraph, labelled, register); continue; }
      const note = inCallout && paragraph.parentElement.childElementCount === 1 ? paragraph.parentElement : paragraph;
      const details = practiceDisclosure();
      if (note.tagName === 'LI') {
        details.append(...note.childNodes);
        note.append(details);
        hideLeadingLabel(details,prefixRe);
      } else {
        note.before(details);
        details.append(note);
        hideLeadingLabel(note,prefixRe);
      }
    }
  }

  function signature(node) {
    // Never conflate similar doses, different printed pages or distinct answer
    // keys. Source destinations and image URLs are part of the identity.
    const links = [...node.querySelectorAll('a[href],img')].filter(n => !n.closest(generated))
      .map(n => n.getAttribute('href') ?? n.dataset.src ?? n.getAttribute('src'));
    return JSON.stringify([sourceText(node), links]);
  }

  function mergeRepeats(copy) {
    const seen = new Map();
    for (const node of copy.querySelectorAll('.study-group p, .study-group li')) {
      if (node.hidden || !node.closest('.study-group') || node.closest(generated)) continue;
      if (node.closest('.study-current-practice,.drill-q,table') || node.querySelector('p,li,details,button,input')) continue;
      const text = sourceText(node);
      if (text.length < 32 && !node.querySelector('a[href]')) continue;
      const kind = node.closest('.study-group').dataset.studyGroup;
      const key = kind + ':' + signature(node);
      const first = seen.get(key);
      if (!first) { seen.set(key, node); continue; }
      const set = repeats.get(first) || {shown:first, items:[first]};
      set.items.push(node); repeats.set(first, set); repeats.set(node, set);
      // A preexisting saved mark takes precedence over an unmarked twin.
      if (node.querySelector('[data-marked]') && !set.shown.querySelector('[data-marked]')) {
        set.shown.hidden = true; set.shown = node;
      } else node.hidden = true;

    }
  }

  function reveal(target) {
    const raw = target instanceof Range ? target.startContainer : target;
    const el = raw?.nodeType === Node.TEXT_NODE ? raw.parentElement : raw;
    const references=el?.closest?.('details.read-references,details.read-editorial-notes');
    if(references)references.open=true;
    const question=el?.closest?.('.read-inline-question');
    if(question){
      if(question.dataset.integratedExam){
        document.getElementById(question.dataset.integratedExam)?.querySelector('.exam-count-toggle[aria-expanded="false"]')?.click();
      }
      question.open=true;
    }
    if (!el?.closest?.('.study-page')) return target;
    for (let node = el; node && !node.matches('.study-page'); node = node.parentElement) {
      const repeat = repeats.get(node);
      if (repeat && repeat.shown !== node) {
        for (const twin of repeat.items) {
          twin.hidden = twin !== node;
        }
        repeat.shown = node;
      }
      if (node.tagName === 'DETAILS') node.open = true;
    }
    return target;
  }

  function indexBookObjects(copy,chapter) {
    const n=String(chapter);
    if(!/^\d+$/.test(n))return;
    const label=new RegExp('^(?:\\[p\\.\\s*\\d+\\]\\s*)?(table|figure|fig\\.)\\s*('+n+')\\s*[-–—.]\\s*(\\d+[a-z]?)\\b','i');
    const ids=new Set();
    function anchor(node,match){
      if(!match)return;
      const id='book-'+(match[1].toLowerCase()==='table'?'table':'figure')+'-'+match[2]+'-'+match[3].toLowerCase();
      if(ids.has(id)||copy.querySelector('#'+CSS.escape(id)))return;
      ids.add(id);
      if(!node.id){node.id=id;return;}
      const spot=document.createElement('span');spot.id=id;spot.dataset.readerMetadata='book-reference';spot.className='book-reference-target';
      node.before(spot);
    }
    for(const img of copy.querySelectorAll('img')){
      const fig=img.closest('figure')||img,caption=fig.querySelector('figcaption');
      const filename=(img?.dataset.src||img?.getAttribute('src')||'').split('/').pop();
      const match=[img?.alt,caption?.textContent,filename?.replace(/^.*?(table|figure|fig)[_-]?/i,'$1 ').replace(/_/g,'-')].filter(Boolean).map(t=>t.trim().match(label)).find(Boolean);
      anchor(fig,match);
    }
    for(const caption of copy.querySelectorAll('p>strong,p>b')){
      const text=caption.textContent.trim(),match=text.match(label);
      const startsParent=!!caption.parentElement.textContent.trim().match(label);
      if(match&&(/^[^—■]+\s*[—■]/.test(text)||startsParent))anchor(startsParent?caption.parentElement:caption,match);
    }
    for(const el of copy.querySelectorAll('caption,h2,h3,h4,h5,p,dt')){
      if(el.closest('[data-reader-metadata],figure,blockquote,.note'))continue;
      const match=el.textContent.trim().match(label);if(!match)continue;
      const first=el.querySelector('strong,b');
      const table=el.nextElementSibling?.matches('table,.table-wrap,[data-table],.table-open')||el.nextElementSibling?.querySelector('table,img');
      if(el.tagName!=='P'||first?.textContent.trim().match(label)||table)anchor(el,match);
    }
  }

  const wordingByPage=new WeakMap();
  function usesPrior(rule,saved){
    return Object.values(saved.ranges||{}).some(mark=>{
      const quote=normalize(mark.text||'');
      return quote.length>=24 && !rule.current.includes(quote) && rule.prior.includes(quote);
    });
  }
  function prepareWording(copy,saved){
    const rules=[];
    for(const template of copy.querySelectorAll('template[data-study-prior]')){
      const span=copy.querySelector('[data-study-phrase="'+CSS.escape(template.dataset.studyPrior)+'"]');
      if(!span)continue;
      const rule={current:normalize(span.textContent),prior:normalize(template.content.textContent)};
      rule.applied=usesPrior(rule,saved);
      if(rule.applied)span.replaceChildren(template.content.cloneNode(true));
      template.remove();rules.push(rule);
    }
    if(rules.length)wordingByPage.set(copy,rules);
  }
  function needsPriorWording(copy,saved){return wordingByPage.get(copy)?.some(rule=>!rule.applied&&usesPrior(rule,saved))||false;}
  function structured(copy) {
    return !!copy?.querySelector('[data-study-template="2"]');
  }
  function hasNumbers(copy) {
    return !!copy?.querySelector('.study-numbers') ||
      [...(copy?.querySelectorAll(':scope > h2') || [])].some(h => sourceText(h) === 'Key numbers');
  }
  function mountNumbers(copy) {
    const numbers=[...copy.querySelectorAll(':scope > h2')].find(h=>sourceText(h)==='Key numbers');
    if(!numbers)return null;
    const box=document.createElement('details'),summary=document.createElement('summary');box.className='study-numbers';box.id='study-key-numbers';
    numbers.before(box);summary.append(numbers);box.append(summary);
    let next=box.nextElementSibling;
    while(next&&!next.matches('h2,.chapter-nav,.study-group,.study-flashcards,.law-cards,.article-cards,[data-study-flashcards],.memory-aids,#memory-aids,[data-reader-metadata="memory-aids"]')){
      const current=next;next=next.nextElementSibling;
      if(current.matches('.study-current-practice,.note,blockquote,[data-current-practice]'))continue;
      box.append(current);
    }
    for(const cp of [...box.querySelectorAll('.study-current-practice')])box.after(cp);
    // Key numbers sit closed right under the overview. Highlight units were registered
    // before this move, so saved marks keep their ids; reveal() opens the box for a mark.
    const first=[...copy.children].find(el=>el!==box&&el.matches('h2,details.study-group'));
    if(first&&(box.compareDocumentPosition(first)&Node.DOCUMENT_POSITION_PRECEDING))first.before(box);
    return box;
  }
  function mountStructured(copy) {
    copy.classList.add('study-v2');
    const headings=[...copy.querySelectorAll(':scope > h2')];
    mountNumbers(copy);
    const test=headings.find(h=>sourceText(h)==='Test yourself');
    if(test){
      const details=document.createElement('details'),summary=document.createElement('summary');
      details.className='study-test';test.before(details);summary.append(test);details.append(summary);
      while(details.nextSibling&&!details.nextSibling.matches?.('h2,.chapter-nav,.study-flashcards,.law-cards,.article-cards,[data-study-flashcards],.memory-aids,#memory-aids,[data-reader-metadata="memory-aids"]'))details.append(details.nextSibling);
    }
  }


  function separateSourceLines(copy){
    for(const note of copy.querySelectorAll('cite.study-locator')){
      const paragraph=note.closest('p,li');if(!paragraph)continue;
      const sources=paragraph.closest('.law-lesson')?.querySelector(':scope > .law-sources');
      const standalone=![...paragraph.childNodes].some(n=>!(n.nodeType===1&&n.matches('cite.study-locator,[data-reader-metadata]'))&&n.textContent.trim());
      if(sources&&standalone){
        sources.append(note);
        if(!paragraph.textContent.trim())paragraph.hidden=true;
      }else if(!sources&&(note!==paragraph.lastElementChild||note.nextSibling?.textContent.trim())){
        paragraph.append(note);
      }
    }
  }
  function tagPageCitations(copy) {
    for (const link of copy.querySelectorAll('a[href*="#p"]')) {
      const href = link.getAttribute('href') || '';
      if (/^#p\d+$/.test(link.hash) || /#p\d+$/.test(href)) {
        link.classList.add('pg-cite');
      }
    }
  }
  function mount(copy, chapter) {
    if (!copy || !/^(?:\d+s|laws|articles)$/.test(String(chapter)) || copy.dataset.notLoaded || copy.classList.contains('study-page')) return;
    separateSourceLines(copy);
    copy.classList.add('study-page');
    if(structured(copy)){mountStructured(copy);}
    else{
      // Native disclosures keep the visual, keyboard and quote orders identical.
      // Clinical headings and their teaching remain at their published position.
      for(const heading of [...copy.querySelectorAll(':scope > h2')]){
        const group=family(sourceText(heading));
        if(!group)continue;
        const details=document.createElement('details'),summary=document.createElement('summary');
        details.className='study-group';details.dataset.studyGroup=group;
        details.open=group==='summary';heading.before(details);summary.append(heading);details.append(summary);
        while(details.nextSibling&&!details.nextSibling.matches?.('h2,.chapter-nav,.study-flashcards,.law-cards,.article-cards,.memory-aids,#memory-aids,[data-reader-metadata="memory-aids"]'))details.append(details.nextSibling);
      }
      mountNumbers(copy);
      mergeRepeats(copy);
    }
    tagPageCitations(copy);
      if (location.hash === '#chapter-cram' && !copy.querySelector('#chapter-cram')) {
        const numbers = copy.querySelector('#study-key-numbers');
        if (numbers) {
          numbers.open = true;
          requestAnimationFrame(() => numbers.scrollIntoView({block: 'start'}));
        }
      }
    }
    let abbrPromise = null, tipEl = null, activeAbbr = null, tipListenersInstalled = false;
    function loadAbbreviations() {
      return abbrPromise ||= fetch('data/abbreviations.json').then(r => {
        if (!r.ok) throw Error('unavailable');
        return r.json();
      }).catch(err => { abbrPromise = null; throw err; });
    }
    function hideAbbrTip() {
      if (tipEl) tipEl.hidden = true;
      if (activeAbbr) { activeAbbr.removeAttribute('aria-describedby'); activeAbbr = null; }
    }
    function showAbbrTip(target) {
      const expansion = target?.dataset?.abbr;
      if (!expansion) return;
      if (activeAbbr === target && tipEl && !tipEl.hidden) { hideAbbrTip(); return; }
      if (!tipEl) {
        tipEl = document.createElement('div');
        tipEl.id = 'abbrTip';
        tipEl.setAttribute('role', 'tooltip');
        tipEl.dataset.readerMetadata = 'abbr-tip';
        tipEl.hidden = true;
        document.body.append(tipEl);
      }
      if (activeAbbr) activeAbbr.removeAttribute('aria-describedby');
      activeAbbr = target;
      target.setAttribute('aria-describedby', 'abbrTip');
      tipEl.textContent = target.textContent + ' — ' + expansion;
      tipEl.hidden = false;
      tipEl.style.left = '8px';
      tipEl.style.top = '8px';
      const rect = target.getBoundingClientRect(), tipRect = tipEl.getBoundingClientRect();
      const vv = window.visualViewport;
      const vvLeft = vv?.offsetLeft || 0, vvTop = vv?.offsetTop || 0;
      const vw = vv?.width || window.innerWidth, vh = vv?.height || window.innerHeight;
      const headerBottom = Math.max(vvTop + 8, (document.getElementById('chapterHeader')?.getBoundingClientRect().bottom || 48) + 6);
      const bottomSlotH = document.getElementById('bottomSlot')?.offsetHeight || 52;
      const maxTop = Math.max(headerBottom, vvTop + vh - bottomSlotH - tipRect.height - 8);
      const left = Math.max(vvLeft + 8, Math.min(vvLeft + vw - tipRect.width - 8, rect.left + rect.width / 2 - tipRect.width / 2));
      const preferAbove = rect.top - tipRect.height - 6 >= headerBottom;
      const top = preferAbove ? rect.top - tipRect.height - 6 : Math.min(maxTop, rect.bottom + 6);
      tipEl.style.left = Math.round(left) + 'px';
      tipEl.style.top = Math.round(Math.max(headerBottom, top)) + 'px';
    }
    const isMarkedAbbr = el => !el || !!el.closest('[data-marked],a,button,summary') || !!el.querySelector('[data-marked]');
    function showAbbrHover(target) {
      const expansion = target?.dataset?.abbr;
      if (!expansion || activeAbbr === target && tipEl && !tipEl.hidden) return;
      if (activeAbbr) activeAbbr.removeAttribute('aria-describedby');
      activeAbbr = null;
      showAbbrTip(target);
    }
    function ensureAbbrListeners() {
      if (tipListenersInstalled) return;
      tipListenersInstalled = true;
      document.addEventListener('pointerover', event => {
        if (event.pointerType !== 'mouse') return;
        const abbr = event.target?.closest?.('abbr.study-abbr');
        if (abbr && !isMarkedAbbr(abbr)) showAbbrHover(abbr);
      });
      document.addEventListener('pointerout', event => {
        if (event.pointerType !== 'mouse') return;
        const abbr = event.target?.closest?.('abbr.study-abbr');
        if (abbr && abbr === activeAbbr && (!event.relatedTarget || !abbr.contains(event.relatedTarget))) hideAbbrTip();
      });
      document.addEventListener('click', event => {
        const abbr = event.target?.closest?.('abbr.study-abbr');
        if (!abbr || isMarkedAbbr(abbr)) {
          if (!event.target?.closest?.('#abbrTip')) hideAbbrTip();
          return;
        }
        event.stopPropagation();
        showAbbrTip(abbr);
      });
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && tipEl && !tipEl.hidden) {
          event.preventDefault();
          event.stopPropagation();
          hideAbbrTip();
          return;
        }
        if ((event.key === 'Enter' || event.key === ' ') && event.target?.matches?.('abbr.study-abbr') && !isMarkedAbbr(event.target)) {
          event.preventDefault();
          showAbbrTip(event.target);
        }
      }, true);
      document.addEventListener('scroll', hideAbbrTip, {capture: true, passive: true});
      window.addEventListener('resize', hideAbbrTip, {passive: true});
    }
    async function decorateAbbreviations(root, chapter, options = {}) {
      if (!root) return;
      ensureAbbrListeners();
      let dict;
      try { dict = await loadAbbreviations(); } catch { return; }
      const ch = String(chapter || '').replace(/s$/, '');
      const normAbbr = s => s.replace(/[₀-₉]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x2080 + 48));
      const defs = new Map(Object.entries(dict.global || {}).map(([k, v]) => [normAbbr(k), v]));
      for (const [k, v] of Object.entries(dict.perChapter?.[ch] || {})) defs.set(normAbbr(k), v);
      // Learn explicit ABBR (expansion) only when initials genuinely match the expansion words.
      const matchesInitials = (ab, ex) => {
        const chars = ab.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
        if (chars.length < 2) return false;
        const words = ex.toLowerCase().split(/[\s/'–—-]+/).filter(w => w && !/^(?:of|the|in|on|to|for|and|with|by|at|a|an)$/.test(w));
        if (words.length < 2 || !words[0].startsWith(chars[0])) return false;
        let wi = 0;
        for (let ci = 0; ci < chars.length; ci++) {
          let found = false;
          while (wi < words.length) {
            if (words[wi][0] === chars[ci]) { found = true; wi++; break; }
            wi++;
          }
          if (!found) return false;
        }
        return true;
      };
      const fullText = root.textContent || '';
      for (const m of fullText.matchAll(/\b([A-Z][A-Za-z0-9₀-₉–-]{1,10})s?\s*(?:\(|\[)([A-Za-z][A-Za-z0-9\s/'–—-]{4,85}?)(?:\)|\])/gu)) {
        const ab = normAbbr(m[1]), ex = m[2].trim();
        if (/[A-Z].*[A-Z]/.test(ab) && !/^(?:see|eg|ie|fig|table|ch|pp?\b|not\b|should\b)/i.test(ex) && matchesInitials(ab, ex)) {
          if (!defs.has(ab)) defs.set(ab, ex);
        }
      }
      if (!defs.size) return;
      const skipSelector = options.allowMetadata
        ? 'script,style,code,pre,a,button,summary,input,textarea,select,abbr,template,.pg,.sr-only'
        : 'script,style,code,pre,a,button,summary,input,textarea,select,abbr,template,.pg,.sr-only,[data-reader-metadata]';
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
        acceptNode(n) {
          return !n.data.trim() || n.parentElement?.closest(skipSelector) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }
      });
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);
      const seen = new Set();
      const tokenRe = /\b([A-Z][A-Za-z0-9₀-₉–-]{1,10})(s?)\b/gu;
      for (const node of textNodes) {
        const text = node.data;
        if (!/[A-Z]/.test(text)) continue;
        let last = 0, frag = null;
        tokenRe.lastIndex = 0;
        let m;
        while ((m = tokenRe.exec(text))) {
          const rawAb = m[1], ab = normAbbr(rawAb), plural = m[2], exp = defs.get(ab);
          if (!exp) continue;
          const after = text.slice(m.index + m[0].length);
          const before = text.slice(0, m.index);
          const followedByExpansion = /^\s*[\(\[]\s*[A-Za-z]/.test(after) && after.slice(0, 110).toLowerCase().includes(exp.slice(0, Math.min(12, exp.length)).toLowerCase());
          const insideParenAfterExpansion = /\(\s*$/.test(before) && before.slice(-110).toLowerCase().includes(exp.slice(0, Math.min(12, exp.length)).toLowerCase());
          if (followedByExpansion || insideParenAfterExpansion) {
            seen.add(ab);
            continue;
          }
          if (!seen.has(ab) && !options.wrapFirst) {
            seen.add(ab);
            continue;
          }
          seen.add(ab);
          frag ||= document.createDocumentFragment();
          if (m.index > last) frag.append(text.slice(last, m.index));
          const el = document.createElement('abbr');
          el.className = 'study-abbr';
          el.tabIndex = 0;
          el.dataset.abbr = exp;
          el.textContent = rawAb;
          frag.append(el);
          if (plural) frag.append(plural);
          last = m.index + m[0].length;
        }
        if (frag) {
          if (last < text.length) frag.append(text.slice(last));
          node.replaceWith(frag);
        }
      }
    }
    return {mount, reveal, foldPractice, indexBookObjects, structured, hasNumbers, prepareWording, needsPriorWording, decorateAbbreviations, hideAbbrTip};
  })();
