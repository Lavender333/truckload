(()=>{
 const parents={settings:'account',business:'dashboard'};
 window.updateNavigation=id=>{
  const destination=parents[id]||id;
  document.querySelectorAll('nav [data-tab]').forEach(button=>{
   const active=button.dataset.tab===destination;
   button.classList.toggle('active',active);
   if(active)button.setAttribute('aria-current',id===destination?'page':'location');
   else button.removeAttribute('aria-current');
  });
 };
 window.updateNavigation(document.querySelector('.page:not([hidden])')?.id||'plan');
})();
