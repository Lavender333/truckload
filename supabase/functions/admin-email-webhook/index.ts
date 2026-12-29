import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
const events:Record<string,string>={'email.sent':'sent','email.delivered':'delivered','email.delivery_delayed':'delayed','email.bounced':'bounced','email.complained':'complained','email.suppressed':'suppressed','email.failed':'failed'};
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const response=(status:number)=>new Response(status===200?'ok':'Request not accepted',{status,headers:{'Cache-Control':'no-store','Content-Type':'text/plain'}});
const bytes=(s:string)=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function valid(req:Request,raw:string,secret:string){
 // Svix signs the unmodified payload, message ID and seconds timestamp.
 const id=req.headers.get('svix-id')||'',stamp=req.headers.get('svix-timestamp')||'',signatures=req.headers.get('svix-signature')||'';
 if(!secret.startsWith('whsec_')||!id||id.length>256||!/^\d{1,12}$/.test(stamp)||Math.abs(Date.now()/1000-Number(stamp))>300||!signatures||signatures.length>2048)return false;
 try{
  const key=await crypto.subtle.importKey('raw',bytes(secret.slice(6)),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const message=new TextEncoder().encode(id+'.'+stamp+'.'+raw);
  for(const signature of signatures.split(' ')){if(!signature.startsWith('v1,'))continue;try{if(await crypto.subtle.verify('HMAC',key,bytes(signature.slice(3)),message))return true;}catch{}}
 }catch{}
 return false;
}
Deno.serve(async(req:Request)=>{
 if(req.method!=='POST')return response(405);
 const secret=Deno.env.get('RESEND_WEBHOOK_SECRET');
 if(!secret)return response(503);
 if(Number(req.headers.get('content-length')||0)>131072)return response(413);
 const raw=await req.text();
 if(raw.length>131072)return response(413);
 if(!await valid(req,raw,secret))return response(401);
 try{
  const event=JSON.parse(raw),d=event?.data,status=Object.hasOwn(events,event?.type)?events[event.type]:null;
  const attempt=d?.tags?.truckload_welcome_attempt;
  // Unrelated emails sent from the same provider account are not tracked or stored.
  if(!status||!uuid(attempt))return response(200);
  if(!uuid(d.email_id)||!Array.isArray(d.to)||d.to.length!==1||typeof d.to[0]!=='string'||d.to[0].length>254||typeof event.created_at!=='string'||!Number.isFinite(Date.parse(event.created_at)))return response(400);
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const result=await db.rpc('admin_welcome_event',{p_attempt:attempt,p_email:d.to[0].trim().toLowerCase(),p_provider_id:d.email_id,p_status:status,p_event_at:event.created_at});
  // Return a retryable error for database failures. Mismatches are ignored without creating any rows.
  return response(result.error?503:200);
 }catch{return response(400);}
});
