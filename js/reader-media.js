window.HazzardCreateMedia=reader=>{
  const {router,BOOKMARK_KEY,loadReadingImage,readingChapterId,markBar,readerScroll,visibleReadingAnchor,holdReadingAnchor,readingTopEdge,readJSON,writeJSON,flash,scrollPositions,setHeaderHidden,currentPrimaryScroller,refreshSavedPlaces,removals,notebookBaseChapter,notebookTitle}=reader;
// ---------- images: tap or double-tap to open a zoomable view ----------
 const zoom=document.createElement('dialog');zoom.id='imageZoom';zoom.setAttribute('aria-label','Zoomed figure');zoom.dataset.readerMetadata='zoom';zoom.innerHTML='<div class="zoom-stage"></div><div class="zoom-bar action-bar"><strong class="zoom-title" dir="auto" hidden></strong><p class="zoom-correction" hidden></p><span class="table-zoom-controls action-bar"><button type="button" class="zoom-fit">Fit</button><button type="button" class="zoom-actual">Actual size</button><button type="button" class="zoom-out" aria-label="Zoom out">−</button><button type="button" class="zoom-in" aria-label="Zoom in">+</button></span><button type="button" class="zoom-close">Close</button></div><p class="zoom-caption" dir="auto"></p>';document.body.append(zoom);
// zoomEntry: the URL of the same-URL history entry the viewer pushed (Back closes it); zoomEntryClosing: Close took it off.
let zs={scale:1,x:0,y:0,base:1,opened:0},zEl=null,zoomPlace=null,zoomEntry=null,zoomEntryClosing=false;const zPtr=new Map();let zLastTap={t:0,x:0,y:0},zPrev=null;
function zApply(){
  if(!zEl)return;
  const stage=zoom.querySelector('.zoom-stage'),caption=zoom.querySelector('.zoom-caption'),space=stage.clientHeight-caption.offsetHeight;
  const w=zEl._w*zs.scale,h=zEl._h*zs.scale;
  zs.x=w<=stage.clientWidth?(stage.clientWidth-w)/2:Math.min(0,Math.max(stage.clientWidth-w,zs.x));
   zs.y=h<=space?(space-h)/2:Math.min(0,Math.max(space-h,zs.y));
  zEl.style.transform='translate('+zs.x+'px,'+zs.y+'px) scale('+zs.scale+')';
  caption.style.top=(stage.offsetTop+Math.min(space,Math.max(0,zs.y+h)))+'px';
}
// A picture at least twice as wide as high (four scans side by side) would open no larger than it stood in the text.
// On an upright phone it opens as high as the phone is wide, so that one square part of it fills the screen, and the
// finger moves it sideways. Fit shows it whole.
function openingScale(base,stage,available){
  if(zEl._w<2*zEl._h||stage.clientHeight<=stage.clientWidth)return base;
  return Math.max(base,Math.min(available/zEl._h,stage.clientWidth/zEl._h,4*base));
}
function zFit(preserveZoom=false,opening=false){
  if(!zEl)return;
  const stage=zoom.querySelector('.zoom-stage'),available=Math.max(1,stage.clientHeight-zoom.querySelector('.zoom-caption').offsetHeight);
  const base=Math.min(stage.clientWidth/Math.max(1,zEl._w),available/Math.max(1,zEl._h));
  if(preserveZoom&&zs.scale!==zs.opened&&zs.scale>zs.base*1.01){
    zs.base=base;zs.scale=Math.max(base,zs.scale);
  }else{
    const scale=opening||preserveZoom&&zs.scale===zs.opened?openingScale(base,stage,available):base;
    zs={scale,base,x:0,y:0,opened:scale>base?scale:0};
  }
  zApply();
}
function zAbout(px,py,factor){
  const rect=zoom.querySelector('.zoom-stage').getBoundingClientRect();
  px-=rect.x;py-=rect.y;
  const next=Math.min(Math.max(1,zs.base*10),Math.max(Math.min(1,zs.base),zs.scale*factor));
  factor=next/zs.scale;zs.x=px-(px-zs.x)*factor;zs.y=py-(py-zs.y)*factor;zs.scale=next;zApply();
}
// The line being read marks the place, or the picture or table itself when a link led straight to it.
function captureViewerPlace(source){
  const surface=currentPrimaryScroller();
  let anchor=null;
  if(surface&&surface===readerScroll){
    const block=source?.closest?.('#copy .reading-table-frame,#copy figure')||source,box=block?.getBoundingClientRect?.();
    anchor=visibleReadingAnchor()||(box?.height?{block,top:box.top,ratio:(readingTopEdge()-box.top)/box.height}:null);
  }
  return surface&&{surface,y:surface.scrollTop,width:surface.clientWidth,headerHidden:reader.topBarHidden,anchor,url:location.href};
}
function restoreViewerPlace(place){
  if(!place?.surface.isConnected||location.href!==place.url)return;
  const {surface,y,width,headerHidden,anchor}=place;
  setHeaderHidden(headerHidden);
  // A turned phone or a snapped window has laid the page out again, so a pixel position no longer names the place.
  if(anchor&&(surface.clientWidth!==width||Math.abs(surface.scrollTop-y)>1))holdReadingAnchor(anchor);
  else surface.scrollTop=y;
  if(surface===readerScroll){reader.lastReaderY=surface.scrollTop;}
  scrollPositions.set(surface,{y:surface.scrollTop,from:surface.scrollTop});
}
window.HazzardViewerPlace={capture:captureViewerPlace,restore:restoreViewerPlace,leave:leaveViewer};
// A restored viewer may have no chapter entry under it. Give Close, Escape and
// system Back the same destination even after a cold reopen or a tab switch.
function tableRoute(url,key,value,state){
  if(url.searchParams.has('savedTable'))return;
  if(url.searchParams.get(key)===value){
    const parent=new URL(url);
    parent.searchParams.delete(key);if(key==='table')parent.searchParams.delete('tableSide');
    router.ensureParent(parent);
    return;
  }
  url.searchParams.set(key,value);
  const {hazzardSnapshot,...current}=history.state||{};
  router.commitUI(url,{...current,...state},false);
}
const typedForPhoto=new WeakMap();
// A flowchart or a plate of boxes has its own account in words, or comes from Ham's, whose plates are all drawings.
function writtenPicture(image){
  return !!image.closest('figure')?.querySelector('[data-reader-metadata="figure-words"],.figure-words')||/(?:^|\/)hams8e_/.test(image.dataset.src||image.getAttribute('src')||'');
}
function replacementFor(node){
  return node&&(typedForPhoto.get(node)||typedForPhoto.get(node.closest?.('[data-table-image-alias]')));
}
function openZoom(src,fromNotebook=false,tap=null){
  const typed=typedForPhoto.get(src);
  if(typed){showTable(typed);return;}
  window.HazzardDebug?.study?.media('figure',src,tableHeadings.get(src)?.caption);
  zoomEntry=null;
  if(zoom.open)zoom.close();
  zoomPlace=captureViewerPlace(src);
  const stage=zoom.querySelector('.zoom-stage');stage.replaceChildren();
  const label=src.getAttribute('alt')||src.querySelector(':scope>title')?.textContent||src.getAttribute('aria-label')||'Zoomed figure';
  const title=zoom.querySelector('.zoom-title');
  title.hidden=false;
  const rowTitle=src.closest('tr')?.cells[0]?.innerText?.trim();
  const individual=src.closest('td')&&label&&label!=='Zoomed figure';
  title.textContent=individual?[...new Set([rowTitle,label].filter(Boolean))].join(' · '):
    shownName(src.closest('figure')?.querySelector('.reading-table-subject'))||label;
  zoom.setAttribute('aria-label',label);
  const wrong=src.closest('figure')?.querySelector(':scope > .figure-correction'),correction=zoom.querySelector('.zoom-correction');
  correction.hidden=!wrong;correction.textContent=wrong?tableText(wrong).replace(/^Correction\s*/,''):'';
  const caption=zoom.querySelector('.zoom-caption');
  const figureCaption=[...src.closest('figure')?.querySelectorAll('figcaption:not([data-table-heading-copy])')||[]].map(c=>c.innerText.trim()).join(' ');
  caption.textContent=/^figure\s+\d+(?:[-–‑]\w+)+\.?$/i.test(figureCaption)?'':figureCaption;
  caption.hidden=!caption.textContent;
  if(src.tagName.toLowerCase()==='img'){loadReadingImage(src);zEl=new Image();zEl.draggable=false;zEl.src=src.src||src.currentSrc;zEl.alt=src.alt||'';zEl._w=src.naturalWidth||Number(src.getAttribute('width'))||src.width;zEl._h=src.naturalHeight||Number(src.getAttribute('height'))||src.height}
  else{const r=src.getBoundingClientRect();zEl=src.cloneNode(true);zEl.setAttribute('aria-label',label);zEl.removeAttribute('aria-haspopup');zEl.setAttribute('width',r.width);zEl.setAttribute('height',r.height);zEl._w=r.width;zEl._h=r.height}
  zLastTap.t=0;zEl.setAttribute('class','zoom-img');zEl.removeAttribute('tabindex');zEl.removeAttribute('role');zEl.removeAttribute('data-unit');zEl.removeAttribute('data-marked');zEl.style.width=zEl._w+'px';zEl.style.height=zEl._h+'px';stage.append(zEl);
  zoom.style.setProperty('--fit-height',100*zEl._h/zEl._w+'vw');
  zoom.querySelector('.table-bookmark')?.remove();
  if(tableRecords.has(src))zoom.querySelector('.zoom-close').before(tableBookmarkButton(tableRecords.get(src)));
  HazzardControls.viewer(zoom);
  const shown=src.getBoundingClientRect();
  zFit(false,true);
  // A diagram drawn at less than half its size cannot be read whole. The tap says which part he wants, large enough to read
  // and small enough to show its neighbours. Fit shows it all.
  if(tap&&shown.width&&zEl._w>=2*shown.width&&zs.base<.6&&writtenPicture(src)){
    const stage=zoom.querySelector('.zoom-stage'),space=stage.clientHeight-zoom.querySelector('.zoom-caption').offsetHeight;
    zs.scale=.8;zs.opened=0;
    zs.x=stage.clientWidth/2-(tap.x-shown.x)/shown.width*zEl._w*zs.scale;zs.y=space/2-(tap.y-shown.y)/shown.height*zEl._h*zs.scale;zApply();
  }
  try{
    if(!fromNotebook){HazzardScreenResume.push({hazzardZoom:1});zoomEntry=location.href;}
  }catch{}
}
// A name as it is read: the corrected word and not the printed one behind it, no note.
function shownName(subject){
  const copy=subject?.cloneNode(true);
  for(const word of copy?.querySelectorAll('.sic-replacement')||[])word.replaceWith(word.dataset.shown);
  for(const note of copy?.querySelectorAll('[hidden],.sic-note,.print-note')||[])note.remove();
  return tableText(copy);
}
window.HazzardOpenZoom=openZoom;
function closeZoom(fromPop){
  if(!zoom.open)return;
   const place=zoomPlace;zoomPlace=null;
   zoom.close();zPtr.clear();
   restoreViewerPlace(place);
  if(!fromPop&&zoomEntry===null&&closeSavedTableRoute())return;
  if(!fromPop&&history.state?.hazzardZoom){
    zoomEntryClosing=zoomEntry===location.href;history.back();
  }
}
zoom.querySelector('.zoom-fit').onclick=()=>{zLastTap.t=0;zFit();};
zoom.querySelector('.zoom-actual').onclick=()=>{
  const stage=zoom.querySelector('.zoom-stage'),space=stage.clientHeight-zoom.querySelector('.zoom-caption').offsetHeight;
  zs.scale=1;zs.x=(stage.clientWidth-zEl._w)/2;zs.y=(space-zEl._h)/2;zApply();
};
zoom.addEventListener('keydown',event=>{
  const direction={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
  if(!direction||event.altKey||event.ctrlKey||event.metaKey||!zEl)return;
  const stage=zoom.querySelector('.zoom-stage');
  zs.x+=direction[0]*stage.clientWidth/5;
  zs.y+=direction[1]*stage.clientHeight/5;
  event.preventDefault();zApply();
});
 zoom.querySelector('.zoom-close').onclick=()=>closeZoom(false);
 for(const [selector,factor] of [['.zoom-out',1/1.25],['.zoom-in',1.25]]){
   zoom.querySelector(selector).onclick=()=>{
     const stage=zoom.querySelector('.zoom-stage').getBoundingClientRect();
     zAbout(stage.x+stage.width/2,stage.y+stage.height/2,factor);
   };
 }
// After a pinch Chrome may omit the compatibility click for the next touch.
const zoomBar=zoom.querySelector('.zoom-bar');let zoomBarTap=null;
zoomBar.addEventListener('touchstart',e=>{
  const t=e.touches[0],button=e.target.closest('button');zoomBarTap=e.touches.length===1&&button?{id:t.identifier,x:t.clientX,y:t.clientY,button}:null;
},{passive:true});
zoomBar.addEventListener('touchcancel',()=>{zoomBarTap=null;});
zoomBar.addEventListener('touchend',e=>{
  const tap=zoomBarTap;zoomBarTap=null;
  if(!tap||e.touches.length)return;
  const t=[...e.changedTouches].find(t=>t.identifier===tap.id);
  if(!t||Math.hypot(t.clientX-tap.x,t.clientY-tap.y)>8||document.elementFromPoint(t.clientX,t.clientY)?.closest('button')!==tap.button)return;
  e.preventDefault();tap.button.click();
},{passive:false});
zoom.addEventListener('cancel',e=>{e.preventDefault();closeZoom(false)});
// The router asks this first on every Back and Forward, before it restores a screen. True means the viewer's own entry
// was left (Close, the phone's Back or the back gesture): only the picture closes and the page stays where it was.
function leaveViewer(){
  const own=zoomEntry!==null&&location.href===zoomEntry&&(zoomEntryClosing||zoom.open);
  zoomEntryClosing=false;zoomEntry=null;
  // Close only the viewer belonging to the page we left.
  if(zoom.open)closeZoom(true);
  return own;
}
addEventListener('resize',()=>{if(zoom.open)zFit(true);});
const zStage=zoom.querySelector('.zoom-stage');let zMulti=false;
zStage.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'&&e.button!==0)return;if(!zPtr.size)zMulti=false;else{zMulti=true;zLastTap.t=0;}zStage.setPointerCapture(e.pointerId);zPtr.set(e.pointerId,{x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY});zPrev=null;
  if(e.pointerType==='touch'&&zPtr.size===1){const now=performance.now();if(now-zLastTap.t<320&&Math.hypot(e.clientX-zLastTap.x,e.clientY-zLastTap.y)<30){if(zs.scale>zs.base*1.05)zFit();else zAbout(e.clientX,e.clientY,2.5);zLastTap={t:0,x:0,y:0}}else zLastTap={t:now,x:e.clientX,y:e.clientY}}});
zStage.addEventListener('pointermove',e=>{if(!zPtr.has(e.pointerId))return;const old=zPtr.get(e.pointerId);zPtr.set(e.pointerId,{...old,x:e.clientX,y:e.clientY});
  const canPan=zs.scale>zs.base*1.01;
  if(zPtr.size>=2){const [p1,p2]=[...zPtr.values()],d=Math.hypot(p1.x-p2.x,p1.y-p2.y),mx=(p1.x+p2.x)/2,my=(p1.y+p2.y)/2;if(zPrev){zs.x+=mx-zPrev.mx;zs.y+=my-zPrev.my;zAbout(mx,my,d/zPrev.d)}zPrev={d,mx,my}}
  else if(canPan){zs.x+=e.clientX-old.x;zs.y+=e.clientY-old.y;zApply()}});
zStage.addEventListener('pointerup',e=>{const info=zPtr.get(e.pointerId);zPtr.delete(e.pointerId);zPrev=null;if(!info||zMulti)return;
  const dy=e.clientY-info.sy,dx=e.clientX-info.sx;
  // As it opened, a wide picture moves only sideways: a pull down closes it like any other.
  if(e.pointerType==='touch'&&(zs.scale<=zs.base*1.01||zs.scale===zs.opened)&&dy>72&&dy>1.5*Math.abs(dx))closeZoom(false);});
zStage.addEventListener('pointercancel',e=>{zPtr.delete(e.pointerId);zPrev=null});
zStage.addEventListener('dblclick',e=>{if(e.target===zStage||e.sourceCapabilities?.firesTouchEvents)return;if(zs.scale>zs.base*1.05)zFit();else zAbout(e.clientX,e.clientY,2.5);});
zStage.addEventListener('wheel',e=>{e.preventDefault();zAbout(e.clientX,e.clientY,e.deltaY<0?1.2:1/1.2)},{passive:false});
readerScroll.addEventListener('click',e=>{const im=e.target.closest('img,svg');if(!im||!reader.copy.contains(im)||im.closest('button,a,summary'))return;const fig=im.closest('svg')||im;e.preventDefault();e.stopPropagation();openZoom(fig,false,e.detail?{x:e.clientX,y:e.clientY}:null)},true);
 const tableVersions=new WeakMap();
 let tableDialog,tableDialogURL,tablePlace,tableScale=1,tableFit=1;
 const tableRecords=new WeakMap(),tableBookmarkRecords=new WeakMap(),tableRoots=new WeakMap();
 const tableHeadings=new WeakMap(),tableOrder=new WeakMap(),knownTableTitles=new Map();
const readingTables=root=>tableOrder.get(root)||[...root.querySelectorAll('table')];
const tableText=node=>node?.textContent.replace(/\s+/g,' ').trim()||'';
 function tableDisplayTitle(record){
  const title=record&&(knownTableTitles.get(record.route+'|'+record.tableId)||record.title)||'Table';
  const caption=record&&new URLSearchParams(record.route).has('concept')?
    title.replace(/ · (?:Deciding rule|הכלל המכריע)$/u,''):title;
  return formatTableCaption(caption);
 }
 function viewerTableTitle(table,withChapter=false){
   const record=tableRecords.get(table),parts=tableHeadings.get(table);
   return [...new Set([withChapter&&parts?.chapter,parts?.caption||tableDisplayTitle(record)].filter(Boolean))].join(' · ');
 }
