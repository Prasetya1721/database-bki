-- Migrasi 002: Identitas Staf, Perusahaan, dan Pengguna Portal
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
  code                  text unique,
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
