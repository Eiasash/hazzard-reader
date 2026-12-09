/* Study diagrams are drawn after mark units are registered. Unrecognized blocks retain their original text. */
window.HazzardDiagrams=(()=>{
  const ns='http://www.w3.org/2000/svg',width=352;
  const measure=document.createElement('canvas').getContext('2d');
  function node(tag,attrs={},value){
    const el=document.createElementNS(ns,tag);
    for(const [key,v] of Object.entries(attrs))el.setAttribute(key,String(v));
    if(value!==undefined)el.textContent=value;
    return el;
  }
  function lines(text,limit){
    measure.font='16px "Noto Sans",Arial,sans-serif';
    const out=[];let row='';
    for(const word of text.split(/\s+/)){
      const proposal=row?row+' '+word:word;
      if(row&&measure.measureText(proposal).width>limit){out.push(row);row=word;}else row=proposal;
      if(measure.measureText(row).width>limit){
        let chunk='';for(const ch of row){if(chunk&&measure.measureText(chunk+ch).width>limit){out.push(chunk);chunk='';}chunk+=ch;}row=chunk;
      }
    }
    if(row)out.push(row);return out;
  }
  function label(svg,rows,x,y,anchor='middle'){
    const t=node('text',{x,y,'text-anchor':anchor});
    rows.forEach((row,i)=>t.append(node('tspan',{x,dy:i?21:0},row)));
    svg.append(t);
  }
  function connector(svg,x,y,toX,toY){
    const mid=(y+toY)/2;
    svg.append(node('path',{d:'M'+x+' '+y+' V'+mid+' H'+toX+' V'+(toY-4),class:'diagram-edge'}));
    svg.append(node('path',{d:'M'+(toX-4)+' '+(toY-8)+' l4 6 4 -6',class:'diagram-edge'}));
  }
  function flow(svg,text){
    const steps=[];let decision=null;
    for(const raw of text.split(/\n/)){
      if(!raw.trim())continue;
      const branch=/^\s*(yes|no)\s*:\s*(.+)$/i.exec(raw);
      if(branch){
        const key=branch[1].toLowerCase();
        if(!decision||decision[key])return null;
        decision[key]=branch[2].trim();continue;
      }
      decision=null;
      for(const token of raw.split(/\s*(?:->|→)\s*/)){
        const value=token.trim();if(!value)return null;
        const step={value};steps.push(step);
        if(/\?(?:\s*\([^()]*\))?$/.test(value))decision=step;else decision=null;
      }
    }
    if(!steps.length||steps.some(s=>(s.yes||s.no)&&!(s.yes&&s.no)))return null;
    let y=12;const center=width/2;
    function box(value,x,top,w,kind='step'){
      const words=lines(value,w-28),h=words.length*21+18;
      svg.append(node('rect',{x:x-w/2,y:top,width:w,height:h,rx:9,class:'diagram-box '+kind}));
      label(svg,words,x,top+24);return h;
    }
    for(const [i,step] of steps.entries()){
      const branching=Boolean(step.yes&&step.no);
      const h=box(step.value,center,y,width-32,branching?'decision':'step');y+=h;
      if(branching){
        const top=y+42,centers=[width/4,3*width/4],ends=[];
        for(const [k,key] of ['yes','no'].entries()){
          const x=centers[k];connector(svg,center,y,x,top);
          svg.append(node('text',{x:x+10,y:top-7,'text-anchor':'start',class:'diagram-branch'},key==='yes'?'Yes':'No'));
          ends.push(top+box(step[key],x,top,width/2-12));
        }
        y=Math.max(...ends);
        if(i+1<steps.length){
          ends.forEach((end,k)=>svg.append(node('path',{d:'M'+centers[k]+' '+end+' V'+(y+10)+' H'+center,class:'diagram-edge'})));
          y+=10;
        }
      }
      if(i+1<steps.length){connector(svg,center,y,center,y+24);y+=24;}
    }
    return {height:y+12,title:'Flowchart',pages:[]};
  }
  function chart(svg,text){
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
    const min=Math.min(0,...data.map(d=>d.n)),max=Math.max(0,...data.map(d=>d.n)),span=max-min||1;
    let height=16;
    if(type==='bar'){
      const x=n=>12+(width-24)*(n-min)/span;
      for(const d of data){
        const name=lines(d.label+' · '+d.value,width-26);label(svg,name,12,height+14,'start');height+=name.length*21+3;
        svg.append(node('rect',{x:12,y:height,width:width-24,height:9,rx:4,class:'diagram-track'}));
        svg.append(node('rect',{x:Math.min(x(0),x(d.n)),y:height,width:Math.abs(x(d.n)-x(0)),height:9,rx:4,class:'diagram-bar'}));height+=27;
      }
    }else{
      const x=i=>24+i*(width-48)/(data.length-1),y=n=>21+105*(max-n)/span;
      svg.append(node('path',{d:'M24 '+y(0)+' H'+(width-24),class:'diagram-axis'}));
      svg.append(node('polyline',{points:data.map((d,i)=>x(i)+','+y(d.n)).join(' '),class:'diagram-series'}));
      data.forEach((d,i)=>svg.append(node('circle',{cx:x(i),cy:y(d.n),r:4,class:'diagram-bar'})));
      height=156;for(const [i,d] of data.entries()){
        const name=lines((i+1)+'. '+d.label+' · '+d.value,width-24);label(svg,name,12,height,'start');height+=name.length*21+3;
      }
    }
    return {height:height+4,title,pages:[...new Set(data.map(d=>d.page).filter(Boolean))]};
  }
  const pendingFolds=new WeakSet();
  function mount(root){
    for(const code of root.querySelectorAll('pre>code.language-flow,pre>code.language-chart')){
      const pre=code.parentNode;if(pre.closest('.study-diagram'))continue;
      const fold=pre.closest('details:not([open])');
      if(fold){
        if(!pendingFolds.has(fold)){
          pendingFolds.add(fold);
          const reveal=()=>{
            if(!fold.open)return;
            fold.removeEventListener('toggle',reveal);pendingFolds.delete(fold);mount(fold);
          };
          fold.addEventListener('toggle',reveal);
        }
        continue;
      }
      const svg=node('svg',{role:'button',tabindex:0,'aria-haspopup':'dialog'}),raw=code.textContent;
      const result=code.classList.contains('language-flow')?flow(svg,raw):chart(svg,raw);
      if(!result){pre.classList.add('diagram-fallback');continue;}
      svg.setAttribute('viewBox','0 0 '+width+' '+result.height);svg.setAttribute('aria-label',result.title+' · open full screen');
      svg.prepend(node('title',{},result.title),node('desc',{},raw));svg.addEventListener('keydown',e=>{
        if(e.key==='Enter'||e.key===' '){e.preventDefault();window.HazzardOpenZoom?.(svg);}
      });
      const fig=document.createElement('figure');fig.className='study-diagram';const caption=document.createElement('figcaption');caption.textContent=result.title;
      for(const key of ['readingFullOnly','readingQuickOnly','readingPoint'])if(key in pre.dataset)fig.dataset[key]=pre.dataset[key];
      pre.before(fig);fig.append(caption,svg);
      if(result.pages.length){const cite=document.createElement('small');cite.textContent=result.pages.join(' · ');fig.append(cite);}
      pre.hidden=true;fig.append(pre);
    }
  }
  return {mount};
})();
