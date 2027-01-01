/* Use the same Markdown rules for the reader, its search index and the drug index. */
(() => {
  const commonJS = typeof module === 'object' && module.exports;
  const parser = commonJS ? require('./marked.min.js') : globalThis.marked;
  parser.use({
    tokenizer: {
      del(source) {
        // Marked falls back to its GFM tokenizer on false. A single tilde is an approximation sign.
        if (source.startsWith('~~')) return false;
      }
    }
  });
  // Exact printed spans confirmed by the coordinator where the local note
  // names only a correction and the span needs more precise boundaries.
  const exactWords={
    3:[['a randomized','a randomized trial']],
    10:[['indicate who they','indicate who they think']],
    16:[['one of 10 INTERACT','one of 10 INTERACT care paths']],
    23:[['accidentally taking more','accidentally taking more of']],
    33:[['bringing the device','bringing the object or target']],
    44:[['zalepelon, eszpicolone','zaleplon, eszopiclone']],
    57:[['previously noted, increased','previously noted, decreased']],
    63:[['I-metaiodobenzyl guanindine','I-metaiodobenzylguanidine']],
    70:[['have a least','have at least']],
    72:[['derive enjoyment','derive enjoyment or'],['resistant organisms as well','resistant organisms as well as']],
    83:[['urine protein-creatinine protein','urine protein-creatinine'],['anti-GMB','anti-GBM']],
    86:[['and cross-over syndromes','and cross-over syndromes with']],
    88:[['and congestive heart','and congestive heart failure'],['are more likely to report','are more likely to report poor']],
    89:[['was developed predict','was developed to predict']],
    91:[['European Respiratory Society International (IASLC/ATC/ERSI)','European Respiratory Society (IASLC/ATS/ERS)']],
    95:[['human T lymphoma atrophic virus','human T-lymphotropic virus']],
    100:[['in the absence','in the absence of']],
    101:[['baracitinib','baricitinib']]
  };
  // What a note says, without its brackets.
  parser.noteBody=mark=>(mark.match(/\[sic(?:\s*[-–—:;]\s*((?:[^[\]]|\[[^[\]]*\])*))?\]/iu)?.[1]||'')
    .replace(/\s*\[sic\]/gi,'').replace(/\[sic\s*[-–—:;]\s*([^\]]*)\]/gi,'(read $1)').trim();
  parser.clinicalNote=body=>body.length>20&&/\b(?:dose|dosage|cut[- ]?off|threshold|contraindicat|mg|mL\/min|µg|micrograms)\b/i.test(body);
  // A note on the spelling or the print alone.
  parser.misprintNote=text=>text.split(/\s+/).length<=30&&/spell|\bmisprints?\b|\bis printed here for\b|word omitted|standard (?:abbreviation|symbol)|already listed|ditto|^omit\b|should read|^Printed\b|generic name|^Wording as printed/i.test(text);
  // The printed words that a short note corrects ("creatinine kinase [sic — creatine kinase]"), for the Book page and for
  // the medicine cards. Without a short, explicit correction there is none: the note is a comment.
  parser.printedWord=(text,at,mark,body,chapter,{noteContext=false,clinicalNote=false}={})=>{
    const prior=text.slice(0,at);
    if(noteContext||/^(?:Note\b|Printed wording|Book misprint|Table and text)/i.test(text.trim())||
       /\b(?:prints?|misprints?|printed|wording)\s+[“"']/i.test(prior.slice(-100)))return null;
    const exact=(exactWords[chapter]||[]).map(([printed,shown])=>({start:prior.lastIndexOf(printed),printed,shown}))
      .filter(({start})=>start>=0&&at-start<180).sort((a,b)=>b.start-a.start)[0];
    if(exact)return {...exact,end:exact.start+exact.printed.length};
    if(clinicalNote||!body||body.length>48||!(/^\[sic\s*[-–—;]/i.test(mark)||!body.includes(' '))||!/^[\p{L}\p{N}µμ][\p{L}\p{N}\sµμ/%+.,’'-]*$/u.test(body)||
       /\b(?:see|book|table|figure|printed|text|chapter|says|gives|lists|in the|should|not|standard symbol|word omitted|as in|is|are|p\.)\b/i.test(body))return null;
    const words=body.match(/\S+/g)||[],parens=prior.match(/\([^()]{1,50}\)\s*$/u);
    const before=parens?prior.slice(0,parens.index):prior,tokens=[...before.matchAll(/[\p{L}\p{N}µμ][\p{L}\p{N}µμ/%+.,’'-]*/gu)];
    const last=tokens.at(-1);
    if(!last||!/^[\s"'”’)]*$/u.test(before.slice(last.index+last[0].length))||/[.!?]$/.test(last[0])||words.length>5)return null;
    let count=words.length;
    // An inserted qualifier can retain the existing printed ending.
    const comparable=t=>t.toLowerCase().replace(/[^\p{L}\p{N}%]/gu,'');
    for(let n=1;n<=Math.min(words.length,tokens.length);n++){
      if(comparable(tokens.slice(-n).map(t=>t[0]).join(' '))===comparable(body)){count=n;break;}
    }
    if(count===words.length)for(let n=Math.min(words.length-1,tokens.length);n>0;n--){
      const old=tokens.slice(-n).map(m=>m[0]).join(' ').toLowerCase(),prefix=tokens.slice(-words.length,-n).map(t=>t[0]).join(' ');
      if(words.slice(-n).join(' ').toLowerCase()===old&&/\b(?:a|an|the|of|to|with|for|have|has|in|on|are|be|associated|by|at|and|or)\b/i.test(prefix)){count=n;break;}
    }
    const first=tokens.at(-count);
    if(!first)return null;
    const end=last.index+last[0].length,printed=before.slice(first.index,end);
    return printed.toLowerCase()===body.toLowerCase()?null:{start:first.index,end,printed,shown:body};
  };
  if (commonJS) module.exports = parser;
})();
