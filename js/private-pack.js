/* Private question packs (private-pack.html, opened from Settings and from Practice > More tools).
   A pack is a JSON file ("hazzard-private-pack-v1": questions; "-v2": questions and/or Study notes) the reader
   imports from this device with a file picker. Its questions, notes, images, the answers given here and the
   current session live only in this browser's IndexedDB database hazzard-private-packs-v1. Nothing here fetches
   or uploads anything; the pack is never cached by the worker, backed up with the notebook or synced.
   In the reader, js/private-bank.js adds the imported questions to the question bank as practice items and shows
   the notes at the end of their chapter's Summary, on this device only.
   The reader's localStorage is only read (stage-a-display-v4: theme and text size), never written. */
(() => {
'use strict';

// ---- Theme and text size, read-only from the reader's display setting --------------------------------
const root = document.documentElement;
const darkQuery = matchMedia('(prefers-color-scheme: dark)');
let display = {};
function readDisplay() {
  try { const value = JSON.parse(localStorage.getItem('stage-a-display-v4')); display = value && typeof value === 'object' ? value : {}; }
  catch { display = {}; }
}
function applyDisplay() {
  const dark = display.theme === 'dark' || (display.theme !== 'light' && darkQuery.matches);
  root.dataset.theme = dark ? 'dark' : 'light';
  root.dataset.textSize = display.size || 'small';
  root.dataset.font = display.font === 'inter' ? 'inter' : 'noto';
  root.style.setProperty('--fs', String({small: 1, medium: 1.125, large: 1.25}[display.size] || 1));
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.content = getComputedStyle(document.documentElement).getPropertyValue('--page').trim();
}
readDisplay(); applyDisplay();
darkQuery.addEventListener?.('change', applyDisplay);
addEventListener('storage', event => { if (event.key === null || event.key === 'stage-a-display-v4') { readDisplay(); applyDisplay(); } });

// ---- Storage: one IndexedDB database, keys are "<pack id>|<item id>" --------------------------------
// v1 packs hold questions; v2 packs may also hold Study notes (shown by js/private-bank.js in the reader's Study pages).
const DB_NAME = 'hazzard-private-packs-v1', FORMAT = 'hazzard-private-pack-v1', FORMAT_V2 = 'hazzard-private-pack-v2';
const STORES = ['packs', 'questions', 'images', 'answers', 'sessions', 'notes'];
const PACK_ID = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/, QUESTION_ID = /^[A-Za-z0-9_.-]{1,80}$/;
const IMAGE_URI = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=\s]+)$/;
const key = (pack, id) => pack + '|' + id;
const range = pack => IDBKeyRange.bound(pack + '|', pack + '|￿');
let opening = null;
function db() {
  opening ||= new Promise((resolve, reject) => {
    if (!self.indexedDB) { reject(new UserError('This browser cannot store question packs.')); return; }
    // Version 2 adds the notes store; an existing version-1 database keeps every store and record as it is.
    const request = indexedDB.open(DB_NAME, 2);
    request.onupgradeneeded = () => {
      const base = request.result, has = name => base.objectStoreNames.contains(name);
      if (!has('packs')) base.createObjectStore('packs', {keyPath: 'id'});
      for (const name of ['questions', 'images', 'answers', 'notes']) if (!has(name)) base.createObjectStore(name, {keyPath: 'key'});
      if (!has('sessions')) base.createObjectStore('sessions', {keyPath: 'pack'});
    };
    request.onsuccess = () => { const base = request.result; base.onversionchange = () => { base.close(); opening = null; }; resolve(base); };
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new UserError('Close the reader’s other tabs and try again.'));
  }).catch(error => { opening = null; throw error; });
  return opening;
}
async function tx(stores, mode, body) {
  const base = await db();
  return new Promise((resolve, reject) => {
    const t = base.transaction(stores, mode), out = {};
    t.oncomplete = () => resolve(out.value);
    t.onabort = () => reject(t.error || new Error('The change was not saved.'));
    try { body(t, out); } catch (error) { try { t.abort(); } catch {} reject(error); }
  });
}
const result = (request, out) => { request.onsuccess = () => { out.value = request.result; }; };
const getAll = (store, pack) => tx([store], 'readonly', (t, out) => result(pack == null ? t.objectStore(store).getAll() : t.objectStore(store).getAll(range(pack)), out));
const getOne = (store, id) => tx([store], 'readonly', (t, out) => result(t.objectStore(store).get(id), out));

