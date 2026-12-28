-- ============================================================================
-- CertTrack BKI Komersil Pontianak — Skema PostgreSQL (Supabase + Vercel Demo)
-- Jalankan file ini pertama kali di Supabase Dashboard -> SQL Editor
-- Kemudian jalankan database/supabase-seed.sql untuk mengisi akun & data demo
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.staff_profiles (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'aktif',
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret TEXT NULL,
  mfa_enrolled_at TEXT NULL,
  mfa_backup_hashes JSONB NULL,
  password_hash TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.companies (
  id TEXT PRIMARY KEY,
  code TEXT NULL,
  name TEXT NOT NULL,
  parent_company_id TEXT NULL,
  npwp TEXT NULL,
  address TEXT NULL,
  city TEXT NULL,
  province TEXT NULL,
  industry TEXT NULL,
  pic_name TEXT NULL,
  pic_title TEXT NULL,
  pic_email TEXT NULL,
  pic_whatsapp TEXT NULL,
  backup_pic_name TEXT NULL,
  backup_pic_email TEXT NULL,
  backup_pic_whatsapp TEXT NULL,
  extra_reminder_emails JSONB NOT NULL DEFAULT '[]'::jsonb,
  reminder_channels JSONB NOT NULL DEFAULT '["EMAIL","INAPP"]'::jsonb,
  account_officer_id TEXT NULL,
  status TEXT NOT NULL DEFAULT 'aktif',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NULL,
  updated_by TEXT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_companies_parent ON public.companies(parent_company_id);
CREATE INDEX IF NOT EXISTS idx_companies_deleted ON public.companies(deleted_at);

CREATE TABLE IF NOT EXISTS public.portal_users (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  parent_company_id TEXT NULL,
  access_scope TEXT NULL,
  controlled_by_parent BOOLEAN NOT NULL DEFAULT FALSE,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  phone TEXT NULL,
  role TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'aktif',
  mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_secret TEXT NULL,
  mfa_enrolled_at TEXT NULL,
  mfa_backup_hashes JSONB NULL,
  password_hash TEXT NULL,
  last_login_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_portal_users_company ON public.portal_users(company_id);
CREATE INDEX IF NOT EXISTS idx_portal_users_parent ON public.portal_users(parent_company_id);

CREATE TABLE IF NOT EXISTS public.portal_invitations (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  email TEXT NOT NULL,
  role TEXT NOT NULL,
  token_preview TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  accepted_at TEXT NULL,
  invited_by TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.reminder_profiles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  offsets_days JSONB NOT NULL DEFAULT '[]'::jsonb,
  channels JSONB NOT NULL DEFAULT '[]'::jsonb,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.reminder_templates (
  id TEXT PRIMARY KEY,
  profile_id TEXT NULL,
  channel TEXT NOT NULL,
  phase TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'id',
  subject TEXT NULL,
  body TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.certificate_types (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  category TEXT NULL,
  description TEXT NULL,
  default_validity_months INTEGER NULL,
  has_periodic_inspection BOOLEAN NOT NULL DEFAULT FALSE,
  inspection_interval_months INTEGER NULL,
  expiring_threshold_days INTEGER NOT NULL DEFAULT 90,
  required_documents JSONB NOT NULL DEFAULT '[]'::jsonb,
  reminder_profile_id TEXT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.certificates (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  certificate_type_id TEXT NOT NULL,
  register_no TEXT NULL,
  inspector_name TEXT NULL,
  certificate_number TEXT NOT NULL,
  object_description TEXT NULL,
  keterangan TEXT NULL,
  location TEXT NULL,
  issue_date TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  next_inspection_date TEXT NULL,
  status TEXT NOT NULL,
  renewed_from_id TEXT NULL,
  superseded_by_id TEXT NULL,
  renewal_in_progress BOOLEAN NOT NULL DEFAULT FALSE,
  revoked_at TEXT NULL,
  revoked_reason TEXT NULL,
  account_officer_id TEXT NULL,
  reminder_paused_until TEXT NULL,
  pause_reason TEXT NULL,
  source TEXT NOT NULL DEFAULT 'manual',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  created_by TEXT NULL,
  updated_by TEXT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  deleted_at TEXT NULL
);
CREATE INDEX IF NOT EXISTS idx_certs_company ON public.certificates(company_id);
CREATE INDEX IF NOT EXISTS idx_certs_status_valid ON public.certificates(status, valid_until);
CREATE INDEX IF NOT EXISTS idx_certs_deleted ON public.certificates(deleted_at);

CREATE TABLE IF NOT EXISTS public.certificate_internal_notes (
  id TEXT PRIMARY KEY,
  certificate_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_by TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.certificate_documents (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL,
  certificate_id TEXT NULL,
  submission_id TEXT NULL,
  order_id TEXT NULL,
  category TEXT NOT NULL,
  file_path TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime TEXT NOT NULL,
  size_bytes BIGINT NOT NULL DEFAULT 0,
  version_no INTEGER NOT NULL DEFAULT 1,
  replaces_id TEXT NULL,
  visible_in_portal BOOLEAN NOT NULL DEFAULT TRUE,
  uploaded_by TEXT NULL,
  uploaded_side TEXT NOT NULL DEFAULT 'STAFF',
  created_at TEXT NOT NULL,
  deleted_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS public.reminders (
  id TEXT PRIMARY KEY,
  certificate_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  profile_id TEXT NULL,
  offset_days INTEGER NULL,
  channel TEXT NOT NULL,
  scheduled_at TEXT NOT NULL,
  sent_at TEXT NULL,
  read_at TEXT NULL,
  status TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT NULL,
  recipient TEXT NULL,
  subject TEXT NULL,
  rendered_body TEXT NULL,
  provider_msg_id TEXT NULL,
  is_manual BOOLEAN NOT NULL DEFAULT FALSE,
  created_by TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_reminders_cert ON public.reminders(certificate_id);

CREATE TABLE IF NOT EXISTS public.followups (
  id TEXT PRIMARY KEY,
  certificate_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  stage TEXT NOT NULL,
  owner_id TEXT NULL,
  next_action_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.followup_logs (
  id TEXT PRIMARY KEY,
  followup_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_by TEXT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.submissions (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL,
  company_id TEXT NOT NULL,
  certificate_type_id TEXT NOT NULL,
  type TEXT NOT NULL,
  renewal_of_certificate_id TEXT NULL,
  status TEXT NOT NULL,
  object_description TEXT NULL,
  location TEXT NULL,
  preferred_date TEXT NULL,
  field_contact_name TEXT NULL,
  field_contact_phone TEXT NULL,
  form_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  po_number TEXT NULL,
  po_date TEXT NULL,
  po_notes TEXT NULL,
  review_note TEXT NULL,
  submitted_at TEXT NULL,
  submitted_by_name TEXT NULL,
  reviewed_at TEXT NULL,
  reviewed_by TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.orders (
  id TEXT PRIMARY KEY,
  number TEXT NOT NULL,
  submission_id TEXT NOT NULL,
  company_id TEXT NOT NULL,
  certificate_type_id TEXT NOT NULL,
  status TEXT NOT NULL,
  po_status TEXT NULL,
  po_number TEXT NULL,
  po_date TEXT NULL,
  po_amount TEXT NULL,
  po_verified_at TEXT NULL,
  po_verified_by TEXT NULL,
  po_notes TEXT NULL,
  assigned_surveyor_id TEXT NULL,
  account_officer_id TEXT NULL,
  scheduled_at TEXT NULL,
  resulting_certificate_id TEXT NULL,
  completed_at TEXT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.order_status_history (
  id BIGINT PRIMARY KEY,
  order_id TEXT NOT NULL,
  from_status TEXT NULL,
  to_status TEXT NOT NULL,
  note TEXT NULL,
  visible_in_portal BOOLEAN NOT NULL DEFAULT TRUE,
  changed_by TEXT NULL,
  changed_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id TEXT PRIMARY KEY,
  audience TEXT NOT NULL,
  company_id TEXT NULL,
  user_id TEXT NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link TEXT NOT NULL,
  entity TEXT NULL,
  entity_id TEXT NULL,
  created_at TEXT NOT NULL,
  read_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id BIGINT PRIMARY KEY,
  actor_id TEXT NULL,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  entity TEXT NOT NULL,
  entity_id TEXT NULL,
  before_json JSONB NULL,
  after_json JSONB NULL,
  ip TEXT NULL,
  at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.app_settings (
  id INTEGER PRIMARY KEY,
  send_start TEXT NOT NULL DEFAULT '07:00',
  send_end TEXT NOT NULL DEFAULT '17:00',
  send_tz TEXT NOT NULL DEFAULT 'Asia/Pontianak',
  portal_base_url TEXT NOT NULL,
  default_ao_contact TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.dev_portal_config (
  id INTEGER PRIMARY KEY,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  mode TEXT NOT NULL DEFAULT 'webhook_sse',
  portal_base_url TEXT NOT NULL,
  portal_webhook_url TEXT NOT NULL,
  shared_sync_secret TEXT NOT NULL,
  cors_allowed_origins JSONB NOT NULL DEFAULT '[]'::jsonb,
  supabase_url TEXT NULL,
  supabase_anon_key TEXT NULL,
  supabase_service_role_key TEXT NULL,
  realtime_channel TEXT NOT NULL DEFAULT 'bki_portal_realtime',
  sync_entities JSONB NOT NULL DEFAULT '[]'::jsonb,
  heartbeat_interval_ms INTEGER NOT NULL DEFAULT 15000,
  retry_max_attempts INTEGER NOT NULL DEFAULT 3,
  updated_at TEXT NOT NULL,
  updated_by TEXT NULL
);

CREATE TABLE IF NOT EXISTS public.app_sequences (
  id INTEGER PRIMARY KEY,
  submission INTEGER NOT NULL DEFAULT 1,
  ord INTEGER NOT NULL DEFAULT 1,
  audit INTEGER NOT NULL DEFAULT 1,
  order_history INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.master_catalog (
  id INTEGER PRIMARY KEY,
  catalog_json JSONB NOT NULL,
  updated_at TEXT NOT NULL
);

ALTER TABLE public.certificates
  ADD COLUMN IF NOT EXISTS inspector_name TEXT NULL;

-- Amankan tabel kredensial & secret agar tidak terbaca oleh kunci publik anon Supabase
-- (Server Vercel memakai SUPABASE_SERVICE_ROLE_KEY yang otomatis melewati RLS)
ALTER TABLE public.staff_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.portal_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dev_portal_config ENABLE ROW LEVEL SECURITY;

-- Publikasi Supabase Realtime (opsional untuk mode hybrid/supabase Portal Customer)
DO $$
DECLARE
  t TEXT;
BEGIN
  FOR t IN SELECT unnest(ARRAY[
    'companies',
    'portal_users',
    'certificates',
    'certificate_documents',
    'submissions',
    'orders',
    'order_status_history',
    'notifications',
    'reminders'
  ])
  LOOP
    BEGIN
      EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', t);
    EXCEPTION WHEN duplicate_object OR undefined_object THEN
      NULL;
    END;
  END LOOP;
END $$;
