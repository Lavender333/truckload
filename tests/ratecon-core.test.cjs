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
