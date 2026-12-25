/* Saved quote matching uses the same unit registry on reading pages and in the Notebook. */
window.HazzardCreatePassages=reader=>{
  const {REVISION_TEXT,disableTextDrag,paintFlashcardMarks,macroYield}=reader;
function unitScope(node){const base=node.closest('[id]')?.id||node.tagName.toLowerCase();const cell=node.closest('td,th');return base+(cell?'|row:'+cell.closest('tr').querySelector('th')?.textContent.replace(/\s+/g,' ').trim()+'|'+cell.tagName:'')}
let sentenceSegmenter;
function sentences(text){
  // Source line wrapping is whitespace, not a sentence break. Map normalized offsets back.
  const runs=[];
  let removed=0;
  const normalized=text.replace(/\s+/g,(spaces,start)=>{
    if(spaces.length>1){
      const index=start-removed;
      removed+=spaces.length-1;
      runs.push({index,removed});
    }
    return ' ';
  });
  let cuts=[];
  if(Intl.Segmenter){
    sentenceSegmenter||=new Intl.Segmenter('en',{granularity:'sentence'});
    cuts=[...sentenceSegmenter.segment(normalized)].map(s=>({start:s.index,end:s.index+s.segment.length}));
  }
  else{let start=0;for(let i=0;i<normalized.length;i++){if(!/[.!?]/.test(normalized[i])||!/\s|$/.test(normalized[i+1]||''))continue;if(/\b(?:Dr|Mr|Mrs|Ms|Prof|vs|etc|e\.g|i\.e)\.$/i.test(normalized.slice(start,i+1)))continue;let end=i+1;while(/\s/.test(normalized[end]||'x'))end++;cuts.push({start,end});start=end;i=end-1}if(start<normalized.length)cuts.push({start,end:normalized.length})}
  let run=0;
  const original=offset=>{
    while(run<runs.length&&runs[run].index<offset)run++;
    return offset+(runs[run-1]?.removed||0);
  };
  return cuts.map(cut=>{
    const start=original(cut.start),end=original(cut.end);
    return {start,end,text:text.slice(start,end)};
  });
}
function wrapRanges(block,ranges,reserved){
  const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT),nodes=[];let n,offset=0;
  while(n=walker.nextNode()){
    // Published offsets count the original text, even where HTML cannot be inserted.
    if(HazzardChapterContent.isProseNode(n))nodes.push({n,start:offset,end:offset+n.length});
    else reserved.add(n);
    offset+=n.length;
  }
  let first=0;
  for(const {n,start,end} of nodes){
    if(!n.data.trim()&&n.parentElement.matches('ul,ol,table,thead,tbody,tfoot,tr'))continue;
    while(first<ranges.length&&ranges[first].end<=start)first++;
    if(first===ranges.length||ranges[first].start>=end)continue;
    const full=ranges[first];
    if(full.start<=start&&full.end>=end){
      const span=document.createElement('span');
      span.dataset.unit=full.unit.id;
      full.unit.parts.push(span);
      n.replaceWith(span);
      span.append(n);
      continue;
    }
    const fragment=document.createDocumentFragment();
    let cursor=0;
    for(let i=first;i<ranges.length&&ranges[i].start<end;i++){
      const range=ranges[i],from=Math.max(start,range.start)-start,to=Math.min(end,range.end)-start;
      if(to<=from)continue;
      if(from>cursor)fragment.append(document.createTextNode(n.data.slice(cursor,from)));
      const span=document.createElement('span');
      span.dataset.unit=range.unit.id;span.textContent=n.data.slice(from,to);
      range.unit.parts.push(span);fragment.append(span);cursor=to;
    }
    if(cursor<n.length)fragment.append(document.createTextNode(n.data.slice(cursor)));
    n.replaceWith(fragment);
  }
}
async function registerUnits(copy,unitMap,retainedMarkIds,sectionTargets,shouldYield=false){
copy._passageAliases=retainedMarkIds?.passageAliases;
const markIdQueues=new Map(Object.entries(retainedMarkIds?.entries||{}).map(([key,ids])=>[key,[...ids]]));let nextUnit=retainedMarkIds?.maxId||0,maxAllocatedId=nextUnit;
const sequential=new Set();
function newUnit(text,parts=[],scope=''){
  const retained=markIdQueues.get(scope+'|'+text.replace(/\s+/g,' ').trim())?.shift();
  // Moving a printed column reorders runs of sequential IDs. Registered IDs keep precedence.
  let id=retained;
  if(!id){
    nextUnit++;
    const run=retainedMarkIds?.sequenceOffsets?.findLast(([first])=>first<=nextUnit);
    id='u'+(nextUnit+(run?.[1]||0));
    if(unitMap.has(id)){
      do{maxAllocatedId++;id='u'+maxAllocatedId;}while(unitMap.has(id));
    }
  }
  if(!retained)sequential.add(id);
  else if(unitMap.has(id)){
    // An ID can occur in two registry queues, or in both an offset run and a
    // later registered passage. Never join independent blocks. Keep the first
    // registered owner, moving only the collision into a separate ID range.
    let n=Number(id.slice(1));
    do{n+=1000000;}while(unitMap.has('u'+n));
    const split='u'+n;
    if(sequential.delete(id)){
      const prior=unitMap.get(id);
      prior.id=split;unitMap.delete(id);unitMap.set(split,prior);
      for(const part of copy.querySelectorAll('[data-unit="'+id+'"]'))part.dataset.unit=split;
    }else id=split;
  }
  // Split IDs must never shift the sequential fallback for unrelated lines.
  const num=Number((retained||id).slice(1));
  if(num>maxAllocatedId)maxAllocatedId=num;
  const unit={id,text,parts,marked:false,colour:null};
  unitMap.set(unit.id,unit);
  return unit;
}
// The printed sentence is continuous after a figure is moved. Preserve the earlier
// highlight boundaries inside it, even when the source HTML wraps whitespace differently.
function passageRanges(range){
  const breaks=retainedMarkIds?.preservedBreaks;
  if(!breaks)return [range];
  const ends=breaks[range.text.trim().replace(/\s+/gu,' ')];
  if(!Array.isArray(ends))return [range];
  const ranges=[];
  let start=0, normalized=0, next=0;
  for(const word of range.text.matchAll(/\S+/gu)){
    if(normalized)normalized++;
    const after=normalized+word[0].length;
    while(next<ends.length&&ends[next]<=after){
      const end=word.index+ends[next++]-normalized;
      ranges.push({start:range.start+start,end:range.start+end,text:range.text.slice(start,end)});
      start=end;
    }
    normalized=after;
  }
  ranges.push({start:range.start+start,end:range.end,text:range.text.slice(start)});
  // A later print correction may rejoin an already preserved sub-passage.
  return ranges.flatMap(part=>part.text.trim().length<range.text.trim().length?passageRanges(part):[part]);
}
 // Paragraphs split into sentences across inline emphasis. Other text blocks are whole units.
 let until=performance.now()+24;const reserved=new WeakSet();
const blocks=[...copy.querySelectorAll('h1,h2,h3,h4,h5,h6,li,td,th,caption,figcaption,dt,dd')];
for(const block of blocks){
  if(block.closest('[data-unit],[data-grouped-units]'))continue;
  const text=block.textContent;
  if(!text.trim())continue;
  const ranges=passageRanges({start:0,end:text.length,text}).map(r=>({...r,unit:newUnit(r.text,[],unitScope(block))}));
  if(ranges.length===1)block.dataset.unit=ranges[0].unit.id;
  else block.dataset.groupedUnits='';
  wrapRanges(block,ranges,reserved);
   if(shouldYield&&performance.now()>=until){await macroYield();until=performance.now()+24;}
}
const paragraphs=[...copy.querySelectorAll('p')];
for(const p of paragraphs){
  if(p.closest('[data-unit],[data-grouped-units]'))continue;const ranges=sentences(p.textContent).filter(s=>s.text.trim()).flatMap(passageRanges).map(s=>({...s,unit:newUnit(s.text,[],unitScope(p))}));wrapRanges(p,ranges,reserved);
   if(shouldYield&&performance.now()>=until){await macroYield();until=performance.now()+24;}
}
for(const figure of copy.querySelectorAll('svg,img')){if(figure.closest('[data-unit]'))continue;const u=newUnit(figure.getAttribute('aria-label')||figure.getAttribute('alt')||'Figure',[figure],unitScope(figure));figure.dataset.unit=u.id}
// Include loose labels such as the text introducing an exam pearl.
const loose=[],walker=document.createTreeWalker(copy,NodeFilter.SHOW_TEXT);let textNode;
 while(textNode=walker.nextNode()){
   if(!reserved.has(textNode)&&textNode.textContent.trim()&&!textNode.parentElement.closest('[data-unit],[data-reader-metadata]'))loose.push(textNode);
   if(shouldYield&&performance.now()>=until){await macroYield();until=performance.now()+24;}
 }
for(const n of loose){
  const u=newUnit(n.textContent,[],unitScope(n.parentElement));
  // Keep the original unit allocation for raw fences, without decorating their source.
  if(!HazzardChapterContent.isProseNode(n))continue;
  const s=document.createElement('span');s.dataset.unit=u.id;s.textContent=n.textContent;u.parts.push(s);n.replaceWith(s);
}
// Directional markup must not split the original text into different saved highlight units.


if(/^\d+s$/.test(String(copy.dataset.chapterId))){
  for(const intro of copy.querySelectorAll(':scope > p')){
    if(/^Study summary of Chapter\b/i.test(intro.textContent.trim())&&/\breference\.\s*$/i.test(intro.textContent)){
      intro.classList.add('study-source-intro');
    }
  }
}
for(const note of copy.querySelectorAll('.note')){
  if(!HazzardChapterContent.isProseNode(note))continue;
  const text=note.textContent.trim(),label=/^Note\s*[—–-]\s*table against text\b/i.test(text)?'Table against text':
    /^(?:Printed wording|Exam spelling|As printed|Left as printed)\b/i.test(text)||/\bLeft as printed\.\s*$/i.test(text)?'Printed wording':'';
  if(!label)continue;
  const details=document.createElement('details'),summary=document.createElement('summary');
  details.className='edition-note reading-guide';summary.dataset.readerMetadata='edition-note';summary.textContent=label;
  note.before(details);details.append(summary,note);
}
// New navigation targets are assigned after mark identities, preserving saved highlights.
for(const {heading,target} of sectionTargets)if(!heading.id)heading.id=target;
// Keep callout appearance, Contents entries and saved unit identities unchanged.
for(const old of copy.querySelectorAll('h4')){
  if(!HazzardChapterContent.isProseNode(old))continue;
  if(!/^(Learning Objectives|Key Clinical Points)$/i.test(old.textContent.trim()))continue;
  const heading=document.createElement('h2');
  for(const attr of old.attributes)heading.setAttribute(attr.name,attr.value);
  heading.classList.add('callout-heading');heading.append(...old.childNodes);old.replaceWith(heading);
}
}
// Keep the historical coordinate stream: quote offsets may span non-prose nodes.
function textIndex(root=reader.copy,accept=()=>true){
  const steps=textIndexSteps(root,accept);
  let step;
  do{step=steps.next();}while(!step.done);
  return step.value;
}
function* textIndexSteps(root,accept=()=>true){
  const w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT,{acceptNode:n=>n.parentElement.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"]),script,style')||!accept(n)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT});
  const text=[],nodes=[],offs=[],first=new Map();
  let n,prevSpace=true,processed=0;
  while(n=w.nextNode()){
    for(const run of n.data.matchAll(/\s+|\S+/g)){
      if(/\s/.test(run[0][0])){
        if(prevSpace)continue;
        if(!first.has(n))first.set(n,nodes.length);
        text.push(' ');nodes.push(n);offs.push(run.index);prevSpace=true;
      }else{
        if(!first.has(n))first.set(n,nodes.length);
        text.push(run[0]);
        for(let i=0;i<run[0].length;i++){nodes.push(n);offs.push(run.index+i);}
        prevSpace=false;
      }
    }
    if(++processed%64===0)yield;
  }
  return {s:text.join(''),nodes,offs,first,root};
}
function wrapIndexRange(ix,start,end,id,colour,pieces=new Map()){
  const spans=[];
  for(let k=start;k<end;){
    const original=ix.nodes[k];let next=k+1;
    while(next<end&&ix.nodes[next]===original)next++;
    const lo=ix.offs[k],hi=ix.offs[next-1]+1;
    const parts=pieces.get(original)||[{node:original,start:0,end:original.length}],after=[];
    // Text inside another highlight still takes this record's own span (nested), so each placed record paints
    // and keeps its own tap target where its words are.
    for(const part of parts){
      const left=Math.max(lo,part.start),right=Math.min(hi,part.end);
      if(left>=right||!HazzardChapterContent.isProseNode(part.node)){after.push(part);continue;}
      let node=part.node;
      if(left>part.start){after.push({node,start:part.start,end:left});node=node.splitText(left-part.start);}
      after.push({node,start:left,end:right});
      if(right<part.end)after.push({node:node.splitText(right-left),start:right,end:part.end});
      const span=document.createElement('span');span.className='hl-range';span.draggable=false;
      span.dataset.range=id;span.dataset.marked=colour;span.style.setProperty('--mark-colour','var(--hl-'+colour+')');
      node.replaceWith(span);span.append(node);spans.push(span);
    }
    pieces.set(original,after);k=next;
  }
  return spans;
}
window.HazzardHighlighter={disableTextDrag,textIndex,bookOffsets,uniqueAnnotationOffset,wrapIndexRange,sentences,paintFlashcardMarks,nearestSavedPassage};
function bookContextScore(text,at,m){
  const prefix=m.prefix||'',suffix=m.suffix||'';
  let score=0;
  for(let i=1;i<=prefix.length&&i<=at&&text[at-i]===prefix[prefix.length-i];i++)score++;
  const end=at+m.text.length;
  for(let i=0;i<suffix.length&&text[end+i]===suffix[i];i++)score++;
  return score;
}
// Ignore presentation punctuation, but preserve clinical quantities, signs, percentages and ratios.
function annotationText(value,withMap=false){
  let text='';const map=withMap?[]:null;
  for(let i=0;i<value.length;i++){
    let c=value[i];
    if(/\s|\p{P}|\p{Cf}/u.test(c)&&c!=='%'&&c!=='/'){
      if(!/[.,:–−-]/.test(c)||!/\d/.test(value[i+1]||'')||
         (c!=='−'&&c!=='-'&&!/\d/.test(value[i-1]||'')))continue;
    }
    if((c==='–'||c==='−')&&/\d/.test(value[i+1]||''))c='-';
    text+=c;if(map)map.push(i);
  }
  return {text,map};
}
function uniqueAnnotationOffset(text,mark,valid){
  let best=-1,score=-1,tied=false,hits=0;
  if(!mark.text)return -1;
  for(let p=text.indexOf(mark.text);p>=0;p=text.indexOf(mark.text,p+1)){
    if(valid&&!valid(p))continue;
    hits++;
    const n=bookContextScore(text,p,mark);
    if(n>score){best=p;score=n;tied=false;}else if(n===score)tied=true;
  }
  // A unit number or nearest position is never evidence for choosing between repeated words.
  return !tied&&(hits===1||score>=8)?best:-1;
}
// Some Study paragraphs became tables. Accept only a complete former term
// with matching neighbours and one exact replacement in its own named row.
function tableQuoteRange(mark,index){
  const aliases=index.root._passageAliases;
  if(!aliases||mark.view==='revision'||mark.readingLayout==='quick')return null;
  const text=mark.text.trim().replace(/[.,;:]+$/u,'');
  const candidates=aliases.filter(rule=>rule.fromText===text&&
    bookContextScore(rule.before+text+rule.after,rule.before.length,{...mark,text})>=8);
  if(candidates.length!==1)return null;
  const {anchor,toText}=candidates[0],at=index.s.indexOf(anchor);
  if(at<0||index.s.indexOf(anchor,at+1)!==-1)return null;
  const row=index.nodes[at]?.parentElement.closest('tr');
  if(!row||row.closest(REVISION_TEXT))return null;
  const start=index.s.indexOf(toText,at),end=start+toText.length;
  if(start<0||!row.contains(index.nodes[start])||!row.contains(index.nodes[end-1]))return null;
  const other=index.s.indexOf(toText,end);
  if(other>=0&&row.contains(index.nodes[other]))return null;
  return {start,end,relocated:true};
}
function annotationFigures(text){
  return text.replace(/\bone[ -]third\b/gi,'1/3').match(/[<>≤≥±+%−]|\d+(?:[.:,/-]\d+)*/gu)?.join(' ')||'';
}
const signature=s=>[annotationFigures(s),s.toLowerCase().match(/\b(?:no|not|never|without|except|avoid|increase\w*|decrease\w*|low\w*|high\w*|more|less|before|after|first|last|only|always|must)\b|[↑↓]/gu)?.join(' ')||''].join('|');
function inSavedView(mark,node){
  if(!mark.view&&!mark.readingLayout)return true;
  const revision=mark.view==='revision'||mark.readingLayout==='quick';
  return !node?.parentElement?.closest(revision?'[data-reading-full-only]':REVISION_TEXT);
}
function resolveRangeInIndex(mark,index,chapterId){
  if(!index||!mark?.text||index.root.dataset.chapterId!==chapterId)return null;
  // Every saved record still gets its own spans. Identical quotes in this
  // index share only the search for offsets, including an unsuccessful search.
  const key=JSON.stringify([mark.text,mark.prefix,mark.suffix,mark.view,mark.readingLayout]);
  const matches=index.quoteOffsets||=new Map();
  if(!matches.has(key))matches.set(key,findRange(mark,index));
  return matches.get(key);
}
function findRange(mark,index){
  const context=wordRuns(mark.text).length<5?Math.min(8,(mark.prefix?.length||0)+(mark.suffix?.length||0)):0;
  const boundary=(start,end,uniqueExact=false)=>{
    const word=c=>c&&/[\p{L}\p{N}]/u.test(c);
    // A mark without a recorded view kept its single exact, whole-word
    // occurrence in earlier editions, even when nearby prose was edited.
    const keepExact=uniqueExact&&!mark.view&&!mark.readingLayout&&!word(index.s[start-1])&&!word(index.s[end]);
    if(context&&!keepExact&&bookContextScore(index.s,start,{...mark,text:index.s.slice(start,end)})<context)return false;
    if(!inSavedView(mark,index.nodes[start])||!inSavedView(mark,index.nodes[end-1]))return false;
    if(!HazzardChapterContent.isProseNode(index.nodes[start])||!HazzardChapterContent.isProseNode(index.nodes[end-1]))return false;
    if(mark.prefix&&word(mark.text[0])&&!word(mark.prefix.at(-1))&&word(index.s[start-1]))return false;
    if(mark.suffix&&word(mark.text.at(-1))&&!word(mark.suffix[0])&&word(index.s[end]))return false;
    return true;
  };
  const quote=mark.text.replace(/\s+/g,' ').trim();
  const pos=quote?index.s.indexOf(quote):-1;
  if(pos>=0&&index.s.indexOf(quote,pos+1)<0&&boundary(pos,pos+quote.length,true))
    return {start:pos,end:pos+quote.length,relocated:false};
  const literal=uniqueAnnotationOffset(index.s,mark,p=>boundary(p,p+mark.text.length));
  if(literal>=0)return {start:literal,end:literal+mark.text.length,relocated:false};
  const haystack=index.annotationIndex||=(annotationText(index.s,true));
  const normalized={text:annotationText(mark.text).text,prefix:annotationText(mark.prefix||'').text,suffix:annotationText(mark.suffix||'').text};
  const p=uniqueAnnotationOffset(haystack.text,normalized,at=>boundary(haystack.map[at],haystack.map[at+normalized.text.length-1]+1));
  if(p>=0)return {start:haystack.map[p],end:haystack.map[p+normalized.text.length-1]+1,relocated:true};
  const legacy=tableQuoteRange(mark,index)||rewordedQuoteRange(mark,index);
  if(legacy)return legacy;
  const hit=nearestSavedPassage(mark,index);
  return hit?.end&&boundary(hit.start,hit.end)?hit:null;
}
// Reworded text: at least 4 in 5 of the saved words (5 or more), in order, within one short stretch of the record's
// chapter view (Revision, or the full Summary for a Summary record without one), and in no other stretch there;
// otherwise the highlight stays listed as text changed.
const wordRuns=s=>[...s.matchAll(/[\p{L}\p{N}%]+/gu)];
function rewordedQuoteRange(mark,index){
  const quote=wordRuns(mark.text).map(m=>m[0].toLowerCase()),n=quote.length;
  if(n<5)return null;
  const words=index.words||=wordRuns(index.s).map(m=>({w:m[0].toLowerCase(),start:m.index,end:m.index+m[0].length}));
  const need=Math.ceil(n*0.8),width=Math.ceil(n*1.25)+2,want=new Map(),have=new Map(),found=[];
  for(const w of quote)want.set(w,(want.get(w)||0)+1);
  let shared=0;
  for(let i=0;i<words.length;i++){
    const w=words[i].w,c=have.get(w)||0;
    if(c<(want.get(w)||0))shared++;
    have.set(w,c+1);
    if(i>=width){const old=words[i-width].w,left=have.get(old)-1;have.set(old,left);if(left<(want.get(old)||0))shared--;}
    if(shared<need)continue;
    // Longest run of the saved words in order inside this stretch, with its first and last word.
    const from=Math.max(0,i-width+1),m=i-from+1,dp=Array.from({length:n+1},()=>new Uint16Array(m+1));
    for(let a=1;a<=n;a++)for(let b=1;b<=m;b++)dp[a][b]=quote[a-1]===words[from+b-1].w?dp[a-1][b-1]+1:Math.max(dp[a-1][b],dp[a][b-1]);
    if(dp[n][m]<need)continue;
    let a=n,b=m,first=-1,last=-1;
    while(a&&b){
      if(quote[a-1]===words[from+b-1].w&&dp[a][b]===dp[a-1][b-1]+1){if(last<0)last=from+b-1;first=from+b-1;a--;b--;}
      else if(dp[a-1][b]>=dp[a][b-1])a--;else b--;
    }
    const prior=found.at(-1);
    if(prior&&first<=prior.last){if(dp[n][m]>prior.count||dp[n][m]===prior.count&&last-first<prior.last-prior.first)Object.assign(prior,{first,last,count:dp[n][m]});}
    else found.push({first,last,count:dp[n][m]});
  }
  const revision=mark.view==='revision'||mark.readingLayout==='quick';
  const inView=hit=>{const el=index.nodes[words[hit.first].start]?.parentElement;return revision?!el?.closest('[data-reading-full-only]'):!el?.closest(REVISION_TEXT);};
  const here=found.length>1||mark.view||mark.readingLayout?found.filter(inView):found;
  if(here.length!==1)return null;
  const start=words[here[0].first].start,end=words[here[0].last].end;
  if(!inSavedView(mark,index.nodes[end-1])||signature(mark.text)!==signature(index.s.slice(start,end)))return null;
  if(!HazzardChapterContent.isProseNode(index.nodes[start])||!HazzardChapterContent.isProseNode(index.nodes[end-1]))return null;
  return {start,end,relocated:true};
}
// Never replace stored words. A surviving passage must have one clear destination
// in this reading view or this question's own answer region. Weaker context can
// point to a section but cannot paint a selection.
function nearestSavedPassage(mark,index,answer=false){
  if(!index?.s||!mark.text)return null;
  const tokens=value=>wordRuns(value).map(m=>({word:m[0].toLowerCase(),at:m.index,end:m.index+m[0].length}));
  const quote=tokens(mark.text),near=tokens((mark.prefix||'')+' '+(mark.suffix||''));
  // A leading option letter followed by a full stop can be segmented as its own
  // sentence. Match the complete words across that break in the same option.
  if(answer&&quote.length>=3){
    const words=tokens(index.s),hits=[];
    for(let i=0;i<=words.length-quote.length;i++){
      if(!quote.every((t,j)=>t.word===words[i+j].word))continue;
      const start=words[i].at,end=words[i+quote.length-1].end;
      if(annotationFigures(index.s.slice(start,end))===annotationFigures(mark.text))hits.push({start,end,relocated:true});
    }
    if(hits.length===1)return hits[0];
  }
  const content=w=>w.length>2&&!/^(the|and|but|not|has|have|are|were|for|with|from|that|this|their|which|what|also|than|when|those|such|patients?|older|adults?)$/i.test(w);
  const terms=new Set(quote.map(t=>t.word).filter(content));
  const context=new Set(near.map(t=>t.word).filter(content));
  const revision=mark.view==='revision'||mark.readingLayout==='quick';
  if(!index.savedSentences){
    const groups=[];
    let block;
    for(let i=0;i<index.s.length;i++){
      if(i&&index.nodes[i]===index.nodes[i-1])continue;
      const el=index.nodes[i].parentElement;
      const next=el?.closest('p,li,td,th,summary,h1,h2,h3,h4,h5,figcaption')||el;
      if(block!==next){block=next;groups.push({block,at:i});}
    }
    index.savedSentences=groups.flatMap(({block,at},i)=>{
      const text=index.s.slice(at,groups[i+1]?.at??index.s.length);
      return sentences(text).map(s=>({block,at:at+s.start,words:tokens(s.text)})).filter(s=>s.words.length);
    });
  }
  const best={paint:null,place:null};
  const consider=(kind,hit)=>{
    const prior=best[kind];
    if(!prior||prior.score<hit.score)best[kind]=hit;
    else if(prior.score===hit.score&&prior.start!==hit.start&&(kind==='paint'||prior.block!==hit.block))prior.tied=true;
  };
  for(const {block,at,words} of index.savedSentences){
    if(!answer&&(!block||block.closest(revision?'[data-reading-full-only]':REVISION_TEXT)))continue;
    if(!answer&&block.closest('.section-sources,.reading-source-former,.study-source-cite'))continue;
    const shared=new Set(),neighbours=new Set();
    for(const t of words){
      if(terms.has(t.word))shared.add(t.word);
      if(context.has(t.word))neighbours.add(t.word);
    }
    if(shared.size<1||shared.size+neighbours.size<2)continue;
    let longest=0,first=-1,start=-1,end=-1,count=0;
    for(let a=0;a<quote.length;a++){
      for(let b=0;b<words.length;b++){
        if(words[b].word!==quote[a].word)continue;
        let n=1;
        while(a+n<quote.length&&b+n<words.length&&words[b+n].word===quote[a+n].word)n++;
        if(n>longest){longest=n;first=a;start=b;end=b+n;}
      }
    }
    if(start<0)continue;
    const score=4*shared.size+neighbours.size+longest;
    if(!answer&&shared.size>=2&&longest>=2&&(neighbours.size||longest>=3)&&
       [...new Set([...shared,...neighbours])].join('').length>=11){
      consider('place',{score,start:at+words[start].at,block});
    }
    if(quote.length<3||shared.size<2)continue;
    // Extend the best run inside this sentence. A match must preserve numbers
    // and qualifiers, with at most two intervening words per step.
    count=longest;
    for(let i=first-1;i>=0;i--){
      const k=words.slice(Math.max(0,start-3),start).findLastIndex(w=>w.word===quote[i].word);
      if(k>=0){start=Math.max(0,start-3)+k;count++;}
    }
    for(let i=first+longest;i<quote.length;i++){
      const k=words.slice(end,end+3).findIndex(w=>w.word===quote[i].word);
      if(k>=0){end+=k+1;count++;}
    }
    const exact=longest===quote.length;
    if(!exact&&(quote.length<5||shared.size<3||shared.size!==terms.size||
       count<Math.ceil(.7*quote.length)||!neighbours.size||end-start>Math.ceil(1.25*quote.length)))continue;
    const lo=at+words[start].at,hi=at+words[end-1].end;
    const current=index.s.slice(lo,hi);
    if(signature(mark.text)!==signature(current))continue;
    if(!exact&&words.slice(start,end).some(t=>content(t.word)&&!terms.has(t.word)))continue;
    consider('paint',{score:score+(exact?1000:0),start:lo,end:hi,block});
  }
  const hit=best.paint;
  if(hit&&!hit.tied)return {start:hit.start,end:hit.end,relocated:true};
  return best.place&&!best.place.tied?{near:best.place.start}:null;
}
function placeRange(id,m,ix,pieces){
  let resolved=resolveRangeInIndex(m,ix,reader.cid);
  if(!resolved)return {placed:false,relocated:false};
  let spans=wrapIndexRange(ix,resolved.start,resolved.end,id,m.colour,pieces);
  let fallbackNodes=null;
  if(!spans.length){
    const seen=new Set();
    for(let k=resolved.start;k<resolved.end;k++){
      if(!HazzardChapterContent.isProseNode(ix.nodes[k]))continue;
      const el=ix.nodes[k]?.parentElement?.closest?.('[data-marked],[data-unit]')||ix.nodes[k]?.parentElement;
      if(el&&!seen.has(el))seen.add(el);
    }
    if(!seen.size)return {placed:false,relocated:false};
    fallbackNodes=[...seen];
  }
  reader.rangeMarks.set(id,{...m,spans,...(fallbackNodes?{fallbackNodes}:{})});
  return {placed:true,relocated:!!resolved.relocated,start:resolved.start,end:resolved.end};
}
function unwrapRange(id){const r=reader.rangeMarks.get(id);if(!r)return;for(const sp of r.spans){const p=sp.parentNode;if(!p)continue;sp.replaceWith(...sp.childNodes);p.normalize()}reader.rangeMarks.delete(id)}
// Use the same normalized characters for creating and restoring a range.
function bookTextIndex(root=reader.copy){
  const ix=textIndex(root,n=>!n.parentElement.closest('.exam-page-badge'));
  const headings=[...root.querySelectorAll('h2,h3,h4')].filter(h=>!h.closest('[data-reader-metadata]:not([data-reader-metadata="cram-panel"])'));
  ix.sections=[];
  for(const heading of headings){
    const walker=HazzardChapterContent.proseWalker(heading);
    while(walker.nextNode()){
      const offset=ix.first.get(walker.currentNode);
      if(offset!==undefined){ix.sections.push({offset,heading});break;}
    }
  }
  return ix;
}
function bookOffsets(ix,range){
  function offset(start){
    const edge=range.cloneRange();edge.collapse(start);
    let lo=0,hi=ix.nodes.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(edge.comparePoint(ix.nodes[mid],ix.offs[mid])<0)lo=mid+1;else hi=mid;}
    return lo;
  }
  let start=offset(true),end=offset(false);
  while(start<end&&ix.s[start]===' ')start++;
  while(end>start&&ix.s[end-1]===' ')end--;
  return {start,end};
}
function rangeQuote(ix,start,end){
  if(end<=start||!HazzardChapterContent.isProseNode(ix.nodes[start])||!HazzardChapterContent.isProseNode(ix.nodes[end-1]))return null;
  return {bookText:true,text:ix.s.slice(start,end),prefix:ix.s.slice(Math.max(0,start-48),start),suffix:ix.s.slice(end,end+48)};
}
  return {registerUnits,textIndex,textIndexSteps,wrapIndexRange,bookContextScore,annotationText,resolveRangeInIndex,nearestSavedPassage,placeRange,unwrapRange,bookTextIndex,bookOffsets,rangeQuote};
};
