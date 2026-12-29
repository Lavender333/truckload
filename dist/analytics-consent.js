'use strict';
(function(){
 const key='truckload-analytics-consent-v1';
 const container='GTM-NDGH4QWW';
 const native=location.protocol==='capacitor:'||!!window.Capacitor?.isNativePlatform?.();
 let choice=null,ready=false;
 function read(){try{return localStorage.getItem(key)||choice}catch(_){return choice}}
 function write(value){choice=value;try{localStorage.setItem(key,value)}catch(_){}}
 const $=id=>document.getElementById(id);
 function render(){
  const value=read(),status=$('analyticsStatus');
  if(status)status.textContent=native?'Google analytics is disabled in the iPhone app.':value==='granted'?'Optional website analytics is on.':'Optional website analytics is off.';
  if($('analyticsPrompt'))$('analyticsPrompt').hidden=native||!ready||value==='granted'||value==='denied';
  for(const [id,selected] of [['analyticsAllow',value==='granted'],['analyticsDecline',value!=='granted']]){
   const el=$(id);if(el){el.hidden=native;el.setAttribute('aria-pressed',String(selected));}
  }
 }
 function countVisit(){
  if(native||read()!=='granted'||!window.TRUCKLOAD_CLOUD?.enabled)return;
  try{
   const now=Date.now(),visitorKey='truckload-analytics-visitor',sessionKey='truckload-analytics-session';
   let visitor=JSON.parse(localStorage.getItem(visitorKey)||'null');
   if(!visitor||now-visitor.started>=30*86400000){visitor={id:crypto.randomUUID(),started:now};localStorage.setItem(visitorKey,JSON.stringify(visitor));}
   let session=JSON.parse(sessionStorage.getItem(sessionKey)||'null');
   if(!session||now-session.started>=1800000){session={id:crypto.randomUUID(),started:now};sessionStorage.setItem(sessionKey,JSON.stringify(session));}
   fetch(window.TRUCKLOAD_CLOUD.url+'/functions/v1/app-inbox',{method:'POST',headers:{'Content-Type':'application/json',apikey:window.TRUCKLOAD_CLOUD.publishableKey},body:JSON.stringify({action:'visit',consent:true,session_id:session.id,visitor_id:visitor.id}),keepalive:true}).catch(()=>{});
  }catch{}
 }
 function enable(){
  if(native||!ready||read()!=='granted'||window.__truckloadGtmLoaded)return;
  countVisit();
  window.__truckloadGtmLoaded=true;
  window.dataLayer=window.dataLayer||[];
  window.dataLayer.push({'gtm.start':Date.now(),event:'gtm.js'});
  const script=document.createElement('script');script.async=true;
  script.src='https://www.googletagmanager.com/gtm.js?id='+encodeURIComponent(container);
  document.head.appendChild(script);
 }
 function choose(value){
  if(native)return;
  if(value==='denied'){try{localStorage.removeItem('truckload-analytics-visitor');sessionStorage.removeItem('truckload-analytics-session');}catch{}}
  write(value);render();
  if(value==='granted')enable();
  else if(window.__truckloadGtmLoaded){location.reload();}
 }
 function workspaceReady(){ready=true;render();enable();}
 window.addEventListener('truckload:workspace-ready',workspaceReady);
 document.addEventListener('DOMContentLoaded',()=>{
  for(const id of ['analyticsAllow','analyticsPromptAllow'])$(id)?.addEventListener('click',()=>choose('granted'));
  for(const id of ['analyticsDecline','analyticsPromptDecline'])$(id)?.addEventListener('click',()=>choose('denied'));
  $('analyticsPreferences')?.addEventListener('click',()=>{
   if(typeof window.tab==='function')window.tab('account');
   const privacy=$('accountPrivacy');if(privacy)privacy.open=true;
   $('analyticsConsent')?.scrollIntoView({block:'center'});
  });
  if(window.TruckloadWorkspace?.booted)workspaceReady();else render();
 });
})();
