-- Draft: retain only separately justified billing references, not the customer account.
-- Do not deploy until the legal retention schedule and deletion worker are approved.
create table public.required_billing_retention (
  id uuid primary key default gen_random_uuid(),
  original_transaction_id text not null check (original_transaction_id ~ '^[0-9]{1,30}$'),
  purpose text not null check (purpose in ('billing','tax','fraud_prevention','legal_obligation')),
  -- A reviewed retention policy reference, not free-form customer or document data.
  policy_reference text not null check (policy_reference ~ '^[A-Za-z0-9_-]{1,80}$'),
  recorded_at date not null default current_date,
  retain_until date not null check (retain_until > recorded_at),
  unique (original_transaction_id, purpose, policy_reference)
);
create index required_billing_retention_expiry on public.required_billing_retention(retain_until);
alter table public.required_billing_retention enable row level security;
revoke all on public.required_billing_retention from public, anon, authenticated;
grant select, insert, delete on public.required_billing_retention to service_role;
-- No access for customers; no email, name, phone, account ID, trip data or document payload.
-- The trusted operator must determine the applicable lawful basis and end date before insertion.
create function public.purge_expired_required_billing_retention() returns bigint
language plpgsql security invoker set search_path='' as $$
declare removed bigint;
begin
  delete from public.required_billing_retention where retain_until <= current_date;
  get diagnostics removed = row_count;
  return removed;
end;
$$;
revoke all on function public.purge_expired_required_billing_retention() from public, anon, authenticated;
grant execute on function public.purge_expired_required_billing_retention() to service_role;

-- Copy only a verified production transaction reference owned by the account being
-- deleted. No automatic blanket copy; an approved retention decision is required.
create function public.retain_required_billing_reference(
  p_user_id uuid, p_original_transaction_id text, p_purpose text,
  p_policy_reference text, p_retain_until date
) returns uuid language plpgsql security invoker set search_path='' as $$
declare retained_id uuid;
begin
  if not exists (
    select 1 from public.apple_subscription_links
    where environment='Production' and user_id=p_user_id
      and original_transaction_id=p_original_transaction_id
  ) then
    raise exception 'No matching production subscription for this account';
  end if;
  insert into public.required_billing_retention(original_transaction_id,purpose,policy_reference,retain_until)
  values(p_original_transaction_id,p_purpose,p_policy_reference,p_retain_until)
  on conflict (original_transaction_id,purpose,policy_reference) do nothing
  returning id into retained_id;
  if retained_id is null then
    select id into retained_id from public.required_billing_retention
    where original_transaction_id=p_original_transaction_id and purpose=p_purpose
      and policy_reference=p_policy_reference and retain_until=p_retain_until;
    if retained_id is null then raise exception 'Retention decision changed; review the existing record'; end if;
  end if;
  return retained_id;
end;
$$;
revoke all on function public.retain_required_billing_reference(uuid,text,text,text,date) from public,anon,authenticated;
grant execute on function public.retain_required_billing_reference(uuid,text,text,text,date) to service_role;
