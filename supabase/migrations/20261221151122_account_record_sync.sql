-- Additive, opt-in account sync storage. Existing device data and backups are untouched.
create table public.driver_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('trip','fuel','budget','expense','profile','provider')),
  record_id text not null check (length(record_id) between 1 and 128),
  payload jsonb,
  deleted boolean not null,
  revision bigint not null default 1 check (revision > 0),
  updated_at timestamptz not null default now(),
  primary key (user_id, kind, record_id),
  check (case when deleted then payload is null else
    payload is not null and octet_length(payload::text) <= 262144
    and (case when kind='provider' then jsonb_typeof(payload)='string'
      else jsonb_typeof(payload)='object' end) end),
  check (kind not in ('profile','provider') or record_id='settings')
);
alter table public.driver_records enable row level security;
revoke all on public.driver_records from public, anon, authenticated;
grant select on public.driver_records to authenticated;
create policy own_driver_records on public.driver_records for select to authenticated
  using ((select auth.uid()) = user_id);

-- Atomic compare and swap. A revision mismatch returns no row, never overwrites.
-- Tombstones prevent a stale offline device from resurrecting deleted records.
create function public.write_driver_record(p_owner_id uuid,p_kind text,p_record_id text,p_payload jsonb,
  p_deleted boolean,p_expected_revision bigint)
returns setof public.driver_records
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null or owner_id is distinct from p_owner_id then raise exception 'Sign in required' using errcode='42501'; end if;
  if p_expected_revision is null or p_expected_revision < 0 then
    raise exception 'Invalid expected revision' using errcode='22023';
  end if;
  if p_expected_revision=0 then
    return query insert into public.driver_records(user_id,kind,record_id,payload,deleted)
      values(owner_id,p_kind,p_record_id,p_payload,p_deleted)
      on conflict(user_id,kind,record_id) do nothing returning *;
  else
    return query update public.driver_records
      set payload=p_payload,deleted=p_deleted,revision=revision+1,updated_at=now()
      where user_id=owner_id and kind=p_kind and record_id=p_record_id
        and revision=p_expected_revision returning *;
  end if;
end;
$$;
revoke all on function public.write_driver_record(uuid,text,text,jsonb,boolean,bigint) from public, anon, authenticated;
grant execute on function public.write_driver_record(uuid,text,text,jsonb,boolean,bigint) to authenticated;
