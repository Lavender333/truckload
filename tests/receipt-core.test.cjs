const test=require('node:test'),assert=require('node:assert/strict'),R=require('../dist/receipt-core'),T=require('../dist/trip-core');
const diesel='Pilot Travel Center\nDate: 12/29/2026\nDiesel\nGallons: 100\nPrice per gallon: $3.50\nTotal: $350.00';
test('fuel receipt parses vendor, date, gallons, price, and exact total',()=>{
 const f=R.parse(diesel);assert.equal(R.ready(f),true);assert.equal(f.date,'2026-12-29');assert.deepEqual(f.items,[{category:'Diesel',gallons:100,total:350}]);assert.equal(f.vendor,'Pilot Travel Center');
 const r=R.records(f,'r1',[],[]);assert.equal(r.fuel[0].price,3.5);assert.equal(r.fuel[0].receiptId,'r1');assert.equal(R.records(f,'r1',r.fuel,r.costs).fuel.length,1);assert.throws(()=>R.records(f,'r2',r.fuel,r.costs),/duplicate/);
});
test('one mixed diesel and DEF receipt produces two purchases with exact amounts; mismatches need review',()=>{
 const f=R.parse("Love's\n12/29/2026\nDiesel 100 gal @ $3.50 $350.00\nDEF 10 gal @ $4.00 $40.00\nTotal: $390.00");assert(R.ready(f));const r=R.records(f,'r1',[],[]);assert.equal(r.fuel.length,2);assert.equal(r.fuel[1].product,'DEF');assert.equal(r.fuel.reduce((n,x)=>n+x.total,0),390);
 assert(!R.ready(R.parse(diesel.replace('$350.00','$390.00'))));assert(!R.ready(R.parse(diesel.replace('12/29/2026',''))));assert(!R.ready(R.parse(diesel+'\nRefund')));
});
test('truck wash and maintenance categorized, tolls recorded separately, manual/imported matching purchases are linked instead of doubled',()=>{
 const f=R.parse('Blue Beacon Truck Wash\n12/29/2026\nTotal: $65.00');assert(R.ready(f));assert.equal(f.items[0].category,'Truck wash');
 const r=R.records(f,'r2',[],[]);assert.equal(r.costs[0].amount,65);const toll=R.records(R.parse('Ohio Turnpike\n12/29/2026\nTotal: $25.00'),'r3',[],r.costs);assert(toll.costs[1].receiptOnly);
 const match=R.records(R.parse(diesel),'r4',[{id:'previous',product:'Diesel',date:'2026-12-29',gallons:100,total:350,provider:'EFS/WEX',key:'existing'}],[]);assert.equal(match.fuel.length,1);assert.equal(match.fuel[0].id,'previous');assert.equal(match.fuel[0].key,'existing');
});
test('overhead receipts increase business costs only above covered budget; trip-specific receipts not deducted twice',()=>{
 const days=['2026-12-29'],budgets=[{from:'2026-12-01',maintenance:310}];
 const expenses=[{date:days[0],category:'Maintenance',amount:40,receiptId:'1'},{date:days[0],category:'Tolls',amount:25,receiptId:'2',receiptOnly:true},{date:days[0],category:'Fees',amount:5}];
 assert.equal(R.dashboardCosts(expenses,days[0],days[0],days,budgets,T.budgetFor),35);
});
test('photo compression uses bounded dimensions and prefers smaller image without requiring low readability quality',async()=>{
 const prev={createImageBitmap:global.createImageBitmap,document:global.document};let drawn;
 try{
  global.createImageBitmap=async()=>({width:4000,height:8000,close(){}});
  global.document={createElement:()=>({width:0,height:0,getContext(){return{fillRect(){},drawImage(_b,_x,_y,w,h){drawn=[w,h]}}},toBlob(fn,type){fn(new Blob([new Uint8Array(200000)],{type}))}})};
  const source=new Blob([new Uint8Array(2000000)],{type:'image/jpeg'}),out=await R.compressPhoto(source);assert.equal(out.size,200000);assert.equal(out.type,'image/jpeg');assert.deepEqual(drawn,[1600,3200]);
 }finally{global.createImageBitmap=prev.createImageBitmap;global.document=prev.document;}
});

test('spreadsheet imported after receipt recognizes its existing diesel purchase',()=>{
 const F=require('../dist/fuel-core'),receipt=R.records(R.parse(diesel),'r1',[],[]).fuel;
 const p=F.parseCSV('Date,Station,Gallons,Total,Product\n2026-12-29,Pilot Travel Center,100,350,Diesel');
 assert.equal(F.review(p,F.detectColumns(p.header).map,'EFS/WEX',receipt).duplicates.length,1);
});
