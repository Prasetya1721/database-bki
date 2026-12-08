-- Migrasi 013: Cron Jobs (UTC -> WIB +7)
select cron.schedule('cert-refresh-status', '5 17 * * *', $$ select app.refresh_cert_statuses() $$);
select cron.schedule('reminder-inapp', '*/5 * * * *', $$ select app.dispatch_inapp_reminders() $$);
select cron.schedule('reminder-dispatch', '*/10 * * * *', $$
  select net.http_post(
    url     := current_setting('app.settings.dispatch_url'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.settings.dispatch_key'))
  ) $$);
select cron.schedule('reminder-replan', '0 18 * * 0', $$
  select app.plan_reminders(id) from public.certificates
   where deleted_at is null and status in ('AKTIF','AKAN_JATUH_TEMPO','KEDALUWARSA') $$);
select cron.schedule('escalate-30d', '0 1 * * *', $$
  select app.notify_staff_admins('SISTEM', 'Perlu tindak lanjut perpanjangan',
         'Sertifikat jatuh tempo <= 30 hari belum ditindaklanjuti: ' || count(*), '/follow-up', null, null)
    from app.escalation_candidates(30) having count(*) > 0 $$);
