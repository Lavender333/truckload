import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {subscriptionPlans,monthlyId,annualId} from '../src/subscription-plans.mjs';
const source=fs.readFileSync(new URL('../src/cloud-account.js',import.meta.url),'utf8').replace(/^import .*?;\s*/gm,'');
const html=fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const defaultUser={id:'account-1',email:'driver@example.com',is_anonymous:false};
const user=defaultUser;
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function start({ios=true,apple=false,webAppleOAuthEnabled=false,appleResult={status:'cancelled'},initialProfile=null,store=false,environment='Sandbox',purchaseResult={status:'cancelled'},initialSession=false,workspace=false,authUser=defaultUser,paid=false,initialActive=false,leaseUntil=Date.now()+120000}={}){
 const user=authUser;
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,{
   value:'',textContent:'',hidden:false,disabled:false,checked:false,children:[],
   querySelectorAll:()=>[],setAttribute(){},replaceChildren(){this.children=[];},appendChild(n){this.children.push(n);},append(...n){this.children.push(...n);},focus(){this.focused=true;}
 }]));
 const $=id=>{assert.ok(nodes.has(id),'Missing node: '+id);return nodes.get(id);};
 const calls=[];
 const auth={
   getSession:async()=>({data:{session:initialSession?{user}:null}}),
   onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}}),
   getUser:async()=>({data:{user}}),
   signInWithPassword:async args=>{calls.push(['passwordSignIn',args]);return {data:{user}};},
   signInWithOtp:async args=>{calls.push(['otp',args]);return {data:{}};},
   verifyOtp:async args=>{calls.push(['verify',args]);return {data:{user}};},
   updateUser:async args=>{calls.push(['password',args]);return {data:{user}};},
   signInWithIdToken:async args=>{calls.push(['apple',args]);return {data:{user}};},
   signOut:async()=>({error:null})
 };
 let profile=initialProfile;
 const from=table=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:table==='driver_profiles'?profile:null}),order(){return this;},limit:async()=>({data:[]}),
   insert(changes){if(table==='driver_profiles'){profile={status:'active',...changes};calls.push(['profile',changes]);}return this;},
   update(changes){if(table==='driver_profiles'){profile={...profile,...changes};calls.push(['profile',changes]);}return this;},
   single:async()=>({data:profile})});
 let active=initialActive;
 const native={isIOS:ios,capabilities:async()=>({appleSignIn:apple,subscriptions:store,subscriptionSandboxOnly:store&&!paid}),haptic(){},signIn:async()=>appleResult,storage:{},
  environment:async()=>({environment}),products:async()=>({products:[{id:monthlyId,period:'month',price:'$4.99',trial:true,offerConfigured:true},{id:annualId,period:'year',price:'$49.99',trial:false,offerConfigured:false}]}),
  restore:async()=>({transactions:[],otherAccount:false}),purchase:async(id,account)=>{calls.push(['purchase',id,account]);return purchaseResult;},
  finish:async(id,account)=>calls.push(['finish',id,account]),manage:async()=>{},onSubscriptionUpdated:async()=>null};
 const document={getElementById:$,addEventListener(){},createElement:()=>({textContent:''})};
 const window={...(workspace?{TruckloadWorkspace:{open:async(c,u)=>calls.push(['workspace',u.id]),showGate:()=>calls.push(['gate'])}}:{}),TruckloadNative:native,TRUCKLOAD_CLOUD:{enabled:true,...(paid?{billingMode:'Production'}:{}),url:'https://example.test',publishableKey:'public',webAppleOAuthEnabled,providerAvailability:{apple,google:false}}};
 const client={auth,from,functions:{invoke:async(name,{body}={})=>{if(name!=='verify-apple-subscription')return {data:{rows:[]}};calls.push(['store',body?.action]);if(body?.action==='verify')active=true;return {data:{ready:true,accountId:user.id,environment,active,verification:{status:active?'trial':'inactive',expiresAtMs:leaseUntil,validUntilMs:leaseUntil},accepted:body?.action==='verify',transactionId:'456'}};}}};
 let options;await vm.runInNewContext(source,{window,document,createClient:(url,key,o)=>{options=o;return client;},subscriptionPlans,console,setInterval:()=>0});
 const submit=async id=>{$(id).onsubmit({preventDefault(){}});await flush();};
 return {$,calls,submit,options};
}
test('native welcome has two choices when Apple is enabled, email only when disabled',async()=>{
 for(const apple of [true,false]){
  const {$}=await start({apple});
  assert.equal($('nativeWelcome').hidden,false);
  assert.equal($('nativeAppleAuth').hidden,!apple);
  assert.equal($('webAuthChoices').hidden,true);
  assert.equal($('cloudCodeFlow').hidden,true);
  assert.equal($('cloudPasswordLogin').hidden,true);
  $('nativeContinueEmail').onclick();
  assert.equal($('nativeWelcome').hidden,true);
  assert.equal($('cloudCodeFlow').hidden,false);
  assert.equal($('cloudEmail').focused,true);
  $('nativeEmailBack').onclick();
  assert.equal($('nativeWelcome').hidden,false);
  assert.equal($('cloudCodeFlow').hidden,true);
 }
});
test('iPhone email code creates or signs in without password; sign-out returns to welcome',async()=>{
 const {$,calls,submit}=await start();
 $('nativeContinueEmail').onclick();
 $('cloudEmail').value=user.email;
 await submit('cloudSendCode');
 assert.equal(calls[0][1].options.shouldCreateUser,true);
 assert.equal($('cloudVerifyCode').hidden,false);
 $('cloudCode').value='123456';await submit('cloudVerifyCode');
 assert.equal(calls[1][1].type,'email');
 assert.equal($('cloudSetPassword').hidden,true);
 assert.equal($('cloudSignedIn').hidden,false);
 $('cloudSignOut').onclick();await flush();
 assert.equal($('nativeWelcome').hidden,false);
 assert.equal($('cloudCodeFlow').hidden,true);
 assert.equal($('cloudSignedIn').hidden,true);
});
test('Apple cancellation leaves welcome open; successful Apple sign-in bypasses password',async()=>{
 const cancelled=await start({apple:true});
 cancelled.$('nativeAppleSignIn').onclick();await flush();
 assert.equal(cancelled.calls.length,0);
 assert.equal(cancelled.$('nativeWelcome').hidden,false);
 const verified=await start({apple:true,appleResult:{status:'authorized',token:'apple-token',nonce:'raw-nonce'}});
 verified.$('nativeAppleSignIn').onclick();await flush();
 assert.equal(verified.calls[0][1].provider,'apple');
 assert.equal(verified.calls[0][1].nonce,'raw-nonce');
 assert.equal(verified.$('cloudSignedIn').hidden,false);
 assert.equal(verified.$('cloudSetPassword').hidden,true);
});
test('web supports passwordless email and legacy password sign-in',async()=>{
 const {$,calls,submit}=await start({ios:false});
 assert.equal($('nativeWelcome').hidden,true);
 assert.equal($('webAuthChoices').hidden,false);
 assert.equal($('cloudCodeFlow').hidden,false);
 $('cloudChooseSignIn').onclick();assert.equal($('cloudPasswordLogin').hidden,false);
 $('cloudChooseCreate').onclick();$('cloudEmail').value=user.email;await submit('cloudSendCode');
 assert.equal(calls[0][1].options.shouldCreateUser,true);
 $('cloudCode').value='123456';await submit('cloudVerifyCode');
 assert.equal($('cloudSetPassword').hidden,true);assert.equal($('cloudSignedIn').hidden,false);
});

