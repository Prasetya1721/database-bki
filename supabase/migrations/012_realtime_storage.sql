-- Migrasi 012: Realtime Publication & Storage Buckets
alter publication supabase_realtime add table
  public.certificates, public.certificate_documents, public.notifications,
  public.submissions, public.orders, public.order_status_history, public.reminders;

alter table public.notifications replica identity full;
alter table public.certificate_documents replica identity full;

insert into storage.buckets (id, name, public) values
  ('certificate-docs','certificate-docs', false),
  ('submission-docs','submission-docs', false)
on conflict do nothing;

create policy st_staff_all on storage.objects for all to authenticated
  using (bucket_id in ('certificate-docs','submission-docs') and app.is_staff())
  with check (bucket_id in ('certificate-docs','submission-docs') and app.is_staff());

create policy st_portal_read on storage.objects for select to authenticated
  using (bucket_id in ('certificate-docs','submission-docs')
         and (storage.foldername(name))[1] = app.my_company_id()::text
         and exists (select 1 from public.certificate_documents d
                     where d.file_path = name and d.visible_in_portal and d.deleted_at is null));

create policy st_portal_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'submission-docs'
              and (storage.foldername(name))[1] = app.my_company_id()::text
              and app.my_portal_role() in ('company_admin','company_staff'));
