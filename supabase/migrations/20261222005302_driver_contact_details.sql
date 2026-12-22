-- Optional contact details; existing profiles retain their display name unchanged.
alter table public.driver_profiles
 add column if not exists first_name text not null default '' check(char_length(first_name)<=60),
 add column if not exists last_name text not null default '' check(char_length(last_name)<=60),
 add column if not exists phone text not null default '' check(char_length(phone)<=32 and (phone='' or (phone ~ '^[+0-9(). -]+$' and char_length(regexp_replace(phone,'[^0-9]','','g')) between 7 and 15))),
 add column if not exists contact_details_completed boolean not null default false;
grant insert(first_name,last_name,phone,contact_details_completed),
 update(first_name,last_name,phone,contact_details_completed) on public.driver_profiles to authenticated;

-- Keep the original authorization and account-selection logic; enrich its private
-- service-role response rather than embedding an administrator identity in migration source.
do $$ begin
 if to_regprocedure('public.admin_overview_base_contacts(text,integer)') is null then
  alter function public.admin_overview(text,integer) rename to admin_overview_base_contacts;
 end if;
end $$;
revoke all on function public.admin_overview_base_contacts(text,int) from public,anon,authenticated;
grant execute on function public.admin_overview_base_contacts(text,int) to service_role;
create or replace function public.admin_overview(p_search text default '',p_offset int default 0) returns jsonb language sql security invoker set search_path='' as $$
 with base as (select public.admin_overview_base_contacts(p_search,p_offset) result),
 enriched as (select coalesce(jsonb_agg(d||jsonb_build_object('first_name',coalesce(p.first_name,''),'last_name',coalesce(p.last_name,''),'phone',coalesce(p.phone,'')) order by n),'[]'::jsonb) rows
 from base cross join lateral jsonb_array_elements(base.result->'drivers') with ordinality as drivers(d,n)
 left join public.driver_profiles p on p.user_id=(d->>'id')::uuid)
 select jsonb_set(base.result,'{drivers}',enriched.rows) from base,enriched;
$$;
revoke all on function public.admin_overview(text,int) from public,anon,authenticated;
grant execute on function public.admin_overview(text,int) to service_role;
