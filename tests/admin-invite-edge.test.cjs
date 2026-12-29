const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{transformSync}=require('esbuild');
const owner={id:'owner',email:'truckload464@gmail.com',email_confirmed_at:'now'},staff={id:'staff',email:'new@example.test',email_confirmed_at:'now'};
const request={action:'team_save',email:staff.email,role:'support',reason:'Owner approved staff invitation',notify:true};
function harness({actor=owner,mailOK=true,prepared='pending',configured=false}={}){
 let serve,accepted=false;const calls=[],mail=[],invite={id:'invite-id',email:staff.email,role:'support',user_id:null,welcome_delivery:'not_sent'};
 const db={auth:{getUser:async()=>({data:{user:actor}}),admin:{inviteUserByEmail:async(email,opts)=>{mail.push({email,opts});return mailOK?{data:{user:{id:staff.id,email}}}:{error:{message:'SMTP unavailable'}};},generateLink:async({email,options})=>({data:{user:{id:staff.id,email},properties:{action_link:'https://example.supabase.co/auth/v1/verify?token=mock&redirect_to='+encodeURIComponent(options.redirectTo)}}})}},
 rpc:async(name,args)=>{calls.push([name,args]);if(name==='admin_invite_accept'){accepted=true;return {data:true};}return {data:name==='admin_team_prepare'?prepared:name==='admin_welcome_begin'?{...invite,pending:true,attempt_id:'attempt-id'}:name==='admin_welcome_finish'?args.p_status:true};},
 from(table){const q={then(resolve){return Promise.resolve({data:table==='admin_pending_invites'?invite:accepted?{permissions:['support_read','support_reply']}:null,error:null}).then(resolve);}};for(const f of ['select','eq','maybeSingle'])q[f]=()=>q;return q;}};
 const src=fs.readFileSync('supabase/functions/admin-dashboard/index.ts','utf8').replace(/^import .*\n/,'');vm.runInNewContext(transformSync(src,{loader:'ts',format:'cjs'}).code,{createClient:()=>db,Request,Response,Promise,URL,AbortSignal,fetch:async(url,opts)=>{mail.push(JSON.parse(opts.body));return {ok:mailOK,json:async()=>({id:'provider-id'})};},Deno:{env:{get:key=>key==='SUPABASE_URL'?'https://example.supabase.co':configured&&['RESEND_API_KEY','TRUCKLOAD_EMAIL_FROM'].includes(key)?'test':undefined},serve:h=>serve=h}});
 return {mail,calls,send:body=>serve(new Request('https://example.test',{method:'POST',headers:{Authorization:'Bearer mock'},body:JSON.stringify(body)}))};
}
test('new role sends automatic native invitation to the invited email, preserves failure, and can use branded delivery',async()=>{
 const h=harness(),r=await h.send(request);assert.equal(r.status,200);assert.deepEqual(await r.json(),{saved:true,pending:true,delivery:'accepted'});assert.equal(h.mail[0].email,staff.email);assert.match(h.mail[0].opts.redirectTo,/admin\.html$/);assert.equal(h.calls[0][0],'admin_team_prepare');assert.equal(h.calls.at(-2)[0],'admin_invite_delivery');assert.equal(h.calls.at(-1)[0],'admin_welcome_finish');
 const failed=harness({mailOK:false});assert.deepEqual(await (await failed.send(request)).json(),{saved:true,pending:true,delivery:'failed'});
 const custom=harness({configured:true});assert.equal((await (await custom.send(request)).json()).delivery,'accepted');assert.match(custom.mail[0].html,/Welcome to Truckload/);assert.match(custom.mail[0].html,/Accept invitation/);
 const denied=harness({actor:staff});assert.equal((await denied.send(request)).status,403);assert.equal(denied.mail.length,0);
 const verify=harness({actor:staff});const auth=await verify.send({action:'access'});assert.equal(auth.status,200);assert.equal((await auth.json()).owner,false);assert.equal(verify.calls[0][0],'admin_invite_accept');
 const unverified=harness({actor:{...staff,email_confirmed_at:null}});assert.equal((await unverified.send({action:'access'})).status,401);assert.equal(unverified.calls.length,0);
});
