import {createClient} from '@supabase/supabase-js';
import {customerWorkspace} from './admin-workspace.js';
const $=id=>document.getElementById(id),config=window.TRUCKLOAD_CLOUD;
const client=createClient(config.url,config.publishableKey,{auth:{persistSession:false,detectSessionInUrl:false}});
let administratorEmail="",busy=false,offset=0,total=0,driverOffset=0,driverTotal=0,supportOffset=0,supportTotal=0,activityOffset=0,activityTotal=0;
let access={owner:false,permissions:[]};
const can=scope=>access.owner||access.permissions.includes(scope);
function controls(){document.querySelectorAll('button,input,textarea,select').forEach(e=>e.disabled=busy||e.dataset.workspaceDisabled==='true');for(const [prefix,start,count] of [['admin',offset,total],['drivers',driverOffset,driverTotal],['support',supportOffset,supportTotal],['activity',activityOffset,activityTotal]]){$(prefix+'Previous').disabled=busy||start===0;$(prefix+'Next').disabled=busy||start+50>=count;}}
function loading(on,label='Loading…'){$('adminLoadingText').textContent=label;$('adminLoading').hidden=!on;$('adminPanel').setAttribute('aria-busy',String(on));$('adminAuth').setAttribute('aria-busy',String(on));}
async function run(action,label='Loading…'){if(busy)return;busy=true;loading(true,label);controls();try{await action();}catch(e){$('adminStatus').textContent=e.message||'Request failed.';}finally{busy=false;loading(false);controls();}}
const loadLabels={access:'Checking access…',metrics:'Loading analytics…',overview:'Loading customers…',customer_workspace:'Loading customer records…',customer_documents:'Loading documents…',customer_document:'Opening document…',support:'Loading support inbox…',list:'Loading requests…',activity:'Loading activity…',team_list:'Loading team…',team_save:'Saving role and invitation…',team_notify:'Sending welcome email…',team_revoke:'Revoking access…',manage_customer:'Saving account changes…',review:'Saving reply…'};
async function call(body){if(busy)$('adminLoadingText').textContent=loadLabels[body.action]||'Working…';const {data,error}=await client.functions.invoke('admin-dashboard',{body});if([401,403].includes(error?.context?.status))clearPrivate();if(error?.context?.status===409&&body.action==='team_save')throw Error('Staff access could not be updated. Check the email or refresh the team list.');if(error||!data)throw Error('Dashboard request was not accepted. Check administrator access and refresh before retrying.');return data;}
const date=value=>value?new Date(value).toLocaleString():'Not yet';
const shortDate=value=>value?new Date(value).toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric'}):'—';
let currentPage='dashboard',activityRows=[],mailConfigured=false;
const pageNames={dashboard:'Overview',customers:'Customers',support:'Support inbox',requests:'Removal requests',team:'Team access',activity:'Activity history'};
function node(tag,text){const e=document.createElement(tag);e.textContent=text;return e;}
function group(cls,...items){const box=node('div','');box.className=cls;box.append(...items);return box;}
function badge(label,tone='neutral'){const x=node('span',label);x.className='pill '+tone;return x;}
function actionButton(label,fn,secondary=false){const b=node('button',label);b.type='button';b.onclick=fn;if(secondary)b.className='secondary';return b;}
function empty(label){const x=node('div',label);x.className='empty-state';return x;}
function setPage(page,scroll=true){
 if(page!==currentPage||page==='customers'&&scroll)closeCustomer();
 const nav=Array.from(document.querySelectorAll('[data-admin-nav]'));if(!nav.some(b=>b.dataset.adminNav===page&&!b.hidden))page='dashboard';
 currentPage=page;for(const b of nav){if(b.dataset.adminNav===page)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');}
 for(const section of document.querySelectorAll('[data-admin-page]')){section.hidden=section.dataset.adminPage!==page||!!(section.dataset.adminPermission&&!can(section.dataset.adminPermission));}
 if(scroll)window.scrollTo({top:0,behavior:'instant'});
}
function updateNavigation(){for(const button of document.querySelectorAll('[data-admin-nav]'))button.hidden=!!(button.dataset.navPermission&&!can(button.dataset.navPermission));for(const section of document.querySelectorAll('[data-admin-permission]:not([data-admin-page])'))section.hidden=!can(section.dataset.adminPermission);setPage(currentPage,false);const links=$('dashboardLinks');links.replaceChildren();if(!can('analytics')&&!can('customer_records'))for(const button of document.querySelectorAll('[data-admin-nav]'))if(!button.hidden&&button.dataset.adminNav!=='dashboard')links.append(actionButton(pageNames[button.dataset.adminNav]+' →',()=>setPage(button.dataset.adminNav),true));}
for(const b of document.querySelectorAll('[data-admin-nav]'))b.onclick=()=>{setPage(b.dataset.adminNav);if(b.dataset.adminNav==='team'&&access.owner)void run(team);};
$('teamRefresh').onclick=()=>run(team,'Updating email delivery…');
window.setInterval?.(()=>{if(access.owner&&currentPage==='team'&&!busy&&document.visibilityState!=='hidden')void run(team,'Updating email delivery…');},30000);
function summaryCard(label,value){return group('summary-item',node('span',label),node('strong',value==null?'—':Number(value).toLocaleString()));}
function metricCard(label,value,detail='',primary=false){const c=group('metric-card'+(primary?' primary':''),node('h3',label),node('strong',value==null?'—':Number(value).toLocaleString()));if(detail)c.append(node('p',detail));return c;}
function pageInfo(prefix,start,count){$(prefix+'Page').textContent=count? (start+1)+'–'+Math.min(start+50,count)+' of '+count:'0 records';}
function closeCustomer(){ $('customerDetailContent').replaceChildren();$('customerDetail').hidden=true;$('customerListView').hidden=false;}
$('customerBack').onclick=()=>{closeCustomer();window.scrollTo({top:0,behavior:'instant'});};
function mailLink(email,subject,body,label='Compose email'){const a=node('a',label);a.className='mail-action';a.href='mailto:'+encodeURIComponent(email)+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body);return a;}
const welcomeText=role=>'Welcome to Truckload!\n\nYou have been invited as a '+(roleNames[role]||'staff member')+' to the Truckload administration dashboard. Accept your verification invitation or sign in with your invited email and one-time code. No driver account is required. You will see only the sections assigned to your role. Please keep customer records confidential. We are glad to have you on the team!\n\nOpen the dashboard: https://lavender333.github.io/truckload/dist/admin.html\n\nTruckload · Know before you go.';
const deliveryText={sending:'Sending…',accepted:'Accepted by email provider',sent:'Sent',delivered:'Delivered',delayed:'Delivery delayed',bounced:'Bounced',complained:'Marked as spam',suppressed:'Suppressed',not_configured:'Sender not configured',failed:'Email not sent',not_sent:'Not emailed'};
const deliveryTone=s=>s==='delivered'?'positive':['bounced','failed','complained','suppressed'].includes(s)?'danger':['accepted','sent','delayed','sending','not_configured'].includes(s)?'warning':'neutral';
function addressDetails(r){
 const lines=[r.address_line1,r.address_line2,[r.address_city,r.address_region,r.address_postal_code].filter(Boolean).join(', '),r.address_country].filter(Boolean);
 if(!lines.length)return node('p','Mailing address: —');
 const details=node('details','');
 details.append(node('summary','Mailing address (unverified)'),...lines.map(line=>node('p',line)));
 return details;
}
function field(title,el){const label=node('label',title);label.appendChild(el);return label;}
const reviewStatus={received:'Received',in_review:'Under review',closed:'Closed'};
function reviewRow(r,kind){
 const row=node('article','');row.className='request';
 const title=kind==='support'?r.topic:r.scope==='account'?'Account deletion':'Backup removal';
 row.append(group('record-head',group('record-id',group('avatar',node('span',kind==='support'?'S':'R')),group('',node('h3',title),node('p',r.email))),badge(reviewStatus[r.status]||'Unknown',r.status==='closed'?'positive':r.status==='in_review'?'warning':'neutral')));
 const meta=node('p',shortDate(r.created_at));meta.className='muted';row.append(meta);
 if(kind==='support'){const message=node('p',r.message);message.className='review-message';row.append(message);if(r.email_delivery==='failed')row.append(badge('Forwarding failed','warning'));if(r.customer_update){const replyBox=group('support-reply',node('small','Last reply'),node('p',r.customer_update));row.append(replyBox);if(r.reply_email_delivery)row.append(badge(deliveryText[r.reply_email_delivery]||'Not emailed',r.reply_email_delivery==='accepted'?'positive':'neutral'));}}
 const detail=node('details','');detail.className='review-details';detail.append(node('summary',kind==='support'&&!can('support_reply')?'View details':'Review'));
 detail.append(node('p','Reference: '+r.id));
 if(kind==='support')detail.append(node('p','Email forwarding: '+r.email_delivery));
 if(kind==='support'&&!can('support_reply')){if(r.customer_update)detail.append(node('p','Customer update: '+r.customer_update));row.append(detail);return row;}
 const select=document.createElement('select');for(const [value,text] of Object.entries(reviewStatus)){const option=node('option',text);option.value=value;select.append(option);}select.value=kind==='support'&&r.status==='received'?'in_review':r.status;
 const owner=document.createElement('select');for(const [value,text] of [['','Unassigned'],...(administratorEmail?[[administratorEmail,administratorEmail]]:[])]){const option=node('option',text);option.value=value;owner.append(option);}owner.value=r.assigned_owner||'';
 const internal=document.createElement('textarea');internal.maxLength=4000;internal.value=r.internal_note||'';
 const note=document.createElement('textarea');note.maxLength=2000;note.value=(kind==='support'?r.customer_update:r.review_note)||'';
 const notify=document.createElement('input');notify.type='checkbox';notify.setAttribute('aria-label','Email a copy of this reply');notify.checked=kind==='support'&&mailConfigured;notify.disabled=!mailConfigured;notify.dataset.workspaceDisabled=String(!mailConfigured);
 const save=actionButton(kind==='support'?'Send reply':'Save review',()=>run(async()=>{if(note.value.trim().length<10)throw Error('Enter a review note of at least 10 characters.');const result=await call({action:'review',kind,id:r.id,revision:r.revision,status:select.value,note:note.value,owner:owner.value,internal:internal.value,notify:kind==='support'&&notify.checked});await load();$('adminStatus').textContent=kind==='support'?'Reply saved in app. '+(result.delivery==='accepted'?'Email accepted by sender.':result.delivery==='failed'?'Email failed; use Compose email.':'No email sent; use Compose email if needed.'):'Review saved.';}));
 detail.append(field('Status',select),field('Assigned owner',owner),field('Internal note (private)',internal),field('Customer update (min. 10 characters)',note),...(kind==='support'?[group('check-row',notify,node('span',mailConfigured?'Email a copy of this reply':'Automatic email is not configured')),...(r.customer_update?[mailLink(r.email,'Truckload support | Your reply',r.customer_update+'\n\nOpen Truckload: https://lavender333.github.io/truckload/dist/','Compose email')]:[])]:[node('p','Closing a request does not delete records.')]),save);row.append(detail);return row;
}
async function metrics(){
 $('adminMetrics').replaceChildren();$('metricRows').replaceChildren();$('metricUpdated').textContent='Loading metrics…';
 let data;try{data=await call({action:'metrics',days:Number($('metricDays').value)});}catch(error){$('metricUpdated').textContent='Metrics unavailable. Try Refresh dashboard.';throw error;}
 const cards=$('adminMetrics');cards.replaceChildren();
 for(const [label,value,detail] of [['Website visits',data.visits,can('customer_records')?'Consenting sessions':data.visitsToday+' today'],['Estimated visitors',data.visitors,'Distinct browsers'],['New registrations',data.registeredNew,can('customer_records')?'Verified accounts':data.registeredToday+' today'],[can('customer_records')?'Visits today':'Registered drivers',can('customer_records')?data.visitsToday:data.registeredTotal,can('customer_records')?data.registeredToday+' registrations today':'All-time']])cards.append(metricCard(label,value,detail,label==='Website visits'));
 const rows=$('metricRows');rows.replaceChildren();
 for(const day of data.daily.slice().reverse()){const tr=node('tr','');tr.append(node('th',day.date),node('td',String(day.visits)),node('td',String(day.registrations)));rows.append(tr);}
 const chart=$('metricChart');chart.replaceChildren();const days=data.daily.slice(-7),max=Math.max(1,...days.map(d=>Number(d.visits)||0));for(const day of days){const bar=node('div','');bar.className='chart-bar';bar.style.width=Math.max(0,Math.min(100,(Number(day.visits)||0)/max*100))+'%';chart.append(group('chart-row',node('span',String(day.date).slice(5)),group('chart-track',bar),node('span',String(day.visits))));}if(!days.length)chart.append(empty('No daily activity yet.'));
 $('metricUpdated').textContent='Visits · last '+days.length+' days';
 $('overviewUpdated').textContent='Updated '+date(data.checkedAt);
}
function customerRow(r){
 const row=node('article','');row.className='request customer-card';
 const disabled=r.disabled===true,archived=r.status==='archived';
 const name=r.display_name||r.email||'Customer',initials=(name.includes('@')?name.split('@')[0].slice(0,2):name.split(/\s+/).slice(0,2).map(p=>p[0]).join('')).toUpperCase();
 row.append(group('record-head',group('record-id',group('avatar',node('span',initials)),group('',node('h3',name),...(r.display_name?[node('p',r.email)]:[]))),group('record-badges',badge(archived?'Archived':'Active',archived?'neutral':'positive'),...(disabled?[badge('Sign-in disabled','danger')]:[]))));
 row.append(group('record-meta',group('',node('small','Joined'),node('strong',shortDate(r.created_at))),group('',node('small','Last sign-in'),node('strong',shortDate(r.last_sign_in_at)))));
 const details=node('details','');details.className='account-details';details.append(node('summary','Account details'),node('p','Sign-in: '+(disabled?'Disabled':'Enabled')),node('p','Created: '+date(r.created_at)),node('p','Last sign-in: '+date(r.last_sign_in_at)),node('p','Latest backup: '+date(r.saved_at)),...(archived&&r.archived_at?[node('p','Archived: '+date(r.archived_at))]:[]),...(r.phone?[node('p','Phone (unverified): '+r.phone)]:[]),addressDetails(r));
 if(!r.id){row.append(details);return row;}
 const view=actionButton('View records →',()=>run(async()=>{
  const data=await call({action:'customer_workspace',id:r.id,documentOffset:0});
  const profile=group('customer-detail-heading',group('record-id',group('avatar',node('span',initials)),group('',node('h1',r.display_name||'Customer records'),node('p',r.email))),group('record-badges',badge(archived?'Archived':'Active',archived?'neutral':'positive')));
  $('customerDetailContent').replaceChildren(profile,customerWorkspace(r,data,{call,run,config}));$('customerListView').hidden=true;$('customerDetail').hidden=false;window.scrollTo({top:0,behavior:'instant'});
 }));
 const actions=group('record-actions',view);row.append(actions,details);
 if(!can('owner'))return row;
 const manage=node('details','');manage.className='manage-details';manage.append(node('summary','Manage account'));
 const reason=document.createElement('textarea');reason.maxLength=500;reason.placeholder='Required: explain why (10–500 characters)';
 manage.append(field('Reason for change (private)',reason));
 const edit=node('details','');edit.append(node('summary','Edit contact information'));
 const fields={},contactGrid=group('contact-grid');
 for(const [key,label,max] of [['first_name','First name',60],['last_name','Last name',60],['phone','Phone (unverified)',32],['address_line1','Street address',150],['address_line2','Apartment / suite',150],['address_city','City',100],['address_region','State / province',100],['address_postal_code','ZIP / postal code',32],['address_country','Country',100]]){
  const input=document.createElement('input');input.maxLength=max;input.value=r[key]||'';input.type=key==='phone'?'tel':'text';fields[key]=input;contactGrid.append(field(label,input));
 }
 async function change(operation,label){
  if(reason.value.trim().length<10)throw Error('Enter a reason of at least 10 characters for the account change.');
  const message=operation==='disable'?'This blocks sign-in and cloud profile/backup access, without deleting records.':operation==='enable'?'This restores sign-in. An archived profile remains archived.':operation==='archive'?'This marks the profile archived. Sign-in and saved records are unchanged.':operation==='reactivate'?'This makes the profile active. A disabled sign-in remains disabled.':'This saves the contact details without changing login credentials.';
  if(!confirm(label+' for '+r.email+'? '+message+' Apple subscriptions are not changed.'))return;
  const body={action:'manage_customer',id:r.id,operation,reason:reason.value.trim()};
  if(operation==='edit')body.fields=Object.fromEntries(Object.entries(fields).map(([key,input])=>[key,input.value.trim()]));
  await call(body);await overview();await activity();$('adminStatus').textContent='Account change saved: '+label+'.';
 }
 edit.append(contactGrid);
 const save=node('button','Save contact information');save.type='button';save.onclick=()=>run(()=>change('edit','Edit account'));edit.append(save);manage.append(edit);
 const controls=node('div','');controls.className='admin-controls';
 for(const [operation,label] of [[archived?'reactivate':'archive',archived?'Reactivate profile':'Archive account'],[disabled?'enable':'disable',disabled?'Restore sign-in':'Disable account']]){
  const button=node('button',label);button.type='button';button.onclick=()=>run(()=>change(operation,label));controls.append(button);
 }
 manage.append(controls,node('p','Account changes are logged. Records and subscriptions are retained.'));row.append(manage);return row;
}
async function overview(){
 closeCustomer();
 const data=await call({action:'overview',search:$('driverSearch').value.trim(),offset:driverOffset});driverTotal=data.driverTotal;
 const accountCards=$('adminAccountMetrics');accountCards.replaceChildren(metricCard('Registered drivers',data.driverCount,'',true),metricCard('Active profiles',data.activeDrivers??data.driverCount),metricCard('Archived',data.archivedDrivers??0),metricCard('Disabled sign-ins',data.disabledDrivers??0));
 const counts=$('adminCounts');counts.replaceChildren(summaryCard('Cloud backups',data.backupCount),summaryCard('New in 30 days',data.newDrivers),...(data.pendingRequests===undefined?[]:[summaryCard('Open removals',data.pendingRequests)]),...(data.pendingSupport===undefined?[]:[summaryCard('Open support',data.pendingSupport)]));
 $('adminHealth').replaceChildren(summaryCard('Email-code failures (24h)',data.health.emailFailures24h),summaryCard('Backup failures (24h)',data.health.backupFailures24h),...(data.health.supportEmailFailures===undefined?[]:[summaryCard('Support forwarding failures',data.health.supportEmailFailures)]));
 $('overviewUpdated').textContent='Updated '+date(data.checkedAt);
 $('driverCount').textContent=driverTotal+' matching account'+(driverTotal===1?'':'s');pageInfo('drivers',driverOffset,driverTotal);
 const list=$('adminDrivers');list.replaceChildren(...(data.drivers.length?data.drivers.map(customerRow):[empty('No matching customers.')]));
}
async function requests(){const data=await call({action:'list',offset});total=data.total;$('requestCount').textContent=total+' requests';pageInfo('admin',offset,total);const list=$('adminRequests');list.replaceChildren(...(data.requests.length?data.requests.map(r=>reviewRow(r,'removal')):[empty('No requests on this page.')]));}
async function support(){const data=await call({action:'support',offset:supportOffset,search:$('supportSearch').value.trim(),status:$('supportStatusFilter').value||'all'});supportTotal=data.total;$('supportCount').textContent=supportTotal+' messages';pageInfo('support',supportOffset,supportTotal);const list=$('adminSupport');list.replaceChildren(...(data.rows.length?data.rows.map(r=>reviewRow(r,'support')):[empty('No support messages on this page.')]));}
const auditActions={customer_workspace:'Viewed customer records',customer_documents:'Viewed document list',customer_document:'Opened document preview',view:'Viewed customer',disable:'Disabled sign-in',enable:'Restored sign-in',archive:'Archived account',reactivate:'Reactivated account',edit:'Updated contact information',save:'Granted or updated team access',revoke:'Revoked team access',invite:'Invited staff member',accept_invite:'Accepted staff invitation',revoke_invite:'Revoked pending invitation'};
function activityTitle(r){const d=r.details||{};return r.kind==='customer_account'||r.kind==='admin_team'?(auditActions[d.action]||(d.action?String(d.action).replaceAll('_',' '):'Account activity')):r.kind==='support'?'Reviewed support message':r.kind==='removal'?'Reviewed removal request':'Administrator activity';}
function renderActivity(){const list=$('adminActivity'),q=$('activitySearch').value.trim().toLowerCase(),kind=$('activityKind').value;const matches=activityRows.filter(r=>(kind==='all'||kind===r.kind)&&[activityTitle(r),r.actor_email,r.item_id,r.created_at,...Object.values(r.details||{})].join(' ').toLowerCase().includes(q));
 $('activityCount').textContent=activityTotal+' recorded events'+(q||kind!=='all'?' · '+matches.length+' matches on this page':'');
 list.replaceChildren();if(!matches.length){list.append(empty('No matching activity on this page.'));return;}
 for(const r of matches){const d=r.details||{},row=node('article','');row.className='activity-entry';
  const label=r.kind==='admin_team'?'Team':r.kind==='customer_account'?'Customer':r.kind==='support'?'Support':r.kind==='removal'?'Removal':'Other';
  const info=group('',node('h3',activityTitle(r)));const actor=node('p',r.actor_email||'Administrator');actor.className='actor';info.append(actor);if(d.email)info.append(node('p',d.email));
  const detail=node('details','');detail.className='activity-details';detail.append(node('summary','Details'),node('p','Reference: '+r.item_id),node('p','Date: '+date(r.created_at)));
  for(const [key,text] of [['reason','Reason'],['role','Role'],['assigned_owner','Assigned to'],['customer_update','Customer update'],['internal_note','Internal note']])if(d[key])detail.append(node('p',text+': '+d[key]));if(Array.isArray(d.permissions))detail.append(node('p','Permissions: '+d.permissions.map(p=>scopeNames[p]||p).join(', ')));
  info.append(detail);const state=d.status||'recorded',tone=['completed','viewed','closed'].includes(state)?'positive':['failed'].includes(state)?'danger':['requested','in_review'].includes(state)?'warning':'neutral';
  const when=group('activity-time',group('',node('div',shortDate(r.created_at)),node('div',r.created_at?new Date(r.created_at).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'}):'')),badge(reviewStatus[state]||state.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase()),tone));row.append(group('avatar',node('span',label[0])),info,when);list.append(row);
 }
}
async function activity(){const data=await call({action:'activity',offset:activityOffset});activityTotal=data.total;activityRows=data.rows;pageInfo('activity',activityOffset,activityTotal);renderActivity();}
$('activitySearch').oninput=renderActivity;$('activityKind').onchange=renderActivity;
async function outages(){
 const list=$('adminOutages');list.textContent='Checking provider incident feed…';
 try{const response=await fetch('https://status.supabase.com/api/v2/incidents.json',{signal:AbortSignal.timeout(8000)});if(!response.ok)throw Error();const data=await response.json();list.replaceChildren();for(const r of data.incidents.slice(0,5)){const p=node('p',r.name+' · '+r.status+' · '+date(r.updated_at));list.append(p);}if(!data.incidents.length)list.textContent='No incidents listed by the provider.';}
 catch{list.textContent='Provider incident feed unavailable. Open the Supabase status page for current information.';}
}
const presets={analyst:['analytics'],support:['support_read','support_reply'],records_reviewer:['customer_records'],document_reviewer:['customer_records','documents'],operations:['analytics','customer_records','documents','support_read','support_reply']};
const roleNames={analyst:'Analytics analyst',support:'Support specialist',records_reviewer:'Records reviewer',document_reviewer:'Document reviewer',operations:'Operations manager',custom:'Custom permissions'};
const scopeNames={analytics:'Analytics',customer_records:'Customer records',documents:'Documents',support_read:'Read support',support_reply:'Reply to support'};
const teamInputs=()=>Array.from(document.querySelectorAll('[name="teamPermission"]'));
function syncTeamRole(){const role=$('teamRole').value;for(const input of teamInputs()){if(role!=='custom')input.checked=presets[role].includes(input.value);input.dataset.workspaceDisabled=String(role!=='custom');input.disabled=busy||role!=='custom';}}
function resetTeam(){$('teamForm').reset();$('teamEmail').readOnly=false;syncTeamRole();}
$('teamRole').onchange=syncTeamRole;
$('teamAdd').onclick=()=>{resetTeam();$('teamEditorTitle').textContent='Add staff';$('teamEditor').hidden=false;$('teamEmail').focus();};
$('teamReset').onclick=()=>{resetTeam();$('teamEditor').hidden=true;};
$('teamForm').onsubmit=e=>{e.preventDefault();run(async()=>{
 const email=$('teamEmail').value.trim(),role=$('teamRole').value,permissions=teamInputs().filter(x=>x.checked).map(x=>x.value),reason=$('teamReason').value.trim();
 if(reason.length<10||!permissions.length)throw Error('Choose permissions and enter a reason of at least 10 characters.');
 if(permissions.includes('documents')&&!permissions.includes('customer_records')||permissions.includes('support_reply')&&!permissions.includes('support_read'))throw Error('Documents require customer records; replies require support read access.');
 if(!confirm('Grant or update '+roleNames[role]+' access for '+email+'?'))return;
 const result=await call({action:'team_save',email,role,permissions,reason});resetTeam();$('teamEditor').hidden=true;await team();await activity();$('adminStatus').textContent='Team access saved. '+(result.delivery==='accepted'?(result.pending?'Invitation email accepted; waiting for verification.':'Welcome email accepted.'):['sent','delivered','delayed'].includes(result.delivery)?'Welcome email '+deliveryText[result.delivery].toLowerCase()+'.':result.skipped?'Welcome status: '+(deliveryText[result.delivery]||result.delivery)+'.':result.pending?'Invitation saved; check email status in Team.':result.delivery?'Check welcome email status in Team.':'');
});};
async function team(){
 const {members,trackingConfigured,mailProvider}=await call({action:'team_list'}),list=$('adminTeamList');list.replaceChildren();$('teamDeliveryNotice').hidden=trackingConfigured===true&&mailConfigured;$('teamDeliveryNotice').textContent=!mailConfigured?'Email sender setup required for branded welcomes.':!trackingConfigured?'Delivery tracking is not connected or temporarily unavailable.':mailProvider==='gmail'?'':'';
 const ownerRow=group('request team-member',group('record-id',group('avatar',node('span','O')),group('',node('h3',administratorEmail||'Owner'),node('p','Full access'))),badge('Owner','positive'));list.append(ownerRow);
 if(!members.length)list.append(empty('No additional staff.'));
 for(const member of members){
  const row=node('article','');row.className='request team-member';const info=node('div','');info.append(node('h3',member.email),node('p',roleNames[member.role]||member.role),node('p',member.permissions.map(p=>scopeNames[p]||p).join(' · ')));
  const actions=node('div','');actions.className='admin-controls';
  const edit=node('button','Edit access');edit.onclick=()=>{$('teamEditorTitle').textContent='Edit access';$('teamEditor').hidden=false;$('teamEmail').value=member.email;$('teamEmail').readOnly=true;$('teamRole').value=member.role;for(const input of teamInputs())input.checked=member.permissions.includes(input.value);$('teamReason').value='';syncTeamRole();$('teamRole').focus();$('teamForm').scrollIntoView({block:'nearest'});};
  const revoke=node('button','Revoke');revoke.onclick=()=>run(async()=>{const reason=prompt('Reason for revoking access for '+member.email+' (10–500 characters)');if(reason===null)return;if(reason.trim().length<10||reason.length>500)throw Error('Enter a reason of 10–500 characters.');if(!confirm('Revoke administrator access for '+member.email+'? Their customer account will remain active.'))return;await call({action:'team_revoke',email:member.email,reason:reason.trim()});await team();await activity();$('adminStatus').textContent='Staff access revoked.';});
  const delivery=member.welcome_delivery||'not_sent';info.append(group('team-badges',member.pending?badge('Pending verification','warning'):badge('Active','positive'),badge(deliveryText[delivery]||'Not emailed',deliveryTone(delivery))));
  const dates=group('team-dates',group('',node('small','Last account sign-in'),node('strong',date(member.last_sign_in_at))),group('',node('small','Email sent'),node('strong',date(member.welcome_sent_at))));if(member.welcome_delivered_at)dates.append(group('',node('small','Delivered'),node('strong',date(member.welcome_delivered_at))));if(member.welcome_event_at&&delivery!=='delivered')dates.append(group('',node('small','Delivery updated'),node('strong',date(member.welcome_event_at))));info.append(dates);
  if(member.welcome_provider==='gmail'&&['sent','accepted'].includes(delivery))info.append(node('small','Sent through Gmail · awaiting delivery confirmation or bounce'));
  if(member.welcome_provider==='auth'&&delivery==='accepted')info.append(node('small','Auth email accepted · delivery confirmation unavailable'));
  if(['bounced','suppressed','complained'].includes(delivery))info.append(node('small','Check the email address before sending again.'));
  if(!member.pending&&delivery!=='delivered')actions.append(mailLink(member.email,'Welcome to the Truckload team',welcomeText(member.role),'Compose welcome'));
  const resend=actionButton(delivery==='not_sent'?'Send welcome email':'Resend welcome email',()=>{if(!confirm('Send a new welcome email to '+member.email+'?'))return;return run(async()=>{const result=await call({action:'team_notify',email:member.email});await team();$('adminStatus').textContent=result.cooldown?'Please wait one minute before resending.':result.blocked?'Sending blocked by the provider status. Verify the address first.':['accepted','sent','delivered','delayed'].includes(result.delivery)?'Welcome email submitted. Check the delivery status.':'Email not sent. Check the sending service and retry.';});},true);if(['complained','suppressed'].includes(delivery)){resend.disabled=true;resend.dataset.workspaceDisabled='true';}actions.append(resend);actions.append(edit,revoke);row.append(info,actions);list.append(row);
 }
}
async function load(){
 const next=await call({action:'access'});
 if(access.owner!==next.owner||access.permissions.join(',')!==next.permissions.join(',')){for(const id of privateIds)$(id).replaceChildren();activityRows=[];$('teamEditor').hidden=true;resetTeam();}
 access=next;mailConfigured=next.emailConfigured===true;
 updateNavigation();$('adminRole').textContent=access.owner?'Owner':'Staff';
 if(can('analytics'))try{await metrics();}catch(error){if(!can('analytics'))throw error;}
 if(can('customer_records'))await overview();
 if(can('owner')){await requests();await team();await activity();}
 if(can('support_read'))await support();
 $('adminPanel').hidden=false;$('adminAuth').hidden=true;$('adminSession').hidden=false;
}
$('adminSend').onsubmit=e=>{e.preventDefault();run(async()=>{const {error}=await client.auth.signInWithOtp({email:$('adminEmail').value.trim(),options:{shouldCreateUser:false}});if(error)throw Error('Could not send a code. Check your invited email address or ask the owner to resend the invitation.');$('adminVerify').hidden=false;$('adminStatus').textContent='Check your email for the code.';},'Sending email code…');};
$('adminVerify').onsubmit=e=>{e.preventDefault();run(async()=>{const {data,error}=await client.auth.verifyOtp({email:$('adminEmail').value.trim(),token:$('adminCode').value.trim(),type:'email'});$('adminCode').value='';if(error||!data.user?.email)throw Error('Code could not be verified.');await completeAdmin(data.user);},'Verifying sign-in…');};
$('adminRefresh').onclick=()=>run(async()=>{await load();if(can('customer_records'))void outages();$('adminStatus').textContent='Dashboard refreshed.';});
$('metricDays').onchange=()=>run(metrics);
$('supportLookup').onsubmit=e=>{e.preventDefault();run(async()=>{supportOffset=0;await support();});};
$('supportStatusFilter').onchange=()=>run(async()=>{supportOffset=0;await support();});
$('driverLookup').onsubmit=e=>{e.preventDefault();run(async()=>{driverOffset=0;await overview();});};
for(const direction of ['Previous','Next']){const delta=direction==='Next'?50:-50;
 $('admin'+direction).onclick=()=>run(async()=>{offset=Math.max(0,offset+delta);await requests();});
 $('drivers'+direction).onclick=()=>run(async()=>{driverOffset=Math.max(0,driverOffset+delta);await overview();});
 $('support'+direction).onclick=()=>run(async()=>{supportOffset=Math.max(0,supportOffset+delta);await support();});
 $('activity'+direction).onclick=()=>run(async()=>{activityOffset=Math.max(0,activityOffset+delta);await activity();});
}
const privateIds=['customerDetailContent','dashboardLinks','overviewUpdated','driverCount','requestCount','activityCount','supportCount','driversPage','supportPage','adminPage','activityPage','metricChart','adminTeamList','adminMetrics','adminAccountMetrics','metricRows','metricUpdated','adminRequests','adminCounts','adminDrivers','adminHealth','adminSupport','adminActivity','adminOutages'];
function clearPrivate(){administratorEmail='';access={owner:false,permissions:[]};activityRows=[];currentPage='dashboard';mailConfigured=false;closeCustomer();$('supportSearch').value='';$('supportStatusFilter').value='all';$('adminSession').hidden=true;$('teamEditor').hidden=true;$('activitySearch').value='';$('activityKind').value='all';$('adminRole').textContent='';for(const id of privateIds)$(id).replaceChildren();resetTeam();for(const section of document.querySelectorAll('[data-admin-permission]'))section.hidden=true;$('adminPanel').hidden=true;$('adminAuth').hidden=false;offset=driverOffset=supportOffset=activityOffset=0;$('driverSearch').value='';}
$('adminSignOut').onclick=()=>run(async()=>{clearPrivate();const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;$('adminStatus').textContent='Signed out.';});
async function completeAdmin(user){administratorEmail=user.email;try{await load();if(can('customer_records'))void outages();$('adminStatus').textContent='';}catch(error){await client.auth.signOut({scope:'local'});clearPrivate();throw error;}}
async function acceptInvitation(){
 const loc=window.location;if(!loc)return;
 const hash=new URLSearchParams(loc.hash.slice(1)),query=new URLSearchParams(loc.search);
 const hashInvite=['invite','magiclink'].includes(hash.get('type'))&&hash.get('access_token')&&hash.get('refresh_token');
 const tokenInvite=['invite','magiclink'].includes(query.get('type'))&&query.get('token_hash');
 if(!hashInvite&&!tokenInvite)return;
 window.history.replaceState(null,'',loc.pathname);
 await run(async()=>{const result=hashInvite?await client.auth.setSession({access_token:hash.get('access_token'),refresh_token:hash.get('refresh_token')}):await client.auth.verifyOtp({type:query.get('type'),token_hash:query.get('token_hash')});if(result.error||!result.data?.user?.email)throw Error('Invitation expired or unavailable. Enter your invited email to request a new code.');await completeAdmin(result.data.user);});
}
controls();
syncTeamRole();
loading(false);
void acceptInvitation();