class UserError extends Error {}

// ---- Sanitiser: basic formatting, lists, tables and images only ------------------------------------
const KEEP = new Set('p div span br b strong i em u sup sub small ul ol li table thead tbody tfoot tr td th caption h3 h4 h5 h6 img hr blockquote pre code dl dt dd figure figcaption'.split(' '));
const DROP = new Set('script style iframe frame frameset object embed svg math template noscript link meta base form input button textarea select option audio video source track canvas title head'.split(' '));
const HTML_NS = 'http://www.w3.org/1999/xhtml';
/* Parses in an inert document (no scripts run, nothing loads) and rebuilds only allowed elements, with no
   attributes except table spans, image alt text and the pack's own image number. Links become plain text. */
function sanitize(html, makeImage) {
  const source = new DOMParser().parseFromString('<!doctype html><body>' + String(html ?? ''), 'text/html').body;
  const out = document.createDocumentFragment();
  const walk = (from, to, depth) => {
    for (const node of from.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) { to.append(document.createTextNode(node.data)); continue; }
      if (node.nodeType !== Node.ELEMENT_NODE || depth > 60) continue;
      const tag = node.localName;
      if (DROP.has(tag) || node.namespaceURI !== HTML_NS) continue;
      if (!KEEP.has(tag)) { walk(node, to, depth + 1); continue; }
      if (tag === 'img') { const img = makeImage(node); if (img) to.append(img); continue; }
      const element = document.createElement(tag);
      if (tag === 'td' || tag === 'th') {
        for (const name of ['colspan', 'rowspan']) {
          const value = node.getAttribute(name);
          if (value && /^\d{1,2}$/.test(value) && Number(value) > 1) element.setAttribute(name, value);
        }
      }
      walk(node, element, depth + 1);
      to.append(element);
    }
  };
  walk(source, out, 0);
  return out;
}
const altText = node => (node.getAttribute('alt') || '').slice(0, 400);
// Import: each distinct data: image becomes one numbered blob; the HTML keeps only its number.
function importHTML(html, images) {
  const holder = document.createElement('div');
  holder.append(sanitize(html, node => {
    const src = (node.getAttribute('src') || '').trim();
    if (!IMAGE_URI.test(src)) return null;
    let number = images.get(src);
    if (number == null) { number = images.size; images.set(src, number); }
    const img = document.createElement('img');
    img.setAttribute('data-pack-img', String(number));
    img.setAttribute('alt', altText(node));
    return img;
  }));
  return holder.innerHTML;
}
// Display: the stored HTML is cleaned again; images get their blob URL afterwards.
function displayHTML(html) {
  return sanitize(html, node => {
    const number = node.getAttribute('data-pack-img');
    if (!/^\d{1,5}$/.test(number || '')) return null;
    const img = document.createElement('img');
    img.dataset.packImg = number; img.alt = altText(node); img.decoding = 'async';
    return img;
  });
}
function imageBlob(uri) {
  const match = IMAGE_URI.exec(uri);
  const binary = atob(match[2].replace(/\s+/g, ''));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], {type: match[1]});
}

