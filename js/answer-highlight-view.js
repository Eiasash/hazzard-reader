window.HazzardCreateAnswerHighlightView=({KEY, read, items, write})=>{
  let current=null;
  const bridge=()=>window.HazzardHighlighter;
  function available(){return !!(current?.root.isConnected&&!current.root.closest('[hidden]')&&!current.root.closest('[inert]'));}
  function regionIndex(root,region,optionIndex){
    if(region==='option'&&!root.querySelector('.mcq-option-explanation[data-option-index="'+optionIndex+'"] .mcq-option-reason'))return null;
    const ix=bridge().textIndex(root,n=>{
      if(n.parentElement.closest('.mcq-source-note,.mcq-explanation-icon,[data-prior-excerpt],[data-reader-metadata]'))return false;
      const block=n.parentElement.closest('.mcq-option-explanation');
      return region==='option'?!!block&&Number(block.dataset.optionIndex)===optionIndex&&!!n.parentElement.closest('.mcq-option-reason'):!block;
    });
    if(region==='option'){
      const lead=root.querySelector('.mcq-option-explanation[data-option-index="'+optionIndex+'"] .mcq-option-lead');
      const start=lead?ix.nodes.findIndex(n=>lead.contains(n)):-1;
      if(start>=0){let end=start+1;while(end<ix.nodes.length&&lead.contains(ix.nodes[end]))end++;
        ix.leadEnd=end;
        if(lead.dataset.previousOptionLead)ix.previousLead={start,end,old:lead.dataset.previousOptionLead};
      }
    }
    return ix;
  }
  // A prompt has its own language-bound regions. Explanation passages
  // retain their original main/option anchors whatever order is on screen.
  const language=q=>q.inHebrew?'he':'en';
  const inLanguage=(q,m)=>!m.language||m.language===language(q);
  function canonicalRoot(q){
    const root=document.createElement('div'),order=q.o.map((_,i)=>i);
    // A forced English Notebook visit must stay English when the device
    // defaults to Hebrew. Do not apply the preference to this projection again.
    const row=q.he&&!q.inHebrew?{...q,he:null,heStem:null}:q;
    root.innerHTML=HazzardMCQ.explanationSection(row,order);
    if(!q.he)return root.firstElementChild.firstElementChild;
    const wrapper=document.createElement('div');
    wrapper.dataset.markPrompt='';
    wrapper.innerHTML='<div class="mcq-stem">'+HazzardMCQ.stemHTML(row)+'</div>'+HazzardMCQ.optionRowsHTML({q:row,order});
    wrapper.append(root.firstElementChild);
    return wrapper;
  }
  function findAnchor(text,m){
    return bridge().uniqueAnnotationOffset(text,m);
  }
  function clearPaint(root){clearPointBadges(root);root.querySelectorAll('[data-prior-excerpt]').forEach(e=>e.remove());for(const span of root.querySelectorAll('[data-answer-highlight]')){const parent=span.parentNode;span.replaceWith(...span.childNodes);parent.normalize();}}
  function quoteOnPage(ix,m){
    if(!ix)return null;
    const exact=findAnchor(ix.s,m);
    if(exact>=0)return {start:exact,end:exact+m.text.length};
    if(ix.s.includes(m.text))return null;
    // Earlier exports include invisible word joiners and direction marks.
    // Only accept a unique match after removing those layout characters.
    const layout=/[\u2060\u200e\u200f]/g,needle=m.text.replace(layout,'');
    if(!needle)return null;
    const plain=ix.s.replace(layout,''),at=plain.indexOf(needle);
    if(at<0||plain.indexOf(needle,at+1)>=0)return null;
    const offsets=[];
    for(let i=0;i<ix.s.length;i++)if(!'\u2060\u200e\u200f'.includes(ix.s[i]))offsets.push(i);
    return {start:offsets[at],end:offsets[at+needle.length-1]+1};
  }
  function previousLeadMatch(ix,mark){
    const lead=ix?.previousLead;if(!lead)return null;
    const old=ix.s.slice(0,lead.start)+lead.old+ix.s.slice(lead.end);
    const at=findAnchor(old,mark),end=at+mark.text.length;
    if(at<0||at>=lead.start+lead.old.length||end<=lead.start)return null;
    // A former option paraphrase corresponds to this one option in the published paper.
    return {start:Math.min(at,lead.start),end:Math.max(lead.end,end+lead.end-lead.start-lead.old.length)};
  }
  function indexedRegions(root,q){
    const prompt=root.hasAttribute('data-mark-prompt');
    const explanation=prompt?root.querySelector('.mcq-explanation'):root;
    const regions=explanation?[null,...q.o.keys()].map(option=>({option,ix:regionIndex(explanation,option===null?'main':'option',option)})).filter(r=>r.ix):[];
    if(prompt){
      const add=(option,node)=>{if(node)regions.push({option,ix:bridge().textIndex(node)})};
      add('stem',root.querySelector('.mcq-stem'));
      for(const row of root.querySelectorAll('.mcq-option[data-option]'))add('choice:'+row.dataset.option,row.querySelector('.mcq-mixed'));
    }
    return regions;
  }
  function locatePassage(q,regions,mark){
    if(!inLanguage(q,mark))return null;
    const option=mark.prompt?(mark.region==='main'?'stem':'choice:'+mark.optionIndex):mark.region==='option'?mark.optionIndex:null;
    const original=regions.find(r=>r.option===option);
    if(mark.prompt){
      const hit=quoteOnPage(original?.ix,mark);
      return hit?{option,...hit}:null;
    }
    const match=quoteOnPage(original?.ix,mark)||(!q.inHebrew&&previousLeadMatch(original?.ix,mark));
    if(match)return {option,...match};
    // Equal matches in the original region must never fall through to an
    // unrelated option or be resolved by the first match in reading order.
    if(original?.ix.s.includes(mark.text))return null;
    const rules=window.HazzardAnswerPassageAliases?.[q.id]?.[option??'main']||[];
    const clean=text=>text.replace(/[\u2060\u200e\u200f]/g,'');
    const alias=rules.find(rule=>rule.from===clean(mark.text));
    if(alias){
      const targetOption=alias.region===undefined?option:alias.region==='main'?null:Number(alias.region);
      const target=regions.find(r=>r.option===targetOption);
      if(target){
        const wanted={text:alias.to,prefix:'',suffix:''};
        const found=clean(target.ix.s).split(alias.to).length===2?quoteOnPage(target.ix,wanted):previousLeadMatch(target.ix,wanted);
        if(found)return {option:targetOption,...found};
      }
    }
    const elsewhere=regions.filter(r=>r!==original&&typeof r.option!=='string').flatMap(r=>{
      const found=quoteOnPage(r.ix,mark);return found?[{option:r.option,...found}]:[];
    });
    if(elsewhere.length)return elsewhere.length===1?elsewhere[0]:null;
    // Word-based recovery is confined to the original question and option.
    const nearby=bridge()?.nearestSavedPassage(mark,original?.ix,true);
    return nearby?.end?{option,...nearby}:null;
  }
  function repaint(){
    if(!current||!bridge())return;clearPaint(current.root);
    const explanation=current.root.matches('.mcq-explanation')?current.root:current.root.querySelector('.mcq-explanation');
    const records=items().filter(m=>m.questionId===current.q.id&&inLanguage(current.q,m)&&(explanation||m.prompt));
    if(!records.length)return;
    const canonical=indexedRegions(canonicalRoot(current.q),current.q);
    const displayed=indexedRegions(current.root,current.q);
    const pieces=new Map();
    for(const m of records){
      const match=locatePassage(current.q,canonical,m);
      const ix=match&&displayed.find(r=>r.option===match.option)?.ix;
      if(!ix){
        // Keep the original saved words visible when a release revises their sentence.
         const host=explanation?.querySelector('.mcq-mixed')||explanation||current.root;
         let archive=host.querySelector(':scope > [data-prior-excerpt]');
         if(!archive){
           archive=document.createElement('div');archive.dataset.priorExcerpt='';archive.dataset.readerMetadata='highlight';
           const caption=document.createElement('small');caption.dir='ltr';caption.lang='en';caption.textContent=HazzardAnswerHighlights.EARLIER_TEXT;
           archive.append(caption);host.append(archive);
         }
         const excerpt=document.createElement('p');
        const span=document.createElement('span');span.className='hl-range';span.dataset.marked=m.colour;span.dataset.answerHighlight=m.id;
        span.style.setProperty('--mark-colour','var(--hl-'+m.colour+')');span.dir='auto';span.textContent=m.text;
        if(/\(pp?\.\s*$/i.test(m.text)){
          const tail=/^\s*\d+(?:\s*[–,-]\s*\d+)*\)/.exec(m.suffix);
          span.textContent=tail?m.text+tail[0]:m.text.replace(/\s*\(pp?\.\s*$/i,'').trimEnd();
        }
         excerpt.append(span);archive.append(excerpt);
        continue;
      }
      const spans=bridge().wrapIndexRange(ix,match.start,match.end,m.id,m.colour,pieces);
      for(const span of spans)span.dataset.answerHighlight=m.id;
      if(spans.length){
        if(m.note?.trim())spans.at(-1).dataset.noted=m.id;
        spans[0].dataset.markKey=m.id;
        if(!spans[0].closest('button')){spans[0].tabIndex=0;spans[0].setAttribute('role','button');}
        if(m.number){spans[0].dataset.point=m.number;spans[0].dataset.pointInk=m.colour;}}
    }
    bridge()?.paintFlashcardMarks(current.root);
    syncPointBadges(current.root);
  }
  function selection(range){
    if(!available()||!bridge())return null;
    if(!range){const sel=getSelection();if(!sel||sel.isCollapsed||sel.rangeCount!==1)return null;range=sel.getRangeAt(0);}
    if(!current.root.contains(range.startContainer)||!current.root.contains(range.endContainer))return null;
    // Main prose can start above the choices and continue below them. Intersect
    // the same drag with each region, in the displayed order, before repainting.
    const source=indexedRegions(canonicalRoot(current.q),current.q),parts=[];
    for(const {option,ix} of indexedRegions(current.root,current.q)){
      const {start,end}=bridge().bookOffsets(ix,range);
      if(end<=start)continue;
      const canonical=source.find(r=>r.option===option)?.ix;
      if(!canonical||canonical.s.length!==ix.s.length)return null;
      const span=trimHighlightSpan(canonical.s,start,end);
      if(span)parts.push({option,start:span[0],end:span[1],node:ix.nodes[span[0]]});
    }
    parts.sort((a,b)=>a.node===b.node?a.start-b.start:a.node.compareDocumentPosition(b.node)&Node.DOCUMENT_POSITION_FOLLOWING?-1:1);
    return parts.length?{questionId:current.q.id,language:language(current.q),source,parts}:null;
  }
  function questionPoints(value){
    if(!current)return [];
    const source=indexedRegions(canonicalRoot(current.q),current.q),points=[];
    // A Trap in the main region follows the options. Number by the first
    // painted character on this screen, independent of the saved option index.
    const shown=indexedRegions(current.root,current.q),positions=bridge().textIndex(current.root);
    for(const [id,mark] of Object.entries(value.items)){
      if(mark.removed||!mark.number||mark.questionId!==current.q.id)continue;
      const hit=locatePassage(current.q,source,mark);if(!hit)continue;
      const ix=shown.find(r=>r.option===hit.option)?.ix;
      if(!ix?.nodes[hit.start])continue;
      const position=i=>positions.first.get(ix.nodes[i])+i-ix.first.get(ix.nodes[i]);
      points.push({id,mark,start:position(hit.start),end:position(hit.end-1)+1});
    }
    return points;
  }
  function anchor(q,option,ix,left){
    const prompt=typeof option==='string',stem=option==='stem';
    const index=stem?null:prompt?Number(option.slice('choice:'.length)):option;
    // The rationale stays in its published language. Only a marked
    // translated heading (or the prompt itself) follows the switch.
    const local=q.he&&(prompt||left<ix.leadEnd);
    return {region:index===null?'main':'option',...(index===null?{}:{optionIndex:index}),
      ...(prompt?{prompt:true}:{}),...(local?{language:language(q)}:{})};
  }
  function numberItem(value,id){
    const mark=value.items[id];mark.number=1;
    const pts=questionPoints(value),self=pts.find(p=>p.id===id);
    if(!self)return;
    const others=pts.filter(p=>p.id!==id);
    mark.colour=pointRunColour(others,self.start,self.end)||mark.colour;
    mark.number=nextPointNumber(others,self.start,self.end);
    renumberPointRun(pts,id,'updatedAt');
  }
  function changeRegion(value,source,{option,start,end},colour){
    const regionIx=source.find(r=>r.option===option).ix,text=regionIx.s,items=[];
    for(const [id,item] of Object.entries(value.items)){
      if(item.removed||item.questionId!==current.q.id)continue;
      const found=locatePassage(current.q,source,item);
      if(found&&found.option===option)items.push({id,mark:item,start:found.start,end:found.end});
    }
    const sameBlock=sameBlockForIndex(regionIx);
    const plan=planHighlightStroke(text,start,end,items,{colour,sameBlock}),now=Date.now();
    if(plan.noChange){
      if(plan.openItem){
        const choices=(plan.choices||[plan.openItem]).map(i=>['answer',i.id]);
        return {changed:false,open:plan.openItem.id,choices};
      }
      return {changed:false};
    }
    const reusedIds=new Set(),created=[];
    for(const piece of plan.create){
      const group=piece.group||[];
      const chosen=group.find(i=>!reusedIds.has(i.id)&&window.HazzardFlashcardReading?.hasHighlight(HazzardFlashcardReading.highlightId('bank','answer',i.id)))
        ||group.find(i=>!reusedIds.has(i.id));
      if(chosen){piece.reuseId=chosen.id;piece.reuseAt=chosen.mark.at;reusedIds.add(chosen.id);}
    }
    for(const item of plan.consumed){
      if(!reusedIds.has(item.id))value.items[item.id]={...item.mark,removed:true,updatedAt:Math.max(now,item.mark.updatedAt+1)};
    }
    function put(left,right,fields,id='a'+crypto.randomUUID()){
      const {optionIndex:previousOption,...rest}=fields;
      value.items[id]={...rest,questionId:current.q.id,...anchor(current.q,option,regionIx,left),
        text:text.slice(left,right),prefix:text.slice(Math.max(0,left-48),left),suffix:text.slice(right,right+48),
        at:fields.at??now,updatedAt:Math.max(now,(value.items[id]?.updatedAt||0)+1),removed:false};
      created.push(id);
    }
    for(const piece of plan.create){
      const fields={colour};
      if(piece.reuseAt!==undefined)fields.at=piece.reuseAt;
      if(piece.notes.length)fields.note=piece.notes.join('\n');
      put(piece.start,piece.end,fields,piece.reuseId);
    }
    return {changed:true,consumedIds:new Set(plan.consumed.map(i=>i.id)),created};
  }
  function saveSelection(colour,stroke,number=false){
    if(!stroke||!available()||stroke.questionId!==current.q.id||stroke.language!==language(current.q))return false;
    const value=read(),before=structuredClone(value.items),consumed=new Set(),created=[];
    let changed=false,existing;
    for(const part of stroke.parts){
      const result=changeRegion(value,stroke.source,part,colour);
      if(result.open)existing??=result;
      if(!result.changed)continue;
      changed=true;created.push(...result.created);
      for(const id of result.consumedIds)consumed.add(id);
    }
    if(!changed)return existing||false;
    if(number)for(const id of created)numberItem(value,id);
    write(value,consumed);
    return Object.assign(undoAnswerChange(before,value),{created});
  }
  function eraseRange(range){
    const stroke=selection(range);
    if(!stroke)return null;
    const {source,parts}=stroke;
    const value=read(),before=structuredClone(value.items),hitIds=[];
    for(const [id,item] of Object.entries(value.items)){
      if(item.removed||item.questionId!==current.q.id)continue;
      const found=locatePassage(current.q,source,item);
      if(!found)continue;
      const span=parts.find(p=>p.option===found.option);
      if(span&&found.start<span.end&&found.end>span.start)hitIds.push(id);
    }
    if(!hitIds.length)return {count:0,undo:null};
    const prevPts=questionPoints(value),now=Date.now();
    for(const id of hitIds){
      value.items[id]={...value.items[id],removed:true,updatedAt:Math.max(now,value.items[id].updatedAt+1)};
    }
    if(hitIds.some(id=>before[id]?.number))renumberAfterPointRemoval(prevPts,hitIds,'updatedAt');
    write(value);
    return {count:hitIds.length,undo:undoAnswerChange(before,value)};
  }
  function attach(root,q,order){
    if(root&&q?.he){
      q=HazzardMCQ.displayQuestion(q);
      root=root.closest('[data-mark-prompt]')||root;
    }
    current=root&&q?{root,q,order}:null;
    if(root&&q){
      repaint();
      bridge()?.disableTextDrag(root);
      if(!window.HazzardAnswerPassageAliases&&window.HazzardLoadScript&&items().some(m=>m.questionId===q.id)){
        window.HazzardLoadScript('js/answer-passage-aliases.js').then(()=>{
          if(current?.root===root&&current?.q?.id===q.id){repaint();dispatchEvent(new Event('hazzard-answer-highlights-ready'));}
        }).catch(()=>{});
      }
    }
    dispatchEvent(new Event('hazzard-answer-highlights-ready'));
  }
  async function notebookItems(passage){
    const marks=items();if(!marks.length)return [];
    if(!window.HazzardAnswerPassageAliases&&window.HazzardLoadScript)await window.HazzardLoadScript('js/answer-passage-aliases.js');
    const [catalog,evidence]=await Promise.all([HazzardQuestionData.catalog(),HazzardEvidence.load()]),map=new Map(catalog.map(q=>[q.id,q]));
    await HazzardQuestionData.hydrate([...new Set(marks.map(m=>map.get(m.questionId)).filter(Boolean))]);
    const indexed=new Map();
    return marks.map(m=>{
      const q=map.get(m.questionId),ref=evidence.questions[m.questionId];let chapter=null,sitting=null,sittingLabel='',questionNumber=null,label=m.questionId,unplaced=true,context=null;
      if(q){const hazzard=/^Hazzard(?: practice)?$/i.test(q.sourceType||'')||!q.sourceType&&(/Hazzard/i.test(q.ref||'')||/^\d+$/.test(q.chapter||'')&&!q.law&&!q.suppliedArticle);if(hazzard)chapter=(ref?.chapters?.length?ref.chapters:[q.bookChapter||q.chapter]).map(String).find(c=>/^\d+$/.test(c))||null;
        label=HazzardMCQ.sourceLabel(q);if(q.kind==='past'){sitting=ref?.sitting||q.t||null;sittingLabel=HazzardEvidence.sittingLabel(sitting);questionNumber=q.examNumber??ref?.number??null;}
        if(HazzardQuestionData.ready(q)){
          const row=q.he?HazzardMCQ.displayQuestion(q,m.language||'en'):q;
          const key=q.id+'/'+language(row);
          if(!indexed.has(key))indexed.set(key,indexedRegions(canonicalRoot(row),row));
          const regions=indexed.get(key),hit=locatePassage(row,regions,m);
          unplaced=!hit;
          if(hit){
            const regionIx=regions.find(r=>r.option===hit.option)?.ix;
            if(regionIx&&passage)context=passage(regionIx,hit.start,hit.end);
          }
        }
      }
      return {...m,context,chapter,sitting,sittingLabel,questionNumber,label,unplaced};
    });
  }
  let lastAnswerRaw=null;
  const syncAnswerPaint=()=>{lastAnswerRaw=HazzardStorage.storedValue(KEY);repaint();};
  addEventListener('hazzard-answer-highlights-change',()=>{syncAnswerPaint();dispatchEvent(new Event('hazzard-answer-highlights-ready'));});
  addEventListener('storage',e=>{if(e.key===KEY){syncAnswerPaint();dispatchEvent(new Event('hazzard-answer-highlights-change'));}});
  addEventListener('pageshow',e=>{if(e.persisted)syncAnswerPaint();});
  const resumeAnswerPaint=()=>{if(!document.hidden&&current&&HazzardStorage.storedValue(KEY)!==lastAnswerRaw)syncAnswerPaint();};
  document.addEventListener('visibilitychange',resumeAnswerPaint);
  addEventListener('resume',resumeAnswerPaint);
  function edit(id,fields,original){
    const value=read(),mark=value.items[id];
    if(!mark||mark.removed||mark.updatedAt!==original.updatedAt)throw Error(HazzardHealth.trouble.changedHighlight);
    const before=(!fields||Object.hasOwn(fields,'colour')||Object.hasOwn(fields,'number'))?structuredClone(value.items):null;
    if(fields){
      const prevPts=Object.hasOwn(fields,'number')&&!fields.number&&mark.number?questionPoints(value):null;
      const next={...mark,...fields,updatedAt:Math.max(Date.now(),mark.updatedAt+1)};
      if(Object.hasOwn(fields,'number')){
        if(!fields.number){
          delete next.number;delete next.restart;
          value.items[id]=next;
          if(prevPts)renumberAfterPointRemoval(prevPts,id,'updatedAt');
        }else if(!mark.number){
          value.items[id]=next;
          numberItem(value,id);
        }else{
          value.items[id]=next;
        }
      }else{
        value.items[id]=next;
      }
      if(Object.hasOwn(fields,'colour')&&next.number){
        recolourPointRun(questionPoints(value),id,next.colour,'updatedAt');
      }
      write(value);return before?undoAnswerChange(before,value):null;
    }
    const prevPts=mark.number?questionPoints(value):null;
    value.items[id]={...mark,removed:true,updatedAt:Math.max(Date.now(),mark.updatedAt+1)};
    if(prevPts)renumberAfterPointRemoval(prevPts,id,'updatedAt');
    write(value);return undoAnswerChange(before,value);
  }
  function restartAtOne(id,original){
    const value=read(),mark=value.items[id];
    if(!mark||mark.removed||mark.updatedAt!==original.updatedAt)throw Error(HazzardHealth.trouble.changedHighlight);
    const before=structuredClone(value.items);
    if(mark.restart){
      delete mark.restart;mark.updatedAt=Math.max(Date.now(),mark.updatedAt+1);
      renumberPointRun(questionPoints(value),id,'updatedAt');
    }else restartPointsFrom(questionPoints(value),id,'updatedAt');
    write(value);return undoAnswerChange(before,value);
  }
  function undoAnswerChange(before,value){
    const keys=Object.keys(value.items).filter(key=>JSON.stringify(before[key])!==JSON.stringify(value.items[key]));
    window.HazzardDebug?.study?.changed(before,value.items,keys);

    return ()=>{
      const latest=read();
      if(keys.some(key=>JSON.stringify(latest.items[key])!==JSON.stringify(value.items[key])))throw Error(HazzardHealth.trouble.undoHighlight);
      for(const key of keys){
        latest.items[key]={...(before[key]||{...latest.items[key],removed:true}),updatedAt:Math.max(Date.now(),latest.items[key].updatedAt+1)};
      }
      write(latest);
      window.HazzardDebug?.study?.changed(value.items,latest.items,keys);
    };
  }
  return {selection, saveSelection, eraseRange, attach, notebookItems, edit, restartAtOne};
};
