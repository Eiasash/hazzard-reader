/* Derived release collection. Reads answer timestamps; never writes storage. */
window.HazzardChanged = (() => {
  // Corrections published before the bank recorded its own dates: [changed at, question IDs].
  const LEGACY=[
    ["2026-10-06T15:37:35.101026+00:00",["mcq-9ab87c4570a97da9928617ed","mcq-e178afc89a241666af2a9a09","mcq-c7013f855357a7a5236ccd7f","mcq-bd9a5d23d9acf71f81ebb3c7","mcq-138f1df2e5be3c80cb55da87","mcq-1fee4daec71777346e589718","mcq-0b4352830f41f6f12b4d704c","mcq-f0c69a890ab8404b71db0f31","mcq-8667d8917cb5bf2eaeea696b","mcq-93db3fccbf249702c5d70219","mcq-22f8c245f3b416b238fa20f9","mcq-6f53b6cc9e45c059c358bdc8","mcq-61e571b2c2e79787cb8c9a96","mcq-c958701b2b861c1d800d03b3","mcq-5dc3628b27aba20802051836","mcq-a55ebd876862d6b57fea4cab","mcq-078d163729e42db65d9faaea","mcq-7f305fad6d80bcc05afcae72","mcq-4d44c60955944868d2ba25e7","mcq-238976b0d84f94072a9bf892","mcq-21255ba4f39019f88b3f3298","mcq-23f1628c6b13d75ed44b6a1c"]],
    ["2026-10-06T16:27:41.417898+00:00",["mcq-e0371fb89eb1523da1dbadad","mcq-11f5a319e218a10a4f547462","mcq-a755b0e0fd88aa644f9201fa","mcq-23973a673bff6e4a4c7e8ff3","mcq-3f99c17a0288f5635d22445f","mcq-65e0853a12fc85d69cdf9915","mcq-d27afce187bf131c421e9848","mcq-a132dcb6466e825db60524c4","mcq-deba4d2f44c82d40100dde38"]],
    ["2026-10-06T18:25:08.137028+00:00",["mcq-2df793c4dcf453c5e8255cc3","mcq-93c05af150003f9fa72f29f6","mcq-a68d5083701ee07b1ff1d1f7","mcq-a84829f66438b59552692c53","mcq-70e55248744392a2e2ea1ef3","mcq-3f4f49d3d1e37d5e167f4d08"]],
    ["2026-10-06T18:52:28.094578+00:00",["mcq-efb709ce7d9951952073fc93","mcq-b84d942e1dac38df43dba69d","mcq-74b185472004547706f2ca4d","mcq-0c729c0be03c0ef5873d498a","mcq-50b04abe7f08ba9feaf88404","mcq-61f6d14821e221e06cfe200d","mcq-aeef1f41598bb8f5f7cd9e5c","mcq-d59a9955e7025542643b2159"]],
    ["2026-10-06T19:22:05.180180+00:00",["mcq-c4a823ebd7de2745986be543","mcq-abaaa7c49767178ac5886cf6","mcq-c585156f3902ef8bdc5bb363","mcq-97a3c8e68cd7ff9065a45ca4","mcq-4f637c373163b6d84be12391","mcq-c0ba94d8ea28f7d8b14e89bb","mcq-8cee10b8506b4b71e789a92f","mcq-717f7c02f5ae5ffcf92f0b9e","mcq-2c22c80a233016c4f24d036a","mcq-73c818a8f51f6833c741e77b","mcq-458c67e9cb4f693400e738f9","mcq-b4108d3acf7a39ab50132c1c","mcq-3c86544c1ed49aa9fd400e79"]],
    ["2026-10-06T20:01:11.315457+00:00",["mcq-e4e165206749fd01a6b6f019","mcq-87d91efed73fcfa3f8b69c5f","mcq-03cdb2c0087e37ebed0c89f4","mcq-8abd221d4504584009908109","mcq-a15ae14bc110c0be99260e45","mcq-8ed6c384a6d2158995ac8e76","mcq-6c7c47d3052ed97a7deeb55d","mcq-43cdf6bfe14c4149035f2e7f"]],
    ["2026-10-06T20:24:13.990099+00:00",["mcq-43761011f77f560c94410e12","mcq-c8c88cc2225f0a98231bf72c","mcq-b975360f46b8bec87f69614e","mcq-bcbeeb1e0c00b60d0ecb4bb6","mcq-e15324e6415c508d547c3c58"]],
    ["2026-10-06T20:43:38.103426+00:00",["mcq-fd72a920f8d1af02df86fb17","mcq-9fb5129af3039d03c380796e","mcq-c8b71dab412201b1d909fee3"]],
    ["2026-10-06T21:03:52.926243+00:00",["mcq-76ef27c0b80f3e395cea4759","mcq-57f3e3ab49d029a8cd7fa2d6","mcq-20720facc0f100136614f57d","mcq-0474eab0e99f726628457c27","mcq-411da01898d72ad18483f50e"]],
  ];
  // Wording-only revisions. Later revisions are evaluated independently.
  const optionalThrough = new Map();
  for (const id of [
    'mcq-39f070cf34c2f6e0e9b2eff0',
  ]) optionalThrough.set(id, Date.parse('2026-11-27T14:52:58+00:00'));
  for (const id of [
    'mcq-0b4352830f41f6f12b4d704c',
    'mcq-1fee4daec71777346e589718',
    'mcq-43761011f77f560c94410e12',
  ]) optionalThrough.set(id, Date.parse('2026-11-27T15:26:20+00:00'));
  for (const id of [
    'mcq-0c729c0be03c0ef5873d498a',
  ]) optionalThrough.set(id, Date.parse('2026-11-27T22:02:11+00:00'));
  for (const id of [
    'mcq-238976b0d84f94072a9bf892',
    'mcq-23973a673bff6e4a4c7e8ff3',
    'mcq-3f4f49d3d1e37d5e167f4d08',
    'mcq-8f3d01f4ba2bf67b814c2d3b',
  ]) optionalThrough.set(id, Date.parse('2026-11-28T04:30:00+00:00'));
  for (const id of [
    'mcq-e0371fb89eb1523da1dbadad',
    'mcq-e178afc89a241666af2a9a09',
  ]) optionalThrough.set(id, Date.parse('2026-11-28T23:33:51+02:00'));
  for (const id of [
    'mcq-6d506de3c9c92a6743c5bcb7',
  ]) optionalThrough.set(id, Date.parse('2026-11-29T13:30:00Z'));
  for (const id of [
    'mcq-a02648331e069b6697be74e6',
    'mcq-b9cfe975945e567aec1a9319',
  ]) optionalThrough.set(id, Date.parse('2026-11-29T16:00:00Z'));
  for (const id of [
    'mcq-0c53b0f7cf2a143c6536201f',
    'mcq-180ae8517c7788df09cb3019',
    'mcq-80af17de0530297934e55de3',
    'mcq-af2fdd9ff0535b0616d65ba1',
    'mcq-b83c554d92e49df6d52e90e7',
  ]) optionalThrough.set(id, Date.parse('2026-11-29T18:00:00Z'));
  for (const id of [
    'mcq-2ea805f1f3bcb2411282f7b7',
    'mcq-bf6b65669c6fe9c597811d38',
    'mcq-fe286e3590b1475618e15f43',
  ]) optionalThrough.set(id, Date.parse('2026-11-30T02:00:00+00:00'));
  for (const id of [
    'mcq-d33e4de1fa7e53a02bcdebd4',
  ]) optionalThrough.set(id, Date.parse('2026-11-30T02:30:00+00:00'));
  for (const id of [
    'mcq-240525f04ec8fe2e72e6f4ae',
    'mcq-b405bff777bf6fa7c48f0506',
  ]) optionalThrough.set(id, Date.parse('2026-11-30T03:30:00+00:00'));
  for (const id of [
    'mcq-3768240064f33676df07868d',
    'mcq-5435ddf7ed1349907da90cee',
  ]) optionalThrough.set(id, Date.parse('2026-11-30T05:30:00+00:00'));
  for (const id of [
    'mcq-000e3bc2c71fd81d1d8a9358',
    'mcq-0350f0f5e0b6e07d6e9aa92a',
    'mcq-0a63208e45116303a0b0cff2',
    'mcq-18d239ef13a64967abc304a0',
    'mcq-22f8c245f3b416b238fa20f9',
    'mcq-3257955bfab5d377d4bceb50',
    'mcq-38e4e7a93de1d3642f3d9d86',
    'mcq-483ba137e7521258bd3c1d68',
    'mcq-4b12b2b09f6a219dc0a66d76',
    'mcq-4e03d91f3d20389c18cf0016',
    'mcq-59bd21808d801f559981972a',
    'mcq-6e25b4e577a28afb4e4b15c3',
    'mcq-7bc64cabbc6021884c23286e',
    'mcq-7bf411a96e3acdf70aaa07bd',
    'mcq-7df5e60ef29f2d2f8e77c991',
    'mcq-8277b7ab882c6da157061cc6',
    'mcq-827b974b0fd4183a6fda5d95',
    'mcq-84400a2f0127124768d2d946',
    'mcq-8ed6c384a6d2158995ac8e76',
    'mcq-a132dcb6466e825db60524c4',
    'mcq-a9c76ae88b71901e2543a753',
    'mcq-ab72006e3e7d075045bdfef5',
    'mcq-c3651b79a2bff9be9d6167d3',
    'mcq-c89cbd99f0f30325b1a3514f',
    'mcq-caddbeea0c2ddb05d26e2f22',
    'mcq-cecbbd93588a6256c38193db',
    'mcq-d24d9fe781fca54fa69502c0',
    'mcq-d92ff85c8ea558635f9c9190',
    'mcq-dfbcc1e7f5f986311e45a0ec',
    'mcq-e28447616f635d907504906c',
    'mcq-e98497a1250e0ae6cd89ec5b',
    'mcq-eaa88420df0f2fcfcc539e79',
    'mcq-efb709ce7d9951952073fc93',
  ]) optionalThrough.set(id, Date.parse('2026-11-30T07:00:00+00:00'));
  const wordingOnly = (id, changedAt) => changedAt <= (optionalThrough.get(id) ?? 0);
  const reorderedKeys = new Map([
    ['mcq-0350f0f5e0b6e07d6e9aa92a',1],
    ['mcq-caddbeea0c2ddb05d26e2f22',0],
    ['mcq-38e4e7a93de1d3642f3d9d86',2]
  ]);
  // A practice grade identifies the wording the reader saw. Legacy grades
  // only have a date. Numbers are release times in ms, strings identify
  // later stems and choices that no legacy grade could have answered.
  // Compact menus and the attempt log can supply just an ID. The release
  // index holds the same practice wording identifiers used by full questions.
  let practice=new Map();
  function indexPractice(rows){
    practice=new Map(rows.filter(q=>q.kind==='practice'&&q.wording!=null).map(q=>[q.id,q]));
  }
  // Two printed review keys were misprints and were put right in v1141 (Eias, 1 January 2027). An answer from
  // before keeps the grade that it got then: standing() reads it from the log, and the question can be answered anew.
  const keyPutRight = new Map([
    ['pq-3a399c125d2abb44',Date.parse('2027-01-01T13:15:00Z')],
    ['pq-ae18ef01bc251cac',Date.parse('2027-01-01T13:15:00Z')],
    ['pq-17c059c432567bce',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-c39985ef7aa936f4',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-7eaa9bbdc79fb293',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-f3b22c5b527cc9ee',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-216db5b070891829',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-153ac2636bad6aba',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-2aa9a323156e424a',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-79ea9516ad729edf',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-80b260ace1e76e0c',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-a9477a327a7a7240',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-48de08097445316f',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-720d8f05f65cea74',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-3e2b982ef12ab872',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-ac3fcd1056edf2a1',Date.parse('2027-01-01T18:30:00Z')],
    ['pq-2e0d3bc0ec2579af',Date.parse('2027-01-01T18:30:00Z')]
  ]);
  function current(q){return q.wording==null&&q.kind!=='past'?practice.get(q.id)||q:q;}
  function rewritten(q, answer) {
    q=current(q);
    if (q.kind !== 'practice' || q.wording == null || !answer?.checked) return false;
    if (answer.wording != null) return answer.wording !== q.wording;
    return typeof q.wording === 'string' || answer.at < q.wording;
  }
  function priorAnswer(q, answer) {
    q=current(q);
    if (q.wording != null) return rewritten(q, answer) ? {...answer,checked:false,olderVersion:true} : answer;
    // Compact chapter annotations carry only IDs and accepted indexes.
    const changedAt = q.sourceChecked?.changedAt ? Date.parse(q.sourceChecked.changedAt)
      : reorderedKeys.has(q.id) ? optionalThrough.get(q.id) : keyPutRight.get(q.id) ?? NaN;
    if (!answer?.checked || !(answer.at < changedAt)) return answer;
    if (!wordingOnly(q.id, changedAt)) return {...answer,checked:false,olderVersion:true};
    if (!reorderedKeys.has(q.id)) return answer;
    // Distractors were rewritten. Only the old key has a known current equivalent.
    // A link menu may have only the ID. Preserve the grade even when
    // there is no current option index to display.
    if (answer.selected === reorderedKeys.get(q.id)) return {...answer,selected:q.c ?? q.accepted?.[0] ?? null};
    return {...answer,selected:null,previouslyMissed:true};
  }
  const legacy=()=>LEGACY.flatMap(([changedAt,ids])=>ids.map(id=>({id,changedAt})));
  return {legacy, priorAnswer, rewritten, wordingOnly, indexPractice, get practice(){return practice;}};
})();
