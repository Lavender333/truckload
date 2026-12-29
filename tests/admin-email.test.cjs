const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{transformSync}=require('esbuild');
const owner={id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'},staff={id:'staff',email:'staff@example.test',email_confirmed_at:'now'};
const id='11111111-1111-4111-8111-111111111111';
async function harness({configured=true,actor=owner,accepted=false,providerOK=true,conflict=false}={}){
 let serve;const sends=[],calls=[];const member={user_id:staff.id,email:staff.email,role:'support',updated_at:'2026-12-29',welcome_delivery:accepted?'accepted':'not_sent'};
 const db={auth:{getUser:async()=>({data:{user:actor}}),admin:{getUserById:async()=>({data:{user:staff}})}},rpc:async(name,args)=>{calls.push(['rpc',name,args]);return {data:conflict?false:name==='admin_team_prepare'?'active':true,error:null};},
 from(table){let mode='select';const q={then(resolve){return Promise.resolve({data:mode==='update'?null:table==='admin_team_members'?(actor===owner?member:{permissions:['support_read']}):table==='support_messages'?{email:'verified-customer@example.test',customer_update:'Thanks <script> for your message',revision:2}:null,error:null}).then(resolve);}};for(const fn of ['select','eq','maybeSingle','update','ilike','order','range'])q[fn]=(...args)=>{if(fn==='update')mode='update';calls.push([table,fn,...args]);return q;};return q;}};
 const src=fs.readFileSync('supabase/functions/admin-dashboard/index.ts','utf8').replace(/^import .*\n/,'');
 vm.runInNewContext(transformSync(src,{loader:'ts',format:'cjs'}).code,{createClient:()=>db,Request,Response,Promise,AbortSignal,fetch:async(url,opts)=>{sends.push({url,headers:opts.headers,body:JSON.parse(opts.body)});return {ok:providerOK};},Deno:{env:{get:key=>configured&&['RESEND_API_KEY','TRUCKLOAD_EMAIL_FROM'].includes(key)?'configured-test':undefined},serve:h=>serve=h}});
 return {send:body=>serve(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer test'},body:JSON.stringify(body)})),sends,calls};
}
test('staff welcome sends only after successful grant to verified team member; recipient and link are server controlled',async()=>{
 const body={action:'team_save',email:staff.email,role:'support',reason:'Staff grant approved',recipient:'attacker@example.test'};
 const h=await harness();let r=await h.send(body);assert.equal(r.status,200);assert.equal((await r.json()).delivery,'accepted');assert.equal(h.sends.length,1);assert.equal(h.sends[0].body.to[0],staff.email);assert.match(h.sends[0].body.html,/Welcome to Truckload/);assert.match(h.sends[0].body.html,/truckload\/dist\/admin.html/);assert.match(h.sends[0].body.html,/existing Truckload account/);assert.match(h.sends[0].body.html,/do not need to register again/);assert(h.calls.some(x=>x[0]==='admin_team_members'&&x[1]==='update'&&x[2].welcome_delivery==='accepted'));
 const unavailable=await harness({configured:false});r=await unavailable.send(body);assert.equal((await r.json()).delivery,'not_configured');assert.equal(unavailable.sends.length,0);
 const denied=await harness({actor:staff});assert.equal((await denied.send(body)).status,403);assert.equal(denied.sends.length,0);
 const legacy=await harness();assert.equal((await (await legacy.send({...body,notify:false})).json()).delivery,'accepted');assert.equal(legacy.sends.length,1);
 const already=await harness({accepted:true});assert.equal((await (await already.send(body)).json()).delivery,'accepted');assert.equal(already.sends.length,0);
 const failed=await harness({providerOK:false});assert.equal((await (await failed.send(body)).json()).delivery,'failed');
 const conflict=await harness({conflict:true});assert.equal((await conflict.send(body)).status,409);assert.equal(conflict.sends.length,0);
});
test('support email uses saved recipient and customer-visible note after successful revision update; internal notes excluded',async()=>{
 const h=await harness();const body={action:'review',kind:'support',id,revision:1,status:'in_review',note:'Thanks for your message',internal:'PRIVATE STAFF NOTE',notify:true,email:'attacker@example.test'};
 const r=await h.send(body);assert.equal(r.status,200);assert.equal((await r.json()).delivery,'accepted');assert.equal(h.sends[0].body.to[0],'verified-customer@example.test');assert.doesNotMatch(JSON.stringify(h.sends[0].body),/PRIVATE STAFF NOTE|attacker@example.test/);assert.match(h.sends[0].body.html,/&lt;script&gt;/);assert(h.calls.some(x=>x[0]==='support_messages'&&x[1]==='update'&&x[2].reply_email_delivery==='accepted'));
 const readOnly=await harness({actor:staff});assert.equal((await readOnly.send(body)).status,403);assert.equal(readOnly.sends.length,0);
 const conflict=await harness({conflict:true});assert.equal((await conflict.send(body)).status,409);assert.equal(conflict.sends.length,0);
});
