const { chromium, webkit }=require('playwright');
const assert=require('node:assert/strict');
const user={id:'11111111-1111-4111-8111-111111111111',email:'driver@example.com',aud:'authenticated',role:'authenticated',email_confirmed_at:new Date().toISOString()};
const jwt=[{alg:'HS256',typ:'JWT'},{sub:user.id,role:'authenticated',exp:Math.floor(Date.now()/1000)+3600},'test'].map(x=>Buffer.from(typeof x==='string'?x:JSON.stringify(x)).toString('base64url')).join('.');
(async()=>{for(const engine of [chromium,webkit]){
 const browser=await engine.launch();const page=await browser.newPage();let otpBodies=[],verifyBodies=[],passwordChanges=0,failPassword=false,requests=[],backup=null,uploads=0,conflict=false,failVerify=false,failRead=false,failDelete=false,cancel=false;const errors=[];
 page.on('pageerror',e=>errors.push(e.message));page.on('dialog',d=>cancel?d.dismiss():d.accept());
 await page.route('**/cloud-config.js',r=>r.fulfill({contentType:'application/javascript',body:"window.TRUCKLOAD_CLOUD={enabled:true,url:'https://test.supabase.co',publishableKey:'sb_publishable_test'}"}));
 await page.route('https://test.supabase.co/**',async r=>{
  const req=r.request(),path=new URL(req.url()).pathname,method=req.method();let body,status=200;
  if(path==='/auth/v1/verify'&&failVerify){status=400;body={msg:'Expired code'};}
  else if(path==='/rest/v1/driver_backups'&&method==='GET'&&failRead){status=503;body={message:'Unavailable'};}
  else if(path==='/functions/v1/delete-account'&&failDelete){status=500;body={error:'Unavailable'};}
  else if(path==='/functions/v1/app-inbox')body={rows:[],accepted:true};
  else if(path==='/auth/v1/otp'){otpBodies.push(req.postDataJSON());body={};}
  else if(path==='/auth/v1/verify'||path==='/auth/v1/token'){if(path==='/auth/v1/verify')verifyBodies.push(req.postDataJSON());body={access_token:jwt,refresh_token:'test-refresh',expires_in:3600,token_type:'bearer',user};}
  else if(path==='/auth/v1/user'){if(method==='PUT'&&failPassword){status=400;body={message:'Weak password'};}else{if(method==='PUT')passwordChanges++;body=user;}}
  else if(path==='/auth/v1/logout')body={};
  else if(path==='/rest/v1/deletion_requests')body=requests;
  else if(path==='/rest/v1/driver_backups'){
   if(method==='GET')body=backup?[backup]:[];
   else if(method==='POST'||method==='PATCH'){
    if(conflict){body=[];}else{uploads++;backup={...req.postDataJSON(),revision:uploads,saved_at:new Date().toISOString()};body=[backup];}
   }else if(method==='DELETE'){backup=null;body=[{user_id:user.id}];}
  }else if(path==='/functions/v1/delete-account'){const scope=req.postDataJSON().scope;if(!requests.some(r=>r.scope===scope))requests.push({id:'request-'+scope,scope,status:'received',created_at:new Date().toISOString(),review_note:''});body={requested:true};}
  else{status=404;body={error:'unexpected endpoint'};}
  await r.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});
 });
 await page.goto('http://127.0.0.1:8017');await page.click('#analyticsPreferences');await page.click('#analyticsDecline');await page.evaluate(()=>tab('plan'));await page.evaluate(()=>tab('account'));
 const signIn=async()=>{await page.click('#cloudChooseSignIn');await page.fill('#cloudLoginEmail',user.email);await page.fill('#cloudLoginPassword','a test password 123');await page.click('#cloudPasswordLogin button.primary');await page.waitForFunction(()=>!document.querySelector('#cloudSignedIn').hidden&&!document.querySelector('#cloudSave').disabled);if(!await page.locator('#cloudBackupOptions').evaluate(e=>e.open))await page.click('#cloudBackupOptions summary');};
 assert(await page.locator('#cloudSendCode').isVisible());assert.equal(await page.locator('#supportForm').isVisible(),false);assert.equal(await page.locator('#restorePurchases').isVisible(),false);
 failVerify=true;await page.fill('#cloudEmail',user.email);await page.click('#cloudSendCode button');await page.fill('#cloudCode','00000000');await page.click('#cloudVerifyCode button.primary');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('could not be verified'));assert.equal(await page.locator('#cloudSignedIn').isVisible(),false);failVerify=false;
 await page.click('#cloudResendCode');await page.fill('#cloudCode','123456');await page.click('#cloudVerifyCode button.primary');
 await page.waitForFunction(()=>!document.querySelector('#cloudSetPassword').hidden);
 assert.equal(await page.locator('#cloudSignedIn').isVisible(),false);
 await page.fill('#cloudNewPassword','a test password 123');await page.fill('#cloudConfirmPassword','a different password');await page.click('#cloudSetPassword button:not([type=button])');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('same password'));
 await page.fill('#cloudConfirmPassword','a test password 123');failPassword=true;await page.locator('#cloudSetPassword button').first().click();await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Password could not be saved'));assert(await page.locator('#cloudSetPassword').isVisible());failPassword=false;failRead=true;await page.locator('#cloudSetPassword button').first().click();
 await page.waitForFunction(()=>!document.querySelector('#cloudSignedIn').hidden);
 await page.waitForFunction(()=>!document.querySelector('#cloudSave').disabled);
 assert.equal(verifyBodies.at(-1).email,user.email);assert((await page.locator('#cloudStatus').textContent()).includes('Your account is ready'));failRead=false;await page.click('#cloudBackupOptions summary');await page.click('#cloudRefresh');await page.waitForFunction(()=>!document.querySelector('#cloudSave').disabled);
 assert.equal(passwordChanges,1);assert.equal(otpBodies[0].create_user,true);
 assert.equal(uploads,0);
 await page.click('#cloudSave');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Confirm the backup'));assert.equal(uploads,0);
 await page.evaluate(()=>{localStorage.setItem('sagi-trips','[{"id":"local-trip"}]');localStorage.setItem('truckload-business-expenses','[{"amount":25}]');});
 await page.locator('#cloudSignedIn > details:first-of-type > summary').click();
 await page.check('#cloudConsent');await page.click('#cloudSave');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Cloud backup saved'));
 assert.equal(uploads,1);assert(backup.payload.records['truckload-business-expenses']);
 // Download must contain the saved records; cancel must perform no upload.
 await page.locator('#cloudBackupOptions > summary').click();
 const downloaded=page.waitForEvent('download');await page.click('#cloudDownload');const file=await downloaded;
 const saved=JSON.parse(require('node:fs').readFileSync(await file.path(),'utf8'));assert.equal(saved.records['sagi-trips'],'[{"id":"local-trip"}]');
 cancel=true;await page.click('#cloudSave');await page.waitForFunction(()=>!document.querySelector('#cloudSave').disabled);assert.equal(uploads,1);cancel=false;
 failRead=true;await page.click('#cloudRefresh');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Could not check'));failRead=false;
 await page.click('#cloudSave');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Refresh cloud backup'));assert.equal(uploads,1);
 await page.click('#cloudRefresh');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('status refreshed'));
 conflict=true;await page.click('#cloudSave');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Another device'));assert.equal(uploads,1);conflict=false;
 await page.click('#cloudRestore');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('empty local storage'));assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sagi-trips'))[0].id),'local-trip');
 await page.click('#cloudRefresh');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('status refreshed'));
 cancel=true;await page.click('#cloudRequestBackup');await page.waitForFunction(()=>!document.querySelector('#cloudRequestBackup').disabled);assert.equal(requests.length,0);cancel=false;
 await page.click('#cloudRequestBackup');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Request received'));assert(backup);assert.equal(requests.length,1);
 await page.click('#cloudSignOut');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Signed out.'));assert(await page.evaluate(()=>localStorage.getItem('sagi-trips')));await signIn();
 // Restore onto empty storage, then verify records survive reload and session does not.
 await page.evaluate(()=>window.TruckloadBackup.keys.forEach(k=>localStorage.removeItem(k)));
 await page.locator('#cloudSignedIn > details').first().evaluate(el=>el.open=true);await page.locator('#cloudBackupOptions').evaluate(el=>el.open=true);
 await page.click('#cloudRestore');await page.waitForFunction(()=>document.querySelector('#cloudSignedIn').hidden);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sagi-trips'))[0].id),'local-trip');await page.evaluate(()=>tab('account'));await signIn();
 await page.locator('#cloudDeletion summary').click();await page.click('#cloudRequestAccount');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Confirm that'));assert(backup);await page.check('#cloudRequestConfirm');
 failDelete=true;await page.click('#cloudRequestAccount');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Request was not confirmed'));assert(backup);failDelete=false;
 await page.click('#cloudRequestAccount');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Request received'));assert(backup);assert.equal(requests.length,2);
 await page.click('#cloudRequestHistory summary');await page.click('#cloudRequestRefresh');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Request status refreshed'));assert.equal(await page.locator('#cloudRequests p').count(),2);
 await page.click('#cloudSignOut');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('Signed out.'));
 await page.click('#cloudForgotPassword');await page.fill('#cloudEmail',user.email);await page.click('#cloudSendCode button');await page.fill('#cloudCode','123456');await page.click('#cloudVerifyCode button.primary');await page.waitForFunction(()=>!document.querySelector('#cloudSetPassword').hidden);assert.equal(otpBodies.at(-1).create_user,false);await page.click('#cloudCancelPassword');await page.waitForFunction(()=>document.querySelector('#cloudStatus').textContent.includes('cancelled'));assert.equal(await page.locator('#cloudSignedIn').isVisible(),false);
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sagi-trips'))[0].id),'local-trip');assert.deepEqual(errors,[]);
 await browser.close();console.log(engine.name()+': all account buttons: OTP errors, consent, save/cancel, download, refresh/failure, conflicts, backup removal request/cancel, restore, logout and account request/failure passed');
}})().catch(e=>{console.error(e);process.exit(1)});
