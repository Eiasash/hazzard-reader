/* Release notes are read-only; only the viewed release is device-local. */
(() => {
  const KEY = 'hazzard-whats-new-seen-v1';
  const button = document.getElementById('whatsNewButton');
  const label = button.textContent;
  const pane = document.querySelector('[data-pane="whatsNew"]');
  const list = document.getElementById('whatsNewList');
  let releases, loading = false, renderedVersion = '', seen = '';
  try { seen = localStorage.getItem(KEY) || ''; } catch {}
  const version = () => window.HazzardRelease?.version || '';
  function dot() {
    if (version()) button.textContent = label + ' · ' + version();
    try { seen = localStorage.getItem(KEY) || ''; } catch {}
    // A first visit has no earlier release to announce: start from the current one.
    if (!seen && version()) { seen = version(); try { localStorage.setItem(KEY, seen); } catch {} }
    button.classList.toggle('has-new-release',Boolean(seen && version() && seen!==version()));
  }
  window.HazzardWhatsNewRefresh = dot;
  function markVisible() {
    requestAnimationFrame(() => {
      if (!pane.hidden && document.getElementById('panel').open && list.getClientRects().length && renderedVersion === version()) {
        seen = version();
        try { localStorage.setItem(KEY, seen); } catch {}
        dot();
      }
    });
  }
  async function show() {
    if (pane.hidden) return;
    if (releases) { markVisible(); return; }
    if (loading) return;
    loading = true; list.textContent = 'Loading release notes…';
    try {
      const path='data/changelog.json',early=window.HazzardEarlyFetch?.get(path);
      window.HazzardEarlyFetch?.delete(path);
      const response=await (early||fetch(path));
      if (!response.ok) throw Error('Release notes unavailable');
      const data = await response.json();
      if (data.schema !== 1 || !Array.isArray(data.releases) || !data.releases.length || data.releases[0].version !== version()) throw Error('Release notes unavailable');
      const fragment = document.createDocumentFragment();
      const earlier=document.createElement('details'),summary=document.createElement('summary');
      summary.textContent='Earlier releases';earlier.append(summary);
      const lastSeenIndex = data.releases.findIndex(release => release.version === seen);
      const releaseNumber = value => Number(/^v(\d+)(?:-r\d+)?$/.exec(value)?.[1]);
      const lastSeen = releaseNumber(seen);
      for (const [index, release] of data.releases.entries()) {
        if (typeof release.version !== 'string' || typeof release.date !== 'string' || !Array.isArray(release.changes) || !release.changes.every(c => typeof c === 'string')) throw Error('Release notes unavailable');
        const section = document.createElement('section'), heading = document.createElement('h2'), ul = document.createElement('ul');
        section.className = 'release-entry';
        heading.textContent = release.version + (release.date ? ' · ' + release.date.split('-').reverse().join('.') : '');
        section.append(heading, ul);
        for (const change of release.changes) { const li = document.createElement('li'); li.textContent = change.replace(/\b(?:Official sittings|Mock builder|Study today|Start today|Daily review|Question bank|Updated questions|Last-week cram|Statistics|Memory aids|Full chapter|Book text)\b/gi, old => ({
            'official sittings':'Past exams','mock builder':'Create a test','study today':'Today','start today':'Today','daily review':'Today','question bank':'Questions','updated questions':'Changed questions','last-week cram':'Key numbers','statistics':'Progress','memory aids':'Memory hooks','full chapter':'Book','book text':'Book'
          })[old.toLowerCase()]); HazzardChapterLabel.references(li); ul.append(li); }
        const isNew = lastSeenIndex>=0 ? index<lastSeenIndex : releaseNumber(release.version)>lastSeen;
        (index===0||isNew ? fragment : earlier).append(section);
      }
      if(earlier.childElementCount>1)fragment.append(earlier);
      list.replaceChildren(fragment); releases = data.releases; renderedVersion = releases[0].version; markVisible();
    } catch {
      list.textContent = 'Release notes could not be loaded. ';
      const retry = document.createElement('button'); retry.textContent = 'Try again'; retry.onclick = show; list.append(retry);
    } finally { loading = false; }
  }
  new MutationObserver(show).observe(pane, {attributes: true, attributeFilter: ['hidden']});
  addEventListener('pageshow', () => { dot(); show(); });
  addEventListener('hazzard-reader-ready', dot);
  addEventListener('storage', event => { if (event.key === KEY) { seen = event.newValue || ''; dot(); } });
  dot();
})();
