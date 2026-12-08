# database.md — Skema Database Bersama CertTrack (BKI Komersil Pontianak)

Dokumen ini adalah **kontrak data tunggal** untuk *CertTrack Internal* (PRD 1) dan *CertTrack Portal* (PRD 2). Mesin: **PostgreSQL 15+** (rekomendasi **Supabase**: Auth, Storage, Realtime, `pg_cron`).

> **Scope:** BKI **Komersil** Pontianak, bukan BKI Kelas. Tidak ada tabel kapal, klas, atau survei klas. Objek yang disertifikasi hanya atribut teks pada sertifikat.

---

## 1. Prinsip dan Keputusan

| # | Keputusan | Alasan |
|---|---|---|
| 1 | **Satu database, dua aplikasi.** Pemisahan lewat peran dan **Row Level Security (RLS)** | Realtime native, tanpa salin data |
| 2 | Isolasi customer di level database: setiap baris tenant memuat `company_id` | Kebocoran lintas perusahaan mustahil walau UI salah |
| 3 | Catatan internal dipisah ke tabel staf-saja (`certificate_internal_notes`, `followups`) | RLS bekerja per baris, bukan per kolom; pemisahan tabel menjamin catatan tak pernah sampai ke portal |
| 4 | Status sertifikat **disimpan** dan dihitung ulang oleh trigger + job harian | Mudah difilter dan di-subscribe realtime |
| 5 | **Soft delete** (`deleted_at`) dan histori lewat `audit_logs` | Jejak audit dan pemulihan |
| 6 | **Optimistic locking** lewat kolom `version` | Mencegah timpa data antar pengguna |
| 7 | Semua waktu `timestamptz` (UTC); tampilan dan jadwal memakai **Asia/Pontianak (WIB)** | Konsisten |
| 8 | Reminder **dijadwalkan di muka** (tabel `reminders`) dan idempoten (`unique`) | Tidak ada kiriman ganda |

---

## 2. Diagram Relasi (ERD)

```mermaid
erDiagram
  companies ||--o{ certificates : memiliki
  companies ||--o{ portal_users : punya_akun
  companies ||--o{ submissions : mengajukan
  companies ||--o{ orders : memiliki
  companies ||--o{ portal_invitations : diundang
  companies ||--o{ company_change_requests : usul_ubah
  companies }o--|| staff_profiles : account_officer
  certificate_types ||--o{ certificates : jenis
  certificate_types }o--|| reminder_profiles : profil_reminder
  certificate_types ||--o{ submissions : jenis
  certificates ||--o{ certificate_documents : dokumen
  certificates ||--o{ reminders : jadwal
  certificates ||--o{ followups : tindak_lanjut
  certificates ||--o{ certificate_internal_notes : catatan
  certificates |o--o| certificates : diperpanjang_dari
  followups ||--o{ followup_logs : catatan
  submissions ||--o| orders : menjadi
  submissions ||--o{ certificate_documents : lampiran
  orders ||--o{ order_status_history : riwayat
  orders |o--o| certificates : menghasilkan
  reminder_profiles ||--o{ reminder_templates : templat
  portal_users ||--o{ notifications : menerima
  staff_profiles ||--o{ notifications : menerima
```

---

## 3. Urutan Migrasi

Berkas migrasi (`supabase/migrations/`), jalankan berurutan:

| Berkas | Isi |
|---|---|
| `001_extensions_enums.sql` | Ekstensi, skema `app`, tipe enum |
| `002_identity.sql` | `staff_profiles`, `companies`, `portal_users` |
| `003_helpers.sql` | Fungsi bantu RLS dan utilitas tanggal |
| `004_master.sql` | `reminder_profiles`, `reminder_templates`, `certificate_types` |
| `005_core.sql` | `certificates`, dokumen, catatan, `reminders`, `followups` |
| `006_portal.sql` | `submissions`, `orders`, riwayat, notifikasi, undangan, usulan ubah data |
| `007_system.sql` | `audit_logs`, `app_settings`, impor |
| `008_triggers.sql` | Trigger versi, status, audit, supersede, notifikasi |
| `009_functions.sql` | Perencana reminder, dispatcher, refresh status, RPC |
| `010_rls.sql` | RLS dan kebijakan |
| `011_views.sql` | View dashboard |
| `012_realtime_storage.sql` | Publikasi realtime, bucket, kebijakan storage |
| `013_cron.sql` | Job terjadwal |
| `014_seed.sql` | Data awal |

---

## 4. `001_extensions_enums.sql`

```sql
create extension if not exists pgcrypto;
create extension if not exists pg_trgm;
create extension if not exists pg_cron;
create schema if not exists app;

create type staff_role        as enum ('super_admin','admin_data','marketing','surveyor','viewer');
create type portal_role       as enum ('company_admin','company_staff','company_viewer');
create type user_status       as enum ('aktif','nonaktif','diundang');
create type cert_status       as enum ('AKTIF','AKAN_JATUH_TEMPO','KEDALUWARSA','DALAM_PERPANJANGAN','DIPERPANJANG','DICABUT');
create type reminder_channel  as enum ('EMAIL','WHATSAPP','INAPP');
create type reminder_status   as enum ('ANTRI','TERKIRIM','GAGAL','DIBATALKAN','DILEWATI');
create type reminder_phase    as enum ('SEBELUM','SESUDAH');
create type doc_category      as enum ('SERTIFIKAT','LAPORAN_PEMERIKSAAN','LAMPIRAN','DIUNGGAH_CUSTOMER','LAINNYA');
create type followup_stage    as enum ('BELUM_DIHUBUNGI','SUDAH_DIHUBUNGI','MENUNGGU_DOKUMEN','PENAWARAN','SETUJU','DIJADWALKAN','SELESAI','BATAL');
create type submission_type   as enum ('BARU','PERPANJANGAN');
create type submission_status as enum ('DRAF','DIKIRIM','DITINJAU','PERLU_PERBAIKAN','DITERIMA','DITOLAK');
create type order_status      as enum ('DITERIMA','PENJADWALAN','PEMERIKSAAN','PENERBITAN','SELESAI','DIBATALKAN');
create type notif_audience    as enum ('PORTAL','STAFF');
create type notif_type        as enum ('REMINDER','SERTIFIKAT','DOKUMEN','SUBMISSION','ORDER','PESAN','SISTEM');
```

