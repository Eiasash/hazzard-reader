/* Exam date, error log and the timed-paper clock share one new store.
   Nothing here reads or rewrites an older key. With no exam date, nothing is capped. */
window.HazzardPlan = (() => {
  const KEY = 'hazzard-study-plan-v1';
  // Older notes carry a tag. It is kept as saved and never shown or set.
  const TAG_IDS = new Set(['', 'fact', 'number', 'law', 'misread']);
  const SUBSPEC_PACE = 144;
  const {record, questionId: idOK} = HazzardMCQ, {dateOK} = HazzardReview;
  const stamp = n => Number.isFinite(n) && n >= 0;
  const empty = () => ({version: 1, examDate: null, examAt: 0, errors: {}, timer: null});
  function validTimer(t) {
    return t === null || record(t) && stamp(t.paperId) && Number.isInteger(t.limit) && t.limit > 0 && stamp(t.start) && typeof t.done === 'boolean' && stamp(t.at);
  }
  function valid(v) {
    return record(v) && v.version === 1 && Object.keys(v).every(k => ['version', 'examDate', 'examAt', 'errors', 'timer'].includes(k)) &&
      (v.examDate === null || dateOK(v.examDate)) && stamp(v.examAt) && record(v.errors) &&
      Object.entries(v.errors).every(([id, e]) => idOK(id) && record(e) && TAG_IDS.has(e.tag) && typeof e.rule === 'string' && e.rule.length <= 300 && stamp(e.at)) &&
      (v.timer === undefined || validTimer(v.timer));
  }
  function canonical(v) { return {...empty(), ...v, errors: {...v.errors}, timer: v.timer ?? null}; }
  function merge(a, b, paper) {
    a = canonical(a); b = canonical(b);
    const errors = {...b.errors};
    for (const [id, e] of Object.entries(a.errors)) if (!errors[id] || e.at >= errors[id].at) errors[id] = e;
    const exam = a.examAt >= b.examAt ? a : b;
    let timer = !a.timer ? b.timer : !b.timer ? a.timer : a.timer.at >= b.timer.at ? a.timer : b.timer;
    if (paper && !paper.finished) {
      const id = paperId(paper.ids);
      const active = t => t && !t.done && t.paperId === id;
      if (!active(timer)) timer = active(a.timer) ? a.timer : active(b.timer) ? b.timer : timer;
    }
    return {version: 1, examDate: exam.examDate, examAt: exam.examAt, errors, timer};
  }
  function checkReadable() {
    if (window.HazzardStorage?.blocked(KEY)) throw Error(HazzardHealth.trouble.plan);
    const raw = HazzardStorage.storedValue(KEY);
    if (raw !== null) {
      let parsed;
      try { parsed = JSON.parse(raw); } catch { throw Error(HazzardHealth.trouble.plan); }
      if (!valid(parsed)) throw Error(HazzardHealth.trouble.plan);
    }
  }
  function read() {
    checkReadable();
    const v = HazzardStorage.readProtected(KEY, empty);
    if (!valid(v)) throw Error(HazzardHealth.trouble.plan);
    return canonical(v);
  }
  function safeRead() { try { return read(); } catch { return null; } }
  function write(v) {
    checkReadable();
    if (!valid(v)) throw Error(HazzardHealth.trouble.planSave);
    HazzardStorage.setItem(KEY, JSON.stringify(v));
    dispatchEvent(new Event('hazzard-plan-change'));
    return v;
  }
  const day = (at = Date.now()) => HazzardReview.day(at);
  const daysBetween = (from, to) => Math.round((Date.parse(to + 'T12:00:00Z') - Date.parse(from + 'T12:00:00Z')) / 86400000);
  function examDate() {
    // Read only the date from storage's validated copy. A caller editing
    // notes or a timer still gets its own copy from read().
    try { return HazzardStorage.readStudy(KEY, empty, true).examDate || null; }
    catch { return null; }
  }
  // Days left returns 0 on exam day; null when no date is set or the exam is past.
  function daysLeft(now = Date.now()) {
    const exam = examDate(); if (!exam) return null;
    const left = daysBetween(day(now), exam);
    return left >= 0 ? left : null;
  }
  function setExamDate(value) {
    if (value !== null && !dateOK(value)) throw Error(HazzardHealth.trouble.date);
    const v = read(); v.examDate = value; v.examAt = Math.max(Date.now(), v.examAt + 1);
    const saved = write(v);
    dispatchEvent(new Event('hazzard-review-change'));
    return saved;
  }
  // Review dates land no later than two days before the exam, never before tomorrow.
  function capDue(due, today) {
    const exam = examDate(); if (!exam || typeof due !== 'string' || exam < today) return due;
    if (exam === today) return exam;
    const last = HazzardReview.plus(exam, -2), tomorrow = HazzardReview.plus(today, 1);
    if (due <= last) return due;
    return last > tomorrow ? last : tomorrow;
  }
  function errorFor(id) { const e = safeRead()?.errors[id]; return e?.rule ? e : null; }
  function errors() { const v = safeRead(); return v ? Object.entries(v.errors).filter(([, e]) => e.rule).map(([id, e]) => ({id, ...e})).sort((a, b) => b.at - a.at) : []; }
  function setError(id, rule) {
    const v = read(), old = v.errors[id] || {tag: '', rule: '', at: 0};
    const next = {tag: old.tag, rule: String(rule).slice(0, 300), at: Math.max(Date.now(), old.at + 1)};
    if (next.rule === old.rule) return v;
    const before = v.errors[id] || null, initial = HazzardStorage.storedValue(KEY) === null;
    v.errors[id] = next;
    const saved = write(v);
    HazzardStorage.rememberNote(id, before, next, initial);
    return saved;
  }
  function timer() { return safeRead()?.timer || null; }
  // A paper is identified by a hash of its question ids.
  function paperId(ids) { let h = 2166136261; for (const c of ids.join(',')) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0; return h; }
  function startTimer(id, questions, pace) {
    const v = read(), now = Date.now();
    v.timer = {paperId: id, limit: Math.max(60, Math.round(questions * pace)), start: now, done: false, at: Math.max(now, (v.timer?.at || 0) + 1)};
    return write(v);
  }
  // at: when the pause began (a test left running pauses at its last saved moment); never later than now.
  function pauseTimer(id,pause,at=Date.now()){
    const v=read(),t=v.timer;
    if(!t||t.paperId!==id||t.done||Boolean(t.pausedAt)===pause)return;
    const now=Date.now();
    if(pause)t.pausedAt=Math.max(t.start,Math.min(at,now));
    else{t.start+=Math.max(0,now-t.pausedAt);delete t.pausedAt;}
    t.at=Math.max(now,t.at+1);write(v);
  }
  function stopTimer(id, clear = false) {
    const v = read(); if (!v.timer || v.timer.paperId !== id) return v;
    v.timer = clear ? null : {...v.timer, done: true, at: Math.max(Date.now(), v.timer.at + 1)};
    return write(v);
  }
  const displayDate=iso=>iso?iso.split('-').reverse().join('/'):'';
  function inputDate(text){
    const value=text.trim();
    if(!value)return null;
    const m=value.match(/^(\d{2})(\d{2})(\d{4}|\d{2})$/)||value.match(/^(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})$/);
    if(!m)return undefined;
    const iso=(m[3].length===2?'20':'')+m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0');
    return dateOK(iso)?iso:undefined;
  }
  function syncSettings(reset = false) {
    const input = document.getElementById('examDateInput'), clear = document.getElementById('examDateClear'), note = document.getElementById('examDateNote');
    if (!input) return;
    if (reset===true) {
      delete input.dataset.draft;
      input.removeAttribute('aria-invalid');
      document.getElementById('examDateSave').hidden=!input.form.classList.contains('settings-active-section');
    }
    try { checkReadable(); } catch {
      if (!input.dataset.draft && document.activeElement !== input) input.value = '';
      clear.hidden = true;
      note.textContent = HazzardHealth.trouble.plan;
      note.setAttribute('role', 'alert');
      return;
    }
    if(input.dataset.draft)return;
    note.removeAttribute('role');
    const value = examDate() || '', left = daysLeft();
    // A valid date may have been entered with dots, a short year or digits alone. Saving it shows it in full.
    // Background status updates leave both that spelling and an invalid draft intact.
    if (reset===true || document.activeElement !== input && inputDate(input.value)!==(value||null)) input.value = displayDate(value);
    clear.hidden = !value || input.form.classList.contains('settings-active-section');
    note.textContent = value ? left === null ? 'Exam date has passed' : left === 0 ? 'Exam is today' : left + (left === 1 ? ' day left' : ' days left') : '';
    showPace(note, left);
  }
  // Whether the present rate reaches every question before the exam. Counted: past-exam and practice questions never
  // graded on this wording that the daily draws can serve, and new grades per calendar day in the last four weeks. Days off
  // count, because the days left are calendar days too. A reader who started later is measured from the first day.
  const PACE_DAYS = 28;
  let paceTurn = 0;
  async function showPace(note, left) {
    const turn = ++paceTurn;
    if (!left || !note.getClientRects().length) return;
    const line = document.createElement('span');
    line.id = 'examPace'; line.textContent = 'Working out your pace…'; note.append(line);
    let text = '';
    try {
      const [catalog] = await Promise.all([HazzardStudyHome.catalog(),HazzardMCQ.loadAliases()]), today = day(), number = n => n.toLocaleString('en-GB');
      const unanswered = HazzardMCQ.unseenPool(catalog).length;
      const fresh = Array.from({length: PACE_DAYS}, (_, i) => HazzardMCQ.answeredToday(HazzardReview.plus(today, -i)).new);
      const span = HazzardMCQ.studiedBefore(HazzardReview.plus(today, 1 - PACE_DAYS)) ? PACE_DAYS : fresh.reduce((last, n, i) => n ? i + 1 : last, 0);
      const rate = fresh.reduce((sum, n) => sum + n, 0) / span || 0, need = Math.ceil(unanswered / rate);
      const pace = 'at your ' + number(Math.max(1, Math.round(rate))) + ' new questions a day, days off counted, ';
      text = !unanswered ? HazzardHealth.trouble.emptyBank :
        !rate ? 'No new questions answered in the last four weeks, so there is no pace yet.' :
        need <= left ? 'On pace: ' + pace + 'you finish all ' + number(unanswered) + ' by ' + displayDate(HazzardReview.plus(today, need)) + '.' :
          'A' + pace.slice(1) + 'you reach about ' + number(Math.round(rate * left)) + ' of the ' + number(unanswered) + ' left. All of them take ' + number(Math.ceil(unanswered / left)) + ' a day.';
    } catch { /* The days left still show. */ }
    if (turn === paceTurn) line.textContent = text;
  }
  function bindSettings(){
    const input = document.getElementById('examDateInput'); if (!input) return;
    input.dir='ltr';
    const form=input.form, note=document.getElementById('examDateNote');
    const countdown=()=>form.classList.contains('settings-active-section');
    function persist(value) {
      let message='';
      if(value===undefined || (countdown() && value===null)) message=HazzardHealth.trouble.date;
      else if(countdown() && value<day()) message=HazzardHealth.trouble.laterDate;
      if(message) {
        input.setAttribute('aria-invalid','true');note.setAttribute('role','alert');note.textContent=message;
        return false;
      }
      if(value===null&&examDate()&&!window.confirm('Clear the exam date? Today and Next will use an even mix until you set another date.')){
        syncSettings(true);return false;
      }
      try { setExamDate(value); } catch (err) {
        if (!HazzardHealth.isQuota(err)) HazzardHealth.error('exam date save', err);
        note.textContent = HazzardHealth.isQuota(err) ? HazzardHealth.NOTEBOOK_FULL : HazzardHealth.plain(err, HazzardHealth.trouble.planSave);
        note.setAttribute('role','alert');
        return false;
      }
      syncSettings(true);
      return true;
    }
    // A typed date is not saved yet: Save stands in the place of Clear until it is.
    input.addEventListener('input',()=>{
      input.dataset.draft='1';
      if(input.hasAttribute('aria-invalid')){input.removeAttribute('aria-invalid');note.removeAttribute('role');note.textContent='';}
      document.getElementById('examDateSave').hidden=false;document.getElementById('examDateClear').hidden=true;
    });
    input.addEventListener('change',()=>{
      if(!countdown())persist(inputDate(input.value));
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();
      if(!countdown()){if(input.dataset.draft)persist(inputDate(input.value));input.blur();return;}
      if(persist(inputDate(input.value)))HazzardRouter.go('?home=1');
      else input.focus();
    });
    document.getElementById('examDateClear').addEventListener('click',()=>persist(null));
    // The calendar button opens the device's own date picker. Its date is saved exactly as a typed one.
    const picker=document.getElementById('examDatePicker');
    document.getElementById('examDatePick').addEventListener('click',()=>{
      picker.min=day();picker.value=examDate()||'';picker.showPicker();
    });
    picker.addEventListener('change',()=>persist(picker.value||null));
    syncSettings();
  }
  addEventListener('hazzard-plan-change', syncSettings);
  addEventListener('hazzard-review-day', syncSettings);
  addEventListener('hazzard-storage-status', syncSettings);
  addEventListener('storage', event => { if (event.key === KEY || event.key === null) dispatchEvent(new Event('hazzard-plan-change')); });
  const clock = seconds => { const s = Math.max(0, Math.round(seconds)); const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), r = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(r).padStart(2, '0'); };
  return {KEY, SUBSPEC_PACE, empty, valid, canonical, merge, read, write, examDate, daysLeft, setExamDate, capDue, errorFor, errors, setError, timer, paperId, startTimer, pauseTimer, stopTimer, clock, daysBetween, bindSettings, syncSettings};
})();
