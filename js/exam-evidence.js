/* Citation metadata is separate from imported questions and answer stores. */
window.HazzardEvidence = (() => {
  let promise, referencePromise;
  function references() {
    return referencePromise ||= (window.HazzardEarlyFetch?.get('data/mcq/exam-references.json')||fetch('data/mcq/exam-references.json')).then(r=>{
      if (!r.ok) throw Error(HazzardHealth.trouble.examReferences);
      return r.json();
    }).catch(e=>{window.HazzardEarlyFetch?.delete('data/mcq/exam-references.json');referencePromise=null;throw e;});
  }
  let reading;
  function readerIndex(){
    if(reading)return reading;
    const path='data/reader-index.json';
    const request=window.HazzardEarlyFetch?.get(path)||fetch(path);
    window.HazzardEarlyFetch?.delete(path);
    return reading=request.then(r=>{if(!r.ok)throw Error(HazzardHealth.trouble.examReferences);return r.json();})
      .catch(e=>{reading=null;throw e;});
  }
  const chapters=new Map();
  function forChapter(id){
    const chapter=id==='articles'?id:String(id).replace(/s$/,'');
    if(!/^(?:\d+|law|articles)$/.test(chapter))return references();
    const path='data/reader-references/'+chapter+'.json';
    if(!chapters.has(chapter)){
      const request=window.HazzardEarlyFetch?.get(path)||fetch(path);
      window.HazzardEarlyFetch?.delete(path);
      chapters.set(chapter,request.then(r=>{if(!r.ok)throw Error(HazzardHealth.trouble.examReferences);return r.json();}).catch(()=>{chapters.delete(chapter);return references();}));
    }
    return chapters.get(chapter);
  }
  function load() {
    return promise ||= Promise.all([references(),HazzardQuestionData.catalog()]).then(([data,bank]) => {
      const all=bank;data.currentChapters={};
      for(const q of all){
        const chapter=HazzardMCQ.studyChapter(q);
        if(!q.retired&&chapter!=null)(data.currentChapters[String(chapter)]||=[]).push(q.id);
      }
      // A bibliography can cite two chapters or name one chapter and print a page in another.
      for(const [chapter, membership] of Object.entries(data.study)){
        data.currentChapters[chapter]=[...new Set([...(data.currentChapters[chapter]||[]),...membership.ids])];
      }
      return data;
    }).catch(e => { promise = null; throw e; });
  }
  const sittingLabel = sitting => {const [year,month]=sitting.split('-');const months={Jan:'January',Feb:'February',Mar:'March',Apr:'April',May:'May',Jun:'June',Jul:'July',Aug:'August',Sep:'September',Oct:'October',Nov:'November',Dec:'December'};return (months[month]?months[month]+' ':'')+year+(sitting.endsWith('-Basic')?' · Basic track':'');};
  const label = entry => sittingLabel(entry.sitting).replace(' · Basic track',' Basic') + ' Q' + entry.number;
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const sittingDate = sitting => Number(sitting.slice(0,4))*100+months.indexOf(sitting.split('-')[1])+1;
  // Numeric chapter practice follows current assignments; special collections keep their membership.
  function studyIds(data, chapter) {
    if (/^\d+$/.test(chapter)&&data.currentChapters)return data.currentChapters[chapter]||[];
    if (data.study[chapter]) return data.study[chapter].ids;
    // Read-only chapters share the same resolved/page-free chapter membership.
    return /^\d+$/.test(chapter) ? Object.entries(data.questions).filter(([,entry]) => ['resolved','title-8e','topic-8e'].includes(entry.status) && entry.chapters.includes(String(chapter))).map(([id]) => id) : [];
  }
  const questionURL = id => '?chapter=bank&q=' + encodeURIComponent(HazzardMCQ.currentId(id));
  function pageURL(page) {
    if (!page) return '';
    const chapter = page.readerChapter || page.chapter;
    if (!chapter) return '';
    const url = new URL(location.href);
    url.search = '';
    url.searchParams.set('chapter', chapter);
    url.searchParams.set('examBack', '1');
    url.hash = page.anchor || (page.page ? 'p' + page.page : '');
    return url.pathname + url.search + url.hash;
  }
  const rebuilt = new Set(['1','3','7','8','11','15','17','22','26','27','30','31','34','37','38','42','43','44','45','46','47','48','49','51','52','53','55','57','58','59','60','61','62','63','65','67','68','72','74','75','76','77','78','79','80','81','82','83','87','88','89','94','95','97','98','99','100','101','102','104','105','106']);
  const isRebuilt = chapter => rebuilt.has(String(chapter));
  async function addPassages(copy,chapter,data){
    data ||= await references();
    const wanted=new Map();
    for(const [id,entry] of Object.entries(data.questions)){
      for(const p of entry.pages){
        if(p.chapter!==chapter||!p.printedAnchorAlias||copy.querySelector('[id="'+p.printedAnchorAlias+'"]'))continue;
        const page=copy.querySelector('[id="p'+p.page+'"]');
        if(page){
          // Old shared links to a reclassified passage still open its published page.
          const alias=document.createElement('span');alias.id=p.printedAnchorAlias;
          alias.dataset.readerMetadata='exam';page.after(alias);
        }
      }
      for(const p of [...entry.pages,...(entry.supportPages||[])])if(String(p.chapter)===chapter&&p.passage&&p.anchor){
        // The full reader and the preview can wrap a printed-page break on
        // either side of the corresponding words. The exact quote determines
        // the location; both known page contexts are candidates.
        const locations=new Set([p.contextPage??p.page]);
        if(p.rangeText)locations.add(p.page);
        for(const location of locations){
          if(!wanted.has(location))wanted.set(location,[]);
          wanted.get(location).push({id,printed:entry.pages.includes(p),...p});
        }
      }
    }
    if(!wanted.size)return;
    function place(p,node,boundary){
      if(!HazzardChapterContent.isProseNode(node)||boundary&&!HazzardChapterContent.isProseNode(boundary.startContainer))return;
      if(copy.querySelector('[id="'+p.anchor+'"]'))return;
      const marker=document.createElement('span');
      marker.id=p.anchor;
      marker.className='exam-passage-target';
      if(p.printed){marker.dataset.examIds=p.id;marker.dataset.examReadPage=String(p.page);}
      else if(data.study[chapter]?.ids.includes(p.id)&&!data.questions[p.id].chapters.includes(chapter)){
        marker.dataset.practiceIds=p.id;
      }
      marker.dataset.readerMetadata='exam';
      if(boundary)boundary.insertNode(marker);
      else if(node.tagName==='IMG'||node.hasAttribute('data-table-image-alias'))node.before(marker);
      else node.prepend(marker);
    }
    function findRangeTextOffset(haystack,needle){
      const direct=haystack.indexOf(needle);
      if(direct>=0)return direct;
      const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
      const pattern=esc(needle).replace(/(°F|\blb\b|\boz\b|\bft\b|\bin\.?|\bmg\/dL\b|\bmm\s*Hg\b)/gi,'$1(?:\\s*[\\(\\[]\\s*[^\\)\\]]{1,28}[\\)\\]])?');
      if(pattern!==esc(needle)){
        const m=new RegExp(pattern).exec(haystack);
        if(m)return m.index;
      }
      return -1;
    }
    let active,step=0;
    for(const node of copy.querySelectorAll('a.pg,a[id^="p"],p,li,td,th,img,[data-table-image-alias],h2,h3,h4,h5,h6')){
      if(++step%100===0)await new Promise(r=>setTimeout(r,0));
      if(/^p\d+$/.test(node.id)||node.matches('a.pg')){
        active=wanted.get(Number(node.dataset.page||node.id.slice(1)));
        // The full reader joins paragraphs split by a printed page break.
        // A paragraph-start cue in the preview can start just after that break here.
        const block=active?.length&&node.closest('p,li,td,th');
        if(block){
          const after=document.createRange();
          after.selectNodeContents(block);after.setStartAfter(node);
          const rest=after.toString().trimStart();
          for(let i=active.length-1;i>=0;i--){
            const p=active[i];
            if(p.rangeText&&findRangeTextOffset(rest,p.rangeText)>=0){
              const ix=window.HazzardHighlighter.textIndex(block);
              let at=findRangeTextOffset(ix.s,p.rangeText);
              while(at>=0){
                const boundary=document.createRange();
                boundary.setStart(ix.nodes[at],ix.offs[at]);boundary.collapse(true);
                if(HazzardChapterContent.isProseNode(boundary.startContainer)&&boundary.compareBoundaryPoints(Range.START_TO_START,after)>=0){
                  place(p,block,boundary);active.splice(i,1);break;
                }
                const next=findRangeTextOffset(ix.s.slice(at+1),p.rangeText);
                at=next>=0?at+1+next:-1;
              }
              continue;
            }
            if(!p.rangeText&&!p.imageFile&&rest.startsWith(p.passage)){
              const boundary=after.cloneRange();boundary.collapse(true);
              place(p,block,boundary);active.splice(i,1);
            }
          }
        }
        continue;
      }
      if(!active?.length||node.closest('[data-reader-metadata]'))continue;
      const text=(node.tagName==='IMG'?(node.alt||''):node.textContent).replace(/\s+/g,' ').trim();
      // Some published cues begin with a heading that now has its own element.
      const heading=node.firstElementChild?.hasAttribute('data-exam-continues-heading')&&node.previousElementSibling;
      const headedText=heading&&/^H[2-6]$/.test(heading.tagName)?heading.textContent.trim()+' '+text:'';
      for(let index=active.length-1;index>=0;index--){
        const p=active[index];
        let boundary;
        if(p.imageFile){
          const file=node.dataset.tableImageAlias||(node.tagName==='IMG'&&(node.dataset.src||node.getAttribute('src')||'').split('/').pop());
          if(file!==p.imageFile)continue;
        }else if(p.rangeText){
          if(findRangeTextOffset(text,p.rangeText)<0)continue;
          // During reflow a printed page marker can sit inside a paragraph.
          // Land at the verified words on that page, also in the question preview.
          const indexed=window.HazzardHighlighter.textIndex(node),at=findRangeTextOffset(indexed.s,p.rangeText);
          if(at<0)continue;
          boundary=document.createRange();
          boundary.setStart(indexed.nodes[at],indexed.offs[at]);
          boundary.collapse(true);
        }else if(text!==p.passage&&!(p.passage.length>=90&&(text.startsWith(p.passage)||headedText.startsWith(p.passage))))continue;
        active.splice(index,1);
        place(p,node,boundary);
      }
    }
    for(const list of wanted.values()){
      for(const p of list){
        if(copy.querySelector('[id="'+CSS.escape(p.anchor)+'"]'))continue;
        const pg=copy.querySelector('[id="p'+p.page+'"]');
        if(pg&&HazzardChapterContent.isProseNode(pg)){
          const alias=document.createElement('span');
          alias.id=p.anchor;alias.className='exam-passage-target';
          if(p.printed){alias.dataset.examIds=p.id;alias.dataset.examReadPage=String(p.page);}
          alias.dataset.readerMetadata='exam';
          pg.after(alias);
        }
      }
    }
  }
  const badgeSources=new WeakMap();
  const askedLabel=(count,related=false)=>related?'Related questions \u00b7 '+count:'Asked \u00d7'+count;
  const askedDescription=(count,related=false)=>related?askedLabel(count,true):askedLabel(count)+' \u00b7 '+count+' exam question'+(count===1?'':'s');
  const badgeEntries=badge=>badgeSources.get(badge)?.entries;
  function askedBadge(entries,description,anchor,prefix='Asked',relations,pageInfo){
    const badge=document.createElement('span');badge.className='exam-evidence exam-links exam-count';
    badge.dataset.readerMetadata='exam';badge.dir='ltr';badge.lang='en';if(anchor)badge.id=anchor;
    const unique=[...new Map(entries).entries()].filter(([,entry])=>entry);
    const order=id=>!relations||relations.get(id).has('Direct citation')?0:relations.get(id).has('Related teaching')?1:2;
    unique.sort((a,b)=>order(a[0])-order(b[0])||sittingDate(b[1].sitting)-sittingDate(a[1].sitting)||a[1].sitting.localeCompare(b[1].sitting)||a[1].number-b[1].number);
    const toggle=document.createElement('button');toggle.type='button';toggle.className='exam-count-toggle';
    const pageLabel=pageInfo?.pages.map(n=>'p'+n).join(', ');
    const years=[...new Set(unique.map(([,entry])=>entry.sitting.slice(0,4)).filter(year=>/^20\d{2}$/.test(year)))].sort().reverse().join(', ');
    toggle.textContent=askedLabel(unique.length);
    toggle.title=years;
    toggle.setAttribute('aria-label',[askedDescription(unique.length),description,years].filter(Boolean).join(' · '));
    if(pageLabel)badge.dataset.printedPages=pageInfo.pages.join(' ');
    toggle.setAttribute('aria-expanded','false');
    const list=document.createElement('span');list.className='exam-count-list';list.hidden=true;
    const filters={};
    toggle.onclick=()=>{
      if(list.hidden){
        list.replaceChildren();
        if(pageInfo?.notes.length){
          const annotation=document.createElement('span');annotation.className='exam-reference-annotation';
          annotation.textContent='Page annotation: '+pageInfo.notes.join(' · ');list.append(annotation);
        }
        const links=document.createElement('span');
        function show(entries){
          links.replaceChildren();
          const categories=new Map();
          for(const [id,entry] of entries){
            const category=relations?[...relations.get(id)].sort().join(' · '):'';
            let section=categories.get(category);
            if(!section){
              const target=category?document.createElement('span'):links;
              if(category){
                target.className='exam-reference-group';
                const heading=document.createElement('strong');heading.className='exam-reference-type';
                heading.textContent=category;target.append(heading);links.append(target);
              }
              section={target,sittings:new Map()};categories.set(category,section);
            }
            let group=section.sittings.get(entry.sitting);
            if(!group){
              const row=document.createElement('span'),title=document.createElement('strong');
              row.className='asked-sitting';title.textContent=sittingLabel(entry.sitting);group=document.createElement('span');group.className='asked-question-links';
              row.append(title,group);section.target.append(row);section.sittings.set(entry.sitting,group);
            }
            const link=document.createElement('a');link.href=questionURL(id);link.textContent='Q'+entry.number;link.setAttribute('aria-label',label(entry));group.append(link);
          }
        }
        if(unique.length>1)list.append(HazzardMCQ.questionMenu(unique,entry=>entry[0],show,filters));
        else show(unique);
        list.append(links);
      }
      list.hidden=!list.hidden;toggle.setAttribute('aria-expanded',String(!list.hidden));
    };
    badge.append(toggle,list);
    badgeSources.set(badge,{entries:unique,description,prefix,relations,pageInfo});
    return badge;
  }
  function cloneTableControls(sourceTable,enlargedTable){
    const originals=sourceTable.querySelectorAll('.exam-count');
    enlargedTable.querySelectorAll('.exam-count').forEach((copy,index)=>{
      const original=originals[index],source=badgeSources.get(original);
      if(!source)return;
      const clone=askedBadge(source.entries,source.description,null,source.prefix,source.relations,source.pageInfo);
      if(original.id)clone.dataset.sourceAnchor=original.id;
      if(original.querySelector('.exam-count-toggle').getAttribute('aria-expanded')==='true')clone.querySelector('button').click();
      copy.replaceWith(clone);
    });
  }
  function bindExamReturnClick(copy){
    if(copy._examClickBound)return;
    copy._examClickBound=true;
    copy.addEventListener('click',event=>{
      const link=event.target.closest('.reading-asked,.exam-links a,.exam-count a,.section-practice a,.read-exam-attempt-link,.study-question-row a[href*="chapter=bank"],.chapter-exam-membership a');
      if(!link||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
      const group=link.closest('.reading-section-footer,.exam-links,.exam-count,.section-practice,.read-inline-question,.study-question-row,.chapter-exam-membership')||link,scroller=document.getElementById('readerScroll');
      const anchorId=group.id||group.closest('[id]')?.id||'';
      const url=new URL(location.href);if(anchorId)url.hash=anchorId;
      const offset=group.getBoundingClientRect().top-scroller.getBoundingClientRect().top;
      const expanded=group.querySelector('button[aria-expanded="true"]')!==null||Boolean(group.closest('details[open]'));
      HazzardScreenResume.keep({hazzardReaderY:scroller.scrollTop,examReturn:{anchor:anchorId,offset,expanded}},url);
    });
  }
  const EXAM_LIST_TRAILING='.chapter-nav,.study-flashcards,[data-study-flashcards],.memory-aids,.study-cram,.endcap,script,template';
  const examMembership=new WeakMap();
  function chapterExams(node){
    return examMembership.get(node.closest('[data-chapter-id]'));
  }
  // The chapter total belongs to the bibliography. A section may additionally
  // link to related papers (e.g. yearbooks) without making them citations.
  function registerExams(copy,chapter,data){
    const ordered=[...new Set(data.study[chapter]?.ids||studyIds(data,chapter))]
      .map(id=>[id,data.questions[id]]).filter(([,entry])=>entry)
      .sort((a,b)=>sittingDate(b[1].sitting)-sittingDate(a[1].sitting)||a[1].sitting.localeCompare(b[1].sitting)||a[1].number-b[1].number);
    const exams=new Map(ordered);
    examMembership.set(copy,exams);
    return exams;
  }
  function chapterCitationNotes(copy,exams,chapter){
    // Older front matter hard-coded counts or a negative citation claim.
    // The header owns the syllabus label. Keep the original units for anchors
    // and retain the separate reading assignment and exam links here.
    for(const paragraph of copy.querySelectorAll('.note > p')){
      const text=paragraph.textContent.trim();
      const claim=text.match(/^(?:(.*?P005-2026\))[.;] )?(?:not cited|cited) in the 20\d\d[-–]\d{2,4} past papers(?: \(Hazzard 7e, linked by chapter\))?\.$/i);
      const frontNote=window.HazzardChapterLabel?.syllabus?.(chapter)&&text.includes('P005-2026');
      if(!claim&&!frontNote)continue;
      const article=frontNote&&text.match(/separately assigns (.*)\.$/i);
      const years=[...new Set([...exams.values()].map(e=>e.sitting.slice(0,4)))];
      const status=years.length?'Linked exam questions \u00b7 '+exams.size+' ('+years.join(', ')+').':'No past paper cites this chapter.';
      const label=document.createElement('p');label.dataset.readerMetadata='exam';
      label.textContent=article?'The syllabus separately assigns '+article[1]+'.':status;
      paragraph.hidden=true;paragraph.after(label);
    }
  }
  function refreshExamList(copy,exams){
    copy.querySelector('.chapter-exam-membership')?.remove();
    const original=[...copy.querySelectorAll('p')].find(p=>/^(?:No past[- ]exam questions are (?:currently linked|mapped) to (?:this chapter|chapter \d+)|Past-exam questions linked to this chapter \(\d+\)|[A-Za-z]+ past-exam questions? (?:is|are) linked to this chapter\.?$)/i.test(p.textContent.trim()));
    const ordered=[...exams];
    const list=original?.nextElementSibling;
    const hasBareList=list?.tagName==='UL'&&!!list.querySelector('a[href*="q="]');
    if(!ordered.length){
      if(original&&!/^No past[- ]exam/i.test(original.textContent.trim())){
        original.hidden=true;
        if(hasBareList)list.hidden=true;
      }
      return;
    }
    const details=document.createElement('details'),summary=document.createElement('summary');
    details.id='chapter-exam-membership';
    details.dataset.readerMetadata='exam';
    details.className='chapter-exam-membership';
    details.dir='ltr';details.lang='en';
    summary.id='chapter-exam-membership-summary';
    details.append(summary);
    // One row per sitting (newest sitting first, Subspec before Basic): "June 2025: Q30, Q54"; each question keeps its own link.
    const items=document.createElement('ul');
    function show(entries){
      summary.textContent='Past-exam questions linked to this chapter ('+entries.length+')';
      items.replaceChildren();
      const rows=new Map();
      for(const [id,entry] of entries){
        let item=rows.get(entry.sitting);
        if(!item){item=document.createElement('li');item.append(label(entry).replace(/\s*Q\d+$/,'')+': ');rows.set(entry.sitting,item);items.append(item);}
        else item.append(', ');
        const link=document.createElement('a');
        link.href=questionURL(id);link.textContent='Q'+entry.number;link.setAttribute('aria-label',label(entry));item.append(link);
      }
    }
    if(ordered.length>1)details.append(HazzardMCQ.questionMenu(ordered,entry=>entry[0],show));
    else show(ordered);
    details.append(items);
    if(original){
      original.hidden=true;
      if(hasBareList)list.hidden=true;
      details.open=true;
      original.after(details);
      return;
    }
    const examHeading=[...copy.querySelectorAll(':scope > h2')].find(h=>/^(?:(?:\d{4}\s+)?exam questions?|past[- ](?:paper|exam) questions?)\b/i.test(h.textContent.trim()));
    if(examHeading){
      details.open=true;
      examHeading.after(details);
      return;
    }
    details.dataset.examListStandalone='1';
    const anchor=copy.querySelector(':scope > details.study-test')||copy.querySelector(':scope > h2#hams-8e')||[...copy.children].find(el=>el.matches(EXAM_LIST_TRAILING))||null;
    if(anchor)anchor.before(details);else copy.append(details);
  }
  async function decorate(copy, chapter) {
    copy._disposeEvidence?.();
    if(chapter==='laws'||chapter==='articles'){
      const key=chapter==='laws'?'law':chapter,data=await forChapter(key);
      if(data.study?.[key])registerExams(copy,key,data);
      return;
    }
    const sourceChapter=chapter.replace(/s$/,''), study=sourceChapter!==chapter, compact=isRebuilt(sourceChapter);
    if(!/^\d+$/.test(sourceChapter))return;
    const data=await forChapter(sourceChapter);
    const exams=registerExams(copy,sourceChapter,data);
    chapterCitationNotes(copy,exams,sourceChapter);
    if(study)refreshExamList(copy,exams);
    if(study&&HazzardStudyPage.structured(copy)){
      bindExamReturnClick(copy);
      return;
    }
    const byPage=new Map(), earlier=[], chapterOnly=[], related=[];
    if(!study){await addPassages(copy,sourceChapter,data);await new Promise(r=>setTimeout(r,0));}
    const memberIds=new Set(data.study[sourceChapter]?.ids||[]);
    const explicit=new Map();
    const annotated=new Set([...copy.querySelectorAll('[data-exam-ids]')].flatMap(node=>node.dataset.examIds.split(/\s+/)));
    for(const marker of copy.querySelectorAll('[data-exam-ids][data-exam-read-page]')){
      for(const id of marker.dataset.examIds.split(/\s+/)){
        if(!explicit.has(id))explicit.set(id,new Set());
        explicit.get(id).add(Number(marker.dataset.examReadPage));
      }
    }
    for(const [id,entry] of Object.entries(data.questions)){
      if(Number(entry.sitting.slice(0,4))<2023){
        if(memberIds.has(id)||entry.chapters.includes(sourceChapter))earlier.push([id,entry]);
        continue;
      }
      if(memberIds.has(id)&&!entry.chapters.includes(sourceChapter)&&!annotated.has(id))related.push([id,entry]);
      if(entry.chapters.includes(sourceChapter) && !entry.pages.some(p=>p.chapter===sourceChapter && p.available && !p.citationOnly))chapterOnly.push([id,entry]);
      if(entry.status!=='resolved')continue;
      for(const p of entry.pages){
        if((p.readerChapter||p.chapter)!==sourceChapter||!p.available||p.citationOnly||explicit.get(id)?.has(p.page))continue;
        if(!byPage.has(p.page))byPage.set(p.page,[]);
        byPage.get(p.page).push([id,entry]);
      }
    }
    const annotations=[], sections=[],spots=new Map();
    // Consecutive crops of the same numbered table are one printed object.
    // Individual table cells and unrelated prose blocks remain separate locations.
    const objectName=text=>{
      const match=/^\s*(table|fig(?:ure)?\.?)\s+(\d+[-–]\d+[a-z]?)(?![\w-])/i.exec(text||'');
      return match?(match[1].toLowerCase()==='table'?'Table ':'Figure ')+match[2].replace('–','-').toUpperCase():null;
    };
    function printedSpot(marker){
      const cell=marker.closest('td,th');
      if(cell)return {key:cell,block:cell,inside:true};
      const block=marker.closest('p,li,figcaption,h1,h2,h3,h4,h5,h6');
      const figure=marker.closest('figure')||block?.closest('figure');
      const image=marker.matches('img')?marker:figure?.querySelector('img')||block?.querySelector('img');
      const caption=block?.textContent.trim()||'';
      const isLabel=/^(?:table|fig(?:ure)?\.?)\s+\d+[-–]\d+[a-z]?(?:\s*(?:[■.—–:]|\(continued\)|reproduced as)|\s*$)/i.test(caption);
      const named=objectName(image?.alt)||objectName(figure?.querySelector('figcaption')?.textContent)||(isLabel&&objectName(caption));
      if(named){
        const anchor=figure||block||marker;
        return {key:named,block:anchor,inside:!figure&&!!block,name:named};
      }
      return {key:block||marker,block:block||marker,inside:!!block&&block!==marker};
    }
    function labelAt(marker,entries,description,anchor,prefix){
      if(!marker||!entries.length)return;
      const location=printedSpot(marker);
      let spot=spots.get(location.key);
      if(!spot){spot={...location,entries:new Map(),relations:new Map(),anchors:[],description};spots.set(location.key,spot);}
      spot.anchors.push(anchor);
      const relation=anchor==='asked-chapter'?'Earlier chapter assignment':prefix==='Cited'?'Chapter citation, no exact passage':prefix==='Related exam'?'Related teaching':'Direct citation';
      for(const [id,entry] of entries){
        spot.entries.set(id,entry);
        if(!spot.relations.has(id))spot.relations.set(id,new Set());
        spot.relations.get(id).add(relation);
      }
    }
    function integratePageMarkers(){
      const byBlock=new Map();
      for(const spot of spots.values())if(spot.inside)byBlock.set(spot.block,spot);
      const exam2026=new Map(Object.entries(data.questions)
        .filter(([,q])=>q.sitting==='2026-Jun')
        .map(pair=>[pair[1].number,pair]));
      const teachingByPage=new Map();
      for(const question of copy.querySelectorAll('.read-inline-question[data-printed-page]')){
        const page=question.dataset.printedPage;
        if(!teachingByPage.has(page))teachingByPage.set(page,[]);
        teachingByPage.get(page).push(question);
      }
      for(const marker of copy.querySelectorAll('a.pg[data-page]')){
        const block=marker.closest('p,li,td,th,figcaption,h1,h2,h3,h4,h5,h6');
        if(!block)continue;
        let spot=byBlock.get(block);
        const page=marker.dataset.page,literal=marker.dataset.examAnnotation||'';
        const teaching=teachingByPage.get(page)||[];
        const numbers=[...new Set([...Array.from(literal.matchAll(/\bQ(\d+)\b/g),m=>Number(m[1])),...teaching.map(q=>Number(q.dataset.examNumber))])];
        const cited=numbers.map(n=>exam2026.get(n));
        // Keep the original annotated marker if a future source cannot be mapped.
        if(literal&&(!numbers.length||cited.some(pair=>!pair)))continue;
        if(!spot&&cited.length){
          spot={block,inside:true,entries:new Map(),relations:new Map(),anchors:['page-exams-'+page],description:'Exam questions for this printed page'};
          spots.set(marker,spot);byBlock.set(block,spot);
        }
        if(!spot)continue;
        const info=spot.pageInfo||={pages:[],notes:[]};
        if(!info.pages.includes(page))info.pages.push(page);
        if(teaching.length)(spot.teaching||=[]).push(...teaching);
        if(literal&&/\bTable\b|\bFig(?:ure)?\b|\d\s*[-–]\s*\d/i.test(literal))info.notes.push(literal.slice(1,-1));
        for(const [id,entry] of cited){
          spot.entries.set(id,entry);
          if(!spot.relations.has(id))spot.relations.set(id,new Set());
          const direct=entry.pages.some(p=>String(p.readerChapter||p.chapter)===sourceChapter&&String(p.page)===page&&p.available&&!p.citationOnly);
          spot.relations.get(id).add(direct?'Direct citation':'Printed page annotation');
        }
        marker.classList.add('pg-integrated');
      }
    }
    function renderSpots(){
      if(!study)integratePageMarkers();
      for(const spot of spots.values()){
        const description=spot.name||(spot.anchors.length===1?spot.description:/chapter$/.test(spot.anchors[0])?'chapter references':'exam references for this passage');
        const badge=askedBadge([...spot.entries],description,spot.anchors[0],'Asked',spot.relations,spot.pageInfo);
        if(spot.teaching){
          for(const question of spot.teaching){
            if(!question.querySelector('.read-exam-attempt-link')){
              const match=[...spot.entries].find(([,e])=>e.sitting==='2026-Jun'&&String(e.number)===question.dataset.examNumber);
              if(match){
                const attempt=document.createElement('a');attempt.className='read-exam-attempt-link';attempt.dataset.readerMetadata='exam-attempt';
                attempt.href=questionURL(match[0]);attempt.textContent='Attempt question ›';
                const keyReveal=question.querySelector('.read-exam-key-reveal');
                if(keyReveal)keyReveal.before(attempt);else question.append(attempt);
              }
            }
          }
        }
        if(spot.name)badge.dataset.printedObject=spot.name;
        for(const id of spot.anchors.slice(1)){
          const alias=document.createElement('span');alias.id=id;alias.setAttribute('aria-hidden','true');
          alias.className='exam-location-alias';badge.prepend(alias);
        }
        if(spot.inside)spot.block.append(badge);else spot.block.after(badge);
        if(compact&&!study)annotations.push({element:badge,ids:[...spot.entries.keys()]});
      }
    }
    if(earlier.length)labelAt(copy.querySelector('h1'),earlier,'Asked in this chapter','asked-chapter');
    if(chapterOnly.length)labelAt(copy.querySelector('h1'),chapterOnly,'Chapter reference without a matching printed passage','cited-chapter','Cited');
    if(related.length)labelAt(copy.querySelector('h1'),related,'Exam questions related by topic; their bibliography is shown with the question','related-exams','Related exam');
    bindExamReturnClick(copy);
    if(study&&!compact){
      // Older Study notes cite their pages inline. Attach links to the first
      // matching passage and keep the original sentence/highlight units intact.
      const seen=new Set();
      for(const paragraph of copy.querySelectorAll('p,li')){
        if(paragraph.closest('[data-reader-metadata]')||!byPage.size)continue;
        const picked=new Map();
        for(const ref of paragraph.textContent.matchAll(new RegExp(String.raw`\b(?:pp?|pages?)\.?\s*(`+HazzardChapterContent.PAGE_LIST+')','giu'))){
          for(const span of ref[1].split(',')){
            const [first,last=first]=span.trim().split(/\s*[-–—−]\s*/).map(Number);
            for(const [page,entries] of byPage){
              if(page<first||page>last||seen.has(page))continue;
              seen.add(page);
              for(const [id,entry] of entries)picked.set(id,entry);
            }
          }
        }
        if(picked.size)labelAt(paragraph,[...picked],'Exam questions citing this passage','study-exam-'+seen.size);
      }
      const remaining=new Map();
      for(const [page,entries] of byPage)if(!seen.has(page))for(const [id,entry] of entries)remaining.set(id,entry);
      if(remaining.size)labelAt(copy.querySelector('h1'),[...remaining],'Exam questions on pages outside these notes','study-exam-other');
      renderSpots();
      return;
    }
    const teachingTargets=new Map();
    if(!study){
      for(const [id,entry] of Object.entries(data.questions)){
        for(const p of [...(entry.supportPages||[]),...(entry.relatedTeaching||[])]){
          if(String(p.readerChapter||p.chapter)!==sourceChapter||p.available===false)continue;
          const anchor=p.anchor||'p'+p.page;
          if(!teachingTargets.has(anchor))teachingTargets.set(anchor,new Set());
          teachingTargets.get(anchor).add(id);
        }
      }
    }
    let section,serial=0,markerStep=0;
    const markers=study?'h2,[data-exam-ids],[data-practice-ids]':'a.pg,a[id^="p"],[data-exam-ids],[data-practice-ids]';
    for(const marker of copy.querySelectorAll(markers)){
      if(++markerStep%120===0)await new Promise(r=>setTimeout(r,0));
      if(marker.tagName==='H2'){
        if(section)section.end=marker;
        section={ids:new Set(),end:null};
        sections.push(section);
        continue;
      }
      const page=Number(marker.dataset.page||(/^p\d+$/.test(marker.id)?marker.id.slice(1):0));
      const entries=page ? byPage.get(page)||[] : (marker.dataset.examIds||'').split(/\s+/).filter(id=>data.questions[id]).map(id=>[id,data.questions[id]]);
      const practice=(marker.dataset.practiceIds||'').split(/\s+/).filter(id=>data.questions[id]);
      if(section)for(const id of [...entries.map(([id])=>id),...practice])section.ids.add(id);
      const relatedHere=practice.filter(id=>{
        const entry=data.questions[id];
        if(Number(entry.sitting.slice(0,4))<2023)return false;
        if(entry.chapters.includes(sourceChapter)){
          // A bibliography can name the right chapter but only give unrelated pages.
          // Label a separate teaching passage when its marked page matches the verified support.
          const cited=entry.pages.filter(p=>String(p.readerChapter||p.chapter)===sourceChapter);
          const teachingPage=Number(marker.dataset.examReadPage);
          return cited.length>0&&cited.every(p=>p.citationOnly)&&entry.supportPages?.some(p=>
            String(p.readerChapter||p.chapter)===sourceChapter&&p.page===teachingPage&&p.available);
        }
        return memberIds.has(id)||entry.relatedTeaching?.some(target=>String(target.chapter)===sourceChapter);
      });
      if(page && entries.length)marker.classList.add('exam-page-marker');
      const asked=[],companions=new Set(relatedHere);
      for(const [id,entry] of entries){
        if(Number(entry.sitting.slice(0,4))<2023)continue;
        const printed=page||Number(marker.dataset.examReadPage);
        if(entry.pages.some(p=>p.available&&!p.citationOnly&&String(p.readerChapter||p.chapter)===sourceChapter&&(!printed||p.page===printed))){
          asked.push([id,entry]);
        }else companions.add(id);
      }
      for(const id of teachingTargets.get(marker.id)||[])companions.add(id);
      teachingTargets.delete(marker.id);
      labelAt(marker,asked,page?'Asked here, page '+page:'Exam questions on this passage','asked-at-'+(++serial));
      if(companions.size)labelAt(marker,[...companions].map(id=>[id,data.questions[id]]),'Related exam questions on this teaching passage','related-at-'+serial,'Related exam');
    }
    for(const [anchor,ids] of teachingTargets){
      const marker=copy.querySelector('[id="'+CSS.escape(anchor)+'"]');
      labelAt(marker,[...ids].map(id=>[id,data.questions[id]]),'Related exam questions on this teaching passage','related-source-'+anchor,'Related exam');
    }
    renderSpots();
    if(!compact)return;
    const counts=[];
    for(const {ids,end} of sections){
      if(!ids.size)continue;
      const line=document.createElement('p'),link=document.createElement('a'),status=document.createElement('span');
      line.dataset.readerMetadata='exam';line.className='section-practice';
      line.id='practice-section-'+(counts.length+1);
      link.href=HazzardMCQ.setURL([...ids])+'&sectionPractice=1';
      link.textContent='Practice the '+ids.size+' exam question'+(ids.size===1?'':'s')+' on this section';
      line.append(link,status);
      if(end)end.before(line);else copy.append(line);
      counts.push({element:status,ids:[...ids]});
    }
    const accepted=data.accepted||Object.fromEntries((await HazzardStudyHome.reviewContext([],false)).catalog.map(q=>[q.id,q.accepted]));
    const controller=new AbortController(),{signal}=controller;
    copy._disposeEvidence=()=>controller.abort();
    function refresh(){
      if(!copy.isConnected&&!copy._cachedInReader&&!copy._mounting){controller.abort();return;}
      let answers;
      try{answers=HazzardMCQ.currentAnswers(HazzardMCQ.rawValue(HazzardMCQ.KEY,HazzardMCQ.validStore,()=>({version:1,answers:{}})).answers);}catch{}
      function record(ids){
        let answered=0,missed=0;
        for(const id of ids){
          const keys=accepted[id];
          if(!keys)continue;
          const a=HazzardChanged.priorAnswer({id,accepted:keys},answers?.[id]);
          if(a?.checked){
            answered++;
            if(!keys.includes(a.selected))missed++;
          }
        }
        return {answered,missed};
      }
      for(const c of counts){
        const r=record(c.ids);
        c.element.textContent=answers?' · '+r.answered+' answered · '+r.missed+' missed':' · '+HazzardHealth.trouble.emptyHistory;
      }
      for(const item of annotations){
        const missed=record(item.ids).missed;
        if(!missed){item.mark?.remove();item.mark=null;continue;}
        if(!item.mark){
          item.mark=document.createElement('small');item.mark.className='exam-missed';item.mark.dataset.readerMetadata='exam';
        }
        if(item.element.nextSibling!==item.mark)item.element.after(item.mark);
        item.mark.textContent='missed';item.mark.title=missed+' linked question'+(missed===1?'':'s')+' answered incorrectly';
      }
    }
    refresh();addEventListener('pageshow',refresh,{signal});
    addEventListener('storage',e=>{if(!e.key||e.key===HazzardMCQ.KEY)refresh();},{signal});
    addEventListener('hazzard-saved-change',refresh,{signal});
    document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();},{signal});
  }
  // Share the existing controls row. Reparent the same button if the
  // sections outline takes the place of the phone's Sections strip.
  function backControl(host) {
    let control=document.querySelector('.exam-return');
    if(new URL(location.href).searchParams.get('examBack')!=='1'||!new URL(location.href).searchParams.has('chapter')){
      control?.remove();return;
    }
    if(!control){
      control=document.createElement('span');control.className='exam-return';
      const button=document.createElement('button');
      button.type='button';button.textContent='Back to question';
      button.onclick=()=>{if(window.HazzardRouter?.canBack?.())HazzardRouter.back();else history.back();};
      control.append(button);
    }
    if(control.parentElement!==host)host.append(control);
  }
  const NON_HAZZARD_SOURCE_RE=/\b(?:Harrison|Beers|NEJM|N\s+Engl\s+J\s+Med|Lancet|JAMA|Blood|Haematologica|BMJ|FDA|AGS|ATS|ASRA|NICE|WHS|WHO|AHA|ESC|GOLD|KDIGO|NPIAP|USPSTF|ASCO|ESPEN|Brookdale|VasCog|ADA|CDC|ACR|EULAR|Endocrine\s+Society|Warden|JAMDA|Stroke\s+Rehab|DSM-5|STEP-HFpEF|Choosing\s+Wisely|IDSA|ACG|AAN|APA|AUA|MASCC|AHRQ|EAU)\b|\u05d7\u05d5\u05e7|\u05d7\u05d5\u05d6\u05e8|\u05e0\u05d5\u05d4\u05dc|\u05de\u05e9\u05e8\u05d3\s+\u05d4\u05d1\u05e8\u05d9\u05d0\u05d5\u05ea/i;
  const HAZZARD_CONTINUATION_RE=/^(?:and\s+|also\s+)?(?:pp?\.?\s*\d|pages?\s*\d|ch(?:apter)?\.?\s*\d|tables?\s+\d+[-–]\d+|fig(?:ure)?s?\.?\s*\d+[-–]\d+|\u05e2\u05de[\u05f3']?\s*\d|\u05e4\u05e8\u05e7\s*\d)/i;
  const HAZZARD_HEAD_RE=/(?:\bHazzard(?:['’]s\s+Geriatric\s+Medicine\s+and\s+Gerontology)?(?:\s*,?\s*(?:8e|8th\s*ed\.?|7e|7th\s*ed\.?))?|\u05d4\u05d6\u05d0\u05e8\u05d3(?:\s*,?\s*\u05de\u05d4\u05d3\u05d5\u05e8\u05d4\s*\d+)?|\u05d4\u05d0\u05d6\u05d0\u05e8\u05d3(?:\s*,?\s*\u05de\u05d4\u05d3\u05d5\u05e8\u05d4\s*\d+)?)/i;
  // Historical exam-list locators remain printable but have no destination in the 8e reader.
  const oldEditionAside=/\([^()]*(?:\b7(?:e|th)\b|\u05de\u05d4\u05d3\u05d5\u05e8\u05d4\s*7\b)[^()]*\)/giu;
  function priorEditionAsides(text){return [...text.matchAll(oldEditionAside)];}
  function splitReferenceClausesWithSpans(rest,baseOffset=0){
    const parts=[];let start=0;
    const cut=(end,next)=>{parts.push({start:baseOffset+start,end:baseOffset+end,text:rest.slice(start,end)});start=next;};
    for(let i=0;i<rest.length;i++){
      const ch=rest[i];
      if(ch===';'||ch==='\u00b7'){cut(i,i+1);continue;}
      // A named work can follow a locator with "and" or just a comma.
      // Keep joined book locators and plain section titles in the same span.
      if((ch===','||ch===' ')&&/\d[a-z]?$/i.test(rest.slice(start,i))){
        const join=rest.slice(i).match(/^(?:,\s*(?:and\s+)?|\s+and\s+)(?=\p{Lu}|\d+[-\u2013]?\p{L})/u);
        if(join){
          const next=rest.slice(i+join[0].length);
          const bookPart=/^(?:Hazzard|Ch(?:apter)?s?|Tables?|Fig(?:ure)?s?|Box(?:es)?|Sections?|pp?|Pages?|Printed|AccessMedicine)\b/i;
          if(!bookPart.test(next)&&(join[0].includes('and')||/\b(?:PDF|et al\.|(?:19|20)\d{2}\b)/i.test(next.split(/[;\u00b7]/u,1)[0]))){
            cut(i,i+join[0].length);i=start-1;continue;
          }
        }
      }
      if(ch===','&&i+1<rest.length&&/^\s+\u05d5?(?:\u05d7\u05d5\u05e7|\u05d7\u05d5\u05d6\u05e8|\u05e0\u05d5\u05d4\u05dc)(?=\s|$)/.test(rest.slice(i+1))){
        cut(i,i+1);continue;
      }
      if(ch==='.'&&i+1<rest.length&&/\s/.test(rest[i+1])){
        const after=rest.slice(i+1).replace(/^\s+/,'');
        if(!/^[A-Z0-9\u05d0-\u05ea]/.test(after))continue;
        const prevWord=(rest.slice(start,i).match(/([A-Za-z.]+)$/)?.[1]||'').toLowerCase();
        if(['p','pp','ch','fig','ed','al','vs','no','dr','st'].includes(prevWord))continue;
        cut(i+1,i+1);
      }
    }
    cut(rest.length,rest.length);
    return parts;
  }
  function splitReferenceLine(text){
    const raw=String(text||'');
    const lm=raw.match(/^((?:Reference|\u05d0\u05e1\u05de\u05db\u05ea\u05d0)\s*\u00b7\s*)([^\n]+)/u);
    if(!lm)return null;
    const prefixLen=lm[1].length,line=lm[2];
    const hMatch=line.match(HAZZARD_HEAD_RE);
    if(!hMatch||/(?:7e|7th|\u05de\u05d4\u05d3\u05d5\u05e8\u05d4\s*7)/i.test(hMatch[0]))return null;
    const segs=splitReferenceClausesWithSpans(line.slice(hMatch.index+hMatch[0].length),hMatch.index+hMatch[0].length);
    let endIdx=hMatch.index+hMatch[0].length;
    for(let i=0;i<segs.length;i++){
      const part=segs[i].text.trim();
      if(i===0){endIdx=segs[i].end;continue;}
      if(HAZZARD_CONTINUATION_RE.test(part)&&!NON_HAZZARD_SOURCE_RE.test(part))endIdx=segs[i].end;
      else break;
    }
    const start=prefixLen+hMatch.index;
    let end=prefixLen+endIdx;
    const aside=priorEditionAsides(raw.slice(start,end))[0];
    if(aside)end=start+aside.index;
    while(end>start&&/\s/.test(raw[end-1]))end--;
    const beforeBody=raw.slice(prefixLen,start).trim();
    const afterBody=raw.slice(end).replace(/^[\s.;,\u00b7]+|[\s.;,\u00b7]+$/g,'');
    return {start,end,before:raw.slice(0,start),hazzard:raw.slice(start,end),after:raw.slice(end),isMixed:Boolean(beforeBody||afterBody)};
  }
  function linkifyReferenceParagraph(refPara,refHref){
    if(!refPara||!refHref)return null;
    const existing=refPara.querySelector('a.mcq-ref-link');
    if(existing){existing.href=refHref;return existing;}
    const split=splitReferenceLine(refPara.textContent);
    const link=document.createElement('a');
    link.className='mcq-ref-link';
    link.setAttribute('data-standalone-link','');
    link.href=refHref;
    const linkText=document.createElement('span');
    linkText.className='mcq-ref-link-text';
    if(!split||!split.isMixed){
      linkText.append(...refPara.childNodes);
      link.append(linkText);
      refPara.prepend(link);
    }else{
      link.classList.add('mcq-ref-link-inline');
      const beforeFrag=document.createDocumentFragment(),midFrag=document.createDocumentFragment(),afterFrag=document.createDocumentFragment();
      let pos=0;
      const partition=(node,bTarget,mTarget,aTarget)=>{
        if(node.nodeType===Node.TEXT_NODE){
          const txt=node.data,nStart=pos,nEnd=pos+txt.length;
          pos=nEnd;
          if(nEnd<=split.start){bTarget.append(document.createTextNode(txt));return;}
          if(nStart>=split.end){aTarget.append(document.createTextNode(txt));return;}
          if(nStart<split.start)bTarget.append(document.createTextNode(txt.slice(0,split.start-nStart)));
          const mA=Math.max(0,split.start-nStart),mB=Math.min(txt.length,split.end-nStart);
          if(mB>mA)mTarget.append(document.createTextNode(txt.slice(mA,mB)));
          if(nEnd>split.end)aTarget.append(document.createTextNode(txt.slice(split.end-nStart)));
          return;
        }
        if(node.nodeType===Node.ELEMENT_NODE){
          const bClone=node.cloneNode(false),mClone=node.cloneNode(false),aClone=node.cloneNode(false);
          for(const child of [...node.childNodes])partition(child,bClone,mClone,aClone);
          if(bClone.childNodes.length)bTarget.append(bClone);
          if(mClone.childNodes.length)mTarget.append(mClone);
          if(aClone.childNodes.length)aTarget.append(aClone);
        }
      };
      for(const child of [...refPara.childNodes])partition(child,beforeFrag,midFrag,afterFrag);
      linkText.append(midFrag);
      link.append(linkText);
      const lineSpan=document.createElement('span');
      lineSpan.className='mcq-ref-line';
      lineSpan.append(beforeFrag,link,afterFrag);
      refPara.replaceChildren(lineSpan);
    }
    return link;
  }
  function parseHazzardReference(text,tocChapters=[]){
    const raw=String(text||'');
    const lineMatch=raw.match(/^(?:Reference|\u05d0\u05e1\u05de\u05db\u05ea\u05d0)\s*\u00b7\s*([^\n]+)/mu);
    const line=(lineMatch?lineMatch[1]:raw).replace(oldEditionAside,' ');
    const hMatch=line.match(HAZZARD_HEAD_RE);
    if(!hMatch)return null;
    if(/(?:7e|7th|\u05de\u05d4\u05d3\u05d5\u05e8\u05d4\s*7)/i.test(hMatch[0]))return null;
    const segments=splitReferenceClausesWithSpans(line.slice(hMatch.index+hMatch[0].length));
    const kept=[];
    for(let i=0;i<segments.length;i++){
      const part=segments[i].text.trim();
      if(i===0){kept.push(part);continue;}
      // The sitting's "(exam ref: AGS ...)" aside names the exam list, not the clause's source.
      if(HAZZARD_CONTINUATION_RE.test(part)&&!NON_HAZZARD_SOURCE_RE.test(part.replace(/\(exam ref:[^()]*\)/giu,' ')))kept.push(part);
      else break;
    }
    const clause=kept.join(' ; ');
    const objects=[];
    const objRe=/(?:Tables?|Fig(?:ure)?s?\.?)\s+(\d{1,3}[-–]\d+[a-z]?(?:\s*(?:,|and|&)\s*\d{1,3}[-–]\d+[a-z]?)*)/gi;
    for(const m of clause.matchAll(objRe)){
      const kind=/^t/i.test(m[0])?'table':'figure';
      for(const item of m[1].matchAll(/(\d{1,3})[-–](\d+[a-z]?)/gi)){
        const chNum=Number(item[1]);
        if(chNum<1||chNum>108)continue;
        const ch=String(chNum),num=item[2].toLowerCase();
        objects.push({kind,chapter:ch,num,key:kind+'-'+ch+'-'+num,anchor:'book-'+kind+'-'+ch+'-'+num});
      }
    }
    const stripped=clause.replace(/\b(?:Tables?|Fig(?:ure)?s?\.?|Box|Ch(?:apter)?\.?|\u05e4\u05e8\u05e7|\u05d8\u05d1\u05dc\u05d4|\u05d0\u05d9\u05d5\u05e8)\s*\d+(?:\s*[-–]\s*\d+[a-z]?)?(?:\s*(?:,|and|&)\s*\d+(?:\s*[-–]\s*\d+[a-z]?))*/gi,' ');
    const ranges=[],pageSet=new Set();
    // Both sides of "and" require complete page numbers. A digit in a tool name belongs to that name.
    const pages=HazzardChapterContent.PAGE_LIST;
    const pageListRe=new RegExp(String.raw`(?:\bpp?\.?\s*(?=\d)|\bpages?\s+(?=\d)|\u05e2\u05de[\u05f3']?\s*(?=\d)|\u05e2\u05de\u05d5\u05d3(?:\u05d9\u05dd)?\s+(?=\d))(${pages}(?:\s+and\s+${pages})?)`,'giu');
    const chapterFor=p=>{const entry=tocChapters.find(c=>Number(c.start)<=p&&p<=Number(c.end));return entry?String(entry.chapter):null;};
    // AccessMedicine numbers restart in every chapter PDF. Only a separately identified printed page
    // can index the reader. Keep the named chapters and objects even when there is no printed page.
    const chapterPDF=/\bAccessMedicine\b/i.test(clause);
    for(const m of stripped.matchAll(pageListRe)){
      const prefix=stripped.slice(0,m.index);
      if(/\bPDF\s*$/i.test(prefix)||chapterPDF&&!/\bprinted\s*$/i.test(prefix))continue;
      for(const seg of m[1].split(/,|\band\b/i)){
        const ds=[...seg.matchAll(/\d+/g)].map(x=>Number(x[0]));
        if(!ds.length)continue;
        const a=ds[0],b=ds.length>1?ds[1]:a;
        if(a<1||a>1740||b<a||b>1740||b-a>50)continue;
        const ch=chapterFor(a);
        ranges.push({start:a,end:b,chapter:ch});
        for(let p=a;p<=b;p++)pageSet.add(p);
      }
    }
    const chapters=[...new Set([...clause.matchAll(/(?:\bCh(?:apter)?\.?\s*|\u05e4\u05e8\u05e7\s*)(\d{1,3})\b/gi)]
      .map(m=>Number(m[1])).filter(n=>n>=1&&n<=108).map(String))];
    const explicitChapter=chapters[0]||null;
    const firstRange=ranges[0]||null;
    const firstPage=firstRange?firstRange.start:0;
    const firstChapter=firstRange?.chapter||objects[0]?.chapter||explicitChapter||null;
    if(!ranges.length&&!objects.length&&!explicitChapter)return null;
    return {ranges,pageSet,objects,explicitChapter,firstPage,firstChapter,pdfChapters:chapterPDF?chapters:[]};
  }
  // A Harrison card opens as its own lesson, so its route names the card as well as the anchor.
  function teachingURL(t){
    const lesson=/^law-card-(ima-harrison-.+)$/.exec(t.anchor)?.[1];
    return '?chapter='+encodeURIComponent(t.chapter)+(lesson?'&lawCard='+encodeURIComponent(lesson):'')+'&examBack=1#'+encodeURIComponent(t.anchor);
  }
  function resolveReferenceTarget(q,ref,tocChapters=[],practiceFallback=null){
    const parsed=parseHazzardReference(q?.explanation||'',tocChapters)||practiceFallback?.support||null;
    const hasNonHazzardRefLine=!parsed&&/^(?:Reference|\u05d0\u05e1\u05de\u05db\u05ea\u05d0)\s*\u00b7\s*/mu.test(q?.explanation||'');
    // Retain the exam bibliography verbatim, but never turn a known
    // citation-only page into a primary or additional reading destination.
    const pages=(ref?.pages||[]).filter(p=>!p.citationOnly);
    const mkPageHref=p=>pageURL(p);
    const findIn=(list,pred)=>list?.find(p=>p.available&&pred(p))||null;
    // A related lesson can quote a Ministry circular or a yearbook. Only a
    // printed page inside this book chapter can replace its generic page link.
    const teaching=(ref?.relatedTeaching||[]).map(t=>{
      const printed=tocChapters.some(c=>String(c.chapter)===String(t.chapter)&&c.start<=t.page&&t.page<=c.end);
      return {...t,available:true,page:printed?Number(t.page):0};
    });
    const verifiedOn=pNum=>findIn(pages,p=>p.page===pNum)||findIn(ref?.supportPages,p=>p.page===pNum)
      ||findIn(teaching,p=>p.page===pNum);
    const verifiedInRange=(a,b)=>verifiedOn(a)||findIn(pages,p=>p.page>=a&&p.page<=b)||findIn(ref?.supportPages,p=>p.page>=a&&p.page<=b);
    let readHref='',readChapter='',readPage=0,readAnchor='',readLabel='',isBookPage=false,isChapterOnly=false,hasRelatedTeaching=false;
    const extraReadLinks=[],seenHref=new Set(),seenPage=new Set();
    const pushExtra=(href,label,kind,page=0)=>{
      if(!href||href===readHref||seenHref.has(href))return;
      seenHref.add(href);
      extraReadLinks.push({href,label,kind,page});
    };
    if(parsed?.ranges.length){
      // A checked practice locator or an anchored teaching passage identifies the deciding page.
      const inCitation=p=>parsed.pageSet.has(p.page);
      const preferred=(practiceFallback&&!practiceFallback.chapterStart&&inCitation(practiceFallback)?practiceFallback:null)
        ||findIn(pages,p=>p.rangeText&&String(p.chapter)===String(q.chapter)&&inCitation(p))
        ||findIn(pages,p=>p.passage&&inCitation(p))
        ||findIn(ref?.supportPages,inCitation);
      const r0=parsed.ranges[0];
      const matched=preferred?(verifiedOn(preferred.page)||preferred):verifiedInRange(r0.start,r0.end);
      if(matched){
        readChapter=String(matched.readerChapter||matched.chapter);
        readPage=matched.page;
        readAnchor=matched.anchor||('p'+matched.page);
        readHref=mkPageHref(matched);
        readLabel='Open book passage · p. '+readPage;
        isBookPage=true;
      }else if(r0.chapter){
        readChapter=r0.chapter;
        readPage=r0.start;
        readAnchor='p'+r0.start;
        readHref=mkPageHref({chapter:readChapter,page:readPage,anchor:readAnchor});
        readLabel='Open book passage · p. '+readPage;
        isBookPage=true;
      }
      if(readPage)seenPage.add(readPage);
      for(const r of parsed.ranges){
        const m=verifiedInRange(r.start,r.end);
        const target=m||{chapter:r.chapter,page:r.start,anchor:'p'+r.start};
        if(target.chapter&&target.page&&!seenPage.has(target.page)){
          seenPage.add(target.page);
          pushExtra(mkPageHref(target),'Open p. '+target.page,'cited',target.page);
        }
      }
      for(const sp of ref?.supportPages||[]){
        if(!sp.available||seenPage.has(sp.page))continue;
        seenPage.add(sp.page);
        pushExtra(mkPageHref(sp),'Teaching passage · p. '+sp.page,'support',sp.page);
      }
      for(const rp of pages){
        if(!rp.available||parsed.pageSet.has(rp.page)||seenPage.has(rp.page))continue;
        seenPage.add(rp.page);
        pushExtra(mkPageHref(rp),'Official citation · p. '+rp.page,'official',rp.page);
      }
    }else if(parsed?.objects.length){
      const o=parsed.objects[0];
      readChapter=o.chapter;
      readAnchor=o.anchor;
      readHref=mkPageHref({chapter:o.chapter,anchor:o.anchor});
      readLabel='Open '+(o.kind==='table'?'Table ':'Figure ')+o.chapter+'-'+o.num.toUpperCase();
      isBookPage=true;
    }else if(parsed?.explicitChapter){
      readChapter=parsed.explicitChapter;
      readHref='?chapter='+encodeURIComponent(readChapter)+'&examBack=1&chapterTop=1';
      readLabel='Read chapter '+readChapter;
      isChapterOnly=true;
    }else{
      const nonCit=!hasNonHazzardRefLine?findIn(pages,()=>true):null;
      const supp=!nonCit?findIn(ref?.supportPages,()=>true):null;
      const targetPage=nonCit||supp;
      if(targetPage){
        readChapter=String(targetPage.readerChapter||targetPage.chapter);
        readPage=targetPage.page;
        readAnchor=targetPage.anchor||('p'+targetPage.page);
        readHref=mkPageHref(targetPage);
        readLabel=(nonCit?'Open book passage · p. ':'Teaching passage · p. ')+readPage;
        isBookPage=true;
        seenPage.add(readPage);
      }else if(practiceFallback&&!practiceFallback.chapterStart){
        readChapter=String(practiceFallback.chapter);
        readPage=practiceFallback.page;
        readAnchor='p'+practiceFallback.page;
        readHref=mkPageHref({chapter:readChapter,page:readPage,anchor:readAnchor});
        readLabel='Open book passage · p. '+readPage;
        isBookPage=true;
      }else if(teaching.length){
        const t=teaching[0];
        readChapter=String(t.chapter);
        readPage=Number(t.page||0);
        readAnchor=t.anchor;
        readHref=teachingURL(t);
        readLabel='Teaching passage · '+t.label;
        hasRelatedTeaching=true;
      }else if(ref&&['title-8e','topic-8e','chapter-only'].includes(ref.status)&&ref.chapters?.[0]){
        readChapter=String(ref.chapters[0]);
        readHref='?chapter='+encodeURIComponent(readChapter)+'&examBack=1&chapterTop=1';
        readLabel='Read chapter '+readChapter;
        isChapterOnly=true;
      }else if(practiceFallback?.chapterStart){
        readChapter=String(practiceFallback.chapter);
        readHref='?chapter='+encodeURIComponent(readChapter)+'&examBack=1&chapterTop=1';
        readLabel='Read chapter '+readChapter;
        isChapterOnly=true;
      }
      for(const sp of ref?.supportPages||[]){
        if(!sp.available||seenPage.has(sp.page))continue;
        seenPage.add(sp.page);
        pushExtra(mkPageHref(sp),'Teaching passage · p. '+sp.page,'support',sp.page);
      }
    }
    for(const t of teaching){
      if(!t.page||!seenPage.has(t.page))pushExtra(teachingURL(t),'Teaching passage · '+t.label,'teaching',t.page);
    }
    for(const ch of parsed?.pdfChapters||[]){
      if(ch!==readChapter)pushExtra('?chapter='+ch+'&examBack=1&chapterTop=1','Read chapter '+ch,'chapter');
    }
    const refLinkHref=hasNonHazzardRefLine||practiceFallback?.support?'':readHref;
    return {readHref,refLinkHref,readChapter,readPage,readAnchor,readLabel,isBookPage,isChapterOnly,hasRelatedTeaching,parsed,extraReadLinks};
  }
  // The side panel compares every eligible printed page with the keyed teaching.
  // Never promote a known misprint, or prose beside a scanned object, as support.
  function companionPassages(q,ref,targets,toc){
    if(!targets?.isBookPage&&!targets?.hasRelatedTeaching)return null;
    const {readChapter,readPage,readAnchor,parsed}=targets;
    if(!readChapter||/^book-(?:table|figure)-/i.test(readAnchor))return null;
    const locations=new Map(),verified=[...(ref?.supportPages||[]),...(ref?.pages||[])];
    const add=(page,chapter,anchor)=>{
      if(locations.has(page))return;
      const match=verified.find(p=>p.page===page);
      if(match&&(match.citationOnly||match.available===false||match.imageFile&&!match.rangeText))return;
      chapter=match?.readerChapter||match?.chapter||chapter;
      if(!chapter)return;
      locations.set(page,{page,chapter:String(chapter),anchor:match?.anchor||anchor||'p'+page,
        cue:match?.rangeText||match?.passage||''});
    };
    add(readPage,readChapter,readAnchor);
    for(const page of parsed?.pageSet||[]){
      add(page,toc.find(c=>c.start<=page&&page<=c.end)?.chapter);
    }
    if(!parsed?.pageSet?.size)for(const p of verified)add(p.page,p.chapter,p.anchor);
    if(!locations.size)return null;
    const reason=q.optionRationales?.[q.c]?.map(part=>part.body).join(' ');
    const query=[q.explanation?.split('\n\n')[0],reason||q.o?.[q.c]].filter(Boolean).join(' ')||q.q;
    return {locations:[...locations.values()],query};
  }
  // A question can cite several unrelated passages. Address the teaching link
  // and each original citation separately, by stable question ID and fragment.
  let targetIndex,loadingTargets;
  function teachingTargets(){
    if(targetIndex)return Promise.resolve(targetIndex);
    return loadingTargets ||= fetch('data/teaching-targets.json').then(response=>{
      if(!response.ok)throw Error(HazzardHealth.trouble.examReferences);
      return response.json();
    }).then(index=>targetIndex=index).catch(()=>{loadingTargets=null;return {};});
  }
  // A numbered table can move to its first mention, and a named exam
  // anchor has no page number in its hash. Keep both limits of the printed
  // citation with the link. Never extend the search to the whole chapter.
  function evidenceLink(href,targets,proof,answer){
    if(!href)return href;
    const url=new URL(href,location.href);
    if(url.hash==='#study-target'&&url.searchParams.has('focus'))return href;
    const anchor=url.hash.slice(1),chapter=url.searchParams.get('chapter');
    const match=proof?.locations.find(loc=>loc.anchor===anchor&&loc.chapter===chapter);
    const page=Number(match?.page||anchor.match(/^(?:exam-)?p(\d+)(?:$|-)/)?.[1]||
        (anchor===targets.readAnchor&&targets.readChapter===chapter?targets.readPage:0));
    if(!page||!/^\d+$/.test(chapter))return href;
    const first=match||proof?.locations.find(loc=>loc.page===page);
    const tables=targets.parsed?.objects.filter(o=>o.chapter===chapter&&o.kind==='table')||[];
    // An image reference can now be an ordinary typed table in this chapter.
    const singleTable=tables.length===1&&targets.parsed.ranges.length===1;
    if(!first&&!singleTable)return href;
    const span=targets.parsed?.ranges.find(r=>r.start<=page&&page<=r.end);
    let start=page,end=page;
    const inside=n=>span&&n>=span.start&&n<=span.end&&proof?.locations.some(loc=>loc.chapter===chapter&&loc.page===n);
    while(inside(start-1))start--;
    while(inside(end+1))end++;
    if(singleTable)url.searchParams.set('evidenceTable',chapter+'-'+tables[0].num);
    url.searchParams.set('evidencePages',start+'-'+end);
    if(first?.cue)url.searchParams.set('evidenceCue',first.cue.slice(0,350));
    const key=[answer,proof?.query].filter(Boolean).join(' ').slice(0,1400);
    if(key)url.searchParams.set('evidenceKey',key);
    return url.pathname+url.search+url.hash;
  }
  function clearEvidence(url){
    for(const name of ['evidenceKey','evidenceCue','evidencePages','evidenceTable'])url.searchParams.delete(name);
    return url;
  }
  function teachingLink(id,anchor,original=''){
    const record=targetIndex?.[id]?.[anchor];
    if(!record)return record===null?'':original;
    const [chapter,mode]=record,study=anchor==='study-target';
    const url=new URL(original||location.pathname,location.href);
    url.searchParams.set('chapter',chapter);
    url.searchParams.set('examBack','1');
    url.searchParams.set(study?'studyQ':'citationQ',id);
    clearEvidence(url);
    if(mode.startsWith('ima-harrison-'))url.searchParams.set('lawCard',mode);
    else{
      url.searchParams.delete('lawCard');
      url.searchParams.set('focus',mode);
    }
    url.hash=anchor;
    return url.search+url.hash;
  }
  function pointCitations(root,id){
    const links=targetIndex?.[id];
    if(!links)return;
    for(const a of root.querySelectorAll('a[href*="#"]')){
      const key=a.hash.slice(1);
      if(key!=='study-target'&&Object.hasOwn(links,key))a.href=teachingLink(id,key,a.href);
    }
  }
  // Load the chapter list and the destinations once for both practice and paper review.
  let harrisonSummaries=null;
  function summaryPages(){
    return harrisonSummaries ||= Promise.all([window.HazzardManifest||fetch('manifest.json').then(r=>r.json()),teachingTargets()])
      .then(([m])=>new Set((m?.chapters||[]).map(c=>String(c.number)).filter(n=>/^H\d+s$/.test(n))))
      .catch(()=>{harrisonSummaries=null;return new Set();});
  }
  // The one "Chapter summary" target of an explanation (question screens and the past-paper review): the Summary passage
  // that names the question or cites one of its pages, in the first of the question's chapters that has one; with no
  // passage, a Harrison question's own Harrison chapter Summary; otherwise none (a Summary's top lands nowhere).
  // passages: studyPassages by chapter ({q,p} sets); harrison: summaryPages()'s set.
  function summaryTarget(q,{chapters=[],pages=[],readPage=0,passages={},harrison=new Set(),ref=q.officialReference}={}){
    const mapped=ref?.harrisonChapters?.map(n=>'H'+n+'s').find(n=>harrison.has(n));
    const id=window.HazzardMCQ?.currentId?.(q.id)||q.id;
    if(Object.hasOwn(targetIndex?.[id]||{},'study-target'))return teachingLink(id,'study-target');
    if(mapped){
      // The summary is Harrison 22e. Older paper page numbers and Hazzard
      // references cannot locate a passage in it. chapterTop is the fallback.
      const page=ref.reference?.match(/\bHarrison\s+22(?:e|nd ed\.?)\b[^;\n]*?\bpp?\.?\s*(\d+)/i)?.[1];
      return '?chapter='+mapped+'&examBack=1&chapterTop=1&studyQ='+encodeURIComponent(id)+(page?'&studyP='+page:'')+'#study-target';
    }
    const cites=c=>{
      const sp=passages[c];if(!sp)return false;
      if(sp.q?.has(q.id)||sp.q?.has(id))return true;
      return pages.some(p=>sp.p?.has(p));
    };
    const chapter=[...new Set(chapters.map(String))].filter(c=>/^\d+$/.test(c)).find(cites);
    if(chapter){
      const sp=passages[chapter],page=(readPage&&sp.p?.has(readPage)?readPage:pages.find(p=>sp.p?.has(p)))||readPage||0;
      return '?chapter='+encodeURIComponent(chapter+'s')+'&examBack=1&studyQ='+encodeURIComponent(id)+(page?'&studyP='+page:'')+'#study-target';
    }
    const assigned=String(q.chapter||'').match(/^ima-harrison-\d+e-ch(\d+)$/)?.[1];
    const own=[q.harrisonChapter,...(q.harrisonChapters||[]),assigned].filter(n=>n!=null).map(n=>'H'+n+'s').find(n=>harrison.has(n));
    return own?'?chapter='+own+'&examBack=1':'';
  }
  // A saved topic or a missed paper question can point straight into the book
  // when there is no summary. An unanchored directory is never a lesson.
  function questionReading(q,target,passages,harrison,ref=q.officialReference){
    const {readChapter,readPage,parsed}=target;
    const chapters=q.requiredCard?[]:[readChapter,q.studyChapter??q.chapter,...(ref?.chapters||[]),
      ...(parsed?.ranges||[]).map(r=>r.chapter),...(parsed?.pdfChapters||[])];
    const pages=[...new Set([...(readPage?[readPage]:[]),...(parsed?.pageSet||[])])];
    const studyHref=summaryTarget(q,{chapters,readPage,pages,passages,harrison,ref});
    const direct=target.readAnchor&&(target.isBookPage||target.hasRelatedTeaching)?target.readHref:'';
    const passage=direct||target.extraReadLinks?.find(link=>link.page&&link.kind==='support')?.href||'';
    return {studyHref,readingHref:studyHref||passage};
  }
  return {teachingTargets,teachingLink,evidenceLink,clearEvidence,pointCitations,readerIndex,registerExams,chapterExams,companionPassages,summaryPages,summaryTarget,questionReading,askedBadge,askedLabel,askedDescription,badgeEntries,cloneTableControls,sittingLabel,sittingDate,load,forChapter,preload:references,references,parseHazzardReference,priorEditionAsides,splitReferenceLine,linkifyReferenceParagraph,resolveReferenceTarget,label,questionURL,pageURL,decorate,addPassages,backControl,studyIds,isRebuilt};
})();
