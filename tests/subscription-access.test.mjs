import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionAccess} from '../src/subscription-access.mjs';
const nowMs=10000,accountId='driver-a',environment='Production';
const verified=(status,overrides={})=>({accountId,environment,status,validUntilMs:nowMs+1000,expiresAtMs:nowMs+10000,...overrides});
test('public paid-access model has no permanent free calculator',()=>{
 const access=subscriptionAccess({nowMs});
 assert.equal(access.screen,'sign-in');
 assert.equal(access.canUseCalculator,false);
 assert.equal(access.canCreateTrips,false);
 assert.equal(access.canViewRecords,false);
});
test('verified trial and current paid subscription unlock all tools',()=>{
 for(const status of ['trial','subscribed']){
  const access=subscriptionAccess({accountId,environment,nowMs,verification:verified(status)});
  for(const key of ['canUseCalculator','canScanDocuments','canCreateTrips','canEditRecords','canTrackFuel','canTrackBusinessCosts'])assert.equal(access[key],true);
  assert.equal(access.screen,'app');
 }
});
test('inactive/expired entitlement keeps records readable, exportable and account deletable',()=>{
 for(const verification of [verified('inactive'),verified('subscribed',{expiresAtMs:nowMs})]){
  const access=subscriptionAccess({accountId,environment,nowMs,verification});
  assert.equal(access.screen,'choose-plan');
  assert.equal(access.canUseCalculator,false);
  assert.equal(access.canEditRecords,false);
  assert.equal(access.canViewRecords,true);
  assert.equal(access.canExportRecords,true);
  assert.equal(access.canDeleteAccount,true);
  assert.equal(access.canRestorePurchases,true);
 }
});
test('missing, stale, mismatched or unknown verification never unlocks tools',()=>{
 for(const verification of [null,verified('subscribed',{accountId:'driver-b'}),verified('trial',{validUntilMs:nowMs}),verified('unknown'),verified('trial',{environment:'Sandbox'}),{status:'trial'}]){
  const access=subscriptionAccess({accountId,environment,nowMs,verification});
  assert.equal(access.screen,'checking-access');
  assert.equal(access.canUseCalculator,false);
  assert.equal(access.canCreateTrips,false);
  assert.equal(access.canViewRecords,true);
 }
});

