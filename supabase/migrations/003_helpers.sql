-- Migrasi 003: Fungsi bantu RLS & Utilitas Tanggal WIB
create or replace function app.today_wib() returns date
language sql stable as $$ select (now() at time zone 'Asia/Pontianak')::date $$;

create or replace function app.adjust_to_workday(d date) returns date
language sql immutable as $$
  select case extract(dow from d)::int when 6 then d - 1 when 0 then d - 2 else d end
$$;

create or replace function app.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from staff_profiles s where s.id = auth.uid() and s.status = 'aktif')
$$;

create or replace function app.staff_role() returns staff_role
language sql stable security definer set search_path = public as $$
  select s.role from staff_profiles s where s.id = auth.uid() and s.status = 'aktif'
$$;

create or replace function app.has_staff_role(roles text[]) returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(app.staff_role()::text = any(roles), false)
$$;

create or replace function app.my_company_id() returns uuid
language sql stable security definer set search_path = public as $$
  select p.company_id from portal_users p where p.id = auth.uid() and p.status = 'aktif'
$$;

create or replace function app.my_portal_role() returns portal_role
language sql stable security definer set search_path = public as $$
  select p.role from portal_users p where p.id = auth.uid() and p.status = 'aktif'
$$;

create or replace function app.expected_status(
  p_valid_until date, p_threshold int, p_revoked boolean, p_superseded boolean, p_in_renewal boolean
) returns cert_status language sql stable as $$
  select case
    when p_revoked      then 'DICABUT'::cert_status
    when p_superseded   then 'DIPERPANJANG'::cert_status
    when p_in_renewal   then 'DALAM_PERPANJANGAN'::cert_status
    when p_valid_until < app.today_wib() then 'KEDALUWARSA'::cert_status
    when p_valid_until - app.today_wib() <= p_threshold then 'AKAN_JATUH_TEMPO'::cert_status
    else 'AKTIF'::cert_status end
$$;
