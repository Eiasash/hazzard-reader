// Real caption text and memory hooks support a hold to mark and a tap to expand.
const FOLD_HEADER='summary:not(.memory-hook > summary,.reading-table-title:not([data-reader-metadata]))';
/* Finger strokes use Android's touch stream. A swipe before the hold belongs
   to the browser. Once the hold wins, preview and save share the same Range. */
// Only the text of a bilingual choice can start a mark. A tap on
// the row still answers, and a completed stroke consumes its click.
const markableChoice=target=>target?.closest?.('[data-mark-prompt] .mcq-option .mcq-mixed');
function isReaderControl(target){
  if(markableChoice(target))return false;
  return !HazzardChapterContent.isProseNode(target)||!!target?.closest?.('input,textarea,select,option,button,a[href]:not(.study-abbr),label,'+FOLD_HEADER+',[contenteditable]:not([contenteditable="false"]),[role="button"]:not([data-mark-key],.study-abbr),[role="link"],dialog,[role="dialog"],#panel');
}
function isStandaloneControl(target){
  if(markableChoice(target))return false;
  return !HazzardChapterContent.isProseNode(target)||!!target?.closest?.('input,textarea,select,option,button,a.pg,a[data-standalone-link],label,'+FOLD_HEADER+',[contenteditable]:not([contenteditable="false"]),[role="button"]:not([data-mark-key],.study-abbr),dialog,[role="dialog"],#panel');
}
function bindReaderInput({state, main, begin, wordAt, paint, commit, edit, close}) {
  const holdDelay=450;
  let timer,scrollFrame;
  function cancel(){
    cancelAnimationFrame(scrollFrame);
    clearTimeout(timer);state.stroke=null;paint(null);
  }
  function start(event,point,type){
    cancel();
    if(isStandaloneControl(event.target))return;
    const stroke=begin({target:event.target,button:type==='touch'?0:event.button,
      clientX:point.clientX,clientY:point.clientY,pointerId:point.identifier??event.pointerId,
      preventDefault:()=>event.preventDefault()});
    if(!stroke)return;
    stroke.type=type;stroke.startedAt=event.timeStamp;state.stroke=stroke;
    const onLink=!!event.target.closest?.('a[href]:not(.study-abbr),[role="link"]');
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
  // A held stroke can span more than one screen. Move the current reading
  // surface only while the pointer is held at its edge and moving away
  // from the stroke origin. Keep the last word when crossing blank space.
  function follow(s,x,y){
    cancelAnimationFrame(scrollFrame);
    const box=s.scroller.getBoundingClientRect();
    // The sticky question actions cover the last lines of this scrollport.
    // A stroke must keep scrolling while its end is still on readable text.
    const footer=s.book?null:s.scroller.querySelector(':scope > :is(.mcq-actions,.sim-actions)');
    const top=Math.max(0,box.top),bottom=Math.min(innerHeight,box.bottom,footer?.getBoundingClientRect().top??Infinity);
    const speed=y>s.y+12?Math.max(0,y-bottom+44):y<s.y-12?Math.min(0,y-top-44):0;
    if(!speed)return;
    let previous=performance.now();
    const step=now=>{
      if(state.stroke!==s||!s.root.isConnected)return;
      const from=s.scroller.scrollTop,elapsed=Math.min(50,now-previous);
      previous=now;
      s.scroller.scrollTop+=Math.sign(speed)*Math.max(1,Math.min(.65,Math.abs(speed)/60)*elapsed);
      if(s.scroller.scrollTop===from)return;
      extend(s,x,Math.max(top+5,Math.min(bottom-5,y)));
      scrollFrame=requestAnimationFrame(step);
    };
    scrollFrame=requestAnimationFrame(step);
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
      extend(s,point.clientX,point.clientY);follow(s,point.clientX,point.clientY);return;
    }
    if(s.type==='mouse'){
      if(Math.hypot(dx,dy)<5)return;
      clearTimeout(timer);s.moved=true;
      if(s.word){s.selecting=true;try{event.target.setPointerCapture?.(s.id);}catch{}extend(s,point.clientX,point.clientY);return;}
      return;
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
    else if(!s.moved&&s.hit&&!event.target.closest?.('a[href]:not(.study-abbr),[role="link"]')){
      if(event.cancelable)event.preventDefault();
      openedMarkAt=event.timeStamp;openerTarget=event.target;edit(s.hit[0],s.hit[1],s.hit[2]);window.HazzardDebug?.study?.highlight();
    }
  }
  // Dismissal owns the whole contact, including the compatibility click.
  // Let the browser pan on touchmove; a tap must not fall through to a link,
  // or a destination tab after the footer changes underneath it. Two touches go on:
  // a hold marks the next words, and a tap on another mark opens that one.
  let dismissedContact=false,closedMark=null,strokeClick=false,openerTarget=null,openedMarkAt=0;
  const outside=target=>state.mark&&!target.closest?.('#markBar,#markUndoToast');
  document.addEventListener('pointerdown',event=>{
    if(!event.isPrimary||event.button!==0)return;
    dismissedContact=false;strokeClick=false;openerTarget=null;
    if(event.pointerType==='mouse'&&event.timeStamp-openedMarkAt<400&&event.target.closest?.('[data-marked],[data-mark-key]'))return;
    if(!outside(event.target))return;
    if(isReaderControl(event.target)){close();return;}
    dismissedContact=true;closedMark=state.mark.id;close();
    event.preventDefault();event.stopImmediatePropagation();
  },true);
  document.addEventListener('touchstart',event=>{
    if(event.touches.length===1&&outside(event.target)){if(isReaderControl(event.target)){close();return;}dismissedContact=true;closedMark=state.mark.id;close();}
    if(dismissedContact&&event.touches.length>1)event.stopImmediatePropagation();
  },{capture:true,passive:true});
  document.addEventListener('touchend',event=>{
    if(!dismissedContact)return;
    const s=state.stroke;
    if(s&&(s.selecting||!s.moved&&s.hit&&s.hit[1]!==closedMark)){dismissedContact=false;return;}
    cancel();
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
  main.addEventListener('dblclick',event=>{
    if(isReaderControl(event.target)||event.button!==0)return;
    // Two quick taps on a disclosure can also produce a compatibility double-click.
    // Keep both toggles. Holding and dragging its title still marks it.
    if(event.target.closest?.('summary,[data-marked],[data-mark-key]'))return;
    const stroke=begin({target:event.target,button:0,clientX:event.clientX,clientY:event.clientY,pointerId:0,preventDefault:()=>{}});
    if(!stroke?.word)return;
    stroke.type='mouse';stroke.selecting=true;stroke.range=stroke.word;commit(stroke);
  });
  function ownsPointer(event){return event.pointerType!=='touch'&&state.stroke?.id===event.pointerId;}
  main.addEventListener('pointermove',event=>{if(ownsPointer(event))move(event,event);});
  main.addEventListener('pointerup',event=>{if(ownsPointer(event))finish(event,event);});
  for(const type of ['pointercancel','lostpointercapture'])main.addEventListener(type,event=>{if(ownsPointer(event))cancel();});
  main.addEventListener('scroll',event=>{
    if(!event.target.closest?.('#readerScroll,#mcqViewport'))return;
    if(state.stroke?.type==='touch'&&!state.stroke.selecting)cancel();
  },true);
  window.addEventListener('blur',cancel);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel();});
  return cancel;
}

const READER_BLOCK_SELECTOR='p,li,td,th,h1,h2,h3,h4,h5,h6,dt,dd,blockquote,caption,figcaption,pre,.mcq-option-reason,.note';
function sameBlockForIndex(ix){
  if(!ix?.nodes?.length)return null;
  const blockOf=pos=>{
    const node=ix.nodes[pos];
    if(!node)return null;
    const el=node.nodeType===3?node.parentElement:node;
    return el?.closest?.(READER_BLOCK_SELECTOR)||el?.closest?.('#copy,.mcq-explanation')||ix.root||null;
  };
  return (a,b)=>{
    const blockA=blockOf(a),blockB=blockOf(b);
    return !!(blockA&&blockA===blockB);
  };
}

function trimHighlightSpan(text,left,right){
  while(left<right&&/\s/.test(text[left]))left++;
  while(left<right&&/\s/.test(text[right-1]))right--;
  if(left>=right||!/[\p{L}\p{N}\p{M}\p{S}]/u.test(text.slice(left,right)))return null;
  return [left,right];
}

function subtractHighlightIntervals(text,span,blockers){
  let parts=[span];
  for(const b of blockers){
    if(b.end<=b.start)continue;
    const next=[];
    for(const [s,e] of parts){
      if(b.end<=s||b.start>=e){next.push([s,e]);continue;}
      if(s<b.start){const left=trimHighlightSpan(text,s,b.start);if(left)next.push(left);}
      if(b.end<e){const right=trimHighlightSpan(text,b.end,e);if(right)next.push(right);}
    }
    parts=next;
    if(!parts.length)break;
  }
  return parts;
}

function spansTouch(text,aStart,aEnd,bStart,bEnd,sameBlock){
  if(aStart<bEnd&&aEnd>bStart)return true;
  const leftEnd=Math.min(aEnd,bEnd),rightStart=Math.max(aStart,bStart);
  const gap=text.slice(leftEnd,rightStart);
  if(!/^\s*$/.test(gap))return false;
  return sameBlock?sameBlock(leftEnd-1,rightStart):!/[\r\n]/.test(gap);
}

// Edit canonical character intervals once, before repainting any DOM fragments.
// Plain same-colour highlights merge when overlapping or touching in the same block;
// numbered or different-colour highlights stay protected.
function planHighlightStroke(text,start,end,items,options={}){
  if(end<start)[start,end]=[end,start];
  const initial=trimHighlightSpan(text,start,end);
  if(!initial)return {consumed:[],create:[],openItem:null,choices:[],noChange:true};
  const {colour,sameBlock=null}=options;
  const sorted=items.filter(m=>m&&m.end>m.start).slice().sort((a,b)=>a.start-b.start||a.end-b.end);
  const protectedItems=[],mergeableItems=[];
  for(const item of sorted){
    if(!item.protected&&!item.mark?.number&&colour!==undefined&&item.mark?.colour===colour){
      mergeableItems.push(item);
    }else{
      protectedItems.push(item);
    }
  }
  const hitProtected=protectedItems.filter(p=>p.start<initial[1]&&p.end>initial[0]);
  const unprotected=subtractHighlightIntervals(text,initial,protectedItems);
  if(!unprotected.length){
    return {consumed:[],create:[],openItem:hitProtected[0]||null,choices:hitProtected,noChange:true};
  }
  const touches=(aStart,aEnd,bStart,bEnd)=>spansTouch(text,aStart,aEnd,bStart,bEnd,sameBlock);
  const available=new Set(mergeableItems);
  const rawResults=[];
  for(const piece of unprotected){
    let [curStart,curEnd]=piece;
    const group=[];
    let grew=true;
    while(grew){
      grew=false;
      for(const item of [...available]){
        if(!touches(curStart,curEnd,item.start,item.end))continue;
        available.delete(item);
        group.push(item);
        curStart=Math.min(curStart,item.start);
        curEnd=Math.max(curEnd,item.end);
        grew=true;
      }
    }
    const cleanSpans=subtractHighlightIntervals(text,[curStart,curEnd],protectedItems);
    cleanSpans.forEach(([s,e],idx)=>{
      rawResults.push({start:s,end:e,group:idx===0?group:[]});
    });
  }
  rawResults.sort((a,b)=>a.start-b.start||a.end-b.end);
  const mergedResults=[];
  for(const entry of rawResults){
    const prev=mergedResults[mergedResults.length-1];
    if(prev&&touches(prev.start,prev.end,entry.start,entry.end)&&!protectedItems.some(p=>p.start<Math.max(prev.end,entry.end)&&p.end>Math.min(prev.start,entry.start))){
      prev.end=Math.max(prev.end,entry.end);
      prev.group.push(...entry.group);
    }else{
      mergedResults.push({start:entry.start,end:entry.end,group:[...entry.group]});
    }
  }
  const consumedSet=new Set(),create=[];
  let unchangedMatch=null;
  for(const entry of mergedResults){
    const group=[...new Set(entry.group)].sort((a,b)=>a.start-b.start||a.end-b.end);
    if(group.length===1&&entry.start===group[0].start&&entry.end===group[0].end){
      unchangedMatch||=group[0];
      continue;
    }
    for(const item of group)consumedSet.add(item);
    const notes=[...new Set(group.map(i=>i.mark?.note).filter(n=>typeof n==='string'&&n.trim().length>0))];
    create.push({start:entry.start,end:entry.end,notes,group});
  }
  if(!consumedSet.size&&!create.length){
    const openItem=unchangedMatch||hitProtected[0]||null;
    return {consumed:[],create:[],openItem,choices:openItem?[openItem]:[],noChange:true};
  }
  return {consumed:[...consumedSet],create,openItem:null,choices:[],noChange:false};
}

function planEraseStroke(text,start,end,items){
  if(end<start)[start,end]=[end,start];
  const span=trimHighlightSpan(text,start,end);
  if(!span)return [];
  const [s,e]=span;
  return items.filter(item=>item&&item.end>item.start&&item.start<e&&item.end>s);
}

function orderedNumberedItems(items){
  return items.filter(i=>i.mark.number).sort((a,b)=>a.start-b.start||a.end-b.end||String(a.id).localeCompare(String(b.id)));
}
function pointRunBounds(sorted,idx){
  if(idx<0||idx>=sorted.length)return null;
  let start=idx;
  while(start>0&&!sorted[start].mark.restart)start--;
  let end=idx+1;
  while(end<sorted.length&&!sorted[end].mark.restart)end++;
  return {start,end};
}
function pointRunForPosition(items,start,end=start){
  const sorted=orderedNumberedItems(items);
  if(!sorted.length)return null;
  let prevIdx=-1;
  for(let i=0;i<sorted.length;i++){
    const item=sorted[i];
    if(item.start<start||(item.start===start&&item.end<=end))prevIdx=i;
    else break;
  }
  if(prevIdx>=0){
    const bounds=pointRunBounds(sorted,prevIdx);
    return {sorted,items:sorted.slice(bounds.start,bounds.end),prev:sorted[prevIdx],...bounds};
  }
  if(!sorted[0].mark.restart){
    const bounds=pointRunBounds(sorted,0);
    return {sorted,items:sorted.slice(bounds.start,bounds.end),prev:null,...bounds};
  }
  return null;
}
function pointRunColour(items,start,end=start){
  const run=pointRunForPosition(items,start,end);
  if(!run)return null;
  return (run.prev||run.items[0])?.mark?.colour||null;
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
function followingPointNumber(previous,mark,protectedPoint){
  return protectedPoint?Math.max(previous+1,Number(mark.number)||1):previous+1;
}
function numberPointRun(run,stamp,keepRestart=false){
  let previous=0,changed=false;
  for(const [i,item] of run.entries()){
    const m=item.mark;
    previous=followingPointNumber(previous,m,item.protected);
    if(item.protected)continue;
    const restart=i===0&&keepRestart;
    if(m.number===previous&&(!restart||m.restart))continue;
    m.number=previous;
    if(restart)m.restart=true;
    if(stamp)m[stamp]=Math.max(Date.now(),(m[stamp]||0)+1);
    changed=true;
  }
  return changed;
}
function renumberPointRun(items,targetId,stamp){
  const sorted=orderedNumberedItems(items);
  const bounds=pointRunBounds(sorted,sorted.findIndex(i=>i.id===targetId));
  return bounds?numberPointRun(sorted.slice(bounds.start,bounds.end),stamp):false;
}
function renumberAfterPointRemoval(items,targetIds,stamp){
  const removed=targetIds instanceof Set?targetIds:new Set(Array.isArray(targetIds)?targetIds:[targetIds]);
  if(!removed.size)return false;
  const sorted=orderedNumberedItems(items);
  let changed=false;
  for(let rStart=0;rStart<sorted.length;){
    let rEnd=rStart+1;
    while(rEnd<sorted.length&&!sorted[rEnd].mark.restart)rEnd++;
    const run=sorted.slice(rStart,rEnd);
    if(run.some(i=>removed.has(i.id))){
      const hadRestart=Boolean(run[0].mark.restart);
      const remaining=run.filter(i=>!removed.has(i.id));
      if(numberPointRun(remaining,stamp,hadRestart))changed=true;
    }
    rStart=rEnd;
  }
  return changed;
}
function recolourPointRun(items,targetId,colour,stamp){
  const sorted=orderedNumberedItems(items);
  const idx=sorted.findIndex(i=>i.id===targetId);
  if(idx<0)return false;
  const bounds=pointRunBounds(sorted,idx);
  let changed=false;
  for(let k=bounds.start;k<bounds.end;k++){
    if(sorted[k].protected)continue;
    const m=sorted[k].mark;
    if(m.colour!==colour){
      m.colour=colour;
      if(stamp)m[stamp]=Math.max(Date.now(),(m[stamp]||0)+1);
      changed=true;
    }
  }
  return changed;
}
function restartPointsFrom(items,targetId,stamp){
  const sorted=orderedNumberedItems(items);
  const idx=sorted.findIndex(i=>i.id===targetId);
  if(idx<0)return false;
  let end=idx+1;
  while(end<sorted.length&&!sorted[end].mark.restart)end++;
  const changed=numberPointRun(sorted.slice(idx,end),stamp,true);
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
    if(!id||!number||seen.has(id)||!HazzardChapterContent.isProseNode(marker)||marker.matches('img'))continue;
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
  const schedule=()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;for(const root of main.querySelectorAll('#copy,.mcq-explanation,[data-mark-prompt] .mcq-stem,[data-mark-prompt] .mcq-options'))syncPointBadges(root);});};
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
  // WebKit can register a range without painting it. Leave the saved
  // marker backgrounds and underlines in place on iOS and desktop WebKit.
  if(CSS.supports('-webkit-touch-callout','none')||CSS.supports('-webkit-hyphens','none'))return;
  const colours=['yellow','green','blue','pink','purple'];
  // The Revision panel is reader-made, and its text is marked like the page's own.
  const marker='[data-marked]',unread='[data-reader-metadata]:not([data-reader-metadata="cram-panel"])';
  let scheduled=false;
  function paint(){
    scheduled=false;
    const byColour=new Map(colours.map(colour=>[colour,[]]));
    for(const root of main.querySelectorAll('#copy,.mcq-explanation,[data-mark-prompt] .mcq-stem,[data-mark-prompt] .mcq-options')){
      const marks=new Map();
      for(const part of root.querySelectorAll(marker)){
        if(!HazzardChapterContent.isProseNode(part)||part.matches('img')||part.closest(unread))continue;
        const id=part.dataset.answerHighlight||part.dataset.range||part.dataset.unit;
        if(!id||!byColour.has(part.dataset.marked))continue;
        const text=HazzardChapterContent.proseWalker(part);
        let first=null,last=null,node;
        while(node=text.nextNode()){
          if(!node.length||node.parentElement.closest(unread))continue;
          if(!first)first=node;last=node;
        }
        if(!first)continue;
        const record=marks.get(id);
        if(record)record.last=last;
        else marks.set(id,{first,last,colour:part.dataset.marked});
      }
      for(const {first,last,colour} of marks.values()){
        const range=document.createRange();range.setStart(first,0);range.setEnd(last,last.length);
        if(HazzardChapterContent.isProseRange(range))byColour.get(colour).push(range);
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