---

## 5. `002_identity.sql`

```sql
-- Pengguna internal BKI Komersil (id = auth.users.id)
create table public.staff_profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  full_name   text not null,
  email       text not null unique,
  phone       text,
  role        staff_role not null default 'viewer',
  status      user_status not null default 'aktif',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1
);

create table public.companies (
  id                    uuid primary key default gen_random_uuid(),
  code                  text unique,                         -- kode customer internal
  name                  text not null,
  npwp                  text,
  address               text,
  city                  text,
  province              text,
  industry              text,
  pic_name              text,
  pic_title             text,
  pic_email             text,
  pic_whatsapp          text,
  backup_pic_name       text,
  backup_pic_email      text,
  backup_pic_whatsapp   text,
  extra_reminder_emails text[] not null default '{}' check (cardinality(extra_reminder_emails) <= 5),
  reminder_channels     reminder_channel[] not null default '{EMAIL,INAPP}'
                        check ('INAPP' = any(reminder_channels)),
  account_officer_id    uuid references public.staff_profiles(id),
  status                text not null default 'aktif' check (status in ('aktif','nonaktif')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid, updated_by uuid,
  version     int not null default 1,
  deleted_at  timestamptz
);
create index companies_name_trgm on public.companies using gin (name gin_trgm_ops);
create index companies_ao_idx on public.companies(account_officer_id) where deleted_at is null;

-- Pengguna portal customer (id = auth.users.id); satu pengguna = satu perusahaan (v1)
create table public.portal_users (
  id            uuid primary key references auth.users(id) on delete cascade,
  company_id    uuid not null references public.companies(id),
  full_name     text not null,
  email         text not null unique,
  phone         text,
  role          portal_role not null default 'company_staff',
  status        user_status not null default 'aktif',
  last_login_at timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  version       int not null default 1
);
create index portal_users_company_idx on public.portal_users(company_id);
```

---

## 6. `003_helpers.sql`

```sql
create or replace function app.today_wib() returns date
language sql stable as $$ select (now() at time zone 'Asia/Pontianak')::date $$;

-- Sabtu -> Jumat, Minggu -> Jumat (hari kerja terdekat sebelumnya)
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

-- Status sertifikat dari data (fungsi murni)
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
```

---

## 7. `004_master.sql`

```sql
create table public.reminder_profiles (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  offsets_days int[] not null check (cardinality(offsets_days) > 0),  -- negatif = sebelum jatuh tempo
  channels     reminder_channel[] not null default '{EMAIL,INAPP}',
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1
);

create table public.reminder_templates (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid references public.reminder_profiles(id),   -- null = templat global
  channel     reminder_channel not null,
  phase       reminder_phase not null,
  language    text not null default 'id',
  subject     text,                                           -- EMAIL
  body        text not null,                                  -- variabel: {nama_perusahaan} {jenis_sertifikat} {nomor_sertifikat} {tanggal_jatuh_tempo} {sisa_hari} {nama_pic} {link_portal} {kontak_ao}
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1
);
create index reminder_templates_lookup on public.reminder_templates(channel, phase, language) where is_active;

create table public.certificate_types (
  id                       uuid primary key default gen_random_uuid(),
  code                     text not null unique,
  name                     text not null,
  category                 text,                              -- mis. K3, Proteksi Petir, Lainnya
  description              text,
  default_validity_months  int check (default_validity_months > 0),
  has_periodic_inspection  boolean not null default false,
  inspection_interval_months int,
  expiring_threshold_days  int not null default 90 check (expiring_threshold_days >= 0),
  required_documents       jsonb not null default '[]',       -- [{"key":"...","label":"...","required":true}]
  submission_form_schema   jsonb not null default '{}',       -- skema formulir dinamis Submission
  reminder_profile_id      uuid references public.reminder_profiles(id),
  is_active                boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1
);
```

---

## 8. `005_core.sql`

