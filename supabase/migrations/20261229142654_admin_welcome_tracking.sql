-- Only the service-side admin function and verified provider webhook may access delivery attempts.
create table public.admin_welcome_attempts(
 id uuid primary key default gen_random_uuid(),
 email text not null check(email=lower(trim(email)) and char_length(email) between 3 and 254),
 created_at timestamptz not null default now(),
 status text not null default 'sending' check(status in ('sending','accepted','sent','delivered','delayed','bounced','complained','suppressed','failed','not_configured')),
 provider_id text unique, provider text check(provider in ('resend','auth')),
 sent_at timestamptz, event_at timestamptz, delivered_at timestamptz
);
alter table public.admin_welcome_attempts enable row level security;
revoke all on public.admin_welcome_attempts from public,anon,authenticated;
grant select,insert,update on public.admin_welcome_attempts to service_role;
alter table public.admin_team_members add column welcome_attempt_id uuid references public.admin_welcome_attempts(id);
alter table public.admin_pending_invites add column welcome_attempt_id uuid references public.admin_welcome_attempts(id);
create index admin_team_welcome_attempt_idx on public.admin_team_members(welcome_attempt_id);
create index admin_pending_welcome_attempt_idx on public.admin_pending_invites(welcome_attempt_id);
-- Transfer the latest delivery attempt atomically when a verified invitation becomes a membership.
create function public.admin_welcome_transfer() returns trigger language plpgsql security invoker set search_path='' as $$
begin
 select p.welcome_attempt_id into new.welcome_attempt_id from public.admin_pending_invites p
 where p.email=new.email and (p.user_id is null or p.user_id=new.user_id) and p.welcome_attempt_id is not null;
 if not found and tg_op='UPDATE' then
  if new.email=old.email then new.welcome_attempt_id=old.welcome_attempt_id;
  else new.welcome_attempt_id=null;new.welcome_delivery='not_sent';new.welcome_sent_at=null;end if;
 end if;
 return new;
end;$$;
create trigger admin_welcome_transfer before insert or update of email,role,permissions on public.admin_team_members
for each row execute function public.admin_welcome_transfer();
revoke all on function public.admin_welcome_transfer() from public,anon,authenticated;
grant execute on function public.admin_welcome_transfer() to service_role;
-- One attempt per explicit resend; serialize double clicks and never resend automatically after an accepted grant.
create function public.admin_welcome_begin(p_email text,p_resend boolean) returns jsonb language plpgsql security invoker set search_path='' as $$
declare m record; a public.admin_welcome_attempts%rowtype; pending boolean:=false; attempt uuid; state text;
begin
 perform pg_advisory_xact_lock(hashtextextended(p_email,0));
 select id,user_id,email,role,welcome_delivery,welcome_sent_at,welcome_attempt_id into m from public.admin_pending_invites where email=p_email for update;
 if found then pending=true;
 else select user_id as id,user_id,email,role,welcome_delivery,welcome_sent_at,welcome_attempt_id into m from public.admin_team_members where email=p_email for update; end if;
 if m.id is null then return jsonb_build_object('delivery','failed'); end if;
 select * into a from public.admin_welcome_attempts where id=m.welcome_attempt_id;
 state=coalesce(a.status,m.welcome_delivery);
 if not p_resend and (a.id is not null or state='accepted') then return jsonb_build_object('delivery',state,'skipped',true); end if;
 if state in ('complained','suppressed') then return jsonb_build_object('delivery',state,'blocked',true); end if;
 if coalesce(a.created_at,m.welcome_sent_at)>now()-interval '60 seconds' then
  return jsonb_build_object('delivery',state,'cooldown',true);
 end if;
 insert into public.admin_welcome_attempts(email) values(m.email) returning id into attempt;
 if pending then update public.admin_pending_invites set welcome_attempt_id=attempt where id=m.id;
 else update public.admin_team_members set welcome_attempt_id=attempt where user_id=m.id; end if;
 return jsonb_build_object('attempt_id',attempt,'email',m.email,'role',m.role,'user_id',m.user_id,'id',m.id,'pending',pending);
