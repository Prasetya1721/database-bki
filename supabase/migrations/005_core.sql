-- Migrasi 005: Tabel Inti Sertifikat, Dokumen, Reminder, Follow-up
create table public.certificates (
  id                   uuid primary key default gen_random_uuid(),
  company_id           uuid not null references public.companies(id),
  certificate_type_id  uuid not null references public.certificate_types(id),
  certificate_number   text not null,
  object_description   text,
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

create table public.certificate_internal_notes (
  id             uuid primary key default gen_random_uuid(),
  certificate_id uuid not null references public.certificates(id) on delete cascade,
  note           text not null,
  created_by     uuid references public.staff_profiles(id),
  created_at     timestamptz not null default now()
);
create index cin_cert_idx on public.certificate_internal_notes(certificate_id);

create table public.certificate_documents (
  id                uuid primary key default gen_random_uuid(),
  company_id        uuid not null references public.companies(id),
  certificate_id    uuid references public.certificates(id) on delete cascade,
  submission_id     uuid,
  order_id          uuid,
  category          doc_category not null default 'LAMPIRAN',
  file_path         text not null unique,
  file_name         text not null,
  mime              text not null,
  size_bytes        bigint not null check (size_bytes > 0 and size_bytes <= 20971520),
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
  company_id      uuid not null references public.companies(id),
  profile_id      uuid references public.reminder_profiles(id),
  offset_days     int,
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
  unique (certificate_id, offset_days, channel)
);
create index reminders_due_idx     on public.reminders(scheduled_at) where status = 'ANTRI';
create index reminders_company_idx on public.reminders(company_id, sent_at desc);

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
