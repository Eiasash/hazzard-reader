/* Source-cited study metadata; deliberately outside saved highlight/drill units. */
window.HazzardLawCards = (() => {
  let promise;
  // Keep parentheses, section signs, suffixes and subclauses in one run.
  const subclause=/\((?:\d+|[\u05d0-\u05ea]{1,3})\)/.source;
  const section=/\d+(?:\.\d+)*[\u05d0-\u05ea]{0,3}/.source+'(?:'+subclause+')*';
  const letRange=/(?<=[\u05d0-\u05ea])[ \t]*[–—−-][ \t]*[\u05d0-\u05ea]{1,2}(?![\u05d0-\u05ea])/.source;
  const sections=/\u00a7{1,2}[ \t]*/.source+section+'(?:'+/[ \t]*[,/–—−-][ \t]*/.source+'(?:'+'(?:\\u00a7{1,2}[ \\t]*)?'+section+'|(?:'+subclause+')+)|'+letRange+')*';
  const locators=new RegExp('\\([ \\t]*'+sections+'[ \\t]*\\)|'+sections,'gu');
  const numberList=/\d+(?:[.\-–/]\d+)*(?:,\s*\d+(?:[.\-–/]\d+)*)*/u;
  const englishLocators=new RegExp(locators.source+'|'+numberList.source,'gu');
  function appendLtrRun(bdi,text){
    let at=0;
    for(const letters of text.matchAll(/[\u05d0-\u05ea]+/gu)){
      const run=document.createElement('bdi');run.dir='rtl';run.lang='he';run.textContent=letters[0];
      bdi.append(text.slice(at,letters.index),run);at=letters.index+letters[0].length;
    }
    bdi.append(text.slice(at));
  }
  // A section number runs the way its line is read: from the right in a Hebrew line, §32ו(ג)(1)(ב), from the left in an English one.
  const lineDir=node=>node.parentElement?.closest('[dir]:not([data-bidi-edge])')?.dir==='rtl'?'rtl':'ltr';
  function isolateLocators(root,pattern=locators){
    // Only a section sign can start a legal locator. Most bullet and
    // source fragments have none and already received their bidi runs.
    if(pattern===locators&&!root.textContent.includes('\u00a7'))return;
    if(!HazzardChapterContent.isProseNode(root))return;
    for(const run of root.querySelectorAll('[data-bidi-edge="both"]')){
      if(!HazzardChapterContent.isProseNode(run))continue;
      const value=run.textContent.trim();
      if(/^[([]?§{1,2}\s*\d/.test(value)){
        run.classList.add('legal-citation');run.dir=lineDir(run);
      }
    }
    const walker=HazzardChapterContent.proseWalker(root),nodes=[],subNodes=[];
    while(walker.nextNode()){
      const n=walker.currentNode,p=n.parentElement;
      if(pattern===locators&&!n.data.includes('\u00a7')&&!/[\u05d0-\u05ea]/u.test(n.data))continue;
      const inLtr=p.closest('bdi[dir="ltr"],[data-bidi-edge="both"]');
      if(inLtr){
        if(!p.closest('bdi[dir="rtl"]')&&/[\u05d0-\u05ea]/u.test(n.data)&&inLtr.textContent.includes('\u00a7'))subNodes.push(n);
        continue;
      }
      if(!p.closest('bdi')&&(pattern===englishLocators||n.data.includes('\u00a7')))nodes.push(n);
    }
    for(const node of nodes){
      const fragment=document.createDocumentFragment();let offset=0;
      for(const match of node.data.matchAll(pattern)){
        const bdi=document.createElement('bdi');bdi.dir=lineDir(node);
        // Hebrew sub-letters (14א(ב)) keep their place inside the citation.
        appendLtrRun(bdi,match[0]);
        fragment.append(node.data.slice(offset,match.index),bdi);offset=match.index+match[0].length;
      }
      if(offset){fragment.append(node.data.slice(offset));node.replaceWith(fragment);}
    }
    for(const node of subNodes){
      const fragment=document.createDocumentFragment();
      appendLtrRun(fragment,node.data);
      node.replaceWith(fragment);
    }
  }
  function cardText(node,value,layout){
    const runs=layout[value];
    if(!runs){node.append(document.createTextNode(value));return;}
    const [rtl,parts,baseLanguage]=runs;
    if(baseLanguage==='en'){
      node.dir='ltr';node.lang='en';
      // The native paragraph algorithm orders the Hebrew terms in English prose.
      node.append(document.createTextNode(value));isolateLocators(node,englishLocators);
      for(const child of [...node.childNodes]){
        if(child.nodeType!==Node.TEXT_NODE)continue;
        const pieces=child.data.split(/([\u0590-\u05ff]+(?:[ \t־’'"״׳-]+[\u0590-\u05ff]+)*)/gu);
        if(pieces.length===1)continue;
        const fragment=document.createDocumentFragment();
        pieces.forEach((part,i)=>{if(i%2){const run=document.createElement('bdi');run.dir='rtl';run.lang='he';run.textContent=part;fragment.append(run);}else fragment.append(part);});
        child.replaceWith(fragment);
      }
      HazzardChapterContent.formatHebrewReferences(node);return;
    }
    if(rtl){node.dir='rtl';node.lang='he';}
    const appendPlain=(target,str)=>{
      let at=0;
      for(const bm of String(str).matchAll(/\[\d+(?:[–,-]\d+)*\]/gu)){
        if(bm.index>at)target.append(document.createTextNode(str.slice(at,bm.index)));
        const span=document.createElement('span');span.style.whiteSpace='nowrap';span.dir='ltr';span.textContent=bm[0];
        target.append(span);at=bm.index+bm[0].length;
      }
      if(at<str.length)target.append(document.createTextNode(str.slice(at)));
    };
    parts.forEach((part,i)=>{
      if(!part)return;
      if(!(i%2)){appendPlain(node,part);return;}
      const run=document.createElement('bdi');run.dir='ltr';if(/[A-Za-z]/.test(part))run.lang='en';
      if(/^\(?\u00a7/.test(part)&&part.length<=24)run.style.whiteSpace='nowrap';
      appendLtrRun(run,part);
      node.append(run);
    });
    if(rtl)HazzardChapterContent.formatHebrewReferences(node);
  }
  const lessons=new Map();
  function readingCards(chapter){
    if(promise)return promise;
    if(!lessons.has(chapter)){
      const path='data/reader-cards/'+chapter+'.json';
      const request=window.HazzardEarlyFetch?.get(path)||fetch(path);
      window.HazzardEarlyFetch?.delete(path);
      lessons.set(chapter,request.then(r=>r.ok?r.json():read()).catch(()=>{lessons.delete(chapter);return read();}));
    }
    return lessons.get(chapter);
  }
  function read() {
    return promise ||= Promise.all(['data/law-cards.json','data/law-card-layout.json'].map(path=>fetch(path).then(response => {
      if (!response.ok) throw Error(HazzardHealth.trouble.readingLaw);
      return response.json();
    }))).then(([data,layout])=>({...data,layout})).catch(error => { promise = null; throw error; });
  }
  const isHarrisonCard = card => card.id !== 'ima-harrison-22e' && (card.id.startsWith('ima-harrison-') || /^Harrison .*\bch\./i.test(card.studyTitle||card.title));
  function questionLessons(data,id){
    const articles=data.articles?.cards||[];
    return [...data.cards,...articles].filter(c=>teaches(c)&&!isHarrisonCard(c)&&
      c.questions.some(q=>q.id===id&&(c.imaItem||c.articleItem||c.citedInPastPapers||q.showBasis)))
      .map(card=>({card,href:'?chapter='+(card.articleItem||articles.includes(card)?'articles':'laws')+
        '&examBack=1#law-card-'+encodeURIComponent(card.id)}));
  }
  async function questionLesson(id){
    return questionLessons(await read(),id)[0]?.href||'';
  }
  async function questionLinks(host, id, question, studyOnly = false) {
    try {
      const data = await read();
      if (host.dataset.bankId !== id || !host.querySelector('.mcq-result,.mcq-explanation')) return;
      // A repeated citation can be hidden after it is merged into the reference line.
      // The card itself still needs one visible destination, in both practice and exam review.
      const citations = host.querySelector('.mcq-citations:not([hidden])') || host.querySelector('details.answer-sources');
      const he = host.querySelector('.mcq-explanation')?.lang === 'he';
      // A review's source chapter alone does not cite a past-paper lesson.
      const cardId = question?.source === 'harrison-rq' ? null : question?.chapter;
      const harrisonCards = data.cards.filter(card => teaches(card) && isHarrisonCard(card) && (card.id === cardId || card.questions.some(q => q.id === id)));
      // Read the summary opens the line that decides. The short card is the way only when there is no such line,
      // and a chapter has one card there, from the newer edition.
      const subject = card => card.title.replace(/^.*?ch\. ?\d+ *[-–] */,'');
      const newer = card => card.id.startsWith('ima-harrison-21e-') && harrisonCards.some(other => other.id.startsWith('ima-harrison-22e-') && subject(other) === subject(card));
      const passage = host.querySelector('.answer-study-link[href*="studyQ="]');
      if (citations && !passage) for (const card of harrisonCards.filter(card => !newer(card) && !harrisonCards.some(other => other.id === card.id + '-cited-pages'))) {
        if (host.querySelector('[data-harrison-card="' + card.id + '"],a[href$="#law-card-' + card.id + '"]')) continue;
        const line = document.createElement('p'); line.className = 'meta mcq-harrison-study'; line.dataset.harrisonCard = card.id;
        const link = document.createElement('a');
        link.href = sourceURL(card.id, true, true);
        link.textContent = (he ? 'לקריאה: ' : 'Study: ') + HazzardChapterLabel(card.id,card.title);
        line.append(link); citations.append(line);
      }
      if (studyOnly || host.querySelector('.law-question-links,.mcq-source-text a[data-law-source]')) return;
      const links = document.createElement('div'); links.className = 'exam-evidence law-question-links';
      for (const {card,href} of questionLessons(data,id)) {
        if (host.querySelector('a[href$="#law-card-' + card.id + '"]')) continue;
        const link = document.createElement('a'); link.dir = 'auto';
        link.href = href;
        const label=document.createElement('bdi'),title=document.createElement('bdi');
        label.dir=he?'rtl':'ltr';label.textContent=card.id.startsWith('valve-')?(he?'לקריאה':'Study'):card.articleItem?(he?'מאמר הר״י ':'IMA article ')+card.articleItem:card.imaItem?(he?'הר״י ':'IMA ')+card.imaItem:(he?'מקור מצוטט':'Cited source');
        title.dir='auto';title.textContent=card.title;link.dir=label.dir;link.lang=he?'he':'en';link.append(label,' · ',title);

        const base=citations?.querySelector('.mcq-source-row:not([hidden]) .mcq-source-text');
        if(base&&!card.articleItem&&!card.imaItem&&!card.id.startsWith('valve-')&&!base.querySelector('a')){
          link.dataset.lawSource=card.id;link.replaceChildren(...base.childNodes);base.append(link);
        }else links.append(link);
      }
      if (links.childElementCount) (citations || host).append(links);
    } catch { /* The question remains usable if optional card metadata is unavailable. */ }
    finally{if(host.dataset.bankId===id)window.HazzardEvidence?.pointCitations(host,id);}
  }
  function teaches(card){
    return !card.companionOf&&card.id!=='ima-harrison-22e'&&!/^not read/i.test(card.coverage||'')&&card.bullets?.some(t=>t.trim());
  }
  function articleIndexURL(){
    const params=new URLSearchParams(location.search);
    return '?chapter=articles'+(params.get('chapter')==='articles'&&params.get('via')==='practice'?'&via=practice':'');
  }
  function sourceURL(id,harrison=false,examBack=false){
    const card=encodeURIComponent(id);
    return articleIndexURL()+(harrison?'&lawCard='+card:'')+(examBack?'&examBack=1':'')+'#law-card-'+card;
  }
  function shortLocator(raw,isClinical=false){
    if(!isClinical)return null;
    let s=String(raw||'').trim();
    if(!s||/^(?:I{1,3}[ab]?|[123])\s*\/\s*[A-C]/i.test(s)||/^sic\b/i.test(s))return null;
    if(!/(?:\bBox\b|\bTables?\b|\bFig(?:ure)?s?\.?|\bpp?\.?\s*[ES]?\d|\bp\d|\be\d|\bSection\b|\bsection\b|\bsections\b|\bitem\b|\brecommendation)/i.test(s))return null;
    s=s.replace(/^(?:AGS Beers 2023|Harrison 2[012]e),\s*/,'');
    const out=[];
    for(let p of s.split(';')){
      p=p.trim();
      if(!p||/^(?:Definition|Ungraded\b.*)$/i.test(p))continue;
      p=p.replace(/^[A-Z0-9\s/&–—-]+(?:[—–-]\s*[^,;]+)?,\s*(?=(?:Box|Tables?|Fig(?:ure)?s?\.?|pp?\.|Section|sec\.))/,'');
      if(/^[A-Z][A-Z0-9\s/&–—-]+$/.test(p)||/^[A-Z]{3,}\b.*[—–-]/.test(p))continue;
      p=p.replace(/\s*\/\s*PDF\s+pp?\.?\s*[\d–\-,\s]+/gi,'');
      p=p.replace(/\bPDF\s+(?=pp?\.)/gi,'');
      p=p.replace(/^chapter\s+(?=pp?\.)/i,'');
      p=p.replace(/\bRecommendation (Tables?)\b/g,'Rec. $1');
      p=p.replace(/\brecommendations\b/g,'recs.').replace(/\brecommendation\b/g,'rec.');
      p=p.replace(/^(Box\s+[\w–-]+),\s*(Tables?\s+[\w–-]+)$/,'$1; $2');
      p=p.replace(/^[\s,;]+|[\s,;]+$/g,'');
      if(p&&!out.includes(p))out.push(p);
    }
    return '('+(out.length?out.join('; '):s)+')';
  }
  // Ingest file names are not titles. A source line shows its citation; a file
  // name is read as words only when nothing else on the line identifies it.
  const FILE_END=/\.(?:pdf|html?|xml|docx?)\s*$/i;
  const FILE_TOKEN=/(?:\d+\s+[A-Za-z][\w\s.\-]*|(?:[\w.\-]+\/)*[\w\-]+(?:[.\-][\w\-]+)*)\.(?:pdf|html?|xml|docx?)\b/giu;
  const titled=text=>(window.HazzardMCQ?.sourceTitle?HazzardMCQ.sourceTitle(String(text||'')):String(text||'')).replace(/^(?:[a-z0-9]+(?:[-_][a-z0-9]+)+\/)+/i,'');
  const fileWords=name=>name.trim().replace(/^.*\//,'').replace(FILE_END,'').replace(/^\d+\s*/,'').replace(/[_]+/g,' ').replace(/\s+/g,' ').trim();
  function withoutFiles(text,files=[]){
    let out=titled(text);
    for(const name of files)out=out.split(name).join('');
    out=out.replace(FILE_TOKEN,'').replace(/^[\s;,.:–—-]+/,'').replace(/\s*;(?:\s*;)+/g,';').replace(/\(\s*\)/g,'').replace(/\s{2,}/g,' ').trim();
    return out.replace(/^[a-z]/,c=>c.toUpperCase());
  }
  function sourceParts(item){
    const doc=titled(item.document),locator=item.locator?withoutFiles(item.locator).replace(/;?\s*journal page = PDF page \+ \d+\.?/gi,''):'';
    if(!FILE_END.test(doc))return locator.startsWith(doc)?[locator,'']:[doc,locator];
    const cited=locator.replace(/PDF\s*(?:עמ׳|עמ'|pp?\.|pages?)\s*[\d–\-,\s]*/giu,'').replace(/[;,.\s—–-]+/g,'');
    return cited?[locator,'']:[fileWords(doc),locator];
  }
  // A Hebrew citation stays right-to-left even when it opens with "PDF".
  const primaryDir=text=>HazzardChapterContent.textDir(text)==='rtl'?'rtl':'auto';
  function sourcesFor(card,layout,he){
    const details=document.createElement('details');details.className='law-sources';details.dataset.readerMetadata='source';
    const label=document.createElement('summary');label.textContent='Sources';label.lang='en';details.append(label);
    for(const item of card.sources||[]){
      const [docTitle,locText]=sourceParts(item);
      const line=document.createElement('p');line.dir=primaryDir(docTitle);
      if(line.dir==='rtl')line.style.unicodeBidi='isolate';
      const wrap=item.url&&/^https?:\/\//i.test(item.url)?document.createElement('a'):document.createElement('span');
      if(wrap.tagName==='A'){wrap.href=item.url;wrap.target='_blank';wrap.rel='noopener noreferrer';}
      const docBdi=document.createElement('bdi');docBdi.dir=primaryDir(docTitle);
      cardText(docBdi,docTitle,layout);isolateLocators(docBdi);
      wrap.append(docBdi);
      if(locText){
        wrap.append(' — ');
        const locBdi=document.createElement('bdi');locBdi.dir=primaryDir(locText);
        cardText(locBdi,locText,layout);isolateLocators(locBdi);
        wrap.append(locBdi);
      }
      line.append(wrap);details.append(line);
    }
    const files=(card.sources||[]).map(s=>titled(s.document)).filter(d=>FILE_END.test(d)).sort((a,b)=>b.length-a.length);
    for(const text of [card.editionNotice,card.gap].filter(Boolean)){
      const cleaned=withoutFiles(text,files).replace(/(?:Read from the supplied local files; page-cited paraphrases, not a replacement for the source|This card reads Beers 2023 and the separately supplied alternatives companion; it does not reconstruct the 2019 text|this guideline is not being substituted for the official source or answer key)\.?/gi,'').trim();
      if(!cleaned)continue;
      const p=document.createElement('p');p.dir=primaryDir(cleaned);cardText(p,cleaned,layout);isolateLocators(p);details.append(p);
    }
    // A basis shared by several linked questions is shown once, with one compact
    // list of those questions grouped by sitting ("2020: Q47 · Practice: Q1166, Q1719").
    const groups=new Map();
    for(const q of card.questions||[]){
      if(!q.showBasis&&!q.editionComparison)continue;
      const body=withoutFiles([q.showBasis&&q.basis,q.editionComparison].filter(Boolean).join(' ')).replace(/; this guideline is not being substituted for the official source or answer key\./gi,'.');
      if(!groups.has(body))groups.set(body,[]);groups.get(body).push(q);
    }
    for(const [body,qs] of groups){
      const p=document.createElement('p');p.dir=primaryDir(body);if(p.dir==='rtl')p.style.unicodeBidi='isolate';
      const qBdi=document.createElement('bdi');qBdi.dir='ltr';
      if(qs.length===1)qBdi.textContent=HazzardEvidence.label(qs[0]);
      const bBdi=document.createElement('bdi');bBdi.dir=primaryDir(body);cardText(bBdi,body,layout);isolateLocators(bBdi);
      if(qs.length===1)p.append(qBdi,' — ',bBdi);
      else p.append(bBdi);
      details.append(p);
    }
    for(const item of details.querySelectorAll('p'))HazzardChapterContent.formatSourceItem(item);
    return details.childElementCount>1?details:null;
  }
  function formatBulletPart(part,isClinical){
    const hasExt=/\.(?:pdf|html?|xml|docx?)\b/iu;
    let cleaned=hasExt.test(part)?part.replace(/\[([^\]]+)\]/gu,(m,inner)=>hasExt.test(inner)?'['+withoutFiles(inner)+']':m):part;
    if(isClinical){
      cleaned=cleaned.replace(/\s*\[([^\]]+)\](\s*)$/u,(m,inner,tail)=>{
        const short=shortLocator(inner,true);
        return short?' '+short+tail:m;
      });
    }
    return cleaned;
  }
  function lesson(card,layout,isClinical=false){
    const section=document.createElement('section');section.id='law-card-'+card.id;section.className='law-lesson';
    if(card.articleItem)section.dataset.articleItem=card.articleItem;
    const heading=document.createElement('h2');cardText(heading,card.studyTitle||card.title,layout);section.append(heading);
    const list=document.createElement('ul');for(const text of new Set(card.bullets)){
      if(!text.trim())continue;
      const li=document.createElement('li');
      for(const part of text.split(/(<cite class="study-locator">[^<]+<\/cite>)/g)){
        if(!part)continue;
        if(part.startsWith('<cite class="study-locator">')){
          const note=document.createElement('cite');note.className='study-locator';
          let loc=withoutFiles(part.slice('<cite class="study-locator">'.length,-'</cite>'.length));
          if(isClinical)loc=formatBulletPart(loc,true);
          note.dir=primaryDir(loc);
          cardText(note,loc,layout);isolateLocators(note);li.append(note);
        }else{
        const cleaned=formatBulletPart(part,isClinical);
        cardText(li,cleaned,layout);
        }
      }
      isolateLocators(li);
      HazzardChapterContent.isolateMixedText(li);
      list.append(li);
    }
    section.append(list);
    const he=primaryDir(card.studyTitle||card.title)==='rtl';
    const isValveGuideline=['valve-esc-eacts-2025','valve-acc-aha-2020'].includes(card.id);
    if(isValveGuideline&&card.id==='valve-acc-aha-2020'){
      window.HazzardEvidence?.forChapter('75').then(evidence=>{
        const valveChapter=new Set(evidence.currentChapters['75']);
        const ids=card.questions.filter(q=>q.sitting!=='Practice'&&valveChapter.has(q.id)).map(q=>q.id);
        if(!ids.length)return;
        const link=document.createElement('a');
        link.className='reading-related-exams';link.href=HazzardMCQ.setURL(ids);
        link.textContent='Past exams on valve disease (Chapter 75)';
        const row=document.createElement('div');row.dataset.readerMetadata='reading-layout';row.append(link);list.after(row);
      }).catch(()=>{});
    }else if(!isValveGuideline&&card.questions?.length){
      const asked=HazzardEvidence.askedBadge(card.questions.map(q=>[q.id,q]),card.title,undefined,he?'נשאל בבחינה:':'Asked');
      if(he){
        const toggle=asked.querySelector('.exam-count-toggle');
        toggle.lang='he';toggle.dir='rtl';
      }
      asked.classList.remove('exam-links');section.append(asked);
    }
    const source=sourcesFor(card,layout,he);if(source)section.append(source);
    return section;
  }
  function sourceIndex(chapters){
    const section=document.createElement('details'),heading=document.createElement('summary');
    section.dataset.chapters=chapters.map(ch=>ch.number).join(' ');
    section.dataset.readerMetadata='source-index';
    section.className='law-source-index chapter-sources';
    heading.textContent='Harrison chapters (P005)';
    const list=document.createElement('ul');list.className='law-source-list';
    for(const {number,title} of [...chapters].sort((a,b)=>a.number.localeCompare(b.number,'en',{numeric:true}))){
      const li=document.createElement('li'),a=document.createElement('a');
      a.href='?chapter='+encodeURIComponent(number);
      a.textContent=HazzardChapterLabel(number,title);
      li.append(a);list.append(li);
    }
    section.append(heading,list);
    return section;
  }
  let cachedArticleCorpus=null;
  async function matchesClinicalText(quote){
    const q=String(quote||'').replace(/\s+/g,' ').trim();
    if(!q)return false;
    if(!cachedArticleCorpus){
      const data=await read();
      const clinicalCards=[...data.articles.cards,...data.cards.filter(isHarrisonCard)];
      const lawOnlyCards=data.cards.filter(c=>!isHarrisonCard(c));
      const flatten=cards=>cards.flatMap(c=>[c.title,c.studyTitle||'',...(c.bullets||[]).map(b=>b.replace(/<\/?cite\b[^>]*>/g,'').replace(/\s+/g,' ').trim()),...(c.bullets||[]).map(b=>formatBulletPart(b.replace(/<\/?cite\b[^>]*>/g,''),true).replace(/\s+/g,' ').trim())]).filter(Boolean);
      cachedArticleCorpus={clinical:flatten(clinicalCards),law:flatten(lawOnlyCards)};
    }
    return cachedArticleCorpus.clinical.some(t=>t.includes(q))&&!cachedArticleCorpus.law.some(t=>t.includes(q));
  }
  function containsQuote(card,quote){
    return (card.studyTitle||card.title).includes(quote)||card.bullets?.some(text=>{
      const plain=text.replace(/<\/?cite\b[^>]*>/g,'');
      return plain.includes(quote)||formatBulletPart(plain,true).includes(quote);
    });
  }
  async function decorate(copy,selected='',saved={},assignedHarrison=[]){
    const cid=copy.dataset.chapterId;
    if((cid!=='laws'&&cid!=='articles')||copy.querySelector('.law-lessons'))return;
    if(cid==='laws'){
      // Read the same legal locator the doctor sees; older authored labels can name a different subsection.
      for(const link of copy.querySelectorAll('a.study-source-link[aria-label]')){
        const visible=link.textContent.trim();
        if(visible&&!link.getAttribute('aria-label').includes(visible))link.setAttribute('aria-label',visible);
      }
    }
    const quotes=[...Object.values(saved?.ranges||{}),...Object.values(saved?.marks||{})].map(m=>m.text?.trim()).filter(Boolean);
    let data=await readingCards(cid);
    if(cid==='articles'&&!data.cards.length){
      // Opening an ordinary article with highlights needs only this page.
      // Older notebooks can also point to a Harrison lesson on this route.
      const pageText=copy.textContent;
      const missing=quotes.some(q=>!pageText.includes(q)&&!data.articles.cards.some(card=>containsQuote(card,q)));
      if(selected.startsWith('ima-harrison-')||missing){
        const extra=await readingCards('harrison');
        data={...data,cards:extra.cards,layout:{...data.layout,...extra.layout}};
      }
    }
    const articleSet=new Set(data.articles.cards),all=[...data.cards,...data.articles.cards],byId=new Map(all.map(c=>[c.id,c]));
    let requested=byId.get(selected);if(requested?.companionOf)requested=byId.get(requested.companionOf);
    const clinical=c=>isHarrisonCard(c)||!!c.articleItem||articleSet.has(c);
    const wrap=document.createElement('div');wrap.className='law-lessons';copy.dataset.lawSource=selected;
    const companions=new Map();
    for(const card of all)if(card.companionOf){
      if(!companions.has(card.companionOf))companions.set(card.companionOf,[]);
      companions.get(card.companionOf).push(card);
    }
    function appendLesson(card,clinical,visible=true){
      const section=lesson(card,data.layout,clinical);
      if(!visible)section.hidden=true;
      for(const alias of companions.get(card.id)||[]){
        const spot=document.createElement('span');spot.id='law-card-'+alias.id;spot.dataset.readerMetadata='alias';section.prepend(spot);
      }
      wrap.append(section);
    }
    if(cid==='laws'){
      for(const card of data.cards){
        if(!teaches(card)||clinical(card))continue;
        appendLesson(card,false);
      }
    }else{
      // The file holds them by topic name; inside a topic the required list stands first. The search index, built
      // without the study page, keeps the order of the required list.
      const orderedArticles=data.articles.cards.filter(c=>!isHarrisonCard(c));
      if(!window.HazzardStudyPage)orderedArticles.sort((a,b)=>(a.articleItem??999)-(b.articleItem??999));
      const harrison=[...byId.values()].filter(c=>teaches(c)&&isHarrisonCard(c));
      const focus=requested&&teaches(requested)&&isHarrisonCard(requested)?requested:null;
      for(const card of [...orderedArticles,...harrison]){
        if(!teaches(card))continue;
        const isH=isHarrisonCard(card);
        const show=focus?card.id===focus.id:!isH;
        if(!show&&!quotes.some(q=>containsQuote(card,q)))continue;
        const part=isH||focus?'':card.topic||'';
        if(part&&wrap.dataset.part!==part){
          const label=document.createElement('p');label.className='law-lessons-part';label.dataset.readerMetadata='part';label.textContent=wrap.dataset.part=part;
          wrap.append(label);
        }
        appendLesson(card,true,show);
      }
      if(focus){
        copy.dataset.citationLesson='';
        const back=document.createElement('a');back.href=articleIndexURL();back.textContent='Required articles';back.dataset.readerMetadata='source';wrap.prepend(back);
      }else if(assignedHarrison.length)wrap.append(sourceIndex(assignedHarrison));
      delete wrap.dataset.part;
    }
    const nav=copy.querySelector('.chapter-nav');if(nav)nav.before(wrap);else copy.append(wrap);
    isolateLocators(copy);
    window.HazzardChapterContent?.wrapInlineCitations?.(wrap,{plain:'.law-lesson > ul > li'});
  }


  let harrisonIndex;
  async function searchHarrison(match) {
    if (!harrisonIndex) {
      const {cards} = await readingCards('harrison');
      harrisonIndex = cards.filter(c => isHarrisonCard(c) && teaches(c)).map(card => {
        const bullets = card.bullets.map(b => formatBulletPart(b.replace(/<[^>]+>/g, ''), true));
        // Listed under "Harrison lessons" with the one chapter label (HazzardChapterLabel, reader-app.js).
        return {title:HazzardChapterLabel(card.id, card.studyTitle || card.title), href:sourceURL(card.id, true),
           passages:[...new Set([card.studyTitle || card.title,card.title,...bullets])]};
      });
    }
    return harrisonIndex.flatMap(card => {
      const hits=card.passages.flatMap((text,i)=>{
        const heading=i===0,hit=match(text,heading);
        return hit?[{text,hit,heading}]:[];
      });
      const best=hits.find(row=>row.hit.exact)||hits.find(row=>!row.hit.partial)||hits[0];
      if(!best)return [];
      const url=new URL(card.href,location.href),{text,hit}=best,lo=Math.max(0,hit.at-65);
      url.hash='search-'+encodeURIComponent(JSON.stringify({q:hit.term,excerpt:text.slice(lo,hit.at+hit.length+100),offset:hit.at-lo,partial:hit.partial}));
      return [{...best,href:url.href}];
    });
  }

  return {readingCards, searchHarrison, decorate, questionLinks, questionLesson, isolateLocators, matchesClinicalText};
})();
