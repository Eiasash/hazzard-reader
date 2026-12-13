window.HazzardCreateCompanion=reader=>{
const {$, panel, readerScroll, readingTopEdge, wideReader}=reader;
// The passage rides on the active scroll surface so neither rail nor gutter traps scrolling.
const companionSlot=document.createElement('div');
companionSlot.className='companion-slot';companionSlot.hidden=true;
const desktopCompanion=document.createElement('aside'),companionReopen=document.createElement('button');
desktopCompanion.id='chapterCompanion';desktopCompanion.setAttribute('aria-labelledby','companionTitle');desktopCompanion.hidden=true;
desktopCompanion.innerHTML='<div class="companion-head"><h2 id="companionTitle"></h2><button type="button" class="companion-collapse" data-companion-toggle aria-label="Hide side passage" title="Hide side passage">Hide</button></div><p dir="auto"></p><ul class="companion-points" hidden></ul><a class="companion-open" href="?home=1"></a>';
companionReopen.id='companionReopen';companionReopen.type='button';companionReopen.dataset.companionToggle='';companionReopen.hidden=true;companionReopen.textContent='Related passage';companionReopen.setAttribute('aria-label','Show side passage');
companionSlot.append(desktopCompanion,companionReopen);
let requestedStudyPassage='';
let companionCollapsed=false;try{companionCollapsed=sessionStorage.getItem('hazzard-companion-collapsed')==='1';}catch{}
// The matched passage can arrive after the first frame, or temporarily disappear
// between sections. Keep the column width stable until the reader changes the layout.
function reserveReadingColumn(){
  const id=reader.cid;
  const paired=/^(?:\d+s?|laws?)$/.test(id);
  const full=reader.currentMode==='study'?requestedStudyPassage===id:!companionCollapsed;
  readerScroll.dataset.passageSpace=paired?(full?'panel':'button'):'';
}
function toggleCompanionCollapsed(){
  if(reader.currentMode==='study'){
    requestedStudyPassage=requestedStudyPassage===reader.cid?'':reader.cid;
    reserveReadingColumn();relatedPassage();return;
  }
  companionCollapsed=!companionCollapsed;HazzardSections.setPanelPreference('companionHidden',companionCollapsed);
  try{if(companionCollapsed)sessionStorage.setItem('hazzard-companion-collapsed','1');else sessionStorage.removeItem('hazzard-companion-collapsed');}catch{}
  reserveReadingColumn();relatedPassage();
}
HazzardSections.addPanelHandle(desktopCompanion,'companion');
if(HazzardSections.panelPreference('companionHidden')!==null)companionCollapsed=!!HazzardSections.panelPreference('companionHidden');
desktopCompanion.querySelector('[data-companion-toggle]').onclick=toggleCompanionCollapsed;
companionReopen.onclick=toggleCompanionCollapsed;
const companionDocs=new Map(),companionPrepared=new Map();
let companionGeneration=0,companionRaf=0;
const COMPANION_CACHE_LIMIT=12;
const COMPANION_STRIP_SEL=HazzardChapterContent.nonProseSelector+', [data-reader-metadata]:not(.study-memory),.read-opening-page-label,a.pg,button,summary,.exam-links,.exam-count,.chapter-exam-membership,.clinical-sources,.memory-aid-source';
const STUDY_ITEM_SKIP_SEL='.chapter-nav,.section-practice,.exam-links,.exam-count,.chapter-exam-membership,.clinical-sources,.memory-aid-source,.printed-mark-legend,[data-study-flashcards],[data-reader-metadata]:not([data-reader-metadata="cram-panel"]):not(.study-memory)';
const STUDY_DOC_EXCLUDED_SEL='.study-current-practice,.note,.reader-guidance,.study-test,.study-numbers,[data-study-group="exams"],[data-study-group="israel"],[data-study-group="recall"],details[data-recall-key],details.study-self-check,[data-reader-metadata],.chapter-nav';
const STUDY_DOC_EXCLUDED_H2_RE=/^(?:israeli?\s+context|in\s+israel|test\s+yourself|key\s+numbers|recall|\u05ea\u05e8\u05d2\u05d5\u05dc|\u05e1\u05d9\u05db\u05d5\u05dd)\b/i;
const READ_DOC_EXCLUDED_SEL='.note,blockquote,.read-editorial-notes,.front-practice-note,.read-references,.read-inline-question,.read-exam-source,.read-exam-key-reveal,.read-exam-options,figure,figcaption,.book-caption,.table-wrap,table,[data-reader-metadata],[data-book-build-source]';
const READ_COPY_SKIP_SEL='.read-opening-page-source,.read-editorial-notes,.front-practice-note,.read-references,.read-inline-question,.chapter-nav,.exam-links,.exam-count,.chapter-exam-membership,.clinical-sources,.printed-mark-legend,.note,figure,figcaption,[data-reader-metadata]';
const ABBR_END_RE=/(?:^|[\s(\[/])(?:pp?|ch|figs?|vol|no|ed|vs|al|dr|mr|mrs|ms|st|eg|ie|e\.g|i\.e|approx|ca|inc|corp|u\.s|[A-Z])\.["”’)\]]*$/i;
const STUB_BODY_RE=/\b(?:paragraph\s+above|runs\s+on\s+here|carries?\s+only|carry\s+only|shown\s+as\s+an?\s+image|not\s+transcribed|reproduced\s+as\s+a\s+page\s+image|grid\s+did\s+not\s+extract|unarbitrated\s+join|line-break\s+joins|printed\s+location\s*:|transcribed\s+from\s+the\s+printed\s+page|small\s+print\s+in\s+the\s+image|editorial\s+image\s+description|question\s+wording\s+is\s+an\s+english\s+rendering)\b/i;
const STUB_PAREN_HINT_RE=/paragraph above|runs on here|carries? only|carry only|printed on|continued|items? \d/i;
const STUB_START_RE=/^(?:\[?sic\b|status\b|source\s+and\s+method\b|checked\s+against\s+the\s+book\b|fast\s+build\b|\d{4}\s+exam\b|current\s+(?:practice|guidance|clinical\s+distinction)\b|printed\s+wording\b|clinical\s+distinction\b)/i;
const CAPTION_ONLY_RE=/^(?:table|figure|fig\.|box)\s+\d+[-–.]\d+[a-z]?(?:\s+footnotes|\s*\(continued\)|\s+continued)?\s*(?:[—–■:.]|,\s*printed\b|\s*\((?:printed|pp?\.|transcribed))/i;
const ABBR_LEGEND_RE=/^(?:(?:[A-Za-z0-9α-ωβ₂₁/-]{1,12},\s+[^;]+;\s*){2,}[A-Za-z0-9α-ωβ₂₁/-]{1,12},\s+[^;]+\.?|(?:(?:[A-Z0-9α-ωβ₂₁γ/-]{1,10}s?|[a-z]{1,3}|[a-z][A-Z][A-Za-z0-9]{1,6}),\s+[^;.]{2,90};\s*)+(?:[A-Z0-9α-ωβ₂₁γ/-]{1,10}s?|[a-z]{1,3}|[a-z][A-Z][A-Za-z0-9]{1,6}),\s+[^;.]{2,90}\.?)$/;
const TABLE_FOOTNOTE_RE=/^(?:[a-f]\s+)?(?:Only medications FDA|Limited to the most prominent|Scaled as 1\s*\+\s*to 4\+|Prescribing information obtained from package inserts)|\bScaled as 1\s*\+\s*to 4\+|\bPrescribing information obtained from package inserts/i;
const COMP_STOP_WORDS=new Set([
  'the','and','for','with','that','this','from','are','was','were','have','has','had','not','but','can','may','will','been','being',
  'into','than','then','when','where','which','who','whom','whose','what','why','how','all','any','both','each','more','most','other',
  'some','such','only','same','also','very','over','under','between','after','before','during','without','within','about','above',
  'below','through','against','among','because','while','since','until','unless','though','although','however','therefore',
  'patient','patients','older','adult','adults','person','persons','people','individual','individuals','clinical','study','studies',
  'risk','disease','diseases','disorder','disorders','treatment','therapy','management','hazzard','chapter','page','pages'
]);
const compStem=w=>w.length<5?w:w.replace(/(?:ies|ied)$/,'y').replace(/(?:ing|ed|es|s|ly|tion|ment|ness)$/,'');
const isHazzardChapterNum=ch=>/^(?:[1-9]|[1-9]\d|10[0-8])$/.test(String(ch||''));

function isVisibleReaderNode(el,root=reader.copy){
  if(!el||!root||!root.contains(el)||el.hidden||el.closest('[hidden]'))return false;
  for(let cur=el;cur&&cur!==root;cur=cur.parentElement){
    if(cur.tagName==='DETAILS'&&!cur.open){
      const sum=el.closest('summary');
      if(!sum||sum.parentElement!==cur)return false;
    }
  }
  if(typeof el.checkVisibility==='function'&&!el.checkVisibility({checkVisibilityCSS:true,contentVisibilityAuto:true}))return false;
  const rect=el.getBoundingClientRect();
  return rect.height>0&&rect.width>0;
}
function cleanCompanionText(el,extraStrip=''){
  if(!el)return '';
  const clone=el.cloneNode(true);
  const sel=extraStrip?COMPANION_STRIP_SEL+','+extraStrip:COMPANION_STRIP_SEL;
  for(const junk of clone.querySelectorAll(sel))junk.remove();
  return clone.textContent.replace(/\s+/g,' ').trim();
}
function splitCompanionSentences(text){
  if(!text)return [];
  const re=/[.!?]["”’)\]]*\s+(?=(?:\u0000PG:\d+\u0000\s*)*[A-Z\u05d0-\u05ea0-9"“‘(\[])/gu;
  const out=[];let start=0,m;
  while((m=re.exec(text))){
    const end=m.index+m[0].match(/^[.!?]["”’)\]]*/)[0].length;
    const cand=text.slice(start,end);
    if(ABBR_END_RE.test(cand))continue;
    out.push(cand.trim());
    start=m.index+m[0].length;
  }
  const tail=text.slice(start).trim();
  if(tail)out.push(tail);
  return out;
}
function extractCompanionTokens(text,stripCites=false){
  let clean=(text||'').replace(/(\d),(\d)/g,'$1$2');
  if(stripCites)clean=clean.replace(/\b(?:ch(?:apter)?\.?\s*\d+|pp?\.?\s*\d+(?:\s*[–-]\s*\d+)?|\bp\d+\b)/gi,' ');
  const nums=new Set(),rangeParts=new Set();
  for(const m of clean.matchAll(/\b\d+(?:\.\d+)?\s*[–-]\s*\d+(?:\.\d+)?%?|\b\d+(?:\.\d+)?%?/g)){
    const norm=m[0].replace(/\s*[–-]\s*/g,'-');
    nums.add(norm);
    if(norm.includes('-')){
      for(const part of norm.replace(/%$/,'').split('-')){
        if(part)rangeParts.add(part);
        if(norm.endsWith('%'))rangeParts.add(part+'%');
      }
    }
  }
  const words=new Set(),strongWords=new Set(),stems=new Set();
  for(const m of clean.matchAll(/[A-Za-z\u05d0-\u05ea]{3,}/gu)){
    const raw=m[0],w=raw.toLowerCase();
    if(COMP_STOP_WORDS.has(w))continue;
    words.add(w);
    if(w.length>=7||/^[A-Z]{2,}$/.test(raw))strongWords.add(w);
    const st=compStem(w);
    if(st.length>=4)stems.add(st);
  }
  return {nums,rangeParts,words,strongWords,stems};
}
function buildObjectLabelRegexes(labels){
  return (labels||[]).map(l=>{
    const m=String(l).match(/\b(table|fig(?:ure)?\.?)\s*(\d+)\s*[-–.]\s*(\d+[a-z]?)\b/i);
    if(!m)return null;
    const prefix=/^t/i.test(m[1])?'table':'fig(?:ure)?\\.?';
    return new RegExp('\\b'+prefix+'\\s*'+m[2]+'[-–.]'+m[3]+'\\b','i');
  }).filter(Boolean);
}
function scoreCompanionCandidate(candText,candTokens,queryTokens,objRegexes){
  let score=0;
  for(const n of queryTokens.nums){
    if(candTokens.nums.has(n)||candTokens.rangeParts.has(n))score+=6;
  }
  for(const rp of queryTokens.rangeParts){
    if(!queryTokens.nums.has(rp)&&(candTokens.nums.has(rp)||candTokens.rangeParts.has(rp)))score+=2.5;
  }
  for(const w of queryTokens.words){
    if(candTokens.words.has(w))score+=((queryTokens.strongWords.has(w)||candTokens.strongWords.has(w))?4:2);
    else if(candTokens.stems.has(compStem(w)))score+=1.5;
  }
  for(const re of objRegexes)if(re.test(candText))score+=4;
  return score;
}
function bestCompanionExcerpt(text,query='',maxChars=420,objLabels=[],trailingCite=''){
  if(!text)return '';
  if(text.length<=maxChars)return text;
  const parts=splitCompanionSentences(text);
  if(parts.length<=1)return text.slice(0,maxChars).trim();
  const qTokens=extractCompanionTokens(query,true),objRegexes=buildObjectLabelRegexes(objLabels);
  let bestIdx=0,bestScore=0;
  for(let i=0;i<parts.length;i++){
    const s=scoreCompanionCandidate(parts[i],extractCompanionTokens(parts[i]),qTokens,objRegexes)+(i===0?6:0);
    if(s>bestScore){bestScore=s;bestIdx=i;}
  }
  const limit=trailingCite?Math.max(180,maxChars-trailingCite.length-1):maxChars;
  let out='';
  for(let i=bestIdx;i<parts.length;i++){
    const part=parts[i];
    if(out&&out.length+1+part.length>limit)break;
    out+=(out?' ':'')+part;
  }
  if(!out)out=parts[bestIdx].slice(0,limit).trim();
  for(let i=bestIdx-1;i>=0&&out.length<220;i--){
    if(parts[i].length+1+out.length>limit)break;
    out=parts[i]+' '+out;
  }
  if(trailingCite&&!out.includes(trailingCite))out=out+' '+trailingCite;
  return out.length>maxChars?out.slice(0,maxChars).trim():out;
}
function isRealReadProse(el,txt){
  if(!txt||txt.length<40||!/[a-z\u05d0-\u05ea]/.test(txt))return false;
  if(/^[a-z][A-Z][a-z]{2,}/.test(txt))return false;
  if(/^\(?continued\)?[.:]?$/i.test(txt)||/^\[?pp?\.\s*\d+[\d\s,–-]*\]?$/i.test(txt))return false;
  if(/^\([\s\S]*\)$/.test(txt)&&STUB_PAREN_HINT_RE.test(txt))return false;
  if(STUB_BODY_RE.test(txt)||STUB_START_RE.test(txt))return false;
  if(CAPTION_ONLY_RE.test(txt)||ABBR_LEGEND_RE.test(txt)||TABLE_FOOTNOTE_RE.test(txt))return false;
  if(el){
    const sup=el.querySelector(':scope > sup:first-child');
    if(sup&&!sup.previousSibling?.textContent?.trim()&&/^[a-z*†‡§]$/i.test(sup.textContent.trim()))return false;
    const styledOnly=[...el.childNodes].every(n=>(n.nodeType===3&&!n.data.trim())||(n.nodeType===1&&n.matches('em,strong,a.pg,[data-reader-metadata]')));
    if(styledOnly&&el.querySelector(':scope > em,:scope > strong')&&/^(?:table|figure|fig\.|box)\b/i.test(txt))return false;
  }
  return true;
}
function cleanPreSmoothText(el){
  const clone=el.cloneNode(true);
  for(const n of clone.querySelectorAll(HazzardChapterContent.nonProseSelector+',a[id^="p"],[data-reader-metadata],button,summary'))n.remove();
  return clone.textContent.replace(/\[p\.\s*\d+\]\s*/g,'').replace(/\s+/g,' ').trim();
}
function prepareReadCompanionDoc(target,html){
  const doc=document.createElement('article');
  doc.innerHTML=html;doc.dataset.chapterId=target;
  const continuationPrefix=new WeakMap();
  let unfinished='';
  for(const node of doc.querySelectorAll('h1,h2,h3,h4,p')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    if(node.tagName!=='P'){unfinished='';continue;}
    if(node.closest(READ_DOC_EXCLUDED_SEL))continue;
    const txt=cleanPreSmoothText(node);
    if(!isRealReadProse(node,txt))continue;
    if(unfinished&&/^[a-z\u05d0-\u05ea(]/u.test(txt))continuationPrefix.set(node,unfinished);
    unfinished=/[.!?]["”’)\]]*$/.test(txt)?'':(splitCompanionSentences(txt).at(-1)||txt);
  }
  HazzardChapterContent.formatReadEndMatter(doc,target);
  HazzardChapterContent.smoothPageMarkers(doc);
  HazzardStudyPage.indexBookObjects(doc,target);
  const objectPageMap=new Map();
  let objPg=0;
  for(const node of doc.querySelectorAll('a.pg[data-page],[id^="book-table-"],[id^="book-figure-"]')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    if(node.matches('a.pg[data-page]'))objPg=Number(node.dataset.page)||objPg;
    else if(objPg>0)objectPageMap.set(node.id,objPg);
  }
  const pageProse=new Map(),pageTables=new Map(),allProse=[];
  const pushItem=(map,pg,item)=>{
    if(!map.has(pg))map.set(pg,[]);
    map.get(pg).push(item);
  };
  const firstPg=/^\d+$/.test(target)?doc.querySelector('a.pg[data-page]'):null;
  let curPg=0,curAnchor='';
  for(const node of doc.querySelectorAll('a.pg[data-page],h2,h3,span[id^="law-"],p,li,table')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    if(node.matches('a.pg[data-page]')){
      if(!node.closest('.read-references,.read-inline-question'))curPg=Number(node.dataset.page)||curPg;
      continue;
    }
    if(node.matches('h2,h3,span[id^="law-"]')){
      if(node.id&&!node.closest(READ_DOC_EXCLUDED_SEL))curAnchor=node.id;
      continue;
    }
    if(node.tagName==='TABLE'){
      if(node.closest('.note,blockquote,.read-editorial-notes,.front-practice-note,.read-references,.read-inline-question,[data-reader-metadata]'))continue;
      for(const tr of node.querySelectorAll('tbody tr,tr')){
        if(tr.closest('thead')||!tr.querySelector('td'))continue;
        const rowText=[...tr.children].map(c=>cleanCompanionText(c)).filter(Boolean).join(' — ');
        if(rowText.length>=20)pushItem(pageTables,curPg,{page:curPg,text:rowText,tokens:extractCompanionTokens(rowText),anchor:curPg?'p'+curPg:curAnchor});
      }
      continue;
    }
    if(node.closest(READ_DOC_EXCLUDED_SEL)||node.querySelector('p,li'))continue;
    if(firstPg&&!node.contains(firstPg)&&(node.compareDocumentPosition(firstPg)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
    const clone=node.cloneNode(true);
    for(const junk of clone.querySelectorAll(HazzardChapterContent.nonProseSelector+',[data-reader-metadata]:not(a.pg),.read-opening-page-label,button,summary,.exam-links,.exam-count,.chapter-exam-membership,.clinical-sources'))junk.remove();
    for(const pg of clone.querySelectorAll('a.pg[data-page]'))pg.replaceWith(document.createTextNode('\u0000PG:'+pg.dataset.page+'\u0000'));
    let raw=clone.textContent.replace(/\s+/g,' ').trim();
    raw=raw.replace(/^(?:Table|Figure|Fig\.|Box)\s+\d+[-–.]\d+[a-z]?(?:,\s*printed\s+pp?\.\s*\d+(?:\s*[–-]\s*\d+)?)\.\s+/i,'').trim();
    const prefix=continuationPrefix.get(node);
    const plainHead=raw.replace(/\u0000PG:\d+\u0000\s*/g,'');
    if(prefix&&/^[a-z\u05d0-\u05ea(]/u.test(plainHead))raw=prefix+' '+raw;
    const segments=[];
    if(!raw.includes('\u0000PG:')){
      segments.push({page:curPg,text:raw});
    }else{
      let segPg=curPg,buf=[];
      const flush=()=>{if(buf.length){segments.push({page:segPg,text:buf.join(' ')});buf=[];}};
      for(const sent of splitCompanionSentences(raw)){
        const m=sent.match(/\u0000PG:(\d+)\u0000/);
        if(!m){buf.push(sent);continue;}
        const newPg=Number(m[1])||segPg;
        const idx=m.index;
        const before=sent.slice(0,idx).trim();
        const after=sent.slice(idx+m[0].length).replace(/\u0000PG:\d+\u0000/g,'').trim();
        if(!after){
          const cleanSent=sent.replace(/\u0000PG:\d+\u0000/g,'').trim();
          if(cleanSent)buf.push(cleanSent);
          flush();segPg=newPg;
        }else{
          flush();segPg=newPg;
          const cleanSent=(before?before+' ':'')+after;
          if(cleanSent)buf.push(cleanSent);
        }
      }
      flush();
    }
    for(const seg of segments){
      if(!isRealReadProse(node,seg.text))continue;
      const item={el:node,page:seg.page,text:seg.text,tokens:extractCompanionTokens(seg.text),anchor:node.id||(seg.page?'p'+seg.page:curAnchor)};
      pushItem(pageProse,seg.page,item);
      allProse.push(item);
    }
  }
  return {kind:'read',target,doc,objectPageMap,pageProse,pageTables,allProse};
}
function extractStudyLinksAndPages(el,base){
  const clone=el.cloneNode(true);
  for(const junk of clone.querySelectorAll(COMPANION_STRIP_SEL+',.study-current-practice,.note,.reader-guidance'))junk.remove();
  const cites=[],pageLinks=[];
  for(const a of clone.querySelectorAll('a[href]:not(.study-abbr)')){
    let u;try{u=new URL(a.getAttribute('href'),location.href);}catch{continue;}
    if(u.origin!==location.origin)continue;
    const ch=u.searchParams.get('chapter')||base;
    const pm=u.hash.match(/^#(?:exam-)?p(\d+)$/i);
    if(pm&&isHazzardChapterNum(ch)){
      const page=Number(pm[1]);
      cites.push({type:'page',chapter:ch,page,link:a});
      pageLinks.push({chapter:ch,page,link:a});
      continue;
    }
    const om=u.hash.match(/^#(book-(?:table|figure)-\d+-[\da-z]+)$/i);
    if(om&&isHazzardChapterNum(ch)){
      cites.push({type:'object',chapter:ch,objectId:om[1].toLowerCase(),label:a.textContent.trim(),link:a});
      continue;
    }
    if(base==='law'&&ch==='law'&&u.hash)cites.push({type:'law',chapter:'law',anchor:u.hash.slice(1),link:a});
  }
  const examEl=clone.querySelector('[data-exam-page]')||el.querySelector(':scope > [data-exam-page]');
  const cleanText=clone.textContent.replace(/\s+/g,' ').trim();
  const selfHe=!cites.length&&/^\d+$/.test(base)?cleanText.match(/\u05d1\u05e4\u05e8\u05e7\s+\u05d6\u05d4\s+\u05d1\u05e2\u05de[\u05f3']\s*(\d+)(?:\s*[–-]\s*(\d+))?/) :null;
  let prevExamPage=0;
  if(!cites.length&&!examEl&&!selfHe){
    let prev=el.previousElementSibling||(el.tagName==='LI'?el.parentElement?.previousElementSibling:null);
    while(prev&&prev.matches('[data-reader-metadata]:not(.study-memory),.exam-links')&&!prev.matches('[data-exam-page]'))prev=prev.previousElementSibling;
    const pNode=prev?.matches('[data-exam-page]')?prev:prev?.querySelector('[data-exam-page]');
    if(pNode&&!cleanCompanionText(prev))prevExamPage=Number(pNode.dataset.examPage)||0;
  }
  return {cites,pageLinks,examPage:Number(examEl?.dataset.examPage||0)||prevExamPage,selfHePage:selfHe?Number(selfHe[1]):0,selfHeEnd:selfHe&&selfHe[2]?Number(selfHe[2]):0,cleanText,clone};
}
function collectOrderedPages(pageLinks,chapter){
  const direct=[],expanded=[],seenDirect=new Set(),seenExp=new Set();
  const chLinks=(pageLinks||[]).filter(x=>x.chapter===chapter);
  const addExp=p=>{if(p>0&&!seenExp.has(p)){seenExp.add(p);expanded.push(p);}};
  for(let i=0;i<chLinks.length;i++){
    const cur=chLinks[i];
    if(!seenDirect.has(cur.page)){seenDirect.add(cur.page);direct.push(cur.page);}
    addExp(cur.page);
    const rm=cur.link.textContent.match(/(\d{1,4})\s*[–-]\s*(\d{1,4})/);
    if(rm){const a=Number(rm[1]),b=Number(rm[2]);if(b>=a&&b-a<=35)for(let p=a;p<=b;p++)addExp(p);}
    const nxt=chLinks[i+1];
    if(nxt&&cur.link.parentElement===nxt.link.parentElement&&cur.link.nextSibling?.nodeType===3&&/^\s*[–-]\s*$/.test(cur.link.nextSibling.data)&&cur.link.nextSibling.nextSibling===nxt.link){
      if(nxt.page>cur.page&&nxt.page-cur.page<=35)for(let p=cur.page;p<=nxt.page;p++)addExp(p);
    }
  }
  return {direct,expanded};
}
function prepareStudyCompanionDoc(target,html){
  const doc=document.createElement('article');
  doc.innerHTML=html;doc.dataset.chapterId=target;
  HazzardChapterContent.foldPractice(doc);
  HazzardStudyPage.mount(doc,target);
  if(/^\d+s$/.test(target))HazzardStudyPage.linkifyCitations(doc,target);
  const base=target.replace(/s$/,''),items=[];
  let curH2=null,curH3=null,excluded=false;
  for(const node of doc.querySelectorAll('h2,h3,p,li')){
    if(!HazzardChapterContent.isProseNode(node))continue;
    if(node.tagName==='H2'){
      if(node.closest(STUDY_DOC_EXCLUDED_SEL))continue;
      const title=cleanCompanionText(node);
      excluded=STUDY_DOC_EXCLUDED_H2_RE.test(title);
      curH2={title,id:node.id||''};curH3=null;
      continue;
    }
    if(node.tagName==='H3'){
      if(!node.closest(STUDY_DOC_EXCLUDED_SEL))curH3={title:cleanCompanionText(node),id:node.id||''};
      continue;
    }
    if(excluded||node.closest(STUDY_DOC_EXCLUDED_SEL))continue;
    if(node.tagName==='LI'&&node.querySelector(':scope > ul > li,:scope > ol > li,:scope > p:not(.note p)'))continue;
    const info=extractStudyLinksAndPages(node,base);
    if(info.cleanText.length<32)continue;
    const {direct,expanded}=collectOrderedPages(info.pageLinks,base);
    const directPages=new Set(direct),rangePages=new Set(expanded),citedObjects=new Set();
    for(const c of info.cites){
      if(c.chapter===base&&c.type==='object')citedObjects.add(c.objectId);
    }
    if(info.examPage){directPages.add(info.examPage);rangePages.add(info.examPage);}
    const citeClone=info.clone;
    while(citeClone.lastChild){
      const lc=citeClone.lastChild;
      if(lc.nodeType===3&&/^[\s·.;,]*$/.test(lc.data)){lc.remove();continue;}
      if(lc.nodeType===1&&lc.matches('a[href]')&&new URL(lc.getAttribute('href'),location.href).origin!==location.origin){lc.remove();continue;}
      break;
    }
    const citeTrimmed=citeClone.textContent.replace(/\s+/g,' ').trim();
    const trailMatch=citeTrimmed.match(/(\((?=[^)]*(?:\bp+\.?\s*\d|Table\s+\d|Figure\s+\d))[^)]{3,90}\))\.?$/i);
    const sec=curH3||curH2;
    items.push({
      text:info.cleanText,
      tokens:extractCompanionTokens(info.cleanText,true),
      directPages,rangePages,citedObjects,
      sectionTitle:sec?.title||'',
      h2Title:curH2?.title||'',
      anchor:sec?.id||'',
      trailingCite:trailMatch?trailMatch[1]:''
    });
  }
  return {kind:'study',target,doc,items};
}
function ensureCompanionDoc(target,kind){
  const key=kind+':'+target;
  if(companionPrepared.has(key))return Promise.resolve(companionPrepared.get(key));
  let p=companionDocs.get(key);
  if(!p){
    p=HazzardStudyPreview.html(target).then(html=>{
      const prep=kind==='study'?prepareStudyCompanionDoc(target,html):prepareReadCompanionDoc(target,html);
      companionPrepared.set(key,prep);
      if(companionPrepared.size>COMPANION_CACHE_LIMIT)companionPrepared.delete(companionPrepared.keys().next().value);
      return prep;
    });
    companionDocs.set(key,p);
    if(companionDocs.size>COMPANION_CACHE_LIMIT)companionDocs.delete(companionDocs.keys().next().value);
  }
  return p;
}
function studyCitationAtReadingLine(base,top){
  const bottom=readerScroll.getBoundingClientRect().bottom;
  for(const el of reader.copy.querySelectorAll('p,li,tr')){
    const r=el.getBoundingClientRect();
    if(r.bottom<=top+4||r.top>=bottom||el.closest(STUDY_ITEM_SKIP_SEL)||!isVisibleReaderNode(el,reader.copy))continue;
    if(el.matches('li')&&el.querySelector(':scope>ul>li,:scope>ol>li,:scope>p:not(.note p)'))continue;
    if(el.closest('.reading-sources,.section-sources'))return null;
    const info=extractStudyLinksAndPages(el,base),queryText=info.cleanText;
    const page=info.cites.find(c=>c.type==='page'),objects=info.cites.filter(c=>c.type==='object'),law=info.cites.find(c=>c.type==='law');
    const objectLabels=objects.map(c=>c.label);
    if(page)return {chapter:page.chapter,page:page.page,allPages:collectOrderedPages(info.pageLinks,page.chapter).expanded,objectLabels,queryText};
    if(objects.length)return {chapter:objects[0].chapter,objectId:objects[0].objectId,objectLabels,queryText};
    if(info.selfHePage){
      const allPages=[info.selfHePage];
      if(info.selfHeEnd-info.selfHePage<=35)for(let n=info.selfHePage+1;n<=info.selfHeEnd;n++)allPages.push(n);
      return {chapter:base,page:info.selfHePage,allPages,queryText};
    }
    if(info.examPage)return {chapter:base,page:info.examPage,queryText};
    if(law)return {chapter:'law',lawAnchor:law.anchor,queryText};
    return null;
  }
  return null;
}
function pickBestReadPassage(prep,page,queryText,objectLabels=[],anchorHint='',exactPage=false){
  const qTokens=extractCompanionTokens(queryText,true),objRegexes=buildObjectLabelRegexes(objectLabels);
  const pickBest=list=>{
    if(!list?.length)return null;
    let best=list[0],bestScore=-1;
    for(const item of list){
      const s=scoreCompanionCandidate(item.text,item.tokens,qTokens,objRegexes);
      if(s>bestScore){bestScore=s;best=item;}
    }
    return best;
  };
  if(page>0){
    const direct=prep.pageProse.get(page);
    if(direct?.length)return {item:pickBest(direct),page};
    const tbl=prep.pageTables.get(page);
    if(tbl?.length)return {item:pickBest(tbl),page};
    if(exactPage)return null;
    let bestAdj=null,bestScore=-Infinity;
    for(let d=1;d<=4;d++){
      for(const adjPg of [page-d,page+d]){
        for(const item of (prep.pageProse.get(adjPg)||[])){
          const s=scoreCompanionCandidate(item.text,item.tokens,qTokens,objRegexes)+(3/d);
          if(s>bestScore){bestScore=s;bestAdj=item;}
        }
      }
    }
    if(bestAdj)return {item:bestAdj,page};
  }
  if(anchorHint){
    const anchorEl=prep.doc.querySelector('#'+CSS.escape(anchorHint));
    if(anchorEl){
      const directBlock=anchorEl.closest('p,li');
      const directHit=directBlock&&prep.allProse.find(it=>it.el===directBlock);
      if(directHit)return {item:directHit,page:page||directHit.page};
      const following=prep.allProse.filter(it=>it.el&&(anchorEl.compareDocumentPosition(it.el)&Node.DOCUMENT_POSITION_FOLLOWING));
      if(following.length)return {item:following[0],page:page||following[0].page};
    }
    const byAnchor=prep.allProse.filter(it=>it.anchor===anchorHint);
    if(byAnchor.length)return {item:pickBest(byAnchor),page};
  }
  const any=pickBest(prep.allProse);
  return any?{item:any,page:page||any.page}:null;
}
function readPositionInfo(top){
  const pgMarkers=[...reader.copy.querySelectorAll('a.pg[data-page]')].filter(pg=>{
    if(pg.closest('[hidden]'))return false;
    for(let cur=pg.parentElement;cur&&cur!==reader.copy;cur=cur.parentElement){
      if(cur.tagName==='DETAILS'&&!cur.open)return false;
    }
    return true;
  });
  let readPage=Number(pgMarkers[0]?.dataset.page||0);
  for(let i=0;i<pgMarkers.length;i++){
    const pg=pgMarkers[i],N=Number(pg.dataset.page||0);
    if(!N)continue;
    const prev=i>0?(Number(pgMarkers[i-1].dataset.page||0)||N):N;
    const host=pg.closest('p,li,td,th,figcaption,h1,h2,h3,h4,h5,h6');
    if(host&&!host.classList.contains('read-opening-page-source')&&isVisibleReaderNode(host,reader.copy)){
      const r=host.getBoundingClientRect();
      if(r.top<=top+24){
        readPage=(r.bottom>top+24&&(r.top+r.bottom)/2>top+24)?prev:N;
      }
    }else if(i===0||(pg.getClientRects().length&&pg.getBoundingClientRect().top<=top+24)){
      readPage=N;
    }
  }
  const headings=[...reader.copy.querySelectorAll('h2,h3')].filter(h=>!h.closest(READ_COPY_SKIP_SEL)&&isVisibleReaderNode(h,reader.copy));
  const activeHead=headings.filter(h=>h.getBoundingClientRect().top<=top+24).at(-1)||headings[0]||null;
  let parentH2=activeHead?.tagName==='H2'?activeHead:null;
  if(activeHead?.tagName==='H3'){
    const hIdx=headings.indexOf(activeHead);
    for(let i=hIdx-1;i>=0;i--)if(headings[i].tagName==='H2'){parentH2=headings[i];break;}
  }
  const blocks=[...reader.copy.querySelectorAll('p,li')].filter(el=>{
    if(el.closest(READ_COPY_SKIP_SEL))return false;
    if(el.tagName==='LI'&&el.querySelector(':scope > ul > li,:scope > ol > li,:scope > p:not(.note p)'))return false;
    return isVisibleReaderNode(el,reader.copy);
  });
  const activeBlock=blocks.find(b=>b.getBoundingClientRect().bottom>top+4)||blocks.at(-1)||null;
  const objNode=[...reader.copy.querySelectorAll('[id^="book-table-"],[id^="book-figure-"]')].find(el=>{
    if(!isVisibleReaderNode(el,reader.copy))return false;
    const r=el.getBoundingClientRect();
    return r.bottom>top+4&&r.top<top+280;
  });
  return {
    readPage,
    headingText:cleanCompanionText(activeHead),
    h2Text:cleanCompanionText(parentH2),
    blockText:cleanCompanionText(activeBlock),
    visibleObjectId:objNode?.id?.toLowerCase()||''
  };
}
function matchStudyForRead(prep,pos){
  const items=prep.items;
  if(!items.length)return null;
  let pool=items.filter(it=>(pos.readPage>0&&it.rangePages.has(pos.readPage))||(pos.visibleObjectId&&it.citedObjects.has(pos.visibleObjectId)));
  if(!pool.length){
    if(pos.readPage>0&&items.some(it=>it.rangePages.size>0)){
      let minDist=Infinity;
      const withDist=[];
      for(const it of items){
        if(!it.rangePages.size)continue;
        let d=Infinity;
        for(const p of it.rangePages)d=Math.min(d,Math.abs(p-pos.readPage));
        withDist.push({it,d});
        if(d<minDist)minDist=d;
      }
      pool=withDist.filter(x=>x.d===minDist).map(x=>x.it);
    }
    if(!pool.length)pool=items;
  }
  const headTokens=extractCompanionTokens(pos.headingText+' '+pos.h2Text);
  const queryTokens=extractCompanionTokens((pos.blockText||'')+' '+pos.headingText,true);
  let best=pool[0],bestScore=-Infinity;
  for(const it of pool){
    let score=0;
    if(pos.readPage>0){
      if(it.directPages.has(pos.readPage))score+=6;
      else if(it.rangePages.has(pos.readPage))score+=2;
    }
    if(pos.visibleObjectId&&it.citedObjects.has(pos.visibleObjectId))score+=6;
    const secTokens=extractCompanionTokens(it.sectionTitle+' '+it.h2Title);
    const matchedHead=new Set();
    for(const w of headTokens.words){
      const st=compStem(w);
      if(secTokens.words.has(w)||(st.length>=4&&secTokens.stems.has(st))){
        if(!matchedHead.has(st)){matchedHead.add(st);score+=6;}
      }
    }
    score+=scoreCompanionCandidate(it.text,it.tokens,queryTokens,[]);
    if(score>bestScore){bestScore=score;best=it;}
  }
  return best;
}
function renderCompanionState(state,scroller=readerScroll){
  const wantHidden=!!state.hidden;
  const wantReopen=!!state.reopenHidden;
  const slotHidden=wantHidden&&wantReopen;
  if(!slotHidden&&companionSlot.parentElement!==scroller)scroller.prepend(companionSlot);
  if(companionSlot.hidden!==slotHidden)companionSlot.hidden=slotHidden;
  if(desktopCompanion.hidden!==wantHidden)desktopCompanion.hidden=wantHidden;
  if(companionReopen.hidden!==wantReopen)companionReopen.hidden=wantReopen;
  if(wantHidden)return;
  const h2=desktopCompanion.querySelector('h2'),pEl=desktopCompanion.querySelector('p'),listEl=desktopCompanion.querySelector('.companion-points'),link=desktopCompanion.querySelector('a.companion-open');
  if(h2.dataset.rawTitle!==state.title){
    h2.dataset.rawTitle=state.title;
    h2.dir='ltr';
    const sep=' · ',idx=state.title.indexOf(sep);
    if(idx>0){
      const a=document.createElement('bdi'),b=document.createElement('bdi');
      a.dir='ltr';a.textContent=state.title.slice(0,idx);
      b.dir='auto';b.textContent=state.title.slice(idx+sep.length);
      h2.replaceChildren(a,sep,b);
    }else h2.textContent=state.title;
  }
  if(pEl.textContent!==state.preview)pEl.textContent=state.preview;
  if(pEl.hidden!==!state.preview)pEl.hidden=!state.preview;
  if(!listEl.hidden)listEl.hidden=true;
  if(listEl.childElementCount)listEl.replaceChildren();
  if(link.textContent!==state.linkText)link.textContent=state.linkText;
  if(link.getAttribute('href')!==state.linkHref)link.setAttribute('href',state.linkHref);
}
async function relatedPassage(){
  const generation=++companionGeneration;
  const mcqHost=(reader.currentMode==='questions'||reader.cid==='bank')?$('#mcqViewport:not([hidden])'):null;
  const questionActive=!!mcqHost&&(reader.currentMode==='questions'||reader.cid==='bank');
  const reading=(reader.readingPage||questionActive)&&reader.currentView==='reader'&&!panel.open&&!reader.statisticsTitle;
  const hideAll=()=>renderCompanionState({hidden:true,reopenHidden:true});
  if(!wideReader.matches||!reading){hideAll();return;}
  if(!questionActive&&reader.cid==='articles'){hideAll();return;}
  const selected=reader.cid,base=reader.cid.replace(/s$/,''),study=base==='law'?'laws':base+'s';
  let target=reader.currentMode==='read'?study:base;
  const qHref=mcqHost?.dataset.currentReadHref||'';
  const qChapter=mcqHost?.dataset.currentChapter||'';
  const qPage=mcqHost?.dataset.currentPage||'';
  const qAnchor=mcqHost?.dataset.currentAnchor||'';
  if(questionActive){
    if(!qHref&&!qPage){hideAll();return;}
    target=qChapter||(qHref?new URL(qHref,location.href).searchParams.get('chapter'):'')||base;
  }
  if(!reader.manifestChapters.some(c=>String(c.number)===target)){hideAll();return;}
  if(companionCollapsed&&(questionActive||reader.currentMode==='read')){
    renderCompanionState({hidden:true,reopenHidden:false},mcqHost||readerScroll);return;
  }
  const top=readingTopEdge();
  let title='',preview='',linkText='',linkHref='',resolvedTarget=target;
  if(!questionActive&&reader.currentMode==='read'){
    const pos=readPositionInfo(top);
    const key='study:'+target;
    let prep=companionPrepared.get(key);
    if(!prep){
      hideAll();
      try{prep=await ensureCompanionDoc(target,'study');}catch{companionDocs.delete(key);return;}
      if(generation!==companionGeneration||selected!==reader.cid||reader.currentMode!=='read')return;
    }
    const item=matchStudyForRead(prep,pos);
    if(!item||/^(?:sources?|references?|asked)\s*[:·]/i.test(item.text.trim())){hideAll();return;}
    title=item.sectionTitle?'Summary · '+item.sectionTitle:'Summary passage';
    preview=bestCompanionExcerpt(item.text,(pos.blockText||'')+' '+pos.headingText,420,[],item.trailingCite);
    linkText='Open summary passage';
    linkHref='?chapter='+encodeURIComponent(target)+(item.anchor?'#'+encodeURIComponent(item.anchor):'');
  }else if(questionActive){
    const key='read:'+target;
    let prep=companionPrepared.get(key);
    if(!prep){
      hideAll();
      try{prep=await ensureCompanionDoc(target,'read');}catch{companionDocs.delete(key);return;}
      if(generation!==companionGeneration||selected!==reader.cid)return;
      if($('#mcqViewport:not([hidden])')?.dataset.currentReadHref!==qHref)return;
    }
    const pageNum=Number(qPage||0);
    let qQuery=mcqHost.dataset.passageQuery||'',chosen=null;
    if(qAnchor&&!/^p\d+$/.test(qAnchor)){
      const el=prep.doc.querySelector('#'+CSS.escape(qAnchor));
      const block=el?.closest('p,li');
      if(block&&!block.closest(READ_DOC_EXCLUDED_SEL)){
        const txt=cleanCompanionText(block);
        if(isRealReadProse(block,txt))qQuery=txt+' '+qQuery;
      }
    }
    chosen=pickBestReadPassage(prep,pageNum,qQuery,[],qAnchor,true);
    if(!chosen){hideAll();return;}
    const outPage=pageNum||chosen.page||0;
    const outAnchor=qAnchor||(outPage?'p'+outPage:chosen.item.anchor);
    title='Book passage';
    preview=bestCompanionExcerpt(chosen.item.text,qQuery,420);
    linkText=outPage?'Open page '+outPage:'Open book passage';
    linkHref='?chapter='+encodeURIComponent(target)+'&examBack=1'+(outAnchor?'#'+encodeURIComponent(outAnchor):'');
  }else{
    const cited=studyCitationAtReadingLine(base,top);
    if(!cited){hideAll();return;}
    resolvedTarget=cited.chapter||base;
    if(!reader.manifestChapters.some(c=>String(c.number)===resolvedTarget))resolvedTarget=base;
    const key='read:'+resolvedTarget;
    let prep=companionPrepared.get(key);
    if(!prep){
      hideAll();
      try{prep=await ensureCompanionDoc(resolvedTarget,'read');}catch{companionDocs.delete(key);return;}
      if(generation!==companionGeneration||selected!==reader.cid||reader.currentMode!=='study')return;
    }
    let pageNum=cited?.page||0;
    if(!pageNum&&cited?.objectId){
      const oid=cited.objectId;
      pageNum=prep.objectPageMap.get(oid)||(/^[a-z]$/.test(oid.slice(-1))?prep.objectPageMap.get(oid.slice(0,-1)):0)||0;
    }
    const hasPageContent=p=>(prep.pageProse.get(p)?.length||0)>0||(prep.pageTables.get(p)?.length||0)>0;
    if(pageNum>0&&!hasPageContent(pageNum)&&cited?.allPages?.length){
      const alt=cited.allPages.find(hasPageContent);
      if(alt)pageNum=alt;
    }
    if(!pageNum&&!cited.lawAnchor){hideAll();return;}
    if(cited.lawAnchor&&!prep.doc.getElementById(cited.lawAnchor)){hideAll();return;}
    const chosen=pickBestReadPassage(prep,pageNum,cited.queryText||'',cited.objectLabels||[],cited.lawAnchor||'',true);
    if(!chosen||(!cited.lawAnchor&&!scoreCompanionCandidate(chosen.item.text,chosen.item.tokens,extractCompanionTokens(cited.queryText,true),buildObjectLabelRegexes(cited.objectLabels||[])))){
      hideAll();return;
    }
    const outPage=pageNum||chosen.page||0;
    const outAnchor=outPage?'p'+outPage:(cited?.lawAnchor||chosen.item.anchor||'');
    title='Book passage';
    preview=bestCompanionExcerpt(chosen.item.text,cited?.queryText||'',420,cited?.objectLabels||[]);
    linkText=outPage?'Open page '+outPage:'Open book passage';
    linkHref='?chapter='+encodeURIComponent(resolvedTarget)+(outAnchor?'#'+encodeURIComponent(outAnchor):'');
  }
  if(!preview||/^(?:sources?|references?|asked)\s*[:·]/i.test(preview.trim())){hideAll();return;}
  if(!questionActive&&reader.currentMode==='study'&&requestedStudyPassage!==reader.cid){
    renderCompanionState({hidden:true,reopenHidden:false});return;
  }
  renderCompanionState({hidden:false,reopenHidden:true,title,preview,linkText,linkHref},mcqHost||readerScroll);
}
function scheduleCompanion(){
  if(companionRaf)return;
  // Matching the passage reads text geometry; let the chapter paint first.
  companionRaf=requestAnimationFrame(()=>setTimeout(()=>{
    companionRaf=0;
    relatedPassage();
  },0));
}
wideReader.addEventListener('change',()=>{reserveReadingColumn();scheduleCompanion();});
readerScroll.addEventListener('scroll',()=>{if(wideReader.matches)scheduleCompanion();},{passive:true});
readerScroll.addEventListener('toggle',e=>{if(wideReader.matches&&e.target?.closest?.('#copy'))scheduleCompanion();},true);
document.addEventListener('reader-route-ready',scheduleCompanion);
document.addEventListener('hazzard-question-change',scheduleCompanion);
return {renderCompanionState, scheduleCompanion, reserveReadingColumn};
};
