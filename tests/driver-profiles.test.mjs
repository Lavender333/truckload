import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,readdir} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
import vm from 'node:vm';
test('profile archive and counter protect names and emails, exclude owner and archived, allow reactivation',async()=>{
 const db=new PGlite();
 const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222',owner='33333333-3333-4333-8333-333333333333';
 const historical=await readFile('supabase/migrations/20261222002355_driver_profile_archive_and_public_count.sql','utf8');
 const ownerEmail=historical.match(/lower\(coalesce\(u.email,''\)\)<>'([^']+)'/)?.[1];assert.ok(ownerEmail);
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,created_at timestamptz default now(),last_sign_in_at timestamptz,email_confirmed_at timestamptz,is_anonymous boolean default false);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema public,auth to anon,authenticated,service_role;grant select on auth.users to service_role;grant execute on function auth.uid() to authenticated;insert into auth.users(id,email,email_confirmed_at) values ('${a}','driver@example.test',now()),('${b}','other@example.test',now()),('${owner}','${ownerEmail}',now());`);
  // Only migrations in production plus the new profile migration are required.
  for(const name of ['20261104182105_driver_cloud_backups.sql','20261107184713_reviewed_deletion_requests.sql','20261108043329_admin_operations.sql','20261108161317_admin_metrics.sql','20261222002355_driver_profile_archive_and_public_count.sql','20261222005302_driver_contact_details.sql'])await db.exec(await readFile('supabase/migrations/'+name,'utf8'));
  await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${a}',false)`);
  await db.query("insert into driver_profiles(user_id,display_name,status) values($1,'Sample Driver','active')",[a]);
  await assert.rejects(db.query("insert into driver_profiles(user_id,display_name) values($1,'Other')",[b]),/row-level security/);
  await assert.rejects(db.query('select registered_driver_count()'),/permission denied/);
  await assert.rejects(db.query('select admin_overview()'),/permission denied/);
  await db.query("update driver_profiles set first_name='Sample',last_name='Driver',phone='+1 (216) 555-0123',contact_details_completed=true where user_id=$1",[a]);
  await assert.rejects(db.query("update driver_profiles set phone='junk' where user_id=$1",[a]),/check constraint/);
  await db.query("update driver_profiles set status='archived' where user_id=$1",[a]);
  const own=(await db.query('select * from driver_profiles')).rows[0];assert.equal(own.status,'archived');assert.ok(own.archived_at);
  await db.exec(`select set_config('request.jwt.claim.sub','${b}',false)`);
  assert.equal((await db.query('select * from driver_profiles')).rows.length,0);
  assert.equal((await db.query("update driver_profiles set status='active' where user_id=$1 returning *",[a])).rows.length,0);
  await db.exec('reset role;set role anon');await assert.rejects(db.query('select * from driver_profiles'),/permission denied/);await assert.rejects(db.query('select registered_driver_count()'),/permission denied/);
  await db.exec('reset role;set role service_role');
  assert.equal(Number((await db.query('select registered_driver_count() as count')).rows[0].count),1);
  const result=(await db.query("select admin_overview('Sample',0) as result")).rows[0].result;
  assert.equal(result.driverCount,2);assert.equal(result.activeDrivers,1);assert.equal(result.archivedDrivers,1);assert.equal(result.driverTotal,1);
  assert.equal(result.drivers[0].display_name,'Sample Driver');assert.equal(result.drivers[0].first_name,'Sample');assert.equal(result.drivers[0].last_name,'Driver');assert.equal(result.drivers[0].phone,'+1 (216) 555-0123');assert.equal(result.drivers[0].status,'archived');
  await db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${a}',false)`);
  await db.query("update driver_profiles set status='active' where user_id=$1",[a]);
  assert.equal((await db.query('select archived_at from driver_profiles')).rows[0].archived_at,null);
  await db.exec('reset role;set role service_role');
  assert.equal(Number((await db.query('select registered_driver_count() as count')).rows[0].count),2);
  await db.exec('reset role');await db.query('delete from auth.users where id=$1',[a]);
  assert.equal((await db.query('select * from driver_profiles')).rows.length,0);
 }finally{await db.close();}
});
test('public count uses only verified numeric response and hides unavailable count',async()=>{
 const source=await readFile('dist/public-stats.js','utf8');
 const element={hidden:true,textContent:''};
 const document={getElementById:()=>element,addEventListener(){}};
 const window={TRUCKLOAD_CLOUD:{enabled:true,url:'https://example.test',publishableKey:'public'}};
 let value=1,ok=true;
 const fetch=async()=>({ok,json:async()=>({registered:value})});
 vm.runInNewContext(source,{window,document,fetch});
 await new Promise(r=>setImmediate(r));
 assert.equal(element.hidden,false);assert.equal(element.textContent,'1 registered driver');
 value=5000;await window.refreshTruckloadRegistrationCount();assert.match(element.textContent,/5,000 registered drivers/);
 value='5000';await window.refreshTruckloadRegistrationCount();assert.equal(element.hidden,true);
 ok=false;await window.refreshTruckloadRegistrationCount();assert.equal(element.hidden,true);
});
