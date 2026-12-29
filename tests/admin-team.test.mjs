import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';
test('team grants are private, validated and atomically audited; owner-only changes',async()=>{
 const db=new PGlite(),owner='11111111-1111-4111-8111-111111111111',staff='22222222-2222-4222-8222-222222222222';
 try{
 await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,is_anonymous boolean,banned_until timestamptz);create table public.admin_activity(actor_id uuid,item_id uuid,kind text,details jsonb);grant usage on schema auth,public to service_role,authenticated;grant select on auth.users to service_role;grant insert,select on public.admin_activity to service_role;insert into auth.users values ('${owner}','truckload464@gmail.com',now(),false,null),('${staff}','staff@example.com',now(),false,null);`);
 await db.exec(await readFile('supabase/migrations/20261229134831_admin_team_permissions.sql','utf8'));await db.exec('set role service_role');
 const change=async(actor,email,action='save',permissions=['analytics'])=>(await db.query('select admin_team_change($1,$2,$3,$4,$5,$6) as saved',[actor,email,action,'custom',permissions,'Verified staff request'])).rows[0].saved;
 assert.equal(await change(staff,'staff@example.com'),false);
 assert.equal(await change(owner,'unknown@example.com'),false);
 assert.equal(await change(owner,'truckload464@gmail.com'),false);
 await assert.rejects(change(owner,'staff@example.com','save',['owner']),/check constraint/);
 assert.equal(await change(owner,'staff@example.com'),true);
 assert.equal((await db.query('select * from admin_team_members')).rows[0].user_id,staff);
 assert.equal(await change(owner,'staff@example.com','save',['customer_records','documents']),true);
 assert.equal(await change(owner,'staff@example.com','revoke'),true);
 assert.equal((await db.query('select * from admin_team_members')).rows.length,0);
 assert.equal((await db.query('select * from admin_activity')).rows.length,3);
 await db.exec('reset role;set role authenticated');
 await assert.rejects(db.query('select * from admin_team_members'),/permission denied/);
 await assert.rejects(change(owner,'staff@example.com'),/permission denied/);
 }finally{await db.close();}
});
