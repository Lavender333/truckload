import test from 'node:test';
import assert from 'node:assert/strict';
import {privateWorkspaceStorage,hasPaidLease,createPaidWorkspaceSync,syncPayload} from '../src/paid-workspace-sync.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const stamp=10000;
const lease={accountId:a,environment:'Production',status:'trial',validUntilMs:stamp+1000,expiresAtMs:stamp+2000};
const payload={format:'truckload-cloud-backup',version:1,records:{'sagi-trips':'[{"id":"trip","rateconId":"local-doc"}]'}};
const validate=p=>{if(p?.format!=='truckload-cloud-backup'||p.version!==1||!p.records)throw Error('Invalid payload');return p;};
test('local storage never imports shared records or shares across accounts/environments',()=>{
 const data=new Map([['sagi-trips','legacy']]);
 const storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v),removeItem:k=>data.delete(k)};
 const space=privateWorkspaceStorage(storage,a,'Production');
 assert.equal(space.getItem('sagi-trips'),null);space.setItem('sagi-trips','mine');
 assert.equal(privateWorkspaceStorage(storage,b,'Production').getItem('sagi-trips'),null);
 assert.equal(privateWorkspaceStorage(storage,a,'Sandbox').getItem('sagi-trips'),null);
 assert.equal(storage.getItem('sagi-trips'),'legacy');
 assert.throws(()=>space.setItem('document','secret'));
 assert.equal(JSON.parse(syncPayload(payload,validate).records['sagi-trips'])[0].rateconId,null);
});
test('paid lease expires and does not transfer across accounts/environments',()=>{
 assert.equal(hasPaidLease(lease,a,'Production',stamp),true);
 for(const [u,e,t] of [[b,'Production',stamp],[a,'Sandbox',stamp],[a,'Production',stamp+1000]])assert.equal(hasPaidLease(lease,u,e,t),false);
 assert.equal(hasPaidLease({...lease,status:'inactive'},a,'Production',stamp),false);
});
test('sync checks auth and lease, uses scoped revision and rejects stale result',async()=>{
 let state={accountId:a,environment:'Production',verification:lease};
 let next={data:{revision:2},error:null},filters=[],calls=0,update;
 const query={eq:(k,v)=>{filters.push([k,v]);return query;},select:()=>query,maybeSingle:async()=>next};
 const client={auth:{getUser:async()=>({data:{user:{id:a}}})},from:table=>{assert.equal(table,'paid_workspace_records');calls++;return {
  update:v=>{update=v;return query;},select:()=>query,insert:()=>query};}};
 const sync=createPaidWorkspaceSync({client,validate,current:()=>state,now:()=>stamp});
 assert.equal(await sync.save(payload,1),2);
 assert.deepEqual(filters,[['user_id',a],['environment','Production'],['revision',1]]);
 assert.equal(JSON.parse(update.payload.records['sagi-trips'])[0].rateconId,null);
 next={data:null,error:null};await assert.rejects(sync.save(payload,1),/conflict/);
 state={...state,verification:null};await assert.rejects(sync.save(payload,1),/active subscription/);
 assert.equal(calls,2);
 next={data:{revision:1,payload},error:null};assert.equal((await sync.read()).revision,1);
 query.maybeSingle=async()=>{state={accountId:b,environment:'Production'};sync.invalidate();return next;};
 await assert.rejects(sync.read(),/account changed/);
});
