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
  if (commonJS) module.exports = parser;
})();
