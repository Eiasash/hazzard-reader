/* Apply the reader's saved appearance on the guide and private packs pages. */
(() => {
  const root = document.documentElement;
  const system = matchMedia('(prefers-color-scheme: dark)');
  function apply() {
    let pref;
    try { pref = JSON.parse(localStorage.getItem('stage-a-display-v4')); } catch {}
    const size = ['small', 'medium', 'large'].includes(pref?.size) ? pref.size : 'small';
    root.dataset.textSize = size;
    root.dataset.font = pref?.font === 'inter' ? 'inter' : 'noto';
    root.dataset.theme = pref?.theme === 'dark' || (pref?.theme !== 'light' && system.matches) ? 'dark' : 'light';
    root.style.setProperty('--fs', String({small: 1, medium: 1.125, large: 1.25}[size]));
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--page').trim();
  }
  apply();
  system.addEventListener('change', apply);
  addEventListener('storage', e => { if (!e.key || e.key === 'stage-a-display-v4') apply(); });
  addEventListener('DOMContentLoaded', () => {
    const sheet=document.getElementById('guideSections');
    const button=document.getElementById('guideSectionsButton');
    if(!sheet||!button)return;
    button.onclick=()=>sheet.showModal();
    sheet.addEventListener('click',event=>{
      const link=event.target.closest('a[href^="#"]');
      if(!link)return;
      sheet.close();
      document.getElementById(link.hash.slice(1))?.focus({preventScroll:true});
    });
    const steps=[...document.querySelectorAll('main > section[id^="step-"]')];
    let frame=0;
    addEventListener('scroll',()=>{
      if(frame)return;
      frame=requestAnimationFrame(()=>{
        frame=0;
        const step=steps.findLast(section=>section.getBoundingClientRect().top<=100);
        if(step&&location.hash!=='#'+step.id)history.replaceState(history.state,'','#'+step.id);
      });
    },{passive:true});
  });
})();
