/* Run only in the checker's disposable Chrome profile. No reader notebook is used.
   Call the shipped count and picker functions, including their normal read paths. */
() => {
  const M = HazzardMCQ, S = HazzardStats, R = HazzardReview;
  const faults = [];
  function check(ok, rule) { if (!ok) faults.push('COUNT ' + rule); }
  function put(key, value) { localStorage.setItem(key, JSON.stringify(value)); }
  const today = R.day(), yesterday = R.plus(today, -1), time = Date.parse(yesterday + 'T12:00Z');
  const row = n => ({id: 'mcq-' + n.toString(16).padStart(24, '0'), chapter: '1',
    t: n >= 100 ? '2025-May-Basic' : '2025-May-Subspec', kind: 'past', topic: 1, accepted: [0]});
  const rows = (start, size) => Array.from({length: size}, (_, n) => row(start + n));
  const bank = rows(1, 10), id = n => row(n).id;
  const answer = selected => ({at: time, checked: true, selected});
  const data = {all: bank, topics: {1: 'Example'}, changes: [], toc: {chapters: []}, lawIds: [], articleIds: []};
  const answers = {}, items = {};
  bank.forEach(({id}, i) => {
    answers[id] = answer(i < 3 ? 1 : 0);
    items[id] = [[time / 60000, i < 3 ? 'w' : 'c', 1, id, 'answer', false]];
  });
  put(M.KEY, {version: 1, answers});
  put(M.LOG_KEY, {version: 1, items});
  put(M.SAVED_KEY, {version: 1, questions: {[id(5)]: {saved: true, at: time}}, topics: {}});
  const model = S.model(data);
  const mixed = S.model({...data, all: [...bank, row(100), {...row(200), kind: 'practice'}]});
  const evidence = {currentChapters: {'1': []}};
  const standard = S.chapterMeasure('1', evidence, mixed);
  const basicCount = S.chapterMeasure('1', evidence, mixed, [], [], {kind: 'past', track: 'Basic'});
  check(standard.total === 10 && basicCount.ids.join() === id(100), 'rank subspecialty and basic separately');
  check(S.progressCounts(mixed).past.answered === 10 && S.progressCounts(mixed).practice.total === 1,
        'Progress counts official and practice questions');
  const nine = S.firstTry(model.measure(bank.slice(1))), ten = S.firstTry(model.measure(bank));
  check(!nine.enough && nine.percent === null && ten.enough && ten.percent === 70,
        'show a first-try percentage from ten answers');
  check(S.todayDrawTopics(data).weakTopics.length === 1, 'three open first misses feed Today');
  check(!S.isWeak({answered: 9, misses: [1, 2, 3], missed: [1, 2, 3]}), 'weak topics require ten answers');
  answers[id(1)] = {...answer(0), at: time + 60000};
  items[id(1)].push([time / 60000 + 1, 'c', 0, 'retry', 'answer', false]);
  put(M.KEY, {version: 1, answers});
  put(M.LOG_KEY, {version: 1, items});
  check(!S.todayDrawTopics(data).weakTopics.length,
        'a later right answer closes the miss, a save cannot fill the third miss');
  check(S.model(data).measure(bank).clean === 7, 'a retry never changes first-try accuracy');
  const changed = {...bank[0], content_changed: true, sourceChecked: {changedAt: today + 'T00:00Z'}};
  check(HazzardChanged.priorAnswer(changed, answers[changed.id]).olderVersion &&
        M.answered(changed, answers[changed.id]) && model.measure([changed]).answered === 1 &&
        !M.unanswered([changed], answers).length, 'a reworded question stays answered everywhere');

  const review = rows(11, 31), fresh = rows(42, 40), basic = rows(100, 5);
  const all = [changed, ...bank.slice(1), ...review, ...fresh, ...basic, row(90), row(91)];
  // A logged attempt or an unsubmitted choice also excludes an item from Next.
  items[id(90)] = [[time / 60000, 'c', 1, 'logged-only', 'answer', false]];
  put(M.LOG_KEY, {version: 1, items});
  put(M.KEY, {version: 1, answers: {...answers, [id(91)]: {...answer(1), checked: false}}});
  const queue = R.read();
  // A valid saved preference from a retired control must not change the daily size.
  queue.settings = {size: 50, at: time};
  queue.seed = {count: 0, at: time};
  // Eias's ruling of 25.12.2026: fifteen new questions a day from v1015, ten before it.
  const daily = Number(HazzardRelease.version.slice(1)) < 1015 ? 10 : 15;
  for (const [due, size] of [[today, 15], [yesterday, 30]]) {
    queue.items = Object.fromEntries(review.map(q => [q.id, {...R.blank(), active: true, due, at: time}]));
    put(R.KEY, queue);
    const batch = M.pick('todayBatch', {items: all});
    const progress = M.publishTodayProgress(all);
    check(batch.ids.length === size && progress.total === size + daily && progress.left === size + daily,
          'Today needs ' + size + ' reviews plus ' + daily + ' new when due ' + due);
    const overdue = M.pick('overdue', {items: all});
    const links = [...document.querySelectorAll('[data-today-overdue] a')];
    const split = HazzardRelease.version === 'v781';
    check(links.length === (size === 15 ? 0 : split ? 2 : 1) &&
          links.every(a => a.closest(split ? '#desk,[data-pane=practice]' : '[data-pane=practice]') &&
            a.parentElement.dataset.todayOverdue === String(overdue.ids.length) &&
            new URL(a.href).searchParams.get('overdue') === '1'), 'only Practice offers Clear overdue after v781');
    check(overdue.ids.length === (due === today ? 0 : review.length) && progress.overdue === overdue.ids.length,
          'Clear overdue serves every overdue review once');
  }
  const weakIds = new Set(fresh.slice(0, 18).map(q => q.id));
  const drawn = M.pick('todayNew', {candidates: [...basic, ...fresh], count: 10, day: today, topics: {weakIds}});
  check(drawn.length === 10 && drawn.every(k => fresh.some(q => q.id === k)) &&
        drawn.filter(k => weakIds.has(k)).length === 5, 'Today fills half from weak topics and subspecialty first');
  const fallback = M.pick('todayNew', {candidates: [...basic, ...fresh.slice(0, 8)], count: 10, day: today, topics: {weakIds}});
  check(new Set(fallback).size === 10 && fallback.filter(k => basic.some(q => q.id === k)).length === 2,
        'Basic fills only a shortage of subspecialty questions');
  const next = () => M.pick('next', {items: all, topics: data}).ids;
  const one = next(), two = next();
  check(new Set(one).size === 30 && one.every(k => fresh.some(q => q.id === k)) &&
        new Set(two).size === 15 && two.every(k => !one.includes(k) && [...basic, ...fresh].some(q => q.id === k)),
        'Next skips answered, reworded, due and last-set items and uses subspecialty first');
  return faults;
}
