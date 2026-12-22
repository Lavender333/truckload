-- A reversible archive is NOT deletion. The user explicitly consents to retention.
-- Permanently deleting Auth identity cascades the profile; no archive copy survives deletion.
create table public.driver_profiles (
 user_id uuid primary key references auth.users(id) on delete cascade,
 display_name text not null default '' check(char_length(display_name)<=120),
 status text not null default 'active' check(status in ('active','archived')),
 archived_at timestamptz,
 updated_at timestamptz not null default now()
);
alter table public.driver_profiles enable row level security;
revoke all on public.driver_profiles from public,anon,authenticated;
grant select on public.driver_profiles to authenticated;
grant insert(user_id,display_name,status),update(display_name,status) on public.driver_profiles to authenticated;
grant select on public.driver_profiles to service_role;
create policy own_profile_read on public.driver_profiles for select to authenticated using ((select auth.uid())=user_id);
create policy own_profile_insert on public.driver_profiles for insert to authenticated with check ((select auth.uid())=user_id);
create policy own_profile_update on public.driver_profiles for update to authenticated using ((select auth.uid())=user_id) with check ((select auth.uid())=user_id);
create function public.stamp_driver_profile() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 new.updated_at:=now();
 if new.status='active' then new.archived_at:=null;
 elsif TG_OP='INSERT' then new.archived_at:=now();
 elsif old.status<>'archived' then new.archived_at:=now();
 else new.archived_at:=old.archived_at;
 end if;
 return new;
end;$$;
revoke all on function public.stamp_driver_profile() from public,anon,authenticated;
create trigger stamp_driver_profile before insert or update on public.driver_profiles for each row execute function public.stamp_driver_profile();

-- Only the Edge Function's service role may query this aggregate. No Auth rows
-- or profile details are exposed to unauthenticated clients.
create function public.registered_driver_count() returns bigint language sql stable security invoker set search_path='' as $$
 select count(*) from auth.users u left join public.driver_profiles p on p.user_id=u.id
 where u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and lower(coalesce(u.email,''))<>'truckload464@gmail.com' and coalesce(p.status,'active')='active';
$$;
revoke all on function public.registered_driver_count() from public,anon,authenticated;
grant execute on function public.registered_driver_count() to service_role;

-- Preserve the existing admin API response shape; add archive metrics and profile fields.
create or replace function public.admin_overview(p_search text default '',p_offset int default 0) returns jsonb language sql security invoker set search_path='' as $$
 with drivers as (
 select u.id,u.email,u.created_at,u.last_sign_in_at,b.saved_at,
 coalesce(p.display_name,'') as display_name,coalesce(p.status,'active') as status,p.archived_at
 from auth.users u left join public.driver_profiles p on u.id=p.user_id
 left join public.driver_backups b on b.user_id=u.id
 where u.email_confirmed_at is not null and not coalesce(u.is_anonymous,false)
 and lower(coalesce(u.email,''))<>'truckload464@gmail.com'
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
revoke all on function public.admin_overview(text,int) from public,anon,authenticated;
grant execute on function public.admin_overview(text,int) to service_role;
