/* Source-cited study metadata; deliberately outside saved highlight/drill units. */
window.HazzardLawCards = (() => {
  let promise;
  // Keep parentheses, section signs, suffixes and subclauses in one LTR run.
  const subclause=/\((?:\d+|[\u05d0-\u05ea]{1,3})\)/.source;
  const section=/\d+[\u05d0-\u05ea]{0,3}/.source+'(?:'+subclause+')*';
  const sections=/\u00a7{1,2}[ \t]*/.source+section+'(?:'+/[ \t]*[,/–—-][ \t]*/.source+'(?:'+section+'|'+subclause+'))*';
  const locators=new RegExp('\\('+sections+'\\)|'+sections,'gu');
  const numberList=/\d+(?:[.\-–/]\d+)*(?:,\s*\d+(?:[.\-–/]\d+)*)*/u;
  const englishLocators=new RegExp(locators.source+'|'+numberList.source,'gu');
  function isolateLocators(root,pattern=locators){
    const walker=document.createTreeWalker(root,NodeFilter.SHOW_TEXT),nodes=[];
    while(walker.nextNode())if((pattern===englishLocators||walker.currentNode.data.includes('\u00a7'))&&!walker.currentNode.parentElement?.closest('bdi,script,style,textarea'))nodes.push(walker.currentNode);
    for(const node of nodes){
      const fragment=document.createDocumentFragment();let offset=0;
      for(const match of node.data.matchAll(pattern)){
        const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.textContent=match[0];
        fragment.append(node.data.slice(offset,match.index),bdi);offset=match.index+match[0].length;
      }
      if(offset){fragment.append(node.data.slice(offset));node.replaceWith(fragment);}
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
    parts.forEach((part,i)=>{
      if(!part)return;
      if(!(i%2)){node.append(document.createTextNode(part));return;}
      const run=document.createElement('bdi');run.dir='ltr';if(/[A-Za-z]/.test(part))run.lang='en';run.textContent=part;node.append(run);
    });
    if(rtl)HazzardChapterContent.formatHebrewReferences(node);
  }
  function read() {
    return promise ||= Promise.all(['data/law-cards.json','data/law-card-layout.json'].map(path=>fetch(path).then(response => {
      if (!response.ok) throw Error('Law cards unavailable. Reconnect and retry.');
      return response.json();
    }))).then(([data,layout])=>({...data,layout})).catch(error => { promise = null; throw error; });
  }
  const isHarrisonCard = card => card.id.startsWith('ima-harrison-') && card.id !== 'ima-harrison-22e';
  async function questionLinks(host, id, question, studyOnly = false) {
    try {
      const data = await read();
      if (host.dataset.bankId !== id || !host.querySelector('.mcq-result')) return;
      const citations = host.querySelector('.mcq-citations');
      const harrisonCards = data.cards.filter(card => teaches(card) && isHarrisonCard(card) && (card.id === question?.chapter || card.questions.some(q => q.id === id)));
      if (citations) for (const card of harrisonCards.filter(card => !harrisonCards.some(other => other.id === card.id + '-cited-pages'))) {
        if (citations.querySelector('[data-harrison-card="' + card.id + '"]')) continue;
        const line = document.createElement('p'); line.className = 'meta mcq-harrison-study'; line.dataset.harrisonCard = card.id;
        const link = document.createElement('a');
        link.href = '?chapter=laws&lawCard=' + encodeURIComponent(card.id) + '#law-card-' + encodeURIComponent(card.id);
        link.textContent = 'Study: ' + card.title;
        line.append(link); citations.append(line);
      }
      if (studyOnly || host.querySelector('.law-question-links,.mcq-source-text a[data-law-source]')) return;
      const links = document.createElement('div'); links.className = 'exam-evidence law-question-links';
      for (const card of [...data.cards, ...(data.articles?.cards || [])].filter(c => teaches(c) && !isHarrisonCard(c) && (c.imaItem || c.articleItem || c.citedInPastPapers || c.questions.some(q => q.id === id && q.showBasis)) && c.questions.some(q => q.id === id))) {
        const link = document.createElement('a'); link.dir = 'auto';
        link.href = '?chapter=laws&lawCard=' + encodeURIComponent(card.id) + '#law-card-' + encodeURIComponent(card.id);
        link.textContent = card.id.startsWith('valve-') ? 'Study: ' + card.title : (card.articleItem ? 'IMA article ' + card.articleItem : card.imaItem ? 'IMA ' + card.imaItem : 'Cited source') + ' · ' + card.title;
        const question=card.questions.find(q=>q.id===id);
        const base=citations?.querySelector('.mcq-source-text');
        if(base&&!card.articleItem&&!card.imaItem&&!card.id.startsWith('valve-')&&!base.querySelector('a')){
          link.dataset.lawSource=card.id;link.replaceChildren(...base.childNodes);base.append(link);
        }else{
          if(question.note&&!citations?.textContent.toLowerCase().includes(question.note.toLowerCase()))link.textContent+=' · '+question.note;
          links.append(link);
        }
      }
      if (links.childElementCount) (host.querySelector('.mcq-citations') || host).append(links);
    } catch { /* The question remains usable if optional card metadata is unavailable. */ }
  }
  function teaches(card){
    return !card.companionOf&&card.id!=='ima-harrison-22e'&&!/^not read/i.test(card.coverage||'')&&card.bullets?.some(t=>t.trim());
  }
  function sourceURL(id){return '?chapter=laws&lawCard='+encodeURIComponent(id)+'#law-card-'+encodeURIComponent(id);}
  const CLEAN_SOURCE_MAP={
    'gov-site-items/A_dying-patient-law_nevo-consolidated.htm':'חוק החולה הנוטה למות, תשס״ו-2005 (נוסח משולב, נבו)',
    'A_dying-patient-law_nevo-consolidated.htm':'חוק החולה הנוטה למות, תשס״ו-2005 (נוסח משולב, נבו)',
    'files_circulars_mr_mr20_2009.pdf':'חוזר מנהל הרפואה 20/2009',
    'files_circulars_mk_MK08_2018.pdf':'חוזר המנהל הכללי 08/2018',
    'israel-law-new/ng-0-2-1.pdf':'נוהל משרד הבריאות 0.2.1',
    'ng-0-2-1.pdf':'נוהל משרד הבריאות 0.2.1',
    'jamaneurology_dubois_2024_sc_240001_1733257847.6341.pdf':'Dubois et al., JAMA Neurology (2024)'
  };
  function cleanSourceTitle(text){
    let out=window.HazzardMCQ?.sourceTitle?HazzardMCQ.sourceTitle(text):String(text||'');
    for(const [raw,clean] of Object.entries(CLEAN_SOURCE_MAP))out=out.split(raw).join(clean);
    out=out.replace(/^(?:gov-site-items|israel-law-new|moh-circulars|articles|pdfs)\//i,'');
    return out;
  }
  const primaryDir=text=>/^[^A-Za-z\u05d0-\u05ea]*[\u05d0-\u05ea]/.test(String(text||''))?'rtl':'auto';
  function sourcesFor(card,layout){
    const details=document.createElement('details');details.className='law-sources';details.dataset.readerMetadata='source';
    const label=document.createElement('summary');label.textContent='Sources';details.append(label);
    for(const item of card.sources||[]){
      const docTitle=cleanSourceTitle(item.document),locText=item.locator?cleanSourceTitle(item.locator):'';
      const line=document.createElement('p');line.dir=primaryDir(docTitle);
      const wrap=item.url&&/^https?:\/\//i.test(item.url)?document.createElement('a'):document.createElement('span');
      if(wrap.tagName==='A')wrap.href=item.url;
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
    for(const text of [card.provenance,card.editionNotice,card.gap].filter(Boolean)){
      const cleaned=cleanSourceTitle(text);
      const p=document.createElement('p');p.dir=primaryDir(cleaned);cardText(p,cleaned,layout);isolateLocators(p);details.append(p);
    }
    for(const q of card.questions||[]){
      if(!q.showBasis&&!q.editionComparison)continue;
      const body=cleanSourceTitle([q.showBasis&&q.basis,q.editionComparison].filter(Boolean).join(' '));
      const p=document.createElement('p');p.dir=primaryDir(body);
      const qBdi=document.createElement('bdi');qBdi.dir='ltr';qBdi.textContent=HazzardEvidence.label(q);
      const bBdi=document.createElement('bdi');bBdi.dir=primaryDir(body);cardText(bBdi,body,layout);isolateLocators(bBdi);
      p.append(qBdi,' — ',bBdi);details.append(p);
    }
    return details.childElementCount>1?details:null;
  }
  function lesson(card,layout){
    const section=document.createElement('section');section.id='law-card-'+card.id;section.className='law-lesson';
    const heading=document.createElement('h2');cardText(heading,card.studyTitle||card.title,layout);section.append(heading);
    const list=document.createElement('ul');for(const text of new Set(card.bullets)){
      if(!text.trim())continue;
      const li=document.createElement('li');
      for(const part of text.split(/(<cite class="study-locator">[^<]+<\/cite>)/g)){
        if(!part)continue;
        if(part.startsWith('<cite class="study-locator">')){
          const note=document.createElement('cite');note.className='study-locator';
          const text=cleanSourceTitle(part.slice('<cite class="study-locator">'.length,-'</cite>'.length));
          note.dir=primaryDir(text);
          cardText(note,text,layout);isolateLocators(note);li.append(note);
        }else{cardText(li,part,layout);isolateLocators(li);}
      }
      list.append(li);
    }
    section.append(list);
    if(card.questions?.length){const asked=HazzardEvidence.askedBadge(card.questions.map(q=>[q.id,q]),card.title);asked.classList.remove('exam-links');section.append(asked);}
    const source=sourcesFor(card,layout);if(source)section.append(source);
    return section;
  }
  function sourceIndex(cards,selected){
    const details=document.createElement('details'),heading=document.createElement('summary');
    details.dataset.readerMetadata='source-index';details.className='law-source-index';heading.textContent='Clinical sources';details.append(heading);
    details.addEventListener('toggle',()=>{
      if(!details.open||details.childElementCount>1)return;
      const list=document.createElement('ul');
      for(const card of cards){
        if(card.id===selected)continue;
        const li=document.createElement('li'),a=document.createElement('a');a.href=sourceURL(card.id);a.textContent=card.studyTitle||card.title;li.append(a);list.append(li);
      }
      details.append(list);
    });
    return details;
  }
  async function decorate(copy,selected='',saved={}){
    if(copy.dataset.chapterId!=='laws'||copy.querySelector('.law-lessons'))return;
    const data=await read(),all=[...data.cards,...data.articles.cards],byId=new Map(all.map(c=>[c.id,c]));
    let requested=byId.get(selected);if(requested?.companionOf)requested=byId.get(requested.companionOf);
    const clinical=c=>isHarrisonCard(c)||!!c.articleItem||data.articles.cards.includes(c);
    const extra=all.filter(c=>teaches(c)&&clinical(c));
    const focus=requested&&teaches(requested)&&clinical(requested)?requested:null;
    const wrap=document.createElement('div');wrap.className='law-lessons';copy.dataset.lawSource=selected;
    const quotes=[...Object.values(saved?.ranges||{}),...Object.values(saved?.marks||{})].map(m=>m.text?.trim()).filter(Boolean);
    for(const card of all){
      if(!teaches(card))continue;
      const show=focus?card.id===focus.id:!clinical(card);
      if(!show&&!quotes.some(q=>card.bullets.some(t=>t.replace(/<\/?cite\b[^>]*>/g,'').includes(q))))continue;
      const section=lesson(card,data.layout);section.hidden=!show;
      for(const alias of all.filter(c=>c.companionOf===card.id)){const spot=document.createElement('span');spot.id='law-card-'+alias.id;spot.dataset.readerMetadata='alias';section.prepend(spot);}
      wrap.append(section);
    }
    if(focus){
      const back=document.createElement('a');back.href='?chapter=laws';back.textContent='Israeli law';back.dataset.readerMetadata='source';wrap.prepend(back);
    }else if(extra.length)wrap.append(sourceIndex(extra));
    const nav=copy.querySelector('.chapter-nav');if(nav)nav.before(wrap);else copy.append(wrap);
  }


  return {decorate, questionLinks, isolateLocators};
})();
