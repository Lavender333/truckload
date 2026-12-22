// Functional, preference-aware motion. Native details behavior is the fallback.
(()=>{
 const details=document.getElementById('tripExpenses');
 const summary=details?.querySelector('summary');
 const contents=document.getElementById('expenseContents');
 if(!summary||!contents||!contents.animate)return;
 const preference=window.matchMedia('(prefers-reduced-motion: reduce)');
 let running=null,settle=null;
 function finish(){
  if(!running)return;
  const animation=running,callback=settle;
  running=null;settle=null;animation.onfinish=null;animation.cancel();callback();
 }
 summary.addEventListener('click',event=>{
  if(preference.matches)return;
  event.preventDefault();
  if(running)finish();
  const opening=!details.open;
  if(opening)details.open=true;
  const height=contents.getBoundingClientRect().height;
  contents.style.overflow='hidden';
  const pixels=height+'px';
  running=contents.animate({height:opening?['0px',pixels]:[pixels,'0px']},{duration:200,easing:'ease-out',fill:'both'});
  settle=()=>{details.open=opening;contents.style.overflow='';};
  running.onfinish=finish;
 });
 // Validation must always reveal the invalid input even during a closing animation.
 details.addEventListener('invalid',()=>{finish();details.open=true;},true);
 preference.addEventListener?.('change',()=>finish());
})();
