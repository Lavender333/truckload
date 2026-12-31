import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const a='11111111-1111-4111-8111-111111111111', b='22222222-2222-4222-8222-222222222222';
test('shared workspace write policies preserve owned reads and reject sandbox, expired and other-account access',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role authenticated;create role anon;create role service_role bypassrls;
  create schema auth;create schema storage;create table auth.users(id uuid primary key);
  create function auth.uid() returns uuid language sql stable as $$select current_setting('request.jwt.claim.sub')::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select '{"is_anonymous":false}'::jsonb$$;
  grant usage on schema auth,storage,public to authenticated,service_role;
  insert into auth.users values ('${a}'),('${b}');
  `);
  for(const table of ['public.driver_sync_records','public.driver_documents','public.driver_backups','storage.objects']){
   await db.exec(`create table ${table}(user_id uuid primary key, bucket_id text, value text);alter table ${table} enable row level security;
   grant select,insert,update,delete on ${table} to authenticated;
   create policy own on ${table} for all to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());`);
  }
  await db.exec(await readFile(new URL('../supabase/migrations/20261223160845_apple_paid_workspace_entitlement.sql',import.meta.url),'utf8'));
  const dir=new URL('../supabase/migrations/',import.meta.url);
  const name=(await readdir(dir)).find(n=>n.endsWith('_subscription_required_shared_workspace.sql'));
  await db.exec(await readFile(new URL(name,dir),'utf8'));
  const login=async(id)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);};
  const grant=async(id,env)=>{await db.exec('reset role');await db.query(`insert into public.apple_paid_entitlements values($1,$2,'trial',now(),now()+interval '1 hour',now()+interval '4 minutes')`,[id,env]);};
  const add=(table,id=a)=>db.query(`insert into ${table} values($1,'truckload-driver-documents','new')`,[id]);
  await login(a);
  await assert.rejects(add('public.driver_sync_records'),/row-level security/);
  await grant(a,'Sandbox');await login(a);
  await assert.rejects(add('public.driver_sync_records'),/row-level security/);
  await grant(a,'Production');await login(a);
  for(const table of ['public.driver_sync_records','public.driver_documents','public.driver_backups','storage.objects'])await add(table);
  await assert.rejects(add('public.driver_documents',b),/row-level security/);
  await login(b);assert.equal((await db.query('select * from public.driver_documents')).rows.length,0);
  await db.exec("reset role;update public.apple_paid_entitlements set verified_at=now()-interval '10 minutes',valid_until=now()-interval '6 minutes' where environment='Production'");
  await login(a);
  assert.equal((await db.query('select * from public.driver_documents')).rows.length,1);
  for(const table of ['public.driver_sync_records','public.driver_documents','public.driver_backups','storage.objects'])assert.equal((await db.query(`update ${table} set value='changed' returning value`)).rows.length,0);
  assert.equal((await db.query('delete from storage.objects returning value')).rows.length,0);
 }finally{await db.close();}
});
