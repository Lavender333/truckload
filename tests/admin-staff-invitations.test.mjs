import test from 'node:test';import assert from 'node:assert/strict';import {readFile,readdir} from 'node:fs/promises';import {PGlite} from '@electric-sql/pglite';
test('new staff are pending until verified; owner only, revocation, identity binding, and driver exclusion',async()=>{
 const db=new PGlite(),owner='11111111-1111-4111-8111-111111111111',staff='22222222-2222-4222-8222-222222222222',other='33333333-3333-4333-8333-333333333333',revoked='44444444-4444-4444-8444-444444444444';
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
 create table auth.users(id uuid primary key,email text,created_at timestamptz default now(),last_sign_in_at timestamptz,email_confirmed_at timestamptz,is_anonymous boolean default false,banned_until timestamptz);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select '{}'::jsonb$$;
 create schema storage;create table storage.buckets(id text primary key,name text,public boolean,allowed_mime_types text[]);create table storage.objects(name text,bucket_id text);create function storage.foldername(text) returns text[] language sql immutable as $$select string_to_array($1,'/')$$;
 grant usage on schema public,auth to anon,authenticated,service_role;grant select on auth.users to service_role;grant execute on function auth.uid() to authenticated;
 insert into auth.users(id,email,email_confirmed_at) values ('${owner}','truckload464@gmail.com',now()),('${other}','driver@example.test',now());`);
 for(const name of (await readdir('supabase/migrations')).sort())await db.exec(await readFile('supabase/migrations/'+name,'utf8'));
 const one=async(sql,args=[]) =>(await db.query(sql,args)).rows[0]?.result;
 const prepare=(actor,email,action='save')=>one('select admin_team_prepare($1,$2,$3,$4,$5,$6) result',[actor,email,action,'support',['support_read','support_reply'],'Owner approved staff access']);
 const accept=(user,email)=>one('select admin_invite_accept($1,$2) result',[user,email]);
 await db.exec('set role service_role');
 assert.equal(await prepare(other,'new@example.test'),'denied');
 assert.equal(await prepare(owner,'new@example.test'),'pending');
 assert.equal(await one("select count(*)::int result from public.admin_team_members"),0);
 assert.equal(await accept(staff,'new@example.test'),false);
 const invite=await one("select id result from public.admin_pending_invites where email='new@example.test'");
 await db.exec('reset role');await db.query('insert into auth.users(id,email) values($1,$2)',[staff,'new@example.test']);await db.exec('set role service_role');
 assert.equal(await one('select admin_invite_delivery($1,$2,$3,$4) result',['new@example.test',invite,staff,'accepted']),true);
 assert.equal(await accept(staff,'new@example.test'),false);
 await db.exec('reset role');await db.query('update auth.users set email_confirmed_at=now() where id=$1',[staff]);await db.exec('set role service_role');
 assert.equal(await accept(other,'new@example.test'),false);assert.equal(await accept(staff,'new@example.test'),true);
 assert.equal(await one("select count(*)::int result from public.admin_pending_invites"),0);assert.equal(await one("select count(*)::int result from public.admin_team_members"),1);
 assert.equal(Number(await one('select registered_driver_count() result')),1);assert.equal((await one('select admin_overview() result')).driverCount,1);assert.equal((await one('select admin_metrics(30) result')).registeredTotal,1);
 assert.equal(await prepare(owner,'new@example.test','revoke'),'revoked');assert.equal(Number(await one('select registered_driver_count() result')),1);
 assert.equal(await prepare(owner,'revoked@example.test'),'pending');assert.equal(await prepare(owner,'revoked@example.test','revoke'),'revoked');
 await db.exec('reset role');await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[revoked,'revoked@example.test']);await db.exec('set role service_role');assert.equal(await accept(revoked,'revoked@example.test'),false);
 assert.equal(await prepare(owner,'driver@example.test'),'active');
 // Real SQL: acceptance is not delivery; resends are distinct and old events cannot replace current status.
 const begin=async(email,resend=false)=>one('select admin_welcome_begin($1,$2) result',[email,resend]);
 const finish=async(id,status,providerId)=>one('select admin_welcome_finish($1,$2,$3,$4) result',[id,status,'resend',providerId]);
 const event=async(id,email,providerId,status,at=new Date().toISOString())=>one('select admin_welcome_event($1,$2,$3,$4,$5) result',[id,email,providerId,status,at]);
 const first=await begin('driver@example.test');assert.ok(first.attempt_id);assert.equal(await finish(first.attempt_id,'accepted','provider-1'),'accepted');
 assert.equal((await begin('driver@example.test',true)).cooldown,true);assert.equal((await begin('driver@example.test')).skipped,true);
 assert.equal(await event(first.attempt_id,'wrong@example.test','provider-1','delivered'),false);
 assert.equal(await event(first.attempt_id,'driver@example.test','provider-other','delivered'),false);
 assert.equal(await event(first.attempt_id,'driver@example.test','provider-1','delivered'),true);
 const listing=()=>one('select admin_team_delivery_list() result');
 assert.equal((await listing()).find(x=>x.email==='driver@example.test').welcome_delivery,'delivered');
 await db.query("update admin_welcome_attempts set created_at=now()-interval '2 minutes' where id=$1",[first.attempt_id]);
 const second=await begin('driver@example.test',true);assert.notEqual(second.attempt_id,first.attempt_id);
 // A signed event may arrive before the send API response.
 assert.equal(await event(second.attempt_id,'driver@example.test','provider-2','bounced'),true);
 assert.equal(await finish(second.attempt_id,'accepted','provider-2'),'bounced');
 assert.equal(await event(first.attempt_id,'driver@example.test','provider-1','delivered'),true);
 assert.equal((await listing()).find(x=>x.email==='driver@example.test').welcome_delivery,'bounced');
 assert.equal(await event(second.attempt_id,'driver@example.test','provider-2','sent'),true);
 assert.equal((await listing()).find(x=>x.email==='driver@example.test').welcome_delivery,'bounced');
 // Pending invite carries its latest tracking record into the active membership.
 assert.equal(await prepare(owner,'pending@example.test'),'pending');
 const pending=await begin('pending@example.test');assert.equal(pending.pending,true);
 await db.exec('reset role');const pendingUser='55555555-5555-4555-8555-555555555555';await db.query('insert into auth.users(id,email,email_confirmed_at,last_sign_in_at) values($1,$2,now(),now())',[pendingUser,'pending@example.test']);await db.exec('set role service_role');
 assert.equal(await accept(pendingUser,'pending@example.test'),true);
 assert.equal(await event(pending.attempt_id,'pending@example.test','provider-3','delivered'),true);
 const promoted=(await listing()).find(x=>x.email==='pending@example.test');assert.equal(promoted.pending,false);assert.equal(promoted.welcome_delivery,'delivered');assert.ok(promoted.last_sign_in_at);
 assert.equal(await prepare(owner,'gmail@example.test'),'pending');
 const gm=await begin('gmail@example.test');const gmId='<truckload-welcome-'+gm.attempt_id+'@gmail.com>';
 assert.equal(await one('select admin_welcome_finish($1,$2,$3,$4) result',[gm.attempt_id,'sent','gmail',gmId]),'sent');
 assert.equal((await one('select admin_gmail_welcome_pending() result')).find(x=>x.id===gm.attempt_id).provider_id,gmId);
 assert.equal(await event(gm.attempt_id,'gmail@example.test',gmId,'delivered'),false);
 assert.equal(await one('select admin_gmail_welcome_event($1,$2,$3,$4,$5) result',[gm.attempt_id,'gmail@example.test',gmId,'bounced',new Date().toISOString()]),true);
 assert.equal((await listing()).find(x=>x.email==='gmail@example.test').welcome_delivery,'bounced');


 assert.equal(await one('select count(*)::int result from admin_staff_identities'),2);
 await db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${staff}',false);`);
 await assert.rejects(db.query('select * from admin_pending_invites'),/permission denied/);await assert.rejects(db.query('select * from admin_welcome_attempts'),/permission denied/);await assert.rejects(db.query('select admin_team_delivery_list()'),/permission denied/);await assert.rejects(prepare(owner,'fake@example.test'),/permission denied/);assert.equal(await one('select truckload_private.cloud_account_enabled() result'),false);
 }finally{await db.close();}
});
