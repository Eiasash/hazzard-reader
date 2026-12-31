window.HazzardCreateBackup=reader=>{
const {$, PLACE_KEY, BOOKMARK_KEY, READING_KEY, CHAPTER_SORT_KEY, panel, settingsParts, applyDisplay, readDisplay, applyNoteDraft, flushPendingNote, refreshLibraryMarks, refreshResume, LAST_BACKUP_KEY, BACKUP_SENT_KEY, lastBackup, refreshBackupStatus, removals, DRILL_KEY, MISSED_KEY, MOCK_KEY, notebookStatus, settingsPage, sectionTitle, scrollPositions, setHeaderHidden}=reader;
const deviceFileKeys=new Set(['hazzard-cloud-state-v1','hazzard-debug-log-v1','hazzard-whats-new-seen-v1',LAST_BACKUP_KEY,HazzardMCQ.MIGRATION_KEY]);
const isNotebookKey=key=>HazzardStorage.owns(key)&&!deviceFileKeys.has(key);
const isRecord=HazzardMCQ.record;
const validateNotebookValue=HazzardStorage.validate;
function notebookValue(key,raw){
  if(key===CHAPTER_SORT_KEY)return raw;
  const value=JSON.parse(raw);
  return key===PLACE_KEY?HazzardStorage.normalizePlaces(value):value;
}
function mergeProgress(current,incoming){
  return {...incoming,...current,grades:{...incoming.grades,...current.grades},revealed:[...new Set([...(current.revealed||[]),...(incoming.revealed||[])])]};
}
function mergeNotebookValue(key,current,incoming,paper,history){
  if(key===HazzardFlashcardStore.KEY)return HazzardFlashcardStore.merge(current,incoming);
  if(key===HazzardPlan.KEY)return current===null?incoming:HazzardPlan.merge(current,incoming,paper);
  if(key===HazzardAnswerHighlights.KEY)return HazzardAnswerHighlights.merge(current,incoming);
  if(key===removals.key)return removals.merge(current,incoming);
  if(key===HazzardExamAttempts.KEY)return HazzardExamAttempts.merge(current,incoming);
  if(key===HazzardMCQ.SETTINGS_KEY)return HazzardMCQ.mergeSettings(current,incoming);
  if(key===HazzardMCQ.LOG_KEY)return HazzardMCQ.mergeLog(current??HazzardMCQ.emptyLog(),incoming);
  if(key===HazzardReview.KEY)return current===null?HazzardReview.canonical(incoming,history):HazzardReview.merge(current,incoming,history);
  if(current===null)return incoming;
  if(key===HazzardStorage.explanationFlags.key){
    const items={...current.items};
    for(const [id,entry] of Object.entries(incoming.items)){
      const old=items[id];
      if(!old||entry.updatedAt>old.updatedAt||(entry.updatedAt===old.updatedAt&&entry.removed))items[id]=entry;
    }
    return {...current,items};
  }
  if(key===HazzardMCQ.KEY)return HazzardMCQ.mergeStore(current,incoming);
  if(key===HazzardMCQ.PAPER_KEY)return HazzardMCQ.mergePaper(current,incoming);
  if(key===HazzardMCQ.BAD_KEY)return HazzardMCQ.mergeBad(current,incoming);
  if(key===HazzardMCQ.SAVED_KEY)return HazzardMCQ.mergeSaved(current,incoming);
  if(key===HazzardMCQ.FLAGS_KEY)return HazzardMCQ.mergeFlags(current,incoming);
  if(key===HazzardMCQ.GENERATED_FLAGS_KEY){
    const merged=[...current];for(const flag of incoming)if(!merged.some(saved=>saved.id===flag.id&&saved.at===flag.at))merged.push(flag);return merged;
  }
  if(key===HazzardMCQ.SYSTEM_KEY)return HazzardMCQ.mergeSystem(current,incoming);
  if(key===HazzardMCQ.VIEW_KEY)return HazzardMCQ.mergeView(current,incoming);
  if(key.startsWith('stage-a-highlights-v1:'))return HazzardStorage.mergeHighlightStore(current,incoming);
  if(key===PLACE_KEY)return HazzardStorage.mergePlaces(current,incoming);
  if(key===BOOKMARK_KEY){
    const merged=[...current],same=(a,b)=>a.kind==='table'||b.kind==='table'
      ? removals.bookmarkSignature(a)===removals.bookmarkSignature(b)
      : a.chapter===b.chapter&&a.unit===b.unit&&a.snippet===b.snippet&&a.ratio===b.ratio;
    for(const bookmark of incoming){const index=merged.findIndex(b=>same(b,bookmark));if(index<0)merged.push(bookmark);else if(bookmark.at>merged[index].at)merged[index]=bookmark;}
    return merged;
  }
  if(key===DRILL_KEY){
    const chapters={...current.chapters};for(const [id,progress] of Object.entries(incoming.chapters||{}))chapters[id]=Object.hasOwn(chapters,id)?mergeProgress(chapters[id],progress):progress;
    return {...incoming,...current,chapters};
  }
  if(key===READING_KEY){
    const chapters={...current.chapters};
    for(const [id,p] of Object.entries(incoming.chapters)){
      const old=chapters[id];if(!old){chapters[id]=p;continue;}
      const at=Math.max(p.readAt||0,old.readAt||0);
      let read=old.read||p.read;
      if(at)read=p.readAt===old.readAt?old.read&&p.read:(p.readAt||0)>(old.readAt||0)?p.read:old.read;
      chapters[id]={...old,ratio:Math.max(p.ratio,old.ratio),read,...(at?{readAt:at}:{})};
    }
    return {chapters};
  }
  if(key===MISSED_KEY){const questions={...incoming.questions};for(const [id,p] of Object.entries(current.questions))if(!questions[id]||p.at>=questions[id].at)questions[id]=p;return {questions}}
  if(key===MOCK_KEY)return {...mergeProgress(current,incoming),ids:[...new Set([...current.ids,...incoming.ids])]};
  return current; // Preserve a historical backup value when both copies exist.
}
function previousNotebookValue(key){return HazzardStorage.storedValue(key)??HazzardStorage.archivedValues()[key]??null;}
// File backups also preserve unreadable device records verbatim.
function recoveryFileKey(key){
  const match=/^(.+)-unreadable-[0-9-]+$/.exec(key);
  return !!match&&(isNotebookKey(match[1])||deviceFileKeys.has(match[1]));
}
function validDeviceFileValue(key,raw){
  if(typeof raw!=='string')return false;
  // Historical backup files include this opaque device value.
  if(recoveryFileKey(key)||key==='hazzard-cloud-state-v1')return true;
  if(key===LAST_BACKUP_KEY)return /^\d+$/.test(raw);
  if(key===HazzardMCQ.MIGRATION_KEY)return raw==='1';
  if(key==='hazzard-whats-new-seen-v1')return /^v\d+$/.test(raw);
  return false;
}
function downloadableNotebook(){
  const file=captureNotebook(true);
  for(const key of HazzardStorage.storageKeys())if(isNotebookKey(key)||deviceFileKeys.has(key)||recoveryFileKey(key))file.storage[key]=HazzardStorage.storedValue(key);
  // A draft that cannot be applied goes beside storage, unchanged, so the file still downloads.
  // Restore merges these records along with the saved notebook.
  const pendingNotes=[];
  for(const job of reader.noteDrafts.values()){
    try{
      if(HazzardStorage.blockedKeys().includes(job.storageKey))throw Error(HazzardHealth.trouble.recoverHighlight);
      const store=JSON.parse(file.storage[job.storageKey]);
      applyNoteDraft(store,job);file.storage[job.storageKey]=JSON.stringify(store);
    }catch{
      if(job.storageKey===HazzardAnswerHighlights.KEY){
        const rawAns=String(file.storage[job.storageKey]||'');
        let isPack=typeof job.id==='string'&&job.id.startsWith('pq-')||typeof job.prior?.questionId==='string'&&job.prior.questionId.startsWith('pq-');
        if(!isPack){
          try{isPack=String(JSON.parse(rawAns)?.items?.[job.id]?.questionId||'').startsWith('pq-');}
          catch{isPack=true;}
        }
        if(isPack)continue;
      }
      pendingNotes.push({storageKey:job.storageKey,kind:job.kind,id:job.id,note:job.note,at:job.at,prior:job.prior});
    }
  }
  if(pendingNotes.length)file.pendingNotes=pendingNotes;
  const unsaved=reader.mcq?.hasUnsaved?reader.mcq.unsavedData?.():null;
  const errorNotes=HazzardMCQ.failedErrorDrafts;
  if(Object.keys(errorNotes).length)file.unsaved={...unsaved,errorNotes};
  else if(unsaved)file.unsaved=unsaved;
  return file;
}
function captureNotebook(allowUnsaved=false){
  if(reader.mcq?.hasUnsaved&&!allowUnsaved)throw Error(HazzardHealth.trouble.unsaved);
  const storage=HazzardStorage.archivedValues();for(const key of HazzardStorage.storageKeys().filter(isNotebookKey).sort()){const raw=HazzardStorage.storedValue(key);if(key===HazzardMCQ.SETTINGS_KEY){
    const settings=HazzardMCQ.settingsFromRaw(raw);if(!settings)continue;
    if(settings.practiceLanguage){delete settings.practiceLanguage;storage[key]=JSON.stringify(settings);continue;}
  }storage[key]=raw;}
  return {format:'hazzard-notebook-backup',version:1,exportedAt:new Date().toISOString(),storage};
}
const sortedNotebookValue=value=>Array.isArray(value)?value.map(sortedNotebookValue):isRecord(value)?Object.fromEntries(Object.keys(value).sort().map(key=>[key,sortedNotebookValue(value[key])])):value;
// Compare notebook values as JSON; serialization order is not a change.
function equalNotebookStorage(a,b){
  const value=(key,raw)=>{try{return key===CHAPTER_SORT_KEY?raw:JSON.parse(raw)}catch{return raw}};
  const normalized=storage=>Object.fromEntries(Object.keys(storage).sort().map(key=>[key,sortedNotebookValue(value(key,storage[key]))]));
  return JSON.stringify(normalized(a))===JSON.stringify(normalized(b));
}
// Keep raw unreadable preferences in the pre-restore copy, including absent incoming keys.
function restoreNotebookState(){
  const previous=captureNotebook().storage,blocked=new Set(HazzardStorage.blockedKeys()),invalid=[];
  const settingsRaw=localStorage.getItem(HazzardMCQ.SETTINGS_KEY);if(settingsRaw!==null)previous[HazzardMCQ.SETTINGS_KEY]=settingsRaw;
  for(const [key,raw] of Object.entries(previous)){
    if(blocked.has(key))continue;
    try{validateNotebookValue(key,key===CHAPTER_SORT_KEY?raw:JSON.parse(raw));}catch{invalid.push(key);}
  }
  return {previous,invalid};
}
function restoreSummary(invalid,incoming){return invalid.length?' Unreadable saved items (raw text kept in the local snapshot): '+invalid.map(key=>key+(Object.hasOwn(incoming,key)?' (restored)':' (kept; absent from backup)')).join(', ')+'.':'';}
// Keep a bounded receipt: one fingerprint per store or saved chapter section.
function backupGroupFingerprints(storage){
  const groups={};
  const put=(key,value)=>{groups[key]=HazzardTextKey(JSON.stringify(sortedNotebookValue(value)))};
  const position=place=>{
    const {at,sheetAt,sheetTimes,sheetOpen,sheetClosed,...saved}=place;
    return saved;
  };
  for(const [key,raw] of Object.entries(storage)){
    if(!isNotebookKey(key)||[HazzardMCQ.PLACE_KEY,HazzardMCQ.VIEW_KEY,removals.key].includes(key))continue;
    let value;try{value=JSON.parse(raw)}catch{put(key,raw);continue}
    if(key===PLACE_KEY){
      if(isRecord(value?.last))put('last',position(value.last));
      for(const [chapter,place] of Object.entries(value?.chapters||{})){
        if(!isRecord(place))continue;
        put('place:'+chapter,position(place));
        const open=place.sheetOpen||[],closed=place.sheetClosed||[];
        if(open.length||closed.length)put('sections:'+chapter,[[...open].sort(),[...closed].sort()]);
      }
    }else if(key===READING_KEY&&isRecord(value?.chapters)){
      for(const [id,item] of Object.entries(value.chapters))if(item.read||item.readAt)put('read:'+id,[item.read,item.readAt]);
    }else if(key.startsWith('stage-a-highlights-v1:')&&isRecord(value)){
      const marks=value.marks||{},ranges=value.ranges||{},history=value.history||[];
      if(Object.keys(marks).length||Object.keys(ranges).length||history.length)put(key,{marks,ranges,history});
    }else put(key,value);
  }
  return groups;
}
function backupDate(at){
  const parts=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(at);
  const {year,month,day,hour,minute}=Object.fromEntries(parts.map(p=>[p.type,p.value]));
  return {label:day+'.'+month+'.'+year+' '+hour+':'+minute,filename:year+'-'+month+'-'+day+'-'+hour+minute};
}
 // "Saved" is said only for a file that this app handed to the phone, never for the date that a restored file brought along.
 function savedLabel(at){
  const [day,time]=backupDate(at).label.split(' ');
  return 'Saved '+(HazzardReview.date(at)===HazzardReview.date()?'today ':day.slice(0,5)+', ')+time;
 }
 let restoredBackupFile=0,exportedBackupFile=0;
 function refreshSentStatus(){
  const node=$('#backupSentStatus');
  if(document.hidden||!node.getClientRects().length)return;
  let last='';
  try{
    const {at,kind,receipt}=lastBackup();
    // Changes are counted against the sent backup only, so the count shows only when that is the one on the line.
     if(kind!=='sent'){
       const records=[];
       if(restoredBackupFile)records.push('Backup restored from file dated '+backupDate(restoredBackupFile).label);
       if(exportedBackupFile||at&&receipt?.savedAt===at)records.push(savedLabel(exportedBackupFile||at));
       if(!records.length)records.push(kind?'Backup file dated '+backupDate(at).label:'No backup yet');
       node.textContent=records.join(' · ');return;
     }
    last='Sent '+backupDate(at).label;
    if(!isRecord(receipt.groups)){node.textContent=last+' · send again to count changes';return}
    const now=backupGroupFingerprints(downloadableNotebook().storage);
    const keys=new Set([...Object.keys(now),...Object.keys(receipt.groups)]);
    let changes=0;for(const key of keys)if(now[key]!==receipt.groups[key])changes++;
    node.textContent=last+' · '+changes+(changes===1?' change':' changes')+' since';
  }catch{node.textContent=last?last+' · change count unavailable':'Check backup status'}
}
addEventListener('hazzard-storage-status',refreshSentStatus);
addEventListener('storage',refreshSentStatus);
document.addEventListener('reader-route-ready',refreshSentStatus);
document.addEventListener('visibilitychange',refreshSentStatus);
addEventListener('pageshow',refreshSentStatus);
function downloadBackup(file){
  const url=URL.createObjectURL(file),link=document.createElement('a');
  link.href=url;link.download=file.name;panel.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
const confirmSent=$('#confirmBackupSent');
let pendingSend=null,exportBusy=false;
function showPendingSend(){
  confirmSent.hidden=!pendingSend;
  if(pendingSend)confirmSent.textContent='I sent '+pendingSend.name;
}
// The confirmed receipt is device-local. Only this tab owns its unconfirmed handoff.
try{
  const saved=JSON.parse(sessionStorage.getItem(BACKUP_SENT_KEY));
  if(saved&&typeof saved.name==='string'&&Number.isFinite(saved.fileAt)&&(isRecord(saved.groups)||isRecord(saved.records))){
    // Older pending files can still be confirmed without copying the large item-by-item receipt.
    pendingSend={name:saved.name,fileAt:saved.fileAt,groups:saved.groups};
  }
}catch{}
showPendingSend();
function recordSentBackup(receipt,message){
  try{
    localStorage.setItem(BACKUP_SENT_KEY,JSON.stringify({...lastBackup().receipt,at:Date.now(),groups:receipt.groups}));
  }catch(error){notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.sentDate));return false}
  let dateNote='';try{HazzardStorage.setItem(LAST_BACKUP_KEY,String(receipt.fileAt))}catch(error){HazzardHealth.error('last backup save',error);dateNote=' '+HazzardHealth.trouble.backupDate;}
  refreshBackupStatus();refreshSentStatus();notebookStatus(message+dateNote);return true;
}
confirmSent.onclick=()=>{
  if(!pendingSend||exportBusy||!recordSentBackup(pendingSend,'Backup marked as sent.'))return;
  pendingSend=null;try{sessionStorage.removeItem(BACKUP_SENT_KEY)}catch{}showPendingSend();
};
 // The one question Backup asks before it goes on.
 function ask(action,run,...question){
  const dialog=$('#backupNoteWarning'),proceed=$('#backupNoteProceed');
  $('#backupNoteQuestion').replaceChildren(...question);proceed.textContent=action;
  proceed.onclick=()=>{dialog.close();run()};
  dialog.showModal();
 }
 function confirmFailedNotes(send,ids){
  const dialog=$('#backupNoteWarning'),warning=document.createElement('span');
  warning.append(ids.length===1?"A question note didn't save (":"Question notes didn't save (");
  const links=new Map();
  for(const id of ids){
    const link=document.createElement('a');link.href=HazzardEvidence.questionURL(id);link.dir='auto';
    link.textContent='Q…'+id.slice(-8);link.onclick=()=>dialog.close();
    if(links.size)warning.append(', ');warning.append(link);links.set(id,link);
  }
  const action=send?'Send anyway':'Export anyway';
  warning.append('). '+action+'?');
  ask(action,()=>exportBackup(send,true),warning);
  // Links and confirmation work immediately, including when the catalogue is unavailable.
  HazzardQuestionData.catalog().then(rows=>{
    for(const q of rows){
      const link=links.get(q.id);if(!link)continue;
      if(q.examNumber)link.textContent='Q'+q.examNumber+' · '+HazzardEvidence.sittingLabel(q.t);
      else if(q.q){const stem=String(q.q).replace(/\s+/g,' ').trim();link.textContent=stem.length>60?stem.slice(0,60)+'…':stem;}
    }
  }).catch(()=>{});
}
 function canShareNotebook(){
   return !!navigator.share&&!!navigator.canShare?.({files:[new File(['{}'],'notebook.txt',{type:'text/plain'})]});
 }