```sql
create table public.certificates (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies(id),
  certificate_type_id  uuid not null references public.certificate_types(id),
  certificate_number   text not null,
  object_description   text,                                  -- objek/instalasi/alat (teks bebas)
  location             text,
  issue_date           date not null,
  valid_until          date not null,
  next_inspection_date date,
  status               cert_status not null default 'AKTIF',
  renewed_from_id      uuid references public.certificates(id),
  superseded_by_id     uuid references public.certificates(id),
  renewal_in_progress  boolean not null default false,
  revoked_at           timestamptz,
  revoked_reason       text,
  account_officer_id   uuid references public.staff_profiles(id),
  reminder_paused_until date,
  pause_reason         text,
  source               text not null default 'manual' check (source in ('manual','import','portal')),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid, updated_by uuid,
  version     int not null default 1,
  deleted_at  timestamptz,
  constraint cert_dates_ok check (valid_until > issue_date),
  constraint cert_pause_reason check (reminder_paused_until is null or pause_reason is not null)
);
create unique index cert_number_uq on public.certificates(certificate_type_id, certificate_number) where deleted_at is null;
create index cert_company_idx   on public.certificates(company_id) where deleted_at is null;
create index cert_valid_idx     on public.certificates(valid_until) where deleted_at is null;
create index cert_status_idx    on public.certificates(status) where deleted_at is null;
create index cert_type_idx      on public.certificates(certificate_type_id);
create index cert_ao_idx        on public.certificates(account_officer_id) where deleted_at is null;
create index cert_number_trgm   on public.certificates using gin (certificate_number gin_trgm_ops);

-- Catatan internal: TIDAK PERNAH terlihat portal
create table public.certificate_internal_notes (
  id             uuid primary key default gen_random_uuid(),
  certificate_id uuid not null references public.certificates(id) on delete cascade,
  note           text not null,
  created_by     uuid references public.staff_profiles(id),
  created_at     timestamptz not null default now()
);
create index cin_cert_idx on public.certificate_internal_notes(certificate_id);

-- Dokumen sertifikat dan lampiran submission (satu tabel)
create table public.certificate_documents (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies(id),
  certificate_id    uuid references public.certificates(id) on delete cascade,
  submission_id     uuid,                                     -- FK ditambah setelah tabel submissions dibuat
  order_id          uuid,
  category          doc_category not null default 'LAMPIRAN',
  file_path         text not null unique,                     -- {company_id}/{...}/{uuid}-{nama}
  file_name         text not null,
  mime              text not null,
  size_bytes        bigint not null check (size_bytes > 0 and size_bytes <= 20971520),   -- 20 MB
  checksum_sha256   text,
  version_no        int not null default 1,
  replaces_id       uuid references public.certificate_documents(id),
  visible_in_portal boolean not null default false,
  uploaded_by       uuid,
  uploaded_side     text not null default 'STAFF' check (uploaded_side in ('STAFF','PORTAL')),
  created_at        timestamptz not null default now(),
  deleted_at        timestamptz,
  constraint doc_has_parent check (certificate_id is not null or submission_id is not null or order_id is not null)
);
create index docs_company_idx on public.certificate_documents(company_id) where deleted_at is null;
create index docs_cert_idx    on public.certificate_documents(certificate_id) where deleted_at is null;
create index docs_sub_idx     on public.certificate_documents(submission_id) where deleted_at is null;

create table public.reminders (
  id              uuid primary key default gen_random_uuid(),
  certificate_id  uuid not null references public.certificates(id) on delete cascade,
  company_id      uuid not null references public.companies(id),     -- denormalisasi untuk RLS/realtime
  profile_id      uuid references public.reminder_profiles(id),
  offset_days     int,                                               -- null = reminder manual
  channel         reminder_channel not null,
  scheduled_at    timestamptz not null,
  sent_at         timestamptz,
  read_at         timestamptz,
  status          reminder_status not null default 'ANTRI',
  attempts        int not null default 0,
  last_error      text,
  recipient       text,
  subject         text,
  rendered_body   text,
  provider_msg_id text,
  is_manual       boolean not null default false,
  created_by      uuid,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (certificate_id, offset_days, channel)                      -- idempoten (null tidak bentrok: reminder manual boleh banyak)
);
create index reminders_due_idx     on public.reminders(scheduled_at) where status = 'ANTRI';
create index reminders_company_idx on public.reminders(company_id, sent_at desc);

-- Follow-up perpanjangan (INTERNAL SAJA)
create table public.followups (
  id             uuid primary key default gen_random_uuid(),
  certificate_id uuid not null references public.certificates(id) on delete cascade,
  company_id     uuid not null references public.companies(id),
  stage          followup_stage not null default 'BELUM_DIHUBUNGI',
  owner_id       uuid references public.staff_profiles(id),
  next_action_at timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  version        int not null default 1
);
create unique index followup_open_uq on public.followups(certificate_id) where stage not in ('SELESAI','BATAL');

create table public.followup_logs (
  id          uuid primary key default gen_random_uuid(),
  followup_id uuid not null references public.followups(id) on delete cascade,
  note        text not null,
  created_by  uuid references public.staff_profiles(id),
  created_at  timestamptz not null default now()
);
```

---

## 9. `006_portal.sql`