end;$$;
-- API receipt is not evidence of delivery. A webhook arriving before the API response wins.
create function public.admin_welcome_finish(p_attempt uuid,p_status text,p_provider text,p_provider_id text) returns text language plpgsql security invoker set search_path='' as $$
declare a public.admin_welcome_attempts%rowtype; legacy text;
begin
 if p_status not in ('accepted','failed','not_configured') or p_provider not in ('resend','auth') then return 'failed';end if;
 select * into a from public.admin_welcome_attempts where id=p_attempt for update;
 if not found then return 'failed';end if;
 if a.provider_id is not null and p_provider_id is not null and a.provider_id<>p_provider_id then return 'failed';end if;
 update public.admin_welcome_attempts set
 status=case when event_at is null then p_status else status end,
 provider=coalesce(provider,p_provider),provider_id=coalesce(provider_id,p_provider_id),
 sent_at=case when p_status='accepted' then coalesce(sent_at,now()) else sent_at end
 where id=p_attempt returning * into a;
 legacy=case when a.status in ('accepted','sent','delivered','delayed','bounced','complained','suppressed') then 'accepted' when a.status='not_configured' then 'not_configured' else 'failed' end;
 update public.admin_team_members set welcome_delivery=legacy,welcome_sent_at=a.sent_at where welcome_attempt_id=p_attempt;
 update public.admin_pending_invites set welcome_delivery=legacy,welcome_sent_at=a.sent_at where welcome_attempt_id=p_attempt;
 return a.status;
end;$$;
-- Verify correlation by tagged attempt, recipient and provider message ID. Preserve terminal states on old or duplicate events.
create function public.admin_welcome_event(p_attempt uuid,p_email text,p_provider_id text,p_status text,p_event_at timestamptz) returns boolean language plpgsql security invoker set search_path='' as $$
declare a public.admin_welcome_attempts%rowtype; legacy text;
begin
 if p_status not in ('sent','delivered','delayed','bounced','complained','suppressed','failed') or p_provider_id is null or char_length(p_provider_id)>128 or p_event_at is null then return false;end if;
 select * into a from public.admin_welcome_attempts where id=p_attempt and email=p_email for update;
 if not found or a.provider='auth' or (a.provider_id is not null and a.provider_id<>p_provider_id) then return false;end if;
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
-- Return only team data. Account sign-in is sourced from trusted Auth, not browser assertions.
create function public.admin_team_delivery_list() returns jsonb language sql stable security invoker set search_path='' as $$
 select coalesce(jsonb_agg(to_jsonb(t) order by t.email),'[]'::jsonb) from (
 select m.user_id,null::uuid as id,m.email,m.role,m.permissions,m.updated_at,false as pending,
 coalesce(a.status,m.welcome_delivery) as welcome_delivery,coalesce(a.sent_at,m.welcome_sent_at) as welcome_sent_at,
 a.event_at as welcome_event_at,a.delivered_at as welcome_delivered_at,a.provider as welcome_provider,u.last_sign_in_at
 from public.admin_team_members m left join public.admin_welcome_attempts a on a.id=m.welcome_attempt_id left join auth.users u on u.id=m.user_id
 union all
 select m.user_id,m.id,m.email,m.role,m.permissions,m.updated_at,true,
 coalesce(a.status,m.welcome_delivery),coalesce(a.sent_at,m.welcome_sent_at),a.event_at,a.delivered_at,a.provider,u.last_sign_in_at
 from public.admin_pending_invites m left join public.admin_welcome_attempts a on a.id=m.welcome_attempt_id left join auth.users u on u.id=m.user_id
 ) t;
$$;
revoke all on function public.admin_welcome_begin(text,boolean),public.admin_welcome_finish(uuid,text,text,text),public.admin_welcome_event(uuid,text,text,text,timestamptz),public.admin_team_delivery_list() from public,anon,authenticated;
grant execute on function public.admin_welcome_begin(text,boolean),public.admin_welcome_finish(uuid,text,text,text),public.admin_welcome_event(uuid,text,text,text,timestamptz),public.admin_team_delivery_list() to service_role;
