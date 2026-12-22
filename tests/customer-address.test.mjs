import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
const migrations='supabase/migrations/';
const previous=['20261104182105_driver_cloud_backups.sql','20261107184713_reviewed_deletion_requests.sql','20261108043329_admin_operations.sql','20261108161317_admin_metrics.sql','20261222002355_driver_profile_archive_and_public_count.sql','20261222005302_driver_contact_details.sql'];
const migration='20261222085421_customer_address_fields.sql';
const columns=['address_line1','address_line2','address_city','address_region','address_postal_code','address_country'];
const a='11111111-1111-4111-8111-111111111111',b='22222222-2222-4222-8222-222222222222';
const c='33333333-3333-4333-8333-333333333333';
const sample=['15 Example Rd','Unit 4','Montréal','Québec','H2X 1Y4','Canada'];

test('customer address migration preserves legacy profiles and limits access to owner and service role',async()=>{
 const db=new PGlite();
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
   create table auth.users(id uuid primary key,email text,created_at timestamptz default now(),last_sign_in_at timestamptz,email_confirmed_at timestamptz,is_anonymous boolean default false);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
   grant usage on schema public,auth to anon,authenticated,service_role;grant select on auth.users to service_role;grant execute on function auth.uid() to authenticated;
   insert into auth.users(id,email,email_confirmed_at) values ('${a}','legacy@example.test',now()),('${b}','other@example.test',now()),('${c}','new@example.test',now());`);
  for(const name of previous)await db.exec(await readFile(migrations+name,'utf8'));
  await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${a}',false);`);
  await db.query("insert into driver_profiles(user_id,display_name,first_name,last_name,phone,contact_details_completed) values($1,'Legacy Driver','Legacy','Driver','2165550123',true)",[a]);
  const old=(await db.query('select * from driver_profiles')).rows[0];
  await db.exec('reset role');
  await db.exec(await readFile(migrations+migration,'utf8'));
  await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${a}',false);`);
  const migrated=(await db.query('select * from driver_profiles')).rows[0];
  for(const key of Object.keys(old))assert.deepEqual(migrated[key],old[key],key);
  for(const key of columns)assert.equal(migrated[key],'');
  // All fields are optional; address-only save is supported.
  await db.query('update driver_profiles set '+columns.map((col,i)=>col+'=$'+(i+1)).join(',')+' where user_id=$7',[...sample,a]);
  let own=(await db.query('select * from driver_profiles')).rows[0];
  assert.deepEqual(columns.map(col=>own[col]),sample);
  for(const [i,max] of [150,150,100,100,32,100].entries()){
   await assert.rejects(db.query('update driver_profiles set '+columns[i]+'=$1 where user_id=$2',['x'.repeat(max+1),a]),/check constraint/);
  }
  await assert.rejects(db.query("update driver_profiles set address_city=$1 where user_id=$2",['Bad\nCity',a]),/check constraint/);
  await assert.rejects(db.query("update driver_profiles set user_id=$1 where user_id=$2",[b,a]),/permission denied|row-level security/);
  await assert.rejects(db.query('select admin_overview()'),/permission denied/);
  await assert.rejects(db.query('select admin_overview_base_contacts()'),/permission denied/);
  await db.query("update driver_profiles set status='archived' where user_id=$1",[a]);
  await db.exec(`select set_config('request.jwt.claim.sub','${b}',false)`);
  assert.equal((await db.query('select address_line1 from driver_profiles')).rows.length,0);
  assert.equal((await db.query("update driver_profiles set address_line1='Changed' where user_id=$1 returning *",[a])).rows.length,0);
  await assert.rejects(db.query("insert into driver_profiles(user_id,address_city) values($1,'Other')",[a]),/row-level security/);
  // An older client may still insert only name/status; a new client may skip everything.
  await db.query("insert into driver_profiles(user_id,display_name) values($1,'Other')",[b]);
  assert.equal((await db.query('select address_city from driver_profiles')).rows[0].address_city,'');
  await db.exec(`select set_config('request.jwt.claim.sub','${c}',false)`);
  await db.query('insert into driver_profiles(user_id,contact_details_completed) values($1,true)',[c]);
  assert.equal((await db.query('select address_line1 from driver_profiles')).rows[0].address_line1,'');
  await db.exec('reset role;set role anon');
  await assert.rejects(db.query('select address_line1 from driver_profiles'),/permission denied/);
  await assert.rejects(db.query('select admin_overview()'),/permission denied/);
  await db.exec('reset role;set role service_role');
  const overview=(await db.query("select admin_overview('Legacy',0) as result")).rows[0].result;
  assert.equal(overview.driverTotal,1);assert.equal(overview.driverCount,3);assert.equal(overview.archivedDrivers,1);
  assert.deepEqual(columns.map(col=>overview.drivers[0][col]),sample);
  assert.equal(overview.drivers[0].phone,'2165550123');
  const empty=(await db.query("select admin_overview('not-found',0) as result")).rows[0].result;assert.deepEqual(empty.drivers,[]);
  const page=(await db.query("select admin_overview('',50) as result")).rows[0].result;assert.deepEqual(page.drivers,[]);
  // Existing aggregate continues to return only a number, not contact details.
  assert.equal(Number((await db.query('select registered_driver_count() as count')).rows[0].count),2);
  await db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${a}',false)`);
  await db.query("update driver_profiles set status='active',address_line1='New Address' where user_id=$1",[a]);
  assert.equal((await db.query('select address_line1 from driver_profiles')).rows[0].address_line1,'New Address');
  await db.query('update driver_profiles set '+columns.map(col=>col+"=''").join(',')+' where user_id=$1',[a]);
  own=(await db.query('select * from driver_profiles')).rows[0];assert.ok(columns.every(col=>own[col]===''));
  await db.query("update driver_profiles set address_line1='Delete with account' where user_id=$1",[a]);
  await db.exec('reset role');await db.query('delete from auth.users where id=$1',[a]);
  assert.equal((await db.query('select * from driver_profiles where user_id=$1',[a])).rows.length,0);
 }finally{await db.close();}
});

test('address fields have optional, international-friendly markup and explicit privacy text',async()=>{
 const html=await readFile('dist/index.html','utf8'),privacy=await readFile('dist/privacy.html','utf8');
 const section=html.match(/<details id="profileAddressDetails"[\s\S]*?<\/details>/)?.[0];
 assert.ok(section);assert.match(section,/Mailing address \(optional\)/);
 const inputs=[...section.matchAll(/<input [^>]+>/g)].map(m=>m[0]);
 assert.equal(inputs.length,6);for(const input of inputs){assert.doesNotMatch(input,/\brequired\b/);assert.match(input,/autocomplete="[^"]+"/);assert.match(input,/maxlength="\d+"/);}
 assert.match(privacy,/optional.*mailing address/i);assert.match(privacy,/clearing its fields and saving/);assert.match(privacy,/including the saved mailing address/);assert.match(privacy,/authorized administrators/);
});
