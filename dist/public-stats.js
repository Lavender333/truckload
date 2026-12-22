(() => {
  'use strict';
  const element=document.getElementById('registeredDriverCount'),config=window.TRUCKLOAD_CLOUD;
  let inFlight=false;
  async function refresh(){
    if(!element||!config?.enabled||!config.url||!config.publishableKey||inFlight)return;
    inFlight=true;
    try {
      const response=await fetch(config.url+'/functions/v1/public-stats',{headers:{apikey:config.publishableKey},cache:'no-cache'});
      if(!response.ok)throw Error('Unavailable');
      const {registered}=await response.json();
      if(!Number.isSafeInteger(registered)||registered<0)throw Error('Invalid count');
      element.textContent=registered.toLocaleString()+' '+(registered===1?'registered driver':'registered drivers');
      element.hidden=false;
    } catch {element.hidden=true;}
    finally{inFlight=false;}
  }
  window.refreshTruckloadRegistrationCount=refresh;
  void refresh();
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)void refresh();});
})();