```sql
create sequence app.seq_submission;
create sequence app.seq_order;

create table public.submissions (
  id                       uuid primary key default gen_random_uuid(),
  number                   text unique,                         -- SUB-2026-000123 (trigger)
  company_id               uuid not null references public.companies(id),
  certificate_type_id      uuid not null references public.certificate_types(id),  -- dimulai dari jenis sertifikasi
  type                     submission_type not null,
  renewal_of_certificate_id uuid references public.certificates(id),
  status                   submission_status not null default 'DRAF',
  object_description       text,
  location                 text,
  preferred_date           date,
  field_contact_name       text,
  field_contact_phone      text,
  form_data                jsonb not null default '{}',         -- isian dinamis sesuai certificate_types.submission_form_schema
  review_note              text,
  submitted_at             timestamptz,
  submitted_by             uuid references public.portal_users(id),
  reviewed_at              timestamptz,
  reviewed_by              uuid references public.staff_profiles(id),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  created_by  uuid,
  version     int not null default 1,
  constraint renewal_needs_cert check (type <> 'PERPANJANGAN' or renewal_of_certificate_id is not null)
);
create index sub_company_idx on public.submissions(company_id, status);
create index sub_status_idx  on public.submissions(status, submitted_at);

create table public.orders (
  id                    uuid primary key default gen_random_uuid(),
  number                text unique,                            -- ORD-2026-000045
  submission_id         uuid not null unique references public.submissions(id),
  company_id            uuid not null references public.companies(id),
  certificate_type_id   uuid not null references public.certificate_types(id),
  status                order_status not null default 'DITERIMA',
  assigned_surveyor_id  uuid references public.staff_profiles(id),
  account_officer_id    uuid references public.staff_profiles(id),
  scheduled_at          timestamptz,
  resulting_certificate_id uuid references public.certificates(id),
  completed_at          timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1,
  constraint order_done_needs_cert check (status <> 'SELESAI' or resulting_certificate_id is not null)
);
create index orders_company_idx on public.orders(company_id, status);

create table public.order_status_history (
  id                bigint generated always as identity primary key,
  order_id          uuid not null references public.orders(id) on delete cascade,
  from_status       order_status,
  to_status         order_status not null,
  note              text,
  visible_in_portal boolean not null default true,
  changed_by        uuid,
  changed_at        timestamptz not null default now()
);
create index osh_order_idx on public.order_status_history(order_id, changed_at);

alter table public.certificate_documents
  add constraint docs_submission_fk foreign key (submission_id) references public.submissions(id) on delete cascade,
  add constraint docs_order_fk      foreign key (order_id)      references public.orders(id)      on delete cascade;

-- Notifikasi (di-fan-out per pengguna agar status baca per pengguna)
create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  audience    notif_audience not null,
  company_id  uuid references public.companies(id),             -- wajib untuk PORTAL
  user_id     uuid not null,                                    -- portal_users.id atau staff_profiles.id
  type        notif_type not null,
  title       text not null,
  body        text,
  link        text,
  entity      text,
  entity_id   uuid,
  created_at  timestamptz not null default now(),
  read_at     timestamptz,
  constraint notif_portal_company check (audience <> 'PORTAL' or company_id is not null)
);
create index notif_user_idx on public.notifications(user_id, created_at desc);
create index notif_unread_idx on public.notifications(user_id) where read_at is null;

create table public.portal_invitations (
  id          uuid primary key default gen_random_uuid(),
  company_id  uuid not null references public.companies(id),
  email       text not null,
  role        portal_role not null default 'company_staff',
  token_hash  text not null unique,                             -- simpan hash, bukan token
  expires_at  timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  invited_by  uuid,
  created_at  timestamptz not null default now()
);

-- Usulan ubah data perusahaan dari portal (data legal menunggu persetujuan)
create table public.company_change_requests (
  id           uuid primary key default gen_random_uuid(),
  company_id   uuid not null references public.companies(id),
  requested_by uuid not null references public.portal_users(id),
  changes      jsonb not null,
  status       text not null default 'MENUNGGU' check (status in ('MENUNGGU','DISETUJUI','DITOLAK')),
  review_note  text,
  reviewed_by  uuid references public.staff_profiles(id),
  reviewed_at  timestamptz,
  created_at   timestamptz not null default now()
);
```

---

## 10. `007_system.sql`

```sql
create table public.audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  action     text not null,                                     -- INSERT / UPDATE / DELETE
  entity     text not null,
  entity_id  uuid,
  before     jsonb,
  after      jsonb,
  ip         inet,
  at         timestamptz not null default now()
);
create index audit_entity_idx on public.audit_logs(entity, entity_id, at desc);
create index audit_actor_idx  on public.audit_logs(actor_id, at desc);

create table public.app_settings (
  key        text primary key,
  value      jsonb not null,
  updated_at timestamptz not null default now()
);

-- Staging impor Excel
create table public.import_batches (
  id          uuid primary key default gen_random_uuid(),
  file_name   text not null,
  status      text not null default 'PRATINJAU' check (status in ('PRATINJAU','DISIMPAN','DIBATALKAN')),
  total_rows  int, valid_rows int, invalid_rows int,
  created_by  uuid references public.staff_profiles(id),
  created_at  timestamptz not null default now()
);
create table public.import_rows (
  id         bigint generated always as identity primary key,
  batch_id   uuid not null references public.import_batches(id) on delete cascade,
  row_no     int not null,
  raw        jsonb not null,
  errors     text[] not null default '{}',
  is_valid   boolean not null default false
);
```

---

## 11. `008_triggers.sql`

```sql
-- 11.1 updated_at + optimistic locking
-- Klien menyertakan `version` terakhir yang ia lihat dalam UPDATE; jika berbeda, ditolak.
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

-- 11.2 Status sertifikat otomatis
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

-- 11.3 Perpanjangan: sertifikat baru menandai sertifikat lama sebagai diperpanjang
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

-- 11.4 Rencana reminder diperbarui saat tanggal/status berubah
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

-- 11.5 Nomor submission dan order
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

-- 11.6 Audit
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

-- 11.7 Notifikasi realtime untuk customer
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
      perform app.notify_staff_admins('SUBMISSION', 'Permintaan baru masuk', new.number, '/permintaan/' || new.id, 'submissions', new.id);
    else
      perform app.notify_company(new.company_id, 'SUBMISSION', 'Status pengajuan berubah',
        new.number || ': ' || replace(new.status::text, '_', ' '), '/submission/' || new.id, 'submissions', new.id);
    end if;
  end if;
  return new;
end $$;
create trigger trg_sub_notify after update on public.submissions
  for each row execute function app.trg_notify_submission();

-- 11.8 Order: riwayat status + notifikasi + penyelesaian perpanjangan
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
```

> Catatan: fungsi `trg_order_status` dipakai pada INSERT (`after`) dan UPDATE (`before`) agar `completed_at` dapat diisi. Bila memilih satu trigger, pecah menjadi dua fungsi.

---

## 12. `009_functions.sql`

