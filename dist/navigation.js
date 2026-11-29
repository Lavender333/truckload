(()=>{
 const more=document.getElementById('moreNavigation'),extra=document.getElementById('extraNavigation');
 function close(){extra.classList.remove('is-open');more.setAttribute('aria-expanded','false');}
 more.addEventListener('click',()=>{const open=extra.classList.toggle('is-open');more.setAttribute('aria-expanded',String(open));});
 window.updateNavigation=id=>{
  close();more.classList.toggle('active',!!extra.querySelector('[data-tab="'+id+'"]'));
  document.querySelectorAll('nav [data-tab]').forEach(button=>{if(button.dataset.tab===id)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');});
 };
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&extra.classList.contains('is-open')){close();more.focus();}});
 document.addEventListener('click',event=>{if(!event.target.closest('nav'))close();});
 updateNavigation(document.querySelector('.page:not([hidden])')?.id||'plan');
})();
