-- Migrasi 011: View Dashboard
create view public.v_cert_counts with (security_invoker = true) as
select company_id,
       count(*) filter (where status = 'AKTIF')              as aktif,
       count(*) filter (where status = 'AKAN_JATUH_TEMPO')   as akan_jatuh_tempo,
       count(*) filter (where status = 'KEDALUWARSA')        as kedaluwarsa,
       count(*) filter (where status = 'DALAM_PERPANJANGAN') as dalam_perpanjangan
from public.certificates where deleted_at is null
group by company_id;

create view public.v_cert_attention with (security_invoker = true) as
select c.id, c.company_id, co.name as company_name, t.name as type_name, c.certificate_number,
       c.valid_until, (c.valid_until - app.today_wib()) as days_left, c.status,
       c.renewal_in_progress
from public.certificates c
join public.companies co on co.id = c.company_id
join public.certificate_types t on t.id = c.certificate_type_id
where c.deleted_at is null and c.status in ('AKAN_JATUH_TEMPO','KEDALUWARSA')
order by c.valid_until;

create view public.v_expiry_by_month with (security_invoker = true) as
select date_trunc('month', valid_until)::date as month, certificate_type_id, count(*) as total
from public.certificates
where deleted_at is null and status in ('AKTIF','AKAN_JATUH_TEMPO')
  and valid_until between app.today_wib() and app.today_wib() + 365
group by 1, 2;