// Only a requested file carries diagnostics. A slow or failed report must not
// prevent a backup or outlast the tap that opened the native share sheet.
async function notebookFile(notebook){
  // Keep send receipts comparable to the on-device rows, even when the file
  // needs a legacy-readable representation of the attempt times.
  const key=HazzardMCQ.LOG_KEY;
  if(Object.hasOwn(notebook.storage,key)&&HazzardMCQ.portableLog){
    const log=HazzardMCQ.portableLog(notebook.storage[key]);
    if(typeof log==='string')notebook={...notebook,storage:{...notebook.storage,[key]:log}};
  }
  let timer;
  try{
    const report=HazzardLoadScript('js/reader-debug-export.js').then(()=>HazzardDebug.exportReport());
    const diagnostics=await Promise.race([report,new Promise(resolve=>{timer=setTimeout(resolve,3000)})]);
    if(isRecord(diagnostics)&&Number.isInteger(diagnostics.schema)&&diagnostics.capturedAt&&isRecord(diagnostics.usage)){
      return {json:JSON.stringify({...notebook,diagnostics}),notice:''};
    }
  }catch{}finally{clearTimeout(timer)}
  return {json:JSON.stringify(notebook),notice:' Diagnostics were unavailable and left out.'};
}
 const sendNotebook=$('#sendNotebook');
 sendNotebook.hidden=!canShareNotebook();
 async function exportBackup(send,confirmed=false){
  if(exportBusy)return;
  exportBusy=true;
  const buttons=[$('#backupNotebook'),$('#sendNotebook'),confirmSent];
  for(const button of buttons)button.disabled=true;
  try{
    reader.mcq?.flushErrorRule?.();
    const failed=HazzardMCQ.failedErrorNoteIds;
     if(failed.length&&!confirmed){
       await Promise.all(['exam-evidence','question-data'].map(name=>HazzardLoadScript('js/'+name+'.js')));
       confirmFailedNotes(send,failed);return;
     }
    if(reader.mcq?.hasUnsaved)try{reader.mcq.save?.()}catch{}
    flushPendingNote();
    const sync=HazzardStorage.beforeExport();
    if(sync)await sync;
    const notebook=downloadableNotebook(),at=Date.parse(notebook.exportedAt);
    const kept=(notebook.unsaved?' Some recent practice changes are not saved on this phone yet; the file keeps a separate copy of them.':'')+(notebook.pendingNotes?' '+(notebook.pendingNotes.length===1?'An unsaved note is':notebook.pendingNotes.length+' unsaved notes are')+' kept separately in the file.':'');
    notebook.storage[LAST_BACKUP_KEY]=String(at);
    // The phone's file window cuts a name after about 23 letters: the day and the time come first.
    const stem=backupDate(at).filename+'-hazzard-notebook-'+crypto.randomUUID().slice(0,6);
    const {json,notice}=await notebookFile(notebook);
     if(send){
       // Android Chrome accepts plain text attachments; the notebook payload is still JSON.
       const payload={files:[new File([json],stem+'.txt',{type:'text/plain'})]};
       try{
         if(!navigator.canShare?.(payload))throw Error(HazzardHealth.trouble.share);
         await navigator.share(payload);
       }catch(error){notebookStatus(error.name==='AbortError'?'Sharing canceled.':HazzardHealth.trouble.share);return;}
       const operation='Share sheet opened.'+notice;
       try{pendingSend={name:stem+'.txt',fileAt:at,groups:backupGroupFingerprints(notebook.storage)}}
       catch{notebookStatus(operation+' '+HazzardHealth.trouble.backupCount);return}
       showPendingSend();
       try{sessionStorage.setItem(BACKUP_SENT_KEY,JSON.stringify(pendingSend))}
       catch{try{sessionStorage.removeItem(BACKUP_SENT_KEY)}catch{}notebookStatus(operation+' After sending, confirm in this tab before reloading.');return}
       notebookStatus(operation+' After sending the file, confirm below.'+kept);
     }else{
       downloadBackup(new File([json],stem+'.json',{type:'application/json'}));exportedBackupFile=at;
       let dateNote='';try{
         HazzardStorage.setItem(LAST_BACKUP_KEY,String(at));
         localStorage.setItem(BACKUP_SENT_KEY,JSON.stringify({...lastBackup().receipt,savedAt:at}));
       }catch(error){HazzardHealth.error('last backup save',error);dateNote=' '+HazzardHealth.trouble.backupDate;}
       refreshBackupStatus();refreshSentStatus();
       // The line under the buttons says it. From Home, where that line is not on the screen, the notice does.
       const said=$('#backupSentStatus').getClientRects().length>0,more=(notice+kept+dateNote).trim();
       notebookStatus([said?'':savedLabel(at),more].filter(Boolean).join(' '));
     }
  }catch(error){notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.backup))}
  finally{exportBusy=false;for(const button of buttons)button.disabled=false}
}
const saveFile=()=>exportBackup(false);
$('#backupNotebook').onclick=saveFile;

 sendNotebook.onclick=()=>exportBackup(true);
