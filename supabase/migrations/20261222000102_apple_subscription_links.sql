-- Server-owned mapping, never an entitlement by itself. Sandbox and production stay separate.
create table public.apple_subscription_links (
  environment text not null check (environment in ('Sandbox','Production')),
  original_transaction_id text not null check (original_transaction_id ~ '^[0-9]{1,30}$'),
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (environment, original_transaction_id)
);
create index apple_subscription_links_owner on public.apple_subscription_links(user_id, environment);
alter table public.apple_subscription_links enable row level security;
revoke all on public.apple_subscription_links from anon, authenticated;
grant select, insert on public.apple_subscription_links to service_role;
-- No client read/write policy; only the verifier may link a validated Apple transaction.
