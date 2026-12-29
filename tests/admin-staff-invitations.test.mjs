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
 assert.equal(await one('select count(*)::int result from admin_staff_identities'),1);
 await db.exec(`reset role;set role authenticated;select set_config('request.jwt.claim.sub','${staff}',false);`);
 await assert.rejects(db.query('select * from admin_pending_invites'),/permission denied/);await assert.rejects(prepare(owner,'fake@example.test'),/permission denied/);assert.equal(await one('select truckload_private.cloud_account_enabled() result'),false);
 }finally{await db.close();}
});
