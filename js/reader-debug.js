/* Registered before reader startup so an interrupted load can still be diagnosed. */
(() => {
  'use strict';
  const H=HazzardHealth,sw=navigator.serviceWorker;
  // Eias opted into a local study history on 27.12.2026. Only a manual
  // notebook export includes it. Never feed it to technical diagnostics.
  const includeStudyDetails=true;
  const round=n=>Number.isFinite(n)?Math.round(n):null;
  function observe(kind,callback) {
    if (!window.PerformanceObserver?.supportedEntryTypes?.includes(kind))return false;
    const observer=new PerformanceObserver(list=>list.getEntries().forEach(callback));
    observer.observe({type:kind,buffered:true});return true;
  }
  // Technical events use fixed labels only. Search words, question IDs,
  // answers and study steps belong exclusively to the local usage store.
  const events=[], opens=[], stalls=[], restores=[], timing={};
  const keep=(list,item,max=30)=>{list.push(item);if(list.length>max)list.shift();return item};
  const stamp=()=>new Date().toISOString();
  function usageObserver(u){
    // Recording remains independent of the study action. Only the user's manual file includes this activity.
    const safe=fn=>(...args)=>{try{return fn(...args)}catch{}};
    const one=selector=>document.querySelector(selector);
    const byId=id=>document.getElementById(id);
    const frames=new WeakMap();
    const kinds={today:'Today',quick:'Quick 4',next:'Next',reviews:'Reviews',weak:'Weak spots',saved:'Saved',chapter:'Chapter set',
      topic:'Topic set',harrison:'Harrison review',test:'Timed test',paper:'Full paper',linked:'Linked questions',
      mistakes:'Review mistakes',sitting:'Past exam practice',questions:'Question set',cards:'Flashcards'};
    const routes={home:'Home',practice:'Practice',progress:'Questions and progress',directory:'Question directory',
      chapters:'Chapters',notebook:'Notebook',settings:'Settings',tools:'Settings',diagnostics:'Diagnostics',
      backup:'Backup',guide:'Guide',whatsNew:'What’s new',cram:'Key numbers',syllabus:'Syllabus',
      medicines:'Medicines',flashcards:'Flashcards','weak-spots':'Weak spots',saved:'Saved',exam:'Full past papers',
      bank:'Questions',mock:'Create a test'};
    const notes={highlights:'Highlights',notes:'Notes',places:'Saved places',tables:'Tables'};
    const source=(type,harrison)=>harrison?'harrison':type==='past'?'past':type==='practice'?'practice':'unknown';
    const chapter=id=>/^(?:H?\d{1,3}s?|laws?|articles)$/.test(id)?id.replace(/(\d|law)s$/,'$1'):'';
    function kind(p){
      if(p.has('simulation'))return 'paper';
      if(p.get('chapter')==='mock')return 'test';
      if(p.has('overdue'))return 'reviews';
      if(p.has('bonus'))return 'next';
      if(p.get('quick4')==='1')return 'quick';
      if(p.has('review')||p.has('today'))return 'today';
      if(['weakTopic','weakDrill','weakConcept','onlyWeak'].some(k=>p.has(k)))return 'weak';
      if(p.has('saved')||p.has('onlySaved'))return 'saved';
      if(p.has('sitting')||p.get('from')==='past-exam')return 'sitting';
      if(p.has('retry'))return 'mistakes';
      if(/^ch:(review-|rq-)/.test(p.get('topics')))return 'harrison';
      if(chapter(p.get('chapter'))||p.has('asked')||p.has('sectionPractice'))return 'chapter';
      if(p.get('topics'))return 'topic';
      return p.has('set')?'questions':'linked';
    }
    // The part of a reason that stands in front of him, by the room it takes on the screen.
    const pieces=[['.mcq-key-point,.answer-brief','key point'],['.mcq-option-explanation,.mcq-breakdown-title','choices'],
      ['.mistake-trap','trap'],['.answer-sources,.mcq-ref-bar','sources']];
    function pieceOf(host,target,strip,bottom){
      const top=host.getBoundingClientRect().top,seen={};
      for(const el of target.querySelectorAll('.mcq-mixed>*,.answer-sources')){
        const box=el.getBoundingClientRect(),high=Math.min(box.bottom,bottom)-Math.max(box.top,top);
        if(high>0){const at=pieces.find(([s])=>el.matches(s))?.[1]||'more';seen[at]=(seen[at]||0)+high;}
      }
      const [at,high]=Object.entries(seen).sort((a,b)=>b[1]-a[1])[0]||[];
      return high>(bottom-top)/4?at:strip?.getClientRects().length?'strip':'question';
    }
    let view={},painting,depthTimer;
    const depth=safe(()=>{
      if(document.hidden||!view.read&&view.phase!=='explanation')return;
      if(view.read)u.sections();
      const list=view.read?.endsWith('/Questions');
      const host=byId(view.read&&!list?'readerScroll':'mcqViewport');
      const target=list?host?.querySelector('.practice-directory'):view.read?byId('copy'):host?.querySelector('.mcq-explanation');
      if(!target||host?.closest('[hidden]'))return;
      const r=target.getBoundingClientRect();
      const bottom=Math.min(innerHeight,host.getBoundingClientRect().bottom,
        one('#appTabs')?.getBoundingClientRect().top||innerHeight,
        view.read?innerHeight:host.querySelector(':scope>.mcq-actions')?.getBoundingClientRect().top||innerHeight);
      if(view.phase==='explanation'){
        const strip=host.querySelector('.answer-strip')||one('.answer-strip');
        u.exposure(!!strip?.getClientRects().length||r.height>0&&r.top<bottom&&r.bottom>0);
        u.piece(pieceOf(host,target,strip,bottom));
      }
      if(r.height>0&&r.top<bottom&&r.bottom>0)u.quarter(Math.min(4,Math.ceil(4*(bottom-r.top)/r.height)));
    });
    // Read geometry only once a scroll settles, never inside the scroll event.
    function scroll(){
      if(!view.read&&view.phase!=='explanation')return;
      clearTimeout(depthTimer);depthTimer=setTimeout(depth,120);
    }
    function screen(name,meta={}){
      view=meta;u.screen(name,meta);
      exposed.disconnect();
      const root=one(meta.read?'#copy':'#mcqViewport');
      if(root&&(meta.read||meta.q))for(const el of root.querySelectorAll(selector))if(!visibleControls.has(el))exposed.observe(el);
      scroll();
    }
    const inspect=safe(()=>{
      const url=new URL(location.href),p=url.searchParams,{route,tab}=destination(url);
      const ch=chapter(route),panel=one('#panel[open]')?.dataset.currentPane;
      const k=kind(p),host=byId('mcqViewport'),frame=frames.get(host);
      if(one('.question-navigator[open],#sim-question-list[open]')){
        const meter=host?.querySelector('.review-progress progress');
        return screen('Question list',{kind:k,left:meter?meter.max-meter.value:frame?.left});
      }
      if(one('.question-search:not([hidden])'))return screen('Question search');
      if(host?.querySelector('.note-sheet-open'))return screen('Question note');
      if(panel==='contents')return screen('Sections');
      if(panel==='notebook'||route==='notebook'){
        const mode=one('#notebookFilters [aria-pressed=true]')?.dataset.notebookMode;
        return screen(Object.hasOwn(notes,mode)?'Notebook · '+notes[mode]:'Notebook');
      }
      if(panel==='tools'&&['diagnostics','backup','exam-date'].includes(p.get('panel')))
        return screen(p.get('panel')==='exam-date'?'Exam date':routes[p.get('panel')]);
      if(panel&&Object.hasOwn(routes,panel))return screen(routes[panel]);
      if(route==='medicines')return screen('Medicines',{read:'Medicines/Book'});
      if(route==='flashcards'){
        if(one('#flashcardCompletion:not([hidden]) .set-complete'))return screen('Flashcards complete',{kind:'cards',phase:'finished',left:0});
        return screen('Flashcards');
      }
      if(route==='chapters')return screen(byId('library')?.hasAttribute('data-searching')?'Chapters search':'Chapters');
      if(route==='progress'||route==='weak-spots'||route==='directory'||ch&&tab==='questions'&&host?.classList.contains('is-directory')){
        const directory=one('#statsViewport .practice-directory,#mcqViewport .practice-directory');
        const mode=directory?.querySelector('[data-mode][aria-pressed=true]')?.dataset.mode;
        if(directory?.querySelector('[data-chapter-question-search]')?.value.length)return screen('Question search');
        if(mode==='weak')return screen('Weak spots');
        if(directory?.querySelector('.directory-filter-trigger[data-saved]'))return screen('Saved');
        if(!ch)return screen(directory?'Questions and progress':routes[route]);
      }
      if((tab==='questions'||route==='weak-spots')&&host&&!host.closest('[hidden],[inert]')){
        const name=k==='chapter'&&ch?ch+' Chapter set':kinds[k];
        if(host.querySelector('.set-complete'))return screen(name+' complete',{kind:k,phase:'finished',left:0});
        if(host.querySelector('.mock-builder'))return screen('Create a test');
        if(host.querySelector('.timed-paused'))return screen('Test paused');
        const question=host.querySelector('.mcq-question[data-bank-id]');
        // Do not count an asynchronous question-body load as a visit to the test builder or directory.
        if(!question&&host.querySelector('.mcq-question [role=status]'))return;
        if(frame&&question){
          const phase=question.querySelector('.mcq-explanation')?'explanation':frame.chosen?'chosen':'question';
          if(phase==='chosen'&&view.token===frame.token&&view.phase==='question')u.chosen();
          const meter=host.querySelector('.review-progress progress');
          return screen(name,{kind:k,q:frame.q,position:frame.position,total:frame.total,review:frame.review,source:frame.source,left:meter?meter.max-meter.value:frame.left,phase,token:frame.token,event:frame.event});
        }
      }
      if(ch){
        const reading=tab==='questions'?'Questions':tab==='book'?'Book':window.HazzardRevisionFocus?.on()?'Revision':'Summary';
        return screen(ch+' '+reading,{read:ch+'/'+reading});
      }
      screen(routes[route]||kinds[k]||'Unknown');
    });
    const selector='.answer-sources>summary,details:not(.answer-sources)>summary,.reading-more-rows button';
    const visibleControls=new WeakSet();
    function revealKey(el){
      return el.closest('.answer-sources')?'Sources':el.closest('.reading-more-rows')?'Rows':'Fold';
    }
    const exposed=new IntersectionObserver(entries=>{
      for(const hit of entries)if(hit.isIntersecting&&!document.hidden&&!visibleControls.has(hit.target)){
        visibleControls.add(hit.target);u.disclosure(revealKey(hit.target),'shown');
      }
    });
    function refresh(){
      if(painting)return;
      painting=requestAnimationFrame(()=>{painting=0;inspect()});
    }
    function shown(host,q,position,total,chosen,review,left,event){
      const old=frames.get(host),token=old?.position===position&&old.q?.id===q?.id?old.token:{};
      frames.set(host,{q,review,total,event,source:source(q.kind,q.source==='harrison-rq'),position,token,chosen,left:typeof left==='function'?left():left});
      refresh();
    }
    function batch(make){
      const detail=make();
      if(detail.kind==='paper'||detail.kind==='test'){
        const totals=new Map();
        for(const [q,entry,choice] of detail.grades){
          const [,result,first,token]=entry;
          if(q)u.step('answer',q.id,token,choice,first,result);
          const key=source(q?.kind||'past',q?.source==='harrison-rq'),t=totals.get(key)||[0,0,0,0,0];
          if(q)u.gradedTopic(q,result==='c'?'right':result==='w'?'wrong':null,!first);
          t[0]++;if(result==='c')t[3]++;else if(result==='w')t[4]++;
          if(first&&result==='c')t[1]++;
          if(first&&result==='w')t[2]++;
          totals.set(key,t);
        }
        for(const [key,t] of totals)u.grades(detail.kind,key,...t);
        const sums=[...totals.values()].reduce((a,t)=>[a[0]+t[0],a[1]+t[3]],[0,0]);
        u.step('exam result',detail.kind,...sums,...detail.about||[]);
      }
    }

    // A burst of typing is one search. A result click commits even a fast
    // search. An interrupted search never masquerades as a zero-result search.
    const boxes=[['#chapterSearch','Chapters','#chapterResults a'],['#drugSearch','Medicines','.drug-entry>summary'],
      ['#notebookSearch','Notebook','.nb-link'],['#findText','Page','#findNext,#findPrevious'],
      ['.directory-topic-sheet input[type=search]','Topics','.directory-topic-list input'],
      ['[data-chapter-question-search]','Directory','.practice-directory .directory-question,.directory-start'],
      ['.question-search input','Find questions','.question-search-results .directory-question']];
    let search;
    function commit(empty=search?.empty??null){
      if(!search)return;
      clearTimeout(search.timer);
      u.search(search.box,search.length,empty,search.text,search.none===true);
      search=null;
    }
    // What the open search shows now.
    function outcome(){
      const {input,box}=search;search.waited=true;
      if(box==='Topics')matches(input,input.closest('dialog')?.querySelector('.directory-topic-list .topic-row:not([hidden])')?1:0);
      else if(box==='Harrison')matches(input,input.closest('dialog')?.querySelector('.review-chapter')?1:0);
      else if(box==='Medicines')matches(input,one('.drug-entry')?1:0);
      else if(box==='Page')matches(input,window.CSS?.highlights?.get('page-find')?.size??null);
      else if(search.empty!==undefined)commit();
    }
    function hit(el){
      const box=boxes.find(b=>el.matches(b[2]))?.[1];
      if(!box)return;
      if(search?.box===box)commit(search.empty===true);
      const url=el.href?new URL(el.href,location.href):null;
      const chapter=url?.searchParams.get('q')||url?.searchParams.get('chapter')||el.closest('.drug-entry')?.id;
      u.hit(box,chapter||box);
    }
    function matches(input,count,partial=false){
      if(!search||search.input!==input)return;
      search.none=count===0;
      search.empty=count===null?null:partial||search.none;
      if(search.waited)commit();
    }
    function typed({target:input,isTrusted}){
      if(!isTrusted||input.type!=='search')return;
      const box=boxes.find(b=>input.matches(b[0]))?.[1];
      if(!box)return;
      if(search&&search.input!==input)commit();
      // Another word over one whose result already stood on the screen: that search is finished, also when it found nothing.
      // Letters taken away one by one are one step of that.
      const old=search?.text.trim()||'',now=input.value.trim(),erasing=!!old&&old.startsWith(now)&&old!==now;
      if(search&&performance.now()-search.at>=250&&!now.startsWith(old)&&!(erasing&&search.erasing)){outcome();commit();}
      if(search)clearTimeout(search.timer);
      const length=input.value.length;
      if(!length){if(search)commit();refresh();return;}
      if(!search){u.startSearch(box,input.value);refresh();}
      search={input,box,length,text:input.value,at:performance.now(),erasing};
      search.timer=setTimeout(safe(outcome),500);
    }
    // Only printed titles supplied by the rendering owners and counts of words
    // may be retained. Never use a question, personal card front or selected text as a title.
    const printed=value=>{
      if(typeof value!=='string'||/(?:https?:|www\.|mcq-|pq-|[?#]&?\w+=)/i.test(value))return null;
      return value.replace(/\s+/g,' ').trim().slice(0,150)||null;
    };
    const section=node=>printed(u.headingFor(node));
    const book=id=>id==='drugs'?'Medicines':chapter(String(id))||null;
    const tab=(id,layout)=>layout==='revision'||layout==='quick'?'Revision':
      /^(?:H?\d+s|laws|articles)$/.test(id)?'Summary':/^(?:\d+|law|drugs)$/.test(id)?'Book':null;
    function mark(action,item,node,place={}){
      if(action==='add')u.count('mark');
      if(action==='note'&&view.read)u.count('note');
      if(action==='bookmark'&&view.read)u.count('bookmark');
      u.mark({h:section(node),...place,c:item?.colour,[action]:1});
    }
    // Undo, an erase stroke and a merge report after the old DOM ranges have
    // disappeared. Remember only their printed location in this page, never
    // passing a mark key or a quotation to the counters.
    const places=new Map();
    function placeOf(id,ch,tab,readDOM=true){
      if(!ch||!id)return {};
      const key=ch+'/'+id;
      if(readDOM){
        const h=section(one('#copy [data-mark-key="'+CSS.escape(id)+'"]'));
        if(h){
          places.delete(key);
          places.set(key,{ch,tab,h});
          if(places.size>256)places.delete(places.keys().next().value);
        }
      }
      return places.get(key)||{ch,tab};
    }
    function markPlace(id){
      return view.read?placeOf(id,...view.read.split('/')):{};
    }
    // The existing undo records are constructed only after successful writes.
    // A single stroke may span several regions or replace an earlier range.
    function changed(before,after,keys){
      for(const id of keys||new Set([...Object.keys(before),...Object.keys(after)])){
        const a=before[id],b=after[id];
        if(a&&!a.removed&&(!b||b.removed))mark('remove',a,null,markPlace(id));
        else if(b&&!b.removed&&(!a||a.removed||a.text!==b.text)){mark('add',b,null,markPlace(id));setTimeout(safe(()=>checkInk(id)),700);}
      }
    }
    // A mark that is saved but not painted looks to him as if marking did not work.
    function checkInk(id){
      const key=CSS.escape(id),part=one('[data-marked]:is([data-range="'+key+'"],[data-unit="'+key+'"],[data-answer-highlight="'+key+'"])');
      if(!part||!document.documentElement.classList.contains('reader-range-paint'))return;
      if(![...CSS.highlights].some(([ink,ranges])=>ink.startsWith('reader-')&&[...ranges].some(r=>r.intersectsNode(part))))window.HazzardDebug.failure('mark not shown');
    }
    function bookChanges(changes){
      for(const {before,after} of changes)for(const group of ['marks','ranges'])changed(before[group]||{},after[group]||{});
    }
    function removed(r){
      if(r.kind==='reading'){
        const t=r.displaySource==='Revision'?'Revision':tab(r.ch,r.item.view);
        const place=placeOf(r.id,book(r.ch),t,false);
        mark('remove',r.item,null,{...place,h:place.h||(r.unplaced?null:printed(r.heading))});
      }
      if(r.kind==='answer')mark('remove',r.item,null,{ch:book(r.ch),tab:'Questions',topic:Number.isInteger(r.topic)?String(r.topic):null});
    }
    function bookmark(place){
      const ch=book(place.chapter),node=place.unit?one('#copy [data-unit="'+CSS.escape(place.unit)+'"]'):null;
      mark('bookmark',null,node,{ch,tab:tab(place.chapter,place.readingLayout)});
    }
    function opened(id,type,title){
      u.opened(book(id),type,printed(title));
    }
    function media(type,node,title){
      const inChapter=node.closest('#copy');
      const chapterId=inChapter?.dataset.chapterId;
      if(type==='figure'){
        u.count('picture');
        // Question images have no printed title. Even their captions can reveal a question.
        title=inChapter?(window.HazzardChapterContent?.pictureInfo(node)?.[2]||node.alt||node.querySelector(':scope>title')?.textContent):null;
      }else if(type==='table'){
        u.count('table');
        if(!inChapter&&!node.closest('.mistake-rule'))title=null;
      }
      if(!inChapter&&view.q){
        // A question's picture belongs to the question, not to the page he read last.
        u.opened(u.chapter(view.q),type,printed(title));
        if(type==='figure')u.step('picture',view.q.id);
        return;
      }
      opened(chapterId,type,title);
    }
    function card(id,page,personal){
      opened(id,'card',personal?null:/^\d{1,4}(?:[-–]\d{1,4})?$/.test(page)?'p. '+page:null);
    }
    function note(item,id){mark('note',item,null,markPlace(id))}
    function tap(el,name){
      if(!el)return;
      if(el.matches(selector)&&(!el.matches('summary')||!el.parentElement.open)){
        u.disclosure(revealKey(el),'opened');
        // Name only printed titles of a chapter page, never text from the notebook.
        if(view.read&&el.closest('#copy')){
          const name=el.closest('.drug-entry')?.querySelector(':scope>summary>strong')??el;
          u.step('reveal',view.read,name.textContent.trim().slice(0,80));
        }
      }
      // Capture pre-existing marks too, before the reader deletes or edits one.
      if(view.read&&el.id==='markDelete')markPlace(one('#highlightEditor select')?.value);
      if(el.matches('summary')&&!el.parentElement.open){
        if(name==='toggle table'){
          const label=el.querySelector('.reading-table-subject')?.cloneNode(true);
          label?.querySelectorAll('button,.point-badge,.exam-count').forEach(b=>b.remove());
          media('table',el,label?.textContent);
        }else if(el.matches('.memory-hook>summary')){
          const id=el.closest('[data-chapter-id]')?.dataset.chapterId||el.closest('#dailyMemoryHook')?.dataset.aidChapter;
          opened(id,'memory aid',el.querySelector('.memory-aid-label')?.textContent||el.querySelector('strong')?.textContent);
        }
      }
      if(view.phase==='finished'&&(el.closest('.finish-actions,.set-complete,.result-details,.sim-result-breakdown,#appTabs,.chapter-switch')||el.id==='navBack'||el.matches('[data-mcq=prev],#dailyMemoryHook button'))){
        if(el.matches('[data-set-back]')){
          const {route}=destination(new URL(el.href));
          u.end('back to '+(routes[route]||kinds[route]||'chapter'));
        }else u.end(name);
      }
      if(view.kind&&view.phase!=='finished'){
        const counter={'question list':'list','previous question':'prev','cross out':'cross','save question':'save',
          'question note':'note','flag explanation':'flag','try again':'retry','mark for review':'flag'};
        if(name==='cross out'&&view.q){
          const button=el.closest('.mcq-option-row')?.querySelector('[data-cross]'),choice=Number(button?.dataset.cross);
          if(button){
            const out=button.getAttribute('aria-pressed')!=='true';
            u.step('cross',view.q.id,choice,out);
            // Count each crossing. Restoring one from before the log was cleared must not cancel a new one.
            if(out&&(view.q.accepted||[view.q.c]).includes(choice))u.count('crossRight');
          }
        }
        if(name==='flag explanation'&&view.q)u.step('flag',view.q.id,el.getAttribute('aria-pressed')==='true'?'off':'on');
        if(name==='answer'&&view.q&&(view.kind==='paper'||view.kind==='test')){
          const choice=Number(el.dataset.choice??el.dataset.option);
          if(Number.isInteger(choice))u.step('choose',view.q.id,choice,Number((view.q.accepted||[view.q.c]).includes(choice)));
        }
        if(name==='answer sources'&&!el.parentElement.open)u.count('sources');
        else if(Object.hasOwn(counter,name))u.count(counter[name]);
        else if(el.matches('a[href]')&&el.closest('.mcq-question,.sim-page')){
          if(el.origin!==location.origin)u.count('outside');
          else if(chapter(new URL(el.href).searchParams.get('chapter')))u.count('chapter');
        }
      }else if(view.read){
        if(el.matches('summary')&&!el.parentElement.open&&name!=='toggle table')u.count('fold');
        else if(el.matches('a[href]')&&el.closest('#copy,#tableViewer'))u.count('link');
      }
      hit(el);
      // Android can open List without a dialog toggle event.
      if(name==='question list'||el.matches('[data-notebook-mode],[data-mode],#findToggle,.sheet-close,[data-flash-grade],[data-flash-next],#markUndoToast[data-undo-for=card] button'))refresh();
    }
    document.addEventListener('reader-route-ready',safe(()=>{if(search&&(!search.input.isConnected||search.input.closest('[hidden],[inert]')))commit();inspect()}));
    document.addEventListener('reader-question-navigation',refresh);
    document.addEventListener('hazzard-question-change',refresh);
    document.addEventListener('input',safe(typed),true);
    document.addEventListener('toggle',e=>{if(e.target.matches('dialog:not(#panel)'))refresh()},true);
    document.addEventListener('close',e=>{if(e.target.matches('dialog:not(#panel)'))refresh()},true);
    document.addEventListener('visibilitychange',safe(()=>{if(document.hidden)commit();else refresh()}));
    addEventListener('popstate',refresh);
    addEventListener('hazzard-answers-saved',safe(({detail})=>{if(detail&&Object.hasOwn(detail,'first'))u.answer(detail.first,detail.outcome)}));
    addEventListener('hazzard-flashcards-change',refresh);
    addEventListener('hazzard-today-progress',()=>{if(view.kind==='today'||view.kind==='quick')refresh()});
    return {refresh,answerClock:safe(u.answerClock),trackAttempt:safe(u.trackAttempt),tap:safe(tap),shown:safe(shown),batch:safe(batch),scroll,matches:safe(matches),mark:safe(mark),
      note:safe(note),changed:safe(changed),bookChanges:safe(bookChanges),removed:safe(removed),bookmark:safe(bookmark),
      // The finger opens a highlight without a click, so the click's own line never comes.
      highlight:safe(()=>u.step('tap','highlight')),opened:safe(opened),media:safe(media),card:safe(card),strip:safe(u.strip)};
  }
  function destination(url){
    const p=url.searchParams,id=p.get('chapter'),panel=p.get('panel'),tab=p.get('tab');
    const modal=['backup','diagnostics','notebook','tools','practice','guide','whatsNew','syllabus','cram'].includes(panel)?panel:null;
    const page=['home','settings','chapters','flashcards','notebook'].includes(tab)?tab:null;
    if(modal||page)return {route:modal||page,tab:page||modal};
    if(p.has('stats'))return {route:url.hash==='#weak-spots'?'weak-spots':'progress',tab:'progress'};
    if(p.has('practice'))return {route:'practice',tab:'practice'};
    if(id==='bank'||id==='mock'){
      const route=p.has('overdue')?'overdue':p.has('bonus')?'next':p.has('today')?'today':p.has('simulation')?'exam':p.has('weakDrill')?'weak-spots':
        p.has('review')?'reviews':p.has('saved')||url.hash==='#saved'?'saved':p.has('browse')?'directory':id;
      return {route,tab:'questions'};
    }
    if(id==='drugs')return {route:'medicines',tab:'medicines'};
    if(/^(?:H?\d{1,3}s?|laws?|articles)$/.test(id))return {route:id,tab:p.get('view')==='questions'||p.has('q')?'questions':
      p.get('focus')==='revision'?'revision':id.endsWith('s')?'summary':'book'};
    return {route:'home',tab:'home'};
  }
  let where=destination(new URL(location.href)),action='launch',current,first=true,input=0;
  const context=()=>({...where,action});
  H.setContext(()=>({...context(),before:events.slice(-6)}));
  let progress=null;
  addEventListener('hazzard-today-progress',e=>{
    if(!e.detail)return;
    const fields=['done','left','total','answered','new','reviews','overdue'];
    progress=Object.fromEntries(fields.filter(k=>Number.isSafeInteger(e.detail[k])).map(k=>[k,e.detail[k]]));
  });
  // This is also the export's zero-use inventory. Only these names may leave the page.
  const byControl=(field,choices)=>Object.entries(choices).map(([value,name])=>['[data-'+field+'="'+value+'"]',name]);
  const controls=[
    ['[data-cross],.is-crossed > .mcq-option','cross out'],['[data-option],[data-choice]','answer'],
    ['[data-mcq=next][data-finish]','finish set'],['[data-mcq=next],[data-sim=next]','next question'],['[data-mcq=prev],[data-sim=prev]','previous question'],
    ['[data-mcq=navigate],[data-sim=grid]','question list'],['[data-review-later]','save question'],
    ['[data-question-note-toggle]','question note'],['[data-note-done]','finish note'],['.explanation-flag>button','flag explanation'],
    ['.answer-sources>summary','answer sources'],['[data-image]','question picture'],
    ['.mcq-question a:not(.set-complete *)[href*="chapter="]','chapter from answer'],['.mcq-question a:not(.set-complete *)[target=_blank]','outside reference'],
    ['.mcq-question a:not(.set-complete *)','answer link'],['#homeQuick','Quick 4'],['[data-review-link]','today'],['.today-overdue a','overdue reviews'],
    ['[data-overdue-spread]','spread overdue'],['[data-overdue-undo]','undo spread overdue'],
    ['[data-revision=review]','remove from reviews'],['[data-revision=review-undo]','undo review removal'],['[data-revision=undo]','undo save'],
    ...byControl('mcq',{'try-again':'try again','next-unanswered':'next unanswered','today-reset':'start today again',
      'today-reset-confirm':'confirm restart','today-reset-cancel':'cancel restart','clear-filters':'clear filters',
      'quick-more':'four more',language:'practice language','next-questions':'next questions','review-todays-mistakes':'practice what you missed','practice-result-question':'missed question',
      'redo-set':'redo set',builder:'new test','mark-test':'mark for review',start:'start test','end-paper':'submit test','finish-paper':'confirm test',
      'leave-ask':'pause test','leave-paper':'pause and leave test','keep-paper':'continue test','resume-timed':'resume test',
      'paper-score':'test result','retry-missed':'retry missed',review:'review test',resume:'previous test',
      load:'reload questions','retry-body':'reload question','retry-finish':'retry submission',save:'retry save'}),
    ...byControl('sim',{submit:'finish exam',confirm:'confirm exam',cancel:'continue exam',flag:'mark for review',
      exit:'pause exam','discard-exit':'discard exam','keep-exit':'leave exam','leave-blank':'leave blank exam',
      resume:'resume exam',review:'review answers',papers:'back to papers',retry:'retry exam save',load:'reload exam',
      'next-flagged':'next flagged','next-wrong':'next missed','practice-missed':'practice what you missed',result:'exam result',
      'remove-result':'remove result'}),
    ['[data-slot]','go to question'],['[data-result-slot]','exam answer'],['[data-sim-grid-filter]','filter exam list'],
    ['.sim-page:has(.sim-one-open) :is([data-past-score],:disabled)','past paper, held by the open one'],['.set-complete [data-exam-sitting]','sit again'],['[data-exam-sitting]','exam sitting'],['[data-open-result],[data-past-score]','past result'],['.sim-one-open','the open paper'],
    ['[data-sim-start] button','start exam'],['[data-timed-test]','create test'],['.test-config-link[href*="simulation="]','full past papers'],
    ['.test-config-link[href*="stats="]','choose questions'],['.test-config-link','clear test search'],
    ['.show-all','show all'],['.saved-reading a','saved reading'],['[data-set-back]','return from result'],
    ['.today-flashcards','daily flashcards'],['.finish-actions a[href*="weakTopic"]','next weak spot'],
    ['.finish-actions a[href*="view=questions"]','next chapter questions'],['.finish-actions a[href*="chapter="]','read summary'],
    ['.finish-actions a','result link'],['.result-details a,.sim-result-chapter a','review chapter'],
    ['.question-navigator .directory-question','select from list'],['.directory-question','open question'],
    ['.directory-start','start questions'],['.directory-filter-done','show filtered list'],['[data-directory-back]','return to questions'],['.directory-topic-line','topics'],
    ['.directory-topic-actions [data-all]','all topics'],['.directory-topic-actions button:last-child','accept topics'],
    ['.directory-topic-actions button','no topics'],['.directory-topic-list input','select topic'],['.directory-control','sitting filter'],
    ['.topic-performance-row','topic performance'],['.all-topics','all topics list'],['[data-card-passage]','card passage'],
    ...byControl('kind',{past:'past exams',practice:'practice questions',drug:'medicine filter',class:'medicine classes'}),
    ...byControl('track',{Subspec:'subspecialty',Basic:'basic'}),
    ...byControl('mode',{all:'all questions',unanswered:'not answered',saved:'saved questions',wrong:'wrong questions',weak:'weak questions'}),
    ['[data-filter-unanswered]','not answered only'],['.question-search select','find scope'],
    ['.chapter-switch [data-summary-mode=quick]','revision tab'],['.chapter-switch a[href*="view=questions"]','questions tab'],
    ['.chapter-switch [data-summary-mode=full],.chapter-switch a[href*="articles"]','summary tab'],['.chapter-switch a','book tab'],
    ['[data-tab=home],#appTabs a[href*="home="]','home tab'],['[data-tab=chapters],#appTabs a[href*="tab=chapters"]','chapters tab'],
    ['[data-tab=practice],#appTabs a[href*="practice="]','practice tab'],['[data-tab=tools],#appTabs a[href*="tab=settings"]','settings tab'],
    ['#headerNotebook','notebook'],['#navBack','back'],['#navForward','forward'],['#skipToContent','skip to text'],
    ['#resume','resume'],['#homeKeyNumbers','key numbers'],['#homeScore','progress'],['#homeRecent a','recent chapter'],
    ['#homeBackup button','home backup'],['#homeGuide','guide'],['#whatsNewButton','what’s new'],['#whatsNewList summary','earlier releases'],
    ['#practicePaused','resume paused'],['#openStatistics','questions and progress'],
    ['#practiceSyllabus','syllabus'],['#practiceNewCards','learn new cards'],['.practice-grid a[href*="flashcards"]','flashcards'],
    ['.practice-grid a[href*="drugs"]','medicines'],['[data-letter]','medicine letter'],['.drug-entry>summary','open medicine'],
    ['[data-drug-page-art]','medicine picture'],['.drug-entry a','medicine reference'],
    ...byControl('order',{recent:'recent order',chapter:'group by chapter',number:'chapter order',yield:'exam yield',
      all:'all cards',due:'due cards'}),
    ['[data-flash-grade=again]','card again'],['[data-flash-grade=know]','card known'],['[data-flash-next=new]','more new cards'],
    ['[data-flash-next]','repeat cards'],['#flashcardReveal','reveal card'],['#markUndoToast[data-undo-for=card] button','undo card'],
    ['#flashcardContext','card context'],['.flashcard-sources a','card source'],['#dailyMemoryHook button','finish today'],
    ...byControl('notebook-mode',{highlights:'notebook highlights',notes:'notebook notes',places:'saved places',tables:'saved tables'}),
    ['#notebookColour','filter colour'],['.nb-link','open notebook entry'],['.nb-row-actions','remove entry'],
    ['#markUndoToast[data-undo-for=entry] button','undo removal'],['#bookmark','bookmark place'],
    ['#markMore','more highlight actions'],['#markNoteToggle','highlight note'],['#markDelete','erase highlight'],
    ['#markErase','erase several'],['#pointChip','number highlight'],['#pointRestart','restart numbering'],['[data-ink]','highlight colour'],
    ['#markUndoToast[data-undo-for=flag] button','undo flag removal'],['#numberHint>button','finish marking'],
    ['#markUndoToast button','undo mark'],['#keepFlashcards [value=keep]','keep card'],['#keepFlashcards [value=remove]','remove card'],
    ['[data-mark-key],[data-answer-highlight],[data-range],[data-marked]','highlight'],
    ['#fastScrollTop','jump to top'],['#fastScrollBottom','jump to end'],['#fastScrollTrack','fast scroll'],
    ['#guideSectionsButton','guide sections'],['#guideSectionsList a','guide section'],['[data-panel=contents]','sections'],
    ['.section-group-toggle,[data-group-toggle]','section group'],['.reader-section-link,[data-jump]','jump to section'],
    ['#readerSectionOutline button','outline'],['#edgeSections','sections'],['#panelExpand','expand panel'],['#closePanel','close panel'],
    ['.companion-collapse,[data-companion-toggle]','toggle companion'],['.companion-open','open companion'],
    ['[data-read-toggle]','mark as read'],['.reading-toggle~a','next chapter'],['.exam-count-toggle','asked questions'],
    ['#chapterRows .chapter-name','open chapter'],['#chapterRows a','chapter questions'],['[data-retry]','retry chapters'],
    ['#chapterResults a','open chapter result'],['[data-search-group]>summary','search group'],
    ...byControl('search-in',{summary:'search summaries',book:'search book',table:'search tables',question:'search questions'}),
    ['#chapterHeader[data-library=drugs] #findToggle','find medicine'],['.answer-strip button','open key point'],
    ['.exam-return button','back to question'],['.reading-practice-chapter','practice chapter'],
    ['#findToggle','find'],['#findClose','close find'],['#findPrevious','previous match'],['#findNext','next match'],
    ['#chapterSearch','chapters search'],['#notebookSearch','notebook search'],['#drugSearch','medicines search'],
    ['#findText','page search'],['[data-chapter-question-search]','question search'],['.question-search input','find questions'],
    ['.directory-topic-sheet input[type=search]','topic search'],
    ['[data-source=book]','Book table'],['[data-source=summary]','Summary table'],
    ['.open-table','table viewer'],['.table-bookmark','bookmark'],
    ['[data-layout=grid]','table grid'],['[data-layout=cards]','table cards'],['.table-close','close table'],['.table-fit','fit table'],
    ['.zoom-actual','actual size'],['.zoom-fit','fit image'],['.zoom-close','close image'],['.zoom-in,[data-zoom=in]','zoom in'],
    ['.zoom-out,[data-zoom=out]','zoom out'],['img[role=button]','open picture'],['a.pg','page link'],
    ['.study-abbr','explain abbreviation'],['#copy a[href*="chapter=bank"]','reading question'],['#copy a[href*="chapter="]','reading chapter'],['a[target=_blank]','external link'],
    ['#copy .table-name','table name'],['#copy a','reading link'],['[data-size]','font size'],['[data-theme-choice]','theme'],['[data-font]','font'],
    ['#examDatePick','calendar'],['#examDateClear','clear exam date'],['#examDateSave','save exam date'],
    ['#readerUpdateButton,#settingsUpdate','update'],['#downloadOffline','download'],['#redownloadOffline','download again'],
    ['#settingsAdvanced a','diagnostics'],['#readerDebug table a','weak topic'],['#keepOnPhone','keep offline'],['#goBackNotebook','earlier copies'],
    ['#backupNotebook','save backup'],['#sendNotebook','send backup'],['#confirmBackupSent','confirm backup'],
    ['#backupNoteProceed','continue backup'],['#backupNoteWarning button','cancel backup'],['#restoreNotebook','restore backup'],
    ['#backupKeptItems summary','backup details'],['[data-panel=backup]','backup settings'],['[data-storage-fresh]','start fresh'],
    ['[data-storage-snapshot]','restore snapshot'],['[data-storage-file]','restore from file'],['#dismissRecovery','dismiss recovery'],
    ...byControl('debug',{copy:'copy log',save:'save log',clear:'clear log',errors:'clear errors',all:'clear errors and usage',cancel:'cancel clear'}),
    ['.tip','help'],['.sheet-close','close sheet'],['.sheet-row','sheet choice'],['[data-panel]','panel'],
    ['.memory-hook>summary','memory aid'],['.cram-card>summary','key numbers chapter'],['summary','section'],['a[href],[role=link]','link'],['textarea','edit note'],['input','field'],['select','select'],
['.study-diagram svg[role=button]','open diagram'],
    ['.directory-filter-trigger','question filters'],['.directory-more','show more questions'],
    ['.question-navigator button','question navigator'],['.directory-filter button','question filters'],
    ['.choice-chips button','choose filter'],['.settings-group button','settings action'],
    ['.practice-card button','start practice'],['#copy button','chapter control'],
    ['#mcqViewport button','question control'],['#panel button','panel action'],
    ['#notebook button','notebook action'],['dialog button','dialog action'],
    ['button,[role=button]','reader control']
  ];
  const nameOf=el=>controls.find(([selector])=>el.matches(selector))?.[1]||'reader control';
  function controlFor(target){
    const el=target?.closest?.('button,a[href],summary,[role=button],[role=link],select,input,textarea,[data-mark-key],[data-answer-highlight],[data-range],[data-marked],#fastScrollTrack');
    return !el||el.disabled?[]:[el,nameOf(el)];
  }
  // The clock is monotonic. Only the calendar and the gap across a restart use wall time.
  // A running visit needs no timer. On the next event, charge at most the first idle minute.
  function usageClock(){
    const clock=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',hourCycle:'h23'});
    const date=ms=>{
      const p=Object.fromEntries(clock.formatToParts(ms).map(x=>[x.type,x.value]));
      const d=window.HazzardReview?.day(ms)||new Date(Date.UTC(+p.year,+p.month-1,+p.day-(+p.hour<4))).toISOString().slice(0,10);
      return {d,hour:+p.hour};
    };
    const minute=60000,gap=10*minute,day=86400000,DAY_STEPS=12000;
    const seconds=ms=>Math.round(ms/100)/10;
    const inc=(o,key,n=1)=>{o[key]=(o[key]||0)+n};
    const bump=(o,k,ms)=>inc(o[k]||={},Math.round(ms/1000));
    function bucket(o,k,name){
      const map=o[k]||=Object.create(null);
      if(!Object.hasOwn(map,name))map[name]=Object.create(null);
      return map[name];
    }
    const local=()=>({days:{},sits:[]});
    let data=local(),visit,part,name,meta={},from,active=!document.hidden&&document.hasFocus();
    let at=performance.now(),wall=Date.now(),last=at,writeAt=at,studyTime=0;
    let cal=date(wall),phaseTime=0,depth=0,chosen=false,channel;
    const searches=new Map();
    // Keep one expiring eligibility cutoff per chapter across reloads.
    // Overwrite it on rereading. No visit history or cutoff goes into the file.
    const studied=new Map();
    function readNow(ch){
      const until=Math.floor(Date.now()/minute)+60;
      studied.set(ch,until);
      (data.recentStudy||={})[ch]=until;
    }
    function updateCutoffs(db,batch){
      const now=Math.floor(Date.now()/minute);
      for(const [ch,until] of Object.entries(batch?.recentStudy||{})){
        const map=db.recentStudy||={};
        map[ch]=Math.max(map[ch]||0,until);
      }
      for(const [ch,until] of Object.entries(db.recentStudy||{})){
        if(until<=now||until>now+60)delete db.recentStudy[ch];
      }
    }
    let previousSearch,exposureWrite;
    let frameAttempts=new WeakMap(),frameTimes=new WeakMap(),attempt,watching=false,returnTo,recentReturn,arrival;
    const readyToRead=5000;
    let sitting=0,taps=0,started=false,answeredAt=-Infinity;
    function answerClock(q){
      tick();
      if(!meta.q||meta.q.id!==(q.id||q)||meta.phase!=='question'||!meta.kind)return null;
      return [Math.round(phaseTime/1000),null,Math.floor(sitting/minute)+1,null];
    }
    const kept=new Set(['answer','choose','mark','note','flag','exam result','backup result']);
    // Only changes are useful. The export's device snapshot describes the end, not the earlier screen.
    let lastDisplay;
    function display(){
      if(!includeStudyDetails||document.hidden||!active)return;
      const {textSize,theme}=document.documentElement.dataset;
      const state=[innerWidth,innerHeight,['small','medium','large'].includes(textSize)?textSize:null,
        ['light','dark'].includes(theme)?theme:null];
      if(lastDisplay&&state.every((v,i)=>v===lastDisplay[i]))return;
      lastDisplay=state;
      step('display',...state);
    }
    let soon=0;
    const step=(event,...fields)=>{
      if(!includeStudyDetails)return;
      if(event==='start'||event==='screen'||event==='question'||event==='came back')display();
      const path=row().path||=[];
      if(event==='reason'&&path.at(-1)?.[1]==='reason'&&path.at(-1)[3]===fields[1])path.pop();
      path.push([Date.now(),event,...fields]);
      if(path.length>DAY_STEPS){path.shift();inc(row(),'omittedSteps');}
      // An answer, a choice in a paper or test, a mark or a flag is written within a second. The ten-second write would lose it when the app closes hard.
      if(kept.has(event)&&!soon)soon=setTimeout(()=>{soon=0;if(active&&!document.hidden){tick();saveExposure();flush();}},800);
    };
    addEventListener('resize',()=>{if(active&&lastDisplay&&
      (innerWidth>innerHeight)!==(lastDisplay[0]>lastDisplay[1]))display();});
    let newAnswer;
    function trackAttempt(id,token,choice){newAnswer={id,token,choice:includeStudyDetails?choice:null};}
    function resumeAttempt(id,token){
      const list=window.HazzardMCQ?.historyItems()?.[id];
      const prior=list?.findLast(e=>!e[5]&&e[4]==='answer'&&(!token||e[3]===token));
      return prior?.length===10?{id,token:prior[3],ms:(prior[7]||0)*1000,opened:prior[9]===1}:null;
    }
    function saveExposure(){
      if(!attempt)return;
      const seconds=Math.round(attempt.ms/1000);
      // The notebook's existing attempt clock owns the per-answer time.
      if(attempt.last===seconds&&attempt.sent===attempt.opened)return;
      attempt.last=seconds;attempt.sent=attempt.opened;
      const spent=Object.entries(attempt.pieces||{}).map(([at,ms])=>[at,Math.round(ms/1000)]).filter(([,s])=>s);
      step('reason',attempt.id,attempt.token,seconds,attempt.opened,spent.map(x=>x.join(' ')).join(', '));
      exposureWrite=window.HazzardMCQ?.explanationTime(attempt.id,attempt.token,seconds,attempt.opened);
    }
    function firstStudy(delay=sitting){
      if(!part||started)return;
      started=true;part.i[8]=seconds(delay);part.i[9]=taps;
    }
    function closeArrival(){
      if(!arrival)return;
      const elapsed=studyTime-arrival.at,totals=bucket(row(),'landings',arrival.kind);
      inc(totals,elapsed<10000?'leftEarly':'stayed');
      if(elapsed<10000&&arrival.search&&!found(arrival.search))checkSearch(arrival.search);
      arrival=null;
    }
    function arrive(kind,search){closeArrival();arrival={kind,at:studyTime,name,search};}
    // A dose is read in five seconds: a medicine whose card was opened has answered its search.
    const found=s=>s.box==='Medicines'&&s.hit;
    function checkSearch(s){
      if(!s.checked){inc(bucket(row(),'x',s.box),'check');s.checked=true;}
    }
    function heading(){return focus.reduce((a,b)=>!a||b.share>a.share?b:a,null)?.title}
    // Medicines has no printed sections: the medicine that is open, else the letter the list stands at.
    function medicine(){
      if(meta.read!=='Medicines/Book')return;
      const open=[...document.querySelectorAll('#copy .drug-entry[open]')].at(-1);
      if(open)return open.querySelector(':scope>summary>strong')?.textContent.trim().slice(0,80);
      const top=document.getElementById('readerScroll').getBoundingClientRect().top;
      return [...document.querySelectorAll('#copy [id^="drug-letter-"]')].findLast(h=>h.getBoundingClientRect().top<=top+80)?.textContent.trim().slice(0,3);
    }

    const row=(d=cal.d)=>data.days[d]||={d};
    const screenRow=()=>bucket(row(),'s',name);
    const questions=(kind=meta.kind,source=meta.source)=>bucket(row(),'q',kind+'/'+(source||'unknown'));
    const reading=()=>bucket(row(),'r',meta.read);
    function start(){
      if(!active||!name)return;
      if(!part){
        part={d:cal.d,start:wall,stop:wall,i:[cal.hour,0,0,[],name,null,'other',0,null,null]};
        data.sits.push(part);
      }
      const i=part.i;
      if(!i[3].includes(name)){i[3].push(name);i[3].sort();}
      i[4]=name;
      i[5]=Number.isInteger(meta.left)&&meta.left>=0?meta.left:null;
      i[6]=meta.phase==='finished'||i[5]===0?'finished':meta.kind?'set':meta.read?'reading':'other';
      if(!visit){
        visit={ms:0};
        const o=screenRow();
        inc(o,'n');
        if(meta.read){inc(reading(),'n');inc(reading(),'observed');}
        if(from)inc(o.f||={},from);
      }
    }
    function leave(){
      letGo();
      if(!visit)return;
      const o=screenRow();
      bump(o,'v',visit.ms);
      if(meta.read&&focus.length){
        const title=heading();
        if(title)inc(bucket(reading(),'h',title),'exit');
      }
      if(arrival&&arrival.name===name)closeArrival();
      if((meta.read&&!meta.read.endsWith('/Questions')||meta.q)&&visit.ms<=3000)inc(o,'b');
      from=name;visit=null;
    }
    function endPhase(){
      if(meta.phase==='explanation'){
        saveExposure();attempt=null;watching=false;
      }else if(meta.phase==='question'&&meta.token)frameTimes.set(meta.token,phaseTime);
      phaseTime=depth=0;chosen=false;piece=null;
    }
    // The reading trail: a section that held him for eight seconds or more, when he goes on from it.
    let piece=null,held={};
    function hold(ms){
      const title=meta.read&&!meta.read.endsWith('/Questions')?heading():null;
      if(held.title!==title||held.read!==meta.read){letGo();held={read:meta.read,title,ms:0};}
      held.ms+=ms;
    }
    function letGo(){
      if(held.title&&held.ms>=8000)step('held',held.read,held.title,Math.round(held.ms/1000));
      held={};
    }
    function charge(ms){
      if(ms<=0||!visit||!part)return;
      hold(ms);
      inc(screenRow(),'t',ms);
      inc(row().time||={},meta.q?'questions':meta.read&&!meta.read.endsWith('/Questions')?'reading':'around',ms);
      if(!online)inc(row(),'offline',ms);
      if(meta.read){
        inc(reading(),'t',ms);
        const sectionMs=Math.min(ms,Math.max(0,last+20000-at));
        for(const {title,share} of focus)if(sectionMs)inc(bucket(reading(),'h',title),'t',sectionMs*share);
      }else if(meta.q){
        inc(questionTab(meta.q),'t',ms);
        inc(subject(meta.q),meta.phase==='explanation'?'e':'t',ms);
      }
      sitting+=ms;
      if(meta.read&&!meta.read.endsWith('/Questions')){
        if(!visit.studied&&visit.ms+ms>=readyToRead){
          readNow(meta.read.split('/')[0]);
          step('read',meta.read,heading()||medicine());visit.studied=true;inc(reading(),'studied');firstStudy(sitting-ms+readyToRead-visit.ms);
          part.i[7]+=visit.ms;
        }
        if(visit.studied)part.i[7]+=ms;
      }
      if(meta.phase==='explanation'&&watching&&attempt){
        attempt.ms+=ms;
        if(piece){const spent=attempt.pieces||={};spent[piece]=(spent[piece]||0)+ms;}
      }
      if(arrival&&studyTime+ms-arrival.at>=10000){inc(bucket(row(),'landings',arrival.kind),'stayed');arrival=null;}
      visit.ms+=ms;studyTime+=ms;phaseTime+=ms;part.i[1]+=ms;
    }
    let online=navigator.onLine,checkpoint;
    const attention=()=>meta.q||table?3*minute:minute;
    function schedule(){
      if(checkpoint||!active||document.hidden||at-last>=attention())return;
      checkpoint=setTimeout(()=>{
        checkpoint=null;
        if(!active||document.hidden)return;
        tick();saveExposure();flush();schedule();
      },10000);
    }
    function tick(input=false){
      const now=performance.now(),stamp=Date.now(),elapsed=now-at;
      const ms=active?Math.max(0,Math.min(elapsed,last+attention()-at)):0;
      // A changed clock must never extend a visit. Split real activity at the Jerusalem study-day boundary.
      if(Math.floor(stamp/minute)!==Math.floor(wall/minute)){
        const next=date(stamp);
        if(next.d!==cal.d&&ms&&Math.abs(stamp-wall-elapsed)<2000){
          const split=Math.max(0,Math.min(ms,Math.floor(stamp/minute)*minute-wall));
          charge(split);cal=next;charge(ms-split);
        }else{charge(ms);cal=next}
      }else charge(ms);
      if(now-last>=gap){
        if(meta.read||meta.q)returnTo={name,heading:heading(),token:meta.token};
        leave();endPhase();part=null;searches.clear();started=false;sitting=taps=0;
        phaseTime=meta.phase==='question'&&frameTimes.get(meta.token)||0;
      }
      wall=stamp;at=now;
      if(input)last=now;
      if(active&&now-last<attention()){
        schedule();
        start();
        if(part)part.stop=stamp;
      }
    }
    function returned(next,info){
      if(returnTo){
        recentReturn={name:returnTo.name,at:studyTime};
        if(returnTo.name!==next)inc(bucket(row(),'resumes',returnTo.name),'differentScreen');
        else if(returnTo.token)inc(bucket(row(),'resumes',next),info.token===returnTo.token?'samePlace':'differentPlace');
        else if(returnTo.heading)inc(bucket(row(),'resumes',next),heading()===returnTo.heading?'samePlace':'differentPlace');
        else inc(bucket(row(),'resumes',next),'unknown');
        returnTo=null;
      }
    }
    function lookedAgain(){
      if(!recentReturn)return;
      if(studyTime-recentReturn.at<20000)inc(bucket(row(),'resumes',recentReturn.name),'lookedUp');
      recentReturn=null;
    }
    // A set is done once: when an answer of its kind was graded since its last result. A result opened again,
    // refreshed or come back to is a screen looked at.
    const graded=new Set();
    const firstFinish=kind=>graded.delete(kind)||kind==='cards';
    function screen(next,info={}){
      tick();
      returned(next,info);
      if(name!==next){
        if(arrival?.pending){arrival.name=next;arrival.pending=false;}
        leave();
      }
      if(meta.read!==info.read)resetSections();
      if(info.read&&meta.read!==info.read){
        const query=new URLSearchParams(location.search);
        if(query.has('studyQ')||query.has('examBack'))step('destination',info.read);
      }
      if(meta.phase==='explanation'&&info.phase!=='explanation')watching=false;
      if(info.q&&info.token!==meta.token&&active){
        inc(subject(info.q),'n');
        const tab=questionTab(info.q);inc(tab,'n');
        if(info.total>0)tab.p=Math.max(tab.p||0,Math.ceil(4*(info.position+1)/info.total));
      }
      const changed=meta.phase!==info.phase||meta.token!==info.token||meta.kind!==info.kind;
      if(changed){
        endPhase();
        // The List or a note does not end the time spent on an open question.
        if(info.phase==='question'&&info.token)phaseTime=frameTimes.get(info.token)||0;
        // An answer closes it: Try again starts from zero.
        if(info.phase==='explanation'&&info.token)frameTimes.delete(info.token);
      }
      // The reason opens in the same second as its answer: the answer's line says it.
      const grading=info.phase==='explanation'&&row().path?.findLast(entry=>entry[1]!=='reason'&&entry[1]!=='display');
      if((changed||next!==name)&&!(grading?.[1]==='answer'&&grading[2]===info.q?.id&&Date.now()-grading[0]<3000))step(info.phase==='finished'&&!firstFinish(info.kind)?'screen':info.phase||'screen',next,info.q?.id||'',info.read||'');
      if(next==='Chapters search'&&next!==name){
        const old=searches.get('Chapters');
        if(!old||old.done)step('kept search','Chapters',old?Math.round((Date.now()-old.key)/minute):'');
      }
      name=next;meta=info;
      // List hides the explanation. Resume the same grade only while that
      // question frame is still alive, without counting time in the sheet.
      if(info.phase==='explanation'&&info.token){
        if(!attempt)attempt=frameAttempts.get(info.token);
        if(!attempt||info.event&&attempt.token!==info.event)attempt=resumeAttempt(info.q.id,info.event);
        if(changed)watching=true;
        if(attempt)frameAttempts.set(info.token,attempt);
      }
      if(at-last<attention())start();
    }
    function chosenNow(){
      tick();
      if(!chosen&&meta.kind&&meta.phase==='question'){
        bump(questions(),'a',phaseTime);chosen=true;
      }
    }
    function grades(kind,source,n,firstRight,firstWrong,right,wrong){
      tick();
      if(!kind||!n)return;
      graded.add(kind);
      const q=questions(kind,source);
      firstStudy();if(part)part.i[2]+=n;
      inc(q,'n',n);
      if(firstRight)inc(q,'firstRight',firstRight);
      if(firstWrong)inc(q,'firstWrong',firstWrong);
      if(right)inc(q,'right',right);
      if(wrong)inc(q,'wrong',wrong);
    }
    function fault(reason,spot=[]){
      if(!active||!name)return;
      inc(bucket(row(),'f',name),reason);step('trouble',name,reason,...spot);
    }
    // Topic counters use the chapter number and numeric topic only.
    // The exporter resolves both against the published titles, never question text.
    function chapter(q){
      const raw=String(q?.chapter||'').replace(/^ima-harrison-\d+e-ch/,'H');
      return /^(?:H?\d{1,3}|law|articles)$/.test(raw)?raw:null;
    }
    const topic=q=>Number.isInteger(q?.topic)?String(q.topic):null;
    const subject=q=>bucket(row(),'topics',topic(q)||'unknown');
    const questionTab=q=>bucket(row(),'r',(chapter(q)||'unknown')+'/Questions');
    function gradedTopic(q,result,review=false){
      if(!q)return;
      const o=subject(q);inc(o,'answers');inc(questionTab(q),'answers');
      if(result==='right'||result==='wrong')inc(o,result);
      if(review)inc(o,'reviews');
      else if(result&&chapter(q)&&!includeStudyDetails){
        const until=studied.get(chapter(q)),now=Math.floor(Date.now()/minute),tab=questionTab(q);
        if(q.kind==='past'&&until>now&&until<=now+60){
          inc(tab,'justRead');
          inc(bucket(row(),'justRead',topic(q)||'unknown'),cal.hour+'-'+result);
        }else inc(tab,(until==null?'before':'after')+(result==='right'?'Right':'Wrong'));
      }
    }
    let focus=[],lastVisible;
    function resetSections(){focus=[];lastVisible=null}
    const sequences=new Map();
    function numberRuns(){
      if(!meta.read)return;
      const runs=new Map();
      for(const mark of document.querySelectorAll('#copy [data-mark-key][data-point]')){
        const p=mark.closest('p,li,td,th');if(p)incRun(p);
      }
      function incRun(p){runs.set(p,(runs.get(p)||0)+1);}
      for(const [p,n] of runs){
        if(n<3)continue;
        const place=window.HazzardSections?.headingFor(p)||'Opening';
        const unit=p.dataset.unit||p.querySelector('[data-unit]')?.dataset.unit;
        const key=meta.read+'|'+place+'|'+(unit||'');
        if(sequences.get(key)===n)continue;
        sequences.set(key,n);step('list',meta.read,place,n,unit);
        const r=bucket(reading(),'h',place);
        r.numbered=Math.max(r.numbered||0,n);
      }
    }
    function sections(){
      if(!meta.read||!active)return;
      const view=window.HazzardSections?.visible();
      if(!view||!view.rows.length)return;
      const {rows,top,bottom}=view;
      tick();numberRuns();
      const first=Math.max(0,rows.findLastIndex(r=>r.top<=top));
      let end=first;
      const visible=[];
      // Rows skipped in one swipe have zero dwell, not an invented read.
      if(lastVisible?.rows===rows&&first>lastVisible.end){
        for(let j=lastVisible.end;j<first;j++){
          const h=rows[j].row.title;
          if(h)inc(bucket(reading(),'h',h),'skip');
        }
      }
      while(end<rows.length&&rows[end].top<bottom){
        const {row:{title},top:y}=rows[end++];
        const height=Math.min(rows[end]?.top??bottom,bottom)-Math.max(y,top);
        if(!title||height<=0)continue;
        visible.push({title,height});
        if(!focus.some(f=>f.title===title))inc(bucket(reading(),'h',title),'n');
      }
      const height=visible.reduce((s,r)=>s+r.height,0);
      focus=visible.map(r=>({title:r.title,share:r.height/height}));
      lastVisible={rows,first,end};
    }
    let marked=0;
    function mark({ch,tab,h,topic:tag,c,add,remove,note,bookmark}){
      const [id,mode]=meta.read?.split('/')||[];
      const place={ch:ch||id||chapter(meta.q),tab:tab||mode||(meta.q?'Questions':null),
        h:h||focus[0]?.title||null,topic:tag??topic(meta.q),
        c:c==='green'?'underline':['yellow','blue','pink','purple'].includes(c)?c:null};
      const values={add,remove,note,bookmark};
      const list=row().marks||=[];
      let entry=list.find(r=>Object.keys(place).every(k=>place[k]===r[k]));
      if(!entry){entry=place;list.push(entry)}
      for(const [k,n] of Object.entries(values))if(Number.isSafeInteger(n)&&n>0){
        marked++;inc(entry,k,n);step('mark',k,(place.ch||'')+'/'+(place.tab||''),place.h||'');
      }
    }
    function opened(ch,type,title){
      const list=row().opened||=[];
      ch=ch||meta.read?.split('/')[0]||chapter(meta.q);
      title=title||(type==='figure'&&meta.q?'Question picture':null);
      const entry=list.find(r=>r.ch===ch&&r.title===title&&r.type===type);
      if(entry)entry.n++;else list.push({ch,type,title,n:1});
      step('opened',type,ch||'',title||'');
      if(type==='table')tableOpen(ch,title);
    }
    // Watch only the current viewer. Its contents can switch between
    // Summary and Book without closing the dialog.
    let table;
    function tableOpen(ch,title){
      requestAnimationFrame(()=>{
        const dialog=document.querySelector('#tableViewer[open]');
        if(!dialog)return;
        const stage=dialog.lastElementChild;
        const source=()=>dialog.querySelector('.table-versions [aria-pressed=true]')?.dataset.source;
        const metric=key=>{
          const list=row().tables||=[];
          const layout=dialog.dataset.layout==='cards'?'cards':'grid';
          const view=source()==='book'?'Book':source()==='summary'?'Summary':meta.read?.split('/')[1]||'Questions';
          let data=list.find(e=>e.ch===ch&&e.title===title&&e.layout===layout&&e.view===view);
          if(!data)list.push(data={ch,title,layout,view});
          inc(data,key);
        };
        if(table?.dialog===dialog)return;
        const start=performance.now(),events=new AbortController(),opts={signal:events.signal,passive:true};
        let x=stage.scrollLeft,swiped=false,dragging=false;
        table={dialog};
        metric('opens');
        stage.addEventListener('touchstart',()=>{x=stage.scrollLeft;dragging=true;},opts);
        stage.addEventListener('scroll',()=>{
          if(dragging&&!swiped&&Math.abs(stage.scrollLeft-x)>12){metric('sideways');swiped=true;}
        },opts);
        dialog.addEventListener('click',e=>{
          if(e.target.closest('button[data-layout],button[data-source]'))metric('chosen');
        },opts);
        dialog.addEventListener('close',()=>{
          if(performance.now()-start<5000)metric('closedWithin5s');
          events.abort();table=null;
        },opts);
      });
    }
    document.addEventListener('change',event=>{
      const el=event.target;
      if(active&&el.id==='notebookColour'&&['','yellow','blue','green','pink','purple'].includes(el.value))
        step('filter','notebook colour',el.value==='green'?'underline':el.value||'all');
      if(meta.read&&el.matches?.('[data-read-toggle]')&&el.checked)inc(reading(),'read');
    });
    const track={
      answerClock,trackAttempt,mark,opened,sections,gradedTopic,chapter,headingFor:node=>window.HazzardSections?.headingFor(node),
      screen,chosen:chosenNow,grades,
      step,marked:()=>marked,
      disclosure(key,act){inc(bucket(row(),'disclosures',key),act);},
      answer(first,outcome=first){
        chosenNow();answeredAt=performance.now();
        if(newAnswer){
          const {id,token,choice}=newAnswer;
          step('answer',id,token,choice,Number(!!first),outcome==='right'?'c':'w');
          if(meta.token&&id===meta.q?.id)frameAttempts.set(meta.token,{id,token,ms:0,opened:false});
          newAnswer=null;
        }
        gradedTopic(meta.q,outcome,!first);
        grades(meta.kind,meta.source,1,Number(first==='right'),Number(first==='wrong'),Number(outcome==='right'),Number(outcome==='wrong'));
      },
      count(key,n=1){
        if(meta.kind)inc(questions(),key,n);
        else if(meta.read)inc(reading(),key,n);
      },
      // Once for each answer, not again when the reader looks back.
      strip(key){if(key==='stripTap'||performance.now()-answeredAt<3000)track.count(key);},
      exposure(visible){tick();watching=visible;},
      piece(at){tick();piece=at;},
      quarter(n){
        if(meta.phase==='explanation'){watching=true;depth=Math.max(depth,n);}
        if(meta.read){const r=reading();r.p=Math.max(r.p||0,n)}
      },
      startSearch(box,text){
        tick();lookedAgain();
        const prev=searches.get(box);
        const continuation=prev?.text&&!prev.hit&&studyTime-prev.start<minute&&text.trim().startsWith(prev.text);
        // A page that was opened and read answered its search.
        if(!continuation&&previousSearch&&studyTime-previousSearch.start<minute&&!found(previousSearch)&&!(studyTime-previousSearch.hitAt>=10000))checkSearch(previousSearch);
        searches.set(box,continuation?{...prev,done:false}:{box,start:studyTime,key:Date.now()});
      },
      search(box,letters,empty,text,none){
        tick();
        const s=searches.get(box)||{box,start:studyTime};
        if(s.done)return;
        const x=bucket(row(),'x',box);
        if(s.text){
          if(s.empty)inc(x,'miss',-1);
          if(s.checked)inc(x,'check',-1);
          if(s.empty===null)inc(x,'unknown',-1);
          if(s.none){
            // A paused prefix and its completion are one search, even
            // across a checkpoint. Do not keep the prefix of a hit.
            if(data.lost?.at(-1)?.[1]===box)data.lost.pop();
            else (data.replaceMiss||=[]).push(box);
          }
        }else inc(x,'n');
        inc(x,'l',letters-(s.letters||0));
        s.text=text.trim().slice(0,300);s.letters=letters;s.empty=empty;s.checked=false;
        step('search',s.key||Date.now(),box,s.text,empty);
        if(empty===true){inc(x,'miss');checkSearch(s);}
        // Partial results count as a miss, but they did find something.
        s.none=empty===true&&none&&!!s.text;
        if(s.none)data.lost=[...(data.lost||[]),[cal.d,box,s.text.slice(0,60)]].slice(-50);
        if(empty===null)inc(x,'unknown');
        s.done=true;previousSearch=s;searches.set(box,s);
      },
      hit(box,destination){
        tick();
        const s=searches.get(box);if(!s?.done||s.hit)return;
        const x=bucket(row(),'x',box);
        step('result',s.key,String(destination).slice(0,80));arrive('search',s);arrival.pending=true;
        inc(x,'hit');inc(x,'t',studyTime-s.start);s.hit=true;s.hitAt=studyTime;
      },
      end(step){if(name)inc(bucket(row(),'end',name),step)}
    };

    // Rows contain counters, duration histograms and high-water marks. A transaction
    // adds this window's delta to the latest row, never a previously read snapshot.
    function merge(to,delta,group){
      for(const [k,v] of Object.entries(delta)){
        if(!group&&k==='d')continue;
        if(!group&&k==='path'){
          if(includeStudyDetails&&!to.d.startsWith('W')){
            const path=to.path||=[];
            for(const event of v){
              if(event[1]==='reason'&&path.at(-1)?.[1]==='reason'&&path.at(-1)[3]===event[3])path.pop();
              path.push(event);
            }
            if(path.length>DAY_STEPS){inc(to,'omittedSteps',path.length-DAY_STEPS);path.splice(0,path.length-DAY_STEPS);}
          }
          continue;
        }
        if(!group&&(k==='marks'||k==='opened'||k==='tables')){
          const list=to[k]||=[];
          const fields=k==='marks'?['ch','tab','h','topic','c']:k==='tables'?['ch','title','view','layout']:['ch','type','title'];
          for(const entry of v){
            const match=list.find(x=>fields.every(f=>x[f]===entry[f]));
            if(match){for(const [key,n] of Object.entries(entry))if(!fields.includes(key))inc(match,key,n)}
            else list.push({...entry});
          }
          continue;
        }
        if(k==='i'&&Array.isArray(v))(to.i||=[]).push(...v);
        else if(typeof v==='object')merge(Object.hasOwn(to,k)?to[k]:(to[k]=Object.create(null)),v,group||k);
        else if((group==='r'&&(k==='p'||k==='numbered'))||(group==='s'&&k==='slowestMs'))to[k]=Math.max(to[k]||0,v);
        else inc(to,k,v);
      }
    }
    function add(saved,batch,today){
      const db=saved||{days:{},omitted:0};
      if(batch.receipt){
        // A page that vanished before commit can return through this tab
        // after another window has already folded its pending counters.
        if(db.receipts?.includes(batch.receipt))return db;
        // A closed window's copy can wait on the phone longer than 63 further batches: its receipt stays as long as it waits.
        const old=db.receipts||[],waits=old.length>63?waitingText():'';
        db.receipts=[...old.filter((id,i)=>i>=old.length-63||waits.includes(id)),batch.receipt];
      }
      if(batch.left&&db.foreground===batch.left)delete db.foreground;
      updateCutoffs(db,batch);
      const get=d=>db.days[d]||={d};
      for(const r of Object.values(batch.days))merge(get(r.d),r);
      for(const {d,start,stop,i} of batch.sits){
        const prev=db.tail,prior=prev&&db.days[prev.d]?.i?.at(-1);
        if(prior&&start-prev.stop<gap&&stop-prev.start>=0){
          if(prior[8]==null&&i[8]!=null){
            prior[8]=seconds(prior[1])+i[8];prior[9]=i[9];
          }
          prior[7]=(prior[7]||0)+i[7];
          prior[1]+=i[1];prior[2]+=i[2];
          prior[3]=[...new Set([...prior[3],...i[3]])].sort();
          if(stop>=prev.stop)prior.splice(4,3,...i.slice(4,7));
          prev.start=Math.min(prev.start,start);prev.stop=Math.max(prev.stop,stop);
        }else{
          (get(d).i||=[]).push(i.slice());
          db.tail={d,start,stop};
        }
      }
      for(const box of batch.replaceMiss||[])if(db.lost?.at(-1)?.[1]===box)db.lost.pop();
      if(batch.lost)db.lost=[...(db.lost||[]),...batch.lost].slice(-50);
      if(db.lost)db.lost=db.lost.filter(([d])=>Date.parse(today)-Date.parse(d)<90*day);
      // Keep 90 local dates. Fold older dates into Monday weeks. Do not expire
      // a notebook year's diagnostics just because one boot claims a far future date.
      const now=Date.parse(today),dates=Object.keys(db.days).sort();
      for(const d of dates){
        const ms=Date.parse(d.replace(/^W/,'')),age=(now-ms)/day;
        if(age>3660||!Number.isFinite(age))continue;
        if(age>=(d.startsWith('W')?371:365))delete db.days[d];
        else if(age>=90&&!d.startsWith('W')){
          const monday=ms-((new Date(ms).getUTCDay()+6)%7)*day;
          merge(get('W'+new Date(monday).toISOString().slice(0,10)),whole(db.days[d]));
          delete db.days[d];
        }
      }
      const keys=Object.keys(db.days).sort((a,b)=>a.replace(/^W/,'').localeCompare(b.replace(/^W/,'')));
      // The local hard bound covers even a clock that repeatedly jumps to the future.
      while(keys.length>144){delete db.days[keys.shift()];db.omitted++}
      return db;
    }
    // Drop earlier preview traces before merging, replaying a closing tab
    // or exporting. Keep the old reader's counts, timings and failed lookups.
    function restrict(record){
      if(!record||includeStudyDetails)return;
      for(const r of Object.values(record.days)){
        if(r.path){delete r.path;delete r.omittedSteps;delete record.lost;}
        for(const item of r.opened||[])if(item.type==='figure'&&/^Question (mcq-|pq-)/.test(item.title))item.title='Question picture';
        for(const item of r.marks||[])delete item.words;
        for(const i of r.i||[])if(Array.isArray(i[3]))i[3].sort();
      }
      for(const part of record.sits||[])if(Array.isArray(part.i?.[3]))part.i[3].sort();
    }
    function fold(rows){
      for(const r of rows)restrict(r);
      let saved=rows.find(r=>!r.sits);
      for(const batch of rows)if(batch.sits)saved=add(saved,batch,cal.d);
      return saved;
    }
    // A transaction can die with its page: WebKit cancels it when the document is replaced, and Android when Back closes
    // the installed app. Keep the counts that are not in the log yet in localStorage, which outlives both, a few batches
    // of each window at most, until their transaction (or their replay at a later start) is through.
    const pendingKey='hazzard-usage-pending',ownPending=pendingKey+':'+crypto.randomUUID(),unsettled=new Map();
    function waitingText(){
      try{return Object.keys(localStorage).filter(key=>key.startsWith(pendingKey)).map(key=>localStorage.getItem(key)).join('');}catch{return '';}
    }
    function savePending(){
      try{
        const raw=unsettled.size?JSON.stringify([...unsettled.values()]):'';
        if(raw&&raw.length<60000)localStorage.setItem(ownPending,raw);else localStorage.removeItem(ownPending);
      }catch{} // The notebook comes first.
    }
    function keepPending(batch){
      unsettled.set(batch.receipt,batch);
      while(unsettled.size>6)unsettled.delete(unsettled.keys().next().value);
      savePending();
    }
    function forgetPending(receipt){if(unsettled.delete(receipt))savePending();}
    // What earlier windows left behind: [where it stands, its text, its batches].
    function leftPending(){
      const found=[];
      for(const box of [localStorage,sessionStorage])try{
        for(const key of Object.keys(box)){
          if(!key.startsWith(pendingKey)||key===ownPending)continue;
          const raw=box.getItem(key);let list=[];
          try{list=[JSON.parse(raw)].flat().filter(b=>b?.receipt&&Array.isArray(b.sits)&&b.days);}catch{}
          for(const batch of list)restrict(batch);
          found.push([box,key,raw,list]);
        }
      }catch{}
      return found;
    }
    function dropPending(found){
      // A window that is still open may have written its next batch in the meantime.
      for(const [box,key,raw] of found)try{if(box.getItem(key)===raw)box.removeItem(key);}catch{}
    }
    // A full phone can throw this database away and leave the notebook. A small marker beside the notebook knows how much
    // log there was, so the next save says that it is gone instead of going on from nothing in silence.
    const markKey='hazzard-usage-mark-v1';
    const readMark=()=>{try{return JSON.parse(localStorage.getItem(markKey))||{};}catch{return {};}};
    const writeMark=mark=>{try{localStorage.setItem(markKey,JSON.stringify(mark));}catch{}};
    let roomDay=readMark().room;
    // A phone that dies in the middle of a write can leave the joined log unreadable for good. Nothing could be added to it
    // then, and nobody would know. Once that has gone on for a minute the record is given up: the rows beside it go on, and
    // the marker says how much is lost. A passing trouble never costs the log.
    async function join(work){
      try{return await H.usage('merge',work);}
      catch(error){
        if(!HazzardUnreadable(error))throw error;
        const mark=readMark(),now=Date.now();
        if(!(mark.unreadable<=now)){writeMark({...mark,unreadable:now});throw error;}
        if(now-mark.unreadable<60000)throw error;
        await H.usage('mend');
        return H.usage('merge',work);
      }
    }
    // When the screen got its present width and height, also across starts.
    function sizedAt(){
      const mark=readMark(),size=innerWidth+' '+innerHeight;
      if(mark.size!==size){Object.assign(mark,{size,sizedAt:Date.now()});writeMark(mark);}
      return mark.sizedAt||0;
    }
    function merged(work){
      let mark,gone;
      return join(rows=>{
        const db=work(rows);gone=null;
        if(!db.id){
          db.id=crypto.randomUUID();
          gone=readMark();
          if(gone?.steps||gone?.days)db.gone=[...(db.gone||[]),{d:gone.d,days:gone.days,steps:gone.steps,found:cal.d}].slice(-5);else gone=null;
        }
        const parts=Object.values(db.days).flatMap(r=>[r,...r.from||[]]);
        mark={d:cal.d,days:Object.keys(db.days).length,steps:parts.reduce((n,r)=>n+(r.path?.length||0)+(r.omittedSteps||0),0),room:roomDay};
        return db;
      }).then(()=>{
        const {size,sizedAt}=readMark();
        writeMark({...mark,size,sizedAt});
        if(gone)step('log lost',gone.days,gone.steps,gone.d);
      });
    }
    const pending=leftPending();
    merged(rows=>{
      const db=fold(rows)||{days:{},omitted:0};
      for(const [,,,list] of pending)for(const batch of list)add(db,batch,cal.d);
      updateCutoffs(db);
      for(const [ch,until] of Object.entries(db.recentStudy||{})){
        if(!studied.has(ch))studied.set(ch,until);
      }
      for(const r of Object.values(db.days).flatMap(r=>[r,...r.from||[]]))for(const [place,reading] of Object.entries(r.r||{})){
        const ch=place.split('/')[0];
        if(reading.studied&&!studied.has(ch))studied.set(ch,0);
      }
      return db;
    }).then(()=>dropPending(pending)).catch(()=>{});

    function flush(leaving=false){
      if(!data.sits.length&&!Object.keys(data.days).length)return;
      const batch=data,append=()=>H.usage('append',batch);
      batch.receipt=crypto.randomUUID();
      // Said goodbye: the next start is no restart after a crash.
      if(leaving)batch.left=runId;
      data=local();part=null;writeAt=at;
      keepPending(batch);
      (active?merged(rows=>add(fold(rows),batch,cal.d)).catch(append):append()).then(()=>forgetPending(batch.receipt)).catch(()=>{});
      if(active)start();
    }
    function activity(scroll=false){
      if(document.hidden)return;
      if(!active&&!scroll&&document.hasFocus())resume();
      if(!active)return;
      tick(true);
      // An idle reader can continue in place without changing route.
      // The first interaction is on that visible page.
      if(returnTo)returned(name,meta);
      if(at-writeAt>=10000){saveExposure();flush();}
    }
    for(const event of ['offline','online'])addEventListener(event,()=>{
      tick();online=navigator.onLine;step(event);
    });
    function pause(){
      if(!active)return;
      clearTimeout(checkpoint);checkpoint=null;
      tick();watchingTap?.stop();active=false;
    }
    let away=false,began=false;
    function hide(event){
      pause();leave();saveExposure();watching=false;
      // A refresh, an update or the guide ends this page while it is still in front of him.
      if(!away){away=true;step(event?.type==='pagehide'&&!document.hidden?'left page':'left app');}
      flush(true);
    }
    function resume(){
      if(document.hidden||active||!document.hasFocus())return;
      tick(true);active=true;if(away){away=false;step('came back');}
      running();start();schedule();channel?.postMessage('active');
      requestAnimationFrame(()=>{window.HazzardDebug?.study?.refresh();window.HazzardDebug?.study?.scroll();});
    }
    // This records an interruption, not a diagnosis of its cause. A background
    // close or a normal update ends the visit before the next launch.
    const leftKey='hazzard-visit-left';
    const inGuide=location.pathname.endsWith('/guide.html');
    let firstLaunch=true,fromGuide=false;
    try{
      // A refresh, an update and a link to another page say goodbye first.
      const [at,page]=(sessionStorage.getItem(leftKey)||'').split(' '),left=Number(at);sessionStorage.removeItem(leftKey);
      fromGuide=!inGuide&&page==='guide';
      if(left&&Date.now()-left<60000)firstLaunch=false;
    }catch{}
    addEventListener('pagehide',()=>{try{sessionStorage.setItem(leftKey,Date.now()+(inGuide?' guide':''));}catch{}});
    const runId=crypto.randomUUID();
    function running(){
      if(!matchMedia('(display-mode: standalone)').matches)return;
      const start=firstLaunch;firstLaunch=false;
      let interrupted=false;
      merged(rows=>{
        const db=fold(rows)||{days:{},omitted:0};
        interrupted=start&&!!db.foreground;
        db.foreground=runId;
        return db;
      }).then(async()=>{
        if(!interrupted)return;
        if(document.readyState!=='complete')await new Promise(done=>addEventListener('load',done,{once:true}));
        await window.HazzardStorage?.ready;
        const recovered=window.HazzardStorage?.status?.answersRecovered||0;
        inc(row(),'interruptions');inc(row(),'recovered',recovered);
        step('restart',recovered);
      }).catch(()=>{});
    }
    if(!document.hidden)running();
    addEventListener('blur',pause);
    addEventListener('focus',resume);
    addEventListener('pagehide',hide);
    addEventListener('pageshow',resume);
    document.addEventListener('visibilitychange',()=>document.hidden?hide():resume());
    function reset(){
      unsettled.clear();savePending();dropPending(leftPending());studied.clear();previousSearch=null;
      frameAttempts=new WeakMap();frameTimes=new WeakMap();attempt=arrival=returnTo=recentReturn=null;started=watching=false;sitting=taps=0;
      data=local();part=visit=from=null;phaseTime=depth=studyTime=0;chosen=false;searches.clear();
      at=last=writeAt=performance.now();wall=Date.now();cal=date(wall);
    }
    try{
      channel=new BroadcastChannel('hazzard-diagnostics');
      channel.onmessage=e=>{
        if(e.data==='clear')reset();
        if(e.data==='active')pause();
      };
      if(active)channel.postMessage('active');
    }catch{}
    // A saved file holds the log as describe() shows it, in seconds. What another device logged on a day stands
    // beside this device's own part of it, so that a later copy of the same day takes the place of the earlier one.
    // Nothing is counted twice, and no step that is here is ever dropped.
    async function adopt(file){
      if(!includeStudyDetails||!Array.isArray(file?.days))return 0;
      const ms=(o,...keys)=>{for(const k of keys)if(Number.isFinite(o?.[k]))o[k]*=1000;};
      const rows=structuredClone(file.days).filter(r=>/^W?\d{4}-\d\d-\d\d$/.test(r?.d));
      for(const r of rows){
        delete r.from;r.path||=[];
        for(const o of Object.values(r.s||{})){ms(o,'t','z');delete o.m;delete o.h;}
        for(const group of [r.r,r.x,r.topics])for(const o of Object.values(group||{})){
          ms(o,'t','e');for(const h of Object.values(o.h||{}))ms(h,'t');
        }
        for(const i of r.i||[])ms(i,1,7);
      }
      const step=x=>x[1]==='reason'?x.slice(1,4).join():String(x);
      const steps=parts=>parts.reduce((n,p)=>n+(p.path||[]).length,0);
      const spent=parts=>parts.flatMap(p=>Object.values(p.s||{})).reduce((n,o)=>n+(o.t||0),0);
      let added=0;
      await merged(saved=>{
        const db=fold(saved)||{days:{},omitted:0};added=0;
        for(const r of rows){
          const own=db.days[r.d];
          if(!own){db.days[r.d]={d:r.d,from:[r]};added++;continue;}
          const inFile=new Set(r.path.map(step)),has=x=>inFile.has(step(x));
          const met=[own,...own.from||[]].filter(p=>p.path?.some(has));
          if(!r.path.length)continue;
          if(!met.length)own.from=[...own.from||[],r];
          else if(met.every(p=>p.path.every(has))){
            if(r.path.length<=steps(met)&&spent([r])<=spent(met)+5000)continue;
            const from=[...(own.from||[]).filter(p=>!met.includes(p)),r];
            if(met.includes(own))db.days[r.d]={d:r.d,from};else own.from=from;
          }else{
            const here=new Set([own,...own.from||[]].flatMap(p=>(p.path||[]).map(step))),fresh=r.path.filter(x=>!here.has(step(x)));
            if(!fresh.length)continue;
            own.path=[...own.path||[],...fresh].sort((a,b)=>a[0]-b[0]);
          }
          added++;
        }
        return db;
      });
      return added;
    }
    function whole(r){
      if(!r.from)return r;
      for(const part of r.from)merge(r,part);
      delete r.from;r.path?.sort((a,b)=>a[0]-b[0]);
      return r;
    }
    async function clear(){
      try{
        await H.usage('clear');
        try{localStorage.removeItem(markKey);}catch{}
        reset();channel?.postMessage('clear');return true;
      }catch{return false}
    }
    function describe(r){
      // A background tab can commit an older batch after a newer tab. Sort only the copy being read.
      if(r.path)r.path.sort((a,b)=>a[0]-b[0]);
      for(const o of Object.values(r.s||{})){
        o.t=seconds(o.t||0);
        if(o.z)o.z=seconds(o.z);
        if(o.f)o.f=Object.fromEntries(Object.entries(o.f).filter(([name])=>name!=='Home').sort((a,b)=>b[1]-a[1]).slice(0,5));
        const values=Object.keys(o.v||{}).map(Number).sort((a,b)=>a-b);
        const count=Object.values(o.v||{}).reduce((a,b)=>a+b,0);
        const middle=k=>{let n=0;return values.find(v=>(n+=o.v[v])>=k)};
        o.m=count?(middle(Math.floor((count+1)/2))+middle(Math.ceil((count+1)/2)))/2:null;
        o.h=values.at(-1)??null;
        delete o.v;
      }
      for(const group of [r.r,r.x,r.topics])for(const o of Object.values(group||{})){
        if(o.t!=null)o.t=seconds(o.t);
        if(o.e!=null)o.e=seconds(o.e);
        for(const h of Object.values(o.h||{}))h.t=seconds(h.t||0);
      }
      for(const i of r.i||[]){i[1]=seconds(i[1]);if(i[7]!=null)i[7]=seconds(i[7]);}
      return r;
    }
    async function report(){
      try{
        tick();
        saveExposure();await exposureWrite;
        const snapshot=structuredClone(data);
        const db=add(fold(await H.usage('read')),snapshot,cal.d);
        const latest=db.tail&&db.days[db.tail.d]?.i?.at(-1);
        if(latest&&wall-db.tail.stop>=0&&wall-db.tail.stop<gap)latest[6]='open';
        const days=Object.values(db.days).map(whole).sort((a,b)=>a.d.replace(/^W/,'').localeCompare(b.d.replace(/^W/,''))).map(describe);
        return {today:cal.d,known:[...new Set(controls.map(c=>c[1]))],days,omitted:db.omitted,lost:db.lost||[],gone:db.gone||[]};
      }catch{return null}
    }
    // Only fixed selectors can name a missed target. Never derive a name from HTML,
    // a user-edited note, the contents of a link, or the ID of a question.
    const names=['Answer choice','Question text','Answer explanation','Answer result','Question','Question topic',
      'Question toolbar','Question page','Table title','Table','Table rows','Study section',
      'Memory hook','Key numbers','Chapter tabs','Notebook entry','Chapter row','Card actions',
      'Practice set','Settings row','Flashcard','Medicine row','Reader notice','Chapter header','Bottom tabs',
      'Question area','Marking tools','Reading area','Side panel','Home','Chapter list'];
    // First of all what lies over a page.
    names.unshift('Back to question','Answer strip','Question note','Highlight menu','Numbering strip');
    const owners=['.mcq-choice','.mcq-stem','.mcq-explanation','.mcq-feedback','.mcq-question','.mcq-topic',
      '.mcq-toolbar','.mcq-page','.reading-table-title','.reading-table-frame','.reading-table','.study-block',
      '.memory-hook','.key-numbers','.chapter-switch','.notebook-row','.chapter-row','.card-actions',
      '.practice-card','.settings-row','.flashcard','.drug-row','#readerNotice','#chapterHeader','#appTabs',
      '#mcqViewport','#markBar','#readerScroll','#panel','#desk','#library'];
    owners.unshift('.exam-return','.answer-strip','.note-sheet-open','#highlightEditor','#numberHint');
    const target=owners.join(',');
    const placeOf=node=>{const owner=node?.closest?.(target);return names[owners.findIndex(s=>owner?.matches(s))];};
    let closingAt=-Infinity,clicked,clickedAt=-Infinity,backAt=-Infinity,headerAt=-Infinity,tapAt,waiting;
    function back(now){
      step('back',name);if(now-backAt<=3000)fault('back twice');
      backAt=now;
    }
    addEventListener('popstate',e=>{
      const now=performance.now(),idx=e.state?.hazzardTrail?.index;
      if(now-closingAt>1200&&now-headerAt>600&&idx<window.HazzardRouter?.trail?.().cursor)back(now);
    },true);
    // Count an apparently unresponsive navigation control only if the
    // screen, route, focus, scroll position and control state all stayed put.
    let watchingTap;
    function expectChange(el,label){
      watchingTap?.stop();
      if(!el.matches('button,a[href],summary')||el.matches('[disabled],[aria-disabled=true],[aria-pressed=true],[aria-current=page],a[target],a[download]'))return;
      if(!['next question','previous question','question list','answer','question note','sections','table viewer','open medicine','close panel','close table','jump to section','reader control'].includes(label))return;
      const route=location.href,screen=name,activeElement=document.activeElement,scroll=el.closest('#readerScroll,#mcqViewport,dialog');
      const y=scroll?.scrollTop||0;
      const observer=new MutationObserver(()=>stop());
      const timer=setTimeout(()=>{
        stop();
        if(active&&name===screen&&location.href===route&&el.isConnected&&document.activeElement===activeElement&&
          Math.abs((scroll?.scrollTop||0)-y)<2&&!el.disabled)fault('no visible change '+label);
      },1500);
      function stop(){clearTimeout(timer);observer.disconnect();watchingTap=null;}
      watchingTap={stop};
      observer.observe(el,{attributes:true,childList:true,subtree:true});
      observer.observe(document.body,{subtree:true,attributeFilter:['open','hidden','aria-expanded','aria-current','aria-pressed']});
    }
    // What a press does to a fold, a switch or a tick, and which printed section a jump goes to.
    function stateOf(el,label){
      // The name alone: the number of the section and its exam questions stand in the same row.
      if(['jump to section','guide section','weak topic'].includes(label))return (el.querySelector('bdi')||el).textContent.replace(/\s+/g,' ').trim().slice(0,80);
      if(el.matches('summary'))return el.parentElement.open?'close':'open';
      if(el.matches('input[type=checkbox]'))return el.checked?'on':'off';
      if(el.closest('#appTabs'))return;
      if(el.hasAttribute('aria-expanded'))return el.getAttribute('aria-expanded')==='true'?'close':'open';
      if(el.hasAttribute('aria-pressed')&&!el.closest('.choice-chips'))return el.getAttribute('aria-pressed')==='true'?'off':'on';
    }
    function tap(el,label,node,spot){
      activity();if(!active)return;
      taps++;
      if(label==='sections'||label==='jump to section')lookedAgain();
      if(el?.matches('a[href]')&&el.closest('.mcq-question,.sim-page')&&el.origin===location.origin&&
        /^(?:H?\d{1,3}s?|laws?|articles)$/.test(new URLSearchParams(el.search).get('chapter'))){
        const to=new URL(el.href).searchParams.get('chapter');
        if(attempt&&(/^(?:H?\d+s|laws|articles)$/.test(to)))attempt.opened=true;
        step('link',meta.q?.id||'',to);
        arrive('answer link');arrival.pending=true;
      }else if(label==='jump to section'){arrive('Sections');arrival.pending=true;}
      else if(label==='reading link'||label==='reading chapter'||label==='page link'){arrive('reading link');arrival.pending=true;}
      if(label==='font size')inc(bucket(row(),'sizes',name),['small','medium','large'].includes(el.dataset.size)?el.dataset.size:'other');
      if(!el){
        if(node.closest?.('#imageZoom,#tableViewer'))return;
        // A touch that only stops a moving page was no try at anything.
        if(rolling()){step('stopped scroll',name);return;}
        const place=placeOf(node);
        // Do not infer intent or copy text from the page. Keep the closest fixed control name sampled near the tap.
        const [x,y]=spot;
        let near='';
        for(const r of [10,22,34]){
          for(const [dx,dy] of [[0,-r],[0,r],[-r,0],[r,0]]){
            const [button,action]=controlFor(document.elementFromPoint(x+dx,y+dy));
            if(button){near=action;break;}
          }
          if(near)break;
        }
        fault('miss '+(place&&place!=='Side panel'?place:name||'Reader background'),[x,y,innerWidth,innerHeight,near]);
        return;
      }
      if(el.matches('.table-close,.zoom-close,.sheet-close,#closePanel,button[value=cancel]')||label.startsWith('close ')){
        closingAt=at;backAt=-Infinity;
      }
      inc(row().c||={},label);
      // Answers, crossed-out choices and links out of a question have steps of their own.
      if(!['answer','cross out','chapter from answer'].includes(label)){
        const o=el.dataset,chosen=o.size||o.themeChoice||o.font||(o.ink==='green'?'underline':o.ink)||o.mode||o.notebookMode||stateOf(el,label);
        if(o.size||o.themeChoice)requestAnimationFrame(display);
        step('tap',label,...(chosen?[chosen]:[]));
      }
      expectChange(el,label);
      if(clicked===el&&at-clickedAt<=600)fault('repeat '+label);
      clicked=el;clickedAt=tapAt=at;
      if(el.id==='navBack')back(headerAt=at);
    }
    // The tap that led to a question which he answered with Cancel did nothing.
    function declined(){
      const last=row().path?.at(-1),counts=row().c;
      if(last?.[1]!=='tap'){step('declined');return;}
      last.push('declined');
      if(counts?.[last[2]]>0)counts[last[2]]--;
    }
    const network=()=>navigator.connection?.type||navigator.connection?.effectiveType||'';
    navigator.connection?.addEventListener?.('change',()=>{const now=network();if(now!==net){net=now;step('network',now);}});
    let net=network();
    // Once a day: what the site takes on this phone, what the browser allows it, and the size of the notebook.
    function room(){
      if(roomDay===cal.d||!navigator.storage?.estimate)return;
      navigator.storage.estimate().then(async({usage,quota})=>{
        const kept=await navigator.storage.persisted?.();
        let notebook=0;
        for(let i=0;i<localStorage.length;i++){const key=localStorage.key(i);notebook+=key.length+localStorage.getItem(key).length;}
        roomDay=cal.d;
        writeMark({...readMark(),room:roomDay});
        step('storage',Math.round(usage/1e6),Math.round(quota/1e6),Math.round(notebook/1024),kept?'kept':'can be cleared');
      }).catch(()=>{});
    }
    function route(r){
      waiting={r,start:r.cold?0:r.start-tapAt<=1000?tapAt:null,logged:0};
      tapAt=null;clicked=null;
    }
    function settled(r){
      if(!active||!name||waiting?.r!==r)return;
      if(r.cold&&!began){began=true;
        if(fromGuide)step('came back','from the guide');
        else step('start',window.HazzardRelease?.version||'',performance.getEntriesByType('navigation')[0]?.type||'',
          document.wasDiscarded?'thrown away by the phone':'',network());
        (window.requestIdleCallback||setTimeout)(room);
      }
      if(waiting.start==null)return;
      const ms=r.start+r.settledMs-waiting.start;
      if(!waiting.sample&&ms>=0&&ms<minute){
        waiting.sample=true;
        // Only a wait he can feel is a line of the log.
        if(ms>1000)step('open',name,Math.round(ms));
        const o=screenRow();o.slowestMs=Math.max(o.slowestMs||0,Math.round(ms));
      }
      if(ms<=1000||ms>=minute)return;
      const o=screenRow();
      if(!waiting.logged){
        inc(o,'w');
        const assets=performance.getEntriesByType('resource').filter(e=>e.startTime>=r.start&&e.responseEnd<=r.start+r.settledMs)
          .sort((a,b)=>b.duration-a.duration);
        const path=assets[0]?.duration>500?H.pathOnly(assets[0].name):null;
        const step=path?.endsWith('.js')?'script download':path?.endsWith('.css')?'style download':
          path?.endsWith('.json')?'reading data':path?'media':r.firstRenderMs>1000?'opening screen':'layout';
        inc(bucket(row(),'waits',name),step||'loading');
      }
      inc(o,'z',ms-waiting.logged);waiting.logged=ms;
    }
    // Count visible trouble panels by role only. A hidden placeholder is not a failure.
    const alerts='[role=alert],#readerNotice,#highlightStorageStatus',shown=new WeakSet();
    let warnedAt=-Infinity;
    function notice(el){
      if(!el.isConnected||el.closest('[hidden]')||!el.hasChildNodes()){shown.delete(el);return}
      if(shown.has(el))return;
      shown.add(el);
      // The clock of a paper is no trouble, and each question draws its warning anew.
      if(el.matches('[data-sim-warning]')){if(performance.now()-warnedAt>gap)step('five minutes left');warnedAt=performance.now();return;}
      fault(el.matches('.mcq-recovery')?'recovery':el.matches('#readerNotice')?'notice':el.matches('#highlightStorageStatus')?'storage':'alert');
    }
    new MutationObserver(changes=>{
      for(const m of changes){
        if(m.target.matches?.(alerts))notice(m.target);
        for(const el of m.addedNodes)if(el.nodeType===1){
          if(el.matches(alerts))notice(el);
          else if(el.childElementCount)el.querySelectorAll(alerts).forEach(notice);
        }
      }
    }).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['hidden']});
    return {track,report,adopt,clear,tap,declined,activity,fault,route,settled,placeOf,sizedAt,screenName:()=>name};
  }
  // When the page last moved, and whether it still did as the finger came down.
  let movedAt=-Infinity,wasMoving=false;
  const rolling=()=>wasMoving;
  const usage=usageClock();
  // The picture toolbar handles a real touch itself and suppresses the native click after a pinch.
  document.addEventListener('touchend',e=>{
    if(!e.isTrusted||!e.defaultPrevented||!e.target.closest?.('#imageZoom .zoom-bar button'))return;
    const [el,label]=controlFor(e.target);
    if(el)usage.tap(el,label,e.target);
  },{passive:true});
  let fingers;
  const spread=e=>Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);
  document.addEventListener('touchstart',e=>{
    if(e.touches.length!==2){fingers=null;return;}
    const viewer=e.target.closest?.('#imageZoom .zoom-stage,#tableViewer[data-layout=grid] .table-scroll');
    fingers=viewer&&e.isTrusted?{start:spread(e),kind:viewer.closest('#imageZoom')?'figure':'table'}:null;
  },{passive:true,capture:true});
  // A swipe that moved nothing although the page could still go that way, and a hold on the text that marked nothing.
  let finger;
  const pages='#readerScroll,#mcqViewport,#statsViewport,#panel[open]>[data-pane],#library,#desk';
  const canGo=(el,up)=>el.scrollHeight>el.clientHeight+2&&/auto|scroll/.test(getComputedStyle(el).overflowY)&&
    (up?el.scrollTop+el.clientHeight<el.scrollHeight-2:el.scrollTop>2);
  function blockedSwipe(node,up){
    for(let el=node;el&&el!==document.body;el=el.parentElement)if(el.scrollHeight>el.clientHeight+2&&/auto|scroll/.test(getComputedStyle(el).overflowY))return canGo(el,up);
    if(document.querySelector('dialog:modal'))return false;
    return [...document.querySelectorAll(pages)].some(el=>el.getClientRects().length&&!el.closest('[hidden],[inert]')&&getComputedStyle(el).visibility!=='hidden'&&canGo(el,up));
  }
  // How far the finger stood from the words it marks: a thumb that only rests at the edge marks too.
  function beside(x,y){
    const c=document.caretPositionFromPoint?.(x,y);
    if(c?.offsetNode?.nodeType!==3||!c.offsetNode.length)return 0;
    const at=Math.min(c.offset,c.offsetNode.length-1),range=document.createRange();
    range.setStart(c.offsetNode,at);range.setEnd(c.offsetNode,at+1);
    const box=range.getBoundingClientRect();
    return Math.round(Math.hypot(Math.max(box.left-x,x-box.right,0),Math.max(box.top-y,y-box.bottom,0)));
  }
  document.addEventListener('touchstart',e=>{
    const t=e.touches[0];
    finger=e.isTrusted&&e.touches.length===1&&!e.target.closest?.('#fastScroll')&&!window.HazzardBusyReading?.()?
      {x:t.clientX,y:t.clientY,at:performance.now(),node:e.target}:null;
  },{passive:true,capture:true});
  document.addEventListener('touchend',e=>{
    const from=finger;finger=null;
    if(!from||!e.isTrusted||e.changedTouches.length!==1)return;
    const t=e.changedTouches[0],dx=t.clientX-from.x,dy=t.clientY-from.y,ms=performance.now()-from.at;
    // A control that is switched off gets no click: say that he touched it.
    const off=from.node.closest?.('button:disabled');
    if(off&&ms<700&&Math.hypot(dx,dy)<12){usage.track.step('tap',nameOf(off),'grey');return;}
    const swiped=Math.abs(dy)>=60&&Math.abs(dy)>2*Math.abs(dx)&&ms<1500&&movedAt<from.at&&blockedSwipe(from.node,dy<0);
    const text=from.node.closest?.('#copy,#cramBody,.mcq-explanation'),gap=ms>=450&&text?beside(from.x,from.y):0;
    const held=ms>=500&&Math.hypot(dx,dy)<12&&text&&!from.node.closest('a,button,summary,img,svg,input,[role=button]');
    if(!swiped&&!held&&gap<=16)return;
    const marks=usage.track.marked(),spot=[Math.round(from.x),Math.round(from.y),innerWidth,innerHeight,usage.placeOf(from.node)||''];
    // A stroke of the highlighter is neither: wait until a mark, a selection or its menu could show.
    setTimeout(()=>{
      if(usage.track.marked()!==marks){if(gap>16)usage.track.step('mark beside',spot[4],gap);}
      else if((swiped||held)&&!window.HazzardBusyReading?.())usage.fault(swiped?'swipe moved nothing':'hold marked nothing',spot);
    },900);
  },{passive:true,capture:true});
  document.addEventListener('cancel',e=>{if(e.target.matches?.('input[type=file]'))usage.track.step('no file chosen');},true);
  // From the finger to the next picture, as Chrome measures it. Only a wait he can feel is kept.
  let slowTouch;
  observe('event',e=>{
    if(!e.interactionId||e.duration<300||e.interactionId===slowTouch)return;
    slowTouch=e.interactionId;
    // Typing is slow by the letter and says nothing. A touch without a name counts from half a second on.
    if(/^(?:key|input|beforeinput|composition)/.test(e.name))return;
    const at=controlFor(e.target)[1]||usage.placeOf(e.target);
    if(at||e.duration>=500)usage.track.step('slow touch',at||usage.screenName()||'',round(e.duration));
  });
  document.addEventListener('touchmove',e=>{
    if(!fingers||!e.isTrusted||e.touches.length!==2)return;
    const delta=spread(e)-fingers.start;
    if(Math.abs(delta)<12)return;
    usage.track.step('pinch',fingers.kind,delta>0?'enlarge':'reduce');fingers=null;
  },{passive:true,capture:true});
  const ask=window.confirm;
  window.confirm=function(...args){
    const yes=ask.apply(this,args);
    if(!yes)try{usage.declined();}catch{}
    return yes;
  };
  const remember=type=>keep(events,{at:stamp(),type,...context()});
  let pressed,bubble=false;
  document.addEventListener('click',e=>{
    let [el,label]=controlFor(e.target);
    if(pressed?.[0]&&pressed[0]!==el&&!pressed[0].getClientRects().length&&performance.now()-pressed.at<1500)[el,label]=pressed;
    pressed=null;
    if(e.isTrusted&&!el&&bubble)usage.track.step('tap','close help');
    else if(e.isTrusted){
      usage.tap(el,label,e.target,[Math.round(e.clientX),Math.round(e.clientY)]);
      window.HazzardDebug?.study?.tap(el,label);
    }
    if(!el)return;
    action=label;
    remember('tap');
  },true);
  for(const type of ['pointerdown','wheel','keydown'])addEventListener(type,e=>{
    if(type==='pointerdown'){
      wasMoving=performance.now()-movedAt<120;
      bubble=!!document.querySelector('.tip-text:popover-open,#abbrTip:not([hidden])');
      pressed=Object.assign(controlFor(e.target),{at:performance.now()});
    }
    input++;if(e.isTrusted)usage.activity();
  },{capture:true,passive:true});
  addEventListener('scroll',()=>{
    movedAt=performance.now();usage.activity(true);window.HazzardDebug?.study?.scroll();
  },{capture:true,passive:true});
  addEventListener('popstate',()=>{action='back or forward';remember('history')},true);
  function begin(url){
    where=destination(url);
    current=keep(opens,{at:stamp(),...where,cold:first,start:first?0:performance.now(),firstRenderMs:null,settledMs:null,
      shifts:0,shiftScore:0,largestShift:0},20);
    usage.route(current);first=false;remember('open');
  }
  function ready(){
    const row=current;if(!row)return;
    requestAnimationFrame(()=>requestAnimationFrame(()=>{
      if(current!==row)return;
      row.firstRenderMs=round(performance.now()-row.start);
      // Wait for a quiet interval. Count the last changed frame, excluding the wait itself.
      row.settledMs=row.firstRenderMs;
      row.lastPaint=performance.now();
      row.input=input;usage.settled(row);
    }));
  }
  document.addEventListener('reader-route-ready',ready);
  const during=t=>opens.findLast(r=>r.start<=t);
  const shiftsSupported=observe('layout-shift',e=>{
    const r=during(e.startTime);if(!r)return;
    r.shifts++;r.largestShift=Math.max(r.largestShift,round(e.value*10000)/10000);
    if(!e.hadRecentInput)r.shiftScore=round((r.shiftScore+e.value)*10000)/10000;
    if(r.input===input&&e.startTime>r.lastPaint&&e.startTime-r.lastPaint<=1000){
      r.lastPaint=e.startTime;r.settledMs=round(e.startTime-r.start);usage.settled(r);
    }
  });
  const pending=new WeakMap();
  let sizedAt=0;
  new MutationObserver(()=>{sizedAt=Date.now();}).observe(document.documentElement,{attributeFilter:['data-text-size']});
  function expectScroll(el,wanted,place,kept){
    // A place kept at another text size, or on a screen of another height, lands elsewhere by right.
    if(!el||!Number.isFinite(wanted)||kept<Math.max(sizedAt,usage.sizedAt()))return;
    const row=current,before=input;
    clearTimeout(pending.get(el));
    pending.set(el,setTimeout(()=>{
      if(row!==current||before!==input||!el.isConnected)return;
      const landed=round(el.scrollTop);
      // Shorter than it was when the place was kept: the end of the page is as near as it gets.
      if(Math.abs(landed-wanted)>3&&wanted<=el.scrollHeight-el.clientHeight){
        usage.fault('scroll did not land',[round(wanted),landed]);
        keep(restores,{at:stamp(),...where,place,wanted:round(wanted),landed},12);
      }
    },400));
  }
  for(const kind of ['longtask','long-animation-frame']){
    const stat={count:0,totalMs:0,worstMs:0};
    stat.supported=observe(kind,e=>{
      const ms=round(e.duration),r=during(e.startTime)||where;
      stat.count++;stat.totalMs+=ms;stat.worstMs=Math.max(stat.worstMs,ms);
      const s=e.scripts?.reduce((a,b)=>!a||a.duration<b.duration?b:a,null);
      const entry={at:new Date(performance.timeOrigin+e.startTime).toISOString(),route:r.route,tab:r.tab,kind,ms,
        script:H.pathOnly(s?.sourceURL),position:round(s?.sourceCharPosition),scriptMs:round(s?.duration),layoutMs:round(s?.forcedStyleAndLayoutDuration)};
      keep(stalls,entry);
      if(!stat.worst||ms>stat.worst.ms)stat.worst=entry;
    });
    timing[kind]=stat;
  }
  function recent(){
    return {events:events.slice(),opens:opens.map(({start,input,lastPaint,...row})=>row),stalls:stalls.slice(),restores:restores.slice(),shiftsSupported};
  }
  const failed=[];
  function failedFetch(url,status){
    keep(failed,{at:stamp(),...where,path:H.pathOnly(url),status});
    if(!navigator.onLine){
      usage.fault('missing offline file');usage.track.step('offline failure',H.pathOnly(url));
    }
  }

  observe('resource',e=>{if(e.initiatorType!=='fetch'&&e.responseStatus>=400)failedFetch(e.name,e.responseStatus)});
  sw?.addEventListener('message',e=>{
    const d=e.data;
    if(d?.type==='HAZZARD_SW_ERROR'&&e.source?.scriptURL===new URL('sw.js',location.href).href&&d.path&&Number.isInteger(d.status))failedFetch(d.path,d.status);
  });
  const originalFetch=window.fetch;
  window.fetch=async function(input,...args){
    const url=input instanceof Request?input.url:input;
    try{const response=await originalFetch.call(this,input,...args);if(!response.ok)failedFetch(url,response.status);return response}
    catch(e){if(e?.name!=='AbortError')failedFetch(url,0);throw e}
  };
  for(const level of ['warn','error']){
    const original=console[level];
    console[level]=function(...args){H.error('console '+level,args.find(v=>v instanceof Error));return original.apply(this,args)};
  }
  addEventListener('error',e=>{
    const raw=e.filename||e.target?.currentSrc||e.target?.src||e.target?.href;
    H.error(e.target===window?'page':'resource',e.error||e,{path:raw?H.pathOnly(raw):null,line:e.lineno||null,column:e.colno||null});
  },true);
  addEventListener('unhandledrejection',e=>H.error('unhandled rejection',e.reason));
  // Preparing an export needs the storage and cache readers only when Settings opens it.
  window.HazzardDebug={
    begin,expectScroll,recent,step:usage.track.step,usage:usage.report,adoptUsage:usage.adopt,clearUsage:usage.clear,
    get includeStudyDetails(){return includeStudyDetails;},
    failure(type,row){
      const at=row?.frames?.[0]||row;
      usage.fault('error '+type,row?[row.source||'',row.message||'',(at?.path||'').split('/').pop()+(at?.line?':'+at.line:'')]:[]);
    },
    report:()=>({progress,performance:{...timing,...recent(),failedFetches:failed.slice()}}),
    clearSamples(){
      for(const a of [failed,events,opens,stalls,restores])a.length=0;
      for(const stat of Object.values(timing)){stat.count=stat.totalMs=stat.worstMs=0;delete stat.worst}
      current=null;action='clear';
    }
  };
  if(location.pathname.endsWith('/guide.html'))usage.track.screen('Guide');
  else window.HazzardDebug.study=usageObserver(usage.track);
})();
