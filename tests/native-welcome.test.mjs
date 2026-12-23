import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {subscriptionPlans,monthlyId,annualId} from '../src/subscription-plans.mjs';
import {createPaidRuntime} from '../src/paid-runtime.mjs';
const source=fs.readFileSync(new URL('../src/cloud-account.js',import.meta.url),'utf8').replace(/^import .*?;\s*/gm,'');
const html=fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const user={id:'11111111-1111-4111-8111-111111111111',email:'driver@example.com',is_anonymous:false};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function start({ios=true,apple=false,appleResult={status:'cancelled'},initialProfile=null,store=false,environment='Sandbox',nativeEnv='Sandbox',billingMode, purchaseResult={status:'cancelled'}}={}){
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,{
   value:'',textContent:'',hidden:false,disabled:false,checked:false,children:[],
   querySelectorAll:()=>[],setAttribute(){},replaceChildren(){this.children=[];},appendChild(n){this.children.push(n);},append(...n){this.children.push(...n);},focus(){this.focused=true;}
 }]));
 const $=id=>{assert.ok(nodes.has(id),'Missing node: '+id);return nodes.get(id);};
 const calls=[];
 const auth={
   getSession:async()=>({data:{session:null}}),
   getUser:async()=>({data:{user}}),
   signInWithOtp:async args=>{calls.push(['otp',args]);return {data:{}};},
   verifyOtp:async args=>{calls.push(['verify',args]);return {data:{user}};},
   updateUser:async args=>{calls.push(['password',args]);return {data:{user}};},
   signInWithIdToken:async args=>{calls.push(['apple',args]);return {data:{user}};},
   signOut:async()=>({error:null}),onAuthStateChange(){}
 };
 let profile=initialProfile;
 const from=table=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:table==='driver_profiles'?profile:null}),order(){return this;},limit:async()=>({data:[]}),
   insert(changes){if(table==='driver_profiles'){profile={status:'active',...changes};calls.push(['profile',changes]);}return this;},
   update(changes){if(table==='driver_profiles'){profile={...profile,...changes};calls.push(['profile',changes]);}return this;},
   single:async()=>({data:profile})});
 let active=false;
 const native={isIOS:ios,capabilities:async()=>({appleSignIn:apple,subscriptions:store,subscriptionSandboxOnly:store&&billingMode!=='Production'}),haptic(){},signIn:async()=>appleResult,storage:{},
  environment:async()=>({environment:nativeEnv}),products:async()=>({products:[{id:monthlyId,period:'month',price:'$4.99',trial:true,offerConfigured:true},{id:annualId,period:'year',price:'$49.99',trial:false,offerConfigured:false}]}),
  restore:async()=>({transactions:[],otherAccount:false}),purchase:async(id,account)=>{calls.push(['purchase',id,account]);return purchaseResult;},
  finish:async(id,account)=>calls.push(['finish',id,account]),manage:async()=>{},onSubscriptionUpdated:async()=>null};
 const document={getElementById:$,addEventListener(){},querySelector:()=>({hidden:false}),createElement:()=>({textContent:''})};
 const window={TruckloadNative:native,TRUCKLOAD_CLOUD:{enabled:true,url:'https://example.test',publishableKey:'public',billingMode}};
 const client={auth,from,functions:{invoke:async(name,{body}={})=>{if(name!=='verify-apple-subscription')return {data:{rows:[]}};calls.push(['store',body?.action]);if(body?.action==='verify')active=true;return {data:{ready:true,accountId:user.id,environment,active,accepted:body?.action==='verify',transactionId:'456',verification:{accountId:user.id,status:active?'subscribed':'inactive',expiresAtMs:Date.now()+10000,validUntilMs:Date.now()+1000}}};}}};
 const localStorage={getItem:()=>null,setItem(){},removeItem(){}};
 await vm.runInNewContext(source,{window,document,createClient:()=>client,subscriptionPlans,console,createPaidRuntime,localStorage,
   createWorkspaceCoordinator:()=>({initialize:async()=>{},flush:async()=>{},markDirty(){},stop(){}}),
   applyAccessUI(){},setInterval(){},clearTimeout(){},setTimeout(){},MutationObserver:class{observe(){}},location:{reload(){}}});
 const submit=async id=>{$(id).onsubmit({preventDefault(){}});await flush();};
 return {$,calls,submit};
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
test('web retains existing creation and password sign-in forms',async()=>{
 const {$,calls,submit}=await start({ios:false});
 assert.equal($('nativeWelcome').hidden,true);
 assert.equal($('webAuthChoices').hidden,false);
 assert.equal($('cloudCodeFlow').hidden,false);
 $('cloudChooseSignIn').onclick();assert.equal($('cloudPasswordLogin').hidden,false);
 $('cloudChooseCreate').onclick();$('cloudEmail').value=user.email;await submit('cloudSendCode');
 assert.equal(calls[0][1].options.shouldCreateUser,true);
 $('cloudCode').value='123456';await submit('cloudVerifyCode');
 assert.equal($('cloudSetPassword').hidden,false);
});