// ---- Pack file check ---------------------------------------------------------------------------------
const CHAPTER_ID = /^\d{1,3}$/;
// v2 notes: [{id, hazzardChapter, source, sourceChapter, title, sections: [{heading, points: [{html, page}]}]}].
function readNotes(list) {
  const seen = new Set(), notes = [];
  let skipped = 0;
  const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  for (const n of Array.isArray(list) ? list : []) {
    const sections = (Array.isArray(n?.sections) ? n.sections : []).map(s => ({
      heading: text(s?.heading, 200),
      points: (Array.isArray(s?.points) ? s.points : []).filter(p => typeof p?.html === 'string' && p.html.trim())
        .map(p => ({html: p.html, page: text(String(p.page ?? ''), 40)})),
    })).filter(s => s.points.length);
    const ok = n && typeof n.id === 'string' && QUESTION_ID.test(n.id) && !seen.has(n.id) && CHAPTER_ID.test(String(n.hazzardChapter ?? '')) && sections.length;
    if (!ok) { skipped++; continue; }
    seen.add(n.id);
    notes.push({id: n.id, hazzardChapter: String(n.hazzardChapter), source: text(n.source, 160), sourceChapter: text(String(n.sourceChapter ?? ''), 40),
      title: text(n.title, 200), sections});
  }
  return {notes, skipped};
}
function readPack(data) {
  const v2 = data?.format === FORMAT_V2;
  if (!data || typeof data !== 'object' || (data.format !== FORMAT && !v2)) throw new UserError('This file is not a question pack (format ' + FORMAT + ' or ' + FORMAT_V2 + ').');
  if (typeof data.id !== 'string' || !PACK_ID.test(data.id)) throw new UserError('The pack has no valid id.');
  const read = v2 ? readNotes(data.notes) : {notes: [], skipped: 0};
  if (v2 && Array.isArray(data.notes) && data.notes.length && !read.notes.length) throw new UserError('None of the pack’s notes could be read.');
  if (!Array.isArray(data.questions) || (!data.questions.length && !read.notes.length)) throw new UserError('The pack holds no questions.');
  const seen = new Set(), questions = [];
  let skipped = 0;
  for (const q of data.questions) {
    const options = Array.isArray(q?.options) ? q.options : [];
    const ok = q && typeof q.id === 'string' && QUESTION_ID.test(q.id) && !seen.has(q.id) && typeof q.stem === 'string' && q.stem.trim() &&
      options.length >= 2 && options.length <= 10 && options.every(o => typeof o === 'string') &&
      Number.isInteger(q.answer) && q.answer >= 0 && q.answer < options.length;
    if (!ok) { skipped++; continue; }
    seen.add(q.id);
    questions.push({
      id: q.id, stem: q.stem, options, answer: q.answer,
      explanation: typeof q.explanation === 'string' ? q.explanation : '',
      topic: typeof q.topic === 'string' && q.topic.trim() ? q.topic.trim().slice(0, 120) : 'Other',
      chapters: Array.isArray(q.chapters) ? q.chapters.filter(n => Number.isInteger(n) && n > 0 && n < 10000).slice(0, 20) : [],
      // Optional reader placement (Hazzard chapter, bank topic, source line); kept only when the pack carries it.
      ...(CHAPTER_ID.test(String(q.hazzardChapter ?? '')) ? {hazzardChapter: String(q.hazzardChapter)} : {}),
      ...(typeof q.bankTopic === 'string' && q.bankTopic.trim() ? {bankTopic: q.bankTopic.trim().slice(0, 120)} : {}),
      ...(typeof q.sourceLine === 'string' && q.sourceLine.trim() ? {sourceLine: q.sourceLine.trim().slice(0, 240)} : {}),
    });
  }
  if (!questions.length && !read.notes.length) throw new UserError('None of the pack’s questions could be read.');
  const text = (value, max) => typeof value === 'string' ? value.trim().slice(0, max) : '';
  return {id: data.id, title: text(data.title, 160) || data.id, note: text(data.note, 400), createdAt: text(data.createdAt, 40), questions, skipped,
    notes: read.notes, notesSkipped: read.skipped};
}