test('new native users can supply or skip basic contact info; returning customers are not prompted again',async()=>{
 const signIn=async setup=>{
  const {$,submit}=setup;$('nativeContinueEmail').onclick();$('cloudEmail').value=user.email;await submit('cloudSendCode');$('cloudCode').value='123456';await submit('cloudVerifyCode');
 };
 const fresh=await start();await signIn(fresh);
 assert.equal(fresh.$('profileDetails').open,false);assert.equal(fresh.$('skipProfileDetails').hidden,false);
 fresh.$('profileFirstName').value='Sample';fresh.$('profileLastName').value='Driver';fresh.$('profilePhone').value='';
 await fresh.submit('profileNameForm');
 const saved=fresh.calls.filter(c=>c[0]==='profile').at(-1)[1];
 assert.equal(saved.first_name,'Sample');assert.equal(saved.last_name,'Driver');assert.equal(saved.phone,'');assert.equal(saved.contact_details_completed,true);
 assert.equal(fresh.$('profileDetails').open,false);
 const skipped=await start();await signIn(skipped);skipped.$('skipProfileDetails').onclick();await flush();
 assert.equal(skipped.calls.filter(c=>c[0]==='profile').at(-1)[1].contact_details_completed,true);
 assert.equal(skipped.$('skipProfileDetails').hidden,true);
 const returning=await start({initialProfile:{display_name:'Sample Driver',first_name:'Sample',last_name:'Driver',phone:'',contact_details_completed:true,status:'active'}});await signIn(returning);
 assert.equal(returning.$('profileDetails').open,false);assert.equal(returning.$('profileFirstName').value,'Sample');assert.equal(returning.$('profileSummary').textContent,'Contact information');
});

