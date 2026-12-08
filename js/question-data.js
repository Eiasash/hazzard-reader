/* Runtime data only. Canonical questions and all saved values stay unchanged. */
window.HazzardQuestionData = (() => {
  let catalogPromise, byId, assignmentPromise;
  const chunks=new Map(), bodies=new Map();
  async function json(path){
    let r;try{r=await fetch(path);}catch(error){throw Object.assign(Error('Not saved offline yet. Reconnect and try again.',{cause:error}),{network:true});}
    if(!r.ok)throw Object.assign(Error('Question data unavailable. Reconnect and try again.'),{network:true});
    try{return await r.json();}catch(error){throw Error('Question data could not be read. Reload the reader and try again.',{cause:error});}
  }
  // Official records keep their imported metadata. Reader chapter placement is a separate bibliography-derived index.
  function readerRows(path){
    assignmentPromise ||= json('data/mcq/reader-chapters.json').catch(error=>{assignmentPromise=null;throw error});
    return Promise.all([json(path),assignmentPromise]).then(([rows,assignments])=>rows.map(q=>{
      const assignment=assignments[q.id];
      return assignment?{...q,chapter:assignment[0],chapterTitle:assignment[1]}:q;
    }));
  }
  // Questions of a private pack imported on this device join as practice items; their bodies come with them.
  const privateRows=()=>window.HazzardPrivateBank?HazzardPrivateBank.questions().catch(()=>[]):Promise.resolve([]);
  function catalog(){return catalogPromise ||= Promise.all([readerRows('data/mcq/catalog.json'),privateRows()]).then(([items,extra])=>{if(extra.length){const known=new Set(items.map(q=>q.id));for(const q of extra)if(!known.has(q.id)){items.push(q);bodies.set(q.id,q);}}byId=new Map(items.map(q=>[q.id,q]));for(const [id,q] of bodies)if(byId.has(id))Object.assign(byId.get(id),q);return items;}).catch(e=>{catalogPromise=null;throw e;});}
  function ready(q){return bodies.has(q.id)&&Array.isArray(q.o)&&Object.hasOwn(q,'explanation');}
  async function hydrate(items){
    for(const q of items)if(q.privatePack&&!bodies.has(q.id))bodies.set(q.id,q);
    await Promise.all([...new Set(items.filter(q=>!bodies.has(q.id)).map(q=>q.id.slice(4,6)))].map(key=>{
      if(!chunks.has(key))chunks.set(key,readerRows('data/mcq/chunks/'+key+'.json').then(rows=>{
        for(const q of rows){bodies.set(q.id,q);const item=byId?.get(q.id);if(item)Object.assign(item,q);}
      }).catch(e=>{chunks.delete(key);throw e;}));
      return chunks.get(key);
    }));
    // Import metadata in the canonical question can be a plain citation string.
    // The bibliography supplies the structured sitting, chapter and page links.
    const official=items.some(q=>q.kind==='past') ? (await HazzardEvidence.preload()).questions : {};
    for(const q of items){
      const canonical=bodies.get(q.id);
      if(canonical && official[q.id])canonical.officialReference=official[q.id];
      if(canonical && q!==canonical)Object.assign(q,canonical);
      if(!ready(q))throw Error('Question body unavailable. Reconnect and try again.');
    }
    return items;
  }
  let searchTextPromise;
  function loadSearchText(){
    return searchTextPromise ||= Promise.all([
      catalog(),
      json('data/mcq/search-options.json'),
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
        map.set(q.id,q.privatePack?{stem:HazzardPrivateBank.plain(q.q),options:q.o.map(HazzardPrivateBank.plain),extra:HazzardPrivateBank.plain(q.explanation)}:{stem:q.q||'',options:opts,extra:ext});
      }
      return map;
    }).catch(e=>{searchTextPromise=null;throw e;});
  }
  async function full(){return hydrate(await catalog());}
  return {catalog,hydrate,ready,full,loadSearchText};
})();
