/* Apply the reader's saved appearance in the guide. */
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
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = getComputedStyle(root).getPropertyValue('--page').trim();
  }
  apply();
  system.addEventListener('change', apply);
  addEventListener('storage', e => { if (!e.key || e.key === 'stage-a-display-v4') apply(); });
  addEventListener('DOMContentLoaded', () => {
    const list=document.getElementById('guideSectionsList');
    const sheet=HazzardControls.sheet('Sections');
    sheet.id='guideSections';
    list.replaceWith(sheet);sheet.append(list);list.hidden=false;
    const button=document.getElementById('guideSectionsButton');
    button.onclick=()=>{
      const active=steps.findLast(section=>section.getBoundingClientRect().top<=100)||steps[0];
      for(const link of list.querySelectorAll('a')){
        if(link.hash==='#'+active.id)link.setAttribute('aria-current','location');
        else link.removeAttribute('aria-current');
      }
      HazzardControls.show(sheet);
    };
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
        if(step&&location.hash!=='#'+step.id)HazzardScreenResume.keep({},'#'+step.id);
      });
    },{passive:true});
  });
})();
