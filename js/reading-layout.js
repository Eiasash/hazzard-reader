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
  // "June 2026 Q10 Which drug is cut first?": the date and the link leave the text.
  function askedLine(row){
    row.classList.replace('study-question-row','article-question');
    for(const link of row.querySelectorAll('a[href*="chapter=bank"]')){
      const words=document.createElement('span');words.dataset.question=new URL(link.href).searchParams.get('q')||'';
      words.append(...link.childNodes);link.replaceWith(words);
      const date=words.querySelector(':scope > span');
      if(date&&/\bQ\d+$/.test(clean(date.textContent)))date.hidden=true;
    }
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
  function labelAsked(link,ids,byId){
    const years=[...new Set(ids.map(id=>byId.get(id)?.slice(0,4)).filter(Boolean))].sort().reverse().join(', ');
    // A question of another chapter is an exam question like the others. Only a set with a question of our own is not.
    const exam=!byId.size||ids.every(id=>byId.has(id));
    const one=ids.length===1;
    link.textContent=link.lang==='he'?(one?(exam?'שאלת בחינה':'שאלה')+' אחת':ids.length+' שאלות'+(exam?' בחינה':'')):ids.length+(exam?' exam':'')+(one?' question':' questions');
    link.insertAdjacentHTML('beforeend',HazzardIcon('forward'));
    link.title=years;
    link.setAttribute('aria-label',[exam&&link.lang!=='he'?HazzardEvidence.askedDescription(ids.length):link.textContent,years].filter(Boolean).join(' \u00b7 '));
  }
  function readingIds(ids){
    const eligible=HazzardMCQ.servable();
    return [...new Set([...ids].map(HazzardMCQ.currentId))].filter(id=>eligible({id}));
  }
  function asked(map,years,he){
    const ids=readingIds(map.keys());
    const a=makeLink('Exam questions',HazzardMCQ.setURL(ids)+'&asked=1','reading-asked');a.dir=he?'rtl':'ltr';a.lang=he?'he':'en';
    if(ids.length)labelAsked(a,ids,new Map());
    sittings().then(byId=>{
      const session=years?.size?ids.filter(id=>years.has(byId.get(id))):ids;
      if(!session.length){a.remove();return;}
      const url=new URL(a.href);
      url.searchParams.set('session',session.join(','));
      a.href=url;
      labelAsked(a,session,byId);
    }).catch(()=>{if(years?.size)a.remove();});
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
          const range=/^pp?\.\s*(\d+)(?:\s*[–—-]\s*(\d+))?$/.exec(label);
          if(range&&!v.href&&pages.some(first=>first.page===Number(range[1])&&
            Number(range[2]||range[1])-first.page+1===pages.filter(p=>p.chapter===first.chapter&&p.page>=first.page&&p.page<=Number(range[2]||range[1])).length))continue;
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
    if(exam.size)footer.prepend(asked(exam,undefined,he));
    return footer;
  }
  // "(2026)", "of 2026" or "(label, 2026)" among the sources names nothing. It stays in its sentence, beside what it dates.
  const bareYear=/^\(?\s*(?:(?:of|in|from)\s+|label,\s*)?(?:19|20)\d{2}(?:\s+label)?\s*\)?$/i;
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
    // A hook writes "1209–1211" as two links. The pages between them are sources as well.
    for(const token of remaining.querySelectorAll('.cite-token')){
      const range=clean(token.textContent).match(/(\d+)\s*[–—-]\s*(\d+)/),from=token.querySelector('a[href]');
      if(range&&from)addSource(sources,'pp. '+range[1]+'–'+range[2],from.getAttribute('href'));
    }
    for(const a of links){
      // Links in brackets belong to the source they stand behind: "Ch. 5 (praxis, aphasia, crossed signs)".
      const before=document.createRange();before.setStart(remaining,0);before.setEndBefore(a);
      const ahead=before.toString(),open=ahead.lastIndexOf('(')>ahead.lastIndexOf(')')&&/\p{L}.*\($/u.test(ahead.slice(0,ahead.lastIndexOf('(')+1).split(/[;·]/).at(-1));
      if(!a.href.includes('chapter=bank'))addSource(sources,sourceLabel(a).replace(/^(Table|Figure)s(?= \d+[-–]\d+[a-z]?$)/,'$1').replace(/^(?=\d+[-–]\d+[a-z]?$)/,/figure/i.test(a.hash)?'Figure ':'Table '),a.getAttribute('href'));
      a.replaceWith(open?a.textContent:' · ');
    }
    for(const part of remaining.textContent.split(/\s*[;·]\s*|,\s*(?=[);])/)){
      // What is left between two links (and, with, Tables and) names no source.
      const text=part.replace(/[\s,(]+(?:tables?\s+)?(?:and|or|with)\s*$/i,'').replace(/^\s*(?:and|or|with)\b\s*/i,'');
      if(!/^(?:(?:Sources?|References?)\s*:)?[\s(),.]*$/i.test(text)&&!/^\s*tables?\s*$/i.test(text))addSource(sources,text);
    }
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
      if(!links.length&&bareYear.test(clean(cite.textContent)))continue;
      // An external link is a source when labelled as a citation or placed at the end of a teaching block.
      // An address that is what its cell is for (Web address, "search online here:") stays in the table.
      const own=cite.matches('a[href^="http"]')&&cite.closest('td');
      if(own&&(cite.previousElementSibling?.matches('br')||cite.parentElement.matches('.cell-line')&&clean(cite.parentElement.textContent)===clean(cite.textContent)||clean(own.textContent)===clean(cite.textContent)||/:\s*$/.test(cite.previousSibling?.textContent||'')))continue;
      if(cite.matches('a[href^="http"]')&&!cite.closest('.memory-aid-source,.clinical-sources,.law-sources')&&
        !/(?:source|guidelin|circular|label|trial|study|review|MoH|Harrison|Hazzard|et al|20\d{2}|עמ[׳״']|ברוקדייל|למ[״״\u0022]ס|משרד הבריאות|חוזר|נוהל|תקנות|חוק)/i.test(sourceLabel(cite))){
        const after=document.createRange();after.selectNodeContents(node);after.setStartAfter(cite);
        if(/[\p{L}\p{N}]/u.test(after.toString()))continue;
        // The last of several linked names belongs to its sentence.
        if(/\b(?:and|or)\s*$/i.test(cite.previousSibling?.textContent||''))continue;
      }
      if(links.some(a=>a.href.includes('chapter=bank')))continue;
      // "note Harrison 22e's update that ...": without its name the sentence says whose update no more.
      if(!links.length&&/^['’]s\b/.test(cite.nextSibling?.textContent||''))continue;
      if(links.length){
        for(const a of links)put(sourceLabel(a),a.getAttribute('href'));
        // Keep mixed named/linked references intact. Names carry information a bare page link cannot express.
        if(cite!==links[0]){
          const remaining=cite.cloneNode(true);for(const a of remaining.querySelectorAll('a'))a.remove();
          const tail=clean(remaining.textContent).replace(/^[\s()[\],;·–—-]+|[\s()[\],;·–—-]+$/g,'');
          if(tail&&/[\p{L}]{3,}/u.test(tail)&&!/^(?:and|or|see)$/i.test(tail))put(tail,null);
        }
      }else{
        // "STOPP (version 3, 2023)": the version alone names no source.
        const name=/^\W*version \d/i.test(cite.textContent)&&/([\p{Lu}][\p{L}\d-]+)\s*$/u.exec(cite.previousSibling?.textContent||'')?.[1];
        put((name?name+' ':'')+sourceLabel(cite),null);
      }
      if(cite.matches('.study-source-cite')&&!/^\s*[([]/.test(cite.textContent)){
        const following=cite.nextSibling?.textContent||'',before=cite.previousSibling?.textContent||'';
        // Its name goes to the sources. A sentence that it opened keeps a subject, whatever the verb.
        if(/^\s*(?:recommend|describ|report|lists?\b|state|suggest|found|advise)/i.test(following)||/(?:^|[.!?:]\s+)$/.test(before)&&/^\s+\p{Ll}/u.test(following))
          cite.after(meta('span','reading-attribution',/^Harrison|^Hazzard|^Ham[’']/i.test(cite.textContent)?'The textbook':'The authors'));
      }
      cite.classList.add('reading-source-former');
    }
  }
  const sourceLine=/^(?:Sources?|References?|מקור(?:ות)?)\s*:/iu;
  const tested=/^(?:Tested|Asked|נשאל(?:ו)?|שאלות בחינה(?: מקושרות)?)\s*:/i;
  // The question button stands at the end of the subsection that answers it (Eias, 31.12.2026), never under an opening or
  // closing section, which answers none. What belongs to no subsection waits in the chapter's Questions.
  const subsection='h1,h2,h3,h4,p.reading-subtitle:not(.reading-table-subject)';
  const teachesNothing=/^(?:Learning Objectives|Key Clinical Points|Introduction|Conclusions?|Summary|Acknowledge?ments?|Further Reading|Selected Websites)$/i;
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
          const mark=asked(linked.size?linked:exams,linked.size?null:years);
          mark.classList.add('reading-row-asked');
          value.append(' ',mark);
        }else if(years.size){
          // Bare years do not identify a question. Never turn all papers in a
          // year into a set for this row, or claim a year absent from the map.
          const permitted=scope&&new Set([...scope.values()].map(e=>e.sitting.slice(0,4)));
          const display=[...years].filter(y=>!permitted||permitted.has(y));
          if(!display.length)continue;
          value.append(yearMark(display,legal));
        }
      }
    }
  }
  function sectionFooter(nodes,container){
    const sources=new Map(),exams=new Map(),folds=[];
    const lesson=container.matches('.law-lesson');
    const article=lesson&&container.closest('[data-chapter-id=articles]');
    const insideHook=container.matches('.memory-hook-body');
    const articles=!!container.closest('[data-chapter-id=articles]');
    // Israeli law and Required articles print their questions as links in the text.
    const listed=articles||!!container.closest('[data-chapter-id=laws]');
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
          const row=listed&&block.matches('.study-question-row');
          if(tested.test(text)||badgeOnly||row||block.matches('.memory-aid-source')){
            const ids=questionIds(block);
            if(ids.size){
              for(const entry of ids)exams.set(...entry);
              // The button of the section opens the question. In Required articles the text below answers it, so its words stay.
              if(row&&articles){askedLine(block);continue;}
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
        // The Book has already given its questions to their subsections (prepareBook).
        if(!ids?.length||lesson&&!article||container.closest('[data-reading-book]'))continue;
        for(const [id] of ids)exams.set(id,'');
        badge.classList.add('reading-tested-former');
      }
    }
    for(const node of nodes){
      if(node.matches('.reading-source-former,.reading-tested-former'))continue;
      if(node.matches('.law-sources,.clinical-sources')){folds.push(node);continue;}
      for(const fold of node.querySelectorAll('.clinical-sources'))folds.push(fold);
      for(const drawing of [node,...node.querySelectorAll('[data-printed-page]')])if(drawing.dataset.printedPage)addSource(sources,drawing.dataset.printedPage);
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
    const footer=sourceFooter(sources,exams,rtl(last));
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
      if(node.matches(subsection)){flush();nodes.push(node);continue;}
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
    while(d.nextSibling&&!d.nextSibling.matches?.('h2,details.study-numbers,details.study-test,details.study-cram,details.reading-extra,.study-flashcards,.chapter-nav,.chapter-exam-membership'))
      d.append(d.nextSibling);
    return d;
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
      if(p.closest('[data-reader-metadata],.law-sources,.study-question-row,.article-question')||p.querySelector('li,p,table,details'))continue;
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
  // One order on every page (Eias, 31.12.2026). The chapter file names a part over its first section,
  // and the same parts divide the Key numbers. Each memory hook joins its part.
  function nameParts(copy){
    for(const mark of copy.querySelectorAll('[data-reader-metadata="part"]')){
      let first=mark.nextElementSibling;while(first&&!first.matches('h2'))first=first.nextElementSibling;
      if(first)first.dataset.part=mark.dataset.part;
      mark.remove();
    }
  }
  function placeHooks(numbers,hooks){
    for(const heading of numbers.querySelectorAll(':scope>h3')){
      heading.dataset.part=clean(heading.textContent);
      const table=heading.nextElementSibling?.matches('table,.table-wrap')?heading.nextElementSibling:heading;
      table.after(...[...hooks?.querySelectorAll('.memory-aid')||[]].filter(hook=>hook.dataset.revisionGroup===heading.dataset.part));
    }
    if(hooks?.querySelector('.memory-aid'))return hooks;
    hooks?.remove();return null;
  }
  function arrange(copy,ch,register){
    if(copy.dataset.readingArranged)return;
    if(ch==='articles'){
      for(const first of copy.querySelectorAll('.study-question-row:has(+.study-question-row)')){
        if(first.closest('.related-article-questions'))continue;
        const pair=document.createElement('div');pair.className='related-article-questions';first.before(pair);
        while(pair.nextElementSibling?.matches('.study-question-row'))pair.append(pair.nextElementSibling);
      }
    }
    const study=/^(\d+s|laws)$/.test(ch);
    labelTableGuidance(copy,study,ch);
    if(!study)return;
    copy.dataset.readingArranged=ch;
    nameParts(copy);
    const he=ch==='laws',title=copy.querySelector(':scope>h1');
    const originals=[...copy.children];
    const late=[];
    for(const el of originals){
      if(el.parentElement!==copy||!el.matches('h2'))continue;
      const text=clean(el.textContent);
      if(/^(past[- ](?:exam|paper) questions?|exam questions|מה (?:נשאל|שאלו))/i.test(text)){
        el.classList.add('reading-past-list');
        for(let n=el.nextElementSibling;n&&!n.matches('h2,details.study-test,details.study-numbers,details.study-cram,.study-flashcards');n=n.nextElementSibling){
          if(n.matches('.chapter-exam-membership,p,ul,ol')&&(!n.querySelector('details.study-self-check')||n.matches('.chapter-exam-membership')))n.classList.add('reading-past-list');
        }
      }
      if(he&&/^המספרים:/.test(text)){
        const lookup=foldRun(el,'reading-extra reading-guide');
        lookup.dir=lookup.firstElementChild.dir='rtl';lookup.lang='he';
        continue;
      }
      if(el.id==='hams-8e'||!he&&HazzardStudyPage.israelHeading(el)){
        const d=foldRun(el,'reading-extra');d.dataset.readingExtra=el.id==='hams-8e'?'hams':'israel';late.push(d);
        // A second book beside the chapter: closed until asked for.
        if(el.id==='hams-8e')d.classList.add('reading-guide');
      }else if(/^(?:book quirks|quirks (?:in|of) the book|הערות לספר)/iu.test(text)){
        const d=foldRun(el,'reading-extra');d.classList.add('reading-guide');d.dataset.readingExtra='quirks';late.push(d);
      }
    }
    const numbers=copy.querySelector(':scope > #study-key-numbers');
    const test=copy.querySelector(':scope > details.study-test');
    if(test)test.dataset.readingExtra='test';
    let hooks=copy.querySelector(':scope > #chapter-cram');
    if(numbers&&!he)hooks=placeHooks(numbers,hooks);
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
    const syllabus=window.HazzardElectiveChapters?.has(ch.slice(0,-1))&&
      [...copy.querySelectorAll(':scope > :is(.note,blockquote)')].find(note=>/\bP005-2026\b/.test(note.textContent));
    sourceSections(copy);
    for(const part of copy.querySelectorAll('details.study-numbers,details.study-current-practice,details.reading-extra,.law-lesson'))sourceSections(part);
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
    if(copy.dataset.summaryMode===value)return;
    copy.dataset.summaryMode=value;
    HazzardTables.placeRevisionTable(copy,want);
    dispatchEvent(new Event('hazzard-summary-mode'));
  }
  function finish(copy,{next,nextId,readButton}){
    const nav=document.createElement('nav');nav.className='chapter-nav endcap reading-finished';nav.setAttribute('aria-label','Chapter actions');
    const box=copy.querySelector(':scope > .study-test');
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
      nav.append(link);
    }
    copy.after(nav);
  }
  function orderBookOpening(copy){
    const opening=[];
    for(const label of ['Learning Objectives','Key Clinical Points']){
      const heading=[...copy.querySelectorAll(':scope > :is(h2,h3,h4)')].find(h=>clean(h.textContent).toLowerCase()===label.toLowerCase());
      if(!heading)continue;
      opening.push(heading);
      for(let next=heading.nextElementSibling;next;next=next.nextElementSibling){
        if(next.matches('ul,ol')){opening.push(next);continue;}
        // A point cut by a printed page goes on behind the page number.
        if(next.matches('p')&&opening.at(-1).matches('ul,ol,p')&&!/[.!?:]$/.test(clean(opening.findLast(el=>el.matches('ul,ol'))?.lastElementChild?.textContent||'.'))&&
           (next.matches(':has(>a.pg:only-child)')||/^\p{Ll}/u.test(clean(next.textContent)))){
          opening.push(next);continue;
        }
        if(next.matches('.note,blockquote')&&next.nextElementSibling?.matches('ol,ul')&&
           opening.at(-1)?.matches('ol,ul')&&/^\s*\[sic\b/i.test(clean(next.textContent))){
          opening.push(next);continue;
        }
        if(next.matches('p')&&clean(next.textContent).length<90&&next.querySelector('strong,em')&&next.nextElementSibling?.matches('ul,ol')){
          opening.push(next);continue;
        }
        break;
      }
    }
    if(!opening.length)return;
    const first=[...copy.children].find(el=>!opening.includes(el)&&
      !el.matches('h1,.reading-byline,.read-editorial-notes,.read-opening-page-source,[data-reader-metadata],[hidden],p:has(>a.pg:only-child)')&&
      (el.matches('h2,h3,h4,p,ul,ol,figure,table')&&clean(el.textContent)));
    if(!first)return;
    first.before(...opening);
    if(first.matches('p')&&!first.querySelector('img,svg')){
      const heading=meta('h2','book-text-heading','Introduction');
      first.before(heading);
    }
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
      if(!/^(?:By\s+)?(?:(?:[A-ZÀ-Ž][\p{L}’'.-]+|de|del|da|van|von|al)\s+){1,7}(?:[A-ZÀ-Ž][\p{L}’'.-]+)(?:\s*,|\s+and\s+|$)/u.test(text))break;
      bylines.push(el);
    }
    if(bylines.length){
      const by=document.createElement('div');by.className='reading-byline';title.after(by);
      bylines.forEach((el,i)=>{if(i)by.append(', ');by.append(el);});
    }
    orderBookOpening(copy);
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
        const footer=sourceFooter(new Map(),entries,false);
        footer.id='book-asked-'+(++section);
        last.after(footer);
      }
      entries=new Map();
    }
    let teaches=false;
    for(const block of [...copy.children]){
      if(block.matches(subsection)){
        finishExams();
        if(block.matches('h1,h2'))teaches=block.matches('h2')&&!teachesNothing.test(clean(block.textContent));
      }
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
      if(!teaches)entries=new Map();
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
    fold.dir=fold.firstElementChild.dir=direction(fold.firstElementChild);
    for(const row of fold.querySelectorAll(':scope > div:not([popover])'))row.dir=direction(row);
    for(const item of fold.querySelectorAll('.source-item'))formatSourceItem(item);
    // In a Hebrew line the exam dates are one English piece: Tested: June 2022 · June 2023.
    for(const item of fold.querySelectorAll('.source-item'))if(/^Tested:/.test(item.textContent.trim())&&item.parentElement.closest('[dir]')?.dir==='rtl'){
      const group=document.createElement('bdi');group.dir='ltr';group.className='source-dates';item.before(group);group.append(item);
      while(group.nextSibling?.nodeType===Node.TEXT_NODE&&/^\s*·\s*$/.test(group.nextSibling.data)&&group.nextSibling.nextSibling?.matches?.('.source-item')&&/^(?:[A-Z][a-z]+ )?\d{4}$/.test(group.nextSibling.nextSibling.textContent.trim()))group.append(group.nextSibling,group.nextSibling.nextSibling);
    }
    // A bracket that fills the line ends it: no dot opens the next one.
    for(const item of fold.querySelectorAll('.source-item:has(> .source-aside:last-child)')){
      const dot=item.nextSibling;
      if(dot?.nodeType===Node.TEXT_NODE&&/^\s*·\s*$/.test(dot.data)&&item.querySelector('.source-aside[dir=rtl]')&&item.dir==='ltr')dot.data=' ';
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
      for(const block of copy.querySelectorAll('p,li,td,th')){
        if(block.querySelector('p,li,td,th')||block.closest('[hidden],.reading-source-former,.chapter-sources'))continue;
        const walker=HazzardChapterContent.proseWalker(block),parts=[];let text='';
        while(walker.nextNode()){
          const n=walker.currentNode;if(n.parentElement.closest('[data-reader-metadata],.inline-cite-group,.reading-source-former,[hidden]')){text+='\u0000';continue;}
          parts.push([n,text.length]);text+=n.data;
        }
        const locate=i=>{const x=parts.findLast(([,start])=>start<=i);return x?[x[0],i-x[1]]:null;};
        for(const hit of [...text.matchAll(/[([]\s*(?:(?:pp?\.|fig(?:ure)?s?\.?|tables?)\s+[\d\s,;–—.-]+)(?:(?:pp?\.|fig(?:ure)?s?\.?|tables?)\s+[\d\s,;–—.-]+)*[)\]]/gi)].reverse()){
          const a=locate(hit.index),b=locate(hit.index+hit[0].length);
          if(!a||!b||a[1]>a[0].length||b[1]>b[0].length)continue;
          const range=document.createRange();range.setStart(...a);range.setEnd(...b);
          if(!HazzardChapterContent.isProseRange(range))continue;
          const cite=document.createElement('span');cite.className='reading-source-former';
          cite.append(range.extractContents());range.insertNode(cite);collectSourceLine(cite,pages);
        }
      }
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
    // The source behind a table's name stands after the table, with its notes.
    for(const cite of copy.querySelectorAll('.reading-table-subject .reading-source-former')){
      const table=cite.closest('.reading-table-frame').querySelector('table'),text=!cite.parentElement.closest('.reading-source-former')&&clean(cite.textContent).replace(/^\(|\)$/g,'');
      if(table&&/^\p{Lu}.*\b(?:19|20)\d\d\b/u.test(text)&&!/^(?:Ham|Hazzard|Harrison)/.test(text))HazzardTables.noteCell(table).append(meta('div','table-source',text));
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
    const citations=new Set(),seen=new Set(),hams={pages:new Map(),locators:new Set(),cited:false};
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
          separateSourceItems(row);
          // Retain each distinct target. A page range is one reference, including the links in its popover.
          for(const item of row.querySelectorAll('.reading-book-pages,.source-item')){
            if(item.parentElement.closest('.reading-book-pages,.source-item')||item.closest('[dir=rtl]')||item.matches('[data-marked],:has([data-marked])'))continue;
            const targets=[item,...item.querySelectorAll('a[href]')].map(a=>a.getAttribute('href')||'');
            const key=JSON.stringify([clean(item.textContent),targets]);
            if(!citations.has(key)){citations.add(key);continue;}
            const divider=[item.nextSibling,item.previousSibling].find(n=>n?.nodeType===3&&/^\s*·\s*$/.test(n.data));
            if(divider){divider.remove();item.remove();}
          }
          final.append(row);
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
  // What a note of the app gives him (Eias, 31.12.2026). One that changes what he learns opens from the word "note" after
  // its sentence, or under its table. A mere misprint stands only in the list at the end of the chapter, and a line on
  // how the page was made is not shown.
  const noteText=note=>clean(note.querySelector('[data-reader-metadata=print-note]')?.textContent||note.textContent).replace(/^\[?(?:sic|Note)\b\]?\s*[-—–:]*\s*/i,'').replace(/\]$/,'');
  function noteKind(text){
    if(/^Notes on this chapter/.test(text))return 'made';
    const words=text.split(/\s+/).length;
    return !text||marked.misprintNote(text)||words<7&&!/\b(?:not|per|gives?|allows|rather|own|cf|says|range)\b/.test(text)?'misprint':'teach';
  }
  function noteWord(){
    const word=meta('button','print-note','note');word.type='button';word._notes=[];
    word.setAttribute('aria-label','Note');word.onclick=()=>HazzardStudyPage.showReadingNote(word,word._notes);
    return word;
  }
  // The words that show, without the app's own and what is folded away. A page is composed before it is shown.
  function shownText(node){
    const walker=document.createTreeWalker(node,NodeFilter.SHOW_TEXT);let text='';
    for(let n;n=walker.nextNode();)if(!n.parentElement.closest('[hidden],[data-reader-metadata],.reading-source-former,.sic-printed-original'))text+=n.data;
    return text.trim();
  }
  function giveNotes(word,notes){
    for(const note of notes){note.hidden=true;note._noteButton=word;if(!word._notes.some(other=>noteText(other)===noteText(note)))word._notes.push(note);}
    return word;
  }
  function frameNotes(frame,notes){
    const footer=HazzardTables.footer(frame);
    giveNotes(footer.querySelector('.print-note')||footer.appendChild(noteWord()),notes);
  }
  // Behind the full stop of the sentence that holds the place, never inside it.
  function sentenceNote(place,note,line=null){
    const block=place.closest('p,li,dd,figcaption,h2,h3,h4,h5,h6,.cell-line,.cell-value,td,th')||place.parentElement;
    const walker=HazzardChapterContent.proseWalker(block),parts=[];let text='',at=null;
    for(let node;node=walker.nextNode();){
      if(at===null&&place.compareDocumentPosition(node)&Node.DOCUMENT_POSITION_FOLLOWING)at=text.length;
      if(node.parentElement.closest('[hidden],[data-reader-metadata],.sic-note,.sic-printed-original,.reading-source-former'))continue;
      parts.push([node,text.length]);text+=node.data;
    }
    at??=text.length;
    const sentence=/[.!?]["”’)\]]*\s*$/.test(text.slice(0,at))?null:HazzardHighlighter.sentences(text).find(s=>s.start<=at&&s.end>at);
    const end=text.slice(0,sentence?.end??at).trimEnd().length,part=parts.findLast(([,start])=>start<end);
    const word=line||giveNotes(noteWord(),[note]);
    if(!part){block.append(word);return;}
    const [node,start]=part;if(end-start<node.length)node.splitText(end-start);
    let edge=node;while(edge.parentNode!==block&&!edge.nextSibling)edge=edge.parentNode;
    let next=edge.nextSibling;while(next&&!next.textContent.trim())next=next.nextSibling;
    if(!line&&next?.matches?.('.print-note')){giveNotes(next,[note]);return;}
    edge.after(word);
  }
  // The words that a correction speaks of: the last part of the sentence before it, its brackets whole.
  function spokenOf(text){
    const sentence=text.trim().split(/(?<=[.!?])\s+/).at(-1)||'';
    let depth=0,from=0;
    for(let i=sentence.length-1;i>=0&&!from;i--){
      const sign=sentence[i];
      if(sign===')'||sign===']')depth++;
      else if(sign==='('||sign==='['){if(depth)depth--;else from=i+1;}
      else if(!depth&&/[,;:]/.test(sign)&&/\s/.test(sentence[i+1]||' '))from=i+1;
    }
    const words=sentence.slice(from).replace(/^[\s•◦▪*]+|\s+$/g,'').replace(/^(?:and|or)\s+/,'').replace(/\s+\//g,'/').split(/\s+/);
    return (words.length>14?'…'+words.slice(-14).join(' '):words.join(' '));
  }
  // A correction inside a table stands at the words it corrects, under their line, and names them: so it is there on the
  // cards, in the grid and in the full screen. A single misprinted word, and how the print looks, are no correction of a fact.
  function cellCorrection(block,note,body){
    // A note under the table quotes the words it corrects: the correction goes to them.
    const foot=block.closest('tfoot'),quoted=foot&&/[“"]([^“”"]+)[”"]\s*$/.exec(textBefore(note))?.[1];
    if(quoted){
      const lines=[...foot.parentElement.querySelectorAll('tbody :is(.cell-line,li,.cell-value)')].filter(line=>!line.querySelector('.cell-line,li')&&clean(shownText(line)).includes(clean(quoted)));
      if(lines.length===1){lines[0].append(correctionLine(quoted,body));note.hidden=true;return true;}
    }
    if(!block.closest('table.visual-grid')||body.split(/\s+/).length<3||/\bprint(?:s|ed)\b/i.test(body)||marked.misprintNote(body))return false;
    sentenceNote(note,note,correctionLine(/^(?:["“]|the book\b)/i.test(body)?'':spokenOf(textBefore(note)),body));note.hidden=true;
    return true;
  }
  function textBefore(note){
    const own=note.closest('p,li,.cell-line,.cell-value,td,th'),range=document.createRange();range.setStart(own,0);range.setEndBefore(note);
    const before=range.cloneContents();
    for(const node of before.querySelectorAll('[hidden],[data-reader-metadata],.sic-note,.reading-source-former'))node.remove();
    for(const br of before.querySelectorAll('br'))br.replaceWith(' ');
    return before.textContent;
  }
  function correctionLine(words,body){
    const line=meta('span','cell-correction'),lead=document.createElement('strong');
    lead.textContent='Correction';line.append(lead,(words?' of “'+words+'”: ':': ')+body+(/[.!?]$/.test(body)?'':'.'));
    return line;
  }
  // A note under a table that names the drug of one row stands in that row (Table 106-6, the dose of the first antibiotic).
  function rowCorrection(frame,note,body){
    const said=' '+doseText(body)+' ',named=[...frame.querySelectorAll('table.visual-grid tbody tr')].filter(row=>{
      const name=doseText(shownText(row.cells[0]));
      return name.length>4&&row.cells[1]&&!row.hasAttribute('data-group-band')&&said.includes(' '+name+' ');
    });
    const value=named.length===1&&[...named[0].cells].slice(1).find(cell=>!cell.hidden&&shownText(cell));
    if(!value)return false;
    (value.querySelector(':scope > .cell-value')||value).append(correctionLine('',body));note.hidden=true;
    return true;
  }
  // "213; see Further Reading" says nothing in a list away from its sentence: the last printed words before the note.
  function printedBefore(note){
    const block=note.closest('p,li,td,th,figcaption,h2,h3,h4,h5,h6');if(!block)return '';
    const range=document.createRange();range.setStart(block,0);range.setEndBefore(note);
    const before=range.cloneContents();
    for(const node of before.querySelectorAll('[hidden],[data-reader-metadata],.sic-note,.reading-source-former'))node.remove();
    for(const line of before.querySelectorAll('br,li,p,div'))line.before(' ');
    const words=clean(before.textContent.replace(/\s*\[sic\b[^\]]*\]/gi,'')).split(' ').slice(-10);
    while(words.length>1&&words.join(' ').length>90)words.shift();
    return words.join(' ');
  }
  function noteAt(note,target,force=false){
    const copy=note.closest('[data-chapter-id]'),text=noteText(note),kind=noteKind(text);
    if(!force&&(note.matches('[data-marked]')||note.querySelector('[data-marked]')))return;
    if(kind!=='teach'){
      note.hidden=true;
      if(kind==='misprint'&&copy)(copy._misprints||=[]).push({note,text,place:printedBefore(note)});
      return;
    }
    if(target!==note&&target?.matches('p,li')&&!clean(HazzardChapterContent.sourceText(target))){
      let previous=target.previousElementSibling;
      while(previous&&(!clean(HazzardChapterContent.sourceText(previous))||previous.matches('[hidden],[data-reader-metadata]')))previous=previous.previousElementSibling;
      if(previous)target=previous;
    }
    if(!target)return;
    const frame=target.closest('.reading-table-frame');
    if(frame){
      // What stands over the picture is not said again behind the word note.
      const bare=words=>words.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,''),over=frame.querySelector(':scope > .figure-correction');
      if(over&&bare(over.textContent).includes(bare(text))){note.hidden=true;return;}
      frameNotes(frame,[note]);return;
    }
    if(target.matches('h2,h3,h4,h5,h6')&&target.nextElementSibling?.matches('p'))target=target.nextElementSibling;
    if(target.matches('ul,ol')){
      target=target.lastElementChild;
      while(target?.lastElementChild?.matches('p,ul,ol')){
        target=target.lastElementChild;
        if(target.matches('ul,ol'))target=target.lastElementChild;
      }
    }
    if(target===note||!target.matches('p,li,dd,h2,h3,h4,h5,h6,.note')){sentenceNote(target,note);return;}
    const word=target.lastElementChild?.matches('.print-note')?target.lastElementChild:target.appendChild(noteWord());
    giveNotes(word,[note]);
  }
  const doseText=txt=>String(txt||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')||'';
  function doseRecord(copy,block,body){
    const records=copy._readingMaterial?.doseNotes?.[copy.dataset.chapterId]||[];
    const text=doseText(body||block.textContent),around=doseText(block.textContent);
    // What another note of the same cell says in its own words is not said of this one.
    const others=[...block.textContent.matchAll(/\[sic\b(?:[^[\]]|\[[^[\]]*\])*\]/gi)].map(([mark])=>marked.noteBody(mark)).filter(other=>body&&other!==body).map(doseText);
    return records.find(record=>record.prefix&&text.includes(record.prefix))||
      records.find(record=>record.prefix&&around.includes(record.prefix)&&!others.some(other=>other.includes(record.prefix)));
  }
  const misread=(printed,shown)=>'Printed “'+printed+'”. Read “'+shown+'”.';
  function applyDoseCorrections(copy){
    const records=copy._readingMaterial?.doseNotes?.[copy.dataset.chapterId]||[];
    copy._doseTargets=new Map();
    for(const record of records)for(const rule of record.corrections){
      const candidates=[...copy.querySelectorAll('p,li,td,th')].filter(el=>
        !el.querySelector('p,li,td,th')&&!el.closest('[hidden],[data-reader-metadata],.note,.sic-note')&&
        (!rule.context||doseText((el.closest('tr')||el).textContent).includes(doseText(rule.context))));
      // The same misprint can stand twice in one row (Hgb in FLIPI and FLIPI2).
      let row;
      for(const block of candidates){
        if(row&&block.closest('tr')!==row)continue;
        const walker=HazzardChapterContent.proseWalker(block),parts=[];let text='';
        while(walker.nextNode()){
          const n=walker.currentNode;if(n.parentElement.closest('[data-reader-metadata],.sic-replacement,[hidden]'))continue;
          parts.push([n,text.length]);text+=n.data;
        }
        const at=text.indexOf(rule.printed);
        if(at<0)continue;
        const point=i=>{const p=parts.findLast(([,offset])=>offset<=i);return p?[p[0],i-p[1]]:null;};
        // The end belongs to the letter before it, not to the next line of the cell.
        const start=point(at),end=point(at+rule.printed.length-1);if(!start||!end)continue;
        end[1]++;
        const range=document.createRange();range.setStart(...start);range.setEnd(...end);
        if(!HazzardChapterContent.isProseRange(range))continue;
        const replacement=document.createElement('span');replacement.className='sic-replacement';
        replacement.dataset.printed=rule.printed;replacement.dataset.shown=rule.shown;replacement.dataset.doseLine=record.line;
        const original=document.createElement('span');original.className='sic-printed-original';original.append(range.extractContents());replacement.append(original);range.insertNode(replacement);
        (copy._misprints||=[]).push({text:misread(rule.printed,rule.shown)});
        if(!copy._doseTargets.has(record.line))copy._doseTargets.set(record.line,block);
        row=block.closest('tr');if(!row)break;
      }
    }
  }
  function revealDoseNote(original){
    original.hidden=false;
    const walker=document.createTreeWalker(original,NodeFilter.SHOW_TEXT),nodes=[];
    while(walker.nextNode())nodes.push(walker.currentNode);
    const text=nodes.map(n=>n.data).join('');
    const prefix=text.match(/^\s*\[sic(?:\s*[-–—:;]\s*)?/i)?.[0].length||0;
    const tail=text.match(/\]\s*$/)?.[0].length||0;
    const edges=[[0,prefix],[text.length-tail,text.length]].filter(([a,b])=>b>a);
    for(const [a,b] of edges.reverse()){
      let offset=0;const cuts=[];
      for(const n of nodes){
        const from=Math.max(0,a-offset),to=Math.min(n.length,b-offset);
        if(to>from)cuts.push([n,from,to]);offset+=n.length;
      }
      for(const [node,from,to] of cuts.reverse()){
        if(to<node.length)node.splitText(to);
        const piece=from?node.splitText(from):node,hidden=document.createElement('span');hidden.hidden=true;
        piece.before(hidden);hidden.append(piece);
      }
    }
    if(!/[.!?]\s*\]$/.test(text)&&!/^[\s]*\[sic\]$/i.test(text)){
      const stop=meta('span','dose-stop','.');original.append(stop);
    }
  }
  function replacePrintWord(block,printed,shown){
    const walker=HazzardChapterContent.proseWalker(block),parts=[];let text='';
    for(let node;node=walker.nextNode();){
      if(node.parentElement.closest('[hidden],[data-reader-metadata],.sic-replacement'))continue;
      parts.push([node,text.length]);text+=node.data;
    }
    const at=text.indexOf(printed);if(at<0)return null;
    const point=i=>{const p=parts.findLast(([,offset])=>offset<=i);return p?[p[0],i-p[1]]:null;};
    const start=point(at),end=point(at+printed.length-1);if(!start||!end)return null;
    end[1]++;
    const range=document.createRange();range.setStart(...start);range.setEnd(...end);
    if(!HazzardChapterContent.isProseRange(range))return null;
    const replacement=document.createElement('span');replacement.className='sic-replacement';
    replacement.dataset.printed=printed;replacement.dataset.shown=shown;
    const original=document.createElement('span');original.className='sic-printed-original';original.append(range.extractContents());replacement.append(original);range.insertNode(replacement);
    return replacement;
  }
  function sicNotes(copy){
    for(const old of copy.querySelectorAll('.book-sic:not(.sic-note)'))old.classList.remove('book-sic');
    const generatedFigure=el=>el.matches('.reading-table-subject,figcaption[data-reader-metadata="legend"]')&&!!el.closest('figure.reading-table-frame');
    const blocks=[...copy.querySelectorAll('p,li,td,th,figcaption,h2,h3,h4,h5,h6,.reading-table-subject')].filter(el=>
      !el.querySelector('p,li,td,th,figcaption')&&!el.closest('[hidden],.read-inline-question')&&
      (!el.closest('[data-reader-metadata]')||generatedFigure(el)));
    for(const block of blocks){
      const walker=HazzardChapterContent.proseWalker(block),parts=[];let text='';
      while(walker.nextNode()){
        const node=walker.currentNode;if(node.parentElement.closest('.sic-note,[hidden]')||!generatedFigure(block)&&node.parentElement.closest('[data-reader-metadata]'))continue;
        parts.push([node,text.length]);text+=node.data;
      }
      const at=pos=>{const part=parts.findLast(([,start])=>start<=pos);return part?[part[0],pos-part[1]]:null;};
      const rangeFor=(start,end)=>{
        // The end belongs to the letter before it: a range must not reach into the next line of a cell.
        const a=at(start),b=at(end-1);if(b)b[1]++;
        if(!a||!b||a[1]>a[0].length||b[1]>b[0].length)return null;
        const range=document.createRange();range.setStart(...a);range.setEnd(...b);return range;
      };
      for(const hit of [...text.matchAll(/\[sic(?:\s*[-–—:;]\s*((?:[^[\]]|\[[^[\]]*\])*))?\]/giu)].reverse()){
        // The space before a note that is taken out goes with it where a sign follows: "(left )".
        const gap=/^[),.;:!?]/.test(text.slice(hit.index+hit[0].length))?/\s*$/.exec(text.slice(0,hit.index))[0].length:0;
        const noteRange=rangeFor(hit.index-gap,hit.index+hit[0].length);
        if(!noteRange)continue;
        const body=marked.noteBody(hit[0]),note=document.createElement('span');note.className='sic-note book-sic';
        const dose=doseRecord(copy,block,body),corrected=dose&&copy._doseTargets.has(dose.line);
        const clinicalNote=!dose&&marked.clinicalNote(body);
        const explanation=document.createElement('span');explanation.dataset.readerMetadata='print-note';
        const fix=dose?null:marked.printedWord(text,hit.index,hit[0],body,copy.dataset.chapterId?.replace(/s$/,''),{clinicalNote,
          noteContext:!!block.closest('.note,.reader-guidance,.edition-note,.read-editorial-notes')});
        const wordRange=fix&&rangeFor(fix.start,fix.end);
        let {printed='',shown=''}=fix||{};
        const original=document.createElement('span');original.hidden=true;original.append(noteRange.extractContents());note.append(original,explanation);
        noteRange.insertNode(note);
        if(wordRange&&HazzardChapterContent.isProseRange(wordRange)){
          if(block.matches('h2,h3,h4,h5,h6')&&/^[A-Z-]+$/.test(shown)){
            const chapter=copy.dataset.chapterId.replace(/s$/,'');
            shown=HazzardChapterContent.headingLabel('X '+shown,chapter).slice(2);
          }
          const replacement=document.createElement('span');replacement.className='sic-replacement';
          replacement.dataset.printed=printed;replacement.dataset.shown=shown;
          const content=document.createElement('span');content.className='sic-printed-original';
          content.append(wordRange.extractContents());replacement.append(content);wordRange.insertNode(replacement);
          explanation.textContent=misread(printed,shown);
        }else explanation.textContent=body||'Wording as printed.';
        if(!dose&&!explanation.textContent.startsWith('Printed “')&&body&&cellCorrection(block,note,body))continue;
        if(dose||clinicalNote){
          if(dose)note.dataset.doseLine=dose.line;
          const detailed=clinicalNote||!corrected||dose.corrections.length>1||/\b(?:also|whereas|contraindicat|rather than|and the)\b/i.test(body);
          if(detailed){
            const panel=block.closest('.note')||block;
            if(!body){
              explanation.textContent='';
              panel.classList.add('dose-note-open');if(dose)panel.dataset.doseLine=dose.line;
            }else{
              note.classList.add('dose-note-open');note.classList.remove('book-sic');
              revealDoseNote(original);explanation.remove();HazzardChapterContent.capitalizeBoxStart(note);
              const named=body.match(/\bTable\s+(\d+[-–.]\d+[a-z]?)/i)?.[1]?.replace(/[–.]/g,'-');
              const frame=block.closest('.reading-table-frame')||(named&&copy.querySelector('[data-printed-object="table '+CSS.escape(named)+'"]'));
              const owner=dose&&copy._doseTargets?.get(dose.line);
              if(named&&frame&&!frame.hidden&&!block.closest('table')&&!text.slice(0,hit.index).trim()&&rowCorrection(frame,note,body)){
                note.classList.remove('dose-note-open');
                if(panel!==frame&&!panel.contains(frame)&&!panel.textContent.replace(hit[0],'').trim())panel.hidden=true;
                continue;
              }
              const target=frame?frame.hidden?frame._pairedControl?.closest('.reading-table-frame')||panel:frame:owner?.closest('.reading-table-frame')||owner||panel;
              for(const key of ['readingFullOnly','readingQuickOnly']){
                const owner=target.closest('[data-'+key.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())+']')||panel.closest('[data-'+key.replace(/[A-Z]/g,m=>'-'+m.toLowerCase())+']');
                if(owner)note.dataset[key]='';
              }
              note._readingNoteOwner=target;target.after(note);
              if(panel!==target&&!panel.textContent.replace(hit[0],'').trim())panel.hidden=true;
            }
            continue;
          }
          note.hidden=true;continue;
        }
        if(!body&&!text.slice(0,hit.index).trim()&&block.closest('.note')){
          const box=block.closest('.note');explanation.textContent='';note.hidden=true;
          let prev=box.previousElementSibling;
          while(prev?.matches('[hidden],[data-reader-metadata],.reading-section-footer'))prev=prev.previousElementSibling;
          noteAt(box,prev||box,true);continue;
        }
        if(!body&&copy.dataset.chapterId==='6'&&/strong conceptual\s*$/i.test(text.slice(0,hit.index))){
          const supplied=meta('span','sic-insertion','framework');note.before(supplied);
          explanation.textContent='A word is missing in print. Editorial completion: framework.';
        }
        const standalone=!text.slice(0,hit.index).trim()&&!text.slice(hit.index+hit[0].length).trim();
        const container=block.closest('.note')||block;
        let target=container.previousElementSibling;
        while(target?.matches('[hidden],[data-reader-metadata],.reading-section-footer'))target=target.previousElementSibling;
        if((standalone||!text.slice(0,hit.index).trim()&&block.closest('.note'))&&target){
          const correction=copy.dataset.chapterId==='54'&&/calendar decade/i.test(body)?['1970s','70s']:
            copy.dataset.chapterId==='34'&&/National Institute on Deafness/i.test(body)?['Deadness','Deafness']:null;
          const replacement=correction&&replacePrintWord(target,...correction);
          if(replacement){
            noteAt(note,replacement,true);
            if(!container.querySelector('[data-marked]'))container.hidden=true;
            continue;
          }
        }
        // "under Slowness ...": the note under a table speaks of that row.
        if(standalone&&/^under \p{Lu}/u.test(body)){
          let near=container.previousElementSibling;
          for(let i=0;i<4&&near&&!near.matches('.reading-table-frame');i++)near=near.previousElementSibling;
          if(near?.matches('.reading-table-frame')&&rowCorrection(near,note,body)){if(!container.querySelector('[data-marked]'))container.hidden=true;continue;}
        }
        noteAt(note,standalone?(target||note):note,true);
        if(standalone&&target&&!container.querySelector('button,[data-marked]'))container.hidden=true;
      }
    }
  }
  // A printed table drawn away from its Book page (in Summary and Revision, or opened by its name from another chapter)
  // carries the same corrections. They are made in a page of its own, and the table goes back to its place with its notes.
  function correctTable(frame,chapter,material,number){
    const page=document.createElement('article'),place=document.createComment(''),{hidden,parentNode}=frame;
    page.dataset.chapterId=chapter;page._readingMaterial=material;
    if(parentNode)frame.replaceWith(place);
    page.append(frame);frame.hidden=false;
    const entry=material?.tables?.[number];
    if(number)frame.dataset.printedObject='table '+number;
    applyDoseCorrections(page);sicNotes(page);smallPrint(page);
    // Off the Book page there is no next paragraph to hold a loose correction.
    // Keep each bracketed note together, including two printed on the same line.
    for(const line of entry?.remarks||[]){
      const text=line.replace(/\*+\[sic\]\*+\s*/gi,'').replace(/\*+\[sic\s*[-—–:]\s*(.*?)\]\*+/gi,'$1');
      const box=document.createElement('div');box.className='note';box.innerHTML=marked.parse(text);
      if(/^\*\[sic\b/.test(line)&&!line.includes(']* *[')&&rowCorrection(frame,box,clean(box.textContent)))continue;
      frameNotes(frame,[box]);
    }
    if(entry?.practice){
      const box=document.createElement('div');box.className='study-current-practice';
      box.innerHTML=marked.parse(entry.practice.replace(/^Current practice \(not the book\): /,''));
      box.prepend(meta('strong','hook-heading','Current practice'));box._readingNoteOwner=frame;page.append(box);
    }
    if(hidden)for(const part of page.children)part.hidden=true;
    if(parentNode)place.replaceWith(...page.childNodes);
  }
  function editorialNotes(copy,book){
    for(const old of copy.querySelectorAll('.book-sic:not(.sic-note):has(.sic-note)'))old.classList.remove('book-sic');
    if(!book)return;
    for(const line of copy.querySelectorAll('p,.note')){
      if(!/^Route correction\b/i.test(clean(line.textContent))||line.closest('.study-current-practice'))continue;
      const box=line.closest('.note')||line;box.classList.add('study-current-practice');
      box.prepend(meta('strong','hook-heading','Correction'));
      // In the Book the printed page's own line takes the place of the copy that stands over the picture.
      const figure=/\bFigure (\d+-\d+[a-z]?)/i.exec(line.textContent)?.[1],copyOfIt=figure&&copy.querySelector('[data-printed-object="figure '+figure.toLowerCase()+'"] > .figure-correction');
      if(copyOfIt){box.classList.add('figure-correction');copyOfIt.replaceWith(box);}
    }
    for(const box of copy.querySelectorAll('.note:not([hidden],.reader-guidance,.study-current-practice,.mistake-trap)')){
      if(box.closest('table,figure,.read-editorial-notes,.edition-note,.book-section-notes,[data-reader-metadata]')||box.matches('.dose-note-open,:has(.dose-note-open)'))continue;
      const text=clean(box.textContent);
      if(/^Route correction\b/i.test(text)){
        box.classList.add('study-current-practice');box.prepend(meta('strong','hook-heading','Correction'));continue;
      }
      if(!/^(?:US drug information|Evidence at publication|Table and text|Guideline date|Note(?:\b| \()|Printed wording|As printed|Book misprint|Which .+ regimen fits\?|PD psychosis treatment|\[Note\b|\[Book misprint\b)/i.test(text))continue;
      let target=box.previousElementSibling;
      while(target?.matches('[hidden],[data-reader-metadata],.reading-section-footer,.note'))target=target.previousElementSibling;
      noteAt(box,target||box);
    }
  }
  // A paragraph cut by a printed page is joined after the notes have found their place: the word goes on to the end of its sentence.
  function settleNotes(copy){
    // A box or a note on a paragraph stands under that paragraph, before the tables that were placed between them.
    for(const box of copy.querySelectorAll(':scope > :is(.study-current-practice,.note,.dose-note-open):not([hidden])')){
      const owner=box._readingNoteOwner,subject=box._subject||owner;
      if(!subject||subject.matches('.reading-table-frame')||owner?.matches('.reading-table-frame'))continue;
      // A table that the print sets as a list has its frame only now.
      const [number]=Object.entries(copy._readingMaterial?.parallelTables||{}).find(([,{practice}])=>practice&&box.textContent.includes(practice))||[],table=number&&copy.querySelector('[data-printed-object="table '+number+'"]');
      if(table){box._subject=box._readingNoteOwner=table;continue;}
      let before=box,last=null;
      do{before=before.previousElementSibling;if(before?.matches('.reading-table-frame:not([hidden])'))last=before;}
      while(before&&(before===last||before.matches('[hidden],[data-reader-metadata],.reading-source-former,.study-current-practice,.note,.dose-note-open,.reading-guide,.reading-guidance-link,.book-table-footnote,.book-media-caption')));
      if(last)last.before(box);
    }
    for(const word of copy.querySelectorAll('p > .print-note,li > .print-note,p :not(p,li) > .print-note')){
      const block=word.closest('p,li'),range=document.createRange();range.selectNodeContents(block);range.setEndBefore(word);
      const before=range.cloneContents();for(const node of before.querySelectorAll('[hidden],[data-reader-metadata],.reading-source-former'))node.remove();
      if(/[.!?:;]["”’)\]]*\s*$/.test(before.textContent))continue;
      const [first,...others]=word._notes,place=document.createElement('span');word.replaceWith(place);
      sentenceNote(place,first);place.remove();if(others.length)giveNotes(first._noteButton,others);
    }
    // Two words side by side are nearer than a finger: one word opens both notes.
    const words=[...copy.querySelectorAll('.print-note')];
    for(let i=words.length-1;i>0;i--){
      const word=words[i],before=words[i-1],part=node=>{while(node.parentElement!==copy)node=node.parentElement;return node;};
      if(part(word)!==part(before))continue;
      const range=document.createRange();range.setStartAfter(before);range.setEndBefore(word);
      const between=range.cloneContents();for(const node of between.querySelectorAll('[hidden],[data-reader-metadata],.reading-source-former'))node.remove();
      if(between.textContent.trim())continue;
      giveNotes(before,word._notes);word.remove();
    }
  }
  function moveNote(word,target){
    const notes=word._notes;word.remove();
    const frame=target.closest('.reading-table-frame');
    if(frame)frameNotes(frame,notes);else giveNotes([...target.children].findLast(node=>node.matches('.print-note'))||target.appendChild(noteWord()),notes);
  }
  function bookNotes(copy){
    const intro=copy.querySelector('.read-editorial-notes');
    if(intro)noteAt(intro,copy.querySelector(':scope > p:not(.eyebrow,.read-opening-page-source,[hidden])')||intro);
    for(const note of copy.querySelectorAll('.book-sic:not(.sic-note)')){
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
    const text=copy._readingMaterial?.quirks,bare=words=>words.toLowerCase().replace(/[^\p{L}\p{N}%<>≥≤]+/gu,' ').trim();
    const body=document.createElement('div');if(text)body.innerHTML=marked.parse(text);
    const listed=bare(body.textContent),more=new Set((copy._misprints||[]).filter(({text:line})=>{
      const words=[...line.matchAll(/“([^”]+)”|"([^"]+)"/g)].map(m=>bare(m[1]||m[2])).filter(Boolean);
      return line&&!/^Wording as printed/.test(line)&&!(words.length?words:[bare(line)]).some(word=>listed.includes(word));
    }).map(({text,place})=>place&&!/[“"]/.test(text)?'“…'+place+'”: '+text:text));
    if(text||more.size){
      const fold=disclosure('Misprints in this chapter','chapter-misprints');
      if(more.size){
        const list=body.lastElementChild?.matches('ul')?body.lastElementChild:body.appendChild(document.createElement('ul'));
        for(const wording of more){const li=document.createElement('li');li.textContent=wording;list.append(li);}
      }
      fold.append(body);copy.append(fold);
      for(const {note} of copy._misprints||[])if(note)note._pairedControl=fold;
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
    for(const p of copy.querySelectorAll('p')){
      if(!/^\s*\(Continued\)\s*$/i.test(clean(HazzardChapterContent.sourceText(p)))||p.querySelector('[data-marked]'))continue;
      const previous=p.previousElementSibling;
      if(previous)for(const word of p.querySelectorAll('.print-note'))moveNote(word,previous);
      p.hidden=true;
    }
    // The word never stands alone on a line of its own.
    for(const word of copy.querySelectorAll('.print-note')){
      const parent=word.closest('p,li');
      if(!parent||shownText(parent)||parent.querySelector('.sic-replacement'))continue;
      let previous=parent.previousElementSibling;
      while(previous&&(!shownText(previous)||previous.matches('[hidden]')))previous=previous.previousElementSibling;
      if(previous){moveNote(word,previous);if(!parent.querySelector('[data-marked]'))parent.hidden=true;}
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
  // An Exam paragraph with the Now paragraph behind it stands in the yellow box, like the pairs that a page writes in one
  // note. A line that ends with a colon takes the list it opens into its box. The nodes move whole, with their marks.
  function examBoxes(copy){
    const text=node=>clean(HazzardChapterContent.sourceText(node));
    const beyond=node=>{do node=node.nextElementSibling;while(node?.matches('[hidden],.reading-source-former,.reading-tested-former,[data-reader-metadata]'));return node;};
    const listOf=node=>{const list=/:$/.test(text(node))&&beyond(node);return list&&list.matches('ul,ol')?[list]:[];};
    for(const exam of copy.querySelectorAll('p')){
      if(!exam.isConnected&&!copy.contains(exam)||!/^(?:Exam|בבחינה):/.test(text(exam))||
        exam.closest('li,table,details:not(.study-current-practice),.note,.study-current-practice,.mistake-trap,.memory-hook,[hidden],[data-reader-metadata]'))continue;
      const parts=[exam,...listOf(exam)],now=beyond(parts.at(-1)),pair=now?.matches('p')&&/^(?:Now(?:, in Israel)?|היום|כיום):/.test(text(now));
      if(pair)parts.push(now,...listOf(now));
      if(parts.length<2)continue;
      const box=document.createElement('div'),he=rtl(exam);
      box.className=pair?'study-current-practice':'exam-line';box.dir=he?'rtl':'ltr';
      for(const key of ['readingFullOnly','readingQuickOnly'])if(exam.dataset[key]!==undefined)box.dataset[key]=exam.dataset[key];
      exam.classList.remove('exam-line');exam.before(box);
      if(pair){
        const head=meta('div','hook-heading',he?'נוהג עדכני':'Current practice');head.dir=box.dir;
        head.insertAdjacentHTML('afterbegin',HazzardIcon('warning'));box.append(head);
      }else exam.querySelector('strong,b')?.classList.add('exam-word');
      box.append(...parts);
    }
  }
  // "Asked in 2024. Again in 2026." at the end of a hook's line is its year mark. The words stay in the text for saved marks.
  function hookYears(root){
    for(const line of root.querySelectorAll('li,.memory-aid-note,.memory-hook > summary strong')){
      if(line.querySelector('li,.reading-row-year'))continue;
      const hit=/(?:\s*(?:(?:Asked|Again) in \d{4}|נשאל בשנת \d{4})\.)+\s*$/u.exec(line.textContent);
      if(!hit)continue;
      const range=sliceContents(line,hit.index,hit.index+hit[0].length);
      if(!range||!HazzardChapterContent.isProseRange(range))continue;
      const words=document.createElement('span');words.hidden=true;words.append(range.extractContents());range.insertNode(words);
      line.append(yearMark(hit[0].match(/\d{4}/g),/נשאל/u.test(hit[0])));
    }
  }
  function yearMark(years,he){
    const mark=meta('small','reading-row-year',he?'נשאל: ':'Asked in ');mark.dir=he?'rtl':'ltr';mark.lang=he?'he':'en';
    const digits=meta('bdi','',yearLabel([...years]));digits.dir='ltr';mark.append(digits);return mark;
  }
  function readingBoxes(root){
    for(const fold of root.querySelectorAll('details.study-current-practice')){
      const block=openBlock(fold,'div');block._subject=fold._subject;
      block.classList.remove('book-note-entry');
      block.querySelector('.hook-heading')?.insertAdjacentHTML('afterbegin',HazzardIcon('warning'));
      for(const el of block.querySelectorAll('[data-practice-prefix]'))el.hidden=true;
      const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT),nodes=[];
      while(walker.nextNode())if(!walker.currentNode.parentElement.closest('[hidden],summary,.hook-heading,[data-reader-metadata]'))nodes.push(walker.currentNode);
      // A registered unit may split even the first word of the practice label.
      const text=nodes.map(n=>n.data).join('');
      for(const match of [...text.matchAll(/(?:[Ee]xam(?: and now)?|\b[Nn]ow):/g)].reverse()){
        let at=match.index,remaining=match[0].length;
        for(const node of nodes){
          if(at>=node.length){at-=node.length;continue;}
          const part=at?node.splitText(at):node;
          if(remaining<part.length)part.splitText(remaining);
          const bold=document.createElement('strong');bold.className='practice-inline-label'+(/ and now/i.test(match[0])?' practice-both':'');
          if(remaining===match[0].length&&/^now:/i.test(match[0])){
            const stop=nodes.slice(0,nodes.indexOf(node)+(at?1:0)).findLast(n=>n.data.trim()),end=stop?.data.match(/[;,](?=\s*$)/);
            if(end){
              const sign=end.index?stop.splitText(end.index):stop;if(sign.length>1)sign.splitText(1);
              const shown=document.createElement('span'),printed=document.createElement('span');
              shown.className='reader-symbol';shown.dataset.shown='.';printed.className='reader-symbol-original';
              sign.before(shown);printed.append(sign);shown.append(printed);
            }
            part.before(document.createElement('br'));
          }
          part.before(bold);bold.append(part);remaining-=part.length;
          if(!remaining)break;
          at=0;
        }
      }
    }
    for(const p of root.querySelectorAll('p,li')){
      if(p.closest('.mistake-trap,[hidden],[data-reader-metadata]')||p.querySelector('p,li'))continue;
      const text=p.textContent,match=/[.!?]\s+(?=(?:exam )?traps?\s*:)/i.exec(text);
      if(!match)continue;
      const cut=match.index+match[0].length,walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
      let node,offset=cut;
      while((node=walker.nextNode())&&offset>=node.length)offset-=node.length;
      if(!node)continue;
      const range=document.createRange();range.setStart(node,offset);range.setEnd(p,p.childNodes.length);
      if(!HazzardChapterContent.isProseRange(range))continue;
      const note=document.createElement('p');note.className='mistake-trap';note.append(range.extractContents());p.after(note);
      if(p.dataset.readingFullOnly)note.dataset.readingFullOnly='1';
    }
    for(const el of root.querySelectorAll('.mistake-trap,.memory-hook li,p,li')){
      if(el.closest('.reading-guide,[hidden]')||el.querySelector('.trap-label,.hook-heading,p,li'))continue;
      const prefix=/^\s*((?:exam )?traps?(?:\s*\([^)]*\))?|memory hook)\s*:\s*/i.exec(el.textContent);
      if(!prefix)continue;
      const trap=!/^memory hook/i.test(prefix[1]);
      const walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT),pieces=[];
      let remaining=prefix[0].length;
      while(remaining&&walker.nextNode()){
        const node=walker.currentNode,length=Math.min(remaining,node.length);
        pieces.push([node,length]);remaining-=length;
      }
      for(const [node,length] of pieces){
        if(length<node.length)node.splitText(length);
        const hidden=document.createElement('span');hidden.hidden=true;node.before(hidden);hidden.append(node);
      }
      el.classList.add(trap?'mistake-trap':'memory-hook');
      el.prepend(meta('strong',trap?'trap-label':'hook-heading',trap?'Exam trap':'Memory hook'));
      HazzardChapterContent.capitalizeBoxStart(el);
      if(trap&&/:\s*$/.test(el.textContent)&&el.nextElementSibling?.matches('ul,ol')){
        const list=el.nextElementSibling,box=document.createElement('div');
        box.className='mistake-trap';el.before(box);el.classList.remove('mistake-trap');box.append(el,list);
        if(el.dataset.readingFullOnly)box.dataset.readingFullOnly='1';
      }
    }
    for(const box of root.querySelectorAll('.mistake-trap'))HazzardChapterContent.capitalizeBoxStart(box);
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
      const label=clean(fold.querySelector('summary')?.textContent)||'How to read';
      let preceding=fold.previousElementSibling;
      let frame=null,reference=null;
      for(let i=0;preceding&&i<5&&!preceding.matches('h2,h3,h4');i++,preceding=preceding.previousElementSibling){
        if(preceding.matches('.reading-table-frame')){frame=preceding;break;}
        if(!reference&&preceding.matches('p')&&preceding.querySelector('a[href*="#book-figure-"]'))reference=preceding;
      }
      if(frame&&!reference&&window.HazzardTables?.attachGuide){window.HazzardTables.attachGuide(frame,[fold]);continue;}
      const trigger=meta('button','reading-guidance-link',label);
      trigger.type='button';
      trigger.onclick=()=>HazzardStudyPage.showReadingNote(trigger,[fold]);
      for(const key of ['readingFullOnly','readingQuickOnly'])if(fold.dataset[key]!==undefined)trigger.dataset[key]=fold.dataset[key];
      if(reference)reference.after(trigger);else fold.before(trigger);fold.hidden=true;fold._noteButton=trigger;
    }
    for(const button of copy.querySelectorAll('button.reading-guidance-link')){
      if(!/\bTable\s+\d+[-–.]\d+/i.test(button.textContent))continue;
      const fold=button.nextElementSibling;
      if(!fold?.matches('details.reading-guide'))continue;
      let previous=button.previousElementSibling;
      while(previous&&!previous.matches('h2,h3,h4,.reading-table-frame'))previous=previous.previousElementSibling;
      if(previous?.matches('.reading-table-frame')&&window.HazzardTables?.attachGuide){
        window.HazzardTables.attachGuide(previous,[fold]);button.remove();
      }
    }
  }
  // What goes with a table or figure when it moves: its notes, caption and guide right behind it.
  function mediaCompany(frame,label){
    const company=[],passed=[];
    for(let node=frame.nextElementSibling;node;node=node.nextElementSibling){
      // An empty line or a hidden one between a table and its box parts nothing.
      if(node.matches('[hidden],.book-section-notes,[data-reader-metadata],[data-table-heading-copy],.reading-source-former,.reading-tested-former')&&!node._noteButton||node.matches('p')&&!shownText(node)&&!node.querySelector('img,svg,button')){passed.push(node);continue;}
      const accessory=node.matches('.book-table-footnote,.book-media-caption,.reading-guidance-link,details.content-note.reading-guide,.study-current-practice')||
        node._readingNoteOwner===frame||node._noteButton&&frame.contains(node._noteButton);
      const named=node.matches('.note,.reader-guidance,details.content-note')&&node.textContent.toLowerCase().includes(label);
      if(!accessory&&!named)break;
      company.push(...passed.splice(0),node);
    }
    return company;
  }
  // He looks for Figure 1 first: a neighbour with a smaller number stands before the larger one, as in the print.
  function orderMedia(copy){
    for(const kind of ['table','figure'])for(let moved=0;moved<12;moved++){
      const frames=[...copy.querySelectorAll('.reading-table-frame:not([hidden])[data-printed-object^="'+kind+'"]')]
        .map(frame=>[frame,Number(/-(\d+)/.exec(frame.dataset.printedObject)?.[1])]).filter(([frame,n])=>n&&frame.parentElement===copy);
      const at=frames.findIndex(([,n],i)=>i&&frames[i-1][1]>n&&frames[i-1][1]-n<=2);
      if(at<0)break;
      const [frame,n]=frames[at];let first=at-1;while(first>0&&frames[first-1][1]>n&&frames[first-1][1]-n<=2)first--;
      const company=mediaCompany(frame,frame.dataset.printedObject);
      frames[first][0].before(frame,...company);
    }
  }
  function placeBookMedia(copy,ch){
    if(!/^\d+$/.test(ch))return;
    for(const note of copy.querySelectorAll('.note.reader-guidance,.book-table-footnote,.book-media-caption')){
      const text=clean(note.textContent);
      const named=text.match(/^(?:\[sic\]\s*|\[sic\s*[-–—:]\s*|Note:\s*)?(Table|Figure)\s+(\d+[-–.]\d+[a-z]?)/i);
      if(!named)continue;
      const label=named[1].toLowerCase()+' '+named[2].replace(/[–.]/g,'-').toLowerCase();
      const frame=copy.querySelector('[data-printed-object="'+CSS.escape(label)+'"]');
      if(!frame||frame.contains(note))continue;
      frame.after(note);note._readingNoteOwner=frame;
      if(note._noteButton&&!frame.contains(note._noteButton))moveNote(note._noteButton,frame);
    }
    const placements=copy._readingMaterial?.placements||{};
    const normalize=text=>String(text||'').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu)?.join(' ')||'';
    // "Tables 95-1 and 95-2" names both, and "Table 95-10" is not 95-1.
    const mentions=(text,label)=>{const [,kind,number]=/^(table|figure) (.+)$/.exec(normalize(label))||[];
      return !!kind&&new RegExp('\\b'+kind+'s?(?: \\d+ \\d+[a-z]?(?: and| or| to| through)?)* '+number+'(?![\\da-z])').test(normalize(text));};
    // The caption that the source repeats behind the notes of its table says nothing new.
    const caption=text=>normalize(text).replace(/ p \d+$/,'');
    for(const line of copy.querySelectorAll(':scope > :is(.note,p)')){
      const number=/^Table (\d+-\d+[a-z]?) [—–-] /.exec(shownText(line))?.[1],frame=number&&copy.querySelector('[data-printed-object="table '+number+'"]');
      if(frame&&!line.querySelector('[data-marked],button')&&caption(shownText(line))===caption(frame.getAttribute('aria-label')))line.dataset.tableHeadingCopy='';
    }
    // Whose words a Current practice box speaks of: the table or the paragraph it stands under in the source.
    for(const box of copy.querySelectorAll(':scope > :is(.study-current-practice,.note)')){
      let subject=box.previousElementSibling;
      while(subject?.matches('[hidden],[data-reader-metadata],.study-current-practice,.note,.sic-note,.reading-source-former'))subject=subject.previousElementSibling;
      box._subject=subject;
    }
    // "Note: This table shows ..." names no table: it is the one it stands under in the source.
    // So do its levels, a name and a limit on each line (Frailty: 3 or more of the five, Table 8-5).
    const levels=line=>line.firstElementChild?.matches('em')&&/:$/.test(shownText(line.firstElementChild))&&line.querySelectorAll('em').length>1&&shownText(line).split('\n').every(part=>/^\s*\p{Lu}[^:]{2,40}:/u.test(part));
    for(const line of copy.querySelectorAll(':scope > p')){
      if(!/^Note: This table\b/.test(shownText(line))&&!levels(line))continue;
      let above=line.previousElementSibling;
      while(above&&!above.matches('.reading-table-frame')&&(above.matches('[hidden],[data-reader-metadata],.reading-source-former,.reading-guide')||noteKeys(above)||/^[A-Z][\w/]*, [a-z]/.test(shownText(above))))above=above.previousElementSibling;
      if(above?.matches('.reading-table-frame'))line._noteOf=above.querySelector('table.visual-grid');
    }
    const blocks=[...copy.querySelectorAll('p,li')].filter(node=>!node.closest('.reading-table-frame,table,figure,.note,details,.chapter-misprints,.reading-guide,[hidden],[data-reader-metadata]')&&!node.querySelector('p,li'));
    const indexed=blocks.map(node=>({node,text:normalize(HazzardChapterContent.sourceText(node))}));
    function firstMention(label){
      return indexed.find(x=>mentions(x.node.textContent,label))?.node;
    }
    const groups=new Map();
    for(const frame of copy.querySelectorAll('.reading-table-frame:not([hidden])')){
      const title=frame.querySelector(':scope > .reading-table-title .reading-table-subject');
      const label=frame.dataset.printedObject||title?.textContent.match(/^(Table|Figure)\s+\d+[-–.]\d+[a-z]?/i)?.[0].toLowerCase().replace(/[–.]/g,'-');
      if(!label)continue;
      const parent=label.replace(/([\d])([a-z])$/,'$1');
      const placementKey=placements[label]?label:placements[parent]?parent:label;
      frame.dataset.placementKey=placementKey;
      const tail=placements[placementKey];
      const fallbackChapter=['2','3','4','5','6','34','62'].includes(ch);
      if(!tail&&!fallbackChapter)continue;
      let target;
      if(tail){
        const words=normalize(tail).split(' ');
        for(let n=Math.min(words.length,12);n>=4&&!target;n--){
          const suffix=words.slice(-n).join(' '),matches=indexed.filter(x=>x.text.includes(suffix));
          if(matches.length===1)target=matches[0].node;
          else if(matches.length>1){const named=matches.find(x=>mentions(x.node.textContent,label));if(named)target=named.node;}
        }
      }
      if(!target&&tail){
        const wanted=normalize(tail);
        const head=[...copy.querySelectorAll('h2,h3,h4')].find(h=>normalize(h.textContent)===wanted);
        if(head){
          target=indexed.find(x=>head.compareDocumentPosition(x.node)&Node.DOCUMENT_POSITION_FOLLOWING&&mentions(x.node.textContent,label))?.node;
          if(!target)target=indexed.find(x=>head.compareDocumentPosition(x.node)&Node.DOCUMENT_POSITION_FOLLOWING)?.node;
        }
      }
      frame.dataset.mediaPlacement=target?'matched':'fallback';
      const first=firstMention(label);
      target||=first;
      if(first&&target!==first&&(target.compareDocumentPosition(first)&Node.DOCUMENT_POSITION_FOLLOWING)&&
         !mentions(target.textContent,label))target=first;
      if(!target){frame.dataset.mediaPlacement='unresolved';continue;}
      if(target.nextElementSibling?.matches('ul,ol')&&/[:;]\s*$/.test(clean(target.textContent)))target=target.nextElementSibling;
      const list=target.closest('ul,ol');if(list){target=list;while(target.parentElement.closest('ul,ol'))target=target.parentElement.closest('ul,ol');}
      const group=groups.get(target)||[];
      group.push({frame,label});groups.set(target,group);
    }
    for(const [target,group] of groups){
      group.sort((a,b)=>a.label.replace(/^(?:table|figure)\s+/,'').localeCompare(b.label.replace(/^(?:table|figure)\s+/,''),'en',{numeric:true}));
      let after=target;
      for(const {frame,label} of group){
        if(frame===after||frame.contains(after))continue;
        const previous=frame.previousElementSibling,siblings=mediaCompany(frame,label);
        const next=(siblings.at(-1)||frame).nextElementSibling;
        if(previous?.matches('p')&&next?.matches('p'))previous._mediaContinuation=next;
        after.after(frame,...siblings);after=siblings.at(-1)||frame;
      }
    }
    // A Current practice box that the source sets before its table, or behind other rows than the one it changes.
    for(const [number,{practice,row}] of Object.entries(copy._readingMaterial?.parallelTables||{})){
      if(!practice)continue;
      const frame=copy.querySelector('[data-printed-object="table '+number+'"]'),box=[...copy.querySelectorAll(':scope > :is(.study-current-practice,.note)')].find(box=>box.textContent.includes(practice));
      if(!frame||!box)continue;
      box._subject=box._readingNoteOwner=frame;
      const line=row&&[...frame.querySelectorAll('tbody tr')].find(tr=>clean(shownText(tr.cells[0]))===row);
      if(!line){frame.after(box);continue;}
      placePracticeRow(line,box);
    }
  }
  // The notes of a printed table can stand on the next page of the print, in the middle of the text. They belong into the
  // frame of the table whose letters and abbreviations they explain, once.
  const noteWords=/^(?:\+\/[–-](?: denotes|,)|Level \[\d\] indicates|(?:Adapted|Reproduced|Modified) (?:with permission )?from\b|Reproduced with permission|Data from (?:[A-Z][\p{L}-]+ [A-Z]{1,3}\b|DHHS)|Note: (?:This|Printed) table)/u;
  function noteKeys(p){
    // A paragraph of the text that opens with its own bold title is no key, whatever its title begins with.
    const lead=p.firstElementChild;
    if(lead?.matches('strong,b')&&shownText(p).startsWith(shownText(lead))&&shownText(lead).split(/\s+/).length>3&&!/^Note\b/.test(shownText(lead)))return null;
    const text=shownText(p).replace(/\s+/g,' '),sup=p.querySelector('sup'),letter=sup&&clean(sup.textContent);
    // The letter opens the paragraph, or a printed line in it.
    const opens=sup&&(()=>{const range=document.createRange();range.setStart(p,0);range.setEndBefore(sup);return /^\s*$|[.;)]\s*\n\s*$/.test(range.toString());})();
    if(letter&&/^[a-z*†‡§]$/.test(letter)&&opens)return {letters:[...p.querySelectorAll('sup')].map(s=>clean(s.textContent)).filter(s=>/^[a-z*†‡§]$/.test(s)),names:[]};
    const names=text.split(/;\s*/).map(part=>/^([A-Z][\w/α-ω+-]*\+?|[a-z][A-Z]\w*), [a-z]/.exec(part)?.[1]).filter(Boolean);
    if(names.length>1&&names.length>=text.split(/;\s*/).length/2)return {letters:[],names};
    return noteWords.test(text)?{letters:[],names:[],words:/^Level \[/.test(text)?'[1]':/^\+/.test(text)?'+':''}:null;
  }
  // A whole note that the print sets as a subscript has the size of every other note.
  function smallPrint(root){
    for(const line of root.querySelectorAll('tfoot p')){
      const small=line.firstElementChild;
      if(small?.matches('sub')&&shownText(small)===shownText(line))small.classList.add('small-print');
    }
  }
  function placeTableNotes(copy){
    const tables=[...copy.querySelectorAll('.reading-table-frame:not([hidden])[data-placement-key^="table"] table.visual-grid')];
    const seen=new Map(tables.map(table=>[table,{text:' '+shownText(table).replace(/[^\w/α-ω+-]+/g,' ')+' ',raw:table.textContent,letters:new Set([...table.querySelectorAll('tbody sup,thead sup')].flatMap(s=>clean(s.textContent).split(/[\s,]+/))),title:table.closest('.reading-table-frame').querySelector('.reading-table-subject')?.textContent||''}]));
    const paragraphs=[...copy.querySelectorAll(':scope > p:not([hidden])')];
    for(let i=0;i<paragraphs.length;i++){
      const group=[],keys=[];
      while(paragraphs[i]&&(!group.length||group.at(-1).nextElementSibling===paragraphs[i])){
        const key=noteKeys(paragraphs[i])||paragraphs[i]._noteOf&&{letters:[],names:[]};if(!key)break;
        group.push(paragraphs[i]);keys.push(key);i++;
      }
      if(!group.length||group.some(p=>p.querySelector('img,svg,details')))continue;
      i--;
      const before=tables.filter(t=>t.compareDocumentPosition(group[0])&Node.DOCUMENT_POSITION_FOLLOWING).reverse(),after=tables.filter(t=>!before.includes(t));
      const letters=[...new Set(keys.flatMap(k=>k.letters))],names=[...new Set(keys.flatMap(k=>k.names))],words=keys.map(k=>k.words).find(Boolean);
      const near=[...before.slice(0,3).map((t,n)=>[t,n*2]),...after.slice(0,2).map((t,n)=>[t,n*2+1])].sort((a,b)=>a[1]-b[1]).map(([t])=>t);
      // A table whose letters are explained already is not meant by a second set of them, unless the print says the same twice.
      const told=table=>{const foot=table.tFoot?.querySelector('.printed-notes'),own=new Set([...foot?.querySelectorAll('sup')||[]].map(s=>clean(s.textContent)));
        return letters.length>0&&letters.every(l=>own.has(l))&&!group.some(p=>clean(foot.textContent).includes(clean(p.textContent)));};
      const fits=table=>{const s=seen.get(table);return !told(table)&&(!letters.length||letters.every(l=>s.letters.has(l)||s.title.endsWith(l)))&&
        (!names.length||names.filter(n=>s.text.includes(' '+n+' ')||s.title.includes(n)).length>=names.length/2)&&(!words||s.raw.includes(words));};
      const owner=group.find(p=>p._noteOf)?._noteOf||(letters.length||names.length||words?near.find(fits)||(names.length&&!letters.length?before.slice(0,1).find(t=>names.some(n=>seen.get(t).text.includes(' '+n+' '))):null):before[0]);
      if(!owner)continue;
      const cell=HazzardTables.noteCell(owner),known=clean(cell.textContent);
      // A box right behind the notes that says only which table it corrects goes with them.
      const box=group.at(-1).nextElementSibling,frame=owner.closest('.reading-table-frame'),note=box?.matches('.note')&&box.querySelector('.print-note');
      if(note&&!box.querySelector('[data-marked]')&&/^Hazzard Ch\.? ?\d+, Tables?\b/.test(shownText(box))&&shownText(box).includes(frame.dataset.placementKey.slice(6))){moveNote(note,frame.querySelector('.reading-table-title'));box.hidden=true;}
      for(const p of group){if(known.includes(clean(p.textContent))&&!p.querySelector('[data-marked]'))p.hidden=true;else cell.append(p);}
    }
    smallPrint(copy);
    for(const foot of copy.querySelectorAll('.printed-notes')){
      // "Data from <address>": the address went to the sources, and the word alone says nothing.
      for(const line of foot.querySelectorAll('p'))if(/^(?:Data|Source|Adapted|Modified|Reproduced)(?: from)?[\s.,:;]*$/i.test(shownText(line))&&!line.querySelector('[data-marked]'))line.hidden=true;
      const table=foot.closest('table'),notes=shownText(foot);
      if(/\bitalics? (?:indicates?|denotes?)\b/i.test(notes))table.dataset.italicsMean='';
      // A letter that is the whole value of a cell says nothing there: the words of its note stand with it (Table 30-5).
      for(const sup of table.querySelectorAll('tbody td sup')){
        const cell=sup.closest('td'),letter=clean(sup.textContent);
        if(!/^[a-z]$/.test(letter)||shownText(cell)!==letter)continue;
        const own=[...foot.querySelectorAll('sup')].find(s=>clean(s.textContent)===letter);
        const range=own&&document.createRange();if(!range)continue;
        range.setStartAfter(own);range.setEndAfter(own.closest('p,li')||foot.lastChild);
        const words=clean(range.toString()).split(/(?<=\.)\s/)[0].replace(/\.$/,'').replace(/^Tolerable upper limit\s+/i,'');
        if(words&&words.length<=40)sup.before(meta('span','note-words',words[0].toUpperCase()+words.slice(1)));
      }
    }
    // Each note letter begins its line, and so does each line of the notes as they are set.
    for(const foot of copy.querySelectorAll('.printed-notes')){
      const walker=HazzardChapterContent.proseWalker(foot),nodes=[];
      while(walker.nextNode())nodes.push(walker.currentNode);
      for(const node of [...nodes])for(const hit of [...node.data.matchAll(/\S\s*\n(?=\s*\S)|^\s*\n(?=\s*\S)|\n\s*$/g)].reverse()){
        const end=hit.index+hit[0].length,rest=end<node.length?node.splitText(end):null;
        if(rest)nodes.splice(nodes.indexOf(node)+1,0,rest);
        let edge=node;while(!edge.nextSibling&&edge.parentNode!==foot&&!edge.parentNode.matches('p,li'))edge=edge.parentNode;
        if(edge.parentNode!==foot&&edge.nextSibling&&!edge.nextSibling.matches?.('br,p,ul,ol,li'))edge.after(document.createElement('br'));
      }
      for(const node of nodes)for(const hit of [...node.data.matchAll(/(?<=[.;)]\s)[ᵃ-ᵛᶜᶠᶻʰⁱ](?=[A-Z<>≥≤(“])/gu)].reverse())node.splitText(hit.index).before(document.createElement('br'));
    }
    for(const sup of copy.querySelectorAll('.printed-notes sup')){
      if(!/^[a-z*†‡§]$/.test(clean(sup.textContent)))continue;
      // The sentence before the letter can stand in a span of its own.
      const line=sup.closest('p,li')||sup.closest('.printed-notes'),side=(from,to)=>{const range=document.createRange();range.setStart(...from);range.setEnd(...to);const part=range.cloneContents();for(const node of part.querySelectorAll('[hidden],.print-note'))node.remove();return part.lastChild?.nodeName==='BR'?'':part.textContent;};
      const parent=sup.parentNode,at=[...parent.childNodes].indexOf(sup);
      if(/[.;)]\s*$/.test(side([line,0],[parent,at]))&&/^\s*[A-Z<>≥≤(“]/.test(side([parent,at+1],[line,line.childNodes.length])))sup.before(document.createElement('br'));
    }
  }
  // The words of the app inside the printed text wear one form (Eias, 31.12.2026): the yellow box that says
  // so. A line that only names the page he is reading says nothing and is not drawn.
  function appWords(copy){
    let own=false;
    for(const node of [...copy.children]){
      if(node.matches('h1,h2')){own=/not from Hazzard/i.test(node.textContent);continue;}
      if(own||node.hidden||!node.matches('p,.note')||node.matches('.study-current-practice,.mistake-trap,.dose-note-open,.book-media-caption')||node.querySelector('.dose-note-open,img,table'))continue;
      const text=shownText(node).replace(/\s+/g,' ');
      if(/^(?:Hazzard Ch\.?\s*\d+,?\s*(?:pp?\.?\s*\d+[\d–-]*|Tables?\s[\d\s,and-]+)\.?)$/i.test(text)){if(!node.querySelector('[data-marked]'))node.hidden=true;continue;}
      const line=node.matches('p')?node:node.querySelector(':scope > p'),lead=line&&[...line.querySelectorAll('strong,b')].find(bold=>!bold.closest('[hidden],[data-reader-metadata]'));
      // A printed run-in title has no full stop of its own ("Cognitive Impairment A Mini-Mental ..."). The app's opening has.
      const opens=!!lead&&text.startsWith(clean(lead.textContent))&&!/^(?:Table|Figure)\s+\d/i.test(text);
      const written=!!text&&(node.matches('.note')?opens:!!line.querySelector('.study-source-link')||
        opens&&/[.:]$/.test(clean(lead.textContent))&&!!line.querySelector('[data-reader-metadata=exam][id^=ch],a[href^="http"]'));
      if(!written)continue;
      const box=document.createElement('div'),he=rtl(node),head=meta('div','hook-heading');
      box.className='study-current-practice';box.dir=head.dir=he?'rtl':'ltr';box.lang=he?'he':'en';
      head.append(he?'לא מן הספר':'Not in the book');
      head.insertAdjacentHTML('afterbegin',HazzardIcon('warning'));
      node.before(box);box.append(head,node);
    }
  }
  function placeOpenCorrections(copy,ch){
    const claims={
      '2':['The disability cohort reports','An IL-6 level of'],
      '3':['Human vaccine trial','significant lifespan extension'],
      '4':['A feeding tube delivers enteral nutrition','parenteral feeding tube placement'],
      '40':['This sentence names seven individual agents','The ITP has shown that of 26 drugs']
    };
    const rule=claims[ch];if(!rule)return;
    const note=[...copy.querySelectorAll('.dose-note-open,.note')].find(n=>!n.closest('[hidden]')&&n.textContent.includes(rule[0]));
    const paragraph=[...copy.querySelectorAll('p')].find(p=>!p.closest('.note,table,figure,[hidden]')&&p.textContent.includes(rule[1]));
    if(!note||!paragraph||paragraph.contains(note))return;
    const walker=HazzardChapterContent.proseWalker(paragraph),parts=[];let text='';
    while(walker.nextNode()){
      const n=walker.currentNode;if(n.parentElement.closest('[hidden],[data-reader-metadata],.reading-source-former'))continue;
      parts.push([n,text.length]);text+=n.data;
    }
    const at=text.indexOf(rule[1]);if(at<0)return;
    const sentence=HazzardHighlighter.sentences(text).find(s=>s.start<=at&&s.end>at);
    if(!sentence)return;
    const end=sentence.end,part=parts.findLast(([,start])=>start<end);
    if(!part||end-part[1]>part[0].length)return;
    let edge=part[0];const offset=end-part[1];
    if(offset<edge.length)edge.splitText(offset);
    while(edge.parentNode!==paragraph&&!edge.nextSibling)edge=edge.parentNode;
    const originalParent=note.parentElement;
    edge.after(note);
    if(originalParent?.matches('p,.note')&&!clean(originalParent.innerText)&&!originalParent.querySelector('[id],[data-marked]'))originalParent.hidden=true;
  }
  // After reading he practises first (Eias, 27.12.2026): up to twenty app-written questions of the page that he has not
  // answered. Its past-exam questions open here only when none of those is left; each section keeps its own link to them.
  async function chapterPractice(ch,pastIds=[]){
    const context=await HazzardStudyHome.reviewContext();
    const base=String(ch).replace(/s$/,''),key=ch==='laws'?'law':/^\d+$/.test(base)||ch==='articles'?ch.replace(/^(\d+)s$/,'$1'):'ima-harrison-22e-ch'+base.slice(1);
    const members=HazzardMCQ.chapterMembership(context.catalog,context.evidence,context.law,context.articles).get(key)||new Set();
    const eligible=HazzardMCQ.servable();
    const own=context.catalog.filter(q=>q.kind==='practice'&&members.has(q.id)&&eligible(q));
    const fresh=HazzardMCQ.unanswered(own);
    if(fresh.length)return fresh.slice(0,20).map(q=>q.id);
    const past=pastIds.length?pastIds:context.catalog.filter(q=>q.kind==='past'&&members.has(q.id)&&eligible(q)).map(q=>q.id);
    return past.length?past:own.map(q=>q.id);
  }
  function placePractice(copy,ch,pastIds,ids){
    if(!ids.length||copy.querySelector(':scope > .reading-practice-chapter'))return;
    const practice=makeLink('Practice this chapter',HazzardMCQ.setURL(ids),'reading-practice-chapter');
    // The address follows the same choice before a new tab or the link's own menu uses it.
    const choose=()=>chapterPractice(ch,pastIds).catch(()=>ids).then(now=>{practice.href=HazzardMCQ.setURL(now);return practice.href;});
    for(const near of ['pointerenter','focus'])practice.addEventListener(near,choose,{once:true});
    practice.addEventListener('click',async event=>{
      if(event.ctrlKey||event.metaKey||event.shiftKey)return;
      event.preventDefault();event.stopPropagation();
      const href=await choose();
      if(practice.isConnected)HazzardRouter.go(href);
    });
    practice.dataset.standaloneLink='';
    practice.insertAdjacentHTML('afterbegin',HazzardIcon('play'));
    practice.insertAdjacentHTML('beforeend',HazzardIcon('forward'));
    const end=copy.querySelector(':scope > :is([data-reading-extra=hams],.chapter-sources,.chapter-misprints)');
    if(end)end.before(practice);
    else copy.append(practice);
  }
  // "(1) ... (6) maladaptive behavior (p. 1068).": the points have a line each and the source is hidden, so its full stop
  // would stand alone, or open the next line. It is not drawn.
  function looseStops(copy){
    for(const block of new Set([...copy.querySelectorAll('.reading-ordinal-point')].map(point=>point.closest('p,li,td')))){
      if(!block)continue;
      const walker=HazzardChapterContent.proseWalker(block),nodes=[];
      while(walker.nextNode())if(walker.currentNode.data.trim()&&!walker.currentNode.parentElement.closest('[hidden],[data-reader-metadata],.reading-source-former'))nodes.push(walker.currentNode);
      for(let i=1;i<nodes.length;i++){
        const stop=/^\s*[.,;]\s*/.exec(nodes[i].data);
        if(!stop||!nodes[i-1].parentElement.closest('.reading-ordinal-point')||nodes[i].parentElement.closest('.reading-ordinal-point')===nodes[i-1].parentElement.closest('.reading-ordinal-point'))continue;
        if(stop[0].length<nodes[i].length)nodes[i].splitText(stop[0].length);
        const gap=document.createElement('span');gap.className='reading-cite-gap';gap.hidden=true;nodes[i].before(gap);gap.append(nodes[i]);
      }
    }
  }
  // A qualification authored apart from its row must travel with the row in both viewer layouts.
  // Match the chapter and the actual wording on both sides. Never pick the nearest unrelated table.
  const tableRemarks={
    '14':[['[Editorial note: In Table 14-4','Significantly lower rate of a first adjudicated']],
    '107s':[['Intravenous acyclovir at 25','10 mg/kg every 12 hours']],
    '78s':[['A procedure? Only if','Which stenosis gets a procedure','foot']],
    '108s':[['The 48 hours in the table','Influenza antiviral dosing','foot']],
    '84s':[['prints a greater-than sign for sodium','sodium below 136 mmol/L']],
    '69s':[['for fatigue in advanced illness','Methylphenidate or modafinil'],['Psychostimulants should not be used','Methylphenidate or modafinil']],
    '23s':[['Note on Table 35.2','Q1: How often did you have a drink'],['naltrexone needs 7 to 10 opioid-free days','It is the only AUD drug tested in short-term']],
    '89s':[['lists cisplatin alongside carboplatin','Carboplatin or cisplatin'],['CARG-BC outperforms','CARG-BC breast','foot']],
    '28s':[['for nausea after surgery, metoclopramide','Postoperative nausea and vomiting (PONV)']],
    '38s':[['a normal peak flow excludes obstruction','Peak urinary flow rate']],
    H56s:[['UK Kidney Association gives different doses','1. Protect the heart']],
    H436s:[['is counted in phenytoin equivalents','Step 2 — IV antiseizure drug','guide']],
    '85s':[['A is 5 or 6 points','Child-Pugh: the points','foot']],
    '15s':[['HEART score disposition','HEART score for acute chest pain','foot']],
    '30s':[['DETERMINE score interpretation','DETERMINE Your Nutritional Health','foot']]
  };
  function placeTableRemarks(copy,ch){
    const rules=tableRemarks[ch];
    if(!rules)return;
    const blocks=[...copy.querySelectorAll('p,li')].filter(p=>!p.closest('table,.chapter-sources,.study-self-check,.content-note.reading-guide,.reading-source-former,.chapter-misprints'));
    for(const [words,target,kind] of rules){
      const part=blocks.find(p=>clean(p.textContent).includes(words));
      if(!part)continue;
      const box=part.closest('.study-current-practice,.note')||part;
      const foot=kind==='foot',list=copy.querySelectorAll(foot?'.reading-table-title':'table.visual-grid > tbody > tr');
      const matches=[...list].filter(e=>!e.hidden&&!e.closest('tr[hidden]')&&clean(e.textContent).includes(target));
      if(matches.length!==1)continue;
      const line=matches[0],frame=line.closest('.reading-table-frame'),table=frame?.querySelector('table');
      if(!table||box.contains(frame))continue;
      const parent=box.parentElement;
      if(foot){
        const cell=HazzardTables.noteCell(table);
        if(box.matches('li')){const ul=document.createElement('ul');ul.append(box);cell.append(ul);}
        else cell.append(box);
      }else{
        placePracticeRow(line,box);
        if(kind==='guide'){
          const guide=[...copy.querySelectorAll('.reading-guide li')].find(li=>clean(li.textContent).startsWith('The stages: impending'));
          if(guide)guide.after(meta('li','',shownText(box)));
        }
      }
      if(parent.matches('ul,ol')&&!parent.children.length)parent.remove();
    }
  }
  function placePracticeRow(line,box){
    const strip=document.createElement('tr'),cell=strip.insertCell();strip.dataset.practiceRow='';
    cell.colSpan=Number(line.closest('table').dataset.columns)||line.cells.length;cell.append(box);line.after(strip);
  }
  async function compose(copy,ch){
    looseStops(copy);
    openReadingSections(copy);
    applyDoseCorrections(copy);
    sicNotes(copy);
    HazzardChapterContent.cleanSourceGaps(copy);
    editorialNotes(copy,copy.hasAttribute('data-reading-book'));
    for(const item of copy.querySelectorAll('li')){
      // "H. pylori" and "C. difficile" begin with a name, not with a printed letter.
      if(/^\s*(?:\d+[.)]|[a-zA-Z][.)])\s+/.test(clean(item.textContent))&&!/^\s*[A-Z]\.\s+[a-z]{4}/.test(clean(item.textContent)))item.classList.add('printed-list-marker');
    }
    for(const label of copy.querySelectorAll('p[data-reader-metadata="exam"]'))if(/^Linked exam questions\s*·/i.test(label.textContent))label.hidden=true;
    for(const p of copy.querySelectorAll('p'))if(/\(see crop for /i.test(p.textContent)&&!p.querySelector('[data-marked]')){
      for(const n of [...p.childNodes])if(n.nodeType===3)for(const m of [...n.data.matchAll(/\(see crop for [^)]*\)/gi)].reverse()){
        n.splitText(m.index+m[0].length);const part=n.splitText(m.index),hidden=document.createElement('span');
        hidden.hidden=true;part.before(hidden);hidden.append(part);
      }
    }
    examBoxes(copy);
    for(const list of copy.querySelectorAll('ul:has(> li > a[href^="#"])')){
      if(![...list.children].some(li=>li.querySelectorAll(':scope > a[href^="#"]').length>=4))continue;
      list.classList.add('section-jumps');
      for(const link of list.querySelectorAll('li > a[href^="#"]'))link.dataset.standaloneLink='';
    }
    if(!copy.matches('[data-reading-arranged],[data-reading-book]')){
      readingBoxes(copy);
      placeTableRemarks(copy,ch);
      // The page never waits for the list of questions, and opens without it when that list cannot be loaded.
      if(ch==='articles'||/^H\d+s$/.test(ch)){
        const past=[...HazzardEvidence.chapterExams(copy)?.keys()||[]];
        chapterPractice(ch,past).then(ids=>placePractice(copy,ch,past,ids)).catch(()=>{});
      }
      return;
    }
    const book=copy.hasAttribute('data-reading-book');
    const source=copy.querySelector(':scope > .chapter-sources');
    if(book){bookNotes(copy);placeBookMedia(copy,ch);orderMedia(copy);placeTableNotes(copy);placeOpenCorrections(copy,ch);appWords(copy);}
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
    for(const fold of copy.querySelectorAll('details[data-reading-extra=israel]'))
      openBlock(fold,'h2').firstElementChild.classList.add('part-title');
    for(const old of copy.querySelectorAll('.book-section-notes'))old.remove();
    readingBoxes(copy);
    placeTableRemarks(copy,ch);
    const years=await sittings();
    function group(links,host,small=false){
      const ids=readingIds(links.flatMap(link=>(new URL(link.href).searchParams.get('session')||'').split(',').filter(Boolean)));
      if(!ids.length)return;
      const link=links[0],url=new URL(link.href);
      url.searchParams.set('session',ids.join(','));link.href=url;
      labelAsked(link,ids,years);
      link.classList.toggle('hook-exams',small);

      for(const extra of links.slice(1))extra.remove();
      host.append(link);
    }
    for(const badge of copy.querySelectorAll('a.reading-row-asked,table .reading-row-year'))badge.remove();
    for(const hook of copy.querySelectorAll('.memory-hook')){
      group([...hook.querySelectorAll('a.reading-asked')],hook.querySelector('.memory-hook-body')||hook,true);
    }
    // At the end of Revision one button is enough: each hook has the button of its own questions.
    for(const link of copy.querySelectorAll('.study-numbers a.reading-asked'))if(!link.closest('.memory-hook'))link.remove();
    // A section owns every citation in its paragraphs and tables. Keep
    // the original landmarks in place for old addresses and notebook marks.
    let pending=[],last;
    function flush(){
      if(!pending.length)return;
      const footer=pending.at(-1).closest('.reading-section-footer')||meta('div','reading-section-footer');
      group(pending,footer);
      footer.hidden=false;
      if(last.hasAttribute('data-reading-full-only'))footer.dataset.readingFullOnly='1';
      last.after(footer);
      pending=[];
    }
    for(const node of [...copy.children]){
      if(node.matches('[data-reading-quick-only]'))continue;
      // A section can open with a table that carries its title.
      if(node.matches(subsection+',[data-reading-extra],.chapter-sources,.chapter-misprints')||node.matches('.reading-table-frame')&&node.querySelector(':scope > .reading-table-title > :is(h2,h3,h4)'))flush();
      if(node.matches('[hidden],.reading-source-former,.reading-tested-former,.read-inline-question,.reading-past-list,.study-test'))continue;
      pending.push(...node.querySelectorAll('a.reading-asked'));
      last=node;
    }
    flush();
    const pastIds=[...HazzardEvidence.chapterExams(copy)?.keys()||[]];
    // A chapter with no past question shows the button only if it has questions of its own.
    if(pastIds.length)placePractice(copy,ch,pastIds,pastIds);
    else chapterPractice(ch).then(ids=>placePractice(copy,ch,[],ids)).catch(()=>{});
    for(const footer of copy.querySelectorAll('.reading-section-footer')){
      if(!footer.querySelector('a.reading-asked'))footer.hidden=true;
    }
  }

  return {compose,correctTable,settleNotes,readingBoxes,hookYears,arrange,mode,finish,prepareBook,prepareLawSources,finishSources,figureCredits,isSourceLine:text=>sourceLine.test(text),sourceSections,sourceFooter,questionIds,asked,disclosure};
})();
