import { createClient } from '@supabase/supabase-js';
import { subscriptionPlans } from './subscription-plans.mjs';
(async () => {
const $ = id => document.getElementById(id);
const core = window.TruckloadBackup;
const config = window.TRUCKLOAD_CLOUD;
const status = $('cloudStatus');
const panel = $('cloudAccount');
let user = null, revision = null, busy = false, settingPassword = false, authMode = 'create', pendingEmail = '';
const configured = !!(config?.enabled && config.url && config.publishableKey);
const native = window.TruckloadNative;
const isNative = native?.isIOS === true;
const capabilities = isNative ? await native.capabilities() : {};
let emailExpanded = false;
authMode = 'email';
let external = config?.providerAvailability || {apple:false,google:false};
if(configured && typeof window.fetch==='function'){
 try{
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),4000);
  try{
   const response=await window.fetch(config.url+'/auth/v1/settings',{headers:{apikey:config.publishableKey},signal:controller.signal});
   if(response.ok){const settings=await response.json();external=settings.external||external;}
  }finally{clearTimeout(timeout);}
 }catch{}
}
// A native Apple client ID does not authorize browser OAuth. Enable web Apple separately only after configuring its Services ID and secret.
const webProviderEnabled = provider => external[provider]===true && (provider!=='apple'||config?.webAppleOAuthEnabled===true);
const appleEnabled = configured && capabilities.appleSignIn === true && external.apple === true;
const paidMode = config?.billingMode === 'Production';
const subscriptionEnabled = configured && capabilities.subscriptions === true && (capabilities.subscriptionSandboxOnly === true || paidMode);
let accessUntil=0, openingWorkspace=false;
function lockWorkspace(){accessUntil=0;window.TruckloadWorkspace?.showGate?.();}
async function applyPaidAccess(data,account){
 if(!paidMode)return;
 const expires=Math.min(data.verification?.expiresAtMs??0,data.verification?.validUntilMs??0);
 // Sandbox receipts may never unlock the shared production workspace.
 if(data.environment!=='Production'||data.active!==true||!['trial','subscribed'].includes(data.verification?.status)||!Number.isFinite(expires)||expires<=Date.now()||account.id!==user?.id){lockWorkspace();return;}
 accessUntil=expires;
 if(openingWorkspace)return;
 if(window.TruckloadWorkspace?.booted){window.TruckloadWorkspace.resume?.();return;}
 openingWorkspace=true;
 try{await window.TruckloadWorkspace?.open(client,account);}finally{openingWorkspace=false;}
 if(accessUntil<=Date.now())lockWorkspace();
}
const secureSession = isNative;
let storeReady = false;
let accountProfile=null,profileLoaded=false,nativeProfileName=null;
// The same optional form is used after verified registration and on returning sign-in.
const addressFields=[
 ['address_line1','profileAddressLine1',150,'Street address'],
 ['address_line2','profileAddressLine2',150,'Apartment / suite'],
 ['address_city','profileAddressCity',100,'City'],
 ['address_region','profileAddressRegion',100,'State / province'],
 ['address_postal_code','profileAddressPostal',32,'ZIP / postal code'],
 ['address_country','profileAddressCountry',100,'Country']
];
const profileFields=['display_name,status,archived_at,first_name,last_name,phone,contact_details_completed',...addressFields.map(([column])=>column)].join(',');
function readAddress(){
 const address={};
 for(const [column,id,max,label] of addressFields){
  const value=$(id).value.trim();
  if([...value].length>max||/[\u0000-\u001f\u007f-\u009f]/.test(value))throw Error(label+' must be plain text, up to '+max+' characters.');
  address[column]=value;
 }
 return address;
}
function fillProfile(data){
 $('profileFirstName').value=data?.first_name||'';$('profileLastName').value=data?.last_name||'';$('profilePhone').value=data?.phone||'';
 for(const [column,id] of addressFields)$(id).value=data?.[column]||'';
 const legacy=data?.display_name&&!data?.first_name&&!data?.last_name;
 $('legacyProfileName').hidden=!legacy;$('legacyProfileName').textContent=legacy?'Existing name: '+data.display_name:'';
}
const client = configured ? createClient(config.url, config.publishableKey, {
  auth: { persistSession: true, ...(secureSession ? {storage: native.storage, storageKey: 'truckload-native-auth-v1'} : { storageKey:'truckload-web-auth-v2', flowType:'pkce' }), detectSessionInUrl: !isNative, autoRefreshToken: true }
}) : null;
function render() {
  panel.querySelectorAll('button,input,select').forEach(el => { el.disabled = busy || !configured; });
  $('nativeWelcome').hidden = !isNative || emailExpanded;
  $('nativeAppleAuth').hidden = !appleEnabled;
  $('nativeEmailBack').hidden = !isNative || !emailExpanded;
  $('webAuthChoices').hidden = isNative && !emailExpanded;
  $('cloudChooseCreate').textContent=isNative?'Use email code':'Continue with email';
  if($('webSignInTitle'))$('webSignInTitle').hidden=isNative;
  if($('webSocial'))$('webSocial').hidden=isNative||(!webProviderEnabled('apple')&&!webProviderEnabled('google'));
  for(const provider of ['apple','google'])if($('webOAuth'+provider))$('webOAuth'+provider).hidden=!webProviderEnabled(provider);
  $('cloudAuthIntro').hidden = isNative && !emailExpanded;
  $('driverProfile').hidden = !user || settingPassword || !profileLoaded;
  const profileComplete=accountProfile?.contact_details_completed===true;
  $('profileSummary').textContent=profileComplete?'Contact information':'Finish your profile';
  $('profileIntro').textContent=profileComplete?'Update or remove your optional contact details.':'Your account is ready. Add contact information if you like, or skip for now.';
  $('saveProfileDetails').textContent=profileComplete?'Save changes':'Save & continue';
  $('skipProfileDetails').hidden=profileComplete;
  $('profileArchive').hidden = accountProfile?.status==='archived';
  $('profileReactivate').hidden = accountProfile?.status!=='archived';
  $('profileArchive').disabled=$('profileReactivate').disabled=busy||!user||!profileLoaded;
  $('profileStatus').hidden=accountProfile?.status!=='archived';
  $('profileStatus').textContent = accountProfile?.status==='archived'?'Account archived — your records are retained.':'';
  $('nativeSubscription').hidden = (!subscriptionEnabled && !paidMode) || !user || settingPassword;
  $('nativeRestore').hidden = $('nativeManage').hidden = !isNative;
  $('nativeRestore').disabled = busy || !subscriptionEnabled || !user;
  $('nativeManage').disabled = busy || !subscriptionEnabled || !user;
  $('nativePlans').querySelectorAll('button').forEach(el => {el.disabled = busy || !storeReady;});
  $('cloudSignedIn').hidden = !user || settingPassword;
  $('cloudSetPassword').hidden = !settingPassword;
  $('cloudAuthForms').hidden = !!user || settingPassword;
  $('cloudPasswordLogin').hidden = authMode !== 'signin' || (isNative && !emailExpanded);
  $('cloudCodeFlow').hidden = authMode === 'signin' || (isNative && !emailExpanded);
  $('cloudSendCode').hidden = !!pendingEmail;
  $('cloudVerifyCode').hidden = !pendingEmail;
  $('cloudChooseCreate').setAttribute('aria-pressed',String(authMode==='create'||authMode==='email'));
  $('cloudChooseSignIn').setAttribute('aria-pressed',String(authMode==='signin'));
  $('cloudAuthIntro').textContent=authMode==='create'||authMode==='email'?'Enter your email to receive a sign-in code. We’ll create your account if you’re new.':authMode==='reset'?'Get an email code to reset your password.':'Sign in to access your Truckload account.';
  const name=[accountProfile?.first_name,accountProfile?.last_name].filter(Boolean).join(' ');
  $('cloudIdentity').textContent = user ? name||user.email||'Apple account' : '';
  $('accountEmail').hidden=!user||!name||!user.email;
  $('accountEmail').textContent=user?.email||'';
  $('cloudDeletion').hidden = !user || settingPassword;
  if (!user || settingPassword) { $('cloudDeletion').open = false; $('cloudRequestConfirm').checked = false; $('cloudDeletionStatus').textContent = ''; }
  $('cloudRequestConfirm').disabled = busy || !configured || !user || settingPassword;
  $('cloudRequestAccount').disabled = busy || !configured || !user || settingPassword;
}
async function run(action) {
  if (busy || !client) return;
  busy = true; document.body?.classList?.add('cloud-working'); render();
  try { await action(); } catch (error) { status.textContent = error.message || 'Could not complete the request. Try again.'; }
  finally { busy = false; document.body?.classList?.remove('cloud-working'); render(); }
}
async function currentUser() {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) throw Error('Please sign in again.');
  if (!user || data.user.id !== user.id) throw Error('Account changed. Sign in again before continuing.');
  return data.user;
}
// Provider metadata is only a suggested display name; it never grants access.
function providerNames(account,nativeName){
 const m=account.user_metadata||{};
 const clean=v=>typeof v==='string'?v.trim().replace(/[\u0000-\u001f\u007f-\u009f]/g,'').slice(0,60):'';
 let first=clean(nativeName?.firstName||m.given_name||m.first_name),last=clean(nativeName?.lastName||m.family_name||m.last_name);
 const full=typeof (m.full_name||m.name)==='string'?(m.full_name||m.name).trim().replace(/[\u0000-\u001f\u007f-\u009f]/g,'').slice(0,120):'';
 if(!first&&!last&&full.split(/\s+/).length===2)[first,last]=full.split(/\s+/).map(clean);
 return {first_name:first,last_name:last,display_name:[first,last].filter(Boolean).join(' ')||full};
}
function renderProfilePrompt(){
 const prompt=$('finishProfilePrompt');if(prompt)prompt.hidden=!profileLoaded||accountProfile?.contact_details_completed===true||!!(accountProfile?.first_name&&accountProfile?.last_name);
}
async function refreshProfile(){
 const account=await currentUser();
 const {data,error}=await client.from('driver_profiles').select(profileFields).eq('user_id',account.id).maybeSingle();
 if(error)throw Error('Profile status could not be loaded.');
 accountProfile=data;profileLoaded=true;
 const suggested=providerNames(account,nativeProfileName);nativeProfileName=null;
 if(!data){
  // Auth holds the verified email. A profile row is linked to that immutable user ID.
  try{await saveProfile({...suggested,contact_details_completed:!!(suggested.first_name&&suggested.last_name)});}catch{/* another device might have created the profile; the next refresh will reconcile */}
 }else if(!data.contact_details_completed&&!data.first_name&&!data.last_name&&!data.display_name&&suggested.display_name){
  try{await saveProfile({...suggested,contact_details_completed:!!(suggested.first_name&&suggested.last_name)});}catch{}
 }
 fillProfile(accountProfile);$('profileAddressDetails').open=false;$('profileDetails').open=false;
 if($('profileEmail'))$('profileEmail').value=account.email||'';
 renderProfilePrompt();
}
async function saveProfile(changes){
  const account=await currentUser();
  if(!profileLoaded)throw Error('Refresh your account before saving.');
  const query=accountProfile?client.from('driver_profiles').update(changes).eq('user_id',account.id)
    :client.from('driver_profiles').insert({user_id:account.id,...changes});
  const {data,error}=await query.select(profileFields).single();
  if(error||!data)throw Error('Profile changes were not saved. Please try again.');
  accountProfile=data;fillProfile(data);renderProfilePrompt();
  window.refreshTruckloadRegistrationCount?.();
}
$('profileNameForm').onsubmit=event=>{event.preventDefault();run(async()=>{
 const first=$('profileFirstName').value.trim(),last=$('profileLastName').value.trim(),phone=$('profilePhone').value.trim();
 if(first.length>60||last.length>60)throw Error('Names must be 60 characters or fewer.');
 if(phone&&(!/^[+0-9(). -]+$/.test(phone)||phone.length>32||phone.replace(/[^0-9]/g,'').length<7||phone.replace(/[^0-9]/g,'').length>15))throw Error('Enter a valid phone number or leave it blank.');
 // Keep a historical unsplit name if the customer only adds an address.
 const legacy=accountProfile?.display_name&&!accountProfile?.first_name&&!accountProfile?.last_name;
 const displayName=[first,last].filter(Boolean).join(' ').slice(0,120)||(legacy?accountProfile.display_name:'');
 await saveProfile({first_name:first,last_name:last,display_name:displayName,phone,...readAddress(),contact_details_completed:true});
 $('profileAddressDetails').open=false;$('profileDetails').open=false;status.textContent='Contact information saved.';
});};
$('skipProfileDetails').onclick=()=>run(async()=>{await saveProfile({contact_details_completed:true});$('profileAddressDetails').open=false;$('profileDetails').open=false;status.textContent='Profile skipped. You can add your contact information later.';});
$('profileArchive').onclick=()=>run(async()=>{
  if(!confirm('Archive your Truckload account? Your contact details and saved account information will be retained. This is not permanent deletion and does not cancel an Apple subscription.'))return;
  await saveProfile({status:'archived'});status.textContent='Account archived. Your information is retained. You can reactivate or request permanent deletion.';
});
$('profileReactivate').onclick=()=>run(async()=>{await saveProfile({status:'active'});status.textContent='Account reactivated.';});
async function refreshBackup() {
  const { data, error } = await client.from('driver_backups').select('revision,saved_at').eq('user_id', user.id).maybeSingle();
  if (error) { revision = null; throw Error('Could not check the cloud backup. Please refresh its status before saving.'); }
  revision = data?.revision || 0;
  $('cloudBackupInfo').textContent = data ? 'Latest backup: ' + new Date(data.saved_at).toLocaleString() : 'No cloud backup saved yet.';
}
async function getBackup() {
  const account = await currentUser();
  const { data, error } = await client.from('driver_backups').select('payload,revision').eq('user_id', account.id).maybeSingle();
  if (error) { reportFailure('backup_failed'); throw Error('Could not load the cloud backup. Try again.'); }
  if (!data) throw Error('No cloud backup is available.');
  core.validate(data.payload);
  return data.payload;
}
function download(payload) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }));
  const a = document.createElement('a'); a.href = url; a.download = 'truckload-cloud-backup.json';
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 10000);
}
function chooseAuth(mode){
 if(busy||(isNative&&!emailExpanded))return;authMode=mode;pendingEmail='';$('cloudCode').value='';$('cloudLoginPassword').value='';$('cloudAuthMode').value=mode;
 status.textContent='';render();
}
$('nativeContinueEmail').onclick=()=>{
 if(busy||!isNative)return;
 emailExpanded=true;authMode='email';$('cloudAuthMode').value='email';status.textContent='';render();$('cloudEmail').focus();
};
$('nativeEmailBack').onclick=()=>{
 if(busy||!isNative)return;
 emailExpanded=false;authMode='email';pendingEmail='';$('cloudLoginPassword').value='';$('cloudCode').value='';$('cloudCodeDestination').textContent='';status.textContent='';render();$('nativeContinueEmail').focus();
};
$('cloudChooseCreate').onclick=()=>chooseAuth('email');
$('cloudChooseSignIn').onclick=()=>chooseAuth('signin');
$('cloudForgotPassword').onclick=()=>{chooseAuth('reset');$('cloudEmail').value=$('cloudLoginEmail').value.trim();};
$('cloudChangeEmail').onclick=()=>{pendingEmail='';$('cloudCode').value='';status.textContent='Enter the email address you want to use.';render();};
async function sendCode(){
 const email=pendingEmail||$('cloudEmail').value.trim().toLowerCase();
 const {error}=await client.auth.signInWithOtp({email,options:{shouldCreateUser:authMode==='create'||authMode==='email'}});
 if(error){reportFailure('email_request_failed');throw Error(error.status===429?'Please wait a minute before requesting another code.':(!error.status||error.name==='AuthRetryableFetchError')?'The account service could not be reached. Check your connection or try again later. Your saved records remain protected.':error.status>=500?'The email service is temporarily unavailable. Please try again later.':'We could not send a verification code. Check your email address and try again.');}
 pendingEmail=email;$('cloudCodeDestination').textContent='Enter the code sent to '+email+'.';
 status.textContent='Check your inbox and spam folder. Codes expire after 10 minutes.';
}
$('cloudSendCode').onsubmit=event=>{event.preventDefault();run(sendCode);};
$('cloudResendCode').onclick=()=>run(sendCode);
$('cloudVerifyCode').onsubmit = event => {
  event.preventDefault(); const email = pendingEmail, token = $('cloudCode').value.trim();
  run(async () => {
    if(!email)throw Error('Request an email code first.');
    const { data, error } = await client.auth.verifyOtp({ email, token, type: 'email' });
    if (error || !data.user || data.user.is_anonymous) throw Error('That code could not be verified. Check the code or request a new one.');
    user = data.user; $('cloudCode').value = ''; $('cloudConsent').checked = false;
    if(authMode==='email'||(!isNative&&authMode==='create')){
      settingPassword=false;emailExpanded=false;$('cloudEmail').value='';native?.haptic('success');await signedIn('You’re signed in.');return;
    }
    settingPassword = true;
    status.textContent = 'Email verified. Choose your password to continue.';
  });
};
async function reportFailure(kind) {
 try { await client.functions.invoke('app-inbox',{body:{action:'event',kind}}); } catch {} // Best effort, no business data or credentials.
}
async function signedIn(message='Signed in. Loading your account.') {
 pendingEmail='';$('cloudConsent').checked=false;status.textContent=message;
 if($('supportEmail')){ $('supportEmail').value=user?.email||''; $('supportEmail').defaultValue=user?.email||''; $('supportEmail').readOnly=!!user?.email; if($('supportEmailLabel'))$('supportEmailLabel').hidden=!!user?.email; }
 if($('finishProfileAction'))$('finishProfileAction').onclick=()=>{if(typeof window.tab==='function')window.tab('account');$('profileDetails').open=true;$('profileFirstName').focus();};
 accountProfile=null;profileLoaded=false;fillProfile(null);$('profileAddressDetails').open=false;
 // A secondary backup/support outage must not make account creation look unsuccessful.
 const results=await Promise.allSettled([refreshProfile(),refreshBackup(),refreshRequests(),...((subscriptionEnabled||paidMode)?[refreshStore()]:[])]);
 if(!paidMode && window.TruckloadWorkspace) await window.TruckloadWorkspace.open(client,await currentUser());
 const failures=results.filter(r=>r.status==='rejected').map(r=>r.reason.message);
 status.textContent=failures.length?failures.join(' '):'';
 window.refreshTruckloadRegistrationCount?.();
}