// Cell edits change the content hash. Reuse an old bookmark only for a
// unique named text table on its original route. Never guess from a position.
// A table that got another name keeps its old bookmark.
const formerTitles={'chapter=59s|FAST stages (Reisberg) — not in Hazzard':'The FAST stages'};
function matchesSavedTable(record,saved){
  return record&&record.route===saved.route&&record.chapter===saved.chapter&&record.title===(formerTitles[saved.route+'|'+saved.title]||saved.title)&&
    record.tableId.split('-')[0]===saved.tableId.split('-')[0];
}
function tableById(root,id,saved){
  const nodes=[...root.querySelectorAll('table,[data-saved-figure]')];
  const exact=nodes.find(node=>tableRecords.get(node)?.tableId===id||tableRecords.get(node)?.continued?.includes(id));
  if(exact||!saved||!/^(?:table|stem)-/.test(id)||bareTitle.test(saved.title)||/^(?:Table|טבלה)$/i.test(saved.title))return exact;
  const named=nodes.filter(node=>matchesSavedTable(tableRecords.get(node),saved));
  return named.length===1?named[0]:null;
}
function savedTableRecord(record,list){
  const match=list.find(item=>item.kind==='table'&&item.route===record.route&&(item.tableId===record.tableId||record.continued?.includes(item.tableId)));
  if(match)return match;
  const root=tableRoots.get(record);
  return list.find(item=>item.kind==='table'&&matchesSavedTable(record,item)&&
    tableRecords.get(tableById(root,item.tableId,item))===record);
}
function paintTableBookmarks(root=document){
  const saved=readJSON(BOOKMARK_KEY,[]);
  for(const button of root.querySelectorAll('.table-bookmark')){
    const record=tableBookmarkRecords.get(button);
    if(record)button.setAttribute('aria-pressed',String(!!savedTableRecord(record,saved)));
  }
}
function tableBookmarkButton(record,he=false,list=readJSON(BOOKMARK_KEY,[])){
  const button=document.createElement('button');
  button.type='button';button.className='table-bookmark';
  button.innerHTML=HazzardIcon('bookmark');
  button.setAttribute('aria-label',record.tableId.startsWith('scan-figure')?'Bookmark figure':he?'שמירת טבלה במחברת':'Bookmark table');
  button.title=button.getAttribute('aria-label');
  tableBookmarkRecords.set(button,record);
  if(list)button.setAttribute('aria-pressed',String(!!savedTableRecord(record,list)));
  button.onclick=()=>{
    const list=readJSON(BOOKMARK_KEY,[]),saved=savedTableRecord(record,list);
    const adding=!saved;
    const key=removals.bookmarkSignature(saved||record),next=list.filter(b=>removals.bookmarkSignature(b)!==key);
    if(adding){
      try{next.unshift({...record,at:Math.max(Date.now(),(removals.read().bookmarks[key]??0)+1)});}
      catch{flash('The table bookmark could not be changed.');return;}
    }
    if(!writeJSON(BOOKMARK_KEY,next)){flash('The table bookmark could not be changed.');return;}
    if(adding)window.HazzardDebug?.study?.mark('bookmark',null,button);
    paintTableBookmarks();refreshSavedPlaces();
  };
  return button;
}
function closeSavedTableRoute(){
  if(!new URL(location.href).searchParams.has('savedTable'))return false;
  if(history.state?.fromTableNotebook)history.back();
  else router.go('?tab=notebook',{replace:true});
  return true;
}
function reopenSavedTable(root,route){
  const params=new URL(location.href).searchParams,id=params.get('savedTable');
  if(!id||!Object.entries(route).every(([key,value])=>(key==='q'?HazzardMCQ.currentId(params.get(key)):params.get(key))===value)||tableDialog?.open||zoom.open)return;
  const address=new URLSearchParams(route).toString();
  const saved=readJSON(BOOKMARK_KEY,[]).find(b=>b.kind==='table'&&b.tableId===id&&b.route===address);
  const item=tableById(root,id,saved);
  if(item?.hasAttribute('data-saved-figure'))openZoom(item,true);
  else if(item)showTable(item);
  else flash('This saved table is no longer available here.');
}
// Keep measurements together without altering the text used for bookmarks,
// marks and search. Slash-separated lists still have normal break points.
const quantity=/\bLVEF[  ]+(?:[<>≤≥=]+[  ]*)?\d+(?:[.,]\d+)?(?:%[–−-]\d+(?:[.,]\d+)?)?%|(?:[<>≤≥=]+[  ]*)?\d+(?:[.,]\d+)?%[–−-]\d+(?:[.,]\d+)?%|(?:(?:[<>≤≥±=]=?[ \u00a0]*)?[−-]?\d+(?:[.,–−-]\d+)*[ \u00a0]+(?:mm ?Hg|mL|dL|L|mEq|mmol|µmol|μmol|mol|mcg|[µμ]g|mg|ng|kg|g|cm|mm|km|m|IU|units?|U|kcal|bpm|beats|Hz|dB|nm|Gy|°[CF]|%|hours?|hrs?|minutes?|mins?|seconds?|secs?|days?|weeks?|months?|years?|yrs?|h|min|s|ממ[״"]כ|סמ[״"]ר|מ[״"][גלמ]|ס[״"]מ|ק[״"]ג|מ\/ש)(?:\/(?:mL|dL|L|kg|m[²2]?|min|h|day))*(?![\p{L}\d]))|(?:[<>≤≥±=]=?[ \u00a0]*[−–-]?|[−–-])\d+(?:[.,–−-]\d+)*(?:[ \u00a0]*%)?|\/(?=\p{L}{2})|(?<=\/min)\/(?=1[.,]73)/giu;
// The slash of a unit (mg/dL) is no place to break a field name, the slash between two words is.
const unitSlash=/(?<=(?:^|[\s(/])(?:mc|[mkµμnp])?(?:g|L|mol|Eq|U|IU|units?|cells?))\/(?=\p{L})/gu;
const fieldName=text=>text.replace(/\bmm Hg\b/g,'mm\u00a0Hg').replace(unitSlash,'/\u2060').replace(/\/(?=\p{L})/gu,'/\u200b');
function prepareReadingGrid(table){
  for(const row of table.tHead?.rows||[]){
    if(!tableText(row)&&!row.querySelector('img,svg,math,button'))row.hidden=true;
  }
  const walker=document.createTreeWalker(table,NodeFilter.SHOW_TEXT);
  const parts=[];
  const textNodes=[];
  while(walker.nextNode())textNodes.push(walker.currentNode);
  for(const node of textNodes){
    // Source links can include long percent-encoded fragments. Break at
    // existing URL separators without changing the copied address.
    const breaks=[...node.data.matchAll(/https?:\/\/\S+/gi)].flatMap(url=>
      [...url[0].matchAll(/[/#?&,=]|%20/gi)].map(part=>url.index+part.index+part[0].length));
    if(breaks.length){
      for(const point of breaks.reverse())if(point<node.length)node.splitText(point).before(document.createElement('wbr'));
      continue;
    }
    const heading=node.parentElement.closest('th');
    if(heading&&/^\d+(?:–\d+|\+)$/.test(node.data.trim())&&/[\u05d0-\u05ea]/.test(heading.parentElement.textContent)){
      heading.dir='ltr';continue;
    }
    if(heading&&/^AHA\/ACC\/HFSA 2022$/.test(node.data.trim())){
      const group=text=>{
        const span=document.createElement('span');span.className='reading-heading-piece';span.textContent=text;return span;
      };
      node.replaceWith(group('AHA/ACC/'),document.createElement('wbr'),group('HFSA 2022'));
      continue;
    }
    if(!/[\d/]/.test(node.data)||node.parentElement.closest('code,pre,button,[data-reader-metadata]'))continue;
    if(heading&&/^(?:mL\/min|mL\/min\/1\.73 m²|mm Hg|mg\/dL)\)?$/.test(node.data.trim().replace(/^\(/,''))){
      const span=document.createElement('span');span.className='reading-quantity';node.before(span);span.append(node);continue;
    }
    for(const match of node.data.matchAll(quantity)){
      if(heading&&match[0]==='/'&&/(?:mL|mg|mmol|kg)$/.test(node.data.slice(0,match.index)))continue;
      parts.push([node,match]);
    }
  }
  for(const [node,match] of parts.reverse()){
    const end=match.index+match[0].length;
    if(match[0]==='/'){node.splitText(end).before(document.createElement('wbr'));continue;}
    if(end<node.length)node.splitText(end);
    const value=match.index?node.splitText(match.index):node;
    const span=document.createElement('span');span.className='reading-quantity';value.before(span);span.append(value);
  }
  // In a Hebrew cell the number stands in a run of its own, and its unit begins the next one: 20 ממ״כ.
  for(const unit of textNodes){
    const own=/^[ \u00a0]*(?:ממ[״"]כ|סמ[״"]ר|מ[״"][גלמ]|ס[״"]מ|ק[״"]ג|מ\/ש)(?!\p{L})/u.exec(unit.data),number=unit.previousSibling;
    if(!own||number?.nodeType!==Node.ELEMENT_NODE||!/\d$/.test(number.textContent))continue;
    if(own[0].length<unit.length)unit.splitText(own[0].length);
    const span=document.createElement('span');span.className='reading-quantity';number.before(span);span.append(number,unit);
  }
  // A column of phrases needs more space than one holding short values.
  // Let the browser measure actual words, typeface and usable column width.
  for(const row of table.rows)for(const cell of row.cells){
    if(cell.colSpan>1||cell.matches('.reading-source-former'))continue;
    const text=tableText(cell);
    if(text.length>32)cell.classList.add('table-prose');
    else if(text.length>12&&/\s/.test(text))cell.classList.add('table-phrase');
  }
}
// One title for the frame, its full-screen view and any new bookmark.
// Ignore generated controls and locator text when identifying a caption.
const nonTitle='[data-reader-metadata],.reading-asked,.exam-count,.pg,button,.sr-only,.reading-source-former,[hidden]';
function titleOf(node){
  if(!node)return '';
  const title=node.querySelector('.reading-fold-label')||node;
  if(!title.querySelector(nonTitle))return tableText(title);
  const clone=title.cloneNode(true);
  clone.querySelectorAll(nonTitle).forEach(n=>n.remove());
  return tableText(clone);
}
function neighbor(wrap,side){
  let node=wrap[side];
  while(node?.matches('[data-reader-metadata],:is(p,span):has(>a.pg:only-child),.reading-source-former,.reading-tested-former'))node=node[side];
  return node;
}
const printedNumber=value=>/^table\s+(\d+[-–.]\d+[a-z]?)(?!\w)/i.exec(value)?.[1].toLowerCase().replace(/[.–]/,'-');
// A descriptive alt may omit the number. The original crop still identifies
// its table and each continuation carries the same number.
const plateNumber=image=>image&&(printedNumber(image.alt)||
  /(?:^|\/)hazzard8e_ch\d+_table-?(\d+-\d+)(?=[_.-])/i.exec(image.dataset.src||image.getAttribute('src'))?.[1]);
function imageBasename(image){
  return (image?.dataset.src||image?.getAttribute('src')||'').split('/').pop().split(/[?#]/,1)[0];
}
function chapterPlateNumber(image,material=reader.copy._readingMaterial){
  const file=imageBasename(image);
  return material?.typedPhotoFiles?.[file]||
    (material?.typedFigureFiles?.[file]?'figure-'+material.typedFigureFiles[file]:null)||plateNumber(image);
}
const diagramNumber=text=>/^figure\s+(\d+[-–.]\d+[a-z]?)(?!\w)/i.exec(text)?.[1].toLowerCase().replace(/[.–]/,'-');
function bookTableAddress(wrap,caption,source){
  const material=reader.copy._readingMaterial;
  function recorded(name,element){
    const anchor=element?.querySelector('[id^="book-figure-"]')?.id.slice(12);
    const figure=anchor||diagramNumber(name);
    if(figure&&material?.figureTables?.[figure])return 'figure-'+figure;
    const number=printedNumber(name);
    return number&&material?.tables?.[number]?number:null;
  }
  // The activity scale has its directions and a numbered key between the caption and the response grid.
  if(material?.tables?.['33-3']&&/^ACTIVITYLEVELOFDIFFICULTY$/i.test(tableText(wrap.querySelector('thead')).replace(/\s+/g,'')))return '33-3';
  const explicit=recorded(caption,source);
  if(explicit)return explicit;
  for(let node=neighbor(wrap,'previousElementSibling'),attempt=0;
      node?.matches('p,figure,.note')&&attempt<3;
      node=neighbor(node,'previousElementSibling'),attempt++){
    const image=node.querySelector('img[alt]'),number=chapterPlateNumber(image);
    if(number)return number;
    const named=recorded(tableText(node),node);
    if(named)return named;
  }
  return null;
}
const bareTitle=/^(?:table|טבלה)\s*\d+(?:[.–-]\d+[a-z]?)?(?:[\s,().–-]|continued|cont|p{1,2}\.?\s*\d+)*$/iu;
const withoutPrintLocator=name=>name.replace(/\s*\(printed\s+[\d–-]+\)$/i,'');
function printedTitle(image,wrap){
  const note=wrap.querySelector('figcaption'),number=plateNumber(image);
  // A scan can have its real title below it, or in a bold lead followed
  // by ordinary prose. Never borrow the caption of the adjoining plate.
  if(number){
    for(const side of ['nextElementSibling','previousElementSibling']){
      const row=neighbor(wrap,side);
      if(!row?.matches('p')||row.querySelector('img,svg'))continue;
      const lead=row.querySelector(':scope > strong,:scope > em');
      if(!lead)continue;
      const line=withoutPrintLocator(titleOf(row));
      if(printedNumber(line)!==number||!isTableHeading(line))continue;
      const title=withoutPrintLocator(titleOf(lead));
      if(title===line||bareTitle.test(title)&&/^TABLE\s+\d+[-–.]\d+[a-z]?\s*■/i.test(line))return row;
      if(printedNumber(title)===number&&!bareTitle.test(title))return lead;
    }
  }
  // A screen-reader copy of the table number can precede the actual title.
  const duplicate=note?.querySelector(':scope > .sr-only');
  if(duplicate&&printedNumber(titleOf(note))===number)duplicate.hidden=true;
  return note;
}
function tableTitle(table,wrap,scan,above,chapter){
  const section=()=>{
    const box=wrap.closest('.study-numbers,details,.law-lesson');
    const heading=[...(box||reader.copy).querySelectorAll('h2,h3,h4,h5,h6')].findLast(h=>h.compareDocumentPosition(wrap)&Node.DOCUMENT_POSITION_FOLLOWING);
    return titleOf(heading||box?.querySelector(':scope > summary'))||notebookTitle(chapter);
  };
  if(scan){
    const source=printedTitle(table,wrap),name=withoutPrintLocator(titleOf(source))||table.alt;
    if(!printedNumber(table.alt)&&plateNumber(table)&&!printedNumber(name)){
      const subject=table.alt.replace(/(?:\s*\(p\.\s*\d+\)|[:,]\s*(?:part \d+,\s*)?p\d+)$/i,'');
      return {caption:'Table '+plateNumber(table)+': '+subject};
    }
    if(bareTitle.test(name)){
      const title=HazzardChapterContent.pictureInfo(table)?.[2];
      return {caption:typeof title==='string'?'Table '+printedNumber(table.alt)+': '+title:table.alt};
    }
    return {caption:name,source};
  }
  const name=above?.matches('p')?titleOf(above):'';
  if(above?.matches('p:not([data-repeated-table-title])')&&!above.querySelector('img,svg')){
    const lead=above.querySelector(':scope > strong,:scope > em');
    const label=withoutPrintLocator(name);
    // A question set entirely as a caption names its answer table, in either direction.
    if(label&&lead&&label===withoutPrintLocator(titleOf(lead))&&(!/[.!]$/.test(label)||isTableHeading(label))){
      return {caption:label,source:above};
    }
    // "**Staging systems (AJCC, UICC)**; the rows are from a 2014 paper": the warning belongs to the name.
    if(label&&lead?.matches('strong')&&!lead.previousSibling?.textContent.trim()&&/^;\s/.test(lead.nextSibling?.textContent||'')&&label.length<=220&&!/[.!]$/.test(label))return {caption:label,source:above};
  }
  // Under the name of its part the table is called what it is.
  if(wrap.closest('.study-numbers'))return {caption:reader.cid==='laws'?section():'Key numbers'};
  for(let node=above,i=0;node&&i<4&&!node.matches('h1,h2,h3,h4,h5,h6,figure,table,.table-wrap');node=node.previousElementSibling,i++){
    if(!node.matches('p,figcaption'))continue;
    const title=titleOf(node);
    if(/^\d+$/.test(reader.cid)&&isTableHeading(title))return {caption:title};
  }
  const headings=[...table.tHead?.rows?.[0]?.cells||[]].map(columnLabel).filter(Boolean);
  // A Study table without a name of its own is called by its heading, a Hebrew one under an English heading by its first column.
  if(/s$/.test(reader.cid)){
    const name=section(),hebrew=/[\u0590-\u05ff]/;
    return {caption:hebrew.test(headings[0])&&!hebrew.test(name)?headings[0]:name};
  }
  return {caption:headings.length?headings.slice(0,3).join(' · '):section()};
}
const numberedTableCaption=/^(Table|טבלה)\s+(\d+(?:[-.–—]\d+[a-z]?)?)(?=\s|[■:—–.,-]|Table\s|$)/iu;
const tableCaptionInitials=new Set('AAA AD AF AGS AMDA APA APOE AUD B12 BMI BP CGA CI CKD COPD COVID CT CNS CIED CIED-IE DICE DKA DLB DNA DOAC DSM DVT ECG EKG EMS FDA FIM GERD GI HAND IDSA SHEA AMDA UTI HADS HAS-BLED HBMC HBV HCV HF HFPEF HDL HFREF HHS HIV IDL IFN LDL VLDL MRSA PVE RBV RNA HSCS ICD ICU IM IV LTSS MRI NIA-AA NPS NSAIDS OH OSA OUD PAD PBS PE PEG PHQ POD PPI PROSPECT PSA PSP REM RZV SD SOAP SPECT SPIKES SUD TIA TPN US VA VAS VTE WHO WOMAC'.split(' '));
const tableCaptionNames=new Map('Alzheimer American Americans Barthel Bates Beers Clostridium Confucius Cornell Fried Harrison Hazzard Helicobacter Jensen Katz Lewy McGill Medicare Mediterranean Mini-Cog Morisky Parkinson Pfeffer Pylori Reisberg Rockwood States United'.split(' ').map(word=>[word.toUpperCase(),word]));
tableCaptionNames.set('NSAIDS','NSAIDs');
tableCaptionNames.set('HFPEF','HFpEF');
tableCaptionNames.set('HFREF','HFrEF');
tableCaptionNames.set('PYLORI','pylori');
for(const word of 'DKA HHS AMI SAAG FTLD ATS ERS GLI GOLD FLIPI MIPI PIT IPS CHD NGS HRQOL PT APTT CTE PLISSIT LUTS AAPT ACC ACO ACP ACR ACS ACTTION AML ANA APS AUA BMD CAD CHF CIDP CRP CSF CVP DFA DLCO EFS EIA ESC ESR FPG GBS GDS HCC HFSA HMO IFA IGRA IPMN IPSS IRB ITT LES LOE LOS LVEF MCN MPI NSAID OGTT ORR PCR PCWP PTH QICH RDI RRR RSV RTC SARC SAVR SCN SNRI SVR TAVR TNM TRM TST URL USPSTF NMDA SIG'.split(' '))tableCaptionInitials.add(word);
for(const word of 'Bilbao-Garay Blatchford Bosch Broca Crohn Glasgow Hispanic Huerta Lankisch Levine Lewy Marton Metalidis Rabinovitz Rockall Thompson Wernicke Bayes Hodgkin McKee'.split(' '))tableCaptionNames.set(word.toUpperCase(),word);
for(const [old,display] of Object.entries({'APTT':'aPTT','HEP-2':'HEp-2','METS':'METs','MPH':'mph','IIA':'IIa','IIX':'IIx'}))tableCaptionNames.set(old,display);

const upperHeaderWord=/(?<![\p{L}\p{N}])[A-Z][A-Z0-9]*(?:-[A-Z0-9]+)*(?:[’']S)?(?![\p{L}\p{N}])/gu;
// Names of more than one word keep their capitals.
const tableCaptionPhrases=['Hartford Hospital','Women’s Health and Aging Study','Diagnostic and Statistical Manual of Mental Disorders','International Society for the Study of Vulvovaginal Disease','CASES approach','who insist'].map(name=>[new RegExp(name,'iu'),name]);
function sentenceCaseHeading(text){
  const firstAt=text.search(/\p{L}/u);
  const plain=text.replace(upperHeaderWord,(printed,offset)=>{
    const own=/[’']S$/.exec(printed)?.[0].toLowerCase()||'',word=own?printed.slice(0,-2):printed;
    const form=HazzardChapterContent.writtenWord(word);
    if(form&&!tableCaptionNames.has(word))return form+own;
    const longName=/^[A-Z]{8,}-\d+$/.test(word);
    const keep=tableCaptionInitials.has(word)||/\d/.test(word)&&!longName||
      word.length<=2&&!own&&!/^(?:A|OF|IN|TO|OR|BY|AS|AT|ON|IS|AN|BE|VS)$/u.test(word);
    const prefix=word.split('-')[0];
    const value=tableCaptionNames.get(word)||(keep?word:word.includes('-')&&tableCaptionInitials.has(prefix)?prefix+word.slice(prefix.length).toLowerCase():word.toLowerCase());
    return (offset===firstAt&&!keep?value[0].toUpperCase()+value.slice(1):value)+own;
  }).replace(/(?<=\d)(?:ST|ND|RD|TH)(?![\p{L}\p{N}])|(?<=\p{L})\((?:S|ES)\)/gu,end=>end.toLowerCase());
  return tableCaptionPhrases.reduce((line,[found,name])=>line.replace(found,name),plain);
}
function columnFootnote(cell){
  return [...cell.querySelectorAll('sup')].map(s=>s.textContent).join(',');
}
// Study pages are typed in mixed case, so a word in capitals there is an
// abbreviation, also when it is the whole column name (DKA beside Check). Only the headings of the printed book need the lowercase form.
// The letter of a footnote, a unit and CrCl are small there as well.
const smallInCapitals=/(?<![\p{L}\p{N}])(?:CrCl|eGFR|(?:mc|[mcdkµμ])?[gL]|min|hr?|mm|cm|mmol|mEq|mmHg)(?![\p{L}\p{N}])/gu;
function typedHeading(cell,text){
  if(!/s$/.test(cell.closest('[data-chapter-id]')?.dataset.chapterId||''))return false;
  const row=(cell.parentElement?.matches('tr')?cell.parentElement:cell).cloneNode(true);
  for(const letter of row.querySelectorAll('sup'))letter.remove();
  // The name of a group stands alone in its row (DORA): the column names show that the table is ours. A printed table keeps its own case.
  const table=cell.closest('table'),head=row.cells?.length===1&&table&&!tableNumber(table)?table.tHead?.textContent:'';
  return /\p{Ll}/u.test([row.textContent||text,head].join(' ').replace(smallInCapitals,''));
}
const printLocator=/\s*(?:\bon\s+)?(?:\bpp?\.\s*\d+(?:\s*[–-]\s*\d+)?(?:,\s*\d{2,4}(?:\s*[–-]\s*\d+)?)*|\b(?:Harrison\s+)?(?:Tables?|Figs?\.|Figures?)\s*\d+-\d+[A-Z]?(?:\s*(?:,|to|and|&|–)\s*\d+-\d+[A-Z]?)*)/g;
function columnLabel(cell){
  const copy=cell.cloneNode(true);
  for(const br of copy.querySelectorAll('br'))br.replaceWith(' ');
  for(const sup of copy.querySelectorAll('sup'))sup.remove();
  let text=HazzardChapterContent.withoutCitationAsides(titleOf(copy));
  if(/^H\d+s$/.test(cell.closest('[data-chapter-id]')?.dataset.chapterId||'')){
    text=text.replace(printLocator,'').replace(/([(\[])[\s,;]+/g,'$1').replace(/[\s,;]+(?=[)\]])/g,'').replace(/\s*(?:\(\)|\[\])/g,'').replace(/[\s,;]+$/,'');
  }
  return typedHeading(cell,text)?text:sentenceCaseHeading(text);
}
function renderColumnCase(cell){
  const bare=cell.cloneNode(true);
  for(const letter of bare.querySelectorAll('sup'))letter.remove();
  const text=tableText(bare);
  if(typedHeading(cell,text)||sentenceCaseHeading(text)===text||cell.querySelector('.table-case-word'))return;
  const walker=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT),parts=[];
  while(walker.nextNode())parts.push(walker.currentNode);
  let first=true;
  for(const node of parts){
    if(node.parentElement.closest('[data-reader-metadata],sup,button'))continue;
    const fragment=document.createDocumentFragment();let at=0;
    for(const match of node.data.matchAll(upperHeaderWord)){
      const word=match[0],start=first&&!/\p{L}/u.test(node.data.slice(0,match.index));
      const value=sentenceCaseHeading((start?'':'X ')+word).replace(/^X /,'');
      fragment.append(node.data.slice(at,match.index));
      if(value!==word){
        const span=document.createElement('span');span.className='table-case-word';
        if(value===word.toLowerCase())span.dataset.case='lower';
        else{span.dataset.case='exact';span.dataset.shown=value;}
        span.textContent=word;fragment.append(span);
      }else fragment.append(word);
      first=false;at=match.index+word.length;
    }
    if(at){fragment.append(node.data.slice(at));node.replaceWith(fragment);}
    if(/\p{L}/u.test(node.data))first=false;
  }
}
// Marks of the one who typed the page are no part of a name.
const plainName=text=>text.replace(/(\S+) \[sic; ([^\]]+)\]/gu,'$2').replace(/:\s*\(continued\):?\s*/i,': ').replace(/\s*\(continued\)/i,'').replace(/, as printed in the table(?:\s*\(p\.\s*\d+\))?/i,'').trim();
function formatTableCaption(value){
  const text=plainName(value);
  if(/^(?:Figure|תרשים)\s+\d/iu.test(text))return text;
  const label=numberedTableCaption.exec(text);
  const normalized=id=>id.toLowerCase().replace(/[.–—]/g,'-');
  const divider=/^\s*[■:—–.,-]+\s*/u;
  let title=label?text.slice(label[0].length).replace(divider,'').trim():text;
  let repeat;
  while(label&&(repeat=numberedTableCaption.exec(title))&&normalized(repeat[2])===normalized(label[2])){
    title=title.slice(repeat[0].length).replace(divider,'').trim();
  }
  const locator=/(\s*(?:\(p{1,2}\.\s*\d+[\d\s.–—-]*\)|,\s*p\d+))$/iu.exec(title);
  // The letter of a footnote and a sample size stay small beside a name in capitals.
  const words=(locator?title.slice(0,locator.index):title).replace(/(?<=[A-Z]{2}|[0-9)])(?=[a-z](?!\p{L}))/gu,'\u200b');
  if(/[A-Z]{2}/u.test(words)&&!/[a-z]/u.test(words.replace(/\u200b[a-z]|\(n\s*=[^)]*\)/gu,''))){
    const plain=sentenceCaseHeading(words).replace(/\u200b/g,'');
    title=plain.replace(/^[\p{P}\s]*\p{L}/u,first=>first.toUpperCase())+(locator?.[0]||'');
  }
  if(!label)return title;
  const prefix=(label[1]==='טבלה'?'טבלה':'Table')+' '+normalized(label[2]);
  return prefix+(title?': '+title:'');
}
// The printed name of a table can carry the letter of its footnote.
function raiseNoteLetter(subject,source){
  for(const note of source?.querySelectorAll('sup')||[]){
    const letter=note.textContent,word=/(\S+)$/u.exec(note.previousSibling?.textContent||'')?.[1];
    if(!word||!/^[a-z]$/i.test(letter))continue;
    const line=subject.lastChild,text=line?.data||'',at=text.toLowerCase().indexOf((word+letter).toLowerCase());
    if(at<0||/^\p{L}/u.test(text.slice(at+word.length+1)))continue;
    const raised=document.createElement('sup');raised.textContent=letter;
    line.data=text.slice(0,at+word.length);
    subject.append(raised,text.slice(at+word.length+1));
  }
}
// One heading and action strip for a table, a plate, a chart or a figure.
function readingTableFrame(item,wrap,bar,caption,source,he=false){
  const display=item.matches('table')?formatTableCaption(caption):caption;
  const title=document.createElement('div'),subject=source&&display===caption?source:document.createElement('bdi');
  title.className='reading-table-title';
  title.setAttribute('role','heading');title.setAttribute('aria-level','3');
  title.dir=bar.dir=he?'rtl':'ltr';
  title.lang=bar.lang=he?'he':'en';
  subject.classList.add('reading-table-subject');
  if(subject!==source){
    subject.textContent=display;
    subject.dataset.readerMetadata='table-title';
    raiseNoteLetter(subject,source);
  }
  if(source){
    source.classList.remove('sr-only');
  }
  subject.dir='auto';
  wrap.classList.add('reading-table-frame');wrap.dir=title.dir;
  const full=bar.querySelector('.open-table');
  const label=he?'מסך מלא':'Full screen';
  if(full){full.innerHTML=HazzardIcon('full');full.setAttribute('aria-label',label+' · '+display);full.title=label;}
  title.append(bar,subject);
  const previous=neighbor(wrap,'previousElementSibling');
  const heading='h2,h3,h4,h5,h6';
  const sameTitle=node=>node&&titleOf(node)===display.trim();
  // A short introduction may separate a section title from the first
  // table. Keep both original nodes in order, once, with their jump IDs.
  const intro=item.matches('table')&&!source&&
    previous?.matches('p:not([hidden],.section-sources,.study-question-row,.article-question)')&&
    !previous.querySelector('img,svg,button,.exam-chip')&&previous.previousElementSibling?.matches(heading)&&
    sameTitle(previous.previousElementSibling)?previous:null;
  // A section title stays a section title. A table without a name of its own under it shows only its icon.
  const near=intro?.previousElementSibling||previous,shared=near?.matches('h2')&&/s$/.test(reader.cid)?null:near;
  if(shared?.matches(heading+',p:has(>strong:only-child)')&&sameTitle(shared)&&
      !subject.matches('[data-marked],:has([data-marked])')){
    if(subject!==source){
      shared.classList.add('reading-table-subject');
      subject.replaceWith(shared);
      if(intro)wrap.prepend(intro);
      if(shared.matches(heading)){
        title.removeAttribute('role');title.removeAttribute('aria-level');
      }
    }else if(!shared.matches(heading+',[data-marked],:has([data-marked])')){
      shared.dataset.tableHeadingCopy='';
    }
  }
  // A table that opens a fold of the same name does not say the name again under it.
  if(subject!==source&&previous?.matches('.reading-guide > summary')&&sameTitle(previous)&&!subject.matches('[data-marked],:has([data-marked])')){
    subject.hidden=true;title.removeAttribute('role');title.removeAttribute('aria-level');
  }
  // A table without a title of its own took the title of its section. The heading above already says it: not a second time.
  if(!source&&item.matches('table')&&subject.parentElement===title){
    const above=[...wrap.closest('#copy')?.querySelectorAll('h2,h3,h4')||[]].filter(node=>!node.closest('.reading-table-title')&&(node.closest('[hidden],details:not([open])')?.contains(wrap)??true)&&
      node.compareDocumentPosition(wrap)&Node.DOCUMENT_POSITION_FOLLOWING).at(-1);
    if(sameTitle(above)&&!subject.matches('[data-marked],:has([data-marked])')){
      subject.hidden=true;title.removeAttribute('role');title.removeAttribute('aria-level');title.dataset.saidAbove='';
    }
  }
  wrap.prepend(title);
  if(source&&subject!==source){
    source.dataset.tableHeadingCopy='';
    title.after(source);
  }
  return title;
}
function visualAction(label,cls,click){
  const b=document.createElement('button');b.type='button';b.className=cls;
  b.textContent=label;b.onclick=click;return b;
}
function readingMediaFooter(box){
  let footer=box.querySelector(':scope > .reading-media-footer,:scope > table .reading-more-row .reading-media-footer');
  if(!footer){
    footer=document.createElement('div');footer.className='reading-media-footer';footer.dataset.readerMetadata='media';
    box.append(footer);
  }
  return footer;
}
function guideFor(box,nodes){
  const thing=/^(?:figure|table)/.exec(box.dataset.printedObject)?.[0]||(box.matches('figure')?'figure':'table');
  for(const [isWords,label] of [[false,'How to read this '+thing],[true,'This '+thing+' in words']]){
    const content=nodes.filter(node=>node.matches('.figure-words,[data-reader-metadata="figure-words"]')===isWords);
    if(!content.length)continue;
    const footer=readingMediaFooter(box);
    const topic=!isWords&&tableText(content[0].querySelector('summary')).replace(/\s*\(Tables? .+$/,'');
    const name=/^How to (?:manage chronic noncancer opioids|separate extraabdominal mimics)/i.test(topic)?topic:label;
    let button=[...footer.querySelectorAll('.visual-help')].find(b=>b.textContent===name);
    if(!button){
      button=visualAction(name,'visual-help',()=>HazzardStudyPage.showReadingNote(button,button._guidance));
      button._guidance=[];footer.prepend(button);
    }
    for(const node of content){
      if(!button._guidance.includes(node))button._guidance.push(node);
      node.hidden=true;node._noteButton=button;
    }
  }
}
function listTable(list,number){
  if(number==='47-8'){
    // The authored flat list uses italic headings for the six printed groups.
    let points;
    for(const item of [...list.children]){
      if(item.firstElementChild?.matches('em,i')){
        points=document.createElement('ul');item.append(points);
      }else if(points)points.append(item);
    }
  }
  const grid=document.createElement('table'),body=grid.createTBody();
  for(const item of [...list.children]){
    const row=body.insertRow();
    if(number==='52-1'){
      const category=item.querySelector('em,i');
      if(category){
        const split=document.createRange();
        split.setStart(item,0);split.setEndAfter(category);
        // The colon between the category and its causes is not drawn: the category has a line of its own.
        const rest=document.createTreeWalker(item,NodeFilter.SHOW_TEXT);rest.currentNode=category.lastChild||category;
        let after=rest.nextNode();while(after&&(category.contains(after)||!after.data))after=rest.nextNode();
        if(/^\s*:\s*/.test(after?.data||'')){
          const text=after.splitText(/^\s*:\s*/.exec(after.data)[0].length),sign=document.createElement('span');sign.hidden=true;text.before(sign);sign.append(after);
        }
        const label=document.createElement('th');label.scope='row';
        label.append(split.extractContents());row.append(label);
        if(item.dataset.unit)label.dataset.unit=item.dataset.unit;
      }
    }
    const cell=row.insertCell();
    if(item.id)cell.id=item.id;
    if(item.dataset.unit)cell.dataset.unit=item.dataset.unit;
    const nested=item.querySelector(':scope > :is(ul,ol)');
    if(nested&&nested.previousSibling){
      const label=document.createElement('strong');label.className='row-band';
      while(item.firstChild!==nested)label.append(item.firstChild);
      cell.append(label);
    }
    cell.append(...item.childNodes);
  }
  return grid;
}
function tableFromText(md,beforeRows,afterRows,number,chapter=reader.cid){
  const host=document.createElement('div');
  host.innerHTML=HazzardChapterContent.renderMarkdown(md,chapter,window.HazzardChapterImages);
  const table=host.querySelector('table');
  if(table){
    if(beforeRows)table.createCaption().innerHTML=marked.parse(beforeRows);
    if(afterRows){
      const cell=table.createTFoot().insertRow().insertCell();
      cell.className='printed-notes';
      cell.colSpan=Math.max(1,table.rows[0].cells.length);
      cell.innerHTML=marked.parse(afterRows);
    }
    return table;
  }
  const list=host.querySelector('ul,ol');
  if(!list)return null;
  return listTable(list,number);
}
// Turn line-start bullets into a list while retaining registered spans. A line that the print has numbered needs no dot.
function cellList(cell){
  linesOfCell(cell);
  // A line in brackets belongs to the line before it: 126 mg/dL (7 mmol/L).
  for(const line of cell.querySelectorAll('.cell-line,li')){
    if(!line.previousElementSibling||!/^\((?![\da-z]{1,3}\))/.test(tableText(line)))continue;
    line.classList.add('cell-aside');
    const lines=[...line.parentElement.children].filter(node=>node.matches('.cell-line,li')),alone=lines.filter(node=>!node.matches('.cell-aside')).length===1;
    for(const node of lines)node.classList.toggle('cell-alone',alone);
  }
  // Roman numbers under a letter, and numbers under those (Table 72-1): each level stands further in.
  const roman=/^(?:i{1,3}|iv|vi{0,3}|ix)[.)]\s+\S/;
  const printed=[...cell.querySelectorAll('.cell-line')].map(tableText);
  if(printed.some(text=>/^i[.)]\s/.test(text))&&printed.some(text=>/^a[.)]\s/.test(text))&&!printed.some(text=>/^h[.)]\s/.test(text))){
    let under='',steps=0;
    for(const line of cell.querySelectorAll('.cell-line')){
      const text=tableText(line);
      if(roman.test(text)&&under){line.classList.add('cell-numbered');line.dataset.nested='2';under='roman';}
      else if(/^[a-h][.)]\s/.test(text)){line.classList.add('cell-numbered');line.dataset.nested='1';under='letter';}
      else if(/^\d+[.)]\s/.test(text)&&under==='roman'){line.classList.add('cell-numbered');line.dataset.nested='3';steps++;}
      else if(/^\d+[.)]\s/.test(text))line.classList.add('cell-numbered');
    }
    return;
  }
  let numbered=false;
  const points=[...cell.querySelectorAll('.cell-line,li')],lettered=points.some(line=>/^a[.)]\s+\S/i.test(tableText(line)));
  for(const line of points){
    const mark=/^(?:(\d{1,2})|[a-zA-Z])[.)]\s+\S/.exec(tableText(line));
    // Letters begin with a: "S. aureus" is a name.
    if(!mark||!mark[1]&&!lettered||line.querySelector('li'))continue;
    line.classList.add(mark[1]||!numbered?'cell-numbered':'cell-lettered');numbered||=!!mark[1];
  }
  // A word between numbered lines (Plus, Or) is no point.
  if(numbered)for(const line of cell.querySelectorAll('.cell-line'))if(!line.matches('.cell-numbered,.cell-lettered,.cell-aside'))line.classList.add('cell-plain');
}
// The nodes of one printed line in a box of their own, for the helpers that work on a box.
function lineHost(line){
  const host=document.createElement('span');line[0].before(host);host.append(...line);line.splice(0,line.length,host);return host;
}
function hideHyphen(nodes){
  const first=nodes.map(node=>node.nodeType===Node.TEXT_NODE?node:document.createTreeWalker(node,NodeFilter.SHOW_TEXT).nextNode()).find(node=>node?.data.trim()),sign=/^\s*-(?=\p{Lu}\p{Ll})/u.exec(first?.data||'');
  if(!sign)return;
  const rest=first.splitText(sign[0].length),hidden=document.createElement('span');
  hidden.hidden=true;rest.before(hidden);hidden.append(first);
  const at=nodes.indexOf(first);if(at>=0)nodes.splice(at,1,hidden,rest);
}
// Each point has its own line and its dot, so the semicolon that parted them in one line is not shown. The Book keeps its print.
function hideSemicolon(line){
  const walker=document.createTreeWalker(line,NodeFilter.SHOW_TEXT);let last=null;
  while(walker.nextNode())if(walker.currentNode.data.trim()&&!walker.currentNode.parentElement.closest('[hidden]'))last=walker.currentNode;
  const at=last?last.data.search(/;\s*$/u):-1;if(at<0)return;
  const sign=last.splitText(at),hidden=document.createElement('span');hidden.hidden=true;sign.before(hidden);hidden.append(sign);
}
function linesOfCell(cell){
  if(cell.querySelector('ul,ol,.cell-line'))return;
  if(!cell.querySelector('br')){
    hideHyphen([...cell.childNodes]);
    if(/^[•◦▪]\s*/u.test(tableText(cell))){
      const n=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT).nextNode(),mark=n?.data.match(/^\s*[•◦▪]\s*/u);
      if(mark){n.splitText(mark[0].length);const original=document.createElement('span');original.hidden=true;n.before(original);original.append(n);}
    }
    return;
  }
  const lines=[[]];
  for(const node of cell.childNodes){
    if(node.nodeName==='BR')lines.push([]);else lines.at(-1).push(node);
  }
  const value=line=>line.map(n=>n.textContent).join('').trim();
  // "-Watchful waiting": the print sets a hyphen where others set a dot (Figure 65-2). One sign is enough.
  for(const line of lines)hideHyphen(line);
  const bullets=lines.some(line=>/^[•◦▪]/.test(value(line)));
  if(lines.length<2)return;
  // A line that holds only or, + or and belongs to the choice it brings in. Before a printed number it stays a line.
  const joined=new Map();
  for(let i=lines.length-2;i>0;i--){
    const word=value(lines[i]);
    if(!/^(?:or|and|and\/or|plus|[+±])$/i.test(word)||!value(lines[i+1])||/^(?:\d{1,2}|[a-z])[.)]\s/i.test(value(lines[i+1])))continue;
    // The word takes the place of the dot of the line it brings in: that line stays a point.
    const dot=/^[•◦▪]/.exec(value(lines[i+1]))?.[0];
    if(dot){const mark=document.createTextNode(dot+' ');hideBullet(lineHost(lines[i+1]));lines[i].unshift(mark);}
    const space=document.createElement('span');space.dataset.readerMetadata='table';space.textContent=' ';
    const [join]=lines.splice(i,1);lines[i].unshift(...join,space);joined.set(lines[i],/^or$/i.test(word)?'or':'plus');
  }
  const mixed=new Set(joined.values()).size>1;
  if(!bullets){
    cell.replaceChildren();
    for(const line of lines){
      if(!value(line))continue;
      const block=document.createElement('div');block.className='cell-line';block.append(...line);cell.append(block);
      // (A or B) + (C or D): a line between the two groups of choices.
      if(mixed&&joined.get(line)==='plus')block.classList.add('cell-group');
      // The line that opens the others is no point of its own.
      if(/:$/.test(value(line))&&!cell.querySelector('.cell-line ~ .cell-line'))block.classList.add('cell-lead');
      // "Two, 6 months apart:" opens the lines under it that go on with a small letter.
      const small=line=>!!line&&/^\p{Ll}{2}/u.test(value(line)),at=lines.indexOf(line);
      let over=at;while(over>0&&small(lines[over]))over--;
      if(/:$/.test(value(line))&&!small(line)&&small(lines[at+1]))block.classList.add('cell-lead');
      else if(small(line)&&over<at&&/:$/.test(value(lines[over])))block.dataset.nested='1';
      if(/^(?!or\b|and\b|to\b|mg\b|vs\b)[a-z]+(?![A-Za-z\d])/.test(value(line))&&!/^\d+$/.test(reader.cid))HazzardChapterContent.capitalizeBoxStart(block);
    }
    // "3" over "Heavy" is one entry: the score, then what it stands for.
    const pair=cell.querySelectorAll('.cell-line');
    if(pair.length===2&&/^\d{1,2}$/.test(tableText(pair[0]))&&/^\p{L}/u.test(tableText(pair[1])))for(const line of pair)line.classList.add('cell-score');
    // In the Book a bold name without a full stop heads the points under it (Table 18-2: Medications).
    if(/^\d+$/.test(reader.cid)){
      const blocks=[...cell.querySelectorAll('.cell-line')],name=block=>!/^[“"]|[.;:]$/.test(tableText(block))&&tableText(block)&&
        tableText(block)===[...block.querySelectorAll('strong,b')].filter(node=>!node.parentElement.closest('strong,b')).map(tableText).join(' ');
      if(blocks.length>2&&name(blocks[0])&&!name(blocks[1])&&(!cell.closest('td,th')?.cellIndex||/^(?:\d+-(?:day|month|year)\b|For \w+$)/.test(tableText(blocks[0]))))
        for(const block of blocks)if(name(block))block.classList.add('cell-lead');
    }else for(const block of [...cell.querySelectorAll('.cell-line')].slice(0,-1))hideSemicolon(block);
    return;
  }
  cell.replaceChildren();
  const levels='•◦▪';
  let lists=[],base=0;
  for(const line of lines){
    if(!value(line))continue;
    let level=levels.indexOf(value(line)[0]);
    if(level===0&&/^•\s*Elevated BUN\/creatinine ratio\b/i.test(value(line))&&/^Physiologic$/i.test(lists[0]?.lastElementChild?.textContent.trim()||''))level=1;
    // "the third and fourth infusion ..." goes on with the points above it. A title begins with a capital.
    if(level<0&&lists.length&&/^\p{Ll}/u.test(value(line)))level=lists.length-1;
    if(level<0){
      const lead=line.find(n=>n.textContent.trim()),text=value(line),title=document.createElement('div');
      lists=[];
      // "Hip flexion—have patient lie supine ...": the short name is the title, and what to do stands under it in plain type.
      const names=parts=>parts.find(n=>n.textContent.trim())?.matches?.('em,i,strong,b')&&value(parts).length>90&&/^[^—]{1,60}—/.test(value(parts));
      if(text.length>90&&lines.some(names)){
        const named=names(line);
        if(named){title.className='row-band';title.append(lead);cell.append(title);}
        const body=document.createElement('div');body.className='cell-line cell-plain';body.append(...line.filter(n=>!named||n!==lead));cell.append(body);
        const first=named&&document.createTreeWalker(body,NodeFilter.SHOW_TEXT).nextNode(),dash=/^\s*[—–:]\s*/.exec(first?.data||'');
        if(dash){const rest=first.splitText(dash[0].length),hidden=document.createElement('span');hidden.hidden=true;rest.before(hidden);hidden.append(first);}
        continue;
      }
      title.className='row-band';title.append(...line);cell.append(title);continue;
    }
    // The first sign of a list is its outermost, whatever sign the print uses there (Table 30-7).
    if(!lists.length)base=level;
    level=Math.max(0,level-base);
    const depth=Math.min(level,lists.length);
    if(depth===lists.length){
      const list=document.createElement('ul');
      (depth?lists[depth-1].lastElementChild:cell).append(list);lists.push(list);
    }
    lists.length=depth+1;
    const li=document.createElement('li');li.append(...line);
    const first=document.createTreeWalker(li,NodeFilter.SHOW_TEXT).nextNode();
    if(first)first.data=first.data.replace(/^\s*[•◦▪]\s*/,'');
    lists[depth].append(li);
  }
}
const rowLocatorToken='(?:pp?\\.\\s*\\d+(?:\\s*[-–—]\\s*\\d+)?|(?:table|fig(?:ure)?\\.?)\\s+\\d+(?:[-.–—]\\d+[a-z]?)?)';
const rowLocatorOnly=new RegExp('^\\(\\s*'+rowLocatorToken+'(?:\\s*[,;]\\s*'+rowLocatorToken+')*\\s*\\)$','iu');
function separateRowLocator(label){
  const parts=[...label.childNodes].filter(node=>tableText(node)&&
    !node.matches?.('[hidden],[data-reader-metadata],.reading-source-former'));
  const tail=parts.at(-1);
  if(parts.length<2||!rowLocatorOnly.test(tableText(tail))||tail.matches?.('em,i')||tail.querySelector?.('em,i'))return null;
  // Keep the registered citation span and its quote in the original cell.
  if(tail.nodeType===Node.ELEMENT_NODE)tail.classList.add('reading-row-locator');
  else{
    const note=document.createElement('span');note.className='reading-row-locator';
    tail.before(note);note.append(tail);
  }
  return parts.slice(0,-1).map(tableText).join(' ');
}
// The printed review sets a dash where a root goes on over several lines: its further findings stand under the root's name.
function joinDashedRows(table){
  if(!table.closest('#mcqViewport'))return;
  const rows=[...table.tBodies].flatMap(body=>[...body.rows]),dash=cell=>/^[—–]$/.test(tableText(cell));
  if(rows.length<3||dash(rows[0].cells[0])||rows[0].cells.length<4||rows.some(row=>row.cells.length!==rows[0].cells.length||[...row.cells].some(c=>c.colSpan>1||c.rowSpan>1))||rows.filter(row=>dash(row.cells[0])).length<2)return;
  let owner;
  for(const row of rows){
    if(!dash(row.cells[0])){owner=row;continue;}
    for(const [i,cell] of [...row.cells].entries()){
      if(!i||dash(cell)||!tableText(cell))continue;
      const target=owner.cells[i];
      if(dash(target))target.replaceChildren(...cell.childNodes);else target.append(document.createElement('br'),...cell.childNodes);
    }
    row.hidden=true;
  }
}
function groupRepeatedTableLabels(table){
  for(const body of table.tBodies){
    const rows=[...body.rows].filter(row=>!row.hidden&&!row.hasAttribute('data-table-heading-copy'));
    const columns=rows[0]?.cells.length||0;
    if(columns<2||rows.some(row=>row.cells.length!==columns||[...row.cells].some(cell=>cell.rowSpan!==1||cell.colSpan!==1)))continue;
    const groups=[];
    for(const row of rows){
      const cell=row.cells[0],label=tableText(cell);
      // The print abbreviates an AUDIT-C question to Q1, Q2 or Q3 after its first response.
      if(/^Q[1-3]$/.test(label)&&groups.at(-1)?.label.startsWith(label+':')){
        groups.at(-1).rows.push(row);continue;
      }
      if(groups.at(-1)?.label===label)groups.at(-1).rows.push(row);
      else groups.push({label,rows:[row]});
    }
    if(groups.some(g=>!g.label)||!groups.some(g=>g.rows.length>1)||columns===2&&(groups.length>rows.length/2||/^[\d\W]+$/u.test(groups[0].label))||
       groups.some(g=>g.rows.slice(1).some(row=>row.cells[0].matches('[data-marked],[data-mark-key],:has([data-marked],[data-mark-key])'))))continue;
    table.dataset.groupedRows='';
    for(const row of table.tHead?.rows||[])if(row.cells.length===columns){
      row.cells[0].hidden=true;
      if(columns===2&&tableText(row.cells[0])){
        const name=document.createElement('span');name.dataset.readerMetadata='table';name.textContent=columnLabel(row.cells[0])+' · ';
        row.cells[1].prepend(name);
      }
    }
    // Three columns whose second repeats as well (Low-risk, High-risk; Blood, Urine): it stands once over the list of its values.
    if(columns===3)for(const group of groups){
      const runs=[];
      for(const row of group.rows){const text=tableText(row.cells[1]);if(text&&runs.at(-1)?.text===text)runs.at(-1).rows.push(row);else runs.push({text,rows:[row]});}
      group.runs=runs;
    }
    const nested=columns===3&&groups.reduce((sum,group)=>sum+group.runs.length,0)<=rows.length/2&&!rows.some(row=>row.cells[1].matches('[data-marked],:has([data-marked])'));
    if(nested)table.dataset.nestedRows='';
    if(nested)for(const group of groups)for(const run of group.runs){
      const [first,...others]=run.rows,value=first.cells[2];
      const lines=run.rows.map(row=>{const line=document.createElement('div');line.className='cell-line';const cell=row.cells[2];
        for(const attr of cell.attributes)if(attr.name.startsWith('data-')||attr.name==='id')line.setAttribute(attr.name,attr.value);
        line.append(...cell.childNodes);return line;});
      value.removeAttribute('id');value.append(...lines);
      for(const row of others)row.hidden=true;
      if(lines.length===1)lines[0].classList.add('cell-alone');
    }
    for(const group of groups){
      const first=group.rows[0],band=document.createElement('tr');
      band.dataset.groupBand='';
      const header=first.cells[0];header.colSpan=columns-1;
      // "+" or "−" alone names nothing: the name of its column stands before it (HBsAg +).
      const column=table.closest('#mcqViewport')&&/^[+−–±/-]{1,3}$/.test(group.label)&&table.tHead?.rows[table.tHead.rows.length-1].cells[0];
      if(column&&tableText(column)){const name=document.createElement('span');name.dataset.readerMetadata='table';name.textContent=tableText(column)+' ';header.prepend(name);}
      header.classList.add('row-band');band.append(header);first.before(band);
      for(const row of group.rows.slice(1))row.cells[0].hidden=true;
    }
  }
}
// Under the name of a group the first cell that is left names its card: the finding, the drug.
function groupedNames(table,rows,cells){
  if(!table.hasAttribute('data-grouped-rows'))return new Set();
  if(table.hasAttribute('data-nested-rows'))return new Set(rows.filter(row=>!row.hasAttribute('data-group-band')).map(row=>cells(row)[0]));
  const names=[];
  for(const row of rows){
    if(row.hasAttribute('data-group-band'))continue;
    const list=cells(row),text=tableText(list[0]);
    if(list.length<2||list[0].matches('[data-paired-fields]')||list[0].querySelector('ul,ol,p,.cell-line')||!/\p{L}{2}/u.test(text)||text.length>90)return new Set();
    names.push(list[0]);
  }
  // One name can carry a second line (Abaloparatide, approved in some locations). Lines in most of them are lists.
  if(names.filter(name=>name.querySelector('br')).length>names.length/5)return new Set();
  // A value that comes again and again (Yes, High) names nothing.
  return new Set(new Set(names.map(tableText)).size>names.length*.7?names:[]);
}
function splitTableLines(cell){
  const lines=[[]];
  for(const node of cell.childNodes){
    if(node.nodeName==='BR')lines.push([]);else lines.at(-1).push(node);
  }
  return lines.filter(line=>line.some(n=>n.textContent.trim()||n.matches?.('img,svg')));
}
const tableLineText=line=>line.map(n=>n.textContent).join('').trim();
// A printed bullet stays in the text and is not drawn beside ours.
function hideBullet(line){
  const first=document.createTreeWalker(line,NodeFilter.SHOW_TEXT).nextNode(),marker=first?.data.match(/^\s*[•◦▪]\s*/);
  if(!marker)return;
  const tail=first.splitText(marker[0].length),hidden=document.createElement('span');
  hidden.hidden=true;first.before(hidden);hidden.append(first);
  return tail;
}
function moveTableLine(cell,line,cls='cell-line'){
  const block=document.createElement('div');block.className=cls;block.append(...line);cell.append(block);return block;
}
function columnGroups(table){
  const head=table.tHead?.rows[0];
  if(!head)return;
  const cells=[...head.cells],groups=[];
  // A column without a name that holds only and, or: the word stands in front of the value it brings in (Table 79-1).
  const printed=[...table.tBodies].flatMap(body=>[...body.rows]);
  for(const [i,cell] of cells.entries()){
    const column=printed.map(row=>row.cells[i]);
    if(tableText(cell)||!cells[i+1]||!column.some(c=>tableText(c))||!column.every(c=>/^(?:and|or)?$/i.test(tableText(c))))continue;
    for(const word of column)if(word){if(tableText(word))word.nextElementSibling?.prepend(...word.childNodes,' ');word.hidden=true;}
    cell.hidden=true;
  }
  for(const [i,cell] of cells.entries()){
    if(cell.hidden)continue;
    const name=tableText(cell),last=groups.at(-1);
    if(last&&(!name||name===last.name&&name))last.indices.push(i);
    else groups.push({name,indices:[i]});
  }
  const first=table.tBodies[0]?.rows[0];
  const hasGroups=groups.some(group=>group.indices.length>1);
  const subhead=hasGroups&&first&&[...first.cells].some(c=>tableText(c))&&(!['38-7','18-4'].includes(tableNumber(table))||[...first.cells].filter(c=>tableText(c)).length>1)&&[...first.cells].every(c=>!tableText(c)||c.querySelector('strong:only-child')&&tableText(c)===tableText(c.querySelector('strong')));
  if(subhead){
    table.tHead.append(first);
    first.classList.add('table-subhead');
    table.dataset.groupedHead='';
  }
  for(const group of groups){
    if(group.indices.length<2||!group.name)continue;
    const [firstIndex,...otherIndices]=group.indices;
    cells[firstIndex].colSpan=group.indices.length;
    for(const i of otherIndices)cells[i].hidden=true;
    if(subhead)continue;
    // The printed heading spans these cells. Follow its reading order across
    // each line before proceeding to the next, retaining the authored nodes.
    const names=printed.map(row=>tableText(row.cells[0]));
    for(const [at,row] of printed.entries()){
      const all=[...row.cells],left=all[firstIndex];
      if(!left||group.indices.some(i=>!all[i]))continue;
      const lines=group.indices.map(i=>splitTableLines(all[i])),filled=lines.filter(column=>column.length);
      const count=Math.max(...lines.map(x=>x.length));
      // Cells of one length are read across. Of unequal ones each is a list of its own (Table 90-2: what both groups share,
      // the name of the group, its criteria), and the name of the group tells two cards of one name apart.
      const across=filled.every(column=>column.length===count),own=!across&&filled.slice(1).find(column=>column.length===1);
      const add=parts=>{
        const bulleted=/^[•◦▪]/.test(tableLineText(parts)),line=moveTableLine(left,parts);
        if(bulleted)hideBullet(line);else if(!across)line.classList.add('cell-lead');
      };
      if(own&&firstIndex&&[names[at-1],names[at+1]].includes(names[at])){
        const name=document.createElement('span');name.dataset.readerMetadata='table';name.textContent=' · '+tableLineText(own[0]);all[0].append(name);
      }
      left.replaceChildren();
      if(across){for(let i=0;i<count;i++)for(const column of filled)add(column[i]);}
      else for(const column of filled)column.forEach(add);
      left.colSpan=group.indices.length;
      for(const i of otherIndices)all[i].hidden=true;
    }
  }
}
function tableNumber(table){
  const frame=table.closest('.reading-table-frame');
  return printedNumber(frame?.dataset.printedObject||tableHeadings.get(table)?.caption||'');
}
function parallelTableLayout(table){
  const material=reader.copy?._readingMaterial;
  const numbered=material?.parallelTables?.[tableNumber(table)];
  if(numbered)return numbered;
  const headings=[...table.tHead?.rows?.[0]?.cells||[]].map(tableText);
  return material?.namedParallelTables?.find(layout=>layout.headers.length===headings.length&&
    layout.headers.every((label,i)=>headings[i].toLowerCase().startsWith(label.toLowerCase())));
}
function pairedParallelLists(table,heads,rows,layout){
  const header=[...heads.at(-1).cells],body=table.createTBody();
  table.dataset.parallelLists='';
  function move(source,target){
    for(const attr of source.attributes)if(attr.name.startsWith('data-')||attr.name==='id')target.setAttribute(attr.name,attr.value);
    source.removeAttribute('id');target.append(...source.childNodes);
  }
  for(const group of layout.groups){
    const strip=body.insertRow();strip.dataset.groupBand='';
    const title=document.createElement('th');title.className='row-band';
    if(group.titleColumn!==undefined)move(header[group.titleColumn],title);else{
      title.dataset.readerMetadata='table';title.textContent=group.title;
    }
    renderColumnCase(title);strip.append(title);
    const cell=body.insertRow().insertCell(),list=document.createElement('div');
    list.className='parallel-pair-list';list.dataset.pairColumns=group.columns.length;cell.append(list);
    const heading=document.createElement('div');heading.className='parallel-pair-heading';
    for(const [i,column] of group.columns.entries()){
      const label=document.createElement('strong');
      if(group.titleColumn===column){label.dataset.readerMetadata='table';label.textContent=group.firstLabel;}
      else move(header[column],label);
      renderColumnCase(label);heading.append(label);
    }
    list.append(heading);
    for(const original of rows){
      const fields=group.columns.map(i=>original.cells[i]);
      if(fields.every(c=>!tableText(c)||/^[–—-]+$/.test(tableText(c))))continue;
      const row=document.createElement('div');row.className='parallel-pair-row';
      for(const source of fields){
        const field=document.createElement('div');move(source,field);row.append(field);
      }
      list.append(row);
    }
  }
  const originals=table.tFoot||table.createTFoot();
  for(const row of rows){row.hidden=true;originals.append(row);}
  for(const head of heads)head.hidden=true;
}
// Table 75-12 joins its criteria down the columns ("None and", "1 index or"): a card is a risk level with all its criteria.
// The rows of the print stay as they are and stand so in the grid; the cards only draw the cells in the other order.
function cardsByColumn(table,rows,head,cells){
  const raised=text=>[...text].map(letter=>'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲ'['abcdefghij'.indexOf(letter)]||letter).join('');
  table.dataset.byColumn='';
  for(const [column,name] of cells(head).entries())name.style.setProperty('--card-order',column*100);
  for(const [i,row] of rows.entries()){
    const [name,...values]=cells(row),label=name.cloneNode(true);
    for(const letter of label.querySelectorAll('sup'))letter.textContent=raised(letter.textContent);
    for(const [column,cell] of values.entries()){
      cell.style.setProperty('--card-order',(column+1)*100+i+1);cell.dataset.column=fieldName(tableText(label));cell.dataset.field=i;
    }
  }
}
// Table I-6 of the printed review: two lists side by side, each with a bold title, and two more under them. Nothing pairs
// a line of one with the line beside it.
function printedLists(table){
  if(table.tHead||!table.closest('#mcqViewport'))return false;
  const rows=[...table.tBodies].flatMap(body=>[...body.rows]),bold=row=>row.cells.length===2&&[...row.cells].every(cell=>{const strong=cell.querySelector('strong,b');return strong&&tableText(strong)===tableText(cell);});
  if(!rows[0]||!bold(rows[0]))return false;
  table.createTHead().append(rows[0]);
  return true;
}
// A printed table of one row (Table I-7: Venous, Venous and arterial): nothing in it names the row, each column is a list
// under its own name.
function oneRowOfLists(table){
  if(!table.closest('#mcqViewport')||table.tHead?.rows.length!==1)return false;
  const rows=[...table.tBodies].flatMap(body=>[...body.rows]),head=[...table.tHead.rows[0].cells];
  return rows.length===1&&head.length>1&&rows[0].cells.length===head.length&&[...head,...rows[0].cells].every(cell=>cell.colSpan===1&&cell.rowSpan===1&&tableText(cell));
}
// Table III-2 of the printed review: a bold title over one column, one over two columns, and a part under them as wide as
// the table. Every column stands as a list of its own under its title, none is left out.
function spannedLists(table){
  if(table.tHead||!table.closest('#mcqViewport'))return false;
  const rows=[...table.tBodies].flatMap(body=>[...body.rows]),bold=cell=>{const strong=cell.querySelector('strong,b');return !!strong&&tableText(strong)===tableText(cell);};
  const titles=[...rows[0]?.cells||[]],width=titles.reduce((sum,cell)=>sum+cell.colSpan,0);
  if(titles.length<2||width===titles.length||!titles.every(bold))return false;
  const wide=row=>row.cells.length===1&&row.cells[0].colSpan>=width,end=rows.findIndex((row,i)=>i&&wide(row)),columns=rows.slice(1,end<0?undefined:end),under=end<0?[]:rows.slice(end);
  if(!columns.length||columns.some(row=>row.cells.length!==width)||!under.every(wide))return false;
  const body=table.createTBody();table.dataset.parallelLists='';
  const title=source=>{
    const row=body.insertRow(),th=document.createElement('th');row.dataset.groupBand='';th.className='row-band';
    th.append(...source.childNodes);row.append(th);
  };
  const list=(sources,name)=>{
    const cell=body.insertRow().insertCell();
    if(name){const label=document.createElement('strong');label.dataset.readerMetadata='table';label.textContent=name;moveTableLine(cell,[label]).classList.add('parallel-line-title');}
    for(const source of sources)for(const parts of splitTableLines(source)){const lines=parts.filter(node=>node.matches?.('p'));for(const line of lines.length>1?lines.map(node=>[node]):[parts])hideBullet(moveTableLine(cell,line));}
  };
  let at=0;
  for(const source of titles){
    title(source);
    for(let i=0;i<source.colSpan;i++)list(columns.map(row=>row.cells[at+i]),source.colSpan>1?'Column '+(i+1):'');
    at+=source.colSpan;
  }
  for(const row of under)if(bold(row.cells[0]))title(row.cells[0]);else list([row.cells[0]]);
  const originals=table.tFoot||table.createTFoot();
  for(const row of rows){row.hidden=true;originals.append(row);}
  return true;
}
function parallelColumns(table,layout){
  if(layout?.practice)layout=undefined;
  if(layout?.byColumn||layout?.shared||layout?.shortNames)return;
  if(spannedLists(table))return;
  const lists=printedLists(table)||oneRowOfLists(table);
  if(!lists&&table.closest('#mcqViewport,#flashcardView')||!layout&&table.closest('.study-numbers')||table.querySelector('[data-paired-fields]'))return;
  const heads=[...table.tHead?.rows||[]],bottom=heads.at(-1);
  if(!bottom||bottom.cells.length<2)return;
  const allRows=[...table.tBodies].flatMap(b=>[...b.rows]).filter(r=>!r.hidden);
  if(!allRows.length||!layout&&!lists&&(allRows.length>1||comparesEditions(tableHeadings.get(table)?.caption||'')))return;
  if(layout?.groups){pairedParallelLists(table,heads,allRows,layout);return;}
  const same=(a,b)=>a.toLowerCase()===b.toLowerCase();
  const boundary=layout?.before&&allRows.find(row=>same(tableText(row.cells[0]),layout.before));
  if(layout?.before&&!boundary&&!same(tableText(bottom.cells[0]),layout.firstHeading))return;
  const rows=boundary?allRows.slice(0,allRows.indexOf(boundary)):[...allRows];
  if(!rows.length)return;
  const headings=[...bottom.cells].filter(c=>!c.hidden&&(!layout?.before||tableText(c)));
  // Table 59-4 prints no column names: what stands on top are the first two entries of its lists.
  const unnamed=layout?.itemsInHead||headings.every(c=>!tableText(c));
  if(layout?.itemsInHead)for(const row of heads.splice(0)){for(const cell of row.cells)renderColumnCase(cell);rows.unshift(row);}
  const span=boundary?boundary.cells.length:1;
  const strongOnly=cell=>{
    const strong=cell.querySelector('strong,b');
    return !!strong&&tableText(strong)===tableText(cell);
  };
  const sections=[{heads:headings,rows:[]}];
  for(const [i,row] of rows.entries()){
    const cells=[...row.cells].filter(c=>!c.hidden);
    if(i>0&&i<rows.length-1&&cells.length>=2&&new Set(cells.map(tableText)).size>1&&cells.every(strongOnly)){
      sections.push({heads:cells,rows:[]});
    }else sections.at(-1).rows.push(row);
  }
  const upper=heads.length>1?[...heads[0].cells].filter(c=>!c.hidden).flatMap(c=>Array(c.colSpan).fill(sentenceCaseHeading(tableText(c)))):[];
  const body=table.createTBody();
  table.dataset.parallelLists='';
  if(boundary){
    table.dataset.parallelPrefix='';
    table.insertBefore(body,rows[0].parentElement);
    // The second set of column names governs the row-wise part only.
    for(const cell of [...boundary.cells]){
      if(cell.matches('th'))continue;
      const th=document.createElement('th');th.scope='col';
      for(const attr of cell.attributes)th.setAttribute(attr.name,attr.value);
      th.append(...cell.childNodes);cell.replaceWith(th);
    }
    table.tHead.append(boundary);
    table.insertBefore(table.tHead,body.nextElementSibling);
  }
  function addEntries(container,sourceRows,column){
    let previous='',entries=0;
    // How deep the print sets each line under its heading.
    const levels=layout?.levels?.[column];
    for(const old of sourceRows){
      const cell=[...old.cells].filter(c=>!c.hidden)[column],text=tableText(cell);
      if(!cell||!text||/^[–—-]$/.test(text)||layout?.deduplicate&&text===previous)continue;
      previous=text;
      const lines=splitTableLines(cell);
      if(tableNumber(table)==='83-1')for(let i=0;i<lines.length-1;i++){
        if(tableLineText(lines[i])==='Chronic: ischemic and hypertensive'&&tableLineText(lines[i+1])==='cardiomyopathies'){
          const space=document.createElement('span');space.dataset.readerMetadata='table';space.textContent=' ';
          lines[i].push(space,...lines.splice(i+1,1)[0]);
        }
      }
      for(const [i,parts] of lines.entries()){
        const line=moveTableLine(container,parts);
        hideBullet(line);
        // A line without a dot over lines with one names them (Common, Uncommon).
        const dotted=parts=>!!parts&&/^[•◦▪]/.test(tableLineText(parts));
        if(lists&&/^(?:Assessment|Radiology)$/.test(tableLineText(parts))||/:$/.test(tableLineText(parts))&&(lines[i+1]||sourceRows.slice(sourceRows.indexOf(old)+1).some(row=>tableText([...row.cells].filter(c=>!c.hidden)[column])))||!dotted(parts)&&(dotted(lines[i+1])||lines.length===1&&sourceRows.some(row=>row!==old&&/^[^•]+•/.test(tableText([...row.cells].filter(c=>!c.hidden)[column])))))line.classList.add('cell-lead');
        const level=levels?.[entries++];if(level)line.dataset.nested=level;
        if(!i)for(const attr of cell.attributes)if(attr.name.startsWith('data-')||attr.name==='id')line.setAttribute(attr.name,attr.value);
        if(!i)cell.removeAttribute('id');
        if(parts.some(n=>n.matches?.('strong,b')&&tableText(n)===tableLineText(parts)))line.classList.add('parallel-line-title');
      }
    }
  }
  if(layout?.groupByFirst){
    const groups=[];
    for(const row of rows){
      const first=row.cells[0],label=tableText(first);
      if(groups.at(-1)?.label===label)groups.at(-1).rows.push(row);
      else groups.push({label,first,rows:[row]});
    }
    for(const group of groups){
      const strip=body.insertRow();strip.dataset.groupBand='';
      const title=document.createElement('th');title.className='row-band';title.append(...group.first.childNodes);strip.append(title);
      for(let column=1;column<headings.length;column++){
        if(!group.rows.some(row=>tableText(row.cells[column])))continue;
        const header=body.insertRow();header.dataset.groupBand='';
        const name=document.createElement('th');name.className='group-label';name.dataset.readerMetadata='table';name.textContent=columnLabel(headings[column]);header.append(name);
        addEntries(body.insertRow().insertCell(),group.rows,column);
      }
    }
  }else if(unnamed){
    const row=body.insertRow(),container=row.insertCell();
    for(let i=0;i<sections[0].heads.length;i++)addEntries(container,rows,i);
  }else for(const [sectionIndex,section] of sections.entries()){
    for(const [i,source] of section.heads.entries()){
      if(!tableText(source)&&!section.rows.some(r=>tableText([...r.cells].filter(c=>!c.hidden)[i])))continue;
      const label=tableText(source);
      if(label){
        const heading=body.insertRow();heading.dataset.groupBand='';
        const th=document.createElement('th');th.className='row-band';th.colSpan=span;
        if(!sectionIndex&&upper[i]&&upper[i]!==sentenceCaseHeading(label)){
          const prefix=document.createElement('span');prefix.dataset.readerMetadata='table';prefix.textContent=upper[i]+' · ';th.append(prefix);
        }
        th.append(...source.childNodes);renderColumnCase(th);heading.append(th);
      }
      const row=body.insertRow(),container=row.insertCell();
      if(boundary){row.dataset.parallelListBody='';container.colSpan=span;}
      addEntries(container,section.rows,i);
    }
  }
  const originals=table.tFoot||table.createTFoot();
  for(const row of rows){row.hidden=true;originals.append(row);}
  for(const head of heads)head.hidden=true;
}
function tickTable(table){
  if(table.closest('.reading-table-frame')?.dataset.printedObject!=='table 49-2')return;
  for(const body of table.tBodies)for(const row of body.rows)for(const cell of [...row.cells].slice(1,-1)){
    const text=tableText(cell);if(text&&!/^[▪✓✔√]$/u.test(text))continue;
    const original=document.createElement('span');original.hidden=true;original.append(...cell.childNodes);
    const label=document.createElement('span');label.dataset.readerMetadata='table';label.textContent=text?'Yes':'No';cell.append(original,label);
  }
}
// Clindamycin OR Cephalexin in one cell and their two doses in the next: each choice is one line with its own dose and route.
function pairOptions(rows,at){
  const options=rows.map(row=>{
    const names=[],doses=row.cells[at+1]?splitTableLines(row.cells[at+1]):[];let join=null;
    for(const line of row.cells[at]?splitTableLines(row.cells[at]):[]){
      if(/^or$/i.test(tableLineText(line))){join=line;continue;}
      names.push({line,join});join=null;
    }
    return names.length&&names.length===doses.length?{row,names,doses}:null;
  });
  if(options.some(option=>!option)||!options.some(({names})=>names.some(name=>name.join)))return;
  for(const {row,names,doses} of options){
    const cell=row.cells[at],dose=row.cells[at+1];
    cell.replaceChildren();cell.dataset.pairedFields='';cell.colSpan=2;dose.hidden=true;
    for(const [i,{line,join}] of names.entries()){
      const pair=document.createElement('div'),value=document.createElement('div');pair.className='drug-dose-pair paired-option';value.className='paired-value';
      if(join){const space=document.createElement('span');space.dataset.readerMetadata='table';space.textContent=' ';line.unshift(...join,space);}
      moveTableLine(pair,line,'paired-name');moveTableLine(value,doses[i],'paired-line');pair.append(value);cell.append(pair);
    }
  }
}
function pairDrugLines(table){
  const head=[...table.tHead?.rows||[]].at(-1);
  if(!head||head.cells.length<2)return;
  const labels=[...head.cells].map(tableText);
  const second=labels.findIndex((label,i)=>i&&/^(?:antibiotic|drug|agent)s?$/i.test(label)&&/^dos(?:e|age|ing)/i.test(labels[i+1]||''));
  if(second>0)pairOptions([...table.tBodies].flatMap(body=>[...body.rows]),second);
  const antibodyPair=/^autoantibody$/i.test(labels[0])&&/^target autoantigen\b/i.test(labels[1]);
  if(!antibodyPair&&(!/drug|agent|class|insulin|test|practice|target autoantigen/i.test(labels[0])||
     !/dos(?:e|age|ing)|onset|frequency/i.test(labels[1])))return;
  const columns=antibodyPair&&/^frequency/i.test(labels[2]||'')?[1,2]:[1];
  for(let i=2;!antibodyPair&&i<labels.length&&/dos(?:e|age|ing)|onset|peak|duration|frequency/i.test(labels[i]);i++)columns.push(i);
  const trim=line=>tableLineText(line).replace(/^[•◦▪]\s*/,'');
  const bullet=line=>/^[•◦▪]/.test(tableLineText(line));
  const addLine=(target,line)=>{hideBullet(moveTableLine(target,line,'paired-line'));};
  for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
    const cells=[...row.cells],first=cells[0];
    if(!first||columns.some(i=>!cells[i]||cells[i].hidden))continue;
    const names=splitTableLines(first);
    if(names.length<2)continue;
    const category=names.length>1&&!bullet(names[0])&&(names.slice(1).some(bullet)||names[0].some(n=>n.matches?.('em,i,strong,b'))||/^ARS[—–-]/i.test(trim(names[0])))?names.shift():null;
    const separators=new Map();for(let i=names.length-1;i>0;i--)if(/^or$/i.test(trim(names[i]))){separators.set(names[i-1],names.splice(i,1)[0]);}
    const details=[],routes=[];
    for(const i of columns){
      const lines=splitTableLines(cells[i]);
      const route=/^(?:Oral|Injection|IV|IM)$/i.test(trim(lines[0]||[]))?lines.shift():null;
      const grouped=[];
      for(let k=0;k<lines.length;k++){
        const line=lines[k],text=trim(line);
        // Printed maximum-dose continuations stay with their preceding drug.
        if(grouped.length&&/^max(?:imum)?\b/i.test(text))grouped.at(-1).push(line);
        // Semaglutide has oral and injected doses in the printed GLP-1 row.
        else if(category&&/GLP-1 receptor agonists/i.test(trim(category))&&/^oral\s+\d/i.test(text)&&lines[k+1]){
          grouped.push([line,lines[++k]]);
        }else grouped.push([line]);
      }
      details.push(grouped);routes.push(route);
    }
    // In the antibody table, Anti-ARS is the general function row; the
    // eight printed frequencies start with Anti-Jo-1.
    if(antibodyPair&&columns.length===2&&/^Anti-ARS$/i.test(trim(names[0]||[]))&&details[1].length===names.length-1)details[1].unshift([]);
    // "Every 1–2 mo (fasting)", "Every 4–6 mo (HgbA1C)": each value names its own test, and one line holds both tests.
    const tests=details[0].map(group=>/\(([^()]+)\)$/.exec(trim(group[0]))?.[1].toLowerCase());
    if(tests.length>1&&tests.every(Boolean)&&names.some(name=>tests.every(test=>trim(name).toLowerCase().includes(test))))continue;
    const shared=!!category&&/^insulin/i.test(labels[0])&&names.length>1&&details.every(group=>group.length===1);
    if(!names.length||!shared&&details.some(group=>group.length!==names.length))continue;
    // All labels and values retain the actual source nodes and their mark units.
    first.replaceChildren();first.dataset.pairedFields='';
    if(!shared)first.colSpan=1+columns.length;
    if(category){
      const strip=document.createElement('tr');strip.dataset.groupBand='';
      const title=document.createElement('th');title.className='row-band';title.colSpan=cells.length;
      title.append(...category);strip.append(title);row.before(strip);
    }
    if(shared){
      for(const name of names)addLine(first,name);
      continue;
    }
    for(const route of routes)if(route)moveTableLine(first,route,'paired-route');
    for(const [i,name] of names.entries()){
      const pair=document.createElement('div');pair.className='drug-dose-pair';
      if(columns.length>1)pair.classList.add('paired-multiple');
      const left=document.createElement('div');left.className='paired-name';addLine(left,name);pair.append(left);
      for(const [j,group] of details.entries()){
        if(!group[i].length)continue;
        const value=document.createElement('div');value.className='paired-value';
        if(columns.length>1){const label=document.createElement('small');label.dataset.readerMetadata='table';label.textContent=antibodyPair?(j?'Frequency (%)':'Target autoantigen') :sentenceCaseHeading(labels[columns[j]]);value.append(label);}
        for(const line of group[i])addLine(value,line);
        if(group[i].map(tableLineText).join(' ').length>60)value.classList.add('paired-wide');
        pair.append(value);
      }
      first.append(pair);
      if(separators.has(name))moveTableLine(first,separators.get(name),'paired-route');
    }
    for(const i of columns){cells[i].hidden=true;}
  }
}
// Two columns of lines that belong to each other one by one: each outcome stands beside its own range.
const pairedColumns={'15-4':[4,5],'30-12':[0,1],'95-9':[1,2]};
function pairColumns(table,number){
  const columns=pairedColumns[number],head=table.tHead?.rows[0];
  if(!columns||!head)return;
  const labels=[...head.cells].map(columnLabel);
  for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
    const [left,right]=columns.map(i=>row.cells[i]);
    if(!left||!right||left.hidden||right.hidden)continue;
    const names=splitTableLines(left),values=splitTableLines(right),bold=line=>{const all=line.filter(n=>n.textContent.trim());return all.length===1&&all[0].matches?.('strong,b');};
    // In the first column the first line names the card (Gastrointestinal), and the pairs stand under it.
    const first=!columns[0],titles=names.filter((line,i)=>first?!i:bold(line));
    if(values.length<2||names.length-titles.length!==values.length)continue;
    const host=first?right:left;
    host.replaceChildren();
    if(first){left.replaceChildren(...names[0]);}
    for(const line of names){
      if(titles.includes(line)){if(!first)moveTableLine(host,line,'row-band');continue;}
      const pair=document.createElement('div'),name=document.createElement('div'),value=document.createElement('div');
      pair.className='drug-dose-pair';name.className='paired-name';value.className='paired-value';
      name.append(...line);value.append(...values.shift());pair.append(name,value);host.append(pair);
    }
    if(first)continue;
    right.hidden=true;left.colSpan=2;
    row._readingFields=labels.map((label,i)=>i===columns[0]?label+' · '+labels[columns[1]]:label);
  }
}
function splitKeyFacts(value){
  const walker=document.createTreeWalker(value,NodeFilter.SHOW_TEXT),parts=[];let text='';
  while(walker.nextNode()){const n=walker.currentNode;if(n.parentElement.closest('.key-number-source,[data-reader-metadata]'))continue;parts.push([n,text.length]);text+=n.data;}
  const breaks=[...text.matchAll(/(?:[.!?]\s+(?=[A-Z\d])|;\s+)/g)].filter(m=>!/(?:\b(?:vs|e\.g|i\.e|dr|fig|pp?|et al)\.|\d\.)$/i.test(text.slice(0,m.index+1)));
  if(breaks.length<2)return;
  for(const m of breaks.reverse()){
    const pos=m.index+m[0].length,part=parts.findLast(([,at])=>at<=pos);
    if(!part||pos-part[1]>=part[0].length)continue;
    let edge=pos-part[1]?part[0].splitText(pos-part[1]):part[0];
    while(edge.parentNode!==value&&!edge.previousSibling)edge=edge.parentNode;
    if(edge.parentNode===value)edge.before(document.createElement('br'));
  }
  cellList(value);
}
const variableHeadingTables=new Set(['11-1','38-3','64-1']);
const clearLowerHeadingTables=new Set(['8-7','35-3','103-7','100-3','81-5','105-12']);
const descriptiveRowNames=new Set(['96-2','50-4','78-2','11-2']);
function variableColumnHeadings(table,number){
  const initial=[...table.tHead?.rows?.[0]?.cells||[]].map(columnLabel);
  let fields=initial,notes=[...table.tHead?.rows?.[0]?.cells||[]].map(columnFootnote);
  const rows=[...table.tBodies].flatMap(body=>[...body.rows]);
  for(const row of rows){
    const cells=[...row.cells],used=cells.filter(c=>tableText(c));
    const headings=used.length&&used.every(c=>{
      const strong=c.querySelector('strong,b');return strong&&tableText(strong)===tableText(c);
    })&&(!tableText(cells[0])||number==='64-1'&&/^CTE (?:severity|stage)/i.test(tableText(cells[0])));
    if(headings){
      fields=fields.slice();notes=notes.slice();
      if(number==='64-1'){
        fields=cells.map(columnLabel);notes=cells.map(columnFootnote);
        const strip=document.createElement('tr');strip.dataset.groupBand='';
        const label=cells[0];label.colSpan=cells.length;strip.append(label);row.before(strip);
      }else for(const cell of used){fields[cell.cellIndex]=columnLabel(cell);notes[cell.cellIndex]=columnFootnote(cell);}
      row.hidden=true;(table.tFoot||table.createTFoot()).append(row);
    }else if(number==='64-1'&&used.length>1){
      row._readingFields=fields.slice();row._readingNotes=notes.slice();
      // In the grid the names of the columns change in the middle of the table: each value carries its own.
      for(const cell of used)if(cell.cellIndex&&fields[cell.cellIndex])cell.dataset.gridName=fields[cell.cellIndex];
    }else if(number==='64-1'&&used.length===1&&/^•/.test(tableText(used[0]))&&used[0].cellIndex){
      // The ten findings belong to both limits above them, below 5 and 5 or more.
      for(const cell of cells.slice(1))if(cell!==used[0])cell.hidden=true;
      used[0].colSpan=cells.length-1;row._readingFields=[];row._readingNotes=[];
    }else{row._readingFields=number==='38-3'&&/Total Score:/i.test(tableText(row))?[]:fields.slice();row._readingNotes=notes.slice();}
  }
}
function sharedReadingCells(table,number){
  if(!['89-4','28-1','101-4'].includes(number))return;
  const rows=[...table.tBodies].flatMap(b=>[...b.rows]);
  const groups=number==='89-4'?[{first:/^Anastrozole\b/i,last:/^Exemestane\b/i,col:1}]:
    number==='101-4'?[{first:/^Etanercept\b/i,last:/^Golimumab\b/i,col:2,whose:'All five TNF inhibitors'}]:
    [{first:/^Barbiturate.*Thiopental/i,last:/^Benzodiazepine.*Midazolam/i,col:4},
     {first:/^Opioid, naturally occurring/i,last:/^Synthetic opioid: short-acting/i,col:4},
     {first:/^Nondepolarizing Pancuronium/i,last:/^Depolarizing Succinylcholine/i,col:4}];
  for(const group of groups){
    const start=rows.findIndex(r=>group.first.test([...r.cells].map(tableText).join(' ')));
    const end=rows.findIndex((r,i)=>i>=start&&group.last.test([...r.cells].map(tableText).join(' ')));
    const source=rows[start]?.cells[group.col];
    if(!source||end<=start||!tableText(source))continue;
    if(number==='89-4'){
      for(const row of rows.slice(start+1,end+1)){
        const target=row.cells[group.col];if(tableText(target))continue;
        const value=document.createElement('span');value.dataset.readerMetadata='table';value.textContent=tableText(source);target.append(value);
      }
    }else{
      const strip=document.createElement('tr');strip.dataset.groupBand='';
      const cell=strip.insertCell();cell.colSpan=rows[start].cells.length;cell.className='table-shared-text';
      const label=document.createElement('strong');label.dataset.readerMetadata='table';label.textContent=group.whose||columnLabel(table.tHead.rows[0].cells[group.col]);
      cell.append(label,...(group.whose||source.querySelector('br')?[document.createElement('br')]:[]),...source.childNodes);rows[start].before(strip);
    }
  }
}
function formatPushScale(table){
  const rows=[...table.tBodies].flatMap(b=>[...b.rows]);
  const length=rows.find(r=>/^Length$/i.test(tableText(r.cells[0]))),width=rows.find(r=>/^× Width$/i.test(tableText(r.cells[0])));
  if(!length||!width)return;
  const strip=document.createElement('tr');strip.dataset.groupBand='';
  const title=document.createElement('th');title.colSpan=length.cells.length;title.className='row-band';
  title.append(...length.cells[0].childNodes,' ',...width.cells[0].childNodes);strip.append(title);length.before(strip);
  const scale=document.createElement('tr');scale.dataset.parallelListBody='';
  const cell=scale.insertCell();cell.colSpan=length.cells.length;
  const list=document.createElement('div');list.className='push-area-scale';cell.append(list);
  for(const row of [length,width]){
    for(const field of [...row.cells].slice(1)){
      if(!tableText(field)||/^Subscore$/i.test(tableText(field)))continue;
      const entry=document.createElement('div');
      for(const attr of field.attributes)if(attr.name.startsWith('data-')||attr.name==='id')entry.setAttribute(attr.name,attr.value);
      field.removeAttribute('id');entry.append(...field.childNodes);list.append(entry);
    }
  }
  const subscore=[...width.cells].find(c=>/^Subscore$/i.test(tableText(c)));
  if(subscore)cell.append(...subscore.childNodes);
  length.before(scale);
  for(const row of [length,width]){row.hidden=true;(table.tFoot||table.createTFoot()).append(row);}
}
function groupSpecificFields(table,number){
  const rows=[...table.tBodies].flatMap(b=>[...b.rows]);
  if(number==='105-12'){
    for(const row of rows){
      if(row.cells.length!==5||!tableText(row.cells[0]))continue;
      const drug=row.cells[2],dose=row.cells[3];
      if(tableText(drug)===tableText(row.cells[0])&&tableText(dose)){
        const original=document.createElement('span');original.hidden=true;original.append(...drug.childNodes);drug.append(original);
        drug.append(...dose.childNodes);drug.colSpan=2;dose.hidden=true;
        drug.dataset.continuationDose='';
      }
    }
  }
  if(number==='74-1'){
    let context='';
    for(let i=0;i<rows.length-1;i++){
      const row=rows[i],next=rows[i+1],first=row.cells[0];
      if(!tableText(first)||!tableText(row.cells[3])||[...next.cells].slice(0,3).some(c=>tableText(c)))continue;
      const label=tableText(first);
      if(/lipids/i.test(label)&&context){
        const prefix=document.createElement('span');prefix.dataset.readerMetadata='table';prefix.textContent=context+' · ';first.prepend(prefix);
      }else context=label;
      const group=row.cells[3],post=row.cells[4],other=next.cells[3],otherPost=next.cells[4];
      const pairs=[[...group.childNodes],[...post.childNodes],[...other.childNodes],[...otherPost.childNodes]];
      group.replaceChildren();group.colSpan=2;group.dataset.pairedFields='';
      const heading=document.createElement('strong');heading.dataset.readerMetadata='table';heading.textContent='Treadmill test · Posttest likelihood (%)';group.append(heading);
      for(let j=0;j<2;j++){
        const pair=document.createElement('div');pair.className='drug-dose-pair';
        const left=document.createElement('div');left.className='paired-name';left.append(...pairs[j*2]);const right=document.createElement('div');right.append(...pairs[j*2+1]);pair.append(left,right);group.append(pair);
      }
      post.hidden=true;next.hidden=true;(table.tFoot||table.createTFoot()).append(next);i++;
    }
  }
  if(number==='44-4'||number==='33-3')table.dataset.blankGrid=number;
  if(number==='33-3'){
    const frame=table.closest('.reading-table-frame'),note=frame?.previousElementSibling;
    const scale=note?.previousElementSibling,intro=scale?.previousElementSibling;
    if(scale?.matches('ol')&&/^Directions:/.test(tableText(intro))&&/^Note:/.test(tableText(note))){
      table.createCaption().append(intro,scale,note);
    }
  }
  if(number==='38-2'){
    // The AUA response row and its scores are printed in register. Only the first seven questions have scores.
    for(const [i,row] of rows.entries()){
      const points=rows[i+1];
      if(row.cells.length!==7||!points||[...points.cells].map(tableText).join('|')!=='0|1|2|3|4|5|')continue;
      for(const [j,cell] of [...row.cells].slice(0,6).entries()){
        const score=document.createElement('strong');score.append(...points.cells[j].childNodes);
        cell.prepend(score,' · ');
      }
      points.hidden=true;
    }
  }
  if(number==='16-6'){
    let parent;
    for(const row of rows){
      const [first,...rest]=row.cells;
      if(rest.some(c=>tableText(c)))parent=/^(Laboratory tests|Blood level of drug)/i.test(tableText(first))?first:null;
      else if(first.querySelector('strong'))parent=null;
      else if(parent){
        parent.append(document.createElement('br'),...first.childNodes);row.hidden=true;
      }
    }
  }
  if(number==='91-2'||number==='91-3'){
    // The age and HR fields vary. A trial's common lines stand once on the cards, while Grid retains the print.
    let last;
    for(const row of rows){
      const cells=[...row.cells],key=[0,1,2,5,6].map(i=>tableText(cells[i])).join('|');
      if(cells.length!==7||!tableText(cells[4])||!tableText(cells[2])){last=null;continue;}
      if(last?.key===key){
        for(const i of [1,2])cells[i].dataset.trialRepeat='';
        last.cells.slice(5).forEach(c=>c.dataset.trialRepeat='');
      }
      last={key,cells};
    }
  }
}
// "In high-risk patients (...)" between two lists is the title of the list under it.
function listLeads(table){
  for(const lead of table.querySelectorAll('tbody :is(td,th) p')){
    const text=tableText(lead);
    if(lead.nextElementSibling?.matches('ul,ol')&&text.length<=130&&!/[.;,]$/.test(text)&&!lead.matches('.reading-subtitle,.book-lead,.printed-notes *'))lead.classList.add('list-lead');
  }
}
function layoutTableHierarchy(table,number){
  const rows=[...table.tBodies].flatMap(b=>[...b.rows]).filter(r=>!r.hidden);
  const singleGroups=new Set(['36-2','102-3','9-7','62-1','16-3']);
  if(singleGroups.has(number)){
    for(const row of rows){
      const cell=row.cells[0];if(!cell)continue;
      cellList(cell);
      const lines=[...cell.querySelectorAll(':scope > .cell-line')];
      if(lines.length<2)continue;
      lines[0].classList.add('table-hierarchy-parent');
      for(const line of lines.slice(1)){
        line.dataset.tableLevel=/^(?:Primary|Secondary)\b/i.test(tableText(line))&&number==='36-2'?'2':'1';
      }
    }
  }
  if(number==='18-2')for(const row of rows){
    const cell=row.cells[0];cellList(cell);
    for(const line of cell.querySelectorAll('.cell-line')){
      const words=tableText(line);
      if(/^(Wound care|Peripherally inserted central catheter line care|Discharge medication list|Significant medication changes|Scheduled appointments|Laboratory results)$/.test(words))line.classList.add('table-hierarchy-parent','cell-plain');
      if(/^(Dressing type|Dressing schedule|Flushing schedule|Drug name|Dose|Diagnosis and rationale for every medication|Start and stop dates and last dose administered|Change in |Withdrawal of medication|Who$|When$|Where$|Telephone number|Pending results|Follow-up laboratory tests)/.test(words))line.dataset.nested=1;
    }
  }
  if(number==='6-1'){
    const walker=document.createTreeWalker(table,NodeFilter.SHOW_TEXT);
    while(walker.nextNode()){
      const node=walker.currentNode,match=/items to the right/.exec(node.data);
      if(!match)continue;
      const tail=node.splitText(match.index+match[0].length),grid=node.splitText(match.index);
      const phrase=document.createElement('span');phrase.className='grid-direction';phrase.append(grid);
      const cards=document.createElement('span');cards.dataset.readerMetadata='table';cards.className='card-direction';cards.textContent='items below';
      tail.before(phrase,cards);break;
    }
  }
  if(number==='38-4')for(const row of rows){
    const cell=row.cells[0],name=tableText(cell);
    if(!cell.querySelector('strong'))row.dataset.tableLevel=/^\d+\./.test(name)?3:/^(?:i+|iv|v)\./.test(name)?2:1;
  }
  if(number==='104-2')for(const row of rows){
    const label=tableText(row.cells[0]);
    if(!/^(?:Infections|Inflammatory disorders|Malignancy|Other \(pulmonary emboli|No diagnosis)/i.test(label))row.dataset.tableLevel='1';
  }
  if(number==='2-6')for(const row of rows)if(!/^\d+\./.test(tableText(row.cells[0])))row.dataset.tableLevel='1';
  if(number==='2-7'){
    const row=rows.find(r=>/^Any physical activity/i.test(tableText(r.cells[0])));
    if(row){
      const strip=document.createElement('tr');strip.dataset.groupBand='';
      const title=document.createElement('th');title.colSpan=row.cells.length;title.dataset.readerMetadata='table';title.textContent='Physical activity';strip.append(title);row.before(strip);
    }
  }
  if(number==='21-2')for(const row of rows){
    const cell=row.cells[0];if(!cell)continue;cellList(cell);
    for(const band of cell.querySelectorAll('.row-band'))if(/^Percentage reporting/i.test(tableText(band)))band.classList.replace('row-band','table-scale-caption');
  }
  if(/^table I-15\b/i.test(tableHeadings.get(table)?.caption||'')){
    const parents=/^(?:Low Parathyroid Hormone Levels|High Parathyroid Hormone Levels|Parathyroid agenesis|Parathyroid destruction|Reduced parathyroid function|Vitamin D deficiency|Parathyroid hormone resistance syndromes|Drugs|Miscellaneous causes)/i;
    for(const row of rows){
      const text=tableText(row.cells[0]);if(!text)continue;
      if(parents.test(text))row.cells[0].classList.add('table-hierarchy-parent');
      else row.dataset.tableLevel='1';
    }
  }
}
function consolidateScheduleColumns(table){
  const head=table.tHead?.rows[0],rows=[...table.tBodies].flatMap(b=>[...b.rows]);
  for(const index of [3,4]){
    if(!head?.cells[index]||!rows[0]?.cells[index])continue;
    const header=head.cells[index],source=rows[0].cells[index],body=rows.at(-1).parentElement;
    const strip=body.insertRow();strip.dataset.groupBand='';
    const label=document.createElement('th');label.colSpan=3;label.append(...header.childNodes);strip.append(label);
    const row=body.insertRow();row.dataset.parallelListBody='';
    const cell=row.insertCell();cell.colSpan=3;cell.append(...source.childNodes);
    header.hidden=true;for(const original of rows)if(original.cells[index])original.cells[index].hidden=true;
  }
}
function tableHeadingMatchesLaw(table){
  const labels=[...table.tHead?.rows?.[0]?.cells||[]].map(tableText);
  return labels[0]==='סיווג'&&labels[1]==='ההגדרה בנוהל'&&labels[2]==='מה מכריע'&&labels[3]==='סמכות ומימון';
}
// "46%." in a Hebrew cell shows its full stop in front of the number, where it reads as a decimal point.
function hideLastStop(cell){
  const walker=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);let last,text='';
  // The exam link of a Key number stands behind its text and is no part of it.
  while(walker.nextNode())if(!walker.currentNode.parentElement.closest('a,.key-number-source,[data-reader-metadata],[hidden]')){text+=walker.currentNode.data;if(walker.currentNode.data.trim())last=walker.currentNode;}
  text=text.trim();
  if(!/%\.$/.test(text)&&!(text.length<=40&&/\d\.$/.test(text)))return;
  const at=last.data.lastIndexOf('.');
  const stop=at?last.splitText(at):last,hidden=document.createElement('span');
  hidden.hidden=true;stop.before(hidden);hidden.append(stop);
}
let boldRuler;
// The width of a bold text in em, measured in the reading font.
function boldWidth(text){
  if(!boldRuler){boldRuler=document.createElement('canvas').getContext('2d');boldRuler.font='700 100px '+getComputedStyle(document.body).fontFamily;}
  return boldRuler.measureText(text).width/100;
}
const bareValue=/^(?:(?:below|above|under|over|at least|at most|less than|more than|up to)\s+)?[<>≤≥]?\s*\d[\d.,]*\s*(?:%|°C)?(?:\s*(?:[–−-]|to)\s*(?:(?:below|under)\s+)?[<>≤≥]?\s*\d[\d.,]*\s*(?:%|°C)?|\s+or (?:more|less|above|below))?(?:\s*\([^)]*\))?$/i;
// The name of a card has to say what it is. "30 to below 45" needs its eGFR: a short column name stands in front of every
// value, a longer one or one with its unit once above the cards. A bare number of a list joins the name beside it.
function nameCards(table,rows,fields,cells){
  const own=rows.filter(row=>!row.hasAttribute('data-group-band')&&cells(row).length>1),names=own.map(row=>tableText(cells(row)[0]));
  // "Below 30" under Avoid and under Lower the dose: what is done stands in each name.
  if(fields.length===2&&own.length>1&&/^(?:avoid|lower the dose|reduce|stop)$/i.test(fields[1])&&names.every(text=>bareValue.test(text))){
    for(const row of own){const cell=cells(row)[0];cell.dataset.nameOf=fields[1]+(/^\d/.test(tableText(cell))?' at':'');cell.dataset.nameRunsOn='';}
  }
  if(fields.length<3||own.length<2||table.hasAttribute('data-grouped-rows')||own.some(row=>cells(row).some(cell=>cell.colSpan>1||cell.rowSpan>1||cell.hasAttribute('data-paired-fields'))))return;
  const name=fields[0];
  if(/^(?:#|no\.?|number|item|מספר|מס[׳'])?$/iu.test(name)&&names.every(text=>/^\d{1,3}(?:\s*[–,-]\s*\d{1,3})*[.)]?$/.test(text))&&own.every(row=>tableText(cells(row)[1]).length>3)){
    table.dataset.numberedNames='';
    if(fields.length===3)table.dataset.oneValue='';
    for(const row of own)cells(row)[1].classList.add('numbered-name');
  }else if(name&&names.every(text=>bareValue.test(text))&&!/\b(?:year|date|time)\b/i.test(name)){
    const short=name.replace(/\s*\([^()]*\)\s*$/,''),before=short.length<=12&&!/^the\s/i.test(short);
    if(short!==name||!before)table.dataset.nameAbove='';
    if(before)for(const row of own)cells(row)[0].dataset.nameOf=short;
  }
}
// The headings over each column, from the first row to the last, when names run over several columns or rows.
function headingsByColumn(rows){
  const columns=[],taken=[];
  for(const [line,row] of rows.entries()){
    let at=0;
    for(const cell of row){
      while(taken[line]?.[at])at++;
      for(const stop=at+cell.colSpan;at<stop;at++){
        for(let under=line;under<line+cell.rowSpan;under++)(taken[under]||=[])[at]=true;
        (columns[at]||=[]).push(cell);
      }
    }
  }
  return [...columns].map(names=>names||[]);
}
function layoutGrid(table){
  if(table.classList.contains('visual-grid'))return;
  table.classList.add('visual-grid');
  const number=tableNumber(table),parallelLayout=parallelTableLayout(table);
  if(tableHeadingMatchesLaw(table))table.dataset.uniformFields='';
  if(table.closest('.reading-table-frame')?.dataset.printedObject==='figure 46-3')formatPushScale(table);
  if(variableHeadingTables.has(number))variableColumnHeadings(table,number);
  else if(number==='44-4'){
    const head=table.tHead?.rows[0],row=table.tBodies[0]?.rows[0];
    if(head&&row){head.cells[1].colSpan=7;for(const c of [...head.cells].slice(2))c.hidden=true;table.tHead.append(row);}
  }else if(!parallelLayout?.before)columnGroups(table);
  // Keep the printed characters and unit ids. These distinct entries
  // share a line in the publisher's table.
  if(number==='51-2'||number==='64-1'){
    const walker=document.createTreeWalker(table,NodeFilter.SHOW_TEXT);
    const parts=[];
    while(walker.nextNode())parts.push(walker.currentNode);
    for(const node of parts)for(const hit of [...node.data.matchAll(/(?<=Insulin-like growth factors) (?=Transforming growth factor)|(?<=Transforming growth factor) (?=Mechanical force)|(?<=Fibroblast growth factors) (?=Platelet-derived growth factor)|(?<=Superficial NFTs in neocortex) (?=NFTs in locus coeruleus)/gi)].reverse()){
      // The break stands between two lines of the cell, not inside the words of one.
      let tail=node.splitText(hit.index+1);const cell=tail.parentElement.closest('td,th');
      while(tail.parentNode!==cell){
        const parent=tail.parentNode,rest=parent.cloneNode(false);rest.removeAttribute('id');
        while(tail.nextSibling)rest.append(tail.nextSibling);
        rest.prepend(tail);parent.after(rest);tail=rest;
      }
      tail.before(document.createElement('br'));
    }
  }
  // Each heading of Table 72-2 spans two lists: they are one list under it.
  if(number==='72-2')for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
    const [left,right]=row.cells;if(!right||!/^•/.test(tableText(left))||!/^•/.test(tableText(right)))continue;
    left.append(document.createElement('br'),...right.childNodes);
  }
  sharedReadingCells(table,number);
  groupSpecificFields(table,number);
  tickTable(table);
  pairDrugLines(table);
  pairColumns(table,number);
  parallelColumns(table,parallelLayout);
  layoutTableHierarchy(table,number);
  listLeads(table);
  if(number==='41-1')consolidateScheduleColumns(table);
  if(/^קל להתבלבל: תשוש/.test(tableHeadings.get(table)?.caption||''))table.dataset.uniformFields='';
  const headRows=[...table.tHead?.rows||[]];
  const finalHead=headRows.at(-1);
  const keyTable=!number&&!!table.closest('.study-numbers,.cram-numbers');
  if(keyTable&&finalHead){
    const source=[...finalHead.cells].find(c=>/^Source\s*\/\s*Asked$/i.test(tableText(c)));
    if(source){
      for(const row of [...table.tBodies].flatMap(b=>[...b.rows])){
        const cell=row.cells[source.cellIndex],value=row.cells[source.cellIndex-1];
        if(!cell||!value)continue;
        const note=document.createElement('div');note.className='key-number-source';
        for(const attr of cell.attributes)if(attr.name.startsWith('data-')||attr.name==='id')note.setAttribute(attr.name,attr.value);
        cell.removeAttribute('id');note.append(...cell.childNodes);value.append(note);cell.hidden=true;
      }
      source.hidden=true;
      table.dataset.sourceBelow='';
    }
  }
  // The names of the columns printed again in the middle, with a new name for the first (Online tools and calculators).
  if(headRows.length)for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
    const list=[...row.cells],names=[...headRows.at(-1).cells].map(c=>tableText(c).toLowerCase());
    if(row.hidden||list.length<3||list.length!==names.length||!tableText(list[0])||list.slice(1).some((c,i)=>!tableText(c)||tableText(c).toLowerCase()!==names[i+1]))continue;
    list[0].colSpan=list.length;list[0].classList.add('row-band');row.dataset.groupBand='';for(const c of list.slice(1))c.hidden=true;
  }
  // "Grade 3" under each symptom: the card says of which.
  if(number==='107-2'){
    let symptom='';
    for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
      const cell=row.cells[0],text=tableText(cell);
      if(!/^Grade 3/.test(text)){symptom=text;continue;}
      cell.dataset.nameOf=symptom+' ·';
    }
  }
  // A row without a name goes on with the one above it: a single further point joins its field, and a pair of finding and
  // comment keeps together under the same name.
  if(headRows.length&&!table.hasAttribute('data-blank-grid')&&!keyTable){
    let owner=null;
    for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
      const list=[...row.cells];
      if(row.hidden||list.some(c=>c.hidden||c.colSpan>1||c.rowSpan>1)){owner=null;continue;}
      if(tableText(list[0])){owner=list.slice(1).some(c=>tableText(c))?row:null;continue;}
      const own=list.slice(1).filter(c=>tableText(c));
      if(!owner||list[0].querySelector('img,svg,a,button,[id]')||list.length!==owner.cells.length||list.length<3||!own.length)continue;
      if(own.length===1&&/\p{L}{3}.*\s/u.test(tableText(own[0]))&&!/^(?:sub)?total\b/i.test(tableText(own[0]))&&tableText(owner.cells[own[0].cellIndex])){
        const target=owner.cells[own[0].cellIndex];
        if(target.querySelector('ul,ol,p,.cell-line'))continue;
        target.append(document.createElement('br'),...own[0].childNodes);row.hidden=true;
      }else if(own.length===list.length-1&&/^103-3$/.test(number)){row.dataset.continues='';row._readingOwner=owner;}
    }
  }
  for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
    const entries=[...row.cells].filter(c=>!c.hidden);
    if(!row.hidden&&!(number==='37-2'&&tableText(entries[0])==='Medications')&&!table.hasAttribute('data-blank-grid')&&entries.length>1&&tableText(entries[0])&&entries.slice(1).every(c=>!tableText(c)&&!c.querySelector('img,svg,a,button,[data-marked]'))){
      entries[0].colSpan=entries.reduce((n,c)=>n+c.colSpan,0);entries[0].classList.add('row-band');
      row.dataset.groupBand='';for(const c of entries.slice(1))c.hidden=true;
    }
  }
  joinDashedRows(table);
  groupRepeatedTableLabels(table);

  const cells=row=>[...row.cells].filter(c=>!c.matches('[hidden],.reading-source-former'));
  const rows=[...table.tBodies].flatMap(body=>[...body.rows]).filter(row=>!row.hidden);
  const head=[...table.tHead?.rows||[]].filter(r=>!r.hidden&&!r.hasAttribute('data-table-heading-copy')).at(-1);
  let fields=head?cells(head).flatMap(c=>Array(c.colSpan).fill(columnLabel(c))):[];
  // A name that runs over both rows of the heading holds its own column: the names of the lower row stand beside it.
  const tall=[...table.tHead?.rows||[]].filter(r=>!r.hidden&&!r.hasAttribute('data-table-heading-copy'));
  const columnHeads=tall.length>1&&tall.some(r=>cells(r).some(c=>c.rowSpan>1))||tall.length>2?headingsByColumn(tall.map(cells)):null;
  if(columnHeads)fields=columnHeads.map(names=>names.length?columnLabel(names.at(-1)):'');
  const fieldNotes=columnHeads?columnHeads.map(names=>names.length?columnFootnote(names.at(-1)):''):head?cells(head).flatMap(c=>Array(c.colSpan).fill(columnFootnote(c))):[];
  for(const row of table.tHead?.rows||[])for(const cell of row.cells)renderColumnCase(cell);
  const upper=!table.hasAttribute('data-parallel-lists')&&headRows.length>1?cells(headRows[0]).flatMap(c=>Array(c.colSpan).fill(clearLowerHeadingTables.has(number)?columnLabel(c):sentenceCaseHeading(titleOf(c)))):[];
  // Three rows of headings: a value is named by all of them (Proportion of cases · TAVR PVE · N = 295).
  if(upper.length&&tall.length>2)for(const [i,names] of columnHeads.entries())upper[i]=[...new Set(names.slice(0,-1).map(c=>{const name=c.cloneNode(true);for(const letter of name.querySelectorAll('sup'))letter.remove();return sentenceCaseHeading(titleOf(name));}))].filter(Boolean).join(' · ');
  const covered=upper.length?cells(headRows[0]).flatMap(c=>Array(c.colSpan).fill(c.colSpan>1?c:null)):[];
  const clearLower=clearLowerHeadingTables.has(number);
  if(clearLower)for(let i=0;i<upper.length;i++)if(!fields[i])fields[i]=upper[i];
  if(number==='17-2'&&fields[2]==='Setting')fields[2]='Study design';
  if(number==='100-3')table.dataset.sharedHead='';
  if(number==='20-3')table.dataset.sharedOverview='';
  // One long heading for every value (Table 22-3): the headings stand once over the cards, and each value has its first word.
  if(parallelLayout?.shortNames){table.dataset.headKey='';for(const [i,name] of parallelLayout.shortNames.entries())fields[i+1]=name;}
  if(fields.length>2&&fields.slice(1).every(field=>/, median % \(range\)$/i.test(field))){
    const suffix=', median % (range)';
    fields=fields.map((field,i)=>i?field.slice(0,-suffix.length):field);
    table.dataset.statistic=suffix.slice(2);
  }
  if(fields[1]?.startsWith('Favors respiratory')&&fields[2]?.startsWith('Favors cardiovascular'))for(const row of rows){
    for(const cell of row.cells)if(tableText(cell)==='—')cell.dataset.emptyDetail='';
  }
  const columns=Math.max(fields.length,1,...rows.map(row=>cells(row).reduce((n,c)=>n+c.colSpan,0)));
  table.dataset.columns=columns;
  // In the card form the column names stand small at the side, in a column as wide as their longest word.
  sideColumn(table,fields.slice(1).map(fieldName));
  if(columns===2){
    // A grade beside its advice (High, Low) is lost on a line of its own: such a table stays a table.
    const values=rows.filter(row=>!row.hasAttribute('data-group-band')&&row.cells.length===2).map(row=>tableText(row.cells[1]));
    if(values.length&&values.every(text=>text.length<=24)&&!table.closest('.study-numbers,.cram-numbers'))table.dataset.shortValues='';
    const lengths=rows.filter(row=>row.cells.length===2).map(row=>[...row.cells].map(cell=>tableText(cell).length));
    const [names,details]=lengths.reduce(([a,b],[name,detail])=>[a+name,b+detail],[0,0]);
    if(lengths.length&&names<details/2&&lengths.every(([name])=>name<=75))table.dataset.shortLabelColumn='';
    // Short row names in two columns stay a table on the phone too: a narrow first column, one head row and no label
    // repeated under each name (Eias, 31.12.2026). Longer names keep the row-title form when the table is tight.
    const labels=rows.filter(row=>row.cells.length===2).map(row=>tableText(row.cells[0]));
    if(labels.length>1&&names<details&&labels.every(text=>text&&text.length<=22)){
      // As wide as its longest word, and no wider: a name of two words may break between them.
      const words=[...labels,fields[0]||''].flatMap(text=>text.split(/\s+/)).map(boldWidth);
      table.dataset.shortNames='';
      table.style.setProperty('--name-em',Math.max(...words,Math.min(4.8,Math.max(...labels.map(boldWidth)))).toFixed(2));
    }
  }
  if(!descriptiveRowNames.has(number))nameCards(table,rows,fields,cells);
  // What all the percentages count stands in the name of the first column (Mortality).
  if(number==='78-1')table.dataset.nameAbove='';
  if(fields.length>1&&tableHeadings.get(table)?.caption===fields.slice(0,3).join(' · ')&&fields.length<=3)table.dataset.headSaid='';
  if(head&&fields.some(text=>/^AHA\/ACC\/HFSA 2022$/.test(text))&&fields.includes('Phenotype'))
    table.classList.add('reading-definition-grid');
  const keyNumbers=keyTable,keyNumberGrid=columns===2&&keyNumbers;
  // Harrison puts the exam year in the value field already. Keep its visible label and the full grid heading.
  if(!number&&fields[0]==='Measure'&&fields[1]==='Value'&&/^Page\s*\/\s*Asked$/i.test(tableText(finalHead?.cells[2])))table.dataset.valueOnly='';
  if(keyNumberGrid)table.dataset.keyNumberGrid='';
  if(keyNumberGrid||fields.every(x=>!x))table.dataset.omitHead='';
  let carry='',span=0;
  const namedFields=new Set();
  const hebrew=/[\u05D0-\u05EA]/.test(table.rows[0]?.textContent||'');
  const items=groupedNames(table,rows,cells);
  // Two independent fields under a group, or a criterion followed by an imaging choice, need their own labels.
  const paired=columns===2&&(number==='36-1'||number==='38-6'||fields[1]==='Which scan');
  if(paired)table.dataset.pairedLabels='';
  for(const row of rows){
    const shown=cells(row);
    if(!shown.length)continue;
    // A printed line without a word is no card.
    if(shown.every(cell=>!tableText(cell)&&!cell.id&&!cell.querySelector('img,svg,button,a,[id],[data-marked]'))&&!table.hasAttribute('data-blank-grid')){row.hidden=true;continue;}
    const single=shown.length===1,parallelList=row.hasAttribute('data-parallel-list-body'),rowFields=row._readingFields||fields,rowNotes=row._readingNotes||fieldNotes;
    if(row._readingOwner){
      const name=document.createElement('span');name.dataset.readerMetadata='table';name.textContent=tableText(row._readingOwner.cells[0]);shown[0].append(name);shown[0].dataset.again='';
    }
    if(span>0){row.dataset.rowName=carry;span--;}
    let col=row.dataset.rowName?1:0;
    const dashGroups=new Map();
    for(const cell of shown){
      const text=tableText(cell);
      if((col>0||paired||variableHeadingTables.has(number)||number==='57-3')&&!text&&!cell.id&&!cell.querySelector('img,svg,button,a,[id],[data-marked]')){
        cell.dataset.emptyDetail='';
      }
      cellList(cell);
      const lines=hebrew?cell.querySelectorAll('.cell-line,li'):[];
      for(const part of hebrew?lines.length?lines:[cell]:[])hideLastStop(part);
      // "BMI ≤ 24 ≤ 29": the second number is the grip, in kilograms as the note of the chapter says.
      if(number==='8-5')for(const line of cell.querySelectorAll('.cell-line,li')){
        if(/^(?:Males|Females)$/.test(tableText(line)))line.classList.add('cell-lead');
        const text=document.createTreeWalker(line,NodeFilter.SHOW_TEXT).nextNode(),pair=/^(\s*BMI [≤<>]? ?[\d–]+) ?(?=≤ ?\d+\s*$)/.exec(tableText(line));
        if(!pair)continue;
        const say=words=>{const span=document.createElement('span');span.dataset.readerMetadata='table';span.textContent=words;return span;};
        const walker=document.createTreeWalker(line,NodeFilter.SHOW_TEXT);let grip,at=0;
        for(let node;node=walker.nextNode();)if(node.data.includes('≤')){grip=node;at=node.data.lastIndexOf('≤');}
        (at?grip.splitText(at):grip).before(say('· grip '));
        line.append(say(' kg'));
      }
      // The heading of this column says what the numbers under each finding are, and the cards do not show it.
      if(number==='100-3'&&col===0)for(const line of cell.querySelectorAll('.cell-line'))if(/^\(\d[\d.]* \[/.test(tableText(line))){
        const label=document.createElement('span');label.dataset.readerMetadata='table';label.textContent='Odds ratio [95% CI] ';line.prepend(label);
      }
      for(const hr of cell.querySelectorAll('hr'))hr.hidden=true;
      const heading=cell.querySelector(':scope > strong:only-child');
      if(row.hasAttribute('data-group-band')||!parallelList&&single&&!cell.hasAttribute('data-paired-fields')&&(cell.colSpan>=columns&&columns>1||heading&&tableText(heading)===text)){
        cell.classList.add('row-band');
        if(row.hasAttribute('data-group-band'))renderColumnCase(cell);
      }else if(!parallelList&&!cell.hasAttribute('data-paired-fields')&&!table.hasAttribute('data-grouped-rows')&&col===0&&columns>1){
        if(number==='57-3'&&!text)cell.dataset.emptyDetail='';
        else if(number==='89-4'||number==='35-3')cell.classList.add('row-name');
        else if(cell.querySelector('.cell-line')){
          // On a Study page a first cell without a bold title or a colon lists equal things, so every line is the row's name.
          if(/s$/.test(cell.closest('[data-chapter-id]')?.dataset.chapterId||'')&&!cell.querySelector('.cell-line strong')&&!/:$/.test(tableText(cell.querySelector('.cell-line'))))cell.classList.add('row-name');
          // Three numbered effects with one implication (Table 84-2), four lettered answers: each is the row's name.
          else if([...cell.querySelectorAll('.cell-line')].every(line=>line.matches('.cell-numbered,.cell-lettered')))cell.classList.add('row-name');
          else{const first=cell.querySelector('.cell-line');first.classList.add('row-band');cell.dataset.rowTitleDetail='';}
        }else if(!cell.querySelector('p,ul,ol')){
          cell.classList.add('row-name');
          // "**Zoster** (recombinant)": the name is the bold part, and what stands beside it is plain.
          if([...cell.children].some(node=>node.matches('strong')&&tableText(node)&&tableText(node)!==text))cell.dataset.rowNameLead='';
        }else if(cell.querySelector(':scope > :is(p,strong,em)'))cell.querySelector(':scope > :is(p,strong,em)').classList.add('row-band');
      }else if(!paired&&col===0&&items.has(cell))cell.classList.add('item-name');
      else if(!parallelList&&rowFields[col]&&!cell.hasAttribute('data-paired-fields')){
        let label=rowFields[col];
        if(number==='5-1'&&/^Age-adjusted ratio/i.test(tableText(row.cells[0]))){
          label='Age-adjusted ratio · '+(col<=2?'1960':'2017');
        }else if(number==='35-3'&&col>0)label+=' · % (95% CI)';
        else if(number==='105-12'&&col===1)label='Intensive phase (2 months) · Daily dose';
        else if(number==='105-12'&&cell.hasAttribute('data-continuation-dose'))label='Continuation phase (6 months) · Daily dose';
        else if(number==='81-5'&&col===1&&row.cells[2]&&!tableText(row.cells[2])&&!tableText(row.cells[3]))label='Chronic airflow obstruction';
        label=fieldName(label);
        cell.dataset.column=namedFields.has(col)?label.replace(/\s*(\([^()]+\)|\[[^\[\]]+\])\s*$/u,(suffix,aside)=>
          HazzardChapterContent.isCitationAside(aside)?'':suffix):label;
        cell.dataset.field=col;
        if(hebrew&&/^\d+(?:–\d+|\+)$/.test(label))cell.dataset.column='\u2066'+label+'\u2069';
        if(rowNotes[col])cell.dataset.columnNote=rowNotes[col];
        namedFields.add(col);
      }
      if(paired&&col===0&&!row.hasAttribute('data-group-band')&&!cell.classList.contains('row-name')){
        cell.dataset.column=fieldName(rowFields[0]);cell.dataset.field=0;
      }
      if(col===0&&(descriptiveRowNames.has(number)||/^SAAG\b/i.test(rowFields[0]||''))&&text&&rowFields[0]&&!row.hasAttribute('data-group-band')){
        const label=document.createElement('span');label.dataset.readerMetadata='table';
        const field=columnLabel(head.cells[0]);
        label.textContent=field.replace(/walking speed\s*m\/s/i,'Walking speed, m/s')+': ';
        (cell.querySelector(':scope > .row-band')||cell).prepend(label);
      }
      if(col>0&&cell.dataset.column&&!cell.dataset.columnNote&&/^[—–-]$/.test(text)){
        const group=covered[col]||null;
        if(!dashGroups.has(group))dashGroups.set(group,[]);
        dashGroups.get(group).push(cell);
      }
      if(single&&cell.querySelector(':scope>strong:first-child + ul'))cell.firstElementChild.classList.add('row-band');
      if(cell.matches('.row-name')&&/\([^)]{40,}\)\s*$/u.test(text)){
        const walker=document.createTreeWalker(cell,NodeFilter.SHOW_TEXT);
        const parts=[];let all='';
        while(walker.nextNode()){const n=walker.currentNode;parts.push([n,all.length]);all+=n.data;}
        const pos=all.search(/\([^)]{40,}\)\s*$/u),part=parts.findLast(([,at])=>at<=pos);
        if(part&&pos>0){
          const range=document.createRange();range.setStart(part[0],pos-part[1]);range.setEnd(cell,cell.childNodes.length);
          const bracket=document.createElement('span');bracket.className='table-row-bracket';bracket.append(range.extractContents());cell.append(bracket);
        }
      }
      const title=cell.matches('.row-name,.row-band')&&separateRowLocator(cell);
      for(const band of cell.querySelectorAll('.row-band'))separateRowLocator(band);
      if(col===0&&cell.rowSpan>1){carry=title||text;span=cell.rowSpan-1;}
      if(!cell.matches('.row-name,.row-band,.item-name')){
        const value=document.createElement('div');value.className='cell-value';value.append(...cell.childNodes);cell.append(value);
        if(cell.dataset.columnNote){
          const title=document.createElement('div');title.className='table-field-note-label';title.dataset.readerMetadata='table';
          const foot=document.createElement('sup');foot.textContent=cell.dataset.columnNote;
          title.append(cell.dataset.column,foot);cell.prepend(title);
        }
        if(!clearLower&&upper[col]&&upper[col]!==rowFields[col]&&(col===0||upper[col]!==upper[col-1]||col===1&&row.cells[0]?.matches('.row-name'))){
          const band=document.createElement('div');band.className='table-upper-name';band.dataset.readerMetadata='table';band.textContent=upper[col];
          const label=document.createElement('div');label.className='table-lower-name';label.dataset.readerMetadata='table';label.textContent=rowFields[col]||'';
          if(cell.dataset.columnNote){const foot=document.createElement('sup');foot.textContent=cell.dataset.columnNote;label.append(foot);}
          cell.prepend(band,label);
        }
        if(keyNumbers&&cell.querySelector('.cell-value')&&!value.querySelector('ul,ol,br,.cell-line'))splitKeyFacts(value);
      }
      col+=cell.colSpan;
    }
    // Join empty fields only within the same printed group. Its heading stays above the combined label.
    for(const dashes of dashGroups.values()){
      if(dashes.length<2||tall.length>2)continue;
      const label=dashes.map(cell=>cell.dataset.column).join(', ')+': ';
      const first=dashes[0],lower=first.querySelector(':scope > .table-lower-name');
      if(lower)lower.textContent=label;
      else first.dataset.dashes=label;
      for(const cell of dashes.slice(1))cell.dataset.emptyDetail='';
    }
  }
  sayAbove(table,rows,cells);
  if(parallelLayout?.byColumn)cardsByColumn(table,rows,head,cells);
  if(parallelLayout?.shared)shareValues(table,rows,cells,parallelLayout.shared);
  // The notes are as wide as the columns that are left: Table 105-6 folds two into one.
  for(const cell of table.tFoot?.querySelectorAll('.printed-notes')||[])if(cell.colSpan>columns)cell.colSpan=columns;
}
// A comment that the print repeats in row after row (Table 81-5) stands once on the cards, in the first, which says for whom
// else it holds. In the grid each row keeps its own. Only the columns named in data/reading-parallel-tables.json: a dose,
// a treatment or a warning stands on every card it belongs to.
function shareValues(table,rows,cells,shared){
  const list=row=>row.hasAttribute('data-group-band')?[]:cells(row);
  for(let at=0;at<rows.length;at++){
    const first=list(rows[at]);
    for(const [column,cell] of first.entries()){
      const text=tableText(cell);
      if(!column||!shared.includes(cell.dataset.column)||cell.dataset.sharedAbove!==undefined||cell.matches('[data-dashes],[data-empty-detail]'))continue;
      const run=[rows[at]];
      for(let next=at+1;next<rows.length&&list(rows[next]).length===first.length&&tableText(list(rows[next])[column])===text;next++)run.push(rows[next]);
      if(run.length<2)continue;
      const short=c=>tableText(c?.querySelector('.cell-line')||c).split(/\s*\(/)[0],whole=c=>[...c.querySelectorAll('.cell-line')].map(tableText).join(' ')||tableText(c);
      // What tells the cards apart is their name, or the first field that differs (the therapies of dyspnea).
      const named=first.findIndex((c,i)=>i!==column&&new Set(run.map(row=>tableText(list(row)[i]))).size>1);
      // Two cards of one drug (albuterol) go by their whole name, with the brand.
      const own=named<0?'':short(first[named]),names=named<0?[]:[...new Set(run.slice(1).map(row=>list(row)[named]).map(c=>short(c)===own?whole(c):short(c)))].filter(name=>name&&name.length<=60&&name!==whole(first[named]));
      if(!names.length)continue;
      const label=cell.dataset.column+' (also for '+names.join(', ')+')',note=cell.querySelector(':scope > .table-field-note-label')?.firstChild;
      if(note)note.data=label;
      cell.dataset.column=label;cell.dataset.sharedValue='';
      for(const row of run.slice(1))list(row)[column].dataset.sharedAbove='';
    }
  }
}
// "Same as above" on a card sends him back past other cards: the card shows the words it means, and whose they are.
function sayAbove(table,rows,cells){
  const said=new Map();
  for(const row of rows){
    const list=cells(row),name=tableText(list[0]).split(/\s*\(/)[0];
    for(const [i,cell] of list.entries()){
      const value=i&&cell.querySelector(':scope > .cell-value');
      if(!value||!tableText(value))continue;
      if(!/^same as above\.?$/i.test(tableText(value))){said.set(i,{name,value});continue;}
      const source=said.get(i);
      if(!source||!source.name)continue;
      const words=document.createElement('div');words.className='said-above';words.dataset.readerMetadata='table';
      words.append('(same as '+source.name+') ',...source.value.cloneNode(true).childNodes);
      for(const node of words.querySelectorAll('[id],[data-unit],[data-mark-key],[data-marked]'))for(const key of ['id','data-unit','data-mark-key','data-marked'])node.removeAttribute(key);
      value.after(words);
    }
  }
}
const longestWord=text=>Math.max(0,...text.split(/[\s\u200b]+|(?<=[–-])/).map(boldWidth));
function sideColumn(table,names){
  const word=Math.max(0,...names.map(longestWord)),field=Math.max(word,...names.map(text=>boldWidth(text)*.56));
  if(field>5.8)table.style.setProperty('--field-width','calc('+Math.min(field,Math.max(word,8.6)).toFixed(2)+' * var(--field-size) + 2px)');
  else table.style.removeProperty('--field-width');
}
// A text stands beside the name of its field. Where one is longer than eight lines, the texts of its
// table that wrap stand under their names with the whole width, and the titles inside them say again whose they are.
const LONG_FIELD=8;
// A correction in a cell is no text of the table: it does not decide its form.
const correctionHeight=cell=>[...cell.querySelectorAll('.cell-correction')].reduce((sum,note)=>sum+note.offsetHeight+6,0);
function placeCardFields(table,line){
  const cells=[...table.querySelectorAll('tbody td[data-field]')];
  for(const cell of cells)cell.removeAttribute('data-long-field');
  if(table.dataset.columns==='2'&&!table.hasAttribute('data-paired-labels')||table.hasAttribute('data-one-value'))return;
  const shown=cells.filter(cell=>cell.offsetWidth&&!cell.hasAttribute('data-shared-value')),names=new Map(shown.map(cell=>[cell.dataset.field,cell.dataset.column]));
  // A name whose longest word would take more than two fifths of the card stands above its text. It is never cut.
  const size=shown.length?parseFloat(getComputedStyle(shown[0],'::before').fontSize):0,above=new Set([...names].filter(([,name])=>
    longestWord(name)*size+2>Math.max(8.6*size+2,shown[0].clientWidth*.42)).map(([field])=>field));
  for(const cell of shown)if(above.has(cell.dataset.field))cell.dataset.longField='';
  for(const field of above)names.delete(field);
  sideColumn(table,[...names.values()]);
  // A column moves only if a text of it gets shorter there: lists of single words gain nothing from the whole width.
  const high=cell=>Math.round((Math.max(0,...[...cell.querySelectorAll(':scope > :is(.cell-value,.said-above)')].map(text=>text.offsetHeight))-correctionHeight(cell))/line);
  const beside=new Map(shown.filter(cell=>names.has(cell.dataset.field)).map(cell=>[cell,high(cell)]).filter(([,lines])=>lines>1));
  if(![...beside.values()].some(lines=>lines>LONG_FIELD))return;
  for(const cell of beside.keys())cell.dataset.longField='';
  const won=new Map([...beside].map(([cell,lines])=>[cell,lines-high(cell)]));
  const worth=[...beside].some(([cell,lines])=>lines>LONG_FIELD&&won.get(cell)>1),gains=new Set([...won].filter(([,lines])=>lines>0).map(([cell])=>cell.dataset.field)),
    long=worth?[...beside.keys()].filter(cell=>gains.has(cell.dataset.field)):[];
  for(const cell of beside.keys())if(!long.includes(cell))cell.removeAttribute('data-long-field');
  if(!long.length)return;
  sideColumn(table,[...new Set(shown.filter(cell=>names.has(cell.dataset.field)&&!long.includes(cell)).map(cell=>names.get(cell.dataset.field)))]);
  for(const cell of long){
    const title=cell.parentElement.querySelector(':scope > :is(.row-name,.item-name)'),owner=title&&(title.hasAttribute('data-row-name-lead')?tableText(title.querySelector('strong')):tableText(title)).split(/\s*\(/)[0];
    for(const band of cell.querySelectorAll('.row-band'))if(owner&&owner.length<=32&&!tableText(band).includes(owner))band.dataset.owner=owner;
  }
}
function separateCardField(value,line){
  const area=value.getBoundingClientRect(),limit=24*line;
  if(area.height<=limit)return;
  const boundaries=[...value.querySelectorAll('p,li,br,.row-band,.cell-line')]
    .filter(node=>node.getClientRects().length).map(node=>({node,top:node.getBoundingClientRect().top}));
  let start=area.top,last;
  const breaks=[];
  for(const boundary of [...boundaries,{top:area.bottom}]){
    // Keep a complete paragraph or list item together when it fits.
    if(boundary.top-start>limit&&last&&last.top>start+line){
      breaks.push(last.node);start=last.top;
    }
    last=boundary;
  }
  const edges=[area.top,...breaks.map(node=>node.getBoundingClientRect().top),area.bottom];
  const overflow=edges.slice(1).flatMap((end,index)=>end-edges[index]>limit+line?[{top:edges[index],end}]:[]);
  const missingBreaks=[];
  if(overflow.length){
    const walker=document.createTreeWalker(value,NodeFilter.SHOW_TEXT);
    const range=document.createRange();
    let band=0,before='';
    for(let node;band<overflow.length&&(node=walker.nextNode());){
      if(node.parentElement.closest('a,abbr,button,[data-reader-metadata]'))continue;
      for(const word of node.data.matchAll(/\S+/gu)){
        range.setStart(node,word.index);range.setEnd(node,word.index+word[0].length);
        const rect=range.getClientRects()[0];
        if(!rect?.width)continue;
        const opens=/[.!?;:]["”’)\]]*$/.test(before);before=word[0];
        while(band<overflow.length&&rect.top>=overflow[band].end)band++;
        if(band===overflow.length)break;
        const segment=overflow[band];
        if(opens&&rect.top>=segment.top+limit){
          missingBreaks.push({node,at:word.index});segment.top=rect.top;
        }
      }
    }
  }
  // Place a visual break at the next sentence when the source is one long text node, never inside one.
  for(const {node,at} of missingBreaks.reverse()){
    const tail=at?node.splitText(at):node;
    const separator=document.createElement('span');
    separator.dataset.fieldBreak='';separator.dataset.readerMetadata='table';
    separator.setAttribute('aria-hidden','true');tail.before(separator);
  }
  for(const node of breaks){
    if(node.matches('br')){
      const separator=document.createElement('span');
      separator.dataset.fieldBreak='';separator.dataset.readerMetadata='table';
      separator.setAttribute('aria-hidden','true');node.after(separator);
    // The points of a list stand apart already. A wider gap before one of them would part it from its list.
    }else if(!node.matches('li,.cell-line'))node.dataset.fieldBreak='';
  }
}
function fitCardFields(table){
  for(const separator of table.querySelectorAll('[data-field-break]')){
    if(separator.matches('span[data-reader-metadata]'))separator.remove();
    else separator.removeAttribute('data-field-break');
  }
  const fields=[...table.querySelectorAll('tr > :is(td,th) > .cell-value')];
  const line=parseFloat(getComputedStyle(table).lineHeight);
  placeCardFields(table,line);
  for(const value of fields)if(value.offsetWidth)separateCardField(value,line);
}
// The form of a table (Eias, 31.12.2026). Key numbers are cards. Any other table stays a table while each of its cells
// fits into six lines of the phone; with a longer cell, or one too wide, it becomes cards. A table of short cells may
// first draw its columns closer together.
function outgrown(table,limit,line){
  if(table.offsetWidth>limit+1)return true;
  const columns=Number(table.dataset.columns)||1,measure=document.createRange();
  const lines=columns===1?25:table.hasAttribute('data-short-values')?12:6;
  return [...table.rows].some(row=>row.offsetWidth&&[...row.cells].some(cell=>{
    if(cell.scrollWidth>cell.clientWidth+1)return true;
    if(row.parentElement===table.tFoot||columns>1&&cell.colSpan>=columns||row.offsetHeight-17<=lines*line+2)return false;
    measure.selectNodeContents(cell);
    return measure.getBoundingClientRect().height-correctionHeight(cell)>lines*line+2;
  }));
}
function shortCells(table){
  return Number(table.dataset.columns)>2&&!table.hasAttribute('data-grouped-head')&&[...table.tBodies].every(body=>[...body.rows].every(row=>
    [...row.cells].every(cell=>cell.colSpan>1||tableText(cell).length<=34)));
}
function wearForm(table,cards){
  if(table.classList.contains('visual-cards')===cards)return;
  table.classList.toggle('visual-cards',cards);
  if(!cards)return;
  for(const row of table.rows)if(!row.closest('thead')&&row.dataset.rowName)row.classList.add('reading-row-continuation');
  fitCardFields(table);
}
function fitReadingGrid(table){
  if(!table||table.hasAttribute('data-blank-grid'))return;
  if(!table.isConnected||table.closest('[hidden],details:not([open])'))return;
  const box=table.closest('.reading-table-frame');
  if(!box?.clientWidth)return;
  const style=getComputedStyle(table);
  const geometry=box.clientWidth+':'+style.fontSize+':'+style.fontFamily+':'+style.lineHeight;
  if(table.dataset.fitGeometry===geometry)return;
  table.dataset.fitGeometry=geometry;
  table.classList.remove('visual-cards','close-columns');
  const limit=box.clientWidth-parseFloat(style.marginLeft)-parseFloat(style.marginRight),line=parseFloat(style.lineHeight);
  // Where some rows carry their field names (Onset, Peak, Duration), the others do too.
  const named=[...table.querySelectorAll('tbody > tr:not([hidden]) > :first-child[data-paired-fields]:is([colspan])')].length;
  const fixed=table.hasAttribute('data-key-number-grid')||named>0&&[...table.tBodies].some(body=>[...body.rows].some(row=>!row.hidden&&!row.hasAttribute('data-group-band')&&row.cells[0]?.colSpan===1&&row.cells.length>2));
  let cards=fixed||outgrown(table,limit,line);
  if(cards&&!fixed&&shortCells(table)){
    table.classList.add('close-columns');cards=outgrown(table,limit,line);
    if(cards)table.classList.remove('close-columns');
  }
  table._ownCards=cards;
  // Two tables of one section with the same column names take the same form.
  const together=(table._peers||[table]).filter(peer=>peer===table||peer.offsetWidth);
  const form=together.some(peer=>peer._ownCards);
  for(const peer of together)wearForm(peer,form);
}
function pairTables(copy){
  const sections=new Map();let section=null;
  for(const node of copy.querySelectorAll('h2,table.visual-grid')){
    if(node.matches('h2')){if(!node.closest('.reading-table-title'))section=node;continue;}
    const heads=[...node.tHead?.rows[0]?.cells||[]].map(tableText).join('|').toLowerCase();
    if(!heads.replace(/\|/g,''))continue;
    if(!sections.has(section))sections.set(section,new Map());
    const same=sections.get(section);
    if(!same.has(heads))same.set(heads,[]);
    const peers=same.get(heads);peers.push(node);node._peers=peers;
  }
}
function previewRows(box,grid){
  if(grid.closest('.mcq-stem,.mcq-options')||grid.hasAttribute('data-blank-grid'))return;
  const rows=[...grid.tBodies].flatMap(body=>[...body.rows]);
  const entries=rows.filter(row=>!row.hidden&&!row.hasAttribute('data-group-band')&&(!row.hasAttribute('data-table-heading-copy')||
    row.matches('[data-mark-key],[data-marked],.reading-revealed-target')||row.querySelector('[data-mark-key],[data-marked]')));
  // Up to twelve rows stand whole, and a longer table names what it hides: he took the first six rows for the whole
  // table. A printed table of the Book stands whole (Eias, 31.12.2026).
  if(entries.length<=12||/^\d+$/.test(box.closest('#copy')?.dataset.chapterId||''))return;
  const kept=8;
  const he=box.dir==='rtl';
  // Under group names it is the groups that are hidden.
  const named=row=>{if(grid.hasAttribute('data-grouped-rows'))while(row&&!row.hasAttribute('data-group-band'))row=row.previousElementSibling;return tableText(row?.cells[0]);};
  const hidden=[...new Set(entries.slice(kept).map(named).filter(Boolean))];
  let names='';
  for(const name of hidden){if(names&&names.length+name.length>110){names+=' …';break;}names+=(names?', ':'')+name;}
  const all=names?he?'עוד '+(entries.length-kept)+' שורות: '+names:'Show '+(entries.length-kept)+' more: '+names:
    he?'הצגת כל '+entries.length+' השורות':'Show all '+entries.length+' rows';
  const less=he?'הצגת פחות שורות':'Show fewer rows';
  const more=visualAction(all,'reading-more-rows',()=>expand(!box.hasAttribute('data-expanded')));
  more.dataset.readerMetadata='table';
  for(const row of entries.slice(kept))row.dataset.extraRow='';
  for(const row of rows.filter(row=>row.hasAttribute('data-group-band'))){
    const next=rows.slice(rows.indexOf(row)+1).find(candidate=>entries.includes(candidate));
    if(next?.hasAttribute('data-extra-row'))row.dataset.extraRow='';
  }
  function expand(open){
    box.toggleAttribute('data-expanded',open);
    more.setAttribute('aria-expanded',String(open));
    more.textContent=open?less:all;
    if(open){delete grid.dataset.fitGeometry;fitReadingGrid(grid);}
    if(!open&&more.getBoundingClientRect().bottom<readingTopEdge())more.scrollIntoView({block:'center'});
  }
  more.setAttribute('aria-expanded','false');
  if(grid.tFoot?.querySelector('.printed-notes')){
    const control=grid.tFoot.insertRow(0);control.dataset.readerMetadata='table';control.className='reading-more-row';
    const cell=control.insertCell();cell.colSpan=Number(grid.dataset.columns)||1;
    const footer=readingMediaFooter(box);footer.prepend(more);cell.append(footer);
  }else readingMediaFooter(box).prepend(more);
}
function revealRow(node){
  const box=node?.closest?.('.reading-table-frame:not([data-expanded])');
  if(box&&node.closest('[data-extra-row]'))box.querySelector('.reading-more-rows')?.click();
}

function installGrid(box,grid){
  prepareReadingGrid(grid);
  layoutGrid(grid);
  if(grid.hasAttribute('data-blank-grid')){
    const scroll=document.createElement('div');scroll.className='blank-grid-scroll';grid.before(scroll);scroll.append(grid);
  }
  fitReadingGrid(grid);
  previewRows(box,grid);
}
function mciGrid(wrap,source){
  const paragraphs=[];
  let next=neighbor(wrap,'nextElementSibling');
  if(next===source||next?.contains(source))next=neighbor(next,'nextElementSibling');
  while(next?.matches('p:not([data-content-block])')&&paragraphs.length<6){
    paragraphs.push(next);next=neighbor(next,'nextElementSibling');
  }
  if(paragraphs.length!==6||!/^MILD COGNITIVE IMPAIRMENT/i.test(tableText(paragraphs[0]))||
     !paragraphs.at(-1).querySelector('sup'))return null;
  const table=document.createElement('table'),heading=document.createElement('th');
  heading.scope='col';heading.append(paragraphs[0]);table.createTHead().insertRow().append(heading);
  const body=table.createTBody();
  for(const paragraph of paragraphs.slice(1,-1))body.insertRow().insertCell().append(paragraph);
  const foot=table.createTFoot().insertRow().insertCell();foot.className='printed-notes';
  foot.append(paragraphs.at(-1));
  return table;
}
function printedGrid(table,wrap,record,number,order,source){
  const figure=number?.startsWith('figure-');
  const entry=figure?reader.copy._readingMaterial?.figureTables?.[number.slice(7)]:reader.copy._readingMaterial?.tables?.[number];
  const inBook=/^\d+$/.test(reader.cid);
  let grid=inBook&&number==='59-2'?mciGrid(wrap,source):null;
  if(!grid&&inBook&&!figure&&number!=='6-1'&&entry?.rows&&!/^\s*\|/.test(entry.rows)){
    let list=neighbor(wrap,'nextElementSibling');
    if(list===source||list?.contains(source))list=neighbor(list,'nextElementSibling');
    if(list?.matches('ul,ol')&&list.children.length>1){grid=listTable(list,number);list.remove();}
  }
  if(!grid&&entry?.rows)grid=tableFromText(entry.rows,entry.beforeRows,entry.afterRows,number);
  if(!grid)return null;
  tableRecords.set(grid,record);tableHeadings.set(grid,tableHeadings.get(table));order.push(grid);
  return grid;
}
function hideMediaAnnouncement(wrap,kind,number,caption=''){
  if(!number)return;
  for(const side of ['previousElementSibling','nextElementSibling']){
    const line=neighbor(wrap,side);
    if(!line?.matches('p,.note')||line.querySelector('img,svg,table,button,[data-marked],[data-mark-key]')||
       line.matches('[data-marked],[data-mark-key]'))continue;
    const text=tableText(line);
    const lead=/^(Table|Figure)\s+(\d+\s*[-–.]\s*\d+[a-z]?)(?:\s*\(pp?\.\s*[\d–-]+\))?\s*[:.—–]\s*/i.exec(text);
    if(!lead||lead[1].toLowerCase()!==kind.toLowerCase()||
       lead[2].toLowerCase().replace(/\s/g,'').replace(/[–.]/g,'-')!==number)continue;
    const description=text.slice(lead[0].length);
    const normalized=value=>value.replace(/^(?:Table|Figure)\s+[\d–.-]+[a-z]?\s*[:.—–-]\s*/i,'').replace(/\s*\(pp?\.[^)]*\)/gi,'').replace(/[.\s]+$/,'').trim().toLowerCase();
    if(caption&&normalized(text)===normalized(caption)){line.dataset.tableHeadingCopy='';continue;}
    if(line.matches('.note'))continue;
    if(!/\d|[!?]|\.\s+\S/.test(description)&&
      /^(?:what (?:to do|it shows|is included)|side-by-side (?:features|comparison)|uses and limits|examples? of |comparison of |summary of |overview of |criteria for |components of )/i.test(description))
      line.dataset.tableHeadingCopy='';
  }
}
function mountFigure(figure){
  if(figure.classList.contains('reading-table-frame'))return;
  const image=figure.querySelector(':scope > img,:scope > svg');
  if(!image)return;
  const caption=figure.querySelector('figcaption');
  let title=titleOf(caption||image)||image.alt||image.getAttribute('aria-label')||'Figure';
  title=title.replace(/^(Figure\s+\d+)\s*:\s*(\d+[a-z]?)\b/i,'$1-$2');
  const before=figure.previousElementSibling;
  const bare=title.match(/^figure\s+\d+[-–.]\s*\d+[a-z]?\.?$/i)?.[0];
  if(bare&&image.matches('img')){
    const file=(image.dataset.src||image.getAttribute('src')||'').split('/').pop();
    const descriptive=reader.copy._readingMaterial?.figureTitles?.[file]||HazzardChapterContent.pictureInfo(image)?.[2];
    if(typeof descriptive==='string'&&descriptive.trim()){
      title=/^figure\s+\d/i.test(descriptive)?descriptive:bare.replace(/\.$/,'')+': '+descriptive;
    }
  }
  title=plainName(title.replace(/^(Figure\s+\d+)\s*:\s*(\d+[a-z]?)\b/i,'$1-$2'));
  const notes=reader.copy._readingMaterial?.corrections,wrong=notes?.[/^figure\s+\d+[-–.]\s*\d+[a-z]? \(continued\)/i.exec(image.alt||title)?.[0].toLowerCase()]||notes?.[/^figure\s+\d+[-–.]\s*\d+[a-z]?/i.exec(title)?.[0].toLowerCase()];
  if(wrong)title=title.replace(/\s*\[sic\b(?:[^[\]]|\[[^[\]]*\])*\]/giu,'').trim();
  const id=/^figure\s+\d+[-–.]\s*\d+[a-z]?/i.exec(title)?.[0];
  const figureNumber=(figure.id||'').match(/^book-figure-(\d+-\d+[a-z]?)/i)?.[1]||
    diagramNumber(image.alt||'')||imageBasename(image).match(/(?:figure-?)(\d+-\d+[a-z]?)(?=[_.-])/i)?.[1]||diagramNumber(title);
  if(figureNumber)figure.dataset.printedObject='figure '+figureNumber.toLowerCase();

  const label=title.replace(/^(Figure\s+\d+[-–.—]\s*\d+[a-z]?)(?:\s*[:.—-]\s*|\s+(?=\S))/i,'$1: ');
  const start=id?label.indexOf(': ')+2:0;
  // A panel letter belongs to the legend with its description, not to the figure number.
  const panels=id&&/^[A-Z]\.\s+/.test(label.slice(start));
  const split=label.slice(start).search(/\.\s+(?=[A-Z(])/);
  const heading=panels?id:(split<0?label:label.slice(0,start+split+1)).replace(/\.$/,'');
  hideMediaAnnouncement(figure,'Figure',diagramNumber(title));
  const bar=document.createElement('div');bar.className='table-actions';bar.dataset.readerMetadata='table';
  bar.append(visualAction('Full screen','open-table',()=>openZoom(image)));
  const chapter=figure.closest('[data-chapter-id]')?.dataset.chapterId;
  if(/^\d+$/.test(chapter)&&heading){
    const identity=figureNumber||imageBasename(image)||heading;
    const record={kind:'table',chapter,route:'chapter='+chapter,tableId:'scan-figure'+HazzardTextKey(identity)+'-0',title:heading};
    tableRecords.set(image,record);tableRoots.set(record,reader.copy);
    image.dataset.savedFigure='';
  }
  const head=readingTableFrame(image,figure,bar,heading,null,false);
  head.dataset.readerMetadata='figure';
  if(caption){
    // Leave the registered caption intact for a mark or a direct arrival.
    caption.dataset.tableHeadingCopy='';
    if((panels||split>=0)&&!caption.querySelector('[data-marked]')){
      const rest=document.createElement('figcaption');
      rest.dataset.readerMetadata='legend';rest.dir='auto';
      let legend=label.slice(panels?start:start+split+1).trim();
      // Two plates of chapter 1 print their panels side by side, the picture sets them one above the other.
      if(/^(?:1-4|1-8)$/.test(figureNumber))legend=legend.replace(/\b(left) panel(?: \(A\))?/i,'$& (A, above)').replace(/\b(right) panel(?: \(B\))?/i,'$& (B, below)').replace(/\(([AB])\) \(\1, /g,'($1, ');
      // Each panel of the picture (A. ... B. ...) begins a line of its own.
      const marks=[...legend.matchAll(/(?<=^|[.?;)\w] )([A-H])\. (?=[A-Z])/g)].filter((m,i)=>m[1]==='ABCDEFGH'[i]);
      if(marks.length>1)for(const [i,at] of [0,...marks.map(m=>m.index),legend.length].entries()){
        const next=[0,...marks.map(m=>m.index),legend.length][i+1];
        if(next===undefined||next===at)continue;
        const line=document.createElement('span');line.className='legend-panel';line.textContent=legend.slice(at,next);rest.append(line);
      }else rest.textContent=legend;
      // In the country survey each panel answers a different question. Keep a single original for zoom and marks.
      const edges={'13-2':[0,482,1392,1882],'13-3':[0,917,1560,2624],'13-4':[0,817,1359,1912]}[figureNumber];
      if(edges&&rest.children.length===3&&image.matches('img')){
        const captions=[...rest.children];
        for(const [i,line] of captions.entries()){
          const part=i?document.createElement('img'):image;
          if(i){
            part.src=image.dataset.src||image.src;part.alt='';part.loading='lazy';
            part.dataset.readerMetadata='panel';part.addEventListener('click',event=>{event.stopPropagation();openZoom(image);});
            figure.append(part);
          }
          const top=edges[i]/edges[3]*100,bottom=100-edges[i+1]/edges[3]*100;
          part.style.objectViewBox='inset('+top+'% 0 '+bottom+'% 0)';
          part.style.aspectRatio='1072 / '+(edges[i+1]-edges[i]);
          const panel=document.createElement('figcaption');panel.dataset.readerMetadata='legend';panel.append(line);part.before(panel);
        }
      }else figure.append(rest);
    }
  }
  if(wrong){
    const box=document.createElement('div');box.className='study-current-practice figure-correction';box.dataset.readerMetadata='correction';
    box.innerHTML='<strong class="hook-heading">Correction</strong><span>'+wrong+'</span>';image.before(box);
  }
  const words=[...figure.querySelectorAll('.figure-words')];
  if(!words.length&&id){
    const source=reader.copy._readingMaterial?.words?.[id.toLowerCase()];
    if(source){
      const note=document.createElement('div');note.innerHTML=marked.parse(source);
      note.dataset.readerMetadata='figure-words';figure.append(note);words.push(note);
    }
  }
  if(wrong)for(const note of words)note.prepend(figure.querySelector('.figure-correction').cloneNode(true));
  if(before?.matches('p')&&(figure._nameLine===before||image.matches('svg')&&tableText(before)===heading)&&!before.querySelector('[data-marked]')){
    before.dataset.tableHeadingCopy='';
  }
  attachGuidance(figure,words);
}
function attachGuidance(box,extras=[]){
  let guide=neighbor(box,'nextElementSibling');
  if(guide?.matches('p:has(sub)'))guide=neighbor(guide,'nextElementSibling');
  if(guide?.matches('details:has(>summary>p[data-content-block="how-to-read"])')){
    extras.push(guide);
  }
  guideFor(box,extras);
}

// The cell under the rows that holds the printed notes of a table.
function noteCell(table){
  const cell=table.tFoot?.querySelector('.printed-notes');
  if(cell)return cell;
  const notes=(table.tFoot||table.createTFoot()).insertRow().insertCell();
  notes.className='printed-notes';notes.colSpan=Number(table.dataset.columns)||table.rows[0].cells.length;
  return notes;
}
const raisedLetter=/^[ᵃ-ᵛᶜᶠᶻʰ-ʸⁱⁿ]/u;
// The lines right behind a printed table, or behind the part of it on the next page, that explain it.
function noteLines(wrap){
  const lines=[];
  for(let p=wrap.nextElementSibling;p?.matches('p');p=p.nextElementSibling){
    const text=tableText(p),marker=p.querySelector('sup');
    if(p.querySelector('img,svg,a.pg,button,details')||
       !(marker&&text.startsWith(tableText(marker))||raisedLetter.test(text)||
         /^(?:[*†‡]+|Note:|Footnotes?:|Abbreviations?:|Source:|(?:Includes )?Data from |(?:Reproduced|Modified|Adapted) (?:with permission|from) )/i.test(text)||
         /^(?:[A-Z][A-Z\d-]+|[a-z][A-Z]{2,}), [a-z]/.test(text)||
         /^[A-Z], [a-z][^;]+; [A-Z][A-Z\d +\-]*, [a-z]/.test(text)))break;
    lines.push(p);
  }
  return lines;
}
// The print can set the same notes twice, on both pages of a table: the longer copy stands.
function oneNote(notes){
  const words=node=>tableText(node).replace(/\[sic\b[^\]]*\]/gi,'').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const lines=[...notes?.querySelectorAll(':scope > p')||[]].map(node=>({node,words:words(node),whole:tableText(node).length}));
  for(const line of lines){
    if(line.words.length<20||line.node.querySelector('[id]'))continue;
    if(lines.some(other=>other!==line&&!other.twice&&other.words.includes(line.words)&&(other.words.length>line.words.length||other.whole>=line.whole))){
      line.twice=true;line.node.dataset.tableHeadingCopy='';
    }
  }
}
// "Geriatric dosage*" on a Study page: the paragraph with the star right behind the table explains it, in the full screen too.
function starNote(table,wrap){
  const line=neighbor(wrap,'nextElementSibling');
  if(line?.matches('p')&&/^(?:\*[^*\s]|Asterisk \(\*\)|High-risk factor definitions\b)/.test(tableText(line)))noteCell(table).append(line);
}
// The transcription ends at the first ordinary paragraph. Keep the printed
// notes and abbreviation key in the same table, outside the body row count.
function printedNotes(table,wrap,number){
  const scan=table.matches('img');
  let notes=scan?table.parentElement:null;
  function append(node){
    notes||=noteCell(table);
    notes.append(node);
  }
  if(!scan){
    for(const note of table.parentElement.querySelectorAll(':scope > .book-table-footnote'))append(note);
    for(const line of [...noteLines(wrap),...wrap._laterNotes||[]]){
      const list=/:$/.test(tableText(line))&&line.nextElementSibling;
      append(line);
      if(list&&list.matches('ul,ol'))append(list);
    }
    oneNote(notes);
  }
  // The print can set a paragraph between the table and its notes. Its own letters, not yet explained, still name them.
  if(!scan){
    const open=new Set([...table.querySelectorAll('thead sup,tbody sup')].map(tableText).filter(letter=>/^[a-z]$/.test(letter)));
    for(const sup of notes?.querySelectorAll('sup')||[])open.delete(tableText(sup));
    for(let node=wrap.nextElementSibling,i=0;open.size&&node&&i<4&&!node.matches('h2,h3,h4,h5,figure,table,.table-wrap,.reading-table-frame,:has(img,table)');i++){
      const next=node.nextElementSibling,sup=node.matches('p')&&node.querySelector('sup'),letter=sup&&tableText(sup);
      if(open.has(letter)&&tableText(node).startsWith(letter)){append(node);open.delete(letter);}
      node=next;
    }
  }
  if(number==='106-5'){
    for(let node=wrap.nextElementSibling,i=0;node&&i<5;i++){
      const next=node.nextElementSibling;
      if(node.matches('p')&&/^CDC, Centers for Disease Control and Prevention; IDSA\b/.test(tableText(node)))append(node);
      else if(node.matches('h2,h3,h4,.reading-table-frame'))break;
      node=next;
    }
  }
  if(notes&&!scan){
    const walk=document.createTreeWalker(notes,NodeFilter.SHOW_TEXT),nodes=[];
    while(walk.nextNode())nodes.push(walk.currentNode);
    for(const n of nodes)if(/\.\.\s*$/.test(n.data)){
      const at=n.data.lastIndexOf('..')+1,stop=n.splitText(at),hidden=document.createElement('span');hidden.hidden=true;stop.before(hidden);hidden.append(stop);
    }
  }
  // A labelled key can follow an editorial correction. Keep its own list
  // only when the label names this plate and ends immediately at the colon.
  let label=neighbor(wrap,'nextElementSibling');
  if(label?.matches('p,.note,.reader-guidance')&&/^\[sic\b/i.test(tableText(label)))label=neighbor(label,'nextElementSibling');
  if(!label?.matches('p,.note:has(>p:only-child)'))return;
  const text=tableText(label);
  if(!number||printedNumber(text)!==number||!/^table \d+[-–.]\d+[a-z]? footnotes?(?: \(p\. \d+\))?:/i.test(text))return;
  const list=label.nextElementSibling;
  append(label);
  if(text.endsWith(':')&&list?.matches('ul,ol'))append(list);
}
// Tables are registered in document order before their printed pages. A
// continuation keeps both its old bookmark hash and its numerical URL slot.
// Some Book tables also have a prose transcription immediately after the typed grid.
function hideDuplicateTableLines(wrap,grid){
  const compact=node=>tableText(node).normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
  const rows=[...grid.tBodies].flatMap(body=>[...body.rows]);
  const headers=[...grid.tHead?.rows[0]?.cells||[]];
  let label=neighbor(wrap,'nextElementSibling');
  while(label?.matches('p')){
    const list=neighbor(label,'nextElementSibling');
    if(!list?.matches('ul,ol'))break;
    const key=compact(label),items=compact(list);
    const column=headers.findIndex(cell=>compact(cell)===key);
    const repeat=key&&items.length>12&&(rows.some(row=>[...row.cells].some(cell=>compact(cell)===key+items))||
      column>=0&&rows.map(row=>row.cells[column]?compact(row.cells[column]):'').join('')===items);
    if(!repeat)break;
    const repeated=[label,list];
    label=neighbor(list,'nextElementSibling');
    for(const node of repeated){
      if(!node||node.matches('[data-marked]')||node.querySelector('[data-marked]'))continue;
      node.dataset.tableHeadingCopy='';
    }
  }
}
function liftPrintedTables(copy){
  for(const fold of copy.querySelectorAll('details:has(>summary):has(img[alt^="Table"])')){
    const summary=fold.querySelector(':scope > summary');
    if(!/^View printed Table\s+\d+/i.test(tableText(summary)))continue;
    const label=document.createElement('p');
    label.dataset.tableHeadingCopy='';
    for(const attr of summary.attributes)label.setAttribute(attr.name,attr.value);
    label.append(...summary.childNodes);summary.replaceWith(label);
    if(fold.id&&!label.id)label.id=fold.id;
    fold.replaceWith(...fold.childNodes);
  }
}
function aliasTableImage(photo,grid,wrap){
  const key=imageBasename(photo),title=wrap.querySelector('.reading-table-subject');
  if(grid)typedForPhoto.set(photo,grid);
  const marker=document.createElement('span');
  marker.className='reading-table-image-alias';
  marker.dataset.tableImageAlias=key;
  if(grid)typedForPhoto.set(marker,grid);
  for(const attr of ['id','data-unit','data-saved-unit','data-mark-key','data-marked']){
    if(photo.hasAttribute(attr))marker.setAttribute(attr,photo.getAttribute(attr));
  }
  const colour=photo.style.getPropertyValue('--mark-colour');
  if(colour)marker.style.setProperty('--mark-colour',colour);
  if(title&&marker.hasAttribute('data-marked')&&!title.matches('[data-marked],:has([data-marked])')){
    title.dataset.marked=marker.dataset.marked;
    if(colour)title.style.setProperty('--mark-colour',colour);
  }
  if(title)title.prepend(marker);else wrap.prepend(marker);
  photo.remove();
}
function formatWoundFigure(table){
  table.dataset.woundFigure='';
  for(const body of table.tBodies)for(const row of body.rows){
    const [stage,description,photo]=row.cells;
    // Summary has already explained the stages. Keep only the opening
    // diagnostic description in the preview, the entire plate in Book and at full size.
    if(reader.cid==='46s'&&description&&table.closest('[data-printed-object="figure 46-1"]')){
      const walker=document.createTreeWalker(description,NodeFilter.SHOW_TEXT);
      for(let n; n=walker.nextNode();){
        const end=n.data.search(/\.\s+[A-Z]/);
        if(end===-1)continue;
        const range=document.createRange();range.setStart(n,end+1);range.setEnd(description,description.childNodes.length);
        const tail=document.createElement('span');tail.className='wound-detail';
        tail.append(range.extractContents());description.append(tail);break;
      }
    }
    const site=stage?.querySelector('em');
    if(!site||!photo)continue;
    const caption=document.createElement('div');
    caption.className='wound-photo-caption';
    caption.append(site);photo.append(caption);
    // Keep the printed separator available at its original source position.
    for(const node of [...stage.childNodes]){
      if(node.textContent.trim()!==':')continue;
      if(node.nodeType===Node.ELEMENT_NODE)node.hidden=true;
      else{
        const separator=document.createElement('span');
        separator.hidden=true;node.before(separator);separator.append(node);
      }
    }
  }
}
function mountReadingTable(parts,order){
  const first=parts[0],{table,wrap,record,he,scan,number}=first;
  const photos=parts.filter(item=>item.scan).map(item=>item.table);
  let {caption,source}=first;
  if(number&&!number.startsWith('figure-')&&(printedNumber(caption)!==number||bareTitle.test(caption.replace(':',' ')))){
    const named=parts.find(item=>printedNumber(item.caption)===number&&!bareTitle.test(item.caption.replace(':',' ')));
    const entry=reader.copy._readingMaterial?.tables?.[number];
    caption=named?.caption||('Table '+number+(entry?.title?': '+entry.title.replace(/<[^>]*>/g,''):''));
    source=named?.source||null;
  }
  const bar=document.createElement('div');
  bar.className='table-actions';bar.dataset.readerMetadata='table';
  const displayCaption=formatTableCaption(caption);
  if(number&&!number.startsWith('figure-'))hideMediaAnnouncement(wrap,'Table',number,displayCaption);
  if(number)wrap.dataset.printedObject=number.startsWith('figure-')?'figure '+number.slice(7):'table '+number;
  wrap.setAttribute('aria-label',displayCaption);
  const rest=[];
  for(const item of parts){
    tableHeadings.get(item.table).caption=displayCaption;
    item.record.title=displayCaption;knownTableTitles.set(item.record.route+'|'+item.record.tableId,displayCaption);
    if(item.scan){
      const diagram=number?.startsWith('figure-');
      hideMediaAnnouncement(item.wrap,diagram?'Figure':'Table',diagram?number.slice(7):number);
      const note=item.wrap.querySelector('figcaption');
      if(note&&note!==source)note.dataset.tableHeadingCopy='';
    }
    if(item.source&&item.source!==source&&printedNumber(item.caption))item.source.dataset.tableHeadingCopy='';
    if(item===first)continue;
    (record.continued||=[]).push(item.record.tableId);
    if(!item.scan){
      order[order.indexOf(item.table)]=table;
      if(item.table.tHead){
        const head=table.tHead||table.createTHead();
        for(const row of [...item.table.tHead.rows]){row.dataset.tableHeadingCopy='';head.append(row);}
      }
      table.append(...item.table.tBodies);item.table.remove();
    }
    if(item.wrap.id){
      if(!wrap.id)wrap.id=item.wrap.id;
      else{const anchor=document.createElement('a');anchor.id=item.wrap.id;wrap.prepend(anchor);}
      item.wrap.removeAttribute('id');
    }
    if(!item.scan)(wrap._laterNotes||=[]).push(...noteLines(item.wrap));
    rest.push(...[...item.wrap.childNodes].filter(n=>n!==item.table&&n!==source));
    item.wrap.remove();
  }
  const projection=scan&&printedGrid(table,wrap,record,number,order,source);
  const grid=projection||(!scan&&table);
  if(projection)wrap.prepend(projection);
  if(grid){
    bar.append(visualAction('Full screen','open-table',()=>showTable(grid)));
  }else{
    const unavailable=document.createElement('p');
    unavailable.textContent=he?'הטבלה אינה זמינה':'This table is unavailable';
    wrap.append(unavailable);
  }
  const pointer=neighbor(wrap,'previousElementSibling');
  readingTableFrame(grid||table,wrap,bar,caption,source,he);
  if(pointer&&pointer!==source&&number&&pointer.matches('p')&&printedNumber(titleOf(pointer))===number&&
    !pointer.matches('[data-marked],:has([data-marked])')&&/^Table\s+\d+[-–.]\d+[a-z]?\s*(?:[:—–.-]|$)/i.test(titleOf(pointer)))
    pointer.dataset.tableHeadingCopy='';
  wrap.append(...rest);
  for(const photo of photos)aliasTableImage(photo,grid,wrap);
  if(grid){
    if(/^\d+$/.test(reader.cid))printedNotes(grid,wrap,number);
    else if(!scan)starNote(grid,wrap);
    if(number==='46-2')for(const row of grid.rows)
      if(/^\(table continues on p\. 694\)$/i.test(tableText(row)))row.dataset.tableHeadingCopy='';
    if(number==='figure-46-1'||number==='figure-46-2')formatWoundFigure(grid);
    installGrid(wrap,grid);hideDuplicateTableLines(wrap,grid);
  }
  attachGuidance(wrap);
  return {wrap, grid, image:scan?table:null, number:scan?number:null};
}

function printedCaption(number,entry){
  return formatTableCaption('Table '+number+(entry.title?': '+tableText(Object.assign(document.createElement('span'),{innerHTML:entry.title})):''));
}
function summaryProjection(copy,partner,book,number,order){
  const entry=copy._readingMaterial?.tables?.[number];
  if(!entry)return null;
  const grid=tableFromText(entry.rows,entry.beforeRows,entry.afterRows,number);
  if(!grid)return null;
  const caption=printedCaption(number,entry);
  const wrap=document.createElement('div');wrap.className='reading-table-frame';wrap.hidden=true;
  const route=new URLSearchParams({chapter:reader.cid}).toString();
  const record={kind:'table',chapter:book,route,tableId:'table-'+HazzardTextKey('book-'+number)+'-0',title:caption};
  tableRecords.set(grid,record);tableRoots.set(record,copy);
  tableHeadings.set(grid,{chapter:notebookTitle(book),caption});
  wrap.append(grid);partner.wrap.after(wrap);order.push(grid);installGrid(wrap,grid);HazzardReading.correctTable(wrap,book,copy._readingMaterial,number);
  return grid;
}
// In the running text of the Book the name of a table opens that table (Eias, 31.12.2026). The words stay where they are:
// marks, search and places read the same text. A table of another chapter is built beside the page, never in it.
const NAMED_TABLES=/\bTables?[ \u00a0]+\d+[-–‑]\d+[a-z]?\b(?:(?:\s*,\s*(?:and\s+|or\s+)?|\s+(?:and|or|to|through)\s+)\d+[-–‑]\d+[a-z]?\b)*/gi;
const NOT_RUNNING_TEXT='.note,.sic-note,details,.reading-table-frame,figure,table,h1,h2,h3,h4,h5,h6,[role=heading],.reading-subtitle,.chapter-misprints,.chapter-sources,[hidden],a,button,summary';
async function linkTableNames(copy,order){
  const shown=new Map(),blocks=new Map(),walker=HazzardChapterContent.proseWalker(copy);
  for(const button of copy.querySelectorAll('.reading-table-frame .open-table')){
    const table=button.closest('.reading-table-frame').querySelector('table'),number=table&&tableNumber(table);
    if(!number||shown.has(number))continue;
    shown.set(number,table);
    // A table that the print sets as a list has no place in the page's order yet, and Back needs one.
    if(!order.includes(table))order.push(table);
  }
  while(walker.nextNode()){
    const node=walker.currentNode,block=node.parentElement.closest('p,li');
    if(!block||node.parentElement.closest(NOT_RUNNING_TEXT))continue;
    if(!blocks.has(block))blocks.set(block,[]);
    blocks.get(block).push(node);
  }
  const chapters=await readingMaterial||{};
  function named(number){
    const own=shown.get(number)||shown.get(number.replace(/[a-z]$/,''));
    if(own)return own;
    const book=number.split('-')[0],entry=book!==reader.cid&&chapters[book]?.tables?.[number];
    const grid=entry&&tableFromText(entry.rows,entry.beforeRows,entry.afterRows,number,book);
    if(!grid)return null;
    const wrap=document.createElement('div');
    wrap.className='reading-table-frame';
    tableHeadings.set(grid,{chapter:notebookTitle(book),caption:printedCaption(number,entry)});
    wrap.append(grid);order.push(grid);installGrid(wrap,grid);HazzardReading.correctTable(wrap,book,chapters[book],number);
    shown.set(number,grid);return grid;
  }
  for(const nodes of blocks.values()){
    const text=nodes.map(node=>node.data).join('');
    // From the last name to the first, so that the places before it stay right.
    for(const match of [...text.matchAll(NAMED_TABLES)].reverse()){
      // The tables of another book carry numbers of their own.
      if(/\b(?:Harrison|Ham[’'])[^.;]*$/i.test(text.slice(0,match.index)))continue;
      for(const part of [...match[0].matchAll(/(?:Tables?[ \u00a0]+)?(\d+[-–‑]\d+[a-z]?)/gi)].reverse()){
        const table=named(part[1].toLowerCase().replace(/[–‑]/,'-'));
        if(!table)continue;
        const start=match.index+part.index,end=start+part[0].length;
        let at=text.length;
        for(const node of [...nodes].reverse()){
          at-=node.length;
          const from=Math.max(start,at),to=Math.min(end,at+node.length);
          if(from>=to)continue;
          const name=from>at?node.splitText(from-at):node,rest=to-from<name.length?[name.splitText(to-from)]:[];
          nodes.splice(nodes.indexOf(node),1,...new Set([node,name,...rest]));
          const link=document.createElement('span');
          link.className='table-name';link.setAttribute('role','link');
          if(from===start)link.tabIndex=0;
          name.replaceWith(link);link.append(name);namedTables.set(link,table);
        }
      }
    }
  }
}
const namedTables=new WeakMap();
function openNamedTable(event){
  const table=namedTables.get(event.target.closest?.('.table-name'));
  if(!table)return;
  event.preventDefault();showTable(table);
}
readerScroll.addEventListener('click',openNamedTable);
readerScroll.addEventListener('keydown',event=>{if(event.key==='Enter')openNamedTable(event);});
// The Revision table and its Summary are one set of cells and marks.
// Keep the printed version available in the viewer under the same record.
const sharedRevisionTable=new WeakMap();
function placeRevisionTable(copy,quick){
  const pair=sharedRevisionTable.get(copy);
  if(!pair)return;
  const {wrap,summarySlot,revisionSlot}=pair;
  const slot=quick?revisionSlot:summarySlot;
  if(wrap.previousSibling!==slot)slot.after(wrap);
  wrap.toggleAttribute('data-reading-full-only',!quick);
  wrap.toggleAttribute('data-reading-quick-only',quick);
}
function linkSummaryTables(copy,mounted,book,order){
  const pairs=copy._readingMaterial?.pairs||{};
  const key=text=>text.normalize('NFKC').replace(/\s*\(Tables?\s+[\d\w, .–—-]+\)\s*$/i,'').trim().replace(/\s+/g,' ').toLowerCase();
  const quick=item=>!!item.wrap.closest('[data-reading-quick-only]');
  const typed=mounted.filter(item=>item.grid&&!item.image&&!quick(item)&&!item.wrap.closest('[data-non-hazzard]'));
  const printed=mounted.filter(item=>item.image&&item.grid&&!item.wrap.closest('[data-non-hazzard]'));
  for(const item of printed)HazzardReading.correctTable(item.wrap,book,copy._readingMaterial,item.number);
  const full=new Map(printed.filter(item=>!quick(item)).map(item=>[item.number,item]));
  const labelFor=number=>'See the book\u2019s full table (Table '+number+')';
  for(const [number,title] of Object.entries(pairs)){
    const partner=typed.find(item=>key(titleOf(item.wrap.querySelector('.reading-table-subject')))===key(title));
    if(!partner)continue;
    const original=full.get(number),grid=original?.grid||summaryProjection(copy,partner,book,number,order);
    if(!grid)continue;
    const control=partner.wrap.querySelector('.open-table');
    const versions={summary:partner.grid,book:grid};
    tableVersions.set(partner.grid,versions);tableVersions.set(grid,versions);
    for(const line of [neighbor(partner.wrap,'previousElementSibling'),neighbor(partner.wrap,'nextElementSibling')]){
      if(line?.matches('p')&&printedNumber(titleOf(line))===number&&!line.querySelector('[data-marked]')&&!line.matches('[data-marked]'))line.dataset.tableHeadingCopy='';
    }
    if(original&&!original.wrap.querySelector('[data-marked]')){
      original.wrap.hidden=true;original.wrap._pairedControl=control;
    }
  }
  for(const duplicate of printed.filter(quick)){
    if(duplicate.wrap.matches('[data-marked],[data-mark-key]')||
        duplicate.wrap.querySelector('[data-marked],[data-mark-key]')||duplicate.number.startsWith('figure-'))continue;
    let original=full.get(duplicate.number);
    // The Falls hook already gives the exceptions. In Diabetes use the
    // labelled goal table, with the full printed data one tap away.
    if(duplicate.number==='43-1')original=duplicate;
    if(duplicate.number==='99-6'){
      const goal=typed.find(item=>key(item.wrap.getAttribute('aria-label')||'')==='health group and hba1c goal');
      if(goal){
        const summarySlot=document.createComment('Summary'),revisionSlot=document.createComment('Revision');
        // The caption came from its own Summary paragraph. It now
        // follows the frame's visibility in either view.
        goal.wrap.querySelector('.reading-table-subject')?.removeAttribute('data-reading-full-only');
        goal.wrap.before(summarySlot);
        duplicate.wrap.before(revisionSlot);
        sharedRevisionTable.set(copy,{wrap:goal.wrap,summarySlot,revisionSlot});
        placeRevisionTable(copy,copy.dataset.summaryMode==='quick');
        const versions={summary:goal.grid,book:duplicate.grid};
        tableVersions.set(goal.grid,versions);tableVersions.set(duplicate.grid,versions);
        duplicate.wrap.hidden=true;
        duplicate.wrap._pairedControl=goal.wrap.querySelector('.open-table');
        continue;
      }
    }
    if(!original)continue;
    const control=visualAction(labelFor(duplicate.number),'reading-book-table',()=>showTable(original.grid));
    control.dataset.readerMetadata='table';control.dataset.readingQuickOnly='';
    duplicate.wrap.before(control);
    duplicate.wrap.hidden=true;duplicate.wrap._pairedControl=control;
  }
}

// A paragraph describing a table stays in the text, even if it begins with the table number.
function isTableHeading(text){
  return /^(?:table|טבלה)\s+\d+(?:[.\u2013-]\d+)?[a-z]?\s*(?:[:\u2014\u25a0.]\s*\S|[.\u2013-]\s+\S|$)/iu.test(text);
}
// The Key numbers page of the last days before the exam draws the same cards as Revision.
function keyNumberTable(table){
  const box=document.createElement('div');box.className='reading-table-frame';
  table.before(box);box.append(table);
  layoutGrid(table);wearForm(table,true);
}
function addTableControls(table,root,chapter,route,title,kind,counts,ordinal,groups){
  if(tableRecords.has(table))return;
  const scan=kind==='scan';
  const wrap=table.parentElement;
  const reading=!!groups;
  const above=wrap.matches('.table-wrap,figure,.mcq-lab-scroll')?neighbor(wrap,'previousElementSibling'):table.previousElementSibling;
  const resolved=reading?(wrap._looseTitle?{caption:titleOf(wrap._looseTitle),source:wrap._looseTitle}:tableTitle(table,wrap,scan,above,chapter)):null;
  const caption=resolved?.caption||tableText(table.caption)||
    (above?.matches('h2,h3,h4,h5,h6,caption,figcaption,p:has(>strong:only-child),.review-printed-table-title')||isTableHeading(tableText(above))?titleOf(above):'');
  // A table with a Hebrew name in an English page stands on the right, name and all.
  const he=chapter==='law'||table.closest('[lang]')?.lang==='he'||/^[^A-Za-z]*[א-ת]/u.test(caption);
  const fallback=scan?table.alt:(he?'טבלה':'Table')+' '+(counts.size+1);
  const identity=scan?(table.dataset.src||table.getAttribute('src')):JSON.stringify([...table.rows].map(row=>[...row.cells].map(cell=>{
    const clone=cell.cloneNode(true);
    clone.querySelectorAll('[data-reader-metadata],button,.point-badge,.exam-count').forEach(el=>el.remove());
    const text=tableText(clone);
    // These LTR lab tables originally indexed the reference range before
    // its Hebrew label. Keep the bookmark identity when the label leads.
    if(kind==='stem'&&table.classList.contains('mcq-lab-table')&&cell.cellIndex===3)
      return text.replace(/^(אשה|גבר) (\d+(?:\.\d+)?-\d+(?:\.\d+)?)$/u,'$2 $1');
    return text;
  })));
  const hash=kind+'-'+HazzardTextKey(identity);
  const key=hash+'-'+(counts.get(hash)||0);
  counts.set(hash,(counts.get(hash)||0)+1);
   const record={kind:'table',chapter,route:new URLSearchParams(route).toString(),tableId:key,title:title||caption||fallback};
   tableRecords.set(table,record);tableRoots.set(record,root);knownTableTitles.set(record.route+'|'+record.tableId,record.title);
   const context=readingChapterId(chapter)?notebookTitle(chapter):'';
   const displayCaption=reading?caption:tableDisplayTitle(record);
   tableHeadings.set(table,{chapter:context,caption:displayCaption});
   if(reading){
     // Resolve the complete page before moving any caption or image. The same
     // printed item may appear once in Revision and again in Summary.
     const inBook=/^\d+$/.test(reader.cid);
     const number=scan?chapterPlateNumber(table):wrap.dataset.looseTableNumber||(inBook&&bookTableAddress(wrap,caption,resolved.source));
     const key=number?(wrap.closest('[data-reading-quick-only]')?'revision:':'full:')+number:table;
     if(!groups.has(key))groups.set(key,[]);
     groups.get(key).push({table,wrap,scan,record,he,caption,number,source:resolved.source});
     return;
   }
   const frame=document.createElement('div');
   frame.className='table-wrap';
   table.before(frame);frame.append(table);
   if(table.caption){table.caption.dataset.tableHeadingCopy='';table.caption.hidden=true;}
   const bar=document.createElement('div');
   bar.className='table-actions';bar.dataset.readerMetadata='table';
   bar.append(visualAction('Full screen','open-table',()=>showTable(table)));
   readingTableFrame(table,frame,bar,displayCaption,above?.matches('.review-printed-table-title')?above:null,he);
   installGrid(frame,table);
}
function mountLooseTableLists(root){
  // The printed page marker can have joined a table title to the unfinished
  // preceding prose. Restore this explicit numbered title as a block before
  // packaging its authored content. Move only the title and its following
  // anchors; the original paragraph remains available for continuation merge.
  for(const lead of root.querySelectorAll('strong[id^="book-table-"]')){
    const p=lead.parentElement;
    if(!p.matches('p')||!printedNumber(titleOf(lead)))continue;
    const before=[...p.childNodes].slice(0,[...p.childNodes].indexOf(lead));
    if(!before.some(n=>tableText(n)&&!n.matches?.('[data-reader-metadata],.pg')))continue;
    const following=[...p.childNodes].slice([...p.childNodes].indexOf(lead)+1);
    if(following.some(n=>tableText(n)&&!n.matches?.('[data-reader-metadata],.pg,em')))continue;
    const title=document.createElement('p');p.after(title);title.append(lead,...following);
  }

  const represented=new Set([...root.querySelectorAll('img[alt]')].map(image=>chapterPlateNumber(image)).filter(number=>root._readingMaterial?.tables?.[number]));
  for(const table of root.querySelectorAll('table')){
    const title=neighbor(table.closest('.table-wrap')||table,'previousElementSibling');
    const number=printedNumber(titleOf(title));if(number)represented.add(number);
  }
  const ends=root._readingMaterial?.looseEnds||{};
  const fold=text=>String(text||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')||'';
  for(const title of root.querySelectorAll('p,h3,h4,h5')){
    if(title.closest('.reading-table-frame,table,figure,li,[hidden]'))continue;
    const name=titleOf(title),number=printedNumber(name),lead=title.querySelector('strong,em');
    if(!number||represented.has(number)||!isTableHeading(name)&&!ends[number])continue;
    if(title.matches('p')&&(!lead||printedNumber(titleOf(lead))!==number||
      withoutPrintLocator(name)!==withoutPrintLocator(titleOf(lead))))continue;
    let next=neighbor(title,'nextElementSibling');
    const parts=[];
    while(next){
      if(next.matches('ul,ol')){parts.push(next);next=neighbor(next,'nextElementSibling');continue;}
      if(next.matches('p:not(:has(img,svg))')&&!printedNumber(titleOf(next))&&
         tableText(next).length<170&&neighbor(next,'nextElementSibling')?.matches('ul,ol')){
        parts.push(next);next=neighbor(next,'nextElementSibling');continue;
      }
      break;
    }
    if(ends[number]){
      const wanted=fold(ends[number]);
      parts.length=0;let found=false;
      for(let node=title.nextElementSibling,limit=0;node&&limit<80;node=node.nextElementSibling,limit++){
        parts.push(node);
        if(fold(node.textContent).includes(wanted)){found=true;break;}
      }
      if(!found){parts.length=0;continue;}
      for(const part of parts)if(part.matches('p')&&printedNumber(titleOf(part).replace(/^\(continued\)\s*/i,''))===number&&!part.querySelector('[data-marked]')){
        // The mark of the printed page stays in its place.
        for(const anchor of part.querySelectorAll('a[id^=p]:empty'))part.before(anchor);
        part.dataset.tableHeadingCopy='';
      }
    }
    if(!parts.length||!ends[number]&&!parts.some(part=>part.matches('ul,ol')))continue;
    const table=document.createElement('table'),body=table.createTBody(),cell=body.insertRow().insertCell();
    const wrap=document.createElement('div');wrap.className='table-wrap';wrap.dataset.looseTableNumber=number;wrap._looseTitle=title;
    parts[0].before(wrap);wrap.append(table);cell.append(...parts);
    represented.add(number);
  }
}
function mountTables(root,chapter,route,title,kind='table',reopen=true,groups){
  if(!root)return;
  const base=notebookBaseChapter(chapter),group=readingChapterId(base)?base:'unassigned';
  const counts=new Map();let ordinal=0;
  for(const table of root.querySelectorAll(kind==='scan'?'img[alt]':'table')){
    if(kind==='scan'&&!/^table\b/i.test(table.alt)&&!chapterPlateNumber(table))continue;
    if(root===reader.copy&&!HazzardChapterContent.isProseNode(table))continue;
    addTableControls(table,root,group,route,title,kind,counts,++ordinal,groups);
  }
  // Wait for sibling tables before deciding whether a title is unique.
  if(ordinal&&!groups)paintTableBookmarks(root);
  if(reopen){reopenSavedTable(root,route);}
}
const comparesEditions=caption=>/^where hazzard and ham.s differ/i.test(caption);
function combineComparisons(root){
  const boxes=[...root.querySelectorAll('.reading-table-frame')].filter(box=>
    comparesEditions(tableText(box.querySelector('.reading-table-subject'))));
  if(!boxes.length)return;
  const [first,...others]=boxes,table=first.querySelector('table');
  if(!table)return;
  const host=root.querySelector('.hams-notes')||root;
  (host.querySelector('.hams-notes-intro')||host.firstElementChild).after(first);
  const record=tableRecords.get(table);
  // Each group of rows keeps the name of the section it came from.
  const sections=boxes.map(box=>{let title=box.previousElementSibling;while(title&&!title.matches('h2,h3,h4,.reading-subtitle'))title=title.previousElementSibling;return title&&!title.closest('.reading-table-frame')?tableText(title):'';});
  const band=(body,text)=>{
    if(!body||!text||sections.every(name=>name===sections[0]))return;
    const strip=document.createElement('tr'),name=document.createElement('th');strip.dataset.groupBand='';
    name.className='row-band';name.colSpan=Number(table.dataset.columns)||table.rows[0].cells.length;name.dataset.readerMetadata='table';name.textContent=text;
    strip.append(name);body.prepend(strip);
  };
  band(table.tBodies[0],sections[0]);
  for(const [i,box] of others.entries()){
    const next=box.querySelector('table');
    if(!next)continue;
    band(next.tBodies[0],sections[i+1]);
    (record.continued||=[]).push(tableRecords.get(next).tableId);
    table.append(...next.tBodies);box.hidden=true;
    first.append(...box.querySelectorAll('a.reading-asked'));
  }
  first.querySelector('.reading-more-rows')?.remove();
  previewRows(first,table);
  // A heading whose whole section moved up into the comparison has nothing left under it.
  for(const title of root.querySelectorAll('h3,h4')){
    let next=title.nextElementSibling;
    while(next&&!next.matches('h1,h2,h3,h4')&&(next.hidden||next.matches('[data-reader-metadata],.section-sources,.reading-source-former,.reading-section-footer')||!next.getAttribute('src')&&!next.querySelector('img,svg')&&!tableText(next)))next=next.nextElementSibling;
    if((!next||next.matches('h1,h2,h3,h4'))&&others.some(box=>title.compareDocumentPosition(box)&Node.DOCUMENT_POSITION_FOLLOWING&&(!next||next.compareDocumentPosition(box)&Node.DOCUMENT_POSITION_PRECEDING))&&!title.querySelector('[data-marked]'))title.hidden=true;
  }
}
window.HazzardTables={footer:readingMediaFooter,noteCell,placeRevisionTable,combineComparisons,replacementFor,pairedSummaryText,attachGuide:guideFor,
  mount:mountTables,keyNumbers:keyNumberTable,mountFigure,revealRow,
  question(root,q){
    const chapter=q.law?'law':(HazzardMCQ.studyChapter(q)||q.sourceType==='Article'&&'articles');
    const route={chapter:'bank',q:q.id},stem=root?.querySelector('.mcq-stem');
    const lab=stem?.querySelector('.mcq-lab-scroll');
    mountTables(stem,chapter,route,lab?.getAttribute('aria-label'),'stem',false);
    mountTables(root?.querySelector('.mcq-explanation'),chapter,route,null,'table',false);

    if(root)reopenSavedTable(root,route);
  }
};
const needsCards=(table,width)=>table.offsetWidth>width+1;
// The grid-to-card switch changes both the table and frame heights.
// Measure the opening page before landing. Batch later size changes outside
// observer delivery so a resized frame cannot notify its own observer again.
const changedTables=new Set();
let tableFrame=0;
const tableWidths=new ResizeObserver(entries=>{
  for(const {target} of entries)changedTables.add(target);
  if(!tableFrame)tableFrame=requestAnimationFrame(updateTableWidths);
});
function updateTableWidths(){
  tableFrame=0;
  const widths=new Map();
  for(const target of changedTables){
    if(target.classList.contains('visual-grid')){fitReadingGrid(target);continue;}
    const wrap=target.closest('.table-wrap');
    if(!target.clientWidth)continue;
    if(wrap&&!widths.has(wrap)){
      widths.set(wrap,{view:wrap.clientWidth,content:wrap.scrollWidth});
    }
  }
  changedTables.clear();
  for(const [wrap,{view,content}] of widths){
    wrap.classList.toggle('table-wide',view>0&&content>view+1);
    if(content>view+1)wrap.setAttribute('aria-description','Scroll sideways for more columns.');
    else wrap.removeAttribute('aria-description');
  }
}
 function resizeTable(value){
    tableScale=Math.min(3,Math.max(tableFit,value));
   const enlarged=tableDialog.querySelector('.table-scroll').firstElementChild;
   enlarged.style.zoom=tableDialog.dataset.layout==='cards'?'':tableScale;
   enlarged.style.setProperty('--control-hit-height',Math.max(44,44/tableScale)+'px');
   syncTableScrollCue();
 }
function syncTableScrollCue(){
  const stage=tableDialog.lastElementChild;
  tableDialog.querySelector('.table-scroll-cue').hidden=tableDialog.dataset.layout!=='grid'||stage.scrollWidth<=stage.clientWidth+1;
  const header=tableDialog.dataset.layout==='grid'?stage.querySelector('thead'):null;
  stage.style.scrollPaddingBlockStart=(header?.getBoundingClientRect().height||0)+'px';
}
const tableResumeKey=(url,side=url.searchParams.get('tableSide'))=>'table:'+url.searchParams.get('chapter')+':'+(reader.copy.dataset.summaryMode||'book')+
  ':'+(url.searchParams.get('savedTable')||url.searchParams.get('table'))+(side==='book'?':book':'');
function rememberTable(){
  if(!tableDialog?.open||location.href!==tableDialogURL)return;
  const url=new URL(tableDialogURL);
  if(!url.searchParams.has('table')&&!url.searchParams.has('savedTable'))return;
  const stage=tableDialog.lastElementChild;
  const side=tableDialog.dataset.tableSide||undefined;
  const visit={url:url.href,side,layout:tableDialog.dataset.layout,scale:tableScale,top:stage.scrollTop,left:stage.scrollLeft,
    expanded:[...stage.querySelectorAll('.exam-count-toggle')].map(b=>b.getAttribute('aria-expanded')==='true')};
  HazzardScreenResume.keep({tableVisit:visit});
  HazzardScreenResume.set(tableResumeKey(url,side),visit);
}
function showTable(table,markId,switching=false){
   window.HazzardDebug?.study?.media('table',table,tableHeadings.get(table)?.caption);
   const originalTable=table,url=new URL(location.href),position=readingTables(reader.copy).indexOf(originalTable);
   const pair=tableVersions.get(table);
   if(switching&&pair){
     rememberTable();
     url.searchParams.set('tableSide',table===pair.book?'book':'summary');
     const {hazzardSnapshot,tableVisit,...state}=history.state||{};
     router.commitUI(url,{...state,tableVisit:null},true);
   }else if(pair&&['summary','book'].includes(url.searchParams.get('tableSide'))){
     table=pair[url.searchParams.get('tableSide')];
   }
   if(!switching&&position>=0&&url.searchParams.has('printedTable')){
     url.searchParams.delete('printedTable');url.searchParams.set('table',String(position));
     const {hazzardSnapshot,printedZoom,hazzardZoom,...state}=history.state||{};
     router.commitUI(url,{...state,tableVisit:null},true);
   }
   if(!switching&&position>=0)tableRoute(url,'table',String(position),{tableVisit:null});
   if(!switching)tablePlace=captureViewerPlace(originalTable);
  if(!tableDialog){
     tableDialog=document.createElement('dialog');tableDialog.id='tableViewer';
     tableDialog.innerHTML='<header><strong dir="auto" id="tableViewerTitle">Table</strong><div class="table-versions choice-chips" role="group" aria-label="Table source" hidden><button type="button" data-source="summary">Summary</button><button type="button" data-source="book">Book</button></div><div class="table-toolbar action-bar" dir="ltr"><div class="table-views choice-chips" role="group" aria-label="Table layout"><button type="button" data-layout="cards">Cards</button><button type="button" data-layout="grid">Grid</button></div><span class="table-zoom-controls action-bar"><button type="button" class="table-fit">Fit</button><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="in" aria-label="Zoom in">+</button></span><button type="button" class="table-close">Close</button></div><small id="tableScrollCue" class="table-scroll-cue" hidden>Scroll sideways for more columns</small></header><div class="table-scroll" tabindex="0" aria-describedby="tableScrollCue"></div>';
     tableDialog.querySelector('.table-close').onclick=()=>tableDialog.close();
     tableDialog.querySelector('.table-fit').onclick=()=>{resizeTable(tableFit);rememberTable();};
     for(const button of tableDialog.querySelectorAll('.table-views button'))button.onclick=()=>{setTableLayout(button.dataset.layout);rememberTable();};
     tableDialog.querySelector('[data-zoom=out]').onclick=()=>{resizeTable(tableScale/1.2);rememberTable();};
     tableDialog.querySelector('[data-zoom=in]').onclick=()=>{resizeTable(tableScale*1.2);rememberTable();};
     const stage=tableDialog.lastElementChild;
     new ResizeObserver(syncTableScrollCue).observe(stage);
    let pinch;
    const distance=ts=>Math.hypot(ts[0].clientX-ts[1].clientX,ts[0].clientY-ts[1].clientY);
    stage.addEventListener('touchstart',e=>{pinch=e.touches.length===2?{distance:distance(e.touches),scale:tableScale}:null;},{passive:true});
    stage.addEventListener('touchmove',e=>{
        if(tableDialog.dataset.layout!=='grid'||!pinch||e.touches.length!==2)return;
      e.preventDefault();resizeTable(pinch.scale*distance(e.touches)/Math.max(1,pinch.distance));
    },{passive:false});
    stage.addEventListener('touchend',rememberTable,{passive:true});
    stage.addEventListener('scrollend',rememberTable,{passive:true});
    addEventListener('pagehide',rememberTable);
    tableDialog.addEventListener('click',event=>{
      if(!event.target.closest('a[href]'))return;
      rememberTable();
    },true);
     tableDialog.addEventListener('close',()=>{
       tableDialog.lastElementChild.replaceChildren();
       restoreViewerPlace(tablePlace);tablePlace=null;
       if(location.href===tableDialogURL&&!closeSavedTableRoute()&&new URL(location.href).searchParams.has('table'))history.back();
    });
    document.body.append(tableDialog);
  }
   const versions=tableVersions.get(table);
   const side=versions?(table===versions.book?'book':'summary'):'';
   tableDialog.dataset.tableSide=side;
   const choices=tableDialog.querySelector('.table-versions');
   choices.hidden=!versions;
   if(versions)for(const button of choices.querySelectorAll('button')){
     const target=versions[button.dataset.source];
     button.setAttribute('aria-pressed',String(table===target));
     button.onclick=()=>{if(table!==target)showTable(target,null,true);};
   }
   const enlarged=table.cloneNode(true);
   for(const cell of enlarged.querySelectorAll('tbody :is(td,th)'))if(!tableText(cell)&&!cell.querySelector('img,svg,button,a'))cell.dataset.emptyDetail='';
   for(const control of enlarged.querySelectorAll('.reading-more-row,.print-note'))control.remove();
   for(const row of enlarged.querySelectorAll('[data-extra-row]'))delete row.dataset.extraRow;
   if(!enlarged.matches('.visual-grid'))layoutGrid(enlarged);
  HazzardEvidence.cloneTableControls(table,enlarged);
  for(const node of enlarged.querySelectorAll('[id],[tabindex],[data-unit]')){
    node.removeAttribute('id');node.removeAttribute('data-unit');
    if(!node.matches('.study-abbr')){
      node.removeAttribute('tabindex');
      if(node.getAttribute('role')==='button')node.removeAttribute('role');
    }
  }
  const stage=tableDialog.lastElementChild;
  tableDialog.dir=getComputedStyle(table).direction;tableDialog.lang=table.closest('[lang]')?.lang||document.documentElement.lang;
  const record=tableRecords.get(table),head=tableDialog.firstElementChild;
  head.querySelector('.table-bookmark')?.remove();
   const name=head.querySelector('strong');name.textContent=viewerTableTitle(table);
   raiseNoteLetter(name,table.closest('.reading-table-frame')?.querySelector('.reading-table-subject'));
   tableDialog.setAttribute('aria-label',viewerTableTitle(table,true));
   if(record)head.querySelector('.table-close').before(tableBookmarkButton(record,tableDialog.lang==='he'));
  stage.replaceChildren(enlarged,...tableCompany(table));if(!tableDialog.open)HazzardControls.viewer(tableDialog);
  HazzardChapterContent.layOutReadableBlocks(enlarged,{book:versions?.book===table||/^\d+$/.test(reader.cid)});
   const activeTableURL=new URL(location.href);
   const last=history.state?.tableVisit;
   const visit=last?.url===activeTableURL.href&&(!last.side||last.side===side)?last:
     activeTableURL.searchParams.has('table')||activeTableURL.searchParams.has('savedTable')?
       HazzardScreenResume.get(tableResumeKey(activeTableURL,side))||
       (!activeTableURL.searchParams.has('tableSide')?HazzardScreenResume.get(tableResumeKey(activeTableURL)):null):null;
   tableDialog.dataset.layout='grid';
   enlarged.classList.remove('visual-cards');
   const padding=getComputedStyle(stage);
   const width=stage.clientWidth-parseFloat(padding.paddingLeft)-parseFloat(padding.paddingRight);
   // A table that stands as a table on the page opens as one, with the same columns, a little smaller where the frame is narrower.
   const stands=table.classList.contains('visual-grid')&&!!table.clientWidth&&!table.classList.contains('visual-cards');
   const open=visit?.layout||(!stands&&(table.classList.contains('visual-cards')||needsCards(enlarged,width))?'cards':'grid');
   enlarged.toggleAttribute('data-as-on-page',stands);
   setTableLayout(open,visit?visit.scale:stands?0:1);
  if(visit)[...enlarged.querySelectorAll('.exam-count-toggle')].forEach((b,i)=>{if(Boolean(visit.expanded?.[i])!==(b.getAttribute('aria-expanded')==='true'))b.click();});
   stage.scrollTo(visit?.left||0,visit?.top||0);
  const mark=markId&&enlarged.querySelector('[data-mark-key="'+CSS.escape(markId)+'"]');
  if(mark){
    mark.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
    mark.tabIndex=-1;mark.focus({preventScroll:true});
  }else if(!tableDialog.contains(document.activeElement)||document.activeElement?.disabled){
    tableDialog.querySelector('.table-close').focus({preventScroll:true});
  }
   tableDialogURL=location.href;
}
// What belongs to a table and stands beside it on the page: its Current practice box, its correction and its notes.
function tableCompany(table){
  const frame=table.closest('.reading-table-frame'),company=[],words=[...frame?.querySelectorAll('.print-note')||[]];
  for(let node=frame?.nextElementSibling;node;node=node.nextElementSibling){
    // The Book's table behind a Summary table is hidden on the page, and its notes with it.
    if(node.matches('[hidden],[data-reader-metadata],[data-table-heading-copy],.reading-source-former,.reading-tested-former')&&!(frame.hidden&&node._readingNoteOwner===frame))continue;
    // A box under a paragraph speaks of that paragraph, whatever table was placed between them.
    if(node._subject&&node._subject!==frame&&node._readingNoteOwner!==frame)break;
    if(!node.matches('.dose-note-open')&&node._readingNoteOwner!==frame&&!/^(?:Current practice|Correction|נוהג עדכני)/.test(tableText(node.matches('.study-current-practice')?node:null)))break;
    words.push(...node.querySelectorAll('.print-note'));company.push(node.cloneNode(true));company.at(-1).hidden=false;
  }
  // "In the table below, read ... in thousands": the line over the table says how to read it.
  let above=frame?.previousElementSibling;
  while(above?.matches('[hidden],[data-reader-metadata],.reading-source-former'))above=above.previousElementSibling;
  if(above?.matches('p')&&/^In (?:the table|Table \d+-\d+[a-z]?) below\b/.test(tableText(above))){
    const box=document.createElement('div');box.className='dose-note-open';box.append(...above.cloneNode(true).childNodes);company.unshift(box);
  }
  for(const box of company)for(const word of box.querySelectorAll('.print-note'))word.remove();
  for(const note of words.flatMap(word=>word._notes)){
    const box=document.createElement('div');box.className='dose-note-open';
    for(const part of note.childNodes)if(!part.hidden)box.append(part.cloneNode(true));
    for(const line of box.querySelectorAll('[hidden]'))line.remove();
    company.push(box);
  }
  for(const box of company)for(const node of [box,...box.querySelectorAll('[id],[data-unit],[data-mark-key],[data-marked]')])for(const key of ['id','data-unit','data-mark-key','data-marked'])node.removeAttribute(key);
  return company;
}
 function setTableLayout(layout,scale=1){
   const blankGrid=tableDialog.lastElementChild.firstElementChild.hasAttribute('data-blank-grid');
   if(blankGrid)layout='grid';
   tableDialog.querySelector('.table-views button[data-layout=cards]').hidden=blankGrid;
   tableDialog.dataset.layout=layout;
   tableDialog.querySelector('.table-zoom-controls').hidden=layout==='cards';
  for(const button of tableDialog.querySelectorAll('.table-views button'))button.setAttribute('aria-pressed',String(button.dataset.layout===layout));
   const stage=tableDialog.lastElementChild,table=stage.firstElementChild;
   table.classList.toggle('visual-cards',layout==='cards');
   table.style.zoom='';
   table.style.minInlineSize='';
   table.removeAttribute('data-fits');
   if(layout==='cards')fitCardFields(table);
   const width=Math.ceil(table.getBoundingClientRect().width);
   const padding=getComputedStyle(stage);
   const available=stage.clientWidth-parseFloat(padding.paddingLeft)-parseFloat(padding.paddingRight);
   tableFit=layout==='cards'?1:Math.min(1,available/Math.max(1,width));
   if(layout==='grid'){
     table.style.minInlineSize=width+'px';
     table.toggleAttribute('data-fits',width<=available+1);
   }
  resizeTable(scale);stage.scrollTo(0,0);
}
// Explanations mount independently of the chapter reader and can be in an exam.
document.addEventListener('click',ev=>{
  const table=ev.target.closest?.('.mcq-explanation table');
  if(table&&!ev.target.closest('a,button,input,summary')&&getSelection().isCollapsed)showTable(table);
});
document.addEventListener('keydown',ev=>{
  if((ev.key==='Enter'||ev.key===' ')&&ev.target.matches?.('.mcq-explanation table')){ev.preventDefault();showTable(ev.target);}
});
let readingMaterial;
async function readingMaterialFor(chapter){
  const data=await (readingMaterial||=fetch('data/reading-material.json').then(r=>r.json()).catch(()=>{readingMaterial=null;return {};}));
  return data[chapter==='articles'?chapter:chapter.replace(/s$/,'')];
}
async function pairedSummaryText(copy,chapter){
  const material=await readingMaterialFor(chapter);
  if(!material?.pairs)return null;
  const fullPlates=[...copy.querySelectorAll('img[alt]')].filter(photo=>!photo.closest('[data-reading-quick-only],[data-non-hazzard]'));
  const numbers=new Set(fullPlates.map(photo=>chapterPlateNumber(photo,material)));
  const root=document.createElement('article');
  root.dataset.chapterId=chapter;
  for(const number of Object.keys(material.pairs)){
    const entry=material.tables?.[number];
    if(!numbers.has(number)||!entry?.rows)continue;
    const grid=tableFromText(entry.rows,entry.beforeRows,entry.afterRows,number,chapter);
    if(!grid)continue;
    prepareReadingGrid(grid);
    root.append(grid);
  }
  return root.childElementCount?root:null;
}
async function installTableViewer(){
  const copy=reader.copy;
  if(/^(?:\d+s?|H\d+s|laws?|articles)$/.test(reader.cid)){
    const material=await readingMaterialFor(reader.cid);
    if(reader.copy!==copy)return;
    copy._readingMaterial=material;
  }
  liftPrintedTables(copy);
  HazzardChapterContent.learnWords(copy);
  const tables=[...reader.copy.querySelectorAll('table')];
  tableOrder.set(reader.copy,tables);
  tables.forEach(table=>{
    if(!HazzardChapterContent.isProseNode(table))return;
    let wrap=table.parentElement;
    if(!wrap.matches('.table-wrap')){
      wrap=document.createElement('div');wrap.className='table-wrap';
      for(const key of ['readingFullOnly','readingQuickOnly']){
        if(table.dataset[key]!==undefined)wrap.dataset[key]=table.dataset[key];
      }
      table.before(wrap);wrap.append(table);
    }
    for(const th of table.querySelectorAll('th'))if(!th.textContent.trim()&&!th.children.length)th.setAttribute('role','presentation');
  });
  const route={chapter:reader.cid,...(reader.copy.dataset.lawSource?{lawCard:reader.copy.dataset.lawSource}:{})};
  mountLooseTableLists(reader.copy);
  const groups=new Map();
  mountTables(reader.copy,reader.cid,route,null,'table',false,groups);
  mountTables(reader.copy,reader.cid,route,null,'scan',false,groups);
  const mounted=[...groups.values()].map(group=>mountReadingTable(group,tables));
  if(/^\d+s$/.test(reader.cid))linkSummaryTables(copy,mounted,reader.cid.slice(0,-1),tables);
  pairTables(copy);
  for(const figure of copy.querySelectorAll('figure:not(.reading-table-frame)'))mountFigure(figure);
  if(/^\d+$/.test(reader.cid))await linkTableNames(copy,tables);
  if(groups.size)paintTableBookmarks(reader.copy);
}
readerScroll.addEventListener('click',event=>{
  if(event.defaultPrevented)return;
  if(matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  const table=event.target.closest('table');
  if(!table||!reader.copy.contains(table)||!markBar.hidden||!getSelection().isCollapsed||event.target.closest('a,button,summary,input,img,svg,abbr.study-abbr,[data-marked]'))return;
   if(table.classList.contains('visual-grid')||getComputedStyle(table).display==='block')return;
  showTable(table);
});
const lawCitationSize=new ResizeObserver(entries=>{
  for(const {target} of entries){
    for(const link of target.querySelectorAll('.section-sources a[href],.reading-sources a[href],.law-sources a[href],a.cite-line,a.pg-cite')){
      if(!HazzardChapterContent.isProseNode(link)||link.dataset.fullCitation||link.closest('details:not([open])')||!link.clientWidth||link.scrollWidth<=link.clientWidth+1)continue;
      // On a narrow screen keep the entire long title in readable prose and provide one compact source link.
      const title=link.textContent.trim(),label=document.createElement('span');
      label.className='law-source-title';label.dir='auto';label.append(...link.childNodes);
      link.before(label,' ');link.dataset.fullCitation='1';link.dataset.readerMetadata='citation-action';link.textContent='פתיחת המקור';
      link.setAttribute('aria-label','פתיחת המקור: '+title);link.title=title;
    }
  }
});
// Hidden folds and distant tables only need width measurements as they approach the reader.
const nearbyTables=new IntersectionObserver(entries=>{
  for(const {target,isIntersecting} of entries){
    if(!reader.copy.contains(target))continue;
    const table=target.querySelector('table');
    for(const node of [target,table].filter(Boolean)){
      if(isIntersecting)tableWidths.observe(node);else tableWidths.unobserve(node);
    }
  }
},{root:readerScroll,rootMargin:'400px 0px'});
function measureTables(){
  lawCitationSize.disconnect();if(reader.cid==='law'||reader.cid==='laws')lawCitationSize.observe(reader.copy);
  tableWidths.disconnect();nearbyTables.disconnect();changedTables.clear();
  for(const wrap of reader.copy.querySelectorAll('.reading-table-frame,.table-wrap')){
    const grid=wrap.querySelector('table.visual-grid');
    if(grid){
      // Grid width can spill into the scrollport before it comes into view.
      // Fit mounted grids together after the reading column has its width.
      tableWidths.observe(grid);
      changedTables.add(grid);
    }else if(wrap.matches('.table-wrap'))nearbyTables.observe(wrap);
  }
  if(changedTables.size&&!tableFrame)tableFrame=requestAnimationFrame(updateTableWidths);
}
  return {zoom,openZoom,closeZoom,attachGuide:guideFor,readingTables,tableDisplayTitle,paintTableBookmarks,tableById,reopenSavedTable,showTable,installTableViewer,measureTables,
    get dialog(){return tableDialog;},get dialogURL(){return tableDialogURL;}};
};
