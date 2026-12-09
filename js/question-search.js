/* Question search owns only transient browser-history state, never answer stores. */
window.HazzardQuestionSearch = (() => {
  const normalize = value => String(value).normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
  const formatSnippet = value => String(value || '').replace(/\(\.([א-ת])/gu,'($1').replace(/(^|[^א-ת])([בהוכלמש]{1,2})(\d+%|[A-Za-z]{3,})/gu,'$1$2 $3').replace(/\s+/g,' ').trim();
  const yieldSlice = () => new Promise(resolve => setTimeout(resolve, 0));
  let instance=0;
  function mount({host,getItems,openQuestion,allowAll=true}) {
    const screen=document.createElement('section');screen.hidden=true;screen.className='question-search';screen.setAttribute('aria-labelledby','questionSearchTitle');
    screen.innerHTML='<div class="question-search-heading"><h2 id="questionSearchTitle">Find questions</h2><button type="button" aria-label="Close question search">Back</button></div><input type="search" aria-label="Search question text" placeholder="Search question text" autocomplete="off" dir="auto"><label class="question-search-scope"><input type="checkbox"> All questions</label><p class="meta question-search-help"></p><p role="status"></p><div class="question-search-results"></div>';
    const titleId='questionSearchTitle-'+(++instance);screen.querySelector('h2').id=titleId;screen.setAttribute('aria-labelledby',titleId);
    host.after(screen);
    const input=screen.querySelector('input[type=search]'),all=screen.querySelector('input[type=checkbox]'),results=screen.querySelector('.question-search-results'),status=screen.querySelector('[role=status]');
    screen.querySelector('label').hidden=!allowAll;
    const kind=document.createElement('select');kind.setAttribute('aria-label','Question source');kind.hidden=!allowAll;
    for(const [id,label] of [['all','All'],['past','Past exams'],['practice','Book questions']])kind.add(new Option(label,id));
    screen.querySelector('.question-search-scope').after(kind);
    screen.querySelector('.question-search-help').textContent=allowAll?'Stem, options and explanation · current filters unless All questions is selected.':'Current paper only · stems and options. No explanations or answer keys.';
    const indexed=new Map();
    const batchSize=30,more=document.createElement('button');more.type='button';more.textContent='Show more results';
    let serial=0,restoring=false,timer,matches=[],shown=0;
    function remember(){if(!restoring&&history.state?.hazzardQuestionSearch)history.replaceState({...history.state,hazzardQuestionSearch:{query:input.value,all:all.checked,kind:kind.value,scroll:results.scrollTop,shown}},'');}
    function appendResults(limit){
      const frag=document.createDocumentFragment(),start=shown;
      for(const q of matches.slice(start,limit)){
        const button=document.createElement('button'),label=document.createElement('strong'),preview=document.createElement('span');button.type='button';
        label.textContent=q.label;preview.className='question-search-stem';preview.textContent=formatSnippet(q.stem);preview.dir='auto';if(q.label)button.append(label);button.append(preview);if(q.note){const note=document.createElement('span');note.textContent=q.note;button.append(note);}
        button.onclick=()=>{remember();input.blur();openQuestion(q.id,()=>{const next={...history.state,hazzardQuestionSearch:null};if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(location.href,next,false);else history.pushState(next,'');hide();},input.value.trim());};frag.append(button);
      }
      const first=frag.firstElementChild;shown=start+frag.childElementCount;
      more.remove();results.append(frag);if(shown<matches.length)results.append(more);
      return first;
    }
    more.onclick=()=>{const first=appendResults(shown+batchSize);first?.focus({preventScroll:true});remember();};
    async function render(scroll=0,limit=batchSize){
      clearTimeout(timer);
      const turn=++serial,query=HazzardSearchTerms.compile(input.value);matches=[];shown=0;results.replaceChildren();status.textContent=query.text?'Searching…':'Enter words to search.';
      if(!query.text)return;
      try{
        let sliceStart=performance.now();
        const pool=await getItems(allowAll&&all.checked,query.chapter),items=allowAll&&kind.value!=='all'?pool.filter(q=>q.kind===kind.value):pool;if(turn!==serial||screen.hidden)return;
        if(performance.now()-sliceStart>=8){await yieldSlice();if(turn!==serial||screen.hidden)return;sliceStart=performance.now();}
        if(query.chapter)matches=items;
        else{
          const ranked=[];
          for(const q of items){
            let cached=indexed.get(q.id);
            if(!cached||cached.original!==q.text){cached={original:q.text,compiled:HazzardSearchTerms.prepare(q.text)};indexed.set(q.id,cached);}
            const rank=query.rank(cached.compiled);if(Number.isFinite(rank))ranked.push({q,rank});
            if(performance.now()-sliceStart>=8){await yieldSlice();if(turn!==serial||screen.hidden)return;sliceStart=performance.now();}
          }
          if(performance.now()-sliceStart>=8){await yieldSlice();if(turn!==serial||screen.hidden)return;}
          const literal=ranked.some(row=>row.rank<3);
          matches=ranked.filter(row=>!literal||row.rank<3).sort((a,b)=>a.rank-b.rank).map(row=>row.q);
        }
        status.textContent=matches.length+' matching questions';
        appendResults(Math.max(batchSize,limit));
        // A visit saved before paging has a scroll offset but no displayed count.
        while(shown<matches.length&&results.scrollHeight-results.clientHeight<scroll)appendResults(shown+batchSize);
        results.scrollTop=scroll;
      }catch(error){if(turn===serial)status.textContent=error.message||'Question search unavailable. Try again.';}
    }
    function hide(){clearTimeout(timer);serial++;if(screen.hidden)return;const restore=screen.contains(document.activeElement);screen.hidden=true;host.hidden=false;if(restore)requestAnimationFrame(()=>{const t=document.getElementById('findToggle');if(t&&!t.closest('[hidden],[inert]'))t.focus({preventScroll:true});});}
    function restore(){
      const state=history.state?.hazzardQuestionSearch;
      if(!state){serial++;if(!screen.hidden)hide();return;}
      restoring=true;input.value=state.query||'';kind.value=state.kind||'all';all.checked=allowAll&&!!state.all;
      host.hidden=true;screen.hidden=false;const pending=render(state.scroll||0,state.shown||batchSize),turn=serial;pending.finally(()=>{if(turn===serial)restoring=false;});
    }
    function close(){if(history.state?.hazzardQuestionSearch)history.back();else hide();}
    input.addEventListener('input',()=>{clearTimeout(timer);serial++;restoring=false;shown=0;results.replaceChildren();remember();status.textContent=input.value.trim()?'Searching…':'Enter words to search.';timer=setTimeout(render,150);});all.addEventListener('change',()=>{restoring=false;shown=0;results.scrollTop=0;remember();render();});kind.addEventListener('change',()=>{shown=0;results.scrollTop=0;remember();render();});results.addEventListener('scroll',remember,{passive:true});
    screen.querySelector('button').onclick=close;screen.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close();}});
    addEventListener('popstate',restore);addEventListener('pageshow',restore);
    return {restore,dispose(){clearTimeout(timer);serial++;removeEventListener('popstate',restore);removeEventListener('pageshow',restore);screen.remove();},open(){if(!screen.hidden){close();return;}const next={...history.state,hazzardQuestionSearch:{query:input.value,all:all.checked,kind:kind.value,scroll:0}};if(window.HazzardRouter?.commitUI)HazzardRouter.commitUI(location.href,next,false);else history.pushState(next,'');restore();input.focus({preventScroll:true});}};
  }
  function land(host,query){
    const terms=[query.toLowerCase(),...query.toLowerCase().split(/\s+/)].filter(Boolean);
    for(const term of terms){
      for(const el of host.querySelectorAll('.mcq-stem,.mcq-option .mcq-mixed,.mcq-explanation p,.mcq-explanation li,.mcq-explanation td,.mcq-option-rationale')){
        if(el.closest('[hidden],.answer-source-original,.answer-option-original,.reading-source-former')||!el.textContent.toLowerCase().includes(term))continue;
        const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
        const nodes=[];let text='',node;
        while(node=walker.nextNode()){
          if(!HazzardChapterContent.isProseNode(node)){text+='\u0000';continue;}
          nodes.push([text.length,node]);text+=node.data;
        }
        const at=text.toLowerCase().indexOf(term),last=at+term.length-1;
        if(at<0)continue;
        const left=nodes.findLast(([offset])=>offset<=at),right=nodes.findLast(([offset])=>offset<=last);
        for(let fold=el.closest('details');fold;fold=fold.parentElement.closest('details'))fold.open=true;
        const range=document.createRange();range.setStart(left[1],at-left[0]);range.setEnd(right[1],last-right[0]+1);
        if(!HazzardChapterContent.isProseRange(range))continue;
        requestAnimationFrame(()=>{
          if(!el.isConnected)return;
          el.scrollIntoView({block:'center'});
          CSS.highlights?.set('page-find-current',new Highlight(range));
          setTimeout(()=>{if(CSS.highlights?.get('page-find-current')?.has(range))CSS.highlights.delete('page-find-current');},3500);
        });
        return true;
      }
    }
    return false;
  }
  return {mount,normalize,land};
})();
