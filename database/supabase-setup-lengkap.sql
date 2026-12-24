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
-- Dihasilkan otomatis pada: 2026-12-24T06:21:02.168Z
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

INSERT INTO public.staff_profiles (id, full_name, email, phone, role, status, mfa_enabled, mfa_secret, mfa_enrolled_at, mfa_backup_hashes, password_hash, created_at, updated_at, version) VALUES ('10000000-0000-4000-8000-000000000001', 'Hendra Wijaya', 'hendra.wijaya@bki-komersil.id', '08115700101', 'super_admin', 'aktif', TRUE, NULL, NULL, NULL, '27d7377a6048b4f568137b00951dfc33454f8080e96901b1b2b6caf3e7d2b559', '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET full_name = EXCLUDED.full_name, email = EXCLUDED.email, phone = EXCLUDED.phone, role = EXCLUDED.role, status = EXCLUDED.status, mfa_enabled = EXCLUDED.mfa_enabled, mfa_secret = EXCLUDED.mfa_secret, mfa_enrolled_at = EXCLUDED.mfa_enrolled_at, mfa_backup_hashes = EXCLUDED.mfa_backup_hashes, password_hash = EXCLUDED.password_hash, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.companies (id, code, name, parent_company_id, npwp, address, city, province, industry, pic_name, pic_title, pic_email, pic_whatsapp, backup_pic_name, backup_pic_email, backup_pic_whatsapp, extra_reminder_emails, reminder_channels, account_officer_id, status, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('40000000-0000-4000-8000-000000000007', 'CUST-PTK-007', 'PT. WILMAR CAHAYA INDONESIA TBK', NULL, NULL, 'Jl. Khatulistiwa KM 4.5, Pontianak Utara', 'Pontianak', 'Kalimantan Barat', 'Pengolahan Minyak Nabati & Refinasi', 'PIC K3 Wilmar', 'HSE Officer', 'hse@wilmarcahaya.co.id', NULL, NULL, NULL, NULL, '[]'::jsonb, '["EMAIL","INAPP"]'::jsonb, '10000000-0000-4000-8000-000000000001', 'aktif', '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, parent_company_id = EXCLUDED.parent_company_id, npwp = EXCLUDED.npwp, address = EXCLUDED.address, city = EXCLUDED.city, province = EXCLUDED.province, industry = EXCLUDED.industry, pic_name = EXCLUDED.pic_name, pic_title = EXCLUDED.pic_title, pic_email = EXCLUDED.pic_email, pic_whatsapp = EXCLUDED.pic_whatsapp, backup_pic_name = EXCLUDED.backup_pic_name, backup_pic_email = EXCLUDED.backup_pic_email, backup_pic_whatsapp = EXCLUDED.backup_pic_whatsapp, extra_reminder_emails = EXCLUDED.extra_reminder_emails, reminder_channels = EXCLUDED.reminder_channels, account_officer_id = EXCLUDED.account_officer_id, status = EXCLUDED.status, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.portal_users (id, company_id, parent_company_id, access_scope, controlled_by_parent, full_name, email, phone, role, status, mfa_enabled, mfa_secret, mfa_enrolled_at, mfa_backup_hashes, password_hash, last_login_at, created_at, updated_at, version) VALUES ('60000000-0000-4000-8000-000000000007', '40000000-0000-4000-8000-000000000007', NULL, 'induk_dan_anak', FALSE, 'PIC K3 Wilmar', 'hse@wilmarcahaya.co.id', NULL, 'company_admin', 'aktif', FALSE, NULL, NULL, NULL, '27d7377a6048b4f568137b00951dfc33454f8080e96901b1b2b6caf3e7d2b559', NULL, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, parent_company_id = EXCLUDED.parent_company_id, access_scope = EXCLUDED.access_scope, controlled_by_parent = EXCLUDED.controlled_by_parent, full_name = EXCLUDED.full_name, email = EXCLUDED.email, phone = EXCLUDED.phone, role = EXCLUDED.role, status = EXCLUDED.status, mfa_enabled = EXCLUDED.mfa_enabled, mfa_secret = EXCLUDED.mfa_secret, mfa_enrolled_at = EXCLUDED.mfa_enrolled_at, mfa_backup_hashes = EXCLUDED.mfa_backup_hashes, password_hash = EXCLUDED.password_hash, last_login_at = EXCLUDED.last_login_at, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_profiles (id, name, offsets_days, channels, is_active, created_at, updated_at, version) VALUES ('20000000-0000-4000-8000-000000000001', 'Standar 90-60-30-14-7-1 / +1 +7', '[-90,-60,-30,-14,-7,-1,1,7]'::jsonb, '["EMAIL","INAPP"]'::jsonb, TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, offsets_days = EXCLUDED.offsets_days, channels = EXCLUDED.channels, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_profiles (id, name, offsets_days, channels, is_active, created_at, updated_at, version) VALUES ('20000000-0000-4000-8000-000000000002', 'Intensif 60-30-14-7-1 / +1 +3 +7', '[-60,-30,-14,-7,-1,1,3,7]'::jsonb, '["EMAIL","INAPP","WHATSAPP"]'::jsonb, TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET name = EXCLUDED.name, offsets_days = EXCLUDED.offsets_days, channels = EXCLUDED.channels, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000001', NULL, 'EMAIL', 'SEBELUM', 'id', 'Pengingat: Sertifikat {jenis_sertifikat} berakhir {tanggal_jatuh_tempo}', 'Yth. {nama_pic},

Sertifikat {jenis_sertifikat} nomor {nomor_sertifikat} milik {nama_perusahaan} akan berakhir pada {tanggal_jatuh_tempo} ({sisa_hari} hari lagi).

Ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao}.

Salam hormat,
BKI Komersil Pontianak', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000002', NULL, 'EMAIL', 'SESUDAH', 'id', 'Perhatian: Sertifikat {jenis_sertifikat} telah berakhir', 'Yth. {nama_pic},

Sertifikat {jenis_sertifikat} nomor {nomor_sertifikat} milik {nama_perusahaan} telah berakhir sejak {tanggal_jatuh_tempo}.

Segera ajukan perpanjangan melalui {link_portal} atau hubungi {kontak_ao} agar operasional layanan Anda tidak terganggu.

Salam hormat,
BKI Komersil Pontianak', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000003', NULL, 'INAPP', 'SEBELUM', 'id', NULL, 'Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) berakhir {tanggal_jatuh_tempo}, {sisa_hari} hari lagi.', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000004', NULL, 'INAPP', 'SESUDAH', 'id', NULL, 'Sertifikat {jenis_sertifikat} ({nomor_sertifikat}) telah berakhir sejak {tanggal_jatuh_tempo}.', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.reminder_templates (id, profile_id, channel, phase, language, subject, body, is_active, created_at, updated_at, version) VALUES ('70000000-0000-4000-8000-000000000005', NULL, 'WHATSAPP', 'SEBELUM', 'id', NULL, '[BKI Komersil Pontianak] Yth. {nama_pic}, Sertifikat {jenis_sertifikat} No. {nomor_sertifikat} ({nama_perusahaan}) akan berakhir pada {tanggal_jatuh_tempo} ({sisa_hari} hari lagi). Info perpanjangan: {link_portal} atau hubungi {kontak_ao}.', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET profile_id = EXCLUDED.profile_id, channel = EXCLUDED.channel, phase = EXCLUDED.phase, language = EXCLUDED.language, subject = EXCLUDED.subject, body = EXCLUDED.body, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000001', 'K3', 'Sertifikasi K3 Umum & Lingkungan Kerja', 'K3', 'Pemeriksaan dan sertifikasi Keselamatan dan Kesehatan Kerja pada fasilitas operasional perusahaan.', 12, TRUE, 12, 90, '[{"key":"surat_permohonan","label":"Surat Permohonan Resmi","required":true},{"key":"denah_fasilitas","label":"Denah Fasilitas / Area Kerja","required":true},{"key":"sertifikat_sebelumnya","label":"Sertifikat Periode Sebelumnya","required":false}]'::jsonb, '20000000-0000-4000-8000-000000000001', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000002', 'PETIR', 'Penangkal Petir & Sistem Pembumian', 'Proteksi Petir', 'Inspeksi dan sertifikasi instalasi penyalur petir serta pengukuran tahanan pembumian.', 12, TRUE, 12, 90, '[{"key":"gambar_instalasi","label":"Gambar Instalasi Penyalur Petir","required":true},{"key":"data_ukur_grounding","label":"Hasil Pengukuran Grounding Awal","required":false}]'::jsonb, '20000000-0000-4000-8000-000000000001', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000003', 'BEJANA', 'Bejana Tekan & Tangki Timbun', 'Peralatan Tekan', 'Pengujian berkala integritas bejana tekan, boiler industri, dan tangki penyimpanan bertekanan.', 24, TRUE, 12, 90, '[{"key":"datasheet_bejana","label":"Spesifikasi Teknis / Datasheet","required":true},{"key":"laporan_ndt","label":"Laporan Pengujian NDT Sebelumnya","required":false}]'::jsonb, '20000000-0000-4000-8000-000000000002', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000004', 'LISTRIK', 'Instalasi Listrik Industri', 'Kelistrikan', 'Pemeriksaan kelayakan instalasi daya, panel distribusi utama, dan sistem proteksi arus.', 12, TRUE, 12, 90, '[{"key":"single_line","label":"Single Line Diagram (SLD)","required":true}]'::jsonb, '20000000-0000-4000-8000-000000000001', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificate_types (id, code, name, category, description, default_validity_months, has_periodic_inspection, inspection_interval_months, expiring_threshold_days, required_documents, reminder_profile_id, is_active, created_at, updated_at, version) VALUES ('30000000-0000-4000-8000-000000000005', 'PAA', 'Pesawat Angkat & Angkut (Crane / Forklift)', 'Mekanik', 'Sertifikasi kelayakan operasi crane darat, hoist gudang, dan forklift area pabrik.', 12, TRUE, 12, 90, '[{"key":"manual_alat","label":"Buku Manual & Kapasitas Beban","required":true},{"key":"sertifikat_operator","label":"Sertifikat Operator Alat","required":false}]'::jsonb, '20000000-0000-4000-8000-000000000001', TRUE, '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', 1) ON CONFLICT (id) DO UPDATE SET code = EXCLUDED.code, name = EXCLUDED.name, category = EXCLUDED.category, description = EXCLUDED.description, default_validity_months = EXCLUDED.default_validity_months, has_periodic_inspection = EXCLUDED.has_periodic_inspection, inspection_interval_months = EXCLUDED.inspection_interval_months, expiring_threshold_days = EXCLUDED.expiring_threshold_days, required_documents = EXCLUDED.required_documents, reminder_profile_id = EXCLUDED.reminder_profile_id, is_active = EXCLUDED.is_active, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, version = EXCLUDED.version;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000013', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06372-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000014', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06373-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000015', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06374-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000016', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06375-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.certificates (id, company_id, certificate_type_id, register_no, certificate_number, object_description, keterangan, location, issue_date, valid_until, next_inspection_date, status, renewed_from_id, superseded_by_id, renewal_in_progress, revoked_at, revoked_reason, account_officer_id, reminder_paused_until, pause_reason, source, created_at, updated_at, created_by, updated_by, version, deleted_at) VALUES ('50000000-0000-4000-8000-000000000017', '40000000-0000-4000-8000-000000000007', '30000000-0000-4000-8000-000000000005', '478', '06376-03-PKC/1009/E06-L11/P8/2025', 'HOIST CRANE', 'Data uji Wilmar', 'Pontianak', '2025-12-10', '2026-12-10', '2026-12-10', 'KEDALUWARSA', NULL, NULL, FALSE, NULL, NULL, '10000000-0000-4000-8000-000000000001', NULL, NULL, 'import', '2026-12-24T06:21:02.158Z', '2026-12-24T06:21:02.158Z', '10000000-0000-4000-8000-000000000001', '10000000-0000-4000-8000-000000000001', 1, NULL) ON CONFLICT (id) DO UPDATE SET company_id = EXCLUDED.company_id, certificate_type_id = EXCLUDED.certificate_type_id, register_no = EXCLUDED.register_no, certificate_number = EXCLUDED.certificate_number, object_description = EXCLUDED.object_description, keterangan = EXCLUDED.keterangan, location = EXCLUDED.location, issue_date = EXCLUDED.issue_date, valid_until = EXCLUDED.valid_until, next_inspection_date = EXCLUDED.next_inspection_date, status = EXCLUDED.status, renewed_from_id = EXCLUDED.renewed_from_id, superseded_by_id = EXCLUDED.superseded_by_id, renewal_in_progress = EXCLUDED.renewal_in_progress, revoked_at = EXCLUDED.revoked_at, revoked_reason = EXCLUDED.revoked_reason, account_officer_id = EXCLUDED.account_officer_id, reminder_paused_until = EXCLUDED.reminder_paused_until, pause_reason = EXCLUDED.pause_reason, source = EXCLUDED.source, created_at = EXCLUDED.created_at, updated_at = EXCLUDED.updated_at, created_by = EXCLUDED.created_by, updated_by = EXCLUDED.updated_by, version = EXCLUDED.version, deleted_at = EXCLUDED.deleted_at;
INSERT INTO public.app_settings (id, send_start, send_end, send_tz, portal_base_url, default_ao_contact) VALUES (1, '07:00', '17:00', 'Asia/Pontianak', 'https://portal-komersil.vercel.app', 'BKI Komersil Pontianak (0561-734123)') ON CONFLICT (id) DO UPDATE SET send_start = EXCLUDED.send_start, send_end = EXCLUDED.send_end, send_tz = EXCLUDED.send_tz, portal_base_url = EXCLUDED.portal_base_url, default_ao_contact = EXCLUDED.default_ao_contact;
INSERT INTO public.dev_portal_config (id, enabled, mode, portal_base_url, portal_webhook_url, shared_sync_secret, cors_allowed_origins, supabase_url, supabase_anon_key, supabase_service_role_key, realtime_channel, sync_entities, heartbeat_interval_ms, retry_max_attempts, updated_at, updated_by) VALUES (1, TRUE, 'webhook_sse', 'https://portal-komersil.vercel.app', 'https://portal-komersil.vercel.app/api/sync/webhook', 'bki_sync_e9f6f4448de1fff9eeb07bf18e457da967f8e07d468be168', '["https://portal-komersil.vercel.app","https://portal.bkikomersil-ptk.id","http://localhost:3001"]'::jsonb, '', '', '', 'bki_portal_realtime', '["certificates","certificate_documents","submissions","orders","order_status_history","notifications","reminders","companies","portal_users"]'::jsonb, 15000, 3, '2026-12-24T05:21:26.176Z', NULL) ON CONFLICT (id) DO NOTHING;
INSERT INTO public.app_sequences (id, submission, ord, audit, order_history) VALUES (1, 1, 1, 1, 1) ON CONFLICT (id) DO UPDATE SET submission = EXCLUDED.submission, ord = EXCLUDED.ord, audit = EXCLUDED.audit, order_history = EXCLUDED.order_history;
