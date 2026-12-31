-- REVIEW ONLY: apply after actual Apple lifecycle and web access tests pass. No data deletion.
-- Keep existing ownership policies; restrictive policies additionally gate paid writes.
create policy driver_sync_records_paid_insert on public.driver_sync_records as restrictive for insert to authenticated
 with check (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()));
create policy driver_sync_records_paid_update on public.driver_sync_records as restrictive for update to authenticated
 using (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()))
 with check (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()));
create policy driver_documents_paid_insert on public.driver_documents as restrictive for insert to authenticated
 with check (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()));
create policy driver_documents_paid_update on public.driver_documents as restrictive for update to authenticated
 using (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()))
 with check (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()));
create policy driver_backups_paid_insert on public.driver_backups as restrictive for insert to authenticated
 with check (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()));
create policy driver_backups_paid_update on public.driver_backups as restrictive for update to authenticated
 using (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()))
 with check (exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp()));
create policy truckload_document_paid_insert on storage.objects as restrictive for insert to authenticated
 with check ((bucket_id <> 'truckload-driver-documents' or exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp())));
create policy truckload_document_paid_update on storage.objects as restrictive for update to authenticated
 using ((bucket_id <> 'truckload-driver-documents' or exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp())))
 with check ((bucket_id <> 'truckload-driver-documents' or exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp())));
create policy truckload_document_paid_delete on storage.objects as restrictive for delete to authenticated
 using ((bucket_id <> 'truckload-driver-documents' or exists (select 1 from public.apple_paid_entitlements e
 where e.user_id=(select auth.uid()) and e.environment='Production'
 and e.status in ('trial','subscribed') and e.verified_at<=statement_timestamp()
 and e.expires_at>statement_timestamp() and e.valid_until>statement_timestamp())));
