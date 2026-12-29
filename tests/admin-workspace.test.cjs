const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{transformSync}=require('esbuild');
function moduleFor(extra={}){const source=fs.readFileSync('src/admin-workspace.js','utf8').replace(/^import .*\n/,'');const ctx={TripCore:require('../dist/trip-core'),Intl,Date,exports:{},module:{exports:{}},console,...extra};ctx.exports=ctx.module.exports;vm.runInNewContext(transformSync(source,{loader:'js',format:'cjs'}).code,ctx);return ctx.module.exports;}
test('admin financial summary prefers final trip costs; missing amounts are never reported as zero net; fuel and expenses not deducted twice',()=>{
 const {workspaceData}=moduleFor(),actual={completedAt:'2026-12-20',pay:2000,fuel:200,fuelGallons:50,defGallons:0,defCost:20,tolls:10,scale:0,reefer:0,parking:0,other:100,lumper:0,lumperPayer:'none'};
 const records=[{record_key:'sagi-trips',value:[{origin:'A',destination:'B',pay:1000,cost:300,date:'2026-12-18'},{origin:'C',destination:'D',pay:1000,cost:100,actual}]},{record_key:'sagi-fuel',value:[{total:240,product:'DEF'}]},{record_key:'truckload-business-expenses',value:[{amount:90,receiptId:'r'}]}];
 const result=workspaceData(records);assert.equal(result.gross,3000);assert.equal(result.cost,630);assert.equal(result.net,2370);assert.equal(result.fuelTotal,240);assert.equal(result.expenseTotal,90);assert.equal(result.estimated,1);assert.equal(result.trips[0].status,'Completed');
 records[0].value.push({pay:500,date:'2026-12-19'});const incomplete=workspaceData(records);assert.equal(incomplete.gross,3500);assert.equal(incomplete.cost,null);assert.equal(incomplete.net,null);assert.equal(incomplete.incomplete,1);
});
test('admin workspace uses paginated audited document calls and safe previews rather than raw JSON',()=>{
 const ui=fs.readFileSync('src/admin-workspace.js','utf8'),admin=fs.readFileSync('src/admin.js','utf8');
 assert.match(admin,/customer_workspace',id:r.id,documentOffset:0/);assert.match(ui,/customer_documents',id:customer.id,documentOffset:newOffset/);assert.match(ui,/customer_document',id:customer.id,documentId:d.id/);assert.match(ui,/url.origin!==new URL\(config.url\).origin/);assert.match(ui,/sandbox','allow-same-origin'/);assert.doesNotMatch(ui,/innerHTML|JSON.stringify\(rec.value/);assert.match(ui,/offset\+pageSize>=count/);
});
test('document page navigation reaches records beyond 100; preview stays scoped to selected customer',async()=>{
 class Element{constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.value='';this.textContent='';}append(...items){for(const i of items){this.children.push(i);if(this.tag==='select'&&!this.value)this.value=i.value;}}replaceChildren(...items){this.children=[];this.append(...items);}setAttribute(k,v){this.attrs[k]=v;}scrollIntoView(){}}
 const {customerWorkspace}=moduleFor({Node:Element,document:{createElement:tag=>new Element(tag)},URL});
 const requests=[],makePage=offset=>({records:[],documentCount:151,documentOffset:offset,documents:Array.from({length:Math.min(25,151-offset)},(_,i)=>({id:'doc-'+(offset+i),name:'Receipt '+(offset+i)+'.jpg',kind:'receipt',type:'image/jpeg'}))});
 const root=customerWorkspace({id:'customer-one'},makePage(0),{call:async body=>{requests.push(body);return body.action==='customer_document'?{url:'https://storage.example.com/signed'}:makePage(body.documentOffset)},run:f=>f(),config:{url:'https://storage.example.com'}});
 const walk=n=>[n,...n.children.flatMap(walk)];const by=(tag,txt)=>walk(root).find(n=>n.tag===tag&&n.textContent===txt);
 by('button','Documents · 151').onclick();for(let i=0;i<5;i++)await by('button','Next').onclick();
 assert.equal(requests.at(-1).documentOffset,125);assert.equal(requests.at(-1).id,'customer-one');assert.ok(by('p','126–150 of 151 documents'));
 await by('button','Preview').onclick();assert.equal(requests.at(-1).action,'customer_document');assert.equal(requests.at(-1).documentId,'doc-125');assert.equal(requests.at(-1).id,'customer-one');assert.ok(walk(root).some(n=>n.tag==='img'&&n.src==='https://storage.example.com/signed'));
 await by('button','Close').onclick();assert.ok(!walk(root).some(n=>n.tag==='img'));
 await by('button','Next').onclick();assert.ok(by('p','151–151 of 151 documents'));assert.equal(by('button','Next').disabled,true);
});
