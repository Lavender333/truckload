const assert=require('node:assert/strict'),r=require('../dist/ratecon-core.js');
const f=r.suggest('Load #: AB-123\nPickup: Columbus, OH\nDelivery: Chicago, IL\nTotal carrier pay: $2,350.00\nLoaded miles: 480');assert.equal(f.pay,2350);assert.equal(f.miles,480);assert.equal(f.origin,'Columbus, OH');assert.equal(f.destination,'Chicago, IL');assert.equal(f.loadNumber,'AB-123');assert.equal(r.suggest('Total rate: $1,000\nTotal rate: $2,000').pay,'');assert.equal(r.suggest('Detention: $200\nFuel: $300\nWeight: 48000').pay,'');assert.equal(r.suggest('Pickup: A street\nPickup: B street').origin,'');assert.equal(r.detectType(new TextEncoder().encode('%PDF-1.7')),'application/pdf');assert.equal(r.detectType(new Uint8Array([255,216,255])),'image/jpeg');assert.equal(r.detectType(new TextEncoder().encode('<html>')) ,null);console.log('PASS: labeled field extraction, ambiguous rates, unrelated charges and file signatures.');
const split=r.suggest('Load Number\nAB123\nShipper\nExample Warehouse\n100 Main Street\nColumbus, OH 43215\nConsignee\nOther Warehouse\n200 Lake Drive\nChicago, IL 60601\nTotal Rate\n$2,350.00\nTotal Miles\n480');assert.equal(split.pay,2350);assert.equal(split.miles,480);assert.equal(split.origin,'Columbus, OH 43215');assert.equal(split.destination,'Chicago, IL 60601');assert.equal(split.loadNumber,'AB123');assert.equal(r.suggest('Total Rate: $500 CAD').pay,'');assert.equal(r.suggest('Total Miles: 400\nDistance unit: km').miles,'');assert.equal(r.suggest('Rate per mile: $3.50\nDetention: $100\nLine haul: $1,000').pay,'');console.log('PASS: multiline labels/address blocks, currencies, kilometres and incidental rates.');

const columns=require('../dist/ratecon-core.js').suggest('Order Order: 998877 Commodity: General goods\nMiles: 320.0 Weight: 42000.0\nPU1 Name: Example Date: 10/13/2026\nAddress: 100 Example Road\nATLANTA GA 30301 Contact: Dispatch\nSO2 Name: Example Date: 10/14/2026\nAddress: 200 Example Road\nORLANDO FL 32801 Contact: Dispatch\nTotal Carrier Pay: $1,900.00\nPenalty fee $500.00');
assert.equal(columns.pay,1900);assert.equal(columns.miles,320);assert.equal(columns.loadNumber,'998877');assert.equal(columns.origin,'ATLANTA, GA 30301');assert.equal(columns.destination,'ORLANDO, FL 32801');

const details=require('../dist/ratecon-core.js').suggest('PU1 Name: Warehouse Date: 10/13/2026 1430\nAddress: 100 SAMPLE ROAD     10/13/2026 1430\nATLANTA GA 30301 Contact: Dispatch\nSO2 Name: Store Date: 10/14/2026 0815\nAddress: 200 SAMPLE ROAD\nORLANDO FL 32801 Contact: Dispatch\nWeight: 42000.0\nTrailer: Van');assert.equal(details.pickupAt,'2026-10-13T14:30');assert.equal(details.deliveryAt,'2026-10-14T08:15');assert.equal(details.pickupAddress,'100 SAMPLE ROAD');assert.equal(details.weight,42000);assert.equal(details.equipment,'Van');

const assertStops=(text,expected)=>{
 const actual=r.suggest(text);
 for(const [field,value] of Object.entries(expected))assert.equal(actual[field],value,field);
 return actual;
};
assertStops('Pickup Address: 100 Main Street, Columbus, OH 43215\nDelivery Address: 200 Lake Drive, Chicago, IL 60601',{
 origin:'Columbus, OH 43215',destination:'Chicago, IL 60601',pickupAddress:'100 Main Street',deliveryAddress:'200 Lake Drive'});
assertStops('Shipper\nExample Warehouse\n100 Main Street\nSuite 4\nColumbus, OH 43215\nConsignee\nOther Warehouse\n200 Lake Drive\nChicago, IL 60601',{
 pickupAddress:'100 Main Street, Suite 4',deliveryAddress:'200 Lake Drive'});
