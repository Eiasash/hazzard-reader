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
    const steps=[...document.querySelectorAll('main > section[id^="step-"]')];
    function showPictures(section){
      for(const image of section.querySelectorAll('img[data-src]')){
        image.src=image.dataset.src;
        delete image.dataset.src;
      }
    }
    if('IntersectionObserver'in window){
      const observer=new IntersectionObserver(entries=>{
        for(const entry of entries)if(entry.isIntersecting){
          showPictures(entry.target);
          observer.unobserve(entry.target);
        }
      },{rootMargin:'120px 0px'});
      for(const step of steps)observer.observe(step.querySelector('figure')||step); // a step in words only has no picture
    }else steps.forEach(showPictures);
    const activeStep=()=>scrollY+innerHeight>=document.documentElement.scrollHeight-1?
      steps.at(-1):steps.findLast(section=>section.getBoundingClientRect().top<=100)||steps[0];
    const button=document.getElementById('guideSectionsButton');
    button.onclick=()=>{
      const active=activeStep();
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
      const target=document.getElementById(link.hash.slice(1));
      if(target){showPictures(target);target.focus({preventScroll:true});}
    });
    // Left on its last step it was read to its end: it opens at the top again.
    const end=steps.at(-1).id,saved=HazzardScreenResume.get('guide');
    const target=steps.find(section=>section.id===(location.hash?location.hash.slice(1):saved===end?'':saved));
    showPictures(target||steps[0]);
    const picture=(target||steps[0])?.querySelector('.guide-'+root.dataset.theme);
    if(picture){
      picture.fetchPriority='high';
      picture.loading='eager';
    }
    if(target&&!location.hash)target.scrollIntoView({block:'start',behavior:'instant'});
    let frame=0,last=saved;
    function remember(){
      frame=0;
      const step=activeStep();
      if(!step)return;
      if(step.id!==last){HazzardScreenResume.set('guide',step.id);last=step.id;}
      if(location.hash!=='#'+step.id)HazzardScreenResume.keep({},'#'+step.id);
    }
    addEventListener('scroll',()=>{if(!frame)frame=requestAnimationFrame(remember);},{passive:true});
    addEventListener('pagehide',remember);
  });
})();
