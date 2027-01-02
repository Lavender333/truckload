import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs';
import {isOwnedSubscription,isActiveSubscription} from '../supabase/functions/verify-apple-subscription/policy.mjs';
const source=fs.readFileSync(new URL('../dist/native-experience.js',import.meta.url),'utf8');
test('browser has no native purchase or sign-in; haptics are silent',async()=>{
 const window={};vm.runInNewContext(source,{window});
 assert.equal(window.TruckloadNative.isIOS,false);
 assert.equal((await window.TruckloadNative.capabilities()).subscriptions,false);
 window.TruckloadNative.haptic('success');
 await assert.rejects(window.TruckloadNative.purchase('id','account'));
});
test('native adapter passes account and product, and only uses secure storage bridge',async()=>{
 const calls=[];const plugin={capabilities:async()=>({appleSignIn:true}),purchase:async args=>{calls.push(args);return {status:'pending'};},sessionGet:async()=>({value:'session'}),sessionSet:async args=>calls.push(args),haptic:async args=>calls.push(args)};
 const window={Capacitor:{getPlatform:()=> 'ios',Plugins:{TruckloadNative:plugin}}};vm.runInNewContext(source,{window});
 const n=window.TruckloadNative;assert.equal((await n.capabilities()).appleSignIn,true);
 assert.equal((await n.purchase('product','account')).status,'pending');
 assert.equal(calls[0].accountId,'account');assert.equal(calls[0].productId,'product');
 assert.equal(await n.storage.getItem('key'),'session');await n.storage.setItem('key','session');assert.equal(calls[1].value,'session');
 n.haptic('success');await Promise.resolve();assert.equal(calls[2].kind,'success');
});
const account='b7e8707e-5bce-4764-98e3-c63d99c46e6e';
const transaction={bundleId:'online.truelavender.truckload',environment:'Sandbox',appAccountToken:account,productId:'online.truelavender.truckload.monthly',type:'Auto-Renewable Subscription',originalTransactionId:'123',transactionId:'456',expiresDate:2000};
test('verified ownership rejects another account, environment, product and missing token',()=>{
 assert.ok(isOwnedSubscription(transaction,account,'Sandbox'));
 for(const changes of [{appAccountToken:'other'},{environment:'Production'},{productId:'wrong'},{appAccountToken:undefined},{bundleId:'different'}])assert.equal(isOwnedSubscription({...transaction,...changes},account,'Sandbox'),false);
});
test('subscription access rejects expired, revoked, upgraded, billing retry and unrelated grace',()=>{
 assert.ok(isActiveSubscription(transaction,1,null,1000));
 assert.equal(isActiveSubscription(transaction,1,null,2000),false);
 assert.equal(isActiveSubscription({...transaction,revocationDate:100},1,null,1000),false);
 assert.equal(isActiveSubscription({...transaction,isUpgraded:true},1,null,1000),false);
 assert.equal(isActiveSubscription(transaction,3,null,1000),false);
 assert.ok(isActiveSubscription(transaction,4,{originalTransactionId:'123',gracePeriodExpiresDate:3000},2500));
 assert.equal(isActiveSubscription(transaction,4,{originalTransactionId:'other',gracePeriodExpiresDate:3000},2500),false);
});
test('native Apple sign-in defaults on; subscriptions remain disabled and sandbox-only until release preparation',()=>{
 const plist=fs.readFileSync(new URL('../ios/App/App/Info.plist',import.meta.url),'utf8');
 assert.match(plist,/<key>TruckloadAppleSignInEnabled<\/key>\s*<true\/>/);
 assert.match(plist,/<key>TruckloadSubscriptionsEnabled<\/key>\s*<false\/>/);
 assert.match(plist,/<key>TruckloadSubscriptionSandboxOnly<\/key>\s*<true\/>/);
});
