-- Delivery status is server-managed and remains inside existing private RLS tables.
alter table public.admin_team_members add column welcome_delivery text not null default 'not_sent' check(welcome_delivery in ('not_sent','accepted','failed','not_configured')), add column welcome_sent_at timestamptz;
alter table public.support_messages add column reply_email_delivery text not null default 'not_sent' check(reply_email_delivery in ('not_sent','accepted','failed','not_configured')), add column reply_email_at timestamptz;