```sql
-- 12.1 Merencanakan reminder untuk satu sertifikat (idempoten)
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
      v_last_past := greatest(coalesce(v_last_past, off), off);   -- offset terlewat terdekat
      continue;
    end if;
    foreach ch in array p.channels loop
      insert into reminders(certificate_id, company_id, profile_id, offset_days, channel, scheduled_at)
      values (c.id, c.company_id, p.id, off, ch, greatest(at_ts, now()))
      on conflict (certificate_id, offset_days, channel) do nothing;
      v_planned := v_planned + 1;
    end loop;
  end loop;

  -- catch-up: bila ada tahap terlewat dan belum pernah ada reminder, kirim satu sekarang
  if v_last_past is not null
     and not exists (select 1 from reminders where certificate_id = c.id and status in ('TERKIRIM','ANTRI')) then
    foreach ch in array p.channels loop
      insert into reminders(certificate_id, company_id, profile_id, offset_days, channel, scheduled_at)
      values (c.id, c.company_id, p.id, v_last_past, ch, now())
      on conflict (certificate_id, offset_days, channel) do nothing;
    end loop;
  end if;
end $$;

-- 12.2 Refresh status harian (hanya baris yang berubah)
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

-- 12.3 Klaim reminder yang jatuh tempo (dipakai Edge Function pengirim email/WhatsApp)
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
       and extract(hour from now() at time zone 'Asia/Pontianak') between 7 and 16   -- jam kirim 07:00-17:00 WIB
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
                        else now() + (power(2, attempts) * interval '10 minutes') end,   -- backoff eksponensial
    recipient = p_recipient, subject = p_subject, rendered_body = p_body,
    provider_msg_id = p_msg_id, last_error = p_error, updated_at = now()
  where id = p_id
$$;

-- 12.4 Reminder dalam aplikasi (INAPP) langsung menjadi notifikasi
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

-- 12.5 RPC portal: kirim submission (validasi dokumen wajib di aplikasi; ubah status di sini)
create or replace function public.portal_submit_submission(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update submissions set status = 'DIKIRIM', submitted_at = now(), submitted_by = auth.uid()
   where id = p_id and company_id = app.my_company_id()
     and status in ('DRAF','PERLU_PERBAIKAN')
     and app.my_portal_role() in ('company_admin','company_staff');
  if not found then raise exception 'SUBMISSION_TIDAK_DAPAT_DIKIRIM'; end if;
end $$;

-- 12.6 RPC portal: ubah preferensi reminder (bukan data legal)
create or replace function public.portal_update_reminder_prefs(p_channels reminder_channel[], p_extra_emails text[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if app.my_portal_role() <> 'company_admin' then raise exception 'HANYA_ADMIN_PERUSAHAAN'; end if;
  update companies set
    reminder_channels = (select array_agg(distinct x) from unnest(p_channels || array['INAPP'::reminder_channel]) x),
    extra_reminder_emails = coalesce(p_extra_emails, '{}')
  where id = app.my_company_id();
end $$;

-- 12.7 RPC internal: sertifikat jatuh tempo (dipakai laporan/eskalasi)
create or replace function app.escalation_candidates(p_days int default 30)
returns table(certificate_id uuid, company_id uuid, account_officer_id uuid, valid_until date)
language sql stable security definer set search_path = public as $$
  select c.id, c.company_id, coalesce(c.account_officer_id, co.account_officer_id), c.valid_until
    from certificates c join companies co on co.id = c.company_id
   where c.deleted_at is null and c.status in ('AKAN_JATUH_TEMPO','KEDALUWARSA')
     and c.valid_until - app.today_wib() <= p_days
     and not exists (select 1 from followups f where f.certificate_id = c.id and f.stage <> 'BELUM_DIHUBUNGI')
$$;
```

---

## 13. `010_rls.sql`

```sql
do $$
declare t text;
begin
  foreach t in array array['staff_profiles','companies','portal_users','reminder_profiles','reminder_templates',
    'certificate_types','certificates','certificate_internal_notes','certificate_documents','reminders',
    'followups','followup_logs','submissions','orders','order_status_history','notifications',
    'portal_invitations','company_change_requests','audit_logs','app_settings','import_batches','import_rows']
  loop execute format('alter table public.%I enable row level security', t); end loop;
end $$;

-- ===== Master (dibaca semua pengguna login; ditulis Super Admin) =====
create policy ct_read  on certificate_types  for select to authenticated using (is_active or app.is_staff());
create policy ct_write on certificate_types  for all    to authenticated
  using (app.has_staff_role(array['super_admin'])) with check (app.has_staff_role(array['super_admin']));
create policy rp_staff on reminder_profiles  for all    to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin']));
create policy rt_staff on reminder_templates for all    to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin']));

-- ===== Staf =====
create policy staff_self_read on staff_profiles for select to authenticated using (app.is_staff());
create policy staff_admin_write on staff_profiles for all to authenticated
  using (app.has_staff_role(array['super_admin'])) with check (app.has_staff_role(array['super_admin']));

-- ===== Perusahaan =====
create policy co_staff_read  on companies for select to authenticated using (app.is_staff());
create policy co_portal_read on companies for select to authenticated using (id = app.my_company_id() and deleted_at is null);
create policy co_staff_write on companies for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data']))
  with check (app.has_staff_role(array['super_admin','admin_data']));
create policy co_marketing_update on companies for update to authenticated
  using (app.has_staff_role(array['marketing']) and account_officer_id = auth.uid())
  with check (app.has_staff_role(array['marketing']) and account_officer_id = auth.uid());
-- Portal TIDAK punya policy update: perubahan lewat RPC dan company_change_requests.

create policy pu_staff_all on portal_users for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data']))
  with check (app.has_staff_role(array['super_admin','admin_data']));
create policy pu_staff_read on portal_users for select to authenticated using (app.is_staff());
create policy pu_portal_read on portal_users for select to authenticated using (company_id = app.my_company_id());

-- ===== Sertifikat =====
create policy cert_staff_read  on certificates for select to authenticated using (app.is_staff());
create policy cert_portal_read on certificates for select to authenticated
  using (company_id = app.my_company_id() and deleted_at is null);
create policy cert_staff_write on certificates for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data']))
  with check (app.has_staff_role(array['super_admin','admin_data']));

create policy cin_staff on certificate_internal_notes for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data','marketing']));

-- ===== Dokumen =====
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

-- ===== Reminder =====
create policy rem_staff on reminders for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data','marketing']));
create policy rem_portal_read on reminders for select to authenticated
  using (company_id = app.my_company_id() and status = 'TERKIRIM');

-- ===== Follow-up (staf saja) =====
create policy fu_staff on followups for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data','marketing']));
create policy ful_staff on followup_logs for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data','marketing']));

-- ===== Submission dan Order =====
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
-- pengiriman (status DIKIRIM) hanya melalui RPC portal_submit_submission()

create policy ord_staff_read   on orders for select to authenticated using (app.is_staff());
create policy ord_staff_write  on orders for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data','marketing','surveyor']))
  with check (app.has_staff_role(array['super_admin','admin_data','marketing','surveyor']));
create policy ord_portal_read  on orders for select to authenticated using (company_id = app.my_company_id());

create policy osh_staff  on order_status_history for select to authenticated using (app.is_staff());
create policy osh_portal on order_status_history for select to authenticated
  using (visible_in_portal and exists (select 1 from orders o where o.id = order_id and o.company_id = app.my_company_id()));

-- ===== Notifikasi (milik sendiri) =====
create policy notif_own_read   on notifications for select to authenticated using (user_id = auth.uid());
create policy notif_own_update on notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on notifications from authenticated;
grant  update (read_at) on notifications to authenticated;          -- hanya kolom read_at yang boleh diubah

-- ===== Undangan, usulan ubah, audit, sistem =====
create policy inv_staff on portal_invitations for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data'])) with check (app.has_staff_role(array['super_admin','admin_data']));
create policy ccr_staff  on company_change_requests for all to authenticated
  using (app.is_staff()) with check (app.has_staff_role(array['super_admin','admin_data']));
create policy ccr_portal_read on company_change_requests for select to authenticated using (company_id = app.my_company_id());
create policy ccr_portal_insert on company_change_requests for insert to authenticated
  with check (company_id = app.my_company_id() and requested_by = auth.uid() and app.my_portal_role() = 'company_admin');

create policy audit_admin_read on audit_logs for select to authenticated using (app.has_staff_role(array['super_admin']));
revoke insert, update, delete on audit_logs from authenticated, anon;   -- hanya ditulis trigger (security definer)

create policy settings_staff on app_settings for all to authenticated
  using (app.has_staff_role(array['super_admin'])) with check (app.has_staff_role(array['super_admin']));
create policy imp_staff_b on import_batches for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data'])) with check (app.has_staff_role(array['super_admin','admin_data']));
create policy imp_staff_r on import_rows for all to authenticated
  using (app.has_staff_role(array['super_admin','admin_data'])) with check (app.has_staff_role(array['super_admin','admin_data']));

-- Pencabutan hak default
revoke all on all tables in schema public from anon;
```