// Validate the separate drafts before combining them with any regular store.
function practiceDrafts(drafts){
  const entries=[];
  if(drafts==null)return entries;
  try{
    if(!isRecord(drafts)||Object.keys(drafts).some(key=>!['answers','paper','errorNotes'].includes(key)))throw Error();
    if(drafts.answers!=null)entries.push([HazzardMCQ.KEY,{version:1,answers:drafts.answers}]);
    if(drafts.paper!=null){
      const {settings,paper}=drafts.paper;
      entries.push([HazzardMCQ.PAPER_KEY,{version:1,settings,paper,at:paper.at}]);
    }
    if(drafts.errorNotes!=null)entries.push([HazzardPlan.KEY,{...HazzardPlan.empty(),errors:drafts.errorNotes}]);
    for(const [key,value] of entries){
      validateNotebookValue(key,value);
      if(key===HazzardMCQ.PAPER_KEY)value.at=Math.max(value.at,...Object.values(value.paper.answers).map(a=>a.at));
    }
    return entries;
  }catch{throw Error(HazzardHealth.trouble.backupDrafts);}
}
const bookNoteKey=key=>typeof key==='string'&&key.startsWith('stage-a-highlights-v1:')&&HazzardStorage.readingChapterId(key.slice('stage-a-highlights-v1:'.length));
function validDraft(draft){
  if(!isRecord(draft)||typeof draft.note!=='string'||typeof draft.id!=='string'||!Number.isFinite(draft.at)||draft.at<0)return false;
  const {storageKey:key,kind,id,prior}=draft;
  if(prior!=null&&(!isRecord(prior)||typeof prior.text!=='string'))return false;
  if(kind==='answer')return key===HazzardAnswerHighlights.KEY&&/^a[\w-]+$/.test(id);
  return bookNoteKey(key)&&(kind==='marks'?/^u\d+$/.test(id):kind==='ranges'&&/^r[\w-]*$/.test(id));
}
// Apply only to a surviving mark. Missing, changed or newer targets stay in the recovery view.
function restorePendingNotes(notes,storage){
  const kept=[];
  for(const draft of notes||[]){
    const {storageKey:key,kind,id,prior}=draft,answer=kind==='answer';
    let applied=false;
    if(Object.hasOwn(storage,key)){
      try{
        const store=JSON.parse(storage[key]);validateNotebookValue(key,store);
        const entries=answer?store.items:store[kind];
        const entry=entries&&Object.hasOwn(entries,id)?entries[id]:null;
        const time=answer?'updatedAt':'at';
        if(entry&&!entry.removed&&(!prior||(entry.text===prior.text&&(kind!=='ranges'||removals.rangeSignature(entry)===removals.rangeSignature(prior))))){
          if((entry.note||'')===draft.note)applied=true;
          else if((entry[time]||0)<draft.at){
            entry.note=draft.note;entry[time]=draft.at;
            validateNotebookValue(key,store);storage[key]=JSON.stringify(store);applied=true;
          }
        }
      }catch{/* Keep the text available when the destination is unreadable. */}
    }
    if(!applied)kept.push(draft);
  }
  return kept;
}
// An open file window, a file on its way out and a running restore keep an update back.
let picking=false;
const picker=$('#notebookBackupFile'),busy=()=>exportBusy||picking;
$('#restoreNotebook').onclick=()=>{picking=true;picker.click();};
picker.addEventListener('cancel',()=>{picking=false;});
// A phone that does not report a closed file window: the next touch shows that he is back.
addEventListener('pointerdown',()=>{if(!$('#restoreNotebook').disabled)picking=false;},true);
function readBackup(text){
  try{return JSON.parse(text)}catch{
    // Diagnostics are written last. If that tail was cut short, accept only
    // a complete, independently parseable notebook, with all usual checks.
    const start=text.search(/,\s*"diagnostics"\s*:/);
    if(start>=0)try{return JSON.parse(text.slice(0,start)+',"diagnostics":null}')}catch{}
    throw Error(HazzardHealth.trouble.wrongFile);
  }
}
async function restoreFile(event){
  const file=event.target.files?.[0];if(!file)return;
  const restoreButton=$('#restoreNotebook');restoreButton.disabled=picking=true;
  notebookStatus('Restoring the selected file…');
  try{
    const backup=readBackup(await file.text());
    if(backup?.format!=='hazzard-notebook-backup'||backup.version!==1||!isRecord(backup.storage))throw new Error(HazzardHealth.trouble.wrongFile);
    const diagnosticsNote=backup.diagnostics?' Study history on this device was kept.':Object.hasOwn(backup,'diagnostics')?' The study report was incomplete.':'';
    if(reader.mcq?.hasUnsaved)throw new Error(HazzardHealth.trouble.pendingGrade);
    await HazzardMCQ.loadAliases();
    HazzardStorage.invalidateStudyValues();
    const unreadableInFile=new Set(),damaged=new Map();
    if(backup.pendingNotes!=null&&(!Array.isArray(backup.pendingNotes)||!backup.pendingNotes.every(validDraft)))throw Error(HazzardHealth.trouble.backupNotes);
    const drafts=practiceDrafts(backup.unsaved);
    // Parse the file once, before either merge plan. Skipped records must also
    // count as absent when applying removals or recovering damaged local data.
    const incomingValues=new Map();
    for(const [key,raw] of Object.entries(backup.storage)){
      // Older notebooks also carried the device's original local error log.
      if(/^hazzard-debug-log-v1(?:-unreadable-[0-9-]+)?$/.test(key)){delete backup.storage[key];continue;}
      if(deviceFileKeys.has(key)||recoveryFileKey(key)){
        if(validDeviceFileValue(key,raw))continue;
      }else{
        if(!isNotebookKey(key))throw Error(HazzardHealth.trouble.wrongFile);
        try{
          if(typeof raw!=='string')throw Error();
          const value=notebookValue(key,raw);validateNotebookValue(key,value);
          if(key.startsWith('stage-a-highlights-v1:')&&!bookNoteKey(key)&&!['home','bank','mock','drugs','cram'].includes(value.chapterId))throw Error();
          incomingValues.set(key,value);continue;
        }catch{
          // Share local recovery's record validation. Never install the
          // unreadable bytes over a good entry already on this phone.
          const fixed=HazzardStorage.salvage(key,raw);
          if(fixed&&(!key.startsWith('stage-a-highlights-v1:')||bookNoteKey(key)||['home','bank','mock','drugs','cram'].includes(fixed.value.chapterId))){
            damaged.set(key,{raw,count:fixed.damaged});
            incomingValues.set(key,fixed.value);backup.storage[key]=JSON.stringify(fixed.value);
            continue;
          }
        }
      }
      unreadableInFile.add(key);delete backup.storage[key];
    }
    for(const [key,draft] of drafts){
      const merged=mergeNotebookValue(key,incomingValues.get(key)??null,draft);
      incomingValues.set(key,merged);backup.storage[key]=JSON.stringify(merged);
    }
    const plan=()=>{
      const {previous:saved,invalid}=restoreNotebookState(),mergedStorage={...saved},changes=[];
      // A complete file can recover appearance after device storage is cleared.
      const hasActiveSaved=Object.entries(saved).some(([k,val])=>{
        if(k===PLACE_KEY)return false;
        if(k===READING_KEY){try{const p=JSON.parse(val);return Object.values(p?.chapters||{}).some(c=>c?.read===true);}catch{return false;}}
        return true;
      });
      const restoreAppearance=Object.hasOwn(backup.storage,LAST_BACKUP_KEY)&&
        !hasActiveSaved&&localStorage.getItem('stage-a-display-v4')===null;
      // Merge a timer against the selected test even if the file lists its
      // study plan first. Never replace a paused clock with another test's.
      let paper;
      // Older schedules depend on the merged attempts, not just the
      // attempts already present on this device. File order is arbitrary.
      const priority=key=>key===HazzardMCQ.PAPER_KEY?-1:key===HazzardReview.KEY?1:0;
      const entries=Object.entries(backup.storage).sort(([a],[b])=>priority(a)-priority(b));
      for(const [key,raw] of entries){
        if(!incomingValues.has(key)){
          const existing=HazzardStorage.storedValue(key);
          // An import can fill a missing device setting, but never replace a newer local value.
          if(existing===null){saved[key]=null;mergedStorage[key]=raw;}
          else if(key===LAST_BACKUP_KEY&&Number(raw)>Number(existing))mergedStorage[key]=raw;
          else if(key==='hazzard-whats-new-seen-v1'&&Number(raw.slice(1))>Number(existing.slice(1)))mergedStorage[key]=raw;
          continue;
        }
        const incoming=incomingValues.get(key);
        // A file restores study data. Keep this device's appearance, including its implicit defaults.
        if(key==='stage-a-display-v4'&&!restoreAppearance&&!invalid.includes(key)&&!HazzardStorage.blockedKeys().includes(key))continue;
        const previous=previousNotebookValue(key);let current=null;
        if(previous!==null){try{current=key===CHAPTER_SORT_KEY?previous:JSON.parse(previous);validateNotebookValue(key,current)}catch{if(invalid.includes(key)||HazzardStorage.blockedKeys().includes(key))current=null;else throw new Error(HazzardHealth.trouble.currentNotebook)}}
        const log=key===HazzardReview.KEY&&mergedStorage[HazzardMCQ.LOG_KEY];
        const merged=mergeNotebookValue(key,current,incoming,paper,log?JSON.parse(log).items:undefined);
        if(key===HazzardMCQ.PAPER_KEY)paper=merged.paper;
        const next=key===CHAPTER_SORT_KEY?merged:JSON.stringify(HazzardMCQ.migrateValue(key,merged));
        // A merge can reorder object properties without changing a single
        // place. Keep the original bytes in that case, including on reimport.
        const prior=current===null?raw:previous;
        mergedStorage[key]=next===prior||equalNotebookStorage({[key]:next},{[key]:prior})?prior:next;
      }
      const unreadable=new Set([...invalid,...HazzardStorage.blockedKeys()]);
      const pendingRemovals=HazzardStorage.blockedKeys().includes(removals.key)?removals.read():null;
      if(pendingRemovals&&!Object.hasOwn(backup.storage,removals.key))mergedStorage[removals.key]=JSON.stringify(pendingRemovals);
      if(mergedStorage[removals.key]!==undefined&&(!unreadable.has(removals.key)||Object.hasOwn(backup.storage,removals.key)||pendingRemovals)){
        const records=removals.merge(JSON.parse(mergedStorage[removals.key]),pendingRemovals);
        for(const [key,raw]of Object.entries(mergedStorage)){
          if(key!==removals.key&&key!==BOOKMARK_KEY&&key!==HazzardMCQ.GENERATED_FLAGS_KEY&&(!key.startsWith('stage-a-highlights-v1:')||recoveryFileKey(key)))continue;
          if(key!==removals.key&&unreadable.has(key)&&!Object.hasOwn(backup.storage,key))continue;
          const value=JSON.parse(raw);validateNotebookValue(key,value);
          const next=JSON.stringify(key===removals.key?records:removals.apply(key,value,records));
          if(!equalNotebookStorage({[key]:raw},{[key]:next}))mergedStorage[key]=next;
        }
      }
      // Allocate the usual side-copy names within the same rollback plan.
      for(const [key,{raw}] of damaged)mergedStorage[HazzardStorage.unreadableKey(key,raw,mergedStorage)]=raw;
      const keptNotes=restorePendingNotes(backup.pendingNotes,mergedStorage);
      for(const [key,next]of Object.entries(mergedStorage)){const previous=previousNotebookValue(key);if(next!==previous)changes.push({key,previous,next});}
      return {changes,invalid,keptNotes};
    };
    const {changes,invalid,keptNotes}=await HazzardStorage.withWriteLock(async()=>{
      let result=plan();
      // A first restore only adds work. Ask once if existing work, including
      // removals or a changed grade, could be replaced by the merge.
      if(result.changes.some(({key,previous,next})=>previous!==null&&isNotebookKey(key)&&
        ![CHAPTER_SORT_KEY,'stage-a-display-v4',HazzardMCQ.PLACE_KEY,HazzardMCQ.VIEW_KEY].includes(key)&&
        !equalNotebookStorage({[key]:previous},{[key]:next}))&&
        !confirm('Merge this file with your notebook? Newer changes in the file, including removals, can replace work on this phone.'))
        throw Error(HazzardHealth.trouble.cancelled);
      if(result.changes.length||result.invalid.length){
        await HazzardStorage.snapshot({preserveInvalid:true});
        if(HazzardStorage.status.snapshotError&&HazzardStorage.snapshotsAvailable!==false)throw new Error(HazzardStorage.status.snapshotError);
        // Answers saved while the snapshot was pending belong in both merge and rollback.
        result=plan();
      }
      const {changes}=result;
      try{await HazzardStorage.replaceStores(changes);}
      catch(error){throw Error(HazzardHealth.plain(error,HazzardHealth.trouble.restoreLimit));}
      HazzardStorage.blockedKeys();await HazzardStorage.snapshot();
      return result;
    });
    restoredBackupFile=Date.parse(backup.exportedAt)||Number(backup.storage[LAST_BACKUP_KEY])||0;
    showRestored(changes.map(change=>change.key));
    const damagedCount=[...damaged.values()].reduce((sum,item)=>sum+item.count,0);
    const skipped=[...new Set([...unreadableInFile].map(key=>{
      if(deviceFileKeys.has(key)||recoveryFileKey(key))return 'Device settings';
      if(key==='stage-a-display-v4')return 'Appearance';
      if(key==='hazzard-chapters-sort-v1')return 'Chapter order';
      if(key===HazzardMCQ.VIEW_KEY)return 'Question view';
      if(/^hazzard-timer-v[12]$/.test(key))return 'Timer';
      return HazzardStorage.storeLabel(key);
    }))];
    const logged=await window.HazzardDebug?.adoptUsage?.(backup.diagnostics?.usage).catch(()=>0);
    notebookStatus((changes.length?'Backup merged.':keptNotes.length||unreadableInFile.size||damagedCount?'Saved items checked.':'Everything in this backup is already saved.')+
      (logged?' The study log in the file was added to the one on this device.':diagnosticsNote)+
      (damagedCount?' Kept '+damagedCount+(damagedCount===1?' damaged entry':' damaged entries')+' aside. Keep the original file.':'')+(keptNotes.length?' Some notes could not be attached. Their text is shown below.':'')+(skipped.length?' Skipped unreadable data from the file: '+skipped.join(', ')+'. Keep the original backup file.':'')+restoreSummary(invalid,backup.storage)+(changes.some(change=>change.key==='stage-a-display-v4')?' Restored appearance: '+reader.size+' text.':''));
    showKeptBackupItems(keptNotes);
  }catch(error){notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.restore))}
  finally{picking=false;setButtonUnavailable(restoreButton);event.target.value=''}
};
// Every open screen reads the notebook again after a restore or a return to an earlier copy.
function showRestored(keys){
  if(keys.includes(HazzardAnswerHighlights.KEY))dispatchEvent(new Event('hazzard-answer-highlights-change'));
  if(keys.includes(HazzardFlashcardStore.KEY))dispatchEvent(new Event('hazzard-flashcards-change'));
  if(keys.includes(HazzardPlan.KEY))dispatchEvent(new Event('hazzard-plan-change'));
  readDisplay();applyDisplay();window.HazzardWhatsNewRefresh?.();
  dispatchEvent(new Event('hazzard-notebook-restored'));
  HazzardMCQ.refreshSettings();reader.mcq?.sync();refreshResume();refreshSentStatus();reader.notebook?.renderNotebook();refreshLibraryMarks();
}
const goBackRow=$('#goBackNotebook');
const copyName=({at,before})=>{
  const day=HazzardReview.date(at),away=HazzardPlan.daysBetween(day,HazzardReview.date()),label=backupDate(at).label;
  const name=away===0?'today':away===1?'yesterday':new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Jerusalem',weekday:'long'}).format(at);
  return name+', '+label+(before?' (before you went back)':'');
};
async function refreshHeldCopies(){
  await HazzardStorage.ready;
  const held=await HazzardStorage.heldCopies().catch(()=>[]);
  goBackRow.hidden=!held.length;
  return held;
}
goBackRow.onclick=async()=>{
  const held=await refreshHeldCopies();if(!held.length)return;
  const sheet=HazzardControls.sheet('Go back to the copy of'),list=document.createElement('div');
  list.className='sheet-list';
  for(const copy of held){
    const row=document.createElement('button');row.type='button';row.className='sheet-row';
    const name=copyName(copy);row.textContent=name[0].toUpperCase()+name.slice(1);
    row.onclick=()=>{
      sheet.close();
      ask('Go back',()=>goBackTo(copy),'Go back to the copy of '+name+'? It replaces your whole notebook: answers, highlights, notes and places. What you have now is kept as a copy, so you can undo this.');
    };
    list.append(row);
  }
  sheet.append(list);document.body.append(sheet);sheet.onclose=()=>sheet.remove();
  HazzardControls.show(sheet);
};
async function goBackTo(copy){
  setButtonUnavailable(goBackRow,'Going back…');notebookStatus('Going back…');
  try{
    flushPendingNote();reader.mcq?.flushErrorRule?.();
    if(reader.mcq?.hasUnsaved||reader.noteDrafts.size)throw Error(HazzardHealth.trouble.unsaved);
    showRestored(await HazzardStorage.goBack(copy));
    notebookStatus('Your notebook is now the copy of '+copyName({at:copy.at})+'. To undo, tap Go back again and choose the first copy.');
  }catch(error){notebookStatus(HazzardHealth.plain(error,HazzardHealth.trouble.goBack))}
  finally{setButtonUnavailable(goBackRow);refreshHeldCopies();}
}
function showKeptBackupItems(notes){
  document.getElementById('backupKeptItems')?.remove();
  if(!notes.length)return;
  const box=document.createElement('details');box.id='backupKeptItems';box.open=true;box.className='backup-kept';
  const sum=document.createElement('summary');sum.textContent=notes.length===1?'1 note could not be attached':notes.length+' notes could not be attached';
  box.append(sum);
  const intro=document.createElement('p');intro.textContent='Copy any note you want to keep. The backup file also keeps the original text.';box.append(intro);
  for(const n of notes){
    const ch=String(n.storageKey||'').replace(/^stage-a-highlights-v1:/,'');
    const p=document.createElement('p');const label=document.createElement('strong');label.textContent=(n.kind==='answer'?'Answer highlight':ch?HazzardChapterLabel(ch.replace(/^laws$|(?<=\d)s$/,m=>m==='laws'?'law':''))+(/^\d+s$/.test(ch)?' · Summary':/^\d+$/.test(ch)?' · Book':''):'Note')+': ';
    const text=document.createElement('bdi');text.textContent=n.note||'(empty note)';
    p.append(label,text);box.append(p);
  }
  const host=document.getElementById('backupOverview');(host?.parentElement||document.body).append(box);
}
  function showSettings(pane,section){
    let paneReady=null;
    const debug=new URL(location.href).searchParams.get('debug')==='1';
    const sectionPage=debug?$('#readerDebug'):section;
    settingsPage.classList.toggle('settings-subpage',!!sectionPage);
    for(const node of settingsPage.querySelectorAll('.settings-active-section,.settings-section-path'))node.classList.remove('settings-active-section','settings-section-path');
    if(sectionPage){
      sectionPage.classList.add('settings-active-section');
      for(let parent=sectionPage.parentElement;parent&&parent!==settingsPage;parent=parent.parentElement){
        parent.classList.add('settings-section-path');
        if(parent.tagName==='DETAILS')parent.open=true;
      }
    }
    refreshHeldCopies();
    HazzardPlan.syncSettings(true);
    const diagnostics=$('#readerDebug');diagnostics.hidden=sectionPage!==diagnostics;
    if(!diagnostics.hidden)paneReady=HazzardLoadScript('js/reader-debug-export.js').then(()=>HazzardDebug.show());
    if(section||debug)sectionTitle.textContent=debug?'Diagnostics':section.id==='readerDebug'?'Diagnostics':section.querySelector(':scope>summary,:scope>label,:scope>h2')?.textContent||'Settings';
    // A settings subpage is the only visible section. Scrolling that section
    // to y=0 would hide its first row under the fixed header.
    if(sectionPage){
      if(sectionPage.tagName==='DETAILS')sectionPage.open=true;
      const child=sectionPage.querySelector('[data-pane]');if(child)child.hidden=false;
      scrollPositions.set(pane,{y:pane.scrollTop,from:pane.scrollTop});setHeaderHidden(false);
    }
    return paneReady;
  }
return {restoreFile,showSettings,saveFile,busy};
};
