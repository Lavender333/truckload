import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import {acceptedNotification,bundle} from '../supabase/functions/apple-subscription-notifications/notification-policy.mjs';
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const id='33333333-3333-4333-8333-333333333333',id2='44444444-4444-4444-8444-444444444444';
test('verified Apple notifications validate app, environment and both products',()=>{
 const data={bundleId:bundle,environment:'Production',appAppleId:6850840100,signedTransactionInfo:'jws'};
 const note={notificationUUID:id,version:'2.0',data};
 const tx={bundleId:bundle,environment:'Production',type:'Auto-Renewable Subscription',originalTransactionId:'123'};
 for(const plan of ['monthly','annual']){
  assert.equal(acceptedNotification(note,{...tx,productId:bundle+'.'+plan},'Production',6850840100).p_original_transaction_id,'123');
 }
 assert.throws(()=>acceptedNotification(note,undefined,'Production',6850840100));
 assert.throws(()=>acceptedNotification(note,tx,'Sandbox',6850840100));
 assert.throws(()=>acceptedNotification(note,{...tx,bundleId:'other'},'Production',6850840100));
 assert.throws(()=>acceptedNotification(note,tx,'Production',1));
 assert.throws(()=>acceptedNotification({...note,notificationUUID:'bad'},tx,'Production',6850840100));
 assert.throws(()=>acceptedNotification(note,{...tx,productId:bundle+'.annual',originalTransactionId:'x'},'Production',6850840100));
 assert.equal(acceptedNotification(note,{...tx,productId:'other'},'Production',6850840100).p_original_transaction_id,null);
 assert.equal(acceptedNotification({notificationUUID:id,version:'2.0',notificationType:'TEST'},undefined,'Sandbox',6850840100).p_original_transaction_id,null);
});
test('notifications deduplicate atomically, invalidate only linked account/environment and reject stale grants',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;
    create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
    grant usage on schema auth,public to anon,authenticated,service_role;
    insert into auth.users values ('${a}'),('${b}');`);
  for(const f of ['20261222000102_apple_subscription_links.sql','20261223160845_apple_paid_workspace_entitlement.sql','20261223161514_apple_notification_invalidation.sql']){
   await db.exec(await readFile(new URL('../supabase/migrations/'+f,import.meta.url),'utf8'));
  }
  const call=(env,uuid,original)=>db.query('select public.invalidate_apple_paid_entitlement($1,$2,$3) as applied',[env,uuid,original]);
  await db.exec('set role authenticated');await assert.rejects(call('Production',id,'123'),/permission denied/);
  await assert.rejects(db.query('select * from public.apple_notification_receipts'),/permission denied/);
  await db.exec(`reset role;set role service_role;insert into public.apple_subscription_links(environment,original_transaction_id,user_id)
    values ('Production','123','${a}'),('Sandbox','123','${b}');
    insert into public.apple_paid_entitlements values
    ('${a}','Production','subscribed',now()-interval '1 minute',now()+interval '1 hour',now()+interval '3 minutes'),
    ('${a}','Sandbox','trial',now()-interval '1 minute',now()+interval '1 hour',now()+interval '3 minutes'),
    ('${b}','Production','trial',now()-interval '1 minute',now()+interval '1 hour',now()+interval '3 minutes'),
    ('${b}','Sandbox','subscribed',now()-interval '1 minute',now()+interval '1 hour',now()+interval '3 minutes');`);
  const status=async(user,env)=>(await db.query('select status from public.apple_paid_entitlements where user_id=$1 and environment=$2',[user,env])).rows[0].status;
  assert.equal((await call('Production',id,'123')).rows[0].applied,true);
  assert.equal(await status(a,'Production'),'inactive');
  assert.equal(await status(a,'Sandbox'),'trial');
  assert.equal(await status(b,'Production'),'trial');
  assert.equal(await status(b,'Sandbox'),'subscribed');
  assert.equal((await db.query(`select public.record_apple_paid_entitlement($1,'Production','trial',now()-interval '10 seconds',now()+interval '1 hour',now()+interval '3 minutes') as applied`,[a])).rows[0].applied,false);
  await db.query(`select public.record_apple_paid_entitlement($1,'Production','subscribed',clock_timestamp()+interval '1 second',now()+interval '1 hour',now()+interval '3 minutes')`,[a]);
  assert.equal((await call('Production',id,'123')).rows[0].applied,false);
  assert.equal(await status(a,'Production'),'subscribed');
  assert.equal((await call('Production',id2,'999')).rows[0].applied,true);
  assert.equal(await status(a,'Production'),'subscribed');
  assert.equal((await call('Sandbox',id,'123')).rows[0].applied,true);
  assert.equal(await status(b,'Sandbox'),'inactive');
  await assert.rejects(call('Production','55555555-5555-4555-8555-555555555555','x'),/Invalid notification/);
  assert.equal((await call('Sandbox',id2,null)).rows[0].applied,true);
  assert.equal((await db.query('select count(*)::int as count from public.apple_notification_receipts')).rows[0].count,4);
 }finally{await db.close();}
});

