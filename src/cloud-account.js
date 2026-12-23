import { createClient } from '@supabase/supabase-js';
import { subscriptionPlans } from './subscription-plans.mjs';
import {createPaidRuntime,createWorkspaceCoordinator,applyAccessUI} from './paid-runtime.mjs';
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
if (isNative) authMode = 'email';
const appleEnabled = configured && capabilities.appleSignIn === true;
const billingMode=isNative?(config?.billingMode??(capabilities.subscriptions===true?'Sandbox':null)):null;
const paidMode=['Sandbox','Production'].includes(billingMode);
const subscriptionEnabled = configured && paidMode && capabilities.subscriptions === true &&
  capabilities.subscriptionSandboxOnly === (billingMode==='Sandbox');
let storeEnvironment=null;
if(subscriptionEnabled){
 try{const result=await native.environment();if(['Sandbox','Production'].includes(result.environment)&&
 (billingMode==='Production'||result.environment==='Sandbox'))storeEnvironment=result.environment;}catch{}
}
let coordinator=null,syncTimer=null;
const runtime=createPaidRuntime({enabled:paidMode,storage:localStorage,onChange:()=>applyAccessUI(runtime),
 onWrite:()=>{coordinator?.markDirty();clearTimeout(syncTimer);syncTimer=setTimeout(()=>void coordinator?.flush(),500);},
 onLock:()=>{coordinator?.stop();document.querySelector('main').hidden=true;location.hash='account';location.reload();}});
window.TruckloadAccess=runtime;window.refreshTruckloadAccess=()=>applyAccessUI(runtime);
if(paidMode){$('paidSyncDisclosure').hidden=false;$('legacyCloudBackup').hidden=true;$('cloudBackupInfo').hidden=true;$('paidSyncStatus').hidden=false;}

