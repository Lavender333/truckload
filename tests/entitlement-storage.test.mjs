import test from 'node:test';import assert from 'node:assert/strict';
import {selectEnvironment,entitlementParams} from '../supabase/functions/verify-apple-subscription/entitlement-storage.mjs';
test('production never accepts a sandbox transaction as production, and review sandbox is separately opted in',()=>{
 assert.equal(selectEnvironment('Production',undefined),'Production');assert.equal(selectEnvironment('Sandbox',undefined),'Sandbox');
 assert.throws(()=>selectEnvironment('Sandbox','Production'));assert.throws(()=>selectEnvironment('Production','Sandbox'));
 assert.equal(selectEnvironment('Production','Sandbox',true),'Sandbox');assert.throws(()=>selectEnvironment('Production','Xcode',true));
});
test('verified leases bind to the account, environment and start of verification',()=>{
 const now=1800000000000;const a={accountId:'a',status:'trial',expiresAtMs:now+900000,validUntilMs:now+300000};
 const row=entitlementParams(a,'a','Production',now-5000,now);
 assert.equal(row.p_environment,'Production');assert.equal(Date.parse(row.p_valid_until),now+295000);
 assert.throws(()=>entitlementParams(a,'b','Production',now,now));
 assert.throws(()=>entitlementParams(a,'a','Production',now-300001,now));
 assert.throws(()=>entitlementParams({...a,expiresAtMs:now},'a','Production',now,now));
 const inactive=entitlementParams({accountId:'a',status:'inactive'},'a','Sandbox',now,now);
 assert.equal(inactive.p_status,'inactive');assert.equal(inactive.p_environment,'Sandbox');
});

