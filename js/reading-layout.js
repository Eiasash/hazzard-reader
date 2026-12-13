/* Reading presentation. Original passages, test prompts and mark units stay in the DOM. */
window.HazzardReading = (() => {
  const clean=text=>String(text||'').replace(/[\u2060\u200e\u200f]/g,'').replace(/\s+/g,' ').trim();
  const rtl=node=>node.closest('[dir]')?.dir==='rtl'||HazzardChapterContent.textDir(clean(node.textContent))==='rtl';
  function meta(tag,cls,text){
    const e=document.createElement(tag);e.className=cls;e.dataset.readerMetadata='reading-layout';e.dir='auto';
    if(text!==undefined)e.textContent=text;
    return e;
  }
  function makeLink(label,href,cls){
    const a=meta('a',cls,label);a.href=href;
    if(a.origin!==location.origin){a.target='_blank';a.rel='noopener noreferrer';}
    return a;
  }
  const disclosure=(title,cls)=>HazzardChapterContent.disclosure(title,cls);
  function sourceLabel(node){
    return clean(node.getAttribute('aria-label')||node.textContent);
  }
  function questionIds(node){
    const map=new Map();
    for(const a of node.querySelectorAll('a[href*="chapter=bank"]')){
      if(!HazzardChapterContent.isProseNode(a))continue;
      const params=new URL(a.href).searchParams,id=params.get('q');
      const ids=id?[id]:(params.get('session')||'').split(',');
      for(const key of ids)if(/^mcq-[\da-f]{24}$/.test(key))map.set(key,'');
    }
    return map;
  }
  let pastSittings;
  function sittings(){
    const fromHome=()=>HazzardStudyHome.catalog().then(rows=>new Map(rows.filter(q=>q.kind==='past').map(q=>[q.id,q.t])));
    return pastSittings||=(window.HazzardEarlyFetch?.has('data/home-question-summary.json')?fromHome():
      HazzardEvidence.readerIndex().then(data=>new Map(Object.entries(data.years))).catch(fromHome))
      .catch(error=>{pastSittings=null;throw error;});
  }
  function labelAsked(link,ids,byId){
    const years=[...new Set(ids.map(id=>byId.get(id)?.slice(0,4)).filter(Boolean))].sort().reverse().join(', ');
    link.textContent=HazzardEvidence.askedLabel(ids.length);
    link.title=years;
    link.setAttribute('aria-label',[HazzardEvidence.askedDescription(ids.length),years].filter(Boolean).join(' \u00b7 '));
  }
  function asked(map,years,keepAll=false){
    const ids=[...new Set([...map.keys()].map(HazzardMCQ.currentId))]
      .filter(id=>!HazzardMCQ.retired(id)&&!HazzardMCQ.excluded(id));
    const a=makeLink('Exam questions',HazzardMCQ.setURL(ids),'reading-asked');a.dir='ltr';a.lang='en';
    if(ids.length)labelAsked(a,ids,new Map());
    sittings().then(byId=>{
      const matched=ids.filter(id=>byId.has(id)&&(!years?.size||years.has(byId.get(id).slice(0,4))));
      const session=keepAll||!matched.length?ids:matched;
      const url=new URL(a.href);
      url.searchParams.set('session',session.join(','));
      a.href=url;
      if(session.length)labelAsked(a,session,byId);
    }).catch(()=>{});
    return a;
  }
  let nextSourcePopup=0;
  function sourceFooter(sources,exam,he){
    const footer=meta('div','reading-section-footer');footer.dir=he?'rtl':'ltr';
    if(sources.size){
      const line=disclosure('Sources','reading-sources');line.firstElementChild.insertAdjacentHTML('afterbegin',HazzardIcon('link'));line.dataset.readerMetadata='reading-layout';line.dir=he?'rtl':'ltr';
      const pages=[],others=[];
      for(const v of sources.values())(v.page?pages:others).push(v);
      const groups=[];
      if(pages.length){
        pages.sort((a,b)=>a.page-b.page);
        const runs=[];
        for(const page of pages){
          const run=runs.at(-1),prev=run?.at(-1);
          if(prev&&prev.chapter===page.chapter&&prev.page+1===page.page)run.push(page);
          else if(prev?.href!==page.href)runs.push([page]);
        }
        const book=meta('span','reading-book-pages');
        book.append(he?'הזארד עמ׳ ':(pages.length===1?'Hazzard p. ':'Hazzard pp. '));
        runs.forEach((run,i)=>{
          if(i)book.append(', ');
          const first=run[0],last=run.at(-1);
          if(run.length===1){
            book.append(makeLink(String(first.page),first.href,'source-item reading-page-trigger'));
          }else{
            const button=meta('button','source-item reading-page-trigger reading-page-range',first.page+'–'+last.page);
            const popup=meta('div','reading-page-choice');popup.popover='auto';popup.id='reading-page-choice-'+(++nextSourcePopup);
            button.type='button';button.setAttribute('popovertarget',popup.id);button.setAttribute('aria-haspopup','dialog');
            const title=(he?'בחירת עמוד':'Choose a printed page');
            popup.setAttribute('role','dialog');popup.setAttribute('aria-label',title);
            popup.append(meta('p','reading-page-choice-title',title));
            const choices=meta('ul','reading-page-choices');
            for(const page of run){
              const row=meta('li','');
              row.append(makeLink(String(page.page),page.href,'source-page-choice'));choices.append(row);
            }
            popup.append(choices);
            const close=meta('button','reading-page-close',he?'סגירה':'Close');close.type='button';
            close.setAttribute('popovertarget',popup.id);close.setAttribute('popovertargetaction','hide');popup.append(close);
            button.setAttribute('aria-label',title+' '+first.page+'–'+last.page);book.append(button);footer.append(popup);
          }
        });
        groups.push(book);
      }
      let hasBook=pages.length>0;
      for(const v of others){
        let label=clean(v.text).replace(/^[\s,;·]+|[\s,;·]+$/g,'');
        if(!/[\p{L}\p{N}]/u.test(label))continue;
        label=label.replace(/^not in Hazzard\s+(?:chapter|ch\.?)\s*\d+\s*:\s*/i,'');
        if(hasBook){
          label=label.replace(/;\s*Hazzard(?:['’]s)?\s+8e\s*$/i,'').replace(/^Hazzard\s+(?=ch(?:apter)?\.?\s*\d)/i,'');
          if(/^(?:not from Hazzard|Hazzard|pp?\.?|table|figure)$/i.test(label)||pages.some(v=>String(v.page)===label))continue;
        }
        const edition=label.match(/^Hazzard(?:['’]s)?\s+8(?:e\b|th\s+ed(?:ition)?\.)\s*[,.:;–—-]?\s*/i);
        if(edition){
          if(hasBook){label=label.slice(edition[0].length).trim();if(!label)continue;}
          hasBook=true;
        }
        groups.push(v.href?makeLink(label,v.href,'source-item'):meta('span','source-item',label));
      }
      if(groups.length){
        groups.forEach((g,i)=>{if(i)line.append(' · ');line.append(g);});
        footer.append(line);
      }
    }
    if(exam.size)footer.prepend(asked(exam));
    return footer;
  }
  const sourcesSelect='.inline-cite-group,.study-source-cite,.hams-cite,cite.study-locator,.study-source-link,a.cite-line,a.pg-cite,a[href^="http"]';
  const hamsPage=String.raw`\d+(?:\.e\d+)?`;
  const hamsRange=String.raw`${hamsPage}(?:\s*[\u2013\u2014\u2212-]\s*${hamsPage})?`;
  const hamsEdition=/^\(?(?:From\s+)?Ham['’]s\s+8e\b(?:,\s*|\s+)?/i;
  const hamsCitation=new RegExp(String.raw`^\(?(?:From\s+)?Ham['’]s\s+8e(?:,\s*|\s+\(?)(?:pp?\.)\s+(${hamsRange}(?:,\s*${hamsRange})*)\)*$`,'i');
  function addSource(sources,text,href){
    text=clean(text).replace(/^(?:(?:Sources?|References?|מקור(?:ות)?)\s*:\s*|From\s+(?=Ham['’]s))/iu,'')
      .replace(/^[\s,;·:.]+|[\s,;·:.]+$/g,'');
    if(!/[\p{L}\p{N}]/u.test(text))return;
    const match=href?.match(/[?&]chapter=(\d+)#p(\d+)$/);
    if(match){
      const locator=text.match(new RegExp(String.raw`\bpp?\.?\s*(`+HazzardChapterContent.PAGE_LIST+')','iu'))?.[1]||text;
      const [first,...rest]=[...locator.matchAll(/(\d+)(?:\s*[–—−-]\s*(\d+))?/g)].map(m=>[Number(m[1]),Number(m[2]||m[1])]);
      const page=Number(match[2]),chapter=match[1];
      const ranges=first?.[0]===page?[first,...rest]:[];
      sources.set(href,{text,href,chapter,page});
      for(const [start,stop] of ranges){
        if(stop<start||stop-start>50)continue;
        for(let n=start;n<=stop;n++){
          const link='?chapter='+chapter+'#p'+n;
          sources.set(link,{text,href:link,chapter,page:n});
        }
      }
      return;
    }
    const key=href?new URL(href,location.href).href:text.toLowerCase().replace(/[–—−]/g,'-').replace(/['’]/g,"'");
    if(!sources.has(key))sources.set(key,{text,href});
  }
  function collectSourceLine(line,sources){
    const remaining=line.cloneNode(true),links=[...remaining.querySelectorAll('a[href]:not(.study-abbr)')];
    for(const a of links){
      if(!a.href.includes('chapter=bank'))addSource(sources,sourceLabel(a),a.getAttribute('href'));
      a.replaceWith(' · ');
    }
    for(const text of remaining.textContent.split(/\s*[;·]\s*|,\s*(?=[);])/))
      if(!/^(?:(?:Sources?|References?)\s*:)?[\s(),.]*$/i.test(text))addSource(sources,text);
  }
  // Extract or rewrite a prose range only when it contains no graphic, formula or source block.
  function proseOnly(el){
    return HazzardChapterContent.isProseNode(el)&&[...el.querySelectorAll('*')].every(HazzardChapterContent.isProseNode);
  }
  function collectSources(node,sources){
    const put=(text,href)=>addSource(sources,text,href);
    const selected=node.matches(sourcesSelect)?[node,...node.querySelectorAll(sourcesSelect)]:node.querySelectorAll(sourcesSelect);
    for(const cite of selected){
       if(!proseOnly(cite)||cite.closest('.section-sources,.reading-section-footer,.reading-source-former,.study-abbr,nav,.law-source-index,.law-source-directory,[data-reader-metadata="abbr-expansion"]'))continue;
      if(cite.closest('details')!==node.closest('details')&&node.tagName!=='DETAILS')continue;
      if(cite.querySelector('img')||cite.matches('a')&&cite.closest('summary'))continue;
      const links=cite.matches('a[href]')?[cite]:[...cite.querySelectorAll('a[href]:not(.study-abbr)')];
      // An external link is a source when labelled as a citation or placed at the end of a teaching block.
      if(cite.matches('a[href^="http"]')&&!cite.closest('.memory-aid-source,.clinical-sources,.law-sources')&&
        !/(?:source|guidelin|circular|label|trial|study|review|MoH|Harrison|Hazzard|et al|20\d{2}|עמ[׳״']|ברוקדייל|למ[״״\u0022]ס|משרד הבריאות|חוזר|נוהל|תקנות|חוק)/i.test(sourceLabel(cite))){
        const after=document.createRange();after.selectNodeContents(node);after.setStartAfter(cite);
        if(/[\p{L}\p{N}]/u.test(after.toString()))continue;
      }
      if(links.some(a=>a.href.includes('chapter=bank')))continue;
      if(links.length){
        for(const a of links)put(sourceLabel(a),a.getAttribute('href'));
        // Keep mixed named/linked references intact. Names carry information a bare page link cannot express.
        if(cite!==links[0]){
          const remaining=cite.cloneNode(true);for(const a of remaining.querySelectorAll('a'))a.remove();
          const tail=clean(remaining.textContent).replace(/^[\s()[\],;·–—-]+|[\s()[\],;·–—-]+$/g,'');
          if(tail&&/[\p{L}]{3,}/u.test(tail)&&!/^(?:and|or|see)$/i.test(tail))put(tail,null);
        }
      }else put(sourceLabel(cite),null);
      if(cite.matches('.study-source-cite')&&!/^\s*[([]/.test(cite.textContent)){
        const following=cite.nextSibling?.textContent||'';
        if(/^\s*(?:recommend|describ|report|lists?\b|state|suggest|found|advise)/i.test(following))
          cite.after(meta('span','reading-attribution',/^Harrison|^Hazzard|^Ham[’']/i.test(cite.textContent)?'The textbook':'The authors'));
      }
      cite.classList.add('reading-source-former');
    }
  }
  // Remove only the typography belonging to relocated citations. A snapshot of the
  // inline text lets a space, preposition and citation live in different mark spans.
  function cleanSourceGaps(root){
    const selector='p,li,td,th,dd,dt,blockquote,figcaption,.mcq-option-rationale,.study-current-practice,.reader-guidance,.study-inline-body';
    const blocks=new Set();
    for(const source of root.querySelectorAll('.reading-source-former')){
      if(!HazzardChapterContent.isProseNode(source))continue;
      const block=source.closest(selector);
      if(block&&(block===root||root.contains(block)))blocks.add(block);
    }
    for(const block of blocks)cleanBlock(block,selector);
  }
  function cleanBlock(block,selector){
    const bare='\ue000',aside='\ue001',boundary='\ue002';
    const chars=[],locations=[],sourceNodes=new Map(),hidden=new Set(),walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
    let lastSource=null;
    for(let node;node=walker.nextNode();){
      const el=node.parentElement;
      if(!HazzardChapterContent.isProseNode(el)||el.closest(selector)!==block){if(chars.at(-1)!==boundary){chars.push(boundary);locations.push(null);}lastSource=null;continue;}
      const source=el.closest('.reading-source-former');
      if(source){
        if(source!==lastSource){
          const literal=clean(source.textContent);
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
      const edition=clean(source.textContent).match(/^(Harrison|Hazzard|Ham[’']s)\b/i);
      const at=v.positions.indexOf(offset);
      if(!edition||chars[offset]!==bare||at<0||source.dataset.readingSubject||source.parentElement.closest('.reading-source-former'))continue;
      const before=v.text.slice(Math.max(0,at-90),at),after=v.text.slice(at+1,at+100);
      // In edition comparisons the *name* is teaching: "fourfold in Hazzard;
      // Harrison: threefold". Strip the edition locator, retain the attribution.
      if(!(/\b(?:in|by|from|according to|per)\s*$/i.test(before)||/^\s*(?::\s*[\p{L}\p{N}]|(?:gives?|prints?|describes?|reports?)\b)/iu.test(after)))continue;
      if(source.nextElementSibling?.matches('.reading-attribution')||source.previousSibling?.classList?.contains('reading-attribution'))continue;
      const name=edition[1],estimate=/\b(?:thousand|million|billion)\s+in\s*$/i.test(before);
      source.before(meta('span','reading-attribution',name+(estimate?'’s estimate':'')));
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
      const label=clean(source.textContent),noun=/^table/i.test(label)?'table':/^fig/i.test(label)?'figure':
        /^(?:Harrison|Hazzard|Ham[’'])/i.test(label)?'textbook':'source';
      const subject=(!left||/[.!?]$/.test(left)?'The ':'the ')+noun;
      if(!source.dataset.readingSubject){
        source.after(meta('span','reading-attribution',' '+subject+' '));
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
    eraseMatches(v,/\s+[—–·]\s*(?=[\ue000\ue001](?:\s*[\ue000\ue001])*\s*(?:[.,;:)\]]|$))/g);
    eraseMatches(v,/,\s*(?=[\ue000\ue001](?:\s*[\ue000\ue001])*\s*\.(?:\s|$))/g);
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
    eraseMatches(v,/(?<=[(\[])[ \t\u00a0]+/g);
    eraseMatches(v,/(?<=[ \t\u00a0])[ \t\u00a0]+/g);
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
  const sourceLine=/^(?:Sources?|References?|מקור(?:ות)?)\s*:/iu;
  const tested=/^(?:Tested|Asked|נשאל(?:ו)?)\s*:/i;
  const yearRange=/^(?:20\d{2})(?:\s*[,–—-]\s*20\d{2})*$/;
  function tableSources(node,sources,exams){
    for(const table of [node,...node.querySelectorAll('table')]){
      if(!table.matches('table'))continue;
      const column=[...table.tHead?.rows[0]?.cells||[]].find(th=>/^(?:Pages?|מקור)\s*\/\s*(?:Asked|נשאל)$/iu.test(clean(th.textContent)));
      if(!column)continue;
      const legal=/מקור/u.test(column.textContent);
      column.classList.add('reading-source-former');
      const index=column.cellIndex;
      for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
        const cell=row.cells[index];
        if(!cell||cell.classList.contains('reading-source-former'))continue;
        const linked=questionIds(cell),years=new Set();
        const [refs,rawYears='']=clean(cell.textContent).split(/\s*·\s*(?=(?:20\d{2}|Asked\b|נשאל|—$))/i);
        const when=rawYears.replace(tested,'').trim();
        if(!linked.size&&yearRange.test(when))for(const m of when.matchAll(/20\d{2}/g))years.add(m[0]);
        const refsLinks=cell.querySelectorAll('a[href]:not([href*="chapter=bank"])');
        for(const a of refsLinks)addSource(sources,sourceLabel(a),a.getAttribute('href'));
        if(!refsLinks.length&&/[\p{L}\p{N}]/u.test(refs)&&!yearRange.test(refs)&&!/^(?:not asked|asked\b|none|no)/i.test(refs))addSource(sources,refs);
        cell.classList.add('reading-source-former');
        const value=row.cells[index-1];
        if(value&&legal&&yearRange.test(when)){
          const date=meta('small','reading-row-year','נשאל: ');
          date.dir='rtl';date.lang='he';
          const displayYears=[...new Set(when.match(/20\d{2}/g))].sort().reverse();
          const yearsLabel=meta('bdi','',displayYears.join(', '));yearsLabel.dir='ltr';
          date.append(yearsLabel);value.append(date);
        }else if(value&&(linked.size||years.size&&exams.size)){
          const mark=asked(linked.size?linked:exams,years);
          mark.classList.add('reading-row-asked');
          value.append(' ',mark);
        }
      }
    }
  }
  function sectionFooter(nodes,container){
    const sources=new Map(),exams=new Map(),folds=[];
    const lesson=container.matches('.law-lesson');
    const article=lesson&&container.closest('[data-chapter-id=articles]');
    const insideHook=container.matches('.memory-hook-body');
    for(const node of nodes){
      for(const block of [node,...node.querySelectorAll('li,p')]){
        if(!proseOnly(block)||block.closest('.law-sources,.clinical-sources,.reading-sources'))continue;
        if(!insideHook&&block.closest('.memory-hook-body'))continue;
        const text=clean(block.textContent);
        if(block.matches('p,li')){
          if(block.classList.contains('section-sources')||sourceLine.test(text)){
            // A Hebrew source paragraph sometimes continues into a separate teaching note.
            if(/^מקור:/u.test(text)){
              const boundary=block.textContent.search(/(?<=\.)\s+(?=(?:הערה חשובה|מעביר לבתי החולים)(?:\s|:))/u);
              if(boundary>0){
                addSource(sources,block.textContent.slice(0,boundary));
                const range=sliceContents(block,0,boundary);
                const cite=document.createElement('span');cite.className='reading-source-former';
                if(range){cite.append(range.extractContents());range.insertNode(cite);}
                continue;
              }
            }
            collectSourceLine(block,sources);block.classList.add('reading-source-former');continue;
          }
          const parts=block.querySelectorAll('a.exam-chip');
          const badgeOnly=parts.length&&clean([...parts].map(a=>a.textContent).join(' '))===text;
          if(tested.test(text)||badgeOnly||block.matches('.memory-aid-source')){
            const ids=questionIds(block);
            if(ids.size){
              for(const entry of ids)exams.set(...entry);
              if(block.matches('.memory-aid-source'))collectSourceLine(block,sources);
              block.classList.add('reading-tested-former');continue;
            }
          }
          if(block.matches('.memory-aid-source')){
            collectSourceLine(block,sources);block.classList.add('reading-source-former');
          }
        }
      }
      for(const badge of [node,...node.querySelectorAll('.exam-evidence')]){
        const ids=HazzardEvidence.badgeEntries(badge);
        if(!ids?.length||lesson&&!article)continue;
        for(const [id] of ids)exams.set(id,'');
        badge.classList.add('reading-tested-former');
      }
    }
    for(const node of nodes){
      if(node.matches('.reading-source-former,.reading-tested-former'))continue;
      if(node.matches('.law-sources,.clinical-sources')){folds.push(node);continue;}
      for(const fold of node.querySelectorAll('.clinical-sources'))folds.push(fold);
      tableSources(node,sources,exams);
      collectSources(node,sources);
      for(const code of node.querySelectorAll('code:is(.language-flow,.language-chart)')){
        const chart=code.matches('.language-chart')?code.textContent.split('\n').map(line=>line.split('|')):[];
        const prose=chart.length?chart.map(cells=>cells.length===3&&hamsCitation.test(clean(cells[2]))?
          cells.slice(0,2).join('|'):cells.join('|')).join('\n'):code.textContent;
        HazzardChapterContent.withoutCitationAsides(prose,text=>addSource(sources,text));
        for(const cells of chart)if(cells.length===3)addSource(sources,cells[2]);
      }
      if(node.querySelector('.reading-source-former'))cleanSourceGaps(node);
    }
    for(const fold of folds){
      for(const a of fold.querySelectorAll('a[href]')){
        sources.delete(new URL(a.href).href);
      }
    }
    const last=nodes.at(-1);
    if(!last||!(sources.size||exams.size||folds.length))return;
    const footer=sourceFooter(sources,article?new Map():exams,rtl(last));
    if(article&&exams.size)footer.append(asked(exams,undefined,true));
    const generated=footer.querySelector('.reading-sources'),first=folds.shift();
    last.after(footer);
    if(first){
      first.open=false;
      for(const fold of folds){first.append(...[...fold.children].filter(el=>!el.matches('summary')));fold.hidden=true;}
      if(generated){first.append(...[...generated.childNodes].slice(1));generated.replaceWith(first);}else footer.append(first);
    }
    if(!footer.childElementCount){footer.remove();return;}
    if(nodes.every(n=>n.hasAttribute('data-reading-full-only')))footer.dataset.readingFullOnly='1';
    if(nodes.every(n=>n.hasAttribute('data-reading-quick-only')))footer.dataset.readingQuickOnly='1';
  }
  function sourceSections(container){
    if(!HazzardChapterContent.isProseNode(container)||container.dataset.readingSources)return;
    container.dataset.readingSources='1';
    let nodes=[];
    const flush=()=>{if(nodes.length)sectionFooter(nodes,container);nodes=[];};
    for(const node of [...container.children]){
      if(!node.matches('pre:has(>code:is(.language-flow,.language-chart))')&&!HazzardChapterContent.isProseNode(node))continue;
      if(node.matches('.law-lessons')){flush();continue;}
      if(node.matches('h1,h2,h3,h4')&&(!nodes.length||node.matches('h1,h2')||container.matches('.hams-notes'))){flush();nodes.push(node);continue;}
      if(node.matches('summary,[hidden],nav,.reading-section-footer,.reading-past-list'))continue;
      if(node.matches('details')&&!node.matches('.clinical-sources,.law-sources')){
        if(node.matches('.study-self-check'))sourceSections(node);
        continue;
      }
      if(node.matches('[data-reader-metadata]')&&!node.matches('.exam-evidence,.law-sources,.study-memory,.hams-visual-caption,pre'))continue;
      if(node.matches('div:not(.hams-notes),section')&&node.querySelector(':scope>h2,:scope>h3,:scope>h4')){
        flush();sourceSections(node);continue;
      }
      nodes.push(node);
    }
    flush();
  }
  function foldRun(heading,cls){
    const d=disclosure('',cls);
    delete d.firstElementChild.dataset.readerMetadata;
    heading.before(d);d.firstElementChild.append(heading);
    while(d.nextSibling&&!d.nextSibling.matches?.('h2,details.study-numbers,details.study-test,details.study-group,details.study-cram,details.reading-extra,.study-flashcards,.chapter-nav,.chapter-exam-membership'))
      d.append(d.nextSibling);
    return d;
  }
  function tableFor(list,he){
    const items=[...list.children];
    if(items.length<2||items.some(li=>li.tagName!=='LI'||li.querySelector('ol,ul,table,details')))return;
    const pairs=items.map(li=>{
      const block=li.childElementCount===1&&li.firstElementChild.matches('p')?li.firstElementChild:li;
      const lead=block.firstElementChild;
      if(!lead||!lead.matches('strong,b')||clean(block.firstChild?.textContent)!==clean(lead.textContent))return null;
      if(!/[\\d%]/.test(block.textContent)||clean(lead.textContent).length>85)return null;
      const remaining=clean(block.textContent.slice(lead.textContent.length));return remaining&&[li,block,lead];
    });
    if(pairs.some(p=>!p)||!proseOnly(list))return;
    const table=document.createElement('table');table.className='reading-number-table';table.dir=he?'rtl':'auto';
    const body=table.createTBody();
    for(const [li,block,label] of pairs){
      const row=body.insertRow(),th=document.createElement('th');th.scope='row';th.append(label);row.append(th);
      const td=row.insertCell();td.append(...block.childNodes);
      if(li.id)row.id=li.id;
    }
    list.replaceWith(table);
  }
  function limitBold(root){
    for(const p of root.querySelectorAll('p,li')){
      const strong=[...p.querySelectorAll('strong,b')].filter(b=>proseOnly(b)&&b.closest('p,li')===p&&!b.closest('summary,[data-reader-metadata],a,.reading-source-former'));
      const key=strong.find(b=>/\p{L}/u.test(b.textContent)&&!(/^[\d\s–.,%<>≤≥+−]+$/.test(b.textContent)));
      for(const b of strong)if(b!==key)b.classList.add('reading-plain');
    }
  }
  // Convert only a complete, ordered "Item 1 ...; item 2 ..." scoring list. Every word comes from the original passage.
  function sliceContents(container,start,end){
    const range=document.createRange(),walker=document.createTreeWalker(container,NodeFilter.SHOW_TEXT);
    let n,at=0;
    while(n=walker.nextNode()){
      if(start>=at&&start<at+n.length)range.setStart(n,start-at);
      if(end>at&&end<=at+n.length){range.setEnd(n,end-at);return range;}
      at+=n.length;
    }
    return null;
  }
  function flowPassages(copy,register){
    const segmenter=window.Intl?.Segmenter?new Intl.Segmenter(undefined,{granularity:'sentence'}):null;
    for(const p of copy.querySelectorAll('p')){
      if(p.closest('[data-reader-metadata],details,table,.study-question-row,.law-sources,.memory-aid')
          ||p.querySelector('img,button,br,details')||p.matches('.study-tested-line')||p.hasAttribute('data-unit'))continue;
      const text=p.textContent;
      if(!segmenter||text.length<550||text.includes('Tested:')||!proseOnly(p))continue;
      const ends=[...segmenter.segment(text)].map(part=>part.index).filter(i=>i>0&&
        !/(?:\b(?:p[pg]?|fig|ch|no|vs|al|Dr|Mr|Mrs|St|et)|(?:\b[A-Z]\.)+[A-Z])\.\s*$/i.test(text.slice(Math.max(0,i-12),i))&&
        !/^\s*[\d([)\]]/.test(text.slice(i)));
      if(ends.length<4)continue;
      const split=ends.filter((_,i)=>i%3===2);
      let end=text.length;
      for(const pos of split.reverse()){
        const range=sliceContents(p,pos,end);if(!range)continue;
        const part=document.createElement('p');for(const attr of ['lang','dir'])if(p.hasAttribute(attr))part.setAttribute(attr,p.getAttribute(attr));
        part.append(range.extractContents());p.after(part);
        if(register)for(const unit of part.querySelectorAll('span[data-unit]'))register(unit);
        end=pos;
      }
    }
  }
  function legalSources(copy,register){
    for(const p of copy.querySelectorAll('p,li')){
      if(p.closest('[data-reader-metadata],.law-sources,.study-question-row')||p.querySelector('li,p,table,details'))continue;
       const text=p.textContent;if(!/(?:סעיף|סעיפי|עמ[׳'״]|נוהל|חוזר|§)/u.test(text)||!proseOnly(p))continue;
      const stack=[],matches=[];
      for(let i=0;i<text.length;i++){
        if(text[i]==='(')stack.push(i);
        else if(text[i]===')'&&stack.length){
          const j=stack.pop();if(stack.length)continue;
          const inside=clean(text.slice(j+1,i));
           const legal=/^§{1,2}\s*[\dא-ת()–—, /-]+$/u.test(inside)&&!/[א-ת]{4}/u.test(inside);
           if(inside.length<115&&(legal||/^(?:סעי(?:ף|פים)|עמ[׳'״]|חוזר|נוהל)\s/u.test(inside))&&/\d/.test(inside)&&
             !/[.!?]\s+[א-ת]{3}/u.test(inside))matches.push([j,i+1]);
        }
      }
      for(const [start,end] of matches.reverse()){
        const range=sliceContents(p,start,end);if(!range||range.commonAncestorContainer.parentElement?.closest('a,.study-source-cite,.inline-cite-group'))continue;
        const tag=document.createElement('span');tag.className='study-source-cite';tag.dir='rtl';
        tag.append(range.extractContents());range.insertNode(tag);
        if(register)for(const unit of tag.querySelectorAll('span[data-unit]'))register(unit);
      }
    }
  }
  function numberedItems(copy,register){
    for(const owner of copy.querySelectorAll('p,li')){
      if(owner.querySelector('li,p,table,details')||owner.closest('[data-reader-metadata],.study-numbers,.reading-section-footer'))continue;
      const text=owner.textContent,matches=[...text.matchAll(/(?:^|[.;]\s+)(?:and\s+)?(item\s+(\d+))\s+/gi)];
      if(matches.length<3||matches.some((m,i)=>Number(m[2])!==i+1)||!proseOnly(owner))continue;
      const cut=(start,end)=>sliceContents(owner,start,end)?.extractContents()||document.createDocumentFragment();
      const t=document.createElement('table');t.className='reading-number-table';t.dir='auto';
      const body=t.createTBody();let end=text.length;
      for(let i=matches.length-1;i>=0;i--){
        const m=matches[i],labelAt=m.index+m[0].toLowerCase().indexOf(m[1].toLowerCase()),descAt=labelAt+m[1].length;
        const detail=cut(descAt,end),label=cut(labelAt,descAt),row=body.insertRow(0);
        const th=document.createElement('th');th.scope='row';th.append(label);row.append(th);row.insertCell().append(detail);
        end=labelAt;
      }
      if(owner.tagName==='LI')owner.append(t);else owner.after(t);
      if(register)for(const part of t.querySelectorAll('span[data-unit]'))register(part);
    }
  }
  function comparePopulation(copy){
    const headings=[...copy.querySelectorAll('h3')],now=headings.find(h=>/ישראל בשנת/.test(h.textContent)),then=headings.find(h=>/שנתון ברוקדייל/.test(h.textContent));
    const first=now?.nextElementSibling?.querySelector(':scope>li'),second=then?.nextElementSibling?.querySelector(':scope>li');
    if(!first||!second||!/האוכלוסייה/.test(first.textContent)||!/חלקם באוכלוסייה/.test(second.textContent))return;
    const rows=[first,second],years=rows.map(li=>clean(li.textContent).match(/בסוף\s+(20\d{2})/)?.[1]);
    if(!years.every(Boolean)||years[0]===years[1])return;
    const t=document.createElement('table');t.className='reading-number-table';t.dir='rtl';
    const h=t.createTHead().insertRow();
    for(const label of ['שנה','בני 65 ומעלה בישראל']){const th=meta('th','',label);th.scope='col';h.append(th);}
    const body=t.createTBody(),sources=new Map();
    rows.forEach((li,i)=>{
      const tr=body.insertRow(),year=meta('th','',years[i]);year.scope='row';tr.append(year);
      const cell=tr.insertCell();cell.append(...li.childNodes);li.remove();
      for(const a of cell.querySelectorAll('a[href^="http"]'))if(HazzardChapterContent.isProseNode(a))sources.set(a.href,{text:sourceLabel(a),href:a.href});
    });
    now.after(t);if(sources.size)t.after(sourceFooter(sources,new Map(),true));
  }
  function labelTableGuidance(copy){
    const words=text=>(text.toLowerCase().match(/\p{L}+/gu)||[]).filter(word=>word!=='of').sort().join(' ');
    for(const paragraph of copy.querySelectorAll('p:has(>strong:only-child)')){
      const title=clean(paragraph.textContent);
      if(title!==clean(paragraph.firstElementChild.textContent))continue;
      const next=paragraph.nextElementSibling,heading=paragraph.previousElementSibling;
      if(/^how to read\b/i.test(title)&&next?.matches('ul,ol')){
        paragraph.dataset.contentBlock='how-to-read';
      }else if(next?.matches('table,.table-wrap')&&heading?.matches('h2,h3,h4')&&
          !/\d/.test(title)&&words(title)===words(heading.textContent)){
        paragraph.dataset.repeatedTableTitle='';
        const table=next.matches('table')?next:next.querySelector('table');
        if(table&&heading.id&&!table.hasAttribute('aria-label')&&!table.hasAttribute('aria-labelledby'))
          table.setAttribute('aria-labelledby',heading.id);
      }
    }
  }
  function arrange(copy,ch,register){
    if(copy.dataset.readingArranged||!/^(\d+s|laws)$/.test(ch))return;
    copy.dataset.readingArranged=ch;
    labelTableGuidance(copy);
    const he=ch==='laws',title=copy.querySelector(':scope>h1');
    flowPassages(copy,register);
    const originals=[...copy.children];
    const authored=originals.find(el=>el.matches('h2')&&/^(?:quick revision\b|quick summary\b|חזרה מהירה(?:\s|$)|תקציר מהיר(?:\s|$))/iu.test(clean(el.textContent)));
    const late=[];
    for(const e of copy.querySelectorAll(':scope>[data-book-quirks]')){
      if(e.matches('details')){e.open=false;e.dataset.readingExtra='quirks';late.push(e);}
      else if(!e.matches('h2')){const d=disclosure(he?'הערות לספר':'Book quirks','reading-extra');e.before(d);d.append(e);d.dataset.readingExtra='quirks';late.push(d);}
    }
    for(const el of originals){
      if(!he&&el.parentElement===copy&&el.matches('details.study-group[data-study-group="israel"]')){
        el.dataset.readingExtra='israel';late.push(el);continue;
      }
      if(el.parentElement!==copy||!el.matches('h2'))continue;
      const text=clean(el.textContent);
      if(/^(past[- ](?:exam|paper) questions?|exam questions|מה (?:נשאל|שאלו))/i.test(text)){
        el.classList.add('reading-past-list');
        for(let n=el.nextElementSibling;n&&!n.matches('h2,details.study-test,details.study-numbers,details.study-cram,.study-flashcards');n=n.nextElementSibling){
          if(n.matches('.chapter-exam-membership,p,ul,ol')&&(!n.querySelector('details.study-self-check')||n.matches('.chapter-exam-membership')))n.classList.add('reading-past-list');
        }
      }
      if(el.id==='hams-8e'||!he&&(HazzardStudyPage.israelHeading(el)||/^(?:israeli? context|in israel)/i.test(text))){
        const d=foldRun(el,'reading-extra');d.dataset.readingExtra=el.id==='hams-8e'?'hams':'israel';late.push(d);
      }else if(/^(?:book quirks|quirks (?:in|of) the book|הערות לספר)/iu.test(text)){
        const d=foldRun(el,'reading-extra');d.dataset.readingExtra='quirks';late.push(d);
      }
    }
    const numbers=copy.querySelector(':scope > #study-key-numbers');
    const test=copy.querySelector(':scope > details.study-test,:scope > details[data-study-group="recall"]');
    if(test)test.dataset.readingExtra='test';
    const hooks=copy.querySelector(':scope > #chapter-cram');
    if(numbers){numbers.open=false;numbers.dataset.readingExtra='numbers';}
    if(hooks){hooks.open=false;hooks.dataset.readingExtra='hooks';}
    if(he){
      for(const d of [numbers,hooks,test,...late].filter(Boolean)){
        d.dir='rtl';d.lang='he';
        const heading=d.querySelector(':scope>summary h2')||d.querySelector(':scope>summary');
        const translated={numbers:'Key numbers',quirks:'Book notes',test:'Test yourself'}[d.dataset.readingExtra];
        if(heading&&translated){
          const original=document.createElement('span');original.hidden=true;original.append(...heading.childNodes);
          heading.append(original,meta('span','reading-fold-label',translated));
        }
      }
    }
    if(he&&numbers){
      for(const heading of numbers.querySelectorAll('h3,h4')){
        if(!/^מה נשאל בבחינה$/u.test(clean(heading.textContent)))continue;
        const list=heading.nextElementSibling;
        heading.hidden=true;
        if(list?.matches('ul,ol')){
          const examTopics=disclosure('Exam topics','reading-extra');examTopics.dataset.readingExtra='exam-topics';
          examTopics.append(list);numbers.after(examTopics);late.push(examTopics);
        }
      }
    }
    const hams=late.find(el=>el.dataset.readingExtra==='hams');
    const summaryExtras=[hams,...late.filter(el=>['israel','quirks'].includes(el.dataset.readingExtra))];
    const quickExtras=late.filter(el=>el.dataset.readingExtra==='exam-topics');
    for(const e of [numbers,hooks,...quickExtras,...summaryExtras,test].filter(Boolean))copy.append(e);
    for(const box of copy.querySelectorAll('details.study-current-practice')){
      if(box._combinedPracticeFold)continue;
      box.open=false;
      for(let duplicate=box.nextElementSibling;duplicate?.matches('details.study-current-practice');duplicate=duplicate.nextElementSibling){
        // Retain the hidden key slot so saved fold choices still refer to the same passages.
        box.append(...Array.from(duplicate.childNodes).filter(node=>!node.matches?.('summary')));
        duplicate.hidden=true;
        duplicate._combinedPracticeFold=box;
      }
    }
    for(const group of copy.querySelectorAll('.chapter-exam-membership'))group.classList.add('reading-past-list');
    for(const group of copy.querySelectorAll('details.study-group[data-study-group="exams"]'))group.classList.add('reading-past-list');
    const syllabus=window.HazzardElectiveChapters?.has(ch.slice(0,-1))&&
      [...copy.querySelectorAll(':scope > :is(.note,blockquote)')].find(note=>/\bP005-2026\b/.test(note.textContent));
    numberedItems(copy,register);limitBold(copy);sourceSections(copy);
    for(const part of copy.querySelectorAll('details.study-group,details.study-numbers,details.study-current-practice,details.reading-extra,.law-lesson'))sourceSections(part);
    for(const list of copy.querySelectorAll('ul,ol')){
      for(const row of list.children){
        const walker=document.createTreeWalker(row,NodeFilter.SHOW_TEXT);
        let node;while((node=walker.nextNode())&&!node.textContent.trim()){}
        if(!node||node.parentElement.closest('[hidden]'))continue;
        const years=node.data.match(/^\s*((?:20\d{2},?\s*)+):\s*/);
        if(!years)continue;
        // Keep the original words and mark coordinates; only the visual label moves.
        const rest=node.splitText(years[0].length),original=document.createElement('span');original.hidden=true;
        rest.before(original);original.append(node);
      }
    }
    if(numbers){
      const lists=[...numbers.querySelectorAll('ul,ol')];
      // Keep the existing Key numbers table shape and saved table identities.
      const retainedLists=!authored&&!he&&lists.some(list=>
        !list.parentElement.closest('li,ul,ol,details.study-current-practice')&&
        [...list.children].some(el=>el.matches('li')&&!el.querySelector('ul,ol,details')&&HazzardChapterContent.blockLead(clean(el.textContent))?.kind!=='practice'));
      if(!retainedLists)for(const list of lists)tableFor(list,he);
    }
    if(he)comparePopulation(copy);
    const exams=new Map();
    for(const el of copy.querySelectorAll('.reading-past-list,.chapter-exam-membership,.exam-evidence')){
      for(const [id] of [...questionIds(el),...(HazzardEvidence.badgeEntries(el)||[])])exams.set(id,'');
    }
    for(const a of copy.querySelectorAll('a.reading-asked')){
      for(const id of (new URL(a.href).searchParams.get('session')||'').split(',')){
        if(/^mcq-[\da-f]{24}$/.test(id))exams.set(id,'');
      }
    }
    const examBlock=exams.size?meta('section','revision-exams',''):null;
    if(examBlock)examBlock.append(asked(exams));
    const revision=[numbers,hooks,...quickExtras,examBlock].filter(Boolean);
    for(const el of copy.children){
       if(el!==title&&el!==syllabus&&!revision.includes(el))el.dataset.readingFullOnly='1';
    }
    for(const el of revision)copy.append(el);
    if(examBlock&&title)title.before(examBlock);
    if(syllabus&&title)title.after(syllabus);
    for(const el of revision)el.dataset.readingQuickOnly='1';
    const defaultFolds=numbers||hooks?[numbers,hooks]:[revision[0]];
    for(const fold of defaultFolds)if(fold?.matches('details'))fold.dataset.revisionDefaultOpen='';
    if(!revision.length){
      const fallback=meta('p','revision-empty','Nothing extra beyond the Summary for this chapter.');
      fallback.dataset.readingQuickOnly='1';
      copy.append(fallback);
    }
    cleanSourceGaps(copy);
  }
  function mode(copy,want){
    const value=want?'quick':'full';
    if(!copy?.dataset.readingArranged)return;
    copy.dataset.summaryMode=value;
    for(const a of copy.querySelectorAll('.reading-mode-link')){
      if(a.dataset.summaryMode===value)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    }
  }
  function finish(copy,{next,nextId,readButton}){
    const nav=document.createElement('nav');nav.className='chapter-nav endcap reading-finished';nav.setAttribute('aria-label','Chapter actions');
    const box=copy.querySelector(':scope > .study-test,:scope > details[data-study-group=recall]');
    if(box){
      const selfChecks=box.querySelector('details.study-self-check,details[data-recall-key],.drill-q,[data-marked]');
      if(!selfChecks)box.classList.add('reading-past-list');
      else for(const links of box.querySelectorAll('.study-question-row,.chapter-exam-membership'))links.classList.add('reading-past-list');
    }
    if(next){
      const link=makeLink('Next chapter','?chapter='+encodeURIComponent(nextId),'reading-end-link');
      link.title=next.title;nav.append(link);
    }
    nav.append(readButton);copy.after(nav);
  }
  function prepareBook(copy,ch){
    if(copy.dataset.readingBook)return;copy.dataset.readingBook='1';
    const title=copy.querySelector(':scope>h1');
    if(!title)return;
    for(const caption of copy.querySelectorAll('em'))
      if(proseOnly(caption)){
        if(/^\(printed\s+\d+(?:[–—-]\d+)?\)$/i.test(clean(caption.textContent)))caption.classList.add('reading-source-former');
        if(/^\[sic\b.*\]$/is.test(clean(caption.textContent)))caption.classList.add('book-sic');
      }
    const bylines=[];
    for(let el=title.nextElementSibling;el;el=el.nextElementSibling){
      if(el.matches('[data-reader-metadata],.chapter-byline')){if(el.matches('.chapter-byline'))bylines.push(el);continue;}
      if(!el.matches('p')||el.querySelector('a.pg')||clean(el.textContent).length>420)break;
      const text=clean(el.textContent);
      if(!/^(?:By\s+)?(?:[A-ZÀ-Ž][\p{L}’'.-]+\s+){1,4}(?:[A-ZÀ-Ž][\p{L}’'.-]+)(?:\s*,|\s+and\s+|$)/u.test(text))break;
      bylines.push(el);
    }
    if(bylines.length){
      const by=document.createElement('div');by.className='reading-byline';title.after(by);
      bylines.forEach((el,i)=>{if(i)by.append(', ');by.append(el);});
    }
    const note=copy.querySelector(':scope>.read-editorial-notes');
    const opening=[...copy.children].find(el=>el.matches('p')&&clean(el.textContent).length>85&&!el.matches('.eyebrow,.chapter-byline,.read-opening-page-source')&&!el.closest('.reading-byline'));
    if(note)note.hidden=true;
    const buildNotes=copy.querySelector('#chapter-notes');if(buildNotes)buildNotes.hidden=true;
    if(opening)for(const node of [...copy.children]){
      if(!(node.compareDocumentPosition(opening)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
      if(node.matches('.exam-count,.exam-links,.chapter-exams-reader,.front-practice-note,details.study-current-practice'))opening.after(node);
    }
    const references=[...copy.querySelectorAll(':scope>.hams-notes-link')];
    const current=copy.querySelector('details[data-reader-metadata="chapter-sources"]');
    if(current||references.length){
      const fold=current||disclosure('Chapter sources','reading-sources');
      fold.dataset.readerMetadata='chapter-sources';
      if(!fold.firstElementChild.querySelector('.ic'))fold.firstElementChild.insertAdjacentHTML('afterbegin',HazzardIcon('link'));
      copy.append(fold);fold.append(...references);
    }
    let notes=[],noteNumber=0;
    function finishNotes(){
      if(!notes.length)return;
      const group=notes;notes=[];
      const labels=[...new Set(group.map(d=>clean(d.querySelector(':scope>summary').textContent)))];
      const fold=disclosure(labels.join(' · '),'book-section-notes'),summary=fold.firstElementChild;
      group[0].before(fold);
      for(const note of group){
        note.classList.add('book-note-entry');note.id||='book-'+ch+'-note-'+(++noteNumber);
        note.querySelector(':scope>summary').hidden=true;
        // Arrivals at a saved highlight can reveal one native disclosure directly.
        note.addEventListener('toggle',()=>{if(note.open&&!fold.open)fold.open=true;});
      }
      summary.setAttribute('aria-controls',group.map(n=>n.id).join(' '));
      fold.addEventListener('toggle',()=>{for(const note of group)note.open=fold.open;});
    }
    for(const el of [...copy.children]){
      if(el.matches('h1,h2,h3'))finishNotes();
      else if(el.matches('details.edition-note,details.study-current-practice'))notes.push(el);
    }
    finishNotes();
    const quirks=[...copy.children].find(e=>e.matches('h2')&&/^book quirks\b/i.test(clean(e.textContent)));
    if(quirks){const fold=foldRun(quirks,'reading-extra');fold.dataset.readingExtra='quirks';copy.append(fold);}
    // Keep printed page anchors and complete case controls. Other exam links
    // share one section footer; their original anchors still accept old deep links.
    let entries=new Map(),last=null,section=0;
    function finishExams(){
      if(last&&entries.size){
        const footer=sourceFooter(new Map(),entries,false);
        footer.id='book-asked-'+(++section);
        last.after(footer);
      }
      entries=new Map();
    }
    for(const block of [...copy.children]){
      if(block.matches('h1,h2'))finishExams();
      for(const marker of [block,...block.querySelectorAll('.exam-evidence,.section-practice')]){
        if(marker.matches('.exam-evidence:not([data-case-label])')){
          for(const [id] of HazzardEvidence.badgeEntries(marker)||[])entries.set(id,'');
          marker.classList.add('reading-tested-former');
        }
        if(marker.matches('.section-practice')){
          for(const [id] of questionIds(marker))entries.set(id,'');
          marker.classList.add('reading-tested-former');
        }
      }
      if(!block.matches('[hidden],[data-reader-metadata],.reading-tested-former,.chapter-nav'))last=block;
    }
    finishExams();
  }
  function prepareLawSources(copy,register){
    for(const heading of copy.querySelectorAll('h2,h3')){
      if(/^חוזרי משרד הבריאות/u.test(heading.textContent.trim())&&heading.nextElementSibling?.matches('ul,ol'))
        heading.nextElementSibling.classList.add('law-source-directory');
    }
    legalSources(copy,register);
  }
  function inlineAsked(footer,link){
    const mode=node=>node.closest('[data-reading-full-only],[data-reading-quick-only]');
    const expected=mode(footer)?.hasAttribute('data-reading-quick-only');
    const fold=footer.closest('details');
    for(let block=footer.previousElementSibling;block;block=block.previousElementSibling){
      if(block.matches('h1,h2,h3,h4,summary'))break;
      if(mode(block)?.hasAttribute('data-reading-quick-only')!==expected)break;
      if(block.matches('[hidden],[data-reader-metadata],.reading-source-former,.reading-tested-former'))continue;
      const textBlock='p,li,figcaption';
      const candidates=block.matches(textBlock)?[block]:
        block.matches('ul,ol,figure,blockquote,div:not(.table-wrap)')?[...block.querySelectorAll(textBlock)].reverse():[];
      const host=candidates.find(node=>node.closest('details')===fold&&
        !node.closest('[hidden],.reading-source-former,.reading-tested-former,table')&&
        !node.matches('p:has(>.reading-source-former:only-child)'));
      if(!host)continue;
      if(footer.id){link.id=footer.id;footer.removeAttribute('id');}
      host.append(link);return;
    }
  }
  function separateSourceItems(row){
    let previous=false,separators=[];
    for(const node of [...row.childNodes]){
      if(node.matches?.('a[href],.reading-book-pages,.source-item')){
        if(previous){
          for(const separator of separators)separator.remove();
          node.before(' · ');
        }
        previous=true;separators=[];
      }else if(node.nodeType===Node.TEXT_NODE&&/^[\s.,;·|]*$/u.test(node.data)){
        separators.push(node);
      }else{
        previous=false;separators=[];
      }
    }
  }
  function collectHamsSources(fold,hams){
    const {pages,locators}=hams;
    const isSeparator=node=>node?.nodeType===Node.TEXT_NODE&&/^\s*·\s*$/.test(node.data);
    for(const item of fold.querySelectorAll(':scope > span.source-item')){
      const label=clean(item.textContent),edition=label.match(hamsEdition);
      if(!edition)continue;
      const pageList=label.match(hamsCitation)?.[1];
      if(pageList){
        const ranges=pageList.split(',').map(group=>{
          const [first,last=first]=group.trim().split(/\s*[\u2013\u2014\u2212-]\s*/);
          const [firstPage,firstExtra]=first.split('.e'),[lastPage,lastExtra]=last.split('.e');
          const prefix=firstExtra&&firstPage===lastPage?firstPage+'.e':'';
          return {prefix,start:Number(prefix?firstExtra:first),end:Number(prefix?lastExtra:last)};
        });
        if(!ranges.every(({start,end})=>Number.isFinite(start)&&Number.isFinite(end)&&end>=start))continue;
        for(const {prefix,start,end} of ranges){
          if(!pages.has(prefix))pages.set(prefix,[]);
          pages.get(prefix).push([start,end]);
        }
      }else{
        const locator=label.slice(edition[0].length).replace(/\)+$/,'').trim();
        if(/\d/.test(locator))locators.add(locator);
      }
      hams.cited=true;
      if(isSeparator(item.nextSibling))item.nextSibling.remove();
      else if(isSeparator(item.previousSibling))item.previousSibling.remove();
      item.remove();
    }
  }
  function hamsPageLabel(pages){
    const groups=[];
    for(const [prefix,ranges] of pages){
      const merged=[];
      for(const [start,end] of ranges.sort((a,b)=>a[0]-b[0])){
        const last=merged.at(-1);
        if(last&&start<=last[1]+1)last[1]=Math.max(end,last[1]);
        else merged.push([start,end]);
      }
      for(const [start,end] of merged)groups.push({
        page:prefix?parseInt(prefix,10):start,extra:prefix?start:0,
        label:prefix+start+(end===start?'':'\u2013'+prefix+end),plural:start!==end
      });
    }
    groups.sort((a,b)=>a.page-b.page||a.extra-b.extra);
    return (groups.length>1||groups[0].plural?'pp. ':'p. ')+groups.map(group=>group.label).join(', ');
  }
  function finishSources(copy,ch,chapterTitle){
    const harrison=/^H\d+s$/.test(ch);
    if(!harrison&&!/^(?:\d+s?|laws?|articles)$/.test(ch))return;
    const pages=new Map();
    if(harrison){
      HazzardChapterContent.wrapInlineCitations(copy,{plain:'p,li'});
      for(const cite of copy.querySelectorAll('.inline-cite-group')){
        if(!HazzardChapterContent.isCitationAside(cite.textContent))continue;
        collectSourceLine(cite,pages);cite.classList.add('reading-source-former');
      }
      for(const link of copy.querySelectorAll('a.exam-chip')){
        link.classList.replace('exam-chip','reading-asked');
        const params=new URL(link.href).searchParams;
        const ids=params.get('q')?[params.get('q')]:(params.get('session')||'').split(',');
        sittings().then(byId=>{
          const linked=ids.filter(id=>byId.has(id));
          if(linked.length)labelAsked(link,linked,byId);
        }).catch(()=>{});
      }
      cleanSourceGaps(copy);
    }
    sourceSections(copy);
    for(const part of copy.querySelectorAll('.law-lesson,details:not(.reading-sources,.law-sources,.clinical-sources,.read-references)')){
      if(!part.closest('.reading-sources,.law-sources,.clinical-sources,.read-references'))sourceSections(part);
    }
    for(const cite of copy.querySelectorAll('.study-source-cite,cite.study-locator,.hams-cite,.pg-cite,.cite-line,.study-source-link')){
      if(!cite.closest('[hidden],.reading-source-former,.reading-sources,.law-sources,.clinical-sources,.read-references'))collectSources(cite,pages);
    }
    for(const page of copy.querySelectorAll('a.pg[data-page][id]')){
      const href='?chapter='+ch+'#'+page.id;
      addSource(pages,'Hazzard p. '+page.dataset.page,href);
      page.classList.add('reading-page-anchor');
    }
    const folds=[...copy.querySelectorAll('details:is(.reading-sources,.law-sources,.clinical-sources,.read-references)')]
      .filter(fold=>!fold.closest('[hidden]'));
    const references=sourceFooter(pages,new Map(),false);
    const final=references.querySelector('details')||disclosure('Sources','reading-sources');
    final.classList.add('chapter-sources');final.dataset.readerMetadata='chapter-sources';final.dir='ltr';
    if(copy.dataset.readingArranged)final.dataset.readingFullOnly='1';
    const seen=new Set(),hams={pages:new Map(),locators:new Set(),cited:false};
    collectHamsSources(final,hams);
    for(const fold of folds){
      collectHamsSources(fold,hams);
      const entries=[...fold.childNodes].filter(node=>!node.matches?.('summary,[hidden],details:is(.reading-sources,.law-sources,.clinical-sources,.read-references)')&&(node.nodeType!==3||node.textContent.trim()));
      if(entries.length){
        const key=entries.map(node=>node.textContent).join(' ');
        const hrefs=entries.flatMap(node=>node.nodeType===1?[...(node.matches('a[href]')?[node]:node.querySelectorAll('a[href]'))].map(link=>link.href):[]);
        const id=JSON.stringify([key,hrefs]);
        if(!seen.has(id)){
          seen.add(id);
          const row=document.createElement('div');row.dir='auto';row.append(...entries);
          separateSourceItems(row);final.append(row);
        }
      }
      fold.hidden=true;
    }
    if(hams.cited){
      const row=document.createElement('div');row.dir='ltr';
      const label="Ham's 8e"+(hams.pages.size?', '+hamsPageLabel(hams.pages):'');
      row.append(meta('span','source-item',label));
      for(const locator of hams.locators)row.append(' · ',meta('span','source-item',locator));
      final.append(row);
    }
    const title=clean(chapterTitle||copy.querySelector('h1')?.textContent);
    let index=0;
    for(const node of harrison?[]:copy.querySelectorAll('a.reading-asked')){
      const url=new URL(node.href);
      url.searchParams.set('asked',ch+':'+(++index));
      if(title)url.searchParams.set('askedTitle',title.slice(0,120));
      node.href=url;
    }
    const chapterLink=copy.querySelector('.revision-exams > .reading-asked');
    // Book can paint its opening while the remaining blocks are detached.
    // Keep the section order and inline destinations from the complete chapter.
    const evidence=[],footers=[],quickLinks=[];
    for(const node of copy.querySelectorAll('h1,h2,h3,.reading-section-footer')){
      if(!node.matches('.reading-section-footer')){evidence.push(node);continue;}
      const link=node.querySelector(':scope > a.reading-asked');
      if(link){
        evidence.push(link);
        if(chapterLink&&node.parentElement.closest('[data-reading-quick-only]'))quickLinks.push(link);
        inlineAsked(node,link);
      }
      if(!node.querySelector('.reading-asked,[popover]'))node.hidden=true;
      else footers.push(node);
    }
    sittings().then(()=>{
      // The chapter and section may list the same questions in a different order.
      const session=link=>(new URL(link.href).searchParams.get('session')||'').split(',').sort().join(',');
      let seen=new Set(),previous,last;
      for(const node of evidence){
        if(node.closest('[hidden]'))continue;
        if(!node.matches('a')){if(proseOnly(node))seen=new Set();continue;}
        const ids=session(node);
        if(ids&&seen.has(ids)){node.remove();continue;}
        seen.add(ids);
        previous=last;last=node;
      }
      if(/^\d+$/.test(ch)){
        // The closing passage may have both a passage footer and a Book-section
        // footer separated by the original Further Reading container.
        if(previous&&last.textContent===previous.textContent&&session(last)===session(previous))last.remove();
      }
      for(const link of quickLinks){
        if(!link.parentNode)continue;
        if(session(link)===session(chapterLink))link.remove();
        else if(link.textContent===chapterLink.textContent&&!link.closest('.memory-hook')){
          const label=link.closest('.study-numbers')?'Key numbers questions':link.closest('.study-cram')?'Memory hooks questions':'Section questions';
          link.setAttribute('aria-label',(link.getAttribute('aria-label')||link.textContent)+' · '+label);
        }
      }
      for(const footer of footers)
        if(!footer.querySelector('.reading-asked,[popover]'))footer.hidden=true;
    }).catch(()=>{});
    // Some older table and question-list selectors set their links' display
    // with !important. Keep the original targets in the DOM for saved marks.
    for(const cite of copy.querySelectorAll('.reading-source-former:not(.reading-revealed-target)')){
      cite.style.setProperty('display','none','important');
    }
    if(final.childNodes.length===1&&/^\d+s$/.test(ch)){
      final.append(makeLink('Hazzard 8e · Book','?chapter='+ch.slice(0,-1),'source-item'));
    }
    if(final.childNodes.length>1){
      const choices=new Map([...copy.querySelectorAll('.reading-page-choice'),...references.querySelectorAll('.reading-page-choice')].map(box=>[box.id,box]));
      const triggers=final.querySelectorAll('.reading-page-trigger[popovertarget]');
      for(const button of triggers){
        const box=choices.get(button.getAttribute('popovertarget'));
        if(box)button.after(box);
      }
      const destinations=new Set();
      for(const link of final.querySelectorAll('a[href]')){
        const url=new URL(link.href);
        if(url.origin!==location.origin||!/^#p\d+$/.test(url.hash))continue;
        const target=(url.searchParams.get('chapter')||ch)+url.hash;
        if(!destinations.has(target)){destinations.add(target);continue;}
        if(link.matches('.source-page-choice'))link.closest('li').remove();
        else link.replaceWith(document.createTextNode(link.textContent));
      }
      for(const button of triggers){
        const box=choices.get(button.getAttribute('popovertarget'));
        if(!box)continue;
        const available=box.querySelectorAll('.source-page-choice');
        if(available.length>1)continue;
        const label=button.textContent;
        const replacement=available.length?makeLink(label,available[0].getAttribute('href'),'source-item reading-page-trigger reading-page-range'):
          meta('span','reading-page-range',label);
        if(available.length)replacement.setAttribute('aria-label',label+' · Open page '+available[0].textContent);
        button.replaceWith(replacement);box.remove();
      }
      copy.append(final);
    }
    cleanSourceGaps(copy);
  }
  return {arrange,mode,finish,prepareBook,prepareLawSources,finishSources,cleanSourceGaps,sourceSections,sourceFooter,questionIds,asked,limitBold,tableFor,disclosure};
})();
