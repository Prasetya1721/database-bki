-- Migrasi 008: Trigger Versi, Status, Audit, Supersede, dan Notifikasi
create or replace function app.touch_and_lock() returns trigger language plpgsql as $$
begin
  if new.version is distinct from old.version then
    raise exception 'VERSION_CONFLICT: data sudah diubah pengguna lain' using errcode = '40001';
  end if;
  new.version    := old.version + 1;
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['staff_profiles','companies','portal_users','reminder_profiles','reminder_templates',
                           'certificate_types','certificates','followups','submissions','orders']
  loop
    execute format('create trigger trg_%1$s_touch before update on public.%1$s
                    for each row execute function app.touch_and_lock()', t);
  end loop;
end $$;

create or replace function app.trg_cert_status() returns trigger language plpgsql as $$
declare v_threshold int;
begin
  select coalesce(expiring_threshold_days, 90) into v_threshold
    from public.certificate_types where id = new.certificate_type_id;
  new.status := app.expected_status(new.valid_until, coalesce(v_threshold, 90),
                  new.revoked_at is not null, new.superseded_by_id is not null, new.renewal_in_progress);
  return new;
end $$;
create trigger trg_cert_status before insert or update on public.certificates
  for each row execute function app.trg_cert_status();

create or replace function app.trg_cert_supersede() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.renewed_from_id is not null then
    update certificates set superseded_by_id = new.id, renewal_in_progress = false
      where id = new.renewed_from_id and superseded_by_id is distinct from new.id;
    update reminders set status = 'DIBATALKAN', updated_at = now()
      where certificate_id = new.renewed_from_id and status = 'ANTRI';
    update followups set stage = 'SELESAI', updated_at = now()
      where certificate_id = new.renewed_from_id and stage not in ('SELESAI','BATAL');
  end if;
  return new;
end $$;
create trigger trg_cert_supersede after insert on public.certificates
  for each row execute function app.trg_cert_supersede();

create or replace function app.trg_cert_plan() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT'
     or new.valid_until is distinct from old.valid_until
     or new.certificate_type_id is distinct from old.certificate_type_id
     or new.status is distinct from old.status then
    perform app.plan_reminders(new.id);
  end if;
  if new.status in ('DICABUT','DIPERPANJANG') then
    update reminders set status = 'DIBATALKAN', updated_at = now()
      where certificate_id = new.id and status = 'ANTRI';
  end if;
  return new;
end $$;
create trigger trg_cert_plan after insert or update on public.certificates
  for each row execute function app.trg_cert_plan();

create or replace function app.trg_number_submission() returns trigger language plpgsql as $$
begin
  if new.number is null then
    new.number := 'SUB-' || to_char(app.today_wib(), 'YYYY') || '-' || lpad(nextval('app.seq_submission')::text, 6, '0');
  end if;
  return new;
end $$;
create trigger trg_sub_number before insert on public.submissions for each row execute function app.trg_number_submission();

create or replace function app.trg_number_order() returns trigger language plpgsql as $$
begin
  if new.number is null then
    new.number := 'ORD-' || to_char(app.today_wib(), 'YYYY') || '-' || lpad(nextval('app.seq_order')::text, 6, '0');
  end if;
  return new;
end $$;
create trigger trg_order_number before insert on public.orders for each row execute function app.trg_number_order();

create or replace function app.audit_trigger() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into audit_logs(actor_id, action, entity, entity_id, before, after)
  values (auth.uid(), tg_op, tg_table_name,
          case when tg_op = 'DELETE' then old.id else new.id end,
          case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end,
          case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end);
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['companies','portal_users','staff_profiles','certificate_types','certificates',
                           'certificate_documents','reminder_profiles','reminder_templates',
                           'submissions','orders','company_change_requests']
  loop
    execute format('create trigger trg_%1$s_audit after insert or update or delete on public.%1$s
                    for each row execute function app.audit_trigger()', t);
  end loop;
end $$;

create or replace function app.notify_company(
  p_company uuid, p_type notif_type, p_title text, p_body text, p_link text, p_entity text, p_entity_id uuid
) returns void language sql security definer set search_path = public as $$
  insert into notifications(audience, company_id, user_id, type, title, body, link, entity, entity_id)
  select 'PORTAL', p_company, pu.id, p_type, p_title, p_body, p_link, p_entity, p_entity_id
  from portal_users pu where pu.company_id = p_company and pu.status = 'aktif'
$$;

create or replace function app.notify_staff_admins(
  p_type notif_type, p_title text, p_body text, p_link text, p_entity text, p_entity_id uuid
) returns void language sql security definer set search_path = public as $$
  insert into notifications(audience, user_id, type, title, body, link, entity, entity_id)
  select 'STAFF', s.id, p_type, p_title, p_body, p_link, p_entity, p_entity_id
  from staff_profiles s where s.status = 'aktif' and s.role in ('super_admin','admin_data','marketing')
$$;

create or replace function app.trg_notify_certificate() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    perform app.notify_company(new.company_id, 'SERTIFIKAT', 'Sertifikat baru tercatat',
      'Nomor ' || new.certificate_number || ' berlaku sampai ' || to_char(new.valid_until, 'DD Mon YYYY') || '.',
      '/sertifikat/' || new.id, 'certificates', new.id);
  elsif new.status is distinct from old.status then
    perform app.notify_company(new.company_id, 'SERTIFIKAT', 'Status sertifikat berubah',
      'Nomor ' || new.certificate_number || ' kini berstatus ' || replace(new.status::text, '_', ' ') || '.',
      '/sertifikat/' || new.id, 'certificates', new.id);
  end if;
  return new;
end $$;
create trigger trg_cert_notify after insert or update on public.certificates
  for each row execute function app.trg_notify_certificate();

create or replace function app.trg_notify_document() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.visible_in_portal and new.uploaded_side = 'STAFF' then
    perform app.notify_company(new.company_id, 'DOKUMEN', 'Dokumen baru tersedia', new.file_name,
      '/dokumen', 'certificate_documents', new.id);
  end if;
  return new;
end $$;
create trigger trg_doc_notify after insert on public.certificate_documents
  for each row execute function app.trg_notify_document();

create or replace function app.trg_notify_submission() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'DIKIRIM' then
      perform app.notify_staff_admins('SUBMISSION', 'Permintaan baru masuk', new.number, '/order', 'submissions', new.id);
    else
      perform app.notify_company(new.company_id, 'SUBMISSION', 'Status pengajuan berubah',
        new.number || ': ' || replace(new.status::text, '_', ' '), '/submission/' || new.id, 'submissions', new.id);
    end if;
  end if;
  return new;
end $$;
create trigger trg_sub_notify after update on public.submissions
  for each row execute function app.trg_notify_submission();

create or replace function app.trg_order_status() returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    insert into order_status_history(order_id, to_status, changed_by) values (new.id, new.status, auth.uid());
  elsif new.status is distinct from old.status then
    insert into order_status_history(order_id, from_status, to_status, changed_by)
      values (new.id, old.status, new.status, auth.uid());
    perform app.notify_company(new.company_id, 'ORDER', 'Status order berubah',
      new.number || ': ' || replace(new.status::text, '_', ' '), '/order/' || new.id, 'orders', new.id);
    if new.status = 'SELESAI' then new.completed_at := now(); end if;
  end if;
  return new;
end $$;
create trigger trg_order_hist_ins after insert on public.orders for each row execute function app.trg_order_status();
create trigger trg_order_hist_upd before update on public.orders for each row execute function app.trg_order_status();