**Catatan keamanan RLS**
- Kebijakan `marketing` pada `companies` bersifat per baris; batasi kolom yang boleh diubah lewat RPC atau trigger bila diperlukan (hanya data PIC).
- Fungsi `security definer` selalu menetapkan `search_path`; jangan memberi `EXECUTE` fungsi `app.*` ke `anon`.
- Kunci `service_role` hanya dipakai Edge Function/server, **tidak pernah** di klien.

---

## 14. `011_views.sql`

```sql
-- Memakai hak pengguna pemanggil, sehingga RLS tetap berlaku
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
```
Karena memakai `security_invoker`, pengguna portal hanya melihat baris perusahaannya sendiri dan staf melihat semuanya.

---

## 15. `012_realtime_storage.sql`

```sql
-- Realtime: perubahan baris yang lolos RLS akan dikirim ke pelanggan
alter publication supabase_realtime add table
  public.certificates, public.certificate_documents, public.notifications,
  public.submissions, public.orders, public.order_status_history, public.reminders;

-- Hapus keras jarang terjadi (soft delete), tetapi agar event DELETE tetap membawa company_id:
alter table public.notifications replica identity full;
alter table public.certificate_documents replica identity full;

-- Bucket privat
insert into storage.buckets (id, name, public) values
  ('certificate-docs','certificate-docs', false),
  ('submission-docs','submission-docs', false)
on conflict do nothing;
```

**Konvensi path:** `{company_id}/{certificate_id|submission_id}/{uuid}-{nama-file}`. Segmen pertama = `company_id` (dipakai kebijakan).

```sql
-- Staf: akses penuh
create policy st_staff_all on storage.objects for all to authenticated
  using (bucket_id in ('certificate-docs','submission-docs') and app.is_staff())
  with check (bucket_id in ('certificate-docs','submission-docs') and app.is_staff());

-- Portal: baca hanya berkas yang ditandai tampil dan milik perusahaannya
create policy st_portal_read on storage.objects for select to authenticated
  using (bucket_id in ('certificate-docs','submission-docs')
         and (storage.foldername(name))[1] = app.my_company_id()::text
         and exists (select 1 from public.certificate_documents d
                     where d.file_path = name and d.visible_in_portal and d.deleted_at is null));

-- Portal: unggah ke folder perusahaannya sendiri pada bucket submission
create policy st_portal_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'submission-docs'
              and (storage.foldername(name))[1] = app.my_company_id()::text
              and app.my_portal_role() in ('company_admin','company_staff'));
```
Unduhan memakai **signed URL** berumur ≤ 5 menit. Batasi tipe (`pdf, jpg, png`) dan ukuran (20 MB) di klien, di Edge Function, dan di konfigurasi bucket.

**Kanal realtime yang dipakai klien**

| Aplikasi | Tabel yang di-subscribe | Filter |
|---|---|---|
| Portal | `certificates`, `certificate_documents`, `submissions`, `orders`, `order_status_history`, `notifications` | `company_id=eq.{id}` (notifikasi: `user_id=eq.{uid}`) |
| Internal | `certificates`, `submissions` (INSERT/UPDATE), `notifications` (milik staf), `reminders` (status) | tanpa filter (RLS membatasi) |

---

## 16. `013_cron.sql`

`pg_cron` berjalan pada **UTC**. WIB = UTC+7.

