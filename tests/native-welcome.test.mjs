import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/cloud-account.js',import.meta.url),'utf8').replace(/^import .*?;\s*/,'');
const html=fs.readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
const user={id:'account-1',email:'driver@example.com',is_anonymous:false};
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function start({ios=true,apple=false,appleResult={status:'cancelled'}}={}){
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
 const from=()=>({select(){return this;},eq(){return this;},maybeSingle:async()=>({data:null}),order(){return this;},limit:async()=>({data:[]})});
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
