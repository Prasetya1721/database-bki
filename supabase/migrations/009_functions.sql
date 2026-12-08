-- Migrasi 009: Fungsi Perencana Reminder, Dispatcher, Refresh Status, RPC
create or replace function app.plan_reminders(p_cert uuid) returns void
language plpgsql security definer set search_path = public as $$
declare
  c public.certificates; p public.reminder_profiles;
  off int; ch reminder_channel; d date; at_ts timestamptz;
  v_last_past int; v_planned int := 0;
begin
  select * into c from certificates where id = p_cert and deleted_at is null;
  if not found or c.status in ('DICABUT','DIPERPANJANG') then return; end if;

  select rp.* into p
    from certificate_types t join reminder_profiles rp on rp.id = t.reminder_profile_id
   where t.id = c.certificate_type_id and rp.is_active;
  if not found then return; end if;

  delete from reminders where certificate_id = c.id and status = 'ANTRI' and is_manual = false;

  foreach off in array p.offsets_days loop
    d     := app.adjust_to_workday(c.valid_until + off);
    at_ts := (d::timestamp + time '07:00') at time zone 'Asia/Pontianak';
    if at_ts < now() - interval '1 day' then
      v_last_past := greatest(coalesce(v_last_past, off), off);
      continue;
    end if;
    foreach ch in array p.channels loop
      insert into reminders(certificate_id, company_id, profile_id, offset_days, channel, scheduled_at)
      values (c.id, c.company_id, p.id, off, ch, greatest(at_ts, now()))
      on conflict (certificate_id, offset_days, channel) do nothing;
      v_planned := v_planned + 1;
    end loop;
  end loop;

  if v_last_past is not null
     and not exists (select 1 from reminders where certificate_id = c.id and status in ('TERKIRIM','ANTRI')) then
    foreach ch in array p.channels loop
      insert into reminders(certificate_id, company_id, profile_id, offset_days, channel, scheduled_at)
      values (c.id, c.company_id, p.id, v_last_past, ch, now())
      on conflict (certificate_id, offset_days, channel) do nothing;
    end loop;
  end if;
end $$;

create or replace function app.refresh_cert_statuses() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  with changed as (
    update certificates c
       set status = app.expected_status(c.valid_until, t.expiring_threshold_days,
                      c.revoked_at is not null, c.superseded_by_id is not null, c.renewal_in_progress)
      from certificate_types t
     where t.id = c.certificate_type_id and c.deleted_at is null
       and c.status is distinct from app.expected_status(c.valid_until, t.expiring_threshold_days,
                      c.revoked_at is not null, c.superseded_by_id is not null, c.renewal_in_progress)
    returning c.id)
  select count(*) into n from changed;
  return n;
end $$;

create or replace function app.claim_reminders(p_limit int default 50, p_channels reminder_channel[] default '{EMAIL,WHATSAPP}')
returns setof public.reminders language plpgsql security definer set search_path = public as $$
begin
  return query
  with due as (
    select r.id from reminders r
      join certificates c on c.id = r.certificate_id
     where r.status = 'ANTRI' and r.scheduled_at <= now() and r.channel = any(p_channels)
       and r.attempts < 3
       and (c.reminder_paused_until is null or c.reminder_paused_until < app.today_wib())
       and extract(hour from now() at time zone 'Asia/Pontianak') between 7 and 16
     order by r.scheduled_at
     for update of r skip locked
     limit p_limit)
  update reminders r set attempts = r.attempts + 1, updated_at = now()
    from due where r.id = due.id
  returning r.*;
end $$;

create or replace function app.mark_reminder(
  p_id uuid, p_ok boolean, p_recipient text, p_subject text, p_body text, p_msg_id text, p_error text
) returns void language sql security definer set search_path = public as $$
  update reminders set
    status = case when p_ok then 'TERKIRIM'::reminder_status
                  when attempts >= 3 then 'GAGAL'::reminder_status
                  else 'ANTRI'::reminder_status end,
    sent_at = case when p_ok then now() else sent_at end,
    scheduled_at = case when p_ok or attempts >= 3 then scheduled_at
                        else now() + (power(2, attempts) * interval '10 minutes') end,
    recipient = p_recipient, subject = p_subject, rendered_body = p_body,
    provider_msg_id = p_msg_id, last_error = p_error, updated_at = now()
  where id = p_id
$$;

create or replace function app.dispatch_inapp_reminders() returns int
language plpgsql security definer set search_path = public as $$
declare r record; n int := 0; v_title text; v_days int;
begin
  for r in
    select rm.id, rm.company_id, rm.certificate_id, c.certificate_number, c.valid_until, t.name as type_name
      from reminders rm
      join certificates c on c.id = rm.certificate_id
      join certificate_types t on t.id = c.certificate_type_id
     where rm.status = 'ANTRI' and rm.channel = 'INAPP' and rm.scheduled_at <= now()
       and (c.reminder_paused_until is null or c.reminder_paused_until < app.today_wib())
     for update of rm skip locked
  loop
    v_days  := r.valid_until - app.today_wib();
    v_title := case when v_days >= 0 then 'Sertifikat ' || r.type_name || ' berakhir ' || v_days || ' hari lagi'
                    else 'Sertifikat ' || r.type_name || ' telah berakhir' end;
    perform app.notify_company(r.company_id, 'REMINDER', v_title,
      'Nomor ' || r.certificate_number || ', berlaku sampai ' || to_char(r.valid_until, 'DD Mon YYYY') || '.',
      '/sertifikat/' || r.certificate_id, 'certificates', r.certificate_id);
    update reminders set status = 'TERKIRIM', sent_at = now(), updated_at = now() where id = r.id;
    n := n + 1;
  end loop;
  return n;
end $$;

create or replace function public.portal_submit_submission(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update submissions set status = 'DIKIRIM', submitted_at = now(), submitted_by = auth.uid()
   where id = p_id and company_id = app.my_company_id()
     and status in ('DRAF','PERLU_PERBAIKAN')
     and app.my_portal_role() in ('company_admin','company_staff');
  if not found then raise exception 'SUBMISSION_TIDAK_DAPAT_DIKIRIM'; end if;
end $$;

create or replace function public.portal_update_reminder_prefs(p_channels reminder_channel[], p_extra_emails text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if app.my_portal_role() <> 'company_admin' then raise exception 'HANYA_ADMIN_PERUSAHAAN'; end if;
  update companies set
    reminder_channels = (select array_agg(distinct x) from unnest(p_channels || array['INAPP'::reminder_channel]) x),
    extra_reminder_emails = coalesce(p_extra_emails, '{}')
  where id = app.my_company_id();
end $$;

create or replace function app.escalation_candidates(p_days int default 30)
returns table(certificate_id uuid, company_id uuid, account_officer_id uuid, valid_until date)
language sql stable security definer set search_path = public as $$
  select c.id, c.company_id, coalesce(c.account_officer_id, co.account_officer_id), c.valid_until
    from certificates c join companies co on co.id = c.company_id
   where c.deleted_at is null and c.status in ('AKAN_JATUH_TEMPO','KEDALUWARSA')
     and c.valid_until - app.today_wib() <= p_days
     and not exists (select 1 from followups f where f.certificate_id = c.id and f.stage <> 'BELUM_DIHUBUNGI')
$$;
