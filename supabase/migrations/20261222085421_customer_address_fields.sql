-- Optional customer mailing address. Empty strings mean not supplied.
-- Additive defaults preserve existing profiles and older clients.
alter table public.driver_profiles
 add column address_line1 text not null default '' check (char_length(address_line1)<=150 and address_line1 !~ '[[:cntrl:]]'),
 add column address_line2 text not null default '' check (char_length(address_line2)<=150 and address_line2 !~ '[[:cntrl:]]'),
 add column address_city text not null default '' check (char_length(address_city)<=100 and address_city !~ '[[:cntrl:]]'),
 add column address_region text not null default '' check (char_length(address_region)<=100 and address_region !~ '[[:cntrl:]]'),
 add column address_postal_code text not null default '' check (char_length(address_postal_code)<=32 and address_postal_code !~ '[[:cntrl:]]'),
 add column address_country text not null default '' check (char_length(address_country)<=100 and address_country !~ '[[:cntrl:]]');

-- Keep existing owner-only SELECT, INSERT and UPDATE policies and their WITH CHECK.
-- No new access for anon, and authenticated cannot write other customers' rows.
grant insert(address_line1,address_line2,address_city,address_region,address_postal_code,address_country),
 update(address_line1,address_line2,address_city,address_region,address_postal_code,address_country)
 on public.driver_profiles to authenticated;

-- Expand only the existing service-role-only overview. Its Edge Function verifies
-- the trusted Auth identity and administrator email before calling this RPC.
-- Retain the original counts, search, ordering and pagination. Never expose
-- contact addresses through the public-stats aggregate or client-side metadata.
create or replace function public.admin_overview(p_search text default '',p_offset int default 0)
returns jsonb language sql security invoker set search_path='' as $$
 with base as (select public.admin_overview_base_contacts(p_search,p_offset) result),
 enriched as (
  select coalesce(jsonb_agg(d||jsonb_build_object(
   'first_name',coalesce(p.first_name,''),'last_name',coalesce(p.last_name,''),'phone',coalesce(p.phone,''),
   'address_line1',coalesce(p.address_line1,''),'address_line2',coalesce(p.address_line2,''),
   'address_city',coalesce(p.address_city,''),'address_region',coalesce(p.address_region,''),
   'address_postal_code',coalesce(p.address_postal_code,''),'address_country',coalesce(p.address_country,'')
  ) order by n),'[]'::jsonb) rows
  from base cross join lateral jsonb_array_elements(base.result->'drivers') with ordinality as drivers(d,n)
  left join public.driver_profiles p on p.user_id=(d->>'id')::uuid
 )
 select jsonb_set(base.result,'{drivers}',enriched.rows) from base,enriched;
$$;
revoke all on function public.admin_overview(text,int) from public,anon,authenticated;
grant execute on function public.admin_overview(text,int) to service_role;
