-- Gmail remains separate from the signed Resend webhook.
alter table public.admin_welcome_attempts drop constraint admin_welcome_attempts_provider_check;
alter table public.admin_welcome_attempts add constraint admin_welcome_attempts_provider_check check(provider in ('resend','auth','gmail'));
create or replace function public.admin_welcome_finish(p_attempt uuid,p_status text,p_provider text,p_provider_id text) returns text language plpgsql security invoker set search_path='' as $$
declare a public.admin_welcome_attempts%rowtype; legacy text;
begin
 if p_status not in ('accepted','sent','failed','not_configured') or p_provider not in ('resend','auth','gmail') then return 'failed';end if;
 select * into a from public.admin_welcome_attempts where id=p_attempt for update;
 if not found then return 'failed';end if;
 if a.provider_id is not null and p_provider_id is not null and a.provider_id<>p_provider_id then return 'failed';end if;
 update public.admin_welcome_attempts set
 status=case when event_at is null then p_status else status end,
 provider=coalesce(provider,p_provider),provider_id=coalesce(provider_id,p_provider_id),
 sent_at=case when p_status in ('accepted','sent') then coalesce(sent_at,now()) else sent_at end
 where id=p_attempt returning * into a;
 legacy=case when a.status in ('accepted','sent','delivered','delayed','bounced','complained','suppressed') then 'accepted' when a.status='not_configured' then 'not_configured' else 'failed' end;
 update public.admin_team_members set welcome_delivery=legacy,welcome_sent_at=a.sent_at where welcome_attempt_id=p_attempt;
 update public.admin_pending_invites set welcome_delivery=legacy,welcome_sent_at=a.sent_at where welcome_attempt_id=p_attempt;
 return a.status;
end;$$;
create function public.admin_gmail_welcome_event(p_attempt uuid,p_email text,p_provider_id text,p_status text,p_event_at timestamptz) returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.admin_welcome_attempts%rowtype; legacy text;
begin
 if p_status not in ('delivered','delayed','bounced') or p_provider_id is null or char_length(p_provider_id)>128 or p_event_at is null then return false;end if;
 select * into a from public.admin_welcome_attempts where id=p_attempt and email=p_email for update;
 if not found or a.provider is distinct from 'gmail' or (a.provider_id is not null and a.provider_id<>p_provider_id) then return false;end if;
 if p_event_at<a.created_at-interval '5 minutes' then return false;end if;
 if a.event_at is not null and (p_event_at<a.event_at or (a.status in ('delivered','bounced','complained','suppressed','failed') and p_status in ('sent','delayed')) or (a.status in ('bounced','complained','suppressed') and p_status='delivered')) then return true;end if;
 update public.admin_welcome_attempts set provider='gmail',provider_id=p_provider_id,status=p_status,event_at=p_event_at,
 sent_at=coalesce(sent_at,p_event_at),delivered_at=case when p_status='delivered' then coalesce(delivered_at,p_event_at) else delivered_at end
 where id=p_attempt returning * into a;
 legacy='accepted';
 update public.admin_team_members set welcome_delivery=legacy,welcome_sent_at=a.sent_at where welcome_attempt_id=p_attempt;
 update public.admin_pending_invites set welcome_delivery=legacy,welcome_sent_at=a.sent_at where welcome_attempt_id=p_attempt;
 return true;
end;$$;

create function public.admin_gmail_welcome_pending() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t)),'[]'::jsonb) from (
 select a.id,a.email,a.provider_id,a.created_at from public.admin_welcome_attempts a
 where provider='gmail' and provider_id is not null and status in ('sent','accepted','delayed') and created_at>now()-interval '30 days'
 and (exists(select 1 from public.admin_team_members m where m.welcome_attempt_id=a.id) or exists(select 1 from public.admin_pending_invites p where p.welcome_attempt_id=a.id))
 order by created_at desc limit 50
 ) t;
$$;
revoke all on function public.admin_gmail_welcome_event(uuid,text,text,text,timestamptz),public.admin_gmail_welcome_pending() from public,anon,authenticated;
grant execute on function public.admin_gmail_welcome_event(uuid,text,text,text,timestamptz),public.admin_gmail_welcome_pending() to service_role;
create or replace function public.admin_welcome_event(p_attempt uuid,p_email text,p_provider_id text,p_status text,p_event_at timestamptz) returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.admin_welcome_attempts%rowtype; legacy text;
begin
 if p_status not in ('sent','delivered','delayed','bounced','complained','suppressed','failed') or p_provider_id is null or char_length(p_provider_id)>128 or p_event_at is null then return false;end if;
 select * into a from public.admin_welcome_attempts where id=p_attempt and email=p_email for update;
 if not found or a.provider in ('auth','gmail') or (a.provider_id is not null and a.provider_id<>p_provider_id) then return false;end if;
 if p_event_at<a.created_at-interval '5 minutes' then return false;end if;
 if a.event_at is not null and (p_event_at<a.event_at or (a.status in ('delivered','bounced','complained','suppressed','failed') and p_status in ('sent','delayed')) or (a.status in ('bounced','complained','suppressed') and p_status='delivered')) then return true;end if;
 update public.admin_welcome_attempts set provider='resend',provider_id=p_provider_id,status=p_status,event_at=p_event_at,
 sent_at=coalesce(sent_at,p_event_at),delivered_at=case when p_status='delivered' then coalesce(delivered_at,p_event_at) else delivered_at end
 where id=p_attempt returning * into a;
 legacy=case when a.status='failed' then 'failed' else 'accepted' end;
 update public.admin_team_members set welcome_delivery=legacy,welcome_sent_at=a.sent_at where welcome_attempt_id=p_attempt;
 update public.admin_pending_invites set welcome_delivery=legacy,welcome_sent_at=a.sent_at where welcome_attempt_id=p_attempt;
 return true;
end;$$;