$('cloudPasswordLogin').onsubmit=event=>{event.preventDefault();run(async()=>{
 const {data,error}=await client.auth.signInWithPassword({email:$('cloudLoginEmail').value.trim(),password:$('cloudLoginPassword').value});
 $('cloudLoginPassword').value='';
 if(error||!data.user||data.user.is_anonymous)throw Error('Could not sign in. Check your email and password, or use Set or reset password.');
 user=data.user;settingPassword=false;emailExpanded=false;await signedIn();
});};
$('cloudSetPassword').onsubmit=event=>{event.preventDefault();run(async()=>{
 const password=$('cloudNewPassword').value;
 if(password.length<12||password.length>128||password!==$('cloudConfirmPassword').value)throw Error('Use at least 12 characters and enter the same password twice.');
 const {error}=await client.auth.updateUser({password});
 if(error)throw Error('Password could not be saved. Choose another password or verify a fresh code.');
 $('cloudNewPassword').value='';$('cloudConfirmPassword').value='';settingPassword=false;await signedIn(authMode==='create'?'Your account is ready.':'Password saved. You are signed in.');
});};
$('cloudCancelPassword').onclick=()=>run(async()=>{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;user=null;settingPassword=false;pendingEmail='';$('cloudNewPassword').value='';$('cloudConfirmPassword').value='';status.textContent='Password setup cancelled. Verify a new code to try again.';});
$('cloudSignOut').onclick = () => run(async () => {
  await window.TruckloadWorkspace?.close();
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) throw error;
  if(paidMode)lockWorkspace();
  storeReady=false; $('nativePlans').replaceChildren(); $('nativeSubscriptionStatus').textContent='';
  accountProfile=null;profileLoaded=false;fillProfile(null);$('profileAddressDetails').open=false;$('profileDetails').open=false;
  if($('profileEmail'))$('profileEmail').value='';nativeProfileName=null;
  user = null; revision = null; settingPassword = false; pendingEmail='';authMode='email';emailExpanded=false;$('cloudEmail').value='';$('cloudCode').value=''; $('cloudSupportUpdates').replaceChildren(); $('cloudRequests').replaceChildren(); $('cloudConsent').checked = false;
  status.textContent = 'Signed out.';
  if(window.TruckloadWorkspace){window.TruckloadWorkspace.showGate();location.reload();}
});
$('cloudRefresh').onclick = () => run(async () => { await currentUser(); await refreshBackup(); status.textContent = 'Cloud backup status refreshed.'; });
$('cloudSave').onclick = () => run(async () => {
  const account = await currentUser();
  if (!$('cloudConsent').checked) throw Error('Confirm the backup contents and destination first.');
  if(window.TruckloadWorkspace)throw Error('Automatic sync is active. Use the sync status above.');
  core.assertOwner(localStorage, account.id);
  if (revision === null) throw Error('Refresh cloud backup status before saving.');
  const payload = core.capture(localStorage);
  if (!confirm('Save these device records to ' + account.email + '’s private cloud backup? This replaces your previous cloud backup. PDFs and photos are excluded.')) return;
  // Bind before sending so failure cannot accidentally allow another account to upload these records.
  localStorage.setItem(core.ownerKey, account.id);
  const values = { user_id: account.id, payload, consent_version: '2026-11-04' };
  const query = revision === 0 ? client.from('driver_backups').insert(values) :
    client.from('driver_backups').update(values).eq('user_id', account.id).eq('revision', revision);
  const { data, error } = await query.select('revision,saved_at').maybeSingle();
  if (error || !data) { reportFailure('backup_failed'); revision = null; throw Error('Backup was not confirmed. Another device may have changed it. Refresh status, check the latest backup, then retry.'); }
  revision = data.revision;
  $('cloudBackupInfo').textContent = 'Latest backup: ' + new Date(data.saved_at).toLocaleString();
  status.textContent = 'Cloud backup saved. Keep original PDFs and photos separately.';
});
$('cloudDownload').onclick = () => run(async () => { download(await getBackup()); status.textContent = 'Download prepared. Check Files/Downloads and keep it secure.'; });
$('cloudRestore').onclick = () => run(async () => {
  if(window.TruckloadWorkspace)throw Error('Existing backups are imported on first secure sign-in. Contact support to reconcile other records.');
  const payload = await getBackup();
  if (!confirm('Restore this cloud backup onto this device? This is available only when local records are empty. Documents are not restored.')) return;
  core.restoreEmpty(localStorage, payload, user.id);
  location.hash = 'account'; location.reload();
});
async function refreshRequests() {
 const support=await client.functions.invoke('app-inbox',{body:{action:'my-support'}});
 const updates=$('cloudSupportUpdates');updates.replaceChildren();
 if(support.error){updates.textContent='Support updates unavailable. Refresh request status to retry.';}
 for(const r of support.data?.rows||[]){const p=document.createElement('p');p.textContent=r.topic+' — '+r.status+(r.customer_update?' · '+r.customer_update:'');updates.appendChild(p);}
 const {data,error}=await client.from('deletion_requests').select('id,scope,status,created_at,review_note').order('created_at',{ascending:false}).limit(20);
 if(error)throw Error('Could not load removal requests. Try Refresh request status.');
 const list=$('cloudRequests');list.replaceChildren();
 if(!data.length){list.textContent='No removal requests submitted.';return;}
 for(const request of data){const row=document.createElement('p');row.textContent=(request.scope==='account'?'Account deletion':'Backup removal')+' — '+({received:'Received',in_review:'Under review',closed:'Closed'}[request.status]||request.status)+' · '+new Date(request.created_at).toLocaleDateString()+(request.review_note?' · '+request.review_note:'');list.appendChild(row);}
}
async function requestRemoval(scope) {
 await currentUser();
 if(scope==='account'&&!$('cloudRequestConfirm').checked)throw Error('Confirm that you want to request account deletion first.');
 if(!confirm('Submit a '+(scope==='account'?'account deletion':'backup removal')+' request for review? No data is erased now.'))return;
 const {data,error}=await client.functions.invoke('delete-account',{body:{confirm:'REQUEST DELETION',scope}});
 if(error||!data?.requested)throw Error('Request was not confirmed. Please try again.');
 status.textContent='Request received. Your records have not been deleted. You can check progress below.';
 $('cloudRequestConfirm').checked=false;
 await refreshRequests();
}
$('cloudRequestBackup').onclick=()=>run(()=>requestRemoval('backup'));
$('cloudRequestAccount').onclick=async()=>{if(busy)return;$('cloudDeletionStatus').textContent='';status.textContent='';await run(()=>requestRemoval('account'));$('cloudDeletionStatus').textContent=status.textContent;};
$('cloudRequestRefresh').onclick=()=>run(async()=>{await currentUser();await refreshRequests();status.textContent='Request status refreshed.';});
 if($('viewSupportReplies'))$('viewSupportReplies').onclick=()=>run(async()=>{await currentUser();$('accountSupport').open=true;$('cloudRequestHistory').open=true;$('cloudRequestHistory').scrollIntoView?.({block:'start'});await refreshRequests();status.textContent='Support replies refreshed.';});
