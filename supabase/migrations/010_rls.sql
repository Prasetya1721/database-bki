-- Migrasi 010: Row Level Security (RLS)
do $$
declare t text;
begin
  foreach t in array array['staff_profiles','companies','portal_users','reminder_profiles','reminder_templates',
    'certificate_types','certificates','certificate_internal_notes','certificate_documents','reminders',
    'followups','followup_logs','submissions','orders','order_status_history','notifications',
    'portal_invitations','company_change_requests','audit_logs','app_settings','import_batches','import_rows']
  loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

create policy ct_read  on certificate_types  for select to authenticated using (is_active or app.is_staff());
create policy ct_write on certificate_types  for all    to authenticated
  using (app.has_staff_role(array['super_admin'])) with check (app.has_staff_role(array['super_admin']));
create policy rp_staff on reminder_profiles  for all    to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin']));
create policy rt_staff on reminder_templates for all    to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin']));

create policy staff_self_read on staff_profiles for select to authenticated using (app.is_staff());
create policy staff_admin_write on staff_profiles for all to authenticated
  using (app.has_staff_role(array['super_admin'])) with check (app.has_staff_role(array['super_admin']));

create policy co_staff_read  on companies for select to authenticated using (app.is_staff());
create policy co_portal_read on companies for select to authenticated using (id = app.my_company_id() and deleted_at is null);
create policy co_staff_write on companies for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data']))
  with check (app.has_staff_role(array['super_admin','admin_data']));
create policy co_marketing_update on companies for update to authenticated
  using (app.has_staff_role(array['marketing']) and account_officer_id = auth.uid())
  with check (app.has_staff_role(array['marketing']) and account_officer_id = auth.uid());

create policy pu_staff_all on portal_users for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data']))
  with check (app.has_staff_role(array['super_admin','admin_data']));
create policy pu_staff_read on portal_users for select to authenticated using (app.is_staff());
create policy pu_portal_read on portal_users for select to authenticated using (company_id = app.my_company_id());

create policy cert_staff_read  on certificates for select to authenticated using (app.is_staff());
create policy cert_portal_read on certificates for select to authenticated
  using (company_id = app.my_company_id() and deleted_at is null);
create policy cert_staff_write on certificates for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data']))
  with check (app.has_staff_role(array['super_admin','admin_data']));

create policy cin_staff on certificate_internal_notes for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data','marketing']));

create policy doc_staff_read  on certificate_documents for select to authenticated using (app.is_staff());
create policy doc_staff_write on certificate_documents for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data','surveyor']))
  with check (app.has_staff_role(array['super_admin','admin_data','surveyor']));
create policy doc_portal_read on certificate_documents for select to authenticated
  using (company_id = app.my_company_id() and visible_in_portal and deleted_at is null);
create policy doc_portal_upload on certificate_documents for insert to authenticated
  with check (
    company_id = app.my_company_id() and uploaded_side = 'PORTAL' and category = 'DIUNGGAH_CUSTOMER'
    and visible_in_portal and submission_id is not null
    and app.my_portal_role() in ('company_admin','company_staff')
    and exists (select 1 from submissions s where s.id = submission_id and s.company_id = app.my_company_id()
                  and s.status in ('DRAF','PERLU_PERBAIKAN')));

create policy rem_staff on reminders for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data','marketing']));
create policy rem_portal_read on reminders for select to authenticated
  using (company_id = app.my_company_id() and status = 'TERKIRIM');

create policy fu_staff on followups for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data','marketing']));
create policy ful_staff on followup_logs for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data','marketing']));

create policy sub_staff_read   on submissions for select to authenticated using (app.is_staff());
create policy sub_staff_write  on submissions for update to authenticated
  using (app.has_staff_role(array['super_admin','admin_data','marketing']))
  with check (app.has_staff_role(array['super_admin','admin_data','marketing']));
create policy sub_portal_read  on submissions for select to authenticated using (company_id = app.my_company_id());
create policy sub_portal_insert on submissions for insert to authenticated
  with check (company_id = app.my_company_id() and status = 'DRAF'
              and app.my_portal_role() in ('company_admin','company_staff'));
create policy sub_portal_update on submissions for update to authenticated
  using (company_id = app.my_company_id() and status in ('DRAF','PERLU_PERBAIKAN')
         and app.my_portal_role() in ('company_admin','company_staff'))
  with check (company_id = app.my_company_id() and status in ('DRAF','PERLU_PERBAIKAN'));

create policy ord_staff_read   on orders for select to authenticated using (app.is_staff());
create policy ord_staff_write  on orders for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data','marketing','surveyor']))
  with check (app.has_staff_role(array['super_admin','admin_data','marketing','surveyor']));
create policy ord_portal_read  on orders for select to authenticated using (company_id = app.my_company_id());

create policy osh_staff  on order_status_history for select to authenticated using (app.is_staff());
create policy osh_portal on order_status_history for select to authenticated
  using (visible_in_portal and exists (select 1 from orders o where o.id = order_id and o.company_id = app.my_company_id()));

create policy notif_own_read   on notifications for select to authenticated using (user_id = auth.uid());
create policy notif_own_update on notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on notifications from authenticated;
grant  update (read_at) on notifications to authenticated;

create policy inv_staff on portal_invitations for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data'])) with check (app.has_staff_role(array['super_admin','admin_data']));
create policy ccr_staff  on company_change_requests for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data']));
create policy ccr_portal_read on company_change_requests for select to authenticated using (company_id = app.my_company_id());
create policy ccr_portal_insert on company_change_requests for insert to authenticated
  with check (company_id = app.my_company_id() and requested_by = auth.uid() and app.my_portal_role() = 'company_admin');

create policy audit_admin_read on audit_logs for select to authenticated using (app.has_staff_role(array['super_admin']));
revoke insert, update, delete on audit_logs from authenticated, anon;

create policy settings_staff on app_settings for all to authenticated
  using (app.has_staff_role(array['super_admin'])) with check (app.has_staff_role(array['super_admin']));
create policy imp_staff_b on import_batches for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data'])) with check (app.has_staff_role(array['super_admin','admin_data']));
create policy imp_staff_r on import_rows for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data'])) with check (app.has_staff_role(array['super_admin','admin_data']));

revoke all on all tables in schema public from anon;
