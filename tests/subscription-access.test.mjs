import test from 'node:test';
import assert from 'node:assert/strict';
import {subscriptionAccess} from '../src/subscription-access.mjs';
const nowMs=10000,accountId='driver-a',environment='Production';
const verified=(status,overrides={})=>({accountId,environment,status,validUntilMs:nowMs+1000,expiresAtMs:nowMs+10000,...overrides});
const access=verification=>subscriptionAccess({accountId,environment,nowMs,verification});
test('free manual calculator stays available, paid actions require sign in',()=>{
 const result=subscriptionAccess({nowMs});
 assert.equal(result.screen,'sign-in');assert.equal(result.canUseCalculator,true);
 assert.equal(result.canCreateTrips,false);assert.equal(result.canViewRecords,false);assert.equal(result.canScanDocuments,false);
});
test('verified trial and paid subscription unlock paid tools',()=>{
 for(const status of ['trial','subscribed']){
  const result=access(verified(status));
  for(const key of ['canUseCalculator','canScanDocuments','canCreateTrips','canEditRecords','canTrackFuel','canTrackBusinessCosts'])assert.equal(result[key],true);
  assert.equal(result.screen,'app');
 }
});
test('inactive or expired access preserves records, export, account deletion and free calculator',()=>{
 for(const verification of [verified('inactive'),verified('subscribed',{expiresAtMs:nowMs})]){
  const result=access(verification);
  assert.equal(result.screen,'choose-plan');assert.equal(result.canUseCalculator,true);
  assert.equal(result.canEditRecords,false);assert.equal(result.canViewRecords,true);
  assert.equal(result.canExportRecords,true);assert.equal(result.canDeleteAccount,true);assert.equal(result.canRestorePurchases,true);
 }
});
test('missing, stale, mismatched or unknown verification never unlocks paid tools',()=>{
 for(const verification of [null,verified('subscribed',{accountId:'driver-b'}),verified('trial',{validUntilMs:nowMs}),verified('unknown'),{status:'trial'},verified('trial',{environment:'Sandbox'})]){
  const result=access(verification);
  assert.equal(result.screen,'checking-access');assert.equal(result.canUseCalculator,true);
  assert.equal(result.canCreateTrips,false);assert.equal(result.canViewRecords,true);
 }
});
