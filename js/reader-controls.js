/* A list sits above the tab bar. Keep its current row visible without scrolling the page behind it. */
window.HazzardControls=(()=>{
  // Medical names, mixed-language searches and notes must reach the reader as typed.
  const editable='input[type=search],input[type=text],input[type=number],textarea:not([readonly])';
  const actions=new WeakMap();
  function field(input,submit){
    const numeric=input.type==='number'||input.inputMode==='numeric',search=input.type==='search';
    input.autocomplete='off';input.spellcheck=false;input.autocapitalize='none';
    input.setAttribute('autocorrect','off');
    input.dir=numeric?'ltr':'auto';
    input.inputMode=numeric?'numeric':search?'search':'text';
    input.enterKeyHint=search?'search':input.matches('textarea:not([data-error-rule])')?'enter':'done';
    if(submit)actions.set(input,submit);
  }
  for(const input of document.querySelectorAll(editable))field(input);
  // Some note and exam fields are created with the question markup.
  // Opening the keyboard shrinks the visible viewport after focus. Let
  // the bars settle, then move only a field that has actually gone out of view.
  let fieldFrame;
  function keepFieldVisible(){
    const input=document.activeElement;
    if(!input?.matches(editable)||fieldFrame)return;
    fieldFrame=requestAnimationFrame(()=>{fieldFrame=requestAnimationFrame(()=>{
      fieldFrame=0;
      if(input!==document.activeElement)return;
      const view=window.visualViewport,r=input.getBoundingClientRect(),top=view?.offsetTop||0;
      const bottom=top+(view?.height||innerHeight);
      if(r.top<top||r.bottom>bottom||document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)!==input)
        input.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    })});
  }
  (window.visualViewport||window).addEventListener('resize',keepFieldVisible);
  document.addEventListener('focus',e=>{
    if(e.target.matches?.(editable)&&!e.target.hasAttribute('autocorrect'))field(e.target);
    keepFieldVisible();
  },true);
  document.addEventListener('keydown',event=>{
    const input=event.target;
    if(event.key!=='Enter'||event.defaultPrevented||event.isComposing||event.keyCode===229)return;
    if(input.type==='search'){
      event.preventDefault();
      actions.get(input)?.(event);
      if(matchMedia('(pointer: coarse)').matches)input.blur();
    }else if(input.matches?.('.explanation-flag input')||input.type==='number'&&!input.form)input.blur();
  });
  // A fold opened at the lower edge of the screen shows its first lines: the page moves up just enough.
  document.addEventListener('click',event=>{
    const title=event.target.closest?.('summary'),fold=title?.parentElement;
    if(fold?.tagName!=='DETAILS'||fold.open||event.defaultPrevented)return;
    fold.addEventListener('toggle',()=>requestAnimationFrame(()=>showFold(fold,title)),{once:true});
  });
  function showFold(fold,title){
    let scroller=fold.parentElement;
    while(scroller&&!(scroller.scrollHeight>scroller.clientHeight+1&&/auto|scroll/.test(getComputedStyle(scroller).overflowY)))scroller=scroller.parentElement;
    if(!fold.open||!scroller)return;
    const style=getComputedStyle(scroller),view=scroller.getBoundingClientRect(),head=title.getBoundingClientRect();
    const top=view.top+(parseFloat(style.scrollPaddingTop)||0),bottom=view.bottom-(parseFloat(style.scrollPaddingBottom)||0);
    const tall=fold.getBoundingClientRect().bottom-head.bottom;
    // Three lines in view are enough to see that it opened.
    if(bottom-head.bottom>=Math.min(tall,72))return;
    scroller.scrollBy({top:Math.min(head.bottom+Math.min(tall,(bottom-top)/2)-bottom,head.top-top),
      behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
  }
  function reveal(sheet,current){
    requestAnimationFrame(()=>{
      if(!sheet.open&&!sheet.matches(':popover-open'))return;
      let row=current||sheet.querySelector('[aria-current]:not([aria-current=false])');
      if(!row?.getClientRects().length)row=row?.closest('.section-group')?.querySelector('.section-group-head');
      const list=sheet.querySelector('.sheet-list:not([hidden])');
      if(!row||!list?.contains(row))return;
      const r=row.getBoundingClientRect(),b=list.getBoundingClientRect();
      if(r.top<b.top||r.bottom>b.bottom)list.scrollTop+=r.top-b.top-(b.height-r.height)/2;
    });
  }
  function sheet(title,name='',dialog=document.createElement('dialog')){
    const header=document.createElement('header');
    const heading=document.createElement('strong'),close=document.createElement('button');
    dialog.classList.add('list-sheet');if(name)dialog.classList.add(name);
    dialog.setAttribute('aria-label',title);
    if(dialog.localName==='dialog')dialog.setAttribute('closedby','any');
    header.className='sheet-head';heading.textContent=title;
    close.type='button';close.dataset.close='';close.className='sheet-close';
    close.setAttribute('aria-label','Close');close.textContent='×';
    if(dialog.hasAttribute('popover')){
      close.setAttribute('popovertarget',dialog.id);close.setAttribute('popovertargetaction','hide');
      if(dialog.lang==='he')close.setAttribute('aria-label','סגירה');
    }else close.onclick=()=>dialog.close();
    header.append(heading,close);dialog.prepend(header);
    return dialog;
  }
  function show(dialog,current){
    if(!dialog.open)dialog.show();
    reveal(dialog,current);
  }
  // Retain the native value, option semantics and keyboard shortcuts.
  // A tap or Open key uses the same list as the chapter and question menus.
  function choose(select){
    if(select.disabled||!select.options.length)return;
    const title=select.getAttribute('aria-label')||'Choose';
    const dialog=sheet(title,'reader-options'),list=document.createElement('div');
    select.focus({preventScroll:true});
    list.className='sheet-list';
    for(const option of select.options){
      if(option.hidden)continue;
      const row=document.createElement('button');
      row.type='button';row.className='sheet-row';row.dir='auto';
      row.textContent=option.text;row.disabled=option.disabled;
      if(option.dataset.colour){const dot=document.createElement('span');dot.className='sheet-colour-dot';dot.dataset.colour=option.dataset.colour;row.prepend(dot);}
      if(option.selected)row.setAttribute('aria-current','true');
      row.onclick=()=>{
        dialog.close();
        select.selectedIndex=option.index;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      };
      list.append(row);
    }
    dialog.append(list);document.body.append(dialog);
    dialog.onclose=()=>{
      if(document.activeElement===document.body&&select.isConnected)select.focus({preventScroll:true});
      dialog.remove();
    };
    show(dialog);
  }
  for(const type of ['mousedown','click','keydown'])document.addEventListener(type,e=>{
    const select=e.target.closest?.('select:not([multiple])');
    if(!select||select.size>1||e.defaultPrevented)return;
    if(type==='keydown'&&!(e.key==='Enter'||e.key===' '||e.key==='F4'||e.altKey&&e.key==='ArrowDown'))return;
    if(type!=='keydown'&&e.button!==0)return;
    e.preventDefault();
    if(type!=='mousedown')choose(select);
  });
  document.addEventListener('click',event=>{
    if(event.target.closest?.('#appTabs'))for(const d of document.querySelectorAll('dialog[open].list-sheet:not(#panel)'))d.close();
  },true);
  // Keep the tab strip operable under the two reading viewers. Their own
  // Close and cancel handlers still restore the exact reading position.
  function viewer(dialog){
    dialog.setAttribute('closedby','closerequest');
    dialog.show();
  }
  // The Latin letter on the key that was pressed, whatever language the keyboard is set to (the N key types מ in Hebrew).
  // Every letter shortcut reads its key here.
  function letterKey(event){
    if(/^[a-z]$/i.test(event.key))return event.key.toLowerCase();
    return /^Key[A-Z]$/.test(event.code)?event.code.slice(3).toLowerCase():'';
  }
  const kinds = [['past','Past exams'],['practice','Practice']];
  // The one question-source control: each source is a toggle, one always stays on and both on is 'all'.
  function sourceToggle(rows,state,onChange){
    return filterPair(kinds,'kind','Question source',state,onChange,key=>rows.some(q=>q.kind===key));
  }
  function filterPair(choices,field,label,state,onChange,available){
    const group=document.createElement('div');
    group.className='directory-types '+(field==='kind'?'source-toggles':'track-toggles');
    group.setAttribute('role','group');group.setAttribute('aria-label',label);
    for(const [key,name] of choices){
      const button=document.createElement('button');button.type='button';
      button.textContent=name;
      button.disabled=!available(key);button.dataset[field]=key;
      button.onclick=()=>{
        if(state[field]===key)return;
        state[field]=state[field]==='all'?choices.find(([other])=>other!==key)[0]:'all';
        paint();onChange();
      };
      group.append(button);
    }
    function paint(){
      for(const b of group.children)b.setAttribute('aria-pressed',
        String(!b.disabled&&(state[field]==='all'||state[field]===b.dataset[field])));
    }
    paint();return group;
  }
  return {field,sheet,show,reveal,viewer,letterKey,kinds,sourceToggle,filterPair};
})();
