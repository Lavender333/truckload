import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers});
const emailRoles:Record<string,string>={analyst:'Analytics Analyst',support:'Support Specialist',records_reviewer:'Records Reviewer',document_reviewer:'Document Reviewer',operations:'Operations Manager',custom:'Custom permissions'};
const adminUrl='https://lavender333.github.io/truckload/dist/admin.html',driverUrl='https://lavender333.github.io/truckload/dist/';
const gmailReady=()=>!!((Deno.env.get('TRUCKLOAD_GMAIL_SECRET')||'').length>=32&&/^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(Deno.env.get('TRUCKLOAD_GMAIL_URL')||''));
const selectedProvider=()=>Deno.env.get('TRUCKLOAD_MAIL_PROVIDER')||'gmail';
const mailProvider=()=>selectedProvider()==='gmail'?(gmailReady()?'gmail':'auth'):selectedProvider()==='resend'&&Deno.env.get('RESEND_API_KEY')&&Deno.env.get('TRUCKLOAD_EMAIL_FROM')?'resend':'auth';
const emailReady=()=>mailProvider()!=='auth';
async function gmailBridge(payload:object){
 if(!gmailReady())return {ok:false};
 try{
  const ts=Date.now(),body=JSON.stringify(payload),encoder=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',encoder.encode(Deno.env.get('TRUCKLOAD_GMAIL_SECRET')!),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  const signature=Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,encoder.encode(ts+'.'+body))),x=>x.toString(16).padStart(2,'0')).join('');
  const res=await fetch(Deno.env.get('TRUCKLOAD_GMAIL_URL')!,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({ts,payload:body,signature}),signal:AbortSignal.timeout(20000)});
  if(!res.ok)return {ok:false};const result=await res.json();return result&&typeof result==='object'?result:{ok:false};
 }catch{return {ok:false};}
}
async function gmailRefresh(db:any){
 if(mailProvider()!=='gmail')return false;
 const {data,error}=await db.rpc('admin_gmail_welcome_pending');
 if(error||!Array.isArray(data))return false;
 const result=await gmailBridge(data.length?{action:'status',attempts:data}:{action:'health'});
 if(!result.ok)return false;
 const allowed=new Map(data.map(a=>[a.id,a]));
 for(const event of Array.isArray(result.events)?result.events:[]){
  const a:any=allowed.get(event.id);
  if(!a||a.email!==event.email||a.provider_id!==event.provider_id||!['bounced','delayed','delivered'].includes(event.status)||!Number.isFinite(Date.parse(event.event_at)))continue;
  const r=await db.rpc('admin_gmail_welcome_event',{p_attempt:a.id,p_email:a.email,p_provider_id:a.provider_id,p_status:event.status,p_event_at:event.event_at});if(r.error)return false;
 }
 return !result.partial;
}
const htmlEscape=(x:string)=>x.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]||c));
// A provider receipt records acceptance; only signed delivery events confirm delivery.
async function sendMail(to:string,subject:string,heading:string,paragraph:string,url:string,button:string,key:string,attempt?:string):Promise<{status:string,id:string|null}>{
 if(!emailReady())return {status:'not_configured',id:null};
 if(typeof to!=='string'||to.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))return {status:'failed',id:null};
 const text=heading+'\n\n'+paragraph+'\n\n'+button+': '+url+'\n\nTruckload · Know before you go.';
 const html='<div style="display:none;max-height:0;overflow:hidden;opacity:0">'+htmlEscape(subject)+'</div><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f4f7;font-family:Arial,sans-serif;color:#172536"><tr><td align="center" style="padding:28px 12px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border:1px solid #dbe2e9;border-radius:16px;overflow:hidden"><tr><td style="background:#142635;padding:25px 28px;border-bottom:4px solid #f8b940;color:white"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#f8b940;color:#142635;border-radius:10px;padding:10px 13px;font-size:22px;font-weight:bold">◆</td><td style="padding-left:13px;font-size:26px;font-weight:bold">Truckload<br><span style="font-size:12px;font-weight:normal;color:#c6d0dc">Know before you go.</span></td></tr></table></td></tr><tr><td style="padding:30px 28px"><h1 style="font-size:26px;line-height:1.2;margin:0 0 18px;color:#142635">'+htmlEscape(heading)+'</h1><p style="font-size:16px;line-height:1.7;white-space:pre-wrap;margin:0 0 25px">'+htmlEscape(paragraph)+'</p><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:#f8b940;border-radius:9px"><a href="'+htmlEscape(url)+'" style="display:inline-block;color:#142635;padding:15px 24px;font-weight:bold;text-decoration:none;font-size:16px">'+htmlEscape(button)+'</a></td></tr></table><p style="font-size:13px;color:#596b7a;margin:24px 0 0;line-height:1.6">Need help? Reply to this email to contact Truckload.</p></td></tr><tr><td style="background:#f7f9fb;border-top:1px solid #e1e6ed;padding:18px 28px;font-size:12px;color:#596b7a;line-height:1.6">Truckload · Know before you go.</td></tr></table></td></tr></table>';
 if(mailProvider()==='gmail'){
  const result=await gmailBridge({action:'send',key,to,subject,text,html});
  return {status:result.ok?'sent':'failed',id:typeof result.id==='string'?result.id:null};
 }
 try{const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+Deno.env.get('RESEND_API_KEY'),'Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify({from:Deno.env.get('TRUCKLOAD_EMAIL_FROM'),to:[to],subject,text,html,reply_to:'truckload464@gmail.com',...(attempt?{tags:[{name:'truckload_welcome_attempt',value:attempt}]}:{})})});if(!response.ok)return {status:'failed',id:null};const result=await response.json().catch(()=>({}));return {status:'accepted',id:typeof result.id==='string'?result.id:null};}catch{return {status:'failed',id:null};}
}
async function staffWelcome(db:any,target:string,resend=false){
 const started=await db.rpc('admin_welcome_begin',{p_email:target,p_resend:resend});
 if(started.error||!started.data)return {delivery:'failed'};
 const m=started.data;
 if(!m.attempt_id)return m;
 const attempt=m.attempt_id,provider=mailProvider();
 let delivery='failed',providerId=null,identity=m.user_id||null;
 try{
  if(!m.pending){
   const verified=await db.auth.admin.getUserById(m.user_id);
   if(!verified.error&&verified.data?.user?.email_confirmed_at&&verified.data.user.email?.toLowerCase()===m.email&&!verified.data.user.is_anonymous&&!(verified.data.user.banned_until&&Date.parse(verified.data.user.banned_until)>Date.now())){
    const result=await sendMail(m.email,'Welcome to the Truckload team','Welcome to Truckload!','Your assigned role: '+(emailRoles[m.role]||'Staff')+'.\n\nYou can use your existing Truckload account email and request a one-time sign-in code from the admin dashboard. You do not need to register again. Your saved trips and expenses stay unchanged.\n\nYour access is limited to the sections assigned to you. Please keep customer information confidential. We are glad to have you on the team!',adminUrl,'Open admin dashboard','truckload-welcome-'+attempt,attempt);
    delivery=result.status;providerId=result.id;
   }
  }else{
   if(emailReady()){
    // A new invitation creates the Auth identity. A resend to an existing identity generates a fresh sign-in link.
    const {data,error}=await db.auth.admin.generateLink({type:identity?'magiclink':'invite',email:m.email,options:{redirectTo:adminUrl}});
    if(!error&&data?.user?.id&&data.user.email?.toLowerCase()===m.email&&(!identity||identity===data.user.id)){
     identity=data.user.id;
     const url=new URL(data.properties.action_link);
     if(url.protocol==='https:'&&url.origin===new URL(Deno.env.get('SUPABASE_URL')!).origin){
      const result=await sendMail(m.email,'Welcome to the Truckload team','Welcome to Truckload!','Your assigned role: '+(emailRoles[m.role]||'Staff')+'.\n\nAccept the invitation to verify your email and open your assigned admin dashboard. No driver account or password is required.\n\nYour access is limited to your assigned role. Please keep customer information confidential.',url.href,'Accept invitation','truckload-welcome-'+attempt,attempt);
      delivery=result.status;providerId=result.id;
     }
    }
   }else if(selectedProvider()==='auth'){
    const {data,error}=await db.auth.admin.inviteUserByEmail(m.email,{redirectTo:adminUrl,data:{truckload_invited:true,staff_role:emailRoles[m.role]||'Staff'}});
    if(!error&&data?.user?.id&&data.user.email?.toLowerCase()===m.email&&(!identity||identity===data.user.id)){identity=data.user.id;delivery='accepted';}
   }else delivery='not_configured';
   const recorded=await db.rpc('admin_invite_delivery',{p_email:m.email,p_invite:m.id,p_user:identity,p_delivery:delivery==='sent'?'accepted':delivery});
   if(recorded.error)delivery='failed';
  }
 }catch{delivery='failed';}
 const saved=await db.rpc('admin_welcome_finish',{p_attempt:attempt,p_status:delivery,p_provider:provider,p_provider_id:providerId});
 return {delivery:saved.error?'failed':saved.data||delivery};
}
Deno.serve(async(req:Request)=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers});
 if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
 const token=req.headers.get('Authorization')?.match(/^Bearer (.+)$/i)?.[1];
 if(!token)return reply(401,{error:'Sign in first'});
 try{
  const db=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,{auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error}=await db.auth.getUser(token);
  // Trusted Auth response, never client metadata. Email changes require confirmation.
  if(error||!user||user.is_anonymous||!user.email_confirmed_at||(user.banned_until&&Date.parse(user.banned_until)>Date.now()))return reply(401,{error:'Sign in again'});
  const body=await req.json();
  if(!body||typeof body.action!=='string')return reply(400,{error:'Invalid action'});
  const email=user.email?.toLowerCase()||'',owner=email==='truckload464@gmail.com';
  const scopes=['analytics','customer_records','documents','support_read','support_reply'];
  let permissions:string[]=owner?[...scopes,'owner']:[];
  if(!owner){
   let membership=await db.from('admin_team_members').select('role,permissions').eq('user_id',user.id).eq('email',email).maybeSingle();
   if(body.action==='access'&&!membership.error&&!membership.data){const claimed=await db.rpc('admin_invite_accept',{p_user:user.id,p_email:email});if(claimed.data===true&&!claimed.error)membership=await db.from('admin_team_members').select('role,permissions').eq('user_id',user.id).eq('email',email).maybeSingle();}
   if(membership.error||!membership.data)return reply(403,{error:'Administrator access required'});
   permissions=Array.isArray(membership.data.permissions)?membership.data.permissions.filter((p:string)=>scopes.includes(p)):[];
   if(!permissions.length)return reply(403,{error:'Administrator access required'});
  }
  const allowed=(scope:string)=>owner||permissions.includes(scope);
  if(body.action==='access')return reply(200,{owner,permissions,email,emailConfigured:emailReady()});
  const required:Record<string,string>={metrics:'analytics',overview:'customer_records',customer_workspace:'customer_records',customer_documents:'documents',customer_document:'documents',support:'support_read',activity:'owner',list:'owner',manage_customer:'owner',team_list:'owner',team_save:'owner',team_revoke:'owner',team_notify:'owner'};
  const scope=body.action==='review'?(body.kind==='support'?'support_reply':'owner'):(Object.hasOwn(required,body.action)?required[body.action]:undefined);
  if(!scope)return reply(400,{error:'Unknown action'});
  if(!allowed(scope)||(scope==='documents'&&!allowed('customer_records'))||(scope==='support_reply'&&!allowed('support_read')))return reply(403,{error:'Permission denied'});
  if(body.action==='team_list'){
   const trackingConfigured=mailProvider()==='gmail'?await gmailRefresh(db):!!Deno.env.get('RESEND_WEBHOOK_SECRET');
   const {data,error}=await db.rpc('admin_team_delivery_list');
   if(error)return reply(503,{error:'Team unavailable'});
   return reply(200,{members:data||[],trackingConfigured,mailProvider:mailProvider()});
  }
  if(body.action==='team_notify'){
   const target=typeof body.email==='string'?body.email.trim().toLowerCase():'';
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)||target.length>254)return reply(400,{error:'Invalid email'});
   return reply(200,await staffWelcome(db,target,true));
  }
  if(body.action==='team_save'||body.action==='team_revoke'){
   const target=typeof body.email==='string'?body.email.trim().toLowerCase():'',reason=typeof body.reason==='string'?body.reason.trim():'';
   const presets:Record<string,string[]>={analyst:['analytics'],support:['support_read','support_reply'],records_reviewer:['customer_records'],document_reviewer:['customer_records','documents'],operations:scopes};
   const role=typeof body.role==='string'?body.role:'custom',provided=body.permissions;
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)||target.length>254||target===email||reason.length<10||reason.length>500||/[\x00-\x1f\x7f]/.test(reason))return reply(400,{error:'Check email and reason'});
   const grant=body.action==='team_save';let selected:string[]=[];
   if(grant){
    if(role==='custom'){if(!Array.isArray(provided)||provided.length<1||provided.length>5||provided.some((p:unknown)=>typeof p!=='string'||!scopes.includes(p)))return reply(400,{error:'Check permissions'});selected=[...new Set(provided)] as string[];}
    else if(Object.hasOwn(presets,role))selected=presets[role];else return reply(400,{error:'Invalid role'});
    if((selected.includes('documents')&&!selected.includes('customer_records'))||(selected.includes('support_reply')&&!selected.includes('support_read')))return reply(400,{error:'Select required read permissions'});
   }
   const {data,error}=await db.rpc('admin_team_prepare',{p_actor:user.id,p_email:target,p_action:grant?'save':'revoke',p_role:role,p_permissions:selected,p_reason:reason});
   if(error)return reply(503,{error:'Could not update team'});
   if(!data||data==='denied')return reply(409,{error:'Staff access could not be updated. Check the address or refresh the team list.'});
   if(grant&&data==='pending')return reply(200,{saved:true,pending:true,...(await staffWelcome(db,target))});
   // Welcome is automatic for every active staff grant, even for an existing driver.
   // The saved delivery state avoids duplicate welcome emails on role edits.
   if(grant&&data==='active')return reply(200,{saved:true,...(await staffWelcome(db,target))});
   return reply(200,{saved:true});
  }
  if(['customer_workspace','customer_documents','customer_document'].includes(body.action)){
   const id=body.id;
   const paged=body.action==='customer_documents'||body.documentOffset!==undefined;
   const documentOffset=body.documentOffset??0,documentSearch=body.documentSearch??'',documentKind=body.documentKind??'all';
   if(paged&&(!Number.isSafeInteger(documentOffset)||documentOffset<0||documentOffset>2147483600||typeof documentSearch!=='string'||documentSearch.length>200||/[\x00-\x1f\x7f]/.test(documentSearch)||!['all','receipt','ratecon'].includes(documentKind)))return reply(400,{error:'Invalid document filter'});
   if(typeof id!=='string'||!/^[-0-9a-f]{36}$/i.test(id))return reply(400,{error:'Invalid customer'});
   const {data:target,error:targetError}=await db.auth.admin.getUserById(id);
   if(targetError||!target?.user||target.user.is_anonymous||!target.user.email_confirmed_at)return reply(404,{error:'Customer not found'});
   const audit=await db.from('admin_activity').insert({actor_id:user.id,item_id:id,kind:'customer_account',details:{action:body.action,status:'viewed',reason:'Administrator opened customer workspace'}});
   if(audit.error)return reply(503,{error:'Audit unavailable'});
   if(body.action==='customer_document'){
    const doc=body.documentId;
    if(typeof doc!=='string'||!/^[-0-9a-f]{36}$/i.test(doc))return reply(400,{error:'Invalid document'});
    const row=await db.from('driver_documents').select('id').eq('user_id',id).eq('id',doc).eq('deleted',false).maybeSingle();
    if(row.error||!row.data)return reply(404,{error:'Document not found'});
    const signed=await db.storage.from('truckload-driver-documents').createSignedUrl(id+'/'+doc,60);
    return signed.error?reply(503,{error:'Document unavailable'}):reply(200,{url:signed.data.signedUrl});
   }
   const pageSize=paged?25:100;
   const docsPromise=allowed('documents')?(()=>{
   let docsQuery=db.from('driver_documents').select('id,metadata,updated_at',{count:'exact'}).eq('user_id',id).eq('deleted',false);
   if(paged&&documentSearch.trim()){
    // PostgREST handles URL encoding; treat SQL LIKE wildcard characters literally.
    const pattern=documentSearch.trim().replace(/[\\%_*]/g,c=>'\\'+c);
    docsQuery=docsQuery.ilike('metadata->>name','%'+pattern+'%');
   }
   if(paged&&documentKind==='receipt')docsQuery=docsQuery.eq('metadata->>kind','receipt');
   if(paged&&documentKind==='ratecon')docsQuery=docsQuery.or('metadata->>kind.is.null,metadata->>kind.neq.receipt');
   docsQuery=docsQuery.order('updated_at',{ascending:false}).order('id',{ascending:true});
   return paged?docsQuery.range(documentOffset,documentOffset+pageSize-1):docsQuery.limit(pageSize);
   })():Promise.resolve({data:[],count:0,error:null});
   const [records,docs]=await Promise.all([
    body.action==='customer_documents'?Promise.resolve({data:[],error:null}):db.from('driver_sync_records').select('record_key,value,updated_at').eq('user_id',id),
    docsPromise
   ]);
   if(records.error||docs.error)return reply(503,{error:'Workspace unavailable'});
   return reply(200,{records:records.data,documents:docs.data.map(d=>({id:d.id,name:d.metadata?.name||'Document',type:d.metadata?.type,kind:d.metadata?.kind==='receipt'?'receipt':'ratecon',size:d.metadata?.size,created_at:d.metadata?.createdAt,updated_at:d.updated_at,vendor:d.metadata?.fields?.vendor,loadNumber:d.metadata?.fields?.loadNumber,state:d.metadata?.receiptState||d.metadata?.readStatus})),documentsAllowed:allowed('documents'),documentCount:docs.count,documentOffset:paged?documentOffset:0,pageSize});
  }
  if(body.action==='manage_customer'){
   const {id,operation,reason}=body;
   if(typeof id!=='string'||!/^[-0-9a-f]{36}$/i.test(id)||!['edit','archive','reactivate','disable','enable'].includes(operation)||typeof reason!=='string'||reason.trim().length<10||reason.trim().length>500)return reply(400,{error:'Check the account action and reason.'});
   if(id===user.id)return reply(403,{error:'The administrator account cannot be changed here.'});
   const {data:target,error:targetError}=await db.auth.admin.getUserById(id);
   const customer=target?.user;
   if(targetError||!customer)return reply(404,{error:'Customer not found'});
   if(customer.is_anonymous||!customer.email_confirmed_at||customer.email?.toLowerCase()==='truckload464@gmail.com')return reply(403,{error:'Only verified customer accounts can be managed here.'});
   if(operation==='edit'||operation==='archive'||operation==='reactivate'){
    const fields:Record<string,string>={};
    if(operation==='edit'){
     const limits:Record<string,number>={first_name:60,last_name:60,phone:32,address_line1:150,address_line2:150,address_city:100,address_region:100,address_postal_code:32,address_country:100};
     for(const [name,max] of Object.entries(limits)){
      const value=body.fields?.[name];
      if(typeof value!=='string'||value.trim().length>max||/[\x00-\x1f\x7f]/.test(value))return reply(400,{error:'Check contact fields.'});
      fields[name]=value.trim();
     }
     const phone=fields.phone;
     if(phone&&(!/^[+0-9(). -]+$/.test(phone)||phone.replace(/[^0-9]/g,'').length<7||phone.replace(/[^0-9]/g,'').length>15))return reply(400,{error:'Check the phone number.'});
    }
    const {data,error:err}=await db.rpc('admin_change_driver_profile',{p_actor:user.id,p_target:id,p_action:operation,p_fields:fields,p_reason:reason.trim()});
    if(err)return reply(503,{error:'Profile change could not be saved'});
    if(!data)return reply(409,{error:'Account changed. Refresh the dashboard.'});
    return reply(200,{saved:true});
   }
   // Audit the intent before the separate Auth API operation. Never change Auth
   // credentials, email, subscriptions or data; only the ban duration.
   const audit=(status:string)=>db.from('admin_activity').insert({actor_id:user.id,item_id:id,kind:'customer_account',details:{action:operation,status,reason:reason.trim()}});
   const {error:logError}=await audit('requested');
   if(logError)return reply(503,{error:'Account action not attempted: audit unavailable'});
   const {error:changeError}=await db.auth.admin.updateUserById(id,{ban_duration:operation==='disable'?'876000h':'none'});
   const {error:resultLogError}=await audit(changeError?'failed':'completed');
   if(changeError||resultLogError)return reply(503,{error:'Account action could not be confirmed. Refresh and review the audit log.'});
   return reply(200,{saved:true});
  }
  if(body.action==='review'){
   const kind=body.kind||'removal',owner=body.owner||'',internal=body.internal||'';
   if(!['removal','support'].includes(kind)||!['received','in_review','closed'].includes(body.status)||typeof body.note!=='string'||body.note.trim().length<10||body.note.length>2000||typeof owner!=='string'||!['','truckload464@gmail.com',email].includes(owner)||typeof internal!=='string'||internal.length>4000||!Number.isSafeInteger(body.revision)||!/^[-0-9a-f]{36}$/i.test(body.id))return reply(400,{error:'Check the review fields.'});
   const {data,error:err}=await db.rpc('review_operation',{p_actor:user.id,p_kind:kind,p_id:body.id,p_revision:body.revision,p_status:body.status,p_note:body.note.trim(),p_owner:owner,p_internal:internal});
   if(err)return reply(503,{error:'Review could not be saved'});
   if(!data)return reply(409,{error:'Request changed. Refresh before saving.'});
   if(kind==='support'&&body.notify===true){
    const updated=await db.from('support_messages').select('email,customer_update,revision').eq('id',body.id).eq('revision',body.revision+1).maybeSingle();
    if(updated.error||!updated.data)return reply(200,{saved:true,delivery:'failed'});
    const row=updated.data,result=await sendMail(row.email,'Truckload support | Your message has a reply','A reply from Truckload support',row.customer_update,driverUrl,'Open Truckload','truckload-support-'+body.id+'-'+row.revision),delivery=result.status==='sent'?'accepted':result.status;
    await db.from('support_messages').update({reply_email_delivery:delivery,reply_email_at:delivery==='accepted'?new Date().toISOString():null}).eq('id',body.id).eq('revision',row.revision);
    return reply(200,{saved:true,delivery});
   }
   if(kind==='support')await db.from('support_messages').update({reply_email_delivery:'not_sent',reply_email_at:null}).eq('id',body.id).eq('revision',body.revision+1);
   return reply(200,{saved:true});
  }
  const offset=Number.isSafeInteger(body.offset)&&body.offset>=0?body.offset:0;
  if(body.action==='metrics'){
   const {data,error:err}=await db.rpc('admin_metrics',{p_days:[7,30,90].includes(body.days)?body.days:30});
   return err?reply(503,{error:'Metrics unavailable'}):reply(200,data);
  }
  if(body.action==='overview'){
   const {data,error:err}=await db.rpc('admin_overview',{p_search:typeof body.search==='string'?body.search.slice(0,254):'',p_offset:offset});
   if(err)return reply(503,{error:'Overview unavailable'});
   if(!owner){delete data.pendingRequests;if(!allowed('support_read')){delete data.pendingSupport;if(data.health)delete data.health.supportEmailFailures;}}
   return reply(200,data);
  }
  if(body.action==='support'||body.action==='activity'){
   const table=body.action==='support'?'support_messages':'admin_activity';
   let query=db.from(table).select('*',{count:'exact'});
   if(body.action==='support'){const status=body.status??'all',search=typeof body.search==='string'?body.search.trim().slice(0,254):'';if(!['all','received','in_review','closed'].includes(status))return reply(400,{error:'Invalid filter'});if(status!=='all')query=query.eq('status',status);if(search)query=query.ilike('email','%'+search.replace(/[\\%_*]/g,c=>'\\'+c)+'%');}
   const {data,error:err,count}=await query.order('created_at',{ascending:false}).order('id').range(offset,offset+49);
   if(err)return reply(503,{error:'Records unavailable'});
   const rows=await Promise.all((data||[]).map(async r=>{
    if(!r.actor_id)return r;
    const {data:a}=await db.auth.admin.getUserById(r.actor_id);return {...r,actor_email:a.user?.email||r.actor_id};
   }));
   return reply(200,{rows,total:count||0});
  }
  if(body.action!=='list')return reply(400,{error:'Unknown action'});
  const [requests,backups]=await Promise.all([db.from('deletion_requests').select('*',{count:'exact'}).order('created_at',{ascending:true}).order('id').range(offset,offset+49),db.from('driver_backups').select('user_id',{count:'exact',head:true})]);

  if(requests.error||backups.error)return reply(503,{error:'Dashboard could not load'});
  const rows=await Promise.all((requests.data??[]).map(async r=>{
   const {data,error:err}=await db.auth.admin.getUserById(r.user_id);
   const staff=await db.from('request_staff').select('assigned_owner,internal_note').eq('request_id',r.id).maybeSingle();
   if(err||staff.error)throw err||staff.error;
   return {...r,...staff.data,email:data.user?.email??'Unavailable'};
  }));
  return reply(200,{requests:rows,total:requests.count??0,backupCount:backups.count??0,offset});
 }catch{return reply(503,{error:'Dashboard request failed'});}
});