```sql
-- 00:05 WIB (17:05 UTC hari sebelumnya): hitung ulang status seluruh sertifikat
select cron.schedule('cert-refresh-status', '5 17 * * *', $$ select app.refresh_cert_statuses() $$);

-- Setiap 5 menit: reminder dalam aplikasi menjadi notifikasi
select cron.schedule('reminder-inapp', '*/5 * * * *', $$ select app.dispatch_inapp_reminders() $$);

-- Setiap 10 menit: panggil Edge Function pengirim email/WhatsApp (menggunakan pg_net)
select cron.schedule('reminder-dispatch', '*/10 * * * *', $$
  select net.http_post(
    url     := current_setting('app.settings.dispatch_url'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || current_setting('app.settings.dispatch_key'))
  ) $$);

-- Mingguan (Senin 01:00 WIB): rencanakan ulang reminder yang hilang (pengaman)
select cron.schedule('reminder-replan', '0 18 * * 0', $$
  select app.plan_reminders(id) from public.certificates
   where deleted_at is null and status in ('AKTIF','AKAN_JATUH_TEMPO','KEDALUWARSA') $$);

-- Harian 08:00 WIB: eskalasi internal untuk sertifikat <= 30 hari tanpa follow-up
select cron.schedule('escalate-30d', '0 1 * * *', $$
  select app.notify_staff_admins('SISTEM', 'Perlu tindak lanjut perpanjangan',
         'Sertifikat jatuh tempo ≤ 30 hari belum ditindaklanjuti: ' || count(*), '/follow-up', null, null)
    from app.escalation_candidates(30) having count(*) > 0 $$);

-- Bulanan: arsipkan audit log > 24 bulan (opsional)
-- select cron.schedule('audit-archive', '0 19 1 * *', $$ ... $$);
```

**Edge Function pengirim** (`dispatch-reminders`): 1) `select * from app.claim_reminders(50)`, 2) render templat (`reminder_templates` sesuai `channel`, `phase`, bahasa) dengan variabel, 3) kirim via penyedia email/WhatsApp, 4) `app.mark_reminder(...)` dengan hasil. Pengiriman email **harus** idempoten terhadap `provider_msg_id`.

---

## 17. `014_seed.sql`

```sql
-- Profil reminder bawaan: 90, 60, 30, 14, 7, 1 hari sebelum; 1 dan 7 hari sesudah
insert into public.reminder_profiles(name, offsets_days, channels)
values ('Standar 90-60-30-14-7-1 / +1 +7', '{-90,-60,-30,-14,-7,-1,1,7}', '{EMAIL,INAPP}');

-- Jenis sertifikasi CONTOH (konfirmasi daftar final dengan tim BKI Komersil Pontianak)
insert into public.certificate_types(code, name, category, default_validity_months, has_periodic_inspection,
                                     expiring_threshold_days, reminder_profile_id, required_documents)
select v.code, v.name, v.category, v.months, v.periodic, 90, p.id, v.docs::jsonb
from public.reminder_profiles p,
     (values
       ('K3',   'Sertifikasi K3',       'K3',             12, true,  '[{"key":"surat_permohonan","label":"Surat permohonan","required":true}]'),
       ('PETIR','Penangkal Petir',      'Proteksi Petir', 12, true,  '[{"key":"gambar_instalasi","label":"Gambar instalasi","required":false}]')
     ) as v(code, name, category, months, periodic, docs)
where p.name like 'Standar%';

-- Templat global (Indonesia)
insert into public.reminder_templates(channel, phase, subject, body) values
 ('EMAIL','SEBELUM','Pengingat: sertifikat {jenis_sertifikat} berakhir {tanggal_jatuh_tempo}',
  'Yth. {nama_pic},' || E'\n\n' ||
  'Sertifikat {jenis_sertifikat} nomor {nomor_sertifikat} milik {nama_perusahaan} akan berakhir pada {tanggal_jatuh_tempo} ({sisa_hari} hari lagi). ' ||
  'Ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao}.' || E'\n\nSalam,\nBKI Komersil Pontianak'),
 ('EMAIL','SESUDAH','Sertifikat {jenis_sertifikat} telah berakhir',
  'Yth. {nama_pic},' || E'\n\n' ||
  'Sertifikat {jenis_sertifikat} nomor {nomor_sertifikat} telah berakhir sejak {tanggal_jatuh_tempo}. ' ||
  'Segera ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao}.' || E'\n\nSalam,\nBKI Komersil Pontianak'),
 ('INAPP','SEBELUM',null,'Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) berakhir {tanggal_jatuh_tempo}, {sisa_hari} hari lagi.'),
 ('INAPP','SESUDAH',null,'Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) telah berakhir sejak {tanggal_jatuh_tempo}.');

insert into public.app_settings(key, value) values
 ('reminder_send_window', '{"start":"07:00","end":"17:00","tz":"Asia/Pontianak"}'),
 ('portal_base_url',      '"https://portal.example.id"');
```

---

## 18. Kamus Data Ringkas

