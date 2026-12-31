/* MCQs use only their own store. Existing notebook, drill and progress formats
   are unchanged. Content-derived IDs prevent answers moving to another item. */
window.HazzardMCQ = (() => {
  const isProseNode=(...args)=>HazzardChapterContent.isProseNode(...args);
  const isProseRange=(...args)=>HazzardChapterContent.isProseRange(...args);
  const proseWalker=(...args)=>HazzardChapterContent.proseWalker(...args);
  // Regular practice shares one set of crossed-out options per question. Look
  // up the previous route format only until this question is next edited.
  // Timed papers and full exams still own the marks of their particular attempt.
  function crossouts(scope,previousRoute){
    const key='hazzard-attempt-crossouts-v1',shared='questions';
    let recent,legacy;
    function prior(id){
      if(!legacy||recent!==scope()){
        recent=scope();
        legacy={...HazzardScreenResume.get(previousRoute,key),...HazzardScreenResume.get(recent,key)};
      }
      return legacy[id];
    }
    let saved=HazzardScreenResume.get(shared,key)||{};
    const change=fn=>{saved=HazzardScreenResume.update(key,shared,40,fn)};
    return {
      has:(id,index)=>!!(saved[id]??prior(id))?.[index],
      toggle(id,index){
        change(state=>{
          const options={...(state[id]??prior(id))};
          options[index]=!options[index];
          return {...state,[id]:options};
        });
        return saved[id][index];
      },
      clear(ids){
        const changed=ids.filter(id=>saved[id]||prior(id));
        if(changed.length)change(state=>{
          for(const id of changed)state[id]={};
          return state;
        });
      }
    };
  }
  const topicNames = new Map([
    ["Biology of Aging", "Biology of Aging and Longevity"],
    ["Demography", "Demography and Epidemiology"],
    ["CGA", "Comprehensive Geriatric Assessment"],
    ["Dementia", "Dementia Including Alzheimer Disease"],
    ["Depression", "Major Depression"],
    ["Sleep", "Sleep Disorders"],
    ["Pain", "Pain Management"],
    ["OA", "Osteoarthritis"],
    ["HTN", "Hypertension"],
    ["COPD", "Chronic Obstructive Pulmonary Disease"],
    ["Diabetes", "Diabetes Mellitus"],
    ["Thyroid", "Thyroid Diseases"],
    ["CKD", "Chronic Kidney Disease"],
    ["Palliative", "Palliative Care Across Care Settings"],
    ["Ethics", "Ethical Issues"],
    ["Elder Abuse", "Elder Mistreatment"],
    ["Community/LTC", "Community and Long-Term Care"],
    ["Rehab", "Rehabilitation"],
    ["Vision/Hearing", "Vision and Hearing"],
    ["Periop", "Perioperative Care: Evaluation and Management"],
    ["Parkinson's", "Parkinson Disease and Related Disorders"],
    ["Arrhythmia", "Cardiac Arrhythmias"],
    ["Prevention", "Prevention and Screening"],
    ["Syncope/Dizziness", "Syncope and Dizziness"],
    ["Sarcopenia", "Muscle Aging and Sarcopenia"],
    ["Behavioral Symptoms of Dementia", "Behavioral Symptoms of Dementia and Psychoactive Drug Therapy"],
    ["Immunology/Inflammation", "Immunology and Inflammation"],
    ["Hematologic Malignancies/Plasma Cell Disorders", "Hematologic Malignancies (Leukemia/Lymphoma) and Plasma Cell Disorders"],
    ["Rheumatoid/Autoimmune Disease", "Rheumatoid Arthritis and Other Autoimmune Diseases"],
    ["Back Pain/Spinal Stenosis", "Back Pain and Spinal Stenosis"],
    ["Hepatobiliary/Gastrointestinal", "Hepatobiliary and Gastrointestinal Disorders"]
  ]);
  // The one name of a topic on every screen: capitals as in the chapter titles, Harrison topics marked one way.
  const topicName = name => (topicNames.get(name) || name || '').replace(/^Harrison:\s*/, 'Harrison · ')
    .replace(/(^|[\s(/-])(?!(?:and|of|in|on|to|the|with|for)\b)(\p{Ll})/gu, (_, lead, letter) => lead + letter.toUpperCase());
  const KEY = 'hazzard-mcq-v1';
  let activeTrack='Subspec';
  function sessionURL(ids){
    const url=new URL(location.href);url.search='';url.hash='';
    url.searchParams.set('chapter','bank');url.searchParams.set('session',ids.map(currentId).join(','));
    return url.pathname+url.search;
  }
  // A set is drawn by the picker once per opening.
  function setURL(ids,title=''){return sessionURL(ids)+'&set=1'+(title?'&setTitle='+encodeURIComponent(title):'');}
  // A question opened by tapping a row in a list (a chapter's Questions list, the Questions screen, Notebook, Saved
  // questions, search results) is not a set he started: header and phone Back return to that list. A started set
  // (Start questions, Today, Review, Weak spots, a topic row, a past paper, a timed test) carries one of these markers.
  const STARTED_SET=['startPractice','set','session','review','today','weakTopic','weakDrill','sitting','retry','saved','concept','concepts','quick','focus'];
  function openedFromList(href=location.href){
    const params=new URL(href,location.href).searchParams;
    return params.has('q')&&params.get('chapter')!=='mock'&&!STARTED_SET.some(key=>params.has(key));
  }
  function openPreview(url,host,trigger){
    const target=new URL(url,location.href);
    if(target.origin!==location.origin||!target.searchParams.get('chapter'))return false;
    HazzardRouter.go(target.href);return true;
  }
  const GENERATED_FLAGS_KEY='hazzard-generated-flags-v1';
  const drillTier=q=>q.source==='drill'||!!q.sourceChecked;
  const generated=q=>q.kind==='practice'&&!drillTier(q);
  const validGeneratedFlags=value=>Array.isArray(value)&&value.every(flag=>flag!==null&&typeof flag==='object'&&!Array.isArray(flag)&&typeof flag.id==='string'&&flag.id.length>0&&Number.isFinite(flag.at)&&flag.at>=0);
  const MIGRATION_KEY='hazzard-mcq-id-aliases-v53-r1';
  let aliases={},aliasesPromise;
  const currentId=id=>aliases[id]||id;
  function loadAliases(){return aliasesPromise ||= json('data/mcq/id-aliases.json').then(value=>{aliases=value;}).catch(error=>{aliasesPromise=null;throw error;});}
  // With nothing answered or scheduled on this device there are no older IDs to translate.
  const hasHistory=()=>[KEY,LOG_KEY,HazzardReview.KEY].some(key=>HazzardStorage.storedValue(key)!==null);
  function currentAnswers(source){
    const answers={};
    // Prefer the canonical record on a timestamp tie, including Undo tombstones.
    for(const [id,a] of Object.entries(source).sort(([a],[b])=>Number(!!aliases[b])-Number(!!aliases[a]))){
      const target=currentId(id);if(!answers[target]||a.at>=answers[target].at)answers[target]=a;
    }
    return answers;
  }
  function migrateValue(key,value){
    // Keep every historical record. Canonical copies allow old and new clients
    // to coexist; read-time resolution also covers papers without changing IDs.
    if(key===HazzardReview.KEY)return HazzardReview.canonical(value);
    return key===KEY?{...value,answers:{...value.answers,...currentAnswers(value.answers)}}:value;
  }
  async function migrateSaved(){
    await loadAliases();
    if(localStorage.getItem(MIGRATION_KEY)==='1'||HazzardStorage.blockedKeys().length)return;
    for(;;){
      const raw=HazzardStorage.storedValue(KEY);
      const next=raw===null?null:JSON.stringify(migrateValue(KEY,readStore(false)));
      await HazzardStorage.snapshot();
      if(HazzardStorage.snapshotsAvailable!==false&&HazzardStorage.status.snapshotError&&!/snapshots are unavailable|slow to start/i.test(HazzardStorage.status.snapshotError))throw Error(HazzardStorage.status.snapshotError);
      // Another open tab may save while the snapshot transaction is pending.
      if(HazzardStorage.storedValue(KEY)!==raw)continue;
      if(next!==raw)HazzardStorage.setItem(KEY,next);
      break;
    }
    HazzardStorage.setItem(MIGRATION_KEY,'1');
    await HazzardStorage.flush();
  }
  const FLAGS_KEY='hazzard-mcq-flags-v1',LAW_TOPICS=[30,31,32,33,34];
  const SAVED_KEY='hazzard-mcq-saved-v1';
  const emptySaved=()=>({version:1,questions:{},topics:{}});
  function validSaved(v){return record(v)&&v.version===1&&['questions','topics'].every(kind=>record(v[kind])&&Object.entries(v[kind]).every(([id,r])=>(kind==='questions'?/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/:/^\d{1,3}$/).test(id)&&record(r)&&typeof r.saved==='boolean'&&Number.isFinite(r.at)&&r.at>=0));}
  function mergeSaved(a,b){
    const out=emptySaved();
    for(const kind of ['questions','topics'])for(const source of [b,a])for(const[id,r]of Object.entries(source[kind])){
      const key=kind==='questions'?currentId(id):id,old=out[kind][key];
      // Deletion wins a tie, including aliases of the same question.
      if(!old||r.at>old.at||r.at===old.at&&!r.saved)out[kind][key]={...r};
    }
    return out;
  }
  function readSaved(){return mergeSaved(emptySaved(),HazzardStorage.readProtected(SAVED_KEY,emptySaved));}
  let revisionUndo=null,revisionNotice='';
  function setSaved(kind,ids,saved,feedback=true){
    const value=readSaved(),at=Math.max(Date.now(),...ids.map(id=>(value[kind][id]?.at||0)+1));
    const previous=ids.map(id=>[id,kind==='questions'?isSaved(id,value.questions,HazzardReview.read().items):!!value[kind][id]?.saved]);
    for(const id of ids)value[kind][id]={saved,at};
    HazzardStorage.setItem(SAVED_KEY,JSON.stringify(value));
    revisionUndo={kind,previous,at};
    if(feedback)revisionMessage(saved?'Saved for revision.':'Removed from saved.');
    else{revisionNotice='';revisionUndo=null;}
  }
  function isSaved(id,saved,review){
    const flag=saved[id];
    return flag ? flag.saved : !!review[id]?.unsure;
  }
  // The collection and its practice action share saved or legacy Unsure questions that can still be served.
  function savedQuestions(items){
    const review=HazzardReview.read().items,saved=readSaved().questions,serve=servable();
    return items.filter(q=>isSaved(currentId(q.id),saved,review)&&serve(q));
  }
  // Questions saved on the study day (Israeli date), newest first: [{id,at}]. Saved and then unsaved drops out.
  function savedOn(day=HazzardReview.day()){
    return Object.entries(readSaved().questions).filter(([,r])=>r.saved&&HazzardReview.day(r.at)===day)
      .map(([id,r])=>({id,at:r.at})).sort((a,b)=>b.at-a.at);
  }
  const choiceLabels={Correct:'נכון','Your answer':'תשובתך'};
  function choiceLabel(script,text){return script.lang==='he'?choiceLabels[text]:text;}
  function revisionButtons(q){
    const id=currentId(q.id),marked=isSaved(id,readSaved().questions,HazzardReview.read().items);
    return '<button type="button" data-revision="questions" data-review-later data-revision-ids="'+id+'" aria-pressed="'+marked+'">'+HazzardIcon('bookmark') +(marked?'Saved':'Save')+'</button>';
  }
  function mountQuestionTools(page){
    const mark=page.querySelector('[data-review-later]'),note=page.querySelector('[data-question-note-toggle]');
    const header=page.querySelector('.review-session .review-progress,.mcq-question-toolbar,.sim-tools');
    if(!header||(!mark&&!note))return;
    const group=document.createElement('span');group.className='mcq-question-tools action-bar';
    if(mark)group.append(mark);
    if(note)group.append(note);
    header.append(group);
    const emptied=page.querySelector('.mcq-confidence');
    if(emptied&&!emptied.childElementCount)emptied.remove();
  }
  function mountQuestionControls(host){
    const page=host.querySelector('.mcq-page'),bar=page?.querySelector('.mcq-actions,.sim-actions');
    host.classList.toggle('question-run',!!bar&&!!page?.querySelector('.mcq-stem,.practice-result'));
    document.dispatchEvent(new Event('reader-question-navigation'));
    if(!bar)return;
    const stem=page.querySelector('.mcq-stem');
    if(stem&&!page.querySelector('h1')){stem.setAttribute('role','heading');stem.setAttribute('aria-level','1');}
    mountQuestionTools(page);
     const heading=page.querySelector('.mcq-question-toolbar,.sim-tools');
    if(heading){
      heading.after(...page.querySelectorAll('.mcq-revision-status'));
      const question=heading.closest('[data-bank-id]');
      if(question&&!page.querySelector('.review-session .review-progress')){
        const clock=page.querySelector('.paper-progress [data-mock-clock]');
        const counter=question.querySelector(':scope > .question-counter');
        const meter=question.querySelector(':scope > .question-position');
        const controls=[clock,meter,counter].filter(Boolean);
        // A clock or saved-question meter keeps the controls on their own row.
        if(controls.length===1&&counter)heading.prepend(counter);
        else if(controls.length){
          const strip=document.createElement('div');strip.className='question-topline';
          strip.append(...controls);heading.before(strip);
          // A timed test keeps Pause and Submit on the time row: one row, and Submit far from Next.
          const paperTools=clock&&page.querySelector('.mock-paper-tools');
          if(paperTools){strip.append(...paperTools.children);paperTools.remove();}
          const submit=clock&&page.querySelector('button[data-mcq=end-paper]');if(submit)strip.append(submit);
        }
      }
    }
    // Keep one footer outside the changing question body, in the same
    // scroll container as the question and inside its event delegation.
    host.append(bar);
  }
  const CURSORS_KEY='hazzard-question-cursors-v1';
  function readCursors(){
    try{return JSON.parse(localStorage.getItem(CURSORS_KEY))||{};}catch{return {};}
  }
  function writeCursor(key,value){
    try{
      const cursors=readCursors();
      if(JSON.stringify(cursors[key])!==JSON.stringify(value))HazzardStorage.setItem(CURSORS_KEY,JSON.stringify({...cursors,[key]:value}));
      return true;
    }catch{return false;}
  }
  function todaySession(entry=history.state?.todaySession,day=HazzardReview.day()){
    const saved=readCursors().today;
    return saved?.day===day?saved:entry?.day===day?entry:null;
  }
  function resetReviewBatch(session){
    return {day:session.day,ids:session.reviewIds??session.dueIds,position:0,answers:{}};
  }
  // A review can teach a Harrison chapter while belonging to a numbered Hazzard study set.
  const studyChapter=q=>q?.studyChapter??(q?.source==='harrison-rq'?null:q?.chapter);
  const reviewOnly=q=>q?.source==='harrison-rq'&&!q.studyChapter;
  // One daily policy for the card, the draw, overdue and chapter starts.
  // Reuse Recently read and explicit Read checks. Never reschedule a grade.
  const readingKeys=['hazzard-place-v1','hazzard-reading-progress-v1'];
  let lastReading;
  function readingOrder(){
    const day=HazzardReview.day(),[places,progress]=readingKeys.map(HazzardStorage.storedValue);
    if(lastReading?.day===day&&lastReading.places===places&&lastReading.progress===progress)return lastReading;
    const pages=new Map();
    const normalize=id=>String(id).replace(/^ima-harrison-\d+e-ch/,'H').replace(/^(H?\d+|law)s$/,'$1');
    for(const [raw,manual] of [[places,false],[progress,true]]){
      try{
        for(const [id,record] of Object.entries(JSON.parse(raw)?.chapters||{})){
          const at=manual?record?.read&&record.readAt:record?.at;
          const key=normalize(id);
          if(at>0&&HazzardReview.day(at)===day)pages.set(key,Math.max(at,pages.get(key)||0));
        }
      }catch{} // A missing reading position cannot block practice.
    }
    // As in the exam counts, only the home chapter and Required articles
    // own a past question. Bibliography links to other chapters do not.
    function recentPage(q){
      if(!pages.size)return;
      const home=normalize(studyChapter(q));
      if(q.suppliedArticle&&pages.get('articles')>(pages.get(home)||0))return 'articles';
      if(pages.has(home))return home;
    }
    const waits=q=>q?.kind==='past'&&!!recentPage(q);
    const preferred=q=>q?.kind==='practice'&&!!recentPage(q);
    // Give each page one turn before a second, newest first on ties.
    // A refill continues around the same pages, counting the slots kept.
    function fromReading(pool,prior,limit,choose){
      const groups=new Map();
      for(const q of pool){
        const page=recentPage(q);
        if(!groups.has(page))groups.set(page,{at:pages.get(page),used:0,rows:[]});
        groups.get(page).rows.push(q);
      }
      for(const q of prior){
        const group=groups.get(recentPage(q));
        if(group)group.used++;
      }
      const queue=[...groups.values()],result=[];
      while(queue.length&&result.length<limit){
        queue.sort((a,b)=>a.used-b.used||b.at-a.at);
        const group=queue[0];
        result.push(choose(group.rows));
        group.used++;
        if(!group.rows.length)queue.shift();
      }
      return result;
    }
    function chapterSet(rows,chapter,filter,answers){
      if(chapter==='bank'||filter.term||filter.saved||filter.sitting||filter.kind==='past'||filter.mode==='weak')
        return {now:rows,waiting:[]};
      const waiting=rows.filter(waits);
      if(!pages.has(normalize(chapter))&&!waiting.length)return {now:rows,waiting};
      const fresh=new Set(unanswered(rows,answers));
      const rank=q=>fresh.has(q)?q.kind==='practice'?0:1:2;
      const now=rows.filter(q=>!waits(q)).sort((a,b)=>rank(a)-rank(b));
      return {now,waiting};
    }
    return lastReading={day,places,progress,waits,preferred,fromReading,chapterSet};
  }
  // A chapter includes its bibliography, its collection and every question
  // filed there. Collection lists alone omit newer practice questions.
  function chapterMembership(catalog,evidence,lawIds,articleIds){
    const map=new Map();
    function add(key,ids){
      if(!map.has(key))map.set(key,new Set());
      const members=map.get(key);
      for(const id of ids||[])members.add(currentId(id));
    }
    for(const [key,ids] of Object.entries(evidence?.currentChapters||{}))add(key,ids);
    for(const [key,group] of Object.entries(evidence?.study||{}))if(group.ids)add(key,group.ids);
    add('law',lawIds);add('articles',articleIds);
    for(const q of catalog){
      const chapter=studyChapter(q);
      if(chapter!=null)map.get(String(chapter))?.add(currentId(q.id));
    }
    return map;
  }
  // Only automatic study draws use this rule. An official slot stays eligible
  // even when the reader assigns it to an off-syllabus chapter.
  const inSyllabusMix=q=>q.kind!=='practice'||!reviewOnly(q)&&!window.HazzardElectiveChapters?.has(String(studyChapter(q)));
  // Each pair asks for the same decision in a different patient. Pairs
  // are directional: sharing a topic or a third question is insufficient.
  const alternatives=new Map([
    ["mcq-00da325ec5a2980bb0d542ef",["mcq-fa12d74c7ad0a688dc6e7762"]],
    ["mcq-00e8dfdf8adec2ded435f657",["mcq-cced8de75504ff464b30e5f6"]],
    ["mcq-03f2d251e63e4dd9a8c4925b",["mcq-58d9e1a3c06f72b4e9a3d015"]],
    ["mcq-041747d2188be93271d452d3",["mcq-88db767a3d22600681cc3403","mcq-87d329c905cb99a4f4653c4b"]],
    ["mcq-0455ddd0fbd88a1d8794fc36",["mcq-6359c4dd0ed9339f7fc697bf"]],
    ["mcq-067444b432d1ce3a5048282b",["mcq-57bb9d26280991fa5ff60b48"]],
    ["mcq-0843216d1d80b289ce4c2fe0",["mcq-35c3397a609aedc40810e103"]],
    ["mcq-08d1f5a8c0d9c28af969b1a0",["mcq-10a79c37fd7f79258a055ad6"]],
    ["mcq-0920a748e0a91ab6130abe84",["mcq-9b2e57d04c18a3f6e7d90b15"]],
    ["mcq-0981df60817848c93ee89b8b",["mcq-7e4a2cd9400c0e8231db7ab7"]],
    ["mcq-09cca39e41aefaed9c1a48ed",["mcq-5e33c7b5c13de2899a3e7d37"]],
    ["mcq-0a7aedd5886827aad9858504",["mcq-1cefbbe1c52a1fadf2b84188"]],
    ["mcq-0b52c61d654f02debc281edf",["mcq-bd49b19d4774e71a74783922"]],
    ["mcq-0e6d84b15f6cc59dec2289b4",["mcq-45a491901013de697b48b67e"]],
    ["mcq-0fdff73e3a9bc14b8b0602a6",["mcq-1cefbbe1c52a1fadf2b84188"]],
    ["mcq-1075f6c0fed2b86a8c672639",["mcq-a38a0960ff44d5f32d5124d7"]],
    ["mcq-10be7c951b2f4755be8289f0",["mcq-ef261a098f8672c64662342c","mcq-ee71416e707d0535be5626cd"]],
    ["mcq-10e482f34b0093040e469441",["mcq-b929b3d7a73967a0c1a1d05c"]],
    ["mcq-164d2c16ae284a801df88f42",["mcq-7f9940fce334df01e560b5ee"]],
    ["mcq-16901cf73d684c18a48a5302",["mcq-413d3e0dbdfd7b412154d731","mcq-c22fe3e92df4ec6916d47d2e"]],
    ["mcq-1904407ac923c5e35093bc75",["mcq-63ebb23696fba0e2f17b3ab3","mcq-434fee2f9e18eb9201246bf4","mcq-bb672b5aa517a219e3da25e1"]],
    ["mcq-1b935f088ea2d978eb27f125",["mcq-c802383ac537a5b8e7e6e92b"]],
    ["mcq-1bbe7663ed422d20fc60e429",["mcq-061da3244caf57dfd08da354","mcq-5e5f55bf19cc80f1c05a891f"]],
    ["mcq-1c1d22553b1e9359cd9cf5c0",["mcq-502221edae2596a969c86e65"]],
    ["mcq-1c685beb5a151f2a77188d3d",["mcq-79476ca3236e86af5b00e399","mcq-5e5f55bf19cc80f1c05a891f"]],
    ["mcq-1c6a8632e81d4eaae66344e3",["mcq-5bb18ba4065abd15e45db761"]],
    ["mcq-1cefbbe1c52a1fadf2b84188",["mcq-0a7aedd5886827aad9858504","mcq-0fdff73e3a9bc14b8b0602a6"]],
    ["mcq-1d7675d40164e88332093c6a",["mcq-622756065ee09c30f171397f","mcq-b5b99a3479fad89725e0ec1e"]],
    ["mcq-1de979eb6f87a866165b9192",["mcq-b88c68466d63c59f4dc3543b"]],
    ["mcq-1def02caa9a571a0e4cdf820",["mcq-75fdc00ca50225501fbce7d9"]],
    ["mcq-20a89ae728bfd48aa37c408e",["mcq-ed9e0819482ca4fd571a30f7"]],
    ["mcq-220259a17e8cb2c80db75649",["mcq-755516e250bdebb7ab0dc8a0","mcq-bf75aaaa17aee518bc3067d1"]],
    ["mcq-24bedb4fc2743f9050842ceb",["mcq-fe30e2bbe8292ea2aec0b027"]],
    ["mcq-2991933007833ce0da74037c",["mcq-d4ffcaf62406056cf53956ea"]],
    ["mcq-2a8987c0f5a2335ad2472059",["mcq-53f3f3dfba6cba7bd697a2fb"]],
    ["mcq-2b1c5d975fe4b5b68808179c",["mcq-300408a80b3f83981078959c"]],
    ["mcq-2d1786892545587066d2aa36",["mcq-b6d72dfcfb409739ec7a3740"]],
    ["mcq-2e8af180d92f33f1fe3d58cf",["mcq-8b37a9d45165857b790d42d1"]],
    ["mcq-2f73a8a4d4704bd22e35f5be",["mcq-bcad2ae9ed5d8f6005ec7700"]],
    ["mcq-300408a80b3f83981078959c",["mcq-2b1c5d975fe4b5b68808179c"]],
    ["mcq-31782ec7576d24363ccf2c35",["mcq-d168e056be287bb33fdbd251"]],
    ["mcq-31ffd5c95f21bfdd5a71b1dd",["mcq-3f5e94cfb742e5dbffbcb894"]],
    ["mcq-3250fb29aa354afe8da672ef",["mcq-3da7ad5fdd4f04dc0a499390"]],
    ["mcq-34a0bf614f4ba4b956e58736",["mcq-4c87a69fb6cfbb1ec43212e4"]],
    ["mcq-35c3397a609aedc40810e103",["mcq-0843216d1d80b289ce4c2fe0"]],
    ["mcq-37c5c16a83b774dcea48e938",["mcq-e330eb4e5f665a79b9e25542"]],
    ["mcq-3da7ad5fdd4f04dc0a499390",["mcq-9a1c8f56d9bae3f6755b3191","mcq-3250fb29aa354afe8da672ef"]],
    ["mcq-3f5e94cfb742e5dbffbcb894",["mcq-31ffd5c95f21bfdd5a71b1dd"]],
    ["mcq-403fd909d8963b5766ac33df",["mcq-ff1bb9a8fb50801f49be7e43"]],
    ["mcq-413d3e0dbdfd7b412154d731",["mcq-c22fe3e92df4ec6916d47d2e"]],
    ["mcq-414e4a7d3115d25f06b0fe23",["mcq-debf2480d4ea96b45f0436ac","mcq-bc24e7f8e5a730eac8743b21"]],
    ["mcq-427dd5d1617e80e5e1500067",["mcq-3b8faf6e64daca2d45b372a4"]],
    ["mcq-434fee2f9e18eb9201246bf4",["mcq-63ebb23696fba0e2f17b3ab3","mcq-1904407ac923c5e35093bc75","mcq-bb672b5aa517a219e3da25e1"]],
    ["mcq-452a5972839367e2dbab3541",["mcq-34ff75f3517ac7ad1aa32443"]],
    ["mcq-465a1afd6cb544dfc2a096cf",["mcq-696d0992adfba82092b0fe89"]],
    ["mcq-4810ef5eef58ab84ed1ebf5f",["mcq-c097a4ee0e4ce1d2692e5bb9"]],
    ["mcq-483ba137e7521258bd3c1d68",["mcq-b1301f87c03da7628e080984"]],
    ["mcq-4b4070c930367032e194dba4",["mcq-c1274914cba2d00a9f7a599b"]],
    ["mcq-4bd44c1b63181235607f0841",["mcq-903556706471b53d9ce6af6a"]],
    ["mcq-4c87a69fb6cfbb1ec43212e4",["mcq-34a0bf614f4ba4b956e58736"]],
    ["mcq-502221edae2596a969c86e65",["mcq-1c1d22553b1e9359cd9cf5c0"]],
    ["mcq-528bcc9401b7da148470b0ec",["mcq-9a5521c0b305a823a1c95ef5"]],
    ["mcq-53f3f3dfba6cba7bd697a2fb",["mcq-2a8987c0f5a2335ad2472059"]],
    ["mcq-54abfb3201d262c46e1c4f83",["mcq-4f1c8a27b39e60d5a2c71e84"]],
    ["mcq-57bb9d26280991fa5ff60b48",["mcq-067444b432d1ce3a5048282b"]],
    ["mcq-57c4cc79fa07a7e570f0a73b",["mcq-1216dd5c0559f27d9bddba59"]],
    ["mcq-584efd4ae05bbe5c48d0409f",["mcq-3dc2a69b905c9d9f2e459726"]],
    ["mcq-58b328e4cbe6658e1392e2ee",["mcq-75c8b91ee216b1bffa22c487","mcq-f1589279c5d1ec00eddda651"]],
    ["mcq-5bb18ba4065abd15e45db761",["mcq-1c6a8632e81d4eaae66344e3"]],
    ["mcq-5c015ff511f043da1fc9ffa2",["mcq-ef261a098f8672c64662342c"]],
    ["mcq-5e33c7b5c13de2899a3e7d37",["mcq-09cca39e41aefaed9c1a48ed"]],
    ["mcq-5e44f7b9b75a76f17420c999",["mcq-ae57d7e3dbf3fae93069f0a6"]],
    ["mcq-5e5f55bf19cc80f1c05a891f",["mcq-1c685beb5a151f2a77188d3d"]],
    ["mcq-603718e526c636243fd20352",["mcq-cd1e5b9e55753699940d9d75"]],
    ["mcq-604adc4456ae05d5f323750d",["mcq-a3d289b01e0ebc03c9182d22"]],
    ["mcq-616924f78920339a5d333846",["mcq-9eb504634160c4bce04a1d3a"]],
    ["mcq-6359c4dd0ed9339f7fc697bf",["mcq-0455ddd0fbd88a1d8794fc36"]],
    ["mcq-63ebb23696fba0e2f17b3ab3",["mcq-1904407ac923c5e35093bc75","mcq-434fee2f9e18eb9201246bf4"]],
    ["mcq-6677f777758d2ad5db4e0aa7",["mcq-93ad66707395c98cc6dc232c"]],
    ["mcq-696d0992adfba82092b0fe89",["mcq-465a1afd6cb544dfc2a096cf"]],
    ["mcq-6ac81ad456229f54ada964e7",["mcq-7405c0b803d1747acc182777"]],
    ["mcq-6c750e6f74bd836077090e32",["mcq-dc273bbcbd9d3932d110ec30"]],
    ["mcq-6c76daed1c0fae0916954643",["mcq-c7b8aaa5f955c5b07624fa94"]],
    ["mcq-6f8426ae4684b83a52880f44",["mcq-7405c0b803d1747acc182777"]],
    ["mcq-7405c0b803d1747acc182777",["mcq-6f8426ae4684b83a52880f44","mcq-6ac81ad456229f54ada964e7"]],
    ["mcq-755516e250bdebb7ab0dc8a0",["mcq-bf75aaaa17aee518bc3067d1","mcq-220259a17e8cb2c80db75649"]],
    ["mcq-75c8b91ee216b1bffa22c487",["mcq-58b328e4cbe6658e1392e2ee"]],
    ["mcq-75fdc00ca50225501fbce7d9",["mcq-1def02caa9a571a0e4cdf820"]],
    ["mcq-76c3fe4d0034388d48825975",["mcq-e5af08b2b6e688438dff073e"]],
    ["mcq-77e6ef73149271bca24a7601",["mcq-cb3ee2dcbc4281bbfe17752b"]],
    ["mcq-79476ca3236e86af5b00e399",["mcq-1c685beb5a151f2a77188d3d"]],
    ["mcq-7e4a2cd9400c0e8231db7ab7",["mcq-0981df60817848c93ee89b8b"]],
    ["mcq-7f9940fce334df01e560b5ee",["mcq-164d2c16ae284a801df88f42"]],
    ["mcq-850127ed700137db3455a85e",["mcq-e2a9f5ace31e635c39772ebc","mcq-b026c7f64739ce2d350498ce"]],
    ["mcq-85ecd5f34b95bd4208559b25",["mcq-58b6dd03522fd6e50c0981dd"]],
    ["mcq-87d97d9a7a60602c31a10797",["mcq-70b969d20330a195846a9108"]],
    ["mcq-8b37a9d45165857b790d42d1",["mcq-2e8af180d92f33f1fe3d58cf"]],
    ["mcq-903556706471b53d9ce6af6a",["mcq-be5c4a3f5dd7a38ef810e625"]],
    ["mcq-911d970243b87dbe2fe1c675",["mcq-bcad2ae9ed5d8f6005ec7700","mcq-2f73a8a4d4704bd22e35f5be"]],
    ["mcq-93174381fd654b82b0cca672",["mcq-2a8987c0f5a2335ad2472059","mcq-53f3f3dfba6cba7bd697a2fb"]],
    ["mcq-93ad66707395c98cc6dc232c",["mcq-6677f777758d2ad5db4e0aa7"]],
    ["mcq-94046bbc8c7e9ec313c279d7",["mcq-273e3161b622c7fe9ba93bab"]],
    ["mcq-94d8d083a8c02aada8820fe9",["mcq-b6044b05ab6f0de0afb98f4d"]],
    ["mcq-95d90103995305ae519c4834",["mcq-e0bdc251ee2d28c1c47b0686"]],
    ["mcq-96ca17572f1dc65de0f78ebe",["mcq-aec133a95d9dc7c236ac727f","mcq-a6cde1a8daf57ef900597884"]],
    ["mcq-9a1c8f56d9bae3f6755b3191",["mcq-3da7ad5fdd4f04dc0a499390"]],
    ["mcq-9a5521c0b305a823a1c95ef5",["mcq-528bcc9401b7da148470b0ec"]],
    ["mcq-9b2e57d04c18a3f6e7d90b15",["mcq-0920a748e0a91ab6130abe84"]],
    ["mcq-9bbc0fdb792de2dfb28c9eb8",["mcq-58d8255747e7d138581228b9"]],
    ["mcq-9dcabfcf87a03b3d498fce3d",["mcq-a3bda36f293f2ad9135fe261"]],
    ["mcq-9e41920180218015f9a52e2c",["mcq-f90f16bbdf89988585d9f0a2"]],
    ["mcq-9eb504634160c4bce04a1d3a",["mcq-616924f78920339a5d333846"]],
    ["mcq-9f480bcc831187d54db7aa64",["mcq-2f065ad1b64332daa43c4d42"]],
    ["mcq-9fe3a7a060ff40da4220ba8c",["mcq-a06a249f42d8488cf43481df"]],
    ["mcq-a06a249f42d8488cf43481df",["mcq-9fe3a7a060ff40da4220ba8c","mcq-f1793b202accb3a87f8b4ffe"]],
    ["mcq-a0f7f7618fd752661f8e48af",["mcq-c934f85740cf8a8c28af83b2"]],
    ["mcq-a38a0960ff44d5f32d5124d7",["mcq-e6f8098d395ff99d1bd7f305"]],
    ["mcq-a3d289b01e0ebc03c9182d22",["mcq-b5b99a3479fad89725e0ec1e","mcq-604adc4456ae05d5f323750d"]],
    ["mcq-a476927383fb7c173d729ef2",["mcq-9b2e57d04c18a3f6e7d90b15"]],
    ["mcq-aaaff8a7e448bd8cbc4f3b98",["mcq-cefbcfb0c1f9c2cc757da6d1"]],
    ["mcq-ae0d624a5184f046705b0afe",["mcq-64c96c5c68a994e375e93fdc","mcq-9434c4a2307c199ddf5c5db3"]],
    ["mcq-b026c7f64739ce2d350498ce",["mcq-850127ed700137db3455a85e"]],
    ["mcq-b1301f87c03da7628e080984",["mcq-483ba137e7521258bd3c1d68"]],
    ["mcq-b46cd8ffb128f21dac24b95e",["mcq-70b969d20330a195846a9108"]],
    ["mcq-b5b99a3479fad89725e0ec1e",["mcq-a3d289b01e0ebc03c9182d22"]],
    ["mcq-b6044b05ab6f0de0afb98f4d",["mcq-94d8d083a8c02aada8820fe9"]],
    ["mcq-b636980ea067e5dc8b2d57c5",["mcq-45c428a96ead52c22f71bb35"]],
    ["mcq-b6d72dfcfb409739ec7a3740",["mcq-2d1786892545587066d2aa36"]],
    ["mcq-b83da14732e3306ed9970cce",["mcq-dd5a69f7afc8e268a8b06f00"]],
    ["mcq-b88c68466d63c59f4dc3543b",["mcq-1de979eb6f87a866165b9192"]],
    ["mcq-b929b3d7a73967a0c1a1d05c",["mcq-10e482f34b0093040e469441"]],
    ["mcq-bb672b5aa517a219e3da25e1",["mcq-1904407ac923c5e35093bc75","mcq-434fee2f9e18eb9201246bf4"]],
    ["mcq-bc24e7f8e5a730eac8743b21",["mcq-414e4a7d3115d25f06b0fe23"]],
    ["mcq-bcad2ae9ed5d8f6005ec7700",["mcq-2f73a8a4d4704bd22e35f5be"]],
    ["mcq-bd49b19d4774e71a74783922",["mcq-0b52c61d654f02debc281edf"]],
    ["mcq-be5c4a3f5dd7a38ef810e625",["mcq-903556706471b53d9ce6af6a"]],
    ["mcq-bf75aaaa17aee518bc3067d1",["mcq-755516e250bdebb7ab0dc8a0","mcq-220259a17e8cb2c80db75649"]],
    ["mcq-c097a4ee0e4ce1d2692e5bb9",["mcq-4810ef5eef58ab84ed1ebf5f"]],
    ["mcq-c22fe3e92df4ec6916d47d2e",["mcq-413d3e0dbdfd7b412154d731"]],
    ["mcq-c24f583e2f83fe771a93990b",["mcq-6044b79c758751bd5fc2b0a1"]],
    ["mcq-c6b6b0376463f87b97f47931",["mcq-cb3ee2dcbc4281bbfe17752b"]],
    ["mcq-c802383ac537a5b8e7e6e92b",["mcq-1b935f088ea2d978eb27f125"]],
    ["mcq-c934f85740cf8a8c28af83b2",["mcq-a0f7f7618fd752661f8e48af"]],
    ["mcq-cb821058a8ec2093841fd0cb",["mcq-6ec400f9db9a3a7e95c14d1f"]],
    ["mcq-cc5ed5c15c99b056ebeda566",["mcq-fe6e0f3cd5d219d35cb2228c"]],
    ["mcq-cced8de75504ff464b30e5f6",["mcq-00e8dfdf8adec2ded435f657"]],
    ["mcq-cd1e5b9e55753699940d9d75",["mcq-603718e526c636243fd20352"]],
    ["mcq-cefbcfb0c1f9c2cc757da6d1",["mcq-aaaff8a7e448bd8cbc4f3b98"]],
    ["mcq-d332a08b6fe7baa4d221260c",["mcq-afa8d1441e5d09c65dac0f44"]],
    ["mcq-d395c70b56fb704455cf3e08",["mcq-ef261a098f8672c64662342c"]],
    ["mcq-d4ffcaf62406056cf53956ea",["mcq-2991933007833ce0da74037c"]],
    ["mcq-d62027de720f4bc81315d771",["mcq-238976b0d84f94072a9bf892","mcq-931333cc3fd23da0c84ed044"]],
    ["mcq-dab406d7d1b72255c764472d",["mcq-f40497dce170d4c065ef636a"]],
    ["mcq-dc273bbcbd9d3932d110ec30",["mcq-6c750e6f74bd836077090e32"]],
    ["mcq-dc7ff82449b55e43a32f82c6",["mcq-38accf1cb04548c3a20d5b90"]],
    ["mcq-debf2480d4ea96b45f0436ac",["mcq-414e4a7d3115d25f06b0fe23"]],
    ["mcq-e04066f84a3a95a8b9aab699",["mcq-3671082063b153f4b63779c6"]],
    ["mcq-e0bdc251ee2d28c1c47b0686",["mcq-95d90103995305ae519c4834"]],
    ["mcq-e138ae4c54e9bc2b8f8c2a9d",["mcq-960ca99d3f3a6cd6cdf2bb46"]],
    ["mcq-e1593b4c91f0875d66348128",["mcq-45a491901013de697b48b67e"]],
    ["mcq-e2a9f5ace31e635c39772ebc",["mcq-850127ed700137db3455a85e"]],
    ["mcq-e330eb4e5f665a79b9e25542",["mcq-37c5c16a83b774dcea48e938"]],
    ["mcq-e494106a09620abcbc2a7e06",["mcq-502221edae2596a969c86e65","mcq-1c1d22553b1e9359cd9cf5c0"]],
    ["mcq-e6f8098d395ff99d1bd7f305",["mcq-a38a0960ff44d5f32d5124d7"]],
    ["mcq-e71329f82512960352dd33a0",["mcq-53f9cbaf7821f01a14a18c0d"]],
    ["mcq-e8a56f26a86525647deb9581",["mcq-2a98558ad5630e49964afd55"]],
    ["mcq-ed6e458181638ccce203d48a",["mcq-ed9e0819482ca4fd571a30f7"]],
    ["mcq-ed9e0819482ca4fd571a30f7",["mcq-20a89ae728bfd48aa37c408e","mcq-ed6e458181638ccce203d48a"]],
    ["mcq-ee71416e707d0535be5626cd",["mcq-ef261a098f8672c64662342c"]],
    ["mcq-ef261a098f8672c64662342c",["mcq-d395c70b56fb704455cf3e08","mcq-ee71416e707d0535be5626cd","mcq-5c015ff511f043da1fc9ffa2"]],
    ["mcq-f1589279c5d1ec00eddda651",["mcq-58b328e4cbe6658e1392e2ee"]],
    ["mcq-f1793b202accb3a87f8b4ffe",["mcq-a06a249f42d8488cf43481df"]],
    ["mcq-f2767b550997768d287f7738",["mcq-b3f79b5c49979f15875c9a71"]],
    ["mcq-f40497dce170d4c065ef636a",["mcq-dab406d7d1b72255c764472d"]],
    ["mcq-f6ef6ea91e391566fe18e81f",["mcq-0920a748e0a91ab6130abe84","mcq-9b2e57d04c18a3f6e7d90b15"]],
    ["mcq-f7cdd68518d6671b51791c12",["mcq-061da3244caf57dfd08da354","mcq-79476ca3236e86af5b00e399"]],
    ["mcq-fa12d74c7ad0a688dc6e7762",["mcq-00da325ec5a2980bb0d542ef"]],
    ["mcq-fd5c824187f1c0a2dd0dfcf3",["mcq-20a89ae728bfd48aa37c408e","mcq-ed9e0819482ca4fd571a30f7","mcq-ed6e458181638ccce203d48a"]],
    ["mcq-fd9d0f637d71d1ae1ad4cae6",["mcq-62145f451c81055626e2959c"]],
    ["mcq-fda71abd73e488940f33d8a8",["mcq-1c685beb5a151f2a77188d3d","mcq-79476ca3236e86af5b00e399","mcq-5e5f55bf19cc80f1c05a891f"]],
    ["mcq-fe30e2bbe8292ea2aec0b027",["mcq-24bedb4fc2743f9050842ceb"]],
    ["mcq-fe6e0f3cd5d219d35cb2228c",["mcq-cc5ed5c15c99b056ebeda566"]],
    ["mcq-ff953c4f5cde2966a8ac98cc",["mcq-6044b79c758751bd5fc2b0a1"]]
  ]);
  // Today begins with up to four questions missed twice or more on their present wording (Eias, 31.12.2026): last
  // answered wrong, or answered right since and due again.
  const LEADS=4;
  function missedTwice(rows){
    const answers=readStore().answers,log=historyItems(),items=HazzardReview.read().items;
    const wrong=new Set(readyForPractice({rows,answers,lastWrong:true}));
    return rows.filter(q=>{
      const id=currentId(q.id),list=log[id]||[],first=firstAttempt(list,q,answers[id]);
      const own=q.kind==='practice'&&first?list.slice(list.indexOf(first)):list;
      return own.filter(e=>e[4]==='answer'&&!e[5]&&e[1]==='w').length>1&&
        (wrong.has(q)||HazzardReview.isDue(HazzardReview.withGradeTime(items[id],answers[id],q)));
    });
  }
  function returnMisses(pool,batch,session){
    if(batch.returned||batch.extra||session?.run)return batch;
    const review=HazzardReview.read(),available=servable(),answers=readStore().answers;
    const log=historyItems();
    const {today,attempted}=dayAttempts(batch.day);
    const {pending,elsewhere}=attemptedElsewhere();
    const order=readingOrder();
    const eligible=pool.filter(available).filter(q=>!order.waits(q)).filter(q=>q.kind!=='past'||!q.t.endsWith('-Basic'));
    const wrong=pick('menu',{rows:eligible,lastWrong:true,answers});
    const latest=id=>Math.max(answers[id]?.at||0,(log[id]?.findLast(e=>e[4]==='answer'&&!e[5])?.[0]||0)*60000);
    const misses=wrong.map(q=>q.id).filter(id=>!today.has(id)&&!pending.has(id)&&
      !HazzardReview.scheduledNow(review.items[id])&&!batch.ids.includes(id));
    misses.sort((a,b)=>latest(a)-latest(b)||a.localeCompare(b));
    // The places at the head of Today that no due question takes go to the oldest ones missed twice.
    const twice=new Set(missedTwice(eligible).map(q=>q.id)),open=Math.max(0,LEADS-batch.ids.filter(id=>twice.has(id)).length);
    const leads=new Set(misses.filter(id=>twice.has(id)).slice(0,open));
    misses.sort((a,b)=>Number(leads.has(b))-Number(leads.has(a)));
    // A set already begun on the previous reader keeps all its slots.
    const keep=review.batch?.day===batch.day||session?.day===batch.day;
    const limit=HazzardReview.dailySize(pool);
    const slots=Math.min(5,keep?Math.max(0,limit-batch.ids.length):limit);
    const returning=onePerDecision(misses.map(id=>({id})),null,batch.ids).slice(0,slots).map(q=>q.id);
    const ids=[...returning,...batch.ids.slice(0,Math.max(limit-returning.length,keep?batch.ids.length:0))];
    const returned=Object.fromEntries(returning.map(id=>[id,id]));
    const byId=new Map(eligible.map(q=>[q.id,q])),wrongSet=new Set(wrong.map(q=>q.id));
    const reserved=new Set([...ids,...(session?.newIds||[]),...(readCursors().next?.ids||[])]);
    // An independent first try on a new case fills one review slot.
    // Never take a pending case from a test, Next or another review.
    for(const [i,id] of ids.entries()){
      if(!alternatives.has(id)||!wrongSet.has(id)||today.has(id)||keep&&!returned[id])continue;
      if((log[id]||[]).filter(e=>e[4]==='answer'&&!e[5]).length<3)continue;
      const sibling=alternatives.get(id).find(k=>byId.has(k)&&!reserved.has(k)&&!elsewhere.has(k)&&
        !attempted.has(k)&&!answers[k]?.checked&&answers[k]?.selected==null&&!decisionFor.has(k));
      if(!sibling)continue;
      reserved.add(sibling);delete returned[id];returned[sibling]=id;ids[i]=sibling;
    }
    return {...batch,ids,returned,totalDue:batch.totalDue+returning.length};
  }
  function dailyReviewBatch(items,session=todaySession(null)){
    const pool=items.filter(dailyEligible);
    const batch=session?.run?resetReviewBatch(session):HazzardReview.todayBatch(pool);
    if(batch.extra)return {...batch,ids:[],position:0,extra:false};
    // A saved batch can predate a syllabus change. Keep its storage untouched.
    const live=new Set(HazzardReview.currentPool(pool).map(q=>q.id));
    return returnMisses(pool,{...batch,ids:batch.ids.filter(id=>live.has(currentId(id)))},session);
  }
  function revisionMessage(message){
    revisionNotice=message;
    HazzardTransient.arm('.mcq-revision-status',()=>{
      revisionUndo=null;revisionNotice='';
      document.querySelectorAll('.mcq-revision-status').forEach(node=>node.remove());
    });
  }
  // A review question offers Remove from reviews (HazzardReview.remove). The answer and Undo take the button's place until he leaves the question.
  let reviewCatalog=null,reviewLeft=null;
  function reviewRemoveLine(q,all){
    const id=currentId(q.id);
    if(reviewLeft?.id!==id)reviewLeft=null;
    try{
      if(reviewLeft)return '<p class="meta mcq-review-remove" role="status"><span>'+escape(reviewLeft.message)+'</span>'+(reviewLeft.undo?' <button type="button" data-revision="review-undo" data-revision-ids="'+id+'">Undo</button>':'')+'</p>';
      if(!HazzardReview.inReviews(q.id,all))return '';
      reviewCatalog=all;
      return '<p class="meta mcq-review-remove"><button type="button" data-revision="review" data-revision-ids="'+id+'">Remove from reviews</button></p>';
    }catch{return '';}
  }
  function revisionStatus(){return (revisionNotice?'<p class="meta mcq-revision-status" role="status">'+escape(revisionNotice)+(revisionUndo?' <button data-revision="undo">Undo</button>':'')+'</p>':'');}
  function changeRevision(button){
    const kind=button.dataset.revision;
    if(kind==='review-undo'){
      if(!HazzardReview.restore(reviewLeft?.undo))throw Error(HazzardHealth.trouble.changedReviews);
      window.HazzardDebug?.step?.('review kept',reviewLeft.id);
      reviewLeft=null;
    }else if(kind==='review'){
      // Remove from reviews: the question leaves the reviews; its answers and marks stay.
      const id=button.dataset.revisionIds,undo=HazzardReview.remove([id],reviewCatalog);
      reviewLeft={id,undo,message:undo?'Removed from reviews.':'Not in your reviews.'};
      if(undo)window.HazzardDebug?.step?.('review removed',id);
    }else if(kind==='undo'){
      if(!revisionUndo)return;
      const value=readSaved(),{kind,previous,at}=revisionUndo;
      if(previous.some(([id])=>value[kind][id]?.at!==at))throw Error(HazzardHealth.trouble.changedSaved);
      const now=Math.max(Date.now(),at+1);for(const[id,saved]of previous)value[kind][id]={saved,at:now};
      HazzardStorage.setItem(SAVED_KEY,JSON.stringify(value));revisionUndo=null;revisionMessage('Change undone.');
    }else{
      const ids=button.dataset.revisionIds.split(','),value=readSaved();
      setSaved(kind,ids,button.hasAttribute('data-revision-remove')?false:!ids.every(id=>kind==='questions'?isSaved(id,value.questions,HazzardReview.read().items):value[kind][id]?.saved),!(kind==='questions'&&button.closest('.mcq-page')?.querySelector('.mcq-options')));
    }
  }
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-revision]');if(!button||button.disabled)return;
    try{
      await HazzardStorage.withWriteLock(()=>changeRevision(button));
    }catch(error){
      const message=HazzardHealth.plain(error,HazzardHealth.trouble.saveQuestion);
      if(button.dataset.revision.startsWith('review'))reviewLeft={id:button.dataset.revisionIds,message};
      else{revisionUndo=null;revisionMessage(message);}
    }
    const host=button.closest('.mcq-page')?.parentElement,kind=button.dataset.revision;
    dispatchEvent(new Event('hazzard-saved-change'));
    host?.querySelector(kind.startsWith('review')?'.mcq-review-remove button':'[data-revision="'+kind+'"]')?.focus({preventScroll:true});
  });

  const LOG_KEY='hazzard-mcq-log-v1',BAD_KEY='hazzard-mcq-bad-v1';
  const emptyLog=()=>({version:1,items:{}}),emptyBad=()=>({version:1,items:{}});
  // The Hebrew letter printed on each key that carries one of the choice letters.
  const HEBREW_CAPS={t:'\u05d0',c:'\u05d1',d:'\u05d2',s:'\u05d3',v:'\u05d4'};
  // The keyboard of every question screen. A choice answers to its number and to the key that carries the letter shown
  // beside it, in either keyboard language. Enter, N and the right arrow are Next, P and the left arrow are Prev,
  // U saves and F flags. Returns the control on this screen that the key stands for.
  function pressedControl(event,host){
    const at=selector=>event.target.closest?.(selector);
    if(event.repeat||event.altKey||event.ctrlKey||event.metaKey||document.querySelector('dialog[open]')||
      at('input,textarea,select,[contenteditable]:not([contenteditable="false"])'))return null;
    const letter=HazzardControls.letterKey(event),choices=[...host.querySelectorAll('.mcq-options .mcq-option')];
    const shown=choices.map(choice=>choice.querySelector('.mcq-letter').textContent);
    const number=/^[1-9]$/.test(event.key)?Number(event.key)-1:shown.findIndex(label=>label===letter.toUpperCase()||label===HEBREW_CAPS[letter]);
    const arrow=at('.mcq-lab-scroll,.table-scroll')?'':event.key;
    const next=letter==='n'||arrow==='ArrowRight'||event.key==='Enter'&&!at('a,button:enabled,summary');
    const action=next?'[data-mcq=next],[data-sim=next]':letter==='p'||arrow==='ArrowLeft'?'[data-mcq=prev],[data-sim=prev]':
      letter==='u'?'[data-review-later]':letter==='f'?'[data-sim=flag]':'';
    const control=choices[number]||(action?host.querySelector(action):null);
    return control&&!control.disabled&&control.getClientRects().length?control:null;
  }
  const questionId=id=>/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(id);
  // Positions 0–5 stay the original attempt. The optional tail holds seconds
  // to answer, visible explanation seconds, minute in the sitting and whether
  // a reading link was followed. A missing observation is never a zero.
  const validTime=n=>n===null||Number.isSafeInteger(n)&&n>=0;
  const validTiming=t=>Array.isArray(t)&&t.length===4&&t.slice(0,3).every(validTime)&&[0,1,null].includes(t[3]);
  function validLog(v){
    return record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,entries])=>questionId(id)&&Array.isArray(entries)&&
      entries.every(e=>Array.isArray(e)&&(e.length===6||e.length===10&&validTiming(e.slice(6)))&&
        Number.isInteger(e[0])&&e[0]>=0&&['c','w','u'].includes(e[1])&&[0,1].includes(e[2])&&
        typeof e[3]==='string'&&e[3].length>0&&e[3].length<200&&['answer','unsure'].includes(e[4])&&
        typeof e[5]==='boolean'&&(e[4]!=='unsure'||e[1]==='u'&&e[2]===0)));
  }
  // Earlier readers require exactly six fields. Store the optional tails in
  // the very same log, beside the corresponding rows, for file exchange only.
  function portableLog(raw){
    try{
      const log=JSON.parse(raw);
      if(!validLog(log))return raw;
      const times={};
      for(const [id,rows] of Object.entries(log.items)){
        if(rows.some(e=>e.length>6))times[id]=rows.map(e=>e.length>6?e.splice(6):null);
      }
      return Object.keys(times).length?JSON.stringify({...log,times}):raw;
    }catch{return raw;}
  }
  // Older rows have minute precision. Preserve their tie-breaker. New
  // rows also record the offset within the minute after any Today prefix.
  function attemptOrder(a,b){
    if(a[0]!==b[0])return a[0]-b[0];
    const within=e=>{
      const suffix=e[3].slice(e[3].lastIndexOf(':')+1);
      return /^[0-9a-z]{10}$/.test(suffix)?parseInt(suffix.slice(0,4),36):-1;
    };
    return within(a)-within(b)||a[3].localeCompare(b[3]);
  }
  function mergeLog(a,b){
    const maps=new Map();
    for(const source of [b,a])for(const [id,entries] of Object.entries(source.items)){
      const key=currentId(id);
      if(!maps.has(key))maps.set(key,new Map());
      const events=maps.get(key);
      for(const [i,row] of entries.entries()){
        const tail=source.times?.[id]?.[i];
        const e=row.length===6&&validTiming(tail)?[...row,...tail]:row;
        const old=events.get(e[3]);
        if(!old){events.set(e[3],[...e]);continue;}
        const winner=JSON.stringify(e.slice(0,5))<JSON.stringify(old.slice(0,5))?e:old;
        const merged=[...winner];merged[5]=old[5]||e[5];
        if(e.length>6||old.length>6){
          for(let j=6;j<=9;j++){
            const seen=[e[j],old[j]].filter(Number.isFinite);
            merged[j]=seen.length?Math.max(...seen):null;
          }
        }
        events.set(e[3],merged);
      }
    }
    return {version:1,items:Object.fromEntries([...maps].sort(([a],[b])=>a.localeCompare(b)).map(([id,m])=>[id,[...m.values()].sort(attemptOrder)]))};
  }
  // Several counters read the same history during a grade. Rebuild it
  // only when the validated log or the alias table actually changes.
  let historyCache;
  function historyItems(log=rawValue(LOG_KEY,validLog,emptyLog)){
    if(historyCache?.log!==log||historyCache.aliases!==aliases)
      historyCache={log,aliases,items:mergeLog(emptyLog(),log).items};
    return historyCache.items;
  }
  function attemptCode(at){
    // Keep retries within one minute in their actual order.
    return (at%60000).toString(36).padStart(4,'0')+crypto.getRandomValues(new Uint32Array(1))[0].toString(36).padStart(7,'0').slice(-6);
  }
  function explanationTime(id,token,seconds,opened){
    return HazzardStorage.withWriteLock(()=>{
      if(HazzardStorage.blocked(LOG_KEY))return;
      const log=rawValue(LOG_KEY,validLog,emptyLog),list=log.items[id];
      const index=list?.findIndex(e=>e[3]===token)??-1;
      if(index<0)return;
      const e=list[index];
      if(e.length!==10||e[5])return;
      const copy=list.slice(),row=copy[index]=e.slice();
      row[7]=Math.max(e[7]||0,seconds);row[9]=opened?1:e[9]||0;
      if(e[7]===row[7]&&e[9]===row[9])return;
      HazzardStorage.setItem(LOG_KEY,JSON.stringify({...log,items:{...log.items,[id]:copy}}));
    }).catch(()=>{}); // Optional timing can never prevent a grade from being saved.
  }
  function validBad(v){return record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,r])=>questionId(id)&&record(r)&&typeof r.bad==='boolean'&&Number.isFinite(r.at)&&r.at>=0);}
  function mergeBad(a,b){const out=emptyBad();for(const source of [b,a])for(const[id,r]of Object.entries(source.items)){const key=currentId(id),old=out.items[key];if(!old||r.at>old.at||r.at===old.at&&!r.bad)out.items[key]={...r};}return out;}
  // Strict reads are deliberately separate from recovery-backed UI reads.
  function rawValue(key,valid,empty){
    if(key===KEY||key===LOG_KEY||key===HazzardReview.KEY)return HazzardStorage.readStudy(key,empty);
    const raw=HazzardStorage.storedValue(key);
    if(raw===null)return empty();
    const value=JSON.parse(raw);
    if(!valid(value))throw Error(HazzardHealth.trouble.blockedStore);
    return value;
  }
  function readBad(){const value=HazzardStorage.readProtected(BAD_KEY,emptyBad);if(!validBad(value))throw Error(HazzardHealth.trouble.blockedStore);return mergeBad(emptyBad(),value);}
  function badItems(){try{return readBad().items;}catch{return {};}}
  function bad(id){return !!badItems()[currentId(id)]?.bad;}
  function logAction(q,kind='answer',eventId=null,at=Date.now(),prior){
    eventId ||= attemptCode(at);
    try{const before=(prior??currentAnswers(rawValue(KEY,validStore,()=>({version:1,answers:{}})).answers))[currentId(q.id)];return {id:currentId(q.id),entry:[Math.floor(at/60000),'u',kind==='answer'&&(!before?.checked||!Number.isInteger(before.selected)||HazzardChanged.rewritten(q,before))?1:0,eventId,kind,false]};}catch{return null;}
  }
  function appendLog(action){
    if(!action||Array.isArray(action)&&!action.length)return;
    if(HazzardStorage.blocked(LOG_KEY))throw Error(HazzardHealth.trouble.logSave);
    const value=rawValue(LOG_KEY,validLog,emptyLog),incoming=emptyLog();
    for(const {id,entry} of Array.isArray(action)?action:[action])(incoming.items[id]||=[]).push(entry);
    // A normal tap adds one attempt to one question. Reuse the validated
    // log and replace only that list. Imports and full papers still merge.
    if(Array.isArray(action)){
      HazzardStorage.setItem(LOG_KEY,JSON.stringify(mergeLog(value,incoming)));
      return;
    }
    const {entry}=action,{items}=value;
    const previous=items[action.id],last=previous?.at(-1);
    const ordered=!last||attemptOrder(last,entry)<0;
    const next=ordered&&!previous?.some(e=>e[3]===entry[3])?
      {...value,items:{...items,[action.id]:[...(previous||[]),entry]}}:mergeLog(value,incoming);
    HazzardStorage.setItem(LOG_KEY,JSON.stringify(next));
  }
  function rollbackAnswer(previousValues,error){
    let restored=true;
    for(const [key,raw] of previousValues){
      try{
        if(raw===null)HazzardStorage.putRaw(key,null);
        else HazzardStorage.putRaw(key,raw);
      }catch{restored=false;}
    }
    // Capture the finished rollback once, even if the next practice-place write also fails.
    HazzardStorage.snapshot();
    if(error!==undefined)HazzardHealth.error('answer save',error);
    const full=error===undefined||HazzardHealth.isQuota(error);
    if(!full)return restored?HazzardHealth.plain(error,HazzardHealth.trouble.saveAnswer)
      :HazzardHealth.trouble.rollback;
    return restored?HazzardHealth.NOTEBOOK_FULL+' After that, select your answer again.'
      :HazzardHealth.trouble.rollback+' '+HazzardHealth.NOTEBOOK_FULL;
  }
  function persistedAnswer(id,a){try{const actual=currentAnswers(readStore(false).answers)[currentId(id)];return actual?.at===a.at&&actual?.checked===a.checked&&actual?.selected===a.selected;}catch{return false;}}

  const SYSTEM_KEY='hazzard-mcq-israeli-system-v1';
  const VIEW_KEY='hazzard-mcq-view-v1';
  const membership=q=>[...new Set([q.topic,...(q.topics||[])])];
  const choicesOf=value=>Array.isArray(value)?value:value==='all'?[]:[value];
  const validChoices=(value,allowed)=>typeof value==='string'?(value==='all'||allowed(value)):Array.isArray(value)&&new Set(value).size===value.length&&value.every(v=>typeof v==='string'&&allowed(v));
  const validYears=value=>validChoices(value,v=>/^\d{4}$/.test(v));
  const validLevels=value=>validChoices(value,v=>['Basic','Subspec','unspecified'].includes(v));
  const matchesYear=(q,value)=>!choicesOf(value).length||choicesOf(value).includes(q.t.slice(0,4));
  const matchesLevel=(q,value)=>!choicesOf(value).length||choicesOf(value).some(v=>v==='unspecified'?!/-(Basic|Subspec)$/.test(q.t):q.t.endsWith('-'+v));
  const validTopics=value=>/^(all|\d{1,3})$/.test(value)&&!Array.isArray(value)||Array.isArray(value)&&new Set(value.map(String)).size===value.length&&value.every(v=>/^[0-9]{1,3}$/.test(v));
  const topicChoicesOf=value=>choicesOf(value).map(String);
  const newSeed=previous=>{let seed;do{seed=crypto.getRandomValues(new Uint32Array(1))[0];}while(seed===previous);return seed;};
  function validView(v){return record(v)&&v.version===1&&questionId(v.id)&&['all','past','practice','drill','law','articles'].includes(v.filter)&&validYears(v.year)&&validLevels(v.level)&&validTopics(v.topic)&&['source','topic','shuffled'].includes(v.sort)&&(v.seed===undefined||Number.isInteger(v.seed)&&v.seed>=0&&v.seed<=0xffffffff)&&(v.sortChosen===undefined||typeof v.sortChosen==='boolean')&&typeof v.missedOnly==='boolean'&&typeof v.flagsView==='boolean'&&Number.isFinite(v.scroll)&&v.scroll>=0&&Number.isFinite(v.at)&&v.at>=0&&(v.missedIds==null||Array.isArray(v.missedIds)&&v.missedIds.every(id=>questionId(id)));}
  const mergeView=(a,b)=>a.at>=b.at?a:b;
  // Compare saved content, not freshness; key order is not a change either.
  function savedContent(value){
    return JSON.stringify(value,(key,item)=>key==='at'?undefined:
      record(item)?Object.fromEntries(Object.keys(item).sort().map(k=>[k,item[k]])):item);
  }
  // New sets use the active catalogue. Chapter layouts and archived
  // question links identify retired records when old work is displayed.
  const retiredIds=new Set();
  function noteRetired(ids){for(const id of ids)retiredIds.add(id);}
  const retired=id=>retiredIds.has(currentId(id));
  const SETTINGS_KEY='hazzard-practice-settings-v1',PLACE_KEY='hazzard-practice-place-v1';
  const settingNames=['includeStandout','shufflePastOptions','generatedSelected','drillSelected'];
  const defaultPracticeSettings=()=>({version:1,includeStandout:false,shufflePastOptions:true,generatedSelected:true,drillSelected:true,at:0});
  function validSettings(v){return v!==null&&typeof v==='object'&&v.version===1&&settingNames.every(k=>typeof v[k]==='boolean')&&(v.practiceLanguage===undefined||['he','en'].includes(v.practiceLanguage))&&Number.isFinite(v.at)&&v.at>=0;}
  function settingsFromRaw(raw){try{const v=JSON.parse(raw);return validSettings(v)?v:null;}catch{return null;}}
  function readSettings(){return settingsFromRaw(localStorage.getItem(SETTINGS_KEY))||defaultPracticeSettings();}
  function mergeSettings(a,b){
    const settings=!validSettings(a)?b:!validSettings(b)||a.at>=b.at?a:b;
    if(!settings||!a?.practiceLanguage&&!settings.practiceLanguage)return settings;
    const next={...settings};
    if(a?.practiceLanguage)next.practiceLanguage=a.practiceLanguage;
    else delete next.practiceLanguage;
    return next;
  }
  let {shufflePastOptions,practiceLanguage}=readSettings();
  // Only the displayed strings change. Ordering, grading and the wording token
  // are all calculated from the original practice record and its option indexes.
  let markLanguage;
  function showMarkLanguage(id,lang){
    markLanguage=id&&['he','en'].includes(lang)?{id,lang}:null;
  }
  function displayQuestion(q,lang){
    const stem=q?.he?.q||q?.heStem;
    if(q?.inHebrew)return lang==='en'?q.original:q;
    lang??=markLanguage&&markLanguage.id===q?.id?markLanguage.lang:practiceLanguage;
    return !stem||lang==='en'?q:
      {...q,q:stem,o:q.he?.o||q.o,inHebrew:true,original:q};
  }
  function switchLanguage(){
    HazzardStorage.setItem(SETTINGS_KEY,JSON.stringify({...readSettings(),practiceLanguage:(markLanguage?.lang||practiceLanguage)==='en'?'he':'en'}));
    showMarkLanguage(null);
    refreshSettings();
  }
  function refreshSettings(){
    ({shufflePastOptions,practiceLanguage}=readSettings());
    dispatchEvent(new Event('hazzard-practice-settings-change'));
    dispatchEvent(new Event('hazzard-review-change'));
  }
  addEventListener('storage',e=>{if(e.key===SETTINGS_KEY||e.key===null)refreshSettings();});
  const practiceScreens=['bank','review','saved','saved-practice','flags','missed','changed','mock','simulation'];
  function validPracticePlace(p){
    if(!record(p)||p.version!==1||!practiceScreens.includes(p.screen)||!Number.isFinite(p.scroll)||p.scroll<0)return false;
    if(p.id!=null&&!questionId(p.id))return false;
    if(p.view!=null&&!validView(p.view))return false;
    for(const key of ['redoIds','missedIds'])if(p[key]!=null&&(!Array.isArray(p[key])||!p[key].every(id=>questionId(id))))return false;
    if(p.retryAnswers!=null&&!validStore({version:1,answers:p.retryAnswers}))return false;
    return true;
  }
  function readPracticePlace(){
    try{const p=JSON.parse(localStorage.getItem(PLACE_KEY));return validPracticePlace(p)?p:null;}catch{return null;}
  }
  // Several redraws of one tap report the same place; only a changed place is written (each write costs a notebook capture).
  function rememberPractice(screen,detail){try{const raw=JSON.stringify({version:1,screen,...detail,scroll:Math.max(0,detail.scroll)});if(localStorage.getItem(PLACE_KEY)!==raw)HazzardStorage.setItem(PLACE_KEY,raw);}catch{}}
  function practiceURL(){const p=readPracticePlace(),screen=p?.screen||'bank';if(screen==='saved')return '?stats=1#saved';return '?chapter='+(['mock','simulation'].includes(screen)?'mock':'bank')+'&practiceResume=1'+({review:'&review=1&today=1',changed:(p?.optionalRedo?'&redo=optional':'&redo=1')+'&run=1','saved-practice':'&saved=1',simulation:'&simulation=1',mock:p?.building?'&n=builder':'&run=1',flags:'#flags',missed:'#missed'}[screen]||'');}
  function linkedOptions(q){
    const rowLetters=q.labTable?.rows?.map(row=>String(row[0]||'').trim().replace(/[.'"׳״): -]+$/u,''))||[];
    const letters=rowLetters.filter(label=>/^[A-Dא-ד]$/u.test(label));
    if(letters.length>=2&&new Set(letters).size===letters.length)return true;
    const stem=[q.q,q.he?.q].filter(Boolean).join('\n');
    const references=/(?:\b(?:patient|case|option|choice|answer|group|figure|table)\s+[A-D](?![\p{L}\d])|(?:מטופל|חולה|תשובה|אפשרות|מקרה|קבוצה)\s+[א-ד]['׳״"]?(?![\p{L}\d]))/iu;
    if(references.test(stem))return true;
    const enumerated=[...stem.matchAll(/(?:^|\n|\s{2,})([A-Dא-ד])[.)׳]\s+/gu)];
    if(new Set(enumerated.map(m=>m[1])).size>=2)return true;
    return [...q.o,...q.he?.o||[]].some(o=>/(?:\b(?:all|none) of (?:the )?(?:above|these)|\bboth\s+[A-D]\s+(?:and|&)\s+[A-D]\b|כל (?:התשובות|האפשרויות|האמור לעיל|הנ["״']ל)|אף (?:אחת|אחד) (?:מהתשובות|מהאפשרויות|מהנ["״']ל)|(?:תשובות|אפשרויות)\s+[א-דA-D]['׳״"]?\s*(?:ו[- ]?|and|&)\s*[א-דA-D](?![\p{L}\p{N}]))/iu.test(o));
  }
  function answerLabels(q,order=q.o.map((_,i)=>i),accepted=q.accepted||[q.c]){
    const letters=questionScript(q).letters;
    return order.flatMap((n,i)=>accepted.includes(n)?[letters[i]||String(i+1)]:[]).join(', ');
  }
  // One answer-option row piece for every question screen (question bank, Today, sets, timed tests, full past papers
  // and their reviews). pick: the option chosen (undefined when none); shown: right and wrong are revealed; locked:
  // the choice can no longer change; attr: the choice's data attribute (option on question screens, choice in past papers).
  function optionRowsHTML({q,order=q.o.map((_,i)=>i),accepted=q.accepted||[q.c],pick,shown=false,locked=false,crossed=()=>false,attr='option'}){
    q=displayQuestion(q);
    const script=questionScript(q),letters=script.letters;
    const table=q.inHebrew?null:q.optionTable;
    const cells=row=>row.map(value=>'<bdi dir="auto">'+escape(value)+'</bdi>').join(' ');
    const heading=table?'<div class="mcq-column-heads"><span>'+cells(table.header)+'</span></div>':'';
    return '<div class="mcq-options'+(table?' mcq-tabular':'')+'" role="group" aria-label="Answer options" dir="'+script.dir+'" lang="'+script.lang+'">'+heading+order.map((i,display)=>{
      const letter=letters[display]||String(display+1),picked=pick===i,right=shown&&accepted.includes(i),wrong=shown&&picked&&!right,out=!!crossed(i),note='mcq-option-note-'+q.id+'-'+i;
      return '<div class="mcq-option-row'+(out&&!locked?' is-crossed':'')+'"><button type="button" class="mcq-option'+(picked?' selected':'')+(right?' correct':'')+(wrong?' wrong':'')+'" data-'+attr+'="'+i+'" aria-pressed="'+picked+'" aria-describedby="'+note+'"'+(locked?' disabled':'')+'>'+
        '<span class="mcq-letter" aria-hidden="true">'+letter+'</span>'+
        '<span class="mcq-option-note" id="'+note+'" hidden>Option '+letter+(out?', crossed out':'')+(right?', '+choiceLabel(script,'Correct')+(picked?', '+choiceLabel(script,'Your answer'):''):wrong?', '+choiceLabel(script,'Your answer'):'')+'</span>'+
        (table?'<span class="mcq-mixed" dir="'+script.dir+'">'+cells(table.rows[i])+'</span>':
          '<span class="mcq-mixed" dir="auto" lang="'+questionScript({q:q.o[i]}).lang+'">'+optionHTML(q,i)+'</span>')+'</button>'+
        (locked?'<span class="mcq-cross mcq-answer-mark" aria-hidden="true">'+(right?HazzardIcon('check'):wrong?HazzardIcon('close'):'')+'</span>':
          '<button type="button" class="mcq-cross" title="Cross out or restore this option" data-cross="'+i+'" aria-pressed="'+out+'" aria-label="'+(out?'Restore':'Cross out')+' option '+letter+'"><svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8"/><path d="M6.4 17.6 17.6 6.4"/></svg></button>')+'</div>';
    }).join('')+'</div>';
  }
  // In a Hebrew paper the drug nearest the answer letter is read first.
  // Isolate each Latin group, keeping both the DOM and copied text in paper order.
  function optionHTML(q,i){
    const text=q.o[i]||'';
    if(q.reviewLayout){
      const layout=q.reviewLayout.choices[i];
      return layout.length?questionExplanationAPI().reviewHTML(q,text,layout):escape(text);
    }
    const pair=/^([A-Z][A-Z-]+(?: (?:IM|IV|PO))?) (\([A-Z][A-Z-]+\))$/.exec(text);
    if(!pair||q.kind!=='past'||questionScript(q).dir!=='rtl')return rich(text);
    return '<p dir="rtl"><bdi dir="ltr">'+escape(pair[1])+'</bdi> <bdi dir="ltr" class="mcq-short-bracket">'+escape(pair[2])+'</bdi></p>';
  }
  // A struck option and its circle perform the same action. Keep the attempt's
  // own cross-out handler, including the paper clock and any existing selection.
  function questionButton(target){
    const button=target.closest('button');
    return button?.matches('.is-crossed > .mcq-option:enabled')?
      button.parentElement.querySelector('[data-cross]'):button;
  }
  function showCrossed(row,button,out){
    const letter=row.querySelector('.mcq-letter').textContent,note=row.querySelector('.mcq-option-note');
    row.classList.toggle('is-crossed',out);button.setAttribute('aria-pressed',String(out));
    if(!out&&!row.parentElement.querySelector('.is-crossed'))row.closest('.mcq-question')?.querySelector('.cross-out-hint')?.remove();
    if(note)note.textContent='Option '+letter+(out?', crossed out':'');
    button.setAttribute('aria-label',(out?'Restore':'Cross out')+' option '+letter);
  }
  function crossHint(host){
    try{
      const key='hazzard-cross-hint:'+location.pathname;
      if(sessionStorage.getItem(key))return;
      sessionStorage.setItem(key,'1');
      const hint=document.createElement('p');hint.className='cross-out-hint meta';hint.setAttribute('role','status');
      hint.textContent='Tap the crossed-out option or its circle to restore it.';host.querySelector('.mcq-options')?.after(hint);
    }catch{}
  }
  function questionScript(q){
    q=displayQuestion(q);
    const text=plainText(q.q).replace(/<[^>]+>/g,'');
    const hebrew=(text.match(/[א-ת]/g)||[]).length;
    const latin=(text.match(/[A-Za-z]/g)||[]).length;
    const isHebrew=q.inHebrew||hebrew>0&&(hebrew>=latin/3||/^\s*[^A-Za-zא-ת]*[א-ת]/u.test(text));
    // Longer questions use letters for every option.
    if(q.o?.length>5)return isHebrew?{dir:'rtl',lang:'he',letters:'אבגדהוזחטי'}:{dir:'ltr',lang:'en',letters:'ABCDEFGHIJ'};
    return isHebrew?{dir:'rtl',lang:'he',letters:'אבגדה'}:{dir:'ltr',lang:'en',letters:'ABCDE'};
  }
  // Compare values, never the rendered letter. The returned permutation still
  // points into the published choices, including on a resumed test or review.
  const durationMinutes={minute:1,hour:60,day:1440,week:10080};
  function numericChoices(choices,order,past){
    if(!choices.every(text=>/\d/.test(text)))return null;
    const rows=choices.map(raw=>{
      const text=raw.replace(/[\u200e\u200f\u2060]/g,'').trim().replace(/\s+/g,' ').toLowerCase();
      const values=[];
      const frame=text.replace(/(?:(?<![\d%])[−-])?\d+(?:,\d{3})*(?:\.\d+)?/g,token=>{
        values.push(Number(token.replaceAll(',','').replace('−','-')));
        return '#';
      });
      return {frame,values};
    });
    if(!rows.every(r=>r.frame===rows[0].frame)){
      // Mixed durations are comparable even when the unit changes. A
      // calendar month need not be 30 days. Leave overlapping bounds alone.
      const units=rows.map(r=>r.frame.match(/^(in )?# (minute|hour|day|week|month|year)s?$/));
      if(units.every(match=>match&&match[1]===units[0][1])){
        const periods=rows.map(({values:[n]},i)=>{
          const unit=units[i][2],minutes=durationMinutes[unit];
          if(minutes)return [n*minutes,n*minutes];
          const months=unit==='year'?12*n:n;
          return [months*28*1440,months*31*1440];
        });
        if(past)return order;
        const ranked=order.slice().sort((a,b)=>periods[a][0]-periods[b][0]);
        return ranked.some((id,i)=>i&&periods[ranked[i-1]][1]>periods[id][0])?order:ranked;
      }
      // Bare numbers, limits and ranges may share a unit printed only once.
      // Compound ages and mixed bounds need the supplied order when ambiguous.
      const measures=rows.map(r=>r.frame.match(/^(?:(?:פחות מ|מעל|עד|מתחת ל|כ|below|above|under|over|up to)\s*[-־]?\s*|[~<>≤≥]\s*)?#\s*%?(?:\s*(?:to|עד|[-–])\s*#\s*%?)?\s*(גרם\/ק"ג|שעות|ימים|חודשים|שנים|mg|kg|g|ml|mm hg)?$/u));
      if(!measures.every(Boolean)){
        if(rows.every(r=>r.frame==='#'||r.frame==='# ו־# חודשים'))return order;
        return null;
      }
      if(new Set(measures.map(m=>m[1])).size>1||rows.some(r=>/^(?:פחות|מעל|עד|מתחת|below|above|under|over|up to|[<>≤≥])/.test(r.frame)))return order;
    }
    if(past||rows.some(r=>!r.values.every(Number.isFinite)))return order;
    return order.sort((a,b)=>{
      const left=rows[a].values,right=rows[b].values;
      for(let i=0;i<Math.min(left.length,right.length);i++)if(left[i]!==right[i])return left[i]-right[i];
      return 0;
    });
  }
  // The same order wherever the question opens. A full past paper keeps the printed order.
  function optionOrder(q){
    q=q.original||q;
    const order=q.o.map((_,i)=>i);
    if(q.sourceOptionOrder||linkedOptions(q)||q.kind==='past'&&!shufflePastOptions)return order;
    const numeric=numericChoices(q.o,order,q.kind==='past');
    if(numeric)return numeric;
    if(q.kind!=='past'&&q.sourceType!=='Hazzard practice')return order;
    let seed=2166136261;
    for(const c of q.id)seed=Math.imul(seed^c.charCodeAt(0),16777619)>>>0;
    for(let i=order.length-1;i>0;i--){
      seed=(seed+0x6D2B79F5)>>>0;
      let n=Math.imul(seed^(seed>>>15),1|seed);n^=n+Math.imul(n^(n>>>7),61|n);
      const j=Math.floor(((n^(n>>>14))>>>0)/4294967296*(i+1));
      [order[i],order[j]]=[order[j],order[i]];
    }
    return order;
  }
  let questionExplanation;
  function questionExplanationAPI(){
    return questionExplanation ||= HazzardCreateQuestionExplanation({answerLabels, isProseNode, isProseRange, proseWalker, questionScript, optionOrder, escape, plainText, optionHTML});
  }
  const rich=(...args)=>questionExplanationAPI().rich(...args);
  const stemHTML=(...args)=>questionExplanationAPI().stemHTML(...args);
  const questionImagesHTML=(...args)=>questionExplanationAPI().questionImagesHTML(...args);
  const sourceLine=(...args)=>questionExplanationAPI().sourceLine(...args);
  const revealAnswerMark=(...args)=>questionExplanationAPI().revealAnswerMark(...args);
  const explanationSection=(...args)=>questionExplanationAPI().explanationSection(...args);
  const finishExplanation=(...args)=>questionExplanationAPI().finishExplanation(...args);
  const normalizeSource=value=>['system','Law & ethics','Israeli law & system','Israeli law & ethics'].includes(value)?'law':value;
  const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
  function validStore(value) {
    return record(value) && value.version === 1 && record(value.answers) && Object.entries(value.answers).every(([id,a]) =>
      questionId(id) && record(a) && (a.selected === null || Number.isInteger(a.selected) && a.selected >= 0 && a.selected <= (id.startsWith('pq-') ? 9 : 4)) &&
      typeof a.checked === 'boolean' && (!a.checked || a.selected !== null) && Number.isFinite(a.at) && a.at >= 0);
  }
  function readStore(resolve=true) {
    const value = HazzardStorage.readStudy(KEY,()=>({version:1,answers:{}}),true);
    return resolve?{...value,answers:currentAnswers(value.answers)}:value;
  }
  function mergeStore(current, incoming) {
    const answers = {...incoming.answers};
    for (const [id,a] of Object.entries(current.answers)) if (!answers[id] || a.at >= answers[id].at) answers[id] = a;
    return {version:1,answers};
  }
  function validFlags(value){
    return record(value)&&value.version===1&&record(value.flags)&&record(value.lawTopics)&&Array.isArray(value.lawTopics.ids)&&new Set(value.lawTopics.ids).size===value.lawTopics.ids.length&&value.lawTopics.ids.every(t=>LAW_TOPICS.includes(t))&&Number.isFinite(value.lawTopics.at)&&Object.entries(value.flags).every(([id,f])=>questionId(id)&&record(f)&&typeof f.hidden==='boolean'&&Number.isFinite(f.at)&&Array.isArray(f.scopes)&&f.scopes.length>0&&new Set(f.scopes).size===f.scopes.length&&f.scopes.every(s=>/^(?:topic:\d{1,3}|source:(?:past|practice|law|articles)|chapter:(?:\d+|law|articles)|mock)$/.test(s)));
  }
  function mergeFlags(current,incoming){const flags={...incoming.flags};for(const[id,f]of Object.entries(current.flags))if(!flags[id]||f.at>=flags[id].at)flags[id]=f;return{version:1,flags,lawTopics:current.lawTopics.at>=incoming.lawTopics.at?current.lawTopics:incoming.lawTopics};}
  function validSystem(value){return record(value)&&value.version===1&&typeof value.selected==='boolean'&&Number.isFinite(value.at)&&record(value.flags)&&Object.entries(value.flags).every(([id,f])=>questionId(id)&&record(f)&&typeof f.hidden==='boolean'&&Number.isFinite(f.at));}
  function mergeSystem(current,incoming){const flags={...incoming.flags};for(const[id,f]of Object.entries(current.flags))if(!flags[id]||f.at>=flags[id].at)flags[id]=f;const newest=current.at>=incoming.at?current:incoming;return{version:1,selected:newest.selected,at:newest.at,flags};}
  // The dot between two parts of a label goes down to the next line with the words behind it.
  const dotted = text => String(text??'').replaceAll(' · ',' ·\u00a0');
  const escape = value => String(value??'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  async function json(url) {
    const early=window.HazzardEarlyFetch?.get(url);window.HazzardEarlyFetch?.delete(url);
    let response;
    try { response = await (early||fetch(url)); } catch (error) { throw Object.assign(new Error(HazzardHealth.trouble.question, {cause:error}), {network:true}); }
    if (!response.ok) throw Object.assign(new Error(HazzardHealth.trouble.question), {network:true});
    try { return await response.json(); } catch (error) { throw new Error(HazzardHealth.trouble.question, {cause:error}); }
  }
  let startupMetadata;
  function preload() {
    return startupMetadata ||= Promise.all([
      json('data/mcq/hazzard8e-toc.json'),json('data/mcq/topics.json'),json('data/mcq/collections.json')
    ]).catch(error=>{startupMetadata=null;throw error;});
  }
  function sourceLabel(q) {
    // Use the same section name before and after the full row loads.
    if (q.source === 'harrison-rq' && q.t) return q.t;
    if (q.sourceLine) return q.sourceLine;
    // The catalogue, direct links and hydrated questions use the same checked bibliography.
    // Keep source names and years here. Full citations stay in Sources.
    if (q.sourceChecked?.source) return q.sourceChecked.source
      .replaceAll("Hazzard's Geriatric Medicine and Gerontology, 8th ed.",'Hazzard 8e')
      .replaceAll("Harrison's Principles of Internal Medicine, 22nd ed.",'Harrison 22e')
      .replace(/American Geriatrics Society 2023 Updated AGS Beers Criteria(?:, J Am Geriatr Soc 2023;71\(7\):2052[-–]2081)?/g,'AGS Beers Criteria 2023')
      .replace(/\b4AT [^;]*?Clinical User Guide[^;]*/g,'4AT Clinical User Guide and test')
      .replace(/(\d{4});\d+(?:\(\d+\))?:[e\d]+(?:[-–]\d+)?/g,'$1')
      .replaceAll('Prescribing Information','drug label');
    if (q.kind === 'practice') return 'Practice question';
    const match = /^(\d{4})(?:-(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec))?(?:-(Subspec|Basic))?$/.exec(q.t);
    if (!match) return 'Shlav A';
    return q.examNumber ? HazzardEvidence.label({sitting:q.t,number:q.examNumber}) : HazzardEvidence.sittingLabel(q.t);
  }
  function chapterLabel(q,titles={},{withSource=false}={}){
    if(withSource&&q.chapter&&window.HazzardChapterLabel)return HazzardChapterLabel(q.chapter,q.chapterTitle||titles[q.chapter]);
    const supplied=titles[q.chapter]||q.chapterTitle||'';
    const harrison=window.HazzardChapterLabel?.harrison(q.chapter,supplied);
    if(harrison?.name)return harrison.name;
    const title=supplied.trim();
    if(/^ST[- ]Segment Elevation Myocardial Infarction$/i.test(title))return 'STEMI';
    return title||({law:'Israeli law',articles:'Required articles'}[q.chapter])||'';
  }
  const SOURCE_TITLES={"חוק החולה הנוטה למות, תשס_ו-2005.pdf":"חוק החולה הנוטה למות, תשס״ו-2005","חוק הכשרות המשפטית והאפוטרופסות, תשכ_ב-1962.pdf":"חוק הכשרות המשפטית והאפוטרופסות, תשכ״ב-1962","חוק זכויות החולה, תשנ_ו-1996.pdf":"חוק זכויות החולה, תשנ״ו-1996","10Redefiningtheobligation.pdf":"הגדרה מחדש של חובת ההודעה על נהגים עם מצבי בריאות העלולים לסכן את עצמם וזולתם","1GeriatricsDivisionBroad.pdf":"הגדרת מושגים - נספח","4Recommendations.pdf":"המלצות מותב הוועדה הארצית לחוק החולה הנוטה למות: PEG לחולה עם קיהיון [דמנציה, שיטיון] שהוא נוטה למות","5MedicalGuardianHospitalization.pdf":"מינוי אפוטרופוס על גופו של אדם ו/או רכושו במסגרת אשפוז ממושך","6Activating.pdf":"הפעלת ייפוי כוח מתמשך בביה״ח במקרים דחופים ללא אישור כניסה לתוקף מטעם האפוטרופוס הכללי","7Temporarydecision.pdf":"מקבל החלטות זמני לעניינים רפואיים","8LicensingandOperating.pdf":"אמות מידה לרישוי ותפעול מחלקה גריאטרית ״סיעוד מורכב״","9Procedurefortreatingelderly.pdf":"נוהל טיפול בזקנים נפגעי התעמרות","1_AGS-Beers-2023.pdf":"American Geriatrics Society 2023 updated AGS Beers Criteria® for potentially inappropriate medication use in older adults","B2_enduring-POA_guide_justice-ministry.pdf":"מדריך לממנה - ייפוי כוח מתמשך","Hazzard 8e (marked)":"Hazzard 8e"};
  function sourceTitle(value){let text=String(value||'').replace(/\bhazzard\b[^,;\n]*\.pdf/gi,'Hazzard 8e');for(const [file,title] of Object.entries(SOURCE_TITLES))text=text.split(file).join(title);return text;}
  function preview(text,limit=180){if(text.length<=limit)return text;const part=text.slice(0,limit+1),end=part.search(/\s+\S*$/u);return (end>0?part.slice(0,end):text.split(/\s/u)[0])+'…';}
  const plainText=value=>String(value??'');
  const FAILED_NOTES_KEY='hazzard-failed-error-notes-v1';
  const failedNotes=new Map();
  try{
    const saved=JSON.parse(sessionStorage.getItem(FAILED_NOTES_KEY)||'[]');
    for(const entry of saved){
      // Older tabs kept only a question ID, without the draft text.
      const [id,draft]=Array.isArray(entry)?entry:[entry,null];
      if(questionId(id)&&(!draft||typeof draft.rule==='string'&&typeof draft.tag==='string'&&Number.isFinite(draft.at)))failedNotes.set(id,draft);
    }
  }catch{}
  function rememberFailedNote(id,draft){
    const previous=failedNotes.get(id);
    if(draft===undefined){if(!failedNotes.delete(id))return;}
    else{
      if(previous?.rule===draft.rule&&previous?.tag===draft.tag)return;
      failedNotes.set(id,{...draft,at:Date.now()});
    }
    try{if(failedNotes.size)sessionStorage.setItem(FAILED_NOTES_KEY,JSON.stringify([...failedNotes]));else sessionStorage.removeItem(FAILED_NOTES_KEY)}catch{}
  }
  const clearFailedErrorNote=id=>rememberFailedNote(id);
  const PAPER_KEY='hazzard-mcq-papers-v1';
  function isAnnulledOfficial(q){
    if(!q||q.kind!=='past')return false;
    const accepted=Array.isArray(q.accepted)?q.accepted:[];
    const optionCount=Array.isArray(q.o)&&q.o.length?q.o.length:4;
    return accepted.length>=optionCount&&Array.from({length:optionCount},(_,i)=>i).every(i=>accepted.includes(i));
  }
  // The generic mock excludes basic-track material. A reader can explicitly build a
  // basic-track test from those official questions; annulled questions remain unscored.
  function testEligible(q,track){
    const chosenBasic=(track==='Basic'||track==='both')&&q?.kind==='past'&&q.t.endsWith('-Basic');
    return !!q&&(q.mockEligible!==false||chosenBasic);
  }
  const defaultSettings=()=>({length:20,topic:'all',sources:['past','practice','law'],year:[],level:[]});
  const validTestLength=n=>Number.isInteger(n)&&n>=1&&n<=100;
  const validGroupIds=(value,pattern)=>value===undefined||Array.isArray(value)&&value.length<=128&&value.every(id=>typeof id==='string'&&pattern.test(id));
  function validPaper(value){
    const p=value?.paper,s=value?.settings;
    if(!record(value)||value.version!==1||!Number.isFinite(value.at)||!record(s)||!validTestLength(s.length)||!validGroupIds(s.chapters,/^(?:[1-9]\d{0,2}|law|articles)$/)||!validGroupIds(s.topics,/^\d{1,3}$/)||(s.groupBy!==undefined&&!['chapter','topic'].includes(s.groupBy))||!Array.isArray(s.sources)||new Set(s.sources).size!==s.sources.length||!s.sources.every(x=>['past','practice','law'].includes(normalizeSource(x)))||!validYears(s.year)||!validLevels(s.level)||(s.topic!=null&&!/^(all|\d{1,3})$/.test(s.topic)))return false;
    return p===null||record(p)&&validTestLength(p.size)&&Array.isArray(p.ids)&&p.ids.length>0&&p.ids.length<=100&&new Set(p.ids).size===p.ids.length&&p.ids.every(id=>/^mcq-[a-f0-9]{24}$/.test(id))&&validStore({version:1,answers:p.answers})&&Object.entries(p.answers).every(([id,a])=>p.ids.includes(id)&&(a.unsure===undefined||typeof a.unsure==='boolean'))&&typeof p.finished==='boolean'&&typeof p.retry==='boolean'&&Number.isInteger(p.position)&&p.position>=0&&p.position<p.ids.length&&Number.isFinite(p.at);
  }
  function readPaper(){const value=HazzardStorage.readProtected(PAPER_KEY,()=>null);if(value===null)return null;if(!validPaper(value))throw Error(HazzardHealth.trouble.testHistory);return {...value,settings:{...value.settings,topic:value.settings.topic||'all',year:choicesOf(value.settings.year),level:[...new Set(choicesOf(value.settings.level).filter(v=>v!=='unspecified').map(v=>v==='Basic'?'Subspec':v))],sources:[...new Set(value.settings.sources.map(normalizeSource))]}};}
  // The unfinished timed test whose clock stands still, with its seconds left. One left running without its pause
  // reaching storage (the system closed the app first) stopped at its last saved moment, so the time away is not counted.
  function stoppedTest(paper=readPaper()?.paper){
    const t=HazzardPlan.timer();
    if(!paper||paper.finished||!t||t.done||t.paperId!==HazzardPlan.paperId(paper.ids))return null;
    const at=t.pausedAt||Math.min(Math.max(Number(paper.at)||0,Number(t.at)||0)||Date.now(),Date.now()),left=t.limit-(at-t.start)/1000;
    return left>0?{at,left}:null;
  }
  const testAnswerCount=paper=>Object.values(paper.answers).filter(a=>a.selected!=null).length;
  // Pause adjusts the timer's start, never the sitting's startedAt.
  // A retry can contain exactly the same questions as the original test.
  function samePaper(a,b){
    return !!(a&&b&&a.startedAt===b.startedAt&&a.ids.length===b.ids.length&&a.ids.every((id,i)=>id===b.ids[i]));
  }
  function mergePaperAnswers(a={},b={}){
    const out={...a};
    for(const [id,ans] of Object.entries(b)){
      if(!out[id]||(ans?.at??0)>=(out[id]?.at??0))out[id]=ans;
    }
    return out;
  }
  function mergePaper(current,incoming){
    if(!current)return incoming;if(!incoming)return current;
    const newer=current.at>=incoming.at?current:incoming,older=newer===current?incoming:current;
    if(samePaper(newer.paper,older.paper)){
      const paper=older.paper.finished&&!newer.paper.finished?older.paper:newer.paper;
      return {...newer,paper:{...paper,answers:mergePaperAnswers(older.paper.answers,newer.paper.answers)}};
    }
    if(older.paper&&!older.paper.finished&&testAnswerCount(older.paper)&&(!newer.paper||newer.paper.finished)){
      return {...newer,paper:older.paper};
    }
    return newer;
  }
  // A changed stem or choice is a fresh practice question. Keep the
  // legacy display rules for records outside the practice wording index.
  function answered(q,answer){
    const a=HazzardChanged.priorAnswer(q,answer);
    return a?.checked===true||a?.olderVersion===true&&q.wording==null&&!HazzardChanged.practice.has(q.id);
  }
  function grade(q,selected,at,previous){
    const value={selected,checked:true,at};
    if(q.wording!=null)value.wording=q.wording;
    if(previous&&!HazzardChanged.rewritten(q,previous)){
      const first=previous.legacyFirst||firstBeforeLog(q,previous);
      if(first)value.legacyFirst=first;
    }
    return value;
  }
  // The first grade from before the attempt log stays when the question is answered again.
  function firstBeforeLog(q,previous){
    const prior=HazzardChanged.priorAnswer(q,previous);
    if(!prior?.checked)return null;
    const id=currentId(q.id),entries=rawValue(LOG_KEY,validLog,emptyLog).items[id]||[];
    if(entries.some(e=>e[4]==='answer'))return null;
    const credit=legacyCredit(q,prior,HazzardReview.read().items[id],entries);
    return credit==='u'?null:credit;
  }
  function legacyCredit(q,a,r,entries,changed){
    if(a.legacyFirst)return a.legacyFirst;
    if(!(a.right??q.accepted.includes(a.selected)))return 'w';
    if(!r?.unsure&&!r?.active&&!(r?.step>0)||changed&&!(r?.at>=changed))return 'c';
    const events=entries.filter(e=>!e[5]&&(!changed||(e[0]+1)*60000>changed));
    return !r?.unsure&&Number.isFinite(a.at)&&r?.at>a.at+60000&&events.length&&
      events.every(e=>e[2]===0&&e[0]*60000>=a.at)?'c':'u';
  }
  // For counts and scores only. Never put the selected option of an earlier wording on today's question.
  function standing(q,raw,entries){
    const a=HazzardChanged.priorAnswer(q,raw);
    if(!a?.olderVersion||!answered(q,raw))return a;
    const log=entries??rawValue(LOG_KEY,validLog,emptyLog).items[currentId(q.id)]??[];
    const minute=Math.floor(a.at/60000);
    const grade=log.findLast(e=>e[4]==='answer'&&!e[5]&&e[0]<=minute);
    return {...a,checked:true,right:grade?grade[1]==='c':q.accepted.includes(a.selected)};
  }
  function shuffle(items){const result=[...items];for(let i=result.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[result[i],result[j]]=[result[j],result[i]]}return result;}
  // Generated by tools/generate_question_data.py from active wording and keyed choices.
  const decisionGroups = [["mcq-01cdc59c55369cf2a42ea5c5","mcq-c5345b7ff1fe72dfb2afcbb8"],["mcq-0cd20cd280f46d0acf25449c","mcq-85190c8c8b3e355b84d145cd"],["mcq-17e66840ae11bd49e4b668cf","mcq-c6d5d418c0657e5ffa7923f3"],["mcq-2ad22a27c087d17795d28caf","mcq-9bd3df166e4e27cc82562be5"],["mcq-418181d0d42e11ba5022305b","mcq-9473f585c05227b480d76ac8"],["mcq-4f69e7c2f0d4c3517a8f1e6b","mcq-9356163afe4cd0cf36ad01a6"],["mcq-64017e896e68192670a11fe2","mcq-914ae4da60a23fa3609f9656"],["mcq-78efef2ee60d19f031350bbc","mcq-eb45fa8e6fd33a1b05b2b1d4"],["mcq-80f153dd89506d38a83cdd6b","mcq-d06be14df3b5c357b755243d"],["pq-0df239d7527f725b","pq-9a00936f0834d888"],["pq-0e363d9d637d0d73","pq-e7165cfa883b45eb"],["pq-1267b72f276238ec","pq-2ae3fd9bd316f3fb"],["pq-153ac2636bad6aba","pq-708e87b9b0c765fe"],["pq-27435f4df8cb1043","pq-672a915daa5a2ea3"],["pq-2c0e160b8dde839f","pq-526d6d6fd6757e86"],["pq-2dfbe6059af9a5b0","pq-ad6d09457c77a4b3"],["pq-360aa2c895cb3cd1","pq-c8538fe8ddc54c4b"],["pq-3734e8bd7f2a7db9","pq-bd5bffbc02d97369"],["pq-3c5afa0495200e5d","pq-3cc1f70df7e3a883"],["pq-487325ca3f939343","pq-7a57ddb7095bc9b7"],["pq-4f29ca5039ae596e","pq-f1a85e6715d71bd6"],["pq-53aae14e2760e421","pq-c7d4ecb8d921e4c0"],["pq-696d4aa2c30af918","pq-92e9f1a923bdf895"],["pq-7b5c1dd727e2beae","pq-96f9027fe7a2703e"],["pq-7c620c960666a05f","pq-a2fd2efdd72d7758"],["pq-825dda238132da7c","pq-f70fe4bc68eb0651"],["pq-8570f38a18e4acae","pq-e711c2f7256ef27c"],["pq-8a1d68eb5ce20521","pq-e3189545cd978d14"],["pq-9c7607f735300629","pq-a0edb1b9425eeaf6"],["pq-a908caa4a028f7f9","pq-e7faf799748c3d73"],["pq-ad6b813f630a3af5","pq-f6b9af67b02c2d05"],["pq-c95cc995ea9eab78","pq-da494381a270b2b1"],["pq-c96146c352fb83e6","pq-d24b758091f534cb"]];
  const decisionFor = new Map(decisionGroups.flatMap((ids, group) => ids.map(id => [id, group])));
  function usedDecisions(day=HazzardReview.day(),reserved=[]){
    const chosen=new Map();
    for(const id of [...dayAttempts(day).today.keys(),...reserved]){
      const group=decisionFor.get(id);
      if(group!==undefined&&!chosen.has(group))chosen.set(group,id);
    }
    return chosen;
  }
  function onePerDecision(list, preferredId, reserved=[]) {
    if(!list.some(q=>decisionFor.has(q.id)))return list;
    const chosen=usedDecisions(HazzardReview.day(),reserved);
    if (decisionFor.has(preferredId) && list.some(q => q.id === preferredId))
      chosen.set(decisionFor.get(preferredId), preferredId);
    return list.filter(q => {
      const group = decisionFor.get(q.id);
      if (group === undefined) return true;
      if (!chosen.has(group)) chosen.set(group, q.id);
      return chosen.get(group) === q.id;
    });
  }
  function separateReviews(ids){
    return onePerDecision(ids.map(id=>({id}))).map(q=>q.id);
  }
  function seededRandom(seed){
    let state=seed>>>0;
    return ()=>{state=(state+0x6D2B79F5)>>>0;let n=state;n=Math.imul(n^(n>>>15),n|1);n^=n+Math.imul(n^(n>>>7),n|61);return ((n^(n>>>14))>>>0)/4294967296;};
  }
  function todaySeed(day,run){
    let seed=2166136261;
    for(const c of day+':'+(run||'daily'))seed=Math.imul(seed^c.charCodeAt(0),16777619);
    return seed;
  }
  function drawTodayReviews(questions,day,run,previous=[]){
    const random=seededRandom(todaySeed(day,run)),pool=[...questions];
    for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
    const groups=new Map();
    for(const q of pool){
      const group=groups.get(q.topic)||[];
      group.push(q);groups.set(q.topic,group);
    }
    const ids=[];
    let lastTopic;
    while(groups.size){
      const ranked=[...groups].sort((a,b)=>b[1].length-a[1].length);
      const [topic,group]=ranked.find(([topic])=>topic!==lastTopic)||ranked[0];
      ids.push(currentId(group.pop().id));
      if(!group.length)groups.delete(topic);
      lastTopic=topic;
    }
    return ids.length>1&&ids.every((id,i)=>id===previous[i])?ids.reverse():ids;
  }
  function shuffledBank(list,seed,law,mixed=false){
    const random=seededRandom(seed);
    const tier=q=>mixed?0:Number(generated(q))*2+(law&&q.kind!=='past'?1:0),result=[];
    for(const group of [0,1,2,3]){
      const pool=list.filter(q=>tier(q)===group);
      for(let i=pool.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[pool[i],pool[j]]=[pool[j],pool[i]];}
      // Prefer a different topic and sitting where this tier permits it.
      const mixedTopics=new Set(pool.map(q=>q.topic)).size>1,mixedSittings=new Set(pool.map(q=>q.t)).size>1;
      for(let i=1;i<pool.length;i++){
        const previous=pool[i-1],differentTopic=q=>!mixedTopics||q.topic!==previous.topic,differentSitting=q=>!mixedSittings||q.t!==previous.t;
        if(differentTopic(pool[i])&&differentSitting(pool[i]))continue;
        let next=-1,fallback=-1;
        for(let j=i+1;j<pool.length;j++)if(differentTopic(pool[j])){if(fallback<0)fallback=j;if(differentSitting(pool[j])){next=j;break;}}
        if(next<0)next=fallback;
        if(next>=0)[pool[i],pool[next]]=[pool[next],pool[i]];
      }
      result.push(...pool);
    }
    return result;
  }
  // Both draws use the same compact catalogue and the same source shares.
  const lawOrArticle=q=>!!(q.law||q.israeliSystem||q.suppliedArticle||['Law','Procedure','Yearbook','Article'].includes(q.sourceType)||
    q.chapter==='law'||q.chapter==='articles');
  const dailyEligible=inSyllabusMix;
  function pastShare(unseen){
    const days=window.HazzardPlan?.daysLeft();
    return days>0?Math.max(1,Math.min(5,Math.ceil(unseen/days))):5;
  }
  function todayOrder(reviews,fresh,previous=null,leads=[]){
    const rows=interleave(reviews,fresh);
    if(!previous)return rows;
    if(!previous.length){
      const first=fresh.find(readingOrder().preferred);
      if(first)rows.unshift(...rows.splice(rows.indexOf(first),1));
      const head=rows.filter(q=>leads.includes(q)).slice(0,LEADS);
      return [...head,...rows.filter(q=>!head.includes(q))];
    }
    // Replace only vacated slots. Never move an already displayed question.
    const byId=new Map(rows.map(q=>[q.id,q])),prior=new Set(previous);
    const extra=rows.filter(q=>!prior.has(q.id));
    return [...prior].map(id=>byId.get(id)||extra.shift()).filter(Boolean).concat(extra);
  }
  function interleave(reviews,fresh){
    // Spread the new slots across short visits even when thirty reviews are due.
    // Keep each queue in its own order, so the existing cursor still identifies a slot.
    if(!fresh.length||!reviews.length)return [...reviews,...fresh];
    const rows=[],total=reviews.length+fresh.length;
    let i=0,j=0;
    for(let k=1;k<=total;k++)rows.push(j<Math.floor(k*fresh.length/total)?fresh[j++]:reviews[i++]);
    return rows;
  }
  function drawTodayNew(candidates,count,day,run,{weakIds,weakRank,shares={},lawShare=0},weakSlots=Math.round(count/2),prior=[]){
    const pastCount=candidates.filter(q=>q.kind==='past').length;
    candidates=onePerDecision(candidates,null,prior.map(q=>q.id));
    const seed=todaySeed(day,run);
    const random=seededRandom(seed),selected=[],picked=new Map();
    const known=Object.values(shares).filter(n=>n>0),floor=known.length?Math.min(...known)/2:1;
    const share=chapter=>shares[chapter]>0?shares[chapter]:/^ima-(?!harrison-)/.test(chapter)&&shares.articles>0?shares.articles:floor;
    // Among equally eligible members of the selected chapter or weak rank,
    // prefer available translations. Source shares and chapter weights stay fixed.
    const choose=group=>{
      const bilingual=group.filter(q=>q.heStem||q.he);
      const eligible=bilingual.length?bilingual:group;
      const q=eligible[Math.floor(random()*eligible.length)];
      group.splice(group.indexOf(q),1);
      return q;
    };
    const take=(pool,n)=>{
      const groups=new Map();
      for(const q of pool){
        const key=String(studyChapter(q)??''),group=groups.get(key)||[];
        group.push(q);groups.set(key,group);
      }
      while(n>0&&groups.size){
        const weights=[...groups.keys()].map(chapter=>({chapter,weight:share(chapter)/(1+2*(picked.get(chapter)||0))}));
        let ticket=random()*weights.reduce((sum,row)=>sum+row.weight,0);
        const {chapter}=weights.find(row=>(ticket-=row.weight)<0)||weights.at(-1);
        const group=groups.get(chapter);
        selected.push(choose(group));
        picked.set(chapter,(picked.get(chapter)||0)+1);
        if(!group.length)groups.delete(chapter);
        n--;
      }
    };
    const draw=(pool,n)=>{
      const weak=pool.filter(q=>weakIds.has(currentId(q.id)));
      // The weak half: one question from each weak topic in turn, weakest topic first, a seeded pick inside each.
      const byRank=new Map();
      for(const q of weak){const rank=weakRank?.get(currentId(q.id))??0,group=byRank.get(rank)||[];group.push(q);byRank.set(rank,group);}
      const ranks=[...byRank.keys()].sort((a,b)=>a-b),start=selected.length;
      for(let left=Math.min(weakSlots,n);left>0&&ranks.some(rank=>byRank.get(rank).length);){
        for(const rank of ranks){
          const group=byRank.get(rank);if(left<=0||!group.length)continue;
          const q=choose(group);
          const key=String(studyChapter(q)??'');
          selected.push(q);picked.set(key,(picked.get(key)||0)+1);left--;
        }
      }
      weakSlots=Math.max(0,weakSlots-(selected.length-start));
      take(pool.filter(q=>!weakIds.has(currentId(q.id))),n-(selected.length-start));
      const chosen=new Set(selected);
      take(weak.filter(q=>!chosen.has(q)),n-(selected.length-start));
    };
    const basic=q=>q.kind==='past'&&/-Basic$/.test(q.t||'');
    const past=candidates.filter(q=>q.kind==='past'),practice=candidates.filter(q=>q.kind==='practice');
    const priorPast=prior.filter(q=>q.kind==='past').length,total=count+prior.length;
    const target=Math.round(pastShare(pastCount+priorPast)*total/10);
    const papers=Math.min(count,past.length,Math.max(0,target-priorPast,count-practice.length));
    draw(past.filter(q=>!basic(q)),papers);
    if(selected.length<papers)draw(past.filter(basic),papers-selected.length);
    const places=count-selected.length,already=prior.filter(q=>q.kind==='practice');
    // Keep the fractional part in the average over time after the weak-group floor expires.
    const groupTarget=(places+already.length)*lawShare;
    const needed=Math.max(0,Math.floor(groupTarget+random())-already.filter(lawOrArticle).length);
    const {preferred,fromReading}=readingOrder();
    const priority=practice.filter(preferred),others=practice.filter(q=>!preferred(q));
    const budget=Math.ceil((places+already.length)/2)-already.filter(preferred).length;
    const recent=fromReading(priority,already,Math.min(places,Math.max(budget,places-others.length)),choose);
    const left=places-recent.length;
    // Keep the ordinary weak-topic and weighted draw separate. Recent
    // law and article questions have already filled part of its reserve.
    if(recent.length)weakSlots=Math.min(weakSlots,Math.ceil(left/2));
    const lawLeft=Math.max(0,needed-recent.filter(lawOrArticle).length);
    const group=others.filter(lawOrArticle),rest=others.filter(q=>!lawOrArticle(q));
    draw(group,Math.min(group.length,Math.max(left-rest.length,Math.min(left,lawLeft))));
    draw(rest,count-recent.length-selected.length);
    return recent.concat(shuffledBank(selected,seed,false,true)).map(q=>currentId(q.id));
  }
  function todayQuestions(items,batch,session=history.state?.todaySession){
    items=items.filter(dailyEligible);
    const byId=new Map(items.map(q=>[currentId(q.id),q]));
    const answers=currentAnswers(rawValue(KEY,validStore,()=>({version:1,answers:{}})).answers);
    const available=servable();
    const returned=batch.returned||{},replaced=new Set(Object.entries(returned).filter(([id,source])=>id!==source).map(([,source])=>source));
    const fullDue=HazzardReview.catalogDue(items).filter(id=>!replaced.has(id)),alreadyDue=new Set([...fullDue,...Object.keys(returned)]);
    const plan=HazzardReview.read().items;
    const deferred=id=>plan[id]?.spread&&plan[id].due>batch.day;
    const ownedNew=new Set(),ownedDue=new Set();
    const oldSession=session?.day===batch.day?session:null;
    const run=oldSession?.run;
    const newAttempt='today:new:'+(run?run+':':'');
    const reviewAttempt='today:review:'+(run?run+':':'');
    const oldNew=new Set((oldSession?.newIds||[]).map(currentId));
    const earlier=new Set((oldSession?.earlierNewIds||[]).map(currentId));
    const currentReview=id=>{
      const q=byId.get(currentId(id));
      return q&&!HazzardChanged.rewritten(q,answers[currentId(id)]);
    };
    const fixedReviews=!batch.extra&&Array.isArray(oldSession?.reviewIds)?[...new Set([...oldSession.reviewIds,...Object.keys(returned)])].filter(id=>currentReview(id)&&!deferred(id)&&!replaced.has(id)):null;
    const scheduled=new Set((fixedReviews??batch.ids).map(currentId));
    // The device set fixes the slots. A matching grade from any screen fills its slot once.
    // After Start today again, earlier grades from today must not prefill the new run.
    const {attempted,undone,today,counts}=dayAttempts(batch.day);
    const order=readingOrder();
    const shown=new Set([...(oldSession?.shownIds||[]),oldSession?.activeId,oldSession?.quick4?.activeId]);
    const held=id=>!batch.extra&&!shown.has(id)&&!today.has(id)&&order.waits(byId.get(id));
    for(const [id,entries] of today){
      if((!run&&scheduled.has(id))||entries.some(e=>e[3].startsWith(reviewAttempt)))ownedDue.add(id);
      else if(oldNew.has(id)||entries.some(e=>e[3].startsWith(newAttempt)))ownedNew.add(id);
    }
    // Another window can receive the grade before the log entry. Keep the assigned slot
    // throughout the save instead of replacing it with a new draw between storage events.
    for(const id of oldNew){
      const q=byId.get(id),a=answers[id];
      if(q&&answered(q,a)&&HazzardReview.day(a.at)===batch.day)ownedNew.add(id);
    }
    if(run)for(const id of scheduled)if(byId.has(id)&&answered(byId.get(id),oldSession.answers?.[id]))ownedDue.add(id);
    const dueCount=batch.extra?batch.ids.length:oldSession?.dueLimit??HazzardReview.dailySize(items);
    // Reviews cleared in the Overdue set count as Today's, up to the day's review slots.
    // A restored notebook has the scheduled batch but no device cursor. Never let
    // an additional review displace a graded slot merely because its log key is older.
    const assigned=[...scheduled].filter(id=>ownedDue.has(id)&&byId.has(id));
    const completedDue=new Set(assigned);
    if(!batch.extra&&!fixedReviews)for(const id of ownedDue){
      if(completedDue.size>=dueCount)break;
      if(available(byId.get(id)))completedDue.add(id);
    }
    const dueOrder=[...new Set((fixedReviews??[...batch.ids,...completedDue,...(batch.extra?[]:fullDue)]).map(currentId))].filter(id=>available(byId.get(id)));
    const assignedDue=fixedReviews?dueOrder.filter(id=>!ownedDue.has(id)):
      dueOrder.filter(id=>alreadyDue.has(id)&&!ownedDue.has(id)).slice(0,Math.max(0,dueCount-completedDue.size));
    const pendingDue=assignedDue.filter(id=>!held(id));
    const waitingDue=assignedDue.filter(held);
    if(waitingDue.length){
      const busy=new Set([...completedDue,...pendingDue,...oldNew]);
      const spare=fullDue.filter(id=>!held(id)&&!ownedDue.has(id)&&!busy.has(id)&&available(byId.get(id)));
      const replacements=onePerDecision(spare.map(id=>byId.get(id)),null,[...busy])
        .slice(0,waitingDue.length).map(q=>q.id);
      pendingDue.push(...replacements);
      for(const id of replacements)if(!dueOrder.includes(id))dueOrder.push(id);
    }
    const include=new Set([...completedDue,...pendingDue]);
    const dueIds=dueOrder.filter(id=>include.has(id));
    const {elsewhere,pending}=attemptedElsewhere();
    const reserved=new Set((batch.extra?[]:readCursors().next?.ids||[]).map(currentId));
    // Both new-question draws admit a rewritten practice item once.
    // A pending timed choice and the current sitting's assignments still win.
    const dailyGroups=usedDecisions(batch.day,[...dueIds,...oldNew,...reserved]);
    let candidates=items.filter(q=>{
      const id=currentId(q.id);
      const other=dailyGroups.get(decisionFor.get(id));
      if(other&&other!==id&&!oldNew.has(id)&&!batch.next)return false;
      if(!available(q)||reserved.has(id)&&!oldNew.has(id))return false;
      if(HazzardChanged.rewritten(q,answers[id]))return !pending.has(id)&&!include.has(id)&&!earlier.has(id);
      return !alreadyDue.has(id)&&!include.has(id)&&!earlier.has(id)&&!attempted.has(id)&&
        (oldNew.has(id)||!undone.has(id)&&!elsewhere.has(id))&&!answered(q,answers[id])&&answers[id]?.selected==null;
    });
    // Another practice attempt can replace the bank answer. Keep this run's own
    // choices for both its question screens and its score on every Today card.
    function answerFor(id){
      const q=byId.get(id);
      if(q&&answered(q,batch.answers[id]))return batch.answers[id];
      if(q&&answered(q,oldSession?.answers?.[id]))return oldSession.answers[id];
      const answer=answers[id],events=today.get(id);
      // A backup can retain the outcome of Today's new question but only the
      // latest choice. Never present a later retry as the original choice.
      if(answer?.checked&&ownedNew.has(id)&&events?.length>1){
        const original=events.find(e=>e[3].startsWith(newAttempt));
        if(original&&(original!==events.at(-1)||(original[1]==='c')!==byId.get(id)?.accepted.includes(answer.selected)))return {checked:true,selected:null,right:original[1]==='c',at:original[0]*60000};
      }
      return answer;
    }
    // Fill a vacated review with a fresh question when the rest of the
    // review queue is empty. Hold the resulting size across later visits.
    const missing=assignedDue.length-pendingDue.length;
    const newCount=run?oldSession.size-dueIds.length:Math.max(NEW_A_DAY,oldNew.size)+missing;
    const quota=batch.extra?0:Math.max(0,newCount-ownedNew.size);
    if(!batch.extra){
      const ready=candidates.filter(q=>!held(q.id));
      // Only fall back when nothing else can be served, never to pad a
      // short day with an exam question the reader has just studied.
      if(ready.length||pendingDue.length||!quota)candidates=ready;
      else if(!candidates.length&&waitingDue.length)dueIds.push(...waitingDue);
    }
    return {byId,answerFor,available,candidates,quota,ownedNew:batch.extra?new Set():ownedNew,ownedDue:completedDue,dueIds,counts};
  }
  // Attempts kept outside the answer record and its log: a graded review record (an undone first answer leaves an
  // ungraded one), and the choices of a timed test or a past-paper sitting not yet submitted.
  function attemptedElsewhere(){
    const elsewhere=new Set(),pending=new Set();
    try{for(const [id,r] of Object.entries(rawValue(HazzardReview.KEY,HazzardReview.valid,()=>({items:{}})).items||{}))if(r?.active||r?.gradedAt>0)elsewhere.add(currentId(id));}catch{}
    try{
      const paper=JSON.parse(localStorage.getItem(PAPER_KEY))?.paper;
      for(const [id,a] of Object.entries(paper?.answers||{}))if(a?.checked||a?.selected!=null){
        elsewhere.add(currentId(id));
        if(!paper.finished)pending.add(currentId(id));
      }
    }catch{}
    try{for(const [id,a] of Object.entries(JSON.parse(localStorage.getItem('hazzard-exam-simulation-v1'))?.session?.answers||{}))if(a!=null)elsewhere.add(currentId(id));}catch{}
    return {elsewhere,pending};
  }
  // Next keeps its open sitting and skips assignments still in use.
  const NEXT_SIZE=30;
  // New questions in Today. Fifteen reaches the whole bank before the exam even when a third of the days are missed.
  const NEW_A_DAY=15;
  // Pace counts the same eligible ungraded wordings, including slots in an open set.
  function unseenPool(items){
    return todayQuestions(items,{day:HazzardReview.day(),ids:[],answers:{},extra:true,next:true},null).candidates;
  }
  function nextPool(items){
    const day=HazzardReview.day(),session=todaySession(null,day);
    const daily=todayQuestions(items,{day,ids:[],position:0,answers:{},extra:true,next:true},session);
    const skip=new Set([...(readCursors().next?.ids||[]),...(session?.drawnIds||session?.newIds||[]),...(session?.reviewIds||session?.dueIds||[])].map(currentId));
    return onePerDecision(daily.candidates.filter(q=>!skip.has(currentId(q.id))),null,skip);
  }
  function drawNext(items,topicData,quick){
    let pool=nextPool(items);
    const day=HazzardReview.day();
    if(quick){
      const {waits}=readingOrder(),ready=pool.filter(q=>!waits(q));
      if(ready.length)pool=ready;
    }
    const ids=drawTodayNew(pool,Math.min(NEXT_SIZE,pool.length),day,crypto.randomUUID(),HazzardStats.todayDrawTopics(topicData));
    if(ids.length&&!writeCursor('next',{day,ids}))throw Error(HazzardHealth.trouble.setSave);
    return {day,ids,position:0,answers:{},extra:true,next:true,at:Date.now()};
  }
  // Use the same eligibility rule for counts, draws, search, menus and reviews.
  // A previously marked item can still be inspected through its own link.
  function servable({flags=badItems(),inspect=null}={}){
    return q=>!!q&&!q.retired&&!retired(q.id)&&(q.id===inspect||!flags[currentId(q.id)]?.bad);
  }
  function unanswered(rows,answers,questionOf=row=>row){
    const grades=answers??readStore().answers;
    const cancelled=[];
    const fresh=rows.filter(row=>{
      const item=questionOf(row),q=typeof item==='string'?{id:item}:item;
      const id=currentId(q.id);
      const a=grades instanceof Map?grades.get(id):grades[id];
      if(answered(q,a))return false;
      if(isAnnulledOfficial(q)){cancelled.push(row);return false;}
      return true;
    });
    return fresh.concat(cancelled);
  }
  const noMatches='No questions match these filters.';
  // Standalone yes/no filter for question menus without a directory. A paper or test has its own Unanswered slots,
  // so there the filter over the reader's whole history says so.
  const NEVER_ANSWERED='Never answered before';
  function unansweredToggle(state,onChange,label='Not answered'){
    const button=document.createElement('button');
    button.type='button';button.dataset.filterUnanswered='';
    button.textContent=label;
    const paint=()=>button.setAttribute('aria-pressed',String(!!state.unansweredOnly));
    button.onclick=()=>{
      state.unansweredOnly=!state.unansweredOnly;
      paint();onChange();
    };
    paint();
    return button;
  }
  // Link menus and jump lists keep the original row and its destination.
  // Filtering them never changes the question order or the score in a sitting.
  const menuRefresh=new WeakMap();
  function refreshQuestionMenus(){
    for(const bar of document.querySelectorAll('.question-menu-filters')){
      if(bar.querySelector('[data-filter-unanswered][aria-pressed=true]'))menuRefresh.get(bar)?.();
    }
  }
  document.addEventListener('reader-route-ready',refreshQuestionMenus);
  addEventListener('hazzard-answers-saved',refreshQuestionMenus);
  addEventListener('storage',event=>{if(!event.key||event.key===KEY)refreshQuestionMenus();});
  function questionMenu(rows,questionOf,paint,state={},label){
    const bar=document.createElement('span'),count=document.createElement('span');
    bar.className='question-menu-filters';
    bar.dataset.readerMetadata='question-filter';
    count.className='meta';count.setAttribute('role','status');
    function update(){
      const shown=pick('menu',{rows,questionOf,unansweredOnly:state.unansweredOnly});
      count.textContent=!state.unansweredOnly?'':shown.length?shown.length+(shown.length===1?' question':' questions'):noMatches;
      paint(shown);
    }
    bar.append(unansweredToggle(state,update,label),count);
    menuRefresh.set(bar,update);
    update();
    return bar;
  }
  // A set's questions not answered right: stateOf gives this sitting's answer; with the attempt log, a question's first try
  // decides (a later right answer does not hide a first-try miss).
  // The existing first-answer flag restarts only when a newly graded
  // wording replaces a prior one. Earlier attempts stay in the log.
  function firstAttempt(entries,q,a){
    const first=e=>e[4]==='answer'&&e[2]===1&&!e[5];
    return q?.kind==='practice'&&a?.wording!=null?entries?.findLast(first):entries?.find(first);
  }
  // One pass over the selected questions for both coverage and sitting scores.
  // The caller supplies this sitting's grade, or the first-try rule for coverage.
  // Unanswered slots affect a test score but are never first-try misses.
  function measure(list,stateOf,{log,accepted=q=>q.accepted||[q.c],firstRight}={}){
    let done=0,right=0;
    const misses=[],pending=[];
    for(const q of list){
      const answer=stateOf(q);
      if(!answered(q,answer)){pending.push(q);continue;}
      done++;
      const first=firstAttempt(log?.[q.id],q,answer);
      const correct=firstRight?firstRight(q):first?first[1]==='c':
        (standing(q,answer)?.right??accepted(q).includes(answer.selected));
      if(correct)right++;
      else if(correct!==null)misses.push(q);
    }
    return {total:list.length,done,right,misses,pending};
  }
  // Compare the precise answer time with the minute-resolution log. The
  // checked answer breaks ties, including a retry in the same minute.
  function latestGrades(grades){
    const log=historyItems();
    return q=>{
      const id=currentId(q.id),raw=grades instanceof Map?grades.get(id):grades[id];
      if(HazzardChanged.rewritten(q,raw))return null;
      const entries=log[id]||[],a=standing(q,raw,entries);
      const last=entries.findLast(e=>e[4]==='answer'&&!e[5]&&e[1]!=='u');
      if(last&&(!a?.checked||last[0]>Math.floor(a.at/60000)))return last[1];
      if(!a?.checked)return null;
      return (a.right??q.accepted?.includes(a.selected))?'c':'w';
    };
  }
  // A save or a stale list is not permission to repeat a correct answer.
  function readyForPractice({rows,answers,allowDue=true,redo=false,unansweredOnly=false,lastWrong=false}){
    if(redo)return rows;
    if(unansweredOnly)return unanswered(rows,answers);
    const grades=answers??readStore().answers,latest=latestGrades(grades);
    if(lastWrong){
      const items=HazzardReview.read().items;
      return rows.filter(q=>latest(q)==='w'&&!HazzardReview.resolved(items[currentId(q.id)],grades instanceof Map?grades.get(q.id):grades[q.id]));
    }
    const review=allowDue?HazzardReview.read().items:null,today=HazzardReview.day();
    return rows.filter(q=>{
      if(latest(q)!=='c')return true;
      const id=currentId(q.id),raw=grades instanceof Map?grades.get(id):grades[id];
      return allowDue&&HazzardReview.isDue(HazzardReview.withGradeTime(review[id],raw),today);
    });
  }
  // The one question-set picker: every set is a kind with its options, and every kind uses the same rules (servable,
  // answered, the seeded draw, shuffle). Returns ids, or a review batch for the review kinds.
  // Count the rows the draw can offer now, retaining the distinction between
  // an exhausted set and an unanswered variant held until the next day.
  function setAvailability({rows,answers,redo=false,retry=false,allowDue=false,weakDrill=false,lastWrong=false}){
    if(weakDrill)rows=rows.filter(inSyllabusMix);
    const eligible=redo?rows:retry?readyForPractice({rows,answers,allowDue,lastWrong}):unanswered(rows,answers);
    const available=onePerDecision(eligible);
    // A fully graded set can still have fewer questions to redo today.
    // A sibling in another chapter may even block the whole redraw.
    const redoCount=eligible.length?0:onePerDecision(rows).length;
    const held=eligible.length?eligible.length-available.length:redoCount?0:rows.length;
    return {available,held,redoCount};
  }
  const pickers={
    setAvailability,
    setRows:options=>setAvailability(options).available,
    ready:options=>onePerDecision(readyForPractice(options)),
    // Keep the menu order and row identities, even for grouped and linked questions.
    menu:({rows,unansweredOnly,answers,questionOf,lastWrong})=>lastWrong?readyForPractice({rows,answers,lastWrong}):
      unansweredOnly?unanswered(rows,answers,questionOf):rows,
    // A current wording without a grade is eligible for Today and Next.
    todayNew:({candidates,count,day,run,topics,weakSlots,prior})=>drawTodayNew(candidates.filter(dailyEligible),count,day,run,topics,weakSlots,prior),
    // Take a short sitting only from unfilled Today slots. Its existing
    // draw already accounts for weak topics, paper shares and twin questions.
    quickFour:({rows,review,done,next,prior=[]})=>{
      const {waits,preferred}=readingOrder();
      const remaining=rows.filter(q=>!done(q)),ready=remaining.filter(q=>!waits(q));
      const open=ready.length?ready:remaining;
      const due=next?[]:open.filter(review),fresh=next?open:open.filter(q=>!review(q));
      const reserved=q=>q.kind==='practice'&&lawOrArticle(q)&&(next||!review(q));
      const picks=[];
      let readLeft=2-prior.filter(preferred).length;
      function take(q){
        if(!q||picks.length+prior.length>=4||picks.includes(q))return;
        if(preferred(q)){
          if(readLeft<=0)return;
          readLeft--;
        }
        picks.push(q);
      }
      // Secure the subject slot and one due review before taking recent
      // practice. A reserved article can itself use one of the two turns.
      const first=prior.some(reserved)?null:fresh.find(q=>reserved(q)&&(readLeft>0||!preferred(q)));
      take(first);
      if(!next&&!prior.some(review))take(due.find(q=>readLeft>0||!preferred(q)));
      for(const q of fresh.filter(preferred))take(q);
      const rest=fresh.filter(q=>!preferred(q)&&!picks.includes(q));
      if(next)rest.forEach(take);
      else if(fresh.length){
        const past=rest.filter(q=>q.kind==='past'),practice=rest.filter(q=>q.kind==='practice');
        const places=Math.min(4-prior.length-Number(picks.some(review)),fresh.length);
        const papers=Math.min(past.length,Math.round(places*past.length/fresh.length));
        const written=Math.max(0,4-prior.length-picks.length-papers);
        practice.slice(0,written).forEach(take);
        past.forEach(take);
      }
      due.forEach(take);
      const rank=q=>q===first?0:preferred(q)&&(next||!review(q))?1:2;
      return picks.sort((a,b)=>rank(a)-rank(b)).map(q=>q.id);
    },
    // Today's reviews: the due questions, topics interleaved, in the day's seeded order.
    todayReviews:({questions,day,run,previous})=>drawTodayReviews(questions.filter(inSyllabusMix),day,run,previous),
    // Today's review batch for the day (the run's own list after Start today again).
    todayBatch:({items,session})=>dailyReviewBatch(items,session),
    // Next draws up to 30, including practice wordings that have yet to be answered.
    next:({items,topics,quick})=>drawNext(items,topics,quick),
    // Clear overdue uses the complete queue behind the Practice count.
    overdue:({items})=>HazzardReview.overdueBatch(items),
    // Normal starts draw unanswered questions. A retry draws open work only (misses, and with allowDue
    // a saved question due again). Only an explicit Redo may draw every question again.
    set:options=>{
      // Explicit lists and reading chips promise every listed question, including repeats.
      // Keep the printed order within each priority and preserve it on return.
      if(options.completeList){
        // Weak keeps its own order: the heaviest topic of the exam first.
        if(options.keepOrder)return {ids:options.rows.map(q=>q.id),open:options.rows.length,held:0,redoCount:0};
        const {rows,answers}=options,fresh=new Set(unanswered(rows,answers));
        const due=new Set(HazzardReview.catalogDue(rows));
        const rank=q=>fresh.has(q)?0:due.has(q.id)?1:2;
        const ids=rows.slice().sort((a,b)=>rank(a)-rank(b)).map(q=>q.id);
        return {ids,open:ids.length,held:0,redoCount:0};
      }
      const {size=0,redo=false}=options,{available:open,held,redoCount}=setAvailability(options);
      const ids=shuffle(open).map(q=>q.id);
      return {ids:size>0?ids.slice(0,size):ids,open:redo?null:open.length,held,redoCount:size>0?Math.min(size,redoCount):redoCount};
    },
    // Review mistakes and a test's Retry missed: the set's misses, in the set's order.
    mistakes:({list,stateOf,log,accepted})=>{
      const {misses,pending}=measure(list,stateOf,{log,accepted});
      const retry=new Set([...misses,...pending]);
      return onePerDecision(list.filter(q=>retry.has(q))).map(q=>q.id);
    },
    // Saved questions: saved (or a legacy Unsure flag) and servable; source order, or a seeded shuffle.
    saved:({items,order='source',seed})=>{
      const list=savedQuestions(items);
      return order==='shuffled'?shuffledBank(list,seed,false):list.sort((a,b)=>Number(generated(a))-Number(generated(b))||a.t.localeCompare(b.t)||a.topic-b.topic||a.sourceIndex-b.sourceIndex);
    },
    // The list behind a question opened from a link: the questions not answered by then, in the opening's seeded
    // order, one per decision group (of its group, the question opened). Built once per opening: the question screen
    // keeps the ids in its history entry, as it keeps a started set, and never draws them again.
    linked:({rows,answered,seed,law,preferred})=>onePerDecision(shuffledBank(rows.filter(q=>!answered.has(currentId(q.id))),seed,law),preferred).map(q=>q.id),
    // Create a test: size questions from the builder's pool, one per decision group, in a fresh order.
    testCount:({rows})=>onePerDecision(rows).length,
    test:({pool,size,redo=false,unansweredOnly=false})=>onePerDecision(shuffle(readyForPractice({rows:pool,redo,unansweredOnly}))).slice(0,size).map(q=>q.id)
  };
  function pick(kind,options){return pickers[kind](options);}
  // Count a committed attempt once by event ID. Repeating a question adds a review, never another first answer.
  // All practice today, Progress and the day's set read the same Israeli-day entries.
  let attemptsCache;
  const noAttempts=()=>({answered:0,new:0,firstRight:0,reviews:0});
  function dayAttempts(day,countsOnly=false){
    const log=rawValue(LOG_KEY,validLog,emptyLog);
    const store=rawValue(KEY,validStore,()=>({version:1,answers:{}})),practice=window.HazzardChanged?.practice;
    if(attemptsCache?.log===log&&attemptsCache.store===store&&attemptsCache.practice===practice&&
       (countsOnly||attemptsCache.day===day)&&attemptsCache.aliases===aliases)return attemptsCache;
    const answers=currentAnswers(store.answers);
    // Pace needs counts across several days. Only the open day needs the individual attempts.
    const today=new Map(),attempted=new Set(),undone=new Set(),byDay=new Map();
    for(const [id,entries] of Object.entries(historyItems(log))){
      const q=practice?.get(id),a=answers[id];
      if(q&&HazzardChanged.rewritten(q,a))continue;
      const first=firstAttempt(entries,q,a);
      const start=q&&first&&a?.wording!=null?entries.indexOf(first):0;
      for(let i=start;i<entries.length;i++){
        const e=entries[i];
        if(e[4]!=='answer')continue;
        if(e[5]){undone.add(id);continue;}
        attempted.add(id);
        const date=HazzardReview.day(e[0]*60000);
        if(!byDay.has(date))byDay.set(date,noAttempts());
        const counts=byDay.get(date);
        counts.answered++;
        if(e===first){counts.new++;if(e[1]==='c')counts.firstRight++;}
        else counts.reviews++;
        if(date!==day)continue;
        if(!today.has(id))today.set(id,[]);
        today.get(id).push(e);
      }
    }
    return attemptsCache={log,store,practice,day,aliases,today,attempted,undone,byDay,counts:byDay.get(day)||noAttempts()};
  }
  // Repeated past cases with different answer choices count as seen in
  // both papers. Each sitting still has its own question, key and grade.
  const repeatedPapers=[
    ["mcq-99459c812e2b52319571977f", "mcq-a048ac58a4684acecde15357"],
    ["mcq-46770db589a259ce0b35d4b0", "mcq-30ca809d5327e7a3f40fa96f"],
    ["mcq-658204486ccbe771d799fa34", "mcq-f121837cfb50e262575eef98"],
    ["mcq-72e3ae0b41e7da23ee8ad9df", "mcq-5687d58f50abb0a5affaee3d"],
    ["mcq-966284c984d29dce05cbf04e", "mcq-590fd27e073f24bf2d056d2b"],
    ["mcq-dac12cb3fa30972172b47803", "mcq-ba95508abaa2e8c6c5b63ba6"],
    ["mcq-98b49863a810b2eb913c19a8", "mcq-127a926990dd25ce35544cb7"],
    ["mcq-eb4176cd70d5d177aafe8cc6", "mcq-34b4e39adec6e653936a4380"],
    ["mcq-939ad01531aebac54aa5551e", "mcq-1c457e2c35edb938216dfc20"]
  ];
  function seenInPapers(all,history){
    const {attempted}=dayAttempts(HazzardReview.day());
    const seen=new Set(attempted),answers=readStore().answers;
    for(const q of all)if(answered(q,answers[q.id]))seen.add(q.id);
    for(const result of Object.values(history)){
      for(const [id,choice] of Object.entries(result.answers||{}))if(Number.isInteger(choice))seen.add(currentId(id));
    }
    for(const pair of [...decisionGroups,...repeatedPapers]){
      if(pair.some(id=>seen.has(id)))for(const id of pair)seen.add(id);
    }
    return seen;
  }
  const answeredToday=(day=HazzardReview.day())=>dayAttempts(day,true).byDay.get(day)||noAttempts();
  const studiedBefore=day=>[...dayAttempts(day,true).byDay.keys()].some(date=>date<day);
  function dailyScore(counts){
    // A damaged history should not prevent the completed set itself from opening.
    if(counts===undefined)try{counts=answeredToday();}catch{return '';}
    return counts?.new?counts.firstRight+' / '+counts.new+' right on new questions today':'';
  }
  function attemptsLabel({answered:n,new:fresh,reviews}){
    return 'All practice today · '+n+(n===1?' attempt':' attempts')+' · '+fresh+' new, '+reviews+(reviews===1?' review':' reviews');
  }
  // Publish only after the answer, attempt and schedule have all committed. A restarted set
  // keeps its own answers, including a matching grade from another screen after the restart.
  function gradesSaved(grades,detail){
    const session=todaySession(null);
    if(session){
      let changed=false;
      for(const [raw,a] of Object.entries(grades)){
        const id=currentId(raw);
        if(!a?.checked||session.answers?.[id]?.checked||
          !(session.newIds?.includes(id)||session.run&&session.reviewIds?.includes(id)))continue;
        (session.answers??={})[id]=a;changed=true;
      }
      if(changed)writeCursor('today',session);
    }
    // Optional diagnostics must never turn a committed submission into a save failure.
    if(typeof detail==='function'){window.HazzardDebug?.study?.batch(detail);detail=null;}
    dispatchEvent(new CustomEvent('hazzard-answers-saved',{detail}));
  }
  let todayCatalog,todayProgressStamp,todayProgressValue;
  function publishTodayProgress(items=todayCatalog){
    return HazzardStorage.withGradeLog(()=>publishDay(items));
  }
  function publishDay(items){
    if(!items)return null;
    const keys=[CURSORS_KEY,KEY,LOG_KEY,BAD_KEY,SETTINGS_KEY,HazzardReview.KEY,...readingKeys];
    const stamp=[HazzardReview.day(),window.HazzardPlan?.examDate(),...keys.map(HazzardStorage.storedValue)];
    if(items!==todayCatalog||!todayProgressStamp||stamp.some((value,i)=>value!==todayProgressStamp[i])){
      // Every surface uses the device's run and the current grades, independent of its history entry.
      const session=todaySession(null,stamp[0]),batch=dailyReviewBatch(items,session);
      const daily=todayQuestions(items,batch,session);
      const due=new Set(daily.dueIds);
      const ownedNew=[...daily.ownedNew].filter(id=>!due.has(id)&&daily.available(daily.byId.get(id)));
      const {answerFor}=daily;
      const assigned=[...ownedNew,...daily.dueIds.filter(id=>daily.ownedDue.has(id))].map(id=>daily.byId.get(id));
      const {done,right}=measure(assigned,q=>answerFor(q.id));
      const total=due.size+ownedNew.length+Math.min(daily.quota,onePerDecision(daily.candidates).length);
      todayProgressValue={day:stamp[0],done,right,total,left:total-done,...daily.counts,overdue:HazzardReview.overdueSet(items).length};
      todayCatalog=items;todayProgressStamp=stamp;
    }
    dispatchEvent(new CustomEvent('hazzard-today-progress',{detail:todayProgressValue}));
    return todayProgressValue;
  }
  // Spread the same overdue set the reader can open from this line.
  function overdueLine(n){
    return n>0?'<p class="meta today-overdue" data-today-overdue="'+n+'"><a href="?chapter=bank&amp;review=1&amp;today=1&amp;bonus=1&amp;overdue=1">Overdue reviews · '+n+'</a> <button type="button" data-overdue-spread>Spread them out</button></p>':'';
  }
  let overdueUndo=null;
  function overdueUndone(){overdueUndo=null;document.querySelectorAll('[data-overdue-cleared]').forEach(node=>node.remove());}
  document.addEventListener('click',event=>{
    const spread=event.target.closest('[data-overdue-spread]'),undo=event.target.closest('[data-overdue-undo]');
    if(!spread&&!undo)return;
    event.preventDefault();
    const line=(spread||undo).closest('p');
    let message;
    try{
      if(spread){
        if(!todayCatalog)return;
        overdueUndo=HazzardReview.spreadOverdue(todayCatalog);
        if(!overdueUndo)return;
        message='Reviews spread out through '+overdueUndo.until+'.';
      }else{
        const restored=HazzardReview.restore(overdueUndo);overdueUndo=null;
        message=restored?'Overdue reviews restored.':HazzardHealth.trouble.changedReviews;
      }
    }catch(error){overdueUndo=null;message=HazzardHealth.plain(error,HazzardHealth.trouble.saveReviews);}
    const status=document.createElement('p');
    status.className='meta today-overdue';status.setAttribute('role','status');status.dataset.overdueCleared='';
    status.innerHTML=escape(message)+(overdueUndo?' <button type="button" data-overdue-undo>Undo</button>':'');
    line.after(status);
    document.querySelectorAll('[data-overdue-cleared]').forEach(node=>{if(node!==status)node.remove();});
    if(spread)line.remove();
    HazzardTransient.arm('[data-overdue-cleared]',overdueUndone);
    publishTodayProgress();
  });
  function questionNotes(host,listen){
    let dirty=null,timer,editing=null;
    function html(q,requested=false){
      const draft=failedNotes.get(q.id),note=draft||HazzardPlan.errorFor(q.id);
      const {dir,lang}=questionScript(displayQuestion(q));
      const value=note?.rule||'',label=(value?'Noted':'Note');
       if(requested&&!handledArrival.has(q.id)||draft&&editing===null)editing=q.id;
      const open=editing===q.id,id='question-note-'+q.id;
      return '<button type="button" data-question-note-toggle="'+q.id+'" aria-expanded="'+open+'" aria-controls="'+id+'" lang="'+lang+'"><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-5 11-11 4 4L9 19zM14 6l4 4"/></svg>'+label+'</button>'+
         '<div class="question-note'+(open?' note-sheet-open':'')+'" id="'+id+'" data-error-log="'+q.id+'" dir="'+dir+'" lang="'+lang+'"'+(!open&&!value?' hidden':'')+'>'+
        '<p dir="'+questionScript({q:value}).dir+'" data-note-preview'+(open||!value?' hidden':'')+'><small>' +'My note'+'</small> <span dir="auto" data-note-text>'+escape(value)+'</span></p>'+
         '<div data-note-editor role="group" aria-label="'+'Question note'+'"'+(!open?' hidden':'')+'><div class="note-sheet-title" dir="ltr"><strong>'+'Question note'+'</strong><small class="mcq-error-saved" role="status">'+(draft?HazzardHealth.trouble.noteFailure:'')+'</small><button type="button" data-note-done aria-label="'+'Close'+'">×</button></div><textarea rows="2" maxlength="300" dir="auto" enterkeyhint="done" data-error-rule aria-label="'+label+'" placeholder="'+'Add a note'+'">'+escape(value)+'</textarea></div></div>';
    }
    function flush(){
      clearTimeout(timer);
      if(!dirty)return true;
      const input=dirty,box=input.closest('[data-error-log]');if(!box)return false;
      const id=box.dataset.errorLog,status=box.querySelector('.mcq-error-saved');
      try{
        HazzardPlan.setError(id,input.value);
        if(input.value.trim()&&!box.querySelector('[data-note-text]')?.hasChildNodes())window.HazzardDebug?.study?.mark('note');
        clearFailedErrorNote(id);dirty=null;
        box.querySelector('[data-note-text]').textContent=input.value;
        box.querySelector('[data-note-preview]').dir=questionScript({q:input.value}).dir;
        status.setAttribute('role','status');status.textContent='Saved';return true;
      }catch(error){
        const retained=failedNotes.get(id)||HazzardPlan.errorFor(id);
        rememberFailedNote(id,{tag:retained?.tag||'',rule:input.value});
        if(!HazzardHealth.isQuota(error))HazzardHealth.error('question note save',error);
        status.setAttribute('role','alert');status.textContent=HazzardHealth.isQuota(error)?HazzardHealth.trouble.noteFull:HazzardHealth.trouble.noteFailure;
        return false;
      }
    }
     // Normal edits share a lock with other windows. The synchronous flush
     // remains available on pagehide, before disposal and during update.
     function saveNote(work=flush){
       if(!dirty){work();return;}
       HazzardStorage.withWriteLock(work).catch(error=>{
         HazzardHealth.error('question note save',error);
         if(dirty)flush();
       });
     }
     const handledArrival=new Set();
     let notePlace;
     function toggle(button,open){
      const box=host.querySelector('#'+CSS.escape(button.getAttribute('aria-controls')));if(!box)return;
      const input=box.querySelector('[data-error-rule]');
      HazzardControls.field(input);
       if(!open&&!flush()){
         box.classList.add('note-save-failed');
         return false;
       }
        if(open)notePlace=window.HazzardViewerPlace?.capture();
        else{
          handledArrival.add(box.dataset.errorLog);
          notePlace ||= window.HazzardViewerPlace?.capture();
        }
       editing=open?box.dataset.errorLog:null;button.setAttribute('aria-expanded',String(open));
       box.classList.remove('note-save-failed');
      box.hidden=!open&&!input.value.trim();
      box.querySelector('[data-note-preview]').hidden=open||!input.value.trim();
      box.querySelector('[data-note-editor]').hidden=!open;
       if(!open){const label=input.value.trim()?'Noted':'Note';button.lastChild.textContent=label;}
       box.classList.toggle('note-sheet-open',open);window.HazzardDebug?.study?.refresh();
         if(open)input.focus({preventScroll:true});
         else{
           const place=notePlace;notePlace=null;input.blur();
           window.HazzardViewerPlace?.restore(place);
         }
        return true;
     }
     listen(host,'pointerdown',event=>{if(event.target.closest('[data-note-done]'))event.preventDefault();});
     listen(host,'click',event=>{
        const done=event.target.closest('[data-note-done]');
        const b=done?host.querySelector('[data-question-note-toggle]'):event.target.closest('[data-question-note-toggle]');if(!b)return;
        event.stopPropagation();
        saveNote(()=>{if(b.isConnected&&toggle(b,!done&&b.getAttribute('aria-expanded')!=='true')&&done)b.focus({preventScroll:true});});
    },{capture:true});
    listen(host,'input',event=>{
      const input=event.target.closest('[data-error-rule]');if(!input)return;
      dirty=input;clearTimeout(timer);timer=setTimeout(saveNote,300);
    });
    listen(host,'change',event=>{if(event.target.matches('[data-error-rule]'))saveNote();});
    listen(host,'keydown',event=>{
       if(event.isComposing||event.keyCode===229||!['Enter','Escape'].includes(event.key)||!event.target.matches('[data-error-rule]'))return;
      event.preventDefault();const b=host.querySelector('[data-question-note-toggle]');
       if(b)saveNote(()=>{if(b.isConnected&&toggle(b,false))b.focus({preventScroll:true});});
    });
    return {html,flush,get dirty(){return dirty;},set dirty(input){dirty=input;}};
  }
  // Answers and source links share the space between the header and the fixed controls.
  function questionWindow(host){
    const zoom=parseFloat(getComputedStyle(document.documentElement).zoom)||1;
    const hostRect=host.getBoundingClientRect();
    let visibleTop=hostRect.top;
    const headerEl=document.getElementById('chapterHeader');
    if(headerEl){
      const hr=headerEl.getBoundingClientRect();
      if(hr.height>0&&hr.bottom>visibleTop&&hr.top<hostRect.bottom)visibleTop=Math.max(visibleTop,hr.bottom);
    }
    const footer=host.querySelector(':scope > .mcq-actions,:scope > .sim-actions');
    let visibleBottom=footer?.getBoundingClientRect().top??hostRect.bottom;
    const vv=window.visualViewport;
    if(vv)visibleBottom=Math.min(visibleBottom,vv.offsetTop+vv.height);
    const tabs=document.getElementById('appTabs');
    if(tabs&&!tabs.hidden&&getComputedStyle(tabs).display!=='none'){
      const tr=tabs.getBoundingClientRect();
      if(tr.height>0&&tr.top<visibleBottom&&tr.bottom>visibleTop)visibleBottom=Math.min(visibleBottom,tr.top);
    }
    return {zoom,visibleTop,visibleBottom};
  }
  // A reference can be mounted again after the law or exam links arrive.
  // Each screen remembers the painted link in its own history entry.
  function bindSourceReturn(host,listen){
    const selector='.answer-sources a[href],.mcq-explanation a[href]';
    listen(host,'click',event=>{
      const fold=event.target.closest('.answer-sources > summary')?.parentElement;
      if(fold&&!fold.open){
        // Only a deliberate opening should scroll. Back restores the precise followed link below.
        requestAnimationFrame(()=>{
          if(!fold.open||!fold.isConnected||host.hidden)return;
          const {zoom,visibleTop,visibleBottom}=questionWindow(host);
          const links=[...fold.querySelectorAll('a[href]')].filter(a=>a.getClientRects().length);
          const target=links[1]||links[0]||fold;
          const bottom=target.getBoundingClientRect().bottom+6*zoom;
          const first=(links[0]||fold).getBoundingClientRect().top;
          const delta=Math.min(bottom-visibleBottom,first-visibleTop-6*zoom);
          if(delta>0)host.scrollTop+=Math.ceil(delta/zoom);
        });
      }
      const link=event.target.closest(selector);
      if(!link||link.origin!==location.origin||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
      const question=link.closest('[data-bank-id]');
      if(question)HazzardScreenResume.keep({answerSource:{
        id:question.dataset.bankId,href:link.href,top:link.getBoundingClientRect().top-host.getBoundingClientRect().top
      }});
    },{capture:true});
    let restored;
    return (content,q)=>{
      const source=history.state?.answerSource;
      if(source?.id!==q.id)return;
      // The hidden original stays in the text index for saved highlights.
      const link=[...content.querySelectorAll(selector)]
        .find(a=>a.href===source.href&&!a.closest('.answer-source-original,.reading-source-former,[hidden]'));
      if(!link)return;
      for(let fold=link.closest('details');fold;fold=fold.parentElement?.closest('details'))fold.open=true;
      if(link===restored)return;
      restored=link;
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(!link.isConnected||host.hidden||!link.getClientRects().length||history.state?.answerSource?.href!==source.href)return;
        if(Number.isFinite(source.top))host.scrollTop+=link.getBoundingClientRect().top-host.getBoundingClientRect().top-source.top;
        link.focus({preventScroll:true});
      }));
    };
  }
  // Chapter lists, the Practice directory and sittings each have one question
  // surface. The router releases the previous controller before mounting it.
  function createViewport(parent,label){
    const host=document.createElement('section');
    host.id='mcqViewport';host.setAttribute('aria-label',label);
    parent.append(host);
    return host;
  }
  function mount(options){return HazzardMCQView(options,viewDependencies);}
  const viewDependencies={
    KEY,LOG_KEY,PAPER_KEY,PLACE_KEY,SAVED_KEY,VIEW_KEY,appendLog,bad,badItems,chapterLabel,choicesOf,
    clearFailedErrorNote,crossHint,showCrossed,optionRowsHTML,crossouts,currentAnswers,currentId,defaultSettings,
    mountQuestionControls,drillTier,emptyLog,escape,failedNotes,generated,isAnnulledOfficial,
    grade,json,loadAliases,logAction,matchesLevel,matchesYear,membership,studyChapter,mergeLog,samePaper,mergePaperAnswers,mergeStore,migrateSaved,
    newSeed,normalizeSource,openPreview,optionOrder,persistedAnswer,plainText,practiceURL,preload,
    preview,bindSourceReturn,questionWindow,questionImagesHTML,questionNotes,questionScript,rawValue,readPaper,readPracticePlace,readSaved,
    savedQuestions,savedOn,readSettings,readStore,rememberPractice,retired,revealAnswerMark,revisionButtons,
    revisionStatus,rollbackAnswer,savedContent,sessionURL,shuffle,shuffledBank,sourceLabel,sourceLine,sourceTitle,
    stemHTML,testAnswerCount,testEligible,CURSORS_KEY,todaySession,resetReviewBatch,
    todayQuestions,nextPool,NEXT_SIZE,NEW_A_DAY,publishTodayProgress,topicChoicesOf,topicName,validLog,validTestLength,validView,
    writeCursor,pick,servable,explanationSection,finishExplanation,
    get activeTrack(){return activeTrack;},set activeTrack(value){activeTrack=value;}
  };
  return {readingOrder,historyItems,seenInPapers,alternateFor:(source,id)=>alternatives.get(source)?.includes(id),portableLog,validTiming,attemptCode,explanationTime,escape,dotted,record,displayQuestion,switchLanguage,showMarkLanguage,questionId,stoppedTest,pressedControl,questionButton,answerLabels,answered,measure,standing,firstAttempt,legacyCredit,answeredToday,studiedBefore,dailyScore,attemptsLabel,gradesSaved,pick,inSyllabusMix,reviewOnly,dailyEligible,lawOrArticle,separateReviews,decisionGroup:id=>decisionFor.get(id),pastShare,unseenPool,todayQuestions,todayOrder,missedTwice,LEADS,servable,unanswered,noMatches,NEVER_ANSWERED,unansweredToggle,questionMenu,shuffle,topicName,questionNotes,overdueLine,reviewRemoveLine,sourceLine,bindSourceReturn,chapterLabel,crossHint,showCrossed,optionRowsHTML,publishTodayProgress,CURSORS_KEY,get failedErrorNoteIds(){return [...failedNotes.keys()]},get failedErrorDrafts(){return Object.fromEntries([...failedNotes].filter(([,draft])=>draft))},clearFailedErrorNote,questionScript,sessionURL,setURL,openedFromList,openPreview,LOG_KEY,BAD_KEY,emptyLog,emptyBad,validLog,validBad,mergeLog,mergeBad,readBad,bad,badItems,rawValue,currentAnswers,logAction,appendLog,persistedAnswer,retired,noteRetired,hasHistory,sourceTitle,SETTINGS_KEY,PLACE_KEY,validPracticePlace,validSettings,defaultPracticeSettings,settingsFromRaw,readSettings,mergeSettings,refreshSettings,readPracticePlace,rememberPractice,practiceURL,SAVED_KEY,emptySaved,validSaved,mergeSaved,readSaved,setSaved,savedQuestions,savedOn,revisionButtons,revisionStatus,mountQuestionControls,optionOrder,linkedOptions,explanationSection,finishExplanation,excluded:retired,rich,stemHTML,questionImagesHTML,membership,studyChapter,chapterMembership,readStore,sourceLabel,KEY,PAPER_KEY,FLAGS_KEY,GENERATED_FLAGS_KEY,validGeneratedFlags,SYSTEM_KEY,VIEW_KEY,validView,mergeView,MIGRATION_KEY,loadAliases,migrateSaved,migrateValue,currentId,validSystem,mergeSystem,validStore,validPaper,validFlags,mergeStore,mergePaper,mergeFlags,readPaper,preload,createViewport,mount};
})();

/* Answer-key anchors share the reader's range renderer and toolbar. Chapter
   marks, option order, explanation HTML and answer stores are never changed. */
window.HazzardAnswerHighlights = (() => {
  const KEY='hazzard-answer-highlights-v1';
  const highlightColours=['yellow','green','blue','pink','purple'];
  // The one name for saved words the present text no longer has, on the page and in Notebook.
  const EARLIER_TEXT='Saved text from an earlier version';
  const empty=()=>({version:1,items:{}}),record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
  const valid=v=>record(v)&&v.version===1&&record(v.items)&&Object.entries(v.items).every(([id,m])=>/^a[\w-]+$/.test(id)&&record(m)&&typeof m.questionId==='string'&&m.questionId.length>0&&['main','option'].includes(m.region)&&(m.region==='main'?m.optionIndex===undefined:Number.isInteger(m.optionIndex)&&m.optionIndex>=0)&&typeof m.text==='string'&&m.text.length>0&&typeof m.prefix==='string'&&typeof m.suffix==='string'&&highlightColours.includes(m.colour)&&Number.isFinite(m.at)&&m.at>=0&&Number.isFinite(m.updatedAt)&&m.updatedAt>=m.at&&typeof m.removed==='boolean');
  function merge(a,b){const out=empty();for(const value of [a,b]){if(value==null)continue;if(!valid(value))throw Error(HazzardHealth.trouble.answerMarks);for(const [id,m] of Object.entries(value.items)){const old=out.items[id];if(!old||m.updatedAt>old.updatedAt||m.updatedAt===old.updatedAt&&m.removed)out.items[id]={...m};}}return out;}
  function read(){const raw=HazzardStorage.storedValue(KEY),value=HazzardStorage.readProtected(KEY,empty);if(!valid(value))throw Error(HazzardHealth.trouble.answerMarks);Object.defineProperty(value,'_baseRaw',{value:raw,configurable:true});return value;}
  const items=()=>Object.entries(read().items).filter(([,m])=>!m.removed).map(([id,m])=>({id,...m}));
  function write(value,keptIds=null){
    if(HazzardStorage.blockedKeys().includes(KEY))throw Error(HazzardHealth.trouble.answerMarks);
    let out=value;
    const liveRaw=HazzardStorage.storedValue(KEY);
    if(value._baseRaw!==undefined&&liveRaw!==value._baseRaw&&liveRaw!==null){
      try{out=merge(JSON.parse(liveRaw),value);}
      catch(error){HazzardHealth.error('highlight merge',error);throw Error(HazzardHealth.trouble.changedAnswerMarks);}
    }
    HazzardStorage.setItem(KEY,JSON.stringify(out));
    if(liveRaw&&localStorage.getItem(HazzardFlashcardStore.KEY)){
      const before=JSON.parse(liveRaw).items;
      window.HazzardFlashcardReading?.askKeep(Object.keys(before).filter(id=>!before[id].removed&&out.items[id]?.removed&&!keptIds?.has(id))
        .map(id=>HazzardFlashcardStore.highlightId('bank','answer',id)));
    }
    dispatchEvent(new Event('hazzard-answer-highlights-change'));
  }
  function setRemoved(id,removed){const value=read(),m=value.items[id];if(!m||m.removed===removed)return;value.items[id]={...m,removed,updatedAt:Math.max(Date.now(),m.updatedAt+1)};write(value);}
  let answerHighlightView;
  function answerHighlightViewAPI(){
    return answerHighlightView ||= HazzardCreateAnswerHighlightView({KEY, read, items, write});
  }
  const selection=(...args)=>answerHighlightViewAPI().selection(...args);
  const saveSelection=(...args)=>answerHighlightViewAPI().saveSelection(...args);
  const eraseRange=(...args)=>answerHighlightViewAPI().eraseRange(...args);
  const attach=(...args)=>answerHighlightViewAPI().attach(...args);
  const notebookItems=(...args)=>answerHighlightViewAPI().notebookItems(...args);
  const edit=(...args)=>answerHighlightViewAPI().edit(...args);
  const restartAtOne=(...args)=>answerHighlightViewAPI().restartAtOne(...args);
  return {KEY,EARLIER_TEXT,highlightColours,empty,valid,merge,read,items,edit,restartAtOne,setRemoved,notebookItems,attach,selection,saveSelection,eraseRange};
})();
