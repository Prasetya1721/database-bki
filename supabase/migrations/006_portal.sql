-- Migrasi 006: Tabel Integrasi Portal (Submissions, Orders, Notifikasi, Undangan)
create sequence app.seq_submission;
create sequence app.seq_order;

create table public.submissions (
  id                       uuid primary key default gen_random_uuid(),
  number                   text unique,
  company_id               uuid not null references public.companies(id),
  certificate_type_id      uuid not null references public.certificate_types(id),
  type                     submission_type not null,
  renewal_of_certificate_id uuid references public.certificates(id),
  status                   submission_status not null default 'DRAF',
  object_description       text,
  location                 text,
  preferred_date           date,
  field_contact_name       text,
  field_contact_phone      text,
  form_data                jsonb not null default '{}',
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
  number                text unique,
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

create table public.notifications (
  id          uuid primary key default gen_random_uuid(),
  audience    notif_audience not null,
  company_id  uuid references public.companies(id),
  user_id     uuid not null,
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
  token_hash  text not null unique,
  expires_at  timestamptz not null default (now() + interval '7 days'),
  accepted_at timestamptz,
  invited_by  uuid,
  created_at  timestamptz not null default now()
);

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
