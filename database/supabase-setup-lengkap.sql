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

-- ============================================================================
-- CertTrack BKI Komersil Pontianak — Data Bersih (Supabase Postgres)
-- Dihasilkan otomatis pada: 2026-12-28T12:31:21.635Z
-- Password default seluruh akun Internal BKI & Portal Customer: bki12345
-- ============================================================================

-- Bersihkan sisa data demo sebelum mengisi data bersih (dev_portal_config dipertahankan)
DELETE FROM public.audit_logs;
DELETE FROM public.notifications;
DELETE FROM public.order_status_history;
DELETE FROM public.orders;
DELETE FROM public.submissions;
DELETE FROM public.followup_logs;
DELETE FROM public.followups;
DELETE FROM public.reminders;
DELETE FROM public.certificate_documents;
DELETE FROM public.certificate_internal_notes;
DELETE FROM public.certificates;
DELETE FROM public.portal_invitations;
DELETE FROM public.portal_users;
DELETE FROM public.companies;
DELETE FROM public.staff_profiles;
DELETE FROM public.certificate_types;
DELETE FROM public.reminder_templates;
DELETE FROM public.reminder_profiles;
DELETE FROM public.app_settings;
DELETE FROM public.app_sequences;
DELETE FROM public.master_catalog;

INSERT INTO public.staff_profiles (id, full_name, email, phone, role, status, mfa_enabled, mfa_secret, mfa_enrolled_at, mfa_backup_hashes, password_hash, created_at, updated_at, version) VALUES ('10000000-0000-4000-8000-000000000001', 'Hendra Wijaya', 'hendra.wijaya@bki-komersil.id', '08115700101', 'super_admin', 'aktif', TRUE, NULL, NULL, NULL, '27d7377a6048b4f568137b00951dfc33454f8080e96901b1b2b6caf3e7d2b559', '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, email = EXCLUDED.email, phone = EXCLUDED.phone, role = EXCLUDED.role, status = EXCLUDED.status, mfa_enabled = EXCLUDED.mfa_enabled, mfa_secret = EXCLUDED.mfa_secret, mfa_enrolled_at = EXCLUDED.mfa_enrolled_at, mfa_backup_hashes = EXCLUDED.mfa_backup_hashes, password_hash = EXCLUDED.password_hash, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.companies (id, code, name, parent_company_id, npwp, address, city, province, industry, pic_name, pic_title, pic_email, pic_whatsapp, backup_pic_name, backup_pic_email, backup_pic_whatsapp, extra_reminder_emails, reminder_channels, account_officer_id, status, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('40000000-0000-4000-8000-000000000007', 'CUST-PTK-007', 'PT. WILMAR CAHAYA INDONESIA TBK', NULL, NULL, 'Jl. Khatulistiwa KM 4.5, Pontianak Utara', 'Pontianak', 'Kalimantan Barat', 'Pengolahan Minyak Nabati & Refinasi', 'PIC K3 Wilmar', 'HSE Officer', 'hse@wilmarcahaya.co.id', NULL, NULL, NULL, NULL, '[]'::jsonb, '["EMAIL","INAPP"]'::jsonb, '10000000-0000-4000-8000-000000000001', 'aktif', '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, parent_company_id = EXCLUDED.parent_company_id, npwp = EXCLUDED.npwp, address = EXCLUDED.address, city = EXCLUDED.city, province = EXCLUDED.province, industry = EXCLUDED.industry, pic_name = EXCLUDED.pic_name, pic_title = EXCLUDED.pic_title, pic_email = EXCLUDED.pic_email, pic_whatsapp = EXCLUDED.pic_whatsapp, backup_pic_name = EXCLUDED.backup_pic_name, backup_pic_email = EXCLUDED.backup_pic_email, backup_pic_whatsapp = EXCLUDED.backup_pic_whatsapp, extra_reminder_emails = EXCLUDED.extra_reminder_emails, reminder_channels = EXCLUDED.reminder_channels, account_officer_id = EXCLUDED.account_officer_id, status = EXCLUDED.status, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.portal_users (id, company_id, parent_company_id, access_scope, controlled_by_parent, full_name, email, phone, role, status, mfa_enabled, mfa_secret, mfa_enrolled_at, mfa_backup_hashes, password_hash, last_login_at, created_at, updated_at, version) VALUES ('60000000-0000-4000-8000-000000000007', '40000000-0000-4000-8000-000000000007', NULL, 'induk_dan_anak', FALSE, 'PIC K3 Wilmar', 'hse@wilmarcahaya.co.id', NULL, 'company_admin', 'aktif', FALSE, NULL, NULL, NULL, '27d7377a6048b4f568137b00951dfc33454f8080e96901b1b2b6caf3e7d2b559', NULL, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, parent_company_id = EXCLUDED.parent_company_id, access_scope = EXCLUDED.access_scope, controlled_by_parent = EXCLUDED.controlled_by_parent, full_name = EXCLUDED.full_name, email = EXCLUDED.email, phone = EXCLUDED.phone, role = EXCLUDED.role, status = EXCLUDED.status, mfa_enabled = EXCLUDED.mfa_enabled, mfa_secret = EXCLUDED.mfa_secret, mfa_enrolled_at = EXCLUDED.mfa_enrolled_at, mfa_backup_hashes = EXCLUDED.mfa_backup_hashes, password_hash = EXCLUDED.password_hash, last_login_at = EXCLUDED.last_login_at, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_profiles (id, name, offsets_days, channels, is_active, created_at, updated_at, version) VALUES ('20000000-0000-4000-8000-000000000001', 'Standar 90-60-30-14-7-1 / +1 +7', '[-90,-60,-30,-14,-7,-1,1,7]'::jsonb, '["EMAIL","INAPP"]'::jsonb, TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, offsets_days = EXCLUDED.offsets_days, channels = EXCLUDED.channels, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_profiles (id, name, offsets_days, channels, is_active, created_at, updated_at, version) VALUES ('20000000-0000-4000-8000-000000000002', 'Intensif 60-30-14-7-1 / +1 +3 +7', '[-60,-30,-14,-7,-1,1,3,7]'::jsonb, '["EMAIL","INAPP","WHATSAPP"]'::jsonb, TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, offsets_days = EXCLUDED.offsets_days, channels = EXCLUDED.channels, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000001', NULL, 'EMAIL', 'SEBELUM', 'id', 'Pengingat: Sertifikat {jenis_sertifikat} berakhir {tanggal_jatuh_tempo}', 'Yth. {nama_pic},

Sertifikat {jenis_sertifikat} nomor {nomor_sertifikat} milik {nama_perusahaan} akan berakhir pada {tanggal_jatuh_tempo} ({sisa_hari} hari lagi).

Ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao}.

Salam hormat,
BKI Komersil Pontianak', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000002', NULL, 'EMAIL', 'SESUDAH', 'id', 'Perhatian: Sertifikat {jenis_sertifikat} telah berakhir', 'Yth. {nama_pic},

Sertifikat {jenis_sertifikat} nomor {nomor_sertifikat} milik {nama_perusahaan} telah berakhir sejak {tanggal_jatuh_tempo}.

Segera ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao} agar operasional layanan Anda tidak terganggu.

Salam hormat,
BKI Komersil Pontianak', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000003', NULL, 'INAPP', 'SEBELUM', 'id', NULL, 'Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) berakhir {tanggal_jatuh_tempo}, {sisa_hari} hari lagi.', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000004', NULL, 'INAPP', 'SESUDAH', 'id', NULL, 'Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) telah berakhir sejak {tanggal_jatuh_tempo}.', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000005', NULL, 'WHATSAPP', 'SEBELUM', 'id', NULL, '[BKI Komersil Pontianak] Yth. {nama_pic}, Sertifikat {jenis_sertifikat} No. {nomor_sertifikat} ({nama_perusahaan}) akan berakhir pada {tanggal_jatuh_tempo} ({sisa_hari} hari lagi). Info perpanjangan: {link_portal} atau hubungi {kontak_ao}.', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000001', 'K3', 'Sertifikasi K3 Umum & Lingkungan Kerja', 'K3', 'Pemeriksaan dan sertifikasi Keselamatan dan Kesehatan Kerja pada fasilitas operasional perusahaan.', 12, TRUE, 12, 90, '[{"key":"surat_permohonan","label":"Surat Permohonan Resmi","required":true},{"key":"denah_fasilitas","label":"Denah Fasilitas / Area Kerja","required":true},{"key":"sertifikat_sebelumnya","label":"Sertifikat Periode Sebelumnya","required":false}]'::jsonb, '20000000-0000-4000-8000-000000000001', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000002', 'PETIR', 'Penangkal Petir & Sistem Pembumian', 'Proteksi Petir', 'Inspeksi dan sertifikasi instalasi penyalur petir serta pengukuran tahanan pembumian.', 12, TRUE, 12, 90, '[{"key":"gambar_instalasi","label":"Gambar Instalasi Penyalur Petir","required":true},{"key":"data_ukur_grounding","label":"Hasil Pengukuran Grounding Awal","required":false}]'::jsonb, '20000000-0000-4000-8000-000000000001', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000003', 'BEJANA', 'Bejana Tekan & Tangki Timbun', 'Peralatan Tekan', 'Pengujian berkala integritas bejana tekan, boiler industri, dan tangki penyimpanan bertekanan.', 24, TRUE, 12, 90, '[{"key":"datasheet_bejana","label":"Spesifikasi Teknis / Datasheet","required":true},{"key":"laporan_ndt","label":"Laporan Pengujian NDT Sebelumnya","required":false}]'::jsonb, '20000000-0000-4000-8000-000000000002', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000004', 'LISTRIK', 'Instalasi Listrik Industri', 'Kelistrikan', 'Pemeriksaan kelayakan instalasi daya, panel distribusi utama, dan sistem proteksi arus.', 12, TRUE, 12, 90, '[{"key":"single_line","label":"Single Line Diagram (SLD)","required":true}]'::jsonb, '20000000-0000-4000-8000-000000000001', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000005', 'PAA', 'Pesawat Angkat & Angkut (Crane / Forklift)', 'Mekanik', 'Sertifikasi kelayakan operasi crane darat, hoist gudang, dan forklift area pabrik.', 12, TRUE, 12, 90, '[{"key":"manual_alat","label":"Buku Manual & Kapasitas Beban","required":true},{"key":"sertifikat_operator","label":"Sertifikat Operator Alat","required":false}]'::jsonb, '20000000-0000-4000-8000-000000000001', TRUE, '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, inspector_name, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000013', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06372-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, inspector_name = EXCLUDED.inspector_name, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, inspector_name, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000014', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06373-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, inspector_name = EXCLUDED.inspector_name, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, inspector_name, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000015', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06374-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, inspector_name = EXCLUDED.inspector_name, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, inspector_name, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000016', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06375-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, inspector_name = EXCLUDED.inspector_name, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, inspector_name, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000017', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06376-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-28T12:31:21.618Z', '2026-12-28T12:31:21.618Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, inspector_name = EXCLUDED.inspector_name, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.app_settings (id, send_start, send_end, send_tz, portal_base_url, default_ao_contact) VALUES (1, '07:00', '17:00', 'Asia/Pontianak', 'https://portal-komersil.vercel.app', 'BKI Komersil Pontianak (0561-734123)') ON CONFLICT (id) DO UPDATE SET send_start = EXCLUDED.send_start, send_end = EXCLUDED.send_end, send_tz = EXCLUDED.send_tz, portal_base_url = EXCLUDED.portal_base_url, default_ao_contact = EXCLUDED.default_ao_contact;
INSERT INTO public.dev_portal_config (id, enabled, mode, portal_base_url, portal_webhook_url, shared_sync_secret, cors_allowed_origins, supabase_url, supabase_anon_key, supabase_service_role_key, realtime_channel, sync_entities, heartbeat_interval_ms, retry_max_attempts, updated_at, updated_by) VALUES (1, TRUE, 'webhook_sse', 'https://portal-komersil.vercel.app', 'https://portal-komersil.vercel.app/api/sync/webhook', 'bki_sync_e9f6f4448de1fff9eeb07bf18e457da967f8e07d468be168', '["https://portal-komersil.vercel.app","https://portal.bkikomersil-ptk.id","http://localhost:3001"]'::jsonb, '', '', '', 'bki_portal_realtime', '["certificates","certificate_documents","submissions","orders","order_status_history","notifications","reminders","companies","portal_users"]'::jsonb, 15000, 3, '2026-12-24T05:21:26.176Z', NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.app_sequences (id, submission, ord, audit, order_history) VALUES (1, 1, 1, 1, 1) ON CONFLICT (id) DO UPDATE SET submission = EXCLUDED.submission, ord = EXCLUDED.ord, audit = EXCLUDED.audit, order_history = EXCLUDED.order_history;
INSERT INTO public.master_catalog (id, catalog_json, updated_at) VALUES (1, '{"document_codes":[{"id":"doc-01","code":"01","name":"Berita Acara Layanan Jasa","category":"Berita Acara","is_active":true},{"id":"doc-02","code":"02-03","name":"Laporan dan Sertifikat Hasil Layanan Jasa","category":"Laporan & Sertifikat","is_active":true},{"id":"doc-03","code":"03","name":"Laporan Hasil Layanan Jasa","category":"Laporan","is_active":true}],"competency_codes":[{"id":"comp-l01","code":"L01","name":"Pemetaan","is_active":true},{"id":"comp-l02","code":"L02","name":"Survey/Identifikasi/Inventarisasi","is_active":true},{"id":"comp-l03","code":"L03","name":"Inspeksi","is_active":true},{"id":"comp-l04","code":"L04","name":"Assessment","is_active":true},{"id":"comp-l05","code":"L05","name":"Audit","is_active":true},{"id":"comp-l06","code":"L06","name":"Pengujian","is_active":true},{"id":"comp-l07","code":"L07","name":"Pengujian Laboratorium","is_active":true},{"id":"comp-l08","code":"L08","name":"Monitoring","is_active":true},{"id":"comp-l09","code":"L09","name":"Supervisi","is_active":true},{"id":"comp-l10","code":"L10","name":"Konsultansi","is_active":true},{"id":"comp-l11","code":"L11","name":"Sertifikasi","is_active":true},{"id":"comp-l12","code":"L12","name":"Training","is_active":true},{"id":"comp-l13","code":"L13","name":"Labor Survey","is_active":true}],"market_codes":[{"id":"mkt-p1","code":"P1","name":"Migas","is_active":true},{"id":"mkt-p2","code":"P2","name":"Minerba","is_active":true},{"id":"mkt-p3","code":"P3","name":"EBTKE","is_active":true},{"id":"mkt-p4","code":"P4","name":"Kelistrikan","is_active":true},{"id":"mkt-p5","code":"P5","name":"Nakertrans","is_active":true},{"id":"mkt-p6","code":"P6","name":"Dephub","is_active":true},{"id":"mkt-p7","code":"P7","name":"Perindustrian","is_active":true},{"id":"mkt-p8","code":"P8","name":"BKI","is_active":true},{"id":"mkt-p9","code":"P9","name":"Lain-lain","is_active":true}],"products":[{"id":"prod-e01","code":"E01","name":"Refinery/ Industrial Instalation Fitness Inspection, Supervision & Certification","is_active":true},{"id":"prod-e02","code":"E02","name":"Platform Design & Analysis, Inspection, Supervision & Certification","is_active":true},{"id":"prod-e03","code":"E03","name":"Pressure Vessel Design & Analysis Inspection, Supervision & Certification","is_active":true},{"id":"prod-e04","code":"E04","name":"Crane Design & Analysis, Inspection, Supervision & Certification","is_active":true},{"id":"prod-e05","code":"E05","name":"Pipe Line Design & Analysis Inspection, Supervision & Certification","is_active":true},{"id":"prod-e06","code":"E06","name":"Rotating Equipment (Pump, Compressor, etc) Inspection, Supervision & Certification","is_active":true},{"id":"prod-e07","code":"E07","name":"Electrical Equipment Inspection, Supervision & Certification","is_active":true},{"id":"prod-e08","code":"E08","name":"StorageTank Design & Analysis Inspection, Supervision & Certification","is_active":true},{"id":"prod-e09","code":"E09","name":"RIG Design & Analysis, Inspection, Supervision & Certification","is_active":true},{"id":"prod-e10","code":"E10","name":"Pressure Safety Valve Design & Analysis, Inspection, Testing & Certification","is_active":true},{"id":"prod-e11","code":"E11","name":"Metering System Inspection, Supervision & Certification","is_active":true},{"id":"prod-e12","code":"E12","name":"Safety Devices / Equipment / System / Instalation Inspection, Supervision & Certification","is_active":true},{"id":"prod-e13","code":"E13","name":"Risk Based Inspection (RBI) Consultant & Audit","is_active":true},{"id":"prod-e14","code":"E14","name":"Power Plan Installation, Inspection & Certification (SLO DJK)","is_active":true},{"id":"prod-e15","code":"E15","name":"Installation of High Voltage Consumer Electricity Utilization, Inspection & Certification (SLO DJK)","is_active":true},{"id":"prod-e16","code":"E16","name":"Installation of Medium Voltage Consumer Electricity Utilization, Inspection & Certification (SLO DJK)","is_active":true},{"id":"prod-e17","code":"E17","name":"Rigging/Lifting Gear Design, Inspection, Testing & Certification","is_active":true},{"id":"prod-e18","code":"E18","name":"Well Head & Drilling Unit (BOP, Tubing Casing, X-Over, etc) Inspection, Testing & Certification","is_active":true},{"id":"prod-e19","code":"E19","name":"Valve Inspection, Testing & Certification","is_active":true},{"id":"prod-e20","code":"E20","name":"Cementing Unit Inspection, Testing & Certification","is_active":true},{"id":"prod-e21","code":"E21","name":"Boiler Design & Analysis, Inspection, Supervision & Certification","is_active":true},{"id":"prod-e22","code":"E22","name":"Management System HSE / SMK3 Audit & Certification","is_active":true},{"id":"prod-e23","code":"E23","name":"Heliport Design & Analysis, Inspection & Certification","is_active":true},{"id":"prod-e24","code":"E24","name":"Rail Design & Analysis, Testing, Inspection, & Certification.","is_active":true},{"id":"prod-e25","code":"E25","name":"Rigging/Lifting Gear Design, Inspection, Testing & Certification","is_active":true},{"id":"prod-e26","code":"E26","name":"Lightning Arrestor Design, Inspection, Testing & Certification","is_active":true},{"id":"prod-e27","code":"E27","name":"Fire & Flame Arrester System Inspection, Testing & Certification","is_active":true},{"id":"prod-e28","code":"E28","name":"Welder Qualification & Certification","is_active":true},{"id":"prod-e29","code":"E29","name":"Welding Procedure Specification Consultant, Qualification & Certification","is_active":true},{"id":"prod-e30","code":"E30","name":"Remaining Life Assessment (RLA) of Refinery & Structural Equipment","is_active":true},{"id":"prod-e31","code":"E31","name":"Corrosion Protection (Coating/Painting, CP, Etc) Design, Inspection, Testing & Analysis","is_active":true},{"id":"prod-e32","code":"E32","name":"HAZOP/HAZID Audit, Verification & Consultant","is_active":true},{"id":"prod-e33","code":"E33","name":"Top Side Facilities Independent Verification","is_active":true},{"id":"prod-e34","code":"E34","name":"Oil & Gas Asset Integrity","is_active":true},{"id":"prod-e35","code":"E35","name":"Oil & Gas Equipment Feasibility Study","is_active":true},{"id":"prod-e36","code":"E36","name":"Oil & Gas Structural (Local & Global) Analysis","is_active":true},{"id":"prod-e37","code":"E37","name":"Oil & Gas FEED","is_active":true},{"id":"prod-e38","code":"E38","name":"Various Non Destructive Test/Examination (NDT/E)","is_active":true},{"id":"prod-e39","code":"E39","name":"Material Mechanical & Chemical Destructive Test (DT)","is_active":true},{"id":"prod-e40","code":"E40","name":"Underwater Survey","is_active":true},{"id":"prod-e41","code":"E41","name":"Wire Rope Test","is_active":true},{"id":"prod-e42","code":"E42","name":"Casing-Tubing Inspection, Testing & Certification","is_active":true},{"id":"prod-e43","code":"E43","name":"Box Crossover Thread Inspection, Testing & Certification","is_active":true},{"id":"prod-e44","code":"E44","name":"Working at Height/Rope Access Techniq (RAT)","is_active":true},{"id":"prod-e45","code":"E45","name":"Oil & Gas VSD Transport Skid Design, Inspection, Testing & Certification","is_active":true},{"id":"prod-e46","code":"E46","name":"Oil & Gas Container Metal Box Design, Inspection, Testing & Certification","is_active":true},{"id":"prod-e47","code":"E47","name":"Oil & Gas Basket Inspection Design, Inspection, Testing & Certification","is_active":true},{"id":"prod-e48","code":"E48","name":"Oil & Gas Skid and Spreader Bar Inspection, Testing & Certification","is_active":true},{"id":"prod-e49","code":"E49","name":"Transport Tank Inspection Design, Inspection, Testing & Certification","is_active":true},{"id":"prod-e50","code":"E50","name":"Energy & Industrial Man Power Supply","is_active":true},{"id":"prod-e51","code":"E51","name":"Survey Lifting Batu Bara (Minerba)","is_active":true},{"id":"prod-e52","code":"E52","name":"Various Industrial & Social Mapping & Survey","is_active":true},{"id":"prod-e53","code":"E53","name":"Survey Barang Modal Bukan Baru (KEMENDAG)","is_active":true},{"id":"prod-e54","code":"E54","name":"Information Technology System & Infrastructure","is_active":true},{"id":"prod-e55","code":"E55","name":"Civil & Industrial Infrastructure","is_active":true}],"inspectors":[{"id":"insp-001","name":"R. AGUS DODDY D, ST","code":"INSP-001","specialization":null,"is_active":true},{"id":"insp-002","name":"R. SAPTO AGUNG P, ST","code":"INSP-002","specialization":null,"is_active":true},{"id":"insp-003","name":"YUDI PRAWOTO, ST","code":"INSP-003","specialization":null,"is_active":true},{"id":"insp-004","name":"AGUS SUNARTO, ST","code":"INSP-004","specialization":null,"is_active":true},{"id":"insp-005","name":"BAMBANG WIJANARKO","code":"INSP-005","specialization":null,"is_active":true},{"id":"insp-006","name":"JOKO UTOMO, ST","code":"INSP-006","specialization":null,"is_active":true},{"id":"insp-007","name":"MAMIN RIFFIA K, ST, MT.","code":"INSP-007","specialization":null,"is_active":true},{"id":"insp-008","name":"HARRYS PAHALA M, ST","code":"INSP-008","specialization":null,"is_active":true},{"id":"insp-009","name":"YUSRIADY B. RUGA, ST","code":"INSP-009","specialization":null,"is_active":true},{"id":"insp-010","name":"LILAH KURNIA SARI, ST","code":"INSP-010","specialization":null,"is_active":true},{"id":"insp-011","name":"HENDRA KESUMA ST","code":"INSP-011","specialization":null,"is_active":true},{"id":"insp-012","name":"FERNANDO S, ST","code":"INSP-012","specialization":null,"is_active":true},{"id":"insp-013","name":"BRAHMANTI P.S.P. ST","code":"INSP-013","specialization":null,"is_active":true},{"id":"insp-014","name":"M. YUFIAN RIDHANANDA, ST","code":"INSP-014","specialization":null,"is_active":true},{"id":"insp-015","name":"AZHAR GHIPARI, ST","code":"INSP-015","specialization":null,"is_active":true},{"id":"insp-016","name":"EDIT HASTA P, ST","code":"INSP-016","specialization":null,"is_active":true},{"id":"insp-017","name":"NOVELLA MUSYA, ST.","code":"INSP-017","specialization":null,"is_active":true},{"id":"insp-018","name":"RIZKI ALDILLA TAMTURA","code":"INSP-018","specialization":null,"is_active":true},{"id":"insp-019","name":"FERRY HARFIANTO, ST","code":"INSP-019","specialization":null,"is_active":true},{"id":"insp-020","name":"ARIF RACHMAN, A.md","code":"INSP-020","specialization":null,"is_active":true},{"id":"insp-021","name":"HADI SANTOSO","code":"INSP-021","specialization":null,"is_active":true},{"id":"insp-022","name":"SUSETYO W. BUDIARDHI","code":"INSP-022","specialization":null,"is_active":true},{"id":"insp-023","name":"CATUR WIBOWO, ST","code":"INSP-023","specialization":null,"is_active":true},{"id":"insp-024","name":"SUDIRO, A.md","code":"INSP-024","specialization":null,"is_active":true},{"id":"insp-025","name":"BUSROL KARIM, ST","code":"INSP-025","specialization":null,"is_active":true},{"id":"insp-026","name":"JOKO SUSILO, ST","code":"INSP-026","specialization":null,"is_active":true},{"id":"insp-027","name":"SYAFRIL","code":"INSP-027","specialization":null,"is_active":true},{"id":"insp-028","name":"RAHADI SIGIT W.","code":"INSP-028","specialization":null,"is_active":true},{"id":"insp-029","name":"DINO VITA LARASANTO","code":"INSP-029","specialization":null,"is_active":true},{"id":"insp-030","name":"SIGIT SUHAKSO","code":"INSP-030","specialization":null,"is_active":true},{"id":"insp-031","name":"FATKHURROHMAN","code":"INSP-031","specialization":null,"is_active":true},{"id":"insp-032","name":"MUHAMMAD ARIS SULTAN","code":"INSP-032","specialization":null,"is_active":true},{"id":"insp-033","name":"DANIEL MAHARDIKA","code":"INSP-033","specialization":null,"is_active":true},{"id":"insp-034","name":"WINARTO","code":"INSP-034","specialization":null,"is_active":true},{"id":"insp-035","name":"IRAWAN WIJAYANTO, ST","code":"INSP-035","specialization":null,"is_active":true},{"id":"insp-036","name":"MUGHNI COKROBASWORO, ST.","code":"INSP-036","specialization":null,"is_active":true},{"id":"insp-037","name":"MUHAMMAD RIZAL P, ST","code":"INSP-037","specialization":null,"is_active":true},{"id":"insp-038","name":"SULUNG FAJAR SAMUDRA, ST.","code":"INSP-038","specialization":null,"is_active":true},{"id":"insp-039","name":"YANUAR WIJAYANTO, ST.","code":"INSP-039","specialization":null,"is_active":true},{"id":"insp-040","name":"GALUH SURYA WIJAYANTO, A.Md.","code":"INSP-040","specialization":null,"is_active":true},{"id":"insp-041","name":"ARIF RAHMAN HAKIM, ST.","code":"INSP-041","specialization":null,"is_active":true},{"id":"insp-042","name":"KENEDI PANGARIBUAN, ST.","code":"INSP-042","specialization":null,"is_active":true},{"id":"insp-043","name":"DIMAS PUTRA PRASETYO, ST.","code":"INSP-043","specialization":null,"is_active":true},{"id":"insp-044","name":"SEPTHIAN DWI SAPUTRA, ST.","code":"INSP-044","specialization":null,"is_active":true},{"id":"insp-045","name":"DIAN MUHAMAD J. A.","code":"INSP-045","specialization":null,"is_active":true},{"id":"insp-046","name":"ERWIN SURYANTHO, ST","code":"INSP-046","specialization":null,"is_active":true},{"id":"insp-047","name":"ANANG YUNIAWAN, ST","code":"INSP-047","specialization":null,"is_active":true},{"id":"insp-048","name":"NOVA TURANTORO P.","code":"INSP-048","specialization":null,"is_active":true},{"id":"insp-049","name":"HENKY VIEDIAN SANTOSO","code":"INSP-049","specialization":null,"is_active":true},{"id":"insp-050","name":"MUSYAFAK ARIEF M.","code":"INSP-050","specialization":null,"is_active":true},{"id":"insp-051","name":"DIMAS ALIF YUNAS","code":"INSP-051","specialization":null,"is_active":true},{"id":"insp-052","name":"FIRMAN BUDIYANTO","code":"INSP-052","specialization":null,"is_active":true},{"id":"insp-053","name":"AFANI ROMA ARISA","code":"INSP-053","specialization":null,"is_active":true},{"id":"insp-054","name":"IQBAL REZKY","code":"INSP-054","specialization":null,"is_active":true},{"id":"insp-055","name":"EVAN EGA RIZKIARSA","code":"INSP-055","specialization":null,"is_active":true},{"id":"insp-056","name":"MURDIYANTA","code":"INSP-056","specialization":null,"is_active":true},{"id":"insp-057","name":"NOVALDER","code":"INSP-057","specialization":null,"is_active":true},{"id":"insp-058","name":"IRMA YUNIATI","code":"INSP-058","specialization":null,"is_active":true},{"id":"insp-059","name":"SAYYID FARID","code":"INSP-059","specialization":null,"is_active":true},{"id":"insp-060","name":"YUDI ARISANDI YS.","code":"INSP-060","specialization":null,"is_active":true},{"id":"insp-061","name":"DWI SUNARSO","code":"INSP-061","specialization":null,"is_active":true},{"id":"insp-062","name":"RANDI RANTE","code":"INSP-062","specialization":null,"is_active":true},{"id":"insp-063","name":"SISWANTO","code":"INSP-063","specialization":null,"is_active":true},{"id":"insp-064","name":"AL AKSHAR","code":"INSP-064","specialization":null,"is_active":true},{"id":"insp-065","name":"ERWIN","code":"INSP-065","specialization":null,"is_active":true},{"id":"insp-066","name":"JONAS TAHIYA","code":"INSP-066","specialization":null,"is_active":true},{"id":"insp-067","name":"HENGKY PRABOWO","code":"INSP-067","specialization":null,"is_active":true},{"id":"insp-068","name":"MUHAMMAD RIO","code":"INSP-068","specialization":null,"is_active":true},{"id":"insp-069","name":"NURCAHYO FEBRIANTO P.","code":"INSP-069","specialization":null,"is_active":true},{"id":"insp-070","name":"ALDI MUHAMMAD RIYANTO","code":"INSP-070","specialization":null,"is_active":true},{"id":"insp-071","name":"ALDI WAHYU PRASETYO","code":"INSP-071","specialization":null,"is_active":true},{"id":"insp-072","name":"MUHAMAD ARDIANSYAH","code":"INSP-072","specialization":null,"is_active":true},{"id":"insp-073","name":"ANDI NUR IFRAH AHMAD","code":"INSP-073","specialization":null,"is_active":true},{"id":"insp-074","name":"RUDI PURWANTO","code":"INSP-074","specialization":null,"is_active":true},{"id":"insp-075","name":"TATAG ABIYOSO UTOMO","code":"INSP-075","specialization":null,"is_active":true},{"id":"insp-076","name":"REVI RINALDI","code":"INSP-076","specialization":null,"is_active":true},{"id":"insp-077","name":"ANDRYAN HERWINSYAH","code":"INSP-077","specialization":null,"is_active":true},{"id":"insp-078","name":"ZACKY ARFATUL","code":"INSP-078","specialization":null,"is_active":true},{"id":"insp-079","name":"SUSANTO","code":"INSP-079","specialization":null,"is_active":true},{"id":"insp-080","name":"YULIANUS","code":"INSP-080","specialization":null,"is_active":true},{"id":"insp-081","name":"JAMAL","code":"INSP-081","specialization":null,"is_active":true},{"id":"insp-082","name":"AGUS SUPRIYADI","code":"INSP-082","specialization":null,"is_active":true},{"id":"insp-083","name":"RAYHAN RIFHANDANI","code":"INSP-083","specialization":null,"is_active":true},{"id":"insp-084","name":"LILIK PATONAH","code":"INSP-084","specialization":null,"is_active":true},{"id":"insp-085","name":"SUGIRI EKA BRATA","code":"INSP-085","specialization":null,"is_active":true},{"id":"insp-086","name":"SINTHA RIZKIA","code":"INSP-086","specialization":null,"is_active":true},{"id":"insp-087","name":"ANDIKA BAGAS RISMAWAN","code":"INSP-087","specialization":null,"is_active":true},{"id":"insp-088","name":"AZIB MUZANI","code":"INSP-088","specialization":null,"is_active":true},{"id":"insp-089","name":"ZIAUDDIN","code":"INSP-089","specialization":null,"is_active":true},{"id":"insp-090","name":"WAHYU PRIAMBODO","code":"INSP-090","specialization":null,"is_active":true},{"id":"insp-091","name":"ANDI NUR IFRAH","code":"INSP-091","specialization":null,"is_active":true},{"id":"insp-092","name":"GURUH WIJANARKO","code":"INSP-092","specialization":null,"is_active":true},{"id":"insp-093","name":"HARLEMBERT GULTOM","code":"INSP-093","specialization":null,"is_active":true},{"id":"insp-094","name":"EBBY WIBOWO","code":"INSP-094","specialization":null,"is_active":true},{"id":"insp-095","name":"NELWAN","code":"INSP-095","specialization":null,"is_active":true},{"id":"insp-096","name":"RADEN MAS FELDZA J A","code":"INSP-096","specialization":null,"is_active":true},{"id":"insp-097","name":"MUHAMAD FAJRI AULIA","code":"INSP-097","specialization":null,"is_active":true},{"id":"insp-098","name":"OKTA VIANI","code":"INSP-098","specialization":null,"is_active":true},{"id":"insp-099","name":"PRABOWO KUSUMA WINAHYU","code":"INSP-099","specialization":null,"is_active":true},{"id":"insp-100","name":"AGUNG SETIAWAN","code":"INSP-100","specialization":null,"is_active":true},{"id":"insp-101","name":"HARI PRASETYO","code":"INSP-101","specialization":null,"is_active":true},{"id":"insp-102","name":"RISKI ARBIANSYAH","code":"INSP-102","specialization":null,"is_active":true},{"id":"insp-103","name":"ANDRE RESDIANTO","code":"INSP-103","specialization":null,"is_active":true},{"id":"insp-104","name":"IBNU FANDY","code":"INSP-104","specialization":null,"is_active":true},{"id":"insp-105","name":"ZULKARNAIN","code":"INSP-105","specialization":null,"is_active":true},{"id":"insp-106","name":"AZHAR NUR FAKHRI","code":"INSP-106","specialization":null,"is_active":true},{"id":"insp-107","name":"NAVAL FATUR RAHMAN","code":"INSP-107","specialization":null,"is_active":true},{"id":"insp-108","name":"BIMO DWI","code":"INSP-108","specialization":null,"is_active":true},{"id":"insp-109","name":"BAGUS INDRAJAYA","code":"INSP-109","specialization":null,"is_active":true},{"id":"insp-110","name":"CHRISTOFUS MARCHIAVELLY","code":"INSP-110","specialization":null,"is_active":true},{"id":"insp-111","name":"SYAIMAIDZAR AGUNG PUTRA","code":"INSP-111","specialization":null,"is_active":true},{"id":"insp-112","name":"HENDY ZULFAN","code":"INSP-112","specialization":null,"is_active":true}],"updated_at":"2026-12-28T12:31:21.621Z"}'::jsonb, '2026-12-28T12:31:21.621Z') ON CONFLICT (id) DO UPDATE SET catalog_json = EXCLUDED.catalog_json, updated_at = EXCLUDED.updated_at;
