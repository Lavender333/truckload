const $=id=>document.getElementById(id), money=n=>new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(n), esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const defaults={mpg:6.5,driver:0,art:0,dispatch:0,factoring:0,target:1,driverMode:'mile'};
function read(k,f){try{return window.TruckloadData?window.TruckloadData.read(k,f):JSON.parse(localStorage.getItem(k))||f}catch{return f}}let profile={...defaults,...read('sagi-profile',{})},saved=read('sagi-trips',[]),last=null;
function persist(k,v){try{if(window.TruckloadData)window.TruckloadData.write(k,v);else localStorage.setItem(k,JSON.stringify(v));return true}catch{toast('Storage unavailable. Export your estimate before leaving.');return false}}
let toastTimer;function toast(s){if(typeof clearTimeout==='function')clearTimeout(toastTimer);$('toast').textContent=s;$('toast').style.display='block';toastTimer=setTimeout(()=>$('toast').style.display='none',3500)}
function motionScrollBehavior(){return window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches?'auto':'smooth'}
function tab(id){if(!canDiscardActualForms())return false;if(document.querySelector('.page:not([hidden])')?.id!==id)window.TruckloadNative?.haptic('selection');document.querySelectorAll('.page').forEach(p=>p.hidden=p.id!==id);document.querySelectorAll('[data-tab]').forEach(b=>b.classList.toggle('active',b.dataset.tab===id));window.updateNavigation?.(id);if(id==='saved')renderSaved();if(id==='dashboard')renderDashboard();if(id==='business')renderBusiness();if(id==='connections'&&window.renderFuel)window.renderFuel();window.scrollTo({top:0,behavior:motionScrollBehavior()});return true}
document.querySelectorAll('[data-tab]').forEach(b=>b.onclick=()=>tab(b.dataset.tab));document.querySelectorAll('[data-go]').forEach(b=>b.onclick=()=>tab(b.dataset.go));
const fields=[['mpg','Fuel economy (miles / US gallon)',0.1],['driver','Driver pay ($/mile)',0],['art','Company %',0],['dispatch','Dispatch (%)',0],['factoring','Factoring (%)',0]];
$('settingFields').innerHTML=fields.map(([id,label,min])=>`<label>${label}<input id="s_${id}" type="number" min="${min}" step="0.01" value="${profile[id]}" required></label>`).join('');
$('settingFields').insertAdjacentHTML('afterbegin','<label>Driver pay method<select id="s_driverMode"><option value="mile">Per mile</option><option value="percent">Percentage of load pay</option></select></label>');
$('s_driverMode').value=profile.driverMode;
function driverLabel(){const input=$('s_driver');input.parentElement.firstChild.textContent=$('s_driverMode').value==='percent'?'Driver pay (%)':'Driver pay ($/mile)';}
$('s_driverMode').onchange=driverLabel;driverLabel();
$('settingsForm').onsubmit=e=>{e.preventDefault();const p={...profile,driverMode:$('s_driverMode').value};fields.forEach(([id])=>p[id]=Number($('s_'+id).value));if(p.art+p.dispatch+p.factoring+(p.driverMode==='percent'?p.driver:0)>=100){toast('Combined deductions must be below 100%.');return}if(persist('sagi-profile',p)){profile=p;markFormSaved($('settingsForm'));$('settingsStatus').textContent='Saved on this device.';updateAssumptions();if(last)calculate();tab('account');toast('Truck settings saved.')}};
const tripNumbers=['pay','miles','deadhead','days','price','tolls','scale','reefer','parking','defGallons','defCost','target'];
const tripText=['origin','destination','loadNumber','pickupAt','deliveryAt','pickupAddress','deliveryAddress','broker','equipment','weight','notes'];
function tripMath(t,p){return TripCore.estimate(t,p)}
function isApprovedLoad(s){return s.approved===true||(s.importedFromScan&&s.approved!==false&&Number.isFinite(s.loadedMiles)&&s.loadedMiles>0);}
function profitState(net){if(!Number.isFinite(net))return {label:'Details needed',className:'neutral'};const cents=Math.round(net*100);return cents>0?{label:'Profit',className:'positive'}:cents<0?{label:'Loss',className:'loss'}:{label:'Break-even',className:'neutral'};}
let lastSavedEstimateKey=null,lastSavedEstimateAt=0;window.activeImportedTripId=null;
function showSavedTripState(key){
 const button=$('saveTrip');button.disabled=true;$('viewSavedEstimate').hidden=false;
 const remaining=2000-(Date.now()-lastSavedEstimateAt);
 button.textContent=remaining>0?'Saved ✓':'Estimate saved';
 if(remaining>0)setTimeout(()=>{if(lastSavedEstimateKey===key&&$('saveTrip')===button)button.textContent='Estimate saved';},remaining);
}
function clearEstimate(){last=null;$('result').hidden=true;$('liveEstimate').hidden=true;$('runningExpenses').textContent='—';$('result').innerHTML='';$('tripColumns').classList?.add('awaiting-estimate');}
function calculate({live=false}={}){if(window.truckloadReading&&live)return;const form=$('tripForm');if(!(form.matches?.(':valid')??form.checkValidity())||!$('origin').value.trim()||!$('destination').value.trim()){clearEstimate();if(live)return;$('result').hidden=false;$('result').innerHTML='<h2>Finish your trip details.</h2><p>Enter valid values to update this estimate.</p>';return}const t={};tripText.forEach(k=>t[k]=$(k).value.trim());tripNumbers.forEach(k=>t[k]=Number($(k).value));t.lumper=$('lumper').value===''?null:Number($('lumper').value);t.lumperPayer=$('lumperPayer').value;t.lumperDeduct=$('lumperDeduct').checked;let r;try{r=tripMath(t,profile)}catch(e){clearEstimate();if(live)return;$('result').hidden=false;$('result').innerHTML='<h2>Check your numbers.</h2><p>'+esc(e.message)+'</p>';return}$('result').hidden=false;$('tripColumns').classList?.remove('awaiting-estimate');$('liveEstimate').hidden=false;$('liveProfit').textContent=money(r.net);$('runningExpenses').textContent=money(r.cost);const estimateKey=JSON.stringify([t,profile,window.activeRateconId||null]);last={...t,...r,loadedMiles:t.miles,profile:{...profile},date:new Date().toISOString(),version:2};const outcome=profitState(r.net);const rows=[['Diesel · '+r.gallons.toFixed(1)+' gal',r.fuel],['Driver pay',r.driver],['Company % + dispatch + factoring',r.deductions],['Tolls',t.tolls],['Weight scale',t.scale],['Reefer fuel',t.reefer],['Parking',t.parking],['DEF',t.defCost],['Lumper deducted',r.lumperCharge]];
$('result').innerHTML=`<div class="result-hero"><p class="result-route">${esc(t.origin)} → ${esc(t.destination)}</p><span class="eyebrow">ESTIMATED PROFIT</span><div class="amount ${outcome.className==='loss'?'loss-amount':outcome.className==='positive'?'positive-amount':''}">${money(r.net)}</div><span class="result-status ${outcome.className}">${outcome.label}</span><div class="target-verdict"><b>${r.netMile>=t.target?'Meets your target':'Below your target'}</b><small>${money(r.netMile)}/mile profit · ${money(t.target)}/mile target</small></div></div><div class="metrics"><div><b>${money(r.netMile)}</b><small>Profit / mile</small></div><div><b>${money(r.net/t.days)}</b><small>Profit / day</small></div><div><b>${money(r.cost)}</b><small>Trip expenses</small></div></div>${r.lumperPending?'<p class="note warning"><b>Lumper cost or payer is pending.</b>Excluded until updated.</p>':`<p class="hint">Lumper: ${esc(t.lumperPayer)} · recorded ${money(t.lumper||0)}${t.lumperDeduct?'':' · not deducted'}</p>`}<div class="goal ${r.netMile>=t.target?'goal-met':r.net<0?'goal-loss':'goal-warning'}">Ask for at least ${money(Math.ceil((r.targetRate-1e-9)*100)/100)} to keep ${money(t.target)}/mile.<br><small>Break-even load pay: ${money(Math.ceil((r.breakEven-1e-9)*100)/100)} · ${r.miles.toLocaleString()} total miles</small></div><p>Business costs appear on the weekly dashboard. Unentered costs and IFTA are excluded.</p><p class="estimate-disclaimer">Estimates only. Verify all information before accepting a load or making business decisions.</p><button id="saveTrip" type="button" class="primary">Save trip</button><button id="editLoad" class="result-secondary" type="button">Edit load</button><button id="viewSavedEstimate" class="result-secondary" hidden>View saved trips</button><details class="result-breakdown"><summary>Trip expense breakdown</summary><div class="breakdown">${rows.map(([label,v])=>`<div class="row"><span>${label}</span><b>${money(v)}</b></div>`).join('')}</div></details>`;let linked=saved.find(s=>s.id===window.activeImportedTripId),editing=linked||null;let savedThisEstimate=lastSavedEstimateKey===estimateKey||(editing&&[...tripText,...tripNumbers,'lumper','lumperPayer','lumperDeduct'].every(k=>String((k==='miles'?editing.loadedMiles:editing[k])??'')===String(t[k]??'')));if(savedThisEstimate){showSavedTripState(estimateKey);}else{$('saveTrip').disabled=false;$('saveTrip').textContent=editing?'Update saved trip':'Save trip';$('viewSavedEstimate').hidden=true;}$('saveTrip').onclick=()=>{if(savedThisEstimate||!last)return;const next=editing?saved.map(s=>s.id===editing.id?{...s,...last,date:s.date,rateconId:window.activeRateconId||null,approved:s.importedFromScan?true:s.approved,scanLoadKey:s.scanLoadKey||(s.importedFromScan&&window.RateconCore?window.RateconCore.sourceLoadKey(s):null)}:s):[{...last,id:crypto.randomUUID(),rateconId:window.activeRateconId||null},...saved];if(persist('sagi-trips',next)){saved=next;savedThisEstimate=true;lastSavedEstimateKey=estimateKey;lastSavedEstimateAt=Date.now();showSavedTripState(estimateKey);markFormSaved($('tripForm'));if(typeof renderDashboard==='function')renderDashboard();toast(editing?'Trip updated. Final expenses unchanged.':'Estimate saved. Add final costs after delivery.')}};$('viewSavedEstimate').onclick=()=>tab('saved');$('editLoad').onclick=()=>{$('tripForm').scrollIntoView({behavior:motionScrollBehavior(),block:'start'});$('origin').focus?.({preventScroll:true})};}
$('tripForm').onsubmit=e=>{e.preventDefault();calculate();$('result').scrollIntoView({behavior:motionScrollBehavior(),block:'start'});$('result').focus?.({preventScroll:true})};$('tripForm').oninput=()=>{updateAssumptions();calculate({live:true})};$('tripForm').addEventListener?.('reset',()=>{lastSavedEstimateKey=null;window.activeImportedTripId=null;clearEstimate()});$('manualEntry').onclick=()=>{$('uploadPanel').open=false;$('origin').focus?.({preventScroll:true});$('tripForm').scrollIntoView({behavior:motionScrollBehavior(),block:'start'})};
$('lumperPayer').onchange=()=>{const payer=$('lumperPayer').value;$('lumperDeduct').checked=payer==='driver';if(payer==='none')$('lumper').value='0';calculate({live:true})};

