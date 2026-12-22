const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{transformSync}=require('esbuild');
async function handler(name,user,result={data:[],count:0,error:null},target={email:"driver@example.com",email_confirmed_at:"now"}){
 let serve;const calls=[];
 const db={auth:{getUser:async()=>({data:{user},error:null}),admin:{getUserById:async()=>({data:{user:target},error:null}),updateUserById:async(...args)=>{calls.push(['auth_update',...args]);return {error:null};}}},rpc:async(...args)=>{calls.push(['rpc',...args]);return result;},from:table=>{calls.push(['table',table]);const q={then:resolve=>Promise.resolve(result).then(resolve)};for(const method of ['select','eq','neq','order','range','insert','update','maybeSingle','single'])q[method]=(...args)=>{calls.push([method,...args]);return q;};return q;}};
 const src=fs.readFileSync(`supabase/functions/${name}/index.ts`,'utf8').replace(/^import .*\n/,'');
 vm.runInNewContext(transformSync(src,{loader:'ts',format:'cjs'}).code,{createClient:()=>db,Request,Response,Promise,Deno:{env:{get:()=>''},serve:h=>serve=h}});
 return {send:body=>serve(new Request('https://example.com',{method:'POST',headers:{Authorization:'Bearer test','Content-Type':'application/json'},body:JSON.stringify(body)})),calls};
}
test('admin rejects ordinary users, forged metadata and unverified owner',async()=>{
 for(const user of [{id:'driver',email:'driver@example.com',email_confirmed_at:'now',user_metadata:{admin:true,email:'truckload464@gmail.com'}},{id:'owner',email:'truckload464@gmail.com'},{id:'anon',email:'truckload464@gmail.com',email_confirmed_at:'now',is_anonymous:true}]){const h=await handler('admin-dashboard',user);assert([401,403].includes((await h.send({action:'list'})).status));assert.equal(h.calls.length,0);}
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
  assert.ok([401,403].includes(response.status));assert.equal(h.calls.length,0);assert.doesNotMatch(await response.text(),/Example Road/);
 }
 const h=await handler('admin-dashboard',{id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'},result);
 const response=await h.send({action:'overview'});assert.equal(response.status,200);assert.equal(response.headers.get('cache-control'),'no-store');
 assert.equal((await response.json()).drivers[0].address_line1,'Example Road');assert.equal(h.calls[0][1],'admin_overview');
});

test('account management is owner-only and cannot target the owner',async()=>{
 const id='11111111-1111-4111-8111-111111111111',owner={id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'};
 const body={action:'manage_customer',id,operation:'disable',reason:'Fraud review requested'};
 const denied=await handler('admin-dashboard',{id:'ordinary',email:'driver@example.com',email_confirmed_at:'now'});
 assert.equal((await denied.send(body)).status,403);assert.equal(denied.calls.length,0);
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
