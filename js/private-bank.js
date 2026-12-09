/* Private packs in the reader (this device only). Packs are imported on private-pack.html into the IndexedDB
   database hazzard-private-packs-v1; this file only reads it, never creates or changes it, and closes it at once.
   - Questions of an imported pack join the question bank as practice items (kind 'practice', mockEligible false,
     so official mocks and exam simulations never draw them). Their HTML is carried behind PRIVATE_MARK and drawn
     by html() through an allow-list rebuild, so the bank's Markdown renderer never sees it.
   - Notes of a v2 pack are drawn at the end of their chapter's Summary, inside the Ham's section, as reader
     metadata: no highlight unit, no stored value.
   A device without a pack sees nothing of this: no database is opened or created and no item is added. */
window.HazzardPrivateBank = (() => {
  'use strict';
  const DB_NAME = 'hazzard-private-packs-v1', MARK = '⁣⁤⁣';
  const LABELS = {'harrison-rq': 'Harrison 22e review question'};
  let loading = null;

  // Open only an existing database: a first-time open is aborted inside onupgradeneeded, so nothing is created.
  function open() {
    return new Promise(resolve => {
      if (!self.indexedDB) { resolve(null); return; }
      const check = indexedDB.databases ? indexedDB.databases().then(list => list.some(d => d.name === DB_NAME)).catch(() => true) : Promise.resolve(true);
      check.then(exists => {
        if (!exists) { resolve(null); return; }
        let request;
        try { request = indexedDB.open(DB_NAME); } catch { resolve(null); return; }
        request.onupgradeneeded = event => { if (event.oldVersion === 0) request.transaction.abort(); };
        request.onsuccess = () => { const base = request.result; base.onversionchange = () => base.close(); resolve(base); };
        request.onerror = event => { event.preventDefault?.(); resolve(null); };
        request.onblocked = () => resolve(null);
      });
    });
  }
  function getAll(base, store) {
    return new Promise(resolve => {
      if (!base.objectStoreNames.contains(store)) { resolve([]); return; }
      try {
        const request = base.transaction([store], 'readonly').objectStore(store).getAll();
        request.onsuccess = () => resolve(request.result || []);
        request.onerror = () => resolve([]);
      } catch { resolve([]); }
    });
  }
  function load() {
    return loading ||= open().then(async base => {
      if (!base) return {packs: [], questions: [], notes: []};
      try {
        const [packs, questions, notes] = await Promise.all([getAll(base, 'packs'), getAll(base, 'questions'), getAll(base, 'notes')]);
        return {packs, questions, notes};
      } finally { base.close(); }
    }).catch(() => ({packs: [], questions: [], notes: []}));
  }

  // ---- Allow-list rebuild (same rules as the import page): basic formatting, lists, tables, figures, pack images
  const KEEP = new Set('p div span br b strong i em u sup sub small ul ol li table thead tbody tfoot tr td th caption h3 h4 h5 h6 img hr blockquote pre code dl dt dd figure figcaption'.split(' '));
  const DROP = new Set('script style iframe frame frameset object embed svg math template noscript link meta base form input button textarea select option audio video source track canvas title head'.split(' '));
  function rebuild(html, pack) {
    const source = new DOMParser().parseFromString('<!doctype html><body>' + String(html ?? ''), 'text/html').body;
    const out = document.createElement('div');
    const walk = (from, to, depth) => {
      for (const node of from.childNodes) {
        if (node.nodeType === Node.TEXT_NODE) { to.append(document.createTextNode(node.data)); continue; }
        if (node.nodeType !== Node.ELEMENT_NODE || depth > 60) continue;
        const tag = node.localName;
        if (DROP.has(tag)) continue;
        if (!KEEP.has(tag)) { walk(node, to, depth + 1); continue; }
        if (tag === 'img') {
          const number = node.getAttribute('data-pack-img');
          if (!/^\d{1,5}$/.test(number || '') || !pack) continue;
          const img = document.createElement('img');
          img.setAttribute('data-pack-img', number); img.setAttribute('data-pack', pack);
          img.setAttribute('alt', (node.getAttribute('alt') || '').slice(0, 400)); img.setAttribute('decoding', 'async');
          to.append(img); continue;
        }
        const element = document.createElement(tag);
        if (tag === 'td' || tag === 'th') for (const name of ['colspan', 'rowspan']) {
          const value = node.getAttribute(name);
          if (value && /^\d{1,2}$/.test(value) && Number(value) > 1) element.setAttribute(name, value);
        }
        walk(node, element, depth + 1);
        to.append(element);
      }
    };
    walk(source, out, 0);
    for (const table of out.querySelectorAll('table')) {
      const wrap = document.createElement('div'); wrap.className = 'private-table-scroll'; wrap.tabIndex = 0;
      table.replaceWith(wrap); wrap.append(table);
    }
    return out;
  }
  // Bank renderer hook: rich() hands over any value that starts with MARK. Value = MARK + pack id + MARK + HTML.
  function html(value) {
    const text = String(value ?? '');
    if (!text.startsWith(MARK)) return '';
    const rest = text.slice(MARK.length), cut = rest.indexOf(MARK);
    const pack = cut >= 0 ? rest.slice(0, cut) : '', body = cut >= 0 ? rest.slice(cut + MARK.length) : rest;
    return rebuild(body, pack).innerHTML;
  }
  const plain = value => { const text = String(value ?? ''); return text.startsWith(MARK) ? rebuild(html(text)).textContent.replace(/\s+/g, ' ').trim() : text; };

  // Pack images are filled in wherever they appear (bank, explanation, Summary notes) from the images store.
  let filling = null;
  const imageURLs=new Map();
  function releaseDetachedImages(){
    for(const [image,url] of imageURLs)if(!image.isConnected){URL.revokeObjectURL(url);image.removeAttribute('src');delete image.dataset.packLoading;imageURLs.delete(image);}
  }
  async function fillImages() {
    releaseDetachedImages();
    const imgs = [...document.querySelectorAll('img[data-pack-img][data-pack]:not([src]):not([data-pack-loading])')];
    if (!imgs.length) return;
    for (const img of imgs) img.dataset.packLoading = '';
    const base = await open();
    if (!base) return;
    try {
      for (const img of imgs) {
        await new Promise(resolve => {
          try {
            const request = base.transaction(['images'], 'readonly').objectStore('images').get(img.dataset.pack + '|' + img.dataset.packImg);
            request.onsuccess = () => { const blob = request.result?.blob; if (blob && img.isConnected) {const url=URL.createObjectURL(blob);imageURLs.set(img,url);img.src=url;} resolve(); };
            request.onerror = () => resolve();
          } catch { resolve(); }
        });
      }
    } finally { base.close(); }
  }
  function watchImages() {
    if (filling) return;
    filling = new MutationObserver(() => { clearTimeout(watchImages.timer); watchImages.timer = setTimeout(fillImages, 30); });
    filling.observe(document.body, {childList: true, subtree: true});
    fillImages();
  }

  // ---- Questions for the bank ---------------------------------------------------------------------------
  // Topic of an item: the bank topic the pack maps it to (or "Harrison: <pack topic>"). A name the bank does not have
  // gets an id from the name itself (300-999, clear of the bank's own 0-56), so importing or removing another pack
  // never moves it and a saved topic keeps pointing at the same subject on any device. Two names hashing to one
  // slot take the next free slot in name order; past 700 extra names, later names share a slot rather than loop.
  let bankTopics = null, extraTopics = new Map();
  function extraTopicIds(names) {
    const ids = new Map(), taken = new Set();
    for (const name of [...names].sort()) {
      let h = 0x811c9dc5;
      for (let i = 0; i < name.length; i++) h = Math.imul(h ^ name.charCodeAt(i), 0x01000193);
      const home = 300 + (h >>> 0) % 700;
      let id = home;
      // At most one pass over the range: with all 700 slots taken, the name shares its home slot instead.
      for (let tries = 0; taken.has(id) && tries < 700; tries++) id = id === 999 ? 300 : id + 1;
      if (taken.has(id)) id = home;
      taken.add(id); ids.set(name, id);
    }
    return ids;
  }
  const bankTopicList = () => bankTopics ||= fetch('data/mcq/topics.json').then(r => r.json()).catch(() => []);
  const topicName = rec => rec.bankTopic || 'Harrison: ' + (rec.topic || 'Other');
  // Bank id of an imported question: its pack and its own id together (two packs' "q1" stay apart), in the one
  // shape the bank's stores accept. Same pack and id -> same bank id on every load and device.
  function bankId(pack, id) {
    const text = pack + '|' + id;
    let a = 0x811c9dc5, b = 0x9747b28c;
    for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); b ^= b >>> 15; }
    return 'pq-' + (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
  }
  async function questions() {
    const data = await load();
    if (!data.questions.length) return [];
    const list = await bankTopicList();
    extraTopics = extraTopicIds(new Set(data.questions.map(topicName).filter(name => !list.includes(name))));
    const indexOf = name => list.includes(name) ? list.indexOf(name) : extraTopics.get(name);
    const strip = value => String(value ?? '').replace(/\s*\n\s*/g, ' ');
    const items = data.questions.map(rec => {
      const topic = indexOf(topicName(rec)), wrap = value => MARK + rec.pack + MARK + strip(value);
      const label = LABELS[rec.pack] || (data.packs.find(p => p.id === rec.pack)?.title || 'Private pack question');
      return {id: bankId(rec.pack, rec.id), packQuestionId: rec.id, kind: 'practice', privatePack: rec.pack, t: label, sourceLine: rec.sourceLine || label,
        source: 'private-pack', topic, topics: [topic], ...(rec.hazzardChapter ? {chapter: rec.hazzardChapter} : {}),
        q: wrap(rec.stem), o: rec.options.map(wrap), c: rec.answer, accepted: [rec.answer],
        explanation: wrap(rec.explanation), mockEligible: false, harrisonChapters: rec.chapters || []};
    });
    watchImages();
    return items;
  }
  // mcq.js topic list: the bank's own topics, with this device's extra pack topics at their own ids (none without a pack).
  async function topics(list) {
    const data = await load();
    if (!data.questions.length) return list;
    await questions();
    const out = list.slice();
    for (const [name, id] of extraTopics) out[id] = name;
    return out;
  }
  // Ids of the extra pack topics, for the bank's Topic filter (built-in topics are listed by category).
  const extraTopicChoices = () => [...extraTopics].map(([name, id]) => [String(id), name]);

  // ---- Notes in the Summary -----------------------------------------------------------------------------
  async function decorateStudy(copy, chapter) {
    if (!copy || !/^\d+s$/.test(String(chapter)) || copy.querySelector('[data-reader-metadata="private-notes"]')) return;
    const data = await load(), number = String(chapter).slice(0, -1);
    const notes = data.notes.filter(n => n.hazzardChapter === number).sort((a, b) => Number(a.sourceChapter) - Number(b.sourceChapter) || a.id.localeCompare(b.id));
    if (!notes.length || !copy.isConnected && !copy._mounting) return;
    const box = document.createElement('div');
    box.className = 'hams-notes private-notes'; box.dataset.readerMetadata = 'private-notes';
    for (const note of notes) {
      const h = document.createElement('h3'); h.textContent = note.title; box.append(h);
      for (const section of note.sections) {
        const pages=[...new Set(section.points.map(point=>String(point.page||'').trim()).filter(Boolean))];
        const sharedPage=pages.length===1&&section.points.every(point=>String(point.page||'').trim()===pages[0]);
        if (section.heading) {
          const heading=document.createElement('h4');heading.textContent=section.heading;
          if(sharedPage)heading.append(' · p. '+pages[0]);
          box.append(heading);
        }
        const group=document.createElement('div');box.append(group);
        let list = null;
        for (const point of section.points) {
          const body = rebuild(point.html, note.pack);
          const content=[...body.childNodes].filter(node=>node.nodeType!==Node.TEXT_NODE||node.textContent.trim());
          const media=content.length===1&&content[0].nodeType===Node.ELEMENT_NODE?content[0]:null;
          let figure=media?.matches('figure')?media:null;
          const standaloneTable=media?.matches('.private-table-scroll')?media:null;
          if(standaloneTable){figure=document.createElement('figure');figure.append(standaloneTable);}
          for(const wrap of (figure||body).querySelectorAll('.private-table-scroll')){
            const table=wrap.querySelector('table');if(!table)continue;
            wrap.classList.add('table-wrap');const button=document.createElement('button');
            button.type='button';button.className='open-table';button.textContent='Open table';
            button.setAttribute('aria-label','Open private study table in full screen');table.before(button);
          }
          if (figure) {
            group.append(figure); list = null; continue;
          }
          if (!list) { list = document.createElement('ul'); group.append(list); }
          const li = document.createElement('li'); li.append(...body.childNodes);list.append(li);
        }
        if(!(sharedPage&&section.heading)&&pages.length){
          const source=document.createElement('p');source.className='section-sources';
          source.textContent='Ham’s '+(pages.length>1?'pp. ':'p. ')+pages.join(', ');group.append(source);
        }
        HazzardChapterContent.wrapInlineCitations(group,{studySources:true});
        HazzardReading.sourceSections(group);
      }
    }
    // The Summary renders in steps (sections, then their regrouping and order): place the notes once it has settled.
    await settled(copy);
    if (!copy.isConnected || copy.querySelector('[data-reader-metadata="private-notes"]')) return;
    const fold=copy.querySelector('details[data-reading-extra="hams"]');
    if(fold){fold.append(box);watchImages();return;}
    const section = copy.querySelector(':scope > #hams-8e');
    const after = section?.nextElementSibling?.matches('.hams-notes') ? section.nextElementSibling : null;
    if (after) after.append(box);
    else {
      const fold=document.createElement('details'),heading=document.createElement('summary');
      fold.className='reading-extra';fold.dataset.readingExtra='hams';heading.textContent='From Ham’s Primary Care Geriatrics 8e';fold.append(heading,box);
      const tail = [...copy.children].find(el => el.matches(TRAILING));
      if (tail) tail.before(fold); else copy.append(fold);
    }
    watchImages();
  }
  const TRAILING = '.chapter-nav,.study-flashcards,[data-study-flashcards],.memory-aids,#memory-aids,[data-reader-metadata="memory-aids"],.study-cram,.endcap';
  // Resolves when the element's children have not changed for 400 ms (at most 15 s).
  function settled(el) {
    return new Promise(resolve => {
      let timer = 0;
      const done = () => { observer.disconnect(); clearTimeout(cap); resolve(); };
      const observer = new MutationObserver(() => { clearTimeout(timer); timer = setTimeout(done, 400); });
      observer.observe(el, {childList: true});
      const cap = setTimeout(done, 15000);
      timer = setTimeout(done, 400);
    });
  }
  async function summary() {
    const data = await load();
    return {questions: data.questions.length, noteChapters: new Set(data.notes.map(n => n.hazzardChapter)).size, packs: data.packs.length};
  }
  return {MARK, html, plain, questions, topics, extraTopicChoices, decorateStudy, summary};
})();