// Track drafts without changing the original calculation or storage behavior.
const dirtyForms=new Set();
const trackedForms=new Set(['tripForm','settingsForm','manualFuelForm','businessForm','businessExpenseForm']);
function draftForm(form){return !!form&&(trackedForms.has(form.id)||form.hasAttribute?.('data-actual'));}
function draftNotice(form){let message=form.querySelector?.('.draft-notice');if(!message&&typeof document.createElement==='function'){message=document.createElement('p');message.className='draft-notice';message.setAttribute('role','status');form.appendChild(message);}return message;}
function markFormChanged(form){if(!draftForm(form))return;dirtyForms.add(form);const message=draftNotice(form);if(message){message.className='draft-notice warning';message.hidden=false;message.textContent='Unsaved changes — save before closing or replacing these details.';}}
function markFormSaved(form){window.TruckloadNative?.haptic('success');dirtyForms.delete(form);const statusAlreadyShown=['settingsForm','businessForm'].includes(form.id);const message=statusAlreadyShown?form.querySelector?.('.draft-notice'):draftNotice(form);if(message){message.className='draft-notice saved-notice';message.textContent=statusAlreadyShown?'':'Saved on this device.';message.hidden=statusAlreadyShown;}}
function canReplaceForm(form){return !dirtyForms.has(form)||typeof confirm!=='function'||confirm('You have unsaved changes. Replace them?');}
function canDiscardActualForms(except){const actual=[...dirtyForms].filter(form=>form!==except&&form.hasAttribute?.('data-actual'));if(actual.length){if(!confirm('You have unsaved final trip costs. Leave without saving?'))return false;actual.forEach(form=>dirtyForms.delete(form));}return true;}
function revealInvalidField(field){let parent=field?.parentElement;while(parent){if(parent.tagName==='DETAILS')parent.open=true;parent=parent.parentElement;}}
document.addEventListener?.('invalid',e=>revealInvalidField(e.target),true);
document.addEventListener?.('input',e=>markFormChanged(e.target.closest?.('form')));
document.addEventListener?.('change',e=>markFormChanged(e.target.closest?.('form')));
window.addEventListener?.('beforeunload',e=>{if(dirtyForms.size){e.preventDefault();e.returnValue='';}});
function updateAssumptions(){const price=Number($('price').value);$('currentAssumptions').textContent='Current fuel assumptions: '+(price>0?money(price):'not entered')+'/gal diesel · '+profile.mpg+' MPG. Defaults: $3.50/gal and 6.5 MPG.';}
updateAssumptions();