// Apple authorizes identity through its native sheet; Supabase validates token and nonce.
$('nativeAppleSignIn').onclick = () => run(async () => {
  if (!appleEnabled) return;
  const result = await native.signIn();
  if (result.status === 'cancelled') return;
  if (result.status !== 'authorized' || !result.token || !result.nonce) throw Error('Apple sign-in was not confirmed.');
  const {data,error} = await client.auth.signInWithIdToken({provider:'apple',token:result.token,nonce:result.nonce});
  if(error || !data.user || data.user.is_anonymous) throw Error('Apple sign-in could not be verified. Try again.');
  user=data.user; settingPassword=false;nativeProfileName={firstName:result.firstName,lastName:result.lastName};
  native.haptic('success'); await signedIn();
});
for(const provider of ['apple','google']){
 const button=$('webOAuth'+provider);
 if(button)button.onclick=()=>run(async()=>{
  if(isNative||!webProviderEnabled(provider))return;
  const {data,error}=await client.auth.signInWithOAuth({provider,options:{redirectTo:location.origin+location.pathname,skipBrowserRedirect:true}});
  if(error||!data?.url)throw Error('This sign-in method is unavailable. Continue with email.');
  location.assign(data.url);
 });
}
const storeStatus = $('nativeSubscriptionStatus');
async function storeRequest(action, fields = {}) {
  const account = await currentUser();
  const environment=paidMode?(isNative?(await native.environment()).environment:'Production'):'Sandbox';
  if(!['Production','Sandbox'].includes(environment))throw Error('Invalid subscription environment.');
  const {data,error} = await client.functions.invoke('verify-apple-subscription',{body:{action,...fields,...(paidMode?{environment}:{})}});
  if(error || !data || data.accountId !== account.id || data.ready !== true || data.environment !== environment || typeof data.active !== 'boolean') throw Error('Subscription service is unavailable. Try again later.');
  return {account,data};
}
async function acceptTransaction(transaction, accountId) {
  if (!transaction?.signedTransaction || !transaction?.transactionId) throw Error('Apple transaction could not be confirmed.');
  const {account,data} = await storeRequest('verify',{signedTransaction:transaction.signedTransaction});
  if(account.id !== accountId || data.accepted !== true || data.transactionId !== transaction.transactionId) throw Error('Purchase is awaiting verification. Use Restore purchases to retry.');
  await native.finish(transaction.transactionId,account.id);
}
async function reconcileStore(sync = false) {
  const account = await currentUser();
  const result = await native.restore(account.id,sync);
  for(const transaction of result.transactions || []) await acceptTransaction(transaction,account.id);
  return result.otherAccount === true;
}
async function refreshStore() {
  storeReady=false; $('nativePlans').replaceChildren();
  storeStatus.textContent=paidMode?'Checking your subscription…':'Checking your test subscription…';
  try {
    await storeRequest('status');
    const otherAccount = isNative ? await reconcileStore() : false;
    const {data,account} = await storeRequest('status');
    await applyPaidAccess(data,account);
    storeReady=true;
    if(data.active === true) {storeStatus.textContent=paidMode?(data.environment==='Production'?'Your subscription is active.':'Sandbox purchase verified; it cannot unlock production records.'):'Your Sandbox subscription is active. This is a test purchase.'; return;}
    storeStatus.textContent=otherAccount?'A subscription is linked to another Truckload account. Sign in with that account to restore it.':'Choose your subscription.';
    if(otherAccount) return;
    if(paidMode&&!isNative){storeStatus.textContent='Subscribe in Truckload on your iPhone or iPad using this same account, then sign in here. Eligible customers get one month free on the monthly plan; renews automatically unless canceled.';return;}
    if(paidMode&&!subscriptionEnabled){storeStatus.textContent='This app build cannot offer subscriptions. Update Truckload.';return;}
    const result=await native.products();
    for(const plan of subscriptionPlans(result.products)) {
      const button=document.createElement('button'); button.type='button'; button.className='primary';
      button.textContent=plan.button;
      const description=document.createElement('p'); description.className='hint';
      description.textContent=plan.disclosure;
      button.onclick=()=>run(async()=>{
        if(!storeReady)return;
        const {account,data}=await storeRequest('status');
        if(data.active===true){await refreshStore();return;}
        const choices=subscriptionPlans((await native.products()).products);
        const current=choices.find(choice=>choice.id===plan.id);
        if(!current || current.disclosure!==plan.disclosure){
          await refreshStore();storeStatus.textContent='App Store plans changed. Review the updated offer before continuing.';return;
        }
        const result=await native.purchase(plan.id,account.id);
        if(result.status==='cancelled'){storeStatus.textContent='Purchase cancelled.';return;}
        if(result.status==='pending'){storeStatus.textContent='Purchase pending Apple approval. Restore purchases to check again.';return;}
        if(result.status!=='verified')throw Error('Purchase not confirmed.');
        await acceptTransaction(result.transaction,account.id); await refreshStore();
        native.haptic('success');
      });
      $('nativePlans').append(button,description);
    }
    if(!$('nativePlans').children.length)storeStatus.textContent='No App Store plans are available yet.';
  }catch{
    storeReady=false; $('nativePlans').replaceChildren();
    if(paidMode){lockWorkspace();storeStatus.textContent='Subscription verification unavailable. Your records are preserved. Retry shortly.';}else storeStatus.textContent='Subscription service is unavailable. Your saved trips are still available.';
  }finally{render();}
}
$('nativeRestore').onclick=()=>run(async()=>{if(!subscriptionEnabled||!user)return;await storeRequest('status');await reconcileStore(true);await refreshStore();});
$('nativeManage').onclick=()=>run(async()=>{if(!subscriptionEnabled||!user)return;await native.manage();await refreshStore();});
render();
if (configured) await run(async()=>{
  const {data,error}=await client.auth.getSession();
  if(error || !data.session) return;
  const verified=await client.auth.getUser();
  if(!verified.error && verified.data.user && !verified.data.user.is_anonymous) {
    user=verified.data.user; await signedIn('Signed in. Your saved trips are available.');
  }
});
document.body?.classList?.remove('account-checking');
document.addEventListener('visibilitychange',()=>{if(!document.hidden && (subscriptionEnabled||paidMode) && user && !busy)void run(refreshStore);});
if(paidMode){
 setInterval(()=>{if(user&&accessUntil&&accessUntil<=Date.now())lockWorkspace();},1000);
 setInterval(()=>{if(user&&!busy&&!document.hidden)void run(refreshStore);},60000);
}
if(subscriptionEnabled && native.onSubscriptionUpdated) {
  void native.onSubscriptionUpdated(()=>{if(user && !busy)void run(refreshStore);}).catch(()=>{});
}
if (!configured) status.textContent = 'Secure sign-in is temporarily unavailable. Try again shortly.';
if(client&&window.TruckloadWorkspace){client.auth.onAuthStateChange((event,session)=>{if(user&&(!session||session.user?.id!==user.id)){window.TruckloadWorkspace.showGate();setTimeout(()=>location.reload(),0);}});}

})().catch(()=>{document.body?.classList?.remove('account-checking','cloud-working');const status=document.getElementById("cloudStatus");if(status)status.textContent="Account service is unavailable. Refresh to retry.";});


