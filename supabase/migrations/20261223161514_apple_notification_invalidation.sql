-- Store only delivery IDs, never signed payloads or customer information.
create table public.apple_notification_receipts (
  environment text not null check (environment in ('Sandbox','Production')),
  notification_uuid uuid not null,
  received_at timestamptz not null default now(),
  primary key(environment,notification_uuid)
);
alter table public.apple_notification_receipts enable row level security;
revoke all on public.apple_notification_receipts from public,anon,authenticated;
grant select,insert on public.apple_notification_receipts to service_role;

-- Atomic deduplication and invalidation. Only the signature-verifying service
-- may call this function. The next authenticated status check obtains Apple's
-- current state rather than treating potentially out-of-order events as truth.
create function public.invalidate_apple_paid_entitlement(
  p_environment text,p_notification_uuid uuid,p_original_transaction_id text
) returns boolean language plpgsql security invoker set search_path='' as $$
declare inserted boolean; owner_id uuid; received timestamptz;
begin
  if p_environment is null or p_environment not in ('Sandbox','Production')
    or p_notification_uuid is null or (p_original_transaction_id is not null
    and p_original_transaction_id !~ '^[0-9]{1,30}$') then
    raise exception 'Invalid notification identity';
  end if;
  insert into public.apple_notification_receipts(environment,notification_uuid)
  values(p_environment,p_notification_uuid) on conflict do nothing returning true into inserted;
  if not coalesce(inserted,false) then return false; end if;
  if p_original_transaction_id is null then return true; end if;
  select user_id into owner_id from public.apple_subscription_links
    where environment=p_environment and original_transaction_id=p_original_transaction_id;
  if owner_id is not null then
    received:=clock_timestamp();
    perform public.record_apple_paid_entitlement(owner_id,p_environment,'inactive',received,received,received);
  end if;
  return true;
end;
$$;
revoke all on function public.invalidate_apple_paid_entitlement(text,uuid,text) from public,anon,authenticated;
grant execute on function public.invalidate_apple_paid_entitlement(text,uuid,text) to service_role;

