-- Owner-managed delegated permissions. No customer or browser can access this table directly.
create table public.admin_team_members (
 user_id uuid primary key references auth.users(id) on delete cascade,
 email text not null unique check(email=lower(trim(email)) and char_length(email) between 3 and 254),
 role text not null check(role in ('analyst','support','records_reviewer','document_reviewer','operations','custom')),
 permissions text[] not null check(cardinality(permissions) between 1 and 5 and array_position(permissions,null) is null and permissions <@ array['analytics','customer_records','documents','support_read','support_reply']::text[] and (not ('documents'=any(permissions)) or 'customer_records'=any(permissions)) and (not ('support_reply'=any(permissions)) or 'support_read'=any(permissions))),
 updated_at timestamptz not null default now()
);
alter table public.admin_team_members enable row level security;
revoke all on public.admin_team_members from public,anon,authenticated;
grant select,insert,update,delete on public.admin_team_members to service_role;
-- The owner is independently verified. Changes and their audit entry commit atomically.
create function public.admin_team_change(p_actor uuid,p_email text,p_action text,p_role text,p_permissions text[],p_reason text)
returns boolean language plpgsql security invoker set search_path='' as $$
declare target uuid; previous public.admin_team_members%rowtype;
begin
 if not exists(select 1 from auth.users where id=p_actor and lower(email)='truckload464@gmail.com' and email_confirmed_at is not null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now())) then return false;end if;
 if p_email is null or p_email<>lower(trim(p_email)) or char_length(p_email) not between 3 and 254 or p_email='truckload464@gmail.com' or p_action not in ('save','revoke') or p_reason is null or char_length(trim(p_reason)) not between 10 and 500 then return false;end if;
 select * into previous from public.admin_team_members where email=p_email for update;
 if p_action='revoke' then
  if previous.user_id is null then return false;end if;
  target:=previous.user_id;
  delete from public.admin_team_members where user_id=target;
 else
  select id into target from auth.users where lower(email)=p_email and email_confirmed_at is not null and not coalesce(is_anonymous,false) and (banned_until is null or banned_until<=now());
  if target is null or target=p_actor then return false;end if;
  if previous.user_id is not null and previous.user_id<>target then return false;end if;
  insert into public.admin_team_members(user_id,email,role,permissions) values(target,p_email,p_role,p_permissions)
  on conflict(user_id) do update set email=excluded.email,role=excluded.role,permissions=excluded.permissions,updated_at=now();
 end if;
 insert into public.admin_activity(actor_id,item_id,kind,details) values(p_actor,target,'admin_team',jsonb_build_object('action',p_action,'status','completed','email',p_email,'role',case when p_action='save' then p_role else previous.role end,'permissions',case when p_action='save' then p_permissions else previous.permissions end,'reason',trim(p_reason)));
 return true;
end;$$;
revoke all on function public.admin_team_change(uuid,text,text,text,text[],text) from public,anon,authenticated;
grant execute on function public.admin_team_change(uuid,text,text,text,text[],text) to service_role;
