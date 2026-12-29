const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict');
(async()=>{
for(const engine of [chromium,webkit]){
 const browser=await engine.launch({headless:true});
 const page=await browser.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:8017');
 assert.equal(await page.evaluate(()=>!!window.__truckloadGtmLoaded),false);
 await page.click('nav [data-tab=account]');await page.click('#analyticsPreferences');await page.click('#analyticsDecline');await page.evaluate(()=>tab('plan'));
 await page.reload();
 await page.click('nav [data-tab=plan]');
 assert.equal(await page.evaluate(()=>localStorage.getItem('truckload-analytics-consent-v1')),'denied');
 assert.equal(await page.evaluate(()=>!!window.__truckloadGtmLoaded),false);
 await page.fill('#origin','Atlanta');await page.fill('#destination','Orlando');await page.fill('#pay','2000');await page.fill('#miles','400');await page.click('#tripForm button[type="submit"]');await page.click('#saveTrip');
 assert.equal(await page.locator('#saveTrip').isDisabled(),true);assert(await page.locator('#viewSavedEstimate').isVisible());assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('sagi-trips')).length),1);await page.click('#viewSavedEstimate');assert(await page.locator('#saved').isVisible());
 assert.match(await page.textContent('#result'),/Profit/);
 await page.evaluate(()=>tab('saved'));assert.equal(await page.locator('.trip-status.estimate').textContent(),'Estimate');assert.equal(await page.locator('.trip-status.pending').textContent(),'Expenses Pending');assert(await page.getByText('Complete Trip & Enter Actual Expenses',{exact:true}).isVisible());
 await page.evaluate(()=>tab('account'));assert.match(await page.textContent('.account-notice'),/No account is required/);
 for(const width of [320,375,390,430,768,1024,1440]){
  await page.setViewportSize({width,height:900});
  if(width<=790){
   for(const id of ['plan','saved','dashboard','connections','account']){
    const target=page.locator('nav [data-tab="'+id+'"]');await target.click();
    assert(await page.locator('#'+id).isVisible());
    assert(await target.locator('.nav-icon').isVisible());assert.equal(await target.getAttribute('aria-current'),'page');
    const box=await target.boundingBox();assert(box.x>=0&&box.x+box.width<=width&&box.height>=44&&box.y+box.height<=900);
   }
   await page.click('nav [data-tab="dashboard"]');await page.click('[data-go="business"]');assert(await page.locator('#business').isVisible());
   assert.equal(await page.getAttribute('nav [data-tab="dashboard"]','aria-current'),'location');
   await page.click('#business [data-go="dashboard"]');assert(await page.locator('#dashboard').isVisible());
   await page.click('nav [data-tab="account"]');await page.click('[data-go="settings"]');assert(await page.locator('#settings').isVisible());
   assert.equal(await page.getAttribute('nav [data-tab="account"]','aria-current'),'location');
   await page.click('#settings [data-go="account"]');assert(await page.locator('#account').isVisible());
   await page.selectOption('#appearanceChoice','dark');assert.equal(await page.getAttribute('html','data-theme'),'dark');
   await page.selectOption('#appearanceChoice','light');assert.equal(await page.getAttribute('html','data-theme'),'light');
   assert(await page.locator('nav').evaluate(e=>e.scrollWidth<=e.clientWidth));
  }
  for(const tab of ['plan','connections','saved','dashboard','settings','business','account']){
   await page.evaluate(id=>window.tab(id),tab);
   await page.evaluate(()=>{document.querySelectorAll('.page:not([hidden]) details').forEach(x=>x.open=true);if(!document.querySelector('#plan').hidden)document.querySelector('#rateconReview').hidden=false;});
   const overflow=await page.evaluate(()=>[...document.querySelectorAll('.page:not([hidden]) input,.page:not([hidden]) select,.page:not([hidden]) .card,.page:not([hidden]) .result')].filter(x=>x.getClientRects().length).filter(x=>{const r=x.getBoundingClientRect();return r.right>innerWidth+1||r.left<0}).map(x=>x.id||x.className));
   assert.deepEqual(overflow,[],engine.name()+' '+width+' '+tab);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),tab+' page overflow');
  }
 }
 await page.evaluate(()=>tab('connections'));
 await page.click('[data-product="DEF"]');await page.fill('#purchaseGallons','10');await page.fill('#purchasePrice','4');
 assert.equal(await page.inputValue('#purchaseTotal'),'40.00');
 await page.click('#manualFuelForm button.primary');assert.match(await page.textContent('#fuelTotals'),/40.00/);
 await page.evaluate(()=>tab('business'));await page.fill('#expenseAmount','25');await page.click('#businessExpenseForm button.primary');
 await page.evaluate(()=>tab('dashboard'));assert.equal(await page.locator('#dashboardTotals .card').count(),2);
 assert.deepEqual(errors,[]);
 await page.evaluate(()=>{tab('plan');document.querySelector('#uploadPanel').open=true;document.querySelector('#rateconReview').hidden=false});
 await page.setViewportSize({width:390,height:844});
 await page.screenshot({path:'/tmp/truckload-'+engine.name()+'.png',fullPage:true});
 console.log(engine.name()+': all seven tabs fit 7 viewport sizes; fuel and business forms pass');
 await browser.close();
}
})().catch(e=>{console.error(e);process.exit(1)});

