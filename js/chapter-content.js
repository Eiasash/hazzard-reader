/* The reader and search builder render the same canonical chapter files. */
window.HazzardChapterContent=(()=>{
// Prose decorators create HTML controls. Vector graphics, formulas and their
// source blocks own their own text and must never receive those controls.
const nonProseSelector='svg,math,pre,script,style,textarea,template';
function isProseNode(node){
  const el=node?.nodeType===1?node:node?.parentElement;
  return el?.namespaceURI==='http://www.w3.org/1999/xhtml'&&!el.closest(nonProseSelector);
}
function isProseRange(range){
  if(!isProseNode(range.startContainer)||!isProseNode(range.endContainer))return false;
  const ancestor=range.commonAncestorContainer;
  if(ancestor.nodeType!==1)return true;
  return !Array.from(ancestor.querySelectorAll(nonProseSelector)).some(el=>range.intersectsNode(el));
}
function proseWalker(root,filter){
  const eligible=root.nodeType===Node.DOCUMENT_FRAGMENT_NODE||root.nodeType===Node.DOCUMENT_NODE||isProseNode(root);
  return document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
    acceptNode(node){
      if(!eligible)return NodeFilter.FILTER_REJECT;
      if(node.nodeType===1){
        return node.namespaceURI==='http://www.w3.org/1999/xhtml'&&!node.matches(nonProseSelector)?NodeFilter.FILTER_SKIP:NodeFilter.FILTER_REJECT;
      }
      return filter?filter.acceptNode(node):NodeFilter.FILTER_ACCEPT;
    }
  });
}

