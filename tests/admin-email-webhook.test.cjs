const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),{transformSync}=require('esbuild'),{createHmac,webcrypto}=require('node:crypto');
const key=Buffer.from('test-only-webhook-key-for-unit-test'),secret='whsec_'+key.toString('base64'),attempt='11111111-1111-4111-8111-111111111111',provider='22222222-2222-4222-8222-222222222222';
function harness({configured=true,dbError=false}={}){
 let serve;const calls=[];const src=fs.readFileSync('supabase/functions/admin-email-webhook/index.ts','utf8').replace(/^import .*\n/,'');
 vm.runInNewContext(transformSync(src,{loader:'ts',format:'cjs'}).code,{Request,Response,crypto:webcrypto,TextEncoder,Uint8Array,atob,Date,JSON,createClient:()=>({rpc:async(name,args)=>{calls.push({name,args});return {error:dbError?{}:null,data:true};}}),Deno:{env:{get:k=>k==='RESEND_WEBHOOK_SECRET'&&configured?secret:undefined},serve:h=>serve=h}});
 const send=(payload,{bad=false,old=false,tamper=false}={})=>{const raw=JSON.stringify(payload),stamp=String(Math.floor(Date.now()/1000)-(old?600:0)),id='msg_test',sig=createHmac('sha256',bad?'wrong':key).update(id+'.'+stamp+'.'+raw).digest('base64');return serve(new Request('https://example.test',{method:'POST',headers:{'svix-id':id,'svix-timestamp':stamp,'svix-signature':'v1,'+sig},body:raw+(tamper?' ':'')}));};
 return {send,calls};
}
const sample=type=>({type,created_at:new Date().toISOString(),data:{email_id:provider,to:['Staff@example.test'],tags:{truckload_welcome_attempt:attempt}}});
test('verified delivery and bounce events, signature time checks, unrelated mail ignored and retryable DB errors',async()=>{
 const h=harness();assert.equal((await h.send(sample('email.delivered'))).status,200);assert.equal(h.calls[0].args.p_status,'delivered');assert.equal(h.calls[0].args.p_email,'staff@example.test');assert.equal(h.calls[0].args.p_attempt,attempt);
 assert.equal((await h.send(sample('email.bounced'))).status,200);assert.equal(h.calls[1].args.p_status,'bounced');
 for(const mode of [{bad:true},{old:true},{tamper:true}])assert.equal((await h.send(sample('email.delivered'),mode)).status,401);
 assert.equal((await h.send({...sample('email.delivered'),data:{email_id:provider,to:['other@example.test']}})).status,200);assert.equal(h.calls.length,2);
 assert.equal((await harness({configured:false}).send(sample('email.sent'))).status,503);assert.equal((await harness({dbError:true}).send(sample('email.sent'))).status,503);
});
