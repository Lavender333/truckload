// Local visual preference only; never sent to account storage or analytics.
(()=>{
 const key='truckload-appearance-v1', choices=['system','light','dark'];
 const system=window.matchMedia?.('(prefers-color-scheme: dark)');
 let choice='system';
 try{const stored=localStorage.getItem(key);if(choices.includes(stored))choice=stored;}catch{}
 function apply(){
  const dark=choice==='dark'||(choice==='system'&&system?.matches);
  document.documentElement.dataset.theme=dark?'dark':'light';
 }
 apply();
 const onSystem=()=>{if(choice==='system')apply();};
 if(system?.addEventListener)system.addEventListener('change',onSystem);
 else system?.addListener?.(onSystem);
 document.addEventListener('DOMContentLoaded',()=>{
  const select=document.getElementById('appearanceChoice');
  if(!select)return;
  select.value=choice;
  select.addEventListener('change',()=>{
   if(!choices.includes(select.value))return;
   choice=select.value;apply();
   try{localStorage.setItem(key,choice);}catch{}
  });
 });
})();