// marked v12 mis-pairs some **bold** runs (e.g. "cm²**, … **>"), leaving literal ** on screen. Pre-convert simple one-line bold.
function prepareMarkdown(mdText){
  mdText=String(mdText||'').replace(/(?<![\\*])\*\*(?![\s*])([^*\n]*?\S)(?<![\\*])\*\*(?!\*)/g,'<strong>$1</strong>');
  return mdText.split('\n').map(line=>line.includes('<')&&line.includes('>')?line.replace(/(?<![\\*\w])\*(?![\s*])([^*\n]*?\S)(?<![\\*])\*(?!\*)/g,'<em>$1</em>'):line).join('\n');
}
function renderMarkdown(mdText,chapter,imageSizes={}){
  let html=marked.parse(prepareMarkdown(mdText));
  html=html.replace(/<table>/g,'<div class="table-wrap" tabindex="0" role="region" aria-label="Table" data-md="1"><table>');
  html=html.replace(/<\/table>/g,'</table></div>');
  html=html.replace(/<blockquote>\s*/g,'<div class="note">').replace(/\s*<\/blockquote>/g,'</div>');
  html=html.replace(/<p><img src="([^"\/]+\.(?:png|jpg|jpeg|gif|svg|webp))" alt="([^"]*)"><\/p>/g,(m,file,alt)=>`<figure><img src="chapters/${file}" alt="${alt}"><figcaption>${alt}</figcaption></figure>`);
  html=html.replace(/<img src="([^"\/]+\.(?:png|jpg|jpeg|gif|svg|webp))" alt="([^"]*)">/g,(m,file,alt)=>`<img src="chapters/${file}" alt="${alt}">`);
  const usedIds=new Set();
  html=html.replace(/<h([123])>([\s\S]*?)<\/h\1>/g,(m,level,inner)=>{
    const text=inner.replace(/<[^>]+>/g,'');
    let slug=text.toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'section';
    let unique=slug,i=2;while(usedIds.has(unique))unique=slug+'-'+(i++);usedIds.add(unique);
    return '<h'+level+' id="'+unique+'">'+inner+'</h'+level+'>';
  });
  html=html.replace(/<img\b[^>]*>/g,tag=>{
    const source=tag.match(/src="([^"]+)"/),dimensions=source&&imageSizes[source[1].split('/').pop()];
    return tag.slice(0,-1)+' loading="lazy" decoding="async"'+(dimensions?' width="'+dimensions[0]+'" height="'+dimensions[1]+'"':'')+'>';
  });
  return html;
}
function smoothPageMarkers(copy){
  for(const a of [...copy.querySelectorAll('a[id]')]){
    if(!/^p\d+$/.test(a.id))continue;
    let s=a.nextSibling;while(s&&s.nodeType===3&&!s.data.trim())s=s.nextSibling;
    const m=s&&s.nodeType===1&&s.tagName==='STRONG'&&s.textContent.trim().match(/^\[p\.\s*(\d+)\]$/);
    if(!m)continue;
    const flagNode=s.nextSibling,flag=flagNode?.textContent.match(/^\s*⟨2026[^⟩]*⟩/);
    if(flag){
      a.dataset.exam='2026';
      a.dataset.examAnnotation=flag[0].trim();
      if(flagNode.nodeType===3){const badge=document.createElement('span');badge.className='exam-page-badge';badge.textContent=flag[0].trim();flagNode.before(document.createTextNode(flag[0].match(/^\s*/)[0]),badge);flagNode.data=flagNode.data.slice(flag[0].length)}
    }
    s.remove();a.className='pg';a.dataset.page=m[1];a.dataset.readerMetadata='page';a.setAttribute('role','note');a.setAttribute('aria-label','Page '+m[1]);
  }
  const sentenceEnd=/[.!?]["”’)\]]*$/;
  for(const a of [...copy.querySelectorAll('a.pg')]){
    const p=a.parentElement;if(!p||p.tagName!=='P')continue;
    const pre=document.createRange();pre.setStart(p,0);pre.setEndBefore(a);if(pre.toString().trim())continue;
    const prev=p.previousElementSibling;
    if(!prev||prev.tagName!=='P'||prev.querySelector('img')||!prev.textContent.trim()||sentenceEnd.test(prev.textContent.trim()))continue;
    const post=document.createRange();post.setStartAfter(a);post.setEnd(p,p.childNodes.length);
    if(p.querySelector('img'))continue;
    const rest=post.toString().replace(/⟨[^⟩]*⟩/g,'').trim();
    if(rest){prev.append(' ',...p.childNodes);p.remove();continue}
    const next=p.nextElementSibling;
    if(!next||next.tagName!=='P'||next.querySelector('img'))continue;
    prev.append(' ',...p.childNodes,' ',...next.childNodes);p.remove();next.remove();
  }
}

 const searchText=node=>node.textContent.replace(/\s+/g,' ').trim();
 const mixedRuns=/(?:\p{Script=Latin}[\p{Script=Latin}\p{M}\d]*|(?:[<>≤≥±≈][ \t]*)?\d+(?:[.,/]\d+)*[%‰+]?)(?:(?:[ \t]*[–—−:&/’'<>≤≥±≈=→←↑↓↔+-][ \t]*|[ \t]+(?=\p{Script=Latin})|,[ \t]+(?=\p{Script=Latin}))[\p{Script=Latin}\d][\p{Script=Latin}\p{M}\d]*[%‰+]?)*/gu;
 // Display only: no space just inside a bracket ("( Rheumatoid arthritis )" shows "(Rheumatoid arthritis)"); the stored
 // text is unchanged. The one rule for question text (rich in js/mcq.js) and Hebrew blocks (isolateMixedText).
 const tidyBrackets=text=>String(text).replace(/\([ \t ]*([^()\n]*?\S)[ \t ]*\)/g,'($1)');
 // Clinical measurements, addresses and abbreviations must remain LTR
 // even when an abbreviation link or inline code splits the authored run.
 const clinicalRun=/(?:\[[A-Za-z]+(?:[ -][A-Za-z]+)*, [A-Z]{2,6}\]|https?:\/\/[^\s<>()]*[^\s<>().,;:]|[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[A-Za-z]{2,}|\b[A-Za-z][A-Za-z\d-]*(?:[ \t]+[A-Za-z][A-Za-z\d-]*)*[ \t]*[\[(][A-Za-z][A-Za-z\d&/.-]*[\])]|\b[A-Za-z][A-Za-z\d]*(?:[-–/&][A-Za-z\d]+)+\b|\b[A-Za-z]+\d+(?:[.,]\d+)*%|\b[A-Za-z][A-Za-z\d&./-]*(?:[ \t]+[IVX]+(?:[–-][IVX]+)?)?(?:[ \t]*(?:[<>=≤≥±]+[ \t]*[-−]?\d+(?:[.,/]\d+)*%?|[ \t]+\d+(?:[.,/]\d+)*%))|\d+(?:[.,]\d+)*[ \t]*±[ \t]*\d+(?:[.,]\d+)*|\b[A-Za-z]{2,}\s+[IVX]+(?:[–-][IVX]+)?\b|\b\d+[A-Za-z][A-Za-z\d]*\b)/gu;
 function isolateClinicalRuns(root){
   const leaves=[root,...root.querySelectorAll('p,li,td,th,h1,h2,h3,h4,h5,h6')].filter(b=>
     !b.querySelector('p,li,td,th,h1,h2,h3,h4,h5,h6')&&(b.closest?.('[dir=rtl]')||textDir(b.textContent)==='rtl'));
   for(const block of leaves){
     const walker=proseWalker(block),pieces=[];let text='';
     while(walker.nextNode()){
       const n=walker.currentNode;
       if(n.parentElement.closest('[hidden],button,[data-reader-metadata],.reading-source-former')){text+='\u0000';continue;}
       pieces.push([n,text.length]);text+=n.data;
     }
     for(const m of [...text.matchAll(clinicalRun)].reverse()){
       const a=pieces.findLast(([,offset])=>offset<=m.index),end=m.index+m[0].length,b=pieces.findLast(([,offset])=>offset<end);
       if(!a||!b||!a[0].isConnected&&!block.contains(a[0]))continue;
       if(a[0].parentElement.closest('.bidi-clinical')||b[0].parentElement.closest('.bidi-clinical'))continue;
       const start=m.index-a[1],stop=end-b[1];
       if(start<0||stop>b[0].length)continue;
       const range=document.createRange();range.setStart(a[0],start);range.setEnd(b[0],stop);
       for(const [edge,piece,offset] of [['start',a,start],['end',b,stop]]){
         let n=piece[0];if(edge==='start'?offset!==0:offset!==n.length)continue;
         while(n.parentNode!==block&&n.parentNode&&n===(edge==='start'?n.parentNode.firstChild:n.parentNode.lastChild))n=n.parentNode;
         if(n.parentNode){if(edge==='start')range.setStartBefore(n);else range.setEndAfter(n);}
       }
       if(!isProseRange(range))continue;
       const run=document.createElement('bdi');run.dir='ltr';run.className='bidi-clinical';
       run.append(range.extractContents());range.insertNode(run);
     }
   }
 }
 function isolateMixedText(root,{stem=false}={}){
   isolateClinicalRuns(root);
   const walker=proseWalker(root),nodes=[];
   while(walker.nextNode()){
     const node=walker.currentNode;
     if(node.parentElement.closest('bdi,[data-bidi-edge],code')||node.parentElement.closest('[dir]')?.dir==='ltr'
         ||!node.parentElement.closest('[dir=rtl]'))continue;
     nodes.push(node);
   }
   for(const node of nodes){
     const tidy=tidyBrackets(node.data);if(tidy!==node.data)node.data=tidy;
     const fragment=document.createDocumentFragment();let at=0;
     for(const match of node.data.matchAll(mixedRuns)){
       const end=match.index+match[0].length;
       const questionMark='';
       const run=document.createElement('bdi');run.dir='ltr';run.textContent=match[0]+questionMark;
       fragment.append(node.data.slice(at,match.index),run);at=end+questionMark.length;
     }
     if(at){fragment.append(node.data.slice(at));node.replaceWith(fragment);}
   }
   // Treat a parenthesized comparison as one unit with the English name in
   // front of it. The comparator itself still reads right to left.
    const comparisons=/^[ \t]*\(\s*(?:(?:[A-Za-z][A-Za-z\d -]*?)\s+(?:\u05de\u05e2\u05dc|\u05de\u05ea\u05d7\u05ea|\u05e2\u05d3)\s+\d+(?:[.,]\d+)?|[A-Za-z][A-Za-z0-9 \t,./+'’-]*)\s*\)/u;
   for(const term of root.querySelectorAll('bdi[dir=ltr],[data-bidi-edge=both]')){
     if(!term.closest('[dir=rtl]'))continue;
     if(/^\d[\d.,/%‰+\s–—−-]*$/u.test(term.textContent)){
       const prior=term.previousSibling;
       const sign=prior?.nodeType===Node.TEXT_NODE&&prior.data.match(/[<>≤≥±≈][ \t]*$/u);
       if(sign)term.prepend(prior.splitText(sign.index));
       term.classList.add('bidi-number');
     }
     const next=term.nextSibling;
     if(next?.nodeType!==Node.TEXT_NODE||!/^[ \t]*\(/.test(next.data)||!/[A-Za-z]/.test(term.textContent)||
         term.closest('.bidi-comparison'))continue;
     const siblings=[];
     for(let n=next;n&&siblings.length<8;n=n.nextSibling){
       if(n.nodeType!==Node.TEXT_NODE&&!n.matches('bdi,[data-bidi-edge]'))break;
       siblings.push(n);
     }
     const comparison=siblings.map(n=>n.textContent).join('').match(comparisons)?.[0];
     if(!comparison)continue;
     let end=comparison.length;
     for(const node of siblings){
       if(end>node.textContent.length){end-=node.textContent.length;continue;}
       const range=document.createRange();range.setStartBefore(term);
       if(end===node.textContent.length)range.setEndAfter(node);
       else if(node.nodeType===Node.TEXT_NODE)range.setEnd(node,end);
       else break;
       const group=document.createElement('bdi');group.dir='ltr';group.className='bidi-comparison';
       group.append(range.extractContents());range.insertNode(group);break;
     }
   }
 }
// Visual paragraph boundaries preserve the original prose and mark offsets.
function insertReadableBreak(block,pieces,offset,kind='paragraph'){
  const text=pieces.map(item=>item.node.data).join('');
  if(kind==='paragraph'&&!readableBoundaries(text)(offset))return;
  const piece=pieces.findLast(item=>item.start<=offset);
  if(!piece||offset-piece.start>=piece.node.length)return;
  const {node,start}=piece;
  let edge=offset===start?node:node.splitText(offset-start);
  while(edge.parentNode!==block&&!edge.previousSibling)edge=edge.parentNode;
  const gap=document.createElement('span');
  gap.className='reading-paragraph-break';gap.dataset.readingBreak=kind;
  gap.dataset.readerMetadata='paragraph-break';gap.setAttribute('aria-hidden','true');edge.before(gap);
}
const proseAbbreviation=/(?:\b(?:vs|e\.g|i\.e|dr|mr|mrs|prof|fig|pp?|rt|lt|et al|cf|approx|no|ref|vol|dept|st|incl)\.|\b\p{Lu}\.)["”’)\]]*$/iu;
let readableCanvas;
function readableLineCount(block){
  const style=getComputedStyle(block),table=!!block.closest('table');
  const scale=parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--fs'))||1;
  const size=table?13:(parseFloat(style.fontSize)||16)/scale;
  const width=Math.min(328,block.clientWidth||328);
  const context=(readableCanvas||=document.createElement('canvas')).getContext('2d');
  context.font=(style.fontWeight||400)+' '+size+'px '+(style.fontFamily||'sans-serif');
  return text=>{
    let lines=1,line=0;
    for(const word of text.trim().split(/\s+/u)){
      const w=context.measureText((line?' ':'')+word).width;
      if(line&&line+w>width){lines++;line=context.measureText(word).width;}
      else line+=w;
    }
    return lines;
  };
}
// A break is valid only between complete visible clauses. Track balanced
// brackets and quotations on the complete block, including around hidden cites.
function readableBoundaries(text){
  const stack=[],safe=new Set(),close={'(':')','[':']','{':'}','“':'”','‘':'’','«':'»','"':'"',"'" : "'"};
  for(let i=0;i<text.length;i++){
    if(!stack.length)safe.add(i);
    const c=text[i],before=text[i-1]||'',after=text[i+1]||'';
    if(/['"’‘]/u.test(c)&&/[\p{L}\p{N}]/u.test(before)&&/[\p{L}\p{N}]/u.test(after))continue;
    if(stack.at(-1)===c){stack.pop();continue;}
    if(Object.hasOwn(close,c)){
      if(/['"‘]/u.test(c)&&/[\p{L}\p{N}]/u.test(before))continue;
      stack.push(close[c]);
    }
  }
  return at=>safe.has(at)&&!/^[\p{Ll}\p{Pe}\p{Pf}.,;:!?…]/u.test(text.slice(at).trimStart());
}
function readableCuts(text,lines,limit,book,safe=readableBoundaries(text)){
  const cuts=[];
  const sentences=window.HazzardHighlighter?.sentences;
  // A new paragraph names its subject: it never opens with a word that points back.
  const pointsBack=/^["“(\s]*(?:It|Its|This|These|Those|They|Their|Them|Such|However|Therefore|Thus|Then|Also|Similarly|Likewise|In (?:addition|fact|contrast|turn|this|these|such|either)|The (?:majority|former|latter|same)|Both|Each of|Neither|Moreover|Furthermore|Nevertheless|Nonetheless|Additionally|Consequently|For (?:example|instance))\b/u;
  const words=part=>part.trim().split(/\s+/u).length;
  function split(part,offset){
    const total=lines(part);if(total<=limit)return;
    const ranges=sentences?.(part)||[...new Intl.Segmenter(undefined,{granularity:'sentence'}).segment(part)].map(s=>({text:s.segment,start:s.index}));
    let candidates=[];
    for(let i=0;i<ranges.length-1;i++){
      const sentence=ranges[i],next=ranges[i+1],start=next.text.search(/\S/u);
      if(start<0||proseAbbreviation.test(sentence.text.trimEnd()))continue;
      if(safe(offset+next.start+start))candidates.push(next.start+start);
    }
    if(book&&!candidates.some(at=>lines(part.slice(0,at))>=2&&lines(part.slice(at))>=2)){
      candidates=[...part.matchAll(/;\s+(?=\S)/gu)].map(m=>m.index+m[0].length).filter(at=>safe(offset+at));
    }
    candidates=candidates.filter(at=>lines(part.slice(0,at))>=2&&lines(part.slice(at))>=2&&
      words(part.slice(0,at))>=12&&words(part.slice(at))>=12&&!pointsBack.test(part.slice(at)));
    if(!candidates.length)return;
    const at=candidates.reduce((best,n)=>Math.abs(lines(part.slice(0,n))-total/2)<Math.abs(lines(part.slice(0,best))-total/2)?n:best);
    cuts.push(offset+at);split(part.slice(0,at),offset);split(part.slice(at),offset+at);
  }
  split(text,0);return cuts;
}
function displayMathSigns(root){
  const walker=proseWalker(root),nodes=[];
  while(walker.nextNode()){
    const n=walker.currentNode;
    if(/->|10\^[+-]?\d+/.test(n.data)&&!n.parentElement.closest('[hidden],[data-reader-metadata],.reader-symbol,.reading-source-former,a[href]'))nodes.push(n);
  }
  const raised=Object.fromEntries([...'-+0123456789'].map((c,i)=>[c,'⁻⁺⁰¹²³⁴⁵⁶⁷⁸⁹'[i]]));
  for(const node of nodes)for(const match of [...node.data.matchAll(/->|10\^([+-]?\d+)/g)].reverse()){
    const end=match.index+match[0].length;if(end<node.length)node.splitText(end);
    const original=match.index?node.splitText(match.index):node,wrap=document.createElement('span'),hidden=document.createElement('span');
    wrap.className='reader-symbol';wrap.dataset.shown=match[0]==='->'?'→':'10'+[...match[1]].map(c=>raised[c]).join('');
    hidden.className='reader-symbol-original';original.before(wrap);hidden.append(original);wrap.append(hidden);
  }
}
// An ordered instruction can open with a short action or condition.
// Keep explicit emphasis, including any dose or warning later in the step.
function stepLeads(root){
  if(!root.matches('.study-page'))return;
  for(const item of root.querySelectorAll('ol > li')){
    if(item.closest('table,.study-test,[data-reader-metadata],.reading-past-list')||item.querySelector('.step-lead'))continue;
    const body=item.querySelector(':scope > p:first-child')||item;
    const walk=proseWalker(body);
    let node;
    while((node=walk.nextNode())&&!node.data.trim()){}
    if(!node||node.parentElement.closest('strong,b,a,button,[data-reader-metadata]'))continue;
    // A complete phrase, never a word count or the width of the screen.
    const lead=node.data.match(/^\s*((?:[A-Z][^.!?:,\n]{2,68}?)(?:[.!?:](?=\s|$)|(?=,\s|\s+because\s)))/u);
    // "Mr." and "vs." end no sentence.
    if(!lead||lead[1].trim().split(/\s+/).length<2||proseAbbreviation.test(lead[1].trim()))continue;
    // A comma inside a bracket, or between things of one list, does not end the action: "Stop anticholinergics, opioids and ...".
    if(!/[.!?:]\s*$/.test(lead[0])&&/^,/.test(node.data.slice(lead[0].length))&&
       ((lead[1].match(/\(/g)||[]).length>(lead[1].match(/\)/g)||[]).length||/^,\s+(?:[^,.;:()]{1,40},\s+)*(?:and|or)\s/.test(node.data.slice(lead[0].length))))continue;
    // Leave a pure inventory of short findings at normal weight.
    if(lead[0].length===node.length&&!node.nextSibling&&
       ![...item.parentElement.children].some(li=>li.querySelector('ul,ol,strong:not(.step-lead)')||
           /^(?:If|When|After|Before|Ask|Avoid|Check|Give|Take|Stop|Treat|Use|Write)\b/.test(li.textContent.trim())))continue;
    if(lead[0].length<node.length)node.splitText(lead[0].length);
    const label=document.createElement('strong');label.className='step-lead';
    node.before(label);label.append(node);
  }
}
// An empty line typed as <br><br> is twice as high as the gap between two paragraphs. It gets the gap of all
// others; the line breaks stay in the page, so that copied text and marks read as before.
function evenTypedGaps(root){
  for(const first of root.querySelectorAll('br')){
    const second=first.nextSibling;
    if(second?.nodeName!=='BR'||first.hidden||first.closest('table,figure'))continue;
    const gap=document.createElement('span');
    gap.className='reading-paragraph-break';gap.dataset.readingBreak='typed';
    gap.dataset.readerMetadata='paragraph-break';gap.setAttribute('aria-hidden','true');
    first.before(gap);first.hidden=second.hidden=true;
  }
}
function layOutReadableBlocks(root,{book=false}={}){
  if(!root)return;
  if(!book)evenTypedGaps(root);
  displayMathSigns(root);
  if(!book)stepLeads(root);
  const selector='p,li,.cell-value,.cell-line,.mcq-option-rationale,.study-current-practice,.mistake-trap,.reader-guidance,.table-shared-text';
  const excluded='[hidden],[data-reader-metadata],.reading-source-former,.reading-tested-former,.source-aside,.mcq-stem,.mcq-options,.chapter-sources,.reading-sources,.read-exam-source,summary,figure,.study-source-note,.meta';
  for(const block of root.querySelectorAll(selector)){
    if(block.closest(excluded)||block.textContent.length<35||[...block.querySelectorAll('img,svg')].some(icon=>!icon.closest('.trap-label')))continue;
    const pieces=[],walker=proseWalker(block);let text='';
    while(walker.nextNode()){
      const node=walker.currentNode;if(node.parentElement.closest('[data-reader-metadata],[hidden],.reading-source-former,.reading-tested-former,.source-aside'))continue;
      pieces.push({node,start:text.length});text+=node.data;
    }
    const edges=new Set([0,text.length]),gaps=new Map();
    for(const gap of block.querySelectorAll('.reading-paragraph-break,br')){
      const following=pieces.find(({node})=>gap.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING);
      if(following){edges.add(following.start);gaps.set(following.start,gap);}
    }
    for(let i=1;i<pieces.length;i++)if(pieces[i].node.parentElement.closest('.reading-ordinal-point')!==pieces[i-1].node.parentElement.closest('.reading-ordinal-point'))edges.add(pieces[i].start);
    const cuts=new Map(),safe=readableBoundaries(text);
    // A series inside a cell, (1) (2) (3), (a) (b) (c) or 1 = 2 = 3 =, has a line for each, with its "or" and "and".
    // So do four points or more in one long bullet of a Study page (the six safeguards).
    if((block.closest('table')||!book&&block.matches('li')&&text.length>500&&/\(4\)/.test(text))&&!block.querySelector('.cell-line,p,li'))for(const [series,place] of [
      [/(?:^|\s)(?:(?:and|or|AND|OR)\s+)?\(([1-9]\d?)\)\s*(?=\S)/g,i=>String(i+1)],
      [/(?:^|\s)(?:(?:and|or)\s+)?\(([a-z])\)\s*(?=\S)/g,i=>'abcdefghijklmnopqrstuvwxyz'[i]],
      [/[:;]\s+(\d)(?=\s=\s)/g,i=>String(i+1)]]){
      const points=[...text.matchAll(series)];
      // Two choices joined by OR are a series as well: (1) ..., OR (2) ...
      if(points.length<(points.length===2&&/\bor\s/i.test(points[1][0])&&/[:;]\s*$|\bof\s*$/.test(text.slice(0,points[0].index))?2:3)||points.some((m,i)=>m[1]!==place(i)))continue;
      const scores=!points.some(m=>/^[↑↓]/.test(text.slice(m.index+m[0].length)))&&points[0][0].includes('(1)')&&!points.some(m=>/\bor\s/i.test(m[0]))&&!!text.slice(0,points[0].index).trim()&&!/[:;,.]$/.test(text.slice(0,points[0].index).trim());
      for(const [i,m] of points.entries()){
        // The word before the first point belongs to the sentence that opens the series.
        const sign=m.index+Math.max(m[0].indexOf('('),m[0].search(/[^\s:;]/)),at=scores?m.index+m[0].length:i?m.index+m[0].search(/[^\s:;]/):sign,mark=scores?at:sign;
        if(gaps.get(at)?.dataset.readingBreak)gaps.get(at).dataset.readingBreak='point';
        if(at&&at<text.length&&!edges.has(at)&&safe(mark)){edges.add(at);cuts.set(at,'point');}
      }
    }
    if(!book&&block.dir==='rtl'&&block.matches('.study-page p')&&text.length>240){
      for(const {node,start} of pieces){
        if(!start||edges.has(start)||!node.parentElement.closest('strong')||!/[.;:]\s+$/u.test(text.slice(0,start))||!safe(start))continue;
        edges.add(start);cuts.set(start,'paragraph');
      }
    }
    // Label transitions remain part of their original passage and mark.
    if(!book&&block.closest('.study-current-practice,.reader-guidance')&&!block.querySelector('p,li,.reader-guidance')){
      for(const part of text.matchAll(/(?:^|[.!?;]\s+)(?:Exam|Now|In Israel|לבחינה|כיום|בישראל):/giu)){
        const at=part.index+part[0].search(/[\p{L}]/u);
        if(at&&!edges.has(at)&&text.slice(0,at).trim()&&safe(at)){edges.add(at);cuts.set(at,'paragraph');}
      }
    }
    // The reason of a choice and the Exam trap are read one thought at a time.
    const answer=!!block.closest('.mcq-explanation')&&block.matches('.mcq-option-rationale,.mistake-trap');
    const bounds=[...edges].sort((a,b)=>a-b),lines=readableLineCount(block);
    for(let i=1;i<bounds.length;i++){
      const start=bounds[i-1],end=bounds[i];
      for(const at of readableCuts(text.slice(start,end),lines,book?12:answer?4:8,book,at=>safe(start+at)))if(!cuts.has(start+at))cuts.set(start+at,'paragraph');
    }
    for(const [at,kind] of [...cuts].sort((a,b)=>b[0]-a[0]))insertReadableBreak(block,pieces,at,kind);
  }
}
const COMP_STOP_WORDS=new Set([
  'the','and','for','with','that','this','from','are','was','were','have','has','had','not','but','can','may','will','been','being',
  'into','than','then','when','where','which','who','whom','whose','what','why','how','all','any','both','each','more','most','other',
  'some','such','only','same','also','very','over','under','between','after','before','during','without','within','about','above',
  'below','through','against','among','because','while','since','until','unless','though','although','however','therefore',
  'patient','patients','older','adult','adults','person','persons','people','individual','individuals','clinical','study','studies',
  'risk','disease','diseases','disorder','disorders','treatment','therapy','management','hazzard','chapter','page','pages'
]);
const compStem=w=>w.length<5?w:w.replace(/(?:ies|ied)$/,'y').replace(/(?:ing|ed|es|s|ly|tion|ment|ness)$/,'');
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

// A printed page may contain several unrelated sections. Search only between
// its two markers, with the same words and figures used by the desktop preview.
function pagePassage(root,page,card,unit){
  const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT);
  walk.currentNode=page;
  const blocks=new Map();
  while(walk.nextNode()){
    const n=walk.currentNode;
    if(n.matches('a.pg[data-page]'))break;
    if(!n.matches('[data-unit],figure,.reading-table-frame,table')||
       n.closest('[hidden],[data-reader-metadata],.read-references,.chapter-nav,.reading-source-former'))continue;
    const block=n.closest('tr')||n.closest('p,li,h1,h2,h3,h4')||n;
    if(card&&block.matches('table,.reading-table-frame:has(table)'))continue;
    if(!blocks.has(block))blocks.set(block,n);
    if(!card)break;
  }
  const first=blocks.values().next().value||page;
  if(!card)return first;
  const end=walk.currentNode.matches('a.pg')?walk.currentNode:null;
  const inside=unit&&(page.compareDocumentPosition(unit)&Node.DOCUMENT_POSITION_FOLLOWING)&&
    (!end||(unit.compareDocumentPosition(end)&Node.DOCUMENT_POSITION_FOLLOWING));
  return bestCardBlock(blocks,card,inside?unit:null,page,end)||(inside?unit:first);
}
function bestCardBlock(blocks,card,unit,page,end){
  const prompt=extractCompanionTokens(card.front,true),answer=extractCompanionTokens(card.back,true);
  const lead=extractCompanionTokens(card.back.split(/[.;]/)[0],true);
  let best=null,score=0;
  for(const [block,start] of blocks){
    // Do not use the other half of a paragraph spanning a print boundary.
    const text=document.createRange();text.selectNodeContents(block);
    if(page&&block.contains(page))text.setStartAfter(page);
    if(end&&block.contains(end))text.setEndBefore(end);
    const fragment=text.cloneContents();
    for(const meta of fragment.querySelectorAll('[data-reader-metadata],button,.reading-source-former'))meta.remove();
    for(const cell of fragment.querySelectorAll('td,th,br'))cell.after(' ');
    const words=fragment.textContent,tokens=extractCompanionTokens(words);
    const match=query=>scoreCompanionCandidate(words,tokens,query,[]);
    const front=match(prompt),back=match(answer);
    if(front+back<8||(!front&&back<12))continue;
    const original=unit&&block.contains(unit);
    // In a comparison table, discriminating terms on the front can name
    // both choices. Match the lead of the answer as well as the question.
    const rank=front*2+back+match(lead)+(original?1:0);
    if(rank>score){score=rank;best=original?unit:start;}
  }
  return best;
}
function passageTarget(root,anchor,card=null){
  if(!anchor)return null;
  const byId=id=>root.querySelector('#'+CSS.escape(id));
  // Published unit links work even if this reader never highlighted the unit.
  // Personal marks have their own saved quote and are resolved before this.
  const unit=card&&/^hl-u\d+$/.test(anchor)?root.querySelector('[data-unit="'+anchor.slice(3)+'"]'):null;
  if(card?.studyReference&&root.dataset.chapterId===card.chapter+'s'&&!byId(anchor)){
    if(unit)return unit;
    // The edition of a study reference matters. Never infer a missing
    // locator from a similar drug, condition or year elsewhere in Summary.
    const label=card.studyReference.label.toLowerCase();
    return searchBlocks(root,true).find(n=>!n.closest('[hidden],.study-test,.reading-sources,.reading-source-former,.section-sources,[data-reading-quick-only]')&&searchText(n).toLowerCase().includes(label))||null;
  }
  if(card&&/^hl-u\d+$/.test(anchor)){
    const page=card.page&&byId('p'+card.page);
    return page?pagePassage(root,page,card,unit):unit;
  }
  let target=byId(anchor);
  if(!target&&/^book-(?:table|figure)-\d+-\d+[a-z]$/i.test(anchor))target=byId(anchor.slice(0,-1));
  if(!target&&/^book-(?:table|figure)-\d+-\d+$/i.test(anchor))target=byId(anchor+'a');
  if(!target&&anchor.startsWith('exam-')){
    const page=anchor.match(/(?:^|-)p(\d+)(?:-|$)/);
    if(page)target=byId('p'+page[1]);
  }
  if(!target)return null;
  if(target.matches('a.pg'))return pagePassage(root,target,card);
  if(target.matches('.law-lesson'))return target.querySelector('h2')||target;
  if(target.matches('span[id]:empty,[data-reader-metadata="exam"],[data-reader-metadata="navigation"],[data-reader-metadata="alias"],.exam-passage-target')&&!target.textContent.trim()){
    const parent=target.closest('[data-unit],figure,td,th');
    if(parent)return parent;
    if(target.previousElementSibling?.matches('a.pg'))return pagePassage(root,target.previousElementSibling,card);
    const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT);
    walk.currentNode=target;
    while(walk.nextNode()){
      const node=walk.currentNode;
      if(node.matches('a.pg'))break;
      if(node.matches('[data-unit],figure,table')&&!node.closest('[data-reader-metadata],[hidden]'))return node;
    }
  }
  return target;
}
const editorial=/^(?:status\b|source and method\b|checked against the book\b|fast build\b|\d{4} exam\b|terminology\.|clinical scope\.|reading guide\.|P005\b|(?:not cited|cited) in the \d{4}|excluded from the IMA\b|official questions linked to this chapter\b|(?:three|six) past[- ]exam questions\b|six past questions\b|September \d{4} Q\d+ cites\b)/i;
// Only list search hits the reader can show. The index is also used by
// older releases and includes build notes and superseded exam links.
function searchableHit(text,kind){
  if(kind==='link'||editorial.test(text))return false;
  if(kind==='heading'&&/^(?:further reading|test yourself)$/i.test(text))return false;
  if(kind==='table'&&/^Hazzard$/i.test(text))return false;
  return !/^(?:Asked\s+\d+\s*[×x]|(?:No )?Past-exam questions (?:are |linked )|The \w+ \w+ \d{4} questions are linked at chapter level|(?:[A-Z][a-z]+ )?20\d\d (?:Basic )?Q\d+ [—–])/i.test(text);
}
// Bibliography entries move into the final Sources fold. Its original
// paragraphs and links are still searchable after that move.
const searchMetadata='[data-reader-metadata]:not([data-reader-metadata="cram-panel"],[data-reader-metadata="chapter-sources"])';
function searchBlocks(root,allModes=false){
  return [...root.querySelectorAll('h1,h2,h3,h4,p,li,td,th,caption,figcaption,summary,.chapter-sources>div>a')].filter(n=>
    (allModes||!window.HazzardRevisionFocus?.hides(n))&&!n.closest(searchMetadata)&&
    !n.querySelector('p,li,td,th,details,h1,h2,h3,h4')&&searchText(n));
}
// Only build-listed nodes are visited. Personal markup and user gestures never trigger a bidi scan.
function prepareChapterText(article,id,layout){
  applyLayout(article,layout);
  if(/s$/.test(id)||id==='law')for(const block of article.querySelectorAll('p[dir=rtl],li[dir=rtl]'))formatHebrewReferences(block);
  if(article.querySelector('[dir=rtl]'))isolateMixedText(article);
  const walker=proseWalker(article),nodes=[];
  while(walker.nextNode())if(!walker.currentNode.parentElement.closest('[dir=rtl],bdi,[data-reader-metadata]'))nodes.push(walker.currentNode);
  for(const node of nodes){
    const section='\u00a7{1,2}\\s*\\d+[\u05d0-\u05ea]{0,3}(?:\\((?:\\d+|[\u05d0-\u05ea]{1,3})\\))*';
    const matches=[...node.data.matchAll(new RegExp(section+'(?:[–—-]'+section.replace('\u00a7{1,2}','')+')?|\\([^()\\n\u00a7]*[\u0590-\u05ff][^()\\n\u00a7]*\\)','gu'))].filter(m=>/[\u0590-\u05ff]/u.test(m[0]));
    for(const m of matches.reverse()){
      let tail=node;
      if(m.index+m[0].length<node.length)node.splitText(m.index+m[0].length);
      if(m.index)tail=node.splitText(m.index);
      const isolate=document.createElement('bdi');isolate.dir='rtl';tail.before(isolate);
      const prefix=/^§+/.exec(tail.data);
      if(prefix){const digits=tail.splitText(prefix[0].length);isolate.before(tail);isolate.append(digits);}
      else isolate.append(tail);
    }
  }
}
function applyLayout(article,layout){
  if(!layout)return;
  const at=path=>path.reduce((node,index)=>node?.childNodes[index],article);
  const runs=layout.runs.map(([path,key,markup])=>[at(path),key,markup]);
  for(const [path,tag] of layout.dir){const el=at(path);if(el?.tagName===tag&&isProseNode(el)){el.dir='rtl';el.lang='he';}}
  const fragment=document.createElement('template');
  for(const [node,key,markup] of runs){
    if(node?.nodeType!==Node.TEXT_NODE||!isProseNode(node)||HazzardTextKey(node.data)!==key)continue;
    fragment.innerHTML=markup;
    // The enclosing parentheses of a Latin-only phrase read with that phrase.
    for(const run of fragment.content.querySelectorAll('[data-bidi-edge="both"]')){
      const left=run.previousSibling,right=run.nextSibling;
      if(left?.nodeType!==3||right?.nodeType!==3||!left.data.endsWith('(')||!right.data.startsWith(')')||!/[A-Za-z]|\d{1,2}[./]\d{1,2}[./]\d{2,4}/.test(run.textContent))continue;
      left.deleteData(left.length-1,1);right.deleteData(0,1);run.prepend('(');run.append(')');
    }
    node.replaceWith(fragment.content);
  }
}
// Isolate the Hebrew label with its number, including when a link supplies the number.
function formatHebrewReferences(block,sourceLine=false){
  if(!isProseNode(block))return;
  isolateClinicalRuns(block);
  const number=String.raw`(?:(?<![A-Za-z\u05d0-\u05ea\d])[+−])?\d+(?:,\d{3})*(?:[./]\d+(?:,\d{3})*)*[%‰]?(?:[–—־-]\d+(?:,\d{3})*(?:[./]\d+(?:,\d{3})*)*[%‰]?)*\+?`;
  const label=String.raw`(?:סעיפ(?:ים|י)?|סעיף|נוהל|חוזר|עמוד(?:ים)?|עמ[׳']|מיום|פרק)`;
  const subclause=String.raw`\((?:\d+|[א-ת]{1,3})\)`;
  const locator=label+'[ \\t]+(?:'+number+'(?:[א-ת]{0,2}(?:'+subclause+')*)?|[א-ת](?=[ ,.;]|$))';
  // Source lists also group the enclosing citation, including nested legal subclauses.
  const aside=sourceLine?/(?<![\p{L}\d])\((?:[^()\n]|\([^()\n]*\))*\)/u.source+'|':'';
  const pattern=new RegExp(aside+locator+'(?:,[ \\t]*'+locator+')*','gu');
  const source=block.textContent;
  for(const hit of [...source.matchAll(pattern)].reverse()){
    const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
    let offset=0,first,last;const end=hit.index+hit[0].length;
    while(walker.nextNode()){
      const node=walker.currentNode,after=offset+node.length;
      if(!first&&hit.index>=offset&&hit.index<after)first=[node,hit.index-offset];
      if(end>offset&&end<=after){last=[node,end-offset];break;}
      offset=after;
    }
    if(!first||!last||first[0].parentElement.closest('.he-locator'))continue;
    // Keep the label inside a single citation. Lifting one end past its link
    // would turn the unwrapped remainder into a second keyboard stop.
    const link=first[0].parentElement.closest('a[href]');
    const insideLink=link&&block.contains(link)&&link.contains(last[0]);
    const boundary=insideLink?link:block;
    const range=document.createRange();range.setStart(...first);range.setEnd(...last);
    for(let edge of ['start','end']){
      let node=edge==='start'?first[0]:last[0];
      if(edge==='start'?first[1]!==0:last[1]!==node.length)continue;
      while(node.parentNode!==boundary&&node===(edge==='start'?node.parentNode.firstChild:node.parentNode.lastChild))node=node.parentNode;
      if(edge==='start')range.setStartBefore(node);else range.setEndAfter(node);
    }
    // A range between two sources may cover only the tail of the first.
    // Preserve both destinations instead of splitting either citation.
    if(!insideLink&&[range.startContainer,range.endContainer].some(node=>
      (node.nodeType===3?node.parentElement:node).closest('a[href]')))continue;
    if(!isProseRange(range))continue;
    const group=document.createElement('bdi'),parenthesis=hit[0].startsWith('(');
    // A legal section number reads from the right, as its Hebrew list does.
    group.dir=/^\(\s*\u00a7/u.test(hit[0])&&block.closest('[dir]')?.dir==='rtl'?'rtl':textDir(hit[0]);
    if(group.dir==='rtl')group.lang='he';
    group.className=parenthesis?'source-aside':'he-locator';
    group.append(range.extractContents());range.insertNode(group);
    const nums=proseWalker(group),nodes=[];
    while(nums.nextNode())if(!nums.currentNode.parentElement.closest('bdi[dir=ltr],[data-bidi-edge=both]'))nodes.push(nums.currentNode);
    for(const node of nodes){
      const frag=document.createDocumentFragment();let last=0;
      for(const m of node.data.matchAll(new RegExp(number,'gu'))){
        const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.textContent=m[0];frag.append(node.data.slice(last,m.index),bdi);last=m.index+m[0].length;
      }
      if(last){frag.append(node.data.slice(last));node.replaceWith(frag);}
    }
  }
  // Isolate section-symbol citations (§15(א), §§45-47, 51(א)(4)) and dotted dates/domains in RTL text.
  const sub=String.raw`\((?:\d+|[א-ת]{1,3})\)`;
  const sec=String.raw`\d+[א-ת]{0,3}(?:`+sub+String.raw`)*`;
  const secPattern=new RegExp(String.raw`\u00a7{1,2}[ \t]*`+sec+String.raw`(?:[ \t]*[,/–—-][ \t]*(?:`+sec+String.raw`|`+sub+String.raw`))*|\b\d{1,2}\.\d{1,2}\.\d{2,4}\b|\b(?<!\d,)[a-zA-Z0-9-]+(?:,\d{3})*(?:\.[a-zA-Z0-9-]+)+\b`,'gu');
  const tw=proseWalker(block),secNodes=[];
  while(tw.nextNode()){
    const n=tw.currentNode;
    if(!n.parentElement.closest('bdi[dir=ltr],[data-bidi-edge=both],script,style')&&/[\u00a7.]/.test(n.data))secNodes.push(n);
  }
  for(const node of secNodes){
    const frag=document.createDocumentFragment();let last=0;
    for(const m of node.data.matchAll(secPattern)){
      // A plain decimal stays in the line with its own signs (13.3%, ≥6.5%), as a whole number does.
      if(/^\d[\d,]*\.\d+(?:-\d[\d,]*\.\d+)?$/.test(m[0]))continue;
      const bdi=document.createElement('bdi');bdi.dir=m[0].startsWith('§')&&/[א-ת]/u.test(m[0])?'rtl':'ltr';bdi.textContent=m[0];
      frag.append(node.data.slice(last,m.index),bdi);last=m.index+m[0].length;
    }
    if(last){frag.append(node.data.slice(last));node.replaceWith(frag);}
  }
}
// A mixed source list can have both English and Hebrew entries. Group
// parenthetical locators before the reader registers their highlight units.
function isolateSectionNumbers(item){
  const walker=proseWalker(item),nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes)for(const hit of [...node.data.matchAll(/(?:§{1,2}\s*)?\d+[\u05d0-\u05ea]{1,3}(?:[–—-]\d+[\u05d0-\u05ea]{1,3})?/gu)].reverse()){
    if(hit.index+hit[0].length<node.length)node.splitText(hit.index+hit[0].length);
    const part=hit.index?node.splitText(hit.index):node,group=document.createElement('bdi');
    group.dir='rtl';part.before(group);group.append(part);
  }
}
function formatSourceItem(item){
  if(!/[\u05d0-\u05ea]/u.test(item.textContent)&&!item.closest('[dir=rtl]'))return;
  item.dir=textDir(item.textContent);
  if(item.dir!=='rtl')isolateSectionNumbers(item);
  formatHebrewReferences(item,true);
  if(item.dir!=='rtl')return;
  // In a Hebrew line a range reads from the left (6–8), and an English remark is one piece.
  const walker=proseWalker(item),nodes=[];
  while(walker.nextNode())if(!walker.currentNode.parentElement.closest('bdi[dir=ltr],[data-bidi-edge=both]'))nodes.push(walker.currentNode);
  for(const node of nodes){
    const frag=document.createDocumentFragment();let last=0;
    for(const m of node.data.matchAll(/\(?not from Hazzard\)?|\d+(?:[–—-]\d+)+/g)){
      const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.textContent=m[0];if(/^\(?not/.test(m[0]))bdi.className='source-remark';frag.append(node.data.slice(last,m.index),bdi);last=m.index+m[0].length;
    }
    if(last){frag.append(node.data.slice(last));node.replaceWith(frag);}
  }
}
function placeExamQuestions(copy,exam){
  if(!exam)return;
  const introduction=[],questions=[];
  for(let el=exam.nextElementSibling;el&&!el.matches('h1,h2,h3,h4,.chapter-nav,.read-references');el=el.nextElementSibling){
    const number=el.matches('p')&&/^Q(\d+)\b/.exec(el.textContent.trim());
    if(number){
      const page=el.querySelector('a[href^="#p"]')?.getAttribute('href');
      const marker=page&&/^#p\d+$/.test(page)&&copy.querySelector(page);
      if(!marker)return;
      let anchor=marker;
      while(anchor.parentNode!==copy)anchor=anchor.parentNode;
      if(!anchor.textContent.replace(/\[p\.\s*\d+\]/g,'').trim()&&anchor.nextElementSibling?.matches('p'))anchor=anchor.nextElementSibling;
      questions.push({number:number[1],page:page.slice(2),anchor,nodes:[]});
    }
    (questions.length?questions[questions.length-1].nodes:introduction).push(el);
  }
  if(!questions.length)return;
  const lastAtPage=new Map();
  const source=document.createElement('details'),caption=document.createElement('summary');
  caption.append(exam);source.className='read-exam-source';source.hidden=true;source.append(caption,...introduction);
  for(const [i,{number,page,anchor,nodes}] of questions.entries()){
    const question=document.createElement('details'),summary=document.createElement('summary');
    question.className='read-inline-question';question.dataset.examNumber=number;question.dataset.printedPage=page;summary.dataset.readerMetadata='exam-heading';
    question.id='inline-exam-'+page+'-q'+number;
    summary.textContent='2026 exam, Q'+number;
    question.append(summary,...nodes);
    // Keep the original support text and mark units, but reveal it only with the key.
    const key=question.querySelector('.read-exam-key-reveal');
    // Retain the order of spelling notes and support for search and saved places.
    if(key)while(key.nextElementSibling)key.append(key.nextElementSibling);
    if(i===0)question.append(source);
    (lastAtPage.get(anchor)||anchor).after(question);
    lastAtPage.set(anchor,question);
  }
}

// Keep the printed heading and its individual reference nodes. Moving these
// nodes after mark registration preserves their stable IDs and note anchors.
function formatReadEndMatter(copy,chapter){
  if(!/^\d+$/.test(String(chapter))||copy.querySelector(':scope > .read-references'))return;
  const headings=[...copy.querySelectorAll(':scope > :is(h1,h2,h3,h4)')];
  const references=headings.find(h=>/^further reading$/i.test(h.textContent.trim()));
  const exam=headings.find(h=>/^2026 exam\b/i.test(h.textContent.trim()));
  if(exam){
    for(let node=exam.nextElementSibling;node&&!/^H[1-4]$/.test(node.tagName);node=node.nextElementSibling){
      if(!node.matches('ul,ol'))continue;
      const options=[...node.children].filter(li=>li.tagName==='LI');
      if(!options.length||!options.every(li=>/^\s*[א-דA-D][.)]\s/.test(li.textContent)))continue;
      let stem=node.previousElementSibling;
      while(stem&&stem!==exam&&!/^(?:Q\d+|שאלה\s+\d+)/u.test(stem.textContent.trim()))stem=stem.previousElementSibling;
      if(stem===exam)stem=null;
      const substantive=(stem?.textContent.replace(/^Q\d+\s*.*?p\.\s*\d+(?:[–-]\d+)?\.\s*/iu,'')||'')+' '+options.map(li=>li.textContent.replace(/^\s*[א-דA-D][.)]\s*/u,'')).join(' ');
      const hebrew=(substantive.match(/[א-ת]/gu)||[]).length,latin=(substantive.match(/[a-z]/giu)||[]).length;
      const lang=hebrew>0&&hebrew>=latin/3?'he':'en',dir=lang==='he'?'rtl':'ltr',alphabet=lang==='he'?'אבגד':'ABCD';
      node.lang=lang;node.dir=dir;node.classList.add('read-exam-options');
      if(stem?.matches('p')){stem.lang=lang;stem.dir=dir;stem.classList.add('read-exam-stem');}
      const displayKeys=[];
      for(const li of options){
        li.lang=lang;li.dir=dir;
        const walker=proseWalker(li);
        const texts=[];while(walker.nextNode())texts.push(walker.currentNode);
        const prefix=texts.find(t=>/^\s*[א-דA-D][.)]/u.test(t.data));
        if(!prefix)continue;
        const original=prefix.data.trimStart()[0],index='אבגד'.includes(original)?'אבגד'.indexOf(original):'ABCD'.indexOf(original);
        prefix.data=prefix.data.replace(/^(\s*)[א-דA-D]([.)])/u,'$1'+alphabet[index]+'$2');
        const labelNode=[...li.querySelectorAll('strong,b')].find(n=>/^key$/iu.test(n.textContent.trim()));
        if(labelNode&&/←\s*key\s*$/iu.test(li.textContent)){
          displayKeys.push(alphabet[index]);labelNode.remove();
          for(const t of texts)if(t.isConnected||li.contains(t))t.data=t.data.replace(/\s*←\s*$/u,'');
        }
      }
      if(displayKeys.length){
        const reveal=document.createElement('details');reveal.className='read-exam-key-reveal';
        const sum=document.createElement('summary');sum.textContent=lang==='he'?'הצג תשובה':'Show answer key';
        const key=document.createElement('p');key.className='read-exam-key';key.lang=lang;key.dir=dir;
        key.textContent=(lang==='he'?'תשובה: ':'Key: ')+displayKeys.join(', ');
        sum.dataset.readerMetadata=key.dataset.readerMetadata='exam-key';
        reveal.append(sum,key);
        node.after(reveal);
      }
    }
  }
  if(!references){placeExamQuestions(copy,exam);return;}
  const level=Number(references.tagName[1]),nodes=[];
  for(let next=references.nextSibling;next;next=next.nextSibling){
    if(next.nodeType===1){
      if(next.matches('.chapter-nav'))break;
      if(/^H[1-4]$/.test(next.tagName)&&Number(next.tagName[1])<=level){
        const title=next.textContent.trim();
        const referenceCategory=chapter==='36'&&/^(General|Breast|Pain|Vulva|Vagina|Cervix)$/i.test(title);
        if(!referenceCategory&&!/^selected websites$/i.test(title))break;
      }
    }
    nodes.push(next);
  }
  const disclosure=document.createElement('details'),label=document.createElement('summary');
  disclosure.className='read-references';label.append(references);disclosure.append(label,...nodes);
  const footer=copy.querySelector(':scope > .chapter-nav');if(footer)footer.before(disclosure);else copy.append(disclosure);
  placeExamQuestions(copy,exam);
}
function placeOpeningPage(copy,chapter){
  if(!/^\d+$/.test(chapter))return;
  const marker=copy.querySelector('a.pg[data-page]'),line=marker?.parentElement;
  if(!line?.matches('p')||line.parentElement!==copy||line.querySelectorAll('a.pg').length!==1)return;
  const contents=line.cloneNode(true);
  contents.querySelectorAll('[data-reader-metadata],.exam-page-badge,.exam-missed').forEach(el=>el.remove());
  if(contents.textContent.trim()||line.querySelector('img,table'))return;
  const cases=[];let paragraph=line.nextElementSibling;
  while(paragraph?.matches('h2,h3,h4,h5,h6,.read-inline-question')){
    if(paragraph.matches('.read-inline-question'))cases.push(paragraph);
    paragraph=paragraph.nextElementSibling;
  }
  if(paragraph?.matches('ul,ol'))paragraph=paragraph.querySelector(':scope > li');
  if(!paragraph?.matches('p,li')||!paragraph.textContent.trim()||paragraph.querySelector('img,table,a.pg'))return;
  const evidence=line.querySelector(':scope > .exam-count');
  const missed=evidence?.nextElementSibling?.matches('.exam-missed')?evidence.nextElementSibling:null;
  // The printed-page ID and existing quote offsets stay at the beginning of the page.
  // Only the visible marker follows the book's opening prose.
  line.classList.add('read-opening-page-source');
  const label=document.createElement('span');label.className='read-opening-page-label';label.dataset.readerMetadata='page';
  label.textContent='p'+marker.dataset.page;paragraph.append(label);
  if(evidence){paragraph.append(evidence);if(missed)evidence.after(missed);}
  if(cases.length)(paragraph.closest('ul,ol')||paragraph).after(...cases);
}

// Run after mark registration. Source words keep their original order and unit IDs.
// The marked book prints major headings in capitals. For the reader's
// mixed-case presentation, retain medical names and use short internal words
// in lowercase. These exceptions follow the actual printed word forms.
const printedHeadingCase=new Map([
  ['55|Exercise/physical Activity','Exercise/physical activity'],
  ['81|Physiologic Impairments Resulting From Structural Changes In COPD','Physiologic Impairments Resulting from Structural Changes in COPD'],
  ['81|Covid-19 (SARS-Cov-2) And COPD','COVID-19 (SARS-CoV-2) and COPD'],
  ['83|Withdrawal From Dialysis','Withdrawal from Dialysis'],
  ['97|Hyponatremia And Syndrome Of Inappropriate Adh','Hyponatremia and Syndrome of Inappropriate ADH'],
  ['98|Physiologic Changes With Age','Physiologic Changes with Age'],
  ['101|Musculoskeletal Symptoms Associated With Cancer','Musculoskeletal Symptoms Associated with Cancer'],
  ['101|Risk Of Cancer With Immunosuppression','Risk of Cancer with Immunosuppression'],
  ['101|Covid-19 And Rheumatic Diseases','COVID-19 and Rheumatic Diseases'],
  ['105|Treatment Of Latent Tb','Treatment of Latent TB']
]);
// Titles printed in capitals are shown in small letters. The chapter's own sentences say which words are abbreviations or
// names (TB, SARC-F, European): written so in a sentence, and never in small letters.
let written=new Map();
const wordOf=/[\p{L}][\p{L}\d]*(?:-[\p{L}\d]+)*/gu;
function learnWords(root){
  const small=new Set(),forms=new Map();
  for(const block of root.querySelectorAll('p,li')){
    if(block.querySelector('p,li')||block.closest('table,figcaption,[data-reader-metadata]'))continue;
    const text=block.textContent;if(!/\p{Ll}{3}/u.test(text))continue;
    for(const match of text.matchAll(wordOf)){
      const word=match[0];
      if(word===word.toLowerCase()){small.add(word);continue;}
      if(word.length<2)continue;
      // One capital letter makes a name only when it stands alone among small words: "in European patients", not "Global Initiative for".
      if(!/\p{Lu}.*\p{Lu}|\p{Ll}\p{Lu}/u.test(word)&&(/\d/.test(word)||!/(?:^|\s)(?!of |the )\p{Ll}+ $/u.test(text.slice(Math.max(0,match.index-14),match.index))||!/^ \p{Ll}/u.test(text.slice(match.index+word.length))))continue;
      if(!forms.has(word.toUpperCase()))forms.set(word.toUpperCase(),word);
    }
  }
  written=new Map([...forms].filter(([word])=>!small.has(word.toLowerCase())));
}
const writtenWord=word=>written.get(word.toUpperCase());
function headingLabel(text,chapter){
  if(!/^\d+$/.test(chapter))return text;
  const printNote=text.match(/^(.*?)\s*\[sic\b/i);
  if(printNote?.[1]&&!/[a-z]/.test(printNote[1])){
    const lead=printNote[1];return headingLabel(lead,chapter)+text.slice(lead.length);
  }
  // An abbreviation that the print or its copy wrote like a word: "Tb", "Covid-19".
  if(/[a-z]/.test(text))text=text.replace(wordOf,word=>{const form=writtenWord(word);return form&&form!==word&&/\p{Lu}.*\p{Lu}/u.test(form)&&/^\p{Lu}[\p{Ll}\d-]*$/u.test(word)?form:word;});
  if(/[A-Z]{2}/.test(text)&&!/[a-z]/.test(text)){
    const acronyms=new Set('AD ADL ADLs AIDS AKI ALS AMD ARDS BPH CAD CAM CGA CHF CKD CNS COPD CPR CRC CT DLB DNA DSM ECG ECT ED EHR FDA GFR GI HAART HIV HPV ICU IL IMA IOM LDL LTC MCI MRI MRSA NSAID NSAIDs OSA PAD PCR PD PDD PET PHQ PTSD RA RNA SNF SSRI TIA TNF TSH US USA UTI VEGF WHO PLISSIT LUTS CHD NGS FLIPI MIPI PIT IPS NMDA'.toUpperCase().split(' '));
    return text.replace(/[A-Z]+/g,(word,offset)=>{
      if(word==='WHO'&&/\b(?:ARE|HAVE|WERE|NEED|REQUIRE)\b/.test(text.slice(offset+word.length).trimStart().split(' ').slice(0,1).join(' ')))return 'who';
      if(['ALZHEIMER','HODGKIN','BAYES'].includes(word))return word[0]+word.slice(1).toLowerCase();
      const form=writtenWord(word);if(form&&form.length===word.length)return form;
      if(acronyms.has(word)||/^(?:I|II|III|IV|V|VI|VII|VIII|IX|X)$/.test(word))return word;
      const lower=word.toLowerCase();
      return !text.slice(0,offset).trim()||/:\s*$/.test(text.slice(0,offset))?word[0]+lower.slice(1):lower;
    });
  }
  if(!/[a-z]/.test(text))return text;
  const printed=printedHeadingCase.get(chapter+'|'+text.trim().replace(/\s+/g,' '));
  if(printed){const words=printed.match(/[A-Za-z]+/g);let i=0;return text.replace(/[A-Za-z]+/g,()=>words[i++]);}
  text=text.replace(/\b(?:plissit|luts|alzheimer)\b/gi,w=>w.toLowerCase()==='alzheimer'?'Alzheimer':w.toUpperCase()).replace(/\bWHO(?=\s+(?:are|have|were|need|require)\b)/gi,'who');
  return text.replace(/\b(?:A|An|And|As|At|By|For|In|Of|On|Or|The|To)\b/g,(word,i)=>{
    const before=text.slice(0,i);
    if(!before.trim()||/:\s*$/.test(before)||(text[i+word.length]==='-'&&text[i-1]!=='-'))return word;
    if(word==='A'&&!/\b(?:as|formulating)\s+$/i.test(before))return word;
    return word.toLowerCase();
  });
}
// Display book table headings in sentence case while retaining the printed
// source text for existing word ranges, abbreviations and proper names.
const tableHeadingLabels=new Map([
  'Screening activity','Attribute addressed','Functional implication','Factor of interest',
  'Reason for possible delay in rehabilitation','Factor','Effect','Score','Medication',
  'Mechanism/benefits','Side effects/adverse events/considerations','Clinical context/presentation',
  'Recommendations','≥ 1:80 titer on HEp-2 cells or an equivalent positive test',
  'Immunomodulatory therapy','Timing considerations for vaccination','Level of consensus',
  'Characteristics of frailty','Cardiovascular Health Study measure','Test','Description',
  'Class','Generic','Brand','Dose','Sedating','Alerting','Preserved cognition functions',
  'Cognitive functions showing decline','Type of dementia','Alzheimer disease','Vascular dementia',
  'Dementia with Lewy bodies','Frontotemporal dementia','AD pathology-related mechanism',
  'CSF measure','Mild','Moderate','Severe','Complication','Procedural risk (%)','Antibiotic','Dosage'
].map(label=>[label.toUpperCase(),label]));
function presentHeadingCase(copy,chapter){
  if(!/^\d+$/.test(chapter))return;
  for(const heading of copy.querySelectorAll('h2,h3,h4,h5,h6,th')){
    if(heading.closest('[data-reader-metadata]'))continue;
    const walker=proseWalker(heading);
    const nodes=[];while(walker.nextNode()){const n=walker.currentNode;if(!n.parentElement.closest('[data-reader-metadata]'))nodes.push(n);}
    const original=nodes.map(n=>n.data).join(''),shown=heading.tagName==='TH'?(tableHeadingLabels.get(original)||original):headingLabel(original,chapter);
    if(shown===original)continue;
    // Paint only case differences. Unit text, quote offsets, and heading IDs
    // stay intact for highlights created before this presentation change.
    let offset=0;
    for(const node of nodes){
      const text=node.data,target=shown.slice(offset,offset+text.length);offset+=text.length;
      if(text===target)continue;
      const parts=document.createDocumentFragment();let begin=0;
      for(let i=0;i<text.length;i++){
        if(text[i]===target[i])continue;
        if(i>begin)parts.append(text.slice(begin,i));
        const transform=target[i]===text[i].toLowerCase()?'lowercase':'uppercase';
        const span=document.createElement('span');span.style.textTransform=transform;
        span.textContent=text[i];parts.append(span);begin=i+1;
      }
      if(begin<text.length)parts.append(text.slice(begin));node.replaceWith(parts);
    }
  }
}
function findFirstBookProse(copy){
  const firstPage=copy.querySelector('a.pg[data-page]');
  for(const el of copy.children){
    if(el.matches('h1,[data-reader-metadata],.read-editorial-notes,.note,.read-opening-page-source,.printed-mark-legend'))continue;
    if(el.matches('h2,h3'))return el;
    if(!el.matches('p'))continue;
    if(firstPage&&(el.compareDocumentPosition(firstPage)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
    const clone=el.cloneNode(true);
    clone.querySelectorAll('[data-reader-metadata],a.pg').forEach(n=>n.remove());
    if(clone.textContent.trim())return el;
  }
  return null;
}
function presentChapter(copy,chapter,title,options={}){
  if(copy.dataset.chapterPresentation||!title)return;
  const h1=copy.querySelector('h1');if(!h1)return;
  // Book text: one link from the chapter head to the Ham's 8e notes at the end of the Study page (metadata, no highlight unit).
  if(options.hamsNotes&&/^\d+$/.test(chapter)){
    const line=document.createElement('div'),link=document.createElement('a');
    line.className='hams-notes-link';line.dataset.readerMetadata='hams-link';
    link.href='?chapter='+chapter+'s#hams-8e';link.textContent='Ham’s 8e notes';
    line.append(link);
    let sources=copy.querySelector('details[data-reader-metadata="chapter-sources"]');
    if(!sources){
      sources=document.createElement('details');sources.className='reading-sources';sources.dataset.readerMetadata='chapter-sources';
      const summary=document.createElement('summary');summary.textContent='Chapter sources';sources.append(summary);
      (findFirstBookProse(copy)||h1).after(sources);
    }
    sources.append(line);
  }
  copy.dataset.chapterPresentation='true';copy.dataset.canonicalTitle=title;learnWords(copy);presentHeadingCase(copy,chapter);
  const base=/^(?:\d+|law)s$/.test(chapter)?chapter.slice(0,-1):chapter,nativeLaw=base==='law'||base==='articles';
  const original=h1.textContent.trim(),prefix=original.match(/^.*?\bChapter\s+\d+(?:\s+Study)?\s*[:–—-]\s*/i)?.[0]||'';
  if(prefix){
    let left=prefix.length;const walk=proseWalker(h1),pieces=[];
    while(walk.nextNode()&&left>0){const n=walk.currentNode,len=Math.min(left,n.length);pieces.push([n,len]);left-=len;}
    for(const [n,len] of pieces){if(len<n.length)n.splitText(len);const span=document.createElement('span');span.className='book-heading-prefix';n.before(span);span.append(n);}
  }
   if(!nativeLaw&&original.slice(prefix.length).toLowerCase()!==title.toLowerCase()){
    const prior=document.createElement('span'),full=document.createElement('span');prior.className='book-heading-prior';
    prior.append(...h1.childNodes);full.dataset.readerMetadata='canonical-title';full.textContent=title;h1.append(prior,full);
   }
   if(base==='law'){
     const subtitle=document.createElement('span'),display=document.createElement('span');
     subtitle.className='law-title-subtitle';subtitle.dir='auto';subtitle.append(...h1.childNodes);
     display.textContent='Israeli law';display.dir='ltr';display.lang='en';display.dataset.readerMetadata='canonical-title';
     h1.append(display,subtitle);
   }
  h1.classList.add('chapter-canonical-title');
  // A long pair of words parts after its slash, never before the bracket behind it.
  for(const heading of copy.querySelectorAll(':scope > :is(h1,h2,h3)')){
    const walker=document.createTreeWalker(heading,NodeFilter.SHOW_TEXT),nodes=[];while(walker.nextNode())nodes.push(walker.currentNode);
    for(const node of nodes)for(const hit of [...node.data.matchAll(/\p{L}\/(?=\p{L}{4})/gu)].reverse())node.splitText(hit.index+2).before(document.createElement('wbr'));
  }
  let prevHeadingLevel=1;
  for(const heading of copy.querySelectorAll('h1,h2,h3,h4,h5,h6')){
    if(heading.closest('[data-reader-metadata]'))continue;
    const rawLevel=Number(heading.tagName[1]),effective=Math.min(rawLevel,prevHeadingLevel+1);
    if(effective<rawLevel){heading.setAttribute('role','heading');heading.setAttribute('aria-level',String(effective));}
    prevHeadingLevel=effective;
  }
  for(const image of copy.querySelectorAll('p>img:only-child')){
    const p=image.parentElement;if(p.textContent.trim()||p.closest('figure,table,button,a'))continue;
    const figure=document.createElement('figure'),next=p.nextElementSibling;
    figure.className='reader-plate';p.before(figure);figure.append(p);
    const tag=image.alt.match(/^(?:fig(?:ure)?\.?|table)\s+\d+[-–.]\d+[a-z]?/i)?.[0];
    if(tag&&next?.matches('blockquote,p')&&next.textContent.trim().toLowerCase().startsWith(tag.toLowerCase())){
      const caption=document.createElement('figcaption');figure.append(caption);caption.append(next);
    }else if(image.alt){
      const caption=document.createElement('figcaption');caption.dataset.readerMetadata='figure-caption';caption.textContent=image.alt;figure.append(caption);
    }
  }
  for(const img of copy.querySelectorAll('img:not(a img,button img)')){
    img.tabIndex=0;img.setAttribute('role','button');img.setAttribute('aria-haspopup','dialog');
    img.addEventListener('keydown',event=>{if(['Enter',' '].includes(event.key)){event.preventDefault();img.click();}});
  }
  for(const note of copy.querySelectorAll('.study-current-practice,blockquote,.note')){
    const text=note.textContent.trim();
    if(!practiceStart.test(text)&&!/^\[sic\b/i.test(text))continue;
    note.classList.add('reader-guidance');
    for(const p of note.querySelectorAll(':scope>p,:scope>.note>p')){
      if(!p.querySelector('a[href]')||p.closest('.clinical-sources'))continue;
      const sourceLine=/^sources?\s*:/i.test(p.textContent.trim());
      let first=null;
      if(!sourceLine){
        // Keep the clinical sentence intact. Only a terminal run of external
        // citations and their original separators enters the source disclosure.
        for(let node=p.lastChild;node;node=node.previousSibling){
          if(node.nodeType===1&&node.matches('a[href]')&&node.origin!==location.origin)first=node;
          else if(!/^[\s.·,;:()–—-]*$/u.test(node.textContent))break;
        }
        if(!first)continue;
      }
      const details=document.createElement('details'),summary=document.createElement('summary');details.className='clinical-sources';
      summary.dataset.readerMetadata='source-label';summary.textContent='Sources';details.append(summary);
      if(sourceLine){p.before(details);details.append(p);}
      else{p.after(details);for(let node=first;node;){const next=node.nextSibling;details.append(node);node=next;}}
      // Each source has its own row. Preserve the original passage text for saved marks.
      for(const link of details.querySelectorAll('a[href]')){
        for(let node=link.nextSibling;node&&/^[\s·|;,]+$/u.test(node.textContent);node=node.nextSibling){
          if(!/[·|;,]/u.test(node.textContent))continue;
          if(node.nodeType===Node.ELEMENT_NODE)node.hidden=true;
          else{const separator=document.createElement('span');separator.hidden=true;node.replaceWith(separator);separator.append(node);node=separator;}
        }
        let tail=link.nextSibling;
        while(tail&&/^[\s.,;:)]*$/u.test(tail.textContent)){
          const following=tail.nextSibling;link.append(tail);tail=following;
        }
      }
      details.open=!!details.querySelector('[data-marked],[data-mark-key]');
    }
  }
}
// Wrap parenthetical inline citation groups like (p699) or (p895, 900-905) or (Table 55-1, p820)
// in one span so surrounding parentheses shrink together with the 65% inline citation link.
// opts.plain: a selector for blocks whose plain-text page cites ("(p.1842)", "(Table 2, p.2061)")
// are grouped the same way although they carry no link (law and article cards).
const PLAIN_LOCATOR=/(?:\bpp?\.\s?[A-Z]?\d|\bpp?\d|\b(?:Tables?|Fig(?:ure)?s?\.?|Box(?:es)?)\s+[\w]|עמ)/u;
// A long group may wrap between its parts, never inside "pp. 713-714" or "Table 2".
const CITE_TOKEN=/(?:\b(?:pp?\.|Tables?|Fig(?:ure)?s?\.?|Box(?:es)?|ch\.|Rec\.|sec\.)|עמ['׳]?)\s*[\w–\-]+(?:\s*[–\-]\s*\d+)?/gu;
function glueCiteTokens(group){
  if(group.textContent.length<=32)return;
  group.classList.add('cite-wrap');
  const walker=proseWalker(group),nodes=[];
  while(walker.nextNode())nodes.push(walker.currentNode);
  for(const node of nodes){
    let at=0;const frag=document.createDocumentFragment();
    for(const m of node.data.matchAll(CITE_TOKEN)){
      if(!/\s/.test(m[0]))continue;
      const keep=document.createElement('span');keep.className='cite-token';keep.textContent=m[0];
      frag.append(node.data.slice(at,m.index),keep);at=m.index+m[0].length;
    }
    if(at){frag.append(node.data.slice(at));node.replaceWith(frag);}
  }
}
const editionSource=String.raw`(?:Harrison(?:['’]s)?|Hazzard(?:['’]s)?|Ham['’]s)\s+\d{1,2}(?:e\b|(?:st|nd|rd|th)\s+ed(?:ition)?\.?)`;
// The one page-list pattern ("435", "713-714", "435, 451") for every screen that strips, groups or links page cites.
// A listed page ends at a word boundary, so "p. 1423, 8th TNM" cites p. 1423 and leaves "8th TNM" as text.
const pageNumber=String.raw`\d+(?:\.e\d+)?(?![\p{L}\p{N}])`;
const PAGE_LIST=String.raw`${pageNumber}(?:\s*[–—−-]\s*${pageNumber})?(?:\s*,\s*${pageNumber}(?:\s*[–—−-]\s*${pageNumber})?)*`;
const printedPage=String.raw`(?:pp?\.?\s*|pages?\s+|עמ[׳']?\s*)${PAGE_LIST}`;
const printedLocator=String.raw`(?:${printedPage}|(?:Tables?|Fig(?:ure)?s?\.?|Box|Chapter|Ch\.|section|§)\s+\d+(?:[-–.]\d+)*[a-z]?)`;
const surname=String.raw`[A-ZÀ-Ž][\p{L}'’.-]+`;
const journalWords=String.raw`(?:[A-Z][\w.-]*|of|and|the)`;
const etAlSource=String.raw`${surname}\s+et al\.?(?:,\s*(?:${journalWords}\s+){0,6}${journalWords})?(?:,?\s+(?:19|20)\d{2})?`;
const authorSource=String.raw`(?:${etAlSource}|(?:${surname}\s+(?:and|&)\s+)?${surname},?\s+(?:19|20)\d{2})`;
// A full bracket may include a journal, society, or guideline followed by its publication year.
const namedSource=String.raw`(?:[A-Z][A-Za-zÀ-ž'’/&.-]*|[A-Z]{2,}\d*)(?:[ ,/-]+(?:[A-Z][A-Za-zÀ-ž'’/&.-]*|and|et|al\.?|of|for|the|guideline[s]?|consensus|update|report|criteria|label|guidance|&)){0,12}[ ,]+(?:19|20)\d{2}`;
const journalLocator=String.raw`[A-Z][\w .&-]{1,45}\s+(?:19|20)\d{2}\s*;\s*\d+(?:\([^)]+\))?\s*:\s*[A-Za-z]?\d+(?:[–—-][A-Za-z]?\d+)?`;
const namedLocator=String.raw`(?:From\s+)?(?:(?:${editionSource}|Harrison(?:['’]s)?|Hazzard(?:['’]s)?|Ham['’]s)(?:\s*[,.:]\s*|\s+))?${printedLocator}`;
const sourcePart=String.raw`(?:${editionSource}|${authorSource}|${namedSource})(?:(?:,\s*|\s+)${printedLocator})*`;
const referencePart=String.raw`(?:${journalLocator}|${sourcePart}|${namedLocator})(?:\s*[,;·]\s*(?:${printedLocator}|${sourcePart}))*`;
const wholeCitation=new RegExp(String.raw`^[([]\s*(?:(?:[Ss]ee(?: also)?|cf\.)\s+)?${referencePart}\.?\s*[)\]]$`,'u');
const citationAsides=/\((?:[^()\n]|\([^()\n]*\))+\)|\[[^[\]\n]+\]/gu;
function isCitationAside(text){
  // A year or a clinical measurement by itself is never a source locator.
  return wholeCitation.test(text)&&!/\u0000/.test(text);
}
function withoutCitationAsides(text,add){
  let left=false;
  const shown=text.replace(citationAsides,(match,index)=>{
    if(!isCitationAside(match))return match;
    add?.(match.slice(1,-1));left=true;
    return /[ \t]/.test(text[index-1]||'')&&/[\p{L}\p{N}]/u.test(text[index+match.length]||'')?' ':'';
  }).split('\n').map(line=>line.trimEnd()).join('\n');
  return left?shown.replace(/[ \t]+(?=[.,;:)\]](?:\s|$))/g,''):shown;
}
const sourceInText=new RegExp(String.raw`\b(?:${editionSource}(?:(?:,\s*|\s+)${printedLocator})*|(?:Harrison(?:['’]s)?|Ham['’]s)(?:\s*[,.:]\s*|\s+)${printedPage}|${etAlSource})`,'gu');
function sizeStudyCitations(block,inNested,skip){
  const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT),segments=[];
  let full='';
  while(walker.nextNode()){
    const node=walker.currentNode;
    if(!isProseNode(node)||inNested(node)||node.parentElement.closest(skip+',summary,button,script,style,cite,.study-source-cite,.inline-cite-group')){
      full+='\u0000';continue;
    }
    segments.push({node,offset:full.length});full+=node.data;
  }
  const ranges=[];
  const namedPage=/\b(?:Harrison(?:['’]s)?|Ham['’]s)\s*\[\s*pp?\.\s*\d+(?:\s*[–—−-]\s*\d+)?\s*\]/gu;
  for(const m of full.matchAll(namedPage))ranges.push([m.index,m.index+m[0].length,m[0]]);
  for(const m of full.matchAll(citationAsides)){
    if(isCitationAside(m[0])&&!ranges.some(([a,b])=>a<=m.index&&m.index<b))ranges.push([m.index,m.index+m[0].length,m[0]]);
  }
  for(const m of full.matchAll(sourceInText)){
    if(!ranges.some(([a,b])=>a<=m.index&&m.index<b))ranges.push([m.index,m.index+m[0].length,m[0]]);
  }
  if(/^H\d+s$/.test(block.closest('[data-chapter-id]')?.dataset.chapterId||'')){
    const page=new RegExp(String.raw`\bpp?\.\s*`+PAGE_LIST,'giu');
    for(const m of full.matchAll(page)){
      if(!ranges.some(([a,b])=>a<=m.index&&m.index<b))ranges.push([m.index,m.index+m[0].length,m[0]]);
    }
  }
  wrapCiteRanges(segments,ranges,{label:true});
}
// Each text piece of a matched range gets its own citation-size span, so a range across highlight or unit spans keeps them.
// label: every piece of a split range names the whole range, so it is listed once as a source.
function wrapCiteRanges(segments,ranges,{label,hide}={}){
  if(!ranges.length)return;
  ranges.sort((a,b)=>b[0]-a[0]);
  for(const {node,offset} of segments){
    for(const [start,end,text] of ranges){
      const a=Math.max(0,start-offset),b=Math.min(node.length,end-offset);
      if(a>=b)continue;
      if(b<node.length)node.splitText(b);
      const part=a?node.splitText(a):node;
      const span=document.createElement('span');
      if(hide){span.hidden=true;span.dataset.printMark='';}
      else{span.className='study-source-cite';if(label&&text!==part.data)span.setAttribute('aria-label',text.replace(/^[([]\s*(.*?)\s*[)\]]$/su,'$1'));}
      part.before(span);span.append(part);
    }
  }
}
// A bare printed-page mark ("[p. 1210]") still on the page after anchors become page markers, in prose, a table, a bold
// run, a Trap or self-check box or after "Harrison", is a page reference like "(p. 1210)": it takes the citation size and
// moves to the Sources fold with the other cites. In the book itself it is a print mark without its anchor, so it is
// hidden. Display only; the text and its units stay as they are.
const bareMark=/\[\s*pp?\.\s*\d+(?:\s*[–—−-]\s*\d+)?\s*\]/gu;
function sizePageMarks(root,{book=false}={}){
  if(!root)return;
  const walker=proseWalker(root),segments=[];
  let full='',owner=null;
  while(walker.nextNode()){
    const node=walker.currentNode,parent=node.parentElement;
    const block=parent.closest('p,li,td,th,dd,dt,blockquote,figcaption,summary,h1,h2,h3,h4,h5,h6,div,section,details');
    if(block!==owner){full+='\u0000';owner=block;}
    if(parent.closest('a,.study-source-cite,.inline-cite-group,.reading-source-former')){full+='\u0000';continue;}
    segments.push({node,offset:full.length});full+=node.data;
  }
  // "Harrison [p. 2565]" lists as Harrison's page, never as a bare page that reads like the book's own.
  const named=m=>/\bHarrison(?:['’]s)?(?:\s+22e)?[,:]?\s*$/.test(full.slice(Math.max(0,m.index-30),m.index))?'Harrison '+m[0]:m[0];
  wrapCiteRanges(segments,[...full.matchAll(bareMark)].map(m=>[m.index,m.index+m[0].length,named(m)]),{label:true,hide:book});
}
function wrapInlineCitations(root,opts={}){
  if(!root)return;
  const skipBlock='nav,.rows,.clinical-sources,.exam-count-list,.study-question-row,.law-source-index,.law-lessons-part,.drug-index,.memory-aid-source';
  const blockSel='p,li,td,th,dd,dt,blockquote,figcaption,details.study-self-check,.mcq-option-rationale,#flashcardBack,h2,h3,h4';
  const glueWords=/\b(?:pp?|pages?|printed|tables?|figs?\.?|figures?|box(?:es)?|ch(?:ap(?:ter)?)?\.?|sec(?:tion)?s?\.?|see|also|and|or|to|from|in|of|on|the|for|hazzard|8e|book|note|image|source|excerpt|vs\.?|companion|pdf|rec|recs|items?|review|correspondence|compare|correction)\b/giu;
  const heGlue=/(?:עמודים|עמוד|עמ|סעיפים|סעיף|חוזרים|חוזר|נוהל|נהלים|חוק|לוחות|לוח|פרק|פרקים|נספח|מיום|שנתון|אינפוגרפיקה|וראה|ראה)/gu;
  const isInlineLink=a=>isProseNode(a)&&a.matches('a[href]:not([data-standalone-link],[role=button],.study-abbr):not(:has(img))')&&!a.closest(skipBlock+',.inline-cite-group');
  const nestedBlockSel='p,li,td,th,dd,dt,blockquote,figcaption,details,ul,ol,table,.note';
  const hasDirectContent=el=>[...el.childNodes].some(n=>n.nodeType===3?n.data.trim():n.nodeType===1&&!n.matches(nestedBlockSel+',script,style,cite,'+skipBlock));
  const blocks=[];
  if(isProseNode(root)&&root.matches?.(blockSel)&&!root.closest(skipBlock)&&(!root.querySelector('p,li,td,th,dd,dt,blockquote,figcaption')||hasDirectContent(root)))blocks.push(root);
  if(root.querySelectorAll){
    for(const el of root.querySelectorAll(blockSel)){
      if(isProseNode(el)&&!el.closest(skipBlock)&&(!el.querySelector('p,li,td,th,dd,dt,blockquote,figcaption')||hasDirectContent(el)))blocks.push(el);
    }
  }
  for(const block of blocks){
    const inNested=node=>{const anc=node.parentElement?.closest(nestedBlockSel);return !!(anc&&anc!==block&&block.contains(anc));};
    const plain=!!opts.plain&&block.matches(opts.plain);
    const links=[...block.querySelectorAll('a[href]')].filter(a=>isInlineLink(a)&&!inNested(a));
    if(!links.length&&!plain){
      if(opts.studySources)sizeStudyCitations(block,inNested,skipBlock);
      continue;
    }
    const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
    const segs=[];let full='';
    while(walker.nextNode()){
      const n=walker.currentNode;
      if(!isProseNode(n)||inNested(n)||n.parentElement?.closest('.inline-cite-group,script,style,cite,'+skipBlock)){full+='\u0000';continue;}
      segs.push({node:n,start:full.length,end:full.length+n.data.length});
      full+=n.data;
    }
    const locate=pos=>{
      for(const s of segs){if(pos>=s.start&&pos<s.end)return [s.node,pos-s.start];}
      return null;
    };
    // Collect balanced (...) and [...] pairs inside this block (innermost-first so nested citations wrap cleanly).
    const pairs=[];const pStack=[],bStack=[];
    for(let i=0;i<full.length;i++){
      if(full[i]==='\u0000'){pStack.length=0;bStack.length=0;continue;}
      if(full[i]==='(')pStack.push(i);
      else if(full[i]===')'&&pStack.length)pairs.push([pStack.pop(),i]);
      else if(full[i]==='[')bStack.push(i);
      else if(full[i]===']'&&bStack.length)pairs.push([bStack.pop(),i]);
    }
    pairs.sort((a,b)=>b[0]-a[0]);
    for(const [open,close] of pairs){
      const st=locate(open),en=locate(close);
      if(!st||!en||!block.contains(st[0])||!block.contains(en[0]))continue;
      if(st[0].parentElement?.closest('.inline-cite-group')||en[0].parentElement?.closest('.inline-cite-group'))continue;
      // Never wrap across a partial highlight <mark> boundary.
      if(st[0].parentElement?.closest('mark')!==en[0].parentElement?.closest('mark'))continue;
      const range=document.createRange();
      try{range.setStart(st[0],st[1]);range.setEnd(en[0],en[1]+1);}catch{continue;}
      // Must contain at least one inline citation link, and share safe non-heading ancestors.
      if(!isProseRange(range))continue;
      const frag=range.cloneContents();
      const innerLinks=[...frag.querySelectorAll('a[href]')].filter(a=>!a.classList.contains('study-abbr')&&!a.hasAttribute('data-standalone-link')&&a.getAttribute('role')!=='button'&&!a.querySelector('img'));
      if(!innerLinks.length&&!(plain&&PLAIN_LOCATOR.test(frag.textContent)))continue;
      if(frag.querySelector('.inline-cite-group,.study-source-cite,button,input,details,summary,cite'))continue;
      const words=text=>text.replace(glueWords,'').replace(heGlue,'').replace(/[\s\d.,;:/–—−\-·+&()\[\]'’"״׳ו]/gu,'');
      // "(Osteoporosis)" that opens the Study page of that name shows the way on. It is no source and stays in sight.
      if(innerLinks.some(a=>/^[^#]*[?&]chapter=H?\d+s(?!\w)/.test(a.getAttribute('href'))&&words(a.textContent).length>3))continue;
      for(const a of innerLinks)a.remove();
      const rest=words(frag.textContent);
      if(rest.length>3)continue;
      // Allow sibling spans belonging to the same mark-unit (same data-unit ID); extractContents preserves data-unit on split pieces.
      const u1=st[0].parentElement?.closest('span[data-unit]'),u2=en[0].parentElement?.closest('span[data-unit]');
      if((u1?.dataset?.unit||null)!==(u2?.dataset?.unit||null))continue;
      const span=document.createElement('span');
      span.className='inline-cite-group';
      try{
        span.append(range.extractContents());
        range.insertNode(span);
        glueCiteTokens(span);
        const walker=document.createTreeWalker(span,NodeFilter.SHOW_TEXT),parts=[];
        while(walker.nextNode())parts.push(walker.currentNode);
        const text=parts.map(node=>node.data).join('');
        const lead=text.match(/^[([]([ 	 ]+)/u)?.[1]?.length||0;
        const tail=text.match(/([ 	 ]+)[)\]]$/u)?.[1]?.length||0;
        const edges=[[1,1+lead],[text.length-tail-1,text.length-1]].filter(([a,b])=>b>a);
        for(const [a,b] of edges.reverse()){
          let offset=0;
          const cuts=[];
          for(const node of parts){
            const from=Math.max(0,a-offset),to=Math.min(node.length,b-offset);
            if(to>from)cuts.push([node,from,to]);
            offset+=node.length;
          }
          for(const [node,from,to] of cuts.reverse()){
            if(to<node.length)node.splitText(to);
            const piece=from?node.splitText(from):node;
            const gap=document.createElement('span');gap.className='bracket-inner-space';
            piece.before(gap);gap.append(piece);
          }
        }
      }catch{}
    }
    if(opts.studySources)sizeStudyCitations(block,inNested,skipBlock);
  }
}
// One block vocabulary for every screen: Book, Summary, Revision, explanations, flashcards, law and articles.
const PRACTICE_LABEL=String.raw`current practice(?:\s*\([^)\n]{1,60}\)|\s*[—–-]\s*[^:\n]{1,60})?|current guidance(?:\s*\(separate from the book\))?|current clinical distinction|נוהג עדכני(?:\s*\(לא לפי הספר\))?|פרקטיקה עדכנית(?:\s*\(לא לפי הספר\))?`;
const TRAP_LABEL=String.raw`(?:exam\s+)?traps?|מלכודת`;
const BLOCK_LABEL=TRAP_LABEL+'|'+PRACTICE_LABEL;
const blockLeadRe=new RegExp(String.raw`^\s*(${BLOCK_LABEL})\s*[:：.]\s*`,'iu');
const trapOnly=new RegExp('^(?:'+TRAP_LABEL+')$','iu');
const practiceStart=new RegExp('^(?:'+PRACTICE_LABEL+')','iu');
const practiceLeadRe=new RegExp(String.raw`^\s*(?:${PRACTICE_LABEL})\s*[:：.]\s*`,'iu');
// A labelled update in the middle of a line needs the explicit "not the book" wording.
const practiceInline=/(?:current practice\s*\(not the book\)|current guidance\s*\(separate from the book\)|current clinical distinction|נוהג עדכני\s*\(לא לפי הספר\))\s*[:.]/iu;
// Inside a fold only a generic label is hidden; a label that names its source stays on screen.
const genericPractice=/^(?:current (?:practice|guidance|clinical distinction)(?:\s*(?:\((?:not the book|separate from the book)\)|[—–-]\s*[^:\n]+))?|נוהג עדכני(?:\s*\(לא לפי הספר\))?|פרקטיקה עדכנית(?:\s*\(לא לפי הספר\))?)$/iu;
function blockLead(text){
  const m=blockLeadRe.exec(String(text||''));
  if(!m)return null;
  const kind=trapOnly.test(m[1])?'trap':'practice';
  // "Trap." opens ordinary prose; only "Trap:" is a label.
  return kind==='trap'&&m[0].trim().endsWith('.')?null:{kind,label:m[1],length:m[0].length};
}
// A line reads right to left when it opens with a Hebrew letter or holds more Hebrew than Latin letters.
function textDir(text){
  text=String(text||'');
  if(/[֐-׿]/u.test(text.match(/\p{L}/u)?.[0]||''))return 'rtl';
  return (text.match(/[֐-׿]/gu)||[]).length>(text.match(/[A-Za-z]/g)||[]).length?'rtl':'ltr';
}
// A number stays on the line of its unit, and a unit in one piece (mL/min). Before 1.73 m² a line may end.
const UNIT='(?:mm ?Hg|[Mm][Cc][Gg]|MCG|[µμ]g|[Mm][Gg]|ng|[Kk][Gg]|[Gg]|m[Ll]|ML|dL|L|mEq|mmol|IU|[Uu]nits?|U|cm|mm|m²|hours?|days?|weeks?|months?|years?|minutes?|min|h)(?![\\p{L}\\d])';
const keepQuantities=text=>String(text||'').replace(new RegExp('(\\d) (?='+UNIT+')','gu'),'$1\u00a0').replace(new RegExp('(?<=[\\d\\u00a0/](?:mcg|MCG|[µμ]g|mg|MG|ng|kg|KG|g|G|mL|ML|ml|dL|L|mEq|mmol|IU|units?|U))/(?=\\d*\\u00a0?'+UNIT+')','gu'),'/\u2060');
const layoutText=text=>String(text||'').replace(/[\u2060\u200e\u200f]/g,'').replace(/\s+/g,' ').trim();
function layoutElement(tag,cls,text){
  const e=document.createElement(tag);e.className=cls;e.dataset.readerMetadata='reading-layout';e.dir='auto';
  if(text!==undefined)e.textContent=text;
  return e;
}
// Remove only the typography belonging to relocated citations. A snapshot of the
// inline text lets a space, preposition and citation live in different mark spans.
function cleanSourceGaps(root){
  const selector='p,li,td,th,dd,dt,blockquote,figcaption,.mcq-option-rationale,.study-current-practice,.reader-guidance';
  const blocks=new Set();
  for(const source of root.querySelectorAll('.reading-source-former,.sic-note')){
    if(!isProseNode(source))continue;
    const block=source.closest(selector);
    if(block&&(block===root||root.contains(block)))blocks.add(block);
  }
  // A citation in bold or a link may have its brackets in neighbouring
  // text nodes. Preserve their offsets exactly as for a moved source.
  for(const item of root.querySelectorAll('strong,b,.answer-sources a[href]')){
    if(!/^(?:(?:see )?(?:fig(?:ure)?|table)s?\.?\s+\d|(?:p{1,2}\.\s*)?\d)/i.test(item.textContent.trim()))continue;
    const block=item.closest(selector);
    if(block&&(root===block||root.contains(block))&&/[(\[]\s+|\s+[,.:;)\]]/.test(block.textContent))blocks.add(block);
  }
  for(const block of blocks)cleanBlock(block,selector);
}
function cleanBlock(block,selector){
  const bare='\ue000',aside='\ue001',boundary='\ue002';
  const chars=[],locations=[],sourceNodes=new Map(),hidden=new Set(),walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
  let lastSource=null;
  for(let node;node=walker.nextNode();){
    const el=node.parentElement;
    if(!isProseNode(el)||el.closest(selector)!==block){if(chars.at(-1)!==boundary){chars.push(boundary);locations.push(null);}lastSource=null;continue;}
    const source=el.closest('.reading-source-former');
    if(source){
      if(source!==lastSource){
        const literal=layoutText(source.textContent);
        if(literal){sourceNodes.set(chars.length,source);chars.push(/^[([]/.test(literal)?aside:bare);locations.push(null);}
      }
      lastSource=source;continue;
    }
    if(el.closest('.reading-cite-gap,[hidden],.sr-only,.reading-section-footer,.reading-tested-former,button,script,style'))continue;
    lastSource=null;
    for(let i=0;i<node.length;i++){
      if(/[\u200c-\u200f\u2060\ufeff]/u.test(node.data[i]))continue;
      chars.push(node.data[i]);locations.push([node,i]);
    }
  }
  function view(withSources){
    const positions=[];let text='';
    for(let i=0;i<chars.length;i++){
      if(hidden.has(i)||!withSources&&(chars[i]===bare||chars[i]===aside))continue;
      text+=chars[i];positions.push(i);
    }
    return {text,positions};
  }
  function erase(v,from,to){
    for(let j=from;j<to;j++){const i=v.positions[j];if(locations[i])hidden.add(i);}
  }
  function eraseMatches(v,pattern,filter=()=>true){
    for(const m of v.text.matchAll(pattern))if(filter(m,v.text))erase(v,m.index,m.index+m[0].length);
  }
  // A bare printed page is the object of "on p. 890"; in "pass on (p. 890)"
  // the preposition belongs to the sentence and the bracketed citation stands alone.
  let v=view(true);
  let addedSubject=false;
  for(const [offset,source] of sourceNodes){
    const edition=layoutText(source.textContent).match(/^(Harrison|Hazzard|Ham[’']s)\b/i);
    const at=v.positions.indexOf(offset);
    if(!edition||chars[offset]!==bare||at<0||source.dataset.readingSubject||source.parentElement.closest('.reading-source-former'))continue;
    const before=v.text.slice(Math.max(0,at-90),at),after=v.text.slice(at+1,at+100);
    // In edition comparisons the *name* is teaching: "fourfold in Hazzard;
    // Harrison: threefold". Strip the edition locator, retain the attribution.
    if(!(/\b(?:in|by|from|according to|per)\s*$/i.test(before)||/^\s*(?::\s*[\p{L}\p{N}]|(?:gives?|prints?|describes?|reports?)\b)/iu.test(after)))continue;
    if(source.nextElementSibling?.matches('.reading-attribution')||source.previousSibling?.classList?.contains('reading-attribution'))continue;
    const name=edition[1],estimate=/\b(?:thousand|million|billion)\s+in\s*$/i.test(before);
    source.before(layoutElement('span','reading-attribution',name+(estimate?'’s estimate':'')));
    source.dataset.readingSubject='1';addedSubject=true;
  }
  if(addedSubject){cleanBlock(block,selector);return;}
  v=view(true);
  eraseMatches(v,/\b(?:(?:as\s+)?(?:shown|illustrated|outlined|detailed|listed|described|noted|reported)\s+(?:on|in)|(?:according|refer)\s+to|see(?:\s+also)?|cf\.?|(?:on|in|at|from|per))\s*(?=\ue000)/gi);
  v=view(true);
  // A reference can be the subject of a clinical assertion. Keep its role when its locator moves.
  for(const m of v.text.matchAll(/\ue000(?=\s*(?:gives?|says?|prints?|lists?|states?|recommends?|reports?|shows?|describes?|uses?|sets?|defines?|compares?)\b)/gi)){
    const source=sourceNodes.get(v.positions[m.index]);
    const left=v.text.slice(0,m.index).replace(/[\ue000\ue001]/g,'').trimEnd();
    if(!source||source.nextElementSibling?.classList.contains('reading-attribution')||!/(?:^|[.!?;:(\[—–]|\bwhile|\bwhereas|\bbut)\s*$/i.test(left))continue;
    const label=layoutText(source.textContent),noun=/^table/i.test(label)?'table':/^fig/i.test(label)?'figure':
      /^(?:Harrison|Hazzard|Ham[’'])/i.test(label)?'textbook':'source';
    const subject=(!left||/[.!?]$/.test(left)?'The ':'the ')+noun;
    if(!source.dataset.readingSubject){
      source.after(layoutElement('span','reading-attribution',' '+subject+' '));
      source.dataset.readingSubject='1';addedSubject=true;
    }
  }
  if(addedSubject){cleanBlock(block,selector);return;}
  const stack=[];
  for(let i=0;i<v.text.length;i++){
    const c=v.text[i];
    if(c==='('||c==='['){stack.push(i);continue;}
    if(c===boundary){stack.length=0;continue;}
    if(c!==')'&&c!==']'||!stack.length)continue;
    const j=stack.pop(),body=v.text.slice(j+1,i);
    if(!/[\ue000\ue001]/.test(body))continue;
    const residue=body.replace(/[\ue000\ue001]/g,'').replace(/\b(?:see|also|and|or|cf|fig(?:ure)?s?|tables?|pp?|pages?|chapter|section)\b/gi,'');
    if(/^[\s,;:.·–—()[\]-]*$/.test(residue))erase(v,j,i+1);
  }
  v=view(true);
  // Punctuation before the first fact or after the last fact in a mixed citation bracket.
  for(const m of v.text.matchAll(/([([])\s*(?:[\ue000\ue001]\s*[,;·:]\s*)+/g))erase(v,m.index+1,m.index+m[0].length);
  for(const m of v.text.matchAll(/[,;·]\s*(?:(?:and|or)\s+)?(?:[\ue000\ue001][\s,;·]*)+(?=[)\]])/gi))erase(v,m.index,m.index+m[0].length);
  eraseMatches(v,/\s*[—–·]\s*(?=[\ue000\ue001](?:\s*[\ue000\ue001])*\s*(?:[.,;:)\]]|$))/g);
  eraseMatches(v,/,\s*(?=[\ue000\ue001](?:\s*[\ue000\ue001])*\s*\.(?:\s|$))/g);
  eraseMatches(v,/[,;]\s*(?=[\ue000\ue001][\ue000\ue001\s]*$)/g);
  // Two neighbouring references may have comma, dash or conjunction separators in separate nodes.
  for(const m of v.text.matchAll(/(?<=[\ue000\ue001])\s*(?:[,;·–—-]\s*)?(?:and\s+|or\s+)?(?=[\ue000\ue001])/gi))erase(v,m.index,m.index+m[0].length);
  v=view(false);
  // A removed reference may already have been hidden inside a nested emphasis or abbreviation span.
  eraseMatches(v,/(?<=[(\[])[ \t\u00a0,;:·]+(?=[^\s])/g);
  eraseMatches(v,/[;,·][ \t\u00a0]*(?=[)\]])/g);
  v=view(false);
  eraseMatches(v,/[ \t\u00a0]+(?=[.,;:!?)\]])/g,(m,t)=>{
    const next=t.slice(m.index+m[0].length);
    return !/^\.\d/.test(next); // Don't turn "dose .5 mg" into "dose.5 mg".
  });
  // "Q138, pp. 275–276, Figure 41-1" without its pages keeps one comma.
  eraseMatches(v,/[,;](?=[ \t\u00a0]*[,;])/g);
  eraseMatches(v,/(?<=[(\[])[ \t\u00a0]+/g);
  eraseMatches(v,/(?<=[ \t\u00a0])[ \t\u00a0]+/g);
  v=view(false);
  for(const match of v.text.matchAll(/(?<!\.)\.[ \t\u00a0]*\.(?![.\d])/gu)){
    erase(v,match.index+1,match.index+match[0].length);
  }
  // Original characters stay in their original units for saved quotations.
  const byNode=new Map();
  for(const i of hidden){const [node,offset]=locations[i];if(!byNode.has(node))byNode.set(node,[]);byNode.get(node).push(offset);}
  for(const [node,offsets] of byNode){
    const spans=[];
    for(const offset of offsets.sort((a,b)=>a-b)){
      const last=spans.at(-1);if(last&&last[1]===offset)last[1]++;else spans.push([offset,offset+1]);
    }
    for(const [start,end] of spans.reverse()){
      if(end<node.length)node.splitText(end);
      const removed=start?node.splitText(start):node,wrap=document.createElement('span');
      wrap.className='reading-cite-gap';wrap.hidden=true;removed.before(wrap);wrap.append(removed);
    }
  }
}
function disclosure(title,cls){
  const d=document.createElement('details'),s=document.createElement('summary');d.className=cls;
  s.className='reading-disclosure-title';s.dataset.readerMetadata='reading-layout';s.dir='auto';
  if(title!==undefined)s.textContent=title;
  d.append(s);return d;
}
function practiceFold(he=false){
  const d=disclosure(he?'נוהג עדכני':'Current practice','study-current-practice');
  d.firstElementChild.dataset.readerMetadata='study-heading';
  return d;
}
const generatedSelector='[data-reader-metadata]';
// "**Angina: drugs first** (ESC, 2024)": a paragraph that is a name, with its source behind it. Returns the name's node.
const nameSource=/^\s*[([][^()[\]]*(?:\b(?:19|20)\d{2}\b|\bpp?\.\s*\d|\b\d+e\b|\bTable\s+\d)[^()[\]]*[)\]]\.?$/u;
function nameLead(node){
  const lead=node?.matches?.('p')&&node.querySelector(':scope > strong,:scope > em,:scope > span > strong');
  if(!lead||node.querySelector('img,svg'))return null;
  let rest='';
  const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);
  for(let text;text=walker.nextNode();){
    if(lead.contains(text)||text.parentElement.closest(generatedSelector+',.reading-source-former,[hidden]'))continue;
    if(text.data.trim()&&lead.compareDocumentPosition(text)&Node.DOCUMENT_POSITION_PRECEDING)return null;
    rest+=text.data;
  }
  return !rest.trim()||nameSource.test(rest.trim())?lead:null;
}
function sourceText(node){
  const walker=proseWalker(node,{acceptNode(text){return text.parentElement.closest(generatedSelector)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;}});
  let text='',part;
  while((part=walker.nextNode()))text+=part.data;
  return text.replace(/\s+/g,' ').trim();
}
// The label stays in the text (saved highlights count it) but is read only by screen readers.
// Capitalize only the displayed first letter of an opening whose printed label is folded away.
function capitalizeBoxStart(root){
  const walker=proseWalker(root);
  for(let node;node=walker.nextNode();){
    const skip=node.parentElement.closest('[hidden],.sr-only,.hook-heading,.trap-label,.mcq-trap-prefix,[data-reader-metadata],.reading-source-former,[aria-hidden=true]');
    if(skip&&skip!==root&&root.contains(skip))continue;
    const start=node.data.search(/[\p{L}\p{N}]/u);
    if(start<0)continue;
    if(node.parentElement.closest('.box-initial')||!/^[a-z]/.test(node.data.slice(start)))return;
    const letter=start?node.splitText(start):node;
    if(letter.length>1)letter.splitText(1);
    const span=document.createElement('span');span.className='box-initial';
    letter.before(span);span.append(letter);return;
  }
}
function hideLeadingLabel(container,pattern=practiceLeadRe){
  const walker=proseWalker(container);
  const nodes=[];let total='';
  while(walker.nextNode()){
    const n=walker.currentNode;
    if(n.parentElement.closest(generatedSelector+',summary'))continue;
    nodes.push({n,start:total.length,end:total.length+n.data.length});
    total+=n.data;
  }
  const match=pattern.exec(total);
  if(!match)return null;
  const end=match.index+match[0].length;
  for(const {n,start,end:nodeEnd} of nodes){
    if(end<=start||match.index>=nodeEnd)continue;
    const from=Math.max(0,match.index-start),to=Math.min(n.length,end-start);
    if(to<n.length)n.splitText(to);
    const target=from?n.splitText(from):n;
    const span=document.createElement('span');span.className='sr-only';span.dataset.practicePrefix='';
    target.before(span);span.append(target);
  }
  capitalizeBoxStart(container);
  return match[0].replace(/[:.\s]+$/,'').trim();
}
function hideGenericLabel(container,text){
  const lead=blockLead(text);
  if(lead?.kind==='practice'&&genericPractice.test(lead.label))hideLeadingLabel(container);
}
// Pages with saved-highlight units (Book, Summary, law, articles): fold each current-practice
// note without changing its text, and set traps apart.
function foldPractice(copy){
  const mention=/current (?:practice|guidance|clinical distinction)|נוהג עדכני|פרקטיקה עדכנית/i;
  if(copy.querySelector('[data-study-template="2"]')){
    for(const note of copy.querySelectorAll('.note')){
      if(note.closest('.study-current-practice'))continue;
      const firstP=note.querySelector(':scope > p');
      const title=firstP&&[...firstP.querySelectorAll(':scope > strong, :scope > span > strong')].find(s=>!s.closest(generatedSelector));
      if(title&&blockLead(title.textContent.trim())?.kind==='practice'){
        const details=practiceFold();
        title.hidden=true;note.before(details);details.append(note);
        continue;
      }
      const text=firstP&&sourceText(firstP);
      if(text&&blockLead(text)?.kind==='practice'){
        const details=practiceFold();
        hideGenericLabel(firstP,text);
        note.before(details);details.append(note);
      }
    }
  }else for(const paragraph of copy.querySelectorAll('p,li')){
    if(!mention.test(paragraph.textContent))continue;
    if(paragraph.closest(generatedSelector+',summary,.study-current-practice')||paragraph.querySelector('p,li'))continue;
    const text=sourceText(paragraph),parent=paragraph.parentElement,inCallout=parent.matches('.note,blockquote');
    const at=inCallout&&blockLead(text)?.kind==='practice'?0:text.search(practiceInline);
    if(at)continue;
    // The whole callout belongs to the update when the label opens it.
    const note=inCallout&&parent.firstElementChild===paragraph?parent:paragraph;
    const details=practiceFold();
    if(note.tagName==='LI'){
      details.append(...note.childNodes);
      note.append(details);
      hideGenericLabel(details,text);
    }else{
      note.before(details);
      details.append(note);
      hideGenericLabel(note,text);
    }
  }
  markTraps(copy);
  markLines(copy);
}
// A paragraph that holds only a short bold name is a subtitle. A paragraph that begins with Exam: is what the exam wants;
// beside a Now line it belongs to the Current practice box and keeps its place, and one that ends with a colon stays with
// its list. A bold name right under a subtitle stays bold text: two subtitles never follow each other. So does one that its list completes.
function markLines(copy){
  const plain=el=>sourceText(el).replace(/\s+/g,' ').trim();
  for(const p of copy.querySelectorAll('p:has(strong,b)')){
    if(p.closest('li,table,details,figure,.note,blockquote,.reading-table-title,.study-current-practice,.mistake-trap,.memory-hook,[data-reader-metadata],'+generatedSelector))continue;
    const text=plain(p),bold=[...p.querySelectorAll('strong,b')].find(el=>!el.closest(generatedSelector));
    if(!bold||!text.startsWith(plain(bold)))continue;
    if(/^(?:Exam|בבחינה):/.test(text)){
      const next=p.nextElementSibling;
      if(/(?:^|\s)(?:Now(?:, in Israel)?|היום):|:$/.test(text)||next?.matches('p')&&/^(?:Now(?:, in Israel)?|היום):/.test(plain(next)))continue; // examBoxes in js/reading-layout.js
      p.classList.add('exam-line');bold.classList.add('exam-word');
    }else if(text===plain(bold)&&!/(?:[.:]|\b(?:and|or|when|if|with|has|about))$/.test(text)&&text.split(' ').length<=9&&!p.previousElementSibling?.matches('h3,h4'))p.classList.add('reading-subtitle');
  }
  // A name right above another name has nothing under it. It stays a bold line over the names that follow.
  for(const p of copy.querySelectorAll('p.reading-subtitle[data-content-block="how-to-read"]'))if(p.nextElementSibling?.matches('p.reading-subtitle'))p.classList.remove('reading-subtitle');
  // Of two names of one pattern the longer one is a subtitle too (the PTH is low, the PTH is high or high-normal: causes ...).
  const tail=text=>/:\s+\S+(?:\s+\S+){2,}$/.exec(text)?.[0],named=new Set([...copy.querySelectorAll('p.reading-subtitle')].map(p=>tail(plain(p))).filter(Boolean));
  if(named.size)for(const p of copy.querySelectorAll('p:not(.reading-subtitle):has(> :is(strong,b):only-child)')){
    const text=plain(p);
    if(text===plain(p.firstElementChild)&&text.split(' ').length<=12&&named.has(tail(text))&&!p.closest('li,table,details,.note,blockquote,.study-current-practice'))p.classList.add('reading-subtitle');
  }
}
function markTraps(root){
  for(const el of root.querySelectorAll('p,li')){
    if(el.querySelector('p,li')||el.closest('summary,.mistake-trap,.mcq-option-explanation,'+generatedSelector))continue;
    if(blockLead(el.textContent)?.kind!=='trap')continue;
    const box=el.parentElement?.matches('blockquote,.note')&&el.parentElement.childElementCount===1?el.parentElement:el;
    // A trap inside a note box is already set apart (a How-to-read list: css/content-blocks.css).
    if(box.parentElement?.closest('.note,blockquote,.reader-guidance,.mistake-trap,[data-content-block="how-to-read"]'))continue;
    box.classList.add('mistake-trap');
    if(!box.hasAttribute('dir'))box.dir=textDir(el.textContent);
  }
}
// Explanations and flashcards share the reading boxes without chapter highlight units.
function decorateBlocks(root){
  for(const el of [...root.querySelectorAll('p,li')]){
    if(el.querySelector('p,li')||el.closest('summary,.study-current-practice,.mcq-option-explanation,'+generatedSelector))continue;
    const lead=blockLead(el.textContent);
    if(lead?.kind!=='practice')continue;
    const box=el.parentElement?.matches('blockquote,.note')&&el.parentElement.firstElementChild===el?el.parentElement:el;
    const dir=textDir(el.textContent),he=dir==='rtl';
    const fold=document.createElement('div'),heading=document.createElement('h3');
    fold.className='study-current-practice';fold.dir=dir;fold.lang=he?'he':'en';
    heading.className='hook-heading';heading.dataset.readerMetadata='study-heading';
    heading.innerHTML=HazzardIcon('warning')+(he?'נוהג עדכני':'Current practice');
    fold.append(heading);
    if(box.tagName==='LI'){
      const body=document.createElement('div');body.className='reader-guidance';body.dir=dir;
      body.append(...box.childNodes);fold.append(body);box.append(fold);
    }else{
      box.classList.add('reader-guidance');box.dir=dir;box.before(fold);fold.append(box);
    }
    if(genericPractice.test(lead.label))hideLeadingLabel(fold);
  }
  markTraps(root);
}
// What is known about a chapter picture: its size, and the title printed on it (or 1 when the chapter text carries the title).
const pictureInfo=image=>window.HazzardChapterImages?.[(image.dataset.src||image.getAttribute('src')||'').split('/').pop()];
  return {keepQuantities,nameLead,learnWords,writtenWord,layOutReadableBlocks,insertReadableBreak,editorial,searchableHit,searchMetadata,passageTarget,compStem,extractCompanionTokens,scoreCompanionCandidate,layoutText,layoutElement,cleanSourceGaps,pictureInfo,nonProseSelector,isProseNode,isProseRange,proseWalker,formatHebrewReferences,formatSourceItem,tidyBrackets,isolateMixedText,renderMarkdown,prepareMarkdown,smoothPageMarkers,searchText,searchBlocks,applyLayout,prepareChapterText,formatReadEndMatter,placeOpeningPage,presentChapter,headingLabel,wrapInlineCitations,sizePageMarks,isCitationAside,withoutCitationAsides,PAGE_LIST,
    capitalizeBoxStart,BLOCK_LABEL,PRACTICE_LABEL,blockLead,textDir,disclosure,practiceFold,sourceText,foldPractice,decorateBlocks};
})();
