// Lightweight DOM harness checks removed-tab references, startup and form/result wiring.
// This is not a browser layout or accessibility test.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const nodes={};function ingest(html){for(const m of html.matchAll(/<(\w+)\b[^>]*\bid="([^"]+)"[^>]*>/g)){if(nodes[m[2]])continue;const tag=m[0];nodes[m[2]]=node(m[2],tag.match(/value="([^"]*)"/)?.[1]||'');nodes[m[2]].hidden=/\shidden(?:\s|>|=)/.test(tag);}}
function node(id,value=''){let markup='';return {parentElement:{firstChild:{textContent:''}},insertAdjacentHTML(_where,v){ingest(v)},id,value,checked:false,hidden:false,style:{},options:id==='provider'?[{value:'EFS/WEX'}]:[],checkValidity:()=>true,querySelectorAll:()=>[],scrollIntoView(){},reset(){},set innerHTML(v){markup=v;ingest(v)},get innerHTML(){return markup}};}
ingest(fs.readFileSync('dist/index.html','utf8'));
const data=new Map(),ctx={document:{getElementById(id){assert.ok(nodes[id],'Missing element: '+id);return nodes[id]},querySelectorAll:()=>[],querySelector:()=>({click(){}})},localStorage:{getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,v)},window:{scrollTo(){}},crypto:require('node:crypto').webcrypto,setTimeout:()=>0,Intl,console,Date,confirm:()=>true};vm.createContext(ctx);
for(const file of ['trip-core.js','fuel-core.js','app.js','connections.js'])vm.runInContext(fs.readFileSync('dist/'+file,'utf8'),ctx,{filename:file});
assert.equal(nodes.result.hidden,true,'No empty estimate card on initial load');
Object.assign(nodes.origin,{value:'Atlanta'});nodes.destination.value='Orlando';nodes.pay.value='2200';nodes.miles.value='700';nodes.deadhead.value='50';nodes.days.value='2';nodes.lumperPayer.value='unknown';
vm.runInContext('calculate()',ctx);assert.equal(nodes.result.hidden,false,'Estimate card appears when calculated');assert.match(nodes.result.innerHTML,/ESTIMATED PROFIT/);assert.match(nodes.result.innerHTML,/<details class="result-breakdown"><summary>Trip expense breakdown/);assert.match(nodes.result.innerHTML,/Lumper cost or payer is pending/);assert.doesNotMatch(nodes.result.innerHTML,/Maintenance reserve|Fixed overhead|BEFORE INCOME TAX/);nodes.saveTrip.onclick();nodes.saveTrip.onclick();assert.equal(JSON.parse(data.get('sagi-trips')).length,1);assert.equal(nodes.saveTrip.disabled,true);assert.equal(nodes.viewSavedEstimate.hidden,false);vm.runInContext("tab('saved');tab('dashboard');tab('business')",ctx);assert.match(nodes.dashboardTotals.innerHTML,/1 saved trips are not finalized/);assert.match(nodes.savedList.innerHTML,/Final lumper cost/);assert.doesNotMatch(nodes.savedList.innerHTML,/Expenses Pending/);assert.match(nodes.savedList.innerHTML,/Complete trip/);assert.match(nodes.savedList.innerHTML,/trip-status estimate/);assert.match(nodes.result.innerHTML,/Profit/);
nodes.purchaseGallons.value='10';nodes.purchaseTotal.value='40';nodes.purchaseProduct.value='DEF';nodes.manualFuelForm.onsubmit({preventDefault(){}});assert.equal(nodes.usePaidPrice.disabled,true);nodes.purchaseGallons.value='100';nodes.purchaseTotal.value='350';nodes.purchaseProduct.value='Diesel';nodes.manualFuelForm.onsubmit({preventDefault(){}});assert.equal(nodes.usePaidPrice.disabled,false);nodes.usePaidPrice.onclick();assert.equal(nodes.price.value,'3.500');assert.match(nodes.fuelTotals.innerHTML,/40.00/);
nodes.businessFrom.value='2026-10-01';nodes.b_insurance.value='310';nodes.businessForm.onsubmit({preventDefault(){}});nodes.weekDate.value='2026-10-12';nodes.endDate.value='2026-10-18';vm.runInContext('renderDashboard()',ctx);assert.match(nodes.dashboardTotals.innerHTML,/70.00/);
const html=fs.readFileSync('dist/index.html','utf8');assert.match(html,/<h1>Check numbers first<\/h1><p class="calculate-intro">Enter your load details to estimate profit\.<\/p>/);assert.equal((html.match(/Enter your load details to estimate profit\./g)||[]).length,1);assert.doesNotMatch(html,/YOUR TRIP AT A GLANCE/);for(const m of html.matchAll(/data-(?:tab|go)="([^"]+)"/g))assert.ok(nodes[m[1]],'Navigation target '+m[1]);assert.doesNotMatch(html,/data-tab="(?:lanes|fuel)"|id="(?:fees|extras)"/);
console.log('PASS: script startup, estimate/save, tabs, pending finalization, separate DEF/diesel price, business budget/dashboard and navigation targets.');