assertStops('Ship From: 25 Oak Road\nToronto ON M5V 2T6\nShip To: 44 River Avenue\nWindsor ON N9A 1A1',{
 origin:'Toronto, ON M5V 2T6',destination:'Windsor, ON N9A 1A1',pickupAddress:'25 Oak Road',deliveryAddress:'44 River Avenue'});
assertStops('PU1 Name: Warehouse Date: 10/13/2026\nAddress: 100 SAMPLE ROAD     10/13/2026 1430\nATLANTA GA 30301 Contact: Dispatch\nSO2 Name: Store Date: 10/14/2026\nAddress: 200 SAMPLE ROAD\nORLANDO FL 32801 Contact: Dispatch',{
 pickupAddress:'100 SAMPLE ROAD',deliveryAddress:'200 SAMPLE ROAD',origin:'ATLANTA, GA 30301',destination:'ORLANDO, FL 32801'});
const ambiguous=assertStops('Pickup 1: 100 Main St, Columbus, OH 43215\nPickup 2: 200 Main St, Columbus, OH 43215\nDelivery: 50 Oak Rd, Chicago, IL 60601',{
 origin:'',pickupAddress:'',deliveryAddress:'50 Oak Rd'});
assert.ok(ambiguous.warnings.some(v=>/multiple|incomplete/i.test(v)));
assertStops('Pickup: Columbus, OH\nBroker\nAddress: 200 Lake Drive\nChicago, IL 60601\nDelivery: Detroit, MI',{
 origin:'Columbus, OH',destination:'Detroit, MI',pickupAddress:undefined,deliveryAddress:undefined});
assertStops('Pickup: 100 Main St\nDelivery: 200 Lake Rd',{pickupAddress:'100 Main St',deliveryAddress:'200 Lake Rd',origin:'',destination:''});
assertStops('Pickup: Columbus, OH\nDelivery: Chicago, IL\nTotal rate: $2500\nLoaded miles: 400',{
 origin:'Columbus, OH',destination:'Chicago, IL',pay:2500,miles:400,pickupAddress:undefined});
const incomplete=assertStops('Pickup 1: 100 Main Street, Columbus, OH 43215\nPickup 2: Columbus, OH 43215\nDelivery: 200 Lake Road, Chicago, IL 60601',{origin:'',pickupAddress:''});
assert.ok(incomplete.warnings.length);
console.log('PASS: full street/unit, inline address, Canadian postal codes, numbered stops, broker isolation, missing cities and ambiguous multi-stop route.');


// Synthetic settlement fixture: statement summaries are not individual load rates.
const settlementExample = [
 'Owner Operator Settlement Summary',
 'Origin Destination Loaded Miles Tractor Ship DT Delivery DT Gross Pay Rate Net Pay',
 'SETTLEMENT DEMO101',
 'COLUMBUS OH DETROIT MI Loaded 210.0 T12 11/5/26 11/6/26 $1,000.00 75.00% $750.00',
 'ORDER TOTAL $750.00',
 'SETTLEMENT DEMO102',
 'CINCINNATI OH NASHVILLE TN Loaded 290.5 T12 11/7/2026 11/8/2026 $1,200.00 75.00% $900.00',
 'ORDER TOTAL $900.00',
 'TOTAL GROSS EARNINGS: $1,650.00',
 'NET PAY: $1,341.00',
 'TOTAL MILES: 500.5'
].join('\n');
const settlement=r.suggest(settlementExample);
assert.equal(settlement.documentKind,'settlement');
assert.equal(settlement.loads.length,2);
assert.equal(settlement.pay,'','A statement total must not fill one trip.');
assert.deepEqual(settlement.loads.map(l=>[l.loadNumber,l.origin,l.destination,l.pay,l.miles,l.driverPay,l.shipDate,l.deliveredDate]),[
 ['DEMO101','COLUMBUS, OH','DETROIT, MI',1000,210,750,'2026-11-05','2026-11-06'],
 ['DEMO102','CINCINNATI, OH','NASHVILLE, TN',1200,290.5,900,'2026-11-07','2026-11-08']
]);
assert.equal(settlement.loads[0].pickupAt,undefined,'No appointment time is fabricated.');
assert.equal(r.suggest(settlementExample+'\n'+settlementExample).loads.length,2,'Repeated pages deduplicate.');
const conflict=r.suggest(settlementExample+'\nSETTLEMENT DEMO101\nCOLUMBUS OH DETROIT MI Loaded 210.0 T12 11/5/26 11/6/26 $2,000.00 75.00% $1,500.00');
assert.equal(conflict.loads.length,1);assert.ok(conflict.warnings.length);
const unsupported=r.suggest('Owner Operator Settlement Summary\nTotal rate: $10000\nTotal Miles: 700');
assert.equal(unsupported.loads.length,0);assert.equal(unsupported.pay,'');assert.equal(unsupported.miles,'');assert.ok(unsupported.warnings.length);
const mismatched=r.suggest(settlementExample.replace('$750.00',' $760.00'));
assert.equal(mismatched.loads.length,1);assert.ok(mismatched.warnings.length);
console.log('PASS: multi-load statements, gross vs driver pay, no summary substitution, invalid rows and duplicate/conflicting IDs.');

