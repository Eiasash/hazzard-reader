/* Read-only navigation. Names/classes come from the book; no answer-store writes. */
window.HazzardDrugs = (() => {
  let pending,questionVisit;
  // Home can temporarily cover a mounted medicine list. Clear a prior visit's
  // selection even when the router reuses the same entry's DOM.
  document.addEventListener('reader-route-ready',()=>{
    if(new URLSearchParams(location.search).get('chapter')==='drugs'){
      document.querySelector('#copy.drug-index')?._drugsRefreshQuestions?.();
    }
  });
  const buckets = new Map();
  const normalize = text => text.normalize('NFKC').toLocaleLowerCase().replace(/[‐‑–—−]/g, '-');
  const el = (tag, text, className) => {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  };
  // The shared search terms read the medicines' lookup once, for this screen and for every search field.
  const compareNames=new Intl.Collator('en',{sensitivity:'base'});
  const byName=(a,b)=>compareNames.compare(a.displayName,b.displayName);
  function load() {
    return pending ||= HazzardSearchTerms.medicines().then(data=>({
      entries:data.filter(entry=>entry.passages>0||entry.questions>0||entry.studyLines>0).sort(byName),
      // An unlisted class can still contribute search names to its members.
      classAliases:new Map(data.filter(e=>e.kind==='class').map(e=>[HazzardSearchTerms.normalize(e.name),e.aliases.join(' ')]))
    })).catch(error => { pending = null; throw error; });
  }
  async function loadEntry(entry){
    const file=entry.detailFile;
    if(!buckets.has(file)){
      const request=fetch(file).then(response=>{
        if(!response.ok)throw Object.assign(Error(HazzardHealth.trouble.references),{network:true});
        return response.json().catch(error=>{throw Error(HazzardHealth.trouble.references,{cause:error});});
      }).catch(error=>{buckets.delete(file);throw error;});
      buckets.set(file,request);
    }
    const item=(await buckets.get(file))[entry.id];
    if(!item)throw Error(HazzardHealth.trouble.references);
    return item;
  }
  let titles;
  function chapterTitles(){
    titles ||= fetch('data/mcq/hazzard8e-toc.json').then(response=>response.ok?response.json():{chapters:[]})
      .then(data=>new Map((data.chapters||[]).map(c=>[String(c.chapter),c.title])))
      .catch(()=>{titles=null;return new Map();});
    return titles;
  }
  // A drug's passages by relevance (display only): one that names the drug in its heading or a table entry, then
  // passages in the chapter of its main indication (the chapter title shares a word with its class, or the chapter that
  // mentions it most), in chapters on drug therapy or pain, and on a printed page with a table; ties in book order.
  const THERAPY=/pharmac|prescrib|medication|drug|pain|analges|opioid/i;
  const CLASS_FILLER=new Set(['agents','agent','drugs','inhibitors','inhibitor','antagonists','agonists','blockers','other','nonopioid','opioid']);
  const stems=text=>new Set((String(text||'').toLowerCase().replace(/anti/g,' ').match(/[a-z]{5,}/g)||[]).filter(word=>!CLASS_FILLER.has(word)).map(word=>word.slice(0,6)));
  function byRelevance(entry,passages,titleOf){
    const names=[entry.name,...(entry.aliases||[])].filter(Boolean).map(name=>name.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
    const named=new RegExp('\\b(?:'+names.join('|')+')\\b','i'),startsNamed=new RegExp('^(?:'+names.join('|')+')\\b','i');
    const perChapter=new Map();for(const p of passages)perChapter.set(p.chapter,(perChapter.get(p.chapter)||0)+1);
    const most=Math.max(0,...perChapter.values()),classWords=stems(entry.class);
    const title=p=>titleOf.get(String(p.chapter).replace(/s$/,''))||'';
    const score=p=>4*(named.test(p.section||'')||startsNamed.test(p.excerpt||'')||!!p.image)+
      3*([...stems(title(p))].some(word=>classWords.has(word))||most>=2&&perChapter.get(p.chapter)===most)+
      THERAPY.test(title(p))+(p.pageArt||[]).some(asset=>typeof asset!=='string'||/_(?:table|figure)/i.test(asset));
    return passages.map((p,i)=>({p,i,s:score(p)})).sort((a,b)=>b.s-a.s||a.i-b.i).map(x=>x.p);
  }
  function passageURL(p) {
    const anchor=p.target?'search-'+encodeURIComponent(JSON.stringify({excerpt:p.excerpt,...p.target})):encodeURIComponent(p.anchor);
    return '?chapter='+encodeURIComponent(p.chapter)+(anchor?'#'+anchor:'');
  }
  function locationLabel(p) {
    const section = p.section === 'Table 59-x' ? 'Table 59-7' : p.section === 'Printed page' ? '' : p.section;
    const own=String(p.chapter).replace(/s$/,'');
    return 'Ch. '+own+(p.kind==='study'?' Summary':'')+' · '+(p.readChapter&&String(p.readChapter)!==own?'Ch. '+p.readChapter+' ':'')+'p. '+p.page+(section?' · '+section:'')+(p.sourceType==='bibliography'?' · Bibliography':'');
  }

  function artInfo(asset){
    if(typeof asset!=='string'){
      const kind=asset.figure?'figure':'table',number=asset[kind];
      const label=(asset.figure?'Figure ':'Table ')+number;
      const href=passageURL({chapter:asset.chapter,anchor:'book-'+kind+'-'+number});
      return {key:kind+':'+number.toLowerCase(),label,rank:3,href};
    }
    const named=String(asset||'').match(/_(table|figure)-?(\d+[-.][\da-z]+)(?:[-_.])/i);
    if(!named)return {key:'raw:'+String(asset||'').toLowerCase(),label:'Page image',rank:0};
    const rawNum=named[2].replace('.','-');
    const num=rawNum.toLowerCase()==='59-x'?'59-7':rawNum;
    const kind=named[1][0].toUpperCase()+named[1].slice(1).toLowerCase();
    const rank=(/\.webp$/i.test(asset)?2:0)+(/_(?:table|figure)-\d/i.test(asset)?1:0);
    return {key:kind.toLowerCase()+':'+num.toLowerCase(),label:kind+' '+num,rank};
  }

  // A passage carries the note that stands beside it in the Book, in the Book's own boxes.
  function withNotes(row,item){
    for(const text of item.notes||[]){
      const practice=/^Current practice\b/.test(text),note=el('p','',practice?'':'dose-note-open');
      // What the exam wants and what is done now stand on two lines.
      text.split(/ (?=Now: )/i).forEach((line,i)=>note.append(...(i?[el('br')]:[]),line));
      row.append(note);
    }
    HazzardChapterContent.decorateBlocks(row);
    return row;
  }

  // Every study line of a medicine shows, in every text size (Eias, 30.12.2026): a line is never left out because the
  // card is longer than the screen.
  function studyLines(entry,body,titleOf){
    if(!entry.studyLines?.length)return;
    const list=el('section','','drug-study-lines');
    list.setAttribute('aria-label','Study lines');
    for(const line of entry.studyLines){
      const item=el('div','','drug-study-line');
      const ch=line.chapter.replace(/s$/,'');
      const where=line.focus==='revision'?'Revision':ch.startsWith('H')?'Harrison '+ch.slice(1):'Summary';
      const title=titleOf.get(ch)||line.title||'';
      const link=el('a',line.label||title||where);
      link.setAttribute('aria-label',[line.label,where,title].filter(Boolean).join(' · '));
      link.href='?chapter='+encodeURIComponent(line.chapter)+'&focus='+line.focus+
        '#medicine-'+encodeURIComponent(line.cue+(line.row?'~'+line.row:''));
      link.className='drug-study-link';
      link.append(el('span',' ↗'));
      item.append(link,...line.text.replace(/ *\[pp?\. \d+(?:[–,-] *\d+)*\]/g,'').split('\n').map(fact=>el('div',HazzardChapterContent.keepQuantities(fact),'drug-fact')));
      if(line.years)item.append(el('small','Asked in '+line.years));
      list.append(item);
    }
    body.prepend(list);
  }

  function routeKey(params){return JSON.stringify(['drug','drugSearch','drugKind'].map(name=>params.get(name)||''));}
  async function mount(copy) {
    copy.classList.add('drug-index');
    const titleHeading = copy.querySelector(':scope > h1');
    if (titleHeading) titleHeading.hidden = true;
    const panel = el('section', '', 'drug-directory-layout'); panel.dataset.readerMetadata = 'drugs';
    panel.innerHTML = '<div class="drug-directory-content"><input id="drugSearch" type="search" aria-label="Search medicines and classes" placeholder="Medicine or class">' +
      '<p id="drugStatus" role="status" aria-live="polite">Loading medicines…</p><div id="drugResults"></div></div>'+
      '<div class="drug-letter-rail" hidden><nav id="drugLetters" aria-label="Medicines A–Z"></nav><output class="drug-letter-bubble" aria-hidden="true" hidden></output></div>';
    copy.prepend(panel);
    const input = panel.querySelector('#drugSearch');
    const status = panel.querySelector('#drugStatus'), results = panel.querySelector('#drugResults');
    const params = new URL(location.href).searchParams;
    copy.dataset.drugRoute=routeKey(params);
    input.value = params.get('drugSearch') || '';
    function remember(id) {
      const url = new URL(location.href);
      for (const [key, value] of [['drugSearch', input.value], ['drugKind', ''], ['drug', id || '']]) {
        if (value) url.searchParams.set(key, value); else url.searchParams.delete(key);
      }
      copy.dataset.drugRoute=routeKey(url.searchParams);
      HazzardScreenResume.keep({},url);
    }
    const scroller=document.getElementById('readerScroll');
    function rememberDetails(row){
      if(!row?.open||!row.isConnected||!scroller||copy.hidden||suppressRemember)return;
      const url=new URL(location.href);
      if(url.searchParams.get('chapter')!=='drugs'||url.searchParams.get('drug')!==row.dataset.drugId)return;
      const body=row.querySelector('.drug-body');
      if(!populatedRows.has(row)||body.querySelector('.drug-loading'))return;
      const scrollTop=scroller.scrollTop;
      // A long name may wrap above this entry. Restore its place on screen
      // even if that earlier part of the alphabet has not been visited yet.
      const rowTop=row.getBoundingClientRect().top;
      const openSummaries=[...body.querySelectorAll('details[open] > summary')].map(summaryKey);
      const expandedPassages=!!body.querySelector('.drug-more-passages[aria-expanded="true"]');
      HazzardScreenResume.keep({hazzardReaderY:scrollTop,hazzardDrugState:{drugId:row.dataset.drugId,openSummaries,expandedPassages,scrollTop,rowTop}});
    }
    function rememberOpenDrug(){
      const params=new URL(location.href).searchParams;
      if(params.get('chapter')!=='drugs'||!scroller||copy.hidden||suppressRemember)return;
      const id=params.get('drug');
      if(id){rememberDetails(results.querySelector('#drug-'+CSS.escape(id)));return;}
      // A closed list also needs an anchor when going Back after letter jumps.
      const box=results.getBoundingClientRect();
      if(!box.width)return;
      for(let y=innerHeight/2;y<innerHeight-48;y+=18){
        const row=document.elementFromPoint(box.left+box.width/2,y)?.closest('.drug-entry');
        if(!row||!results.contains(row))continue;
        HazzardScreenResume.keep({hazzardDrugState:{anchor:row.dataset.drugId,route:copy.dataset.drugRoute,
          rowTop:row.getBoundingClientRect().top,scrollTop:scroller.scrollTop}});
        break;
      }
    }
    function restorePosition(row,saved){
      if(!row||!Number.isFinite(saved?.scrollTop))return;
      const restore=()=>{
        if(!scroller||!row.isConnected)return;
        scroller.scrollTop=Number.isFinite(saved.rowTop)
          ? scroller.scrollTop+row.getBoundingClientRect().top-saved.rowTop
          : saved.scrollTop;
      };
      requestAnimationFrame(()=>{restore();requestAnimationFrame(restore);});
    }
    const UMBRELLA_SUBCLASSES={
      'Direct oral anticoagulants':['Factor Xa inhibitors','Direct thrombin inhibitor'],
      'Thrombin inhibitors':['Direct thrombin inhibitor'],
      'Anticholinergic':['Antimuscarinic','Antimuscarinics for parkinsonism','Long-acting muscarinic antagonists','Short-acting inhaled muscarinic antagonists'],
      'Antibiotics':['Aminoglycosides','Amphenicols','Antifolate antibiotics','Antipseudomonal penicillin','Carbapenems','Cephalosporin','Fluoroquinolones','Glycopeptide antibiotics','Lincosamide antibiotics','Lipopeptide antibiotics','Macrocyclic antibiotics','Macrolide','Monobactams','Nitrofuran antibiotics','Nitroimidazole antimicrobials','Oxazolidinone antibiotics','Penicillins','Phosphonic acid antibiotics','Sulfonamide antibiotics','Tetracyclines','Topical antibiotics'],
      'Sodium channel blockers':['Class Ic antiarrhythmics','Local anesthetic'],
      'Nicotine replacement':['Drugs for substance use disorders']
    };
    const UMBRELLA_EXTRA_DRUGS={
      'Nicotine replacement':['Varenicline','Bupropion']
    };
    function summaryKey(node){return (node?.textContent||'').replace(/\s*·\s*\d+$/,'').trim();}
    const entriesById=new Map(),populatedRows=new WeakSet(),rowPromises=new WeakMap();
    const visit=history.state?.hazzardTrail?.id;
    if(!visit||visit!==questionVisit?.id)questionVisit={id:visit,filtered:new Set()};
    const {filtered}=questionVisit,questionMenus=new WeakMap();
    copy._drugsRefreshQuestions=()=>{
      const active=history.state?.hazzardTrail?.id;
      if(active!==questionVisit.id){
        questionVisit.id=active;
        if(filtered.size){filtered.clear();render();}
        return;
      }
      for(const fold of results.querySelectorAll('[data-drug-section="questions"]'))questionMenus.get(fold)?.();
    };
    let suppressRemember=false;
    function populateRow(row){
      if(populatedRows.has(row))return rowPromises.get(row)||Promise.resolve();
      const entry=entriesById.get(row.dataset.drugId);if(!entry)return Promise.resolve();
      populatedRows.add(row);
      const body=row.querySelector(':scope > .drug-body');
      const pCount=Number(entry.passages)||0;
      const est=96+(entry.kind==='drug'?44:96)+(pCount>0?48+Math.min(pCount,6)*92:0)+88;
      const loading=el('p','Loading…','meta drug-loading');
      loading.style.minHeight=Math.min(Math.max(window.innerHeight||640,480),Math.max(140,est))+'px';
      body.replaceChildren(loading);
      const saved=history.state?.hazzardDrugState?.drugId===entry.id?history.state.hazzardDrugState:null;
      const promise=Promise.all([loadEntry(entry),chapterTitles()]).then(([item,titleOf])=>{
        if(!row.isConnected)return;
        body.replaceChildren();detailsFor(item,body,saved,titleOf);
        if(saved){
          if(Array.isArray(saved.openSummaries)){
            const wanted=new Set(saved.openSummaries);
            for(const d of body.querySelectorAll('details'))d.open=wanted.has(summaryKey(d.querySelector(':scope > summary')));
          }
          restorePosition(row,saved);
        }
      }).catch(error=>{populatedRows.delete(row);rowPromises.delete(row);if(row.isConnected)body.textContent=HazzardHealth.plain(error,HazzardHealth.trouble.references);});
      rowPromises.set(row,promise);
      return promise;
    }
    function showStudyStart(entry){
      if(!entry.open||!entry.isConnected||copy.hidden)return;
      const lines=entry.querySelector('.drug-study-lines');
      if(!lines)return;
      const top=Math.max(scroller.getBoundingClientRect().top,document.getElementById('chapterHeader').getBoundingClientRect().bottom);
      const rowTop=entry.getBoundingClientRect().top;
      const bottom=document.getElementById('appTabs')?.getBoundingClientRect().top||innerHeight;
      if(rowTop<top||lines.getBoundingClientRect().bottom>bottom)
        scroller.scrollBy({top:rowTop-top-4,behavior:'instant'});
    }
    results.addEventListener('click',event=>{
      const summary=event.target.closest('details.drug-entry > summary');
      if(summary&&results.contains(summary)){
        const entry=summary.parentElement;
        if(!entry.open)populateRow(entry)?.then(()=>requestAnimationFrame(()=>showStudyStart(entry)));
        return;
      }
      const link=event.target.closest('a[href]');
      if(!link||link.dataset.drugPageArt||link.origin!==location.origin)return;
      const row=link.closest('.drug-entry');if(!row)return;
      rememberDetails(row);
    });
    results.addEventListener('toggle',event=>{
      const row=event.target;
      if(!row.isConnected||!row.matches?.('details'))return;
      if(!row.matches('details.drug-entry')){rememberDetails(row.closest('.drug-entry'));return;}
      const id=row.dataset.drugId;
      if(row.open){if(!suppressRemember)remember(id);populateRow(row);}
      else if(!suppressRemember&&new URL(location.href).searchParams.get('drug')===id)remember('');
    },true);
    // Keep the fold's text as its saved key. Refreshing the question count keeps the same icon and focus.
    function foldLabel(label,icon,summary=el('summary')){
      summary.textContent=label;
      summary.insertAdjacentHTML('afterbegin',HazzardIcon(icon));
      return summary;
    }
    function detailsFor(entry, body, saved = null, titleOf = new Map()) {
      const chapterPassages = byRelevance(entry, entry.passages.filter(p => p.kind === 'chapter'), titleOf);
      const studyPassages = byRelevance(entry, entry.passages.filter(p => p.kind === 'study'), titleOf);
      function renderPassageItem(p) {
        const row = el('li'), link = el('a', locationLabel(p)); link.href = passageURL(p);
        row.append(link);
        const excerpt=HazzardChapterContent.keepQuantities(p.excerpt);
        // The bold title in front of a paragraph has its own line, as on the page.
        const quoted=lead=>{
          const quote=el('blockquote','','drug-excerpt content-note');
          if(p.title)quote.append(el('strong',p.title),el('br'),HazzardChapterContent.keepQuantities(p.excerpt.slice(p.title.length).trimStart()));
          else quote.textContent=lead+excerpt;
          return quote;
        };
        if(p.sourceLocator){
          if(excerpt)row.append(quoted(''));
          else if(!p.pageArt?.length)row.append(el('small','Mention on the printed page'));
          const seenArt=new Map();
          for(const asset of p.pageArt||[]){
            const info=artInfo(asset),prev=seenArt.get(info.key);
            if(!prev||info.rank>prev.rank)seenArt.set(info.key,{asset,...info});
          }
          for(const {asset,label,href} of seenArt.values()){
            const artLink=el('a','Open '+label);
            row.append(' · ',artLink);
            if(href){artLink.href=href;continue;}
            artLink.dataset.drugPageArt=label;
            artLink.href='chapters/'+encodeURIComponent(asset);
            artLink.addEventListener('click',event=>{
              if(event.defaultPrevented||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey||event.button!==0||!window.HazzardOpenZoom)return;
              event.preventDefault();
              const img=new Image();img.alt=label;
              img.onload=()=>{img.onload=null;window.HazzardOpenZoom(img);};
              img.onerror=()=>{location.href=artLink.href;};
              img.src=artLink.href;
              if(img.complete&&img.naturalWidth){img.onload=null;window.HazzardOpenZoom(img);}
            });
          }
        }else if(excerpt)row.append(quoted(p.image?'Table entry · ':''));
        return withNotes(row,p);
      }
      for (const [type, heading, passages] of [['chapter', 'Book passages', chapterPassages], ['study', 'Summary passages', studyPassages]]) {
        if (!passages.length) continue;
        const group = el('section', '', 'drug-links'), summary = el('h3', heading);
        group.dataset.drugSection = type;
        group.append(summary);
        const list = el('ul');
        const canPreview = passages.length > 2;
        const previewCount = 1;
        let expanded = !canPreview || !!saved?.expandedPassages;
        const paintList = () => {
          list.replaceChildren(...(expanded ? passages : passages.slice(0, previewCount)).map(renderPassageItem));
        };
        paintList();
        group.append(list);
        if (canPreview) {
          const moreLabel = () => {
            const source=heading.toLowerCase();
            toggleBtn.textContent=expanded?'Show fewer '+source:'Show all '+passages.length+' '+source;
          };
          const toggleBtn = el('button', '', 'drug-more-passages');
          toggleBtn.type = 'button'; moreLabel();
          toggleBtn.setAttribute('aria-expanded', String(expanded));
          toggleBtn.addEventListener('click', () => {
            expanded = !expanded;
            paintList();
            toggleBtn.setAttribute('aria-expanded', String(expanded));
            moreLabel();
          });
          group.append(toggleBtn);
        }
        body.append(group);
      }
      if(entry.questions.length){
        const questions=el('details','','drug-links'),summary=el('summary'),list=el('ul');
        questions.dataset.drugSection='questions';
        const state={unansweredOnly:filtered.has(entry.id)};
        const draw=()=>{
          const rows=HazzardMCQ.pick('menu',{rows:entry.questions,unansweredOnly:state.unansweredOnly});
          foldLabel('Related questions · '+rows.length,'question',summary);
          list.replaceChildren();
          if(!rows.length)list.append(el('li',HazzardMCQ.noMatches));
          for(const q of rows){
            const row=el('li'),link=el('a',q.sitting&&q.number?HazzardEvidence.label(q):(q.label||'Practice question'));
            link.href=HazzardEvidence.questionURL(q.id);link.dataset.standaloneLink='';
            row.append(link);list.append(row);
          }
        };
        const toggle=HazzardMCQ.unansweredToggle(state,()=>{
          if(state.unansweredOnly)filtered.add(entry.id);else filtered.delete(entry.id);
          draw();
        });
        questionMenus.set(questions,()=>{if(state.unansweredOnly)draw();});
        questions.append(summary,toggle,list);
        body.append(questions);
        draw();
      }
      if(entry.kind==='drug'){
        const cls=data.entries.find(item=>item.kind==='class' && item.name===entry.class);
        if(cls){
          const link=el('a',cls.name);link.setAttribute('aria-label','Open class: '+cls.name);link.insertAdjacentHTML('afterbegin',HazzardIcon('pill'));
          link.href='?chapter=drugs&drug='+encodeURIComponent(cls.id);body.append(link);
        }
      }else{
        const subNames=UMBRELLA_SUBCLASSES[entry.name]||[];
        const extraNames=UMBRELLA_EXTRA_DRUGS[entry.name]||[];
        const subclasses=subNames.length?data.entries.filter(item=>item.kind==='class'&&subNames.includes(item.name)):[];
        if(subclasses.length){
          const subPanel=el('details','','drug-links'),subList=el('ul');subPanel.open=true;
          subPanel.append(foldLabel('Included subclasses · '+subclasses.length,'pill'),subList);
          for(const sub of subclasses){
            const row=el('li'),link=el('a',sub.name,'drug-member');link.dataset.standaloneLink='';
            link.href='?chapter=drugs&drug='+encodeURIComponent(sub.id);row.append(link);subList.append(row);
          }
          body.append(subPanel);
        }
        const memberMap=new Map();
        for(const item of data.entries){
          if(item.kind!=='drug')continue;
          if(item.class===entry.name||subNames.includes(item.class)||extraNames.includes(item.name))memberMap.set(item.id,item);
        }
        const members=[...memberMap.values()].sort(byName);
        if(members.length){
          const panel=el('details','','drug-links'),list=el('ul');panel.open=true;
          panel.append(foldLabel('Drugs in this class · '+members.length,'pill'),list);
          for(const member of members){
            const row=el('li'),link=el('a',member.displayName,'drug-member');link.dataset.standaloneLink='';
            link.href='?chapter=drugs&drug='+encodeURIComponent(member.id);row.append(link);list.append(row);
          }
          body.append(panel);
        }
      }
      // Tablets, patches and injections of one medicine stand apart, each brand under its own route.
      function brandGroups(brands){
        const routes=Map.groupBy(brands,brand=>brand.route);
        if(routes.size<2)return [brandRows(brands)];
        return [...routes].flatMap(([route,own])=>[el('strong',route),brandRows(own)]);
      }
      function brandRows(brands){
        const list=el('ul');
        for(const brand of brands){
          const row=el('li'),link=el('a','','drug-brand-name');
          link.dataset.standaloneLink='';link.href=brand.sourceUrl;
          if(/^https?:\/\//i.test(brand.sourceUrl||'')){link.target='_blank';link.rel='noopener noreferrer';}
          link.append(el('bdi',HazzardChapterContent.keepQuantities(brand.name)));
          if(brand.hebrewName){
            // Both names can end in the strength, and side by side it reads "100 100": then the Hebrew name has its own line.
            const hebrew=el('bdi',brand.hebrewName,/\d\W*$/.test(brand.hebrewName)&&/\d\W*(?:[A-Za-z%]+\W*)?$/.test(brand.name)?'drug-brand-below':'');
            hebrew.dir=HazzardChapterContent.textDir(brand.hebrewName);hebrew.lang='he';link.append(' ',hebrew);
          }
          const use=el('small',brand.form);
          if(brand.use)use.append(' · ',el('b',brand.use));
          link.append(use);
          row.append(link);
          if(brand.registrations?.length>1){
            const details=el('details'),registrations=el('ul');
            details.append(el('summary','Registrations ('+brand.registrations.length+')'),registrations);
            for(const reg of brand.registrations){
              const li=el('li'),source=el('a',[reg.registrationNumber,reg.form,...reg.routes].filter(Boolean).join(' · '));
               source.dataset.standaloneLink='';source.href=reg.sourceUrl;if(/^https?:\/\//i.test(reg.sourceUrl||'')){source.target='_blank';source.rel='noopener noreferrer';}li.append(source);registrations.append(li);
            }
            row.append(details);
          }
          list.append(row);
        }
        return list;
      }
      if(entry.israeliBrands?.length){
        const panel=el('details','','drug-links drug-brands');
        panel.append(foldLabel('Israeli brands · '+entry.israeliBrands.length,'tag'),...brandGroups(entry.israeliBrands));body.prepend(panel);
        panel.open=entry.israeliBrands.length<=3;
      }
      if(entry.israeliCombinations?.length){
        const panel=el('details','','drug-links drug-brands');
        panel.append(foldLabel('Israeli combination products','tag'));
        for(const product of entry.israeliCombinations){
          panel.append(el('strong',product.ingredients.join(' + ')),brandRows(product.brands));
        }
        body.append(panel);
      }
      const sources = el('details', '', 'drug-links drug-sources');
      sources.append(foldLabel('References','link'));
      if(entry.classSource){
        const link=el('a',entry.classSource.label);
        link.href=entry.classSource.url;
        if(/^https?:\/\//i.test(entry.classSource.url||'')){link.target='_blank';link.rel='noopener noreferrer';}
        sources.append(link);
      }
      for (const s of entry.sources) {
        const page=s.page||(/^p\d+$/.test(s.anchor)?Number(s.anchor.slice(1)):null);
        if(!page)continue;
        const p=el('p'),link=el('a','Ch. '+s.chapter+' · p. '+page);
        link.href=passageURL(s);p.append(link);if(s.quote)p.append(' · ',el('q',s.quote));
        sources.append(p);withNotes(sources,s);
      }
      if(sources.children.length>1)body.append(sources);
      studyLines(entry,body,titleOf);
    }
    function entryRow(entry,selected,query){
      const row = el('details', '', 'drug-entry'); row.id = 'drug-' + entry.id; row.dataset.drugId = entry.id;
      const summary = el('summary'), name = el('strong', entry.displayName), meta = el('span', entry.kind === 'class' ? 'Drug class' : entry.class || (entry.bankOnly?'Question bank only':''), 'drug-class');
      name.dir='auto';meta.dir='auto';summary.append(name,meta);
      // The compact lookup already includes generic names, registered brands and combination names.
      // Keep the large references file for the moment the reader opens this medicine.
      if(query.text&&entry.kind==='drug'&&!query.test(HazzardSearchTerms.prepare([entry.displayName,entry.class].join(' ')),true)){
        const aliases=entry.displayName===entry.name?entry.aliases:[entry.name,...entry.aliases];
        const exact=aliases.find(name=>HazzardSearchTerms.normalize(name)===query.text);
        const found=exact?[exact]:aliases.filter(name=>query.test(HazzardSearchTerms.prepare(name),true));
        // One brand stands in the register once per strength: the bare name says it, at most three of them.
        const matched=found.filter(name=>!found.some(other=>other!==name&&name.startsWith(other))).slice(0,3);
        if(matched.length){
          const label=el('small','Matched name: ','drug-brand-match');
          label.append(el('bdi',matched.join(' · ')));summary.append(label);
        }
      }
      const body = el('div', '', 'drug-body'); row.append(summary, body);
      if (entry.id === selected || (entry.previousId && entry.previousId === selected)) { row.open = true; populateRow(row); }
      return row;
    }

    const letters=panel.querySelector('#drugLetters');
    const rail=letters.parentElement,bubble=rail.querySelector('output');
    let data,searchIndex,searchTimer=0;
    const batchSize=16,batchFor=new Map(),pendingRows=new WeakMap();
    function fill(batch){
      const draw=pendingRows.get(batch);
      if(!draw)return;
      pendingRows.delete(batch);
      batch.oncontentvisibilityautostatechange=null;
      draw();
    }
    // The preceding rows may have long names. Let them wrap before a jump.
    function prepareJump(batch){
      fill(batch);
      let n=0;
      for(let prev=batch?.previousElementSibling;prev&&n<batchSize;prev=prev.previousElementSibling){
        fill(prev);n+=prev.childElementCount;
      }
    }
    // Tab can cross a batch boundary without scrolling first, in either direction.
    panel.addEventListener('keydown',event=>{
      if(event.key!=='Tab')return;
      const current=event.target.closest('.drug-batch,.drug-letter-heading');
      if(current){
        const step=event.shiftKey?'previousElementSibling':'nextElementSibling';
        const next=current[step];
        fill(next?.matches('h2')?next[step]:next);
      }else if(event.shiftKey&&event.target===letters.firstElementChild)fill(results.lastElementChild);
      else if(!event.shiftKey&&event.target===input)fill(results.firstElementChild?.nextElementSibling);
    });

    const initial=name=>(normalize(name).replace(/^α/,'alpha').replace(/^β/,'beta').replace(/^μ/,'mu').match(/^[a-z]/)?.[0]||'#').toUpperCase();
    function flushSearch(){
      if(!searchTimer)return;
      clearTimeout(searchTimer);searchTimer=0;remember('');render();
    }
    function jumpLetter(letter,focus=false){
      flushSearch();
      const heading=results.querySelector('#drug-letter-'+CSS.escape(letter));
      if(heading){prepareJump(heading.nextElementSibling);heading.scrollIntoView({block:'start',behavior:'instant'});if(focus)heading.focus({preventScroll:true});}
    }
    let drag=null,letterFrame=0;
    function followLetter(){
      letterFrame=0;
      if(!drag||!letters.isConnected||rail.hidden)return;
      const rect=letters.getBoundingClientRect(),lastScroll=letters.scrollTop;
      if(drag.y<rect.top)letters.scrollTop-=12;
      if(drag.y>=rect.bottom)letters.scrollTop+=12;
      const y=Math.max(rect.top+1,Math.min(rect.bottom-1,drag.y));
      const x=Math.max(rect.left+1,Math.min(rect.right-1,drag.x));
      const button=document.elementFromPoint(x,y)?.closest('#drugLetters [data-letter]');
      if(button&&button.dataset.letter!==drag.letter){
        drag.letter=button.dataset.letter;
        bubble.textContent=drag.letter;bubble.hidden=false;
        bubble.style.top=(y-rail.getBoundingClientRect().top)+'px';
      }
      if(lastScroll!==letters.scrollTop)letterFrame=requestAnimationFrame(followLetter);
    }
    letters.addEventListener('pointerdown',event=>{
      if(!event.isPrimary||event.button!==0)return;
      event.preventDefault();
      letters.setPointerCapture(event.pointerId);
      drag={id:event.pointerId,x:event.clientX,y:event.clientY,letter:null};
      followLetter();
    });
    letters.addEventListener('pointermove',event=>{
      if(drag?.id!==event.pointerId)return;
      drag.x=event.clientX;drag.y=event.clientY;
      if(!letterFrame)followLetter();
    });
    letters.addEventListener('pointerup',event=>{
      if(drag?.id!==event.pointerId)return;
      if(drag.letter)jumpLetter(drag.letter);
    });
    letters.addEventListener('lostpointercapture',()=>{
      drag=null;bubble.hidden=true;cancelAnimationFrame(letterFrame);letterFrame=0;
    });
    letters.addEventListener('click',event=>{
      const button=event.target.closest('[data-letter]');
      if(button&&event.detail===0)jumpLetter(button.dataset.letter,true);
    });

    function terms(){
      if(searchIndex)return searchIndex;
      // Build the search text once, only if the reader types a query.
      searchIndex=new Map(data.entries.map(e=>{
        const aliases=(e.class||'').split(' / ').map(name=>data.classAliases.get(HazzardSearchTerms.normalize(name))||'');
        return [e.id,HazzardSearchTerms.prepare([e.displayName,e.displayName===e.name?'':e.name,e.class||'',...e.aliases,...aliases].join(' '))];
      }));
      return searchIndex;
    }
    function render(){
      if(!data)return;
      // Every row carries its own brands, so the typed words count alone here; a listed name (Aredia) still stands for its medicine.
      let query=HazzardSearchTerms.compile(input.value),layout='';
      const index=query.text?terms():null;
      // A renamed group is still asked for by its former id: an old link opens the group under its new name.
      const askedID=new URL(location.href).searchParams.get('drug');
      const selectedID=data.entries.find(e=>e.previousId===askedID)?.id||askedID;
      const select=q=>data.entries.filter(e=>(q.text||e.kind==='drug'||e.id===selectedID)&&
        (!index||q.test(index.get(e.id),!q.named)||e.id===selectedID));
      let matches=select(query);
      if(!matches.length){
        layout=HazzardSearchTerms.otherLayout(input.value);
        if(layout){
          query=HazzardSearchTerms.compile(layout);
          if(query.text)matches=select(query);
        }
      }
      const restoreDrug=history.state?.hazzardDrugState?.drugId===askedID?history.state.hazzardDrugState:null;
      const groups=new Map(),jumps=document.createDocumentFragment();
      batchFor.clear();
      for(const entry of matches){
        const letter=initial(entry.displayName.replace(/^\d+-valent\s+/i,''));if(!groups.has(letter))groups.set(letter,[]);
        groups.get(letter).push(entry);
      }
      // A short brand may be the first word of several combination
      // products. Put the exact medicine first and retain the A–Z rail.
      const sortedLetters=[...groups.keys()].sort();
      const exact=query.text&&HazzardSearchTerms.medicineMatch(layout||input.value)?.id;
      const leading=exact&&sortedLetters.find(letter=>groups.get(letter).some(e=>e.id===exact));
      if(leading){
        const group=groups.get(leading),at=group.findIndex(e=>e.id===exact);
        if(at>0)group.unshift(...group.splice(at,1));
      }
      for(const letter of sortedLetters){
        const jump=el('button',letter);jump.type='button';jump.dataset.letter=letter;jump.setAttribute('aria-label','Jump to '+letter);jumps.append(jump);
      }
      letters.replaceChildren(jumps);rail.hidden=groups.size<2;
      status.textContent=HazzardSearchTerms.countFor(matches.length.toLocaleString('en-GB')+(matches.length===1?' entry':' entries'),matches.length&&layout);
      if(!matches.length){results.replaceChildren(el('p','No matching drug or class.'));return;}
      const fragment=document.createDocumentFragment();
      const lazy=matches.length>48&&'oncontentvisibilityautostatechange' in results;
      let selected=null;
      const displayOrder=leading?[leading,...sortedLetters.filter(letter=>letter!==leading)]:sortedLetters;
      for(const letter of displayOrder){
        const heading=el('h2',letter,'drug-letter-heading');
        heading.id='drug-letter-'+letter;heading.tabIndex=-1;
        fragment.append(heading);
        const items=groups.get(letter);
        for(let i=0;i<items.length;i+=batchSize){
          const batch=el('div','','drug-batch');
          const rows=items.slice(i,i+batchSize);
          batch.style.setProperty('--batch-rows',rows.length);
          const first=batchFor.size<batchSize;
          for(const entry of rows){
            batchFor.set(entry.id,batch);
            if(entry.previousId)batchFor.set(entry.previousId,batch);
          }
          pendingRows.set(batch,()=>{
            batch.replaceChildren(...rows.map(entry=>{
              const row=entryRow(entry,selectedID,query);
              if(row.open)selected=row;
              return row;
            }));
          });
          if(!lazy||first&&!selectedID)fill(batch);
          else batch.oncontentvisibilityautostatechange=event=>{if(!event.skipped)fill(batch);};
          fragment.append(batch);
        }
      }
      if(selectedID){
        const target=batchFor.get(selectedID);
        if(target)prepareJump(target);
        else status.textContent=HazzardHealth.trouble.medicineMissing+' '+status.textContent;
      }
      results.replaceChildren(fragment);
      if(selected&&!restoreDrug)requestAnimationFrame(()=>{
        if(!selected.isConnected)return;
        selected.scrollIntoView({block:'start'});
        rowPromises.get(selected)?.then(()=>requestAnimationFrame(()=>showStudyStart(selected)));
      });
    }
    async function open(){
      status.textContent='Loading medicines…';
      try{
        data=await load();entriesById.clear();
        for(const entry of data.entries)entriesById.set(entry.id,entry);
        render();
        const saved=history.state?.hazzardDrugState;
        if(saved?.anchor&&saved.route===copy.dataset.drugRoute){
          prepareJump(batchFor.get(saved.anchor));
          restorePosition(results.querySelector('#drug-'+CSS.escape(saved.anchor)),saved);
        }
      }
      catch(error){
        status.textContent=HazzardHealth.plain(error,HazzardHealth.trouble.medicines);
        const retry=el('button','Retry');retry.onclick=open;results.replaceChildren(retry);
      }
    }
    input.oninput=()=>{
      if(!input.value.trim())filtered.clear();
      clearTimeout(searchTimer);searchTimer=setTimeout(()=>{searchTimer=0;remember('');render();},120);
    };
    HazzardControls.field(input,flushSearch);
    copy._drugsRemember=rememberOpenDrug;
    copy._drugsFlush=flushSearch;
    copy._drugsRestore=async(openKeys)=>{
      if(!Array.isArray(openKeys)||!openKeys.length)return;
      const wanted=new Set(openKeys),drugIds=new Set();
      for(const k of openKeys){
        if(k.startsWith('#drug-'))drugIds.add(k.slice(6));
        else if(k.startsWith('ds:')||k.startsWith('dsub:'))drugIds.add(k.split(':')[1]);
      }
      if(!drugIds.size)return;
      suppressRemember=true;
      const waits=[];
      try{
        for(const id of drugIds){
          prepareJump(batchFor.get(id));
          const row=results.querySelector('details.drug-entry[data-drug-id="'+CSS.escape(id)+'"]');
          if(!row)continue;
          row.open=true;
          waits.push(populateRow(row).then(()=>{
            if(!row.isConnected)return;
            for(const d of row.querySelectorAll('.drug-body details')){
              const key=d.dataset.drugSection?('ds:'+id+':'+d.dataset.drugSection):('dsub:'+id+':'+summaryKey(d.querySelector(':scope > summary')));
              if(wanted.has(key))d.open=true;
            }
          }));
        }
        await Promise.all(waits);
      }finally{suppressRemember=false;}
    };
    await open();
  }
  function getState() {
    const url = new URL(location.href);
    const scroller = document.getElementById('readerScroll');
    return {
      drugSearch: url.searchParams.get('drugSearch') || '',
      drugKind: url.searchParams.get('drugKind') || 'all',
      drug: url.searchParams.get('drug') || '',
      scrollTop: scroller?.scrollTop || 0
    };
  }
  function flush(host){host?._drugsFlush?.();}
  async function restorePlace(host,openKeys){if(host?._drugsRestore)await host._drugsRestore(openKeys);}
  return {mount,routeKey,getState,flush,restorePlace};
})();