// Preserve familiar labels and test loss/completion states without changing math.
assert.match(html,/Rate \(\$\)/);assert.match(html,/Check numbers first/);assert.match(html,/One account. All your trips./);
vm.runInContext("markFormChanged($('tripForm'))",ctx);assert.equal(vm.runInContext("dirtyForms.has($('tripForm'))",ctx),true);vm.runInContext("markFormSaved($('tripForm'))",ctx);assert.equal(vm.runInContext("dirtyForms.has($('tripForm'))",ctx),false);
vm.runInContext("saved[0].actual={completedAt:'2026-10-18',pay:100,fuel:200,fuelGallons:40,defGallons:0,defCost:0,tolls:0,scale:0,reefer:0,parking:0,other:0,lumperPayer:'none',lumper:0};renderSaved()",ctx);assert.match(nodes.savedList.innerHTML,/trip-status completed/);assert.match(nodes.savedList.innerHTML,/trip-status loss/);assert.doesNotMatch(nodes.savedList.innerHTML,/Expenses Pending/);
nodes.pay.value='100';vm.runInContext('calculate()',ctx);assert.match(nodes.result.innerHTML,/loss-amount/);assert.match(nodes.result.innerHTML,/result-status loss/);assert.match(nodes.currentAssumptions.textContent,/Defaults: \$3.50\/gal and 6.5 MPG/);

assert.equal(vm.runInContext("profitState(100).label",ctx),'Profit');assert.equal(vm.runInContext("profitState(0).label",ctx),'Break-even');assert.equal(vm.runInContext("profitState(-100).label",ctx),'Loss');assert.equal(vm.runInContext("profitState(0.00000001).label",ctx),'Break-even');
vm.runInContext("saved[0].actual.pay=200;renderSaved()",ctx);assert.match(nodes.savedList.innerHTML,/trip-status neutral">Break-even/);vm.runInContext("saved[0].actual.pay=300;renderSaved()",ctx);assert.match(nodes.savedList.innerHTML,/trip-status positive">Profit/);

// Mobile form validation reveals hidden invalid fields before iOS focuses them.
ctx.invalidField={parentElement:{tagName:'DIV',parentElement:{tagName:'DETAILS',open:false,parentElement:null}}};
vm.runInContext('revealInvalidField(invalidField)',ctx);assert.equal(ctx.invalidField.parentElement.parentElement.open,true);
assert.ok(html.indexOf('id="pay"')<html.indexOf('id="target"'));assert.ok(html.indexOf('id="miles"')<html.indexOf('id="loadDetails"'));assert.match(html,/id="pay" type="number" inputmode="decimal"/);

