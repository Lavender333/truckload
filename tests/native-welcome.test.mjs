import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/cloud-account.js',import.meta.url),'utf8').replace(/^import .*?;\s*/,'');
const html=fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const user={id:'account-1',email:'driver@example.com',is_anonymous:false};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function start({ios=true,apple=false,appleResult={status:'cancelled'},initialProfile=null}={}){
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id])=>[id,{
   value:'',textContent:'',hidden:false,disabled:false,checked:false,children:[],
   querySelectorAll:()=>[],setAttribute(){},replaceChildren(){this.children=[];},appendChild(n){this.children.push(n);},focus(){this.focused=true;}
 }]));
 const $=id=>{assert.ok(nodes.has(id),'Missing node: '+id);return nodes.get(id);};
 const calls=[];
 const auth={
   getSession:async()=>({data:{session:null}}),
   getUser:async()=>({data:{user}}),
   signInWithOtp:async args=>{calls.push(['otp',args]);return {data:{}};},
   verifyOtp:async args=>{calls.push(['verify',args]);return {data:{user}};},
   signInWithIdToken:async args=>{calls.push(['apple',args]);return {data:{user}};},
   signOut:async()=>({error:null})
 };
 let profile=initialProfile;
 const from=table=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:table==='driver_profiles'?profile:null}),order(){return this;},limit:async()=>({data:[]}),
   insert(changes){if(table==='driver_profiles'){profile={status:'active',...changes};calls.push(['profile',changes]);}return this;},
   update(changes){if(table==='driver_profiles'){profile={...profile,...changes};calls.push(['profile',changes]);}return this;},
   single:async()=>({data:profile})});
 const native={isIOS:ios,capabilities:async()=>({appleSignIn:apple,subscriptions:false}),haptic(){},signIn:async()=>appleResult,storage:{}};
 const document={getElementById:$,addEventListener(){},createElement:()=>({textContent:''})};
 const window={TruckloadNative:native,TRUCKLOAD_CLOUD:{enabled:true,url:'https://example.test',publishableKey:'public'}};
 const client={auth,from,functions:{invoke:async()=>({data:{rows:[]}})}};
 await vm.runInNewContext(source,{window,document,createClient:()=>client,console});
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
