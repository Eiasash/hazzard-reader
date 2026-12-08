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
  function sourceFooter(sources,exam,he){
    const f=meta('div','reading-section-footer');f.dir=he?'rtl':'ltr';
    if(sources.size){
      const line=meta('div','reading-sources');line.dir=he?'rtl':'ltr';
      line.append(meta('span','reading-sources-label',he?'מקורות: ':'Sources: '));
      const pages=new Map(),others=[];
      for(const v of sources.values()){
        if(v.page){if(!pages.has(v.chapter))pages.set(v.chapter,[]);pages.get(v.chapter).push(v);}
        else others.push(v);
      }
      const items=[];
      for(const values of pages.values()){
        values.sort((a,b)=>a.page-b.page);
        const runs=[];
        for(const v of values){const last=runs.at(-1);if(last&&last.at(-1).page===v.page-1)last.push(v);else runs.push([v]);}
        for(const run of runs){
          const start=run[0],end=run.at(-1),label=(he?'הזארד עמ׳ ':'Hazzard p. ')+start.page+(end!==start?'–'+end.page:'');
          items.push({title:label,href:start.href,parts:run.slice(1)});
        }
      }
      for(const v of others)items.push({title:v.text,href:v.href,context:v.context,parts:[]});
      function item(v){
        if(v.href)return makeLink(v.title,v.href,'source-item');
        const d=disclosure(v.title,'reading-source-detail');
        d.append(meta('p','reading-source-excerpt',v.context||v.title));return d;
      }
      const extra=[];
      for(const [i,v] of items.entries()){
        if(i<2){if(i)line.append(' · ');line.append(item(v));}else extra.push(v);
        for(const pg of v.parts)extra.push({title:(he?'הזארד עמ׳ ':'Hazzard p. ')+pg.page,href:pg.href});
      }
      if(extra.length){
        const d=disclosure('+'+extra.length,'reading-source-pages');
        d.firstChild.setAttribute('aria-label',he?'מקורות נוספים':'More sources');
        const links=meta('div','reading-source-list');
        extra.forEach((v,i)=>{if(i)links.append(' · ');links.append(item(v));});d.append(links);line.append(' ',d);
      }
      f.append(line);
    }
    if(exam.size)f.append(asked(exam,he));
    return f;
  }
  const sourcesSelect='.inline-cite-group,.study-source-cite,.hams-cite,cite.study-locator,a.cite-line,a.pg-cite,a[href^="http"]';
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
      if(cite.closest('.reading-section-footer,.reading-source-former,.study-abbr,nav,.law-source-index,.study-question-row,[data-reader-metadata="abbr-expansion"]'))continue;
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
      cite.style.setProperty('display','none','important');
    }
  }
  function cleanSourceGaps(block){
    const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT),nodes=[];
    while(walker.nextNode())nodes.push(walker.currentNode);
    const removed=n=>n.parentElement.closest('.reading-source-former');
    function hidePart(text,begin,end){
      if(begin>=end)return;
      if(end<text.length)text.splitText(end);
      const node=begin?text.splitText(begin):text,span=document.createElement('span');
      span.className='reading-source-former';node.before(span);span.append(node);
    }
    for(let i=0;i<nodes.length;i++){
      if(!removed(nodes[i])||i&&removed(nodes[i-1]))continue;
      let end=i+1;while(end<nodes.length&&removed(nodes[end]))end++;
      const prev=nodes[i-1],next=nodes[end];if(!prev||!next)continue;
      const left=prev.data,right=next.data;
      if(/\(\s*$/.test(left)&&/^\s*;/.test(right)){
        const prefix=right.match(/^\s*;\s*/)[0];hidePart(next,0,prefix.length);
      }else if(/\(\s*$/.test(left)&&/^\s*\)/.test(right)){
        hidePart(prev,left.lastIndexOf('('),left.length);
        hidePart(next,0,right.indexOf(')')+1);
      }else if(/\bon\s*$/i.test(left)&&/^\s*\)/.test(right)){
        const suffix=left.match(/\s+on\s*$/i);if(suffix)hidePart(prev,suffix.index,left.length);
      }
    }
  }
  const tested=/^(?:(?:Hazzard|Harrison|Source|מקור)[^.!?]*[.:]\s*)?(?:Tested\s*:|Asked\s*:|נשאל(?:ו)?\s*:)/i;
  function sectionFooter(nodes){
    const sources=new Map(),exams=new Map();
    let last;
    for(const node of nodes){
      if(!node.parentNode||node.matches('[hidden],.reading-section-footer,.reading-past-list,.reading-source-former'))continue;
      if(node.matches('h2,h3,h4,header,nav,details,.study-flashcards,[data-reader-metadata]'))continue;
      last=node;
      for(const block of [node,...node.querySelectorAll('li,p')]){
        const text=clean(block.textContent);
        if(block.matches('li,p')&&(tested.test(text)||/^(?:Hazzard|Harrison|Sources?|מקור)\b.{0,250}?\bTested:/iu.test(text))&&questionIds(block).size){
          for(const [id,y] of questionIds(block))exams.set(id,y);
          block.classList.add('reading-tested-former');
        }
      }
      collectSources(node,sources);
      if(node.querySelector('.reading-source-former'))cleanSourceGaps(node);
    }
    if(last&&(sources.size||exams.size)){
      const f=sourceFooter(sources,exams,rtl(last));last.after(f);
      if(nodes.every(n=>n.hasAttribute('data-reading-full-only')))f.dataset.readingFullOnly='1';
    }
  }
  function sourceSections(container){
    if(container.dataset.readingSources)return;
    container.dataset.readingSources='1';
    let nodes=[];
    const flush=()=>{if(nodes.length)sectionFooter(nodes);nodes=[];};
    for(const node of [...container.children]){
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
    if(pairs.some(p=>!p))return;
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
      const strong=[...p.querySelectorAll('strong,b')].filter(b=>b.closest('p,li')===p&&!b.closest('summary,[data-reader-metadata],a,.reading-source-former'));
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
      if(!segmenter||text.length<550||text.includes('Tested:'))continue;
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
      const text=p.textContent;if(!/(?:סעיף|סעיפי|עמ[׳'״]|נוהל|חוזר)/u.test(text))continue;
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
      if(matches.length<3||matches.some((m,i)=>Number(m[2])!==i+1))continue;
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
      for(const a of cell.querySelectorAll('a[href^="http"]'))sources.set(a.href,{text:sourceLabel(a),href:a.href});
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
    const hooks=copy.querySelector(':scope > #chapter-cram');
    if(numbers){numbers.open=false;numbers.dataset.readingExtra='numbers';}
    if(hooks){hooks.open=false;hooks.dataset.readingExtra='hooks';}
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
    const switcher=meta('nav','reading-switch');switcher.setAttribute('aria-label',he?'תצוגת הסיכום':'Summary view');
    for(const [mode,label] of [['quick',he?'תקציר':'Quick revision'],['full',he?'סיכום מלא':'Full summary']]){
      const a=makeLink(label,'?chapter='+encodeURIComponent(ch)+'&focus='+(mode==='quick'?'revision':'full'),'reading-mode-link');
      a.dataset.summaryMode=mode;switcher.append(a);
    }
    if(title)title.after(switcher);else copy.prepend(switcher);
    const test=copy.querySelector(':scope > details.study-test,:scope > details[data-study-group="recall"]');
    for(const e of [numbers,hooks,...late.sort((a,b)=>['hams','israel','quirks'].indexOf(a.dataset.readingExtra)-['hams','israel','quirks'].indexOf(b.dataset.readingExtra)),test].filter(Boolean))copy.append(e);
    if(test){delete test.dataset.readingFullOnly;test.dataset.readingExtra='test';}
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
      for(const {row,anchor,ul} of moves)if(want)ul.append(row);else if(anchor.isConnected)anchor.after(row);
    }
    copy.dataset.summaryMode=value;
    for(const a of copy.querySelectorAll('.reading-mode-link')){
      if(a.dataset.summaryMode===value)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');
    }
    expandFirst(copy);
  }
  function expandFirst(root){
    if(!root?.isConnected)return;
    for(const span of root.querySelectorAll('.reading-abbr-first'))span.remove();
    const used=new Set();let section=new Set();
    for(const el of root.querySelectorAll('h2,h3,h4,.study-abbr,.abbr-def')){
      if(el.matches('h2,h3,h4')){
        if(!(root.dataset.summaryMode==='quick'&&el.closest('[data-reading-full-only]'))&&!(root.dataset.summaryMode==='full'&&el.closest('[data-reading-quick-only]')))section=new Set();
        continue;
      }
      delete el.dataset.abbrSectionFirst;
      const key=clean(el.textContent).toLowerCase();if(!key||el.closest('[hidden],.reading-source-former,.reading-tested-former,.reading-section-footer,.reading-past-list'))continue;
      if(root.dataset.summaryMode==='quick'&&el.closest('[data-reading-full-only]')||root.dataset.summaryMode==='full'&&el.closest('[data-reading-quick-only]'))continue;
      if(el.closest('details:not([open])')&&!el.closest('summary'))continue;
      if(!section.has(key)){section.add(key);if(el.matches('.study-abbr'))el.dataset.abbrSectionFirst='1';}
      if(used.has(key))continue;used.add(key);
      if(el.matches('.study-abbr')&&el.dataset.abbr)el.after(meta('span','reading-abbr-first',' ('+el.dataset.abbr+')'));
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
      nav.append(q);
    }
    const original=copy.querySelector('button.study-flashcards');
    if(original||/^\d+$/.test(base)||he){
      const card=meta('button','reading-end-link',he?'כרטיסיות':'Flashcards');card.type='button';
      card.onclick=original?()=>original.click():flashcards;
      if(original){card.hidden=original.hidden;original.classList.add('reading-flash-proxy');}
      nav.append(card);
    }
    if(next){
      const b=makeLink(he?'הפרק הבא':'Next chapter','?chapter='+encodeURIComponent(nextId),'reading-end-link');
      b.setAttribute('aria-label',(he?'הפרק הבא: ':'Next chapter: ')+next.title);b.title=next.title;nav.append(b);
    }
    nav.append(readButton);copy.after(nav);
  }
  function prepareBook(copy,ch){
    if(copy.dataset.readingBook)return;copy.dataset.readingBook='1';
    const title=copy.querySelector(':scope>h1');
    if(!title)return;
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
    const quirks=[...copy.children].find(e=>e.matches('h2')&&/^book quirks\b/i.test(clean(e.textContent)));
    if(quirks){const fold=foldRun(quirks,'reading-extra');fold.dataset.readingExtra='quirks';copy.append(fold);}
  }
  return {arrange,mode,finish,prepareBook,expandFirst,sourceSections,sourceFooter,questionIds,asked,limitBold,tableFor,disclosure};
})();
