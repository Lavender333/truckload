// Local Chromium regression; no traffic to production services.
const {chromium}=require('playwright');
const {createServer}=require('node:http');
const {readFile}=require('node:fs/promises');
const {resolve,extname,sep}=require('node:path');
const assert=require('node:assert/strict');
const root=resolve('dist'),types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.mjs':'text/javascript','.ttf':'font/ttf'};
const server=createServer(async(req,res)=>{try{const url=new URL(req.url,'http://localhost');const file=resolve(root,'.'+(url.pathname==='/'?'/index.html':url.pathname));if(!file.startsWith(root+sep))throw Error();res.setHeader('Content-Type',types[extname(file)]||'application/octet-stream');res.end(await readFile(file));}catch{res.statusCode=404;res.end();}});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));const origin='http://127.0.0.1:'+server.address().port;
 const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:390,height:844}});page.setDefaultTimeout(8000);
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
 await page.goto(origin);
 assert(await page.locator('#dashboard').isVisible());
 await page.locator('nav [data-tab=plan]').click();
 assert.equal(await page.locator('#result').isVisible(),false);
 assert.equal(await page.locator('#loadDetails').evaluate(e=>e.open),false);
 assert.equal(await page.locator('#target').isVisible(),false);
 assert.equal(await page.locator('#price').isVisible(),false);
 await page.locator('#uploadPanel>summary').click();assert(await page.locator('#rateconCameraButton').isVisible());assert(await page.locator('#rateconPhotoButton').isVisible());assert(await page.locator('#rateconPdfButton').isVisible());
 const manual=page.locator('#manualEntry');const tap=await manual.boundingBox();
 await page.mouse.move(tap.x+tap.width/2,tap.y+tap.height/2);await page.mouse.down();await page.waitForTimeout(130);
 assert.match(await manual.evaluate(e=>getComputedStyle(e).transform),/matrix\(0\.97,/);await page.mouse.up();assert.equal(await page.locator('#uploadPanel').evaluate(e=>e.open),false);
 await page.fill('#origin','Atlanta');await page.fill('#destination','Orlando');await page.fill('#pay','2200');await page.fill('#miles','700');await page.fill('#deadhead','50');await page.fill('#days','2');
 assert(await page.locator('#result').isVisible());
 assert.equal(await page.locator('#result').evaluate(e=>getComputedStyle(e).animationDuration),'0.25s');
 const result=await page.evaluate(()=>({net:last.net,mile:last.netMile,days:last.days,cost:last.cost}));
 assert.equal(await page.locator('#runningExpenses').textContent(),await page.evaluate(n=>money(n),result.cost));
 assert.equal(await page.locator('#tripExpenses').evaluate(e=>e.open),false);
 assert.equal(await page.locator('#tripExpenses>summary').evaluate(e=>getComputedStyle(e,'::after').content),'"+"');
 assert.equal(await page.locator('#tripExpenses>summary').evaluate(e=>{e.click();return document.getElementById('expenseContents').getAnimations()[0].effect.getTiming().duration;}),200);assert.equal(await page.locator('#tripExpenses>summary').evaluate(e=>getComputedStyle(e,'::after').content),'"−"');
 await page.waitForFunction(()=>!document.getElementById('expenseContents').getAnimations().length);await page.fill('#tolls','35');assert.equal(await page.locator('#runningExpenses').textContent(),await page.evaluate(n=>money(n+35),result.cost));await page.fill('#tolls','0');await page.locator('#tripExpenses>summary').click();
 assert.equal(await page.locator('#liveProfit').textContent(),await page.evaluate(n=>money(n),result.net));
 assert.match(await page.locator('#result').textContent(),/Profit \/ day/);
 await page.locator('#loadDetails>summary').click();await page.fill('#target','3');assert.match(await page.locator('.target-verdict').textContent(),/Below your target/);await page.fill('#target','1');assert.match(await page.locator('.target-verdict').textContent(),/Meets your target/);await page.locator('#loadDetails>summary').click();
 assert.equal(await page.locator('#result .metrics b').nth(1).textContent(),await page.evaluate(n=>money(n),result.net/result.days));
 await page.fill('#pay','100');assert(await page.locator('.loss-amount').isVisible());
 await page.fill('#pay','');assert.equal(await page.locator('#result').isVisible(),false);
 await page.fill('#pay','2200');assert(await page.locator('#result').isVisible());
 await page.locator('#tripForm button[type=submit]').click();await page.locator('#saveTrip').click();
 assert.equal(await page.locator('#saveTrip').textContent(),'Saved ✓');
 await page.waitForFunction(()=>document.getElementById('saveTrip')?.textContent==='Estimate saved');
 await page.locator('#tripForm button[type=submit]').click();assert(await page.locator('#saveTrip').isDisabled());
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sagi-trips')).length),1);
 await page.fill('#pay','2300');assert.equal(await page.locator('#saveTrip').isDisabled(),false);
 await page.evaluate(()=>markFormSaved($('tripForm')));
 for(const width of [320,375,390,430,768,1024,1440]){
  await page.setViewportSize({width,height:844});
  for(const theme of ['light','dark']){
   await page.evaluate(t=>document.documentElement.dataset.theme=t,theme);
   await page.evaluate(()=>window.scrollTo(0,0));
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),width+' '+theme+' overflow');
   const targets=await page.locator('#plan input:visible:not([type=file]),#manualEntry,#uploadPanel>summary').evaluateAll(es=>es.map(e=>[e.getBoundingClientRect().height,parseFloat(getComputedStyle(e).fontSize)]));
   assert(targets.every(([h,f])=>h>=44&&f>=16),JSON.stringify(targets));
   if(width<=790){const b=await page.locator('nav').boundingBox();assert(b.y+b.height<=844&&b.y>740);}
  }
 }
 await page.setViewportSize({width:390,height:844});await page.evaluate(()=>{document.documentElement.dataset.theme='light';window.scrollTo(0,0)});
 await page.locator('#pay').blur();
 await page.waitForTimeout(3200);
 const actionBox=await page.locator('.estimate-actions').boundingBox(),navBox=await page.locator('nav').boundingBox();
 assert(actionBox.y+actionBox.height<=navBox.y+2,'Sticky estimate must stay above navigation');
 await page.screenshot({path:'/tmp/truckload-usability-mobile.png',fullPage:true});
 const nav=page.locator('nav');const initialX=await nav.evaluate(e=>e.style.getPropertyValue('--tab-x'));
 await page.locator('nav [data-tab=account]').click();assert(await page.locator('#account').isVisible());
 assert.notEqual(await nav.evaluate(e=>e.style.getPropertyValue('--tab-x')),initialX);
 assert.match(await nav.evaluate(e=>getComputedStyle(e,'::before').transitionDuration),/0.15s/);
 assert.equal(await page.locator('#cloudDeletion').isVisible(),false);
 assert.deepEqual(await page.locator('#appearanceChoice option').evaluateAll(es=>es.map(e=>e.value)),['light','dark']);
 await page.locator('#appearanceChoice').selectOption('dark');assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
 assert.equal(await page.evaluate(()=>localStorage.getItem('truckload-appearance-v1')),'dark');
 await page.locator('#appearanceChoice').selectOption('light');assert.equal(await page.locator('html').getAttribute('data-theme'),'light');
 assert.equal(await page.evaluate(()=>localStorage.getItem('truckload-appearance-v1')),'light');

 assert.equal(await page.locator('#analyticsPreferences').evaluate(e=>e.closest('.page').id),'account');
 await page.locator('#analyticsPreferences').click();assert(await page.locator('#analyticsConsent').isVisible());
 assert(await page.locator('#cloudDeletion').evaluate(e=>e===e.parentElement.lastElementChild));
 // Reduced motion: instant details, no result or tab motion, saving feedback remains.
 await page.emulateMedia({reducedMotion:'reduce'});
 await page.locator('nav [data-tab=plan]').click();
 assert.equal(await page.locator('#result').evaluate(e=>getComputedStyle(e).animationName),'none');
 assert.equal(await nav.evaluate(e=>getComputedStyle(e,'::before').transitionDuration.split(',')[0]),'0s');
 await page.locator('#tripExpenses>summary').click();assert.equal(await page.locator('#tripExpenses').evaluate(e=>e.open),true);
 assert.equal(await page.locator('#expenseContents').evaluate(e=>e.getAnimations().length),0);
 await page.locator('#tripExpenses>summary').click();assert.equal(await page.locator('#tripExpenses').evaluate(e=>e.open),false);
 await page.locator('#tripForm button[type=submit]').click();await page.locator('#saveTrip').click();assert.equal(await page.locator('#saveTrip').textContent(),'Saved ✓');
 // Simulate an OCR failure and retry using a local mock reader, not production OCR.
 await page.route('**/document-reader.mjs?*',r=>r.fulfill({contentType:'text/javascript',body:
  "export async function readDocument(bytes,type,o){o.onProgress('Reading page 1 of 1…');await new Promise(r=>setTimeout(r,500));if(!window.__scanTestSuccess)throw Error('Synthetic scan failure');return {text:'Total rate: $2200\\nPickup: Atlanta, GA\\nDelivery: Orlando, FL\\nMiles: 700',note:'Test document',ocrPages:0};}"}));
 await page.emulateMedia({reducedMotion:'no-preference'});
 await page.locator('#uploadPanel>summary').click();
 await page.locator('#rateconFile').setInputFiles({name:'test.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 synthetic test')});
 await page.locator('#rateconProgress').waitFor({state:'visible'});assert(await page.locator('#rateconProgress progress').isVisible());
 await page.locator('#rateconRecovery').waitFor({state:'visible'});await page.locator('#rateconProgress').waitFor({state:'hidden'});
 assert.match(await page.locator('#rateconStatus').textContent(),/Synthetic scan failure/);
 assert(await page.locator('#retryFailedScan').isVisible());assert(await page.locator('#manualAfterScan').isVisible());
 page.once('dialog',d=>d.accept());await page.locator('#retryFailedScan').click();
 await page.emulateMedia({reducedMotion:'reduce'});
 assert(await page.locator('#rateconProgress').isVisible());assert.equal(await page.locator('#rateconProgress progress').isVisible(),false);
 await page.locator('#rateconRecovery').waitFor({state:'visible'});await page.locator('#rateconProgress').waitFor({state:'hidden'});
 await page.locator('#manualAfterScan').click();assert.equal(await page.locator('#uploadPanel').evaluate(e=>e.open),false);
 assert.equal(await page.locator('#origin').evaluate(e=>document.activeElement===e),true);
 await page.locator('#uploadPanel>summary').click();await page.evaluate(()=>window.__scanTestSuccess=true);
 page.once('dialog',d=>d.accept());await page.locator('#retryFailedScan').click();
 await page.locator('#rateconProgress').waitFor({state:'hidden'});
 assert.equal(await page.locator('#rateconRecovery').isVisible(),false);
 assert.match(await page.locator('#rateconStatus').textContent(),/Document read.*automatically saved/);
 const imported=await page.evaluate(()=>JSON.parse(localStorage.getItem('sagi-trips')).filter(t=>t.importedFromScan));
 assert.equal(imported.length,1);assert.equal(imported[0].origin,'Atlanta, GA');assert.equal(imported[0].destination,'Orlando, FL');
 assert.equal(await page.locator('#origin').inputValue(),'Atlanta, GA');assert.equal(await page.locator('#destination').inputValue(),'Orlando, FL');
 await page.locator('nav [data-tab=dashboard]').click();
 assert.match(await page.locator('#dashboardTotals').textContent(),/Pending load pay/);
 assert.match(await page.locator('#dashboardTotals').textContent(),/Atlanta, GA.*Orlando, FL/);
 await page.locator('nav [data-tab=plan]').click();
 await page.locator('#rateconFile').setInputFiles({name:'test.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 synthetic test')});
 await page.locator('#rateconProgress').waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sagi-trips')).filter(t=>t.importedFromScan).length),1);
 
 assert.deepEqual(errors,[]);
 console.log('PASS: scan/manual choice, optional fields, live profit/mile/day, loss, invalid recovery, duplicate save prevention, seven widths and two themes, mobile nav, account-only controls, reduced motion, timed save feedback and synthetic scan failure/retry.');
 }finally{await browser.close();server.close();}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});

