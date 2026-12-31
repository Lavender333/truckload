import test from 'node:test';
import assert from 'node:assert/strict';
import {verifiedSubscription,inactiveVerification} from '../supabase/functions/verify-apple-subscription/policy.mjs';
import {subscriptionAccess} from '../src/subscription-access.mjs';
const account='abc123', now=1800000000000, env='Sandbox';
const tx={bundleId:'online.truelavender.truckload',environment:env,appAccountToken:account,
 productId:'online.truelavender.truckload.monthly',type:'Auto-Renewable Subscription',originalTransactionId:'1234',transactionId:'5678',expiresDate:now+3600000};
const verify=(t=tx,status=1,renewal)=>verifiedSubscription(t,status,renewal,account,env,now);
const access=verification=>subscriptionAccess({accountId:account,environment:env,verification:verification?{...verification,environment:env}:verification,nowMs:now});
test('signed free trial and paid period distinguish access, bounded by verification TTL',()=>{
 const trial=verify({...tx,offerDiscountType:'FREE_TRIAL'});
 assert.equal(trial.status,'trial');assert.equal(trial.validUntilMs,now+300000);assert.equal(access(trial).canCreateTrips,true);
 const annual=verify({...tx,productId:'online.truelavender.truckload.annual',offerDiscountType:'PAY_UP_FRONT',expiresDate:now+2000});
 assert.equal(annual.status,'subscribed');assert.equal(annual.validUntilMs,now+2000);
});
test('revoked, upgraded, expired, billing retry and wrong owner/environment/product fail closed',()=>{
 for(const t of [{...tx,revocationDate:now},{...tx,isUpgraded:true},{...tx,expiresDate:now},{...tx,appAccountToken:'different'},{...tx,environment:'Production'},{...tx,productId:'other'}])assert.equal(verify(t),null);
 for(const status of [2,3,5,undefined])assert.equal(verifiedSubscription(tx,status,undefined,account,env,now),null);
});
test('grace period requires matching original transaction and future signed expiry',()=>{
 const expired={...tx,expiresDate:now-1,offerDiscountType:'FREE_TRIAL'};
 const renewal={originalTransactionId:tx.originalTransactionId,gracePeriodExpiresDate:now+20000};
 assert.equal(verify(expired,4,renewal).status,'subscribed');
 assert.equal(verify(expired,4,{...renewal,originalTransactionId:'999'}),null);
 assert.equal(verify(expired,4,{...renewal,gracePeriodExpiresDate:now}),null);
});
test('inactive, stale or foreign verification cannot authorize paid edits but retains record access',()=>{
 const inactive=access(inactiveVerification(account,now)); assert.equal(inactive.canCreateTrips,false);assert.equal(inactive.canExportRecords,true);
 for(const verification of [{...verify(),accountId:'different'},{...verify(),validUntilMs:now},null]){
 const result=access(verification);assert.equal(result.canCreateTrips,false);assert.equal(result.canExportRecords,true);
 }
});

