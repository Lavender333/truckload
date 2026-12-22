-- Registration profile management, with separate Auth sign-in restriction.
-- Privileged functions remain service-role only; the Edge Function verifies owner identity.
grant select(banned_until) on auth.users to service_role;
grant insert,update on public.driver_profiles to service_role;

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
  and lower(coalesce(u.email,''))<>'truckload464@gmail.com' and u.banned_until>now()
 )) from base,enriched;
$$;
revoke all on function public.admin_overview(text,int) from public,anon,authenticated;
grant execute on function public.admin_overview(text,int) to service_role;

-- Profile changes and their audit record commit in a single transaction.
create function public.admin_change_driver_profile(p_actor uuid,p_target uuid,p_action text,p_fields jsonb,p_reason text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare previous_status text;
begin
 if p_actor=p_target or not exists(select 1 from auth.users where id=p_actor and lower(email)='truckload464@gmail.com' and email_confirmed_at is not null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now())) then return false; end if;
 if not exists(select 1 from auth.users where id=p_target and lower(coalesce(email,''))<>'truckload464@gmail.com' and email_confirmed_at is not null and not coalesce(is_anonymous,false)) then return false; end if;
 if p_action not in ('edit','archive','reactivate') or p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then return false;end if;
 insert into public.driver_profiles(user_id) values(p_target) on conflict(user_id) do nothing;
 select status into previous_status from public.driver_profiles where user_id=p_target for update;
 if p_action='edit' then
  update public.driver_profiles set
   first_name=p_fields->>'first_name',last_name=p_fields->>'last_name',phone=p_fields->>'phone',
   display_name=case when trim(concat_ws(' ',p_fields->>'first_name',p_fields->>'last_name'))='' and first_name='' and last_name='' then display_name else left(trim(concat_ws(' ',p_fields->>'first_name',p_fields->>'last_name')),120) end,
   address_line1=p_fields->>'address_line1',address_line2=p_fields->>'address_line2',address_city=p_fields->>'address_city',
   address_region=p_fields->>'address_region',address_postal_code=p_fields->>'address_postal_code',address_country=p_fields->>'address_country',contact_details_completed=true
  where user_id=p_target;
 else
  update public.driver_profiles set status=case when p_action='archive' then 'archived' else 'active' end where user_id=p_target;
 end if;
 insert into public.admin_activity(actor_id,item_id,kind,details) values(p_actor,p_target,'customer_account',
  jsonb_build_object('action',p_action,'status','completed','reason',trim(p_reason),'previous_profile_status',previous_status));
 return true;
end;$$;
revoke all on function public.admin_change_driver_profile(uuid,uuid,text,jsonb,text) from public,anon,authenticated;
grant execute on function public.admin_change_driver_profile(uuid,uuid,text,jsonb,text) to service_role;

-- Ban enforcement for existing access tokens: only the caller's own ban status
-- is checked. No public tables/views or arbitrary user-ID arguments are exposed.
create schema if not exists truckload_private;
revoke all on schema truckload_private from public,anon,authenticated;
grant usage on schema truckload_private to authenticated;
create function truckload_private.cloud_account_enabled() returns boolean language sql stable security definer set search_path='' as $$
 select exists(select 1 from auth.users u where u.id=(select auth.uid()) and (u.banned_until is null or u.banned_until<=now()));
$$;
revoke all on function truckload_private.cloud_account_enabled() from public,anon,authenticated;
grant execute on function truckload_private.cloud_account_enabled() to authenticated;
create policy enabled_profile_access on public.driver_profiles as restrictive for all to authenticated
 using ((select truckload_private.cloud_account_enabled())) with check ((select truckload_private.cloud_account_enabled()));
create policy enabled_backup_access on public.driver_backups as restrictive for all to authenticated
 using ((select truckload_private.cloud_account_enabled())) with check ((select truckload_private.cloud_account_enabled()));