{
 const R=require('../dist/ratecon-core.js'),T=require('../dist/trip-core.js'),a={days:1,deadhead:0,price:3.5,target:1,tolls:0,scale:0,reefer:0,parking:0,defGallons:0,defCost:0,lumper:null,lumperPayer:'unknown',lumperDeduct:false},p={mpg:6.5,driver:0,art:0,dispatch:0,factoring:0,driverMode:'mile'};
 const first={origin:'Columbus, OH',destination:'Detroit, MI',pay:1000,miles:210,loadNumber:'EXAMPLE1',pickupAddress:'10 Example Road',deliveryAddress:'20 Example Road',deliveredDate:'2026-12-15'},second={origin:'Cleveland, OH',destination:'Pittsburgh, PA',pay:800,miles:100,loadNumber:'EXAMPLE2'};
 const doc={id:'doc1',fingerprint:'sample',createdAt:'2026-12-28',fields:{documentKind:'settlement',loads:[first,second]}};
 let n=0,ids=()=>String(++n);
 const result=R.importTrips([],doc,a,p,T.estimate,ids);
 assert.equal(result.added.length,2);assert.equal(result.added[0].pickupAddress,first.pickupAddress);assert.equal(result.added[0].loadedMiles,210);assert.equal(result.added[0].scanDate,first.deliveredDate);assert.equal(result.added[0].actual,undefined);
 assert.equal(T.weekly(result.next,[],'2026-12-28').gross,0);assert.equal(T.weekly(result.next,[],'2026-12-28').pending,2);
 assert.equal(R.importTrips(result.next,{...doc,id:'doc2'},a,p,T.estimate,ids).added.length,0);
 const incomplete={...first,loadNumber:'',miles:'',pay:400};
 const incompleteDoc={...doc,id:'doc3',fingerprint:'other',fields:incomplete};
 const draft=R.importTrips(result.next,incompleteDoc,a,p,T.estimate,ids);
 assert.equal(draft.added.length,1);assert.equal(draft.added[0].net,null);assert.equal(draft.added[0].loadedMiles,null);
 assert.equal(R.importTrips(draft.next,{...incompleteDoc,id:'doc4'},a,p,T.estimate,ids).added.length,0);
 assert.equal(R.importTrips([], {...doc,fields:{...first,origin:''}},a,p,T.estimate,ids).added.length,0);
}

{
 const R=require('../dist/ratecon-core.js'),T=require('../dist/trip-core.js');
 const loads=[1,2,3].map(i=>({origin:'Austin, TX',destination:'Dallas, TX',pay:1000*i,miles:200,loadNumber:'T'+i}));
 const doc={id:'document',fingerprint:'abc',createdAt:'2026-12-28',fields:{documentKind:'settlement',loads}};
 const assumptions={days:1,deadhead:0,price:3.5,target:1,tolls:0,scale:0,reefer:0,parking:0,defGallons:0,defCost:0,lumper:null,lumperPayer:'unknown',lumperDeduct:false};
 const profile={mpg:6.5,driver:0,art:0,dispatch:0,factoring:0,driverMode:'mile'};
 let n=0;const result=R.importTrips([],doc,assumptions,profile,T.estimate,()=>String(++n));
 assert.equal(result.added.length,3);assert.ok(result.added.every(t=>t.approved&&t.rateconId==='document'));
 const edited=result.next.map((t,i)=>i===0?{...t,origin:'Edited route',loadNumber:'Edited number'}:t);
 assert.equal(R.importTrips(edited,doc,assumptions,profile,T.estimate,()=>String(++n)).added.length,0);
}
