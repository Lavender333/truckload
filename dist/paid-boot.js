// App scripts must not read device records before account initialization.
(() => {
 let resolve;
 window.TruckloadBootReady=new Promise(r=>{resolve=r;});
 window.finishTruckloadBoot=()=>resolve();
 window.launchTruckloadApp=async()=>{
  await window.TruckloadBootReady;
  if(window.TRUCKLOAD_CLOUD?.billingMode&&window.TruckloadNative?.isIOS&&!window.TruckloadAccess)throw Error('Paid workspace is not initialized');
  window.TruckloadAccess?.markStarted();
  const files=['app.js','navigation.js','motion.js','connections.js','ratecon-core.js','ratecons.js','account-privacy.js','launch-tools.js'];
  for(const name of files)await new Promise((done,fail)=>{
   const script=document.createElement('script');script.src=name+'?v=build5-account-scope';script.onload=done;script.onerror=fail;document.body.appendChild(script);
  });
  window.refreshTruckloadAccess?.();
 };
})();