| Tabel | Fungsi | Dibaca portal? | Ditulis portal? |
|---|---|---|---|
| `companies` | Data perusahaan customer | Milik sendiri | Hanya lewat RPC / usulan ubah |
| `portal_users` | Akun portal | Sesama perusahaan | Tidak (undangan oleh staf) |
| `staff_profiles` | Akun internal | Tidak | Tidak |
| `certificate_types` | Master jenis sertifikasi | Ya (aktif) | Tidak |
| `certificates` | Registri sertifikat | Milik sendiri | Tidak |
| `certificate_internal_notes` | Catatan internal | **Tidak** | Tidak |
| `certificate_documents` | Dokumen sertifikat dan lampiran | Hanya `visible_in_portal` | Unggah lampiran submission |
| `reminder_profiles`, `reminder_templates` | Aturan dan templat reminder | Tidak | Tidak |
| `reminders` | Jadwal dan log pengiriman | Hanya `TERKIRIM` milik sendiri | Tidak |
| `followups`, `followup_logs` | Pipeline perpanjangan | **Tidak** | Tidak |
| `submissions` | Pengajuan customer | Milik sendiri | Buat dan ubah (DRAF/PERLU_PERBAIKAN) |
| `orders`, `order_status_history` | Order dan riwayat | Milik sendiri (riwayat tampil saja) | Tidak |
| `notifications` | Notifikasi per pengguna | Milik sendiri | Hanya `read_at` |
| `portal_invitations` | Undangan | Tidak | Tidak |
| `company_change_requests` | Usulan ubah data | Milik sendiri | Buat (Admin Perusahaan) |
| `audit_logs` | Jejak audit | Tidak | Tidak (trigger saja) |
| `import_batches`, `import_rows` | Staging impor Excel | Tidak | Tidak |

---

## 19. Konvensi

| Hal | Aturan |
|---|---|
| Penamaan | Tabel jamak `snake_case`; kolom `snake_case`; enum status huruf kapital (sesuai PRD) |
| Kunci | `uuid` (`gen_random_uuid()`); log volume besar memakai `bigint identity` |
| Waktu | `timestamptz` UTC; tanggal murni memakai `date` (WIB) |
| Hapus | Soft delete (`deleted_at`) untuk `companies`, `certificates`, `certificate_documents`; tidak ada `DELETE` bebas dari klien |
| Konkurensi | Setiap `UPDATE` dari klien menyertakan `version`; tangani galat `40001` dengan "Data sudah diubah pengguna lain" |
| Migrasi | Satu perubahan = satu berkas bermomen waktu; wajib dapat diulang di lingkungan staging |
| Lingkungan | `dev`, `staging`, `prod` terpisah; data produksi tidak disalin ke dev tanpa anonimisasi |

---

## 20. Pengujian Basis Data (wajib sebelum rilis)

| # | Uji | Hasil yang diharapkan |
|---|---|---|
| 1 | Login sebagai pengguna perusahaan A, `select * from certificates` | Hanya baris `company_id` A |
| 2 | Pengguna A memanggil `update companies set name='x'` | Ditolak (tanpa policy update) |
| 3 | Pengguna A membaca `certificate_internal_notes`, `followups`, `audit_logs` | 0 baris / ditolak |
| 4 | Dokumen `visible_in_portal=false`: baca baris dan unduh via path langsung | Tidak terlihat dan unduhan ditolak |
| 5 | Insert sertifikat dengan `valid_until` 30 hari ke depan | Status `AKAN_JATUH_TEMPO`; tepat satu reminder H-30 per kanal terjadwal |
| 6 | Update `valid_until` lalu panggil `plan_reminders` dua kali | Tidak ada duplikat (`unique`) |
| 7 | Insert sertifikat perpanjangan dengan `renewed_from_id` | Lama menjadi `DIPERPANJANG`, reminder lama `DIBATALKAN` |
| 8 | Dua sesi mengedit sertifikat yang sama | Sesi kedua menerima `VERSION_CONFLICT` |
| 9 | Insert `valid_until <= issue_date` | Ditolak constraint |
| 10 | Pengguna portal mengubah submission berstatus `DITINJAU` | Ditolak |
| 11 | Staf mengubah order menjadi `SELESAI` tanpa `resulting_certificate_id` | Ditolak |
| 12 | Ubah status sertifikat oleh staf | Notifikasi muncul di klien portal < 3 detik (uji end-to-end realtime) |
| 13 | Jalankan `refresh_cert_statuses()` pada data bertanggal lampau | Status berubah menjadi `KEDALUWARSA`; hanya baris yang berubah ditulis |
| 14 | Kegagalan kirim email 3 kali | Status `GAGAL`, jeda backoff terlihat di `scheduled_at` |
| 15 | Beban: 50.000 sertifikat, daftar terfilter dengan paginasi | < 2 detik; periksa `EXPLAIN` memakai indeks |

---

## 21. Operasional

| Hal | Ketentuan |
|---|---|
| Backup | Harian otomatis, retensi 30 hari; uji pemulihan tiap kuartal |
| Retensi | `audit_logs` 24 bulan online lalu arsip; `reminders` 24 bulan; berkas dokumen sesuai kebijakan arsip BKI |
| Pemantauan | Alarm bila job `cert-refresh-status` atau `reminder-dispatch` gagal; metrik antrean `reminders` berstatus `ANTRI` dan lewat jadwal > 30 menit |
| Data pribadi | Data PIC (nama, email, WhatsApp) dilindungi sesuai UU PDP; akses staf dicatat; hapus/anonimkan atas permintaan resmi |
| Migrasi data lama | Lewat `import_batches/import_rows` (pratinjau → validasi → simpan); semua sertifikat hasil impor bertanda `source='import'` |
| Libur nasional | v1 hanya menggeser akhir pekan; tabel `holidays` (tanggal, nama) dapat ditambah pada v2 dan dipakai `adjust_to_workday` |

## 22. Pertanyaan Terbuka yang Memengaruhi Skema

1. Apakah satu pengguna portal boleh tergabung di beberapa perusahaan (grup usaha)? Bila ya, `portal_users` perlu tabel penghubung `portal_user_companies`.
2. Daftar final `certificate_types` serta isian formulir Submission per jenis (mengisi `submission_form_schema`).
3. Apakah satu sertifikat dapat memiliki beberapa objek terpisah (mis. banyak titik penangkal petir) yang perlu dilacak per objek? Bila ya, tambahkan tabel `certificate_items`.
4. Kebijakan retensi dokumen dan audit dari BKI.
5. Penyedia WhatsApp dan batasan templat yang disetujui (memengaruhi kolom `reminder_templates`).