test('optional address can be saved without names, edited, cleared, skipped and cleared on sign-out',async()=>{
 const ids=['profileAddressLine1','profileAddressLine2','profileAddressCity','profileAddressRegion','profileAddressPostal','profileAddressCountry'];
 const columns=['address_line1','address_line2','address_city','address_region','address_postal_code','address_country'];
 async function signIn(setup){
  setup.$('nativeContinueEmail').onclick();setup.$('cloudEmail').value=user.email;await setup.submit('cloudSendCode');setup.$('cloudCode').value='123456';await setup.submit('cloudVerifyCode');
 }
 const fresh=await start();assert.equal(fresh.$('driverProfile').hidden,true);await signIn(fresh);
 assert.equal(fresh.$('profileAddressDetails').open,false);
 fresh.$('profileAddressLine1').value='  123 Test Street  ';fresh.$('profileAddressCity').value='Montréal';fresh.$('profileAddressPostal').value='H2X 1Y4';
 await fresh.submit('profileNameForm');
 let saved=fresh.calls.filter(c=>c[0]==='profile').at(-1)[1];assert.equal(saved.address_line1,'123 Test Street');assert.equal(saved.address_city,'Montréal');assert.equal(saved.address_postal_code,'H2X 1Y4');assert.equal(saved.first_name,'');assert.equal(saved.address_country,'');
 fresh.$('profileAddressLine1').value='x'.repeat(151);await fresh.submit('profileNameForm');
 assert.match(fresh.$('cloudStatus').textContent,/150 characters/);assert.equal(fresh.calls.filter(c=>c[0]==='profile').length,2);
 fresh.$('profileAddressLine1').value='456 Test Street';await fresh.submit('profileNameForm');
 assert.equal(fresh.calls.filter(c=>c[0]==='profile').at(-1)[1].address_line1,'456 Test Street');
 for(const id of ids)fresh.$(id).value='';await fresh.submit('profileNameForm');
 saved=fresh.calls.filter(c=>c[0]==='profile').at(-1)[1];assert.ok(columns.every(col=>saved[col]===''));
 const returning=await start({initialProfile:{display_name:'Existing Name',contact_details_completed:true,status:'active',address_line1:'Saved Street',address_country:'USA'}});
 await signIn(returning);assert.equal(returning.$('profileDetails').open,false);assert.equal(returning.$('profileAddressLine1').value,'Saved Street');assert.equal(returning.$('profileAddressCountry').value,'USA');
 returning.$('profileAddressCity').value='New City';await returning.submit('profileNameForm');
 saved=returning.calls.filter(c=>c[0]==='profile').at(-1)[1];assert.equal(saved.display_name,'Existing Name');assert.equal(saved.address_city,'New City');
 returning.$('cloudSignOut').onclick();await flush();assert.ok(ids.every(id=>returning.$(id).value===''));assert.equal(returning.$('driverProfile').hidden,true);
 const skipped=await start();await signIn(skipped);skipped.$('profileAddressLine1').value='Unsaved draft';skipped.$('skipProfileDetails').onclick();await flush();
 saved=skipped.calls.filter(c=>c[0]==='profile').at(-1)[1];assert.equal(saved.contact_details_completed,true);assert.ok(columns.every(col=>!(col in saved)));assert.equal(skipped.$('profileAddressLine1').value,'');
});
test('web registration keeps address fields hidden until email verification finishes',async()=>{
 const { $,calls,submit }=await start({ios:false});
 $('cloudEmail').value=user.email;await submit('cloudSendCode');assert.equal($('driverProfile').hidden,true);
 $('cloudCode').value='123456';await submit('cloudVerifyCode');assert.equal($('driverProfile').hidden,false);
 assert.equal($('driverProfile').hidden,false);assert.equal($('profileAddressDetails').open,false);
 $('profileAddressCountry').value='United States';await submit('profileNameForm');
 assert.equal(calls.filter(c=>c[0]==='profile').at(-1)[1].address_country,'United States');
});

