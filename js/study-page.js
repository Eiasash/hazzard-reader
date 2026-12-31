/* Study disclosures preserve the printed order of headings and text. */
window.HazzardStudyPage = (() => {
  const {isProseNode,proseWalker}=HazzardChapterContent;
  const repeats = new WeakMap();
  const normalize = text => text.replace(/\s+/g, ' ').trim();
  const generated = '[data-reader-metadata]';
  const sourceText = node => HazzardChapterContent.sourceText(node);

  function family(text) {
    if (/^(?:what (?:the )?exams? asked|(?:\d{4} )?exam questions?|past[- ](?:paper|exam) questions?)\b/i.test(text)) return 'exams';
    if (/^exam traps?\b/i.test(text)) return 'traps';
    if (/^(?:recall|(?:chapter |self[- ])?drill|\u05ea\u05e8\u05d2\u05d5\u05dc)(?:\s|$|[:—–-])/i.test(text)) return 'recall';
    if (/^(?:israeli? context|in israel)\b/i.test(text)) return 'israel';
    if (/^(?:summary|\u05e1\u05d9\u05db\u05d5\u05dd)$/i.test(text)) return 'summary';
    return null;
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
      if (node.closest('.study-current-practice,table') || node.querySelector('p,li,details,button,input')) continue;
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
    const typed=window.HazzardTables?.replacementFor(el);
    if(typed)return reveal(typed);
    window.HazzardTables?.revealRow(el);
    const extra=el?.closest?.('[hidden]');
    if(extra?._noteButton){extra._noteButton.click();return extra._noteButton;}
    if(extra?._pairedControl)return extra._pairedControl;
    const answer=el?.closest?.('.study-answer[hidden]');
    if(answer)answer.previousElementSibling.click();
    const references=el?.closest?.('details.read-references,details.read-editorial-notes');
    if(references)references.open=true;
    const question=el?.closest?.('.read-inline-question');
    if(question){
      // A saved line or Find result reveals only its own copy, never the answer.
      for(const other of question.parentElement.querySelectorAll('.read-inline-question[open]')){
        if(other!==question)other.open=false;
      }
      const key=question.querySelector('.read-exam-key-reveal');
      if(key)key.open=false;
      question.open=true;
      if(el.closest('.read-exam-key-reveal,.read-exam-source'))return question.firstElementChild;
    }
    if (!el) return target;
    if(window.HazzardRevisionFocus?.hides(el))window.HazzardRevisionFocus.sync(false);
    for(let n=el;n;n=n.parentElement)if(n.matches('.reading-source-former,.reading-tested-former,.reading-past-list,.study-memory')){
      n.classList.add('reading-revealed-target');n.style.removeProperty('display');
    }
    for (let node = el; node; node = node.parentElement) {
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
      const match=[img?.alt,caption?.textContent,filename?.replace(/^.*?(table|figure|fig)[_-]?/i,'$1 ').replace(/_/g,'-')].filter(Boolean).map(t=>t.trim().match(label)).filter(Boolean);
      for(const anchorLabel of match)anchor(fig,anchorLabel);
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
      const table=el.nextElementSibling?.matches('table,.table-wrap')||el.nextElementSibling?.querySelector('table,img');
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
  function mountNumbers(copy) {
    const numbers=[...copy.querySelectorAll(':scope > h2')].find(h=>sourceText(h)==='Key numbers');
    if(!numbers)return null;
    const box=document.createElement('details'),summary=document.createElement('summary');box.className='study-numbers';box.id='study-key-numbers';
    numbers.before(box);summary.append(numbers);box.append(summary);
    let next=box.nextElementSibling;
    while(next&&!next.matches('h2,.chapter-nav,.study-group,.study-flashcards,.law-cards,[data-study-flashcards],.memory-aids')){
      const current=next;next=next.nextElementSibling;
      if(current.matches('.study-current-practice,.note,blockquote'))continue;
      box.append(current);
    }
    for(const cp of [...box.querySelectorAll('.study-current-practice')])box.after(cp);
    // Keep the existing highlight unit IDs while the reading layout moves the fold.
    const first=[...copy.children].find(el=>el!==box&&el.matches('h2,details.study-group'));
    if(first&&(box.compareDocumentPosition(first)&Node.DOCUMENT_POSITION_PRECEDING))first.before(box);
    return box;
  }
  function mountStructured(copy) {
    copy.classList.add('study-v2');
    const headings=[...copy.querySelectorAll(':scope > h2')];
    mountNumbers(copy);
    const test=headings.find(h=>!h.hidden&&sourceText(h)==='Test yourself');
    if(test){
      const details=document.createElement('details'),summary=document.createElement('summary');
      details.className='study-test';test.before(details);summary.append(test);details.append(summary);
      while(details.nextSibling&&!details.nextSibling.matches?.('h2,.chapter-nav,.study-flashcards,.law-cards,[data-study-flashcards],.memory-aids,.chapter-exam-membership[data-exam-list-standalone]'))details.append(details.nextSibling);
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
  // Israel/Hebrew sections form one block at the end of every Study page, followed by
  // any self-test sections. Moved at display time, after highlight units were registered
  // in source order, so saved marks keep their ids and the chapter files keep their sentences.
  const TRAILING='.chapter-nav,.memory-aids,.study-cram,.endcap,script,template';
  const SECTION_END='h2,.law-lessons,details.study-group,details.study-test,details.study-numbers,details.chapter-exam-membership,.study-flashcards,[data-study-flashcards],'+TRAILING;
  const EXAM_LIST_TITLES=new Set(['past exam questions','exam questions','past-paper questions on this chapter']);
  const TEST_TITLES=new Set(['test yourself','recall drill','recall']);
  function israelHeading(el){
    if(el.matches('details.study-group[data-study-group="israel"]'))return true;
    if(!el.matches('h2'))return false;
    const text=sourceText(el),he=(text.match(/[א-ת]/g)||[]).length,en=(text.match(/[A-Za-z]/g)||[]).length;
    return family(text)==='israel'||/^israel/i.test(text)||he>en;
  }
  function examListHeading(el){
    if(el.matches('details.chapter-exam-membership'))return true;
    const h=el.matches('h2')?el:el.matches('details.study-group')?el.querySelector(':scope > summary > h2'):null;
    return !!h&&EXAM_LIST_TITLES.has(sourceText(h).toLowerCase());
  }
  function testYourselfHeading(el){
    if(el.matches('details.study-test'))return true;
    const h=el.matches('h2')?el:el.matches('details.study-group')?el.querySelector(':scope > summary > h2'):null;
    return !!h&&TEST_TITLES.has(sourceText(h).toLowerCase());
  }
  function moveSectionsLast(copy,match){
    const kids=[...copy.children],sections=[];
    for(let i=0;i<kids.length;i++){
      if(!match(kids[i]))continue;
      const section=[kids[i]];
      if(kids[i].matches('h2')){
        // The generated question count belongs to its own exam heading.
        // Keep the authored question rows after it in the same section.
        if(examListHeading(kids[i])&&kids[i+1]?.matches('.chapter-exam-membership'))section.push(kids[++i]);
        while(i+1<kids.length&&!kids[i+1].matches(SECTION_END))section.push(kids[++i]);
      }
      sections.push(section);
    }
    if(!sections.length)return;
    const inSection=new Set(sections.flat());
    let anchor=null;
    for(let i=kids.length-1;i>=0&&(kids[i].matches(TRAILING)||inSection.has(kids[i]));i--)if(!inSection.has(kids[i]))anchor=kids[i];
    const lastContent=kids.findLast(el=>!inSection.has(el)&&!el.matches(TRAILING));
    if(!lastContent||sections[0][0].compareDocumentPosition(lastContent)&Node.DOCUMENT_POSITION_PRECEDING)return;
    for(const el of sections.flat().flatMap(withSpace))anchor?anchor.before(el):copy.append(el);
  }
  function moveIsraelLast(copy){
    // Ham's Primary Care Geriatrics notes (English) go before the Israel block; exam list and flashcards sit before Test yourself, which closes the page.
    moveSectionsLast(copy,el=>el.matches('h2#hams-8e'));
    moveSectionsLast(copy,israelHeading);
    moveSectionsLast(copy,examListHeading);
    moveSectionsLast(copy,el=>el.matches('.study-flashcards,[data-study-flashcards]'));
    moveSectionsLast(copy,testYourselfHeading);
  }
  // A moved block takes the line break that follows it, so the page text keeps a space between blocks.
  function withSpace(el){const n=el.nextSibling;return n&&n.nodeType===3&&!n.data.trim()?[el,n]:[el];}
  // Topic order: v1 Study sections shown in the book's topic order while keeping published v387 source order.
  const TOPIC_MOVES={
    "34s":[["b:Prevention, drugs & exam traps","#past-exam-questions","#reading-an-audiogram-alongside-the-history"],["#prevention-and-emerging-treatments","#age-related-hearing-loss-lin-nejm-2024-not-from-hazzard","#hearing-aids-and-referral-for-an-implant"],["#inner-ear-brain-and-cognition","#age-related-hearing-loss-lin-nejm-2024-not-from-hazzard","#recognizing-speech-in-noise"]]
  };
  function topicBlock(copy,key){
    const kids=[...copy.children];
    if(key==='END')return kids.find(el=>el.matches(TRAILING))||null;
    if(key.startsWith('#')){
      // A heading can already sit inside a wrapper (the folded Recall drill); the wrapper is the block.
      let el=copy.querySelector('#'+CSS.escape(key.slice(1)));
      while(el&&el.parentElement!==copy)el=el.parentElement;
      return el||undefined;
    }
    const label=key.slice(2);
    return kids.find(el=>el.matches('p')&&el.firstElementChild?.matches('strong')&&sourceText(el)===label)||undefined;
  }
  // Runs once per page: the reader calls it before the Cram, evidence and practice decorations (so they see
  // the shown order), and mount() calls it for any other rendering of a Study page.
  function applyTopicOrder(copy,chapter){
    if(!copy||'topicOrdered' in copy.dataset)return;
    copy.dataset.topicOrdered='';
    if(structured(copy))return;
    for(const [first,end,before] of TOPIC_MOVES[chapter]||[]){
      const from=topicBlock(copy,first),anchor=topicBlock(copy,before);
      let stop=topicBlock(copy,end);
      // A folded Recall drill loses its heading: the run then ends at the next main heading.
      if(stop===undefined&&from){stop=from.nextElementSibling;while(stop&&!stop.matches('h2,'+TRAILING)&&!stop.querySelector(':scope > summary > h2'))stop=stop.nextElementSibling;}
      if(!from||anchor===undefined)continue;
      const run=[];
      for(let n=from;n&&n!==stop;n=n.nextSibling)run.push(n);
      if(!run.length||run.includes(anchor))continue;
      for(const el of run)anchor?anchor.before(el):copy.append(el);
    }
  }
  // "Tested: June 2025 Q30 · June 2025 Q54" → "Tested: June 2025: Q30, Q54". Display only,
  // after highlights were restored; every question keeps its own link and href.
  const BANK_LINK=/[?&]chapter=bank&(?:amp;)?q=/;
  function groupTested(copy){
    const walker=proseWalker(copy),starts=[];
    while(walker.nextNode()){const n=walker.currentNode;if(n.data.includes('Tested:')&&!n.parentElement.closest('[data-reader-metadata],.memory-aid-source,a,.study-tested-line'))starts.push(n);}
    for(const start of starts){
      const block=start.parentElement.closest('p,li');if(!block||block.dataset.testedGrouped)continue;
      const items=[];let gapNodes=[],seenStart=false,broken=false;
      const w=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
      while(w.nextNode()){
        const n=w.currentNode;
        if(!isProseNode(n)){if(seenStart)break;continue;}
        if(!seenStart){if(n===start){seenStart=true;gapNodes=[];}continue;}
        const link=n.parentElement.closest('a[href]');
        if(link&&block.contains(link)){
          const last=items[items.length-1];
          if(last?.link===link){last.nodes.push(n);continue;}
          const gap=gapNodes.map(g=>g.data).join('');
          if(!BANK_LINK.test(link.getAttribute('href')||'')||!(items.length?/^[\s·,;]*(?:and)?[\s·,;]*$/:/^\s*$/).test(gap))break;
          items.push({link,nodes:[n],gap:gapNodes});gapNodes=[];continue;
        }
        if(n.parentElement.closest('[data-reader-metadata]'))continue;
        gapNodes.push(n);
        if(!/^[\s·,;]*(?:and)?[\s·,;]*$/.test(gapNodes.map(g=>g.data).join('')))break;
      }
      for(const item of items){
        const text=item.link.textContent.trim(),m=/^(.+?)\s+(Q\d+)$/.exec(text);
        if(!m||item.nodes.length!==1||!item.nodes[0].data.includes(m[1])){broken=true;break;}
        item.sitting=m[1];item.q=m[2];
      }
      if(broken||!items.length)continue;
      // No character of the line is changed or removed: saved highlights quote it and their offsets
      // index it on every redraw. A repeated sitting and its " · " are hidden (still in the text),
      // and the shown ":" and ", " are reader metadata outside the highlight text.
      const metadata=text=>{const s=document.createElement('span');s.className='tested-sitting';s.dataset.readerMetadata='tested-sitting';s.textContent=text;return s;};
      const hide=node=>{const s=document.createElement('span');s.className='tested-repeat';node.before(s);s.append(node);};
      items.forEach((item,i)=>{
        const fresh=!i||items[i-1].sitting!==item.sitting;
        const node=item.nodes[0],cut=node.data.indexOf(item.sitting)+item.sitting.length;
        const rest=node.splitText(cut);
        if(fresh)rest.before(metadata(':'));
        else{for(const g of item.gap)hide(g);item.gap.at(-1)?.parentElement.after(metadata(', '));hide(node);}
        if(!item.link.hasAttribute('aria-label'))item.link.setAttribute('aria-label',item.sitting+' '+item.q);
      });
      block.dataset.testedGrouped='';
      if(/^\s*(?:Tested|Source):/.test(block.textContent))block.classList.add('study-tested-line');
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
  // Required articles and their exam notes share the syllabus numbering.
  // Join the existing nodes only after the source-order marks are attached.
  function joinArticles(copy){
    if(copy.hasAttribute('data-citation-lesson'))return;
    const cards=copy.querySelector(':scope > .law-lessons');
    if(!cards)return;
    const headings=[...copy.querySelectorAll(':scope > h2')];
    const test=headings.find(testYourselfHeading);
    // Named sections include the papers cited by past questions. Earlier
    // copies have only the numbered IMA papers before the self-test.
    const tagged=headings.some(h=>h.dataset.articleCard);
    if(!tagged&&!test)return;
    // Taken in the order of the page: each article ends where the next heading still stands.
    const place=card=>tagged?headings.findIndex(h=>card.id==='law-card-'+h.dataset.articleCard):Number(card.dataset.articleItem)-1;
    for(const card of [...cards.querySelectorAll(':scope > .law-lesson')].sort((a,b)=>place(a)-place(b))){
      const i=place(card);
      const heading=headings[i],end=headings[i+1]||(tagged?cards:null);
      const extra=card.querySelector(':scope > h2');
      if(!heading||!end||!extra||heading===test)continue;
      // Keep both link targets and the original words for saved selections.
      // Without a saved mark, only the primary article title is visible.
      const previous=document.createElement('div'),title=document.createElement('strong');
      previous.id=extra.id;
      if(extra.dataset.unit)title.dataset.unit=extra.dataset.unit;
      title.hidden=!extra.querySelector('[data-marked]')&&!extra.matches('[data-marked]');
      title.append(...extra.childNodes);previous.append(title);extra.replaceWith(previous);
      const body=document.createDocumentFragment();
      for(let n=heading;n&&n!==end;){
        const next=n.nextSibling;body.append(n);n=next;
      }
      // Keep the clinical takeaway with the visible teaching. The longer
      // reference sections and exam links end the article.
      const firstFold=body.querySelector('details.reading-extra');
      const takeaway=card.querySelector(':scope > ul'),note=body.querySelector('[data-article-note]');
      if(note&&takeaway){
        // The page names the topic this line belongs to. It joins the list it stands in.
        const before=note.previousElementSibling,after=note.nextElementSibling;
        if(before?.matches('ul')){
          before.append(...takeaway.children);
          if(after?.matches('ul')){before.append(...after.children);after.remove();}
          takeaway.remove();note.remove();
        }else if(after?.matches('ul')){after.prepend(...takeaway.children);takeaway.remove();note.remove();}
        else note.replaceWith(takeaway);
      }else if(tagged&&firstFold&&takeaway){
        const previous=firstFold.previousElementSibling;
        const endOfTeaching=/^Memory hook:/i.test(previous?.textContent.trim())?previous:firstFold;
        const list=endOfTeaching.previousElementSibling;
        if(list?.matches('ul')){
          list.append(...takeaway.children);
          takeaway.remove();
        }else endOfTeaching.before(takeaway);
      }
      card.prepend(body);
    }
  }

  function mount(copy, chapter) {
    if (!copy || !/^(?:\d+s|laws|articles)$/.test(String(chapter)) || copy.dataset.notLoaded || copy.classList.contains('study-page')) return;
    if(/^\d+s$/.test(String(chapter)))applyTopicOrder(copy,chapter);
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
        heading.before(details);summary.append(heading);details.append(summary);
        while(details.nextSibling&&!details.nextSibling.matches?.('h2,.chapter-nav,.study-flashcards,.law-cards,.memory-aids,.chapter-exam-membership[data-exam-list-standalone]'))details.append(details.nextSibling);
      }
      mountNumbers(copy);
      mergeRepeats(copy);
    }
    if(/^\d+s$/.test(String(chapter))){moveIsraelLast(copy);groupTested(copy);}
    else{
      if(chapter==='articles')joinArticles(copy);
      moveSectionsLast(copy,el=>el.matches('.study-flashcards,[data-study-flashcards]'));
      moveSectionsLast(copy,testYourselfHeading);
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
    let tipEl = null, activeAbbr = null, tipListenersInstalled = false, tipPinned = false;
    const dictionaries = new Map();
    function loadAbbreviations(path='data/abbreviations.json') {
      if(!dictionaries.has(path)){
        const early=window.HazzardEarlyFetch?.get(path);
        window.HazzardEarlyFetch?.delete(path);
        dictionaries.set(path,(early||fetch(path)).then(response=>{
          if(!response.ok)throw Error('Abbreviations unavailable');
          return response.json();
        }).catch(error=>{dictionaries.delete(path);throw error;}));
      }
      return dictionaries.get(path);
    }
    function hideAbbrTip() {
      tipPinned = false;
      if (tipEl) tipEl.hidden = true;
      if (activeAbbr) { activeAbbr.removeAttribute('aria-describedby'); activeAbbr = null; }
    }
    function readingPanel(target,pinned){
      ensureAbbrListeners();
      if(!tipEl){
        tipEl=document.createElement('div');tipEl.id='abbrTip';
        tipEl.dataset.readerMetadata='abbr-tip';
      }
      const host=target.closest('#tableViewer .table-scroll')||document.body;
      if(tipEl.parentElement!==host)host.append(tipEl);
      if(activeAbbr)activeAbbr.removeAttribute('aria-describedby');
      activeAbbr=target;tipPinned=pinned;
      target.setAttribute('aria-describedby','abbrTip');
      tipEl.replaceChildren();tipEl.hidden=false;tipEl.scrollTop=0;
    }
    function showReadingNote(target,nodes){
      readingPanel(target,true);
      const title=target.getAttribute('aria-label')||target.textContent;
      tipEl.setAttribute('role','dialog');tipEl.setAttribute('aria-label',title);
      const header=document.createElement('header'),dismiss=document.createElement('button');
      dismiss.type='button';dismiss.textContent='×';dismiss.setAttribute('aria-label','Close');
      dismiss.onclick=()=>{hideAbbrTip();target.focus({preventScroll:true});};
      header.append(title,dismiss);tipEl.append(header);
      for(const source of nodes){
        const copy=document.createElement('div');copy.dir=source.dir||'auto';
        for(const child of source.childNodes){
          if(child.matches?.('summary,.reading-section-footer'))continue;
          copy.append(child.cloneNode(true));
        }
        for(const el of copy.querySelectorAll('[id],[data-unit],[data-mark-key]')){
          el.removeAttribute('id');el.removeAttribute('data-unit');el.removeAttribute('data-mark-key');
        }
        for(const line of copy.querySelectorAll('p,li,em')){
          const last=line.lastChild;
          if(last?.nodeType===3)last.data=last.data.replace(/\.{2}$/,'.');
        }
        tipEl.append(copy);
        HazzardChapterContent.layOutReadableBlocks(copy);
      }
      dismiss.focus({preventScroll:true});
    }
    function showAbbrTip(target, pinned = true) {
      const expansion = target?.dataset?.abbr;
      if (!expansion) return;
      if (pinned && activeAbbr === target && tipEl && !tipEl.hidden && tipPinned) { hideAbbrTip(); return; }
      readingPanel(target,pinned);
      tipEl.replaceChildren(document.createTextNode(target.textContent + ' — ' + expansion));
      const href = target.tagName === 'A' ? target.getAttribute('href') : '';
      tipEl.setAttribute('role', href ? 'dialog' : 'tooltip');
      if(href)tipEl.setAttribute('aria-label', expansion);else tipEl.removeAttribute('aria-label');
      if (href && href.startsWith('#')) {
        const jump = document.createElement('a');
        jump.className = 'abbr-tip-jump';
        jump.href = href;
        jump.textContent = 'First use ↑';
        jump.addEventListener('click', ev => {
          ev.preventDefault();
          ev.stopPropagation();
          hideAbbrTip();
          const defEl = document.getElementById(href.slice(1));
          if (!defEl) return;
          const u = new URL(location.href);
          if(target.closest('#tableViewer'))u.searchParams.delete('table');
          if (window.HazzardRevisionFocus?.on?.() && (window.HazzardRevisionFocus.hides?.(defEl) || defEl.offsetParent === null)) {
            u.searchParams.delete('focus');
          }
          u.hash = href;
          if (window.HazzardRouter?.go) {
            window.HazzardRouter.go(u, {pushSameUrl: true, state: {abbrJump: href.slice(1)}});
          } else {
            if (window.HazzardRevisionFocus?.on?.() && (window.HazzardRevisionFocus.hides?.(defEl) || defEl.offsetParent === null)) {
              window.HazzardRevisionFocus.sync(false);
            }
            reveal(defEl);
            defEl.scrollIntoView({block: 'center', behavior: 'instant'});
          }
        });
        tipEl.append(' ', jump);
      }

    }
    const ABBR_SEL = ':is(abbr,a).study-abbr';
    const isMarkedAbbr = el => !el || !!el.closest('[data-marked],a:not(.study-abbr),button,summary:not(.reading-table-title)') || !!el.querySelector('[data-marked]');
    function ensureAbbrListeners() {
      if (tipListenersInstalled) return;
      tipListenersInstalled = true;
      let origin=null,dragged=false;
      document.addEventListener('pointerdown',event=>{
        origin=event.target.closest?.(ABBR_SEL)?[event.clientX,event.clientY]:null;
        dragged=false;if(!origin&&!event.target.closest?.('#abbrTip'))hideAbbrTip();
      },true);
      document.addEventListener('pointermove',event=>{
        if(!dragged&&origin&&Math.hypot(event.clientX-origin[0],event.clientY-origin[1])>5){dragged=true;hideAbbrTip();}
      },true);
      document.addEventListener('pointercancel',()=>{if(origin)dragged=true;origin=null;},true);
      document.addEventListener('pointerup',()=>{origin=null;},true);
      document.addEventListener('click', event => {
        const abbr = event.target?.closest?.(ABBR_SEL);
        if (!abbr) {
          if (!event.target?.closest?.('#abbrTip')&&!activeAbbr?.contains(event.target)) hideAbbrTip();
          return;
        }
        if (abbr.tagName === 'A'||abbr.closest('.reading-table-subject')) event.preventDefault();
        if ((event.detail && dragged) || !getSelection().isCollapsed || document.body.classList.contains('marking') || isMarkedAbbr(abbr)) {
          if (!event.target?.closest?.('#abbrTip')) hideAbbrTip();
          return;
        }
        event.stopPropagation();
        showAbbrTip(abbr, true);
      }, true);
      document.addEventListener('keydown', event => {
        if (event.key === 'Escape' && tipEl && !tipEl.hidden) {
          event.preventDefault();
          event.stopPropagation();
          const trigger=activeAbbr,returnFocus=tipEl.contains(document.activeElement);
          hideAbbrTip();
          if(returnFocus)trigger?.focus({preventScroll:true});
          return;
        }
        if ((event.key === 'Enter' || event.key === ' ') && event.target?.matches?.(ABBR_SEL) && !isMarkedAbbr(event.target)) {
          event.preventDefault();
          showAbbrTip(event.target, true);
          if(tipEl&&!tipEl.hidden)tipEl.querySelector('.abbr-tip-jump')?.focus({preventScroll:true});
        }
      }, true);
      document.addEventListener('scroll', event=>{if(event.target!==tipEl)hideAbbrTip();}, {capture: true, passive: true});
      window.addEventListener('resize', hideAbbrTip, {passive: true});
    }
    async function decorateAbbreviations(root, chapter, options = {}) {
      if (!root || (root.nodeType===1&&!isProseNode(root))) return;
      ensureAbbrListeners();
      const ch = String(chapter || '').replace(/s$/, '');
      let dict;
      try {
        if(/^\d+$/.test(ch)){
          const group=Math.floor((Number(ch)-1)/8);
          dict=await loadAbbreviations('data/reader-abbreviations/'+group+'.json').catch(()=>loadAbbreviations());
        }else if(window.HazzardEvidence?.readerIndex){
          dict=await HazzardEvidence.readerIndex().catch(()=>loadAbbreviations());
        }else dict=await loadAbbreviations();
      } catch { return; }
      const normAbbr = s => s.replace(/[₀-₉]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x2080 + 48));
      // Definitions belong to the chapter that defines them. A bank card without
      // that chapter's definition gets no tooltip.
      const defs = new Map(Object.entries(dict.perChapter?.[ch] || {}).map(([k,v])=>[normAbbr(k),v]));
      defs.delete('APS');
      defs.delete('CEA');
      if (!defs.size) return;
      // Recognize an already written definition so it needs no tooltip.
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
      const isRomanNumeral = ab => /^(?:I{1,3}|IV|V|VI{0,3}|IX|X|XI|XII)$/.test(ab);
      const ROMAN_CUE_RE = /\b(?:stages?|staging|grades?|grading|class(?:es|ification)?|types?|phases?|levels?|groups?|tiers?|steps?|parts?|sections?|chapters?|volumes?|tables?|figures?|box(?:es)?|appendix|ax[ie]s|categor(?:y|ies)|subsets?|divisions?|zones?|positions?|degrees?|criteri(?:a|on)|scores?|scales?|systems?|patterns?|variants?|subtypes?|forms?|cranial\s+nerves?|nerves?|cn|factors?|complex(?:es)?|ligases?|polymerases?|collagens?|nociceptors?|nyha|gold|ccs|asa|forrest|child[\s-]?pugh|hoehn|yahr|kellgren|lawrence|bosniak|bi-?rads|ti-?rads|pi-?rads|fontaine|rutherford|wagner|braden|npiap|npuap|dsm|icd|ann\s+arbor|rai|binet|durie|salmon|figo|tnm|ajcc|who|riemann|mallampati|hunt|hess|fisher|clavien|dindo|rome|princeton|friedman|psi|clark|mckee|braak|thal|tanner|curb|killip|forrester|ceap)\b\s*(?:\([^)]{0,45}\)\s*)?(?:[:\-–—(\[]\s*)?(?:(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\b\s*(?:,|\/|–|-|—|\band\b|\bor\b|\bto\b|\bthrough\b|\bambulatory\b)?\s*){0,4}$/i;
      const ROMAN_PREV_SEQ_RE = /(?:^|[\s(\[/,;:])(?:(?:II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\b(?:\s*(?:\([^)]{0,45}\)|(?:[^;\n]|(?<=\d)\.(?=\d)){0,30}))?\s*(?:,|\/|–|-|—|\band\b|\bor\b|\bto\b|\bthrough\b)|I\b\s*(?:,|\/|–|-|—|\band\b|\bor\b|\bto\b|\bthrough\b))\s*(?:ambulatory\s+)?$/;
      const ROMAN_AFTER_RE = /^(?:\s*\([^)]{0,45}\))?\s*(?:[,\/–—-]|\band\b|\bor\b|\bto\b|\bthrough\b)\s*(?:I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII)\b/;
      const isRomanNumeralContext = (beforeBlock, afterBlock) => {
        const bTail = beforeBlock.slice(-140);
        const aHead = afterBlock.slice(0, 80);
        if (ROMAN_CUE_RE.test(bTail) || ROMAN_PREV_SEQ_RE.test(bTail) || ROMAN_AFTER_RE.test(aHead)) return true;
        if (/\(\s*$/.test(bTail) && /^\s*\)/.test(aHead) && /\((?:I|II|III)\)/.test(beforeBlock.slice(-240))) return true;
        if (/(?:^|[;\n])\s*\(?\s*$/.test(bTail) && /^\s*(?:\.(?=\s+[A-Z0-9])|\)(?=\s+[A-Z0-9]))/.test(aHead)) return true;
        return false;
      };
      const normPhrase = s => s.replace(/[-–—\s]+/g, ' ').trim().toLowerCase();
      // An authored table title remains prose even inside the disclosure.
      const skipSelector = 'script,style,code,pre,a,button,summary:not(.reading-table-title),input,textarea,select,abbr,template,.pg,.sr-only'+
        (options.allowMetadata?'':',[data-reader-metadata]');
      const walker = proseWalker(root, {
        acceptNode(n) {
          return !n.data.trim() || n.parentElement?.closest(skipSelector) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
        }
      });
      const textNodes = [];
      while (walker.nextNode()) textNodes.push(walker.currentNode);
      const BLOCK_SEL = 'p,li,td,th,dd,dt,h1,h2,h3,h4,h5,h6,blockquote,summary,div,section';
      const CTX_SKIP = 'script,style,code,pre,template,.pg,.sr-only';
      const blockCache = new Map();
      const getBlockContext = node => {
        const block = node.parentElement?.closest(BLOCK_SEL) || root;
        let info = blockCache.get(block);
        if (!info) {
          const offsets = new WeakMap();
          const parts = [];
          let len = 0;
          const bw = proseWalker(block, {
            acceptNode(n) {
              return n.parentElement?.closest(CTX_SKIP) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT;
            }
          });
          let bn;
          while ((bn = bw.nextNode())) {
            offsets.set(bn, len);
            parts.push(bn.data);
            len += bn.data.length;
          }
          info = { full: parts.join(''), offsets };
          blockCache.set(block, info);
        }
        return info;
      };
      const tokenRe = /(?<![A-Za-z0-9₀-₉–-])([A-Z][A-Za-z0-9₀-₉–-]{1,13})(?![A-Za-z0-9₀-₉–-])/gu;
      const usedDefIds = new Set();
      const makeDefId = ab => {
        const slug = ab.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'term';
        let id = 'abbr-def-' + slug, n = 2;
        while (usedDefIds.has(id) || document.getElementById(id) || root.querySelector('#' + CSS.escape(id))) {
          id = 'abbr-def-' + slug + '-' + (n++);
        }
        usedDefIds.add(id);
        return id;
      };
      const classifyToken = (node, m) => {
        const rawTok = m[1], exactAb = normAbbr(rawTok);
        let ab = exactAb, exp = defs.get(exactAb), isPlural = false;
        if (!exp && rawTok.length >= 3 && rawTok.endsWith('s')) {
          const singAb = normAbbr(rawTok.slice(0, -1));
          const singExp = defs.get(singAb);
          if (singExp) { ab = singAb; exp = singExp; isPlural = true; }
        }
        if (!exp) return null;
        const blockInfo = getBlockContext(node);
        const nodeStart = blockInfo.offsets.get(node) ?? 0;
        const absStart = nodeStart + m.index;
        const absEnd = absStart + m[0].length;
        const beforeBlock = blockInfo.full.slice(0, absStart);
        const afterBlock = blockInfo.full.slice(absEnd);
        // An ACE inhibitor is a drug, also in a chapter whose own ACE is Acute Care for Elders.
        if (ab === 'ACE' && /^[\s-]*inhibitor/i.test(afterBlock) && !/angiotensin/i.test(exp)) return null;
        if (!isPlural && isRomanNumeral(ab) && isRomanNumeralContext(beforeBlock, afterBlock)) return null;
        const normExp = normPhrase(exp);
        const expPrefix = normExp.slice(0, Math.min(12, normExp.length));
        const initAb = !isPlural && ab.length >= 3 && ab.endsWith('s') ? ab.slice(0, -1) : ab;
        const parenAfter = afterBlock.match(/^\s*[\(\[]\s*([A-Za-z][^)\]]{1,110})[\)\]]/);
        const followedByExpansion = Boolean(
          parenAfter && (normPhrase(parenAfter[1]).includes(expPrefix) || matchesInitials(initAb, parenAfter[1]))
        );
        const normBeforeTail = normPhrase(beforeBlock.slice(-120));
        let insideParenAfterExpansion = false;
        if (/[\(\[]\s*$/.test(beforeBlock)) {
          if (normBeforeTail.includes(expPrefix)) {
            insideParenAfterExpansion = true;
          } else {
            const tailWords = beforeBlock.replace(/[\(\[]\s*$/, '').trim().slice(-100).split(/\s+/);
            for (let k = Math.min(tailWords.length, 8); k >= 2; k--) {
              if (matchesInitials(initAb, tailWords.slice(-k).join(' '))) { insideParenAfterExpansion = true; break; }
            }
          }
        }
        return { rawTok, ab, exp, index: m.index, isExpansion: followedByExpansion || insideParenAfterExpansion };
      };
      // Classify each token once. Resolve the first inline definition before making any links.
      const definedAnchors = new Map();
      const firstExpansion = new Map();
      const matches = new Map();
      for (const node of textNodes) {
        const text = node.data;
        if (!/[A-Z]/.test(text)) continue;
        tokenRe.lastIndex = 0;
        let m;
        while ((m = tokenRe.exec(text))) {
          const hit = classifyToken(node, m);
          if (!hit) continue;
          if (!matches.has(node)) matches.set(node, []);
          matches.get(node).push(hit);
          if (!hit.isExpansion || definedAnchors.has(hit.ab)) continue;
          const id = makeDefId(hit.ab);
          definedAnchors.set(hit.ab, id);
          firstExpansion.set(hit.ab, { node, index: m.index, id });
        }
      }
      // Pass 2: anchor first inline expansions and link subsequent uses (preserving exact textContent).
      for (const [node,hits] of matches) {
        const text = node.data;
        let last = 0, frag = null;
        for (const hit of hits) {
          const first = firstExpansion.get(hit.ab);
          if (first && first.node === node && first.index === hit.index) {
            frag ||= document.createDocumentFragment();
            if (hit.index > last) frag.append(text.slice(last, hit.index));
            const span = document.createElement('span');
            span.className = 'abbr-def';
            span.id = first.id;
            span.textContent = hit.rawTok;
            frag.append(span);
            last = hit.index + hit.rawTok.length;
            continue;
          }
          if (hit.isExpansion) continue;
          frag ||= document.createDocumentFragment();
          if (hit.index > last) frag.append(text.slice(last, hit.index));
          const defId = definedAnchors.get(hit.ab);
          let el;
          if (defId) {
            el = document.createElement('a');
            el.href = '#' + defId;
          } else {
            el = document.createElement('abbr');
            el.tabIndex = 0;
          }
          el.className = 'study-abbr';
          el.setAttribute('role','button');
          el.setAttribute('aria-description', hit.exp);
          if(defId)el.setAttribute('aria-haspopup','dialog');
          el.dataset.abbr = hit.exp;
          el.textContent = hit.rawTok;
          frag.append(el);
          last = hit.index + hit.rawTok.length;
        }
        if (frag) {
          if (last < text.length) frag.append(text.slice(last));
          node.replaceWith(frag);
        }
      }
    }
    const CHAPTER_RANGES=[[3,22],[23,46],[47,64],[65,82],[83,94],[95,108],[109,116],[117,132],[133,150],[151,156],[157,170],[171,178],[179,190],[191,206],[207,220],[221,236],[237,248],[249,262],[263,276],[277,286],[287,300],[301,316],[317,328],[329,344],[345,360],[361,370],[371,382],[383,398],[399,404],[405,436],[437,452],[453,468],[469,488],[489,502],[503,526],[527,546],[547,554],[555,574],[575,592],[593,604],[605,614],[615,632],[633,642],[643,664],[665,678],[679,698],[699,718],[719,728],[729,740],[741,758],[759,778],[779,792],[793,804],[805,816],[817,834],[835,852],[853,878],[879,892],[893,918],[919,934],[935,952],[953,980],[981,996],[997,1006],[1007,1020],[1021,1044],[1045,1054],[1055,1070],[1071,1076],[1077,1088],[1089,1096],[1097,1114],[1115,1132],[1133,1148],[1149,1164],[1165,1192],[1193,1208],[1209,1218],[1219,1228],[1229,1234],[1235,1266],[1267,1276],[1277,1298],[1299,1314],[1315,1336],[1337,1352],[1353,1380],[1381,1394],[1395,1408],[1409,1420],[1421,1434],[1435,1454],[1455,1472],[1473,1482],[1483,1508],[1509,1524],[1525,1544],[1545,1558],[1559,1588],[1589,1606],[1607,1628],[1629,1642],[1643,1666],[1667,1678],[1679,1698],[1699,1718],[1719,1732],[1733,1740]];
    const chapterForPage=(a,b=a)=>{
      if(b<a||b-a>35)return null;
      const idx=CHAPTER_RANGES.findIndex(([lo,hi])=>a>=lo&&b<=hi);
      return idx>=0?String(idx+1):null;
    };
    const EXT_SOURCE_RE=/\b(?:Harrison|NEJM|N\s+Engl\s+J\s+Med|Lancet|JAMA|BMJ|Blood|Haematologica|Beers\s+Criteria|Brookdale|VasCog|Circular|Procedure|Law|Act|FIM|ACHIEVE|REGAIN|SPORT|ASCO[\u2013-]SIO|Choosing\s+Wisely|Handbook|Yearbook|Infographic|AHA\/ASA|ADA|ESC|EACTS|Studenski|Swanson|Robinson|(?:20th|21st|22nd)\s+ed(?:ition|\.)?)\b|\u05d7\u05d5\u05d6\u05e8|\u05e0\u05d5\u05d4\u05dc|\u05d7\u05d5\u05e7/i;
    const HAZZARD_WORD_RE=/(?:\bHazzard\b|\u05d4\u05d6\u05d0\u05e8\u05d3|\u05d4\u05d0\u05d6\u05d0\u05e8\u05d3)/i;
    function sentenceStartBefore(text,end){
      for(let i=end-2;i>=0;i--){
        const ch=text[i];
        if(ch==='\n'||ch===';')return i+1;
        if(ch==='.'&&/\s/.test(text[i+1])){
          const prev=(text.slice(Math.max(0,i-6),i).match(/([A-Za-z]+)$/)?.[1]||'').toLowerCase();
          if(['p','pp','ch','chap','fig','ed','al','vs','e','g'].includes(prev))continue;
          return i+2;
        }
      }
      return 0;
    }
    function clauseHasExternalSource(text,index){
      const slice=text.slice(0,index),open=slice.lastIndexOf('(');
      // Brackets straight after another book's page or chapter cite that book: "Harrison 22e, p. 126 (Table 18-4)".
      if(open>slice.lastIndexOf(')')&&!HAZZARD_WORD_RE.test(slice.slice(open))&&/\b(?:pp?|ch(?:ap(?:ter)?)?)\.?\s*[\d\s,\u2013-]+$/i.test(slice.slice(0,open))&&clauseHasExternalSource(text,open))return true;
      const cut=Math.max(slice.lastIndexOf('('),sentenceStartBefore(slice,slice.length));
      const clause=slice.slice(cut);
      if(!EXT_SOURCE_RE.test(clause))return false;
      const lastExt=Math.max(...[...clause.matchAll(new RegExp(EXT_SOURCE_RE.source,'gi'))].map(m=>m.index));
      const lastHaz=[...clause.matchAll(new RegExp(HAZZARD_WORD_RE.source,'gi'))].pop()?.index??-1;
      return lastExt>lastHaz;
    }
    function hasExplicitHazzardAttribution(text,index){
      const sent=text.slice(sentenceStartBefore(text,index),index);
      const hazMatches=[...sent.matchAll(new RegExp(HAZZARD_WORD_RE.source,'gi'))];
      if(!hazMatches.length)return false;
      const afterHaz=sent.slice(hazMatches.at(-1).index);
      if(/\b(?:7e|7th)\b|\u05de\u05d4\u05d3\u05d5\u05e8\u05d4\s*7/i.test(afterHaz))return false;
      return !EXT_SOURCE_RE.test(afterHaz);
    }
    function linkifyCitations(root,chapter,options={}){
      const base=String(chapter||'').replace(/s$/,'');
      if(!root||root.nodeType===1&&!isProseNode(root)||!/^\d+$/.test(base))return;
      const ownIdx=Number(base)-1;
      if(ownIdx<0||ownIdx>=CHAPTER_RANGES.length)return;
      const skipBase='a,button,summary,code,pre,script,style,textarea,input,select,template,.pg,.sr-only,cite.study-locator,.study-current-practice,.note,blockquote,.law-cards,.law-lessons,.memory-aid-source';
      const skipSelector=options.allowCram?skipBase+',[data-reader-metadata]:not([data-reader-metadata="cram-panel"])':skipBase+',[data-reader-metadata]';
      const walker=proseWalker(root,{
        acceptNode(n){
          if(!n.data.trim()||!/\d/.test(n.data))return NodeFilter.FILTER_REJECT;
          return n.parentElement?.closest(skipSelector)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;
        }
      });
      const textNodes=[];
      while(walker.nextNode())textNodes.push(walker.currentNode);
      const citeRe=/\b(?:(TABLES|Tables|FIGURES|Figures|FIGS\.?|Figs\.?)\s+(\d{1,3}[-–]\d+[a-z]?(?:\s*(?:,|&|and|to)\s*\d{1,3}[-–]\d+[a-z]?)+)|(TABLE|Table|FIGURE|Figure|FIG\.?|Fig\.?)\s+(\d{1,3})[-–](\d+[a-z]?))\b|\b(?:[Pp]rinted\s+)?(?:pp\.?\s*|p\.\s*|pages?\s+|p(?=\d))(\d{1,4}(?:\s*[–-]\s*\d{1,4})?(?:\s*(?:,|and)\s*\d{1,4}(?:\s*[–-]\s*\d{1,4})?)*)/g;
      const makeLink=(href,text,isPage)=>{
        const a=document.createElement('a');
        a.href=href;
        if(isPage)a.className='pg-cite';
        a.textContent=text;
        return a;
      };
      // Keep an authored printed page number when its link names the wrong chapter.
      for(const link of root.querySelectorAll('a[href^="?chapter="]')){
        if(!isProseNode(link))continue;
        const ref=/^\?chapter=(\d+)#p(\d+)\\?$/.exec(link.getAttribute('href'));if(!ref)continue;
        const ch=chapterForPage(+ref[2],+ref[2]);if(ch)link.setAttribute('href','?chapter='+ch+'#p'+ref[2]);
      }
      const citeBlockCache=new Map();
      const getCiteBlockInfo=block=>{
        if(!block)return null;
        let info=citeBlockCache.get(block);
        if(!info){
          const offsets=new WeakMap(),parts=[];let len=0;
          const w=proseWalker(block);
          let cur;
          while((cur=w.nextNode())){offsets.set(cur,len);parts.push(cur.data);len+=cur.data.length;}
          info={full:parts.join(''),offsets};
          citeBlockCache.set(block,info);
        }
        return info;
      };
      for(const node of textNodes){
        const text=node.data;
        citeRe.lastIndex=0;
        if(!citeRe.test(text))continue;
        const inNonHazzard=Boolean(node.parentElement?.closest('[data-non-hazzard="1"]'));
        const block=node.parentElement?.closest('p,li,td,th,dd,dt,h3,h4,blockquote,.memory-aid');
        const bInfo=getCiteBlockInfo(block);
        const fullBlockText=bInfo?bInfo.full:text;
        if(inNonHazzard&&!HAZZARD_WORD_RE.test(fullBlockText))continue;
        const nodeStart=bInfo?(bInfo.offsets.get(node)??0):0;
        const blockPrefix=bInfo?fullBlockText.slice(0,nodeStart):'';
        citeRe.lastIndex=0;
        let last=0,frag=null,m;
        while((m=citeRe.exec(text))){
          const fullStart=blockPrefix.length+m.index;
          const fullText=blockPrefix+text;
          const explicitHaz=hasExplicitHazzardAttribution(fullText,fullStart);
          if(inNonHazzard?!explicitHaz:clauseHasExternalSource(fullText,fullStart))continue;
          if(m[1]){
            // Multi-object list e.g. Tables 8-1 & 8-2 or Figures 50-1 to 50-3
            const kind=/^t/i.test(m[1])?'table':'figure';
            const listStart=m.index+m[0].indexOf(m[2]);
            const parts=[];
            let subLast=0,subM;
            const itemRe=/(\d{1,3})[-–](\d+[a-z]?)/gi;
            let allValid=true;
            while((subM=itemRe.exec(m[2]))){
              const chN=Number(subM[1]);
              if(chN<1||chN>108){allValid=false;break;}
              parts.push({start:subM.index,end:subM.index+subM[0].length,ch:String(chN),num:subM[2].toLowerCase(),text:subM[0]});
            }
            if(!allValid||!parts.length)continue;
            frag||=document.createDocumentFragment();
            if(m.index>last)frag.append(text.slice(last,m.index));
            frag.append(text.slice(m.index,listStart));
            for(const p of parts){
              if(p.start>subLast)frag.append(m[2].slice(subLast,p.start));
              frag.append(makeLink('?chapter='+p.ch+'#book-'+kind+'-'+p.ch+'-'+p.num,p.text,false));
              subLast=p.end;
            }
            if(subLast<m[2].length)frag.append(m[2].slice(subLast));
            last=m.index+m[0].length;
            continue;
          }
          if(m[3]){
            // Single Table/Figure ch-num
            const chN=Number(m[4]);
            if(chN<1||chN>108)continue;
            const kind=/^t/i.test(m[3])?'table':'figure';
            const ch=String(chN),num=m[5].toLowerCase();
            frag||=document.createDocumentFragment();
            if(m.index>last)frag.append(text.slice(last,m.index));
            frag.append(makeLink('?chapter='+ch+'#book-'+kind+'-'+ch+'-'+num,m[0],false));
            last=m.index+m[0].length;
            continue;
          }
          if(m[6]){
            // An undotted compact locator needs citation context. In prose
            // p16, p53 and related protein names are ordinary clinical text.
            if(/^p\d/i.test(m[0])){
              const end=fullStart+m[0].length,after=fullBlockText.slice(end);
              if(/^[\p{L}\d/]/u.test(after))continue;
              const before=fullBlockText.slice(0,fullStart);
              const open=Math.max(before.lastIndexOf('('),before.lastIndexOf('['));
              const close=after.search(/[)\]]/);
              const bracket=open>=0&&close>=0&&!/[)\]]/.test(before.slice(open+1))&&
                HazzardChapterContent.isCitationAside(fullBlockText.slice(open,end+close+1));
              if(!bracket&&!explicitHaz&&!/^(?:sources?|references?|printed)\b/i.test(fullBlockText.trim()))continue;
            }
            // Page mention / list
            const sentBefore=fullText.slice(sentenceStartBefore(fullText,fullStart),fullStart);
            const qualMatches=[...sentBefore.matchAll(/\bCh(?:apter)?\.?\s*(\d{1,3})\b/gi)];
            const lastQual=qualMatches.pop();
            const qualCh=lastQual&&Number(lastQual[1])>=1&&Number(lastQual[1])<=108&&!/[)]/.test(sentBefore.slice(lastQual.index))?Number(lastQual[1]):0;
            const listStr=m[6],listOffset=m[0].length-listStr.length;
            const segs=[...listStr.matchAll(/(\d{1,4})(?:\s*[–-]\s*(\d{1,4}))?/g)].map(sm=>({start:sm.index,end:sm.index+sm[0].length,a:Number(sm[1]),b:sm[2]?Number(sm[2]):Number(sm[1]),text:sm[0]}));
            const fitsRange=(range)=>segs.some(s=>s.a>=range[0]&&s.b<=range[1]&&s.b>=s.a&&s.b-s.a<=35);
            const useQual=qualCh&&fitsRange(CHAPTER_RANGES[qualCh-1]);
            const allowedRange=useQual?CHAPTER_RANGES[qualCh-1]:CHAPTER_RANGES[ownIdx];
            const targetCh=useQual?String(qualCh):base;
            let validCount=0;
            const spans=segs.map(s=>{
              let ok=s.a>=allowedRange[0]&&s.b<=allowedRange[1]&&s.b>=s.a&&s.b-s.a<=35;
              let ch=targetCh;
              if(!ok&&!useQual&&explicitHaz){
                const resolvedCh=chapterForPage(s.a,s.b);
                if(resolvedCh){ok=true;ch=resolvedCh;}
              }
              if(ok)validCount++;
              return {...s,ok,ch};
            });
            if(!validCount)continue;
            frag||=document.createDocumentFragment();
            if(m.index>last)frag.append(text.slice(last,m.index));
            if(spans.length===1&&spans[0].ok){
              frag.append(makeLink('?chapter='+spans[0].ch+'#p'+spans[0].a,m[0],true));
            }else{
              let subLast=0;
              const prefix=m[0].slice(0,listOffset);
              if(spans[0].ok){
                frag.append(makeLink('?chapter='+spans[0].ch+'#p'+spans[0].a,prefix+spans[0].text,true));
                subLast=spans[0].end;
              }else{
                frag.append(prefix);
              }
              for(let i=(spans[0].ok?1:0);i<spans.length;i++){
                const sp=spans[i];
                if(sp.start>subLast)frag.append(listStr.slice(subLast,sp.start));
                if(sp.ok)frag.append(makeLink('?chapter='+sp.ch+'#p'+sp.a,sp.text,true));
                else frag.append(sp.text);
                subLast=sp.end;
              }
              if(subLast<listStr.length)frag.append(listStr.slice(subLast));
            }
            last=m.index+m[0].length;
          }
        }
        if(frag){
          if(last<text.length)frag.append(text.slice(last));
          node.replaceWith(frag);
        }
      }
    }
    function findStudyTarget(copy,studyQ,studyP){
      if(!copy)return null;
      // wide: also "Page 12" and lists such as "p. 194, 197–200" (generate_startup_data.py reads the same).
      const itemMentionsPage=(el,p,wide)=>{
        if(!(p>0))return false;
        for(const a of el.querySelectorAll('a[href*="#p"]')){
          const m=(a.getAttribute('href')||'').match(/#p(\d+)\b/);
          if(m&&Number(m[1])===p)return true;
        }
        if(!wide){
          for(const pm of el.textContent.matchAll(/\b(?:pp?\.?\s*|p(?=\d))(\d{1,4})(?:\s*[–-]\s*(\d{1,4}))?/gi)){
            const a=Number(pm[1]),b=pm[2]?Number(pm[2]):a;
            if(a<=p&&p<=b)return true;
          }
          return false;
        }
        // A numeric label on the next chart row is not the end of this page range.
        for(const pm of el.textContent.matchAll(/\b(?:pages?\s+|pp?\.?\s*)(?=\d)([\d \t\u00a0,–-]+)/gi)){
          for(const seg of pm[1].split(',')){
            const ds=[...seg.matchAll(/\d+/g)].map(x=>Number(x[0]));
            if(ds.length&&ds[0]<=p&&p<=(ds.length>1?ds[1]:ds[0]))return true;
          }
        }
        return false;
      };
      const resolveMemoryAid=(aid,p)=>{
        if(!aid)return null;
        if(p>0){
          const lis=[...aid.querySelectorAll('li')].filter(li=>itemMentionsPage(li,p));
          if(lis.length===1)return lis[0];
        }
        return aid.querySelector('h3')||aid;
      };
      // wide: a book table or figure, a flow diagram or a table row, whose page cite sits in a caption or Source cell the
      // layout hides.
      const wrap=(el,wide)=>{
        if(!el)return null;
        if(el.matches('.reading-asked')){
          const title=el.closest('.reading-table-frame')?.querySelector('.reading-table-title');
          if(title)return title;
          // Harrison places its Asked link after the section it teaches.
          // Start at that section, not at the link below its last paragraph.
          if(/^H\d+s$/.test(copy.dataset.chapterId)){
            let block=el.closest('p');
            while(block&&!block.matches('h2,h3'))block=block.previousElementSibling;
            if(block)return block;
          }
        }
        // Authored stand-alone markers prefix their teaching block. Markdown
        // wraps the marker in an empty paragraph, which has no visible line.
        const marker=el.matches('span[data-exam-ids],span[data-practice-ids]')?el.closest('p'):null;
        if(marker&&!marker.textContent.trim()&&marker.children.length===1){
          const block=marker.nextElementSibling;
          if(block?.matches('p,ul,ol,h2,h3,h4,figure,.table-wrap'))return block;
        }
        const aid=el.closest('.memory-aid');
        if(aid){
          const li=el.closest('li');
          if(li&&aid.contains(li))return li;
          return resolveMemoryAid(aid,studyP);
        }
        return el.closest(wide?'li,p,tr,figure,.study-self-check,.study-question-row':'li,p,.study-self-check,.study-question-row')||el;
      };
      // Every match in priority order; the first one the open view shows wins: a passage naming the question, then a
      // passage citing its page, then a section's Asked chip listing the question, then a table row, book figure,
      // diagram or page list citing its page. Only teaching text is a target: never Test yourself, a bare Sources line or
      // page link, a match the open view hides (a Revision-only memory hook) or a neighbour of one; with none, none
      // (generate_startup_data.py's studyPassages agree, so such a question gets no link).
      const found=[],askedIn=[];
      if(studyQ){
        const matchesQ=el=>{
          if((el.dataset?.examIds||'').split(/\s+/).includes(studyQ))return true;
          if((el.dataset?.practiceIds||'').split(/\s+/).includes(studyQ))return true;
          if(el.tagName==='A'){
            try{return new URL(el.getAttribute('href'),location.href).searchParams.get('q')===studyQ;}catch{return (el.getAttribute('href')||'').includes(studyQ);}
          }
          return false;
        };
        const all=[...copy.querySelectorAll('[data-exam-ids],[data-practice-ids],a[href*="q="]')];
        found.push(...all.filter(el=>!el.closest('.chapter-exam-membership,.study-test')&&matchesQ(el)).map(el=>wrap(el)));
        // A section's Asked chip lists the questions asked on it (?session=id,id,...).
        const asked=el=>{try{return (new URL(el.getAttribute('href'),location.href).searchParams.get('session')||'').split(',').includes(studyQ);}catch{return false;}};
        askedIn.push(...[...copy.querySelectorAll('a[href*="session="]')].filter(el=>!el.closest('.chapter-exam-membership,.study-test')&&asked(el)).map(el=>wrap(el)));
      }
      const byPage=[],wider=[];
      if(studyP>0){
        const skip='.chapter-exam-membership,.study-test,.study-current-practice';
        for(const aid of copy.querySelectorAll('.memory-aid[data-study-pages]')){
          if(aid.matches(skip)||aid.closest('[data-non-hazzard]'))continue;
          for(const seg of aid.dataset.studyPages.split(',')){
            const ds=[...seg.matchAll(/\d+/g)].map(x=>Number(x[0]));
            if(ds.length===1&&ds[0]===studyP||ds.length>=2&&ds[0]<=studyP&&studyP<=ds[1]){byPage.push(resolveMemoryAid(aid,studyP));break;}
          }
        }
        for(const link of copy.querySelectorAll('a[href*="#p"]')){
          if(link.closest(skip))continue;
          const m=(link.getAttribute('href')||'').match(/#p(\d+)\b/);
          if(m&&Number(m[1])===studyP){byPage.push(wrap(link));wider.push(wrap(link,true));}
        }
        for(const block of copy.querySelectorAll('li,p,.memory-aid')){
          if(block.closest(skip+', [data-non-hazzard]')||block.matches('.memory-aid-source')||block.querySelector('li,p'))continue;
          if(itemMentionsPage(block,studyP))byPage.push(wrap(block));
        }
        for(const block of copy.querySelectorAll('li,p,tr,figure,pre:has(>code:is(.language-flow,.language-chart))')){
          if(block.closest(skip)||block.querySelector('li,p'))continue;
          if(block.closest('[data-non-hazzard]')){
            // A comparison table inside another book's notes can have its
            // own Hazzard column. Only that column cites this edition.
            const col=block.closest('table')?.tHead?.rows[0];
            const index=col&&[...col.cells].findIndex(c=>/^Hazzard\b/i.test(c.textContent.trim()));
            const cell=block.cells?.[index];
            if(cell&&itemMentionsPage(cell,studyP,true))wider.push(block);
            continue;
          }
          if(itemMentionsPage(block,studyP,true))wider.push(wrap(block,true));
        }
      }
      const bare=el=>!!el?.closest('.section-sources,.reading-source-former,.reading-sources,.reading-section-footer,.reading-page-choice');
      found.push(...byPage.filter(el=>!bare(el)),...askedIn,...wider.filter(el=>!bare(el)));
      const mode=copy.dataset.summaryMode,hiddenHere=mode==='quick'?'[data-reading-full-only]':mode==='full'?'[data-reading-quick-only]':null;
      // Shown: on screen, or inside a fold that reveal opens.
      const here=el=>el&&!(hiddenHere&&el.closest(hiddenHere));
      const shown=el=>!el.closest('[hidden],.reading-source-former,.reading-tested-former,.reading-page-choice,.study-question-row,.article-question,.study-test,.chapter-exam-membership')&&
        (el.getBoundingClientRect().height>0||el.closest('details:not([open])'));
      return found.find(el=>here(el)&&shown(el))||null;
    }
    return {mount, applyTopicOrder, reveal, indexBookObjects, structured, israelHeading, prepareWording, needsPriorWording, decorateAbbreviations, hideAbbrTip, showReadingNote, linkifyCitations, chapterForPage, findStudyTarget};
  })();
