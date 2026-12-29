import { createClient } from 'npm:@supabase/supabase-js@2.119.0';
const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Content-Type':'application/json','Cache-Control':'no-store'};
const reply=(status:number,body:object)=>new Response(JSON.stringify(body),{status,headers});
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
  const email=user.email?.toLowerCase()||'',owner=email==='truckload464@gmail.com';
  const scopes=['analytics','customer_records','documents','support_read','support_reply'];
  let permissions:string[]=owner?[...scopes,'owner']:[];
  if(!owner){
   const membership=await db.from('admin_team_members').select('role,permissions').eq('user_id',user.id).eq('email',email).maybeSingle();
   if(membership.error||!membership.data)return reply(403,{error:'Administrator access required'});
   permissions=Array.isArray(membership.data.permissions)?membership.data.permissions.filter((p:string)=>scopes.includes(p)):[];
   if(!permissions.length)return reply(403,{error:'Administrator access required'});
  }
  const allowed=(scope:string)=>owner||permissions.includes(scope);
  const body=await req.json();
  if(!body||typeof body.action!=='string')return reply(400,{error:'Invalid action'});
  if(body.action==='access')return reply(200,{owner,permissions,email});
  const required:Record<string,string>={metrics:'analytics',overview:'customer_records',customer_workspace:'customer_records',customer_documents:'documents',customer_document:'documents',support:'support_read',activity:'owner',list:'owner',manage_customer:'owner',team_list:'owner',team_save:'owner',team_revoke:'owner'};
  const scope=body.action==='review'?(body.kind==='support'?'support_reply':'owner'):(Object.hasOwn(required,body.action)?required[body.action]:undefined);
  if(!scope)return reply(400,{error:'Unknown action'});
  if(!allowed(scope)||(scope==='documents'&&!allowed('customer_records'))||(scope==='support_reply'&&!allowed('support_read')))return reply(403,{error:'Permission denied'});
  if(body.action==='team_list'){
   const {data,error}=await db.from('admin_team_members').select('user_id,email,role,permissions,updated_at').order('email');
   return error?reply(503,{error:'Team unavailable'}):reply(200,{members:data||[]});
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
   const {data,error}=await db.rpc('admin_team_change',{p_actor:user.id,p_email:target,p_action:grant?'save':'revoke',p_role:role,p_permissions:selected,p_reason:reason});
   if(error)return reply(503,{error:'Could not update team'});
   return data?reply(200,{saved:true}):reply(409,{error:'Use an existing verified Truckload account, or refresh the team list.'});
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
   const {data,error:err,count}=await db.from(table).select('*',{count:'exact'}).order('created_at',{ascending:body.action==='support'}).order('id').range(offset,offset+49);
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

