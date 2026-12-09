/* Flashcard records are also validated for backup and snapshot recovery. */
window.HazzardFlashcardStore = (() => {
  const KEY = 'hazzard-flashcards-v1';
  const empty = () => ({version: 1, cards: {}});
  const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  const highlightId = (ch,kind,id) => ['hl',ch,kind,id].join(':');
  const isPersonal = id => /^hl:[\w-]+:(marks|ranges|answer):[\w-]+$/.test(id);
  function validCard(id,item){
    if(!isObject(item)||!Number.isSafeInteger(item.at)||item.at<0)return false;
    if(isPersonal(id)){
      if(item.removed===true)return true;
      const p=item.passage;
      return ['new','again','know'].includes(item.grade)&&isObject(p)&&
        ['front','back','chapter','readChapter','sourceLabel','anchor'].every(k=>typeof p[k]==='string')&&
        (!p.questionId||/^(?:mcq-[a-f0-9]{24}|pq-[a-f0-9]{16})$/.test(p.questionId));
    }
    return /^ch\d+-[a-z0-9-]+$/.test(id)&&['know','again'].includes(item.grade);
  }
  const valid = v => isObject(v) && v.version === 1 && isObject(v.cards) &&
    Object.entries(v.cards).every(([id,item])=>validCard(id,item));

  function merge(local, incoming) {
    const cards = {...local?.cards};
    for (const [id, next] of Object.entries(incoming?.cards || {})) {
      const before = cards[id];
      // At the same instant, both devices keep the card marked for another look.
      if (!before || next.at > before.at || (next.at === before.at && (next.removed || (!before.removed && next.grade === 'again')))) cards[id] = next;
    }
    return {version: 1, cards};
  }

  function progress() {
    return HazzardStorage.readProtected(KEY, empty);
  }

  return {KEY,empty,valid,merge,progress,highlightId,isPersonal};
})();
