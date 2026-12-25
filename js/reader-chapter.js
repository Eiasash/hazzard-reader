window.HazzardCreateChapter=reader=>{
const {$, readerScroll, chapterHeader, markBar, findBar, panel, currentPrimaryScroller, readingChapterId, expectUserScroll, setHeaderHidden, readingTools, bookContextScore, bookTextIndex, flash, installTableViewer, landOnMatch, macroYield, readHighlights, resolveRangeInIndex, restoreChapterHighlights, resyncHighlights, textIndex, updateStorageNotice, wrapIndexRange}=reader;
// Fast-scroll handle on the physical right edge: hidden when still, shown while scrolling, draggable with Top/Bottom jumps.
{
  const fastScroll=$('#fastScroll'),fastScrollTrack=$('#fastScrollTrack'),fastScrollThumb=$('#fastScrollThumb');
  let fastScrollHideTimer=0,fastScrollDragging=false;
  function fastScrollTarget(){
    if(document.querySelector('dialog[open]:not(#panel),#imageZoom[open],#tableViewer[open]'))return null;
    if(panel.open)return null;
    const chapter=readingChapterId(reader.cid);
    return chapter&&document.body.classList.contains('reader-section-mode')&&currentPrimaryScroller()===readerScroll?readerScroll:null;
  }
  function fastScrollMetrics(el){
    if(!el)return null;
    const extent=el===readerScroll?reader.readerScrollExtent:null;
    const scrollH=extent?.height??el.scrollHeight;
    const viewH=extent?.viewport??el.clientHeight;
    const maxY=Math.max(0,scrollH-viewH);
    if(maxY<120||scrollH<=viewH*1.35)return null;
    const y=Math.max(0,Math.min(maxY,el.scrollTop));
    return {el,maxY,y,ratio:y/maxY,viewH,scrollH};
  }
  function syncFastScroll(){
    const target=fastScrollTarget(),m=fastScrollMetrics(target);
    fastScroll.classList.toggle('scroll-inactive',!m);
    if(!m){fastScroll.classList.remove('is-visible');return;}
    const trackH=fastScrollTrack.clientHeight;
    if(trackH>0){
      const thumbH=Math.max(44,Math.min(trackH*0.5,Math.round(trackH*(m.viewH/m.scrollH))));
      const top=Math.round(m.ratio*Math.max(0,trackH-thumbH));
      fastScrollThumb.style.height=thumbH+'px';
      fastScrollThumb.style.transform='translateY('+top+'px)';
    }
    $('#fastScrollTop').disabled=m.y<=2;
    $('#fastScrollBottom').disabled=m.y>=m.maxY-2;
  }
  function showFastScroll(event){
    if(event?.type==='scroll'&&!fastScrollDragging){
      if(event.target!==readerScroll)return;
      clearTimeout(fastScrollHideTimer);
      if(fastScroll.classList.contains('is-visible'))fastScroll.classList.remove('is-visible');
      // The handle is hidden during movement; measure its thumb only when it returns.
      fastScrollHideTimer=setTimeout(()=>showFastScroll(),160);
      return;
    }
    clearTimeout(fastScrollHideTimer);
    if(!fastScrollDragging&&reader.scrollingByTouch){
      fastScrollHideTimer=setTimeout(()=>showFastScroll(),160);
      return;
    }
    syncFastScroll();
    if(fastScroll.classList.contains('scroll-inactive'))return;
    fastScroll.classList.add('is-visible');
    if(!fastScrollDragging){
      fastScrollHideTimer=setTimeout(()=>{if(!fastScrollDragging)fastScroll.classList.remove('is-visible');},1200);
    }
  }
  function scrubFastScroll(clientY){
    const m=fastScrollMetrics(fastScrollTarget());
    if(!m)return;
    const rect=fastScrollTrack.getBoundingClientRect();
    const thumbH=fastScrollThumb.offsetHeight||44;
    const span=Math.max(1,rect.height-thumbH);
    const ratio=Math.max(0,Math.min(1,(clientY-rect.top-thumbH/2)/span));
    expectUserScroll();
    const nextY=Math.round(ratio*m.maxY);
    m.el.scrollTop=nextY;
    showFastScroll();
  }
  document.addEventListener('scroll',showFastScroll,{capture:true,passive:true});
  document.addEventListener('reader-route-ready',()=>{clearTimeout(fastScrollHideTimer);fastScroll.classList.remove('is-visible');requestAnimationFrame(syncFastScroll);});
  fastScrollTrack.addEventListener('pointerdown',e=>{
    if(e.button!==0&&e.pointerType!=='touch')return;
    fastScrollDragging=true;clearTimeout(fastScrollHideTimer);
    fastScrollTrack.setPointerCapture?.(e.pointerId);
    e.preventDefault();scrubFastScroll(e.clientY);
  });
  fastScrollTrack.addEventListener('pointermove',e=>{
    if(!fastScrollDragging)return;
    e.preventDefault();scrubFastScroll(e.clientY);
  });
  const endFastScrollDrag=()=>{
    if(!fastScrollDragging)return;
    fastScrollDragging=false;
    fastScrollHideTimer=setTimeout(()=>fastScroll.classList.remove('is-visible'),1200);
  };
  fastScrollTrack.addEventListener('pointerup',endFastScrollDrag);
  fastScrollTrack.addEventListener('pointercancel',endFastScrollDrag);
  fastScrollTrack.addEventListener('touchstart',e=>{
    if(e.touches.length!==1)return;
    fastScrollDragging=true;clearTimeout(fastScrollHideTimer);
    if(e.cancelable)e.preventDefault();
    scrubFastScroll(e.touches[0].clientY);
  },{passive:false});
  fastScrollTrack.addEventListener('touchmove',e=>{
    if(!fastScrollDragging||!e.touches.length)return;
    if(e.cancelable)e.preventDefault();
    scrubFastScroll(e.touches[0].clientY);
  },{passive:false});
  fastScrollTrack.addEventListener('touchend',endFastScrollDrag,{passive:true});
  fastScrollTrack.addEventListener('touchcancel',endFastScrollDrag,{passive:true});
  $('#fastScrollTop').onclick=()=>{
    const m=fastScrollMetrics(fastScrollTarget());if(!m)return;
    expectUserScroll();m.el.scrollTop=0;
    setHeaderHidden(false);showFastScroll();
  };
  $('#fastScrollBottom').onclick=()=>{
    const m=fastScrollMetrics(fastScrollTarget());if(!m)return;
    expectUserScroll();m.el.scrollTop=m.maxY;
    showFastScroll();
  };
}
// Horizontal swipe left/right on a chapter page to switch between Read, Study and Questions.
{
  let tabSwipe=null;
  document.addEventListener('touchstart',e=>{
    tabSwipe=null;
    if(e.touches.length!==1||reader.currentView!=='reader'||!reader.readingPage||panel.open||$('#statsViewport')||document.querySelector('dialog[open],#mcqViewport[data-timed-exam]:not([hidden])')||!findBar.hidden||!markBar.hidden)return;
    if(readingTools?.readerInputState.stroke?.selecting||document.body.classList.contains('marking')||window.browserSelectsReaderText?.())return;
    const sel=window.getSelection();
    if(sel&&!sel.isCollapsed&&sel.toString().trim())return;
    const t=e.touches[0],vw=window.visualViewport?.width||window.innerWidth;
    if(t.clientX<28||t.clientX>vw-28)return;
    const target=e.target;
    if(!target?.closest?.('#readerViewport')||target.closest('.table-wrap,table,.mcq-lab-scroll,#imageZoom,input,select,textarea,dialog,#chapterHeader,#bottomSlot,#markBar,#highlightEditor,#fastScroll'))return;
    for(let n=target;n&&n!==readerScroll&&n!==document.body;n=n.parentElement){
      if(n.scrollWidth>n.clientWidth+4&&getComputedStyle(n).overflowX!=='visible')return;
    }
    tabSwipe={x:t.clientX,y:t.clientY,at:performance.now(),aborted:false};
  },{passive:true});
  document.addEventListener('touchmove',e=>{
    if(!tabSwipe)return;
    if(e.touches.length!==1||readingTools?.readerInputState.stroke?.selecting){tabSwipe=null;return;}
    const t=e.touches[0],dx=t.clientX-tabSwipe.x,dy=t.clientY-tabSwipe.y;
    if(Math.abs(dy)>24&&Math.abs(dy)>Math.abs(dx))tabSwipe.aborted=true;
  },{passive:true});
  document.addEventListener('touchend',e=>{
    const s=tabSwipe;tabSwipe=null;
    if(!s||s.aborted||readingTools?.readerInputState.stroke?.selecting)return;
    const sel=window.getSelection();
    if(sel&&!sel.isCollapsed&&sel.toString().trim())return;
    const t=e.changedTouches?.[0];if(!t)return;
    const dx=t.clientX-s.x,dy=t.clientY-s.y,dt=performance.now()-s.at;
    if(dt>650||Math.abs(dx)<60||Math.abs(dx)<=Math.abs(dy)*1.7||Math.abs(dy)>=52)return;
    const tabs=[...chapterHeader.querySelectorAll('.chapter-switch a')];
    const idx=tabs.findIndex(b=>b.hasAttribute('aria-current'));
    if(idx<0)return;
    const next=tabs[dx<0?idx+1:idx-1];
    if(next)next.click();
  },{passive:true});
  document.addEventListener('touchcancel',()=>{tabSwipe=null;},{passive:true});
}
readerScroll.addEventListener('click',event=>{
  const {copy}=reader;
  if(event.defaultPrevented||!event.isTrusted)return;
  const summary=event.target.closest?.('summary'),fold=summary?.parentElement;
  if(!fold?.matches('details')||!copy.contains(fold))return;
  if(event.target.closest('a,button,input,select,textarea,label'))return;
  const check=readingTools.isStudyCheck(fold);
  if(!check&&(copy.dataset.summaryMode!=='quick'||!readingTools.isRevisionFold(fold)))return;
  const key=readingTools.disclosureKeyMap(copy).get(fold);
  if(!key)return;
  if(check){
    const screen=readingTools.studyCheckScreen(copy),day=HazzardReview.day(),state=HazzardScreenResume.get(screen);
    HazzardScreenResume.set(screen,{day,choices:{...(state?.day===day?state.choices:{}),[key]:!fold.open}});
  }else{
    const screen='revision:'+copy.dataset.chapterId;
    HazzardScreenResume.set(screen,{...HazzardScreenResume.get(screen),[key]:!fold.open});
  }
});
function foldFrontEditorialNotes(root=reader.copy,id=reader.cid){
  if(!/^\d+$/.test(id)||root.querySelector('.read-editorial-notes'))return;
  const firstPage=root.querySelector('a.pg[data-page]');
  const front=firstPage?[...root.querySelectorAll(':scope > .note')].filter(note=>
    (note.compareDocumentPosition(firstPage)&Node.DOCUMENT_POSITION_FOLLOWING)&&HazzardChapterContent.editorial.test(note.textContent.trim())):[];
  if(front.length){
    const group=document.createElement('details'),summary=document.createElement('summary');
    group.className='read-editorial-notes';group.id='chapter-notes';
    summary.dataset.readerMetadata='chapter-notes';summary.textContent='Notes on this chapter';
    front[0].before(group);group.append(summary,...front);
  }
}
async function decorateArticle(stale){
// Units are registered by now; show the topic order before the Cram, evidence and practice decorations.
if(/^\d+s$/.test(reader.cid))HazzardStudyPage.applyTopicOrder(reader.copy,reader.cid);
HazzardChapterContent.formatReadEndMatter(reader.copy,reader.cid);
if(/^(?:\d+s?|laws|articles)$/.test(reader.cid))HazzardChapterContent.foldPractice(reader.copy,part=>{
  const unit=reader.unitMap.get(part.dataset.unit);
  if(unit&&!unit.parts.includes(part))unit.parts.push(part);
});
await restoreChapterHighlights(stale);
if(stale())return;
foldFrontEditorialNotes(reader.copy,reader.cid);
// Insert evidence metadata only after highlight units and drill identities exist.
if(/^\d+s?$/.test(reader.cid)&&reader.unitMap.size>250)await macroYield();
if(/^(?:\d+s|laws)$/.test(reader.cid)){
  await HazzardMemoryAids.decorate(reader.copy,reader.cid);
  // Memory aids arrive after the first restore. A highlight made inside them is placed there on a second pass.
  const cram=reader.copy.querySelector('#chapter-cram');
  let savedRanges=[];
  if(cram)try{savedRanges=Object.values(readHighlights().ranges||{}).filter(r=>r?.bookText&&r.text);}catch{}
  if(savedRanges.length){
    const aidText=textIndex(cram).s;
    if(savedRanges.some(r=>{
      const before=String(r.prefix||''),after=String(r.suffix||'');
      for(let at=aidText.indexOf(r.text);at!==-1;at=aidText.indexOf(r.text,at+1)){
        const lead=aidText.slice(Math.max(0,at-16),at),tail=aidText.slice(at+r.text.length,at+r.text.length+16);
        if(before.endsWith(lead)&&after.startsWith(tail))return true;
      }
      return false;
    }))resyncHighlights();
  }
}
if(/^(?:\d+s?|laws|articles)$/.test(reader.cid))try{await HazzardEvidence.decorate(reader.copy,reader.cid);}catch(error){flash(error.message);}
if(/^\d+s?$/.test(reader.cid)&&reader.unitMap.size>250)await macroYield();
// Evidence has finished resolving the original printed-page boundaries.
for(const marker of reader.copy.querySelectorAll('a.pg,.exam-page-badge')){
  if(!HazzardChapterContent.isProseNode(marker))continue;
  const block=marker.closest('p,li,td,th,figcaption,h1,h2,h3,h4,h5,h6');
  if(!block)continue;
   if(marker.matches('.exam-page-badge')){
     // Old ranges count the printed exam flag at its original character offset.
     marker.hidden=true;
     continue;
   }
   block.insertBefore(marker,block.querySelector(':scope > .exam-links'));
}
HazzardChapterContent.placeOpeningPage(reader.copy,reader.cid);
const registerLayoutPart=part=>{
  const unit=reader.unitMap.get(part.dataset.unit);
  if(unit&&!unit.parts.includes(part))unit.parts.push(part);
};
const figureId=node=>node?.textContent.trim().match(/^(?:Hazzard 8e,?\s*)?(fig(?:ure)?\.?|table)\s+(\d+)[–-](\d+[a-z]?)(?![\w-])/i)?.slice(1).map((part,i)=>i===0?(/^fig/i.test(part)?'figure':'table'):part.toLowerCase()).join('-');
// Keep the original short label for saved units, and show the authored
// legend once in both the reading column and the full-size viewer.
function flowingLegend(caption,next,text){
  const id=figureId(caption);
  if(!id||figureId(text)!==id||!text.matches('.note > p,p:has(> em:first-child),p:has(> span:first-child + em)'))return caption;
  const original=document.createElement('span');
  if(id.startsWith('table-'))original.className='sr-only';
  else original.hidden=true;
  original.append(...caption.childNodes);
  const lead=text.querySelector(':scope>em,:scope>strong');
  const split=id.startsWith('table-')&&lead&&figureId(lead)===id&&lead.textContent.trim()!==text.textContent.trim();
  const legend=split?lead:text;
  caption.append(original,legend);
  if(next!==text&&!next.textContent.trim()&&!next.querySelector('img,[id]'))next.remove();
  return legend;
}
function presentFigure(figure,caption,legend,label){
  HazzardReading.figureCredits(legend,label,registerLayoutPart);
  if(!/^figure\s+\d+/i.test(legend.textContent.trim())){
    // Some Summary illustrations have just the title in the text.
    caption.prepend(HazzardChapterContent.layoutElement('span','',label+': '));
  }else{
    const walker=HazzardChapterContent.proseWalker(legend),first=walker.nextNode();
    if(first){
      // A registered sentence boundary can separate the number from its stop.
      if(first.data.toLowerCase()===label.toLowerCase()){
        first.data=label;
        const after=walker.nextNode();
        if(after)after.data=after.data.replace(/^\.(?=\s)/,':');
      }else first.data=first.data.replace(/^figure\s+(\d+[-–.]\d+[a-z]?)\.?(?=\s+(?!\(continued\):))/i,'Figure $1:');
    }
  }
  let next=figure.nextElementSibling;
  while(next?.matches('[data-reader-metadata],:is(p,span):has(>a.pg:only-child)'))next=next.nextElementSibling;
  const words=next?.matches('p:has(strong)')&&/^In words \((Figure \d+[-–.]\d+[a-z]?)\)$/i.exec(next.textContent.trim());
  // A continuation crop can have a panel letter only in its explanation.
  const continued=/\bcontinued\b/i.test(figure.querySelector('img').alt);
  if(words&&next.nextElementSibling?.matches('ol')&&
     (words[1].toLowerCase()===label.toLowerCase()||continued&&words[1].slice(0,-1).toLowerCase()===label.toLowerCase()&&/[a-z]$/i.test(words[1]))){
    const note=document.createElement('div');note.className='content-note figure-words';
    note.append(next,next.nextElementSibling);figure.append(note);
  }
}
function hidePrintedCaption(node,id,sourceLinks,insideFigure=false){
  if(!node||figureId(node)!==id)return false;
  const value=node.textContent.trim();
  // Notes and sources can explain the original image or add a nonprinted qualification.
  if(/\[sic|current practice|reader note|footnote\b|not present in the crop|as printed\s*\([^)]*\)\.\s+\S/i.test(value))return false;
  if(node.querySelector('button,input,select,textarea'))return false;
  const links=[...node.querySelectorAll('a[href]')];
  if(links.some(link=>!/^https?:$/.test(link.protocol)||link.origin===location.origin))return false;
  const styled=node.matches('em,strong,figcaption,h2,h3,h4,h5,h6');
  if(!insideFigure&&!styled&&!/^(?:fig(?:ure)?\.?|table)\s+\d+[-–]\d+[a-z]?(?:\s*[,.:—■]|\s*\(continued\)|\s+as printed\b|\s*$)/i.test(value))return false;
  for(const link of links){
    if(!sourceLinks.has(link.href))sourceLinks.set(link.href,link.textContent.trim()||link.hostname);
    link.tabIndex=-1;
  }
  node.classList.add('caption-in-image');return true;
}
function trimMediaNeighbor(element,id,sourceLinks){
  if(!element)return false;
  if(element.matches('[data-reader-metadata],:is(p,span):has(>a.pg:only-child)'))return true;
  if(element.matches('figure,table,.table-wrap'))return false;
  const body=element.matches('p,h2,h3,h4,h5,h6')?element:element.querySelector(':scope>p:first-child');
  if(!body||figureId(body)!==id)return false;
  const lead=body.querySelector(':scope>em,:scope>strong');
  if(lead&&figureId(lead)===id){
    const rest=body.cloneNode(true);rest.querySelector(':scope>em,:scope>strong')?.remove();
    // A bold “Table 55-5” can be the subject of a full teaching sentence.
    if(rest.textContent.trim()&&/^(?:fig(?:ure)?\.?|table)\s+\d+[-–]\d+[a-z]?$/i.test(lead.textContent.trim()))return false;
    if(!hidePrintedCaption(lead,id,sourceLinks))return false;
    if(rest.textContent.trim()||rest.querySelector('button,a[href],input,select'))return false;
    body.classList.add('caption-in-image');
  }else if(!hidePrintedCaption(body,id,sourceLinks))return false;
  if(element!==body&&element.children.length===1)element.classList.add('caption-in-image');
  return element===body||element.children.length===1;
}
for(const figure of reader.copy.querySelectorAll('figure:has(img)')){
  if(!HazzardChapterContent.isProseNode(figure))continue;
  const caption=figure.querySelector('figcaption'),img=figure.querySelector('img');
  if(!img)continue;
  const printed=!!HazzardChapterContent.pictureInfo(img)?.[2];
  let next=figure.nextElementSibling;
  while(next?.matches('[data-reader-metadata],:is(p,span):has(>a.pg:only-child)'))next=next.nextElementSibling;
  const text=next?.matches('p')?next:next?.querySelector(':scope > p:first-child');
  const file=img.dataset.src||img.getAttribute('src')||'';
  const number=img.alt.match(/^Figure\s+(\d+[-–.]\d+[a-z]?)\b/i)?.[1]||
    file.match(/_figure-?(\d+-\d+[a-z]?)(?=[_.-])/i)?.[1];
  if(caption&&number){
    presentFigure(figure,caption,flowingLegend(caption,next,text),'Figure '+number);
    continue;
  }
  if(printed){
    const id=figureId({textContent:img.alt})||figureId(caption),sourceLinks=new Map();
    if(!id)continue;
    if(caption){
      const inner=caption.querySelector(':scope>p,:scope>blockquote>p');
      if(inner){
        if(trimMediaNeighbor(inner,id,sourceLinks)&&!caption.querySelector('button,input'))caption.classList.add('caption-in-image');
      }else hidePrintedCaption(caption,id,sourceLinks,true);
    }
    // A first-page/continued pair can have separate adjacent headings. Respect
    // each image boundary and preserve narrative that merely mentions the table.
    for(const side of ['nextElementSibling','previousElementSibling']){
      let skippedComment=false;
      for(let line=figure[side];line;line=line[side]){
        if(trimMediaNeighbor(line,id,sourceLinks))continue;
        // A short note about this plate may precede its separately printed title.
        if(side==='nextElementSibling'&&!skippedComment&&!line.matches('figure,table,h1,h2,h3,h4')&&
           (line.matches('.reader-guidance')||/^\s*\[sic\b/i.test(line.textContent)||figureId(line)===id)){
          skippedComment=true;continue;
        }
        break;
      }
    }
    // Use the authored full title as the flowing caption of a printed plate.
    const title=[caption,text].find(node=>node?.matches('.caption-in-image')&&
      figureId(node)===id&&/^(?:figure|table)\s+\d+[-\u2013]\d+[a-z]?\s*[:\u2014\u2013-]\s*\S/i.test(node.textContent.trim()));
    if(title){
      title.classList.replace('caption-in-image','book-media-caption');
      for(const child of title.querySelectorAll('.caption-in-image'))child.classList.remove('caption-in-image');
    }
    if(sourceLinks.size){
      const sources=document.createElement('details'),summary=document.createElement('summary');
      sources.className='clinical-sources';sources.dataset.readerMetadata='figure-sources';
      summary.textContent='Sources';sources.append(summary);
      for(const [href,label] of sourceLinks){
        const link=document.createElement('a');link.href=href;link.textContent=label;
        sources.append(link);
      }
      figure.append(sources);
    }
    continue;
  }
  if(caption)flowingLegend(caption,next,text);
}
// A page break between a figure and a heading belongs to the following section.
for(const line of reader.copy.querySelectorAll('p:has(>a.pg:only-child)')){
  const marker=line.firstElementChild,next=line.nextElementSibling;
  if(line.textContent.trim()||line.id||!next?.matches('h2,h3,h4,h5,h6')||!line.previousElementSibling?.matches('figure'))continue;
  next.append(marker);line.remove();
}
HazzardStudyPage.indexBookObjects(reader.copy,reader.cid);
for(const fig of reader.copy.querySelectorAll('figure[id^="book-table-"]')){
  let foot=fig.nextElementSibling;
  while(foot?.matches('[hidden],.exam-count,.caption-in-image'))foot=foot.nextElementSibling;
  if(foot?.matches('p')&&/^(?:[*†‡]+|Note:|Footnote:|Source:)/i.test(foot.textContent.trim())){
    foot.classList.add('book-table-footnote');fig.append(foot);
  }
}

HazzardStudyPage.mount(reader.copy,reader.cid);
if(/^\d+s$/.test(reader.cid))HazzardStudyPage.linkifyCitations(reader.copy,reader.cid);
if(/^(?:\d+s|laws|articles)$/.test(reader.cid)){
  const targetCopy=reader.copy,targetCid=reader.cid;
  const needsSyncAbbr=/^#(?:abbr-def-|search-)/.test(location.hash)||Boolean(history.state?.hazzardReadingAnchor||history.state?.hazzardSnapshot?.readingAnchor||history.state?.hazzardTabReturn);
  if(needsSyncAbbr){
    targetCopy._abbrReady=HazzardStudyPage.decorateAbbreviations(targetCopy,targetCid);
    window.HazzardAbbrReady=targetCopy._abbrReady;
    await targetCopy._abbrReady;
  }
}
// A link occupying the whole paragraph or cell is a standalone action; external links open outside standalone windows.
for(const link of reader.copy.querySelectorAll('a[href]:not(.study-abbr)')){
  if(!HazzardChapterContent.isProseNode(link))continue;
  try{const u=new URL(link.getAttribute('href'),location.href);if(/^https?:$/i.test(u.protocol)&&u.origin!==location.origin){link.target='_blank';link.rel='noopener noreferrer';}}catch{}
  const block=link.closest('p,li,td,th,dd,blockquote,figcaption');
  if(block&&link.textContent.trim()&&block.textContent.trim()===link.textContent.trim()){
    link.dataset.standaloneLink='';
    // A book page, table or figure reference on its own line under a paragraph is a citation, sized like the in-text ones.
    if(/^\d+s$/.test(reader.cid)&&block.tagName==='P'&&!block.closest('.memory-aid-source,.clinical-sources,.study-question-row,nav,.rows,[data-reader-metadata]')&&/[?&]chapter=\d+[^#]*#(?:p\d+|book-(?:figure|table)-)/.test(link.getAttribute('href')||''))link.classList.add('cite-line');
  }
}
// A whole-line link that the renderer split around a Hebrew locator keeps the size of its neighbours.
for(const block of reader.copy.querySelectorAll(':is(li,p,td,th,dd):has(a[href])')){
  if(!HazzardChapterContent.isProseNode(block))continue;
  const parts=[...block.querySelectorAll('a[href]:not(.study-abbr)')];
  if(parts.length<2||block.querySelector('p,li')||parts.some(a=>a.hasAttribute('data-standalone-link')))continue;
  const href=parts[0].getAttribute('href');
  if(parts.every(a=>a.getAttribute('href')===href)&&parts.map(a=>a.textContent).join('').replace(/\s+/g,'')===block.textContent.replace(/\s+/g,''))for(const a of parts){a.dataset.standaloneLink='';a.dataset.splitLink='';}
}
 HazzardChapterContent.wrapInlineCitations(reader.copy,{studySources:/^(?:\d+s|laws|articles)$/.test(reader.cid)});
 if(/^laws?$/.test(reader.cid))HazzardReading.prepareLawSources(reader.copy,registerLayoutPart);
 HazzardReading.arrange(reader.copy,reader.cid,registerLayoutPart);
 if(/^\d+$/.test(reader.cid))HazzardReading.prepareBook(reader.copy,reader.cid);
 HazzardChapterContent.sizePageMarks(reader.copy,{book:/^\d+$/.test(reader.cid)});
// Some saved text only has its final whitespace once page markers and source notes move: the same restore match
// runs again on the arranged page.
if(reader.unplacedRanges.length||reader.highlightHistory.length){
  const ix=bookTextIndex(),pieces=new Map(),saved=readHighlights();
  function recover(item,kind){
    const record=saved[kind]?.[item.id];
    if(!record?.text.trim()||record.text!==item.text)return false;
    const match=resolveRangeInIndex(record,ix,reader.cid);
    if(!match)return false;
    const spans=wrapIndexRange(ix,match.start,match.end,item.id,record.colour,pieces);
    if(!spans.length)return false;
    reader.rangeMarks.set(item.id,{...record,spans});
    for(const span of spans)span.dataset.recordKind=kind;
    const head=spans[0];head.dataset.markKey=item.id;head.tabIndex=0;head.setAttribute('role','button');
    if(record.number){head.dataset.point=record.number;head.dataset.pointInk=record.colour;}
    return true;
  }
  // These are the mounted chapter's lists, exposed by read-only getters.
  // A recovered record belongs in its passage, never in the old-text fold as well.
  for(const [items,kind] of [[reader.unplacedRanges,'ranges'],[reader.highlightHistory,'marks']]){
    let kept=0;
    for(const item of items)if(!recover(item,kind))items[kept++]=item;
    items.length=kept;
  }
  updateStorageNotice();
}
await installTableViewer();
if(reader.copy.querySelector('[data-point]'))syncPointBadges(reader.copy);
}
function revealKeptPassage(card){
  if(card?.readChapter!==reader.cid||!card.back)return false;
  const index=bookTextIndex(),source=card.source||{},text=card.back.replace(/\s+/g,' ').trim();
  if(!text)return false;
  const quote={text,prefix:source.prefix||'',suffix:source.suffix||''};
  let start=source.start,end;
  const node=Number.isSafeInteger(start)&&start>=0&&index.nodes[start];
  if(node&&index.s.startsWith(text,start)&&node.parentElement.closest('[data-unit]')?.dataset.unit===source.unit&&
     bookContextScore(index.s,start,quote)===quote.prefix.length+quote.suffix.length){
    end=start+text.length;
  }else{
    // Older personal cards still have their full passage on the back.
    const match=resolveRangeInIndex(quote,index,reader.cid);
    if(!match)return false;
    ({start,end}=match);
  }
  const range=document.createRange();
  range.setStart(index.nodes[start],index.offs[start]);
  range.setEnd(index.nodes[end-1],index.offs[end-1]+1);
  landOnMatch(range,range.startContainer.parentElement);
  return true;
}
return {foldFrontEditorialNotes, decorateArticle, revealKeptPassage};
};