const nextTurn = () => new Promise(resolve => setTimeout(resolve, 0));
async function importFile(file, progress) {
  progress('Reading ' + file.name + '…');
  let data;
  try { data = JSON.parse(await file.text()); }
  catch (error) { if (error instanceof SyntaxError) throw new UserError('This file is not a valid pack (JSON could not be read).'); throw error; }
  const pack = readPack(data);
  data = null;
  const images = new Map(), records = [], topics = new Map();
  for (let i = 0; i < pack.questions.length; i++) {
    const q = pack.questions[i];
    records.push({key: key(pack.id, q.id), pack: pack.id, id: q.id, topic: q.topic, chapters: q.chapters, answer: q.answer,
      stem: importHTML(q.stem, images), options: q.options.map(o => importHTML(o, images)), explanation: importHTML(q.explanation, images),
      ...(q.hazzardChapter ? {hazzardChapter: q.hazzardChapter} : {}), ...(q.bankTopic ? {bankTopic: q.bankTopic} : {}),
      ...(q.sourceLine ? {sourceLine: q.sourceLine} : {})});
    topics.set(q.topic, (topics.get(q.topic) || 0) + 1);
    if (i % 50 === 49) { progress('Preparing questions: ' + (i + 1) + ' of ' + pack.questions.length + '…'); await nextTurn(); }
  }
  const notes = pack.notes.map(n => ({key: key(pack.id, n.id), pack: pack.id, id: n.id, hazzardChapter: n.hazzardChapter, source: n.source,
    sourceChapter: n.sourceChapter, title: n.title,
    sections: n.sections.map(s => ({heading: s.heading, points: s.points.map(p => ({html: importHTML(p.html, images), page: p.page}))}))}));
  progress('Preparing ' + images.size + ' images…'); await nextTurn();
  const blobs = [];
  for (const [uri, number] of images) {
    try { blobs.push({key: key(pack.id, String(number)), pack: pack.id, blob: imageBlob(uri)}); } catch {}
  }
  images.clear();
  const ids = new Set(records.map(r => r.id));
  const session = await getOne('sessions', pack.id);
  const meta = {id: pack.id, title: pack.title, note: pack.note, createdAt: pack.createdAt, importedAt: Date.now(),
    count: records.length, skipped: pack.skipped, images: blobs.length,
    topics: [...topics].sort((a, b) => a[0].localeCompare(b[0])).map(([name, count]) => ({name, count}))};
  // A v1 pack's record keeps exactly the v1 fields; only a pack with notes records them.
  if (notes.length) Object.assign(meta, {notes: notes.length, notesSkipped: pack.notesSkipped,
    noteChapters: [...new Set(notes.map(n => n.hazzardChapter))].sort((a, b) => a - b)});
  progress('Saving on this device…');
  await tx(STORES, 'readwrite', t => {
    const questions = t.objectStore('questions'), stored = t.objectStore('images'), notesStore = t.objectStore('notes');
    questions.delete(range(pack.id)); stored.delete(range(pack.id)); notesStore.delete(range(pack.id));
    for (const record of records) questions.put(record);
    for (const record of blobs) stored.put(record);
    for (const record of notes) notesStore.put(record);
    t.objectStore('packs').put(meta);
    // A session survives a re-import only when every one of its questions is still in the pack.
    if (session && !session.order.every(id => ids.has(id))) t.objectStore('sessions').delete(pack.id);
  });
  cache.delete(pack.id);
  return meta;
}
async function removePack(pack) {
  await tx(STORES, 'readwrite', t => {
    t.objectStore('packs').delete(pack);
    for (const name of ['questions', 'images', 'answers', 'notes']) t.objectStore(name).delete(range(pack));
    t.objectStore('sessions').delete(pack);
  });
  cache.delete(pack);
}

