/* Runtime data only. Canonical questions and all saved values stay unchanged. */
window.HazzardQuestionData = (() => {
  let catalogPromise, byId, assignmentPromise;
  const chunks=new Map(), bodies=new Map();
  function unavailable(cause){
    return navigator.onLine===false
      ? Object.assign(Error('Not saved offline yet. Reconnect and try again.',{cause}),{network:true})
      : Error('Question data could not be loaded.',{cause});
  }
  async function json(path,options){
    const early=window.HazzardEarlyFetch?.get(path);
    window.HazzardEarlyFetch?.delete(path);
    try{
      const response=await (early||fetch(path,options));
      if(!response.ok)throw Error('HTTP '+response.status);
      return await response.json();
    }catch(error){throw unavailable(error);}
  }
  // The initial fetch can be a prefetch already owned by the opening page.
  // Bound the entire read (including its body), even when it has no signal.
  async function within(ms,read){
    const controller=new AbortController();
    let timer;
    try{
      return await Promise.race([read(controller.signal),new Promise((_,reject)=>{
        timer=setTimeout(()=>{controller.abort();reject(unavailable());},ms);
      })]);
    }finally{clearTimeout(timer);}
  }
  // Official records keep their imported metadata. Reader chapter placement is a separate bibliography-derived index,
  // put on every question row the reader loads (catalog, question chunks, past-paper sittings), so a row merged into the
  // shared catalog never moves a question to another chapter's counts.
  function assignments(){return assignmentPromise ||= json('data/mcq/reader-chapters.json').catch(error=>{assignmentPromise=null;throw error});}
  function placed(rows,chapters){return rows.map(q=>{
    const assignment=chapters[q.id];
    return assignment?{...q,chapter:assignment[0],chapterTitle:assignment[1]}:q;
  });}
  function readerRows(request){return Promise.all([request,assignments()]).then(([rows,chapters])=>placed(rows,chapters));}
  // Chapter and sitting lists cache just the stems. Both tracks can also
  // reuse a paper already opened in full.
  const sittings=new Map(),stems=new Map();
  const sittingKey=name=>name.replace(/-(?:Subspec|Basic)$/,'');
  function sittingStems(key){
    if(!stems.has(key)){
      const paper=sittings.get(key);
      const request=paper?paper.then(rows=>Object.fromEntries([...rows].map(([id,q])=>[id,q.q]))):
        json('data/reader-stems/'+encodeURIComponent(key)+'.json');
      stems.set(key,request.catch(()=>{stems.delete(key);return null;}));
    }
    return stems.get(key);
  }
  const chapterStems=chapter=>sittingStems('chapter-'+chapter);
  function sittingRows(name){
    const key=sittingKey(name);
    if(!sittings.has(key))sittings.set(key,readerRows(json('data/mcq/sittings/'+encodeURIComponent(key)+'.json'))
      .then(rows=>new Map(rows.map(q=>[q.id,q])))
      .catch(error=>{sittings.delete(key);throw error;}));
    return sittings.get(key);
  }
  // The same ordered files serve the full directory and individual chapter
  // searches. Each row pairs its placed catalogue entry with its choices.
  const searchFiles=new Map();
  function searchPart(key){
    if(!searchFiles.has(key)){
      const request=json('data/mcq/search/'+key+'.json').catch(error=>{searchFiles.delete(key);throw error;});
      searchFiles.set(key,request);
    }
    return searchFiles.get(key);
  }
  let searchRows;
  function allRows(){
    return searchRows ||= searchPart('parts')
      .then(({count})=>Promise.all(Array.from({length:count},(_,i)=>searchPart(i))))
      .then(parts=>parts.flat()).catch(error=>{searchRows=null;throw error;});
  }
  async function searchOptions(){
    return Object.fromEntries((await allRows()).filter(([,options])=>options).map(([q,options])=>[q.id,options]));
  }
  function catalog(){
    return catalogPromise ||= allRows().then(rows=>{
      const items=rows.map(([q])=>({...q}));
      byId=new Map(items.map(q=>[q.id,q]));
      for(const [id,question] of bodies)if(byId.has(id))Object.assign(byId.get(id),question);
      return items;
    }).catch(error=>{catalogPromise=null;throw error;});
  }
  function ready(q){return bodies.has(q.id)&&Array.isArray(q.o)&&Object.hasOwn(q,'explanation')&&
      (q.kind!=='past'||Array.isArray(q.officialReference?.chapters));}
  // The published offline pack holds an exact second copy. Only fetch it
  // after the individual URL fails twice. Share concurrent recoveries.
  let manifest;
  const recovering=new Map();
  async function packedChunk(path){
    const list=await (manifest ||= within(8000,signal=>json('asset-list.json',{signal}))
      .catch(error=>{manifest=null;throw error;}));
    const file=list.files.find(row=>row.url==='./'+path);
    const pack=list.packs.find(row=>row.id===file?.pack);
    if(list.version!==window.HazzardRelease?.version||!pack||!/^questions-chunks-\d+$/.test(pack.id)||
       pack.url!=='./offline-packs/'+pack.id+'.'+pack.sha256+'.bin'||!/^[a-f0-9]{64}$/.test(pack.sha256))throw unavailable();
    if(!recovering.has(pack.id)){
      const integrity='sha256-'+btoa(String.fromCharCode(...pack.sha256.match(/../g).map(b=>parseInt(b,16))));
      const request=within(16000,async signal=>{
        const r=await fetch(pack.url,{signal,integrity});
        if(!r.ok)throw unavailable();
        return pack.encoding==='gzip'?new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer():r.arrayBuffer();
      }).finally(()=>recovering.delete(pack.id));
      recovering.set(pack.id,request);
    }
    const buffer=await recovering.get(pack.id);
    // Four bytes of index length, the index, then files in manifest order.
    let offset=4+new DataView(buffer).getUint32(0,true);
    for(const row of list.files){
      if(row===file)break;
      if(row.pack===file.pack)offset+=row.bytes;
    }
    const bytes=new Uint8Array(buffer,offset,file.bytes);
    const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
    if(Array.from(hash,b=>b.toString(16).padStart(2,'0')).join('')!==file.sha256)throw unavailable();
    return JSON.parse(new TextDecoder().decode(bytes));
  }
  async function chunkRows(key){
    const path='data/mcq/chunks/'+key+'.json';
    try{return await within(4000,signal=>json(path,{signal}));}
    catch(error){if(navigator.onLine===false)throw error;}
    await new Promise(resolve=>setTimeout(resolve,200));
    try{return await within(8000,signal=>json(path,{signal,cache:'reload'}));}
    catch(error){if(navigator.onLine===false)throw error;}
    try{return await packedChunk(path);}
    catch(error){throw unavailable(error);}
  }
  function chunk(key){
    if(!chunks.has(key)){
      const request=readerRows(chunkRows(key)).then(rows=>{
        for(const q of rows){
          bodies.set(q.id,q);
          const item=byId?.get(q.id);
          if(item)Object.assign(item,q);
        }
      }).finally(()=>chunks.delete(key));
      chunks.set(key,request);
    }
    return chunks.get(key);
  }
  async function loadBodies(items){
    const keys=[...new Set(items.filter(q=>!bodies.has(q.id)).map(q=>q.id.slice(4,6)))];
    // A whole-bank read can span 256 files. Let independent groups finish
    // without putting every request on the connection at once.
    let failure;
    async function collect(){
      while(keys.length){
        try{await chunk(keys.shift());}
        catch(error){failure ||= error;}
      }
    }
    await Promise.all(Array.from({length:Math.min(6,keys.length)},collect));
    return failure;
  }
  // One question's own text, before the summary of the whole bank is here.
  async function body(id){
    await loadBodies([{id}]);
    return bodies.get(id)||null;
  }
  async function loadStems(items){
    await loadBodies(items);
    const missing=items.filter(q=>!bodies.has(q.id));
    if(missing.length)await catalog();
    for(const row of items)row.q=(bodies.get(row.id)||byId?.get(row.id))?.q;
  }
  const otherReferences=new Map();
  function referencesFor(item){
    const chapter=window.HazzardMCQ?.studyChapter(item);
    if(/^\d+$/.test(chapter))return HazzardEvidence.forChapter(chapter);
    // The Law and Articles directories carry only sitting and number.
    // Use the complete records for this ID group in the shared reader.
    if(!window.HazzardHomeSummary||!/^mcq-[a-f0-9]/.test(item.id))return HazzardEvidence.preload();
    const key=parseInt(item.id[4],16)>>2;
    if(!otherReferences.has(key)){
      const request=json('data/reader-references/other-'+key+'.json')
        .catch(()=>{otherReferences.delete(key);return HazzardEvidence.preload();});
      otherReferences.set(key,request);
    }
    return otherReferences.get(key);
  }
  async function hydrate(items,{requireAll=false}={}){
    // Start the exact reference in parallel with the question body.
    const past=items.filter(q=>q.kind==='past');
    const refs=!past.length?null:past.length===1?referencesFor(past[0]):HazzardEvidence.preload();
    const [failure,source]=await Promise.all([loadBodies(items),refs]);
    const official=past.length===1&&!Array.isArray(source?.questions?.[past[0].id]?.chapters)
      ?(await HazzardEvidence.preload()).questions:source?.questions||{};
    for(const q of items){
      const canonical=bodies.get(q.id);
      if(canonical && official[q.id])canonical.officialReference=official[q.id];
      if(canonical && q!==canonical)Object.assign(q,canonical);
    }
    // Preserve every original slot. Previews can use the available rows,
    // but a single question or a scored paper must never use an empty body.
    if(items.every(ready))return items;
    const available=items.filter(ready);
    if(!failure||requireAll||!available.length)throw failure||unavailable();
    return available;
  }
  let searchTextPromise;
  function loadSearchText(){
    return searchTextPromise ||= Promise.all([
      catalog(),
      searchOptions(),
      fetch('data/mcq/search-text.json').then(r=>r.ok?r.json():null).catch(()=>null)
    ]).then(([items,options,extra])=>{
      const extraById=new Map();
      if(Array.isArray(extra)){
        for(const row of extra)if(row?.id)extraById.set(row.id,typeof row.text==='string'?row.text:[row.q,...(row.o||[]),row.explanation].filter(Boolean).join(' '));
      }else if(extra&&typeof extra==='object'){
        for(const [id,val] of Object.entries(extra)){
          if(typeof val==='string')extraById.set(id,val);
          else if(Array.isArray(val))extraById.set(id,val.join(' '));
          else if(val&&typeof val==='object')extraById.set(id,typeof val.text==='string'?val.text:[val.q,...(val.o||[]),val.explanation].filter(Boolean).join(' '));
        }
      }
      const map=new Map();
      for(const q of items){
        if(q.retired)continue;
        const opts=options?.[q.id]||(Array.isArray(q.o)&&q.o.every(x=>typeof x==='string')?q.o:[]);
        const ext=extraById.get(q.id)||q.explanation||'';
        map.set(q.id,{stem:q.q||'',options:opts,extra:ext});
      }
      return map;
    }).catch(e=>{searchTextPromise=null;throw e;});
  }
  async function full(){return hydrate(await catalog(),{requireAll:true});}
  return {catalog,body,searchOptions,searchPart,hydrate,ready,full,loadStems,loadSearchText,sittingKey,sittingRows,sittingStems,chapterStems};
})();
