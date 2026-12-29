-- Private per-account synchronized records and original rate confirmations.
create table public.driver_sync_records (
 user_id uuid not null references auth.users(id) on delete cascade,
 record_key text not null check (record_key in ('sagi-profile','sagi-trips','sagi-fuel','sagi-provider','truckload-business-budgets','truckload-business-expenses')),
 value jsonb not null,
 revision bigint not null default 1 check (revision > 0),
 updated_at timestamptz not null default now(),
 primary key(user_id,record_key),
 check ((record_key='sagi-profile' and jsonb_typeof(value)='object') or
 (record_key='sagi-provider' and jsonb_typeof(value)='string') or
 (record_key not in ('sagi-profile','sagi-provider') and jsonb_typeof(value)='array'))
);
create table public.driver_documents (
 user_id uuid not null references auth.users(id) on delete cascade,
 id uuid not null,
 metadata jsonb not null check (jsonb_typeof(metadata)='object'),
 deleted boolean not null default false,
 updated_at timestamptz not null default now(),
 primary key(user_id,id)
);
alter table public.driver_sync_records enable row level security;
alter table public.driver_documents enable row level security;
revoke all on public.driver_sync_records,public.driver_documents from public,anon,authenticated;
grant select,insert,update on public.driver_sync_records,public.driver_documents to authenticated;
grant all on public.driver_sync_records,public.driver_documents to service_role;
create policy driver_sync_own on public.driver_sync_records for all to authenticated
 using (user_id=(select auth.uid()) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()))
 with check (user_id=(select auth.uid()) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()));
create policy driver_docs_own on public.driver_documents for all to authenticated
 using (user_id=(select auth.uid()) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()))
 with check (user_id=(select auth.uid()) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()));
create function truckload_private.sync_record_revision() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='UPDATE' then
  if new.user_id<>old.user_id or new.record_key<>old.record_key or new.revision<>old.revision+1 then
   raise exception 'Invalid sync revision';
  end if;
 else
  if new.revision<>1 then raise exception 'Invalid initial revision'; end if;
 end if;
 new.updated_at=now(); return new;
end;
$$;
create trigger sync_record_revision before insert or update on public.driver_sync_records for each row execute function truckload_private.sync_record_revision();
insert into storage.buckets(id,name,public,allowed_mime_types)
 values ('truckload-driver-documents','truckload-driver-documents',false,array['application/pdf','image/jpeg','image/png','image/webp']);
create policy truckload_document_select on storage.objects for select to authenticated
 using (bucket_id='truckload-driver-documents' and (storage.foldername(name))[1]=(select auth.uid()::text) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()));
create policy truckload_document_insert on storage.objects for insert to authenticated
 with check (bucket_id='truckload-driver-documents' and (storage.foldername(name))[1]=(select auth.uid()::text) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()));
create policy truckload_document_update on storage.objects for update to authenticated
 using (bucket_id='truckload-driver-documents' and (storage.foldername(name))[1]=(select auth.uid()::text) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()))
 with check (bucket_id='truckload-driver-documents' and (storage.foldername(name))[1]=(select auth.uid()::text) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()));
create policy truckload_document_delete on storage.objects for delete to authenticated
 using (bucket_id='truckload-driver-documents' and (storage.foldername(name))[1]=(select auth.uid()::text) and not coalesce((select (auth.jwt()->>'is_anonymous')::boolean),false) and (select truckload_private.cloud_account_enabled()));
