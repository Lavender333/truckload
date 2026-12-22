// Local visual preference only; never sent to account storage or analytics.
(()=>{
 const key='truckload-appearance-v1',choices=['light','dark'];
 let choice='light';
 try{
  const stored=localStorage.getItem(key);
  if(choices.includes(stored))choice=stored;
  else if(stored==='system'){
   // Preserve the old System user's current appearance as a fixed preference.
   choice=window.matchMedia?.('(prefers-color-scheme: dark)')?.matches?'dark':'light';
   localStorage.setItem(key,choice);
  }
 }catch{}
 function apply(){document.documentElement.dataset.theme=choice;}
 apply();
 document.addEventListener('DOMContentLoaded',()=>{
  const select=document.getElementById('appearanceChoice');
  if(!select)return;
  select.value=choice;
  select.addEventListener('change',()=>{
   if(!choices.includes(select.value)){select.value=choice;return;}
   choice=select.value;apply();
   try{localStorage.setItem(key,choice);}catch{}
  });
 });
})();
