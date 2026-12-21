/* Shared by notebook backup receipts, table identities and compiled text runs. */
window.HazzardTextKey=function textKey(value){
  let hash=2166136261;
  for(let i=0;i<value.length;i++)hash=Math.imul(hash^value.charCodeAt(i),16777619);
  return (hash>>>0).toString(36);
};
