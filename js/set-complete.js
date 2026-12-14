/* The one end-of-set screen: question sets, tests, exam results and flashcard decks all finish here, each with its next steps. */
window.HazzardSetComplete=(()=>{
  const MAX_STEPS=4;
  const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const WEAK='?stats=1#weak-spots',TODAY='?chapter=bank&review=1&today=1',EXAMS='?chapter=mock&simulation=1';
  // A named way back: the router returns to that screen where it was left, or opens it when it is no longer behind.
  const back=(name,href)=>({label:'Back to '+name,href,back:true});
  const practice=()=>back('Practice','?practice=1');
  // The name of the screen an address shows, for the way back to it.
  function screenName(url){
    const p=url.searchParams,chapter=p.get('chapter')||'',tab=p.get('tab');
    if(p.has('stats'))return url.hash==='#weak-spots'?'Weak spots':'Progress';
    if(tab==='notebook'||p.get('panel')==='notebook')return 'Notebook';
    if(tab==='flashcards')return 'Flashcards';
    if(tab==='chapters')return 'Chapters';
    if(p.has('practice'))return 'Practice';
    if(chapter==='mock')return p.has('simulation')?'exam result':'Create a test';
    if(chapter==='bank'){
      if(p.get('today')==='1')return p.has('overdue')?'Overdue reviews':p.has('bonus')?'Next questions':'Today';
      if(p.has('review'))return 'Review';
      if(p.has('saved')||url.hash==='#saved')return 'Saved questions';
      if(p.has('concept'))return 'the concept card';
      if(p.has('browse'))return 'Questions';
      return p.get('weakTopic')&&p.get('weakTopics')||(p.has('q')?'the question':'the set');
    }
    if(chapter)return p.get('view')!=='questions'?'the chapter':p.has('startPractice')||p.has('q')?'the set':'Questions';
    return 'Home';
  }
  // A set of another set's mistakes: its way back is the set the first mistakes came from.
  const mistakesSet=url=>{const p=url.searchParams;return p.get('retry')==='1'&&!p.has('weakTopic')&&!p.has('weakConcept')&&p.get('from')!=='past-exam';};
  // The screen this set was started from (none after the app was closed and opened again).
  function origin(){
    const href=HazzardRouter.startedFrom(url=>!mistakesSet(url));
    return href?back(screenName(new URL(href,location.href)),href):null;
  }
  // The first visible step is the main button. Each step is
  // {label, href | attrs, back}; hidden: shown later by its owner; ready: a promise of the rest of the step (null drops it).
  function html({screen='',title,score='',dailyScore='',notes='',steps,below='',bar=false,kind=''}){
    const seen=new Set(),shown=steps.filter(step=>step&&!seen.has(step.label)&&seen.add(step.label)).slice(0,MAX_STEPS);
    const main=shown.findIndex(step=>!step.hidden);
    const actions=shown.map((step,i)=>{
      const tag=step.attrs&&!step.href?'button':'a';
      return '<'+tag+(tag==='button'?' type="button"':'')+' class="'+[step.className,i===main?'primary':''].filter(Boolean).join(' ')+'"'+
        (step.href?' href="'+escape(step.href)+'"':'')+(step.attrs?' '+step.attrs:'')+(step.back?' data-set-back':'')+
        (step.hidden?' hidden':'')+(step.ready?' role="link" aria-busy="true" data-step="'+steps.indexOf(step)+'"':'')+'>'+escape(step.label||'')+'</'+tag+'>';
    }).join('');
    return '<section class="practice-result set-complete'+(kind?' '+kind:'')+'">'+(screen?'<h1 class="practice-sr-title">'+escape(screen)+'</h1>':'')+
      '<h2 tabindex="-1">'+escape(title)+'</h2>'+
      (dailyScore?'<p class="daily-first-score">Today · '+escape(dailyScore)+'</p>':'')+
      (score?'<p class="mcq-score-value">'+escape(score)+'</p>':'')+notes+
      (actions?'<div class="practice-result-actions finish-actions">'+actions+'</div>':'')+below+'</section>'+
      (bar?'<div class="mcq-actions"><button class="mcq-pill" data-mcq="prev">Prev</button><button class="mcq-pill" data-mcq="next">Next</button></div>':'');
  }
  // After a step appears or goes, the first one showing is the main button.
  function promote(root){
    const steps=[...root.querySelectorAll('.finish-actions>*')],main=steps.find(step=>!step.hidden);
    for(const step of steps)step.classList.toggle('primary',step===main);
  }
  function mount(host,spec){
    host.innerHTML=html(spec);
    const root=host.querySelector('.set-complete');
    for(const button of root.querySelectorAll('.finish-actions>[aria-busy]')){
      const waiting=spec.steps[button.dataset.step];
      button.onclick=()=>{if(button.hasAttribute('aria-busy'))button.dataset.tapped='';};
      waiting.ready.catch(()=>null).then(step=>{
        if(!button.isConnected)return;
        const tapped='tapped' in button.dataset;
        if(!step?.href){button.remove();promote(root);return;}
        button.href=step.href;button.textContent=step.label||waiting.label;
        button.removeAttribute('aria-busy');button.removeAttribute('role');
        if(tapped)button.click();
      });
    }
    return root;
  }
  // A retry or redo is a new attempt. Only its named button starts it.
  function next(host){
    const actions=host.querySelector('.set-complete .finish-actions'),main=actions?.querySelector(':scope > .primary');
    if(!main?.matches('[data-mcq="review-todays-mistakes"],[data-mcq="redo-set"]')){main?.click();return;}
    const parent=actions.querySelector('[data-set-back]');
    if(parent)parent.click();else HazzardRouter.leaveSet('?practice=1');
  }
  return {WEAK,TODAY,EXAMS,back,practice,origin,html,mount,promote,next};
})();