// Live calculations work on first valid input and recover from temporarily invalid input.
nodes.pay.value='2200';nodes.days.value='2';nodes.tripForm.oninput();
assert.equal(nodes.result.hidden,false);
assert.equal(nodes.liveEstimate.hidden,false);
const liveNet=vm.runInContext('last.net',ctx);
assert.equal(nodes.liveProfit.textContent,vm.runInContext('money(last.net)',ctx));
assert.match(nodes.result.innerHTML,/Profit \/ mile/);
assert.match(nodes.result.innerHTML,/Profit \/ day/);
assert.ok(nodes.result.innerHTML.includes(vm.runInContext('money(last.net / last.days)',ctx)));
nodes.pay.value='100';nodes.tripForm.oninput();
assert.ok(vm.runInContext('last.net',ctx)<liveNet);
nodes.tripForm.checkValidity=()=>false;nodes.tripForm.oninput();
assert.equal(nodes.result.hidden,true);
assert.equal(nodes.liveEstimate.hidden,true);
assert.equal(vm.runInContext('last',ctx),null);
nodes.tripForm.checkValidity=()=>true;nodes.pay.value='2200';nodes.tripForm.oninput();
assert.equal(nodes.result.hidden,false);
nodes.saveTrip.onclick();const count=JSON.parse(data.get('sagi-trips')).length;
vm.runInContext('calculate()',ctx);nodes.saveTrip.onclick();
assert.equal(JSON.parse(data.get('sagi-trips')).length,count);
assert.ok(html.indexOf('Scan rate confirmation')<html.indexOf('Or enter manually'));
assert.ok(html.indexOf('Or enter manually')<html.indexOf('id="tripForm"'));
assert.ok(html.indexOf('id="loadDetails"')<html.indexOf('id="target"'));
assert.match(html,/id="cloudDeletion" hidden/);
assert.ok(html.indexOf('id="accountPrivacy"')<html.indexOf('id="cloudDeletion"'));
assert.doesNotMatch(html,/<footer>[^<]*<button/);

assert.doesNotMatch(html,/registeredDriverCount|public-stats\.js/); // Driver counts belong to the admin interface.
assert.ok(html.includes('id="routeTitle">Route'));
assert.ok(html.includes('id="loadTitle">Load'));
assert.equal(nodes.runningExpenses.textContent,vm.runInContext('money(last.cost)',ctx));
assert.match(nodes.result.innerHTML,/Meets your target|Below your target/);


// Visual refresh: live dates, metric math, and search filters use existing saved records.
nodes.weekDate.value='2026-10-12';nodes.endDate.value='2026-10-18';
nodes.previousRange.onclick();assert.equal(nodes.weekDate.value,'2026-10-05');assert.equal(nodes.endDate.value,'2026-10-11');
nodes.nextRange.onclick();assert.equal(nodes.weekDate.value,'2026-10-12');assert.equal(nodes.endDate.value,'2026-10-18');
vm.runInContext('renderDashboard()',ctx);
assert.match(nodes.dashboardTotals.innerHTML,/Profit margin/);
assert.match(nodes.dashboardTotals.innerHTML,/Gross per mile/);
assert.match(nodes.dashboardTotals.innerHTML,/Where the money goes/);
const tripRows=[{dataset:{search:'Atlanta Orlando',tripState:'completed',tripPending:'no',tripOutcome:'positive'}},{dataset:{search:'Cleveland Detroit',tripState:'estimate',tripPending:'yes',tripOutcome:'loss'}}];
nodes.savedList.querySelectorAll=()=>tripRows;
nodes.tripSearch.value='Cleveland';nodes.tripFilter.value='all';nodes.tripSearch.oninput();assert.equal(tripRows[0].hidden,true);assert.equal(tripRows[1].hidden,false);
nodes.tripSearch.value='';nodes.tripFilter.value='completed';nodes.tripFilter.onchange();assert.equal(tripRows[0].hidden,false);assert.equal(tripRows[1].hidden,true);
const fuelRows=[{dataset:{search:'Station one',fuelProduct:'Diesel'}},{dataset:{search:'Station two',fuelProduct:'DEF'}}];
nodes.transactionList.querySelectorAll=()=>fuelRows;
nodes.fuelSearch.value='';nodes.fuelFilter.value='DEF';nodes.fuelFilter.onchange();assert.equal(fuelRows[0].hidden,true);assert.equal(fuelRows[1].hidden,false);
nodes.fuelSearch.value='missing';nodes.fuelSearch.oninput();assert.equal(nodes.fuelNoMatches.hidden,false);
console.log('PASS: reporting range navigation, earnings visualization, trip and fuel filtering.');