const secureSession = appleEnabled || subscriptionEnabled;
let storeReady = false;
let accountProfile=null,profileLoaded=false;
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
  auth: { persistSession: secureSession, ...(secureSession ? {storage: native.storage, storageKey: 'truckload-native-auth-v1'} : {}), detectSessionInUrl: false, autoRefreshToken: true }
}) : null;
function render() {
  panel.querySelectorAll('button,input,select').forEach(el => { el.disabled = busy || !configured; });
  $('nativeWelcome').hidden = !isNative || emailExpanded;
  $('nativeAppleAuth').hidden = !appleEnabled;
  $('nativeEmailBack').hidden = !isNative || !emailExpanded;
  $('webAuthChoices').hidden = isNative;
  $('cloudAuthIntro').hidden = isNative && !emailExpanded;
  $('driverProfile').hidden = !user || settingPassword || !profileLoaded;
  const profileComplete=accountProfile?.contact_details_completed===true;
  $('profileSummary').textContent=profileComplete?'Contact information':'Finish your profile';
  $('profileIntro').textContent=profileComplete?'Update or remove your optional contact details.':'Your account is ready. Add contact information if you like, or skip for now.';
  $('saveProfileDetails').textContent=profileComplete?'Save changes':'Save & continue';
  $('skipProfileDetails').hidden=profileComplete;
  $('profileArchive').hidden = accountProfile?.status==='archived';
  $('profileReactivate').hidden = accountProfile?.status!=='archived';
  $('profileStatus').textContent = accountProfile?.status==='archived'?'Account status: Archived — your information is retained.':'Account status: Active';
  $('nativeSubscription').hidden = !subscriptionEnabled || !user || settingPassword;
  $('nativeRestore').disabled = busy || !subscriptionEnabled || !user;
  $('nativeManage').disabled = busy || !subscriptionEnabled || !user;
  $('nativePlans').querySelectorAll('button').forEach(el => {el.disabled = busy || !storeReady;});
  $('cloudSignedIn').hidden = !user || settingPassword;
  $('cloudSetPassword').hidden = !settingPassword;
  $('cloudAuthForms').hidden = !!user || settingPassword;
  $('cloudPasswordLogin').hidden = isNative || authMode !== 'signin';
  $('cloudCodeFlow').hidden = authMode === 'signin' || (isNative && !emailExpanded);
  $('cloudSendCode').hidden = !!pendingEmail;
  $('cloudVerifyCode').hidden = !pendingEmail;
  $('cloudChooseCreate').setAttribute('aria-pressed',String(authMode==='create'));
  $('cloudChooseSignIn').setAttribute('aria-pressed',String(authMode==='signin'));
  $('cloudAuthIntro').textContent=isNative?'Enter your email to receive a sign-in code. We’ll create your account if you’re new.':authMode==='create'?'Create an account for optional cloud backup.':authMode==='reset'?'Get an email code to reset your password.':'Sign in to access your cloud backup.';
  $('cloudIdentity').textContent = user ? 'Signed in as ' + (user.email || 'Apple account') : '';
  $('cloudDeletion').hidden = !user || settingPassword;
  if (!user || settingPassword) { $('cloudDeletion').open = false; $('cloudRequestConfirm').checked = false; $('cloudDeletionStatus').textContent = ''; }
  $('cloudRequestConfirm').disabled = busy || !configured || !user || settingPassword;
  $('cloudRequestAccount').disabled = busy || !configured || !user || settingPassword;
}
async function run(action) {
  if (busy || !client) return;
  busy = true; render();
  try { await action(); } catch (error) { status.textContent = error.message || 'Could not complete the request. Try again.'; }
  finally { busy = false; render(); }
}
async function currentUser() {
  const { data, error } = await client.auth.getUser();
  if (error || !data.user || data.user.is_anonymous) throw Error('Please sign in again.');
  if (!user || data.user.id !== user.id) throw Error('Account changed. Sign in again before continuing.');
  return data.user;
}
async function refreshProfile(){
  const account=await currentUser();
  const {data,error}=await client.from('driver_profiles').select(profileFields).eq('user_id',account.id).maybeSingle();
  if(error)throw Error('Profile status could not be loaded.');
  accountProfile=data;profileLoaded=true;fillProfile(data);$('profileAddressDetails').open=false;$('profileDetails').open=data?.contact_details_completed!==true;
}
async function saveProfile(changes){
  const account=await currentUser();
  if(!profileLoaded)throw Error('Refresh your account before saving.');
  const query=accountProfile?client.from('driver_profiles').update(changes).eq('user_id',account.id)
    :client.from('driver_profiles').insert({user_id:account.id,...changes});
  const {data,error}=await query.select(profileFields).single();
  if(error||!data)throw Error('Profile changes were not saved. Please try again.');
  accountProfile=data;fillProfile(data);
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
 if(busy||isNative)return;authMode=mode;pendingEmail='';$('cloudCode').value='';$('cloudLoginPassword').value='';$('cloudAuthMode').value=mode;
 status.textContent='';render();
}
$('nativeContinueEmail').onclick=()=>{
 if(busy||!isNative)return;
 emailExpanded=true;authMode='email';$('cloudAuthMode').value='email';status.textContent='';render();$('cloudEmail').focus();
};
$('nativeEmailBack').onclick=()=>{
 if(busy||!isNative)return;
 emailExpanded=false;pendingEmail='';$('cloudCode').value='';$('cloudCodeDestination').textContent='';status.textContent='';render();$('nativeContinueEmail').focus();
};
$('cloudChooseCreate').onclick=()=>chooseAuth('create');
$('cloudChooseSignIn').onclick=()=>chooseAuth('signin');
$('cloudForgotPassword').onclick=()=>{chooseAuth('reset');$('cloudEmail').value=$('cloudLoginEmail').value.trim();};
$('cloudChangeEmail').onclick=()=>{pendingEmail='';$('cloudCode').value='';status.textContent='Enter the email address you want to use.';render();};
async function sendCode(){
 const email=pendingEmail||$('cloudEmail').value.trim().toLowerCase();
 const {error}=await client.auth.signInWithOtp({email,options:{shouldCreateUser:authMode==='create'||authMode==='email'}});
 if(error){reportFailure('email_request_failed');throw Error(error.status===429?'Please wait a minute before requesting another code.':(!error.status||error.name==='AuthRetryableFetchError')?'The account service could not be reached. Check your connection or try again later. Your local trips are still available.':error.status>=500?'The email service is temporarily unavailable. Please try again later.':'We could not send a verification code. Check your email address and try again.');}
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
    if(isNative && authMode==='email'){
      settingPassword=false;emailExpanded=false;$('cloudEmail').value='';native.haptic('success');await signedIn('You’re signed in.');return;
    }
    settingPassword = true;
    status.textContent = 'Email verified. Choose your password to continue.';
  });
};
async function reportFailure(kind) {
 try { await client.functions.invoke('app-inbox',{body:{action:'event',kind}}); } catch {} // Best effort, no business data or credentials.
}
async function signedIn(message='Signed in. Nothing has been uploaded.') {
 if(paidMode){
  if(!storeEnvironment){status.textContent='Billing environment unavailable. Sign out and reopen Truckload.';return;}
  if(!runtime.identity(user.id,storeEnvironment))return;
  if(!coordinator){
   coordinator=createWorkspaceCoordinator({runtime,client,core,storage:localStorage,onStatus:value=>{$('paidSyncStatus').textContent=value;}});
   await coordinator.initialize();
  }
 }

 pendingEmail='';$('cloudConsent').checked=false;status.textContent=message;
 accountProfile=null;profileLoaded=false;fillProfile(null);$('profileAddressDetails').open=false;
 // A secondary backup/support outage must not make account creation look unsuccessful.
 const results=await Promise.allSettled([refreshProfile(),...(!paidMode?[refreshBackup()]:[]),refreshRequests(),...(subscriptionEnabled?[refreshStore()]:[])]);
 const failures=results.filter(r=>r.status==='rejected').map(r=>r.reason.message);
 if(failures.length)status.textContent=message+' '+failures.join(' ');
 window.refreshTruckloadRegistrationCount?.();
}

