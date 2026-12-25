/* Reading presentation. Original passages, test prompts and mark units stay in the DOM. */
window.HazzardReading = (() => {
  const clean=text=>HazzardChapterContent.layoutText(text);
  const rtl=node=>node.closest('[dir]')?.dir==='rtl'||HazzardChapterContent.textDir(clean(node.textContent))==='rtl';
  const meta=(tag,cls,text)=>HazzardChapterContent.layoutElement(tag,cls,text);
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
    return pastSittings||=HazzardEvidence.readerIndex().then(data=>new Map(Object.entries(data.years)))
      .catch(()=>HazzardEvidence.references().then(data=>new Map(Object.entries(data.questions).map(([id,e])=>[id,e.sitting.slice(0,4)]))))
      .catch(error=>{pastSittings=null;throw error;});
  }
  function labelAsked(link,ids,byId,scope){
    const years=[...new Set(ids.map(id=>byId.get(id)?.slice(0,4)).filter(Boolean))].sort().reverse().join(', ');
    const related=ids.some(id=>scope&&!scope.has(id)||byId.size&&!byId.has(id));
    // Keep this distinction when a chapter opens a set from another source.
    const url=new URL(link.href);
    if(related)url.searchParams.set('askedRelated','1');
    else url.searchParams.delete('askedRelated');
    if(url.href!==link.href)link.href=url;
    link.textContent=ids.length+(related?' related':' exam')+(ids.length===1?' question':' questions');
    link.insertAdjacentHTML('beforeend',HazzardIcon('forward'));
    link.title=years;
    link.setAttribute('aria-label',[HazzardEvidence.askedDescription(ids.length,related),years].filter(Boolean).join(' \u00b7 '));
  }
  function readingIds(ids){
    const eligible=HazzardMCQ.servable();
    return [...new Set([...ids].map(HazzardMCQ.currentId))].filter(id=>eligible({id}));
  }
  function asked(map,years,scope){
    const ids=readingIds(map.keys());
    const a=makeLink('Exam questions',HazzardMCQ.setURL(ids)+'&asked=1','reading-asked');a.dir='ltr';a.lang='en';
    if(ids.length)labelAsked(a,ids,new Map(),scope);
    sittings().then(byId=>{
      const session=years?.size?ids.filter(id=>years.has(byId.get(id))):ids;
      if(!session.length){a.remove();return;}
      const url=new URL(a.href);
      url.searchParams.set('session',session.join(','));
      a.href=url;
      labelAsked(a,session,byId,scope);
    }).catch(()=>{if(years?.size)a.remove();});
    return a;
  }
  let nextSourcePopup=0;
  function sourceFooter(sources,exam,he,scope){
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
            popup.setAttribute('role','dialog');popup.lang=he?'he':'en';
            HazzardControls.sheet(title,'',popup);
            const choices=meta('ul','reading-page-choices sheet-list');
            for(const page of run){
              const row=meta('li','');
              row.append(makeLink(String(page.page),page.href,'source-page-choice sheet-row'));choices.append(row);
            }
            popup.append(choices);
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
    if(exam.size)footer.prepend(asked(exam,undefined,scope));
    return footer;
  }
  const sourcesSelect='.inline-cite-group,.study-source-cite,cite.study-locator,.study-source-link,a.cite-line,a.pg-cite,a[href^="http"]';
  const hamsPage=String.raw`\d+(?:\.e\d+)?`;
  const hamsRange=String.raw`${hamsPage}(?:\s*[\u2013\u2014\u2212-]\s*${hamsPage})?`;
  const hamsEdition=/^\(?(?:From\s+)?Ham['’]s\s+8e\b(?:,\s*|\s+)?/i;
  const hamsCitation=new RegExp(String.raw`^\(?(?:From\s+)?Ham['’]s\s+8e(?:,\s*|\s+\(?)(?:pp?\.)\s+(${hamsRange}(?:,\s*${hamsRange})*)\)*$`,'i');
  function addSource(sources,text,href){
    // A printed-page mark lists as its page ("[p. 1152]" as "p. 1152"), so it joins the same page cited without brackets.
    text=clean(text).replace(/^(?:(?:Sources?|References?|מקור(?:ות)?)\s*:\s*|From\s+(?=Ham['’]s))/iu,'')
      .replace(/\[\s*(pp?\.\s*\d[^\]]*?)\s*\]/gu,'$1').replace(/^[\s,;·:.]+|[\s,;·:.]+$/g,'');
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
    for(const part of selected){
      // When the citation is the entire link, move its target with its text.
      const link=part.parentElement?.closest('a[href]');
      const cite=link&&clean(link.textContent)===clean(part.textContent)?link:part;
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
      if(cite.closest('thead th'))continue;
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
  const sourceLine=/^(?:Sources?|References?|מקור(?:ות)?)\s*:/iu;
  const tested=/^(?:Tested|Asked|נשאל(?:ו)?)\s*:/i;
  function askedYears(text){
    const years=new Set();
    for(const [,a,b=a] of text.matchAll(/(20\d{2})(?:\s*[-–—]\s*(20\d{2}))?/g)){
      for(let year=Math.max(a,b);year>=Math.min(a,b);year--)years.add(String(year));
    }
    return years;
  }
  function yearLabel(years){
    const runs=[];
    for(const y of years.sort().reverse()){
      const run=runs.at(-1);
      if(run&&run.at(-1)-y===1)run.push(y);else runs.push([y]);
    }
    return runs.map(run=>run.length>2?run[0]+'–'+run.at(-1):run.join(', ')).join(', ');
  }
  function tableSources(node,sources,exams){
    for(const table of [node,...node.querySelectorAll('table')]){
      if(!table.matches('table'))continue;
      const column=[...table.tHead?.rows[0]?.cells||[]].find(th=>/^(?:(?:Pages?|מקור)\s*\/\s*)?(?:Asked\??|נשאל)$/iu.test(clean(th.textContent)));
      if(!column||column.classList.contains('reading-source-former'))continue;
      const scope=HazzardEvidence.chapterExams(table),combined=column.textContent.includes('/');
      const legal=/נשאל/u.test(column.textContent);
      column.classList.add('reading-source-former');
      const index=column.cellIndex;
      for(const row of [...table.tBodies].flatMap(body=>[...body.rows])){
        const cell=row.cells[index],value=row.cells[index-1];
        if(!cell||!value)continue;
        const text=clean(cell.textContent),linked=questionIds(cell);
        const [refs,rawYears='']=combined?text.split(/\s*·\s*(?=(?:20\d{2}|Asked\b|נשאל|—$))/i):['',text];
        const years=askedYears(rawYears);
        const refsLinks=cell.querySelectorAll('a[href]:not([href*="chapter=bank"])');
        for(const a of refsLinks)addSource(sources,sourceLabel(a),a.getAttribute('href'));
        if(!refsLinks.length&&/[\p{L}\p{N}]/u.test(refs)&&!/^(?:20\d{2}|not asked|asked\b|none|no)/i.test(refs))addSource(sources,refs);
        cell.classList.add('reading-source-former');
        if(linked.size||combined&&!legal&&years.size&&exams.size){
          const mark=asked(linked.size?linked:exams,linked.size?null:years,scope);
          mark.classList.add('reading-row-asked');
          value.append(' ',mark);
        }else if(years.size){
          // Bare years do not identify a question. Never turn all papers in a
          // year into a set for this row, or claim a year absent from the map.
          const permitted=scope&&new Set([...scope.values()].map(e=>e.sitting.slice(0,4)));
          const display=[...years].filter(y=>!permitted||permitted.has(y));
          if(!display.length)continue;
          const date=meta('small','reading-row-year',legal?'נשאל: ':'Asked in ');
          date.dir=legal?'rtl':'ltr';date.lang=legal?'he':'en';
          const digits=meta('bdi','',yearLabel(display));digits.dir='ltr';
          date.append(digits);value.append(date);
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
      if(node.querySelector('.reading-source-former'))HazzardChapterContent.cleanSourceGaps(node);
    }
    for(const fold of folds){
      for(const a of fold.querySelectorAll('a[href]')){
        sources.delete(new URL(a.href).href);
      }
    }
    const last=nodes.at(-1);
    if(!last||!(sources.size||exams.size||folds.length))return;
    const footer=sourceFooter(sources,exams,rtl(last),HazzardEvidence.chapterExams(container));
    const generated=footer.querySelector('.reading-sources'),first=folds.shift();
    last.after(footer);
    if(first){
      first.open=true;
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
  function limitBold(root){
    for(const p of root.querySelectorAll('p,li')){
      const strong=[...p.querySelectorAll('strong,b')].filter(b=>proseOnly(b)&&b.closest('p,li')===p&&!b.closest('summary,[data-reader-metadata],a,.reading-source-former'));
      const key=strong.find(b=>/\p{L}/u.test(b.textContent)&&!(/^[\d\s–.,%<>≤≥+−]+$/.test(b.textContent)));
      for(const b of strong)if(b!==key)b.classList.add('reading-plain');
    }
  }
  // Locate a text range across the reader's sentence and highlight spans.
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
  // Only a credit is moved. A colour key, a panel description, or a correction
  // after the credit still belongs to the picture. References may contain
  // parentheses of their own (journal issues, dates, abbreviations).
  function figureCredits(legend,label,register){
    const text=legend.textContent;
    const match=/\((?:[^();]{1,40}(?:,\s+| is ))?(?:reproduced\b|adapted (?:with|from)\b|modified with permission|courtesy (?:of|from)|data from\b|copyright\b|©)|;\s+Data from\b|\bSource:\s+(?=.+\(Reproduced)|(?<=\.\s)Data from\b/i.exec(text);
    if(!match)return;
    const start=match.index;
    let end;
    if(/^data from/i.test(match[0])){
      const stop=text.slice(start).search(/\.(?:\s|$)/);
      if(stop<0)return;
      end=start+stop+1;
    }else{
      const partial=text[start]===';';
      let depth=1;
      end=partial?start+1:text.indexOf('(',start)+1;
      while(end<text.length&&depth){
        if(text[end]==='(')depth++;
        if(text[end]===')')depth--;
        end++;
      }
      if(depth)return;
      if(partial)end--; // Keep the closing bracket of a definition preceding the credit.
    }
    const range=sliceContents(legend,start,end);
    if(!range||!HazzardChapterContent.isProseRange(range))return;
    // Keep the original units and offsets available to search and saved marks.
    const original=document.createElement('span');original.className='reading-source-former';
    original.append(range.extractContents());range.insertNode(original);
    for(const part of original.querySelectorAll('span[data-unit]'))register(part);
    const row=meta('span','source-item',label+' · ');
    const credit=original.cloneNode(true);
    for(const node of credit.querySelectorAll(':not(a[href])'))node.replaceWith(...node.childNodes);
    if(text[start]===';'){
      credit.normalize();
      credit.firstChild.data=credit.firstChild.data.replace(/^;\s*/,'');
    }
    row.append(...credit.childNodes);
    const fold=disclosure('Sources','clinical-sources');
    fold.dataset.readerMetadata='figure-sources';
    fold.append(row);legend.closest('figure').append(fold);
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
  function labelTableGuidance(copy,study,ch){
    const words=text=>(text.toLowerCase().match(/\p{L}+/gu)||[]).filter(word=>word!=='of').sort().join(' ');
    const guides='p[data-content-block="how-to-read"]';
    for(const paragraph of copy.querySelectorAll(study||ch==='articles'?guides+',p:has(>strong:only-child)':guides)){
      const labeled=paragraph.matches(guides);
      const title=clean(paragraph.textContent);
      if(!labeled&&title!==clean(paragraph.firstElementChild.textContent))continue;
      const next=paragraph.nextElementSibling,heading=paragraph.previousElementSibling;
      // Cross-references lead to the real guide in another chapter.
      const link=labeled&&paragraph.querySelector('a[href]');
      if(link&&clean(link.textContent)===title){paragraph.dataset.contentBlock='guide-link';continue;}
      if((labeled||/^how to read\b/i.test(title))&&next?.matches('ul,ol')){
        if(paragraph.parentElement.classList.contains('content-note'))continue;
        // Keep one frame around the title and its list across both books and
        // Study pages. Move intact nodes, preserving highlight spans and IDs.
        paragraph.dataset.contentBlock='how-to-read';
        const box=disclosure('','content-note reading-guide'),summary=box.firstElementChild;
        delete summary.dataset.readerMetadata;
        paragraph.before(box);summary.append(paragraph);
        while(box.nextSibling!==next)box.append(box.nextSibling);
        box.append(next);
      }else if(study&&next?.matches('table,.table-wrap')&&heading?.matches('h2,h3,h4')&&
          !/\d/.test(title)&&words(title)===words(heading.textContent)){
        paragraph.dataset.repeatedTableTitle='';
        const table=next.matches('table')?next:next.querySelector('table');
        if(table&&heading.id&&!table.hasAttribute('aria-label')&&!table.hasAttribute('aria-labelledby'))
          table.setAttribute('aria-labelledby',heading.id);
      }
    }
  }
  function arrange(copy,ch,register){
    if(copy.dataset.readingArranged)return;
    const study=/^(\d+s|laws)$/.test(ch);
    labelTableGuidance(copy,study,ch);
    if(!study)return;
    copy.dataset.readingArranged=ch;
    const he=ch==='laws',title=copy.querySelector(':scope>h1');
    const originals=[...copy.children];
    const late=[];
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
        // A second book beside the chapter: closed until asked for.
        if(el.id==='hams-8e')d.classList.add('reading-guide');
      }else if(/^(?:book quirks|quirks (?:in|of) the book|הערות לספר)/iu.test(text)){
        const d=foldRun(el,'reading-extra');d.classList.add('reading-guide');d.dataset.readingExtra='quirks';late.push(d);
      }
    }
    const numbers=copy.querySelector(':scope > #study-key-numbers');
    const test=copy.querySelector(':scope > details.study-test,:scope > details[data-study-group="recall"]');
    if(test)test.dataset.readingExtra='test';
    const hooks=copy.querySelector(':scope > #chapter-cram');
    if(numbers)numbers.dataset.readingExtra='numbers';
    if(hooks)hooks.dataset.readingExtra='hooks';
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
    const summaryExtras=['quirks','hams','israel'].flatMap(kind=>late.filter(el=>el.dataset.readingExtra===kind));
    const quickExtras=late.filter(el=>el.dataset.readingExtra==='exam-topics');
    for(const e of [numbers,hooks,...quickExtras,...summaryExtras,test].filter(Boolean))copy.append(e);
    for(const box of copy.querySelectorAll('details.study-current-practice')){
      if(box._combinedPracticeFold)continue;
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
    limitBold(copy);sourceSections(copy);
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
    const revision=[numbers,hooks,...quickExtras].filter(Boolean);
    for(const el of copy.children){
       if(el!==title&&el!==syllabus&&!revision.includes(el))el.dataset.readingFullOnly='1';
    }
    for(const el of revision)copy.append(el);

    if(syllabus&&title)title.after(syllabus);
    for(const el of revision)el.dataset.readingQuickOnly='1';
    if(!revision.length){
      const fallback=meta('p','revision-empty','Nothing extra beyond the Summary for this chapter.');
      fallback.dataset.readingQuickOnly='1';
      copy.append(fallback);
    }
    HazzardChapterContent.cleanSourceGaps(copy);
  }
  function mode(copy,want){
    const value=want?'quick':'full';
    if(!copy?.dataset.readingArranged)return;
    copy.dataset.summaryMode=value;
  }
  function finish(copy,{next,nextId,readButton}){
    const nav=document.createElement('nav');nav.className='chapter-nav endcap reading-finished';nav.setAttribute('aria-label','Chapter actions');
    const box=copy.querySelector(':scope > .study-test,:scope > details[data-study-group=recall]');
    if(box){
      const selfChecks=box.querySelector('details.study-self-check,[data-marked]');
      if(!selfChecks)box.classList.add('reading-past-list');
      else for(const links of box.querySelectorAll('.study-question-row,.chapter-exam-membership'))links.classList.add('reading-past-list');
    }
    nav.append(readButton);
    if(next){
      const link=makeLink('Next chapter','?chapter='+encodeURIComponent(nextId),'reading-end-link');
      link.insertAdjacentHTML('beforeend',HazzardIcon('forward'));
      link.title=next.title;
      // The required-articles index builds its links only on first expansion.
      const indexed=copy.querySelector('.law-source-index')?.dataset.chapters?.split(' ').includes(nextId);
      if(!indexed&&![...copy.querySelectorAll('a[href]')].some(a=>a.href===link.href&&!a.closest('details:not([open])')))nav.append(link);
    }
    copy.after(nav);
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
      if(el.matches('[data-reader-metadata]'))continue;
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
    const opening=[...copy.children].find(el=>el.matches('p')&&clean(el.textContent).length>85&&!el.matches('.eyebrow,.read-opening-page-source')&&!el.closest('.reading-byline'));
    if(note)note.classList.add('reading-guide');
    const buildNotes=copy.querySelector('#chapter-notes:not(.read-editorial-notes)');if(buildNotes)buildNotes.hidden=true;
    if(opening)for(const node of [...copy.children]){
      if(!(node.compareDocumentPosition(opening)&Node.DOCUMENT_POSITION_FOLLOWING))continue;
      if(node.matches('.exam-count,.exam-links,details.study-current-practice'))opening.after(node);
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
      const teaching=group[0].matches('.study-current-practice');
      const fold=disclosure(labels.join(' · '),teaching?'book-section-notes':'book-section-notes reading-guide'),summary=fold.firstElementChild;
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
      else if(el.matches('details.edition-note,details.study-current-practice')){
        // Print notes fold away independently of Current practice.
        if(notes.length&&notes[0].matches('.edition-note')!==el.matches('.edition-note'))finishNotes();
        notes.push(el);
      }
    }
    finishNotes();
    const quirks=[...copy.children].find(e=>e.matches('h2')&&/^book quirks\b/i.test(clean(e.textContent)));
    if(quirks){const fold=foldRun(quirks,'reading-extra reading-guide');fold.dataset.readingExtra='quirks';copy.append(fold);}
    // Keep printed page anchors and complete case controls. Other exam links
    // share one section footer; their original anchors still accept old deep links.
    let entries=new Map(),last=null,section=0;
    function finishExams(){
      if(last&&entries.size){
        const footer=sourceFooter(new Map(),entries,false,HazzardEvidence.chapterExams(copy));
        footer.id='book-asked-'+(++section);
        last.after(footer);
      }
      entries=new Map();
    }
    for(const block of [...copy.children]){
      if(block.matches('h1,h2'))finishExams();
      for(const marker of [block,...block.querySelectorAll('.exam-evidence,.section-practice')]){
        if(marker.matches('.exam-evidence')){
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
  // dir=auto skips children with their own direction, including every source link.
  // Read the assembled row itself so its separators follow the citation order.
  function arrangeSources(fold){
    const {textDir,formatSourceItem}=HazzardChapterContent;
    const direction=node=>textDir(clean(node.textContent));
    fold.dir=direction(fold);
    fold.firstElementChild.dir=fold.dir;
    for(const row of fold.querySelectorAll(':scope > div:not([popover])'))row.dir=direction(row);
    for(const item of fold.querySelectorAll('.source-item'))formatSourceItem(item);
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
        const ids=readingIds(params.get('q')?[params.get('q')]:(params.get('session')||'').split(','));
        if(!ids.length){link.remove();continue;}
        link.href=HazzardMCQ.setURL(ids);
        sittings().then(byId=>{
          const linked=ids.filter(id=>byId.has(id));
          if(!linked.length){link.remove();return;}
          const url=new URL(link.href);
          url.searchParams.set('session',linked.join(','));
          link.href=url;
          labelAsked(link,linked,byId);
        }).catch(()=>{});
      }
      HazzardChapterContent.cleanSourceGaps(copy);
    }
    sourceSections(copy);
    for(const part of copy.querySelectorAll('.law-lesson,details:not(.reading-table,.reading-sources,.law-sources,.clinical-sources,.read-references)')){
      if(!part.closest('.reading-sources,.law-sources,.clinical-sources,.read-references'))sourceSections(part);
    }
    for(const cite of copy.querySelectorAll('.study-source-cite,cite.study-locator,.pg-cite,.cite-line,.study-source-link')){
      if(!cite.closest('thead th,[hidden],.reading-source-former,.reading-sources,.law-sources,.clinical-sources,.read-references'))collectSources(cite,pages);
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
    final.classList.add('reading-guide'); // starts closed, like every note about the text
    final.classList.add('chapter-sources');final.dataset.readerMetadata='chapter-sources';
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
          const row=document.createElement('div');row.append(...entries);
          separateSourceItems(row);final.append(row);
        }
      }
      fold.hidden=true;
    }
    if(hams.cited){
      const row=document.createElement('div');
      const label="Ham's 8e"+(hams.pages.size?', '+hamsPageLabel(hams.pages):'');
      row.append(meta('span','source-item',label));
      for(const locator of hams.locators)row.append(' · ',meta('span','source-item',locator));
      final.append(row);
    }
    const title=clean(chapterTitle||copy.querySelector('h1')?.textContent);
    let index=0;
    for(const node of copy.querySelectorAll('a.reading-asked')){
      const url=new URL(node.href);
      url.searchParams.set('asked',ch+':'+(++index));
      if(title)url.searchParams.set('askedTitle',title.slice(0,120));
      node.href=url;
    }
    // Book can paint its opening while the remaining blocks are detached.
    // Keep the section order and footer destinations from the complete chapter.
    const evidence=[],footers=[];
    for(const node of copy.querySelectorAll('h1,h2,h3,.reading-section-footer')){
      if(!node.matches('.reading-section-footer')){evidence.push(node);continue;}
      const link=node.querySelector(':scope > a.reading-asked');
      if(link)evidence.push(link);
      if(!node.querySelector('.reading-asked,[popover]'))node.hidden=true;
      else footers.push(node);
    }
    sittings().then(byId=>{
      // Memory hooks render before the chapter map arrives. Resolve their links
      // against the same scope once they are in the finished reading column.
      const scope=HazzardEvidence.chapterExams(copy);
      if(scope)for(const link of copy.querySelectorAll('.memory-hook a.reading-asked')){
        const ids=new URL(link.href).searchParams.get('session')?.split(',');
        if(ids?.length)labelAsked(link,ids,byId,scope);
      }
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
      arrangeSources(final);
      for(const row of final.querySelectorAll('.source-item'))HazzardChapterLabel.references(row);
      copy.append(final);
    }
    HazzardChapterContent.cleanSourceGaps(copy);
  }
  // Replace a layout disclosure without re-parsing any registered passage.
  function openBlock(fold,heading){
    const section=document.createElement('section'),summary=fold.firstElementChild;
    for(const attr of fold.attributes)if(attr.name!=='open')section.setAttribute(attr.name,attr.value);
    if(heading){
      // The disclosure can already hold the authored heading. Keep that
      // heading, its anchor and its registered words as one navigation target.
      const head=summary.querySelector(':scope > :is(h1,h2,h3,h4,h5,h6)')||document.createElement(heading);
      head.classList.add('hook-heading');
      if(summary.contains(head)){
        const parts=[...summary.childNodes],at=parts.indexOf(head);
        head.prepend(...parts.slice(0,at));head.append(...parts.slice(at+1));
      }else head.append(...summary.childNodes);
      section.append(head);
    }else section.append(...summary.childNodes);
    summary.remove();section.append(...fold.childNodes);fold.replaceWith(section);
    return section;
  }
  function labelEnd(fold,label){
    const head=fold.firstElementChild;
    const original=head.querySelector('#hams-8e');
    if(original&&!head.id){head.id=original.id;original.removeAttribute('id');}
    const old=document.createElement('span');old.hidden=true;old.append(...head.childNodes);
    head.append(old,meta('span','end-label',label));
  }
  function noteAt(note,target){
    const tableTitle=target?.matches('.reading-table-frame')?
      target.querySelector(':scope > .reading-table-title .reading-table-subject'):null;
    if(tableTitle)target=tableTitle;
    if(target?.matches('ul,ol')){
      target=target.lastElementChild;
      while(target?.lastElementChild?.matches('p,ul,ol')){
        target=target.lastElementChild;
        if(target.matches('ul,ol'))target=target.lastElementChild;
      }
    }
    if(!target||note.matches('[data-marked]')||note.querySelector('[data-marked]'))return;
    const mark=meta('button','print-note','●');mark.type='button';
    mark.setAttribute('aria-label','Note about the print');
    mark.onclick=()=>HazzardStudyPage.showReadingNote(mark,[note]);
    note.hidden=true;note._noteButton=mark;
    if(target===note){
      if(/\s$/u.test(note.previousSibling?.textContent||''))mark.classList.add('print-note-inline');
      note.before(mark);
    }else if(tableTitle){
      // Keep the dot beside the last visible title word, including when the
      // title wraps. Move the registered text node rather than copying it.
      const walker=document.createTreeWalker(tableTitle,NodeFilter.SHOW_TEXT);
      let tail;
      while(walker.nextNode()){
        const node=walker.currentNode;
        if(/\S/u.test(node.data)&&!node.parentElement.closest('[hidden],.sr-only'))tail=node;
      }
      if(tail){
        const word=tail.splitText(tail.data.search(/\S+\s*$/u));
        const ending=document.createElement('span');ending.className='print-note-tail';
        word.before(ending);ending.append(word,mark);
      }else tableTitle.append(mark);
    }else target.append(mark);
  }
  function bookNotes(copy){
    const intro=copy.querySelector('.read-editorial-notes');
    if(intro)noteAt(intro,copy.querySelector(':scope > p:not(.eyebrow,.read-opening-page-source,[hidden])')||intro);
    for(const note of copy.querySelectorAll('.book-sic')){
      const line=note.closest('p');
      if(!line||note.closest('.read-inline-question'))continue;
      if(!clean(line.textContent).startsWith('[sic')&&clean(line.textContent)!==clean(note.textContent)){noteAt(note,note);continue;}
      const block=line.closest('.note')||line;
      let prev=block.previousElementSibling;
      while(prev?.matches('[data-reader-metadata],[hidden],.reading-section-footer,.read-inline-question,.reading-source-former'))prev=prev.previousElementSibling;
      noteAt(block,prev);
    }
    for(const note of copy.querySelectorAll('.edition-note')){
      let target=note.previousElementSibling;
      while(target?.matches('.book-section-notes,.edition-note,[hidden]'))target=target.previousElementSibling;
      noteAt(note,target);
    }
    const text=copy._readingMaterial?.quirks;
    if(text){
      const fold=disclosure('Misprints in this chapter','chapter-misprints');
      const body=document.createElement('div');body.innerHTML=marked.parse(text);
      fold.append(body);copy.append(fold);
    }
    const normalize=node=>clean(HazzardChapterContent.sourceText(node)).replace(/[^\p{L}\d]+/gu,'').toLowerCase();
    for(const box of copy.querySelectorAll(':scope > .reading-table-frame:has(table)')){
      // An adjacent list can be a second transcription of exactly the same
      // lines. Keep it addressable when a mark or a legacy link lands there.
      const label=box.nextElementSibling,list=label?.matches('p:has(>em:only-child)')?label.nextElementSibling:label;
      if(!list?.matches('ul,ol')||list.querySelector('[data-marked]'))continue;
      const text=normalize(list),grid=normalize(box.querySelector('table'));
      if(text.length>50&&grid.includes(text)){
        for(const el of new Set([label,list]))el.dataset.tableHeadingCopy='';
      }
    }
    const words=HazzardChapterContent.proseWalker(copy);
    const tagged=[],excluded='[data-marked],[data-reader-metadata],tfoot,.printed-notes,.book-table-footnote';
    while(words.nextNode()){
      const node=words.currentNode;
      if(node.data.includes('*')&&!node.parentElement.closest(excluded))tagged.push(node);
    }
    const scope=document.createRange();
    const lineText=()=>{
      const fragment=scope.cloneContents();
      for(const line of fragment.querySelectorAll('br'))line.replaceWith('\n');
      return fragment.textContent;
    };
    for(const node of tagged){
      const data=node.data,edge=[...data.matchAll(/(?<!\*)\*([^\s*](?:[^*\r\n]*[^\s*])?)\*(?!\*)/gu)];
      if(!edge.length)continue;
      const block=node.parentElement.closest('p,li,td,th,figcaption,h2,h3,h4')||node.parentElement;
      scope.selectNodeContents(block);scope.setEndBefore(node);
      const before=lineText();
      scope.selectNodeContents(block);scope.setStartAfter(node);
      const after=lineText();
      for(const match of edge.reverse()){
        const end=match.index+match[0].length;
        const left=(before+data.slice(0,match.index)).split(/\r?\n/).at(-1);
        if(!left.trim()||left.trimStart().startsWith('*')||left.endsWith('*')||
           end===data.length&&after.startsWith('*'))continue;
        const tail=node.splitText(match.index);
        tail.splitText(match[0].length);
        const strong=document.createElement('strong');strong.textContent=match[1];tail.replaceWith(strong);
      }
    }
    for(const heading of copy.querySelectorAll(':scope > :is(h2,h3,h4)')){
      const media=heading.nextElementSibling;
      if(!media?.matches('.reading-table-frame'))continue;
      const intro=media.nextElementSibling;
      if(intro?.matches('p:not([hidden],.reading-source-former,.reading-tested-former)'))media.before(intro);
    }
  }
  function readingBoxes(root){
    for(const fold of root.querySelectorAll('details.study-current-practice')){
      const block=openBlock(fold,'div');
      block.classList.remove('book-note-entry');
      block.querySelector('.hook-heading')?.insertAdjacentHTML('afterbegin',HazzardIcon('warning'));
      for(const el of block.querySelectorAll('[data-practice-prefix]'))el.hidden=true;
      const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT),nodes=[];
      while(walker.nextNode())if(!walker.currentNode.parentElement.closest('[hidden],summary,.hook-heading,[data-reader-metadata]'))nodes.push(walker.currentNode);
      // A registered unit may split even the first word of the practice label.
      const text=nodes.map(n=>n.data).join('');
      for(const match of [...text.matchAll(/\b(?:Exam|Now):/g)].reverse()){
        let at=match.index,remaining=match[0].length;
        for(const node of nodes){
          if(at>=node.length){at-=node.length;continue;}
          const part=at?node.splitText(at):node;
          if(remaining<part.length)part.splitText(remaining);
          const bold=document.createElement('strong');
          if(remaining===match[0].length&&match[0]==='Now:')part.before(document.createElement('br'));
          part.before(bold);bold.append(part);remaining-=part.length;
          if(!remaining)break;
          at=0;
        }
      }
    }
    for(const el of root.querySelectorAll('.mistake-trap,.memory-hook li')){
      if(el.closest('.reading-guide,[hidden]')||el.querySelector('.trap-label'))continue;
      if(!/^(?:exam )?trap\s*:/i.test(clean(el.textContent)))continue;
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
      let len=el.textContent.match(/^\s*(?:exam )?trap\s*:\s*/i)?.[0].length||0;
      while(len&&walker.nextNode()){
        const node=walker.currentNode,n=Math.min(len,node.length);node.deleteData(0,n);len-=n;
      }
      el.classList.add('mistake-trap');el.prepend(meta('strong','trap-label','Exam trap'));
      HazzardChapterContent.capitalizeBoxStart(el);
    }
  }

  function openReadingSections(copy){
    for(const fold of copy.querySelectorAll('details.study-numbers,details.study-cram,details.memory-hook')){
      const kind=fold.classList.contains('study-cram')?'h2':fold.classList.contains('memory-hook')?'div':'';
      const section=openBlock(fold,kind);
      if(section.classList.contains('study-numbers')){
        const title=section.querySelector(':scope>h2');
        if(title&&section.querySelector('table'))title.classList.add('sr-only');
      }
    }
    for(const fold of copy.querySelectorAll('details.content-note.reading-guide:not([hidden])')){
      if(fold._noteButton)continue;
      const marked=fold.matches('[data-marked]')||fold.querySelector('[data-marked]');
      if(marked){openBlock(fold,'div');continue;}
      const trigger=meta('button','reading-guidance-link','How to read');
      trigger.type='button';
      trigger.onclick=()=>HazzardStudyPage.showReadingNote(trigger,[fold]);
      for(const key of ['readingFullOnly','readingQuickOnly'])if(fold.dataset[key]!==undefined)trigger.dataset[key]=fold.dataset[key];
      fold.before(trigger);fold.hidden=true;fold._noteButton=trigger;
    }
  }
  async function compose(copy,ch){
    openReadingSections(copy);
    if(!copy.matches('[data-reading-arranged],[data-reading-book]'))return;
    const book=copy.hasAttribute('data-reading-book');
    const source=copy.querySelector(':scope > .chapter-sources');
    if(book)bookNotes(copy);
    for(const grid of copy.querySelectorAll('.reading-definition-grid')){
      const block=grid.closest('.reading-table-frame');
      let head=block.previousElementSibling;
      while(head&&!head.matches('h2,h3'))head=head.previousElementSibling;
      if(head?.matches('h3'))head.dataset.sectionHeading='';
    }
    const hams=copy.querySelector(':scope > [data-reading-extra=hams]');
    if(hams){
      labelEnd(hams,'More on this from Ham’s Geriatrics');
      delete hams.dataset.readingFullOnly;
      HazzardTables.combineComparisons(hams);
      copy.append(hams);
    }
    if(source){delete source.dataset.readingFullOnly;copy.append(source);}
    const quirks=copy.querySelector(':scope > [data-reading-extra=quirks]');
    if(quirks&&!quirks.querySelector('[data-marked]'))quirks.hidden=true;
    for(const fold of copy.querySelectorAll('details[data-reading-extra=israel]'))openBlock(fold,'h2');
    for(const old of copy.querySelectorAll('.book-section-notes'))old.remove();
    readingBoxes(copy);
    const years=await sittings();
    const chapter=HazzardEvidence.chapterExams(copy);
    function group(links,host,small=false){
      const ids=readingIds(links.flatMap(link=>(new URL(link.href).searchParams.get('session')||'').split(',').filter(Boolean)));
      if(!ids.length)return;
      const link=links[0],url=new URL(link.href);
      url.searchParams.set('session',ids.join(','));link.href=url;
      labelAsked(link,ids,years,chapter);
      link.classList.toggle('hook-exams',small);

      for(const extra of links.slice(1))extra.remove();
      host.append(link);
    }
    for(const link of copy.querySelectorAll('a.reading-row-asked'))link.remove();
    for(const hook of copy.querySelectorAll('.memory-hook')){
      group([...hook.querySelectorAll('a.reading-asked')],hook.querySelector('.memory-hook-body')||hook,true);
    }
    // A section owns every citation in its paragraphs and tables. Keep
    // the original landmarks in place for old addresses and notebook marks.
    let pending=[],last;
    function flush(){
      if(!pending.length)return;
      const footer=pending.at(-1).closest('.reading-section-footer')||meta('div','reading-section-footer');
      group(pending,footer);
      footer.hidden=false;
      last.after(footer);
      pending=[];
    }
    for(const node of [...copy.children]){
      if(node.matches('[data-reading-quick-only]'))continue;
      if(node.matches('h2,[data-reading-extra],.chapter-sources,.chapter-misprints'))flush();
      if(node.matches('[hidden],.reading-source-former,.reading-tested-former,.read-inline-question,.reading-past-list'))continue;
      pending.push(...node.querySelectorAll('a.reading-asked'));
      last=node;
    }
    flush();
    if(chapter?.size){
      const practice=makeLink('Practice this chapter',HazzardMCQ.setURL([...chapter.keys()]),'reading-practice-chapter');
      practice.dataset.standaloneLink='';
      practice.insertAdjacentHTML('afterbegin',HazzardIcon('play'));
      practice.insertAdjacentHTML('beforeend',HazzardIcon('forward'));
      const end=copy.querySelector(':scope > :is([data-reading-extra=hams],.chapter-sources,.chapter-misprints)');
      if(end)end.before(practice);
      else copy.append(practice);
    }
    for(const footer of copy.querySelectorAll('.reading-section-footer')){
      if(!footer.querySelector('a.reading-asked'))footer.hidden=true;
    }
  }

  return {compose,readingBoxes,arrange,mode,finish,prepareBook,prepareLawSources,finishSources,figureCredits,isSourceLine:text=>sourceLine.test(text),sourceSections,sourceFooter,questionIds,asked,limitBold,disclosure};
})();
