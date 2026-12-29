const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const html=fs.readFileSync('dist/index.html','utf8'),script=fs.readFileSync('dist/ratecons.js','utf8');
const elements=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],{value:'',hidden:true,checked:true}]));
const context={$:id=>{assert.ok(elements[id],`Missing field ${id}`);return elements[id]},fileURL:()=>'',openDocument:()=>{},reviewingRatecon:null,last:{},window:{setActiveRatecon(){}},clearEstimate(){}};vm.createContext(context);vm.runInContext(script.slice(script.indexOf('function showRatecon'),script.indexOf('async function renderRatecons')),context);
const fields={pay:1900,miles:320,origin:'Atlanta, GA',destination:'Orlando, FL',loadNumber:'TEST-9988',pickupAt:'2026-10-13T14:30',deliveryAt:'2026-10-14T08:15',pickupAddress:'100 Example Road',deliveryAddress:'200 Example Road',broker:'Example Dispatch',equipment:'Van',weight:42000,notes:'Check in with dispatch'};
context.showRatecon({fields,type:'application/pdf',note:'Review',text:'Example'});for(const [k,v] of Object.entries(fields))assert.equal(elements[k].value,v);assert.equal(elements.rateconReview.hidden,false);assert.equal(elements.loadDetails.open,false);
context.showRatecon({fields:{pay:500},type:'application/pdf',note:'Partial scan',text:'Example'});assert.equal(elements.pay.value,500);assert.equal(elements.origin.value,'');console.log('PASS: every extracted field maps to an existing review input; panel visible; partial reads clear stale values; single trip form populated without an apply step.');

assert.doesNotMatch(html,/id="rc_|id="rateconForm"|id="example"/);assert.match(script,/showRatecon\(updated\);markFormChanged\(\$\('tripForm'\)\);updateAssumptions\(\);calculate\(\)/);


// Multi-load settlement requires a choice; ordinary single-load scans fill immediately.
const sampleLoads=[
 {loadNumber:'DEMO101',origin:'COLUMBUS, OH',destination:'DETROIT, MI',pay:1000,miles:210,shipDate:'2026-11-05',deliveredDate:'2026-11-06',driverPay:750,driverPercent:75,notes:'Settlement test'},
 {loadNumber:'DEMO102',origin:'CINCINNATI, OH',destination:'NASHVILLE, TN',pay:1200,miles:290.5,shipDate:'2026-11-07',deliveredDate:'2026-11-08',driverPay:900,driverPercent:75,notes:'Other settlement test'}
];
const statement={fields:{documentKind:'settlement',loads:sampleLoads},type:'application/pdf',readStatus:'read',note:'2 loads found',text:'Synthetic statement'};
context.showRatecon(statement);
assert.equal(elements.settlementPicker.hidden,false);
assert.equal(elements.origin.value,'');assert.equal(elements.pay.value,'');
assert.match(elements.settlementLoad.innerHTML,/DEMO101/);assert.match(elements.settlementLoad.innerHTML,/DEMO102/);
elements.tripForm.reset=()=>{};elements.tripForm.scrollIntoView=()=>{};
context.markFormChanged=()=>{};context.updateAssumptions=()=>{};context.calculate=()=>{};context.motionScrollBehavior=()=>'auto';context.canReplaceForm=()=>true;
elements.settlementLoad.value='1';elements.settlementLoad.onchange();
assert.equal(elements.origin.value,'CINCINNATI, OH');assert.equal(elements.pay.value,1200);assert.equal(elements.miles.value,290.5);assert.equal(elements.loadNumber.value,'DEMO102');
assert.equal(elements.pickupAt.value,'');assert.equal(elements.deliveryAt.value,'');
context.showRatecon({...statement,fields:{documentKind:'settlement',loads:[sampleLoads[0]]}});
assert.equal(elements.pay.value,1000);assert.equal(elements.origin.value,'COLUMBUS, OH');
context.showRatecon({fields,type:'application/pdf',readStatus:'read',note:'Review',text:'Example'});
assert.equal(elements.settlementPicker.hidden,true);assert.equal(elements.pay.value,1900);
console.log('PASS: selecting a settlement load fills the existing form without mixing loads.');
