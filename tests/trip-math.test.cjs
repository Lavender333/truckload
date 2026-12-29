const assert=require('node:assert/strict'),T=require('../dist/trip-core.js');
const p={mpg:6.5,driver:0,art:20,dispatch:5,factoring:0,maintenance:99,overhead:999},t={miles:700,deadhead:50,price:3.5,days:2,tolls:25,scale:20,reefer:10,parking:15,defGallons:2,defCost:8,pay:2200,target:1,lumper:null,lumperPayer:'unknown',lumperDeduct:false};
const r=T.estimate(t,p);assert.ok(Math.abs(r.cost-(750/6.5*3.5+25+20+10+15+8+550))<1e-8);assert.equal(r.lumperPending,true);assert.equal(r.miles,750);
for(let i=1;i<=50;i++){const tt={...t,target:i/50,miles:23*i,deadhead:3*i},pp={...p,art:i/2,dispatch:5,factoring:i/20},rr=T.estimate(tt,pp);assert.ok(Math.abs(rr.cost+rr.net-tt.pay)<1e-7);assert.ok(Math.abs(T.estimate({...tt,pay:rr.breakEven},pp).net)<1e-7);assert.ok(Math.abs(T.estimate({...tt,pay:rr.targetRate},pp).netMile-tt.target)<1e-7)}
for(const payer of ['company','driver','broker']){assert.equal(T.estimate({...t,lumper:200,lumperPayer:payer},p).cost,r.cost);assert.equal(T.estimate({...t,lumper:200,lumperPayer:payer,lumperDeduct:true},p).cost,r.cost+200)}
assert.throws(()=>T.estimate({...t,lumper:200,lumperPayer:'none'},p));assert.throws(()=>T.estimate({...t,scale:-1},p));assert.throws(()=>T.estimate(t,{...p,mpg:0}));assert.throws(()=>T.estimate(t,{...p,art:95,dispatch:5}));assert.throws(()=>T.estimate({...t,defCost:Infinity},p));
const a={...t,fuel:400,fuelGallons:110,other:100,lumper:200,lumperPayer:'driver',lumperDeduct:true,completedAt:'2026-10-18'};assert.equal(T.actual(a).cost,778);assert.equal(T.actual(a).net,1422);assert.throws(()=>T.actual({...a,lumper:null}));assert.throws(()=>T.actual({...a,completedAt:'2026-02-30'}));assert.throws(()=>T.actual({...a,completedAt:''}));
assert.deepEqual(T.week('2026-10-18').days,['2026-10-12','2026-10-13','2026-10-14','2026-10-15','2026-10-16','2026-10-17','2026-10-18']);assert.equal(T.week('2026-10-19').start,'2026-10-19');assert.equal(T.week('2027-01-01').start,'2026-12-28');
const budgets=[{from:'2026-10-01',insurance:310,truckNote:0,tags:0,other:0},{from:'2026-10-15',insurance:620,truckNote:0,tags:0,other:0}];const week=T.weekly([{actual:a},{actual:{pay:200,fuel:50,other:20}},{pay:100},{actual:{...a,completedAt:'2026-10-19'}}],budgets,'2026-10-18');assert.equal(week.rows.length,1);assert.equal(week.pending,2);assert.equal(week.business,110);assert.equal(week.net,1312);assert.equal(T.budgetFor(['2026-09-30'],budgets),0);assert.equal(T.budgetFor(['2024-02-29'],[{from:'2024-02-01',insurance:290,truckNote:0,tags:0,other:0}]),10);
const extracted=require('../dist/ratecon-core.js').suggest('Total carrier pay: $2,350.00\nLoaded miles: 480');const result=T.estimate({...t,pay:extracted.pay,miles:extracted.miles,deadhead:20},{...p,mpg:5,driver:.5});assert.equal(result.gallons,100);assert.equal(result.cost,1265.5);assert.equal(result.net,1084.5);
console.log('PASS: trip costs, no removed reserves, 50 target/break-even scenarios, lumper payers/reimbursements, final expenses, weekly boundaries, effective budgets, leap year and extracted fields.');


{
 const T=require('../dist/trip-core.js');
 const pending={id:'pending',pay:1000,cost:300,net:700,fuel:100,defCost:0,miles:200,deliveredDate:'2026-12-16',date:'2026-12-28T12:00:00Z',approved:true};
 const complete={...pending,id:'completed',pay:900,cost:200,actual:{completedAt:'2026-12-17',pay:1200,fuel:200,fuelGallons:40,defGallons:0,defCost:0,tolls:0,scale:0,reefer:0,parking:0,other:100,lumper:0,lumperPayer:'none',lumperDeduct:false}};
 const future={...pending,id:'future',deliveredDate:'2026-12-29'};
 const w=T.dashboard([pending,complete,future],[{from:'2026-12-01',insurance:310}], '2026-12-14','2026-12-20');
 assert.equal(w.gross,2200);assert.equal(w.expenses,600);assert.equal(w.business,70);assert.equal(w.net,1530);
 assert.equal(w.estimated,1);assert.equal(w.completed,1);assert.equal(w.rows.length,2);
 assert.equal(T.weekly([pending,complete,future],[],'2026-12-14').gross,1200);
 const incomplete={...pending,id:'incomplete',pay:400,cost:null,net:null,miles:null};
 const unknown=T.dashboard([pending,incomplete],[],'2026-12-14');
 assert.equal(unknown.gross,1400);assert.equal(unknown.net,null);assert.equal(unknown.missing,1);
 console.log('PASS: dashboard uses scanned trip dates, includes estimates, substitutes actual costs, allocates business cost once, avoids false net with missing cost.');
}
