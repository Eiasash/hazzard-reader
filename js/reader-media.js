window.HazzardCreateMedia=reader=>{
  const {router,BOOKMARK_KEY,loadReadingImage,readingChapterId,markBar,readerScroll,visibleReadingAnchor,holdReadingAnchor,readingTopEdge,readJSON,writeJSON,flash,scrollPositions,setHeaderHidden,currentPrimaryScroller,refreshSavedPlaces,removals,notebookBaseChapter,notebookTitle}=reader;
// ---------- images: tap or double-tap to open a zoomable view ----------
 const zoom=document.createElement('dialog');zoom.id='imageZoom';zoom.setAttribute('aria-label','Zoomed figure');zoom.dataset.readerMetadata='zoom';zoom.innerHTML='<div class="zoom-stage"></div><div class="zoom-bar action-bar"><strong class="zoom-title" dir="auto" hidden></strong><span class="table-zoom-controls action-bar"><button type="button" class="zoom-fit">Fit</button><button type="button" class="zoom-actual">Actual size</button><button type="button" class="zoom-out" aria-label="Zoom out">−</button><button type="button" class="zoom-in" aria-label="Zoom in">+</button></span><button type="button" class="zoom-close">Close</button></div><p class="zoom-caption" dir="auto"></p>';document.body.append(zoom);
// zoomEntry: the URL of the same-URL history entry the viewer pushed (Back closes it); zoomEntryClosing: Close took it off.
let zs={scale:1,x:0,y:0,base:1},zEl=null,zoomPlace=null,printedZoomId=null,zoomEntry=null,zoomEntryClosing=false;const zPtr=new Map();let zLastTap={t:0,x:0,y:0},zPrev=null;
function zApply(){
  if(!zEl)return;
  const stage=zoom.querySelector('.zoom-stage'),caption=zoom.querySelector('.zoom-caption'),space=stage.clientHeight-caption.offsetHeight;
  const w=zEl._w*zs.scale,h=zEl._h*zs.scale;
  zs.x=w<=stage.clientWidth?(stage.clientWidth-w)/2:Math.min(0,Math.max(stage.clientWidth-w,zs.x));
   zs.y=h<=space?(zoom.classList.contains('printed-table-viewer')?0:(space-h)/2):Math.min(0,Math.max(space-h,zs.y));
  zEl.style.transform='translate('+zs.x+'px,'+zs.y+'px) scale('+zs.scale+')';
  caption.style.top=(stage.offsetTop+Math.min(space,Math.max(0,zs.y+h)))+'px';
}
function zFit(preserveZoom=false){
  if(!zEl)return;
  const stage=zoom.querySelector('.zoom-stage'),available=Math.max(1,stage.clientHeight-zoom.querySelector('.zoom-caption').offsetHeight);
  const base=Math.min(stage.clientWidth/Math.max(1,zEl._w),available/Math.max(1,zEl._h));
  if(preserveZoom&&zs.scale>zs.base*1.01){
    zs.base=base;zs.scale=Math.max(base,zs.scale);
  }else zs={scale:base,base,x:0,y:0};
  zApply();
}
function rememberPrintedZoom(){
  if(!printedZoomId||!zoom.open)return;
  HazzardScreenResume.keep({printedZoom:{id:printedZoomId,scale:zs.scale,x:zs.x,y:zs.y}});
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
    parent.searchParams.delete(key);
    router.ensureParent(parent);
    return;
  }
  url.searchParams.set(key,value);
  const {hazzardSnapshot,...current}=history.state||{};
  router.commitUI(url,{...current,...state},false);
}
function openZoom(src){
   const record=tableRecords.get(src),isTable=!!record;
   window.HazzardDebug?.study?.media(isTable?'table':'figure',src,tableHeadings.get(src)?.caption);
   const url=new URL(location.href);
   if(isTable&&reader.copy.contains(src))tableRoute(url,'printedTable',record.tableId,{hazzardZoom:1,printedZoom:null});
   printedZoomId=isTable?record.tableId:null;zoomEntry=null;
   if(zoom.open)zoom.close();
   zoomPlace=captureViewerPlace(src);
  const stage=zoom.querySelector('.zoom-stage');stage.replaceChildren();
  const label=src.getAttribute('alt')||src.querySelector(':scope>title')?.textContent||src.getAttribute('aria-label')||'Zoomed figure';
   const title=zoom.querySelector('.zoom-title');
   zoom.classList.toggle('printed-table-viewer',isTable);
   title.hidden=!isTable;
   title.textContent=isTable?viewerTableTitle(src):'';
   zoom.setAttribute('aria-label',isTable?viewerTableTitle(src,true):label);
    const caption=zoom.querySelector('.zoom-caption');
    const figureCaption=src.closest('figure')?.querySelector('figcaption')?.innerText?.trim()||label;
    caption.textContent=isTable||/^figure\s+\d+(?:[-–‑]\w+)+\.?$/i.test(figureCaption)?'':figureCaption;
    caption.hidden=!caption.textContent;
  const bar=zoom.querySelector('.zoom-bar');
  bar.querySelector('.table-bookmark')?.remove();
  if(tableRecords.has(src))bar.insertBefore(tableBookmarkButton(tableRecords.get(src)),bar.querySelector('.zoom-close'));
  if(src.tagName.toLowerCase()==='img'){loadReadingImage(src);zEl=new Image();zEl.src=src.currentSrc||src.src;zEl.alt=src.alt||'';zEl._w=src.naturalWidth||Number(src.getAttribute('width'))||src.width;zEl._h=src.naturalHeight||Number(src.getAttribute('height'))||src.height}
  else{const r=src.getBoundingClientRect();zEl=src.cloneNode(true);zEl.setAttribute('aria-label',label);zEl.removeAttribute('aria-haspopup');zEl.setAttribute('width',r.width);zEl.setAttribute('height',r.height);zEl._w=r.width;zEl._h=r.height}
  zLastTap.t=0;zEl.setAttribute('class','zoom-img');zEl.removeAttribute('tabindex');zEl.removeAttribute('role');zEl.removeAttribute('data-unit');zEl.removeAttribute('data-marked');zEl.style.width=zEl._w+'px';zEl.style.height=zEl._h+'px';stage.append(zEl);
   HazzardControls.viewer(zoom);
   zFit();
   if(isTable){
     const saved=history.state?.printedZoom;
     if(saved?.id===printedZoomId&&[saved.scale,saved.x,saved.y].every(Number.isFinite)){
       Object.assign(zs,{scale:Math.max(zs.base,saved.scale),x:saved.x,y:saved.y});
     }else zs.scale=Math.max(zs.base,Math.min(1,Math.max(zs.base*1.6,.55)));
     zApply();
     if(url.searchParams.get('printedTable')===printedZoomId||url.searchParams.get('savedTable')===printedZoomId)return;
   }
   if(new URL(location.href).searchParams.get('savedTable')===tableRecords.get(src)?.tableId)return;
   try{
     HazzardScreenResume.push({hazzardZoom:1});zoomEntry=location.href;
  }catch{}
}
window.HazzardOpenZoom=openZoom;
function closeZoom(fromPop){
  if(!zoom.open)return;
   const place=zoomPlace;zoomPlace=null;
   zoom.close();zPtr.clear();printedZoomId=null;
   restoreViewerPlace(place);
  if(!fromPop&&!closeSavedTableRoute()){
    if(history.state?.hazzardZoom||new URL(location.href).searchParams.has('printedTable')){
      zoomEntryClosing=zoomEntry===location.href;history.back();
    }
  }
}
zoom.querySelector('.zoom-fit').onclick=()=>{zLastTap.t=0;zFit();rememberPrintedZoom();};
zoom.querySelector('.zoom-actual').onclick=()=>{
  const stage=zoom.querySelector('.zoom-stage'),space=stage.clientHeight-zoom.querySelector('.zoom-caption').offsetHeight;
  zs.scale=1;zs.x=(stage.clientWidth-zEl._w)/2;zs.y=(space-zEl._h)/2;zApply();rememberPrintedZoom();
};
zoom.addEventListener('keydown',event=>{
  const direction={ArrowLeft:[1,0],ArrowRight:[-1,0],ArrowUp:[0,1],ArrowDown:[0,-1]}[event.key];
  if(!direction||event.altKey||event.ctrlKey||event.metaKey||!zEl)return;
  const stage=zoom.querySelector('.zoom-stage');
  zs.x+=direction[0]*stage.clientWidth/5;
  zs.y+=direction[1]*stage.clientHeight/5;
  event.preventDefault();zApply();rememberPrintedZoom();
});
 zoom.querySelector('.zoom-close').onclick=()=>closeZoom(false);
 for(const [selector,factor] of [['.zoom-out',1/1.25],['.zoom-in',1.25]]){
   zoom.querySelector(selector).onclick=()=>{
     const stage=zoom.querySelector('.zoom-stage').getBoundingClientRect();
     zAbout(stage.x+stage.width/2,stage.y+stage.height/2,factor);rememberPrintedZoom();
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
  if(zoom.open&&(!printedZoomId||zoomPlace?.url!==location.href))closeZoom(true);
  return own;
}
addEventListener('resize',()=>{if(zoom.open)zFit(!!printedZoomId);});
zoom.addEventListener('lostpointercapture',rememberPrintedZoom);
addEventListener('pagehide',rememberPrintedZoom);
const zStage=zoom.querySelector('.zoom-stage');let zMulti=false;
zStage.addEventListener('pointerdown',e=>{if(e.pointerType!=='touch'&&e.button!==0)return;if(!zPtr.size)zMulti=false;else{zMulti=true;zLastTap.t=0;}zStage.setPointerCapture(e.pointerId);zPtr.set(e.pointerId,{x:e.clientX,y:e.clientY,sx:e.clientX,sy:e.clientY});zPrev=null;
  if(e.pointerType==='touch'&&zPtr.size===1){const now=performance.now();if(now-zLastTap.t<320&&Math.hypot(e.clientX-zLastTap.x,e.clientY-zLastTap.y)<30){if(zs.scale>zs.base*1.05)zFit();else zAbout(e.clientX,e.clientY,2.5);zLastTap={t:0,x:0,y:0}}else zLastTap={t:now,x:e.clientX,y:e.clientY}}});
zStage.addEventListener('pointermove',e=>{if(!zPtr.has(e.pointerId))return;const old=zPtr.get(e.pointerId);zPtr.set(e.pointerId,{...old,x:e.clientX,y:e.clientY});
  const canPan=zs.scale>zs.base*1.01;
  if(zPtr.size>=2){const [p1,p2]=[...zPtr.values()],d=Math.hypot(p1.x-p2.x,p1.y-p2.y),mx=(p1.x+p2.x)/2,my=(p1.y+p2.y)/2;if(zPrev){zs.x+=mx-zPrev.mx;zs.y+=my-zPrev.my;zAbout(mx,my,d/zPrev.d)}zPrev={d,mx,my}}
  else if(canPan){zs.x+=e.clientX-old.x;zs.y+=e.clientY-old.y;zApply()}});
zStage.addEventListener('pointerup',e=>{const info=zPtr.get(e.pointerId);zPtr.delete(e.pointerId);zPrev=null;if(!info||zMulti)return;
  const dy=e.clientY-info.sy,dx=e.clientX-info.sx;
  if(e.pointerType==='touch'&&zs.scale<=zs.base*1.01&&dy>72&&dy>1.5*Math.abs(dx))closeZoom(false);});
zStage.addEventListener('pointercancel',e=>{zPtr.delete(e.pointerId);zPrev=null});
zStage.addEventListener('dblclick',e=>{if(e.target===zStage||e.sourceCapabilities?.firesTouchEvents)return;if(zs.scale>zs.base*1.05)zFit();else zAbout(e.clientX,e.clientY,2.5);});
zStage.addEventListener('wheel',e=>{e.preventDefault();zAbout(e.clientX,e.clientY,e.deltaY<0?1.2:1/1.2)},{passive:false});
readerScroll.addEventListener('click',e=>{const im=e.target.closest('img,svg');if(!im||!reader.copy.contains(im)||im.closest('button,a,summary'))return;const fig=im.closest('svg')||im;e.preventDefault();e.stopPropagation();openZoom(fig)},true);
 let tableDialog,tableDialogURL,tablePlace,tableScale=1,tableFit=1;
 const tableRecords=new WeakMap(),tableBookmarkRecords=new WeakMap(),tableRoots=new WeakMap();
 const tableHeadings=new WeakMap(),phoneTables=matchMedia('(width < 700px)');
const tableText=node=>node?.textContent.replace(/\s+/g,' ').trim()||'';
 function tableDisplayTitle(record){
  const title=record?.title||'Table';
  if(!record||!new URLSearchParams(record.route).has('concept'))return title;
  return title.replace(/ · (?:Deciding rule|הכלל המכריע)$/u,'');
 }
 function viewerTableTitle(table,withChapter=false){
   const record=tableRecords.get(table),parts=tableHeadings.get(table);
   return [...new Set([withChapter&&parts?.chapter,parts?.caption||tableDisplayTitle(record)].filter(Boolean))].join(' · ');
 }
 function phoneTableRows(table,force=false){
   if(table.classList.contains('phone-records'))return;
   const rows=[...table.rows];
   const columns=Math.max(0,...rows.map(row=>[...row.cells].reduce((total,cell)=>total+cell.colSpan,0)));
   if(!force&&columns<3)return;
   const heading=table.tHead?.rows[table.tHead.rows.length-1]||
     rows.find(row=>row.cells.length>1&&[...row.cells].every(cell=>cell.tagName==='TH'&&cell.scope!=='row'));
   const fields=heading?[...heading.cells].flatMap(cell=>Array(cell.colSpan).fill(tableText(cell))):[];
   const spans=[];
   let group=null;
    table.classList.add('phone-records');
    if(columns===2)table.classList.add('card-single-field');
   for(const row of rows){
     if(row===heading||row.parentElement===table.tHead){row.classList.add('phone-record-head');group=null;continue;}
     let column=0,first=null;
     for(const cell of row.cells){
       while(spans[column]>0){spans[column]--;column++;}
       if(column===0&&cell.colSpan===1&&cell.rowSpan===1&&row.cells.length>1)first=cell;
       if(column)cell.dataset.field=fields[column]||(table.closest('[dir]')?.dir==='rtl'?'\u05e2\u05de\u05d5\u05d3\u05d4 ':'Column ')+(column+1);
       if(!tableText(cell)&&!cell.querySelector('img,svg,math'))cell.classList.add('phone-record-empty');
       for(let i=0;i<cell.colSpan;i++)spans[column+i]=cell.rowSpan>1?cell.rowSpan-1:0;
       column+=cell.colSpan;
     }
     while(column<spans.length){if(spans[column]>0)spans[column]--;column++;}
     const label=first&&!first.querySelector('a,button,input,select,textarea,summary,img,svg,math,[tabindex]')?tableText(first):'';
     if(label&&group?.label===label&&group.section===row.parentElement){
       group.first.classList.add('phone-record-group-title');
       first.classList.add('phone-record-group-repeat');
     }else group=label?{label,first,section:row.parentElement}:null;
   }
 }
// Cell edits change the content hash. Reuse an old bookmark only for a
// unique named text table on its original route. Never guess from a position.
function matchesSavedTable(record,saved){
  return record&&record.route===saved.route&&record.chapter===saved.chapter&&record.title===saved.title&&
    record.tableId.split('-')[0]===saved.tableId.split('-')[0];
}
function tableById(root,id,saved){
  const nodes=[...root.querySelectorAll('table,img')];
  const exact=nodes.find(node=>tableRecords.get(node)?.tableId===id);
  if(exact||!saved||!/^(?:table|stem)-/.test(id)||bareTitle.test(saved.title)||/^(?:Table|טבלה)$/i.test(saved.title))return exact;
  const named=nodes.filter(node=>matchesSavedTable(tableRecords.get(node),saved));
  return named.length===1?named[0]:null;
}
function savedTableRecord(record,list){
  const match=list.find(item=>item.kind==='table'&&item.route===record.route&&item.tableId===record.tableId);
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
  button.setAttribute('aria-label',he?'שמירת טבלה במחברת':'Bookmark table');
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
  if(item){
    if(item.matches('img'))openZoom(item);
    else showTable(item);
  }else flash('This saved table is no longer available here.');
}
// Clinical lists such as successive drug names have no spaces at the slashes.
 // A word-break opportunity keeps each name and the saved text intact in both
 // the reading table and the viewer's clone.
function allowTableListBreaks(table){
  if(!table.textContent.includes('/'))return;
  const walker=document.createTreeWalker(table,NodeFilter.SHOW_TEXT);
  for(let node;node=walker.nextNode();){
    if(node.parentElement.closest('code,pre')||!node.data.includes('/'))continue;
    const points=[...node.data.matchAll(/\/(?=\p{L}{2})/gu)];
    for(const point of points.reverse()){
      const tail=node.splitText(point.index+1);
      tail.before(document.createElement('wbr'));
    }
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
const bareTitle=/^(?:table|טבלה)\s*\d+(?:[.–-]\d+[a-z]?)?(?:[\s,().–-]|continued|cont|p{1,2}\.?\s*\d+)*$/iu;
const withoutPrintLocator=name=>name.replace(/\s*\(printed\s+[\d–-]+\)$/i,'');
function printedTitle(image,wrap){
  const note=wrap.querySelector('figcaption'),number=printedNumber(image.alt);
  // A scan can have its real title below it, or in a bold lead followed
  // by ordinary prose. Never borrow the caption of the adjoining plate.
  if(number){
    for(const side of ['nextElementSibling','previousElementSibling']){
      const adjacent=neighbor(wrap,side);
      const row=adjacent?.matches('.note.caption-in-image')?adjacent.querySelector(':scope>p:only-child'):adjacent;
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
  const fields=()=>[...table.tHead?.rows[0]?.cells||[]].map(titleOf).filter(Boolean).slice(0,2).join(' · ');
  const section=()=>titleOf([...reader.copy.querySelectorAll('h2,h3,h4,h5,h6')].findLast(h=>h.compareDocumentPosition(wrap)&Node.DOCUMENT_POSITION_FOLLOWING));
  if(scan){
    const source=printedTitle(table,wrap),name=withoutPrintLocator(titleOf(source))||table.alt;
    if(bareTitle.test(name)){
      const previous=neighbor(wrap,'previousElementSibling');
      const previousImage=previous?.matches('figure')&&previous.querySelector('details.reading-table>img');
      const previousCaption=previousImage&&printedNumber(previousImage.alt)===printedNumber(table.alt)&&tableHeadings.get(previousImage)?.caption;
      if(previousCaption)return {caption:previousCaption.replace(/\s*\(continued\)$/i,'')+' (continued)'};
      const title=HazzardChapterContent.pictureInfo(table)?.[2];
      return {caption:typeof title==='string'?'Table '+printedNumber(table.alt)+': '+title:table.alt};
    }
    return {caption:name,source};
  }
  const name=above?.matches('p')?titleOf(above):'';
  if(above?.matches('p:not([data-repeated-table-title])')&&!above.querySelector('img,svg')){
    const lead=above.querySelector(':scope > strong,:scope > em');
    const label=withoutPrintLocator(name);
    if(label&&lead&&label===withoutPrintLocator(titleOf(lead))&&(!/[.!?]$/.test(label)||isTableHeading(label))){
      // When one printed plate is followed by its text equivalent, the plate
      // owns the printed caption and the grid names its own comparison.
      const previous=printedNumber(label)&&neighbor(above,'previousElementSibling');
      const image=previous&&previous.matches('figure')&&previous.querySelector('img[alt]');
      if(image&&printedNumber(image.alt)===printedNumber(label))return {caption:fields()};
      return {caption:label,source:above};
    }
  }
  // A section heading remains an outline destination. Use the column
  // subjects for its table instead of repeating the heading in the bar.
  const context=HazzardReading.isSourceLine(name)?neighbor(above,'previousElementSibling'):above;
  const heading=context?.matches('h2,h3,h4,h5,h6,[data-repeated-table-title]')||wrap.closest('.study-numbers');
  if(heading)return {caption:fields()||section()||notebookTitle(chapter)};
  for(let node=above,i=0;node&&i<4&&!node.matches('h1,h2,h3,h4,h5,h6,figure,table,.table-wrap');node=node.previousElementSibling,i++){
    if(!node.matches('p,figcaption'))continue;
    const title=titleOf(node);
    if(isTableHeading(title))return {caption:title};
  }
  const firstColumn=tableText(table.tHead?.rows[0]?.cells[0]);
  const comparison=chapter==='59'&&firstColumn==='Subtype'?'Dementia subtype comparison':chapter==='59'&&firstColumn==='Biomarker framework'?'Alzheimer disease biomarker frameworks':'';
  return {caption:comparison||section()||fields()||notebookTitle(chapter)};
}
// Use the original caption node in the title bar. This keeps its text
// units, marks, page links and question targets intact.
function readingTableFrame(table,wrap,bar,caption,source,record,scan,he){
  if(!scan)allowTableListBreaks(table);
  const fold=HazzardChapterContent.disclosure('','reading-table');
  fold.dataset.longKey=record.tableId;
  const summary=fold.firstElementChild;
  summary.className='reading-table-title';
  summary.dir=bar.dir=he?'rtl':'ltr';
  summary.lang=bar.lang=he?'he':'en';
  const label=document.createElement('span'),kind=document.createElement('span'),subject=source||document.createElement('bdi');
  label.className='reading-table-meta';kind.className='reading-table-kind';subject.classList.add('reading-table-subject');
  kind.textContent=he?(scan?'טבלה מודפסת':'טבלה'):(scan?'Printed table':'Table');
  label.append(kind);
  if(!scan){
    const count=[...table.tBodies].reduce((n,b)=>n+b.rows.length,0);
    const value=document.createElement('span');value.className='reading-table-count';
    value.textContent=he?(count===1?'שורה אחת':count+' שורות'):count+(count===1?' row':' rows');
    label.append(' ',value);
  }else{
    const note=wrap.querySelector('figcaption');
    if(note&&note!==subject)note.dataset.tableHeadingCopy='';
  }
  if(source){
    // Only the generated label is reader metadata. Highlighted caption
    // text must remain in the same source index as ordinary paragraphs.
    delete summary.dataset.readerMetadata;
    label.dataset.readerMetadata='table';
    source.classList.remove('caption-in-image');
    for(const child of source.querySelectorAll('.caption-in-image'))child.classList.remove('caption-in-image');
  }else subject.textContent=caption;
  subject.dir='auto';
  label.append(' ');summary.append(label,subject);
  wrap.classList.add('reading-table-frame');
  wrap.dir=summary.dir;
  const full=bar.querySelector('.open-table')||document.createElement('button');
  if(scan){
    full.type='button';full.className='open-printed-table';full.onclick=()=>openZoom(table);bar.prepend(full);
  }
  full.dir=summary.dir;full.lang=summary.lang;
  full.textContent=he?'מסך מלא':'Full screen';
  full.setAttribute('aria-label',full.textContent+' · '+caption);
  table.before(bar,fold);fold.append(table);
  if(scan)for(const foot of wrap.querySelectorAll(':scope > .book-table-footnote'))fold.append(foot);
}
// A paragraph describing a table stays in the text, even if it begins with the table number.
function isTableHeading(text){
  return /^(?:table|טבלה)\s+\d+(?:[.\u2013-]\d+)?[a-z]?\s*(?:[:\u2014\u25a0.]\s*\S|[.\u2013-]\s+\S|$)/iu.test(text);
}
// A chapter's Key numbers, in its Revision view and on the Key numbers page: one record per row on a phone,
// with no heading before the value when it is the only one.
function keyNumberTable(table){
  if([...table.tHead?.rows[0]?.cells||[]].filter(cell=>!cell.matches('.reading-source-former')).length<=2)table.classList.add('card-single-field');
  if(!table.querySelector('th[scope=rowgroup]'))phoneTableRows(table);
}
function addTableControls(table,root,chapter,route,title,kind,counts,ordinal){
  if(tableRecords.has(table))return;
  const scan=kind==='scan';
  const wrap=table.parentElement;
  const reading=root===reader.copy&&reader.readingPage;
  const above=wrap.matches('.table-wrap,figure,.mcq-lab-scroll')?neighbor(wrap,'previousElementSibling'):table.previousElementSibling;
  const resolved=reading?tableTitle(table,wrap,scan,above,chapter):null;
  const caption=resolved?.caption||tableText(table.caption)||
    (above?.matches('h2,h3,h4,h5,h6,caption,figcaption,p:has(>strong:only-child)')||isTableHeading(tableText(above))?titleOf(above):'');
  const he=chapter==='law'||table.closest('[lang]')?.lang==='he';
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
   tableRecords.set(table,record);tableRoots.set(record,root);
   const context=readingChapterId(chapter)?notebookTitle(chapter):'';
   const displayCaption=reading?caption:tableDisplayTitle(record);
   tableHeadings.set(table,{chapter:context,caption:displayCaption});
    if(!scan&&wrap.closest('.study-numbers'))keyNumberTable(table);
   // Scores in a grouped comparison need shared column headings and row spans.
   if(!scan&&!table.querySelector('th[scope=rowgroup]'))phoneTableRows(table,Boolean(route.concept)||chapter==='16'&&table.tHead?.rows[0]?.cells[1]?.textContent.trim()==='Representative NH problems');
   const bar=document.createElement('div');
   bar.className='table-actions';bar.dataset.readerMetadata='table';
   if(wrap.matches('.table-wrap[role="region"]')){
     const position=(he?'\u05d8\u05d1\u05dc\u05d4 ':'Table ')+ordinal;
     wrap.setAttribute('aria-label',displayCaption===position?position:position+' \u00b7 '+displayCaption);
   }
   const openLabel=he?'פתיחת '+displayCaption+' במסך מלא':'Open '+displayCaption+' in full screen';
   if(scan){
     // Chapter images already activate through their shared Enter and Space handler.
     table.setAttribute('aria-label',openLabel);
   }else{
     const open=document.createElement('button');
     open.type='button';open.className='open-table';open.textContent='Open table';open.dir='ltr';open.lang='en';
     open.setAttribute('aria-label',open.textContent+' \u00b7 '+displayCaption);open.onclick=()=>showTable(table);
     bar.append(open);
   }
   bar.append(tableBookmarkButton(record,he,null));
  if(reading){
    readingTableFrame(table,wrap,bar,displayCaption,resolved.source,record,scan,he);
  }else if(!scan&&!root.matches('#copy')&&!wrap.matches('.mcq-lab-scroll')){
    const scroll=document.createElement('div');scroll.className='table-content-scroll';
    table.before(bar,scroll);scroll.append(table);
  }else table.before(bar);
}
// Question screens keep large supporting material out of the way of the choices.
function foldQuestionMaterial(root){
  if(!root?.isConnected)return;
  const limit=2*Math.min(innerHeight,800);
  const blocks=[...root.querySelectorAll('table,ul,ol,dl')].filter(node=>
    !node.closest('details.reader-long,details:not([open]),nav,.mcq-options,.directory-list,[hidden]')&&
    node.offsetHeight>limit);
  const targets=new Set(blocks);
  for(const node of blocks){
    let parent=node.parentElement;
    while(parent!==root&&!targets.has(parent))parent=parent.parentElement;
    if(targets.has(parent))continue;
    const table=node.tagName==='TABLE';
    const count=table?[...node.tBodies].reduce((n,body)=>n+body.rows.length,0):
      node.tagName==='DL'?node.querySelectorAll(':scope > dt').length:node.childElementCount;
    const label=count+' '+(table?(count===1?'row':'rows'):(count===1?'item':'items'));
    const fold=HazzardChapterContent.disclosure(label,'reader-long');
    const summary=fold.firstElementChild;
    summary.dir='ltr';
    if(table){
      summary.setAttribute('aria-label',label+' · '+viewerTableTitle(node));
    }else{
      const preview=document.createElement('bdi');
      preview.textContent=tableText(node.firstElementChild).slice(0,100);
      summary.append(preview);
    }
    for(const key of ['readingFullOnly','readingQuickOnly']){
      if(node.dataset[key]!==undefined)fold.dataset[key]=node.dataset[key];
    }
    fold.dataset.longKey=tableRecords.get(node)?.tableId||HazzardTextKey(node.textContent);
    node.before(fold);fold.append(node);
  }
}
function mountTables(root,chapter,route,title,kind='table',reopen=true){
  if(!root)return;
  const base=notebookBaseChapter(chapter),group=readingChapterId(base)?base:'unassigned';
  const counts=new Map();let ordinal=0;
  for(const table of root.querySelectorAll(kind==='scan'?'img[alt]':'table')){
    if(kind==='scan'&&!/^table\b/i.test(table.alt))continue;
    if(root===reader.copy&&!HazzardChapterContent.isProseNode(table))continue;
    addTableControls(table,root,group,route,title,kind,counts,++ordinal);
  }
  // Wait for sibling tables before deciding whether a title is unique.
  if(ordinal)paintTableBookmarks(root);
  if(reopen){if(root!==reader.copy)foldQuestionMaterial(root);reopenSavedTable(root,route);}
}
window.HazzardTables={
  mount:mountTables,keyNumbers:keyNumberTable,
  question(root,q){
    const chapter=q.law?'law':(HazzardMCQ.studyChapter(q)||q.sourceType==='Article'&&'articles');
    const route={chapter:'bank',q:q.id},stem=root?.querySelector('.mcq-stem');
    const lab=stem?.querySelector('.mcq-lab-scroll');
    mountTables(stem,chapter,route,lab?.getAttribute('aria-label'),'stem',false);
    mountTables(root?.querySelector('.mcq-explanation'),chapter,route,null,'table',false);
    foldQuestionMaterial(stem);
    foldQuestionMaterial(root?.querySelector('.mcq-explanation'));
    if(root)reopenSavedTable(root,route);
  }
};
// Keep a grid wherever its words fit. When they cannot fit side by side,
 // reuse the viewer's card layout without moving a cell or its highlights.
 // Reconsider a folded grid only when space or type changes.
const tableCardSizes=new WeakMap();
function fitReadingTable(wrap){
  const fold=wrap.querySelector(':scope > details.reading-table[open]');
  const table=fold?.querySelector(':scope > table');
  if(!table||!fold.clientWidth)return;
  const key=[fold.clientWidth,document.documentElement.dataset.textSize,document.documentElement.dataset.font,phoneTables.matches].join('/');
  if(tableCardSizes.get(table)===key)return;
  if(tableCardSizes.delete(table)){
    fold.classList.remove('fit-cards');
    if(table.dataset.fitLabels!==undefined)table.classList.remove('phone-records');
  }
  if(table.offsetWidth<=fold.clientWidth+1)return;
  if(!table.classList.contains('phone-records')){
    phoneTableRows(table,true);
    table.dataset.fitLabels='';
  }
  tableCardSizes.set(table,key);
  fold.classList.add('fit-cards');
}
const tableWidths=new ResizeObserver(entries=>{
  const widths=new Map();
  for(const {target} of entries){
    const wrap=target.closest('.table-wrap');
    if(!target.clientWidth)continue;
    if(wrap&&!widths.has(wrap)){
      fitReadingTable(wrap);
      widths.set(wrap,{view:wrap.clientWidth,content:wrap.scrollWidth});
    }
  }
  for(const [wrap,{view,content}] of widths){
    wrap.classList.toggle('table-wide',view>0&&content>view+1);
    if(content>view+1)wrap.setAttribute('aria-description','Scroll sideways for more columns.');
    else wrap.removeAttribute('aria-description');
  }
});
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
const tableResumeKey=url=>'table:'+url.searchParams.get('chapter')+':'+(reader.copy.dataset.summaryMode||'book')+
  ':'+(url.searchParams.get('savedTable')||url.searchParams.get('table'));
function rememberTable(){
  if(!tableDialog?.open||location.href!==tableDialogURL)return;
  const url=new URL(tableDialogURL);
  if(!url.searchParams.has('table')&&!url.searchParams.has('savedTable'))return;
  const stage=tableDialog.lastElementChild;
  const visit={url:url.href,layout:tableDialog.dataset.layout,scale:tableScale,top:stage.scrollTop,left:stage.scrollLeft,
    expanded:[...stage.querySelectorAll('.exam-count-toggle')].map(b=>b.getAttribute('aria-expanded')==='true')};
  HazzardScreenResume.keep({tableVisit:visit});
  HazzardScreenResume.set(tableResumeKey(url),visit);
}
function showTable(table){
   window.HazzardDebug?.study?.media('table',table,tableHeadings.get(table)?.caption);
   const url=new URL(location.href),position=[...reader.copy.querySelectorAll('table')].indexOf(table);
   if(position>=0)tableRoute(url,'table',String(position),{tableVisit:null});
   tablePlace=captureViewerPlace(table);
  if(!tableDialog){
     tableDialog=document.createElement('dialog');tableDialog.id='tableViewer';
     tableDialog.innerHTML='<header><strong dir="auto" id="tableViewerTitle">Table</strong><div class="table-toolbar action-bar" dir="ltr"><div class="table-views choice-chips" role="group" aria-label="Table layout"><button type="button" data-layout="cards">Cards</button><button type="button" data-layout="grid">Grid</button></div><span class="table-zoom-controls action-bar"><button type="button" class="table-fit">Fit</button><button type="button" data-zoom="out" aria-label="Zoom out">−</button><button type="button" data-zoom="in" aria-label="Zoom in">+</button></span><button type="button" class="table-close">Close</button></div><small id="tableScrollCue" class="table-scroll-cue" hidden>Scroll sideways for more columns</small></header><div class="table-scroll" tabindex="0" aria-describedby="tableScrollCue"></div>';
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
   const enlarged=table.cloneNode(true);
   phoneTableRows(enlarged,true);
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
   head.querySelector('strong').textContent=viewerTableTitle(table);
   tableDialog.setAttribute('aria-label',viewerTableTitle(table,true));
   if(record)head.querySelector('.table-close').before(tableBookmarkButton(record,tableDialog.lang==='he'));
  stage.replaceChildren(enlarged);if(!tableDialog.open)HazzardControls.viewer(tableDialog);
   const activeTableURL=new URL(location.href);
   const visit=history.state?.tableVisit?.url===activeTableURL.href?history.state.tableVisit:
     activeTableURL.searchParams.has('table')||activeTableURL.searchParams.has('savedTable')?HazzardScreenResume.get(tableResumeKey(activeTableURL)):null;
   setTableLayout(visit?.layout||(phoneTables.matches&&!table.querySelector('th[scope=rowgroup]')?'cards':'grid'),visit?.scale);
  if(visit)[...enlarged.querySelectorAll('.exam-count-toggle')].forEach((b,i)=>{if(Boolean(visit.expanded?.[i])!==(b.getAttribute('aria-expanded')==='true'))b.click();});
   stage.scrollTo(visit?.left||0,visit?.top||0);
  if(!tableDialog.contains(document.activeElement)||document.activeElement?.disabled)tableDialog.querySelector('.table-close').focus({preventScroll:true});
   tableDialogURL=location.href;
}
 function setTableLayout(layout,scale=1){
   tableDialog.dataset.layout=layout;
   tableDialog.querySelector('.table-zoom-controls').hidden=layout==='cards';
  for(const button of tableDialog.querySelectorAll('.table-views button'))button.setAttribute('aria-pressed',String(button.dataset.layout===layout));
   const stage=tableDialog.lastElementChild,table=stage.firstElementChild;
   table.classList.toggle('phone-records',layout==='cards');
   table.style.zoom='';
   table.style.minInlineSize='';
   const width=Math.ceil(table.getBoundingClientRect().width);
   const padding=getComputedStyle(stage);
   const available=stage.clientWidth-parseFloat(padding.paddingLeft)-parseFloat(padding.paddingRight);
   tableFit=layout==='cards'?1:Math.min(1,available/Math.max(1,width));
   if(layout==='grid')table.style.minInlineSize=width+'px';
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
function installTableViewer(){
  const tables=reader.copy.querySelectorAll('table');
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
     phoneTableRows(table,reader.cid==='16s'&&table.tHead?.rows[0]?.cells[1]?.textContent.trim()==='Representative NH problems');
    const note=wrap.previousElementSibling;
    let figure=note?.previousElementSibling;
    if(figure?.classList.contains('exam-count'))figure=figure.previousElementSibling;
    const scan=figure?.querySelector('img[alt="Table 55-4"],img[alt="Table 55-5"]');
    if(reader.cid==='55'&&scan){
      const label=scan.alt;
      wrap.classList.add('rehab-table');wrap.setAttribute('aria-label',label);
      if(label==='Table 55-5'){
        const fields=['Device','Support','Benefits','Drawbacks','When useful'];
        for(const row of table.tBodies[0].rows)for(const cell of row.cells)cell.dataset.field=fields[cell.cellIndex];
      }
      // The printed companion receives the same frame and viewer as every plate.
    }
    for(const th of table.querySelectorAll('th'))if(!th.textContent.trim()&&!th.children.length)th.setAttribute('role','presentation');
  });
  const route={chapter:reader.cid,...(reader.copy.dataset.lawSource?{lawCard:reader.copy.dataset.lawSource}:{})};
  mountTables(reader.copy,reader.cid,route,null,'table',false);
  mountTables(reader.copy,reader.cid,route,null,'scan',false);
}
readerScroll.addEventListener('click',event=>{
  if(event.defaultPrevented)return;
  if(matchMedia('(hover:hover) and (pointer:fine)').matches)return;
  const table=event.target.closest('table');
  if(!table||!reader.copy.contains(table)||!markBar.hidden||!getSelection().isCollapsed||event.target.closest('a,button,summary,input,img,svg,abbr.study-abbr,[data-marked]'))return;
   if(getComputedStyle(table).display==='block')return;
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
  tableWidths.disconnect();nearbyTables.disconnect();
  for(const wrap of reader.copy.querySelectorAll('.table-wrap')){
    if(wrap.classList.contains('reading-table-frame')){
      const table=wrap.querySelector('table');
      if(table)tableWidths.observe(table);
    }else nearbyTables.observe(wrap);
  }
}
  return {zoom,openZoom,closeZoom,tableDisplayTitle,paintTableBookmarks,tableById,reopenSavedTable,showTable,installTableViewer,measureTables,
    get dialog(){return tableDialog;},get dialogURL(){return tableDialogURL;}};
};