// ---- Data for one pack -------------------------------------------------------------------------------
const cache = new Map();
async function packData(pack) {
  if (!cache.has(pack)) {
    const [questions, answers] = await Promise.all([getAll('questions', pack), getAll('answers', pack)]);
    cache.set(pack, {questions: new Map(questions.map(q => [q.id, q])), answers: new Map(answers.map(a => [a.id, a]))});
  }
  return cache.get(pack);
}
function tally(data) {
  let right = 0, missed = 0;
  for (const answer of data.answers.values()) { if (!data.questions.has(answer.id)) continue; if (answer.correct) right++; else missed++; }
  return {answered: right + missed, right, missed};
}
const missedIds = data => [...data.answers.values()].filter(a => !a.correct && data.questions.has(a.id)).map(a => a.id);
function shuffle(list) {
  const out = [...list], random = new Uint32Array(1);
  for (let i = out.length - 1; i > 0; i--) { crypto.getRandomValues(random); const j = random[0] % (i + 1); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

// ---- Screen helpers ----------------------------------------------------------------------------------
const $ = id => document.getElementById(id);
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (value == null || value === false) continue;
    if (name === 'class') node.className = value;
    else if (name === 'text') node.textContent = value;
    else if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name in node && typeof value !== 'string') node[name] = value;
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter(c => c != null && c !== false));
  return node;
}
const number = n => Number(n).toLocaleString('en-GB');
const day = time => { const d = new Date(time); return [d.getDate(), d.getMonth() + 1].map(n => String(n).padStart(2, '0')).join('.') + '.' + d.getFullYear(); };
const LETTERS = 'ABCDEFGHIJ';
let main, imageURLs = [], view = 'home', current = null, lastResult = null, optionNotes = 0;
function releaseImages() { for (const url of imageURLs) URL.revokeObjectURL(url); imageURLs = []; }
function show(nodes, title = 'Private question packs') {
  releaseImages();
  $('ppTitle').textContent = title;
  main.replaceChildren(...nodes);
  scrollTo(0, 0);
}
async function addImages(host, pack) {
  for (const img of host.querySelectorAll('img[data-pack-img]:not([data-loading])')) {
    img.dataset.loading = '';
    const record = await getOne('images', key(pack, img.dataset.packImg)).catch(() => null);
    if (!img.isConnected) return;
    if (!record?.blob) { img.replaceWith(el('span', {class: 'pp-meta', text: '[Image missing from this pack]'})); continue; }
    const url = URL.createObjectURL(record.blob);
    imageURLs.push(url); img.src = url;
    if (!img.closest('button')) { img.tabIndex = 0; img.setAttribute('role', 'button'); }
    img.setAttribute('title', 'Enlarge'); img.setAttribute('aria-label', 'Enlarge image' + (img.alt ? ': ' + img.alt : ''));
  }
}
function richBlock(className, html) {
  const block = el('div', {class: className});
  block.append(displayHTML(html));
  // Wide tables scroll inside their own box, never the page.
  for (const table of block.querySelectorAll('table')) { const wrap = el('div', {class: 'pp-table'}); table.replaceWith(wrap); wrap.append(table); }
  return block;
}
function confirmRemove(title) {
  const dialog = $('ppConfirm');
  $('ppConfirmText').textContent = 'Remove “' + title + '” and your answers to it from this device? You can import the file again later.';
  return new Promise(resolve => {
    dialog.addEventListener('close', () => resolve(dialog.returnValue === 'ok'), {once: true});
    dialog.returnValue = ''; dialog.showModal();
  });
}

