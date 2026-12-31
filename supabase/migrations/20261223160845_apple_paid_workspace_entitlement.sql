-- Build 5 review only: no deployment or alteration of existing beta backups.
-- Entitlements must be written by a server after Apple transaction/status verification.
create table public.apple_paid_entitlements (
  user_id uuid not null references auth.users(id) on delete cascade,
  environment text not null check (environment in ('Sandbox','Production')),
  status text not null check (status in ('trial','subscribed','inactive')),
  verified_at timestamptz not null,
  expires_at timestamptz not null,
  valid_until timestamptz not null,
  primary key (user_id, environment),
  check (valid_until <= verified_at + interval '5 minutes'),
  check (status = 'inactive' or (expires_at > verified_at and valid_until > verified_at and valid_until <= expires_at))
);
alter table public.apple_paid_entitlements enable row level security;
revoke all on public.apple_paid_entitlements from public, anon, authenticated;
grant select on public.apple_paid_entitlements to authenticated;
grant select, insert, update, delete on public.apple_paid_entitlements to service_role;
create policy paid_entitlement_own_read on public.apple_paid_entitlements for select to authenticated
using ((select auth.uid())=user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false));

-- Separate paid sync data from existing optional free-beta backups, and keep Apple
-- review/sandbox data isolated from live customer records even for the same user.
create table public.paid_workspace_records (
  user_id uuid not null references auth.users(id) on delete cascade,
  environment text not null check (environment in ('Sandbox','Production')),
  payload jsonb not null,
  revision bigint not null default 1 check (revision > 0),
  saved_at timestamptz not null default now(),
  primary key (user_id, environment),
  constraint paid_workspace_shape check (coalesce(
    jsonb_typeof(payload)='object' and payload->>'format'='truckload-cloud-backup'
    and payload->>'version'='1' and jsonb_typeof(payload->'records')='object'
    and ((payload->'records') - array['sagi-profile','sagi-trips','sagi-fuel','sagi-provider','truckload-business-budgets','truckload-business-expenses'])='{}'::jsonb
    and octet_length(payload::text)<=2097152,false))
);
alter table public.paid_workspace_records enable row level security;
revoke all on public.paid_workspace_records from public, anon, authenticated;
grant select, insert, update, delete on public.paid_workspace_records to authenticated;
grant select, insert, update, delete on public.paid_workspace_records to service_role;
create policy paid_workspace_own_read on public.paid_workspace_records for select to authenticated
using ((select auth.uid())=user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false));
create policy paid_workspace_own_delete on public.paid_workspace_records for delete to authenticated
using ((select auth.uid())=user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false));
-- Only fresh, environment-matched, server-verified entitlements permit writes.
create policy paid_workspace_insert on public.paid_workspace_records for insert to authenticated
with check ((select auth.uid())=user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false)
  and exists (select 1 from public.apple_paid_entitlements e where e.user_id=paid_workspace_records.user_id
    and e.environment=paid_workspace_records.environment and e.status in ('trial','subscribed')
    and e.verified_at<=statement_timestamp() and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()));
create policy paid_workspace_update on public.paid_workspace_records for update to authenticated
using ((select auth.uid())=user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false)
  and exists (select 1 from public.apple_paid_entitlements e where e.user_id=paid_workspace_records.user_id
    and e.environment=paid_workspace_records.environment and e.status in ('trial','subscribed')
    and e.verified_at<=statement_timestamp() and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()))
with check ((select auth.uid())=user_id and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false)
  and exists (select 1 from public.apple_paid_entitlements e where e.user_id=paid_workspace_records.user_id
    and e.environment=paid_workspace_records.environment and e.status in ('trial','subscribed')
    and e.verified_at<=statement_timestamp() and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()));
create function public.stamp_paid_workspace() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
  new.saved_at:=now();
  if TG_OP='INSERT' then new.revision:=1;
  else
    if new.user_id<>old.user_id or new.environment<>old.environment then raise exception 'Workspace identity cannot change'; end if;
    new.revision:=old.revision+1;
  end if;
  return new;
end;
$$;
revoke all on function public.stamp_paid_workspace() from public, anon, authenticated;
create trigger stamp_paid_workspace before insert or update on public.paid_workspace_records
for each row execute function public.stamp_paid_workspace();

-- Only the verifier service role may record a check. In-flight older status checks
-- cannot overwrite a newer result; the caller must retry a rejected stale check.
create function public.record_apple_paid_entitlement(p_user_id uuid,p_environment text,p_status text,
 p_verified_at timestamptz,p_expires_at timestamptz,p_valid_until timestamptz) returns boolean
language plpgsql security invoker set search_path='' as $$
declare applied boolean;
begin
  insert into public.apple_paid_entitlements as e(user_id,environment,status,verified_at,expires_at,valid_until)
  values(p_user_id,p_environment,p_status,p_verified_at,p_expires_at,p_valid_until)
  on conflict(user_id,environment) do update set status=excluded.status,verified_at=excluded.verified_at,
    expires_at=excluded.expires_at,valid_until=excluded.valid_until
  where e.verified_at < excluded.verified_at
  returning true into applied;
  return coalesce(applied,false);
end;
$$;
revoke all on function public.record_apple_paid_entitlement(uuid,text,text,timestamptz,timestamptz,timestamptz) from public,anon,authenticated;
grant execute on function public.record_apple_paid_entitlement(uuid,text,text,timestamptz,timestamptz,timestamptz) to service_role;

