import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('admin profile changes are atomic and private; disabled customers cannot access profiles or backups',async()=>{
 const db=new PGlite();
 const owner='11111111-1111-4111-8111-111111111111',driver='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333';
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
  create table auth.users(id uuid primary key,email text,created_at timestamptz default now(),last_sign_in_at timestamptz,email_confirmed_at timestamptz,is_anonymous boolean default false,banned_until timestamptz);
  create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
  create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
  create schema storage;create table storage.buckets(id text primary key,name text,public boolean,allowed_mime_types text[]);create table storage.objects(name text,bucket_id text);create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
  grant usage on schema public,auth to anon,authenticated,service_role;grant select on auth.users to service_role;grant execute on function auth.uid() to authenticated;
  insert into auth.users(id,email,email_confirmed_at) values ('${owner}','truckload464@gmail.com',now()),('${driver}','driver@example.com',now()),('${other}','other@example.com',now());`);
  for(const name of (await readdir('supabase/migrations')).sort())await db.exec(await readFile('supabase/migrations/'+name,'utf8'));
  const fields={first_name:'Sample',last_name:'Driver',phone:'2165550123',address_line1:'10 Test St',address_line2:'',address_city:'Cleveland',address_region:'OH',address_postal_code:'44101',address_country:'US'};
  const change=async(actor,target,operation,values=fields)=> (await db.query("select admin_change_driver_profile($1,$2,$3,$4,$5) as saved",[actor,target,operation,JSON.stringify(values),'Verified customer request'])).rows[0].saved;
  await db.exec('set role service_role');
  assert.equal(await change(other,driver,'archive'),false);
  assert.equal(await change(owner,owner,'archive'),false);
  assert.equal(await change(owner,driver,'edit'),true);
  assert.equal(await change(owner,driver,'archive'),true);
  let profile=(await db.query('select * from driver_profiles where user_id=$1',[driver])).rows[0];
  assert.equal(profile.status,'archived');assert.equal(profile.address_line1,'10 Test St');
  assert.equal(await change(owner,driver,'reactivate'),true);
  assert.equal((await db.query('select count(*)::int as count from admin_activity')).rows[0].count,3);
  await assert.rejects(change(owner,driver,'edit',{...fields,phone:'bad'}),/check constraint/);
  assert.equal((await db.query('select count(*)::int as count from admin_activity')).rows[0].count,3);
  await db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${driver}',false);`);
  await assert.rejects(change(owner,driver,'archive'),/permission denied/);
  await assert.rejects(db.query('select * from admin_activity'),/permission denied/);
  assert.equal((await db.query('select * from driver_profiles')).rows.length,1);
  const payload=JSON.stringify({format:'truckload-cloud-backup',version:1,records:{}});
  await assert.rejects(db.query('insert into driver_backups(user_id,payload,consent_version) values($1,$2,$3)',[driver,payload,'2026-11-04']),/row-level security/);
  // Grant a known active entitlement as the verifier's service role, not as a customer.
  await db.exec('reset role;set role service_role');
  await db.query("insert into apple_paid_entitlements values($1,'Production','trial',now(),now()+interval '1 hour',now()+interval '4 minutes')",[driver]);
  await db.exec('reset role;set role authenticated');
  await db.query('insert into driver_backups(user_id,payload,consent_version) values($1,$2,$3)',[driver,payload,'2026-11-04']);
  assert.equal((await db.query('select * from driver_backups')).rows.length,1);
  await db.exec('reset role');await db.query("update auth.users set banned_until=now()+interval '100 years' where id=$1",[driver]);
  await db.exec('set role authenticated');
  assert.equal((await db.query('select * from driver_profiles')).rows.length,0);
  assert.equal((await db.query("update driver_profiles set phone='2165550000' returning user_id")).rows.length,0);
  assert.equal((await db.query('select * from driver_backups')).rows.length,0);
  await assert.rejects(db.query('delete from driver_backups returning user_id'),/permission denied/);
  await db.exec('reset role;set role service_role');
  const data=(await db.query('select admin_overview() as result')).rows[0].result;
  assert.equal(data.disabledDrivers,1);assert.equal(data.drivers.find(r=>r.id===driver).disabled,true);assert.equal(data.drivers.find(r=>r.id===driver).phone,fields.phone);
  await db.exec('reset role');await db.query('update auth.users set banned_until=null where id=$1',[driver]);
  await db.exec('set role authenticated');assert.equal((await db.query('select * from driver_profiles')).rows.length,1);assert.equal((await db.query('select * from driver_backups')).rows.length,1);
 }finally{await db.close();}
});


