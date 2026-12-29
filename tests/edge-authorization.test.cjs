const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{transformSync}=require('esbuild');
async function handler(name,user,result={data:[],count:0,error:null},target={email:"driver@example.com",email_confirmed_at:"now"},membership=null){
 let serve;const calls=[];
 const db={auth:{getUser:async()=>({data:{user},error:null}),admin:{getUserById:async()=>({data:{user:target},error:null}),updateUserById:async(...args)=>{calls.push(['auth_update',...args]);return {error:null};}}},rpc:async(...args)=>{calls.push(['rpc',...args]);return result;},from:table=>{calls.push(['table',table]);const q={then:resolve=>Promise.resolve(table==='admin_team_members'?{data:membership,error:null}:result).then(resolve)};for(const method of ['select','eq','neq','order','range','insert','update','maybeSingle','single'])q[method]=(...args)=>{calls.push([method,...args]);return q;};return q;}};
 const src=fs.readFileSync(`supabase/functions/${name}/index.ts`,'utf8').replace(/^import .*\n/,'');
 vm.runInNewContext(transformSync(src,{loader:'ts',format:'cjs'}).code,{createClient:()=>db,Request,Response,Promise,Deno:{env:{get:()=>''},serve:h=>serve=h}});
 return {send:body=>serve(new Request('https://example.com',{method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify(body)})),calls};
}
test('admin rejects ordinary users, forged metadata and unverified owner',async()=>{
 for(const user of [{id:'driver',email:'driver@example.com',email_confirmed_at:'now',user_metadata:{admin:true,email:'truckload464@gmail.com'}},{id:'owner',email:'truckload464@gmail.com'},{id:'anon',email:'truckload464@gmail.com',email_confirmed_at:'now',is_anonymous:true}]){const h=await handler('admin-dashboard',user);assert([401,403].includes((await h.send({action:'list'})).status));assert(h.calls.every(c=>['table','select','eq','maybeSingle'].includes(c[0])&&(c[0]!=='table'||c[1]==='admin_team_members')));}
});
test('admin accepts verified owner and handles conflict without deleting',async()=>{
 const h=await handler('admin-dashboard',{id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'},{data:null,error:null});
 assert.equal((await h.send({action:'review',id:'11111111-1111-4111-8111-111111111111',revision:1,status:'closed',note:'Reviewed by the owner.'})).status,409);
 assert(h.calls.some(c=>c[0]==='rpc'));assert(!h.calls.some(c=>c[0]==='delete'));
});
test('legacy deletion calls become requests tied to caller and never delete users',async()=>{
 const user={id:'real-driver',email:'driver@example.com',email_confirmed_at:'now'};
 const h=await handler('delete-account',user,{data:null,error:null});const response=await h.send({confirm:'DELETE MY ACCOUNT',user_id:'victim'});
 assert.equal(response.status,200);assert.equal((await response.json()).requested,true);
 const insert=h.calls.find(c=>c[0]==='insert');assert.equal(insert[1].user_id,'real-driver');assert.equal(insert[1].scope,'account');assert(!h.calls.some(c=>c[0]==='delete'));
});

test('address-bearing overview requires a verified administrator, not client metadata',async()=>{
 const result={data:{drivers:[{address_line1:'Example Road'}]},error:null};
 for(const user of [{id:'customer',email:'driver@example.test',email_confirmed_at:'now',user_metadata:{admin:true}},{id:'unverified',email:'truckload464@gmail.com'},{id:'anon',email:'truckload464@gmail.com',email_confirmed_at:'now',is_anonymous:true}]){
  const h=await handler('admin-dashboard',user,result);
  const response=await h.send({action:'overview'});
  assert.ok([401,403].includes(response.status));assert(h.calls.every(c=>['table','select','eq','maybeSingle'].includes(c[0])&&(c[0]!=='table'||c[1]==='admin_team_members')));assert.doesNotMatch(await response.text(),/Example Road/);
 }
 const h=await handler('admin-dashboard',{id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'},result);
 const response=await h.send({action:'overview'});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 assert.equal((await response.json()).drivers[0].address_line1,'Example Road');assert.equal(h.calls[0][1],'admin_overview');
});

test('account management is owner-only and cannot target the owner',async()=>{
 const id='11111111-1111-4111-8111-111111111111',owner={id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'};
 const body={action:'manage_customer',id,operation:'disable',reason:'Fraud review requested'};
 const denied=await handler('admin-dashboard',{id:'ordinary',email:'driver@example.com',email_confirmed_at:'now'});
 assert.equal((await denied.send(body)).status,403);assert(denied.calls.every(c=>c[0]!=='rpc'&&(c[0]!=='table'||c[1]==='admin_team_members')));
 const self=await handler('admin-dashboard',{...owner,id});assert.equal((await self.send(body)).status,403);assert.equal(self.calls.length,0);
 const protectedTarget=await handler('admin-dashboard',owner,undefined,{email:owner.email,email_confirmed_at:'now'});
 assert.equal((await protectedTarget.send(body)).status,403);assert.equal(protectedTarget.calls.length,0);
 const h=await handler('admin-dashboard',owner);
 assert.equal((await h.send({...body,reason:'short'})).status,400);assert.equal(h.calls.length,0);
 assert.equal((await h.send(body)).status,200);
 assert.deepEqual(h.calls.map(c=>c[0]),['table','insert','auth_update','table','insert']);
 assert.equal(h.calls[2][2].ban_duration,'876000h');
 assert.equal(h.calls[1][1].details.status,'requested');assert.equal(h.calls[4][1].details.status,'completed');
 assert.equal((await h.send({...body,operation:'enable'})).status,200);
 assert.equal(h.calls.filter(c=>c[0]==='auth_update').at(-1)[2].ban_duration,'none');
 assert.equal((await h.send({...body,operation:'archive'})).status,200);
 const rpc=h.calls.filter(c=>c[0]==='rpc').at(-1);assert.equal(rpc[1],'admin_change_driver_profile');assert.equal(rpc[2].p_action,'archive');
 assert.equal((await h.send({...body,operation:'edit',fields:{first_name:'A'}})).status,400);
 const fields={first_name:'A',last_name:'Driver',phone:'2165550123',address_line1:'',address_line2:'',address_city:'',address_region:'',address_postal_code:'',address_country:''};
 assert.equal((await h.send({...body,operation:'edit',fields:{...fields,email:'attacker@example.com'}})).status,200);
 const edit=h.calls.filter(c=>c[0]==='rpc').at(-1);
 assert.equal(edit[2].p_fields.first_name,'A');assert.equal(edit[2].p_fields.email,undefined);
});


test('customer workspace viewer verifies admin and target, audits before scoped reads, and never returns another customer document',async()=>{
 const target='11111111-1111-4111-8111-111111111111', doc='22222222-2222-4222-8222-222222222222';
 const owner={id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'};
 async function run(user,body,{auditFails=false,targetExists=true,documentExists=true,token=true}={}){
  let serve;const calls=[];
  const db={auth:{getUser:async()=>({data:{user},error:null}),admin:{getUserById:async(id)=>{calls.push(['target',id]);return {data:{user:targetExists?{email:'driver@example.test',email_confirmed_at:'now'}:null},error:null};}}},
   from(table){const filters={};const q={select(){return q;},eq(k,v){filters[k]=v;return q;},order(){return q;},limit(){return q;},range(a,b){calls.push(['range',a,b]);return q;},ilike(k,v){calls.push(['ilike',k,v]);return q;},or(v){calls.push(['or',v]);return q;},maybeSingle(){return q;},insert(v){calls.push(['audit',v]);return Promise.resolve({error:auditFails?{}:null});},then(resolve){calls.push(['read',table,{...filters}]);return Promise.resolve({error:null,count:1,data:table==='admin_team_members'?null:table==='driver_sync_records'?[{record_key:'sagi-trips',value:[{gross:100}]}]:filters.id?(documentExists?{id:doc}:null):[{id:doc,metadata:{name:'Sample.pdf'}}]}).then(resolve);}};return q;},storage:{from(bucket){return {createSignedUrl:async(path,seconds)=>{calls.push(['sign',bucket,path,seconds]);return {data:{signedUrl:'https://example.test/signed'},error:null};}}}}};
  const src=fs.readFileSync('supabase/functions/admin-dashboard/index.ts','utf8').replace(/^import .*\n/,'');
  vm.runInNewContext(transformSync(src,{loader:'ts',format:'cjs'}).code,{createClient:()=>db,Request,Response,Promise,Deno:{env:{get:()=>''},serve:h=>serve=h}});
  const response=await serve(new Request('https://example.test',{method:'POST',headers:token?{Authorization:'Bearer test'}:{},body:JSON.stringify(body)}));return {response,calls};
 }
 const body={action:'customer_workspace',id:target};
 for(const [user,options] of [[owner,{token:false}],[null,{}],[{...owner,is_anonymous:true},{}],[{...owner,email_confirmed_at:null},{}],[{...owner,banned_until:'2099-01-01'},{}],[{...owner,email:'driver@example.test',user_metadata:{admin:true}},{}]]){const {response,calls}=await run(user,body,options);assert([401,403].includes(response.status));assert(calls.every(c=>c[0]==='read'&&c[1]==='admin_team_members'));}
 let result=await run(owner,body,{targetExists:false});assert.equal(result.response.status,404);assert.deepEqual(result.calls.map(c=>c[0]),['target']);
 result=await run(owner,body,{auditFails:true});assert.equal(result.response.status,503);assert.deepEqual(result.calls.map(c=>c[0]),['target','audit']);
 result=await run(owner,body);assert.equal(result.response.status,200);assert.equal(result.response.headers.get('cache-control'),'no-store');assert.deepEqual(result.calls.map(c=>c[0]),['target','audit','read','read']);assert(result.calls.filter(c=>c[0]==='read').every(c=>c[2].user_id===target));assert.equal((await result.response.json()).documents[0].name,'Sample.pdf');
 const paged={action:'customer_documents',id:target,documentOffset:125,documentSearch:'Sample',documentKind:'receipt'};
 result=await run(owner,paged);assert.equal(result.response.status,200);assert.deepEqual(result.calls.find(c=>c[0]==='range'),['range',125,149]);assert.deepEqual(result.calls.find(c=>c[0]==='ilike'),['ilike','metadata->>name','%Sample%']);assert.equal(result.calls.filter(c=>c[0]==='read').length,1);assert.equal(result.calls.find(c=>c[0]==='read')[2].user_id,target);assert.equal(result.calls.find(c=>c[0]==='read')[2]['metadata->>kind'],'receipt');assert.equal(result.calls[1][0],'audit');
 result=await run(owner,{...paged,documentOffset:-1});assert.equal(result.response.status,400);assert.equal(result.calls.length,0);
 result=await run({...owner,email:'driver@example.test'},paged);assert.equal(result.response.status,403);assert(result.calls.every(c=>c[0]==='read'&&c[1]==='admin_team_members'));
 result=await run(owner,paged,{auditFails:true});assert.equal(result.response.status,503);assert(!result.calls.some(c=>c[0]==='read'));
 const file={action:'customer_document',id:target,documentId:doc};result=await run(owner,file,{documentExists:false});assert.equal(result.response.status,404);assert(!result.calls.some(c=>c[0]==='sign'));
 result=await run(owner,file);assert.equal(result.response.status,200);assert.deepEqual(result.calls.at(-1),['sign','truckload-driver-documents',target+'/'+doc,60]);assert.equal(result.calls[2][2].user_id,target);assert.equal(result.calls[2][2].deleted,false);
});

test('delegated roles are scoped; guests cannot grant access or read documents, owner can grant and revoke',async()=>{
 const staff={id:'staff',email:'staff@example.com',email_confirmed_at:'now'};
 const analyst=await handler('admin-dashboard',staff,{data:{visits:10},error:null},undefined,{permissions:['analytics'],role:'analyst'});
 assert.equal((await analyst.send({action:'access'})).status,200);
 assert.equal((await analyst.send({action:'metrics'})).status,200);
 for(const action of ['team_list','team_save','team_revoke','manage_customer','overview','customer_workspace','customer_documents','customer_document','support','activity','list','review'])assert.equal((await analyst.send({action})).status,403,action);
 assert(analyst.calls.some(c=>c[0]==='eq'&&c[1]==='user_id'&&c[2]==='staff'));
 assert(analyst.calls.some(c=>c[0]==='eq'&&c[1]==='email'&&c[2]===staff.email));
 const support=await handler('admin-dashboard',staff,{data:[],count:0,error:null},undefined,{permissions:['support_read']});
 assert.equal((await support.send({action:'support'})).status,200);
 assert.equal((await support.send({action:'review',kind:'support'})).status,403);
 const docs=await handler('admin-dashboard',staff,undefined,undefined,{permissions:['documents']});
 assert.equal((await docs.send({action:'customer_document'})).status,403);
 const owner=await handler('admin-dashboard',{id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'},{data:true,error:null});
 const grant={action:'team_save',email:staff.email,role:'custom',permissions:['owner'],reason:'Staff access approved'};
 assert.equal((await owner.send(grant)).status,400);
 assert.equal((await owner.send({...grant,permissions:['documents']})).status,400);
 assert.equal((await owner.send({...grant,role:'analyst'})).status,200);
 assert.equal(owner.calls.at(-1)[2].p_permissions[0],'analytics');
 assert.equal((await owner.send({...grant,action:'team_revoke'})).status,200);
 assert.equal(owner.calls.at(-1)[2].p_action,'revoke');
 assert.equal((await owner.send({action:'toString'})).status,400);
});
