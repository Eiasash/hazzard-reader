function browserSelectsReaderText(){return document.documentElement.classList.contains('browser-text-selection');}
/* Finger strokes use Android's touch stream. A swipe before the hold belongs
   to the browser. Once the hold wins, preview and save share the same Range. */
function isReaderControl(target){
  return !!target?.closest?.('input,textarea,select,option,button,a[href],label,summary,[contenteditable]:not([contenteditable="false"]),[role="button"]:not([data-mark-key]),[role="link"],dialog,[role="dialog"],#panel');
}
function isStandaloneControl(target){
  return !!target?.closest?.('input,textarea,select,option,button,a.pg,a[data-standalone-link],label,summary,[contenteditable]:not([contenteditable="false"]),[role="button"]:not([data-mark-key]),dialog,[role="dialog"],#panel');
}
function bindReaderInput({state, main, begin, wordAt, paint, commit, edit, close}) {
  const holdDelay=450;
  let timer;
  function cancel(){
    clearTimeout(timer);state.stroke=null;paint(null);
  }
  function start(event,point,type){
    cancel();
    if(browserSelectsReaderText()||isStandaloneControl(event.target))return;
    const stroke=begin({target:event.target,button:type==='touch'?0:event.button,
      clientX:point.clientX,clientY:point.clientY,pointerId:point.identifier??event.pointerId,
      preventDefault:()=>event.preventDefault()});
    if(!stroke)return;
    stroke.type=type;stroke.startedAt=event.timeStamp;state.stroke=stroke;
    const onLink=!!event.target.closest?.('a[href],[role="link"]');
    if(type!=='touch'&&!onLink){event.preventDefault();event.target.setPointerCapture(event.pointerId);}
    if(stroke.word)timer=setTimeout(()=>{
      if(state.stroke!==stroke||stroke.moved)return;
      stroke.selecting=true;
      if(type!=='touch')try{event.target.setPointerCapture?.(stroke.id);}catch{}
      paint(stroke.range);
    },holdDelay);
  }
  function extend(s,x,y){
    const end=wordAt(x,y);
    if(!end||!s.root.contains(end.commonAncestorContainer))return;
    const range=s.word.cloneRange();
    if(end.compareBoundaryPoints(Range.START_TO_START,range)<0)range.setStart(end.startContainer,end.startOffset);
    else range.setEnd(end.endContainer,end.endOffset);
    s.range=range;paint(range);
  }
  function move(event,point){
    const s=state.stroke;
    if(!s)return;
    const dx=point.clientX-s.x,dy=point.clientY-s.y;
    if(s.selecting){
      if(s.type==='touch'){
        if(!event.cancelable){cancel();return;}
        event.preventDefault();
      }
      extend(s,point.clientX,point.clientY);return;
    }
    if(Math.hypot(dx,dy)<8)return;
    clearTimeout(timer);s.moved=true;
    if(s.type!=='touch'){s.scroller.scrollTop=s.scroll-dy;if(s.table)s.table.scrollLeft=s.left-dx;}
  }
  function finish(event,point){
    const s=state.stroke;
    if(!s)return;
    // On a heavily marked page WebKit can deliver touchend before the hold timer runs.
    if(!s.selecting&&s.type==='touch'&&!s.moved&&s.word&&event.timeStamp-s.startedAt>=holdDelay&&
       Math.hypot(point.clientX-s.x,point.clientY-s.y)<6&&Math.abs(s.scroller.scrollTop-s.scroll)<2&&
       (!s.table||Math.abs(s.table.scrollLeft-s.left)<2))s.selecting=true;
    if(s.selecting){
      extend(s,point.clientX,point.clientY);
      if(event.cancelable)event.preventDefault();
    }
    cancel();
    if(s.selecting){
      // Chrome still clicks after mouse/pen release. That click belongs to
      // the saved stroke and must not open the editor or follow a link.
      strokeClick=s.type!=='touch';commit(s);
    }
    else if(!s.moved&&s.hit&&!event.target.closest?.('a[href],[role="link"]')){
      if(event.cancelable)event.preventDefault();
      openerTarget=event.target;edit(s.hit[0],s.hit[1],s.hit[2],{x:point.clientX,y:point.clientY});
    }
  }
  // Dismissal owns the whole contact, including the compatibility click.
  // Let the browser pan on touchmove; a tap must not fall through to a link,
  // another mark, or a destination tab after the footer changes underneath it.
  let dismissedContact=false,strokeClick=false,openerTarget=null;
  const outside=target=>state.mark&&!target.closest?.('#markBar');
  document.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0)return;
    dismissedContact=false;strokeClick=false;openerTarget=null;
    if(!outside(event.target))return;
    if(isReaderControl(event.target)){close();return;}
    dismissedContact=true;close();
    event.preventDefault();event.stopImmediatePropagation();
  },true);
  document.addEventListener('touchstart',event=>{
    if(event.touches.length===1&&outside(event.target)){if(isReaderControl(event.target)){close();return;}dismissedContact=true;close();}
    if(dismissedContact)event.stopImmediatePropagation();
  },{capture:true,passive:true});
  document.addEventListener('touchend',event=>{
    if(!dismissedContact)return;
    if(event.cancelable)event.preventDefault();
    event.stopImmediatePropagation();
  },{capture:true,passive:false});
  document.addEventListener('click',event=>{
    if(strokeClick&&event.detail!==0){
      strokeClick=false;event.preventDefault();event.stopImmediatePropagation();return;
    }
    if(isReaderControl(event.target)){dismissedContact=false;openerTarget=null;strokeClick=false;if(outside(event.target))close();return;}
    if(openerTarget&&event.detail!==0&&(openerTarget===event.target||openerTarget.contains?.(event.target))){
      openerTarget=null;event.preventDefault();event.stopImmediatePropagation();return;
    }
    if(!(dismissedContact&&event.detail!==0)&&!outside(event.target))return;
    dismissedContact=false;close();event.preventDefault();event.stopImmediatePropagation();
  },true);
  document.addEventListener('wheel',event=>{if(outside(event.target))close();},{capture:true,passive:true});
  main.addEventListener('touchstart',event=>{
    if(event.touches.length!==1){cancel();return;}
    start(event,event.changedTouches[0],'touch');
  },{passive:false});
  const finger=event=>Array.from(event.changedTouches).find(point=>point.identifier===state.stroke?.id);
  main.addEventListener('touchmove',event=>{const point=finger(event);if(point&&state.stroke.type==='touch')move(event,point);},{passive:false});
  main.addEventListener('touchend',event=>{const point=finger(event);if(point&&state.stroke.type==='touch')finish(event,point);},{passive:false});
  main.addEventListener('touchcancel',cancel);
  main.addEventListener('pointerdown',event=>{
    if(event.pointerType!=='touch'&&event.isPrimary&&event.button===0)start(event,event,event.pointerType);
  });
  function ownsPointer(event){return event.pointerType!=='touch'&&state.stroke?.id===event.pointerId;}
  main.addEventListener('pointermove',event=>{if(ownsPointer(event))move(event,event);});
  main.addEventListener('pointerup',event=>{if(ownsPointer(event))finish(event,event);});
  for(const type of ['pointercancel','lostpointercapture'])main.addEventListener(type,event=>{if(ownsPointer(event))cancel();});
  main.addEventListener('scroll',event=>{
    if(!event.target.closest?.('#readerScroll,#pairedStudy,#mcqViewport'))return;
    if(state.stroke?.type==='touch'&&!state.stroke.selecting)cancel();
  },true);
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  return cancel;
}

