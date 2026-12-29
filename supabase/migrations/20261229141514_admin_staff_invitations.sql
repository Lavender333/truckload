-- Pending invitations are owner-managed; the invited address has no permissions until verified.
create table public.admin_pending_invites(
 id uuid primary key default gen_random_uuid(), email text not null unique check(email=lower(trim(email)) and char_length(email) between 3 and 254),
 user_id uuid references auth.users(id) on delete set null,
 role text not null check(role in ('analyst','support','records_reviewer','document_reviewer','operations','custom')),
 permissions text[] not null check(cardinality(permissions) between 1 and 5 and array_position(permissions,null) is null and permissions <@ array['analytics','customer_records','documents','support_read','support_reply']::text[] and (not ('documents'=any(permissions)) or 'customer_records'=any(permissions)) and (not ('support_reply'=any(permissions)) or 'support_read'=any(permissions))),
 staff_only boolean not null, updated_at timestamptz not null default now(),
 welcome_delivery text not null default 'not_sent' check(welcome_delivery in ('not_sent','accepted','failed','not_configured')), welcome_sent_at timestamptz
);
create table public.admin_staff_identities(user_id uuid primary key references auth.users(id) on delete cascade);
alter table public.admin_pending_invites enable row level security;
alter table public.admin_staff_identities enable row level security;
revoke all on public.admin_pending_invites,public.admin_staff_identities from public,anon,authenticated;
grant select,insert,update,delete on public.admin_pending_invites to service_role;
grant select,insert on public.admin_staff_identities to service_role;
create function public.admin_team_prepare(p_actor uuid,p_email text,p_action text,p_role text,p_permissions text[],p_reason text)
returns text language plpgsql security invoker set search_path='' as $$
declare invite public.admin_pending_invites%rowtype; account record; item uuid;
begin
 if not exists(select 1 from auth.users where id=p_actor and lower(email)='truckload464@gmail.com' and email_confirmed_at is not null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now())) then return 'denied';end if;
 if p_email is null or p_email<>lower(trim(p_email)) or char_length(p_email) not between 3 and 254 or p_email='truckload464@gmail.com' or p_action not in ('save','revoke') or p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then return 'denied';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_email,0));
 select * into invite from public.admin_pending_invites where email=p_email for update;
 if p_action='revoke' then
  if invite.id is not null then
   delete from public.admin_pending_invites where id=invite.id;
   insert into public.admin_activity(actor_id,item_id,kind,details) values(p_actor,invite.id,'admin_team',jsonb_build_object('action','revoke_invite','status','completed','email',p_email,'role',invite.role,'reason',trim(p_reason)));
   return 'revoked';
  end if;
  if public.admin_team_change(p_actor,p_email,'revoke',p_role,p_permissions,p_reason) then return 'revoked';end if;
  return 'denied';
 end if;
 select id,email_confirmed_at,is_anonymous,banned_until into account from auth.users where lower(email)=p_email;
 if account.id is not null and (coalesce(account.is_anonymous,false) or account.banned_until>now()) then return 'denied';end if;
 if invite.id is null and account.email_confirmed_at is not null then
  if public.admin_team_change(p_actor,p_email,'save',p_role,p_permissions,p_reason) then return 'active';end if;
  return 'denied';
 end if;
 if invite.id is null and exists(select 1 from public.admin_team_members where email=p_email) then return 'denied';end if;
 insert into public.admin_pending_invites(email,user_id,role,permissions,staff_only) values(p_email,account.id,p_role,p_permissions,account.id is null)
 on conflict(email) do update set role=excluded.role,permissions=excluded.permissions,updated_at=now()
 returning id into item;
 insert into public.admin_activity(actor_id,item_id,kind,details) values(p_actor,item,'admin_team',jsonb_build_object('action','invite','status','pending','email',p_email,'role',p_role,'permissions',p_permissions,'reason',trim(p_reason)));
 return 'pending';
end;$$;
create function public.admin_invite_delivery(p_email text,p_invite uuid,p_user uuid,p_delivery text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare invitation public.admin_pending_invites%rowtype;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_email,0));
 select * into invitation from public.admin_pending_invites where id=p_invite and email=p_email for update;
 if invitation.id is null then return false;end if;
 if p_user is not null then
  if invitation.user_id is not null and invitation.user_id<>p_user then return false;end if;
  if not exists(select 1 from auth.users where id=p_user and lower(email)=p_email and not coalesce(is_anonymous,false)) then return false;end if;
  if invitation.staff_only then insert into public.admin_staff_identities(user_id) values(p_user) on conflict do nothing;end if;
 end if;
 update public.admin_pending_invites set user_id=coalesce(p_user,user_id),welcome_delivery=p_delivery,welcome_sent_at=case when p_delivery='accepted' then now() else null end where id=p_invite;
 return true;
