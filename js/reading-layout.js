/* Reading presentation. Original passages, test prompts and mark units stay in the DOM. */
window.HazzardReading = (() => {
  const clean=text=>String(text||'').replace(/[\u2060\u200e\u200f]/g,'').replace(/\s+/g,' ').trim();
  const rtl=node=>node.closest('[dir]')?.dir==='rtl'||/^[^\p{L}]*[א-ת]/u.test(clean(node.textContent));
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
  function disclosure(title,cls){
    const d=document.createElement('details');d.className=cls;
    d.append(meta('summary','reading-disclosure-title',title));return d;
  }
  function sourceLabel(node){
    return clean(node.getAttribute('aria-label')||node.textContent).replace(/^[[(]\s*|\s*[\])]$/g,'');
  }
  function questionIds(node){
    const map=new Map();
    for(const a of node.querySelectorAll('a[href*="q="]')){
      if(!HazzardChapterContent.isProseNode(a))continue;
      const url=new URL(a.href),id=url.searchParams.get('q');
      if(!/^mcq-[\da-f]{24}$/.test(id||''))continue;
      const year=(a.getAttribute('aria-label')||a.textContent).match(/\b20\d{2}\b/)||
        a.parentElement?.textContent.match(/\b20\d{2}\b/);
      map.set(id,year?.[0]||'');
    }
    return map;
  }
  function asked(map,he){
    const years=[...new Set(map.values())].filter(Boolean).sort().reverse();
    const label=(he?'נשאל ':'Asked ')+map.size+'×'+(years.length?' · '+years.join(', '):'');
    const ids=[...map.keys()];
    const url=window.HazzardMCQ?.sessionURL?window.HazzardMCQ.sessionURL(ids):'?chapter=bank&session='+encodeURIComponent(ids.join(','));
    const a=makeLink(label,url,'reading-asked');a.dir=he?'rtl':'ltr';
    a.setAttribute('aria-label',he?'תרגול '+map.size+' שאלות מבחינה':('Practise '+map.size+' past-exam question'+(map.size===1?'':'s')));
    return a;
  }
  let nextSourcePopup=0;
  function sourceFooter(sources,exam,he){
    const footer=meta('div','reading-section-footer');footer.dir=he?'rtl':'ltr';
    if(sources.size){
      const line=meta('div','reading-sources');line.dir=he?'rtl':'ltr';
      line.append(meta('span','reading-sources-label',he?'מקורות: ':'Sources: '));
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
        book.append(he?'הזארד עמ׳ ':'Hazzard p. ');
        runs.forEach((run,i)=>{
          if(i)book.append(', ');
          const first=run[0],last=run.at(-1);
          if(run.length<=2){
            book.append(makeLink(String(first.page),first.href,'source-item'));
            if(run.length===2)book.append('–',makeLink(String(last.page),last.href,'source-item'));
          }else{
            const button=meta('button','source-item reading-page-trigger',first.page+'–'+last.page);
            const popup=meta('div','reading-page-choice');popup.popover='auto';popup.id='reading-page-choice-'+(++nextSourcePopup);
            button.type='button';button.setAttribute('popovertarget',popup.id);button.setAttribute('aria-haspopup','dialog');
            const title=(he?'בחירת עמוד':'Choose a printed page');
            popup.setAttribute('role','dialog');popup.setAttribute('aria-label',title);
            popup.append(meta('p','reading-page-choice-title',title));
            for(const page of run)popup.append(makeLink(String(page.page),page.href,'source-page-choice'));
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
        if(v.href)groups.push(makeLink(label,v.href,'source-item'));
        else{
          const detail=disclosure(label,'reading-source-detail');
          detail.append(meta('p','reading-source-excerpt',v.context||v.text));groups.push(detail);
        }
      }
      groups.forEach((g,i)=>{if(i)line.append(' · ');line.append(g);});
      footer.append(line);
    }
    if(exam.size)footer.append(asked(exam,he));
    return footer;
  }
  const sourcesSelect='.inline-cite-group,.study-source-cite,.hams-cite,cite.study-locator,a.cite-line,a.pg-cite,a[href^="http"]';
  // Extract or rewrite a prose range only when it contains no graphic, formula or source block.
  function proseOnly(el){
    return HazzardChapterContent.isProseNode(el)&&[...el.querySelectorAll('*')].every(HazzardChapterContent.isProseNode);
  }
  function collectSources(node,sources){
    const put=(text,href)=>{
      if(!text)return;
      const match=href?.match(/[?&]chapter=(\d+)#p(\d+)$/);
      if(match){sources.set(href,{text,href,chapter:match[1],page:Number(match[2])});return;}
      const key=href||text;
      if(!sources.has(key))sources.set(key,{text,href,context:clean(node.closest('p,li')?.textContent||node.textContent)});
    };
    const selected=new Set(node.matches(sourcesSelect)?[node,...node.querySelectorAll(sourcesSelect)]:node.querySelectorAll(sourcesSelect));
    for(const cite of selected){
      // A table citation belongs to its row, including when that table is opened full-screen.
      if(!proseOnly(cite)||cite.closest('td,th,.section-sources,.reading-section-footer,.reading-source-former,.study-abbr,nav,.law-source-index,.study-question-row,[data-reader-metadata="abbr-expansion"]'))continue;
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
      // The printed page travels with the figure into its full-screen caption.
      if(cite.matches('a.pg-cite')&&cite.closest('figcaption'))continue;
      if(cite.matches('.study-source-cite')&&!/^\s*[([]/.test(cite.textContent)){
        const following=cite.nextSibling?.textContent||'';
        if(/^\s*(?:recommend|describ|report|lists?\b|state|suggest|found|advise)/i.test(following))
          cite.after(meta('span','reading-attribution',/^Harrison|^Hazzard|^Ham[’']/i.test(cite.textContent)?'The textbook':'The authors'));
      }
      cite.classList.add('reading-source-former');
      cite.style.setProperty('display','none','important');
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
  const tested=/^(?:(?:Hazzard|Harrison|Source|מקור)[^.!?]*[.:]\s*)?(?:Tested\s*:|Asked\s*:|נשאל(?:ו)?\s*:)/i;
  function sectionFooter(nodes){
    const sources=new Map(),exams=new Map();
    let last;
    for(const node of nodes){
      if(!node.parentNode||!HazzardChapterContent.isProseNode(node)||node.matches('[hidden],.reading-section-footer,.reading-past-list,.reading-source-former'))continue;
      if(node.matches('h2,h3,h4,header,nav,details,.study-flashcards,[data-reader-metadata]'))continue;
      last=node;
      for(const block of [node,...node.querySelectorAll('li,p')]){
        const text=clean(block.textContent);
        if(block.matches('li,p')&&(tested.test(text)||/^(?:Hazzard|Harrison|Sources?|מקור)\b.{0,250}?\bTested:/iu.test(text))&&proseOnly(block)&&questionIds(block).size){
          for(const [id,y] of questionIds(block))exams.set(id,y);
          block.classList.add('reading-tested-former');
        }
      }
      collectSources(node,sources);
      if(node.querySelector('.reading-source-former'))cleanSourceGaps(node);
    }
    if(last&&(sources.size||exams.size)){
      const authored=nodes.find(n=>n.matches('.section-sources'));
      if(authored)for(const a of authored.querySelectorAll('a[href]'))sources.delete(a.getAttribute('href'));
      if(!sources.size&&!exams.size)return;
      const f=sourceFooter(sources,exams,rtl(last));last.after(f);
      const line=f.querySelector('.reading-sources');
      if(authored&&line){
        const label=line.querySelector('.reading-sources-label');
        if(label)label.remove();
        authored.classList.add('reading-sources','reading-source-authored');
        const extra=meta('span','reading-source-additions');extra.append(...line.childNodes);
        authored.append(document.createTextNode(' · '),extra);line.remove();
        if(!f.childElementCount)f.remove();
      }
      if(nodes.every(n=>n.hasAttribute('data-reading-full-only')))f.dataset.readingFullOnly='1';
    }
  }
  function sourceSections(container){
    if(!HazzardChapterContent.isProseNode(container)||container.dataset.readingSources)return;
    container.dataset.readingSources='1';
    let nodes=[];
    const flush=()=>{if(nodes.length)sectionFooter(nodes);nodes=[];};
    for(const node of [...container.children]){
      if(!HazzardChapterContent.isProseNode(node))continue;
      if(node.matches('h1,h2,h3,h4,.hams-notes>p[data-grouped-units]:has(>strong:only-child)')){flush();continue;}
      if(node.matches('details,[data-reader-metadata],nav,.reading-section-footer'))continue;
      if(node.matches('div,section')&&node.querySelector(':scope>h2,:scope>h3,:scope>h4')){
        flush();sourceSections(node);continue;
      }
      nodes.push(node);
    }
    flush();
  }
  function foldRun(heading,cls){
    const d=document.createElement('details'),s=document.createElement('summary');d.className=cls;
    heading.before(d);s.append(heading);d.append(s);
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
      const text=p.textContent;if(!/(?:סעיף|סעיפי|עמ[׳'״]|נוהל|חוזר)/u.test(text)||!proseOnly(p))continue;
      const stack=[],matches=[];
      for(let i=0;i<text.length;i++){
        if(text[i]==='(')stack.push(i);
        else if(text[i]===')'&&stack.length){
          const j=stack.pop();if(stack.length)continue;
          const inside=clean(text.slice(j+1,i));
          if(inside.length<115&&/^(?:סעי(?:ף|פים)|עמ[׳'״]|חוזר|נוהל)\s/u.test(inside)&&/\d/.test(inside)&&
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
  function arrange(copy,ch,register){
    if(copy.dataset.readingArranged||!/^(\d+s|laws)$/.test(ch))return;
    copy.dataset.readingArranged=ch;
    const he=ch==='laws',title=copy.querySelector(':scope>h1');
    flowPassages(copy,register);legalSources(copy,register);
    const originals=[...copy.children];
    const authored=originals.find(el=>el.matches('h2')&&/^(?:quick revision\b|quick summary\b|חזרה מהירה(?:\s|$)|תקציר מהיר(?:\s|$))/iu.test(clean(el.textContent)));
    if(authored){
      authored.dataset.readingQuickOnly='1';
      for(let el=authored.nextElementSibling;el&&!el.matches('h2,details.study-numbers,details.study-test,details.study-cram');el=el.nextElementSibling)el.dataset.readingQuickOnly='1';
    }
    const late=[];
    for(const e of copy.querySelectorAll(':scope>[data-book-quirks]')){
      if(e.matches('details')){e.open=false;e.dataset.readingExtra='quirks';late.push(e);}
      else if(!e.matches('h2')){const d=disclosure(he?'הערות לספר':'Book quirks','reading-extra');e.before(d);d.append(e);d.dataset.readingExtra='quirks';late.push(d);}
    }
    for(const el of originals){
      if(el.parentElement!==copy||!el.matches('h2'))continue;
      const text=clean(el.textContent);
      if(/^(past[- ](?:exam|paper) questions?|exam questions|מה (?:נשאל|שאלו))/i.test(text)){
        el.classList.add('reading-past-list');
        for(let n=el.nextElementSibling;n&&!n.matches('h2,details.study-test,details.study-numbers,details.study-cram,.study-flashcards');n=n.nextElementSibling){
          if(n.matches('.chapter-exam-membership,p,ul,ol')&&(!n.querySelector('details.study-self-check')||n.matches('.chapter-exam-membership')))n.classList.add('reading-past-list');
        }
      }
      if(el.id==='hams-8e'||!he&&/^(?:israeli? context|in israel|הקשר ישראלי)/i.test(text)){
        const d=foldRun(el,'reading-extra');d.dataset.readingExtra=el.id==='hams-8e'?'hams':'israel';late.push(d);
        if(d.dataset.readingExtra==='hams'){
          const note=d.querySelector('.hams-notes-intro');
          if(note){note.hidden=true;d.querySelector('summary').after(meta('p','reading-extra-intro','Ham’s Primary Care Geriatrics is another geriatrics textbook. These notes add to the Hazzard chapter.'));}
        }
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
        const translated={numbers:'מספרים חשובים',quirks:'הערות לספר',test:'בחינה עצמית'}[d.dataset.readingExtra];
        if(heading&&translated){
          const original=document.createElement('span');original.hidden=true;original.append(...heading.childNodes);
          heading.append(original,meta('span','reading-fold-label',translated));
        }
      }
    }
    // When the source has its own short layer, it wins. Otherwise expose complete original teaching passages.
    let needPoint=true,heading=null,mainHeading=null;
    for(const el of [...copy.children]){
      if(el===title||el.dataset.readingQuickOnly||el.matches('[hidden],[data-reader-metadata],.reading-past-list,details.study-test,details.study-cram,details.study-numbers,.reading-extra,.revision-switch,.study-flashcards'))continue;
      if(el.matches('h2,h3')){heading=el;if(el.matches('h2'))mainHeading=el;needPoint=true;continue;}
      if(!authored&&needPoint&&el.matches('p,ul,ol,div[dir],details.study-group[data-study-group="summary"]')){
        let point=el.matches('div[dir]')?el.querySelector(':scope>p,:scope>ul,:scope>ol'):el;
        if(!point||point.matches('.study-tested-line,.study-question-row,.reading-tested-former')||clean(point.textContent).length<50)continue;
        point.dataset.readingPoint='1';el.dataset.readingPoint='1';
        if(point!==el){for(const kid of el.children)if(kid!==point)kid.dataset.readingFullOnly='1';}
        if(heading){heading.dataset.readingPoint='1';heading=null;}
        if(mainHeading)mainHeading.dataset.readingPoint="1";
        needPoint=false;continue;
      }
    }
    for(const el of copy.children){
      if(el!==title&&!el.dataset.readingQuickOnly&&!el.dataset.readingPoint&&!el.matches('[data-reading-extra],.revision-switch,details.study-test,.study-flashcards'))
        el.dataset.readingFullOnly='1';
    }
    const switcher=meta('nav','reading-switch');switcher.dir=he?'rtl':'ltr';switcher.setAttribute('aria-label',he?'תצוגת הסיכום':'Summary view');
    for(const [mode,label] of [['quick',he?'תקציר':'Quick revision'],['full',he?'סיכום מלא':'Full summary']]){
      const a=makeLink(label,'?chapter='+encodeURIComponent(ch)+'&focus='+(mode==='quick'?'revision':'full'),'reading-mode-link');
      a.dataset.summaryMode=mode;switcher.append(a);
    }
    if(title)title.after(switcher);else copy.prepend(switcher);
    for(const e of [numbers,hooks,...late.sort((a,b)=>['hams','israel','quirks'].indexOf(a.dataset.readingExtra)-['hams','israel','quirks'].indexOf(b.dataset.readingExtra)),test].filter(Boolean))copy.append(e);
    if(test)delete test.dataset.readingFullOnly;
    for(const box of copy.querySelectorAll('details.study-current-practice'))box.open=false;
    for(const group of copy.querySelectorAll('.chapter-exam-membership'))group.classList.add('reading-past-list');
    for(const group of copy.querySelectorAll('details.study-group[data-study-group="exams"]'))group.classList.add('reading-past-list');
    let update=0;copy.addEventListener('toggle',e=>{
      if(e.target.open&&!update){update=requestAnimationFrame(()=>{update=0;expandFirst(copy);});}
    },true);
    numberedItems(copy,register);limitBold(copy);sourceSections(copy);
    for(const part of copy.querySelectorAll('details.study-group,details.study-numbers,details.study-current-practice,details.reading-extra,.law-lesson'))sourceSections(part);
    if(!authored)buildDigest(copy,numbers||copy.querySelector('details.study-group[data-study-group="summary"]'),he);
    for(const intro of copy.querySelectorAll(':scope>.note,:scope>blockquote')){
      if(/^Excluded from the IMA|not on the.*syllabus/i.test(clean(intro.textContent)))delete intro.dataset.readingFullOnly;
    }
    if(numbers&&!digests.has(copy))for(const list of [...numbers.querySelectorAll('ul,ol')])tableFor(list,he);
    if(he)comparePopulation(copy);
    cleanSourceGaps(copy);
  }
  const digests=new WeakMap();
  function buildDigest(copy,numbers,he){
    if(!numbers)return;
    const digest=document.createElement('section');digest.className='reading-digest';digest.dataset.readingQuickOnly='1';digest.dir=he?'rtl':'auto';
    const moves=[];
    const candidates=[...numbers.querySelectorAll('ul,ol')].filter(list=>!list.parentElement.closest('li,ul,ol,details.study-current-practice'));
    for(const list of candidates){
      const rows=[...list.children].filter(el=>el.matches('li')&&!el.querySelector('ul,ol,details')&&!/^Current practice\b/i.test(clean(el.textContent)));
      if(!rows.length)continue;
      const prev=list.previousElementSibling;
      const named=prev?.matches('h2,h3,h4,p')&&!prev.querySelector('a,details')&&clean(prev.textContent).length<85;
      const heading=meta('h2','reading-digest-heading',named?clean(prev.textContent):(he?'נקודות לבחינה':'Exam essentials'));
      const ul=document.createElement('ul');ul.className='reading-digest-points';ul.dir=he?'rtl':'auto';
      const sources=new Map();
      for(const row of rows.slice(0,candidates.length>1?2:6)){
        const anchor=document.createComment('summary point');row.before(anchor);moves.push({row,anchor,ul});
        for(const cite of row.querySelectorAll('.reading-source-former, a.pg-cite, a.cite-line')){
          if(!proseOnly(cite))continue;
          const links=cite.matches('a[href]')?[cite]:[...cite.querySelectorAll('a[href]')];
          for(const link of links){const href=link.getAttribute('href'),m=href.match(/[?&]chapter=(\d+)#p(\d+)$/);
            if(m)sources.set(href,{text:sourceLabel(link),href,chapter:m[1],page:Number(m[2])});
            else sources.set(href,{text:sourceLabel(link),href});}
          if(!links.length){const t=sourceLabel(cite);if(t)sources.set(t,{text:t,context:clean(row.textContent)});}
        }
      }
      digest.append(heading,ul);if(sources.size)digest.append(sourceFooter(sources,new Map(),he));
    }
    if(!moves.length)return;
    const switcher=copy.querySelector('.reading-switch');
    const first=[...copy.querySelectorAll(':scope>p[data-reading-point]')].find(p=>switcher.compareDocumentPosition(p)&Node.DOCUMENT_POSITION_FOLLOWING);
    for(const el of [...copy.children]){
      if(el===first)continue;
      if(el.hasAttribute('data-reading-point')||el.matches('.reading-section-footer'))el.dataset.readingFullOnly='1';
    }
    (first||copy.querySelector('.reading-switch')).after(digest);
    digests.set(copy,moves);
  }
  function mode(copy,want){
    const value=want?'quick':'full';
    if(!copy?.dataset.readingArranged)return;
    const moves=digests.get(copy);
    if(moves&&copy.dataset.summaryMode!==value){
      for(const {row,anchor,ul} of moves)if(want)ul.append(row);else if(copy.contains(anchor))anchor.after(row);
    }
    copy.dataset.summaryMode=value;
    for(const a of copy.querySelectorAll('.reading-mode-link')){
      if(a.dataset.summaryMode===value)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    }
    expandFirst(copy);
  }
  function expandFirst(root){
    if(!root?.isConnected||!HazzardChapterContent.isProseNode(root))return;
    for(const span of root.querySelectorAll('.reading-abbr-first'))if(HazzardChapterContent.isProseNode(span))span.remove();
    const used=new Set();let section=new Set();
    const offsets=new Map(),pieces=[];let length=0;
    const headingsAndTerms=[];
    const excluded=['[hidden]','.reading-source-former','.reading-tested-former','.sr-only'];
    if(root.dataset.summaryMode==='quick')excluded.push('[data-reading-full-only]');
    if(root.dataset.summaryMode==='full')excluded.push('[data-reading-quick-only]');
    const hidden=excluded.join(',');
    const walk=document.createTreeWalker(root,NodeFilter.SHOW_ELEMENT|NodeFilter.SHOW_TEXT,{
      acceptNode(node){
        if(node.nodeType===1&&!HazzardChapterContent.isProseNode(node))return NodeFilter.FILTER_REJECT;
        if(node.parentElement?.matches('details:not([open])')&&node.nodeName!=='SUMMARY')return NodeFilter.FILTER_REJECT;
        return node.nodeType===1&&node.matches(hidden)?NodeFilter.FILTER_REJECT:NodeFilter.FILTER_ACCEPT;
      }
    });
    for(let n;n=walk.nextNode();){
      if(n.nodeType===1){
        if(n.matches('h2,h3,h4,.study-abbr,.abbr-def'))headingsAndTerms.push(n);
        continue;
      }
      const parent=n.parentElement;
      const abbr=parent.closest('.study-abbr,.abbr-def');
      if(abbr&&!offsets.has(abbr))offsets.set(abbr,length);
      const words=n.data.toLowerCase().replace(/\s+/g,' ');pieces.push(words);length+=words.length;
    }
    const pageText=pieces.join('');
    const marked='[data-marked],[data-mark-key],.hl-range';

    for(const el of headingsAndTerms){
      if(el.matches('h2,h3,h4')){section=new Set();continue;}
      delete el.dataset.abbrSectionFirst;
      const key=clean(el.textContent).toLowerCase();
      if(!key||el.closest('.reading-section-footer,.reading-past-list'))continue;
      if(!section.has(key)){section.add(key);if(el.matches('.study-abbr'))el.dataset.abbrSectionFirst='1';}
      if(used.has(key))continue;used.add(key);
      if(el.matches('.study-abbr')&&el.dataset.abbr){
        const container=el.closest('p,li,td,th,h1,h2,h3,h4')||el.parentElement;
        const range=document.createRange();range.selectNodeContents(container);range.setEndBefore(el);
        const prefix=range.toString(),definition=clean(el.dataset.abbr).toLowerCase();
        const inBrackets=prefix.lastIndexOf('(')>prefix.lastIndexOf(')')||prefix.lastIndexOf('[')>prefix.lastIndexOf(']');
        const firstDefinition=pageText.indexOf(definition);
        if(inBrackets||/[()]/.test(definition)||(firstDefinition>=0&&firstDefinition<(offsets.get(el)??0))||el.closest(marked)||el.querySelector(marked)||
          container.querySelector(marked)||el.matches('a[href^="#abbr-"]'))continue;
        const englishRun=el.closest('[data-bidi-edge],bdi[dir=ltr]');
        if(englishRun&&clean(englishRun.textContent).toLowerCase().includes(el.dataset.abbr.toLowerCase()))continue;
        delete el.dataset.abbrSectionFirst;
        el.after(meta('span','reading-abbr-first',' ('+el.dataset.abbr+')'));
      }
    }
  }
  function finish(copy,{chapter,base,study,isStudy,next,nextId,readButton,flashcards}){
    const nav=document.createElement('nav');nav.className='chapter-nav endcap reading-finished';nav.setAttribute('aria-label','Chapter actions');
    const he=base==='law';if(he){nav.dir='rtl';nav.lang='he';}
    nav.append(meta('h2','reading-end-heading',he?'סיימת?':'Finished?'));
    const box=copy.querySelector(':scope > .study-test,:scope > details[data-study-group=recall]');
    const prompts=box?[...box.querySelectorAll('details.study-self-check,details[data-recall-key],.drill-q')]:[];
    const ids=box?questionIds(box):new Map();
    const n=prompts.length||ids.size;
    const test=meta('button','reading-test-action',he?'בחינה עצמית':'Test yourself');test.type='button';
    if(box&&n){
      for(const row of box.querySelectorAll('.study-question-row'))if(prompts.length)row.classList.add('reading-past-list');
      test.textContent+=' ('+n+')';test.setAttribute('aria-expanded',String(box.open));box.id||='chapter-self-test';test.setAttribute('aria-controls',box.id);
      box.classList.add('reading-end-test');
      test.onclick=()=>{box.open=!box.open;test.setAttribute('aria-expanded',String(box.open));if(box.open){box.scrollIntoView({block:'start'});box.querySelector('summary')?.focus({preventScroll:true});}};
      nav.append(test);
    }else if(base!=='articles'){
      const q=makeLink(he?'בחינה עצמית':'Test yourself','?chapter='+encodeURIComponent(study)+'&view=questions','reading-test-action');
      const known=questionIds(copy.querySelector('.chapter-exam-membership')||document.createElement('div'));
      if(known.size)q.textContent+=' ('+known.size+')';
      else if(/^\d+$/.test(base))HazzardEvidence.forChapter(base).then(data=>{const size=new Set(HazzardEvidence.studyIds(data,base)).size;if(size&&q.isConnected)q.textContent+=' ('+size+')';}).catch(()=>{});
      // The flashcard deck now holds the old recall prompts. Preserve their heading
      // as a deep link to the actual chapter questions when the disclosure is empty.
      if(box&&box.childElementCount===1&&box.firstElementChild.matches('summary')){
        const heading=box.querySelector('summary [id]');
        if(heading){q.id=heading.id;heading.removeAttribute('id');}
        box.hidden=true;
      }
      nav.append(q);
    }
    const actions=document.createElement('div');actions.className='reading-end-actions';
    const original=copy.querySelector('button.study-flashcards');
    if(original||/^\d+$/.test(base)||he){
      const card=meta('button','reading-end-link',he?'כרטיסיות':'Flashcards');card.type='button';
      card.onclick=original?()=>original.click():flashcards;
      if(original){card.hidden=original.hidden;original.classList.add('reading-flash-proxy');}
      actions.append(card);
    }
    if(next){
      const b=makeLink(he?'הפרק הבא':'Next chapter','?chapter='+encodeURIComponent(nextId),'reading-end-link');
      b.setAttribute('aria-label',(he?'הפרק הבא: ':'Next chapter: ')+next.title);b.title=next.title;actions.append(b);
    }
    nav.append(actions,readButton);copy.after(nav);
  }
  function prepareBook(copy,ch){
    if(copy.dataset.readingBook)return;copy.dataset.readingBook='1';
    const title=copy.querySelector(':scope>h1');
    if(!title)return;
    for(const caption of copy.querySelectorAll('em')){
      const m=/^\(printed\s+(\d+(?:[–—-]\d+)?)\)$/i.exec(clean(caption.textContent));
      if(!m||!proseOnly(caption))continue;
      const original=document.createElement('span');original.hidden=true;original.append(...caption.childNodes);
      const display=meta('span','reading-printed-page','p'+m[1]);caption.append(original,display);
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
    if(note)copy.append(note);
    if(opening)for(const node of [...copy.children]){
      if(!(node.compareDocumentPosition(opening)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
      if(node.matches('.exam-count,.exam-links,.chapter-exams-reader,.front-practice-note'))opening.after(node);
    }
    for(const block of copy.querySelectorAll(':scope>.note,:scope>blockquote')){
      if(!/^\s*current (?:practice|guidance|clinical distinction)/i.test(clean(block.textContent)))continue;
      const d=disclosure('Current practice','study-current-practice');block.before(d);d.append(block);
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
  }
  return {arrange,mode,finish,prepareBook,expandFirst,cleanSourceGaps,sourceSections,sourceFooter,questionIds,asked,limitBold,tableFor,disclosure};
})();
