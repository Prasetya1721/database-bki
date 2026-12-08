-- Migrasi 007: Audit Logs, App Settings, dan Import Staging
create table public.audit_logs (
  id         bigint generated always as identity primary key,
  actor_id   uuid,
  action     text not null,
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
