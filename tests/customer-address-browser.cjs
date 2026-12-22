// Local-only UI regression with synthetic fixtures and all non-local network mocked/blocked.
// Run: node tests/customer-address-browser.cjs (requires Playwright + Chromium).
// Optional CHROMIUM_PATH=/usr/bin/chromium for system Chromium.
const {chromium}=require('playwright');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const {resolve,extname,sep}=require('node:path');
const assert=require('node:assert/strict');
const root=resolve('dist'),contentTypes={'.html':'text/html','.js':'text/javascript','.css':'text/css','.mjs':'text/javascript','.ttf':'font/ttf'};
const user={id:'11111111-1111-4111-8111-111111111111',email:'driver@example.test',aud:'authenticated',role:'authenticated',email_confirmed_at:new Date().toISOString()};
const jwt=[{alg:'HS256',typ:'JWT'},{sub:user.id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'test'].map(x=>Buffer.from(typeof x==='string'?x:JSON.stringify(x)).toString('base64url')).join('.');
const server=createServer(async(req,res)=>{
 try{const url=new URL(req.url,'http://localhost');const file=resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));if(!file.startsWith(root+sep))throw Error();res.setHeader('Content-Type',contentTypes[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.statusCode=404;res.end();}
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(10000);
 let profile=null,denied=true,failSave=false;const writes=[],errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',async route=>{
  const req=route.request(),url=new URL(req.url());
  if(url.origin===origin){
   if(url.pathname==='/cloud-config.js')return route.fulfill({contentType:'text/javascript',body:"window.TRUCKLOAD_CLOUD={enabled:true,url:'https://test.supabase.co',publishableKey:'sb_publishable_test'}"});
   return route.continue();
  }
  if(url.hostname==='status.supabase.com')return route.fulfill({json:{incidents:[]}});
  if(url.hostname!=='test.supabase.co')return route.abort();
  let body={},status=200;const method=req.method(),path=url.pathname;
  const headers={'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,PATCH,PUT,OPTIONS'};
  if(method==='OPTIONS')return route.fulfill({status:204,headers});
  if(path==='/auth/v1/otp'||path==='/auth/v1/logout')body={};
  else if(path==='/auth/v1/token'||path==='/auth/v1/verify')body={access_token:jwt,refresh_token:'test-refresh',expires_in:3600,token_type:'bearer',user};
  else if(path==='/auth/v1/user')body=user;
  else if(path==='/rest/v1/driver_profiles'){
   if(method==='GET')body=profile?[profile]:[];
   else if(failSave){status=503;body={message:'Unavailable'};}
   else{const changes=req.postDataJSON();writes.push(changes);profile={status:'active',...(profile||{}),...changes};body=profile;}
  }
  else if(path==='/rest/v1/driver_backups'||path==='/rest/v1/deletion_requests')body=[];
  else if(path==='/functions/v1/public-stats')body={registered:1};
  else if(path==='/functions/v1/app-inbox')body={rows:[]};
  else if(path==='/functions/v1/admin-dashboard'){
   if(denied){status=403;body={error:'Denied'};}
   else{const action=req.postDataJSON().action,now=new Date().toISOString();
    if(action==='metrics')body={days:30,checkedAt:now,daily:[],visits:0,visitors:0,registeredTotal:1,registeredNew:1,visitsToday:0,registeredToday:1};
    else if(action==='overview')body={driverCount:1,activeDrivers:1,archivedDrivers:0,newDrivers:1,backupCount:0,pendingRequests:0,pendingSupport:0,driverTotal:1,drivers:[{id:user.id,email:user.email,address_line1:'<img src=x onerror=alert(1)>',address_city:'Montréal',address_postal_code:'H2X 1Y4',address_country:'Canada'}],health:{emailFailures24h:0,backupFailures24h:0,supportEmailFailures:0},checkedAt:now};
    else if(action==='list')body={requests:[],total:0,backupCount:0};else body={rows:[],total:0};
   }
  }else{status=404;body={error:'Unexpected test endpoint'};}
  return route.fulfill({status,headers,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto(origin+'/#account');
 await page.evaluate(()=>tab('account'));
 assert.equal(await page.locator('#driverProfile').isVisible(),false);
 await page.fill('#cloudEmail',user.email);await page.locator('#cloudSendCode button').click();
 await page.fill('#cloudCode','123456');await page.locator('#cloudVerifyCode button.primary').click();
 await page.fill('#cloudNewPassword','test password 123456');await page.fill('#cloudConfirmPassword','test password 123456');await page.locator('#cloudSetPassword button').first().click();
 await page.waitForFunction(()=>!document.querySelector('#driverProfile').hidden&&!document.querySelector('#saveProfileDetails').disabled);
 assert.equal(await page.locator('#profileAddressDetails').evaluate(e=>e.open),false);
 assert.equal(await page.locator('#profileAddressLine1').isVisible(),false);
 await page.locator('#profileAddressDetails > summary').click();
 const fields=['profileAddressLine1','profileAddressLine2','profileAddressCity','profileAddressRegion','profileAddressPostal','profileAddressCountry'];
 for(const id of fields)assert(await page.locator('#'+id).isVisible());
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 await page.fill('#profileAddressLine1','  123 Example Rd  ');await page.fill('#profileAddressPostal','H2X 1Y4');
 failSave=true;await page.click('#saveProfileDetails');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('not saved'));
 assert.equal(await page.inputValue('#profileAddressLine1'),'  123 Example Rd  ');assert.equal(writes.length,0);failSave=false;
 await page.click('#saveProfileDetails');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent==='Contact information saved.'&&!document.querySelector('#saveProfileDetails').disabled&&!document.querySelector('#profileDetails').open);
 assert.equal(writes[0].address_line1,'123 Example Rd');assert.equal(writes[0].address_postal_code,'H2X 1Y4');assert.equal(writes[0].first_name,'');
 await page.locator('#profileSummary').click();await page.locator('#profileAddressDetails > summary').click();assert.equal(await page.inputValue('#profileAddressLine1'),'123 Example Rd');
 for(const id of fields)await page.fill('#'+id,'');await page.click('#saveProfileDetails');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent==='Contact information saved.'&&!document.querySelector('#saveProfileDetails').disabled&&!document.querySelector('#profileDetails').open);
 assert.equal(writes.at(-1).address_line1,'');assert.equal(writes.at(-1).address_postal_code,'');
 await page.click('#cloudSignOut');await page.waitForFunction(()=>document.querySelector('#driverProfile').hidden);
 for(const id of fields)assert.equal(await page.inputValue('#'+id),'');
 await page.goto(origin+'/admin.html');const login=async()=>{await page.fill('#adminEmail',user.email);await page.locator('#adminSend button').click();await page.fill('#adminCode','123456');await page.locator('#adminVerify button').click();};
 await login();await page.waitForFunction(()=>document.querySelector('#adminStatus').textContent.includes('not accepted'));assert.equal(await page.locator('#adminPanel').isVisible(),false);
 denied=false;await login();await page.waitForFunction(()=>!document.querySelector('#adminPanel').hidden);
 assert.equal(await page.locator('#adminDrivers details').evaluate(e=>e.open),false);
 await page.locator('#adminDrivers details summary').click();assert.match(await page.locator('#adminDrivers').textContent(),/Montréal/);assert.match(await page.locator('#adminDrivers').textContent(),/<img src=x onerror=alert\(1\)>/);assert.equal(await page.locator('#adminDrivers img').count(),0);
 denied=true;await page.click('#adminRefresh');await page.waitForFunction(()=>document.querySelector('#adminPanel').hidden);
 assert.equal(await page.locator('#adminDrivers').textContent(),'');
 denied=false;await login();await page.waitForFunction(()=>!document.querySelector('#adminPanel').hidden);await page.click('#adminSignOut');await page.waitForFunction(()=>document.querySelector('#adminStatus').textContent==='Signed out.');
 assert.equal(await page.locator('#adminDrivers').textContent(),'');assert.deepEqual(errors,[]);
 console.log('PASS: 390px mobile registration, optional address, save failure/retry, clearing, sign-out; admin denial, safe rendering, revocation and sign-out.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>server.close());
