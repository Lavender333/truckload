import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('billing retention is private, purpose-limited, time-limited and purged by service role',async()=>{
 const db=new PGlite();
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);grant usage on schema public,auth to anon,authenticated,service_role;');
  await db.exec(await readFile('supabase/migrations/20261222000102_apple_subscription_links.sql','utf8'));
  await db.exec(await readFile('supabase/migrations/20261222001831_required_record_retention.sql','utf8'));
  await db.exec('set role service_role');
  const row=await db.query("insert into required_billing_retention(original_transaction_id,purpose,policy_reference,recorded_at,retain_until) values('123','tax','TAX_POLICY_TEST',current_date-10,current_date-1) returning *");
  assert.equal(row.rows.length,1);
  assert.equal(Object.hasOwn(row.rows[0],'user_id'),false);assert.equal(Object.hasOwn(row.rows[0],'email'),false);
  await assert.rejects(db.query("insert into required_billing_retention(original_transaction_id,purpose,policy_reference,retain_until) values('124','marketing','MARKETING',current_date+1)"),/check constraint/);
  await assert.rejects(db.query("insert into required_billing_retention(original_transaction_id,purpose,policy_reference,retain_until) values('125','tax','TAX_POLICY_TEST',current_date)"),/check constraint/);
  await db.query("insert into required_billing_retention(original_transaction_id,purpose,policy_reference,retain_until) values('126','billing','BILLING_POLICY_TEST',current_date+1)");
  for(const role of ['anon','authenticated']){
   await db.exec('reset role;set role '+role);
   await assert.rejects(db.query('select * from required_billing_retention'),/permission denied/);
   await assert.rejects(db.query('select purge_expired_required_billing_retention()'),/permission denied/);
  }
  await db.exec('reset role;set role service_role');
  assert.equal(Number((await db.query('select purge_expired_required_billing_retention() as removed')).rows[0].removed),1);
  assert.equal((await db.query('select original_transaction_id from required_billing_retention')).rows[0].original_transaction_id,'126');
 }finally{await db.close();}
});

test('only the account’s verified production transaction can be retained and survives account removal',async()=>{
 const db=new PGlite();
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
 try{
  await db.exec('create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);grant usage on schema public,auth to anon,authenticated,service_role;');
  await db.exec(await readFile('supabase/migrations/20261222000102_apple_subscription_links.sql','utf8'));
  await db.exec(await readFile('supabase/migrations/20261222001831_required_record_retention.sql','utf8'));
  await db.query('insert into auth.users values($1),($2)',[a,b]);
  await db.exec('set role service_role');
  await db.query("insert into apple_subscription_links(environment,user_id,original_transaction_id) values('Production',$1,'123'),('Sandbox',$1,'456')",[a]);
  const retain=(owner,id)=>db.query("select retain_required_billing_reference($1,$2,'tax','TEST_POLICY',current_date+1) as id",[owner,id]);
  await assert.rejects(retain(b,'123'),/No matching production subscription/);
  await assert.rejects(retain(a,'456'),/No matching production subscription/);
  const r=await retain(a,'123');
  assert.equal((await retain(a,'123')).rows[0].id,r.rows[0].id);
  await db.exec('reset role');
  await db.query('delete from auth.users where id=$1',[a]);
  assert.equal((await db.query('select * from apple_subscription_links')).rows.length,0);
  const kept=(await db.query('select * from required_billing_retention')).rows[0];
  assert.equal(kept.original_transaction_id,'123');
  assert.equal(Object.hasOwn(kept,'user_id'),false);
 }finally{await db.close();}
});
