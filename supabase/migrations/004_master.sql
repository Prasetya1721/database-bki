-- Migrasi 004: Master Data Profil Reminder, Templat, dan Jenis Sertifikasi
create table public.reminder_profiles (
  id           uuid primary key default gen_random_uuid(),
  name         text not null unique,
  offsets_days int[] not null check (cardinality(offsets_days) > 0),
  channels     reminder_channel[] not null default '{EMAIL,INAPP}',
  is_active    boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  version      int not null default 1
);

create table public.reminder_templates (
  id          uuid primary key default gen_random_uuid(),
  profile_id  uuid references public.reminder_profiles(id),
  channel     reminder_channel not null,
  phase       reminder_phase not null,
  language    text not null default 'id',
  subject     text,
  body        text not null,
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
  category                 text,
  description              text,
  default_validity_months  int check (default_validity_months > 0),
  has_periodic_inspection  boolean not null default false,
  inspection_interval_months int,
  expiring_threshold_days  int not null default 90 check (expiring_threshold_days >= 0),
  required_documents       jsonb not null default '[]',
  submission_form_schema   jsonb not null default '{}',
  reminder_profile_id      uuid references public.reminder_profiles(id),
  is_active                boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  version     int not null default 1
);
