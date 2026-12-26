/* Question search owns only transient browser-history state, never answer stores. */
window.HazzardQuestionSearch = (() => {
  const yieldSlice = () => new Promise(resolve => setTimeout(resolve, 0));
  let instance=0;
  function mount({host,getItems,openQuestion,allowAll=true}) {
    const screen=document.createElement('section');screen.hidden=true;screen.className='question-search';screen.setAttribute('aria-labelledby','questionSearchTitle');
    screen.innerHTML='<div class="question-search-heading"><h2 id="questionSearchTitle">Find questions</h2></div><input type="search" aria-label="Search question text" placeholder="Search question text"><select aria-label="Search in" hidden></select><p class="meta question-search-help"></p><p role="status"></p><div class="question-search-results"></div>';
    const titleId='questionSearchTitle-'+(++instance);screen.querySelector('h2').id=titleId;screen.setAttribute('aria-labelledby',titleId);
    host.after(screen);
    const input=screen.querySelector('input[type=search]'),scope=screen.querySelector('select'),results=screen.querySelector('.question-search-results'),status=screen.querySelector('[role=status]');
    for(const [id,label] of [['current','Current results'],['all','All questions'],['past','All past exams'],['practice','All practice questions']])scope.add(new Option(label,id));
    screen.querySelector('.question-search-help').textContent=allowAll?'Searches stems, options and explanations.':'Current paper only · stems and options. No explanations or answer keys.';
    const filters={unansweredOnly:false};
    const toggle=HazzardMCQ.unansweredToggle(filters,()=>{
      restoring=false;groups={};results.scrollTop=0;remember();render();
    });
    toggle.hidden=true;
    screen.querySelector('.question-search-heading').append(toggle);
    const indexed=new Map();
    let serial=0,restoring=false,timer,groups={};
    function remember(){if(!restoring&&history.state?.hazzardQuestionSearch)HazzardScreenResume.keep({hazzardQuestionSearch:{query:input.value,scope:scope.value,unansweredOnly:filters.unansweredOnly,scroll:results.scrollTop,outer:screen.scrollTop,groups}});}
    async function render(scroll=0,outer=0){
      clearTimeout(timer);timer=0;
      const turn=++serial;let query=HazzardSearchTerms.compile(input.value),matches=[];results.replaceChildren();status.textContent=query.text?'Searching…':'Enter words to search.';
      scope.hidden=!allowAll||!query.text;toggle.hidden=!query.text;
      if(!query.text)return;
      try{
        let sliceStart=performance.now();
        const problems=[];
        let layout='';
        while(true){
          const selected=allowAll?scope.value:'current',[pool]=await Promise.all([getItems(selected!=='current',query.chapter,message=>problems.push(message)),HazzardSearchTerms.ready()]);
          const items=['past','practice'].includes(selected)?pool.filter(q=>q.kind===selected):pool;
          if(turn!==serial||screen.hidden)return;
          // The medicines' names are in: a typed brand now stands for its medicine.
          query=HazzardSearchTerms.compile(layout||input.value);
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
            matches=HazzardSearchTerms.pick(ranked).map(row=>row.q);
          }
          matches=HazzardMCQ.pick('menu',{rows:matches,unansweredOnly:filters.unansweredOnly});
          if(matches.length||layout||problems.length)break;
          layout=HazzardSearchTerms.otherLayout(input.value);
          if(!layout)break;
          query=HazzardSearchTerms.compile(layout);
          if(!query.text)break;
        }
        const line=matches.length?matches.length+(matches.length===1?' matching question':' matching questions'):HazzardMCQ.noMatches;
        status.textContent=HazzardSearchTerms.resultLine(HazzardSearchTerms.countFor(line,matches.length&&layout),problems);
        window.HazzardDebug?.study?.matches(input,matches.length||(problems.length?null:0));
        await HazzardPracticeDirectory.renderGroups(results,matches,{state:groups,remember,renderRow:q=>HazzardPracticeDirectory.row({...q,q:q.stem},{
          grouped:true,note:q.note,answer:q.answer,saved:q.saved,open:()=>{
            remember();input.blur();
            openQuestion(q.id,()=>{const next={...history.state,hazzardQuestionSearch:null};HazzardRouter.commitUI(location.href,next,false);hide();},layout||input.value.trim());
          }
        })});
        requestAnimationFrame(()=>{if(turn===serial){results.scrollTop=scroll;screen.scrollTop=outer;}});
      }catch(error){if(turn===serial)status.textContent=HazzardHealth.plain(error,HazzardHealth.trouble.searchQuestions);}
    }
    function hide(){clearTimeout(timer);serial++;if(screen.hidden)return;const restore=screen.contains(document.activeElement);screen.hidden=true;host.hidden=false;if(restore)requestAnimationFrame(()=>{const t=document.getElementById('findToggle');if(t&&!t.closest('[hidden],[inert]'))t.focus({preventScroll:true});});}
    function restore(){
      const state=history.state?.hazzardQuestionSearch;
      if(!state){serial++;if(!screen.hidden)hide();return;}
      restoring=true;input.value=state.query||'';scope.value=state.scope||(state.all?state.kind||'all':'current');
      filters.unansweredOnly=!!state.unansweredOnly;
      toggle.setAttribute('aria-pressed',String(filters.unansweredOnly));
      groups=structuredClone(state.groups||{});
      host.hidden=true;screen.hidden=false;const pending=render(state.scroll||0,state.outer||0),turn=serial;pending.finally(()=>{if(turn===serial)restoring=false;});
    }
    function close(){if(history.state?.hazzardQuestionSearch)history.back();else hide();}
    HazzardControls.field(input,()=>{if(timer)render()});
    input.addEventListener('input',()=>{clearTimeout(timer);serial++;restoring=false;groups={};results.replaceChildren();scope.hidden=!allowAll||!input.value.trim();toggle.hidden=!input.value.trim();remember();status.textContent=input.value.trim()?'Searching…':'Enter words to search.';timer=setTimeout(render,150);});
    scope.addEventListener('change',()=>{restoring=false;groups={};results.scrollTop=0;remember();render();});
    for(const area of [screen,results])area.addEventListener('scroll',remember,{passive:true});
    screen.addEventListener('keydown',event=>{if(event.key==='Escape'){event.preventDefault();close();}});
    function refresh(event){
      if(!screen.hidden&&filters.unansweredOnly&&(!event.key||event.key===HazzardMCQ.KEY))render(results.scrollTop,screen.scrollTop);
    }
    addEventListener('storage',refresh);
    addEventListener('popstate',restore);addEventListener('pageshow',restore);
    return {restore,dispose(){clearTimeout(timer);serial++;removeEventListener('storage',refresh);removeEventListener('popstate',restore);removeEventListener('pageshow',restore);screen.remove();},open(){if(!screen.hidden){close();return;}const next={...history.state,hazzardQuestionSearch:{query:input.value,scope:scope.value,scroll:0}};HazzardRouter.commitUI(location.href,next,false);restore();input.focus({preventScroll:true});}};
  }
  function land(host,query){
    const folded=HazzardSearchTerms.fold(query);
    const terms=[folded,...folded.split(/\s+/)].filter(Boolean);
    for(const term of terms){
      for(const el of host.querySelectorAll('.mcq-stem,.mcq-option .mcq-mixed,.mcq-explanation p,.mcq-explanation li,.mcq-explanation td,.mcq-option-rationale')){
        if(el.closest('[hidden],.answer-source-original,.reading-source-former')||!HazzardSearchTerms.fold(el.textContent).includes(term))continue;
        const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
        const nodes=[];let text='',node;
        while(node=walker.nextNode()){
          if(!HazzardChapterContent.isProseNode(node)){text+='\u0000';continue;}
          nodes.push([text.length,node]);text+=node.data;
        }
        const lower=HazzardSearchTerms.fold(text),index=lower.indexOf(term);
        if(index<0)continue;
        const {at,length}=HazzardSearchTerms.originalRange(text,lower,index,term.length),last=at+length-1;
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
  return {mount,land};
})();