// Action hierarchy: new load starts a fresh draft, never overwrites a saved trip.
$('newLoad').onclick=()=>{
 if(window.truckloadReading||window.truckloadReceiptReading){toast('Wait for the current scan to finish.');return;}
 if(!canReplaceForm($('tripForm'))||!canDiscardActualForms())return;
 if(!tab('plan'))return;
 $('tripForm').reset();window.setActiveRatecon?.(null);window.activeImportedTripId=null;
 $('uploadPanel').open=false;$('rateconReview').hidden=true;$('routeAddresses').open=false;$('rateconStatus').textContent='';if(typeof clearScanRecovery==='function')clearScanRecovery();
 dirtyForms.delete($('tripForm'));const notice=$('tripForm').querySelector?.('.draft-notice');if(notice)notice.hidden=true;clearEstimate();updateAssumptions();
};
// Use the single existing receipt pipeline for both fuel and other expenses.
$('businessScanReceipt').onclick=()=>{
 if(window.truckloadReading||window.truckloadReceiptReading){toast('Wait for the current scan to finish.');return;}
 if(tab('connections')){$('receiptUploadPanel').open=true;$('receiptUploadPanel').querySelector?.('summary')?.focus({preventScroll:true});}
};
// Native disclosures preserve keyboard/touch access. Close utilities after a selection or outside click.
document.addEventListener?.('click',e=>{
 const menu=e.target.closest?.('.action-menu');
 document.querySelectorAll('.action-menu[open]').forEach(d=>{
  if(d!==menu||(menu&&e.target.closest?.('.action-menu-items button')))d.open=false;
 });
});
document.addEventListener?.('keydown',e=>{
 if(e.key==='Escape'){const menu=e.target.closest?.('.action-menu[open]');if(menu){menu.open=false;menu.querySelector('summary')?.focus();}}
});

// Shared camera/photo/PDF picker: each source uses its own native file input;
// both scanners retain their existing processing and storage pipelines.
const scanSources={
 ratecon:[['rateconCameraButton','rateconCamera'],['rateconPhotoButton','rateconPhoto'],['rateconPdfButton','rateconFile']],
 receipt:[['receiptCameraButton','receiptCamera'],['receiptPhotoButton','receiptFile']]
};
function bindScanSources(kind,handler){
 for(const [buttonId,inputId] of scanSources[kind]){
  const input=$(inputId);$(buttonId).onclick=()=>{if(!input.disabled)input.click();};
  input.onchange=()=>handler(input);
 }
}
function setScanSourcesBusy(kind,active){
 for(const [buttonId,inputId] of scanSources[kind]){$(buttonId).disabled=active;$(inputId).disabled=active;}
 const panel=$(kind==='ratecon'?'uploadPanel':'receiptUploadPanel');
 panel.setAttribute('aria-busy',String(active));if(active)panel.open=true;
}