// Dashboard is the initial page and the calculator remains directly accessible.
assert.match(html,/<nav[^>]*><button type="button" data-tab="dashboard" class="active"/);
assert.match(html,/<section id="dashboard" class="page" hidden>/);
assert.match(html,/<section id="plan" class="page" hidden>/);
assert.match(nodes.dashboardTotals.innerHTML,/Weekly gross/);
assert.match(nodes.dashboardTotals.innerHTML,/Diesel cost/);
assert.match(nodes.dashboardTotals.innerHTML,/Recent trips/);
assert.match(nodes.dashboardTotals.innerHTML,/Atlanta.*Orlando/);
assert.match(nodes.dashboardTotals.innerHTML,/Completed/);
assert.match(nodes.dashboardTotals.innerHTML,/Final load pay/);
assert.match(nodes.dashboardTotals.innerHTML,/Trips to finalize/);
nodes.savedList.querySelectorAll=()=>[];ctx.document.querySelectorAll=sel=>sel==='.page'?[nodes.plan,nodes.saved,nodes.dashboard]:[];nodes.dashboardViewTrips.onclick();assert.equal(nodes.saved.hidden,false);
console.log('PASS: dashboard home, real recent trips, fuel card and navigation.');

vm.runInContext("saved=[{...saved[0],id:'approved-test',actual:undefined,importedFromScan:true,approved:true,loadedMiles:700}];renderSaved();renderDashboard()",ctx);
assert.match(nodes.savedList.innerHTML,/trip-status approved.*Approved/);
assert.match(nodes.dashboardTotals.innerHTML,/Approved/);
assert.match(nodes.savedList.innerHTML,/Edit trip/);
assert.doesNotMatch(nodes.savedList.innerHTML,/Expenses Pending/);
const before=vm.runInContext("saved.length",ctx);
vm.runInContext("window.activeImportedTripId='approved-test';lastSavedEstimateKey=null;calculate()",ctx);
nodes.pay.value='2900';vm.runInContext('calculate()',ctx);nodes.saveTrip.onclick();
assert.equal(vm.runInContext('saved.length',ctx),before);
assert.equal(vm.runInContext("saved[0].id",ctx),'approved-test');
assert.equal(vm.runInContext("saved[0].pay",ctx),2900);

// Importing historical loads focuses their reporting week and immediately totals their rates/costs.
vm.runInContext("saved=[{id:'history-a',origin:'Cleveland, OH',destination:'Detroit, MI',pay:1000,cost:300,fuel:100,defCost:0,miles:200,deliveredDate:'2026-12-16',approved:true,importedFromScan:true},{id:'history-b',origin:'Akron, OH',destination:'Pittsburgh, PA',pay:1500,cost:500,fuel:200,defCost:0,miles:300,deliveredDate:'2026-12-17',approved:true,importedFromScan:true}];budgets=[];businessExpenses=[];focusLoadRange(saved);renderDashboard()",ctx);
assert.equal(nodes.weekDate.value,'2026-12-14');
assert.equal(nodes.endDate.value,'2026-12-20');
assert.match(nodes.dashboardTotals.innerHTML,/\$2,500\.00/);
assert.match(nodes.dashboardTotals.innerHTML,/Estimated net earnings/);
assert.match(nodes.dashboardTotals.innerHTML,/\$1,700\.00/);
assert.match(nodes.dashboardTrips.innerHTML,/Cleveland/);
vm.runInContext("saved[0].cost=null;renderDashboard()",ctx);
assert.match(nodes.dashboardTotals.innerHTML,/Add missing mileage\/costs to estimate net/);

