const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.dataset={};this.attrs={};this.value='';this.textContent='';this.style={};this.hidden=false;}
 append(...items){this.children.push(...items);}
 appendChild(item){this.append(item);}
 replaceChildren(...items){this.children=[];this.textContent='';this.append(...items);}
 setAttribute(k,v){this.attrs[k]=v;}
 removeAttribute(k){delete this.attrs[k];}
 reset(){}
 focus(){}
 scrollIntoView(){}
}
const walk=n=>[n,...n.children.flatMap(walk)];
test('dashboard navigation is permission-scoped; activity filters, compact customer records and security-sensitive data clearing work',async()=>{
 const src=fs.readFileSync('src/admin.js','utf8').replace(/^import .*\n/gm,''),html=fs.readFileSync('dist/admin.html','utf8');
 const ids=Object.fromEntries([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element()]));
 ids.metricDays.value='30';ids.teamRole.value='analyst';ids.activityKind.value='all';
 const nav=[...html.matchAll(/data-admin-nav="([^"]+)"(?: data-nav-permission="([^"]+)")?/g)].map(m=>Object.assign(new Element('button'),{dataset:{adminNav:m[1],navPermission:m[2]}}));
 const pages=[...html.matchAll(/data-admin-page="([^"]+)"(?: data-admin-permission="([^"]+)")?/g)].map(m=>Object.assign(new Element('section'),{dataset:{adminPage:m[1],adminPermission:m[2]}}));
 const sections=['customer_records','analytics','customer_records'].map(p=>Object.assign(new Element('section'),{dataset:{adminPermission:p}}));
 const inputs=['analytics','customer_records','documents','support_read','support_reply'].map(value=>Object.assign(new Element('input'),{value}));
 const document={getElementById:id=>{assert.ok(ids[id],id+' exists');return ids[id];},createElement:tag=>new Element(tag),querySelectorAll:s=>s==='[data-admin-nav]'?nav:s==='[data-admin-page]'?pages:s==='[data-admin-permission]:not([data-admin-page])'?sections:s==='[data-admin-permission]'?[...sections,...pages.filter(p=>p.dataset.adminPermission)]:s==='[name="teamPermission"]'?inputs:[]};
 const now='2026-12-29T08:00:00Z';
 let claims={owner:true,permissions:['owner','analytics','customer_records','documents','support_read','support_reply']};
 const calls=[],data={metrics:{visits:10,visitors:9,registeredTotal:1,registeredNew:1,visitsToday:2,registeredToday:1,days:30,checkedAt:now,daily:[{date:'2026-12-29',visits:2,registrations:1}]},overview:{drivers:[{id:'driver',email:'sample@example.test',created_at:now,status:'active'}],driverCount:1,driverTotal:1,backupCount:1,newDrivers:1,health:{emailFailures24h:0,backupFailures24h:0},checkedAt:now},list:{requests:[],total:0},team_list:{members:[]},support:{rows:[],total:0},activity:{total:2,rows:[{kind:'customer_account',item_id:'driver',actor_email:'owner@example.test',created_at:now,details:{action:'customer_workspace',status:'viewed',reason:'Private audit detail'}},{kind:'admin_team',item_id:'staff',actor_email:'owner@example.test',created_at:now,details:{action:'save',status:'completed',email:'staff@example.test'}}]},customer_workspace:{records:[],documents:[],documentCount:0}};
 const createClient=()=>({functions:{invoke:async(_,request)=>{calls.push(request.body);return {data:request.body.action==='access'?claims:data[request.body.action]}}}});
 const ctx={createClient,window:{TRUCKLOAD_CLOUD:{url:'https://example.test',publishableKey:'stub'},scrollTo(){}},document,customerWorkspace:()=>Object.assign(new Element(),{textContent:'Loaded workspace'}),confirm:()=>true,console,Intl,Date};
 vm.createContext(ctx);vm.runInContext(src,ctx);
 await ctx.load();
 let unblock;const pending=ctx.run(()=>new Promise(resolve=>{unblock=resolve;}),'Opening records…');assert.equal(ids.adminLoading.hidden,false);assert.equal(ids.adminLoadingText.textContent,'Opening records…');assert.equal(ids.adminPanel.attrs['aria-busy'],'true');unblock();await pending;assert.equal(ids.adminLoading.hidden,true);assert.equal(ids.adminPanel.attrs['aria-busy'],'false');await ctx.run(async()=>{throw Error('test failure')});assert.equal(ids.adminLoading.hidden,true);assert.match(ids.adminStatus.textContent,/test failure/);
 assert.equal(pages.find(p=>p.dataset.adminPage==='dashboard').hidden,false);assert.equal(pages.find(p=>p.dataset.adminPage==='customers').hidden,true);
 nav.find(n=>n.dataset.adminNav==='customers').onclick();assert.equal(pages.find(p=>p.dataset.adminPage==='customers').hidden,false);
 const row=ids.adminDrivers.children[0],view=walk(row).find(n=>n.tag==='button'&&n.textContent==='View records →');
 assert.ok(view);await view.onclick();assert.equal(calls.at(-1).action,'customer_workspace');assert.equal(calls.at(-1).id,'driver');assert.ok(walk(ids.customerDetailContent).some(n=>n.textContent==='Loaded workspace'));assert.equal(ids.customerListView.hidden,true);ids.customerBack.onclick();assert.equal(ids.customerListView.hidden,false);assert.equal(ids.customerDetailContent.children.length,0);
 nav.find(n=>n.dataset.adminNav==='activity').onclick();assert.equal(ids.adminActivity.children.length,2);
 assert.ok(walk(ids.adminActivity).some(n=>n.textContent==='Viewed customer records'));ids.activityKind.value='admin_team';ids.activityKind.onchange();assert.equal(ids.adminActivity.children.length,1);assert.ok(walk(ids.adminActivity).some(n=>n.textContent==='Granted or updated team access'));
 claims={owner:false,permissions:['analytics']};calls.length=0;await ctx.load();assert.deepEqual(calls.map(c=>c.action),['access','metrics']);assert.equal(ids.adminActivity.children.length,0);assert.equal(nav.find(n=>n.dataset.adminNav==='activity').hidden,true);assert.equal(pages.find(p=>p.dataset.adminPage==='dashboard').hidden,false);
 ctx.clearPrivate();assert.equal(ids.adminPanel.hidden,true);assert.equal(ids.adminMetrics.children.length,0);assert.equal(ids.adminSession.hidden,true);
});
