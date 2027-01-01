window.HazzardCreateQuestionExplanation=({answerLabels, isProseNode, isProseRange, proseWalker, questionScript, optionOrder, escape, plainText, optionHTML})=>{
  // In right-to-left text, a number closing a Hebrew clause (section 21 in "... 15 and-21. Hazzard 8e")
  // belongs to that clause, not to the Latin run that follows its punctuation.
  function hebrewClauseNumber(before,run){
    if(!/[\u05d0-\u05ea][\u05be"'\u05f4\u05f3-]?[ \t]?$/u.test(before))return 0;
    return /^\d+(?:[.,\u2013-]\u2060?\d+)*[.,;:][ \t]+(?=\p{Script=Latin})/u.exec(run)?.[0].length||0;
  }
  // In right-to-left text a list of numbers ("... 3, 5-6, 8" or "80-84, 43%") reads right to left item by item:
  // isolate each number on its own instead of the whole list as one left-to-right run.
  function numberListParts(run){
    if(/\p{L}/u.test(run)||!/[,;][ \t]/.test(run))return null;
    const parts=[];let at=0;
    for(const m of run.matchAll(/[,;][ \t]+/g)){parts.push([at,m.index,true],[m.index,m.index+m[0].length,false]);at=m.index+m[0].length;}
    parts.push([at,run.length,true]);
    return parts;
  }
  // matchAll iterates a copy, so the same Unicode pattern can serve every
  // text node of a question, its choices and its explanation.
  let latinPattern;
  function latinRuns(){
    if(latinPattern)return latinPattern;
    const base = String.raw`\p{Script=Latin}\p{Script=Greek}µ0-9\u2080-\u2089\u00b2\u00b3\u00b9\u2070-\u2079`;
    const word = `[${base}][${base}\\p{M}]*`;
    // An English closing bracket can also connect to the next Latin atom.
    const connector = String.raw`(?<=[\p{Script=Latin}0-9)+-])[ \t]*[&–—-][ \t]*(?=[\p{Script=Latin}0-9])`;
    const plus = String.raw`(?<=[\p{Script=Latin}0-9])\++[ \t]+(?=[\p{Script=Latin}0-9]|[<>\u2264\u2265][ \t]?[0-9])`;
    // A comparison belongs to its value even beside Hebrew or a right-to-left mark.
    // Leave the mark in the surrounding prose so the signed value reads left to right.
    const sign = String.raw`(?:(?<![^ \t(=:])[-−](?=\d)|(?:[<>]=?|[≤≥])[ \t\u00a0]*(?=\d)|[~≈±](?=\d))?`;
    const join = `(?:[.,'’°^/\\\\:+%−–<>=≤≥±×→←-]+\\u2060?|(?<=\\d);(?=\\d)|${connector})`;
    const token = `${sign}${word}(?:${join}${word})*`;
    // Only this token, not an earlier word in the run, may qualify its suffix.
    const tail = `(?=${sign}(?:${word}${join})*[${base}\\p{M}]*\\p{Script=Latin})${token}(?!${join}${word})%?\\++(?![${base}\\p{M}+])%?`;
    // A minus suffix belongs to this Latin token; spaced Hebrew after an
    // uppercase ending remains a separator (for example MIXED- prose).
    const latinToken = `(?=${sign}(?:${word}${join})*[${base}\\p{M}]*\\p{Script=Latin})${token}(?!${join}${word})%?`;
    const minus = `(?:${tail}|${latinToken})(?:(?<=[0-9]|(?=\\p{Script=Latin})\\p{Ll})|(?!-+[ \\t]+(?=\\p{Script=Hebrew})\\p{L}))-+(?![-\\p{L}\\p{N}\\p{M}\\p{Pc}\\u200c\\u200d])(?=$|[\\s\\p{P}])`;
    const quotes = `'"„“”‘’`;
    const body = `[${base}][${base}\\p{M} \\t.,;${quotes}°^:/\\\\+%−–—→←<>=≤≥±×&-]*`;
    const quoted = `(?<![${base}])[${quotes}]${body}[${quotes}](?![${base}])`;
    const bracketed = `\\([ \\t]*[${quotes}]?${body}[ \\t]*\\)`;
    const atom = `(?:${bracketed}|${quoted}|${minus}|${tail}|${token}%?)`;
    return latinPattern=new RegExp(`${atom}(?:(?:[.,;:]?[ \\t]+(?:[<>=≤≥±×→←]+[ \\t]*)?|${connector}|${plus}|(?<=[\\p{Script=Latin}0-9+-])(?=\\()|(?<=\\))[;:]?(?=[\\p{Script=Latin}0-9]))${atom})*`, 'gu');
  }
  // Join only one result at a time. A single Latin isolate in a Hebrew
  // sentence can hold several different tests, and a Hebrew unit may be
  // just outside the isolate. Keep the printed text and emphasis intact.
  const labName=String.raw`(?:albumin(?:\/creatinine)?|creatinine|glucose|sodium|potassium|bicarbonate|chloride|calcium|magnesium|phosph(?:ate|orus)|ferritin|hemoglobin|haemoglobin|lactate|urea|bilirubin|troponin|TSH|FT4|T4|CRP|CK|PTH|B12|HbA1c|Hb|BUN|e?GFR|WBC|PLT|Na|K|Cl|Ca|LDL|HDL|MCV|INR)`;
  const labUnit=String.raw`(?:%|(?:[munpfµμ]?(?:g|mol|[il]?U|eq|osm|L)|gr)\/(?:[mdµμ]?L|kg|g[r]?|min(?:\/1\.73[ \t]*m[²2])?)|(?:[x×][ \t]*10[³⁶]?[ \t]*)?\/[µμ]L|mm[ \t]*Hg|\u05de["\u05f4]\u05d2\/\u05d3["\u05f4]\u05dc|\u05e1["\u05f4]\u05de²|\u05e0\u05de\u05d5\u05dc\/\u05dc)`;
  const labResult=new RegExp(String.raw`(?<![\p{L}\p{N}])(?:[A-Za-z\u05d0-\u05ea][a-z0-9\u05d0-\u05ea+/]{0,25}[ \t]*=[ \t]*|${labName}[ \t]+(?:is[ \t]+)?)[<>≤≥]?[\-−]?\d+(?:[.,/]\d+)*(?:[ \t]*${labUnit})?`,'giu');
  function keepLabResults(box){
    for(const row of box.querySelectorAll('p,li,td,th')){
      if(row.querySelector('p,li,td,th'))continue;
      const matches=[...row.textContent.matchAll(labResult)];
      if(!matches.length)continue;
      const walker=proseWalker(row),nodes=[];let offset=0;
      while(walker.nextNode()){
        const node=walker.currentNode;
        nodes.push({node,start:offset,end:offset+node.length});offset+=node.length;
      }
      for(const hit of matches.reverse()){
        const end=hit.index+hit[0].length;
        const a=nodes.find(n=>n.end>hit.index),b=nodes.find(n=>n.end>=end);
        // Never split a Markdown choice heading. Its printed option is
        // rendered independently below and receives its own result grouping.
        if(!a||!b||a.node.parentElement.closest('strong')!==b.node.parentElement.closest('strong'))continue;
        const range=new Range(),group=document.createElement('span');
        range.setStart(a.node,hit.index-a.start);
        range.setEnd(b.node,end-b.start);
        group.className='mcq-lab-result';
        group.append(range.extractContents());range.insertNode(group);
        // Cut out of a longer Latin run, the result leaves its space inside that run, where it jumps to the far side ("2.5 BUN=45" read "BUN=452.5").
        const before=group.previousSibling,space=before?.nodeName==='BDI'&&before.textContent.match(/\s+$/u)?.[0];
        if(space){let last=before;while(last.lastChild)last=last.lastChild;last.data=last.data.replace(/\s+$/u,'');before.after(space);}
      }
    }
  }
  function rich(value, {stem = false, explanation = false} = {}) {
    const box = document.createElement('div');
    const decoder = document.createElement('textarea');
    let text = String(value).replace(/\\n/g, '\n').replace(/\\t/g, ' ');
    for(let i=0;i<6;i++){
      const next=text.replace(/\\+(["'“”״])/g,'$1').replace(/\\+(?=&(?:#\d+|#x[a-f0-9]+|[a-z]+);)/gi,'').replace(/&(?:#\d+|#x[a-f0-9]+|[a-z]+);/gi,entity=>{decoder.innerHTML=entity;return decoder.value;});
      if(next===text)break;text=next;
    }
    // Escape source HTML before interpreting the bank's Markdown. Links and
    // Markdown images are text only; exam images come from the copied manifest.
    text=HazzardChapterContent.tidyBrackets(text).replace(/\(\.([א-ת])/gu,'($1').replace(/(^|[^א-ת])([בהוכלמש])\s*([-־])\s*(?=[A-Za-z0-9~≈±])/gu,'$1$2$3').replace(/([-־])\s+(?=[~≈±]?\d)/gu,'$1');
    text=text.replace(/\n(?=\s*(?:\*\*)?[A-Dא-ד][.)׳]\s)/gu,'\n\n');
    box.innerHTML = marked.parse(escape(text));
    for (const node of box.querySelectorAll('a,img')) node.replaceWith(document.createTextNode(node.textContent || node.getAttribute('alt') || ''));
    // Markdown creates independent paragraphs, list items and table cells.
    // Hebrew prose sets RTL, including drug-first options. A Hebrew answer
    // label alone must not turn an otherwise English explanation into RTL.
    for (const block of box.querySelectorAll('p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th')) {
      const text = block.textContent;
      // A lone answer letter is a label; a prefix letter joined by a hyphen (ב-AORTIC) is Hebrew prose.
      const prose = (/[A-Za-z]/.test(text)?text.replace(/(?<![\p{L}])[אבגדה](?![\p{L}\u2060\u05be-])/gu,''):text).replace(/\b(?:options?|answers?|choices?)(?:\s+(?:is|are|correct|incorrect))*\s*[:\-]?\s*\(?[אבגדה]['׳]?/giu, '');
      block.dir = explanation ? HazzardChapterContent.textDir(prose) : /[\u05d0-\u05ea]/.test(prose) ? 'rtl' : 'ltr';
      // A complete English quotation keeps its trailing Hebrew page cite outside.
      if (/^["\u201c][^\u05d0-\u05ea\n]+["\u201d]\s*\(\u05e2\u05de['\u05f3]\s*\d+(?:[-\u2013, ]\d+)*\)\.?$/.test(text.trim())) {
        block.dir='ltr';
        const quote=text.match(/^[\s\S]*["\u201d](?=\s*\()/)[0];
        const cite=document.createElement('bdi');cite.dir='rtl';cite.className='mcq-quote-cite';
        cite.textContent=text.slice(quote.length).trim();block.replaceChildren(document.createTextNode(quote+' '),cite);
      } else if (block.dir === 'rtl' && /\bms\d+<[A-Za-z]{2,}\b/.test(text)) {
        const tw = proseWalker(block);
        while (tw.nextNode()) tw.currentNode.data = tw.currentNode.data.replace(/\bms(\d+)<([A-Za-z]{2,})\b/g, '$2 > $1 ms');
      }

    }
    const citationWalker=proseWalker(box),citationNodes=[];
    while(citationWalker.nextNode())citationNodes.push(citationWalker.currentNode);
    for(const node of citationNodes){
      const fragment=document.createDocumentFragment();let end=0;
      if(node.parentElement.closest('[dir]')?.dir==='ltr')continue;
      for(const m of node.data.matchAll(/\([^()\n]*\)|[A-Z][A-Za-z'’ \t]+,\s*מהדורה\s+\d+[.;]?/gu)){
        const body=m[0].replace(/^\(/,''),he=(body.match(/[א-ת]/g)||[]).length,latin=(body.match(/[A-Za-z0-9]/g)||[]).length;
        // Keep an English citation separate from a Hebrew-prefixed term.
        if(!he && /^(?:Hazzard|Harrison)\b/.test(body) && /[\u05d0-\u05ea]+[-\u05be]\s*[^\u05d0-\u05ea()]*[A-Za-z0-9]\s*$/.test(node.data.slice(0,m.index))){
          fragment.append(document.createTextNode(node.data.slice(end,m.index)));
          const cite=document.createElement('bdi');cite.dir='ltr';cite.className='mcq-citation-run';cite.textContent=m[0];fragment.append(cite);end=m.index+m[0].length;continue;
        }
        if(!he||!/^[^\p{L}\p{N}]*[A-Za-z0-9]/u.test(body)||latin<=he||!/^\(?\s*(?:Hazzard|Harrison|NEJM|JAMA|Lancet|BMJ|Official|MOH|MoH|Brookdale|Beers|AGS|IWG|ADA|ESC|ACC|AHA|KDIGO|GOLD|NICE|WHO|USPSTF|Cochrane|CDC|ACIP|DSM|EWGSOP|PROMISE)|עמ['׳]\s?\d|\bPDF\s?p?\.?\s?\d|\bpp?\.\s?\d|et al\.?|מהדורה\s+\d/u.test(m[0]))continue;
        fragment.append(document.createTextNode(node.data.slice(end,m.index)));
        const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.className='mcq-citation-run';
        let partEnd=0;
        for(const part of m[0].matchAll(/[א-ת](?:[^,;()]|[,;](?=\d))*/gu)){
          bdi.append(document.createTextNode(m[0].slice(partEnd,part.index)));
          const rtl=document.createElement('bdi');rtl.dir='rtl';rtl.className='mcq-citation-hebrew';rtl.textContent=part[0].trimEnd();bdi.append(rtl,document.createTextNode(part[0].slice(part[0].trimEnd().length)));partEnd=part.index+part[0].length;
        }
        bdi.append(document.createTextNode(m[0].slice(partEnd)));fragment.append(bdi);end=m.index+m[0].length;
      }
      if(end){fragment.append(document.createTextNode(node.data.slice(end)));node.replaceWith(fragment);}
    }
    const walker = proseWalker(box), nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const block = node.parentElement.closest('[dir]');
      // English prose uses native word wrapping. Isolate only Hebrew labels.
      if(block?.dir==='ltr'){
        node.data=node.data.replace(/←/g,'→');
        const fragment=document.createDocumentFragment();let end=0;
        for(const m of node.data.matchAll(/(?<![\p{L}])[א-ד][.)׳]/gu)){
          fragment.append(document.createTextNode(node.data.slice(end,m.index)));
          const label=document.createElement('bdi');label.dir='ltr';label.className='mcq-option-label';label.textContent=m[0];fragment.append(label);end=m.index+m[0].length;
        }
        if(end){fragment.append(document.createTextNode(node.data.slice(end)));node.replaceWith(fragment);}continue;
      }
      const fragment = document.createDocumentFragment();
      const prose=s=>block?.dir==='rtl'?s.replace(/→|[-–—]\s*>/g,'←'):s;
      // Keep terms, doses and numeric ranges in logical LTR order. Leave source
      // characters intact; CSS separates terms glued to Hebrew in the import.
      // A run starts with a letter/number, never a Hebrew prefix's hyphen.
      // Combining accents and Greek/micro units belong to the same LTR token.
      const runs = latinRuns();
      let end = 0;
      for (const match of node.data.matchAll(runs)) {
        let start = match.index, textMatch = match[0];
        if (block?.dir === 'rtl') {
          const clause = hebrewClauseNumber(node.data.slice(0, start), textMatch);
          // The clause's own number stays one left-to-right run (a range 2–3 must not read 3–2).
          if (clause) { const number = /^\d+(?:[.,\u2013-]\u2060?\d+)*/u.exec(textMatch)[0].length, run = document.createElement('bdi'); run.dir = 'ltr'; run.textContent = textMatch.slice(0, number); fragment.append(document.createTextNode(prose(node.data.slice(end, start))), run); end = start + number; }
          start += clause; textMatch = textMatch.slice(clause);
        }
        fragment.append(document.createTextNode(prose(node.data.slice(end, start))));
        end = match.index + match[0].length;
        const parts = block?.dir === 'rtl' ? numberListParts(textMatch) : null;
        for (const [from, to, isRun] of parts || [[0, textMatch.length, true]]) {
          if (!isRun) { fragment.append(document.createTextNode(textMatch.slice(from, to))); continue; }
          const bdi = document.createElement('bdi'); bdi.dir = 'ltr'; bdi.textContent = textMatch.slice(from, to);
          const runStart = start + from, runEnd = start + to;
          // Reserve room for an RTL sentence-ending mark beside a wrapped Latin run.
          if (block?.dir === 'rtl' && runEnd === end && /^\?\s*$/.test(node.data.slice(end)) && node === block.lastChild) bdi.classList.add('mcq-terminal-latin');
          if (/[\u05d0-\u05ea]/.test(node.data[runStart - 1] || '')) bdi.classList.add('mcq-gap-before');
          if (/[\u05d0-\u05ea]/.test(node.data[runEnd] || '')) bdi.classList.add('mcq-gap-after');
          fragment.append(bdi);
        }
      }
      fragment.append(document.createTextNode(prose(node.data.slice(end))));
      node.replaceWith(fragment);
    }
    // Rebuild continuous Latin runs across inline emphasis, preserving the
    // formatting of each original character and explicit Markdown line breaks.
    const blocks='p,li,h1,h2,h3,h4,h5,h6,blockquote,td,th';
    for(const block of box.querySelectorAll(blocks)){
      if(block.dir!=='rtl'||block.querySelector(blocks))continue;
      for(const bdi of [...block.querySelectorAll('bdi')])if(isProseNode(bdi)&&!bdi.closest('.mcq-citation-run'))bdi.replaceWith(...bdi.childNodes);
      const segments=new Map();let text='';
      function collect(node){
        const start=text.length,whole=node.nodeName==='BR'||node.classList?.contains('mcq-citation-run')||node.nodeType===1&&!isProseNode(node);
        if(node.nodeType===3)text+=node.data;
        else if(whole)text+='\n';
        else for(const child of node.childNodes)collect(child);
        segments.set(node,{start,end:text.length,whole});
      }
      for(const child of block.childNodes)collect(child);
      const runs = latinRuns();
      function slice(start,end){
        const fragment=document.createDocumentFragment();
        function copy(node){
          const seg=segments.get(node);
          if(seg.end<=start||seg.start>=end)return null;
          if(seg.whole)return node.cloneNode(true);
          if(node.nodeType===3)return document.createTextNode(node.data.slice(Math.max(0,start-seg.start),Math.min(node.length,end-seg.start)));
          const clone=node.cloneNode(false);for(const child of node.childNodes){const part=copy(child);if(part)clone.append(part);}return clone.childNodes.length?clone:null;
        }
        for(const child of block.childNodes){const part=copy(child);if(part)fragment.append(part);}return fragment;
      }
      const output=document.createDocumentFragment();let end=0;
      for(const m of text.matchAll(runs)){
        let start=m.index,matchText=m[0];
        {const clause=hebrewClauseNumber(text.slice(0,start),matchText);
          // The clause's own number stays one left-to-right run (a range 2–3 must not read 3–2).
          if(clause){const number=/^\d+(?:[.,\u2013-]\u2060?\d+)*/u.exec(matchText)[0].length,bdi=document.createElement('bdi');bdi.dir='ltr';bdi.className='mcq-latin-run';if(/[\u05d0-\u05ea]/.test(text[start-1]||''))bdi.classList.add('mcq-gap-before');output.append(slice(end,start));bdi.append(slice(start,start+number));output.append(bdi);end=start+number;}
          start+=clause;matchText=matchText.slice(clause);}
        output.append(slice(end,start));
        // A number after punctuation can start the next Hebrew clause.
        // Leave it and the separator outside the preceding Latin isolate.
        if(/^[ \t\u00a0]+[\u05d0-\u05ea]/u.test(text.slice(start+matchText.length)))
          matchText=matchText.replace(/(?<=[\p{Script=Latin})\]])[.,;:][ \t\u00a0]+\d+$/u,'');
        // A closing mark belongs to the Hebrew line and stays outside this run, at its left.
        for(const [from,to,isRun] of numberListParts(matchText)||[[0,matchText.length,true]]){
          const runStart=start+from,runEnd=start+to;
          if(!isRun){output.append(slice(runStart,runEnd));continue;}
          const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.className='mcq-latin-run';bdi.append(slice(runStart,runEnd));bdi.normalize();
          if(/[\u05d0-\u05ea]/.test(text[runStart-1]||''))bdi.classList.add('mcq-gap-before');
          if(/[\u05d0-\u05ea]/.test(text[runEnd]||''))bdi.classList.add('mcq-gap-after');
          // Join internal hyphens without absorbing RTL trailing clause punctuation.
          const tw=proseWalker(bdi),nodes=[];while(tw.nextNode())nodes.push(tw.currentNode);
          for(const node of nodes)node.data=node.data.replace(/[←→]/g,'→').replace(/([\p{Script=Latin}0-9])-(?=[\p{Script=Latin}0-9])/gu,'$1\u2060-\u2060');
          output.append(bdi);
        }
        end=start+matchText.length;
      }
      output.append(slice(end,text.length));block.replaceChildren(output);
    }
    // Keep short English brackets whole; long titles keep their normal wrapping.
    const bracketWalker=proseWalker(box),bracketNodes=[];
    while(bracketWalker.nextNode())bracketNodes.push(bracketWalker.currentNode);
    for(const node of bracketNodes){
      const fragment=document.createDocumentFragment();let end=0;
      for(const m of node.data.matchAll(/(\([ \t]*['"„“”‘’]?[\p{Script=Latin}\p{Script=Greek}µ0-9][^()\nא-ת]*\))([ \t]*[?!.:;,…]+(?=\s*$))?/gu)){
        const inner=m[1].slice(1,-1).replace(/\u2060/g,'');
        const short=inner.length<=30&&inner.trim().split(/\s+/u).length<=4;
        fragment.append(document.createTextNode(node.data.slice(end,m.index)));
        if(short){const span=document.createElement('span');span.className='mcq-short-bracket';span.textContent=m[0];fragment.append(span);}
        else {
          const first=m[0].match(/^\([ \t]*\S+/u)[0],last=m[1].match(/\S+[ \t]*\)$/u)[0]+(m[2]||'');
          const edge=text=>{const span=document.createElement('span');span.className='mcq-bracket-edge';span.textContent=text;return span;};
          if(first.length+last.length>=m[0].length)fragment.append(document.createTextNode(m[0]));
          else fragment.append(edge(first),document.createTextNode(m[0].slice(first.length,m[0].length-last.length)),edge(last));
        }
        end=m.index+m[0].length;
      }
      if(end){fragment.append(document.createTextNode(node.data.slice(end)));node.replaceWith(fragment);}
    }
    for(const list of box.querySelectorAll('ul,ol'))list.dir=list.querySelector('li')?.dir||'auto';
    for(const block of box.querySelectorAll(blocks)){
      if(block.querySelector(blocks))continue;
      // A word joiner crosses the isolate boundary without splitting the Latin
      // phrase into independently reordered boxes. Its later words still wrap.
      const tw=proseWalker(block),chars=[];let n;
      while(n=tw.nextNode())for(let i=0;i<n.length;i++)chars.push({node:n,offset:i,char:n.data[i]});
      for(const m of [...chars.map(c=>c.char).join('').matchAll(/[א-ת]+[-־](?=[~≈±<>≤≥]?[\p{Script=Latin}0-9])/gu)].reverse()){
        const last=chars[m.index+m[0].length-1],first=chars[m.index+m[0].length];
        last.node.insertData(last.offset+1,'\u2060');
        const bdi=first.node.parentElement.closest('bdi');
        if(bdi&&/^[A-Z]{2,12} [A-Z]{2,12}$/.test(bdi.textContent)&&bdi.textContent.length<=21)bdi.classList.add('mcq-prefix-run');
      }
      if(block.dir==='rtl')for(const bdi of block.querySelectorAll('bdi')){
        if(!isProseNode(bdi))continue;
        const next=bdi.nextSibling;
        // Printed with a space before it ("MCI ?"), the mark still never starts a line alone.
        if(next?.nodeType===3&&/^\s+[?!]\s*$/.test(next.data))next.data=next.data.replace(/^\s+/,'\u00a0');
        if(next?.nodeType===3&&/^\u00a0?[.,;:!?](?=\s*[א-ת]|\s*$)/u.test(next.data)){
          // Keep trailing RTL punctuation outside the LTR isolate so it sits to the left of the number/Latin term.
          if(!next.data.startsWith('\u2060')){
            if(/^[.,;:!?][א-ת]/u.test(next.data)){
              const ch=next.data[0];next.deleteData(0,1);
              const p=document.createElement('span');p.className='mcq-gap-after';p.textContent='\u2060'+ch;
              bdi.after(p);
            }else next.insertData(0,'\u2060');
          }
        }
      }
      for(const bdi of block.querySelectorAll('bdi'))if(isProseNode(bdi)&&!bdi.textContent)bdi.remove();
    }
    // Keep a comparison sign with its value and a journal's page range together, without changing the text.
    const rangeWalker=proseWalker(box),rangeNodes=[];
    while(rangeWalker.nextNode())rangeNodes.push(rangeWalker.currentNode);
    for(const node of rangeNodes){
      const matches=[...node.data.matchAll(/\b\d{4};\d+(?:\(\d+\))?:(\d+[-\u2013]\d+)|(?:[<>]=?|[≤≥])[ \t\u00a0]+\d+(?:[.,]\d+)*%?/gu)];
      if(!matches.length)continue;
      const fragment=document.createDocumentFragment();let end=0;
      for(const m of matches){
        const value=m[1]||m[0],start=m.index+m[0].length-value.length;
        fragment.append(document.createTextNode(node.data.slice(end,start)));
        const span=document.createElement('span');
        span.className=m[1]?'mcq-page-range':'mcq-lab-number';
        span.textContent=value;fragment.append(span);end=start+value.length;
      }
      fragment.append(document.createTextNode(node.data.slice(end)));node.replaceWith(fragment);
    }
    // A Hebrew source label must not reorder two independent English titles.
    for(const block of box.querySelectorAll('p')){
      const match=/^(\u05de\u05e7\u05d5\u05e8:\s*)([^\u05d0-\u05ea]+) \u00b7 ([^\u05d0-\u05ea]+)$/.exec(block.textContent);
      if(!match||!/[A-Za-z]/.test(match[2])||!/[A-Za-z]/.test(match[3]))continue;
      const source=text=>{const bdi=document.createElement('bdi');bdi.dir='ltr';bdi.className='mcq-source-title';bdi.textContent=text;return bdi;};
      block.replaceChildren(document.createTextNode(match[1]),source(match[2]),document.createTextNode(' \u00b7 '),source(match[3]));
    }
    if(/\d/.test(text))keepLabResults(box);
    return box.innerHTML;
  }
  function boldLabResults(text){
    const normal = /\([ \t]*(?:(?:נורמה|נורמלי|תקין|ערך תחתון תקין|normal(?: range)?)[ \t:–-]*(?:עד[ \t]+)?[<>≤≥]?[ \t]*\d[^()\n]*|\d+(?:\.\d+)?[ \t]*[-–][ \t]*\d+(?:\.\d+)?[ \t]*)\)/giu;
    const result = /(?<![\p{L}\p{N}./])(?:\d+(?:[.,]\d+)*)(?:[ \t]*(?:[munpfµμ]?g|[munpµμ]?mol|mEq|[munpµμ]?[iIlL]?U|mOsm)\/(?:dL|mL|L|l|kg)|[ \t]*נמול\/ל|%)?[ \t]*$/u;
    let output='',end=0;
    for(const m of text.matchAll(normal)){
      const before=text.slice(end,m.index),value=result.exec(before);
      if(!value)continue;
      const prefix=before.slice(0,value.index);
      // Unitless results require an explicit lab name; skip scores and strength.
      if(!/[/%]/.test(value[0])&&!/(?:TSH|T4|FT4|CRP|CK|PTH|B12|HbA1c)\s*(?:היא|הוא|=)?\s*$/iu.test(prefix))continue;
      // Include a directly attached test name and equals sign, as printed.
      const label=/(?:[A-Za-z][A-Za-z0-9]*[ \t]*=[ \t]*)$/u.exec(prefix);
      const start=end+value.index-(label?.[0].length||0),finish=m.index-before.match(/[ \t]*$/u)[0].length;
      if(text[start-1]==='*'||text[finish]==='*')continue;
      output+=text.slice(end,start)+'**'+text.slice(start,finish)+'**';end=finish;
    }
    return output+text.slice(end);
  }
  // The printed reviews use merged cells, scientific notation and inline
  // plates. Numbers consume characters from the same plain text used in
  // search and saved work. Never interpret the source text as markup.
  function reviewHTML(q,text,layout,feedback=false){
    let at=0,lone=false,said=-1;
    return layout.map((part,partIndex)=>{
      if(partIndex<=said){if(typeof part==='number')at+=part;return '';}
      if(typeof part==='number'){
        const start=at;
        at+=part;
        // The export leaves the toolbar bars and joins a printed number
        // to its title. Restore their space without shifting source offsets.
        const run=text.slice(start,at).replace(/(\|\|TABLE [IVX]+-\d+(?:[A-Z](?=[A-Z][a-z]))?\.?)(?=[A-Z]|$)/g,'$1 ');
        const clean=run.replaceAll('||','');
        const reference=feedback&&q.reviewClarification;
        if(reference?.table&&partIndex===layout.length-1){
          const offset=clean.indexOf('TABLE '+reference.table+'.');
          if(offset>=0)return escape(clean.slice(0,offset))+'<p class="review-printed-table-title">'+
            '<a href="'+escape(HazzardEvidence.teachingLink(q.id,'study-target'))+'">'+escape(reference.label)+'</a></p>';
        }
        // The title may end in an italic name or in the raised letter of a footnote.
        let next=partIndex+1,rest='',read=at;const open=[];
        for(;typeof layout[next]==='number'||/^\/?(?:sup|sub|i)$/.test(layout[next]||'');next++){
          const more=layout[next];
          if(typeof more==='number'){rest+=escape(text.slice(read,read+more));read+=more;}
          else{if(more[0]==='/'&&open.pop()!==more.slice(1))break;if(more[0]!=='/')open.push(more);rest+='<'+more+'>';}
        }
        if(layout[next]==='table'&&!open.length){
          const title=clean.match(/\bTABLE [IVX]+-\d+[A-Z]?\.?[^\n]*$/i);
          if(title){
            said=next-1;
            return escape(clean.slice(0,title.index))+'<p class="review-printed-table-title">'+escape(rest?title[0].replace(/^TABLE/i,'Table'):title[0].replace(/^TABLE/i,'Table').trim())+rest+'</p>';
          }
        }
        // The export kept the title of a printed table and not the table. Alone at the end it names nothing.
        lone||=feedback&&/^\s*TABLE [IVX]+-\d+[^\n]*$/.test(clean)&&!layout.slice(partIndex).some(next=>next==='table'||/^image/.test(next));
        return lone?'<span hidden>'+escape(clean)+'</span>':escape(clean);
      }
      const image=/^image(\d+)$/.exec(part);
      if(image){
        const i=Number(image[1]);
        return q.images[i]&&(i>=q.stemImageCount)===feedback?questionImageHTML(q.images[i],i,feedback):'';
      }
      if(part==='table')return '<div class="mcq-lab-scroll" tabindex="0" role="region" aria-label="Review table"><table class="mcq-lab-table" dir="ltr">';
      if(part==='/table')return '</table></div>';
      const cell=/^(th|td):(\d+):(\d+)$/.exec(part);
      if(cell)return '<'+cell[1]+' rowspan="'+cell[2]+'" colspan="'+cell[3]+'">';
      // A power is written with raised digits (10⁵): raised once more it is too small to read.
      const beside=part==='sup'?layout[partIndex+1]:part==='/sup'&&layout[partIndex-1];
      if(typeof beside==='number'&&/^[⁰¹²³⁴-⁹]+$/.test(part==='sup'?text.slice(at,at+beside):text.slice(at-beside,at)))return '';
      return /^\/?(p|i|strong|sup|sub|ul|ol|li|thead|tbody|tr|td|th)$/.test(part)?'<'+part+'>':'';
    }).join('');
  }
  function stemHTML(q){
    if(q.he)q=HazzardMCQ.displayQuestion(q);
    if(q.reviewLayout)return reviewHTML(q,q.q,q.reviewLayout.stem);
    const table=q.inHebrew?null:q.labTable;
    const stem=text=>{
      if(!text.includes('•'))return rich(text,{stem:true});
      const [intro,...points]=text.split('•');
      return rich(intro,{stem:true})+'<ul class="mcq-stem-points" dir="'+questionScript(q).dir+'">'+points.filter(p=>p.trim()).map(p=>'<li>'+rich(p.trim(),{stem:true})+'</li>').join('')+'</ul>';
    };
    if(!table||!table.span||!q.q.includes(table.span))return stem(table?q.q:boldLabResults(q.q));
    const at=q.q.indexOf(table.span);
    // Preserve merged assessment rows and side-by-side patient comparisons.
    const results=!table.groups&&table.header.length<=4?' data-lab-results':'';
    const cell=value=>table.direction==='rtl'?rich(value):String(value).split(/(\d+(?:[.,]\d+)*(?:\s*[-\u2013\u2212]\s*\d+(?:[.,]\d+)*)?)/g).map((part,i)=>i%2?'<span class="mcq-lab-number">'+escape(part)+'</span>':escape(part)).join('');
    let start=0;
    const body=(table.groups||[table.rows.length]).map(size=>{
      const rows=table.rows.slice(start,start+size);start+=size;
      return '<tbody>'+rows.map((row,r)=>'<tr>'+row.map((v,i)=>{
        if(!i&&table.groups)return r?'':'<th scope="rowgroup" rowspan="'+size+'">'+cell(v)+'</th>';
        if(i===(table.groups?1:0))return '<th scope="row">'+cell(v)+'</th>';
        return '<td>'+(table.header[i]?.startsWith('Value')?'<strong>'+cell(v)+'</strong>':cell(v))+'</td>';
      }).join('')+'</tr>').join('')+'</tbody>';
    }).join('');
    return stem(q.q.slice(0,at))+'<div class="mcq-lab-scroll" tabindex="0" role="region" aria-label="'+escape(table.caption||'Laboratory results')+'"><table class="mcq-lab-table"'+results+' dir="'+(table.direction==='rtl'?'rtl':'ltr')+'"><thead><tr>'+table.header.map(h=>'<th scope="col">'+cell(h)+'</th>').join('')+'</tr></thead>'+body+'</table></div>'+stem(q.q.slice(at+table.span.length));
  }
  // Retain the full, ordered image list for offline and saved sessions. Only
  // the diagnostic images belong above the choices. Teaching figures follow
  // the graded explanation on every route that can show it.
  function questionImagesHTML(q,feedback=false){
    if(q.reviewLayout)return ''; // Already placed within the stem or the explanation.
    const images=q.images||[],cut=q.stemImageCount??images.length;
    return images.flatMap((url,i)=>(i>=cut)===feedback?[questionImageHTML(url,i,feedback)]:[]).join('');
  }
  function questionImageHTML(url,i,feedback){
    const label=(feedback?'Explanation image ':'Question image ')+(i+1);
    const d=window.HazzardQuestionImages?.[String(url||'').split('/').pop()];
    const w=d?.[0],h=d?.[1];
    const btnStyle=w&&h?' style="width:min(100%,'+w+'px)"':'';
    const imgAttrs=w&&h?' width="'+w+'" height="'+h+'" loading="lazy" decoding="async" style="width:100%;height:auto;aspect-ratio:'+w+'/'+h+'"':' loading="lazy" decoding="async"';
    return '<button type="button" class="mcq-image" data-image="'+i+'" aria-label="Enlarge '+label.toLowerCase()+'"'+btnStyle+'><img src="'+escape(url)+'" alt="'+label+'"'+imgAttrs+'></button>';
  }
  function explanationLines(q,order){
    if(!q.explanationParts||!q.optionRationales)return [{line:q.explanation||'',label:-1}];
    const letters=questionScript(q).letters,display=new Map(order.map((original,i)=>[original,i]));
    // Prose naming an option by its paper letter ("Option B") names the letter it has on screen when options are shuffled.
    const source=new Map(q.optionRationales.flatMap((rows,i)=>rows.map(r=>[r.sourceLabel,i])));
    const onScreen=text=>order.every((n,i)=>n===i)?text:
      text.replace(/((?:Key note: The key accepts |הערת מפתח: המפתח מקבל ))[A-Jא-י](?:, [A-Jא-י])+(?=\.)/gu,
        (_,prefix)=>prefix+answerLabels(q,order))
      .replace(/\b(Options?\s+)([A-J])\b/g,(m,word,label)=>source.has(label)&&display.has(source.get(label))?word+letters[display.get(source.get(label))]:m);
    const lines=[];
    for(const part of q.explanationParts){
      if(Object.hasOwn(part,'text')){lines.push({line:onScreen(part.text),label:-1});continue;}
      for(const [i,j] of [...part.options].sort((a,b)=>display.get(a[0])-display.get(b[0]))){
        const r=q.optionRationales[i][j],label=display.get(i);
        lines.push({line:r.prefix+letters[label]+onScreen(r.body),label});
      }
    }
    // Official key notes may be appended without touching the published rationale fields.
    if(q.kind==='past'&&q.explanation?.includes('\nKey note:')){
      const original=q.explanationParts.flatMap(part=>Object.hasOwn(part,'text')
        ? [part.text]
        : part.options.map(([i,j])=>{const r=q.optionRationales[i][j];return r.prefix+r.sourceLabel+r.body;})).join('\n');
      if(q.explanation.startsWith(original)){
        const addition=q.explanation.slice(original.length).trim();
        if(addition.startsWith('Key note:'))lines.push({line:onScreen(addition),label:-1});
      }
    }
    return lines;
  }
  // Keep the displayed order of Hebrew option letters in an English sentence.
  // The rich text renderer may already have isolated the final letter with its period.
  function isolateAnswerLabels(p,text){
    const list=text.match(/(?:^\s*Key note:\s*The key accepts |Accepted answers: |the answers are\s|^Options shuffled\. Official paper order: answer )[א-י](?:,\s*[א-י])+(?=\.|$)/u);
    if(!list)return;
    // Keep the result sentence in one flex item so the letters wrap with their punctuation.
    if(p.matches('.mcq-result')&&!p.firstElementChild){
      const line=document.createElement('span');line.dir='ltr';
      line.append(...p.childNodes);p.append(line);
    }
    const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT),letters=[];
    let left=list.index+list[0].length;
    while(left>0&&walker.nextNode()){
      const node=walker.currentNode;
      if(!node.parentElement.closest('bdi.mcq-option-label')){
        for(const m of node.data.slice(0,left).matchAll(/[א-י]/gu))letters.push([node,m.index]);
      }
      left-=node.length;
    }
    for(const [node,at] of letters.reverse()){
      const label=document.createElement('bdi'),range=document.createRange();
      label.dir='ltr';label.className='mcq-option-label';
      range.setStart(node,at);range.setEnd(node,at+1);range.surroundContents(label);
    }
  }
  // Collect source information while retaining the authored text nodes for saved marks.
  // chapterBook: the book of a review question ("Harrison 22e"), whose "(Chaps. 21 and 191)" names that book's chapters.
  function explanationSources(body,chapterBook=''){
    const sources=[],seen=new Set(),clean=s=>s.replace(/[\u200e\u200f]/g,'').replace(/^[\s([·]+|[\s)\].;·]+$/g,'').replace(/\s+/g,' ').trim();
    function add(label,href){
      label=clean(label);if(!label)return;
      const key=citationKey(label)+'\n'+(href||'');
      if(seen.has(key))return;
      seen.add(key);sources.push({label,href});
    }
    function hide(node){
      node.classList.add('answer-source-original','reading-source-former');
    }
    // These expressions consume locators only. For example, "Table 95-1 prints..." is clinical prose.
    const point=String.raw`(?:pp?\.?|pages?|עמ[׳']?|עמודים)\s*`+HazzardChapterContent.PAGE_LIST;
    const obj=String.raw`(?:tables?|fig(?:ure)?s?\.?|boxes|box|טבלה|לוח|איור)\s*\d+(?:[.‑–−—-]\d+)+(?:[A-Za-z])?`;
    const book=String.raw`(?:(?:Hazzard|Harrison|Ham[’']s)(?:\s*\d{1,2}(?:e|th(?: ed\\.)?))?[,:\s]*)?`;
    const locator=book+'(?:'+point+'|'+obj+')';
    const sequence=new RegExp('^(?:(?:current practice:|(?:ch(?:apter)?\\.?\\s*\\d+|footnote|Bhandari and Swiontkowski)[,;])\\s*)?'+locator+'(?:[;,· ]+(?:(?:and|or)\\s+)?'+locator+')*$','iu');
    // A garbled chapter number ("Chap. 8622e-->") is an aside too: it leaves the text and adds no Sources line.
    const chapterAside=chapterBook?/^\s*\*?\s*chaps?\.?\s*(?:[A-Z]?\d{1,3}(?![\dA-Za-z])|\d+[\w-]*-->\s*$)/iu:null;
    const aside=new RegExp(String.raw`[([]((?:[^()[\]\n]|\([^()\n]*\)){1,${chapterBook?400:180}})[)\]]`,'gu');
    const links='a[href^="https://"],a[href^="http://"],a.mcq-ref-page,a.pg-cite,a.cite-line';
    // A page number in a clinical aside leaves the text without dropping its diagnosis, threshold or qualifier.
    // P53, P450 and P2Y12 in clinical text are not page references.
    // Compact page labels still belong to the final Reference line.
    const plainPage=new RegExp(String.raw`(?<![\p{L}\d])(?:pp?\.|pages?\s+)\s*`+HazzardChapterContent.PAGE_LIST,'giu');
    for(const p of body.querySelectorAll('p,li')){
      if(p.closest('.mcq-ref-bar')||p.querySelector('p,li'))continue;
      const raw=p.textContent;
      if(/^(?:Reference|Sources?|אסמכתא|מקורות?)\s*[:·]/iu.test(raw.trim())){p.classList.add('answer-original-reference');continue;}
      if(/^(?:Key note|הערת מפתח|הערה למפתח)\s*[:·]/iu.test(raw.trim())){
        p.classList.add('answer-key-note');
        isolateAnswerLabels(p,raw);
      }
      // Match a parenthesis across emphasis, bidirectional spans and links without changing its text offsets.
      const spans=[...raw.matchAll(aside)]
        .filter(m=>sequence.test(m[1].trim())||HazzardChapterContent.isCitationAside(m[0])||chapterAside?.test(m[1]));
      for(const m of spans.reverse()){
        const chapters=chapterAside?.test(m[1]);
        let end=m.index+m[0].length,following=raw[end]||'';
        // "The answer is B. (Chap. 231). This ..." keeps one full stop.
        if(chapters&&following==='.'&&/[.!?]\s*$/.test(raw.slice(0,m.index))){end++;following=raw[end]||'';}
        const start=m.index-(m.index>0&&/\s/.test(raw[m.index-1])&&(!following||/[\s.,;:!?)]/.test(following))?1:0);
        const walker=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
        let startNode,endNode,startOffset=0,endOffset=0,offset=0;
        while(walker.nextNode()){
          const n=walker.currentNode,next=offset+n.length;
          if(!startNode&&start>=offset&&start<next){startNode=n;startOffset=start-offset;}
          if(end>offset&&end<=next){endNode=n;endOffset=end-offset;break;}
          offset=next;
        }
        if(!startNode||!endNode||startNode.parentElement.closest('.mcq-option-lead'))continue;
        const range=document.createRange();range.setStart(startNode,startOffset);range.setEnd(endNode,endOffset);
        if(!isProseRange(range))continue;
        const hidden=document.createElement('span');hidden.append(range.extractContents());range.insertNode(hidden);hide(hidden);
        const anchor=hidden.querySelector('a[href]');
        if(chapters){
          // One locator per chapter, so the Sources line that already names a chapter is not repeated;
          // a web address or another work cited beside the chapters is a line of its own.
          const text=m[1].replace(/\*/g,''),urls=text.match(/(?:https?:\/\/|www\.)[^\s,;)]+/gu)||[];
          let rest=text;for(const url of urls)rest=rest.replace(url,' ');
          const list=rest.match(/^\s*chaps?\.?\s*(?:[A-Z]?\d{1,3}(?![\dA-Za-z])|,|and|&|chaps?\.?|\s)+/iu)?.[0];
          if(/\d/.test(list||'')){
            for(const n of list.match(/(?<![A-Za-z])[A-Z]?\d{1,3}/gu)||[])add(chapterBook+' ch. '+n.trim());
            const other=rest.slice(list.length).replace(/^[\s,;.]+|[\s,;.]+$/gu,'');
            if(other)add(other);
          }
          for(const url of urls){
            const link=[...hidden.querySelectorAll('a[href]')].find(a=>a.textContent.includes(url));
            add(url,link?.getAttribute('href')||(url.startsWith('www.')?'https://'+url:url));
          }
        }else add(m[1],anchor?.getAttribute('href'));
      }
      const walk=proseWalker(p),texts=[];
      while(walk.nextNode())if(!walk.currentNode.parentElement.closest('a,.mcq-option-lead,.answer-source-original,.study-abbr,[data-reader-metadata]'))texts.push(walk.currentNode);
      for(const node of texts)for(const hit of [...node.data.matchAll(plainPage)].reverse()){
        const value=hit[0],before=node.data.slice(0,hit.index),after=node.data.slice(hit.index+value.length);
        // "p. 1645 prints ..." needs a subject after moving its locator into Sources.
        const subject=/^\s+(?:prints?|states?|lists?|reports?|gives?|names?|describes?)/i.test(after)&&!/(?:Hazzard|Harrison)(?:\s+\d+e)?\s*$/i.test(before);
        const left=subject?hit.index:hit.index-(before.match(/(?:,\s*|\s+)$/)?.[0].length||0);
        const range=document.createRange();range.setStart(node,left);range.setEnd(node,hit.index+value.length);
        const hidden=document.createElement('span');hidden.append(range.extractContents());range.insertNode(hidden);hide(hidden);add(value,null);
        if(subject){const at=document.createElement('span');at.dataset.readerMetadata='source-attribution';at.textContent='the cited page';hidden.after(at);}
      }
      for(const a of p.querySelectorAll(links)){
        if(a.closest('.mcq-option-lead,.answer-source-original,[data-reader-metadata],.study-abbr'))continue;
        if(a.matches('[href^="http"]')&&!/source|label|guid|guideline|study|trial|recommend|Harrison|Hazzard|et al|20\d{2}|MoH|Brookdale|ברוקדייל|משרד הבריאות|למ״ס|מקור/i.test(a.textContent))continue;
        add(a.textContent,a.getAttribute('href'));hide(a);
      }
      if(p.querySelector('.reading-source-former'))HazzardChapterContent.cleanSourceGaps(p);
    }
    const printed=sources.filter(s=>/^Printed review ch\.\s*[A-Z]?\d+$/i.test(s.label));
    if(printed.length>1){
      const chapters=[...new Set(printed.map(s=>s.label.match(/ch\.\s*(.+)$/i)[1]))];
      const first=sources.indexOf(printed[0]);
      for(const s of printed)sources.splice(sources.indexOf(s),1);
      sources.splice(first,0,{label:'Printed review chs. '+chapters.join(', '),href:null});
    }
    return sources;
  }
  // Bibliographic identity only: keep editions, page spans and object numbers distinct.
  function citationKey(label){
    return String(label||'').normalize('NFKC').toLowerCase().replace(/[\u200e\u200f]/g,'')
      .replace(/\b(hazzard|harrison|ham)[’']s\s+(?:geriatric medicine and gerontology|principles of internal medicine|primary care geriatrics),?\s+(\d+)(?:e\b|(?:st|nd|rd|th)\s+ed(?:ition)?\.?)/g,'$1 $2e')
      .replace(/^(?:sources?|מקור)\s*:\s*/u,'').replace(/[‐‑–—−]/g,'-').replace(/\s*-\s*/g,'-')
      .replace(/(?:טבלה|לוח|איור)(?=\s*\d)/gu,word=>word==='איור'?'figure':'table')
      .replace(/\b((?:hazzard|harrison|ham[’']s)\s+\d+e)\s*·\s*(?=\d)/g,'$1 p. ')
      .replace(/[\s,·:]*\b(?:pp?\.?|pages?)\s*(?=\d)/g,' p. ').replace(/(\d)\.(?=\s|$)/g,'$1')
      .replace(/\bch(?:apter)?\.?\s*(?=\d)/g,'ch. ')
      .replace(/[·,;]+/g,' ').replace(/\s+/g,' ').replace(/[\s.]+$/,'').trim();
  }
  function answerSourceLine(section,body,sources,he,sitting){
    const references=body.querySelectorAll('p.answer-original-reference,p.mcq-ref-bar');
    const citations=section.querySelector('.mcq-citations'),fallback=section.querySelector('.mcq-source');
    const order=section.querySelector('.mcq-official-order'),sourceLabels=section.querySelectorAll('[data-answer-citation]');
    if(!references.length&&!citations&&!fallback&&!sources.length&&!sourceLabels.length&&!order)return;
    const fold=document.createElement('details'),label=document.createElement('summary');
    fold.className='answer-sources';fold.dataset.readerMetadata='answer-sources';fold.dir=he?'rtl':'ltr';
    fold.append(label);
    const rows=new Map(),books=new Map();
    const bookOf=key=>key.match(/^(?:hazzard|harrison|ham(?:[’']s)?)\s+\d+e\b/u)?.[0];
    function covers(citation,detail){
      if((' '+citation+' ').includes(' '+detail+' '))return true;
      const locators=detail.match(/(?:p\.|table|figure|ch\.)\s+\d+(?:-\d+)?/g);
      if(!locators||locators.join(' ')!==detail)return false;
      return locators.every(part=>{
        if((' '+citation+' ').includes(' '+part+' '))return true;
        // A page, or a page range, inside one cited span.
        const page=part.match(/^p\. (\d+)(?:-(\d+))?$/);if(!page)return false;
        const from=Number(page[1]),to=Number(page[2]||page[1]);
        return [...citation.matchAll(/\bp\. (\d+(?:-\d+)?(?: \d+(?:-\d+)?)*)/g)].some(list=>
          list[1].split(' ').some(span=>{const [a,b=a]=span.split('-').map(Number);return a<=from&&to<=b;}));
      });
    }
    const lineText=el=>{const copy=el.cloneNode(true);copy.querySelectorAll('[data-reader-metadata="ref-links"]').forEach(n=>n.remove());return copy.textContent.trim();};
    // A Source label citing a book page a line above already cites is that source again: the line keeps one citation,
    // and the label's section name joins it after that page only when it adds words.
    function sameSource(row,key,book,existing){
      // Every page (each page of a range), table, figure and chapter the label names must already be cited.
      const detail=key.slice(book.length).trim(),locator=detail.match(/^(?:(?:p\.|table|figure|ch\.)\s+\d+(?:-\d+)?(?:\s+\d+(?:-\d+)?)*\s*)+/)?.[0].trim();
      const known=citationKey(lineText(existing));
      const parts=(locator?detail.match(/\b(?:p\.|table|figure|ch\.)\s+\d+(?:-\d+)?(?:\s+\d+(?:-\d+)?)*/g)||[]:[]).flatMap(part=>{
        const [kind,...items]=part.split(/\s+/);
        if(kind!=='p.')return [part];
        return items.flatMap(item=>{const [a,b=a]=item.split('-').map(Number);return b>=a&&b-a<=40?Array.from({length:b-a+1},(_,i)=>'p. '+(a+i)):['p. '+item];});
      });
      if(!parts.length||!parts.every(part=>covers(known,part)))return false;
      // The section names only: page, table and figure locators and joining words leave; names the line already says stay out.
      const have=new Set(known.replace(/[^\p{L}\p{N}.]+/gu,' ').split(' '));
      const section=(lineText(row).replace(/^\s*(?:Sources?|מקור)\s*:\s*/iu,'')
        .match(/^.*?\d+e\b[\s·,:]*(?:(?:pp?\.|pages?|tables?|fig(?:ure)?s?\.?|ch(?:apter)?\.?)\s*\d[\d\s,–—−-]*[\s,;·]*)+(.*)$/iu)?.[1]||'')
        .replace(/\b(?:pp?\.|pages?)\s*\d[\d\s,–—−-]*/giu,';').replace(/\b(?:tables?|fig(?:ure)?s?\.?|box(?:es)?)\s*\d+(?:[-–]\d+)?[a-z]?/giu,';')
        .split(/\s*[;,]\s*/u).map(part=>part.replace(/^[\s().]+|[\s().]+$/gu,'').replace(/^(?:and|or|&)\b\s*|\s*\b(?:and|or|&)$/giu,'').trim())
        .filter(part=>part&&!citationKey(part).replace(/[^\p{L}\p{N}.]+/gu,' ').trim().split(' ').every(w=>have.has(w))).join(', ');
      if(section){
        const page=Number(locator.match(/^p\. (\d+)/)?.[1]),nodes=[],walker=document.createTreeWalker(existing,NodeFilter.SHOW_TEXT);
        let all='';
        while(walker.nextNode()){const n=walker.currentNode;if(n.parentElement.closest('[data-reader-metadata="ref-links"]'))continue;nodes.push([n,all.length]);all+=n.data;}
        const cite=page?[...all.matchAll(new RegExp(String.raw`(?:\bpp?\.?\s*|\bpages?\s+)(`+HazzardChapterContent.PAGE_LIST+')','giu'))]
          .find(m=>m[1].split(/\s*,\s*/).some(span=>{const [a,b=a]=span.split(/\s*[–—−-]\s*/).map(Number);return a<=page&&page<=b;})):null;
        let at=all.replace(/[\s.]+$/u,'').length;
        if(cite){const end=cite.index+cite[0].length,stop=all.slice(end).search(/;|\.(?=\s|$)/u);if(stop>=0)at=end+stop;}
        const join=document.createTextNode(', '+section),hit=nodes.find(([n,start])=>start<=at&&at<start+n.length);
        if(hit){const [n,start]=hit;n.splitText(at-start);n.after(join);}
        else{const last=nodes.at(-1)?.[0],tail=last?.parentElement.closest('a')||last;tail?tail.after(join):existing.append(join);}
      }
      for(const a of row.querySelectorAll('a[href]'))if(![...existing.querySelectorAll('a[href]')].some(link=>link.href===a.href))existing.append(' · ',a.cloneNode(true));
      row.remove();return true;
    }
    function register(row,examList=false){
      const copy=row.cloneNode(true);
      copy.querySelectorAll('[data-reader-metadata="ref-links"]').forEach(el=>el.remove());
      const words=copy.textContent.trim(),key=citationKey(words);
      if(!key)return;
      const book=bookOf(key),existing=books.get(book);
      const line=rows.get(key)||(existing&&covers(citationKey(existing.textContent),key.slice(book.length).trim())?existing:null);
      if(!line&&existing&&row.matches('[data-answer-citation]')&&sameSource(row,key,book,existing))return;
      if(line){
        for(const a of row.querySelectorAll('a[href]')){
          if(![...line.querySelectorAll('a[href]')].some(link=>link.href===a.href))line.append(' · ',a.cloneNode(true));
        }
        row.remove();return;
      }
      rows.set(key,row);
      if(examList&&!book){
        // The sitting's topic description accompanies the authored citations in exam review.
        row.prepend(he?'ברשימת הבחינה · ':'Exam list · ');return;
      }
      for(const aside of HazzardEvidence.priorEditionAsides(words)){
        const locator=aside[0].slice(1,-1).match(/\b(?:pp?\.|tables?|figures?)\s*\d.*$/i);
        if(locator)rows.set(citationKey('Hazzard 7e '+locator[0]),row);
      }
      const titles=words.replace(/\bet al\./gi,'et al').split(/\.\s+(?=[A-Z][a-z]|[A-Z]{2,}\b)|;\s+(?=[A-Z\u05d0-\u05ea])(?!(?:Ch(?:\.|apters?)?|Tables?|Fig(?:\.|ures?)?|Box(?:es)?)\s*\d)/u);
      for(const title of titles){
        const key=citationKey(title),book=bookOf(key);
        if(!key)continue;
        if(book&&!books.has(book))books.set(book,row);
        if(!rows.has(key))rows.set(key,row);
      }
    }
    for(const reference of references){
      // The original stays at its published position so saved answer highlights keep their offsets.
      const copy=reference.cloneNode(true);
      const first=document.createTreeWalker(copy,NodeFilter.SHOW_TEXT).nextNode();
      if(first)first.data=first.data.replace(/^\s*(?:Reference|Sources?|אסמכתא|מקורות?)\s*[:·]\s*/iu,'');
      copy.classList.remove('answer-original-reference','answer-source-original');copy.classList.add('answer-reference');
      fold.append(copy);register(copy);
      reference.classList.add('answer-source-original');
    }
    if(citations){
      fold.append(citations);
      const row=citations.querySelector('.mcq-source-row:not([hidden])');if(row)register(row);
    }
    if(fallback){fold.append(fallback);register(fallback,!!references.length);}
    for(const row of sourceLabels){fold.append(row);register(row);}
    for(const entry of sources){
      const key=citationKey(entry.label);
      const book=bookOf(key),line=rows.get(key)||[...rows].find(([candidate])=>covers(candidate,key))?.[1];
      const href=entry.href?new URL(entry.href,location.href).href:'';
      const linked=href&&[...fold.querySelectorAll('a[href]')].some(a=>a.href===href);
      if(line){
        if(href&&!linked){
          const a=document.createElement('a');a.href=href;a.textContent=entry.label;line.append(' · ',a);
        }
        continue;
      }
      // A bare label already printed inside another source line is not a source of its own.
      const words=text=>' '+citationKey(text).replace(/[^\p{L}\p{N}.]+/gu,' ').trim()+' ';
      if(!href&&words([...fold.querySelectorAll('p')].filter(p=>!p.closest('[hidden]')).map(p=>p.textContent).join('\n')).includes(words(entry.label)))continue;
      const row=document.createElement('p');row.dir='auto';
      const existing=book&&books.get(book);
      if(existing){
        const details=entry.label.replace(/^[^,;]+e\b[,; ]*/i,'').split(/\s*[,;]\s*/);
        const fresh=details.filter(part=>!covers(citationKey(existing.textContent),citationKey(part)));
        if(!fresh.length&&(!href||linked))continue;
        const text=(fresh.length?fresh:details).join(', ');
        if(href&&!linked){const a=document.createElement('a');a.href=href;a.textContent=text;existing.append(' · ',a);}
        else existing.append(' · '+text);
        rows.set(key,existing);continue;
      }
      if(href){
        const a=document.createElement('a');a.href=href;a.textContent=entry.label;row.append(a);
      }else row.textContent=entry.label;
      fold.append(row);register(row);
    }
    const objects=citations?.querySelector('.mcq-source-objects');
    if(objects){
      const unique=objects.textContent.split(', ').filter(text=>![...rows.keys()].some(k=>covers(k,citationKey(text))));
      if(unique.length)objects.textContent=unique.join(', ');else objects.remove();
    }
    if(order)fold.append(order);
    // Every builder above can add a line another line already says (the question's own citation, a source note).
    // Hide a line whose words, page ranges included, all appear in a longer line, unless it carries a link of its own.
    const words=el=>new Set(citationKey(el.textContent).replace(/(\d+)-(\d+)/g,(m,a,b)=>b-a>0&&b-a<=40?Array.from({length:b-a+1},(_,i)=>+a+i).join(' '):m)
      .replace(/[^\p{L}\p{N}.]+/gu,' ').trim().split(' ').filter(Boolean));
    const lines=[...fold.children].filter(el=>!el.matches('summary')&&!el.hidden&&el.textContent.trim()).map(el=>[el,words(el)]);
    for(const [el,mine] of lines){
      if(!mine.size||el.querySelector('.answer-study-link'))continue;
      const longer=lines.find(([other,theirs])=>other!==el&&!other.hidden&&theirs.size>mine.size&&[...mine].every(w=>theirs.has(w)));
      const ownLink=[...el.querySelectorAll('a[href]')].some(a=>![...fold.querySelectorAll('a[href]')].some(b=>!el.contains(b)&&b.href===a.href));
      if(longer&&!ownLink)el.hidden=true;
    }
    label.textContent=he?'מקורות':'Sources';
    // Even a single wrapped lesson link can cover the page number above it.
    // Keep page numbers inline and give each named destination its own row.
    for(const group of fold.querySelectorAll('.mcq-ref-links')){
      const links=group.querySelectorAll('a[href]');
      let previous=group.closest('p')||group;
      for(const link of links){
        if(/^(?:p+\.|עמ[׳'])?\s*\d+(?:\s*[-–]\s*\d+)?$/u.test(link.textContent.trim()))continue;
        const separator=link.previousSibling;
        if(separator?.nodeType===3&&separator.data.trim()==='·')separator.remove();
        const row=document.createElement('p');row.dir='auto';
        row.append(link);previous.after(row);previous=row;
      }
      if(!group.textContent.trim())group.remove();
    }
    for(const row of fold.querySelectorAll('p')){labelPageOwners(row);HazzardChapterLabel.references(row,sitting);linkRow(row);}
    section.append(fold);
    HazzardChapterContent.cleanSourceGaps(fold);
  }

  // The next study step stays visible even when the supporting citations are folded.
  function summaryPassage(section,href){
    if(!section||!href||/^\?chapter=(?:laws|articles)&examBack=1$/.test(href))return;
    const fold=section.querySelector(':scope > .answer-sources');
    const link=document.createElement('a');
    link.href=href;link.className='answer-study-link';link.dataset.standaloneLink='1';
    link.dataset.readerMetadata='summary-passage';link.dir=section.dir;link.lang=section.lang;
    link.textContent=section.lang==='he'?'לקריאת הסיכום':'Read the summary';
    section.insertBefore(link,fold);
    if(/[?&]studyQ=/.test(href))for(const card of section.querySelectorAll('.mcq-harrison-study'))card.remove();
  }
  // A Sources row that is one link keeps a 44 px row (css/reader-navigation.css); a link inside a line of text stays inline.
  // The reference paragraph itself is always a line of text.
  function linkRow(row){
    const links=row.querySelectorAll('a[href]');
    row.classList.toggle('answer-source-link-row',!row.matches('.mcq-source-row,.answer-reference,.mcq-ref-bar')&&links.length===1&&row.textContent.trim()===links[0].textContent.trim());
  }

  // The chapter a Hazzard page stands in. Behind a citation of another book its number needs the book's name.
  const ownChapter=(id,before)=>(/^(?:Harrison|Ham)/i.test([...before.matchAll(/\b(?:Hazzard|Harrison|Ham[’']s)\b/giu)].at(-1)?.[0]||'')?'Hazzard ':'')+'ch. '+id;
  const PAGE_LIST=new RegExp(String.raw`(?:\bpp?\.?\s*|\bpages?\s+|עמ[׳']?\s*|עמוד(?:ים)?\s+)(`+HazzardChapterContent.PAGE_LIST+')','giu');
  // Label the visible citation, after merging its sources. A question's filing
  // chapter need not be the one named by the preceding page or range.
  function labelPageOwners(line){
    for(const link of line.querySelectorAll('a[href]')){
      const id=new URL(link.href,location.href).searchParams.get('chapter');
      if(!id||!/^\d+$/.test(id)||link.querySelector('[data-reader-metadata="page-owner"]'))continue;
      const text=link.textContent.replace(/\u2060/g,'').trim();
      // A Harrison or Ministry citation may point to related teaching in the
      // reader. Its own printed pages still belong to the cited work.
      if(!link.matches('.mcq-ref-page')&&
          !(/^(?:Hazzard\b|pp?\.)/i.test(text)&&text.match(PAGE_LIST)))continue;
      const cited=document.createRange();
      cited.setStart(line,0);cited.setEndAfter(link);
      const clause=cited.toString().replace(/\u2060/g,'').split(/;(?!\s*(?:tables?|figures?)\b)|\bHazzard\b/iu).at(-1);
      const last=[...clause.matchAll(/\bch(?:apter)?\.?\s*(\d+)|פרק\s*(\d+)/giu)].at(-1);
      if((last?.[1]||last?.[2])===id)continue;
      const tag=document.createElement('bdi');
      // Keep the leading space between the citation and its label in either direction.
      tag.dataset.readerMetadata='page-owner';tag.dir=link.closest('[dir]')?.dir==='rtl'?'rtl':'ltr';
      tag.textContent=' ('+ownChapter(id,cited.toString())+')';link.append(tag);
    }
  }
  // One line of source and reading links: the explanation's own Reference paragraph, or the source row when it has none.
  // Each cited page is a link; whatever the text does not name follows as a labelled link, then Summary and the sitting.
  function sourceLine(content,targets){
    const section=content.querySelector('.mcq-explanation'),citations=content.querySelector('.mcq-citations'),row=citations?.querySelector('.mcq-source-row');
    const refPara=[...(section?.querySelectorAll('.mcq-mixed p')||[])].find(p=>/^(?:Reference|אסמכתא)\s*·\s*/u.test(p.textContent.trim()));
    const line=section?.querySelector('.answer-reference')||refPara||row||content.querySelector('.mcq-source');
    if(!line||!targets)return;
    line.classList.add('mcq-ref-bar');
    line.querySelector('[data-reader-metadata="ref-links"]')?.remove();
    if(refPara&&row)row.hidden=true;
    const same=href=>{const url=new URL(href,location.href);HazzardEvidence.clearEvidence(url);return url.href;};
    const proofLinks=[targets.readHref,targets.refLinkHref,...(targets.extraReadLinks||[]).map(link=>link.href)].filter(Boolean);
    for(const link of content.querySelectorAll('a[href]')){
      const proof=proofLinks.find(href=>same(href)===same(link.href));
      if(proof)link.href=proof;
    }
    const shown=new Set([...(citations?.querySelectorAll('a[href]')||[])].filter(a=>!a.closest('[hidden]')).map(a=>same(a.href)));
    const whole=line.querySelector('a.mcq-ref-link');
    if(whole&&targets.refLinkHref)whole.href=targets.refLinkHref;
    for(const a of line.querySelectorAll('a.mcq-ref-link,a.mcq-ref-page'))shown.add(same(a.href));
    const pages=[...(targets.readPage&&targets.readHref?[{page:targets.readPage,href:targets.readHref}]:[]),...(targets.extraReadLinks||[]).filter(l=>l.page)].filter(l=>!shown.has(same(l.href)));
    // Use the destination's book chapter, even for a supporting page that
    // was absent from the original citation. Preserve the saved citation text.
    const pageChapter=href=>new URL(href,location.href).searchParams.get('chapter');
    const owner=String(targets.sourceChapter||targets.readChapter||'');
    const chapterPrefix=(href,before)=>{
      const chapter=pageChapter(href);
      return /^\d+$/.test(chapter)&&chapter!==owner?ownChapter(chapter,before)+', ':'';
    };
    if(pages.length&&targets.supportOnly){
      // Supporting book pages belong to a separate work. Register one line, so both the
      // Sources count and the page links retain their identity beside the primary source.
      const support=document.createElement('p');
      support.dataset.answerCitation='';support.dir='ltr';support.lang='en';
      support.append('Hazzard 8e, ');
      for(const {href,page} of pages){
        if(shown.has(same(href)))continue;
        if(support.childElementCount)support.append(', ');
        const link=document.createElement('a');link.href=href;link.textContent=chapterPrefix(href,support.textContent)+'p. '+page;
        link.className='mcq-ref-page';link.dataset.standaloneLink='';
        support.append(link);shown.add(same(link.href));
      }
      section.append(support);
    }else if(pages.length&&!whole){
      const text=line.querySelector('.mcq-source-text')||line,walker=proseWalker(text),nodes=[];
      while(walker.nextNode())if(!walker.currentNode.parentElement.closest('a'))nodes.push(walker.currentNode);
      for(const node of nodes){
        const spots=[];
        for(const list of node.data.matchAll(PAGE_LIST)){
          const from=list.index+list[0].length-list[1].length;
          for(const item of list[1].matchAll(/(\d+)(?:\s*[–—−-]\s*(\d+))?/g)){
            let first=Number(item[1]),last=item[2]?Number(item[2]):first;
            if(last<first)last=Number(item[1].slice(0,item[1].length-item[2].length)+item[2]); // 1232-3 is 1232 to 1233
            const hit=pages.find(l=>!shown.has(same(l.href))&&first<=l.page&&l.page<=last);
            // The first page of a list carries its label ("p. 1608"), as the supporting-page links above do: the
            // link then fills its 44 px tap box instead of leaving a gap, and "p." cannot wrap away from its number.
            const label=item.index?0:from-list.index;
            if(hit){shown.add(same(hit.href));spots.push([from+item.index-label,item[0].length+label,hit.href]);}
          }
        }
        for(const [at,length,href] of spots.reverse()){
          const range=document.createRange(),link=document.createElement('a');
          range.setStart(node,at);range.setEnd(node,at+length);
          link.className='mcq-ref-page';link.href=href;link.setAttribute('data-standalone-link','');
          range.surroundContents(link);
        }
      }
    }
    if(refPara&&targets.refLinkHref&&!/[?&]chapter=laws?(?:[&#]|$)/.test(targets.refLinkHref)&&!whole&&!line.querySelector('a.mcq-ref-page')){
      const link=HazzardEvidence.linkifyReferenceParagraph(line,targets.refLinkHref);
      if(link)shown.add(same(link.href));
    }
    // A page the line already prints (alone or inside a printed range) is not added again as a link of its own.
    const printed=[...line.textContent.matchAll(PAGE_LIST)].flatMap(list=>[...list[1].matchAll(/(\d+)(?:\s*[–—−-]\s*(\d+))?/g)].map(item=>{
      let first=Number(item[1]),last=item[2]?Number(item[2]):first;
      if(last<first)last=Number(item[1].slice(0,item[1].length-item[2].length)+item[2]);
      return [first,last];
    }));
    const extra=document.createElement('span');
    const he=section?.lang==='he';
    extra.className='mcq-ref-links';extra.dataset.readerMetadata='ref-links';extra.dir=he?'rtl':'ltr';extra.lang=he?'he':'en';
    const add=(href,label,page)=>{
      if(!href||shown.has(same(href)))return;
      shown.add(same(href));
      const link=document.createElement('a');
      const pageLabel=page&&!/^(?:#book-(?:table|figure)|#table-|#figure-)/i.test(new URL(href,location.href).hash);
      if(pageLabel&&printed.some(([first,last])=>first<=Number(page)&&Number(page)<=last))return;
      link.href=href;link.textContent=pageLabel?chapterPrefix(href,line.textContent+extra.textContent)+'p. '+page:sourceLinkLabel(label.replace(/^Teaching passage\s*·\s*/i,''),he);
      if(pageLabel){link.dir='ltr';link.lang='en';}
      link.setAttribute('data-standalone-link','');
      extra.append(' · ',link);
    };
    add(targets.readHref,targets.readLabel,targets.readPage);
    for(const l of targets.extraReadLinks||[])add(l.href,l.label,l.page);
    if(extra.childNodes.length)line.append(extra);
    if(section?.dataset.answerLayout)labelPageOwners(line);
    keepObjectNumbers(line);
  }
  // A chapter-table or figure number in the source line ("Tables 60-2 and 60-4") never breaks at its hyphen; the text is unchanged.
  const OBJECT_LIST=/(?:\b(?:Tables?|Figures?|Fig\.|Box(?:es)?)|טבל(?:ה|אות)|איור(?:ים)?)\s+(\d{1,3}-\d{1,3}[a-z]?(?:(?:\s*,\s*|\s+(?:and|to)\s+|\s*[–—]\s*|\s*(?:ו|עד)[־-]?\s*)\d{1,3}-\d{1,3}[a-z]?)*)/giu;
  function keepObjectNumbers(line){
    const walker=proseWalker(line),nodes=[];
    while(walker.nextNode())nodes.push(walker.currentNode);
    for(const node of nodes){
      const spots=[];
      for(const list of node.data.matchAll(OBJECT_LIST)){
        const from=list.index+list[0].length-list[1].length;
        for(const n of list[1].matchAll(/\d{1,3}-\d{1,3}/g))spots.push([from+n.index,n[0].length]);
      }
      for(const [at,length] of spots.reverse()){
        const range=document.createRange(),span=document.createElement('span');
        range.setStart(node,at);range.setEnd(node,at+length);
        span.style.whiteSpace='nowrap';
        range.surroundContents(span);
      }
    }
  }
  function sourceLinkLabel(label,he){
    const text=String(label||'Book passage');
    if(!he)return text.replace(/^Open (?:book passage · )?/,'').replace(/^[a-z]/,c=>c.toUpperCase());
    return text.replace(/^Open cited source$/,'המקור המצוטט')
      .replace(/^Chapter summary$/,'סיכום הפרק').replace(/^Read chapter (\d+)$/,'לקריאה בפרק $1')
      .replace(/^(?:Open (?:book passage · )?|Teaching passage · )?p\. /,'עמ׳ ').replace(/^Teaching passage · /,'קטע מהספר · ')
      .replace(/^Open Table /,'טבלה ').replace(/^Open Figure /,'איור ')
      .replace(/^Book passage$/,'הקטע בספר');
  }

  function revealAnswerMark(mark){
    mark.closest('.answer-source-original,.reading-source-former')?.classList.add('show-saved-reference','reading-revealed-target');
  }
  const answerDirection=text=>HazzardChapterContent.textDir(text);
  function labelExamTraps(body){
    for(const trap of body.querySelectorAll('.mistake-trap')){
      if(trap.querySelector(':scope > .trap-label'))continue;
      const lead=HazzardChapterContent.blockLead(trap.textContent);
      if(lead?.kind!=='trap')continue;
      const heading=document.createElement('strong');
      heading.className='trap-label';heading.dataset.readerMetadata='answer-heading';
      heading.innerHTML=HazzardIcon('warning')+(answerDirection(trap.textContent)==='rtl'?'מלכודת בבחינה':'Exam trap');

      // Retain the exact original prefix for saved highlight offsets.
      const walker=proseWalker(trap),parts=[];
      let remaining=lead.length,node;
      while(remaining>0&&(node=walker.nextNode())){
        parts.push([node,Math.min(node.length,remaining)]);
        remaining-=node.length;
      }
      for(const [part,length] of parts){
        if(length<part.length)part.splitText(length);
        const prefix=document.createElement('span');
        prefix.className='mcq-trap-prefix';part.before(prefix);prefix.append(part);
      }
      trap.prepend(heading);
      trap.querySelectorAll('.mcq-trap-prefix:not(:has([data-answer-highlight]))').forEach(prefix=>prefix.hidden=true);
      HazzardChapterContent.capitalizeBoxStart(trap);
    }
  }
  // "Mr.", "Dr.", "vs." and "U.S." end no sentence.
  function sentencesOf(text,lang){
    const out=[];
    for(const {index,segment} of new Intl.Segmenter(lang,{granularity:'sentence'}).segment(text)){
      const last=out.at(-1);
      if(last&&/(?:^|[\s(])(?:Mrs?|Ms|Drs?|St|vs|ed|pp|U\.S)\.\s*$/u.test(last.segment))last.segment+=segment;
      else out.push({index,segment});
    }
    return out;
  }
  const BRIEF='p:not(.mcq-ref-bar,.answer-original-reference,.answer-key-note,.mistake-trap)';
  function answerOverview(section,q,order,accepted,actions){
    if(!section||section.dataset.answerLayout)return;
    const body=section.querySelector(':scope > .mcq-mixed');
    if(!body)return;
    section.dataset.answerLayout='flow';
    // The printed review and the 22e reading link can use different chapter numbers.
    const sources=explanationSources(body,q.reviewLayout?'Printed review':String(q.sourceLine||'').match(/^(?:Harrison|Ham[’']s)\s+\d+e\b/u)?.[0]);
    let concept=[...body.children].find(p=>p.matches(BRIEF));
    // A whole-sentence answer ("The answer is C.") is the first line by itself; the text after it is the concept.
    const verdict=concept?.matches('.mcq-answer-declaration')&&concept.querySelector(':scope > strong[style]');
    if(verdict&&/[.!?]$/u.test(verdict.textContent.trim())){
      const range=document.createRange();range.setStartAfter(verdict);range.setEnd(concept,concept.childNodes.length);
      const rest=concept.cloneNode(false);rest.classList.remove('mcq-answer-declaration');rest.append(range.extractContents());
      if([...rest.childNodes].some(n=>!(n.nodeType===1&&n.matches('.answer-source-original'))&&n.textContent.trim())){concept.after(rest);concept=rest;}
      else concept.append(...rest.childNodes);
    }
    const lang=questionScript({q:concept?.textContent||q.explanation}),he=lang.lang==='he';
    section.dir=lang.dir;section.lang=lang.lang;body.dir=lang.dir;
    // Split presentation at sentence boundaries; the canonical explanation used for marks is unchanged.
    const conceptFragments=[];
    if(concept){
      concept.classList.add('answer-brief');
      // The answer the item states in bold at its opening stays bold; other emphasis in an explanation is plain.
      let lead=concept;
      while(lead?.nodeType===Node.ELEMENT_NODE&&(lead===concept||lead.matches('bdi,span'))&&!lead.matches('strong,b'))
        lead=[...lead.childNodes].find(n=>n.nodeType!==Node.TEXT_NODE||n.data.replace(/[\s✅️]/gu,''));
      // Isolating a number or Latin run in a right-to-left line splits one bold opening into several pieces
      // (bold, <bdi><strong>4</strong></bdi>, bold); every piece that continues it without plain text between stays bold.
      if(lead?.nodeType===Node.ELEMENT_NODE&&lead.matches('strong,b'))for(let n=lead;n;n=n.nextSibling){
        if(n.nodeType===Node.TEXT_NODE){if(n.data.trim())break;continue;}
        if(n.nodeType!==Node.ELEMENT_NODE)break;
        const pieces=n.matches('strong,b')?[n]:n.matches('bdi,span')?[...n.querySelectorAll('strong,b')]:[];
        if(!pieces.length||pieces.map(p=>p.textContent).join('')!==n.textContent)break;
        for(const p of pieces)p.classList.add('answer-lead');
      }
      const sentences=sentencesOf(concept.textContent,lang.lang);
      // Review prose sometimes names a choice in a sentence instead of supplying separate option rows.
      // Keep the original sequence and highlight region. A comparison mentioning two choices has no single key.
      const proseOnly=!q.optionRationales&&order.every((n,i)=>n===i);
      // The opening states the decision in bold; the reasons that follow it stand in short paragraphs, with their own
      // emphasis (docs/QUESTION_STANDARD.md, Opening and option explanations). A printed review question stays as printed.
      const reasons=!!lead&&!/^pq-/.test(q.id||'')&&lead.matches?.('strong,b')&&concept.textContent.trim().length>[...concept.querySelectorAll('.answer-lead')].map(p=>p.textContent).join('').trim().length;
      concept.classList.toggle('with-reasons',reasons);
      const breaks=[];let start=0;
      for(const [i,{index,segment}] of sentences.entries()){
        const named=proseOnly&&segment.match(/^(?:Option|Choice) ([A-J])\b/u);
        if(!i||(!named&&i-start<(reasons?2:3)))continue;
        start=i;
        const single=named&&!/\b(?:option|choice)s?\s+[A-J]\b/iu.test(segment.slice(named[0].length));
        breaks.push({index,named:single?named:null});
      }
      for(const {index,named} of breaks.reverse()){
        const walker=document.createTreeWalker(concept,NodeFilter.SHOW_TEXT);
        let node,offset=index;
        while((node=walker.nextNode())&&offset>node.length)offset-=node.length;
        if(!node)continue;
        const range=document.createRange();
        range.setStart(node,offset);range.setEnd(concept,concept.childNodes.length);
        const paragraph=concept.cloneNode(false);
        paragraph.append(range.extractContents());concept.after(paragraph);conceptFragments.unshift(paragraph);
        if(named){
          const label=paragraph.firstChild,option=questionScript(q).letters.indexOf(named[1]);
          if(option<0||option>=order.length||!label?.data?.startsWith(named[0]))continue;
          const lead=document.createElement('span');
          lead.className='answer-inline-option '+(accepted.includes(option)?'correct':'wrong');
          label.splitText(named[0].length);label.before(lead);lead.append(label);
        }
      }
    }
    const heading=document.createElement('h2');
    heading.className='mcq-explanation-title';heading.dataset.readerMetadata='answer-heading';
    heading.textContent=he?'\u05d4\u05e1\u05d1\u05e8':'Explanation';
    const header=document.createElement('div');
    header.className='mcq-explanation-head';
    header.dataset.readerMetadata='answer-heading';
    header.append(heading);
    if(actions)header.insertAdjacentHTML('beforeend',actions);
    section.prepend(header);
    if(q.reviewLayout&&concept&&body.querySelector('table,.mcq-image')){
      const point=document.createElement('div'),title=document.createElement('h3');
      point.className='mcq-key-point';title.dataset.readerMetadata='answer-heading';
      title.innerHTML=HazzardIcon('bulb')+(he?'נקודה מרכזית':'Key point');
      const printed=[...body.childNodes];body.prepend(point);point.append(title,...printed);
    }else if(concept?.querySelector('.answer-lead')&&!concept.classList.contains('mcq-answer-declaration')){
      const point=document.createElement('div'),title=document.createElement('h3');
      point.className='mcq-key-point';
      title.dataset.readerMetadata='answer-heading';
      title.innerHTML=HazzardIcon('bulb')+(he?'נקודה מרכזית':'Key point');
      concept.before(point);
      point.append(title,concept,...conceptFragments);
      // Every paragraph of the opening, up to the first choice.
      if(body.querySelector('.mcq-option-explanation'))for(let next;(next=point.nextElementSibling)?.matches(BRIEF+',ul,ol');){
        next.classList.add('answer-brief');next.classList.toggle('with-reasons',concept.classList.contains('with-reasons'));point.append(next);
      }
    }
    // The option he picked, when wrong, is marked in its explanation block as on the option rows above.
    const owner=section.closest('.mcq-question,.mcq-page');
    const pickedRow=owner?.querySelector('.mcq-options .mcq-option.wrong');
    const picked=pickedRow?Number(pickedRow.dataset.option??pickedRow.dataset.choice):null;
    const blocks=[...body.querySelectorAll('.mcq-option-explanation')];
    for(const option of blocks){
      const index=Number(option.dataset.optionIndex),right=accepted.includes(index);
      option.classList.toggle('correct',right);option.classList.toggle('wrong',!right);
      option.classList.toggle('picked',!right&&index===picked);
      const letter=questionScript(q).letters[order.indexOf(index)];
      option.setAttribute('aria-label',he?'תשובה '+letter+(right?' נכונה':' שגויה'):'Option '+letter+(right?', correct':', incorrect'));
      option.dir=lang.dir;
      option.classList.toggle('letter-right',!he&&questionScript(q).dir==='rtl');
      const icon=option.querySelector('.mcq-explanation-icon');
      if(icon){icon.textContent=letter||'';option.prepend(icon);}
      const reason=option.querySelector('.mcq-option-reason');
      if(reason)reason.dir=lang.dir;
      const lead=option.querySelector('.mcq-option-lead');
      if(lead){
        lead.parentElement.dir=lang.dir;
        const name=lead.querySelector('span:not(.mcq-option-letter)');
        if(name)lead.dir=answerDirection(name.textContent);
        if(name&&lead.nextElementSibling?.matches('.mcq-option-rationale')&&!/[.!?׃]$/u.test(name.textContent.trim())){
          const separator=document.createElement('span');
          separator.dataset.readerMetadata='option-punctuation';
          separator.textContent='. ';
          lead.after(separator);
        }
        // A word beside the colour, under the choice so that its letter stays on its first line.
        // A question credited on every choice has none to single out.
        if(accepted.length<blocks.length&&(right||index===picked)){
          const tag=document.createElement('span'),end=lead.nextElementSibling;
          tag.className='mcq-option-tag';tag.dataset.readerMetadata='answer-heading';
          tag.dir=lang.dir;tag.lang=he?'he':'en';
          tag.textContent=right?(he?'התשובה הנכונה':'Right answer'):(he?'הבחירה שלך':'Your choice');
          (end?.matches('[data-reader-metadata="option-punctuation"]')?end:lead).after(tag);
        }
      }
    }
    if(blocks.length){
      const breakdown=document.createElement('h3');
      breakdown.className='mcq-breakdown-title';
      breakdown.dataset.readerMetadata='answer-heading';
      breakdown.textContent=he?'ניתוח התשובות':'Answer breakdown';
      blocks[0].before(breakdown);
    }
    for(const source of owner?.querySelectorAll(':scope > .mcq-citations,:scope > .mcq-source-note,:scope > .mcq-source')||[]){
      source.dataset.readerMetadata='answer-sources';source.hidden=false;section.append(source);
    }
    // The note is outside the printed text and its saved highlight offsets.
    if(q.reviewClarification?.note){
      const note=document.createElement('p');
      note.className='answer-key-note';note.dir='ltr';note.lang='en';
      note.dataset.readerMetadata='answer-heading';
      note.textContent='Key note: '+q.reviewClarification.note;
      header.after(note);
    }
    labelExamTraps(body);
    answerSourceLine(section,body,sources,he,q.t);
  }

  function explanationReviewHTML(q){
    const text=q.explanationIncomplete?'Explanation incomplete in source.':'';
    // The revised format carries its own citation and any clinical qualification.
    if(!text||/^(?:Reference|אסמכתא) · /mu.test(q.explanation||''))return '';
    return '<p class="mcq-source-note" role="note" dir="ltr" lang="en">'+escape(text)+'</p>';
  }
  // The review export writes superscripts with a caret, sometimes followed by an italic footnote.
  // Keep the original marker in the text index so saved quotes still include it.
  function superscripts(box){
    const walk=proseWalker(box),nodes=[];
    while(walk.nextNode())if(walk.currentNode.data.includes('^'))nodes.push(walk.currentNode);
    for(const node of nodes){
      for(const hit of [...node.data.matchAll(/\^(\d+m(?=[A-Z])|\d*[−–+]|\d+(?!\w)|[a-z](?![a-z])|†|$)/gu)].reverse()){
        const italic=!hit[1]&&node.nextSibling;
        if(!hit[1]&&!(italic?.nodeName==='EM'&&/^[a-z]$/u.test(italic.textContent)))continue;
        const marker=document.createElement('span'),sup=document.createElement('sup');
        marker.hidden=true;marker.textContent='^';
        const rest=node.splitText(hit.index+hit[0].length);
        node.deleteData(hit.index,hit[0].length);
        if(italic)sup.append(italic);else sup.textContent=hit[1];
        rest.before(marker,sup);
      }
    }
  }
  function explanationHTML(q,order=optionOrder(q)){
    if(q.he)q=HazzardMCQ.displayQuestion(q);
    if(q.reviewLayout)return reviewHTML(q,q.explanation,q.reviewLayout.explanation,true);
    const box=document.createElement('div');
    const lines=explanationLines(q,order),acceptedOptions=q.accepted||[q.c],script=questionScript(q);
    // Each labelled line (Trap, Current practice) starts its own paragraph so the shared block renderer can set it apart.
    const guidanceBreak=new RegExp('(?<!\\n)\\n(?=[ \\t]*(?:> *)?(?:\\*\\*)?(?:'+HazzardChapterContent.BLOCK_LABEL+')\\s*[:：])','giu');
    // A review export can run a figure or table number into its title and join emphasis markers
    // to the adjacent words. Separate the boundaries before Markdown parses the surrounding prose.
    const prose=text=>rich(text.replace(/^[ \t]*\|\|[ \t]*$/gmu,'')
      .replace(/^(\*\*(?:FIGURE|TABLE) [IVX]+-\d+)\*([A-Z]|\([A-Z]\))\*\*/gmu,'$1** *$2')
      .replace(/^((?:\*\*)?(?:FIGURE|TABLE) [IVX]+-\d+[A-Z]?\.?)(?=[A-Z][a-z]|A[ \t][a-z])/gmu,'$1 ')
      .replace(/\*\*([-–—≤≥<>])\*\*/gu,'$1')
      .replace(/^\|.*\|[ \t]*$/gmu,row=>row
        .replace(/(\w)(?=\*[A-Z][^*|\n]{1,20}\*[a-z])/gu,'$1 ')
        .replace(/(\*[A-Z][^*|\n]{1,20}\*)(?=[a-z])/gu,'$1 '))
      .replace(/(?<!\n)\n(?=["\u201c\u201e\u05f4']|Key note: )/gu,'\n\n').replace(guidanceBreak,'\n\n'),{explanation:true});
    let pending=[];
    const flush=()=>{if(pending.length){box.insertAdjacentHTML('beforeend',prose(pending.join('\n')));pending=[];}};
    for(const {line,label} of lines){
      if(label<0){pending.push(line);continue;}
      flush();
      const block=document.createElement('div'),correct=acceptedOptions.includes(order[label]);
      block.className='mcq-option-explanation '+(correct?'correct':'wrong');
      block.dataset.optionIndex=order[label];block.setAttribute('role','group');
      block.setAttribute('aria-label','Option '+script.letters[label]+', '+(correct?'correct option':'wrong option'));
      block.innerHTML=rich(line.replace(/^([ \t]*(?:- )?(?:\*\*)?)[\u2713\u2714\u2705\u2717\u2718\u274c\u2715\u274e][\ufe0e\ufe0f]?\s*/u,'$1'));
      // Keep the marker and indent on the question's side. Only the choice
      // text and the rationale can have a different reading direction.
      block.dir=script.dir;
      box.append(block);
    }
    flush();
    // The same alphabet that labels the displayed choices also governs each
    // explanation heading, including the sixth and later options.
    const choiceLabels=script.letters.slice(0,order.length);
    const choicePrefix=new RegExp('^['+choiceLabels+'][.)](?=\\s|$)','u');
    const finish=()=>{
      if(q.explanation?.includes('^'))superscripts(box);
      HazzardChapterContent.decorateBlocks(box);
      for(const block of box.querySelectorAll('.mcq-option-explanation')){
        const icon=document.createElement('span');icon.className='mcq-explanation-icon';icon.setAttribute('aria-hidden','true');
        icon.textContent=block.classList.contains('correct')?'\u2713':'\u2717';
        const content=document.createElement('div');content.className='mcq-option-reason';
        content.append(...block.childNodes);
        const lead=content.querySelector('p:first-child > strong:first-child, :scope > strong:first-child');
        const letter=lead?.textContent.trim().match(choicePrefix)?.[0];
        if(letter){
          // An LTR run can contain the bold tail of a Hebrew choice AND the start
          // of the English reason. Move only its leading bold fragments into the
          // heading. Leave the normal text and any later emphasis in the reason.
          for(let part=lead.nextSibling;part;part=lead.nextSibling){
            if(part.nodeName==='STRONG'){
              lead.append(...part.childNodes);part.remove();continue;
            }
            if(part.nodeName!=='BDI'||part.firstChild?.nodeName!=='STRONG')break;
            while(part.firstChild?.nodeName==='STRONG')lead.append(part.firstChild);
            if(part.hasChildNodes())break;
            part.remove();
          }
          const sourceIndex=Number(block.dataset.optionIndex),original=lead.textContent.trim();
          const option=document.createElement('div');option.innerHTML=optionHTML(q,sourceIndex);
          const actual=option.textContent.trim().replace(/\s+/g,' ');
          // The old wording is an anchor for previous highlights only. Display
          // the complete choice from the same source as its answer button.
          if(actual&&original!==letter+' '+actual)lead.dataset.previousOptionLead=original;
          // A plain inline letter sets the heading's own base direction. The choice
          // may wrap beside it, even inside a rationale written in the other language.
          const label=document.createElement('span'),name=document.createElement('span');
          label.className='mcq-option-letter';label.textContent=letter+' ';
          // Match the option row, including mixed choices that start in Latin script.
          const richName=option.firstElementChild;
          name.dir=richName?.dir||answerDirection(actual||original.slice(letter.length));
          if(richName?.matches('p:only-child'))name.append(...richName.childNodes);
          else name.textContent=actual||original.slice(letter.length).trim();
          lead.replaceChildren(label,name);
          lead.className='mcq-option-lead';lead.dir='auto';
          lead.parentElement.dir=script.dir;
          const reasoning=document.createElement('span');reasoning.className='mcq-option-rationale';
          while(lead.nextSibling)reasoning.append(lead.nextSibling);
          if(reasoning.textContent.trim()){
            reasoning.dir=answerDirection(reasoning.textContent);
            lead.after(reasoning);
          }
          lead.prepend(icon);
          block.append(content);
        }else{
          block.append(icon,content);
        }
      }
      window.HazzardChapterContent?.wrapInlineCitations?.(box);
      return box.innerHTML;
    };
    // A generic heading is not an answer, but may precede an explicit key.
    let opening=box.firstElementChild;
    const generic=/^(?:הסבר(?: קליני| מפורט)?|ניתוח (?:השאלה|התשובות)|explanation|clinical explanation|rationale)\s*:?\s*$/iu;
    while(opening&&generic.test(opening.textContent.trim()))opening=opening.nextElementSibling;
    const plain=(opening?.textContent.trim()||'').replace(/^✅\s*/u,'');
    const explicit=/^(?:(?:✅\s*)?(?:(?:מדוע|למה)\s+)?(?:ה?תשוב(?:ה|ות)(?:\s+(?:ה?נכונ(?:ה|ות)|הרשמי(?:ת|ות)))?|(?:the\s+)?(?:(?:correct|official|accepted)\s+)?answers?|official IMA key)\s*(?:[:—–-]|היא|הן|is|are|[א-דA-D]['׳]?\s+(?:נכונ|התקבל))|[א-ד]['׳]?(?:\s*[,ו&-]\s*[א-ד]['׳]?)*\s+התקבלו|all answers accepted|המפתח הרשמי(?: והבנק| לאחר ערעורים)? (?:מסמנ|הוא|מקבל))/iu.test(plain)
      ||/^(?:(?:למה|מדוע)\s+[א-ד]['׳]?\s+נכונ?[ה]?|תשובה\s+[א-ד]['׳]?\s*(?:[—–-]|נכונ)|[א-ד]['׳]?\s+(?:נכון|נכונה|היא התשובה)|ה?תשובה\s+[„“"])/u.test(plain)
      ||/^(?:מדוע|למה).*התשובה הנכונה/u.test(plain)
      ||(/^H[1-6]$/.test(opening?.tagName||'')&&/התשובה הנכונה|correct answer/iu.test(plain));
    // Look only in the opening declaration, not later rationale/distractors.
    const declaration=plain.split(/\n|(?<=[.!?])\s+|\s+(?:מכיוון|משום|שכן)\s+/u)[0];
    const normalize=s=>s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
    const content=normalize(declaration);
    const optionTexts=explicit?q.o.map(option=>{const node=document.createElement('div');node.innerHTML=rich(option);return normalize(node.textContent);}):[];
    // Content-only keys can paraphrase the option. Require an identifying phrase
    // unique to that option, rather than treating an answer-heading prefix as proof.
    const words=declaration.match(/[\p{L}\p{N}]+/gu)||[];
    const phrases=words.flatMap((word,i)=>[word.length>=5||/^[A-Z]{2,}$/.test(word)?normalize(word):'',normalize(words.slice(i,i+2).join(' '))]).filter(s=>s.length>=3);
    const matches=optionTexts.map(option=>phrases.filter(phrase=>option.includes(phrase)));
    const namedContent=i=>matches[i].length>0&&optionTexts.every((_,j)=>j===i||matches[i].some(phrase=>!matches[j].includes(phrase)));
    // Bilingual/abbreviated content-only declarations already present in the bank.
    const aliases=[
      ['נינטדניב','NINTEDANIB'],['וורפרין','WARFARIN'],['לורזפאם','LORAZEPAM'],['ליסינופריל','LISINOPRIL'],
      ['comprehensive geriatric assessment','הערכה גריאטרית מקיפה'],
      ['הפסקת nitrofurantoin ומעקב צופה','הפסק nitrofurantoin וצפה'],
      ['הפסקה מיידית של donepezil','הפסקת donepezil לאלתר'],
      ['healthcare proxy / surrogate decision-maker','מי יקבל החלטות אם היא לא תוכל'],
      ['לחקור את הבנתו של הבן ואת הערכים שלו','בוא נבין מה אתה מבין לגבי הפרוגנוזה של אביך ומה הכי חשוב לו'],
      ['ניקוז Foley לטווח קצר','השאר Foley עם monitoring יומי למשך 48-72 שעות']
    ];
    const aliasContent=i=>aliases.some(([he,en])=>content.includes(normalize(he))&&optionTexts[i].includes(normalize(en)));
    const labels=new Set([...declaration.matchAll(/(?<![\p{L}\p{N}])(?:ו-?)?([א-הA-J])(?=['׳]?(?:[^\p{L}\p{N}]|$))/gu)].map(m=>'אבגדה'.includes(m[1])?'אבגדה'.indexOf(m[1]):'ABCDEFGHIJ'.indexOf(m[1])));
    const accepted=q.accepted||[q.c];
    const allAccepted=/^all answers accepted/iu.test(plain)&&accepted.length===q.o.length;
    const covers=explicit&&accepted.every(i=>{
      if(labels.has(order.indexOf(i)))return true;
      const optionText=optionTexts[i];
      return optionText.length>0&&(content.includes(optionText)||namedContent(i)||aliasContent(i));
    });
    if(explicit&&(allAccepted||covers)){
      // Bold only the declaration, keeping the surrounding rich DOM and prose.
      opening.classList.add('mcq-answer-declaration');
      const walker=document.createTreeWalker(opening,NodeFilter.SHOW_TEXT),range=document.createRange();
      let remaining=opening.textContent.indexOf(declaration)+declaration.length,node;
      range.setStart(opening,0);
      while((node=walker.nextNode())){
        if(remaining<=node.length){range.setEnd(node,remaining);break;}
        remaining-=node.length;
      }
      if(node&&isProseRange(range)){const strong=document.createElement('strong');strong.style.fontWeight='700';strong.append(range.extractContents());range.insertNode(strong);}
      return finish();
    }
    // Complete marked option reasons already identify every accepted answer.
    const markedOptions=new Set(lines.filter(({label})=>label>=0).map(({label})=>order[label]));
    if(order.length&&order.every(i=>markedOptions.has(i)))return finish();
    const english=/^\p{Script=Latin}$/u.test((box.querySelector('p')?.textContent||box.textContent).match(/\p{L}/u)?.[0]||'');
    const answer=document.createElement('div');answer.className='mcq-answer-declaration';answer.style.fontWeight='700';answer.dir=english?'ltr':'rtl';
    const title=document.createElement('span');
    title.textContent=english?(accepted.length>1?'Correct answers: ':'Correct answer: '):(accepted.length>1?'התשובות הנכונות: ':'התשובה הנכונה: ');
    answer.append(title);
    accepted.forEach((i,n)=>{
      if(n)answer.append(document.createTextNode(' · '));
      const label=document.createElement('bdi');label.dir=answer.dir;label.textContent=(script.letters[order.indexOf(i)]||String(order.indexOf(i)+1))+'. ';
      const option=document.createElement('div');option.className='mcq-mixed';option.dir='auto';option.lang=questionScript({q:q.o[i]}).lang;option.style.display='inline-block';option.innerHTML=optionHTML(q,i);
      answer.append(label,option);
    });
    answer.dataset.answerGenerated='';box.prepend(answer);return finish();
  }
  // The one explanation block of every question screen (Today, sets, the bank, a timed test's answers, a past paper's
  // review, a retired or held-out question opened from Notebook) and of every language: the section, then its layout
  // (answerOverview: choice blocks with ticks and crosses, Trap, Key note, Current practice, Sources) and the Chapter
  // summary line, with his answer highlights when asked.
  function explanationSection(q,order=optionOrder(q)){
    return '<section class="mcq-explanation" dir="auto" lang="'+questionScript({q:q.explanation}).lang+'"><div class="mcq-mixed" dir="auto">'+
      explanationHTML(q,order)+'</div>'+questionImagesHTML(q,true)+explanationReviewHTML(q)+
      (q.imageCredit?'<p class="mcq-source-note" data-answer-citation dir="auto">'+escape(q.imageCredit)+'</p>':'')+'</section>';
  }
  // Keep this tool out of the prose and the offsets used for answer marks.
  function mountExplanationFlag(section,q){
    const id=q.id;
    const flags=HazzardStorage.explanationFlags;
    const bar=document.createElement('div');
    bar.className='action-bar explanation-flag';
    bar.dataset.readerMetadata='explanation-flag';
    bar.dir='ltr';bar.lang='en';
    bar.innerHTML='<button type="button" aria-label="Flag a mistake">'+HazzardIcon('flag')+'<span>Flag a mistake</span></button>'+
      '<input type="text" dir="auto" aria-label="What is off?" placeholder="What is off?" hidden>'+
      '<span role="alert" hidden></span>';
    const [button,input,error]=bar.children;
    HazzardControls.field(input);
    input.maxLength=flags.noteLimit;
    function refresh(){
      const entry=flags.get(id),on=!!entry&&!entry.removed;
      button.setAttribute('aria-pressed',String(on));
      button.lastElementChild.textContent=on?'Flagged':'Flag a mistake';
      input.hidden=!on;
      const note=on?entry.note:'';
      if(input.value!==note)input.value=note;
    }
    let pending=0;
    async function save(enabled,note){
      const turn=++pending;
      try{
        const restore=await flags.change(id,enabled,note);
        if(turn!==pending)return;
        error.hidden=true;
        refresh();
        if(restore)HazzardControls.offerUndo(async()=>{
          try{await restore();refreshFlags()}
          catch{error.textContent=HazzardHealth.trouble.flagUndo;error.hidden=false}
        },'Flag removed','flag');
      }catch{
        error.textContent=HazzardHealth.trouble.flagSave;
        error.hidden=false;
      }
    }
    button.onclick=()=>save(input.hidden);
    input.oninput=()=>save(true,input.value);
    bar.addEventListener('refresh-flag',refresh);
    refresh();
    section.append(bar);
  }
  function refreshFlags(){
    for(const bar of document.querySelectorAll('.explanation-flag'))bar.dispatchEvent(new Event('refresh-flag'));
  }
  addEventListener('hazzard-notebook-restored',refreshFlags);
  addEventListener('storage',event=>{
    if(event.key===null||event.key===HazzardStorage.explanationFlags.key)refreshFlags();
  });
  // After an answer the reason usually stands below the edge of the screen. Its deciding words wait on the lower edge,
  // over the page and without moving it, until the reader reaches the Key point itself. A tap goes there.
  function answerStrip(section,q,order,accepted,right,chosen){
    const question=section.closest('.mcq-question'),host=section.closest('#mcqViewport');
    const head=section.querySelector('.mcq-explanation-head');
    // A printed review opens with "The answer is C.", sometimes in a line of its own. The strip has said that already.
    const wordsOf=p=>p.innerText.replace(/\s+/gu,' ').trim().replace(/^The answer is [A-J](?:(?:, | and | or )[A-J])*\.\s*/u,'');
    let point=section.querySelector('.answer-brief');
    while(point&&!(point.matches(BRIEF)&&wordsOf(point)))point=point.nextElementSibling;
    if(!question||!host||!head||!point)return;
    const he=section.lang==='he',{letters}=questionScript(q);
    const strip=document.createElement('div'),button=document.createElement('button');
    const lines=document.createElement('span'),word=document.createElement('b'),text=document.createTextNode('');
    strip.className='answer-strip '+(right?'correct':'wrong');strip.dir=section.dir;strip.lang=section.lang;
    // The verdict and the explanation are already announced and read in their own place.
    strip.setAttribute('aria-hidden','true');button.type='button';button.tabIndex=-1;
    if(right)word.textContent=he?'נכון. ':'Right. ';
    else{
      // The strip can lie over the choice he made, so it names that one too.
      const named=list=>{const letter=document.createElement('bdi');letter.textContent=list.map(i=>letters[order.indexOf(i)]).join(', ');return letter;};
      if(chosen!=null)word.append(he?'בחרת ':'You chose ',named([chosen]),' · ');
      word.append(he?'התשובה ':'Answer ',named(accepted),'. ');
    }
    lines.append(word,text);button.append(lines);strip.append(button);question.append(strip);
    // Whole sentences from the start, as many as four lines hold. A short first sentence that would stand alone
    // often only gives the order ("Choose nintedanib."), so the next one, which holds the reason, comes with it.
    // The style sheet cuts at five lines.
    const sentences=[];
    for(let p=point;p?.matches(BRIEF)&&sentences.length<4;p=p.nextElementSibling)
      sentences.push(...sentencesOf(wordsOf(p),section.lang).map(s=>s.segment.trim()));
    const line=parseFloat(getComputedStyle(lines).lineHeight);
    const fits=n=>{text.data=sentences.slice(0,n).join(' ');return lines.clientHeight<4.5*line;};
    let n=1;
    while(n<sentences.length&&fits(n+1))n++;
    if(n===1&&sentences.length>1&&sentences[0].length<75)n=2;
    fits(n);
    const reached=()=>point.getBoundingClientRect().top<=lines.getBoundingClientRect().top;
    const end=()=>{host.removeEventListener('scroll',check);strip.remove();};
    function check(){
      delete strip.dataset.rest;
      if(!strip.isConnected||reached())end();
    }
    if(reached())return end();
    // The heading says the verdict too: whole above the strip it stands, half behind it it waits for the first scroll.
    if(head.getBoundingClientRect().bottom<=button.getBoundingClientRect().top)word.remove();
    else strip.dataset.rest='';
    window.HazzardDebug?.study?.strip('strip');
    button.onclick=()=>{window.HazzardDebug?.study?.strip('stripTap');section.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});};
    host.addEventListener('scroll',check,{passive:true});
  }
  function finishExplanation(section,q,order,{accepted=q.accepted||[q.c],summary='',highlights=false,actions='',verdict=null}={}){
    if(!section)return;
    const question=section.closest('.mcq-question'),result=question?.querySelector(':scope > .mcq-result');
    for(const line of question?.querySelectorAll(':scope > .mcq-result,:scope > .mcq-official-order')||[]){
      isolateAnswerLabels(line,line.textContent);
    }
    answerOverview(section,q,order,accepted,actions);summaryPassage(section,summary);
    window.HazzardEvidence?.pointCitations(section,q.id);
    if(verdict){
      const title=section.querySelector('.mcq-explanation-title');
      title.textContent=verdict.text;
      isolateAnswerLabels(title,verdict.text);
      title.dir=section.lang==='he'?'rtl':'ltr';title.lang=section.lang;
      title.classList.add(verdict.correct?'correct':'wrong');
      title.insertAdjacentHTML('afterbegin',HazzardIcon(verdict.correct?'check':'close'));
      title.setAttribute('role','status');
      result?.remove();
    }
    if(highlights)window.HazzardAnswerHighlights?.attach(section,q,order);
    HazzardChapterContent.layOutReadableBlocks(section);
    mountExplanationFlag(section,q);
    const remove=question?.querySelector('.mcq-review-remove');
    if(remove)section.querySelector('.explanation-flag')?.append(remove);
    if(verdict||result){
      const right=verdict?verdict.correct:result.classList.contains('correct');
      // A question opened anew gets its footer, on which the strip stands, only after this.
      requestAnimationFrame(()=>{if(section.isConnected)answerStrip(section,q,order,accepted,right,verdict?.chosen);});
    }
  }
  return {rich, reviewHTML, stemHTML, questionImagesHTML, sourceLine, revealAnswerMark, explanationSection, finishExplanation};
};