test('sandbox checkout requires explicit selection and server verification before finish',async()=>{
 const setup=await start({store:true,purchaseResult:{status:'verified',transaction:{transactionId:'456',signedTransaction:'test-fixture'}}});
 const {$,calls,submit}=setup; $('nativeContinueEmail').onclick();$('cloudEmail').value=user.email;
 await submit('cloudSendCode');$('cloudCode').value='123456';await submit('cloudVerifyCode');
 assert.equal($('nativeSubscription').hidden,false);
 assert.equal(calls.filter(c=>c[0]==='purchase').length,0);
 const [monthly,disclosure,annual]=$('nativePlans').children;
 assert.equal(monthly.textContent,'Start 1-month free trial');
 assert.match(disclosure.textContent,/\$4\.99\/month/);
 assert.equal(annual.textContent,'Subscribe annually');
 monthly.onclick();await flush();
 assert.ok(calls.find(c=>c[0]==='purchase'&&c[1]===monthlyId));
 assert.ok(calls.find(c=>c[0]==='finish'&&c[1]==='456'));
 assert.match($('nativeSubscriptionStatus').textContent,/Sandbox subscription is active/);
});
test('sandbox UI refuses a production verification response',async()=>{
 const {$,calls,submit}=await start({store:true,environment:'Production'});
 $('nativeContinueEmail').onclick();$('cloudEmail').value=user.email;
 await submit('cloudSendCode');$('cloudCode').value='123456';await submit('cloudVerifyCode');
 assert.equal($('nativePlans').children.length,0);
 assert.match($('nativeSubscriptionStatus').textContent,/unavailable/);
 assert.equal(calls.filter(c=>c[0]==='purchase').length,0);
});


test('verified existing web and native sessions restore without requesting another code',async()=>{
 for(const ios of [false,true]){
  const {calls,options,$}=await start({ios,initialSession:true,workspace:true});
  assert.equal(options.auth.persistSession,true);
  assert.equal(options.auth.autoRefreshToken,true);
  assert.equal(options.auth.detectSessionInUrl,!ios);
  assert.equal(options.auth.storageKey,ios?'truckload-native-auth-v1':'truckload-web-auth-v2');
  assert.deepEqual(calls.find(c=>c[0]==='workspace'),['workspace','account-1']);
  assert.equal($('cloudSignedIn').hidden,false);
  assert.equal(calls.some(c=>c[0]==='otp'),false);
 }
});