// ---- Home: packs, import, remove ---------------------------------------------------------------------
async function renderHome(message = '') {
  view = 'home'; current = null;
  let packs;
  try { packs = await getAll('packs'); }
  catch (error) { show([el('p', {class: 'pp-error', role: 'alert', text: 'Stored packs could not be opened: ' + (error?.message || error)})]); return; }
  packs.sort((a, b) => a.title.localeCompare(b.title));
  const status = el('p', {class: 'pp-meta pp-status', role: 'status', text: message});
  const input = el('input', {type: 'file', accept: '.json,application/json', hidden: true});
  const importButton = el('button', {type: 'button', class: packs.length ? '' : 'pp-primary'},
    el('span', {text: packs.length ? 'Import another pack' : 'Import pack'}));
  importButton.addEventListener('click', () => input.click());
  input.addEventListener('change', async () => {
    const file = input.files?.[0]; input.value = '';
    if (!file) return;
    importButton.disabled = true;
    try {
      const meta = await importFile(file, text => { status.textContent = text; });
      const noteText = meta.noteChapters?.length ? 'Notes for ' + number(meta.noteChapters.length) + ' chapters' : '';
      await renderHome('Imported “' + meta.title + '”: ' + [meta.count ? number(meta.count) + ' questions' : '', noteText].filter(Boolean).join(' and ') +
        (meta.skipped ? ' (' + number(meta.skipped) + ' incomplete question' + (meta.skipped === 1 ? '' : 's') + ' left out)' : '') + '.');
    } catch (error) {
      importButton.disabled = false;
      status.textContent = error instanceof UserError ? error.message :
        error?.name === 'QuotaExceededError' ? 'There is not enough room on this device for the pack.' :
        'The pack could not be imported: ' + (error?.message || error);
      status.classList.add('pp-error');
    }
  });
  const cards = [];
  for (const pack of packs) cards.push(await packCard(pack));
  show([
    el('p', {class: 'pp-intro', text: 'Import a pack to add its questions to Questions and its notes to chapter summaries. The pack stays on this device and works offline.'}),
    ...cards,
    el('section', {class: 'pp-import', 'aria-label': 'Import'}, importButton, input, status,
      el('p', {class: 'pp-meta', text: 'Choose a .json pack file from this device. Keep the file to restore the pack on another device.'})),
  ]);
  return true;
}
async function packCard(pack) {
  const data = await packData(pack.id), counts = tally(data);
  const session = await loadSession(pack.id);
  const select = el('select', {'aria-label': 'Topic'},
    el('option', {value: '', text: 'All topics (' + number(data.questions.size) + ')'}),
    pack.topics.map(t => el('option', {value: t.name, text: t.name + ' (' + number(t.count) + ')'})));
  const missed = missedIds(data).length;
  const actions = el('div', {class: 'pp-row'});
  if (session) actions.append(el('button', {type: 'button', class: 'pp-primary', onclick: () => resume(pack.id)},
    'Resume ' + (session.index + 1 > session.order.length ? session.order.length : session.index + 1) + ' of ' + number(session.order.length)));
  actions.append(
    el('button', {type: 'button', class: session ? '' : 'pp-primary', onclick: () => start(pack.id, select.value ? 'topic' : 'all', select.value)}, 'Start'),
    el('button', {type: 'button', disabled: !missed, onclick: () => start(pack.id, 'missed', '')}, 'Retry missed (' + number(missed) + ')'));
  const remove = el('button', {type: 'button', class: 'pp-quiet pp-danger', onclick: async () => {
    if (!(await confirmRemove(pack.title))) return;
    try { await removePack(pack.id); await renderHome('Removed “' + pack.title + '” from this device.'); }
    catch (error) { await renderHome('The pack could not be removed: ' + (error?.message || error)); }
  }}, 'Remove pack');
  const chapters = pack.noteChapters?.length || 0;
  const notesLine = chapters ? el('p', {class: 'pp-meta', text: 'Notes for ' + number(chapters) + ' chapter' + (chapters === 1 ? '' : 's') +
    ' (in the chapter summary)' + (pack.count ? '' : ' · imported ' + day(pack.importedAt))}) : null;
  if (!pack.count) return el('section', {class: 'pp-card', 'aria-label': pack.title}, el('h2', {text: pack.title}), notesLine, remove);
  return el('section', {class: 'pp-card', 'aria-label': pack.title},
    el('h2', {text: pack.title}),
    el('p', {class: 'pp-meta', text: number(pack.count) + ' questions · imported ' + day(pack.importedAt) + (pack.skipped ? ' · ' + number(pack.skipped) + ' left out' : '')}),
    notesLine,
    counts.answered ? el('p', {class: 'pp-meta', text: 'Answered ' + number(counts.answered) + ' · right ' + number(counts.right) + ' · missed ' + number(counts.missed)}) : null,
    el('label', {class: 'pp-field'}, el('span', {text: 'Topic'}), select),
    actions, remove);
}