$('cloudPasswordLogin').onsubmit=event=>{event.preventDefault();run(async()=>{
 const {data,error}=await client.auth.signInWithPassword({email:$('cloudLoginEmail').value.trim(),password:$('cloudLoginPassword').value});
 $('cloudLoginPassword').value='';
 if(error||!data.user)throw Error('Could not sign in. Check your email and password, or use Set or reset password.');
 user=data.user;settingPassword=false;await signedIn();
});};
$('cloudSetPassword').onsubmit=event=>{event.preventDefault();run(async()=>{
 const password=$('cloudNewPassword').value;
 if(password.length<12||password.length>128||password!==$('cloudConfirmPassword').value)throw Error('Use at least 12 characters and enter the same password twice.');
 const {error}=await client.auth.updateUser({password});
 if(error)throw Error('Password could not be saved. Choose another password or verify a fresh code.');
 $('cloudNewPassword').value='';$('cloudConfirmPassword').value='';settingPassword=false;await signedIn(authMode==='create'?'Your account is ready. Nothing has been uploaded.':'Password saved. You are signed in.');
});};
$('cloudCancelPassword').onclick=()=>run(async()=>{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;user=null;settingPassword=false;pendingEmail='';$('cloudNewPassword').value='';$('cloudConfirmPassword').value='';status.textContent='Password setup cancelled. Verify a new code to try again.';});
$('cloudSignOut').onclick = () => run(async () => {
  const { error } = await client.auth.signOut({ scope: 'local' });
  if (error) throw error;
  storeReady=false; $('nativePlans').replaceChildren(); $('nativeSubscriptionStatus').textContent='';
  accountProfile=null;profileLoaded=false;fillProfile(null);$('profileAddressDetails').open=false;$('profileDetails').open=false;
  user = null; revision = null; settingPassword = false; pendingEmail='';authMode=isNative?'email':'signin';emailExpanded=false;$('cloudEmail').value='';$('cloudCode').value=''; $('cloudSupportUpdates').replaceChildren(); $('cloudRequests').replaceChildren(); $('cloudConsent').checked = false;
  status.textContent = 'Signed out. Local trips and documents remain on this device. Use your own device.';
  if(paidMode)runtime.lock();
});
$('cloudRefresh').onclick = () => run(async () => { if(paidMode)throw Error('Use your private workspace instead.'); await currentUser(); await refreshBackup(); status.textContent = 'Cloud backup status refreshed.'; });
$('cloudSave').onclick = () => run(async () => { if(paidMode)throw Error('Use your private workspace instead.');
  const account = await currentUser();
  if (!$('cloudConsent').checked) throw Error('Confirm the backup contents and destination first.');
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
$('cloudDownload').onclick = () => run(async () => { if(paidMode)throw Error('Use your private workspace instead.'); download(await getBackup()); status.textContent = 'Download prepared. Check Files/Downloads and keep it secure.'; });
$('cloudRestore').onclick = () => run(async () => { if(paidMode)throw Error('Use your private workspace instead.');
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
// Apple authorizes identity through its native sheet; Supabase validates token and nonce.
$('nativeAppleSignIn').onclick = () => run(async () => {
  if (!appleEnabled) return;
  const result = await native.signIn();
  if (result.status === 'cancelled') return;
  if (result.status !== 'authorized' || !result.token || !result.nonce) throw Error('Apple sign-in was not confirmed.');
  const {data,error} = await client.auth.signInWithIdToken({provider:'apple',token:result.token,nonce:result.nonce});
  if(error || !data.user || data.user.is_anonymous) throw Error('Apple sign-in could not be verified. Try again.');
  user=data.user; settingPassword=false;
  native.haptic('success'); await signedIn();
});
const storeStatus = $('nativeSubscriptionStatus');
async function storeRequest(action, fields = {}) {
  const account = await currentUser();
  if(!storeEnvironment)throw Error('Billing environment unavailable');
  const {data,error} = await client.functions.invoke('verify-apple-subscription',{body:{action,environment:storeEnvironment,...fields}});
  if(error || !data || data.accountId !== account.id || data.ready !== true || data.environment !== storeEnvironment || typeof data.active !== 'boolean' || data.verification?.accountId!==account.id || data.active!==['trial','subscribed'].includes(data.verification.status)) throw Error('Subscription service is unavailable. Try again later.');
  if((await currentUser()).id!==account.id)throw Error('Account changed');
  runtime.setVerification(data);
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
  storeStatus.textContent='Checking your subscription…';
  try {
    await storeRequest('status');
    const otherAccount = await reconcileStore();
    const {data} = await storeRequest('status');
    storeReady=true;
    if(data.active === true) {storeStatus.textContent=storeEnvironment==='Sandbox'?'Your test subscription is active. No real charge.':'Your subscription is active.';void coordinator?.flush(); return;}
    storeStatus.textContent=otherAccount?'A subscription is linked to another Truckload account. Sign in with that account to restore it.':'Choose your subscription.';
    if(otherAccount) return;
    const result=await native.products();
    for(const plan of subscriptionPlans(result.products)) {
      const button=document.createElement('button'); button.type='button'; button.className='primary';
      button.textContent=plan.button;
      const description=document.createElement('p'); description.className='hint';
      description.textContent=plan.disclosure;
      button.onclick=()=>run(async()=>{
        if(!storeReady||!storeEnvironment)return;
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
    runtime.setVerification(null);storeReady=false; $('nativePlans').replaceChildren();
    storeStatus.textContent='Subscription service is unavailable. Your saved trips are still available.';
  }finally{render();}
}
$('nativeRestore').onclick=()=>run(async()=>{if(!subscriptionEnabled||!user)return;await storeRequest('status');await reconcileStore(true);await refreshStore();});
$('nativeManage').onclick=()=>run(async()=>{if(!subscriptionEnabled||!user)return;await native.manage();await refreshStore();});
render();
if (secureSession) await run(async()=>{
  const {data,error}=await client.auth.getSession();
  if(error || !data.session) return;
  const verified=await client.auth.getUser();
  if(!verified.error && verified.data.user && !verified.data.user.is_anonymous) {
    user=verified.data.user; await signedIn('Signed in. Your saved trips are available.');
  }
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden && subscriptionEnabled && user){runtime.setVerification(null);if(!busy)void run(refreshStore);}});
if(subscriptionEnabled && native.onSubscriptionUpdated) {
  void native.onSubscriptionUpdated(()=>{if(user && !busy)void run(refreshStore);}).catch(()=>{});
}
if(paidMode){
 client?.auth.onAuthStateChange((event,session)=>{
  const current=runtime.get().accountId;
  if(current&&(!session?.user||session.user.id!==current))runtime.lock();
 });
 setInterval(()=>{applyAccessUI(runtime);if(user&&subscriptionEnabled&&!busy&&!document.hidden)void run(refreshStore);},60000);
 setInterval(()=>applyAccessUI(runtime),1000);
 new MutationObserver(()=>applyAccessUI(runtime)).observe(document.querySelector('main'),{childList:true,subtree:true});
}
if (!configured) status.textContent = 'Cloud sign-in is being configured. Your local calculator and data remain available.';

})().catch(()=>{const status=document.getElementById('cloudStatus');if(status)status.textContent='Account service is unavailable. Reopen Truckload.';}).finally(()=>window.finishTruckloadBoot?.());
