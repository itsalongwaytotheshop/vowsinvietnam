-- 20261212050000_whatsapp_sms_channel.sql
-- Record whether a Linh conversation came in over WhatsApp or plain SMS.
-- Idempotent. Existing rows are WhatsApp.

begin;

alter table public.whatsapp_contacts
  add column if not exists channel text not null default 'whatsapp';

alter table public.whatsapp_messages
  add column if not exists channel text not null default 'whatsapp';

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'whatsapp_contacts_channel_check'
  ) then
    alter table public.whatsapp_contacts
      add constraint whatsapp_contacts_channel_check check (channel in ('whatsapp', 'sms'));
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'whatsapp_messages_channel_check'
  ) then
    alter table public.whatsapp_messages
      add constraint whatsapp_messages_channel_check check (channel in ('whatsapp', 'sms'));
  end if;
end;
$$;

comment on column public.whatsapp_contacts.channel is
  'Channel of the most recent inbound message from this number: whatsapp or sms.';

comment on column public.whatsapp_messages.channel is
  'Channel this message arrived on or was sent over: whatsapp or sms.';

commit;