// ---- Practice session --------------------------------------------------------------------------------
// Picks are a Map keyed by question id (IndexedDB stores Maps as they are), so an id such as __proto__ or
// constructor is an ordinary key; a session without a Map is dropped.
async function loadSession(pack) {
  const session = await getOne('sessions', pack);
  return session && session.picks instanceof Map && Array.isArray(session.order) ? session : null;
}
async function saveSession(session) { await tx(['sessions'], 'readwrite', t => t.objectStore('sessions').put(session)); }
async function start(pack, mode, topic, ids = null, replace = false) {
  const data = await packData(pack);
  let pool = ids || (mode === 'missed' ? missedIds(data) : [...data.questions.values()].filter(q => !topic || q.topic === topic).map(q => q.id));
  pool = shuffle(pool.filter(id => data.questions.has(id)));
  if (!pool.length) { await renderHome('No questions to practise there.'); return; }
  current = {pack, mode, topic, order: pool, index: 0, right: 0, wrong: 0, picks: new Map(), startedAt: Date.now()};
  await saveSession(current);
  // From the result screen the session takes that screen's place, so Back still leads to the pack list.
  history[replace ? 'replaceState' : 'pushState']({pp: 'quiz', pack}, '');
  await renderQuestion();
}
async function resume(pack) {
  current = await loadSession(pack);
  if (!current) { await renderHome(); return; }
  history.pushState({pp: 'quiz', pack}, '');
  await renderQuestion();
}
async function renderQuestion() {
  view = 'quiz';
  const session = current, data = await packData(session.pack), packTitle = (await getOne('packs', session.pack).catch(() => null))?.title;
  if (session.index >= session.order.length) { await finish(); return; }
  const q = data.questions.get(session.order[session.index]);
  if (!q) { session.index++; await saveSession(session); await renderQuestion(); return; }
  const picked = session.picks.get(q.id);
  const tag = [q.topic, q.chapters.length ? 'Harrison ch ' + q.chapters.join(', ') : ''].filter(Boolean).join(' · ');
  const progress = el('p', {class: 'pp-progress', role: 'status'},
    el('span', {text: (session.index + 1) + ' / ' + number(session.order.length)}),
    el('span', {text: session.right + ' right · ' + session.wrong + ' wrong'}));
  const stem = richBlock('pp-stem', q.stem);
  const list = el('ol', {class: 'pp-options'});
  const after = el('div', {class: 'pp-after'});
  const next = el('button', {type: 'button', class: 'pp-primary', hidden: picked == null, onclick: async () => {
    if (next.disabled) return;
    next.disabled = true; end.disabled = true; // a second tap must not skip a question
    session.index++; await saveSession(session);
    history.replaceState({pp: 'quiz', pack: session.pack}, '');
    await renderQuestion();
  }}, session.index + 1 >= session.order.length ? 'Finish' : 'Next');
  const end = el('button', {type: 'button', class: 'pp-quiet', onclick: () => { end.disabled = true; next.disabled = true; finish(); }}, 'End session');
  const choose = async index => {
    if (session.picks.has(q.id)) return;
    const correct = index === q.answer;
    session.picks.set(q.id, index);
    if (correct) session.right++; else session.wrong++;
    const before = data.answers.get(q.id);
    const answer = {key: key(session.pack, q.id), pack: session.pack, id: q.id, selected: index, correct, at: Date.now(),
      tries: (before?.tries || 0) + 1, rights: (before?.rights || 0) + (correct ? 1 : 0)};
    data.answers.set(q.id, answer);
    reveal(index);
    progress.lastChild.textContent = session.right + ' right · ' + session.wrong + ' wrong';
    next.hidden = false; next.focus({preventScroll: true});
    await tx(['sessions', 'answers'], 'readwrite', t => { t.objectStore('sessions').put(session); t.objectStore('answers').put(answer); });
  };
  // The button's visible answer text is its accessible name; the letter and, after answering, the result
  // are read as its description from a hidden note (an aria-label would replace the answer text).
  const describe = (i, note) => 'Option ' + LETTERS[i] + (note ? ', ' + note : '');
  q.options.forEach((html, index) => {
    const id = 'pp-option-note-' + (++optionNotes);
    const button = el('button', {type: 'button', class: 'pp-option', 'aria-describedby': id, onclick: event => { if (!event.target.closest('img')) choose(index); }},
      el('span', {class: 'pp-letter', 'aria-hidden': 'true', text: LETTERS[index]}),
      richBlock('pp-option-text', html), el('span', {class: 'pp-mark', 'aria-hidden': 'true'}),
      el('span', {id, class: 'pp-option-note', hidden: true, text: describe(index)}));
    list.append(el('li', {}, button));
  });
  function reveal(index) {
    [...list.querySelectorAll('.pp-option')].forEach((button, i) => {
      button.disabled = true;
      const right = i === q.answer, chosen = i === index;
      button.classList.toggle('correct', right); button.classList.toggle('wrong', chosen && !right); button.classList.toggle('chosen', chosen);
      button.querySelector('.pp-mark').textContent = right ? '✓' : chosen ? '✗' : '';
      button.querySelector('.pp-option-note').textContent = describe(i, right ? (chosen ? 'your choice, the answer' : 'the answer') : chosen ? 'your choice, wrong' : '');
    });
    const ok = index === q.answer;
    after.replaceChildren(
      el('p', {class: 'pp-result ' + (ok ? 'correct' : 'wrong'), text: ok ? '✓ Right' : '✗ Wrong. The answer is ' + LETTERS[q.answer] + '.'}),
      q.explanation ? richBlock('pp-explanation', q.explanation) : el('p', {class: 'pp-meta', text: 'This question has no explanation.'}));
    addImages(after, session.pack);
  }
  show([
    el('article', {class: 'pp-question'}, el('p', {class: 'pp-tag', text: tag}), progress, stem, list, after),
    el('div', {class: 'pp-dock'}, end, next),
  ], packTitle);
  if (picked != null) reveal(picked);
  addImages(main, session.pack);
}
async function finish() {
  const session = current;
  if (!session) { await renderHome(); return; }
  view = 'result';
  const data = await packData(session.pack);
  const wrongIds = [...session.picks].filter(([id, pick]) => data.questions.get(id)?.answer !== pick).map(([id]) => id);
  const answered = session.right + session.wrong;
  lastResult = {pack: session.pack, right: session.right, answered, wrongIds, title: (await getOne('packs', session.pack).catch(() => null))?.title};
  await tx(['sessions'], 'readwrite', t => t.objectStore('sessions').delete(session.pack));
  current = null;
  history.replaceState({pp: 'result'}, '');
  renderResult();
}
function renderResult() {
  const r = lastResult;
  if (!r) { renderHome(); return; }
  view = 'result';
  show([el('section', {class: 'pp-card pp-done'},
    el('h2', {text: 'Session finished'}),
    el('p', {class: 'pp-score', text: r.answered ? r.right + ' of ' + r.answered + ' right (' + Math.round(100 * r.right / r.answered) + '%)' : 'No questions answered.'}),
    el('div', {class: 'pp-row'},
      r.wrongIds.length ? el('button', {type: 'button', class: 'pp-primary', onclick: () => start(r.pack, 'missed', '', r.wrongIds, true)}, 'Redo the ' + r.wrongIds.length + ' missed') : null,
      el('button', {type: 'button', class: r.wrongIds.length ? '' : 'pp-primary', onclick: () => history.back()}, 'Back to packs')))], r.title);
}

