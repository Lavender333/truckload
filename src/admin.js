import {createClient} from '@supabase/supabase-js';
const $=id=>document.getElementById(id),config=window.TRUCKLOAD_CLOUD;
const client=createClient(config.url,config.publishableKey,{auth:{persistSession:false,detectSessionInUrl:false}});
let administratorEmail="",busy=false,offset=0,total=0,driverOffset=0,driverTotal=0,supportOffset=0,supportTotal=0,activityOffset=0,activityTotal=0;
function controls(){document.querySelectorAll('button,input,textarea,select').forEach(e=>e.disabled=busy);for(const [prefix,start,count] of [['admin',offset,total],['drivers',driverOffset,driverTotal],['support',supportOffset,supportTotal],['activity',activityOffset,activityTotal]]){$(prefix+'Previous').disabled=busy||start===0;$(prefix+'Next').disabled=busy||start+50>=count;}}
async function run(action){if(busy)return;busy=true;controls();try{await action();}catch(e){$('adminStatus').textContent=e.message||'Request failed.';}finally{busy=false;controls();}}
async function call(body){const {data,error}=await client.functions.invoke('admin-dashboard',{body});if([401,403].includes(error?.context?.status))clearPrivate();if(error||!data)throw Error('Dashboard request was not accepted. Check administrator access and refresh before retrying.');return data;}
const date=value=>value?new Date(value).toLocaleString():'Not yet';
function node(tag,text){const e=document.createElement(tag);e.textContent=text;return e;}
function addressDetails(r){
 const lines=[r.address_line1,r.address_line2,[r.address_city,r.address_region,r.address_postal_code].filter(Boolean).join(', '),r.address_country].filter(Boolean);
 if(!lines.length)return node('p','Mailing address: Not provided');
 const details=node('details','');
 details.append(node('summary','Mailing address (customer-provided, unverified)'),...lines.map(line=>node('p',line)));
 return details;
}
function field(title,el){const label=node('label',title);label.appendChild(el);return label;}
function reviewRow(r,kind){
 const row=document.createElement('article');row.className='request';
 row.append(node('h3',(kind==='support'?r.topic:r.scope==='account'?'Account deletion':'Backup removal')+' — '+r.email),node('p','Requested '+date(r.created_at)+' · Reference '+r.id));
 if(kind==='support')row.append(node('p',r.message),node('p','Email forwarding: '+r.email_delivery));
 const select=document.createElement('select');for(const [value,text] of [['received','Received'],['in_review','Under review'],['closed','Closed']]){const option=node('option',text);option.value=value;select.append(option);}select.value=r.status;
 const owner=document.createElement('select');for(const [value,text] of [['','Unassigned'],...(administratorEmail?[[administratorEmail,administratorEmail]]:[])]){const option=node('option',text);option.value=value;owner.append(option);}owner.value=r.assigned_owner||'';
 const internal=document.createElement('textarea');internal.maxLength=4000;internal.value=r.internal_note||'';
 const note=document.createElement('textarea');note.maxLength=2000;note.value=(kind==='support'?r.customer_update:r.review_note)||'';
 const save=node('button','Save review');save.onclick=()=>run(async()=>{if(note.value.trim().length<10)throw Error('Enter a review note of at least 10 characters.');await call({action:'review',kind,id:r.id,revision:r.revision,status:select.value,note:note.value,owner:owner.value,internal:internal.value});await load();$('adminStatus').textContent='Review saved. Customer update is available in the app; no email was sent and no data was deleted.';});
 row.append(field('Status',select),field('Assigned owner',owner),field('Internal notes — administrators only',internal),field('Update visible to customer (10–2000 characters)',note),save);return row;
}
async function metrics(){
 $('adminMetrics').replaceChildren();$('metricRows').replaceChildren();$('metricUpdated').textContent='Loading metrics…';
 let data;try{data=await call({action:'metrics',days:Number($('metricDays').value)});}catch(error){$('metricUpdated').textContent='Metrics unavailable. Try Refresh dashboard.';throw error;}
 const cards=$('adminMetrics');cards.replaceChildren();
 for(const [label,value,detail] of [['Website visits',data.visits,'Consenting sessions in selected period'],['Estimated visitors',data.visitors,'Distinct consenting browsers'],['Registered drivers',data.registeredTotal,'All verified accounts, excluding owner'],['New registrations',data.registeredNew,'First email verification in selected period'],['Visits today',data.visitsToday,'UTC day; consenting sessions'],['Registrations today',data.registeredToday,'UTC day; verified drivers']]){
  const card=node('div','');card.className='metric-card';card.append(node('h3',label),node('strong',Number(value).toLocaleString()),node('p',detail));cards.append(card);
 }
 const rows=$('metricRows');rows.replaceChildren();
 for(const day of data.daily.slice().reverse()){const tr=node('tr','');tr.append(node('th',day.date),node('td',String(day.visits)),node('td',String(day.registrations)));rows.append(tr);}
 $('metricUpdated').textContent='Updated '+date(data.checkedAt)+' · Last '+data.days+' calendar days (UTC)';
}
function customerRow(r){
 const row=node('article','');row.className='request';
 const disabled=r.disabled===true,archived=r.status==='archived';
 row.append(node('h3',r.display_name||r.email),...(r.display_name?[node('p',r.email)]:[]),...(r.phone?[node('p','Phone (unverified): '+r.phone)]:[]),addressDetails(r),node('p','Profile: '+(archived?'Archived':'Active')+(r.archived_at?' · since '+date(r.archived_at):'')),node('p','Sign-in: '+(disabled?'Disabled':'Enabled')),node('p','Created: '+date(r.created_at)),node('p','Last sign-in: '+date(r.last_sign_in_at)),node('p','Latest backup: '+date(r.saved_at)));
 if(!r.id)return row;
 const workspace=node('details','');workspace.append(node('summary','Saved trips, expenses & documents'));
 const content=node('div','');const view=node('button','Load customer records');view.type='button';
 view.onclick=()=>run(async()=>{
  const data=await call({action:'customer_workspace',id:r.id});content.replaceChildren();
  const labels={'sagi-profile':'Truck settings','sagi-trips':'Trips and loads','sagi-fuel':'Fuel and DEF','sagi-provider':'Fuel provider','truckload-business-budgets':'Business budgets','truckload-business-expenses':'Business expenses'};
  for(const rec of data.records||[]){
   const item=node('details','');item.append(node('summary',(labels[rec.record_key]||rec.record_key)+(Array.isArray(rec.value)?' ('+rec.value.length+')':'')+' · '+date(rec.updated_at)));
   const details=node('pre',JSON.stringify(rec.value,null,2));details.style.whiteSpace='pre-wrap';details.style.overflowWrap='anywhere';item.append(details);content.append(item);
  }
  content.append(node('h4','Original documents ('+(data.documentCount||0)+')'));
  for(const doc of data.documents||[]){
   const item=node('p',doc.name+' · '+date(doc.updated_at)+' ');const button=node('button','Prepare secure link');button.type='button';
   button.onclick=()=>run(async()=>{const result=await call({action:'customer_document',id:r.id,documentId:doc.id});const a=node('a','Open original (expires in 60 seconds)');a.href=result.url;a.target='_blank';a.rel='noopener noreferrer';item.append(a);button.disabled=true;});
   item.append(button);content.append(item);
  }
  if((data.documentCount||0)>100)content.append(node('p','Showing the latest 100 documents.'));
  if(!(data.records||[]).length)content.append(node('p','No synced trip records yet.'));
 });
 workspace.append(view,content);row.append(workspace);
 const manage=node('details','');manage.append(node('summary','Manage customer account'));
 const reason=document.createElement('textarea');reason.maxLength=500;reason.placeholder='Required: explain why (10–500 characters)';
 manage.append(node('p','Changes are recorded in the administrator audit log. Login email and subscription billing are not changed.'),field('Reason for change (administrator only)',reason));
 const edit=node('details','');edit.append(node('summary','Edit contact information'));
 const fields={};
 for(const [key,label,max] of [['first_name','First name',60],['last_name','Last name',60],['phone','Phone (unverified)',32],['address_line1','Street address',150],['address_line2','Apartment / suite',150],['address_city','City',100],['address_region','State / province',100],['address_postal_code','ZIP / postal code',32],['address_country','Country',100]]){
  const input=document.createElement('input');input.maxLength=max;input.value=r[key]||'';input.type=key==='phone'?'tel':'text';fields[key]=input;edit.append(field(label,input));
 }
 async function change(operation,label){
  if(reason.value.trim().length<10)throw Error('Enter a reason of at least 10 characters for the account change.');
  const message=operation==='disable'?'This blocks sign-in and cloud profile/backup access, without deleting records.':operation==='enable'?'This restores sign-in. An archived profile remains archived.':operation==='archive'?'This marks the profile archived. Sign-in and saved records are unchanged.':operation==='reactivate'?'This makes the profile active. A disabled sign-in remains disabled.':'This saves the contact details without changing login credentials.';
  if(!confirm(label+' for '+r.email+'? '+message+' Apple subscriptions are not changed.'))return;
  const body={action:'manage_customer',id:r.id,operation,reason:reason.value.trim()};
  if(operation==='edit')body.fields=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
  await call(body);await overview();await activity();$('adminStatus').textContent='Account change saved: '+label+'.';
 }
 const save=node('button','Save contact information');save.type='button';save.onclick=()=>run(()=>change('edit','Edit account'));edit.append(save);manage.append(edit);
 const controls=node('div','');controls.className='admin-controls';
 for(const [operation,label] of [[archived?'reactivate':'archive',archived?'Reactivate profile':'Archive account'],[disabled?'enable':'disable',disabled?'Restore sign-in':'Disable account']]){
  const button=node('button',label);button.type='button';button.onclick=()=>run(()=>change(operation,label));controls.append(button);
 }
 manage.append(controls,node('p','Archive retains records; the customer may reactivate their profile. Disable separately blocks sign-in. Neither action deletes data or cancels subscriptions.'));row.append(manage);return row;
}
async function overview(){
 const data=await call({action:'overview',search:$('driverSearch').value.trim(),offset:driverOffset});driverTotal=data.driverTotal;
 const accountCards=$('adminAccountMetrics');accountCards.replaceChildren();
 for(const [label,value,detail] of [['Total registered',data.driverCount,'Verified customer accounts'],['Active registrations',data.activeDrivers??data.driverCount,'Active profiles (regardless of sign-in restriction)'],['Archived accounts',data.archivedDrivers??0,'Retained, not permanently deleted'],['Disabled sign-ins',data.disabledDrivers??0,'May overlap with archived accounts']]){
  const card=node('div','');card.className='metric-card';card.append(node('h3',label),node('strong',Number(value).toLocaleString()),node('p',detail));accountCards.append(card);
 }
 $('adminCounts').textContent=data.backupCount+' accounts with backups · '+data.newDrivers+' new accounts in 30 days · '+data.pendingRequests+' pending removal requests · '+data.pendingSupport+' open support messages';
 $('adminHealth').textContent='Last checked '+date(data.checkedAt)+'. Last 24 hours: '+data.health.emailFailures24h+' reported email-code request failures; '+data.health.backupFailures24h+' reported backup failures. '+data.health.supportEmailFailures+' support email forwards failed (messages remain in the inbox).';
 const list=$('adminDrivers');list.replaceChildren(node('p',driverTotal+' matching accounts'));
 for(const r of data.drivers)list.append(customerRow(r));
}
async function requests(){const data=await call({action:'list',offset});total=data.total;const list=$('adminRequests');list.replaceChildren();if(!data.requests.length)list.textContent='No requests on this page.';for(const r of data.requests)list.append(reviewRow(r,'removal'));}
async function support(){const data=await call({action:'support',offset:supportOffset});supportTotal=data.total;const list=$('adminSupport');list.replaceChildren();if(!data.rows.length)list.textContent='No support messages on this page.';for(const r of data.rows)list.append(reviewRow(r,'support'));}
async function activity(){const data=await call({action:'activity',offset:activityOffset});activityTotal=data.total;const list=$('adminActivity');list.replaceChildren();if(!data.rows.length)list.textContent='No administrator changes recorded yet.';for(const r of data.rows){const row=node('article','');row.className='request';row.append(node('h3',r.actor_email+' · '+date(r.created_at)));if(r.kind==='customer_account'){row.append(node('p','Customer account '+r.item_id+' · '+r.details.action+' · '+r.details.status),node('p','Reason: '+r.details.reason));}else{row.append(node('p',r.kind+' '+r.item_id+' · '+r.details.status),node('p','Assigned to: '+(r.details.assigned_owner||'Unassigned')),node('p','Customer update: '+r.details.customer_update),node('p','Internal note: '+r.details.internal_note));}list.append(row);}}

