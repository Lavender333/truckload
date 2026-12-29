const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('customer actions require a reason and confirmation; send only intended change',async()=>{
 const text=fs.readFileSync('src/admin.js','utf8'),source=text.slice(text.indexOf('function customerRow('),text.indexOf('async function overview()'));
 function node(tag,text=''){return {tag,textContent:text,children:[],value:'',append(...items){this.children.push(...items)},addEventListener(){}}}
 const calls=[],status={};let confirmed=true;
 const group=(cls,...items)=>{const n=node('div','');n.className=cls;n.append(...items);return n;};
 const actionButton=(label,fn)=>Object.assign(node('button',label),{onclick:fn});
 const ctx={can:()=>true,node,group,badge:label=>node('span',label),shortDate:()=>'',actionButton,document:{createElement:node},addressDetails:()=>node('p','Address'),field:(title,input)=>{const n=node('label',title);n.append(input);return n},date:()=>'',run:f=>f(),confirm:()=>confirmed,call:async body=>calls.push(body),overview:async()=>{},activity:async()=>{},$:()=>status};
 vm.createContext(ctx);vm.runInContext(source,ctx);
 const traverse=(n)=>[n,...n.children.flatMap(traverse)];
 const row=ctx.customerRow({id:'customer',email:'driver@example.test',status:'active',disabled:false,first_name:'Sample'});
 const nodes=traverse(row),button=label=>nodes.find(n=>n.tag==='button'&&n.textContent===label),reason=nodes.find(n=>n.tag==='textarea');
 await assert.rejects(button('Disable account').onclick(),/at least 10/);assert.equal(calls.length,0);
 reason.value='Verified request for account action';
 confirmed=false;await button('Disable account').onclick();assert.equal(calls.length,0);
 confirmed=true;await button('Disable account').onclick();assert.equal(calls[0].operation,'disable');assert.equal(calls[0].fields,undefined);
 await button('Archive account').onclick();assert.equal(calls[1].operation,'archive');
 await button('Save contact information').onclick();assert.equal(calls[2].operation,'edit');assert.equal(calls[2].fields.first_name,'Sample');assert.equal(calls[2].fields.email,undefined);
 const archived=traverse(ctx.customerRow({id:'customer',email:'driver@example.test',status:'archived',disabled:true}));assert.ok(archived.some(n=>n.textContent==='Restore sign-in'));assert.ok(archived.some(n=>n.textContent==='Reactivate profile'));
});

