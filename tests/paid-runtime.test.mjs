import test from 'node:test';
import assert from 'node:assert/strict';
import {createPaidRuntime,createWorkspaceCoordinator} from '../src/paid-runtime.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const memory=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)}};
const current=(id,environment,now)=>({accountId:id,environment,verification:{accountId:id,status:'subscribed',expiresAtMs:now+10000,validUntilMs:now+1000}});
test('paid startup never opens legacy shared records, free calculator works, paid storage is scoped and expires',()=>{
 let now=1000;const storage=memory();storage.setItem('sagi-trips','legacy');
 const runtime=createPaidRuntime({enabled:true,storage,now:()=>now});
 assert.equal(runtime.permitted('canUseCalculator'),true);assert.equal(runtime.read('sagi-trips'),null);
 assert.throws(()=>runtime.write('sagi-trips','x'),/subscription/);
 runtime.identity(a,'Production');runtime.setVerification(current(a,'Sandbox',now));
 assert.equal(runtime.permitted('canCreateTrips'),false);
 runtime.setVerification(current(a,'Production',now));runtime.write('sagi-trips','new');
 assert.equal(runtime.read('sagi-trips'),'new');assert.equal(storage.getItem('sagi-trips'),'legacy');
 assert.match(runtime.documentName(),/Production/);
 now+=1001;assert.equal(runtime.permitted('canEditRecords'),false);assert.equal(runtime.permitted('canViewRecords'),true);
 assert.throws(()=>runtime.write('sagi-trips','no'),/subscription/);
});
test('account switch locks the entire prior workspace, including documents',()=>{
 let locks=0;const storage=memory(),runtime=createPaidRuntime({enabled:true,storage,now:()=>1000,onLock:()=>locks++});
 runtime.identity(a,'Sandbox');runtime.setVerification(current(a,'Sandbox',1000));runtime.write('sagi-trips','mine');runtime.markStarted();
 assert.equal(runtime.identity(b,'Sandbox'),false);assert.equal(locks,1);assert.equal(runtime.read('sagi-trips'),null);assert.throws(()=>runtime.documentName());
 const next=createPaidRuntime({enabled:true,storage});next.identity(b,'Sandbox');assert.equal(next.read('sagi-trips'),null);
});
test('invalid nested verification does not unlock paid features',()=>{
 const runtime=createPaidRuntime({enabled:true,storage:memory(),now:()=>1000});runtime.identity(a,'Production');
 const wrong=current(a,'Production',1000);wrong.verification.accountId=b;runtime.setVerification(wrong);
 assert.equal(runtime.permitted('canCreateTrips'),false);
});