test('provider names and verified email are automatically saved when supplied; existing edited profiles stay unchanged',async()=>{
 const social={...defaultUser,user_metadata:{given_name:'Jane',family_name:'Driver',full_name:'Jane Driver'}};
 const fresh=await start({ios:false,initialSession:true,authUser:social});
 const profile=fresh.calls.filter(c=>c[0]==='profile').at(-1)[1];assert.equal(profile.first_name,'Jane');assert.equal(profile.last_name,'Driver');assert.equal(profile.contact_details_completed,true);assert.equal(fresh.$('profileEmail').value,social.email);
 assert.equal(fresh.$('finishProfilePrompt').hidden,true);
 const edited=await start({ios:false,initialSession:true,authUser:social,initialProfile:{first_name:'Edited',last_name:'Name',display_name:'Edited Name',contact_details_completed:true,status:'active'}});
 assert.equal(edited.calls.filter(c=>c[0]==='profile').length,0);assert.equal(edited.$('profileFirstName').value,'Edited');
 const email=await start({ios:false,initialSession:true});assert.equal(email.$('profileEmail').value,defaultUser.email);assert.equal(email.$('finishProfilePrompt').hidden,false);
});


test('production web and iOS workspace require fresh production entitlement',async()=>{
 for(const ios of [false,true]){
  const opts={ios,paid:true,store:ios,workspace:true,initialSession:true,environment:'Production'};
  const inactive=await start(opts);
  assert.ok(!inactive.calls.some(c=>c[0]==='workspace'));
  const active=await start({...opts,initialActive:true});
  assert.ok(active.calls.some(c=>c[0]==='workspace'));
  const expired=await start({...opts,initialActive:true,leaseUntil:Date.now()-1000});
  assert.ok(!expired.calls.some(c=>c[0]==='workspace'));
 }
 const sandbox=await start({ios:true,paid:true,store:true,workspace:true,initialSession:true,initialActive:true,environment:'Sandbox'});
 assert.ok(!sandbox.calls.some(c=>c[0]==='workspace'));
});

test('native email option supports password credentials without OTP and does not unlock unpaid workspace',async()=>{
 const { $,calls,submit }=await start({ios:true,paid:true,store:true,workspace:true,environment:'Production'});
 $('nativeContinueEmail').onclick();
 assert.equal($('webAuthChoices').hidden,false);
 $('cloudChooseSignIn').onclick();
 assert.equal($('cloudPasswordLogin').hidden,false);
 assert.equal($('cloudCodeFlow').hidden,true);
 $('cloudLoginEmail').value='review@example.test';$('cloudLoginPassword').value='Example-only-password';
 await submit('cloudPasswordLogin');
 assert.deepEqual(JSON.parse(JSON.stringify(calls.find(c=>c[0]==='passwordSignIn')[1])),{email:'review@example.test',password:'Example-only-password'});
 assert.ok(!calls.some(c=>c[0]==='otp'||c[0]==='workspace'));
 assert.equal($('cloudLoginPassword').value,'');
 assert.equal($('cloudSignedIn').hidden,false);
});
test('native password reset still uses email code and requires setting a new password',async()=>{
 const {$,calls,submit}=await start();
 $('nativeContinueEmail').onclick();$('cloudChooseSignIn').onclick();
 $('cloudLoginEmail').value=user.email;$('cloudForgotPassword').onclick();
 assert.equal($('cloudCodeFlow').hidden,false);
 await submit('cloudSendCode');
 assert.equal(calls[0][1].options.shouldCreateUser,false);
 $('cloudCode').value='123456';await submit('cloudVerifyCode');
 assert.equal($('cloudSetPassword').hidden,false);
});

test('native-only Apple provider does not advertise unsupported web OAuth',async()=>{
 const native=await start({apple:true});assert.equal(native.$('nativeAppleAuth').hidden,false);
 const web=await start({ios:false,apple:true});assert.equal(web.$('webOAuthapple').hidden,true);assert.equal(web.$('webSocial').hidden,true);
 const oauth=await start({ios:false,apple:true,webAppleOAuthEnabled:true});assert.equal(oauth.$('webOAuthapple').hidden,false);
});
