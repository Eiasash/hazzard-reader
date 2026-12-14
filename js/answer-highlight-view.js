window.HazzardCreateAnswerHighlightView=({KEY, read, items, write})=>{
  let current=null;
  const bridge=()=>window.HazzardHighlighter;
  function available(){return !!(current?.root.isConnected&&!current.root.closest('[hidden]')&&!current.root.closest('[inert]'));}
  function regionIndex(root,region,optionIndex){
    if(region==='option'&&!root.querySelector('.mcq-option-explanation[data-option-index="'+optionIndex+'"] .mcq-option-reason'))return null;
    const ix=bridge().textIndex(root,n=>{
      if(n.parentElement.closest('.mcq-source-note,.mcq-explanation-icon,[data-answer-heading],[data-prior-excerpt],[data-reader-metadata]'))return false;
      const block=n.parentElement.closest('.mcq-option-explanation');
      return region==='option'?!!block&&Number(block.dataset.optionIndex)===optionIndex&&!!n.parentElement.closest('.mcq-option-reason'):!block;
    });
    if(region==='option'){
      const lead=root.querySelector('.mcq-option-explanation[data-option-index="'+optionIndex+'"] [data-previous-option-lead]');
      const start=lead?ix.nodes.findIndex(n=>lead.contains(n)):-1;
      if(start>=0){let end=start+1;while(end<ix.nodes.length&&lead.contains(ix.nodes[end]))end++;
        ix.previousLead={start,end,old:lead.dataset.previousOptionLead};
      }
    }
    return ix;
  }
  function canonicalRoot(q){const root=document.createElement('div');root.innerHTML=HazzardMCQ.explanationHTML(q,q.o.map((_,i)=>i));return root;}
  function findAnchor(text,m){
    let best=-1,score=-1,from=0,at;
    while((at=text.indexOf(m.text,from))!==-1){let n=0;const pre=text.slice(Math.max(0,at-m.prefix.length),at),suf=text.slice(at+m.text.length,at+m.text.length+m.suffix.length);for(let i=1;i<=pre.length&&pre[pre.length-i]===m.prefix[m.prefix.length-i];i++)n++;for(let i=0;i<suf.length&&suf[i]===m.suffix[i];i++)n++;if(n>score){best=at;score=n;}from=at+1;}
    return best;
  }
  function clearPaint(root){clearPointBadges(root);root.querySelectorAll('[data-prior-excerpt]').forEach(e=>e.remove());for(const span of root.querySelectorAll('[data-answer-highlight]')){const parent=span.parentNode;span.replaceWith(...span.childNodes);parent.normalize();}}
  function quoteOnPage(ix,m){
    if(!ix)return null;
    const exact=findAnchor(ix.s,m);
    if(exact>=0)return {start:exact,end:exact+m.text.length};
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
    return [null,...q.o.keys()].map(option=>({option,ix:regionIndex(root,option===null?'main':'option',option)})).filter(r=>r.ix);
  }
  function locatePassage(q,regions,mark){
    const option=mark.region==='option'?mark.optionIndex:null;
    const original=regions.find(r=>r.option===option);
    const match=quoteOnPage(original?.ix,mark)||previousLeadMatch(original?.ix,mark);
    if(match)return {option,...match};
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
    const elsewhere=regions.filter(r=>r!==original).flatMap(r=>{
      const found=quoteOnPage(r.ix,mark);return found?[{option:r.option,...found}]:[];
    });
    if(elsewhere.length)return elsewhere.length===1?elsewhere[0]:null;
    // Word-based recovery is confined to the original question and option.
    const nearby=bridge()?.nearestSavedPassage(mark,original?.ix,true);
    return nearby?.end?{option,...nearby}:null;
  }
  function repaint(){
    if(!current||!bridge())return;clearPaint(current.root);
    const records=items().filter(m=>m.questionId===current.q.id);
    if(!records.length)return;
    const canonical=indexedRegions(canonicalRoot(current.q),current.q);
    const displayed=indexedRegions(current.root,current.q);
    const pieces=new Map();
    for(const m of records){
      const match=locatePassage(current.q,canonical,m);
      const ix=match&&displayed.find(r=>r.option===match.option)?.ix;
      if(!ix){
        // Keep the original saved words visible when a release revises their sentence.
         const host=current.root.querySelector('.mcq-mixed')||current.root;
         let archive=host.querySelector(':scope > [data-prior-excerpt]');
         if(!archive){
           archive=document.createElement('div');archive.dataset.priorExcerpt='';archive.dataset.readerMetadata='highlight';
           const caption=document.createElement('small');caption.dir='ltr';caption.lang='en';caption.textContent='Saved from an earlier explanation';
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
      if(spans.length){spans[0].dataset.markKey=m.id;spans[0].tabIndex=0;spans[0].setAttribute('role','button');if(m.number){spans[0].dataset.point=m.number;spans[0].dataset.pointInk=m.colour;}}
    }
    bridge()?.paintFlashcardMarks(current.root);
    syncPointBadges(current.root);
  }
  function regions(){if(!current||!bridge())return [];const source=canonicalRoot(current.q),out=[{region:'main'}];for(const optionIndex of new Set([...source.querySelectorAll('.mcq-option-explanation')].map(block=>Number(block.dataset.optionIndex))))out.push({region:'option',optionIndex});return out.map(r=>({...r,text:regionIndex(source,r.region,r.optionIndex)?.s||''}));}
  function selection(range){
    if(!available()||!bridge())return null;
    if(!range){const sel=getSelection();if(!sel||sel.isCollapsed||sel.rangeCount!==1)return null;range=sel.getRangeAt(0);}
    if(!current.root.contains(range.startContainer)||!current.root.contains(range.endContainer))return null;
    const parent=n=>n.nodeType===Node.ELEMENT_NODE?n:n.parentElement;
    const a=parent(range.startContainer).closest('.mcq-option-explanation'),b=parent(range.endContainer).closest('.mcq-option-explanation');
    if(a!==b)return null;
    const region=a?'option':'main',optionIndex=a?Number(a.dataset.optionIndex):undefined,shown=regionIndex(current.root,region,optionIndex),canonical=regionIndex(canonicalRoot(current.q),region,optionIndex);
    if(!shown||!canonical||shown.s.length!==canonical.s.length)return null;
    const selected=[];for(let i=0;i<shown.nodes.length;i++){const n=shown.nodes[i],o=shown.offs[i];if(range.comparePoint(n,o)>=0&&range.comparePoint(n,o+1)<=0)selected.push(i);}
    if(!selected.length)return null;let start=selected[0],end=selected[selected.length-1]+1;
    while(start<end&&/\s/.test(canonical.s[start]))start++;while(end>start&&/\s/.test(canonical.s[end-1]))end--;if(start===end)return null;
    return {questionId:current.q.id,region,...(a?{optionIndex}:{}),text:canonical.s.slice(start,end),prefix:canonical.s.slice(Math.max(0,start-48),start),suffix:canonical.s.slice(end,end+48)};
  }
  function questionPoints(value){
    if(!current)return [];
    const source=indexedRegions(canonicalRoot(current.q),current.q),points=[];
    let base=0;const bases=new Map();
    for(const option of [null,...current.order]){
      const ix=source.find(r=>r.option===option)?.ix;if(!ix)continue;
      bases.set(option,base);base+=ix.s.length+1;
    }
    for(const [id,mark] of Object.entries(value.items)){
      if(mark.removed||!mark.number||mark.questionId!==current.q.id)continue;
      const hit=locatePassage(current.q,source,mark);if(!hit)continue;
      const offset=bases.get(hit.option);points.push({id,mark,start:offset+hit.start,end:offset+hit.end});
    }
    return points;
  }
  function changeRegion(value,mark,colour){
    const source=indexedRegions(canonicalRoot(current.q),current.q),hit=locatePassage(current.q,source,mark);
    if(!hit)return {changed:false};
    const {start,end,option}=hit,regionIx=source.find(r=>r.option===option).ix,text=regionIx.s,items=[];
    for(const [id,item] of Object.entries(value.items)){
      if(item.removed||item.questionId!==mark.questionId)continue;
      const found=locatePassage(current.q,source,item);
      if(found&&found.option===option)items.push({id,mark:item,start:found.start,end:found.end});
    }
    const sameBlock=sameBlockForIndex(regionIx);
    let pts=null,regionOffset=0;
    if(mark.number){
      pts=questionPoints(value);
      for(const opt of [null,...current.order]){if(opt===option)break;const r=source.find(x=>x.option===opt)?.ix;if(r)regionOffset+=r.s.length+1;}
    }
    const strokeColour=mark.number?resolvePointStrokeColour(text,start,end,items,{colour,sameBlock,allPoints:pts,offset:regionOffset}):colour;
    const plan=planHighlightStroke(text,start,end,items,{colour:strokeColour,numbered:Boolean(mark.number),sameBlock}),now=Date.now();
    if(plan.noChange){
      if(plan.openItem){
        const choices=(plan.choices||[plan.openItem]).map(i=>['answer',i.id]);
        return {changed:false,open:plan.openItem.id,choices};
      }
      return {changed:false};
    }
    const reusedIds=new Set();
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
      value.items[id]={...rest,questionId:mark.questionId,region:option===null?'main':'option',...(option===null?{}:{optionIndex:option}),
        text:text.slice(left,right),prefix:text.slice(Math.max(0,left-48),left),suffix:text.slice(right,right+48),
        at:fields.at??now,updatedAt:Math.max(now,(value.items[id]?.updatedAt||0)+1),removed:false};
      return id;
    }
    if(mark.number){
      const consumedIds=new Set(plan.consumed.map(i=>i.id));
      pts=pts.filter(p=>!consumedIds.has(p.id));
    }
    const createdIds=[];
    for(const piece of plan.create){
      const fields={colour:strokeColour};
      if(piece.reuseAt!==undefined)fields.at=piece.reuseAt;
      if(piece.notes.length)fields.note=piece.notes.join('\n');
      if(mark.number){
        if(piece.restart)fields.restart=true;
        fields.number=nextPointNumber(pts,regionOffset+piece.start,regionOffset+piece.end);
      }
      const id=put(piece.start,piece.end,fields,piece.reuseId);
      if(mark.number){
        pts.push({id,mark:value.items[id],start:regionOffset+piece.start,end:regionOffset+piece.end});
        createdIds.push(id);
      }
    }
    if(mark.number&&createdIds.length){
      for(const id of createdIds)renumberPointRun(pts,id,'updatedAt');
    }
    return {changed:true,consumedIds:new Set(plan.consumed.map(i=>i.id))};
  }
  function saveSelection(colour,mark){
    if(!mark||!available()||mark.questionId!==current.q.id)return false;
    const value=read(),before=structuredClone(value.items),res=changeRegion(value,mark,colour);
    if(!res?.changed)return res?.open?{open:res.open,choices:res.choices}:false;
    write(value,res.consumedIds);return undoAnswerChange(before,value);
  }
  function eraseRange(range){
    if(!range||!available()||!bridge())return null;
    if(!current.root.contains(range.startContainer)||!current.root.contains(range.endContainer))return null;
    const source=indexedRegions(canonicalRoot(current.q),current.q),displayed=indexedRegions(current.root,current.q);
    const spansByOption=new Map();
    for(const {option,ix:shown} of displayed){
      const canonical=source.find(r=>r.option===option)?.ix;
      if(!canonical||shown.s.length!==canonical.s.length)continue;
      let first=-1,last=-1;
      for(let i=0;i<shown.nodes.length;i++){
        const n=shown.nodes[i],o=shown.offs[i];
        if(range.comparePoint(n,o)>=0&&range.comparePoint(n,o+1)<=0){
          if(first<0)first=i;
          last=i;
        }
      }
      if(first<0)continue;
      const span=trimHighlightSpan(canonical.s,first,last+1);
      if(span)spansByOption.set(option,span);
    }
    if(!spansByOption.size)return null;
    const value=read(),before=structuredClone(value.items),hitIds=[];
    for(const [id,item] of Object.entries(value.items)){
      if(item.removed||item.questionId!==current.q.id)continue;
      const found=locatePassage(current.q,source,item);
      if(!found)continue;
      const span=spansByOption.get(found.option);
      if(span&&found.start<span[1]&&found.end>span[0])hitIds.push(id);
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
  async function notebookItems(){
    const marks=items();if(!marks.length)return [];
    if(!window.HazzardAnswerPassageAliases&&window.HazzardLoadScript)await window.HazzardLoadScript('js/answer-passage-aliases.js');
    const [catalog,evidence]=await Promise.all([HazzardQuestionData.catalog(),HazzardEvidence.load()]),map=new Map(catalog.map(q=>[q.id,q]));
    await HazzardQuestionData.hydrate([...new Set(marks.map(m=>map.get(m.questionId)).filter(Boolean))]);
    const indexed=new Map();
    const bareOption=/^[א-תA-Da-d][.)]?$/u;
    const cleanDisplay=text=>String(text||'').replace(/[\u2060\u200e\u200f]/g,'').replace(/\s+/g,' ').trim();
    return marks.map(m=>{
      const q=map.get(m.questionId),ref=evidence.questions[m.questionId];let chapter=null,sitting=null,sittingLabel='',questionNumber=null,label=m.questionId,unplaced=true,displayText=m.text;
      if(q){const hazzard=/^Hazzard(?: practice)?$/i.test(q.sourceType||'')||!q.sourceType&&(/Hazzard/i.test(q.ref||'')||/^\d+$/.test(q.chapter||'')&&!q.law&&!q.suppliedArticle);if(hazzard)chapter=(ref?.chapters?.length?ref.chapters:[q.bookChapter||q.chapter]).map(String).find(c=>/^\d+$/.test(c))||null;
        label=HazzardMCQ.sourceLabel(q);if(q.kind==='past'){sitting=ref?.sitting||q.t||null;sittingLabel=HazzardEvidence.sittingLabel(sitting);questionNumber=q.examNumber??ref?.number??null;}
        if(!indexed.has(q.id))indexed.set(q.id,indexedRegions(canonicalRoot(q),q));
        const regions=indexed.get(q.id),hit=locatePassage(q,regions,m);
        unplaced=!hit;
        if(hit){
          const regionIx=regions.find(r=>r.option===hit.option)?.ix;
          const live=regionIx?cleanDisplay(regionIx.s.slice(hit.start,hit.end)):'';
          if(live&&live.length>cleanDisplay(displayText).length)displayText=live;
        }
        if(/\(pp?\.\s*$/i.test(displayText)){
          const tail=/^\s*\d+(?:\s*[–,-]\s*\d+)*\)/.exec(m.suffix||'');
          displayText=tail?displayText+tail[0]:displayText.replace(/\s*\(pp?\.\s*$/i,'').trimEnd();
        }
        if(bareOption.test(cleanDisplay(displayText))){
          const optionText=m.region==='option'&&Number.isInteger(m.optionIndex)&&q.o?.[m.optionIndex]?cleanDisplay(q.o[m.optionIndex]):'';
          const suffixClause=cleanDisplay((m.suffix||'').split(/[.!?\n]/)[0]).slice(0,80);
          if(optionText)displayText=cleanDisplay(displayText)+' '+optionText;
          else if(suffixClause)displayText=cleanDisplay(displayText)+' '+suffixClause;
        }
      }else if(/\(pp?\.\s*$/i.test(displayText)){
        const tail=/^\s*\d+(?:\s*[–,-]\s*\d+)*\)/.exec(m.suffix||'');
        displayText=tail?displayText+tail[0]:displayText.replace(/\s*\(pp?\.\s*$/i,'').trimEnd();
      }
      return {...m,displayText,chapter,sitting,sittingLabel,questionNumber,label,unplaced};
    });
  }
  let lastAnswerRaw=null;
  const syncAnswerPaint=()=>{lastAnswerRaw=localStorage.getItem(KEY);repaint();};
  addEventListener('hazzard-answer-highlights-change',()=>{syncAnswerPaint();dispatchEvent(new Event('hazzard-answer-highlights-ready'));});
  addEventListener('storage',e=>{if(e.key===KEY){syncAnswerPaint();dispatchEvent(new Event('hazzard-answer-highlights-change'));}});
  addEventListener('pageshow',e=>{if(e.persisted)syncAnswerPaint();});
  const resumeAnswerPaint=()=>{if(!document.hidden&&current&&localStorage.getItem(KEY)!==lastAnswerRaw)syncAnswerPaint();};
  document.addEventListener('visibilitychange',resumeAnswerPaint);
  addEventListener('resume',resumeAnswerPaint);
  function edit(id,fields,original){
    const value=read(),mark=value.items[id];
    if(!mark||mark.removed||mark.updatedAt!==original.updatedAt)throw Error('This highlight changed. Open it again.');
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
          const pts=questionPoints(value),self=pts.find(p=>p.id===id);
          if(self){
            const otherPts=pts.filter(p=>p.id!==id);
            const runColour=pointRunColour(otherPts,self.start,self.end);
            if(runColour)next.colour=runColour;
            next.number=nextPointNumber(otherPts,self.start,self.end);
            renumberPointRun(pts,id,'updatedAt');
          }else{
            next.number=1;
          }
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
    if(!mark||mark.removed||mark.updatedAt!==original.updatedAt)throw Error('This highlight changed. Open it again.');
    const before=structuredClone(value.items);
    restartPointsFrom(questionPoints(value),id,'updatedAt');
    write(value);return undoAnswerChange(before,value);
  }
  function undoAnswerChange(before,value){
    const keys=Object.keys(value.items).filter(key=>JSON.stringify(before[key])!==JSON.stringify(value.items[key]));

    return ()=>{
      const latest=read();
      if(keys.some(key=>JSON.stringify(latest.items[key])!==JSON.stringify(value.items[key])))throw Error('Highlights changed. Undo is no longer available.');
      for(const key of keys){
        latest.items[key]={...(before[key]||{...latest.items[key],removed:true}),updatedAt:Math.max(Date.now(),latest.items[key].updatedAt+1)};
      }
      write(latest);
    };
  }
  return {available, regions, selection, saveSelection, eraseRange, attach, notebookItems, edit, restartAtOne};
};