// Edit canonical character intervals once, before repainting any DOM fragments.
// Dragging over already-marked text highlights the dragged span cleanly rather than erasing a hole.
function planHighlightStroke(text,start,end,items){
  const hits=items.filter(m=>m.start<end&&m.end>start).sort((a,b)=>a.start-b.start||a.end-b.end);
  const pieces=[],consumed=[];
  for(const hit of hits){
    let kept=false;
    for(let [left,right] of [[hit.start,Math.min(hit.end,start)],[Math.max(hit.start,end),hit.end]]){
      while(left<right&&/\s/.test(text[left]))left++;
      while(left<right&&/\s/.test(text[right-1]))right--;
      if(left>=right||!/[\p{L}\p{N}\p{M}\p{S}]/u.test(text.slice(left,right)))continue;
      pieces.push({start:left,end:right,source:hit,inherit:!kept});kept=true;
    }
    if(!kept)consumed.push(hit);
  }
  return {hits,pieces,consumed,paint:true};
}

function orderedNumberedItems(items){
  return items.filter(i=>i.mark.number).sort((a,b)=>a.start-b.start||a.end-b.end||String(a.id).localeCompare(String(b.id)));
}
function nextPointNumber(items,start,end=start){
  const sorted=orderedNumberedItems(items);
  let prev=null;
  for(const item of sorted){
    if(item.start<start||(item.start===start&&item.end<=end))prev=item;
    else break;
  }
  return prev?(Number(prev.mark.number)||0)+1:1;
}
function restartPointsFrom(items,targetId,stamp){
  const sorted=orderedNumberedItems(items);
  const idx=sorted.findIndex(i=>i.id===targetId);
  if(idx<0)return false;
  let changed=false;
  for(let k=idx;k<sorted.length;k++){
    if(k>idx&&sorted[k].mark.restart)break;
    const nextNum=k-idx+1,wantRestart=k===idx,m=sorted[k].mark;
    if(m.number!==nextNum||Boolean(m.restart)!==wantRestart){
      m.number=nextNum;
      if(wantRestart)m.restart=true;else delete m.restart;
      if(stamp)m[stamp]=Math.max(Date.now(),(m[stamp]||0)+1);
      changed=true;
    }
  }
  return changed;
}
function clearPointBadges(root){
  if(!root)return;
  for(const badge of root.querySelectorAll('.point-badge[data-reader-metadata="point-label"]'))badge.remove();
}
function syncPointBadges(root){
  if(!root)return;
  const seen=new Set(),wanted=new Set();
  for(const marker of root.querySelectorAll('[data-mark-key][data-point]')){
    const id=marker.dataset.markKey,number=marker.dataset.point;
    if(!id||!number||seen.has(id))continue;
    seen.add(id);wanted.add(marker);
    const ink=marker.dataset.pointInk||marker.dataset.marked||'yellow';
    let badge=marker.querySelector(':scope > .point-badge[data-reader-metadata="point-label"]');
    if(!badge){
      badge=document.createElement('span');
      badge.className='point-badge';
      badge.dataset.readerMetadata='point-label';
      badge.setAttribute('aria-hidden','true');
      marker.prepend(badge);
    }
    if(badge.textContent!==String(number))badge.textContent=String(number);
    badge.dataset.number=String(number);
    badge.dataset.ink=ink;
    badge.style.setProperty('--badge-ink','var(--hl-'+ink+')');
  }
  for(const badge of root.querySelectorAll('.point-badge[data-reader-metadata="point-label"]')){
    if(!wanted.has(badge.parentElement))badge.remove();
  }
}
function installPointRail(main){
  let frame=0;
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;for(const root of main.querySelectorAll('#copy,.mcq-explanation'))syncPointBadges(root);});};
  new MutationObserver(records=>{
    if(records.some(r=>!r.target.closest?.('.point-badge')&&
      (r.type==='attributes'||[...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&!n.classList.contains('point-badge')))))schedule();
  }).observe(main,{subtree:true,childList:true,attributes:true,attributeFilter:['data-point','data-point-ink','data-marked']});
  schedule();
}