test('new native users can supply or skip basic contact info; returning customers are not prompted again',async()=>{
 const signIn=async setup=>{
  const {$,submit}=setup;$('nativeContinueEmail').onclick();$('cloudEmail').value=user.email;await submit('cloudSendCode');$('cloudCode').value='123456';await submit('cloudVerifyCode');
 };
 const fresh=await start();await signIn(fresh);
 assert.equal(fresh.$('profileDetails').open,true);assert.equal(fresh.$('skipProfileDetails').hidden,false);
 fresh.$('profileFirstName').value='Sample';fresh.$('profileLastName').value='Driver';fresh.$('profilePhone').value='';
 await fresh.submit('profileNameForm');
 const saved=fresh.calls.find(c=>c[0]==='profile')[1];
 assert.equal(saved.first_name,'Sample');assert.equal(saved.last_name,'Driver');assert.equal(saved.phone,'');assert.equal(saved.contact_details_completed,true);
 assert.equal(fresh.$('profileDetails').open,false);
 const skipped=await start();await signIn(skipped);skipped.$('skipProfileDetails').onclick();await flush();
 assert.equal(skipped.calls.find(c=>c[0]==='profile')[1].contact_details_completed,true);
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
 assert.match(fresh.$('cloudStatus').textContent,/150 characters/);assert.equal(fresh.calls.filter(c=>c[0]==='profile').length,1);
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
 saved=skipped.calls.find(c=>c[0]==='profile')[1];assert.equal(saved.contact_details_completed,true);assert.ok(columns.every(col=>!(col in saved)));assert.equal(skipped.$('profileAddressLine1').value,'');
});
test('web registration keeps address fields hidden until verified account setup finishes',async()=>{
 const { $,calls,submit }=await start({ios:false});
 $('cloudEmail').value=user.email;await submit('cloudSendCode');assert.equal($('driverProfile').hidden,true);
 $('cloudCode').value='123456';await submit('cloudVerifyCode');assert.equal($('driverProfile').hidden,true);
 $('cloudNewPassword').value=$('cloudConfirmPassword').value='safe test password 123';await submit('cloudSetPassword');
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
 assert.match($('nativeSubscriptionStatus').textContent,/test subscription is active/);
});
test('sandbox UI refuses a production verification response',async()=>{
 const {$,calls,submit}=await start({store:true,environment:'Production'});
 $('nativeContinueEmail').onclick();$('cloudEmail').value=user.email;
 await submit('cloudSendCode');$('cloudCode').value='123456';await submit('cloudVerifyCode');
 assert.equal($('nativePlans').children.length,0);
 assert.match($('nativeSubscriptionStatus').textContent,/unavailable/);
 assert.equal(calls.filter(c=>c[0]==='purchase').length,0);
});

test('production checkout uses annual offer only after matching production verification',async()=>{
 const { $,calls,submit }=await start({store:true,billingMode:'Production',nativeEnv:'Production',environment:'Production',purchaseResult:{status:'verified',transaction:{transactionId:'456',signedTransaction:'fixture'}}});
 $('nativeContinueEmail').onclick();$('cloudEmail').value=user.email;
 await submit('cloudSendCode');$('cloudCode').value='123456';await submit('cloudVerifyCode');
 assert.equal($('nativePlans').children[2].textContent,'Subscribe annually');
 $('nativePlans').children[2].onclick();await flush();
 assert.ok(calls.find(x=>x[0]==='purchase'&&x[1]===annualId));
 assert.ok(calls.find(x=>x[0]==='finish'&&x[1]==='456'));
 assert.match($('nativeSubscriptionStatus').textContent,/Your subscription is active/);
});
test('production-capable build accepts verified Apple review sandbox without live-charge language',async()=>{
 const {$,submit}=await start({store:true,billingMode:'Production',nativeEnv:'Sandbox',environment:'Sandbox',purchaseResult:{status:'verified',transaction:{transactionId:'456',signedTransaction:'fixture'}}});
 $('nativeContinueEmail').onclick();$('cloudEmail').value=user.email;
 await submit('cloudSendCode');$('cloudCode').value='123456';await submit('cloudVerifyCode');
 $('nativePlans').children[0].onclick();await flush();
 assert.match($('nativeSubscriptionStatus').textContent,/No real charge/);
});
