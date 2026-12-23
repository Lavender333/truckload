const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.env.TRUCKLOAD_DIST || 'dist');
const out=path.resolve(process.env.SCREENSHOT_OUTPUT || 'subscription-review-captures');
fs.mkdirSync(out,{recursive:true});
const user={id:'11111111-1111-4111-8111-111111111111',email:'reviewer@example.com',aud:'authenticated',role:'authenticated',email_confirmed_at:new Date().toISOString()};
const jwt=[{alg:'HS256',typ:'JWT'},{sub:user.id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'test'].map(x=>Buffer.from(typeof x==='string'?x:JSON.stringify(x)).toString('base64url')).join('.');
const session={access_token:jwt,refresh_token:'fixture-not-real',expires_in:3600,expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user};
(async()=>{
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:['--no-sandbox']});
 for (const eligible of [true,false]) {
 const page=await browser.newPage({viewport:{width:440,height:956},deviceScaleFactor:3,isMobile:true,hasTouch:true,colorScheme:'light'});
 page.on('pageerror',e=>console.error('page error:',e.message));
 await page.addInitScript(({session,eligible})=>{
  const storage=new Map([['truckload-native-auth-v1',JSON.stringify(session)]]);
  window.Capacitor={getPlatform:()=> 'ios',Plugins:{TruckloadNative:{
   capabilities:async()=>({appleSignIn:false,subscriptions:true,subscriptionSandboxOnly:true,haptics:true}),
   sessionGet:async({key})=>({value:storage.get(key)||null}),sessionSet:async({key,value})=>{storage.set(key,value);},sessionRemove:async({key})=>{storage.delete(key);},
   restore:async()=>({transactions:[],otherAccount:false}),products:async()=>({products:[
    {id:'online.truelavender.truckload.monthly',period:'month',price:'$4.99',offerConfigured:true,trial:eligible},
    {id:'online.truelavender.truckload.annual',period:'year',price:'$49.99',offerConfigured:false,trial:false}
    ]}),haptic:async()=>({}),manage:async()=>({}),purchase:async()=>{throw Error('Test fixture; purchases disabled.');}
  }}};
 },{session,eligible});
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url()),p=url.pathname;
  if(url.hostname==='truckload-review.test'){
   if(p==='/cloud-config.js')return route.fulfill({contentType:'application/javascript',body:"window.TRUCKLOAD_CLOUD={enabled:true,url:'https://fixture.supabase.co',publishableKey:'sb_publishable_fixture'}"});
   const file=path.join(root,p==='/'?'index.html':p);
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
   const contentType=({'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css','.json':'application/json','.woff2':'font/woff2','.png':'image/png'})[path.extname(file)];
   return route.fulfill({path:file,...(contentType?{contentType}:{})});
  }
  if(url.hostname==='fixture.supabase.co'){
   if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
   let body;
   if(p==='/auth/v1/user')body=user;
   else if(p==='/auth/v1/token')body=session;
   else if(p==='/functions/v1/verify-apple-subscription')body={ready:true,environment:'Sandbox',accountId:user.id,active:false};
   else if(p==='/functions/v1/app-inbox')body={rows:[]};
   else if(p==='/rest/v1/driver_profiles')body=[{status:'active',contact_details_completed:true,first_name:'',last_name:''}];
   else body=[];
   return route.fulfill({contentType:'application/json',body:JSON.stringify(body),headers:{'access-control-allow-origin':'*'}});
  }
  return route.abort();
 });
 await page.goto('https://truckload-review.test/#account');
 await page.evaluate(()=>{if(typeof tab==='function')tab('account')});
 await page.locator('#nativePlans button').first().waitFor({state:'visible',timeout:15000});
 assert.equal(await page.locator('#nativePlans button').count(),2);
 console.log(await page.locator('#nativeSubscription').innerText());
 await page.evaluate(()=>{document.querySelector('#nativeSubscription').scrollIntoView({block:'center'});});
 await page.waitForTimeout(500);
 await page.screenshot({path:path.join(out,eligible?'Truckload-Monthly-Subscription-UI.png':'Truckload-Annual-Subscription-UI.png'),animations:'disabled'});
 await page.close();
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