async function outages(){
 const list=$('adminOutages');list.textContent='Checking provider incident feed…';
 try{const response=await fetch('https://status.supabase.com/api/v2/incidents.json',{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error();const data=await response.json();list.replaceChildren();for(const r of data.incidents.slice(0,5)){const p=node('p',r.name+' · '+r.status+' · '+date(r.updated_at));list.append(p);}if(!data.incidents.length)list.textContent='No incidents listed by the provider.';}
 catch{list.textContent='Provider incident feed unavailable. Open the Supabase status page for current information.';}
}
async function load(){try{await metrics();}catch{}await overview();await requests();await support();await activity();$('adminPanel').hidden=false;$('adminAuth').hidden=true;}
$('adminSend').onsubmit=e=>{e.preventDefault();run(async()=>{const {error}=await client.auth.signInWithOtp({email:$('adminEmail').value.trim(),options:{shouldCreateUser:false}});if(error)throw Error('Could not send a code. Use an existing administrator account.');$('adminVerify').hidden=false;$('adminStatus').textContent='Check your email for the code.';});};
$('adminVerify').onsubmit=e=>{e.preventDefault();run(async()=>{const {data,error}=await client.auth.verifyOtp({email:$('adminEmail').value.trim(),token:$('adminCode').value.trim(),type:'email'});$('adminCode').value='';if(error||!data.user?.email)throw Error('Code could not be verified.');administratorEmail=data.user.email;try{await load();void outages();$('adminStatus').textContent='Signed in to administration.';}catch(error){await client.auth.signOut({scope:'local'});clearPrivate();throw error;}});};
$('adminRefresh').onclick=()=>run(async()=>{await load();void outages();$('adminStatus').textContent='Dashboard refreshed.';});
$('metricDays').onchange=()=>run(metrics);
$('driverLookup').onsubmit=e=>{e.preventDefault();run(async()=>{driverOffset=0;await overview();});};
for(const direction of ['Previous','Next']){const delta=direction==='Next'?50:-50;
 $('admin'+direction).onclick=()=>run(async()=>{offset=Math.max(0,offset+delta);await requests();});
 $('drivers'+direction).onclick=()=>run(async()=>{driverOffset=Math.max(0,driverOffset+delta);await overview();});
 $('support'+direction).onclick=()=>run(async()=>{supportOffset=Math.max(0,supportOffset+delta);await support();});
 $('activity'+direction).onclick=()=>run(async()=>{activityOffset=Math.max(0,activityOffset+delta);await activity();});
}
function clearPrivate(){administratorEmail='';for(const id of ['adminMetrics','adminAccountMetrics','metricRows','metricUpdated','adminRequests','adminCounts','adminDrivers','adminHealth','adminSupport','adminActivity','adminOutages'])$(id).replaceChildren();$('adminPanel').hidden=true;$('adminAuth').hidden=false;offset=driverOffset=supportOffset=activityOffset=0;$('driverSearch').value='';}
$('adminSignOut').onclick=()=>run(async()=>{clearPrivate();const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;$('adminStatus').textContent='Signed out.';});
controls();