// DOM markers remain the tap targets. Paint the whole saved range once so
// whitespace between sentence units and inline elements gets the same ink.
function installSavedHighlightPaint(main){
  if(!window.CSS?.highlights||typeof Highlight!=='function')return;
  const colours=['yellow','green','blue','pink','purple'];
  const marker='[data-marked]';
  let scheduled=false;
  function paint(){
    scheduled=false;
    const byColour=new Map(colours.map(colour=>[colour,[]]));
    for(const root of main.querySelectorAll('#copy,.mcq-explanation')){
      const marks=new Map();
      for(const part of root.querySelectorAll(marker)){
        if(part.matches('img,svg')||part.closest('[data-reader-metadata]'))continue;
        const id=part.dataset.answerHighlight||part.dataset.range||part.dataset.unit;
        if(!id||!byColour.has(part.dataset.marked))continue;
        const text=document.createTreeWalker(part,NodeFilter.SHOW_TEXT);
        let first=null,last=null,node;
        while(node=text.nextNode()){
          if(!node.length||node.parentElement.closest('[data-reader-metadata]'))continue;
          if(!first)first=node;last=node;
        }
        if(!first)continue;
        const record=marks.get(id);
        if(record)record.last=last;
        else marks.set(id,{first,last,colour:part.dataset.marked});
      }
      for(const {first,last,colour} of marks.values()){
        const range=document.createRange();range.setStart(first,0);range.setEnd(last,last.length);
        byColour.get(colour).push(range);
      }
    }
    for(const [colour,ranges] of byColour){
      const name='reader-'+colour;
      if(ranges.length){const ink=new Highlight(...ranges);ink.priority=-1;CSS.highlights.set(name,ink);}
      else CSS.highlights.delete(name);
    }
  }
  function schedule(){if(!scheduled){scheduled=true;queueMicrotask(paint);}}
  new MutationObserver(records=>{
    if(records.some(r=>r.type==='attributes'||r.target.closest?.(marker)||
      [...r.addedNodes,...r.removedNodes].some(n=>n.nodeType===1&&(n.matches(marker)||n.querySelector(marker)))))schedule();
  }).observe(main,{subtree:true,childList:true,attributes:true,attributeFilter:['data-marked','data-range','data-answer-highlight']});
  document.documentElement.classList.add('reader-range-paint');paint();
}