end;$$;
create function public.admin_invite_accept(p_user uuid,p_email text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare invitation public.admin_pending_invites%rowtype;
begin
 if not exists(select 1 from auth.users where id=p_user and lower(email)=p_email and email_confirmed_at is not null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now())) then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended(p_email,0));
 select * into invitation from public.admin_pending_invites where email=p_email for update;
 if invitation.id is null or (invitation.user_id is not null and invitation.user_id<>p_user) then return false;end if;
 if exists(select 1 from public.admin_team_members where email=p_email and user_id<>p_user) then return false;end if;
 if invitation.staff_only then insert into public.admin_staff_identities(user_id) values(p_user) on conflict do nothing;end if;
 insert into public.admin_team_members(user_id,email,role,permissions,welcome_delivery,welcome_sent_at)
 values(p_user,p_email,invitation.role,invitation.permissions,invitation.welcome_delivery,invitation.welcome_sent_at)
 on conflict(user_id) do update set email=excluded.email,role=excluded.role,permissions=excluded.permissions,updated_at=now(),welcome_delivery=excluded.welcome_delivery,welcome_sent_at=excluded.welcome_sent_at;
 delete from public.admin_pending_invites where id=invitation.id;
 insert into public.admin_activity(actor_id,item_id,kind,details) values(p_user,p_user,'admin_team',jsonb_build_object('action','accept_invite','status','completed','email',p_email,'role',invitation.role));
 return true;
end;$$;
revoke all on function public.admin_team_prepare(uuid,text,text,text,text[],text),public.admin_invite_delivery(text,uuid,uuid,text),public.admin_invite_accept(uuid,text) from public,anon,authenticated;
grant execute on function public.admin_team_prepare(uuid,text,text,text,text[],text),public.admin_invite_delivery(text,uuid,uuid,text),public.admin_invite_accept(uuid,text) to service_role;
-- Staff-only identities are not drivers, including after staff access is revoked.
create or replace function truckload_private.cloud_account_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=(select auth.uid()) and (u.banned_until is null or u.banned_until<=now()) and not exists(select 1 from public.admin_staff_identities s where s.user_id=u.id));
$$;
create or replace function public.registered_driver_count() returns bigint language sql stable security invoker set search_path='' as $$
 select count(*) from auth.users u left join public.driver_profiles p on p.user_id=u.id
 where u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and lower(coalesce(u.email,''))<>'truckload464@gmail.com' and not exists(select 1 from public.admin_staff_identities s where s.user_id=u.id) and coalesce(p.status,'active')='active';
$$;
revoke all on function public.registered_driver_count() from public,anon,authenticated;
grant execute on function public.registered_driver_count() to service_role;

-- Preserve the existing admin API response shape; add archive metrics and profile fields.
create or replace function public.admin_overview_base_contacts(p_search text default '',p_offset int default 0) returns jsonb language sql security invoker set search_path='' as $$
 with drivers as (
 select u.id,u.email,u.created_at,u.last_sign_in_at,b.saved_at,
 coalesce(p.display_name,'') as display_name,coalesce(p.status,'active') as status,p.archived_at
 from auth.users u left join public.driver_profiles p on u.id=p.user_id
 left join public.driver_backups b on b.user_id=u.id
 where u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and lower(coalesce(u.email,''))<>'truckload464@gmail.com' and not exists(select 1 from public.admin_staff_identities s where s.user_id=u.id)
 ), matching as (
 select * from drivers where position(lower(coalesce(p_search,'')) in lower(coalesce(email,'')))>0
 or position(lower(coalesce(p_search,'')) in lower(display_name))>0
 )
 select jsonb_build_object(
 'driverCount',(select count(*) from drivers),
 'activeDrivers',(select count(*) from drivers where status='active'),
 'archivedDrivers',(select count(*) from drivers where status='archived'),
 'newDrivers',(select count(*) from drivers where created_at>=now()-interval '30 days'),
 'backupCount',(select count(*) from public.driver_backups),
 'pendingRequests',(select count(*) from public.deletion_requests where status<>'closed'),
 'pendingSupport',(select count(*) from public.support_messages where status<>'closed'),
 'driverTotal',(select count(*) from matching),
 'drivers',coalesce((select jsonb_agg(d) from (select * from matching order by created_at desc,id limit 50 offset greatest(p_offset,0)) d),'[]'::jsonb),
 'health',jsonb_build_object('emailFailures24h',(select count(*) from public.service_events where kind='email_request_failed' and created_at>now()-interval '24 hours'),'backupFailures24h',(select count(*) from public.service_events where kind='backup_failed' and created_at>now()-interval '24 hours'),'supportEmailFailures',(select count(*) from public.support_messages where email_delivery='failed')),
 'checkedAt',now());