// Action hierarchy: retain all export handlers, make capture accessible, and keep clear/delete secondary.
for(const id of ['exportFuelExcel','exportFuelPDF','exportFuel','exportTripsExcel','exportTripsPDF','export','exportEarningsExcel','exportEarningsPDF','exportWeek']){
 assert.equal(typeof nodes[id].onclick,'function','Export remains functional: '+id);
}
assert.match(html,/id="receiptFile" accept="image\/\*" hidden/);
assert.match(html,/id="businessScanReceipt"[^>]*>.*?Take or upload a picture/);
assert.ok(html.indexOf('id="exportEarningsExcel"')<html.indexOf('id="dashboardTotals"'));
assert.match(html,/class="action-menu export-menu"/);
assert.match(html,/class="danger-action">Clear purchases/);
assert.match(nodes.savedList.innerHTML,/class="danger-action">Delete trip/);
nodes.businessScanReceipt.onclick();assert.equal(nodes.receiptUploadPanel.open,true);
// Both scanner menus use a shared chooser, with distinct camera, gallery, and PDF sources.
for(const [kind,pairs] of Object.entries({ratecon:[['rateconCameraButton','rateconCamera'],['rateconPhotoButton','rateconPhoto'],['rateconPdfButton','rateconFile']],receipt:[['receiptCameraButton','receiptCamera'],['receiptPhotoButton','receiptFile']]})){
 ctx.scanKind=kind;ctx.scanInputs=[];vm.runInContext('bindScanSources(scanKind,input=>scanInputs.push(input.id))',ctx);
 for(const [button,input] of pairs){let opened=0;nodes[input].click=()=>opened++;nodes[button].onclick();assert.equal(opened,1);nodes[input].onchange();assert.equal(ctx.scanInputs.at(-1),input);nodes[input].disabled=true;nodes[button].onclick();assert.equal(opened,1);nodes[input].disabled=false;}
 const panel=nodes[kind==='ratecon'?'uploadPanel':'receiptUploadPanel'];panel.setAttribute=()=>{};vm.runInContext('setScanSourcesBusy(scanKind,true)',ctx);assert.equal(panel.open,true);for(const [button,input] of pairs){assert.equal(nodes[button].disabled,true);assert.equal(nodes[input].disabled,true);}vm.runInContext('setScanSourcesBusy(scanKind,false)',ctx);
}
assert.match(html,/id="rateconCamera" accept="image\/\*" capture="environment" hidden/);assert.match(html,/id="receiptCamera" accept="image\/\*" capture="environment" hidden/);
assert.match(html,/id="rateconFile" accept="application\/pdf,\.pdf" hidden/);
assert.equal((html.match(/class="card scan-choice shared-scanner"/g)||[]).length,2);
let resetCount=0;nodes.tripForm.reset=()=>resetCount++;
ctx.window.truckloadReading=true;nodes.newLoad.onclick();assert.equal(resetCount,0);
ctx.window.truckloadReading=false;nodes.newLoad.onclick();assert.equal(resetCount,1);
assert.equal(ctx.window.activeImportedTripId,null);assert.equal(nodes.result.hidden,true);

// Saving truck settings returns to Account; invalid or failed saves stay on Truck settings.
ctx.document.querySelectorAll=sel=>sel==='.page'?[nodes.settings,nodes.account,nodes.plan,nodes.saved,nodes.dashboard,nodes.connections,nodes.business]:[];
nodes.s_driverMode.value='mile';nodes.s_mpg.value='7.5';nodes.s_driver.value='0';nodes.s_art.value='100';nodes.s_dispatch.value='0';nodes.s_factoring.value='0';
vm.runInContext("tab('settings')",ctx);nodes.settingsForm.onsubmit({preventDefault(){}});assert.equal(nodes.settings.hidden,false);assert.equal(nodes.account.hidden,true);
nodes.s_art.value='10';const originalSetItem=ctx.localStorage.setItem;ctx.localStorage.setItem=()=>{throw Error('Storage unavailable');};
nodes.settingsForm.onsubmit({preventDefault(){}});assert.equal(nodes.settings.hidden,false);assert.equal(nodes.account.hidden,true);
ctx.localStorage.setItem=originalSetItem;nodes.settingsForm.onsubmit({preventDefault(){}});assert.equal(nodes.settings.hidden,true);assert.equal(nodes.account.hidden,false);assert.equal(JSON.parse(data.get('sagi-profile')).mpg,7.5);assert.match(nodes.toast.textContent,/Truck settings saved/);
