/* Study diagrams are drawn after mark units are registered. Unrecognized blocks retain their original text. */
window.HazzardDiagrams=(()=>{
  const ns='http://www.w3.org/2000/svg';
  const measure=document.createElement('canvas').getContext('2d');
  function node(tag,attrs={},value){
    const el=document.createElementNS(ns,tag);
    for(const [key,v] of Object.entries(attrs))el.setAttribute(key,String(v));
    if(value!==undefined)el.textContent=value;
    return el;
  }
  function lines(text,limit){
    const out=[];let row='';
    // Keep a printed page number with its prefix and a chart value with its separator.
    const normalized=text.trim().replace(/(\bpp?\.|עמ[׳'])\s+(?=\d)/giu,'$1\u00a0');
    // Keep short parenthesised legal references together. For a longer cited title,
    // keep its final word with the circular number and closing punctuation.
    const words=/\p{Script=Hebrew}/u.test(normalized)
      ? normalized.replace(/\([^()\n]+\)[?,.;:]?/gu,reference=>
          measure.measureText(reference).width<=limit?reference.replaceAll(' ','\u00a0'):
          reference.replace(/(\S+) (\d+(?:[./]\d+)+\)[?,.;:]?)$/u,'$1\u00a0$2')
        ).split(/[ \t\r\n]+/)
      : normalized.split(/[ \t\r\n]+/);
    for(const word of words){
      const proposal=row?row+' '+word:word;
      if(row&&measure.measureText(proposal).width>limit){out.push(row);row=word;}else row=proposal;
      if(measure.measureText(row).width>limit){
        let chunk='';for(const ch of row){if(chunk&&measure.measureText(chunk+ch).width>limit){out.push(chunk);chunk='';}chunk+=ch;}row=chunk;
      }
    }
    if(row)out.push(row);return out;
  }
  function label(svg,rows,x,y,anchor='middle'){
    // A wrapped SVG text chunk starts its own bidi paragraph. Give punctuation and
    // citations the direction of the entire label, including lines that start with a number.
    const direction=svg.getAttribute('direction');
    rows.forEach((row,i)=>svg.append(node('text',{
      x,y:y+i*21,'text-anchor':anchor,direction,'unicode-bidi':'isolate'
    },row)));
  }
  function connector(svg,x,y,toX,toY){
    const mid=(y+toY)/2;
    svg.append(node('path',{d:'M'+x+' '+y+' V'+mid+' H'+toX+' V'+(toY-4),class:'diagram-edge'}));
    svg.append(node('path',{d:'M'+(toX-4)+' '+(toY-8)+' l4 6 4 -6',class:'diagram-edge'}));
  }
  function flow(svg,text,width,rtl){
    const steps=[];let decision=null;
    for(const raw of text.split(/\n/)){
      if(!raw.trim())continue;
      const branch=/^\s*(yes|no)\s*:\s*(.+)$/i.exec(raw);
      if(branch){
        const key=branch[1].toLowerCase();
        if(!decision||decision[key])return null;
        // "clue -> action; clue -> action" are two ways of their own inside one branch.
        const breaks=branch[2].trim().split(/(?<=\.) (?=If (?:daily |his daily |he only )|Physical exercise, cognitive stimulation|A suspected disorder,|Regular benzodiazepine use)/);
        const ways=breaks.length>1?breaks:branch[2].trim().split(/;\s*/),apart=breaks.length>1||ways.length>1&&ways.every(way=>/->|→/.test(way));
        const chains=(apart?ways:[branch[2].trim()]).map(way=>way.split(/\s*(?:->|→)\s*/)),stages=chains.flat();
        if(stages.some(value=>!value))return null;
        if(apart){stages.starts=new Set();chains.reduce((at,chain)=>{stages.starts.add(at);return at+chain.length;},0);stages.chains=chains;}
        decision[key]=stages;continue;
      }
      decision=null;
      for(const token of raw.split(/\s*(?:->|→)\s*/)){
        const value=token.trim().replace(/\s+\?/g,'?');if(!value)return null;
        const step={value};steps.push(step);
        if(/\?(?:\s*\([^()]*\))?$/.test(value))decision=step;else decision=null;
      }
    }
    if(!steps.length||steps.some(s=>(s.yes||s.no)&&!(s.yes&&s.no)))return null;
    const branchLabels=rtl?{yes:'כן',no:'לא'}:{yes:'Yes',no:'No'};
    let y=12;const center=width/2;
    function box(value,x,top,w,kind='step',branch=''){
      const stages=(Array.isArray(value)?value:[value]).map(v=>lines(v,w-28));
      const header=branch?22:0,h=stages.reduce((n,rows)=>n+rows.length*21,18+header)+(stages.length-1)*20;
      svg.append(node('rect',{x:x-w/2,y:top,width:w,height:h,rx:9,class:'diagram-box '+kind}));
      if(branch)svg.append(node('text',{x:x+(rtl?1:-1)*(w/2-14),y:top+20,'text-anchor':'start',class:'diagram-branch'},branch));
      let baseline=top+24+header;
      for(const [i,rows] of stages.entries()){
        label(svg,rows,x,baseline);
        baseline+=rows.length*21;
        if(i+1<stages.length){if(!value.starts?.has(i+1))connector(svg,x,baseline-15,x,baseline);baseline+=20;}
      }
      return h;
    }
    function wideBranches(step,top,continues,noOnly){
      // Each alternative is fed from the same fork. A separate rail rejoins them only if another step follows.
      const rail=rtl?width-8:8,tip=rtl?width-26:26,sign=rtl?-1:1;
      const destinations=[],fork=top+12;let next=fork+12;
      svg.append(node('path',{d:'M'+center+' '+top+' V'+fork+' H'+rail,class:'diagram-edge'}));
      for(const key of ['yes','no']){
        const h=box(step[key],center,next,width-52,'step',branchLabels[key]),port=next+h/2;
        svg.append(node('path',{d:'M'+rail+' '+(destinations.at(-1)??fork)+' V'+port+' H'+(tip-sign*2),class:'diagram-edge'}));
        svg.append(node('path',{d:'M'+(tip-sign*8)+' '+(port-4)+' l'+(sign*6)+' 4 '+(-sign*6)+' 4',class:'diagram-edge'}));
        destinations.push(port);next+=h+12;
      }
      if(!continues)return next-12;
      for(const port of noOnly?destinations.slice(1):destinations)svg.append(node('path',{d:'M'+(width-tip)+' '+port+' H'+(width-rail),class:'diagram-edge'}));
      svg.append(node('path',{d:'M'+(width-rail)+' '+destinations[noOnly?1:0]+' V'+next+' H'+center,class:'diagram-edge'}));
      return next;
    }
    for(const [i,step] of steps.entries()){
      const branching=Boolean(step.yes&&step.no);
      const h=box(step.value,center,y,width-32,branching?'decision':'step');y+=h;
      if(branching){
        const column=width/2-12,space=column-28;
        const longBranch=[step.yes,step.no].some(stages=>stages.length>1||lines(stages[0],space).length>8||
          stages[0].split(/\s+/).some(word=>measure.measureText(word).width>space));
        const noOnly=/^If not, /i.test(steps[i+1]?.value||'')&&/^Go on to the next question/i.test(step.no[0]);
        if(longBranch)y=wideBranches(step,y,i+1<steps.length,noOnly);
        else{
          const top=y+42,centers=rtl?[3*width/4,width/4]:[width/4,3*width/4],ends=[];
          for(const [k,key] of ['yes','no'].entries()){
            const x=centers[k];connector(svg,center,y,x,top);
            svg.append(node('text',{x:x+(rtl?-10:10),y:top-7,'text-anchor':'start',class:'diagram-branch'},branchLabels[key]));
            ends.push(top+box(step[key],x,top,column));
          }
          y=Math.max(...ends);
          if(i+1<steps.length){
            ends.forEach((end,k)=>(!noOnly||k===1)&&svg.append(node('path',{d:'M'+centers[k]+' '+end+' V'+(y+10)+' H'+center,class:'diagram-edge'})));
            y+=10;
          }
        }
      }
      if(i+1<steps.length){connector(svg,center,y,center,y+24);y+=24;}
    }
    const then=rtl?' ואז ':' then ',told=stages=>(stages.chains||[stages]).map(chain=>chain.join(then)).join('; ');
    const description=steps.map(s=>s.yes?s.value+' '+branchLabels.yes+': '+told(s.yes)+' '+branchLabels.no+': '+told(s.no):s.value).join('\n');
    return {height:y+12,title:rtl?'תרשים זרימה':'Flowchart',firstStep:steps[0].value,description,pages:[]};
  }
  function chart(svg,text,width,rtl){
    let type='',title='';const data=[];
    for(const raw of text.split(/[\n;]/).map(s=>s.trim()).filter(Boolean)){
      const field=/^(type|title):\s*(.+)$/i.exec(raw);
      if(field){if(field[1].toLowerCase()==='type')type=field[2].toLowerCase();else title=field[2];continue;}
      const cells=raw.split('|').map(x=>x.trim());if(cells.length<2||cells.length>3||!cells[0])return null;
      const m=/^([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*(%?)$/.exec(cells[1]);
      if(!m)return null;const n=Number(m[1].replaceAll(',',''));if(!Number.isFinite(n))return null;
      data.push({label:cells[0],n,value:cells[1],page:cells[2]||''});
    }
    if(!['bar','line'].includes(type)||!title||!data.length||type==='line'&&data.length<2)return null;
    const min=Math.min(0,...data.map(d=>d.n)),largest=Math.max(0,...data.map(d=>d.n));
    // A complete percentage track represents 100%, even when the largest observed value is lower.
    const percentBars=type==='bar'&&min===0&&largest<=100&&data.every(d=>d.value.endsWith('%'));
    const max=percentBars?100:largest,span=max-min||1;
    const labelX=rtl?width-12:12;
    let height=16;
    if(type==='bar'){
      const x=n=>12+(width-24)*(n-min)/span;
      for(const d of data){
        const name=lines(d.label.includes('('+d.value+'x)')?d.label:d.label+' ·\u00a0'+d.value,width-26);label(svg,name,labelX,height+14,'start');height+=name.length*21+3;
        svg.append(node('rect',{x:12,y:height,width:width-24,height:9,rx:4,class:'diagram-track'}));
        svg.append(node('rect',{x:Math.min(x(0),x(d.n)),y:height,width:Math.abs(x(d.n)-x(0)),height:9,rx:4,class:'diagram-bar'}));height+=27;
      }
    }else{
      const column=(width-16)/data.length;
      const names=data.map(d=>lines(d.label,column-8));
      const x=i=>8+(i+.5)*column,y=n=>36+100*(max-n)/span;
      svg.append(node('path',{d:'M'+x(0)+' '+y(0)+' H'+x(data.length-1),class:'diagram-axis'}));
      svg.append(node('polyline',{points:data.map((d,i)=>x(i)+','+y(d.n)).join(' '),class:'diagram-series'}));
      for(const [i,d] of data.entries()){
        svg.append(node('circle',{cx:x(i),cy:y(d.n),r:4,class:'diagram-bar'}));
        svg.append(node('text',{x:x(i),y:y(d.n)-10,'text-anchor':'middle',class:'diagram-index'},d.value));
        label(svg,names[i],x(i),161);
      }
      height=165+21*(Math.max(...names.map(rows=>rows.length))-1);
    }
    const description=data.map(d=>d.label+' · '+d.value+(d.page?' · '+d.page:'')).join('\n');
    return {height:height+4,title,description,pages:[...new Set(data.map(d=>d.page).filter(Boolean))]};
  }
  const layouts=new WeakMap();
  function mount(root){
    const style=getComputedStyle(document.documentElement);
    const width=352;
    const family=style.getPropertyValue('--ui').trim()||'sans-serif';
    const layout=width+' '+family;
    measure.font='16px '+family;
    for(const code of root.querySelectorAll('pre>code.language-flow,pre>code.language-chart')){
      const pre=code.parentNode,existing=pre.closest('.study-diagram');
      if(existing&&layouts.get(existing)===layout)continue;
      // Closed disclosures can be restored open on entry. Build their vector layout
      // with the same fixed viewBox before the saved reading position is measured.
      const svg=existing?.querySelector(':scope>svg')||node('svg',{role:'button',tabindex:0,'aria-haspopup':'dialog'});
       const isFlow=code.classList.contains('language-flow');
       const hideSources=!!pre.closest('[data-reading-arranged]');
       const raw=hideSources?HazzardChapterContent.withoutCitationAsides(code.textContent):code.textContent;
      const languageSample=isFlow?raw:raw.match(/^\s*title:\s*(.+)$/im)?.[1]||raw;
      const rtl=/\p{Script=Hebrew}/u.test(languageSample.match(/\p{L}/u)?.[0]||'');
      svg.dataset.readerMetadata='diagram';
      svg.setAttribute('direction',rtl?'rtl':'ltr');
      svg.replaceChildren();
      const result=isFlow?flow(svg,raw,width,rtl):chart(svg,raw,width,rtl);
      if(!result){pre.classList.add('diagram-fallback');continue;}
      const previous=(existing||pre).previousElementSibling;
       const heading=HazzardChapterContent.nameLead(previous)?.textContent.replace(/\s+/g,' ').trim();
       // The drawing carries its own name: not the word for what it is, and its page stands with the sources of the section.
       const page=/\s*\((pp?\.\s*[\d\s,;p.–—-]+)\)\s*$/.exec(heading||'');
       let cited=page?'Hazzard '+page[1]:'';
       const name0=HazzardChapterContent.withoutCitationAsides(page?heading.slice(0,page.index):heading||'',from=>{cited||=from;}).trim().replace(/^(?:Algorithm|Workflow|Pathway|Timeline|Flowchart)\s+—\s+/,'');
       const plain=text=>HazzardChapterContent.withoutCitationAsides(text).trim();
       const authoredTitle=heading&&(isFlow||plain(heading)===plain(result.title))?name0[0].toUpperCase()+name0.slice(1):'';
      const title=authoredTitle||result.title;
      const name=isFlow&&!authoredTitle?title+' · '+result.firstStep:title;
      svg.setAttribute('viewBox','0 0 '+width+' '+result.height);
      svg.setAttribute('aria-label',name+(rtl?' · פתיחה במסך מלא':' · open full screen'));
      const drawing=node('g',{'aria-hidden':'true'});
      drawing.append(...svg.childNodes);
      svg.append(node('title',{},name),node('desc',{},result.description),drawing);
      if(existing){layouts.set(existing,layout);continue;}
      svg.addEventListener('keydown',e=>{
        if(e.key==='Enter'||e.key===' '){e.preventDefault();window.HazzardOpenZoom?.(svg);}
      });
      const fig=document.createElement('figure');fig.className='study-diagram';layouts.set(fig,layout);
      const caption=document.createElement('figcaption');caption.textContent=title;caption.dir=rtl?'rtl':'ltr';
      if(authoredTitle){caption.className='sr-only';fig._nameLine=previous;if(cited)fig.dataset.printedPage=cited;}
      for(const key of ['readingFullOnly','readingQuickOnly','readingPoint'])if(key in pre.dataset)fig.dataset[key]=pre.dataset[key];
      pre.before(fig);fig.append(caption,svg);
       if(!hideSources&&result.pages.length){const cite=document.createElement('small');cite.textContent=result.pages.join(' · ');fig.append(cite);}
      pre.hidden=true;fig.append(pre);
      window.HazzardTables?.mountFigure(fig);
    }
  }
  // A cached chapter can return after the reader changed text size or font.
  function refresh(){const copy=document.getElementById('copy');if(copy?.querySelector('.study-diagram'))mount(copy);}
  new MutationObserver(refresh).observe(document.documentElement,{attributes:true,attributeFilter:['data-text-size','data-font']});
  document.addEventListener('reader-route-ready',refresh);
  return {mount};
})();