$$;
revoke all on function public.admin_overview_base_contacts(text,int) from public,anon,authenticated;
grant execute on function public.admin_overview_base_contacts(text,int) to service_role;
create or replace function public.admin_metrics(p_days int default 30) returns jsonb language sql security invoker set search_path='' as $$
 with params as (select case when p_days in (7,30,90) then p_days else 30 end as days),
 bounds as (select days,date_trunc('day',now() at time zone 'UTC') at time zone 'UTC' as today from params),
 visits as (select v.* from public.website_visits v,bounds b where v.visited_at>=b.today-(b.days-1)*interval '1 day'),
 drivers as (select email_confirmed_at as registered_at from auth.users u where not exists(select 1 from public.admin_staff_identities s where s.user_id=u.id) and email_confirmed_at is not null and not coalesce(is_anonymous,false) and lower(coalesce(email,''))<>'truckload464@gmail.com')
 select jsonb_build_object(
 'days',b.days,'checkedAt',now(),
 'visits',(select count(*) from visits),
 'visitors',(select count(distinct visitor_id) from visits),
 'visitsToday',(select count(*) from visits where visited_at>=b.today),
 'registeredTotal',(select count(*) from drivers),
 'registeredNew',(select count(*) from drivers where registered_at>=b.today-(b.days-1)*interval '1 day'),
 'registeredToday',(select count(*) from drivers where registered_at>=b.today),
 'daily',(select jsonb_agg(jsonb_build_object('date',to_char(day at time zone 'UTC','YYYY-MM-DD'),'visits',(select count(*) from visits where visited_at>=day and visited_at<day+interval '1 day'),'registrations',(select count(*) from drivers where registered_at>=day and registered_at<day+interval '1 day')) order by day) from generate_series(b.today-(b.days-1)*interval '1 day',b.today,interval '1 day') as day)
 ) from bounds b;
$$;
revoke all on function public.admin_metrics(int) from public,anon,authenticated;
grant execute on function public.admin_metrics(int) to service_role;
create or replace function public.admin_overview(p_search text default '',p_offset int default 0)
returns jsonb language sql security invoker set search_path='' as $$
 with base as (select public.admin_overview_base_contacts(p_search,p_offset) result),
 enriched as (
  select coalesce(jsonb_agg(d||jsonb_build_object(
   'first_name',coalesce(p.first_name,''),'last_name',coalesce(p.last_name,''),'phone',coalesce(p.phone,''),
   'address_line1',coalesce(p.address_line1,''),'address_line2',coalesce(p.address_line2,''),
   'address_city',coalesce(p.address_city,''),'address_region',coalesce(p.address_region,''),
   'address_postal_code',coalesce(p.address_postal_code,''),'address_country',coalesce(p.address_country,''),
   'disabled',coalesce(u.banned_until>now(),false),'banned_until',u.banned_until
  ) order by n),'[]'::jsonb) rows
  from base cross join lateral jsonb_array_elements(base.result->'drivers') with ordinality as drivers(d,n)
  left join public.driver_profiles p on p.user_id=(d->>'id')::uuid
  join auth.users u on u.id=(d->>'id')::uuid
 )
 select jsonb_set(base.result,'{drivers}',enriched.rows) || jsonb_build_object('disabledDrivers',(
  select count(*) from auth.users u where u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
  and lower(coalesce(u.email,''))<>'truckload464@gmail.com' and not exists(select 1 from public.admin_staff_identities s where s.user_id=u.id) and u.banned_until>now()
 )) from base,enriched;
$$;
revoke all on function public.admin_overview(text,int) from public,anon,authenticated;
grant execute on function public.admin_overview(text,int) to service_role;

