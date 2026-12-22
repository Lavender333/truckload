(()=>{
 const parents={settings:'account',business:'dashboard'};
 const nav=document.querySelector('nav');
 function positionHighlight(){
  const active=nav?.querySelector?.('button.active');
  if(!active||!nav.style||!active.offsetWidth)return;
  nav.setAttribute('data-motion-highlight','');
  nav.style.setProperty('--tab-x',active.offsetLeft+'px');
  nav.style.setProperty('--tab-y',active.offsetTop+'px');
  nav.style.setProperty('--tab-width',active.offsetWidth+'px');
  nav.style.setProperty('--tab-height',active.offsetHeight+'px');
 }
 window.updateNavigation=id=>{
  const destination=parents[id]||id;
  document.querySelectorAll('nav [data-tab]').forEach(button=>{
   const active=button.dataset.tab===destination;
   button.classList.toggle('active',active);
   if(active)button.setAttribute('aria-current',id===destination?'page':'location');
   else button.removeAttribute('aria-current');
  });
  positionHighlight();
 };
 window.updateNavigation(document.querySelector('.page:not([hidden])')?.id||'plan');
 window.addEventListener?.('resize',positionHighlight);
 if(nav?.style&&typeof ResizeObserver==='function')new ResizeObserver(positionHighlight).observe(nav);
})();