// ---- Navigation: phone Back leaves a session for the pack list, then the page ---------------------------
addEventListener('popstate', async () => {
  const state = history.state;
  if (state?.pp === 'quiz' && state.pack) {
    current = await loadSession(state.pack).catch(() => null);
    if (current) { await renderQuestion(); return; }
  }
  if (state?.pp === 'result' && lastResult) { renderResult(); return; }
  await renderHome();
});
function openZoom(img) {
  const dialog = $('ppZoom');
  $('ppZoomImg').src = img.src; $('ppZoomImg').alt = img.alt;
  dialog.showModal();
}
document.addEventListener('DOMContentLoaded', async () => {
  main = $('ppMain');
  $('ppBack').addEventListener('click', event => { if (view !== 'home') { event.preventDefault(); history.back(); } });
  main.addEventListener('click', event => { const img = event.target.closest?.('img[data-pack-img][src]'); if (img) openZoom(img); });
  main.addEventListener('keydown', event => { const img = event.target.closest?.('img[data-pack-img][src]'); if (img && (event.key === 'Enter' || event.key === ' ')) { event.preventDefault(); openZoom(img); } });
  const zoom = $('ppZoom');
  zoom.addEventListener('click', event => { if (event.target === zoom || event.target.id === 'ppZoomClose') zoom.close(); });
  zoom.addEventListener('close', () => { $('ppZoomImg').removeAttribute('src'); });
  const state = history.state;
  if (state?.pp === 'quiz' && state.pack) {
    current = await loadSession(state.pack).catch(() => null);
    if (current) { await renderQuestion(); return; }
  }
  if (state?.pp) history.replaceState(null, '');
  await renderHome();
});
})();
